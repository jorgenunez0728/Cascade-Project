// ╔══════════════════════════════════════════════════════════════════════╗
// ║  [3.39.0] OPERACIÓN EN SEIS PASOS (antes: una pregunta por pantalla)  ║
// ╚══════════════════════════════════════════════════════════════════════╝
//
// 2.13.0 puso UNA pregunta por pantalla. Medido en una prueba europea eran 40 pantallas, y
// solo 14 pedían algo que nada más sabe quien opera; 12 pedían lo que la app ya sabe (quién
// tres veces, cuándo tres veces, tanque, ciclo, combustible, reposo). Ahora son seis pasos,
// en el orden en que se hace la prueba, y cada uno pide junto solo lo que hay que medir.
//
// REGLAS:
//  - NO es un segundo formulario. Los pasos muestran los MISMOS campos de siempre, en su
//    lugar: se esconde lo demás con CSS (body.op-cards). Mover un campo a otra capa rompería
//    en silencio el autoguardado, los "faltan N" y los cálculos derivados.
//  - OP_STEPS dice qué se PREGUNTA (`ask`), qué lo pone la app (`auto`) y qué es opcional
//    (`extra`). Un campo nuevo que nadie liste sale como pregunta en el paso de su sección.
//  - Lo que pone la app está A LA VISTA, dice de dónde sale y se cambia con un toque. Se
//    escribe al tocar Guardar, nunca al abrir ni al deslizar: una fecha no se fija porque
//    alguien haya mirado la pantalla. Si la app no lo sabe, lo pregunta.
//  - Guardar = saveProgress (la fusión a tres bandas de siempre) + siguiente paso.
//  - Deslizar SOLO navega; nunca guarda ni decide.
//  - Operación dura días: todo paso se puede dejar para "Después", y al volver se empieza en
//    el primer pendiente.
//  - `opStepsFrom` es PURA: decide pasos, preguntas y pendientes sin tocar el DOM.

var OP_STEPS = [
    { key: 'recepcion', title: 'Recepción',
      ask: ['op_odo', 'fuel_levelin', 'tire_pressure_in', 'battery_soc'],
      auto: ['op_recep', 'op_datetime', 'fuel_typein', 'tank_capacity'], extra: ['op_notes'], half: ['tire_pressure_in', 'battery_soc'] },
    { key: 'precond', title: 'Preacondicionamiento',
      ask: ['tire_pressure', 'fuel_levelpre'],
      auto: ['precond_responsible', 'precond_datetime', 'fuel_typepre', 'precond_cycle'] },
    { key: 'previo', title: 'Después del reposo',
      ask: ['odo_pretest', 'dtc_pending_before', 'dtc_confirmed_before', 'dtc_permanent_before'] },
    { key: 'prueba', title: 'Prueba', when: 'testing',
      ask: ['test_tunnel', 'test_fan_mode', 'test_fan_speed', 'test_battery_soc'],
      auto: ['test_responsible', 'test_datetime', 'soak_time', 'precond_ok'], extra: ['test_verify_notes'] },
    { key: 'celda', title: 'Revisión de la celda', when: 'testing',
      ask: ['test_dyno_on', 'test_inertia_ok', 'test_chains', 'test_slings', 'test_hood', 'test_rear_rollers', 'test_screen'],
      auto: ['test_mex_waitcheck'] },
    { key: 'dyno', title: 'Dinamómetro y VETS', when: 'testing', ask: ['etw', 'tA', 'dA', 'tB', 'dB', 'tC', 'dC'] }
];
// Nunca se piden: el temporizador arranca solo y el flujo del ventilador se calcula.
var OP_STEP_HIDDEN = ['soak_timer_hours', 'test_fan_flow', 'unitSwitch'];
var OP_STEP_BY_ACC = { 'acc-recepcion': 'recepcion', 'acc-precond': 'precond', 'acc-dyno': 'dyno', 'test-verify-card': 'prueba' };
var OP_CARD_SELECTOR = '.form-group, .etw-box, .target-row, [data-card-group], #soak-timer-panel';
var OP_AUTO_LABELS = { op_recep: 'Recibe', op_datetime: 'Fecha', fuel_typein: 'Combustible', tank_capacity: 'Tanque (L)',
    precond_responsible: 'A cargo', precond_datetime: 'Fecha', fuel_typepre: 'Combustible', precond_cycle: 'Ciclo',
    test_responsible: 'A cargo', test_datetime: 'Fecha', soak_time: 'Reposo (h)', precond_ok: 'Cumple preacondicionamiento',
    test_mex_waitcheck: 'FTP75–HWY', simple_operator: 'Operador', simple_datetime: 'Fecha' };
var OP_CARD_SWIPE_PX = 60;

var _opcKept = null;   // lo que se estaba haciendo, para seguir igual si el vehículo se repinta por un cambio remoto
var _opcOff = null;    // vehículo que la persona pidió ver en el formulario (✕): no se vuelve a entrar solo
var _opc = null;   // {vehicleId, steps, idx, final, dir, open:{paso}, sticky:{paso:{campo}}, extra:{paso}, celda}

function _opBlank(v) { return v === null || v === undefined || String(v).trim() === ''; }

/**
 * Los pasos con lo que cada uno pregunta. PURA.
 * defs = OP_STEPS (o el del formato simple). facts = {
 *   status, values:{id: valor}, present:{id: bool}, required:{id: bool}, proposals:{id:{value, why, now}},
 *   open:{paso: bool} ("Cambiar" tocado), sticky:{paso:{id: bool}} (ya se estaba preguntando) }
 * → {steps:[{key, title, index, locked, ask, auto:[{id, value, why, now, pending}], extra, missing}],
 *    pending:[índices], firstPending, unlocked}
 * Un dato que pone la app pasa a pregunta si no hay de dónde sacarlo.
 */
