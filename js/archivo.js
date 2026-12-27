/* ══════════════════════════════════════════════════════════════════════════════════════════════════
   [3.52.0] EL ARCHIVO DE CONSUMIBLES — lo que ya cerró sale del documento de todos los días.

   Consumibles viaja como UN documento con tope de 1 MB. Con la ronda dos veces al día y una foto de los
   cilindros por prueba, crece ~220 KB al mes (medido): llegaba al tope en menos de 5 meses, y entonces
   deja de compartirse entre equipos.

   Ahora:
     · El documento de todos los días lleva COMPLETOS el mes en curso y el anterior.
     · Lo de antes va, completo, a un documento por mes: `invarchive/2027-01-g` (lecturas) y `-u` (qué
       cilindros se usaron en cada prueba). Se trae solo cuando alguien lo pide.
     · En el de todos los días queda, de cada mes archivado, la última lectura de cada semana: de ahí salen
       la Lista de consumibles, el nivel, el ritmo y las gráficas, sin ir a la nube.

   REGLA QUE NO SE ROMPE: nada se quita de aquí sin haber comprobado que ESE dato está en el archivo.
   Repetirlo es inofensivo: el archivo se junta por identidad, así que si otro equipo regresa lecturas
   viejas, se vuelven a guardar en su mes y se vuelven a quitar.
   ══════════════════════════════════════════════════════════════════════════════════════════════════ */

var INV_ARCH_COL = 'invarchive';
var INV_ARCH_KEEP_MONTHS = 2;                 // el mes en curso y el anterior, completos
var INV_ARCH_WEEKLY_DAYS = 400;               // la lectura semanal se queda poco más de un año (la Lista pide el diciembre anterior)
var INV_ARCH_KEEP_LAST = 3;                   // las últimas lecturas de un cilindro nunca se quitan, sean de cuando sean
var INV_ARCH_RETRY_MS = 6 * 3600000;          // cada cuánto vuelve a mirar un equipo que ya miró

// ── 1. Qué se archiva y qué se queda (PURAS) ──

function _archMonth(iso) { return String(iso || '').slice(0, 7); }
function _archShiftMonth(ym, n) {
    var y = +ym.slice(0, 4), m = +ym.slice(5, 7) - 1 + n;
    return (y + Math.floor(m / 12)) + '-' + String(((m % 12) + 12) % 12 + 1).padStart(2, '0');
}
/** Primer mes que se queda completo. PURA. */
function invArchCut(today, keep) { return _archShiftMonth(_archMonth(today), 1 - (keep || INV_ARCH_KEEP_MONTHS)); }

/** La versión de una lectura: si alguien la corrige después de archivada, cambia y se vuelve a archivar. PURA. */
function _archVer(r) { return String(r.at || '1') + '/' + _archVal(r); }
function _archVal(r) { return r.psi !== undefined ? r.psi : r.level; }      // un cilindro lleva psi; un tambo, litros
function _archUseKey(u) { return u.timestamp ? 't:' + u.timestamp : 'c:' + stableStringify(u); }
function _archClean(r) { var c = Object.assign({}, r); delete c.arch; return c; }

/** Las lecturas que cierran cada semana de la Lista de consumibles: {llave: true}. PURA. */
function _archWeekly(humans, histK, desde) {
    var keep = {}, meses = {};
    humans.forEach(function(r) { meses[_archMonth(r.date)] = true; });
    Object.keys(meses).forEach(function(ym) {
        var y = +ym.slice(0, 4), m = +ym.slice(5, 7), K = histK[ym] || _icMondaysIn(y, m).length;
        for (var k = 1; k <= K; k++) {
            var end = invConsWeekEnd(y, m, k, K), last = null;
            if (end < desde) continue;
            humans.forEach(function(r) { if (_archMonth(r.date) === ym && r.date <= end) last = r; });
            if (last) keep[invReadingKey(last)] = true;
        }
    });
    return keep;
}

/**
 * LA definición de qué sale del documento de todos los días. PURA: no toca `state`.
 * @param opts {keep: meses completos, done: {mes: {g:{id:{r:[…]}}, u:[…]}}}
 *   Sin `done` dice qué archivar. Con `done` (lo que YA está en la nube) arma el estado recortado y
 *   solo quita lo que encuentra ahí, igual.
 * En `g`, un cilindro va por su id y un tambo por 't:' + id.
 * @returns {cut, months:{mes:{g, u}}, n, gases, fuelTanks, usageLog, removed}
 */
