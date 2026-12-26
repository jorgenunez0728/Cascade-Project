// ╔══════════════════════════════════════════════════════════════════════╗
// ║  3.46.0 — El cambio de año: el 1 de enero no borra ni confunde nada      ║
// ╚══════════════════════════════════════════════════════════════════════╝
// Código REAL (tools/digest-env): testplan + cop_validator + copreport + inventory + digest.
// Las fechas son fijas a propósito: una prueba del cambio de año no puede depender de hoy.
const { loadDigestEnv } = require('../tools/digest-env');
const P = loadDigestEnv();
let pasaron = 0, fallaron = 0;
function ok(n, c, d) { if (c) { pasaron++; console.log('  ok  ' + n); } else { fallaron++; console.log('  FALLA  ' + n + (d !== undefined ? ' — ' + (typeof d === 'string' ? d : JSON.stringify(d)) : '')); } }

let HOY = '2026-12-10';
P.localToday = () => HOY;
P.localDateStr = d => new Date(d).toISOString().slice(0, 10);
const MES = { '2026': ['Dec-26', 'Jan-27', 'Feb-27'], '2027': ['Jan-27', 'Feb-27', 'Mar-27'] };
const H = 'codigo_config,codigo_config_text,Modelo,MODEL YEAR (VIN),TRANSMISSION,ENVIRONMENT PACKAGE,EMISSION REGULATION,DRIVE TYPE,ENGINE CAPACITY,TIRE ASSY,REGION,BODY TYPE,ENGINE PACKAGE,count_hist';
const fila = (body, hist, m) => ['c' + body, 'CL4-' + body, 'CL4', '27 MODEL', '6MT', '0', 'PRE-EURO 7', 'LHD', '1000cc KAPPA PE', '205', 'EUROPE', body, '0', hist].concat(m, m.reduce((a, b) => a + b, 0)).join(',');
const csv = (y, filas) => [H + ',' + MES[y].join(',') + ',Total_Calc'].concat(filas).join('\n');
const COC = { f0: 102.5, f1: 0.147, f2: 0.03331, tm: 1506, mr: 43.2, co2Target: 129, workOrder: 'WO1' };
const veh = (i, d, st) => ({ id: 'v' + i, vin: 'KNAX' + i, status: st || 'archived', purpose: 'COP-Emisiones', registeredAt: d + 'T08:00:00Z',
    config: { 'Modelo': 'CL4', 'ENGINE CAPACITY': '1000cc KAPPA PE', 'TRANSMISSION': '6MT', 'MODEL YEAR (VIN)': '27 MODEL', 'EMISSION REGULATION': 'PRE-EURO 7',
              'ENVIRONMENT PACKAGE': '0', 'ENGINE PACKAGE': '0', 'BODY TYPE': '5DR', 'REGION': 'EUROPE' }, homolog: { ...COC },
    testData: { targetA: 102.5, targetB: 0.147, targetC: 0.03331, etw: 1549.2, testDatetime: d + 'T10:00',
        gasResults: st ? {} : { aprobador: { values: { CO: 0.2, THC: 0.03, NMHC: 0.02, NOx: 0.01, PM: 0.0002, PN: 1e10 } } } } });
