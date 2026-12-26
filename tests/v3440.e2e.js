// ╔══════════════════════════════════════════════════════════════════════╗
// ║  3.44.0 — Dos equipos abiertos a la vez, viéndose en vivo             ║
// ╚══════════════════════════════════════════════════════════════════════╝
// Dos navegadores completos (la app arranca, se conecta y sincroniza por su cuenta) contra el
// Firestore falso de nube-falsa.js. El SDK se simula: su onSnapshot recibe lo que cambia en la
// nube falsa. Mide cuánto tarda un cambio, que no borre lo que el otro está tecleando y que el
// indicador diga la verdad cuando la escucha se corta.
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');
const { nube, plano } = require('./nube-falsa.js');
const CHROME = process.env.CHROME_PATH || '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const REPO = path.resolve(__dirname, '..');
const SHOTS = process.env.SHOTS || '';

let fallas = 0;
const ok = (n, c, d) => { console.log((c ? '  ok  ' : '  FALLA  ') + n + (c || d === undefined ? '' : '  → ' + (typeof d === 'string' ? d : JSON.stringify(d)))); if (!c) fallas++; };
const espera = ms => new Promise(r => setTimeout(r, ms));

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
const server = http.createServer((req, res) => {
    const f = path.join(REPO, decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '') || 'index.html');
    if (!f.startsWith(REPO) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
});

const FAKE_SDK = `window.firebase = (function(){
  var apps = [], user = { isAnonymous:false, uid:'lab', email:'lab@x', providerData:[{providerId:'password'}], getIdToken: function(){ return Promise.resolve('t'); } };
  var subs = window.__subs = {}, last = window.__last = {};
  function snap(d, cache){ return { exists: !!d, metadata: { fromCache: !!cache, hasPendingWrites: false }, data: function(){ var o = JSON.parse(JSON.stringify(d || {})); return o; } }; }
  window.__entrega = function(p, d){ last[p] = d; if (window.__sorda) return; (subs[p] || []).forEach(function(s){ s.ok(snap(d)); }); };
  window.__cortar = function(){ Object.keys(subs).forEach(function(p){ var l = subs[p]; subs[p] = []; l.forEach(function(s){ s.mal(new Error('cortada')); }); }); };
  function doc(p){ return { collection: function(c){ return col(p + '/' + c); }, get: function(){ return Promise.resolve(snap(last[p])); }, set: function(){ return Promise.resolve(); }, update: function(){ return Promise.resolve(); }, delete: function(){ return Promise.resolve(); },
    onSnapshot: function(o, ok, mal){ if (typeof o === 'function') { mal = ok; ok = o; }
      if (window.__sorda) { setTimeout(function(){ (mal || function(){})(new Error('sigue cortada')); }, 10); return function(){}; }
      var s = { ok: ok, mal: mal || function(){} }; (subs[p] = subs[p] || []).push(s); setTimeout(function(){ if (subs[p].indexOf(s) >= 0) ok(snap(last[p])); }, 30);
      return function(){ subs[p] = subs[p].filter(function(x){ return x !== s; }); }; } }; }
  function col(p){ return { doc: function(d){ return doc(p + '/' + d); }, get: function(){ return Promise.resolve({ docs: [], forEach: function(){} }); }, onSnapshot: function(){ return function(){}; }, where: function(){ return col(p); }, orderBy: function(){ return col(p); }, limit: function(){ return col(p); } }; }
  var fs = { settings: function(){}, collection: function(c){ return col(c); }, clearPersistence: function(){ window.__limpio = (window.__limpio || 0) + 1; return Promise.resolve(); }, enablePersistence: function(){ window.__persistio = true; return Promise.resolve(); } };
  var firestore = function(){ return fs; }; firestore.FieldValue = { serverTimestamp: function(){ return new Date().toISOString(); } };
  return { apps: apps, initializeApp: function(){ apps.push({}); }, firestore: firestore,
    auth: function(){ return { currentUser: user, onAuthStateChanged: function(f){ setTimeout(function(){ f(user); }, 0); return function(){}; } }; } };
})();`;

