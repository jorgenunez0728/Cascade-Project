// [3.43.0] El reporte de VETS por códigos QR: el formato que comparten la página de la PC de VETS y la
// plataforma, a qué unidad le toca lo leído, y que la página que se publica sea la del código actual.
const fs = require('fs'), path = require('path'), vm = require('vm'), zlib = require('zlib'), crypto = require('crypto');
const REPO = path.resolve(__dirname, '..'), rd = f => fs.readFileSync(path.join(REPO, f), 'utf8');
const { build, reader } = require('../tools/vets-qr/build.node.js');
let pasaron = 0, fallaron = 0;
const ok = (n, c, d) => { if (c) { pasaron++; console.log('  ok  ' + n); } else { fallaron++; console.log('  FALLA  ' + n + (d === undefined ? '' : ' — ' + (typeof d === 'string' ? d : JSON.stringify(d)))); } };
const huella = s => crypto.createHash('sha256').update(s, 'utf8').digest('hex').slice(0, 16);

const fnSrc = name => { const s = rd('js/app.js'), i = s.indexOf('\nfunction ' + name + '('); const f = s.slice(i + 1); return f.slice(0, /^\}|\}\s*$/m.test(f.split('\n')[0]) && /\}\s*$/.test(f.split('\n')[0]) ? f.indexOf('\n') : f.indexOf('\n}') + 2); };
const ctx = { console, TextEncoder, TextDecoder, Uint8Array, Promise, setTimeout, Object, JSON };
vm.createContext(ctx);
vm.runInContext(/VEHICLE_STATUS_HISTORIC = [^;]+;/.exec(rd('js/app.js'))[0].replace(/^/, 'var ') + '\n' + ['vehicleIsHistoric', 'vehicleIsLive', 'vehicleTestDate', 'isEmissionsPurpose'].map(fnSrc).join('\n') + '\n' + rd('js/vets.js') + '\n' + rd('js/vetsqr.js'), ctx);
const fx = n => JSON.parse(rd('tests/fixtures/' + n + '.json'));
const deflate = (b, d) => new Uint8Array(zlib.deflateRawSync(Buffer.from(b), { level: 9, ...(d.length ? { dictionary: Buffer.from(d) } : {}) }));
const inflate = b => Promise.resolve(new Uint8Array(zlib.inflateRawSync(Buffer.from(b))));
const leer = textos => { let r = { got: null }; textos.forEach(t => { r = ctx.vqAdd(r.got, ctx.vqParse(t)); }); return r; };

