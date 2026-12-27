// ╔══════════════════════════════════════════════════════════════════════╗
// ║  [3.44.0] EN VIVO — Plan, Consumibles, Datos, CoP y Homologación     ║
// ║                                                                      ║
// ║  Estos cinco módulos viajan como UN documento cada uno               ║
// ║  (stations/{ws}/{módulo}/current). Hasta 3.43.0 cada guardado lo     ║
// ║  reemplazaba entero: si dos equipos guardaban casi a la vez, el      ║
// ║  segundo borraba lo del primero, y solo Plan y Consumibles se        ║
// ║  escuchaban.                                                         ║
// ║                                                                      ║
// ║  Ahora hay UN ciclo por módulo: leer la versión de la nube → juntar  ║
// ║  campo por campo contra la última versión que este equipo tuvo (la   ║
// ║  BASE) → subir solo si nadie escribió en medio. Es la misma idea que ║
// ║  ya usaban los vehículos (fbVehMerge3, 3.18.0).                      ║
// ║                                                                      ║
// ║  liveMerge3 es PURA. Nada de aquí decide sobre vehículos.            ║
// ╚══════════════════════════════════════════════════════════════════════╝

var LIVE_COLS = ['testplan', 'inventory', 'panel', 'cop', 'homolog'];
var LIVE_LABELS = { cop15: 'Pruebas', testplan: 'Plan', inventory: 'Consumibles', panel: 'Datos', cop: 'CoP', homolog: 'Homologación' };

/** Claves que son de CADA equipo (pantalla, guardas, cachés): viajan, pero nunca se comparan ni se aplican. */
var LIVE_LOCAL_KEYS = {
    testplan: ['activeTab', '_migr', '_lastSave', '_syncBase'],
    inventory: ['activeTab', 'consumption', 'f11Seed', '_factory', '_syncBase'],
    panel: ['activeTab', 'matrixCols', 'opsSchema', '_syncBase'],
    cop: ['view', 'region', 'familyKey', 'familyLabel', 'vehicles', 'present', 'ovFilter', 'ovHidden', 'spc',
          'showTable', 'showFormula', 'regulation', 'fuelType', 'activePolls', 'copSchema', '_syncBase'],
    homolog: ['updatedAt', '_syncBase']
};

// ══════════════════════════════════════════════════════════════════════
// 1. La fusión a tres bandas (PURA)
// ══════════════════════════════════════════════════════════════════════

function _liveIsMap(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }

/** La hora de un registro: la que lo hace comparable con su otra copia. PURA. */
function _liveStampOf(v) {
    if (!_liveIsMap(v)) return '';
    return String(v.updatedAt || v.at || v.timestamp || '');
}

/** La identidad de un elemento de una lista. PURA. `name` = la clave donde vive la lista. */
function liveItemKey(col, name, item) {
    if (!_liveIsMap(item)) return 'v:' + stableStringify(item);
    var k = '';
    if (col === 'testplan') {
        if (name === 'testedList') k = _fbTestedKey(item);
        else if (name === 'weeklyPlans') k = _fbPlanKey(item);
        else if (name === 'items') k = _fbPlanItemKey(item);
        else if (name === 'planData') k = item.desc || '';
    } else if (col === 'inventory') {
        if (name === 'gases') k = _fbGasKey(item);
        else if (name === 'equipment') k = _fbEquipKey(item);
        else if (name === 'fuelTanks') k = String(item.id || item.name || '');
        else if (name === 'readings') k = item.date ? item.date + '|' + (item.auto ? 'auto' : (item.shift === 'pm' ? 'pm' : 'am')) : '';
        else if (name === 'calHistory') k = item.date ? item.date + '|' + (item.certNo || '') : '';
        else if (name === 'gasTypes') k = item.name || '';
    } else if (col === 'cop') {
        if (name === 'vehicles') k = String(item.vin || '').trim().toUpperCase() || '(vacía)';
    } else if (col === 'homolog') {
        if (name === 'catalog') k = String(item.workOrder || item.mcCode || '').trim().toUpperCase().replace(/[\s\-_/]+/g, '');
        else if (name === 'ipFamilies') k = String(item.code || '').trim().toUpperCase().replace(/[\s\-_/]+/g, '');
    } else if (col === 'panel') {
        if (name === 'operators') k = item.id != null ? 'id:' + item.id : 'nm:' + (item.name || '');
    }
    if (k) return 'k:' + k;
    if (item.id != null && item.id !== '') return 'id:' + item.id;
    if (item.planId) return 'p:' + item.planId;
    if (item.uid) return 'u:' + item.uid;
    return 'c:' + stableStringify(item);      // sin identidad: vale por su contenido
}

/** Lista → {keys, map}. Dos elementos con la misma identidad se numeran, no se pisan. PURA. */
function _liveIndex(col, name, list) {
    var keys = [], map = {}, seen = {};
    (list || []).forEach(function(x) {
        var k = liveItemKey(col, name, x);
        var n = (seen[k] = (seen[k] || 0) + 1);
        if (n > 1) k += '#' + n;
        keys.push(k); map[k] = x;
    });
    return { keys: keys, map: map };
}

/** Orden final: el de la nube, salvo que solo este equipo haya reordenado. PURA. */
function _liveOrder(bk, lk, rk, keep) {
    var reord = function(a, b) {
        var inB = {}, inA = {};
        b.forEach(function(k) { inB[k] = true; });
        a.forEach(function(k) { inA[k] = true; });
        return a.filter(function(k) { return inB[k]; }).join('\u0001') !== b.filter(function(k) { return inA[k]; }).join('\u0001');
    };
    var mine = bk && reord(bk, lk) && !reord(bk, rk);
    var first = mine ? lk : rk, second = mine ? rk : lk;
    var out = first.filter(function(k) { return keep[k]; });
    var at = {};
    out.forEach(function(k) { at[k] = true; });
    second.forEach(function(k, i) {
        if (!keep[k] || at[k]) return;
        // Después de su vecino anterior: lo agregado aquí queda donde se agregó.
        var pos = 0;
        for (var j = i - 1; j >= 0; j--) if (at[second[j]]) { pos = out.indexOf(second[j]) + 1; break; }
        out.splice(pos, 0, k);
        at[k] = true;
    });
    return out;
}

/** ¿Este registro se queda entero de un lado (una marca, una lectura) en vez de mezclarse por campo? PURA. */
function _liveAtomic(name, inMap, l, r) {
    if (name === 'readings' || name === 'saved') return true;         // una lectura o un juicio nunca se mezcla
    if (!inMap) return false;
    return !!(_liveStampOf(l) || _liveStampOf(r));                    // marcas por clave: motivo, semana, tabla…
}

function _liveM3(ctx, name, inMap, b, l, r) {
    if (l === r) return l;
    var sl = stableStringify(l), sr = stableStringify(r);
    if (sl === sr) return l;
    var sb = b === undefined ? undefined : stableStringify(b);
    if (sb !== undefined) {
        if (sb === sl) return (r === undefined && ctx.noDel) ? l : r;     // aquí no se tocó
        if (sb === sr) return l;                                          // allá no se tocó
    }
    // Los dos lo cambiaron (o no hay con qué comparar).
    if (l === undefined) return r;                                        // editar gana a borrar
    if (r === undefined) return l;
    var stl = _liveStampOf(l), str = _liveStampOf(r);
    var prefer = (stl || str) && stl !== str ? (stl > str ? 'l' : 'r') : ctx.prefer;

    if (Array.isArray(l) && Array.isArray(r)) {
        var deObjetos = l.concat(r).every(_liveIsMap);
        if (!deObjetos) return prefer === 'l' ? l : r;                    // lista de textos o números: entera
        return _liveMergeList(ctx, name, Array.isArray(b) ? b : null, l, r);
    }
    if (_liveIsMap(l) && _liveIsMap(r)) {
        if (_liveAtomic(name, inMap, l, r)) {
            if (name === 'readings') return _liveMergeReading(ctx, l, r);
            return prefer === 'l' ? l : r;
        }
        return _liveMergeMap(ctx, name, _liveIsMap(b) ? b : null, l, r, prefer);
    }
    return prefer === 'l' ? l : r;
}

