// Verificación en navegador de 3.38.2 — nombres de operador, doble ciego y línea de tiempo.
//  1) Las listas de operador traen a los del panel y a quien tiene la sesión; un nombre guardado
//     que ya no está en la lista se muestra y NO se borra al guardar.
//  2) Quien aprueba no lee el resultado del liberador antes de capturar: ni en la ficha, ni en
//     el historial, ni en la auditoría (pantalla y CSV), ni en el Excel, ni en la hoja F05.
//  3) Guardar sin cambiar nada no deja rastro, y aprobar conserva el alta y el re-test.
const { chromium } = require('playwright');
const path = require('path');
const CHROME = process.env.CHROME_PATH || '/opt/pw-browsers/chromium';
const REPO = path.resolve(__dirname, '..');
let fallas = 0;
const ok = (n, c, d) => { if (!c) fallas++; console.log((c ? '  ok  ' : '  FALLA  ') + n + (!c && d !== undefined ? ' — ' + (typeof d === 'string' ? d : JSON.stringify(d)).slice(0, 400) : '')); };

const SEED = (rol) => {
    if (sessionStorage.s) return; sessionStorage.s = 1;
    localStorage.setItem('kia_auth_session', JSON.stringify(rol === 'Signatario'
        ? { operatorId: 'sara', operatorName: 'Sara Signataria', expiresAt: '2099-01-01T00:00:00.000Z' }
        : { operatorId: 'beto', operatorName: 'Beto Técnico', expiresAt: '2099-01-01T00:00:00.000Z' }));
    localStorage.setItem('kia_panel_v1', JSON.stringify({ operators: [
        { id: 'beto', name: 'Beto Técnico', role: 'Técnico', active: true }, { id: 'sara', name: 'Sara Signataria', role: 'Signatario', active: true },
        { id: 'ex', name: 'Eva Baja', role: 'Técnico', active: false }], tasks: [], projects: [], alerts: [] }));
    localStorage.setItem('kia_fb_sync_modules', '{}');
    localStorage.setItem('kia_help_dismissed', JSON.stringify({ '*': true }));
    ['', '_global', '_today', '_testplan', '_inventory', '_panel', '_cop', '_cop15'].forEach(m => localStorage.setItem('kia_tour_done' + m, '1'));
};

async function abrir(browser, rol) {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, timezoneId: 'America/Mexico_City', acceptDownloads: true });
    const page = await ctx.newPage();
    page._err = [];
    page.on('pageerror', e => page._err.push(e.message));
    await page.route(/cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net|unpkg\.com|gstatic\.com/, r => r.abort());
    await page.addInitScript(SEED, rol);
    await page.goto('file://' + path.join(REPO, 'index.html'));
    await page.waitForFunction(() => typeof db !== 'undefined' && document.getElementById('op_recep') && document.getElementById('op_recep').options.length > 1);
    await page.waitForTimeout(800);
    return { ctx, page };
}
const abrirOp = (page, id) => page.evaluate(async (id) => {
    dashGo('cop15', 'seguimiento'); refreshAllLists();
    const s = document.getElementById('activeVehSelect'); s.value = id; loadVehicle();
    await new Promise(r => setTimeout(r, 400));
}, id);

