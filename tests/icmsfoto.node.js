// ╔══════════════════════════════════════════════════════════════════════╗
// ║  3.42.0 — ICMS por foto: la energía del ciclo decide si se leyó bien   ║
// ╚══════════════════════════════════════════════════════════════════════╝
// La cuenta se fija contra el Excel real del ICMS (tests/fixtures/icms) y contra una pantalla real
// (solo sus números). La lectura de la imagen se prueba en el navegador: tests/v3420.e2e.js.
const vm = require('vm'), fs = require('fs'), path = require('path');
const P = vm.createContext({ console });
const src = f => fs.readFileSync(path.join(__dirname, '..', 'js', f), 'utf8');
vm.runInContext(src('icmsfoto.js'), P, { filename: 'icmsfoto.js' });
const ho = src('homolog.js'), fn = n => { const i = ho.indexOf('function ' + n + '('); const j = ho.indexOf('\n}', i) + 2; vm.runInContext(ho.slice(i, j), P); };
['_homoNorm', 'homoRowKey', 'homoFichaFromIcms', '_homoCatalogUpsert', 'homoIsEurope', '_homoNum', 'homoWltpInertia', 'homoDynoFor'].forEach(fn);
let n = 0, bad = 0;
const ok = (name, c, d) => { n++; if (!c) { bad++; console.log('  FALLA  ' + name + (d === undefined ? '' : '  → ' + JSON.stringify(d))); } };
const near = (a, b, t) => Math.abs(a - b) <= t;

// ── La traza y la energía ──
const tr = P.icmsWltcTrace();
ok('la traza trae 1 801 segundos y 131.3 km/h de máxima', tr.length === 1801 && Math.max(...tr) === 131.3);
const km = [0, 0, 0, 0]; let p = 0;
for (let i = 1; i < tr.length; i++) { if (i > [589, 1022, 1477, 1800][p]) p++; km[p] += (tr[i] + tr[i - 1]) / 7200; }
ok('distancia por fase: 3.095, 4.756, 7.162 y 8.254 km (UN R154)', km.every((k, i) => near(k, [3.095, 4.756, 7.162, 8.254][i], 0.001)), km);
const XL = { f0: '102.5', f1: '0.147', f2: '0.03331', tm: '1506', e: { low: '1236', mid: '2100', high: '3089', xhigh: '4829', comb: '11254' } };
const SC = { f0: '175.7', f1: '0.029', f2: '0.036', tm: '1664', e: { low: '1469', mid: '2502', high: '3693', xhigh: '5601', comb: '13266' } };
const e1 = P.icmsCycleEnergy(102.5, 0.147, 0.03331, 1506), e2 = P.icmsCycleEnergy(175.7, 0.029, 0.036, 1664);
ok('reproduce la energía del Excel real', near(e1.low, 1236, 0.5) && near(e1.mid, 2100, 0.5) && near(e1.high, 3089, 1) && near(e1.xhigh, 4829, 1.5) && near(e1.comb, 11254, 3), e1);
ok('reproduce la energía de la pantalla real', near(e2.low, 1469, 1) && near(e2.mid, 2502, 1) && near(e2.high, 3693, 1) && near(e2.xhigh, 5601, 1) && near(e2.comb, 13266, 1), e2);

// ── La comprobación ──
ok('los dos cuadran', P.icmsEnergyCheck(XL).state === 'ok' && P.icmsEnergyCheck(SC).state === 'ok');
ok('f2 se queda como está si ya es exacto', P.icmsEnergyCheck(SC).f2 === 0.036 && !P.icmsEnergyCheck(SC).f2Solved);
const r3 = P.icmsEnergyCheck({ ...XL, f2: '0.033' });
ok('f2 redondeado a 3 decimales: recupera los que faltan', r3.state === 'ok' && r3.f2Solved && near(r3.f2, 0.03331, 0.00004), r3);
ok('sin un dato, falta (no "mal")', P.icmsEnergyCheck({ ...SC, f1: '' }).state === 'falta' && P.icmsEnergyCheck({ ...SC, f1: '' }).missing.join() === 'f1');
ok('con el combinado basta con 3 fases', P.icmsEnergyCheck({ ...SC, e: { ...SC.e, mid: '' } }).state === 'ok');
ok('con menos no alcanza', P.icmsEnergyCheck({ ...SC, e: { comb: '13266', low: '1469', mid: '2502' } }).state === 'falta');
ok('la TM sola en lugar de TM + MR… no pasa por otra', P.icmsEnergyCheck({ ...SC, tm: '1710' }).state === 'no');
ok('los coeficientes NEDC no pasan por WLTP', P.icmsEnergyCheck({ ...XL, f0: '88.9', f1: '0.145', f2: '0.0328', tm: '1440' }).state === 'no');

