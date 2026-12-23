// ╔══════════════════════════════════════════════════════════════════════╗
// ║  3.42.0 — ICMS por foto y los números para el dinamómetro              ║
// ╚══════════════════════════════════════════════════════════════════════╝
// La foto es INVENTADA (el repositorio es público): la pantalla se dibuja con el molde de ICMS_ANCHORS,
// se le da perspectiva, brillo y rayas, y se lee con el motor real. 412×900 y 1280×800.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const REPO = path.resolve(__dirname, '..'), SHOTS = process.env.SHOTS || '';
let fallas = 0;
const ok = (n, c, d) => { console.log((c ? '  ok  ' : '  FALLA  ') + n + (c || d === undefined ? '' : '  → ' + (typeof d === 'string' ? d : JSON.stringify(d)))); if (!c) fallas++; };
const TIPO = { js: 'text/javascript', css: 'text/css', html: 'text/html; charset=utf-8', json: 'application/json' };
const server = http.createServer((q, r) => {
    try { const f = path.join(REPO, decodeURIComponent(q.url.split('?')[0])), b = fs.readFileSync(f); r.setHeader('content-type', TIPO[f.split('.').pop()] || 'application/octet-stream'); r.end(b); }
    catch (e) { r.statusCode = 404; r.end(); }
});

const SEED = () => {
    if (sessionStorage.getItem('__seeded')) return;
    sessionStorage.setItem('__seeded', '1');
    localStorage.setItem('kia_auth_session', JSON.stringify({ operatorId: 'tec', operatorName: 'Téc Uno', expiresAt: '2099-01-01T00:00:00.000Z' }));
    localStorage.setItem('kia_panel_v1', JSON.stringify({ operators: [{ id: 'tec', name: 'Téc Uno', role: 'Técnico', active: true }], tasks: [], projects: [], alerts: [] }));
    localStorage.setItem('kia_fb_sync_modules', '{}'); localStorage.setItem('kia_tour_done', '1');
    ['global', 'today', 'testplan', 'inventory', 'panel', 'cop', 'cop15'].forEach(m => localStorage.setItem('kia_tour_done_' + m, '1'));
    const h = n => new Date(Date.now() - n * 36e5);
    const cfg = { 'Modelo': 'CL4', 'ENGINE CAPACITY': '1000cc KAPPA PE', 'TRANSMISSION': '6MT', 'MODEL YEAR (VIN)': '26 MODEL', 'EMISSION REGULATION': 'PRE-EURO 7', 'ENVIRONMENT PACKAGE': '0', 'ENGINE PACKAGE': '0', 'BODY TYPE': '5DR', 'REGION': 'EUROPE', 'DRIVE TYPE': 'LHD' };
    const v = (id, vin, status, td) => ({ id, vin, status, purpose: 'COP-Emisiones', configCode: 'EU1', registeredAt: h(20).toISOString(), timeline: [], testData: td || {}, config: cfg });
    localStorage.setItem('kia_db_v11', JSON.stringify({ lastId: 9, vehicles: [v('u1', 'KNA6BA1D5T1000011', 'in-progress'), v('u2', 'KNA6BA1D5T1000022', 'in-progress')] }));
};

