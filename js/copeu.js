// ╔══════════════════════════════════════════════════════════════════════╗
// ║  copeu.js — CoP de Europa: lo que pide UN R154, familia por familia    ║
// ║  (3.41.0)                                                              ║
// ╚══════════════════════════════════════════════════════════════════════╝
// El Reg. (UE) 2017/1151 (Anexo I, 4.1.2) y el de Euro 7 (Reg. (UE) 2025/1706, Anexo I, 4.1.2)
// mandan el CoP al MISMO sitio: UN R154, párrafos 8 y 9 y sus Apéndices 1 a 5. Esta vista junta lo
// que ese texto pide y dice, por familia, qué está y qué falta:
//   · ensayos del año y con qué coeficientes se corrieron (Ap. 1 §1.1: los de CADA unidad);
//   · gases, partículas y CO₂ (§8.2.3.2: conforme solo si pasan TODOS);
//   · exactitud del OBFCM (Ap. 2 §3.4), que es otra verificación, con su propia decisión;
//   · evidencia del ensayo: trazo de manejo y reposo.
// No recalcula nada que ya tenga definición: homoCocCheck, copFamilyCounting, copFamilyCriteria y
// copYearReportModel mandan. Lo único nuevo es el OBFCM, con la misma tabla del CO₂.

// ── OBFCM ─────────────────────────────────────────────────────────────────

/** R154 Ap. 2 §3.4: la prueba de §3.3.1 con A = 1.0526. Ap. 5 §4.2.1: cada exactitud, ±5 %. */
var COP_OBFCM = { A: 1.0526, maxPct: 5, cite: 'UN R154 Ap. 2 §3.4 y Ap. 5 §4.2' };

/**
 * Las lecturas del OBFCM de estos ensayos. PURA. Exactitud = (WLTP − OBFCM) / WLTP, en %.
 * Se recalcula de los litros si están los dos; si no, la que trae VETS.
 */
function copObfcmRows(vehs) {
    var out = [];
    (vehs || []).forEach(function(v) {
        var s = vetsEvidence(v), o = s && s.obfcm;
        if (!o) return;
        var w = _copNum(o.testFuelL), f = _copNum(o.fuelL);
        var acc = w > 0 && f !== null ? (w - f) / w * 100 : _copNum(o.accuracyPct);
        if (acc === null) return;
        out.push({ vin: v.vin || '', date: (typeof vehicleTestDate === 'function' && vehicleTestDate(v)) || String(s.testStart || '').slice(0, 10),
                   testNumber: s.testNumber || '', wltpL: w > 0 ? w : null, obfcmL: f, accPct: acc, distKm: _copNum(o.distKm) });
    });
    return out;
}

/** LA evaluación del OBFCM de una familia. PURA. {n, x[], decision, mean, s, passBound, failBound, table, out[], firstN} */
function copObfcmCalc(rows) {
    var ok = (rows || []).filter(function(r) { return r && isFinite(r.accPct) && r.accPct < 100; });
    var x = ok.map(function(r) { return 1 / (1 - r.accPct / 100); });
    var res = { n: x.length, x: x, decision: null, out: ok.filter(function(r) { return Math.abs(r.accPct) > COP_OBFCM.maxPct; }), firstN: null };
    if (x.length < 3) return res;
    for (var k = 3; k <= x.length && !res.firstN; k++) if (_copCo2Judge(x.slice(0, k), COP_OBFCM.A).r154.decision !== 'CONTINUE') res.firstN = k;
    var j = _copCo2Judge(x, COP_OBFCM.A);
    return Object.assign(res, { decision: j.r154.decision, mean: j.mean, s: j.s, passBound: j.r154.passBound, failBound: j.r154.failBound, table: j.r154.table, tableN: j.r154.tableN });
}

/** Tarjeta de la familia en CoP → Expediente. '' si ninguna prueba trae OBFCM. */
function copObfcmCardHTML(key) {
    var rows = copObfcmRows(copFamilyCounting(key));
    if (!rows.length) return '';
    var c = copObfcmCalc(rows), f = function(x, d) { return x === null || x === undefined || !isFinite(x) ? '—' : Number(x).toFixed(d); };
    var pct = function(x) { return (x > 0 ? '+' : '') + f(x, 3) + ' %'; };
    var h = '<div class="card" style="margin-bottom: var(--space-lg);" data-cop-obfcm="' + (c.decision || 'sin-datos') + '"><div class="card-title" data-help="cop-obfcm-help">⛽ OBFCM — consumo que mide el vehículo contra el del laboratorio</div>' +
        '<p class="cop-eu-lead">' + _copEuChip(c.decision === 'PASS' ? 'ok' : c.decision === 'FAIL' ? 'bad' : 'warn', c.decision ? _copDecisionWord(c.decision) : 'Sin decidir') + ' ' +
        (c.decision ? 'Promedio de x = <b>' + f(c.mean, 5) + '</b> con n = ' + c.n + '. Pasa si ≤ ' + f(c.passBound, 5) + '; falla si > ' + f(c.failBound, 5) + '.'
                    : 'Hay ' + c.n + ' prueba(s) con lectura: hacen falta 3.') +
        (c.out.length ? ' <b>' + c.out.length + ' fuera de ±' + COP_OBFCM.maxPct + ' %.</b>' : '') + '</p>' +
        '<table class="u-cards" style="width:100%;font-size:var(--fs-xs);border-collapse:collapse;"><thead><tr>' +
        ['VIN', 'Fecha de prueba', 'Consumo WLTP (L)', 'Consumo OBFCM (L)', 'Exactitud', 'x = 1/(1 − exactitud)'].map(function(t) { return '<th style="text-align:left;padding:var(--space-2xs) var(--space-sm);">' + t + '</th>'; }).join('') + '</tr></thead><tbody>';
    rows.forEach(function(r) {
        var td = function(t, b) { return '<td style="padding:var(--space-2xs) var(--space-sm);' + (b ? 'font-weight:700;' : '') + '">' + t + '</td>'; };
        h += '<tr>' + td(_copEsc(r.vin), 1) + td(_copEsc(r.date || '—')) + td(f(r.wltpL, 4)) + td(f(r.obfcmL, 3)) + td(pct(r.accPct), 1) + td(f(1 / (1 - r.accPct / 100), 5)) + '</tr>';
    });
    return h + '</tbody></table><p class="u-muted-xs" style="margin-top: var(--space-sm);">' + COP_OBFCM.cite + ', A = ' + COP_OBFCM.A + ' y la misma tabla del CO₂. Es una verificación aparte: no cambia el veredicto de emisiones.</p>' +
        '<button type="button" class="btn btn-sm" onclick="copObfcmXlsx(\'' + _copEuArg(key) + '\')">📥 Hoja de cálculo OBFCM</button></div>';
}

