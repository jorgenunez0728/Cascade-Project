// ╔══════════════════════════════════════════════════════════════════════╗
// ║  3.43.0 — El reporte de VETS por códigos QR, de pantalla a cámara     ║
// ╚══════════════════════════════════════════════════════════════════════╝
// Corre la página REAL de la PC de VETS (file://, sin red) con un Excel, "graba" su pantalla con una cámara
// (perspectiva, desenfoque, brillo y ruido) y se la da a la plataforma como cámara del equipo.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
const xlsx = require('./xlsx-fixture');
const REPO = path.resolve(__dirname, '..'), SHOTS = process.env.SHOTS || '', TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'vetsqr-'));
const EXE = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {};
let fallas = 0;
const ok = (n, c, d) => { console.log((c ? '  ok  ' : '  FALLA  ') + n + (c || d === undefined ? '' : '  → ' + (typeof d === 'string' ? d : JSON.stringify(d)))); if (!c) fallas++; };
const TIPO = { js: 'text/javascript', css: 'text/css', html: 'text/html; charset=utf-8', json: 'application/json', wasm: 'application/wasm' };
const server = http.createServer((q, r) => {
    try { const f = path.join(REPO, decodeURIComponent(q.url.split('?')[0])), b = fs.readFileSync(f); r.setHeader('content-type', TIPO[f.split('.').pop()] || 'application/octet-stream'); r.end(b); }
    catch (e) { r.statusCode = 404; r.end(); }
});
const VIN = '3KPFT51B7TE407968';       // el del fixture vets-eu-wltp (tecleado y ECU)

const SEED = (VIN) => {
    if (sessionStorage.getItem('__seeded')) return;
    sessionStorage.setItem('__seeded', '1');
    localStorage.setItem('kia_auth_session', JSON.stringify({ operatorId: 'tec', operatorName: 'Téc Uno', expiresAt: '2099-01-01T00:00:00.000Z' }));
    localStorage.setItem('kia_panel_v1', JSON.stringify({ operators: [{ id: 'tec', name: 'Téc Uno', role: 'Técnico', active: true }], tasks: [], projects: [], alerts: [] }));
    localStorage.setItem('kia_fb_sync_modules', '{}'); localStorage.setItem('kia_tour_done', '1'); localStorage.setItem('kia_help_dismissed', JSON.stringify({ '*': true }));
    ['global', 'today', 'testplan', 'inventory', 'panel', 'cop', 'cop15'].forEach(m => localStorage.setItem('kia_tour_done_' + m, '1'));
    const cfg = { 'Modelo': 'CL4', 'ENGINE CAPACITY': '1000cc KAPPA PE', 'TRANSMISSION': '6MT', 'MODEL YEAR (VIN)': '26 MODEL', 'EMISSION REGULATION': 'PRE-EURO 7', 'ENVIRONMENT PACKAGE': '0', 'ENGINE PACKAGE': '0', 'BODY TYPE': '5DR', 'REGION': 'EUROPE', 'DRIVE TYPE': 'LHD', 'TIRE ASSY': '205/55 R16' };
    const z = n => String(n).padStart(2, '0'), loc = d => d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()) + 'T' + z(d.getHours()) + ':' + z(d.getMinutes()), h = n => new Date(Date.now() - n * 36e5);
    const v = (id, vin, status) => ({ id, vin, status, purpose: 'COP-Emisiones', configCode: 'EU1', registeredAt: h(40).toISOString(), timeline: [], config: cfg, testData: { preconditioning: { datetime: loc(h(16)), ok: 'yes', soakTimeH: 15 } } });
    localStorage.setItem('kia_db_v11', JSON.stringify({ lastId: 9, vehicles: [v('u1', VIN, 'testing'), v('u2', 'KNA6BA1D5T1000022', 'testing')] }));
};