const nada = () => {};
const avisos = [], preguntas = [], auditoria = [];
Object.assign(P, { showToast: m => avisos.push(m), showModal: o => preguntas.push(o), auditLog: (...a) => auditoria.push(a), tpRender: nada, tpUpdateBadges: nada, tpSave: nada });
P.document = Object.assign({}, P.document, { getElementById: () => null });
const RealDate = Date;
const importa = (texto, opts) => { P.tpImportPlanCSV(texto, opts); P.__tpGet().planImportDate = HOY; P.__tpGet()._lastSave = Math.random(); P.tpInvalidateCache(); };
const arranca = () => {
    HOY = '2026-12-10';
    P.__tpSet({ planData: [], months: [], testedList: [], weeklyPlans: [], rules: [{ region: '*', regulation: '*', ratio: 3, per: 1000, label: 'Todas' }], _lastSave: Math.random() });
    P.__copSet({ yearExclude: {}, yearCuts: {} }); P.__setRegProfiles(null);
    P.db.vehicles = [veh(1, '2026-09-01'), veh(2, '2026-10-01'), veh(3, '2026-12-29')];
    preguntas.length = 0;
    importa(csv('2026', [fila('5DR', 11000, [800, 900, 700])]));
};
const est = cut => { const m = P.copYearReportModel({ cutIso: cut, force: true }); return { year: m.year, done: m.total.done, req: m.total.req, vol: m.rows.reduce((s, r) => s + r.vol, 0), n: m.rows.length }; };

console.log('\n== El correo de la semana que cruza de año cierra el año que termina ==');
const due = (date, dow, last) => P.digestCopDue({ date, dow, hour: 8 }, { lastCopWeek: last }, { copTo: ['x@y'] });
let d = due('2027-01-01', 5, '2026-12-21');
ok('el viernes 1 de enero sale con corte 31 dic 2026', d && d.week === '2026-12-28' && d.cut === '2026-12-31', d);
d = due('2027-01-04', 1, '2026-12-21');
ok('si no salió ese día, el lunes sigue siendo el cierre de 2026', d && d.cut === '2026-12-31', d);
d = due('2027-01-08', 5, '2026-12-28');
ok('el siguiente viernes ya es 2027', d && d.cut === '2027-01-08', d);
d = due('2026-12-25', 5, '2026-12-14');
ok('un viernes cualquiera no cambia', d && d.cut === '2026-12-25', d);
d = due('2030-01-04', 5, '2029-12-24');
ok('igual si solo el lunes cayó en el año viejo (dic 2029)', d && d.cut === '2029-12-31', d);

console.log('\n== El primer CSV del año no borra el cierre del anterior ==');
arranca();
ok('la primera importación no pregunta', preguntas.length === 0 && P.__tpGet().planData.length === 1);
const cierre = est('2026-12-31');
ok('2026 antes de importar: 11,800 unidades, 3 de 6', cierre.vol === 11800 && cierre.done === 3 && cierre.req === 6, cierre);
HOY = '2027-01-08';
importa(csv('2027', [fila('5DR', 200, [900, 700, 800])]));
ok('pregunta de qué año es el acumulado y todavía no importa', preguntas.length === 1 && P.__tpGet().planData[0].hist === 11000);
ok('un acumulado chico: sugiere 2027', /empezó de cero en 2027/.test(preguntas[0].body) && preguntas[0].buttons[2].cls === 'btn-primary', preguntas[0].body);
importa(csv('2027', [fila('5DR', 200, [900, 700, 800])]), { histYear: 2027 });
ok('2027: 200 + 2,400 = 2,600 → 3 ensayos', est(HOY).vol === 2600 && est(HOY).req === 3 && est(HOY).done === 0, est(HOY));
ok('2026 sigue idéntico', JSON.stringify(est('2026-12-31')) === JSON.stringify(cierre), est('2026-12-31'));
ok('queda en la auditoría', auditoria.some(a => a[1] === 'produccion_anual_guardada'));
HOY = '2027-02-05'; preguntas.length = 0;
importa(csv('2027', [fila('5DR', 1100, [0, 700, 800])]));
ok('la segunda del año ya no pregunta, y 2026 sigue igual', preguntas.length === 0 && est('2026-12-31').vol === 11800 && P.__tpGet().prodArchive['2026'].year === 2026);
ok('lo guardado es ligero: solo ese año', JSON.stringify(P.__tpGet().prodArchive).length < 700 && P.__tpGet().prodArchive['2026'].months.every(m => /-26$/.test(m)), JSON.stringify(P.__tpGet().prodArchive).length);

