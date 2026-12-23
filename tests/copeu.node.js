// ╔══════════════════════════════════════════════════════════════════════╗
// ║  3.41.0 — CoP de Europa: respaldo del COC, veredicto, OBFCM, formatos  ║
// ╚══════════════════════════════════════════════════════════════════════╝
// Código REAL (tools/digest-env + copeu.js + xlsxw.js). Con LibreOffice instalado, además se abren
// los dos libros, se fuerza el recálculo y se compara cada fórmula con lo que escribió la app.
const fs = require('fs'), path = require('path'), vm = require('vm'), zlib = require('zlib'), os = require('os');
const { execFileSync } = require('child_process');
const { loadDigestEnv, fnSrc } = require('../tools/digest-env');
const P = loadDigestEnv();
const src = f => fs.readFileSync(path.join(__dirname, '..', 'js', f), 'utf8');
P.HELP_TABS = {}; P.uiPref = () => 'cal'; P.navigator = {};
P.localToday = () => '2026-12-23'; P.APP_VERSION = 'x';
P.uiLabel = (k, v) => v;
['cascadeSoakHours', 'cascadeSoakRequired', 'cascadePrecondVerdict'].forEach(n => vm.runInContext(fnSrc(n, src('cop15.js')), P));
vm.runInContext(fnSrc('diaName', src('diaria.js')), P);
vm.runInContext(src('xlsxw.js'), P); vm.runInContext(src('copeu.js'), P);

let pasaron = 0, fallaron = 0;
function ok(n, c, d) { if (c) { pasaron++; console.log('  ok  ' + n); } else { fallaron++; console.log('  FALLA  ' + n + (d !== undefined ? ' — ' + (typeof d === 'string' ? d : JSON.stringify(d)) : '')); } }
const near = (a, b, t) => Math.abs(a - b) <= (t || 1e-9);

const H = { f0: 102.5, f1: 0.147, f2: 0.03331, tm: 1506, mr: 43.2, co2Target: 129, workOrder: 'WO1', at: '2026-02-01T10:00' };
const RAN = { targetA: 102.5, targetB: 0.147, targetC: 0.03331, etw: 1549.2 };
const CFG = { 'Modelo': 'CL4', 'ENGINE CAPACITY': '1000cc KAPPA PE', 'TRANSMISSION': '6MT', 'MODEL YEAR (VIN)': '26 MODEL', 'EMISSION REGULATION': 'PRE-EURO 7',
              'ENVIRONMENT PACKAGE': '0', 'ENGINE PACKAGE': '0', 'BODY TYPE': '5DR', 'REGION': 'EUROPE' };
let n = 0;
const veh = (o, td, vals) => Object.assign({ id: 'v' + (++n), vin: 'KNAXX' + String(n).padStart(12, '0'), status: 'archived', purpose: 'COP-Emisiones', config: CFG, homolog: Object.assign({}, H),
    testData: Object.assign({ testDatetime: '2026-02-1' + (n % 10) + 'T10:00', preconditioning: { datetime: '2026-02-0' + (n % 9 + 1) + 'T10:00' } }, RAN,
        { gasResults: { aprobador: { values: Object.assign({ CO: 0.2, THC: 0.03, NMHC: 0.02, NOx: 0.01, CO2: 128 }, vals) } } }, td) }, o);