function opStepsFrom(defs, facts) {
    facts = facts || {};
    var val = facts.values || {}, prop = facts.proposals || {}, req = facts.required || {};
    var here = function(id) { return !(facts.present && facts.present[id] === false); };
    var steps = (defs || []).map(function(d, i) {
        // 'testing' = mientras se prueba. Ya en Liberación esos campos no se editan aquí.
        var locked = !!d.when && facts.status !== d.when;
        var open = !!(facts.open && facts.open[d.key]), sticky = (facts.sticky && facts.sticky[d.key]) || {};
        var ask = (d.ask || []).filter(here), auto = [];
        (d.auto || []).filter(here).forEach(function(id) {
            if (open || sticky[id]) { ask.push(id); return; }
            if (!_opBlank(val[id])) { auto.push({ id: id, value: val[id], why: '', now: false, pending: false }); return; }
            var p = prop[id];
            if (p && !_opBlank(p.value)) auto.push({ id: id, value: p.value, why: p.why || '', now: !!p.now, pending: true });
            else ask.push(id);
        });
        var missing = ask.filter(function(id) { return req[id] && _opBlank(val[id]); });
        var porPoner = auto.filter(function(a) { return a.pending && req[a.id]; }).length;
        return { key: d.key, title: d.title, index: i, locked: locked, ask: ask, auto: auto,
                 extra: (d.extra || []).filter(here), half: d.half || [], missing: missing, todo: locked ? 0 : missing.length + porPoner };
    });
    var pending = steps.filter(function(s) { return s.todo > 0; }).map(function(s) { return s.index; });
    return { steps: steps, pending: pending, firstPending: pending.length ? pending[0] : -1,
             unlocked: steps.filter(function(s) { return !s.locked; }).length };
}

/** ¿Se entra solo a los pasos? PURA. pref: 'auto' | true | false. Teléfono o tableta, cualquier rol. */
function opCardsWanted(pref, isTouch) {
    if (pref === true || pref === 'on') return true;
    if (pref === false || pref === 'off') return false;
    return !!isTouch;
}

// ── Lectura del DOM ──────────────────────────────────────────────────────

function _opcRoot() {
    var emi = document.getElementById('op-emissions-block');
    var simple = document.getElementById('op-simple-block');
    if (emi && emi.style.display !== 'none') return emi;
    if (simple && simple.style.display !== 'none') return simple;
    return null;
}

/** ¿El formulario muestra este campo? (ignora lo que esconden los propios pasos y la verificación, que la decide el estado). */
function _opcShown(el, root) {
    for (var n = el; n && n !== root; n = n.parentElement) {
        if (n.style && n.style.display === 'none' && n.id !== 'test-verify-card') return false;
    }
    return true;
}

/** Los bloques del formulario (un campo con su etiqueta, o un grupo) con los campos que llevan. */
function _opcUnits(root) {
    var all = [].slice.call(root.querySelectorAll(OP_CARD_SELECTOR));
    return all.filter(function(el) { return !all.some(function(o) { return o !== el && o.contains(el); }); }).map(function(el) {
        el.classList.add('oc-card');
        return { el: el, shown: _opcShown(el, root), acc: (el.closest('details.acc') || {}).id || '',
                 ids: [].slice.call(el.querySelectorAll('input[id], select[id], textarea[id]')).map(function(x) { return x.id; }) };
    });
}

/** OP_STEPS completo con lo que nadie listó (un campo nuevo sale como pregunta), o el paso del formato simple. */
function _opcDefs(units, isSimple) {
    if (isSimple) {
        var auto = ['simple_operator', 'simple_datetime'], extra = [];   // aquí las notas son casi todo: a la vista
        var ask = []; units.forEach(function(u) { ask = ask.concat(u.ids); });
        return [{ key: 'simple', title: 'Operación', auto: auto, extra: extra,
                  ask: ask.filter(function(id) { return auto.indexOf(id) < 0 && extra.indexOf(id) < 0; }) }];
    }
    var known = {};
    OP_STEP_HIDDEN.forEach(function(id) { known[id] = true; });
    OP_STEPS.forEach(function(s) { [].concat(s.ask || [], s.auto || [], s.extra || []).forEach(function(id) { known[id] = true; }); });
    var more = {};
    units.forEach(function(u) { u.ids.forEach(function(id) { if (!known[id]) (more[OP_STEP_BY_ACC[u.acc] || 'prueba'] = more[OP_STEP_BY_ACC[u.acc] || 'prueba'] || []).push(id); }); });
    return OP_STEPS.map(function(s) { return more[s.key] ? Object.assign({}, s, { ask: s.ask.concat(more[s.key]) }) : s; });
}

function _opcStatus(v) { return (document.getElementById('op_status') || {}).value || (v && v.status) || ''; }
function _opcVal(id) { var x = document.getElementById(id); return x ? x.value : ''; }
function _opcRegion(v) { return ((v && v.config) || {})['REGION'] || ''; }

function _opcFacts(units, vehicle, isSimple) {
    var td = (vehicle && vehicle.testData) || {}, values = {}, present = {}, required = {};
    units.forEach(function(u) { u.ids.forEach(function(id) { values[id] = _opcVal(id); present[id] = u.shown; }); });
    present.test_fan_speed = values.test_fan_mode === 'speed';
    if (typeof histCompleteFields === 'function') histCompleteFields(vehicle).forEach(function(f) {
        if (!f.refId) return;
        var fan = f.refId === 'test_fan_speed';   // su condición se lee en vivo, no de lo guardado
        if (!fan && f.when && !f.when(td, vehicle)) { if (!isSimple) return; }
        if (f.zeroIsBlank && Number(values[f.refId]) === 0) values[f.refId] = '';
        if (!(f.soft && f.soft(td, vehicle))) required[f.refId] = present[f.refId] !== false;
    });
    // Un reposo guardado que no cuadra con las fechas se pregunta (la pista del campo dice cuánto dan).
    var calc = !isSimple && values.soak_time !== '' && typeof cascadeSoakHours === 'function' ? cascadeSoakHours(values.precond_datetime, values.test_datetime) : null;
    var sticky = Object.assign({}, _opc.sticky);
    if (calc !== null && Math.abs(calc - parseFloat(values.soak_time)) > 1) sticky.prueba = Object.assign({ soak_time: true }, sticky.prueba);
    return { status: _opcStatus(vehicle), values: values, present: present, required: required, open: _opc.open, sticky: sticky,
        proposals: typeof opProposals === 'function' ? opProposals(vehicle, db.vehicles, {
            user: typeof authGetCurrentUserName === 'function' ? authGetCurrentUserName('') : '', now: nowLocalDatetimeValue(),
            precondAt: values.precond_datetime, testAt: values.test_datetime, region: _opcRegion(vehicle),
            required: typeof cascadeSoakRequired === 'function' ? cascadeSoakRequired(vehicle) : null }) : {} };
}

