// Verificación en navegador de 3.39.0 — Operación en seis pasos.
// Teléfono de 427×840 con toque: una prueba europea de principio a fin como Técnico, solo con lo
// que nada más sabe quien opera; lo demás lo pone la app, a la vista. Además: guardar vacío no
// avanza, deslizar no guarda, "Todo conforme" respeta lo marcado y deja su renglón, VETS se
// adjunta desde aquí sin tocar otro vehículo abierto en Liberación, un reposo corto se pregunta,
// ✕ y la preferencia, tableta con cualquier rol, computadora con el formulario de siempre.
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const zlib = require('zlib');
const CHROME = process.env.CHROME_PATH || '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const REPO = path.resolve(__dirname, '..');

const fallos = [];
function chk(nombre, cond, detalle) {
    if (cond) { console.log('  ok  ' + nombre); return; }
    fallos.push(nombre + (detalle ? ' — ' + detalle : ''));
    console.log('  FALLA  ' + nombre + (detalle ? ' — ' + detalle : ''));
}

// ── .xlsx a partir de las hojas del fixture ─────────────────────────────
function colName(n) { let s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; }
const xmlEsc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function sheetXml(grid) {
    let x = '<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>';
    Object.keys(grid).map(Number).sort((a, b) => a - b).forEach(r => {
        x += '<row r="' + r + '">';
        Object.keys(grid[r]).map(Number).sort((a, b) => a - b).forEach(c => {
            const v = grid[r][c], ref = colName(c) + r;
            x += /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(v) ? '<c r="' + ref + '"><v>' + v + '</v></c>'
                : '<c r="' + ref + '" t="inlineStr"><is><t>' + xmlEsc(v) + '</t></is></c>';
        });
        x += '</row>';
    });
    return x + '</sheetData></worksheet>';
}
function zip(files) {
    const locals = [], centrals = []; let off = 0;
    Object.keys(files).forEach(name => {
        const raw = Buffer.from(files[name], 'utf8'), data = zlib.deflateRawSync(raw), nm = Buffer.from(name);
        const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(8, 8);
        lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(raw.length, 22); lh.writeUInt16LE(nm.length, 26);
        const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(8, 10);
        ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(raw.length, 24); ch.writeUInt16LE(nm.length, 28); ch.writeUInt32LE(off, 42);
        locals.push(lh, nm, data); centrals.push(ch, nm); off += 30 + nm.length + data.length;
    });
    const cd = Buffer.concat(centrals), eo = Buffer.alloc(22), n = centrals.length / 2;
    eo.writeUInt32LE(0x06054b50, 0); eo.writeUInt16LE(n, 8); eo.writeUInt16LE(n, 10); eo.writeUInt32LE(cd.length, 12); eo.writeUInt32LE(off, 16);
    return Buffer.concat(locals.concat([cd, eo]));
}
function xlsxFrom(fixtureName) {
    const g = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', fixtureName), 'utf8'));
    const names = ['Reporte'].concat(Object.keys(g));
    const files = {
        'xl/workbook.xml': '<?xml version="1.0"?><workbook xmlns:r="r"><sheets>' + names.map((n, i) =>
            '<sheet name="' + xmlEsc(n) + '" sheetId="' + (i + 1) + '"' + (i ? ' state="hidden"' : '') + ' r:id="rId' + (i + 1) + '"/>').join('') + '</sheets></workbook>',
        'xl/_rels/workbook.xml.rels': '<?xml version="1.0"?><Relationships>' + names.map((n, i) =>
            '<Relationship Id="rId' + (i + 1) + '" Target="worksheets/sheet' + (i + 1) + '.xml"/>').join('') + '</Relationships>',
        'xl/worksheets/sheet1.xml': sheetXml({ 1: { 1: 'Reporte de prueba' } })
    };
    names.slice(1).forEach((n, i) => { files['xl/worksheets/sheet' + (i + 2) + '.xml'] = sheetXml(g[n]); });
    return zip(files);
}