console.log('\n== ¿Corrió con los datos de su COC? ==');
{
    const c = P.homoCocCheck, st = v => c(v).state;
    ok('coincide: comprobado', c(veh()).ok && st(veh()) === 'comprobado' && !c(veh()).after);
    const luego = c(veh({ homolog: Object.assign({}, H, { at: '2026-12-23T09:00' }) }));
    ok('el ICMS se cargó DESPUÉS de la prueba y coincide: cuenta, y se dice', luego.ok && luego.after && /después, el 2026-12-23/.test(luego.text), luego.text);
    ok('sin ICMS no cuenta', st(veh({ homolog: null })) === 'sin-icms' && !c(veh({ homolog: null })).ok);
    const inc = c(veh({ homolog: Object.assign({}, H, { mr: null, co2Target: '' }) }));
    ok('incompleto dice qué falta', inc.state === 'incompleto' && /MR, CO₂ declarado/.test(inc.text), inc.text);
    ok('sin coeficientes guardados: no se puede comprobar', st(veh({}, { etw: null })) === 'sin-coeficientes');
    const tm = c(veh({}, { etw: 1506 }));
    ok('usó la TM sola como inercia: lo reconoce', tm.state === 'no-coincide' && /la TM sola \(1506 kg\): faltó sumar MR \(43\.2\)/.test(tm.text), tm.text);
    ok('inercia: el ajuste siguiente del dinamómetro (+10 kg) vale; +11 y −8 no', c(veh({}, { etw: 1559.2 })).ok && !c(veh({}, { etw: 1560.3 })).ok && !c(veh({}, { etw: 1541.2 })).ok);
    ok('f1 redondeado no es otra curva', c(veh({}, { targetB: 0.15 })).ok);
    const otra = c(veh({}, { targetA: 110 }));
    ok('otros coeficientes: no cuenta, con los dos juegos a la vista', !otra.ok && /102\.5 \/ 0\.147 \/ 0\.03331/.test(otra.text) && /110 \/ 0\.147/.test(otra.text), otra.text);
    const vets = { vets: { dyno: { tA: 102.5, tB: 0.147, tC: 0.03331, etw: 1549.2 } } };
    ok('manda lo que reportó VETS sobre lo tecleado', c(veh({}, Object.assign({ targetA: 90 }, vets))).ok && c(veh({}, vets)).used.source === 'vets');
    ok('solo Europa', !c(veh({ config: Object.assign({}, CFG, { REGION: 'MEXICO' }), homolog: null })).applies && c(veh({ config: Object.assign({}, CFG, { REGION: 'MEXICO' }), homolog: null })).ok);
    ok('"1,549.2" tecleado con coma de miles es 1549.2', c(veh({}, { etw: '1,549.2' })).ok);
    ok('copTestCounts y su motivo', P.copTestCounts(veh()) && !P.copTestCounts(veh({ homolog: null })) && /no tiene cargado el ICMS/.test(P.copTestWhyNot(veh({ homolog: null }))));
    ok('la carta SPC no se toca: sigue siendo usable', P.copTestUsable(veh({ homolog: null })).usable);
}

console.log('\n== Cargar el ICMS a pruebas viejas ==');
{
    const row = { workOrder: 'WO9', mcCode: 'M', f0: 102.5, f1: 0.147, f2: 0.03331, tm: 1506, mr: 43.2, co2Combined: 129 };
    const a = veh({ vin: 'KNAXX000000432873', homolog: null }), b = veh({ vin: 'KNAXX000000432873', homolog: null });
    const pl = P.homoIcmsBatchPlan([{ fileName: 'VIN_432873.xlsx', tail: '432873', row }], [a, b, veh()]);
    ok('dos pruebas del mismo VIN: el archivo llena las dos', pl.length === 2 && pl.every(e => e.action === 'llenar') && pl[0].vehicleId === a.id && pl[1].vehicleId === b.id, pl.map(e => e.action));
    const otro = veh({ vin: 'KNBXX000000432873', homolog: null });
    ok('dos VINes con la misma terminación: no se adivina', P.homoIcmsBatchPlan([{ fileName: 'x', tail: '432873', row }], [a, otro])[0].action === 'ambigua');
    const mal = veh({ vin: 'KNAXX000000432873', homolog: Object.assign({}, H, { tm: 1560 }) });
    ok('liberada con la ficha mal tecleada pero corrida con el ICMS: se puede corregir la ficha', P.homoIcmsBatchPlan([{ fileName: 'x', tail: '432873', row }], [mal])[0].action === 'corregir-ficha');
    const corrio = veh({ vin: 'KNAXX000000432873', homolog: Object.assign({}, H, { tm: 1560 }) }, { etw: 1603.2 });
    ok('liberada que de verdad corrió con otra inercia: sigue bloqueada', P.homoIcmsBatchPlan([{ fileName: 'x', tail: '432873', row }], [corrio])[0].action === 'bloqueado');
    ok('el catálogo propone la WO con los mismos valores, solo a la que le falta', P.homoCocSuggest(a, [row, Object.assign({}, row, { workOrder: 'WO8', f0: 120 })]).map(r => r.workOrder).join() === 'WO9' && !P.homoCocSuggest(veh(), [row]).length);
}