function _opcVehicleById(id) { return (db.vehicles || []).find(function(v) { return v.id == id; }); }
function _opcVehicle() { return _opc && _opcVehicleById(_opc.vehicleId); }

function _opcRebuild() {
    var root = _opcRoot(), v = _opcVehicle();
    if (!root) return { steps: [], pending: [], firstPending: -1, unlocked: 0 };
    var simple = root.id === 'op-simple-block';
    _opc.units = _opcUnits(root);
    var r = opStepsFrom(_opcDefs(_opc.units, simple), _opcFacts(_opc.units, v, simple));
    _opc.steps = r.steps;
    return r;
}

// ── Entrar / salir ───────────────────────────────────────────────────────

/** Teléfono o tableta (el dedo es lo que captura; en computadora sigue el formulario). */
function _opcIsTouch() {
    try { return window.matchMedia('(max-width: 1024px) and (pointer: coarse)').matches; } catch (e) { return false; }
}

/** Preferencia vigente. A quien apagó las 40 tarjetas se le ofrecen UNA vez los seis pasos. */
function _opcPref() {
    if (typeof uiPref !== 'function') return 'auto';
    if (uiPref('cardModeV') !== 2) { if (uiPref('cardMode') === false) uiPref('cardMode', 'auto'); uiPref('cardModeV', 2); }
    return uiPref('cardMode');
}

/** Lo llama loadVehicle: entra solo si corresponde. */
function opCardsAuto() {
    if (_opcOff !== null && _opcOff != activeVehicleId) _opcOff = null;
    if (_opcOff === null && opCardsWanted(_opcPref(), _opcIsTouch())) opCardsEnter();
    else if (_opc) opCardsExit();
}

function opCardsEnter(opts) {
    opts = opts || {};
    if (!activeVehicleId || !_opcRoot()) return false;
    var vehicle = _opcVehicleById(activeVehicleId);
    if (!vehicle) return false;
    if (typeof _opIsReadOnlyStatus === 'function' && _opIsReadOnlyStatus(vehicle.status)) return false;
    if (opts.remember && typeof uiPref === 'function') { uiPref('cardMode', true); uiPref('cardModeV', 2); }
    _opc = { vehicleId: vehicle.id, steps: [], idx: 0, final: false, dir: 1, open: {}, sticky: {}, extra: {}, celda: false };
    _opcOff = null;
    var k = _opcKept; _opcKept = null;
    if (k && k.vehicleId === vehicle.id && Date.now() - k.at < 3000) ['open', 'sticky', 'extra', 'celda'].forEach(function(p) { _opc[p] = k[p]; }); else k = null;
    document.body.classList.add('op-cards');
    _opcChrome();
    var r = _opcRebuild();
    // Se empieza en el primer pendiente; si no hay, en el resumen con el siguiente paso.
    if (r.firstPending >= 0 && !(k && k.final)) _opcGo(r.firstPending, 1); else _opcFinal();
    return true;
}

/** Sale al formulario completo. `off` = no volver a entrar solo en este equipo. */
function opCardsExit(opts) {
    if (!_opc) return;
    _opcClear();
    ['oc-final', 'oc-head', 'oc-foot', 'oc-step', 'oc-auto'].forEach(function(id) { var e = document.getElementById(id); if (e) e.remove(); });
    document.body.classList.remove('op-cards', 'oc-at-final');
    if (opts && (opts.user || opts.off)) _opcOff = _opc.vehicleId;
    _opc = null;
    if (opts && opts.off && typeof uiPref === 'function') {
        uiPref('cardMode', false);
        if (typeof showToast === 'function') showToast('En este equipo Operación abrirá siempre el formulario completo. Para volver a los pasos: botón 📇.', 'info', 6000);
    }
    if (typeof opSectionsRender === 'function') { try { opSectionsRender(_opcVehicleById(activeVehicleId), false); } catch (e) {} }
}

// ── Pintar ───────────────────────────────────────────────────────────────

function _opcClear() {
    [].slice.call(document.querySelectorAll('.oc-card')).forEach(function(el) { el.classList.remove('oc-current', 'oc-in', 'oc-in-back', 'oc-half', 'oc-row'); });
}

function _opcChrome() {
    if (!document.getElementById('oc-head')) {
        var h = document.createElement('div');
        h.id = 'oc-head';
        h.className = 'oc-head';
        document.body.appendChild(h);
    }
    if (!document.getElementById('oc-foot')) {
        var f = document.createElement('div');
        f.id = 'oc-foot';
        f.className = 'oc-foot';
        f.innerHTML =
            '<button type="button" class="oc-back" onclick="opCardsBack()" aria-label="Paso anterior">‹</button>' +
            '<button type="button" class="oc-later" onclick="opCardsLater()" title="Avanzar sin guardar este paso">Después</button>' +
            '<button type="button" class="oc-save" onclick="opCardsSave()">Guardar ▸</button>';
        document.body.appendChild(f);
        _opcSwipe();
    }
    // Título y lo que pone la app, antes de los campos; la observación opcional, después.
    var root = _opcRoot();
    ['oc-step', 'oc-auto'].forEach(function(id) {
        var e = document.getElementById(id);
        if (e && e.parentNode !== root) { e.remove(); e = null; }
        if (!e) { e = document.createElement('div'); e.id = id; e.className = id; if (id === 'oc-step') root.insertBefore(e, root.firstChild); else root.appendChild(e); }
    });
}