// Todo error de UN dígito: o se detecta, o mueve la resistencia menos que la tolerancia del COC (0.5 %).
[SC, XL].forEach((r, q) => {
    const F = (a, b, c, v) => a + b * v + c * v * v; let total = 0, pasan = 0, peor = 0, tmMal = 0;
    ['f0', 'f1', 'f2', 'tm'].forEach(k => [...r[k]].forEach((ch, i) => { if (ch === '.') return; for (let d = 0; d < 10; d++) {
        if (String(d) === ch) continue;
        const t = { ...r, [k]: r[k].slice(0, i) + d + r[k].slice(i + 1) }, c = P.icmsEnergyCheck(t); total++;
        if (c.state !== 'ok') continue;
        pasan++; if (k === 'tm' && Math.abs(t.tm - r.tm) > 2) tmMal++;
        for (let v = 20; v <= 130; v += 10) peor = Math.max(peor, Math.abs(F(+t.f0, +t.f1, c.f2, v) / F(+r.f0, +r.f1, +r.f2, v) - 1) * 100);
    } }));
    ok('un dígito mal leído nunca mueve la resistencia más de 0.4 % (' + (q ? 'Excel' : 'pantalla') + ': ' + (total - pasan) + ' de ' + total + ' detectados)', peor < 0.4 && total - pasan >= total * 0.8 && tmMal === 0, { peor, pasan, tmMal });
});
const s1 = P.icmsSuggest({ ...SC, f0: '115.7' });
ok('dice cuál dato cierra la cuenta', s1.length === 1 && s1[0].key === 'f0' && near(+s1[0].value, 175.7, 0.2), s1);
const s2 = P.icmsSuggest({ ...XL, f2: '0.033', tm: '1806' });
ok('también con f2 redondeado', s2.some(x => x.key === 'tm' && near(+x.value, 1506, 2)), s2);
const s3 = P.icmsSuggest({ ...SC, e: { ...SC.e, mid: '2562' } });
ok('y si lo mal leído es una energía', s3.some(x => x.key === 'e.mid' && x.value === '2502'), s3);
ok('MR = 3 % de (CVW + 100): el Excel y la pantalla', P.icmsMrCheck('43.2', '1,340') === true && P.icmsMrCheck('46.5', '1,450') === true && P.icmsMrCheck('16.5', '1450') === false && P.icmsMrCheck('46.5', '') === null);
ok('CO₂ combinado = promedio de las fases', P.icmsCo2Check({ low: 171, mid: 127, high: 109, xhigh: 133, comb: 129 }) === true && P.icmsCo2Check({ low: 207, mid: 156, high: 139, xhigh: 165, comb: 161 }) === true && P.icmsCo2Check({ low: 207, mid: 156, high: 139, xhigh: 165, comb: 181 }) === false);

// ── Lo que se lee de una celda ──
ok('pone el punto que el lector perdió', P.icmsCellValues('f0', '1757')[0] === '175.7' && P.icmsCellValues('f1', '0029')[0] === '0.029' && P.icmsCellValues('mr', '465')[0] === '46.5' && P.icmsCellValues('fc', '71')[0] === '7.1');
ok('miles con coma o con punto', P.icmsCellValues('tm', '1.664')[0] === '1664' && P.icmsCellValues('n.comb', '13,266')[0] === '13266');
ok('f2 con 5 decimales', P.icmsCellValues('f2', '0.03331')[0] === '0.03331' && P.icmsCellValues('f2', '003331')[0] === '0.03331');
ok('la Work Order se corrige por posición', P.icmsShape('workOrder', '£2607B021C31A 8') === 'E2607B021C31A' && P.icmsShape('workOrder', 'E26O7B02IC3IA') === 'E2607B021C31A' && P.icmsShape('workOrder', '26070002') === '');
ok('variante y versión', P.icmsShape('variant', 'C5P21') === 'C5P21' && P.icmsShape('version', 'OTZEII') === '' && P.icmsShape('version', 'D62A1I') === 'D62A11');