console.log('\n== Un CSV de enero que todavía trae el acumulado de 2026 ==');
arranca(); HOY = '2027-01-08';
importa(csv('2027', [fila('5DR', 23000, [900, 700, 800])]));
ok('sugiere que todavía es de 2026', /todavía es lo producido en 2026/.test(preguntas[0].body) && preguntas[0].buttons[1].cls === 'btn-primary');
importa(csv('2027', [fila('5DR', 23000, [900, 700, 800])]), { histYear: 2026 });
ok('2027 no lo suma: 2,400 → 3 ensayos, no 15', est(HOY).vol === 2400 && est(HOY).req === 3, est(HOY));
ok('el Plan pide lo mismo', P.tpGetAnalysis()[0].required === 3 && P.tpGetAnalysis()[0].deficit === 3, P.tpGetAnalysis()[0].required);
ok('2026 cierra con lo producido de verdad (23,000)', est('2026-12-31').vol === 23000 && est('2026-12-31').done === 3, est('2026-12-31'));
HOY = '2027-02-05'; preguntas.length = 0;
importa(csv('2027', [fila('5DR', 1600, [0, 700, 800])]));
ok('como el plan vigente aún es de 2026, vuelve a preguntar', preguntas.length === 1);
importa(csv('2027', [fila('5DR', 1600, [0, 700, 800])]), { histYear: 2027 });
ok('y ahora sí: 2027 con su acumulado, 2026 con sus 23,000', est(HOY).vol === 1600 + 0 + 700 + 800 && est('2026-12-31').vol === 23000, [est(HOY), est('2026-12-31')]);

console.log('\n== Ver el año pasado desde enero ==');
arranca(); HOY = '2027-01-05';
ok('los años que se pueden ver', P.copRepYears().join() === '2027,2026', P.copRepYears());
ok('las familias del validador son las del año que se pide', P.copYearOfKey(P.copYearValidatorFamilies(2026)[0].key) === 2026 && P.copYearOfKey(P.copYearValidatorFamilies()[0].key) === 2027);
ok('el corte de un año cerrado es su 31 de diciembre', P.copRepCutFor(2026, HOY) === '2026-12-31' && P.copRepCutFor(2027, HOY) === HOY);
HOY = '2027-01-01';
ok('abrir el estatus el 1 de enero no pisa el último corte de 2026', P.copRepRecordCut(P.copYearReportModel({ force: true })) === false);
const M = P.copYearReportCompute({ year: 2027, cutIso: '2027-01-08', prod: { fams: {}, missing: [] }, tests: [], prevSaved: { year: 2026, rows: { x: { done: 9 } } } });
ok('el corte de otro año no es "la semana anterior"', !M.prevFromSaved);

console.log('\n== Una familia fuera del reporte sigue fuera en enero ==');
const k26 = P.copYearValidatorFamilies(2026)[0].key, k27 = P.copYearKeyOf(k26, 2027);
const ex = { [k26]: { excluded: true, reason: 'unidades piloto', by: 'Ana', at: '2026-10-01' } };
ok('la decisión se hereda y dice de qué año', P.copRepExclusionFor(ex, k27).fromYear === 2026);
ok('regresarla en 2027 vale para 2027 y no cambia 2026', !P.copRepExclusionFor({ ...ex, [k27]: { excluded: false, at: '2027-01-05' } }, k27) && !!P.copRepExclusionFor(ex, k26));
ok('sin marca, no se excluye nada', P.copRepExclusionFor({}, k27) === null);
P.__copSet({ yearExclude: ex }); HOY = '2027-01-05';
ok('no aparece en el estatus de 2027 y el Plan no la propone como CoP', P.copYearReportModel({ force: true }).rows.length === 0 && /^EO-/.test(P.tpPurposeForCfg(P.__tpGet().planData[0])), P.tpPurposeForCfg(P.__tpGet().planData[0]));

