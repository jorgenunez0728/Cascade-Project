// ╔══════════════════════════════════════════════════════════════════════╗
// ║  3.52.0 — Prueba de carga: dos años de laboratorio en Consumibles     ║
// ╚══════════════════════════════════════════════════════════════════════╝
// La ronda completa (23 cilindros, mañana y tarde, de lunes a viernes) y 6 pruebas por semana, con la
// app completa en varios equipos. Fija dos cosas: el documento compartido no crece sin fin, y nada de lo
// que se midió se pierde al pasar al archivo.
const M = require('./varios-equipos.js');
const { nube, plano, avanzar, equipo, ok, seccion } = M;

const N = 23, LIM = 1000000;
const BASE = `invState.gases = Array.from({ length: ${N} }, function(_, i) { return { id: 'g' + i, controlNo: 'C-' + i, gasType: 'CO/N2', formula: 'F' + (i % 14) + '/N2', concNominal: (i + 1) + ' ppm',
    lotNumber: 'L' + i, supplier: 'INFRA', validUntil: '2029-01-01', zone: 'A' + (i + 1), status: 'In use', readings: [] }; });
  invState.fuelTanks = [{ id: 'f1', name: 'Tambo 1', capacity: 200, unit: 'L', currentLevel: 200, regulation: 'EURO-5', fuelStatus: 'Abierto', legacyTotal: false, readings: [] }];
  invState.usageLog = []; invState.consHistory = []; invSave();
  __todo = { r: {}, u: 0 };                       // la copia de control: todo lo que se midió
  __modelo = invUpdateConsumptionModel;           // el modelo se recalcula una vez al mes: aquí no se mide
  invUpdateConsumptionModel = function() { return invState.consumption || { perType: {} }; };
  __mes = function(ym, tests) {
      var y = +ym.slice(0, 4), m = +ym.slice(5, 7), dias = new Date(Date.UTC(y, m, 0)).getUTCDate(), hoy = localToday, al = auditLog, po = fbPostGasReading, k = 0, cada = Math.floor(21 / tests * 10) / 10;
      auditLog = function() {}; fbPostGasReading = function() {}; __modelo();   // lo que se mide aquí es el dato, no la bitácora
      for (var d = 1; d <= dias; d++) {
          var iso = ym + '-' + String(d).padStart(2, '0'), wd = new Date(iso + 'T12:00:00Z').getUTCDay();
          if (wd === 0 || wd === 6) continue;
          localToday = function() { return iso; };
          ['am', 'pm'].forEach(function(sh) {
              invState.gases.forEach(function(g, i) {
                  var u = g.readings.length ? g.readings[g.readings.length - 1].psi : 2000, v = u < 260 ? 2100 : u - 3 - (i % 5);
                  invAddReading(g.id, v, { date: iso, shift: sh, silent: true, skipSave: true, by: 'Beto Técnico', source: 'ronda' });
                  __todo.r[g.id + '|' + iso + '|' + sh] = v;
              });
              if (sh === 'am' && k < tests && Math.floor(k * cada) <= d) { k++; __todo.u++;
                  invLogTestUsage({ vin: '3KPFT51B7TE' + (400000 + __todo.u), configCode: (k % 3 ? 'EURO-5 X' : 'NOM Y'), purpose: 'COP-Emisiones', testData: { preconditioning: { cycle: 'WLTC' } } }, { skipSave: true });
                  invState.usageLog[invState.usageLog.length - 1].timestamp = iso + 'T18:00:00.00' + (__todo.u % 10) + 'Z'; }
          });
      }
      localToday = hoy; auditLog = al; fbPostGasReading = po;
      invSave(); fbPush('inventory', invState, null, { delay: 400 });
  };`;