function _opcHeader() {
    var head = document.getElementById('oc-head');
    if (!head || !_opc) return;
    var v = _opcVehicle() || {}, vin = String(v.vin || ''), n = _opc.steps.length || 1;
    var tail = vin.length > 8 ? '…' + vin.slice(-8) : vin;
    var c = _opc.final ? null : _opc.steps[_opc.idx];
    var where = !c ? 'Resumen' : (n > 1 ? 'Paso ' + (_opc.idx + 1) + ' de ' + n + ' · ' : '') + c.title;
    var segs = _opc.steps.map(function(s) {
        var done = !s.locked && s.todo === 0;
        return '<button type="button" class="oc-seg' + (c && c.key === s.key ? ' is-here' : '') + (s.locked ? ' is-locked' : '') + '"' + (s.locked ? ' disabled' : '') +
            ' onclick="opCardsGoSection(' + s.index + ')" aria-label="' + escapeHtml((s.locked ? s.title + ': se captura durante la prueba' : 'Ir a ' + s.title + (done ? ' (completo)' : ''))) + '">' +
            '<span class="oc-seg-bar"><span class="oc-seg-fill" style="transform:scaleX(' + (done ? 1 : 0) + ')"></span></span></button>';
    }).join('');
    head.innerHTML =
        '<div class="oc-head-row">' +
            '<button type="button" class="oc-x" onclick="opCardsExit({ user: true })" aria-label="Ver el formulario completo">✕</button>' +
            '<div class="oc-head-what"><b>' + escapeHtml(tail) + '</b> · Operación<div class="oc-head-sub">' + escapeHtml(where) + '</div></div>' +
            '<div class="oc-saved" id="oc-saved" aria-live="polite"></div>' +
            (typeof fbPresenceChipHTML === 'function' && v.id !== undefined ? fbPresenceChipHTML('veh:' + v.id, { here: true, screen: 'Operación' }) : '') +
            (typeof fbVehChipHTML === 'function' ? fbVehChipHTML(v.id !== undefined ? v : null, { compact: true }) : '') +
        '</div>' +
        '<div class="oc-segs">' + segs + '</div>';
}

/** Cómo se lee un valor en "Lo pone la app". */
function _opcSay(a) {
    if (a.pending && a.now) return 'ahora';
    var el = document.getElementById(a.id), v = String(a.value);
    if (el && el.tagName === 'SELECT') { var o = [].filter.call(el.options, function(x) { return x.value === v; })[0]; return o ? o.textContent.trim() : v; }
    var m = /^(\d{4})-(\d\d)-(\d\d)T(\d\d:\d\d)/.exec(v);
    return m ? m[3] + '/' + m[2] + ' ' + m[4] : v;
}

/** Título del paso y lo que conviene saber antes de capturar. */
function _opcStepHTML(s) {
    var v = _opcVehicle(), h = '<h2 class="oc-step-title">' + escapeHtml(s.title) + '</h2>';
    if (s.key === 'precond') h += '<p class="oc-note">Al guardar empieza a contar el reposo.</p>' + _opcDynoNote(v);
    if (s.key === 'previo') h += _opcSoakNote(v);
    if (s.key === 'prueba') {
        var t = [['ETW', 'etw', 'kg'], ['A', 'tA', 'N'], ['B', 'tB', ''], ['C', 'tC', '']].filter(function(x) { return !_opBlank(_opcVal(x[1])) && Number(_opcVal(x[1])) !== 0; });
        if (t.length) h += '<p class="oc-note"><b>Carga en el dinamómetro:</b> ' + t.map(function(x) {
            return x[0] + ' ' + escapeHtml(_opcVal(x[1])) + (x[2] && (typeof currentUnitSystem === 'undefined' || currentUnitSystem === 'SI') ? ' ' + x[2] : ''); }).join(' · ') + '</p>';
        h += _opcDynoNote(v, t.length > 0);
    }
    if (s.key === 'celda') {
        var faltan = s.missing.length;
        h += '<p class="oc-note">Revisa cada punto en la celda. Si algo no está bien, tócalo en la lista.</p>' +
             (faltan ? '<button type="button" class="btn-primary oc-allok" onclick="opCardsCellAllOk()">✓ Todo conforme</button>' : '<p class="oc-note oc-note-ok">✓ Los ' + s.ask.length + ' puntos están contestados.</p>');
    }
    if (s.key === 'dyno') {
        var vt = v && v.testData && v.testData.vets;
        h += vt ? '<p class="oc-note oc-note-ok">✓ Prueba VETS #' + escapeHtml(String(vt.testNumber || '')) + ' adjunta: estos valores salen de ahí.</p>'
                : '<button type="button" class="btn-primary oc-allok" onclick="opCardsAttachVets()">' + (vqTouch() ? '📷 Leer el reporte de VETS' : '📎 Adjuntar prueba VETS') + '</button>' +
                  '<p class="oc-note">Llena esta pantalla, la fecha de la prueba y los gases de Liberación. Si no la tienes, escribe los valores:</p>';
    }
    return h;
}

/**
 * [3.42.0] Europa: los números son los del ICMS de ESA unidad, y hacen falta desde que se sube al dinamómetro
 * a preacondicionar. Sin ellos, primero se carga su ICMS (basta una foto).
 */
function _opcDynoNote(v, sinNumeros) {
    var id = v ? escapeHtml(String(v.id)) : '', d = typeof homoDynoFor === 'function' ? homoDynoFor(v) : null;
    if (d) return (sinNumeros ? '' : '<p class="oc-note"><b>Carga en el dinamómetro:</b> A ' + d.a + ' · B ' + d.b + ' · C ' + d.c + ' · inercia ' + d.inertia + ' kg</p>') +
        '<button type="button" class="btn-secondary oc-allok" onclick="homoDynoOpen(\'' + id + '\')">🎯 Verlos en grande</button>';
    if (v && typeof homoNeedsIcms === 'function' && homoNeedsIcms(v)) return '<button type="button" class="btn-secondary oc-allok" onclick="homoIcmsAttach(\'' + id + '\')">📷 Falta su ICMS</button><p class="oc-note">Sin él no se sabe con qué números va el dinamómetro, y la prueba no cuenta para CoP.</p>';
    return '';
}

