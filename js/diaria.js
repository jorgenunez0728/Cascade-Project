// ╔══════════════════════════════════════════════════════════════════════╗
// ║  [3.40.0] HOY Y MAÑANA + LLEGÓ UNA UNIDAD                             ║
// ╚══════════════════════════════════════════════════════════════════════╝
//
// Qué va hoy en la celda, qué va mañana y qué unidades están esperando. El laboratorio
// decide a diario qué unidad se prepara: lo preparado hoy es lo que se prueba mañana, así
// que la lista de mañana NO se captura — se DERIVA de la hora del preacondicionamiento y
// del reposo (siteSoakStatus + tpSoakHoursFor). No guarda nada propio y no necesita un plan.
//
// "Llegó una unidad" es el alta que empieza por el VIN: propone la configuración por lo que
// ya se registró con VINes parecidos, dice si esa unidad sirve (si a su familia le faltan
// pruebas) y la lleva directo a prepararla. Escribe SOLO con cascadeRegisterVehicle.
//
// REGLAS:
//  - diaModel, diaNeedFrom, diaVinProposals, diaVinYearFrom, diaVinHits y diaCardHTML son PURAS.
//  - "¿Sirve?" compone las definiciones que ya existen (tpCopReqSummary para corporativo,
//    tpTireGroupFor para las reglas del laboratorio). Aquí no se calcula ningún REQ.
//  - Una unidad ya registrada no se cuenta contra sí misma.
//  - El VIN propone, nunca impone: la configuración la confirma una persona.

// ── Lo de hoy y lo de mañana ─────────────────────────────────────────────

var DIA_PREP_STATUS = { 'registered': true, 'in-progress': true };
var DIA_DAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

/** Lunes a viernes, si nadie dice otra cosa. PURA. */
function _diaWeekday(iso) { var d = tpIsoWeekday(iso); return d >= 1 && d <= 5; }

/** El primer día que se trabaja desde `iso` (incluido). PURA. */
function _diaWorkday(iso, isWork) {
    for (var i = 0; i < 21; i++) { var d = tpIsoAddDays(iso, i); if (isWork(d)) return d; }
    return iso;
}

/**
 * LA definición de qué va hoy, qué va después y qué está esperando. PURA.
 * src = {vehicles, today:'AAAA-MM-DD', nowMs, soakFor(v)→horas, needFor(v)→necesidad,
 *        isWork(iso)→bool, isLive(v), isEmissions(propósito), testDate(v), maxH: reposo máximo}
 * [3.41.0] Una unidad que pasó del reposo máximo ya no se prueba: regresa a "esperando"
 * (expired) porque lo que sigue es preacondicionarla de nuevo.
 * El día en que se prueba = día del preacondicionamiento + los días que pide el reposo
 * (tpSoakGapDays, mínimo uno), recorrido al siguiente día que se trabaja.
 * → {today:[fila], next:[fila], nextDay, nextIsTomorrow, canPrep, startDay, isWork, waiting:[fila], other:[fila], done:[vehículo]}
 */
function diaModel(src) {
    src = src || {};
    var today = src.today, isWork = src.isWork || _diaWeekday;
    var isLive = src.isLive || vehicleIsLive, isEm = src.isEmissions || isEmissionsPurpose, testDate = src.testDate || vehicleTestDate;
    var out = { day: today, today: [], next: [], waiting: [], other: [], done: [] };
    out.nextDay = _diaWorkday(tpIsoAddDays(today, 1), isWork);
    out.nextIsTomorrow = out.nextDay === tpIsoAddDays(today, 1);
    // ¿Lo que se prepare hoy se prueba el siguiente día de trabajo?
    // [3.40.1] El laboratorio nunca prepara antes de un día sin trabajo (viernes, víspera de asueto).
    out.canPrep = isWork(today) && out.nextIsTomorrow;
    // Primer día después de no trabajar (lunes): hoy se prepara y es normal que no haya prueba.
    out.startDay = isWork(today) && !isWork(tpIsoAddDays(today, -1));
    out.isWork = isWork(today);
    (src.vehicles || []).forEach(function(v) {
        if (!v) return;
        var td = v.testData || {}, testing = v.status === 'testing';
        if (!testing && testDate(v) === today) { out.done.push(v); return; }
        if (!isLive(v) || !(testing || DIA_PREP_STATUS[v.status])) return;
        var row = { v: v, state: testing ? 'probando' : '' };
        if (!isEm(v.purpose)) { out.other.push(row); return; }
        var hours = src.soakFor ? src.soakFor(v) : 24;
        var pre = td.preconditioning || {}, st = siteSoakStatus({ preconditioning: pre }, hours, src.nowMs, src.maxH);
        if (testing) { out.today.push(row); return; }
        if (td.testDatetime) return;              // ya se probó otro día: lo que sigue es liberarla
        if (st.state === 'sin-precon' || st.state === 'vencido') {
            row.state = 'esperando';
            if (st.state === 'vencido') {
                row.expired = true;
                row.soakedH = Math.floor((src.nowMs - (st.endsAt - hours * 3600000)) / 3600000);
            }
            row.need = src.needFor ? src.needFor(v) : null;
            out.waiting.push(row);
            return;
        }
        row.state = st.state; row.endsAt = st.endsAt; row.limitAt = st.limitAt || null; row.limitLeftH = st.limitAt ? (st.limitAt - src.nowMs) / 3600000 : null; row.prepDay = String(pre.datetime).slice(0, 10);
        var due = tpIsoAddDays(row.prepDay, tpSoakGapDays(hours));
        row.testDay = _diaWorkday(due, isWork);
        row.stretched = row.testDay !== due;      // un día sin trabajo le alargó el reposo
        row.soakedH = Math.max(0, Math.floor((src.nowMs - (st.endsAt - hours * 3600000)) / 3600000));
        row.late = row.testDay < today;
        // ¿El máximo se cumple antes de que se vuelva a trabajar?
        row.willExpire = !!row.limitAt && row.testDay > today && _diaIso(row.limitAt) < row.testDay;
        (row.testDay <= today ? out.today : out.next).push(row);
    });
    var ord = { probando: 0, listo: 1, reposando: 2 };
    var porHora = function(a, b) { return (ord[a.state] - ord[b.state]) || ((a.endsAt || 0) - (b.endsAt || 0)); };
    out.today.sort(porHora);
    out.next.sort(function(a, b) { return (a.testDay < b.testDay ? -1 : a.testDay > b.testDay ? 1 : 0) || porHora(a, b); });
    var rank = { falta: 0, otro: 1, desconocida: 1, 'sin-regla': 2, cumplida: 2 };
    out.waiting.sort(function(a, b) {
        var x = a.need || {}, y = b.need || {};
        return ((rank[x.level] || 0) - (rank[y.level] || 0)) || ((y.score || 0) - (x.score || 0)) ||
               String(a.v.registeredAt || '').localeCompare(String(b.v.registeredAt || ''));
    });
    // "Conviene esta" solo si hay de dónde escoger y de verdad hace falta.
    if (out.waiting.length > 1 && out.waiting[0].need && out.waiting[0].need.level === 'falta') out.waiting[0].best = true;
    return out;
}

// ── ¿Sirve? ──────────────────────────────────────────────────────────────

