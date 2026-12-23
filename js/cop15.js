// ╔══════════════════════════════════════════════════════════════════════╗
// ║  KIA EmLab — COP15 Cascade Module                                 ║
// ╚══════════════════════════════════════════════════════════════════════╝

// ── Unsaved Changes Tracking + Auto-Save [R5-M2] ──
var _unsavedChanges = false;

function markUnsaved() {
    _unsavedChanges = true;
    var dot = document.getElementById('unsaved-dot');
    if (dot) { dot.style.display = 'inline'; dot.textContent = '●'; }
    var btn = document.getElementById('btn-save');
    if (btn && !btn.classList.contains('btn-unsaved')) {
        btn.classList.add('btn-unsaved');
        btn.textContent = '💾 Guardar *';
    }
    opSaveStateRender();
}

/** [v23.4] Estado de guardado a la vista, junto al vehículo (no solo el punto rojo). */
function opSaveStateRender() {
    var el = document.getElementById('op-save-state');
    if (!el) return;
    if (_unsavedChanges) { el.className = 'op-save-state is-dirty'; el.textContent = '● Cambios sin guardar'; return; }
    var v = activeVehicleId && db.vehicles.find(function(x) { return x.id == activeVehicleId; });
    var ago = v && v.lastModified && typeof _vehAgo === 'function' ? _vehAgo(v.lastModified) : '';
    el.className = 'op-save-state is-saved';
    el.textContent = ago ? '✓ Guardado ' + ago : '✓ Sin cambios';
}

function clearUnsaved() {
    _unsavedChanges = false;
    var dot = document.getElementById('unsaved-dot');
    if (dot) dot.style.display = 'none';
    var btn = document.getElementById('btn-save');
    if (btn) {
        btn.classList.remove('btn-unsaved');
        btn.textContent = '💾 Guardar';
    }
    opSaveStateRender();
}

// ══════════════════════════════════════════════════════════════════════
// [v23.5] DOS EQUIPOS SOBRE EL MISMO VEHÍCULO (issue #131)
//
// Operación guardaba TODOS los campos del formulario, tocados o no. Si otro equipo
// cambiaba la hora de recepción mientras este tenía el vehículo abierto, el primer
// guardado de aquí (o el autoguardado al salir de cualquier campo) la regresaba al
// valor viejo que el formulario seguía mostrando — y como era la edición más
// reciente, ganaba también en la nube. Ahora se fusiona a tres bandas contra lo que
// había guardado cuando se llenó el formulario (`_opLoadedBase`).
// ══════════════════════════════════════════════════════════════════════
var _opLoadedBase = null;

function _opSetLoadedBase(vehicle) {
    _opLoadedBase = vehicle ? {
        id: vehicle.id,
        status: vehicle.status,
        td: JSON.parse(JSON.stringify(vehicle.testData || {}))
    } : null;
    // [3.19.0] Guardar = lo que se ve es la nueva base y nada queda sucio (al cargar,
    // la foto buena la toma la envoltura de loadVehicle, que corre después).
    if (!_cascadeRepainting && typeof _cascadeAfterLoad === 'function' && typeof document !== 'undefined') {
        try { _cascadeAfterLoad(CASCADE_SCREENS[0]); } catch (e) {}
    }
}

function _cascadeEmpty(v) { return v === undefined || v === null || v === ''; }
function _cascadeSame(a, b) {
    if (_cascadeEmpty(a) && _cascadeEmpty(b)) return true;
    return stableStringify(a) === stableStringify(b);
}
function _cascadePlain(o) { return !!o && typeof o === 'object' && !Array.isArray(o); }

/**
 * LA fusión a tres bandas del formulario. PURA.
 *   base   = lo guardado cuando se llenó el formulario
 *   mine   = lo que el formulario va a guardar
 *   theirs = lo guardado AHORA (puede traer cambios de otro equipo)
 * Una hoja que el técnico no cambió (mine == base) toma el valor de `theirs`; una que
 * sí cambió conserva la suya. Vacío/null/'' cuentan como lo mismo. Las rutas que se
 * quedaron con el valor de otro equipo se agregan a `kept`.
 */
function cascadeThreeWay(base, mine, theirs, path, kept) {
    kept = kept || [];
    if (_cascadePlain(mine) && _cascadePlain(theirs)) {
        var out = {};
        var keys = {};
        Object.keys(mine).forEach(function(k) { keys[k] = true; });
        Object.keys(theirs).forEach(function(k) { keys[k] = true; });
        Object.keys(keys).forEach(function(k) {
            var p = path ? path + '.' + k : k;
            if (!(k in mine)) out[k] = theirs[k];
            else if (!(k in theirs)) out[k] = mine[k];
            else out[k] = cascadeThreeWay(_cascadePlain(base) ? base[k] : undefined, mine[k], theirs[k], p, kept);
        });
        return out;
    }
    if (_cascadeSame(mine, base)) {
        if (!_cascadeSame(theirs, base)) kept.push(path);
        return theirs;
    }
    return mine;
}

/** Aplica cascadeThreeWay al vehículo que se está guardando. Devuelve las rutas conservadas. */
function _opThreeWayApply(vehicle, theirsTd) {
    if (!_opLoadedBase || String(_opLoadedBase.id) !== String(vehicle.id)) return [];
    var kept = [];
    var merged = cascadeThreeWay(_opLoadedBase.td, vehicle.testData, theirsTd, '', kept);
    // Marcas de guardado: siempre las de este guardado.
    merged.lastUpdated = vehicle.testData.lastUpdated;
    kept = kept.filter(function(p) { return p !== 'lastUpdated'; });
    vehicle.testData = merged;
    return kept;
}

/**
 * Estado que resulta del formulario. Vacío (estado que el select no representa)
 * conserva el actual; y si el técnico NO movió el selector pero otro equipo cambió
 * el estado mientras tanto, se conserva el de ese equipo.
 */
function _opStatusFromForm(vehicle) {
    var formVal = document.getElementById('op_status')?.value || '';
    if (!formVal) return vehicle.status || 'in-progress';
    if (_opLoadedBase && String(_opLoadedBase.id) === String(vehicle.id)) {
        var shown = (_opLoadedBase.status === 'registered') ? 'in-progress' : _opLoadedBase.status;
        if (formVal === shown && vehicle.status !== _opLoadedBase.status) return vehicle.status;
    }
    return formVal;
}

// ══════════════════════════════════════════════════════════════════════
// [3.19.0] Repintar una pantalla de vehículo sin perder lo tecleado
// ══════════════════════════════════════════════════════════════════════
// Cuando llega un cambio de otro equipo, Operación, Liberación y Aprobación se vuelven a
// pintar con el vehículo de la nube, pero lo que la persona tocó desde que se cargó
// ("sucio") se queda como lo dejó. Lo que cambió de otro equipo se marca un momento
// ("✎ Ana"); si los dos cambiaron el MISMO campo, el campo lo dice y ofrece elegir.
// cascadeRepaintPlan es PURA; cascadeRepaintKeeping es LA forma de repintar por un cambio
// remoto. Los cargadores se envuelven (abajo) para tomar la foto de lo pintado.

var CASCADE_SCREENS = [
    { root: 'op-content',   select: 'activeVehSelect',   load: 'loadVehicle',  name: 'Operación' },
    { root: 'lib-content',  select: 'releaseVehSelect',  load: 'loadRelease',  name: 'Liberación' },
    { root: 'appr-content', select: 'approvalVehSelect', load: 'loadApproval', name: 'Aprobación' }
];
var _cascadeDirty = {};      // root → {llave: true}: lo que la persona tocó desde que se cargó
var _cascadeLoaded = {};     // root → {llave: valor}: lo que se pintó al cargar
var _cascadePainted = {};    // root → {id, sig, status}: con qué vehículo se pintó
var _cascadeRepainting = false;

/** Llave de un campo: su id, o `idDelContenedor|data-field` (las celdas de gases no llevan id). */
function _cascadeFieldKey(el, root) {
    if (!el) return '';
    if (el.id) return '#' + el.id;
    var f = el.getAttribute && el.getAttribute('data-field');
    if (!f) return '';
    var host = el.parentElement;
    while (host && host !== root && !host.id) host = host.parentElement;
    return (host && host.id ? host.id : '') + '|' + f;
}
function _cascadeFieldByKey(root, key) {
    if (!root || !key) return null;
    if (key.charAt(0) === '#') {
        var e = document.getElementById(key.slice(1));
        return e && root.contains(e) ? e : null;
    }
    var i = key.indexOf('|');
    var host = key.slice(0, i) ? document.getElementById(key.slice(0, i)) : root;
    if (!host || !root.contains(host)) return null;
    return host.querySelector('[data-field="' + key.slice(i + 1).replace(/["\\]/g, '') + '"]');
}
function _cascadeFieldVal(el) {
    if (el.type === 'checkbox' || el.type === 'radio') return el.checked ? '1' : '';
    return String(el.value == null ? '' : el.value);
}
function _cascadeSetFieldVal(el, v) {
    if (el.type === 'checkbox' || el.type === 'radio') el.checked = !!v;
    else el.value = v;
}

/** Lo que muestra la pantalla: {llave: valor}. */
function cascadeFieldsSnapshot(root) {
    var out = {};
    if (!root) return out;
    [].forEach.call(root.querySelectorAll('input:not([type=hidden]):not([type=button]):not([type=file]), select, textarea'), function(el) {
        var k = _cascadeFieldKey(el, root);
        if (k) out[k] = _cascadeFieldVal(el);
    });
    return out;
}

/**
 * Qué hacer con cada campo al repintar por un cambio remoto. PURA.
 * loaded = lo pintado al cargar · mine = lo que hay en pantalla · fresh = lo que pinta la
 * recarga (el vehículo como quedó) · dirty = {llave: true} lo que la persona tocó.
 * → {keep: [llave] (se restaura lo mío), flash: [llave] (lo cambió otro equipo),
 *    clash: [{key, mine, theirs}] (los dos cambiaron el mismo campo)}
 */
function cascadeRepaintPlan(loaded, mine, fresh, dirty) {
    loaded = loaded || {}; mine = mine || {}; fresh = fresh || {}; dirty = dirty || {};
    var keep = [], flash = [], clash = [];
    Object.keys(fresh).forEach(function(k) {
        var f = fresh[k], m = mine[k], l = loaded[k];
        if (m === undefined) return;
        if (dirty[k]) {
            keep.push(k);
            if (l !== undefined && f !== l && f !== m) clash.push({ key: k, mine: m, theirs: f });
        } else if (f !== m) {
            flash.push(k);
        }
    });
    return { keep: keep, flash: flash, clash: clash };
}

function _cascadeVehSig(v) {
    return v ? stableStringify({ s: v.status, td: v.testData || {}, sg: v.signatures || null, gr: v.gasResults || null }) : '';
}
function _cascadeScreenVehicle(sc) {
    var sel = document.getElementById(sc.select);
    var id = sel ? sel.value : '';
    if (!id) return null;
    return (db.vehicles || []).find(function(x) { return String(x.id) === String(id); }) || null;
}
function _cascadeMarkPainted(sc, root) {
    var v = _cascadeScreenVehicle(sc);
    _cascadeLoaded[sc.root] = cascadeFieldsSnapshot(root || document.getElementById(sc.root));
    _cascadePainted[sc.root] = v ? { id: String(v.id), sig: _cascadeVehSig(v), status: v.status } : null;
}
/** Tras cargar (o guardar) una pantalla: lo pintado es la nueva base y nada está sucio. */
function _cascadeAfterLoad(sc) {
    if (_cascadeRepainting) return;
    _cascadeDirty[sc.root] = {};
    _cascadeMarkPainted(sc);
}

// ── [3.39.0] El vehículo activo es el de la pantalla que se usa ─────────
// Operación, Liberación y Aprobación comparten `activeVehicleId`, y solo cambiaba al CARGAR un
// vehículo. Con A abierto en Operación, ir a Liberación, abrir B y regresar dejaba A en pantalla y
// B como activo: lo que se capturaba (o se enviaba) en A se guardaba en B, sin aviso.
/** Pone como activo el vehículo que pintó esa pantalla. Devuelve si lo encontró. */
function cascadeClaimScreen(rootId) {
    var p = _cascadePainted[rootId], root = document.getElementById(rootId);
    if (!p || !root || root.style.display === 'none') return false;
    if (String(activeVehicleId) !== p.id && (db.vehicles || []).some(function(v) { return String(v.id) === p.id; })) activeVehicleId = p.id;
    return String(activeVehicleId) === p.id;
}
/** La pantalla de vehículo que se ve en este momento (o null). */
function _cascadeVisibleScreen() {
    return CASCADE_SCREENS.filter(function(sc) { var r = document.getElementById(sc.root); return r && r.getClientRects().length; })[0] || null;
}
/** Al cambiar de pestaña: manda la pantalla que quedó a la vista. */
function cascadeClaimVisible() { var sc = _cascadeVisibleScreen(); return sc ? cascadeClaimScreen(sc.root) : false; }

function _cascadeFieldText(el, v) {
    if (el && el.tagName === 'SELECT') {
        var o = [].filter.call(el.options || [], function(x) { return x.value === v; })[0];
        if (o) return o.textContent.trim();
    }
    if (el && (el.type === 'checkbox' || el.type === 'radio')) return v ? 'sí' : 'no';
    return v === '' ? '(vacío)' : v;
}
function _cascadeFieldHost(el) {
    return (el.closest && (el.closest('.form-group') || el.closest('td') || el.parentElement)) || el.parentElement;
}

/** Marca un momento el campo que cambió desde otro equipo. */
function _cascadeMarkRemote(el, who) {
    var host = _cascadeFieldHost(el);
    if (!host) return;
    host.classList.remove('cas-remote-flash'); void host.offsetWidth;
    host.classList.add('cas-remote-flash');
    var old = host.querySelector(':scope > .cas-remote-tag');
    if (old) old.remove();
    var tag = document.createElement('span');
    tag.className = 'cas-remote-tag';
    tag.textContent = '✎ ' + who;
    host.appendChild(tag);
    setTimeout(function() { host.classList.remove('cas-remote-flash'); if (tag.parentNode) tag.parentNode.removeChild(tag); }, 8000);
}

/** Los dos cambiaron el mismo campo: el campo lo dice y deja elegir. */
function _cascadeClashNote(sc, el, c, who) {
    var host = _cascadeFieldHost(el);
    if (!host) return;
    var old = host.querySelector(':scope > .cas-remote-clash');
    if (old) old.remove();
    var box = document.createElement('div');
    box.className = 'cas-remote-clash';
    box.setAttribute('role', 'status');
    box.innerHTML = '<span>' + escapeHtml(who) + ' lo cambió a <b>' + escapeHtml(_cascadeFieldText(el, c.theirs)) + '</b>. ' +
        'Tú tienes <b>' + escapeHtml(_cascadeFieldText(el, c.mine)) + '</b> sin guardar.</span>' +
        '<span class="cas-remote-clash-btns"><button type="button" class="btn-secondary" data-act="theirs">Usar el de ' + escapeHtml(who) + '</button>' +
        '<button type="button" class="btn-secondary" data-act="mine">Conservar el mío</button></span>';
    box.addEventListener('click', function(e) {
        var b = e.target && e.target.closest && e.target.closest('button[data-act]');
        if (!b) return;
        if (b.getAttribute('data-act') === 'theirs') {
            _cascadeSetFieldVal(el, c.theirs);
            if (_cascadeDirty[sc.root]) delete _cascadeDirty[sc.root][c.key];
            if (el.getAttribute('data-field')) { try { el.dispatchEvent(new Event('input', { bubbles: true })); } catch (er) {} }
        }
        box.remove();
    });
    host.appendChild(box);
}

/**
 * LA forma de repintar una pantalla de vehículo por un cambio remoto. Recarga con el
 * vehículo de la nube y devuelve lo que la persona tocó, con foco, cursor y tarjeta.
 * → el plan aplicado ({keep, flash, clash}) o null si la pantalla no existe.
 */
function cascadeRepaintKeeping(sc, who) {
    var root = document.getElementById(sc.root);
    if (!root || typeof window[sc.load] !== 'function') return null;
    var mine = cascadeFieldsSnapshot(root);
    var dirty = Object.assign({}, _cascadeDirty[sc.root] || {});
    var loaded = _cascadeLoaded[sc.root] || {};
    var act = document.activeElement, actKey = '', selS = null, selE = null;
    if (act && root.contains(act)) {
        actKey = _cascadeFieldKey(act, root);
        try { selS = act.selectionStart; selE = act.selectionEnd; } catch (e) {}
    }
    var card = (sc.root === 'op-content' && typeof opCardsCurrentKey === 'function') ? opCardsCurrentKey() : '';
    var scrollY = window.scrollY || 0;
    var plan;
    _cascadeRepainting = true;
    try {
        window[sc.load]();
        root = document.getElementById(sc.root);
        var fresh = cascadeFieldsSnapshot(root);
        plan = cascadeRepaintPlan(loaded, mine, fresh, dirty);
        plan.keep.forEach(function(k) {
            var el = _cascadeFieldByKey(root, k);
            if (!el) return;
            _cascadeSetFieldVal(el, mine[k]);
            // Los gases recalculan su estado (% del límite) con su propio oninput.
            if (el.getAttribute('data-field')) { try { el.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) {} }
        });
        _cascadeDirty[sc.root] = dirty;
        _cascadeLoaded[sc.root] = fresh;
        _cascadePainted[sc.root] = null;
        var v = _cascadeScreenVehicle(sc);
        if (v) _cascadePainted[sc.root] = { id: String(v.id), sig: _cascadeVehSig(v), status: v.status };
    } finally {
        _cascadeRepainting = false;
    }
    if (sc.root === 'op-content' && plan.keep.length && typeof markUnsaved === 'function') markUnsaved();
    plan.flash.forEach(function(k) { var el = _cascadeFieldByKey(root, k); if (el) _cascadeMarkRemote(el, who); });
    plan.clash.forEach(function(c) { var el = _cascadeFieldByKey(root, c.key); if (el) _cascadeClashNote(sc, el, c, who); });
    var refocus = function() {
        var el = actKey ? _cascadeFieldByKey(document.getElementById(sc.root), actKey) : null;
        if (!el || !el.focus) return;
        try { el.focus({ preventScroll: true }); } catch (e) {}
        if (selS != null) { try { el.setSelectionRange(selS, selE); } catch (e) {} }
    };
    if (card && typeof opCardsGoToKey === 'function') {
        // loadVehicle sale y vuelve a entrar al modo tarjetas (a los 60 ms): regresar a la misma.
        // Repintar no cambia el modo: si estaba en tarjetas, sigue en tarjetas aunque se
        // hubiera entrado a mano sin guardarlo como preferencia.
        setTimeout(function() {
            try {
                if (typeof opCardsActive === 'function' && !opCardsActive() && typeof opCardsEnter === 'function') opCardsEnter();
                opCardsGoToKey(card);
            } catch (e) {}
            setTimeout(refocus, 180);
        }, 120);
    } else {
        try { window.scrollTo(0, scrollY); } catch (e) {}
        refocus();
    }
    return plan;
}

/**
 * La llama el sync cuando llegan vehículos de otro equipo. Repinta la pantalla de
 * vehículo que se ve (Operación, Liberación o Aprobación) si su vehículo cambió.
 */
function cascadeOnRemoteVehicleChange() {
    if (typeof document === 'undefined') return;
    CASCADE_SCREENS.forEach(function(sc) {
        var root = document.getElementById(sc.root);
        if (!root || !root.getClientRects().length) return;
        var v = _cascadeScreenVehicle(sc);
        var p = _cascadePainted[sc.root];
        if (!v || !p || p.id !== String(v.id)) return;
        if (_cascadeVehSig(v) === p.sig) return;
        var who = (typeof fbVehRemoteWho === 'function') ? fbVehRemoteWho(v) : 'otro equipo';
        var statusChanged = p.status !== v.status;
        cascadeRepaintKeeping(sc, who);
        if (statusChanged && typeof showToast === 'function') {
            var lbl = (CONFIG.statusLabels && CONFIG.statusLabels[v.status]) || v.status;
            showToast(who + ' pasó este vehículo a «' + lbl + '». La pantalla de ' + sc.name + ' ya muestra cómo quedó.', 'info', 8000);
        }
    });
}

if (typeof window !== 'undefined' && typeof document !== 'undefined' && document.addEventListener) {
    // Los cargadores se envuelven (patrón de opcards con loadVehicle): al terminar, lo
    // pintado es la nueva base.
    CASCADE_SCREENS.forEach(function(sc) {
        var orig = window[sc.load];
        if (typeof orig !== 'function') return;
        window[sc.load] = function() {
            var r = orig.apply(this, arguments);
            try { _cascadeAfterLoad(sc); } catch (e) { console.warn('cascade after-load:', e); }
            return r;
        };
    });
    // "Sucio" = lo que la persona tocó en la pantalla desde que se cargó.
    var _cascadeTrackDirty = function(e) {
        if (_cascadeRepainting || !e.target) return;
        CASCADE_SCREENS.forEach(function(sc) {
            var root = document.getElementById(sc.root);
            if (!root || !root.contains(e.target)) return;
            var k = _cascadeFieldKey(e.target, root);
            if (!k) return;
            (_cascadeDirty[sc.root] = _cascadeDirty[sc.root] || {})[k] = true;
        });
    };
    document.addEventListener('input', _cascadeTrackDirty, true);
    document.addEventListener('change', _cascadeTrackDirty, true);
    // [3.39.0] Tocar una pantalla la hace la activa ANTES de que corra cualquier botón suyo (los
    // pies de los pasos viven fuera del formulario: cuentan como de la pantalla que se ve).
    var _cascadeTouch = function(e) {
        var t = e.target;
        if (!t || !t.closest) return;
        var r = t.closest('#op-content, #lib-content, #appr-content');
        if (r) cascadeClaimScreen(r.id);
        else if (t.closest('#oc-head, #oc-foot, #ls-head, #ls-foot')) cascadeClaimVisible();
    };
    ['pointerdown', 'touchstart', 'focusin', 'keydown', 'click', 'input', 'change'].forEach(function(ev) {
        document.addEventListener(ev, _cascadeTouch, { capture: true, passive: true });
    });
    // Guardar Operación escribe SIEMPRE en el vehículo de su formulario, aunque la llame un
    // temporizador con otra pantalla al frente (y entonces el activo se deja como estaba).
    var _origSave = window.saveProgress;
    if (typeof _origSave === 'function') window.saveProgress = function() {
        var antes = activeVehicleId, sc = _cascadeVisibleScreen();
        cascadeClaimScreen('op-content');
        try { return _origSave.apply(this, arguments); }
        finally { if (sc && sc.root !== 'op-content') activeVehicleId = antes; }
    };
}

/** [R5-M2] Silent auto-save: calls saveProgress without UI fanfare */
function _autoSaveSilent() {
    if (!activeVehicleId || !_unsavedChanges) return;
    var vehicle = db.vehicles.find(function(v){ return v.id == activeVehicleId; });
    if (!vehicle) return;
    // Save without button animation or toast
    saveProgress({ silent: true });
}

// ── [Fase 2.2] Debounced auto-save for focusout scenarios ──
var _debouncedAutoSaveSilent = debounce(function() { if (_unsavedChanges) _autoSaveSilent(); }, 500);

function setupUnsavedTracking() {
    var container = document.getElementById('op-content');
    if (!container) return;
    container.addEventListener('input', markUnsaved);
    container.addEventListener('change', markUnsaved);
    // [v23.4] El indicador de cada sección ("faltan N" / ✓) sigue lo que se va capturando.
    var _badgesSoon = debounce(function() { smartFormUpdateBadges(); }, 250);
    container.addEventListener('input', _badgesSoon);
    container.addEventListener('change', _badgesSoon);
    // [R5-M2] Register auto-save on blur/visibility change
    autoSaveInit('cop15', _autoSaveSilent, function(){ return _unsavedChanges; });

    // [R5-M2][Fase 2.2] Auto-save when individual fields lose focus (debounced)
    container.addEventListener('focusout', function(e) {
        if (_unsavedChanges && e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA')) {
            _debouncedAutoSaveSilent();
        }
    });
}

// [M02] FILTRO CASCADA]
// ======================================================================

    // [v16.1] ¿La "regulación" es en realidad un vehículo eléctrico? Los EVs del catálogo
    // usan el voltaje de carga (220V/120V) como valor de EMISSION REGULATION — no es una
    // norma de emisiones y no requiere perfil de límites.
    function _isEVRegulation(name) {
        if (!name) return false;
        var n = String(name).trim().toUpperCase();
        return /^\d+\s*V$/.test(n) || n === 'EV';
    }

    // [v16.1] Autorelleno cuando la celda EMISSION REGULATION viene VACÍA en el CSV
    // (típico de EVs en el archivo fuente): motor en KW = eléctrico → 'EV'; si no,
    // 'N/A' visible para que el operador vea qué configuración necesita dato. Con los
    // chips sin perfil ya seleccionables, ninguno de los dos atora la cascada.
    function _normalizeRegulation(regValue, engineCapacity) {
        var reg = (regValue || '').trim();
        if (reg !== '') return reg;
        return /KW/i.test(engineCapacity || '') ? 'EV' : 'N/A';
    }

    function parseCSV() {
        // Check for user-imported CSV first, fall back to embedded
        const customCSV = localStorage.getItem('kia_config_csv_raw');
        const csvSource = customCSV || CSV_CONFIGURATIONS;
        const lines = csvSource.trim().split('\n');
        const headers = lines[0].split(',');

        allConfigurations = [];
        let autoFilledRegs = 0;
        for(let i = 1; i < lines.length; i++) {
            const values = lines[i].split(',');
            const config = {};
            headers.forEach((header, index) => {
                config[header] = values[index] || '';
            });
            // [v16.1] Celda (o columna) de regulación vacía → autorellenar (EV si el motor es eléctrico)
            if (!config['EMISSION REGULATION'] && config['Modelo']) {
                config['EMISSION REGULATION'] = _normalizeRegulation('', config['ENGINE CAPACITY']);
                autoFilledRegs++;
            }
            allConfigurations.push(config);
        }
        if (autoFilledRegs > 0) {
            console.log('Regulación autorrellenada (EV/N-A) en ' + autoFilledRegs + ' configuración(es) sin dato');
        }

        // [v17.9] Las configuraciones creadas a mano (Gestor de Configuraciones →
        // "Nueva Configuración Manual", localStorage `kia_manual_configs`) SOLO se
        // fusionaban dentro de _doSaveManualConfig, es decir en la sesión en la que
        // se capturaban. Al recargar, parseCSV reconstruía allConfigurations desde el
        // CSV y las borraba de la cascada: seguían listadas en el gestor pero ya no
        // aparecían en los desplegables. La fusión pertenece aquí, junto al parseo.
        if (typeof _mergeManualConfigsIntoAll === 'function') _mergeManualConfigsIntoAll();

setAltaDatetimeIfEmpty(true);
        
        console.log(`Configuraciones cargadas: ${allConfigurations.length}${customCSV ? ' (CSV importado)' : ' (embebido)'}`);
    }

    function cascadeFilter(changedField) {
        // Guardar el valor seleccionado
        const selectId = fieldMapping[changedField];
        if(selectId) {
            const value = document.getElementById(selectId).value;
            if(value) {
                currentFilters[changedField] = value;
                document.getElementById(selectId).classList.add('selected');
            } else {
                delete currentFilters[changedField];
                document.getElementById(selectId).classList.remove('selected');
            }
        }
        
        // Filtrar configuraciones basadas en los filtros actuales
        let filtered = allConfigurations.filter(config => {
            for(let field in currentFilters) {
                if(config[field] !== currentFilters[field]) {
                    return false;
                }
            }
            return true;
        });
        
        // Actualizar todos los selectores con opciones disponibles
        updateSelectOptions(filtered);
        
        // Actualizar contador
        document.getElementById('configCount').textContent = filtered.length;
        
        // Mostrar resultado
        displayConfigResult(filtered);
    }


    function updateSelectOptions(filtered) {
        // Para cada campo, obtener valores únicos de las configuraciones filtradas
        Object.keys(fieldMapping).forEach(csvField => {
            const selectId = fieldMapping[csvField];
            const select = document.getElementById(selectId);
            if(!select) return;
            
            // Si este campo ya está seleccionado, no lo modificamos
            if(currentFilters[csvField]) return;
            
            // Obtener valores únicos
            const uniqueValues = [...new Set(filtered.map(c => c[csvField]))].filter(v => v).sort();
            
            // Guardar la opción actual
            const currentValue = select.value;
            
            // Reconstruir opciones
            select.innerHTML = '<option value="">Todos</option>';
            uniqueValues.forEach(val => {
                const option = document.createElement('option');
                option.value = val;
                option.textContent = val;
                select.appendChild(option);
            });
            
            // Restaurar valor si aún existe
            if(currentValue && uniqueValues.includes(currentValue)) {
                select.value = currentValue;
            }
        });
    }


    function displayConfigResult(filtered) {
        const resultDiv = document.getElementById('cfg_result');
        
        if(Object.keys(currentFilters).length === 0) {
            resultDiv.className = 'config-result empty';
            resultDiv.innerHTML = '<strong>Código de Configuración:</strong> Seleccione al menos el MODELO';
            return;
        }
        
        if(filtered.length === 0) {
            // [v17.9] Antes esto era un callejón sin salida: el operador veía "no hay
            // configuraciones" sin saber que el catálogo se puede ampliar. La salida
            // (dar de alta la configuración a mano) ahora está a un toque.
            resultDiv.className = 'config-result empty';
            resultDiv.innerHTML = '<strong>⚠️ No hay configuraciones</strong> que coincidan con estos filtros.<br>' +
                '<span style="font-size: var(--fs-sm);">Si el vehículo existe pero no está en el catálogo (por ejemplo una variante HEV nueva), ' +
                'puedes darlo de alta sin salir de aquí.</span><br>' +
                '<button type="button" onclick="if(typeof openManualConfigForm===\'function\')openManualConfigForm();" ' +
                'style="margin-top: var(--space-sm);padding: var(--space-sm) var(--space-md);font-size: var(--fs-sm);font-weight:700;background:var(--kia-red);color:#fff;border:none;border-radius: var(--radius-lg);cursor:pointer;">' +
                '➕ Nueva configuración manual</button>';
            return;
        }
        
        resultDiv.className = 'config-result complete';
        
        if(filtered.length === 1) {
            const config = filtered[0];
            const _regName = config['EMISSION REGULATION'] || '';
            const _hasProfile = (typeof getRegulationProfile === 'function') ? !!getRegulationProfile(_regName) : true;
            // [v16.1] EV (220V/120V/EV): informativo, no advertencia — un eléctrico no
            // tiene emisiones de escape y no requiere perfil de límites.
            const _regHint = (_regName && _isEVRegulation(_regName)) ? `
                <div style="margin-top: var(--space-md);background:rgba(16,185,129,0.08);border:1px solid rgba(16,185,129,0.3);border-radius: var(--radius-xl);padding: var(--space-sm) var(--space-md);font-size:12px;color:#047857;">
                    ⚡ Vehículo eléctrico (<strong>${escapeHtml(_regName)}</strong>) — sin emisiones de escape; no aplica captura de gases ni perfil de límites.
                </div>` : (_regName && !_hasProfile) ? `
                <div style="margin-top: var(--space-md);background:rgba(245,158,11,0.1);border:1px solid rgba(245,158,11,0.3);border-radius: var(--radius-xl);padding: var(--space-sm) var(--space-md);font-size:12px;color:#b45309;">
                    ⚠️ La regulación <strong>${escapeHtml(_regName)}</strong> no tiene perfil de límites configurado. Será necesario para liberar emisiones.
                    <button onclick="switchPlatform('panel');setTimeout(function(){if(typeof pnSwitchTab==='function')pnSwitchTab('pn-regulations');},150);" style="margin-left: var(--space-sm);background:#b45309;color:#fff;border:none;padding: var(--space-xs) var(--space-md);border-radius: var(--radius-lg);font-size: var(--fs-sm);font-weight:700;cursor:pointer;">⚗️ Configurar</button>
                </div>` : '';
            resultDiv.innerHTML = `
                <strong>✅ CONFIGURACIÓN ÚNICA ENCONTRADA:</strong><br>
                <div style="display:flex;align-items:center;gap: var(--space-sm);margin-top: var(--space-md);">
                    <div style="font-family: monospace; color: var(--kia-red); font-weight: bold;flex:1;">
                        ${config.codigo_config_text}
                    </div>
                    <button onclick="copyToClipboard('${config.codigo_config_text.replace(/'/g,"\\'")}', this)" style="background:var(--kia-dark);color:#fff;border:none;padding: var(--space-sm) var(--space-md);border-radius: var(--radius-lg);font-size: var(--fs-sm);font-weight:700;cursor:pointer;white-space:nowrap;">📋 Copiar</button>
                </div>
                <div style="margin-top: var(--space-md); font-size: 0.9rem; color:var(--muted);">
                    <strong>Modelo:</strong> ${config.Modelo} |
                    <strong>Año:</strong> ${config['MODEL YEAR (VIN)']} |
                    <strong>Motor:</strong> ${config['ENGINE CAPACITY']}<br>
                    <strong>Transmisión:</strong> ${config.TRANSMISSION} |
 			<strong>Env:</strong> ${config['ENVIRONMENT PACKAGE']} |
                    <strong>Regulación:</strong> ${config['EMISSION REGULATION']}
                </div>${_regHint}
            `;
        } else {
            resultDiv.innerHTML = `
                <strong>📋 ${filtered.length} CONFIGURACIONES POSIBLES</strong><br>
                <div style="margin-top: var(--space-md); font-size: 0.85rem;">
                    Continúe filtrando para reducir las opciones...
                </div>
            `;
        }
    }


    function resetFilters() {
        currentFilters = {};
        
        // Limpiar todos los selectores
        Object.values(fieldMapping).forEach(selectId => {
            const select = document.getElementById(selectId);
            if(select) {
                select.value = '';
                select.classList.remove('selected');
            }
        });
        
        // Reiniciar con todas las configuraciones
        updateSelectOptions(allConfigurations);
        document.getElementById('configCount').textContent = allConfigurations.length;
        
        const resultDiv = document.getElementById('cfg_result');
        resultDiv.className = 'config-result empty';
        resultDiv.innerHTML = '<strong>Código de Configuración:</strong> Seleccione al menos el MODELO';
    }



// [M02b] VISUAL CASCADE TREE
// ======================================================================

var cascadeSelections = {};
var cascadeAutoSelected = {};

var cascadeFieldLabels = {
    'Modelo': 'MODELO',
    'MODEL YEAR (VIN)': 'AÑO',
    'ENGINE CAPACITY': 'MOTOR',
    'TRANSMISSION': 'TRANSMISIÓN',
    'ENVIRONMENT PACKAGE': 'ENV PKG',
    'EMISSION REGULATION': 'REGULACIÓN',
    'REGION': 'REGIÓN',
    'TIRE ASSY': 'LLANTAS',
    'BODY TYPE': 'CARROCERÍA',
    'DRIVE TYPE': 'DRIVE',
    'ENGINE PACKAGE': 'ENG PKG'
};

function getCascadeOptionsForLevel(fieldName) {
    var filtered = allConfigurations.filter(function(config) {
        for (var f in cascadeSelections) {
            if (config[f] !== cascadeSelections[f]) return false;
        }
        return true;
    });
    var counts = {};
    filtered.forEach(function(config) {
        var val = config[fieldName];
        if (val) counts[val] = (counts[val] || 0) + 1;
    });
    var options = Object.keys(counts).sort().map(function(val) {
        return { value: val, count: counts[val] };
    });
    return { options: options, totalFiltered: filtered.length };
}

// ── Type-ahead config search (sits on top of the cascade tree) ──
function cascadeSearch(q) {
    var box = document.getElementById('cascade-search-results');
    if (!box) return;
    q = (q || '').trim().toLowerCase();
    if (q.length < 2) { box.style.display = 'none'; box.innerHTML = ''; return; }
    var terms = q.split(/\s+/);
    var matches = (allConfigurations || []).filter(function(c) {
        var hay = ((c.Modelo||'') + ' ' + (c['MODEL YEAR (VIN)']||'') + ' ' + (c['ENGINE CAPACITY']||'') + ' ' +
            (c.TRANSMISSION||'') + ' ' + (c['EMISSION REGULATION']||'') + ' ' + (c['DRIVE TYPE']||'') + ' ' +
            (c['BODY TYPE']||'') + ' ' + (c.REGION||'') + ' ' + (c.codigo_config_text||'')).toLowerCase();
        return terms.every(function(t) { return hay.indexOf(t) !== -1; });
    }).slice(0, 12);
    if (matches.length === 0) {
        box.style.display = 'block';
        box.innerHTML = '<div style="padding: var(--space-sm) var(--space-md);color:var(--muted);font-size:12px;">Sin coincidencias</div>';
        return;
    }
    var html = '';
    matches.forEach(function(c) {
        var i = allConfigurations.indexOf(c);
        var label = (c.Modelo||'') + ' ' + (c['MODEL YEAR (VIN)']||'') + ' · ' + (c['ENGINE CAPACITY']||'') + ' ' +
            (c.TRANSMISSION||'') + ' · ' + (c['EMISSION REGULATION']||'');
        html += '<button type="button" onclick="cascadePickConfig(allConfigurations[' + i + '])" style="display:block;width:100%;text-align:left;border:none;border-bottom:1px solid var(--border);background:#fff;padding: var(--space-sm) var(--space-md);font-size:12px;cursor:pointer;">' + escapeHtml(label) + '</button>';
    });
    box.style.display = 'block';
    box.innerHTML = html;
}

// Apply a full config selection from the type-ahead picker (reuses cascade state).
function cascadePickConfig(cfg) {
    if (!cfg) return;
    var fields = Object.keys(fieldMapping);
    // Clear current cascade state (keep object references intact)
    fields.forEach(function(f) { delete cascadeSelections[f]; delete cascadeAutoSelected[f]; delete currentFilters[f]; });
    // Set every level from the picked config
    fields.forEach(function(f) {
        if (cfg[f]) {
            cascadeSelections[f] = cfg[f];
            currentFilters[f] = cfg[f];
            var sel = document.getElementById(fieldMapping[f]);
            if (sel) {
                if (![].some.call(sel.options, function(o){ return o.value === cfg[f]; })) {
                    var o = document.createElement('option'); o.value = cfg[f]; o.textContent = cfg[f]; sel.appendChild(o);
                }
                sel.value = cfg[f]; sel.classList.add('selected');
            }
        }
    });
    var filtered = allConfigurations.filter(function(c) {
        for (var f in currentFilters) { if (c[f] !== currentFilters[f]) return false; }
        return true;
    });
    updateSelectOptions(filtered);
    var cntEl = document.getElementById('configCount'); if (cntEl) cntEl.textContent = filtered.length;
    renderCascadeTree();
    displayConfigResult(filtered);
    var box = document.getElementById('cascade-search-results'); if (box) { box.style.display = 'none'; box.innerHTML = ''; }
    var inp = document.getElementById('cascade-search-input'); if (inp) inp.value = '';
}

function renderCascadeTree() {
    var fields = Object.keys(fieldMapping);
    var levelsEl = document.getElementById('cascade-levels');
    var breadcrumbEl = document.getElementById('cascade-breadcrumb');
    if (!levelsEl || !breadcrumbEl) return;

    // Determine which levels are completed/active/pending
    var firstUnselected = -1;
    for (var i = 0; i < fields.length; i++) {
        if (!cascadeSelections[fields[i]]) {
            firstUnselected = i;
            break;
        }
    }
    if (firstUnselected === -1) firstUnselected = fields.length;

    // Render breadcrumb
    var crumbHtml = '';
    if (firstUnselected === 0) {
        crumbHtml = '<span class="cascade-breadcrumb-placeholder">Seleccione un modelo para comenzar</span>';
    } else {
        for (var b = 0; b < firstUnselected; b++) {
            if (b > 0) crumbHtml += '<span class="cascade-breadcrumb-sep">›</span>';
            var autoTag = cascadeAutoSelected[fields[b]] ? ' <span style="font-size:0.6rem;opacity:0.6;">auto</span>' : '';
            crumbHtml += '<span class="cascade-breadcrumb-item" onclick="deselectCascadeLevel(\'' + fields[b] + '\')">' +
                '<span class="crumb-label">' + cascadeFieldLabels[fields[b]] + ':</span> ' +
                cascadeSelections[fields[b]] + autoTag + '</span>';
        }
    }
    breadcrumbEl.innerHTML = crumbHtml;

    // Render levels
    var html = '';
    for (var lvl = 0; lvl < fields.length; lvl++) {
        var field = fields[lvl];
        var label = cascadeFieldLabels[field];
        var state = 'pending';
        if (cascadeSelections[field]) {
            state = 'completed';
        } else if (lvl === firstUnselected) {
            state = 'active';
        }

        html += '<div class="cascade-level ' + state + '">';
        html += '<div class="cascade-level-header">';
        html += '<span><span class="level-step">' + (lvl + 1) + '</span>' + label + '</span>';
        if (state === 'completed') {
            html += '<span class="level-change" onclick="deselectCascadeLevel(\'' + field + '\')">cambiar</span>';
        }
        html += '</div>';

        if (state === 'active') {
            var data = getCascadeOptionsForLevel(field);
            html += '<div class="cascade-chips">';
            if (field === 'EMISSION REGULATION') {
                var profiles = typeof getAllRegulationProfiles === 'function' ? getAllRegulationProfiles() : [];
                var profileNames = profiles.map(function(p){ return p.name; });
                var withProfile = data.options.filter(function(o){ return profileNames.indexOf(o.value) !== -1; });
                var withoutProfile = data.options.filter(function(o){ return profileNames.indexOf(o.value) === -1; });
                if (profiles.length === 0) {
                    html += '<div style="background:#fef3c7;border:1px solid #fde68a;border-radius: var(--radius-lg);padding: var(--space-sm) var(--space-md);font-size:12px;margin-bottom: var(--space-sm);">⚠️ No hay perfiles de regulación configurados. ' +
                        '<button onclick="switchPlatform(\'panel\');setTimeout(function(){pnSwitchTab(\'pn-regulations\');},200);" style="background:none;border:none;color:#2563eb;text-decoration:underline;cursor:pointer;font-size:12px;padding:0;">Configurar regulaciones →</button></div>';
                    data.options.forEach(function(opt) {
                        var escaped = opt.value.replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/'/g,'&#39;').replace(/</g,'&lt;');
                        var escapedAttr = opt.value.replace(/\\/g,'\\\\').replace(/'/g,"\\'").replace(/"/g,'\\"');
                        html += '<button class="cascade-chip" style="opacity:0.5;" onclick="selectCascadeChip(\'' + field + '\',\'' + escapedAttr + '\')" title="Sin perfil de regulación configurado">' +
                            escaped + ' <span class="chip-count">(' + opt.count + ')</span></button>';
                    });
                } else {
                    // [v16.1] Los sin-perfil ya NO se ocultan: se separan en EVs (⚡, sin tono
                    // de advertencia — un eléctrico no requiere perfil de límites) y resto
                    // (⚠, seleccionable pero avisando que falta perfil para liberar emisiones).
                    var evOpts = withoutProfile.filter(function(o){ return _isEVRegulation(o.value); });
                    var noProfileOpts = withoutProfile.filter(function(o){ return !_isEVRegulation(o.value); });
                    if (withProfile.length === 0 && evOpts.length === 0 && noProfileOpts.length > 0) {
                        html += '<div style="background:#fef3c7;border:1px solid #fde68a;border-radius: var(--radius-lg);padding: var(--space-sm) var(--space-md);font-size:12px;margin-bottom: var(--space-sm);">⚠️ Ninguna regulación disponible tiene perfil configurado — puedes seleccionarla igual, pero configúralo antes de liberar emisiones. ' +
                            '<button onclick="switchPlatform(\'panel\');setTimeout(function(){pnSwitchTab(\'pn-regulations\');},200);" style="background:none;border:none;color:#2563eb;text-decoration:underline;cursor:pointer;font-size:12px;padding:0;">Configurar →</button></div>';
                    }
                    withProfile.forEach(function(opt) {
                        var escaped = opt.value.replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/'/g,'&#39;').replace(/</g,'&lt;');
                        var escapedAttr = opt.value.replace(/\\/g,'\\\\').replace(/'/g,"\\'").replace(/"/g,'\\"');
                        html += '<button class="cascade-chip" onclick="selectCascadeChip(\'' + field + '\',\'' + escapedAttr + '\')">' +
                            escaped + ' <span class="chip-count">(' + opt.count + ')</span></button>';
                    });
                    evOpts.forEach(function(opt) {
                        var escaped = opt.value.replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/'/g,'&#39;').replace(/</g,'&lt;');
                        var escapedAttr = opt.value.replace(/\\/g,'\\\\').replace(/'/g,"\\'").replace(/"/g,'\\"');
                        html += '<button class="cascade-chip" onclick="selectCascadeChip(\'' + field + '\',\'' + escapedAttr + '\')" title="Vehículo eléctrico — sin emisiones de escape (no requiere perfil de límites)">⚡ ' +
                            escaped + ' <span class="chip-count">(' + opt.count + ')</span></button>';
                    });
                    noProfileOpts.forEach(function(opt) {
                        var escaped = opt.value.replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/'/g,'&#39;').replace(/</g,'&lt;');
                        var escapedAttr = opt.value.replace(/\\/g,'\\\\').replace(/'/g,"\\'").replace(/"/g,'\\"');
                        html += '<button class="cascade-chip" style="opacity:0.6;border-style:dashed;" onclick="selectCascadeChip(\'' + field + '\',\'' + escapedAttr + '\')" title="Sin perfil de límites — configúralo en Datos → Regulaciones antes de liberar emisiones">⚠ ' +
                            escaped + ' <span class="chip-count">(' + opt.count + ')</span></button>';
                    });
                    if (noProfileOpts.length > 0) {
                        html += '<div style="font-size: var(--fs-sm);color:var(--muted);margin-top: var(--space-sm);">Las regulaciones con ⚠ no tienen perfil de límites (necesario para liberar emisiones). ' +
                            '<button onclick="switchPlatform(\'panel\');setTimeout(function(){pnSwitchTab(\'pn-regulations\');},200);" style="background:none;border:none;color:#2563eb;text-decoration:underline;cursor:pointer;font-size: var(--fs-sm);padding:0;">Configurar →</button></div>';
                    }
                }
            } else if (data.options.length === 0) {
                html += '<span style="color:var(--muted);font-size:0.85rem;">Sin opciones disponibles</span>';
            } else {
                data.options.forEach(function(opt) {
                    var escaped = opt.value.replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/'/g,'&#39;').replace(/</g,'&lt;');
                    var escapedAttr = opt.value.replace(/\\/g,'\\\\').replace(/'/g,"\\'").replace(/"/g,'\\"');
                    html += '<button class="cascade-chip" onclick="selectCascadeChip(\'' + field + '\',\'' + escapedAttr + '\')">' +
                        escaped + ' <span class="chip-count">(' + opt.count + ')</span></button>';
                });
            }
            html += '</div>';
        } else if (state === 'completed') {
            // Show selected value inline in header (already via breadcrumb)
        } else {
            // Pending — just the collapsed header
        }

        html += '</div>';
    }
    levelsEl.innerHTML = html;

    // Update counter
    var totalFiltered = allConfigurations.filter(function(config) {
        for (var f in cascadeSelections) {
            if (config[f] !== cascadeSelections[f]) return false;
        }
        return true;
    });
    document.getElementById('configCount').textContent = totalFiltered.length;
    displayConfigResult(totalFiltered);

    // v17.14: el bloque de homologación aparece/desaparece según la región elegida
    // (y se autollena si esa config ya se ligó antes a un MC code del ICMS).
    if (typeof homoAltaSync === 'function') homoAltaSync();
}

function selectCascadeChip(fieldName, value) {
    var fields = Object.keys(fieldMapping);
    var idx = fields.indexOf(fieldName);

    // Set this selection
    cascadeSelections[fieldName] = value;

    // Clear all subsequent selections
    for (var i = idx + 1; i < fields.length; i++) {
        delete cascadeSelections[fields[i]];
        delete cascadeAutoSelected[fields[i]];
    }

    // Sync hidden select and call existing cascadeFilter
    var selectId = fieldMapping[fieldName];
    var selectEl = document.getElementById(selectId);
    if (selectEl) {
        selectEl.value = value;
        selectEl.classList.add('selected');
    }
    currentFilters[fieldName] = value;

    // Clear downstream filters and selects
    for (var j = idx + 1; j < fields.length; j++) {
        delete currentFilters[fields[j]];
        var sid = fieldMapping[fields[j]];
        var sel = document.getElementById(sid);
        if (sel) {
            sel.value = '';
            sel.classList.remove('selected');
        }
    }

    // Update hidden selects via existing filter logic
    var filtered = allConfigurations.filter(function(config) {
        for (var f in currentFilters) {
            if (config[f] !== currentFilters[f]) return false;
        }
        return true;
    });
    updateSelectOptions(filtered);

    // Auto-advance: if next level has only 1 option, auto-select it
    renderCascadeTree();
    autoAdvanceCascade();
}

function autoAdvanceCascade() {
    var fields = Object.keys(fieldMapping);
    for (var i = 0; i < fields.length; i++) {
        if (!cascadeSelections[fields[i]]) {
            var data = getCascadeOptionsForLevel(fields[i]);
            if (data.options.length === 1) {
                // Auto-select the only option
                cascadeSelections[fields[i]] = data.options[0].value;
                cascadeAutoSelected[fields[i]] = true;
                currentFilters[fields[i]] = data.options[0].value;
                var selectId = fieldMapping[fields[i]];
                var selectEl = document.getElementById(selectId);
                if (selectEl) {
                    selectEl.value = data.options[0].value;
                    selectEl.classList.add('selected');
                }
                // Continue checking next levels
                var filtered = allConfigurations.filter(function(config) {
                    for (var f in currentFilters) {
                        if (config[f] !== currentFilters[f]) return false;
                    }
                    return true;
                });
                updateSelectOptions(filtered);
            } else {
                break;
            }
        }
    }
    renderCascadeTree();
}

function deselectCascadeLevel(fieldName) {
    var fields = Object.keys(fieldMapping);
    var idx = fields.indexOf(fieldName);

    // Clear this and all subsequent selections
    for (var i = idx; i < fields.length; i++) {
        delete cascadeSelections[fields[i]];
        delete cascadeAutoSelected[fields[i]];
        delete currentFilters[fields[i]];
        var selectId = fieldMapping[fields[i]];
        var selectEl = document.getElementById(selectId);
        if (selectEl) {
            selectEl.value = '';
            selectEl.classList.remove('selected');
        }
    }

    // Rebuild filtered options
    var filtered = allConfigurations.filter(function(config) {
        for (var f in currentFilters) {
            if (config[f] !== currentFilters[f]) return false;
        }
        return true;
    });
    updateSelectOptions(filtered);
    renderCascadeTree();
}

function resetCascadeTree() {
    cascadeSelections = {};
    cascadeAutoSelected = {};
    resetFilters();
    renderCascadeTree();
}

// ── Preload Alta from a Test Plan item ─────────────────────────────
// Called by tpStartTestFromPlan (testplan.js) after switching to COP15
// → Alta. Tries to locate the exact configuration by code; falls back
// to matching fields if the code is not in the catalog. Shows a
// dismissible banner so the technician knows the form was pre-filled.
function cop15PreloadFromPlan(preload) {
    if (!preload) return;
    var banner = document.getElementById('plan-preload-banner');

    var match = null;
    if (preload.configCode && Array.isArray(allConfigurations)) {
        match = allConfigurations.find(function (c) {
            return c && c.codigo_config_text === preload.configCode;
        });
    }

    if (match) {
        // Internal catalog mode (default) — cascade by field.
        setMode('internal');
        resetCascadeTree();
        // tpState field-map → CSV field names
        var shortToCsv = {
            mod: 'Modelo', my: 'MODEL YEAR (VIN)', eng: 'ENGINE CAPACITY',
            tx: 'TRANSMISSION', ep: 'ENVIRONMENT PACKAGE',
            reg: 'EMISSION REGULATION', rgn: 'REGION', drv: 'DRIVE TYPE',
            body: 'BODY TYPE', tire: 'TIRE ASSY', engpkg: 'ENGINE PACKAGE'
        };
        var fieldsInOrder = Object.keys(fieldMapping);
        fieldsInOrder.forEach(function (csvField) {
            var val = match[csvField];
            if (val == null || val === '') return;
            cascadeSelections[csvField] = val;
            currentFilters[csvField] = val;
            var selectId = fieldMapping[csvField];
            var selectEl = document.getElementById(selectId);
            if (selectEl) {
                // Ensure the value exists as an option (options are rebuilt by updateSelectOptions)
                if (!Array.from(selectEl.options).some(function (o) { return o.value === val; })) {
                    var opt = document.createElement('option');
                    opt.value = val;
                    opt.textContent = val;
                    selectEl.appendChild(opt);
                }
                selectEl.value = val;
                selectEl.classList.add('selected');
            }
        });
        // Refresh downstream filter options and the result display
        var filtered = allConfigurations.filter(function (c) {
            for (var f in currentFilters) {
                if (c[f] !== currentFilters[f]) return false;
            }
            return true;
        });
        updateSelectOptions(filtered);
        var countEl = document.getElementById('configCount');
        if (countEl) countEl.textContent = filtered.length;
        displayConfigResult(filtered);
        renderCascadeTree();
    } else {
        // No exact match — fall back to manual mode and leave fields
        // blank so the technician chooses explicitly.
        setMode('external');
    }

    // Set a sensible default purpose (technician can override)
    var purposeSel = document.getElementById('vehiclePurpose');
    if (purposeSel && !purposeSel.value && preload.purpose) {
        purposeSel.value = preload.purpose;
    }
    // [3.28.0] Una fila de correlación trae el VIN del Master: se escribe como si se tecleara
    // (así corren el aviso de re-test y el ICMS), solo si el campo está vacío.
    var vinEl = document.getElementById('vin');
    if (vinEl && preload.vin && !vinEl.value) {
        vinEl.value = preload.vin;
        try { vinEl.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) {}
    }

    // Render the banner
    if (banner) {
        var matchLabel = preload.activity === 'correlacion'
            ? (match ? 'Prueba de correlación: la configuración es la de la última prueba de este Master.' : 'Prueba de correlación: elige la configuración del vehículo Master.')
            : match
            ? 'Configuración del catálogo aplicada.'
            : 'Esta configuración del plan no existe en el catálogo. Revisa o cambia a modo manual.';
        banner.innerHTML =
            '<div class="plan-preload-banner-inner">' +
                '<span class="plan-preload-banner-icon">📋</span>' +
                '<div class="plan-preload-banner-body">' +
                    '<strong>Precargado desde el plan semanal — Semana ' + (preload.weekIdx + 1) + '</strong>' +
                    '<div>' + escapeHtml(preload.configCode || (preload.activity === 'correlacion' ? 'Correlación' + (preload.vin ? ' · ' + preload.vin : '') : '(sin código)')) + '</div>' +
                    '<small>' + matchLabel + ' Si este vehículo es otra config, cámbiala manualmente antes de registrar.</small>' +
                '</div>' +
                '<button class="plan-preload-banner-close" onclick="cop15ClearPlanPreload()" title="Descartar precarga">✕</button>' +
            '</div>';
        banner.style.display = 'block';
    }

    // Scroll the Alta panel into view so the banner is visible
    var alta = document.getElementById('panel-alta');
    if (alta && alta.scrollIntoView) {
        try { alta.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) {}
    }
}

function cop15ClearPlanPreload() {
    window._pendingCop15Preload = null;
    var banner = document.getElementById('plan-preload-banner');
    if (banner) { banner.style.display = 'none'; banner.innerHTML = ''; }
}

function initCascadeTree() {
    if (!allConfigurations || allConfigurations.length === 0) return;
    cascadeSelections = {};
    cascadeAutoSelected = {};
    renderCascadeTree();
}

// [M03] INTERFAZ Y NAVEGACIÓN]
// ======================================================================

    document.querySelectorAll('.tab').forEach(tab => {
        tab.addEventListener('click', (e) => {
            // [R5-M2] Auto-save silently instead of blocking modal
            if (_unsavedChanges && tab.dataset.tab !== 'seguimiento') {
                _autoSaveSilent();
            }
            _switchToCop15Tab(tab);
        });
    });
    if (typeof a11yTablist === 'function') {
        var _cop15TabsEl = document.querySelector('#platform-cop15 .tabs');
        a11yTablist(_cop15TabsEl);
        if (typeof a11yTablistSync === 'function' && _cop15TabsEl) {
            a11yTablistSync(_cop15TabsEl, _cop15TabsEl.querySelector('.tab.active') || _cop15TabsEl.querySelector('.tab'));
        }
    }

    function _switchToCop15Tab(tab) {
        // Special: "Consumibles" tab navigates to inventory (stays within Pruebas group)
        if (tab.dataset.tab === 'consumibles') {
            // Cambio de sección DIRECTO y síncrono (no depender de switchPlatform, cuyo
            // camino con document.startViewTransition no aplicaba el cambio COP15→Inventario).
            document.querySelectorAll('.platform-section').forEach(function(s){ s.classList.remove('active'); });
            var invSec = document.getElementById('platform-inventory');
            if (invSec) invSec.classList.add('active');
            document.querySelectorAll('.platform-tab').forEach(function(t){ t.classList.remove('active'); });
            var pt = document.getElementById('ptab-pruebas'); if (pt) pt.classList.add('active');
            document.querySelectorAll('.bottom-nav-item').forEach(function(b){ b.classList.remove('active'); });
            var bn = document.getElementById('bnav-pruebas'); if (bn) bn.classList.add('active');
            if (typeof toggleActionBar === 'function') toggleActionBar(false);
            if (typeof _currentPlatform !== 'undefined') _currentPlatform = 'inventory';
            try { localStorage.setItem('kia_last_module','inventory'); } catch(e){}
            if (typeof invPreloadData === 'function') invPreloadData();
            if (typeof invRestoreTab === 'function') invRestoreTab(); else if (typeof invRender === 'function') invRender();
            if (typeof invUpdateBadges === 'function') invUpdateBadges();
            window.scrollTo({ top: 0, behavior: 'smooth' });
            return;
        }
        // If we're currently on inventory, switch back to cop15 section first
        if (typeof _currentPlatform !== 'undefined' && (_currentPlatform === 'inventory')) {
            if (typeof switchPlatform === 'function') {
                // Force _currentPlatform so switchPlatform doesn't short-circuit
                _currentPlatform = '__switching__';
                switchPlatform('cop15');
            }
        }
        document.querySelectorAll('.tab, .tab-panel').forEach(function(el){ el.classList.remove('active'); });
        tab.classList.add('active');
        document.getElementById('panel-' + tab.dataset.tab).classList.add('active');
        if (typeof a11yTablistSync === 'function') {
            a11yTablistSync(document.querySelector('#platform-cop15 .tabs'), tab);
        }
        localStorage.setItem('kia_cop15_activeTab', tab.dataset.tab);
        cascadeClaimVisible();   // [3.39.0]
        if (tab.dataset.tab === 'kanban') renderKanban();
        var isOp = tab.dataset.tab === 'seguimiento';
        toggleActionBar(isOp && !!activeVehicleId);
        refreshAllLists();
        updateProgressBar();
        // Re-inject tooltips for the new tab
        cascadeInjectTooltips();
        // v16.0: banner de ayuda de esta pestaña (slot estático, ver index.html panel-*)
        if (typeof helpBannerHTML === 'function') {
            var _hSlot = document.getElementById('help-banner-slot-cop15-' + tab.dataset.tab);
            if (_hSlot) _hSlot.innerHTML = helpBannerHTML('cop15-' + tab.dataset.tab);
        }
    }

    // Setup real-time field validation for Alta form
    (function setupAltaValidation() {
        var vinInput = document.getElementById('vin');
        var purposeSelect = document.getElementById('vehiclePurpose');
        var regOperator = document.getElementById('reg_operator');

        if (vinInput) {
            vinInput.addEventListener('input', function() {
                // [V7-E4] VIN Smart Input: auto-uppercase, strip spaces/dashes
                vinInput.value = vinInput.value.toUpperCase().replace(/[\s\-]/g, '');
                // Only judge/shake once the user has typed a full 17-char VIN (or cleared
                // the field back to valid/empty) — mid-typing lengths are not an error.
                if (vinInput.value.length === 0 || vinInput.value.length === 17) {
                    validateField(vinInput, {
                        required: true,
                        exactLength: 17,
                        pattern: /^[A-HJ-NPR-Z0-9]{17}$/,
                        patternMsg: '17 caracteres alfanuméricos (sin I, O, Q)'
                    });
                } else {
                    // Clear any stale valid/error state while mid-typing, but don't shake.
                    vinInput.classList.remove('field-valid', 'field-error', 'field-missing');
                }
                // [V7-E4] Check duplicates
                if (vinInput.value.length === 17) v7CheckVinDuplicate(vinInput.value);
                // [3.7.1] Re-test: el ICMS del VIN se llena solo (y se retira si el VIN cambia).
                if (typeof homoAltaSync === 'function') homoAltaSync();
            });
            vinInput.addEventListener('blur', function() {
                validateField(vinInput, {
                    required: true,
                    exactLength: 17,
                    pattern: /^[A-HJ-NPR-Z0-9]{17}$/,
                    patternMsg: '17 caracteres alfanuméricos (sin I, O, Q)'
                });
            });
        }
        if (purposeSelect) {
            purposeSelect.addEventListener('change', function() {
                validateField(purposeSelect, { required: true });
            });
        }
        if (regOperator) {
            regOperator.addEventListener('change', function() {
                validateField(regOperator, { required: true });
            });
        }
    })();

    // Setup unsaved changes tracking
    try { setupUnsavedTracking(); } catch(e) {}

    // Inject field help tooltips (CASCADE_TOOLTIPS may not be ready yet)
    try { cascadeInjectTooltips(); } catch(e) {}

    // v16.0: banner de ayuda del tab activo por defecto (Alta) — el resto se puebla al hacer clic
    try {
        var _hSlot0 = document.getElementById('help-banner-slot-cop15-alta');
        if (_hSlot0 && typeof helpBannerHTML === 'function') _hSlot0.innerHTML = helpBannerHTML('cop15-alta');
    } catch (e) {}

    function toggleMode() {
        const isExternal = document.getElementById('modeToggle').checked;
        document.getElementById('container-internal').style.display = isExternal ? 'none' : 'block';
        document.getElementById('container-external').style.display = isExternal ? 'block' : 'none';
        document.getElementById('lblInt').classList.toggle('active', !isExternal);
        document.getElementById('lblExt').classList.toggle('active', isExternal);
        if (isExternal) _altaPopulateManualRegulations();
    }

    // [v17.10] El alta manual pedía la regulación como texto libre, así que cualquier
    // dato del vehículo (la transmisión "6DCT", por ejemplo) terminaba guardado como si
    // fuera una norma de emisiones y la Liberación se quedaba sin perfil de límites.
    // Ahora se elige de los perfiles configurados; "Otra" sigue permitiendo escribirla,
    // y vacío ("Definir al liberar") deja la decisión para la pestaña Liberación.
    function _altaPopulateManualRegulations() {
        var sel = document.getElementById('man_regulation');
        if (!sel) return;
        var prev = sel.value;
        var profiles = (typeof getAllRegulationProfiles === 'function') ? getAllRegulationProfiles() : [];
        var html = '<option value="">Definir al liberar</option>';
        profiles.forEach(function(p) {
            html += '<option value="' + escapeHtml(p.name) + '">' + escapeHtml(p.name) + '</option>';
        });
        html += '<option value="__other__">Otra (escribir)…</option>';
        sel.innerHTML = html;
        if (prev && Array.from(sel.options).some(function(o) { return o.value === prev; })) sel.value = prev;
        altaManualRegChanged();
    }

    function altaManualRegChanged() {
        var sel = document.getElementById('man_regulation');
        var other = document.getElementById('man_regulation_other');
        if (!sel || !other) return;
        other.style.display = sel.value === '__other__' ? 'block' : 'none';
    }

    // Valor efectivo de la regulación capturada en el alta manual ('' = definir al liberar).
    function _altaManualRegValue() {
        var sel = document.getElementById('man_regulation');
        if (!sel) return '';
        if (sel.value === '__other__') {
            var other = document.getElementById('man_regulation_other');
            return other ? other.value.trim() : '';
        }
        return sel.value;
    }

    // Configuración del vehículo dado de alta en modo manual (una sola definición,
    // usada por el resumen de confirmación y por el guardado real).
    function _altaManualConfig() {
        var cfg = {
            'Modelo': document.getElementById('man_model').value,
            'ENGINE CAPACITY': document.getElementById('man_engine').value,
            'EMISSION REGULATION': _altaManualRegValue() || 'N/A'
        };
        var txEl = document.getElementById('man_transmission');
        if (txEl && txEl.value.trim()) cfg['TRANSMISSION'] = txEl.value.trim();
        return cfg;
    }


    function setMode(mode) {
        document.getElementById('modeToggle').checked = (mode === 'external');
        toggleMode();
    }


    var OPERATOR_SELECT_IDS = ['reg_operator', 'op_recep', 'test_responsible', 'precond_responsible', 'simple_operator'];

    /**
     * [3.38.2] LA definición de quién se ofrece como operador. PURA. Son los operadores
     * ACTIVOS del panel; la lista del código (`fallback`) solo sirve mientras no hay ninguno.
     * Quien tiene la sesión abierta siempre aparece. Antes las listas salían de cuatro nombres
     * escritos en el código y nadie las refrescaba: un operador dado de alta no se encontraba.
     */
    function operatorNamesFor(roster, fallback, sessionName) {
        var out = [];
        var add = function(n) { n = String(n || '').trim(); if (n && out.indexOf(n) < 0) out.push(n); };
        (roster || []).forEach(function(o) { if (o && o.active !== false) add(o.name); });
        if (!out.length) (fallback || []).forEach(add);
        add(sessionName);
        return out;
    }

    /** Repinta las listas de operador conservando lo elegido (aunque ya no esté en la lista). */
    function operatorSelectsSync() {
        var roster = (typeof pnState !== 'undefined' && pnState && pnState.operators) || [];
        var me = (typeof authGetCurrentUserName === 'function') ? authGetCurrentUserName('') : '';
        var names = operatorNamesFor(roster, CONFIG.operators, me);
        OPERATOR_SELECT_IDS.forEach(function(id) {
            var sel = document.getElementById(id);
            if (!sel) return;
            var cur = sel.value;
            sel.innerHTML = '<option value="">Seleccionar…</option>' + names.map(function(n) {
                return '<option value="' + escapeHtml(n) + '">' + escapeHtml(n) + '</option>';
            }).join('');
            if (cur) sel.value = cur;   // data-chips-keep: si no está en la lista, se agrega
            if (!sel._opHook) {
                sel._opHook = true;
                sel.addEventListener('change', function() { if (this.value) localStorage.setItem('kia_last_operator', this.value); });
            }
        });
        return names;
    }
    function populateOperators() { operatorSelectsSync(); }

    /**
     * [3.38.2] Propone a quien tiene la sesión, y solo en la etapa que se está haciendo. Antes
     * ponía al ÚLTIMO operador elegido en el equipo, y también en las etapas que siguen: quien
     * recibía el vehículo quedaba como responsable de una prueba que corría otra persona.
     */
    function autoFillOperators(stageIds) {
        var who = (typeof authGetCurrentUserName === 'function') ? authGetCurrentUserName('') : '';
        if (!who) who = localStorage.getItem('kia_last_operator') || '';
        if (!who) return;
        (stageIds || ['reg_operator', 'op_recep', 'simple_operator']).forEach(function(id) {
            var sel = document.getElementById(id);
            if (!sel || sel.value || sel.disabled) return;
            if (Array.prototype.some.call(sel.options, function(o) { return o.value === who; })) sel.value = who;
        });
    }



function setupAccordionSingleOpen(containerId, defaultOpenId = '') {
  const container = document.getElementById(containerId);
  if (!container) return;

  const accs = Array.from(container.querySelectorAll('details.acc'));
  if (accs.length === 0) return;

  // 1) Estado inicial: cerrar todos
  accs.forEach(d => d.removeAttribute('open'));

  // 2) Abrir uno por default (por id) o el primero
  let def = defaultOpenId ? document.getElementById(defaultOpenId) : null;
  if (!def || !accs.includes(def)) def = accs[0];
  def.setAttribute('open', '');

  // 3) Regla: solo uno abierto durante uso. [v23.4] Una sola vez por acordeón: esto
  // se llama en cada carga de vehículo y antes apilaba un listener (y un scroll) más
  // cada vez.
  accs.forEach(d => {
    if (d.dataset.singleOpen) return;
    d.dataset.singleOpen = '1';
    d.addEventListener('toggle', () => {
      if (!d.open || document.body.classList.contains('op-cards')) return;   // [3.39.0] un paso junta campos de dos secciones
      accs.forEach(other => {
        if (other !== d) other.removeAttribute('open');
      });
      setTimeout(() => { if (!document.body.classList.contains('op-cards')) d.scrollIntoView({ behavior:'smooth', block:'start' }); }, 100);
    });
  });
}

    function updateProgressBar() {
        // [2.30.0] Las pruebas históricas no pasaron por este flujo: no cuentan en el avance.
        const total = db.vehicles.filter(v => !vehicleIsHistoric(v)).length;
        if(total === 0) {
            document.getElementById('mainProgress').style.width = '0%';
            document.getElementById('progressText').textContent = 'Sin vehículos';
            return;
        }
        
        const archived = db.vehicles.filter(v => v.status === 'archived').length;
        const percentage = Math.round((archived / total) * 100);
        
        document.getElementById('mainProgress').style.width = percentage + '%';
        document.getElementById('progressText').textContent = `${archived}/${total} completados (${percentage}%)`;
    }



// [M04] REGISTRO DE VEHÍCULOS]
// ======================================================================

    // [R3-M6] VIN ISO 3779 checksum validation
    function _vinCheckDigit(vin) {
        var translitMap = {A:1,B:2,C:3,D:4,E:5,F:6,G:7,H:8,J:1,K:2,L:3,M:4,N:5,P:7,R:9,S:2,T:3,U:4,V:5,W:6,X:7,Y:8,Z:9};
        var weights = [8,7,6,5,4,3,2,10,0,9,8,7,6,5,4,3,2];
        var sum = 0;
        for (var i = 0; i < 17; i++) {
            var c = vin[i];
            var val = /\d/.test(c) ? parseInt(c) : (translitMap[c] || 0);
            sum += val * weights[i];
        }
        var rem = sum % 11;
        return rem === 10 ? 'X' : String(rem);
    }

    function validateVIN(input) {
        input.value = input.value.toUpperCase().replace(/[^A-HJ-NPR-Z0-9]/g, '');
        const counter = document.getElementById('vinCounter');
        const length = input.value.length;
        counter.textContent = `${length}/17 caracteres`;

        if(length === 17) {
            counter.style.color = tokenColor('--ok-text');
            counter.textContent += ' ✓';

            // [R3-M6] Checksum validation
            var checkResult = _vinCheckDigit(input.value);
            var checksumHint = document.getElementById('vin-checksum-hint');
            if (!checksumHint) {
                checksumHint = document.createElement('div');
                checksumHint.id = 'vin-checksum-hint';
                checksumHint.style.cssText = 'font-size: var(--fs-xs);padding:2px 0;margin-top: var(--space-2xs);';
                counter.parentElement.appendChild(checksumHint);
            }
            if (input.value[8] === checkResult) {
                checksumHint.style.color = tokenColor('--ok-text');
                checksumHint.textContent = '✅ Check digit válido (ISO 3779)';
            } else {
                checksumHint.style.color = tokenColor('--warn-text');
                checksumHint.textContent = '⚠️ Check digit no coincide (esperado: ' + checkResult + ')';
            }
            // Real-time duplicate check
            var vin = input.value;
            var dupActive = db.vehicles.find(function(v) { return v.vin === vin && vehicleIsLive(v); });
            var dupArchived = db.vehicles.find(function(v) { return v.vin === vin && vehicleIsPastTest(v); });
            var warning = document.getElementById('vin-dup-warning');
            if (!warning) {
                warning = document.createElement('div');
                warning.id = 'vin-dup-warning';
                warning.style.cssText = 'font-size:12px;padding: var(--space-sm) var(--space-md);border-radius: var(--radius-lg);margin-top: var(--space-xs);';
                counter.parentElement.appendChild(warning);
            }
            if (dupActive) {
                warning.style.display = 'block';
                warning.style.background = 'rgba(239,68,68,0.1)';
                warning.style.color = tokenColor('--danger-text');
                warning.style.border = '1px solid rgba(239,68,68,0.3)';
                warning.textContent = '⚠️ VIN ya existe como vehículo activo (' + (CONFIG.statusLabels[dupActive.status] || dupActive.status) + ')';
            } else if (dupArchived) {
                warning.style.display = 'block';
                warning.style.background = 'rgba(245,158,11,0.1)';
                warning.style.color = tokenColor('--warn-text');
                warning.style.border = '1px solid rgba(245,158,11,0.3)';
                warning.textContent = '⚠️ VIN existe en ' + (vehicleIsHistoric(dupArchived) ? 'pruebas históricas' : 'archivados') + ' (se creará nuevo registro)';
            } else {
                warning.style.display = 'none';
            }
        } else if(length > 0) {
            counter.style.color = tokenColor('--warn-text');
            var warning = document.getElementById('vin-dup-warning');
            if (warning) warning.style.display = 'none';
        } else {
            counter.style.color = '#64748b';
            var warning = document.getElementById('vin-dup-warning');
            if (warning) warning.style.display = 'none';
        }
    }

    function validateVehicleData() {
        const vin = document.getElementById('vin').value;
        const purpose = document.getElementById('vehiclePurpose').value;
        const operator = document.getElementById('reg_operator').value;
        const isExternal = document.getElementById('modeToggle').checked;
        
        // [2.12.0] Cada rechazo marca SU campo (aria-invalid + mensaje debajo) y lleva a él.
        if (typeof uiFieldErrorsClear === 'function') uiFieldErrorsClear(document.getElementById('panel-alta'));
        const $ = function(id) { return document.getElementById(id); };
        if(!/^[A-HJ-NPR-Z0-9]{17}$/.test(vin)) {
            return uiInvalid($('vin'), 'El VIN debe tener 17 caracteres: letras y números, sin I, O ni Q. Tiene ' + vin.length + '.');
        }

        if(db.vehicles.some(v => v.vin === vin && vehicleIsLive(v))) {
            return uiInvalid($('vin'), 'Este VIN ya está dado de alta y su prueba sigue abierta. Búscalo en Operación.');
        }

        // Warn if VIN exists in archived vehicles (duplicate detection)
        if(db.vehicles.some(v => v.vin === vin && v.status === 'archived')) {
            showToast('Este VIN ya fue probado anteriormente (archivado)', 'warning');
        }

        if(!purpose) {
            return uiInvalid($('vehiclePurpose'), 'Elige para qué es la prueba.');
        }

        if(!operator) {
            return uiInvalid($('reg_operator'), 'Elige quién da de alta el vehículo.');
        }

        if(!isExternal) {
            // [3.40.0] La configuración tiene que quedar COMPLETA. Antes bastaba el modelo: con 145
            // posibles se guardaba como 'MANUAL' con un solo dato, y el vehículo quedaba sin familia,
            // sin regla de reposo propia y sin poder acreditar su fila del plan.
            const falta = altaConfigMissing(allConfigurations, currentFilters, Object.keys(fieldMapping));
            if (falta.n !== 1) {
                const tree = $('cascade-levels') || $('cfg_model');
                if (tree && tree.scrollIntoView) tree.scrollIntoView({ behavior: 'smooth', block: 'center' });
                showToast(falta.n === 0 ? 'Esa combinación no existe en el catálogo. Vuelve a elegir, o usa "Ingreso Manual".'
                    : 'Falta elegir: ' + falta.fields.map(f => String(cascadeFieldLabels[f] || f).toLowerCase()).join(', ') + '. Quedan ' + falta.n + ' configuraciones posibles.', 'warning', 6000);
                return false;
            }
        } else {
            const manModel = document.getElementById('man_model').value;
            const manEngine = document.getElementById('man_engine').value;

            if(!manModel) return uiInvalid($('man_model'), 'Escribe el modelo.');
            if(!manEngine) return uiInvalid($('man_engine'), 'Escribe el motor.');
        }
        
        return true;
    }

    function confirmAlta() {
        if (!_cascadeGate('test.register', 'dar de alta un vehículo')) return;
        if(!validateVehicleData()) return;
        
        const isExternal = document.getElementById('modeToggle').checked;
        const vin = document.getElementById('vin').value;
        const purpose = document.getElementById('vehiclePurpose').value;
        const operator = document.getElementById('reg_operator').value;
        
        let config = {};
        let configCode = 'MANUAL';
        
        if(!isExternal) {
            // Buscar la configuración exacta
            let filtered = allConfigurations.filter(c => {
                for(let field in currentFilters) {
                    if(c[field] !== currentFilters[field]) return false;
                }
                return true;
            });
            
            if(filtered.length === 1) {
                configCode = filtered[0].codigo_config_text;
            } else if(filtered.length > 1) {
                configCode = `MULTI (${filtered.length} opciones)`;
            }
            
            config = {...currentFilters};
        } else {
            config = _altaManualConfig();
        }
        
setAltaDatetimeIfEmpty(true);

        const summary = `
            <div style="background:var(--surface-alt); padding: var(--space-lg); border-radius: var(--radius-xl); line-height: 1.8;">
                <strong>VIN:</strong> ${vin}<br>
                <strong>Propósito:</strong> ${purpose}<br>
                <strong>Código Config:</strong> ${configCode}<br>
                <strong>Modelo:</strong> ${config['Modelo']}<br>
                <strong>Motor:</strong> ${config['ENGINE CAPACITY'] || 'N/A'}<br>
                <strong>Transmisión:</strong> ${config['TRANSMISSION'] || 'N/A'}<br>
		<strong>Env Package:</strong> ${config['ENVIRONMENT PACKAGE'] || 'N/A'}<br>
                <strong>Regulación:</strong> ${config['EMISSION REGULATION'] || 'N/A'}${(isExternal && !_altaManualRegValue()) ? ' <span style="color:var(--warn-text);">(se elegirá al liberar)</span>' : ''}<br>
                <strong>Operador:</strong> ${operator}<br>
                <strong>Modo:</strong> ${isExternal ? 'Manual' : 'Catálogo'}
            </div>
        `;
        
        document.getElementById('summaryBody').innerHTML = summary;
        document.getElementById('modalConfirm').style.display = 'flex';
    }


    function saveNewVehicle() {
        if (!_cascadeGate('test.register', 'dar de alta un vehículo')) return;
        const isExternal = document.getElementById('modeToggle').checked;
        
        let config = {};
        let configCode = 'MANUAL';
        
        if(!isExternal) {
            let filtered = allConfigurations.filter(c => {
                for(let field in currentFilters) {
                    if(c[field] !== currentFilters[field]) return false;
                }
                return true;
            });
            
            if(filtered.length === 1) {
                configCode = filtered[0].codigo_config_text;
            }
            
            config = {...currentFilters};
        } else {
            config = _altaManualConfig();
        }
        
        const adhocEl = document.getElementById('vehicleAdhoc');
        const regDtEl = document.getElementById('reg_datetime');
        const pl = altaPlanLink(window._pendingCop15Preload, configCode, config);

        const res = cascadeRegisterVehicle({
            vin: document.getElementById('vin').value,
            purpose: document.getElementById('vehiclePurpose').value,
            config: config,
            configCode: configCode,
            adhoc: !!(adhocEl && adhocEl.checked),
            homolog: (typeof homoAltaIsEurope === 'function' && homoAltaIsEurope()
                      && typeof homoAltaCollect === 'function') ? homoAltaCollect() : null,
            planLink: pl.link,
            operator: document.getElementById('reg_operator').value,
            at: regDtEl ? regDtEl.value : ''
        });
        closeModal('modalConfirm');
        if (!res.ok) {
            const campo = { vin: 'vin', purpose: 'vehiclePurpose', operator: 'reg_operator', at: 'reg_datetime' }[res.field];
            uiInvalid(campo ? document.getElementById(campo) : null, res.msg);
            return;
        }

        showToast('Vehículo registrado exitosamente', 'success');
        if (pl.link && pl.link.variantChanged && pl.fit && pl.fit.level !== 'exacta' && typeof tpFitDiffText === 'function') {
            setTimeout(function() {
                showToast('Quedó ligado a su fila del plan. Al liberarse la acreditará como sustitución — ' +
                          tpFitDiffText(pl.fit) + '.', 'info', 8000);
            }, 900);
        }

setAltaDatetimeIfEmpty(true);
        
        // Reset
        document.getElementById('vin').value = '';
        document.getElementById('vehiclePurpose').value = '';
        if (adhocEl) adhocEl.checked = false;
        if (typeof homoAltaReset === 'function') homoAltaReset();
        cop15ClearPlanPreload();
        resetCascadeTree();
        validateVIN(document.getElementById('vin'));
        
        refreshAllLists();
        updateProgressBar();
    }

/**
 * [3.40.0] Qué falta elegir para que quede UNA configuración. PURA.
 * → {n: cuántas quedan, fields: los campos sin elegir que todavía las distinguen}.
 */
function altaConfigMissing(list, filters, fields) {
    filters = filters || {};
    var left = (list || []).filter(function(c) {
        return c && Object.keys(filters).every(function(f) { return c[f] === filters[f]; });
    });
    var falta = left.length < 2 ? [] : (fields || []).filter(function(f) {
        return !filters[f] && left.some(function(c) { return c[f] !== left[0][f]; });
    });
    return { n: left.length, fields: falta };
}

/**
 * La fila del plan de la que salió un alta. → {link: fromPlanItem|null, fit}.
 *
 * [2.27.0] El enlace sobrevive a un cambio de VARIANTE: basta con que el NÚCLEO coincida
 * (modelo, motor, transmisión, año, norma, región) y la fila se acreditará como sustitución.
 * Si cambia el núcleo es otra prueba y no se liga.
 */
function altaPlanLink(pre, configCode, config) {
    if (!pre || pre.source !== 'weekly-plan') return { link: null, fit: null };
    var fit = null;
    if (pre.configCode !== configCode &&
        typeof tpConfigFit === 'function' && typeof _tpVehicleCfg === 'function' && typeof tpConfigByDesc === 'function') {
        try {
            fit = tpConfigFit(_tpVehicleCfg({ configCode: configCode, config: config }),
                              tpConfigByDesc(pre.configCode) || pre.planItem || {});
        } catch (e) { fit = null; }
    }
    if (pre.configCode !== configCode && !(fit && fit.level !== 'otra')) return { link: null, fit: fit };
    var link = {
        weekIdx: pre.weekIdx,
        itemIdx: pre.itemIdx,
        // v23: el par (planId, itemUid) es la identidad estable. `weekIdx`/`itemIdx` son índices
        // de array y quedan solo como respaldo para los vehículos dados de alta antes.
        planId: pre.planId || null,
        itemUid: pre.itemUid || null,
        configCode: pre.configCode,
        variantChanged: pre.configCode !== configCode
    };
    try {
        if (!link.planId && typeof tpState === 'object' && tpState && tpState.weeklyPlans) {
            var pl = tpState.weeklyPlans[link.weekIdx];
            if (pl && typeof tpPlanId === 'function') link.planId = tpPlanId(pl);
        }
    } catch (e) {}
    return { link: link, fit: fit };
}

/**
 * [3.40.0] EL único escritor de un alta: el formulario del Alta y "Llegó una unidad" pasan por
 * aquí. No lee ni pinta pantallas.
 * d = {vin, purpose, config, configCode, adhoc, homolog, planLink, operator, at:'' | fecha local}
 * → {ok:true, vehicle} | {ok:false, field, msg}. Si no se pudo guardar, no queda en memoria.
 */
function cascadeRegisterVehicle(d) {
    d = d || {};
    if (!_cascadeGate('test.register', 'dar de alta un vehículo')) return { ok: false, field: '', msg: 'Tu usuario no puede dar de alta vehículos.' };
    var vin = String(d.vin || '').toUpperCase();
    if (!ALTA_CORR_VIN_RE.test(vin)) return { ok: false, field: 'vin', msg: 'El VIN debe tener 17 caracteres: letras y números, sin I, O ni Q. Tiene ' + vin.length + '.' };
    if (db.vehicles.some(function(v) { return v.vin === vin && vehicleIsLive(v); })) {
        return { ok: false, field: 'vin', msg: 'Este VIN ya está dado de alta y su prueba sigue abierta. Búscalo en Operación.' };
    }
    if (!d.purpose) return { ok: false, field: 'purpose', msg: 'Elige para qué es la prueba.' };
    if (!d.operator) return { ok: false, field: 'operator', msg: 'Elige quién da de alta el vehículo.' };
    if (!d.config || !d.config['Modelo']) return { ok: false, field: 'config', msg: 'Falta la configuración del vehículo.' };
    var when = d.at ? new Date(d.at) : new Date();
    if (isNaN(when.getTime())) return { ok: false, field: 'at', msg: 'La fecha y hora de alta no es válida.' };
    var at = when.toISOString(), code = d.configCode || 'MANUAL', adhoc = !!d.adhoc, link = d.planLink || null;
    var session = (typeof authGetCurrentUser === 'function' && authGetCurrentUser()) || null;

    var v = {
        id: nextVehicleId(),
        vin: vin,
        purpose: d.purpose,
        config: d.config,
        configCode: code,
        adhoc: adhoc,
        // v17.14: ficha de homologación (solo vehículos Europa). Se guarda EN EL VEHÍCULO, no por
        // configuración, para que quede constancia de con qué coeficientes y contra qué CO2
        // declarado se corrió ESTE vehículo.
        homolog: d.homolog || null,
        fromPlanItem: link,
        status: 'registered',
        // El operador es asignación de trabajo, no identidad. Junto a él se graba la identidad
        // REAL de la sesión, inmutable, para que la bitácora no dependa de un campo editable.
        registeredBy: d.operator,
        registeredSessionUser: (typeof authGetCurrentUserName === 'function') ? authGetCurrentUserName('') : '',
        registeredSessionUserId: session ? session.id : null,
        registeredDeviceId: (typeof FB_DEVICE_ID !== 'undefined') ? FB_DEVICE_ID : '',
        registeredAt: at,
        // [2.8.0] Sello de revisión dirigida: se decide AQUÍ, al dar de alta, y el vehículo
        // termina con las reglas con las que empezó. Sin sello = doble ciego.
        reviewFlow: (typeof reviewFlowSealFor === 'function' && typeof reviewFlowSettings === 'function' &&
                     reviewFlowSealFor(reviewFlowSettings(), at)) ? 'dirigida' : undefined,
        timeline: [{
            timestamp: at, user: d.operator,
            action: 'Vehículo Registrado' + (adhoc ? ' (fuera de plan)' : ''),
            data: { status: 'registered', configCode: code, adhoc: adhoc, fromPlanItem: link }
        }],
        testData: {},
        notes: []
    };
    db.vehicles.push(v);
    compactTimelineEntries();
    if (saveDB() === false) {
        db.vehicles.splice(db.vehicles.indexOf(v), 1);
        return { ok: false, field: '', msg: 'No se pudo guardar en este equipo, así que no quedó dado de alta. Revisa el espacio en Datos → Sistema y vuelve a intentar.' };
    }
    auditLog('cop15', 'vehicle_registered', { type: 'vehicle', id: v.id, label: v.vin }, 'Config: ' + code);
    if (typeof fbPostVehicleRegistered === 'function') fbPostVehicleRegistered(v.vin, v.configCode);

    // v17.14: deja constancia de los coeficientes usados y recuerda el enlace config → WO.
    // [2.29.0] El enlace ya no autollena: solo se SUGIERE (cada WO trae sus propios valores).
    var h = v.homolog;
    if (h && h.f0 != null) {
        var ed = h.edited && h.edited.length ? ', editado a mano: ' + h.edited.join('/') : '';
        auditLog('cop15', 'homologacion_capturada', { type: 'vehicle', id: v.id, label: v.vin },
            'f0=' + h.f0 + ' f1=' + h.f1 + ' f2=' + h.f2 + ' TM=' + h.tm + ' CO₂ target=' + h.co2Target +
            (h.workOrder ? ' WO=' + h.workOrder : '') +
            (/^icms/.test(h.source) ? ' (' + (h.photo ? '«' : 'archivo ICMS «') + (h.icmsFile || '') + '»' + (h.vinCheck === 'no-coincide' ? ', VIN del archivo NO coincide' : '') + ed + ')' : '') +
            (h.source === 'retest' ? ' (copiado de la prueba anterior del VIN, vehículo ' + h.fromVehicleId + ed + ')' : ''));
        if (typeof homoLinkConfig === 'function' && (h.workOrder || h.mcCode)) homoLinkConfig(code, h.workOrder || h.mcCode);
    }
    v7TrackPurposeUsage(v.purpose);
    v7TrackConfigUsage(v.configCode, v.config);
    if (typeof emitEvent === 'function') emitEvent('vehicle:registered', { vehicle: v });
    return { ok: true, vehicle: v };
}


// ======================================================================
// [M05] OPERACIÓN Y SEGUIMIENTO]
// ======================================================================



function updateOperationBlocksByPurpose(purpose) {
  const emBlock = document.getElementById('op-emissions-block');
  const simpleBlock = document.getElementById('op-simple-block');
  if (!emBlock || !simpleBlock) return;

  const em = isEmissionsPurpose(purpose);
  emBlock.style.display = em ? 'block' : 'none';
  simpleBlock.style.display = em ? 'none' : 'block';
  // [3.9.0] Es el único bloque de una prueba de formato simple: abrirlo ahorra un toque.
  if (!em) simpleBlock.open = true;
  // [3.9.0] Training pide solo fecha y resultado: sin operador (la sesión ya lo atribuye).
  const tr = typeof isTrainingPurpose === 'function' && isTrainingPurpose(purpose);
  const trBlock = document.getElementById('training-block');
  if (trBlock) trBlock.style.display = tr ? 'block' : 'none';
  const opGroup = document.getElementById('simple-operator-group');
  if (opGroup) opGroup.style.display = tr ? 'none' : '';
  const dtLbl = document.getElementById('simple-datetime-label');
  if (dtLbl) dtLbl.textContent = tr ? 'Fecha de la prueba' : 'Fecha/Hora';

  // Si no es emisiones, oculta verificación en prueba por seguridad
  if (!em) {
    const card = document.getElementById('test-verify-card');
    if (card) card.style.display = 'none';
  }
}


function toggleActionBar(show) {
  var bar = document.querySelector('.action-bar');
  if (bar) bar.classList.toggle('hidden', !show);
}

function loadVehicle() {
  activeVehicleId = document.getElementById('activeVehSelect').value;
  const content = document.getElementById('op-content');
  setupAccordionSingleOpen('op-emissions-block');

  if (!activeVehicleId) {
    content.style.display = 'none';
    toggleActionBar(false);
    return;
  }

  const vehicle = db.vehicles.find(v => v.id == activeVehicleId);
  if (!vehicle) {
    // Sin esto la pantalla se quedaba con el vehículo ANTERIOR cargado mientras el
    // selector ya mostraba otro: parecía que el cambio no había surtido efecto.
    activeVehicleId = null;
    content.style.display = 'none';
    toggleActionBar(false);
    document.getElementById('activeVehSelect').value = '';
    showToast('Ese vehículo ya no está disponible. Se actualizó la lista.', 'warning');
    refreshAllLists();
    return;
  }

  // [v23.5] Lo que había guardado cuando se llenó el formulario: es la BASE de la
  // fusión a tres bandas de saveProgress (ver cascadeThreeWay).
  _opSetLoadedBase(vehicle);

  // [V7-C1] Save active vehicle context
  if (typeof saveActiveVehicleContext === 'function') saveActiveVehicleContext(activeVehicleId);

  // [V7-C2] Restore draft if exists
  v7RestoreDraft(activeVehicleId);

  updateOperationBlocksByPurpose(vehicle.purpose);
  content.style.display = 'block';
  toggleActionBar(true);

  document.getElementById('vehicleInfo').innerHTML = `
    📋 <strong>VIN:</strong> ${vehicle.vin} |
    <strong>Propósito:</strong> ${vehicle.purpose} |
    <strong>Config:</strong> ${vehicle.configCode} |
    <strong>Estado:</strong> <span class="status-badge status-${vehicle.status}">${CONFIG.statusLabels[vehicle.status]}</span>
    <span id="op-save-state" class="op-save-state" aria-live="polite"></span>
    ${typeof fbVehChipHTML === 'function' ? fbVehChipHTML(vehicle) : ''}
    ${typeof fbPresenceChipHTML === 'function' ? fbPresenceChipHTML('veh:' + vehicle.id, { here: true, screen: 'Operación' }) : ''}
    <button type="button" class="btn-secondary op-corr-btn" onclick="vehicleCorrectAltaOpen('${String(vehicle.id).replace(/[^\w.-]/g, '')}')" title="Corregir VIN o configuración sin borrar el vehículo">✏️ Corregir alta</button>
  `;
  opSaveStateRender();

  document.getElementById('op_status').value =
    (vehicle.status === 'registered') ? 'in-progress' : vehicle.status;
  _opSetReadOnly(false);
  if (_opIsReadOnlyStatus(vehicle.status)) {
    document.getElementById('vehicleInfo').insertAdjacentHTML('beforeend',
      '<div class="op-readonly-note">🔒 ' + escapeHtml(_opReadOnlyMessage(vehicle)) + '</div>');
    _opSetReadOnly(true);
  }

  updateTestVerificationVisibility();
  initStatusPrevValue();

  // [3.25.0] El bloque de gases del Master se decide en CADA carga (un vehículo de
  // emisiones abierto después de un Master no debe heredarlo).
  masterGasSync(vehicle);

  // ===== MODO SIMPLE =====
  if (!isEmissionsPurpose(vehicle.purpose)) {
    const s = vehicle.testData?.simple || {};
    document.getElementById('simple_operator').value = s.operator || '';
    document.getElementById('simple_datetime').value = s.datetime || '';
    document.getElementById('simple_notes').value = s.notes || '';
    trainingFormFill(s.training);
    autoFillOperators();
    opNextStepRender();
    return;
  }

  // ===== EMISIONES =====
  const td = vehicle.testData || {};
  const p  = td.preconditioning || {};
  const tv = td.testVerification || {};

// ✅ Preacond (responsable + datetime)
document.getElementById('precond_datetime').value = p.datetime ?? '';
document.getElementById('precond_responsible').value = p.responsible ?? '';

if (!document.getElementById('precond_datetime').value) {
  setPrecondDatetimeIfEmpty(true);
}

  document.getElementById('test_responsible').value = td.testResponsible ?? '';
  document.getElementById('test_datetime').value    = td.testDatetime ?? '';

  // [v23.5] Recepción: operador, fecha/hora y notas se GUARDABAN pero nunca se cargaban
  // (issue #131). Al reabrir el vehículo —en este equipo o en otro— salían vacíos, y el
  // siguiente guardado (o el autoguardado al salir de cualquier campo) escribía '' encima.
  document.getElementById('op_recep').value         = td.operator ?? '';
  document.getElementById('op_datetime').value      = td.datetime ?? '';
  document.getElementById('op_notes').value         = td.notes ?? '';
  document.getElementById('op_odo').value           = td.odometer ?? '';
  document.getElementById('tire_pressure').value    = p.tirePressurePsi ?? '';

  document.getElementById('fuel_typein').value      = p.fuelTypeIn ?? '';
  document.getElementById('fuel_levelin').value     =
    (p.fuelLevelFractionIn == null) ? '' : String(p.fuelLevelFractionIn);

  document.getElementById('fuel_typepre').value     = p.fuelTypePre ?? '';
  document.getElementById('fuel_levelpre').value    = p.fuelLevelLitersPre ?? '';

  document.getElementById('precond_cycle').value    = p.cycle ?? '';
document.getElementById('precond_datetime').value = p.datetime ?? '';
document.getElementById('precond_responsible').value = p.responsible ?? '';
  document.getElementById('soak_time').value        = p.soakTimeH ?? '';
  document.getElementById('odo_pretest').value      = p.odoPretestKm ?? '';
  document.getElementById('precond_ok').value       = p.ok ?? '';

  document.getElementById('dtc_pending_before').value   = p.dtc?.pendingBefore ?? 'no';
  document.getElementById('dtc_confirmed_before').value = p.dtc?.confirmedBefore ?? 'no';
  document.getElementById('dtc_permanent_before').value = p.dtc?.permanentBefore ?? 'no';

  document.getElementById('tank_capacity').value    = p.tankCapacityL ?? '';
  document.getElementById('tire_pressure_in').value = p.tirePressureInPsi ?? '';
  document.getElementById('battery_soc').value      = p.batterySocPct ?? '';

  document.getElementById('test_tunnel').value      = tv.tunnel ?? '';
  document.getElementById('test_dyno_on').value     = tv.dyno ?? '';
  document.getElementById('test_fan_mode').value    = tv.fanMode ?? '';
  document.getElementById('test_fan_speed').value   = tv.fanSpeedKmh ?? '';
  document.getElementById('test_fan_flow').value    = tv.fanFlowM3Min ?? '';
  updateFanFieldsByMode();

  document.getElementById('test_inertia_ok').value  = tv.inertiaOk ?? '';
  document.getElementById('test_chains').value      = tv.chains ?? '';
  document.getElementById('test_slings').value      = tv.slings ?? '';
  document.getElementById('test_hood').value        = tv.hood ?? '';
  document.getElementById('test_rear_rollers').value= tv.rearRollers ?? '';
  { const _ts = document.getElementById('test_battery_soc'); if (_ts) _ts.value = tv.batterySocPct ?? ''; }
  document.getElementById('test_screen').value      = tv.screen ?? '';
  document.getElementById('test_mex_waitcheck').value = tv.mexWaitCheck ?? '';
  document.getElementById('test_verify_notes').value  = tv.notes ?? '';

  // Vacío sigue vacío (?? null, no || 0): un 0 real de f1/f2 se muestra, un hueco no.
  const storedSI = {
    etw: td.etw ?? null, tA: td.targetA ?? null, dA: td.dynoA ?? null,
    tB: td.targetB ?? null, dB: td.dynoB ?? null, tC: td.targetC ?? null, dC: td.dynoC ?? null
  };

  const show = fromSI(storedSI, currentUnitSystem);
  document.getElementById('etw').value  = _dynoShow(show.etw, 2);
  document.getElementById('tA').value  = _dynoShow(show.tA, 4);
  document.getElementById('dA').value  = _dynoShow(show.dA, 4);
  document.getElementById('tB').value  = _dynoShow(show.tB, 6);
  document.getElementById('dB').value  = _dynoShow(show.dB, 6);
  document.getElementById('tC').value  = _dynoShow(show.tC, 8);
  document.getElementById('dC').value  = _dynoShow(show.dC, 8);

  // Quien tiene la sesión, solo en la etapa que toca (3.38.2)
  autoFillOperators(['op_recep'].concat(td.odometer != null ? ['precond_responsible'] : [],
                                        vehicle.status === 'testing' ? ['test_responsible'] : []));

  // Show readiness checklist
  updateReadinessChecklist();

  // Auto-suggest dates based on cascade logic
  autoSuggestDates();

  // Update vehicle inline checklist
  if (typeof vclUpdate === 'function') vclUpdate();

  // [v23.4] Derivados: Target desde el ICMS (Europa), reposo calculado y sugerencia de cumple
  var _soakEl = document.getElementById('soak_time');
  if (_soakEl) _soakEl.removeAttribute('data-auto');
  if (cascadePrefillTargetsFromHomolog(vehicle) && typeof markUnsaved === 'function') markUnsaved();
  cascadeDerivedRefresh();
  // [v23.4] M5: lo que antes iba metido en la etiqueta ("Obligatorio México", "Solo
  // México máx 150") ahora es ayuda bajo el campo, y solo aparece si el vehículo es de México.
  var _mx = String((vehicle.config && vehicle.config['REGION']) || '').toUpperCase() === 'MEXICO';
  _cascadeHint('test_hood', 'hint-mx', _mx ? '🇲🇽 En pruebas de México el capó va abierto.' : '');
  _cascadeHint('test_fan_flow', 'hint-mx', _mx ? '🇲🇽 En México el flujo máximo es 150 m³/min.' : '');

  opNextStepRender();
  opSectionsRender(vehicle, true);

  // [v23.4] Sugerencias de los campos numéricos para ESTE vehículo (su configuración)
  if (typeof uiNumRefresh === 'function') uiNumRefresh(document.getElementById('op-content'));

  // v16.0: re-inyectar tooltips de ayuda (acordeones/campos recién poblados)
  if (typeof cascadeInjectTooltips === 'function') cascadeInjectTooltips();
}


function updateTestVerificationVisibility() {
  const status = document.getElementById('op_status')?.value;
  const card = document.getElementById('test-verify-card');
  if (!card) return;

  card.style.display = (status === 'testing') ? 'block' : 'none';
}

function initStatusPrevValue() {
  const st = document.getElementById('op_status');
  // [v23.4] Siempre, no solo la primera vez: si no, un cambio rechazado devolvía el
  // select al estado del vehículo ANTERIOR.
  if (st) st.dataset.prev = st.value || 'in-progress';
}

// [v23.4] El select guarda 'yes'/'no'; cinco sitios comparaban contra 'Si' y nunca
// empataban (stepper, auto-avance, checklist). 'Si'/'Sí' se aceptan por datos viejos.
function _precondIsOk(v) { return v === 'yes' || v === 'Si' || v === 'Sí'; }

// ══════════════════════════════════════════════════════════════════════
// [2.1.0] Candados de rol de CASCADE. Van al INICIO de cada acción (capa de datos):
// ocultar un botón es UX, esto es el candado. Sin módulo de sesión cargado (arnés de
// pruebas) no bloquean.
// ══════════════════════════════════════════════════════════════════════
function _cascadeGate(perm, label) {
  return (typeof authRequire !== 'function') || authRequire(perm, label);
}
function _cascadeCan(perm) {
  return (typeof authCan !== 'function') || authCan(perm);
}

/** Aviso en Liberación/Aprobación cuando el rol de la sesión no puede firmar ahí. Se puede
 *  VER el vehículo, pero la firma la hace el rol autorizado (el candado real está en
 *  submitToApproval/approveAndArchive). */
function _cascadeRoleNote(elId, perm, verbo) {
  var el = document.getElementById(elId);
  if (!el) return;
  if (_cascadeCan(perm)) { el.style.display = 'none'; el.innerHTML = ''; return; }
  var quien = (typeof authRolesWith === 'function') ? authRolesWith(perm).join(' o ') : '';
  el.innerHTML = '🔒 Puedes consultar este vehículo, pero ' + verbo + ' lo hace ' + escapeHtml(quien || 'un rol autorizado') + '.';
  el.style.display = 'block';
}

function handleStatusChange(selectEl) {
  if (!selectEl) return;
  if (!_cascadeGate('test.operate', 'cambiar el estado de la prueba')) { selectEl.value = selectEl.dataset.prev || selectEl.value; return; }

  const vehicle = db.vehicles.find(v => v.id == activeVehicleId);
  const isEm = vehicle ? isEmissionsPurpose(vehicle.purpose) : true;

  const prev = selectEl.dataset.prev || selectEl.value || 'in-progress';
  const next = selectEl.value;

  // ✅ Si va a Ready-Release:
  if (next === 'ready-release') {
    if (isEm) {
      // Solo Emisiones: validación completa COP15-F05
      const missing = validateReadyForRelease();
      if (missing.length > 0) {
        selectEl.value = prev;
        updateTestVerificationVisibility();
        showMissingPopup(missing);
        return;
      }
    } else {
      // ✅ Modo simple: validación ligera (opcional)
      const missingSimple = validateReadyForReleaseSimple();
      if (missingSimple.length > 0) {
        selectEl.value = prev;
        showMissingPopup(missingSimple);
        return;
      }
    }
  }

  // ✅ aceptar cambio
  selectEl.dataset.prev = next;
  updateTestVerificationVisibility();
  if (typeof smartFormApplyByStatus === 'function') smartFormApplyByStatus(next);
  if (typeof smartFormUpdateBadges === 'function') smartFormUpdateBadges();
  // [V7-A1] Emit status change event
  if (typeof emitEvent === 'function') emitEvent('vehicle:statusChanged', { vehicleId: activeVehicleId, from: prev, to: next });
  // [V7-D2] Update floating next step banner
  if (typeof v7UpdateNextStepBanner === 'function') v7UpdateNextStepBanner();
  opNextStepRender();
}


// ======================================================================
// [M06] CONVERSIÓN DE UNIDADES SI / EN]
// ======================================================================


// [v23.4] Un campo vacío es null y SIGUE siendo null al convertir: `null * k` da 0
// en JS, y un 0 cuenta como "lleno" para validatePdfCompleteness (el F05 decía Completa
// con ETW en blanco).
function _siMul(v, k) { return (v === null || v === undefined || v === '' || !isFinite(v)) ? null : v * k; }

function toSI(values, system) {
  if (system === 'SI') return values;

  // EN -> SI
  const kF = UNIT_CONVERSION.lbf_to_N;
  const kV = UNIT_CONVERSION.mph_to_kmh;

  return {
    etw: _siMul(values.etw, UNIT_CONVERSION.lb_to_kg),
    tA: _siMul(values.tA, kF),
    dA: _siMul(values.dA, kF),
    tB: _siMul(values.tB, (kF / kV)),
    dB: _siMul(values.dB, (kF / kV)),
    tC: _siMul(values.tC, (kF / (kV * kV))),
    dC: _siMul(values.dC, (kF / (kV * kV)))
  };
}

function fromSI(values, system) {
  if (system === 'SI') return values;

  // SI -> EN
  const kF = UNIT_CONVERSION.N_to_lbf;
  const kV = UNIT_CONVERSION.kmh_to_mph;

  return {
    etw: _siMul(values.etw, UNIT_CONVERSION.kg_to_lb),
    tA: _siMul(values.tA, kF),
    dA: _siMul(values.dA, kF),
    tB: _siMul(values.tB, (kF / kV)),
    dB: _siMul(values.dB, (kF / kV)),
    tC: _siMul(values.tC, (kF / (kV * kV))),
    dC: _siMul(values.dC, (kF / (kV * kV)))
  };
}


// [v23.4] Lee un campo del dinamómetro: vacío → null (nunca 0).
function _dynoParse(id) {
  var el = document.getElementById(id);
  var r = String(el ? el.value : '').trim().replace(',', '.');
  var n = parseFloat(r);
  return (r === '' || !isFinite(n)) ? null : n;
}
// [v23.4] null/undefined → vacío, pero un 0 real (f1 = 0 existe) se MUESTRA como 0.
function _dynoShow(v, dec) { return (v === null || v === undefined || v === '' || !isFinite(v)) ? '' : round(v, dec); }

function toggleUnits() {
  // A) sistema viejo (antes de cambiar)
  const oldSystem = currentUnitSystem;

  // B) sistema nuevo según el switch
  const isEN = document.getElementById('unitSwitch').checked;
  const newSystem = isEN ? 'EN' : 'SI';

  // C) leer lo que está actualmente en pantalla (en el sistema viejo)
  const currentDisplay = {
    etw: _dynoParse('etw'),
    tA:  _dynoParse('tA'),
    dA:  _dynoParse('dA'),
    tB:  _dynoParse('tB'),
    dB:  _dynoParse('dB'),
    tC:  _dynoParse('tC'),
    dC:  _dynoParse('dC')
  };

  // D) convertir: old -> SI -> new
  const asSI  = toSI(currentDisplay, oldSystem);
  const asNew = fromSI(asSI, newSystem);

  // E) ahora sí, actualizar variable global
  currentUnitSystem = newSystem;

  // F) Activar visual del toggle
  document.getElementById('unitSI').classList.toggle('active', !isEN);
  document.getElementById('unitEN').classList.toggle('active', isEN);

  // G) Cambiar texto de unidades (etiquetas)
  document.querySelectorAll('.unit-text').forEach(el => {
    const type = el.dataset.unit;

    if (currentUnitSystem === 'SI') {
      if (type === 'etw') el.innerHTML = 'kg';
      if (type === 'force') el.innerHTML = 'N';
      if (type === 'force-speed') el.innerHTML = 'N/(km/h)';
      if (type === 'force-speed2') el.innerHTML = 'N/(km/h)<sup>2</sup>';
    } else {
      if (type === 'etw') el.innerHTML = 'lb';
      if (type === 'force') el.innerHTML = 'lbf';
      if (type === 'force-speed') el.innerHTML = 'lbf/(mph)';
      if (type === 'force-speed2') el.innerHTML = 'lbf/(mph)<sup>2</sup>';
    }
  });

  // H) (la parte que te faltaba) actualizar NÚMEROS en pantalla
  document.getElementById('etw').value  = _dynoShow(asNew.etw, 2);
  document.getElementById('tA').value  = _dynoShow(asNew.tA, 4);
  document.getElementById('dA').value  = _dynoShow(asNew.dA, 4);
  document.getElementById('tB').value  = _dynoShow(asNew.tB, 6);
  document.getElementById('dB').value  = _dynoShow(asNew.dB, 6);
  document.getElementById('tC').value  = _dynoShow(asNew.tC, 8);
  document.getElementById('dC').value  = _dynoShow(asNew.dC, 8);
  if (typeof uiNumRefresh === 'function') uiNumRefresh(document.getElementById('op-content'));
}


// ======================================================================
// [M07] VENTILADOR]
// ======================================================================



function updateFanFieldsByMode() {
  const modeEl  = document.getElementById('test_fan_mode');
  const speedEl = document.getElementById('test_fan_speed');
  const flowEl  = document.getElementById('test_fan_flow');
  if (!modeEl || !speedEl || !flowEl) return;

  const mode = modeEl.value;

  // Reset base
  speedEl.disabled = false;
  speedEl.readOnly = false;

  flowEl.disabled = true;
  flowEl.readOnly = true;

  // --- Caso 1: Speed Follow ---
  if (mode === 'speed_follow') {
    speedEl.value = 'Speed Follow';
    flowEl.value  = 'Speed Follow';

    speedEl.disabled = true;   // no editable
    flowEl.disabled  = true;   // no editable
    return;
  }

  // --- Caso 2: Velocidad (km/h) ---
  if (mode === 'speed') {
    // Si venía de Speed Follow, limpia para que el usuario capture número
    if (speedEl.value === 'Speed Follow') speedEl.value = '';
    if (flowEl.value === 'Speed Follow') flowEl.value = '';

    speedEl.disabled = false;      // editable
    speedEl.readOnly = false;

    flowEl.disabled = false;       // habilitado
    flowEl.readOnly = true;        // pero NO editable (se calcula)
    calculateFanFlowFromSpeed();   // calcula al cambiar a modo speed
    return;
  }

  // --- Caso 3: Sin selección ---
  // Limpia y bloquea ambos
  speedEl.value = '';
  flowEl.value  = '';
  flowEl.disabled = true;
  flowEl.readOnly = true;
}


function calculateFanFlowFromSpeed() {
  const modeEl  = document.getElementById('test_fan_mode');
  const speedEl = document.getElementById('test_fan_speed');
  const flowEl  = document.getElementById('test_fan_flow');
  if (!modeEl || !speedEl || !flowEl) return;

  // Solo calculamos si el modo es "speed"
  if (modeEl.value !== 'speed') return;

  // Convertir texto a número
  const speedKmh = parseFloat(String(speedEl.value).replace(',', '.'));
  if (!isFinite(speedKmh) || speedKmh < 0) {
    flowEl.value = '';
    return;
  }

  // Conversión (México) usando área 0.4*0.8 y km/h -> m/min
  // Basado en el formato COP15-F05 (nota de cálculo México) [1](https://kiamotorsna.sharepoint.com/sites/KMX-Quality-QA/Shared%20Documents/2.%20Information/QMS/3.%20External%20Audits/2025%20-%20Re-certification%20Audit%20BV/Documents%20BV/Corrective%20Actions/3.%20Evidencias%20NC_4.4.2/6.%20COP15-F05%20Vehicle%20Inspection%20Sheet.pdf?web=1)
  const area = 0.4 * 0.8; // m²
  let flowM3Min = (speedKmh * 1000 / 60) * area;

  // Límite México 150 m³/min max [1](https://kiamotorsna.sharepoint.com/sites/KMX-Quality-QA/Shared%20Documents/2.%20Information/QMS/3.%20External%20Audits/2025%20-%20Re-certification%20Audit%20BV/Documents%20BV/Corrective%20Actions/3.%20Evidencias%20NC_4.4.2/6.%20COP15-F05%20Vehicle%20Inspection%20Sheet.pdf?web=1)
  if (flowM3Min > 150) flowM3Min = 150;

  flowEl.value = flowM3Min.toFixed(1);
}


// ======================================================================
// [M08] VALIDACIÓN CAMPOS OBLIGATORIOS]
// ======================================================================


function clearMissingMarks() {
  document.querySelectorAll('.field-missing').forEach(el => el.classList.remove('field-missing'));
  // [2.12.0] Y su mensaje en el campo.
  if (typeof uiFieldErrorsClear === 'function') uiFieldErrorsClear(document.getElementById('op-content') || document);
}

function isEmptyValue(el) {
  if (!el) return true;
  const v = (el.value ?? '').toString().trim();
  return v === '' || v === 'Seleccionar…' || v === 'Seleccionar...' || v === '-- Seleccionar --';
}


function addMissing(missing, id, label) {
  missing.push({ id, label });
  const el = document.getElementById(id);
  if (el) el.classList.add('field-missing');
  // [2.12.0] El faltante se dice EN el campo (aria-invalid + mensaje), no solo en la lista.
  if (el && typeof uiFieldError === 'function') uiFieldError(el, 'Falta este dato.');
}

// Margen mínimo para dar por segura una liberación: la firma del aprobador es un
// PNG en base64 (~20-60 KB), más entradas de timeline, resultados de gases y el
// eco en plan e inventario. Por debajo de esto se para ANTES de mutar nada.
var RELEASE_MIN_FREE_BYTES = 250 * 1024;

/**
 * Preflight de almacenamiento para operaciones que escriben en varios módulos.
 * @param {string} actionLabel  qué se iba a hacer, para el mensaje
 * @param {number} [needBytes]  espacio requerido; por defecto RELEASE_MIN_FREE_BYTES
 * @returns {boolean} false si no hay espacio (ya avisó al usuario).
 */
function _releasePreflightStorage(actionLabel, needBytes) {
    // [3.20.0] La base del equipo vive en IndexedDB: si no está guardando, no se empieza
    // nada que escriba en varios módulos (el plan y el inventario sí guardarían).
    if (typeof dbStoreHealthy === 'function' && !dbStoreHealthy()) {
        showToast('No se puede ' + (actionLabel || 'guardar') + ': la base del equipo no está guardando. Espera a que diga que ya guardó y vuelve a intentar.', 'error', 9000);
        return false;
    }
    if (typeof storageFreeBytes !== 'function') return true;   // build viejo: no bloquear
    var need = needBytes || RELEASE_MIN_FREE_BYTES;
    var free = storageFreeBytes();
    if (free >= need) return true;
    showConfirm(
        'No hay espacio suficiente en este dispositivo para ' + (actionLabel || 'guardar') + '.<br><br>'
        + 'Quedan <b>' + Math.round(free / 1024) + ' KB</b> libres y se necesitan al menos '
        + Math.round(need / 1024) + ' KB.<br><br>'
        + 'No se cambió nada. Abre <b>Datos → Sistema</b> y usa "🧹 Liberar espacio".',
        function() {
            if (typeof switchPlatform === 'function') switchPlatform('panel');
            if (typeof pnSwitchTab === 'function') setTimeout(function() { pnSwitchTab('pn-system'); }, 60);
        },
        { title: '⚠️ Almacenamiento lleno', type: 'danger', confirmText: 'Ir a liberar espacio' }
    );
    if (typeof auditLog === 'function') {
        auditLog('cop15', 'release_blocked_storage', { type: 'sistema', id: 'localStorage', label: 'Almacenamiento' },
            'Operación bloqueada por falta de espacio: ' + (actionLabel || '') + ' (' + Math.round(free / 1024) + ' KB libres)');
    }
    return false;
}

function validateReadyForRelease() {
  clearMissingMarks();
  const missing = [];

  // ===== Recepción =====
  if (isEmptyValue(document.getElementById('op_recep'))) addMissing(missing, 'op_recep', 'Operador de Recepción');
  if (isEmptyValue(document.getElementById('op_odo'))) addMissing(missing, 'op_odo', 'Odómetro (km)');
  if (isEmptyValue(document.getElementById('op_datetime'))) addMissing(missing, 'op_datetime', 'Fecha/Hora Recepción');
  if (isEmptyValue(document.getElementById('fuel_typein'))) addMissing(missing, 'fuel_typein', 'Tipo de combustible (Recepción)');
  if (isEmptyValue(document.getElementById('fuel_levelin'))) addMissing(missing, 'fuel_levelin', 'Nivel de combustible (fracción)');
  if (isEmptyValue(document.getElementById('tank_capacity'))) addMissing(missing, 'tank_capacity', 'Capacidad del tanque (L)');
  if (isEmptyValue(document.getElementById('tire_pressure_in'))) addMissing(missing, 'tire_pressure_in', 'Presión de llantas inicial (psi)');
  if (isEmptyValue(document.getElementById('battery_soc'))) addMissing(missing, 'battery_soc', 'Estado de batería (SOC %)');

  // ===== Preacondicionamiento =====
  if (isEmptyValue(document.getElementById('tire_pressure'))) addMissing(missing, 'tire_pressure', 'Presión de llantas (Preacond.)');
if (isEmptyValue(document.getElementById('precond_datetime')))
  addMissing(missing, 'precond_datetime', 'Fecha/Hora de Preacondicionamiento');
  if (isEmptyValue(document.getElementById('fuel_levelpre'))) addMissing(missing, 'fuel_levelpre', 'Nivel de combustible (L) Preacond.');
  if (isEmptyValue(document.getElementById('fuel_typepre'))) addMissing(missing, 'fuel_typepre', 'Tipo de combustible (Preacond.)');
  if (isEmptyValue(document.getElementById('precond_cycle'))) addMissing(missing, 'precond_cycle', 'Ciclo de preacondicionamiento');
  if (isEmptyValue(document.getElementById('soak_time'))) addMissing(missing, 'soak_time', 'Tiempo de reposo (h)');
if (isEmptyValue(document.getElementById('precond_responsible')))
  addMissing(missing, 'precond_responsible', 'Persona a cargo (Preacondicionamiento)');
  if (isEmptyValue(document.getElementById('odo_pretest'))) addMissing(missing, 'odo_pretest', 'Odómetro para prueba (km)');
  if (isEmptyValue(document.getElementById('precond_ok'))) addMissing(missing, 'precond_ok', 'Cumple preacondicionamiento');
  // DTC (siempre seleccionados por default pero lo validamos por robustez)
  if (isEmptyValue(document.getElementById('dtc_pending_before'))) addMissing(missing, 'dtc_pending_before', 'DTC Pendiente (antes)');
  if (isEmptyValue(document.getElementById('dtc_confirmed_before'))) addMissing(missing, 'dtc_confirmed_before', 'DTC Confirmado (antes)');
  if (isEmptyValue(document.getElementById('dtc_permanent_before'))) addMissing(missing, 'dtc_permanent_before', 'DTC Permanente (antes)');

  // ===== Verificación en Prueba (según COP15-F05) =====
  // El formato COP15-F05 lista estos items en “Verificación en Prueba” incluyendo ventilador y flujo máx 150. [1](https://kiamotorsna.sharepoint.com/sites/KMX-Quality-QA/Shared%20Documents/2.%20Information/QMS/3.%20External%20Audits/2025%20-%20Re-certification%20Audit%20BV/Documents%20BV/Corrective%20Actions/3.%20Evidencias%20NC_4.4.2/6.%20COP15-F05%20Vehicle%20Inspection%20Sheet.pdf)
  if (isEmptyValue(document.getElementById('test_tunnel'))) addMissing(missing, 'test_tunnel', 'Túnel (RMT1/RMT2)');
  if (isEmptyValue(document.getElementById('test_dyno_on'))) addMissing(missing, 'test_dyno_on', 'Dinamómetro (Encendido/Apagado)');
  if (isEmptyValue(document.getElementById('test_fan_mode'))) addMissing(missing, 'test_fan_mode', 'Ventilador (modo)');

// ===== Datos de prueba requeridos por COP15-F05 =====
if (isEmptyValue(document.getElementById('test_responsible')))
  addMissing(missing, 'test_responsible', 'Persona a cargo de la prueba');

if (isEmptyValue(document.getElementById('test_datetime')))
  addMissing(missing, 'test_datetime', 'Fecha/Hora de la prueba');  

// Ventilador: reglas
  const fanModeEl = document.getElementById('test_fan_mode');
  const fanMode = fanModeEl ? fanModeEl.value : '';

  if (fanMode === 'speed') {
    // En modo velocidad, debe existir velocidad numérica y flujo calculado (máx 150). [1](https://kiamotorsna.sharepoint.com/sites/KMX-Quality-QA/Shared%20Documents/2.%20Information/QMS/3.%20External%20Audits/2025%20-%20Re-certification%20Audit%20BV/Documents%20BV/Corrective%20Actions/3.%20Evidencias%20NC_4.4.2/6.%20COP15-F05%20Vehicle%20Inspection%20Sheet.pdf)
    const sp = document.getElementById('test_fan_speed');
    const fl = document.getElementById('test_fan_flow');

    const spNum = parseFloat(String(sp?.value || '').replace(',', '.'));
    if (!isFinite(spNum) || spNum <= 0) addMissing(missing, 'test_fan_speed', 'Velocidad del ventilador (km/h)');

    const flNum = parseFloat(String(fl?.value || '').replace(',', '.'));
    if (!isFinite(flNum) || flNum <= 0) addMissing(missing, 'test_fan_flow', 'Flujo del ventilador (m³/min)');
    if (isFinite(flNum) && flNum > 150) addMissing(missing, 'test_fan_flow', 'Flujo del ventilador (máx 150 m³/min, México)');
  }

  if (fanMode === 'speed_follow') {
    // En speed follow, tus campos dicen “Speed Follow” y están bloqueados (eso ya cuenta como válido)
  }

  if (isEmptyValue(document.getElementById('test_inertia_ok'))) addMissing(missing, 'test_inertia_ok', 'Parámetros de Inercia');
  if (isEmptyValue(document.getElementById('test_chains'))) addMissing(missing, 'test_chains', 'Cadenas de amarre 1 y 2');
  if (isEmptyValue(document.getElementById('test_slings'))) addMissing(missing, 'test_slings', 'Eslinga 1 y 2');
  if (isEmptyValue(document.getElementById('test_hood'))) addMissing(missing, 'test_hood', 'Capó del vehículo');
  if (isEmptyValue(document.getElementById('test_rear_rollers'))) addMissing(missing, 'test_rear_rollers', 'Rodillos traseros');
  if (isEmptyValue(document.getElementById('test_screen'))) addMissing(missing, 'test_screen', 'Pantalla');
  if (isEmptyValue(document.getElementById('test_mex_waitcheck'))) addMissing(missing, 'test_mex_waitcheck', 'Verificación FTP75–HWY (México)');

  return missing;
}


function validateReadyForReleaseSimple() {
  clearMissingMarks();
  const missing = [];

  // [3.9.0] Training: fecha + Errores, Violations, IWR y si se midieron gases (FE y CO₂ si sí).
  var _v = db.vehicles.find(function(x) { return x.id == activeVehicleId; });
  if (_v && isTrainingPurpose(_v.purpose)) {
    var _td = { simple: { training: trainingFromForm(), datetime: document.getElementById('simple_datetime').value } };
    TRAINING_REQUIRED_FIELDS.forEach(function(f) {
      if (f.when && !f.when(_td)) return;
      if (_histBlank(_histGetPath({ testData: _td }, f.path))) addMissing(missing, f.refId, f.label);
    });
    return missing;
  }

  // mínimos para modo simple:
  if (isEmptyValue(document.getElementById('simple_operator')))
    addMissing(missing, 'simple_operator', 'Operador (Formato Simple)');

  if (isEmptyValue(document.getElementById('simple_datetime')))
    addMissing(missing, 'simple_datetime', 'Fecha/Hora (Formato Simple)');

  return missing;
}

/**
 * [v23.4] Lleva a un campo aunque esté en una sección plegada: abre sus <details>,
 * hace scroll y lo enfoca (en un campo con botones, el foco va al botón elegido).
 */
function cascadeGoToField(id) {
  var el = document.getElementById(id);
  if (!el) return;
  var d = el.closest('details');
  while (d) { d.classList.remove('smart-locked'); d.open = true; d = d.parentElement && d.parentElement.closest('details'); }
  var target = (el._chips && el._chips.offsetParent) ? el._chips : (el._num ? el._num.wrap : el);
  // [2.12.0] Si el <select> se muestra como fichas, está oculto y no toma el foco: se
  // enfoca la ficha elegida (o la primera). Antes el foco se quedaba en el botón que llevó aquí.
  var focusEl = (el._chips && el._chips.offsetParent)
    ? (el._chips.querySelector('button.is-on, button[aria-pressed="true"]') || el._chips.querySelector('button') || el)
    : el;
  setTimeout(function() {
    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(function() { try { focusEl.focus({ preventScroll: true }); } catch (e) {} }, 350);
  }, 60);
}

/**
 * [2.12.0] LA forma de abrir un vehículo en Operación desde otra pantalla (Plan,
 * faltantes del PDF en Liberación), y opcionalmente llevar a un campo. La pestaña es
 * `data-tab="seguimiento"`: el Plan buscaba "operacion", no la encontraba, y cargaba el
 * vehículo con Operación sin mostrarse.
 */
function cascadeOpenInOperation(vehicleId, fieldId) {
  dashGo('cop15', 'seguimiento');
  setTimeout(function() {
    var sel = document.getElementById('activeVehSelect');
    if (!sel) { showToast('Abre Pruebas → Operación para ver el vehículo.', 'info'); return; }
    sel.value = String(vehicleId);
    if (sel.value !== String(vehicleId)) {
      showToast('Ese vehículo ya no está en Operación (quizá ya se archivó).', 'info');
      return;
    }
    if (typeof loadVehicle === 'function') loadVehicle();
    if (fieldId) setTimeout(function() { cascadeGoToField(fieldId); }, 150);
  }, 280);
}

function showMissingPopup(missing) {
  // [v23.4] Antes: un toast y scroll al primero — si estaba en una sección plegada no
  // pasaba nada visible. Ahora la lista completa, agrupada por sección, y cada renglón
  // lleva al campo.
  var bySec = {};
  missing.forEach(function(m) {
    var el = document.getElementById(m.id);
    var d = el && el.closest('details');
    var sec = d && d.querySelector('summary') ? d.querySelector('summary').childNodes[0].textContent.trim() : 'Otros';
    (bySec[sec] = bySec[sec] || []).push(m);
  });
  var html = '<p class="miss-intro">Para enviarlo a liberación faltan estos campos. Toca uno para ir directo:</p>';
  Object.keys(bySec).forEach(function(sec) {
    html += '<div class="miss-sec"><div class="miss-sec-title">' + escapeHtml(sec) + '</div>';
    bySec[sec].forEach(function(m) {
      html += '<button type="button" class="miss-link" onclick="cascadeMissingGo(\'' + m.id + '\')">' + escapeHtml(m.label) + ' →</button>';
    });
    html += '</div>';
  });
  showModal({ title: 'Faltan ' + missing.length + ' campo' + (missing.length === 1 ? '' : 's'), body: html,
              buttons: [{ label: 'Ir al primero', cls: 'btn-primary', onclick: function() { cascadeMissingGo(missing[0].id); } }] });
}

/** Cierra el modal de faltantes (quitándolo del DOM, no solo ocultándolo) y va al campo. */
function cascadeMissingGo(id) {
  var m = document.getElementById('globalModal');
  if (m && m.parentNode) m.parentNode.removeChild(m);
  cascadeGoToField(id);
}


// ══════════════════════════════════════════════════════════════════════
// [3.38.2] Lo que se puede LEER de un vehículo mientras hay un doble ciego en curso, y
// qué se conserva en su línea de tiempo.
// ══════════════════════════════════════════════════════════════════════

/**
 * LA definición de "el doble ciego está en curso". PURA. Mientras sea true, ninguna pantalla
 * fuera de Aprobación puede decir qué capturó el liberador (ni valores, ni "sobre el límite"):
 * quien aprueba lo leería antes de capturar los suyos.
 */
function vehicleBlindPending(v) {
  if (!v || v.status !== 'pending-approval' || !isEmissionsPurpose(v.purpose)) return false;
  return !(typeof reviewFlowFor === 'function' && reviewFlowFor(v) === 'dirigida');
}

var BLIND_NOTE = 'Reservado hasta la aprobación (doble ciego)';
var _BLIND_FAIL_RE = / con resultado sobre el límite \([^)]*\)/;

/** LA forma de leer el texto de un evento de la línea de tiempo de un vehículo. PURA. */
function vehicleTimelineText(v, t) {
  var a = String((t && t.action) || '');
  if (vehicleBlindPending(v)) return a.replace(_BLIND_FAIL_RE, '');
  var f = t && t.data && t.data.failing;
  return (f && f.length && !_BLIND_FAIL_RE.test(a)) ? a + ' con resultado sobre el límite (' + f.join(', ') + ')' : a;
}

// Eventos de la auditoría que dicen lo que capturó el liberador.
var BLIND_AUDIT_ACTIONS = ['falla_declarada', 'gas_fuera_de_rango', 'release_blocked_gases'];

/**
 * Un evento de la auditoría como se puede MOSTRAR (pantalla y CSV). PURA. El evento guardado
 * no se toca: su huella y la cadena se verifican contra el original.
 */
function auditBlindView(e, vehicles) {
  if (!e || BLIND_AUDIT_ACTIONS.indexOf(e.action) < 0 || !e.entity) return e;
  var v = (vehicles || []).find(function(x) { return x && String(x.id) === String(e.entity.id); });
  if (!vehicleBlindPending(v)) return e;
  var out = Object.assign({}, e, { details: BLIND_NOTE });
  delete out.before; delete out.after;
  return out;
}

// Eventos que solo dicen "se guardó": los únicos que la línea de tiempo puede soltar.
var TIMELINE_ROUTINE = ['Datos de prueba actualizados', 'Datos de operación (formato simple) actualizados'];
var TIMELINE_MAX = 60;
var TIMELINE_ROUTINE_GAP_MS = 15 * 60000;

function _timelineIsRoutine(t) { return !!t && TIMELINE_ROUTINE.indexOf(t.action) >= 0 && !(t.data && t.data.conflict); }

/**
 * LA forma de acortar una línea de tiempo. PURA. Solo suelta eventos de rutina, los más viejos
 * primero. El alta, los cambios de estado, los re-test, las correcciones y las devoluciones son
 * evidencia: no se sueltan aunque se pase del tope. Antes se cortaban los últimos 30 al aprobar
 * y, como cada "Guardar" agregaba uno, se perdía el alta y el motivo del re-test.
 */
function timelineTrim(list, max) {
  var t = list || [];
  var over = t.length - (max || TIMELINE_MAX);
  if (over <= 0) return t;
  return t.filter(function(e) { if (over > 0 && _timelineIsRoutine(e)) { over--; return false; } return true; });
}

/** ¿Vale la pena anotar otro "se guardó"? PURA. Uno por persona cada 15 minutos. */
function timelineRoutineDue(list, user, nowMs) {
  var last = (list || [])[(list || []).length - 1];
  return !(_timelineIsRoutine(last) && last.user === user && nowMs - Date.parse(last.timestamp) < TIMELINE_ROUTINE_GAP_MS);
}

/** Lo capturado, sin las marcas de "cuándo se guardó": sirve para saber si algo cambió. */
function _opContentKey(td) {
  var c = Object.assign({}, td || {}); delete c.lastUpdated;
  if (c.simple) { c.simple = Object.assign({}, c.simple); delete c.simple.lastUpdated; }
  return stableStringify(c);
}

// ======================================================================
// [M09] GUARDAR PROGRESO]
// ======================================================================



/**
 * [v23.4] LA definición de "valores que suelen capturarse" para un campo, sacada del
 * historial de la MISMA configuración. PURA (recibe la lista de vehículos).
 * opts: {mode:'freq'|'last', n, excludeId, skipZero}
 *   freq → los n valores más repetidos (empate: el más reciente primero)
 *   last → solo el valor del archivado más reciente
 * Devuelve [{value:Number, count, at}].
 */
function cascadeFrequentValues(vehicles, configCode, path, opts) {
  opts = opts || {};
  if (!configCode || !path) return [];
  var rows = (vehicles || []).filter(function(v) {
    return v && v.status === 'archived' && v.configCode === configCode && v.id !== opts.excludeId;
  }).map(function(v) {
    return { val: _histGetPath(v, path), at: v.archivedAt || v.lastModified || '' };
  }).filter(function(r) {
    if (r.val === null || r.val === undefined || r.val === '') return false;
    var n = parseFloat(r.val);
    return isFinite(n) && !(opts.skipZero && n === 0);
  });
  if (!rows.length) return [];
  rows.sort(function(a, b) { return String(b.at).localeCompare(String(a.at)); });
  if (opts.mode === 'last') return [{ value: parseFloat(rows[0].val), count: 1, at: rows[0].at }];
  var by = {};
  rows.forEach(function(r) {
    var k = String(parseFloat(r.val));
    if (!by[k]) by[k] = { value: parseFloat(r.val), count: 0, at: r.at };
    by[k].count++;
  });
  return Object.keys(by).map(function(k) { return by[k]; })
    .sort(function(a, b) { return (b.count - a.count) || String(b.at).localeCompare(String(a.at)); })
    .slice(0, opts.n || 3);
}

// ══════════════════════════════════════════════════════════════════════
// [3.39.0] Lo que la app ya sabe de una prueba. Nada de esto se escribe solo: se propone a la
// vista en el paso (js/opcards.js), se guarda cuando la persona guarda y se puede cambiar.
// ══════════════════════════════════════════════════════════════════════

// Campos que se repiten de un vehículo a otro y con quién se comparan si la configuración es nueva.
var CASCADE_USUAL_FIELDS = {
  tank_capacity:      { path: 'testData.preconditioning.tankCapacityL', like: 'motor' },
  fuel_typein:        { path: 'testData.preconditioning.fuelTypeIn',    like: 'norma' },
  fuel_typepre:       { path: 'testData.preconditioning.fuelTypePre',   like: 'norma' },
  precond_cycle:      { path: 'testData.preconditioning.cycle',         like: 'norma' },
  test_mex_waitcheck: { path: 'testData.testVerification.mexWaitCheck', like: 'norma' }
};
var CASCADE_USUAL_N = 3;

/**
 * LA forma de proponer un dato que se repite. PURA. Mira las últimas 3 pruebas ya liberadas de
 * la misma configuración; si no hay, las del mismo modelo y motor (`like:'motor'`) o de la misma
 * región y norma (`like:'norma'`). Solo propone si TODAS coinciden: ante una diferencia no
 * adivina, se pregunta. → {value, n, scope} | null
 */
function cascadeUsualValue(vehicles, vehicle, path, like) {
  var cfg = (vehicle && vehicle.config) || {};
  var k = function(c, a, b) { return [c[a], c[b]].map(function(x) { return String(x || '').trim().toUpperCase(); }).join('|'); };
  var cols = like === 'motor' ? ['Modelo', 'ENGINE CAPACITY'] : ['REGION', 'EMISSION REGULATION'];
  var mine = k(cfg, cols[0], cols[1]);
  var done = (vehicles || []).filter(function(v) {
    return v && v !== vehicle && v.id !== (vehicle || {}).id && ['archived', 'pending-approval', 'ready-release'].indexOf(v.status) >= 0;
  });
  var scopes = [
    { scope: 'config', ok: function(v) { return !!vehicle.configCode && v.configCode === vehicle.configCode; } },
    { scope: like === 'motor' ? 'modelo y motor' : 'región y norma', ok: function(v) { return mine.replace(/\|/g, '') !== '' && k(v.config || {}, cols[0], cols[1]) === mine; } }
  ];
  for (var i = 0; i < scopes.length; i++) {
    var rows = done.filter(scopes[i].ok).map(function(v) {
      return { val: _histGetPath(v, path), at: String(v.archivedAt || v.lastModified || v.registeredAt || '') };
    }).filter(function(r) { return !_histBlank(r.val); })
      .sort(function(a, b) { return b.at.localeCompare(a.at); }).slice(0, CASCADE_USUAL_N);
    if (!rows.length) continue;
    var first = String(rows[0].val);
    if (!rows.every(function(r) { return String(r.val) === first; })) return null;
    return { value: rows[0].val, n: rows.length, scope: scopes[i].scope };
  }
  return null;
}

/**
 * Todo lo que la app puede proponer para un vehículo. PURA. ctx = {user, now (hora local
 * 'AAAA-MM-DDTHH:MM'), precondAt, testAt, required (cascadeSoakRequired), region}
 * → {idDelCampo: {value, why, now?}}. `now:true` = la hora se toma al guardar.
 */
function opProposals(vehicle, vehicles, ctx) {
  ctx = ctx || {};
  var out = {};
  if (ctx.user) ['op_recep', 'precond_responsible', 'test_responsible', 'simple_operator'].forEach(function(id) { out[id] = { value: ctx.user, why: 'tu sesión' }; });
  if (ctx.now) ['op_datetime', 'precond_datetime', 'test_datetime', 'simple_datetime'].forEach(function(id) { out[id] = { value: ctx.now, now: true, why: 'al guardar' }; });
  Object.keys(CASCADE_USUAL_FIELDS).forEach(function(id) {
    // La verificación FTP75–HWY es de México: ahí se revisa, no se propone.
    if (id === 'test_mex_waitcheck' && String(ctx.region || '').toUpperCase() === 'MEXICO') return;
    var f = CASCADE_USUAL_FIELDS[id];
    var u = cascadeUsualValue(vehicles, vehicle, f.path, f.like);
    if (u) out[id] = { value: u.value, why: u.scope === 'config' ? (u.n === 1 ? 'como la anterior de esta configuración' : 'como las ' + u.n + ' anteriores de esta configuración')
                                                                 : 'como otras pruebas del mismo ' + u.scope };
  });
  var h = cascadeSoakHours(ctx.precondAt, ctx.testAt || ctx.now);
  if (h !== null) {
    out.soak_time = { value: h, why: 'desde el preacondicionamiento' };
    var ver = cascadePrecondVerdict(h, ctx.required);
    // Solo se propone el "Sí". Un reposo corto lo contesta una persona.
    if (ver && ver.value === 'yes') out.precond_ok = { value: 'yes', why: ver.text };
  }
  return out;
}

/** Lo conforme de cada punto de la celda. PURA. En México el capó va abierto. */
function cascadeCellConforms(region) {
  var mx = String(region || '').toUpperCase() === 'MEXICO';
  return { test_dyno_on: 'on', test_inertia_ok: 'ok', test_chains: 'tight', test_slings: 'secured', test_hood: mx ? 'open' : 'closed',
           test_rear_rollers: 'secured', test_screen: 'secured', test_mex_waitcheck: 'ok' };
}

/** "Todo conforme": marca los puntos SIN contestar. Lo que ya se marcó distinto no se toca. */
function cascadeCellAllOk() {
  var v = activeVehicleId && db.vehicles.find(function(x) { return x.id == activeVehicleId; });
  if (!v || !_cascadeGate('test.operate', 'marcar la revisión de la celda')) return 0;
  var ok = cascadeCellConforms((v.config || {})['REGION']), n = 0;
  Object.keys(ok).forEach(function(id) {
    var el = document.getElementById(id);
    if (el && !el.disabled && isEmptyValue(el)) { cascadeSetField(id, ok[id]); n++; }
  });
  return n;
}

/** Proveedor de sugerencias de uiNumEnhance para Operación (campo con data-num-path). */
function cascadeNumSuggest(input) {
  var path = input && input.getAttribute('data-num-path');
  if (!path || !activeVehicleId) return [];
  var v = db.vehicles.find(function(x) { return x.id == activeVehicleId; });
  if (!v || !v.configCode) return [];
  var big = input.getAttribute('data-num') === 'big';
  var res = cascadeFrequentValues(db.vehicles, v.configCode, path, { mode: big ? 'last' : 'freq', excludeId: v.id, skipZero: true });
  var siKey = input.getAttribute('data-num-si');
  return res.map(function(r) {
    var val = r.value;
    // Lo guardado está en SI; si el formulario se captura en EN se convierte igual que al cargar.
    if (siKey && typeof currentUnitSystem !== 'undefined' && currentUnitSystem !== 'SI') {
      var o = {}; o[siKey] = val; val = fromSI(o, currentUnitSystem)[siKey];
    }
    val = Number(Number(val).toPrecision(6));
    return big
      ? { value: val, label: 'Último de esta config: ' + val, title: 'Valor del vehículo archivado más reciente con la misma configuración' }
      : { value: val, label: String(val), title: r.count + ' vehículo(s) de esta configuración' };
  });
}
if (typeof window !== 'undefined') window.uiNumSuggestProvider = cascadeNumSuggest;

// ══════════════════════════════════════════════════════════════════════
// [v23.4] Siguiente paso (ley de Hick): UN botón que dice qué sigue, en vez de un
// select de estados + "Guardar". Pasa por handleStatusChange, así que la validación
// de siempre (validateReadyForRelease) sigue siendo la que decide.
// ══════════════════════════════════════════════════════════════════════
var OP_NEXT_STEPS = {
  'registered':    { to: 'testing',       label: '▶ Iniciar prueba',        hint: 'Guarda y pasa el vehículo a «En prueba»: se abre la verificación en el dinamómetro.' },
  'in-progress':   { to: 'testing',       label: '▶ Iniciar prueba',        hint: 'Guarda y pasa el vehículo a «En prueba»: se abre la verificación en el dinamómetro.' },
  'testing':       { to: 'ready-release', label: '📤 Enviar a liberación',  hint: 'Revisa que no falte ningún campo y lo manda a la pestaña Liberación.' },
  'ready-release': { go: 'liberacion',    label: '➡ Ir a Liberación',       hint: 'Ya está listo: captura los gases y firma en Liberación.' }
};

function opNextStepRender() {
  var host = document.getElementById('op-next-step');
  if (!host) return;
  var vehicle = activeVehicleId && db.vehicles.find(function(v) { return v.id == activeVehicleId; });
  if (!vehicle || _opIsReadOnlyStatus(vehicle.status)) { host.innerHTML = ''; return; }
  var cur = (document.getElementById('op_status') || {}).value || vehicle.status;
  var step = OP_NEXT_STEPS[cur];
  if (!step) { host.innerHTML = ''; return; }
  host.innerHTML = '<button type="button" class="btn-primary op-next-btn" onclick="opAdvance()">' + escapeHtml(step.label) + '</button>' +
                   '<div class="op-next-hint">' + escapeHtml(step.hint) + '</div>';
}

function opAdvance() {
  if (!_cascadeGate('test.operate', 'avanzar la prueba')) return;
  var vehicle = activeVehicleId && db.vehicles.find(function(v) { return v.id == activeVehicleId; });
  var sel = document.getElementById('op_status');
  if (!vehicle || !sel) return;
  var step = OP_NEXT_STEPS[sel.value || vehicle.status];
  if (!step) return;
  if (step.go === 'liberacion') {
    if (_unsavedChanges) saveProgress({ silent: true });
    var tab = document.querySelector('.tab[data-tab="liberacion"]');
    if (tab) tab.click();
    var rs = document.getElementById('releaseVehSelect');
    if (rs) { rs.value = vehicle.id; if (typeof loadRelease === 'function') loadRelease(); }
    return;
  }
  var fromStatus = vehicle.status;
  sel.value = step.to;
  handleStatusChange(sel);           // valida; si falta algo, regresa el select y muestra qué
  if (sel.value !== step.to) return; // rechazado: no se guarda nada
  saveProgress({ silent: true });
  opNextStepRender();
  var label = (CONFIG.statusLabels && CONFIG.statusLabels[step.to]) || step.to;
  // [v23.4] Un toque equivocado en el botón grande se deshace desde el mismo aviso.
  showToast('Guardado. Ahora está en «' + label + '».', 'success', null, function() {
    var v = db.vehicles.find(function(x) { return x.id == vehicle.id; });
    if (!v || v.status !== step.to) return;
    v.status = fromStatus;
    (v.timeline = v.timeline || []).push({ timestamp: new Date().toISOString(), user: (typeof authGetCurrentUserName === 'function' ? authGetCurrentUserName('') : '') || 'Sistema',
      action: 'Cambio de estado deshecho → ' + ((CONFIG.statusLabels && CONFIG.statusLabels[fromStatus]) || fromStatus), data: { status: fromStatus } });
    auditLog('cop15', 'status_undo', { type: 'vehicle', id: v.id, label: v.vin }, step.to + ' → ' + fromStatus);
    saveDB();
    if (activeVehicleId == v.id) loadVehicle();
    refreshAllLists();
  });
}

// ══════════════════════════════════════════════════════════════════════
// [v23.4] Secciones de Operación con su estado a la vista (Hick): cada encabezado dice
// si está completa y un resumen de una línea, y al abrir un vehículo se abre la
// primera que tenga faltantes. Lo "completo" sale de PDF_REQUIRED_FIELDS, la misma
// definición del PDF.
// ══════════════════════════════════════════════════════════════════════
var OP_SECTION_ACC = { 'Recepción': 'acc-recepcion', 'Preacondicionamiento': 'acc-precond', 'Dinamómetro': 'acc-dyno', 'Verificación de Prueba': 'test-verify-card' };

/**
 * Faltantes por sección. PURA si se le pasa `getVal(f)`; sin él lee lo GUARDADO en el
 * vehículo. La pantalla le pasa el valor en vivo del campo (f.refId), así el indicador
 * cambia mientras se escribe y usa la MISMA definición que el PDF.
 */
function opSectionMissing(vehicle, getVal) {
  var td = (vehicle && vehicle.testData) || {};
  var out = {};
  PDF_REQUIRED_FIELDS.forEach(function(f) {
    if (!OP_SECTION_ACC[f.section]) return;
    if (f.when && !f.when(td, vehicle)) return;
    if (!out[f.section]) out[f.section] = { total: 0, missing: 0, ids: [] };
    out[f.section].total++;
    var v = getVal ? getVal(f) : _histGetPath(vehicle, f.path);
    var blank = v === null || v === undefined || String(v).trim() === '' || (f.zeroIsBlank && Number(v) === 0);
    // [2.12.0] Además del conteo, CUÁLES faltan: el "faltan N" del encabezado lleva al primero.
    if (blank && !(f.soft && f.soft(td, vehicle))) { out[f.section].missing++; if (f.refId) out[f.section].ids.push(f.refId); }
  });
  return out;
}

function _opSectionSummary(section, vehicle) {
  var td = vehicle.testData || {}, p = td.preconditioning || {}, tv = td.testVerification || {};
  var bits = [];
  if (section === 'Recepción') {
    if (td.odometer != null && td.odometer !== '') bits.push(td.odometer + ' km');
    if (p.fuelTypeIn) bits.push(p.fuelTypeIn);
    if (p.tirePressureInPsi) bits.push(p.tirePressureInPsi + ' psi');
  } else if (section === 'Preacondicionamiento') {
    if (p.cycle) bits.push(p.cycle);
    if (p.soakTimeH) bits.push('reposo ' + p.soakTimeH + ' h');
    if (p.ok) bits.push(_precondIsOk(p.ok) ? 'cumple' : 'no cumple');
  } else if (section === 'Dinamómetro') {
    if (td.etw) bits.push('ETW ' + td.etw + ' kg');
  } else if (section === 'Verificación de Prueba') {
    if (tv.tunnel) bits.push(tv.tunnel);
    if (tv.fanMode) bits.push(tv.fanMode === 'speed_follow' ? 'Speed Follow' : 'ventilador por velocidad');
  }
  return bits.join(' · ');
}

function _opLiveVal(f) {
  var el = f.refId && document.getElementById(f.refId);
  return el ? el.value : null;
}

function opSectionsRender(vehicle, openFirst) {
  if (!vehicle || !isEmissionsPurpose(vehicle.purpose)) return;
  var st = opSectionMissing(vehicle, _opLiveVal);
  var firstIncomplete = null;
  Object.keys(OP_SECTION_ACC).forEach(function(sec) {
    var acc = document.getElementById(OP_SECTION_ACC[sec]);
    var sum = acc && acc.querySelector('summary');
    if (!sum) return;
    var old = sum.querySelector('.op-sum');
    if (old) old.remove();
    var legacy = sum.querySelector('.smart-badge'); // el contador viejo (otra lista de campos)
    if (legacy) legacy.remove();
    var info = st[sec];
    if (!info) return;
    var span = document.createElement('span');
    if (info.missing) {
      span.className = 'op-sum op-sum-missing';
      // [2.12.0] Tocable: lleva al primer campo que falta de ESTA sección (sin plegar/desplegar).
      var firstId = (info.ids || []).filter(function(id) { return document.getElementById(id); })[0];
      if (firstId) {
        var go = document.createElement('button');
        go.type = 'button';
        go.className = 'op-sum-go';
        go.textContent = 'faltan ' + info.missing;
        go.setAttribute('aria-label', 'Faltan ' + info.missing + ' datos en esta sección: ir al primero');
        go.addEventListener('click', function(ev) { ev.preventDefault(); ev.stopPropagation(); cascadeGoToField(firstId); });
        span.appendChild(go);
      } else {
        span.textContent = 'faltan ' + info.missing;
      }
      if (!firstIncomplete && acc.style.display !== 'none') firstIncomplete = acc;
    } else {
      span.className = 'op-sum op-sum-ok';
      var r = _opSectionSummary(sec, vehicle);
      span.textContent = '✓' + (r ? ' ' + r : ' completa');
    }
    sum.appendChild(span);
  });
  if (openFirst && firstIncomplete && !firstIncomplete.classList.contains('smart-locked')) {
    firstIncomplete.setAttribute('open', '');
  }
}

// ══════════════════════════════════════════════════════════════════════
// [v23.4] Elegir vehículo con tarjetas (Hick): en vez de un desplegable de líneas
// "VIN | propósito | config [estado]", las tarjetas de los vehículos de ESA etapa con
// lo que importa a la vista. El <select> sigue siendo la fuente de verdad (y sirve para
// buscar entre todos); tocar una tarjeta lo fija y dispara su onchange de siempre.
// ══════════════════════════════════════════════════════════════════════
var VEH_CARDS_MAX = 8;

function _vehAgo(iso) {
  if (!iso) return '';
  var t = new Date(iso).getTime();
  if (isNaN(t)) return '';
  var m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return 'justo ahora';
  if (m < 60) return 'hace ' + m + ' min';
  var h = Math.round(m / 60);
  if (h < 24) return 'hace ' + h + ' h';
  var d = Math.round(h / 24);
  return 'hace ' + d + (d === 1 ? ' día' : ' días');
}

function cascadeVehicleCardsRender(hostId, selectId, list) {
  var host = document.getElementById(hostId);
  if (!host) return;
  if (!list || !list.length) {
    host.innerHTML = '<div class="veh-cards-empty">No hay vehículos en esta etapa.</div>';
    return;
  }
  var sel = document.getElementById(selectId);
  var cur = sel ? sel.value : '';
  var shown = list.slice().sort(function(a, b) {
    return String(b.lastModified || b.registeredAt || '').localeCompare(String(a.lastModified || a.registeredAt || ''));
  }).slice(0, VEH_CARDS_MAX);
  var html = shown.map(function(v) {
    var st = typeof cascadeVehicleStage === 'function' ? cascadeVehicleStage(v) : null;
    var vin = String(v.vin || '');
    var on = String(v.id) === String(cur);
    return '<button type="button" class="veh-card' + (on ? ' is-on' : '') + '" aria-pressed="' + on + '" ' +
      'onclick="cascadeVehicleCardPick(\'' + selectId + '\',\'' + String(v.id).replace(/'/g, '') + '\')">' +
      '<span class="veh-card-vin">…' + escapeHtml(vin.slice(-6)) + '</span>' +
      '<span class="veh-card-full">' + escapeHtml(vin) + '</span>' +
      '<span class="veh-card-cfg">' + escapeHtml(truncateMiddle(v.configCode || '', 40)) + '</span>' +
      '<span class="veh-card-meta">' + (st ? 'Etapa ' + st.index + '/' + st.total + ' · ' + escapeHtml(st.label) : '') +
        (v.lastModified ? ' · ' + _vehAgo(v.lastModified) : '') + '</span>' +
      '</button>';
  }).join('');
  if (list.length > VEH_CARDS_MAX) html += '<div class="veh-cards-more">+' + (list.length - VEH_CARDS_MAX) + ' más: búscalos en la lista de abajo.</div>';
  host.innerHTML = html;
}

/** Si la etapa tiene UN solo vehículo y no hay nada abierto, lo abre (un toque menos). */
function cascadeAutoOpenSingle(selectId, filterFn) {
  var sel = document.getElementById(selectId);
  if (!sel || sel.value) return;
  var list = db.vehicles.filter(filterFn);
  if (list.length === 1) cascadeVehicleCardPick(selectId, String(list[0].id));
}

function cascadeVehicleCardPick(selectId, id) {
  var sel = document.getElementById(selectId);
  if (!sel) return;
  sel.value = id;
  sel.dispatchEvent(new Event('change', { bubbles: true }));
  var host = sel.closest('.tab-panel');
  if (host) host.querySelectorAll('.veh-card').forEach(function(c) {
    var on = (c.getAttribute('onclick') || '').indexOf("'" + id + "'") >= 0 && (c.getAttribute('onclick') || '').indexOf(selectId) >= 0;
    c.classList.toggle('is-on', on); c.setAttribute('aria-pressed', on);
  });
}

// Estados en los que Operación solo muestra: el vehículo ya lo tiene el aprobador o
// está archivado. Para corregir hay que devolverlo (returnToReleaser) o usar
// Historial → 📝 Completar.
function _opIsReadOnlyStatus(status) { return status === 'pending-approval' || status === 'archived' || status === VEHICLE_STATUS_HISTORIC; }
function _opReadOnlyMessage(vehicle) {
  if (vehicleIsHistoric(vehicle)) return 'Es una prueba histórica importada de VETS: no se captura en Operación. Consulta sus resultados en Historial.';
  return vehicle.status === 'archived'
    ? 'Este vehículo ya está archivado. Para agregar datos usa Historial → 📝 Completar.'
    : 'Este vehículo está en aprobación, así que no se puede editar aquí. Si hay que corregir algo, el aprobador lo devuelve al liberador.';
}
/** Deshabilita (o rehabilita) todos los controles de captura de Operación. */
function _opSetReadOnly(on) {
  ['op-emissions-block', 'op-simple-block'].forEach(function(id) {
    var root = document.getElementById(id);
    if (!root) return;
    root.querySelectorAll('input, select, textarea, button').forEach(function(el) {
      if (on) { if (!el.disabled) { el.disabled = true; el.setAttribute('data-ro', '1'); } }
      else if (el.getAttribute('data-ro')) { el.disabled = false; el.removeAttribute('data-ro'); }
    });
  });
  var save = document.getElementById('btn-save');
  if (save) save.disabled = !!on;
  var st = document.getElementById('op_status');
  if (st) st.disabled = !!on;
}

function saveProgress(opts) {
  var silent = opts && opts.silent;
  // [2.1.0] El autoguardado (silent) no insiste con avisos: solo se detiene.
  if (silent ? !_cascadeCan('test.operate') : !_cascadeGate('test.operate', 'guardar la operación')) return;
  if (!activeVehicleId) {
    if (!silent) showToast('Primero elige un vehículo en la parte de arriba.', 'warning');
    return;
  }

  // Save button feedback (skip in silent/auto-save mode)
  var saveBtn = document.getElementById('btn-save');
  if (saveBtn && !silent) { setBtnLoading(saveBtn, true, 'Guardando...'); }

  const vehicle = db.vehicles.find(v => v.id == activeVehicleId);
  if (!vehicle) {
    if (saveBtn && !silent) setBtnLoading(saveBtn, false);
    if (!silent) showToast('No hay un vehículo válido seleccionado — no se guardó nada.', 'error');
    return;
  }
  // [v23.4] Operación NO escribe sobre un vehículo que ya salió de sus manos. Antes un
  // vehículo en aprobación se podía abrir aquí, y al guardar (o con el autoguardado de
  // cualquier toque) regresaba a "En progreso" SIN gases, firma ni checklist.
  if (_opIsReadOnlyStatus(vehicle.status)) {
    if (saveBtn && !silent) setBtnLoading(saveBtn, false);
    if (saveBtn) saveBtn.disabled = true; // setBtnLoading lo rehabilita
    if (!silent) showToast(_opReadOnlyMessage(vehicle), 'warning');
    clearUnsaved();
    return;
  }
  // [3.38.2] Un guardado que no cambia nada no deja rastro: ni evento, ni fecha, ni subida.
  const _antesKey = _opContentKey(vehicle.testData);
  const _antesMod = vehicle.lastModified, _antesUpd = (vehicle.testData || {}).lastUpdated;
  vehicle.lastModified = new Date().toISOString();

  const isEm = isEmissionsPurpose(vehicle.purpose);

  // ==================== MODO SIMPLE ====================
  if (!isEm) {
    vehicle.testData = vehicle.testData || {};
    var _prevMaster = vehicle.testData.simple && vehicle.testData.simple.master;   // [3.25.0]
    vehicle.testData.simple = {
      operator: document.getElementById('simple_operator')?.value || '',
      datetime: document.getElementById('simple_datetime')?.value || '',
      notes: document.getElementById('simple_notes')?.value || '',
      lastUpdated: new Date().toISOString()
    };
    // [3.9.0] Resultado del Training (solo en ese propósito).
    if (isTrainingPurpose(vehicle.purpose)) vehicle.testData.simple.training = trainingFromForm();
    // [3.25.0] Gases de un vehículo Master (solo si su bloque está a la vista; si no, se conservan).
    var _mg = masterGasFromForm(vehicle, _prevMaster);
    if (_mg) vehicle.testData.simple.master = _mg;

      // Un valor vacío (estado que el select no representa) conserva el estado actual.
    const newStatus = _opStatusFromForm(vehicle);
    if (newStatus !== vehicle.status) {
      vehicle.status = newStatus;
      vehicle.timeline = vehicle.timeline || [];
      vehicle.timeline.push({
        timestamp: new Date().toISOString(),
        user: vehicle.testData.simple.operator || 'Sistema',
        action: `Estado cambiado a: ${CONFIG.statusLabels[newStatus]}`,
        data: { status: newStatus }
      });
    }

    vehicle.timeline = vehicle.timeline || [];
    if (_opContentKey(vehicle.testData) !== _antesKey &&
        timelineRoutineDue(vehicle.timeline, vehicle.testData.simple.operator || 'Sistema', Date.now())) vehicle.timeline.push({
      timestamp: new Date().toISOString(),
      user: vehicle.testData.simple.operator || 'Sistema',
      action: 'Datos de operación (formato simple) actualizados',
      data: { operator: vehicle.testData.simple.operator || '', result: vehicle.testData.simple.resultado || '', status: vehicle.status }
    });

    saveDB();
    _opSetLoadedBase(vehicle);
    if (!silent) auditLog('cop15', 'operation_saved', {type:'vehicle', id:vehicle.id, label:vehicle.vin}, 'Simple — status: ' + (CONFIG.statusLabels[vehicle.status] || vehicle.status));
    if ((newStatus === 'testing' || newStatus === 'in-progress') && typeof fbPostTestStarted === 'function') fbPostTestStarted(vehicle.vin);
    clearUnsaved();
    if (saveBtn && !silent) { setBtnLoading(saveBtn, false); }
    if (!silent) showToast('Progreso guardado (formato simple)', 'success');
    refreshAllLists();
    updateProgressBar();
    return;
  }

const precondDatetime = document.getElementById('precond_datetime')?.value || '';

  // ==================== EMISIONES ====================
  const odometer = parseFloat(document.getElementById('op_odo')?.value || '');
  if (isFinite(odometer) && odometer < 0) {
    showToast('El odómetro no puede ser negativo', 'error');
    return;
  }

  const mode = document.getElementById('test_fan_mode')?.value || '';
  const testVerification = (document.getElementById('op_status')?.value === 'testing')
    ? {
        tunnel: document.getElementById('test_tunnel')?.value || '',
        dyno: document.getElementById('test_dyno_on')?.value || '',
        fanMode: mode,
        fanSpeedKmh: (mode === 'speed')
          ? (parseFloat(String(document.getElementById('test_fan_speed')?.value || '').replace(',', '.')) || null)
          : null,
        fanFlowM3Min: (mode === 'speed')
          ? (parseFloat(String(document.getElementById('test_fan_flow')?.value || '').replace(',', '.')) || null)
          : null,
        inertiaOk: document.getElementById('test_inertia_ok')?.value || '',
        chains: document.getElementById('test_chains')?.value || '',
        slings: document.getElementById('test_slings')?.value || '',
        hood: document.getElementById('test_hood')?.value || '',
        rearRollers: document.getElementById('test_rear_rollers')?.value || '',
        screen: document.getElementById('test_screen')?.value || '',
        mexWaitCheck: document.getElementById('test_mex_waitcheck')?.value || '',
        batterySocPct: (String(document.getElementById('test_battery_soc')?.value ?? '').trim() !== '')
          ? parseInt(document.getElementById('test_battery_soc').value, 10) : null,
        notes: document.getElementById('test_verify_notes')?.value || ''
      }
    : (vehicle.testData?.testVerification || null); // ← PRESERVE existing data when not in testing mode

const precondResponsible = document.getElementById('precond_responsible')?.value || '';

  const preconditioning = {
  datetime: precondDatetime,
  responsible: precondResponsible, // ✅ NUEVO
    tirePressurePsi: (document.getElementById('tire_pressure')?.value !== '') ? parseInt(document.getElementById('tire_pressure')?.value) : null,
    fuelTypeIn: document.getElementById('fuel_typein')?.value || '',
    fuelLevelFractionIn: (document.getElementById('fuel_levelin')?.value !== '') ? parseFloat(document.getElementById('fuel_levelin')?.value) : null,
    fuelTypePre: document.getElementById('fuel_typepre')?.value || '',
    fuelLevelLitersPre: (document.getElementById('fuel_levelpre')?.value !== '') ? parseInt(document.getElementById('fuel_levelpre')?.value) : null,
    tankCapacityL: (document.getElementById('tank_capacity')?.value !== '') ? parseInt(document.getElementById('tank_capacity')?.value) : null,
    tirePressureInPsi: (document.getElementById('tire_pressure_in')?.value !== '') ? parseInt(document.getElementById('tire_pressure_in')?.value) : null,
    batterySocPct: (document.getElementById('battery_soc')?.value !== '') ? parseInt(document.getElementById('battery_soc')?.value) : null,
    cycle: document.getElementById('precond_cycle')?.value || '',
    soakTimeH: (document.getElementById('soak_time')?.value !== '') ? parseFloat(document.getElementById('soak_time')?.value) : null,
    odoPretestKm: (document.getElementById('odo_pretest')?.value !== '') ? parseInt(document.getElementById('odo_pretest')?.value) : null,
    ok: document.getElementById('precond_ok')?.value || '',
    dtc: {
      pendingBefore: document.getElementById('dtc_pending_before')?.value || 'no',
      confirmedBefore: document.getElementById('dtc_confirmed_before')?.value || 'no',
      permanentBefore: document.getElementById('dtc_permanent_before')?.value || 'no'
    }
  };

  // Vacío = null (no 0): ver _siMul.
  const rawValues = {
    etw: _dynoParse('etw'),
    tA:  _dynoParse('tA'),
    dA:  _dynoParse('dA'),
    tB:  _dynoParse('tB'),
    dB:  _dynoParse('dB'),
    tC:  _dynoParse('tC'),
    dC:  _dynoParse('dC')
  };

  const siValues = toSI(rawValues, currentUnitSystem);

  // [v23.4] FUSIONAR, no reemplazar: testData también guarda lo que NO vive en este
  // formulario (gasResults, signatures, releaseChecklist, scannedReportCaptured,
  // retroSignatures…). Reemplazarlo entero lo borraba en cada guardado.
  const _tdTheirs = vehicle.testData || {};
  vehicle.testData = Object.assign({}, vehicle.testData || {}, {
    operator: document.getElementById('op_recep')?.value || '',
    testResponsible: document.getElementById('test_responsible')?.value || '',
    testDatetime: document.getElementById('test_datetime')?.value || '',
    odometer: isFinite(odometer) ? odometer : null,
    datetime: document.getElementById('op_datetime')?.value || '',
    notes: document.getElementById('op_notes')?.value || '',
    preconditioning,
    testVerification,
    unitSystem: 'SI',
    inputSystem: currentUnitSystem,
    etw: siValues.etw,
    targetA: siValues.tA,
    dynoA: siValues.dA,
    targetB: siValues.tB,
    dynoB: siValues.dB,
    targetC: siValues.tC,
    dynoC: siValues.dC,
    lastUpdated: new Date().toISOString()
  });
  // [v23.5] Lo que el técnico NO tocó no pisa lo que otro equipo cambió mientras tanto.
  const _kept = _opThreeWayApply(vehicle, _tdTheirs);

  vehicle.timeline = vehicle.timeline || [];
  // Un valor vacío (estado que el select no representa) conserva el estado actual.
    const newStatus = _opStatusFromForm(vehicle);
  const _estadoAntes = vehicle.status;
  if (newStatus !== vehicle.status) {
    vehicle.status = newStatus;
    vehicle.timeline.push({
      timestamp: new Date().toISOString(),
      user: vehicle.testData.operator || 'Sistema',
      action: `Estado cambiado a: ${CONFIG.statusLabels[newStatus]}`,
      data: { status: newStatus }
    });
  }

  const _cambio = _opContentKey(vehicle.testData) !== _antesKey;
  if (!_cambio && newStatus === _estadoAntes) {
    if (_antesMod) vehicle.lastModified = _antesMod;
    if (_antesUpd) vehicle.testData.lastUpdated = _antesUpd;
  }
  // [3.39.0] Un paso que confirma algo (la revisión de la celda) deja su propio renglón, con quien
  // tiene la sesión: no es un "se guardó" y no se suelta.
  if (opts && opts.event) vehicle.timeline.push({
    timestamp: new Date().toISOString(),
    user: (typeof authGetCurrentUserName === 'function' ? authGetCurrentUserName('') : '') || vehicle.testData.operator || 'Sistema',
    action: opts.event.action, data: opts.event.data || {}
  });
  if (_cambio && timelineRoutineDue(vehicle.timeline, vehicle.testData.operator || 'Sistema', Date.now())) vehicle.timeline.push({
    timestamp: new Date().toISOString(),
    user: vehicle.testData.operator || 'Sistema',
    action: 'Datos de prueba actualizados',
    data: { operator: vehicle.testData.operator || '', odometer: vehicle.testData.odometer || '', fan_mode: vehicle.testData.fan_mode || '', precond_ok: vehicle.testData.precond_ok || '', status: vehicle.status }
  });

  saveDB();
  _opSetLoadedBase(vehicle);
  if (newStatus === 'testing' && typeof fbPostTestStarted === 'function') fbPostTestStarted(vehicle.vin);
  clearUnsaved();
  if (_kept.length) {
    // Se conservó algo que llegó de otro equipo: repintar para que el formulario lo muestre.
    showToast('Se conservaron ' + _kept.length + ' dato(s) que otro dispositivo guardó en campos que no tocaste.', 'info', 5000);
    loadVehicle();
    return;
  }
  if (saveBtn && !silent) { setBtnLoading(saveBtn, false); }
  if (!silent) showToast('Progreso guardado exitosamente', 'success');
  refreshAllLists();
  updateProgressBar();

  // Update readiness checklist after save
  updateReadinessChecklist();
  opSectionsRender(vehicle, false);

  // Update vehicle inline checklist
  if (typeof vclUpdate === 'function') { vclUpdate(); if (_vclOpen) vclRender(); }

  // Mejora A: Auto-advance suggestion
  if (isEm) checkAutoAdvance(vehicle);
}


// ======================================================================
// [M09a] READINESS CHECKLIST
// ======================================================================

function updateReadinessChecklist() {
    var el = document.getElementById('readiness-checklist');
    if (!el || !activeVehicleId) { if (el) el.style.display = 'none'; return; }

    var vehicle = db.vehicles.find(function(v) { return v.id == activeVehicleId; });
    if (!vehicle || !isEmissionsPurpose(vehicle.purpose)) { el.style.display = 'none'; return; }

    var td = vehicle.testData || {};
    var p = td.preconditioning || {};
    var tv = td.testVerification || {};

    // Section checks
    var sections = [
        {
            name: 'Recepcion',
            fields: [td.operator, td.odometer, td.datetime],
            total: 3
        },
        {
            name: 'Preacond',
            fields: [p.datetime, p.responsible, p.tirePressurePsi, p.fuelTypeIn, p.cycle, p.ok],
            total: 6
        },
        {
            name: 'Test',
            fields: [td.testResponsible, td.testDatetime, tv.tunnel, tv.dyno, tv.fanMode, tv.inertiaOk, tv.chains],
            total: 7
        }
    ];

    var html = '<div style="display:flex;gap: var(--space-sm);flex-wrap:wrap;align-items:center;">';
    html += '<span style="font-weight:700;color:var(--muted);font-size: var(--fs-sm);">Progreso:</span>';

    sections.forEach(function(s) {
        var filled = s.fields.filter(function(f) { return f !== undefined && f !== null && f !== ''; }).length;
        var pct = Math.round((filled / s.total) * 100);
        var icon = pct === 100 ? '✅' : pct >= 50 ? '⚠️' : '❌';
        var color = pct === 100 ? tokenColor('--ok-fill') : pct >= 50 ? tokenColor('--warn-fill') : tokenColor('--danger-fill');
        html += '<span style="font-size: var(--fs-sm);padding: var(--space-2xs) var(--space-sm);border-radius: var(--radius-lg);background:' + color + '10;color:' + color + ';border:1px solid ' + color + '30;">' + icon + ' ' + s.name + ' ' + filled + '/' + s.total + '</span>';
    });

    html += '</div>';
    el.style.display = 'block';
    el.innerHTML = html;
}

// ======================================================================
// [M09b] AUTO-AVANCE DE STATUS
// ======================================================================

function checkAutoAdvance(vehicle) {
  if (!vehicle || !vehicle.testData) return;
  if (document.body.classList.contains('op-cards')) return;   // [3.39.0] los pasos ya dicen qué sigue: una sola señal
  var status = vehicle.status;
  var td = vehicle.testData;
  var p = td.preconditioning || {};
  var statusEl = document.getElementById('op_status');
  if (!statusEl) return;

  var suggestion = null;
  var nextStatus = null;
  var missingCount = 0;

  if (status === 'registered' || status === 'in-progress') {
    // Check if preconditioning section is complete
    var precondFields = [p.datetime, p.responsible, p.cycle, p.ok];
    var filled = precondFields.filter(function(f) { return f && f !== ''; }).length;
    missingCount = precondFields.length - filled;

    if (filled === precondFields.length && _precondIsOk(p.ok)) {
      // Check soak timer
      var soakData = null;
      try { soakData = JSON.parse(localStorage.getItem('kia_soak_timer')); } catch(e) {}
      var soakDone = !soakData || !soakData.endTime || soakData.endTime <= Date.now();

      if (soakDone) {
        suggestion = 'Preacondicionamiento completo. ¿Avanzar a "En Prueba"?';
        nextStatus = 'testing';
      } else {
        var remaining = soakData.endTime - Date.now();
        var hrs = Math.floor(remaining / 3600000);
        var mins = Math.floor((remaining % 3600000) / 60000);
        suggestion = 'Precond OK. Soak restante: ' + hrs + 'h ' + mins + 'm';
        nextStatus = null; // Don't suggest advance yet
      }
    } else if (status === 'registered' && filled >= 2) {
      suggestion = 'Precond en progreso (' + filled + '/' + precondFields.length + '). ¿Avanzar a "En Progreso"?';
      nextStatus = 'in-progress';
    }
  } else if (status === 'testing') {
    // Check if test verification is complete
    var tv = td.testVerification || {};
    var testFields = [tv.tunnel, tv.dyno, tv.fanMode, tv.inertiaOk, tv.chains, tv.slings, tv.hood];
    var filledTest = testFields.filter(function(f) { return f && f !== ''; }).length;
    missingCount = testFields.length - filledTest;

    if (filledTest === testFields.length && td.testResponsible && td.testDatetime) {
      suggestion = 'Verificación de prueba completa. ¿Avanzar a "Listo para Liberación"?';
      nextStatus = 'ready-release';
    }
  }

  if (!suggestion) return;

  // Remove any existing auto-advance toast
  var existing = document.querySelector('.auto-advance-toast');
  if (existing) existing.remove();

  var toast = document.createElement('div');
  toast.className = 'auto-advance-toast';
  toast.style.cssText = 'position:fixed;bottom:80px;left:50%;transform:translateX(-50%);z-index:10000;background:#1e293b;color:#f8fafc;padding: var(--space-md) var(--space-lg);border-radius: var(--radius-2xl);box-shadow:0 8px 30px rgba(0,0,0,0.3);display:flex;align-items:center;gap: var(--space-md);font-size:12px;max-width:90vw;animation:slideUp 0.3s var(--ease-out);border:1px solid #334155;';

  var icon = status === 'testing' ? '🏁' : '⚡';
  var html = '<span>' + icon + ' ' + suggestion + '</span>';
  if (nextStatus) {
    html += '<button class="auto-advance-btn" onclick="applyAutoAdvance(\'' + nextStatus + '\')" style="background:var(--ok-fill);color:#fff;border:none;padding: var(--space-sm) var(--space-lg);border-radius: var(--radius-xl);font-size: var(--fs-sm);font-weight:700;cursor:pointer;white-space:nowrap;">Sí</button>';
    html += '<button class="auto-advance-btn" onclick="this.parentElement.remove()" style="background:transparent;color:var(--muted);border:1px solid #475569;padding: var(--space-sm) var(--space-md);border-radius: var(--radius-xl);font-size: var(--fs-sm);cursor:pointer;">No</button>';
  } else {
    html += '<button onclick="this.parentElement.remove()" style="background:transparent;color:var(--muted);border:1px solid #475569;padding: var(--space-sm) var(--space-md);border-radius: var(--radius-xl);font-size: var(--fs-sm);cursor:pointer;">OK</button>';
  }
  toast.innerHTML = html;
  document.body.appendChild(toast);

  // Auto-dismiss after 8 seconds
  setTimeout(function() { if (toast.parentElement) toast.remove(); }, 8000);
}

function applyAutoAdvance(nextStatus) {
  var statusEl = document.getElementById('op_status');
  if (!statusEl) return;

  // Remove toast
  var toast = document.querySelector('.auto-advance-toast');
  if (toast) toast.remove();

  // If advancing to ready-release, validate first
  if (nextStatus === 'ready-release') {
    var missing = validateReadyForRelease();
    if (missing.length > 0) {
      showToast('Faltan campos para liberación', 'warning');
      showMissingPopup(missing);
      return;
    }
  }

  statusEl.value = nextStatus;
  statusEl.dataset.prev = nextStatus;
  updateTestVerificationVisibility();

  // Update vehicle status
  var vehicle = db.vehicles.find(function(v) { return v.id == activeVehicleId; });
  if (vehicle) {
    vehicle.status = nextStatus;
    vehicle.timeline = vehicle.timeline || [];
    vehicle.timeline.push({
      timestamp: new Date().toISOString(),
      user: vehicle.testData?.operator || vehicle.testData?.testResponsible || 'Sistema',
      action: 'Auto-avance a: ' + (CONFIG.statusLabels[nextStatus] || nextStatus),
      data: { status: nextStatus, autoAdvance: true }
    });
    saveDB();
    refreshAllLists();

    // Auto-fill test datetime when advancing to testing
    if (nextStatus === 'testing') {
      var testDt = document.getElementById('test_datetime');
      if (testDt && !testDt.value) {
        var tomorrow = new Date();
        tomorrow.setDate(tomorrow.getDate() + 1);
        if (tomorrow.getDay() === 0) tomorrow.setDate(tomorrow.getDate() + 1);
        if (tomorrow.getDay() === 6) tomorrow.setDate(tomorrow.getDate() + 2);
        testDt.value = localDateStr(tomorrow) + 'T08:00';
      }
    }
  }

  showToast('Estado avanzado a: ' + (CONFIG.statusLabels[nextStatus] || nextStatus), 'success');
}

// ======================================================================
// [M10] LIBERACIÓN — Flujo doble-ciego
// ======================================================================

function libSwitchSubtab(tab) {
    document.getElementById('lib-panel-liberador').style.display = tab === 'liberador' ? '' : 'none';
    document.getElementById('lib-panel-aprobador').style.display = tab === 'aprobador' ? '' : 'none';
    document.getElementById('lib-subtab-liberador').classList.toggle('active', tab === 'liberador');
    document.getElementById('lib-subtab-aprobador').classList.toggle('active', tab === 'aprobador');
    // [3.38.0] La pastilla se desliza entre Liberador y Aprobador.
    if (typeof uiPillSync === 'function') uiPillSync(document.getElementById('lib-subtabs'), '.tp-tab.active');
    cascadeClaimVisible();   // [3.39.0]
}

// [v17.10] LA definición de "¿contra qué regulación se compara este vehículo?".
// Manda la elección explícita del liberador (`vehicle.regulationOverride`) sobre el dato
// del catálogo: los vehículos dados de alta en modo manual —y algunas filas del CSV—
// traen en EMISSION REGULATION algo que no es una norma (la transmisión "6DCT", "N/A",
// el voltaje de un EV). Antes eso dejaba la Liberación en un callejón sin salida.
// Todo consumidor nuevo debe llamar a esta función, nunca leer config['EMISSION REGULATION'].
function _libGetVehicleRegulation(vehicle) {
    if (!vehicle) return null;
    if (vehicle.regulationOverride && vehicle.regulationOverride.name) return vehicle.regulationOverride.name;
    // [3.2.0] Regla de la región: México se arma como EURO-5 pero se juzga con la NOM-042 C-VP.
    var _rr = typeof labRegionRegulation === 'function'
        ? labRegionRegulation(vehicle.config && vehicle.config['EMISSION REGULATION'], vehicle.config && (vehicle.config['REGION'] || vehicle.config.rgn)) : null;
    if (_rr) return _rr;
    if (vehicle.config && vehicle.config['EMISSION REGULATION']) return vehicle.config['EMISSION REGULATION'];
    if (vehicle.regulation) return vehicle.regulation;
    return null;
}

/**
 * [3.2.0] La norma con la que SE JUZGÓ un vehículo ya liberado: la del perfil congelado al
 * liberar; si no hay, la de comparación vigente. Es la que se cita (PDF, aprobación): una prueba
 * de México liberada con EURO-5 antes de 3.2.0 no debe aparecer como NOM-042.
 */
function _libJudgedRegulation(vehicle) {
    var fp = vehicle && vehicle.testData && vehicle.testData.gasResults && vehicle.testData.gasResults.liberador
        && vehicle.testData.gasResults.liberador.profile;
    if (fp && fp.name && !fp.derived) return fp.name;
    return _libGetVehicleRegulation(vehicle);
}

// Regulación tal como quedó registrada en el alta (sin la elección manual).
function _libGetCatalogRegulation(vehicle) {
    if (!vehicle) return '';
    if (vehicle.config && vehicle.config['EMISSION REGULATION']) return vehicle.config['EMISSION REGULATION'];
    return vehicle.regulation || '';
}

// <option>s con todos los perfiles de límites configurados (Datos → ⚗️ Regulaciones).
function _libRegOptionsHTML(selectedName) {
    var profiles = (typeof getAllRegulationProfiles === 'function') ? getAllRegulationProfiles() : [];
    var html = '<option value="">-- Elegir regulación --</option>';
    profiles.forEach(function(p) {
        var lims = (p.gases || []).filter(function(g) { return g.limit !== null && g.limit !== undefined; })
                                  .map(function(g) { return g.label; }).join(', ');
        html += '<option value="' + escapeHtml(p.name) + '"' + (p.name === selectedName ? ' selected' : '') + '>' +
                escapeHtml(p.name) + (lims ? ' — límites de ' + escapeHtml(lims) : ' — sin límites') + '</option>';
    });
    return html;
}

function _libRegPickerControlsHTML(vehicle, currentName) {
    var profiles = (typeof getAllRegulationProfiles === 'function') ? getAllRegulationProfiles() : [];
    var html = '';
    if (profiles.length === 0) {
        html += '<div style="font-size:12px;margin-bottom: var(--space-sm);">No hay ningún perfil de límites configurado todavía.</div>';
    } else {
        html += '<div style="display:flex;gap: var(--space-sm);flex-wrap:wrap;align-items:center;">' +
            '<select id="lib-reg-select" class="form-control" style="flex:1;min-width:180px;font-size:13px;">' +
            _libRegOptionsHTML(currentName) + '</select>' +
            '<button class="btn-primary" style="font-size:12px;padding: var(--space-sm) var(--space-lg);" onclick="libApplyComparisonRegulation()">Comparar contra esta</button>' +
            '</div>';
    }
    html += '<div style="margin-top: var(--space-sm);display:flex;gap: var(--space-sm);flex-wrap:wrap;">';
    if (vehicle.regulationOverride && vehicle.regulationOverride.name) {
        html += '<button class="btn-secondary" style="font-size:12px;padding: var(--space-sm) var(--space-md);" onclick="libClearComparisonRegulation()">↩️ Volver a la del alta (' +
                escapeHtml(_libGetCatalogRegulation(vehicle) || 'sin dato') + ')</button>';
    }
    html += '<button class="btn-secondary" style="font-size:12px;padding: var(--space-sm) var(--space-md);" onclick="switchPlatform(\'panel\');setTimeout(function(){pnSwitchTab(\'pn-regulations\');},200);">⚗️ Crear/editar perfiles</button>';
    html += '</div>';
    return html;
}

// Franja "estás comparando contra X" arriba de la tabla de gases (perfil ya resuelto).
function _libRegBasisHTML(vehicle, regName) {
    var ov = vehicle.regulationOverride;
    var canChange = vehicle.status === 'ready-release';
    var catalogReg = _libGetCatalogRegulation(vehicle);
    var html = '<div style="background:rgba(37,99,235,0.07);border:1px solid rgba(37,99,235,0.25);border-radius: var(--radius-xl);padding: var(--space-sm) var(--space-md);margin-bottom: var(--space-md);font-size:12px;color:#1e3a8a;">';
    html += '<div style="display:flex;gap: var(--space-sm);align-items:center;flex-wrap:wrap;">' +
        '<span style="flex:1;min-width:160px;">⚖️ Comparando contra <strong>' + escapeHtml(regName) + '</strong>' +
        (ov && ov.name ? ' <span style="color:var(--muted);">(elegida a mano' + (catalogReg ? '; el alta dice "' + escapeHtml(catalogReg) + '"' : '') + ')</span>'
         // [3.2.0] Regla de la región: el alta dice EURO-5 porque así se arma el vehículo.
         : (typeof labRegionRegulation === 'function' && labRegionRegulation(catalogReg, _libVehicleRegion(vehicle))
            ? ' <span style="color:var(--muted);">(regulación de México; el alta dice "' + escapeHtml(catalogReg) + '" porque así se arma)</span>' : '')) +
        // [3.21.0] ¿Por qué estos límites? → la ficha de la norma (mapa regulatorio).
        (typeof normaWhyHTML === 'function' ? ' ' + normaWhyHTML(regName, '¿Por qué estos límites?') : '') +
        '</span>';
    if (canChange) {
        html += '<button class="btn-secondary" style="font-size:12px;padding: var(--space-xs) var(--space-md);" onclick="libRegPickerToggle()">Cambiar</button>';
    }
    html += '</div>';
    if (canChange) {
        html += '<div id="lib-reg-picker" style="display:none;margin-top: var(--space-sm);">' + _libRegPickerControlsHTML(vehicle, regName) + '</div>';
    }
    html += '</div>';
    return html;
}

function libRegPickerToggle() {
    var el = document.getElementById('lib-reg-picker');
    if (el) el.style.display = el.style.display === 'none' ? 'block' : 'none';
}

// Fija la regulación contra la que se validan los gases de ESTE vehículo.
// Solo durante la liberación: una vez enviado a aprobación, el liberador ya firmó
// valores contra un perfil concreto y cambiarlo invalidaría la doble verificación.
function libApplyComparisonRegulation() {
    if (!_cascadeGate('test.release', 'cambiar la regulación de comparación')) return;
    var vehicle = db.vehicles.find(function(v) { return v.id == activeVehicleId; });
    if (!vehicle) { showToast('Primero elige un vehículo en la parte de arriba.', 'warning'); return; }
    if (vehicle.status !== 'ready-release') {
        showToast('La regulación de comparación solo puede cambiarse durante la liberación.', 'warning');
        return;
    }
    var sel = document.getElementById('lib-reg-select');
    var name = sel ? sel.value : '';
    if (!name) { showToast('Elige una regulación de la lista', 'error'); return; }
    var profile = getRegulationProfile(name);
    if (!profile) { showToast('Esa regulación no tiene perfil de límites configurado', 'error'); return; }
    var prev = _libGetVehicleRegulation(vehicle);
    if (prev === profile.name) { showToast('Ya se está comparando contra ' + profile.name, 'info'); return; }

    undoPush('cop15', 'Regulación de comparación: ' + vehicle.vin);
    var who = (typeof authGetCurrentUserName === 'function') ? authGetCurrentUserName('') : '';
    vehicle.regulationOverride = {
        name: profile.name,
        original: _libGetCatalogRegulation(vehicle),
        by: who,
        at: new Date().toISOString()
    };
    if (!vehicle.timeline) vehicle.timeline = [];
    vehicle.timeline.push({
        timestamp: vehicle.regulationOverride.at,
        user: who || 'Liberador',
        action: 'Regulación de comparación: ' + profile.name,
        data: { regulation: profile.name, original: vehicle.regulationOverride.original }
    });
    if (typeof auditLog === 'function') {
        auditLog('cop15', 'regulacion_comparacion', { type: 'vehicle', id: vehicle.id, label: vehicle.vin },
            'Gases comparados contra ' + profile.name + ' (alta: ' + (vehicle.regulationOverride.original || 'sin dato') + ')');
    }
    saveDB();
    loadRelease();
    showToast('Liberación comparando contra ' + profile.name, 'success');
}

function libClearComparisonRegulation() {
    if (!_cascadeGate('test.release', 'cambiar la regulación de comparación')) return;
    var vehicle = db.vehicles.find(function(v) { return v.id == activeVehicleId; });
    if (!vehicle || !vehicle.regulationOverride) return;
    if (vehicle.status !== 'ready-release') {
        showToast('La regulación de comparación solo puede cambiarse durante la liberación.', 'warning');
        return;
    }
    undoPush('cop15', 'Quitar regulación de comparación: ' + vehicle.vin);
    var prev = vehicle.regulationOverride.name;
    delete vehicle.regulationOverride;
    if (typeof auditLog === 'function') {
        auditLog('cop15', 'regulacion_comparacion', { type: 'vehicle', id: vehicle.id, label: vehicle.vin },
            'Se quitó la regulación elegida a mano (' + prev + '); vuelve a la del alta');
    }
    saveDB();
    loadRelease();
    showToast('Se restauró la regulación del alta', 'info');
}

// [v18.2] Antes redondeaba a 3 DECIMALES fijos, lo que destrozaba los gases
// pequeños: NOx 0.0013 g/km se guardaba como 0.001 (−23%) y 0.0013 vs 0.0014
// quedaban idénticos, así que el doble ciego los daba por coincidentes. Con
// cifras significativas, 0.0013 y 127.6894 se conservan tal cual y el ruido de
// coma flotante sigue fuera.
var LIB_VAL_SIGFIGS = 9;
function _libNormalizeVal(v) {
    if (v === null || v === undefined || v === '') return null;
    var n = parseFloat(String(v).replace(',', '.'));
    if (isNaN(n)) return null;
    if (n === 0) return 0;
    return parseFloat(n.toPrecision(LIB_VAL_SIGFIGS));
}

// Rangos plausibles por gas (mismo orden de magnitud en g/km y g/mi): un valor fuera
// de rango casi siempre es error de dedo o dato basura del analizador. Solo advierte
// (fila ámbar + auditoría al guardar) — nunca bloquea: el técnico decide.
var GAS_PLAUSIBLE_BOUNDS = {
    CO:   { min: 0,   max: 50 },
    NOx:  { min: 0,   max: 5 },
    THC:  { min: 0,   max: 5 },
    NMHC: { min: 0,   max: 5 },
    NMOGNOx: { min: 0, max: 5 },
    CO2:  { min: 1,   max: 1000 },
    PM:   { min: 0,   max: 0.5 },
    PN:   { min: 1e8, max: 1e13 }
};

function _libValueImplausible(field, val) {
    var b = GAS_PLAUSIBLE_BOUNDS[field];
    if (!b || val === null || val === undefined) return false;
    return val < b.min || val > b.max;
}

// FE informativa por balance de carbono (gasolina): mpg = 8887 / (CO2_g/km × 1.609344);
// L/100 km = CO2_g/km / 23.92. No es la FE certificada — solo referencia rápida.
function _libFuelEconomyFromCO2(co2, unit) {
    var gkm = _libNormalizeVal(co2);
    if (gkm === null) return null;
    if (/mi/i.test(unit || '')) gkm = gkm / 1.609344;
    if (gkm < 10) return null; // sin sentido físico para balance de carbono
    return { l100: gkm / 23.92, mpg: 8887 / (gkm * 1.609344) };
}

function _libPctOfLimitStr(val, limit) {
    if (val === null || limit === null || limit === undefined || !(limit > 0)) return null;
    var pct = val / limit * 100;
    return (pct >= 100 ? Math.round(pct) : pct.toFixed(pct < 10 ? 1 : 0)) + '% del lím.';
}

// Auditoría de valores fuera de rango plausible al guardar (no bloquea la liberación).
function _libAuditImplausibleValues(vehicle, values, who) {
    if (!vehicle || !values) return;
    var bad = [];
    Object.keys(values).forEach(function(f) {
        if (_libValueImplausible(f, _libNormalizeVal(values[f]))) bad.push(f + '=' + values[f]);
    });
    if (bad.length && typeof auditLog === 'function') {
        auditLog('cop15', 'gas_fuera_de_rango', { type: 'vehicle', id: vehicle.id, label: vehicle.vin },
            'Valores fuera de rango plausible (' + who + '): ' + bad.join(', '));
    }
}

// Round a number to `s` significant figures (default 3).
function _libSigFig(n, s) {
    s = s || 3;
    if (n === null || n === undefined || n === '' || isNaN(n) || Number(n) === 0) return Number(n) === 0 ? 0 : null;
    n = Number(n);
    var d = Math.ceil(Math.log10(Math.abs(n)));
    var power = s - d;
    var factor = Math.pow(10, power);
    return Math.round(n * factor) / factor;
}

/** Cuántas cifras significativas trae un número ya normalizado (6.4 → 2, 0.0064 → 2, 130 → 3). PURA. */
function _libSigDigits(n) {
    var m = String(Math.abs(Number(n))).toLowerCase().split('e')[0].replace('.', '').replace(/^0+/, '');
    return Math.max(1, m.length);
}

/**
 * Liberador↔Aprobador: ¿es el mismo resultado? PURA.
 *
 * [2.27.1] Se compara a la precisión del valor que trae MENOS cifras, con piso de 2 y
 * techo de 3 cifras significativas. Antes eran 3 fijas: VETS traía 6.389859, el reporte
 * impreso decía 6.4, el aprobador tecleaba 6.4 y la comparación daba 6.39 ≠ 6.40 — el
 * doble ciego rechazaba el MISMO resultado. Ahora 6.4 coincide con 6.389859 porque éste
 * se redondea a 6.4.
 * NO se bajó a 2 cifras para todos: en CO₂ eso daría 126 = 134 (los dos → 130). Con este
 * criterio 126 vs 134 sigue sin coincidir, y teclear "6" contra 6.39 tampoco (piso 2).
 * Los enteros cuentan sus ceros ("130" = 3 cifras): nadie esquiva la comparación
 * tecleando un número redondo.
 */
function _libValuesMatch(a, b) {
    var na = _libNormalizeVal(a);
    var nb = _libNormalizeVal(b);
    if (na === null || nb === null) return na === nb;
    var k = Math.min(3, Math.max(2, Math.min(_libSigDigits(na), _libSigDigits(nb))));
    return _libSigFig(na, k) === _libSigFig(nb, k);
}

/**
 * [v23.2] LA definición de "¿los valores del aprobador coinciden con los del
 * liberador?" — y es PURA (recibe el perfil y los dos juegos de valores; no toca
 * el DOM, se prueba en Node).
 *
 * POR QUÉ EXISTE. La comparación vivía SOLO dentro de `libOnApproverGasChange`, un
 * handler de `oninput` cuyo único efecto es habilitar o deshabilitar
 * `#approve-archive-btn`. `approveAndArchive()` no verificaba nada: estampaba
 * `matchedLiberador: true` HARDCODEADO en el registro regulatorio. O sea que la
 * integridad del doble ciego —el control de calidad del laboratorio— descansaba
 * entera en un atributo `disabled` del DOM.
 *
 * Eso contradice un principio que el propio proyecto adoptó en v18.5 ("el candado
 * va en la capa de datos, no solo en la vista; ocultar el botón es UX, no
 * seguridad"), aplicado entonces a `pnOp*` y nunca al flujo de más consecuencia.
 * Y había una carrera concreta: no existe ninguna guarda que pause el sync durante
 * una edición, y `_fbPullSeed` hace `db = remoteData`, así que un pull podía
 * cambiar los valores del liberador con el botón ya habilitado.
 *
 * Devuelve `{ok, mismatches[], missing[], sinPerfil}`.
 */
function _libVerifyApproverMatch(profile, approverValues, liberadorValues) {
    if (!profile || !profile.gases) return { ok: true, mismatches: [], missing: [], sinPerfil: true };
    var av = approverValues || {}, lv = liberadorValues || {};
    var mismatches = [], missing = [];
    profile.gases.forEach(function(g) {
        var a = av[g.field];
        var l = lv[g.field];
        var liberadorLoCapturo = l !== null && l !== undefined && l !== '';
        if (a === null || a === undefined || a === '') {
            // [2.2.0] El aprobador confirma lo que DECIDE (todo gas con límite) y todo lo
            // que el liberador puso en el registro. Un gas informativo que nadie capturó
            // (CO₂ sin límite) ya no le bloquea: antes se le exigía teclear un valor que
            // nadie iba a comparar.
            if (_libGasHasLimit(g) || liberadorLoCapturo) missing.push(g.label || g.field);
            return;
        }
        if (!liberadorLoCapturo) return;   // el liberador no capturó ese gas
        // [2.27.1] Se compara en la unidad en que se TECLEA (captureUnit): ahí es donde las
        // cifras significan algo. En la unidad guardada, 6.4 g/mi se vuelve 3.97678… g/km
        // y ya no se sabe cuántas cifras tecleó la persona.
        var cu = (typeof gasCaptureUnit === 'function') ? gasCaptureUnit(g) : null;
        if (cu && g.unit && cu !== g.unit && typeof gasConvert === 'function') {
            a = gasConvert(a, g.unit, cu); l = gasConvert(l, g.unit, cu);
        }
        if (!_libValuesMatch(a, l)) mismatches.push(g.label || g.field);
    });
    return { ok: mismatches.length === 0 && missing.length === 0, mismatches: mismatches, missing: missing, sinPerfil: false };
}

function _libGasHasLimit(g) { return !!g && g.limit !== null && g.limit !== undefined && g.limit !== ''; }

/**
 * [2.2.0] LA regla de lo que el LIBERADOR debe capturar para enviar a aprobación
 * (PURA). Todo gas con límite es obligatorio y debe PASAR; los informativos son
 * opcionales. El botón y `submitToApproval` usan esta misma función: antes el candado
 * vivía solo en el `disabled` del botón y el registro estampaba `passedLimits: true`
 * a secas (la misma clase de defecto que v23.2 corrigió en la aprobación).
 * Devuelve {ok, missing:[label], failing:[label]}.
 */
function _libVerifyReleaseValues(profile, values) {
    if (!profile || !profile.gases) return { ok: false, missing: [], failing: [], sinPerfil: true };
    var v = values || {}, missing = [], failing = [];
    profile.gases.forEach(function(g) {
        if (!_libGasHasLimit(g)) return;
        var x = v[g.field];
        if (x === null || x === undefined || x === '' || !isFinite(parseFloat(x))) { missing.push(g.label || g.field); return; }
        if (parseFloat(x) > Number(g.limit)) failing.push(g.label || g.field);
    });
    return { ok: missing.length === 0 && failing.length === 0, missing: missing, failing: failing, sinPerfil: false };
}

/** [2.2.0] Copia congelada del perfil con el que se liberó (nombre + gases + límites). */
function _libGasProfileSnapshot(profile, regName) {
    if (!profile || !profile.gases) return null;
    var snap = {
        name: regName || profile.name || '',
        gases: profile.gases.map(function(g) {
            var o = { field: g.field, label: g.label || g.field, unit: g.unit || '', limit: _libGasHasLimit(g) ? Number(g.limit) : null };
            if (g.captureUnit) o.captureUnit = g.captureUnit;
            return o;
        }),
        // [3.1.0] Se liberó con la regla de captura de la región (México: 4 gases, g/mi).
        regionCapture: profile.regionCapture || undefined,
        frozenAt: new Date().toISOString(),
        // [2.7.0] Con qué versión de los límites del laboratorio coincidía (null = distintos o sin publicar).
        labVersion: _libLabVersionNow()
    };
    // Firestore rechaza un documento con un `undefined` adentro (2.29.2).
    if (!snap.regionCapture) delete snap.regionCapture;
    return snap;
}

function _libLabVersionNow() {
    try {
        if (typeof fbRegCachedShared !== 'function' || typeof regSyncState !== 'function') return null;
        var c = fbRegCachedShared();
        if (!c || !c.shared) return null;
        return regSyncState(loadRegulations(), c.shared).state === 'al-dia' ? c.shared.version : null;
    } catch (e) { return null; }
}

/**
 * [2.2.0] Núcleo PURO de `_libGasProfileForVehicle`. Orden:
 *  1. el perfil CONGELADO al liberar (lo que el liberador vio y firmó);
 *  2. el perfil actual, si cubre los gases capturados;
 *  3. una versión retirada del mismo nombre que sí los cubra (SULEV 30 antes de 2.2.0);
 *  4. el actual aunque no los cubra; y sin perfil pero con valores, uno derivado de
 *     los campos capturados (sin límites: sirve para el doble ciego, no para juzgar).
 */
function _libPickGasProfile(frozen, current, retired, values, regName) {
    if (frozen && Array.isArray(frozen.gases) && frozen.gases.length) return frozen;
    var captured = Object.keys(values || {}).filter(function(f) {
        var x = values[f]; return x !== null && x !== undefined && x !== '';
    });
    var covers = function(p) {
        return captured.every(function(f) { return p.gases.some(function(g) { return g.field === f; }); });
    };
    if (current && current.gases && (!captured.length || covers(current))) return current;
    var norm = String(regName || (current && current.name) || '').trim().toUpperCase();
    var old = (retired || []).filter(function(r) {
        return r && String(r.name || '').trim().toUpperCase() === norm && Array.isArray(r.gases) && covers(r);
    })[0];
    if (old) return { name: old.name, gases: old.gases, retiredIn: old.retiredIn };
    if (current && current.gases) return current;
    if (captured.length) {
        return { name: regName || '', derived: true,
                 gases: captured.map(function(f) { return { field: f, label: f, unit: '', limit: null }; }) };
    }
    return null;
}

/**
 * [2.2.0] LA definición de los gases de un vehículo YA LIBERADO: la usan la
 * aprobación, el PDF COP15-F05, "Completar" y la completitud del PDF. La liberación
 * (captura nueva) sigue sobre el perfil vigente de la regulación.
 * Los perfiles viven en cada equipo (no se sincronizan): sin la copia congelada el
 * aprobador podía ver otros gases que el liberador, o ninguno.
 */
function _libGasProfileForVehicle(vehicle) {
    if (!vehicle) return null;
    var lib = vehicle.testData && vehicle.testData.gasResults && vehicle.testData.gasResults.liberador;
    var regName = _libGetVehicleRegulation(vehicle);
    var current = regName && typeof getRegulationProfile === 'function' ? getRegulationProfile(regName) : null;
    var retired = typeof REG_PROFILES_RETIRED !== 'undefined' ? REG_PROFILES_RETIRED : [];
    var picked = _libPickGasProfile(lib && lib.profile, current, retired, lib && lib.values, regName);
    // [3.1.0] Regla de la región (México: 4 gases, g/mi). Lo ya capturado se conserva.
    return typeof regProfileForRegion === 'function'
        ? regProfileForRegion(picked, _libVehicleRegion(vehicle), lib && lib.values) : picked;
}

/** [3.1.0] Región del vehículo (la del alta). */
function _libVehicleRegion(vehicle) {
    return String((vehicle && vehicle.config && (vehicle.config['REGION'] || vehicle.config.rgn)) || '');
}

/**
 * [3.1.0] LA definición de los gases que el liberador CAPTURA ahora: el perfil vigente de su
 * regulación con la regla de la región aplicada (México: CO, THC, NOx y NMHC en g/mi).
 */
function _libCaptureProfileFor(vehicle, regName) {
    regName = regName || _libGetVehicleRegulation(vehicle);
    var p = regName && typeof getRegulationProfile === 'function' ? getRegulationProfile(regName) : null;
    return typeof regProfileForRegion === 'function' ? regProfileForRegion(p, _libVehicleRegion(vehicle)) : p;
}

// ── [3.1.0] "Unidad del reporte" en Liberación / Aprobación ───────────────────
// La unidad elegida vive por contenedor y se borra en cada pintado nuevo. Solo hay selector
// con regla de región (México), y ahí aplica a TODOS sus gases, informativos incluidos (THC):
// el reporte trae todo en la misma unidad.
var _libCapOverride = {};
function _libCapUnitFor(g, containerId) {
    var u = containerId && _libCapOverride[containerId];
    if (u && GAS_UNIT_FACTORS[u] && GAS_UNIT_FACTORS[g.unit]) return u;
    return gasCaptureUnit(g);
}

/** [3.1.0] El perfil con la unidad que se eligió en ese contenedor (lo que se congela al enviar). */
function _libProfileWithCapUnits(profile, containerId) {
    if (!profile || !profile.gases) return profile;
    return Object.assign({}, profile, { gases: profile.gases.map(function(g) {
        var cu = _libCapUnitFor(g, containerId);
        var o = Object.assign({}, g);
        if (cu && cu !== g.unit) o.captureUnit = cu; else delete o.captureUnit;
        return o;
    }) });
}

function _libUnitPickerHTML(containerId, profile) {
    if (!profile || !profile.regionCapture || typeof gasUnitChoices !== 'function') return '';
    var units = gasUnitChoices(profile);
    if (!units || units.length < 2) return '';
    var rule = LAB_REGION_CAPTURE[profile.regionCapture] || {};
    var first = profile.gases.filter(_libGasHasLimit)[0];
    var cur = first ? _libCapUnitFor(first, containerId) : units[0];
    var sid = containerId + '-unit';
    return '<div class="form-group lib-unit-pick" style="margin-bottom: var(--space-sm);">' +
        '<label for="' + sid + '" style="font-size: var(--fs-sm);font-weight:600;">Unidad del reporte</label>' +
        '<select id="' + sid + '" data-chips onchange="libGasUnitChange(\'' + containerId + '\', this.value)">' +
        units.map(function(u) { return '<option value="' + u + '"' + (u === cur ? ' selected' : '') + '>' + u + '</option>'; }).join('') +
        '</select>' +
        '<div style="font-size: var(--fs-xs);color:var(--muted);margin-top: var(--space-2xs);">' +
        (rule.label ? 'Vehículo de ' + escapeHtml(rule.label) + ': se capturan ' + escapeHtml((rule.gases || []).join(', ')) + '. ' : '') +
        'Los límites se convierten a la unidad elegida; el resultado se guarda en la del límite.</div></div>';
}

/** [3.1.0] Cambiar la unidad: el número tecleado se relee en la nueva y se recalcula el estado. */
function libGasUnitChange(containerId, unit) {
    _libCapOverride[containerId] = unit;
    var box = document.getElementById(containerId);
    if (!box) return;
    var first = null;
    box.querySelectorAll('.lib-gas-input[data-field]').forEach(function(inp) {
        var f = inp.getAttribute('data-field');
        var g = (inp._libGas) || null;
        if (!g) return;
        var cu = _libCapUnitFor(g, containerId);
        inp.step = gasInputStep(cu);
        var uc = box.querySelector('[data-ucell="' + f + '"]'), lc = box.querySelector('[data-lcell="' + f + '"]');
        if (uc) uc.innerHTML = _libUnitCellHTML(g, cu);
        if (lc) lc.innerHTML = _libLimitCellHTML(g, cu);
        if (!first) first = inp;
    });
    if (first) first.dispatchEvent(new Event('input', { bubbles: true }));
}

function _libUnitCellHTML(g, cu) {
    return escapeHtml(cu) + (cu !== g.unit ? '<div style="font-size:10px;color:var(--muted);">se guarda en ' + escapeHtml(g.unit) + '</div>' : '');
}
function _libLimitCellHTML(g, cu) {
    var dl = (g.limit !== null && g.limit !== undefined) ? gasConvert(g.limit, g.unit, cu) : null;
    return dl !== null ? '<span style="font-weight:700;color:var(--danger-text);">' + dl + '</span>' : '<span style="color:var(--muted);">—</span>';
}

// Tracks whether the approver mismatch alarm (toast) has already fired this episode.
var _libMismatchAlarmKey = null;


function _libRenderGasEntry(containerId, profile, existingValues, onChangeCallback) {
    delete _libCapOverride[containerId];   // [3.1.0] cada pintado nuevo arranca en la unidad de omisión
    var el = document.getElementById(containerId);
    if (!el) return;
    var html = '<table class="u-cards u-cards-grid" style="width:100%;border-collapse:collapse;font-size:13px;">';
    html += '<thead><tr style="border-bottom:2px solid var(--border);">';
    html += '<th style="text-align:left;padding: var(--space-sm) var(--space-sm);font-size: var(--fs-sm);color:var(--muted);">Gas</th>';
    html += '<th style="text-align:center;padding: var(--space-sm) var(--space-sm);font-size: var(--fs-sm);color:var(--muted);">Unidad</th>';
    html += '<th style="text-align:center;padding: var(--space-sm) var(--space-sm);font-size: var(--fs-sm);color:var(--muted);">Límite</th>';
    html += '<th style="text-align:center;padding: var(--space-sm) var(--space-sm);font-size: var(--fs-sm);color:var(--muted);">Valor</th>';
    html += '<th style="text-align:center;padding: var(--space-sm) var(--space-sm);font-size: var(--fs-sm);color:var(--muted);">Estado</th>';
    html += '</tr></thead><tbody>';
    profile.gases.forEach(function(g) {
        // Se teclea y se muestra en la unidad de captura; el valor guardado sigue
        // siendo el de g.unit (ver [M-GASUNITS] en app.js).
        var capUnit = _libCapUnitFor(g, containerId);
        var stored = existingValues && existingValues[g.field] != null ? existingValues[g.field] : '';
        var val = stored === '' ? '' : gasConvert(stored, g.unit, capUnit);
        // [3.25.0] Fila y estado se buscan DENTRO de su tabla (data-gasrow / data-gasstatus):
        // con ids globales, la tabla del aprobador escribía en la de Liberación si las dos
        // seguían en el DOM. El id se conserva solo en la de Liberación (pruebas y enlaces).
        var _ids = containerId === 'lib-gas-entry-content';
        html += '<tr style="border-bottom:1px solid rgba(0,0,0,0.06);" data-gasrow="' + escapeHtml(g.field) + '"' + (_ids ? ' id="lib-gas-row-' + g.field + '"' : '') + '>';
        html += '<td style="padding: var(--space-sm) var(--space-sm);font-weight:600;">' + escapeHtml(g.label) + '</td>';
        html += '<td data-ucell="' + escapeHtml(g.field) + '" style="text-align:center;padding: var(--space-sm) var(--space-sm);color:var(--muted);">' + _libUnitCellHTML(g, capUnit) + '</td>';
        html += '<td data-lcell="' + escapeHtml(g.field) + '" style="text-align:center;padding: var(--space-sm) var(--space-sm);">' + _libLimitCellHTML(g, capUnit) + '</td>';
        html += '<td style="padding: var(--space-sm) var(--space-sm);text-align:center;"><input type="number" inputmode="decimal" step="' + gasInputStep(capUnit) + '" min="0" class="form-control lib-gas-input" data-field="' + g.field + '" value="' + escapeHtml(String(val)) + '" style="width:100px;text-align:center;font-size:13px;" oninput="' + onChangeCallback + '"></td>';
        html += '<td style="text-align:center;padding: var(--space-sm) var(--space-sm);" data-gasstatus="' + escapeHtml(g.field) + '"' + (_ids ? ' id="lib-gas-status-' + g.field + '"' : '') + '>—</td>';
        html += '</tr>';
    });
    html += '</tbody></table>';
    el.innerHTML = _libUnitPickerHTML(containerId, profile) + html;
    // [3.1.0] Cada casilla recuerda su gas, para que cambiar la unidad la relea sin repintar
    // (repintar borraría las notas que Liberación agrega arriba de la tabla).
    profile.gases.forEach(function(g) {
        var inp = el.querySelector('.lib-gas-input[data-field="' + g.field + '"]');
        if (inp) inp._libGas = g;
    });
    if (existingValues && Object.keys(existingValues).length > 0) _libUpdateGasStatuses(profile, containerId);
}

/** [3.25.0] Fila / celda de estado de un gas dentro de SU tabla. */
function _libGasRowEl(containerId, field) {
    var box = document.getElementById(containerId);
    return box ? box.querySelector('[data-gasrow="' + field + '"]') : null;
}
function _libGasStatusEl(containerId, field) {
    var box = document.getElementById(containerId);
    return box ? box.querySelector('[data-gasstatus="' + field + '"]') : null;
}

function _libUpdateGasStatuses(profile, containerId) {
    var allPass = true;
    var anyValue = false;
    profile.gases.forEach(function(g) {
        var input = document.querySelector('#' + containerId + ' .lib-gas-input[data-field="' + g.field + '"]');
        var statusEl = _libGasStatusEl(containerId, g.field);
        if (!input || !statusEl) return;
        // Se teclea en la unidad de captura, pero TODO lo que sigue (límite,
        // rangos de plausibilidad, economía de combustible) está en g.unit.
        var typed = _libNormalizeVal(input.value);
        var val = typed === null ? null : gasConvert(typed, _libCapUnitFor(g, containerId), g.unit);
        var row = _libGasRowEl(containerId, g.field);
        if (val === null) { statusEl.innerHTML = '<span style="color:var(--muted);">—</span>'; if (row) row.style.background = ''; if (g.limit !== null) allPass = false; return; }
        anyValue = true;
        var warn = _libValueImplausible(g.field, val);
        var warnHtml = warn ? '<div style="color:var(--warn-text);font-size: var(--fs-sm);font-weight:700;">⚠ Valor improbable</div>' : '';
        if (g.limit !== null && g.limit !== undefined) {
            var pass = val <= g.limit;
            if (!pass) allPass = false;
            var pctStr = _libPctOfLimitStr(val, g.limit);
            var pctHtml = pctStr ? '<span style="font-weight:600;font-size: var(--fs-sm);"> · ' + pctStr + '</span>' : '';
            statusEl.innerHTML = (pass
                ? '<span style="color:var(--ok-text);font-weight:700;">✓ PASA' + pctHtml + '</span>'
                : '<span style="color:var(--danger-text);font-weight:700;">✗ FALLA' + pctHtml + '</span>') + warnHtml;
            if (row) row.style.background = warn ? 'rgba(245,158,11,0.12)' : (pass ? 'rgba(16,185,129,0.05)' : 'rgba(239,68,68,0.07)');
        } else {
            var fe = g.field === 'CO2' ? _libFuelEconomyFromCO2(val, g.unit) : null;
            statusEl.innerHTML = (fe
                ? '<span style="color:var(--info-text);font-size: var(--fs-sm);">Registrado · ≈ ' + fe.l100.toFixed(1) + ' L/100 km · ' + fe.mpg.toFixed(1) + ' mpg</span>'
                : '<span style="color:var(--info-text);font-size: var(--fs-sm);">Registrado</span>') + warnHtml;
            if (row) row.style.background = warn ? 'rgba(245,158,11,0.12)' : '';
        }
    });
    return { allPass: allPass, anyValue: anyValue };
}

/**
 * LA frontera de conversión al LEER: devuelve SIEMPRE valores en g.unit (la
 * unidad del límite), pase lo que pase con la unidad de captura. Por eso ningún
 * consumidor aguas abajo (comparación, PDF, SPC, CoP) tuvo que cambiar.
 */
/** Resalta el botón de devolver cuando hay desacuerdo: es la salida del atasco. */
function _libHighlightReturnBtn(on) {
    var b = document.getElementById('return-releaser-btn');
    if (!b) return;
    b.classList.toggle('btn-primary', !!on);
    b.classList.toggle('btn-secondary', !on);
    b.style.boxShadow = on ? '0 0 0 3px rgba(245,158,11,0.35)' : '';
}

function _libCollectGasValues(profile, containerId) {
    var values = {};
    profile.gases.forEach(function(g) {
        var input = document.querySelector('#' + containerId + ' .lib-gas-input[data-field="' + g.field + '"]');
        if (!input) return;
        var typed = _libNormalizeVal(input.value);
        values[g.field] = typed === null ? null : gasConvert(typed, _libCapUnitFor(g, containerId), g.unit);
    });
    return values;
}

function libOnGasChange() {
    var vehicle = db.vehicles.find(function(v) { return v.id == activeVehicleId; });
    if (!vehicle) return;
    var regName = _libGetVehicleRegulation(vehicle);
    var profile = regName ? _libCaptureProfileFor(vehicle, regName) : null;
    if (!profile) return;
    _libUpdateGasStatuses(profile, 'lib-gas-entry-content');
    // [2.2.0] La misma regla que `submitToApproval` vuelve a verificar.
    var _rv = _libVerifyReleaseValues(profile, _libCollectGasValues(profile, 'lib-gas-entry-content'));
    // [3.25.0] Todo capturado y algo sobre el límite = una FALLA que se envía declarada.
    var _failOnly = !_rv.missing.length && _rv.failing.length > 0;
    libFailBoxSync(vehicle, _failOnly ? _rv.failing : []);
    var btn = document.getElementById('release-archive-btn');
    if (btn) {
        btn.textContent = _failOnly ? '📤 Enviar a aprobación como FALLA' : '📤 Enviar a aprobación';
        // [2.19.1] Quien no libera no puede enviar, falte lo que falte: el motivo es ESE. Antes
        // al Técnico se le decía "decide la falla de VETS", que no es su paso.
        if (_libRoleWhy()) { uiExplainDisabled(btn, _libRoleWhy()); return; }
        // [2.10.0] Deshabilitado CON motivo: tocarlo dice qué falta.
        uiExplainDisabled(btn, _rv.missing.length
            ? 'Captura ' + _rv.missing.join(', ') + ' para poder liberar.'
            : (_failOnly ? libFailDeclWhy(_rv.failing, _libFailDecl[vehicle.id]) : ''));
    }
}

/** [2.20.0] Motivo por el que aún no se aprueba por VETS ('' = nada pendiente). */
function _aprVetsWhy(vehicle) {
    var pend = (typeof vetsPendingDecisions === 'function' && typeof vetsPolicy === 'function')
        ? vetsPendingDecisions(vehicle && vehicle.testData && vehicle.testData.vets, vetsPolicy()) : [];
    if (!pend.length) return '';
    return 'Decide primero ' + (pend.length === 1 ? 'la falla' : 'las fallas') + ' de VETS: ' +
        pend.map(function(p) { return p.name; }).join(', ') + ' (botón "⏳ Decidir" justo arriba de este).';
}

/** [2.19.1] Motivo por el que ESTA sesión no envía a aprobación ('' = sí puede). */
function _libRoleWhy() {
    if (_cascadeCan('test.release')) return '';
    var quien = (typeof authRolesWith === 'function') ? authRolesWith('test.release').join(' o ') : 'el liberador';
    return 'Enviar a aprobación lo hace ' + quien + '. Lo que capturaste queda guardado; avísale al liberador.';
}

function libOnApproverGasChange() {
    var vehicle = db.vehicles.find(function(v) { return v.id == activeVehicleId; });
    if (!vehicle) return;
    // [2.2.0] Los gases del registro del liberador, no los del perfil de este equipo.
    var profile = _libGasProfileForVehicle(vehicle);
    if (!profile) return;
    _libUpdateGasStatuses(profile, 'appr-gas-entry-content');
    var approverValues = _libCollectGasValues(profile, 'appr-gas-entry-content');
    aprFamilyCheckSync(vehicle, approverValues);   // [3.25.0] aviso, no bloquea
    var liberadorValues = (vehicle.testData && vehicle.testData.gasResults && vehicle.testData.gasResults.liberador) ? vehicle.testData.gasResults.liberador.values : {};
    var matchStatus = document.getElementById('appr-match-status');
    var btn = document.getElementById('approve-archive-btn');
    if (!matchStatus || !btn) return;
    // [v23.2] La MISMA definición que usa `approveAndArchive` para decidir si deja
    // firmar. Antes esta comparación estaba escrita aquí y sólo aquí; teniendo dos
    // copias, la del botón y la del registro podían desincronizarse — y de hecho la
    // del registro ni siquiera existía (estampaba `true` a secas).
    var _v = _libVerifyApproverMatch(profile, approverValues, liberadorValues);
    var mismatches = _v.mismatches;
    var hasAllValues = _v.missing.length === 0;
    var mismatchFields = [];
    profile.gases.forEach(function(g) {
        if (mismatches.indexOf(g.label) !== -1) mismatchFields.push(g.field);
    });
    // Reset per-row mismatch cue (never reveals the liberador's value)
    profile.gases.forEach(function(g) {
        var row = _libGasRowEl('appr-gas-entry-content', g.field);
        if (row) row.style.boxShadow = '';
    });
    if (!hasAllValues || mismatches.length) aprFailBoxSync(vehicle, []);   // [3.25.0] se decide tras coincidir
    if (!hasAllValues) {
        matchStatus.style.display = 'none';
        uiExplainDisabled(btn, 'Captura todos los gases para compararlos con los del liberador.');
        _libMismatchAlarmKey = null;
        return;
    }
    matchStatus.style.display = 'block';
    if (mismatches.length === 0) {
        matchStatus.style.background = 'rgba(16,185,129,0.1)';
        matchStatus.style.border = '1px solid rgba(16,185,129,0.3)';
        matchStatus.style.color = tokenColor('--ok-text');
        matchStatus.innerHTML = '✓ Valores concordantes con el liberador';
        // [3.25.0] Coinciden y algo está sobre el límite: el aprobador decide qué es esa falla.
        var _apFail = _libVerifyReleaseValues(profile, approverValues).failing;
        aprFailBoxSync(vehicle, _apFail);
        uiExplainDisabled(btn, aprFailDecisionWhy(_apFail, _aprFailDecision[vehicle.id]) || _aprVetsWhy(vehicle));   // [2.20.0]
        // Coincidió: limpiar la alarma de desacuerdo (toast + Panel)
        _libMismatchAlarmKey = null;
        _libHighlightReturnBtn(false);
        if (vehicle.testData && vehicle.testData.gasResults && vehicle.testData.gasResults.mismatch) {
            delete vehicle.testData.gasResults.mismatch;
            // Debounced: corre mientras el aprobador teclea; la aprobación final persiste directo
            if (typeof _debouncedSaveDB === 'function') _debouncedSaveDB(); else saveDB();
            if (typeof pnUpdateBadges === 'function') pnUpdateBadges();
        }
    } else {
        mismatchFields.forEach(function(f) {
            var row = _libGasRowEl('appr-gas-entry-content', f);
            if (row) { row.style.background = 'rgba(239,68,68,0.12)'; row.style.boxShadow = 'inset 3px 0 0 #ef4444'; }
        });
        matchStatus.style.background = 'rgba(239,68,68,0.1)';
        matchStatus.style.border = '1px solid rgba(239,68,68,0.3)';
        matchStatus.style.color = tokenColor('--danger-text');
        matchStatus.innerHTML = '✗ Los valores de <strong>' + mismatches.join(', ') + '</strong> no coinciden (se compara con las cifras del valor más corto: mínimo 2, máximo 3 significativas). '
            + 'Verifique su lectura; si el error es del liberador, use <strong>↩️ Devolver al liberador</strong>.';
        _libHighlightReturnBtn(true);
        uiExplainDisabled(btn, 'Los valores de ' + mismatches.join(', ') + ' no coinciden con los del liberador. Revisa tu lectura o devuélvelo.');
        // Alarma: toast (una sola vez por episodio) + registro para alerta en Panel
        var alarmKey = vehicle.id + '|' + mismatches.join(',');
        if (_libMismatchAlarmKey !== alarmKey) {
            _libMismatchAlarmKey = alarmKey;
            if (typeof showToast === 'function') showToast('⚠️ Resultados no coinciden: ' + mismatches.join(', ') + '. Revise su lectura.', 'error');
            if (typeof shakeElement === 'function') shakeElement(matchStatus);
            if (!vehicle.testData) vehicle.testData = {};
            if (!vehicle.testData.gasResults) vehicle.testData.gasResults = {};
            var approverName = '';
            try { if (typeof authGetCurrentUser === 'function') { var u = authGetCurrentUser(); if (u && u.name) approverName = u.name; } } catch(e) {}
            vehicle.testData.gasResults.mismatch = { gases: mismatches.slice(), at: new Date().toISOString(), approver: approverName };
            if (typeof _debouncedSaveDB === 'function') _debouncedSaveDB(); else saveDB();
            if (typeof auditLog === 'function') auditLog('cop15', 'approval_mismatch', { type: 'vehicle', id: vehicle.id, label: vehicle.vin }, 'Desacuerdo liberador/aprobador en ' + mismatches.join(', '));
            if (typeof pnUpdateBadges === 'function') pnUpdateBadges();
        }
    }
}

// ─── Checklist de liberación (COP15-F05: objetos a retirar + evidencia) ───────
// Antes el PDF imprimía estas dos tablas con la columna de Confirmación VACÍA:
// el dato no se capturaba en ningún lado. Se capturan en Liberación y lo que la
// app ya sabe se resuelve solo. NUNCA se autollena un "Retirado" o "Adjunto":
// eso lo afirma el liberador con su firma debajo.
//
// Valor guardado por fila: 'ok' | 'na'  (vehicle.testData.releaseChecklist)
var RELEASE_CHECKLIST = {
    objects: [
        { key: 'kds',    label: 'KDS con VCI' },
        { key: 'cardaq', label: 'CARDAQ' },
        { key: 'remote', label: 'Control Remoto' },
        { key: 'radio',  label: 'Radio' },
        { key: 'gsi',    label: 'GSI' }
    ],
    docs: [
        { key: 'f05',   label: 'Hoja de Inspección COP15-F05 Completa', rule: 'f05' },
        { key: 'vets',  label: 'Reporte STARS VETS' },
        { key: 'obfcm', label: 'Reporte OBFCM (Solo Europa)', rule: 'europe' },
        { key: 'coast', label: 'Reporte Coast/Down Quick Check (Solo Europa)', rule: 'europe' },
        { key: 'f02',   label: 'Solicitud de Ensayo COP15-F02 (Solo Cert. MX)', rule: 'mexico' },
        { key: 'f03',   label: 'Cotización COP15-F03 (Solo Cert. MX)', rule: 'mexico' }
    ]
};
// Día en que el checklist empezó a capturarse. Las pruebas liberadas ANTES no
// tuvieron dónde registrarlo, así que para ellas las filas sin respuesta se asientan
// solas (decisión explícita del laboratorio, para no dejar el F05 histórico en
// blanco). Se DERIVA al leer, nunca se escribe en el vehículo: lo que se corrija a
// mano en Historial → 📝 Completar manda sobre esto, y el PDF lo declara.
var RELEASE_CHECKLIST_SINCE = '2026-09-22';

/**
 * ¿Este vehículo se liberó antes de que existiera el checklist (y el SOC de prueba)?
 * [3.2.1] Cuenta la fecha MÁS ANTIGUA entre la prueba, la firma del liberador y el
 * archivado. Antes solo miraba la firma (o el archivado), y las dos se mueven en un
 * llenado retroactivo: la firma capturada en Historial → 📝 Completar lleva la fecha
 * de HOY (`retro: true`) y una prueba de febrero archivada en octubre dejaba de
 * contar como anterior — el F05 salía con el checklist en blanco. Una firma `retro`
 * no fecha la liberación y no se usa. Solo aplica a lo ya liberado: un vehículo en
 * Liberación nunca se asienta solo, aunque su prueba sea anterior.
 */
function releaseIsBeforeChecklist(vehicle) {
    if (!vehicle) return false;
    if (['archived', 'pending-approval'].indexOf(vehicle.status) === -1) return false;
    var td = vehicle.testData || {};
    var rs = td.signatures && td.signatures.releaser;
    var refs = [td.testDatetime, (rs && !rs.retro) ? rs.signedAt : null, vehicle.archivedAt];
    var first = '';
    refs.forEach(function(ref) {
        if (!ref) return;
        var d = new Date(ref);
        if (isNaN(d.getTime())) return;
        var day = localDateStr(d);
        if (!first || day < first) first = day;
    });
    if (!first) return vehicle.status === 'archived'; // archivado muy viejo, sin fechas
    return first < RELEASE_CHECKLIST_SINCE;
}

// [3.9.1] Revisiones del formato COP15-F05 registradas en el sistema de gestión, de la
// más vieja a la más nueva. Una hoja lleva la revisión VIGENTE el día en que se llenó, no
// la de hoy: una prueba de marzo de 2026 se hizo con la Rev 7 y su F05 no debe decir 8.
// Entre la 7 y la 8 solo cambió el encabezado (la plantilla Rev 7 la generaba esta misma
// app). Una revisión nueva = una entrada al final, con el día en que entra en vigor.
var F05_REVISIONS = [
    { rev: '7', since: '2025-11-28', emission: '28-11-2025' },
    { rev: '8', since: '2026-05-04', emission: '04-05-2026' }
];

/**
 * [3.9.1] Día ('AAAA-MM-DD') con que se elige la revisión del F05 de un vehículo: el MÁS
 * ANTIGUO de los que tiene la hoja (recepción, preacondicionamiento, prueba, firma del
 * liberador, archivado) — la hoja se empieza a llenar en la recepción. Una firma `retro`
 * (capturada en Completar) lleva el día de la captura y no cuenta. Sin ninguna fecha, ''.
 */
function f05RefDay(vehicle) {
    var td = (vehicle && vehicle.testData) || {};
    var rs = td.signatures && td.signatures.releaser;
    var refs = [td.datetime, td.preconditioning && td.preconditioning.datetime, td.testDatetime,
                (rs && !rs.retro) ? rs.signedAt : null, vehicle && vehicle.archivedAt];
    var first = '';
    refs.forEach(function(ref) {
        if (!ref) return;
        var d = new Date(ref);
        if (isNaN(d.getTime())) return;
        var day = localDateStr(d);
        if (!first || day < first) first = day;
    });
    return first;
}

/**
 * [3.9.1] LA definición de qué revisión del F05 imprime una hoja. PURA. `day` vacío =
 * hoy (la vigente). Antes de la primera revisión registrada se usa la más vieja que se
 * conoce: no se inventa una revisión que no está en la lista.
 */
function f05RevisionFor(day, list, today) {
    list = list || F05_REVISIONS;
    var d = day || today || localDateStr(new Date());
    var pick = list[0];
    list.forEach(function(r) { if (r.since <= d) pick = r; });
    return pick;
}

var RELEASE_CHECKLIST_TEXT = {
    objects: { ok: 'Retirado', na: 'No se instaló' },
    docs:    { ok: 'Adjunto',  na: 'No aplica' }
};

/**
 * LA definición del estado del checklist de liberación de un vehículo. PURA
 * respecto al DOM. Cada fila: {key, label, value:'ok'|'na'|'', auto, reason}.
 * `auto` = lo resolvió la app y no se edita:
 *   - "Solo Europa" fuera de Europa → No aplica.
 *   - "Solo Cert. MX" fuera de México → No aplica. En México se elige a mano:
 *     región MEXICO no implica certificación (la mayoría son CoP).
 *   - Hoja F05 completa → la decide validatePdfCompleteness (sin contar gases y
 *     firmas, que tienen su propio candado), nunca el técnico.
 */
function releaseChecklistRows(vehicle) {
    var saved = (vehicle && vehicle.testData && vehicle.testData.releaseChecklist) || {};
    var region = String((vehicle && vehicle.config && (vehicle.config['REGION'] || vehicle.config.rgn)) || '').trim().toUpperCase();
    var isEu = typeof homoIsEurope === 'function' ? homoIsEurope(region) : (region === 'EUROPE' || region === 'EUROPA');
    var isMx = region === 'MEXICO' || region === 'MÉXICO';
    var legacy = releaseIsBeforeChecklist(vehicle);
    var anyLegacy = false;
    function build(group) {
        var store = saved[group] || {};
        return RELEASE_CHECKLIST[group].map(function(it) {
            var row = { key: it.key, label: it.label, value: store[it.key] || '', auto: false, reason: '' };
            if (it.rule === 'europe' && !isEu) { row.value = 'na'; row.auto = true; row.reason = 'Región ' + (region || 'sin dato') + ' (no Europa)'; }
            else if (it.rule === 'mexico' && !isMx) { row.value = 'na'; row.auto = true; row.reason = 'Región ' + (region || 'sin dato') + ' (no México)'; }
            else if (it.rule === 'f05' && typeof validatePdfCompleteness === 'function') {
                // "Completa" = NINGÚN pendiente, firmas y gases incluidos. Mientras solo
                // falten gases/firmas (que tienen su propio candado y llegan al enviar
                // y al aprobar) la fila no bloquea el envío, pero tampoco dice Completa.
                var comp = validatePdfCompleteness(vehicle);
                var faltanForm = comp.missing.filter(function(m) { return m.section !== 'Firmas' && m.section !== 'Resultados de Emisiones'; }).length;
                row.auto = true;
                row.value = comp.missing.length ? '' : 'ok';
                row.okText = 'Completa';
                row.blocking = faltanForm > 0;
                row.reason = faltanForm ? 'Faltan ' + faltanForm + ' campos en Operación'
                    : comp.missing.length ? 'Se marca Completa al quedar firmas y resultados'
                    : 'Sin campos pendientes';
            }
            else if (!row.value && legacy) {
                // Prueba anterior al checklist: se asienta sola. "Solo Cert. MX" en México
                // queda No aplica (esas pruebas eran CoP, no certificación).
                row.value = it.rule === 'mexico' ? 'na' : 'ok';
                row.legacy = true;
                row.reason = 'Asentado automáticamente (prueba anterior al ' + RELEASE_CHECKLIST_SINCE + ')';
                anyLegacy = true;
            }
            return row;
        });
    }
    var objects = build('objects'), docs = build('docs');
    // La fila F05 solo cuenta como faltante por campos de formulario (ver arriba).
    var missing = objects.concat(docs).filter(function(r) { return !r.value && r.blocking !== false; });
    return { objects: objects, docs: docs, missing: missing, legacy: anyLegacy };
}

function releaseChecklistSet(group, key, val) {
    // [2.19.0] Lo llena quien retiró los objetos (Técnico o Especialista también); lo
    // CONFIRMA el liberador: su firma al enviar a aprobación congela el checklist en la
    // línea de tiempo. Enviar sigue siendo test.release.
    if (!_cascadeGate('test.checklist', 'llenar el checklist de liberación')) return;
    var vehicle = db.vehicles.find(function(v) { return v.id == activeVehicleId; });
    // Un toque que no registra nada tiene que decir por qué: si no, el botón "no sirve".
    if (!vehicle) { showToast('No hay un vehículo abierto en Liberación. Elígelo de nuevo en la lista.', 'warning'); return; }
    if (vehicle.status !== 'ready-release') {
        showToast('Este vehículo ya no está en «Listo para liberación» (ahora: ' + ((CONFIG.statusLabels && CONFIG.statusLabels[vehicle.status]) || vehicle.status) + '). Recarga la lista.', 'warning');
        return;
    }
    if (!RELEASE_CHECKLIST[group]) return;
    if (!vehicle.testData) vehicle.testData = {};
    var cl = vehicle.testData.releaseChecklist || (vehicle.testData.releaseChecklist = {});
    var st = cl[group] || (cl[group] = {});
    var keys = key === '*' ? RELEASE_CHECKLIST[group].map(function(it) { return it.key; }) : [key];
    keys.forEach(function(k) {
        if (st[k] === val && key !== '*') delete st[k]; // tocar la opción ya elegida la quita
        else st[k] = val;
    });
    cl.by = (typeof authGetCurrentUserName === 'function') ? authGetCurrentUserName('') : '';
    cl.at = new Date().toISOString();
    saveDB();
    if (typeof auditLog === 'function') {
        auditLog('cop15', 'checklist_liberacion', { type: 'vehicle', id: vehicle.id, label: vehicle.vin },
            (group === 'objects' ? 'Objetos' : 'Evidencia') + ' · ' + (key === '*' ? 'todos' : key) + ' → ' + (st[key === '*' ? keys[0] : key] || 'sin marcar'));
    }
    releaseChecklistRender(vehicle);
}

function releaseChecklistRender(vehicle) {
    var host = document.getElementById('lib-checklist-content');
    var card = document.getElementById('lib-checklist-card');
    if (!host || !card) return;
    if (!vehicle || !isEmissionsPurpose(vehicle.purpose)) { card.style.display = 'none'; return; }
    card.style.display = 'block';
    var st = releaseChecklistRows(vehicle);
    function rowHTML(group, r) {
        var txt = RELEASE_CHECKLIST_TEXT[group];
        var right;
        if (r.auto) {
            right = '<span class="relcl-auto relcl-' + (r.value || 'pending') + '">' +
                (r.value ? escapeHtml((r.value === 'ok' && r.okText) || txt[r.value]) : (r.blocking === false ? '⏳ Al firmar' : '⚠️ Pendiente')) + '</span>';
        } else {
            right = ['ok', 'na'].map(function(v) {
                return '<button type="button" class="relcl-opt' + (r.value === v ? ' is-on relcl-' + v : '') + '" ' +
                    'aria-pressed="' + (r.value === v) + '" ' +
                    'onclick="releaseChecklistSet(\'' + group + '\',\'' + r.key + '\',\'' + v + '\')">' +
                    (v === 'ok' ? '✔ ' : '— ') + escapeHtml(txt[v]) + '</button>';
            }).join('');
        }
        return '<div class="relcl-row' + (r.value || r.blocking === false ? '' : ' is-missing') + '">' +
            '<div class="relcl-label">' + escapeHtml(r.label) +
            (r.auto ? '<small>Automático · ' + escapeHtml(r.reason) + '</small>' : '') + '</div>' +
            '<div class="relcl-opts">' + right + '</div></div>';
    }
    var html = '';
    html += '<div class="relcl-group"><div class="relcl-head"><b>Objetos a retirar del vehículo</b>' +
        '<button type="button" class="relcl-all" onclick="releaseChecklistSet(\'objects\',\'*\',\'ok\')">✔ Todo retirado</button></div>' +
        st.objects.map(function(r) { return rowHTML('objects', r); }).join('') + '</div>';
    html += '<div class="relcl-group"><div class="relcl-head"><b>Evidencia documental</b></div>' +
        st.docs.map(function(r) { return rowHTML('docs', r); }).join('') + '</div>';
    html += '<div class="relcl-foot">' + (st.missing.length
        ? '⚠️ Faltan <b>' + st.missing.length + '</b> confirmaciones para enviar a aprobación.'
        : '✅ Checklist completo — se imprime en el PDF COP15-F05.') + '</div>';
    // [2.19.0] Quién lo marcó y quién lo confirma: el liberador, con su firma al enviar.
    var _clSaved = (vehicle.testData && vehicle.testData.releaseChecklist) || {};
    if (_clSaved.by || !_cascadeCan('test.release')) {
        html += '<div class="relcl-who u-muted">' +
            (_clSaved.by ? 'Última marca: ' + escapeHtml(_clSaved.by) + (_clSaved.at ? ' · ' + escapeHtml(new Date(_clSaved.at).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' })) : '') + '. ' : '') +
            'El liberador lo confirma con su firma al enviar a aprobación.</div>';
    }
    host.innerHTML = html;
}

function loadRelease() {
    activeVehicleId = document.getElementById('releaseVehSelect').value;
    var content = document.getElementById('lib-content');
    if (!activeVehicleId) { content.style.display = 'none'; return; }
    var vehicle = db.vehicles.find(function(v) { return v.id == activeVehicleId; });
    if (!vehicle) {
        activeVehicleId = null;
        document.getElementById('releaseVehSelect').value = '';
        content.style.display = 'none';
        showToast('Ese vehículo ya no está disponible. Se actualizó la lista.', 'warning');
        refreshAllLists();
        return;
    }

    if (vehicle.status !== 'ready-release') {
        showToast('Este vehículo aún no está "Listo para Liberación".', 'warning');
        document.getElementById('releaseVehSelect').value = '';
        content.style.display = 'none';
        return;
    }
    content.style.display = 'block';
    // [3.25.0] Cada vehículo arranca sin la tarjeta de falla y con el botón de siempre.
    libFailBoxSync(null);
    (function() { var b = document.getElementById('release-archive-btn'); if (b) b.textContent = '📤 Enviar a aprobación'; })();
    _cascadeRoleNote('lib-role-note', 'test.release', 'liberar');
    // [2.18.0] Quien no libera pero sí adjunta VETS: que lo sepa aquí mismo.
    (function() {
        var rn = document.getElementById('lib-role-note');
        if (!rn || rn.style.display === 'none') return;
        var puede = [];
        if (_cascadeCan('test.vets')) puede.push('adjuntar la prueba de VETS');
        if (_cascadeCan('test.checklist')) puede.push('llenar el checklist de liberación');   // [2.19.0]
        if (puede.length) rn.innerHTML += ' Sí puedes ' + puede.join(' y ') + '.';
    })();
    var _relInfoEl = document.getElementById('releaseInfo');
    _relInfoEl.innerHTML =
        '📋 <strong>VIN:</strong> ' + escapeHtml(vehicle.vin) + ' | <strong>Config:</strong> ' + escapeHtml(vehicle.configCode) +
        (typeof fbVehChipHTML === 'function' ? ' ' + fbVehChipHTML(vehicle) : '') +
        (typeof fbPresenceChipHTML === 'function' ? ' ' + fbPresenceChipHTML('veh:' + vehicle.id, { here: true, screen: 'Liberación' }) : '');

    // Indicador de completitud del PDF: campos de formulario faltantes (gases y firmas tienen su propio candado).
    var _relComp = validatePdfCompleteness(vehicle);
    var _relBlockers = _relComp.missing.filter(function(m) { return m.section !== 'Firmas' && m.section !== 'Resultados de Emisiones'; });
    if (_relBlockers.length > 0 && _relInfoEl) {
        var _secs = {};
        _relBlockers.forEach(function(m) { (_secs[m.section] = _secs[m.section] || []).push(m.label); });
        var _bh = '<div style="margin-top: var(--space-sm);background:rgba(245,158,11,0.12);border:1px solid rgba(245,158,11,0.35);border-radius: var(--radius-xl);padding: var(--space-sm) var(--space-md);font-size:12px;color:#b45309;">⚠️ Faltan <strong>' + _relBlockers.length + '</strong> campos para un PDF completo: ';
        _bh += Object.keys(_secs).map(function(s) { return s + ' (' + _secs[s].length + ')'; }).join(', ');
        _bh += '. Complétalos en la pestaña Operación antes de liberar.</div>';
        _relInfoEl.innerHTML += _bh;
    }

    var testData = vehicle.testData || {};
    var isEm = isEmissionsPurpose(vehicle.purpose);

    if (!isEm) {
        var s = testData.simple || {};
        document.getElementById('testSummary').innerHTML =
            '<div style="background:var(--surface-alt);padding: var(--space-lg);border-radius: var(--radius-xl);">' +
            '<strong>Propósito:</strong> ' + escapeHtml(vehicle.purpose) + '<br>' +
            '<strong>Operador:</strong> ' + escapeHtml(s.operator || 'N/A') + '<br>' +
            '<strong>Fecha/Hora:</strong> ' + escapeHtml(s.datetime || 'N/A') + '<br>' +
            (isTrainingPurpose(vehicle.purpose) ? trainingSummaryHTML(s.training) : '') +
            masterGasSummaryHTML(s.master) +   // [3.25.0]
            '<strong>Notas:</strong> ' + (s.notes ? escapeHtml(s.notes) : '<em>Sin notas</em>') +
            '</div>';
        document.getElementById('lib-gas-entry-card').style.display = 'none';
        uiExplainDisabled(document.getElementById('release-archive-btn'), _libRoleWhy());
        if (typeof vetsRenderActionNote === 'function') vetsRenderActionNote(vehicle);   // [2.19.1]
        releaseChecklistRender(vehicle);
        _renderUsedCylinders(vehicle);
        renderTimeline(vehicle);
        return;
    }

    document.getElementById('testSummary').innerHTML =
        '<div style="background:var(--surface-alt);padding: var(--space-lg);border-radius: var(--radius-xl);">' +
        (testData.odometer ? '<strong>Odómetro:</strong> ' + testData.odometer + ' km<br>' : '') +
        (testData.targetA ? '<strong>Target A:</strong> ' + testData.targetA + ' lbs<br>' : '') +
        (testData.operator ? '<strong>Operador:</strong> ' + escapeHtml(testData.operator) + '<br>' : '') +
        '</div>';

    var regName = _libGetVehicleRegulation(vehicle);
    var profile = regName ? _libCaptureProfileFor(vehicle, regName) : null;
    var gasCard = document.getElementById('lib-gas-entry-card');
    var btn = document.getElementById('release-archive-btn');

    if (!profile) {
        // [v17.10] Antes esto era un callejón sin salida: el único camino era irse a
        // Datos → Regulaciones. Ahora el liberador elige aquí mismo contra qué norma
        // comparar (típico de altas manuales, donde "Regulación" trae la transmisión
        // o "N/A"). La elección se guarda en el vehículo y queda auditada.
        gasCard.style.display = 'block';
        document.getElementById('lib-gas-entry-content').innerHTML =
            '<div style="padding: var(--space-lg);background:#fef3c7;border:1px solid #fde68a;border-radius: var(--radius-xl);color:#92400e;">' +
            '<div style="font-size:13px;margin-bottom: var(--space-md);">⚠️ <strong>' + escapeHtml(regName || 'Sin regulación') + '</strong> no es una regulación con límites configurados' +
            (regName ? ' (así quedó registrada en el alta de este vehículo).' : '.') +
            '<br><strong>Elige contra qué regulación comparar los gases</strong> para poder liberar.</div>' +
            _libRegPickerControlsHTML(vehicle, '') +
            '</div>';
        uiExplainDisabled(btn, _libRoleWhy() || 'Elige contra qué regulación comparar los gases para poder liberar.');
    } else {
        gasCard.style.display = 'block';
        var existing = (testData.gasResults && testData.gasResults.liberador) ? testData.gasResults.liberador.values : {};
        // [2.5.0] Sin captura del liberador pero con prueba VETS adjunta: se precarga
        // con los valores de VETS (siguen siendo editables; se firman como siempre).
        if ((!existing || !Object.keys(existing).length) && typeof vetsGasValuesFor === 'function') {
            existing = vetsGasValuesFor(vehicle, profile) || existing;
        }
        _libRenderGasEntry('lib-gas-entry-content', profile, existing, 'libOnGasChange()');
        var _gasEl = document.getElementById('lib-gas-entry-content');
        if (_gasEl) _gasEl.insertAdjacentHTML('afterbegin', _libRegBasisHTML(vehicle, regName));
        // [2.8.0] Con qué flujo se aprobará (revisión dirigida solo con sello + VETS).
        if (_gasEl && typeof reviewReleaseNoteHTML === 'function') { var _rn = reviewReleaseNoteHTML(vehicle); if (_rn) _gasEl.insertAdjacentHTML('afterbegin', _rn); }
        // [2.7.0] Este equipo no juzga con los límites publicados por el laboratorio.
        if (_gasEl && typeof pnRegMismatchHTML === 'function') { var _rm = pnRegMismatchHTML(); if (_rm) _gasEl.insertAdjacentHTML('afterbegin', _rm); }
        // Si el aprobador lo devolvió, el liberador tiene que ver POR QUÉ antes de
        // volver a teclear — si no, repite el mismo error.
        if (_gasEl && vehicle.pendingReturn) {
            var _pr = vehicle.pendingReturn;
            var _n = Array.isArray(vehicle.returnHistory) ? vehicle.returnHistory.length : 1;
            _gasEl.insertAdjacentHTML('afterbegin',
                '<div style="padding: var(--space-md) var(--space-md);margin-bottom: var(--space-md);background:rgba(245,158,11,0.12);border:1px solid rgba(245,158,11,0.4);border-radius: var(--radius-xl);font-size:13px;line-height:1.55;">'
                + '<b>↩️ El aprobador devolvió esta prueba</b>'
                + (_n > 1 ? ' <span style="color:var(--muted);">(devolución ' + _n + ')</span>' : '')
                + '<div style="margin-top: var(--space-xs);">' + escapeHtml(_pr.reason || '') + '</div>'
                + '<div style="margin-top: var(--space-xs);font-size:11px;color:var(--muted);">'
                + escapeHtml(_pr.by || 'Aprobador') + ' · ' + new Date(_pr.at).toLocaleString('es-MX') + '</div>'
                + '<div style="margin-top: var(--space-sm);font-size:12px;">Vuelve a leer los valores <b>del reporte del banco</b> y firma otra vez.</div>'
                + '</div>');
        }
        libOnGasChange();
    }

    if (typeof vetsRenderLibStatus === 'function') vetsRenderLibStatus(vehicle);
    releaseChecklistRender(vehicle);
    _renderUsedCylinders(vehicle);
    renderTimeline(vehicle);
    if (typeof cascadeInjectTooltips === 'function') cascadeInjectTooltips();
}

function loadApproval() {
    activeVehicleId = document.getElementById('approvalVehSelect').value;
    var content = document.getElementById('appr-content');
    if (!activeVehicleId) { content.style.display = 'none'; return; }
    var vehicle = db.vehicles.find(function(v) { return v.id == activeVehicleId; });
    if (!vehicle || vehicle.status !== 'pending-approval') {
        content.style.display = 'none'; return;
    }
    content.style.display = 'block';
    aprFailBoxSync(null);   // [3.25.0]
    if (typeof aprFamilyCheckSync === 'function') aprFamilyCheckSync(null);
    _cascadeRoleNote('appr-role-note', 'test.approve', 'aprobar');
    if (typeof vetsRenderApprovalNote === 'function') vetsRenderApprovalNote(vehicle);   // [2.20.0]
    document.getElementById('approvalInfo').innerHTML =
        '📋 <strong>VIN:</strong> ' + escapeHtml(vehicle.vin) + ' | <strong>Regulación:</strong> ' + escapeHtml(_libJudgedRegulation(vehicle) || 'N/A') +
        (typeof normaWhyHTML === 'function' ? ' ' + normaWhyHTML(_libJudgedRegulation(vehicle), '¿Por qué?') : '') +   // [3.21.0]
        (typeof fbVehChipHTML === 'function' ? ' ' + fbVehChipHTML(vehicle) : '') +
        (typeof fbPresenceChipHTML === 'function' ? ' ' + fbPresenceChipHTML('veh:' + vehicle.id, { here: true, screen: 'Aprobación' }) : '') +
        // [v17.10] Si el liberador eligió a mano contra qué comparar, el aprobador tiene
        // que verlo: está verificando contra esa norma, no contra la del alta.
        (vehicle.regulationOverride && vehicle.regulationOverride.name
            ? '<div style="margin-top: var(--space-sm);font-size:12px;color:#1e3a8a;">⚖️ Regulación de comparación elegida por el liberador' +
              (vehicle.regulationOverride.by ? ' (' + escapeHtml(vehicle.regulationOverride.by) + ')' : '') +
              (_libGetCatalogRegulation(vehicle) ? '; en el alta quedó "' + escapeHtml(_libGetCatalogRegulation(vehicle)) + '"' : '') + '.</div>'
            : '');

    var testData = vehicle.testData || {};
    var isEm = isEmissionsPurpose(vehicle.purpose);
    document.getElementById('approvalSummary').innerHTML =
        '<div style="background:var(--surface-alt);padding: var(--space-lg);border-radius: var(--radius-xl);">' +
        (testData.odometer ? '<strong>Odómetro:</strong> ' + testData.odometer + ' km<br>' : '') +
        '<strong>Propósito:</strong> ' + escapeHtml(vehicle.purpose) + '<br>' +
        (testData.operator ? '<strong>Operador:</strong> ' + escapeHtml(testData.operator) + '<br>' : '') +
        (isTrainingPurpose(vehicle.purpose)   // [3.9.0]
            ? '<strong>Fecha de la prueba:</strong> ' + escapeHtml((testData.simple && testData.simple.datetime) || 'N/A') + '<br>' +
              trainingSummaryHTML(testData.simple && testData.simple.training)
            : '') +
        (!isEm ? masterGasSummaryHTML(testData.simple && testData.simple.master) : '') +   // [3.25.0]
        '</div>';

    var regName = _libGetVehicleRegulation(vehicle);
    // [2.2.0] Los gases que se verifican son los del registro del liberador (perfil
    // congelado al enviar), no los del perfil que tenga ESTE equipo.
    var profile = isEm ? _libGasProfileForVehicle(vehicle) : null;
    var btn = document.getElementById('approve-archive-btn');
    var matchDiv = document.getElementById('appr-match-status');
    if (matchDiv) matchDiv.style.display = 'none';

    if (!isEm) {
        document.getElementById('appr-gas-entry-content').innerHTML =
            '<p style="color:var(--muted);font-size:12px;">Este vehículo no requiere verificación de gases.</p>';
        uiExplainDisabled(btn, '');
        return;
    }
    if (!profile) {
        // [2.2.0] Antes esto HABILITABA el botón: una prueba de emisiones se aprobaba
        // sin doble ciego si este equipo no tenía el perfil. Ahora se detiene.
        document.getElementById('appr-gas-entry-content').innerHTML =
            '<div style="padding: var(--space-md);background:#fef3c7;border:1px solid #fde68a;border-radius: var(--radius-xl);color:#92400e;font-size:12px;">' +
            '⚠️ Esta prueba de emisiones llegó sin resultados de gases y la regulación (<strong>' + escapeHtml(regName || 'sin dato') + '</strong>) ' +
            'no tiene perfil de límites. No se puede aprobar así: usa <strong>Devolver al liberador</strong> para que elija la regulación y capture los gases.</div>';
        uiExplainDisabled(btn, 'Esta prueba no tiene perfil de límites: devuélvela al liberador para que elija la regulación.');
        return;
    }

    // [2.8.0] Revisión dirigida (vehículo sellado en el Alta + archivo de VETS): el
    // aprobador no reteclea; revisa cinco bloques. Si no, el doble ciego de siempre.
    var _flow = (typeof reviewFlowFor === 'function') ? reviewFlowFor(vehicle) : 'doble-ciego';
    var _apTitle = document.getElementById('appr-card-title'), _apHint = document.getElementById('appr-card-hint');
    var _apNote = document.getElementById('appr-panel-note');
    if (_apNote) _apNote.innerHTML = _flow === 'dirigida'
        ? '✅ <strong>Aprobador:</strong> este vehículo va con <strong>revisión dirigida</strong>: revisa los cinco bloques; no se reteclean valores.'
        : '✅ <strong>Aprobador:</strong> ingresa tus propias lecturas. No verás las del liberador; el sistema confirma si coinciden.';
    if (_flow === 'dirigida' && typeof reviewRenderApproval === 'function') {
        if (_apTitle) _apTitle.textContent = '🧭 Revisión del aprobador';
        if (_apHint) _apHint.innerHTML = 'Revisa que la prueba sea válida y el resultado correcto. <strong>No se reteclean valores</strong>: se comparan contra el archivo de VETS, la homologación y los límites.';
        reviewRenderApproval(vehicle);
        return;
    }
    if (_apTitle) _apTitle.textContent = '⚗️ Verificación de Aprobador';
    if (_apHint) _apHint.innerHTML = 'Ingresa los valores de gases que mediste. <strong>No se muestran los valores del liberador</strong> para garantizar la independencia.';
    _libRenderGasEntry('appr-gas-entry-content', profile, {}, 'libOnApproverGasChange()');
    if (profile.derived || profile.retiredIn) {
        var _apEl = document.getElementById('appr-gas-entry-content');
        if (_apEl) _apEl.insertAdjacentHTML('afterbegin',
            '<div style="font-size: var(--fs-sm);color:var(--muted);margin-bottom: var(--space-sm);">' +
            (profile.derived
                ? 'Se liberó sin perfil en este equipo: captura los mismos gases que el liberador; aquí no se juzgan límites.'
                : 'Se liberó con la definición anterior de ' + escapeHtml(profile.name) + ' (retirada en ' + escapeHtml(profile.retiredIn) + ').') +
            '</div>');
    }
    uiExplainDisabled(btn, 'Captura los gases para compararlos con los del liberador.');
    if (typeof cascadeInjectTooltips === 'function') cascadeInjectTooltips();
}

/**
 * [2.37.2] El vehículo VIVO de `db` al terminar de firmar. Una firma tarda segundos y en
 * ese tiempo el sync puede fusionar el vehículo; quien escribe al firmar parte de aquí,
 * nunca de la referencia que tomó al abrir la firma (#189: el envío a aprobación se
 * escribía en una copia suelta y había que liberar dos veces).
 * → {v} o {v:null, why} si ya no existe o cambió de estado (otro equipo lo movió).
 */
function cascadeVehicleAfterSign(ref, expectedStatus) {
    var id = ref && ref.id;
    var v = (db.vehicles || []).find(function(x) { return x && x.id == id; }) ||
            (ref && ref.vin ? (db.vehicles || []).find(function(x) { return x && x.vin === ref.vin; }) : null);
    if (!v) return { v: null, why: 'Este vehículo ya no está en este equipo (¿lo borró otra persona?). No se guardó nada.' };
    if (expectedStatus && v.status !== expectedStatus) {
        var lbl = (CONFIG.statusLabels && CONFIG.statusLabels[v.status]) || v.status;
        return { v: null, why: 'Mientras firmabas, este vehículo cambió a «' + lbl + '» desde otro equipo. No se guardó tu firma: revisa el vehículo.' };
    }
    return { v: v };
}

/**
 * [3.18.0] Corre `fn` solo si la nube confirma que nadie más movió el vehículo
 * (fbVehCloudGate, firebase-sync.js). Sin sync, sin red o sin respuesta en 6 s se sigue:
 * el trabajo sin red no se detiene y el choque, si lo hubo, lo resuelve la fusión.
 */
function _cascadeCloudGateThen(vehicle, expectedStatus, accion, fn, opts) {
    // Sin nada que revisar se sigue en el acto (síncrono, como antes de 3.18.0).
    if (typeof fbVehCloudGate !== 'function' || (typeof fbVehCloudGateNeeded === 'function' && !fbVehCloudGateNeeded(vehicle, opts))) { fn(); return; }
    var strict = !!(opts && opts.strict);
    fbVehCloudGate(vehicle, expectedStatus, accion, opts).then(function(ok) { if (ok) fn(); }, function() { if (!strict) fn(); });
}

/** Nombre para una persona de una ruta de un vehículo ("testData.odometer" → "Odómetro"). */
var VEHICLE_FIELD_PREFIXES = [
    ['testData.releaseChecklist', 'Checklist de liberación'], ['testData.gasResults', 'Resultados de gases'],
    ['testData.signatures', 'Firmas'], ['testData.vets', 'Prueba VETS'], ['testData.preconditioning', 'Preacondicionamiento'],
    ['testData.homolog', 'Ficha del ICMS'], ['homolog', 'Ficha del ICMS'], ['testData', 'Datos de la prueba']
];
function vehicleFieldLabel(path) {
    path = String(path || '');
    var listas = [typeof PDF_REQUIRED_FIELDS !== 'undefined' ? PDF_REQUIRED_FIELDS : [],
                  typeof SIMPLE_REQUIRED_FIELDS !== 'undefined' ? SIMPLE_REQUIRED_FIELDS : [],
                  typeof TRAINING_REQUIRED_FIELDS !== 'undefined' ? TRAINING_REQUIRED_FIELDS : []];
    for (var i = 0; i < listas.length; i++) {
        var f = listas[i].find(function(x) { return x && x.path === path; });
        if (f && f.label) return f.label;
    }
    if (path === 'status') return 'Estado';
    var cola = path.split('.').pop();
    for (var k = 0; k < VEHICLE_FIELD_PREFIXES.length; k++) {
        var pre = VEHICLE_FIELD_PREFIXES[k];
        if (path === pre[0] || path.indexOf(pre[0] + '.') === 0) return pre[1] + (path === pre[0] ? '' : ' · ' + cola);
    }
    return path;
}

/**
 * ¿Se puede volver a usar, con un toque, el valor que no quedó en esta ruta? PURA. Solo los
 * datos de captura: firmas, gases (doble ciego), VETS y la revisión tienen su propio flujo.
 */
function vehicleLostValueRestorable(path) {
    path = String(path || '');
    if (path.indexOf('testData.') !== 0) return false;
    return !/^testData\.(signatures|gasResults|vets|review)(\.|$)/.test(path);
}

/** [3.18.0] "Usar este valor": devuelve el valor de un cambio cruzado como una edición normal. */
function vehicleUseLostValue(vehicleId, entryTs, rowIdx) {
    var v = (db.vehicles || []).find(function(x) { return x && x.id == vehicleId; });
    var e = v && (v.timeline || []).find(function(x) { return x && x.timestamp === entryTs && x.data && x.data.conflict; });
    var row = e && (e.data.modified || [])[rowIdx];
    if (!row || !Object.prototype.hasOwnProperty.call(row, 'valor') || !vehicleLostValueRestorable(row.key)) {
        showToast('Ese valor ya no se puede recuperar desde aquí.', 'warning'); return;
    }
    if (_opIsReadOnlyStatus(v.status)) { showToast(_opReadOnlyMessage(v), 'warning', 9000); return; }
    if (!_cascadeGate('test.operate', 'volver a usar un valor')) return;
    var partes = row.key.split('.');
    var actual = partes.reduce(function(o, k) { return (o && typeof o === 'object') ? o[k] : undefined; }, v);
    showConfirmDialog({ title: '↩️ Usar este valor',
        message: (row.campo || row.key) + ': poner «' + _fbVehValTextSafe(row.valor) + '» (ahora: «' + _fbVehValTextSafe(actual) + '»).',
        type: 'info', confirmText: 'Usar este valor', cancelText: 'Cancelar' }).then(function(ok) {
        if (!ok) return;
        var vivo = (db.vehicles || []).find(function(x) { return x && x.id == vehicleId; });
        if (!vivo || _opIsReadOnlyStatus(vivo.status)) { showToast('El vehículo cambió de etapa: no se tocó nada.', 'warning'); return; }
        undoPush('cop15', 'Usar valor de un cambio cruzado: ' + (vivo.vin || ''));
        var o = vivo;
        for (var i = 0; i < partes.length - 1; i++) { if (!o[partes[i]] || typeof o[partes[i]] !== 'object') o[partes[i]] = {}; o = o[partes[i]]; }
        var antes = o[partes[partes.length - 1]];
        if (row.valor === null) delete o[partes[partes.length - 1]]; else o[partes[partes.length - 1]] = JSON.parse(JSON.stringify(row.valor));
        var who = (typeof authGetCurrentUserName === 'function') ? authGetCurrentUserName('') : '';
        vivo.timeline.push({ timestamp: new Date().toISOString(), user: who || 'Operador', action: 'Valor recuperado de un cambio cruzado',
            data: { modified: [{ campo: row.campo || row.key, key: row.key, antes: _fbVehValTextSafe(antes), despues: _fbVehValTextSafe(row.valor),
                                 razon: 'Se volvió a usar el valor que no había quedado' }] } });
        auditLog('cop15', 'valor_recuperado', { type: 'vehicle', id: vivo.id, label: vivo.vin }, (row.campo || row.key),
            { before: { valor: antes === undefined ? null : antes }, after: { valor: row.valor } });
        if (saveDB() === false) { showToast('⚠️ Sin espacio: no se guardó. Libera espacio en Datos → Sistema.', 'error'); return; }
        var gm = document.getElementById('globalModal'); if (gm) gm.remove();
        refreshAllLists();
        // Si está abierto en Operación: se repinta (o, con cambios sin guardar, la fusión a tres bandas lo respeta).
        try { cascadeOnRemoteVehicleChange(); } catch (x) {}
        showToast('Listo: «' + (row.campo || row.key) + '» quedó con el valor recuperado.', 'success');
        histShowTimelineModal(vivo.id);
    });
}
function _fbVehValTextSafe(v) { return (typeof _fbVehValText === 'function') ? _fbVehValText(v) : String(v); }

// ══════════════════════════════════════════════════════════════════════
// [3.25.0] UNA PRUEBA QUE FALLA SE REGISTRA
// ══════════════════════════════════════════════════════════════════════
// Antes un gas sobre el límite bloqueaba "Enviar a aprobación" y la única salida era
// "🔄 Repetir la prueba": la medición que falló no quedaba en ningún lado. Eso tiene
// dos costos: el muestreo del CoP solo veía ensayos que pasaban (veredicto optimista
// por construcción) y ante un auditor no había forma de mostrar las fallas.
//
// Ahora: el liberador ENVÍA la falla (confirma que releyó el reporte + qué observó);
// el aprobador, después del doble ciego, DECIDE:
//   · falla válida  → cuenta para CoP como cualquier ensayo (su valor entra al muestreo);
//   · prueba inválida → no cuenta (copTestUsable), queda con su causa en el historial.
// El retest es una alta nueva del mismo VIN: la prueba que falló nunca se borra.
//
// `vehicle.testData.failure` es EL registro: {verdict, cause, causeLabel, note, gases,
// by, byId, at, releaser:{note, by, at}}. Su ausencia = la prueba pasó.

var FAIL_NOTE_MIN = 5;
var FAIL_INVALID_CAUSES = [
    { id: 'equipo',        label: 'Falla o calibración del equipo de medición' },
    { id: 'procedimiento', label: 'Desviación del procedimiento (preacondicionamiento, reposo, ciclo)' },
    { id: 'muestreo',      label: 'Problema de muestreo o de bolsas' },
    { id: 'vehiculo',      label: 'Problema del vehículo ajeno a producción (fuga de escape, daño de transporte)' },
    { id: 'otro',          label: 'Otro (explícalo en la nota)' }
];

/** Etiqueta de una causa de prueba inválida. PURA. */
function failCauseLabel(id) {
    var c = FAIL_INVALID_CAUSES.filter(function(x) { return x.id === id; })[0];
    return c ? c.label : (id || '');
}

/** ¿Qué le falta al liberador para enviar una falla? '' = nada. PURA. decl = {confirmed, note}. */
function libFailDeclWhy(failing, decl) {
    if (!failing || !failing.length) return '';
    if (!decl || !decl.confirmed) return 'Confirma que releíste el reporte del banco: ' + failing.join(', ') + ' sobre el límite.';
    if (String(decl.note || '').trim().length < FAIL_NOTE_MIN) return 'Escribe qué observaste (al menos ' + FAIL_NOTE_MIN + ' caracteres).';
    return '';
}

/** ¿Qué le falta al aprobador para decidir una falla? '' = nada. PURA. d = {verdict, cause, note}. */
function aprFailDecisionWhy(failing, d) {
    if (!failing || !failing.length) return '';
    if (!d || (d.verdict !== 'valida' && d.verdict !== 'invalida')) {
        return 'El resultado está sobre el límite en ' + failing.join(', ') + ': decide si es una falla válida o una prueba inválida.';
    }
    if (d.verdict === 'invalida' && !FAIL_INVALID_CAUSES.some(function(c) { return c.id === d.cause; })) {
        return 'Elige la causa por la que la prueba es inválida.';
    }
    if (String(d.note || '').trim().length < FAIL_NOTE_MIN) return 'Escribe en qué te basas (al menos ' + FAIL_NOTE_MIN + ' caracteres).';
    return '';
}

/** El registro que se guarda en testData.failure. PURA (sin claves undefined: Firestore, 2.29.2). */
function failureRecord(failing, d, who, releaserDecl, nowIso) {
    var r = { verdict: d.verdict, note: String(d.note || '').trim(), gases: (failing || []).slice(),
              by: (who && who.name) || '', at: nowIso };
    if (who && who.id) r.byId = who.id;
    if (d.verdict === 'invalida') { r.cause = d.cause; r.causeLabel = failCauseLabel(d.cause); }
    if (releaserDecl && releaserDecl.note) {
        r.releaser = { note: releaserDecl.note, by: releaserDecl.by || '', at: releaserDecl.at || '' };
    }
    return r;
}

/** La falla registrada de un vehículo, o null. */
function vehicleFailure(v) {
    var f = v && v.testData && v.testData.failure;
    return (f && (f.verdict === 'valida' || f.verdict === 'invalida')) ? f : null;
}

/** Texto corto de la falla: '✗ Falla válida: NOx' / '⊘ Prueba inválida: …'. PURA. */
function vehicleFailureText(f) {
    if (!f) return '';
    var g = (f.gases || []).join(', ');
    return f.verdict === 'valida'
        ? '✗ Falla válida' + (g ? ': ' + g : '')
        : '⊘ Prueba inválida' + (f.causeLabel ? ' — ' + f.causeLabel : '') + (g ? ' (' + g + ' sobre el límite)' : '');
}

// ─── Liberación ─────────────────────────────────────────────────────────────
var _libFailDecl = {};   // {vehicleId: {confirmed, note}} mientras se libera (memoria)

/** Pinta (o esconde) la tarjeta "resultado sobre el límite" de Liberación. */
function libFailBoxSync(vehicle, failing) {
    var box = document.getElementById('lib-fail-box');
    if (!box) return;
    if (!vehicle || !failing || !failing.length) { box.style.display = 'none'; box.innerHTML = ''; box.dataset.key = ''; return; }
    var d = _libFailDecl[vehicle.id] = _libFailDecl[vehicle.id] || { confirmed: false, note: '' };
    var key = vehicle.id + '|' + failing.join(',');
    // Solo se repinta si cambió QUÉ falla: libOnGasChange corre en cada tecla y repintar
    // borraría lo que se está escribiendo.
    if (box.dataset.key !== key) {
        box.dataset.key = key;
        box.innerHTML =
            '<div class="fail-box" role="group" aria-labelledby="lib-fail-title">' +
            '<div class="fail-box-title" id="lib-fail-title">✗ Resultado sobre el límite: ' + escapeHtml(failing.join(', ')) + '</div>' +
            '<p class="fail-box-text">Si el reporte del banco dice esto, es una <b>FALLA</b> y se envía así: no se repite la prueba para borrarla. ' +
            'Quien aprueba decide si es una <b>falla válida</b> (cuenta para CoP) o una <b>prueba inválida</b> (no cuenta, con su causa).</p>' +
            '<label class="fail-box-check u-hit"><input type="checkbox" id="lib-fail-confirm" onchange="libFailDeclSet()"' + (d.confirmed ? ' checked' : '') + '> ' +
            'Releí el reporte del banco: el valor capturado es el medido.</label>' +
            '<label class="fail-box-lbl" for="lib-fail-note">Qué observaste</label>' +
            '<textarea id="lib-fail-note" rows="2" class="fail-box-note" oninput="libFailDeclSet()" ' +
            'placeholder="Ej.: el reporte de VETS dice lo mismo; el vehículo llegó con el testigo de motor encendido.">' + escapeHtml(d.note || '') + '</textarea>' +
            '</div>';
    }
    box.style.display = '';
}

/** Lee la tarjeta y actualiza el botón. */
function libFailDeclSet() {
    var vid = activeVehicleId;
    if (vid == null) return;
    var c = document.getElementById('lib-fail-confirm'), n = document.getElementById('lib-fail-note');
    _libFailDecl[vid] = { confirmed: !!(c && c.checked), note: n ? n.value : '' };
    libOnGasChange();
}

// ─── Aprobación ─────────────────────────────────────────────────────────────
var _aprFailDecision = {};   // {vehicleId: {verdict, cause, note}} mientras se aprueba (memoria)

/** Gases sobre el límite con estos valores (perfil congelado del liberador). */
function aprFailingFor(vehicle, values) {
    var prof = (typeof _libGasProfileForVehicle === 'function') ? _libGasProfileForVehicle(vehicle) : null;
    if (!prof || !prof.gases) return [];
    return _libVerifyReleaseValues(prof, values || {}).failing;
}

/** Motivo por el que aún no se aprueba por la falla ('' = nada pendiente). */
function aprFailWhyFor(vehicle, values) {
    return aprFailDecisionWhy(aprFailingFor(vehicle, values), _aprFailDecision[vehicle.id]);
}

/** Pinta (o esconde) la decisión de la falla en Aprobación. */
function aprFailBoxSync(vehicle, failing) {
    var box = document.getElementById('appr-fail-box');
    if (!box) return;
    if (!vehicle || !failing || !failing.length) { box.style.display = 'none'; box.innerHTML = ''; box.dataset.key = ''; return; }
    var d = _aprFailDecision[vehicle.id] = _aprFailDecision[vehicle.id] || { verdict: '', cause: '', note: '' };
    var key = vehicle.id + '|' + failing.join(',');
    if (box.dataset.key !== key) {
        box.dataset.key = key;
        var lib = (vehicle.testData && vehicle.testData.gasResults && vehicle.testData.gasResults.liberador) || {};
        var decl = lib.failDeclared;
        var opt = function(v, l) { return '<option value="' + v + '"' + (d.verdict === v ? ' selected' : '') + '>' + l + '</option>'; };
        box.innerHTML =
            '<div class="fail-box" role="group" aria-labelledby="appr-fail-title">' +
            '<div class="fail-box-title" id="appr-fail-title">✗ Resultado sobre el límite: ' + escapeHtml(failing.join(', ')) + ' — decide qué es</div>' +
            (decl && decl.note ? '<p class="fail-box-text">El liberador lo envió como falla' + (decl.by ? ' (' + escapeHtml(decl.by) + ')' : '') +
                ': «' + escapeHtml(decl.note) + '»</p>' : '') +
            '<ul class="fail-box-list">' +
            '<li><b>Falla válida:</b> la prueba se hizo bien y el vehículo emitió eso. Cuenta para CoP como cualquier ensayo y puede llevar a su familia a NO CONCORDANTE.</li>' +
            '<li><b>Prueba inválida:</b> algo de la prueba hizo que el resultado no represente al vehículo. No cuenta para CoP ni para el REQ; queda en el historial con su causa. Para repetirla, da de alta otra vez el mismo VIN.</li>' +
            '</ul>' +
            '<label class="fail-box-lbl" for="appr-fail-verdict">Decisión</label>' +
            '<select id="appr-fail-verdict" data-chips onchange="aprFailSet()">' +
            '<option value="">Seleccionar…</option>' + opt('valida', '✗ Falla válida') + opt('invalida', '⊘ Prueba inválida') + '</select>' +
            '<div id="appr-fail-cause-wrap"' + (d.verdict === 'invalida' ? '' : ' style="display:none;"') + '>' +
            '<label class="fail-box-lbl" for="appr-fail-cause">Causa</label>' +
            '<select id="appr-fail-cause" data-chips onchange="aprFailSet()"><option value="">Seleccionar…</option>' +
            FAIL_INVALID_CAUSES.map(function(c) { return '<option value="' + c.id + '"' + (d.cause === c.id ? ' selected' : '') + '>' + escapeHtml(c.label) + '</option>'; }).join('') +
            '</select></div>' +
            '<label class="fail-box-lbl" for="appr-fail-note">En qué te basas</label>' +
            '<textarea id="appr-fail-note" rows="2" class="fail-box-note" oninput="aprFailSet()" ' +
            'placeholder="Ej.: revisé el reporte de VETS y la calibración del analizador; la prueba es válida.">' + escapeHtml(d.note || '') + '</textarea>' +
            '</div>';
        if (typeof uiChipsEnhance === 'function') uiChipsEnhance(box);
    }
    box.style.display = '';
}

// ─── [3.25.0] Comparado con su familia (aviso, no bloquea) ─────────────────────
var _aprFamHist = null;   // {id, data}: la historia de la familia se calcula una vez por vehículo abierto

/** Pinta "comparado con su familia" con estos valores (unidad guardada). Devuelve el resultado. */
function aprFamilyCheckSync(vehicle, values) {
    var box = document.getElementById('appr-family-check');
    if (!box) return null;
    if (!vehicle || typeof copFamilyCheck !== 'function' || !isEmissionsPurpose(vehicle.purpose)) {
        box.style.display = 'none'; box.innerHTML = ''; _aprFamHist = null; return null;
    }
    if (!_aprFamHist || _aprFamHist.id !== vehicle.id) _aprFamHist = { id: vehicle.id, data: copFamilyHistoryFor(vehicle) };
    var d = _aprFamHist.data;
    var res = d ? copFamilyCheck(d.history, values || {}, d.gases) : null;
    if (!res || !res.rows.length) { box.style.display = 'none'; box.innerHTML = ''; return res; }
    var html = copFamilyCheckHTML(res, d.famLabel);
    if (box.dataset.html !== html) {   // se teclea: solo se repinta si cambió algo
        box.dataset.html = html;
        box.innerHTML = html;
        if (typeof cascadeInjectTooltipsDeferred === 'function') cascadeInjectTooltipsDeferred();
    }
    box.style.display = '';
    return res;
}

/** Lo que se congela en el registro de aprobación, con la historia de ESTE instante. */
function aprFamilyCheckRecordFor(vehicle, values) {
    if (typeof copFamilyCheck !== 'function' || typeof copFamilyHistoryFor !== 'function') return null;
    var d = copFamilyHistoryFor(vehicle);
    return d ? copFamilyCheckRecord(copFamilyCheck(d.history, values || {}, d.gases), new Date().toISOString()) : null;
}

/** Lee la decisión de la falla y actualiza el botón de aprobar. */
function aprFailSet() {
    var vid = activeVehicleId;
    if (vid == null) return;
    var g = function(id) { var el = document.getElementById(id); return el ? el.value : ''; };
    _aprFailDecision[vid] = { verdict: g('appr-fail-verdict'), cause: g('appr-fail-cause'), note: g('appr-fail-note') };
    var cw = document.getElementById('appr-fail-cause-wrap');
    if (cw) cw.style.display = _aprFailDecision[vid].verdict === 'invalida' ? '' : 'none';
    var v = (db.vehicles || []).find(function(x) { return x.id == vid; });
    if (!v) return;
    if (typeof reviewFlowFor === 'function' && reviewFlowFor(v) === 'dirigida') {
        if (typeof reviewRefreshButton === 'function') reviewRefreshButton(v);
    } else {
        libOnApproverGasChange();
    }
}

function submitToApproval() {
    if (typeof authRequire === 'function' && !authRequire('test.release', 'enviar a aprobación')) return;
    if (!activeVehicleId) { showToast('Primero elige un vehículo en la parte de arriba.', 'warning'); return; }
    // La firma del liberador es un PNG en base64: se comprueba el espacio antes de
    // pedirla, no después de que el técnico ya firmó.
    if (!_releasePreflightStorage('enviar este vehículo a aprobación')) return;
    var vehicle = db.vehicles.find(function(v) { return v.id == activeVehicleId; });
    if (!vehicle || vehicle.status !== 'ready-release') return;

    // Gate de completitud: el formulario no debe tener campos vacíos antes de enviar a aprobación.
    // (Gases y firmas se cubren con sus propios candados: botón habilitado solo si los gases pasan,
    //  y la firma se captura a continuación.)
    var _comp = validatePdfCompleteness(vehicle);
    var _blockers = _comp.missing.filter(function(m) { return m.section !== 'Firmas' && m.section !== 'Resultados de Emisiones'; });
    if (_blockers.length > 0) { _showPdfMissingPopup(_blockers, vehicle.id); return; }

    var isEm = isEmissionsPurpose(vehicle.purpose);
    var _failOnly = false, _failDecl = null, _rel = null;   // [3.25.0]
    // El checklist de liberación se imprime en el F05 con la firma del liberador
    // debajo: no se envía con confirmaciones en blanco.
    if (isEm) {
        var _cl = releaseChecklistRows(vehicle);
        if (_cl.missing.length) {
            showToast('Faltan ' + _cl.missing.length + ' confirmaciones del checklist de liberación: ' +
                _cl.missing.map(function(r) { return r.label; }).join(', '), 'warning');
            var _clCard = document.getElementById('lib-checklist-card');
            if (_clCard && _clCard.scrollIntoView) _clCard.scrollIntoView({ block: 'center' });
            return;
        }
        // [2.20.0] Las fallas de VETS ya NO detienen el envío: las decide quien aprueba,
        // en Aprobación (candado en approveAndArchive).
    }
    var regName = _libGetVehicleRegulation(vehicle);
    var profile = isEm && regName ? _libCaptureProfileFor(vehicle, regName) : null;
    var gasValues = profile ? _libCollectGasValues(profile, 'lib-gas-entry-content') : {};
    // [3.1.0] Se congela con la unidad que el liberador usó (la del selector).
    var _profFrozen = profile ? _libProfileWithCapUnits(profile, 'lib-gas-entry-content') : null;
    // [2.2.0] EL CANDADO VA EN LA CAPA DE DATOS: una prueba de emisiones no se envía
    // sin perfil, sin todos los gases con límite, ni con uno que no pase.
    if (isEm) {
        if (!profile) {
            showToast('Elige contra qué regulación comparar los gases (tarjeta de resultados, botón "Cambiar") antes de enviar a aprobación.', 'error');
            return;
        }
        var _rel = _libVerifyReleaseValues(profile, gasValues);
        // [3.25.0] Todo capturado y algo sobre el límite: se envía como FALLA declarada.
        // Exige la confirmación y la observación del liberador, EN su campo.
        _failOnly = !_rel.ok && !_rel.missing.length && _rel.failing.length > 0;
        if (_failOnly) {
            _failDecl = _libFailDecl[vehicle.id] || { confirmed: false, note: '' };
            var _fw = libFailDeclWhy(_rel.failing, _failDecl);
            if (_fw) {
                var _fel = document.getElementById(_failDecl.confirmed ? 'lib-fail-note' : 'lib-fail-confirm');
                uiInvalid(_fel, _fw);
                return;
            }
        } else if (!_rel.ok) {
            // [2.12.0] Cada gas que falta o no pasa se marca EN su casilla y se lleva a la primera.
            var _gasBox = document.getElementById('lib-gas-entry-content');
            if (_gasBox && typeof uiFieldError === 'function') {
                uiFieldErrorsClear(_gasBox);
                profile.gases.forEach(function(g) {
                    var lbl = g.label || g.field;
                    var inp = _gasBox.querySelector('.lib-gas-input[data-field="' + g.field + '"]');
                    if (!inp) return;
                    if (_rel.missing.indexOf(lbl) >= 0) uiFieldError(inp, 'Falta el resultado.');
                    else if (_rel.failing.indexOf(lbl) >= 0) uiFieldError(inp, 'Sobre el límite.');
                });
                uiFocusFirstInvalid(_gasBox);
            }
            showToast(_rel.missing.length
                ? 'Faltan resultados de ' + _rel.missing.join(', ') + ' (' + regName + ' los exige). Captúralos para enviar a aprobación.'
                : 'No pasa el límite de ' + regName + ' en ' + _rel.failing.join(', ') + '. Revisa la captura antes de enviar.', 'error');
            if (typeof auditLog === 'function') {
                auditLog('cop15', 'release_blocked_gases', { type: 'vehicle', id: vehicle.id, label: vehicle.vin },
                         _rel.missing.length ? ('Faltan: ' + _rel.missing.join(', ')) : ('No pasa: ' + _rel.failing.join(', ')));
            }
            return;
        }
    }

    // [3.18.0] Candado de un instante: si otro equipo ya movió este vehículo, no se pide la firma.
    _cascadeCloudGateThen(vehicle, 'ready-release', 'enviar a aprobación', function() {
    sigCaptureOpen({
        title: 'Firma del Liberador',
        role: 'Liberador / Técnico',
        signerName: (typeof authGetCurrentUserName === 'function') ? authGetCurrentUserName('') : '',
        lockName: true,
        onSave: function(sig) {
            var _now = cascadeVehicleAfterSign(vehicle, 'ready-release');
            if (!_now.v) { showToast(_now.why, 'error', 9000); refreshAllLists(); return; }
            vehicle = _now.v;
            undoPush('cop15', 'Enviar a Aprobación: ' + vehicle.vin);
            if (!vehicle.testData) vehicle.testData = {};
            if (!vehicle.testData.gasResults) vehicle.testData.gasResults = {};
            if (profile) {
                vehicle.testData.gasResults.liberador = {
                    values: gasValues,
                    capturedBy: sig.signerName,
                    capturedAt: new Date().toISOString(),
                    // [2.2.0] Resultado de la verificación de arriba, no una afirmación.
                    passedLimits: _libVerifyReleaseValues(profile, gasValues).ok,
                    // [2.2.0] El perfil CONGELADO: aprobación y PDF verifican y juzgan
                    // contra lo que el liberador vio, aunque el perfil cambie después o el
                    // equipo del aprobador tenga otro.
                    profile: _libGasProfileSnapshot(_profFrozen, regName)
                };
                // [3.25.0] La falla va DECLARADA: qué gases y qué observó quien la envía.
                if (_failOnly) {
                    var _su = (typeof authGetCurrentUser === 'function') ? authGetCurrentUser() : null;
                    vehicle.testData.gasResults.liberador.failing = _rel.failing.slice();
                    vehicle.testData.gasResults.liberador.failDeclared = {
                        note: String(_failDecl.note || '').trim(), by: sig.signerName || '', at: new Date().toISOString()
                    };
                    if (_su && _su.id) vehicle.testData.gasResults.liberador.failDeclared.byId = _su.id;
                }
                _libAuditImplausibleValues(vehicle, gasValues, 'liberador');
            }
            if (!vehicle.testData.signatures) vehicle.testData.signatures = {};
            vehicle.testData.signatures.releaser = sig;
            vehicle.status = 'pending-approval';
            // El aviso de devolución se apaga al reenviar; returnHistory se conserva
            // como registro permanente de cuántas veces rebotó y por qué.
            var _wasReturn = !!vehicle.pendingReturn;
            delete vehicle.pendingReturn;
            vehicle.timeline.push({
                timestamp: new Date().toISOString(),
                user: sig.signerName || 'Liberador',
                // [3.38.2] Sin decir el resultado: quien aprueba lo leía aquí antes de capturar.
                // Los gases van en data.failing y vehicleTimelineText los dice ya aprobada.
                action: _wasReturn ? 'Reenviado a Aprobación (corregido)' : 'Enviado a Aprobación',
                data: { status: 'pending-approval', gasValues: gasValues,
                        releaseChecklist: vehicle.testData.releaseChecklist || null }
            });
            if (_failOnly) {
                vehicle.timeline[vehicle.timeline.length - 1].data.failing = _rel.failing.slice();
                auditLog('cop15', 'falla_declarada', { type: 'vehicle', id: vehicle.id, label: vehicle.vin },
                    'Enviada como falla: ' + _rel.failing.join(', ') + ' sobre el límite. ' + String(_failDecl.note || '').trim(),
                    { before: { estado: 'ready-release' },
                      after: { estado: 'pending-approval', sobreLimite: _rel.failing.slice(), valores: gasValues } });
                delete _libFailDecl[vehicle.id];
            }
            auditLog('cop15', _wasReturn ? 'vehicle_resubmitted' : 'vehicle_pending_approval', { type: 'vehicle', id: vehicle.id, label: vehicle.vin },
                (_wasReturn ? 'Reenviado tras devolución por ' : 'Enviado a aprobación por ') + (sig.signerName || ''));
            if (saveDB() === false) {
                showToast('⚠️ Sin espacio: no se guardó el envío a aprobación. Libera espacio en Datos → Sistema.', 'error');
                return;
            }
            refreshAllLists();
            updateProgressBar();
            document.getElementById('releaseVehSelect').value = '';
            document.getElementById('lib-content').style.display = 'none';
            showToast(_failOnly ? 'Enviado a aprobación como FALLA. Quien apruebe decide si es válida o inválida.' : 'Vehículo enviado a aprobación', 'success');
        },
        onCancel: function() { showToast('Operación cancelada', 'info'); }
    });
    });
}

function approveAndArchive() {
    if (!activeVehicleId) { showToast('Primero elige un vehículo en la parte de arriba.', 'warning'); return; }
    var vehicle = db.vehicles.find(function(v) { return v.id == activeVehicleId; });
    if (!vehicle || vehicle.status !== 'pending-approval') return;

    // [Fase 2] Doble par de ojos: rol con permiso Y distinto de quien liberó.
    if (typeof authCanApproveVehicle === 'function') {
        var _gate = authCanApproveVehicle(vehicle);
        if (!_gate.ok) {
            if (_gate.reason === 'self') {
                showToast('No puedes aprobar una prueba que tú mismo liberaste. Debe aprobarla otra persona.', 'error');
                if (typeof auditLog === 'function') {
                    auditLog('cop15', 'approval_blocked_self', { type: 'vehicle', id: vehicle.id, label: vehicle.vin }, 'Intento de auto-aprobación');
                }
            } else {
                if (typeof authRequire === 'function') authRequire('test.approve', 'aprobar y archivar');
            }
            return;
        }
    }

    var isEm = isEmissionsPurpose(vehicle.purpose);
    // [2.20.0] Fallas de VETS: las decide quien aprueba, AQUÍ, antes de firmar.
    if (_aprVetsWhy(vehicle)) {
        showToast(_aprVetsWhy(vehicle).replace(/ \(botón.*$/, '.'), 'warning', 8000);
        if (typeof vetsDecideOpen === 'function') vetsDecideOpen(vehicle.id);
        return;
    }
    // [2.2.0] Mismos gases que el liberador (perfil congelado), nunca el de este equipo.
    var profile = isEm ? _libGasProfileForVehicle(vehicle) : null;
    if (isEm && !profile) {
        showToast('Esta prueba de emisiones no tiene resultados de gases que verificar. Devuélvela al liberador.', 'error');
        return;
    }
    // [2.8.0] Revisión dirigida: el candado es que los cinco bloques estén revisados
    // (reviewApprovalCheck, contra el `db` de este instante). El aprobador no reteclea:
    // su "valor" es el del liberador, que ya comparó contra VETS en el bloque 4.
    var _flow = (typeof reviewFlowFor === 'function') ? reviewFlowFor(vehicle) : 'doble-ciego';
    var _review = null;
    if (_flow === 'dirigida') {
        if (typeof reviewApprovalCheck !== 'function') { showToast('Falta el módulo de revisión dirigida: actualiza la app.', 'error'); return; }
        var _rc = reviewApprovalCheck(vehicle);
        if (!_rc.ok) {
            showToast(_rc.reason, 'error', 8000);
            if (typeof auditLog === 'function') auditLog('cop15', 'approval_blocked_review', { type: 'vehicle', id: vehicle.id, label: vehicle.vin }, _rc.reason);
            return;
        }
        _review = _rc.record;
    }
    var approverValues = _flow === 'dirigida'
        ? JSON.parse(JSON.stringify(((vehicle.testData || {}).gasResults || {}).liberador ? vehicle.testData.gasResults.liberador.values || {} : {}))
        : (profile ? _libCollectGasValues(profile, 'appr-gas-entry-content') : {});

    // [v23.2] EL CANDADO VA EN LA CAPA DE DATOS. Se re-verifica aquí, contra el `db`
    // de ESTE instante, antes de abrir la firma: el botón pudo quedar habilitado con
    // valores que un pull de sync cambió por debajo.
    var _match = _libVerifyApproverMatch(profile, approverValues,
        (vehicle.testData && vehicle.testData.gasResults && vehicle.testData.gasResults.liberador)
            ? vehicle.testData.gasResults.liberador.values : {});
    if (_flow !== 'dirigida' && !_match.sinPerfil && !_match.ok) {
        // [2.12.0] Marcar en su casilla los gases que faltan o no coinciden.
        var _apBox = document.getElementById('appr-gas-entry-content');
        if (_apBox && profile && profile.gases) {
            uiFieldErrorsClear(_apBox);
            profile.gases.forEach(function(g) {
                var lbl = g.label || g.field;
                var inp = _apBox.querySelector('.lib-gas-input[data-field="' + g.field + '"]');
                if (!inp) return;
                if (_match.missing.indexOf(lbl) >= 0) uiFieldError(inp, 'Falta tu lectura.');
                else if (_match.mismatches.indexOf(lbl) >= 0) uiFieldError(inp, 'No coincide con la del liberador.');
            });
            uiFocusFirstInvalid(_apBox);
        }
        if (_match.missing.length) {
            showToast('Faltan valores por capturar: ' + _match.missing.join(', ') + '.', 'error');
        } else {
            showToast('No se puede aprobar: los valores de ' + _match.mismatches.join(', ') +
                      ' no coinciden con los del liberador. Verifique su lectura o use "Devolver al liberador".', 'error');
        }
        if (typeof auditLog === 'function') {
            auditLog('cop15', 'approval_blocked_mismatch', { type: 'vehicle', id: vehicle.id, label: vehicle.vin },
                     _match.missing.length ? ('Faltan: ' + _match.missing.join(', '))
                                           : ('Desacuerdo en ' + _match.mismatches.join(', ')));
        }
        if (typeof libOnApproverGasChange === 'function') { try { libOnApproverGasChange(); } catch (e) {} }
        return;
    }

    // [3.25.0] Un resultado sobre el límite no se aprueba sin decidir qué es (capa de datos).
    var _apFailing = profile ? _libVerifyReleaseValues(profile, approverValues).failing : [];
    var _apFailWhy = aprFailDecisionWhy(_apFailing, _aprFailDecision[vehicle.id]);
    if (_apFailWhy) {
        var _fbx = document.getElementById('appr-fail-box');
        if (_fbx && _fbx.style.display !== 'none') {
            var _d0 = _aprFailDecision[vehicle.id] || {};
            var _fid = (_d0.verdict !== 'valida' && _d0.verdict !== 'invalida') ? 'appr-fail-verdict'
                     : (_d0.verdict === 'invalida' && !_d0.cause) ? 'appr-fail-cause' : 'appr-fail-note';
            uiInvalid(document.getElementById(_fid), _apFailWhy);
        } else {
            showToast(_apFailWhy, 'warning', 8000);
        }
        return;
    }
    var _apFailDec = _apFailing.length ? JSON.parse(JSON.stringify(_aprFailDecision[vehicle.id])) : null;

    // [3.18.0] Candado de un instante: si otro equipo ya lo aprobó o lo devolvió, no se pide la firma.
    // Aprobar es el único paso que además EXIGE conexión: sin red no se aprueba.
    _cascadeCloudGateThen(vehicle, 'pending-approval', 'aprobar', function() {
    sigCaptureOpen({
        title: 'Firma del Aprobador',
        role: 'Aprobador / Gerente',
        signerName: (typeof authGetCurrentUserName === 'function') ? authGetCurrentUserName('') : '',
        lockName: true,
        onSave: function(sig) {
            // Preflight de espacio ANTES de tocar nada. Sin esto, con el almacenamiento
            // lleno el vehículo se marcaba archivado en memoria, saveDB() fallaba en
            // silencio (devuelve false) pero tpSave()/invSave() sí alcanzaban a escribir
            // sus propias claves: el plan quedaba marcado como cumplido y el gas
            // descontado, con el vehículo sin archivar. Split-brain entre módulos.
            if (!_releasePreflightStorage('archivar este vehículo')) return;
            var _now = cascadeVehicleAfterSign(vehicle, 'pending-approval');
            if (!_now.v) { showToast(_now.why, 'error', 9000); refreshAllLists(); return; }
            vehicle = _now.v;
            // El doble ciego se verificó contra los valores del liberador de ANTES de firmar:
            // si cambiaron mientras tanto (sync), se vuelve a verificar contra los de ahora.
            if (_flow === 'dirigida') {
                approverValues = JSON.parse(JSON.stringify(((vehicle.testData || {}).gasResults || {}).liberador
                    ? vehicle.testData.gasResults.liberador.values || {} : {}));
            } else if (!_match.sinPerfil) {
                var _libNow = (vehicle.testData && vehicle.testData.gasResults && vehicle.testData.gasResults.liberador)
                    ? vehicle.testData.gasResults.liberador.values : {};
                _match = _libVerifyApproverMatch(profile, approverValues, _libNow);
                if (!_match.ok) {
                    showToast('Los valores del liberador cambiaron mientras firmabas y ya no coinciden con los tuyos. No se archivó: revisa la captura.', 'error', 9000);
                    return;
                }
            }

            // [3.25.0] Con los valores de ESTE instante: si lo que está sobre el límite cambió
            // mientras se firmaba, la decisión tomada ya no corresponde.
            var _failNow = profile ? _libVerifyReleaseValues(profile, approverValues).failing : [];
            if (_failNow.join('|') !== _apFailing.join('|')) {
                showToast('Lo que está sobre el límite cambió mientras firmabas. No se archivó: revisa la decisión de la falla.', 'error', 9000);
                return;
            }
            undoPush('cop15', 'Aprobar y Archivar: ' + vehicle.vin);
            var prevStatus = vehicle.status;
            var prevFailure = (vehicle.testData && vehicle.testData.failure) ? JSON.parse(JSON.stringify(vehicle.testData.failure)) : null;
            var prevTimeline = JSON.parse(JSON.stringify(vehicle.timeline || []));
            try {
                if (!vehicle.testData) vehicle.testData = {};
                if (!vehicle.testData.gasResults) vehicle.testData.gasResults = {};
                if (profile) {
                    vehicle.testData.gasResults.aprobador = {
                        values: approverValues,
                        capturedBy: sig.signerName,
                        capturedAt: new Date().toISOString(),
                        // v23.2: era `true` a secas — una AFIRMACIÓN sin comprobar en un
                        // registro regulatorio firmado. Ahora es el RESULTADO de
                        // `_libVerifyApproverMatch`, que corrió unas líneas arriba contra
                        // los valores del liberador de este mismo instante.
                        matchedLiberador: _flow === 'dirigida' ? null : _match.ok,
                        matchVerifiedAt: new Date().toISOString(),
                        method: _flow === 'dirigida' ? 'revision-dirigida' : 'doble-ciego'
                    };
                    // [3.25.0] Qué tan normal era para su familia, como se vio al aprobar.
                    var _fcRec = aprFamilyCheckRecordFor(vehicle, approverValues);
                    if (_fcRec) vehicle.testData.gasResults.aprobador.familyCheck = _fcRec;
                    if (_review) vehicle.testData.review = _review;   // [2.8.0] qué revisó, cuándo y por qué aceptó
                    _libAuditImplausibleValues(vehicle, approverValues, 'aprobador');
                }
                // [3.25.0] La falla queda registrada con la decisión de quien aprueba.
                if (_apFailDec) {
                    var _apUser = (typeof authGetCurrentUser === 'function') ? authGetCurrentUser() : null;
                    vehicle.testData.failure = failureRecord(_apFailing, _apFailDec,
                        { name: sig.signerName || '', id: _apUser && _apUser.id },
                        (vehicle.testData.gasResults.liberador || {}).failDeclared, new Date().toISOString());
                } else if (vehicle.testData.failure) {
                    delete vehicle.testData.failure;
                }
                // Aprobado ⇒ los valores coincidieron: limpiar la alarma de desacuerdo
                if (vehicle.testData.gasResults.mismatch) delete vehicle.testData.gasResults.mismatch;
                _libMismatchAlarmKey = null;
                if (!vehicle.testData.signatures) vehicle.testData.signatures = {};
                vehicle.testData.signatures.approver = sig;
                vehicle.status = 'archived';
                vehicle.archivedAt = new Date().toISOString();
                vehicle.timeline.push({
                    timestamp: new Date().toISOString(),
                    user: sig.signerName || 'Aprobador',
                    action: (_review ? 'Vehículo Aprobado (revisión dirigida) y Archivado' : 'Vehículo Aprobado y Archivado') +
                            (_apFailDec ? ' — ' + vehicleFailureText(vehicle.testData.failure) : ''),
                    data: _review
                        ? { status: 'archived', revision: _review.blocks.map(function(b) { return b.title + ': ' + b.status + (b.justification ? ' — ' + b.justification : ''); }) }
                        : { status: 'archived', approverValues: approverValues }
                });
                exportSingleArchivedVehicle(vehicle.id);
                // Compactar timeline al archivar: el historial completo ya quedó en el export
                // JSON/PDF; el vehículo archivado se serializa y sube en cada save para siempre
                vehicle.timeline = timelineTrim(vehicle.timeline);
                auditLog('cop15', 'vehicle_released', { type: 'vehicle', id: vehicle.id, label: vehicle.vin }, 'Aprobado y archivado por ' + (sig.signerName || ''),
                    { before: { estado: prevStatus, liberador: (vehicle.testData.gasResults.liberador || {}).values || null },
                      after: { estado: 'archived', metodo: _flow, aprobador: _flow === 'dirigida' ? null : (approverValues || null),
                               revision: _review ? _review.blocks.map(function(b) { return b.id + ':' + b.status + (b.justification ? ' (' + b.justification + ')' : ''); }) : undefined } });
                if (typeof fbPostTestCompleted === 'function') {
                    var _res = vehicle.testData && vehicle.testData.resultado ? vehicle.testData.resultado : '';
                    fbPostTestCompleted(vehicle.vin, _res);
                }
                if (typeof fbPostVehicleReleased === 'function') fbPostVehicleReleased(vehicle.vin);
                var _fcA = (vehicle.testData.gasResults.aprobador || {}).familyCheck;
                if (_fcA && _fcA.atypical && _fcA.atypical.length) {
                    auditLog('cop15', 'aprobado_con_atipico', { type: 'vehicle', id: vehicle.id, label: vehicle.vin },
                        'Aprobado con valores atípicos para su familia: ' + _fcA.atypical.map(function(r) { return r.label + ' ' + r.value + ' (media ' + r.mean + ', ' + r.z + 'σ)'; }).join(', '),
                        { after: { atipicos: _fcA.atypical } });
                }
                if (_apFailDec) {
                    auditLog('cop15', 'prueba_falla', { type: 'vehicle', id: vehicle.id, label: vehicle.vin },
                        vehicleFailureText(vehicle.testData.failure) + ' · ' + vehicle.testData.failure.note,
                        { before: { falla: prevFailure }, after: { falla: vehicle.testData.failure } });
                }
                generateCOP15PDF(vehicle.id, { silent: true });
                if (_apFailDec) {
                    showToast(_apFailDec.verdict === 'valida'
                        ? 'Archivado como FALLA válida: cuenta para CoP. PDF generado.'
                        : 'Archivado como prueba inválida: no cuenta para CoP. Para repetirla, da de alta otra vez el VIN.', 'info', 9000);
                } else {
                    showToast('Vehículo aprobado y archivado. PDF generado.', 'success');
                    if (typeof animateConfetti === 'function') animateConfetti();
                }
            } catch(e) {
                vehicle.status = prevStatus;
                vehicle.timeline = prevTimeline;
                delete vehicle.archivedAt;
                if (prevFailure) vehicle.testData.failure = prevFailure; else if (vehicle.testData) delete vehicle.testData.failure;
                showToast('Error al archivar: ' + e.message + '. Cambios revertidos.', 'error');
                console.error('approveAndArchive rollback:', e);
                return;
            }
            // El orden importa: si el vehículo no se pudo persistir, NO se persisten el
            // plan ni el inventario — cada uno escribe su propia clave y sí cabrían.
            if (saveDB() === false) {
                vehicle.status = prevStatus;
                vehicle.timeline = prevTimeline;
                delete vehicle.archivedAt;
                if (prevFailure) vehicle.testData.failure = prevFailure; else if (vehicle.testData) delete vehicle.testData.failure;
                showConfirm(
                    'No hay espacio para guardar el archivado y <b>se revirtió el cambio</b>. '
                    + 'El vehículo sigue listo para liberar.<br><br>'
                    + 'Abre <b>Datos → Sistema</b> y usa "🧹 Liberar espacio", luego repite la aprobación.',
                    function() { if (typeof switchPlatform === 'function') { switchPlatform('panel'); if (typeof pnSwitchTab === 'function') pnSwitchTab('pn-system'); } },
                    { title: '⚠️ Almacenamiento lleno', type: 'danger', confirmText: 'Ir a liberar espacio' }
                );
                return;
            }

            // [v23] EL CRÉDITO VA DESPUÉS DE `saveDB()`, no antes.
            //
            // Antes se acreditaba el plan y el inventario DENTRO del try, y los dos
            // caminos de reversión (el catch y el `saveDB() === false`) solo restauraban
            // `vehicle.status`/`timeline`. La fila ya empujada a `testedList` y el
            // `item.completed` ya volteado se quedaban en memoria: el plan decía
            // "cumplida" y el gas descontado, con el vehículo sin archivar. Moviendo las
            // llamadas debajo del punto de no retorno, los dos rollbacks quedan
            // correctos por construcción — a esa altura no se ha mutado nada.
            //
            // `tpCreditReleaseToWeek` es LA definición del crédito y la comparten este
            // camino y el de lote (v7BatchRelease), que antes divergían.
            try {
                if (typeof tpCreditReleaseToWeek === 'function') {
                    var _cred = tpCreditReleaseToWeek(vehicle, { skipSave: true });
                    // [2.27.0] El resultado se DICE completo. Antes `appended` se preguntaba
                    // primero y siempre era cierto sin empate exacto, así que la elección de
                    // sustitución no se ofrecía jamás (la rama quedaba muerta).
                    if (_cred.unknownConfig) {
                        showToast('⚠️ Esta configuración no está en el plan de producción (' +
                                  (vehicle.configCode || '?') + '): la prueba se registró pero no baja ningún déficit.', 'warning');
                    }
                    if (_cred.matched && _cred.credited && _cred.fit && _cred.fit.level !== 'exacta' && typeof tpFitDiffText === 'function') {
                        showToast('Plan: acreditó la fila del ' + ((typeof TP_DAY_LABELS === 'object' && TP_DAY_LABELS[_cred.credited.day]) || 'plan') +
                                  ' como sustitución — ' + tpFitDiffText(_cred.fit) + '. Si no era esa, cámbiala en Mi semana → 🔗 Vincular.', 'info', 9000);
                    } else if (_cred.appended && _cred.alternatives.length) {
                        window._pendingCreditChoice = vehicle.id;
                    } else if (_cred.appended && !_cred.unknownConfig) {
                        showToast('Se agregó a la semana como prueba no planeada — ya cuenta como hecha.', 'info');
                    } else if (_cred.noPlan) {
                        showToast('Esa semana no tiene plan: la prueba cuenta en la cobertura, pero no hay semana donde registrarla.', 'info');
                    }
                } else {
                    tpAutoFeedFromRelease(vehicle, { skipSave: true });
                }
            } catch(e) { console.error('tpCreditReleaseToWeek:', e); }
            try { invLogTestUsage(vehicle, { skipSave: true }); } catch(e) { console.error('invLogTestUsage:', e); }

            if (typeof tpSave === 'function') tpSave();
            if (typeof invSave === 'function') invSave();
            refreshAllLists();
            updateProgressBar();
            if (typeof emitEvent === 'function') emitEvent('vehicle:released', { vehicle: vehicle, isRetest: false });
            document.getElementById('approvalVehSelect').value = '';
            document.getElementById('appr-content').style.display = 'none';
            delete _aprFailDecision[vehicle.id];   // [3.25.0]
            if (window._pendingCreditChoice != null) {
                var _pcc = window._pendingCreditChoice;
                window._pendingCreditChoice = null;
                if (typeof tpCreditChoiceOpen === 'function') setTimeout(function() { tpCreditChoiceOpen(_pcc); }, 400);
            }
        },
        onCancel: function() { showToast('Aprobación cancelada', 'info'); }
    });
    }, { strict: true });  // [3.18.0] Aprobar exige conexión (decisión del laboratorio, 22-oct-2026)
}

// ══════════════════════════════════════════════════════════════════════
// [v18.2] DEVOLVER AL LIBERADOR
// ══════════════════════════════════════════════════════════════════════
// Cuando los valores no coinciden, el aprobador solo podía quedarse atorado: el
// botón de aprobar está deshabilitado y no había forma de pedir una corrección.
// Devolver regresa el vehículo a 'ready-release' y BORRA los valores y la firma
// del liberador, para que los vuelva a capturar y a firmar.
function returnToReleaser() {
    if (!activeVehicleId) { showToast('Primero elige un vehículo en la parte de arriba.', 'warning'); return; }
    var vehicle = db.vehicles.find(function(v) { return v.id == activeVehicleId; });
    if (!vehicle || vehicle.status !== 'pending-approval') {
        showToast('Este vehículo ya no está pendiente de aprobación', 'error');
        return;
    }
    if (typeof authRequire === 'function' && !authRequire('test.approve', 'devolver al liberador')) return;

    var gr = (vehicle.testData && vehicle.testData.gasResults) || {};
    var mismatchGases = (gr.mismatch && gr.mismatch.gases) ? gr.mismatch.gases.join(', ') : '';

    showModal({
        title: '↩️ Devolver al liberador',
        body:
            '<p style="font-size:13px;color:var(--muted);margin:0 0 10px 0;">' +
            'El vehículo <b>' + escapeHtml(vehicle.vin) + '</b> regresa a <b>Liberación</b>. ' +
            'Se borran los valores de gases y la firma del liberador para que los capture y firme de nuevo.</p>' +
            (mismatchGases
                ? '<div style="padding: var(--space-sm) var(--space-md);background:rgba(239,68,68,0.10);border:1px solid rgba(239,68,68,0.3);border-radius: var(--radius-xl);font-size:12px;margin-bottom: var(--space-md);">' +
                  'No coincidieron: <b>' + escapeHtml(mismatchGases) + '</b></div>'
                : '') +
            '<label style="font-size:12px;font-weight:600;display:block;margin-bottom: var(--space-xs);">Motivo (mínimo 5 caracteres) *</label>' +
            '<textarea id="return-reason" class="form-control" rows="3" style="width:100%;box-sizing:border-box;font-size:13px;" ' +
            'placeholder="Ej.: revisar la transcripción de CO y THC contra el reporte del banco"></textarea>' +
            // El doble ciego solo sirve si el liberador vuelve a leer del reporte,
            // no si el aprobador le dicta el número correcto.
            '<div style="margin-top: var(--space-sm);padding: var(--space-sm) var(--space-md);background:rgba(245,158,11,0.12);border:1px solid rgba(245,158,11,0.35);border-radius: var(--radius-xl);font-size:12px;line-height:1.5;">' +
            '⚠️ <b>No escribas tus valores en el motivo.</b> El liberador debe volver a leerlos del reporte; ' +
            'si le dictas el número, la verificación doble ciego deja de servir.</div>',
        buttons: [
            { label: 'Cancelar', cls: 'btn-secondary', onclick: function() { document.getElementById('globalModal').style.display = 'none'; } },
            { label: '↩️ Devolver', cls: 'btn-primary', onclick: function() {
                var reasonEl = document.getElementById('return-reason');
                var reason = reasonEl ? reasonEl.value.trim() : '';
                if (reason.length < 5) { showToast('Escribe el motivo (mínimo 5 caracteres)', 'error'); return; }
                // [3.18.0] Candado de un instante en la nube, y el vehículo VIVO de db (patrón #189).
                _cascadeCloudGateThen(vehicle, 'pending-approval', 'devolver al liberador', function() {
                var _now = cascadeVehicleAfterSign(vehicle, 'pending-approval');
                if (!_now.v) { showToast(_now.why, 'error', 9000); refreshAllLists(); return; }
                vehicle = _now.v;

                undoPush('cop15', 'Devolver al liberador: ' + vehicle.vin);
                var approverName = (typeof authGetCurrentUserName === 'function') ? authGetCurrentUserName('') : '';
                var nowISO = new Date().toISOString();

                vehicle.status = 'ready-release';
                if (!vehicle.testData) vehicle.testData = {};
                if (!vehicle.testData.gasResults) vehicle.testData.gasResults = {};
                // Se borran para que el liberador los recapture desde el reporte.
                delete vehicle.testData.gasResults.liberador;
                delete vehicle.testData.gasResults.mismatch;
                if (vehicle.testData.signatures) delete vehicle.testData.signatures.releaser;
                _libMismatchAlarmKey = null;

                // Bitácora de devoluciones: cuántas veces rebotó y por qué. Es la
                // señal de calidad de transcripción del laboratorio.
                if (!Array.isArray(vehicle.returnHistory)) vehicle.returnHistory = [];
                vehicle.returnHistory.push({ at: nowISO, by: approverName, reason: reason, gases: (gr.mismatch && gr.mismatch.gases) ? gr.mismatch.gases.slice() : [] });
                vehicle.pendingReturn = { at: nowISO, by: approverName, reason: reason };

                if (!Array.isArray(vehicle.timeline)) vehicle.timeline = [];
                vehicle.timeline.push({
                    timestamp: nowISO,
                    user: approverName || 'Aprobador',
                    action: 'Devuelto al liberador',
                    data: { status: 'ready-release', reason: reason, gases: (gr.mismatch && gr.mismatch.gases) || [] }
                });

                if (saveDB() === false) {
                    showToast('⚠️ Sin espacio: no se pudo guardar la devolución. Libera espacio en Datos → Sistema.', 'error');
                    return;
                }
                // [2.8.0] Lo revisado ya no vale: el liberador va a cambiar la captura.
                if (typeof _reviewMarks !== 'undefined') delete _reviewMarks[vehicle.id];
                auditLog('cop15', 'returned_to_releaser', { type: 'vehicle', id: vehicle.id, label: vehicle.vin },
                    'Devuelto por ' + (approverName || '?') + ': ' + reason,
                    { before: { estado: 'pending-approval' }, after: { estado: 'ready-release' } });

                document.getElementById('globalModal').style.display = 'none';
                showToast('↩️ Devuelto al liberador. Debe recapturar y firmar de nuevo.', 'success');
                refreshAllLists();
                updateProgressBar();
                document.getElementById('approvalVehSelect').value = '';
                document.getElementById('appr-content').style.display = 'none';
                if (typeof emitEvent === 'function') emitEvent('vehicle:returned', { vehicle: vehicle, reason: reason });
                });
            }}
        ]
    });
}

function requestRetest() {
    if (!activeVehicleId) return;
    var vehicle = db.vehicles.find(function(v) { return v.id == activeVehicleId; });
    if (!vehicle) return;
    // [3.25.0] Repetir ya no borra en silencio: lo que estaba tecleado se guarda en la línea
    // de tiempo con el motivo. Y si hay un gas sobre el límite se DICE que eso se envía como
    // falla: repetir para borrar un resultado no se puede justificar ante un auditor.
    var isEm = isEmissionsPurpose(vehicle.purpose);
    var regName = isEm ? _libGetVehicleRegulation(vehicle) : null;
    var profile = isEm && regName ? _libCaptureProfileFor(vehicle, regName) : null;
    var typed = profile ? _libCollectGasValues(profile, 'lib-gas-entry-content') : {};
    var kept = {};
    Object.keys(typed).forEach(function(k) { if (typed[k] !== null && typed[k] !== undefined) kept[k] = typed[k]; });
    var failing = (profile && Object.keys(kept).length) ? _libVerifyReleaseValues(profile, kept).failing : [];
    uiPrompt({
        title: '🔄 Repetir la prueba',
        label: (failing.length
            ? '⚠ ' + failing.join(', ') + ' está sobre el límite. Si el reporte del banco dice eso, no repitas: envíala como FALLA. Si la prueba salió mal por otra causa, escribe cuál. '
            : '') + '¿Por qué se repite la prueba?',
        placeholder: 'Ej.: se cortó el ciclo en la fase 3 por una falla del dinamómetro',
        confirmText: 'Regresar a prueba',
        multiline: true
    }).then(function(motivo) {
        if (motivo === null) return;
        motivo = String(motivo || '').trim();
        if (motivo.length < FAIL_NOTE_MIN) { showToast('Escribe por qué se repite (al menos ' + FAIL_NOTE_MIN + ' caracteres).', 'warning'); return; }
        var v = (db.vehicles || []).find(function(x) { return x.id == vehicle.id; });
        if (!v) return;
        undoPush('cop15', 'Retest: ' + v.vin);
        var prev = v.status;
        v.status = 'registered';
        var entry = { status: 'registered', retest: true, reason: motivo };
        if (Object.keys(kept).length) entry.discardedValues = kept;
        if (failing.length) entry.discardedFailing = failing.slice();
        v.timeline.push({
            timestamp: new Date().toISOString(),
            user: (typeof authGetCurrentUserName === 'function') ? authGetCurrentUserName('') || 'Sistema' : 'Sistema',
            action: 'Retest solicitado - Vehículo regresado a estado inicial: ' + motivo,
            data: entry
        });
        auditLog('cop15', 'vehicle_retest', { type: 'vehicle', id: v.id, label: v.vin }, 'Retest solicitado: ' + motivo,
            { before: { estado: prev, valoresTecleados: Object.keys(kept).length ? kept : null, sobreLimite: failing.length ? failing : null },
              after: { estado: 'registered' } });
        saveDB();
        delete _libFailDecl[v.id];
        refreshAllLists();
        updateProgressBar();
        document.getElementById('releaseVehSelect').value = '';
        document.getElementById('lib-content').style.display = 'none';
        showToast('Vehículo marcado para nueva prueba' + (Object.keys(kept).length ? ' (lo tecleado quedó en su línea de tiempo)' : ''), 'info');
    });
}

function _renderUsedCylinders(vehicle) {
    var container = document.getElementById('testSummary');
    if (!container || !vehicle.vin) return;
    if (typeof invTraceByVin !== 'function') return;

    var traces = invTraceByVin(vehicle.vin);
    if (traces.length === 0) return;

    // Collect all unique cylinders across all usage entries for this VIN
    var seen = {};
    var cylinders = [];
    traces.forEach(function(entry) {
        if (!entry.cylinders) return;
        entry.cylinders.forEach(function(c) {
            if (!seen[c.id]) {
                seen[c.id] = true;
                cylinders.push(c);
            }
        });
    });

    if (cylinders.length === 0) return;

    var html = '<div style="margin-top: var(--space-md);background:#f0fdf4;border:1px solid #bbf7d0;border-radius: var(--radius-xl);padding: var(--space-md);">' +
        '<div style="font-weight:700;font-size:12px;margin-bottom: var(--space-sm);">🔗 Gases utilizados (' + cylinders.length + ' cilindros)</div>' +
        '<div style="display:flex;flex-wrap:wrap;gap: var(--space-sm);">';

    cylinders.forEach(function(c) {
        html += '<div style="background:#fff;border:1px solid #d1fae5;border-radius: var(--radius-lg);padding: var(--space-xs) var(--space-sm);font-size: var(--fs-xs);">' +
            '<strong>' + c.controlNo + '</strong> ' + c.formula +
            (c.lotNumber ? ' · Lote: <span style="color:#0f766e;font-weight:600;">' + c.lotNumber + '</span>' : '') +
            (c.psi !== null && c.psi !== undefined ? ' · ' + c.psi + ' PSI' : '') +
            '</div>';
    });

    html += '</div></div>';
    container.insertAdjacentHTML('beforeend', html);
}

   var _tlFilter = 'all';

   function _tlClassifyAction(action) {
       var a = (action || '').toLowerCase();
       if (a.includes('status') || a.includes('estado') || a.includes('moved to') || a.includes('cambió')) return 'status';
       if (a.includes('error') || a.includes('rollback') || a.includes('revert')) return 'error';
       if (a.includes('release') || a.includes('liberado') || a.includes('archivado') || a.includes('auto-')) return 'system';
       return 'data';
   }

   function _tlClassifyPhase(action) {
       var a = (action || '').toLowerCase();
       if (a.includes('register') || a.includes('alta') || a.includes('recep')) return 'Recepción';
       if (a.includes('precond') || a.includes('soak') || a.includes('preacond')) return 'Preacondicionamiento';
       if (a.includes('test') || a.includes('prueba') || a.includes('emisi')) return 'Prueba';
       if (a.includes('release') || a.includes('libera') || a.includes('archiv')) return 'Liberación';
       return 'General';
   }

   var _tlTypeConfig = {
       status: { color: tokenColor('--info-fill'), icon: '🔵', label: 'Status' },
       data:   { color: tokenColor('--warn-fill'), icon: '🟡', label: 'Datos' },
       system: { color: tokenColor('--ok-fill'), icon: '🟢', label: 'Sistema' },
       error:  { color: tokenColor('--danger-fill'), icon: '🔴', label: 'Error' }
   };

   function renderTimeline(vehicle) {
       var container = document.getElementById('vehicleTimeline');
       if (!container) return;

       if (!vehicle.timeline || vehicle.timeline.length === 0) {
           container.innerHTML = '<em>No hay actividades registradas</em>';
           return;
       }

       // Filter toggle + Notes button
       var filterHtml = '<div class="tl-filters" style="display:flex;gap: var(--space-sm);align-items:center;flex-wrap:wrap;">' +
           '<button class="tl-filter-btn' + (_tlFilter==='all'?' active':'') + '" onclick="_tlFilter=\'all\';renderTimeline(db.vehicles.find(function(v){return v.id==activeVehicleId}))">Todos</button>' +
           '<button class="tl-filter-btn' + (_tlFilter==='status'?' active':'') + '" onclick="_tlFilter=\'status\';renderTimeline(db.vehicles.find(function(v){return v.id==activeVehicleId}))">Solo Status</button>' +
           (typeof noteBuildButton === 'function' ? '<span style="margin-left:auto;">' + noteBuildButton('vehicle', String(vehicle.id)) + '</span>' : '') +
           '</div>';

       // Group by phase
       var phases = {};
       var phaseOrder = ['Recepción', 'Preacondicionamiento', 'Prueba', 'Liberación', 'General'];
       var phaseFirstTs = {};
       var phaseLastTs = {};

       vehicle.timeline.forEach(function(item) {
           var type = _tlClassifyAction(item.action);
           if (_tlFilter !== 'all' && type !== _tlFilter) return;

           var phase = _tlClassifyPhase(item.action);
           if (!phases[phase]) phases[phase] = [];
           phases[phase].push(item);

           var ts = new Date(item.timestamp).getTime();
           if (!phaseFirstTs[phase] || ts < phaseFirstTs[phase]) phaseFirstTs[phase] = ts;
           if (!phaseLastTs[phase] || ts > phaseLastTs[phase]) phaseLastTs[phase] = ts;
       });

       var html = filterHtml + '<div class="tl-track">';

       phaseOrder.forEach(function(phase) {
           if (!phases[phase] || phases[phase].length === 0) return;
           var durMs = (phaseLastTs[phase] || 0) - (phaseFirstTs[phase] || 0);
           var durStr = '';
           if (durMs > 0) {
               var h = Math.floor(durMs / 3600000);
               var m = Math.floor((durMs % 3600000) / 60000);
               durStr = h > 24 ? Math.round(h/24) + 'd ' + (h%24) + 'h' : h + 'h ' + m + 'm';
           }

           html += '<div class="tl-phase">' +
               '<div class="tl-phase-header"><span class="tl-phase-name">' + phase + '</span>' +
               (durStr ? '<span class="tl-phase-dur">' + durStr + '</span>' : '') + '</div>';

           phases[phase].forEach(function(item) {
               var d = new Date(item.timestamp);
               var type = _tlClassifyAction(item.action);
               var cfg = _tlTypeConfig[type];
               var timeStr = d.toLocaleTimeString('es-MX', {hour:'2-digit',minute:'2-digit'});
               var dateStr = d.toLocaleDateString('es-MX', {day:'numeric',month:'short'});

               html += '<div class="tl-item">' +
                   '<div class="tl-dot" style="background:' + cfg.color + ';"></div>' +
                   '<div class="tl-content">' +
                   '<div class="tl-time">' + dateStr + ' ' + timeStr + '</div>' +
                   '<div class="tl-action">' + escapeHtml(vehicleTimelineText(vehicle, item)) + '</div>' +
                   (item.user ? '<div class="tl-user">' + escapeHtml(item.user) + '</div>' : '') +
                   '</div></div>';
           });

           html += '</div>';
       });

       html += '</div>';
       container.innerHTML = html;
   }





// ======================================================================

// [M11] HISTORIAL Y DASHBOARD]
// ======================================================================

// ======================================================================
// [2.34.0] HISTORIAL — buscar, filtrar, ordenar y agrupar
//
// histRowFacts(v)  → lo que la tabla necesita de UN vehículo, ya derivado (memo).
// histApplyQuery(facts, f, sort, group) → PURA: filtra, ordena y agrupa.
// La pantalla solo pinta lo que devuelve.
//
// Los FILTROS viven en window._histFilter* (memoria de la sesión, como siempre: un
// filtro olvidado escondería pruebas en la siguiente visita sin que nadie lo note).
// El ORDEN y el AGRUPADO sí se recuerdan por equipo (uiPref('hist')): son forma de
// leer, no esconden nada.
// ======================================================================

var HIST_STATUS_ORDER = ['registered', 'in-progress', 'testing', 'ready-release', 'pending-approval', 'archived', 'historico'];
var HIST_SORTS = { date: 'Fecha de prueba', vin: 'VIN', config: 'Configuración', purpose: 'Propósito', status: 'Estado', emis: 'Emisiones' };
var HIST_GROUPS = { '': 'Sin agrupar', familia: 'Familia', modelo: 'Modelo', regulacion: 'Regulación', region: 'Región',
                    estado: 'Estado', proposito: 'Propósito', mes: 'Mes de la prueba' };
var HIST_FLAGS = {
    completar: '⚠ Faltan datos del PDF',
    nocop:     '⊘ No cuenta para CoP',
    sinresult: 'Sin resultados de gases',
    unaverif:  'Liberado, sin aprobar',
    offplan:   'Fuera de plan'
};
var HIST_PAGE = 25;          // filas por página sin agrupar
var HIST_GROUP_PAGE = 10;    // filas visibles por grupo antes de "ver más"
var HIST_MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
var _histFactsMemo = {};
var _histSel = {};           // {id: true} — la selección sobrevive a teclear en la búsqueda
var _histGroupMore = {};     // {claveGrupo: n filas visibles}

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('data:saved', function() { _histFactsMemo = {}; });
}

function _histNz(s) { s = String(s == null ? '' : s).trim(); return (s && s !== '0' && s !== '-') ? s : ''; }
function _histFoldTxt(s) {
    return typeof _uiFold === 'function' ? _uiFold(s) : String(s || '').toLowerCase();
}

/** Preferencias de lectura del Historial (por equipo): {sort, dir, group, collapsed, more}. */
function histPrefs() {
    var p = typeof uiPref === 'function' ? uiPref('hist') : null;
    p = (p && typeof p === 'object') ? p : {};
    return {
        sort: HIST_SORTS[p.sort] ? p.sort : 'date',
        dir: p.dir === 'asc' ? 'asc' : 'desc',
        group: HIST_GROUPS[p.group] !== undefined ? p.group : '',
        collapsed: (p.collapsed && typeof p.collapsed === 'object') ? p.collapsed : {},
        more: !!p.more
    };
}
function _histPrefsSet(patch) {
    var p = histPrefs();
    Object.keys(patch).forEach(function(k) { p[k] = patch[k]; });
    if (typeof uiPref === 'function') uiPref('hist', p);
    return p;
}

/** Lo que la tabla necesita de UN vehículo. Memo por revisión: se calcula una vez, no en cada tecla. */
function histRowFacts(v) {
    var mk = v.id + '|' + (v._rev || '') + '|' + (v.updatedAt || '') + '|' + v.status;
    var hit = _histFactsMemo[v.id];
    if (hit && hit.mk === mk) return hit.f;

    var cfg = v.config || {};
    // [2.35.1] La fecha del Historial es la de la PRUEBA (testData.testDatetime), no el alta.
    var testDay = typeof vehicleTestDate === 'function' ? vehicleTestDate(v) : '';
    var ts = testDay ? new Date(testDay + 'T12:00:00').getTime() : 0;
    if (isNaN(ts)) ts = 0;
    var historic = vehicleIsHistoric(v);

    var gr = v.testData && v.testData.gasResults;
    var emis = 'sin', gasCount = 0;
    if (historic) {
        var hs = (v.historic && v.historic.state) || 'pendiente';
        emis = hs === 'confirmado' ? 'doble' : (hs === 'rechazado' ? 'sin' : 'liberador');
    } else if (gr && gr.liberador) {
        gasCount = Object.keys(gr.liberador.values || {}).length;
        emis = gr.aprobador ? 'doble' : 'liberador';
    }

    var miss = 0, soft = 0;
    // [3.8.0] También en formato simple (sin fecha, sin operador, sin firma): antes solo
    // emisiones contaba, y una OBD II archivada incompleta no tenía botón para completarse.
    if (!historic && typeof isEmissionsPurpose === 'function' && typeof validatePdfCompleteness === 'function' &&
        (isEmissionsPurpose(v.purpose) || v.status === 'archived' || v.status === 'pending-approval')) {
        try { var c = validatePdfCompleteness(v); miss = c.missing.length; soft = c.soft ? c.soft.length : 0; } catch (e) {}
    }
    // [3.2.1] El checklist de liberación también se completa ahí: una fila vacía falta para
    // el PDF; una asentada sola (prueba anterior al checklist) se puede confirmar a mano.
    var clMiss = 0, clAuto = 0;
    if (!historic && (v.status === 'archived' || v.status === 'pending-approval') &&
        typeof isEmissionsPurpose === 'function' && isEmissionsPurpose(v.purpose)) {
        try {
            var cl = releaseChecklistRows(v);
            cl.objects.concat(cl.docs).forEach(function(r) {
                if (r.auto) return;
                if (!r.value) clMiss++; else if (r.legacy) clAuto++;
            });
        } catch (e) {}
    }
    miss += clMiss; soft += clAuto;
    var cu = typeof copTestUsable === 'function' ? copTestUsable(v) : null;
    var noCoc = typeof copNoCocText === 'function' && !vehicleIsLive(v) ? copNoCocText(v) : '';   // [3.41.0]
    var fail = typeof vehicleFailure === 'function' ? vehicleFailure(v) : null;   // [3.25.0]

    var famParts = [cfg['Modelo'], cfg['ENGINE CAPACITY'], cfg['ENGINE PACKAGE'], cfg['ENVIRONMENT PACKAGE'],
                    cfg['TRANSMISSION'], cfg['MODEL YEAR (VIN)'], cfg['EMISSION REGULATION'], cfg['BODY TYPE']].map(_histNz).filter(Boolean);
    var famKey = typeof copVehicleFamilyKey === 'function' ? copVehicleFamilyKey(v) : famParts.join('|');
    var reg = _histNz(cfg['EMISSION REGULATION']);
    var statusLabel = (CONFIG.statusLabels && CONFIG.statusLabels[v.status]) || v.status || '';
    var purposeLabel = typeof uiLabel === 'function' ? uiLabel('purpose', v.purpose || '') : (v.purpose || '');
    var testRef = (v.testData && v.testData.vets && v.testData.vets.testRef) || (v.historic && v.historic.testRef) || '';

    var f = {
        id: v.id, v: v,
        vin: String(v.vin || ''), configCode: String(v.configCode || ''),
        model: _histNz(cfg['Modelo']), engine: _histNz(cfg['ENGINE CAPACITY']), reg: reg,
        region: _histNz(cfg['REGION']), body: _histNz(cfg['BODY TYPE']),
        famKey: famKey && famKey.replace(/\|/g, '') ? famKey : '(sin familia)',
        famLabel: famParts.join(' · ') || '(sin familia)',
        purpose: v.purpose || '', purposeLabel: purposeLabel,
        status: v.status || '', statusLabel: statusLabel, live: vehicleIsLive(v), historic: historic,
        testDay: testDay, ts: ts, alta: String(v.registeredAt || '').slice(0, 10),
        ym: testDay ? testDay.slice(0, 7) : '',
        emis: emis, gasCount: gasCount,
        miss: miss, soft: soft,
        copExcluded: !!(cu && !cu.usable) || !!noCoc, copWhy: cu && !cu.usable ? cu.text : noCoc,
        failValid: !!(fail && fail.verdict === 'valida'), failText: fail ? vehicleFailureText(fail) : '',
        adhoc: !!v.adhoc, testRef: testRef
    };
    f.text = _histFoldTxt([f.vin, f.configCode, f.famLabel, f.region, f.purpose, purposeLabel, statusLabel, testRef]
        .concat(Object.keys(cfg).map(function(k) { return cfg[k]; })).join(' '));
    _histFactsMemo[v.id] = { mk: mk, f: f };
    return f;
}

/** ¿Pasa la fila los filtros? `skip` deja fuera un filtro (para contar las fichas de estado). PURA. */
function _histPasses(r, f, toks, skip) {
    if (skip !== 'status' && f.status && f.status !== 'all') {
        if (f.status === 'active') { if (!r.live) return false; }
        else if (r.status !== f.status) return false;
    }
    if (f.purpose && r.purpose !== f.purpose) return false;
    if (f.model && r.model !== f.model) return false;
    if (f.reg && r.reg !== f.reg) return false;
    if (f.region && r.region !== f.region) return false;
    if (f.family && r.famKey !== f.family) return false;
    if (f.year && (!r.ym || r.ym.slice(0, 4) !== String(f.year))) return false;
    if (f.month && f.year && (!r.ym || parseInt(r.ym.slice(5), 10) !== parseInt(f.month, 10))) return false;
    if (f.flag) {
        if (f.flag === 'completar' && !r.miss) return false;
        if (f.flag === 'nocop' && !r.copExcluded) return false;
        if (f.flag === 'sinresult' && (r.emis !== 'sin' || r.live)) return false;
        if (f.flag === 'unaverif' && r.emis !== 'liberador') return false;
        if (f.flag === 'offplan' && !r.adhoc) return false;
    }
    for (var i = 0; i < toks.length; i++) if (r.text.indexOf(toks[i]) < 0) return false;
    return true;
}

function _histEmisRank(r) { return { sin: 0, liberador: 1, doble: 2 }[r.emis] || 0; }

/** Etiqueta y orden de un grupo. PURA. */
function _histGroupOf(r, mode) {
    if (mode === 'familia') return { key: r.famKey, label: r.famLabel, ord: r.famLabel };
    if (mode === 'modelo') return { key: r.model || '—', label: r.model || '(sin modelo)', ord: r.model || '~' };
    if (mode === 'regulacion') return { key: r.reg || '—', label: r.reg || '(sin regulación)', ord: r.reg || '~' };
    if (mode === 'region') return { key: r.region || '—', label: r.region || '(sin región)', ord: r.region || '~' };
    if (mode === 'proposito') return { key: r.purpose || '—', label: r.purposeLabel || '(sin propósito)', ord: r.purposeLabel || '~' };
    if (mode === 'estado') {
        var i = HIST_STATUS_ORDER.indexOf(r.status);
        return { key: r.status, label: r.statusLabel, ord: String(i < 0 ? 99 : i).padStart(2, '0') };
    }
    if (mode === 'mes') {
        if (!r.ym) return { key: '—', label: '(sin fecha de prueba)', ord: '0000', desc: true };
        var m = HIST_MONTHS[parseInt(r.ym.slice(5), 10) - 1] || '';
        return { key: r.ym, label: m.charAt(0).toUpperCase() + m.slice(1) + ' ' + r.ym.slice(0, 4), ord: r.ym, desc: true };
    }
    return { key: '', label: '', ord: '' };
}

/**
 * PURA. facts = [histRowFacts]; f = filtros; sort = {key, dir}; group = modo ('' = sin agrupar).
 * Devuelve {rows, groups, counts}: `counts` son las fichas de estado (con todos los demás
 * filtros aplicados), para que cada ficha diga cuántas hay antes de tocarla.
 */
function histApplyQuery(facts, f, sort, group) {
    f = f || {};
    sort = sort || { key: 'date', dir: 'desc' };
    var toks = _histFoldTxt(f.q || '').split(/\s+/).filter(Boolean);
    var counts = { all: 0, active: 0 };
    facts.forEach(function(r) {
        if (!_histPasses(r, f, toks, 'status')) return;
        counts.all++;
        if (r.live) counts.active++;
        counts[r.status] = (counts[r.status] || 0) + 1;
    });
    var rows = facts.filter(function(r) { return _histPasses(r, f, toks); });

    var sgn = sort.dir === 'asc' ? 1 : -1;
    var cmpStr = function(a, b) { return a < b ? -1 : a > b ? 1 : 0; };
    var keyFn = {
        date: function(r) { return r.ts; },
        vin: function(r) { return r.vin; },
        config: function(r) { return r.famLabel + ' ' + r.configCode; },
        purpose: function(r) { return r.purposeLabel; },
        status: function(r) { var i = HIST_STATUS_ORDER.indexOf(r.status); return i < 0 ? 99 : i; },
        emis: function(r) { return _histEmisRank(r) * 100 - r.miss; }
    }[sort.key] || function(r) { return r.ts; };
    rows.sort(function(a, b) {
        // [2.35.1] Sin fecha de prueba va al final en los dos sentidos: no es ni la más vieja ni la más nueva.
        if (sort.key === 'date' && (!a.ts || !b.ts) && a.ts !== b.ts) return a.ts ? -1 : 1;
        var ka = keyFn(a), kb = keyFn(b);
        var c = (typeof ka === 'number' && typeof kb === 'number') ? ka - kb : cmpStr(String(ka), String(kb));
        if (c) return c * sgn;
        // desempate estable: lo más reciente primero, luego el VIN
        return (b.ts - a.ts) || cmpStr(a.vin, b.vin);
    });

    var groups = null;
    if (group && HIST_GROUPS[group] !== undefined) {
        var byKey = {}, list = [];
        rows.forEach(function(r) {
            var g = _histGroupOf(r, group);
            var gr = byKey[g.key];
            if (!gr) {
                gr = byKey[g.key] = { key: g.key, label: g.label, ord: g.ord, desc: !!g.desc, rows: [],
                                      live: 0, archived: 0, pending: 0, completar: 0, nocop: 0, lastTs: 0 };
                list.push(gr);
            }
            gr.rows.push(r);
            if (r.live) gr.live++;
            if (r.status === 'archived' || (r.historic && r.emis === 'doble')) gr.archived++;
            if (r.status === 'pending-approval') gr.pending++;
            if (r.miss) gr.completar++;
            if (r.copExcluded) gr.nocop++;
            if (r.ts > gr.lastTs) gr.lastTs = r.ts;
        });
        list.sort(function(a, b) { var c = cmpStr(a.ord, b.ord); return a.desc ? -c : c; });
        groups = list;
    }
    return { rows: rows, groups: groups, counts: counts };
}

function _histFilters() {
    var st = window._histFilterStatus || 'all';
    var flag = window._histFilterFlag || '';
    if (st === 'offplan') { st = 'all'; flag = 'offplan'; }   // enlaces viejos
    return {
        q: window._histFilterVin || '', status: st, purpose: window._histFilterPurpose || '',
        model: window._histFilterModel || '', reg: window._histFilterReg || '', region: window._histFilterRegion || '',
        family: window._histFilterFamily || '', year: window._histFilterYear || '', month: window._histFilterMonth || '',
        flag: flag
    };
}

function _histFacts() { return (db.vehicles || []).map(histRowFacts); }

/** Opciones {valor: n} de un campo, sobre TODOS los vehículos (no se estrechan: así nada desaparece del menú). */
function _histOptions(facts, field) {
    var o = {};
    facts.forEach(function(r) { var k = r[field]; if (k) o[k] = (o[k] || 0) + 1; });
    return o;
}

function _histSelectHTML(label, varName, cur, opts, labelFn, extra) {
    var keys = Object.keys(opts).sort(function(a, b) { return String(labelFn ? labelFn(a) : a).localeCompare(String(labelFn ? labelFn(b) : b), 'es', { numeric: true }); });
    if (cur && opts[cur] === undefined) keys.unshift(cur);
    return '<label class="hist-f"><span>' + label + '</span><select onchange="window.' + varName + '=this.value;' + (extra || '') + 'histRefresh(true)">' +
        '<option value="">Todos</option>' +
        keys.map(function(k) {
            return '<option value="' + escapeHtml(k) + '"' + (cur === k ? ' selected' : '') + '>' +
                   escapeHtml(labelFn ? labelFn(k) : k) + (opts[k] ? ' (' + opts[k] + ')' : '') + '</option>';
        }).join('') + '</select></label>';
}

function renderHistoryFilters() {
    var bar = document.getElementById('historyFilterBar');
    if (!bar) return;
    var f = _histFilters(), P = histPrefs(), facts = _histFacts();

    var years = {};
    facts.forEach(function(r) { if (r.ym) years[r.ym.slice(0, 4)] = (years[r.ym.slice(0, 4)] || 0) + 1; });
    var months = {};
    if (f.year) facts.forEach(function(r) { if (r.ym && r.ym.slice(0, 4) === f.year) { var m = String(parseInt(r.ym.slice(5), 10)); months[m] = (months[m] || 0) + 1; } });
    var monthLbl = function(m) { var s = HIST_MONTHS[parseInt(m, 10) - 1] || m; return s.charAt(0).toUpperCase() + s.slice(1); };
    var flagOpts = {};
    Object.keys(HIST_FLAGS).forEach(function(k) { flagOpts[k] = 0; });
    facts.forEach(function(r) {
        if (r.miss) flagOpts.completar++;
        if (r.copExcluded) flagOpts.nocop++;
        if (r.emis === 'sin' && !r.live) flagOpts.sinresult++;
        if (r.emis === 'liberador') flagOpts.unaverif++;
        if (r.adhoc) flagOpts.offplan++;
    });
    var nMore = ['purpose', 'model', 'reg', 'region', 'family', 'year', 'flag'].filter(function(k) { return !!f[k]; }).length;

    var sortOpts = Object.keys(HIST_SORTS).map(function(k) {
        return '<option value="' + k + '"' + (P.sort === k ? ' selected' : '') + '>' + HIST_SORTS[k] + '</option>';
    }).join('');
    var groupOpts = Object.keys(HIST_GROUPS).map(function(k) {
        return '<option value="' + k + '"' + (P.group === k ? ' selected' : '') + '>' + HIST_GROUPS[k] + '</option>';
    }).join('');

    bar.innerHTML =
        '<div class="hist-toolbar">' +
          '<label class="hist-search"><span class="sr-only">Buscar en el historial</span>' +
            '<span class="hist-search-ic" aria-hidden="true">🔍</span>' +
            '<input type="search" id="hist-filter-vin" value="' + escapeHtml(f.q) + '" autocomplete="off" ' +
              'placeholder="Buscar VIN (o sus últimos dígitos), configuración, modelo, motor, norma, Test Ref…" ' +
              'oninput="window._histFilterVin=this.value;histRefreshSoon()" onkeydown="if(event.key===\'Escape\'){this.value=\'\';window._histFilterVin=\'\';histRefresh()}">' +
          '</label>' +
          '<label class="hist-f hist-f-inline"><span>Agrupar por</span><select id="hist-group" onchange="histSetGroup(this.value)">' + groupOpts + '</select></label>' +
          '<label class="hist-f hist-f-inline"><span>Ordenar por</span><span class="hist-sortpick">' +
            '<select id="hist-sort" onchange="histSetSort(this.value, true)">' + sortOpts + '</select>' +
            '<button type="button" class="btn-secondary hist-dir" onclick="histSetSort(\'' + P.sort + '\')" ' +
              'title="' + (P.dir === 'asc' ? 'Ascendente — tocar para invertir' : 'Descendente — tocar para invertir') + '" ' +
              'aria-label="Invertir el orden">' + (P.dir === 'asc' ? '↑' : '↓') + '</button></span></label>' +
        '</div>' +
        '<div id="hist-chips" class="hist-chips" role="group" aria-label="Estado"></div>' +
        '<details class="hist-more"' + (P.more || nMore ? ' open' : '') + ' ontoggle="_histPrefsSet({more:this.open})">' +
          '<summary>⚙ Más filtros' + (nMore ? ' <span class="hist-badge">' + nMore + '</span>' : '') + '</summary>' +
          '<div class="hist-filter-bar">' +
            _histSelectHTML('Familia', '_histFilterFamily', f.family, _histOptions(facts, 'famKey'), function(k) {
                var r = facts.find(function(x) { return x.famKey === k; }); return r ? r.famLabel : k; }) +
            _histSelectHTML('Modelo', '_histFilterModel', f.model, _histOptions(facts, 'model')) +
            _histSelectHTML('Regulación', '_histFilterReg', f.reg, _histOptions(facts, 'reg')) +
            _histSelectHTML('Región', '_histFilterRegion', f.region, _histOptions(facts, 'region')) +
            _histSelectHTML('Propósito', '_histFilterPurpose', f.purpose, _histOptions(facts, 'purpose'), function(k) { return typeof uiLabel === 'function' ? uiLabel('purpose', k) : k; }) +
            _histSelectHTML('Revisión', '_histFilterFlag', f.flag, flagOpts, function(k) { return HIST_FLAGS[k] || k; }) +
            _histSelectHTML('Año', '_histFilterYear', f.year, years, null, "if(!this.value){window._histFilterMonth='';}") +
            (f.year ? _histSelectHTML('Mes', '_histFilterMonth', f.month, months, monthLbl) : '') +
          '</div>' +
        '</details>' +
        '<div id="hist-active" class="hist-active"></div>' +
        // [2.30.0] Pruebas anteriores a la plataforma: importar de VETS y confirmarlas.
        (typeof historicoToolbarHTML === 'function' ? historicoToolbarHTML() : '');
    if (typeof cascadeInjectTooltipsDeferred === 'function') cascadeInjectTooltipsDeferred();
}

function histFilterReset() {
    window._histFilterStatus = 'all';
    window._histFilterVin = '';
    window._histFilterPurpose = '';
    window._histFilterYear = '';
    window._histFilterMonth = '';
    window._histFilterModel = '';
    window._histFilterReg = '';
    window._histFilterRegion = '';
    window._histFilterFamily = '';
    window._histFilterFlag = '';
    window._histPageSize = HIST_PAGE;
    _histGroupMore = {};
    renderHistory();
}

/** Quita UN filtro (las fichas "✕" de filtros activos). */
function histClearFilter(name) {
    window[name] = name === '_histFilterStatus' ? 'all' : '';
    if (name === '_histFilterYear') window._histFilterMonth = '';
    histRefresh(true);
}

function histSetSort(key, fromSelect) {
    if (!HIST_SORTS[key]) return;
    var P = histPrefs();
    var dir = P.sort === key && !fromSelect ? (P.dir === 'asc' ? 'desc' : 'asc')
            : (key === 'date' || key === 'emis' ? 'desc' : 'asc');
    if (fromSelect && P.sort === key) dir = P.dir;
    _histPrefsSet({ sort: key, dir: dir });
    histRefresh(true);
}

function histSetGroup(mode) {
    _histPrefsSet({ group: HIST_GROUPS[mode] !== undefined ? mode : '' });
    _histGroupMore = {};
    histRefresh(true);
}

function histToggleGroup(key) {
    var P = histPrefs(), ck = P.group + '::' + key;
    var c = Object.assign({}, P.collapsed);
    if (c[ck]) delete c[ck]; else c[ck] = 1;
    _histPrefsSet({ collapsed: c });
    histRefresh();
}

function histCollapseAll(collapse) {
    var P = histPrefs(), c = {};
    Object.keys(P.collapsed).forEach(function(k) { if (k.indexOf(P.group + '::') !== 0) c[k] = 1; });
    if (collapse) {
        var q = histApplyQuery(_histFacts(), _histFilters(), { key: P.sort, dir: P.dir }, P.group);
        (q.groups || []).forEach(function(g) { c[P.group + '::' + g.key] = 1; });
    }
    _histPrefsSet({ collapsed: c });
    histRefresh();
}

function histGroupShowMore(key) {
    _histGroupMore[key] = (_histGroupMore[key] || HIST_GROUP_PAGE) + 25;
    histRefresh();
}

function histShowMore(all) {
    window._histPageSize = all ? 1e9 : (window._histPageSize || HIST_PAGE) + HIST_PAGE;
    histRefresh();
}

var _histRefreshTimer = null;
function histRefreshSoon() {
    clearTimeout(_histRefreshTimer);
    _histRefreshTimer = setTimeout(function() { window._histPageSize = HIST_PAGE; histRefresh(); }, 160);
}

/** Repinta fichas, filtros activos y la tabla — NO la barra (no se pierde el foco al teclear). */
function histRefresh(rebuildBar) {
    if (rebuildBar) { renderHistory(); return; }
    var chips = document.getElementById('hist-chips');
    if (!chips) { renderHistory(); return; }
    _histRenderBody();
}

function renderHistory() {
    renderHistoryFilters();
    _histRenderBody();
}

function _histStatusChipsHTML(counts, cur) {
    var defs = [{ v: 'all', l: 'Todos' }, { v: 'active', l: 'En curso' }];
    HIST_STATUS_ORDER.forEach(function(s) {
        if (counts[s] || cur === s) defs.push({ v: s, l: CONFIG.statusLabels[s] || s });
    });
    return defs.map(function(d) {
        var n = counts[d.v] || 0, on = cur === d.v;
        return '<button type="button" class="hist-chip' + (on ? ' is-on' : '') + '" aria-pressed="' + on + '" ' +
               'onclick="window._histFilterStatus=\'' + d.v + '\';window._histPageSize=' + HIST_PAGE + ';histRefresh()">' +
               escapeHtml(d.l) + ' <span class="hist-chip-n">' + n + '</span></button>';
    }).join('');
}

function _histActiveHTML(f, facts) {
    var items = [];
    var add = function(name, label) {
        items.push('<button type="button" class="hist-active-chip" onclick="histClearFilter(\'' + name + '\')" title="Quitar este filtro">' +
                   escapeHtml(label) + ' <span aria-hidden="true">✕</span></button>');
    };
    if (f.q) add('_histFilterVin', 'Busca: “' + f.q + '”');
    if (f.status && f.status !== 'all') add('_histFilterStatus', 'Estado: ' + (f.status === 'active' ? 'En curso' : (CONFIG.statusLabels[f.status] || f.status)));
    if (f.family) { var r = facts.find(function(x) { return x.famKey === f.family; }); add('_histFilterFamily', 'Familia: ' + (r ? r.famLabel : f.family)); }
    if (f.model) add('_histFilterModel', 'Modelo: ' + f.model);
    if (f.reg) add('_histFilterReg', 'Regulación: ' + f.reg);
    if (f.region) add('_histFilterRegion', 'Región: ' + f.region);
    if (f.purpose) add('_histFilterPurpose', 'Propósito: ' + (typeof uiLabel === 'function' ? uiLabel('purpose', f.purpose) : f.purpose));
    if (f.flag) add('_histFilterFlag', HIST_FLAGS[f.flag] || f.flag);
    if (f.year) add('_histFilterYear', 'Año: ' + f.year + (f.month ? ' · ' + (HIST_MONTHS[parseInt(f.month, 10) - 1] || f.month) : ''));
    if (!items.length) return '';
    return items.join('') + (items.length > 1 ? '<button type="button" class="hist-active-clear" onclick="histFilterReset()">Limpiar todo</button>' : '');
}

function _histThHTML(key, label, P) {
    var on = P.sort === key;
    var arrow = on ? (P.dir === 'asc' ? '↑' : '↓') : '↕';
    return '<th aria-sort="' + (on ? (P.dir === 'asc' ? 'ascending' : 'descending') : 'none') + '">' +
           '<button type="button" class="hist-th-sort' + (on ? ' is-on' : '') + '" onclick="histSetSort(\'' + key + '\')" ' +
           'title="Ordenar por ' + escapeHtml(label) + '">' + escapeHtml(label) + ' <span class="hist-th-ic" aria-hidden="true">' + arrow + '</span></button></th>';
}

function _histHi(text, toks) {
    var s = escapeHtml(text);
    if (!toks.length) return s;
    // Solo resalta coincidencias literales (sin acentos de por medio): el VIN y el código no los llevan.
    toks.forEach(function(t) {
        if (t.length < 2) return;
        var re = new RegExp('(' + t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'ig');
        s = s.replace(re, '<mark class="hist-mark">$1</mark>');
    });
    return s;
}

function _histRowHTML(r, toks) {
    var v = r.v;
    var cfg = v.config || {};
    var modelo = escapeHtml(cfg['Modelo'] || '');
    var motor = escapeHtml(cfg['ENGINE CAPACITY'] || '');
    var reg = escapeHtml(cfg['EMISSION REGULATION'] || '');
    var body = escapeHtml(_histNz(cfg['BODY TYPE']));
    var checked = _histSel[v.id] ? ' checked' : '';

    var emis;
    if (r.historic) emis = typeof historicoRowBadgeHTML === 'function' ? historicoRowBadgeHTML(v) : '';
    else if (r.emis === 'sin') emis = '<span class="u-muted-xs">' + (r.live ? 'en curso' : '—') + '</span>';
    else emis = '<div class="hist-emis">' + (r.emis === 'doble'
            ? '<span class="hist-ok" title="Doble verificación completada">✓✓</span>'
            : '<span class="hist-warn" title="Solo liberador — falta la aprobación">✓</span>') +
        '<span class="u-muted-xs">' + r.gasCount + ' gases</span></div>';

    var actions = r.historic
        ? '<button class="btn-secondary hist-act" onclick="fichaOpen(\'vehiculo\', ' + parseInt(v.id) + ', this)" title="Ver los resultados de VETS y su confirmación">Ver</button>'
        : '<button class="btn-secondary hist-act" onclick="generateCOP15PDF(' + parseInt(v.id) + ')" title="Generar PDF COP15-F05">PDF</button>';
    var n = r.miss + r.soft;
    if (n) {
        var hard = r.miss > 0;
        // Solo pendientes suaves (p. ej. SOC de prueba en una liberada antes de existir el
        // campo): el PDF ya sale, el botón va en gris, no en ámbar.
        actions += '<button class="btn-secondary hist-act' + (hard ? ' is-warn' : '') + '" onclick="histOpenCompleteModal(' + parseInt(v.id) + ')" title="' +
            (hard ? 'Faltan ' + r.miss + ' campos para el PDF — completar retroactivamente' : 'PDF completo; ' + n + ' dato(s) opcionales por revisar') +
            '" aria-label="Completar datos retroactivos (' + n + ' campos)">📝 Completar (' + n + ')</button>';
    }
    actions += '<button class="btn-secondary hist-act hist-more-btn" onclick="histRowMenu(' + parseInt(v.id) + ')" title="Más acciones: historial de cambios, corregir alta, eliminar" aria-label="Más acciones">⋯</button>';

    return '<tr class="hist-row' + (checked ? ' is-sel' : '') + '">' +
        '<td class="hist-td-chk"><input type="checkbox" class="hist-chk" data-vid="' + v.id + '"' + checked + ' onchange="histSelToggle(' + parseInt(v.id) + ', this.checked)" aria-label="Seleccionar ' + escapeHtml(r.vin) + '"></td>' +
        '<td class="hist-td-vin" data-label="VIN"><button type="button" class="hist-vin" onclick="fichaOpen(\'vehiculo\', ' + parseInt(v.id) + ', this)" title="Abrir la ficha del vehículo">' + _histHi(r.vin, toks) + '</button>' +
            (typeof fbVehChipHTML === 'function' ? fbVehChipHTML(v, { compact: true, quiet: true }) : '') +
            (r.adhoc ? '<span class="offplan-badge" title="Prueba fuera del plan semanal — no cuenta para la cobertura">Fuera de Plan</span>' : '') +
            (r.copExcluded ? '<span class="offplan-badge" data-cop-excluded="1" title="Aceptada, pero no cuenta para CoP ni para el REQ del plan: ' + escapeHtml(r.copWhy) + '">⊘ No cuenta para CoP</span>' : '') +
            (r.failValid ? '<span class="offplan-badge hist-fail-badge" data-fail="valida" title="' + escapeHtml(r.failText) + ' — cuenta para CoP">✗ Falla</span>' : '') +
            (r.testRef ? '<div class="u-muted-xs" title="Test Reference de VETS">VETS ' + _histHi(r.testRef, toks) + '</div>' : '') +
        '</td>' +
        '<td data-label="Configuración">' +
            (modelo ? '<div class="hist-cfg-model">' + modelo + (body ? ' <span class="u-muted-xs">' + body + '</span>' : '') + '</div>' : '') +
            '<div class="hist-cfg-tags">' +
                (motor ? '<span class="hist-tag is-eng">' + motor + '</span>' : '') +
                (reg ? '<span class="hist-tag is-reg">' + reg + '</span>' : '') +
            '</div>' +
            '<div class="hist-cfg-code" title="' + escapeHtml(r.configCode) + '">' + _histHi(truncateMiddle(r.configCode, 30), toks) + '</div>' +
        '</td>' +
        '<td data-label="Propósito">' + escapeHtml(r.purposeLabel || r.purpose) + '</td>' +
        '<td data-label="Estado"><span class="status-badge status-' + escapeHtml(r.status) + '">' + escapeHtml(r.statusLabel) + '</span></td>' +
        '<td data-label="Fecha de prueba">' + (r.ts ? new Date(r.ts).toLocaleDateString('es-MX')
            : '<span class="u-muted-xs" title="Se carga en Operación (fecha de la prueba) o al adjuntar VETS">sin fecha de prueba</span>' +
              (r.alta ? '<div class="u-muted-xs">alta ' + new Date(r.alta + 'T12:00:00').toLocaleDateString('es-MX') + '</div>' : '')) + '</td>' +
        '<td data-label="Emisiones">' + emis + '</td>' +
        '<td class="hist-td-actions">' + actions + '</td>' +
    '</tr>';
}

function _histGroupHeadHTML(g, P, collapsed) {
    var ids = g.rows.map(function(r) { return r.id; });
    var nSel = ids.filter(function(id) { return _histSel[id]; }).length;
    var allSel = nSel && nSel === ids.length;
    var bits = [g.rows.length + (g.rows.length === 1 ? ' prueba' : ' pruebas')];
    if (g.live) bits.push(g.live + ' en curso');
    if (g.pending) bits.push(g.pending + ' por aprobar');
    if (g.lastTs) bits.push('última ' + new Date(g.lastTs).toLocaleDateString('es-MX'));
    var warns = '';
    if (g.completar) warns += '<span class="hist-gwarn is-warn" title="Pruebas con datos faltantes para el PDF">⚠ ' + g.completar + ' por completar</span>';
    if (g.nocop) warns += '<span class="hist-gwarn" title="Pruebas aceptadas que no cuentan para CoP">⊘ ' + g.nocop + ' no cuenta' + (g.nocop > 1 ? 'n' : '') + ' para CoP</span>';
    var keyArg = escapeHtml(JSON.stringify(g.key)).replace(/'/g, '&#39;');
    var ficha = (P.group === 'familia' && typeof fichaOpen === 'function' && g.key !== '(sin familia)')
        ? '<button type="button" class="btn-secondary hist-gficha" onclick="event.stopPropagation();fichaOpen(\'familia\',' + keyArg + ',this)" title="Ver la ficha de la familia: plan, CoP y relaciones">👪 Ficha</button>' : '';
    return '<tr class="hist-group' + (collapsed ? ' is-collapsed' : '') + '"><td colspan="8">' +
        '<div class="hist-group-in">' +
          '<input type="checkbox" class="hist-gchk"' + (allSel ? ' checked' : '') + ' data-partial="' + (nSel && !allSel ? '1' : '') + '" ' +
            'onchange="histSelGroup(' + keyArg + ', this.checked)" aria-label="Seleccionar las ' + ids.length + ' pruebas del grupo">' +
          '<button type="button" class="hist-group-toggle" aria-expanded="' + !collapsed + '" onclick="histToggleGroup(' + keyArg + ')">' +
            '<span class="hist-chev" aria-hidden="true">▾</span>' +
            '<span class="hist-group-label">' + escapeHtml(g.label) + '</span>' +
            '<span class="hist-group-meta">' + bits.join(' · ') + (nSel ? ' · ' + nSel + ' seleccionada' + (nSel > 1 ? 's' : '') : '') + '</span>' +
          '</button>' + warns + ficha +
        '</div></td></tr>';
}

function _histRenderBody() {
    var container = document.getElementById('historyList');
    if (!container) return;
    var f = _histFilters(), P = histPrefs(), facts = _histFacts();
    var total = facts.length;
    var q = histApplyQuery(facts, f, { key: P.sort, dir: P.dir }, P.group);
    var toks = String(f.q || '').trim().split(/\s+/).filter(Boolean);

    // La selección solo conserva lo que sigue pasando los filtros: nunca se borra o
    // exporta algo que ya no está a la vista.
    var visibleIds = {};
    q.rows.forEach(function(r) { visibleIds[r.id] = true; });
    Object.keys(_histSel).forEach(function(id) { if (!visibleIds[id]) delete _histSel[id]; });
    window._histVisibleIds = q.rows.map(function(r) { return r.id; });

    var chips = document.getElementById('hist-chips');
    if (chips) chips.innerHTML = _histStatusChipsHTML(q.counts, f.status);
    var act = document.getElementById('hist-active');
    if (act) act.innerHTML = _histActiveHTML(f, facts);

    var filtered = q.rows.length;
    if (!filtered) {
        container.innerHTML = '<div class="hist-empty"><p><strong>Ninguna prueba coincide.</strong></p>' +
            '<p class="u-muted">' + total + ' registro' + (total === 1 ? '' : 's') + ' en total. Quita algún filtro o cambia la búsqueda.</p>' +
            (total ? '<button type="button" class="btn-secondary" onclick="histFilterReset()">Quitar todos los filtros</button>' : '') + '</div>';
        histUpdateBatchBtn();
        return;
    }

    var bodyHTML = '', showing = 0, hasMore = false;
    if (q.groups) {
        q.groups.forEach(function(g) {
            var collapsed = !!P.collapsed[P.group + '::' + g.key];
            var lim = _histGroupMore[g.key] || HIST_GROUP_PAGE;
            bodyHTML += '<tbody class="hist-gbody">' + _histGroupHeadHTML(g, P, collapsed);
            if (!collapsed) {
                g.rows.slice(0, lim).forEach(function(r) { bodyHTML += _histRowHTML(r, toks); showing++; });
                if (g.rows.length > lim) {
                    bodyHTML += '<tr class="hist-gmore"><td colspan="8"><button type="button" class="btn-secondary" onclick="histGroupShowMore(' +
                        escapeHtml(JSON.stringify(g.key)).replace(/'/g, '&#39;') + ')">Ver ' + Math.min(25, g.rows.length - lim) + ' más de este grupo (' + (g.rows.length - lim) + ' restantes)</button></td></tr>';
                }
            }
            bodyHTML += '</tbody>';
        });
    } else {
        var pageSize = window._histPageSize || HIST_PAGE;
        var page = q.rows.slice(0, pageSize);
        showing = page.length;
        hasMore = filtered > pageSize;
        bodyHTML = '<tbody>' + page.map(function(r) { return _histRowHTML(r, toks); }).join('') + '</tbody>';
    }

    var nGroups = q.groups ? q.groups.length : 0;
    var nCollapsed = q.groups ? q.groups.filter(function(g) { return P.collapsed[P.group + '::' + g.key]; }).length : 0;
    var summary = q.groups
        ? filtered + ' prueba' + (filtered === 1 ? '' : 's') + ' en ' + nGroups + ' grupo' + (nGroups === 1 ? '' : 's') + (filtered !== total ? ' · ' + (total - filtered) + ' oculta' + (total - filtered === 1 ? '' : 's') + ' por los filtros' : '')
        : 'Mostrando ' + showing + ' de ' + filtered + (filtered !== total ? ' · ' + (total - filtered) + ' oculta' + (total - filtered === 1 ? '' : 's') + ' por los filtros' : '');
    var allVisibleSel = filtered && Object.keys(_histSel).length === filtered;

    container.innerHTML =
        '<div class="hist-filter-count hist-listbar">' +
          '<span class="hist-summary">' + summary + '</span>' +
          (q.groups ? '<button type="button" class="btn-secondary hist-mini" onclick="histCollapseAll(' + (nCollapsed < nGroups ? 'true' : 'false') + ')">' +
                (nCollapsed < nGroups ? '⊟ Colapsar todo' : '⊞ Expandir todo') + '</button>' : '') +
          '<span class="hist-listbar-sp"></span>' +
          '<span id="hist-sel-count" class="hist-sel-count"></span>' +
          '<button class="btn-secondary hist-mini" id="histSelAllBtn" onclick="histToggleAll(' + (allVisibleSel ? 'false' : 'true') + ')" title="Seleccionar todas las pruebas que pasan los filtros (también las de otras páginas)">' +
                (allVisibleSel ? '☐ Quitar todas' : '☑ Seleccionar todas (' + filtered + ')') + '</button>' +
          '<button class="btn-secondary hist-mini batch-pdf-btn" id="batchPdfBtn" onclick="histPrintF05()" title="Imprimir la hoja COP15-F05 de las seleccionadas, o de todas las que se ven si no hay selección">🖨️ Imprimir F05</button>' +
          '<button class="btn-secondary hist-mini is-danger" id="batchDeleteBtn" onclick="batchDeleteVehicles()" style="display:none;">🗑 Eliminar seleccionados</button>' +
          '<button class="btn-secondary hist-mini" onclick="histExportXlsx()" title="Descargar en Excel lo que se ve (con filtros y orden), con los valores de gases">⬇ Excel</button>' +
          '<button class="btn-secondary hist-mini" onclick="window.print()" title="Imprimir la tabla del historial (no las hojas F05)">🖨️ Tabla</button>' +
        '</div>' +
        '<div class="hist-scroll"><table class="history-table hist-v2' + (q.groups ? ' is-grouped' : '') + '">' +
          '<thead><tr>' +
            '<th class="hist-th-chk"><input type="checkbox" onchange="histToggleAll(this.checked)"' + (allVisibleSel ? ' checked' : '') + ' title="Seleccionar las ' + filtered + ' pruebas filtradas" aria-label="Seleccionar las ' + filtered + ' pruebas filtradas"></th>' +
            _histThHTML('vin', 'VIN', P) + _histThHTML('config', 'Configuración', P) + _histThHTML('purpose', 'Propósito', P) +
            _histThHTML('status', 'Estado', P) + _histThHTML('date', 'Fecha de prueba', P) + _histThHTML('emis', 'Emisiones', P) +
            '<th>Acciones</th>' +
          '</tr></thead>' + bodyHTML +
        '</table></div>' +
        (hasMore ? '<div class="hist-pager"><button class="btn-secondary" onclick="histShowMore()">Mostrar ' + Math.min(HIST_PAGE, filtered - showing) + ' más (' + (filtered - showing) + ' restantes)</button>' +
                   '<button class="btn-secondary" onclick="histShowMore(true)">Mostrar todas</button></div>' : '');

    container.querySelectorAll('.hist-gchk[data-partial="1"]').forEach(function(cb) { cb.indeterminate = true; });
    histUpdateBatchBtn();
}

// ── Selección: vive en _histSel (por id), no en el DOM, para sobrevivir a teclear y a
//    grupos colapsados. "Todos" = las pruebas que pasan los filtros, no la página.
function histSelToggle(id, on) {
    if (on) _histSel[id] = true; else delete _histSel[id];
    var cb = document.querySelector('.hist-chk[data-vid="' + id + '"]');
    var tr = cb && cb.closest ? cb.closest('tr') : null;
    if (tr) tr.classList.toggle('is-sel', !!on);
    if (histPrefs().group) _histRenderBody(); else histUpdateBatchBtn();
}

function histSelGroup(key, on) {
    var P = histPrefs();
    var q = histApplyQuery(_histFacts(), _histFilters(), { key: P.sort, dir: P.dir }, P.group);
    var g = (q.groups || []).find(function(x) { return x.key === key; });
    if (!g) return;
    g.rows.forEach(function(r) { if (on) _histSel[r.id] = true; else delete _histSel[r.id]; });
    _histRenderBody();
}

/** Los ids seleccionados, en el orden en que se ven. */
function histSelectedIds() {
    return (window._histVisibleIds || []).filter(function(id) { return _histSel[id]; });
}

/** Excel de lo que se ve: mismos filtros y orden, una columna por gas (en la unidad del límite). */
function histExportXlsx() {
    if (typeof xwBuildCompressed !== 'function') { showToast('No se pudo cargar el escritor de Excel. Recarga la página.', 'error'); return; }
    var P = histPrefs();
    var q = histApplyQuery(_histFacts(), _histFilters(), { key: P.sort, dir: P.dir }, P.group);
    var sel = histSelectedIds();
    var rows = sel.length ? q.rows.filter(function(r) { return _histSel[r.id]; }) : q.rows;
    if (!rows.length) { showToast('No hay pruebas que exportar con estos filtros.', 'warning'); return; }

    // Columnas de gases: campo + unidad (SULEV 30 está en g/mi y Europa en g/km: nunca en la misma columna).
    var gasCols = [], gasIdx = {};
    var perRow = rows.map(function(r) {
        var gr = r.v.testData && r.v.testData.gasResults;
        var src = gr && (gr.aprobador && gr.aprobador.values && Object.keys(gr.aprobador.values).length ? gr.aprobador : gr.liberador);
        // [3.38.2] Una prueba por aprobar sale sin valores: el Excel anulaba el doble ciego.
        var vals = (!vehicleBlindPending(r.v) && src && src.values) || {};
        var prof = Object.keys(vals).length && typeof _libGasProfileForVehicle === 'function' ? _libGasProfileForVehicle(r.v) : null;
        var units = {};
        ((prof && prof.gases) || []).forEach(function(g) { units[g.field] = g.unit || ''; });
        var out = {};
        Object.keys(vals).forEach(function(field) {
            var k = field + (units[field] ? ' (' + units[field] + ')' : '');
            if (gasIdx[k] === undefined) { gasIdx[k] = gasCols.length; gasCols.push(k); }
            var n = parseFloat(vals[field]);
            out[k] = isNaN(n) ? vals[field] : n;
        });
        return out;
    });

    var head = ['VIN', 'Familia', 'Código de configuración', 'Modelo', 'Motor', 'Regulación', 'Región', 'Propósito', 'Estado',
                'Fecha de prueba', 'Alta', 'Resultado', 'Datos faltantes del PDF', 'Cuenta para CoP', 'Fuera de plan', 'Test Ref VETS'].concat(gasCols);
    var H = { font: { b: true, color: 'FFFFFF' }, fill: '1E293B', border: 'thin', align: { v: 'center', wrap: true } };
    var cells = head.map(function(h, i) { return { r: 1, c: i + 1, v: h, s: H }; });
    rows.forEach(function(r, i) {
        var R = i + 2;
        var resultado = r.historic ? 'Histórico (VETS) — ' + ((r.v.historic && r.v.historic.state) || 'pendiente')
                      : r.emis === 'doble' ? 'Liberado y aprobado' : r.emis === 'liberador' ? (vehicleBlindPending(r.v) ? 'Por aprobar (valores reservados)' : 'Liberado, sin aprobar') : (r.live ? 'En curso' : 'Sin resultados');
        var vals = [r.vin, r.famLabel, r.configCode, r.model, r.engine, r.reg, r.region, r.purposeLabel || r.purpose, r.statusLabel,
                    r.testDay ? { date: r.testDay } : 'sin fecha de prueba', r.alta ? { date: r.alta } : '', resultado, r.miss || '', r.copExcluded ? 'No — ' + r.copWhy : 'Sí',
                    r.adhoc ? 'Sí' : '', r.testRef];
        vals.forEach(function(v, j) {
            if (v === '' || v == null) return;
            cells.push({ r: R, c: j + 1, v: v, s: (v && v.date) ? { numFmt: 'dd/mm/yyyy' } : undefined });
        });
        gasCols.forEach(function(k, j) {
            if (perRow[i][k] !== undefined && perRow[i][k] !== '') cells.push({ r: R, c: head.length - gasCols.length + j + 1, v: perRow[i][k] });
        });
    });
    var widths = [20, 44, 34, 10, 18, 14, 12, 18, 18, 14, 12, 22, 12, 22, 10, 14];
    var spec = { sheets: [{
        name: 'Historial', freeze: { row: 2, col: 2 },
        cols: head.map(function(_, i) { return { min: i + 1, max: i + 1, width: widths[i] || 12 }; }),
        rows: { 1: { height: 30 } },
        cells: cells,
        autoFilter: 'A1:' + xwRef(rows.length + 1, head.length),
        print: { landscape: true, fitWidth: 1 }
    }] };
    var name = 'Historial_' + (typeof localToday === 'function' ? localToday() : 'pruebas') + '.xlsx';
    xwBuildCompressed(spec).then(function(bytes) {
        var a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
        a.download = name;
        document.body.appendChild(a); a.click();
        setTimeout(function() { try { URL.revokeObjectURL(a.href); a.remove(); } catch (e) {} }, 1500);
        if (typeof auditLog === 'function') auditLog('cop15', 'historial_xlsx_exportado', name, { rows: rows.length, seleccion: sel.length > 0 });
        showToast('Descargado: ' + name + ' (' + rows.length + ' prueba' + (rows.length === 1 ? '' : 's') + (sel.length ? ', solo las seleccionadas' : '') + ')', 'success');
    }).catch(function(e) {
        showToast('No se pudo armar el Excel: ' + (e && e.message ? e.message : e) + '. Usa 🐞 para reportarlo.', 'error');
    });
}

// ── [R2-M4] Batch PDF Export helpers ──
// [2.34.0] "Todos" = las pruebas que pasan los filtros (también las de otra página o de
// un grupo colapsado), y el contador lo dice. La selección vive en _histSel, no en el DOM.
function histToggleAll(checked) {
    (window._histVisibleIds || []).forEach(function(id) { if (checked) _histSel[id] = true; else delete _histSel[id]; });
    _histRenderBody();
}

function histSelClear() {
    _histSel = {};
    _histRenderBody();
}

function histUpdateBatchBtn() {
    var n = histSelectedIds().length;
    var pdfBtn = document.getElementById('batchPdfBtn');
    var delBtn = document.getElementById('batchDeleteBtn');
    var cnt = document.getElementById('hist-sel-count');
    if (cnt) cnt.innerHTML = n ? '<strong>' + n + '</strong> seleccionada' + (n > 1 ? 's' : '') +
        ' <button type="button" class="hist-active-clear" onclick="histSelClear()">Quitar selección</button>' : '';
    var allBtn = document.getElementById('histSelAllBtn');
    if (allBtn) {
        var nAll = (window._histVisibleIds || []).length, allOn = nAll > 0 && n === nAll;
        allBtn.textContent = allOn ? '☐ Quitar todas' : '☑ Seleccionar todas (' + nAll + ')';
        allBtn.setAttribute('onclick', 'histToggleAll(' + (allOn ? 'false' : 'true') + ')');
    }
    if (pdfBtn) {
        var nVis = (window._histVisibleIds || []).length;
        pdfBtn.style.display = nVis || n ? '' : 'none';
        pdfBtn.textContent = n ? '🖨️ Imprimir F05 (' + n + ')' : '🖨️ Imprimir F05 de todas (' + nVis + ')';
    }
    if (delBtn) {
        if (n > 0 && _cascadeCan('test.delete')) { delBtn.style.display = ''; delBtn.textContent = '🗑 Eliminar ' + n + ' seleccionado' + (n > 1 ? 's' : ''); }
        else { delBtn.style.display = 'none'; }
    }
}

// ── [3.3.0] Imprimir hojas COP15-F05 en lote ──────────────────────────────────
// Un solo PDF con la hoja F05 REAL de cada prueba (generateCOP15PDF con intoDoc), y de ahí
// directo al diálogo de impresión. Sin selección = todas las pruebas que pasan los filtros.
// Lo que no puede emitir su hoja (f05Readiness) NO se imprime a medias: se omite y se dice
// cuál y por qué. Antes "PDF seleccionados" armaba una página resumida que no era el F05.

/** PURA: reparte una lista de vehículos en imprimibles y omitidos (con su motivo). */
function histPrintPlan(vehicles) {
    var ok = [], skip = [];
    (vehicles || []).forEach(function(v) {
        var r = f05Readiness(v);
        if (r.ok) ok.push(v); else skip.push({ v: v, text: r.text, why: r.why });
    });
    return { ok: ok, skip: skip };
}

function histPrintTargets() {
    var sel = histSelectedIds();
    var ids = sel.length ? sel : (window._histVisibleIds || []).slice();
    return { selected: sel.length > 0, ids: ids,
             vehicles: ids.map(function(id) { return db.vehicles.find(function(v) { return v.id == id; }); }).filter(Boolean) };
}

function histPrintF05() {
    var t = histPrintTargets();
    if (!t.vehicles.length) { showToast('No hay pruebas a la vista para imprimir. Quita filtros o elige otras.', 'warning'); return; }
    var plan = histPrintPlan(t.vehicles);
    var scope = t.selected ? 'seleccionada' + (t.ids.length === 1 ? '' : 's') : 'a la vista (con los filtros puestos)';
    var html = '<p class="miss-intro"><strong>' + plan.ok.length + '</strong> de ' + t.vehicles.length + ' prueba' +
        (t.vehicles.length === 1 ? '' : 's') + ' ' + scope + ' tienen su hoja COP15-F05 lista. Salen en un solo PDF, una hoja por prueba.</p>';
    if (plan.skip.length) {
        html += '<div class="miss-sec"><div class="miss-sec-title">No se imprimen (' + plan.skip.length + ')</div>' +
            plan.skip.slice(0, 40).map(function(x) {
                return '<div class="miss-link miss-link--static">' + escapeHtml(x.v.vin || 'Sin VIN') + ' — ' + escapeHtml(x.text) + '</div>';
            }).join('') + (plan.skip.length > 40 ? '<div class="u-muted-xs">… y ' + (plan.skip.length - 40) + ' más</div>' : '') +
            '<div class="u-muted-xs">Las que tienen faltantes se completan en 📝 Completar; después ya se pueden imprimir.</div></div>';
    }
    if (!plan.ok.length) {
        showModal({ title: 'Nada que imprimir', body: html, buttons: [{ label: 'Entendido', cls: 'btn-primary' }] });
        return;
    }
    var ids = plan.ok.map(function(v) { return v.id; });
    showModal({ title: '🖨️ Imprimir ' + ids.length + ' hoja' + (ids.length === 1 ? '' : 's') + ' F05', body: html, buttons: [
        { label: 'Cancelar' },
        { label: '⬇ Descargar PDF', onclick: function() { _histPrintBuild(ids, 'download'); } },
        { label: '🖨️ Imprimir', cls: 'btn-primary', onclick: function() { _histPrintBuild(ids, 'print'); } }
    ] });
}

function _histPrintBuild(ids, mode) {
    if (!window.jspdf || !window.jspdf.jsPDF) { showToast('No se pudo cargar el generador de PDF. Recarga la página.', 'error'); return; }
    var doc = new window.jspdf.jsPDF({ orientation: 'landscape', unit: 'mm', format: 'letter' });
    var total = ids.length, idx = 0, done = 0, failed = [];
    var overlay = document.createElement('div');
    overlay.id = 'batch-pdf-overlay';
    overlay.innerHTML = '<div class="batch-pdf-progress"><div class="batch-pdf-title">Armando las hojas F05…</div>' +
        '<div class="batch-pdf-bar"><div class="batch-pdf-fill" id="batchPdfFill"></div></div>' +
        '<div id="batchPdfStatus" style="font-size:12px;color:var(--muted);">0/' + total + '</div></div>';
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.7);z-index:99999;display:flex;align-items:center;justify-content:center;';
    document.body.appendChild(overlay);
    function step() {
        if (idx >= total) { overlay.remove(); _histPrintFinish(doc, done, failed, mode); return; }
        var v = db.vehicles.find(function(x) { return x.id == ids[idx]; });
        try {
            var out = v && generateCOP15PDF(v.id, { returnDoc: true, silent: true, intoDoc: doc, intoDocHasPages: done > 0 });
            if (out) done++; else failed.push(v ? v.vin : String(ids[idx]));
        } catch (e) { failed.push(v ? v.vin : String(ids[idx])); }
        idx++;
        var fill = document.getElementById('batchPdfFill'), st = document.getElementById('batchPdfStatus');
        if (fill) fill.style.width = Math.round(idx / total * 100) + '%';
        if (st) st.textContent = idx + '/' + total;
        setTimeout(step, 20);
    }
    step();
}

function _histPrintFinish(doc, done, failed, mode) {
    if (!done) { showToast('No se pudo generar ninguna hoja. Usa 🐞 para reportarlo.', 'error'); return; }
    if (typeof auditLog === 'function') auditLog('cop15', 'f05_lote', { type: 'batch', id: 'f05', label: done + ' hojas' },
        (mode === 'print' ? 'Impresión' : 'Descarga') + ' de ' + done + ' hoja(s) COP15-F05 desde Historial');
    var fname = 'COP15-F05_lote_' + localToday() + '_' + done + '.pdf';
    var note = failed.length ? ' (' + failed.length + ' no se pudieron armar: ' + failed.slice(0, 3).join(', ') + (failed.length > 3 ? '…' : '') + ')' : '';
    if (mode === 'download') { doc.save(fname); showToast(done + ' hoja(s) F05 descargadas' + note, failed.length ? 'warning' : 'success'); return; }
    // Imprimir: el PDF se carga en un marco oculto y se abre el diálogo de impresión del
    // navegador. Si el navegador no deja (teléfonos), se abre el PDF para imprimir desde ahí.
    var url;
    try { url = URL.createObjectURL(doc.output('blob')); } catch (e) { doc.save(fname); return; }
    var old = document.getElementById('hist-print-frame'); if (old) old.remove();
    var fr = document.createElement('iframe');
    fr.id = 'hist-print-frame';
    fr.setAttribute('aria-hidden', 'true');
    fr.style.cssText = 'position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0;';
    fr.onload = function() {
        setTimeout(function() {
            try { fr.contentWindow.focus(); fr.contentWindow.print(); }
            catch (e) { var w = window.open(url, '_blank'); if (!w) doc.save(fname); }
        }, 250);
    };
    fr.src = url;
    document.body.appendChild(fr);
    window._histPrintLast = { url: url, pages: done, failed: failed.length };
    showToast('Abriendo la impresión de ' + done + ' hoja(s) F05' + note + '. Si no aparece, usa ⬇ Descargar PDF.', failed.length ? 'warning' : 'info', 8000);
}

function refreshAllLists() {
    var kanbanPanel = document.getElementById('panel-kanban');
    if (kanbanPanel && kanbanPanel.classList.contains('active')) renderKanban();

    var activeSelect = document.getElementById('activeVehSelect');
    var releaseSelect = document.getElementById('releaseVehSelect');
    var approvalSelect = document.getElementById('approvalVehSelect');

    if (!activeSelect || !releaseSelect) return;
    // [v23.4] Reconstruir las opciones borraba la selección: después de guardar, el
    // selector decía "Seleccionar" con el vehículo todavía abierto debajo.
    var _prevSel = { a: activeSelect.value, r: releaseSelect.value, p: approvalSelect ? approvalSelect.value : '' };

    activeSelect.innerHTML = '<option value="">Elige un vehículo…</option>';
    releaseSelect.innerHTML = '<option value="">Elige un vehículo…</option>';
    if (approvalSelect) approvalSelect.innerHTML = '<option value="">Elige un vehículo…</option>';

    var activeVehicles = db.vehicles.filter(function(v) { return vehicleIsLive(v); });
    var readyVehicles  = db.vehicles.filter(function(v) { return v.status === 'ready-release'; });
    var pendingVehicles = db.vehicles.filter(function(v) { return v.status === 'pending-approval'; });

    activeVehicles.forEach(function(v) {
        var statusLabel = (CONFIG.statusLabels && CONFIG.statusLabels[v.status]) ? CONFIG.statusLabels[v.status] : v.status;
        var purposeLabel = v.purpose || 'N/A';
        var opt = document.createElement('option');
        opt.value = v.id;
        var shortCfg = truncateMiddle(v.configCode, 34);
        opt.textContent = v.vin + ' | ' + purposeLabel + ' | ' + shortCfg + ' [' + statusLabel + ']';
        opt.title = 'VIN: ' + v.vin + '\nPropósito: ' + purposeLabel + '\nConfig: ' + v.configCode + '\nEstado: ' + statusLabel;
        opt.dataset.fullConfig = v.configCode;
        activeSelect.appendChild(opt);
    });

    readyVehicles.forEach(function(v) {
        var purposeLabel = v.purpose || 'N/A';
        var opt = document.createElement('option');
        opt.value = v.id;
        var shortCfg = truncateMiddle(v.configCode, 34);
        opt.textContent = v.vin + ' | ' + purposeLabel + ' | ' + shortCfg;
        opt.title = 'VIN: ' + v.vin + '\nPropósito: ' + purposeLabel + '\nConfig: ' + v.configCode;
        opt.dataset.fullConfig = v.configCode;
        releaseSelect.appendChild(opt);
    });

    if (approvalSelect) {
        pendingVehicles.forEach(function(v) {
            var purposeLabel = v.purpose || 'N/A';
            var opt = document.createElement('option');
            opt.value = v.id;
            var shortCfg = truncateMiddle(v.configCode, 34);
            opt.textContent = v.vin + ' | ' + purposeLabel + ' | ' + shortCfg;
            opt.title = 'VIN: ' + v.vin + '\nPropósito: ' + purposeLabel + '\nConfig: ' + v.configCode;
            opt.dataset.fullConfig = v.configCode;
            approvalSelect.appendChild(opt);
        });
    }

    activeSelect.value = _prevSel.a;
    releaseSelect.value = _prevSel.r;
    if (approvalSelect) approvalSelect.value = _prevSel.p;

    // [v23.4] Tarjetas: solo los vehículos de ESA etapa (Hick). El select queda para buscar.
    cascadeVehicleCardsRender('op-veh-cards', 'activeVehSelect', activeVehicles.filter(function(v) { return !_opIsReadOnlyStatus(v.status); }));
    cascadeVehicleCardsRender('lib-veh-cards', 'releaseVehSelect', readyVehicles);
    cascadeVehicleCardsRender('appr-veh-cards', 'approvalVehSelect', pendingVehicles);

    // Update sub-tab counters
    var readyCount = document.getElementById('lib-ready-count');
    var approvalCount = document.getElementById('lib-approval-count');
    if (readyCount) readyCount.textContent = readyVehicles.length;
    if (approvalCount) approvalCount.textContent = pendingVehicles.length;

    renderHistory();
}


// ======================================================================

// [M12] IMPORTAR / EXPORTAR]
// ======================================================================


    function exportDatabase() {
        const dataStr = JSON.stringify(db, null, 2);
        const blob = new Blob([dataStr], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `kia_db_backup_${new Date().toISOString().split('T')[0]}.json`;
        a.click();
        showToast('Base de datos exportada', 'success');
    }


    function confirmReset() {
        showConfirm('¿SEGURO que desea BORRAR TODOS los datos? Esta acción NO se puede deshacer.', function(){
            showConfirm('ÚLTIMA CONFIRMACIÓN: Se borrarán TODOS los vehículos y pruebas.', function(){
                // [3.20.0] La base vive en IndexedDB: borrar solo localStorage no borraba nada.
                dbStoreClear().then(function() { location.reload(); });
            }, {title:'Última confirmación', type:'danger', confirmText:'Borrar todo'});
        }, {title:'Resetear base de datos', type:'danger', confirmText:'Sí, borrar'});
    }


function exportAndPurgeArchived() {
  const archived = db.vehicles.filter(v => v.status === 'archived');

  if (archived.length === 0) {
    showToast('No hay vehículos archivados para exportar.', 'info');
    return;
  }

  // 1) Construir paquete de archivo
  const archivePack = {
    schema: 'kia_archive_v11',
    exportedAt: new Date().toISOString(),
    vehicles: archived
  };

  // 2) Descargar JSON
  const dataStr = JSON.stringify(archivePack, null, 2);
  const blob = new Blob([dataStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);

  const a = document.createElement('a');
  a.href = url;
  a.download = `kia_archive_${new Date().toISOString().split('T')[0]}.json`;
  a.click();
  URL.revokeObjectURL(url);

  // 3) Purgar del DB (reduce localStorage)
  // Seguridad: confirmación antes de borrar del sistema
  showConfirmDialog({
    title: '⚠️ Purgar vehículos archivados',
    message: '✅ Archivo descargado.\n\n¿Deseas PURGAR (borrar del sistema) ' + archived.length + ' vehículos archivados?\nEsto reduce el tamaño del localStorage.\n\n⚠️ Asegúrate de guardar el archivo descargado.',
    type: 'danger',
    confirmText: 'Purgar',
    cancelText: 'Cancelar'
  }).then(function(ok) {
    if (!ok) return;

    // Elimina del db principal
    auditLog('cop15', 'archive_purged', {type:'batch'}, archived.length + ' vehículos archivados purgados');
    db.vehicles = db.vehicles.filter(v => archived.indexOf(v) === -1);   // por identidad (v17.12)

    saveDB();
    refreshAllLists();
    updateProgressBar();

    showToast('Purga completada. Se removieron ' + archived.length + ' vehículos archivados.', 'success');
  });
}


function triggerImportArchive() {
  const input = document.getElementById('archiveFileInput');
  if (input) input.click();
}


function handleImportArchive(event) {
  const file = event.target.files?.[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = () => {
    try {
      const text = reader.result;
      const data = JSON.parse(text);

      if (!data || !Array.isArray(data.vehicles)) {
        showToast('Archivo inválido. No contiene "vehicles".', 'error');
        return;
      }

      // Store parsed data and show status selection modal
      window._importArchiveData = data;
      const modal = document.getElementById('importModal') || document.createElement('div');
      modal.id = 'importModal';
      modal.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.5);z-index:9000;display:flex;align-items:center;justify-content:center;';
      modal.innerHTML = '<div style="background:#fff;border-radius: var(--radius-2xl);padding: var(--space-xl);max-width:380px;width:90%;">' +
        '<h3 style="margin:0 0 8px;color:var(--text);">Importar ' + data.vehicles.length + ' vehículos</h3>' +
        '<p style="font-size: var(--fs-sm);color:var(--muted);margin-bottom: var(--space-lg);">Selecciona el estado destino:</p>' +
        '<div style="display:grid;gap: var(--space-sm);">' +
        '<button onclick="executeArchiveImport(\'registered\')" style="padding: var(--space-md);background:var(--info-fill);color:#fff;border:none;border-radius: var(--radius-xl);cursor:pointer;font-weight:600;">Registrado</button>' +
        '<button onclick="executeArchiveImport(\'in-progress\')" style="padding: var(--space-md);background:var(--warn-fill);color:#fff;border:none;border-radius: var(--radius-xl);cursor:pointer;font-weight:600;">En Progreso</button>' +
        '<button onclick="executeArchiveImport(\'ready-release\')" style="padding: var(--space-md);background:var(--ok-fill);color:#fff;border:none;border-radius: var(--radius-xl);cursor:pointer;font-weight:600;">Listo para Liberar</button>' +
        '<button onclick="executeArchiveImport(\'archived\')" style="padding: var(--space-md);background:#64748b;color:#fff;border:none;border-radius: var(--radius-xl);cursor:pointer;font-weight:600;">Archivado</button>' +
        '<button onclick="this.closest(\'#importModal\').remove();" style="padding: var(--space-sm);background:var(--surface-alt);border:none;border-radius: var(--radius-xl);cursor:pointer;">Cancelar</button>' +
        '</div></div>';
      document.body.appendChild(modal);

    } catch (e) {
      console.error(e);
      showToast('Error leyendo el archivo. Asegúrate de que sea un JSON válido.', 'error');
    } finally {
      event.target.value = '';
    }
  };

  reader.readAsText(file);
}

function executeArchiveImport(targetStatus) {
  const data = window._importArchiveData;
  if (!data) return;
  const modal = document.getElementById('importModal');
  if (modal) modal.remove();

  let imported = 0, skipped = 0;

  data.vehicles.forEach(v => {
    if (!v?.vin) return;
    if (db.vehicles.some(x => x.vin === v.vin && vehicleIsLive(x))) { skipped++; return; }

    const clone = structuredClone ? structuredClone(v) : JSON.parse(JSON.stringify(v));
    clone.id = nextVehicleId();
    clone.status = targetStatus;
    clone.timeline = clone.timeline || [];
    clone.timeline.push({
      timestamp: new Date().toISOString(),
      user: 'Sistema',
      action: 'Importado desde archivo. Estado: ' + (CONFIG.statusLabels[targetStatus] || targetStatus),
      data: { status: targetStatus }
    });
    db.vehicles.push(clone);
    imported++;
  });

  saveDB();
  if (imported > 0) auditLog('cop15', 'vehicles_imported', {type:'batch'}, imported + ' vehículos importados desde archivo');
  refreshAllLists();
  updateProgressBar();
  window._importArchiveData = null;
  showToast('Importación: ' + imported + ' importados, ' + skipped + ' omitidos por duplicado.', imported > 0 ? 'success' : 'warning');
}


function exportSingleArchivedVehicle(vehicleId) {
  const v = db.vehicles.find(x => x.id == vehicleId);
  if (!v || v.status !== 'archived') return;
  const pack = { schema: 'kia_archive_v11_single', exportedAt: new Date().toISOString(), vehicles: [v] };
  const blob = new Blob([JSON.stringify(pack, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'kia_archive_' + v.vin + '_' + new Date().toISOString().split('T')[0] + '.json';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return true;
}

function deleteVehicleCascade(vehicleId) {
    if (!_cascadeGate('test.delete', 'eliminar vehículos')) return;
    const v = db.vehicles.find(x => x.id == vehicleId);
    if (!v) return;

    // Count what will be removed in each module
    // v23: por identidad. `note.includes('VIN: ' + vin)` es inseguro por prefijo —
    // borrar KNA123 se llevaba también la evidencia de KNA1234.
    const _esDeEsteVeh = t => typeof tpTestedVin === 'function'
        ? (tpTestedVehicleId(t) === v.id || (!!v.vin && tpTestedVin(t) === v.vin))
        : !!(t.note && t.note.includes('VIN: ' + v.vin));
    const tpCount  = (typeof tpState !== 'undefined' && tpState.testedList)
        ? tpState.testedList.filter(_esDeEsteVeh).length : 0;
    const invCount = (typeof invState !== 'undefined' && invState.usageLog && v.vin)
        ? invState.usageLog.filter(u => u.vin === v.vin).length : 0;

    const lines = ['• COP15: <b>' + (v.vin||'?') + '</b> — ' + (v.status||'')];
    if (tpCount  > 0) lines.push('• Plan Manager: ' + tpCount  + ' registro' + (tpCount >1?'s':'') + ' de prueba');
    if (invCount > 0) lines.push('• Inventario: ' + invCount + ' registro' + (invCount>1?'s':'') + ' de uso');

    showConfirm(
        '<p style="margin-bottom: var(--space-sm);">Eliminar <b>' + (v.vin||'?') + '</b> permanentemente de:</p>' +
        '<div style="background:rgba(239,68,68,0.1);border:1px solid rgba(239,68,68,0.3);border-radius: var(--radius-lg);padding: var(--space-sm) var(--space-md);font-size:12px;line-height:1.9;">' + lines.join('<br>') + '</div>' +
        '<p style="margin-top: var(--space-sm);font-size: var(--fs-sm);color:var(--muted);">Esta acción no se puede deshacer.</p>',
        function() {
            // 1. COP15 — con marca de borrado, o el sync lo vuelve a traer (v24.2)
            if (typeof vehicleTombstone === 'function') vehicleTombstone(v);
            db.vehicles = db.vehicles.filter(x => x !== v);
            if (activeVehicleId == v.id) activeVehicleId = null;
            saveDB();
            auditLog('cop15', 'vehicle_deleted', { type: 'vehicle', id: v.id, label: v.vin }, 'Eliminado desde Historial (estado: ' + (v.status || '?') + ')');
            // 2. Test Plan testedList
            if (typeof tpState !== 'undefined' && tpState.testedList) {
                tpState.testedList = tpState.testedList.filter(t => !_esDeEsteVeh(t));
                if (typeof tpSave === 'function') tpSave();
                // v23: era `_tpInvalidateCache` (con guion bajo), que solo tira
                // `_tpCache.planHash`. El invalidador real es `tpInvalidateCache`, que
                // además tira el análisis, las familias y el tablero — sin él, borrar un
                // vehículo dejaba la cobertura vieja en pantalla.
                if (typeof tpInvalidateCache === 'function') tpInvalidateCache();
            }
            // 3. Inventory usage log
            if (typeof invState !== 'undefined' && invState.usageLog && v.vin) {
                invState.usageLog = invState.usageLog.filter(u => u.vin !== v.vin);
                if (typeof invSave === 'function') invSave();
            }
            // Refresh UI
            refreshAllLists(); updateProgressBar(); renderHistory();
            if (typeof tpRefreshFamilies === 'function') tpRefreshFamilies();
            if (typeof tpUpdateBadges    === 'function') tpUpdateBadges();
            showToast('Vehículo eliminado y datos relacionados borrados', 'success');
        },
        { title: 'Eliminar vehículo', type: 'danger', confirmText: 'Eliminar permanentemente' }
    );
}

function batchDeleteVehicles() {
    if (!_cascadeGate('test.delete', 'eliminar vehículos')) return;
    var ids = histSelectedIds();
    if (ids.length === 0) { showToast('Selecciona al menos un vehículo', 'warning'); return; }

    var vins = ids.map(function(id){
        var veh = db.vehicles.find(function(x){return x.id==id;});
        return veh ? (veh.vin||'?') : '?';
    });

    showConfirm(
        '<p style="margin-bottom: var(--space-sm);">Eliminar <b>' + ids.length + ' vehículo' + (ids.length>1?'s':'') + '</b> y todos sus datos?</p>' +
        '<div style="background:rgba(239,68,68,0.08);border:1px solid rgba(239,68,68,0.25);border-radius: var(--radius-lg);padding: var(--space-sm) var(--space-md);font-size: var(--fs-sm);max-height:120px;overflow-y:auto;">' +
        vins.map(function(vin){return '• '+vin;}).join('<br>') + '</div>' +
        '<p style="margin-top: var(--space-sm);font-size: var(--fs-sm);color:var(--muted);">Esto borrará también sus registros en Plan Manager e Inventario. No se puede deshacer.</p>',
        function() {
            ids.forEach(function(id) {
                var veh = db.vehicles.find(function(x){return x.id==id;});
                if (!veh) return;
                if (typeof vehicleTombstone === 'function') vehicleTombstone(veh);
                db.vehicles = db.vehicles.filter(function(x){return x.id!=id;});
                if (activeVehicleId == id) activeVehicleId = null;
                auditLog('cop15', 'vehicle_deleted', { type: 'vehicle', id: veh.id, label: veh.vin }, 'Eliminado desde Historial en lote (estado: ' + (veh.status || '?') + ')');
                if (typeof tpState !== 'undefined' && tpState.testedList)
                    tpState.testedList = tpState.testedList.filter(function(t){
                        if (typeof tpTestedVin !== 'function') return !(t.note && t.note.includes('VIN: '+veh.vin));
                        return !(tpTestedVehicleId(t) === veh.id || (!!veh.vin && tpTestedVin(t) === veh.vin));
                    });
                if (typeof invState !== 'undefined' && invState.usageLog && veh.vin)
                    invState.usageLog = invState.usageLog.filter(function(u){return u.vin !== veh.vin;});
            });
            saveDB();
            _histSel = {};
            if (typeof tpSave       === 'function') tpSave();
            if (typeof tpInvalidateCache === 'function') tpInvalidateCache();
            if (typeof invSave      === 'function') invSave();
            refreshAllLists(); updateProgressBar(); renderHistory();
            if (typeof tpRefreshFamilies === 'function') tpRefreshFamilies();
            if (typeof tpUpdateBadges    === 'function') tpUpdateBadges();
            showToast(ids.length + ' vehículo' + (ids.length>1?'s eliminados':' eliminado') + ' correctamente', 'success');
        },
        { title: 'Eliminar ' + ids.length + ' vehículo' + (ids.length>1?'s':''), type: 'danger', confirmText: 'Eliminar ' + ids.length + ' vehículo' + (ids.length>1?'s':'') }
    );
}

// ── [Fase 5.3] La línea de tiempo se acorta soltando solo lo rutinario (timelineTrim, 3.38.2) ──
function compactTimelineEntries() {
    var changed = false;
    (db.vehicles || []).forEach(function(v) {
        var t = timelineTrim(v.timeline);
        if (v.timeline && t.length !== v.timeline.length) { v.timeline = t; changed = true; }
    });
    return changed;
}


// ======================================================================

// [M13] GENERADOR PDF COP15-F05]
// ======================================================================

const KIA_LOGO_B64 = 'data:image/png;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/4gHYSUNDX1BST0ZJTEUAAQEAAAHIAAAAAAQwAABtbnRyUkdCIFhZWiAH4AABAAEAAAAAAABhY3NwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAA9tYAAQAAAADTLQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAlkZXNjAAAA8AAAACRyWFlaAAABFAAAABRnWFlaAAABKAAAABRiWFlaAAABPAAAABR3dHB0AAABUAAAABRyVFJDAAABZAAAAChnVFJDAAABZAAAAChiVFJDAAABZAAAAChjcHJ0AAABjAAAADxtbHVjAAAAAAAAAAEAAAAMZW5VUwAAAAgAAAAcAHMAUgBHAEJYWVogAAAAAAAAb6IAADj1AAADkFhZWiAAAAAAAABimQAAt4UAABjaWFlaIAAAAAAAACSgAAAPhAAAts9YWVogAAAAAAAA9tYAAQAAAADTLXBhcmEAAAAAAAQAAAACZmYAAPKnAAANWQAAE9AAAApbAAAAAAAAAABtbHVjAAAAAAAAAAEAAAAMZW5VUwAAACAAAAAcAEcAbwBvAGcAbABlACAASQBuAGMALgAgADIAMAAxADb/2wBDAAUDBAQEAwUEBAQFBQUGBwwIBwcHBw8LCwkMEQ8SEhEPERETFhwXExQaFRERGCEYGh0dHx8fExciJCIeJBweHx7/2wBDAQUFBQcGBw4ICA4eFBEUHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh4eHh7/wAARCAF3AwcDASIAAhEBAxEB/8QAHQABAAEEAwEAAAAAAAAAAAAAAAgBAgYHAwUJBP/EAFoQAAECBAQDBAMJCwcJBwQDAAEAAgMEBREGByExCBJBE1FhcSI3gRQyQnR1kbGz8AkYI1Zic5OhwcLRFRYXJFJysiczNDU2OIKElCZDRGOi4fEoU4OSw9Ly/8QAFgEBAQEAAAAAAAAAAAAAAAAAAAIB/8QAFhEBAQEAAAAAAAAAAAAAAAAAABEB/9oADAMBAAIRAxEAPwCZaIiAiIgIiICIiAiIgIiICIiAiIgIiICIiAiIgIiICIiAiIgIiICIiAiIgIiICIiAiIgIiICIiAiIgIiICIiAiIgIiICIiAiIgIiICIiAiIgIiICIiAiIgIiICIiAiIgIiICIiAiIgIiICIiAiIgIiICIiAiIgIiICIiAiIgIiICIiAiIgIiICIiAiIgIiICIiAiIgIiICIiAiIgIiICIiAiIgIiICIiAiIgIiICIiAiIgIiICIiAiIgIiICIiAiIgIiICIiAiIgIiICIiAiIgIiICIiAiIgIiICIiAiIgIiICIiAiIgIiICIiAiIgIiICIiAiIgIiICIiAiIgIiICIiAiIgIiICIiAiIgIiICIiAiIgIiICIiAiIgIiICIiAiIgIiICIiAiIgIiICIiAiIgIiICIiAiIgIiICIiAiIgIiICIiAiIgIiICIiAiIgIiICIiAiIgIiICIiAiIgIiICIiAiIgIiICIiAiIgIiICIiAiIgIiICIiAiIgIiICIiAiE2FyrXPa0Ek2A6oLkVA4EAjUEXS4vZBVEBuiAiIgIiICIiAiIgIiICIiAiIgIiICIiAiEgC50VLi9kFUVA4HYpcIKoqXCXCCqKlwlwgqipcJcIKoqXCXCCqKlwlwgqipcIHNPVBVFS4VQboCIiAiIgIiICIiAiIgIiICIiAiIgIiICIiAiIgIiICKlwlwgqipcJcIKoqXCXCCqJcKhcAd0FUVA4FVQEREBERAREQEREBERAREQEREBERAREQEREBLhFwTMRkFj4kSIyHDaLuc4gAW6koOZxXUYlr9Jw1SYtTrc9AkpWELl73gadw71pTOviWwzg+HFpOGnMrtaAIcWE9hBOvvndT4C6hxmLmDinH1XfUMR1KJHF7wpdp5YUIdzWhBILN/iwmok0Kfl3LCHBYfwk9Ns1iG+zWDYeN9VKrL+oTNWwTRalOOa6ZmZCDFjFuxe5gLre0leVS9ScpfVph75OgfVhBlLAANFVUaqoCIiAiIgIiICIiAiIgIiICIiAiIgIi447msZzvcGtaCS4mwA8UHIdl1eIK1SqDTotRq87BlJaE0uc+IdgO4dVpnO3iPwrgcRKVRIrK5Ww1wdDgH8FBNtOZ+2/QX/WoaZkZj4tzCqTpzEVUjxYIcexlA60KEN9Giw9u6CVGPOLrDdNnDK4SokaucjnNdHjROxh6bEaEkb+eiwwcY2Irk/wAy5AgnT+vHbuHod11FxXIJQjjGxF+JUgf+fOu1/gef23DjGxF+JUgf+fOu1/gef23i8iCUP342IrXOCpD/AK8+H5Hn9t3342Ir2OCpC+n/AI867fkef23i8FR4sSQOlyALX9qCUQ4xsRfiVIG29p8+H5Hn9t3342IrXOCpD/rz4fkef23i89sQQ2xuyjtgP9FkV0Mhl/73UqljYu6A2QSiHGNiL8SpA/8APnXa/wADz+24cY2IvxKkD/z512v8Dz+28XkQShHGNiL8SpA/8+ddr/A8/tuHGNiL8SpA/wDPnXa/wPP7bxeRBKH78bEf4kyBHX+vn/8Ap5rklOMirNmGmbwLJmET6Zh1B3MB15R2ftsT7VFpEHpfk9mxhjMylGYosSJBm4QHbykawiQzv0Oo8VsFuy84OFWuTVEz0oIlnvDJ+M2UigG12vcBr3r0eCC5ECICIiAiIgIiICIiAiIgIiICIiAiIgIiICXRWPtf2WvZBevkq9SkaTT4s9UZqFLS8JvM+JEdYALW2cuduEcuZItjTTKjVXAiFIyzwXE23cdmjzUIM3s28W5l1F0SrzZlqc114FPguIhQx0v/AGj4nuQSfzC4scI0WaiSeF5CNXorHEOil/ZQSR0DiCT01ssDfxkV8uPJgmSA6Az5JG/5HkovIglAeMjEPTBUj/1x8fyPJDxkYh6YKkf+uPj+R5KL6IJQHjIxD0wVI/8AXHx/I8k+/IxD0wVIj/nneP5Hkovogk+eMivjX+ZkkLHYzx18PefbT27Kyj4ocN4vq0KjV6nPoU7GIbBeYofCe49L6W/bdQWVOd8J7IsN5hvhuD2vBsWkG4KD1sh3cGkkba27+9cywLISuTeI8pMOVadcXzMWRhiLEO73BoBd7VnqAiIgIiICIiAiIgIiICIiAiIgIiICIrXPDSAeuyC5cb3WXWYmxDSMPUqJUqzPQJKVhglz4rw0aAmyiXnRxUzU2Y9Gy7h9hBN2mqRAeb/gbYW9t0Eis1c28H5cyTnVypQjPFl4MjDPNGi92gvyjxOihfnLxAYvzBc6RlYz6LRr3EtKvLYkX++8a+zZamqk9P1SffP1Gdjzc1F1iRYruZxP7PJfPboCbdL7/OgoBqT1O5PVVsFUXta+iDZUlavUnKX1aYe+ToH1YXlsd16k5S+rTD3ydA+rClTKWqqo1VQEREBERAREQEREBERAREQEVCbGypzi9kFy4y8cxAcD4DdfDiCu0mgUqNVKzPy8jJQRd8aM/laPaom5zcVMR7YtHy6gtAILYlSi3PX4DdLHxJPRBInNXNHCeXVMdM1+ow2zBbeFKMPNFiHyGoHioX5z8Q+LseCJIU6I6iUYkjsYDrRIrdvTO/zWC1HWarVK5UIlSq8/FnZuIbuixXcxP7B7F8lgNr/OgqSSS5xLnE3JJuSe9UVUVJWk3N1cit1sTbQalBci43H0bnQE2B71ufKDh5xjjvsZ+da6h0V3pdvHYe0iDS3Kzrfv6fMimo6TIVCr1KDTqXJx52cjGzIMFhc4+OnRSjyX4U40xEgVbMSKYcIgRG0yC7V1+kRwNx00FlIvK7KjB2XlOEtQ6eHTDh+Fm4/pxYh3vfprtbZZzyjbp08FlEU+OPD9EoWV2HpGkUuUk4MKcc1ghQwCNG313PmodEAuLjqTqSVNn7oELZf0L4+f3VClaCIiJEREBERBnnDrb+nHCGmv8qQPrGr0zaABoOi8zOHX144Q+VIH1jV6ZjYLNUuREWAiIgIiICIiAiIgIiICIiAiIgIioTbvQVVFQPF9dFp/O3PzCeXUCNJQ4gqlcFw2Tgu95pu47Af+6DZ9erlLoNNi1KtT8vISkIXfFjRA1o07z18FELPDilmqlCmKJl6IkpLm7IlSiNs9468jSNulyPnWkMzcysXZiVP3ZiGou7BhJgScElsGECb6Nv8ArKw0oOSdmZmdm4k7OzESZmIpJfFiO5nOPiuNWnporlSRERAREQEREBWRDZpPgVerIvvT5IPSHhV9Q2FvibfoW01q3hV9Q2FvibfoW0gs1QiIsBERAREQEREBERAREQEREBERBS42vqtOcQueVFyykXScuwVKvxWfgJVrrNZf4T3a2t3LYmPa7BwxhCrV6O7lZJSroo9H4VvRHtJC8vsS1qfxJiCdrlUiuizU3GdEcSbhtzcAdwGwHgg7fMXMHFeYNVdUMS1GJHHMTCl2m0KEOga39qxYNs7mABaBudCPIK5EBERUkREQWr1Jyl9WmHvk6B9WF5bL1Jyl9WmHvk6B9WFKmUtVVRqqgIiICIiAiIgIiICIiAlwiwXNDM/CGXlPdM1+psZMFvNBk4V3xox6AAbeZsEGbxHsaC57g0AXJJWjM6OI/CeCWx6ZRiK9WwC3s4JtCgu/Ld177C99FG3OXiLxfjkRabSIkSh0Zzj+DhROWLFb+W4bd9gTr1Wk7C+gOu9+p70GX5k5kYvzAqPurEdTiRYTXEwpRhIgwwTewCxEjTVunmiuQUGyqiKkqHQXTrZVtfQfTZc1Ip8/V6hDp9Lk487NxSA2FBhlzt/1dNUHBcd6yvLzLvFmP6nDk8N0t8ZrncrpmJ6MKH4lx8ul1v8AyW4Uo8yyDWMxpjs2OaHMpkJx5rnpEcPoBKlhhyh0rD1KhU2jU+BJSsFoa2FBYGjQfrPig01kxw2YUwYINUrtq9WRZ4fFhgQYLvyG66g9SVvmHCY1oaxjWtAtygaKoCvCxQiIsEZfugnq/oXx8/uqFCmv90E9X9C+Pn91QoWgiItSIiICIiDPOHX144Q+VIH1jV6ZjYLzM4dfXjhD5UgfWNXpmNgs1S5ERYCIiAiIgIiICIiAiIgIiICoCCLg6I4Aggrie4NaXucALX10ACDmuO9dHi/EtEwrSolVr9SgyEmwG74jrXIF7AdT4LU+eHEThbAkOJTaNFh1quOBAhQXXhwj3vdt02Fz4KFWYuPsU4+rDp/ElUjzVieygc1oMEXOjWjTrv1Qbnzu4oKziB8xSMDMdTKW4FjpuIPw0YHqB8EfOo4xIj4sR8aK974jzzOc43Lie8q3XmJdcu7ybkqqAqBVRUkREQEREBERAREQFZF96dL6K9WRfenyQekXCr6hsLfE2/QtpBat4VfUNhb4m36FtILNUIiLAREQEREBERAREQEREBERAREQac4xpz3HkHXzd47YQoXo9bxG7+C872AAW6jdegvGyP8AIJVR/wCbB+savPsIKoiKkiIiAiIgtXqTlL6tMPfJ0D6sLy2XqTlL6tMPfJ0D6sKVMpaqqjVVAREQEREBERARWl2/h0CtfFa0EnQAXJOw80Fzza2q+Ct1ml0SnRJ+rVCXkpWG0udFjRA1oAFzqVprOriLwrgzt6RSTDrlaZ6JgwnWhwzb4ThfrpbdQuzGzIxfmDUTNYiqsSLBa4mDKwzywoIJvYNG/mblBIjOvisu2PSMumNLjdjqnFYbDW14bT18SPEKLFcqtTrdSi1GszsxOzkVxc+LHcS65Ovl5L4uUWturkBUVUVJERUJAFri/wCxANtyCT01VLHmAB1OtrrKst8v8UZhVVslhqmxJhoI7WOR+Cgjvc7ZTLyV4a8K4O7GpV8iuVljmxA97eWFCdb4LepBvqSgjbkvw+Ywx92U/UIUWiUUm5jzDLRYo/IafZY2spo5XZV4Qy7prJahU2GZm34WcijmixD3knb2LPYcOHDhiGxjWsaLBoFgB3JZYKt96FWwRFihERAREQRl+6Cer+hfHz+6oUKa/wB0E9X9C+Pn91QoWgiItSIiICIiDPOHX144Q+VIH1jV6ZjYLzM4dfXjhD5UgfWNXpmNgs1S5ERYCIiAiIgIiICIiAiK0uPz+CC5UXHFjCG0l9gBrclR+zx4mMPYTbNUfCjodYrUO7HvbrBgOsRqepBGo6INxY8xnh3BVFi1XEVTgyUBgJAc703+DW7n2KFueHEpiLF5i0jCvbUOkG7XRWG0aKP73wR4brT2NsX4hxnWYtVxDUYs3MRHEgH3jBcmzR3C/XVdKgrEe6LEdFe5znPJc4uJJJPUk6/OqIdTe1vBFSVBpsqoqIKqio0uOpAtewtrr0W9sk+HLE+OPc1Wr5jUSiOs9rnw7RY7NdGg2sDprY7oNR4OwtiDF9YZScOU2PPTbhqGCwZrYOc4+i0X6lSGrPDRI4QydruJMRT8WbrstJGLChwHWhQSP8R177aKVOXuBcM4EpDKZhymQ5WEAOeITzRIpHVzjuV0vEjDa/JDFQNxaQc7TwIKDzPafRB8FerWD0ArkBERAREQFZF96fIq9WRfenyKD0i4VfUNhb4m36FtILVvCr6hsLfE2/QtpBZqhERYCIiAiIgIiICIiAiIgIiICIiDSXGz6hap+dg/WNXny3b2n6V6DcbPqFqn52D9Y1efLdvafpQXIiKkiIiAiIgtXqTlL6tMPfJ0D6sLy2XqTlL6tMPfJ0D6sKVMpaqqjVVAREQEREBCvgrtYpdEp0Wfq0/LyUtCaXOiRXgCw+lRPzn4qnuMxSMupezmuMN1UmGAt33htO/mQgkVmZmVhLL2nOm8Q1FsOIReHLQ/SixD3AKFucvEXi7HQi0ymPiUOjP0MKE/8JGb+W4dPALT1bq1TrVUj1Srz0WfnI5JfEjOJdqb6HoN9AvjaLDcEdLILjcm5NygFzrbQaWCqipIiIgIia9AT4Dqg56XT5+qz8Kn0yTjTk3FIEODBbzOdc2UpMlOFaZmDBq+Y0fsmAgtpkEX5h+W64t3WsfMrKOCKo5dzGGvcdNp8vK4sl/9NdG9KNGadnscfg2FuUHSx71JoboOtw3QKRh2mQqZQ6dLSEnCaGshQWBoAH0+1dqAb3KqNkWaCIixQiIgIiICIiCMv3QT1f0L4+f3VChTX+6Cer+hfHz+6oULQREWpEREBERBnfDr69MH/KcH6xq9NV5lcOvr0wf8pwfrGr01WapVERYCIiAiIgIiICE2S471wzcaDAlnxo0aHChMF3Pe4ANHeT0QcheNrG6xHMfMLC2AaO+o4hqUOCQPwcFpBixnWJDQPYd1pLPHiepWH4seh4FDKrUm/g3zztZeE7uH9sjyt4qH2KMQ1zFNXi1fEFRmKjNRLWfEfflH9loJ9FvgEG2M6uIXFOPvdFLpXa0OgvNjAa68WO3ue4W08FpLkIvsT46+xXbIgsY0t3dcdABayvRFSRUVVWGO0ishw29pEebMYAXFx7gB1QUWQ4FwXibHFXFLwzTIk5FtzRIm0OG24F3O9q3JkXw0V/FL4NZxoyLSqS702y/NaPGHTbVoOu5BUzMGYToGD6PCpGHaXAkZVgFxDaA55/tOO5PiUGocieG7DuCGS1YxEIVZr7fS5nNHYwHdzAdz+UfmW+WtDRYAAdwV6ussHGAb+CwHiN9SOK/k5/0hbCste8R3qSxX8nP+kIPM9vvR5Kqo33o8lVaCIiAiIgKyL70+RV6si+9PkUHpFwq+obC3xNv0LaQWreFX1DYW+Jt+hbSCzVCIiwEREBERAREQEREBERAREQEREGkuNn1C1T87B+savPlu3tP0r0G42fULVPzsH6xq8+W7e0/SguREVJEREBERBavUnKX1aYe+ToH1YXlsvUnKX1aYe+ToH1YUqZS1VVGo64GiCqLjLjpvYrDszczcIZeU8zOJKoyDFLS6FLM9KLF8GtQZg97GuLeaxOpJK0jnNxG4TwQ2PT6O+HXK0y4EGE+8KGenO8aewG6jZnNxF4sxtEj06jPiUOilxHJCdeM8bXLrA950stJAlz3Pc8vc7UuJvcoMxzLzLxfmHUnzOIarFiQLns5OE7lgQQTewaN+m91iCIgIiKkiIiAiIgINDtdEQfbh2tVTDtalqrRp2JJzku8Phxobra6Gx7xpsvQDh4zmpOZNA9zTcSDJ4glg0TMrzBvaaD8Iy+7SegvbruF55L7sN1up4drUtWqRMGWm4DwWRGnQa35T3tPj3eCD1iZ71VWneHTOanZm0YS0d8KXr8rCHuuVBsXagGI0f2bkfOtvwySSCb20v3rBeiIsUIiICIiAiIgjL90E9X9C+Pn91QoU1/ugnq/oXx8/uqFC0ERFqRERAREQZ3w6+vTB/wApwfrGr01XmVw6+vTB/wApwfrGr01WapVERYCIiAiIgLjJPNrttbvXBPTsCRlok1Nx2QYEJpc+I82aAovZ48VMpIti0TLtjJuasWxKlEN4cM2+APhed0G8c1cz8KZcUh07XqhD90ObeDKQ3Axop8GjUDxOig/nNnvjDMSaiS7YxpFFBIhyUu6xcO979ye8bLWtcrFTr1UjVSsT0adnIzi58SI7rvoNgPAL4kFjgNGEcovfe4ae+/VcipbVFSVURUcSBo0ny6IKorpaHFmphktKsfHmHnlEJjLuJ8O9SXyN4YKpWHQK3j0xKfIn0m05otGiDe7j0HhbVBpHLTLrFWYlYZT8OU972tce2mnaQoI2JJOhPhe6mvkfw/YXy8hwqjUWQaxXOX0pmLDuyEevZtOg87XW2cLYdomGaTCplBpsGQlIbQGw4YOlh3m5XbLKLYQa1vK3p0V1kRYoREQFr3iO9SWK/k5/0hbCWveI71JYr+Tn/SExmvM9vvR5Kqo33o8lVUwREQEREBWRfenyKvVkX3p8ig9IuFX1DYW+Jt+hbSC1bwq+obC3xNv0LaQWaoREWAiIgIiICIiAiIgIiICIiAiIg0lxs+oWqfnYP1jV58t29p+leg3Gz6hap+dg/WNXny3b2n6UFyIipIiIgIiILV6lZS+rTD3ydA+rC8t16j5UuazLPDxc4ACmwCTfYdmFkUygGxsvgrtZplEpsWo1achSUrCF3RIrrALT2dPEZhLArYlPpL4ddrIB/AQX2hwz+U/b5lDDM7M3F+YdQMxiCpxYku1xMGUY7lgwxe49EaEja5SCQudPFULxaPlvADybsfVJhtgLb9m3rfvNj1UVq5VKnXKlGqVYqExOzke/PGiuuTr07l8XwbXOmgHgqpBQAjVp5T3t0KAWFlVUWpVRUuO9AQXWB/h86C1pBsRcjwQXcbNHM7oBqspy+y9xdj2ptksN0mLMB7uV0w4ckFg6lzzp81z4KZeSnDThrBjoNWxE2DXay0AjtWc0GCba8rToTfY2+lBBapU6fpwl3T8lMSjJmGIsB0dhb2jbXuF8l9trHXQr03zfyzoGY+E30WqQGQosNpMnMMbZ0u+xDSLdNdl53ZmYGr2X+K5ihV6XLHAkwIwA5JiHezXgjvA2QY4ioTbv+ZEFUREBW8t97Hv03VyIPtw5W6nhyuylco83FlJ6VfzQ4rRpzf2T+SdVP/hzznpmY9EZKTRMvX5ZnLMS5cCHgfDb4H9hXnhYa36i1vBffh2tVTDlbla1RZ+PJz8m4PgxmnUW+Ce9p2I2IJvog9Yuf0g22+xvpZXrTnD1nPScy6MIMy6DJ16Va0TMs51uf8tnQg/Pe+g0W4brIpciDUAosBERAREQRl+6Cer+hfHz+6oUKa/3QT1f0L4+f3VChaCIi1IiIgIiIM74dfXpg/5Tg/WNXpqvMrh19emD/lOD9Y1emqzVKoiLAVHOA7yVW6+CuVSQo9Pi1CpzcCUlYTS58aO8NY3zKD7C8XsNVrvNzOPB2W0i41ib7eoOYXQZKXIdEedbX19EX0JO3ctDZ4cU7nOmKHl2CWhxY6pvaQCO+GDY+0hRUqk9PVSpRqjUpuNNzcdxdFjRXFznk+KDYecec+MMyZt8KdmhI0dpPZU+CSG2vu8/Cd4rWouBoSO9AXC5F+Y7udrcFVQUF7Wvp3KqIqSK25JIaL23PRVFibXHtXLISc5U5uHJU+TjTcy82hwIDOZz/YOiDg59QNPnWcZYZXYuzFnRAolPcyUDgIs5HaRDaPm1+2q3rkbwsRppsGu5iO7OF6L4VLhO1Ot/whB0HgFLWi0inUanQqfSpKBJykIWZChNDQEGtsmMi8I5cwmTcOA2p1qw5p+YYLsNtezGvKLra/LoQNAUAN+llyLAGgREWKEREBERAWveI71JYr+Tn/SFsJa94jvUliv5Of8ASExmvM9vvR5Kqo33o8lVUwREQEREBWxBdpHgrl9dDpc1W6zJ0qRYYkxNRmwmNbublB6McLsJ8HIrCzXsc28kxzeYbtI0K2cF0eCqOMP4TpFEbZwkZOFAuDfVrQP2LvFmqERFgIiICIiAiIgIiICIiAiIgIiINJcbPqFqn52D9Y1efLdvafpXoNxs+oWqfnYP1jV58t29p+lBciIqSIiICIiAtq4wz5xrXsHUzC8pEh0anykq2BF9yuPaR+QWBLtS3S21r29i1UiKCLu533c86uc5wJJVEVUSIiICsPfcAbWuruo0JN9gd/DzW4sneHvGOPYkKem4RotEcQTHmYZ7R40PoN66X1QaipkjO1KoQ6fTJWPNzcV1mwoTC97ie4DdSiyX4VZyeZArGYcZ0rDuHNpcEjmcP/Md08gVI3KvKfB2XcgIFDkGxJogdtNx7PivI636a93l0WeIOpw3QKRh6nQ6bRKdLyErDaA2HBZyiw7+p9q7YCyKqCx+2qwbOHLahZlYXdRqzB7OK305aZh6PgvG2vd4eKzxUQeWmZ2Bq7l9iiPh2uSz2Pa7mgxvgTDLkNeD02Ol1jK9N84Mt6BmXhqNRqzDDYzWl0rMs0iQH2IDr9R4LzwzNwJX8vMTxKFiKXAe27oEZtwyYb3tPggxlFayxFwQQe7ZXICIiAqX7tyLezYqqIPuw5W6vh2ry9Wo046TnJZwMGMx1iPySOoU/eHnOqkZoUeHJx+zk8QwWXmpUX5T+WwE35fo6rzyG+uy+/Dldq2G61LVejT0SUnYDrw4jDse494RT1jb70Kq01w5Z00zMyhiVnHw5PEEs0CZluYfhOnaMG9ibeV1uGHe2u5WQciIEWAiIgjL90E9X9C+Pn91QoU1/ugnq/oXx8/uqFC0ERFqRERAREQZ3w6+vTB/ynB+savTVeZXDr69MH/KcH6xq9NVmqVRdRiOvUrD1LjVKtVCXk5WC0vfEiODRbwvuVD/ADy4pKjWhHo+XzXyMkbtiT8QXiRR+QNgPO6Qb+zozxwllvKOlpiYh1CtOYTDkYD+Zw3ALyNGi42NjoVCDNnNfFmZVUdMVmefAkWn8DIQXEQWC9xcfCPS5WFz03NT83EnJ2YiTExFPM+JEddxPmuJaLWDQnp5q5UCqiREVp0fodO8j9SC5UJsCdPavqotJqNcqcOnUmRmZydi6Ngwm85PzbBS1yN4WYEo+DXMxXCPGsHwqdCdZkN3QvO7j1tpY73QaFyeyaxfmTNtiU+VMpSmPAjT8ccrAPyb++PkpvZOZN4Ty2k70+UZN1N4HbT0cF0Q2A0AOg1vsButiU2RkqZKQpKny8KWl2NDYcKG0NaAB4L61lFGiwVbBEWKEREBERAREQEREBa94jvUliv5Of8ASFsJa94jvUliv5Of9ITGa8z2+9HkqqjfejyVVTBETodSO5ARU0JFrA7G25Pkt4ZN8N+Lcbug1KtiLQqK513OiQyI8Rv5LTbQ9Dqg05Q6TU65VINMpEhMz81FdZsCAy7ie8m2g89FNjhjyCOBo4xRins4teey0GA1wLJYHU7fC28rLa+WmWuEcvqf7lw9T+ziuH4WYiHmivNgL36bdFmiAwnY7gK5UCqpUIiICIiAiIgIiICIiAiIgIiICIiDSfGoW/0EVTnBI7WF8/O236158t29pXo7xU0GaxDknXZSSgPjx4LGR2Q2e+dyODjbyAJ9nsPnE08rQHHr1I080FUVAbm1j8yX8/mVJVRUul0FUVLpdBVFS/n8yXCCqKlwvopsjPVSdhyFNlI83MxTyshwW8zig+ca91ultysoy9wDivHlUbI4dpcSPcjnjuaRBhjvc63h0BW/8lOFWPUIMvWcw4xloR5Xw6ZBddxF7/hHDQX7hdS0w3hyi4cpMGl0SnS0jKQW2bCgsDQfE23Pig0vkxw1YWwfBg1HEYZXazYOPO28CCe5oO9u/Rb7hsZDa1kNrWNaLBrRYBV5NrlXWWCoREWKEREBERBbyNtYXssHzgy4oGZGGYtIq8BojNF5WZDfTgPtoQe5Z0rCwl1ydOi0eXOZ2BK7l5iePQq7BcC0ky0w0ehMMvoQe+2pCxbqLOv3r03zhy1oOZGFotIrMICM0F0rNNHpy7+hBXnfmdgavZfYnj0Wvy72EPPueYI9CYZ0cDt7N1oxlFQG5t9JsAl0SqipdLoCrrrYkaW0VLpdB2OHa1UsPVmXrVJmYkrNyrgYcRrtjbY+BFx7VPzhxzppuZNBhys1yStflYdpuBf/ADlgB2jPA93gV546+QOh8Quww7XKnhyuyddo04+Tn5SI10KK0kWA6O72nYjrqNlinq+HExOQ208FyLTHDlnXSMyKOJSdjw5TEEu3+sSzgB2o09JnePm8luUJBciBFgjL90E9X1D+Pn6GqE6nfx2UOaqeUcKoyrHRP5OmxEiNaNmO3cfAcv61BAk+/dfxv9vNaKoreYePzKt/P5lqVUVLpdBVFS6XQZ3w9xBDzvwk57mMaKlAJLnW05xc93RTLzw4gcLZfwItOkogrFcc0hkvCdZkI3Iu9+oGo21Xn3DiPhxGxIb3Mew8zXNNnNPmNVSI+JELnRHufEe7me9xJc4+JO6KZfmfmRirMSqe7MQ1CI+ExxdAlGkiDCv3DqVhtlcSDe9/ADYexNPsEAbKqpfz+ZLi9kSqit5h+xdrhjD1cxNVIdNoNLmahMuc0csGGXBtzYFxGgHmg6kv5bl1rDuOpW2clsi8X5jzTJoQXUqic9os7MtLS624ht+Edeth9C37kfwu0qi+5q3jvsqnPgB7JEawYR7nX9/5HTyUl5eDBloDIEtCZBhMHKxjG2DR3AIMKyoyqwhl1TGy9Cp7TMlgbGnIjQYsU2FyT022+lZzyjuVW7KqwA0W6qqIsUIiICIiAiIgIiICIiAte8R3qSxX8nP+kLYRWvOI48uSGKyb2/k9+wJ6hMHmg33o8lVUb70eS+6hUerV6oMp9Ep0zUJqIQGw4EMvIvprb3o8TZUyPiWY5a5Z4wzCnocCgU1/uUu5Yk5FBbBYL2JLrfQpD5NcKbC2Xq+YcYRCQ14pkJxFutojgdT0tspUUekU+jUuDTaTJwJGVgtDWQoLA1rQO4DRYRp/J3h0wjgUwajVOSt1lgDjHjwx2cN35DTe1r77reDGta0Na0Ad1lQCyuWELBLIiNEREBERAREQEREBERAREQEREBERAREQcEWGyK18OKwPY5pa5pFw4dxUas0eFGh4hrk1VsM1M0R8y7ndLubzQWv6kC19d7XUnEQQqHBvikkD+d1MHiITrH9Sfeb4q64upn6J/wDDz+281UW0Qq+83xV+N1M/RP8A4ef23Dg3xV+N1M/RP/h5/beaqJRCocG+KtP+11M/RP8A4ef23Dg3xT+N1M/RP/h5/beaqJRCr7zfFXXF1M/RP8PD7fTX7zbFH44Uvb/7T9/mU1ESiH1G4OJr3Wx1axiz3NfVkrB5X/O4Ed3/ALqQuWWU+CsvZYQ6DSmiZP8AnJuN+EiuOnwjsNNhbos8RKLAHB2pFvJXoiwEREBERAREQEREBERBZFHcFh2aWXeHMxaGaViCT7QMs6DGZpEhO72lZoi2iHdY4NpszTjR8YQfc4942ahEv9vKAPpXWng4xT0xfTP0T/4eX22msiUQp+84xT+N9M/RP/h5fbZ95xinpi+mfon+Ph9vomsiUQpPBxin8b6Z+if/AA8vtsPBxinX/tfTP0T/AOHl9tprIlEKfvOMU9MX0z9E/wAfD7fRUcHOJwdcW0xwtt2T/wCH2upqolEPsJcK2NsNYjkazTMcSUrMS0VrxEgwXcwA1seYWO3UHyUuZcPZDYHnmcGgEgbnqV9CJQREWD5KpIy1SkYsjOQIceWjNLIsN4uHNOhCi9j3hEp8/VY83hOuupkOO4vMrMNL4bD+TbW3mVKxEELPvNsTfjdTP0T/AOCtPBvim+mLqZb80/8Ah9tPFTVRbRCr7zfFX43Uz9E/+H20T7zfFX43Uz9E/wDh9tFNVEohV95vin8bqZ+if/D7aJ95vir8bqZ7IT/4fbTxU1USiFX3m+Kvxupn6J/8Ptp4p95vir8bqZ+if/D7aKaqJRCr7zfFX43Uz9E/+H20T7zfFX43Uz9E/wDh9vomqiUQqPBvin8bqZ+id/BVHBtigXP876Vf80/+CmoiURCw5wcRGzsN1fxe2JLA3eyThcrj4AuH61I7LzLnCmAqSJHDdJgSxIHaxiC6JFNrXc463/UsvRKOMDU9361e0eiLqqLAREQEREBERAREQEREBERAREQCsC4gpWYncmcUSspLxpiPEkXBkOE0ue43GgA1Kz1WxGNewte0OaRYg9UHn7kzw24xxm+FP16DMUCkA6mOzkjRR+S1wuPMhTPy0y0wngCltk6BTYcKJb8JNPaHRohsLku31tssya0NFmgADoFeFtAeSIiwEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAsEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERARLhEBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERARLjvRAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREuO9AREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQERCgxnMTGFGwNhqNiGvOjNkYL2scYLOZwLjYaX8V1+VmZmFcyqfNTuGJuJGZKxBDisjNDHgkXBtc6eKwrjQbz5FVVvMW+nD1Bt8MKMfCDjCLgrNSQgVF7pel4gYZYvePRc7mLWOB/vi2iD0Ebv8ArV6sYbi4NxuCr0Ba9zWzawdltMSsHEsaaEaaYXwocvBERzmg9RcW10us8jxmQIL40VwZDY0ucTs0AXJXmxxHYumMeZm1mtMhxTTZSJ7il3FujGsJF7jTV3MfIoPRXB9dkcTYck6/THRHSU8ztYHaN5XBt7WIubbLuFrrhrHLkZhQEWcJOxB6em5bFQEVgebG5HhZU5z1t7EHIit5j377JzG9kFyKgJVUBFaSQTqqcxtf50F6LjD3Ftxa6c53FiEHIiDZWucQTZBcis5j7UDiRrZBeisLiOl/JHOIsNNUF6K0uIJv0VA53W3fp3IL0VgLtdRZOf0+Xra+yC9FYXOv4eCpzkg8uvRByIrOY77jZUDz1IQciKznNr332ARr79UFz9uluq4jGhCKIZisD+jC4X+ZXPddmttRsoh1Gr1RnHHKU8VKeEo6MG9gIz+z3du29gEEwEVpLraWurhsgKjjZpJNgEde2lrr5Ky5wpM4QdRAf7PRKDlZGgxvRhRWRNLkNcDZVc4NbzE3FiSAon8CVUqc/irF7J+ozk22H7wR4znhvpja50UsIgvCcG2vYgdyDXuXOcWE8eYpqWHKJBqjZymm0d0xAaxh1I0IcSfenotjDZQ34MOz/pzxw5wHNzPDTbUfhH/wUx0F6LjLyG9bq7mN+lu8ILkXHzuvsLX6qvN/8IL0XG55BGnXoq8zu72FBQuANzcW3VkOPCim8KKx9twxwPkutxg6IMLVQw3ObEEtE5Sze/KdlHDgGqlTqUnis1CfnZzkmYZDo8V8QAkO6k76FBKZhuFcrIY13PX6VegLE6xmDg2lYpg4ZqFflYFYj8vZShJMR9yQ21vEFZYtF48yTqOJc+6VmMysysGUkex55RzXF7uTm2NrfC/+EG8ILua+9xbQjULkVjXehzC7gdduiqX2Fzt0QXIuNryWlxaQFXn7gddttUF6K25v4Kjn20B1O2miC9Fx87rXtaxG/VVc8g6C6C9FY1xLQSLaXsrXvIuOvSwQcqHZWcxuBbXr4KhiekW2uBuRqgqblYvEx/hGHjAYQfXJQVwkASdzz6t5h0ttruspWjpvJKejcQzM0G1iWEq1wd7lLD2hIhhu9tOvX9qDeLTqrlxg6/8Asrmk2B8EFyLiMUWG+vVXBxt3oL0VoRBcitvp3KnNYanbqgvRW8yoHaoL0TqiAiIgIiICIiAiIgIiICIiAiIgIUQoNI8azi3Ieqlpse0hD54jQo11/CkWf4XMMY4pcFzKhRZuK2NEhjUwzHfymwG4cQb+Cklxs+oaq/nYP1jV1vCpRpPEPDMyhz7OeWnmzUCIO4Oe8XHjqg2JkJjKXxxljSa1Cih8fshCmmlwLmRG6EG3sPtWfFQ/4QazNYHzZxHlTV4xZCMaI6UbFJB7RttBffmaG6eBspfoNQcWOOWYJyknzDick9U/6nK668xF3f8Apuor40wS7CPCrRp+YhdnP12oiajFzLPDLDkab7aAG3j7Fnmc0eLnDxQUjA8jEMWlUWIWzXLq0OY67yfaOX2rLuPaWgyeUNCk5dgZBgTjYTGjo1rAAP1INscNZ/yGYUd1dJ30H5blx56ZvUDK2iMjz5901KaBEpJsPpPIGpPc0aa+IV3Db6icKaXHuL99yjVS4Rzo4uZqHVLzVHpL39nCPpMMKG8ANPQXLr+wDpZBkdKrvE3mbDdVqEyBhulRHXgtiQ2Mu3w7T0j5/sIXBV8ccROVESHUcYScLENGhuAixmNY4BviYfvdBuVLiFLwoMFsKDCbDhsFmsaLAW6Cy4ajISs/IxpGcloceXjsMOLDcPRcDuP1oMWyhzEomZGFYVboz+SI13ZzMs8+nAiWBII7tRrsVp7CmcmMpDiMmsucYvp7ae+M+FKRIbOQuJIMM3J1FifmCwDJqJGyr4r5/BEJ0U0ypRjAhw+h5hdhHgCT7F33HHhuapNfw9mXS4Tmvl4zIMy8H4YIMPyFmv8AnQS3vrfbwVXPDRcjyWP5e4ilsWYKpOIZSIHsnpVkV1iPRcW+kD4g6Lrs4cVQsG5cVrEDyeeBLObB8IrgWw//AFFvzoNSSub2LcScSjsC4bdJGgScQCbivh3c5rNYlnAncGw22Pcti55Zs0HKygsm6j/WahNXbKSbHDniEDVxHRo0ufGy1FwLYUiikVrMKpMvM1aZdDgEjXkBu53kS4j2LCJqWOcnGDGkZ4uj0mkPcey5rN7KE4D9ZcPOyDIKNiDiYzRa+s0KHBw1SYjuaDzQms5m7iwiAuIOmo0VlSzFz8ykn4c7mBIwa7R3uDXxmMaQL9zmWAPmpbQZeDBgw4UGCyHDhtsxjRYNAFgBbouvxLQpLENCnaLU4LI0rOQXQXgtB5Q4WuL31G9/BB8WW2NqNj3CktiGhxhEl4vovbf0obwBzNPiLham4kc18S4Bx3hSkUX3KJWpk+6jHZcNAe0XB9t/Ytf8FlQmsO5mYvy9jxC6WhvMWXbqQ0tJB/8ATyr4PugDI0TG2EocuD2zpeKIdt+YvZa3tQbGzZzwrcTFkXAOU9JZXK5DcWTU01pfDlnD3wuDYEHQ306b2WGVmDxVYXpj8STVUgVCFLgxpiThthRCxrTzHRouRYHbpst18PGW0lgDA0s2Izt61PsbMVGafq58RwBLb9ACbexbLiwGRoTocVgex4LXNcLggjUINM5PZ9UDFOXlSxBiGPCpk3R23qEPpawIc0XJ1NwPELXjcxc7c3J6Yi5aUxlCoUJxhtnJnlD3g/C9LQm39kLTWWuAzjDPuqYKhTMaBRPdr41Qhw4lu0gw335Ljc+kbL0DotKkqNTIFOpspDlpWAxrIcNgsAAgiPP5j55ZOV+S/pHfCrNHmYpZ2vKwgjwcywBtc2Pd7FLDC1aksR4dkq5T4oiy07AbFhuBBtf4OndstacYVJlqnkVW40wwc8lyTEF1tQ4RGt+hxXz8GM7Hm8haUyK7m9zxI0Jlz0ERxH029iDvs+c2qPlXh6HNzcMzdSmTyyck12r7buPcB3+Gi0hSazxO5ls/lmjGWw1Soh5oIc1jLi3QRLuK6GjSbc5uLmdfU3umqPSX8zYL/SZ2cMj0Pa4u2U1JeBDgQWQoMJsNjRZrQNGjyQRInMy8+MoZuViZi06FWqM82izMJgdYd3OyzQRfrupNZe4uo2OMLymIqHMGLKzLb8p0dDcDYtcOhBBC5saUGSxJhmoUWflWTECagOYWvF/St6JF+oNioycDFTnKRi/F2AZmO50CSivfDYXXDXtfyOtbTZt0GdcQGa2JsEZpYVw7SGS/uCqGGJlz4ZLjzRC0hp6ECxVM5M852l4hOB8u6S+vYpLeWM1sNzmSzja1wNzqL93Wy1Tx9Tc1K5lYbjyr+WLAkhEhWGofzv1/UFvbhwy0g4NwjDqlShmPiSqgTE/NRfSiAkX5L2vYG6DVk/SeLKHLRK2a7KjkHOZGEYJszewuObw3v4rM+GzPKexrV4+C8XycORxJKNPKWjlEwGj0tCdHDU6aWF1vvlIBDb6+OyhhmBBZhzjgpUxTGMgOnIsAvaxtmkvYGvvr1F0G1s6cRZ607GrpXAVAl52kGC20R0PmPNd1+vQW8fBRgm6tmf8A0/wKlEpUJuNREbyyohXYd9bef27vRkjQgDoob1If/XjKakWjt9vpFBsvJ7EWfM/jOBL45oMvLUYtf2sVrOVwPTqb37ugUgGe9H6lZYgdT4K9ugQWxr8h5QCel+/oos4sxVxKsnajBk8MyjqdeI2G7s7ns+mtwbkHfzUqH7bXsvirIIpE5a/+Yfv/AHSg89eHmsZq06t1h2XNKhzszFb/AF0RId2s1v4dQpgZAVjNCq0+pxMyqVCp0VsQe5msZy8zbDXQnrdaV4BL/wA68ZWuf/8AYUvYt2wy4N5iLmx6oIT8Klcp2Hc2cw6tVppkrIyzYkWNFfs1rXxCfb4dVmEbNLODNmpRoOVVHFLosJ5H8ozTeXnt05jcXsdhrp0WkctcGzuPc7aphiFMzEvTo09Ei1F0J3LeC2ISWk951sP4L0Gw5RqZQKRLUqkSkOVk4EMMhw2NAAsgibiPFPEblNEhVfFM1ArVHc8NinlhuaB11aAWnzNvnUmMqMbU7MDBcliSnN7NscWiwiQXQ3jRzTbbUK/NSlSVYy5r8jPwO0gukIrrdQ5rS4EdxBAWgfue87H/AJt4ipZjXgwJ3mDCdrsaL28bH9aDaPEFm6zLCQkIMnS4lWrFTe5kpKtaSDa2ptr16dy1PLnirxkBUoEaVw3KRNWS7msY4C1/exLv7huPbqpMT2H6RPVmWq05IwZiclmFsCLEbcw77kLsiQ1vNcNG+9kERq1jjiKyliMqGMpWWr9GDwIkUMY4Buw1h2Lem/XdSJyrzApeYmCoWIaLdrnNLIsu8+lBij4B+2xX2Y/mMPxMK1Sn1yck2S8xKvY8R4oaDdum577FRl4Cpp0DFuMaDLTAiyEEdrDANwSInIHA+LR9CDscXYr4l+yqzDhyTbTQIgD2s17O7gLG972HtuO9am4b6xm5TJeujLWjQJ9kWNDM4Ig5g14DrAXIA3KnnjFzmYTqrwSCJWIR1+CVGf7ntz/yfi+3vfdcO/n6dv2oN0ZCVPMWp0WoRMx6bBkJ1kxaWZDFg5hvc7nrt4WWylawC6uQFHPMfN7FlA4lKLgST9yOo04YHaB8M9oOcvB1B20HTopGKGOdv++1hf8AvSn0xEEpszavN4cy+rVbkAz3TJyrosPm1Fxtdacytz9c7JGbxxjuJBExCmXwIMOWhkGM74IDfMgH51tTPb1O4o+T4ih9wd5fPzArTZmuuiR8N0KL2zZUgiHEmSARc7HSx8kGx5LFHEZml2lWwlJy+FaG/wDzL4zWtfEbrZw7S9794Fl1MTNnOjKHFMjKZpw4VTpc2bdu1jDYC1y0wwACL7EeSl5KQGS0vDl4EFsKHDHIxrNA1vgtL8aVJlqhkbUY0eAwxZOOyPCfexBs69uvs8Ag2/QKrJ1qhydWpzxFlJ6A2PCfe92uAI9tiFoLPfPuq0vFYy+y5p7KjiGJ+DfGH4QQnFt+VoBtzDrfRZTwbT0WeyFopil73QXxIALjf0Wmw/VYexR7kavCyo4uKpVsYycVklMxorocYt0YyKPQiC+hDb8p7rHuQZ5/N/ixEJtTbiSTfFc3mfLOMC7e4Acv2+dd9lFnhi92OpPLzMrDb5KszJ5YMyxjmNeR1sdxvqO5b6w5X6JiGQhz9FqUvOwIg5mvhRAd1ZVcO0Sp1SQqk9ToEadkIvay0cts9jrW3GtvBBhPEpjOs4DywmsRUPsRNw4kOG0xWkizjbYEbXWuqlxGR6bl5htklINreNKxLB4k4MMua0uJAcQ3xB038LLI+N31EVD4zB/xBYhwOZcSUthZ2PqlLsjVCdc+HJvNiIUFrrEAdDdp1QfC6lcV9Wgfyq2sytOiuAiMkmmC0C597dwOo7iT070y94hMWYZxWzCGcFKdKRnPDBPdiWOBJtzEDRzdffDTTx0lWWANF7HW53WjuMTAcjifK2crbJdrarRWmZgxmAc7m/Chk2uQdDb8lBu+BGhx4LI0F7YkNzQ5r2uBBadQQeoUe5zNzFkLimGXcP3C6iXbvDPaWMIO3vvcrt+C/F8zijKGDLzsR0aYpUT3K6IXXLm/BvfrygLVNSFuPQ6Eat3/ADIQSQz2xLU8H5XVrEVHMITspAc+EYrS5twCdRcLSMjxI1b+i2kRIFPh1jG1ViPZBlJeGXNba3pFoN97ravFb6iMSelb+rOv4+iVqPgMwJT/AObk1j2cgCNOxoplpQuseyY23NbuJNtUFKfTOK+ozspVpipS0nAMSG6JJ9pBaRD5gXAggnYm/XRb1zQzFpGWuB213ETv6xyBkOWY8c8eNyi7W9+vXu12WcFuoIJFjt0KhdnuZjNTilpeAO2ifyZImHDitBtew7SKfOxIvr9KDsaPjniGzcmY8/gmBBodE5+WHGc1jbtBJvd9+Y2Njy6aea5qrijiSyrDKtimFAxBRYZIjGGxruVt/fEs1afO6lXQKVJ0Sky1Lp8BkCVloTYUKGxtgAP296+iqSktPU+PKzsIRJeLDLYjXC4sRZBh2TOZdDzNwm2tUy8KNDIhTks83MCJbY+HceqxziKzhksq6DB7KWhztangfcksXWAHWI4dw+laTyA5svOKnEGBZYONLnTFZLwXP0YA7mY4Dv5QR438E45JCoU3MHCuMIss6apUuIbS0tu3nZFLyw+Ytv3oOyo44qcZyEPEEjVJWjSccdvLy7mwmut8EEOFwD4q6DnDnDlbWIElmtQIc/SosRsMzsCHoNdw9vok21t4Fb7ytzGwjjmiy0SgVWBGjtgtMWVLx20KwF+Zu43WSV6jUuu02LTqvJQZ2UiizoUVgcPPwKD6qTPQajTZafli4wZmE2LDJB1a4XC+1fFSZSHISECRl2lsCXhiExpNyA0WA21X2oCIiAiIgIiICIiAiIgIiICIiAhREGj+Nn1DVX87B+saq8FfqIpn56N9Y5XcazXOyHqwba/PDOo7ngqnBPrkPTPz0b6xyDV/GVh+bwbmDhvNegtcyLDjNbMlrrDnY7mbfwcDb2LeeLszKXTsj42PpaOx8GLJB0uAdXRHDQDXcan2Ltc78GwsdZa1bD5bD90RIJfKue24ZFaDyn51AOTrOLcQ0ij5LvZF7OFVTyw7kvDh6JYRfZo5tEEjeBPCcd1KrGYtXY6LO1aM5kGI8ekW813u9rl9/wB0E5f6LaTYG/8AKGmv5K3zgjD8phbCVMw/ItaIUhLsgggW5i0AFx7ybb7rQ33QQD+i2km+v8o7f8KDZ/Db6h8K/ET/AI3KOvBjyNz/AMXsiua+N2UWzi2xNoguR3KRfDg3lyMwownUSZF9R8NyjZiaJHyO4qXYhmYL4VCrD3uMQC7RCiPu4C39nlbv+xBNhWa3NrbL46PUZSr06DP06bgzUrHYHw4sJ4c0gjoQvkxRX6XhmhTNZrc/DlJOWhuiRHvcASGi5AG5J6AIIjZmND+Oqgtlxd/umVL+Xe/Ob3/V7FJvPLCcPGmV1bobgO0fLOiQDYEiI1pIt3Hce1Rn4dZGazT4i6vmXOSxZT5OK6LCc4aGJYBgHcQAHEflBTN0LT3FBGPgLxVGj4Yq+CKg8snKRHc9kF3vmsLrP8dHWC6/jpxDMVKbw5lpSXF8zUZhkSMwHQ8zuVjXdffcp9ixrEjzkzxdfyu28tQq4XRI2tmuZEs5wAG9n8q+vJeDEzY4p6zjeehmLTqQ95lg5t2XaOzhgX9jvM30QSky5w9L4UwHSaDKs5WScq1p5RqXWuT4m56qC+WNBx5W878TU/BOIW0WtMix3PjRIrmdpDDwC3QEnodu5ehI1FuUd1lCfMEzOTHFTCxXEgxG0WrRe0dEazQw4hHaAHvFh+tBnTsruJdtxDzZY4bjmmH73/unRWf0X8TYtbNWCLCw/rkQ6f8A6a+Z1UkcPVamVymwKrSZ6FOykwwPhxYbrgg6+xfZMzEGWgujTEaHBht1e+I8NaB5nRBHDILI7GuCc0I2MMUVqnT5jS8RkQwoj3RHvdbU3aFifHR6y8Df3XfWw1JLBeP6BjCs1aQoEeJMspbxDjTAA7Fzj0aeqjbx0esvA39131sNBLumf6BL/mh9C+lfNTP9Al/zQ+hfSghfwt68V2LDe+kf6VNAqF/C2b8V2LDe+kfr4qaBQas4rPUHij4uz61ixvgqBOQsoGu5XGYjAHx5isk4rPUJij4uz61ix3giH+QiRG490RRcf3igjPlRQcc17N/E0ngPETaFU2RoxixXPczmbzu00B13W6BldxOi1s1oWgsP65EOntZr5nVYNiWJM5HcVBr8zLxodBq0TmMUDmBgxCA89xc0gm2mhUz6PVqdWKdBqNLnIM5KRheHFgvDmuQRqbldxMANvmvD9EXA91RDrqLH0dRbqV2fDxkhjLAeZk7ivEtZp9Q91S72vdCe50R0RxBJNwNN1IOcmpaUgRJmdmYMvBYCHPivDWjzJXQYFx1h/GcxVoeHpr3bCpkz7mjTDP8ANOfyg+ifhDXcaaIIwccUN5zgwe+3omDDAPlEcT9IUwpC3uKX1/7pv0KH3HMWf0s4NaCecMYSLm1u0NvDoVMGQ/0GX/NN+gIPobuoZZz/AO+vhz87K/QFM1u6hZnl/vp4c+NSX+JqCaShtUf9/GV/PN/xFTJUNqj/AL+Mr+eb/iKCZiIiAvkrf+p5z8w//CV9a+Ss/wCp534u/wDwlBEngD/2sxl5fvtUvonvCog8An+1mMvL99ql8/3hQQ54NGMOe2N3utzNJ5T11e+4+3cpjD326h3wZNac9ccvLQXNvY21H4R6mIg6XHn+xFd+Tpj6tyjJ9z299i78/D+hSbx3/sRXfk6Y+rcozfc93fg8WtA1Ey0379AgzfiJz2mMFV2Wwbg+QbVMTzJb6L280KCHEho0Ny8ke90FiDdYfT8u+IfHkL3TizG7sPSswQXSsB7uZoOp9EWA8LE+xYrQY8nI8dM+7EUSF6c65svEjnQRCxgYW3G99AppBx9EjY9EEa4PCbQOxdN4jxfWqzEhsLiHWYCbEm2p0v8AQsT4F5ODI5o41kZbmMCVa+FD5t+VsblF/HZbwz5zZo+AsPxpOWisqOIZxjoEnT4J5385FruaNgForgLizEfMbGMzNtayajwO0itGnK50UOLfYSUEs8Z/7I1f4nF/wlRo+56/6sxf8chfREUl8Z/7I1f4nF/wlRo+56/6sxf8chfREQSvbv7FVWt6eSuQFDHO3/fawv8A3pT6YimcoY52/wC+1hf+9KfTEQSXz29TuKPk+ItM/c9iDlrWgGgEVM3Otz+DatzZ7ep3FHyfEWmPuevq3rnyn/8AxtQSeK1Bxfn/ACDV7Xdo6+f26rb5WoOL/wBQ1eF92jr5/bqg6zglcDkHTBygETEYX7zzrNs18rcI5lUwSmIpHmjQ9YM1CFokM+fd4eCwXgrPJkJT3NeDaYjki1rHmK2TgXHmHcZQ5r+Rp+E+NKTMSWjyz3gRYb2OLTdu9jbdBFTEPD5mnlvU4lby2xC+dl4QLw2G8wo1hrylmodsNbj2LOeHviFq1axNCwPmDJCUrLuZkGY5SzneLWY9vR257tFJiIXct283sA/aoTcRsSRn+KTD8PCrmxKhzwGzRlgCOcON723Nua5Qbq43CTkLPE7mPB/xBdzwgeoDD/8A+b6566fjcA/oKnm7j3RB0/4lrfgszXladIw8vMSzIkg7mjUqNH9Fj2ONyzmPW5db5ggl4sRzhdCh5X4ifGt2YkX31t+vp5rJ7iIy8N9wR8E/tUeuM7M2n0XA0fBdNmxHrlVtCfDhamFC6kkbG/Lbrr8wdD9zsbEGDcSv/wC792QwNOvKb6rH6jzff6ele927/mW2W6OEnBUfBmUUi2fguhT1StNx2ubYtDtWNPiAbLS9RLncenM4k2LRcn/yW2Qb34r/AFE4j+LO/wALljfAprkLLdf6/H/dWScV/qJxH8Wd/hcsb4FPULLa/wDj4/7qDfCgHXaRiercW9cp+GK2KJWnzL3Qpp8Qjlb2QNtN7jRT8ULuKSn1PLvP6kZn06DEiSky6FEmCzT0mHldDJ8WN08T5IMsdlfxOO3zUg7EaTkQb/8AB+tXQ8r+JsRAXZqQiL3P9cieW3L3dNvbqpBYHxTSMX4bla7RpyFMS8wwO9B4LoZtq13cR3Lu5iMyDCdEiPY1jGkuc53KLW3udEEXcuchMxaVnRTMe4pxLIVJ0vFdEmIrYjjGi3huZa3Lbr3qRWKcOUXFNHi0mvU+DPScUEOhxBf2juK6vD2PcN4gxdPYZos82empCB20zEhaw2ekAGh3Um/TTRXQsf4bbjqYwbNTgk6pChNisZMENEZp2LXbE76Xugjlj7hVqlNnDW8s6/EgTLH8zJaMTDLdQbNeL93UfMuswPnlmRlriWWwxmvITMeRJDO2iNBjQxe3PzXs8e0fQplhxc24IsToT+xRk4/Y+H34CpcCM6C6uCfBlQLF7IfKee9tQD6OnX2IJKUmdlqjJQJ+SiCLLTMMRYURuzmnUHzO6+xa74b4E7AyVwtCqDXtjCnwuVrjctbyN5R4adOi2IgIiICIiAiIgIiICIiAiIgIiICIiDAM+MCx8x8vZzC0vPw5CLMRIbhGiMLmgNcHHQeAVchcCTGXOXcpheZn4U9El3xHGNDaQHBzyRofArOy0knSw6FVYCL3sgRPerTdAyPpdKz1n8xxMwnQphpiQZLs7dnGcbuffboLeZW5IjeZhb0OhVA076+0oFu42WruI/K+YzVwnKUSVqsKmxJeY7btIjC4H2BbUVpGqDGsrsNPwjgCkYYjTLZl9Pgdk6K0EB55idPnXBmll7hvMTDr6PiCTEQD0oMdlhFgvsQHNd03PzrLGixPRVKCJUtkPnNgmI+Dl/mCH04vBhQorvSaNejhYey11eeHrNDG88yJmbmHEjSdhzy8u70jrpoByX8bFSwDSLm5JvpdADzXJ+ZB0GAsH0LBeHYFCoEmyVloI1IHpRHW1e49XHvXfOBY3S5OwV4Rw5huQg09xI5MszYptO9y1CBTZ+RiHkmIkMuBhEHmZprvY+xfdw75VNyrwtM0yJOwahOzcx20aPDZy9AAPKwW0eT0bHutoqhpCCzldb33zLFczsAYczDw5FomIZTtGO1hR2WEWC7o5rvadDosvA0VEESJXIPOPBUw+HgDMRvuEOvDhRXWLRroQ4cvzWGvmr4+ROdmMJgNxxmO5kodHsgP1cLC2jbD/wCFLEsdfQ9b66q4MAaRcoMGydyvw5lhh80qgtjxYkU88zMxnXfGdYC5A0G2wCw7iEyVnszMS0CsSValqeaTe7IsJz+0BcHaW22W7Fa4IOKSYYUtDhE35WAXtuucqyE0i97XN9ledkGjcp8j5/BOb9ZxzHr0vOQagHhsu2E4PZzd7joVvFWFrr3Dvn1XINkGH5yYUmMb5eVXC0rOQpOLPwhDEaIwuayz2uuQP7q6zIfAUfLrL+WwtMzzZ98KLEimM1pDXczrgDyWwXAnbRA3UHuQYdmllzhzMXD76RX5d5bqYUeGQIsJ3QtcQevfcKPcrkPnPgiPEh4AzBtI3/BQortWA+Dxyj2W3Ut1aUETYuQ+c2MovZ49zHe2TcfwkGC//ON0uLNs35wRot+5RZc0DLPC/wDIdBZFtEf2sxGiuu6NEsBzHoNANBYLNLJy96DSGfmSs3mRjSiYglqzAkm06G1sSFEaSXhry7Qgd5W6oDTCl2Q/fcjA29rXsuTlJGtvYnKb3O4QUcSL2HktHY+yPnsS550rMWFXJaXgScWA98q6GS93ZkHQ7C9lvIA3It7UINuiChJt427lpGayQno/ENAzQdW5f3PCih7ZMQjz/C3Ox38Fu/lIJItdOU300sPYg5EREBcM/BMxIzEBpAMSG5gJ6XFlzI7UaINJcPGTE/lbWK3PzVblqiype8ZCguYYfpA6k77LdDy5zSwaFwIv1CuLCf8A3QNI2CDSeRmSs3l7j/EGJo1agTsKrElsFkIhzLucdT7VuttyBsnJqTrr4qrWkEXtoEHxV+RNToU/TQ8MM1LRIIcfg8zSL/rWp+G3J6eyoh1hs5V4NRdUIvM0wYbm8gFrA33O9/Yt0Kxzb6WFkGjuIjIWSzHm4Nfos82kYhgM5RGc08sYDUc1tQQb6ha+k8reJJkIUg5jMhU9rjaLztcbdCDbnv7VLLlVOX2nxQaRyh4fKNhOqsxPiefj4mxGNWzM1FL2QnW1LQdSdx6V7LtMpspImBcy8U4pZU4EeWrTiYcu2HymFdwcb9N7/bfblvRAsrbHcblB8VclHVGizki17YbpiA+GHu2BIstV8NuUk/lRK1qDN1eWqX8pRWRW9lDLSwt5tDfzW4bG3Q+apyG2hNz4oL2HUjuGiuVrG2PTawVyAtF48ySn8Q5703MhldgwZaQ7G8oYRc88nNsf+IaLei4+U3JJFug6e1B0OYFFfiXBdWw+yL2D56XdAEVzSQ2/VYXw3ZWzOVOGZ+jTNThz7pma7ftIbSAByhtvO4PzraLWuab2b3X8Fc1tugsDoAgvWD51YQmce5fVDDErOskYk2ABGiNJaPMDdZwuPkte1td/FBgOQ+ApnLjLeVwvNT0KfjQXxHuiwm8rSXEk2v5rVGPuG+ofzqm8T5b4rmaBNzcYxo0AxD2fMbk2tvdxvrspLW0QA33AA2AQRPjZZcTFQhNkZ7H8CDLBpYYgcy5BFtwLrP8AI/h+pGA6sMSVioxa5iAjSYiklkMn3xbfUnxOvzreIHfY+xVsO4INF8b3qHn/AIxC/wASw/LHKXD2Z/Djhf3c51Pqso2L7kqUqwNjQ7RXkAke+F+/6VmHG96h5/4xC/xLt+ENh/oAw5cFp5Yuvh2rkGqhlLxFUuAKLTMxGRqbc2f2gDrX3u4c19juslyn4bJek4iZinHtbfiOrsPOyG5xdCDu919SRrpe2qkZy96oGuvv0QA0Wt07lpKdyTmo3EKzNFtbhCC0tPuPszzGzA067Ld1ksgxDN/CkbHOXlVwxLzTZSNPQSyHGewlrCQRrbzXW5A4AmctMAQ8MTNQh1B7JmJG7ZjSBZ1tNfJbBa0gWAsPNA03v9KC87LH8bYVoWMKFHotfkIc3KRRs4asPRzT0I3WQKwjVBE2Nw6ZjYOno0fLTH0WXlXO5ocvFeQR5/Bv7FWNkxn1ikMlsVZimBJn0XsgxALs7hyW6X+11LGypZBrTI7J7DmVklMClxI85UJsD3RNx3Xc4DXlFgABddHnvkZTcxZ6FiCn1GNR8RwIYZDmobyGOAuRzeXeLLdFksgicMsOJaQl3U2RzDZGkiQAXPZe2mp5gSPn6LtsD8M0/MYpgYmzPxO7EMzCic7ZYEmG6x+Ffp4DRSbslkFsCEyDDZChgNhsFmtaAAB0AHcFyq0Xv3q5AREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQdBjjC1DxfQ30bEEgyckXPDzDdoOYbHzXNgzD1Jwth6XodElGysjL37KG3YXJPt3XcogIiICIiAiIgIiICWREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERAREQEREBERB/9k=';


// Verifica que TODO campo obligatorio del PDF tenga dato. Devuelve {ok, missing:[{label,section}]}.
// Los campos legítimamente N/A (p.ej. velocidad/flujo en modo speed_follow) no se exigen.
// v15.8 — Descriptor ÚNICO de los campos obligatorios del PDF de emisiones.
// Lo consumen validatePdfCompleteness() y el modal "Completar datos" del Historial
// (edición retroactiva). El ORDEN y los labels definen la salida del popup de faltantes
// — no reordenar sin razón. `refId` = id del input real en index.html (el modal clona
// tipo y opciones de ahí); `num` = parsear a número al guardar; `si` = se almacena en
// unidades SI (el modal captura directo en SI); `when(td)` = condicional.
var PDF_REQUIRED_FIELDS = [
  // Recepción
  { path: 'testData.operator',                              label: 'Operador de Recepción',              section: 'Recepción', refId: 'op_recep' },
  { path: 'testData.odometer',                              label: 'Odómetro',                           section: 'Recepción', refId: 'op_odo', num: true },
  { path: 'testData.datetime',                              label: 'Fecha/Hora de Recepción',            section: 'Recepción', refId: 'op_datetime' },
  { path: 'testData.preconditioning.fuelTypeIn',            label: 'Tipo de combustible (recepción)',    section: 'Recepción', refId: 'fuel_typein' },
  { path: 'testData.preconditioning.fuelLevelFractionIn',   label: 'Nivel de combustible (recepción)',   section: 'Recepción', refId: 'fuel_levelin' },
  { path: 'testData.preconditioning.tankCapacityL',         label: 'Capacidad del tanque',               section: 'Recepción', refId: 'tank_capacity', num: true },
  { path: 'testData.preconditioning.tirePressureInPsi',     label: 'Presión de llantas (recepción)',     section: 'Recepción', refId: 'tire_pressure_in', num: true },
  { path: 'testData.preconditioning.batterySocPct',         label: 'SOC de batería',                     section: 'Recepción', refId: 'battery_soc', num: true },
  // Preacondicionamiento
  { path: 'testData.preconditioning.responsible',           label: 'Persona a cargo (preacond.)',        section: 'Preacondicionamiento', refId: 'precond_responsible' },
  { path: 'testData.preconditioning.datetime',              label: 'Fecha/Hora de Preacondicionamiento', section: 'Preacondicionamiento', refId: 'precond_datetime' },
  { path: 'testData.preconditioning.tirePressurePsi',       label: 'Presión de llantas (preacond.)',     section: 'Preacondicionamiento', refId: 'tire_pressure', num: true },
  { path: 'testData.preconditioning.fuelTypePre',           label: 'Tipo de combustible (preacond.)',    section: 'Preacondicionamiento', refId: 'fuel_typepre' },
  { path: 'testData.preconditioning.fuelLevelLitersPre',    label: 'Nivel de combustible (preacond.)',   section: 'Preacondicionamiento', refId: 'fuel_levelpre', num: true },
  { path: 'testData.preconditioning.cycle',                 label: 'Ciclo de preacondicionamiento',      section: 'Preacondicionamiento', refId: 'precond_cycle' },
  { path: 'testData.preconditioning.soakTimeH',             label: 'Tiempo de reposo (soak)',            section: 'Preacondicionamiento', refId: 'soak_time', num: true },
  { path: 'testData.preconditioning.odoPretestKm',          label: 'Odómetro para prueba',               section: 'Preacondicionamiento', refId: 'odo_pretest', num: true },
  { path: 'testData.preconditioning.ok',                    label: 'Cumple preacondicionamiento',        section: 'Preacondicionamiento', refId: 'precond_ok' },
  { path: 'testData.preconditioning.dtc.pendingBefore',     label: 'DTC Pendiente (antes)',              section: 'Preacondicionamiento', refId: 'dtc_pending_before' },
  { path: 'testData.preconditioning.dtc.confirmedBefore',   label: 'DTC Confirmado (antes)',             section: 'Preacondicionamiento', refId: 'dtc_confirmed_before' },
  { path: 'testData.preconditioning.dtc.permanentBefore',   label: 'DTC Permanente (antes)',             section: 'Preacondicionamiento', refId: 'dtc_permanent_before' },
  // Dinamómetro (almacenado en SI; el modal captura directo en SI)
  { path: 'testData.etw',     label: 'ETW',        section: 'Dinamómetro', refId: 'etw', num: true, si: true, unitLabel: 'kg' , zeroIsBlank: true },
  { path: 'testData.targetA', label: 'Target A',   section: 'Dinamómetro', refId: 'tA',  num: true, si: true, unitLabel: 'N' , zeroIsBlank: true },
  { path: 'testData.dynoA',   label: 'Dyno Set A', section: 'Dinamómetro', refId: 'dA',  num: true, si: true, unitLabel: 'N' , zeroIsBlank: true },
  { path: 'testData.targetB', label: 'Target B',   section: 'Dinamómetro', refId: 'tB',  num: true, si: true, unitLabel: 'N/(km/h)' },
  { path: 'testData.dynoB',   label: 'Dyno Set B', section: 'Dinamómetro', refId: 'dB',  num: true, si: true, unitLabel: 'N/(km/h)' },
  { path: 'testData.targetC', label: 'Target C',   section: 'Dinamómetro', refId: 'tC',  num: true, si: true, unitLabel: 'N/(km/h)²' },
  { path: 'testData.dynoC',   label: 'Dyno Set C', section: 'Dinamómetro', refId: 'dC',  num: true, si: true, unitLabel: 'N/(km/h)²' },
  // Verificación de prueba
  { path: 'testData.testResponsible',                       label: 'Persona a cargo de la prueba',       section: 'Verificación de Prueba', refId: 'test_responsible' },
  { path: 'testData.testDatetime',                          label: 'Fecha/Hora de la prueba',            section: 'Verificación de Prueba', refId: 'test_datetime' },
  { path: 'testData.testVerification.tunnel',               label: 'Túnel',                              section: 'Verificación de Prueba', refId: 'test_tunnel' },
  { path: 'testData.testVerification.dyno',                 label: 'Dinamómetro',                        section: 'Verificación de Prueba', refId: 'test_dyno_on' },
  { path: 'testData.testVerification.fanMode',              label: 'Modo de ventilador',                 section: 'Verificación de Prueba', refId: 'test_fan_mode' },
  { path: 'testData.testVerification.fanSpeedKmh',          label: 'Velocidad del ventilador',           section: 'Verificación de Prueba', refId: 'test_fan_speed', num: true,
    when: function(td) { return td.testVerification && td.testVerification.fanMode === 'speed'; } },
  { path: 'testData.testVerification.fanFlowM3Min',         label: 'Flujo del ventilador',               section: 'Verificación de Prueba', refId: 'test_fan_flow', num: true,
    when: function(td) { return td.testVerification && td.testVerification.fanMode === 'speed'; } },
  { path: 'testData.testVerification.inertiaOk',            label: 'Parámetros de inercia',              section: 'Verificación de Prueba', refId: 'test_inertia_ok' },
  { path: 'testData.testVerification.chains',               label: 'Cadenas 1 y 2',                      section: 'Verificación de Prueba', refId: 'test_chains' },
  { path: 'testData.testVerification.slings',               label: 'Eslinga 1 y 2',                      section: 'Verificación de Prueba', refId: 'test_slings' },
  { path: 'testData.testVerification.hood',                 label: 'Capó',                               section: 'Verificación de Prueba', refId: 'test_hood' },
  { path: 'testData.testVerification.rearRollers',          label: 'Rodillos traseros',                  section: 'Verificación de Prueba', refId: 'test_rear_rollers' },
  { path: 'testData.testVerification.screen',               label: 'Pantalla',                           section: 'Verificación de Prueba', refId: 'test_screen' },
  { path: 'testData.testVerification.mexWaitCheck',         label: 'Verificación FTP75-HWY (MX)',        section: 'Verificación de Prueba', refId: 'test_mex_waitcheck' },
  // SOC al iniciar la prueba (el de Recepción es al llegar el vehículo). En una
  // prueba liberada antes de que existiera el campo es un pendiente SUAVE: aparece
  // en Historial → 📝 Completar para llenarlo si se tiene el dato, pero no bloquea
  // regenerar su PDF (sería bloquearlo por algo que nunca se pudo capturar).
  { path: 'testData.testVerification.batterySocPct',        label: 'SOC de batería al iniciar prueba',   section: 'Verificación de Prueba', refId: 'test_battery_soc', num: true,
    soft: function(td, v) { return releaseIsBeforeChecklist(v); } }
];

// [3.8.0] Lo mismo para una prueba de FORMATO SIMPLE (OBD II, EO, Durabilidad…: todo
// propósito que no es de emisiones). Su Operación son tres campos; sin este descriptor
// Historial → Completar no tenía nada que mostrar y una prueba archivada sin fecha (o con
// la fecha mal) no se podía corregir por ningún lado.
var SIMPLE_REQUIRED_FIELDS = [
  { path: 'testData.simple.operator', label: 'Operador',              section: 'Operación', refId: 'simple_operator' },
  { path: 'testData.simple.datetime', label: 'Fecha/Hora de la prueba', section: 'Operación', refId: 'simple_datetime' }
];

// [3.9.0] Training: el formato simple de lo que se pide. Sin operador (la sesión lo
// atribuye) y con FE y CO₂ solo si se midieron gases. Sus unidades no se piden aparte:
// tienen valor por omisión en la pantalla.
function _trGases(td) { return !!(td && td.simple && td.simple.training && td.simple.training.gases === 'yes'); }
var TRAINING_REQUIRED_FIELDS = [
  { path: 'testData.simple.datetime',           label: 'Fecha de la prueba',     section: 'Training', refId: 'simple_datetime' },
  { path: 'testData.simple.training.errors',     label: 'Errores',                section: 'Training', refId: 'tr_errors', num: true },
  { path: 'testData.simple.training.violations', label: 'Violations',             section: 'Training', refId: 'tr_violations', num: true },
  { path: 'testData.simple.training.iwrPct',     label: 'IWR (%)',                section: 'Training', refId: 'tr_iwr', num: true },
  { path: 'testData.simple.training.gases',      label: '¿Se midieron gases?',    section: 'Training', refId: 'tr_gases' },
  { path: 'testData.simple.training.fe',         label: 'Fuel Economy',           section: 'Training', refId: 'tr_fe', num: true, when: _trGases },
  { path: 'testData.simple.training.co2',        label: 'CO₂',                    section: 'Training', refId: 'tr_co2', num: true, when: _trGases }
];

/** [3.8.0] Los campos que se completan/corrigen de un vehículo: de emisiones o de formato simple. */
function histCompleteFields(vehicle) {
  if (vehicle && isTrainingPurpose(vehicle.purpose)) return TRAINING_REQUIRED_FIELDS;   // [3.9.0]
  return (vehicle && !isEmissionsPurpose(vehicle.purpose)) ? SIMPLE_REQUIRED_FIELDS : PDF_REQUIRED_FIELDS;
}

/** [3.9.0] Lo que hay en la pantalla de Training, como se guarda. Vacío = null, nunca 0. */
function trainingFromForm() {
  var val = function(id) { var el = document.getElementById(id); return el ? String(el.value || '').trim() : ''; };
  var num = function(id) { var x = val(id); return x === '' ? null : _libNormalizeVal(x); };
  var gases = val('tr_gases');
  var out = { errors: num('tr_errors'), violations: num('tr_violations'), iwrPct: num('tr_iwr'), gases: gases || '' };
  if (gases === 'yes') {
    out.fe = num('tr_fe'); out.feUnit = val('tr_fe_unit') || 'km/L';
    out.co2 = num('tr_co2'); out.co2Unit = val('tr_co2_unit') || 'g/km';
  }
  return out;
}

/** [3.9.0] Pinta un resultado guardado en la pantalla de Training. */
function trainingFormFill(tr) {
  tr = tr || {};
  var set = function(id, v) { var el = document.getElementById(id); if (el) el.value = (v == null ? '' : v); };
  set('tr_errors', tr.errors); set('tr_violations', tr.violations); set('tr_iwr', tr.iwrPct);
  set('tr_gases', tr.gases || '');
  set('tr_fe', tr.fe); set('tr_fe_unit', tr.feUnit || 'km/L');
  set('tr_co2', tr.co2); set('tr_co2_unit', tr.co2Unit || 'g/km');
  trainingGasesToggle();
}

/** [3.9.0] FE y CO₂ solo aparecen si se midieron gases. */
function trainingGasesToggle() {
  var sel = document.getElementById('tr_gases'), blk = document.getElementById('tr-gases-block');
  if (blk) blk.style.display = (sel && sel.value === 'yes') ? '' : 'none';
}

// ─── [3.25.0] Gases de un vehículo Master en una prueba de formato simple ───────────────
// Se guardan en testData.simple.master = {values (unidad del perfil), profile:{name,gases},
// capturedAt}. NUNCA en gasResults: eso lo leen el CoP, el SPC de familias y el F05 como
// resultado verificado de una prueba de emisiones. La carta de la celda los lee
// (copMasterFamilies) solo cuando la prueba está aprobada.

/** El Master (db.siteMasters) de este vehículo por VIN, o null. */
function vehicleMasterOf(v) {
    var vin = String((v && v.vin) || '').trim().toUpperCase();
    if (!vin || typeof db === 'undefined' || !db) return null;
    return (db.siteMasters || []).filter(function(m) {
        return m && !m.deleted && String(m.vin || '').trim().toUpperCase() === vin;
    })[0] || null;
}

function _masterGasProfile(vehicle) {
    var reg = _libGetVehicleRegulation(vehicle);
    return reg ? _libCaptureProfileFor(vehicle, reg) : null;
}

/** Muestra (o esconde) el bloque de gases del Master en Operación. */
function masterGasSync(vehicle) {
    var blk = document.getElementById('master-gas-block'), box = document.getElementById('master-gas-entry');
    if (!blk || !box) return;
    var m = vehicle && !isEmissionsPurpose(vehicle.purpose) ? vehicleMasterOf(vehicle) : null;
    if (!m) { blk.style.display = 'none'; box.innerHTML = ''; return; }
    blk.style.display = '';
    var prof = _masterGasProfile(vehicle);
    if (!prof || !prof.gases || !prof.gases.length) {
        box.innerHTML = '<p class="master-gas-hint">La regulación de este vehículo no tiene perfil de gases: no hay qué capturar. ' +
                        'Revisa su alta (Historial → ⋯ → Corregir alta).</p>';
        return;
    }
    var cur = (vehicle.testData && vehicle.testData.simple && vehicle.testData.simple.master) || {};
    _libRenderGasEntry('master-gas-entry', prof, cur.values || {}, 'masterGasOnChange()');
}

function masterGasOnChange() {
    var v = (db.vehicles || []).find(function(x) { return x.id == activeVehicleId; });
    var prof = v ? _masterGasProfile(v) : null;
    if (prof) _libUpdateGasStatuses(prof, 'master-gas-entry');
}

/** Lo que hay en el bloque, como se guarda; `prev` si el bloque no está a la vista. */
function masterGasFromForm(vehicle, prev) {
    var blk = document.getElementById('master-gas-block');
    if (!blk || blk.style.display === 'none' || !document.querySelector('#master-gas-entry .lib-gas-input')) return prev || null;
    var prof = _masterGasProfile(vehicle);
    if (!prof) return prev || null;
    var vals = _libCollectGasValues(prof, 'master-gas-entry'), any = false;
    Object.keys(vals).forEach(function(k) { if (vals[k] === null) delete vals[k]; else any = true; });
    if (!any) return null;
    return { values: vals, capturedAt: new Date().toISOString(),
             profile: { name: prof.name || '', gases: prof.gases.map(function(g) { return { field: g.field, label: g.label, unit: g.unit }; }) } };
}

/** Línea de resumen de los gases del Master (Liberación, Aprobación). PURA. */
function masterGasSummaryHTML(mg) {
    if (!mg || !mg.values) return '';
    var esc = typeof escapeHtml === 'function' ? escapeHtml : function(x) { return String(x); };
    var gases = (mg.profile && mg.profile.gases) || Object.keys(mg.values).map(function(f) { return { field: f, label: f, unit: '' }; });
    var parts = gases.filter(function(g) { return mg.values[g.field] !== undefined && mg.values[g.field] !== null; })
        .map(function(g) { return esc(g.label || g.field) + ' ' + esc(String(mg.values[g.field])) + (g.unit ? ' ' + esc(g.unit) : ''); });
    return parts.length ? '<strong>🎯 Gases del Master:</strong> ' + parts.join(' · ') + '<br>' : '';
}

/** [3.9.0] Resultado de un Training en líneas para Liberación, Aprobación e Historial. PURA. */
function trainingSummaryHTML(tr) {
  tr = tr || {};
  var esc = typeof escapeHtml === 'function' ? escapeHtml : function(x) { return String(x); };
  var show = function(v) { return (v === null || v === undefined || v === '') ? '—' : esc(String(v)); };
  var h = '<strong>Errores:</strong> ' + show(tr.errors) + ' · <strong>Violations:</strong> ' + show(tr.violations) +
          ' · <strong>IWR:</strong> ' + (tr.iwrPct == null || tr.iwrPct === '' ? '—' : show(tr.iwrPct) + ' %') + '<br>';
  if (tr.gases === 'yes') {
    h += '<strong>Fuel Economy:</strong> ' + show(tr.fe) + (tr.fe != null && tr.fe !== '' ? ' ' + esc(tr.feUnit || '') : '') +
         ' · <strong>CO₂:</strong> ' + show(tr.co2) + (tr.co2 != null && tr.co2 !== '' ? ' ' + esc(tr.co2Unit || '') : '') + '<br>';
  } else if (tr.gases === 'no') {
    h += '<strong>Gases:</strong> no se midieron<br>';
  } else {
    h += '<strong>Gases:</strong> sin dato<br>';
  }
  return h;
}

// Getter/setter por ruta punteada ('testData.preconditioning.dtc.pendingBefore').
// El setter crea los objetos intermedios (vehículos viejos pueden no tenerlos).
function _histGetPath(obj, path) {
  var cur = obj;
  var parts = path.split('.');
  for (var i = 0; i < parts.length; i++) {
    if (cur === null || cur === undefined) return undefined;
    cur = cur[parts[i]];
  }
  return cur;
}
function _histSetPath(obj, path, value) {
  var parts = path.split('.');
  var cur = obj;
  for (var i = 0; i < parts.length - 1; i++) {
    if (cur[parts[i]] === null || cur[parts[i]] === undefined || typeof cur[parts[i]] !== 'object') cur[parts[i]] = {};
    cur = cur[parts[i]];
  }
  cur[parts[parts.length - 1]] = value;
}

function validatePdfCompleteness(vehicle) {
  var missing = [];
  if (!vehicle) return { ok: false, missing: missing };
  var td = vehicle.testData || {};
  var status = vehicle.status;
  function blank(v) { return v === null || v === undefined || String(v).trim() === ''; }
  // `soft`: pendiente que se muestra (Historial → Completar) pero NO bloquea ni
  // cuenta para "Completa". `missing` sigue siendo solo lo que bloquea, así que
  // los consumidores de siempre no cambian.
  var soft = [];
  // [2.12.0] `refId` (el campo de Operación) viaja con el faltante: la lista lleva a él.
  function req(value, label, section, isSoft, refId) { if (blank(value)) (isSoft ? soft : missing).push({ label: label, section: section, soft: !!isSoft, refId: refId || '' }); }
  var needsReleaserSig = (status === 'ready-release' || status === 'pending-approval' || status === 'archived');

  if (!isEmissionsPurpose(vehicle.purpose)) {
    histCompleteFields(vehicle).forEach(function(f) {
      if (f.when && !f.when(td, vehicle)) return;
      req(_histGetPath(vehicle, f.path), f.label, f.section, false, f.refId);
    });
    if (needsReleaserSig) req(td.signatures && td.signatures.releaser && td.signatures.releaser.dataUrl, 'Firma del Liberador', 'Firmas');
    return { ok: missing.length === 0, missing: missing, soft: soft };
  }

  // Campos estáticos — descriptor único (mismo orden/labels que la versión anterior)
  PDF_REQUIRED_FIELDS.forEach(function(f) {
    if (f.when && !f.when(td, vehicle)) return;
    var val = _histGetPath(vehicle, f.path);
    // [v23.4] ETW / A en 0 = vacío guardado por el bug del `|| 0` (un ETW de 0 kg no existe).
    // En pruebas anteriores al arreglo cuenta como pendiente suave para no bloquear de
    // golpe sus PDF; en las nuevas ya no puede pasar (se guarda null).
    var zeroGap = f.zeroIsBlank && val !== null && val !== undefined && val !== '' && Number(val) === 0;
    if (zeroGap) val = null;
    var isSoft = !!(f.soft && f.soft(td, vehicle)) || (zeroGap && releaseIsBeforeChecklist(vehicle));
    req(val, f.label, f.section, isSoft, f.refId);
  });
  // Resultados de emisiones (todos los gases con límite del perfil)
  var regName = _libGetVehicleRegulation(vehicle);
  var profile = _libGasProfileForVehicle(vehicle);
  if (profile) {
    var libVals = (td.gasResults && td.gasResults.liberador) ? td.gasResults.liberador.values : null;
    profile.gases.forEach(function(g) {
      if (g.limit !== null && g.limit !== undefined) {
        req(libVals ? libVals[g.field] : null, 'Resultado de ' + g.label, 'Resultados de Emisiones');
      }
    });
  } else {
    missing.push({ label: 'Perfil de regulación "' + (regName || '—') + '" no configurado', section: 'Resultados de Emisiones' });
  }
  // Firmas
  if (needsReleaserSig) req(td.signatures && td.signatures.releaser && td.signatures.releaser.dataUrl, 'Firma del Liberador', 'Firmas');
  if (status === 'archived') req(td.signatures && td.signatures.approver && td.signatures.approver.dataUrl, 'Firma del Aprobador', 'Firmas');

  return { ok: missing.length === 0, missing: missing, soft: soft };
}

// Popup que lista los campos faltantes agrupados por sección.
function _showPdfMissingPopup(missing, vehicleId) {
  // [2.12.0] Mismo patrón que showMissingPopup (v23.4): cada faltante con campo en
  // Operación es un botón que abre ESE vehículo en Operación y lleva al campo.
  var bySection = {};
  missing.forEach(function(m) { (bySection[m.section] = bySection[m.section] || []).push(m); });
  var html = '<p class="miss-intro">Para evitar un PDF con espacios en blanco, completa estos campos antes de continuar' +
    (vehicleId ? '. Toca uno para ir directo:' : ':') + '</p>';
  Object.keys(bySection).forEach(function(sec) {
    html += '<div class="miss-sec"><div class="miss-sec-title">' + escapeHtml(sec) + '</div>';
    bySection[sec].forEach(function(m) {
      if (vehicleId && m.refId && document.getElementById(m.refId)) {
        html += '<button type="button" class="miss-link" onclick="_pdfMissingGo(\'' + escapeHtml(String(vehicleId)) + '\',\'' + m.refId + '\')">' + escapeHtml(m.label) + ' →</button>';
      } else {
        html += '<div class="miss-link miss-link--static">' + escapeHtml(m.label) + '</div>';
      }
    });
    html += '</div>';
  });
  showModal({ title: 'Faltan ' + missing.length + ' campo' + (missing.length === 1 ? '' : 's'), body: html,
              buttons: [{ label: 'Entendido', cls: 'btn-primary', onclick: function() { var g = document.getElementById('globalModal'); if (g && g.parentNode) g.parentNode.removeChild(g); } }] });
}

function _pdfMissingGo(vehicleId, refId) {
  var m = document.getElementById('globalModal');
  if (m && m.parentNode) m.parentNode.removeChild(m);
  cascadeOpenInOperation(vehicleId, refId);
}

// ═══════════════════════════════════════════════════════════════════════════════
// v15.8 — EDICIÓN RETROACTIVA EN HISTORIAL ("Completar datos")
// Vehículos archivados antes de que el PDF exigiera campos nuevos no tienen esos
// datos y no existe otra ruta de edición para status 'archived'. Este modal permite:
// llenar FALTANTES (editables, ámbar) y, con candado, MODIFICAR existentes solo con
// razón escrita obligatoria + firma digital al guardar. Todo queda en el timeline
// del vehículo y en la auditoría (retro_edit). El vehículo nunca sale de archivado.
// ═══════════════════════════════════════════════════════════════════════════════
var _histCompleteState = null;

function _histBlank(v) { return v === null || v === undefined || String(v).trim() === ''; }

function _histCurrentUserName() {
  try {
    if (typeof authGetCurrentUser === 'function') {
      var u = authGetCurrentUser();
      if (u && u.name) return u.name;
    }
  } catch (e) {}
  return 'Operador';
}

// Clona tipo/opciones del input real del formulario (refId) para el modal.
function _histBuildInput(f, idx, value, disabled) {
  var ref = f.refId ? document.getElementById(f.refId) : null;
  var val = _histBlank(value) ? '' : String(value);
  var common = ' id="hist-f-' + idx + '" data-idx="' + idx + '" class="form-control hist-input"' +
               (disabled ? ' disabled' : '') + ' style="width:100%;font-size:12px;padding: var(--space-xs) var(--space-sm);"';
  if (ref && ref.tagName === 'SELECT') {
    // Quitar 'selected' heredado del form activo y anteponer opción vacía: un campo
    // faltante debe arrancar vacío, no con la selección de otro vehículo.
    var opts = ref.innerHTML.replace(/\sselected(="[^"]*")?/g, '');
    // Mismos botones que en Operación (uiChipsEnhance) si el campo real los usa.
    var chipAttrs = (ref.hasAttribute('data-chips') ? ' data-chips' : '') + (ref.hasAttribute('data-chips-other') ? ' data-chips-other' : '') +
                    (ref.hasAttribute('data-chips-keep') ? ' data-chips-keep' : '');
    return '<select' + common + chipAttrs + ' data-value="' + escapeHtml(val) + '"><option value="">— selecciona —</option>' + opts + '</select>';
  }
  var type = ref ? (ref.type || 'text') : 'text';
  if (type === 'checkbox' || type === 'radio') type = 'text';
  var extra = type === 'number' ? ' step="any"' : '';
  return '<input type="' + escapeHtml(type) + '"' + extra + common + ' value="' + escapeHtml(val) + '">';
}

function histOpenCompleteModal(vehicleId) {
  var vehicle = db.vehicles.find(function(v) { return v.id == vehicleId; });
  if (!vehicle) { showToast('No encontré ese vehículo: puede que otro dispositivo lo haya archivado o borrado. La lista ya se actualizó.', 'warning'); return; }
  if (vehicleIsHistoric(vehicle)) { showToast('Una prueba histórica no tiene Hoja COP15-F05 que completar.', 'info'); return; }   // [2.30.0]
  var td = vehicle.testData || {};
  _histCompleteState = { vehicleId: vehicleId, unlockReasons: {}, sigCaptured: {} };

  var status = vehicle.status;
  var needsReleaserSig = (status === 'ready-release' || status === 'pending-approval' || status === 'archived');
  // [3.8.0] Una prueba de formato simple no tiene gases, checklist ni firma de aprobador:
  // solo sus campos de Operación y la firma de quien la liberó.
  var isEm = isEmissionsPurpose(vehicle.purpose);
  var fields = histCompleteFields(vehicle);
  var profile = isEm ? _libGasProfileForVehicle(vehicle) : null;
  var comp = validatePdfCompleteness(vehicle);
  var docName = isEm ? 'el PDF' : 'la prueba';

  var html = '<div class="hist-complete-overlay" id="hist-complete-overlay">';
  html += '<div class="hist-complete-box">';
  html += '<div style="display:flex;align-items:center;gap: var(--space-md);border-bottom:2px solid var(--accent-cop, #0891b2);padding-bottom: var(--space-md);margin-bottom: var(--space-md);">';
  html += '<span style="font-size:15px;font-weight:800;flex:1;" data-help="hist-retro-help">📝 Completar datos retroactivos</span>';
  html += '<button onclick="histCloseCompleteModal()" class="btn btn-sm btn-ghost" aria-label="Cerrar" style="font-size:14px;">✕</button></div>';
  html += '<div style="font-size:12px;margin-bottom: var(--space-xs);"><b style="font-family:monospace;">' + escapeHtml(vehicle.vin || '') + '</b> · ' + escapeHtml(vehicle.configCode || '') + ' · ' + escapeHtml((CONFIG.statusLabels && CONFIG.statusLabels[status]) || status) + '</div>';
  html += '<div style="font-size: var(--fs-sm);color:#92400e;background:#fef3c7;border:1px solid #fde68a;border-radius: var(--radius-lg);padding: var(--space-sm) var(--space-md);margin-bottom: var(--space-md);">' +
          (isEm ? '' : 'Prueba de formato simple (' + escapeHtml((typeof uiLabel === 'function' ? uiLabel('purpose', vehicle.purpose || '') : vehicle.purpose) || 'sin propósito') + '): no lleva gases ni Hoja COP15-F05. ') +
          (comp.missing.length ? 'Faltan <b>' + comp.missing.length + '</b> campos de ' + docName + '. ' : (isEm ? 'El PDF ya se puede generar. ' : 'No le falta nada; abajo puedes corregir lo ya guardado. ')) +
          (comp.soft && comp.soft.length ? '<b>' + comp.soft.length + '</b> dato(s) no existían cuando se liberó esta prueba: llénalos solo si tienes el dato. ' : '') +
          'Los campos ya guardados están 🔒 bloqueados: modificarlos exige una razón escrita y firma digital al guardar. Todo queda en el historial del vehículo y en la auditoría.</div>';
  _histCompleteState.checklist = {};

  // Campos del descriptor, agrupados por sección
  var bySection = {};
  fields.forEach(function(f, idx) {
    if (f.when && !f.when(td, vehicle)) return;
    (bySection[f.section] = bySection[f.section] || []).push({ f: f, idx: idx });
  });
  Object.keys(bySection).forEach(function(sec) {
    var items = bySection[sec];
    var missingN = items.filter(function(it) { var c = _histGetPath(vehicle, it.f.path); return _histBlank(c) || (it.f.zeroIsBlank && Number(c) === 0); }).length;
    html += '<details class="hist-section" ' + (missingN ? 'open' : '') + '>';
    html += '<summary style="cursor:pointer;font-weight:700;font-size:12px;padding:6px 0;">' + escapeHtml(sec) +
            (missingN ? ' <span style="color:var(--warn-text);font-weight:800;">· ' + missingN + ' faltante' + (missingN === 1 ? '' : 's') + '</span>' : ' <span style="color:var(--ok-text);">✓</span>') + '</summary>';
    html += '<table style="width:100%;border-collapse:collapse;font-size:12px;">';
    items.forEach(function(it) {
      var f = it.f, idx = it.idx;
      var cur = _histGetPath(vehicle, f.path);
      if (f.zeroIsBlank && !_histBlank(cur) && Number(cur) === 0) cur = null; // 0 guardado por error = faltante
      var isMissing = _histBlank(cur);
      var unitTag = f.unitLabel ? ' <span style="color:var(--muted);font-size: var(--fs-xs);">(' + f.unitLabel + ')</span>' : '';
      html += '<tr class="' + (isMissing ? 'hist-field-missing' : 'hist-field-locked') + '" id="hist-row-' + idx + '">';
      html += '<td style="padding: var(--space-xs) var(--space-sm);width:42%;font-weight:600;">' + escapeHtml(f.label) + unitTag + (isMissing ? '' : ' 🔒') + '</td>';
      html += '<td style="padding: var(--space-xs) var(--space-sm);">' + _histBuildInput(f, idx, cur, !isMissing);
      if (!isMissing) {
        html += '<div id="hist-reason-wrap-' + idx + '" style="display:none;margin-top: var(--space-xs);">' +
                '<textarea id="hist-reason-' + idx + '" data-idx="' + idx + '" placeholder="Razón del cambio (obligatoria)" oninput="_histOnReasonInput(' + idx + ')" style="width:100%;font-size: var(--fs-sm);padding: var(--space-xs) var(--space-sm);min-height:34px;border:1px solid #f59e0b;border-radius: var(--radius-lg);"></textarea></div>';
      }
      html += '</td>';
      html += '<td style="padding: var(--space-xs) var(--space-sm);width:88px;text-align:center;">' +
              (isMissing ? (f.soft && f.soft(td, vehicle)
                              ? '<span style="font-size: var(--fs-sm);color:var(--muted);font-weight:700;" title="No existía cuando se liberó esta prueba; no bloquea el PDF">Opcional</span>'
                              : '<span style="font-size: var(--fs-sm);color:var(--warn-text);font-weight:700;">Faltante</span>')
                         : '<button class="btn btn-sm btn-ghost" onclick="histUnlockField(' + idx + ')" id="hist-unlock-' + idx + '" style="font-size: var(--fs-sm);" title="Modificar (exige razón + firma)">✏️ Modificar</button>') + '</td>';
      html += '</tr>';
    });
    html += '</table></details>';
  });

  // Resultados de emisiones faltantes
  if (profile) {
    var libVals = (td.gasResults && td.gasResults.liberador && td.gasResults.liberador.values) || {};
    var missingGases = profile.gases.filter(function(g) { return g.limit !== null && g.limit !== undefined && _histBlank(libVals[g.field]); });
    if (missingGases.length) {
      html += '<details class="hist-section" open>';
      html += '<summary style="cursor:pointer;font-weight:700;font-size:12px;padding:6px 0;">Resultados de Emisiones <span style="color:var(--warn-text);font-weight:800;">· ' + missingGases.length + ' faltantes</span></summary>';
      html += '<div style="font-size: var(--fs-xs);color:var(--muted);margin-bottom: var(--space-sm);">Valores FINALES verificados del reporte oficial (los ya capturados no se muestran; ese dato está protegido por el doble ciego).</div>';
      // [3.0.2] La unidad en que viene el reporte, a la vista y elegible: el de Europa suele venir
      // en mg/km y el límite está en g/km. Un número en la unidad equivocada es 1000 veces otro.
      var _gu = gasUnitChoices(profile, missingGases);
      var _guDef = _gu ? _histGasCaptureUnit(missingGases[0], vehicle) : null;
      if (_gu && _gu.indexOf(_guDef) < 0) _guDef = _gu[0];
      if (_gu) {
        html += '<div class="form-group" style="margin-bottom: var(--space-sm);"><label for="hist-gas-unit" style="font-size: var(--fs-sm);font-weight:600;">Unidad del reporte</label>' +
                '<select id="hist-gas-unit" data-chips onchange="histGasUnitChange(this.value)">' +
                _gu.map(function(u) { return '<option value="' + u + '"' + (u === _guDef ? ' selected' : '') + '>' + u + '</option>'; }).join('') +
                '</select></div>';
      }
      html += '<table style="width:100%;border-collapse:collapse;font-size:12px;">';
      missingGases.forEach(function(g) {
        // [3.0.2] Se teclea en la unidad de captura, como en Liberación (el reporte de Europa
        // viene en mg/km y el límite está en g/km); se guarda en g.unit.
        var cu = _guDef || _histGasCaptureUnit(g, vehicle);
        var dispLim = gasConvert(g.limit, g.unit, cu);
        html += '<tr class="hist-field-missing"><td style="padding: var(--space-xs) var(--space-sm);width:42%;font-weight:600;">' + escapeHtml(g.label) +
                ' <span id="hist-gas-unitlbl-' + escapeHtml(g.field) + '">' + _histGasUnitLabelHTML(g, cu) + '</span></td>';
        html += '<td style="padding: var(--space-xs) var(--space-sm);"><input type="number" inputmode="decimal" step="' + gasInputStep(cu) + '" min="0" id="hist-gas-' + escapeHtml(g.field) + '" data-gfield="' + escapeHtml(g.field) + '" data-glimit="' + g.limit + '" data-gunit="' + escapeHtml(g.unit) + '" data-gcap="' + escapeHtml(cu) + '" class="form-control" oninput="histGasInput(this)" style="width:120px;font-size:12px;padding: var(--space-xs) var(--space-sm);"></td>';
        html += '<td style="padding: var(--space-xs) var(--space-sm);width:150px;font-size: var(--fs-xs);" id="hist-gas-status-' + escapeHtml(g.field) + '">—</td></tr>';
      });
      html += '</table></details>';
    }
  }

  // Checklist de liberación (objetos retirados + evidencia). Lo que capturó el
  // liberador al liberar queda 🔒 (lo firmó). Lo asentado automáticamente en una
  // prueba anterior al checklist, y lo vacío, se puede fijar aquí.
  if (isEmissionsPurpose(vehicle.purpose) && typeof releaseChecklistRows === 'function' &&
      (status === 'archived' || status === 'pending-approval')) {
    var _cl = releaseChecklistRows(vehicle);
    var _clPend = _cl.objects.concat(_cl.docs).filter(function(r) { return !r.auto && (r.legacy || !r.value); }).length;
    html += '<details class="hist-section" ' + (_clPend ? 'open' : '') + '>';
    html += '<summary style="cursor:pointer;font-weight:700;font-size:12px;padding:6px 0;">Checklist de liberación' +
            (_cl.missing.length ? ' <span style="color:var(--warn-text);font-weight:800;">· ' + _cl.missing.length + ' faltantes</span>'
             : _cl.legacy ? ' <span style="color:var(--muted);">· asentado automáticamente (' + _clPend + ' filas)</span>'
             : ' <span style="color:var(--ok-text);">✓</span>') + '</summary>';
    if (_cl.legacy) html += '<div style="font-size: var(--fs-xs);color:var(--muted);margin-bottom: var(--space-sm);">Prueba liberada antes del ' + RELEASE_CHECKLIST_SINCE + ': las filas marcadas "auto" se llenaron solas. Confírmalas o corrígelas si sabes cómo quedó cada una; lo que fijes aquí manda sobre lo automático y queda registrado a tu nombre.</div>' +
        '<button type="button" class="btn btn-sm btn-ghost" style="margin-bottom: var(--space-sm);" onclick="histChecklistConfirmAll()">✔ Confirmar todo como está</button>';
    html += '<div id="hist-checklist">' + _histChecklistRowsHTML(vehicle) + '</div></details>';
  }

  // Firmas faltantes
  var sigs = td.signatures || {};
  var needSigR = needsReleaserSig && !(sigs.releaser && sigs.releaser.dataUrl);
  var needSigA = isEm && status === 'archived' && !(sigs.approver && sigs.approver.dataUrl);
  if (needSigR || needSigA) {
    html += '<details class="hist-section" open>';
    html += '<summary style="cursor:pointer;font-weight:700;font-size:12px;padding:6px 0;">Firmas <span style="color:var(--warn-text);font-weight:800;">· faltantes</span></summary>';
    html += '<div style="display:flex;gap: var(--space-sm);flex-wrap:wrap;padding:6px 0;">';
    if (needSigR) html += '<button class="btn btn-sm" onclick="histCaptureSig(\'releaser\')" id="hist-sig-releaser" style="background:var(--info-fill);color:#fff;font-size: var(--fs-sm);">✍️ Capturar firma del Liberador</button>';
    if (needSigA) html += '<button class="btn btn-sm" onclick="histCaptureSig(\'approver\')" id="hist-sig-approver" style="background:var(--info-fill);color:#fff;font-size: var(--fs-sm);">✍️ Capturar firma del Aprobador</button>';
    html += '</div><div style="font-size: var(--fs-xs);color:var(--muted);">La firma se registra con la fecha actual (captura retroactiva, queda asentado así).</div></details>';
  }

  html += '<div style="display:flex;gap: var(--space-sm);justify-content:flex-end;margin-top: var(--space-lg);border-top:1px solid var(--border);padding-top: var(--space-md);">';
  html += '<button class="btn btn-ghost" onclick="histCloseCompleteModal()">Cancelar</button>';
  html += '<button class="btn" onclick="histSaveCompleteModal()" style="background:var(--info-fill);color:#fff;font-weight:700;">💾 Guardar cambios</button>';
  html += '</div>';
  html += '</div></div>';

  var wrap = document.createElement('div');
  wrap.id = 'hist-complete-root';
  wrap.innerHTML = html;
  document.body.appendChild(wrap);
  // Aplicar valores a los selects clonados (no se pueden fijar por atributo)
  // Botones ANTES de fijar valores: así un valor "Otro" guardado (que no está en
  // las opciones) entra por el setter de uiChips en vez de perderse.
  if (typeof uiChipsEnhance === 'function') uiChipsEnhance(wrap);
  wrap.querySelectorAll('select.hist-input').forEach(function(sel) {
    var v = sel.getAttribute('data-value');
    if (v) sel.value = v;
  });
  if (typeof cascadeInjectTooltips === 'function') cascadeInjectTooltips();
  if (typeof a11yClickables === 'function') a11yClickables(wrap);
  var _histOverlay = document.getElementById('hist-complete-overlay');
  if (typeof a11yDialog === 'function' && _histOverlay) {
    window._histCompleteA11yClose = a11yDialog(_histOverlay, { onClose: function () {
      var root = document.getElementById('hist-complete-root');
      if (root && root.parentNode) root.parentNode.removeChild(root);
      _histCompleteState = null;
    }});
  }
}

// Filas del checklist dentro del modal Completar. El estado de lo tocado vive en
// _histCompleteState.checklist ('objects:kds' → 'ok'|'na') hasta Guardar.
function _histChecklistRowsHTML(vehicle) {
  var st = releaseChecklistRows(vehicle);
  var pend = (_histCompleteState && _histCompleteState.checklist) || {};
  function rowHTML(group, r) {
    var txt = RELEASE_CHECKLIST_TEXT[group];
    var k = group + ':' + r.key;
    var cur = pend[k] || r.value;
    var locked = r.auto || (r.value && !r.legacy);
    var right;
    if (locked) {
      right = '<span class="relcl-auto relcl-' + (r.value || 'pending') + '">' +
              (r.value ? escapeHtml((r.value === 'ok' && r.okText) || txt[r.value]) : '⚠️ Pendiente') + (r.auto ? '' : ' 🔒') + '</span>';
    } else {
      right = ['ok', 'na'].map(function(v) {
        return '<button type="button" class="relcl-opt' + (cur === v ? ' is-on relcl-' + v : '') + '" aria-pressed="' + (cur === v) + '" ' +
               'onclick="histChecklistSet(\'' + group + '\',\'' + r.key + '\',\'' + v + '\')">' +
               (v === 'ok' ? '✔ ' : '— ') + escapeHtml(txt[v]) + '</button>';
      }).join('');
    }
    var tag = pend[k] ? '<small>Se guardará al confirmar</small>'
            : r.legacy ? '<small>auto · anterior al checklist — toca una opción para confirmarla</small>'
            : r.auto ? '<small>Automático · ' + escapeHtml(r.reason) + '</small>'
            : (r.value ? '<small>Capturado por el liberador</small>' : '');
    return '<div class="relcl-row' + (cur ? '' : ' is-missing') + '"><div class="relcl-label">' + escapeHtml(r.label) + tag + '</div>' +
           '<div class="relcl-opts">' + right + '</div></div>';
  }
  return '<div class="relcl-head"><b>Objetos a retirar</b></div>' + st.objects.map(function(r) { return rowHTML('objects', r); }).join('') +
         '<div class="relcl-head" style="margin-top: var(--space-sm);"><b>Evidencia documental</b></div>' + st.docs.map(function(r) { return rowHTML('docs', r); }).join('');
}

function histChecklistSet(group, key, val) {
  if (!_histCompleteState) return;
  var vehicle = db.vehicles.find(function(v) { return v.id == _histCompleteState.vehicleId; });
  if (!vehicle) return;
  var k = group + ':' + key;
  var pend = _histCompleteState.checklist || (_histCompleteState.checklist = {});
  var row = releaseChecklistRows(vehicle)[group].find(function(r) { return r.key === key; });
  if (pend[k] === val) delete pend[k];                         // tocar lo elegido lo quita
  else if (row && row.value === val && !row.legacy) delete pend[k]; // ya guardado: no es cambio
  else pend[k] = val;   // [3.2.1] en una fila asentada sola, elegir su valor la CONFIRMA
  var host = document.getElementById('hist-checklist');
  if (host) host.innerHTML = _histChecklistRowsHTML(vehicle);
}

// [3.2.1] Confirma de un toque todas las filas asentadas solas con el valor que muestran.
function histChecklistConfirmAll() {
  if (!_histCompleteState) return;
  var vehicle = db.vehicles.find(function(v) { return v.id == _histCompleteState.vehicleId; });
  if (!vehicle) return;
  var pend = _histCompleteState.checklist || (_histCompleteState.checklist = {});
  var st = releaseChecklistRows(vehicle);
  ['objects', 'docs'].forEach(function(group) {
    st[group].forEach(function(r) { if (r.legacy && !pend[group + ':' + r.key]) pend[group + ':' + r.key] = r.value; });
  });
  var host = document.getElementById('hist-checklist');
  if (host) host.innerHTML = _histChecklistRowsHTML(vehicle);
}

function histCloseCompleteModal() {
  if (window._histCompleteA11yClose) {
    var fn = window._histCompleteA11yClose;
    window._histCompleteA11yClose = null;
    fn();
    return;
  }
  var root = document.getElementById('hist-complete-root');
  if (root && root.parentNode) root.parentNode.removeChild(root);
  _histCompleteState = null;
}

function histUnlockField(idx) {
  var wrapEl = document.getElementById('hist-reason-wrap-' + idx);
  if (wrapEl) wrapEl.style.display = '';
  var ta = document.getElementById('hist-reason-' + idx);
  if (ta) ta.focus();
}

function _histOnReasonInput(idx) {
  var ta = document.getElementById('hist-reason-' + idx);
  var input = document.getElementById('hist-f-' + idx);
  var hasReason = ta && String(ta.value).trim().length >= 5;
  if (input) input.disabled = !hasReason;
  if (ta) ta.style.borderColor = hasReason ? tokenColor('--ok-fill') : tokenColor('--warn-fill');
}

/**
 * [3.0.2] Unidad en que se teclea un gas al completar: la de captura del perfil de la prueba; si
 * ese perfil (congelado antes de que existiera la unidad de captura) no la trae, la del perfil
 * vigente de su regulación para el MISMO gas y la misma unidad guardada. Es solo presentación:
 * el valor siempre se guarda en g.unit.
 */
function _histGasCaptureUnit(g, vehicle) {
  if (g && g.captureUnit && typeof GAS_UNIT_FACTORS !== 'undefined' && GAS_UNIT_FACTORS[g.captureUnit]) return g.captureUnit;
  try {
    var reg = (typeof _libGetVehicleRegulation === 'function') ? _libGetVehicleRegulation(vehicle) : '';
    var cur = reg && typeof getRegulationProfile === 'function' ? getRegulationProfile(reg) : null;
    var m = cur && (cur.gases || []).filter(function(x) { return x.field === g.field && x.unit === g.unit; })[0];
    if (m) return gasCaptureUnit(m);
  } catch (e) {}
  return gasCaptureUnit(g);
}

function _histGasUnitLabelHTML(g, cu) {
  return '<span style="color:var(--muted);font-size: var(--fs-xs);">(' + escapeHtml(cu) + ' · límite ' + gasConvert(g.limit, g.unit, cu) + ')</span>' +
         (cu !== g.unit ? '<div style="font-size: var(--fs-2xs);color:var(--muted);font-weight:400;">se guarda en ' + escapeHtml(g.unit) + '</div>' : '');
}

/** [3.0.2] Cambiar la unidad del reporte: lo tecleado se relee en la unidad nueva. */
function histGasUnitChange(cu) {
  document.querySelectorAll('[id^="hist-gas-"][data-gfield]').forEach(function(inp) {
    var unit = inp.getAttribute('data-gunit');
    inp.setAttribute('data-gcap', cu);
    inp.step = gasInputStep(cu);
    var lbl = document.getElementById('hist-gas-unitlbl-' + inp.getAttribute('data-gfield'));
    if (lbl) lbl.innerHTML = _histGasUnitLabelHTML({ unit: unit, limit: parseFloat(inp.getAttribute('data-glimit')) }, cu);
    histGasInput(inp);
  });
}

/** [3.0.2] Lo tecleado en un gas de Completar, ya en la unidad en que se guarda. */
function _histGasStoredValue(input) {
  var typed = _libNormalizeVal(input.value);
  if (typed === null) return null;
  var cap = input.getAttribute('data-gcap'), unit = input.getAttribute('data-gunit');
  return (cap && unit) ? gasConvert(typed, cap, unit) : typed;
}

function histGasInput(input) {
  var field = input.getAttribute('data-gfield');
  var limit = parseFloat(input.getAttribute('data-glimit'));
  var statusEl = document.getElementById('hist-gas-status-' + field);
  if (!statusEl) return;
  var val = _histGasStoredValue(input);
  if (val === null) { statusEl.innerHTML = '—'; return; }
  var pass = val <= limit;
  var pctStr = _libPctOfLimitStr(val, limit) || '';
  var warn = _libValueImplausible(field, val) ? ' <span style="color:var(--warn-text);font-weight:700;">⚠ improbable</span>' : '';
  statusEl.innerHTML = (pass ? '<span style="color:var(--ok-text);font-weight:700;">✓ PASA</span>' : '<span style="color:var(--danger-text);font-weight:700;">✗ FALLA</span>') +
                       ' <span style="color:var(--muted);">' + pctStr + '</span>' + warn;
}

function histCaptureSig(which) {
  if (typeof sigCaptureOpen !== 'function') { showToast('Módulo de firmas no disponible', 'error'); return; }
  sigCaptureOpen({
    title: which === 'releaser' ? 'Firma del Liberador (retroactiva)' : 'Firma del Aprobador (retroactiva)',
    role: which === 'releaser' ? 'Liberador / Técnico' : 'Aprobador / Gerente',
    signerName: (typeof authGetCurrentUserName === 'function') ? authGetCurrentUserName('') : '',
    lockName: true,
    onSave: function(sig) {
      if (!_histCompleteState) return;
      _histCompleteState.sigCaptured[which] = sig;
      var btn = document.getElementById('hist-sig-' + which);
      if (btn) { btn.textContent = '✓ Firma capturada: ' + sig.signerName; btn.style.background = tokenColor('--ok-fill'); }
    },
    onCancel: function() {}
  });
}

function histSaveCompleteModal() {
  if (typeof authRequire === 'function' && !authRequire('test.retro_edit', 'edición retroactiva de un archivado')) return;
  if (!_histCompleteState) return;
  var vehicle = db.vehicles.find(function(v) { return v.id == _histCompleteState.vehicleId; });
  if (!vehicle) { histCloseCompleteModal(); return; }
  var td = vehicle.testData || {};

  var added = [], modified = [], invalid = false;
  histCompleteFields(vehicle).forEach(function(f, idx) {
    var input = document.getElementById('hist-f-' + idx);
    if (!input) return;
    var cur = _histGetPath(vehicle, f.path);
    if (f.zeroIsBlank && !_histBlank(cur) && Number(cur) === 0) cur = null;
    var isMissing = _histBlank(cur);
    var raw = String(input.value).trim();
    var newVal = raw === '' ? null : (f.num ? _libNormalizeVal(raw) : raw);
    if (isMissing) {
      if (newVal !== null && newVal !== '') added.push({ path: f.path, label: f.label, value: newVal, si: !!f.si });
    } else if (!input.disabled) {
      // Campo desbloqueado: solo cuenta si cambió de verdad
      var changed = f.num ? (_libNormalizeVal(String(cur)) !== newVal) : (String(cur) !== raw);
      if (!changed) return;
      var ta = document.getElementById('hist-reason-' + idx);
      var reason = ta ? String(ta.value).trim() : '';
      if (reason.length < 5) {
        invalid = true;
        // [2.12.0] La razón que falta se marca en SU campo (aria-invalid + mensaje).
        if (ta) uiFieldError(ta, 'Escribe por qué cambia (5 caracteres o más).');
        return;
      }
      modified.push({ path: f.path, label: f.label, old: cur, value: newVal, reason: reason, si: !!f.si });
    }
  });
  if (invalid) {
    uiFocusFirstInvalid(document.getElementById('hist-complete-overlay') || document);
    showToast('Falta la razón del cambio en los campos marcados.', 'error');
    return;
  }

  var addedGases = {};
  document.querySelectorAll('[id^="hist-gas-"][data-gfield]').forEach(function(inp) {
    var v = _histGasStoredValue(inp);
    if (v !== null) addedGases[inp.getAttribute('data-gfield')] = v;
  });

  var sigCaptured = _histCompleteState.sigCaptured || {};
  var checklistChanges = Object.assign({}, _histCompleteState.checklist || {});
  if (!added.length && !modified.length && !Object.keys(addedGases).length && !Object.keys(sigCaptured).length && !Object.keys(checklistChanges).length) {
    showToast('No hay cambios que guardar', 'info');
    return;
  }

  if (modified.length > 0) {
    // Modificar valores ya guardados exige firma digital (queda en testData.retroSignatures)
    sigCaptureOpen({
      title: 'Firma — modificación retroactiva (' + modified.length + ' campo' + (modified.length === 1 ? '' : 's') + ')',
      role: 'Responsable del cambio',
      signerName: _histCurrentUserName(),
      lockName: true,
      onSave: function(sig) {
        var _now = cascadeVehicleAfterSign(vehicle, null);
        if (!_now.v) { showToast(_now.why, 'error', 9000); return; }
        _histApplyRetro(_now.v, added, modified, addedGases, sigCaptured, sig, checklistChanges);
      },
      onCancel: function() { showToast('Guardado cancelado — la modificación requiere firma', 'info'); }
    });
  } else {
    _histApplyRetro(vehicle, added, modified, addedGases, sigCaptured, null, checklistChanges);
  }
}

function _histApplyRetro(vehicle, added, modified, addedGases, sigCaptured, changeSig, checklistChanges) {
  undoPush('cop15', 'Completar datos retroactivos: ' + (vehicle.vin || vehicle.id));
  if (!vehicle.testData) vehicle.testData = {};
  var userName = changeSig ? changeSig.signerName : _histCurrentUserName();
  var nowIso = new Date().toISOString();

  var wroteSi = false;
  added.concat(modified).forEach(function(ch) {
    _histSetPath(vehicle, ch.path, ch.value);
    if (ch.si) wroteSi = true;
  });
  if (wroteSi) vehicle.testData.unitSystem = 'SI';

  var gasFields = Object.keys(addedGases);
  if (gasFields.length) {
    if (!vehicle.testData.gasResults) vehicle.testData.gasResults = {};
    var lib = vehicle.testData.gasResults.liberador;
    if (!lib) {
      lib = vehicle.testData.gasResults.liberador = { values: {}, capturedBy: userName, capturedAt: nowIso, retro: true };
    }
    if (!lib.values) lib.values = {};
    lib.retroFields = (lib.retroFields || []).concat(gasFields.filter(function(f) { return lib.retroFields ? lib.retroFields.indexOf(f) === -1 : true; }));
    gasFields.forEach(function(f) { if (_histBlank(lib.values[f])) lib.values[f] = addedGases[f]; });
    _libAuditImplausibleValues(vehicle, addedGases, 'retroactivo');
  }

  var clChanges = checklistChanges || {};
  var clLabels = [];
  Object.keys(clChanges).forEach(function(k) {
    var parts = k.split(':'), group = parts[0], key = parts[1];
    if (!RELEASE_CHECKLIST[group]) return;
    var cl = vehicle.testData.releaseChecklist || (vehicle.testData.releaseChecklist = {});
    (cl[group] = cl[group] || {})[key] = clChanges[k];
    cl.retro = true; cl.by = userName; cl.at = nowIso;
    var it = RELEASE_CHECKLIST[group].find(function(x) { return x.key === key; });
    clLabels.push((it ? it.label : key) + ': ' + RELEASE_CHECKLIST_TEXT[group][clChanges[k]]);
  });

  ['releaser', 'approver'].forEach(function(which) {
    if (sigCaptured[which]) {
      if (!vehicle.testData.signatures) vehicle.testData.signatures = {};
      vehicle.testData.signatures[which] = Object.assign({}, sigCaptured[which], { retro: true });
    }
  });

  if (changeSig) {
    if (!vehicle.testData.retroSignatures) vehicle.testData.retroSignatures = [];
    vehicle.testData.retroSignatures.push(changeSig);
  }

  var sigNames = Object.keys(sigCaptured);
  vehicle.timeline = vehicle.timeline || [];
  vehicle.timeline.push({
    timestamp: nowIso,
    user: userName,
    action: 'Datos completados retroactivamente',
    data: {
      added: added.map(function(a) { return a.label; }).concat(gasFields.map(function(f) { return 'Resultado de ' + f; })).concat(sigNames.map(function(s) { return 'Firma ' + (s === 'releaser' ? 'Liberador' : 'Aprobador'); })).concat(clLabels.map(function(l) { return 'Checklist · ' + l; })),
      modified: modified.map(function(m) { return { campo: m.label, antes: m.old, despues: m.value, razon: m.reason }; }),
      signature: changeSig ? { signerName: changeSig.signerName, signedAt: changeSig.signedAt } : null
    }
  });
  vehicle.lastModified = nowIso;

  var detail = added.length + gasFields.length + clLabels.length + ' campo(s) añadidos' +
      (modified.length ? '; ' + modified.length + ' modificados con razón: ' + modified.map(function(m) { return m.label + ' (' + m.reason + ')'; }).join('; ') : '') +
      (sigNames.length ? '; firmas capturadas: ' + sigNames.join(', ') : '');
  var _rb = {}, _ra = {};
  modified.forEach(function(m) { _rb[m.label] = m.old; _ra[m.label] = m.value; });
  added.forEach(function(a) { _rb[a.label] = null; _ra[a.label] = a.value !== undefined ? a.value : '(capturado)'; });
  auditLog('cop15', 'retro_edit', { type: 'vehicle', id: vehicle.id, label: vehicle.vin }, detail, { before: _rb, after: _ra });

  saveDB();
  histCloseCompleteModal();
  if (typeof renderHistory === 'function') { try { renderHistory(); } catch (e) {} }
  if (typeof refreshAllLists === 'function') refreshAllLists();
  var comp = validatePdfCompleteness(vehicle);
  var _okMsg = isEmissionsPurpose(vehicle.purpose) ? '✓ Datos completados — el PDF ya se puede generar' : '✓ Datos de la prueba guardados';
  showToast(comp.ok ? _okMsg : 'Guardado. Aún faltan ' + comp.missing.length + ' campos', comp.ok ? 'success' : 'info');
}

// [v23.4] Menú ⋯ de una fila del Historial: agrupa las acciones poco frecuentes y aleja
// "Eliminar" del botón PDF, que es el que se toca a diario.
function histRowMenu(vehicleId) {
  var v = db.vehicles.find(function(x) { return x.id == vehicleId; });
  if (!v) return;
  var id = parseInt(vehicleId);
  var close = function() { var m = document.getElementById('globalModal'); if (m) m.style.display = 'none'; };
  showModal({ title: escapeHtml(v.vin || ''), body: '<p class="miss-intro">' + escapeHtml(v.configCode || '') + '</p>',
    buttons: [
      { label: '🕘 Historial y cambios', cls: 'btn-primary', onclick: function() { close(); setTimeout(function() { histShowTimelineModal(id); }, 220); } }
    ].concat((v.status === 'archived' && !vehicleIsHistoric(v) && _cascadeCan('test.retro_edit'))   // [3.8.0]
      ? [{ label: '📝 Corregir datos de la prueba…', onclick: function() { close(); setTimeout(function() { histOpenCompleteModal(id); }, 220); } }]
      : []).concat((_cascadeCan('test.register') || _cascadeCan('test.retro_edit'))   // [2.4.0]
      ? [{ label: '✏️ Corregir alta (VIN / configuración)…', onclick: function() { close(); setTimeout(function() { vehicleCorrectAltaOpen(id); }, 220); } }]
      : []).concat((v.status === 'archived' && isEmissionsPurpose(v.purpose) && _cascadeCan('test.retro_edit') && typeof vetsAttachStart === 'function')   // [2.5.0]
      ? [{ label: '🔎 Comparar con VETS…', onclick: function() { close(); setTimeout(function() { vetsAttachStart('comparar', id); }, 220); } }]
      : []).concat(_cascadeCan('test.delete')   // [2.1.0] solo se ofrece a quien puede
      ? [{ label: '🗑 Eliminar vehículo…', onclick: function() { close(); setTimeout(function() { deleteVehicleCascade(id); }, 220); } }]
      : []) });
}

// ══════════════════════════════════════════════════════════════════════
// [2.4.0] ✏️ CORREGIR ALTA — VIN y configuración de un vehículo ya registrado
//
// Antes no había forma: un WGN capturado como 5DR obligaba a borrar el vehículo y
// darlo de alta otra vez, perdiendo línea de tiempo, preacondicionamiento, soak y el
// crédito en el plan. Corregir CONSERVA el vehículo (mismo id) y arrastra el cambio a
// todo lo que depende de él: evidencia del plan, filas del plan, mesa del CoP y uso
// de consumibles.
//
// Reglas por etapa (vehicleAltaCorrectionPlan es LA definición):
//  · Antes de la firma del liberador: se corrige con el permiso de alta.
//  · Enviado a aprobación: firma de quien libera; si cambia la regulación, la captura
//    ya no corresponde y el vehículo regresa a "Listo para liberar".
//  · Archivado: firma de quien corrige archivados. Si el cambio mueve la regulación,
//    NO se permite: su resultado se juzgó con los gases y límites congelados de la
//    regulación anterior, y el F05 citaría una norma que no corresponde a esos límites.
// ══════════════════════════════════════════════════════════════════════

var ALTA_CORR_VIN_RE = /^[A-HJ-NPR-Z0-9]{17}$/;
// Nombres legibles de las columnas del catálogo (el Alta las muestra en mayúsculas).
var ALTA_CORR_FIELD_LABELS = {
    'Modelo': 'Modelo', 'MODEL YEAR (VIN)': 'Año modelo', 'ENGINE CAPACITY': 'Motor', 'TRANSMISSION': 'Transmisión',
    'ENVIRONMENT PACKAGE': 'Paquete ambiental', 'EMISSION REGULATION': 'Regulación', 'REGION': 'Región',
    'TIRE ASSY': 'Llantas', 'BODY TYPE': 'Carrocería', 'DRIVE TYPE': 'Manejo', 'ENGINE PACKAGE': 'Paquete de motor'
};

/**
 * Dígito verificador del VIN (posición 9), el mismo cálculo que la validación del
 * Alta. PURA. Devuelve {valid: true|false|null, expected, actual}; null = no aplica
 * (VIN incompleto o con caracteres no válidos).
 */
function vinCheckDigit(vin) {
    vin = String(vin || '').toUpperCase();
    if (!ALTA_CORR_VIN_RE.test(vin)) return { valid: null, expected: '', actual: '' };
    var map = { A:1,B:2,C:3,D:4,E:5,F:6,G:7,H:8,J:1,K:2,L:3,M:4,N:5,P:7,R:9,S:2,T:3,U:4,V:5,W:6,X:7,Y:8,Z:9 };
    var w = [8,7,6,5,4,3,2,10,0,9,8,7,6,5,4,3,2];
    var sum = 0;
    for (var i = 0; i < 17; i++) {
        var c = vin[i];
        sum += (/\d/.test(c) ? parseInt(c, 10) : (map[c] || 0)) * w[i];
    }
    var rem = sum % 11;
    var expected = rem === 10 ? 'X' : String(rem);
    return { valid: vin[8] === expected, expected: expected, actual: vin[8] };
}

/** La configuración del alta a partir de una fila del catálogo: solo las columnas de la cascada. PURA. */
function altaConfigFromCatalog(entry, keys) {
    var c = {};
    (keys || []).forEach(function(k) {
        if (entry && entry[k] != null && entry[k] !== '') c[k] = entry[k];
    });
    return c;
}

/** [3.22.0] Formato de prueba de un propósito: 'emisiones' | 'training' | 'simple'. PURA. */
function altaPurposeGroup(p) {
    if (typeof isTrainingPurpose === 'function' && isTrainingPurpose(p)) return 'training';
    if (typeof isEmissionsPurpose === 'function' && isEmissionsPurpose(p)) return 'emisiones';
    return 'simple';
}

function _altaCorrRegOf(v, cfg) {
    return String((v && v.regulationOverride && v.regulationOverride.name) || (cfg && cfg['EMISSION REGULATION']) || '').trim();
}

/**
 * Qué implica corregir el alta de un vehículo. PURA: no toca `db` ni el DOM. La usan
 * el modal (vista previa en vivo) y vehicleCorrectAlta (candado en la capa de datos).
 * change = {vin?, configCode?, config?} · ctx = {vehicles, famKeyOf?}
 */
function vehicleAltaCorrectionPlan(vehicle, change, ctx) {
    ctx = ctx || {}; change = change || {};
    var out = { ok: false, errors: [], warnings: [], changes: [], vinChanged: false, configChanged: false,
                regChanged: false, famChanged: false, stage: '', perm: 'test.register', requiresSignature: false,
                resetRelease: false, newVin: '', newConfig: null, newConfigCode: '', regBefore: '', regAfter: '' };
    if (!vehicle) { out.errors.push('Ese vehículo ya no existe.'); return out; }
    var same = (typeof stableStringify === 'function') ? stableStringify : JSON.stringify;
    var oldVin = String(vehicle.vin || '').trim().toUpperCase();
    var newVin = change.vin != null ? String(change.vin).trim().toUpperCase() : oldVin;
    var oldCfg = vehicle.config || {};
    var newCfg = change.config || oldCfg;
    var newCode = change.configCode != null ? String(change.configCode) : String(vehicle.configCode || '');
    out.newVin = newVin; out.newConfig = newCfg; out.newConfigCode = newCode;
    out.vinChanged = newVin !== oldVin;
    out.configChanged = newCode !== String(vehicle.configCode || '') || same(newCfg) !== same(oldCfg);
    // [3.22.0] El propósito también se corrige aquí: una prueba registrada como CoP que no
    // lo era (o al revés) cambia lo que cuenta para la conformidad de la producción.
    var oldP = String(vehicle.purpose || '');
    var newP = change.purpose != null ? String(change.purpose) : oldP;
    out.newPurpose = newP;
    out.purposeChanged = newP !== oldP;

    if (!out.vinChanged && !out.configChanged && !out.purposeChanged) out.errors.push('No hay cambios: el VIN, la configuración y el propósito son los mismos.');

    if (out.purposeChanged) {
        var pl = function(p) { return p ? ((typeof uiLabel === 'function') ? uiLabel('purpose', p) : p) : '—'; };
        if (altaPurposeGroup(newP) !== altaPurposeGroup(oldP)) {
            out.errors.push('Cambiar de ' + pl(oldP) + ' a ' + pl(newP) + ' cambia el formato de la prueba (emisiones, formato simple o training): ' +
                            'no es una corrección de alta. Para eso hay que registrar la prueba de nuevo.');
        } else if (!newP) {
            out.errors.push('Elige el propósito.');
        }
        out.changes.push({ campo: 'Propósito', key: 'purpose', antes: pl(oldP), despues: pl(newP) });
        if (typeof copPurposeCounts === 'function') {
            if (copPurposeCounts(oldP) && !copPurposeCounts(newP)) {
                out.warnings.push('Deja de contar para el CoP: sale de la mesa de su familia, del estatus del año y del REQ de corporativo. Los juicios ya guardados no cambian.');
            } else if (!copPurposeCounts(oldP) && copPurposeCounts(newP)) {
                out.warnings.push('Pasa a contar para el CoP de su familia (si está aprobada y es válida). Los juicios ya guardados no cambian.');
            }
        }
    }

    if (out.vinChanged) {
        if (!ALTA_CORR_VIN_RE.test(newVin)) {
            out.errors.push('El VIN debe tener 17 caracteres: letras y números, sin I, O ni Q.');
        } else {
            var cd = vinCheckDigit(newVin);
            if (cd.valid === false) out.warnings.push('El dígito verificador (posición 9) no coincide: se esperaba "' + cd.expected + '". Revisa el VIN antes de guardar.');
            var otros = (ctx.vehicles || []).filter(function(x) {
                return x && x !== vehicle && String(x.id) !== String(vehicle.id) && String(x.vin || '').toUpperCase() === newVin;
            });
            if (otros.some(function(x) { return vehicleIsLive(x); })) {
                out.errors.push('Ya hay otro vehículo EN CURSO con el VIN ' + newVin + '. Corrige o elimina ese primero.');
            } else if (otros.length) {
                out.warnings.push('Ese VIN ya tiene ' + otros.length + ' prueba(s) archivada(s): este vehículo quedará como un re-ensayo del mismo VIN.');
            }
        }
        out.changes.push({ campo: 'VIN', antes: oldVin || '—', despues: newVin });
    }

    if (out.configChanged) {
        out.changes.push({ campo: 'Configuración', antes: vehicle.configCode || '—', despues: newCode || '—' });
        var keys = {};
        Object.keys(oldCfg).concat(Object.keys(newCfg)).forEach(function(k) { keys[k] = true; });
        Object.keys(keys).forEach(function(k) {
            var a = oldCfg[k] == null ? '' : String(oldCfg[k]), b = newCfg[k] == null ? '' : String(newCfg[k]);
            if (a !== b) out.changes.push({ campo: ALTA_CORR_FIELD_LABELS[k] || k, key: k, antes: a || '—', despues: b || '—' });
        });
    }

    out.regBefore = _altaCorrRegOf(vehicle, oldCfg);
    out.regAfter = _altaCorrRegOf(vehicle, newCfg);
    out.regChanged = out.regBefore.toUpperCase() !== out.regAfter.toUpperCase();
    if (typeof ctx.famKeyOf === 'function') {
        try { out.famChanged = ctx.famKeyOf(vehicle) !== ctx.famKeyOf({ config: newCfg }); } catch (e) {}
    }

    var td = vehicle.testData || {};
    var firmado = !!(td.signatures && td.signatures.releaser) || vehicle.status === 'pending-approval';
    if (vehicleIsHistoric(vehicle)) {
        // [2.30.0] Prueba histórica: antes de confirmarse se corrige con el permiso de
        // adjuntar VETS (los gases se comparan al confirmar, contra la regulación que
        // quede). Ya confirmada vale como archivada: firma y sin cambio de regulación.
        if (vehicle.historic && vehicle.historic.state === 'confirmado') {
            out.stage = 'historico-confirmado'; out.perm = 'test.retro_edit'; out.requiresSignature = true;
            if (out.regChanged) {
                out.errors.push('Esta prueba histórica ya se confirmó comparando sus gases con ' + (out.regBefore || 'la regulación anterior') +
                    '. Cambiar a ' + (out.regAfter || '—') + ' no es una corrección de alta: elige una configuración con la misma regulación.');
            }
        } else {
            out.stage = 'historico'; out.perm = 'test.vets';
            if (out.regChanged) out.warnings.push('Cambia la regulación: al confirmar, los gases se compararán contra ' + (out.regAfter || '—') + '.');
        }
    } else if (vehicle.status === 'archived') {
        out.stage = 'archivado'; out.perm = 'test.retro_edit'; out.requiresSignature = true;
        if (out.regChanged) {
            out.errors.push('Este vehículo ya está aprobado y el cambio mueve su regulación (' + (out.regBefore || '—') + ' → ' +
                (out.regAfter || '—') + '). Su resultado se juzgó con los gases y límites de ' + (out.regBefore || 'la anterior') +
                ', así que no es una corrección de alta: la prueba se tendría que volver a evaluar. Elige una configuración con la misma regulación o consúltalo con un Signatario.');
        }
    } else if (firmado) {
        out.stage = 'firmado'; out.perm = 'test.release'; out.requiresSignature = true;
        if (out.regChanged) {
            out.resetRelease = true;
            out.warnings.push('Cambia la regulación (' + (out.regBefore || '—') + ' → ' + (out.regAfter || '—') +
                '): se borran la captura y la firma del liberador y el vehículo regresa a "Listo para liberar" para capturar contra los límites correctos.');
        }
    } else {
        out.stage = 'abierto';
        if (out.regChanged && td.gasResults && td.gasResults.liberador) {
            out.warnings.push('Cambia la regulación: revisa la captura de gases en Liberación.');
        }
    }
    if (out.famChanged) out.warnings.push('Cambia la familia CoP: el vehículo sale de la mesa de trabajo de la familia anterior. Los juicios ya guardados no cambian.');
    if (out.configChanged && vehicle.homolog && (vehicle.homolog.mcCode || vehicle.homolog.f0 != null)) {
        out.warnings.push('La ficha de homologación (f0/f1/f2, CO₂ declarado) se capturó con la configuración anterior: revísala.');
    }
    out.ok = out.errors.length === 0;
    return out;
}

/**
 * Aplica la corrección. Es LA forma de cambiar el VIN o la configuración de un vehículo
 * registrado. Devuelve {ok, reason?, needSignature?, plan, tp, inv, cop}.
 */
function vehicleCorrectAlta(vehicleId, change, motivo, sig) {
    var v = (db.vehicles || []).find(function(x) { return x && x.id == vehicleId; });
    var ctx = { vehicles: db.vehicles, famKeyOf: (typeof copVehicleFamilyKey === 'function') ? copVehicleFamilyKey : null };
    var plan = vehicleAltaCorrectionPlan(v, change, ctx);
    if (!plan.ok) return { ok: false, reason: plan.errors.join(' '), plan: plan };
    // El candado va en la capa de datos (v18.5): ocultar el botón es UX.
    if (!_cascadeGate(plan.perm, 'corregir el alta de un vehículo')) return { ok: false, reason: 'Tu rol no puede hacer esta corrección.', plan: plan };
    motivo = String(motivo || '').trim();
    if (motivo.length < 5) return { ok: false, reason: 'Escribe el motivo de la corrección (al menos 5 caracteres).', plan: plan };
    if (plan.requiresSignature && !(sig && sig.dataUrl)) return { ok: false, needSignature: true, reason: 'Esta corrección requiere firma.', plan: plan };
    if (!_releasePreflightStorage('corregir el alta')) return { ok: false, reason: 'No hay espacio en este dispositivo.', plan: plan };

    var dbAntes = JSON.stringify(db);   // si saveDB falla, se restaura TODO (no solo el vehículo)
    var before = { vin: v.vin || '', configCode: v.configCode || '', famKey: ctx.famKeyOf ? ctx.famKeyOf(v) : '', purpose: v.purpose || '' };
    if (typeof undoPush === 'function') undoPush('all', 'Corregir alta: ' + (v.vin || ''));
    var ahora = new Date().toISOString();
    var quien = (typeof authGetCurrentUserName === 'function' ? authGetCurrentUserName('') : '') || 'Sistema';

    if (plan.vinChanged) {
        // La copia con el VIN viejo que quede en otros equipos se retira con esta marca;
        // `vinChanges` es lo que permite volver a ese VIN después (vehicleIsTombstoned).
        if (typeof vehicleTombstonesUnion === 'function') {
            db.deletedVehicles = vehicleTombstonesUnion(db.deletedVehicles, [{
                id: v.id, vin: v.vin || '', registeredAt: v.registeredAt || '', status: v.status || '',
                deletedAt: ahora, by: quien, kind: 'vin-corregido', to: plan.newVin }]);
        }
        (v.vinChanges = v.vinChanges || []).push({ from: v.vin || '', to: plan.newVin, at: ahora, by: quien });
        v.vin = plan.newVin;
    }
    if (plan.configChanged) {
        v.config = JSON.parse(JSON.stringify(plan.newConfig));
        v.configCode = plan.newConfigCode;
    }
    if (plan.purposeChanged) v.purpose = plan.newPurpose;
    var td = v.testData = v.testData || {};
    if (plan.resetRelease) {
        if (td.gasResults) { delete td.gasResults.liberador; delete td.gasResults.aprobador; delete td.gasResults.mismatch; }
        if (td.signatures) { delete td.signatures.releaser; delete td.signatures.approver; }
        var razon = 'Alta corregida (cambió la regulación ' + plan.regBefore + ' → ' + plan.regAfter + '): ' + motivo;
        (v.returnHistory = v.returnHistory || []).push({ at: ahora, by: quien, reason: razon, gases: [] });
        v.pendingReturn = { at: ahora, by: quien, reason: razon };
        v.status = 'ready-release';
    }
    var corr = { at: ahora, by: quien, reason: motivo, stage: plan.stage, changes: plan.changes, resetRelease: plan.resetRelease };
    if (sig) corr.signature = sig;
    (v.altaCorrections = v.altaCorrections || []).push(corr);
    (v.timeline = v.timeline || []).push({
        timestamp: ahora, user: quien, action: 'Alta corregida',
        data: { modified: plan.changes.map(function(c) { return { campo: c.campo, antes: c.antes, despues: c.despues, razon: motivo }; }),
                resetRelease: plan.resetRelease, signed: !!sig }
    });

    if (saveDB() === false) {
        db = JSON.parse(dbAntes);
        return { ok: false, reason: 'No se pudo guardar (almacenamiento del dispositivo). No se cambió nada.', plan: plan };
    }

    // Lo que depende del vehículo. Cada módulo guarda lo suyo.
    var tp = (typeof tpOnVehicleAltaCorrected === 'function') ? tpOnVehicleAltaCorrected(v, before) : { tested: 0, items: 0 };
    if ((tp.tested || tp.items) && typeof tpSave === 'function') tpSave();
    var inv = 0;
    if (plan.vinChanged && typeof invState !== 'undefined' && invState && Array.isArray(invState.usageLog)) {
        invState.usageLog.forEach(function(u) { if (u && u.vin === before.vin) { u.vin = v.vin; inv++; } });
        if (inv && typeof invSave === 'function') invSave();
    }
    var cop = (typeof copOnVehicleAltaCorrected === 'function') ? copOnVehicleAltaCorrected(v, before) : { renamed: 0, removed: 0, manualLeft: 0 };
    if (plan.purposeChanged && typeof copInvalidateCache === 'function') copInvalidateCache();
    if (plan.vinChanged) {
        try {
            var sk = JSON.parse(localStorage.getItem('kia_soak_timer') || 'null');
            if (sk && sk.vehicleId == v.id) { sk.vin = v.vin; localStorage.setItem('kia_soak_timer', JSON.stringify(sk)); }
        } catch (e) {}
    }

    if (typeof auditLog === 'function') {
        auditLog('cop15', 'alta_corregida', { type: 'vehicle', id: v.id, label: v.vin },
            plan.changes.map(function(c) { return c.campo + ': ' + c.antes + ' → ' + c.despues; }).join(' · ') +
            ' · motivo: ' + motivo + (plan.resetRelease ? ' · regresa a Listo para liberar' : '') + (sig ? ' · firmado' : '') +
            ' · evidencia del plan: ' + tp.tested + ', filas: ' + tp.items + (cop.removed ? ', sale de la mesa CoP de su familia anterior' : ''),
            { before: plan.changes.reduce(function(o, c) { o[c.campo] = c.antes; return o; }, {}),
              after: plan.changes.reduce(function(o, c) { o[c.campo] = c.despues; return o; }, {}) });
    }
    try { refreshAllLists(); } catch (e) {}
    try { updateProgressBar(); } catch (e) {}
    if (typeof renderHistory === 'function') { try { renderHistory(); } catch (e) {} }
    if (typeof tpRefreshFamilies === 'function') { try { tpRefreshFamilies(); } catch (e) {} }
    if (typeof tpUpdateBadges === 'function') { try { tpUpdateBadges(); } catch (e) {} }
    return { ok: true, plan: plan, tp: tp, inv: inv, cop: cop };
}

// ── Modal ──

function _altaCorrCatalog() {
    var list = (typeof allConfigurations !== 'undefined' && Array.isArray(allConfigurations)) ? allConfigurations : [];
    return list.filter(function(c) { return c && c.codigo_config_text; });
}

function _altaCorrLabel(c) {
    return [c.codigo_config_text, c['Modelo'], c['MODEL YEAR (VIN)'], c['ENGINE CAPACITY'], c['TRANSMISSION'],
            c['BODY TYPE'], c['REGION'], c['EMISSION REGULATION']].filter(Boolean).join(' · ');
}

function _altaCorrFold(s) { return (typeof _uiFold === 'function') ? _uiFold(s) : String(s || '').toLowerCase(); }

/** Llena la lista de configuraciones según la búsqueda (todas las palabras deben aparecer). */
function _altaCorrFill() {
    var st = window._altaCorr; if (!st) return;
    var sel = document.getElementById('altaCorrCfg'), q = document.getElementById('altaCorrBuscar');
    if (!sel) return;
    var palabras = _altaCorrFold(q ? q.value : '').split(/\s+/).filter(Boolean);
    var actual = sel.value || st.selected || '__actual__';
    var html = '<option value="__actual__">(sin cambio) ' + escapeHtml(st.code || '—') + '</option>';
    var n = 0, total = 0;
    _altaCorrCatalog().forEach(function(c) {
        var lab = _altaCorrLabel(c);
        var f = _altaCorrFold(lab);
        if (palabras.some(function(p) { return f.indexOf(p) === -1; })) return;
        total++;
        if (n >= 200) return;
        n++;
        // El código ya trae modelo, motor, carrocería, región y regulación: se muestra solo
        // él (es lo que el técnico ve en el Alta); la búsqueda sí usa todos los campos.
        html += '<option value="' + escapeHtml(c.codigo_config_text) + '" title="' + escapeHtml(lab) + '">' + escapeHtml(c.codigo_config_text) + '</option>';
    });
    sel.innerHTML = html;
    sel.value = [].some.call(sel.options, function(o) { return o.value === actual; }) ? actual : '__actual__';
    var cnt = document.getElementById('altaCorrCount');
    if (cnt) cnt.textContent = total + ' configuraciones' + (total > n ? ' (se muestran ' + n + '; escribe más para acotar)' : '');
    _altaCorrRefresh();
}

function _altaCorrChange() {
    var st = window._altaCorr; if (!st) return null;
    var vin = (document.getElementById('altaCorrVin') || {}).value;
    var sel = document.getElementById('altaCorrCfg');
    var code = sel ? sel.value : '__actual__';
    st.selected = code;
    var change = { vin: vin };
    var ps = document.getElementById('altaCorrPurpose');
    if (ps) change.purpose = ps.value;
    if (code && code !== '__actual__') {
        var entry = _altaCorrCatalog().find(function(c) { return c.codigo_config_text === code; });
        if (entry) {
            change.configCode = code;
            change.config = altaConfigFromCatalog(entry, Object.keys(fieldMapping));
        }
    }
    return change;
}

function _altaCorrRefresh() {
    var st = window._altaCorr; if (!st) return;
    var v = db.vehicles.find(function(x) { return x.id == st.id; });
    var box = document.getElementById('altaCorrEfectos');
    if (!v || !box) return;
    var change = _altaCorrChange();
    var plan = vehicleAltaCorrectionPlan(v, change, { vehicles: db.vehicles,
        famKeyOf: (typeof copVehicleFamilyKey === 'function') ? copVehicleFamilyKey : null });
    st.plan = plan;
    var motivo = String((document.getElementById('altaCorrMotivo') || {}).value || '').trim();
    var cd = vinCheckDigit(change.vin);
    var vinHint = document.getElementById('altaCorrVinHint');
    if (vinHint) vinHint.textContent = cd.valid === null ? (String(change.vin || '').length + '/17 caracteres')
        : (cd.valid ? '✓ Dígito verificador correcto' : '⚠ Dígito verificador: se esperaba "' + cd.expected + '" en la posición 9');

    var h = '';
    if (plan.changes.length) {
        h += '<table class="u-cards" style="width:100%;font-size:var(--fs-xs);border-collapse:collapse;margin-top:var(--space-sm);"><thead><tr>' +
             '<th style="text-align:left;padding:var(--space-2xs) var(--space-sm);">Campo</th><th style="text-align:left;padding:var(--space-2xs) var(--space-sm);">Antes</th><th style="text-align:left;padding:var(--space-2xs) var(--space-sm);">Después</th></tr></thead><tbody>';
        plan.changes.forEach(function(c) {
            h += '<tr><td style="padding:var(--space-2xs) var(--space-sm);font-weight:600;">' + escapeHtml(c.campo) + '</td>' +
                 '<td style="padding:var(--space-2xs) var(--space-sm);color:var(--danger-text);">' + escapeHtml(c.antes) + '</td>' +
                 '<td style="padding:var(--space-2xs) var(--space-sm);color:var(--ok-text);">' + escapeHtml(c.despues) + '</td></tr>';
        });
        h += '</tbody></table>';
    }
    var nEv = (typeof tpState !== 'undefined' && tpState && tpState.testedList || []).filter(function(t) {
        return t && ((t.vehicleId != null && String(t.vehicleId) === String(v.id)) || (!!v.vin && typeof tpTestedVin === 'function' && tpTestedVin(t) === v.vin));
    }).length;
    var info = [];
    if (plan.ok && plan.configChanged && nEv) info.push('Su prueba registrada en el plan (' + nEv + ') pasa a contar para la configuración nueva.');
    if (plan.ok && plan.requiresSignature) info.push('Está ' + (plan.stage === 'archivado' ? 'archivado' : 'enviado a aprobación') + ': la corrección se firma y queda en su historial.');
    info.forEach(function(t) { h += '<div style="margin-top:var(--space-sm);font-size:var(--fs-sm);color:var(--tp-text);">ℹ️ ' + escapeHtml(t) + '</div>'; });
    plan.warnings.forEach(function(t) { h += '<div style="margin-top:var(--space-sm);padding:var(--space-sm) var(--space-md);border-radius:var(--radius-md);background:var(--warn-tint);font-size:var(--fs-sm);">⚠️ ' + escapeHtml(t) + '</div>'; });
    plan.errors.forEach(function(t) { h += '<div style="margin-top:var(--space-sm);padding:var(--space-sm) var(--space-md);border-radius:var(--radius-md);background:var(--danger-tint);font-size:var(--fs-sm);">⛔ ' + escapeHtml(t) + '</div>'; });
    if (plan.ok && motivo.length < 5) h += '<div style="margin-top:var(--space-sm);font-size:var(--fs-sm);color:var(--muted);">Escribe el motivo para poder guardar.</div>';
    box.innerHTML = h;

    var btn = st.overlay ? st.overlay.querySelector('[data-modal-btn="1"]') : null;
    if (btn) {
        uiExplainDisabled(btn, !plan.ok ? (plan.errors[0] || 'No se puede corregir en esta etapa.')
            : motivo.length < 5 ? 'Escribe el motivo (5 caracteres o más) para poder guardar.' : '');
        btn.textContent = plan.requiresSignature ? 'Firmar y guardar' : 'Guardar corrección';
    }
}

/** [3.22.0] Los propósitos del MISMO formato que el actual (cambiar de formato no es corrección). */
function _altaCorrPurposeOptions(cur) {
    var all = (typeof TP_PURPOSES_VALID !== 'undefined' ? TP_PURPOSES_VALID.slice() : ['COP-Emisiones', 'EO-Emisiones', 'ND-Emisiones'])
        .concat(typeof TRAINING_PURPOSE !== 'undefined' ? [TRAINING_PURPOSE] : []);
    var g = altaPurposeGroup(cur);
    var list = all.filter(function(p) { return altaPurposeGroup(p) === g; });
    if (cur && list.indexOf(cur) === -1) list.unshift(cur);
    if (!cur) list.unshift('');
    return list.map(function(p) {
        var l = p ? ((typeof uiLabel === 'function') ? uiLabel('purpose', p) : p) : '(sin propósito)';
        return '<option value="' + escapeHtml(p) + '"' + (p === cur ? ' selected' : '') + '>' + escapeHtml(l) + '</option>';
    }).join('');
}

function _altaCorrClose() {
    var st = window._altaCorr;
    if (st && st.overlay) st.overlay.style.display = 'none';
    window._altaCorr = null;
}

function _altaCorrSave() {
    var st = window._altaCorr; if (!st) return;
    var change = _altaCorrChange();
    var motivo = String((document.getElementById('altaCorrMotivo') || {}).value || '').trim();
    var aplicar = function(sig) {
        var r = vehicleCorrectAlta(st.id, change, motivo, sig);
        if (!r.ok) { showToast(r.reason || 'No se pudo corregir.', 'error', 9000); return; }
        _altaCorrClose();
        var extra = [];
        if (r.tp.tested || r.tp.items) extra.push('plan actualizado');
        if (r.plan.resetRelease) extra.push('regresa a Listo para liberar');
        showToast('Alta corregida' + (extra.length ? ' — ' + extra.join(', ') : '') + '. Queda en su historial.', 'success', 6000);
    };
    var plan = st.plan;
    if (!plan || !plan.ok) { showToast((plan && plan.errors[0]) || 'Revisa los datos.', 'warning'); return; }
    if (motivo.length < 5) { showToast('Escribe el motivo de la corrección (al menos 5 caracteres).', 'warning'); return; }
    if (!plan.requiresSignature) { aplicar(null); return; }
    if (!_cascadeGate(plan.perm, 'corregir el alta de un vehículo')) return;
    sigCaptureOpen({
        title: 'Firma de la corrección de alta',
        role: plan.stage === 'archivado' ? 'Corrección de archivado' : 'Liberador',
        signerName: (typeof authGetCurrentUserName === 'function') ? authGetCurrentUserName('') : '',
        lockName: true,
        onSave: function(sig) { aplicar(sig); }
    });
}

/** Abre el modal. `prefill` = {vin?} (p. ej. desde el archivo VETS, ronda siguiente). */
function vehicleCorrectAltaOpen(vehicleId, prefill, _gated) {
    var v = db.vehicles.find(function(x) { return x.id == vehicleId; });
    if (!v) return;
    if (!_cascadeCan('test.register') && !_cascadeCan('test.retro_edit')) {
        _cascadeGate('test.register', 'corregir el alta de un vehículo');
        return;
    }
    // [3.18.0] Candado de un instante: si otro equipo cambió su etapa, se dice antes de abrir.
    if (!_gated) { _cascadeCloudGateThen(v, v.status, 'corregir el alta', function() { vehicleCorrectAltaOpen(vehicleId, prefill, true); }); return; }
    prefill = prefill || {};
    window._altaCorr = { id: v.id, code: v.configCode || '', selected: '__actual__', plan: null, overlay: null };
    var modelo = (v.config && v.config['Modelo']) || '';
    var body =
        '<p class="miss-intro">Corrige el VIN, la configuración o el propósito sin borrar el vehículo: se conservan su línea de tiempo, su captura y su crédito en el plan, que pasa a la configuración correcta. La corrección queda en su historial.</p>' +
        '<div class="form-group"><label for="altaCorrVin">VIN</label>' +
        '<input id="altaCorrVin" maxlength="17" autocomplete="off" spellcheck="false" value="' + escapeHtml(prefill.vin || v.vin || '') + '" ' +
        'oninput="this.value=this.value.toUpperCase();_altaCorrRefresh()" style="font-family:monospace;letter-spacing:1px;text-transform:uppercase;">' +
        '<div id="altaCorrVinHint" class="u-muted" style="font-size:var(--fs-xs);margin-top:var(--space-2xs);"></div></div>' +
        '<div class="form-group"><label for="altaCorrBuscar">Configuración</label>' +
        '<input id="altaCorrBuscar" type="search" autocomplete="off" placeholder="Ej.: SELTOS WGN 1.5" value="' + escapeHtml(modelo) + '" oninput="_altaCorrFill()">' +
        '<select id="altaCorrCfg" size="6" onchange="_altaCorrRefresh()" style="width:100%;margin-top:var(--space-xs);font-size:var(--fs-sm);"></select>' +
        '<div id="altaCorrCount" class="u-muted" style="font-size:var(--fs-xs);margin-top:var(--space-2xs);"></div></div>' +
        '<div class="form-group"><label for="altaCorrPurpose">Propósito</label>' +
        '<select id="altaCorrPurpose" onchange="_altaCorrRefresh()">' + _altaCorrPurposeOptions(v.purpose || '') + '</select></div>' +
        '<div class="form-group"><label for="altaCorrMotivo">Motivo</label>' +
        '<textarea id="altaCorrMotivo" rows="2" placeholder="Ej.: se capturó 5DR y el vehículo es WGN" oninput="_altaCorrRefresh()"></textarea></div>' +
        '<div id="altaCorrEfectos" aria-live="polite"></div>';
    showModal({ title: '✏️ Corregir alta — ' + escapeHtml(v.vin || ''), body: body, buttons: [
        { label: 'Cancelar', onclick: function() { _altaCorrClose(); } },
        { label: 'Guardar corrección', cls: 'btn-primary', onclick: function() { _altaCorrSave(); } }
    ] });
    var overlays = document.querySelectorAll('.custom-modal-overlay');
    window._altaCorr.overlay = overlays[overlays.length - 1] || null;
    _altaCorrFill();
    if (typeof cascadeInjectTooltips === 'function') { try { cascadeInjectTooltips(); } catch (e) {} }
}

// Historial y control de cambios de un vehículo (visible también para archivados).
function histShowTimelineModal(vehicleId) {
  var vehicle = db.vehicles.find(function(v) { return v.id == vehicleId; });
  if (!vehicle) return;
  var tl = (vehicle.timeline || []).slice().reverse();
  var html = '<div style="text-align:left;font-size:12px;max-height:380px;overflow:auto;">';
  if (!tl.length) {
    html += '<div style="color:var(--muted);padding: var(--space-md);text-align:center;">Sin eventos registrados.</div>';
  } else {
    tl.forEach(function(item) {
      var d = new Date(item.timestamp);
      var isRetro = item.action === 'Datos completados retroactivamente';
      html += '<div style="border-left:3px solid ' + (isRetro ? '#f59e0b' : '#0891b2') + ';padding: var(--space-sm) var(--space-md);margin-bottom: var(--space-sm);background:var(--surface-alt);border-radius:0 6px 6px 0;">';
      html += '<div style="display:flex;gap: var(--space-sm);flex-wrap:wrap;align-items:baseline;">' +
              '<b>' + escapeHtml(vehicleTimelineText(vehicle, item)) + '</b>' +
              '<span style="font-size: var(--fs-xs);color:var(--muted);">' + d.toLocaleString('es-MX') + ' · ' + escapeHtml(item.user || '') + '</span></div>';
      var data = item.data || {};
      if (data.added && data.added.length) {
        html += '<div style="font-size: var(--fs-xs);color:var(--text);margin-top: var(--space-2xs);">Añadidos: ' + data.added.map(escapeHtml).join(', ') + '</div>';
      }
      if (data.modified && data.modified.length && data.conflict) {
        // [3.18.0] Un cambio cruzado entre equipos: "No quedó" lleva su botón debajo (una tabla
        // de cinco columnas no cabe en un teléfono) y la razón va una sola vez.
        html += '<div style="font-size: var(--fs-xs);color:var(--muted);margin-top: var(--space-2xs);">Dos equipos cambiaron estos datos a la vez; quedó el cambio más reciente.</div>' +
                '<table style="width:100%;font-size: var(--fs-xs);border-collapse:collapse;margin-top: var(--space-xs);"><thead><tr>' +
                ['Campo', 'No quedó', 'Quedó'].map(function(h) { return '<th style="text-align:left;padding: var(--space-2xs) var(--space-sm);border-bottom:1px solid var(--border);color:var(--muted);">' + h + '</th>'; }).join('') + '</tr></thead><tbody>';
        data.modified.forEach(function(m, mi) {
          var puede = Object.prototype.hasOwnProperty.call(m, 'valor') && vehicleLostValueRestorable(m.key) && !_opIsReadOnlyStatus(vehicle.status);
          html += '<tr><td style="padding: var(--space-2xs) var(--space-sm);font-weight:600;">' + escapeHtml(m.campo || m.key || '') + '</td>' +
                  '<td style="padding: var(--space-2xs) var(--space-sm);color:var(--danger-text);">' + escapeHtml(String(m.antes)) +
                  (puede ? '<div style="margin-top: var(--space-2xs);"><button type="button" class="btn btn-secondary btn-sm" onclick="vehicleUseLostValue(' +
                      escapeHtml(JSON.stringify(vehicle.id)) + ',' + escapeHtml(JSON.stringify(item.timestamp)) + ',' + mi + ')">↩️ Usar este valor</button></div>' : '') +
                  '</td><td style="padding: var(--space-2xs) var(--space-sm);color:var(--ok-text);">' + escapeHtml(String(m.despues)) + '</td></tr>';
        });
        html += '</tbody></table>';
      } else if (data.modified && data.modified.length) {
        html += '<table style="width:100%;font-size: var(--fs-xs);border-collapse:collapse;margin-top: var(--space-xs);"><thead><tr>' +
                ['Campo', 'Antes', 'Después', 'Razón'].map(function(h) { return '<th style="text-align:left;padding: var(--space-2xs) var(--space-sm);border-bottom:1px solid var(--border);color:var(--muted);">' + h + '</th>'; }).join('') + '</tr></thead><tbody>';
        data.modified.forEach(function(m) {
          html += '<tr><td style="padding: var(--space-2xs) var(--space-sm);font-weight:600;">' + escapeHtml(m.campo || m.path || '') + '</td>' +
                  '<td style="padding: var(--space-2xs) var(--space-sm);color:var(--danger-text);">' + escapeHtml(String(m.antes)) + '</td>' +
                  '<td style="padding: var(--space-2xs) var(--space-sm);color:var(--ok-text);">' + escapeHtml(String(m.despues)) + '</td>' +
                  '<td style="padding: var(--space-2xs) var(--space-sm);color:var(--muted);">' + escapeHtml(m.razon || '') + '</td></tr>';
        });
        html += '</tbody></table>';
      }
      if (data.signature && data.signature.signerName) {
        html += '<div style="font-size: var(--fs-xs);color:#92400e;margin-top: var(--space-2xs);">✍️ Firmado por ' + escapeHtml(data.signature.signerName) + '</div>';
      }
      html += '</div>';
    });
  }
  html += '</div>';
  showModal({
    title: '🕘 Historial · ' + (vehicle.vin || ''),
    message: html,
    confirmText: 'Cerrar',
    showCancel: false,
    type: 'info'
  });
}

/**
 * Deja un texto dentro de WinAnsi, el único juego de caracteres que trae la
 * Helvetica estándar de jsPDF. PURA (testeable en Node). Un carácter fuera de
 * WinAnsi no solo sale como basura ("≤" → `"d`): hace que jsPDF espacie letra
 * por letra la cadena entera. Lo que no tiene equivalente sale como "?", visible
 * a propósito — perderlo en silencio escondería un dato.
 */
var _PDF_SUB = { '₀':'0','₁':'1','₂':'2','₃':'3','₄':'4','₅':'5','₆':'6','₇':'7','₈':'8','₉':'9','ₓ':'x',
    '⁰':'0','⁴':'4','⁵':'5','⁶':'6','⁷':'7','⁸':'8','⁹':'9',
    '≤':'<=','≥':'>=','≈':'~','≠':'!=','→':'->','←':'<-','✓':'OK','✔':'OK','✗':'X','✘':'X','−':'-',' ':' ' };
var _PDF_WINANSI_EXTRA = '€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ';
function _pdfSafe(s) {
    if (s == null) return '';
    var out = '';
    for (var ch of String(s)) {
        if (_PDF_SUB[ch] !== undefined) { out += _PDF_SUB[ch]; continue; }
        var c = ch.codePointAt(0);
        if (c === 10 || c === 13 || (c >= 32 && c <= 126) || (c >= 160 && c <= 255) || _PDF_WINANSI_EXTRA.indexOf(ch) >= 0) out += ch;
        else if (c >= 0xFE00 && c <= 0xFE0F) continue; // selectores de variación de emoji
        else out += '?';
    }
    return out;
}

/**
 * [v23.4] Lo que se IMPRIME de un código guardado (microcopy): el PDF decía
 * "PemexPremium", "UDDS" o "(0.125)". Mismo texto que los botones de Operación.
 * Un valor que no está aquí (p. ej. uno capturado con "Otro…") sale tal cual.
 */
var CASCADE_VALUE_LABELS = {
  fuel: { PemexPremium: 'Premium Mexicana', Regular: 'Regular', RON95: 'RON95', Magna: 'Magna Mexicana',
          Euro6: 'Euro 6', CARBReg: 'CARB LEV III Regular', CARBPre: 'CARB LEV III High Octane',
          CARBRVP: 'CARB LEV III High RVP', indolene: 'EPA Tier II', EPACert: 'EPA Tier III' },
  cycle: { WLTP: 'WLTP', UDDS: 'FTP Fase 1 y 2', NEDC: 'NEDC' },
  fraction: { '0': 'Vacío', '0.125': '1/8', '0.25': '1/4', '0.5': '1/2', '0.75': '3/4', '1': 'Lleno' }
};
function cascadeValueLabel(kind, v) {
  if (v === null || v === undefined || v === '') return '';
  var m = CASCADE_VALUE_LABELS[kind] || {};
  return m[String(v)] || String(v);
}

/** [3.2.2] Día local de una fecha ISO como dd/mm/aaaa (PURA). '' si no es fecha. */
function _pdfDayDMY(iso) {
  var d = new Date(iso);
  if (!iso || isNaN(d.getTime())) return '';
  function p(n) { return (n < 10 ? '0' : '') + n; }
  return p(d.getDate()) + '/' + p(d.getMonth() + 1) + '/' + d.getFullYear();
}

/**
 * [3.3.0] LA definición de "este vehículo puede emitir su Hoja COP15-F05". La usan el
 * botón PDF (generateCOP15PDF) y la impresión en lote del Historial. Devuelve
 * {ok:true} o {ok:false, why, text, missing:[{section,label,refId?}]}.
 *  - Un histórico no tiene F05 (2.30.0) y un propósito que no es de emisiones tampoco.
 *  - Faltantes del formulario: validatePdfCompleteness.
 *  - Checklist de liberación en blanco (3.2.1): la fila F05 ya la cubre lo anterior.
 */
function f05Readiness(vehicle) {
  if (!vehicle) return { ok: false, why: 'sin-vehiculo', text: 'ya no existe', missing: [] };
  if (typeof vehicleIsHistoric === 'function' && vehicleIsHistoric(vehicle))
    return { ok: false, why: 'historico', text: 'prueba histórica (su evidencia es el reporte de VETS)', missing: [] };
  if (!isEmissionsPurpose(vehicle.purpose))
    return { ok: false, why: 'proposito', text: 'propósito ' + (vehicle.purpose || 'sin dato') + ' (el F05 es solo de emisiones)', missing: [] };
  // [3.38.2] La hoja trae los valores del liberador: antes de aprobar anula el doble ciego.
  if (vehicleBlindPending(vehicle)) return { ok: false, why: 'doble-ciego', text: 'está por aprobar: la hoja se imprime al aprobarla', missing: [] };
  var comp = validatePdfCompleteness(vehicle);
  if (!comp.ok) return { ok: false, why: 'campos', text: 'faltan ' + comp.missing.length + ' campo' + (comp.missing.length === 1 ? '' : 's'), missing: comp.missing };
  var cl = releaseChecklistRows(vehicle).missing.filter(function(r) { return r.key !== 'f05'; });
  if (cl.length) {
    var sec = vehicle.status === 'archived' ? 'Checklist de liberación (Historial → 📝 Completar)' : 'Checklist de liberación';
    return { ok: false, why: 'checklist', text: 'checklist incompleto (' + cl.length + ')',
             missing: cl.map(function(r) { return { section: sec, label: r.label }; }) };
  }
  return { ok: true, why: '', text: '', missing: [] };
}

function generateCOP15PDF(vehicleId, opts) {
  const vehicle = db.vehicles.find(v => v.id == vehicleId);
  if (!vehicle) { if (!(opts && opts.silent)) showToast('No hay vehículo seleccionado.', 'error'); return null; }
  // [2.30.0] Una prueba histórica no pasó por CASCADE: no hay Hoja COP15-F05 que emitir
  // (recepción, preacondicionamiento y firmas no existen). Su evidencia es el reporte de VETS.
  if (vehicleIsHistoric(vehicle)) {
    if (!(opts && opts.silent)) showToast('Es una prueba histórica importada de VETS: no tiene Hoja COP15-F05. Su evidencia es el reporte de VETS.', 'info');
    return null;
  }
  if (!(opts && opts.silent)) showOverlayLoading('Generando PDF...');

  // Gate: no generar un PDF con campos obligatorios vacíos (salvo regeneración interna tras archivar).
  if (isEmissionsPurpose(vehicle.purpose) && !(opts && (opts.returnDoc || opts.returnBase64)) && !(opts && opts.silent && vehicle.status === 'archived')) {
    var _ready = f05Readiness(vehicle);
    if (!_ready.ok) {
      if (!(opts && opts.silent)) {
        hideOverlayLoading();
        if (_ready.why === 'doble-ciego') showToast('La Hoja COP15-F05 se imprime cuando la prueba queda aprobada: trae los valores del liberador.', 'info', 6000);
        else _showPdfMissingPopup(_ready.missing);
      }
      return null;
    }
  }

  if (!isEmissionsPurpose(vehicle.purpose)) {
    if (opts && (opts.returnDoc || opts.returnBase64)) {
      // Called programmatically (e.g. Power Automate) — generate PDF regardless of purpose
    } else {
      if (!(opts && opts.silent)) showToast('PDF COP15-F05 solo aplica para Emisiones. Este vehículo: ' + vehicle.purpose, 'warning');
      return null;
    }
  }

  // ---------- Extraer datos ----------
  const td  = vehicle.testData || {};
  const pre = td.preconditioning || {};
  const tv  = td.testVerification || {};
  const dtc = pre.dtc || {};
  const notes = td.notes || '';  // comentarios de recepción
  const tvNotes = tv.notes || ''; // comentarios de verificación

  // Sin esta guarda, `const { jsPDF } = window.jspdf` lanzaba al destructurar
  // undefined DESPUÉS de showOverlayLoading('Generando PDF...'), así que el aviso
  // se quedaba pegado y no aparecía ningún archivo ni ningún error legible
  // (issue #107). Pasa cuando la librería no cargó — red que bloquea CDNs.
  if (!window.jspdf || !window.jspdf.jsPDF) {
    if (!(opts && opts.silent)) {
      hideOverlayLoading();
      showToast('No se pudo cargar el generador de PDF. Recarga la página; si sigue, avisa que la red bloquea la librería.', 'error');
    }
    console.error('generateCOP15PDF: window.jspdf no disponible');
    return null;
  }
  const { jsPDF } = window.jspdf;
  // [3.3.0] opts.intoDoc: la hoja se agrega a un documento ya abierto (impresión en lote).
  // Sin él, todo es idéntico a antes (la huella del F05 lo vigila).
  const doc = (opts && opts.intoDoc) || new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'letter' });
  if (opts && opts.intoDoc && opts.intoDocHasPages) doc.addPage('letter', 'landscape');
  const _p0 = doc.getNumberOfPages();   // primera página de ESTA hoja

  // ---------- Constantes de página ----------
  const W  = doc.internal.pageSize.getWidth();   // ~279.4
  const H  = doc.internal.pageSize.getHeight();  // ~215.9
  const ML = 8;                                   // margen izq
  const CW = W - ML - 8;                         // ancho útil

  // ---------- Colores (modifica aquí) ----------
  const RED     = [187, 22, 43];
  const DARK    = [5, 20, 31];
  const GRAY_BG = [232, 232, 232];
  const WHITE   = [255, 255, 255];
  const BLACK   = [0, 0, 0];
  const LT_BLUE = [205, 225, 248];
  const LT_GREEN= [205, 242, 205];
  const BORDER  = [165, 165, 165];

  let y = 8; // cursor vertical — todo empieza aquí

  // ---------- Helpers ----------
  function setF(s, sz) { doc.setFontSize(sz); doc.setFont('helvetica', s); }

  // Helvetica de jsPDF solo trae WinAnsi: un "≤" o un "₂" no se dibujan y, peor,
  // hacen que jsPDF espacie letra por letra TODA la cadena ("P A S A", "C O ,").
  // Todo texto de este documento pasa por _pdfSafe, incluido el que escriben
  // las llamadas directas a doc.text.
  const _rawText = doc._f05RawText || (doc._f05RawText = doc.text.bind(doc));   // un solo envoltorio por documento
  doc.text = function(t) {
    const args = Array.prototype.slice.call(arguments);
    args[0] = Array.isArray(t) ? t.map(_pdfSafe) : _pdfSafe(t);
    return _rawText.apply(null, args);
  };

  // cell() — el bloque fundamental del PDF
  // x,y = posición; w,h = tamaño; text = contenido
  // opts: fill, stroke, font, sz, align, color, valign, pad
  function cell(x, yy, w, h, text, opts = {}) {
    const { fill=null, stroke=BORDER, font='normal', sz=7, align='left',
            color=BLACK, valign='middle', pad=1.5 } = opts;
    if (fill) { doc.setFillColor(...fill); doc.rect(x, yy, w, h, 'F'); }
    if (stroke) { doc.setDrawColor(...stroke); doc.setLineWidth(0.25); doc.rect(x, yy, w, h, 'S'); }
    if (text == null || String(text).trim() === '') return;
    doc.setTextColor(...color); setF(font, sz);
    let tx = align==='center' ? x+w/2 : align==='right' ? x+w-pad : x+pad;
    const lines = doc.splitTextToSize(_pdfSafe(text), w - pad*2);
    const lH = sz * 0.38;
    const totH = lines.length * lH;
    let ty = valign==='middle' ? yy+(h-totH)/2+lH*0.8 : valign==='top' ? yy+pad+sz*0.35 : yy+h-pad;
    lines.forEach((l,i) => doc.text(l, tx, ty + i*lH, {align}));
  }

  // hline — línea horizontal roja de separación
  function hline(thickness) {
    doc.setDrawColor(...DARK); doc.setLineWidth(thickness||1);
    doc.line(ML, y, ML+CW, y); y += 1.5;
  }

  // =====================================================
  //  HEADER (barra negra superior con logo KIA)
  // =====================================================
  doc.setFillColor(...BLACK); doc.rect(ML, y, CW, 16, 'F');
  // Logo KIA como imagen (en lugar de texto)
  try { doc.addImage(KIA_LOGO_B64, 'PNG', ML+2, y+1.5, 28, 13); } catch(e) {
    // Fallback: si falla la imagen, usar texto
    doc.setTextColor(...WHITE); setF('bold', 16); doc.text('KIA', ML+5, y+8);
    doc.setTextColor(...WHITE); setF('normal', 5.5); doc.text('Movement that inspires', ML+5, y+12.5);
  }
  doc.setTextColor(...WHITE);
  setF('bold', 12); doc.text('Hoja de Inspección de Vehículo', ML+CW/2, y+9, {align:'center'});

  // Info box (derecha)
  const ix = ML+CW-58;
  doc.setFillColor(...WHITE); doc.rect(ix, y+1, 56, 14, 'F');
  doc.setTextColor(...BLACK); setF('normal', 5.5);
  const hoy = new Date().toLocaleDateString('es-MX');
  doc.text('Document#: COP15-F05', ix+2, y+4.5);
  // [3.9.1] Revisión y fecha de emisión del formato vigente el día de la hoja (f05RevisionFor).
  const _f05Rev = f05RevisionFor(f05RefDay(vehicle));
  doc.text('Revisión: ' + _f05Rev.rev, ix+2, y+7.5);
  doc.text('Emission date: ' + _f05Rev.emission, ix+2, y+10.5);
  const _pageLineY = y + 13.5; // se escribe al final, cuando ya se sabe cuántas páginas hay
  y += 18;

  // =====================================================
  //  VIN
  // =====================================================
const vinText = `${vehicle.vin || ''} ${vehicle.configCode || ''}`.trim();
  cell(ML, y, 22, 7, 'VIN + Código', {fill:GRAY_BG, font:'bold', sz:8, align:'center'});
 cell(ML+22, y, CW-22, 7, vinText, { sz: 12, font:'bold', align:'center' });
  y += 7;

  // =====================================================
  //  PERSONAS A CARGO
  // =====================================================
  const pW = (CW - 22) / 3;
  const recDT = td.datetime ? new Date(td.datetime).toLocaleString('es-MX',{dateStyle:'short',timeStyle:'short'}) : '';
const preDT = pre.datetime ? new Date(pre.datetime).toLocaleString('es-MX',{dateStyle:'short',timeStyle:'short'}) : '';
  const tstDT = td.testDatetime ? new Date(td.testDatetime).toLocaleString('es-MX',{dateStyle:'short',timeStyle:'short'}) : '';
  cell(ML, y, 22, 8, 'Fecha y Hora', {fill:GRAY_BG, font:'bold', sz:6.5, align:'center'});
  cell(ML+22, y, pW, 8, 'Recepción:'+'\n'+(recDT||''), {fill:LT_BLUE, font:'bold', sz:6.5, align:'center'});
  cell(ML+22+pW, y, pW, 8, 'Preacondicionamiento:'+'\n'+(preDT||''), {fill:LT_BLUE, font:'bold', sz:6.5, align:'center'});
  cell(ML+22+pW*2, y, pW, 8, 'Prueba:'+'\n'+(tstDT||''), {fill:LT_BLUE, font:'bold', sz:6.5, align:'center'});
  y += 8;

  cell(ML, y, 22, 7, 'Persona a cargo', {fill:GRAY_BG, font:'bold', sz:6.5, align:'center'});
  cell(ML+22, y, pW, 7, (td.operator||''), {sz:5.5, valign:'middle', align:'center'});
  cell(ML+22+pW, y, pW, 7, (pre.responsible||''), {sz:5.5, valign:'middle', align:'center'});
  cell(ML+22+pW*2, y, pW, 7, (td.testResponsible||''), {sz:5.5, valign:'middle', align:'center'});
  y += 7 + 1;

  hline(1.2);

// =====================================================
//  RECEPCIÓN (izq) + PREACONDICIONAMIENTO (der) 50/50
// =====================================================
{
  const halfW = CW / 2;

  // Encabezados
  cell(ML,         y, halfW, 7, 'Recepción',            { fill: LT_BLUE, font:'bold', sz:10, align:'center' });
  cell(ML + halfW, y, halfW, 7, 'Preacondicionamiento', { fill: LT_BLUE, font:'bold', sz:10, align:'center' });
  y += 7;

  const blockY = y;

  // =========================
  // GRID COMÚN (misma altura para izq y der)
  // =========================
  // 3.7 (antes 4): el presupuesto vertical de la hoja carta no alcanzaba para
  // gases + firmas, que quedaban FUERA de la página.
  const ROW_H = 3.7;   // alto de fila
  const ROWS  = 12;    // 0..11
  const gridH = ROW_H * ROWS;      // 44.4mm
  const bottomY = blockY + gridH;

  const rowY  = (r) => blockY + r * ROW_H;
  const spanH = (n) => n * ROW_H;

  // =========================
  // IZQUIERDA: INSPECCIÓN FÍSICA (en GRID)
  // =========================
  {
    const lx = ML;
    const w  = halfW;

    const pvW = 22, puW = 12;
    const plW = w - pvW - puW;

    const safeNotes = (notes || '').toString();
    const recepText = safeNotes.trim()
      ? ('Observaciones: ' + safeNotes)
      : 'El vehículo no presentó ningún detalle físico en la inspección inicial.';

    // r0-r1 (2 filas): Inspección Física + comentario (respuesta)
    cell(lx,      rowY(0), plW,     spanH(2), 'Inspección Física',
         { fill: GRAY_BG, font:'bold', sz:6.8, align:'center' });
    cell(lx+plW,  rowY(0), pvW+puW, spanH(2), recepText,
         { fill:[248,248,248], font:'italic', sz:6, align:'center', valign:'middle' });

    // r2-r3: Odómetro
    cell(lx,           rowY(2), plW, spanH(2), 'Odómetro', { font:'bold', sz:7 });
    cell(lx+plW,       rowY(2), pvW, spanH(2), td.odometer || '', { align:'center', sz:8, font:'bold' });
    cell(lx+plW+pvW,   rowY(2), puW, spanH(2), 'km/mi', { align:'center', sz:5.5, fill: GRAY_BG });

    // r4-r5: Combustible
    const fuelDesc = cascadeValueLabel('fuel', pre.fuelTypeIn) +
      ((pre.fuelLevelFractionIn !== null && pre.fuelLevelFractionIn !== undefined && pre.fuelLevelFractionIn !== '') ? ` (${cascadeValueLabel('fraction', pre.fuelLevelFractionIn)})` : '');
    cell(lx,         rowY(4), plW,     spanH(2), 'Nivel y tipo de combustible', { font:'bold', sz:6.2 });
    cell(lx+plW,     rowY(4), pvW+puW, spanH(2), fuelDesc, { align:'center', sz:6 });

    // r6-r7: Capacidad tanque
    cell(lx,         rowY(6), plW, spanH(2), 'Capacidad del tanque de combustible', { font:'bold', sz:6.0 });
    cell(lx+plW,     rowY(6), pvW, spanH(2), pre.tankCapacityL || '', { align:'center', sz:8, font:'bold' });
    cell(lx+plW+pvW, rowY(6), puW, spanH(2), 'L', { align:'center', sz:6, fill: GRAY_BG });

    // r8-r9: Presión llantas
    cell(lx,         rowY(8), plW, spanH(2), 'Presión de llantas', { font:'bold', sz:7 });
    cell(lx+plW,     rowY(8), pvW, spanH(2), pre.tirePressureInPsi || '', { align:'center', sz:8, font:'bold' });
    cell(lx+plW+pvW, rowY(8), puW, spanH(2), 'psi', { align:'center', sz:6, fill: GRAY_BG });

    // r10-r11: SOC
    cell(lx,         rowY(10), plW, spanH(2), 'Estado de la batería (SOC)', { font:'bold', sz:6.2 });
    cell(lx+plW,     rowY(10), pvW, spanH(2), pre.batterySocPct || '', { align:'center', sz:8, font:'bold' });
    cell(lx+plW+pvW, rowY(10), puW, spanH(2), '%', { align:'center', sz:6, fill: GRAY_BG });
  }

  // =========================
  // DERECHA: PREACONDICIONAMIENTO (GRID estable, sin rebasar)
  // =========================
  {
    const rx = ML + halfW;
    const condW = halfW * 0.37;
    const dtcW  = halfW * 0.31;
    const dynoW = halfW - condW - dtcW;

    // ---- 1) Condiciones (suma 12 filas exactas) ----
    {
      const x = rx;
      const w = condW;
      const cLW = w * 0.55, cVW = w * 0.25, cUW = w * 0.20;

      cell(x, rowY(0), w, spanH(1), 'Condiciones Iniciales',
           { fill: GRAY_BG, font:'bold', sz:6.2, align:'center' });

      cell(x,          rowY(1), cLW, spanH(2), 'Presión de llantas', { font:'bold', sz:6.2 });
      cell(x + cLW,    rowY(1), cVW, spanH(2), pre.tirePressurePsi || '', { align:'center', sz:7, font:'bold' });
      cell(x + cLW+cVW,rowY(1), cUW, spanH(2), 'psi', { align:'center', sz:5.3, fill: GRAY_BG });

      cell(x,     rowY(3), cLW,     spanH(2), 'Nivel y tipo de combustible', { font:'bold', sz:5.8 });
      cell(x+cLW, rowY(3), cVW+cUW, spanH(2), cascadeValueLabel('fuel', pre.fuelTypePre), { align:'center', sz:6.0, font:'bold' });

      cell(x,     rowY(5), cLW,     spanH(2), 'Ciclo de Preacondicionamiento', { font:'bold', sz:5.3 });
      cell(x+cLW, rowY(5), cVW+cUW, spanH(2), cascadeValueLabel('cycle', pre.cycle), { align:'center', sz:7, font:'bold' });

      cell(x, rowY(7), w, spanH(1), 'Validación Precon para Prueba',
           { fill: GRAY_BG, font:'bold', sz:5.3, align:'center' });

      cell(x,     rowY(8), cLW, spanH(2), 'Tiempo de reposo', { font:'bold', sz:6.0 });
      cell(x+cLW, rowY(8), cVW, spanH(2), pre.soakTimeH ? pre.soakTimeH+' h' : '',
           { align:'center', sz:6.3, font:'bold' });

      const okTxt = pre.ok === 'yes' ? 'Sí cumple' : pre.ok === 'no' ? 'No cumple' : '';
      const okClr = pre.ok === 'yes' ? [0,120,0] : pre.ok === 'no' ? [200,0,0] : BLACK;
      cell(x+cLW+cVW, rowY(8), cUW, spanH(2), okTxt,
           { align:'center', sz:4.6, font:'bold', color: okClr });

      cell(x,     rowY(10), cLW,     spanH(2), 'Odómetro para Prueba', { font:'bold', sz:6.0 });
      cell(x+cLW, rowY(10), cVW+cUW, spanH(2), pre.odoPretestKm ? pre.odoPretestKm+' km' : '',
           { align:'center', sz:7, font:'bold' });
    }

    // ---- 2) DTC (12 filas exactas) ----
    {
      const x = rx + condW;
      const w = dtcW;
      const dLW = w * 0.40, dBW = w * 0.30, dAW = w * 0.30;
      const yesNo = (v) => (v === 'yes' ? 'Sí' : v === 'no' ? 'No' : '');

      cell(x, rowY(0), w, spanH(4),
           'Validación con DTC\nScanner del vehículo\npara la prueba',
           { fill: LT_BLUE, font:'bold', sz:5.2, align:'center' });

      cell(x,         rowY(4), dLW, spanH(2), '', { fill: GRAY_BG });
      cell(x+dLW,     rowY(4), dBW, spanH(2), 'Antes', { fill: GRAY_BG, font:'bold', sz:4.5, align:'center' });
      cell(x+dLW+dBW, rowY(4), dAW, spanH(2), 'Después', { fill: GRAY_BG, font:'bold', sz:4.5, align:'center' });

      cell(x,         rowY(6), dLW, spanH(2), 'DTC Pendiente', { font:'bold', sz:5.3, align:'center' });
      cell(x+dLW,     rowY(6), dBW, spanH(2), yesNo(dtc.pendingBefore), { align:'center', sz:6.2 });
      cell(x+dLW+dBW, rowY(6), dAW, spanH(2), 'No', { align:'center', sz:6.2 });

      cell(x,         rowY(8), dLW, spanH(2), 'DTC Confirmado', { font:'bold', sz:5.3, align:'center' });
      cell(x+dLW,     rowY(8), dBW, spanH(2), yesNo(dtc.confirmedBefore), { align:'center', sz:6.2 });
      cell(x+dLW+dBW, rowY(8), dAW, spanH(2), 'No', { align:'center', sz:6.2 });

      cell(x,         rowY(10), dLW, spanH(2), 'DTC Permanente', { font:'bold', sz:5.3, align:'center' });
      cell(x+dLW,     rowY(10), dBW, spanH(2), yesNo(dtc.permanentBefore), { align:'center', sz:6.2 });
      cell(x+dLW+dBW, rowY(10), dAW, spanH(2), 'No', { align:'center', sz:6.2 });

    }

    // ---- 3) Inercia/Dyno (12 filas exactas) ----
    {
      const x = rx + condW + dtcW;
      const w = dynoW;
      const nLW = w * 0.45, nVW = w * 0.55;

      cell(x, rowY(0), w, spanH(3), 'Parámetros de inercia SI / EN',
           { fill: LT_BLUE, font:'bold', sz:5.6, align:'center' });

      cell(x,     rowY(3), nLW, spanH(3), 'ETW', { font:'bold', sz:7, align:'center'});
      cell(x+nLW, rowY(3), nVW, spanH(3), td.etw ? td.etw+' kg' : '', { align:'center', sz:8, font:'bold' });

      cell(x,     rowY(6), nLW, spanH(2), 'Target A\nDyno Set', { font:'bold', sz:5.1, align:'center'});
      cell(x+nLW, rowY(6), nVW, spanH(2),`${td.targetA || ''}\n${td.dynoA || ''}`,{ align:'center', sz:6.8, font:'bold' });


      cell(x,     rowY(8), nLW, spanH(2), 'Target B\nDyno Set', { font:'bold', sz:5.1, align:'center'});
      cell(x+nLW, rowY(8),  nVW, spanH(2), `${td.targetB||''}\n${td.dynoB||''}`, { align:'center', sz:6.8, font:'bold' });

      cell(x,     rowY(10), nLW, spanH(2), 'Target C\nDyno Set', { font:'bold', sz:5.1, align:'center'});
      cell(x+nLW, rowY(10), nVW, spanH(2), `${td.targetC||''}\n${td.dynoC||''}`, { align:'center', sz:6.8, font:'bold' });
    }
  }

  // Línea roja pegada al borde inferior del bloque
  y = bottomY;
  doc.setDrawColor(...BLACK);
  doc.setLineWidth(1.2);
  doc.line(ML, y, ML + CW, y);
  y += 0.6;
}


  // =====================================================
  //  DETALLES DE PRUEBA EN REPORTE DE VETS ADJUNTO
  // =====================================================
  // Un solo encabezado (antes el título suelto + una banda "Verificación en Prueba"
  // decían lo mismo dos veces).
  cell(ML, y + 0.5, CW, 6, 'Detalles de Prueba en Reporte de VETS Adjunto', {fill:LT_BLUE, font:'bold', sz:9, align:'center'});
  y += 6.5;

  // 3 sets of 3 columns = 9 columns, 4+ rows
  const _fanConf = tv.fanMode==='speed'
        ? ((tv.fanSpeedKmh||tv.fanSpeedKmh===0)?tv.fanSpeedKmh+' km/h':'N/A')
        : tv.fanMode==='speed_follow' ? 'Speed Follow' : 'N/A';
  const _fanCond = tv.fanMode==='speed' ? 'Velocidad (km/h)'
        : tv.fanMode==='speed_follow' ? 'Speed Follow' : (tv.fanMode || 'N/A');
  const _fanFlow = tv.fanMode==='speed_follow' ? 'Speed Follow'
        : ((tv.fanFlowM3Min||tv.fanFlowM3Min===0)?tv.fanFlowM3Min+' m³/min':'N/A');
  const vItems = [
    ['Túnel', 'RMT1 ó RMT2', tv.tunnel || 'N/A'],
    ['Dinamómetro', 'Encendido', tv.dyno==='on'?'Encendido':tv.dyno||'N/A'],
    ['Ventilador', _fanCond, _fanConf],
    ['Flujo ventilador', 'Cert.MX 150 m³/min', _fanFlow],
    ['Parámetros Inercia', 'Confirmar', tv.inertiaOk==='ok'?'OK':tv.inertiaOk||'N/A'],
    ['Cadenas 1 y 2', 'Tensadas', tv.chains==='tight'?'OK':tv.chains||'N/A'],
    ['Eslinga 1 y 2', 'Tensadas', tv.slings==='secured'?'OK':tv.slings||'N/A'],
    ['Capó', 'Abierto/Cerrado', tv.hood==='open'?'Abierto':tv.hood==='closed'?'Cerrado':tv.hood||'N/A'],
    ['Rodillos Traseros', 'Asegurados', tv.rearRollers==='secured'?'OK':tv.rearRollers||'N/A'],
    ['Pantalla', 'Asegurada', tv.screen==='secured'?'OK':tv.screen||'N/A'],
    ['FTP75-HWY espera', 'Capó cerrado (MX)', (tv.mexWaitCheck==='ok'||tv.mexWaitCheck==='fan_off')?'OK':tv.mexWaitCheck||'N/A'],
    ['Estado de batería (SOC)', 'Al iniciar prueba', (tv.batterySocPct != null && tv.batterySocPct !== '') ? tv.batterySocPct + ' %'
        : (releaseIsBeforeChecklist(vehicle) ? 'No registrado' : '')],
  ];

  // Layout: 3 sets x 3 cols (Param, Cond, Conf) in 4 rows
  const vCols = 3; // sets across
  const vSetW = CW / vCols;
  const vpW2 = vSetW * 0.38, vcW2 = vSetW * 0.35, vfW2 = vSetW * 0.27;
  const vRowH = 4.5;
  const vItemsPerCol = Math.ceil(vItems.length / vCols);

  // Headers for each set
  for (let s = 0; s < vCols; s++) {
    const sx = ML + s * vSetW;
    cell(sx, y, vpW2, 3.5, 'Parámetro', {fill:GRAY_BG, font:'bold', sz:4.5, align:'center'});
    cell(sx+vpW2, y, vcW2, 3.5, 'Condición', {fill:GRAY_BG, font:'bold', sz:4.5, align:'center'});
    cell(sx+vpW2+vcW2, y, vfW2, 3.5, 'Conf.', {fill:GRAY_BG, font:'bold', sz:4.5, align:'center'});
  }
  y += 3.5;

  for (let r = 0; r < vItemsPerCol; r++) {
    for (let s = 0; s < vCols; s++) {
      const idx = s * vItemsPerCol + r;
      const item = vItems[idx];
      const sx = ML + s * vSetW;
      if (item) {
        cell(sx, y, vpW2, vRowH, item[0], {font:'bold', sz:4.5, align:'center'});
        cell(sx+vpW2, y, vcW2, vRowH, item[1], {sz:4, align:'center'});
        cell(sx+vpW2+vcW2, y, vfW2, vRowH, item[2], {sz:5, align:'center', font:'bold'});
      } else {
        cell(sx, y, vpW2, vRowH, '', {}); cell(sx+vpW2, y, vcW2, vRowH, '', {}); cell(sx+vpW2+vcW2, y, vfW2, vRowH, '', {});
      }
    }
    y += vRowH;
  }

  y += 1;
  doc.setDrawColor(...BLACK); doc.setLineWidth(1); doc.line(ML, y, ML+CW, y); y += 1.5;

  // ---- LIBERACIÓN ----
  // Tres columnas a la MISMA altura: Inspección final + objetos | Evidencia |
  // Resultados de emisiones; debajo Comentarios + las dos firmas. Antes los gases
  // iban a lo ancho debajo de todo y, sumando las firmas, el contenido terminaba
  // ~40 mm por debajo del borde de la hoja: el pie se encimaba sobre CO₂/THC y
  // NOx, PM y las firmas no se imprimían.
  const fY = H - 10; // línea del pie de página
  cell(ML, y, CW, 5, 'Liberación', {fill:LT_GREEN, font:'bold', sz:8, align:'center'});
  y += 5;

  const c1W = CW * 0.30, c2W = CW * 0.30, c3W = CW - c1W - c2W;
  const c1X = ML, c2X = ML + c1W, c3X = ML + c1W + c2W;

  // -- Datos de gases (se miden antes de dibujar para fijar la altura del bloque)
  const gasResults = (vehicle.testData && vehicle.testData.gasResults) || {};
  const liberadorGas = gasResults.liberador;
  const hasGas = !!(liberadorGas && liberadorGas.values);
  // [v17.10] La regulación del PDF es la MISMA contra la que se validó en pantalla
  // (_libGetVehicleRegulation respeta la elegida a mano por el liberador); antes se
  // releía el dato del alta y el documento podía citar una norma distinta.
  // [3.2.0] La norma con la que se JUZGÓ (la del perfil congelado si existe).
  const regName = (typeof _libJudgedRegulation === 'function')
      ? (_libJudgedRegulation(vehicle) || '')
      : ((vehicle.config && vehicle.config['EMISSION REGULATION']) || vehicle.regulation || '');
  // [2.2.0] Límites con los que se liberó (perfil congelado), no los de hoy.
  const regProfile = hasGas ? _libGasProfileForVehicle(vehicle) : null;
  const gasEntries = !hasGas ? [] : regProfile ? regProfile.gases
      : Object.keys(liberadorGas.values).map(function(k){ return {field:k,label:k,unit:'',limit:null}; });
  const _co2Entry = gasEntries.find(function(g) { return g.field === 'CO2'; });
  const _feEst = hasGas && _co2Entry && typeof _libFuelEconomyFromCO2 === 'function'
      ? _libFuelEconomyFromCO2(liberadorGas.values.CO2, _co2Entry.unit) : null;
  const gRowH = 3.8, gTitleH = 4, gHeadH = 3.5, gFeH = _feEst ? 3.2 : 0;
  const gasBlockH = gTitleH + gHeadH + Math.max(gasEntries.length, 1) * gRowH + gFeH;

  // -- Observaciones de la inspección final (pueden ser largas)
  const inspNotes = tvNotes.trim()
    ? 'Observaciones: ' + tvNotes
    : 'El vehículo no presentó ningún detalle físico en la inspección final.';
  setF('italic', 4.5);
  const _inspLines = doc.splitTextToSize(_pdfSafe(inspNotes), c1W - 3).length;
  const inspH = Math.max(5, _inspLines * 4.5 * 0.38 + 1.6);

  // Checklist capturado en Liberación (releaseChecklistRows es LA definición).
  // Una fila sin respuesta sale en blanco, nunca con un "OK" inventado.
  const _cl = releaseChecklistRows(vehicle);
  const OBJ = _cl.objects, DOCS = _cl.docs;
  const _clCell = (group, r) => r.value
      ? { txt: (r.value === 'ok' && r.okText) || RELEASE_CHECKLIST_TEXT[group][r.value], clr: r.value === 'ok' ? [4,120,87] : [100,116,139] }
      : r.key === 'f05' ? { txt: 'Pendiente', clr: [180,83,9] } : { txt: '', clr: BLACK };
  const blockH = Math.max(30, gasBlockH, 4 + inspH + 3.5 + OBJ.length * 3.2, 7.5 + DOCS.length * 3.2);
  const blockY = y;

  // == Col 1: Inspección final + objetos a retirar ==
  {
    let cy = blockY;
    cell(c1X, cy, c1W, 4, 'Inspección Final del Vehículo', {fill:GRAY_BG, font:'bold', sz:5.5, align:'center'});
    cy += 4;
    cell(c1X, cy, c1W, inspH, inspNotes, {sz:4.5, font:'italic', color:[80,80,80], align:'center'});
    cy += inspH;
    cell(c1X, cy, c1W*0.65, 3.5, 'Objetos a retirar del vehículo', {fill:GRAY_BG, font:'bold', sz:4.5, align:'center'});
    cell(c1X+c1W*0.65, cy, c1W*0.35, 3.5, 'Confirmación', {fill:GRAY_BG, font:'bold', sz:4.5, align:'center'});
    cy += 3.5;
    const oH = (blockY + blockH - cy) / OBJ.length; // las filas estiran hasta el fondo del bloque
    OBJ.forEach(r => {
      const c = _clCell('objects', r);
      cell(c1X, cy, c1W*0.65, oH, r.label, {font:'bold', sz:5});
      cell(c1X+c1W*0.65, cy, c1W*0.35, oH, c.txt, {font:'bold', sz:5, align:'center', color:c.clr});
      cy += oH;
    });
  }

  // == Col 2: Evidencia documental ==
  {
    let cy = blockY;
    cell(c2X, cy, c2W, 4, 'Evidencia documental necesaria por prueba', {fill:LT_GREEN, font:'bold', sz:5.5, align:'center'});
    cy += 4;
    cell(c2X, cy, c2W*0.72, 3.5, '', {fill:GRAY_BG});
    cell(c2X+c2W*0.72, cy, c2W*0.28, 3.5, 'Confirmación', {fill:GRAY_BG, font:'bold', sz:4.5, align:'center'});
    cy += 3.5;
    const dH = (blockY + blockH - cy) / DOCS.length;
    DOCS.forEach(r => {
      const c = _clCell('docs', r);
      cell(c2X, cy, c2W*0.72, dH, r.label, {sz:4.5, align:'center'});
      cell(c2X+c2W*0.72, cy, c2W*0.28, dH, c.txt, {font:'bold', sz:5, align:'center', color:c.clr});
      cy += dH;
    });
  }

  // == Col 3: Resultados de emisiones ==
  {
    let cy = blockY;
    cell(c3X, cy, c3W, gTitleH, 'Resultados de Emisiones' + (regName ? ' — ' + regName : ''), {fill:LT_GREEN, font:'bold', sz:6.5, align:'center'});
    cy += gTitleH;
    const gw = [c3W*0.16, c3W*0.16, c3W*0.24, c3W*0.44];
    const gx = [c3X, c3X+gw[0], c3X+gw[0]+gw[1], c3X+gw[0]+gw[1]+gw[2]];
    ['Gas','Unidad','Valor','Límite / Estado'].forEach(function(h, i) {
      cell(gx[i], cy, gw[i], gHeadH, h, {fill:GRAY_BG, font:'bold', sz:5, align:'center'});
    });
    cy += gHeadH;
    if (!gasEntries.length) {
      cell(c3X, cy, c3W, gRowH, 'Sin resultados del liberador capturados', {sz:5, font:'italic', color:[120,120,120], align:'center'});
      cy += gRowH;
    }
    gasEntries.forEach(function(g) {
      const val = liberadorGas.values[g.field];
      const hasVal = val !== null && val !== undefined && val !== '';
      // [3.1.0] Con regla de región (México) la hoja se lee en la unidad del reporte (g/mi):
      // PASA/FALLA y el % se calculan con lo guardado; solo se convierte lo que se imprime.
      const _pu = (regProfile && regProfile.regionCapture && typeof gasCaptureUnit === 'function') ? gasCaptureUnit(g) : (g.unit || '');
      const _pv = (x) => (_pu && _pu !== g.unit && typeof gasConvert === 'function') ? gasConvert(x, g.unit, _pu) : x;
      const hasLim = g.limit !== null && g.limit !== undefined;
      const passStr = (hasLim && hasVal) ? (parseFloat(val) <= g.limit ? 'PASA' : 'FALLA') : '';
      const passClr = passStr === 'PASA' ? [4,120,87] : passStr === 'FALLA' ? [200,30,30] : [100,116,139];
      const pctStr = (passStr && typeof _libPctOfLimitStr === 'function') ? _libPctOfLimitStr(parseFloat(val), g.limit) : null;
      // PN vive en 1e10–1e11: sin notación científica sale "600000000000".
      const fmtN = n => (Math.abs(n) >= 1e6 ? Number(n).toExponential(2) : String(n));
      const limitStr = !hasLim ? 'Sin límite (informativo)'
          : '<= ' + fmtN(_pu !== g.unit ? _pv(g.limit) : g.limit) + '   ' + (passStr || '—') + (pctStr ? ' (' + pctStr.replace(' del lím.', '') + ')' : '');
      cell(gx[0], cy, gw[0], gRowH, g.label, {font:'bold', sz:5.5, align:'center'});
      cell(gx[1], cy, gw[1], gRowH, _pu || g.unit || '', {sz:5, align:'center'});
      cell(gx[2], cy, gw[2], gRowH, hasVal ? (isFinite(parseFloat(val)) ? fmtN(_pu !== g.unit ? _pv(parseFloat(val)) : val) : String(val)) : '—', {font:'bold', sz:6, align:'center'});
      cell(gx[3], cy, gw[3], gRowH, limitStr, {font: hasLim ? 'bold' : 'italic', sz:5, align:'center', color: passClr});
      cy += gRowH;
    });
    if (_feEst) {
      cell(c3X, cy, c3W, gFeH, 'FE estimada por balance de carbono (informativa, no certificada): ~' + _feEst.l100.toFixed(1) + ' L/100 km · ' + _feEst.mpg.toFixed(1) + ' mpg', {sz:4.3, align:'center', color:[100,116,139]});
      cy += gFeH;
    }
    // Relleno hasta el fondo del bloque para que las tres columnas cierren parejas
    if (cy < blockY + blockH - 0.1) cell(c3X, cy, c3W, blockY + blockH - cy, '', {});
  }
  y = blockY + blockH + 1;

  // Bottom: Comentarios (left) + Firmas digitales (right)
  const _sigH = 22;
  // Red de seguridad: si unas observaciones muy largas empujan las firmas por
  // debajo del pie, van a una segunda página en vez de encimarse.
  if (y + _sigH > fY - 1) { doc.addPage(); y = 10; }
  const bottomLibY = y;
  cell(ML, bottomLibY, CW*0.4, _sigH, 'Comentarios:', {font:'bold', sz:6, valign:'top'});

  const _sigs = (vehicle.testData && vehicle.testData.signatures) || {};
  const _sigColW = CW * 0.3;
  // [3.2.2] Prueba anterior al checklist (capturada en la plataforma después de la prueba):
  // el liberador sale sin fecha y el aprobador con la fecha de registro en la plataforma,
  // sin hora (decisión del laboratorio). Las horas exactas siguen en la línea de tiempo y la
  // auditoría. La fecha de la prueba es la del encabezado.
  const _sigLegacy = releaseIsBeforeChecklist(vehicle);

  // Sub-cell: Liberador
  cell(ML+CW*0.4, bottomLibY, _sigColW, _sigH, '', {});
  doc.setTextColor(80,80,80); setF('bold', 4.5);
  doc.text('Liberador', ML+CW*0.4+1, bottomLibY+2.5);
  if (_sigs.releaser && _sigs.releaser.dataUrl) {
      try { doc.addImage(_sigs.releaser.dataUrl, 'PNG', ML+CW*0.4+2, bottomLibY+3.5, _sigColW-4, 10); } catch(e) {}
      setF('normal', 4); doc.setTextColor(60,60,60);
      doc.text(_sigs.releaser.signerName || '', ML+CW*0.4+1, bottomLibY+15);
      if (!_sigLegacy) { try { doc.text(new Date(_sigs.releaser.signedAt).toLocaleString('es-MX'), ML+CW*0.4+1, bottomLibY+18); } catch(e) {} }
  } else {
      setF('italic', 4); doc.setTextColor(160,160,160);
      doc.text('(sin firma)', ML+CW*0.4+1, bottomLibY+10);
  }

  // Sub-cell: Aprobador
  cell(ML+CW*0.4+_sigColW, bottomLibY, _sigColW, _sigH, '', {});
  doc.setTextColor(80,80,80); setF('bold', 4.5);
  doc.text('Aprobador', ML+CW*0.4+_sigColW+1, bottomLibY+2.5);
  if (_sigs.approver && _sigs.approver.dataUrl) {
      try { doc.addImage(_sigs.approver.dataUrl, 'PNG', ML+CW*0.4+_sigColW+2, bottomLibY+3.5, _sigColW-4, 10); } catch(e) {}
      setF('normal', 4); doc.setTextColor(60,60,60);
      doc.text(_sigs.approver.signerName || '', ML+CW*0.4+_sigColW+1, bottomLibY+15);
      try {
          doc.text(_sigLegacy ? 'Registro en plataforma: ' + _pdfDayDMY(_sigs.approver.signedAt || vehicle.archivedAt)
                              : new Date(_sigs.approver.signedAt).toLocaleString('es-MX'), ML+CW*0.4+_sigColW+1, bottomLibY+18);
      } catch(e) {}
  } else {
      setF('italic', 4); doc.setTextColor(160,160,160);
      doc.text('Pendiente de aprobación', ML+CW*0.4+_sigColW+1, bottomLibY+10);
  }
  y = bottomLibY + _sigH + 1;

  // =====================================================
  //  FOOTER
  // =====================================================
  // El pie solo afirma la doble firma cuando de verdad existe: el mismo PDF se
  // genera como vista previa antes de aprobar.
  const _dual = vehicle.status === 'archived' && _sigs.releaser && _sigs.approver;
  // [2.1.1] El formato registrado en el sistema de gestión nombra al sistema CASCADE.
  const _footTxt = _dual
      ? 'Documento generado por CASCADE — Archivado con doble firma (Liberador + Aprobador)'
      : 'Documento generado por CASCADE — PRELIMINAR: pendiente de aprobación';
  const _nPages = doc.getNumberOfPages() - _p0 + 1;   // páginas de ESTA hoja
  for (let pg = 1; pg <= _nPages; pg++) {
    doc.setPage(_p0 + pg - 1);
    doc.setDrawColor(...RED); doc.setLineWidth(0.5); doc.line(ML, fY, ML+CW, fY);
    doc.setTextColor(...RED); setF('bold', 5.5);
    doc.text(_footTxt, ML+CW/2, fY+3.5, {align:'center'});
    doc.setTextColor(150,150,150); setF('normal', 4.5);
    // [3.2.1] Sin leyenda de checklist retroactivo, por decisión del laboratorio: lo asentado
    // solo y lo confirmado en Completar quedan en la app (Completar, línea de tiempo, auditoría).
    doc.text('Config: '+(vehicle.configCode||'N/A')+' | Propósito: '+(vehicle.purpose||'')+' | Generado: '+new Date().toLocaleString('es-MX'), ML+2, fY+7);
    if (_nPages > 1) doc.text('Página ' + pg + ' de ' + _nPages, ML+CW-2, fY+7, {align:'right'});
  }
  doc.setPage(_p0);
  doc.setTextColor(...BLACK); setF('normal', 5.5);
  doc.text('Page: 1 of ' + _nPages + '    Dept: QA', ix+2, _pageLineY);
  doc.setPage(doc.getNumberOfPages());

  // =====================================================
  //  GUARDAR
  // =====================================================
  // Return the jsPDF instance itself if requested — caller can append pages
  // (used by Power Automate webhook to merge COP15-F05 + scanned photo into ONE PDF)
  if (opts && opts.returnDoc) {
      if (!(opts && opts.silent)) hideOverlayLoading();
      return doc;
  }
  // Return base64 if requested (used by Power Automate webhook integration)
  // jsPDF 2.5.x: 'base64' is not a valid output type — returns null silently.
  // Use 'datauristring' and strip the "data:application/pdf;base64," prefix.
  if (opts && opts.returnBase64) {
      if (!(opts && opts.silent)) hideOverlayLoading();
      var _dataUri = doc.output('datauristring');
      return (typeof _dataUri === 'string' && _dataUri.indexOf(',') >= 0)
          ? _dataUri.split(',')[1]
          : '';
  }

  const fname = 'COP15-F05_'+(vehicle.vin||'SIN-VIN')+'_'+new Date().toISOString().split('T')[0]+'.pdf';
  doc.save(fname);
  hideOverlayLoading();
  showToast('PDF generado: ' + fname, 'success');
}


// ======================================================================

function openConfigPanel() {
    document.getElementById('configModal').style.display = 'block';
    document.getElementById('configCount').textContent = allConfigurations.length;
    var modalCount = document.getElementById('configCountModal'); if (modalCount) modalCount.textContent = allConfigurations.length;
    const isCustom = !!localStorage.getItem('kia_config_csv_raw');
    const srcEl = document.getElementById('configSource');
    var modalSrc = document.getElementById('configSourceModal');
    var srcHtml = isCustom
        ? '<span style="color:var(--warn-text);">CSV importado</span> <button onclick="showConfirm(\'Restaurar CSV original embebido?\',function(){localStorage.removeItem(\'kia_config_csv_raw\');parseCSV();openConfigPanel();showToast(\'CSV restaurado\',\'success\');},{title:\'Restaurar CSV\',type:\'warning\',confirmText:\'Restaurar\'})" style="font-size: var(--fs-sm);padding: var(--space-2xs) var(--space-sm);background:#1e293b;color:#fff;border:1px solid #475569;border-radius: var(--radius-lg);cursor:pointer;margin-left: var(--space-sm);">Restaurar original</button>'
        : '<span style="color:var(--muted);">CSV embebido (original)</span>';
    if (srcEl) srcEl.innerHTML = srcHtml;
    if (modalSrc) modalSrc.innerHTML = srcHtml;
}
function handleConfigCSVImport(event) {
    const file = event.target.files[0]; if (!file) return;
    const reader = new FileReader();
    reader.onload = function(e) {
        const oldCount = allConfigurations.length;
        const st = document.getElementById('configCSVStatus');
        // [Fase 5.4] Save state for rollback before import
        if (typeof undoPush === 'function') undoPush('cop15', 'Pre-importación CSV');
        try {
            localStorage.setItem('kia_config_csv_raw', e.target.result);
            parseCSV();
            // Repopulate cascade select options
            const modelSelect = document.getElementById('cfg_model');
            if (modelSelect) {
                const uniqueModels = [...new Set(allConfigurations.map(c => c.Modelo))].sort();
                modelSelect.innerHTML = '<option value="">Seleccionar…</option>';
                uniqueModels.forEach(m => { modelSelect.innerHTML += '<option value="'+m+'">'+m+'</option>'; });
            }
            document.getElementById('configCount').textContent = allConfigurations.length;
            var mc = document.getElementById('configCountModal'); if (mc) mc.textContent = allConfigurations.length;
            const srcEl = document.getElementById('configSource');
            if (srcEl) srcEl.innerHTML = '<span style="color:var(--warn-text);">CSV importado</span>';
            var ms = document.getElementById('configSourceModal'); if (ms) ms.innerHTML = '<span style="color:var(--warn-text);">CSV importado</span>';
            st.innerHTML = '<span style="color:#16a34a;">OK: '+allConfigurations.length+' configs (antes: '+oldCount+'). Los vehículos ya registrados no se afectan.</span>';
        } catch(err) {
            // [Fase 5.4] Rollback on failure
            if (typeof undoPop === 'function') undoPop();
            st.innerHTML = '<span style="color:var(--danger-text);">Error: '+err.message+'. Se restauró el estado anterior.</span>';
        }
    };
    reader.readAsText(file);
    event.target.value = '';
}


// ======================================================================
// [R2-M5] MANUAL CONFIGURATION MANAGER
// ======================================================================

var _manualConfigFields = [
    { key: 'Modelo', label: 'Modelo' },
    { key: 'MODEL YEAR (VIN)', label: 'Año Modelo (VIN)' },
    { key: 'ENGINE CAPACITY', label: 'Motor' },
    { key: 'TRANSMISSION', label: 'Transmisión' },
    { key: 'ENVIRONMENT PACKAGE', label: 'Environment Package' },
    { key: 'EMISSION REGULATION', label: 'Regulación Emisiones' },
    { key: 'DRIVE TYPE', label: 'Tipo Drive' },
    { key: 'TIRE ASSY', label: 'Llantas' },
    { key: 'REGION', label: 'Región' },
    { key: 'BODY TYPE', label: 'Carrocería' },
    { key: 'ENGINE PACKAGE', label: 'Engine Package' }
];

// [2.0.0] Las configs manuales viven en `db.manualConfigs` (se sincronizan con cop15);
// `kia_manual_configs` queda solo como origen de la migración (manualConfigsAfterLoad).
// getManualConfigs devuelve las VIVAS; borrar deja marca para que el sync no las resucite.
function getManualConfigs() {
    if (typeof db === 'undefined' || !db) return [];
    if (!Array.isArray(db.manualConfigs) && typeof manualConfigsAfterLoad === 'function') manualConfigsAfterLoad();
    return (db.manualConfigs || []).filter(function(c) { return c && !c.deleted; });
}

/** Recibe la lista VIVA completa y la reconcilia contra lo guardado (altas, ediciones y marcas). */
function _saveManualConfigs(configs) {
    if (typeof db === 'undefined' || !db) return;
    var now = new Date().toISOString();
    var prev = {};
    (db.manualConfigs || []).forEach(function(c) { if (c && c.codigo_config_text) prev[c.codigo_config_text] = c; });
    var next = {}, out = [];
    (configs || []).forEach(function(c) {
        if (!c) return;
        var o = Object.assign({}, c);
        o._source = 'manual';
        if (!o.codigo_config_text) o.codigo_config_text = _buildConfigCode(o);
        var old = prev[o.codigo_config_text];
        var cmpOld = old ? Object.assign({}, old) : null, cmpNew = Object.assign({}, o);
        if (cmpOld) { delete cmpOld.updatedAt; delete cmpOld.deleted; delete cmpOld.deletedAt; }
        delete cmpNew.updatedAt; delete cmpNew.deleted; delete cmpNew.deletedAt;
        if (old && !old.deleted && stableStringify(cmpOld) === stableStringify(cmpNew)) o = old;   // sin cambio: no se re-sella
        else { delete o.deleted; delete o.deletedAt; o.updatedAt = now; }
        next[o.codigo_config_text] = true;
        out.push(o);
    });
    Object.keys(prev).forEach(function(k) {
        if (next[k]) return;
        var c = prev[k];
        out.push(c.deleted ? c : Object.assign({}, c, { deleted: true, deletedAt: now, updatedAt: now }));
    });
    db.manualConfigs = out;
    saveDB();
}

function _manualConfigIdxByCode(code) {
    var list = getManualConfigs();
    for (var i = 0; i < list.length; i++) if (list[i].codigo_config_text === code) return i;
    return -1;
}

function _buildConfigCode(cfg) {
    return [cfg['Modelo'], cfg['MODEL YEAR (VIN)'], cfg['TRANSMISSION'],
            cfg['ENVIRONMENT PACKAGE'], cfg['EMISSION REGULATION'], cfg['DRIVE TYPE'],
            cfg['ENGINE CAPACITY'], cfg['TIRE ASSY'], cfg['REGION'],
            cfg['BODY TYPE'], cfg['ENGINE PACKAGE']].filter(Boolean).join('-');
}

function _getExistingValues(key) {
    var vals = new Set();
    allConfigurations.forEach(function(c) { if (c[key]) vals.add(c[key]); });
    return Array.from(vals).sort();
}

function openManualConfigForm(editIdx) {
    if (!_cascadeGate('config.manage', 'administrar el catálogo de configuraciones')) return;
    var existing = (editIdx !== undefined) ? getManualConfigs()[editIdx] : null;
    var html = '<div class="mcf-form">';

    _manualConfigFields.forEach(function(f) {
        var dlId = 'mcf_dl_' + f.key.replace(/[^a-zA-Z]/g, '');
        var existingVals = _getExistingValues(f.key);
        html += '<div class="mcf-field">' +
            '<label class="mcf-label">' + f.label + ' <span style="color:var(--danger-text);">*</span></label>' +
            '<input type="text" class="mcf-input" id="mcf_' + f.key.replace(/[^a-zA-Z]/g, '') + '" ' +
            'data-key="' + f.key + '" list="' + dlId + '" value="' + (existing ? (existing[f.key] || '') : '') + '" ' +
            'oninput="updateManualConfigPreview()" autocomplete="off" placeholder="Escribe o selecciona...">' +
            '<datalist id="' + dlId + '">' +
            existingVals.map(function(v) { return '<option value="' + v + '">'; }).join('') +
            '</datalist></div>';
    });

    html += '<div class="mcf-preview" id="mcfPreview">' +
        '<div style="font-size: var(--fs-xs);color:var(--muted);margin-bottom: var(--space-2xs);">Código generado:</div>' +
        '<div id="mcfPreviewCode" style="font-family:monospace;font-size: var(--fs-sm);color:var(--kia-red);font-weight:700;word-break:break-all;">-</div>' +
        '</div></div>';

    showModal(html, editIdx !== undefined ? 'Editar Configuración Manual' : 'Nueva Configuración Manual',
        [{ text: 'Guardar', class: 'btn-primary', onclick: 'saveManualConfig(' + (editIdx !== undefined ? editIdx : -1) + ')' }]
    );
    setTimeout(updateManualConfigPreview, 50);
}

function updateManualConfigPreview() {
    var code = [];
    _manualConfigFields.forEach(function(f) {
        var el = document.getElementById('mcf_' + f.key.replace(/[^a-zA-Z]/g, ''));
        if (el && el.value.trim()) code.push(el.value.trim());
    });
    var preview = document.getElementById('mcfPreviewCode');
    if (preview) preview.textContent = code.length > 0 ? code.join('-') : '(llena los campos)';
}

function saveManualConfig(editIdx) {
    if (!_cascadeGate('config.manage', 'administrar el catálogo de configuraciones')) return;
    var newConfig = {};
    var missing = [];

    _manualConfigFields.forEach(function(f) {
        var el = document.getElementById('mcf_' + f.key.replace(/[^a-zA-Z]/g, ''));
        var val = el ? el.value.trim() : '';
        if (!val) missing.push(f.label);
        newConfig[f.key] = val;
    });

    if (missing.length > 0) {
        showToast('Campos requeridos: ' + missing.slice(0, 3).join(', ') + (missing.length > 3 ? '...' : ''), 'error');
        return;
    }

    newConfig.codigo_config_text = _buildConfigCode(newConfig);
    newConfig._source = 'manual';

    // Check for conflicts
    var conflict = checkConfigConflicts(newConfig, editIdx);
    if (conflict === 'duplicate') {
        showToast('Ya existe esta configuración exacta en el catálogo', 'error');
        return;
    }

    if (conflict === 'similar') {
        showConfirm(
            'Existe una configuración similar (mismo Modelo + Año + Motor + Transmisión). ¿Desea continuar?',
            function() { _doSaveManualConfig(newConfig, editIdx); },
            { title: 'Configuración Similar', type: 'warning', confirmText: 'Guardar de todas formas' }
        );
        return;
    }

    _doSaveManualConfig(newConfig, editIdx);
}

function _doSaveManualConfig(newConfig, editIdx) {
    var manuals = getManualConfigs();
    if (editIdx >= 0 && editIdx < manuals.length) {
        manuals[editIdx] = newConfig;
    } else {
        manuals.push(newConfig);
    }
    _saveManualConfigs(manuals);

    // Rebuild allConfigurations
    _mergeManualConfigsIntoAll();

    // Close modal & refresh
    var overlay = document.querySelector('.modal-overlay');
    if (overlay) overlay.remove();

    openConfigPanel();
    showToast('Configuración manual guardada (' + allConfigurations.length + ' total)', 'success');

    // Refresh cascade if visible
    var modelSelect = document.getElementById('cfg_model');
    if (modelSelect) {
        var uniqueModels = [].concat(Array.from(new Set(allConfigurations.map(function(c){return c.Modelo;}))).sort());
        modelSelect.innerHTML = '<option value="">Seleccionar…</option>';
        uniqueModels.forEach(function(m) { modelSelect.innerHTML += '<option value="'+m+'">'+m+'</option>'; });
    }
}

function checkConfigConflicts(newConfig, editIdx) {
    var manuals = getManualConfigs();
    // Check all configs (CSV + manual) for exact duplicates
    for (var i = 0; i < allConfigurations.length; i++) {
        var c = allConfigurations[i];
        // Skip the one being edited
        if (c._source === 'manual') {
            var manIdx = manuals.indexOf(c);
            if (manIdx === editIdx) continue;
        }
        var allMatch = true;
        _manualConfigFields.forEach(function(f) {
            if (c[f.key] !== newConfig[f.key]) allMatch = false;
        });
        if (allMatch) return 'duplicate';
    }

    // Check for similar (same Model + Year + Engine + Trans)
    var similarKeys = ['Modelo', 'MODEL YEAR (VIN)', 'ENGINE CAPACITY', 'TRANSMISSION'];
    for (var j = 0; j < allConfigurations.length; j++) {
        var c2 = allConfigurations[j];
        if (c2._source === 'manual') {
            var manIdx2 = manuals.indexOf(c2);
            if (manIdx2 === editIdx) continue;
        }
        var keyMatch = true;
        similarKeys.forEach(function(k) {
            if (c2[k] !== newConfig[k]) keyMatch = false;
        });
        if (keyMatch) {
            var allMatch2 = true;
            _manualConfigFields.forEach(function(f) {
                if (c2[f.key] !== newConfig[f.key]) allMatch2 = false;
            });
            if (!allMatch2) return 'similar';
        }
    }
    return null;
}

function _mergeManualConfigsIntoAll() {
    // Remove existing manual entries
    allConfigurations = allConfigurations.filter(function(c) { return c._source !== 'manual'; });
    // Add current manual configs
    var manuals = getManualConfigs();
    manuals.forEach(function(mc) {
        mc._source = 'manual';
        if (!mc.codigo_config_text) mc.codigo_config_text = _buildConfigCode(mc);
        allConfigurations.push(mc);
    });
}

// 2.0.0: por CÓDIGO, no por índice — entre pintar la lista y tocar el botón un pull
// de sync puede reordenarla (regla v23: la UI habla por identidad).
function deleteManualConfig(code) {
    if (!_cascadeGate('config.manage', 'administrar el catálogo de configuraciones')) return;
    showConfirm('¿Eliminar esta configuración manual? Se borra en todos los equipos.', function() {
        var manuals = getManualConfigs();
        var idx = -1;
        manuals.forEach(function(c, i) { if (c.codigo_config_text === code) idx = i; });
        if (idx < 0) { showToast('Esa configuración ya no existe (la lista cambió).', 'info'); openConfigPanel(); return; }
        if (typeof auditLog === 'function') auditLog('cop15', 'config_manual_borrada', { type: 'config', label: code }, '');
        manuals.splice(idx, 1);
        _saveManualConfigs(manuals);
        _mergeManualConfigsIntoAll();
        openConfigPanel();
        showToast('Configuración eliminada', 'success');
    }, { title: 'Eliminar Config', type: 'warning', confirmText: 'Eliminar' });
}

function renderManualConfigsList() {
    var container = document.getElementById('manualConfigsList');
    if (!container) return;
    var manuals = getManualConfigs();
    if (manuals.length === 0) {
        container.innerHTML = '';
        return;
    }

    var csvCount = allConfigurations.filter(function(c) { return c._source !== 'manual'; }).length;
    var html = '<div style="margin-top: var(--space-md);padding: var(--space-md);background:#eff6ff;border:1px solid #bfdbfe;border-radius: var(--radius-xl);">' +
        '<div style="font-size: var(--fs-sm);font-weight:700;color:#1d4ed8;margin-bottom: var(--space-sm);">' +
        manuals.length + ' manual(es) + ' + csvCount + ' CSV = ' + allConfigurations.length + ' total</div>';

    manuals.forEach(function(mc, i) {
        var code = mc.codigo_config_text || _buildConfigCode(mc);
        html += '<div style="display:flex;align-items:center;gap: var(--space-sm);padding:4px 0;border-bottom:1px solid #dbeafe;font-size: var(--fs-xs);">' +
            '<span style="flex:1;font-family:monospace;color:#1e40af;word-break:break-all;">' + code + '</span>' +
            '<button onclick="openManualConfigForm(_manualConfigIdxByCode(\'' + String(code).replace(/'/g, "\\'") + '\'))" style="background:none;border:none;cursor:pointer;font-size:12px;" title="Editar">✏️</button>' +
            '<button onclick="deleteManualConfig(\'' + String(code).replace(/'/g, "\\'") + '\')" style="background:none;border:none;cursor:pointer;font-size:12px;" title="Eliminar" aria-label="Eliminar configuración">🗑️</button>' +
            '</div>';
    });
    html += '</div>';
    container.innerHTML = html;
}

// ── Modify parseCSV to include manual configs ──
var _origParseCSV = parseCSV;
parseCSV = function() {
    _origParseCSV();
    _mergeManualConfigsIntoAll();
};

// ── Modify openConfigPanel to show manual list ──
var _origOpenConfigPanel = openConfigPanel;
openConfigPanel = function() {
    _origOpenConfigPanel();
    renderManualConfigsList();
};

// ── Modify handleConfigCSVImport to check manual config conflicts ──
var _origHandleConfigCSVImport = handleConfigCSVImport;
handleConfigCSVImport = function(event) {
    if (!_cascadeGate('config.manage', 'importar el catálogo de configuraciones')) { if (event && event.target) event.target.value = ''; return; }
    var manuals = getManualConfigs();
    if (manuals.length === 0) {
        _origHandleConfigCSVImport(event);
        return;
    }
    // Store file for later processing
    var file = event.target.files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function(e) {
        var csvText = e.target.result;
        // Parse new CSV temporarily
        var lines = csvText.trim().split('\n');
        var headers = lines[0].split(',');
        var newConfigs = [];
        for (var i = 1; i < lines.length; i++) {
            var values = lines[i].split(',');
            var cfg = {};
            headers.forEach(function(h, idx) { cfg[h] = values[idx] || ''; });
            newConfigs.push(cfg);
        }

        // Check which manuals conflict with new CSV
        var dupes = 0, unique = 0;
        manuals.forEach(function(mc) {
            var isDupe = newConfigs.some(function(nc) {
                return _manualConfigFields.every(function(f) { return nc[f.key] === mc[f.key]; });
            });
            if (isDupe) dupes++; else unique++;
        });

        showConfirm(
            '<div style="text-align:left;">' +
            '<p>Nuevo CSV: <strong>' + newConfigs.length + '</strong> configs</p>' +
            '<p>Configs manuales: <strong>' + manuals.length + '</strong> (' + dupes + ' ya existen en CSV, ' + unique + ' únicas)</p>' +
            '<p style="margin-top: var(--space-sm);font-size:12px;">¿Qué hacer con las configuraciones manuales?</p>' +
            '</div>',
            function() {
                // Keep unique manuals
                localStorage.setItem('kia_config_csv_raw', csvText);
                var kept = manuals.filter(function(mc) {
                    return !newConfigs.some(function(nc) {
                        return _manualConfigFields.every(function(f) { return nc[f.key] === mc[f.key]; });
                    });
                });
                _saveManualConfigs(kept);
                parseCSV();
                openConfigPanel();
                showToast('CSV importado. ' + kept.length + ' configs manuales únicas mantenidas.', 'success');
            },
            {
                title: 'Importar CSV — Configs Manuales',
                type: 'warning',
                confirmText: 'Mantener únicas (' + unique + ')',
                cancelText: 'Eliminar todas las manuales',
                onCancel: function() {
                    _saveManualConfigs([]);
                    localStorage.setItem('kia_config_csv_raw', csvText);
                    parseCSV();
                    openConfigPanel();
                    showToast('CSV importado. Configs manuales eliminadas.', 'success');
                }
            }
        );
    };
    reader.readAsText(file);
    event.target.value = '';
};

// Also update displayConfigResult to show manual badge
var _origDisplayConfigResult = displayConfigResult;
displayConfigResult = function(filtered) {
    _origDisplayConfigResult(filtered);
    if (filtered.length === 1 && filtered[0]._source === 'manual') {
        var resultDiv = document.getElementById('cfg_result');
        if (resultDiv) {
            var badge = '<span style="display:inline-block;margin-left: var(--space-sm);padding: var(--space-2xs) var(--space-sm);border-radius: var(--radius-md);background:#dbeafe;color:#1d4ed8;font-size: var(--fs-sm);font-weight:700;">MANUAL</span>';
            resultDiv.querySelector('div') && (resultDiv.querySelector('strong').innerHTML += badge);
        }
    }
};


// ======================================================================
// [R2-M2] QUICK REVIEW PANEL
// ======================================================================

var _reviewSections = [
    { title: 'Recepción', fields: [
        {id:'precond_responsible',label:'Responsable'},
        {id:'precond_datetime',label:'Fecha Precond'},
        {id:'tire_pressure',label:'Presión llantas (psi)', warn:function(v){var n=parseFloat(v);return n>0&&(n<25||n>50);}},
        {id:'tire_pressure_in',label:'Presión entrada (psi)'},
        {id:'fuel_typein',label:'Combustible entrada'},
        {id:'fuel_levelin',label:'Nivel combustible entrada'},
        {id:'fuel_typepre',label:'Combustible precond'},
        {id:'fuel_levelpre',label:'Nivel litros precond'},
        {id:'tank_capacity',label:'Capacidad tanque (L)'},
        {id:'battery_soc',label:'SOC Batería (%)'}
    ]},
    { title: 'Preacondicionamiento', fields: [
        {id:'precond_cycle',label:'Ciclo'},
        {id:'soak_time',label:'Tiempo reposo (h)'},
        {id:'odo_pretest',label:'Odómetro pre-test (km)'},
        {id:'precond_ok',label:'Precond OK'},
        {id:'op_odo',label:'Odómetro (km)', warn:function(v){return v==='0'||v===0;}},
        {id:'dtc_pending_before',label:'DTC Pendientes'},
        {id:'dtc_confirmed_before',label:'DTC Confirmados'},
        {id:'dtc_permanent_before',label:'DTC Permanentes'}
    ]},
    { title: 'Verificación de Prueba', fields: [
        {id:'test_responsible',label:'Responsable prueba'},
        {id:'test_datetime',label:'Fecha prueba'},
        {id:'test_tunnel',label:'Túnel'},
        {id:'test_dyno_on',label:'Dinamómetro'},
        {id:'test_fan_mode',label:'Modo ventilador'},
        {id:'test_fan_speed',label:'Vel. ventilador'},
        {id:'test_chains',label:'Cadenas'},
        {id:'test_slings',label:'Eslingas'},
        {id:'test_hood',label:'Cofre'},
        {id:'test_rear_rollers',label:'Rodillos traseros'},
        {id:'test_screen',label:'Pantalla'},
        {id:'test_inertia_ok',label:'Inercia OK'}
    ]},
    { title: 'Coeficientes Dinamo', fields: [
        {id:'etw',label:'ETW'},
        {id:'tA',label:'Target A'}, {id:'dA',label:'Dyno A'},
        {id:'tB',label:'Target B'}, {id:'dB',label:'Dyno B'},
        {id:'tC',label:'Target C'}, {id:'dC',label:'Dyno C'}
    ]}
];

// ======================================================================
// [R2-M6] COPY FROM LAST VEHICLE
// ======================================================================

var _copyableFields = [
    {id:'precond_responsible', label:'Responsable Precond'},
    {id:'tire_pressure', label:'Presión llantas'},
    {id:'fuel_typein', label:'Tipo combustible entrada'},
    {id:'fuel_typepre', label:'Tipo combustible precond'},
    {id:'precond_cycle', label:'Ciclo precond'},
    {id:'soak_time', label:'Tiempo reposo (h)'},
    {id:'tank_capacity', label:'Capacidad tanque'},
    {id:'test_tunnel', label:'Túnel'},
    {id:'test_dyno_on', label:'Dinamómetro'},
    {id:'test_fan_mode', label:'Modo ventilador'},
    {id:'test_fan_speed', label:'Vel. ventilador'},
    {id:'test_fan_flow', label:'Flujo ventilador'},
    {id:'test_chains', label:'Cadenas'},
    {id:'test_slings', label:'Eslingas'},
    {id:'test_hood', label:'Cofre'},
    {id:'test_rear_rollers', label:'Rodillos traseros'},
    {id:'test_screen', label:'Pantalla'},
    {id:'test_inertia_ok', label:'Inercia'},
    {id:'etw', label:'ETW'},
    {id:'tA', label:'Target A'},
    {id:'dA', label:'Dyno A'},
    {id:'tB', label:'Target B'},
    {id:'dB', label:'Dyno B'},
    {id:'tC', label:'Target C'},
    {id:'dC', label:'Dyno C'},
    {id:'test_responsible', label:'Responsable prueba'}
];

// ======================================================================
// [R2-M3] AUTO-SUGGEST INTELLIGENT DATES
// ======================================================================

function _nextBusinessDay(date) {
    var d = new Date(date);
    d.setDate(d.getDate() + 1);
    while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1);
    d.setHours(8, 0, 0, 0);
    return d;
}

function _toLocalDatetimeStr(d) {
    var yr = d.getFullYear();
    var mo = String(d.getMonth() + 1).padStart(2, '0');
    var dy = String(d.getDate()).padStart(2, '0');
    var hh = String(d.getHours()).padStart(2, '0');
    var mm = String(d.getMinutes()).padStart(2, '0');
    return yr + '-' + mo + '-' + dy + 'T' + hh + ':' + mm;
}

function _formatSuggestionLabel(d) {
    var days = ['Dom','Lun','Mar','Mié','Jue','Vie','Sáb'];
    return days[d.getDay()] + ' ' + d.getDate() + '/' + (d.getMonth()+1) + '/' + d.getFullYear() +
           ' ' + String(d.getHours()).padStart(2,'0') + ':' + String(d.getMinutes()).padStart(2,'0');
}

function autoSuggestDates() {
    var vehicle = db.vehicles.find(function(v) { return v.id == activeVehicleId; });
    if (!vehicle) return;
    if (!isEmissionsPurpose(vehicle.purpose)) return;

    var regDt = vehicle.registeredAt ? new Date(vehicle.registeredAt) : null;
    var precondEl = document.getElementById('precond_datetime');
    var testEl = document.getElementById('test_datetime');
    var soakEl = document.getElementById('soak_time');
    if (!precondEl || !testEl) return;

    // Remove old suggestion hints
    document.querySelectorAll('.date-suggestion').forEach(function(el) { el.remove(); });

    // Suggest precond date if empty
    if (!precondEl.value && regDt) {
        var sugPrecond = _nextBusinessDay(regDt);
        _renderDateSuggestion(precondEl, sugPrecond, 'Sugerido: ' + _formatSuggestionLabel(sugPrecond) + ' (sig. día hábil)');
    }

    // Suggest test date if precond is set but test is empty
    if (precondEl.value && !testEl.value) {
        var precondDate = new Date(precondEl.value);
        var soakH = parseFloat(soakEl?.value) || 0;

        // Check if soak timer is active and use its end time
        var soakData = null;
        try { soakData = JSON.parse(localStorage.getItem('kia_soak_timer')); } catch(e) {}
        var sugTest;

        if (soakData && soakData.endTime) {
            sugTest = new Date(soakData.endTime);
            sugTest.setHours(sugTest.getHours() + 2); // 2h margin after soak
            _renderDateSuggestion(testEl, sugTest, 'Sugerido: ' + _formatSuggestionLabel(sugTest) + ' (soak + 2h margen)');
        } else if (soakH > 0) {
            sugTest = new Date(precondDate.getTime() + (soakH + 2) * 3600000);
            // Skip weekends
            while (sugTest.getDay() === 0 || sugTest.getDay() === 6) sugTest.setDate(sugTest.getDate() + 1);
            _renderDateSuggestion(testEl, sugTest, 'Sugerido: ' + _formatSuggestionLabel(sugTest) + ' (soak ' + soakH + 'h + 2h)');
        } else {
            // Default: precond + 26h (typical 24h soak + 2h margin)
            sugTest = new Date(precondDate.getTime() + 26 * 3600000);
            while (sugTest.getDay() === 0 || sugTest.getDay() === 6) sugTest.setDate(sugTest.getDate() + 1);
            _renderDateSuggestion(testEl, sugTest, 'Sugerido: ' + _formatSuggestionLabel(sugTest) + ' (24h soak + 2h)');
        }
    }
}

function _renderDateSuggestion(inputEl, suggestedDate, label) {
    var hint = document.createElement('div');
    hint.className = 'date-suggestion';
    // [v23.4] Se aplica por id (antes por previousElementSibling, que dependía del orden
    // del DOM) y dispara input/change para que el guardado se entere.
    hint.innerHTML = '<span style="flex:1;">' + label + '</span>' +
        '<button type="button" class="date-sug-apply" onclick="cascadeSetField(\'' + inputEl.id + '\',\'' +
        _toLocalDatetimeStr(suggestedDate) + '\');this.parentElement.remove();autoSuggestDates();">Aplicar</button>';
    // [v23.5] Debajo del campo, nunca DENTRO de su fila: desde v23.4 el padre directo es
    // `.cascade-dt-row` (campo + "Ahora"), y agregarle la sugerencia la metía como tercer
    // hijo flex y aplastaba el campo a una tira que no abre el calendario.
    var host = inputEl.closest('.form-group') || inputEl.parentElement;
    var prev = host.querySelector(':scope > .date-suggestion');
    if (prev) prev.remove();
    host.appendChild(hint);
}

// ══════════════════════════════════════════════════════════════════════
// [v23.4] Campos que la app ya sabe: se derivan o se sugieren, nunca se imponen.
// ══════════════════════════════════════════════════════════════════════

/** Escribe un campo del formulario como si lo hubiera tecleado el técnico. */
function cascadeSetField(id, value) {
    var el = document.getElementById(id);
    if (!el || el.disabled) return;
    el.value = value;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
}

/**
 * LA definición del tiempo de reposo a partir de las dos fechas. PURA.
 * Devuelve horas con un decimal, o null si falta una fecha o la prueba es antes que
 * el preacondicionamiento (dato mal capturado: no se inventa un número).
 */
function cascadeSoakHours(precondLocal, testLocal) {
    if (!precondLocal || !testLocal) return null;
    var a = new Date(precondLocal), b = new Date(testLocal);
    if (isNaN(a.getTime()) || isNaN(b.getTime())) return null;
    var h = (b.getTime() - a.getTime()) / 3600000;
    if (!(h > 0)) return null;
    return Math.round(h * 10) / 10;
}

/**
 * Reposo requerido para un vehículo: {hours: mínimo, max: máximo, label}. Lo definido para su
 * familia o su norma (Plan → Reglas) sube el mínimo; sin eso, el del laboratorio.
 * [3.41.0] Antes tomaba las horas con que se PLANEA (24) y no tenía máximo.
 */
function cascadeSoakRequired(vehicle) {
    if (!vehicle || typeof tpSoakCfg !== 'function') return null;
    var cfg = vehicle.config || {}, s = tpSoakCfg(), r = null;
    var fk = typeof copVehicleFamilyKey === 'function' ? copVehicleFamilyKey(vehicle) : null;
    if (fk && s.byFamily && typeof s.byFamily[fk] === 'number' && s.byFamily[fk] > 0) {
        r = { hours: s.byFamily[fk], label: 'definido para esta familia' };
    } else if (typeof tpSoakHoursFor === 'function') {
        var p = tpSoakHoursFor({ reg: cfg['EMISSION REGULATION'] || '' });
        if (p && p.source === 'regulacion') r = { hours: p.hours, label: p.label };
    }
    if (!r || r.hours < TP_SOAK_MIN_H) r = { hours: TP_SOAK_MIN_H, label: 'mínimo del laboratorio' };
    return { hours: Math.min(r.hours, TP_SOAK_MAX_H), max: TP_SOAK_MAX_H, label: r.label };
}

/** Sugerencia de "Cumple preacondicionamiento": {value:'yes'|'no', text} o null. PURA. */
function cascadePrecondVerdict(soakH, required) {
    if (soakH === null || soakH === undefined || !required || !(required.hours > 0)) return null;
    // [3.41.0] También hay máximo: pasado, la unidad ya no está acondicionada.
    if (required.max > 0 && soakH > required.max) {
        return { value: 'no', text: 'Reposo ' + soakH + ' h > ' + required.max + ' h, el máximo: hay que preacondicionar de nuevo' };
    }
    var ok = soakH >= required.hours;
    return { value: ok ? 'yes' : 'no',
             text: 'Reposo ' + soakH + ' h ' + (ok ? '≥' : '<') + ' ' + required.hours + ' h requeridas (' + required.label + ')' };
}

function _cascadeHint(anchorId, cls, html) {
    var el = document.getElementById(anchorId);
    if (!el) return;
    // En un campo con uiNumEnhance el padre es la fila flex (− input +): la pista va al
    // contenedor del control, debajo, no apretada dentro de la fila.
    var fg = el.closest('.form-group') || el.closest('.ui-num') || el.parentElement;
    var h = fg.querySelector('.' + cls);
    if (!html) { if (h) h.remove(); return; }
    if (!h) { h = document.createElement('div'); h.className = 'cascade-hint ' + cls; fg.appendChild(h); }
    h.innerHTML = html;
}

/** Recalcula reposo y sugerencia de cumplimiento con lo que hay en pantalla. */
function cascadeDerivedRefresh() {
    var vehicle = activeVehicleId && db.vehicles.find(function(v) { return v.id == activeVehicleId; });
    var soakEl = document.getElementById('soak_time');
    if (!vehicle || !soakEl || !isEmissionsPurpose(vehicle.purpose)) return;
    var calc = cascadeSoakHours((document.getElementById('precond_datetime') || {}).value, (document.getElementById('test_datetime') || {}).value);
    // Solo se escribe si el campo está vacío o lo había llenado este cálculo: lo que el
    // técnico teclea a mano no se pisa.
    if (calc !== null && !soakEl.disabled && (soakEl.value === '' || soakEl.getAttribute('data-auto') === '1') && String(soakEl.value) !== String(calc)) {
        cascadeSetField('soak_time', calc);
        soakEl.setAttribute('data-auto', '1');
    }
    _cascadeHint('soak_time', 'hint-soak', calc !== null && soakEl.getAttribute('data-auto') === '1'
        ? '⏱ Calculado: fecha de prueba − fecha de preacondicionamiento.'
        : (calc !== null && String(soakEl.value) !== String(calc) ? '⚠ Las fechas dan ' + calc + ' h. Revisa cuál es la correcta.' : ''));

    var soakH = parseFloat(String(soakEl.value).replace(',', '.'));
    var verdict = cascadePrecondVerdict(isFinite(soakH) ? soakH : null, cascadeSoakRequired(vehicle));
    var okEl = document.getElementById('precond_ok');
    if (!verdict || !okEl) { _cascadeHint('precond_ok', 'hint-precond', ''); return; }
    var label = verdict.value === 'yes' ? 'Sí cumple' : 'No cumple';
    var html;
    if (okEl.value === verdict.value) html = '✓ ' + escapeHtml(verdict.text) + '.';
    else if (!okEl.value) html = escapeHtml(verdict.text) + '. <button type="button" class="cascade-hint-apply" onclick="cascadeSetField(\'precond_ok\',\'' + verdict.value + '\');cascadeDerivedRefresh();">Usar: ' + label + '</button>';
    else html = '⚠ ' + escapeHtml(verdict.text) + ': la regla sugiere <b>' + label + '</b>.';
    _cascadeHint('precond_ok', 'hint-precond', html);
}

/**
 * Europa: desde la ficha ICMS del Alta (solo campos vacíos, editables):
 *   Target A/B/C = f0/f1/f2
 *   ETW (inercia) = homoWltpInertia: TM + MR (los dos del ICMS)
 */
function cascadePrefillTargetsFromHomolog(vehicle) {
    var h = vehicle && vehicle.homolog;
    var region = vehicle && vehicle.config ? (vehicle.config['REGION'] || '') : '';
    if (!h || (typeof homoIsEurope === 'function' && !homoIsEurope(region))) return false;
    var inr = typeof homoWltpInertia === 'function' ? homoWltpInertia(h) : null;
    var src = { etw: inr ? inr.inertia : null, tA: h.f0, tB: h.f1, tC: h.f2 };
    var conv = fromSI(src, currentUnitSystem);
    var dec = { etw: 2, tA: 4, tB: 6, tC: 8 }, filled = [];
    ['etw', 'tA', 'tB', 'tC'].forEach(function(k) {
        var el = document.getElementById(k);
        if (!el || el.disabled || el.value !== '' || src[k] === null || src[k] === undefined || !isFinite(src[k])) return;
        cascadeSetField(k, _dynoShow(conv[k], dec[k]));
        filled.push(k);
    });
    var tgt = filled.filter(function(k) { return k !== 'etw'; });
    _cascadeHint('tA', 'hint-icms', tgt.length
        ? '📄 Target ' + tgt.map(function(k) { return k.slice(1); }).join('/') + ' tomados de la ficha ICMS del Alta (f0/f1/f2). Revísalos antes de guardar.'
        : '');
    _cascadeHint('etw', 'hint-icms', filled.indexOf('etw') >= 0
        ? '⚙️ Inercia calculada de la ficha ICMS: TM ' + inr.tm + ' + MR ' + inr.mr + ' = ' + inr.inertia + ' kg. Revísala antes de guardar.'
        : '');
    return filled.length > 0;
}

/** Botón "Ahora" junto a cada fecha/hora de Operación. */
function cascadeNowButtonsInit() {
    ['op_datetime', 'precond_datetime', 'test_datetime'].forEach(function(id) {
        var el = document.getElementById(id);
        if (!el || el._nowBtn) return;
        var b = document.createElement('button');
        b.type = 'button'; b.className = 'ui-chip cascade-now-btn'; b.textContent = 'Ahora';
        b.setAttribute('aria-label', 'Poner la fecha y hora actual');
        b.addEventListener('click', function() { cascadeSetField(id, nowLocalDatetimeValue()); cascadeDerivedRefresh(); });
        var row = document.createElement('div'); row.className = 'cascade-dt-row';
        el.parentNode.insertBefore(row, el); row.appendChild(el); row.appendChild(b);
        el._nowBtn = b;
        try { new MutationObserver(function() { b.disabled = el.disabled; }).observe(el, { attributes: true, attributeFilter: ['disabled'] }); } catch (e) {}
    });
    ['precond_datetime', 'test_datetime', 'soak_time', 'precond_ok'].forEach(function(id) {
        var el = document.getElementById(id);
        if (!el || el._derivedHook) return;
        el._derivedHook = true;
        el.addEventListener('change', cascadeDerivedRefresh);
    });
    var soak = document.getElementById('soak_time');
    // Teclear a mano el reposo lo "adueña": el cálculo ya no lo vuelve a escribir.
    if (soak && !soak._manualHook) { soak._manualHook = true; soak.addEventListener('input', function(e) { if (e.isTrusted) soak.removeAttribute('data-auto'); }); }
}

// ======================================================================
// STALLED VEHICLE ALERTS
// ======================================================================
// ======================================================================
// PLAN HISTORY VIEWER
// ======================================================================

// ======================================================================
// SOAK TIMER — Countdown de preacondicionamiento con notificaciones
// ======================================================================

var _soakTimer = { interval: null, endTime: null, totalMs: 0, running: false, chimeInterval: null };
var _soakOrigTitle = document.title;

function soakUpdateTabTitle() {
    if (!_soakTimer.running) { document.title = _soakOrigTitle; soakUpdateBadge(false); return; }
    var remaining = _soakTimer.endTime - Date.now();
    if (remaining <= 0) { document.title = _soakOrigTitle; return; }
    var h = Math.floor(remaining / 3600000);
    var m = Math.floor((remaining % 3600000) / 60000);
    document.title = 'SOAK: ' + h + 'h ' + m + 'm — KIA EmLab';
    soakUpdateBadge(true, h + 'h ' + m + 'm');
}

function soakUpdateBadge(show, text) {
    var badge = document.getElementById('soak-floating-badge');
    if (!badge) return;
    if (show) {
        badge.style.display = 'flex';
        badge.querySelector('.soak-badge-text').textContent = text || '';
    } else {
        badge.style.display = 'none';
    }
}

function soakPlayChime() {
    try {
        var ctx = new (window.AudioContext || window.webkitAudioContext)();
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.connect(gain); gain.connect(ctx.destination);
        osc.frequency.value = 880; osc.type = 'sine';
        gain.gain.setValueAtTime(0.15, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.8);
        osc.start(ctx.currentTime); osc.stop(ctx.currentTime + 0.8);
        // Second tone
        var osc2 = ctx.createOscillator();
        var gain2 = ctx.createGain();
        osc2.connect(gain2); gain2.connect(ctx.destination);
        osc2.frequency.value = 1320; osc2.type = 'sine';
        gain2.gain.setValueAtTime(0.12, ctx.currentTime + 0.3);
        gain2.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 1.1);
        osc2.start(ctx.currentTime + 0.3); osc2.stop(ctx.currentTime + 1.1);
    } catch(e) {}
}

function soakTimerStart() {
    if (_soakTimer.running) return;

    // Request notification permission on first start
    if ('Notification' in window && Notification.permission === 'default') {
        Notification.requestPermission();
    }

    var hours = parseFloat(document.getElementById('soak_timer_hours').value) || TP_SOAK_MIN_H;
    var now = Date.now();

    // If paused (endTime exists and is in the future), resume
    if (_soakTimer.endTime && _soakTimer.endTime > now) {
        // Resume from where we left off
    } else {
        // Fresh start
        _soakTimer.totalMs = hours * 3600 * 1000;
        _soakTimer.endTime = now + _soakTimer.totalMs;
    }

    _soakTimer.running = true;
    document.getElementById('soak_timer_btn_start').style.display = 'none';
    document.getElementById('soak_timer_btn_stop').style.display = '';

    // Save to localStorage so timer persists across page reloads.
    // v15.9: persistir también el vehículo dueño — el timer es un singleton global y sin
    // esto cualquier vehículo "heredaba" el soak ajeno (getNextStep) y el modal de fin
    // no sabía de qué VIN era.
    var _soakVeh = (typeof activeVehicleId !== 'undefined' && typeof db !== 'undefined' && db.vehicles)
        ? db.vehicles.find(function(v) { return v.id == activeVehicleId; }) : null;
    localStorage.setItem('kia_soak_timer', JSON.stringify({
        endTime: _soakTimer.endTime,
        totalMs: _soakTimer.totalMs,
        vehicleId: _soakVeh ? _soakVeh.id : (typeof activeVehicleId !== 'undefined' ? activeVehicleId : null),
        vin: _soakVeh ? (_soakVeh.vin || '') : ''
    }));

    if (typeof fbPostSoakStarted === 'function') fbPostSoakStarted(typeof activeVehicleId !== 'undefined' ? activeVehicleId : '', hours);
    _soakTimer.interval = setInterval(soakTimerTick, 1000);
    soakTimerTick();
}

function soakTimerStop() {
    _soakTimer.running = false;
    if (_soakTimer.interval) { clearInterval(_soakTimer.interval); _soakTimer.interval = null; }
    if (_soakTimer.chimeInterval) { clearInterval(_soakTimer.chimeInterval); _soakTimer.chimeInterval = null; }
    document.getElementById('soak_timer_btn_start').style.display = '';
    document.getElementById('soak_timer_btn_stop').style.display = 'none';
    document.getElementById('soak_timer_status').textContent = 'Pausado';
    document.getElementById('soak_timer_status').style.color = tokenColor('--warn-text');
    document.title = _soakOrigTitle;
    soakUpdateBadge(false);
}

function soakTimerReset() {
    _soakTimer.running = false;
    if (_soakTimer.interval) { clearInterval(_soakTimer.interval); _soakTimer.interval = null; }
    if (_soakTimer.chimeInterval) { clearInterval(_soakTimer.chimeInterval); _soakTimer.chimeInterval = null; }
    _soakTimer.endTime = null;
    _soakTimer.totalMs = 0;
    localStorage.removeItem('kia_soak_timer');
    document.title = _soakOrigTitle;
    soakUpdateBadge(false);

    document.getElementById('soak_timer_display').textContent = '00:00:00';
    document.getElementById('soak_timer_display').style.color = '#64748b';
    document.getElementById('soak_timer_status').textContent = 'Sin iniciar';
    document.getElementById('soak_timer_status').style.color = '#64748b';
    document.getElementById('soak_timer_bar').style.transform = 'scaleX(0)';
    document.getElementById('soak_timer_bar').style.background = tokenColor('--ok-fill');
    document.getElementById('soak_timer_eta').textContent = '';
    document.getElementById('soak_timer_btn_start').style.display = '';
    document.getElementById('soak_timer_btn_stop').style.display = 'none';
}

function soakTimerTick() {
    var now = Date.now();
    var remaining = _soakTimer.endTime - now;

    if (remaining <= 0) {
        // Timer completed
        clearInterval(_soakTimer.interval);
        _soakTimer.interval = null;
        _soakTimer.running = false;
        // [2.15.0] De qué vehículo era: solo vive en la clave guardada, que se borra aquí.
        var _soakDoneOf = null;
        try { _soakDoneOf = JSON.parse(localStorage.getItem('kia_soak_timer') || 'null'); } catch (e) {}
        localStorage.removeItem('kia_soak_timer');

        document.getElementById('soak_timer_display').textContent = '00:00:00';
        document.getElementById('soak_timer_display').style.color = tokenColor('--ok-text');
        document.getElementById('soak_timer_status').textContent = 'SOAK COMPLETADO - Listo para prueba';
        document.getElementById('soak_timer_status').style.color = tokenColor('--ok-text');
        document.getElementById('soak_timer_bar').style.transform = 'scaleX(1)';
        document.getElementById('soak_timer_bar').style.background = tokenColor('--ok-fill');
        document.getElementById('soak_timer_btn_start').style.display = '';
        document.getElementById('soak_timer_btn_stop').style.display = 'none';

        // Auto-fill soak time field
        // [3.39.0] Solo en SU vehículo y si no hay fecha de preacondicionamiento (con fechas el
        // reposo se calcula). Antes escribía en el vehículo que estuviera abierto, fuera cual fuera.
        var soakField = document.getElementById('soak_time');
        if (soakField && _soakDoneOf && _soakDoneOf.vehicleId == activeVehicleId &&
            !(document.getElementById('precond_datetime') || {}).value) soakField.value = (_soakTimer.totalMs / 3600000).toFixed(1);

        // [2.15.0] Entra al canal de avisos de relevo (centro de notificaciones, con "Abrir").
        if (typeof handoffSoakDone === 'function') { try { handoffSoakDone(_soakDoneOf && _soakDoneOf.vehicleId, _soakDoneOf && _soakDoneOf.vin); } catch (e) {} }

        // Browser notification
        if ('Notification' in window && Notification.permission === 'granted') {
            new Notification('KIA EmLab - Soak Completado', {
                body: 'El tiempo de reposo ha terminado. El vehículo está listo para prueba.',
                icon: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text y=".9em" font-size="90">✅</text></svg>'
            });
        }

        // Audio chime + vibration
        soakPlayChime();
        if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
        // Repeat chime every 30s for 5 minutes
        var chimeCount = 0;
        _soakTimer.chimeInterval = setInterval(function() {
            chimeCount++;
            soakPlayChime();
            if (navigator.vibrate) navigator.vibrate(200);
            if (chimeCount >= 10) { clearInterval(_soakTimer.chimeInterval); _soakTimer.chimeInterval = null; }
        }, 30000);

        // Restore tab title + update badge
        document.title = 'SOAK LISTO — KIA EmLab';
        soakUpdateBadge(true, 'LISTO');
        setTimeout(function(){ document.title = _soakOrigTitle; soakUpdateBadge(false); }, 300000);

        showToast('Soak completado: el vehículo ya está listo para la prueba.', 'success');

        // [V7-D3] Show soak complete modal with action
        v7ShowSoakCompleteModal();
        return;
    }

    // Update display
    var h = Math.floor(remaining / 3600000);
    var m = Math.floor((remaining % 3600000) / 60000);
    var s = Math.floor((remaining % 60000) / 1000);
    var display = String(h).padStart(2,'0') + ':' + String(m).padStart(2,'0') + ':' + String(s).padStart(2,'0');

    var pct = _soakTimer.totalMs > 0 ? ((1 - remaining / _soakTimer.totalMs) * 100) : 0;
    var isLow = remaining < 3600000; // less than 1 hour
    var barColor = isLow ? tokenColor('--warn-fill') : tokenColor('--info-fill');
    var textColor = isLow ? tokenColor('--warn-text') : tokenColor('--info-text');

    document.getElementById('soak_timer_display').textContent = display;
    document.getElementById('soak_timer_display').style.color = textColor;
    document.getElementById('soak_timer_status').textContent = 'En curso...';
    document.getElementById('soak_timer_status').style.color = textColor;
    document.getElementById('soak_timer_bar').style.transform = 'scaleX(' + (pct / 100).toFixed(4) + ')';
    document.getElementById('soak_timer_bar').style.background = barColor;

    var eta = new Date(_soakTimer.endTime);
    document.getElementById('soak_timer_eta').textContent = 'Listo a las ' + eta.toLocaleTimeString('es-MX', {hour:'2-digit',minute:'2-digit'}) + ' del ' + eta.toLocaleDateString('es-MX', {day:'numeric',month:'short'});

    // Update tab title + floating badge (every tick for responsiveness)
    if (s === 0) soakUpdateTabTitle(); // Once per minute at :00 seconds
    if (!window._soakBadgeInit) { soakUpdateTabTitle(); window._soakBadgeInit = true; }
}

function soakTimerRestore() {
    var saved = localStorage.getItem('kia_soak_timer');
    if (!saved) return;
    try {
        var data = JSON.parse(saved);
        if (data.endTime > Date.now()) {
            _soakTimer.endTime = data.endTime;
            _soakTimer.totalMs = data.totalMs;
            soakTimerStart();
        } else {
            // Timer already expired while page was closed
            localStorage.removeItem('kia_soak_timer');
            document.getElementById('soak_timer_display').textContent = '00:00:00';
            document.getElementById('soak_timer_display').style.color = tokenColor('--ok-text');
            document.getElementById('soak_timer_status').textContent = 'SOAK COMPLETADO (termino mientras la app estaba cerrada)';
            document.getElementById('soak_timer_status').style.color = tokenColor('--ok-text');
            document.getElementById('soak_timer_bar').style.transform = 'scaleX(1)';
        }
    } catch(e) { localStorage.removeItem('kia_soak_timer'); }
}


// ╔══════════════════════════════════════════════════════════════════════╗
// ║  [B1] KANBAN QUEUE — Visual vehicle pipeline                       ║
// ╚══════════════════════════════════════════════════════════════════════╝

var _kanbanFilters = { search: '', sort: 'newest', operator: '' };
var _kanbanDebouncedRender = debounce(renderKanban, 250);

function kanbanApplyFilters(vehicles) {
    var f = _kanbanFilters;
    var filtered = vehicles;
    // Search filter
    if (f.search) {
        var q = f.search.toLowerCase();
        filtered = filtered.filter(function(v) {
            var vin = (v.vin || '').toLowerCase();
            var modelo = ((v.config || {})['Modelo'] || '').toLowerCase();
            var purpose = (v.purpose || '').toLowerCase();
            var op = ((v.testData || {}).operator || '').toLowerCase();
            return vin.includes(q) || modelo.includes(q) || purpose.includes(q) || op.includes(q);
        });
    }
    // Operator filter
    if (f.operator) {
        filtered = filtered.filter(function(v) { return (v.testData || {}).operator === f.operator; });
    }
    // Sort
    filtered.sort(function(a, b) {
        var tsA = a.timeline && a.timeline.length > 0 ? new Date(a.timeline[a.timeline.length-1].timestamp).getTime() : 0;
        var tsB = b.timeline && b.timeline.length > 0 ? new Date(b.timeline[b.timeline.length-1].timestamp).getTime() : 0;
        if (f.sort === 'newest') return tsB - tsA;
        if (f.sort === 'oldest') return tsA - tsB;
        if (f.sort === 'model') return ((a.config||{})['Modelo']||'').localeCompare(((b.config||{})['Modelo']||''));
        if (f.sort === 'operator') return ((a.testData||{}).operator||'').localeCompare(((b.testData||{}).operator||''));
        return 0;
    });
    return filtered;
}

function renderKanban() {
    var el = document.getElementById('kanban-board');
    if (!el) return;

    var vehicles = db.vehicles || [];
    var columns = [
        { key: 'registered',       label: 'Registrado',       color: tokenColor('--info-fill'), icon: '📝' },
        { key: 'in-progress',      label: 'En Progreso',      color: tokenColor('--warn-fill'), icon: '🔧' },
        { key: 'testing',          label: 'En Prueba',        color: '#8b5cf6', icon: '🧪' },
        { key: 'ready-release',    label: 'Listo p/ Liberar', color: tokenColor('--ok-fill'), icon: '✅' },
        { key: 'pending-approval', label: 'Pend. Aprobación', color: '#7c3aed', icon: '⏳' }
    ];

    // Soak timer info
    var soakData = null;
    try {
        var raw = localStorage.getItem('kia_soak_timer');
        if (raw) soakData = JSON.parse(raw);
    } catch(e) {}

    // Collect unique operators for filter
    var allOps = {};
    vehicles.forEach(function(v) { var op = (v.testData || {}).operator; if (op) allOps[op] = true; });
    var opList = Object.keys(allOps).sort();

    var precondCount = vehicles.filter(function(v) { return v.status === 'registered' || v.status === 'in-progress'; }).length;
    var _kanbanCompact = getViewMode('kanban') === 'compact';
    var html = '<div style="display:flex;gap: var(--space-sm);margin-bottom: var(--space-md);align-items:center;flex-wrap:wrap;">';
    html += '<h3 style="margin:0;font-size:16px;">Cola de Vehículos</h3>';
    var totalActive = vehicles.filter(function(v){ return vehicleIsLive(v); }).length;
    html += '<span style="font-size: var(--fs-sm);color:var(--muted);">' + totalActive + ' activos</span>';
    html += '<span style="margin-left:auto;">' + renderViewModeToggle('kanban', true) + '</span>';
    if (precondCount > 0) {
        html += '<button onclick="renderPrecondBatchView()" style="background:var(--warn-fill);color:#fff;border:none;padding: var(--space-sm) var(--space-md);border-radius: var(--radius-xl);font-size: var(--fs-sm);font-weight:700;cursor:pointer;">📋 Precond Lote (' + precondCount + ')</button>';
    }
    html += '</div>';

    // Search + Sort + Filter bar
    html += '<div style="display:flex;gap: var(--space-sm);margin-bottom: var(--space-md);flex-wrap:wrap;align-items:center;">';
    html += '<input type="text" aria-label="Buscar VIN, modelo u operador" placeholder="Buscar VIN, modelo, operador..." value="' + (_kanbanFilters.search || '') + '" oninput="_kanbanFilters.search=this.value;_kanbanDebouncedRender();" style="flex:1 1 140px;min-width:0;padding: var(--space-sm) var(--space-md);border:1px solid var(--border);border-radius: var(--radius-lg);font-size:13px;">';
    html += '<select aria-label="Ordenar por" data-chips onchange="_kanbanFilters.sort=this.value;renderKanban();" style="padding: var(--space-sm) var(--space-sm);border:1px solid var(--border);border-radius: var(--radius-lg);font-size: var(--fs-base);background:#fff;">';
    html += '<option value="newest"' + (_kanbanFilters.sort==='newest'?' selected':'') + '>Más reciente</option>';
    html += '<option value="oldest"' + (_kanbanFilters.sort==='oldest'?' selected':'') + '>Más antiguo</option>';
    html += '<option value="model"' + (_kanbanFilters.sort==='model'?' selected':'') + '>Modelo</option>';
    html += '<option value="operator"' + (_kanbanFilters.sort==='operator'?' selected':'') + '>Operador</option>';
    html += '</select>';
    if (opList.length > 0) {
        html += '<select aria-label="Operador" data-chips onchange="_kanbanFilters.operator=this.value;renderKanban();" style="padding: var(--space-sm) var(--space-sm);border:1px solid var(--border);border-radius: var(--radius-lg);font-size: var(--fs-base);background:#fff;">';
        html += '<option value="">Todos</option>';
        opList.forEach(function(op) {
            html += '<option value="' + op + '"' + (_kanbanFilters.operator===op?' selected':'') + '>' + op + '</option>';
        });
        html += '</select>';
    }
    if (_kanbanFilters.search || _kanbanFilters.operator) {
        html += '<button onclick="_kanbanFilters.search=\'\';_kanbanFilters.operator=\'\';renderKanban();" style="background:var(--surface-alt);border:1px solid var(--border);border-radius: var(--radius-lg);padding: var(--space-sm) var(--space-md);font-size: var(--fs-sm);cursor:pointer;">✕ Limpiar</button>';
    }
    html += '</div>';

    // Apply filters to all non-archived vehicles
    var filteredVehicles = kanbanApplyFilters(vehicles);

    html += '<div class="' + (_kanbanCompact ? 'list-compact' : '') + '" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap: var(--space-sm);align-items:start;">';

    columns.forEach(function(col) {
        var colVehicles = filteredVehicles.filter(function(v) { return v.status === col.key; });

        html += '<div style="background:var(--surface-alt);border-radius: var(--radius-xl);padding: var(--space-md);border-top:3px solid ' + col.color + ';min-height:120px;">';
        // Header
        html += '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom: var(--space-sm);">';
        html += '<span style="font-weight:700;font-size:12px;color:var(--text);">' + col.icon + ' ' + col.label + '</span>';
        html += '<span style="font-size: var(--fs-sm);padding: var(--space-2xs) var(--space-sm);border-radius: var(--radius-xl);background:' + col.color + '20;color:' + col.color + ';font-weight:700;">' + colVehicles.length + '</span>';
        html += '</div>';

        if (colVehicles.length === 0) {
            html += '<div style="text-align:center;padding: var(--space-lg);color:var(--muted);font-size: var(--fs-xs);">Sin vehículos</div>';
        } else {
            colVehicles.forEach(function(v) {
                var td = v.testData || {};
                var timeSince = '';
                if (v.timeline && v.timeline.length > 0) {
                    var lastTs = v.timeline[v.timeline.length - 1].timestamp;
                    var hrs = Math.round((Date.now() - new Date(lastTs).getTime()) / (1000 * 60 * 60));
                    timeSince = hrs < 1 ? '<1h' : hrs < 24 ? hrs + 'h' : Math.floor(hrs / 24) + 'd';
                }

                var shortVin = escapeHtml((v.vin || '?').slice(-8));
                var fullVin = v.vin || '';
                var cfg = v.config || {};
                var modelo = escapeHtml(cfg['Modelo'] || '');
                var motor = escapeHtml(cfg['ENGINE CAPACITY'] || '');
                var regulacion = escapeHtml(cfg['EMISSION REGULATION'] || '');

                // Purpose color for left border
                var purposeBorder = '#e2e8f0';
                if (v.purpose) {
                    if (v.purpose.includes('COP') && v.purpose.includes('Emision')) purposeBorder = tokenColor('--info-fill');
                    else if (v.purpose.includes('COP') && v.purpose.includes('OBD')) purposeBorder = '#8b5cf6';
                    else if (v.purpose.includes('EO')) purposeBorder = tokenColor('--warn-fill');
                    else if (v.purpose.includes('ND')) purposeBorder = tokenColor('--ok-fill');
                    else if (v.purpose.includes('Correlacion') || v.purpose.includes('Investigacion') || v.purpose === 'Training') purposeBorder = '#64748b';
                    else purposeBorder = '#0ea5e9';
                }

                html += '<div class="anim-card-hover" style="background:#fff;border-radius: var(--radius-xl);padding: var(--space-sm) var(--space-md);margin-bottom: var(--space-sm);border:1px solid var(--border);border-left:4px solid ' + purposeBorder + ';box-shadow:0 1px 2px rgba(0,0,0,0.04);cursor:pointer;" onclick="kanbanGoVehicle(' + v.id + ',\'' + v.status + '\')">';
                // VIN + copy + time
                html += '<div style="display:flex;justify-content:space-between;align-items:center;">';
                html += '<span style="display:flex;align-items:center;gap: var(--space-xs);">';
                html += '<span style="font-family:monospace;font-size: var(--fs-sm);font-weight:700;color:var(--text);">...' + shortVin + '</span>';
                html += '<button onclick="event.stopPropagation();copyToClipboard(\'' + fullVin.replace(/'/g,"\\'") + '\', this)" style="background:none;border:none;cursor:pointer;font-size: var(--fs-sm);padding:0 2px;" title="Copiar VIN">📋</button>';
                if (v.adhoc) html += '<span class="offplan-badge" title="Prueba fuera del plan semanal — no cuenta para la cobertura">Fuera de Plan</span>';
                html += '</span>';
                if (timeSince) html += '<span style="font-size: var(--fs-xs);color:var(--muted);" title="Tiempo en este estado">' + timeSince + '</span>';
                html += '</div>';
                // Config labels
                if (modelo) {
                    html += '<div style="font-size: var(--fs-xs);font-weight:600;color:var(--text);margin-top: var(--space-2xs);">' + modelo + '</div>';
                }
                html += '<div class="compact-hide" style="display:flex;gap: var(--space-xs);margin-top: var(--space-2xs);flex-wrap:wrap;">';
                if (motor) html += '<span style="font-size: var(--fs-xs);padding: var(--space-2xs) var(--space-xs);border-radius: var(--radius-md);background:#dbeafe;color:#1d4ed8;border:1px solid #bfdbfe;">' + motor + '</span>';
                if (regulacion) html += '<span style="font-size: var(--fs-xs);padding: var(--space-2xs) var(--space-xs);border-radius: var(--radius-md);background:#fef3c7;color:#92400e;border:1px solid #fde68a;">' + regulacion + '</span>';
                html += '</div>';
                // Purpose badge
                html += '<div class="compact-hide" style="display:flex;gap: var(--space-xs);margin-top: var(--space-xs);flex-wrap:wrap;">';
                if (v.purpose) {
                    var pColor = v.purpose.includes('COP') ? '#0ea5e9' : v.purpose.includes('EO') ? '#f97316' : '#8b5cf6';
                    html += '<span style="font-size: var(--fs-xs);padding: var(--space-2xs) var(--space-xs);border-radius: var(--radius-md);background:' + pColor + '15;color:' + pColor + ';border:1px solid ' + pColor + '30;">' + v.purpose + '</span>';
                }
                // Operator
                if (td.operator) {
                    html += '<span style="font-size: var(--fs-xs);padding: var(--space-2xs) var(--space-xs);border-radius: var(--radius-md);background:var(--surface-alt);color:var(--muted);">' + td.operator + '</span>';
                }
                html += '</div>';

                // Soak indicator if applicable
                if (col.key === 'in-progress' && soakData && soakData.endTime) {
                    var remaining = soakData.endTime - Date.now();
                    if (remaining > 0) {
                        var hrs = Math.floor(remaining / (1000 * 60 * 60));
                        var mins = Math.floor((remaining % (1000 * 60 * 60)) / (1000 * 60));
                        html += '<div class="compact-hide" style="margin-top: var(--space-xs);font-size: var(--fs-xs);padding: var(--space-2xs) var(--space-sm);border-radius: var(--radius-md);background:#fef3c7;color:#92400e;border:1px solid #fde68a;">Soak: ' + hrs + 'h ' + mins + 'm restantes</div>';
                    }
                }
                html += '</div>';
            });
        }
        html += '</div>';
    });

    html += '</div>';

    // Summary metrics below
    var archived = vehicles.filter(function(v){ return v.status === 'archived'; }).length;
    html += '<div style="display:flex;gap: var(--space-md);margin-top: var(--space-md);flex-wrap:wrap;">';
    html += '<div style="padding: var(--space-sm) var(--space-lg);border-radius: var(--radius-xl);background:var(--surface-alt);font-size: var(--fs-sm);"><strong style="color:var(--text);">' + archived + '</strong> <span style="color:var(--muted);">archivados</span></div>';
    html += '<div style="padding: var(--space-sm) var(--space-lg);border-radius: var(--radius-xl);background:var(--surface-alt);font-size: var(--fs-sm);"><strong style="color:var(--text);">' + vehicles.length + '</strong> <span style="color:var(--muted);">total historico</span></div>';
    html += '</div>';

    el.innerHTML = html;
    if (typeof a11yClickables === 'function') a11yClickables(el);

    // [R5-M4] Stagger kanban cards
    if (typeof animateStaggerChildren === 'function') {
        el.querySelectorAll('[style*="min-width:160px"]').forEach(function(col) {
            animateStaggerChildren(col, '.anim-card-hover', 40);
        });
    }
}

// ======================================================================
// [M11b] CHECKLIST PREACONDICIONAMIENTO EN LOTE
// ======================================================================

function renderPrecondBatchView() {
    var el = document.getElementById('kanban-board');
    if (!el) return;

    var vehicles = (db.vehicles || []).filter(function(v) {
        return v.status === 'registered' || v.status === 'in-progress';
    });

    if (vehicles.length === 0) {
        showToast('No hay vehículos en preacondicionamiento', 'info');
        return;
    }

    // Soak timer data
    var soakData = null;
    try { var raw = localStorage.getItem('kia_soak_timer'); if (raw) soakData = JSON.parse(raw); } catch(e) {}

    var html = '<div style="display:flex;gap: var(--space-sm);margin-bottom: var(--space-md);align-items:center;flex-wrap:wrap;">';
    html += '<button onclick="renderKanban()" style="background:#334155;color:#f8fafc;border:none;padding: var(--space-sm) var(--space-md);border-radius: var(--radius-xl);font-size: var(--fs-sm);cursor:pointer;">← Kanban</button>';
    html += '<h3 style="margin:0;font-size:16px;">📋 Preacondicionamiento en Lote</h3>';
    html += '<span style="font-size: var(--fs-sm);color:var(--muted);">' + vehicles.length + ' vehiculos</span>';
    html += '</div>';

    // Batch actions
    html += '<div style="display:flex;gap: var(--space-sm);margin-bottom: var(--space-md);flex-wrap:wrap;">';
    html += '<button onclick="batchScheduleTests()" style="background:var(--ok-fill);color:#fff;border:none;padding: var(--space-sm) var(--space-lg);border-radius: var(--radius-xl);font-size: var(--fs-sm);font-weight:700;cursor:pointer;">🗓 Programar Tests (seleccionados)</button>';
    html += '</div>';

    // Table header
    html += '<div style="overflow-x:auto;">';
    html += '<table style="width:100%;border-collapse:collapse;font-size: var(--fs-sm);">';
    html += '<thead><tr style="background:var(--surface-alt);text-align:left;">';
    html += '<th style="padding: var(--space-sm) var(--space-sm);border-bottom:2px solid var(--border);width:30px;"><input type="checkbox" id="batch-select-all" onchange="batchToggleAll(this.checked)" style="accent-color:var(--warn-text);"></th>';
    html += '<th style="padding: var(--space-sm) var(--space-sm);border-bottom:2px solid var(--border);">VIN</th>';
    html += '<th style="padding: var(--space-sm) var(--space-sm);border-bottom:2px solid var(--border);">Modelo</th>';
    html += '<th style="padding: var(--space-sm) var(--space-sm);border-bottom:2px solid var(--border);">Status</th>';
    html += '<th style="padding: var(--space-sm) var(--space-sm);border-bottom:2px solid var(--border);">Precond</th>';
    html += '<th style="padding: var(--space-sm) var(--space-sm);border-bottom:2px solid var(--border);">Soak</th>';
    html += '<th style="padding: var(--space-sm) var(--space-sm);border-bottom:2px solid var(--border);">Acciones</th>';
    html += '</tr></thead><tbody>';

    vehicles.forEach(function(v) {
        var td = v.testData || {};
        var p = td.preconditioning || {};
        var isEm = typeof isEmissionsPurpose === 'function' ? isEmissionsPurpose(v.purpose) : true;

        // Precond completeness
        var precondFields = isEm ? [p.datetime, p.responsible, p.cycle, p.ok] : [td.simple?.operator, td.simple?.datetime];
        var filled = precondFields.filter(function(f) { return f && f !== ''; }).length;
        var total = precondFields.length;
        var precondPct = Math.round((filled / total) * 100);
        var precondOk = isEm ? (_precondIsOk(p.ok)) : (filled === total);

        // Soak status
        var soakStatus = '—';
        var soakColor = '#94a3b8';
        if (soakData && soakData.endTime) {
            var remaining = soakData.endTime - Date.now();
            if (remaining > 0) {
                var hrs = Math.floor(remaining / 3600000);
                var mins = Math.floor((remaining % 3600000) / 60000);
                soakStatus = hrs + 'h ' + mins + 'm';
                soakColor = tokenColor('--warn-fill');
            } else {
                soakStatus = 'Listo';
                soakColor = tokenColor('--ok-fill');
            }
        } else if (p.soakTimeH) {
            soakStatus = p.soakTimeH + 'h (manual)';
            soakColor = '#8b5cf6';
        }

        var model = '';
        if (v.config && v.config['Modelo']) model = v.config['Modelo'];
        else if (v.configCode) model = v.configCode.split(' ').slice(0, 2).join(' ');

        var statusLabel = CONFIG.statusLabels[v.status] || v.status;
        var statusColor = v.status === 'registered' ? tokenColor('--info-fill') : tokenColor('--warn-fill');

        var barColor = precondPct === 100 ? tokenColor('--ok-fill') : precondPct >= 50 ? tokenColor('--warn-fill') : tokenColor('--danger-fill');

        html += '<tr style="border-bottom:1px solid var(--border);" data-vid="' + v.id + '">';
        html += '<td style="padding: var(--space-sm) var(--space-sm);"><input type="checkbox" class="batch-check" value="' + v.id + '" style="accent-color:var(--warn-text);"></td>';
        html += '<td style="padding: var(--space-sm) var(--space-sm);font-weight:600;font-family:monospace;font-size: var(--fs-xs);">' + (v.vin || '').slice(-6) + '</td>';
        html += '<td style="padding: var(--space-sm) var(--space-sm);max-width:120px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="' + (v.configCode || '') + '">' + model + '</td>';
        html += '<td style="padding: var(--space-sm) var(--space-sm);"><span style="font-size: var(--fs-xs);padding: var(--space-2xs) var(--space-sm);border-radius: var(--radius-md);background:' + statusColor + '15;color:' + statusColor + ';border:1px solid ' + statusColor + '30;">' + statusLabel + '</span></td>';
        html += '<td style="padding: var(--space-sm) var(--space-sm);">';
        html += '<div style="display:flex;align-items:center;gap: var(--space-xs);">';
        html += '<div style="width:50px;height:6px;background:var(--surface-alt);border-radius: var(--radius-md);overflow:hidden;"><div style="width:' + precondPct + '%;height:100%;background:' + barColor + ';border-radius: var(--radius-md);"></div></div>';
        html += '<span style="font-size: var(--fs-xs);color:' + barColor + ';">' + filled + '/' + total + '</span>';
        if (precondOk) html += ' <span style="font-size: var(--fs-xs);">✅</span>';
        html += '</div></td>';
        html += '<td style="padding: var(--space-sm) var(--space-sm);"><span style="font-size: var(--fs-xs);color:' + soakColor + ';">' + soakStatus + '</span></td>';
        html += '<td style="padding: var(--space-sm) var(--space-sm);">';
        if (precondOk) {
            html += '<button onclick="batchAdvanceToTesting(\'' + v.id + '\')" style="background:var(--ok-fill);color:#fff;border:none;padding: var(--space-xs) var(--space-md);border-radius: var(--radius-lg);font-size: var(--fs-sm);font-weight:700;cursor:pointer;" title="Avanzar a Testing">→ Testing</button>';
        } else {
            html += '<button onclick="kanbanGoVehicle(\'' + v.id + '\',\'' + v.status + '\')" style="background:var(--info-fill);color:#fff;border:none;padding: var(--space-xs) var(--space-md);border-radius: var(--radius-lg);font-size: var(--fs-sm);cursor:pointer;" title="Editar vehículo">Editar</button>';
        }
        html += '</td></tr>';
    });

    html += '</tbody></table></div>';
    el.innerHTML = html;
    if (typeof a11yClickables === 'function') a11yClickables(el);
}

function batchToggleAll(checked) {
    document.querySelectorAll('.batch-check').forEach(function(cb) { cb.checked = checked; });
}

function batchAdvanceToTesting(vehicleId) {
    var vehicle = db.vehicles.find(function(v) { return v.id == vehicleId; });
    if (!vehicle) return;

    vehicle.status = 'testing';
    vehicle.timeline = vehicle.timeline || [];
    vehicle.timeline.push({
        timestamp: new Date().toISOString(),
        user: vehicle.testData?.operator || vehicle.testData?.testResponsible || 'Sistema',
        action: 'Auto-avance lote a: En Prueba',
        data: { status: 'testing', batchAdvance: true }
    });

    // Auto-fill test datetime
    if (vehicle.testData && !vehicle.testData.testDatetime) {
        var tomorrow = new Date();
        tomorrow.setDate(tomorrow.getDate() + 1);
        if (tomorrow.getDay() === 0) tomorrow.setDate(tomorrow.getDate() + 1);
        if (tomorrow.getDay() === 6) tomorrow.setDate(tomorrow.getDate() + 2);
        vehicle.testData.testDatetime = localDateStr(tomorrow) + 'T08:00';
    }

    saveDB();
    renderPrecondBatchView();
    showToast('VIN ...' + (vehicle.vin || '').slice(-6) + ' avanzado a Testing', 'success');
}

function batchScheduleTests() {
    var checked = document.querySelectorAll('.batch-check:checked');
    if (checked.length === 0) { showToast('Selecciona al menos un vehículo', 'warning'); return; }

    var ids = [];
    checked.forEach(function(cb) { ids.push(cb.value); });

    // Schedule sequentially: 8:00, 10:00, 12:00, 14:00...
    var baseDate = new Date();
    baseDate.setDate(baseDate.getDate() + 1);
    if (baseDate.getDay() === 0) baseDate.setDate(baseDate.getDate() + 1);
    if (baseDate.getDay() === 6) baseDate.setDate(baseDate.getDate() + 2);

    var advancedCount = 0;
    ids.forEach(function(id, idx) {
        var vehicle = db.vehicles.find(function(v) { return v.id == id; });
        if (!vehicle) return;

        var p = vehicle.testData?.preconditioning || {};
        var precondOk = _precondIsOk(p.ok);
        if (!precondOk) return; // Only advance precond-complete vehicles

        var hour = 8 + (idx * 2); // 8, 10, 12, 14...
        var dateStr = localDateStr(baseDate) + 'T' + String(hour).padStart(2, '0') + ':00';

        vehicle.status = 'testing';
        vehicle.testData = vehicle.testData || {};
        vehicle.testData.testDatetime = dateStr;
        vehicle.timeline = vehicle.timeline || [];
        vehicle.timeline.push({
            timestamp: new Date().toISOString(),
            user: 'Sistema',
            action: 'Programado en lote: Testing ' + dateStr,
            data: { status: 'testing', batchSchedule: true, scheduledTime: dateStr }
        });
        advancedCount++;
    });

    if (advancedCount > 0) {
        saveDB();
        renderPrecondBatchView();
        showToast(advancedCount + ' vehículos pasaron a prueba', 'success');
    } else {
        showToast('Ninguno de los vehículos seleccionados tiene el preacondicionamiento completo.', 'warning');
    }
}

function kanbanGoVehicle(vehicleId, status) {
    var v = db.vehicles.find(function(x) { return x.id == vehicleId; });
    if (!v) return;

    if (status === 'ready-release') {
        // Go to release tab
        document.querySelectorAll('.tab').forEach(function(t){ t.classList.remove('active'); });
        document.querySelectorAll('.tab-panel').forEach(function(p){ p.classList.remove('active'); });
        document.querySelector('[data-tab="liberacion"]').classList.add('active');
        document.getElementById('panel-liberacion').classList.add('active');
        var sel = document.getElementById('releaseVehSelect');
        if (sel) { sel.value = vehicleId; sel.dispatchEvent(new Event('change')); }
    } else {
        // Go to operation tab
        document.querySelectorAll('.tab').forEach(function(t){ t.classList.remove('active'); });
        document.querySelectorAll('.tab-panel').forEach(function(p){ p.classList.remove('active'); });
        document.querySelector('[data-tab="seguimiento"]').classList.add('active');
        document.getElementById('panel-seguimiento').classList.add('active');
        var sel = document.getElementById('activeVehSelect');
        if (sel) { sel.value = vehicleId; sel.dispatchEvent(new Event('change')); }
    }
}

// ══════════════════════════════════════════════════════════════════════
// [R5-M3] Smart Forms — Progressive Disclosure & Contextual Intelligence
// ══════════════════════════════════════════════════════════════════════

/**
 * Show/hide accordion sections based on current vehicle status.
 * Locked sections show a visual indicator of when they'll unlock.
 */
function smartFormApplyByStatus(status) {
    var sections = [
        { id: 'acc-recepcion', unlockAt: null },
        { id: 'acc-precond', unlockAt: 'in-progress' },
        { id: 'acc-dyno', unlockAt: 'in-progress' }
    ];
    var statusOrder = ['registered', 'in-progress', 'testing', 'ready-release'];
    var currentIdx = statusOrder.indexOf(status);

    sections.forEach(function(sec) {
        var el = document.getElementById(sec.id);
        if (!el) return;

        // Remove any previous lock state
        el.classList.remove('smart-locked');
        var oldHint = el.querySelector('.smart-lock-hint');
        if (oldHint) oldHint.remove();

        if (!sec.unlockAt) return;

        var unlockIdx = statusOrder.indexOf(sec.unlockAt);
        if (currentIdx >= unlockIdx) return; // unlocked — nothing to do

        // Lock this section
        el.classList.add('smart-locked');
        var hint = document.createElement('div');
        hint.className = 'smart-lock-hint';
        hint.innerHTML = '🔒 Se habilita cuando el vehículo esté «' + ((CONFIG.statusLabels && CONFIG.statusLabels[sec.unlockAt]) || sec.unlockAt) + '».';
        el.appendChild(hint);
    });

    // test-verify-card visibility is managed by updateTestVerificationVisibility()
    updateTestVerificationVisibility();
}

/**
 * Update completion badges on accordion section headers.
 */
function smartFormUpdateBadges() {
    // [v23.4] Un solo indicador por sección: antes había dos (este "N/M" con su propia
    // lista de campos y el de opSectionsRender) y no coincidían. Ahora manda la
    // definición del PDF, leída en vivo.
    var vehicle = activeVehicleId && db.vehicles.find(function(v) { return v.id == activeVehicleId; });
    if (vehicle) opSectionsRender(vehicle, false);
}

/**
 * Suggest smart defaults for common fields based on context.
 */
function smartFormSuggestDefaults(vehicle) {
    if (!vehicle) return;
    var isEm = isEmissionsPurpose(vehicle.purpose);
    if (!isEm) return;

    // [v23.5] Aquí vivían los botones "Ayer 6AM" / "Ahora" del preacondicionamiento.
    // Se quitaron: (1) duplicaban el "Ahora" de cascadeNowButtonsInit y la sugerencia de
    // autoSuggestDates, y los tres se metían en la MISMA fila flex que el campo, que
    // quedaba de 20 px y no se podía abrir en computadora; (2) escribían con
    // `toISOString().slice(0,16)`, que es hora UTC: en México ponían la fecha 6 h adelante.

    // Auto-fill from CSV_CONFIGURATIONS if unique values exist
    if (vehicle.config) {
        var etw = vehicle.config['ETW'] || vehicle.config['etw'];
        var tA = vehicle.config['Target A'] || vehicle.config['targetA'];
        var tB = vehicle.config['Target B'] || vehicle.config['targetB'];
        var tC = vehicle.config['Target C'] || vehicle.config['targetC'];
        var dynoFields = [
            { id: 'etw', val: etw },
            { id: 'tA', val: tA },
            { id: 'tB', val: tB },
            { id: 'tC', val: tC }
        ];
        dynoFields.forEach(function(df) {
            if (!df.val) return;
            var el = document.getElementById(df.id);
            if (el && !el.value) {
                el.value = df.val;
                el.style.color = '#94a3b8';
                el.title = 'Auto-llenado desde configuración';
                el.addEventListener('focus', function handler() {
                    el.style.color = '';
                    el.removeEventListener('focus', handler);
                }, { once: true });
            }
        });
    }

    // Pre-fill from last vehicle with same config (safe fields only)
    var candidates = db.vehicles.filter(function(v) {
        return v.id !== vehicle.id && v.configCode === vehicle.configCode &&
               (v.status === 'archived' || v.status === 'ready-release') && v.testData;
    }).sort(function(a, b) {
        return new Date(b.lastModified || b.registeredAt) - new Date(a.lastModified || a.registeredAt);
    });

    if (candidates.length > 0) {
        var source = candidates[0];
        var td = source.testData || {};
        var p = td.preconditioning || {};
        var tv = td.testVerification || {};

        // Safe fields that rarely change between same-config vehicles
        var safeFields = [
            { id: 'test_fan_mode', val: tv.fanMode },
            { id: 'test_chains', val: tv.chains },
            { id: 'test_slings', val: tv.slings },
            { id: 'test_hood', val: tv.hood },
            { id: 'test_rear_rollers', val: tv.rearRollers },
            { id: 'test_screen', val: tv.screen }
        ];

        var applied = 0;
        safeFields.forEach(function(sf) {
            if (!sf.val) return;
            var el = document.getElementById(sf.id);
            if (el && !el.value) {
                el.value = sf.val;
                applied++;
            }
        });

        if (applied > 0) {
            // Show inline banner instead of modal
            var opContent = document.getElementById('op-content');
            if (opContent && !opContent.querySelector('.smart-copy-banner')) {
                var banner = document.createElement('div');
                banner.className = 'smart-copy-banner';
                var shortVin = '...' + source.vin.slice(-6);
                banner.innerHTML = '<span>Se aplicaron ' + applied + ' campos del último ' +
                    escapeHtml(source.config && source.config.Modelo || 'vehículo') +
                    ' (VIN ' + shortVin + ')</span>' +
                    '<button onclick="this.parentElement.remove()" style="background:none;border:none;color:inherit;cursor:pointer;font-size:14px;padding:0 4px;">✕</button>';
                opContent.insertBefore(banner, opContent.firstChild);
                setTimeout(function() { if (banner.parentNode) banner.remove(); }, 8000);
            }
        }
    }
}

// Hook into loadVehicle to apply smart form features
(function() {
    var _origLoadVehicle = typeof loadVehicle === 'function' ? loadVehicle : null;
    if (!_origLoadVehicle) return;
    loadVehicle = function() {
        _origLoadVehicle.apply(this, arguments);
        // Apply smart features after vehicle loads
        if (activeVehicleId) {
            var vehicle = db.vehicles.find(function(v) { return v.id == activeVehicleId; });
            if (vehicle) {
                var status = document.getElementById('op_status');
                if (status) smartFormApplyByStatus(status.value);
                smartFormSuggestDefaults(vehicle);
                smartFormUpdateBadges();
            }
        }
    };
})();

// Update badges when fields change
(function() {
    var container = document.getElementById('op-content');
    if (container) {
        container.addEventListener('input', debounce(smartFormUpdateBadges, 500));
        container.addEventListener('change', smartFormUpdateBadges);
    }
})();

// ══════════════════════════════════════════════════════════════════════
// [R5-M8] Templates — COP15 Operation Templates
// ══════════════════════════════════════════════════════════════════════

// ======================================================================
// [TOOLTIPS] CASCADE FIELD HELP TOOLTIPS
// ======================================================================

/** Tooltip definitions: { domFieldId: { title, text } } */
var CASCADE_TOOLTIPS = {
    vehiclePurpose: {
        title: 'Prop\u00f3sito de la Prueba',
        text: 'Emisiones = protocolo completo COP15 con preacondicionamiento, dinam\u00f3metro y verificaci\u00f3n. Simple = registro operativo b\u00e1sico sin prueba de emisiones. Determina qu\u00e9 formularios se muestran.'
    },
    vin: {
        title: 'VIN (N\u00famero de Identificaci\u00f3n Vehicular)',
        text: '17 caracteres alfanum\u00e9ricos \u00fanicos. No se permiten las letras I, O ni Q porque se confunden con 1 y 0. Ejemplo: KNDJP3A59K7123456.'
    },
    fuel_levelin: {
        title: 'Nivel de Combustible (Recepci\u00f3n)',
        text: 'Nivel como fracci\u00f3n de la capacidad del tanque: 0 = vac\u00edo, 1/8, 1/4, 1/2, 3/4, 1 = lleno. Se mide visualmente al recibir el veh\u00edculo.'
    },
    fuel_levelpre: {
        title: 'Nivel de Combustible (Preacondicionamiento)',
        text: 'Nivel de combustible en LITROS (no fracci\u00f3n). Diferente a la medici\u00f3n de recepci\u00f3n que usa fracciones del tanque.'
    },
    fuel_typepre: {
        title: 'Tipo de Combustible de Prueba',
        text: 'El combustible debe coincidir con el est\u00e1ndar regulatorio del veh\u00edculo. Cada norma (Euro 6, CARB LEV III, EPA Tier) requiere una composici\u00f3n espec\u00edfica de combustible certificado.'
    },
    battery_soc: {
        title: 'SOC — Estado de Carga de Bater\u00eda',
        text: 'SOC = State of Charge. Porcentaje de carga de la bater\u00eda (0-100%). Aplica para veh\u00edculos h\u00edbridos y el\u00e9ctricos. Se mide con esc\u00e1ner OBD antes de la prueba.'
    },
    tire_pressure_in: {
        title: 'Presi\u00f3n de Llantas (PSI)',
        text: 'Presi\u00f3n en PSI (libras por pulgada cuadrada). Conversi\u00f3n: 1 bar \u2248 14.5 psi, 1 kPa \u2248 0.145 psi. Verificar contra la etiqueta del veh\u00edculo.'
    },
    precond_cycle: {
        title: 'Ciclo de Preacondicionamiento',
        text: 'WLTP = Procedimiento Armonizado Mundial para Veh\u00edculos Ligeros. FTP = Procedimiento Federal de Prueba (fases 1 y 2). NEDC = Nuevo Ciclo Europeo de Conducci\u00f3n. Cada uno define un patr\u00f3n de conducci\u00f3n espec\u00edfico.'
    },
    soak_time: {
        title: 'Tiempo de Reposo (Soak)',
        text: 'Tiempo que el veh\u00edculo permanece en reposo t\u00e9rmico en la c\u00e1mara climatizada antes de la prueba. De 12 a 36 horas: con menos no cumple, y con m\u00e1s hay que preacondicionar de nuevo.'
    },
    precond_ok: {
        title: 'Cumple Preacondicionamiento',
        text: 'Confirmar que el veh\u00edculo cumple TODOS los requisitos: temperatura estabilizada (20-30\u00b0C), tiempo de reposo completado, sin DTCs activos, nivel de combustible correcto.'
    },
    dtc_pending_before: {
        title: 'DTC Pendiente',
        text: 'DTC = C\u00f3digo de Falla Diagn\u00f3stica (Diagnostic Trouble Code). Pendiente = falla almacenada en la ECU del veh\u00edculo pero a\u00fan no confirmada. Se verifica con esc\u00e1ner OBD.'
    },
    dtc_confirmed_before: {
        title: 'DTC Confirmado',
        text: 'DTC Confirmado = falla que ha ocurrido m\u00faltiples veces y cumple los criterios para encender la luz MIL (Check Engine). El veh\u00edculo NO debe tener DTCs confirmados para iniciar prueba.'
    },
    dtc_permanent_before: {
        title: 'DTC Permanente',
        text: 'DTC Permanente = falla que persiste despu\u00e9s de 40+ ciclos de calentamiento sin poder borrarse. Si existe, el veh\u00edculo no es apto para prueba de emisiones.'
    },
    etw: {
        title: 'ETW — Peso Estimado de Prueba',
        text: 'ETW = Estimated Test Weight. Es la masa del veh\u00edculo que el dinam\u00f3metro usa para simular la inercia y resistencia al rodamiento durante la prueba de emisiones. Se obtiene de la hoja de datos del veh\u00edculo.'
    },
    tA: {
        title: 'Target A / Dyno Set A',
        text: 'Coeficientes de resistencia al avance del veh\u00edculo. Target = valores te\u00f3ricos calculados. Dyno Set = valores configurados en el dinam\u00f3metro. A = fuerza constante (N), B = resistencia proporcional a velocidad, C = resistencia aerodin\u00e1mica (proporcional a v\u00b2). Deben coincidir para una prueba v\u00e1lida.'
    },
    dA: {
        title: 'Target A / Dyno Set A',
        text: 'Coeficientes de resistencia al avance del veh\u00edculo. Target = valores te\u00f3ricos calculados. Dyno Set = valores configurados en el dinam\u00f3metro. A = fuerza constante (N), B = resistencia proporcional a velocidad, C = resistencia aerodin\u00e1mica (proporcional a v\u00b2). Deben coincidir para una prueba v\u00e1lida.'
    },
    tB: {
        title: 'Target B / Dyno Set B',
        text: 'Coeficiente B de resistencia al avance. Proporcional a la velocidad (N/(km/h)). Target = valor te\u00f3rico, Dyno Set = valor configurado en el dinam\u00f3metro.'
    },
    dB: {
        title: 'Target B / Dyno Set B',
        text: 'Coeficiente B de resistencia al avance. Proporcional a la velocidad (N/(km/h)). Target = valor te\u00f3rico, Dyno Set = valor configurado en el dinam\u00f3metro.'
    },
    tC: {
        title: 'Target C / Dyno Set C',
        text: 'Coeficiente C de resistencia aerodin\u00e1mica. Proporcional al cuadrado de la velocidad (N/(km/h)\u00b2). Target = valor te\u00f3rico, Dyno Set = valor configurado en el dinam\u00f3metro.'
    },
    dC: {
        title: 'Target C / Dyno Set C',
        text: 'Coeficiente C de resistencia aerodin\u00e1mica. Proporcional al cuadrado de la velocidad (N/(km/h)\u00b2). Target = valor te\u00f3rico, Dyno Set = valor configurado en el dinam\u00f3metro.'
    },
    test_tunnel: {
        title: 'T\u00fanel de Prueba',
        text: 'C\u00e1mara f\u00edsica de pruebas de emisiones. RMT1 y RMT2 son las dos bah\u00edas (t\u00faneles) de prueba disponibles en el laboratorio. Cada t\u00fanel tiene su propio dinam\u00f3metro y sistema de muestreo de gases.'
    },
    test_chains: {
        title: 'Cadenas de Amarre',
        text: 'Cadenas de sujeci\u00f3n (1 y 2) que amarran el veh\u00edculo a la plataforma del dinam\u00f3metro para evitar deslizamiento durante la prueba. Deben estar TENSADAS antes de iniciar.'
    },
    test_slings: {
        title: 'Eslingas de Sujeci\u00f3n',
        text: 'Eslingas (1 y 2): cintas de soporte que estabilizan el veh\u00edculo verticalmente sobre los rodillos del dinam\u00f3metro. Deben estar ASEGURADAS antes de la prueba.'
    },
    test_hood: {
        title: 'Cap\u00f3 del Veh\u00edculo',
        text: 'En M\u00e9xico es OBLIGATORIO mantener el cap\u00f3 abierto durante la prueba de emisiones para permitir ventilaci\u00f3n adecuada del motor.'
    },
    test_rear_rollers: {
        title: 'Rodillos Traseros',
        text: 'Rodillos traseros del dinam\u00f3metro que hacen contacto con las ruedas traseras del veh\u00edculo. Deben estar asegurados para evitar movimiento lateral.'
    },
    test_screen: {
        title: 'Pantalla Protectora',
        text: 'Pantalla/barrera de protecci\u00f3n que se coloca frente al veh\u00edculo durante la prueba en el dinam\u00f3metro. Debe estar asegurada por seguridad del personal.'
    },
    test_fan_speed: {
        title: 'Velocidad del Ventilador',
        text: 'Velocidad del ventilador de enfriamiento en km/h equivalentes (velocidad del aire). Se calcula autom\u00e1ticamente el flujo en m\u00b3/min.'
    },
    test_fan_flow: {
        title: 'Flujo del Ventilador',
        text: 'Flujo de aire del ventilador de enfriamiento en m\u00b3/min (metros c\u00fabicos por minuto). En M\u00e9xico el l\u00edmite m\u00e1ximo permitido es 150 m\u00b3/min.'
    },
    test_mex_waitcheck: {
        title: 'Verificaci\u00f3n FTP75-HWY (M\u00e9xico)',
        text: 'Verificaci\u00f3n espec\u00edfica para M\u00e9xico del ciclo combinado FTP75 (ciclo ciudad) + HWY (ciclo carretera). El ventilador debe estar APAGADO al inicio. Confirma cumplimiento regulatorio mexicano.'
    },
    test_inertia_ok: {
        title: 'Par\u00e1metros de Inercia',
        text: 'Confirmar que los par\u00e1metros de inercia (masa simulada) est\u00e1n correctamente configurados en el dinam\u00f3metro y coinciden con el peso objetivo (ETW) del veh\u00edculo.'
    },
    soak_timer_hours: {
        title: 'Duraci\u00f3n del Temporizador de Reposo',
        text: 'Tiempo de reposo t\u00e9rmico (soak). El laboratorio acepta de 12 a 36 h: con menos, el veh\u00edculo no est\u00e1 a temperatura; con m\u00e1s, hay que preacondicionarlo de nuevo.'
    },

    // \u2500\u2500 v16.0: huecos de ayuda cubiertos (Alta, Recepci\u00f3n, Preacondicionamiento,
    // Verificaci\u00f3n, Simple, selects de veh\u00edculo, estado, historial, gases) \u2500\u2500
    'cascade-tree-help': {
        title: 'Configuraci\u00f3n del veh\u00edculo',
        text: 'Arma la configuraci\u00f3n completando cada nivel EN ORDEN (empieza por el Modelo). Cada opci\u00f3n que eliges filtra las siguientes \u2014 as\u00ed nunca puedes armar una combinaci\u00f3n que no exista en el cat\u00e1logo. Toca "cambiar" en un nivel ya completado para regresar a \u00e9l. Tambi\u00e9n puedes usar el buscador de arriba si ya sabes qu\u00e9 configuraci\u00f3n necesitas.'
    },
    cfg_model: { title: 'Modelo', text: 'Primer nivel de la configuraci\u00f3n del veh\u00edculo. Elegir el modelo filtra las opciones de a\u00f1o, motor, transmisi\u00f3n, etc. que aparecen despu\u00e9s.' },
    cfg_year: { title: 'A\u00f1o modelo', text: 'A\u00f1o modelo del veh\u00edculo (tal como aparece en el VIN), filtrado seg\u00fan el modelo ya elegido.' },
    cfg_engine: { title: 'Motor', text: 'Cilindrada/motor del veh\u00edculo, filtrado seg\u00fan modelo y a\u00f1o ya elegidos.' },
    cfg_transmission: { title: 'Transmisi\u00f3n', text: 'Tipo de transmisi\u00f3n (manual, autom\u00e1tica, DCT\u2026) disponible para la configuraci\u00f3n elegida hasta ahora.' },
    cfg_regulation: { title: 'Regulaci\u00f3n de emisiones', text: 'Norma a la que se probar\u00e1 el veh\u00edculo (EURO-5, SULEV 30, PRE-EURO 7\u2026). Define qu\u00e9 gases y l\u00edmites aplican despu\u00e9s, en la Liberaci\u00f3n.' },
    cfg_envpkg: { title: 'Environment Package', text: 'Paquete ambiental/de hibridaci\u00f3n del veh\u00edculo (si aplica). "0" significa que esta configuraci\u00f3n no tiene paquete especial.' },
    cfg_region: { title: 'Regi\u00f3n', text: 'Mercado de destino del veh\u00edculo (M\u00e9xico, USA, Europa\u2026). Afecta qu\u00e9 reglas de plan y prioridad se le aplican.' },
    cfg_tires: { title: 'Llantas', text: 'Medida de llanta de la configuraci\u00f3n (afecta el coast-down / resistencia al rodamiento del dinam\u00f3metro).' },
    cfg_body: { title: 'Carrocer\u00eda', text: 'Tipo de carrocer\u00eda (4DR, 5DR, WGN\u2026) de la configuraci\u00f3n.' },
    cfg_drive: { title: 'Drive Type', text: 'Tipo de tracci\u00f3n del veh\u00edculo (delantera, trasera, integral).' },
    cfg_enginepkg: { title: 'Engine Package', text: 'Paquete de motor espec\u00edfico de la configuraci\u00f3n (si aplica).' },

    vehicleAdhoc: { title: 'Prueba fuera de plan', text: 'M\u00e1rcala cuando el trabajo NO viene del plan semanal aprobado (pruebas del centro de desarrollo, apoyo a otro equipo, investigaci\u00f3n). El veh\u00edculo se registra y se libera igual, pero no acredita ninguna prueba del plan ni cuenta para la cobertura. En Historial y en la Cola aparece con el distintivo "Fuera de Plan".' },
    reg_operator: { title: 'Operador de Registro', text: 'Qui\u00e9n est\u00e1 dando de alta este veh\u00edculo en la plataforma. Elige tu nombre de la lista \u2014 si no aparece, pide que te agreguen en Datos \u2192 Operadores.' },
    reg_datetime: { title: 'Fecha/Hora de Alta', text: 'Momento en que se registra el veh\u00edculo. Se llena autom\u00e1ticamente con la hora actual; solo c\u00e1mbiala si est\u00e1s capturando un registro atrasado.' },

    op_recep: { title: 'Operador de Recepci\u00f3n', text: 'Qui\u00e9n recibi\u00f3 f\u00edsicamente el veh\u00edculo en el laboratorio. Puede ser distinto del operador que dio de alta.' },
    op_odo: { title: 'Od\u00f3metro', text: 'Kilometraje del veh\u00edculo al recibirlo, en km, tal como marca el tablero. Ejemplo: 15234. Se usa para comparar contra el od\u00f3metro pre-prueba.' },
    op_datetime: { title: 'Fecha/Hora de Recepci\u00f3n', text: 'Momento en que el veh\u00edculo entr\u00f3 f\u00edsicamente al laboratorio.' },
    fuel_typein: { title: 'Tipo de combustible (recepci\u00f3n)', text: 'Combustible con el que lleg\u00f3 el veh\u00edculo (lo que trae puesto, no el de prueba). Elige la opci\u00f3n que coincida con lo que indique la etiqueta o el tanquero.' },
    tank_capacity: { title: 'Capacidad del tanque', text: 'Capacidad total del tanque de combustible del veh\u00edculo, en litros. Ejemplo: 50. Se usa junto con el nivel para calcular litros disponibles.' },
    op_notes: { title: 'Observaciones de Recepci\u00f3n', text: 'Cualquier condici\u00f3n relevante del veh\u00edculo al recibirlo: da\u00f1os visibles, ruidos, advertencias en el tablero, etc. D\u00e9jalo vac\u00edo si no hay nada que anotar.' },

    precond_responsible: { title: 'Persona a cargo (Preacondicionamiento)', text: 'Operador responsable de preparar el veh\u00edculo antes de la prueba (ciclo de manejo, verificaci\u00f3n de niveles y DTCs).' },
    precond_datetime: { title: 'Fecha/Hora de Preacondicionamiento', text: 'Momento en que se realiz\u00f3 el preacondicionamiento del veh\u00edculo.' },
    tire_pressure: { title: 'Presi\u00f3n de llantas (preacondicionamiento)', text: 'Presi\u00f3n en PSI verificada justo antes de la prueba (puede diferir de la presi\u00f3n de recepci\u00f3n). Ejemplo: 33.' },
    odo_pretest: { title: 'Od\u00f3metro para prueba', text: 'Kilometraje del veh\u00edculo justo antes de iniciar la prueba de emisiones (despu\u00e9s del preacondicionamiento). Debe ser igual o mayor al od\u00f3metro de recepci\u00f3n.' },

    test_responsible: { title: 'Persona a cargo de la prueba', text: 'Operador que ejecuta y supervisa la prueba de emisiones en el dinam\u00f3metro.' },
    test_datetime: { title: 'Fecha/Hora de la prueba', text: 'Momento en que se corri\u00f3 la prueba de emisiones en el dinam\u00f3metro.' },
    test_dyno_on: { title: 'Dinam\u00f3metro (encendido/apagado)', text: 'Confirma si el dinam\u00f3metro estuvo encendido durante la corrida. Debe estar "Encendido" para una prueba v\u00e1lida.' },
    test_fan_mode: { title: 'Modo de ventilador', text: '"Velocidad" = defines t\u00fa la velocidad del aire de enfriamiento en km/h. "Speed Follow" = el ventilador sigue autom\u00e1ticamente la velocidad simulada del veh\u00edculo. Elige el que use tu protocolo de prueba.' },
    test_verify_notes: { title: 'Comentarios (Verificaci\u00f3n en Prueba)', text: 'Cualquier observaci\u00f3n durante la corrida: interrupciones, ajustes, incidencias. D\u00e9jalo vac\u00edo si todo sali\u00f3 seg\u00fan lo esperado.' },

    simple_operator: { title: 'Operador', text: 'Qui\u00e9n realiz\u00f3 este registro simple (para prop\u00f3sitos que no requieren el protocolo completo de emisiones, como Correlaci\u00f3n o Investigaci\u00f3n).' },
    simple_datetime: { title: 'Fecha/Hora', text: 'Momento del registro.' },
    // [3.9.0] Training
    tr_errors: { title: 'Errores', text: 'Errores del manejo que reporta el sistema del dinamómetro al terminar el ciclo. Escribe 0 si no hubo.' },
    tr_violations: { title: 'Violations', text: 'Salidas de la banda de velocidad (violations) que reporta el sistema al terminar el ciclo. Escribe 0 si no hubo.' },
    tr_iwr: { title: 'IWR (%)', text: 'Inertial Work Rating del ciclo, en %. Puede ser negativo. Para una prueba de WLTP válida va de −2 a +4 %; en un Training solo se registra.' },
    tr_gases: { title: '¿Se midieron gases?', text: 'Si en este Training se midieron emisiones, elige Sí y captura Fuel Economy y CO₂ con su unidad. No entran al CoP ni a ninguna estadística de emisiones.' },
    appr_family_check: { title: 'Comparado con su familia', text: 'Cada gas contra lo normal de su familia: la media ± 3σ de los ensayos ya aprobados (la misma carta de control del CoP). Atípico = más de 3σ: revisa unidad, bolsa y que no sobre ni falte un cero. Es un aviso: no bloquea la aprobación y queda anotado en el registro.' },
    master_gases: { title: 'Gases del vehículo Master', text: 'Un Master es el mismo vehículo probado una y otra vez. Sus gases se grafican en CoP → Control SPC → 🎯 Celda: si se mueven, lo que cambió es la celda (analizador, dinamómetro, procedimiento). Teclea los valores del reporte del banco, en la unidad que muestra cada fila.' },
    simple_notes: { title: 'Comentarios / Observaciones', text: 'Notas generales sobre este registro. D\u00e9jalo vac\u00edo si no aplica.' },

    op_status: { title: 'Estado del veh\u00edculo', text: 'Etapa actual del veh\u00edculo en el flujo del laboratorio. C\u00e1mbiala manualmente solo si necesitas corregir el flujo autom\u00e1tico \u2014 normalmente avanza sola conforme completas cada bloque.' },
    activeVehSelect: { title: 'Veh\u00edculo activo', text: 'Elige el veh\u00edculo con el que vas a trabajar en esta pesta\u00f1a. Solo aparecen veh\u00edculos que a\u00fan no se han archivado.' },
    releaseVehSelect: { title: 'Veh\u00edculo a liberar', text: 'Elige el veh\u00edculo listo para captura de resultados. Como Liberador, t\u00fa registras el primer juego de valores de gases.' },
    approvalVehSelect: { title: 'Veh\u00edculo pendiente de aprobaci\u00f3n', text: 'Elige el veh\u00edculo que vas a verificar como Aprobador. NO ver\u00e1s los valores que captur\u00f3 el Liberador \u2014 as\u00ed se garantiza el doble ciego.' },
    'hist-filter-help': { title: 'Historial', text: 'Busca por VIN, configuraci\u00f3n, modelo o norma; filtra por estado con las fichas de arriba; ordena tocando el t\u00edtulo de una columna y agrupa por familia, modelo o mes. El orden y el agrupado se recuerdan en este equipo; los filtros no, para que nunca se quede una prueba escondida.' },
    'lib-gas-help': { title: 'Resultados de Emisiones', text: 'Captura los valores FINALES verificados del reporte oficial (no lecturas crudas del analizador). El estado muestra \u2713/\u2717 contra el l\u00edmite regulatorio y el % del l\u00edmite; si un valor se sale del rango plausible se marca en \u00e1mbar (puedes guardarlo igual, queda registrado en auditor\u00eda). Arriba de la tabla se indica contra qu\u00e9 regulaci\u00f3n se est\u00e1 comparando; con \u201cCambiar\u201d puedes elegir otra si la del alta no corresponde.' },
    test_battery_soc: { title: 'SOC al iniciar prueba', text: 'Estado de carga de la batería (0–100 %) justo antes de arrancar la prueba en el dinamómetro, leído en el tablero o con el scanner. Es distinto del SOC de Recepción (al llegar el vehículo): entre ambos pasan el preacondicionamiento y el reposo. Se imprime en el COP15-F05, en Detalles de Prueba.' },
    'op-next-help': { title: 'Siguiente paso', text: 'El botón grande hace lo que sigue para este vehículo: iniciar la prueba, enviarlo a liberación o ir a Liberación. Antes de avanzar revisa que no falte nada y, si falta, te dice qué. «Guardar» guarda sin cambiar de etapa. «Cambiar estado a mano» es solo para corregir (por ejemplo, regresar un vehículo a «En progreso»).' },
    'lib-checklist-help': { title: 'Checklist de Liberación', text: 'Lo que el COP15-F05 pide confirmar al liberar: que se retiraron los equipos del vehículo (KDS, CARDAQ, control, radio, GSI) y que la evidencia documental está adjunta. Marca "Retirado"/"Adjunto" o "No se instaló"/"No aplica". Las filas marcadas como Automático las resuelve la app: los reportes "Solo Europa" o "Solo Cert. MX" no aplican fuera de esa región, y "Hoja F05 completa" depende de que no falte ningún campo en Operación. No se puede enviar a aprobación con confirmaciones en blanco. Lo puede llenar el Técnico o el Especialista que retiró los objetos; el liberador lo confirma con su firma al enviar.' },
    man_model: { title: 'Modelo (alta manual)', text: 'Modelo del veh\u00edculo cuando no existe en el cat\u00e1logo (prototipos, unidades prestadas, variantes nuevas). Se guarda tal cual lo escribas.' },
    man_engine: { title: 'Motor (alta manual)', text: 'Motor/cilindrada del veh\u00edculo, por ejemplo 1.6T-GDI o 2.0 MPI. Si es el\u00e9ctrico, escribe la potencia en KW.' },
    man_transmission: { title: 'Transmisi\u00f3n (alta manual)', text: 'Opcional: transmisi\u00f3n del veh\u00edculo (6DCT, 8AT, 6MT\u2026). Es solo un dato descriptivo \u2014 NO es la regulaci\u00f3n de emisiones, que se captura en el campo siguiente.' },
    man_regulation: { title: 'Regulaci\u00f3n (alta manual)', text: 'Norma de emisiones contra la que se comparar\u00e1n los gases al liberar (EURO-5, SULEV 30\u2026). Solo aparecen las regulaciones con perfil de l\u00edmites configurado en Datos \u2192 Regulaciones. Si a\u00fan no la sabes, deja \u201cDefinir al liberar\u201d: en la pesta\u00f1a Liberaci\u00f3n podr\u00e1s elegir contra cu\u00e1l comparar.' },
    'hist-retro-help': { title: 'Completar datos retroactivos', text: 'Este veh\u00edculo ya est\u00e1 archivado y le faltan campos que el PDF exige. Los campos vac\u00edos (en \u00e1mbar) los puedes llenar libremente. Los que ya tienen valor est\u00e1n bloqueados \ud83d\udd12: para cambiarlos debes escribir la raz\u00f3n del cambio y firmar \u2014 todo queda en el control de cambios (\ud83d\udd58).' }
};

// v16.0 — Banners de ayuda de las pestañas de COP15/Cascade (HELP_TABS vive en app.js,
// que carga antes que este archivo, así que ya existe cuando se ejecuta esta línea).
if (typeof HELP_TABS !== 'undefined') Object.assign(HELP_TABS, {
    'cop15-alta': {
        title: 'Alta de vehículo',
        text: 'Registra un vehículo nuevo: elige el propósito, arma la configuración con la cascada (cada selección filtra las siguientes) y captura el VIN de 17 caracteres.',
        tips: [
            'Empieza siempre por el Propósito — determina si verás el flujo completo de emisiones o el formato simple.',
            'En la cascada, avanza en orden: Modelo → Año → Motor → … Si te equivocas, toca "cambiar" en el nivel que quieras corregir.',
            '¿Ya sabes la configuración exacta? Usa el buscador 🔎 arriba de la cascada en vez de ir nivel por nivel.',
            'El VIN se pone en mayúsculas solo y no acepta I, O ni Q — si el escáner marca error, revisa que no los tenga.'
        ]
    },
    'cop15-seguimiento': {
        title: 'Operación',
        text: 'Aquí capturas el flujo completo del vehículo activo: recepción → preacondicionamiento → soak → dinamómetro → verificación. Abre cada acordeón en orden y GUARDA AVANCE al terminar cada bloque.',
        tips: [
            'Selecciona primero el vehículo en el selector rojo de arriba.',
            'Los acordeones se abren de uno en uno — al abrir el siguiente se cierra el anterior automáticamente.',
            'El botón 💾 GUARDAR AVANCE no cambia el estado del vehículo por sí solo: usa el selector "Estado" cuando termines cada etapa.',
            'El temporizador de Soak sigue corriendo aunque cambies de pestaña o cierres el navegador — se reanuda solo.',
            'El reporte de VETS se lee con la cámara: en la PC de VETS se arrastra el Excel a la página «VETS a QR» y aquí se apunta al código. Llena el dinamómetro, la fecha y los gases.'
        ]
    },
    'cop15-liberacion': {
        title: 'Liberación y aprobación',
        text: 'El Liberador captura (o adjunta de VETS) los resultados finales y firma. El Aprobador los verifica: con doble ciego los captura DE NUEVO sin verlos — si coinciden a 3 cifras, se archiva; con revisión dirigida (vehículos sellados en el Alta con archivo de VETS) revisa cinco bloques contra el archivo, sin reteclear.',
        tips: [
            'Qué flujo le toca a cada vehículo lo dice la Liberación (🧭) y el aprobador lo ve al abrirlo. Lo anterior a la fecha efectiva siempre es doble ciego.',
            'Como Liberador: captura los valores FINALES verificados del reporte, no lecturas crudas.',
            'Como Aprobador: no podrás ver lo que capturó el Liberador — es intencional, garantiza independencia.',
            'Si los valores no coinciden, la plataforma marca desacuerdo y hay que revisar antes de continuar.',
            'El botón 📄 Generar PDF se bloquea si faltan campos obligatorios — usa 📝 Completar en Historial para vehículos ya archivados.'
        ]
    },
    'cop15-kanban': {
        title: 'Cola de vehículos',
        text: 'Vista rápida de todos los vehículos activos por estado. Toca cualquiera para abrirlo directo en Operación.',
        tips: ['Útil para ver de un vistazo cuántos vehículos hay en cada etapa del flujo sin entrar uno por uno.']
    },
    'cop15-dashboard': {
        title: 'Historial',
        text: 'Todas las pruebas: búscalas, ordénalas tocando el título de una columna y agrúpalas por familia, modelo o mes. Genera su PDF COP15-F05, completa datos retroactivos (📝) y consulta su control de cambios (⋯).',
        tips: [
            'La búsqueda encuentra por VIN (basta con sus últimos dígitos), código de configuración, modelo, motor, norma o Test Ref de VETS; varias palabras se combinan.',
            'Toca el título de una columna para ordenar por ella; otro toque invierte el orden.',
            '"Agrupar por" junta las pruebas por familia, modelo, regulación, estado o mes; cada grupo dice cuántas hay y cuántas faltan por completar.',
            'En "⚙ Más filtros" está "Revisión": pruebas a las que les faltan datos del PDF, que no cuentan para CoP o que están fuera de plan.',
            '⬇ Excel descarga lo que ves (o solo lo seleccionado), con una columna por gas.',
            'El botón "📝 Completar (N)" solo aparece si al vehículo le faltan campos para el PDF.',
            'El botón 🕘 muestra el historial completo de cambios del vehículo, incluidas ediciones retroactivas con su razón y firma.'
        ]
    }
});


/**
 * Inject ? help buttons next to labels of fields that have tooltips, y también en
 * cualquier elemento con data-help="clave" (v16.0 — registro global de ayuda: cada
 * módulo agrega sus claves a CASCADE_TOOLTIPS y llama cascadeInjectTooltips() tras
 * renderizar). Idempotente: siempre borra y re-inyecta, así que es seguro llamarla
 * después de cualquier innerHTML total.
 */
function cascadeInjectTooltips() {
    // Guard: CASCADE_TOOLTIPS may not be initialized yet during script load
    if (typeof CASCADE_TOOLTIPS === 'undefined' || !CASCADE_TOOLTIPS) return;

    // Remove existing tooltip buttons first
    document.querySelectorAll('.cascade-help-btn').forEach(function(btn) { btn.remove(); });

    // [2.17.0] Un solo recorrido de <label for> en vez de un querySelector por clave: con
    // cientos de claves y un documento enorme eran ~350 ms (teléfono) en CADA cambio de
    // pestaña. Se queda el PRIMERO en orden de documento, igual que querySelector.
    var labelsFor = {};
    document.querySelectorAll('label[for]').forEach(function(l) {
        var f = l.getAttribute('for');
        if (f && !labelsFor[f]) labelsFor[f] = l;
    });

    // Modo 1: campos de formulario con <label for="id"> (o label dentro de .form-group)
    Object.keys(CASCADE_TOOLTIPS).forEach(function(fieldId) {
        var field = document.getElementById(fieldId);
        if (!field) return;

        // Find the label: either a <label> pointing to this field, or the nearest preceding label
        var label = labelsFor[fieldId] || null;
        if (!label) {
            // Walk up to find form-group then find label inside
            var parent = field.closest('.form-group') || field.parentElement;
            if (parent) label = parent.querySelector('label');
        }
        if (!label) return;

        // Don't double-inject
        if (label.querySelector('.cascade-help-btn')) return;

        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'cascade-help-btn';
        btn.textContent = '?';
        btn.setAttribute('aria-label', 'Ayuda: ' + CASCADE_TOOLTIPS[fieldId].title);
        btn.onclick = function(e) {
            e.preventDefault();
            e.stopPropagation();
            cascadeShowTooltip(fieldId);
        };
        label.appendChild(btn);
    });

    // Modo 2 (v16.0): cualquier elemento con data-help="clave" (títulos de tarjeta,
    // encabezados de sección, controles sin <label> — usado por HTML generado
    // dinámicamente en Test Plan/Inventario/Panel/CoP/HOY). El botón se agrega
    // DENTRO del elemento, al final de su texto.
    document.querySelectorAll('[data-help]').forEach(function(el) {
        var key = el.getAttribute('data-help');
        if (!key || !CASCADE_TOOLTIPS[key]) return;
        if (el.querySelector(':scope > .cascade-help-btn')) return; // no doble-inyección

        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'cascade-help-btn';
        btn.textContent = '?';
        btn.setAttribute('aria-label', 'Ayuda: ' + CASCADE_TOOLTIPS[key].title);
        btn.onclick = function(e) {
            e.preventDefault();
            e.stopPropagation();
            cascadeShowTooltip(key);
        };
        el.appendChild(btn);
    });
}

/**
 * v16.0 — Versión "diferida" de cascadeInjectTooltips(), para usar tras renders que
 * pasan por tabCacheSwitch() (app.js): ese motor de caché de pestañas puede posponer
 * el renderFn real a un requestAnimationFrame (skeleton → render), así que inyectar
 * de inmediato a veces encontraría el DOM todavía sin poblar. Doble RAF asegura que
 * corremos DESPUÉS de cualquier render diferido de ese frame.
 */
function cascadeInjectTooltipsDeferred() {
    if (typeof cascadeInjectTooltips !== 'function') return;
    requestAnimationFrame(function() {
        requestAnimationFrame(cascadeInjectTooltips);
    });
}

/** Show a tooltip popup for the given field */
function cascadeShowTooltip(fieldId) {
    var tip = CASCADE_TOOLTIPS[fieldId];
    if (!tip) return;

    // Remove existing
    cascadeCloseTooltip();

    // Overlay
    var overlay = document.createElement('div');
    overlay.className = 'cascade-tooltip-overlay';
    overlay.id = 'cascade-tooltip-overlay';
    overlay.onclick = cascadeCloseTooltip;

    // Popup
    var popup = document.createElement('div');
    popup.className = 'cascade-tooltip-popup';
    popup.id = 'cascade-tooltip-popup';
    popup.innerHTML =
        '<div class="cascade-tooltip-title">\u2753 ' + tip.title + '</div>' +
        '<div class="cascade-tooltip-text">' + tip.text + '</div>' +
        '<button class="cascade-tooltip-close" onclick="cascadeCloseTooltip()">Entendido</button>';

    document.body.appendChild(overlay);
    document.body.appendChild(popup);
}

/** Close the tooltip popup */
function cascadeCloseTooltip() {
    var overlay = document.getElementById('cascade-tooltip-overlay');
    var popup = document.getElementById('cascade-tooltip-popup');
    if (overlay) overlay.remove();
    if (popup) popup.remove();
}

// ╔══════════════════════════════════════════════════════════════════════╗
// ║  [V7-D1] NEXT STEP ENGINE — Guided Workflow                        ║
// ╚══════════════════════════════════════════════════════════════════════╝

function getNextStep(vehicle) {
    if (!vehicle || !vehicleIsLive(vehicle)) return null;   // [2.30.0] archivado o histórico
    var td = vehicle.testData || {};
    var p = td.preconditioning || {};
    var status = vehicle.status;

    // Check soak status. v15.9: el timer lleva dueño (vehicleId) — un soak de OTRO vehículo
    // ya no marca soakDone/soakStarted a todos (bug latente del singleton global).
    var soakDone = false, soakStarted = false;
    try {
        var soakData = JSON.parse(localStorage.getItem('kia_soak_timer'));
        var soakMine = soakData && (!soakData.vehicleId || soakData.vehicleId == vehicle.id);
        if (soakMine && soakData.endTime && soakData.endTime <= Date.now()) soakDone = true;
        if (soakMine && soakData && soakData.endTime) soakStarted = true;
    } catch(e) {}
    if (td.soakCompleted) soakDone = true;

    var precondComplete = _precondIsOk(p.ok) && p.datetime && p.responsible;
    var testStarted = td.testResponsible || td.testDatetime;
    var tv = td.testVerification || {};
    var testComplete = tv.tunnel && tv.dyno && tv.fanMode && td.testResponsible && td.testDatetime;

    if (status === 'registered') {
        return { action: 'Iniciar el preacondicionamiento', goto: 'acc-precond', icon: '🔧' };
    }
    if (status === 'in-progress' && precondComplete && !soakStarted && !soakDone) {
        return { action: 'Iniciar el timer de soak', goto: 'soak-section', icon: '⏱️' };
    }
    if (status === 'in-progress' && precondComplete && soakStarted && !soakDone) {
        return { action: 'Soak en curso…', goto: 'soak-section', icon: '⏱️' };
    }
    if (status === 'in-progress' && soakDone && !testStarted) {
        return { action: 'Iniciar la prueba de emisiones', goto: 'acc-dyno', icon: '🏭' };
    }
    if (status === 'testing' && !testComplete) {
        return { action: 'Completar la verificación en prueba', goto: 'test-verify-card', icon: '🏭' };
    }
    if (status === 'testing' && testComplete) {
        return { action: 'Verificar y liberar', goto: 'release-tab', icon: '✅' };
    }
    if (status === 'ready-release') {
        return { action: 'Liberar el vehículo', goto: 'release-action', icon: '🚗' };
    }
    if (status === 'pending-approval') {
        var _dir = typeof reviewFlowFor === 'function' && reviewFlowFor(vehicle) === 'dirigida';   // [2.8.0]
        return { action: _dir ? 'Aprobar (revisión dirigida)' : 'Aprobar (doble ciego)', goto: 'approval-tab', icon: '🔏' };
    }
    return null;
}

// ═══════════════════════════════════════════════════════════════════════════════
// v15.9 — ETAPA "N de 8" y ETA DE LIBERACIÓN por vehículo (para el tablero HOY)
// Secuencia canónica derivada de la misma lógica condicional de getNextStep():
// 1 Alta · 2 Recepción · 3 Preacondicionamiento · 4 Soak · 5 Prueba · 6 Verificación ·
// 7 Liberación (doble ciego) · 8 Aprobación/Archivo.
// ═══════════════════════════════════════════════════════════════════════════════
var CASCADE_STAGES = ['Alta', 'Recepción', 'Preacondicionamiento', 'Soak', 'Prueba', 'Verificación', 'Liberación', 'Aprobación'];

function cascadeVehicleStage(vehicle) {
    if (!vehicle) return null;
    var td = vehicle.testData || {};
    var p = td.preconditioning || {};
    var tv = td.testVerification || {};
    var status = vehicle.status;
    if (status === 'archived') return { index: 8, total: 8, label: 'Archivado', done: true };
    if (status === VEHICLE_STATUS_HISTORIC) return { index: 8, total: 8, label: 'Histórico (VETS)', done: true, historic: true };

    var soakDone = !!td.soakCompleted, soakStarted = false;
    try {
        var sd = JSON.parse(localStorage.getItem('kia_soak_timer'));
        var mine = sd && (!sd.vehicleId || sd.vehicleId == vehicle.id);
        if (mine && sd.endTime) { soakStarted = true; if (sd.endTime <= Date.now()) soakDone = true; }
    } catch (e) {}
    var recepcionOk = td.operator && td.odometer && td.datetime;
    var precondComplete = _precondIsOk(p.ok) && p.datetime && p.responsible;
    var testStarted = td.testResponsible || td.testDatetime;
    var testComplete = tv.tunnel && tv.dyno && tv.fanMode && td.testResponsible && td.testDatetime;

    var idx;
    if (status === 'pending-approval') idx = 8;
    else if (status === 'ready-release' || (status === 'testing' && testComplete)) idx = 7;
    else if (status === 'testing' && testStarted) idx = 6;
    else if (status === 'testing' || (status === 'in-progress' && soakDone)) idx = 5;
    else if (status === 'in-progress' && precondComplete && soakStarted) idx = 4;
    else if (status === 'in-progress' || (status === 'registered' && recepcionOk)) idx = 3;
    else idx = 2; // registered sin datos de recepción
    return { index: idx, total: 8, label: CASCADE_STAGES[idx - 1], done: false };
}

// ETA de liberación: v.expectedReleaseAt manda (manual, auditado); si no, heurística por
// etapa: soak activo → fin de soak + 1 día hábil; etapas 2-3 → día de prueba asignado en
// el plan semanal + 1; etapas 5-7 → hoy/mañana. tone: ok (>mañana) / warn (hoy-mañana) / late.
function cascadeVehicleETA(vehicle) {
    if (!vehicle || !vehicleIsLive(vehicle)) return null;
    var dateStr = null, source = 'auto';
    if (vehicle.expectedReleaseAt) { dateStr = vehicle.expectedReleaseAt; source = 'manual'; }
    else {
        var st = cascadeVehicleStage(vehicle);
        var d = new Date(); d.setHours(12, 0, 0, 0);
        var addDays = function(base, n) { var x = new Date(base); x.setDate(x.getDate() + n); if (x.getDay() === 0) x.setDate(x.getDate() + 1); return x; };
        if (st.index === 4) {
            try {
                var sd = JSON.parse(localStorage.getItem('kia_soak_timer'));
                if (sd && sd.endTime && (!sd.vehicleId || sd.vehicleId == vehicle.id)) d = new Date(sd.endTime);
            } catch (e) {}
            d = addDays(d, 1);
        } else if (st.index <= 3) {
            // ¿Está en el plan semanal con día de prueba asignado?
            var planDay = null;
            if (typeof tpState !== 'undefined' && tpState.weeklyPlans) {
                var plan = tpState.weeklyPlans.slice().reverse().find(function(pl) { return pl.accepted && pl.items; });
                var item = plan && plan.items.find(function(i) { return !i.completed && i.desc && vehicle.configCode && i.desc === vehicle.configCode; });
                if (item && item.testDay && plan.weekDate) {
                    var dayIdx = ['dom', 'lun', 'mar', 'mie', 'jue', 'vie', 'sab'].indexOf(item.testDay);
                    if (dayIdx >= 0) {
                        var mon = new Date(plan.weekDate + 'T12:00:00');
                        planDay = new Date(mon); planDay.setDate(mon.getDate() + ((dayIdx + 6) % 7)); // lun=+0 … dom=+6
                    }
                }
            }
            d = planDay ? addDays(planDay, 1) : addDays(d, 2);
        } else {
            d = addDays(d, st.index >= 7 ? 0 : 1);
        }
        dateStr = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    }
    var hoy = (typeof localToday === 'function') ? localToday() : new Date().toISOString().slice(0, 10);
    var manana = (function() { var x = new Date(hoy + 'T12:00:00'); x.setDate(x.getDate() + 1); return x.toISOString().slice(0, 10); })();
    var tone = dateStr < hoy ? 'late' : dateStr <= manana ? 'warn' : 'ok';
    return { date: dateStr, source: source, tone: tone };
}

// ╔══════════════════════════════════════════════════════════════════════╗
// ║  [V7-D3] SOAK COMPLETE MODAL                                        ║
// ╚══════════════════════════════════════════════════════════════════════╝

function v7ShowSoakCompleteModal() {
    var soakVin = '';
    try {
        var sd = JSON.parse(localStorage.getItem('kia_soak_timer'));
        if (sd && sd.vin) soakVin = sd.vin;
    } catch(e) {}
    if (!soakVin) {
        // Try to find from active vehicle
        if (activeVehicleId) {
            var v = (db.vehicles || []).find(function(vv) { return vv.id == activeVehicleId; });
            if (v) soakVin = v.vin ? '...' + v.vin.slice(-4) : '';
        }
    }

    var overlay = document.createElement('div');
    overlay.className = 'cascade-tooltip-overlay';
    overlay.id = 'v7-soak-modal-overlay';
    overlay.onclick = function() { v7CloseSoakModal(); };

    var modal = document.createElement('div');
    modal.className = 'v7-soak-modal';
    modal.id = 'v7-soak-modal';
    modal.innerHTML =
        '<div class="v7-soak-modal-icon">⏱️</div>' +
        '<div class="v7-soak-modal-title">Soak Completado!</div>' +
        '<div class="v7-soak-modal-text">VIN ' + soakVin + ' está listo para prueba.</div>' +
        '<div class="v7-soak-modal-actions">' +
        '<button class="btn btn-primary" onclick="v7GoToTestForm()">Ir a Formulario de Prueba</button>' +
        '<button class="btn btn-ghost" onclick="v7CloseSoakModal()">Después</button>' +
        '</div>';
    document.body.appendChild(overlay);
    document.body.appendChild(modal);
    setTimeout(function() { modal.classList.add('show'); }, 50);
}

function v7CloseSoakModal() {
    var overlay = document.getElementById('v7-soak-modal-overlay');
    var modal = document.getElementById('v7-soak-modal');
    if (modal) modal.classList.remove('show');
    setTimeout(function() {
        if (overlay) overlay.remove();
        if (modal) modal.remove();
    }, 300);
}

function v7GoToTestForm() {
    v7CloseSoakModal();
    if (activeVehicleId) {
        var acc = document.getElementById('acc-dyno');
        if (acc) {
            if (acc.tagName === 'DETAILS') acc.open = true;
            acc.scrollIntoView({ behavior: 'smooth', block: 'center' });
            setTimeout(function() {
                var firstInput = acc.querySelector('input,select');
                if (firstInput) firstInput.focus();
            }, 400);
        }
    }
}

function v7CheckExpiredSoak() {
    try {
        var sd = JSON.parse(localStorage.getItem('kia_soak_timer'));
        if (sd && sd.endTime && sd.endTime <= Date.now() && !sd._v7notified) {
            sd._v7notified = true;
            localStorage.setItem('kia_soak_timer', JSON.stringify(sd));
            setTimeout(function() { v7ShowSoakCompleteModal(); }, 1000);
        }
    } catch(e) {}
}

// ╔══════════════════════════════════════════════════════════════════════╗
// ║  [V7-C2] PER-FIELD AUTO-SAVE DRAFT                                  ║
// ╚══════════════════════════════════════════════════════════════════════╝

function v7SaveDraft(vehicleId) {
    if (!vehicleId) return;
    var fields = {};
    var formFields = document.querySelectorAll('#op-content input, #op-content select, #op-content textarea');
    formFields.forEach(function(f) {
        if (f.id && f.value) fields[f.id] = f.value;
    });
    if (Object.keys(fields).length === 0) return;
    try {
        localStorage.setItem('kia_cop15_draft_' + vehicleId, JSON.stringify({ fields: fields, ts: Date.now() }));
    } catch(e) {}
}

function v7RestoreDraft(vehicleId) {
    if (!vehicleId || _cascadeRepainting) return;   // [3.19.0] repintar por la nube no es abrir el vehículo
    try {
        var raw = localStorage.getItem('kia_cop15_draft_' + vehicleId);
        if (!raw) return;
        var draft = JSON.parse(raw);
        if (!draft || !draft.fields) return;
        // Only restore if less than 24h old
        if (Date.now() - draft.ts > 86400000) {
            localStorage.removeItem('kia_cop15_draft_' + vehicleId);
            return;
        }
        var restored = 0;
        Object.keys(draft.fields).forEach(function(fid) {
            var el = document.getElementById(fid);
            if (el && !el.value && draft.fields[fid]) {
                el.value = draft.fields[fid];
                restored++;
            }
        });
        if (restored > 0) {
            var banner = document.createElement('div');
            banner.className = 'v7-draft-banner';
            banner.innerHTML = 'Se restauraron ' + restored + ' campos guardados ' +
                '<button class="btn btn-sm btn-ghost" onclick="v7DiscardDraft(' + vehicleId + ');this.parentElement.remove();">Descartar</button>';
            var opContent = document.getElementById('op-content');
            if (opContent) opContent.insertBefore(banner, opContent.firstChild);
            // Auto-dismiss after 8s
            setTimeout(function() { if (banner.parentNode) banner.remove(); }, 8000);
        }
    } catch(e) { console.warn('v7RestoreDraft error:', e); }
}

function v7DiscardDraft(vehicleId) {
    localStorage.removeItem('kia_cop15_draft_' + vehicleId);
    // Reload to clear restored fields
    if (typeof loadVehicle === 'function') loadVehicle();
}

// Hook: auto-save draft on focusout (piggyback on existing unsaved tracking)
(function() {
    document.addEventListener('focusout', function(e) {
        if (activeVehicleId && e.target.closest && e.target.closest('#op-content')) {
            v7SaveDraft(activeVehicleId);
        }
    }, true);
})();

// ╔══════════════════════════════════════════════════════════════════════╗
// ║  [V7-E1] QUICK-PICK PURPOSE                                         ║
// ╚══════════════════════════════════════════════════════════════════════╝

function v7TrackPurposeUsage(purpose) {
    if (!purpose) return;
    try {
        var history = JSON.parse(localStorage.getItem('kia_purpose_history') || '[]');
        // Move to front
        history = history.filter(function(p) { return p !== purpose; });
        history.unshift(purpose);
        if (history.length > 5) history = history.slice(0, 5);
        localStorage.setItem('kia_purpose_history', JSON.stringify(history));
    } catch(e) {}
}

function v7RenderQuickPicks() {
    var container = document.getElementById('v7-quick-picks');
    if (!container) return;
    // [v23.4] Con el propósito ya en botones agrupados, los "recientes" repetían las
    // mismas opciones (y con el código crudo, "COP-Emisiones"): una fila menos que leer.
    var _ps = document.getElementById('vehiclePurpose');
    if (_ps && _ps._chips) { container.style.display = 'none'; return; }
    try {
        var history = JSON.parse(localStorage.getItem('kia_purpose_history') || '[]');
        if (history.length === 0) { container.style.display = 'none'; return; }
        container.style.display = 'flex';
        container.innerHTML = '';
        history.slice(0, 3).forEach(function(p) {
            var chip = document.createElement('button');
            chip.type = 'button';
            chip.className = 'v7-quick-chip';
            chip.textContent = p;
            chip.onclick = function() {
                var sel = document.getElementById('vehiclePurpose');
                if (sel) {
                    sel.value = p;
                    sel.dispatchEvent(new Event('change'));
                }
            };
            container.appendChild(chip);
        });
    } catch(e) {}
}

// ╔══════════════════════════════════════════════════════════════════════╗
// ║  [V7-E2] SMART CONFIG SUGGESTION + [V7-E3] FAVORITES                ║
// ╚══════════════════════════════════════════════════════════════════════╝

function v7TrackConfigUsage(configCode, config) {
    if (!configCode || configCode === 'MANUAL') return;
    try {
        var ranking = JSON.parse(localStorage.getItem('kia_config_ranking') || '{}');
        if (!ranking[configCode]) ranking[configCode] = { count: 0, config: config, label: configCode };
        ranking[configCode].count++;
        ranking[configCode].config = config;
        ranking[configCode].lastUsed = Date.now();
        localStorage.setItem('kia_config_ranking', JSON.stringify(ranking));
    } catch(e) {}
}

/**
 * [v24] UNA sola fila "Recientes" (máx. 4) en lugar de "Configuraciones frecuentes" +
 * "Favoritos": los favoritos nunca se guardaban (nadie escribía kia_config_favorites) y
 * salían del mismo ranking, así que la misma config aparecía dos veces. Se ordena por uso
 * reciente y luego por frecuencia, y se lee como Modelo · Año · Motor · Región en vez del
 * código cortado a 35 caracteres.
 */
function v7RenderSmartConfigs() {
    var container = document.getElementById('v7-smart-configs');
    if (!container) return;
    try {
        var ranking = JSON.parse(localStorage.getItem('kia_config_ranking') || '{}');
        var sorted = Object.keys(ranking).map(function(k) { return ranking[k]; })
            .filter(function(it) { return it && it.label && allConfigurations.some(function(c) { return c.codigo_config_text === it.label; }); })
            .sort(function(a, b) { return ((b.lastUsed || 0) - (a.lastUsed || 0)) || (b.count - a.count); });
        if (sorted.length === 0) { container.style.display = 'none'; return; }
        container.style.display = 'block';
        var html = '<div class="v7-smart-configs-title">Recientes</div><div class="v7-smart-configs-list">';
        sorted.slice(0, 4).forEach(function(item) {
            var c = allConfigurations.find(function(x) { return x.codigo_config_text === item.label; }) || item.config || {};
            var partes = [c['Modelo'], c['MODEL YEAR (VIN)'], c['ENGINE CAPACITY'], (typeof uiLabel === 'function' ? uiLabel('region', c['REGION']) : c['REGION'])]
                .filter(function(x) { return x != null && String(x).trim() !== ''; });
            var legible = partes.length ? partes.join(' · ') : item.label;
            html += '<button type="button" class="v7-config-chip" title="' + _escapeHtml(item.label) + '" onclick="v7ApplySmartConfig(\'' + _escapeHtml(item.label) + '\')">' +
                _escapeHtml(legible) + ' <span class="v7-config-count">×' + item.count + '</span></button>';
        });
        html += '</div>';
        container.innerHTML = html;
    } catch(e) {}
}

function _escapeHtml(str) {
    return str.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}

function v7ApplySmartConfig(configCode) {
    var match = allConfigurations.find(function(c) { return c.codigo_config_text === configCode; });
    if (!match) { showToast('Esa configuración ya no está en el catálogo.', 'warning'); return; }
    // [v24] Delegar a LA forma de elegir una config. Antes esto llenaba `currentFilters` y
    // los selects ocultos pero no `cascadeSelections` ni el árbol: la migaja y el árbol
    // seguían en el estado viejo mientras el resultado mostraba la config nueva.
    cascadePickConfig(match);
}

// ╔══════════════════════════════════════════════════════════════════════╗
// ║  [V7-E4] VIN SMART INPUT                                            ║
// ╚══════════════════════════════════════════════════════════════════════╝

function v7CheckVinDuplicate(vin) {
    if (!vin || vin.length < 17) return;
    var hint = document.getElementById('v7-vin-hint');
    // Check active vehicles
    var active = (db.vehicles || []).find(function(v) { return v.vin === vin && vehicleIsLive(v); });
    if (active) {
        if (!hint) hint = _v7CreateVinHint();
        hint.innerHTML = '⚠️ VIN ya registrado <button class="btn btn-sm btn-ghost" onclick="v7GoToVehicle(' + active.id + ')">Ver vehículo</button>';
        hint.className = 'v7-vin-hint warning';
        return;
    }
    // Check archived
    var archived = (db.vehicles || []).find(function(v) { return v.vin === vin && v.status === 'archived'; });
    if (archived) {
        if (!hint) hint = _v7CreateVinHint();
        hint.innerHTML = 'Re-test de VIN anterior? <button class="btn btn-sm btn-ghost" onclick="v7CopyArchivedConfig(\'' + escapeHtml(vin).replace(/'/g, '&#39;') + '\')">Copiar config</button>';
        hint.className = 'v7-vin-hint info';
        return;
    }
    if (hint) hint.style.display = 'none';
}

function _v7CreateVinHint() {
    var existing = document.getElementById('v7-vin-hint');
    if (existing) { existing.style.display = ''; return existing; }
    var hint = document.createElement('div');
    hint.id = 'v7-vin-hint';
    hint.className = 'v7-vin-hint';
    var vinInput = document.getElementById('vin');
    if (vinInput && vinInput.parentNode) vinInput.parentNode.appendChild(hint);
    return hint;
}

function v7CopyArchivedConfig(vin) {
    // [3.7.0] La prueba anterior MÁS RECIENTE del VIN (antes, la primera del arreglo).
    var archived = null;
    (db.vehicles || []).forEach(function(v) {
        if (v.vin === vin && v.status === 'archived' &&
            (!archived || String(v.registeredAt || '') > String(archived.registeredAt || ''))) archived = v;
    });
    if (!archived || !archived.configCode || archived.configCode === 'MANUAL') return;
    v7ApplySmartConfig(archived.configCode);
    // [3.7.1] El ICMS ya no depende de este botón: se llena solo con el VIN (homoAltaAutoPrev,
    // vía homoAltaSync al aplicar la config). Aquí solo se dice si quedó.
    var homo = typeof homoAltaPrevActive === 'function' && homoAltaPrevActive();
    showToast(homo ? 'Configuración y datos del ICMS copiados de la prueba anterior'
                   : 'Configuración copiada del vehículo anterior', 'success');
}

// ╔══════════════════════════════════════════════════════════════════════╗
// ║  [V7-E5] BATCH RELEASE                                              ║
// ╚══════════════════════════════════════════════════════════════════════╝

// [v23.3] EN PAUSA (decisión del laboratorio, probablemente para retirarla): el lote
// archivaba directo, sin checklist de liberación, sin firmas y sin el doble ciego
// liberador/aprobador — una vía para archivar emisiones sin verificar los gases.
// El código se conserva hasta decidir; con el flag en true no hay botón y la
// función se niega aunque alguien la llame a mano.
var V7_BATCH_RELEASE_ON_HOLD = true;

function v7RenderBatchRelease() {
    var container = document.getElementById('v7-batch-release');
    if (!container) return;
    if (V7_BATCH_RELEASE_ON_HOLD) { container.style.display = 'none'; container.innerHTML = ''; return; }
    var ready = (db.vehicles || []).filter(function(v) { return v.status === 'ready-release'; });
    if (ready.length < 2) { container.style.display = 'none'; return; }
    container.style.display = 'block';
    container.innerHTML = '<button class="btn btn-primary" onclick="v7BatchRelease()" style="width:100%;">' +
        'Liberar Todos los Listos (' + ready.length + ' vehiculos)</button>';
}

function v7BatchRelease() {
    if (!_cascadeGate('test.release', 'liberar')) return;
    if (V7_BATCH_RELEASE_ON_HOLD) {
        showToast('La liberación por lote está en pausa: libera cada vehículo con su checklist, firma y aprobación.', 'warning');
        return;
    }
    var allReady = (db.vehicles || []).filter(function(v) { return v.status === 'ready-release'; });
    if (allReady.length === 0) { showToast('No hay vehículos listos', 'info'); return; }

    // Filter out emissions vehicles missing scanned-report photo (mandatory)
    var ready = [];
    var blocked = [];
    allReady.forEach(function(v) {
        var needsPhoto = typeof isEmissionsPurpose === 'function' && isEmissionsPurpose(v.purpose);
        var hasPhoto = !!(v.testData && v.testData.scannedReportCaptured);
        if (needsPhoto && !hasPhoto) blocked.push(v);
        else ready.push(v);
    });

    if (blocked.length > 0) {
        var blockedVins = blocked.map(function(v){ return v.vin || ('ID ' + v.id); }).join(', ');
        showToast('Omitidos ' + blocked.length + ' vehiculo(s) sin foto de resultados: ' + blockedVins, 'warning');
    }

    if (ready.length === 0) { showToast('Ningún vehículo cumple los requisitos para liberar', 'error'); return; }

    // Un lote escribe N firmas + N timelines de golpe: el margen escala con el lote.
    if (!_releasePreflightStorage('liberar ' + ready.length + ' vehículo(s) en lote',
                                  RELEASE_MIN_FREE_BYTES * Math.min(ready.length, 4))) return;

    if (typeof undoPush === 'function') undoPush('cop15', 'Liberación por lote de ' + ready.length + ' vehículos');

    var count = 0;
    var errors = 0;
    // v23: lo que el lote descubre al acreditar se ACUMULA y se dice al final. Antes se
    // descartaba el resultado y el técnico no se enteraba de nada.
    var _sinConfig = [], _noPlaneadas = 0, _sinSemana = 0, _sust = [];
    ready.forEach(function(vehicle) {
        try {
            vehicle.status = 'archived';
            vehicle.archivedAt = new Date().toISOString();
            vehicle.timeline.push({
                timestamp: new Date().toISOString(),
                user: 'Sistema',
                action: 'Vehículo liberado (liberación por lote)',
                data: { status: 'archived' }
            });
            if (typeof exportSingleArchivedVehicle === 'function') exportSingleArchivedVehicle(vehicle.id);
            // Compactar timeline al archivar (el historial completo quedó en el export)
            vehicle.timeline = timelineTrim(vehicle.timeline);
            // v23: el lote entra por LA MISMA definición que la aprobación individual
            // (`tpCreditReleaseToWeek`). Antes eran dos bloques distintos y ya divergían:
            // aquí se DESCARTABA el resultado del marcado, así que un vehículo del lote
            // que no empataba con ninguna fila no ofrecía sustitución ni avisaba nada.
            // Lo que no empata ahora entra a la semana como prueba no planeada.
            if (typeof tpCreditReleaseToWeek === 'function') {
                var _c = tpCreditReleaseToWeek(vehicle, { skipSave: true });
                if (_c.unknownConfig) _sinConfig.push(vehicle.vin || '?');
                else if (_c.appended)  _noPlaneadas++;
                else if (_c.noPlan)    _sinSemana++;
                if (_c.appended && _c.alternatives.length) _sust.push(vehicle.id);
            } else if (typeof tpAutoFeedFromRelease === 'function') {
                tpAutoFeedFromRelease(vehicle, { skipSave: true });
            }
            if (typeof invLogTestUsage === 'function') invLogTestUsage(vehicle, { skipSave: true });
            // Emit per-vehicle event so Power Automate webhook fires with each PDF + photo
            if (typeof emitEvent === 'function') emitEvent('vehicle:released', { vehicle: vehicle, isRetest: false, batch: true });
            count++;
        } catch(e) {
            errors++;
            console.error('Batch release error for VIN ' + vehicle.vin + ':', e);
        }
    });

    // Igual que en approveAndArchive: si el lote no se pudo persistir, no se escriben
    // plan ni inventario — quedarían diciendo que se probó algo que no se archivó.
    if (saveDB() === false) {
        showToast('⚠️ Sin espacio: NO se guardó el lote. Libera espacio en Datos → Sistema y vuelve a intentar.', 'error');
        v7RenderBatchRelease();
        return;
    }
    if (typeof tpSave === 'function') tpSave();
    if (typeof invSave === 'function') invSave();
    refreshAllLists();
    updateProgressBar();

    showToast('Liberados ' + count + ' vehiculos' + (errors > 0 ? ' (' + errors + ' errores)' : ''), count > 0 ? 'success' : 'error');

    // v23: el resultado del crédito ya no se descarta — se dice.
    var _avisos = [];
    if (_noPlaneadas) _avisos.push(_noPlaneadas + ' se agregaron a su semana como pruebas no planeadas');
    if (_sinSemana)   _avisos.push(_sinSemana + ' cayeron en semanas sin plan (cuentan en la cobertura)');
    if (_sinConfig.length) _avisos.push(_sinConfig.length + ' con configuración fuera del plan de producción: ' + _sinConfig.join(', '));
    if (_avisos.length) {
        setTimeout(function() { showToast('Plan: ' + _avisos.join(' · '), 'warning'); }, 1200);
    }
    if (_sust.length && typeof tpCreditChoiceOpen === 'function') {
        // Se pregunta por la primera; el resto queda como no planeada y Mi semana ofrece
        // acomodarlas (🔗 Revisar).
        setTimeout(function() { tpCreditChoiceOpen(_sust[0]); }, 1800);
    }
    if (count > 0 && typeof animateConfetti === 'function') animateConfetti();
    v7RenderBatchRelease();
}

// ╔══════════════════════════════════════════════════════════════════════╗
// ║  [V7-E6] ONE-TAP PRECOND FIELDS                                     ║
// ╚══════════════════════════════════════════════════════════════════════╝

// [v23.4] v7RenderOneTapPrecond se retiró: buscaba los ids tire_pressure_front/rear y
// fuel_type, que nunca existieron, así que jamás pintó nada. Lo reemplazan los chips de
// valores frecuentes de uiNumEnhance (cascadeFrequentValues / cascadeNumSuggest).

// ╔══════════════════════════════════════════════════════════════════════╗
// ║  [V7] INITIALIZATION HOOKS                                           ║
// ╚══════════════════════════════════════════════════════════════════════╝

// Render V7 widgets when COP15 Alta tab loads
(function() {
    var origSwitch = window._switchToCop15Tab;
    // Hook into tab switches to render V7 widgets
    document.addEventListener('click', function(e) {
        var tab = e.target.closest('.tab[data-tab]');
        if (!tab) return;
        var tabName = tab.dataset.tab;
        setTimeout(function() {
            // La tira de "siguiente paso" depende de la pestaña (en Operación la reemplaza la tarjeta).
            if (typeof v7UpdateNextStepBanner === 'function') v7UpdateNextStepBanner();
            if (tabName === 'alta') {
                v7RenderQuickPicks();
                v7RenderSmartConfigs();
            }
            if (tabName === 'seguimiento') {
                if (typeof v7UpdateNextStepBanner === 'function') v7UpdateNextStepBanner();
                cascadeAutoOpenSingle('activeVehSelect', function(v) { return !_opIsReadOnlyStatus(v.status); });
            }
            if (tabName === 'liberacion') {
                v7RenderBatchRelease();
                // [v23.4] H5: abre en la sub-pestaña que tiene trabajo.
                var nReady = db.vehicles.filter(function(v) { return v.status === 'ready-release'; }).length;
                var nPend = db.vehicles.filter(function(v) { return v.status === 'pending-approval'; }).length;
                var rs = document.getElementById('releaseVehSelect');
                if (!nReady && nPend && !(rs && rs.value) && typeof libSwitchSubtab === 'function') libSwitchSubtab('aprobador');
                else if (nReady && !nPend && typeof libSwitchSubtab === 'function') libSwitchSubtab('liberador');
                var inAppr = (document.getElementById('lib-panel-aprobador') || {}).style;
                if (inAppr && inAppr.display !== 'none') cascadeAutoOpenSingle('approvalVehSelect', function(v) { return v.status === 'pending-approval'; });
                else cascadeAutoOpenSingle('releaseVehSelect', function(v) { return v.status === 'ready-release'; });
            }
        }, 100);
    });
})();

// [2.4.0] Ayuda de ✏️ Corregir alta (CASCADE_TOOLTIPS se define más arriba en este archivo).
if (typeof CASCADE_TOOLTIPS !== 'undefined') Object.assign(CASCADE_TOOLTIPS, {
    altaCorrVin: { title: 'VIN corregido',
        text: 'El VIN correcto del vehículo (17 caracteres, sin I, O ni Q). La app revisa el dígito verificador '
            + '(posición 9) y avisa si no cuadra. El vehículo conserva su historial; el VIN anterior queda '
            + 'registrado en la corrección y los demás equipos retiran la copia con el VIN viejo.' },
    altaCorrBuscar: { title: 'Configuración correcta',
        text: 'Escribe palabras para acotar el catálogo (modelo, carrocería, motor, región…) y elige la '
            + 'configuración correcta. "(sin cambio)" deja la actual. Si la regulación cambia en un vehículo '
            + 'ya enviado a aprobación, regresa a Liberación; en uno ya aprobado no se permite.' },
    altaCorrPurpose: { title: 'Propósito',
        text: 'Para qué se hizo la prueba. Solo las registradas como CoP · Emisiones cuentan para la conformidad '
            + 'de la producción (mesa del Validador, estatus del año, REQ de corporativo). Se puede cambiar dentro '
            + 'del mismo formato de prueba (emisiones, formato simple o training); cambiar de formato no es una corrección de alta.' },
    altaCorrMotivo: { title: 'Motivo de la corrección',
        text: 'Qué estaba mal y cómo se detectó. Queda en la línea de tiempo del vehículo y en el historial '
            + 'de cambios, junto con el antes y el después de cada campo.' }
});