/** Cuánto lleva en reposo, calculado del preacondicionamiento (nada que iniciar a mano). */
function _opcSoakState(v) {
    var req = (typeof cascadeSoakRequired === 'function' && cascadeSoakRequired(v)) || null;
    if (!req || typeof siteSoakStatus !== 'function') return { state: 'sin-regla' };
    return Object.assign({ req: req }, siteSoakStatus({ preconditioning: { datetime: _opcVal('precond_datetime') } }, req.hours, Date.now(), req.max));
}
function _opcSoakNote(v) {
    var st = _opcSoakState(v), req = st.req, at = _opcVal('precond_datetime');
    if (!req) return '';
    var pide = (req.max ? 'de ' + req.hours + ' a ' + req.max + ' h' : req.hours + ' h') + (req.label && req.label !== 'mínimo del laboratorio' ? ' (' + req.label + ')' : '');
    if (st.state === 'sin-precon') return '<p class="oc-note oc-note-warn">Falta guardar el preacondicionamiento: sin su hora no se puede contar el reposo.</p>';
    if (st.state === 'reposando') {
        var min = Math.max(1, Math.round(st.leftH * 60)), d = new Date(st.endsAt);
        return '<p class="oc-note oc-note-warn"><b>⏳ En reposo: faltan ' + (min >= 60 ? Math.floor(min / 60) + ' h ' : '') + (min % 60) + ' min.</b> Queda listo el ' +
            escapeHtml(d.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric' }) + ' a las ' + d.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })) + '. Pide ' + escapeHtml(pide) + '.</p>';
    }
    var h = cascadeSoakHours(at, nowLocalDatetimeValue());
    if (st.state === 'vencido') {
        return '<p class="oc-note oc-note-bad" role="alert"><b>⚠️ El reposo se venció: lleva ' + h + ' h y el máximo son ' + req.max + ' h.</b> Hay que preacondicionar de nuevo la unidad y guardar la nueva fecha en el paso Preacondicionamiento.</p>';
    }
    return '<p class="oc-note oc-note-ok">✓ Reposo cumplido' + (h !== null ? ': lleva ' + h + ' h' : '') + '. Pide ' + escapeHtml(pide) + '.</p>';
}

/**
 * "Lo pone la app", ARRIBA de las preguntas: quien guarda tiene que haberlo visto, y abajo lo
 * tapaba el pie. Compacto: qué valor, y en un renglón de dónde salió lo que no es obvio.
 */
function _opcAutoHTML(s) {
    if (!s.auto.length) return '';
    var por = {};
    s.auto.forEach(function(a) { if (a.pending && a.why && !a.now && a.why !== 'tu sesión') (por[a.why] = por[a.why] || []).push(OP_AUTO_LABELS[a.id] || a.id); });
    return '<div class="oc-auto-box"><div><span class="oc-auto-t">Lo pone la app:</span> ' + s.auto.map(function(a) {
            return '<span class="oc-auto-i">' + escapeHtml(OP_AUTO_LABELS[a.id] || a.id) + ' <b>' + escapeHtml(_opcSay(a)) + '</b></span>'; }).join(' · ') + '</div>' +
        Object.keys(por).map(function(w) { return '<div class="oc-auto-why">' + escapeHtml(por[w].join(' y ') + ': ' + w) + '</div>'; }).join('') +
        '<button type="button" class="oc-change" onclick="opCardsEditAuto()">✏️ Cambiar</button></div>';
}

function _opcExtraHTML(s) {
    if (!s.extra.length || _opc.extra[s.key] || s.extra.some(function(id) { return !_opBlank(_opcVal(id)); })) return '';
    return '<button type="button" class="oc-exit-link" onclick="opCardsShowExtra()">＋ Agregar una observación</button>';
}

/** Pinta el paso actual: qué campos se ven, el título y lo que pone la app. */
function _opcPaint(anim) {
    var s = _opc.steps[_opc.idx];
    if (!s) return;
    var verExtra = _opc.extra[s.key] || s.extra.some(function(id) { return !_opBlank(_opcVal(id)); });
    _opcClear();
    var cls = anim === 0 ? '' : (anim < 0 ? 'oc-in-back' : 'oc-in');
    _opc.units.forEach(function(u) {
        var ask = u.ids.some(function(id) { return s.ask.indexOf(id) >= 0; });
        if (!ask && !(verExtra && u.ids.some(function(id) { return s.extra.indexOf(id) >= 0; }))) return;
        // La sección de cada campo tiene que estar abierta (y la verificación, a la vista).
        var acc = u.el.closest('details');
        if (acc && !acc.open) acc.open = true;
        u.el.classList.add('oc-current');
        if (cls) u.el.classList.add(cls);
        if (u.ids.every(function(id) { return s.half.indexOf(id) >= 0; })) u.el.classList.add('oc-half');
        if (s.key === 'celda') u.el.classList.add('oc-row');
    });
    var t = document.getElementById('oc-step'), a = document.getElementById('oc-auto');
    if (t) { t.innerHTML = _opcStepHTML(s) + _opcAutoHTML(s); t.classList.remove('oc-in', 'oc-in-back'); if (cls) { void t.offsetWidth; t.classList.add(cls); } }
    if (a) a.innerHTML = _opcExtraHTML(s);
    _opc.sig = _opcSig(s);
    _opcHeader();
}
function _opcSig(s) { return JSON.stringify([s.key, s.ask, s.auto, s.missing.length, s.locked]); }

/** Tras teclear o elegir algo: si cambia lo que se pregunta, se repinta sin mover la pantalla. */
var _opcSoonT = null;
function _opcSoon() {
    if (!_opc || _opc.final || _opc.saving) return;
    clearTimeout(_opcSoonT);
    _opcSoonT = setTimeout(function() {
        if (!_opc || _opc.final) return;
        var key = (_opc.steps[_opc.idx] || {}).key;
        _opcRebuild();
        var s = _opc.steps[_opc.idx];
        if (s && s.key === key && _opcSig(s) !== _opc.sig) _opcPaint(0);
    }, 60);
}

function _opcGo(i, dir) {
    if (!_opc) return;
    var r = _opcRebuild();
    var fin = document.getElementById('oc-final');
    if (i >= r.steps.length || !r.steps[i] || r.steps[i].locked) { _opcFinal(); return; }
    if (fin) fin.remove();
    document.body.classList.remove('oc-at-final');
    _opc.final = false;
    _opc.idx = Math.max(0, i);
    _opc.dir = dir || 1;
    // Lo que se pregunta al entrar se sigue preguntando aunque ya tenga valor: si no, el campo
    // desaparecería de la pantalla mientras se está contestando.
    var s = r.steps[_opc.idx];
    _opc.sticky[s.key] = _opc.sticky[s.key] || {};
    s.ask.forEach(function(id) { _opc.sticky[s.key][id] = true; });
    _opcPaint(_opc.dir);
    var back = document.querySelector('#oc-foot .oc-back');
    if (back) back.disabled = _opc.idx === 0;
    try { window.scrollTo(0, 0); } catch (e) {}
}

function _opcFinal() {
    _opc.final = true;
    document.body.classList.add('oc-at-final');
    var r = _opcRebuild();
    var host = document.getElementById('op-content');
    var fin = document.getElementById('oc-final');
    if (!fin) { fin = document.createElement('div'); fin.id = 'oc-final'; fin.className = 'oc-final'; host.appendChild(fin); }
    var v = _opcVehicle(), cur = _opcStatus(v), pend = r.pending.map(function(i) { return r.steps[i]; });
    var step = (typeof OP_NEXT_STEPS !== 'undefined') ? OP_NEXT_STEPS[cur] : null;
    var porProbar = r.unlocked < r.steps.length && cur !== 'ready-release';
    var _sk = porProbar ? _opcSoakState(v).state : 'listo', reposa = _sk !== 'listo';
    var h = '<div class="oc-final-title">' + (pend.length ? 'Te falta' + (pend.length === 1 ? ' 1 paso' : 'n ' + pend.length + ' pasos') : _sk === 'vencido' ? 'El reposo se venció' : reposa ? 'Capturado. Falta el reposo' : porProbar ? '✓ Listo para probar' : '✓ Todo capturado') + '</div>';
    if (pend.length) {
        h += '<button type="button" class="btn-primary oc-next" onclick="opCardsResume()">Seguir con lo que falta ▸</button><div class="oc-final-list">' + pend.map(function(s) {
            var que = s.missing.map(_opcLabel).concat(s.auto.filter(function(a) { return a.pending; }).map(function(a) { return OP_AUTO_LABELS[a.id] || a.id; }));
            return '<button type="button" class="miss-link oc-final-sec" onclick="opCardsResume(' + s.index + ')"><b>' + escapeHtml(s.title) + '</b> <span class="u-muted">· ' +
                escapeHtml(que.slice(0, 3).join(', ') + (que.length > 3 ? ' y ' + (que.length - 3) + ' más' : '')) + '</span> ›</button>';
        }).join('') + '</div><p class="oc-final-hint">Puedes dejarlo para después: la próxima vez empieza por el primero.</p>';
    }
    if (porProbar) h += _opcSoakNote(v);
    if (step) {
        h += '<button type="button" class="' + (pend.length || reposa ? 'btn-secondary' : 'btn-primary') + ' oc-next" onclick="opCardsAdvance()">' + escapeHtml(step.label) + '</button>' +
             '<div class="oc-final-hint">' + escapeHtml(step.hint) + '</div>';
    }
    h += '<button type="button" class="oc-exit-link" onclick="opCardsExit({ user: true })">Ver el formulario completo</button>' +
         '<button type="button" class="oc-exit-link" onclick="opCardsExit({ off: true })">Usar siempre el formulario en este equipo</button>';
    fin.innerHTML = h;
    fin.classList.remove('oc-in'); void fin.offsetWidth; fin.classList.add('oc-in');
    _opcHeader();
    try { window.scrollTo(0, 0); } catch (e) {}
}

/** Nombre de un campo como se lee en el formulario. */
function _opcLabel(id) {
    var f = (typeof histCompleteFields === 'function' ? histCompleteFields(_opcVehicle()) : []).filter(function(x) { return x.refId === id; })[0];
    return f ? f.label : (OP_AUTO_LABELS[id] || id);
}

// ── Acciones ─────────────────────────────────────────────────────────────

/** Escribe en el formulario lo que propone la app para este paso (se llama solo desde un toque). */
function _opcFillAuto(s) {
    s.auto.filter(function(a) { return a.pending; }).forEach(function(a) {
        // El reposo se deja marcado como calculado: si VETS corrige la hora, se recalcula.
        cascadeSetField(a.id, a.now ? nowLocalDatetimeValue() : a.value);
        if (a.id === 'soak_time') { var e = document.getElementById('soak_time'); if (e) e.setAttribute('data-auto', '1'); }
    });
}

/** Guardar el paso: lo que se preguntó + lo que pone la app, y al siguiente. */
function opCardsSave() {
    if (!_opc || _opc.final) return;
    var s = _opcRebuild().steps[_opc.idx];
    if (!s) return;
    if (s.missing.length) {
        s.missing.forEach(function(id) { var x = document.getElementById(id); if (x) uiFieldError(x, 'Falta este dato.'); });
        uiFocusFirstInvalid(document.getElementById('op-content'));
        showToast('Falta: ' + s.missing.map(_opcLabel).join(', ') + '. Si todavía no lo tienes, toca "Después".', 'warning', 5000);
        return;
    }
    _opc.saving = true;
    var opts = { silent: true };
    try {
        _opcFillAuto(s);
        if (s.key === 'celda' && _opc.celda) {
            var ok = cascadeCellConforms(_opcRegion(_opcVehicle())), mal = s.ask.filter(function(id) { return ok[id] && _opcVal(id) !== ok[id]; });
            opts.event = { action: 'Revisión de la celda: ' + (mal.length ? 'con observaciones en ' + mal.map(_opcLabel).join(', ') : 'todo conforme'), data: { celda: true, fuera: mal } };
            _opc.celda = false;
        }
        if (typeof saveProgress === 'function') saveProgress(opts);
        if (s.key === 'precond') _opcSoakStart(_opcVehicleById(activeVehicleId));
    } finally { if (_opc) _opc.saving = false; }
    if (!_opc) return;   // saveProgress puede recargar el vehículo si llegó algo de otro equipo
    _opc.open[s.key] = false; _opc.sticky[s.key] = null; _opc.extra[s.key] = false;
    var i = _opc.idx;
    _opcGo(_opcNextIdx(i), 1);
    var m = document.getElementById('oc-saved');
    if (m) { m.textContent = '✓ Guardado'; m.classList.remove('is-on'); void m.offsetWidth; m.classList.add('is-on'); }
}

/** El siguiente pendiente hacia adelante; si no hay, el resumen. Un paso ya completo no se repite. */
function _opcNextIdx(i) {
    var r = _opcRebuild();
    var nx = r.pending.filter(function(p) { return p > i; })[0];
    return nx === undefined ? r.steps.length : nx;
}

/** El temporizador de este equipo arranca solo al guardar el preacondicionamiento, si está libre. */
function _opcSoakStart(v) {
    try {
        if (typeof soakTimerStart !== 'function' || _soakTimer.running || localStorage.getItem('kia_soak_timer')) return;
        var req = cascadeSoakRequired(v), at = Date.parse(_opcVal('precond_datetime'));
        // Solo si el preacondicionamiento es de ahora: capturado tarde, el temporizador mentiría.
        if (!req || !at || Math.abs(Date.now() - at) > 10 * 60000) return;
        var sel = document.getElementById('soak_timer_hours');
        if (!sel || ![].some.call(sel.options, function(o) { return parseFloat(o.value) === req.hours; })) return;
        sel.value = String(req.hours);
        soakTimerStart();
    } catch (e) { console.warn('reposo:', e); }
}

function opCardsLater() {
    if (!_opc || _opc.final) return;
    var r = _opcRebuild(), nx = _opc.idx + 1;
    _opcGo(nx < r.steps.length ? nx : r.steps.length, 1);
}
/** Retomar lo pendiente (desde el resumen). */
function opCardsResume(i) {
    if (!_opc) return;
    var r = _opcRebuild();
    _opcGo(typeof i === 'number' ? i : (r.firstPending >= 0 ? r.firstPending : 0), 1);
}
function opCardsBack() {
    if (!_opc) return;
    if (_opc.final) { _opcGo(Math.max(0, _opcRebuild().unlocked - 1), -1); return; }
    if (_opc.idx > 0) _opcGo(_opc.idx - 1, -1);
}
function opCardsGoSection(i) { if (_opc) _opcGo(i, i >= _opc.idx || _opc.final ? 1 : -1); }

/** ✏️ Cambiar: lo que pone la app se vuelve pregunta, ya con su valor escrito. */
function opCardsEditAuto() {
    if (!_opc || _opc.final) return;
    var s = _opcRebuild().steps[_opc.idx];
    _opcFillAuto(s);
    _opc.open[s.key] = true;
    _opcRebuild(); _opcPaint(0);
    var f = s.auto[0] && document.getElementById(s.auto[0].id), c = f && f.closest('.oc-card');
    if (c && c.scrollIntoView) c.scrollIntoView({ behavior: 'smooth', block: 'center' });
}
function opCardsShowExtra() {
    if (!_opc || _opc.final) return;
    var s = _opc.steps[_opc.idx];
    _opc.extra[s.key] = true; _opcPaint(0);
    var x = document.getElementById(s.extra[0]); if (x) x.focus();
}
/** ✓ Todo conforme: marca lo que falta. Queda a la vista; se afirma al tocar Guardar. */
function opCardsCellAllOk() {
    if (!_opc) return;
    cascadeCellAllOk();
    _opcRebuild(); _opcPaint(0);
}

/** [3.42.0] La unidad abierta acaba de recibir su ICMS: los Target vacíos se llenan y el paso se repinta. */
function opCardsAfterIcms(v) {
    if (cascadePrefillTargetsFromHomolog(v) && typeof markUnsaved === 'function') markUnsaved();
    if (_opc) { _opcRebuild(); _opcPaint(0); }
}

/** 📎 Adjuntar VETS desde el paso: primero se guarda lo tecleado, para compararlo contra el archivo. */
function opCardsAttachVets() {
    if (!_opc) return;
    saveProgress({ silent: true });
    vetsAttachStart('operacion');
}

/**
 * VETS ya quedó adjunta: se recarga el formulario. Si corrigió la hora de la prueba, el reposo que
 * había calculado la app se recalcula; y si con esa hora ya no cumple, el "Cumple: Sí" que puso la
 * app se quita y se pregunta.
 */
function opCardsAfterVets(prevTestAt) {
    var key = opCardsCurrentKey(), v = _opcVehicleById(activeVehicleId);
    var pre = ((v && v.testData && v.testData.preconditioning) || {}), dt = (v && v.testData && v.testData.testDatetime) || '';
    var era = cascadeSoakHours(pre.datetime, prevTestAt), es = cascadeSoakHours(pre.datetime, dt);
    loadVehicle();
    if (era !== null && es !== null && es !== era && Number(pre.soakTimeH) === era) {
        cascadeSetField('soak_time', es);
        var ver = cascadePrecondVerdict(es, cascadeSoakRequired(v));
        if (ver && ver.value !== 'yes' && _precondIsOk(pre.ok)) {
            cascadeSetField('precond_ok', '');
            key = 'prueba';
            showToast('Con la hora de VETS el reposo es de ' + es + ' h. ' + ver.text + ' Contesta si cumple el preacondicionamiento.', 'warning', 9000);
        }
        saveProgress({ silent: true });
    }
    setTimeout(function() { if (!_opc && key) opCardsEnter(); if (key) opCardsGoToKey(key); }, 120);
}

/** El "Siguiente paso" de siempre; al iniciar la prueba se abren los pasos que faltaban. */
function opCardsAdvance() {
    if (!_opc) return;
    if (typeof opAdvance === 'function') opAdvance();
    setTimeout(function() {
        if (!_opc) return;
        var tab = document.querySelector('#platform-cop15 .tab.active');
        if (!tab || tab.getAttribute('data-tab') !== 'seguimiento') { opCardsExit(); return; }
        var antes = _opc.steps.filter(function(s) { return !s.locked; }).length, r = _opcRebuild();
        if (r.unlocked > antes) _opcGo(antes, 1); else _opcFinal();
    }, 250);
}

// Deslizar SOLO navega (nunca guarda). Enter = siguiente campo del paso; en el último, Guardar.
function _opcSwipe() {
    if (window._opcSwipeOn) return;
    window._opcSwipeOn = true;
    var x0 = null, y0 = null;
    document.addEventListener('touchstart', function(e) {
        if (!_opc || !e.touches || e.touches.length !== 1) return;
        if (e.target.closest && e.target.closest('#oc-head, #oc-foot, .ui-num-row, input[type=range]')) { x0 = null; return; }
        x0 = e.touches[0].clientX; y0 = e.touches[0].clientY;
    }, { passive: true });
    document.addEventListener('touchend', function(e) {
        if (!_opc || x0 === null || !e.changedTouches) return;
        var dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
        x0 = null;
        if (Math.abs(dx) < OP_CARD_SWIPE_PX || Math.abs(dx) < 2 * Math.abs(dy)) return;
        if (dx < 0) opCardsLater(); else opCardsBack();
    }, { passive: true });
    document.addEventListener('keydown', function(e) {
        if (!_opc || e.key !== 'Enter' || e.isComposing) return;
        var t = e.target;
        if (!t || !t.closest || !t.closest('.oc-current') || t.tagName === 'TEXTAREA' || t.tagName === 'BUTTON') return;
        e.preventDefault();
        var L = [].slice.call(document.querySelectorAll('.oc-current input:not([type=range]):not([type=checkbox])')).filter(function(x) { return !x.disabled && x.offsetParent; });
        var nx = L[L.indexOf(t) + 1];
        if (nx) nx.focus(); else { t.blur(); opCardsSave(); }
    }, true);
    ['input', 'change'].forEach(function(ev) {
        document.addEventListener(ev, function(e) {
            if (!_opc || !e.target.closest || !e.target.closest('#op-content')) return;
            if (!_opc.saving && !_opc.final && (_opc.steps[_opc.idx] || {}).key === 'celda') _opc.celda = true;   // hubo revisión: deja su renglón al guardar
            _opcSoon();
        });
    });
}

/** ¿El modo tarjetas está activo? (para pruebas y para quien necesite saberlo) */
function opCardsActive() { return !!_opc; }

/** El paso que se ve ahora (su llave), o '' si no hay pasos. */
function opCardsCurrentKey() {
    if (!_opc || _opc.final) return '';
    var s = _opc.steps[_opc.idx];
    return s ? s.key : '';
}

/** [3.19.0] Ir al paso con esa llave: repintar por un cambio remoto no salta de paso. */
function opCardsGoToKey(key) {
    if (!_opc || !key) return false;
    var s = _opcRebuild().steps.filter(function(x) { return x.key === key; })[0];
    if (!s || s.locked) return false;
    _opcGo(s.index, 1);
    return true;
}

// ── Ganchos ──────────────────────────────────────────────────────────────
// Se envuelven (mismo patrón que firebase-sync con saveDB) en vez de tocar funciones
// largas con varias salidas tempranas.
(function() {
    var _origLoad = window.loadVehicle;
    if (typeof _origLoad === 'function') {
        window.loadVehicle = function() {
            if (_opc) { if (_opc.vehicleId == activeVehicleId || _opc.vehicleId == (document.getElementById('activeVehSelect') || {}).value) _opcKept = Object.assign({ at: Date.now() }, _opc); opCardsExit(); }
            var r = _origLoad.apply(this, arguments);
            // Después de que se pinten fichas y controles numéricos.
            setTimeout(function() { try { opCardsAuto(); } catch (e) { console.warn('opCardsAuto:', e); } }, 60);
            return r;
        };
    }
    // "Ir al campo" (lista de faltantes al avanzar) con los pasos abiertos = ir a SU paso, con el
    // campo a la vista aunque sea de los que pone la app.
    var _origGoTo = window.cascadeGoToField;
    if (typeof _origGoTo === 'function') {
        window.cascadeGoToField = function(id) {
            var s = _opc && _opcRebuild().steps.filter(function(x) {
                return !x.locked && (x.ask.indexOf(id) >= 0 || x.auto.some(function(a) { return a.id === id; }));
            })[0];
            if (s) {
                (_opc.sticky[s.key] = _opc.sticky[s.key] || {})[id] = true;
                _opcGo(s.index, 1);
                var el = document.getElementById(id), c = el && el.closest('.oc-card');
                if (c) setTimeout(function() { c.scrollIntoView({ behavior: 'smooth', block: 'center' }); try { el.focus({ preventScroll: true }); } catch (e) {} }, 220);
                return;
            }
            return _origGoTo.apply(this, arguments);
        };
    }
    var _origSwitch = window.switchPlatform;
    if (typeof _origSwitch === 'function') {
        window.switchPlatform = function(platform) {
            if (_opc && platform !== 'cop15') opCardsExit();
            return _origSwitch.apply(this, arguments);
        };
    }
    document.addEventListener('click', function(e) {
        if (!_opc) return;
        var t = e.target && e.target.closest && e.target.closest('#platform-cop15 .tab[data-tab]');
        if (t && t.getAttribute('data-tab') !== 'seguimiento') opCardsExit();
    }, true);
})();