/** Dibuja la pantalla del ICMS y la "fotografía". kind = 'energia' | 'co2'. → JPEG en base64. */
const FOTO = ({ kind, D }) => {
    const A = ICMS_ANCHORS, W = 1900, H = 1500, k = 1, ox = -120, oy = 990, c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d'); x.fillStyle = '#fdfdfd'; x.fillRect(0, 0, W, H);
    const T = (t, X, Y, o = {}) => { x.font = (o.b ? '600 ' : '') + (o.s || 21) + 'px "Open Sans","Noto Sans","Segoe UI",Arial,sans-serif'; x.textAlign = o.a || 'center'; x.textBaseline = 'middle'; x.fillStyle = o.c || '#222'; x.fillText(t, X * k + ox, Y * k + oy); };
    T('Certification Base Info', 380, -816, { s: 23 });
    [['Work Order No.', 330, -745], ['MC code', 480, -748], ['OCN', 580, -752], ['WVTA No.', 716, -753], ['Variant', 871, -757], ['Version', 980, -762], ['RRC', 1082, -764], ['Cd', 1364, -768], ['Af', 1461, -768], ['CVW', 1556, -769], ['MR', 1648, -770], ['GVW', 1745, -769]].forEach(q => T(q[0], q[1], q[2], { b: 1, s: 20 }));
    [[D.wo, 327, -673], ['C050', 582, -678], [D.variant, 874, -683], [D.version, 981, -685], ['8.4', 1083, -686], ['0.3', 1367, -691], ['2.25', 1460, -693], [D.cvw, 1555, -692], [D.mr, 1652, -694], ['1,980', 1749, -693]].forEach(q => T(q[0], q[1], q[2]));
    T('View 1 - 1 of 1', 1850, -248);
    ['WLTP Driving energy', 'WLTP - ICE/HEV', 'WLTP - PHEV', 'NEDC Driving energy', 'NEDC CO2'].forEach((t, i) => T(t, 330 + i * 235, -148, { c: '#666' }));
    const box = (x0, x1, y) => { x.strokeStyle = '#999'; x.strokeRect(x0 + ox, y - 31 + oy, x1 - x0, 62); };
    const R = (label, lx, val, vx, y) => { box(vx - 340, vx + 10, y); T(label, lx, y); T(val, vx, y, { a: 'right', c: '#555' }); };
    if (kind === 'energia') {
        T('Coefficient of Driving Resistance', 405, -68, { s: 24 }); T('Driving Cycle Energy', 1230, -68, { s: 24 });
        ['f0', 'f1', 'f2', 'TM'].forEach((n, i) => R(n, 417, D.coef[i], 1000, i * 80));
        ['Low', 'Medium', 'High', 'Extra High', 'Combined', 'Extra High'].forEach((n, i) => R(n, 1303, D.e[Math.min(i, 4)], 1900, i * 80));
    } else {
        T('CO2 Emission', 330, -73, { s: 24 }); T('Fuel Consumption', 1215, -73, { s: 24 });
        ['Low', 'Medium', 'High', 'Extra High', 'Combined'].forEach((n, i) => { R(n, 440, D.co2[i], 1000, i * 80); R(n, 1303, D.fc[i], 1900, i * 80); });
    }
    // La foto: perspectiva suave, brillo de una ventana y rayas de la pantalla.
    const src = x.getImageData(0, 0, W, H).data, o = document.createElement('canvas'); o.width = 2200; o.height = 1650;
    const g = o.getContext('2d'), im = g.createImageData(o.width, o.height), M = icmsHomography([[90, 70, 0, 0], [2120, 130, W, 0], [60, 1560, 0, H], [2170, 1500, W, H]]);
    for (let j = 0; j < o.height; j++) for (let i = 0; i < o.width; i++) {
        const p = icmsProject(M, i, j), u = Math.floor(p[0]), v = Math.floor(p[1]), q = (j * o.width + i) * 4; let val = 45;
        if (u >= 0 && v >= 0 && u < W - 1 && v < H - 1) {
            const fx = p[0] - u, fy = p[1] - v, at = (a, b) => src[(b * W + a) * 4];
            val = (at(u, v) * (1 - fx) + at(u + 1, v) * fx) * (1 - fy) + (at(u, v + 1) * (1 - fx) + at(u + 1, v + 1) * fx) * fy;
            val = val * (0.62 + 0.22 * Math.exp(-((i - 1300) ** 2 + (j - 150) ** 2) / 2e5)) + 9 * Math.sin(i * 1.9 + j * 0.11) + 6 * Math.sin(j * 2.2);
        }
        im.data[q] = im.data[q + 1] = im.data[q + 2] = val; im.data[q + 3] = 255;
    }
    g.putImageData(im, 0, 0);
    return o.toDataURL('image/jpeg', 0.85).split(',')[1];
};

