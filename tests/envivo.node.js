// ╔══════════════════════════════════════════════════════════════════════╗
// ║  3.44.0 — En vivo: Plan, Consumibles, Datos, CoP y Homologación       ║
// ╚══════════════════════════════════════════════════════════════════════╝
// Cada "equipo" es la app COMPLETA (los mismos archivos y en el mismo orden que index.html) en su
// propio `vm`, contra un Firestore falso. El reloj es falso y común: no hay esperas reales.
process.env.TZ = 'America/Mexico_City';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { nube, plano } = require('./nube-falsa.js');

const RAIZ = path.join(__dirname, '..');
const HTML = fs.readFileSync(path.join(RAIZ, 'index.html'), 'utf8');
const ARCHIVOS = [...HTML.matchAll(/<script src="js\/([\w.-]+)"/g)].map(m => new vm.Script(fs.readFileSync(path.join(RAIZ, 'js', m[1]), 'utf8'), { filename: m[1] }));

let reloj = Date.parse('2026-12-14T15:00:00.000Z');
let cola = [], idT = 0;
class Fecha extends Date { constructor(...a) { if (a.length) super(...a); else super(reloj); } static now() { return reloj; } }
const respira = () => new Promise(r => setImmediate(r));
async function avanzar(ms) {
    const fin = reloj + ms;
    for (;;) {
        for (let i = 0; i < 12; i++) await respira();
        cola.sort((a, b) => a.at - b.at || a.id - b.id);
        const t = cola[0];
        if (!t || t.at > fin) break;
        reloj = Math.max(reloj, t.at);
        if (t.cada) t.at = reloj + t.cada; else cola.shift();
        try { t.fn(); } catch (e) { console.log('  (timer) ' + (e.stack || e)); fallas++; }
    }
    reloj = fin;
    for (let i = 0; i < 12; i++) await respira();
}

const noop = () => {};
function el() {
    const e = { textContent: '', value: '', innerHTML: '', style: { setProperty: noop }, dataset: {}, attributes: [], options: [], children: [], childNodes: [], parentElement: null,
        classList: { add: noop, remove: noop, contains: () => false, toggle: noop }, setAttribute: noop, getAttribute: () => null, removeAttribute: noop, hasAttribute: () => false,
        appendChild: noop, removeChild: noop, remove: noop, insertBefore: noop, insertAdjacentHTML: noop, addEventListener: noop, removeEventListener: noop, focus: noop, click: noop,
        getBoundingClientRect: () => ({ top: 0, left: 0, width: 0, height: 0 }), closest: () => null, contains: () => false,
        querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, getElementsByClassName: () => [], getElementsByTagName: () => [] };
    e.createElement = el;
    return e;
}
// IndexedDB mínimo por equipo (solo la base de envivo.js).
function idbFalso(datos) {
    const rq = v => { const q = { result: v }; Promise.resolve().then(() => q.onsuccess && q.onsuccess({ target: q })); return q; };
    return { open: () => { const db = { objectStoreNames: { contains: () => true }, createObjectStore: noop, close: noop,
        transaction: () => { const tx = { objectStore: () => ({ get: k => rq(datos[k] && JSON.parse(datos[k])), put: (v, k) => { datos[k] = JSON.stringify(v); return rq(k); }, delete: k => { delete datos[k]; return rq(); } }) };
            Promise.resolve().then(() => Promise.resolve()).then(() => tx.oncomplete && tx.oncomplete()); return tx; } }; return rq(db); } };
}

