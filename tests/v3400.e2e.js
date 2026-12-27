// Verificación en navegador de 3.40.0 — Hoy y mañana + Llegó una unidad.
// Teléfono de 427×840 con toque, martes 20-oct-2026 a las 9:40 (reloj fijo), rol Técnico:
//  - la tarjeta de HOY sale sola del preacondicionamiento y no repite en "Te toca";
//  - VIN → propuesta con su llanta → alta → paso 1 de Operación, y al guardar el
//    preacondicionamiento la unidad pasa a "Mañana";
//  - re-test, VIN ya abierto, VIN sin historia (año puesto), fila del plan (solo pide el VIN);
//  - ICMS en la hoja y después desde HOY; el Alta no guarda una configuración incompleta;
//  - nada se desborda a 360, 427 y 1280.
const { chromium } = require('playwright');
const path = require('path');
const CHROME = process.env.CHROME_PATH || '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const REPO = path.resolve(__dirname, '..');
const ICMS = path.join(__dirname, 'fixtures', 'icms', 'VIN_432873_1790797415928.xlsx');
const fallos = [];
function chk(nombre, cond, detalle) {
    if (cond) { console.log('  ok  ' + nombre); return; }
    fallos.push(nombre); console.log('  FALLA  ' + nombre + (detalle !== undefined ? ' — ' + detalle : ''));
}

const SEED = () => {
    if (localStorage.getItem('kia_tour_done')) return;
    localStorage.setItem('kia_auth_session', JSON.stringify({ operatorId: 'beto', operatorName: 'Beto Técnico', expiresAt: '2027-12-31T00:00:00Z' }));
    localStorage.setItem('kia_panel_v1', JSON.stringify({ operators: [{ id: 'beto', name: 'Beto Técnico', role: 'Técnico', active: true }], tasks: [], projects: [], alerts: [] }));
    localStorage.setItem('kia_fb_sync_modules', '{}');
    localStorage.setItem('kia_help_dismissed', JSON.stringify({ today: true }));
    localStorage.setItem('kia_tour_done', '1');
    ['global', 'today', 'testplan', 'inventory', 'panel', 'cop', 'cop15'].forEach(m => localStorage.setItem('kia_tour_done_' + m, '1'));
};

