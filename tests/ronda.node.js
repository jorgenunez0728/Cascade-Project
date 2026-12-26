// [3.45.0] La ronda de lecturas sobre el mapa: qué se lee, qué se ofrece con un toque, cuándo avanza solo
// y dónde se para la cámara. Y del laboratorio: qué unidad puede llegar a un lugar.
const fs = require('fs'), path = require('path'), vm = require('vm');
const REPO = path.resolve(__dirname, '..');
let pasaron = 0, fallaron = 0;
const ok = (n, c, d) => { c ? pasaron++ : fallaron++; console.log((c ? '  ok   ' : '  FALLA ') + n + (c || d === undefined ? '' : ' → ' + d)); };
const nada = () => {};
const ctx = {
    console, Date, Math, JSON, Object, Array, String, Number, parseFloat, parseInt, isFinite, isNaN, setTimeout: nada, clearTimeout: nada,
    localStorage: { getItem: () => null, setItem: nada, removeItem: nada },
    document: { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], addEventListener: nada },
    window: { addEventListener: nada, innerWidth: 1200 }, navigator: {},
    safeParse: (k, d) => d, localToday: () => '2026-12-26', escapeHtml: s => String(s), showToast: nada, auditLog: nada, authRequire: () => true,
    CASCADE_TOOLTIPS: {}, HELP_TABS: {}, debounce: f => f, stampRevisions: nada, uiPref: () => undefined, tokenColor: () => '#000',
    db: { vehicles: [] }
};
ctx.globalThis = ctx;
vm.createContext(ctx);
for (const f of ['inventory', 'cuarto', 'sitio', 'ronda', 'hoja']) vm.runInContext(fs.readFileSync(path.join(REPO, 'js', f + '.js'), 'utf8'), ctx, { filename: f + '.js' });
const ev = c => vm.runInContext(c, ctx);

console.log('\n== Qué se lee a diario ==');
const wall = ctx.invWallZoneIds();
ok('las paredes salen del plano', wall.includes('A') && wall.includes('C') && !wall.includes('E'), wall.join());
ok('en uso → sí', ctx.invReadsDaily({ status: 'In use', zone: 'E03' }, wall));
ok('en una pared con tablero, aunque diga almacén → sí', ctx.invReadsDaily({ status: 'Stock', zone: 'C04' }, wall));
ok('guardado en un buffer → no', !ctx.invReadsDaily({ status: 'Stock', zone: 'E03' }, wall));
ok('vacío → no, ni en la pared', !ctx.invReadsDaily({ status: 'Empty', zone: 'A01' }, wall));
ok('tambo abierto → sí; vacío → no', ctx.invFuelReadsDaily({ fuelStatus: 'Abierto' }) && !ctx.invFuelReadsDaily({ fuelStatus: 'Vacío' }));
ok('tambo cerrado y lleno → no', !ctx.invFuelReadsDaily({ fuelStatus: 'Cerrado', capacity: 200, currentLevel: 200, readings: [{ date: '2026-12-01', level: 200 }] }));
ok('tambo cerrado a medias → sí', ctx.invFuelReadsDaily({ fuelStatus: 'Cerrado', capacity: 200, currentLevel: 90, readings: [{ date: '2026-12-01', level: 90 }] }));

ev(`invState.gases = [
  { id: 'u1', status: 'In use', zone: 'B01', readings: [] }, { id: 'u2', status: 'In use', zone: 'A02', readings: [] },
  { id: 's1', status: 'Stock', zone: 'E01', readings: [{ date: '2026-12-20', psi: 2000 }] },
  { id: 's2', status: 'Stock', zone: 'E02', readings: [{ date: '2026-11-20', psi: 2000 }] },
  { id: 's3', status: 'Spare', zone: 'F02', readings: [{ date: '2026-12-25', psi: 2000, auto: true }] },
  { id: 'v1', status: 'Empty', zone: 'A03', readings: [] }]; invState.fuelTanks = [];`);
