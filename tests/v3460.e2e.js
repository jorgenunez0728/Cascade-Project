// Verificación en navegador de 3.46.0 — el cambio de año, con el reloj fijo en enero de 2027.
const path = require('path');
const { chromium } = require('playwright');
const REPO = path.resolve(__dirname, '..');
const fallos = [];
const chk = (n, c, d) => { console.log((c ? '  ok  ' : '  FALLA  ') + n + (c || d === undefined ? '' : ' — ' + (typeof d === 'string' ? d : JSON.stringify(d)))); if (!c) fallos.push(n); };
const SEED = () => {
    localStorage.setItem('kia_help_dismissed', JSON.stringify({ '*': true }));
    localStorage.setItem('kia_tour_done', '1');
    ['global', 'today', 'testplan', 'inventory', 'panel', 'cop', 'cop15'].forEach(m => localStorage.setItem('kia_tour_done_' + m, '1'));
};
const DATOS = () => {
    uiEnhanceObserve(); document.getElementById('auth-overlay').remove();   // sin pasar por el PIN
    authState.currentUser = { id: 'u1', name: 'Ana', role: 'Assistant Manager / Manager' }; authState.sessionActive = true;
    const cfg = { id: 'c1', desc: 'CL4-5DR', mod: 'CL4', my: '27 MODEL', tx: '6MT', ep: '0', reg: 'PRE-EURO 7', drv: 'LHD', eng: '1000cc KAPPA PE', tire: '205', rgn: 'EUROPE', body: '5DR', engpkg: '0',
        hist: 11000, histAsOf: '2026-12-10', m: [800, 900, 700], total: 2400 };
    tpState.planData = [cfg]; tpState.months = ['Dec-26', 'Jan-27', 'Feb-27']; tpState.planFirstMonth = 'Dec-26'; tpState.planImportDate = '2026-12-10T18:00:00Z';
    const coc = { f0: 102.5, f1: 0.147, f2: 0.03331, tm: 1506, mr: 43.2, co2Target: 129, workOrder: 'WO1' };
    db.vehicles = ['2026-09-01', '2026-10-01', '2026-12-29'].map((d, i) => ({ id: 'v' + i, vin: 'KNAXX0000000000' + i, status: 'archived', purpose: 'COP-Emisiones', registeredAt: d + 'T08:00:00Z', timeline: [],
        config: { 'Modelo': 'CL4', 'ENGINE CAPACITY': '1000cc KAPPA PE', 'TRANSMISSION': '6MT', 'MODEL YEAR (VIN)': '27 MODEL', 'EMISSION REGULATION': 'PRE-EURO 7', 'ENVIRONMENT PACKAGE': '0', 'ENGINE PACKAGE': '0', 'BODY TYPE': '5DR', 'REGION': 'EUROPE' },
        homolog: coc, testData: { targetA: 102.5, targetB: 0.147, targetC: 0.03331, etw: 1549.2, testDatetime: d + 'T10:00', gasResults: { aprobador: { values: { CO: 0.2, THC: 0.03, NMHC: 0.02, NOx: 0.01 } } } } }));
    saveDB(); tpSave();
};
const CSV = 'codigo_config,codigo_config_text,Modelo,MODEL YEAR (VIN),TRANSMISSION,ENVIRONMENT PACKAGE,EMISSION REGULATION,DRIVE TYPE,ENGINE CAPACITY,TIRE ASSY,REGION,BODY TYPE,ENGINE PACKAGE,count_hist,Jan-27,Feb-27,Mar-27,Total_Calc\n' +
    'c1,CL4-5DR,CL4,27 MODEL,6MT,0,PRE-EURO 7,LHD,1000cc KAPPA PE,205,EUROPE,5DR,0,23000,900,700,800,2400';