console.log('\n== Un vehículo, una prueba: la primera válida ==');
const KEY = P.copYearKeyOf(P.copVehicleFamilyKey(veh()), 2026), KMY = P.copVehicleFamilyKey(veh());
{
    const vin = 'KNAXX000000000777';
    const invalida = veh({ vin, homolog: null }, { testDatetime: '2026-02-01T10:00' }, { NOx: 0.02 });
    const primera = veh({ vin }, { testDatetime: '2026-03-01T10:00' }, { NOx: 0.05 }), rep = veh({ vin }, { testDatetime: '2026-04-01T10:00' }, { NOx: 0.01 });
    const vs = [rep, primera, invalida, veh(), veh()];
    P.db.vehicles = vs; P.__copSet({ families: {} });
    ok('cuenta la primera VÁLIDA, no la más reciente ni la inválida', P._copVinBestTest(vin, KEY).id === primera.id);
    ok('repetir la unidad no avanza la familia', P.copFamilyCounting(KEY).length === 3 && P.copRepYearTests(2026).length === 3);
    vm.runInContext(`_copSetVehicles([]); copState.familyKey = ${JSON.stringify(KEY)}; copState.region = 'EUROPE'; copState.fuelType = 'PI'; copState.activePolls = { CO: true, THC: true, NMHC: true, NOx: true };`, P);
    const s = P.copSyncVinsFromTests(KEY), fila = vm.runInContext('copState.vehicles', P).filter(r => r.vin === vin);
    ok('la mesa del Validador trae sus gases de esa misma prueba', fila.length === 1 && Number(fila[0].values.NOx) === 0.05, fila);
}

console.log('\n== El veredicto pide gases Y CO₂ (R154 §8.2.3.2) ==');
{
    const V = P.copCriteriaVerdict;
    ok('una falla manda; todos pasan → concordante; uno sin decidir → abierto; nada → null',
        V([{ decision: 'PASS' }, { decision: 'FAIL' }, { decision: null }]) === 'FAIL' && V([{ decision: 'PASS' }, { decision: 'PASS' }]) === 'PASS' && V([{ decision: 'PASS' }, { decision: null }]) === 'CONTINUE' && V([{ decision: null }]) === null);
    const vs = [128, 128.4, 127.7].map((c, i) => veh({}, { testDatetime: '2026-05-0' + (i + 1) + 'T10:00' }, { CO2: c }));
    P.db.vehicles = vs; P.__copSet({ families: {} });
    let c = P.copFamilyCriteria(KEY, vs, 'PRE-EURO 7');
    ok('sin FCF: gases concordantes y familia abierta, con el motivo', c.gasVerdict === 'PASS' && c.verdict === 'CONTINUE' && /FCF/.test(c.co2.why), c.co2.why);
    ok('preguntar los factores no crea una mesa vacía de la familia', !Object.keys(vm.runInContext('copState.families', P)).length);
    P.__copSet({ families: { [KMY]: { co2Fcf: 1.0035, co2Evc: 0.995 } } });
    c = P.copFamilyCriteria(KEY, vs, 'PRE-EURO 7');
    ok('con el FCF de la misma familia por año modelo: concordante', c.verdict === 'PASS' && P.copCo2Factors(KEY).from === KMY, c.verdict);
    P.__copSet({ families: { [KMY]: { co2Fcf: 1.06, co2Evc: 1 } } });
    c = P.copFamilyCriteria(KEY, vs, 'PRE-EURO 7');
    ok('CO₂ que falla: la familia no concuerda aunque los gases sí', c.gasVerdict === 'PASS' && c.verdict === 'FAIL');
    const pn = vs.map(v => Object.assign({}, v, { testData: Object.assign({}, v.testData, { extResults: { values: { PM: 0.001, PN: 8e11 } } }) }));
    P.db.vehicles = pn; P.__copSet({ families: { [KMY]: { co2Fcf: 1, co2Evc: 1 } } });
    c = P.copFamilyCriteria(KEY, pn, 'PRE-EURO 7');
    ok('PN sobre el límite con 3 datos: no concordante', c.particles.PN.decision === 'FAIL' && c.particles.PM.decision === 'PASS' && c.verdict === 'FAIL');
    const row = P.copPortfolioRows({ force: true }).find(r => r.key === KMY);
    ok('el Panorama da el mismo veredicto que el estatus del año', row.verdict === 'FAIL' && row.n === 3 && P._copRepVerdict(KEY, P.copRepYearTests(2026)) === 'FAIL', row && row.verdict);
    ok('y dice por qué', row.risk.reasons.some(x => /NO CONCORDANTE en PN/.test(x.text)), row.risk.reasons);
    const otros = pn.map(v => Object.assign({}, v, { purpose: 'Correlacion' }));
    P.db.vehicles = otros; P.copInvalidateCache();
    ok('una correlación no decide la conformidad de una familia', P.copPortfolioRows({ force: true }).find(r => r.key === KMY).verdict === null);
}

