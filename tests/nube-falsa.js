// [3.44.0] Firestore falso para las pruebas de sincronización: documentos en memoria con hora
// del servidor, commit atómico con precondiciones, lectura parcial (mask) y runQuery por serverTs.
// Lo usan envivo.node.js (equipos en `vm`) y v3440.e2e.js (dos navegadores).
const RAIZ = 'projects/kia-emlab-test-system/databases/(default)/documents/stations/KIA-EMLAB/';

function nube(ahora) {
    const S = { docs: {}, extra: 0, commits: [], gets: [], casFails: 0, caida: false, perderRespuesta: 0, antesDeCommit: null, raiz: RAIZ, oyentes: [] };
    let ultima = 0;
    // Hora del servidor: siempre avanza, con microsegundos como la de verdad.
    const hora = () => { ultima = Math.max(ultima + 1, ahora()); return new Date(ultima).toISOString().replace('Z', '123Z'); };
    const r = (status, body) => ({ status, body });
    const nombre = url => decodeURIComponent(url.replace(/^https:\/\/firestore\.googleapis\.com\/v1\//, '').replace(/\?.*$/, ''));
    S.doc = p => { const k = Object.keys(S.docs).find(n => n.endsWith('/stations/KIA-EMLAB/' + p)); return k ? S.docs[k] : null; };
    S.escribir = (name, fields) => { const ts = hora(); S.docs[name] = { name, fields: Object.assign({}, fields, { updatedAt: { timestampValue: ts } }), updateTime: ts, createTime: ts }; S.oyentes.forEach(f => f(name)); };
    /** Atiende una petición. → {status, body} o lanza (sin red). */
    S.atender = (url, method, bodyText) => {
        if (S.caida) throw new Error('Failed to fetch');
        method = method || 'GET';
        if (/:commit(\?|$)/.test(url)) {
            const body = JSON.parse(bodyText);
            if (S.antesDeCommit) { const h = S.antesDeCommit; S.antesDeCommit = null; h(body); }
            const roto = body.writes.find(w => {
                const cd = w.currentDocument, d = S.docs[(w.update || w.transform || {}).name || w.delete];
                if (!cd) return false;
                if (cd.exists === false) return !!d;
                if (cd.exists === true) return !d;
                return cd.updateTime ? !d || d.updateTime !== cd.updateTime : false;
            });
            if (roto) { S.casFails++; return r(400, { error: { status: 'FAILED_PRECONDITION', message: 'the stored version does not match the required base version' } }); }
            const ts = hora();
            body.writes.forEach(w => {
                if (w.delete) { delete S.docs[w.delete]; return; }
                const n = w.update.name, base = w.updateMask && S.docs[n] ? S.docs[n].fields : {};
                const f = Object.assign({}, base, w.update.fields);
                (w.updateTransforms || []).forEach(t => { f[t.fieldPath] = { timestampValue: ts }; });
                S.docs[n] = { name: n, fields: f, updateTime: ts, createTime: (S.docs[n] || {}).createTime || ts };
                S.commits.push(n.split('/stations/KIA-EMLAB/')[1] || n);
                S.oyentes.forEach(o => o(n));
            });
            if (S.perderRespuesta > 0) { S.perderRespuesta--; throw new Error('Failed to fetch'); }
            return r(200, { writeResults: body.writes.map(() => ({ updateTime: ts })), commitTime: ts });
        }
        if (/:runQuery(\?|$)/.test(url)) {
            const q = JSON.parse(bodyText).structuredQuery, parent = nombre(url).replace(/:runQuery$/, '');
            const pre = parent + '/' + q.from[0].collectionId + '/';
            const rows = Object.keys(S.docs).filter(n => n.indexOf(pre) === 0 && n.slice(pre.length).indexOf('/') < 0).map(n => ({ document: S.docs[n] }));
            return r(200, rows.length ? rows : [{ readTime: hora() }]);
        }
        const n = nombre(url);
        if (method === 'PATCH') {
            const m = (url.match(/updateMask\.fieldPaths=[^&]+/g) || []).length;
            const ts = hora(), f = JSON.parse(bodyText).fields || {};
            S.docs[n] = { name: n, fields: m && S.docs[n] ? Object.assign({}, S.docs[n].fields, f) : f, updateTime: ts };
            S.oyentes.forEach(o => o(n));
            return r(200, S.docs[n]);
        }
        if (method === 'DELETE') { delete S.docs[n]; return r(200, {}); }
        const corto = n.split('/stations/KIA-EMLAB/')[1] || n;
        if (!S.docs[n]) {
            const hijos = Object.keys(S.docs).filter(k => k.indexOf(n + '/') === 0 && k.slice(n.length + 1).indexOf('/') < 0).map(k => S.docs[k]);
            if (n.split('/').length % 2 === 0) return r(200, { documents: hijos });
            return r(404, { error: { status: 'NOT_FOUND', message: 'Document not found' } });
        }
        const campos = (url.match(/mask\.fieldPaths=([^&]+)/g) || []).map(x => decodeURIComponent(x.split('=')[1]));
        S.gets.push(corto + (campos.length ? '?' : ''));
        if (!campos.length) return r(200, S.docs[n]);
        const f = {};
        campos.forEach(c => { if (S.docs[n].fields[c]) f[c] = S.docs[n].fields[c]; });
        return r(200, { name: n, fields: f, updateTime: S.docs[n].updateTime });
    };
    S.fetch = (url, init) => new Promise((ok, no) => {
        let x;
        try { x = S.atender(String(url), init && init.method, init && init.body); } catch (e) { return no(e); }
        const texto = JSON.stringify(x.body);
        ok({ ok: x.status >= 200 && x.status < 300, status: x.status, json: () => Promise.resolve(JSON.parse(texto)), text: () => Promise.resolve(texto) });
    });
    return S;
}

/** Valor REST → valor JS (para mirar lo que quedó en la nube y para el SDK falso). */
function decodificar(v) {
    if (!v) return null;
    if ('nullValue' in v) return null;
    if ('integerValue' in v) return Number(v.integerValue);
    if ('arrayValue' in v) return (v.arrayValue.values || []).map(decodificar);
    if ('mapValue' in v) { const o = {}; Object.keys(v.mapValue.fields || {}).sort().reverse().forEach(k => { o[k] = decodificar(v.mapValue.fields[k]); }); return o; }
    return v[Object.keys(v)[0]];
}
const plano = doc => { const o = {}; Object.keys((doc && doc.fields) || {}).forEach(k => { o[k] = decodificar(doc.fields[k]); }); return o; };

module.exports = { nube, decodificar, plano };