console.log('\n== Armar en diciembre una semana de enero ==');
arranca(); HOY = '2026-12-28'; P.db.vehicles = [1, 2, 3, 4, 5, 6].map(i => veh(i, '2026-10-0' + i)); P.tpInvalidateCache();
const sel = w => P.tpSelectWeeklyItems({ capacity: 2, ignoreFilters: true, weekDate: w });
ok('2026 ya está cumplido: la semana del 28 dic no pide nada', sel('2026-12-28').items.length === 0, sel('2026-12-28').items.length);
const e = sel('2027-01-04').items;
ok('la del 4 de enero pide lo de 2027', e.length === 1 && e[0].required === 3 && e[0].deficit === 3, e.map(i => [i.required, i.deficit]));
ok('y al terminar todo vuelve a leerse con el año de hoy', P.tpCopReqBase().year === 2026 && P.tpGetAnalysis()[0].deficit === 0);

console.log('\n== Dos equipos ==');
const A = { 2026: { at: '2027-01-08', planData: [1] } }, B = { 2026: { at: '2027-01-09', planData: [2] }, 2025: { at: '2026-01-05', planData: [3] } };
ok('la producción guardada se une igual en los dos', JSON.stringify(P.tpProdArchiveUnion(A, B)) === JSON.stringify(P.tpProdArchiveUnion(B, A)) && P.tpProdArchiveUnion(A, B)[2026].planData[0] === 2);

console.log('\n== El mantenimiento que nadie hizo sigue pendiente ==');
const vm = require('vm');
const fecha = iso => vm.runInContext('(function(t){ var R = this.__RD || (this.__RD = Date); var F = function(a,b,c){ return arguments.length === 0 ? new R(t) : arguments.length === 1 ? new R(a) : new R(a, b, c); }; F.now = function(){ return t; }; F.UTC = R.UTC; F.prototype = R.prototype; Date = F; })', P)(new RealDate(iso + 'T12:00:00').getTime());
const mtto = (iso, log) => { HOY = iso; fecha(iso); P.__invSet({ assets: [{ id: 'E1', name: 'Túnel' }], maintLog: log || [], equipment: [], gases: [],
    maintActivities: [{ id: 'a', assetId: 'E1', desc: 'Filtros', freq: 'Anual', startWeek: 40 }, { id: 'n', assetId: 'E1', desc: 'Nueva', freq: 'Anual', startWeek: 40, createdAt: iso }] }); return P.invMaintOverdue(); };
ok('en 2026 no se reclama nada de 2025: la app aún no lo registraba', mtto('2026-03-02').length === 0);
ok('en diciembre está vencido', mtto('2026-12-28').some(o => o.act.id === 'a'));
let r = mtto('2027-01-05');
ok('en enero también, y dice de qué año', r.length === 1 && r[0].act.id === 'a' && P.invMaintWeekText(r[0]) === 'semana 40 de 2026', r.map(P.invMaintWeekText));
ok('una actividad dada de alta este año no debe nada del pasado', !r.some(o => o.act.id === 'n'));
ok('al registrarlo, se cierra', mtto('2027-01-05', [{ activityId: 'a', date: '2027-01-05' }]).length === 0);
ok('hecho tarde, pero en 2026: tampoco reaparece', mtto('2027-01-05', [{ activityId: 'a', date: '2026-11-20' }]).length === 0);
P.__invSet({ assets: [], maintLog: [{ activityId: 's', date: '2026-12-29' }], equipment: [], gases: [], maintActivities: [{ id: 's', assetId: '', desc: 'Semanal', freq: 'Anual', startWeek: 1 }] });
ok('lo hecho el 29 de diciembre cubre la semana 1 (empieza el 28)', !P.invMaintOverdue().some(o => !o.year), P.invMaintOverdue().map(P.invMaintWeekText));

console.log('\n' + pasaron + ' pasaron, ' + fallaron + ' fallaron');
if (fallaron) process.exitCode = 1;