function invArchPlan(state, today, opts) {
    opts = opts || {};
    var cut = invArchCut(today, opts.keep), done = opts.done || null, months = {}, n = 0, removed = 0;
    var t = new Date(Date.parse(today + 'T12:00:00Z') - INV_ARCH_WEEKLY_DAYS * 86400000).toISOString().slice(0, 10);
    var mes = function(ym) { return months[ym] || (months[ym] = { g: {}, u: [] }); };
    var histK = {};
    (state.consHistory || []).forEach(function(h) {
        Object.keys((h && h.weeks) || {}).concat((h && h.layout) || []).forEach(function(id) {
            var p = /^(\d{4}-\d{2})-S(\d+)$/.exec(id);
            if (p) histK[p[1]] = Math.max(histK[p[1]] || 0, +p[2]);
        });
    });

    var recorta = function(pre) { return function(g) {
        if (!g) return g;
        var id = pre + g.id;
        var rs = (g && g.readings) || [];
        if (!rs.some(function(r) { return r && r.date && _archMonth(r.date) < cut; })) return g;
        var humans = rs.filter(function(r) { return r && r.date && !r.auto; }).slice().sort(invReadingCmp);
        var ultima = humans.length ? humans[humans.length - 1].date : '';
        var viejas = humans.filter(function(r) { return _archMonth(r.date) < cut; });
        var semana = _archWeekly(viejas, histK, t);
        var enNube = {};
        if (done) viejas.forEach(function(r) {
            var d = ((done[_archMonth(r.date)] || {}).g || {})[id];
            if (d && (d.r || []).some(function(x) { return invReadingKey(x) === invReadingKey(r) && _archVer(x) === _archVer(r); })) enNube[invReadingKey(r)] = true;
        });
        var cambio = false, out = [];
        rs.forEach(function(r) {
            if (!r || !r.date) { out.push(r); return; }
            // Una estimación con una medición posterior ya no dice nada (el descuento de cada prueba vive en su registro de uso).
            if (r.auto) { if (done && r.date < ultima) { cambio = true; removed++; } else out.push(r); return; }
            if (_archMonth(r.date) >= cut) { out.push(r); return; }
            var ya = r.arch === _archVer(r), k = invReadingKey(r);
            if (!ya) {
                var m = mes(_archMonth(r.date));
                (m.g[id] || (m.g[id] = { c: String(g.controlNo || g.name || ''), f: String(g.formula || ''), p: String(g.concNominal || ''), r: [] })).r.push(_archClean(r));
                n++;
            }
            if (!done || !(ya || enNube[k])) { out.push(r); return; }
            if (semana[k] || humans.indexOf(r) >= humans.length - INV_ARCH_KEEP_LAST) {
                if (ya) out.push(r);
                else { cambio = true; out.push(Object.assign({}, r, { arch: _archVer(r) })); }
            } else { cambio = true; removed++; }
        });
        if (!cambio) return g;
        // El nivel se mide contra la presión más alta que ha tenido. Se guarda como dato, no dejando esa
        // lectura suelta: un tramo de un año entre ella y la siguiente hundiría el ritmo de consumo.
        var c = Object.assign({}, g, { readings: out }), tope = pre ? 0 : invGasPeak(g);
        if (tope > invGasPeak({ readings: out })) {
            var de = humans.find(function(r) { return r.psi === tope; });
            c.peak = de ? { psi: tope, key: invReadingKey(de) } : g.peak;
        }
        return c;
    }; };
    var gases = (state.gases || []).map(recorta('')), tanks = (state.fuelTanks || []).map(recorta('t:'));

    var visto = {}, usage = [];
    (state.usageLog || []).forEach(function(u) {
        if (!u || !u.date || _archMonth(u.date) >= cut) { usage.push(u); return; }
        if (u.arch) { if (done && u.date < t) { removed++; return; } if (visto[_archUseKey(u)]) { removed++; return; } visto[_archUseKey(u)] = true; usage.push(u); return; }
        mes(_archMonth(u.date)).u.push(u); n++;
        var key = _archUseKey(u);
        var esta = done && (((done[_archMonth(u.date)] || {}).u) || []).some(function(x) { return _archUseKey(x) === key && String(x.vin || '') === String(u.vin || ''); });
        if (!esta) { usage.push(u); return; }
        removed++;
        if (visto[key]) return;
        visto[key] = true;
        var lig = { arch: 1 };
        ['date', 'vin', 'configCode', 'purpose', 'regulation', 'cycle', 'timestamp', 'gasFormula', 'fuelDeducted'].forEach(function(k) { if (u[k] !== undefined && u[k] !== '' && u[k] !== null) lig[k] = u[k]; });
        var f = {};
        (u.cylinders || []).forEach(function(c) { if (c && c.formula) f[c.formula] = true; });
        if (Object.keys(f).length) lig.formulas = Object.keys(f);
        if (u.date >= t) usage.push(lig);
    });
    return { cut: cut, months: months, n: n, gases: gases, fuelTanks: tanks, usageLog: usage, removed: removed };
}