// ── De los votos a la ficha ──
const V = (o) => { const r = {}; Object.keys(o).forEach(k => { r[k] = {}; [].concat(o[k]).forEach((v, i) => { r[k][v] = 100 - 20 * i; }); }); return r; };
const votos = V({ wo: 'E2607B021C31A', variant: 'C5P21', version: 'D62A11', cvw: '1450', mr: ['16.5', '46.5'], f0: ['115.7', '175.7'], f1: '0.029', f2: ['0.038', '0.036'], tm: '1664',
    'e.low': '1469', 'e.mid': ['2562', '2502'], 'e.high': '3693', 'e.xhigh': '5601', 'e.comb': '13266', 'co2.low': '207', 'co2.mid': '156', 'co2.high': ['189', '139'], 'co2.xhigh': '165', 'co2.comb': '161', 'fc.comb': '7.1' });
const R = P.icmsResolveCells(votos), v0 = P.icmsReview(R.rec, R.doubt);
ok('entre varias lecturas, la física escoge la buena', R.rec.f0 === '175.7' && R.rec.f2 === '0.036' && R.rec['e.mid'] === '2502' && R.rec.mr === '46.5' && R.rec['co2.high'] === '139', R.rec);
ok('y queda lista para usarse', v0.ready && v0.withCo2 && v0.why === '', v0);
const dud = P.icmsResolveCells({ ...votos, wo: { E2607B001C31A: 60, E2607B021C31A: 50 } });
ok('si el lector dudó en la Work Order, no se usa sin que alguien elija', dud.doubt.workOrder.length === 2 && !P.icmsReview(dud.rec, dud.doubt).ready);
const sinCo2 = { ...R.rec }; ['low', 'mid', 'high', 'xhigh', 'comb'].forEach(k => { sinCo2['co2.' + k] = ''; });
ok('sin CO₂ se puede usar (para probar no hace falta) y se dice', P.icmsReview(sinCo2, {}).ready && !P.icmsReview(sinCo2, {}).withCo2);
ok('con el CO₂ a medias no', !P.icmsReview({ ...sinCo2, 'co2.comb': '161' }, {}).ready);
ok('si no cuadra no se usa, y dice qué comparar', !P.icmsReview({ ...R.rec, f0: '115.7' }, {}).ready && /dígito/.test(P.icmsReview({ ...R.rec, f0: '115.7' }, {}).why));
ok('MR sin CVW no se da por buena', !P.icmsReview({ ...R.rec, cvw: '' }, {}).ready);
ok('tecleado vacío: falta, no error', P.icmsReview(P.icmsResolveCells({}).rec, {}).dyno.state === 'falta');

const row = P.icmsRowFromRec(R.rec, 'foto', null);
ok('sale con la forma del Excel', row.workOrder === 'E2607B021C31A' && row.f0 === 175.7 && row.f2 === 0.036 && row.tm === 1664 && row.mr === 46.5 && row.co2Combined === 161 && row.fcCombined === 7.1 && row.photo.e.comb === 13266 && row.photo.via === 'foto', row);
ok('lo que no cuadra no produce registro', P.icmsRowFromRec({ ...R.rec, tm: '1064' }, 'foto', null) === null);
const xrec = { ...R.rec, f0: '102.5', f1: '0.147', f2: '0.033', tm: '1506', mr: '43.2', cvw: '1340', workOrder: 'E2608A135C02A' }; Object.keys(XL.e).forEach(k => { xrec['e.' + k] = XL.e[k]; });
const cat = { workOrder: 'E2608A135C02A', mcCode: '8GS6K5G17', f0: 102.5, f1: 0.147, f2: 0.03331, tm: 1506, mr: 43.2, co2Combined: 129, fcCombined: 5.7 };
const cr = P.icmsRowFromRec(xrec, 'foto', cat);
ok('si esa Work Order ya se cargó con su Excel, mandan sus decimales y su MC code', cr.f2 === 0.03331 && cr.mcCode === '8GS6K5G17' && cr.co2Combined === 129, cr);
ok('salvo que no sea la misma', P.icmsRowFromRec(xrec, 'foto', { ...cat, f0: 113.7 }).mcCode === '');