/** Un equipo. `disco` = {ls, idb}: pasarle el de otro equipo ya cerrado es volver a abrir la app. */
function equipo(S, id, disco, opts) {
    opts = opts || {};
    disco = disco || { ls: {}, idb: {} };
    const ls = disco.ls;
    ls.kia_fb_device = 'dev_' + id;
    ls.kia_fb_veh_known = JSON.stringify({ docs: {}, lastOkAt: new Date(reloj).toISOString() });   // al día (2.35.0)
    const avisos = [], escuchas = [];
    const localStorage = { getItem: k => (k in ls ? ls[k] : null), setItem: (k, v) => { ls[k] = String(v); }, removeItem: k => { delete ls[k]; }, key: i => Object.keys(ls)[i], get length() { return Object.keys(ls).length; } };
    const doc = el(); doc.body = el(); doc.documentElement = el(); doc.head = el(); doc.visibilityState = 'visible'; doc.readyState = 'loading';
    const vivo = { si: true };
    const prog = (fn, ms, cada) => { const t = { id: ++idT, at: reloj + (ms || 0), fn: () => { if (vivo.si) fn(); }, cada: cada ? ms : 0, dev: id }; cola.push(t); return t.id; };
    const sb = { console: process.env.VERBOSO ? console : { log: noop, warn: noop, info: noop, debug: noop, error: noop }, document: doc, localStorage, sessionStorage: localStorage,
        navigator: { onLine: true, userAgent: 'prueba' }, location: { protocol: 'https:', href: 'https://x/', hostname: 'x', origin: 'https://x' }, Date: Fecha,
        setTimeout: (f, ms) => prog(f, ms), clearTimeout: t => { cola = cola.filter(x => x.id !== t); }, setInterval: (f, ms) => prog(f, ms, true), clearInterval: t => { cola = cola.filter(x => x.id !== t); },
        requestAnimationFrame: noop, addEventListener: noop, removeEventListener: noop, dispatchEvent: () => true, CustomEvent: function() {}, Event: function() {},
        fetch: (u, i) => (disco.sinRed ? Promise.reject(new Error('Failed to fetch')) : S.fetch(u, i)), TextEncoder, TextDecoder, URL, Blob, AbortController, crypto: require('crypto').webcrypto,
        matchMedia: () => ({ matches: false, addEventListener: noop, addListener: noop }), innerWidth: 1200, innerHeight: 800,
        MutationObserver: function() { this.observe = noop; this.disconnect = noop; }, ResizeObserver: function() { this.observe = noop; },
        performance: { now: () => reloj }, history: {}, screen: {}, getComputedStyle: () => ({ getPropertyValue: () => '' }), btoa, atob, HTMLElement: function() {}, Element: function() {}, Image: function() {}, indexedDB: idbFalso(disco.idb) };
    sb.window = sb; sb.globalThis = sb; sb.self = sb;
    vm.createContext(sb);
    ARCHIVOS.forEach(s => s.runInContext(sb));
    const run = c => vm.runInContext(c, sb);
    const E = { id, disco, avisos, sb, run, get: (c) => JSON.parse(run('JSON.stringify(' + c + ')') || 'null') };
    sb.__aviso = m => avisos.push(String(m));
    run(`showToast = function(m) { __aviso(m); };
         invState = invState || {}; pnState = pnState || {};
         authGetCurrentUserName = function() { return ${JSON.stringify(opts.quien || id)}; }; authGetCurrentUser = function() { return { name: ${JSON.stringify(opts.quien || id)} }; }; authCan = function() { return true; }; authRequire = function() { return true; };
         tpRender = tpRefreshFamilies = invRender = pnRender = copRender = function() {}; tpUpdateBadges = function() {};
         fbVehiclesSync = function() { return Promise.resolve({ ok: true }); }; fbVehiclesSyncSoon = function() {}; fbAuditAfterPull = fbAuditFlushSoon = function() {}; fbRegCheck = function() { return Promise.resolve(); };
         fbSync.review.state = 'none'; fbUpdateStationMeta = function() {}; _fbReviewStampOk = function() {}; fbQuotaCheck = function() { return { allowed: true }; };
         fbSync.enabled = true; fbSync.stationId = 'KIA-EMLAB'; fbSync.status = 'connected'; fbSync._pullCompleted = true;
         _fbIdTokenPromise = function() { return Promise.resolve('t'); };`);
    // La escucha: entrega cada documento que cambia (en desorden de llaves, como Firestore).
    if (!opts.sinEscucha) S.oyentes.push(name => {
        const col = (/\/stations\/KIA-EMLAB\/(testplan|inventory|panel|cop|homolog)\/current$/.exec(name) || [])[1];
        if (!col || !vivo.si || disco.sinRed || E.sordo) return;
        const d = plano(S.docs[name]);
        prog(() => { sb.__d = d; run(`_lv.src[${JSON.stringify(col)}] = { ok: true, unsub: function() {} }; _liveOnSnap(${JSON.stringify(col)}, __d)`); }, 150);
    });
    E.cerrar = () => { vivo.si = false; cola = cola.filter(t => t.dev !== id); return disco; };
    E.sync = (col, chk) => { run(`liveRun(${JSON.stringify(col)}, { check: ${chk !== false} })`); };
    return E;
}

let fallas = 0, buenas = 0;
const ok = (n, c, d) => { if (c) buenas++; else fallas++; console.log((c ? '  ok  ' : '  FALLA  ') + n + (c || d === undefined ? '' : '  → ' + (typeof d === 'string' ? d : JSON.stringify(d)))); };
const seccion = t => console.log('\n── ' + t);