ok('la ronda diaria son los conectados, en el orden de la caminata', ev(`invRoundItems('diario').map(function(x){return x.id}).join()`) === 'u2,u1');
ok('el almacén va aparte', ev(`invRoundItems('almacen').map(function(x){return x.id}).join()`) === 's1,s2,s3');
ok('sin alcance: todo lo que no está vacío', ev(`invRoundItems().length`) === 5);
ok('almacén por releer: 21 días o más, o sin lectura de una persona', ev(`invStorageToRead(invState.gases, '2026-12-26', INV_ROUND_STORAGE_DAYS).map(function(g){return g.id}).join()`) === 's2,s3');
ok('se pide antes de que la Lista de consumibles lo suelte', ev('INV_ROUND_STORAGE_DAYS') < +/INV_CONS_STALE_DAYS = (\d+)/.exec(fs.readFileSync(path.join(REPO, 'js/conslist.js'), 'utf8'))[1]);
const st = ev('invReadingStatusToday()');
ok('HOY cuenta los mismos', st.inUseTotal === 2, JSON.stringify(st));

console.log('\n== Un toque: última y escalones ==');
const q = l => Array.from(ctx.invRoundQuickValues(l)).join();
ok('de 50 en 50, como se leen los manómetros', q(1850) === '1850,1800,1750' && q(900) === '900,850,800');
ok('una última que no cae en el escalón: baja al siguiente', q(1837) === '1837,1800,1750');
ok('nunca ofrece cero ni negativos', q(50) === '50' && q(100) === '100,50');
ok('sin última lectura no ofrece nada', q('') === '' && q(0) === '');

console.log('\n== Avanzar solo ==');
const a = ctx.invRoundAutoReady;
ok('mismas cifras, poco menos → sí', a('1800', 1850, null));
ok('igual → sí', a('1850', 1850, null));
ok('a medio escribir → no', !a('180', 1850, null));
ok('subió → no', !a('1900', 1850, null));
ok('cayó más de 25 % → no', !a('1300', 1850, null));
ok('con aviso → no', !a('1800', 1850, 'aviso'));
ok('sin última, o última de dos cifras → no', !a('1800', '', null) && !a('80', 90, null));
ok('950 → "200" espera (podría venir un 0)', !a('200', 950, null));

console.log('\n== La cámara ==');
ev(`invState.gases = ['C01','C02','C03','C12'].map(function(z, i) { return { id: 'g' + i, zone: z, status: 'In use', readings: [] }; });`);
const L = ev('INV_ROOM_LAYOUT'), sc = ev(`invRoomScene(INV_ROOM_LAYOUT, [{ id: 'A', slots: 12 }, { id: 'C', slots: 12 }], invState.gases)`);
const V = { w: 427, h: 300 }, v0 = ctx.invRoundView(L, sc, 'g0', V), v3 = ctx.invRoundView(L, sc, 'g3', V);
ok('de frente a la pared', v0 && v0.az === L.zones.C.face && v0.zone === 'C' && v0.code === 'C01');
const C = ctx.invRoomCenter(L);
const enPantalla = (v, id) => { const s = sc.slots.find(x => x.gasId === id), p = ctx.invRoomProject(s.x, s.y, 0, v, C), c = ctx.invRoomProject(v.wx, v.wy, 0, v, C);
    return { x: (p.x - c.x - v.ox) * v.ppu + V.w / 2, y: (p.y - c.y - v.oy) * v.ppu + V.h / 2 }; };