const mesDe = i => { const m = 2027 * 12 + i; return Math.floor(m / 12) + '-' + String(m % 12 + 1).padStart(2, '0'); };
const enero = Date.parse('2027-01-04T15:00:00Z');
const archivo = S => { const o = {}; Object.keys(S.docs).forEach(n => { const m = /\/invarchive\/(\d{4}-\d{2})-([gu])$/.exec(n); if (m) (o[m[1]] = o[m[1]] || {})[m[2]] = JSON.parse(plano(S.docs[n]).json); }); return o; };
const pesa = E => E.run(`fbModuleDocBytes('inventory', liveRaw('inventory'))`);
const huella = E => E.run(`stableStringify(liveShared('inventory', liveRaw('inventory')))`);
const fin = i => { M.reloj = Math.max(M.reloj, Date.parse(mesDe(i) + '-28T22:00:00Z')); };
async function lab(meses, equipos) {
    M.cola = []; M.reloj = enero;
    const S = nube(() => M.reloj), E = [];
    const A = equipo(S, 'A', null, { quien: 'Ana' }); A.run(BASE); A.sync('inventory'); await avanzar(8000); E.push(A);
    for (let i = 1; i < equipos; i++) { const B = equipo(S, 'BCD'[i - 1], null, { quien: 'Beto' }); B.sync('inventory'); await avanzar(8000); E.push(B); }
    for (let i = 0; i < meses; i++) { fin(i); A.run(`_arch.lastTry = 0; __mes('${mesDe(i)}', 25)`); await avanzar(20000); }
    return { S, E, A, B: E[1] };
}
/** Toda lectura de la copia de control está aquí o en el archivo, con su valor. */
function perdidas(S, A) {
    const ar = archivo(S), st = A.get('invState.gases'), todo = A.get('__todo.r'), hay = {};
    Object.keys(ar).forEach(ym => Object.keys(ar[ym].g || {}).forEach(id => ar[ym].g[id].r.forEach(r => { hay[id + '|' + r.date + '|' + (r.shift === 'pm' ? 'pm' : 'am')] = r.psi; })));
    st.forEach(g => g.readings.forEach(r => { if (!r.auto) hay[g.id + '|' + r.date + '|' + (r.shift === 'pm' ? 'pm' : 'am')] = r.psi; }));
    return Object.keys(todo).filter(k => hay[k] !== todo[k]).length;
}