/** La pantalla de la PC (PNG) vista por la cámara de una tableta → el plano de brillo de un cuadro W×H. */
const CAMARA = async ({ png, W, H, box, seed }) => {
    const im = await createImageBitmap(await (await fetch('data:image/png;base64,' + png)).blob()), c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
    const x = c.getContext('2d'); x.drawImage(im, 0, 0); const src = x.getImageData(0, 0, c.width, c.height).data, sw = c.width, sh = c.height;
    // El código llena ~78% del alto; la cámara está un poco girada y no del todo de frente.
    const k = box.w / (H * 0.78), cx = box.x + box.w / 2, cy = box.y + box.h / 2, ang = 0.045 * seed, co = Math.cos(ang), si = Math.sin(ang), out = new Float32Array(W * H);
    let r = 7 * seed; const rnd = () => { r = (r * 16807) % 2147483647; return r / 2147483647 - 0.5; };
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
        let a = 0;
        for (let s = 0; s < 4; s++) {
            const u = (i + (s & 1) / 2 - W / 2), v = (j + (s >> 1) / 2 - H / 2), w = 1 + 5e-5 * u - 4e-5 * v, px = Math.round(cx + (u * co - v * si) * k / w), py = Math.round(cy + (u * si + v * co) * k / w);
            a += px >= 0 && py >= 0 && px < sw && py < sh ? src[(py * sw + px) * 4 + 1] : 40;
        }
        out[j * W + i] = a / 4;
    }
    const lum = new Uint8Array(W * H);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
        const g = (a, b) => out[Math.min(H - 1, Math.max(0, b)) * W + Math.min(W - 1, Math.max(0, a))];
        const v = (g(i, j) * 4 + (g(i - 1, j) + g(i + 1, j) + g(i, j - 1) + g(i, j + 1)) * 2 + g(i - 1, j - 1) + g(i + 1, j - 1) + g(i - 1, j + 1) + g(i + 1, j + 1)) / 16;
        lum[j * W + i] = Math.max(16, Math.min(235, 38 + v * 0.62 + 26 * i / W + rnd() * 30));
    }
    let s = ''; for (let i = 0; i < lum.length; i += 32768) s += String.fromCharCode.apply(null, lum.subarray(i, i + 32768));
    return btoa(s);
};
const y4m = (file, W, H, luma) => { const uv = Buffer.alloc(W * H / 2, 128); fs.writeFileSync(file, Buffer.concat([Buffer.from('YUV4MPEG2 W' + W + ' H' + H + ' F4:1 Ip A1:1 C420jpeg\n')].concat(...luma.map(l => [Buffer.from('FRAME\n'), l, uv])))); };