(async () => {
    const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
    const ctx = await browser.newContext({ viewport: { width: 427, height: 840 }, hasTouch: true, isMobile: true, timezoneId: 'America/Mexico_City', locale: 'es-MX' });
    await ctx.route(/^https?:/, r => r.abort());
    const page = await ctx.newPage();
    const errores = []; page.on('pageerror', e => errores.push(e.message));
    await page.clock.install({ time: new Date('2026-10-20T09:40:00-06:00') });
    await page.addInitScript(SEED);
    await page.goto('file://' + REPO + '/index.html');
    // El reloj es del navegador simulado: se adelanta a mano y se deja un respiro real al hilo.
    const paso = async (ms) => { await page.clock.runFor(ms || 600); await page.waitForTimeout(120); };
    await paso(4000); await paso(3000);

    await page.evaluate(() => {
        const F = Object.keys(fieldMapping), eu = allConfigurations.filter(c => c.REGION === 'EUROPE' && c['EMISSION REGULATION'] === 'PRE-EURO 7' && c.Modelo === 'CL4');
        const fam = c => tpTireGroupKey(tpCfgFromCatalogRow(c)), g = {};
        eu.forEach(c => (g[fam(c)] = g[fam(c)] || []).push(c));
        const gr = Object.values(g).filter(l => l.length > 1);           // con varias llantas
        const mx = allConfigurations.filter(c => c.REGION === 'MEXICO');
        window.__A = gr[0]; window.__B = gr[1]; window.__M = mx;
        tpState.months = ['Oct-26', 'Nov-26', 'Dec-26'];
        tpState.planData = allConfigurations.map((c, i) => { const x = tpCfgFromCatalogRow(c); delete x._catalogOnly; x.m = [100 + i, 200, 150]; x.total = 450 + i; x.hist = 300; return x; });
        tpState.rules = [{ region: '*', regulation: '*', ratio: 1, per: 1000, label: 'Todas' }];
        tpState.weeklyPlans = [
            { id: 1, planId: 'p1', weekDate: '2026-10-19', created: '2026-10-16T10:00:00Z', accepted: true, acceptedDate: '2026-10-16', items: [Object.assign({}, tpCfgFromCatalogRow(mx[0]), { uid: 'u1', testDay: 'jue', preconDay: 'mie', purpose: 'COP-Emisiones', completed: false })] },
            { id: 2, planId: 'p2', weekDate: '2026-11-02', created: '2026-10-17T10:00:00Z', items: [Object.assign({}, tpCfgFromCatalogRow(mx[5]), { uid: 'u9', testDay: 'mar', preconDay: 'lun', completed: false })] }];
        let n = 0;
        const res = { aprobador: { values: { CO: 0.2, THC: 0.03, NMHC: 0.02, NOx: 0.01 } }, liberador: { values: { CO: 0.2 } } };
        const mk = (row, vin, st, td, at) => { const v = { id: 'v' + (++n), vin, configCode: row.codigo_config_text, config: altaConfigFromCatalog(row, F), status: st, purpose: 'COP-Emisiones', registeredBy: 'Beto', registeredAt: at, timeline: [], testData: td || {}, notes: [] }; db.vehicles.push(v); return v; };
        const v0 = mk(gr[0][1], 'KNA6BA1D5T1000065', 'archived', { testDatetime: '2026-09-10T10:00', gasResults: res }, '2026-09-09T10:00:00Z');
        v0.homolog = { f0: 100, f1: 0.5, f2: 0.03, tm: 1500, mr: 45, co2Target: 130, workOrder: 'WO1', source: 'icms' };
        mk(gr[1][0], 'KNA6BA1D5T5000333', 'archived', { testDatetime: '2026-09-15T10:00', gasResults: res }, '2026-09-14T10:00:00Z');
        mk(gr[1][0], 'KNA6BA1D7T1000201', 'in-progress', { preconditioning: { datetime: '2026-10-19T09:30' } }, '2026-10-19T14:00:00Z').homolog = { f0: 100, f1: 0.5, f2: 0.03, tm: 1500, mr: 45, co2Target: 130 };
        mk(gr[1][0], 'KNA6BA1D7T1432873', 'registered', {}, '2026-10-20T15:00:00Z');
        saveDB(); tpSave(); tpInvalidateCache(); dailyDashRender();
    });
    await paso(800);
    const card = () => page.evaluate(() => { const o = {}; let k = ''; document.querySelectorAll('.dia-card .dia-sec, .dia-card .dia-row').forEach(e => { if (e.matches('.dia-sec')) { k = e.textContent; o[k] = []; } else o[k].push(e.innerText.replace(/\s+/g, ' ')); }); return o; });

    console.log('\n== HOY: hoy, mañana y esperando ==');
    let c = await card();
    chk('hoy: la que cumplió su reposo, con Probar', c['Hoy se prueba'].length === 1 && /000201.*Reposo cumplido.*Probar/.test(c['Hoy se prueba'][0]), JSON.stringify(c));
    chk('mañana vacío lo dice, y abajo está con qué llenarlo', /Todavía nada/.test(await page.innerText('.dia-empty')) && c['Están aquí, esperando'].length === 1 && /432873.*le faltan? \d de \d.*Preparar/.test(c['Están aquí, esperando'][0]), JSON.stringify(c['Están aquí, esperando']));
    const toca = await page.evaluate(() => ({ inbox: (document.querySelector('.dash-inbox') || document.querySelector('.dash-board')).innerText, cat: document.querySelector('.dash-cat-tile--cascade, .dash-cat-tile').innerText }));
    chk('"Te toca" no las repite, pero su categoría sí las cuenta', !/000201|432873/.test(toca.inbox) && /2 pendientes/.test(toca.cat), JSON.stringify(toca).slice(0, 300));

    console.log('\n== Falta su ICMS: se carga desde HOY ==');
    chk('la que no tiene ICMS lo dice; la que lo tiene, no', /Falta su ICMS/.test(c['Están aquí, esperando'][0]) && !/ICMS/.test(c['Hoy se prueba'][0]));
    // [3.42.0] El enlace abre la foto; el Excel queda a un toque. Al terminar, la app da los números para el dinamómetro.
    const excel = async sel => { await page.tap(sel); await paso(300); const [f] = await Promise.all([page.waitForEvent('filechooser'), page.tap('#icms-foto >> text=Tengo el Excel')]); return f; };
    const listo = async () => { const t = await page.innerText('.homo-dyno'); await page.tap('#globalModal button:has-text("Listo")'); await paso(300); return t; };
    let fc = await excel('.dia-row:has-text("432873") >> text=Falta su ICMS');
    await fc.setFiles(ICMS); await page.waitForTimeout(600); await paso(900);
    chk('y da los números para el dinamómetro', /102\.5/.test(await listo()));
    let h = await page.evaluate(() => db.vehicles.find(v => /432873$/.test(v.vin)).homolog);
    chk('el Técnico lo carga y queda la ficha del archivo', h && h.source === 'icms' && h.f0 > 0 && /432873/.test(h.icmsFile), JSON.stringify(h));
    chk('y consta que el archivo era de ese VIN', h && h.vinCheck === 'coincide', h && h.vinCheck);
    chk('y el aviso se quita', !/Falta su ICMS/.test(await page.innerText('.dia-card')));

    console.log('\n== Llegó una unidad: VIN → cuál es → preparar ==');
    await page.tap('.dia-new'); await paso(500);
    chk('abre con el cursor en el VIN', await page.evaluate(() => document.activeElement.id) === 'dia-vin');
    await page.fill('#dia-vin', 'kna6ba1d6t1ooo222'); await paso(300);
    const hoja = await page.evaluate(() => ({ vin: document.getElementById('dia-vin').value, note: document.getElementById('dia-vin-note').textContent, n: document.querySelectorAll('.dia-prop').length, txt: document.getElementById('dia-l-body').innerText,
        btns: [...document.querySelectorAll('.dia-prop')].map(p => p.querySelectorAll('.dia-l-pick').length), code: __A[1].codigo_config_text }));
    chk('mayúsculas, y la O se vuelve cero (y se dice)', hoja.vin === 'KNA6BA1D6T1000222' && /cambié por 0/.test(hoja.note) && /VIN correcto/.test(hoja.note), JSON.stringify([hoja.vin, hoja.note]));
    chk('propone las de VIN parecido, con su llanta', hoja.n === 2 && hoja.btns.every(b => b > 1) && /VIN como el de …000065|VIN como el de …432873/.test(hoja.txt), hoja.txt.slice(0, 300));
    chk('y dice si hace falta', /le faltan? \d de \d|ya cumplió|queda cubierta/.test(hoja.txt));
    await page.tap('.dia-prop:has-text("5DR") .dia-l-pick'); await paso(300);
    const lista = await page.innerText('#dia-llegada');
    chk('ya elegida: veredicto, propósito e ICMS opcional', /Sí te sirve/.test(lista) && /Foto de su ICMS/.test(lista) && /o el Excel/.test(lista) && await page.inputValue('#dia-purpose') === 'COP-Emisiones', lista.slice(0, 300));
    await page.setInputFiles('.dia-l-icms input[type=file]', ICMS); await page.waitForTimeout(600); await paso(400);
    chk('el ICMS de otra unidad se rechaza', /es del VIN …432873, que no es éste/.test(await page.innerText('.dia-l-icms')));
    const antes = await page.evaluate(() => db.vehicles.length);
    await page.tap('.dia-l-main'); await paso(2500); await paso(1500);
    const v = await page.evaluate(() => { const v = db.vehicles[db.vehicles.length - 1]; return { n: db.vehicles.length, vin: v.vin, code: v.configCode, st: v.status, by: v.registeredBy, sess: v.registeredSessionUser, hom: v.homolog, pur: v.purpose, keys: Object.keys(v.config).length,
        hoja: !!document.getElementById('dia-llegada'), cards: document.body.classList.contains('op-cards'), paso: (document.querySelector('.oc-head-sub') || {}).textContent, scroll: document.body.classList.contains('ficha-open') }; });
    chk('una sola alta, completa, a nombre de la sesión', v.n === antes + 1 && v.vin === 'KNA6BA1D6T1000222' && v.code !== 'MANUAL' && v.by === 'Beto Técnico' && v.sess === 'Beto Técnico' && v.keys === 11 && v.hom === null, JSON.stringify(v));
    chk('y queda en Recepción, lista para prepararla', !v.hoja && !v.scroll && v.cards && /Paso 1 de 6 · Recepción/.test(v.paso), JSON.stringify([v.cards, v.paso]));

    console.log('\n== Guardar el preacondicionamiento la pasa a mañana ==');
    await page.evaluate(() => { opCardsGoToKey('precond'); }); await paso(500);
    await page.evaluate(() => { cascadeSetField('precond_datetime', '2026-10-20T09:45'); cascadeSetField('precond_responsible', 'Beto Técnico'); saveProgress({ silent: true }); switchPlatform('today'); });
    await paso(1500);
    c = await card();
    chk('sin capturar nada más', (c['Mañana se prueba'] || []).length === 1 && /000222.*En reposo hasta hoy a las 9:45/.test(c['Mañana se prueba'][0]) && !/000222/.test(JSON.stringify(c['Están aquí, esperando'])), JSON.stringify(c));

    fc = await excel('.dia-row:has-text("000222") >> text=Falta su ICMS');
    await fc.setFiles({ name: 'coeficientes.xlsx', mimeType: 'application/octet-stream', buffer: require('fs').readFileSync(ICMS) }); await page.waitForTimeout(600); await paso(400);
    const sinVin = () => page.evaluate(() => db.vehicles.find(v => /000222$/.test(v.vin)).homolog);
    chk('un ICMS sin VIN en el nombre pregunta antes de escribir', /no trae VIN/.test(await page.innerText('#_cfm_msg')) && !(await sinVin()));
    await page.tap('button:has-text("Sí, cargarlo")'); await paso(700); await listo();
    h = await sinVin();
    chk('y al confirmarlo queda dicho que no se pudo comprobar', h && h.f0 > 0 && h.vinCheck === 'sin-dato', JSON.stringify(h));

    console.log('\n== Re-test, VIN abierto y VIN sin historia ==');
    await page.evaluate(() => diaLlegadaOpen({ vin: 'KNA6BA1D5T1000065' })); await paso(400);
    let t = await page.innerText('#dia-llegada');
    chk('re-test: no pregunta nada, y el ICMS es el de antes', /Es un re-test/.test(t) && /ICMS: el de su prueba anterior \(WO WO1\)/.test(t) && await page.locator('.dia-l-main').count() === 1, t.slice(0, 400));
    await page.tap('.dia-l-second'); await paso(900);
    const rt = await page.evaluate(() => { const v = db.vehicles[db.vehicles.length - 1], a = db.vehicles[0]; return { code: v.configCode === a.configCode, h: v.homolog, otra: v.id !== a.id, act: document.querySelector('.platform-section.active').id }; });
    chk('"Solo dar de alta" se queda en HOY y copia la ficha', rt.code && rt.otra && rt.h.source === 'retest' && rt.h.f0 === 100 && rt.act === 'platform-today', JSON.stringify(rt));
    await page.evaluate(() => diaLlegadaOpen({ vin: 'KNA6BA1D6T1000222' })); await paso(400);
    t = await page.innerText('#dia-llegada');
    chk('un VIN ya abierto no se duplica: se abre', /ya está dada de alta/.test(t) && /Abrirla en Operación/.test(t) && !/Dar de alta y/.test(t), t);
    await page.evaluate(() => diaLlegadaClose());
    await page.evaluate(() => { tpState.weeklyPlans = tpState.weeklyPlans.slice(1); tpWeekPlanInvalidate(); window.__pl = tpState.weeklyPlans; diaLlegadaOpen({ vin: '5XXAA4AA1T0000001' }); }); await paso(400);
    t = await page.innerText('#dia-llegada');
    await paso(900);
    const anio = await page.evaluate(() => ({ t: document.querySelector('#dia-l-body .cfg-sub').textContent, n: +document.getElementById('dia-pick-num').textContent, y: tpPickTreeRows().filter(g => tpMyNum(g.r.c.my) === 26).length }));
    chk('sin historia: se elige, con el año ya puesto por el VIN', /¿Qué configuración es\?/.test(t) && /MY26, por el VIN/.test(anio.t) && anio.n === anio.y, JSON.stringify(anio));
    await page.fill('#dia-pick-find', 'wgn cl4 europa'); await paso(400);
    chk('buscar en cualquier orden sin perder el cursor', await page.evaluate(() => document.activeElement.id) === 'dia-pick-find' && await page.locator('#dia-pick .tp-pick-row').count() > 0, await page.innerText('#dia-pick'));
    await page.fill('#dia-pick-find', ''); await paso(400);
    let toques = 0;
    while (!await page.locator('#dia-pick .ar-final [data-cfg]').count() && toques < 12) { await page.evaluate(() => document.querySelector('#dia-pick .is-front button.ar-card').click()); toques++; await paso(700); }
    await page.evaluate(() => document.querySelector('#dia-pick .ar-final [data-cfg]').click()); await paso(200);
    chk('y se llega al veredicto', await page.locator('.dia-verdict').count() === 1 && await page.locator('.dia-l-main').count() === 1, 'toques ' + toques);
    await page.evaluate(() => diaLlegadaClose());

    console.log('\n== Desde el plan: solo falta el VIN ==');
    await page.evaluate(() => { tpState.weeklyPlans.unshift({ id: 1, planId: 'p1', weekDate: '2026-10-19', created: '2026-10-16T10:00:00Z', accepted: true, acceptedDate: '2026-10-16', items: [Object.assign({}, tpCfgFromCatalogRow(__M[0]), { uid: 'u1', testDay: 'jue', preconDay: 'mie', purpose: 'EO-Emisiones', completed: false })] });
        tpWeekPlanInvalidate(); tpStartTestFromPlan('p1', 'u1'); }); await paso(400);
    chk('la hoja ya trae la configuración', /Del plan/.test(await page.innerText('#dia-llegada')) && !(await page.evaluate(() => window._pendingCop15Preload)));
    await page.fill('#dia-vin', '3KPA24AD1TE900001'); await paso(300);
    chk('con el VIN queda lista, con el propósito de la fila', await page.inputValue('#dia-purpose') === 'EO-Emisiones' && await page.locator('.dia-l-main').count() === 1);
    await page.tap('.dia-l-second'); await paso(700);
    const pl = await page.evaluate(() => db.vehicles[db.vehicles.length - 1].fromPlanItem);
    chk('y queda ligada a su fila', pl && pl.planId === 'p1' && pl.itemUid === 'u1' && pl.variantChanged === false, JSON.stringify(pl));

    console.log('\n== El Alta de siempre ==');
    await page.evaluate(() => dashGo('cop15', 'alta')); await paso(1200);
    const inc = await page.evaluate(() => {
        document.getElementById('vin').value = 'KNA6BA1D9T1000777';
        const p = document.getElementById('vehiclePurpose'); p.value = 'COP-Emisiones';
        const o = document.getElementById('reg_operator'); if (!o.value) o.value = [...o.options].map(x => x.value).filter(Boolean)[0];
        resetCascadeTree(); selectCascadeChip('Modelo', 'CL4');
        const n = db.vehicles.length; confirmAlta();
        return { modal: document.getElementById('modalConfirm').style.display, toast: document.body.innerText.match(/Falta elegir:[^\n]*/), n: db.vehicles.length === n };
    });
    chk('solo el modelo ya no se guarda como MANUAL: dice qué falta', inc.modal !== 'flex' && inc.toast && /año/.test(inc.toast[0]) && inc.n, JSON.stringify(inc));
    const comp = await page.evaluate(() => { cascadePickConfig(__A[0]); confirmAlta(); const m = document.getElementById('modalConfirm').style.display, tx = document.getElementById('summaryBody').innerText; saveNewVehicle(); const v = db.vehicles[db.vehicles.length - 1]; return { m, tx, code: v.configCode === __A[0].codigo_config_text, vin: v.vin, vacio: document.getElementById('vin').value }; });
    chk('completa: se registra igual que antes y se limpia', comp.m === 'flex' && comp.code && comp.vin === 'KNA6BA1D9T1000777' && comp.vacio === '', JSON.stringify(comp).slice(0, 300));
    await paso(500);
    await page.evaluate(() => { document.getElementById('vin').value = 'KNA6BA1D0T1000888'; document.querySelector('.dia-banner button').click(); }); await paso(400);
    chk('"Empezar por el VIN" se lleva lo tecleado', await page.inputValue('#dia-vin') === 'KNA6BA1D0T1000888');
    await page.keyboard.press('Escape'); await paso(200);
    chk('Esc la cierra', await page.locator('#dia-llegada').count() === 0);
    chk('"Pendientes esta semana" lee el plan de esta semana, no el último creado', await page.evaluate(() => { const s = tpGetAltaSuggestion(__M[0].codigo_config_text); return s.weeklyPending.length === 1 && s.weeklyPending[0].uid === 'u1'; }));

    console.log('\n== Anchos ==');
    await page.evaluate(() => { switchPlatform('today'); }); await paso(800);
    for (const w of [360, 427, 1280]) {
        await page.setViewportSize({ width: w, height: 840 }); await paso(400);
        const d = await page.evaluate(() => { const lim = document.documentElement.clientWidth; return { sw: document.documentElement.scrollWidth - lim, mal: [...document.querySelectorAll('.dia-card *')].filter(e => e.getBoundingClientRect().right > document.querySelector('.dia-card').getBoundingClientRect().right + 1).length }; });
        await page.evaluate(() => diaLlegadaOpen({ vin: 'KNA6BA1D8T1000999' })); await paso(300);
        const s = await page.evaluate(() => { const b = document.querySelector('.dia-l-scroll'), sh = document.querySelector('#dia-llegada .ficha-sheet').getBoundingClientRect(); return { over: b.scrollWidth - b.clientWidth, dentro: sh.left >= 0 && sh.right <= innerWidth + 1 }; });
        await page.evaluate(() => diaLlegadaClose());
        chk(w + ' px: nada se desborda', d.sw <= 0 && d.mal === 0 && s.over <= 0 && s.dentro, JSON.stringify([d, s]));
    }
    chk('sin errores de JS', errores.length === 0, errores.join(' | '));
    await browser.close();
    console.log(fallos.length ? '\n' + fallos.length + ' FALLAS' : '\nTodo bien');
    process.exitCode = fallos.length ? 1 : 0;
})();