(async () => {
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    const origin = 'http://127.0.0.1:' + server.address().port;
    const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
    await Promise.all([[412, 900, 'tel'], [1280, 800, 'tab']].map(async ([w, h, nom]) => {
        const context = await browser.newContext({ viewport: { width: w, height: h }, timezoneId: 'America/Mexico_City', locale: 'es-MX', serviceWorkers: 'block', deviceScaleFactor: SHOTS ? 2 : 1 });
        const page = await context.newPage(), errores = [], O = (n, c, d) => ok(nom + ' · ' + n, c, d);
        page.setDefaultTimeout(9000);
        page.on('pageerror', e => errores.push(e.message));
        page.on('dialog', d => { errores.push('dialog: ' + d.message()); d.dismiss(); });
        await page.route(u => !u.href.startsWith(origin) && !/^(blob|data):/.test(u.href), r => r.abort());
        await page.addInitScript(SEED);
        await page.goto(origin + '/index.html');
        await page.waitForFunction(() => typeof icmsPhotoOpen === 'function' && typeof db !== 'undefined' && db.vehicles.length === 2 && document.querySelector('.dia-card [data-dia-veh]'), null, { timeout: 25000 });
        await page.waitForTimeout(500);
        const shot = async n => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, nom + '-' + n + '.png') }); };
        const wide = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        const D = await page.evaluate(() => {
            const e = icmsCycleEnergy(128.4, 0.212, 0.031, 1487), f = n => Math.floor(n).toLocaleString('en-US');
            return { wo: 'E2607B021C31A', variant: 'C5P21', version: 'D62A11', cvw: '1,320', mr: '42.6', coef: ['128.4', '0.212', '0.031', '1,487'], e: ['low', 'mid', 'high', 'xhigh', 'comb'].map(p => f(e[p])), co2: ['183', '141', '124', '149', '144'], fc: ['8.1', '6.2', '5.5', '6.6', '6.4'] };
        });
        const row = page.locator('[data-dia-veh="u1"]');
        O('la unidad sin ICMS lo dice en HOY', /Falta su ICMS/.test(await row.innerText()));

        if (nom === 'tel') {
            const fotos = []; for (const kind of ['energia', 'co2']) fotos.push({ name: kind + '.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(await page.evaluate(FOTO, { kind, D }), 'base64') });
            if (SHOTS) fotos.forEach(f => fs.writeFileSync(path.join(SHOTS, 'foto-' + f.name), f.buffer));
            await row.locator('text=Falta su ICMS').click();
            O('explica qué dos fotos', /WLTP Driving energy[\s\S]*WLTP - ICE\/HEV/.test(await page.locator('#ifo-body').innerText()));
            await shot('1-inicio');
            await page.setInputFiles('#ifo-file', { name: 'otra.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 800; c.height = 600; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 800, 600); x.fillStyle = '#000'; x.font = '40px Arial'; x.fillText('Esto no es el ICMS', 60, 200); return c.toDataURL('image/jpeg').split(',')[1]; }), 'base64') });
            await page.waitForSelector('#ifo-body [role=alert]', { timeout: 30000 });
            O('una foto que no es del ICMS lo dice y no inventa', /No se reconoció/.test(await page.locator('#ifo-body').innerText()) && !await page.locator('#ifo-use').count());
            // Primero solo la del dinamómetro: se puede usar, y la del CO₂ se agrega después sin repetirla.
            await page.setInputFiles('#ifo-file', fotos[0]);
            await page.waitForSelector('#ifo-use', { timeout: 60000 });
            O('con una foto ya se puede probar', /sin CO₂ por ahora/.test(await page.locator('#ifo-use').innerText()) && await page.locator('#ifo-use').isEnabled());
            O('recuerda que la foto no trae el VIN', /no dice de qué VIN es/.test(await page.locator('#ifo-st-wo').innerText()));
            await page.locator('#ifo-use').click();
            await page.locator('#globalModal button:has-text("Listo")').click();
            await page.waitForTimeout(700);
            O('HOY: ya tiene números y le falta su CO₂', /Falta su CO₂ declarado/.test(await row.innerText()) && /Números para el dinamómetro/.test(await row.innerText()), await row.innerText());
            await row.locator('text=Falta su CO₂ declarado').click();
            O('retoma lo que ya tenía', await page.inputValue('#ifo-f0') === '128.4' && await page.locator('text=Agregar la foto de «WLTP - ICE/HEV»').count() === 1);
            const ajena = Buffer.from(await page.evaluate(FOTO, { kind: 'co2', D: { ...D, wo: 'E2607B023C31A' } }), 'base64');
            await page.setInputFiles('#ifo-file', { name: 'ajena.jpg', mimeType: 'image/jpeg', buffer: ajena });
            await page.waitForSelector('#ifo-body [role=alert]', { timeout: 30000 });
            O('la foto de otra unidad no se mezcla, y dice por qué', /otra Work Order \(E2607B023C31A\)/.test(await page.locator('#ifo-body [role=alert]').innerText()) && !await page.locator('#ifo-co2-comb').count(), await page.locator('#ifo-body').innerText());
            await page.setInputFiles('#ifo-file', fotos[1]);
            await page.waitForSelector('#ifo-co2-comb', { timeout: 60000 });
            const val = async k => page.inputValue('#ifo-' + k), leido = {};
            for (const k of ['f0', 'f1', 'f2', 'tm', 'mr', 'cvw', 'workOrder', 'e-low', 'e-comb', 'co2-comb']) leido[k] = await val(k);
            O('lee los números de las dos fotos', leido.f0 === '128.4' && leido.f1 === '0.212' && leido.f2 === '0.031' && leido.tm === '1487' && leido.mr === '42.6' && leido['co2-comb'] === '144', leido);
            O('y la Work Order', leido.workOrder === D.wo, leido.workOrder);
            O('la energía del ciclo los confirma', /✓.*es la que muestra el ICMS/.test(await page.locator('#ifo-st-dyno').innerText()), await page.locator('#ifo-st-dyno').innerText());
            O('cada número trae su recorte de la foto', await page.locator('.ifo-row img').count() >= 6);
            O('el botón nombra la unidad y está listo', /…000011/.test(await page.locator('#ifo-use').innerText()) && await page.locator('#ifo-use').isEnabled());
            await shot('2-leido');
            await page.fill('#ifo-f0', '178.4');
            O('un dígito cambiado: no deja usarlo y dice cuál cierra', await page.locator('#ifo-use').isDisabled() && /f0 = 128\.\d/.test(await page.locator('#ifo-st-dyno').innerText()), await page.locator('#ifo-st-dyno').innerText());
            O('el campo no perdió el foco al avisar', await page.evaluate(() => document.activeElement.id) === 'ifo-f0');
            await page.fill('#ifo-f0', '128.4');
            O('sin desbordar', await wide() <= 0, await wide());
        } else {
            await row.locator('text=Falta su ICMS').click();
            await page.locator('#icms-foto >> text=Teclear los números').click();
            O('tecleado: el botón dice qué falta', await page.locator('#ifo-use').isDisabled() && /Falta/.test(await page.locator('#ifo-use').getAttribute('data-why')));
            const T = { f0: '128.4', f1: '0.212', f2: '0.031', tm: '1,487', mr: '42.6', cvw: '1320', workOrder: 'e2607b021c31a', 'e-low': D.e[0], 'e-mid': D.e[1], 'e-high': D.e[2], 'e-comb': D.e[4] };
            for (const k of Object.keys(T)) await page.fill('#ifo-' + k, T[k]);
            O('tecleado: con 3 fases y el combinado ya se comprueba', /✓.*es la que muestra/.test(await page.locator('#ifo-st-dyno').innerText()), await page.locator('#ifo-st-dyno').innerText());
            O('sin CO₂ se puede usar, y se dice', /sin CO₂ por ahora/.test(await page.locator('#ifo-use').innerText()) && await page.locator('#ifo-use').isEnabled());
            await page.fill('#ifo-co2-comb', '144');
            O('un CO₂ a medias no pasa', await page.locator('#ifo-use').isDisabled());
            for (const [i, k] of ['low', 'mid', 'high', 'xhigh'].entries()) await page.fill('#ifo-co2-' + k, D.co2[i]);
            O('con sus fases sí', await page.locator('#ifo-use').isEnabled(), await page.locator('#ifo-st-co2').innerText());
            await shot('2-tecleado');
        }

        await page.locator('#ifo-use').click();
        await page.waitForSelector('.homo-dyno');
        const dyn = await page.locator('#globalModal').innerText();
        O('al terminar da los cuatro números para el dinamómetro', /128\.4/.test(dyn) && /0\.212/.test(dyn) && /0\.031/.test(dyn) && /1529\.6/.test(dyn), dyn);
        await page.waitForTimeout(300); await shot('3-dinamometro');
        const H = await page.evaluate(() => db.vehicles.find(v => v.id === 'u1').homolog);
        O('la ficha queda completa, con su procedencia y con qué se comprobó', H.f0 === 128.4 && H.tm === 1487 && H.mr === 42.6 && H.co2Target === 144 && H.workOrder === 'E2607B021C31A' && H.source === (nom === 'tel' ? 'icms-foto' : 'icms-tecleado') && H.photo.e.comb > 1000, H);
        await page.locator('#globalModal button:has-text("Listo")').click();
        await page.waitForTimeout(700);
        O('en HOY ya no falta: ofrece los números', /Números para el dinamómetro/.test(await row.innerText()) && !/Falta su ICMS/.test(await row.innerText()), await row.innerText());
        O('la otra unidad sigue igual', await page.evaluate(() => !db.vehicles.find(v => v.id === 'u2').homolog));

        await page.evaluate(() => cascadeOpenInOperation('u1'));
        await page.waitForTimeout(900);
        O('Operación ya trae los Target y la inercia', await page.evaluate(() => [Number(document.getElementById('tA').value), Number(document.getElementById('tC').value), Number(document.getElementById('etw').value)].join()) === '128.4,0.031,1529.6', await page.evaluate(() => [document.getElementById('tA').value, document.getElementById('tC').value, document.getElementById('etw').value]));

        await page.evaluate(() => { switchPlatform('today'); diaLlegadaOpen({ vin: 'KNA6BA1D5T1000011' }); });
        await page.waitForTimeout(500);
        await page.evaluate(() => { diaLlegadaClose(); icmsPhotoOpen({ vin: 'KNA6BA1D5T1000022', onUse: () => {} }); });
        await page.keyboard.press('Escape'); await page.waitForTimeout(200);
        O('Escape cierra la hoja', !await page.locator('#icms-foto').count());
        O('sin errores', errores.length === 0, errores);
        await context.close();
    }));
    await browser.close(); server.close();
    console.log(fallas ? '\n✗ ' + fallas + ' fallas' : '\n✓ v3420 completo');
    process.exit(fallas ? 1 : 0);
})().catch(e => { console.log('✗ ' + e.message.split('\n').slice(0, 6).join('\n')); process.exit(1); });