const SEED = (quien) => {
    localStorage.setItem('kia_auth_session', JSON.stringify({ operatorId: quien.id, operatorName: quien.name, expiresAt: new Date(Date.now() + 11 * 3600e3).toISOString() }));
    if (!localStorage.getItem('kia_panel_v1')) localStorage.setItem('kia_panel_v1', JSON.stringify({ operators: [
        { id: 'm1', name: 'Ana Real', role: 'Assistant Manager / Manager', active: true }, { id: 'm2', name: 'Beto Real', role: 'Assistant Manager / Manager', active: true }], tasks: [], projects: [], alerts: [] }));
    if (!localStorage.getItem('kia_fb_veh_known')) localStorage.setItem('kia_fb_veh_known', JSON.stringify({ docs: {}, lastOkAt: new Date().toISOString() }));
    localStorage.setItem('kia_help_dismissed', JSON.stringify({ '*': true }));
    localStorage.setItem('kia_tour_done', '1');
    ['global', 'today', 'testplan', 'inventory', 'panel', 'cop', 'cop15'].forEach(m => localStorage.setItem('kia_tour_done_' + m, '1'));
};

(async () => {
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    const base = 'http://127.0.0.1:' + server.address().port + '/';
    const browser = await chromium.launch({ executablePath: CHROME });
    const S = nube(() => Date.now());
    const errores = [], paginas = [];
    S.oyentes.push(name => {
        const p = (/\/documents\/(.+)$/.exec(name) || [])[1];
        if (!p || !/(testplan|inventory|panel|cop|homolog|cop15meta)\/current$|settings\/regulations$/.test(p)) return;
        const d = plano(S.docs[name]);
        paginas.forEach(pg => pg.evaluate(([a, b]) => window.__entrega && window.__entrega(a, b), [p, d]).catch(() => {}));
    });
    async function abrir(quien, vp) {
        const ctx = await browser.newContext(Object.assign({ timezoneId: 'America/Mexico_City', locale: 'es-MX', serviceWorkers: 'block' }, vp));
        await ctx.route(u => !u.href.startsWith(base), r => r.abort());
        await ctx.route('https://www.gstatic.com/**', r => r.fulfill({ status: 200, contentType: 'text/javascript', body: /firebase-app-compat/.test(r.request().url()) ? FAKE_SDK : '' }));
        await ctx.route('https://firestore.googleapis.com/**', r => {
            const q = r.request(), cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' };
            if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
            if (ctx.__sinNube) return r.abort();
            try { const x = S.atender(q.url(), q.method(), q.postData()); return r.fulfill({ status: x.status, headers: cors, contentType: 'application/json', body: JSON.stringify(x.body) }); }
            catch (e) { return r.abort(); }
        });
        const page = await ctx.newPage();
        page.on('pageerror', e => errores.push(quien.name + ': ' + e.message));
        await page.addInitScript(SEED, quien);
        await page.goto(base + 'index.html');
        await page.waitForFunction(() => typeof fbSync !== 'undefined' && fbSync._pullCompleted && fbSync._liveSync, null, { timeout: 25000 });
        await page.evaluate(() => { window.__t = []; const o = window.showToast; window.showToast = function(m) { window.__t.push(String(m)); return o.apply(this, arguments); }; });
        paginas.push(page);
        page.__ctx = ctx;
        return page;
    }
    const A = await abrir({ id: 'm1', name: 'Ana Real' }, { viewport: { width: 1440, height: 900 } });
    await A.evaluate(() => {
        const lunes = tpMondayIso(localToday());
        tpState.planData = [{ desc: 'CFG-A', mod: 'BL7m', rgn: 'EUROPE', reg: 'EURO-5', m: [10], total: 10, hist: 0 }, { desc: 'CFG-B', mod: 'CL4', rgn: 'EUROPE', reg: 'EURO-5', m: [10], total: 10, hist: 0 }];
        tpState.weeklyPlans = [{ planId: 'pX', week: 1, weekDate: lunes, accepted: true, acceptedDate: lunes, created: new Date().toISOString(),
            items: [{ uid: 'u1', desc: 'CFG-A', testDay: 'lun', preconDay: 'vie' }, { uid: 'u2', desc: 'CFG-B', testDay: 'mie', preconDay: 'mar' }] }];
        tpSave();
        invState.gases = [{ id: 'g1', controlNo: 'C-100', gasType: 'CO', zone: 'A01', status: 'In use', readings: [{ date: '2026-01-05', shift: 'am', psi: 1500 }] },
                          { id: 'g2', controlNo: 'C-200', gasType: 'NO', zone: 'A02', status: 'In use', readings: [{ date: '2026-01-05', shift: 'am', psi: 1200 }] }];
        invSave();
    });
    await espera(3500);
    const B = await abrir({ id: 'm2', name: 'Beto Real' }, { viewport: { width: 427, height: 840 }, isMobile: true, hasTouch: true });
    ok('el segundo equipo arranca con lo del primero', await B.evaluate(() => (tpState.weeklyPlans || []).length === 1 && invState.gases.length === 2), await B.evaluate(() => [(tpState.weeklyPlans || []).length, invState.gases.length]));
    ok('ya no se guarda la copia propia del SDK (y la vieja se limpia una vez)', await B.evaluate(() => !window.__persistio && window.__limpio === 1 && localStorage.getItem('kia_fb_sdk_cache_cleared') === '1'));
    const ind = p => p.evaluate(() => document.getElementById('fb-sync-indicator').textContent.trim());
    ok('el indicador dice «En vivo»', /^En vivo/.test(await ind(A)) && /^En vivo/.test(await ind(B)), [await ind(A), await ind(B)]);

    console.log('\n── Un cambio en un equipo, visto en el otro');
    await B.evaluate(() => { switchPlatform('testplan'); tpSwitchTab('tp-myweek'); });
    await espera(900);
    let t0 = Date.now();
    await A.evaluate(() => { tpMoveItemToDay('pX', 'u2', 'jue'); });
    await B.waitForFunction(() => tpState.weeklyPlans[0].items.find(i => i.uid === 'u2').testDay === 'jue', null, { timeout: 6000 }).catch(() => {});
    const ms = Date.now() - t0;
    ok('llega en menos de 3 s', ms < 3000, ms + ' ms'); console.log('       (' + ms + ' ms)');
    await espera(500);
    ok('y dice quién fue', await B.evaluate(() => window.__t.some(t => /Plan: cambió Ana Real/.test(t))), await B.evaluate(() => window.__t));
    if (SHOTS) await B.screenshot({ path: path.join(SHOTS, 'v3440-plan.png') });

    console.log('\n── No borra lo que alguien está tecleando');
    await B.evaluate(() => { switchPlatform('inventory'); invSwitchTab('inv-readings'); });
    await espera(900);
    const hay = await B.evaluate(() => !!document.getElementById('inv-rd-g1'));
    ok('Beto está en la captura de lecturas', hay, await B.evaluate(() => [...document.querySelectorAll('.tp-tab[id^=tab-inv], [id^="inv-tab"]')].map(x => x.id).slice(0, 12)));
    if (hay) {
        await B.fill('#inv-rd-g1', '1430');
        await B.focus('#inv-rd-g2'); await B.keyboard.type('11');
        await A.evaluate(() => { invAddReading('g2', 1150); });
        await B.waitForFunction(() => invState.gases.find(g => g.id === 'g2').readings.length === 2, null, { timeout: 10000 });
        await espera(700);
        const r = await B.evaluate(() => ({ a: document.getElementById('inv-rd-g1').value, b: document.getElementById('inv-rd-g2').value, foco: document.activeElement.id }));
        ok('llegó el cambio y lo tecleado sigue ahí, con el cursor en su lugar', r.a === '1430' && r.b === '11' && r.foco === 'inv-rd-g2', r);
        await B.evaluate(() => document.activeElement.blur());
        await espera(900);
        const r2 = await B.evaluate(() => ({ a: (document.getElementById('inv-rd-g1') || {}).value, b: (document.getElementById('inv-rd-g2') || {}).value, dice: document.getElementById('inv-readings-cached').textContent.includes('1150') || document.getElementById('inv-readings-cached').innerHTML.includes('1150') }));
        ok('al soltar el campo se ve lo nuevo y se conserva lo tecleado', r2.a === '1430' && r2.b === '11' && r2.dice, r2);
        if (SHOTS) await B.screenshot({ path: path.join(SHOTS, 'v3440-lecturas.png') });
    }

    console.log('\n── Datos también (antes solo al volver a abrir)');
    await A.evaluate(() => { pnOpUpdate('m2', { role: 'Técnico' }); });
    await B.waitForFunction(() => pnState.operators.find(o => o.id === 'm2').role === 'Técnico', null, { timeout: 10000 }).then(() => ok('un cambio de rol llega', true), () => ok('un cambio de rol llega', false));
    ok('y vale en la sesión abierta', await B.evaluate(() => authGetCurrentUser().role === 'Técnico' && !authCan('test.approve')));

    console.log('\n── Los dos a la vez');
    await Promise.all([A.evaluate(() => { tpState.weeklyPlans[0].items.find(i => i.uid === 'u1').notes = 'de Ana'; tpSave(); }), B.evaluate(() => { tpState.weeklyPlans[0].items.find(i => i.uid === 'u2').notes = 'de Beto'; tpSave(); })]);
    await espera(6000);
    const notas = p => p.evaluate(() => tpState.weeklyPlans[0].items.map(i => i.notes || '').join('|'));
    ok('queda lo de los dos', (await notas(A)) === 'de Ana|de Beto' && (await notas(B)) === 'de Ana|de Beto', [await notas(A), await notas(B)]);

    console.log('\n── Si la escucha se cae');
    await B.evaluate(() => { window.__cortar(); window.__sorda = true; });
    await espera(400);
    ok('el indicador deja de decir «En vivo»', /^Al día/.test(await ind(B)), await ind(B));
    await B.evaluate(() => { switchPlatform('testplan'); });
    t0 = Date.now();
    await A.evaluate(() => { tpState.capacity = 3; tpSave(); });
    await B.waitForFunction(() => tpState.capacity === 3, null, { timeout: 40000 }).then(() => ok('lo que se está viendo llega aun así (' + Math.round((Date.now() - t0) / 1000) + ' s)', true), () => ok('lo que se está viendo llega aun así', false));
    await B.evaluate(() => { window.__sorda = false; });
    await B.waitForFunction(() => /^En vivo/.test(document.getElementById('fb-sync-indicator').textContent.trim()), null, { timeout: 20000 }).then(() => ok('y la escucha se vuelve a poner sola', true), () => ok('y la escucha se vuelve a poner sola', false));

    console.log('\n── Sin internet y de regreso');
    B.__ctx.__sinNube = true; await B.__ctx.setOffline(true);
    await espera(300);
    ok('lo dice', /^Sin internet/.test(await ind(B)), await ind(B));
    await B.evaluate(() => { tpState.weeklyPlans[0].items[0].notes = 'sin red'; tpSave(); });
    await espera(2500);
    ok('y cuenta lo que falta por subir', /1 por subir/.test(await ind(B)), await ind(B));
    if (SHOTS) await B.screenshot({ path: path.join(SHOTS, 'v3440-sinred.png') });
    B.__ctx.__sinNube = false; await B.__ctx.setOffline(false);
    await A.waitForFunction(() => tpState.weeklyPlans[0].items[0].notes === 'sin red', null, { timeout: 15000 }).then(() => ok('al volver la red, sube solo', true), () => ok('al volver la red, sube solo', false));
    await espera(800);
    ok('y el indicador queda limpio', !/por subir/.test(await ind(B)), await ind(B));

    await espera(1500);
    const c0 = S.commits.filter(c => /current$/.test(c)).length;
    await espera(4000);
    ok('sin cambios, nadie escribe en la nube', S.commits.filter(c => /current$/.test(c)).length === c0, S.commits.slice(-6));
    ok('sin errores de JavaScript', errores.length === 0, errores.slice(0, 5));
    await browser.close(); server.close();
    console.log(fallas ? '\n' + fallas + ' fallas' : '\nTodo bien');
    process.exit(fallas ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