for (const [v, id] of [[v0, 'g0'], [v3, 'g3']]) { const p = enPantalla(v, id); ok(id + ' se ve completo, con lugar para su número', p.x > 20 && p.x < V.w - 20 && p.y > 100 && p.y <= V.h - 50, JSON.stringify(p)); }
ok('misma pared, mismo acercamiento (solo se desliza)', v0.ppu === v3.ppu && v0.az === v3.az);
const chico = ctx.invRoundView(L, sc, 'g1', { w: 360, h: 150 });
ok('en una pantalla chica tampoco se corta el número', (() => { const s = sc.slots.find(x => x.gasId === 'g1'), p = ctx.invRoomProject(s.x, s.y, 0, chico, C), c = ctx.invRoomProject(chico.wx, chico.wy, 0, chico, C); return (p.y - c.y - chico.oy) * chico.ppu + 75 <= 150 - 50; })());
ok('sin lugar en el plano → null', ctx.invRoundView(L, sc, 'nadie', V) === null);
const mid = ctx.invRoundViewLerp({ az: 350, el: 10, wx: 0, wy: 0, ox: 0, oy: 0, ppu: 1 }, { az: 10, el: 20, wx: 2, wy: 2, ox: 0, oy: 0, ppu: 3, zone: 'A' }, 0.5);
ok('gira por el camino corto', mid.az === 360 && mid.ppu === 2);