/** Junta lo que ya había en un mes con lo nuevo; de la misma lectura gana la capturada después. PURA. */
function invArchMerge(a, b) {
    a = a || {}; b = b || {};
    var out = { g: {}, u: [] };
    [a, b].forEach(function(s) {
        Object.keys(s.g || {}).forEach(function(id) {
            var o = out.g[id] || (out.g[id] = { c: '', f: '', p: '', r: [] }), src = s.g[id], by = {};
            ['c', 'f', 'p'].forEach(function(k) { o[k] = src[k] || o[k]; });
            o.r.concat(src.r || []).forEach(function(r) {
                var k = invReadingKey(r), x = by[k], va = String((x && x.at) || ''), vb = String(r.at || '');
                if (!x || vb > va || (vb === va && stableStringify(r) > stableStringify(x))) by[k] = r;
            });
            o.r = Object.keys(by).sort().map(function(k) { return by[k]; });
        });
    });
    var us = {};
    (a.u || []).concat(b.u || []).forEach(function(u) { us[_archUseKey(u)] = u; });
    out.u = Object.keys(us).map(function(k) { return us[k]; }).sort(function(x, y) {
        var p = String(x.date) + (x.timestamp || ''), q = String(y.date) + (y.timestamp || '');
        return p < q ? -1 : p > q ? 1 : 0;
    });
    return out;
}

/** El cilindro con sus lecturas archivadas puestas en su lugar (copia; lo de aquí gana). PURA. */
function invArchOverlay(g, meses) {
    var por = {}, n = 0;
    (meses || []).forEach(function(m) { (((m && m.g) || {})[g.id] || { r: [] }).r.forEach(function(r) { por[invReadingKey(r)] = r; n++; }); });
    if (!n) return g;
    var vivas = (g.readings || []).filter(function(r) {
        var o = r && !r.auto && por[invReadingKey(r)];
        if (o && String(o.at || '') > String(r.at || '')) return false;
        if (o) delete por[invReadingKey(r)];
        return true;
    });
    return Object.assign({}, g, { readings: vivas.concat(Object.keys(por).map(function(k) { return por[k]; })).sort(invReadingCmp) });
}

// ── 2. La nube ──

var _arch = { mem: {}, load: {}, running: null, lastTry: 0, traceAll: false };

function _archDoc(ym, kind) { return INV_ARCH_COL + '/' + ym + '-' + kind; }
/** Un documento del archivo → {data, ut}; si no existe, {data: null, ut: ''}. */
function _archGet(ym, kind) {
    return _fbBugsRestSend('GET', _archDoc(ym, kind), null).then(function(doc) {
        fbQuotaRecord('read');
        var o = _fbBugsRestDocToObj(doc);
        return { data: JSON.parse(o.json || 'null'), ut: doc.updateTime || '' };
    }, function(err) { if (_fbBkIsNotFound(err)) return { data: null, ut: '' }; throw err; });
}