function _liveMergeMap(ctx, name, b, l, r, prefer) {
    var out = {}, keys = {}, prev = ctx.prefer;
    ctx.prefer = prefer;
    Object.keys(r).forEach(function(k) { keys[k] = true; });
    Object.keys(l).forEach(function(k) { keys[k] = true; });
    Object.keys(keys).forEach(function(k) {
        if (k === '_rev' || k === 'updatedAt') return;
        // La mesa de cada familia del CoP sí se junta por renglón y por celda.
        var v = _liveM3(ctx, k, name !== 'families', b ? b[k] : undefined, l[k], r[k]);
        if (v !== undefined) out[k] = v;
    });
    ctx.prefer = prev;
    if (l.updatedAt || r.updatedAt) out.updatedAt = String(l.updatedAt || '') > String(r.updatedAt || '') ? l.updatedAt : r.updatedAt;
    // La fusión no es una edición de este equipo: huella nueva sin mover updatedAt (regla de 23.5).
    if (('_rev' in l) || ('_rev' in r)) out._rev = revContentHash(out);
    return out;
}

function _liveMergeReading(ctx, l, r) {
    var la = String(l.at || ''), ra = String(r.at || '');
    return (la !== ra ? la > ra : ctx.prefer === 'l') ? l : r;
}

/** Lecturas que tomó `who` aquí y que ya no están: otra persona midió lo mismo y quedó la suya. PURA. */
function liveReadingsLost(antes, despues, who) {
    var out = [], val = function(x) { return x.psi !== undefined ? x.psi : x.level; };
    if (!who) return out;
    [['gases', 'gas'], ['fuelTanks', 'fuel']].forEach(function(par) {
        var N = _liveIndex('inventory', par[0], despues[par[0]]).map;
        (antes[par[0]] || []).forEach(function(g) {
            var n = N[liveItemKey('inventory', par[0], g)];
            if (!n) return;
            var R = _liveIndex('inventory', 'readings', n.readings).map;
            (g.readings || []).forEach(function(l) {
                var r = R[liveItemKey('inventory', 'readings', l)];
                if (!r || l.auto || r.auto || l.by !== who || val(l) === val(r)) return;
                out.push({ kind: par[1], id: g.id || '', label: g.controlNo || g.name || '', date: l.date, shift: l.shift === 'pm' ? 'pm' : 'am', kept: r, lost: l, lostSide: 'local' });
            });
        });
    });
    return out;
}

function _liveMergeList(ctx, name, b, l, r) {
    var B = b ? _liveIndex(ctx.col, name, b) : null, L = _liveIndex(ctx.col, name, l), R = _liveIndex(ctx.col, name, r);
    var res = {}, keep = {}, all = {};
    R.keys.concat(L.keys).forEach(function(k) { all[k] = true; });
    var extra = [];
    Object.keys(all).forEach(function(k) {
        var bv = B ? B.map[k] : undefined, lv = L.map[k], rv = R.map[k];
        // Dos reglas nuevas con el mismo número (cada equipo cuenta 1, 2, 3…) son dos reglas.
        if (name === 'rules' && bv === undefined && lv && rv && stableStringify(lv) !== stableStringify(rv) && B) {
            res[k] = rv; keep[k] = true; extra.push(lv); return;
        }
        var v = _liveM3(ctx, name, false, bv, lv, rv);
        if (v === undefined) return;
        res[k] = v; keep[k] = true;
    });
    var out = _liveOrder(B ? B.keys : null, L.keys, R.keys, keep).map(function(k) { return res[k]; });
    if (name === 'readings') out = _fbMergeReadings(out, []);             // en orden, y sin la estimada del día ya medido
    else if (name === 'timeline' || name === 'calHistory') {
        out = out.map(function(x, i) { return { x: x, i: i }; }).sort(function(p, q) {
            var a = String(p.x.date || p.x.timestamp || ''), c = String(q.x.date || q.x.timestamp || '');
            return a < c ? -1 : a > c ? 1 : p.i - q.i;
        }).map(function(o) { return o.x; });
    }
    extra.forEach(function(x) {
        var id = out.reduce(function(m, y) { return Math.max(m, Number(y.id) || 0); }, 0) + 1;
        out.push(Object.assign({}, x, { id: id }));
    });
    return out;
}

/** Lo que un campo suelto no puede saber: coherencia dentro de un registro ya mezclado. PURA (escribe en `m`). */
function _liveSettle(col, m) {
    if (col === 'testplan') {
        (m.weeklyPlans || []).forEach(function(p) {
            if (!p || !p.removedItems || !(p.items || []).some(function(it) { return fbPlanRowRemoved(p.removedItems, it); })) return;
            p.items = p.items.filter(function(it) { return !fbPlanRowRemoved(p.removedItems, it); });
            if (p._rev) p._rev = revContentHash(p);
        });
    } else if (col === 'inventory') {
        (m.fuelTanks || []).forEach(function(t) {
            var u = t && t.readings && t.readings.length ? t.readings[t.readings.length - 1] : null;
            if (u && typeof u.level === 'number' && t.currentLevel !== u.level) {
                t.currentLevel = u.level;
                if (t._rev) t._rev = revContentHash(t);
            }
        });
        // Una calibración registrada el día del envío o después termina el "enviado a calibrar".
        (m.equipment || []).forEach(function(e) {
            if (e && e.calOut && e.calOut.at && e.lastCalDate && e.lastCalDate >= String(e.calOut.at).slice(0, 10)) delete e.calOut;
        });
    }
    return m;
}

/**
 * LA fusión de un módulo entre equipos. PURA: no toca sus argumentos.
 * `base` = la última versión de la nube que este equipo incorporó. Lo que solo cambió un
 * lado, se toma; lo que cambiaron los dos se decide por campo (gana el registro editado más
 * tarde; sin hora, `opts.prefer`). Borrar en un lado y no tocar en el otro borra; borrar en
 * uno y editar en el otro conserva lo editado.
 * opts: {prefer: 'l'|'r', noDel: true si no se puede confiar en que "falta allá" sea un borrado}
 */
function liveMerge3(col, base, local, remote, opts) {
    opts = opts || {};
    var copia = function(x) { return x === undefined ? undefined : JSON.parse(JSON.stringify(x)); };
    var ctx = { col: col, prefer: opts.prefer === 'l' ? 'l' : 'r', noDel: !!opts.noDel };
    var l = copia(local) || {}, r = copia(remote) || {};
    var v = _liveMergeMap(ctx, '', copia(base) || null, l, r, ctx.prefer);
    return copia(_liveSettle(col, v));
}

// ══════════════════════════════════════════════════════════════════════
// 2. El dato de cada módulo en este equipo
// ══════════════════════════════════════════════════════════════════════

/** El estado del módulo en este equipo, como copia plana (o null). */
function liveRaw(col) {
    var s = null;
    if (col === 'testplan') s = typeof tpState !== 'undefined' ? tpState : null;
    else if (col === 'inventory') s = typeof invState !== 'undefined' ? invState : null;
    else if (col === 'panel') s = typeof pnState !== 'undefined' ? pnState : null;
    else { try { return JSON.parse(localStorage.getItem(col === 'cop' ? 'kia_cop_v1' : 'kia_homolog_v1')); } catch (e) { return null; } }
    return s ? JSON.parse(JSON.stringify(s)) : null;
}