(async () => {
    console.log('\n== El formato ==');
    ok('base45: los ejemplos de la RFC 9285', ctx.vqB45(Buffer.from('AB')) === 'BB8' && ctx.vqB45(Buffer.from('Hello!!')) === '%69 VD92EX0' && ctx.vqB45(Buffer.from('base-45')) === 'UJCLQE7W581');
    ok('base45: ida y vuelta, con largo par e impar', [0, 1, 2, 3, 255, 256].every(n => { const b = new Uint8Array(n).map((_, i) => (i * 37 + 200) & 255); return Buffer.from(ctx.vqUnB45(ctx.vqB45(b))).equals(Buffer.from(b)); }));
    ok('base45: lo que no es base45 da null', ctx.vqUnB45('A') === null && ctx.vqUnB45('ab#') === null && ctx.vqUnB45(':::') === null);
    ok('CRC-32: el valor de referencia', ctx.vqCrc(Buffer.from('123456789')) === 'CBF43926');

    const pesos = {};
    for (const n of ['vets-eu-wltp', 'vets-mx-ftp75', 'vets-eu-reporte-48v']) {
        const rec = JSON.parse(JSON.stringify(ctx.vetsExtract(fx(n)))), pay = { f: 1, x: 1, file: 'Prueba ñ 782.xlsx', size: 1048576, sha: 'ab'.repeat(32), rec };
        const e = ctx.vqEncode(pay, deflate); pesos[n] = e.body.length;
        for (const k of [1, 2, 3]) {
            const r = leer(ctx.vqSplit(e, k).reverse()), o = await ctx.vqDecode(r.got, inflate);
            ok(n + ' en ' + k + ' código(s), leídos en cualquier orden: el mismo registro', r.done && JSON.stringify(o) === JSON.stringify(pay));
        }
    }
    ok('cada reporte cabe en un solo código (≤ 1500 letras)', Object.values(pesos).every(x => x <= 1500), pesos);
    const E1 = ctx.vqEncode({ f: 1, x: 1, rec: { format: 1, gases: {}, a: 1 } }, deflate), E2 = ctx.vqEncode({ f: 1, x: 1, rec: { format: 1, gases: {}, a: 2 } }, deflate);
    const S = ctx.vqSplit(E1, 2), T = ctx.vqSplit(E2, 2);
    ok('leer dos veces el mismo no cuenta doble', (() => { const r = leer([S[0], S[0], S[0]]); return !r.done && !r.added && Object.keys(r.got.parts).length === 1; })());
    ok('si cambia el reporte a media lectura, se empieza con el nuevo (nunca se mezclan)', (() => { const r = leer([S[0], T[1]]); return !r.done && r.got.sum === E2.sum; })());
    const roto = leer([S[0], S[1].slice(0, -1) + (S[1].slice(-1) === 'A' ? 'B' : 'A')]);
    ok('una letra mal leída se rechaza', await ctx.vqDecode(roto.got, inflate).then(() => false, x => /incompleto/.test(x.message)));
    ok('un formato más nuevo que la app lo dice', await ctx.vqDecode(leer(ctx.vqSplit(E1, 1).map(t => t.replace('KEV2', 'KEV9'))).got, inflate).then(() => false, x => /Actualiza la aplicación/.test(x.message)));
    ok('un código cualquiera no es de VETS', [null, '', 'https://kia.com', 'KEV2.3.2.AAAAAAAA.X', 'KEV2.0.2.AAAAAAAA.X', 'KEV2.1.99.AAAAAAAA.X'].every(t => ctx.vqParse(t) === null));
    ok('un gas que no es número se rechaza', await ctx.vqDecode(leer(ctx.vqSplit(ctx.vqEncode({ f: 1, rec: { format: 1, gases: { CO: { value: '<b>1</b>' } } } }, deflate), 1)).got, inflate).then(() => false, x => /no trae una prueba/.test(x.message)));
    ok('algo comprimido que no es una prueba se rechaza', await ctx.vqDecode(leer(ctx.vqSplit(ctx.vqEncode({ f: 1, rec: { hola: 1 } }, deflate), 1)).got, inflate).then(() => false, x => /no trae una prueba/.test(x.message)));
    const v1 = JSON.stringify({ f: 1, file: 'x.xlsx', rec: { format: 1, gases: {} } }), z1 = new Uint8Array(zlib.deflateRawSync(Buffer.from(v1)));
    ok('la página de prueba del 23-dic (KEV1, sin diccionario) también se lee', (await ctx.vqDecode(leer(['KEV1.1.1.' + ctx.vqCrc(z1) + '.' + ctx.vqB45(z1)]).got, inflate)).file === 'x.xlsx');

    console.log('\n== Lo que no puede cambiar sin querer ==');
    ok('el diccionario 2 es el publicado (cambiarlo = agregar el 3)', huella(ctx.VQ_DICTS[2]) === 'f33733585646ef4a', huella(ctx.VQ_DICTS[2]));
    ok('el diccionario no trae datos del laboratorio', !/[A-HJ-NPR-Z0-9]{17}|jorge|ivan|[0-9a-f]{8}-[0-9a-f]{4}/i.test(ctx.VQ_DICTS[2]) && /"vinFile":""/.test(ctx.VQ_DICTS[2]));
    // Si esto falla: cambió lo que se LEE de un reporte. Sube VETS_EXTRACT_VERSION y actualiza la huella; la
    // tableta avisará que hay que cambiar la página de la PC de VETS. Si solo cambió un comentario, solo la huella.
    ok('el lector de VETS es el de la versión ' + ctx.VETS_EXTRACT_VERSION, huella(reader()) === 'a7a1f6ec74cb4627', huella(reader()));
    const pag = rd('vets-qr.html');
    ok('vets-qr.html es la del código actual (corre ./build.sh)', pag === build());
    ok('la página tiene prohibido conectarse', /default-src 'none'/.test(pag) && !/connect-src|<link|src="http|@import/.test(pag));
    ok('la página corre en navegadores viejos: sin flechas, let ni plantillas', !/=>|\blet \w+ =|\bconst \w+ =/.test(pag.replace(/\/\/.*|\/\*[\s\S]*?\*\//g, '')));
    const dep = rd('deploy.sh'), sw = rd('sw.js');
    ok('se publica con el lector, y el lector se guarda para usarse sin red', /vets-qr\.html/.test(dep) && /vendor\/zxing/.test(dep) && [ctx.VQ_ENGINE.script, ctx.VQ_ENGINE.wasm].every(f => sw.includes("'./" + f + "'") && fs.existsSync(path.join(REPO, f))));

    console.log('\n== ¿De qué unidad es? ==');
    const REC = { testRef: 'T1', testStart: '2026-12-20T10:00', vinFile: 'KNA6BA1D5T1000011', vinEcu: '' };
    const V = (id, vin, status, x) => Object.assign({ id, vin, status, purpose: 'COP-Emisiones', testData: {} }, x);
    const M = (l, pref, r) => { const m = ctx.vqMatch(Object.assign({}, REC, r), l, pref); return m.do + ':' + (m.v ? m.v.id : m.list.map(v => v.id).join('+')); };
    const A = V('a', 'KNA6BA1D5T1000011', 'testing'), B = V('b', 'KNA6BA1D5T1000022', 'testing');
    ok('la unidad en curso con ese VIN', M([B, A]) === 'abrir:a');
    ok('manda el VIN del ECU aunque el tecleado sea otro', M([A, B], undefined, { vinFile: 'MALO', vinEcu: 'kna6ba1d5t1000022' }) === 'abrir:b');
    ok('ninguna con ese VIN', M([B]) === 'nadie:');
    ok('sin VIN en VETS no se adivina', M([A, B, V('c', '', 'testing')], undefined, { vinFile: '' }) === 'nadie:');
    ok('ya adjunta', M([V('a', A.vin, 'ready-release', { testData: { vets: { testRef: 'T1' } } })]) === 'ya:a');
    ok('ya importada como histórica', M([V('h', A.vin, 'historico', { historic: { testRef: 'T1' } })]) === 'ya:h');
    ok('enviada a aprobación: no se compara mientras dura el doble ciego', M([V('a', A.vin, 'pending-approval')]) === 'aprobacion:a');
    ok('cerrada: se compara', M([V('a', A.vin, 'archived')]) === 'comparar:a');
    const vieja = V('x', A.vin, 'archived', { testData: { testDatetime: '2026-03-01T09:00' } }), mismo = V('y', A.vin, 'archived', { testData: { testDatetime: '2026-12-20T10:05' } });
    ok('re-test en curso y una vieja cerrada: la que está en curso', M([vieja, A]) === 'abrir:a');
    ok('dos cerradas: la del día del reporte', M([vieja, mismo]) === 'comparar:y');
    ok('en curso y cerrada ese mismo día: se pregunta', M([A, mismo]) === 'elegir:a+y');
    ok('dos cerradas de otros días: se pregunta', M([vieja, V('z', A.vin, 'archived')]) === 'elegir:x+z');
    ok('una cerrada que no es de emisiones no se compara', M([V('o', A.vin, 'archived', { purpose: 'OBD2' })]) === 'nadie:');
    ok('desde una unidad abierta: esa', M([A, B], 'a') === 'abrir:a' && M([V('a', A.vin, 'archived')], 'a') === 'comparar:a');
    ok('desde otra unidad: dice de quién es', M([A, B], 'b') === 'otra:a');
    ok('desde una unidad, y nadie tiene ese VIN: esa misma (la vista previa avisa que el VIN no coincide)', M([B], 'b') === 'abrir:b');
    ok('desde una en aprobación no se abre nada', M([V('a', A.vin, 'pending-approval')], 'a') === 'aprobacion:a');

    console.log('\n' + (fallaron ? '✗ ' + fallaron + ' falla(s), ' : '✓ ') + pasaron + ' pruebas');
    process.exitCode = fallaron ? 1 : 0;
})();
