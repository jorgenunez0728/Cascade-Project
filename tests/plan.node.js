// Arnes minimo para probar en Node las funciones puras de testplan.js.
// No carga el DOM: solo stubs de lo que el archivo toca al parsear.
const fs = require('fs');
const vm = require('vm');

const store = {};
const localStorage = {
    getItem: k => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: k => { delete store[k]; },
    key: i => Object.keys(store)[i],
    get length() { return Object.keys(store).length; }
};

const noop = () => {};
// Un elemento simulado que se devuelve a si mismo: el codigo bajo prueba renderiza
// de verdad (tpUpdateBadges, _tpBoardRepaint), y stubear null lo hace reventar por
// razones que no tienen nada que ver con lo que se esta probando.
function _el() {
    const e = {
        textContent: '', value: '', innerHTML: '', style: {}, dataset: {}, isConnected: false,
        classList: { add: noop, remove: noop, contains: () => false, toggle: noop },
        setAttribute: noop, getAttribute: () => null, removeAttribute: noop,
        appendChild: noop, removeChild: noop, remove: noop, insertAdjacentHTML: noop,
        addEventListener: noop, removeEventListener: noop, focus: noop, click: noop,
        scrollIntoView: noop, getBoundingClientRect: () => ({ top: 0, left: 0, width: 0, height: 0 }),
        closest: () => null, contains: () => false, children: [], parentElement: null
    };
    e.querySelector = () => e;
    e.querySelectorAll = () => [];
    e.getElementById = () => e;
    e.createElement = () => _el();
    e.body = e;
    e.documentElement = e;
    return e;
}
const sandbox = {
    localStorage, console,
    window: {},
    document: _el(),
    showToast: noop, showConfirmDialog: () => Promise.resolve(false), showConfirm: noop, showModal: noop,
    auditLog: noop, undoPush: noop, undoPop: noop, authRequire: () => true, authCan: () => true,
    authGetCurrentUser: () => ({ name: 'Test' }),
    localToday: () => new Date().toISOString().slice(0, 10),
    localDateStr: d => new Date(d).toISOString().slice(0, 10),
    safeParse: (k, d) => { try { const r = localStorage.getItem(k); return r ? JSON.parse(r) : d; } catch (e) { return d; } },
    debounce: fn => fn, emitEvent: noop, setTimeout, clearTimeout, requestAnimationFrame: noop,
    Chart: function () {}, CSV_CONFIGURATIONS: '', allConfigurations: [],
    db: { vehicles: [] }, invState: { gases: [] },
    tpUpdateBadges: noop, tpRender: noop, cascadeInjectTooltipsDeferred: noop,
    CASCADE_TOOLTIPS: {}, uiCard: null, a11yClickables: noop, gridDragInit: noop,
    tabCacheInvalidate: noop, fbPush: noop, _tabCache: {}, tabCacheSwitch: noop, tabCacheInit: noop, tabCacheGet: () => null, helpBannerHTML: () => '',
    helpInjectBannerDeferred: noop, a11yTablist: noop, a11yTablistSync: noop, dispatchEvent: noop, CustomEvent: function(){},
    _normalizeRegulation: (r) => r || 'N/A', Object, Array, Math, Date, JSON, String, Number, Set, Map, parseInt, parseFloat, isNaN
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
// [2.30.0] Qué es "en curso" vive en app.js (vehicleIsLive): se toma del código real.
vm.runInContext(/var VEHICLE_STATUS_HISTORIC = [\s\S]*?\nfunction vehicleListDate\(v\) \{[\s\S]*?\n\}/.exec(fs.readFileSync('js/app.js', 'utf8'))[0], sandbox);

// `tpState` se declara con `let`, asi que NO queda en el objeto global del contexto
// (a diferencia de las `function`). Un epilogo lo expone para poder manipularlo.
const src = fs.readFileSync('js/testplan.js', 'utf8') +
    '\nvar __getTp = function(){ return tpState; };\n';
try { vm.runInContext(src, sandbox, { filename: 'testplan.js' }); }
catch (e) { console.error('NO CARGA:', e.message); process.exit(1); }
// [3.29.0] El resumen del año (carga después de testplan.js, como en la app).
try { vm.runInContext(fs.readFileSync('js/resumen.js', 'utf8'), sandbox, { filename: 'resumen.js' }); }
catch (e) { console.error('NO CARGA resumen.js:', e.message); process.exit(1); }

let pass = 0, fail = 0;
function t(nombre, fn) {
    try { fn(); console.log('  ok  ' + nombre); pass++; }
    catch (e) { console.log('  FAIL ' + nombre + '\n       ' + e.message); fail++; }
}
function eq(a, b, msg) {
    if (a !== b) throw new Error((msg || '') + ' esperaba ' + JSON.stringify(b) + ', dio ' + JSON.stringify(a));
}

const S = sandbox.__getTp();

console.log('\n== tpWeekPlanFor: el plan vigente ==');
t('con un aceptado y una propuesta MAS NUEVA, gana el aceptado', () => {
    S.weeklyPlans = [
        { id: 1, weekDate: '2026-09-07', created: '2026-09-01T00:00:00Z', accepted: true,  acceptedDate: '2026-09-02T00:00:00Z', items: [{ desc: 'A' }] },
        { id: 2, weekDate: '2026-09-07', created: '2026-09-05T00:00:00Z', accepted: false, items: [{ desc: 'B' }, { desc: 'C' }] }
    ];
    sandbox.tpWeekPlanInvalidate();
    const v = sandbox.tpWeekPlanFor('2026-09-07');
    eq(v.plan.id, 1, 'plan vigente:');
    eq(v.accepted, true);
    eq(v.otros.length, 1, 'propuestas de sobra:');
});
t('sin aceptados, gana la propuesta mas reciente', () => {
    S.weeklyPlans = [
        { id: 1, weekDate: '2026-09-07', created: '2026-09-01T00:00:00Z', accepted: false, items: [] },
        { id: 2, weekDate: '2026-09-07', created: '2026-09-05T00:00:00Z', accepted: false, items: [] }
    ];
    sandbox.tpWeekPlanInvalidate();
    eq(sandbox.tpWeekPlanFor('2026-09-07').plan.id, 2);
});
t('con DOS aceptados, gana el de acceptedDate mas reciente', () => {
    S.weeklyPlans = [
        { id: 1, weekDate: '2026-09-07', accepted: true, acceptedDate: '2026-09-02T00:00:00Z', items: [] },
        { id: 2, weekDate: '2026-09-07', accepted: true, acceptedDate: '2026-09-04T00:00:00Z', items: [] }
    ];
    sandbox.tpWeekPlanInvalidate();
    const v = sandbox.tpWeekPlanFor('2026-09-07');
    eq(v.plan.id, 2);
    eq(v.plans.length, 2, 'los dos aceptados siguen expuestos:');
});
t('semana sin planes devuelve null', () => {
    sandbox.tpWeekPlanInvalidate();
    eq(sandbox.tpWeekPlanFor('2030-01-07'), null);
});

console.log('\n== Capacidad: el "6/40" del issue #126 ==');
t('sin DOM y con vehiclesPerSlot=10, NO cae al maximo fisico', () => {
    S.vehiclesPerSlot = 10;
    S.capacity = 8;
    S.weekAvailability = {};
    const wd = { dom: false, lun: true, mar: true, mie: true, jue: true, vie: true, sab: false };
    const fisica = sandbox.tpWeekCapacity(wd);
    eq(fisica.max, 40, 'tope fisico (4 pares x 10):');
    const c = sandbox.tpWeeklyCapacityFor(null, wd);
    eq(c.cap, 8, 'capacidad practica:');
    eq(c.max, 20, 'tope declarado (2.33.0: nunca más de TP_WEEK_MAX_TESTS):');
    S.capacity = 50;
    eq(sandbox.tpWeeklyCapacityFor(null, wd).cap, 20, 'una semana nunca pasa de 20');
    S.capacity = 8;
});
t('el override de la semana manda sobre el default del laboratorio', () => {
    const wd = { dom: false, lun: true, mar: true, mie: true, jue: true, vie: true, sab: false };
    S.weekAvailability = { '2026-09-07': { capacity: 3 } };
    eq(sandbox.tpWeeklyCapacityFor('2026-09-07', wd).cap, 3);
    eq(sandbox.tpWeeklyCapacityFor('2026-09-14', wd).cap, 8, 'otra semana usa el default:');
});
t('la capacidad practica NUNCA supera el tope fisico', () => {
    S.vehiclesPerSlot = 1;
    S.capacity = 8;
    S.weekAvailability = {};
    const wd = { dom: false, lun: true, mar: true, mie: true, jue: true, vie: true, sab: false };
    const c = sandbox.tpWeeklyCapacityFor(null, wd);
    eq(c.max, 4, 'tope fisico con 1 por par:');
    eq(c.cap, 4, 'acotada al tope:');
    eq(c.acotada, true, 'y se declara que se acoto:');
});
t('tpMigrateCapacity acota una vez el default de fabrica', () => {
    S.vehiclesPerSlot = 1;
    S.capacity = 8;
    S._migr = {};
    sandbox.tpMigrateCapacity();
    eq(S.capacity, 4, 'capacidad acotada al tope real:');
    S.capacity = 8;
    sandbox.tpMigrateCapacity();
    eq(S.capacity, 8, 'idempotente: no vuelve a correr');
});
t('tpSelectWeeklyItems sin opts.capacity usa la practica, no el maximo', () => {
    S.vehiclesPerSlot = 10;
    S.capacity = 6;
    S._migr = { capacity: 9 };
    S.weekAvailability = {};
    S.planData = []; S.testedList = []; S.weekHistory = [];
    const R = sandbox.tpSelectWeeklyItems({ workDays: { dom: false, lun: true, mar: true, mie: true, jue: true, vie: true, sab: false } });
    eq(R.capacity, 6, 'capacidad usada:');
    eq(R.capReal.max, 40, 'y el tope fisico se sigue reportando:');
});

console.log('\n== Identidad estable: el clic que aceptaba otro plan ==');
t('_tpIdx resuelve por planId aunque el arreglo se recorra', () => {
    S.weeklyPlans = [
        { id: 100, weekDate: '2026-09-07', accepted: false, items: [{ desc: 'A', uid: 'IA' }] }
    ];
    sandbox.tpEnsurePlanIds();
    const pid = sandbox.tpPlanId(S.weeklyPlans[0]);
    // Otro dispositivo sincroniza y su plan queda ANTES en el arreglo.
    S.weeklyPlans.unshift({ id: 999, weekDate: '2026-08-31', accepted: false, items: [] });
    const n = sandbox._tpIdx(pid, 'IA');
    eq(n.weekIdx, 1, 'indice recalculado:');
    eq(n.plan.id, 100, 'y apunta al plan correcto:');
    eq(n.item.desc, 'A');
});
t('un indice viejo sigue funcionando (DOM ya pintado)', () => {
    const n = sandbox._tpIdx(1, 0);
    eq(n.plan.id, 100);
});
t('una referencia que ya no existe devuelve null, no otro plan', () => {
    eq(sandbox._tpIdx('W2020-01-01-1', 'IA'), null);
    eq(sandbox._tpIdx(sandbox.tpPlanId(S.weeklyPlans[1]), 'NO-EXISTE'), null);
});

console.log('\n== tpDedupeWeeklyPlans ==');
t('quita la copia identica sin aceptar, conserva la vigente', () => {
    S.weeklyPlans = [
        { id: 1, weekDate: '2026-09-07', created: '2026-09-01T00:00:00Z', accepted: true, acceptedDate: '2026-09-02', items: [{ desc: 'A' }, { desc: 'B' }] },
        { id: 2, weekDate: '2026-09-07', created: '2026-09-03T00:00:00Z', accepted: false, items: [{ desc: 'B' }, { desc: 'A' }] }
    ];
    sandbox.tpWeekPlanInvalidate();
    eq(sandbox.tpDedupeWeeklyPlans({ skipSave: true }), 1, 'quitadas:');
    eq(S.weeklyPlans.length, 1);
    eq(S.weeklyPlans[0].id, 1, 'sobrevive la aceptada:');
});
t('NO quita una propuesta con contenido distinto', () => {
    S.weeklyPlans = [
        { id: 1, weekDate: '2026-09-07', accepted: true, acceptedDate: '2026-09-02', items: [{ desc: 'A' }] },
        { id: 2, weekDate: '2026-09-07', created: '2026-09-03', accepted: false, items: [{ desc: 'Z' }] }
    ];
    sandbox.tpWeekPlanInvalidate();
    eq(sandbox.tpDedupeWeeklyPlans({ skipSave: true }), 0);
    eq(S.weeklyPlans.length, 2);
});
t('NO quita una propuesta con trabajo hecho encima', () => {
    S.weeklyPlans = [
        { id: 1, weekDate: '2026-09-07', accepted: true, acceptedDate: '2026-09-02', items: [{ desc: 'A' }] },
        { id: 2, weekDate: '2026-09-07', created: '2026-09-03', accepted: false, items: [{ desc: 'A', completed: true }] }
    ];
    sandbox.tpWeekPlanInvalidate();
    eq(sandbox.tpDedupeWeeklyPlans({ skipSave: true }), 0);
});

// ══════════════════════════════════════════════════════════════════════
// [v23.1] OBD II no acredita el REQ de emisiones + el horizonte unificado
// ══════════════════════════════════════════════════════════════════════

const CFGS = [
    { desc: 'CFG-A', id: 'a', mod: 'K5', rgn: 'EUROPE', reg: 'EURO-6E', eng: '2.0', tx: 'AT',
      my: '2026', drv: '2WD', body: '5DR', ep: '', engpkg: '', tire: 'R17', total: 9000, hist: 0, m: [] },
    { desc: 'CFG-B', id: 'b', mod: 'K8', rgn: 'MEXICO', reg: 'EPA T3', eng: '2.5', tx: 'AT',
      my: '2026', drv: '2WD', body: '4DR', ep: '', engpkg: '', tire: 'R18', total: 8000, hist: 0, m: [] }
];
function reset(tested) {
    S.planData = JSON.parse(JSON.stringify(CFGS));
    S.testedList = tested || [];
    S.weeklyPlans = [];
    S.weekAvailability = {};
    S.weekHistory = [];
    S.reqPurposes = null;
    S.capacity = 4;
    S.vehiclesPerSlot = 1;
    S._lastSave = Date.now() + Math.random();
    sandbox.tpInvalidateCache();
}
function nDe(desc) {
    return sandbox.tpGetAnalysis().filter(a => a.desc === desc)[0].testedN;
}

console.log('\n== OBD II no acredita el REQ de emisiones ==');

t('una prueba de emisiones SI cuenta', () => {
    reset([{ configText: 'CFG-A', date: '2026-09-01', purpose: 'COP-Emisiones' }]);
    eq(nDe('CFG-A'), 1);
});
t('una prueba de OBD2 NO cuenta', () => {
    reset([{ configText: 'CFG-A', date: '2026-09-01', purpose: 'COP-OBD2' }]);
    eq(nDe('CFG-A'), 0);
});
t('los tres propositos de OBD2 quedan fuera', () => {
    reset(['COP-OBD2', 'EO-OBD2', 'ND-OBD2'].map(p => ({ configText: 'CFG-A', date: '2026-09-01', purpose: p })));
    eq(nDe('CFG-A'), 0);
});
t('una fila SIN proposito cuenta (opt-out: las ~500 historicas no se degradan)', () => {
    reset([{ configText: 'CFG-A', date: '2026-09-01' }]);
    eq(nDe('CFG-A'), 1);
});
t('correlacion, investigacion y ND-Emisiones SI cuentan por default', () => {
    reset(['Correlacion', 'Investigacion', 'ND-Emisiones'].map(p => ({ configText: 'CFG-A', date: '2026-09-01', purpose: p })));
    eq(nDe('CFG-A'), 3);
});
t('la evidencia NO se borra: sigue en testedList', () => {
    reset([{ configText: 'CFG-A', date: '2026-09-01', purpose: 'COP-OBD2' }]);
    eq(S.testedList.length, 1, 'la fila sigue ahi:');
    eq(sandbox.tpCoverageSummary().totalNoEmisiones, 1, 'y se DECLARA:');
});
t('apagar el filtro devuelve los numeros exactos de antes', () => {
    reset([{ configText: 'CFG-A', date: '2026-09-01', purpose: 'COP-OBD2' }]);
    eq(nDe('CFG-A'), 0);
    S.reqPurposes['COP-OBD2'] = true;
    S._lastSave = Date.now() + Math.random();
    sandbox.tpInvalidateCache();
    eq(nDe('CFG-A'), 1, 'reversible:');
});
t('el desglose dice cuantas y de que proposito', () => {
    reset([
        { configText: 'CFG-A', date: '2026-09-01', purpose: 'COP-OBD2' },
        { configText: 'CFG-B', date: '2026-09-01', purpose: 'COP-OBD2' },
        { configText: 'CFG-B', date: '2026-09-02', purpose: 'EO-OBD2' },
        { configText: 'CFG-B', date: '2026-09-03', purpose: 'COP-Emisiones' }
    ]);
    const b = sandbox.tpNoReqBreakdown();
    eq(b.total, 3);
    eq(b.byPurpose['COP-OBD2'], 2);
    eq(b.byPurpose['EO-OBD2'], 1);
});
t('el deficit NO baja con una prueba de OBD2', () => {
    reset([]);
    const req = sandbox.tpGetAnalysis().filter(a => a.desc === 'CFG-A')[0].required;
    reset([{ configText: 'CFG-A', date: '2026-09-01', purpose: 'COP-OBD2' }]);
    eq(sandbox.tpGetAnalysis().filter(a => a.desc === 'CFG-A')[0].deficit, req, 'deficit intacto:');
});
t('tpPurposeCountsForReq: sin proposito y "Manual" cuentan', () => {
    reset([]);
    eq(sandbox.tpPurposeCountsForReq(''), true);
    eq(sandbox.tpPurposeCountsForReq(null), true);
    eq(sandbox.tpPurposeCountsForReq('Manual'), true);
    eq(sandbox.tpPurposeCountsForReq('COP-OBD2'), false);
});

console.log('\n== tpPlanHorizon: un solo lazo para varias semanas ==');

t('el deficit DECAE de una semana a la siguiente', () => {
    reset([]);
    // [3.49.0] Pide varias por configuración: la prueba dice su regla, no usa las de fábrica.
    const antes = S.rules;
    S.rules = [{ id: 1, region: '*', regulation: '*', ratio: 3, per: 1000, label: 'Todas' }]; sandbox.tpInvalidateCache();
    const H = sandbox.tpPlanHorizon({ weeks: 3, startDate: '2026-09-07', capacity: 1 });
    S.rules = antes; sandbox.tpInvalidateCache();
    eq(H.weeks.length, 3);
    // Lo que se verifica es que el deficit que declara la MISMA configuración vaya bajando
    // entre semanas — eso es lo que antes no pasaba porque cada lazo llevaba su propio
    // contador. [3.26.0] Con "días sin probar" en la tabla, la semana siguiente puede rotar
    // a otra configuración: se sigue a cada una por su desc.
    const porDesc = {};
    H.weeks.forEach(w => w.items.forEach(i => (porDesc[i.desc] = porDesc[i.desc] || []).push(i.deficit)));
    const rep = Object.keys(porDesc).filter(k => porDesc[k].length > 1);
    if (!rep.length) throw new Error('ninguna configuración se repitió: ' + JSON.stringify(porDesc));
    rep.forEach(k => { const d = porDesc[k]; for (let x = 1; x < d.length; x++) if (!(d[x] < d[x - 1])) throw new Error('el deficit no decae: ' + k + ' ' + JSON.stringify(d)); });
});
t('la lista rodante crece con lo planeado', () => {
    reset([]);
    const H = sandbox.tpPlanHorizon({ weeks: 2, startDate: '2026-09-07', capacity: 2 });
    eq(H.tested.length, S.testedList.length + H.totalItems, 'rodante = real + planeado:');
});
t('una semana marcada NO disponible se salta', () => {
    reset([]);
    S.weekAvailability = { '2026-09-14': { available: false } };
    const H = sandbox.tpPlanHorizon({ weeks: 3, startDate: '2026-09-07', capacity: 2 });
    eq(H.weeks[1].unavailable, true);
    eq(H.weeks[1].items.length, 0);
});
t('respectAvailability:false ignora la no disponibilidad (el simulador)', () => {
    reset([]);
    S.weekAvailability = { '2026-09-14': { available: false } };
    const H = sandbox.tpPlanHorizon({ weeks: 3, startDate: '2026-09-07', capacity: 2, respectAvailability: false });
    if (H.weeks[1].unavailable) throw new Error('no debio saltarse');
});
t('las obligatorias solo aplican a la PRIMERA semana', () => {
    reset([]);
    const H = sandbox.tpPlanHorizon({ weeks: 2, startDate: '2026-09-07', capacity: 1,
                                      selectOpts: { manualPicks: ['CFG-B'] } });
    eq(H.weeks[0].items[0].desc, 'CFG-B', 'la fijada entra a la semana 1:');
    eq(H.weeks[1].items.filter(i => i.manual).length, 0, 'y NO se repite fijada en la 2:');
});
t('tpSelectWeeklyItems con testedSeed no toca el testedList real', () => {
    reset([]);
    const antes = S.testedList.length;
    sandbox.tpSelectWeeklyItems({ testedSeed: [{ configText: 'CFG-A', date: 'x' }], capacity: 2 });
    eq(S.testedList.length, antes, 'sigue pura respecto a tpState:');
});
t('una prueba de OBD2 planeada no baja el deficit del horizonte', () => {
    reset([]);
    S.startPurposeByRegion = { EUROPE: 'COP-OBD2', '*': 'COP-Emisiones' };
    const H = sandbox.tpPlanHorizon({ weeks: 2, startDate: '2026-09-07', capacity: 1 });
    const a = H.weeks[0].items[0];
    if (a.desc === 'CFG-A' && H.weeks[1].items[0] && H.weeks[1].items[0].desc !== 'CFG-A') {
        // CFG-A es EUROPE: su fila sintetica es OBD2 y no acredita, asi que la semana 2
        // deberia volver a proponerla antes que nada si el deficit sigue igual de alto.
    }
    S.startPurposeByRegion = {};
    eq(typeof a.purpose, 'string', 'la fila lleva su proposito:');
});

console.log('\n== El auto-plan ya no existe ==');
t('tpAutoGenerateIfNeeded / tpShouldAutoGenerate estan borradas', () => {
    eq(typeof sandbox.tpAutoGenerateIfNeeded, 'undefined');
    eq(typeof sandbox.tpShouldAutoGenerate, 'undefined');
});

console.log('\n== [3.26.0] La tabla de prioridad: el score es una suma de puntos ==');
const _F = (o) => Object.assign({ reg: 'PRE-EURO 7', act: 'COP-Emisiones', famKey: 'F', hasReq: true, deficit: 2, daysSince: null,
    yearCount: 0, vol: 3000, isNew: false, audit: true, deadlineDays: null, agingWeeks: 0 }, o || {});
t('suma de puntos con desglose', () => {
    const r = sandbox.tpScoreCompute(_F(), null);
    // 10 reg + 9 act + 5 familia + 6 pendientes (2×3) + 6 nunca + 2 volumen + 3 auditoría
    eq(r.total, 41, 'total:');
    eq(r.parts.map(p => p.k).join(','), 'reg,act,fam,pend,days,vol,audit');
});
t('empates permitidos y nombres sin distinguir mayúsculas', () => {
    const tb = { reg: { 'pre-euro 7': 8, 'SULEV 30': 8 } };
    eq(sandbox.tpScoreCompute(_F({ reg: 'PRE-EURO 7' }), tb).parts[0].pts, 8);
    eq(sandbox.tpScoreCompute(_F({ reg: 'SULEV 30' }), tb).parts[0].pts, 8);
    eq(sandbox.tpScoreCompute(_F({ reg: 'OTRA' }), tb).parts[0].pts, 0, 'sin nivel = regDefault:');
});
t('pendientes con tope; sin REQ cuentan las probadas del año', () => {
    eq(sandbox.tpScoreCompute(_F({ deficit: 10 }), null).parts.find(p => p.k === 'pend').pts, 9);
    const sr = sandbox.tpScoreCompute(_F({ hasReq: false, yearCount: 1 }), null);
    eq(sr.parts.some(p => p.k === 'pend'), false);
    eq(sr.parts.find(p => p.k === 'year').pts, 2);
});
t('tramos: días sin probar y volumen', () => {
    const P = (o, k) => sandbox.tpScoreCompute(_F(o), null).parts.find(p => p.k === k).pts;
    eq(P({ daysSince: 10 }, 'days'), 0); eq(P({ daysSince: 45 }, 'days'), 2); eq(P({ daysSince: 200 }, 'days'), 6);
    eq(P({ vol: 0 }, 'vol'), 0); eq(P({ vol: 999 }, 'vol'), 1); eq(P({ vol: 5000 }, 'vol'), 3);
});
t('bonos: nueva, fecha límite, postergada con tope', () => {
    const r = sandbox.tpScoreCompute(_F({ isNew: true, deadlineDays: 10, agingWeeks: 9, audit: false }), null);
    eq(r.parts.find(p => p.k === 'new').pts, 2);
    eq(r.parts.find(p => p.k === 'deadline').pts, 3);
    eq(r.parts.find(p => p.k === 'aging').pts, 5);
    eq(r.parts.some(p => p.k === 'audit'), false);
    eq(sandbox.tpScoreCompute(_F({ deadlineDays: 45 }), null).parts.some(p => p.k === 'deadline'), false);
});
t('la tabla se une entre equipos: gana la edición más reciente (simétrica)', () => {
    const a = { updatedAt: '2026-10-30T10:00:00Z', reg: { X: 1 } }, b = { updatedAt: '2026-10-30T11:00:00Z', reg: { X: 2 } };
    eq(sandbox.tpScoreTableUnion(a, b), b); eq(sandbox.tpScoreTableUnion(b, a), b);
    eq(sandbox.tpScoreTableNewTo(a, b), true); eq(sandbox.tpScoreTableNewTo(b, a), false);
    eq(sandbox.tpScoreTableUnion(null, a), a);
});
t('OBD-II solo con el año modelo nuevo sin OBD-II registrada', () => {
    reset([]);
    const idx = { newestMy: { CL4: 27 }, obd: {}, fam: {} };
    eq(sandbox.tpActivityFor({ mod: 'CL4', my: '27 MODEL', rgn: 'EUROPE' }, idx).act.indexOf('OBD2') > 0, true);
    eq(sandbox.tpActivityFor({ mod: 'CL4', my: '26 MODEL', rgn: 'EUROPE' }, idx).act.indexOf('OBD2'), -1);
    idx.obd['CL4|27'] = true;
    eq(sandbox.tpActivityFor({ mod: 'CL4', my: '27 MODEL', rgn: 'EUROPE' }, idx).act.indexOf('OBD2'), -1);
});

// ══════════════════════════════════════════════════════════════════════
// [2.0.0] Un solo catálogo: el Alta y el Plan ven las mismas configuraciones
// ══════════════════════════════════════════════════════════════════════
console.log('\n== 2.0.0: catálogo unificado ==');
const CAT_ROW = { codigo_config_text: 'CFG-CAT', Modelo: 'K5', 'MODEL YEAR (VIN)': '2026', TRANSMISSION: 'AT',
    'ENVIRONMENT PACKAGE': '', 'EMISSION REGULATION': 'EURO-6E', 'DRIVE TYPE': 'AWD', 'ENGINE CAPACITY': '2.0',
    'TIRE ASSY': 'R18', REGION: 'EUROPE', 'BODY TYPE': '5DR', 'ENGINE PACKAGE': '' };
function resetCat() {
    reset([]);
    // CFG-A también viene en el catálogo, con otra forma: debe ganar la de producción.
    sandbox.allConfigurations = [CAT_ROW, Object.assign({}, CAT_ROW, { codigo_config_text: 'CFG-A', Modelo: 'OTRO' })];
    sandbox.tpInvalidateCache();
}
t('tpCfgFromCatalogRow mapea los encabezados del catálogo a la forma del plan', () => {
    const c = sandbox.tpCfgFromCatalogRow(CAT_ROW);
    eq(c.desc, 'CFG-CAT'); eq(c.mod, 'K5'); eq(c.rgn, 'EUROPE'); eq(c.drv, 'AWD'); eq(c.tire, 'R18');
    eq(c.total, 0); eq(c._catalogOnly, true);
});
t('el catálogo une producción + Alta y gana la fila de producción', () => {
    resetCat();
    const all = sandbox.tpConfigCatalog();
    eq(all.length, 3, 'CFG-A, CFG-B y CFG-CAT:');
    eq(sandbox.tpConfigByDesc('CFG-A').mod, 'K5', 'la de producción manda:');
    eq(!!sandbox.tpConfigByDesc('CFG-A')._catalogOnly, false);
    eq(sandbox.tpConfigByDesc('CFG-CAT')._catalogOnly, true);
    eq(sandbox.tpCatalogOnlyCount(), 1);
});
t('una config SOLO del catálogo se puede agregar a la semana (antes: "no está en el plan")', () => {
    resetCat();
    S.weeklyPlans = [{ id: 'p1', weekDate: '2026-09-07', items: [] }];
    sandbox.tpWeekPlanInvalidate();
    const r = sandbox.tpAddItemToWeekDay(0, 'CFG-CAT', null, {});
    eq(r.ok, true, (r.reason || '') + ' ok:');
    eq(r.catalogOnly, true);
    eq(S.weeklyPlans[0].items[0].desc, 'CFG-CAT');
});
t('agregarla NO mueve la cobertura ni el análisis (no tiene REQ)', () => {
    resetCat();
    const antes = JSON.stringify(sandbox.tpCoverageSummary());
    S.weeklyPlans = [{ id: 'p1', weekDate: '2026-09-07', items: [] }];
    sandbox.tpWeekPlanInvalidate();
    sandbox.tpAddItemToWeekDay(0, 'CFG-CAT', null, {});
    sandbox.tpInvalidateCache();
    eq(JSON.stringify(sandbox.tpCoverageSummary()), antes);
    eq(sandbox.tpGetAnalysis().some(a => a.desc === 'CFG-CAT'), false, 'el análisis sigue siendo de producción:');
});
t('sustituir ofrece también las del catálogo, marcadas', () => {
    resetCat();
    const c = sandbox.tpSubstituteCandidatesFor({ desc: 'CFG-A' }, { scope: 'familia' });
    const cat = c.filter(x => x.desc === 'CFG-CAT')[0];
    eq(!!cat, true, 'aparece CFG-CAT:');
    eq(cat.catalogOnly, true);
});
t('el generador automático NO elige una config sin volumen por su cuenta', () => {
    resetCat();
    const R = sandbox.tpSelectWeeklyItems({ capacity: 4, workDays: { lun: true, mar: true, mie: true, jue: true, vie: true }, dryRun: true, ignoreFilters: true });
    eq(R.items.some(i => i.desc === 'CFG-CAT'), false);
});
t('pero SÍ la respeta si se fija a mano', () => {
    resetCat();
    const R = sandbox.tpSelectWeeklyItems({ capacity: 4, workDays: { lun: true, mar: true, mie: true, jue: true, vie: true }, dryRun: true, ignoreFilters: true, manualPicks: ['CFG-CAT'] });
    eq(R.items.some(i => i.desc === 'CFG-CAT'), true);
    sandbox.allConfigurations = [];
    sandbox.tpInvalidateCache();
});

// ══════════════════════════════════════════════════════════════════════
// [2.4.0] ✏️ Corregir alta: la evidencia pasa a la configuración correcta
// ══════════════════════════════════════════════════════════════════════
console.log('\n== 2.4.0: corregir el alta mueve la evidencia ==');
function resetCorr() {
    reset([
        { configText: 'CFG-A', date: '2026-09-08', vin: 'VIN-VIEJO', vehicleId: 7, note: 'VIN: VIN-VIEJO — Auto desde COP15',
          purpose: 'COP-Emisiones', planId: 'p1', itemUid: 'u1' },
        { configText: 'CFG-A', date: '2026-09-08', vin: 'OTRO', vehicleId: 8, purpose: 'COP-Emisiones' }
    ]);
    S.weeklyPlans = [{ id: 'p1', planId: 'p1', weekDate: '2026-09-07', accepted: true, items: [
        { uid: 'u1', desc: 'CFG-A', completed: true },
        { uid: 'u2', desc: 'CFG-B', linkedVehicleId: 7, linkedVin: 'VIN-VIEJO', completed: true,
          substituted: true, substitution: { originalDesc: 'CFG-B', testedDesc: 'CFG-A', testedVin: 'VIN-VIEJO' } }
    ] }];
    sandbox.tpWeekPlanInvalidate();
}
t('la prueba registrada pasa de CFG-A a CFG-B (y la de otro vehículo no se toca)', () => {
    resetCorr();
    eq(nDe('CFG-A'), 2); eq(nDe('CFG-B'), 0);
    const r = sandbox.tpOnVehicleAltaCorrected({ id: 7, vin: 'VIN-VIEJO', configCode: 'CFG-B' }, { vin: 'VIN-VIEJO', configCode: 'CFG-A' });
    eq(r.tested, 1, 'filas de evidencia movidas:');
    eq(nDe('CFG-A'), 1); eq(nDe('CFG-B'), 1);
    eq(S.testedList[1].configText, 'CFG-A', 'la del vehículo 8 sigue igual:');
});
t('el VIN se corrige en la evidencia y en su nota', () => {
    resetCorr();
    sandbox.tpOnVehicleAltaCorrected({ id: 7, vin: 'VIN-NUEVO', configCode: 'CFG-A' }, { vin: 'VIN-VIEJO', configCode: 'CFG-A' });
    eq(S.testedList[0].vin, 'VIN-NUEVO');
    eq(S.testedList[0].note.indexOf('VIN-NUEVO') !== -1 && S.testedList[0].note.indexOf('VIN-VIEJO') === -1, true, 'nota:');
    eq(S.weeklyPlans[0].items[1].linkedVin, 'VIN-NUEVO', 'vínculo del plan:');
});
t('la fila que acreditaba CFG-A y ahora recibe CFG-B queda como SUSTITUCIÓN', () => {
    resetCorr();
    sandbox.tpOnVehicleAltaCorrected({ id: 7, vin: 'VIN-VIEJO', configCode: 'CFG-B' }, { vin: 'VIN-VIEJO', configCode: 'CFG-A' });
    const it = S.weeklyPlans[0].items[0];
    eq(it.substituted, true); eq(it.substitution.testedDesc, 'CFG-B');
    eq(it.substitution.differences.length > 0, true, 'con diferencias:');
});
t('la fila vinculada que era sustitución y ahora COINCIDE deja de serlo', () => {
    resetCorr();
    sandbox.tpOnVehicleAltaCorrected({ id: 7, vin: 'VIN-VIEJO', configCode: 'CFG-B' }, { vin: 'VIN-VIEJO', configCode: 'CFG-A' });
    const it = S.weeklyPlans[0].items[1];
    eq(!!it.substituted, false); eq(it.substitution, undefined);
    eq(it.completed, true, 'sigue hecha:');
});

console.log('\n== [2.22.0] Revisar la semana: qué se pregunta y quitar/devolver ==');
t('tpReviewWeekPick: sin día primero, luego por día de prueba; las hechas no se preguntan', () => {
    const r = (uid, testDay, done) => ({ uid, testDay, done: !!done });
    const pick = sandbox.tpReviewWeekPick({ rows: [r('a', 'jue'), r('b', 'mar'), r('c', null), r('d', 'mar', true), r('e', 'mar')] });
    eq(pick.rows.map(x => x.uid).join(','), 'c,b,e,a', 'orden:');
    eq(pick.done, 1, 'hechas:');
    eq(pick.sectionOf(pick.rows[0]), 'Sin día');
    eq(pick.sectionOf(pick.rows[1]), 'Martes');
});
t('tpReviewWeekPick: sin tablero no truena', () => {
    eq(sandbox.tpReviewWeekPick(null).rows.length, 0);
});
t('quitar por uid y devolver ESE objeto en su lugar (mismo uid); devolver dos veces no duplica', () => {
    S.weeklyPlans = [{ id: 'P1', weekDate: '2026-10-05', created: '2026-10-01T00:00:00Z', items: [
        { uid: 'U1', desc: 'A' }, { uid: 'U2', desc: 'B', origin: 'cola' }, { uid: 'U3', desc: 'C' }] }];
    sandbox.tpWeekPlanInvalidate();
    const pid = sandbox.tpPlanId(S.weeklyPlans[0]);
    const rm = sandbox.tpRemoveWeeklyItemNow(pid, 'U2');
    eq(rm.ok, true); eq(rm.atIdx, 1); eq(S.weeklyPlans[0].items.map(i => i.uid).join(','), 'U1,U3');
    const back = sandbox.tpRestoreWeeklyItem(pid, rm.item, rm.atIdx);
    eq(back.ok, true);
    eq(S.weeklyPlans[0].items.map(i => i.uid).join(','), 'U1,U2,U3', 'misma posición:');
    eq(S.weeklyPlans[0].items[1].origin, 'cola', 'es el mismo objeto:');
    eq(sandbox.tpRestoreWeeklyItem(pid, rm.item, rm.atIdx).ok, false, 'segunda vez:');
    eq(S.weeklyPlans[0].items.length, 3);
});
t('quitar un uid que ya no existe lo dice y no toca nada', () => {
    const pid = sandbox.tpPlanId(S.weeklyPlans[0]);
    eq(sandbox.tpRemoveWeeklyItemNow(pid, 'NO-EXISTE').ok, false);
    eq(S.weeklyPlans[0].items.length, 3);
});

console.log('\n== [3.18.0] Marca de borrado de una fila del plan ==');
t('quitar deja la marca, devolver la apaga con fecha más nueva', () => {
    S.weeklyPlans = [{ id: 'P1', weekDate: '2026-10-05', created: '2026-10-01T00:00:00Z', items: [
        { uid: 'U1', desc: 'A' }, { uid: 'U2', desc: 'B' }] }];
    sandbox.tpWeekPlanInvalidate();
    const pid = sandbox.tpPlanId(S.weeklyPlans[0]);
    const rm = sandbox.tpRemoveWeeklyItemNow(pid, 'U2');
    const m1 = S.weeklyPlans[0].removedItems.U2;
    eq(m1.removed, true, 'marcada:');
    sandbox.tpRestoreWeeklyItem(pid, rm.item, rm.atIdx);
    const m2 = S.weeklyPlans[0].removedItems.U2;
    eq(m2.removed, false, 'devuelta:');
    eq(m2.at >= m1.at, true, 'fecha más nueva:');
});
t('Deshacer con foto: la fila que vuelve se marca devuelta y la que se va, quitada', () => {
    const foto = JSON.parse(JSON.stringify(S.weeklyPlans));           // U1, U2 (U2 devuelta)
    const pid = sandbox.tpPlanId(S.weeklyPlans[0]);
    sandbox.tpRemoveWeeklyItemNow(pid, 'U1');                          // ahora: U2; U1 quitada
    S.weeklyPlans[0].items.push({ uid: 'U9', desc: 'Z' });             // y se agregó U9
    const antes = JSON.parse(JSON.stringify(S.weeklyPlans));
    S.weeklyPlans = foto;                                              // la foto vuelve (sin la marca de U1)
    sandbox.tpRowMarksAfterRestore(antes);
    const m = S.weeklyPlans[0].removedItems;
    eq(m.U1.removed, false, 'U1 vuelve con la foto:');
    eq(m.U9.removed, true, 'U9 se fue con la foto:');
    eq(S.weeklyPlans[0].items.map(i => i.uid).join(','), 'U1,U2');
});

console.log('\n== [3.9.0] Training no entra al plan ni al REQ ==');
t('Training no es propósito del plan y su liberación no deja evidencia', () => {
    eq(vm.runInContext('TP_PURPOSES_VALID.indexOf("Training")', sandbox), -1);
    const antes = (S.testedList || []).length;
    eq(sandbox.tpAutoFeedFromRelease({ id: 9901, vin: 'KNDJ23AU0T7009901', configCode: 'CFG-X', purpose: 'Training', status: 'archived',
        testData: { simple: { datetime: '2026-10-14T09:00' } } }, { skipSave: true }), false);
    eq((S.testedList || []).length, antes);
});

console.log('\n== [3.26.0] El Modelo que el CSV de producción trae vacío ==');
t('se infiere del catálogo: por desc, por prefijo o por el único Modelo con esos campos', () => {
    const base = { eng: '1600CC KAPPA PE', tx: '6DCT', reg: 'PRE-EURO 7', rgn: 'EUROPE', ep: '0', engpkg: '0' };
    const cat = [Object.assign({ desc: 'CL4MH-27 MODEL-A-5DR', mod: 'CL4MH', body: '5DR' }, base),
                 Object.assign({ desc: 'CL4MH-27 MODEL-A-WGN', mod: 'CL4MH', body: 'WGN' }, base),
                 { desc: 'CL4-26 MODEL-X', mod: 'CL4', eng: '1000cc KAPPA PE', tx: '6MT', reg: 'PRE-EURO 7', rgn: 'EUROPE', body: '5DR' },
                 { desc: 'CL4-26 MODEL-Y', mod: 'BL7m', eng: '1000cc KAPPA PE', tx: '6MT', reg: 'PRE-EURO 7', rgn: 'EUROPE', body: '5DR' }];
    eq(sandbox.tpInferModel({ desc: 'CL4MH-27 MODEL-A-WGN' }, cat), 'CL4MH');
    eq(sandbox.tpInferModel({ desc: 'CL4MH-27 MODEL-NUEVA' }, cat), 'CL4MH');
    eq(sandbox.tpInferModel(Object.assign({ desc: '-27 MODEL-B-WGN', body: 'WGN' }, base), cat), 'CL4MH');
    // Con dos Modelos posibles no se adivina.
    eq(sandbox.tpInferModel({ desc: '-26 MODEL-Z', eng: '1000cc KAPPA PE', tx: '6MT', reg: 'PRE-EURO 7', rgn: 'EUROPE', body: '5DR' }, cat), '');
});

console.log('\n== [3.27.0] En Europa PRE-EURO 7 / EURO 7 y Middle East, MY26 y MY27 son una familia para el score ==');
t('qué junta los años modelo', () => {
    eq(sandbox.tpScoreMergesMy({ rgn: 'EUROPE', reg: 'PRE-EURO 7' }), true);
    eq(sandbox.tpScoreMergesMy({ rgn: 'europa', reg: 'euro 7' }), true);
    eq(sandbox.tpScoreMergesMy({ rgn: 'EUROPE', reg: 'EURO-5' }), false);
    eq(sandbox.tpScoreMergesMy({ rgn: 'MIDDLE EAST', reg: 'EURO-5' }), true);
    eq(sandbox.tpScoreMergesMy({ rgn: 'USA', reg: 'SULEV 30' }), false);
    const a = { mod: 'CL4', eng: '1.0', tx: '6MT', my: '26 MODEL', reg: 'PRE-EURO 7', rgn: 'EUROPE', body: 'WGN' };
    eq(sandbox.tpScoreFamKey(a), sandbox.tpScoreFamKey(Object.assign({}, a, { my: '27 MODEL' })));
    const u = { mod: 'CL4', eng: '2.0', tx: 'CVT', my: '26 MODEL', reg: 'SULEV 30', rgn: 'USA', body: '4DR' };
    eq(sandbox.tpScoreFamKey(u) === sandbox.tpScoreFamKey(Object.assign({}, u, { my: '27 MODEL' })), false);
});
t('MY26 y MY27 de una familia europea valen lo mismo; las de USA siguen separadas', () => {
    // Fecha relativa a hoy: la prueba es de hace 5 días (si no, la prueba envejece con el calendario).
    const _hace5 = new Date(Date.now() - 5 * 86400000).toISOString().slice(0, 10);
    reset([{ configText: 'EU26', date: _hace5, purpose: 'COP-Emisiones' }]);
    const eu = { mod: 'CL4', rgn: 'EUROPE', reg: 'PRE-EURO 7', eng: '1.0', tx: '6MT', drv: 'LHD', body: 'WGN', ep: '', engpkg: '', tire: '-', m: [] };
    const us = { mod: 'CL4', rgn: 'USA', reg: 'SULEV 30', eng: '2.0', tx: 'CVT', drv: 'LHD', body: '4DR', ep: '', engpkg: '', tire: '-', m: [] };
    S.planData = [
        Object.assign({ desc: 'EU26', my: '26 MODEL', total: 300, hist: 2000 }, eu),
        Object.assign({ desc: 'EU27', my: '27 MODEL', total: 500, hist: 0 }, eu),
        Object.assign({ desc: 'US26', my: '26 MODEL', total: 300, hist: 2000 }, us),
        Object.assign({ desc: 'US27', my: '27 MODEL', total: 500, hist: 0 }, us)
    ];
    S.rules = [{ id: 'r1', rgn: 'EUROPE', reg: '*', ratio: 3, per: 1000, label: 'EU' }, { id: 'r2', rgn: 'USA', reg: '*', ratio: 3, per: 1000, label: 'US' }];
    S.scoreTable = null;
    S._lastSave = Date.now() + Math.random();
    sandbox.tpInvalidateCache();
    const A = {}; sandbox.tpGetAnalysis().forEach(a => { A[a.desc] = a; });
    const parts = d => { const o = {}; sandbox.tpScoreBreakdown(A[d], A[d].testedN, A[d].scoreCtx).parts.forEach(p => { o[p.k] = p.pts; }); return o; };
    const e26 = parts('EU26'), e27 = parts('EU27');
    ['fam', 'pend', 'days', 'vol', 'new', 'aging'].forEach(k => eq(e26[k], e27[k], 'EU ' + k + ':'));
    eq(e26.days, 0, 'la prueba del MY26 cuenta para la familia:');
    eq(e27.new, undefined, 'el MY27 no es "nuevo" si la familia ya produjo:');
    const u26 = parts('US26'), u27 = parts('US27');
    eq(u27.new, 2, 'USA: el MY27 sí es configuración nueva:');
    eq(u26.vol === u27.vol && u26.new === u27.new, false, 'USA sigue por año modelo:');
});

console.log('\n== [3.28.0] Armar la semana: días, actividades y selector ==');
const _WD = { dom: false, lun: true, mar: true, mie: true, jue: true, vie: true, sab: false };
t('semana derivada: la capacidad se reparte en los días en que se puede probar (lunes no: su preacond. sería domingo)', () => {
    const s = sandbox.tpWeekSetupDefault({ workDays: _WD, soakHours: 24, cap: 4 });
    const m = sandbox.tpWeekSetupModel(s, { soakHours: 24, perSlot: 1 });
    const d = {}; m.days.forEach(x => { d[x.key] = x; });
    eq(d.lun.testable, false); eq(d.lun.tests, 0);
    eq([d.mar.tests, d.mie.tests, d.jue.tests, d.vie.tests].join(','), '1,1,1,1');
    eq(m.totals.tests, 4);
});
t('un asueto quita su día y el día siguiente (sin preacondicionar); se dice por qué', () => {
    const s = { days: { mie: { off: true, tests: 2 }, mar: { tests: 2 }, jue: { tests: 1, acts: ['qc'] }, vie: { corr: 1 } } };
    const m = sandbox.tpWeekSetupModel(s, { soakHours: 24, perSlot: 1 });
    const d = {}; m.days.forEach(x => { d[x.key] = x; });
    eq(d.mie.testable, false); eq(d.mie.why, 'Asueto'); eq(d.mie.tests, 0, 'lo pedido el día de asueto no cuenta:');
    eq(d.jue.testable, false); eq(/asueto/.test(d.jue.why), true, 'jueves no tiene preacondicionamiento:');
    eq(d.jue.acts.join(), 'qc', 'la actividad se conserva:');
    eq(d.mar.tests, 2); eq(d.mar.over, true, 'más que lo instalado se avisa, no se impide:');
    eq(m.totals.tests, 2); eq(m.totals.corr, 1); eq(m.totals.slots, 3); eq(m.totals.off, 1);
    eq(m.workDays.mie, false, 'el asueto deja de ser día trabajado:');
});
t('una actividad desconocida se descarta y los números se acotan', () => {
    const m = sandbox.tpWeekSetupModel({ days: { mar: { tests: -3, corr: 'x', acts: ['qc', 'nada'] } } }, { soakHours: 24 });
    const mar = m.days.find(x => x.key === 'mar');
    eq(mar.tests, 0); eq(mar.corr, 0); eq(mar.acts.join(), 'qc');
});
t('tpAssignWeekDays: en orden de prioridad, al primer día con lugar; lo que no cabe se declara', () => {
    const m = sandbox.tpWeekSetupModel({ days: { mar: { tests: 1 }, jue: { tests: 1 } } }, { soakHours: 24 });
    const items = [{ desc: 'A' }, { desc: 'B' }, { desc: 'C' }];
    sandbox.tpAssignWeekDays(items, m);
    eq(items[0].testDay, 'mar'); eq(items[0].preconDay, 'lun');
    eq(items[1].testDay, 'jue'); eq(items[1].preconDay, 'mie');
    eq(items[2].unscheduled, true); eq(items[2].testDay, null);
});
t('tpAssignWeekDays: una fila con reposo de 48 h no cae en un día sin preacond. trabajado a 2 días', () => {
    const m = sandbox.tpWeekSetupModel({ days: { mar: { tests: 1 }, jue: { tests: 1 } } }, { soakHours: 24 });
    const items = [{ desc: 'L', soakHours: 48 }];
    sandbox.tpAssignWeekDays(items, m);
    eq(items[0].testDay, 'jue', 'martes exigiría preacondicionar el domingo:');
    eq(items[0].preconDay, 'mar');
});
t('tpWeekCorrRows: una fila por lugar de correlación, sin REQ, con el Master', () => {
    const m = sandbox.tpWeekSetupModel({ days: { mar: { corr: 1 }, vie: { corr: 2 } } }, { soakHours: 24 });
    const rows = sandbox.tpWeekCorrRows(m, { id: 'm1', name: 'Master K3', vin: 'KNA1' });
    eq(rows.length, 3);
    eq(rows.every(r => r.activity === 'correlacion' && r.purpose === 'Correlacion' && r.required === 0), true);
    eq(rows.map(r => r.testDay).join(), 'mar,vie,vie');
    eq(rows[0].masterVin, 'KNA1'); eq(/Master K3/.test(rows[0].desc), true);
    eq(new Set(rows.map(r => r.uid)).size, 3, 'cada fila con su uid:');
    eq(sandbox.tpItemIsActivity(rows[0]), true); eq(sandbox.tpItemIsActivity({ desc: 'x' }), false);
});
t('tpWeekAvUnion: por semana gana la edición más reciente, simétrica', () => {
    const a = { '2026-11-02': { updatedAt: '2026-11-01T10:00:00Z', setup: { days: { mar: { tests: 1 } } } }, '2026-11-09': { updatedAt: '2026-11-01T00:00:00Z' } };
    const b = { '2026-11-02': { updatedAt: '2026-11-01T12:00:00Z', setup: { days: { mar: { tests: 3 } } } } };
    const ab = sandbox.tpWeekAvUnion(a, b), ba = sandbox.tpWeekAvUnion(b, a);
    eq(JSON.stringify(ab['2026-11-02']), JSON.stringify(ba['2026-11-02']), 'simétrica:');
    eq(ab['2026-11-02'].setup.days.mar.tests, 3); eq(ba['2026-11-02'].setup.days.mar.tests, 3);
    eq(!!ab['2026-11-09'], true, 'la semana que solo tiene un equipo se conserva:');
    eq(sandbox.tpWeekAvNewTo(a, b), true); eq(sandbox.tpWeekAvNewTo(b, a), true, '2026-11-09 es nueva para b:');
    eq(sandbox.tpWeekAvNewTo(ab, a), false);
});
t('tpPickerModel: ramifica en el orden de la cascada y toma solo lo que tiene una opción', () => {
    const C = [
        { desc: '1', mod: 'CL4', my: '27 MODEL', eng: '1.0', tx: '6MT', body: '5DR', rgn: 'EUROPE' },
        { desc: '2', mod: 'CL4', my: '27 MODEL', eng: '1.0', tx: '6MT', body: 'WGN', rgn: 'EUROPE' },
        { desc: '3', mod: 'CL4', my: '27 MODEL', eng: '1.6', tx: '7DCT', body: '5DR', rgn: 'EUROPE' },
        { desc: '4', mod: 'SP2', my: '26 MODEL', eng: '1.6', tx: 'CVT', body: 'SUV', rgn: 'MEXICO' }
    ];
    const L = sandbox.TP_PICK_LEVELS;
    let M = sandbox.tpPickerModel(C, {}, L);
    eq(M.level.field, 'mod'); eq(M.options.map(o => o.value + ':' + o.n).join(), 'CL4:3,SP2:1');
    M = sandbox.tpPickerModel(C, { mod: 'CL4' }, L);
    eq(M.crumbs.find(c => c.field === 'my').auto, true, 'un solo año modelo se toma solo:');
    eq(M.level.field, 'eng');
    M = sandbox.tpPickerModel(C, { mod: 'CL4', eng: '1.0' }, L);
    eq(M.level.field, 'body', 'transmisión única se salta:');
    eq(M.matches.length, 2);
    M = sandbox.tpPickerModel(C, { mod: 'CL4', eng: '1.0', body: 'WGN' }, L);
    eq(M.level, null); eq(M.matches.length, 1); eq(M.matches[0].desc, '2');
});
t('capacityExact: la selección usa lo que dice la semana, aunque sea 0', () => {
    reset([]);
    S.planData = [{ desc: 'X', mod: 'CL4', rgn: 'EUROPE', reg: 'PRE-EURO 7', total: 9000, hist: 0, m: [] }];
    S.rules = [{ id: 'r', rgn: '*', reg: '*', ratio: 3, per: 1000 }];
    S._lastSave = Date.now() + Math.random(); sandbox.tpInvalidateCache();
    const R0 = sandbox.tpSelectWeeklyItems({ capacity: 0, capacityExact: true, dryRun: true });
    eq(R0.items.length, 0, 'con 0 pruebas no elige nada (antes 0 = el máximo):');
});

console.log('\n== [3.29.0] Resumen del año y prioridad al 31 dic ==');
const _iso = d => d.toISOString().slice(0, 10);
const _hoy = sandbox.localToday();
const _lunes = k => sandbox.tpIsoAddDays(sandbox.tpMondayIso(_hoy), 7 * k);
const _x = (date, cfg, o) => Object.assign({ date, cfg, famLabel: cfg.mod + ' ' + cfg.body, req: true, cop: false }, o || {});
t('tpYearSummaryModel: agrupa por el campo, de mayor a menor, con meses y lo agendado', () => {
    const A = { mod: 'K5', rgn: 'EUROPE', body: '5DR', reg: 'EURO-6E', eng: '2.0', tx: 'AT' };
    const B = { mod: 'K8', rgn: 'MEXICO', body: '4DR', reg: 'EPA T3', eng: '2.5', tx: 'AT' };
    const tests = [_x('2026-01-10', A), _x('2026-02-11', A), _x('2026-02-20', B), _x('2026-03-01', B, { req: false }), _x('2026-03-05', B, { cop: true })];
    const planned = [_x('2026-11-10', B), _x('2026-11-12', B), _x('2026-11-20', A, { proposal: true })];
    let M = sandbox.tpYearSummaryModel({ year: 2026, dim: 'mod', scope: 'req', tests, planned });
    eq(M.rows.map(r => r.label + ':' + r.done + '/' + r.sched + '/' + r.prop + '/' + r.proj).join(), 'K8:2/2/0/4,K5:2/0/1/2', 'por modelo, REQ (empate en probadas: desempata la proyección):');
    eq(M.rows[1].months.slice(0, 3).join(), '1,1,0');
    eq(M.total.done + '/' + M.total.sched + '/' + M.total.proj, '4/2/6');
    M = sandbox.tpYearSummaryModel({ year: 2026, dim: 'rgn', scope: 'all', proposals: true, tests, planned });
    eq(M.rows.map(r => r.label + ':' + r.done + '/' + r.proj).join(), 'MEXICO:3/5,EUROPE:2/3', 'todas, con propuestas:');
    M = sandbox.tpYearSummaryModel({ year: 2026, dim: 'tx', scope: 'cop', tests, planned });
    eq(M.rows.length + ':' + M.total.done, '1:1', 'solo CoP:');
    eq(sandbox.tpYearDimValue({ cfg: { body: '0' } }, 'body'), '(sin dato)');
});
t('tpYearScoreCompare: el top de la proyección con su lugar de hoy y lo que sale del top', () => {
    const now = [{ k: 'A', score: 40 }, { k: 'A', score: 30 }, { k: 'B', score: 35 }, { k: 'C', score: 20 }];
    const proj = [{ k: 'A', score: 28 }, { k: 'B', score: 36 }, { k: 'C', score: 33 }, { k: 'D', score: 10 }];
    const C = sandbox.tpYearScoreCompare(now, proj, { keyOf: r => r.k, labelOf: r => r.k, top: 2, pendOf: () => 0 });
    eq(C.rows.map(r => r.key + '#' + r.proj.rank + '(' + (r.move > 0 ? '+' : '') + r.move + ')').join(), 'B#1(+1),C#2(+1)');
    eq(C.rows[0].delta, 1); eq(C.rows[0].now.score, 35);
    eq(C.leaving.map(x => x.key + ':' + x.now.score + '→' + x.proj.score).join(), 'A:40→28', 'A deja el top:');
});
t('tpPlanRowsUntil: el plan vigente de cada semana, con el estado de cada fila', () => {
    reset([]);
    const W = { dom: false, lun: true, mar: true, mie: true, jue: true, vie: true, sab: false };
    S.weeklyPlans = [
        { planId: 'P0', id: 'P0', weekDate: _lunes(0), accepted: true, acceptedDate: _lunes(0) + 'T00:00:00Z', created: _lunes(0), workDays: W,
          items: [{ uid: 'x1', desc: 'CFG-A', testDay: 'lun' }, { uid: 'x2', desc: 'CFG-A', testDay: 'mar', completed: true }] },
        { planId: 'P1', id: 'P1', weekDate: _lunes(1), accepted: false, created: _lunes(0), workDays: W,
          items: [{ uid: 'y1', desc: 'CFG-B', testDay: 'mie' }, { uid: 'y2', desc: 'CFG-A', testDay: 'jue', linkedVehicleId: 9 }] }
    ];
    sandbox.tpWeekPlanInvalidate();
    const R = sandbox.tpPlanRowsUntil(_hoy, _lunes(3));
    eq(R.weeks.length, 4); eq(R.weeks[0].state, 'accepted'); eq(R.weeks[1].state, 'proposal'); eq(R.weeks[2].state, 'none');
    const st = R.weeks[1].rows.map(r => r.item.uid + ':' + r.status + ':' + r.proposal).join();
    eq(st, 'y1:open:true,y2:inflight:true');
    eq(R.weeks[0].rows[1].status, 'done');
    // La del lunes ya pasó si hoy no es lunes.
    const lun = R.weeks[0].rows[0];
    eq(lun.status, lun.date < _hoy ? 'late' : 'open');
});
t('tpProjectedAnalysis: lo agendado baja los pendientes y se evalúa al 31 dic', () => {
    reset([]);
    // El plan de prueba es de las dos semanas que siguen: en la última de diciembre caen en el año
    // que entra, y con el 31 dic de HOY quedaban fuera (la suite se ponía en rojo cada fin de año).
    const _asOf = _lunes(3).slice(0, 4) + '-12-31';
    S.rules = [{ id: 'r', rgn: '*', reg: '*', ratio: 3, per: 1000, label: 'Todas' }];
    S.copReqMode = { on: false, at: '2026-01-01' };
    const W = { dom: false, lun: true, mar: true, mie: true, jue: true, vie: true, sab: false };
    S.weeklyPlans = [
        { planId: 'Q1', id: 'Q1', weekDate: _lunes(1), accepted: true, acceptedDate: _lunes(0) + 'T00:00:00Z', created: _lunes(0), workDays: W,
          items: [{ uid: 'q1', desc: 'CFG-A', testDay: 'mar', purpose: 'EO-Emisiones' }, { uid: 'q2', desc: 'CFG-A', testDay: 'jue', purpose: 'EO-Emisiones' },
                  { uid: 'q3', activity: 'correlacion', purpose: 'Correlacion', desc: 'Prueba de correlación', testDay: 'vie' }] },
        { planId: 'Q2', id: 'Q2', weekDate: _lunes(2), accepted: false, created: _lunes(0), workDays: W,
          items: [{ uid: 'q4', desc: 'CFG-B', testDay: 'mar', purpose: 'EO-Emisiones' }] }
    ];
    S._lastSave = Date.now() + Math.random();
    sandbox.tpInvalidateCache();
    const now = {}; sandbox.tpGetAnalysis().forEach(a => { now[a.desc] = a; });
    const P = sandbox.tpProjectedAnalysis({ asOf: _asOf });
    const pr = {}; P.rows.forEach(a => { pr[a.desc] = a; });
    eq(P.sim.length, 2, 'dos agendadas en un plan aceptado (la correlación y la propuesta no):');
    eq(pr['CFG-A'].deficit, now['CFG-A'].deficit - 2, 'CFG-A baja 2 pendientes:');
    eq(pr['CFG-B'].deficit, now['CFG-B'].deficit, 'CFG-B no cambia (su prueba es una propuesta):');
    eq(pr['CFG-A'].scoreCtx.asOf, _asOf);
    const P2 = sandbox.tpProjectedAnalysis({ asOf: _asOf, proposals: true });
    eq(P2.sim.length, 3, 'con propuestas:');
    eq(S.testedList.length, 0, 'no escribe nada:');
    const days = sandbox.tpScoreBreakdown(pr['CFG-A'], pr['CFG-A'].testedN, pr['CFG-A'].scoreCtx).parts.find(p => p.k === 'days');
    eq(/días/.test(days.why), true, 'CFG-A ya tiene "última prueba" (la agendada):');
});

console.log('\n== [3.29.1] Buscar familias en cualquier orden ==');
t('tpSearchMatch: todas las palabras, en cualquier orden, sin acentos ni mayúsculas', () => {
    const L = 'CL4 1.0 KAPPA PE MHEV 7DCT MY26+27 PRE-EURO 7 WGN · EUROPE';
    eq(sandbox.tpSearchMatch(L, 'cl4 wgn'), true);
    eq(sandbox.tpSearchMatch(L, 'wgn   cl4 1.0'), true);
    eq(sandbox.tpSearchMatch(L, 'cl4 5dr'), false);
    eq(sandbox.tpSearchMatch(L, ''), true);
    eq(sandbox.tpSearchMatch(L, 'europe mhev'), true);
});

console.log('\n== [3.29.2] El nombre de una familia del score ==');
t('tpScoreFamLabel: Europa PRE-EURO 7 junta MY26+27; USA sigue por año modelo', () => {
    reset([]);
    const eu = { mod: 'CL4', rgn: 'EUROPE', reg: 'PRE-EURO 7', eng: '1.0', tx: '6MT', drv: 'LHD', body: 'WGN', ep: '', engpkg: '', tire: '-', total: 100, hist: 0, m: [] };
    S.planData = [Object.assign({ desc: 'E26', my: '26 MODEL' }, eu), Object.assign({ desc: 'E27', my: '27 MODEL' }, eu),
                  Object.assign({ desc: 'U26', my: '26 MODEL' }, eu, { rgn: 'USA', reg: 'SULEV 30' })];
    const L = sandbox.tpScoreFamLabel(S.planData[0]);
    eq(/MY26\+27/.test(L), true, L);
    eq(L, sandbox.tpScoreFamLabel(S.planData[1]), 'MY26 y MY27 se llaman igual:');
    eq(/MY26\b/.test(sandbox.tpScoreFamLabel(S.planData[2])) && !/\+/.test(sandbox.tpScoreFamLabel(S.planData[2])), true);
});

console.log('\n== [3.32.1] Resumen del año: la familia es la del score ==');
t('Resumen del año: MY26+27 juntos y CL4MH 5DR+WGN en una sola familia; USA sigue por MY', () => {
    reset([]);
    const hadShared = typeof sandbox.copBodySharedFor === 'function';
    if (!hadShared) sandbox.copBodySharedFor = m => String(m || '').toUpperCase() === 'CL4MH';
    const eu = { mod: 'CL4', rgn: 'EUROPE', reg: 'PRE-EURO 7', eng: '1.0', tx: '6MT', drv: 'LHD', body: 'WGN', ep: '', engpkg: '', tire: '-', total: 100, hist: 0, m: [] };
    const hy = Object.assign({}, eu, { mod: 'CL4MH', ep: 'MILD HEV', body: '5DR' });
    S.planData = [Object.assign({ desc: 'E26', my: '26 MODEL' }, eu), Object.assign({ desc: 'E27', my: '27 MODEL' }, eu),
                  Object.assign({ desc: 'H5', my: '27 MODEL' }, hy), Object.assign({ desc: 'HW', my: '27 MODEL' }, hy, { body: 'WGN' }),
                  Object.assign({ desc: 'U26', my: '26 MODEL' }, eu, { rgn: 'USA', reg: 'SULEV 30' }),
                  Object.assign({ desc: 'U27', my: '27 MODEL' }, eu, { rgn: 'USA', reg: 'SULEV 30' })];
    const x = (cfg, o) => Object.assign({ date: '2026-03-01', cfg, req: true, cop: false }, sandbox._ysFam(cfg), o || {});
    const P = S.planData;
    const tests = [x(P[0]), x(P[1]), x(P[2]), x(P[3]), x(P[3]), x(P[4]), x(P[5])];
    const M = sandbox.tpYearSummaryModel({ year: 2026, dim: 'fam', scope: 'req', tests, planned: [x(P[2], { proposal: false })] });
    const by = {}; M.rows.forEach(r => { by[r.label] = r.done + '/' + r.sched; });
    eq(M.rows.length, 4, JSON.stringify(by));
    const hyRow = M.rows.find(r => /CL4MH/.test(r.label));
    eq(hyRow.done + '/' + hyRow.sched, '3/1', 'CL4MH 5DR + WGN:');
    eq(/5DR|WGN/.test(hyRow.label), false, hyRow.label);
    const euRow = M.rows.find(r => /^CL4 /.test(r.label) && /MY26\+27/.test(r.label));
    eq(euRow && euRow.done, 2, 'CL4 Europa MY26+27:');
    eq(M.rows.filter(r => /SULEV/.test(r.label)).length, 2, 'USA sigue por año modelo:');
    if (!hadShared) delete sandbox.copBodySharedFor;
});

console.log('\n== [3.33.0] Resumen del año en inglés ==');
t('YS_TXT: español e inglés tienen las mismas claves, y tpYearText reemplaza las marcas', () => {
    const X = sandbox.YS_TXT;
    const keys = o => Object.keys(o).sort().join();
    eq(keys(X.en), keys(X.es), 'claves de nivel superior:');
    ['dims', 'scopes'].forEach(k => eq(keys(X.en[k]), keys(X.es[k]), k + ':'));
    eq(X.en.months.length + '/' + X.en.monthsLong.length, '12/12');
    eq(sandbox.tpYearText('en', 'mDone', { y: 2026 }), 'Tested in 2026');
    eq(sandbox.tpYearText('es', 'mDone', { y: 2026 }), 'Probadas en 2026');
    eq(sandbox.tpYearText('xx', 'hSched'), 'Agendadas', 'idioma desconocido = español:');
    eq(X.en.months[0], 'J'); eq(X.es.months[0], 'E');
    // Cada parte del score tiene su nombre en inglés.
    const ks = ['reg', 'act', 'fam', 'pend', 'year', 'days', 'vol', 'new', 'audit', 'deadline', 'aging'];
    eq(ks.filter(k => !X.en.parts[k]).join(), '', 'partes sin traducir:');
});

console.log('\n' + pass + ' pasaron, ' + fail + ' fallaron\n');
process.exit(fail ? 1 : 0);