/** Solo lo que comparten todos los equipos. PURA (devuelve otro objeto). */
function liveShared(col, raw) {
    var out = {}, no = LIVE_LOCAL_KEYS[col] || [];
    Object.keys(raw || {}).forEach(function(k) { if (no.indexOf(k) < 0 && raw[k] !== undefined && raw[k] !== null) out[k] = raw[k]; });
    if (col === 'cop' && out.families) {
        // El número de renglón de la mesa es de cada pantalla: la identidad de un renglón es su VIN.
        var f = {};
        Object.keys(out.families).forEach(function(k) {
            if (!k || !out.families[k]) return;
            f[k] = Object.assign({}, out.families[k]);
            if (Array.isArray(f[k].vehicles)) f[k].vehicles = f[k].vehicles.map(function(v) { var c = Object.assign({}, v); delete c.id; return c; });
        });
        out.families = f;
    }
    return out;
}

/** Guarda en este equipo sin volver a pedir una subida. */
function _liveStore(col) {
    try {
        if (col === 'testplan') localStorage.setItem('kia_testplan_v1', JSON.stringify(tpState));
        else if (col === 'inventory') localStorage.setItem('kia_lab_inventory', JSON.stringify(invState));
        else if (col === 'panel') localStorage.setItem('kia_panel_v1', JSON.stringify(pnState));
        return true;
    } catch (e) { console.warn('En vivo: no cupo ' + col + ' en este equipo', e); return false; }
}

function _liveAssign(state, shared, col) {
    var no = LIVE_LOCAL_KEYS[col];
    Object.keys(state).forEach(function(k) { if (no.indexOf(k) < 0 && state[k] !== null && !(k in shared)) delete state[k]; });
    Object.keys(shared).forEach(function(k) {
        // Lo que no cambió conserva su objeto: un arrastre o un modal abierto siguen apuntando a él.
        if (stableStringify(state[k]) !== stableStringify(shared[k])) state[k] = shared[k];
    });
}

/** Deja en este equipo el resultado de una fusión y repinta. */
function _liveApply(col, shared) {
    if (col === 'testplan') {
        _liveAssign(tpState, shared, col);
        if (typeof _tpNormalizePlans === 'function') _tpNormalizePlans();
        _liveStore(col);
        if (typeof _fbTpUISync === 'function') _fbTpUISync();
    } else if (col === 'inventory') {
        _liveAssign(invState, shared, col);
        if (typeof invGasRepair === 'function') { try { invGasRepair(); } catch (e) {} }
        if (typeof _invRevInit === 'function') _invRevInit();
        if (typeof invUpdateConsumptionModel === 'function') { try { invUpdateConsumptionModel(); } catch (e) {} }
        _liveStore(col);
        liveMarkRemote('inv');
        if (typeof invRender === 'function') invRender();
        if (typeof invUpdateBadges === 'function') invUpdateBadges();
    } else if (col === 'panel') {
        _liveAssign(pnState, shared, col);
        _liveStore(col);
        if (typeof pnSyncOperators === 'function') pnSyncOperators();
        if (typeof authRefreshCurrentRole === 'function') authRefreshCurrentRole();
        liveMarkRemote('pn');
        if (typeof tabCacheInvalidate === 'function') tabCacheInvalidate('pn');
        if (typeof pnRender === 'function') pnRender();
    } else if (col === 'cop') {
        var antes = liveRaw('cop') || {}, sale = {};
        LIVE_LOCAL_KEYS.cop.forEach(function(k) { if (antes[k] !== undefined) sale[k] = antes[k]; });
        Object.keys(shared).forEach(function(k) { sale[k] = shared[k]; });
        Object.keys(sale.families || {}).forEach(function(k) {
            _liveRowIds((sale.families[k] || {}).vehicles, ((antes.families || {})[k] || {}).vehicles);
        });
        localStorage.setItem('kia_cop_v1', JSON.stringify(sale));
        if (typeof copSyncReload === 'function') copSyncReload();
    } else if (col === 'homolog') {
        localStorage.setItem('kia_homolog_v1', JSON.stringify(Object.assign({}, shared, { updatedAt: new Date().toISOString() })));
        if (typeof homoSyncReload === 'function') homoSyncReload();
        if (typeof pnState !== 'undefined' && pnState && pnState.activeTab === 'pn-homolog' && typeof pnRender === 'function') {
            liveMarkRemote('pn'); pnRender();
        }
    }
}

/** Renglones de una mesa: el que ya estaba conserva su número (alguien puede estar tecleando en él). PURA (escribe en rows). */
function _liveRowIds(rows, prev) {
    if (!Array.isArray(rows)) return;
    var P = _liveIndex('cop', 'vehicles', prev || []), N = _liveIndex('cop', 'vehicles', rows), used = {}, max = 0;
    N.keys.forEach(function(k) { var p = P.map[k]; if (p && p.id) { N.map[k].id = p.id; used[p.id] = true; } else delete N.map[k].id; });
    rows.forEach(function(v) { max = Math.max(max, Number(v.id) || 0); });
    rows.forEach(function(v) { if (!v.id) v.id = ++max; });
}

// ══════════════════════════════════════════════════════════════════════
// 3. La base: la última versión de la nube que este equipo incorporó
// ══════════════════════════════════════════════════════════════════════
//
// Vive en IndexedDB y lleva un sello que TAMBIÉN se guarda dentro del módulo (_syncBase). Si
// al abrir no coinciden (se llenó el almacenamiento, se cerró a medias, se restauró un
// respaldo), la base no sirve y se junta como siempre, sin borrar nada: una copia vieja de
// este equipo nunca debe leerse como "aquí se borró todo".

var LIVE_IDB = 'kia_emlab_live_base', LIVE_IDB_STORE = 'mods';
var _lv = { mods: {}, readyP: null, src: {}, off: false, lastAll: 0, lastHere: 0, lastReconnect: 0, reconnects: 0, hiddenAt: 0,
            lastAudit: 0, lastMeta: 0, defer: [], timer: null, remoteRender: {}, arriveTimer: null };

function _lvMod(col) {
    return _lv.mods[col] || (_lv.mods[col] = { col: col, base: null, ut: '', absent: false, wid: '', inbox: null, running: null, queued: null,
        check: false, timer: null, firstAt: 0, dirtyAt: 0, cbs: [], fail: 0, retryAt: 0, echo: [], force: false });
}

function _liveIdb(cb) {
    var done = false, fin = function(x) { if (!done) { done = true; cb(x); } };
    try {
        if (typeof indexedDB === 'undefined' || !indexedDB) return fin(null);
        var rq = indexedDB.open(LIVE_IDB, 1);
        rq.onupgradeneeded = function(e) { var d = e.target.result; if (!d.objectStoreNames.contains(LIVE_IDB_STORE)) d.createObjectStore(LIVE_IDB_STORE); };
        rq.onsuccess = function(e) { fin(e.target.result); };
        rq.onerror = rq.onblocked = function() { fin(null); };
        setTimeout(function() { fin(null); }, 4000);
    } catch (e) { fin(null); }
}

function liveBaseReady() {
    if (_lv.readyP) return _lv.readyP;
    _lv.readyP = new Promise(function(res) {
        _liveIdb(function(idb) {
            if (!idb) return res();
            var fin = function() { try { idb.close(); } catch (e) {} res(); };
            try {
                var st = idb.transaction(LIVE_IDB_STORE, 'readonly').objectStore(LIVE_IDB_STORE), n = LIVE_COLS.length;
                LIVE_COLS.forEach(function(col) {
                    var rq = st.get(col);
                    rq.onsuccess = rq.onerror = function() {
                        var b = rq.result, m = _lvMod(col);
                        if (b && b.stamp && !m.base) {
                            var raw = liveRaw(col);
                            if (raw && raw._syncBase === b.stamp) { m.base = b; m.base.sjs = stableStringify(JSON.parse(b.json)); }
                        }
                        if (--n === 0) fin();
                    };
                });
            } catch (e) { fin(); }
        });
    });
    return _lv.readyP;
}