const SEED = () => {
    localStorage.setItem('kia_auth_session', JSON.stringify({ operatorId: 'beto', operatorName: 'Beto Técnico', expiresAt: new Date(Date.now() + 11 * 3600e3).toISOString() }));
    localStorage.setItem('kia_panel_v1', JSON.stringify({ operators: [{ id: 'beto', name: 'Beto Técnico', role: window.__rol || 'Técnico', active: true },
        { id: 'sara', name: 'Sara Signataria', role: 'Signatario', active: true }], tasks: [], projects: [], alerts: [] }));
    localStorage.setItem('kia_fb_sync_modules', JSON.stringify({}));
    localStorage.setItem('kia_help_dismissed', JSON.stringify({ '*': true }));
    localStorage.setItem('kia_tour_done', '1');
    ['global', 'today', 'testplan', 'inventory', 'panel', 'cop', 'cop15'].forEach(m => localStorage.setItem('kia_tour_done_' + m, '1'));
};
const VIN48 = '3KPFX51BXTE433243';

/** Tres pruebas liberadas de la misma configuración (la historia de la que propone la app) y la nueva. */
const sembrar = (page) => page.evaluate((VIN48) => {
    const row = allConfigurations.find(x => /EUROPE/i.test(x.REGION || '') && x['EMISSION REGULATION'] === 'PRE-EURO 7');
    const cfg = altaConfigFromCatalog(row, Object.keys(fieldMapping)), code = row.codigo_config_text;
    const v = (id, vin, status, td) => ({ id, vin, status, purpose: 'COP-Emisiones', configCode: code, config: Object.assign({}, cfg), registeredAt: '2026-10-01T15:00:00.000Z',
        archivedAt: status === 'archived' ? '2026-10-03T15:00:00.000Z' : undefined, timeline: [], testData: td || {} });
    const hist = () => ({ preconditioning: { tankCapacityL: 50, fuelTypeIn: 'RON95', fuelTypePre: 'Euro6', cycle: 'WLTP' }, testVerification: { mexWaitCheck: 'ok' } });
    db.vehicles = [v('h1', 'KNAHIST0000000001', 'archived', hist()), v('h2', 'KNAHIST0000000002', 'archived', hist()), v('h3', 'KNAHIST0000000003', 'archived', hist()),
        v('n1', VIN48, 'registered'), v('otro', 'KNAOTRO0000000009', 'ready-release')];
    db.vehicles[3].homolog = { f0: 120.5, f1: 0.35, f2: 0.031, tm: 1568, mr: 44.7, co2Target: 131, workOrder: 'WO1' };
    saveDB(); refreshAllLists();
}, VIN48);
const V = (page, id) => page.evaluate((id) => { const v = db.vehicles.find(x => x.id === id); return { status: v.status, td: v.testData, tl: v.timeline }; }, id || 'n1');
const paso = (page) => page.evaluate(() => {
    const s = _opc && !_opc.final ? _opc.steps[_opc.idx] : null;
    const vis = [...document.querySelectorAll('.oc-card')].filter(e => e.offsetParent !== null);
    return { active: opCardsActive(), key: opCardsCurrentKey(), final: !!(_opc && _opc.final), ask: s ? s.ask : [], auto: s ? s.auto.map(a => a.id) : [], vis: vis.length,
             head: (document.getElementById('oc-head') || {}).innerText || '', txt: (document.getElementById('oc-step') || {}).innerText || '', fin: (document.getElementById('oc-final') || {}).innerText || '',
             ancho: document.documentElement.scrollWidth - window.innerWidth, y: window.scrollY };
});
const chip = (page, id, v) => page.evaluate(([id, v]) => { [...document.getElementById(id)._chips.querySelectorAll('button')].find(b => b.getAttribute('data-v') === v).click(); }, [id, v]);
const guardar = async (page) => { await page.click('#oc-foot .oc-save'); await page.waitForTimeout(450); };

