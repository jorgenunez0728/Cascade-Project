// ╔══════════════════════════════════════════════════════════════════════╗
// ║  3.40.0 — Hoy y mañana + Llegó una unidad (js/diaria.js)              ║
// ╚══════════════════════════════════════════════════════════════════════╝
// Código REAL: testplan + cop_validator + copreport (tools/digest-env), el reposo de sitio.js,
// el escritor del alta de cop15.js y la ficha del ICMS de homolog.js.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { loadDigestEnv, fnSrc } = require('../tools/digest-env');
const src = f => fs.readFileSync(path.join(__dirname, '..', 'js', f), 'utf8');
const P = loadDigestEnv();
const audit = [];
Object.assign(P, {
    uiLabel: (k, c) => c, _fichaArg: s => String(s), fichaLinkHTML: (k, r, l) => l, auditLog: (m, a, e, d) => audit.push([a, d]),
    localStorage: { getItem: () => null, setItem() {} }, compactTimelineEntries() {}, v7TrackPurposeUsage() {}, v7TrackConfigUsage() {},
    _cascadeGate: () => true, nextVehicleId: (() => { let n = 100; return () => 'n' + (++n); })(), FB_DEVICE_ID: 'dev'
});
vm.runInContext([fnSrc('_siteLocalMs', src('sitio.js')), fnSrc('siteSoakStatus', src('sitio.js')), fnSrc('isEmissionsPurpose', src('app.js'))].join('\n'), P);
const cop = src('cop15.js');
vm.runInContext(/var ALTA_CORR_VIN_RE = .*/.exec(cop)[0] + '\n' + ['altaConfigMissing', 'altaPlanLink', 'cascadeRegisterVehicle', 'altaConfigFromCatalog', 'vinCheckDigit'].map(n => fnSrc(n, cop)).join('\n'), P);
const ho = src('homolog.js');
vm.runInContext(/var HOMO_FICHA_FIELDS = \[[\s\S]*?\n\];/.exec(ho)[0] + '\n' + /var HOMO_LOCKED_STATUS = .*/.exec(ho)[0] + '\n' +
    ['homoIsEurope', 'homoPreviousFichaForVin', 'homoFichaFromPrevious', 'homoNeedsIcms'].map(n => fnSrc(n, ho)).join('\n'), P);
vm.runInContext(src('diaria.js'), P, { filename: 'diaria.js' });

let pasaron = 0, fallaron = 0;
function ok(n, c, d) { if (c) { pasaron++; console.log('  ok  ' + n); } else { fallaron++; console.log('  FALLA  ' + n + (d !== undefined ? ' — ' + d : '')); } }
const J = JSON.stringify, ms = s => new Date(s).getTime();
P.localToday = () => '2026-10-20';           // martes
P.localDateStr = d => new Date(d).toISOString().slice(0, 10);

