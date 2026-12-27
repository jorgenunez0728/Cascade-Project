// ╔══════════════════════════════════════════════════════════════════════╗
// ║  3.50.0 — Plan → Armar semana → Elegir otra: el mismo árbol del Alta   ║
// ╚══════════════════════════════════════════════════════════════════════╝
// Con el catálogo real: elegir hasta fijar, regresar, buscar, y que un repintado del armador o
// lo elegido en el Alta no le muevan nada.
const { chromium } = require('playwright');
const path = require('path');
const ROOT = 'file://' + path.join(__dirname, '..', process.env.E2E_BUNDLE ? 'kia-emlab-unified.html' : 'index.html');
let fallas = 0;
const ok = (n, c, d) => { console.log((c ? '  ok  ' : '  FALLA  ') + n + (c || d === undefined ? '' : '  → ' + d)); if (!c) fallas++; };

(async () => {
    const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
    await Promise.all([[427, 840], [1280, 800], [820, 1180, 'reduce']].map(async ([w, h, red]) => {
        const T = w + ': ', errs = [], touch = w < 1000;
        const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: touch, reducedMotion: red || 'no-preference', timezoneId: 'America/Mexico_City', locale: 'es-MX' });
        const page = await ctx.newPage();
        page.on('pageerror', e => errs.push(e.message));
        await page.route(/^https?:/, r => r.abort());
        await page.addInitScript(() => {
            localStorage.setItem('kia_auth_session', JSON.stringify({ operatorId: 'ana', operatorName: 'Ana', expiresAt: '2099-01-01T00:00:00.000Z' }));
            localStorage.setItem('kia_panel_v1', JSON.stringify({ operators: [{ id: 'ana', name: 'Ana', role: 'Manager', active: true }], tasks: [], projects: [], alerts: [] }));
            localStorage.setItem('kia_fb_sync_modules', '{}'); localStorage.setItem('kia_tour_done', '1');
            ['global', 'today', 'testplan', 'inventory', 'panel', 'cop', 'cop15'].forEach(m => localStorage.setItem('kia_tour_done_' + m, '1'));
        });
        await page.goto(ROOT);
        await page.waitForFunction(() => typeof tpArmarPickerRepaint === 'function' && allConfigurations.length > 100 && document.getElementById('auth-overlay').classList.contains('is-gone'), null, { timeout: 30000 });
        await page.evaluate(() => {
            tpState.planData = allConfigurations.filter((c, i) => i % 3 !== 1).map((c, i) => { const x = Object.assign(tpCfgFromCatalogRow(c), { id: 'x' + i, total: 200 + (i * 37 % 9) * 400, m: [] }); delete x._catalogOnly; return x; });
            tpState.rules = [{ id: 'r1', rgn: '*', reg: '*', ratio: 1, per: 1000, label: 'Todas' }];
            tpState.weeklyPlans = []; tpSave(); tpInvalidateCache();
            dashGo('testplan', 'tp-myweek');
        });
        await page.waitForTimeout(700);
        await page.evaluate(() => tpOpenArmar(tpBoardWeekDate()));
        await page.waitForSelector('#tp-pick-box', { state: 'visible' });
        ok(T + 'cerrado no calcula ni anima', await page.evaluate(() => _tpPickTree === null));
        await page.click('#tp-pick-box > summary');
        const quieto = () => page.waitForFunction(() => _tpPickTree && _tpPickTree.state.W > 0 && _tpPickTree.state.raf === 0, null, { timeout: 6000 });
        const num = () => page.evaluate(() => +document.getElementById('arp-num').textContent);
        const front = v => page.locator('#tp-armar-picker .is-front button.ar-card[data-v="' + v + '"]');
        await quieto();
        const total = await page.evaluate(() => ({ n: tpPickTreeRows().length, k: new Set(tpPickerSource().list.map(tpTireGroupKey)).size, uni: new Set(tpPickTreeRows().map(g => Object.keys(TP_PICK_TREE).map(f => g[f]).join())).size }));
        ok(T + 'un punto por configuración sin contar el rin, todas alcanzables', total.n === total.k && total.uni === total.n && await num() === total.n, JSON.stringify(total));
        ok(T + 'los puntos distinguen las que tienen pendientes', await page.evaluate(() => { const d = _tpPickTree.state.dots; return d.some(x => x.soft) && d.some(x => !x.soft) && d.every(x => x.soft === !(x.c.r.deficit > 0)); }));

        // Hasta el final contestando solo lo que pregunta; y a media animación se repinta el armador
        const meta = await page.evaluate(() => { const g = tpPickTreeRows().find(x => x.r.deficit > 0 && x.r.tires.length > 1); const o = {}; Object.keys(TP_PICK_TREE).forEach(f => o[f] = g[f]); return { f: o, desc: g.r.c.desc, members: g.r.members }; });
        let pasos = 0;
        for (let f; pasos < 11 && (f = await page.evaluate(() => _tpPickTree.state.m.current && _tpPickTree.state.m.current.field)); pasos++) {
            const c = front(meta.f[f]); await (touch ? c.tap() : c.click());
            if (pasos === 0) await page.evaluate(() => _tpBoardRepaint());
            await quieto();
            if (pasos === 0) ok(T + 'repintar el armador a media animación conserva lo elegido y lo abierto', await num() < total.n && await page.locator('#tp-pick-box[open]').count() === 1, await num());
        }
        const fin = await page.evaluate(() => { const s = document.getElementById('arp-stage').getBoundingClientRect(), r = document.querySelector('#tp-armar-picker .ar-final').getBoundingClientRect(); return { cabe: r.top >= s.top - 1 && r.bottom <= s.bottom + 1 && r.left >= s.left - 1 && r.right <= s.right + 1, t: document.querySelector('#tp-armar-picker .ar-final').innerText }; });
        ok(T + 'llega en ' + pasos + ' toques y la tarjeta dice rines y pendientes', pasos <= 8 && await num() === 1 && /Rines/.test(fin.t) && /Le faltan/.test(fin.t) && fin.cabe, JSON.stringify(fin));
        await page.click('#tp-armar-picker .ar-final button'); await page.waitForTimeout(500); await quieto();
        ok(T + 'un toque la fija, y sale en la propuesta', await page.evaluate(d => window._tpWeeklyManualPicks.length === 1 && window._tpWeeklyManualPicks[0] === d, meta.desc));
        const va = await page.evaluate(() => { const s = document.getElementById('arp-stage').getBoundingClientRect(), r = document.querySelector('#tp-armar-picker .ar-final').getBoundingClientRect(); return { cabe: r.top >= s.top - 1 && r.bottom <= s.bottom + 1, t: document.querySelector('#tp-armar-picker .ar-end').innerText }; });
        ok(T + 'dice que ya va en la semana, sin cortarse', va.cabe && /Va en la semana/.test(va.t), JSON.stringify(va));

        // Buscar después de elegir empieza de nuevo; se puede fijar desde la lista
        await page.fill('#tp-pick-q', 'europa wgn'); await page.waitForTimeout(250); await quieto();
        const b = await page.evaluate(() => ({ n: +document.getElementById('arp-num').textContent, r: document.querySelectorAll('.tp-pick-row').length, f: document.activeElement.id, vivos: _tpPickTree.state.dots.filter(d => d.live).every(d => d.c.REGION === 'EUROPE' && d.c['BODY TYPE'] === 'WGN') }));
        ok(T + 'el buscador deja caer los puntos que no coinciden y no pierde el foco', b.n > 1 && b.n < total.n && b.r > 0 && b.vivos && b.f === 'tp-pick-q', JSON.stringify(b));
        await page.locator('.tp-pick-row button').first().click(); await page.waitForTimeout(200);
        ok(T + 'se fija desde la lista', await page.evaluate(() => window._tpWeeklyManualPicks.length === 2));
        await page.click('#arp-reset'); await quieto();
        ok(T + '↺ quita lo elegido y la búsqueda', await num() === total.n && await page.inputValue('#tp-pick-q') === '');
        await front('CL4').click(); await quieto(); await page.click('#arp-back'); await quieto();
        ok(T + '‹ Atrás regresa', await num() === total.n);

        // Los dos árboles no se tocan
        await page.evaluate(() => { selectCascadeChip('Modelo', 'BL7m'); });
        ok(T + 'lo elegido en el Alta no mueve el del Plan, ni al revés', await num() === total.n && await page.evaluate(() => !Object.keys(window._tpPick).length && cascadeSelections.Modelo === 'BL7m'));
        const g = await page.evaluate(() => ({ x: document.documentElement.scrollWidth - innerWidth, chico: [...document.querySelectorAll('#tp-pick-box button')].filter(e => e.offsetParent && e.offsetHeight < 34).length }));
        ok(T + 'sin desborde ni botones chicos', g.x <= 0 && !g.chico, JSON.stringify(g));
        ok(T + 'sin errores de JavaScript', !errs.length, errs.slice(0, 3).join(' | '));
        await ctx.close();
    }));
    await browser.close();
    console.log(fallas ? 'v3500plan: ' + fallas + ' FALLAS' : 'v3500plan: todo ok');
    process.exitCode = fallas ? 1 : 0;
})();
