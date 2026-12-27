// [3.52.0] Varios equipos con la app COMPLETA, cada uno en su `vm`, contra un Firestore falso y con un
// reloj falso y común. Lo usan envivo.node.js y carga.node.js. `M.reloj` y `M.cola` se leen y se escriben.
process.env.TZ = 'America/Mexico_City';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { nube, plano } = require('./nube-falsa.js');

const RAIZ = path.join(__dirname, '..');
const HTML = fs.readFileSync(path.join(RAIZ, 'index.html'), 'utf8');
const ARCHIVOS = [...HTML.matchAll(/<script src="js\/([\w.-]+)"/g)].map(m => new vm.Script(fs.readFileSync(path.join(RAIZ, 'js', m[1]), 'utf8'), { filename: m[1] }));

let reloj = Date.parse('2026-12-14T15:00:00.000Z');
let cola = [], idT = 0;
class Fecha extends Date { constructor(...a) { if (a.length) super(...a); else super(reloj); } static now() { return reloj; } }
const respira = () => new Promise(r => setImmediate(r));
async function avanzar(ms) {
    const fin = reloj + ms;
    for (;;) {
        for (let i = 0; i < 12; i++) await respira();
        cola.sort((a, b) => a.at - b.at || a.id - b.id);
        const t = cola[0];
        if (!t || t.at > fin) break;
        reloj = Math.max(reloj, t.at);
        if (t.cada) t.at = reloj + t.cada; else cola.shift();
        try { t.fn(); } catch (e) { console.log('  (timer) ' + (e.stack || e)); fallas++; }
    }
    reloj = fin;
    for (let i = 0; i < 12; i++) await respira();
}

const noop = () => {};
function el() {
    const e = { textContent: '', value: '', innerHTML: '', style: { setProperty: noop }, dataset: {}, attributes: [], options: [], children: [], childNodes: [], parentElement: null,
        classList: { add: noop, remove: noop, contains: () => false, toggle: noop }, setAttribute: noop, getAttribute: () => null, removeAttribute: noop, hasAttribute: () => false,
        appendChild: noop, removeChild: noop, remove: noop, insertBefore: noop, insertAdjacentHTML: noop, addEventListener: noop, removeEventListener: noop, focus: noop, click: noop,
        getBoundingClientRect: () => ({ top: 0, left: 0, width: 0, height: 0 }), closest: () => null, contains: () => false,
        querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, getElementsByClassName: () => [], getElementsByTagName: () => [] };
    e.createElement = el;
    return e;
}
// IndexedDB mínimo por equipo (solo la base de envivo.js).
function idbFalso(datos) {
    const rq = v => { const q = { result: v }; Promise.resolve().then(() => q.onsuccess && q.onsuccess({ target: q })); return q; };
    return { open: () => { const db = { objectStoreNames: { contains: () => true }, createObjectStore: noop, close: noop,
        transaction: () => { const tx = { objectStore: () => ({ get: k => rq(datos[k] && JSON.parse(datos[k])), put: (v, k) => { datos[k] = JSON.stringify(v); return rq(k); }, delete: k => { delete datos[k]; return rq(); } }) };
            Promise.resolve().then(() => Promise.resolve()).then(() => tx.oncomplete && tx.oncomplete()); return tx; } }; return rq(db); } };
}