// ── Hoy y mañana ─────────────────────────────────────────────────────────
console.log('\n== diaModel: lo preparado hoy es lo de mañana ==');
let n = 0;
const V = (o) => Object.assign({ id: 'v' + (++n), vin: 'KNA' + String(n).padStart(14, '0'), purpose: 'COP-Emisiones', status: 'in-progress', registeredAt: '2026-10-1' + (n % 10) + 'T08:00', testData: {} }, o);
const pre = (dt, o) => V(Object.assign({ testData: { preconditioning: { datetime: dt } } }, o));
const model = (vehs, o) => P.diaModel(Object.assign({ vehicles: vehs, today: '2026-10-20', nowMs: ms('2026-10-20T09:40'), maxH: 36, soakFor: () => 24, needFor: v => v.need }, o));
const ids = l => l.map(x => x.v.id).join();
{
    const a = pre('2026-10-19T09:30'), b = pre('2026-10-19T14:20'), c = pre('2026-10-20T09:10'), d = V({ status: 'registered' });
    const m = model([b, a, c, d]);
    ok('lo de ayer se prueba hoy: primero lo que ya cumplió', ids(m.today) === a.id + ',' + b.id && m.today.map(x => x.state).join() === 'listo,reposando', J(m.today.map(x => x.state)));
    ok('y dice a qué hora cumple', new Date(m.today[1].endsAt).getHours() === 14 && new Date(m.today[1].endsAt).getMinutes() === 20);
    ok('lo preparado hoy es de mañana, sin capturar nada', ids(m.next) === c.id && m.next[0].testDay === '2026-10-21' && m.nextIsTomorrow);
    ok('sin preacondicionamiento: esperando', ids(m.waiting) === d.id && m.waiting[0].state === 'esperando');
}
{
    const t = V({ status: 'testing', testData: { preconditioning: { datetime: '2026-10-19T09:30' }, testDatetime: '2026-10-20T09:35' } });
    const hecha = V({ status: 'ready-release', testData: { testDatetime: '2026-10-20T08:00', preconditioning: { datetime: '2026-10-19T07:00' } } });
    const arch = V({ status: 'archived', testData: { testDatetime: '2026-10-20T07:00' } }), ayer = V({ status: 'ready-release', testData: { testDatetime: '2026-10-19T08:00' } });
    const obd = V({ status: 'registered', purpose: 'COP-OBD2' }), hist = V({ status: 'historico', testData: { testDatetime: '2026-03-01T10:00' } });
    const m = model([hecha, t, arch, ayer, obd, hist]);
    ok('mientras se prueba sigue en hoy aunque ya tenga su hora', ids(m.today) === t.id && m.today[0].state === 'probando');
    ok('las probadas hoy se cuentan aparte', m.done.map(v => v.id).join() === hecha.id + ',' + arch.id, J(m.done.map(v => v.id)));
    ok('OBD-II no lleva preacondicionamiento: va aparte', ids(m.other) === obd.id && !m.waiting.length);
    ok('lo ya probado otro día y lo histórico no salen', !P.diaShownIds(m)[ayer.id] && !P.diaShownIds(m)[hist.id] && P.diaShownIds(m)[t.id]);
}
{
    const vie = { today: '2026-10-23', nowMs: ms('2026-10-23T10:00') };
    const f = pre('2026-10-23T09:00'), m = model([f], vie);
    ok('viernes: lo siguiente es el lunes', m.nextDay === '2026-10-26' && !m.nextIsTomorrow && !m.canPrep && m.next[0].testDay === '2026-10-26', J([m.nextDay, m.next[0].testDay]));
    const asueto = model([pre('2026-10-20T09:00')], { isWork: i => i !== '2026-10-21' && P._diaWeekday(i) });
    ok('un asueto en medio la recorre', asueto.next[0].testDay === '2026-10-22' && asueto.nextDay === '2026-10-22' && !asueto.canPrep);
    ok('48 h de reposo: dos días', model([pre('2026-10-20T09:00')], { soakFor: () => 48 }).next[0].testDay === '2026-10-22');
    const tarde = model([pre('2026-10-18T23:00')]);
    ok('la que ya se podía probar se queda en hoy y lo dice', tarde.today[0].late && tarde.today[0].testDay === '2026-10-19', J(tarde.today));
    // [3.41.0] El laboratorio acepta de 12 a 36 h de reposo.
    const venc = model([pre('2026-10-16T09:00')]);
    ok('pasó de 36 h: ya no va en "hoy", regresa a esperando con sus horas', !venc.today.length && venc.waiting.length === 1 && venc.waiting[0].expired && venc.waiting[0].soakedH === 96, J(venc.waiting));
    const doce = model([pre('2026-10-19T20:00')], { soakFor: () => 12 });
    ok('con 12 h de mínimo, la de anoche ya está lista en la mañana', doce.today[0].state === 'listo' && doce.today[0].limitAt === ms('2026-10-21T08:00'), J(doce.today[0]));
}
{
    const x = V({ status: 'registered', need: { level: 'cumplida' } }), y = V({ status: 'registered', need: { level: 'falta', score: 10 } }), z = V({ status: 'registered', need: { level: 'falta', score: 40 } });
    const m = model([x, y, z]);
    ok('esperando: primero la que más falta', ids(m.waiting) === [z, y, x].map(v => v.id).join() && m.waiting[0].best && !m.waiting[1].best);
    ok('con una sola no hay "conviene esta"', !model([z]).waiting[0].best);
    ok('ni cuando a ninguna le falta', !model([x, V({ status: 'registered', need: { level: 'cumplida' } })]).waiting[0].best);
}