console.log('\n== OBFCM (R154 Ap. 2 §3.4) ==');
const ob = (w, f, i) => ({ obfcm: { testFuelL: w, fuelL: f, accuracyPct: 99, distKm: 23 }, testNumber: i, drive: { iwr: 0.4, rmsse: 0.6 } });
const OBV = [[1.3696496, 1.37], [1.3373383, 1.34], [1.36, 1.35]].map((x, i) => veh({}, { testDatetime: '2026-06-1' + i + 'T10:00', preconditioning: { datetime: '2026-06-' + ['09T18:00', '10T20:00', '10T08:00'][i] }, vets: ob(x[0], x[1], i) }));
{
    const rows = P.copObfcmRows(OBV);
    ok('exactitud = (WLTP − OBFCM)/WLTP: las dos pruebas reales dan lo que reportó VETS', near(rows[0].accPct, -0.0255827, 1e-5) && near(rows[1].accPct, -0.1990274, 1e-5), rows.map(r => r.accPct));
    const c = P.copObfcmCalc(rows);
    ok('x = 1/(1 − exactitud) = WLTP/OBFCM', near(c.x[0], 1.3696496 / 1.37) && near(c.x[2], 1.36 / 1.35));
    ok('usa A = 1.0526 y la tabla de n = 3', c.decision === 'PASS' && near(c.passBound, 1.0526 - (P.COP_CO2_TABLE[3].tP1 + P.COP_CO2_TABLE[3].tP2) * c.s) && c.firstN === 3);
    ok('el CO₂ sigue con A = 1.01', near(P._copCo2Judge([1, 1.001, 0.999]).appendixI.passBound, 1.01 - 1e-6, 1e-9));
    ok('una lectura muy corta falla', P.copObfcmCalc([10, 10.1, 9.9].map(a => ({ accPct: a }))).decision === 'FAIL' && P.copObfcmCalc([{ accPct: 6 }]).out.length === 1);
    ok('con dos no decide', P.copObfcmCalc(rows.slice(0, 2)).decision === null);
}