const f = P.homoFichaFromIcms(row, { fileName: 'Foto', by: 'Ana', at: 'x' });
ok('la ficha dice que salió de una foto y guarda con qué se comprobó', f.source === 'icms-foto' && f.photo.e.low === 1469 && f.co2Target === 161);
ok('la del Excel sigue igual', P.homoFichaFromIcms(cat, {}).source === 'icms' && !('photo' in P.homoFichaFromIcms(cat, {})));
vm.runInContext('var homoState = { catalog: [] };', P);
P._homoCatalogUpsert([cat], 'a', '1'); P._homoCatalogUpsert([{ ...row, workOrder: cat.workOrder, f2: 0.0333, variant: 'B5P12' }], 'a', '2');
let c0 = vm.runInContext('homoState.catalog[0]', P);
ok('la foto no pisa el catálogo que vino del Excel; solo completa', c0.f2 === 0.03331 && c0.variant === 'B5P12' && !c0.photo, c0);
P._homoCatalogUpsert([row], 'a', '3'); P._homoCatalogUpsert([{ workOrder: row.workOrder, f2: 0.03601, mcCode: 'X1' }], 'a', '4');
c0 = vm.runInContext('homoState.catalog[1]', P);
ok('y el Excel sí manda sobre la foto', c0.f2 === 0.03601 && c0.mcCode === 'X1' && !('photo' in c0), c0);

// ── Dos fotos de la misma unidad ──
ok('dos Work Order seguidas son dos unidades; un 0/1 dudoso puede ser la misma', !P.icmsSameWo('E2607B021C31A', 'E2607B022C31A') && !P.icmsSameWo('E2607B021C31A', 'E2608B021C31A') && P.icmsSameWo('E2607B021C31A', 'E2607B020C31A') && P.icmsSameWo('', 'E2607B021C31A'));
const h1 = P.homoFichaFromIcms(P.icmsRowFromRec({ ...sinCo2 }, 'foto', null), {}), seg = P.icmsRecFromFicha(h1);
ok('una ficha sin CO₂ se retoma tal cual, y sigue cuadrando', seg.f0 === '175.7' && seg['e.comb'] === '13266' && seg['co2.comb'] === '' && P.icmsReview(seg, {}).ready && !P.icmsReview(seg, {}).withCo2, seg);
ok('una del Excel no trae con qué comprobarse: se empieza de cero', P.icmsRecFromFicha(P.homoFichaFromIcms(cat, {})) === null);

// ── La pantalla enderezada ──
const H = [1.05, 0.03, 0.12, -0.04, 1.02, 0.9, 0.02, 0.03];      // molde → foto: una perspectiva cualquiera
const W = []; Object.keys(P.ICMS_ANCHORS || vm.runInContext('ICMS_ANCHORS', P)).forEach(k => { vm.runInContext('ICMS_ANCHORS', P)[k].forEach(q => { const z = P.icmsProject(H, q[0], q[1]); W.push({ text: k, x: z[0] + (W.length % 3) - 1, y: z[1] + (W.length % 2) }); }); });
W.push({ text: 'Low', x: 40, y: 90 }, { text: 'High', x: 1500, y: 10 }, { text: 'MR', x: 300, y: 1200 });
const fit = P.icmsFitScreen(W);
const err = fit ? Math.max(...[[760, 0], [1000, 240], [1900, 320], [300, -670], [1650, -690]].map(q => { const a = P.icmsProject(H, q[0], q[1]), b = P.icmsProject(fit.toImage, q[0], q[1]); return Math.hypot(a[0] - b[0], a[1] - b[1]); })) : 99;
ok('encuentra la pantalla aunque haya letreros repetidos y palabras sueltas', err < 6, { err, inliers: fit && fit.inliers });
ok('una foto que no es del ICMS no se fuerza', P.icmsFitScreen([{ text: 'Hola', x: 1, y: 1 }, { text: 'High', x: 5, y: 9 }, { text: 'Low', x: 50, y: 90 }]) === null);

// ── VIN y dinamómetro ──
ok('reconoce el VIN si la foto alcanzó la búsqueda', P.icmsVinSeen(['VIN', 'KNA6BA1D5T1432873'], 'KNA6BA1D5T1432873') && P.icmsVinSeen(['432873'], 'KNA6BA1D5T1432873') && !P.icmsVinSeen(['13,266', '432874'], 'KNA6BA1D5T1432873'));
const veh = { config: { REGION: 'EUROPE' }, homolog: f }, d = P.homoDynoFor(veh);
ok('los números del dinamómetro: Target = f0/f1/f2, inercia = TM + MR', d.a === 175.7 && d.b === 0.029 && d.c === 0.036 && d.inertia === 1710.5, d);
ok('sin MR no hay números a medias', P.homoDynoFor({ ...veh, homolog: { ...f, mr: null } }) === null && P.homoDynoFor({ config: { REGION: 'MEXICO' }, homolog: f }) === null);

console.log('icmsfoto: ' + (n - bad) + '/' + n + (bad ? '  ✗' : '  ✓'));
process.exit(bad ? 1 : 0);