console.log('\n== La tarjeta ==');
{
    const card = (vehs, o, mo) => P.diaCardHTML(model(vehs, mo), Object.assign({ hour: 10 }, o));
    const a = pre('2026-10-19T09:30', { config: {} });
    ok('un botón por unidad: Probar', (card([a]).match(/class="dia-go/g) || []).length === 1 && /is-main[^>]*>Probar/.test(card([a])) && /Reposo cumplido a las 9:30/.test(card([a])), card([a]).slice(0, 400));
    ok('sin nada para mañana lo dice; pasado mediodía, en ámbar', /Todavía nada\./.test(card([])) && !/is-late/.test(card([])) && /is-late/.test(card([], { hour: 13 })));
    const vie = { today: '2026-10-23', nowMs: ms('2026-10-23T13:00') }, lun = { today: '2026-10-26', nowMs: ms('2026-10-26T13:00') };
    const v1 = card([V({ status: 'registered', need: { level: 'falta', text: 'x', score: 1 } })], { hour: 13 }, vie);
    ok('viernes: no regaña, no ofrece preparar y dice que el lunes se prepara', !/dia-empty/.test(v1) && !/Preparar</.test(v1) && /El lunes 26 se prepara/.test(v1) && /Hoy ya no se prepara/.test(v1) && !/se prueba<\/h3><p class="dia-none">Ese/.test(v1), v1);
    ok('sábado: igual, sin el "hoy ya no"', /Hoy no se trabaja/.test(card([], {}, { today: '2026-10-24' })) && !/ya no se prepara/.test(card([], {}, { today: '2026-10-24' })));
    ok('lunes: hoy se prepara, y sí avisa si no hay nada para el martes', /hoy se prepara, no se prueba/.test(card([], { hour: 13 }, lun)) && /is-late/.test(card([], { hour: 13 }, lun)));
    ok('víspera de asueto: como el viernes', !/dia-empty/.test(card([], { hour: 13 }, { isWork: i => i !== '2026-10-21' && P._diaWeekday(i) })) && /El jueves 22 se prepara/.test(card([], {}, { isWork: i => i !== '2026-10-21' && P._diaWeekday(i) })));
    const queda = card([pre('2026-10-22T13:00')], {}, lun);
    ok('la que se quedó del jueves: reposo vencido, sin "Reposo cumplido" ni "Probar"', /El reposo se venció: lleva 96 h\. Hay que prepararla de nuevo/.test(queda) && !/Reposo cumplido|>Probar/.test(queda), queda);
    ok('una preparada en viernes: el máximo se cumple antes del lunes', /Preparada el viernes 23, antes de un día sin trabajo: el reposo máximo se cumple el sábado 24 y habrá que prepararla de nuevo/.test(card([pre('2026-10-23T09:00')], {}, vie)), card([pre('2026-10-23T09:00')], {}, vie));
    ok('a pocas horas del máximo dice hasta qué hora; si no, no estorba', /Reposo cumplido a las 6:00.*Se puede probar hasta las 6:00/.test(card([pre('2026-10-19T06:00', { config: {} })], {}, { nowMs: ms('2026-10-20T13:00') })) && !/Se puede probar hasta/.test(card([a])));
    ok('martes normal: sigue en verde con Probar', /Reposo cumplido a las 9:30/.test(card([a])) && !/lleva/.test(card([a])));
    const cinco = card([1, 2, 3, 4, 5].map(() => V({ status: 'registered', need: { level: 'falta', text: 'x', score: 1 } })));
    ok('cinco esperando: tres a la vista y las demás contadas', /<summary>2 más<\/summary>/.test(cinco) && (cinco.match(/data-dia-veh/g) || []).length === 5);
    ok('lo que más falta, con cuántas', /faltan 2/.test(card([], { needs: [{ desc: 'X', label: 'CL4', need: { missing: 2 } }] })));
    ok('falta su ICMS', /Falta su ICMS/.test(card([a], { icms: () => true })) && !/ICMS/.test(card([a])));
    ok('mañana, no la fecha', /En reposo hasta mañana a las/.test(card([pre('2026-10-20T09:10')])));
}

// ── ¿Sirve? ──────────────────────────────────────────────────────────────
console.log('\n== ¿Sirve esta unidad? ==');
{
    const N = f => P.diaNeedFrom(Object.assign({ known: true, counts: true, scope: 'cop', inPlan: true }, f));
    ok('faltan 2 de 3', N({ req: 3, done: 1 }).level === 'falta' && N({ req: 3, done: 1 }).text === 'A su familia le faltan 2 de 3.');
    ok('lo que está en proceso se dice', N({ req: 3, done: 0, others: 1 }).text === 'A su familia le faltan 2 de 3, aparte de 1 que ya está en proceso.', N({ req: 3, done: 0, others: 1 }).text);
    ok('ya cumplió', N({ req: 3, done: 4 }).level === 'cumplida' && N({ req: 3, done: 4 }).text === 'Su familia ya cumplió: 4 de 3.');
    ok('cubierta con lo que está en proceso', /queda cubierta con 2 que ya están en proceso \(1 de 3 hechas\)/.test(N({ req: 3, done: 1, others: 2 }).text));
    ok('sin regla, fuera del reporte, otro propósito, desconocida', N({ req: 0 }).level === 'sin-regla' && N({ req: 3, excluded: true }).level === 'otro' && N({ req: 3, counts: false }).level === 'otro' && P.diaNeedFrom({}).level === 'desconocida');
}
const cfg = (desc, o) => Object.assign({ desc, id: desc, mod: 'CL4', eng: '1000cc KAPPA PE', tx: '6MT', my: '26 MODEL', reg: 'PRE-EURO 7', ep: '0', engpkg: '0',
    body: '5DR', rgn: 'EUROPE', drv: 'LHD', tire: '205/55 R16', m: [800, 300, 200], total: 1300, hist: 0 }, o || {});
const row = c => ({ codigo_config_text: c.desc, Modelo: c.mod, 'MODEL YEAR (VIN)': c.my, TRANSMISSION: c.tx, 'ENVIRONMENT PACKAGE': c.ep, 'EMISSION REGULATION': c.reg,
    'DRIVE TYPE': c.drv, 'ENGINE CAPACITY': c.eng, 'TIRE ASSY': c.tire, REGION: c.rgn, 'BODY TYPE': c.body, 'ENGINE PACKAGE': c.engpkg });
const plan = [cfg('EU'), cfg('EU17', { tire: '225/45 R17' }), cfg('MX', { rgn: 'MEXICO', reg: 'EURO-5', mod: 'BL7m' }), cfg('MX17', { rgn: 'MEXICO', reg: 'EURO-5', mod: 'BL7m', tire: '215/60 R17' })];
const RES = { gasResults: { aprobador: { values: { CO: 0.2, THC: 0.03, NMHC: 0.02, NOx: 0.01 } } } };
const veh = (code, status, o) => { const c = plan.find(x => x.desc === code); return Object.assign({ id: 'k' + (++n), vin: 'KNA6BA1D5T' + String(1e6 + n), configCode: code, config: row(c), status, purpose: 'COP-Emisiones',
    registeredAt: '2026-10-01T08:00:00Z', // [3.41.0] corrida con los datos de su ICMS: si no, no cuenta para CoP
    homolog: { f0: 102.5, f1: 0.147, f2: 0.03331, tm: 1506, mr: 43.2, co2Target: 129 },
    testData: status === 'archived' ? Object.assign({ testDatetime: '2026-10-05T10:00', targetA: 102.5, targetB: 0.147, targetC: 0.03331, etw: 1549.2 }, RES) : {} }, o || {}); };
function setup(vehs, tested) {
    P.allConfigurations = plan.map(row);
    P.db.vehicles = vehs;
    P.__tpSet({ planData: plan.map(c => Object.assign({}, c)), months: ['Jun-26', 'Oct-26', 'Nov-26'], testedList: tested || [], weeklyPlans: [], rules: [{ region: '*', regulation: '*', ratio: 1, per: 1000, label: 'Todas' }], _lastSave: Math.random() });
    P.__copSet({}); P.__setRegProfiles(null); P.tpInvalidateCache();
}
{
    const yo = veh('EU', 'registered');
    setup([veh('EU', 'archived'), yo]);
    const c = P.tpConfigByDesc('EU');
    const uno = P.diaNeed(c, 'COP-Emisiones', yo.id), otra = P.diaNeed(c, 'COP-Emisiones', null);
    ok('CoP de corporativo: una unidad no se cuenta contra sí misma', uno.missing === 2 && otra.missing === 1, uno.text + ' | ' + otra.text);
    ok('con otro propósito no suma al CoP', P.diaNeed(c, 'EO-Emisiones', yo.id).level === 'otro');
    ok('y trae el score de la tabla de prioridad', uno.score > 0, uno.score);
    const m = P.diaModelNow();
    ok('diaModelNow la pone a esperar con su motivo', m.waiting.length === 1 && m.waiting[0].need.missing === 2 && m.waiting[0].need.text === uno.text);

    const mx = veh('MX17', 'registered');
    setup([mx, veh('MX', 'in-progress')], [{ configText: 'MX', date: '2026-09-01', purpose: 'COP-Emisiones' }]);
    const nm = P.diaNeed(P.tpConfigByDesc('MX17'), 'COP-Emisiones', mx.id);
    // 2,600 unidades entre las dos llantas, 1 por cada 1,000 → 3; una hecha (otra llanta) y otra en proceso.
    ok('México: con las reglas del plan, todas las llantas juntas', nm.level === 'falta' && nm.missing === 1 && /1 que ya está en proceso/.test(nm.text), nm.text);
    ok('fuera del catálogo no se inventa', P.diaNeed(P._tpVehicleCfg({ configCode: 'MANUAL', config: { Modelo: 'CL4' } }), 'COP-Emisiones').level === 'desconocida');
    ok('lo que más falta: por familia; la de México ya queda cubierta con lo que está en proceso', J(P.diaTopNeeds(5).map(x => [x.desc, x.need.missing])) === J([['EU', 3]]), J(P.diaTopNeeds(5).map(x => [x.desc, x.need.missing])));
}

// ── El VIN propone ───────────────────────────────────────────────────────
console.log('\n== Qué configuración es, por el VIN ==');
{
    const g = { A16: 'A', A17: 'A', B: 'B', C: 'C', OLD: 'O' }, S = o => Object.assign({ groupOf: d => g[d] || '', yearOk: d => d !== 'OLD' }, o);
    const vs = [
        { vin: 'KNA6BA1D5T1000001', configCode: 'A16', registeredAt: '1' }, { vin: 'KNA6BA1D7T1000002', configCode: 'A17', registeredAt: '2' },
        { vin: 'KNA6BA1D9T5000003', configCode: 'B', registeredAt: '3' }, { vin: 'KNA6BA1D9S1000004', configCode: 'OLD', registeredAt: '4' },
        { vin: '3KPA24AD1TE000005', configCode: 'C', registeredAt: '5' }, { vin: 'KNA6BA1D1T1000006', configCode: 'MANUAL', registeredAt: '6' }
    ];
    const p = P.diaVinProposals('KNA6BA1D3T1000222', S({ vehicles: vs }));
    ok('las de VIN igual (misma planta) primero, las llantas juntas y la más reciente', p.map(x => x.desc).join() === 'A17,B' && p[0].n === 2 && p[0].like === '000002', J(p));
    ok('otro modelo u otro año no se propone; lo que no está en el catálogo, tampoco', !p.some(x => /C|OLD|MANUAL/.test(x.desc)));
    ok('el mismo VIN es la misma unidad: solo ésa', J(P.diaVinProposals('KNA6BA1D9T5000003', S({ vehicles: vs })).map(x => [x.desc, x.why])) === J([['B', 'retest']]));
    ok('sin historia, lo del plan de la semana', J(P.diaVinProposals('5XX00000000000000', S({ vehicles: vs, planDescs: ['C', 'OLD'] })).map(x => [x.desc, x.why])) === J([['C', 'plan']]));
    ok('lo del plan de otro modelo no estorba cuando el VIN ya dijo cuál es', P.diaVinProposals('KNA6BA1D3T1000222', S({ vehicles: vs, planDescs: ['C'], modOf: d => d === 'C' ? 'BL7m' : 'CL4' })).map(x => x.desc).join() === 'A17,B');
    ok('sin nada, nada', P.diaVinProposals('5XX00000000000000', S({})).length === 0);
    const h = P.diaVinHits(vs, S({}));
    ok('se mide con lo ya registrado, escondiendo cada VIN', h.n === 5 && h.hits === 2, J(h));
    ok('el año: lo que registró el laboratorio manda; si se contradice, no se dice', P.diaVinYearFrom('KNA6BA1D3T1000222', []) === 26 && P.diaVinYearFrom('KNA6BA1D3T1000222', [{ vin: vs[0].vin, my: 27 }]) === 27 &&
        P.diaVinYearFrom('KNA6BA1D3T1000222', [{ vin: vs[0].vin, my: 27 }, { vin: vs[1].vin, my: 26 }]) === null && P.diaVinYearFrom('') === null);
    ok('los VINes reales de los fixtures cuadran con su dígito', ['KNA6BA1D5T1000065', '3KPFX51BXTE433243'].every(v => P.vinCheckDigit(v).valid));
}

// ── El escritor del alta ─────────────────────────────────────────────────
console.log('\n== Un solo escritor, y la configuración completa ==');
{
    const F = ['Modelo', 'MODEL YEAR (VIN)', 'ENGINE CAPACITY', 'TRANSMISSION', 'ENVIRONMENT PACKAGE', 'EMISSION REGULATION', 'REGION', 'TIRE ASSY', 'BODY TYPE', 'DRIVE TYPE', 'ENGINE PACKAGE'];
    const L = plan.map(row), solo = P.altaConfigMissing(L, { Modelo: 'CL4' }, F), todo = P.altaConfigMissing(L, { Modelo: 'CL4', 'TIRE ASSY': '205/55 R16' }, F);
    ok('solo el modelo no basta y dice qué falta', solo.n === 2 && solo.fields.join() === 'TIRE ASSY', J(solo));
    ok('completa: una', todo.n === 1 && !todo.fields.length);
    ok('una combinación que no existe', P.altaConfigMissing(L, { Modelo: 'X' }, F).n === 0);

    setup([]);
    let guarda = true, saves = 0;
    P.saveDB = () => { saves++; return guarda; };
    const base = { vin: 'KNA6BA1D5T1000065', purpose: 'COP-Emisiones', config: row(plan[0]), configCode: 'EU', operator: 'Beto' };
    const r = P.cascadeRegisterVehicle(base);
    ok('da de alta', r.ok && P.db.vehicles.length === 1 && r.vehicle.status === 'registered' && r.vehicle.registeredBy === 'Beto' && r.vehicle.timeline.length === 1 && audit.some(a => a[0] === 'vehicle_registered'));
    ok('el mismo VIN abierto no se repite', P.cascadeRegisterVehicle(base).field === 'vin' && P.db.vehicles.length === 1);
    ok('VIN corto, sin propósito, sin configuración', P.cascadeRegisterVehicle(Object.assign({}, base, { vin: 'KNA' })).field === 'vin' &&
        P.cascadeRegisterVehicle(Object.assign({}, base, { vin: 'KNA6BA1D5T1000066', purpose: '' })).field === 'purpose' && P.cascadeRegisterVehicle(Object.assign({}, base, { vin: 'KNA6BA1D5T1000066', config: {} })).field === 'config');
    guarda = false;
    const x = P.cascadeRegisterVehicle(Object.assign({}, base, { vin: 'KNA6BA1D5T1000067' }));
    ok('si no se guardó, no queda en memoria y se dice', !x.ok && /No se pudo guardar/.test(x.msg) && P.db.vehicles.length === 1);
    ok('enlace con el plan: otra llanta sí, otro modelo no', P.altaPlanLink({ source: 'weekly-plan', planId: 'p', itemUid: 'u', configCode: 'EU' }, 'EU17', row(plan[1])).link.variantChanged === true &&
        P.altaPlanLink({ source: 'weekly-plan', planId: 'p', itemUid: 'u', configCode: 'EU' }, 'MX', row(plan[2])).link === null && P.altaPlanLink(null, 'EU', {}).link === null);
}
{
    const e = veh('EU', 'registered');
    e.homolog = null;
    ok('Europa sin ficha o con la ficha a medias: falta su ICMS; completa, México o ya enviada, no', P.homoNeedsIcms(e) && P.homoNeedsIcms(Object.assign({}, e, { homolog: { f0: 1 } })) && !P.homoNeedsIcms(Object.assign({}, e, { homolog: { f0: 1, f1: 1, f2: 1, tm: 1500, mr: 40, co2Target: 120 } })) && !P.homoNeedsIcms(veh('MX', 'registered')) && !P.homoNeedsIcms(Object.assign({}, e, { status: 'pending-approval' })));
    P.db.vehicles = [Object.assign(veh('EU', 'archived'), { vin: 'KNA6BA1D5T1000065', homolog: { f0: 5, workOrder: 'W1', source: 'icms' } })];
    const f = P.homoFichaFromPrevious('KNA6BA1D5T1000065');
    ok('el re-test copia la ficha con su procedencia', f.f0 === 5 && f.source === 'retest' && f.prevSource === 'icms' && f.fromVehicleId === P.db.vehicles[0].id && P.homoFichaFromPrevious('OTRO') === null);
}

console.log('\n' + pasaron + ' pasaron, ' + fallaron + ' fallaron');
process.exit(fallaron ? 1 : 0);
