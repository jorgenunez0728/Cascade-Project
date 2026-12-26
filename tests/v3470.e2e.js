// [3.47.0] Encabezado de un renglón, un solo menú, un solo número de alertas y avisos que no tapan.
const { chromium } = require('playwright'), path = require('path');
const URL = 'file://' + path.join(__dirname, '..', process.env.BUNDLE ? 'kia-emlab-unified.html' : 'index.html');
let bad = 0; const chk = (t, c, x) => { if (!c) bad++; console.log((c ? '  ✓ ' : '  ✗ ') + t + (c ? '' : ' → ' + JSON.stringify(x))); };
const seed = () => { localStorage.setItem('kia_fb_sync_modules', '{}'); localStorage.setItem('kia_tour_done', '1');
    ['today', 'testplan', 'inventory', 'panel', 'cop', 'cop15'].forEach(m => localStorage.setItem('kia_tour_done_' + m, '1')); };
async function run(b, w, h) {
    const p = await b.newPage({ viewport: { width: w, height: h }, hasTouch: w < 1100 }); const errs = [];
    p.on('pageerror', e => errs.push(e.message)); await p.route(/^https?:/, r => r.abort()); await p.addInitScript(seed);
    await p.goto(URL); await p.waitForFunction(() => typeof dashGo === 'function' && document.readyState === 'complete');
    await p.waitForTimeout(700);
    await p.evaluate(() => { const o = document.getElementById('auth-overlay'); if (o) o.remove();
        authState.currentUser = { id: 'u1', name: 'Persona Demo', role: 'Assistant Manager / Manager' }; authState.sessionActive = true;
        invPreloadData(); uiNavHints(document); ['tp', 'inv', 'pn'].forEach(uiTabGroupsInit); uiTabRolesApply(); uiEnhanceObserve(); pnUpdateBadges(); });
    const T = w + ' px · ';
    const go = async js => { await p.evaluate(js); await p.waitForTimeout(350); await p.evaluate(() => scrollTo(0, 0)); };
    const vis = sel => p.evaluate(s => { const e = document.querySelector(s); if (!e) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; }, sel);

    const nav = { arriba: await vis('#ptab-plan'), abajo: await vis('#bottomNav') };
    chk(T + 'un solo menú a la vista', nav.arriba !== nav.abajo && nav.arriba === (w > 1024), nav);
    chk(T + 'buscar, crear y ayuda en un solo lugar', (await vis('#uiActionBar')) === (w > 1024) && (await vis('.topbar-quick')) === (w <= 1024));

    const SCR = [['Plan', "switchPlatform('testplan')", '#tp-content'], ['Pruebas', "switchPlatform('cop15')", '.tab-panel.active'], ['Consumibles', "dashGo('inventory','inv-equipment')", '#inv-content'],
        ['Datos', "dashGo('panel','pn-alerts')", '#pn-alpine-root, #pn-content'], ['CoP', "switchPlatform('cop')", '.cop-nav']];
    for (const [n, js, sel] of SCR) {
        await go(js);
        const m = await p.evaluate(s => { const L = [...document.querySelectorAll(s)].map(e => e.getBoundingClientRect()).filter(r => r.height > 0); const r = L[0];
            return { y: r ? Math.round(s === '.cop-nav' ? r.bottom : r.top) : null, ancho: document.documentElement.scrollWidth - innerWidth }; }, sel);
        const tope = w > 1024 ? 0.30 : 0.25;
        chk(T + n + ': el contenido empieza en el ' + Math.round(m.y / h * 100) + ' % (tope ' + tope * 100 + ' %)', m.y !== null && m.y / h <= tope, m);
        chk(T + n + ': la página no se desborda de lado', m.ancho <= 1, m);
        const pt = await p.evaluate(() => [...document.querySelectorAll('[data-help-screen]')].filter(b => b.offsetWidth).map(b => b.classList.contains('is-new')));
        chk(T + n + ': el "?" lleva punto si no se ha leído', pt.length === 1 && pt[0] === true, pt);
    }
    if (w < 600) {
        await go("switchPlatform('cop15')");
        const t = await p.evaluate(() => { const b = document.querySelector('#platform-cop15 .tabs'); return { sobra: b.scrollWidth - b.clientWidth, alto: Math.min(...[...b.children].filter(x => x.offsetWidth).map(x => x.offsetHeight)) }; });
        chk(T + 'las seis pestañas de Pruebas caben', t.sobra <= 1 && t.alto >= 44, t);
        const bar = await p.evaluate(() => { const r = [...document.querySelectorAll('.platform-bar > *')].filter(e => e.offsetWidth).map(e => e.getBoundingClientRect()); return { filas: new Set(r.map(x => Math.round((x.top + x.height / 2) / 12))).size, der: Math.max(...r.map(x => x.right)), alto: document.querySelector('.platform-bar').offsetHeight }; });
        chk(T + 'la barra de arriba es un renglón y no se sale', bar.alto <= 56 && bar.der <= w + 1, bar);
    }
    // La ayuda: explica ESTA pantalla y se le quita el punto.
    await go("dashGo('inventory','inv-equipment')");
    await p.evaluate(() => [...document.querySelectorAll('[data-help-screen]')].find(b => b.offsetWidth).click());
    const ay = await p.evaluate(() => ({ txt: (document.querySelector('.custom-modal-overlay') || {}).innerText || '', tit: HELP_TABS['inv-equipment'].title, nuevo: !!document.querySelector('[data-help-screen].is-new') }));
    chk(T + 'el "?" abre la ayuda de la pantalla y se queda sin punto', ay.txt.includes(ay.tit) && !ay.nuevo, ay);
    await p.evaluate(() => _helpCloseModal());

    // Un solo número.
    const al = await p.evaluate(() => { const c = pnAlertGroupCounts(pnActiveAlertGroups()); pnUpdateBadges(); return { total: c.total, frase: pnAlertCountsText(c), tab: document.getElementById('pn-alerts-badge').textContent, nav: document.getElementById('bnav-alerts-badge').textContent }; });
    chk(T + 'DATOS y el menú de abajo dicen el mismo número', al.total > 0 && parseInt(al.tab, 10) === al.total && +al.nav === al.total, al);
    await go("switchPlatform('today')");
    const pulso = await p.evaluate(() => { const t = [...document.querySelectorAll('.dash-pulse-tile')].find(x => /Atención/.test(x.textContent)); return t.querySelector('.dash-pulse-sub').textContent; });
    chk(T + 'el Pulso lo dice con la misma frase', pulso === al.frase, { pulso, frase: al.frase });
    await go("dashGo('inventory','inv-dashboard')"); await p.waitForTimeout(200);
    const inv = await p.evaluate(() => ({ h: (document.querySelector('.inv-al-head') || {}).innerText || '', f: pnAlertCountsText(pnAlertGroupCounts(pnAlertGroupsOfInventory(pnActiveAlertGroups()))) }));
    chk(T + 'Consumibles usa los mismos recuadros', inv.h.includes(inv.f), inv);
    const seedOld = await p.evaluate(() => { const g = invState.gases[0]; const v = g.validUntil, s = g.status; g.validUntil = '2020-01-01'; g.status = 'In use';
        const a = pnGetActiveAlerts().filter(x => x.kind === 'gas-vencido').length; g.status = 'Empty'; const e = pnGetActiveAlerts().filter(x => x.kind === 'gas-vencido').length; g.validUntil = v; g.status = s; return [a, e]; });
    chk(T + 'un cilindro vencido sale en Alertas; vacío, no', seedOld[0] === 1 && seedOld[1] === 0, seedOld);

    // Avisos: ni encabezado, ni pestañas, ni menú.
    await p.evaluate(() => { document.getElementById('toast-container') && (document.getElementById('toast-container').innerHTML = ''); showToast('Aviso de prueba', 'warning'); });
    await p.waitForTimeout(350);
    const to = await p.evaluate(() => { const r = document.querySelector('#toast-container .toast').getBoundingClientRect(); const n = document.getElementById('bottomNav').getBoundingClientRect(); return { top: r.top, bottom: r.bottom, right: r.right, nav: n.height ? n.top : innerHeight }; });
    chk(T + 'el aviso sale abajo y no tapa el menú', to.top > h / 2 && to.bottom <= to.nav && to.right <= w, to);
    await p.evaluate(() => { showConfirmDialog('¿Seguir?', 'Prueba', 'Sí'); });   // sin devolver la promesa: nadie va a contestar await p.waitForTimeout(200);
    const dl = await p.evaluate(() => { const t = document.querySelector('#toast-container .toast'); const b = [...document.querySelectorAll('.custom-modal-overlay button')].pop(); if (!t || !b) return null; const r = t.getBoundingClientRect(), q = b.getBoundingClientRect(); return { t: r.bottom, b: q.top }; });
    chk(T + 'con un diálogo abierto no tapa sus botones', dl && dl.t <= dl.b, dl);
    chk(T + 'sin errores de JavaScript', !errs.length, errs);
    await p.close();
}
(async () => { const b = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
    await Promise.all([[427, 840], [820, 1180], [1280, 800]].map(v => run(b, v[0], v[1]))); await b.close();
    console.log(bad ? '✗ ' + bad + ' fallas' : '✓ 3.47.0 en orden'); process.exitCode = bad ? 1 : 0; })();