(async () => {
    seccion('Dos años de laboratorio');
    {
        M.cola = []; M.reloj = enero;
        const S = nube(() => M.reloj);
        const A = equipo(S, 'A', null, { quien: 'Ana' }); A.run(BASE); A.sync('inventory'); await avanzar(8000);
        const B = equipo(S, 'B', null, { quien: 'Beto' }); B.sync('inventory'); await avanzar(8000);
        let max = 0, subidas = 0, lista = null;
        const medidas = [];
        for (let i = 0; i < 24; i++) {
            fin(i);
            A.run(`_arch.lastTry = 0; __mes('${mesDe(i)}', 25)`);
            max = Math.max(max, pesa(A));
            const antes = S.commits.length; await avanzar(20000); subidas = Math.max(subidas, S.commits.length - antes);
            medidas.push(Math.round(pesa(A) / 1024));
        }
        console.log('  KB del documento al cierre de cada mes: ' + medidas.join(' '));
        ok('en dos años el documento nunca pasa del 85 % del tope', max < LIM * 0.85, Math.round(max / 1024) + ' KB');
        ok('y deja de crecer: el mes 24 pesa menos de 1.25 veces lo del mes 13', medidas[23] < medidas[12] * 1.25, medidas);
        ok('ninguna de las ' + Object.keys(A.get('__todo.r')).length + ' lecturas se perdió', perdidas(S, A) === 0, perdidas(S, A));
        const ar = archivo(S), us = Object.keys(ar).reduce((s, k) => s + (ar[k].u || []).length, 0) + A.get('invState.usageLog').filter(u => !u.arch).length;
        ok('ni ninguna prueba (con sus cilindros)', us === A.get('__todo.u') && Object.values(ar).every(m => (m.u || []).every(u => u.cylinders.length === N)), us + ' / ' + A.get('__todo.u'));
        ok('ningún mes del archivo se acerca al tope', Object.values(ar).every(m => JSON.stringify(m.g || {}).length < 500000 && JSON.stringify(m.u || []).length < 500000));
        ok('los dos equipos quedan iguales', huella(A) === huella(B));
        ok('archivar un mes cuesta pocas escrituras', subidas <= 6, subidas);
        const c = S.commits.length; await avanzar(120000);
        ok('y después no hay ir y venir', S.commits.length === c, S.commits.slice(c));
        ok('nada quedó bloqueado por tamaño', !A.get('fbSync.sizeBlocked || {}').inventory);

        // Lo que se lee sale igual que con toda la historia.
        A.run(`__full = invState.gases.map(function(g) { return Object.assign({}, g, { readings: Object.keys(__todo.r).filter(function(k) { return k.indexOf(g.id + '|') === 0; }).map(function(k) { var p = k.split('|'); return { date: p[1], shift: p[2], psi: __todo.r[k] }; }).sort(invReadingCmp) }); });
               __lista = function(gs, y) { return invConsListModel({ year: y, today: '2028-12-28', history: [], gases: gs, reportLabel: invGasReportLabel }).rows.map(function(r) { return [r.label, r.cells, r.weeklyAvg]; }); };`);
        ok('la Lista de consumibles del año sale idéntica', A.run(`stableStringify(__lista(invState.gases, 2028)) === stableStringify(__lista(__full, 2028))`) === true);
        ok('el nivel de cada cilindro también', A.run(`invState.gases.every(function(g, i) { var a = invGasLevel(g), b = invGasLevel(__full[i]); return a.pct === b.pct && a.nominal === b.nominal && a.psi === b.psi; })`) === true);
        const rit = A.get(`invState.gases.map(function(g, i) { var f = Object.assign({}, __full[i], { readings: __full[i].readings.filter(function(r) { return r.date >= '2027-11-25'; }) }); return invGasBurnRate(g).weeklyPsi / invGasBurnRate(f).weeklyPsi; })`);
// Sale un poco arriba (la semana de una recarga no cuenta). Abajo, en cambio, avisaría tarde de comprar.
        ok('el ritmo del que sale "Comprar" nunca queda abajo del real, y arriba menos de 8 %', rit.every(x => x > 0.98 && x < 1.08), rit.map(x => +x.toFixed(3)));
        ok('sabe cuánto gasta cada tipo de prueba, aunque sea de meses atrás', A.run(`Object.keys(invCalcConsumptionRates().gas).length`) === 14);

        A.run(`var g0 = invState.gases[0]; g0.readings = g0.readings.filter(function(r) { return r.psi < 1000; }); g0.peak = { psi: 9999, key: '2027-02-10|am' };`);
        const p1 = A.run('invGasPeak(g0)'); A.run(`invAddReading('g0', 1500, { date: '2027-02-10', shift: 'am', silent: true, skipSave: true })`);
        ok('corregir la lectura que daba el tope corrige el tope', p1 === 9999 && A.run('invGasPeak(g0)') === 1500, A.run('invGasPeak(g0)'));

        // Abrir un mes viejo desde el otro equipo.
        await B.run(`invArchLoad('2027-03')`);
        const h = B.get(`(function() { _hoja.monday = '2027-03-08'; var m = _invSheetNow(); return { n: m.filled, due: m.due, falta: _hoja.missing.length }; })()`);
        ok('la hoja de marzo de 2027 se ve completa', h.n === N * 10 && h.falta === 0, h);
        ok('sin traerlo, dice qué falta', B.get(`(function() { _hoja.monday = '2027-05-10'; _invSheetNow(); return _hoja.missing; })()`).join() === '2027-05');
        ok('buscar por lote en todo el archivo', await B.run(`Promise.all(invState.archive.months.map(invArchLoad)).then(function() { _arch.traceAll = true; return invTraceByLot('L3').length; })`) === A.get('__todo.u'));
        B.run(`invState.usageLog.find(function(u) { return u.arch; }).vin = 'VINCORREGIDO'`);
        ok('un VIN corregido después manda sobre el archivado', B.run(`invTraceByVin('VINCORREGIDO').length`) === 1);
    }

    seccion('Dos equipos archivan a la vez');
    {
        const { S, A, B } = await lab(2, 2);
        fin(2); A.run(`_arch.lastTry = 1e15; __mes('${mesDe(2)}', 25)`); await avanzar(9000);
        A.run('invArchRun(2)'); B.run('invArchRun(2)'); await avanzar(20000);
        B.run('__todo = ' + JSON.stringify(A.get('__todo')));
        ok('no se pierde nada y quedan iguales', perdidas(S, B) === 0 && huella(A) === huella(B), [perdidas(S, B), huella(A) === huella(B)]);
        ok('cada mes, una sola vez cada lectura', Object.values(archivo(S)).every(m => Object.values(m.g).every(g => new Set(g.r.map(r => r.date + r.shift)).size === g.r.length)));
    }

    seccion('Se corta a medias');
    {
        const { S, A } = await lab(2, 1);
        fin(2); A.run(`_arch.lastTry = 1e15; __mes('${mesDe(2)}', 25)`); await avanzar(9000);
        const antes = A.get('invState.gases');
        A.disco.sinRed = true; A.run('invArchRun(2)'); await avanzar(5000);
        ok('sin red no se quita nada', JSON.stringify(A.get('invState.gases')) === JSON.stringify(antes));
        A.disco.sinRed = false; S.perderRespuesta = 1; A.run('invArchRun(2)'); await avanzar(5000);
        ok('si se pierde la respuesta, tampoco', JSON.stringify(A.get('invState.gases')) === JSON.stringify(antes));
        A.run('invArchRun(2)'); await avanzar(9000);
        ok('al siguiente intento sí archiva, sin repetir', A.get('invState.archive.months').join() === '2027-01' && perdidas(S, A) === 0, A.get('invState.archive'));
        // Alguien corrige una lectura mientras se archiva.
        fin(3); A.run(`_arch.lastTry = 1e15; __mes('${mesDe(3)}', 25)`); await avanzar(9000);
        S.antesDeCommit = () => { A.run(`invAddReading('g0', 1111, { date: '2027-02-10', shift: 'am', silent: true }); __todo.r['g0|2027-02-10|am'] = 1111;`); };
        A.run('invArchRun(2)'); await avanzar(9000);
        ok('una corrección hecha en ese instante no se pierde', perdidas(S, A) === 0 && A.get(`invFindReadingOn(invState.gases[0], '2027-02-10', 'am')`).psi === 1111);
        A.run('invArchRun(2)'); await avanzar(9000);
        ok('y en la siguiente vuelta corrige el archivo', archivo(S)['2027-02'].g.g0.r.find(r => r.date === '2027-02-10' && r.shift === 'am').psi === 1111);
    }

    seccion('El documento ya no cabe cuando llega la actualización');
    {
        M.cola = []; M.reloj = enero;
        const S = nube(() => M.reloj), A = equipo(S, 'A', null, { quien: 'Ana' });
        A.run(BASE); A.sync('inventory'); await avanzar(8000);
        for (let i = 0; i < 7; i++) { fin(i); A.run(`_arch.lastTry = 1e15; __mes('${mesDe(i)}', 25)`); if (i < 6) await avanzar(9000); }
        ok('de verdad no cabe', pesa(A) > LIM, Math.round(pesa(A) / 1024) + ' KB');
        await avanzar(40000);
        ok('se archiva solo y vuelve a subir', !A.get('fbSync.sizeBlocked || {}').inventory && pesa(A) < LIM * 0.7 && !A.run(`_liveDirty('inventory')`), [Math.round(pesa(A) / 1024), A.get('fbSync.sizeBlocked')]);
        ok('sin perder nada', perdidas(S, A) === 0);
    }

    seccion('Regresa un equipo que estuvo semanas apagado');
    {
        const { S, A, B } = await lab(2, 2);
        const disco = B.cerrar();
        for (let i = 2; i < 5; i++) { fin(i); A.run(`_arch.lastTry = 0; __mes('${mesDe(i)}', 25)`); await avanzar(20000); }
        const modelo = JSON.parse(A.run(`JSON.stringify(fbReviewModel({ vehicles: [], known: { docs: {} }, remoteInv: ${JSON.stringify(plano(S.doc('inventory/current')).data)}, localInv: JSON.parse(${JSON.stringify(disco.ls.kia_lab_inventory)}) }))`));
        ok('no le pregunta por lecturas que ya están en el archivo', modelo.inventory.length === 0, modelo.inventory.length + ' cilindros');
        const B2 = equipo(S, 'B', disco, { quien: 'Beto' }); B2.sync('inventory'); await avanzar(20000);
        ok('se pone al día', huella(A) === huella(B2));
        // Lo mismo, pero sin su base (almacenamiento perdido): solo puede sumar.
        const disco2 = { ls: Object.assign({}, disco.ls), idb: {} };
        disco2.ls.kia_lab_inventory = JSON.stringify(Object.assign(JSON.parse(A.run(`JSON.stringify(Object.assign({}, invState, { archive: undefined, _syncBase: 'x', gases: __todo && invState.gases.map(function(g) { return Object.assign({}, g, { readings: Object.keys(__todo.r).filter(function(k) { return k.indexOf(g.id + '|2027-01') === 0; }).map(function(k) { var p = k.split('|'); return { date: p[1], shift: p[2], psi: __todo.r[k] }; }) }); }) }))`))));
        B2.cerrar();
        const C = equipo(S, 'C', disco2, { quien: 'Caro' }); C.sync('inventory'); await avanzar(20000);
        C.run('invArchRun(2)'); await avanzar(20000);
        ok('sin memoria, lo viejo que regresa se vuelve a guardar en su mes', perdidas(S, A) === 0 && pesa(C) < LIM * 0.85, Math.round(pesa(C) / 1024) + ' KB');
        ok('y todos terminan iguales', huella(A) === huella(C));
    }

    console.log('\n' + M.buenas + ' ok, ' + M.fallas + ' fallas');
    process.exit(M.fallas ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