function _liveSetBase(col, R, shared) {
    var m = _lvMod(col);
    var stamp = (R.chain ? R.chain + ':' + R.seq : 'x:' + R.at) + ':' + strHash(R.ut || '');
    m.base = { chain: R.chain || '', seq: R.seq || 0, at: R.at || 0, ut: R.ut || '', stamp: stamp, json: JSON.stringify(shared), sjs: stableStringify(shared) };
    m.absent = false;
    if (col === 'testplan') tpState._syncBase = stamp;
    else if (col === 'inventory') invState._syncBase = stamp;
    else if (col === 'panel') pnState._syncBase = stamp;
    else {
        if (col === 'cop' && typeof copState !== 'undefined') copState._syncBase = stamp;
        if (col === 'homolog' && typeof homoState !== 'undefined') homoState._syncBase = stamp;
    }
    // El módulo ya con su sello, y después la base: si algo se corta en medio, no coinciden y no se usa.
    clearTimeout(m.storeTimer);
    m.storeTimer = setTimeout(function() {
        var b = m.base;
        if (!b) return;
        var ok = false;
        if (col === 'cop' || col === 'homolog') {
            var raw = liveRaw(col);
            if (raw) { raw._syncBase = b.stamp; try { localStorage.setItem(col === 'cop' ? 'kia_cop_v1' : 'kia_homolog_v1', JSON.stringify(raw)); ok = true; } catch (e) {} }
        } else ok = _liveStore(col);
        if (!ok) return;
        _liveIdb(function(idb) {
            if (!idb) return;
            try {
                var tx = idb.transaction(LIVE_IDB_STORE, 'readwrite');
                tx.objectStore(LIVE_IDB_STORE).put({ chain: b.chain, seq: b.seq, at: b.at, ut: b.ut, stamp: b.stamp, json: b.json }, col);
                tx.oncomplete = tx.onerror = tx.onabort = function() { try { idb.close(); } catch (e) {} };
            } catch (e) { try { idb.close(); } catch (e2) {} }
        });
    }, 300);
}

// ══════════════════════════════════════════════════════════════════════
// 4. El ciclo de un módulo
// ══════════════════════════════════════════════════════════════════════

var LIVE_MAX_TRIES = 6;
var LIVE_ECHO_MAX = 6, LIVE_ECHO_MS = 120000;     // subidas sin que nadie haya guardado aquí: más es un bucle
var LIVE_PREFER_MS = 120000;                      // lo guardado hace menos de 2 min gana un empate sin hora

function liveEnabled(col) {
    return LIVE_COLS.indexOf(col) >= 0 && fbSync.enabled && !!fbSync.stationId && !!fbSyncModules[col] && typeof fetch !== 'undefined';
}

/** ¿Lo de este equipo se puede subir? Un equipo vacío nunca pisa la nube (cinturón de 15.6). */
function _liveCanPush(col, raw) {
    if (!raw) return false;
    if (col === 'testplan' || col === 'inventory') return _fbPushDataScore(col) > 0;
    if (col === 'panel') return (raw.operators || []).length > 0;
    if (col === 'homolog') return (raw.catalog || []).length > 0 || (raw.ipFamilies || []).length > 0;
    return true;
}

/** Firestore rechaza el documento entero por un solo campo sin nombre (2.29.2). PURA. */
function _liveNoEmptyKeys(v) {
    if (Array.isArray(v)) return v.map(_liveNoEmptyKeys);
    if (!_liveIsMap(v)) return v;
    var o = {};
    Object.keys(v).forEach(function(k) { if (k !== '') o[k] = _liveNoEmptyKeys(v[k]); });
    return o;
}

/** Quién tiene la sesión aquí ('' si nadie). */
function _liveMe() {
    var u = typeof authGetCurrentUser === 'function' ? authGetCurrentUser() : null;
    return (u && u.name) || '';
}

function _liveQuotaErr(q) { var e = new Error(q.reason || 'Límite de uso alcanzado'); e.quota = true; return e; }

/** Documento REST → {data, chain, seq, wid, by, writer, at, ut}. */
function _liveDocFromRest(doc) {
    var o = _fbBugsRestDocToObj(doc);
    return { data: o.data || null, chain: o.chain || '', seq: Number(o.seq) || 0, wid: o.wid || '', by: o.by || '', writer: o.writer || '',
             at: Date.parse(o.updatedAt || doc.updateTime || '') || 0, ut: doc.updateTime || '' };
}

/** ¿Hay algo nuevo en la nube? Con base, primero se pregunta solo por la versión (una lectura chica). */
function _liveReadCloud(col, res) {
    var m = _lvMod(col);
    if (!_fbLocalIsEmpty()) {
        var q = fbQuotaCheck('read');
        if (!q.allowed) return Promise.reject(_liveQuotaErr(q));
    }
    var noHay = function(err) { if (_fbBkIsNotFound(err)) { m.absent = true; m.ut = ''; return null; } throw err; };
    var completo = function() {
        return _fbBugsRestSend('GET', col + '/current', null).then(function(doc) {
            fbQuotaRecord('read');
            var R = _liveDocFromRest(doc);
            if (_liveIntegrate(col, R)) res.changed = true;
            m.ut = R.ut; m.absent = false;
        }, noHay);
    };
    if (!m.base) return completo();
    return _fbBugsRestSend('GET', col + '/current', null, ['chain', 'seq', 'wid'].map(function(f) { return 'mask.fieldPaths=' + f; }).join('&')).then(function(doc) {
        fbQuotaRecord('read');
        var h = _liveDocFromRest(doc);
        if ((h.ut && h.ut === m.base.ut) || (h.chain && h.chain === m.base.chain && h.seq === m.base.seq)) { m.ut = h.ut; m.base.ut = h.ut; m.absent = false; return; }
        return completo();
    }, noHay);
}

/**
 * Junta una versión de la nube con lo de este equipo. Devuelve true si aquí cambió algo.
 * Síncrona a propósito: entre leer el estado local y escribir el resultado no cabe un guardado.
 */
function _liveIntegrate(col, R) {
    var m = _lvMod(col), base = m.base;
    if (!R || !R.data || typeof R.data !== 'object') return false;
    if (R.writer && typeof _fbWriterSeen === 'function') _fbWriterSeen(R.writer, 'mod', R.at ? new Date(R.at).toISOString() : '');
    if (base) {
        if (R.chain && R.chain === base.chain) { if (R.seq <= base.seq) return false; }
        else if (R.at && base.at && R.at <= base.at) return false;        // una entrega atrasada de algo ya incorporado
    }
    var RS = liveShared(col, R.data);
    // Lo subió este equipo y no alcanzó a llegar la respuesta: es la base, no un cambio ajeno.
    if (m.wid && R.wid === m.wid) { _liveSetBase(col, R, RS); return false; }
    if (col === 'inventory' && fbSync.review && fbSync.review.state === 'checking') {
        try { fbSync.review.remoteInv = JSON.parse(JSON.stringify(R.data)); } catch (e) {}
    }
    if (m.force) { m.force = false; _liveSetBase(col, R, RS); return false; }

    var L = liveShared(col, liveRaw(col)), antes = stableStringify(L);
    var vacio = (col === 'testplan' || col === 'inventory') && (_fbPullLocalScore(col) === 0 ||
        (col === 'inventory' && !base && !!invState._factory && invState._factory === invFactoryHash()));
    if (!vacio && base && R.chain && R.chain === base.chain) {
        var M = liveMerge3(col, JSON.parse(base.json), L, RS, { prefer: m.dirtyAt && Date.now() - m.dirtyAt < LIVE_PREFER_MS ? 'l' : 'r' });
        if (stableStringify(M) !== antes) _liveApply(col, M);
        if (col === 'inventory') _fbReadingConflictsNotify(liveReadingsLost(L, M, _liveMe()));
    } else {
        _liveJoin(col, R, RS, L, vacio);
    }
    _liveSetBase(col, R, RS);
    var cambio = stableStringify(liveShared(col, liveRaw(col))) !== antes;
    if (cambio) _liveArrived(col, R);
    return cambio;
}