/**
 * LA respuesta a "¿hace falta esta unidad?". PURA.
 * f = {known, counts, purpose:'texto', scope:'cop'|'lab', excluded, inPlan, req, done, others}
 * others = en proceso SIN contar esta unidad. → {level:'falta'|'cumplida'|'sin-regla'|'otro'|'desconocida', missing, text}
 */
function diaNeedFrom(f) {
    f = f || {};
    var Su = f.scope === 'cop' ? 'Su familia' : 'Esta configuración', A = 'A ' + Su.charAt(0).toLowerCase() + Su.slice(1);
    if (!f.known) return { level: 'desconocida', missing: 0, text: 'Su configuración no está en el catálogo: no se sabe si hace falta.' };
    if (!f.counts) return { level: 'otro', missing: 0, text: (f.purpose || 'Este propósito') + ': no cuenta para ' + (f.scope === 'cop' ? 'el CoP.' : 'las pruebas que pide el plan.') };
    if (f.excluded) return { level: 'otro', missing: 0, text: 'Su familia está fuera del reporte de CoP.' };
    var req = f.req || 0, done = f.done || 0, others = f.others || 0;
    if (req <= 0) return { level: 'sin-regla', missing: 0, text: f.inPlan ? 'No se le piden pruebas: ' + (f.scope === 'cop' ? 'su familia no tiene producción este año.' : 'ninguna regla del plan la incluye.')
                                                                           : 'No está en el plan de producción: no se le piden pruebas.' };
    var miss = Math.max(0, req - done - others);
    var enProceso = others ? others + (others === 1 ? ' que ya está' : ' que ya están') + ' en proceso' : '';
    if (miss > 0) return { level: 'falta', missing: miss, text: A + (miss === 1 ? ' le falta 1 de ' : ' le faltan ' + miss + ' de ') + req + (others ? ', aparte de ' + enProceso : '') + '.' };
    return { level: 'cumplida', missing: 0, text: done >= req ? Su + ' ya cumplió: ' + done + ' de ' + req + '.' : Su + ' queda cubierta con ' + enProceso + ' (' + done + ' de ' + req + ' hechas).' };
}

/** La necesidad de una configuración con un propósito, sin contar al vehículo `exceptId`. */
function diaNeed(cfg, purpose, exceptId) {
    var f = { known: !!(cfg && cfg.desc && cfg.mod && tpConfigByDesc(cfg.desc)), purpose: uiLabel('purpose', purpose) };
    if (!f.known) return diaNeedFrom(f);
    var vehs = (typeof db !== 'undefined' && db && db.vehicles) || [];
    f.inPlan = (tpState.planData || []).some(function(c) { return c && c.desc === cfg.desc; });
    var ctx = _diaCtx(), S = ctx.S, base = ctx.base;
    var hq = S && copInScope(cfg).ok && copHqRuleFor(cfg) ? copYearKeyOf(tpFamilyKeyForCfg(cfg), S.year) : null;
    if (hq) {
        var fam = S.byKey[hq] || {}, self = exceptId != null && base && base.inFlightIds[String(exceptId)] ? 1 : 0;
        f.scope = 'cop'; f.counts = copPurposeCounts(purpose); f.excluded = !!fam.excluded;
        f.inPlan = f.inPlan || !!fam.key;
        f.req = fam.req; f.done = (fam.done || 0) + (fam.declared || 0); f.others = Math.max(0, (fam.inFlight || 0) - self);
    } else {
        var g = tpTireGroupFor(cfg), key = tpTireGroupKey(cfg);
        f.scope = 'lab'; f.counts = TP_PURPOSES_VALID.indexOf(purpose) !== -1 && tpPurposeCountsForReq(purpose);
        f.req = g ? g.req : 0; f.done = g ? g.n : 0;
        f.others = vehs.filter(function(v) {
            return vehicleIsLive(v) && String(v.id) !== String(exceptId) && TP_PURPOSES_VALID.indexOf(v.purpose) !== -1 &&
                   tpPurposeCountsForReq(v.purpose) && tpTireGroupKey(_tpVehicleCfg(v)) === key;
        }).length;
    }
    var r = diaNeedFrom(f);
    if (r.level === 'falta') r.score = ctx.score[cfg.desc] || ctx.score['~' + tpScoreFamKey(cfg)] || 0;
    return r;
}

/** El REQ de corporativo y los scores, una vez por análisis vigente (tpGetAnalysis ya está memoizado). */
var _diaCtxMemo = { src: null, data: null };
function _diaCtx() {
    var an = tpGetAnalysis();
    if (_diaCtxMemo.src === an) return _diaCtxMemo.data;
    var by = {}, S = typeof tpCopReqSummary === 'function' ? tpCopReqSummary() : null;
    an.forEach(function(a) { by[a.desc] = a.score || 0; var k = '~' + tpScoreFamKey(a); by[k] = Math.max(by[k] || 0, a.score || 0); });
    _diaCtxMemo = { src: an, data: { S: S, base: S ? tpCopReqBase() : null, score: by } };
    return _diaCtxMemo.data;
}

/**
 * Lo que más falta ahora, por familia y en el orden de la tabla de prioridad: sirve para saber
 * qué unidad traer cuando no hay ninguna esperando. → [{desc, label, need}]
 */
function diaTopNeeds(n) {
    var seen = {}, out = [];
    tpGetAnalysis().filter(function(a) { return a.deficit > 0; })
        .sort(function(a, b) { return (b.score || 0) - (a.score || 0); })
        .some(function(a) {
            var k = tpScoreFamKey(a);
            if (seen[k]) return false;
            seen[k] = true;
            var need = diaNeed(a, tpPurposeForCfg(a), null);
            if (need.level === 'falta') out.push({ desc: a.desc, label: tpScoreFamLabel(a), need: need });
            return out.length >= n;
        });
    return out;
}

/** Horas de reposo de un vehículo (familia → norma → laboratorio). */
function _diaSoakHours(v) {
    var r = typeof cascadeSoakRequired === 'function' ? cascadeSoakRequired(v) : null;
    return (r && r.hours) || tpSoakCfg().defaultHours;
}

/** ¿Se trabaja ese día? Lo dice la semana del plan (asuetos incluidos). */
function _diaIsWork() {
    var memo = {};
    return function(iso) {
        var mon = tpMondayIso(iso);
        var wd = memo[mon] || (memo[mon] = tpWeekSetupModelFor(mon).workDays);
        return !!wd[TP_DAY_ORDER[tpIsoWeekday(iso)]];
    };
}

/** ¿Lo que se prepare hoy se puede probar mañana? */
function diaPrepToday() { var w = _diaIsWork(), t = localToday(); return w(t) && w(tpIsoAddDays(t, 1)); }

/** El modelo de ahora mismo. */
function diaModelNow() {
    return diaModel({
        vehicles: (typeof db !== 'undefined' && db && db.vehicles) || [], today: localToday(), nowMs: Date.now(), maxH: TP_SOAK_MAX_H,
        soakFor: _diaSoakHours, isWork: _diaIsWork(),
        needFor: function(v) { return diaNeed(_tpVehicleCfg(v), v.purpose, v.id); }
    });
}

