// ╔══════════════════════════════════════════════════════════════════════╗
// ║  3.50.0 — Alta: el árbol de configuraciones                            ║
// ╚══════════════════════════════════════════════════════════════════════╝
// App real, tocando como la persona: elegir, saltarse lo obvio, regresar, buscar, deslizar,
// teclado y movimiento reducido. Al final se registra la unidad con esa configuración.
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
        await page.waitForFunction(() => typeof arbolRender === 'function' && allConfigurations.length > 100 && document.getElementById('auth-overlay').classList.contains('is-gone'), null, { timeout: 30000 });
        ok(T + 'mientras el Alta está oculta no anima nada', await page.evaluate(() => _ar.raf === 0 && _ar.W === 0));
        await page.evaluate(() => dashGo('cop15', 'alta'));
        await page.waitForSelector('.is-front button.ar-card');
        const quieto = () => page.waitForFunction(() => _ar.raf === 0, null, { timeout: 6000 });
        const num = () => page.evaluate(() => document.getElementById('ar-num').textContent);
        const q = () => page.textContent('#ar-q');
        const card = v => page.locator('.ar-col.is-front button.ar-card[data-v="' + v + '"]');
        const toca = v => touch ? card(v).tap() : card(v).click();
        await quieto();
        ok(T + 'abre con todo el catálogo y la primera pregunta', await num() === '248' && /modelo/i.test(await q()), await num());
        const cabe = () => page.evaluate(() => { const s = document.getElementById('ar-stage').getBoundingClientRect();
            return [...document.querySelectorAll('.ar-col.is-front .ar-card, .ar-col.is-front .ar-final')].filter(e => getComputedStyle(e).opacity > 0.9).every(e => { const r = e.getBoundingClientRect(); return r.left >= s.left - 1 && r.right <= s.right + 1 && r.top >= s.top && r.bottom <= s.bottom; }); });
        ok(T + 'las opciones caben completas', await cabe());
        await toca('CL4'); await quieto();
        ok(T + 'al elegir, el número baja y llega la siguiente pregunta', await num() === '145' && /año/.test(await q()), await num());
        ok(T + 'número, pregunta y opciones quedan juntos a la vista', await page.evaluate(() => { const a = document.querySelector('.ar-head').getBoundingClientRect(), b = document.getElementById('ar-stage').getBoundingClientRect(); return a.top >= 0 && b.bottom <= innerHeight; }));
        await toca('26 MODEL'); await toca('1600CC GAMMA-II').catch(() => {}); await quieto();
        ok(T + 'se puede tocar sin esperar a que termine de moverse', await num() === '30', await num());
        const vivos = await page.evaluate(() => _ar.dots.filter(d => d.live && d.a > 0.9).length);
        ok(T + 'hay un punto por configuración que queda', vivos === 30, vivos);
        ok(T + 'cada punto está dentro de su opción', await page.evaluate(() => { const s = document.getElementById('ar-stage').getBoundingClientRect(), c = [...document.querySelectorAll('.ar-col.is-front button.ar-card')].map(e => e.getBoundingClientRect());
            return _ar.dots.filter(d => d.live).every(d => { const r = c[d.i]; return d.x + s.left > r.left && d.x + s.left < r.right && d.y + s.top > r.top && d.y + s.top < r.bottom; }); }));

        // Regresar: ‹ Atrás, y tocar un paso del rastro
        await page.click('#ar-back'); await quieto();
        ok(T + '‹ Atrás regresa a la decisión anterior con lo mismo que quedaba', await num() === '85' && /motor/.test(await q()), await num());
        if (touch && !red) {
            const c = await ctx.newCDPSession(page), b = await page.locator('#ar-stage').boundingBox(), y = b.y + 14, tp = async (type, x) => c.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
            await tp('touchStart', b.x + 60); for (let x = 80; x <= 260; x += 20) { await tp('touchMove', b.x + x); await page.waitForTimeout(12); }
            const lejos = await page.evaluate(() => _ar.D - _ar.cam.x);
            await tp('touchEnd'); await quieto();
            ok(T + 'el escenario sigue al dedo y al soltar regresa un paso', lejos > 0.3 && /año/.test(await q()) && await page.evaluate(() => document.querySelector('.platform-section.active').id) === 'platform-cop15', lejos + ' ' + await q());
            await toca('26 MODEL'); await quieto();
        }
        await page.locator('#ar-rail .ar-step').nth(1).click(); await quieto();
        ok(T + 'tocar un paso del rastro regresa a él', await num() === '248' && /modelo/.test(await q()), await num());

        // Hasta el final, contestando lo que pregunte
        const meta = await page.evaluate(() => { const c = allConfigurations.find(x => x.Modelo === 'CL4' && x.REGION === 'EUROPE' && x['ENVIRONMENT PACKAGE'] === 'MILD HEV'); return c; });
        let pasos = 0;
        while (pasos < 12) {
            const f = await page.evaluate(() => _ar.m.current && _ar.m.current.field);
            if (!f) break;
            await toca(meta[f]); await quieto(); pasos++;
            if (!(await cabe())) ok(T + 'las opciones de ' + f + ' caben', false);
        }
        ok(T + 'llega a la configuración en ' + pasos + ' toques, no 11', pasos <= 8 && await num() === '1' && await page.evaluate(() => document.querySelector('[data-config-code]').textContent) === meta.codigo_config_text);
        ok(T + 'la tarjeta final cabe y dice la configuración', await cabe() && /CL4 · MY/.test(await page.textContent('.ar-final h3')));
        ok(T + 'los filtros del Alta quedaron completos', await page.evaluate(() => altaConfigMissing(allConfigurations, currentFilters, Object.keys(fieldMapping)).n === 1));
        await page.click('.ar-final button');
        ok(T + '"Seguir con el VIN" lleva al VIN', await page.evaluate(() => document.activeElement.id === 'vin'));

        // Buscador
        await page.fill('#cascade-search-input', 'europa wgn 27');
        const hits = await page.evaluate(() => [...document.querySelectorAll('.alta-hit')].map(e => e.innerText));
        ok(T + 'el buscador entiende "europa wgn 27" y no enseña dos iguales', hits.length > 1 && new Set(hits).size === hits.length, hits.length);
        await page.locator('.alta-hit').first().click(); await quieto();
        ok(T + 'elegir del buscador recorre el árbol hasta el final', await num() === '1' && await page.locator('.ar-final').count() === 1);

        // Empezar de nuevo y teclado
        await page.click('#ar-reset'); await quieto();
        ok(T + '↺ regresa a todo el catálogo sin dejar restos', await num() === '248' && await page.locator('.ar-final').count() === 0 && await page.evaluate(() => Object.keys(currentFilters).length === 0));
        await card('BL7m').focus(); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); await quieto();
        ok(T + 'con el teclado: flechas y Enter, y el foco pasa a lo que sigue', await num() === '145' && await page.evaluate(() => !!document.activeElement.closest('.is-front')), await num());
        await page.keyboard.press('ArrowLeft'); await quieto();
        ok(T + 'flecha izquierda regresa', await num() === '248');
        if (!touch) {
            await card('CL4MH').hover(); await page.waitForTimeout(350);
            ok(T + 'al pasar por una opción se asoma lo que abre', /Después: /.test(await page.locator('.ar-ghost-t').last().textContent()) && await page.evaluate(() => _ar.hover === 'CL4MH'));
        }
        // Registrar: incompleta dice qué falta; completa, se da de alta con esa configuración
        const avisos = () => page.evaluate(() => [...document.querySelectorAll('#toast-container *')].map(e => e.textContent).join(' '));
        await page.fill('#vin', 'KNAB2512ATT123456');
        await page.evaluate(() => { document.getElementById('vehiclePurpose').value = 'EO-Emisiones'; document.getElementById('reg_operator').value = 'Ana'; selectCascadeChip('Modelo', 'BL7m'); confirmAlta(); });
        await page.waitForTimeout(200);
        ok(T + 'con la configuración incompleta dice qué falta y no registra', /Falta elegir: .*motor/.test(await avisos()) && await page.evaluate(() => db.vehicles.length) === 0, await avisos());
        const cod = await page.evaluate(() => { const c = allConfigurations.find(x => x.Modelo === 'BL7m' && x.REGION === 'MEXICO'); cascadePickConfig(c); confirmAlta(); return c.codigo_config_text; });
        await page.waitForTimeout(400);
        await page.locator('#modalConfirm button[onclick*="saveNewVehicle"]').click();
        await page.waitForFunction(() => db.vehicles.length === 1, null, { timeout: 4000 }).catch(() => {});
        ok(T + 'completa, se registra con esa configuración y el árbol vuelve a empezar', await page.evaluate(c => db.vehicles.length === 1 && db.vehicles[0].configCode === c && !Object.keys(cascadeSelections).length, cod));

        const g = await page.evaluate(() => ({ x: document.documentElement.scrollWidth - innerWidth, alto: document.getElementById('platform-cop15').scrollHeight / innerHeight, chico: [...document.querySelectorAll('.ar-tree button')].filter(e => e.offsetParent && e.offsetHeight < 34).length }));
        ok(T + 'sin desborde ni botones chicos', g.x <= 0 && !g.chico, JSON.stringify(g));
        ok(T + 'sin errores de JavaScript', !errs.length, errs.slice(0, 3).join(' | '));
        await ctx.close();
    }));
    await browser.close();
    console.log(fallas ? 'v3500: ' + fallas + ' FALLAS' : 'v3500: todo ok');
    process.exitCode = fallas ? 1 : 0;
})();