// Lo que la fusión aditiva de siempre (fbMergeExecute) no toca: hasta 3.43.0 estos ajustes no
// llegaban nunca a un equipo que ya tuviera datos.
var LIVE_JOIN_SKIP = {
    testplan: ['testedList', 'weeklyPlans', 'planData', 'planImportDate', 'planFirstMonth', 'lastDiff', 'lastDiffDate', 'months', 'planHistory',
               'deletedPlans', 'reqFamilies', 'blockNotes', 'copReqMode', 'scoreTable', 'weekAvailability'],
    inventory: ['gases', 'equipment', 'fuelTanks', 'assets', 'maintActivities', 'maintLog', 'fuelTypes', 'siteItems', 'consHistory']
};

/** Sin base confiable (primera vez, o lo escribió un equipo sin actualizar): se suma, nunca se borra. */
function _liveJoin(col, R, RS, L, vacio) {
    var m = _lvMod(col), pulled = [];
    var data = JSON.parse(JSON.stringify(R.data));
    delete data._syncBase;
    if (vacio) {
        // La pestaña abierta es de este equipo, no del que subió los datos.
        var act = col === 'testplan' ? tpState.activeTab : invState.activeTab;
        if (act) data.activeTab = act;
        delete data._factory;
        _fbPullSeed(col, data, pulled);
        if (col === 'inventory') { try { invUpdateConsumptionModel(); invGasRepair(); } catch (e) {} _liveStore(col); }
        return;
    }
    if (col === 'testplan' || col === 'inventory') {
        fbAutoMerge(col, data, { quiet: true });      // el aviso, con el nombre, lo da _liveArrived
        var B = m.base ? JSON.parse(m.base.json) : null, st = col === 'testplan' ? tpState : invState, toco = false;
        Object.keys(RS).forEach(function(k) {
            if (LIVE_JOIN_SKIP[col].indexOf(k) >= 0) return;
            var bl = {}, br = {}, bb = null;
            bl[k] = L[k]; br[k] = RS[k];
            if (B) { bb = {}; if (B[k] !== undefined) bb[k] = B[k]; }
            var v = (k === 'rules' && !B) ? RS[k] : liveMerge3(col, bb, bl, br, { prefer: 'r', noDel: true })[k];
            if (v !== undefined && stableStringify(st[k]) !== stableStringify(v)) { st[k] = v; toco = true; }
        });
        if (toco) { _liveStore(col); if (col === 'testplan' && typeof _fbTpUISync === 'function') _fbTpUISync(); }
        if (col === 'inventory' && typeof invGasRepair === 'function') { try { if (invGasRepair()) _liveStore(col); } catch (e) {} }
        return;
    }
    liveMarkRemote('pn');
    _fbPullApplyCol(col, data, pulled);
}

/** Sube lo de este equipo si difiere de la base. Resuelve true si hay que volver a leer. */
function _livePush(col, res) {
    var m = _lvMod(col);
    if (typeof fbReviewHolds === 'function' && fbReviewHolds(col)) { fbSync.review.deferred[col] = true; res.held = true; return Promise.resolve(false); }
    var raw = liveRaw(col);
    if (!_liveCanPush(col, raw)) { res.empty = true; return Promise.resolve(false); }
    var shared = liveShared(col, raw), sjs = stableStringify(shared);
    if (m.base && sjs === m.base.sjs) { m.dirtyAt = 0; return Promise.resolve(false); }
    if (!m.ut && !m.absent) return Promise.resolve(true);                 // falta saber sobre qué versión se escribe
    var now = Date.now();
    if (!m.dirtyAt) {
        m.echo = m.echo.filter(function(t) { return now - t < LIVE_ECHO_MS; });
        if (m.echo.length >= LIVE_ECHO_MAX) { console.warn('En vivo: ' + col + ' en pausa, parece un ir y venir entre equipos.'); return Promise.resolve(false); }
        m.echo.push(now);
    }
    var q = fbQuotaCheck('write');
    if (!q.allowed) return Promise.reject(_liveQuotaErr(q));
    delete raw._syncBase; delete raw._lastSave; delete raw._factory;
    var size = fbQuotaCheckSize(raw, col);
    fbSync.sizeBlocked = fbSync.sizeBlocked || {};
    if (!size.allowed) {
        var prev = fbSync.sizeBlocked[col];
        fbSync.sizeBlocked[col] = { bytes: size.bytes, at: now };
        if (fbSizeBlockToast(col, true, prev, now)) showToast(size.reason, 'error', 12000);
        if (col === 'inventory' && typeof invArchMaybe === 'function') invArchMaybe(true);   // [3.52.0] ya no cabe: archivar es lo que lo destraba
        res.error = size.reason;
        return Promise.resolve(false);
    }
    delete fbSync.sizeBlocked[col];

    var sigue = !!(m.base && m.base.chain && !m.absent);
    var chain = sigue ? m.base.chain : 'c' + now.toString(36) + Math.random().toString(36).slice(2, 8);
    var seq = sigue ? m.base.seq + 1 : 1;
    var wid = FB_DEVICE_ID + '_' + now.toString(36) + Math.random().toString(36).slice(2, 6);
    m.wid = wid;
    var campos = { data: raw, station: fbSync.stationId, writer: FB_DEVICE_ID, chain: chain, seq: seq, wid: wid, by: _liveMe() };
    var fields = {};
    Object.keys(campos).forEach(function(k) { fields[k] = fbToFirestoreValue(_liveNoEmptyKeys(campos[k])); });
    var dirtyAt = m.dirtyAt;
    return _fbAuditCommit([{ update: { name: _fbStationDocName(col + '/current'), fields: fields },
        currentDocument: m.absent ? { exists: false } : { updateTime: m.ut },
        updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }] }]).then(function(resp) {
        var wr = ((resp && resp.writeResults) || [])[0] || {};
        var ut = wr.updateTime || (resp && resp.commitTime) || '';
        m.ut = ut;
        _liveSetBase(col, { chain: chain, seq: seq, at: Date.parse(ut) || Date.now(), ut: ut }, shared);
        if (m.dirtyAt === dirtyAt) m.dirtyAt = 0;
        res.sent = true;
        return false;
    }, function(err) {
        // Otro equipo escribió en medio: no se pisa. Se lee, se junta y se vuelve a intentar.
        if (_fbAuditAlreadyThere(err) || _fbBkIsNotFound(err)) { m.ut = ''; m.absent = false; res.crossed = (res.crossed || 0) + 1; return true; }
        throw err;
    });
}