(async () => {
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    const origin = 'http://127.0.0.1:' + server.address().port;
    const b0 = await chromium.launch(EXE), XL = xlsx('vets-eu-wltp'), W = 1440, H = 1080;

    console.log('\n== La página de la PC de VETS ==');
    const lab = await b0.newPage(); await lab.goto('about:blank');
    const pc = async (w, h) => {
        const pg = await b0.newPage({ viewport: { width: w, height: h } }), net = [], err = [];
        pg.on('request', q => { if (!/^(file|data|blob):/.test(q.url())) net.push(q.url()); }); pg.on('pageerror', e => err.push(e.message));
        await pg.goto('file://' + REPO + '/vets-qr.html');
        return { pg, net, err };
    };
    const graba = async (pg, n) => {     // un cuadro de cámara por cada código que se turna
        const box = await pg.locator('#qr').boundingBox(), out = [];
        for (let i = 0; i < n; i++) {
            if (n > 1) await pg.waitForFunction(k => document.querySelectorAll('#dots span')[k].className === 'on', i, { polling: 30 });
            const b = await pg.locator('#qr').boundingBox();
            out.push(Buffer.from(await lab.evaluate(CAMARA, { png: (await pg.screenshot()).toString('base64'), W, H, box: { x: b.x, y: b.y, w: b.width, h: b.height }, seed: i + 1 }), 'base64'));
        }
        return out;
    };
    const cods = pg => pg.evaluate(() => Math.max(1, document.querySelectorAll('#dots span').length));
    const g = await pc(1920, 950), c = await pc(1024, 660);
    if (SHOTS) await g.pg.screenshot({ path: path.join(SHOTS, 'pc-1-inicio.png') });
    await g.pg.setInputFiles('#file', { name: 'nota.xlsx', mimeType: 'x', buffer: Buffer.from('esto no es un excel') });
    await g.pg.waitForSelector('#err:not([hidden])');
    ok('un archivo que no es de VETS lo dice', /no es un \.xlsx válido/.test(await g.pg.textContent('#err')));
    const lee = async (p, buf, name) => { await p.pg.setInputFiles('#file', { name, mimeType: 'x', buffer: buf }); await p.pg.waitForSelector('#show:not([hidden])'); await p.pg.waitForTimeout(150); };
    await lee(g, XL, 'WLTC 782.xlsx'); await lee(c, XL, 'WLTC 782.xlsx');
    ok('enseña qué prueba es, para confirmarla', new RegExp(VIN + '[\\s\\S]*2026-08-25 10:12').test(await g.pg.innerText('#facts')), await g.pg.innerText('#facts'));
    const nG = await cods(g.pg), nC = await cods(c.pg);
    ok('en un monitor normal es UN código', nG === 1, nG);
    ok('en uno chico se parte para que los cuadritos no queden diminutos', nC >= 2 && nC <= 4, nC);
    ok('cabe completo, sin desplazarse', await c.pg.evaluate(() => { const r = document.getElementById('qr').getBoundingClientRect(); return r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= document.querySelector('.side').getBoundingClientRect().left + 1 && document.documentElement.scrollWidth <= innerWidth; }));
    if (SHOTS) { await g.pg.screenshot({ path: path.join(SHOTS, 'pc-2-codigo.png') }); await c.pg.screenshot({ path: path.join(SHOTS, 'pc-3-chico.png') }); }
    const vG = path.join(TMP, 'grande.y4m'), vC = path.join(TMP, 'chico.y4m');
    y4m(vG, W, H, await graba(g.pg, 1)); y4m(vC, W, H, await graba(c.pg, nC));
    const foto = await g.pg.screenshot();
    await g.pg.click('#bigger'); ok('«Más grande» lo parte en dos que se turnan', await cods(g.pg) === 2);
    ok('no intentó conectarse ni tuvo errores', !g.net.length && !c.net.length && !g.err.length && !c.err.length, g.net.concat(g.err, c.err));
    await b0.close();

    const abre = async (w, h, video, perm, pc) => {
        const b = await chromium.launch({ ...EXE, args: ['--use-fake-device-for-media-stream'].concat(perm ? ['--use-fake-ui-for-media-stream'] : [], video ? ['--use-file-for-fake-video-capture=' + video] : []) });
        const cx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: !pc, isMobile: !pc, timezoneId: 'America/Mexico_City', locale: 'es-MX', serviceWorkers: 'block' }), pg = await cx.newPage(), err = [];
        pg.setDefaultTimeout(9000); pg.on('pageerror', e => err.push(e.message)); pg.on('dialog', d => { err.push('dialog: ' + d.message()); d.dismiss(); });
        await pg.route(u => !u.href.startsWith(origin) && !/^(blob|data):/.test(u.href), r => r.abort());
        await pg.addInitScript(SEED, VIN); await pg.goto(origin + '/index.html');
        await pg.waitForFunction(() => typeof vqOpen === 'function' && typeof db !== 'undefined' && db.vehicles.length === 2 && document.querySelector('.dia-card'), null, { timeout: 25000 });
        await pg.waitForTimeout(500);
        return { b, pg, err, shot: async n => { if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, n + '.png') }); } };
    };
    const veh = (pg, id) => pg.evaluate(i => { const v = db.vehicles.find(x => x.id === i); return { td: v.testData, st: v.status, tl: v.timeline, aud: _auditEnsureLoaded().filter(a => a.action === 'vets_importado').map(a => a.details || a.detail || JSON.stringify(a)) }; }, id);
    const previa = pg => pg.waitForFunction(() => window._vetsCtx && _vetsCtx.view && _vetsCtx.overlay && _vetsCtx.overlay.innerText, null, { timeout: 15000 });

    await Promise.all([(async () => {
        const T = (n, c, d) => ok('tel · ' + n, c, d), { b, pg, err, shot } = await abre(412, 900, vG, true);
        T('HOY ofrece leer el reporte de la que se está probando', await pg.locator('.dia-card >> text=Leer su reporte de VETS').count() === 1);
        await pg.evaluate(() => { const o = window.vqTake; window._t0 = 0; window.vqTake = t => { if (window._espera) return false; if (!window._t0) window._t0 = performance.now(); return o(t); }; window._abre = performance.now(); });
        const foto1 = async n => { if (!SHOTS) return; await pg.waitForTimeout(1500); await shot(n); await pg.evaluate(() => { window._espera = false; window._abre = performance.now(); }); };
        if (SHOTS) await pg.evaluate(() => { window._espera = true; });
        await pg.locator('text=Leer su reporte de VETS').tap();
        await foto1('tel-1-camara');
        await previa(pg);
        T('encuentra la unidad por su VIN y la abre en Operación', await pg.evaluate(() => activeVehicleId === 'u1' && _vetsCtx.vehicleId === 'u1' && _vetsCtx.mode === 'operacion' && !document.getElementById('vets-qr')));
        console.log('       (del toque a la lectura: ' + await pg.evaluate(() => Math.round(window._t0 - window._abre)) + ' ms)');
        T('la cámara queda apagada', await pg.evaluate(() => !_vq && ![].some.call(document.querySelectorAll('video'), v => v.srcObject)));
        const tx = await pg.evaluate(() => _vetsCtx.overlay.innerText);
        T('la vista previa es la de siempre y dice que llegó por QR', /#782/.test(tx) && /leído por QR/.test(tx) && !/versión anterior/.test(tx), tx.slice(0, 200));
        await pg.waitForTimeout(300); await shot('tel-2-previa');
        const igual = await pg.evaluate(() => JSON.stringify(_vetsCtx.rec)), quiero = await pg.evaluate(async b64 => { const u = Uint8Array.from(atob(b64), c => c.charCodeAt(0)); return JSON.stringify(vetsExtract(await vetsReadWorkbook(u, VETS_SHEETS))); }, XL.toString('base64'));
        T('lo leído es idéntico, dígito por dígito, a leer el Excel', igual === quiero);
        await pg.evaluate(() => _vetsCtx.overlay.querySelector('[data-modal-btn="1"]').click()); await pg.waitForTimeout(900);
        const v = await veh(pg, 'u1');
        T('se adjunta con la huella del Excel original', v.td.vets && v.td.vets.via === 'qr' && v.td.vets.sha256 === crypto.createHash('sha256').update(XL).digest('hex') && v.td.vets.fileName === 'WLTC 782.xlsx', v.td.vets);
        T('llena dinamómetro y fecha', Number(v.td.targetA) === 102.5 && v.td.testDatetime === '2026-08-25T10:12', { a: v.td.targetA, d: v.td.testDatetime });
        T('queda en la auditoría que fue por QR', v.aud.length === 1 && /por QR/.test(v.aud[0]), v.aud);
        await pg.evaluate(() => vqOpen());
        await pg.waitForFunction(() => document.getElementById('vq-body') && /ya está adjunta/.test(document.getElementById('vq-body').innerText), null, { timeout: 15000 }).catch(() => {});
        T('leerla otra vez dice que ya está adjunta', /ya está adjunta a …407968/.test(await pg.innerText('#vq-body')));
        await pg.waitForTimeout(500); await shot('tel-3-ya');
        T('sin errores', !err.length, err); await b.close();
    })(), (async () => {
        const T = (n, c, d) => ok('tab · ' + n, c, d), { b, pg, err, shot } = await abre(1280, 800, vC, true);
        await pg.evaluate(() => { window._pasos = []; const o = _vqProgress; window._vqProgress = s => { if (s) window._pasos.push(s); return o(s); }; cascadeOpenInOperation('u2'); });
        await pg.waitForFunction(() => activeVehicleId === 'u2'); await pg.waitForTimeout(300);
        await pg.evaluate(() => vetsAttachStart('operacion'));
        await pg.waitForFunction(() => document.getElementById('vq-body') && /Este reporte es de/.test(document.getElementById('vq-body').innerText), null, { timeout: 20000 }).catch(() => {});
        T('con dos o más códigos que se turnan, los junta', await pg.evaluate(() => window._pasos.some(s => /^Va 1 de /.test(s))), await pg.evaluate(() => window._pasos));
        T('desde otra unidad: dice de quién es y no la adjunta', /Este reporte es de …407968, no de …000022/.test(await pg.innerText('#vq-body')) && !(await veh(pg, 'u2')).td.vets, await pg.innerText('#vq-body'));
        await pg.waitForTimeout(500); await shot('tab-1-otra');
        await pg.locator('text=Llevarlo a …407968').tap(); await previa(pg);
        T('la lleva a la correcta', await pg.evaluate(() => activeVehicleId === 'u1' && _vetsCtx.vehicleId === 'u1'));
        await pg.evaluate(() => _vetsClose());
        await pg.waitForTimeout(300);
        await pg.evaluate(() => { window.vqTake = () => false; vqOpen(); }); await pg.waitForSelector('#vq-video'); await pg.waitForTimeout(1500); await shot('tab-2-camara');
        T('todo cabe sin desplazar la hoja', await pg.evaluate(() => { const b = document.getElementById('vq-body'); return b.scrollHeight <= b.clientHeight + 1 && document.documentElement.scrollWidth <= innerWidth; }), await pg.evaluate(() => [document.getElementById('vq-body').scrollHeight, document.getElementById('vq-body').clientHeight]));
        T('sin errores', !err.length, err); await b.close();
    })(), (async () => {
        const T = (n, c, d) => ok('sin permiso · ' + n, c, d), { b, pg, err, shot } = await abre(412, 900, '', false);
        await pg.evaluate(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(Object.assign(new Error('x'), { name: 'NotAllowedError' })); vqOpen(); });
        await pg.waitForSelector('#vq-body [role=alert]');
        T('dice qué hacer y ofrece la foto', /no tiene permiso para usar la cámara/.test(await pg.innerText('#vq-body')) && /Tomar o elegir la foto/.test(await pg.innerText('#vq-foot')));
        await shot('sin-1');
        const nada = Buffer.from(await pg.evaluate(() => { const c = document.createElement('canvas'); c.width = 600; c.height = 400; c.getContext('2d').fillRect(0, 0, 600, 400); return c.toDataURL().split(',')[1]; }), 'base64');
        await pg.setInputFiles('#vq-photo', { name: 'n.png', mimeType: 'image/png', buffer: nada });
        await pg.waitForFunction(() => /ningún código/.test(document.getElementById('vq-body').innerText));
        T('una foto sin código lo dice', true);
        await pg.setInputFiles('#vq-photo', { name: 'pantalla.png', mimeType: 'image/png', buffer: foto }); await previa(pg);
        T('una foto de la pantalla también sirve', await pg.evaluate(() => _vetsCtx.vehicleId === 'u1'));
        await pg.evaluate(() => _vetsClose());
        // VIN que nadie tiene: se pregunta, sin adivinar.
        await pg.evaluate(() => { const r = JSON.parse(JSON.stringify(_vetsCtx.rec)); r.testRef = 'otra'; r.vinFile = 'KNA6BA1D5T1009999'; r.vinEcu = ''; vqRoute(r, { fileName: 'x', sha256: '', at: '2026-12-23T10:00:00Z', by: 'x' }); });
        await pg.waitForSelector('#vets-qr .vq-opt');
        T('un VIN que nadie tiene: ofrece elegir la unidad o darla de alta', /Ninguna unidad/.test(await pg.innerText('#vq-body')) && await pg.locator('.vq-opt').count() === 2 && /Dar de alta ese VIN/.test(await pg.innerText('#vq-foot')));
        await shot('sin-2-nadie');
        await pg.locator('text=Dar de alta ese VIN').tap(); await pg.waitForTimeout(300);
        T('el alta empieza con ese VIN', await pg.inputValue('#dia-vin') === 'KNA6BA1D5T1009999'); await pg.evaluate(() => diaLlegadaClose());
        await pg.evaluate(() => { vqOpen(); vqStage('pagina'); }); await pg.waitForTimeout(500);
        T('una cámara que falla tarde no cambia de pantalla a quien ya pasó a otra', await pg.locator('.vq-down').count() === 1); await shot('sin-3-pagina');
        const [dl] = await Promise.all([pg.waitForEvent('download'), pg.locator('.vq-down').tap()]);
        T('la página para la PC de VETS se baja de la plataforma', dl.suggestedFilename() === 'VETS a QR.html' && fs.readFileSync(await dl.path(), 'utf8') === fs.readFileSync(path.join(REPO, 'vets-qr.html'), 'utf8'), dl.suggestedFilename());
        T('sin errores', !err.length, err); await b.close();
    })(), (async () => {
        const T = (n, c, d) => ok('PC · ' + n, c, d), { b, pg, err, shot } = await abre(1440, 900, '', false, true);
        await pg.evaluate(() => { const o = document.querySelector('.custom-modal-overlay'); if (o) o.remove(); openCommandPalette('create'); });
        await pg.waitForTimeout(250); await pg.locator('#command-palette-overlay >> text=Reporte de VETS').first().click(); await pg.waitForTimeout(500);
        T('desde ＋ Crear, sin encender la cámara', await pg.locator('#vets-qr').count() === 1 && !await pg.locator('#vq-video').count() && /Elegir el Excel/.test(await pg.innerText('#vq-foot')));
        await shot('pc-app-1');
        const [fc] = await Promise.all([pg.waitForEvent('filechooser'), pg.locator('#vq-foot .dia-l-main').click()]);
        await fc.setFiles({ name: 'WLTC 782.xlsx', mimeType: 'x', buffer: XL }); await previa(pg);
        T('con el Excel también encuentra la unidad sola', await pg.evaluate(() => activeVehicleId === 'u1' && _vetsCtx.mode === 'operacion' && !_vetsCtx.meta.via));
        await pg.evaluate(() => _vetsClose()); await pg.waitForTimeout(250);
        await pg.evaluate(() => { const r = JSON.parse(JSON.stringify(_vetsCtx.rec)); window._r = r; vetsBegin('operacion', 'u1'); vetsOnRecord(r, { fileName: 'x', sha256: '', at: '2026-12-23T10:00:00Z', by: 'x', via: 'qr', oldPage: true }); });
        T('avisa si la PC de VETS se quedó con una página anterior', /es de una versión anterior/.test(await pg.evaluate(() => _vetsCtx.overlay.innerText)));
        await pg.evaluate(() => _vetsClose());
        const [f2] = await Promise.all([pg.waitForEvent('filechooser'), pg.evaluate(() => vetsPickFile('', null))]);
        await f2.setFiles({ name: 'mx.xlsx', mimeType: 'x', buffer: xlsx('vets-mx-ftp75') });
        await pg.waitForSelector('#vets-qr .vq-opt');
        T('un Excel de un VIN que nadie tiene pregunta, y lo dice', /Ninguna unidad/.test(await pg.innerText('#vq-body')) && /KNA6BA1D5T1000065/.test(await pg.innerText('#vq-body')));
        T('sin errores', !err.length, err); await b.close();
    })()]);
    server.close(); fs.rmSync(TMP, { recursive: true, force: true });
    console.log(fallas ? '\n✗ ' + fallas + ' falla(s)' : '\n✓ todo bien'); process.exitCode = fallas ? 1 : 0;
})().catch(e => { console.error(e); process.exit(1); });