(async () => {
    const browser = await chromium.launch({ executablePath: CHROME });
    const errores = [];
    const abrir = async (opts, rol) => {
        const ctx = await browser.newContext(opts);
        const page = await ctx.newPage();
        page.on('pageerror', e => errores.push(e.message));
        page.on('dialog', d => { errores.push('dialog nativo: ' + d.message()); d.dismiss(); });
        if (rol) await page.addInitScript('window.__rol = ' + JSON.stringify(rol));
        await page.addInitScript(SEED);
        await page.goto('file://' + path.join(REPO, 'index.html'));
        await page.waitForFunction(() => typeof _bootStage !== 'undefined' && _bootStage === 'lista', null, { timeout: 15000 }).catch(() => {});
        await page.waitForTimeout(600);
        await sembrar(page);
        return page;
    };
    const TEL = { viewport: { width: 427, height: 840 }, isMobile: true, hasTouch: true };
    const page = await abrir(TEL);

    console.log('\n== Recepción: cuatro datos, lo demás lo pone la app ==');
    await page.evaluate(() => cascadeOpenInOperation('n1'));
    await page.waitForTimeout(900);
    let p = await paso(page);
    chk('entra solo a los pasos, en Recepción', p.active && p.key === 'recepcion' && /Paso 1 de 6/.test(p.head), p.head);
    chk('pregunta odómetro, nivel, presión y batería', p.ask.join() === 'op_odo,fuel_levelin,tire_pressure_in,battery_soc' && p.vis === 4, JSON.stringify(p));
    chk('dice a la vista qué pone la app y de dónde sale', /Lo pone la app/.test(p.txt) && /Beto Técnico/.test(p.txt) && /Tanque \(L\) 50/.test(p.txt) && /3 anteriores de esta configuración/.test(p.txt), p.txt);
    chk('empieza arriba y nada se sale de la pantalla', p.y === 0 && p.ancho <= 0, JSON.stringify({ y: p.y, ancho: p.ancho }));
    chk('abrir el paso no escribe nada', !((await V(page)).td.operator), JSON.stringify((await V(page)).td));
    await guardar(page);
    p = await paso(page);
    chk('Guardar vacío no avanza y marca los campos', p.key === 'recepcion' && await page.evaluate(() => document.getElementById('op_odo').getAttribute('aria-invalid') === 'true'));
    await page.fill('#op_odo', '120');
    await chip(page, 'fuel_levelin', '0.5');
    await page.fill('#tire_pressure_in', '34');
    await page.press('#tire_pressure_in', 'Enter');
    chk('Enter pasa al siguiente campo', await page.evaluate(() => document.activeElement.id) === 'battery_soc');
    await page.fill('#battery_soc', '88');
    chk('los campos no desaparecen al contestarlos', (await paso(page)).vis === 4);
    await page.press('#battery_soc', 'Enter');
    await page.waitForTimeout(450);
    p = await paso(page);
    let v = await V(page);
    chk('Enter en el último guarda y avanza', p.key === 'precond', p.key);
    chk('quedó lo tecleado', v.td.odometer === 120 && v.td.preconditioning.tirePressureInPsi === 34 && v.td.preconditioning.batterySocPct === 88, JSON.stringify(v.td));
    chk('y lo que puso la app', v.td.operator === 'Beto Técnico' && /^\d{4}-\d\d-\d\dT/.test(v.td.datetime || '') && v.td.preconditioning.fuelTypeIn === 'RON95' && Number(v.td.preconditioning.tankCapacityL) === 50, JSON.stringify(v.td));
    chk('las etapas que no han pasado siguen sin responsable ni fecha', !v.td.preconditioning.responsible && !v.td.preconditioning.datetime && !v.td.testResponsible && !v.td.testDatetime, JSON.stringify(v.td));

    console.log('\n== Deslizar y "Después" no guardan ==');
    const sw = await page.evaluate(async () => {
        let n = 0; const orig = window.saveProgress; window.saveProgress = function() { n++; return orig.apply(this, arguments); };
        const dz = (a, b) => { const el = document.querySelector('.oc-current'), mk = (x) => new Touch({ identifier: 1, target: el, clientX: x, clientY: 300 });
            el.dispatchEvent(new TouchEvent('touchstart', { touches: [mk(a)], changedTouches: [mk(a)], bubbles: true }));
            el.dispatchEvent(new TouchEvent('touchend', { touches: [], changedTouches: [mk(b)], bubbles: true })); };
        const k = [opCardsCurrentKey()];
        dz(360, 120); await new Promise(r => setTimeout(r, 200)); k.push(opCardsCurrentKey());
        dz(80, 330); await new Promise(r => setTimeout(r, 200)); k.push(opCardsCurrentKey());
        opCardsLater(); k.push(opCardsCurrentKey()); opCardsBack(); k.push(opCardsCurrentKey());
        window.saveProgress = orig;
        return { k: k.join(), n, p: db.vehicles.find(x => x.id === 'n1').testData.preconditioning.responsible };
    });
    chk('navegan ida y vuelta sin guardar ni llenar nada', sw.k === 'precond,previo,precond,previo,precond' && sw.n === 0 && !sw.p, JSON.stringify(sw));

    console.log('\n== Preacondicionamiento y reposo ==');
    await page.fill('#tire_pressure', '33'); await page.fill('#fuel_levelpre', '20'); await guardar(page);
    v = await V(page); p = await paso(page);
    chk('dos datos y queda completo', v.td.preconditioning.tirePressurePsi === 33 && v.td.preconditioning.fuelTypePre === 'Euro6' && v.td.preconditioning.cycle === 'WLTP' && v.td.preconditioning.responsible === 'Beto Técnico', JSON.stringify(v.td.preconditioning));
    chk('el reposo empezó solo y dice cuánto falta', p.key === 'previo' && /En reposo: faltan 1[12] h/.test(p.txt), p.txt);
    chk('el temporizador del equipo arrancó con las horas de la norma', await page.evaluate(() => (JSON.parse(localStorage.getItem('kia_soak_timer') || '{}').vehicleId) === 'n1'));
    // Al día siguiente
    const recorre = (h) => page.evaluate((h) => { const v = db.vehicles.find(x => x.id === 'n1'); const d = new Date(Date.now() - h * 3600e3); d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
        v.testData.preconditioning.datetime = d.toISOString().slice(0, 16); saveDB(); loadVehicle(); }, h);
    await recorre(26); await page.waitForTimeout(500);
    p = await paso(page);
    chk('al volver retoma en el primer pendiente', p.key === 'previo' && /Reposo cumplido: lleva 26 h/.test(p.txt), p.key + ' ' + p.txt);
    await page.fill('#odo_pretest', '143'); await guardar(page);
    p = await paso(page);
    chk('resumen: listo para probar, con un solo botón principal', p.final && /Listo para probar/.test(p.fin) && await page.evaluate(() => document.querySelectorAll('#oc-final .btn-primary').length === 1), p.fin);

    console.log('\n== Prueba ==');
    await page.click('#oc-final .btn-primary'); await page.waitForTimeout(800);
    p = await paso(page);
    chk('Iniciar prueba abre el paso 4', p.key === 'prueba' && (await V(page)).status === 'testing', JSON.stringify(p.key));
    chk('muestra qué cargar en el dinamómetro (ICMS)', /Carga en el dinamómetro/.test(p.txt) && /1612\.7/.test(p.txt) && /120\.5/.test(p.txt), p.txt);
    chk('reposo y cumple los calcula la app', /Reposo \(h\) 26/.test(p.txt) && /Cumple preacondicionamiento Sí/.test(p.txt) && !p.ask.includes('precond_ok'), p.txt);
    chk('la velocidad del ventilador no se pide todavía', !p.ask.includes('test_fan_speed'));
    await chip(page, 'test_tunnel', 'RMT1'); await chip(page, 'test_fan_mode', 'speed'); await page.waitForTimeout(250);
    chk('y aparece al elegir ese modo', (await paso(page)).ask.includes('test_fan_speed') && await page.isVisible('#test_fan_speed'));
    await page.fill('#test_fan_speed', '40'); await page.fill('#test_battery_soc', '80'); await guardar(page);
    v = await V(page);
    chk('queda quién, cuándo, reposo y cumple', v.td.testResponsible === 'Beto Técnico' && !!v.td.testDatetime && Number(v.td.preconditioning.soakTimeH) === 26 && /yes/i.test(v.td.preconditioning.ok), JSON.stringify(v.td));

    console.log('\n== Revisión de la celda ==');
    p = await paso(page);
    chk('siete puntos a la vista en una pantalla', p.key === 'celda' && p.vis === 7 && p.ancho <= 0, JSON.stringify({ k: p.key, vis: p.vis, ancho: p.ancho }));
    await chip(page, 'test_chains', 'loose'); await page.waitForTimeout(150);
    await page.click('.oc-allok'); await page.waitForTimeout(200);
    const celda = await page.evaluate(() => ['test_dyno_on', 'test_inertia_ok', 'test_chains', 'test_slings', 'test_hood', 'test_rear_rollers', 'test_screen'].map(i => document.getElementById(i).value).join());
    chk('"Todo conforme" llena lo vacío y respeta lo marcado distinto', celda === 'on,ok,loose,secured,closed,secured,secured', celda);
    chk('no se afirma nada hasta Guardar', !(await V(page)).tl.some(t => /Revisión de la celda/.test(t.action)));
    await guardar(page);
    v = await V(page);
    const ev = v.tl.filter(t => /Revisión de la celda/.test(t.action));
    chk('queda en la historia quién revisó y qué no estaba conforme', ev.length === 1 && /con observaciones en Cadenas/.test(ev[0].action) && ev[0].user === 'Beto Técnico', JSON.stringify(ev));

    console.log('\n== VETS desde Operación, con OTRO vehículo abierto en Liberación ==');
    chk('va a Dinamómetro y VETS', (await paso(page)).key === 'dyno');
    await page.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)), T = t => document.querySelector('.tab[data-tab="' + t + '"]').click();
        T('liberacion'); const s = document.getElementById('releaseVehSelect'); s.value = 'otro'; loadRelease(); const g = document.querySelector('#lib-gas-entry-content .lib-gas-input'); g.value = '0.0777';
        await w(200); T('seguimiento'); opCardsEnter(); opCardsGoToKey('dyno'); await w(300); });
    chk('al volver a Operación el activo es el que se ve', await page.evaluate(() => activeVehicleId) === 'n1');
    // [3.43.0] En un equipo que se toca, primero la cámara; el Excel sigue ahí.
    await page.click('.oc-allok');
    await page.waitForSelector('#vets-qr'); await page.waitForTimeout(400);
    const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('#vq-foot >> text=Tengo el Excel')]);
    await fc.setFiles({ name: 'WLTC 48V.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: xlsxFrom('vets-eu-reporte-48v.json') });
    await page.waitForFunction(() => window._vetsCtx && window._vetsCtx.view, null, { timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(250);
    const m = await page.evaluate(() => { const ov = window._vetsCtx && window._vetsCtx.overlay; if (!ov) return null;
        const f = ov.querySelector('.vets-over[data-id="td:testDatetime"]'); return { fecha: f ? f.checked : null, dis: ov.querySelector('[data-modal-btn="1"]').disabled,
            gas: window._vetsCtx.view.rows.filter(r => r.kind === 'gas').map(r => r.state).join() }; });
    chk('la hora exacta de VETS va marcada', m && m.fecha === true && !m.dis, JSON.stringify(m));
    chk('no compara contra los gases del otro vehículo', m && !/distinto|igual/.test(m.gas), JSON.stringify(m));
    await page.evaluate(() => window._vetsCtx.overlay.querySelector('[data-modal-btn="1"]').click());
    await page.waitForTimeout(900);
    v = await V(page);
    chk('llena Dyno Set y la fecha real de la prueba', Number(v.td.dynoA) !== 0 && v.td.dynoA != null && v.td.vets && v.td.testDatetime < '2026-12', JSON.stringify({ d: v.td.dynoA, t: v.td.testDatetime }));
    chk('los gases que se estaban capturando en Liberación no cambian', await page.evaluate(() => document.querySelector('#lib-gas-entry-content .lib-gas-input').value) === '0.0777');
    p = await paso(page);
    chk('sigue en los pasos y ya no ofrece adjuntar', p.active && (p.key !== 'dyno' || /adjunta: estos valores salen de ahí/.test(p.txt)), p.key + ' ' + p.txt.slice(0, 160));

    console.log('\n== La hora de VETS deja corto el reposo ==');
    const corto = await page.evaluate(async () => {
        const v = db.vehicles.find(x => x.id === 'n1'), t = '2026-12-20T20:00';
        v.testData.preconditioning.datetime = '2026-12-19T18:00'; v.testData.testDatetime = '2026-12-20T04:00';   // VETS: 10 h, menos que el mínimo de 12
        v.testData.preconditioning.soakTimeH = cascadeSoakHours('2026-12-19T18:00', t); v.testData.preconditioning.ok = 'yes'; saveDB(); loadVehicle();
        await new Promise(r => setTimeout(r, 400)); opCardsGoToKey('dyno'); opCardsAfterVets(t); await new Promise(r => setTimeout(r, 700));
        const s = _opc.steps[_opc.idx];
        return { key: opCardsCurrentKey(), soak: db.vehicles.find(x => x.id === 'n1').testData.preconditioning, ask: s && s.ask };
    });
    chk('recalcula el reposo y vuelve a preguntar si cumple', corto.key === 'prueba' && Number(corto.soak.soakTimeH) === 10 && !corto.soak.ok && corto.ask.includes('precond_ok'), JSON.stringify(corto));

    console.log('\n== Dos vehículos abiertos en dos pantallas: cada quien escribe en el suyo ==');
    const cruz = await page.evaluate(async () => {
        const w = ms => new Promise(r => setTimeout(r, ms)), T = t => document.querySelector('.tab[data-tab="' + t + '"]').click(), V = i => db.vehicles.find(v => v.id === i);
        opCardsExit({ user: true }); T('liberacion'); await w(150);
        const s = document.getElementById('releaseVehSelect'); s.value = 'otro'; loadRelease(); await w(150);
        const enLib = activeVehicleId;
        T('seguimiento'); await w(150);
        const f = document.getElementById('op_odo'); f.value = '222'; f.dispatchEvent(new Event('input', { bubbles: true })); saveProgress({ silent: true });
        const r = { enLib, enOp: activeVehicleId, n1: V('n1').testData.odometer, otro: V('otro').testData.odometer };
        T('liberacion'); await w(150); r.regreso = activeVehicleId;
        // Un guardado de Operación con Liberación al frente
        f.value = '333'; saveProgress({ silent: true }); r.n1b = V('n1').testData.odometer; r.otroB = V('otro').testData.odometer; r.sigue = activeVehicleId;
        T('seguimiento'); await w(150); document.getElementById('btn-op-cards').click(); uiPref('cardMode', 'auto'); await w(200);
        return r;
    });
    chk('lo capturado en Operación cae en su vehículo', cruz.enLib === 'otro' && cruz.enOp === 'n1' && cruz.n1 === 222 && cruz.otro == null, JSON.stringify(cruz));
    chk('y Liberación conserva el suyo', cruz.regreso === 'otro' && cruz.n1b === 333 && cruz.otroB == null && cruz.sigue === 'otro', JSON.stringify(cruz));

    console.log('\n== "Ir al campo", ✕ y preferencia ==');
    await page.evaluate(() => cascadeGoToField('tank_capacity')); await page.waitForTimeout(500);
    chk('ir a un campo que pone la app lo muestra', (await paso(page)).key === 'recepcion' && await page.isVisible('#tank_capacity'));
    const x = await page.evaluate(async () => {
        document.querySelector('#oc-head .oc-x').click(); const pref = uiPref('cardMode');
        loadVehicle(); await new Promise(r => setTimeout(r, 400));
        const sigue = opCardsActive(); const barra = getComputedStyle(document.getElementById('platformBar')).display;
        document.getElementById('btn-op-cards').click(); const vuelve = opCardsActive();
        opCardsExit({ off: true }); const off = uiPref('cardMode');
        document.getElementById('activeVehSelect').value = 'h1'; loadVehicle(); await new Promise(r => setTimeout(r, 300));
        return { pref, sigue, barra, vuelve, off, luego: opCardsActive() };
    });
    chk('✕ muestra el formulario de este vehículo sin apagar los pasos', x.pref === 'auto' && !x.sigue && x.barra !== 'none', JSON.stringify(x));
    chk('📇 vuelve a entrar; "Usar siempre el formulario" sí se recuerda', x.vuelve && x.off === false && !x.luego, JSON.stringify(x));
    const mig = await page.evaluate(() => { uiPref('cardMode', false); uiPref('cardModeV', 1); const a = _opcPref(); uiPref('cardMode', false); return [a, _opcPref()]; });
    chk('a quien había apagado las tarjetas se le ofrecen una sola vez', mig[0] === 'auto' && mig[1] === false, JSON.stringify(mig));
    chk('cambiar de plataforma sale de los pasos', await page.evaluate(() => { uiPref('cardMode', 'auto'); document.getElementById('activeVehSelect').value = 'n1'; loadVehicle(); opCardsEnter(); switchPlatform('today'); return !opCardsActive() && !document.body.classList.contains('op-cards'); }));
    await page.context().close();

    console.log('\n== Tableta con cualquier rol; computadora con el formulario ==');
    const [tab, pc] = await Promise.all([abrir({ viewport: { width: 800, height: 1280 }, isMobile: true, hasTouch: true }, 'Assistant Manager / Manager'), abrir({ viewport: { width: 1366, height: 900 } })]);
    for (const q of [tab, pc]) { await q.evaluate(() => cascadeOpenInOperation('n1')); await q.waitForTimeout(900); }
    p = await paso(tab);
    chk('tableta y Manager: seis pasos', p.active && p.key === 'recepcion' && p.ancho <= 0, JSON.stringify(p));
    if (process.env.SHOT) await tab.screenshot({ path: process.env.SHOT });
    chk('computadora: formulario completo', !(await paso(pc)).active);
    const enPc = await pc.evaluate(() => { const v = db.vehicles.find(x => x.id === 'n1'); v.status = 'testing'; saveDB(); loadVehicle(); cascadeCellAllOk();
        return [document.getElementById('test_dyno_on').value, getComputedStyle(document.querySelector('.cell-allok-row')).display].join(); });
    chk('"Todo conforme" también está en el formulario', enPc === 'on,flex', enPc);
    const simple = await tab.evaluate(async () => {
        const v = JSON.parse(JSON.stringify(db.vehicles.find(x => x.id === 'n1'))); v.id = 's1'; v.vin = 'KNASIMPLE00000001'; v.purpose = 'OBD2'; v.status = 'in-progress'; v.testData = {}; db.vehicles.push(v); saveDB(); refreshAllLists();
        document.getElementById('activeVehSelect').value = 's1'; loadVehicle(); await new Promise(r => setTimeout(r, 400));
        const s = _opc && _opc.steps; return { n: s && s.length, auto: s && s[0].auto.map(a => a.id).join(), ask: s && s[0].ask };
    });
    chk('formato simple: un solo paso', simple.n === 1 && simple.auto === 'simple_operator,simple_datetime' && simple.ask.includes('simple_notes'), JSON.stringify(simple));

    const lista = await tab.evaluate(async () => { const v = db.vehicles.find(x => x.id === 'n1'); v.status = 'ready-release'; saveDB(); refreshAllLists(); document.getElementById('activeVehSelect').value = 'n1'; loadVehicle();
        await new Promise(r => setTimeout(r, 400)); opCardsGoSection(4); await new Promise(r => setTimeout(r, 150)); return { t: (document.getElementById('oc-final') || {}).innerText || '', f: !!(_opc && _opc.final) }; });
    chk('ya en Liberación no abre pasos vacíos ni dice "listo para probar"', lista.f && !/Listo para probar/.test(lista.t) && /Ir a Liberación/.test(lista.t), JSON.stringify(lista));

    console.log('\n== Sin errores ==');
    chk('ningún error de JavaScript ni diálogo nativo', errores.length === 0, errores.join(' | '));
    await browser.close();
    console.log('\n' + (fallos.length ? fallos.length + ' FALLAS' : 'todo bien'));
    process.exitCode = fallos.length ? 1 : 0;
})().catch(e => { console.error(e); process.exit(1); });