function _liveCycle(col, check) {
    var m = _lvMod(col), res = { ok: true, changed: false, sent: false }, tries = 0;
    if (!liveEnabled(col)) return Promise.resolve({ ok: false, skipped: true });
    function paso(leer) {
        if (m.inbox) { var R = m.inbox; m.inbox = null; if (_liveIntegrate(col, R)) res.changed = true; m.ut = ''; }
        return ((leer || !m.base) ? _liveReadCloud(col, res) : Promise.resolve()).then(function() { return _livePush(col, res); }).then(function(otra) {
            if (!otra) return;
            if (++tries >= LIVE_MAX_TRIES) { var e = new Error('Muchos equipos guardando a la vez'); e.busy = true; throw e; }
            if (!res.crossed) return paso(true);
            return new Promise(function(r) { setTimeout(r, Math.min(2000, 120 * tries + Math.random() * 250 * tries)); }).then(function() { return paso(true); });
        });
    }
    return liveBaseReady().then(function() { return paso(check); }).then(function() {
        m.fail = 0; m.retryAt = 0;
        if (res.error) { res.ok = false; return res; }
        _liveOkNow(col, res);
        return res;
    }, function(err) {
        m.fail++;
        m.retryAt = Date.now() + Math.min(300000, 5000 * Math.pow(2, Math.min(6, m.fail)));
        res.ok = false;
        res.error = err && err.quota ? err.message : _fbBkErrText(err);
        res.status = (err && err.status) || 0;
        if (typeof fbQueueAdd === 'function' && _liveDirty(col)) fbQueueAdd(col);
        // Un tropiezo de red se reintenta solo; se dice cuando la nube lo rechaza o insiste en fallar.
        if (!err.quota && !err.busy && (res.status >= 400 || m.fail >= 3) && !(typeof navigator !== 'undefined' && navigator.onLine === false)) {
            fbSync.status = 'error';
            fbSync.lastError = LIVE_LABELS[col] + ': ' + res.error;
        }
        console.warn('En vivo (' + col + '):', err && err.message);
        fbUpdateIndicator();
        return res;
    });
}

function _liveOkNow(col, res) {
    if (typeof fbQueueDone === 'function') fbQueueDone(col);
    if (col === 'inventory' && !res.held && typeof invArchMaybe === 'function') invArchMaybe();   // [3.52.0] lo que ya cerró pasa al archivo
    if (res.changed || res.sent) fbSync.lastSync = new Date();
    if (fbSync.status === 'error' && !LIVE_COLS.some(function(c) { return _lvMod(c).fail > 0; })) { fbSync.status = 'connected'; fbSync.lastError = ''; }
    if (res.sent && Date.now() - _lv.lastMeta > 600000) { _lv.lastMeta = Date.now(); fbUpdateStationMeta(); }
    fbUpdateIndicator();
}

/** ¿Hay algo de este módulo que la nube no tiene? (sin red) */
function _liveDirty(col) {
    var m = _lvMod(col), raw = liveRaw(col);
    if (!raw || !_liveCanPush(col, raw)) return false;
    return !m.base || stableStringify(liveShared(col, raw)) !== m.base.sjs;
}

/** Un ciclo, nunca dos a la vez: si ya corre uno, este se junta con el siguiente. opts.check = preguntar por novedades. */
function liveRun(col, opts) {
    var m = _lvMod(col);
    if (opts && opts.check) m.check = true;
    if (m.queued) return m.queued;
    var arranca = function() {
        m.queued = null;
        if (m.timer) { clearTimeout(m.timer); m.timer = null; }
        m.firstAt = 0;
        var chk = m.check, cbs = m.cbs;
        m.check = false; m.cbs = [];
        m.running = _liveCycle(col, chk).then(function(r) {
            m.running = null;
            cbs.forEach(function(cb) { try { cb(!!r.ok && !r.held, r.held ? 'Este equipo llegó atrasado: revisa lo que trae antes de subirlo.' : r.error); } catch (e) {} });
            return r;
        });
        return m.running;
    };
    if (m.running) { m.queued = m.running.then(arranca); return m.queued; }
    return arranca();
}

/** Algo se guardó aquí: subirlo en `ms` (se juntan varios guardados, sin pasar de 6 s). */
function liveSoon(col, ms, onDone) {
    var m = _lvMod(col), now = Date.now();
    if (onDone) m.cbs.push(onDone);
    m.dirtyAt = now;
    if (!m.firstAt) m.firstAt = now;
    if (m.timer) clearTimeout(m.timer);
    m.timer = setTimeout(function() { m.timer = null; liveRun(col); }, Math.max(0, Math.min(ms === undefined ? 2000 : ms, m.firstAt + 6000 - now)));
}

/** Un respaldo restaurado o una fusión deshecha: lo de este equipo manda sobre la nube. */
function liveForce(cols) {
    cols.forEach(function(col) {
        if (!liveEnabled(col)) return;
        var m = _lvMod(col);
        m.base = null; m.force = true; m.dirtyAt = Date.now();
        liveRun(col, { check: true });
    });
}

/**
 * "Bajar todo y reemplazar": deja este equipo exactamente como la nube, módulo por módulo. Solo
 * reemplaza lo que sí pudo leer. (Hasta 3.43.0 el botón decía reemplazar y en realidad juntaba.)
 */
function liveReplaceAll() {
    return liveBaseReady().then(function() {
        return Promise.all(LIVE_COLS.filter(liveEnabled).map(function(col) {
            return _fbBugsRestSend('GET', col + '/current', null).then(function(doc) {
                fbQuotaRecord('read');
                var R = _liveDocFromRest(doc), RS = liveShared(col, R.data);
                if (!R.data || stableStringify(RS) === '{}') return;
                _liveApply(col, RS);
                var m = _lvMod(col);
                m.dirtyAt = 0; m.inbox = null; m.ut = R.ut;
                _liveSetBase(col, R, RS);
            }, function(err) { console.warn('Bajar ' + col + ':', err && err.message); });
        }));
    });
}

// ══════════════════════════════════════════════════════════════════════
// 5. Quién avisa: escucha directa y, cuando no se puede, preguntar seguido
// ══════════════════════════════════════════════════════════════════════

var LIVE_TICK_MS = 5000;
var LIVE_POLL_HERE_MS = 20000;       // sin escucha: el módulo que se está viendo
var LIVE_POLL_ALL_MS = 60000;        // sin escucha: todos
var LIVE_SAFETY_MS = 10 * 60000;     // con escucha: por si se quedó muda

function _liveSources() {
    var s = LIVE_COLS.filter(liveEnabled).map(function(c) { return { id: c, col: c, doc: 'current' }; });
    if (fbSyncModules.cop15) s.push({ id: 'cop15meta', col: 'cop15meta', doc: 'current' });
    s.push({ id: 'regulations', col: 'settings', doc: 'regulations' });
    return s;
}

/** Pone a escuchar lo que falte. Una escucha caída se vuelve a poner sola (liveTick). */
function liveListenStart() {
    _liveTickArm();
    if (_lv.off || !fbSync.enabled || !fbSync.db || !fbSync.stationId || !FB_IS_HTTP_ORIGIN) return;
    var now = Date.now();
    _liveSources().forEach(function(s) {
        var rec = _lv.src[s.id];
        // Lleva 2 min puesta y el servidor no la confirma: se quita y se pone de nuevo.
        if (rec && rec.unsub && !rec.ok && now - rec.since > 120000) { try { rec.unsub(); } catch (e) {} rec.unsub = null; }
        if (rec && (rec.unsub || rec.retryAt > now)) return;
        rec = _lv.src[s.id] = { unsub: null, ok: false, tries: rec ? rec.tries : 0, retryAt: 0, key: rec ? rec.key : '', since: now, gen: (rec ? rec.gen : 0) + 1 };
        var gen = rec.gen;
        var cae = function(err) {
            if (_lv.src[s.id] !== rec || rec.gen !== gen) return;
            console.warn('En vivo: se cayó la escucha de ' + s.id + ' —', err && err.message);
            rec.unsub = null; rec.ok = false;
            rec.retryAt = Date.now() + Math.min(300000, 5000 * Math.pow(2, rec.tries++));
            _liveFlags();
        };
        try {
            rec.unsub = fbSync.db.collection('stations').doc(fbSync.stationId).collection(s.col).doc(s.doc)
                .onSnapshot({ includeMetadataChanges: true }, function(snap) {
                    if (_lv.src[s.id] !== rec || rec.gen !== gen) return;
                    // Solo es "en vivo" si lo confirmó el servidor: sin red el SDK entrega su copia guardada.
                    var servidor = !(snap.metadata && snap.metadata.fromCache);
                    if (rec.ok !== servidor) { rec.ok = servidor; rec.since = Date.now(); if (servidor) { rec.tries = 0; fbSync._useREST = false; } _liveFlags(); }
                    if (!servidor || !snap.exists || (snap.metadata && snap.metadata.hasPendingWrites)) return;
                    var d = snap.data() || {}, key = _liveSnapKey(d);
                    if (key === rec.key) return;
                    rec.key = key;
                    fbQuotaRecord('read');
                    _liveOnSnap(s.id, d);
                }, cae);
        } catch (e) { cae(e); }
    });
    _liveFlags();
}