/** Suma `add` a un documento del archivo sin pisar lo que otro equipo escriba a la vez. → lo que quedó. */
function _archPut(ym, kind, add, tries) {
    return _archGet(ym, kind).then(function(cur) {
        var a = {}, b = {};
        a[kind] = cur.data || undefined; b[kind] = add;
        var data = invArchMerge(a, b)[kind];
        if (cur.data && stableStringify(cur.data) === stableStringify(data)) return data;
        var q = fbQuotaCheck('write');
        if (!q.allowed) throw new Error(q.reason);
        var campos = { json: JSON.stringify(data), month: ym, kind: kind, writer: FB_DEVICE_ID }, fields = {};
        if (fbFirestoreDocSize(campos, ['stations', fbSync.stationId, INV_ARCH_COL, ym + '-' + kind]) > FB_DOC_SAFE_BYTES) throw new Error('El archivo de ' + ym + ' no cabe en un documento');
        Object.keys(campos).forEach(function(k) { fields[k] = fbToFirestoreValue(campos[k]); });
        return _fbAuditCommit([{ update: { name: _fbStationDocName(_archDoc(ym, kind)), fields: fields },
            currentDocument: cur.ut ? { updateTime: cur.ut } : { exists: false },
            updateTransforms: [{ fieldPath: 'serverTs', setToServerValue: 'REQUEST_TIME' }] }]).then(function() { return data; }, function(err) {
            if (_fbAuditAlreadyThere(err) && (tries || 0) < 4) return _archPut(ym, kind, add, (tries || 0) + 1);
            throw err;
        });
    });
}

/** ¿Toca archivar? Lo llama el ciclo de Consumibles al terminar bien (o cuando el documento ya no cabe: `force`). */
function invArchMaybe(force) {
    if (_arch.running || (!force && Date.now() - _arch.lastTry < INV_ARCH_RETRY_MS)) return;
    if (!liveEnabled('inventory') || !_lvMod('inventory').base || (typeof fbReviewHolds === 'function' && fbReviewHolds('inventory'))) return;
    _arch.lastTry = Date.now();
    setTimeout(function() { invArchRun(force ? 1 : INV_ARCH_KEEP_MONTHS); }, force ? 0 : 4000);
}

/** Archiva lo que toca: primero a la nube, luego se comprueba, y hasta entonces se quita de aquí. */
function invArchRun(keep) {
    if (_arch.running) return _arch.running;
    var hoy = localToday(), p = invArchPlan(invState, hoy, { keep: keep }), yms = Object.keys(p.months).sort(), done = {};
    if (!p.n) return Promise.resolve({ n: 0 });
    var seq = Promise.resolve();
    yms.forEach(function(ym) {
        done[ym] = { g: {}, u: [] };
        ['g', 'u'].forEach(function(kind) {
            var add = p.months[ym][kind];
            if (!Object.keys(add).length) return;
            seq = seq.then(function() { return _archPut(ym, kind, add); }).then(function(d) { done[ym][kind] = d; delete _arch.mem[ym]; });
        });
    });
    _arch.running = seq.then(function() { return _archApply(done, hoy, keep); }).then(function(r) { _arch.running = null; return r; }, function(err) {
        _arch.running = null;
        console.warn('Archivo de Consumibles:', err && err.message);
        return { n: 0, error: (err && err.message) || 'error' };
    });
    return _arch.running;
}

/** Recorta lo de aquí con lo comprobado. Síncrona: entre leer el estado y escribirlo no cabe una captura. */
function _archApply(done, hoy, keep) {
    var q = invArchPlan(invState, hoy, { keep: keep, done: done }), antes = JSON.stringify(invState).length;
    [['gases', q.gases], ['fuelTanks', q.fuelTanks]].forEach(function(par) {
        par[1].forEach(function(g, i) {
            var viejo = invState[par[0]][i];
            if (g === viejo) return;
            if (g.peak) viejo.peak = g.peak;
            viejo.readings = g.readings;                              // el mismo objeto: una pantalla abierta sigue apuntando a él
            if (viejo._rev) viejo._rev = revContentHash(viejo);       // archivar no es editar: la huella cambia y `updatedAt` no (23.5)
        });
    });
    invState.usageLog = q.usageLog;
    var hasta = _archShiftMonth(q.cut, -1), prev = invState.archive || {}, meses = {};
    (prev.months || []).concat(Object.keys(done)).forEach(function(m) { meses[m] = true; });
    invState.archive = { through: hasta > (prev.through || '') ? hasta : prev.through, months: Object.keys(meses).sort(), at: new Date().toISOString() };
    try { invUpdateConsumptionModel(); } catch (e) {}
    _liveStore('inventory');
    liveSoon('inventory', 0);
    var kb = Math.round((antes - JSON.stringify(invState).length) / 1024);
    auditLog('inv', 'consumibles_archivados', { type: 'inventory', label: Object.keys(done).sort().join(', ') },
        q.removed + ' registros pasaron al archivo (' + kb + ' KB menos en cada equipo)', { before: { kb: Math.round(antes / 1024) }, after: { kb: Math.round(antes / 1024) - kb } });
    liveMarkRemote('inv');
    if (typeof invRender === 'function') invRender();
    return { n: q.removed, kb: kb, months: Object.keys(done) };
}