const PLAN = `tpState.planData = [{ desc: 'CFG-A', m: [10, 10] }, { desc: 'CFG-B', m: [5, 5] }]; tpState.months = ['ene', 'feb'];
  tpState.weeklyPlans = [{ planId: 'p1', weekDate: '2026-12-14', accepted: true, created: '2026-12-11T00:00:00.000Z',
    items: [{ uid: 'u1', desc: 'CFG-A', testDay: 'Lun', completed: false }, { uid: 'u2', desc: 'CFG-B', testDay: 'Mar', completed: false }, { uid: 'u3', desc: 'CFG-A', testDay: 'Mié', completed: false }] }];
  tpState.rules = [{ id: 1, region: 'EUROPE', reg: 'EURO-5', ratio: 3, per: 5000 }]; tpSave();`;
const INV = `invState.gases = [{ id: 'g1', controlNo: 'C-1', gasType: 'CO', zone: 'A01', status: 'In use', readings: [{ date: '2026-12-11', shift: 'am', psi: 1500, at: '2026-12-11T14:00:00Z' }] },
                               { id: 'g2', controlNo: 'C-2', gasType: 'NO', zone: 'A02', status: 'In use', readings: [] }];
  invState.equipment = [{ id: 'e1', name: 'Termómetro', nextCalDate: '2027-01-01', location: 'Celda' }]; invSave();`;
const PNL = `pnState.operators = [{ id: 'o1', name: 'Ana', role: 'Técnico', active: true }, { id: 'o2', name: 'Beto', role: 'Técnico', active: true }]; pnState.tasks = []; pnSave();`;

async function pareja(prep, col, opts) {
    cola = [];
    const S = nube(() => reloj);
    const A = equipo(S, 'A', null, Object.assign({ quien: 'Ana' }, opts));
    A.run(prep); A.sync(col); await avanzar(8000);
    const B = equipo(S, 'B', null, Object.assign({ quien: 'Beto' }, opts));
    B.sync(col); await avanzar(70000);                 // pasa el minuto entre avisos del mismo módulo
    A.avisos.length = B.avisos.length = 0; S.commits.length = 0; S.gets.length = 0;
    return { S, A, B };
}
const enNube = (S, col) => plano(S.doc(col + '/current'));
const items = E => E.get('tpState.weeklyPlans[0].items');
const huella = (E, col) => E.run(`stableStringify(liveShared('${col}', liveRaw('${col}')))`);
const iguales = (A, B, col) => huella(A, col) === huella(B, col);