(async () => {
    const b = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
    for (const vp of [{ width: 1280, height: 900 }, { width: 427, height: 840 }]) {
        console.log('\n== ' + vp.width + '×' + vp.height + ' · 8 de enero de 2027 ==');
        const ctx = await b.newContext({ viewport: vp, timezoneId: 'America/Mexico_City' });
        const page = await ctx.newPage(), err = [];
        page.on('pageerror', e => err.push(e.message));
        await page.clock.install({ time: new Date('2027-01-08T16:00:00Z') });
        await page.route(/^https?:/, r => r.abort());
        await page.addInitScript(SEED);
        await page.goto('file://' + path.join(REPO, process.env.E2E_BUNDLE ? 'kia-emlab-unified.html' : 'index.html'));
        await page.clock.runFor(4000);
        await page.evaluate(DATOS);
        await page.evaluate(() => { switchPlatform('cop'); copSetView('overview'); });
        await page.clock.runFor(1200);
        const card = () => page.evaluate(() => { const c = document.querySelector('.cop-rep-card'); return c ? c.innerText.replace(/\s+/g, ' ') : ''; });
        chk('Panorama abre en 2027', /CoP 2027/i.test(await card()), await card());
        await page.locator('.cop-rep-card .ui-chips button', { hasText: '2026' }).click();
        await page.clock.runFor(600);
        let t = await card();
        chk('un toque y se ve el cierre de 2026: 3 de 6', /CoP 2026 · cierre al 31 dic/i.test(t) && /3 de 6 ensayos/.test(t), t);
        if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + '-pan-' + vp.width + '.png' });
        await page.locator('.cop-rep-card button', { hasText: 'Estatus de cierre 2026' }).click();
        await page.clock.runFor(600);
        const rep = await page.evaluate(() => ({ t: document.querySelector('.cop-rep-title').innerText, cut: document.getElementById('cop-rep-cut').value, note: document.querySelector('.cop-rep-note').innerText }));
        chk('el estatus de 2026 abre con corte 31 dic y no se guarda como el de esta semana', /2026/.test(rep.t) && rep.cut === '2026-12-31' && /no se guarda/.test(rep.note), rep);
        await page.evaluate(() => { copRepClose(); copSetView('validator'); });
        await page.clock.runFor(600);
        const val = await page.evaluate(() => Array.from(document.querySelector('[aria-label="Familia a evaluar"]').options).map(o => o.text));
        chk('el Validador ofrece las familias de 2026', val.length === 2 && /2026/.test(val[1]), val);
        if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + '-val-' + vp.width + '.png' });
        await page.evaluate(() => copSetView('europe')); await page.clock.runFor(500);
        chk('Europa sigue en 2026', /en 2026/.test(await page.evaluate(() => document.querySelector('.cop-eu-lead').innerText)));

        await page.evaluate(c => { copSetYear(2027); tpImportPlanCSV(c); }, CSV);
        await page.clock.runFor(400);
        const dlg = await page.evaluate(() => { const g = document.getElementById('globalModal'); return g ? g.innerText.replace(/\s+/g, ' ') : ''; });
        chk('el primer CSV de 2027 pregunta y sugiere 2026', /23,000/.test(dlg) && /todavía es lo producido en 2026/.test(dlg), dlg);
        if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + '-dlg-' + vp.width + '.png' });
        await page.locator('#globalModal button', { hasText: 'Es de 2026' }).click();
        await page.clock.runFor(800);
        const fin = await page.evaluate(() => { const v = c => { const m = copYearReportModel({ cutIso: c, force: true }); return [m.total.done, m.total.req, m.rows[0] && m.rows[0].vol]; }; return { a: v('2026-12-31'), b: v(localToday()), modal: !!document.getElementById('globalModal') }; });
        chk('2026 cierra con 23,000 y 2027 pide 3 por 2,400', fin.a[2] === 23000 && fin.a[0] === 3 && fin.b[2] === 2400 && fin.b[1] === 3 && !fin.modal, fin);
        const over = await page.evaluate(() => { switchPlatform('cop'); copSetView('overview'); return document.documentElement.scrollWidth - innerWidth; });
        chk('nada se desborda', over <= 1, over);
        chk('sin errores de página', err.length === 0, err);
        await ctx.close();
    }
    await b.close();
    console.log(fallos.length ? '\n' + fallos.length + ' FALLA(S)' : '\nTodo bien');
    if (fallos.length) process.exitCode = 1;
})();