// ── 3. Leer el archivo ──

function _archIdb(fn) {
    return new Promise(function(res) {
        try {
            var rq = indexedDB.open('kia_emlab_inv_archive', 1);
            rq.onupgradeneeded = function(e) { e.target.result.createObjectStore('m'); };
            rq.onerror = rq.onblocked = function() { res(null); };
            rq.onsuccess = function(e) {
                var d = e.target.result, r = fn(d.transaction('m', 'readwrite').objectStore('m'));
                r.onsuccess = function() { d.close(); res(r.result || null); };
                r.onerror = function() { d.close(); res(null); };
            };
        } catch (e) { res(null); }
    });
}

/** ¿Este mes está en el archivo? */
function invArchHas(ym) { return !!(invState.archive && (invState.archive.months || []).indexOf(ym) >= 0); }

/** Un mes del archivo → {g, u}. De la nube; sin red, la última copia que este equipo haya abierto. */
function invArchLoad(ym) {
    if (_arch.mem[ym]) return Promise.resolve(_arch.mem[ym]);
    if (_arch.load[ym]) return _arch.load[ym];
    var fin = function(m) { _arch.mem[ym] = m; delete _arch.load[ym]; return m; };
    _arch.load[ym] = Promise.all([_archGet(ym, 'g'), _archGet(ym, 'u')]).then(function(x) {
        var m = { g: x[0].data || {}, u: x[1].data || [] };
        _archIdb(function(st) { return st.put(m, ym); });
        return fin(m);
    }, function(err) {
        return _archIdb(function(st) { return st.get(ym); }).then(function(m) {
            if (m) return fin(m);
            delete _arch.load[ym];
            throw err;
        });
    });
    return _arch.load[ym];
}

/** Los cilindros con lo archivado de estos días encima. → {gases, missing: meses que faltan por traer} */
function invArchGasesFor(days) {
    var yms = {}, meses = [], missing = [];
    days.forEach(function(d) { if (invArchHas(_archMonth(d))) yms[_archMonth(d)] = true; });
    Object.keys(yms).forEach(function(ym) { if (_arch.mem[ym]) meses.push(_arch.mem[ym]); else missing.push(ym); });
    return { gases: meses.length ? invState.gases.map(function(g) { return invArchOverlay(g, meses); }) : invState.gases, missing: missing };
}

/** Lo usado en cada prueba: lo de aquí más lo archivado que ya se trajo. El VIN corregido después manda. */
function invArchUsage() {
    var vivos = invState.usageLog || [];
    if (!_arch.traceAll) return vivos;
    var vin = {}, tiene = {}, out = [];
    vivos.forEach(function(u) { if (u.arch) vin[_archUseKey(u)] = u.vin; else { tiene[_archUseKey(u)] = true; out.push(u); } });
    Object.keys(_arch.mem).forEach(function(ym) {
        (_arch.mem[ym].u || []).forEach(function(u) {
            var k = _archUseKey(u);
            if (tiene[k]) return;
            out.push(vin[k] !== undefined && vin[k] !== u.vin ? Object.assign({}, u, { vin: vin[k] }) : u);
        });
    });
    return out;
}

/** El renglón que ofrece buscar en lo archivado (Trazabilidad). */
function invArchTraceHTML() {
    var ms = (invState.archive && invState.archive.months) || [];
    if (!ms.length || _arch.traceAll) return '';
    return '<div class="arch-more">Aquí salen las pruebas desde ' + _archMonthName(_archShiftMonth(invState.archive.through, 1)) + '. ' +
        '<button type="button" class="tp-btn tp-btn-ghost" onclick="invArchTraceAll(this)">Buscar también en las anteriores</button></div>';
}
function _archMonthName(ym) { return _INV_SHEET_MONTHS[+ym.slice(5, 7) - 1].toLowerCase() + ' ' + ym.slice(0, 4); }
function invArchTraceAll(btn) {
    uiExplainDisabled(btn, 'Trayendo las anteriores…');
    Promise.all(((invState.archive && invState.archive.months) || []).map(invArchLoad)).then(function() {
        _arch.traceAll = true;
        if (document.getElementById('inv-trace-mode')) invTraceSearch();
    }, function() { uiExplainDisabled(btn, ''); showToast('Para buscar en las anteriores hace falta internet.', 'warning'); });
}