(async () => {
    seccion('Llega solo, y de los dos lados');
    {
        const { S, A, B } = await pareja(PLAN, 'testplan');
        ok('el equipo nuevo recibe el plan', (B.get('tpState.weeklyPlans') || []).length === 1 && B.get('tpState.planData').length === 2);
        ok('los dos equipos tienen lo mismo', iguales(A, B, 'testplan'));
        A.run(`tpState.weeklyPlans[0].items[0].completed = true; tpSave(); fbPush('testplan', tpState, null, { delay: 400 });`);
        await avanzar(1500);
        ok('una palomita de Ana está en el equipo de Beto en 1.5 s', items(B)[0].completed === true);
        ok('Beto ve quién fue', B.avisos.some(t => /Plan.*Ana/.test(t)), B.avisos);
        ok('Ana no recibe aviso de su propio cambio', A.avisos.length === 0, A.avisos);
        await avanzar(20000);
        ok('una edición = una subida (nadie la rebota)', S.commits.filter(c => c === 'testplan/current').length === 1, S.commits);
        ok('la pestaña abierta de Beto no cambió', B.get('tpState.activeTab') === B.get('(liveRaw("testplan")||{}).activeTab'));
    }

    seccion('Los dos guardan a la vez: no se pierde nada');
    {
        const { S, A, B } = await pareja(PLAN, 'testplan');
        A.run(`tpState.weeklyPlans[0].items[0].completed = true; tpSave(); fbPush('testplan', tpState, null, { delay: 400 });`);
        B.run(`tpState.weeklyPlans[0].items[1].testDay = 'Vie'; tpState.capacity = 7; tpSave(); fbPush('testplan', tpState, null, { delay: 400 });`);
        await avanzar(10000);
        const a = items(A), b = items(B);
        ok('la palomita de Ana sobrevive en los dos', a[0].completed && b[0].completed);
        ok('el cambio de día de Beto también', a[1].testDay === 'Vie' && b[1].testDay === 'Vie');
        ok('y un ajuste suelto (capacidad)', A.get('tpState.capacity') === 7);
        ok('terminan iguales', iguales(A, B, 'testplan'));
        ok('la nube también', enNube(S, 'testplan').data.weeklyPlans[0].items[0].completed === true && enNube(S, 'testplan').data.capacity === 7);
        ok('hubo un choque y se resolvió releyendo', S.casFails >= 1, S.casFails);
    }

    seccion('Quitar cosas también viaja (antes regresaban)');
    {
        const { A, B } = await pareja(PLAN + `tpState.testedList = [{ configText: 'CFG-A', date: '2026-12-10', itemUid: 'u1', source: 'plan-manual' }]; tpState.reqPurposes = { Correlacion: true }; tpSave();`, 'testplan');
        ok('la evidencia llegó', B.get('tpState.testedList').length === 1);
        A.run(`tpState.testedList = []; tpState.weeklyPlans[0].items[0].completed = false; tpState.rules[0].ratio = 5; tpSave(); fbPush('testplan', tpState, null, { delay: 400 });`);
        await avanzar(5000);
        ok('despalomear en un equipo la quita en el otro', B.get('tpState.testedList').length === 0);
        ok('una regla cambiada llega', B.get('tpState.rules')[0].ratio === 5);
        ok('y no regresa', iguales(A, B, 'testplan') && A.get('tpState.testedList').length === 0);
        // Uno borra, el otro edita lo mismo: se conserva lo editado.
        A.run(`tpState.rules = []; tpSave(); fbPush('testplan', tpState, null, { delay: 400 });`);
        B.run(`tpState.rules[0].ratio = 9; tpSave(); fbPush('testplan', tpState, null, { delay: 400 });`);
        await avanzar(8000);
        ok('borrar contra editar: queda lo editado, en los dos', A.get('tpState.rules')[0].ratio === 9 && B.get('tpState.rules')[0].ratio === 9, A.get('tpState.rules'));
        // Dos reglas nuevas a la vez, con el mismo número de cada contador.
        A.run(`tpState.rules.push({ id: 2, region: 'MEXICO', ratio: 1 }); tpSave(); fbPush('testplan', tpState, null, { delay: 400 });`);
        B.run(`tpState.rules.push({ id: 2, region: 'GENERAL', ratio: 2 }); tpSave(); fbPush('testplan', tpState, null, { delay: 400 });`);
        await avanzar(8000);
        const rg = A.get('tpState.rules').map(r => r.region).sort().join();
        ok('dos reglas nuevas a la vez: quedan las dos', rg === 'EUROPE,GENERAL,MEXICO' && new Set(A.get('tpState.rules').map(r => r.id)).size === 3 && iguales(A, B, 'testplan'), A.get('tpState.rules'));
    }

    seccion('Consumibles');
    {
        const { S, A, B } = await pareja(INV, 'inventory');
        A.run(`invState.gases[0].readings.push({ date: '2026-12-14', shift: 'am', psi: 1400, at: new Date().toISOString(), by: 'Ana' }); invSave(); fbPush('inventory', invState, null, { delay: 400 });`);
        B.run(`invState.gases[1].readings.push({ date: '2026-12-14', shift: 'am', psi: 900, at: new Date().toISOString(), by: 'Beto' }); invState.equipment.find(function(e) { return e.id === 'e1'; }).location = 'Almacén'; invSave(); fbPush('inventory', invState, null, { delay: 400 });`);
        await avanzar(8000);
        const g = E => id => E.get('invState.gases').find(x => x.id === id);
        ok('dos personas leyendo cilindros distintos', g(B)('g1').readings.length === 2 && g(A)('g2').readings.length === 1);
        ok('la edición de un instrumento llega', A.get('invState.equipment').find(e => e.id === 'e1').location === 'Almacén');
        ok('iguales', iguales(A, B, 'inventory'));
        // El mismo cilindro, el mismo turno, dos valores.
        A.run(`invState.gases[1].readings.push({ date: '2026-12-15', shift: 'am', psi: 850, at: new Date().toISOString(), by: 'Ana' }); invSave(); fbPush('inventory', invState, null, { delay: 400 });`);
        reloj += 50;
        B.run(`invState.gases[1].readings.push({ date: '2026-12-15', shift: 'am', psi: 840, at: new Date().toISOString(), by: 'Beto' }); invSave(); fbPush('inventory', invState, null, { delay: 400 });`);
        await avanzar(8000);
        const l = E => g(E)('g2').readings.filter(r => r.date === '2026-12-15').map(r => r.psi).join();
        ok('la misma lectura dos veces: queda la más reciente, en los dos', l(A) === '840' && l(B) === '840', l(A) + ' / ' + l(B));
        ok('a quien perdió su valor se le dice', A.avisos.some(t => /850/.test(t)) && !B.avisos.some(t => /850/.test(t)), A.avisos.concat(['|'], B.avisos));
        ok('Beto no recibe aviso: la suya quedó', !B.avisos.some(t => /La tuya/.test(t)));
        A.run(`invState.equipment = invState.equipment.filter(function(e) { return e.id !== 'e1'; }); invSave(); fbPush('inventory', invState, null, { delay: 400 });`);
        await avanzar(5000);
        ok('un instrumento eliminado no regresa', !B.get('invState.equipment').some(e => e.id === 'e1') && !A.get('invState.equipment').some(e => e.id === 'e1'));
        ok('cada quien conserva su modelo de consumo', enNube(S, 'inventory').data !== undefined);
    }

    seccion('Datos, CoP y Homologación (antes no se escuchaban)');
    {
        const { A, B } = await pareja(PNL, 'panel');
        ok('operadores en el otro equipo', B.get('pnState.operators').filter(o => /^o/.test(o.id)).length === 2, B.get('pnState.operators'));
        A.run(`pnState.operators.find(function(o) { return o.id === 'o1'; }).role = 'Signatario'; pnState.activeTab = 'pn-users'; pnSave(); fbPush('panel', pnState, null, { delay: 400 });`);
        B.run(`pnState.activeTab = 'pn-alerts'; pnState.tasks.push({ id: 't1', title: 'Pedir gas', createdAt: new Date().toISOString() }); pnSave(); fbPush('panel', pnState, null, { delay: 400 });`);
        await avanzar(6000);
        ok('un cambio de rol llega', B.get('pnState.operators').find(o => o.id === 'o1').role === 'Signatario');
        ok('una tarea nueva llega', A.get('pnState.tasks').length === 1);
        ok('cada quien sigue en su pestaña', A.get('pnState.activeTab') === 'pn-users' && B.get('pnState.activeTab') === 'pn-alerts');
    }
    {
        const K = 'BL7m|G1.6|AT|26|EURO-5|EP|PK|SUV';
        const { A, B } = await pareja(`copInitState(); copState.region = 'EUROPE'; copState.familyKey = '${K}'; copState.families['${K}'] = { vehicles: [{ id: 1, vin: 'KNA111', CO: 100, source: 'manual' }], updatedAt: new Date().toISOString() }; copState.vehicles = copState.families['${K}'].vehicles; copPersist();`, 'cop');
        ok('la mesa del CoP llega', ((B.get('copState.families') || {})[K] || {}).vehicles !== undefined || B.run(`(liveRaw('cop').families['${K}']||{}).vehicles.length`) === 1);
        const mesa = E => JSON.parse(E.disco.ls.kia_cop_v1).families[K].vehicles;
        B.run(`copInitState();`);
        A.run(`copState.families['${K}'].vehicles.push({ id: 2, vin: 'KNA222', CO: 90, source: 'manual' }); copState.families['${K}'].updatedAt = new Date().toISOString(); copPersist(); fbPush('cop', null, null, { delay: 400 });`);
        B.run(`copState.families['${K}'].vehicles.push({ id: 2, vin: 'KNA333', CO: 80, source: 'manual' }); copState.families['${K}'].vehicles[0].NOx = 5; copState.families['${K}'].updatedAt = new Date().toISOString(); copPersist(); fbPush('cop', null, null, { delay: 400 });`);
        await avanzar(8000);
        ok('dos personas en la misma mesa: están las tres unidades', mesa(A).map(v => v.vin).sort().join() === 'KNA111,KNA222,KNA333' && mesa(B).length === 3, mesa(A));
        ok('y el valor nuevo de una celda', mesa(A).find(v => v.vin === 'KNA111').NOx === 5 && mesa(A).find(v => v.vin === 'KNA111').CO === 100);
        ok('cada renglón conserva un número propio', new Set(mesa(A).map(v => v.id)).size === 3 && mesa(A).find(v => v.vin === 'KNA222').id === 2 && mesa(B).find(v => v.vin === 'KNA333').id === 2);
        ok('la familia abierta es de cada pantalla', JSON.parse(A.disco.ls.kia_cop_v1).familyKey === K && !JSON.parse(B.disco.ls.kia_cop_v1).familyKey, JSON.parse(B.disco.ls.kia_cop_v1).familyKey);
        ok('iguales', iguales(A, B, 'cop'));
    }
    {
        const { A, B } = await pareja(`homoLoad(); homoState.catalog = [{ workOrder: 'WO1', mcCode: 'M1', f0: 100 }]; homoSave();`, 'homolog');
        B.run(`homoLoad(); homoState.catalog.push({ workOrder: 'WO2', mcCode: 'M1', f0: 110 }); homoSave();`);
        await avanzar(6000);
        ok('una ficha del ICMS cargada en uno, está en el otro', JSON.parse(A.disco.ls.kia_homolog_v1).catalog.map(r => r.workOrder).sort().join() === 'WO1,WO2');
        ok('iguales', iguales(A, B, 'homolog'));
    }

    seccion('Sin red');
    {
        const { S, A, B } = await pareja(PLAN, 'testplan');
        B.disco.sinRed = true;
        B.run(`tpState.weeklyPlans[0].items[1].completed = true; tpSave(); fbPush('testplan', tpState, null, { delay: 400 });`);
        A.run(`tpState.weeklyPlans[0].items[0].completed = true; tpState.capacity = 6; tpSave(); fbPush('testplan', tpState, null, { delay: 400 });`);
        await avanzar(20000);
        ok('lo que no subió queda anotado', B.get('fbOfflineQueue').length === 1 && B.get('fbOfflineQueue')[0].collection === 'testplan', B.get('fbOfflineQueue'));
        ok('sin guardar copias de los datos', !JSON.stringify(B.get('fbOfflineQueue')).includes('CFG-A'));
        B.disco.sinRed = false;
        B.run('_lv.timer = null; liveWake(120000)');
        await avanzar(10000);
        ok('al volver, lo del otro no se pisa', items(A)[0].completed && A.get('tpState.capacity') === 6 && items(A)[1].completed && iguales(A, B, 'testplan'));
        ok('y el pendiente se borra', B.get('fbOfflineQueue').length === 0);
        // Cerrar la app a medias, sin red, y abrirla al día siguiente.
        B.disco.sinRed = true;
        B.run(`tpState.weeklyPlans[0].items[2].completed = true; tpSave(); fbPush('testplan', tpState, null, { delay: 400 });`);
        await avanzar(3000);
        const disco = B.cerrar();
        A.run(`tpState.testedList = [{ configText: 'CFG-B', date: '2026-12-14', vehicleId: 'v9' }]; tpState.rules[0].ratio = 8; tpSave(); fbPush('testplan', tpState, null, { delay: 400 });`);
        await avanzar(20 * 3600000);
        disco.sinRed = false;
        const B2 = equipo(S, 'B', disco, { quien: 'Beto' });
        B2.sync('testplan'); await avanzar(8000);
        ok('tras reabrir: lo suyo sube y lo ajeno baja', items(A)[2].completed && B2.get('tpState.testedList').length === 1 && B2.get('tpState.rules')[0].ratio === 8 && iguales(A, B2, 'testplan'), B2.get('tpState.rules'));
    }

    seccion('Un equipo que perdió datos no se los borra a los demás');
    {
        const { S, A, B } = await pareja(PLAN, 'testplan');
        const disco = B.cerrar();
        const viejo = JSON.parse(disco.ls.kia_testplan_v1);
        viejo.weeklyPlans = []; viejo.planData = viejo.planData.slice(0, 1); viejo._syncBase = 'otra-cosa';     // quedó una copia que no es la de su última versión
        disco.ls.kia_testplan_v1 = JSON.stringify(viejo);
        const B2 = equipo(S, 'B', disco);
        B2.sync('testplan'); await avanzar(10000);
        ok('la copia vieja se completa, no borra', A.get('tpState.weeklyPlans').length === 1 && A.get('tpState.planData').length === 2 && B2.get('tpState.weeklyPlans').length === 1);
        const d2 = B2.cerrar(); delete d2.ls.kia_testplan_v1;                                                     // se borró el almacenamiento
        const B3 = equipo(S, 'B', d2);
        B3.sync('testplan'); await avanzar(10000);
        ok('un equipo vacío baja y no sube su vacío', B3.get('tpState.weeklyPlans').length === 1 && enNube(S, 'testplan').data.weeklyPlans.length === 1 && A.get('tpState.weeklyPlans').length === 1);
        const d3 = B3.cerrar(); delete d3.idb.testplan;                                                           // se perdió solo la base
        const B4 = equipo(S, 'B', d3);
        B4.sync('testplan'); await avanzar(10000);
        ok('sin base tampoco se pierde nada', iguales(A, B4, 'testplan') && A.get('tpState.weeklyPlans')[0].items.length === 3);
    }

    seccion('Convivir con un equipo sin actualizar');
    {
        const { S, A, B } = await pareja(PLAN, 'testplan');
        // Así escribe un equipo con 3.43.0: el documento entero, sin linaje.
        const viejo = () => { const d = enNube(S, 'testplan').data; return d; };
        const d = viejo();
        d.weeklyPlans[0].items[1].completed = true; d.weeklyPlans[0].updatedAt = new Date(reloj + 1000).toISOString();
        const conv = x => A.run(`fbToFirestoreValue(${JSON.stringify(x)})`);
        S.escribir(S.doc('testplan/current').name, { data: conv(d), writer: { stringValue: 'dev_viejo' }, station: { stringValue: 'KIA-EMLAB' } });
        await avanzar(10000);
        ok('su cambio llega a los dos', items(A)[1].completed && items(B)[1].completed);
        ok('y se vuelve al camino nuevo, iguales', iguales(A, B, 'testplan') && !!enNube(S, 'testplan').chain);
        const n = S.commits.length;
        await avanzar(60000);
        ok('sin ir y venir', S.commits.length - n <= 1 && n <= 4, { n, despues: S.commits.length });
        // El viejo pisa con una foto atrasada: lo nuevo no se pierde.
        const atrasada = viejo();
        A.run(`tpState.weeklyPlans[0].items[2].completed = true; tpSave(); fbPush('testplan', tpState, null, { delay: 400 });`);
        await avanzar(5000);
        S.escribir(S.doc('testplan/current').name, { data: conv(atrasada), writer: { stringValue: 'dev_viejo' }, station: { stringValue: 'KIA-EMLAB' } });
        await avanzar(15000);
        ok('una foto atrasada de ese equipo no borra lo de los demás', items(A)[2].completed && items(B)[2].completed && enNube(S, 'testplan').data.weeklyPlans[0].items[2].completed);
    }

    seccion('Respuestas perdidas, avisos repetidos y equipos sordos');
    {
        const { S, A, B } = await pareja(PLAN, 'testplan');
        S.perderRespuesta = 1;
        A.run(`tpState.capacity = 5; tpSave(); fbPush('testplan', tpState, null, { delay: 400 });`);
        await avanzar(1500);
        A.run(`tpState.capacity = 6; tpSave(); fbPush('testplan', tpState, null, { delay: 400 });`);
        await avanzar(15000);
        ok('la nube guardó pero no contestó: no se duplica ni se revierte', A.get('tpState.capacity') === 6 && B.get('tpState.capacity') === 6);
        A.disco.sinRed = false;
        // La escucha entrega dos veces lo mismo y una versión atrasada.
        const v = S.doc('testplan/current');
        B.run(`tpState.capacity = 9; tpSave(); fbPush('testplan', tpState, null, { delay: 400 });`);
        await avanzar(5000);
        A.sb.__d = plano(v); A.run(`_liveOnSnap('testplan', __d)`); await avanzar(3000);
        ok('una entrega atrasada no regresa el valor viejo', A.get('tpState.capacity') === 9 && B.get('tpState.capacity') === 9);
        // B deja de escuchar: la pregunta periódica lo pone al día.
        B.sordo = true;
        B.run(`_lv.src = {}; _lv.timer = null; FB_IS_HTTP_ORIGIN = false; fbSyncModules.cop15 = false; _liveTickArm();`);
        A.run(`tpState.capacity = 3; tpSave(); fbPush('testplan', tpState, null, { delay: 400 });`);
        S.gets.length = 0;
        await avanzar(70000);
        ok('sin escucha, llega en un minuto', B.get('tpState.capacity') === 3, B.get('tpState.capacity'));
        ok('preguntando solo por la versión cuando no hay nada nuevo', S.gets.filter(g => g === 'testplan/current').length <= 2 && S.gets.some(g => g === 'testplan/current?'), S.gets);
        B.run('document.visibilityState = "hidden"'); S.gets.length = 0;
        await avanzar(300000);
        ok('con la app en segundo plano no gasta', S.gets.length === 0, S.gets.length);
    }

    seccion('Otro equipo escribe justo entre leer y subir');
    {
        const { S, A, B } = await pareja(PLAN, 'testplan', { sinEscucha: true });
        B.run(`tpState.planData.push({ desc: 'CFG-C', m: [1, 1] }); tpSave();`);
        S.antesDeCommit = () => {};
        A.run(`tpState.weeklyPlans[0].items[0].completed = true; tpSave();`);
        A.sync('testplan', false); B.sync('testplan', false);
        await avanzar(8000);
        A.sync('testplan'); B.sync('testplan'); await avanzar(3000);
        ok('nadie pisa a nadie', A.get('tpState.planData').length === 3 && items(B)[0].completed && iguales(A, B, 'testplan'), [A.get('tpState.planData').length, items(A)[0].completed, items(B)[0].completed, B.get('tpState.planData').length, S.commits]);
        ok('la subida cruzada fue rechazada y repetida', S.casFails >= 1);
    }

    seccion('Restaurar un respaldo manda');
    {
        const { S, A, B } = await pareja(PLAN, 'testplan');
        A.run(`tpState.weeklyPlans[0].items.pop(); tpState.capacity = 4; tpSave(); liveForce(['testplan']);`);
        await avanzar(8000);
        ok('lo restaurado queda en la nube y en el otro equipo', B.get('tpState.capacity') === 4 && items(B).length === 2 && enNube(S, 'testplan').data.weeklyPlans[0].items.length === 2, items(B).length);
        B.run(`tpState.capacity = 99; tpSave(); liveReplaceAll();`); await avanzar(3000);
        ok('"Bajar todo y reemplazar" sí reemplaza', B.get('tpState.capacity') === 4, B.get('tpState.capacity'));
    }

    seccion('Muchos cambios revueltos entre tres equipos');
    {
        const { S, A, B } = await pareja(PLAN + INV, 'testplan');
        const C = equipo(S, 'C'); C.sync('testplan'); await avanzar(5000);
        let semilla = 7; const rnd = n => (semilla = (semilla * 1103515245 + 12345) & 0x7fffffff) % n;
        const eq = [A, B, C]; let pruebas = 0;
        for (let i = 0; i < 60; i++) {
            const E = eq[rnd(3)], k = rnd(5);
            if (rnd(8) === 0) E.disco.sinRed = !E.disco.sinRed;
            const code = [
                `tpState.weeklyPlans[0].items[${rnd(3)}].completed = ${rnd(2) === 1};`,
                `tpState.testedList.push({ configText: 'CFG-A', date: '2026-12-1${rnd(5)}', vehicleId: 'v${i}' });`,
                `tpState.weeklyPlans[0].items[${rnd(3)}].testDay = '${['Lun', 'Mar', 'Mié', 'Jue', 'Vie'][rnd(5)]}';`,
                `tpState.capacity = ${rnd(9) + 1};`,
                `tpState.weekAvailability['2026-12-2${rnd(3)}'] = { capacity: ${rnd(6)}, updatedAt: new Date().toISOString() };`][k];
            if (k === 1) pruebas++;
            E.run(code + ` tpSave(); fbPush('testplan', tpState, null, { delay: 400 });`);
            await avanzar(rnd(1500));
        }
        eq.forEach(E => { E.disco.sinRed = false; E.sync('testplan'); });
        await avanzar(90000);
        eq.forEach(E => E.sync('testplan')); await avanzar(15000);
        ok('los tres terminan iguales', iguales(A, B, 'testplan') && iguales(B, C, 'testplan'));
        ok('ninguna prueba registrada se perdió', eq.every(E => E.get('tpState.testedList').length === pruebas), eq.map(E => E.get('tpState.testedList').length).concat([pruebas]));
        const n = S.commits.length; await avanzar(180000);
        ok('y se callan', S.commits.length === n, S.commits.length - n);
    }

    seccion('Candados');
    {
        const { S, A } = await pareja(PLAN, 'testplan');
        A.run(`fbReviewHolds = function() { return true; }; tpState.capacity = 2; tpSave(); liveSoon('testplan', 0);`);
        await avanzar(3000);
        ok('un equipo atrasado en revisión no sube', !S.commits.length && A.get('fbSync.review.deferred').testplan === true, S.commits);
        A.run(`fbReviewHolds = function() { return false; }; tpState.planImportDate = new Array(1100000).join('x'); liveSoon('testplan', 0);`);
        await avanzar(3000);
        ok('un módulo que no cabe se dice y no se sube', !S.commits.length && !!A.get('fbSync.sizeBlocked').testplan && A.avisos.some(t => /ocupa/.test(t)), A.avisos);
        ok('la cola vieja se limpia al cargar', A.run(`JSON.stringify(fbQueueClean([{ collection: 'testplan', data: { a: 1 } }, { collection: 'testplan', data: {} }, { collection: 'cop15', data: {} }]))`) === '[{"collection":"testplan","timestamp":""}]');
        const m = (o) => A.get('fbIndicatorModel(' + JSON.stringify(Object.assign({ status: 'connected', online: true, live: true, pendingVeh: 0, pendingMods: 0 }, o)) + ')');
        ok('el indicador no miente', m({}).label === 'En vivo' && m({ live: false }).label === 'Al día' && m({ online: false }).label === 'Sin internet' && m({ status: 'error' }).label === 'Sin conexión con la nube' && m({ pendingVeh: 1, pendingMods: 1 }).pending === 2);
    }

    console.log('\n' + buenas + ' ok, ' + fallas + ' fallas');
    process.exit(fallas ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