/** Los vehículos que ya salen en la tarjeta: HOY no los repite en "Te toca". */
function diaShownIds(m) {
    var out = {};
    if (m) [].concat(m.today, m.next, m.waiting, m.other).forEach(function(r) { out[String(r.v.id)] = true; });
    return out;
}

// ── La tarjeta de HOY ────────────────────────────────────────────────────

function _diaDayName(iso) { return DIA_DAYS[tpIsoWeekday(iso)] + ' ' + Number(String(iso).slice(8, 10)); }
function _diaHour(ms) { return new Date(ms).toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit' }); }
/** Cómo se dice una configuración: "CL4 1.6 KAPPA PE 6DCT MY27", sin región ni norma. PURA. */
function diaName(c) {
    return (c && c.mod && tpFamilyShortLabel(Object.assign({}, c, { reg: '', body: '', ep: '' }))) || 'Sin configuración';
}
function _diaVehName(v) { return diaName(_tpVehicleCfg(v)); }

/** Una fila: qué unidad, cómo va, y UN botón. */
function _diaRowHTML(r, o) {
    var v = r.v, id = _fichaArg(v.id);
    return '<div class="dia-row' + (r.best ? ' is-best' : '') + '" data-dia-veh="' + escapeHtml(String(v.id)) + '">' +
        '<div class="dia-row-main">' + (r.best ? '<span class="dia-tag">Conviene esta</span>' : '') +
            '<div class="dia-row-name">' + fichaLinkHTML('vehiculo', v.id, '…' + escapeHtml(String(v.vin || '').slice(-6))) + ' ' + escapeHtml(_diaVehName(v)) + '</div>' +
            '<div class="dia-row-why dia-' + (o.tone || 'muted') + '">' + o.why + '</div>' +
            (o.icms ? '<button type="button" class="dia-link is-soft" onclick="homoIcmsAttach(\'' + id + '\')">📷 ' + (o.dyno ? 'Falta su CO₂ declarado' : 'Falta su ICMS') + '</button>' : '') +
            (o.dyno ? '<button type="button" class="dia-link is-soft" onclick="homoDynoOpen(\'' + id + '\')">🎯 Números para el dinamómetro</button>' : '') +
        '</div>' +
        '<button type="button" class="dia-go' + (o.main ? ' is-main' : '') + '" onclick="diaOpenVehicle(\'' + id + '\')">' + o.go + '</button></div>';
}

/** Las primeras `keep` filas; el resto, plegado y contado. Lo abierto se recuerda (HOY se repinta cada minuto). */
var _diaMoreOpen = {};
function _diaMore(rows, keep, key) {
    if (rows.length <= keep) return rows.join('');
    return rows.slice(0, keep).join('') + '<details class="dia-more"' + (_diaMoreOpen[key] ? ' open' : '') + ' ontoggle="_diaMoreOpen.' + key + '=this.open"><summary>' +
        (rows.length - keep) + ' más</summary>' + rows.slice(keep).join('') + '</details>';
}

/** La tarjeta "Hoy y mañana". PURA respecto al estado: todo llega en `m` y `o` = {hour, needs, icms(v), dyno(v), vets}. */
function diaCardHTML(m, o) {
    o = o || {};
    var icms = o.icms || function() { return false; }, dyno = o.dyno || function() { return false; };
    var h = '<section class="dia-card" aria-labelledby="dia-title">' +
        '<div class="dia-head"><h2 class="dia-title" id="dia-title" data-help="dia-card-help">Hoy y mañana</h2>' +
        '<button type="button" class="dia-new" onclick="diaLlegadaOpen()">＋ Llegó una unidad</button></div><div class="dia-cols">';

    h += '<div class="dia-col"><h3 class="dia-sec">Hoy se prueba</h3>';
    m.today.forEach(function(r) {
        var o2 = { go: 'Probar', main: true, tone: 'ok', icms: icms(r.v), dyno: dyno(r.v) };
        if (r.state === 'probando') { o2.go = 'Seguir'; o2.why = '▶ En prueba'; o2.tone = 'info'; }
        else if (r.state === 'reposando') { o2.main = false; o2.tone = 'warn'; o2.go = 'Abrir'; o2.why = '⏳ En reposo. Queda lista a las ' + _diaHour(r.endsAt); }
        // Se quedó de otro día: no se felicita. Se dice cuánto lleva y lo decide una persona.
        else if (r.late || r.stretched) { o2.main = false; o2.tone = 'warn'; o2.go = 'Abrir'; o2.why = '⚠️ Preparada el ' + _diaDayName(r.prepDay) + ': lleva ' + r.soakedH + ' h en reposo' + _diaLimitTxt(r); }
        else o2.why = '✓ Reposo cumplido' + (_diaIso(r.endsAt) === m.day ? ' a las ' + _diaHour(r.endsAt) : '') + _diaLimitTxt(r);
        h += _diaRowHTML(r, o2);
    });
    if (!m.today.length) h += '<p class="dia-none">' + (m.done.length ? 'Nada pendiente.' : m.startDay ? 'Ayer no se trabajó: hoy se prepara, no se prueba.' : !m.isWork ? 'Hoy no se trabaja.' : 'Ninguna unidad preparada para hoy.') + '</p>';
    if (m.done.length) h += '<p class="dia-done">✓ Probada' + (m.done.length === 1 ? '' : 's') + ' hoy: ' +
        m.done.map(function(v) { return fichaLinkHTML('vehiculo', v.id, '…' + escapeHtml(String(v.vin || '').slice(-6))); }).join(', ') + '</p>';
    // [3.43.0] Ya se probó y su reporte sigue en la PC de VETS: se lee desde aquí, sin abrir la unidad.
    if (o.vets) h += '<button type="button" class="dia-link is-soft" onclick="vqOpen()">📷 Leer su reporte de VETS</button>';

    h += '</div><div class="dia-col"><h3 class="dia-sec">' + (!m.canPrep && !m.next.length ? 'El ' + _diaDayName(m.nextDay) + ' se prepara' : m.nextIsTomorrow ? 'Mañana se prueba' : 'El ' + _diaDayName(m.nextDay) + ' se prueba') + '</h3>';
    m.next.forEach(function(r) {
        h += _diaRowHTML(r, r.stretched ? { go: 'Abrir', icms: icms(r.v), dyno: dyno(r.v), tone: 'warn',
            why: '⚠️ Preparada el ' + _diaDayName(r.prepDay) + ', antes de un día sin trabajo: ' + (r.willExpire
                ? 'el reposo máximo se cumple el ' + _diaDayName(_diaIso(r.limitAt)) + ' y habrá que prepararla de nuevo'
                : 'no se probaría hasta el ' + _diaDayName(r.testDay) + '. Revisa la fecha') } : { go: 'Abrir', icms: icms(r.v), dyno: dyno(r.v), tone: 'muted',
            why: (r.state === 'listo' ? '✓ Reposo cumplido' : '⏳ En reposo hasta ' + (_diaIso(r.endsAt) === m.day ? 'hoy' : _diaIso(r.endsAt) === tpIsoAddDays(m.day, 1) ? 'mañana' : 'el ' + _diaDayName(_diaIso(r.endsAt))) + ' a las ' + _diaHour(r.endsAt)) +
                 (r.testDay !== m.nextDay ? '. Se prueba el ' + _diaDayName(r.testDay) : '') });
    });
    if (!m.next.length) {
        if (!m.canPrep) h += '<p class="dia-none">Ese día no hay prueba.' + (m.isWork ? ' Hoy ya no se prepara, porque mañana no se trabaja.' : '') + '</p>';
        else h += '<div class="dia-empty' + (o.hour >= 12 ? ' is-late' : '') + '"><b>' + (o.hour >= 12 ? '⚠️ Todavía nada para mañana.' : 'Todavía nada.') + '</b> ' +
            (m.waiting.length ? 'Elige abajo qué unidad se prepara hoy.' : 'No hay unidades esperando: da de alta la que se vaya a preparar.') +
            ' Si hoy no se prepara ninguna, mañana la celda se queda sin prueba.</div>';
    }
    if (o.needs && o.needs.length) h += diaNeedsHTML(o.needs);

    h += '</div>';
    if (m.waiting.length || m.other.length) h += '<div class="dia-col">';
    if (m.waiting.length) {
        h += '<h3 class="dia-sec">Están aquí, esperando</h3>' + _diaMore(m.waiting.map(function(r) {
            var n = r.need || {};
            // [3.41.0] Pasó del reposo máximo: ya no se puede probar así.
            if (r.expired) return _diaRowHTML(r, { go: m.canPrep ? 'Preparar' : 'Abrir', icms: icms(r.v), dyno: dyno(r.v), tone: 'warn',
                why: '⚠️ El reposo se venció: lleva ' + r.soakedH + ' h. Hay que prepararla de nuevo.' });
            return _diaRowHTML(r, { go: m.canPrep ? 'Preparar' : 'Abrir', main: m.canPrep && !m.next.length && (r.best || m.waiting.length === 1), icms: icms(r.v), dyno: dyno(r.v),
                tone: n.level === 'falta' ? 'ok' : 'muted', why: escapeHtml(n.text || '') + (n.level === 'cumplida' ? ' No urge.' : '') });
        }), 3, 'waiting');
    }
    if (m.other.length) {
        h += '<h3 class="dia-sec">Otras, sin preacondicionamiento</h3>' + _diaMore(m.other.map(function(r) {
            return _diaRowHTML(r, { go: 'Abrir', why: escapeHtml(uiLabel('purpose', r.v.purpose) || 'Sin propósito') + (r.state === 'probando' ? ' · en prueba' : '') }); }), 2, 'other');
    }
    if (m.waiting.length || m.other.length) h += '</div>';
    return h + '</div></section>';
}

/** "Lo que más falta": para saber qué unidad traer. PURA. */
function diaNeedsHTML(needs) {
    return '<div class="dia-needs"><b>Lo que más falta ahora</b><ol>' + needs.map(function(x) {
        return '<li>' + fichaLinkHTML('config', x.desc, escapeHtml(x.label)) + ' <span>' + (x.need.missing === 1 ? 'falta 1' : 'faltan ' + x.need.missing) + '</span></li>';
    }).join('') + '</ol></div>';
}

/** Día local de un instante. PURA. */
/** Hasta qué hora se puede probar, cuando faltan pocas horas para el reposo máximo. */
function _diaLimitTxt(r) { return r.limitLeftH !== null && r.limitLeftH < 6 ? '. Se puede probar hasta las ' + _diaHour(r.limitAt) : ''; }
function _diaIso(ms) {
    var d = new Date(ms);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

/** Lo que pinta HOY. `m` = diaModelNow() (HOY lo usa también para no repetir filas). */
function diaRenderCard(m) {
    var needs = m.canPrep && !m.next.length && !m.waiting.some(function(r) { return r.need && r.need.level === 'falta'; }) ? diaTopNeeds(3) : [];
    return diaCardHTML(m, { hour: new Date().getHours(), needs: needs, icms: function(v) { return typeof homoNeedsIcms === 'function' && homoNeedsIcms(v); },
        dyno: function(v) { return typeof homoDynoFor === 'function' && isEmissionsPurpose(v.purpose) && !!homoDynoFor(v); },
        vets: m.today.filter(function(r) { return r.state === 'probando'; }).map(function(r) { return r.v; }).concat(m.done).some(function(v) {
            return isEmissionsPurpose(v.purpose) && vehicleIsLive(v) && v.status !== 'pending-approval' && !(v.testData && v.testData.vets); }) });
}

/** Abre la unidad en Operación, en el paso que le toca. */
function diaOpenVehicle(id) {
    if (typeof refreshAllLists === 'function') refreshAllLists();
    cascadeOpenInOperation(id);
}

// ══════════════════════════════════════════════════════════════════════
// LLEGÓ UNA UNIDAD — el alta empieza por el VIN
// ══════════════════════════════════════════════════════════════════════

// Año modelo por la posición 10 del VIN (el catálogo llama a ese campo "MODEL YEAR (VIN)").
var DIA_VIN_YEARS = { P: 23, R: 24, S: 25, T: 26, V: 27, W: 28, X: 29, Y: 30, 1: 31 };

/**
 * Año modelo que dice un VIN. PURA. Manda lo que el laboratorio ya registró con esa letra; si
 * esos registros se contradicen, no se afirma nada (null). `known` = [{vin, my: número}].
 */
function diaVinYearFrom(vin, known) {
    var c = String(vin || '').charAt(9), seen = {};
    if (!c) return null;
    (known || []).forEach(function(k) { if (k.my && String(k.vin || '').charAt(9) === c) seen[k.my] = true; });
    var ys = Object.keys(seen);
    if (ys.length === 1) return Number(ys[0]);
    if (ys.length > 1) return null;
    return DIA_VIN_YEARS[c] || null;
}

/**
 * Qué configuraciones proponer para un VIN. PURA.
 * src = {vehicles:[{vin, configCode, registeredAt}], groupOf(desc)→clave sin rin ('' = no está en el
 *        catálogo), planDescs:[desc], yearOk(desc)→bool, modOf(desc)→modelo, max}
 * Orden: el mismo VIN → mismas posiciones 1–8, 10 y 11 (modelo, año y planta) → 1–8 y 10 → las
 * del plan de la semana del mismo año → 1–8 de otro año. Por grupo de rin: el VIN no dice la llanta.
 * → [{desc, group, why:'retest'|'igual'|'parecida'|'plan', n, like}]
 */
function diaVinProposals(vin, src) {
    vin = String(vin || '').toUpperCase(); src = src || {};
    var by = {}, max = src.max || 4;
    var add = function(desc, tier, like, at) {
        var g = src.groupOf(desc);
        if (!g) return;
        var e = by[g] || (by[g] = { desc: desc, group: g, tier: tier, n: 0, like: like, at: at || '' });
        if (tier > e.tier) { e.tier = tier; e.n = 0; e.desc = desc; e.like = like; e.at = at || ''; }
        if (tier === e.tier) { e.n++; if ((at || '') > e.at) { e.at = at || ''; e.desc = desc; e.like = like; } }
    };
    (src.vehicles || []).forEach(function(v) {
        var o = String((v && v.vin) || '').toUpperCase();
        if (o.length !== 17 || !v.configCode) return;
        var tier = o === vin ? 5 : o.slice(0, 8) !== vin.slice(0, 8) ? 0
            : o.charAt(9) !== vin.charAt(9) ? 1 : o.charAt(10) === vin.charAt(10) ? 4 : 3;
        if (tier === 1 && src.yearOk && !src.yearOk(v.configCode)) return;
        if (tier) add(v.configCode, tier, o.slice(-6), v.registeredAt);
    });
    (src.planDescs || []).forEach(function(d) { if (!src.yearOk || src.yearOk(d)) add(d, 2, '', ''); });
    var list = Object.keys(by).map(function(k) { return by[k]; })
        .sort(function(a, b) { return (b.tier - a.tier) || (b.n - a.n) || (a.at < b.at ? 1 : a.at > b.at ? -1 : 0) || (a.desc < b.desc ? -1 : 1); });
    // Si el VIN ya dijo qué modelo es, lo del plan de otro modelo solo estorba.
    var mod = src.modOf || function() { return ''; }, vistos = {};
    list.forEach(function(e) { if (e.tier >= 3) vistos[mod(e.desc)] = true; });
    if (Object.keys(vistos).length) list = list.filter(function(e) { return e.tier !== 2 || vistos[mod(e.desc)]; });
    // El mismo VIN es la misma unidad: no se ofrece nada más.
    if (list.length && list[0].tier === 5) list = list.slice(0, 1);
    return list.slice(0, max).map(function(e) {
        return { desc: e.desc, group: e.group, why: e.tier === 5 ? 'retest' : e.tier === 2 ? 'plan' : e.tier === 1 ? 'parecida' : 'igual', n: e.n, like: e.like };
    });
}

/**
 * Qué tan seguido acierta la propuesta, medido con lo que ya está registrado: a cada unidad se
 * le esconde su propio VIN y se ve si su configuración sale en la lista. PURA. → {n, hits, first}
 */
function diaVinHits(vehicles, src) {
    var seen = {}, r = { n: 0, hits: 0, first: 0 };
    (vehicles || []).forEach(function(v) {
        var vin = String((v && v.vin) || '').toUpperCase(), g = v && v.configCode ? src.groupOf(v.configCode) : '';
        if (vin.length !== 17 || !g || seen[vin]) return;
        seen[vin] = true;
        var p = diaVinProposals(vin, Object.assign({}, src, { planDescs: [], vehicles: vehicles.filter(function(o) { return String((o && o.vin) || '').toUpperCase() !== vin; }) }));
        r.n++;
        var i = p.map(function(x) { return x.group; }).indexOf(g);
        if (i >= 0) r.hits++;
        if (i === 0) r.first++;
    });
    return r;
}

var _diaL = null;   // la hoja abierta: {vin, desc, purpose, pick, q, pre, icms, closeDialog}

/** Lo que las PURAS necesitan del catálogo y de la semana. */
function _diaVinSrc() {
    var vehs = (db.vehicles || []).filter(function(v) { return v && v.vin && v.configCode && v.configCode !== 'MANUAL'; });
    var year = diaVinYearFrom(_diaL.vin, vehs.map(function(v) { return { vin: v.vin, my: tpMyNum((v.config || {})['MODEL YEAR (VIN)']) }; }));
    var wk = tpWeekPlanFor(tpMondayIso(localToday())), grupo = {};   // diaVinHits pregunta lo mismo n² veces
    return {
        vehicles: vehs, year: year, planDescs: wk && wk.plans ? [].concat.apply([], wk.plans.map(function(p) {
            return (p.items || []).filter(function(i) { return _tpRowOpen(i) && !tpItemIsActivity(i); }).map(function(i) { return i.desc; }); })) : [],
        groupOf: function(d) { if (grupo[d] === undefined) { var c = _diaCfg(d); grupo[d] = c ? tpTireGroupKey(c) : ''; } return grupo[d]; },
        modOf: function(d) { var c = _diaCfg(d); return c ? c.mod : ''; },
        yearOk: function(d) { var c = _diaCfg(d); return !year || !c || tpMyNum(c.my) === null || tpMyNum(c.my) === year; }
    };
}
/** La configuración del CATÁLOGO del Alta (lo que se puede dar de alta), con los datos del plan encima. */
function _diaCfg(desc) {
    var src = tpPickerSource();
    if (_diaCfg.src !== src) { _diaCfg.src = src; _diaCfg.by = {}; src.list.forEach(function(c) { _diaCfg.by[c.desc] = c; }); }
    return _diaCfg.by[desc] || null;
}
/** Las configuraciones del mismo grupo: solo cambia la llanta. */
function _diaMates(cfg) {
    var k = tpTireGroupKey(cfg);
    return tpPickerSource().list.filter(function(c) { return tpTireGroupKey(c) === k; })
        .sort(function(a, b) { return String(tpTireShort(a.tire)).localeCompare(String(tpTireShort(b.tire))) || (a.tire < b.tire ? -1 : 1); });
}

/**
 * Abre la hoja. opts = {vin, desc, purpose, pre} — `pre` es la fila del plan de la que salió
 * (la misma forma que usa el Alta: altaPlanLink decide el enlace).
 */
function diaLlegadaOpen(opts) {
    if (typeof authRequire === 'function' && !authRequire('test.register', 'dar de alta un vehículo')) return false;
    if (_diaL) diaLlegadaClose();
    opts = opts || {};
    var el = document.createElement('div');
    el.id = 'dia-llegada';
    el.className = 'ficha dia-llegada';
    el.innerHTML = '<div class="ficha-backdrop" onclick="diaLlegadaClose()"></div>' +
        '<div class="ficha-sheet" role="document"><div class="dia-l-top"><h2 id="dia-l-title">🚗 Llegó una unidad</h2>' +
            '<button type="button" class="ficha-x" onclick="diaLlegadaClose()" aria-label="Cerrar">✕</button></div>' +
        '<div class="ficha-body dia-l-scroll">' +
            '<label class="dia-l-lbl" for="dia-vin">VIN de la unidad</label>' +
            '<input id="dia-vin" class="dia-l-vin" type="text" maxlength="24" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="17 caracteres" oninput="diaVinInput(this)">' +
            '<div id="dia-vin-note" class="dia-l-note" aria-live="polite"></div>' +
            '<div id="dia-l-body"></div></div>' +
        '<div class="dia-l-foot" id="dia-l-foot"></div></div>';
    document.body.appendChild(el);
    document.body.classList.add('ficha-open');
    _diaL = { vin: '', desc: '', purpose: opts.purpose || '', pick: null, q: '', pre: opts.pre || null, icms: null, closeDialog: null };
    if (opts.desc && _diaCfg(opts.desc)) _diaL.desc = opts.desc;
    ['touchstart', 'touchmove', 'touchend'].forEach(function(ev) { el.addEventListener(ev, function(e) { e.stopPropagation(); }, { passive: true }); });
    if (typeof a11yDialog === 'function') _diaL.closeDialog = a11yDialog(el, { labelId: 'dia-l-title', onClose: function() { if (_diaL) { _diaL.closeDialog = null; diaLlegadaClose(); } } });
    var inp = document.getElementById('dia-vin');
    inp.value = String(opts.vin || '');
    diaVinInput(inp);
    if (_diaL && _diaL.vin.length < 17) { try { inp.focus(); } catch (e) {} }
    return true;
}

function diaLlegadaClose() {
    if (!_diaL) return;
    var c = _diaL.closeDialog; _diaL = null;
    var el = document.getElementById('dia-llegada');
    if (el) el.remove();
    if (!document.getElementById('ficha')) document.body.classList.remove('ficha-open');
    if (c) { try { c(); } catch (e) {} }
}

/** Cada tecla del VIN. O, Q e I no existen en un VIN: se cambian por 0 y 1, y se dice. */
function diaVinInput(inp) {
    if (!_diaL) return;
    var raw = String(inp.value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    var vin = raw.replace(/[OQ]/g, '0').replace(/I/g, '1').slice(0, 17);
    if (inp.value !== vin) { var p = inp.selectionStart; inp.value = vin; try { if (p < vin.length) inp.setSelectionRange(p, p); } catch (e) {} }
    if (raw.slice(0, 17) !== vin) _diaL.fixed = true;
    if (!vin) _diaL.fixed = false;
    var changed = vin !== _diaL.vin;
    _diaL.vin = vin;
    // Otro VIN: lo elegido para el anterior ya no vale (salvo lo que viene del plan).
    if (changed) { if (!_diaL.pre) { _diaL.desc = ''; _diaL.purpose = ''; } _diaL.pick = null; _diaL.icms = null; _diaL.props = null; _diaL.purposeByHand = false; _diaL.why = ''; }
    var note = document.getElementById('dia-vin-note'), chk = vin.length === 17 ? vinCheckDigit(vin) : null;
    note.className = 'dia-l-note' + (chk ? (chk.valid ? ' dia-ok' : ' dia-warn') : '');
    note.textContent = (!vin ? '' : !chk ? vin.length + ' de 17' : chk.valid ? '✓ VIN correcto'
        : '⚠️ El dígito verificador no cuadra (posición 9: dice ' + chk.actual + ', tocaría ' + chk.expected + '). Revisa que no haya un carácter mal.') +
        (_diaL.fixed ? ' Un VIN no lleva O, Q ni I: los cambié por 0 y 1.' : '');
    if (chk && changed && document.activeElement === inp && chk.valid) inp.blur();   // baja el teclado: lo que sigue está abajo
    if (changed || !document.getElementById('dia-l-body').innerHTML) _diaLPaint();
}

/** ¿En qué va la hoja? 'vin' | 'viva' | 'elegir' | 'lista' */
function _diaLStage() {
    var L = _diaL;
    if (L.vin.length < 17) return 'vin';
    L.live = db.vehicles.filter(function(v) { return v.vin === L.vin && vehicleIsLive(v); })[0] || null;
    if (L.live) return 'viva';
    return L.desc && !L.pick ? 'lista' : 'elegir';
}

/** Al completarse el VIN: qué proponer. Un re-test es la misma unidad: no hay nada que preguntar. */
function _diaLPropose() {
    var L = _diaL;
    if (L.props || _diaLStage() !== 'elegir') return;
    L.src = _diaVinSrc(); L.year = L.src.year;
    L.props = diaVinProposals(L.vin, L.src);
    if (L.props.length && L.props[0].why === 'retest') _diaLSet(L.props[0].desc, 'retest');
    else if (!L.props.length) { L.pick = { picks: {}, q: '' }; _diaPickYear(); }
}

function _diaLPaint() {
    if (!_diaL) return;
    _diaLPropose();
    var st = _diaLStage(), body = document.getElementById('dia-l-body'), foot = document.getElementById('dia-l-foot');
    if (!body) return;
    var L = _diaL, h = '', f = '';
    if (st === 'vin') {
        if (L.desc) h = '<div class="dia-verdict"><b>Del plan</b><div>' + escapeHtml(diaName(_diaCfg(L.desc))) + '</div></div>';
        else h = '<p class="dia-l-help">Con el VIN la app propone qué configuración es y te dice si sirve.</p>';
    } else if (st === 'viva') {
        h = '<div class="dia-verdict"><b>Esta unidad ya está dada de alta</b><div>' + escapeHtml(_diaVehName(L.live)) + ' · ' + escapeHtml(CONFIG.statusLabels[L.live.status] || L.live.status) + '</div></div>';
        f = DIA_PREP_STATUS[L.live.status] || L.live.status === 'testing'
            ? '<button type="button" class="btn-primary dia-l-main" onclick="diaLlegadaGo(\'' + _fichaArg(L.live.id) + '\')">Abrirla en Operación ▸</button>'
            : '<button type="button" class="btn-primary dia-l-main" onclick="diaLlegadaClose();v7GoToVehicle(\'' + _fichaArg(L.live.id) + '\')">Abrirla ▸</button>';
    } else if (st === 'elegir') h = L.pick ? _diaPickHTML() : _diaPropsHTML();
    else { h = _diaReadyHTML(); f = _diaFootHTML(); }
    body.innerHTML = h;
    foot.innerHTML = f;
    if (L.pick) _diaPickPaint();
}

/** Una configuración que se puede elegir: con varias llantas, el botón ES la llanta. */
function _diaOptHTML(cfg, why) {
    var mates = _diaMates(cfg), need = diaNeed(cfg, tpPurposeForCfg(cfg), null);
    var nz = function(x) { return x && x !== '0' ? x : ''; };
    var sub = [uiLabel('region', cfg.rgn), cfg.reg, cfg.body, nz(cfg.ep) && tpEpLabel(cfg.ep), cfg.drv].filter(Boolean).join(' · ');
    var btn = function(c, txt) { return '<button type="button" class="dia-l-pick" onclick="diaLlegadaChoose(\'' + _fichaArg(c.desc) + '\')">' + txt + '</button>'; };
    return '<div class="dia-prop"><div class="dia-prop-name">' + escapeHtml(diaName(cfg)) + '</div>' +
        '<div class="dia-prop-sub">' + escapeHtml(sub) + '</div>' + (why ? '<div class="dia-prop-sub">' + why + '</div>' : '') +
        '<div class="dia-prop-need dia-' + (need.level === 'falta' ? 'ok' : 'muted') + '">' + escapeHtml(need.text) + '</div>' +
        '<div class="dia-prop-btns">' + (mates.length > 1
            ? '<span>¿Qué llanta trae?</span>' + mates.map(function(c) { return btn(c, escapeHtml(c.tire || 'Sin dato')); }).join('')
            : btn(cfg, 'Es esta')) + '</div></div>';
}

function _diaPropsHTML() {
    var L = _diaL, src = L.src, props = L.props;
    var h = '<h3 class="dia-sec">¿Cuál es?</h3>' + props.map(function(p) {
        return _diaOptHTML(_diaCfg(p.desc), p.why === 'igual' ? 'VIN como el de …' + escapeHtml(p.like) + (p.n > 1 ? ' y ' + (p.n - 1) + ' más' : '')
            : p.why === 'parecida' ? 'VIN parecido al de …' + escapeHtml(p.like) + ', de otro año' : 'Está en el plan de esta semana');
    }).join('') + '<button type="button" class="dia-l-other" onclick="diaLlegadaOther()">Es otra configuración ▸</button>';
    var k = diaVinHits(src.vehicles, src);
    if (k.n >= 5 && props[0].why === 'igual') h += '<p class="dia-l-help">Con las ' + k.n + ' unidades ya registradas, la correcta sale en esta lista en ' + k.hits + '.</p>';
    return h;
}

/** Elegir a mano: el año ya va puesto si el VIN lo dice (y se puede quitar). */
function _diaPickYear() {
    var L = _diaL, y = L.year && tpPickerSource().list.filter(function(c) { return tpMyNum(c.my) === L.year; })[0];
    if (y) L.pick.picks.my = y.my;
}
function diaLlegadaOther() {
    if (!_diaL) return;
    if (_diaL.year === undefined) _diaL.year = _diaVinSrc().year;
    _diaL.desc = ''; _diaL.why = ''; _diaL.pick = { picks: {}, q: '' };
    _diaPickYear(); _diaLPaint();
}
function _diaPickHTML() {
    return '<h3 class="dia-sec">¿Qué configuración es?</h3>' +
        '<input id="dia-pick-q" class="dia-l-q" type="search" placeholder="Busca: modelo, motor, región…" aria-label="Buscar configuración" value="' + escapeHtml(_diaL.pick.q) + '" oninput="_diaL.pick.q=this.value;_diaPickPaint()">' +
        '<div id="dia-pick"></div>' +
        '<button type="button" class="dia-l-other" onclick="diaLlegadaFull()">No está en la lista: abrir el Alta completa ▸</button>';
}
function _diaPickPaint() {
    var host = document.getElementById('dia-pick'), L = _diaL;
    if (!host || !L || !L.pick) return;
    var q = L.pick.q.trim(), all = tpPickerSource().list;
    var M = tpPickerModel(q ? all.filter(function(c) { return tpSearchMatch(tpPickerHay(c), q); }) : all, L.pick.picks, TP_PICK_LEVELS);
    var an = {}; tpGetAnalysis().forEach(function(a) { an[a.desc] = a; });
    var rows = tpPickerRows(M.matches, an), h = '';
    // Se listan TODOS los que filtran (tpPickerModel solo nombra los anteriores al que se pregunta):
    // el año que puso el VIN esconde configuraciones y tiene que verse.
    var puestos = TP_PICK_LEVELS.filter(function(l) { return L.pick.picks[l[0]] !== undefined; })
        .map(function(l) { return { field: l[0], label: l[1], value: L.pick.picks[l[0]] }; });
    if (puestos.length) h += '<div class="tp-pick-crumbs">' + puestos.map(function(c) {
        return '<button type="button" class="tp-pick-crumb" onclick="diaPickSet(\'' + c.field + '\',null)" title="Quitar">' + escapeHtml(c.label) + ': <strong>' + escapeHtml(c.value || '—') + '</strong>' +
            (c.field === 'my' && L.year && tpMyNum(c.value) === L.year ? ' (por el VIN)' : '') + ' ✕</button>';
    }).join('') + '</div>';
    if (!rows.length) h += '<p class="dia-none">Ninguna coincide. Quita algo o abre el Alta completa.</p>';
    else if (M.level && rows.length > 3) h += '<div class="dia-l-lbl">' + escapeHtml(M.level.label) + '</div><div class="tp-pick-opts">' + M.options.map(function(o) {
        return '<button type="button" class="tp-pick-opt" onclick="diaPickSet(\'' + M.level.field + '\',\'' + _fichaArg(o.value) + '\')">' + escapeHtml(o.value || 'Ninguno') + '</button>';
    }).join('') + '</div><p class="dia-l-help">Quedan ' + rows.length + '.</p>';
    else h += rows.map(function(r) { return _diaOptHTML(r.c, ''); }).join('');
    host.innerHTML = h;
}
function diaPickSet(field, value) {
    if (!_diaL || !_diaL.pick) return;
    if (value === null) delete _diaL.pick.picks[field]; else _diaL.pick.picks[field] = value;
    _diaPickPaint();
}

function diaLlegadaChoose(desc) { if (_diaL) { _diaLSet(desc, _diaL.why); _diaLPaint(); } }
function _diaLSet(desc, why) {
    var c = _diaCfg(desc), L = _diaL;
    if (!c) return;
    L.desc = desc; L.pick = null; L.why = why || '';
    var master = (db.siteMasters || []).some(function(m) { return m && !m.deleted && String(m.vin || '').toUpperCase() === L.vin; });
    if (!L.purpose || !L.purposeByHand) L.purpose = L.pre && L.pre.purpose ? L.pre.purpose : master ? 'Correlacion' : tpPurposeForCfg(c);
}
function diaLlegadaPurpose(sel) { if (!_diaL) return; _diaL.purpose = sel.value; _diaL.purposeByHand = true; _diaLPaint(); }

/** Ya se sabe cuál es: el veredicto, para qué es la prueba y, en Europa, su ICMS. */
function _diaReadyHTML() {
    var L = _diaL, c = _diaCfg(L.desc), mates = _diaMates(c), need = diaNeed(c, L.purpose, null), nz = function(x) { return x && x !== '0' ? x : ''; };
    var head = { falta: '✅ Sí te sirve', cumplida: 'No hace falta', 'sin-regla': 'No se le piden pruebas', otro: 'No suma al conteo', desconocida: 'No se sabe si hace falta' }[need.level];
    var h = '<div class="dia-verdict is-' + need.level + '"><b>' + head + '</b><div>' + escapeHtml(need.text) + '</div></div>';
    h += '<div class="dia-prop"><div class="dia-prop-name">' + escapeHtml(diaName(c)) + '</div><div class="dia-prop-sub">' +
        escapeHtml([uiLabel('region', c.rgn), c.reg, c.body, nz(c.ep) && tpEpLabel(c.ep), c.drv, c.tire].filter(Boolean).join(' · ')) + '</div>' +
        (L.why === 'retest' ? '<div class="dia-prop-sub">Es un re-test: la misma configuración de su prueba anterior.</div>' : '') +
        // La fila del plan nombra una llanta, pero el rin no separa pruebas: se confirma la que trae.
        (L.pre && mates.length > 1 ? '<div class="dia-prop-btns"><span>¿Qué llanta trae?</span>' + mates.map(function(m) {
            return '<button type="button" class="dia-l-pick' + (m.desc === c.desc ? ' is-on' : '') + '" aria-pressed="' + (m.desc === c.desc) + '" onclick="diaLlegadaChoose(\'' + _fichaArg(m.desc) + '\')">' + escapeHtml(m.tire || 'Sin dato') + '</button>'; }).join('') + '</div>' : '') +
        '<button type="button" class="dia-link" onclick="diaLlegadaOther()">Cambiar configuración</button></div>';
    var opts = [].slice.call(document.querySelectorAll('#vehiclePurpose option')).filter(function(o) { return o.value; });
    h += '<label class="dia-l-lbl" for="dia-purpose">Para qué es</label><select id="dia-purpose" class="dia-l-q" onchange="diaLlegadaPurpose(this)">' +
        opts.map(function(o) { return '<option value="' + escapeHtml(o.value) + '"' + (o.value === L.purpose ? ' selected' : '') + '>' + escapeHtml(uiLabel('purpose', o.value)) + '</option>'; }).join('') + '</select>';
    if (typeof homoIsEurope === 'function' && homoIsEurope(c.rgn)) h += _diaIcmsHTML();
    if (need.level !== 'falta' && need.level !== 'otro') { var t = diaTopNeeds(3); if (t.length) h += diaNeedsHTML(t); }
    return h;
}
function _diaIcmsHTML() {
    var L = _diaL, prev = homoFichaFromPrevious(L.vin), i = L.icms;
    if (prev) return '<div class="dia-l-icms dia-ok">✓ ICMS: el de su prueba anterior' + (prev.workOrder ? ' (WO ' + escapeHtml(prev.workOrder) + ')' : '') + '</div>';
    var file = '<button type="button" class="dia-link" onclick="diaIcmsPhoto()">📷 ' + (i ? 'Otra foto del ICMS' : 'Foto de su ICMS') + '</button><label class="dia-link ifo-or">' + (i ? 'Otro Excel' : 'o el Excel') + '<input type="file" accept=".xlsx,.xls,.csv" class="sr-only" onchange="diaIcmsPick(this)"></label>';
    if (!i) return '<div class="dia-l-icms">' + file + '<div class="dia-l-help">Opcional: también se puede después, desde HOY.</div></div>';
    if (i.error) return '<div class="dia-l-icms"><div class="dia-warn">⚠️ ' + escapeHtml(i.error) + '</div>' + file + '</div>';
    if (!i.row) return '<div class="dia-l-icms"><div>«' + escapeHtml(i.fileName) + '» trae ' + i.rows.length + ' Work Orders. ¿Cuál es la de esta unidad?</div><div class="tp-pick-opts">' +
        i.rows.map(function(r, k) { return '<button type="button" class="tp-pick-opt" onclick="_diaL.icms.row=_diaL.icms.rows[' + k + '];_diaLPaint()">' + escapeHtml(r.workOrder || '—') + '</button>'; }).join('') + '</div>' + file + '</div>';
    if (i.row.photo) return '<div class="dia-l-icms"><div class="dia-ok">✓ ICMS leído y comprobado: WO ' + escapeHtml(i.row.workOrder || '—') + (i.row.co2Combined == null ? '. Falta su CO₂ declarado.' : '.') + '</div>' + file + '</div>';
    var ok = i.check === 'coincide';
    return '<div class="dia-l-icms"><div class="dia-' + (ok ? 'ok' : 'warn') + '">' + (ok ? '✓ ICMS cargado: WO ' + escapeHtml(i.row.workOrder || '—') + ', y es de este VIN.'
        : i.check === 'no-coincide' ? '⚠️ El archivo es del VIN …' + escapeHtml(i.tail) + ', que no es éste. No se va a usar.' : '✓ ICMS cargado: WO ' + escapeHtml(i.row.workOrder || '—') + '. El nombre del archivo no trae VIN: revisa que sea el de esta unidad.') + '</div>' + file + '</div>';
}
/** [3.42.0] La foto de la pantalla del ICMS, desde el alta. */
function diaIcmsPhoto() {
    var vin = _diaL && _diaL.vin;
    if (!vin) return;
    var i = _diaL.icms;
    icmsPhotoOpen({ vin: vin, have: i && i.row && i.row.photo ? homoFichaFromIcms(i.row, {}) : null, onUse: function(r) { if (_diaL && _diaL.vin === vin) { _diaL.icms = r; _diaLPaint(); } } });
}
function diaIcmsPick(input) {
    var file = input.files && input.files[0], vin = _diaL && _diaL.vin;
    if (!file || !vin) return;
    homoIcmsReadFor(vin, file).then(function(r) { return r; }, function(e) { return { error: e.message }; }).then(function(r) {
        if (!_diaL || _diaL.vin !== vin) return;
        _diaL.icms = r; _diaLPaint();
    });
}

function _diaFootHTML() {
    var em = isEmissionsPurpose(_diaL.purpose) && diaPrepToday();
    return '<button type="button" class="btn-primary dia-l-main" onclick="diaLlegadaSave(true)">Dar de alta y ' + (em ? 'preparar' : 'abrir') + ' ▸</button>' +
        '<button type="button" class="btn-secondary dia-l-second" onclick="diaLlegadaSave(false)">Solo dar de alta</button>';
}

/** Da de alta y, si se pidió, abre la unidad en Operación para prepararla. */
function diaLlegadaSave(open) {
    var L = _diaL;
    if (!L || !L.desc) return;
    var row = allConfigurations.filter(function(c) { return c && c.codigo_config_text === L.desc; })[0];
    if (!row) { showToast('Esa configuración ya no está en el catálogo. Elige otra.', 'warning'); diaLlegadaOther(); return; }
    var config = altaConfigFromCatalog(row, Object.keys(fieldMapping)), who = authGetCurrentUserName('');
    var homolog = null;
    if (homoIsEurope(config['REGION'])) {
        homolog = homoFichaFromPrevious(L.vin);
        if (!homolog && L.icms && L.icms.row && L.icms.check !== 'no-coincide') {
            homolog = Object.assign(homoFichaFromIcms(L.icms.row, { fileName: L.icms.fileName, by: who, at: new Date().toISOString() }), { vinCheck: L.icms.check, edited: [] });
        }
    }
    var res = cascadeRegisterVehicle({ vin: L.vin, purpose: L.purpose, config: config, configCode: L.desc, homolog: homolog,
        planLink: altaPlanLink(L.pre, L.desc, config).link, operator: who });
    if (!res.ok) { if (res.field === 'vin') uiInvalid(document.getElementById('dia-vin'), res.msg); else if (res.msg) showToast(res.msg, 'error'); return; }
    diaLlegadaClose();
    refreshAllLists();
    if (open) { showToast('Dada de alta. Ahora su recepción' + (diaPrepToday() ? ' y el preacondicionamiento.' : '.'), 'success'); cascadeOpenInOperation(res.vehicle.id); }
    else showToast('Dada de alta. Quedó en HOY, esperando.', 'success');
}
function diaLlegadaGo(id) { diaLlegadaClose(); diaOpenVehicle(id); }

/** Lo que esta hoja no resuelve (configuración fuera del catálogo) sigue en el Alta de siempre, con su VIN. */
function diaLlegadaFull() {
    var vin = _diaL ? _diaL.vin : '';
    diaLlegadaClose();
    dashGo('cop15', 'alta');
    setTimeout(function() {
        var inp = document.getElementById('vin');
        if (inp && vin && !inp.value) { inp.value = vin; inp.dispatchEvent(new Event('input', { bubbles: true })); }
    }, 350);
}

// ── Ayuda ────────────────────────────────────────────────────────────────
if (typeof CASCADE_TOOLTIPS !== 'undefined') Object.assign(CASCADE_TOOLTIPS, {
    'dia-card-help': { title: 'Hoy y mañana', text: 'Qué unidad se prueba hoy, cuál mañana y cuáles están esperando. No se captura: sale de la hora en que se guardó el preacondicionamiento y del reposo que pide su familia. "Preparar" abre la recepción y el preacondicionamiento; al guardarlo, la unidad pasa sola a "Mañana". Las que esperan van en orden: primero las de familias a las que les faltan pruebas.' }
});