// ── Modelo de la vista ────────────────────────────────────────────────────

function _copEuArg(s) { return _copEsc(String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/'/g, "\\'")); }
function _copEuChip(tone, text) { return '<span class="cop-chip cop-chip--' + tone + '">' + _copEsc(text) + '</span>'; }

/** Todos los ensayos CoP de Europa del año (en curso incluidos), con el estado de su COC. */
function copCocRows(vehicles, year) {
    var out = [];
    (vehicles || []).forEach(function(v) {
        if (!v || !homoIsEurope(v.config && v.config['REGION']) || !copInScope(v).ok || !copPurposeCounts(v.purpose)) return;
        var live = vehicleIsLive(v), d = vehicleTestDate(v) || (live ? String(v.registeredAt || '').slice(0, 10) : '');
        if (!d || Number(d.slice(0, 4)) !== year) return;
        if (v.historic && v.historic.state === 'rechazado') return;
        var approved = copResultApproved(v), c = homoCocCheck(v);
        // Sin prueba todavía no hay coeficientes que comparar: lo que falta es el ICMS, o nada.
        if (!vehicleTestDate(v) && c.state === 'sin-coeficientes') return;
        out.push({ v: v, id: v.id, vin: v.vin || '', date: d, live: live, approved: approved, coc: c, failed: !!(v.testData && v.testData.failure && v.testData.failure.verdict === 'valida'), other: approved && c.ok ? copTestWhyNot(v) : '', key: copYearKeyOf(copVehicleFamilyKey(v), year) });
    });
    return out.sort(function(a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : String(a.vin).localeCompare(b.vin); });
}

/** Horas de reposo de un ensayo y si están entre el mínimo y el máximo: {h, ok} o null sin fechas. */
function copSoakCheck(v) {
    var td = (v && v.testData) || {}, req = cascadeSoakRequired(v);
    var h = cascadeSoakHours(td.preconditioning && td.preconditioning.datetime, td.testDatetime);
    if (h === null) h = _copNum(td.preconditioning && td.preconditioning.soakTimeH);
    return h === null || !req ? null : { h: h, ok: h >= req.hours && h <= req.max };
}

/**
 * Los requisitos de una familia, cada uno {id, label, tone:'ok'|'warn'|'bad'|'none', state, note}.
 * PURA respecto al estado: f = {req, done, coc:{ok, bad}, crit, obfcm, trace:{ok, unknown}, soak:{ok, out, unknown}}.
 */
function copEuChecks(f) {
    var L = [], dec = { PASS: ['ok', 'Concordante'], FAIL: ['bad', 'No concordante'], CONTINUE: ['warn', 'Otro ensayo'] };
    var add = function(id, label, tone, state, note) { L.push({ id: id, label: label, tone: tone, state: state, note: note || '' }); };
    var n = f.done, crit = f.crit || { parts: [], particles: {} };
    add('ensayos', 'Ensayos del año', !f.req ? 'none' : n >= f.req ? 'ok' : n ? 'warn' : 'none', n + ' de ' + f.req, n < f.req ? 'faltan ' + (f.req - n) : '');
    add('coc', 'Datos del COC (ICMS)', f.coc.bad ? (f.req && n >= f.req ? 'warn' : 'bad') : f.coc.ok ? 'ok' : 'none', f.coc.ok + f.coc.bad ? f.coc.ok + ' de ' + (f.coc.ok + f.coc.bad) : 'Sin ensayos',
        f.coc.bad ? f.coc.bad + (f.coc.bad === 1 ? ' no cuenta' : ' no cuentan') : '');
    var gas = crit.parts.filter(function(p) { return ['CO2', 'PM', 'PN'].indexOf(p.id) < 0; });
    var gv = copCriteriaVerdict(gas), g = dec[gv] || ['none', 'Sin decidir'];
    add('gases', 'Gases', g[0], g[1], gv === null ? (n < 3 ? 'hacen falta 3 ensayos' : '') :
        gas.filter(function(p) { return p.decision !== 'PASS'; }).map(function(p) { return p.label; }).join(', '));
    ['PM', 'PN'].forEach(function(id) {
        var p = (crit.particles || {})[id] || { n: 0, decision: null }, d = dec[p.decision];
        add(id, id, d ? d[0] : n ? 'warn' : 'none', d ? d[1] : p.n ? p.n + ' con dato' : 'Sin dato', d && p.n < n ? p.n + ' de ' + n + ' con dato' : !d && n ? (p.n === n ? 'hacen falta 3' : 'viene en VETS o en el COP Master') : '');
    });
    var c = crit.co2, cd = c && dec[c.decision];
    add('CO2', 'CO₂', cd ? cd[0] : n ? 'warn' : 'none', cd ? cd[1] : 'Sin decidir', cd || !n ? '' : (c && c.why) || '');
    var o = f.obfcm || { n: 0 }, od = dec[o.decision];
    add('obfcm', 'OBFCM', o.out && o.out.length && od && od[0] === 'ok' ? 'warn' : od ? od[0] : n ? 'warn' : 'none', od ? od[1] : o.n ? o.n + ' con lectura' : 'Sin lectura',
        o.out && o.out.length ? o.out.length + ' fuera de ±' + COP_OBFCM.maxPct + ' %' : !od && n ? (o.n ? 'hacen falta 3' : 'viene en la prueba de VETS') : '');
    add('trazo', 'Trazo de manejo', !n ? 'none' : f.trace.unknown ? 'warn' : 'ok', !n ? '—' : f.trace.ok + ' de ' + n + ' en rango', f.trace.unknown ? f.trace.unknown + ' sin IWR/RMSSE (falta su VETS)' : '');
    add('reposo', 'Reposo ' + TP_SOAK_MIN_H + ' a ' + TP_SOAK_MAX_H + ' h', !n ? 'none' : f.soak.out ? 'bad' : f.soak.unknown ? 'warn' : 'ok', !n ? '—' : f.soak.ok + ' de ' + n + ' en rango',
        [f.soak.out ? f.soak.out + ' fuera de rango' : '', f.soak.unknown ? f.soak.unknown + ' sin fecha para calcularlo' : ''].filter(Boolean).join(', '));
    return L;
}

/** El modelo de la vista: {year, rows (COC), pend[], ok[], live[], fams:[{key, name, status, checks}]}. */
function copEuModel(year) {
    var vehicles = (typeof db !== 'undefined' && db.vehicles) || [], rows = copCocRows(vehicles, year);
    var m = { year: year, rows: rows, pend: [], ok: [], live: [], fams: [] };
    rows.forEach(function(r) {
        if (r.approved) (r.coc.ok ? m.ok : m.pend).push(r);
        else if (!r.coc.ok) m.live.push(r);
    });
    var rep = copYearReportModel({ cutIso: copRepCutFor(year, localToday()) });
    if (!rep || rep.year !== year) return m;
    rep.rows.forEach(function(f) {
        if (f.region !== 'EUROPE') return;
        var vehs = copFamilyCounting(f.key, vehicles), mine = rows.filter(function(r) { return r.approved && r.key === f.key; });
        var soak = { ok: 0, out: 0, unknown: 0 }, trace = { ok: 0, unknown: 0 };
        vehs.forEach(function(v) {
            var s = copSoakCheck(v), dr = (vetsEvidence(v) || {}).drive;
            soak[!s ? 'unknown' : s.ok ? 'ok' : 'out']++;
            trace[dr && (dr.iwr != null || dr.rmsse != null) ? 'ok' : 'unknown']++;      // fuera de rango ya no cuenta (copTestUsable)
        });
        var crit = copFamilyCriteria(f.key, vehs, vehs[0] ? _libGetVehicleRegulation(vehs[0]) : '');
        var obs = copObfcmRows(vehs);
        m.fams.push({ key: f.key, obfcm: obs.length, name: (f.name || f.label) + (f.group && f.group.label ? ' · ' + f.group.label : ''), status: f.status, checks: copEuChecks({
            req: f.req, done: vehs.length, crit: crit, obfcm: copObfcmCalc(obs), trace: trace, soak: soak,
            coc: { ok: mine.filter(function(r) { return r.coc.ok; }).length, bad: mine.filter(function(r) { return !r.coc.ok; }).length } }) });
    });
    return m;
}

// ── Pantalla ──────────────────────────────────────────────────────────────

/** Aviso en el Panorama: ensayos de Europa sin respaldo. '' si no hay. */
function copEuNoteHTML() {
    var y = copRepYear(), n = copCocRows((typeof db !== 'undefined' && db.vehicles) || [], y).filter(function(r) { return r.approved && !r.coc.ok; }).length;
    if (!n) return '';
    return '<div class="cop-note cop-note--bad" data-cop-coc="' + n + '"><div class="cop-note-title">📄 ' + n + (n === 1 ? ' ensayo de Europa no cuenta' : ' ensayos de Europa no cuentan') + ': no se puede comprobar que corrió con los datos de su COC</div>' +
        'Casi siempre falta cargar el archivo del ICMS de esa unidad. <button type="button" class="btn btn-sm" style="margin-left: var(--space-xs);" onclick="copCocOpen()">Revisar</button></div>';
}

/** Renglón en Liberación y Aprobación: la prueba sigue su camino, pero así no contará para CoP. '' si no aplica. */
function copCocActionHTML(v) {
    var t = copNoCocText(v);
    if (!t) return '';
    var st = homoCocCheck(v).state;
    return '<div class="lib-action-row" data-coc-note="' + st + '">⊘ Puede seguir, pero <b>no contará para CoP</b>: ' + _copEsc(t) + '.</div>' +
        (st === 'sin-icms' || st === 'incompleto' ? '<button type="button" class="btn btn-sm" onclick="homoIcmsAttach(\'' + _copEuArg(v.id) + '\')">📥 Cargar su ICMS</button>' : '');
}

/** Abre la vista Europa en el respaldo del COC. */
function copCocOpen() {
    var g = document.getElementById('globalModal'); if (g) g.remove();
    if (typeof copRepClose === 'function') copRepClose();
    if (typeof switchPlatform === 'function' && !document.querySelector('#platform-cop.active')) switchPlatform('cop');
    copSetView('europe');
    var el = document.getElementById('cop-eu-coc'); if (el) el.scrollIntoView({ block: 'start' });
}

/** Repinta la vista si está abierta. Devuelve si lo estaba. */
function copEuRefresh() {
    if (copState.view !== 'europe' || !document.getElementById('cop-eu')) return false;
    copRender();
    return true;
}

var COP_EU_GROUPS = [
    ['sin-icms', 'Falta cargar su ICMS', 'Carga el archivo de cada unidad. Si la prueba corrió con esos coeficientes, empieza a contar en ese momento.'],
    ['incompleto', 'Su ICMS está incompleto', 'Vuelve a cargar el archivo: solo se llena lo que falta.'],
    ['sin-coeficientes', 'No se guardó con qué coeficientes corrió', 'Compárala con su archivo de VETS: si los gases coinciden, de ahí se toma con qué corrió el dinamómetro. Sin VETS, se completan con el reporte del dinamómetro.'],
    ['no-coincide', 'Corrió con otros datos', 'Si la ficha se tecleó mal, el archivo del ICMS la corrige. Si lo mal tecleado fue el dinamómetro, el archivo de VETS lo demuestra. Si de verdad corrió con otros coeficientes, nada lo arregla: ese vehículo no sirve para CoP y hay que ensayar otro.']
];

function _copEuCocRowHTML(r) {
    var v = r.v, id = _copEuArg(v.id), st = r.coc.state, sug = homoCocSuggest(v, (typeof homoState !== 'undefined' && homoState.catalog) || []);
    var btn = '';
    if (st === 'sin-icms' || st === 'incompleto') {
        btn = '<button type="button" class="btn btn-sm" onclick="homoIcmsAttach(\'' + id + '\')">📥 Cargar su ICMS</button>' +
            sug.slice(0, 3).map(function(s) { return '<button type="button" class="btn btn-sm btn-ghost" onclick="copCocLink(\'' + id + '\',\'' + _copEuArg(s.workOrder) + '\')">¿Es la WO ' + _copEsc(s.workOrder) + '?</button>'; }).join('');
    } else if (r.approved && !(r.coc.used && r.coc.used.source === 'vets')) {
        btn = '<button type="button" class="btn btn-sm" onclick="vetsAttachStart(\'comparar\',\'' + id + '\')">🔎 Comparar con VETS</button>' +
            (st === 'sin-coeficientes' ? '<button type="button" class="btn btn-sm btn-ghost" onclick="histOpenCompleteModal(\'' + id + '\')">📝 Completar</button>' : '');
    }
    return '<li class="cop-eu-row" data-cop-coc-row="' + _copEsc(st) + '"><div class="cop-eu-row-main"><div>' + (typeof fichaLinkHTML === 'function' ? fichaLinkHTML('vehiculo', v.id, _copEsc(r.vin)) : _copEsc(r.vin)) +
        ' <span class="u-muted">· ' + _copEsc(_crDay(r.date)) + ' · ' + _copEsc(diaName(_tpVehicleCfg(v))) + '</span></div>' +
        (st === 'sin-icms' ? '' : '<div class="cop-eu-why">' + _copEsc(r.coc.text.charAt(0).toUpperCase() + r.coc.text.slice(1)) + '.</div>') +
        (r.failed ? '<div class="cop-eu-why"><b>Esta prueba falló en gases (falla válida).</b> Resuelve su respaldo: no puede quedar fuera del CoP solo porque falta un archivo.</div>' : '') + '</div>' + (btn ? '<div class="cop-eu-row-act">' + btn + '</div>' : '') + '</li>';
}

function _copEuCocHTML(m) {
    var h = '<section class="card" id="cop-eu-coc"><div class="card-title" data-help="cop-coc-help">📄 Respaldo del COC</div>' +
        '<p class="cop-eu-lead">La norma pide probar cada unidad con la resistencia y la inercia de SU certificado (UN R154, Ap. 1 §1.1). La app compara lo que usó el dinamómetro contra el ICMS: solo cuenta lo que coincide.</p>';
    var after = m.ok.filter(function(r) { return r.coc.after; }).length;
    h += '<p class="cop-eu-lead">' + _copEuChip('ok', m.ok.length + (m.ok.length === 1 ? ' comprobado' : ' comprobados')) + ' ' + (m.pend.length ? _copEuChip('bad', m.pend.length + ' sin respaldo') : '') +
        (after ? ' <span class="u-muted">En ' + after + ' el ICMS se cargó después de la prueba; queda dicho en su registro.</span>' : '') + '</p>';
    if (!m.pend.length && !m.live.length) return h + '<p class="u-muted">' + (m.ok.length ? 'Todos los ensayos de Europa de ' + m.year + ' tienen su respaldo.' : 'Todavía no hay ensayos CoP de Europa en ' + m.year + '.') + '</p>' + _copEuTools(m) + '</section>';
    h += _copEuTools(m);
    COP_EU_GROUPS.forEach(function(g) {
        var L = m.pend.filter(function(r) { return r.coc.state === g[0]; });
        if (!L.length) return;
        h += '<h4 class="cop-eu-h">' + g[1] + ' (' + L.length + ')</h4><p class="cop-guide">' + g[2] + '</p><ul class="cop-eu-list">' + L.slice(0, 5).map(_copEuCocRowHTML).join('') + '</ul>' +
            (L.length > 5 ? '<details class="cop-eu-more"><summary>Ver ' + (L.length - 5) + ' más</summary><ul class="cop-eu-list">' + L.slice(5).map(_copEuCocRowHTML).join('') + '</ul></details>' : '');
    });
    if (m.live.length) h += '<details class="cop-eu-more"' + (m.pend.length ? '' : ' open') + '><summary>En curso, todavía sin respaldo (' + m.live.length + ')</summary><ul class="cop-eu-list">' + m.live.map(_copEuCocRowHTML).join('') + '</ul></details>';
    return h + '</section>';
}

function _copEuTools(m) {
    var falta = m.pend.concat(m.live).some(function(r) { return r.coc.state !== 'sin-coeficientes'; });
    return '<div class="cop-eu-tools">' + (falta ? '<label class="btn btn-sm cop-eu-file">📥 Cargar archivos del ICMS<input type="file" class="sr-only" multiple accept=".xlsx,.xls,.csv" onchange="homoIcmsBatchFiles(event)"></label>' +
        '<button type="button" class="btn btn-sm btn-ghost" onclick="copMasterImportOpen()">📥 COP Master</button>' +
        '<button type="button" class="btn btn-sm btn-ghost" onclick="copCocCopyVins()">📋 Copiar los VINes que faltan</button>' : '') +
        (m.rows.length ? '<button type="button" class="btn btn-sm btn-ghost" onclick="copCocXlsx()">📊 Excel del respaldo</button>' : '') +
        '<button type="button" class="btn btn-sm btn-ghost" onclick="copRepAuditOpen()">🔎 Todos los ensayos del año</button></div>' +
        (falta ? '<p class="cop-guide">Puedes elegir muchos archivos a la vez: cada uno se liga por el VIN que trae en el nombre. El COP Master trae los de todas las pruebas en un solo archivo.</p>' : '');
}

/** La vista completa. */
function copBuildEuropeHTML() {
    if (typeof homoInit === 'function') homoInit();
    var m = copEuModel(copRepYear());
    var h = '<div id="cop-eu" class="cop-eu"><p class="cop-eu-lead">Lo que pide la norma para la conformidad de la producción en Europa, y cómo va cada familia en ' + m.year + '. PRE-EURO 7 y EURO 7 se juzgan igual: las dos remiten a UN R154, párrafo 8.</p>' + copYearPickerHTML(m.year) + _copEuCocHTML(m);
    h += '<section class="card"><div class="card-title" data-help="cop-eu-help">🇪🇺 Requisitos por familia</div>';
    if (!m.fams.length) h += '<p class="u-muted">Ninguna familia de Europa tiene producción en ' + m.year + ' en el plan importado.</p>';
    else h += '<div class="cop-eu-grid">' + m.fams.map(function(f) {
        return '<article class="cop-eu-fam"><header><b>' + _copEsc(f.name) + '</b>' + _copEuChip({ ok: 'ok', fail: 'bad', open: 'warn', co2: 'warn', run: 'info' }[f.status.id] || 'none', f.status.label) + '</header><dl>' +
            f.checks.map(function(c) { return '<div data-eu="' + c.id + '"><dt>' + c.label + '</dt><dd>' + _copEuChip(c.tone, c.state) + (c.note ? ' <span class="u-muted">' + _copEsc(c.note) + '</span>' : '') + '</dd></div>'; }).join('') +
            '</dl><button type="button" class="btn btn-sm btn-ghost" onclick="copEuOpenFamily(\'' + _copEuArg(f.key) + '\')">Abrir en el Validador</button>' +
            (f.obfcm >= 3 ? ' <button type="button" class="btn btn-sm btn-ghost" onclick="copObfcmXlsx(\'' + _copEuArg(f.key) + '\')">📥 Hoja OBFCM</button>' : '') + '</article>';
    }).join('') + '</div>';
    h += '</section><details class="card cop-eu-limits"><summary><b>Lo que la app no puede comprobar</b></summary><ul>' + COP_EU_NOT_CHECKED.map(function(x) { return '<li>' + x + '</li>'; }).join('') + '</ul></details></div>';
    return h;
}

/** Requisitos de la norma que no salen de los datos de la plataforma: se dicen, no se dan por hechos. */
var COP_EU_NOT_CHECKED = [
    '<b>Que las unidades se tomaron al azar</b> de la producción de la familia (R154 §8.2.1).',
    '<b>Cada bloque de 5,000 unidades por separado</b> (§8.1.4 y §8.2.3). La norma pide repetir la verificación y repartirla en el año; la app cuenta los ensayos del año y da un solo veredicto por familia.',
    '<b>Que la familia de CoP sea la familia de interpolación del certificado</b> (§8.1.3.1). La app agrupa por modelo, motor, transmisión, paquete y carrocería.',
    '<b>De dónde salen el FCF y el factor de evolución</b>: se usan los que se capturan; deben ser los del certificado.',
    '<b>El combustible de cada ensayo</b> (§8.2.5) y el pesado de los filtros de partículas.'
];

function copEuOpenFamily(key) {
    if (typeof uiPref === 'function') uiPref('copGroupBy', 'cal');
    copOpenFamily(key);
}

/** Liga a un ensayo la Work Order del catálogo que tiene sus mismos coeficientes. La confirma una persona. */
function copCocLink(vehicleId, wo) {
    var v = (db.vehicles || []).filter(function(x) { return String(x.id) === String(vehicleId); })[0];
    var row = homoCocSuggest(v, homoState.catalog || []).filter(function(r) { return String(r.workOrder) === String(wo); })[0];
    if (!v || !row) { showToast('Esa Work Order ya no coincide con la prueba.', 'warning'); return; }
    showConfirmDialog({ title: '¿La Work Order de …' + String(v.vin).slice(-6) + ' es ' + wo + '?', type: 'warning', confirmText: 'Sí, es la suya',
        message: 'La prueba corrió con los mismos coeficientes que esa WO del catálogo. Eso no dice de qué VIN es: confírmalo en el ICMS o en la hoja de la unidad antes de aceptar.',
        onConfirm: function() {
            var out = homoIcmsBatchApply([{ fileName: 'Catálogo del ICMS', tail: v.vin, row: row }], [0], { vehicleId: v.id });
            if (!out) return;
            if (out.error || !out.aplicados) { showToast(out.error || 'No se llenó nada: la unidad cambió mientras tanto.', 'error'); return; }
            showToast('Ligada a la WO ' + wo + '. La prueba ya tiene respaldo.', 'success');
            copEuRefresh();
        } });
}

function copCocCopyVins() {
    var m = copEuModel(copRepYear());
    var L = m.pend.concat(m.live).filter(function(r) { return r.coc.state === 'sin-icms' || r.coc.state === 'incompleto'; }).map(function(r) { return r.vin; });
    var txt = L.filter(function(x, i) { return x && L.indexOf(x) === i; }).join('\n');
    var fail = function() { showModal({ title: 'VINes sin ICMS', body: '<textarea readonly rows="10" style="width:100%;">' + _copEsc(txt) + '</textarea>', buttons: [{ label: 'Cerrar' }] }); };
    if (!txt) { showToast('Todos tienen su ICMS cargado.', 'info'); return; }
    if (!navigator.clipboard || !navigator.clipboard.writeText) return fail();
    navigator.clipboard.writeText(txt).then(function() { showToast(txt.split('\n').length + ' VIN(es) copiados.', 'success'); }, fail);
}

// ── Formatos en Excel ─────────────────────────────────────────────────────

function _copEuXlsxStyles() {
    var st = function(o) { return Object.assign({ font: { sz: 10, name: 'Arial', b: !!o.b, color: o.color || '000000' }, border: o.nb ? undefined : 'thin', align: { h: o.h || 'center', v: 'center', wrap: !!o.wrap } }, o.fill ? { fill: o.fill } : {}, o.fmt ? { numFmt: o.fmt } : {}); };
    return { st: st, head: st({ b: 1, fill: 'DDEBF7', wrap: 1 }), title: st({ b: 1, nb: 1, h: 'left' }), note: st({ nb: 1, h: 'left', color: '595959' }) };
}

function _copEuDownload(spec, name, what, after) {
    return xwBuildCompressed(spec).then(function(bytes) {
        var a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
        a.download = name;
        document.body.appendChild(a); a.click();
        setTimeout(function() { try { URL.revokeObjectURL(a.href); a.remove(); } catch (e) {} }, 1500);
        if (typeof auditLog === 'function') auditLog('cop', what, { type: 'cop', label: name }, 'Descargado: ' + name, { after: after });
        showToast('Descargado: ' + name, 'success');
        return true;
    }).catch(function(e) { showToast('No se pudo armar el Excel: ' + (e && e.message ? e.message : e) + '. Usa 🐞 para reportarlo.', 'error'); return false; });
}

/** Hoja OBFCM de una familia: cada paso con su fórmula y la tabla A2/3 completa. PURA. o = {family, year, rows, by, date, appVersion} */
function copObfcmXlsxSpec(o) {
    var S = _copEuXlsxStyles(), st = S.st, cells = [], rows = o.rows, n = rows.length, c = copObfcmCalc(rows), R0 = 6, R1 = R0 + n - 1;
    var put = function(r, col, v, s, f) { var x = { r: r, c: col, v: v, s: s }; if (f) x.f = f; cells.push(x); };
    put(1, 1, 'Verificación de la exactitud del OBFCM en CoP — ' + o.family, S.title);
    put(2, 1, 'UN R154, Apéndice 2 §3.4 (A = ' + COP_OBFCM.A + ', Tabla A2/3) y Apéndice 5 §4.2 (exactitud entre −5 % y +5 %).', S.note);
    put(3, 1, 'Elaborado el ' + (o.date || '') + (o.by ? ' por ' + o.by : '') + ' · KIA EmLab ' + (o.appVersion || ''), S.note);
    ['No.', 'VIN', 'Fecha de prueba', 'Consumo WLTP (L)', 'Consumo OBFCM (L)', 'Exactitud', 'x = 1/(1 − exactitud)', '¿Dentro de ±5 %?'].forEach(function(t, i) { put(R0 - 1, i + 1, t, S.head); });
    rows.forEach(function(r, i) {
        var q = R0 + i, acc = r.accPct / 100, full = r.wltpL !== null && r.obfcmL !== null, D = st({ fmt: '0.0000', fill: 'FFFFCC' });
        put(q, 1, i + 1, st({})); put(q, 2, r.vin, st({})); put(q, 3, r.date || '', st({}));
        put(q, 4, r.wltpL === null ? '' : r.wltpL, D); put(q, 5, r.obfcmL === null ? '' : r.obfcmL, D);
        put(q, 6, acc, st({ fmt: '0.0000%' }), full ? '(D' + q + '-E' + q + ')/D' + q : null);
        put(q, 7, 1 / (1 - acc), st({ fmt: '0.000000' }), '1/(1-F' + q + ')');
        put(q, 8, Math.abs(acc) <= COP_OBFCM.maxPct / 100 ? 'Sí' : 'No', st({}), 'IF(ABS(F' + q + ')<=' + COP_OBFCM.maxPct / 100 + ',"Sí","No")');
    });
    var T0 = 7, tc = 11, last = T0 + 13, tbl = '$K$' + T0 + ':$O$' + last;   // Tabla A2/3 a la derecha
    put(5, tc, 'Tabla A2/3', S.head); [1, 2, 3, 4].forEach(function(k) { put(5, tc + k, '', S.head); });
    ['n', 'tP1', 'tP2', 'tF1', 'tF2'].forEach(function(t, k) { put(6, tc + k, t, S.head); });
    for (var k = 3; k <= 16; k++) { var t = COP_CO2_TABLE[k]; [k, t.tP1, t.tP2, t.tF1, t.tF2].forEach(function(v, j) { put(T0 + k - 3, tc + j, v, st({})); }); }
    var x = 'G' + R0 + ':G' + R1, b = R1 + 2, F = st({ fmt: '0.000000' });
    var line = function(i, label, v, f, s) { put(b + i, 6, label, S.head); put(b + i, 7, v, s || F, f); };
    line(0, 'n', n, 'COUNT(' + x + ')', st({}));
    line(1, 'Promedio', c.mean, 'AVERAGE(' + x + ')');
    line(2, 'Desviación s', c.s, 'STDEV(' + x + ')');
    line(3, 'A', COP_OBFCM.A, null, st({ fmt: '0.0000' }));
    var N = 'MIN(G' + b + ',16)', lk = function(j) { return 'VLOOKUP(' + N + ',' + tbl + ',' + j + ',FALSE)'; };
    line(4, 'Pasa si ≤', c.passBound, 'G' + (b + 3) + '-(' + lk(2) + '+' + lk(3) + ')*G' + (b + 2));
    line(5, 'Falla si >', c.failBound, 'G' + (b + 3) + '+(' + lk(4) + '-' + lk(5) + ')*G' + (b + 2));
    var w = { PASS: 'CONCORDANTE', FAIL: 'NO CONCORDANTE', CONTINUE: 'OTRO ENSAYO' };
    line(6, 'Decisión', w[c.decision], 'IF(G' + (b + 1) + '<=G' + (b + 4) + ',"CONCORDANTE",IF(G' + (b + 1) + '>G' + (b + 5) + ',"NO CONCORDANTE","OTRO ENSAYO"))', st({ b: 1, fill: { PASS: 'C6EFCE', FAIL: 'FFC7CE' }[c.decision] || 'FFEB9C' }));
    return { title: 'OBFCM CoP', creator: 'KIA EmLab', appVersion: o.appVersion, sheets: [{ name: 'OBFCM', cells: cells, showGrid: false, print: { landscape: true, fitWidth: 1 },
        merges: [xwRange(5, tc, 5, tc + 4)], rows: { 5: { height: 30 } },
        cols: [{ min: 1, width: 6 }, { min: 2, width: 22 }, { min: 3, width: 14 }, { min: 4, max: 5, width: 14 }, { min: 6, width: 16 }, { min: 7, width: 18 }, { min: 8, width: 14 }, { min: 9, max: 10, width: 3 }, { min: 11, max: 15, width: 9 }] }] };
}

function copObfcmXlsx(key) {
    var rows = copObfcmRows(copFamilyCounting(key)), fam = String(key).split('|').filter(function(x) { return x && x !== '0'; }).join(' ');
    if (rows.length < 3) { showToast('Hacen falta 3 ensayos con lectura de OBFCM; hay ' + rows.length + '.', 'warning'); return Promise.resolve(false); }
    return _copEuDownload(copObfcmXlsxSpec({ family: fam, rows: rows, by: _copWho(), date: localToday(), appVersion: APP_VERSION }), 'OBFCM CoP ' + fam.replace(/[^\w.-]+/g, '-') + '.xlsx', 'cop_obfcm_xlsx', { family: key, tests: rows.length });
}

/**
 * Excel del respaldo: un renglón por ensayo, lo del ICMS contra lo que corrió, con sus fórmulas.
 * PURA. o = {year, rows (copCocRows), nameOf(v), by, date, appVersion}
 */
function copCocXlsxSpec(o) {
    var S = _copEuXlsxStyles(), st = S.st, cells = [], H = 6, R0 = 7, V = [20, 80, 130];
    var put = function(r, c, v, s, f) { var x = { r: r, c: c, v: v === null || v === undefined ? '' : v, s: s }; if (f) x.f = f; cells.push(x); };
    put(1, 1, 'Respaldo del COC (ICMS) de los ensayos CoP de Europa — ' + o.year, S.title);
    put(2, 1, 'UN R154, Apéndice 1 §1.1: cada vehículo se prueba con la inercia y la resistencia al avance de ese vehículo. La resistencia se compara como fuerza F = f0 + f1·v + f2·v².', S.note);
    put(3, 1, 'Coincide: fuerza dentro de ' + HOMO_COC_TOL.forcePct + ' % entre 20 y 130 km/h, e inercia dentro de ' + HOMO_COC_TOL.inertiaPct + ' % o hasta ' + HOMO_COC_TOL.inertiaPlusKg + ' kg arriba (Anexo B4 §7.2.1).', S.note);
    put(4, 1, 'Elaborado el ' + (o.date || '') + (o.by ? ' por ' + o.by : '') + ' · KIA EmLab ' + (o.appVersion || ''), S.note);
    var cols = [['No.', 6], ['VIN', 21], ['Fecha de prueba', 12], ['Familia', 34], ['Work Order', 18], ['WVTA', 26], ['f0', 9], ['f1', 9], ['f2', 10], ['TM', 9], ['MR', 8], ['Inercia TM + MR', 11], ['CO₂ declarado', 11],
                ['A', 9], ['B', 9], ['C', 10], ['Inercia (ETW)', 11], ['De dónde sale', 12]].concat(V.map(function(v) { return ['Dif. a ' + v + ' km/h', 10]; }), [['Dif. máxima', 10], ['Dif. inercia (kg)', 10], ['Respaldo', 18], ['Detalle', 60], ['ICMS cargado', 13]]);
    [[1, 6, 'Ensayo'], [7, 13, 'Datos del ICMS (COC)'], [14, 18, 'Con lo que corrió el dinamómetro'], [19, 23, 'Comparación'], [24, 26, 'Resultado']].forEach(function(g) { for (var c = g[0]; c <= g[1]; c++) put(H - 1, c, c === g[0] ? g[2] : '', S.head); });
    cols.forEach(function(c, i) { put(H, i + 1, c[0], S.head); });
    o.rows.forEach(function(r, i) {
        var q = R0 + i, h = r.v.homolog || {}, u = r.coc.used, n = function(k) { return _homoNum(h[k]); }, N = function(f, fill) { return st({ fmt: f, fill: fill }); };
        var ic = [n('f0'), n('f1'), n('f2'), n('tm'), n('mr')], full = ic.every(function(x) { return x !== null; }), T = st({}), Y = 'FFFFCC';
        put(q, 1, i + 1, T); put(q, 2, r.vin, T); put(q, 3, r.date, T); put(q, 4, o.nameOf ? o.nameOf(r.v) : '', st({ h: 'left' })); put(q, 5, h.workOrder || '', T); put(q, 6, h.wvta || '', T);
        ['0.0##', '0.000##', '0.00000', '0.0', '0.0'].forEach(function(f, k) { put(q, 7 + k, ic[k], N(f, Y)); });
        put(q, 12, full ? ic[3] + ic[4] : null, N('0.0'), full ? 'J' + q + '+K' + q : null);
        put(q, 13, n('co2Target'), N('0.0', Y));
        put(q, 14, u && u.tA, N('0.0##', Y)); put(q, 15, u && u.tB, N('0.000##', Y)); put(q, 16, u && u.tC, N('0.00000', Y)); put(q, 17, u && u.etw, N('0.0', Y)); put(q, 18, u ? (u.source === 'vets' ? 'VETS' : 'Operación') : '', T);
        var both = full && !!u;
        V.forEach(function(v, k) {
            var F = both ? ic[0] + ic[1] * v + ic[2] * v * v : null, U = both ? u.tA + u.tB * v + u.tC * v * v : null;
            var fi = '(G' + q + '+H' + q + '*' + v + '+I' + q + '*' + v * v + ')', fu = '(N' + q + '+O' + q + '*' + v + '+P' + q + '*' + v * v + ')';
            put(q, 19 + k, both ? U / F - 1 : null, N('0.00%'), both ? fu + '/' + fi + '-1' : null);
        });
        put(q, 22, r.coc.forcePct === null ? null : r.coc.forcePct / 100, N('0.00%'));
        put(q, 23, both ? u.etw - ic[3] - ic[4] : null, N('0.0'), both ? 'Q' + q + '-L' + q : null);
        put(q, 24, HOMO_COC_STATES[r.coc.state].label, st({ b: 1, fill: r.coc.ok ? 'C6EFCE' : r.coc.state === 'no-coincide' ? 'FFC7CE' : 'FFEB9C' }));
        put(q, 25, (r.failed ? 'Falla válida en gases. ' : '') + r.coc.text, st({ h: 'left', wrap: 1 })); put(q, 26, String(h.at || '').slice(0, 10), T);
    });
    return { title: 'Respaldo COC', creator: 'KIA EmLab', appVersion: o.appVersion, sheets: [{ name: 'Respaldo COC ' + o.year, cells: cells, showGrid: false, freeze: { row: R0, col: 3 }, print: { landscape: true, fitWidth: 1 },
        autoFilter: xwRange(H, 1, Math.max(H, R0 + o.rows.length - 1), cols.length), rows: o.rows.reduce(function(a, r, i) { if (r.coc.text.length > 55) a[R0 + i] = { height: 15 * Math.ceil(r.coc.text.length / 55) }; return a; }, { 5: { height: 18 }, 6: { height: 32 } }),
        merges: [[1, 6], [7, 13], [14, 18], [19, 23], [24, 26]].map(function(g) { return xwRange(H - 1, g[0], H - 1, g[1]); }),
        cols: cols.map(function(c, i) { return { min: i + 1, width: c[1] }; }) }] };
}

function copCocXlsx() {
    var m = copEuModel(copRepYear());
    return _copEuDownload(copCocXlsxSpec({ year: m.year, rows: m.rows, nameOf: function(v) { return copRepShortName(_tpVehicleCfg(v)); }, by: _copWho(), date: localToday(), appVersion: APP_VERSION }),
        'Respaldo COC Europa ' + m.year + '.xlsx', 'cop_coc_xlsx', { tests: m.rows.length, sinRespaldo: m.pend.length });
}

// ── Ayuda ─────────────────────────────────────────────────────────────────
Object.assign(CASCADE_TOOLTIPS, {
    'cop-coc-help': { title: 'Respaldo del COC', text: 'Cada prueba guarda con qué coeficientes corrió el dinamómetro. La app los compara con los del ICMS de esa unidad: la resistencia como fuerza a cada velocidad, y la inercia contra TM + MR. Si coinciden, la prueba tiene respaldo aunque el ICMS se haya cargado después. Si no, no cuenta para CoP; sigue en el historial y en su F05.' },
    'cop-eu-help': { title: 'Requisitos por familia', text: 'Una familia es concordante solo si pasa en TODOS los gases y en CO₂ (UN R154 §8.2.3.2). PM y PN se juzgan cuando hay 3 ensayos con dato. El OBFCM es otra verificación, con su propia decisión. El trazo y el reposo son evidencia de cada ensayo.' },
    'cop-obfcm-help': { title: 'OBFCM', text: 'El vehículo mide su propio consumo. En cada prueba se compara con el del laboratorio: exactitud = (WLTP − OBFCM) / WLTP, y debe quedar entre −5 % y +5 %. Para la familia se usa x = 1/(1 − exactitud) con la misma prueba estadística del CO₂ y A = 1.0526.' }
});
if (typeof HELP_TABS !== 'undefined') HELP_TABS['cop-europe'] = { title: 'CoP de Europa', text: 'Qué pide UN R154 y cómo va cada familia: ensayos, datos del COC, gases, partículas, CO₂, OBFCM, trazo y reposo.', tips: [
    'Un ensayo de Europa cuenta solo si se comprueba que corrió con los datos del ICMS de su unidad.',
    'Para las pruebas anteriores, carga aquí sus archivos del ICMS (muchos a la vez) o el COP Master.',
    'El Excel del respaldo trae, ensayo por ensayo, lo del ICMS contra lo que corrió, con sus fórmulas.'] };