console.log('\n== La vista ==');
{
    const cojo = veh({ homolog: null }, { testDatetime: '2026-02-20T10:00' }), curso = veh({ homolog: null, status: 'in-progress', registeredAt: '2026-12-20T10:00' }, { testDatetime: '', gasResults: {} });
    const sinNada = veh({ status: 'registered', registeredAt: '2026-12-20T10:00' }, { testDatetime: '', targetA: null, gasResults: {} });
    P.db.vehicles = OBV.concat([cojo, curso, sinNada]);
    P.__copSet({ families: { [KMY]: { co2Fcf: 1.0035, co2Evc: 0.98 } } });
    P.__tpSet({ planData: [{ desc: 'x', mod: 'CL4', eng: '1000cc KAPPA PE', tx: '6MT', my: '26 MODEL', reg: 'PRE-EURO 7', ep: '0', engpkg: '0', body: '5DR', rgn: 'EUROPE', m: [800, 900] }], months: ['Jun-26', 'Jul-26'], testedList: [], weeklyPlans: [] });
    const m = P.copEuModel(2026);
    ok('separa comprobados, sin respaldo y en curso; una unidad con ICMS y sin probar no es pendiente', m.ok.length === 3 && m.pend.length === 1 && m.live.length === 1 && m.live[0].id === curso.id, [m.ok.length, m.pend.length, m.live.length]);
    const ck = {}; m.fams[0].checks.forEach(c => { ck[c.id] = c; });
    ok('ensayos y COC', ck.ensayos.state === '3 de 3' && ck.coc.state === '3 de 4' && ck.coc.tone === 'warn', [ck.ensayos, ck.coc]);
    ok('gases y CO₂ concordantes; PM/PN sin dato, dicho', ck.gases.tone === 'ok' && ck.CO2.tone === 'ok' && ck.PM.tone === 'warn' && ck.PM.state === 'Sin dato', [ck.gases, ck.CO2, ck.PM]);
    ok('OBFCM y trazo', ck.obfcm.tone === 'ok' && ck.trazo.state === '3 de 3 en rango', [ck.obfcm, ck.trazo]);
    ok('reposo 12 a 36 h: 16 h, 14 h y 50 h', /12 a 36 h/.test(ck.reposo.label) && ck.reposo.tone === 'bad' && ck.reposo.state === '2 de 3 en rango' && /1 fuera de rango/.test(ck.reposo.note), ck.reposo);
    vm.runInContext('fichaLinkHTML = function(k, id, l) { return l; }; copState.view = "europe";', P);
    const h = P.copBuildEuropeHTML();
    ok('la pantalla nombra lo que falta y cómo arreglarlo', /Falta cargar su ICMS \(1\)/.test(h) && /Cargar archivos del ICMS/.test(h) && h.indexOf(cojo.vin) > 0 && !/undefined|NaN/.test(h), (h.match(/.{40}(undefined|NaN).{40}/) || [])[0]);
    ok('y dice lo que la app no puede comprobar', /al azar/.test(h) && /5,000 unidades por separado/.test(h));
    ok('el Panorama avisa', /1 ensayo de Europa no cuenta/.test(P.copEuNoteHTML()));
    ok('Liberación avisa a tiempo y ofrece cargarlo; con respaldo no dice nada', /no contará para CoP/.test(P.copCocActionHTML(cojo)) && /homoIcmsAttach/.test(P.copCocActionHTML(cojo)) && P.copCocActionHTML(OBV[0]) === '');
}

console.log('\n== Reposo de 12 a 36 h ==');
{
    const r = P.cascadeSoakRequired(veh()), v = P.cascadePrecondVerdict;
    ok('mínimo 12 y máximo 36', r.hours === 12 && r.max === 36, r);
    ok('11.9 no, 12 sí, 36 sí, 36.1 no', [11.9, 12, 36, 36.1].map(h => v(h, r).value).join() === 'no,yes,yes,no');
    P.tpSoakCfg().byFamily[KMY] = 18;
    ok('lo definido para una familia sube el mínimo', P.cascadeSoakRequired(veh()).hours === 18);
    P.tpSoakCfg().byFamily[KMY] = 6;
    ok('pero nunca lo baja de 12', P.cascadeSoakRequired(veh()).hours === 12);
    delete P.tpSoakCfg().byFamily[KMY];
    ok('el plan sigue agendando al día siguiente', P.tpSoakCfg().defaultHours === 24);
}