(async () => {
    const browser = await chromium.launch({ executablePath: CHROME });
    {
        console.log('\n== Operadores ==');
        const { ctx, page } = await abrir(browser, 'Técnico');
        const l = await page.evaluate(() => ['reg_operator', 'op_recep', 'precond_responsible', 'test_responsible', 'simple_operator']
            .map(id => [...document.getElementById(id).options].map(o => o.value).filter(Boolean).join()));
        ok('las cinco listas traen a los operadores activos del panel', l.every(x => x === 'Beto Técnico,Sara Signataria'), l);
        const ids = await page.evaluate(() => {
            const c = allConfigurations.find(x => /EUROPE/.test(x.REGION));
            const mk = (td, st) => { const id = nextVehicleId(); db.vehicles.push({ id, vin: 'KNAOPER' + String(id).slice(-10).padStart(10, '0'), status: st || 'in-progress', purpose: 'COP-Emisiones',
                configCode: c.codigo_config_text, config: c, registeredAt: new Date().toISOString(), timeline: [{ timestamp: new Date().toISOString(), action: 'Vehículo Registrado', user: 'Beto Técnico', data: {} }], testData: td }); return id; };
            const a = mk({ operator: 'Eva Baja', odometer: 100, preconditioning: { responsible: 'Eva Baja' } }), b = mk({});
            saveDB(); return { a, b };
        });
        await abrirOp(page, ids.a);
        const r = await page.evaluate((id) => {
            const v = () => db.vehicles.find(x => x.id === id);
            const ve = document.getElementById('op_recep').value;
            const o = document.getElementById('op_odo'); o.value = '150'; o.dispatchEvent(new Event('input', { bubbles: true })); saveProgress({ silent: true });
            return { ve, op: v().testData.operator, resp: v().testData.preconditioning.responsible, odo: v().testData.odometer };
        }, ids.a);
        ok('el nombre guardado de alguien que ya no está se ve y no se borra al guardar', r.ve === 'Eva Baja' && r.op === 'Eva Baja' && r.resp === 'Eva Baja' && r.odo === 150, r);
        await abrirOp(page, ids.b);
        const n = await page.evaluate(() => ({ rec: document.getElementById('op_recep').value, pre: document.getElementById('precond_responsible').value, pru: document.getElementById('test_responsible').value,
            lista: [...document.getElementById('op_recep').options].map(o => o.value).filter(Boolean).join() }));
        ok('un vehículo nuevo propone a quien tiene la sesión solo en Recepción', n.rec === 'Beto Técnico' && !n.pre && !n.pru, n);
        ok('y el nombre de la baja no se queda ofrecido', n.lista === 'Beto Técnico,Sara Signataria', n.lista);

        console.log('\n== Línea de tiempo ==');
        const t = await page.evaluate(async (id) => {
            const v = db.vehicles.find(x => x.id === id); const o = document.getElementById('op_odo');
            o.value = '10'; saveProgress({ silent: true }); const n1 = v.timeline.length, rev = v._rev, mod = v.lastModified;
            await new Promise(r => setTimeout(r, 30));
            for (let i = 0; i < 12; i++) saveProgress({ silent: true });
            const igual = v.timeline.length === n1 && v._rev === rev && v.lastModified === mod;
            for (let i = 0; i < 40; i++) { o.value = String(20 + i); saveProgress({ silent: true }); }
            return { n1, igual, n2: v.timeline.length, odo: v.testData.odometer };
        }, ids.b);
        ok('guardar sin cambiar nada no deja rastro (ni evento, ni fecha, ni revisión nueva)', t.igual, t);
        ok('cuarenta guardados seguidos son un solo renglón', t.n2 === t.n1 && t.odo === 59, t);
        ok('sin errores de JavaScript', page._err.length === 0, page._err);
        await ctx.close();
    }
    {
        console.log('\n== Doble ciego: lo que ve quien aprueba ==');
        const { ctx, page } = await abrir(browser, 'Signatario');
        const id = await page.evaluate(() => {
            const c = allConfigurations.find(x => /EURO-5/.test(x['EMISSION REGULATION']) && /EUROPE/.test(x.REGION)); const id = nextVehicleId(), at = new Date(Date.now() - 3600e3).toISOString();
            const v = { id, vin: 'KNADOBLECIEGO0001', status: 'pending-approval', purpose: 'COP-Emisiones', configCode: c.codigo_config_text, config: c, registeredAt: at,
                testData: { testDatetime: localToday() + 'T09:00', gasResults: { liberador: { values: { CO: 0.4321, NOx: 0.0719 }, failing: ['NOx'], capturedAt: at, capturedBy: 'Beto Técnico' } },
                            signatures: { releaser: { signerName: 'Beto Técnico', sessionUserName: 'Beto Técnico', signedAt: at } } },
                timeline: [{ timestamp: at, action: 'Vehículo Registrado', user: 'Beto Técnico', data: {} },
                           { timestamp: at, action: 'Enviado a Aprobación con resultado sobre el límite (NOx)', user: 'Beto Técnico', data: { status: 'pending-approval', failing: ['NOx'], gasValues: { NOx: 0.0719 } } }] };
            db.vehicles.push(v); saveDB();
            auditLog('cop15', 'falla_declarada', { type: 'vehicle', id, label: v.vin }, 'Enviada como falla: NOx sobre el límite. Nota', { before: { estado: 'ready-release' }, after: { valores: { CO: 0.4321, NOx: 0.0719 } } });
            auditLog('cop15', 'gas_fuera_de_rango', { type: 'vehicle', id, label: v.vin }, 'Valores fuera de rango plausible (liberador): NOx=0.0719');
            return id;
        });
        const mal = /0\.0719|0\.4321|sobre el l[ií]mite|NOx/i;
        const ver = await page.evaluate(async (id) => {
            const w = ms => new Promise(r => setTimeout(r, ms)); const out = {};
            fichaOpen('vehiculo', id); await w(400); out.ficha = (document.querySelector('.ficha, #ficha, [class*="ficha-sheet"]') || document.body).innerText; fichaClose(); await w(300);
            histShowTimelineModal(id); await w(200); out.historial = (document.getElementById('globalModal') || {}).innerText || ''; const m = document.getElementById('globalModal'); if (m) m.remove();
            dashGo('panel', 'pn-audit'); await w(900); out.auditoria = document.getElementById('platform-panel').innerText;
            let csv = ''; const B = window.Blob; window.Blob = function(p, o) { csv += p.join(''); return new B(p, o); }; try { auditExportCSV(); } finally { window.Blob = B; } out.csv = csv;
            let spec = null; const X = window.xwBuildCompressed; window.xwBuildCompressed = function(s) { spec = s; return Promise.reject(new Error('solo prueba')); };
            dashGo('cop15', 'historial'); await w(600); try { histExportXlsx(); } catch (e) {} window.xwBuildCompressed = X; out.excel = JSON.stringify(spec && spec.sheets[0].cells.map(c => c.v));
            out.f05 = f05Readiness(db.vehicles.find(v => v.id === id)).why;
            out.integridad = auditVerifyChain(auditGetView()); return out;
        }, id);
        const linea = (txt) => (txt.split('\n').find(l => mal.test(l)) || '').slice(0, 160);
        ok('la ficha no lo dice', /Enviado a Aprobación/.test(ver.ficha) && !mal.test(ver.ficha), linea(ver.ficha));
        ok('el historial de cambios no lo dice', /Enviado a Aprobación/.test(ver.historial) && !mal.test(ver.historial), linea(ver.historial));
        ok('la auditoría lo reserva y lo explica', /falla_declarada/.test(ver.auditoria) && /Reservado hasta la aprobación/.test(ver.auditoria) && !/0\.0719|0\.4321/.test(ver.auditoria), linea(ver.auditoria));
        ok('su CSV también', /falla_declarada/.test(ver.csv) && !/0\.0719|0\.4321/.test(ver.csv));
        ok('la cadena de la auditoría sigue íntegra (se enmascara lo que se pinta)', !(ver.integridad.edited || []).length && !(ver.integridad.broken || []).length, ver.integridad);
        ok('el Excel del Historial sale sin los valores', /KNADOBLECIEGO0001/.test(ver.excel) && !/0\.0719|0\.4321/.test(ver.excel), ver.excel);
        ok('la hoja F05 espera a la aprobación', ver.f05 === 'doble-ciego', ver.f05);
        const desp = await page.evaluate(async (id) => {
            const v = db.vehicles.find(x => x.id === id); v.status = 'archived'; v.archivedAt = new Date().toISOString(); saveDB();
            fichaOpen('vehiculo', id); await new Promise(r => setTimeout(r, 400)); const f = document.body.innerText; fichaClose();
            return { f: /sobre el límite \(NOx\)/.test(f), a: JSON.stringify(auditBlindView(auditGetView().find(e => e.action === 'falla_declarada'), db.vehicles)) };
        }, id);
        ok('ya aprobada, todo se vuelve a leer completo', desp.f && /0\.0719/.test(desp.a), desp);
        ok('sin errores de JavaScript', page._err.length === 0, page._err);
        await ctx.close();
    }
    await browser.close();
    console.log(fallas ? fallas + ' FALLA(S)' : 'todo bien');
    process.exitCode = fallas ? 1 : 0;
})().catch(e => { console.error(e); process.exit(1); });