function _liveMillis(ts) {
    if (!ts) return 0;
    if (typeof ts.toMillis === 'function') return ts.toMillis();
    return Date.parse(ts) || 0;
}
function _liveSnapKey(d) { return [d.chain || '', d.seq || '', d.writer || '', _liveMillis(d.updatedAt || d.serverTs), d.version || ''].join('|'); }

function _liveOnSnap(id, d) {
    if (id === 'cop15meta') {
        if (d.writer === FB_DEVICE_ID || !fbSync._pullCompleted) return;   // el cierre del primer pull ya corre un ciclo
        fbVehiclesSyncSoon(150);
        return;
    }
    if (id === 'regulations') {
        var c = typeof fbRegCachedShared === 'function' ? fbRegCachedShared() : null;
        if (fbSync._pullCompleted && Number(d.version) !== Number(c && c.shared && c.shared.version)) fbRegCheck().catch(function() {});
        return;
    }
    var m = _lvMod(id);
    if (d.wid && d.wid === m.wid) return;                                  // eco de lo que acaba de subir este equipo
    if (m.base && d.chain && d.chain === m.base.chain && Number(d.seq) <= m.base.seq) return;
    m.inbox = { data: d.data, chain: d.chain || '', seq: Number(d.seq) || 0, wid: d.wid || '', by: d.by || '', writer: d.writer || '', at: _liveMillis(d.updatedAt), ut: '' };
    liveRun(id);
}

/** Lo que el resto de la app pregunta: ¿los cambios llegan al momento? */
function _liveFlags() {
    var antes = fbSync._liveSync + '|' + fbSync._vehLive;
    var cols = LIVE_COLS.filter(liveEnabled);
    fbSync._liveSync = cols.length > 0 && cols.every(function(c) { return _lv.src[c] && _lv.src[c].ok; });
    fbSync._vehLive = !!(_lv.src.cop15meta && _lv.src.cop15meta.ok);
    if (!cols.length) fbSync._liveSync = fbSync._vehLive;
    if (antes !== fbSync._liveSync + '|' + fbSync._vehLive) fbUpdateIndicator();
}

function liveListenStop(keepOn) {
    Object.keys(_lv.src).forEach(function(id) { var r = _lv.src[id]; if (r.unsub) { try { r.unsub(); } catch (e) {} } r.unsub = null; r.ok = false; r.gen++; r.retryAt = 0; });
    if (!keepOn) _lv.off = true;
    _liveFlags();
}

/** El módulo que se está viendo (el que más urge). */
function _liveHere() {
    var s = typeof document !== 'undefined' && document.querySelector ? document.querySelector('.platform-section.active') : null;
    var id = s ? s.id : '';
    if (id === 'platform-testplan') return ['testplan'];
    if (id === 'platform-inventory') return ['inventory'];
    if (id === 'platform-cop') return ['cop'];
    if (id === 'platform-panel') return [typeof pnState !== 'undefined' && pnState && pnState.activeTab === 'pn-homolog' ? 'homolog' : 'panel'];
    if (id === 'platform-today') return ['testplan'];
    return [];
}

/** Preguntar por novedades de todo: al volver a la pantalla, al regresar la red, o por si la escucha se quedó muda. */
function liveCatchUp() {
    _lv.lastAll = _lv.lastHere = Date.now();
    LIVE_COLS.forEach(function(c) { if (liveEnabled(c)) liveRun(c, { check: true }); });
    if (fbSyncModules.cop15) fbVehiclesSyncSoon(200);
    if (Date.now() - _lv.lastAudit > 5 * 60000 && fbSyncModules.audit) { _lv.lastAudit = Date.now(); _liveAuditCatchUp(); }
}

function _liveAuditCatchUp() {
    fbAuditFlushSoon();
    var desde = new Date(Date.now() - 12 * 3600000).toISOString();
    try {
        var g = auditGetView().filter(function(e) { return e && e.ts; });
        var u = g.reduce(function(a, e) { return e.ts > a ? e.ts : a; }, '');
        if (u > desde) desde = new Date(Date.parse(u) - 10 * 60000).toISOString();
    } catch (e) {}
    fbAuditQuery(desde, '', 300).then(function(r) { if (typeof auditMergeIntoCache === 'function') auditMergeIntoCache(r.events); }, function() {});
}

/** ¿Hay que volver a conectar? (un módulo que falló se reintenta por su cuenta, no por aquí). */
function _liveLost() {
    return !fbSync._pullCompleted || (fbSync.status === 'error' && !LIVE_COLS.some(function(c) { return _lvMod(c).fail > 0; }));
}

function _liveReconnect() {
    _lv.lastReconnect = Date.now(); _lv.reconnects++;
    fbInit();
}

/** Volvió a la pantalla (o la red): ponerse al día ya, sin esperar a que alguien guarde algo. */
function liveWake(awayMs) {
    if (!fbSync.enabled || fbSync.status === 'auth') return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) { fbUpdateIndicator(); return; }
    if (_liveLost()) { if (Date.now() - _lv.lastReconnect > 5000) _liveReconnect(); return; }
    // Tras una pausa larga la conexión de la escucha pudo morir sin avisar: se pone de nuevo.
    if (awayMs > 60000 && !_lv.off) liveListenStop(true);
    liveListenStart();
    liveCatchUp();
}

/** Antes de irse a segundo plano: lo guardado que esperaba su turno sale ya. */
function liveFlush() {
    if (!fbSync.enabled) return;
    LIVE_COLS.forEach(function(c) { if (_lvMod(c).timer) liveRun(c); });
    if (typeof _fbVehTimer !== 'undefined' && _fbVehTimer) fbVehiclesSyncSoon(0);
}

function _liveTickArm() {
    if (_lv.timer || typeof setInterval !== 'function') return;
    _lv.lastAll = _lv.lastHere = Date.now();
    _lv.timer = setInterval(liveTick, LIVE_TICK_MS);
}