/** Un equipo. `disco` = {ls, idb}: pasarle el de otro equipo ya cerrado es volver a abrir la app. */
function equipo(S, id, disco, opts) {
    opts = opts || {};
    disco = disco || { ls: {}, idb: {} };
    const ls = disco.ls;
    ls.kia_fb_device = 'dev_' + id;
    ls.kia_fb_veh_known = JSON.stringify({ docs: {}, lastOkAt: new Date(reloj).toISOString() });   // al día (2.35.0)
    const avisos = [], escuchas = [];
    const localStorage = { getItem: k => (k in ls ? ls[k] : null), setItem: (k, v) => { ls[k] = String(v); }, removeItem: k => { delete ls[k]; }, key: i => Object.keys(ls)[i], get length() { return Object.keys(ls).length; } };
    const doc = el(); doc.body = el(); doc.documentElement = el(); doc.head = el(); doc.visibilityState = 'visible'; doc.readyState = 'loading';
    const vivo = { si: true };
    const prog = (fn, ms, cada) => { const t = { id: ++idT, at: reloj + (ms || 0), fn: () => { if (vivo.si) fn(); }, cada: cada ? ms : 0, dev: id }; cola.push(t); return t.id; };
    const sb = { console: process.env.VERBOSO ? console : { log: noop, warn: noop, info: noop, debug: noop, error: noop }, document: doc, localStorage, sessionStorage: localStorage,
        navigator: { onLine: true, userAgent: 'prueba' }, location: { protocol: 'https:', href: 'https://x/', hostname: 'x', origin: 'https://x' }, Date: Fecha,
        setTimeout: (f, ms) => prog(f, ms), clearTimeout: t => { cola = cola.filter(x => x.id !== t); }, setInterval: (f, ms) => prog(f, ms, true), clearInterval: t => { cola = cola.filter(x => x.id !== t); },
        requestAnimationFrame: noop, addEventListener: noop, removeEventListener: noop, dispatchEvent: () => true, CustomEvent: function() {}, Event: function() {},
        fetch: (u, i) => (disco.sinRed ? Promise.reject(new Error('Failed to fetch')) : S.fetch(u, i)), TextEncoder, TextDecoder, URL, Blob, AbortController, crypto: require('crypto').webcrypto,
        matchMedia: () => ({ matches: false, addEventListener: noop, addListener: noop }), innerWidth: 1200, innerHeight: 800,
        MutationObserver: function() { this.observe = noop; this.disconnect = noop; }, ResizeObserver: function() { this.observe = noop; },
        performance: { now: () => reloj }, history: {}, screen: {}, getComputedStyle: () => ({ getPropertyValue: () => '' }), btoa, atob, HTMLElement: function() {}, Element: function() {}, Image: function() {}, indexedDB: idbFalso(disco.idb) };
    sb.window = sb; sb.globalThis = sb; sb.self = sb;
    vm.createContext(sb);
    ARCHIVOS.forEach(s => s.runInContext(sb));
    const run = c => vm.runInContext(c, sb);
    const E = { id, disco, avisos, sb, run, get: (c) => JSON.parse(run('JSON.stringify(' + c + ')') || 'null') };
    sb.__aviso = m => avisos.push(String(m));
    run(`showToast = function(m) { __aviso(m); };
         invState = invState || {}; pnState = pnState || {};
         authGetCurrentUserName = function() { return ${JSON.stringify(opts.quien || id)}; }; authGetCurrentUser = function() { return { name: ${JSON.stringify(opts.quien || id)} }; }; authCan = function() { return true; }; authRequire = function() { return true; };
         tpRender = tpRefreshFamilies = invRender = pnRender = copRender = function() {}; tpUpdateBadges = function() {};
         fbVehiclesSync = function() { return Promise.resolve({ ok: true }); }; fbVehiclesSyncSoon = function() {}; fbAuditAfterPull = fbAuditFlushSoon = function() {}; fbRegCheck = function() { return Promise.resolve(); };
         fbSync.review.state = 'none'; fbUpdateStationMeta = function() {}; _fbReviewStampOk = function() {}; fbQuotaCheck = function() { return { allowed: true }; };
         fbSync.enabled = true; fbSync.stationId = 'KIA-EMLAB'; fbSync.status = 'connected'; fbSync._pullCompleted = true;
         _fbIdTokenPromise = function() { return Promise.resolve('t'); };`);
    // La escucha: entrega cada documento que cambia (en desorden de llaves, como Firestore).
    if (!opts.sinEscucha) S.oyentes.push(name => {
        const col = (/\/stations\/KIA-EMLAB\/(testplan|inventory|panel|cop|homolog)\/current$/.exec(name) || [])[1];
        if (!col || !vivo.si || disco.sinRed || E.sordo) return;
        const d = plano(S.docs[name]);
        prog(() => { sb.__d = d; run(`_lv.src[${JSON.stringify(col)}] = { ok: true, unsub: function() {} }; _liveOnSnap(${JSON.stringify(col)}, __d)`); }, 150);
    });
    E.cerrar = () => { vivo.si = false; cola = cola.filter(t => t.dev !== id); return disco; };
    E.sync = (col, chk) => { run(`liveRun(${JSON.stringify(col)}, { check: ${chk !== false} })`); };
    return E;
}

let fallas = 0, buenas = 0;
const ok = (n, c, d) => { if (c) buenas++; else fallas++; console.log((c ? '  ok  ' : '  FALLA  ') + n + (c || d === undefined ? '' : '  → ' + (typeof d === 'string' ? d : JSON.stringify(d)))); };
const seccion = t => console.log('\n── ' + t);

const M = { nube, plano, avanzar, equipo, ok, seccion, vm };
Object.defineProperties(M, { reloj: { get: () => reloj, set: v => { reloj = v; } }, cola: { get: () => cola, set: v => { cola = v; } },
    fallas: { get: () => fallas }, buenas: { get: () => buenas } });
module.exports = M;