console.log('\n== Dibujo ==');
const svg = (o) => ev('invRoomSceneSVG')(sc, { az: 0, el: 12, zoom: 1, panX: 0, panY: 0 }, { g0: { tone: 'ok', pct: 50, short: 'CO', check: true } }, Object.assign({ layout: L }, o)).svg;
ok('ids propios por dibujo', /id="rm-g-metal-x"/.test(svg({ uid: '-x' })) && !/url\(#rm-g-metal\)/.test(svg({ uid: '-x' })) && /url\(#rm-floor-clip-x\)/.test(svg({ uid: '-x' })));
const solo = ev('invRoomSceneSVG')(ev(`invRoomScene(INV_ROOM_LAYOUT, [{ id: 'A', slots: 12 }, { id: 'C', slots: 12 }], [{id:'a',zone:'A01',status:'In use'},{id:'c',zone:'C01',status:'In use'}])`), { az: 0, el: 12, zoom: 1, panX: 0, panY: 0 }, {}, { layout: L, only: 'C', focus: 'C' }).svg;
ok('`only`: nada de las otras zonas', /data-gas-id="c"/.test(solo) && !/data-gas-id="a"/.test(solo) && !/rm-chip /.test(solo));
ok('lo leído lleva palomita', (svg({}).match(/class="rm-check"/g) || []).length === 1);
const D = ctx.invRoomDeclutter, B = (x, pri, extra) => Object.assign({ s: 's' + pri, d: 0, pri, box: [x, 0, x + 10, 10] }, extra);
ok('etiquetas: gana la importante; lo que no se encima se queda', D([B(0, 1), B(5, 9), B(30, 1)]).map(x => x.s).join() === 's9,s1');
ok('etiquetas: la que tiene a dónde correrse se corre', D([B(0, 9), B(5, 5, { tries: [{ box: [5, 20, 15, 30], s: () => 'movida' }] })]).map(x => x.s).join() === 's9,movida');
ok('sin caja nunca se esconde', D([{ s: 'x', d: 0 }, B(0, 1)]).length === 2);

console.log('\n== Qué unidad puede llegar a un lugar ==');
const veh = [{ id: 1, vin: 'KNA000001', status: 'registered', registeredAt: '2026-12-01', config: { Modelo: 'K4' } },
             { id: 2, vin: 'KNA000002', status: 'registered', registeredAt: '2026-12-20', config: { Modelo: 'K3' } },
             { id: 3, vin: 'KNA000003', status: 'soaking', site: { spot: 'c1' }, config: {} }, { id: 4, vin: 'KNA000004', status: 'archived', config: {} }];
const modelo = ctx.siteSpotsModel(veh, []);
const cand = Array.from(ctx.siteSpotCandidates(veh, modelo, [{ id: 'm1', vin: 'KNA000009', name: 'Master EU', spot: 'p1' }, { id: 'm2', vin: 'KNA000003', spot: 'p2' }])).map(c => c.key).join();
ok('sin lugar primero (la más nueva), luego las que están en otro lado, luego los Master de afuera', cand === 'veh:2,veh:1,veh:3,master:m1', cand);

console.log('\n== La hoja de la semana ==');
const F = ev('INV_SHEET_ROWS');
ok('28 renglones, sin repetir', F.length === 28 && new Set(F.map(r => r.f + r.c)).size === 28);
const tipos = ev('INV_GAS_TYPES_SEED').flatMap(t => t.concs.map(c => ({ formula: t.formula, concNominal: c })));
ok('cada tipo de cilindro que compra el laboratorio tiene su renglón', tipos.length === 28 && tipos.every(g => ctx.invSheetRow(g)), tipos.filter(g => !ctx.invSheetRow(g)).map(g => g.formula).join());
const f1 = ctx.invSheetRow({ formula: 'C3H8/Air', concNominal: '16.66 ppm' });
ok('el propano se llama como en la hoja (ppm de carbono)', f1.gas === 'C3H8/AIR' && f1.ppm === '50');
ok('lo que la hoja no trae no se inventa', ctx.invSheetRow({ formula: 'NH3/N2', concNominal: '3 ppm' }) === null);
const gs = [{ id: 'z', formula: 'CO/N2', concNominal: '50 ppm', zone: 'C02', status: 'In use', sheetNotes: { '2026-12-21': { text: 'cambiado' } },
              readings: [{ date: '2026-12-21', psi: 400, shift: 'am', by: 'Ana' }, { date: '2026-12-22', psi: 1400, shift: 'am', by: 'Beto' }, { date: '2026-12-22', psi: 9, auto: true }] },
            { id: 'y', formula: 'CH4/Air', concNominal: '20 ppm', zone: 'A01', status: 'In use', readings: [] },
            { id: 'x', formula: 'CH4/Air', concNominal: '20 ppm', zone: 'E01', status: 'Stock', readings: [{ date: '2026-12-01', psi: 2000 }] },
            { id: 'w', formula: 'CH4/Air', concNominal: '20 ppm', zone: '', status: 'Empty', readings: [{ date: '2026-12-21', psi: 100 }] },
            { id: 'n', formula: 'NH3/N2', concNominal: '3 ppm', zone: 'D02', status: 'In use', readings: [] }];
const hm = ctx.invSheetModel(gs, '2026-12-21', { today: '2026-12-22', daily: g => ctx.invReadsDaily(g, wall), warn: ctx.invReadingWarning });
const fila = id => hm.rows.find(r => r.id === id);
ok('de lunes a viernes, dos lecturas por día', hm.days.join() === '2026-12-21,2026-12-22,2026-12-23,2026-12-24,2026-12-25' && fila('z').cells.length === 10);
ok('salen todos los renglones de la hoja y, al final, lo que no trae', new Set(hm.rows.map(r => r.n)).size === 29 && hm.rows[hm.rows.length - 1].id === 'n');
ok('el cilindro que se cambió a media semana conserva su renglón; el guardado no sale', fila('w') && hm.rows.indexOf(fila('y')) < hm.rows.indexOf(fila('w')) && !fila('x'));
ok('la automática no llena la hoja', fila('z').cells.map(c => c.psi).join() === '400,,1400,,,,,,,');
ok('un dígito que faltó se marca', !!fila('z').cells[2].warn && hm.warns === 1);
ok('cuenta solo lo que ya tocaba leer, de los conectados', hm.due === 12 && hm.filled === 2, hm.due + '/' + hm.filled);
ok('los días que faltan no se capturan', fila('z').cells[4].future && !fila('z').cells[3].future);
ctx.escapeHtml = t => String(t).replace(/</g, '&lt;');
const imp = ctx.invSheetPrintHTML(hm);
ok('la impresión trae título, semana, comentario y quién tomó', /LECTURA DE GASES DEL LABORATORIO DE EMISIONES/.test(imp) && /21–25/.test(imp) && /cambiado/.test(imp) && /Ana, Beto/.test(imp) && !/var\(--/.test(imp));

console.log('\n' + pasaron + ' pasaron, ' + fallaron + ' fallaron');
process.exitCode = fallaron ? 1 : 0;