function liveTick() {
    _liveDeferRun();
    if (!fbSync.enabled || fbSync.status === 'auth' || fbSync.status === 'connecting') return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    var now = Date.now();
    if (_liveLost()) {
        if (now - _lv.lastReconnect > Math.min(300000, 30000 * Math.pow(2, Math.min(4, _lv.reconnects)))) _liveReconnect();
        return;
    }
    _lv.reconnects = 0;
    liveListenStart();
    // Lo que no se pudo subir.
    LIVE_COLS.forEach(function(c) { var m = _lvMod(c); if (m.retryAt && now >= m.retryAt && !m.running) { m.retryAt = 0; liveRun(c, { check: true }); } });
    var todo = LIVE_COLS.filter(liveEnabled).filter(function(c) { return !(_lv.src[c] && _lv.src[c].ok); });
    if (now - _lv.lastAll >= (todo.length || (fbSyncModules.cop15 && !fbSync._vehLive) ? LIVE_POLL_ALL_MS : LIVE_SAFETY_MS)) { liveCatchUp(); return; }
    if (now - _lv.lastHere >= LIVE_POLL_HERE_MS) {
        _lv.lastHere = now;
        _liveHere().forEach(function(c) { if (todo.indexOf(c) >= 0) liveRun(c, { check: true }); });
    }
}

// ══════════════════════════════════════════════════════════════════════
// 6. Que se note, sin estorbar
// ══════════════════════════════════════════════════════════════════════

/** Quién hizo un cambio que llegó. */
function _liveWho(R) {
    if (R.by) return R.by;
    var c = null; try { c = fbDevicesCache(); } catch (e) {}
    var d = c && R.writer ? c.devices[R.writer] : null;
    return (d && d.name) || '';
}

function _liveArrived(col, R) {
    try { window.dispatchEvent(new CustomEvent('data:saved', { detail: { module: col, remote: true } })); } catch (e) {}
    if (!fbSync._pullCompleted) return;
    livePulse();
    // En Plan y Consumibles se avisa siempre; lo demás, solo si se está viendo.
    if (col === 'testplan' || col === 'inventory' || _liveHere().indexOf(col) >= 0) _fbLiveToast(col, _liveWho(R));
}

/** El indicador de la nube late una vez cuando llega algo. */
function livePulse() {
    var el = typeof document !== 'undefined' ? document.getElementById('fb-sync-indicator') : null;
    if (!el || !el.classList) return;
    el.classList.remove('is-arriving');
    void el.offsetWidth;
    el.classList.add('is-arriving');
    clearTimeout(_lv.arriveTimer);
    _lv.arriveTimer = setTimeout(function() { el.classList.remove('is-arriving'); }, 1500);
}

// ── Repintar sin borrar lo que alguien está tecleando ──
// tabCacheSwitch (app.js) pregunta si el repintado viene de la nube. Si lo es y hay alguien
// escribiendo en esa pestaña, espera a que suelte el campo; y lo tecleado que aún no se
// guarda (la captura de lecturas, un formulario) se devuelve a su lugar.

function liveMarkRemote(mod) { _lv.remoteRender[mod] = Date.now(); }
function liveTakeRemote(mod) {
    var t = _lv.remoteRender[mod];
    delete _lv.remoteRender[mod];
    return !!t && Date.now() - t < 3000;
}

function _liveTypingIn(root) {
    var a = document.activeElement;
    return !!(a && root && root.contains(a) && (_fbIsTypingTarget(a) || a.tagName === 'SELECT'));
}

function _liveFieldKey(el) {
    if (el.id) return '#' + el.id;
    var d = Array.prototype.filter.call(el.attributes, function(a) { return a.name.indexOf('data-') === 0; }).map(function(a) { return a.name + '=' + a.value; }).join('&');
    return el.tagName + '|' + (el.name || '') + '|' + d + '|' + (el.getAttribute('oninput') || '');
}
function _liveFields(root) {
    var seen = {}, out = [];
    root.querySelectorAll('input, textarea, select').forEach(function(el) {
        if (/^(button|submit|reset|file|hidden)$/.test(el.type)) return;
        var k = _liveFieldKey(el);
        seen[k] = (seen[k] || 0) + 1;
        out.push({ key: k + '~' + seen[k], el: el });
    });
    return out;
}
function _liveTouched(el) {
    if (!el._liveInput) return false;                      // solo lo que una persona tecleó, no lo que puso el código
    // Un control que guarda al cambiar ya está en el dato: devolver su valor taparía lo que llegó.
    if (el.getAttribute('onchange')) return false;
    if (el.type === 'checkbox' || el.type === 'radio') return el.checked !== el.defaultChecked;
    if (el.tagName === 'SELECT') return Array.prototype.some.call(el.options, function(o) { return o.selected !== o.defaultSelected; }) && Array.prototype.some.call(el.options, function(o) { return o.defaultSelected; });
    return el.value !== el.defaultValue;
}

/** Pinta con `go` y devuelve lo tecleado sin guardar, los bloques abiertos y el desplazamiento. */
function liveRenderKeeping(root, go) {
    var campos = {}, abiertos = {}, y = window.scrollY || 0;
    _liveFields(root).forEach(function(f) {
        if (_liveTouched(f.el)) campos[f.key] = /^(checkbox|radio)$/.test(f.el.type) ? { c: f.el.checked } : { v: f.el.value };
    });
    var resumen = function(d, i) { var s = d.querySelector('summary'); return d.id || (s ? s.textContent.replace(/[\d\s]+/g, ' ').trim() : '') || 'd' + i; };
    root.querySelectorAll('details').forEach(function(d, i) { abiertos[resumen(d, i)] = d.open; });
    var desplazados = [];
    root.querySelectorAll('.u-xscroll, [data-keep-scroll]').forEach(function(x, i) { if (x.scrollLeft || x.scrollTop) desplazados.push([i, x.scrollLeft, x.scrollTop]); });
    go();
    _liveFields(root).forEach(function(f) {
        var c = campos[f.key];
        if (!c) return;
        if ('c' in c) f.el.checked = c.c; else f.el.value = c.v;
        f.el._liveInput = true;
    });
    root.querySelectorAll('details').forEach(function(d, i) { var a = abiertos[resumen(d, i)]; if (a !== undefined && d.open !== a) d.open = a; });
    var xs = root.querySelectorAll('.u-xscroll, [data-keep-scroll]');
    desplazados.forEach(function(p) { if (xs[p[0]]) { xs[p[0]].scrollLeft = p[1]; xs[p[0]].scrollTop = p[2]; } });
    if (Math.abs((window.scrollY || 0) - y) > 2) window.scrollTo({ top: y, behavior: 'instant' });
}

/** El repintado de una pestaña por un cambio de la nube. */
function liveRenderTab(target, go) {
    target._livePaint = (target._livePaint || 0) + 1;
    if (!_liveTypingIn(target)) { liveRenderKeeping(target, go); return; }
    _lv.defer = _lv.defer.filter(function(d) { return d.target !== target; });
    _lv.defer.push({ target: target, go: go, paint: target._livePaint });
}
function _liveDeferRun() {
    if (!_lv.defer.length) return;
    _lv.defer = _lv.defer.filter(function(d) {
        if (d.target._livePaint !== d.paint || !d.target.isConnected) return false;   // ya se repintó por otra cosa
        if (_liveTypingIn(d.target)) return true;
        liveRenderKeeping(d.target, d.go);
        return false;
    });
}

if (typeof window !== 'undefined' && window.addEventListener && typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('visibilitychange', function() {
        if (document.visibilityState === 'hidden') { _lv.hiddenAt = Date.now(); liveFlush(); return; }
        var fuera = _lv.hiddenAt ? Date.now() - _lv.hiddenAt : 0;
        _lv.hiddenAt = 0;
        if (fuera > 10000) liveWake(fuera);
    });
    window.addEventListener('pagehide', liveFlush);
    window.addEventListener('online', function() { setTimeout(function() { liveWake(120000); }, 800); });
    window.addEventListener('offline', function() { fbUpdateIndicator(); });
    ['input', 'change'].forEach(function(ev) { document.addEventListener(ev, function(e) { if (e.target) e.target._liveInput = true; }, true); });
    document.addEventListener('focusout', function() { if (_lv.defer.length) setTimeout(_liveDeferRun, 250); });
}