// ── Los formatos ──
const S1 = P.copObfcmXlsxSpec({ family: 'CL4', rows: P.copObfcmRows(OBV), by: 'x', date: '2026-12-23', appVersion: 'x' });
const VX = OBV.concat([veh({ homolog: null }), veh({}, { etw: 1506 }), veh({}, { targetA: null })]);
P.db.vehicles = VX;
const S2 = P.copCocXlsxSpec({ year: 2026, rows: P.copCocRows(VX, 2026), nameOf: () => 'CL4', by: 'x', date: '2026-12-23', appVersion: 'x' });
console.log('\n== Formatos en Excel ==');
ok('OBFCM: decisión con fórmula y tabla completa (n = 3 a 16)', S1.sheets[0].cells.some(c => c.v === 'CONCORDANTE' && /^IF\(G/.test(c.f)) && S1.sheets[0].cells.filter(c => c.c === 11 && c.r >= 7).length === 14);
ok('respaldo: seis ensayos con su estado y su motivo', S2.sheets[0].cells.filter(c => c.c === 24 && c.r >= 7).map(c => c.v).sort().join() === 'Comprobado,Comprobado,Comprobado,Falta el ICMS,No coincide,Sin coeficientes', S2.sheets[0].cells.filter(c => c.c === 24 && c.r >= 7).map(c => c.v));
{
    // Una prueba CERRADA que se compara con su archivo de VETS: de ahí sale con qué corrió el dinamómetro.
    const rec = P.vetsExtract(JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/vets-eu-wltp.json'))));
    const G = [['CO', 'g/km'], ['NOx', 'g/km']], vals = k => G.reduce((o, g) => (o[g[0]] = P.vetsGasValue(rec, g[0], g[1]) * k, o), {}), prof = { gases: G.map(g => ({ field: g[0], label: g[0], unit: g[1] })) };
    const cerrada = k => { const v = veh({ homolog: { f0: 102.5, f1: 0.147, f2: 0.03544, tm: 1507, mr: 43.2, co2Target: 129 } }, { targetA: 102.5, targetB: 0.147, targetC: 0.03544, etw: 1507 });
        v.testData.gasResults = { liberador: { values: vals(k) }, aprobador: { values: vals(k) } }; delete v.testData.vets; return v; };
    const con = (v, vin) => { v.testData.vetsValidation = P._vetsCompareRecord(v, rec, { at: '2026-12-23T10:00:00Z', fileName: 'x.xlsx' }, vin || { ok: true, status: 'ok' }, P.vetsCompareRows(v, rec, prof)); return v; };
    P.db.vehicles = [];
    const a = cerrada(1); ok('tecleó la TM como inercia: no cuenta', P.homoCocCheck(a).state === 'no-coincide');
    con(a);
    ok('comparada con VETS y todo coincide: manda lo que corrió el dinamómetro (1550.2 kg) y cuenta', P.homoCocCheck(a).ok && P.homoTestCoefs(a).source === 'vets' && P.homoTestCoefs(a).etw === 1550.2, P.homoCocCheck(a).text);
    ok('no cambió lo tecleado', a.testData.etw === 1507 && !a.testData.vets);
    ok('de ahí salen también PM/PN, OBFCM y el trazo', P.copVetsPmPn(a, 'PM') > 0 && P.copObfcmRows([a]).length === 1 && P.vetsEvidence(a).drive.iwr !== undefined && P.copTestUsable(a).usable);
    const b = con(cerrada(1.2)); ok('si un gas no coincide, no prueba nada', !b.testData.vetsValidation.allOk && !P.vetsEvidence(b) && !P.homoCocCheck(b).ok);
    ok('con el VIN en duda, tampoco', !P.vetsEvidence(con(cerrada(1), { ok: false, status: 'dudoso' })));
    P.db.vehicles = [a]; ok('ni si esa prueba ya respalda a otro vehículo', !P.vetsEvidence(con(cerrada(1))));
    a.testData.vetsValidation.data.drive.iwr = -3; ok('un trazo fuera de rango la saca del CoP', !P.copTestUsable(a).usable);
    ok('cabe: menos de 2 KB por vehículo', JSON.stringify(a.testData.vetsValidation).length < 2048, JSON.stringify(a.testData.vetsValidation).length);
}
{
    const f = P.copCocRows([veh({ homolog: null }, { failure: { verdict: 'valida' } }), veh()], 2026), falla = f.find(r => r.failed);
    ok('una falla válida sin respaldo se señala: no se esconde detrás del archivo que falta', f.filter(r => r.failed).length === 1 && falla.coc.state === 'sin-icms');
}
let soffice = ''; try { soffice = execFileSync('which', ['soffice']).toString().trim(); } catch (e) {}
if (!soffice) console.log('  (sin LibreOffice: se omite el recálculo)');
else {
    const unzip = buf => { const o = {}; let p = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6])), k = buf.readUInt16LE(p + 10), q = buf.readUInt32LE(p + 16);
        while (k--) { const m = buf.readUInt16LE(q + 10), cs = buf.readUInt32LE(q + 20), nl = buf.readUInt16LE(q + 28), xl = buf.readUInt16LE(q + 30), cl = buf.readUInt16LE(q + 32), lo = buf.readUInt32LE(q + 42), nm = buf.slice(q + 46, q + 46 + nl).toString();
            const st = lo + 30 + buf.readUInt16LE(lo + 26) + buf.readUInt16LE(lo + 28), d = buf.slice(st, st + cs); o[nm] = (m ? zlib.inflateRawSync(d) : d).toString('utf8'); q += 46 + nl + xl + cl; } return o; };
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'copeu-')), prof = path.join(dir, 'prof');
    fs.mkdirSync(path.join(prof, 'user'), { recursive: true });
    fs.writeFileSync(path.join(prof, 'user', 'registrymodifications.xcu'), '<?xml version="1.0" encoding="UTF-8"?><oor:items xmlns:oor="http://openoffice.org/2001/registry" xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><item oor:path="/org.openoffice.Office.Calc/Formula/Load"><prop oor:name="OOXMLRecalcMode" oor:op="fuse"><value>0</value></prop></item></oor:items>');
    [['obfcm', S1], ['coc', S2]].forEach(([k, spec]) => fs.writeFileSync(path.join(dir, k + '.xlsx'), Buffer.from(P.xwBuild(spec))));
    execFileSync(soffice, ['-env:UserInstallation=file://' + prof, '--headless', '--convert-to', 'xlsx:Calc MS Excel 2007 XML', '--outdir', path.join(dir, 'out'), path.join(dir, 'obfcm.xlsx'), path.join(dir, 'coc.xlsx')], { stdio: 'pipe', timeout: 90000 });
    [['obfcm', S1], ['coc', S2]].forEach(([k, spec]) => {
        const f = unzip(fs.readFileSync(path.join(dir, 'out', k + '.xlsx'))), xml = f['xl/worksheets/sheet1.xml'], bad = []; let c0 = 0;
        const strs = ((f['xl/sharedStrings.xml'] || '').match(/<si>[\s\S]*?<\/si>/g) || []).map(x => x.replace(/<[^>]+>/g, ''));
        spec.sheets[0].cells.filter(c => c.f).forEach(c => {
            const a1 = P.xwRef(c.r, c.c), m = new RegExp('<c r="' + a1 + '"([^>]*)>([\\s\\S]*?)</c>').exec(xml); c0++;
            if (!m) return bad.push(a1 + ' falta');
            const v = (/<v>([\s\S]*?)<\/v>/.exec(m[2]) || [])[1], got = /t="s"/.test(m[1]) ? strs[+v] : v;
            if (typeof c.v === 'number' ? !near(parseFloat(got), c.v, 1e-9) : got !== String(c.v)) bad.push(a1 + ' LibreOffice=' + got + ' app=' + c.v);
        });
        ok('LibreOffice recalcula ' + k + ' igual que la app (' + c0 + ' fórmulas)', !bad.length && c0 >= 15, bad.slice(0, 4));
    });
    fs.rmSync(dir, { recursive: true, force: true });
}
console.log('\n' + pasaron + ' pasaron, ' + fallaron + ' fallaron');
if (fallaron) process.exit(1);
