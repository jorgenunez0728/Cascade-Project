// ╔══════════════════════════════════════════════════════════════════════╗
// ║  [3.49.0] PLAN → REGLAS                                               ║
// ║  Cuántas pruebas se piden, en qué orden se prueban y otros ajustes.   ║
// ║  La pantalla abre en lo que falta decidir y dice cada regla como una  ║
// ║  frase; se corrige al tocarla. La tabla de prioridad (tp-score-*)     ║
// ║  sigue en testplan.js: aquí solo se monta.                            ║
// ╚══════════════════════════════════════════════════════════════════════╝

/** Qué secciones están abiertas. En memoria: es de esta visita, no una preferencia. */
var _rg = { open: {} };

// ── 1. El modelo ─────────────────────────────────────────────────────────────

/**
 * LA definición de lo que muestra Reglas. PURA.
 * src: {rules, configs, corporate(cfg) = la pide corporativo, off(cfg) = familia fuera del
 *       conteo, isEV(norma)}
 * → {rows:[{rule, n, vol, hq, req, issue}], none:[…ratio 0], pending:[{rgn, reg, n, vol}], unruled}
 * `req` = lo que la regla pide en las configuraciones que NO lleva corporativo.
 * `issue`: 'repetida' (otra igual va antes y es la que manda) | 'sin-unidades'.
 * `pending` = con producción, sin regla y sin nadie que las pida: falta decidir. Un eléctrico no
 * lleva prueba de emisiones y lo que no se produce no pide nada: ninguno de los dos se pregunta.
 */
function tpRulesModel(src) {
    var rules = src.rules || [], at = {}, seen = {};
    var vol = function(c) { return (Number(c.total) || 0) + (Number(c.hist) || 0); };
    var rows = rules.map(function(r) {
        var k = _tpNorm(r.region || '*') + '|' + _tpNorm(r.regulation || '*');
        var x = { rule: r, n: 0, vol: 0, hq: 0, req: 0, issue: '' };
        if (seen[k]) x.issue = 'repetida';
        else { seen[k] = true; at[k] = x; if (Number(r.ratio) > 0 && !(Number(r.per) > 0)) x.issue = 'sin-unidades'; }
        return x;
    });
    var rowOf = function(m) { return m._matchType === 'sin-regla' ? null : at[_tpNorm(m.region || '*') + '|' + _tpNorm(m.regulation || '*')]; };
    var pend = {}, unruled = 0, own = [];
    (src.configs || []).forEach(function(c) {
        if (!c || c.paused) return;
        var x = rowOf(tpRuleMatch(rules, c)), hq = !!(src.corporate && src.corporate(c));
        if (!hq) own.push(c);
        if (x) { x.n++; x.vol += vol(c); if (hq) x.hq++; return; }
        if (hq) return;
        unruled++;
        if (!vol(c) || (src.isEV && src.isEV(c.reg))) return;
        var k = _tpNorm(c.rgn) + '|' + _tpNorm(c.reg);
        var g = pend[k] || (pend[k] = { rgn: c.rgn || '', reg: c.reg || '', n: 0, vol: 0 });
        g.n++; g.vol += vol(c);
    });
    // Lo que pide cada regla: la misma cuenta del plan (los rines juntos, tpTireGroupsCompute).
    var G = tpTireGroupsCompute(own, {}, function(c) {
        var m = tpRuleMatch(rules, c);
        return src.off && src.off(c) ? Object.assign({}, m, { ratio: 0 }) : m;
    }).groups;
    Object.keys(G).forEach(function(k) { var x = rowOf(G[k].rule); if (x) x.req += G[k].req; });
    var byVol = function(a, b) { return (b.vol - a.vol) || (b.n - a.n); };
    // Al final, las que hoy no deciden nada: las lleva corporativo o no aplican a nada.
    var idle = function(x) { return x.hq === x.n ? 1 : 0; };
    return {
        rows: rows.filter(function(x) { return Number(x.rule.ratio) > 0; }).sort(function(a, b) { return (idle(a) - idle(b)) || byVol(a, b); }),
        none: rows.filter(function(x) { return !(Number(x.rule.ratio) > 0); }).sort(byVol),
        pending: Object.keys(pend).map(function(k) { return pend[k]; }).sort(byVol),
        unruled: unruled
    };
}

/** El modelo con los datos de este equipo. `rules` permite preguntar "¿y si la regla fuera…?". */
function _tpRulesModelNow(rules) {
    var hq = {};
    tpGetAnalysis().forEach(function(a) { if (a.copYear) hq[a.desc] = true; });
    return tpRulesModel({
        rules: rules || tpState.rules, configs: tpState.planData,
        corporate: function(c) { return !!hq[c.desc]; },
        off: function(c) { return tpFamilyReqExcluded(tpFamilyKeyForCfg(c)); },
        isEV: function(reg) { return typeof _isEVRegulation === 'function' && _isEVRegulation(reg); }
    });
}

function _rgN(n) { return (Number(n) || 0).toLocaleString('es-MX'); }
function _rgCfg(n) { return n === 1 ? '1 configuración' : _rgN(n) + ' configuraciones'; }
function _rgTests(n) { return n === 1 ? '1 prueba' : _rgN(n) + ' pruebas'; }

/** A quién aplica una regla, como se dice. */
function tpRuleWho(region, regulation) {
    var all = function(v) { v = _tpNorm(v || '*'); return v === '*'; };
    if (all(region) && all(regulation)) return 'Todo lo demás';
    return (all(region) ? 'Cualquier región' : uiLabel('region', region)) + ' · ' + (all(regulation) ? 'todas las normas' : regulation);
}
/** Lo que pide una regla, como se dice. PURA. */
function tpRuleAsk(r) {
    if (!(Number(r.ratio) > 0)) return 'No se le piden pruebas';
    if (!(Number(r.per) > 0)) return 'Falta decir por cada cuántas unidades';
    return _rgTests(Number(r.ratio)) + ' por cada ' + _rgN(r.per) + ' unidades';
}
/** El nombre que la app le pone a una regla (el que sale en el Excel de auditoría). PURA. */
function _tpRuleAutoLabel(region, regulation) {
    region = region || '*'; regulation = regulation || '*';
    return regulation === '*' ? (region === '*' ? 'Todas' : region) : region + ' / ' + regulation;
}

// ── 2. Escribir una regla ────────────────────────────────────────────────────

function tpRuleById(id) { return (tpState.rules || []).find(function(r) { return String(r.id) === String(id); }) || null; }

/** ¿Se puede guardar esta regla? PURA. → {ok} | {ok:false, field, msg} */
function tpRuleCheck(rules, id, d) {
    var ratio = Number(d.ratio), per = Number(d.per);
    if (d.ratio === '' || !isFinite(ratio) || ratio < 0) return { ok: false, field: 'ratio', msg: 'Escribe cuántas pruebas. Con 0 no se le piden.' };
    if (ratio > 0 && (d.per === '' || !isFinite(per) || per <= 0)) return { ok: false, field: 'per', msg: 'Escribe por cada cuántas unidades (Ej.: 10000).' };
    var k = function(r) { return _tpNorm(r.region || '*') + '|' + _tpNorm(r.regulation || '*'); };
    var twin = (rules || []).find(function(r) { return String(r.id) !== String(id) && k(r) === k(d); });
    if (twin) return { ok: false, field: 'regulation', msg: 'Ya hay una regla para eso (' + tpRuleAsk(twin).toLowerCase() + '). Corrige esa.' };
    return { ok: true };
}

/**
 * EL escritor de una regla. id = null la crea. Pide plan.manage, sella `updatedAt` (gana la
 * edición más nueva entre equipos) y queda en el historial con antes y después.
 */
function tpRuleSave(id, d, opts) {
    opts = opts || {};
    if (typeof authRequire === 'function' && !authRequire('plan.manage', 'cambiar las reglas del plan')) return { ok: false, msg: '' };
    var chk = tpRuleCheck(tpState.rules, id, d);
    if (!chk.ok) return chk;
    var old = id == null ? null : tpRuleById(id);
    if (id != null && !old) return { ok: false, msg: 'Otra persona borró esta regla mientras la editabas.' };
    var snap = function(r) { return r ? { region: r.region, regulation: r.regulation, ratio: r.ratio, per: r.per, label: r.label } : null; };
    var before = snap(old);
    var by = (typeof authGetCurrentUserName === 'function' && authGetCurrentUserName('')) || '';
    var region = d.region || '*', regulation = d.regulation || '*';
    // El nombre que puso la app sigue a la regla; el que escribió una persona se queda.
    var label = String(d.label || '').trim();
    if (!label || (old && label === old.label && label === _tpRuleAutoLabel(old.region, old.regulation))) label = _tpRuleAutoLabel(region, regulation);
    var next = { region: region, regulation: regulation, ratio: Number(d.ratio), per: Number(d.per) > 0 ? Number(d.per) : 10000,
                 label: label, updatedAt: new Date().toISOString(), by: by };
    if (before && stableStringify(before) === stableStringify(snap(next))) return { ok: true, same: true };
    if (old) Object.assign(old, next);
    else {
        var maxId = tpState.rules.reduce(function(m, r) { return Math.max(m, Number(r.id) || 0); }, 0);
        old = Object.assign({ id: maxId + 1 }, next);
        tpState.rules.push(old);
    }
    if (typeof auditLog === 'function') auditLog('testplan', before ? 'regla_editada' : 'regla_agregada', { type: 'config', id: old.id, label: tpRuleWho(region, regulation) },
        tpRuleAsk(next), { before: before || {}, after: snap(next) });
    if (!opts.skipSave) { tpSave(); tpRender(); }
    return { ok: true, id: old.id };
}

/** "Así está bien": lo que falta decidir queda escrito como regla de cero. No cambia ningún número. */
function tpRulesSettle() {
    if (typeof authRequire === 'function' && !authRequire('plan.manage', 'cambiar las reglas del plan')) return;
    var list = _tpRulesModelNow().pending;
    if (!list.length) return;
    undoableAction('testplan', list.length === 1 ? '1 norma quedó sin pruebas' : list.length + ' normas quedaron sin pruebas', function() {
        list.forEach(function(g) { tpRuleSave(null, { region: g.rgn, regulation: g.reg, ratio: 0, per: 10000 }, { skipSave: true }); });
        tpSave(); tpRender();
    });
}

function tpRuleDeleteAsk(id) {
    if (typeof authRequire === 'function' && !authRequire('plan.manage', 'borrar una regla del plan')) return;
    var r = tpRuleById(id); if (!r) return;
    var who = tpRuleWho(r.region, r.regulation);
    showConfirmDialog({ title: '¿Borrar la regla de ' + escapeHtml(who) + '?',
        message: 'Lo que cubría se queda sin regla, o pasa a una más general si la hay. Podrás deshacerlo unos segundos.',
        type: 'danger', confirmText: 'Borrar', cancelText: 'Cancelar' }).then(function(ok) {
        if (!ok || !tpRuleById(id)) return;
        undoableAction('testplan', 'Se borró la regla de ' + who, function() {
            tpState.rules = tpState.rules.filter(function(x) { return x !== tpRuleById(id); });
            if (typeof auditLog === 'function') auditLog('testplan', 'regla_borrada', { type: 'config', id: r.id, label: who }, tpRuleAsk(r),
                { before: { region: r.region, regulation: r.regulation, ratio: r.ratio, per: r.per }, after: {} });
            tpSave(); tpRender();
        });
    });
}

/** Regiones y normas que se pueden elegir: las del catálogo, las del plan y las que ya tienen regla. */
function _tpRuleChoices(field, ruleField, header, current) {
    var seen = {}, out = [];
    var add = function(v) { v = String(v || '').trim(); var k = _tpNorm(v); if (!v || v === '*' || seen[k]) return; seen[k] = true; out.push(v); };
    add(current);
    (tpState.planData || []).forEach(function(c) { add(c[field]); });
    (typeof allConfigurations !== 'undefined' ? allConfigurations : []).forEach(function(c) { add(c[header]); });
    (tpState.rules || []).forEach(function(r) { add(r[ruleField]); });
    return out.sort();
}

/** El editor de una regla: quién, cuántas y qué pasa si se guarda. */
function tpRuleEdit(id, seed) {
    if (typeof authRequire === 'function' && !authRequire('plan.manage', 'cambiar las reglas del plan')) return;
    var r = id == null ? Object.assign({ region: '*', regulation: '*', ratio: 1, per: 10000, label: '' }, seed || {}) : tpRuleById(id);
    if (!r) { showToast('Otra persona borró esta regla.', 'info'); tpRender(); return; }
    var sel = function(name, label, opts, cur, all, kind) {
        return '<label class="rg-f"><span>' + label + '</span><select id="rg-' + name + '" class="tp-select"><option value="*">' + all + '</option>' +
            opts.map(function(o) { return '<option value="' + escapeHtml(o) + '"' + (_tpNorm(o) === _tpNorm(cur) ? ' selected' : '') + '>' + escapeHtml(kind ? uiLabel(kind, o) : o) + '</option>'; }).join('') +
            '</select></label>';
    };
    var body = '<div class="rg-form" oninput="_tpRuleEditPreview(' + (id == null ? 'null' : '\'' + escapeHtml(String(id)) + '\'') + ')">' +
        sel('region', 'Región', _tpRuleChoices('rgn', 'region', 'REGION', r.region), r.region, 'Todas las regiones', 'region') +
        sel('regulation', 'Norma', _tpRuleChoices('reg', 'regulation', 'EMISSION REGULATION', r.regulation), r.regulation, 'Todas las normas') +
        '<div class="rg-f2"><label class="rg-f"><span>Pruebas</span><input id="rg-ratio" class="tp-input" type="number" inputmode="numeric" min="0" step="1" value="' + escapeHtml(String(r.ratio)) + '"></label>' +
        '<label class="rg-f"><span>Por cada… unidades</span><input id="rg-per" class="tp-input" type="number" inputmode="numeric" min="0" step="any" value="' + escapeHtml(String(r.per)) + '"></label></div>' +
        '<p class="rg-prev" id="rg-prev" aria-live="polite"></p>' +
        '<details class="rg-more"><summary>Nombre en el Excel de auditoría</summary><input id="rg-label" class="tp-input" aria-label="Nombre en el Excel de auditoría" placeholder="Ej.: USA / SULEV 30" value="' + escapeHtml(r.label || '') + '"></details>' +
        (id == null ? '' : '<button type="button" class="tp-btn tp-btn-ghost rg-del" id="rg-del">🗑 Borrar esta regla</button>') + '</div>';
    var close = function() { document.getElementById('globalModal').style.display = 'none'; };
    showModal({ title: id == null ? 'Agregar una regla' : escapeHtml(tpRuleWho(r.region, r.regulation)), body: body, buttons: [
        { label: 'Cancelar' },
        { label: 'Guardar', cls: 'btn-primary', onclick: function() {
            var res;
            undoableAction('testplan', 'Regla guardada', function() { res = tpRuleSave(id, _tpRuleForm()); return res.ok && !res.same; });
            if (res.ok) { close(); return; }
            if (res.field) uiInvalid(document.getElementById('rg-' + res.field), res.msg); else if (res.msg) showToast(res.msg, 'error');
        } }
    ] });
    var del = document.getElementById('rg-del');
    if (del) del.addEventListener('click', function() { close(); var m = document.getElementById('globalModal'); if (m) m.remove(); tpRuleDeleteAsk(id); });
    _tpRuleEditPreview(id);
}
function _tpRuleForm() {
    var v = function(k) { var e = document.getElementById('rg-' + k); return e ? e.value : ''; };
    return { region: v('region'), regulation: v('regulation'), ratio: v('ratio'), per: v('per'), label: v('label') };
}

/** Lo que cambia si se guarda, con la misma cuenta del plan. */
function _tpRuleEditPreview(id) {
    var el = document.getElementById('rg-prev'); if (!el) return;
    var d = _tpRuleForm(), chk = tpRuleCheck(tpState.rules, id, d);
    if (!chk.ok) { el.textContent = chk.msg; return; }
    var draft = { id: '__draft', region: d.region, regulation: d.regulation, ratio: Number(d.ratio), per: Number(d.per) || 1, label: '' };
    var rest = tpState.rules.filter(function(r) { return id == null || String(r.id) !== String(id); });
    var find = function(m) { return m.rows.concat(m.none).find(function(x) { return x.rule.id === draft.id || (id != null && String(x.rule.id) === String(id)); }); };
    var sum = function(m) { return m.rows.reduce(function(s, x) { return s + x.req; }, 0); };
    var hoy = _tpRulesModelNow(), con = _tpRulesModelNow(rest.concat([draft])), x = find(con);
    var mine = x ? x.n - x.hq : 0, a = sum(hoy), b = sum(con);
    el.textContent = !x || !x.n ? 'Hoy no aplica a nada del plan de producción.'
        : (mine ? 'Aplica a ' + _rgCfg(mine) + (x.rule.ratio > 0 ? ' y pide ' + _rgTests(x.req) + '.' : ': no se les piden pruebas.') : '') +
          (x.hq ? (mine ? ' Otras ' : 'Aplica a ') + _rgCfg(x.hq) + (mine ? ' las' : ', que') + ' lleva corporativo: el armador no usa esta regla con ellas.' : '') +
          (a !== b ? ' El total de estas reglas pasa de ' + _rgN(a) + ' a ' + _rgTests(b) + '.' : '');
}

// ── 3. La pantalla ───────────────────────────────────────────────────────────

function _rgDetails(key, cls, title, value, body, tone) {
    return '<details class="rg-set ' + cls + '"' + (_rg.open[key] ? ' open' : '') + ' ontoggle="_rg.open[\'' + key + '\']=this.open">' +
           '<summary><span class="rg-t"><b>' + title + '</b>' + (value ? '<span class="rg-v' + (tone ? ' rg-v--' + tone : '') + '">' + value + '</span>' : '') + '</span></summary>' +
           '<div class="rg-body">' + body + '</div></details>';
}

function _rgRuleHTML(x) {
    var r = x.rule, sub = x.issue === 'repetida' ? 'Está repetida: manda la otra regla igual' : !x.n ? 'Hoy no aplica a nada del plan'
        : x.hq === x.n && x.rule.ratio > 0 ? _rgCfg(x.n) + ' · el armador usa lo de corporativo, no esta regla'
        : _rgCfg(x.n) + (x.rule.ratio > 0 ? ' · pide ' + _rgTests(x.req) : '') + (x.hq ? ' · ' + x.hq + ' las lleva corporativo' : '');
    return '<button type="button" class="rg-rule' + (x.issue ? ' rg-rule--bad' : '') + (!x.n || (x.hq === x.n && x.n) ? ' rg-rule--off' : '') + '" onclick="tpRuleEdit(\'' + escapeHtml(String(r.id)) + '\')">' +
           '<span class="rg-t"><b>' + escapeHtml(tpRuleWho(r.region, r.regulation)) + '</b>' + (r.ratio > 0 ? '<span>' + tpRuleAsk(r) + '</span>' : '') + '<small>' + sub + '</small></span></button>';
}

/** Lo que falta decidir. Sin nada pendiente no ocupa espacio. */
function _rgPendingHTML(m) {
    var h = '', bad = m.rows.concat(m.none).filter(function(x) { return x.issue; });
    if (bad.length) h += '<p class="rg-warn">⚠ ' + (bad.length === 1 ? 'Una regla no se está usando' : bad.length + ' reglas no se están usando') + ': ' +
        bad.map(function(x) { return escapeHtml(tpRuleWho(x.rule.region, x.rule.regulation)) + (x.issue === 'repetida' ? ' (repetida)' : ' (sin unidades)'); }).join(', ') + '. Tócala abajo para corregirla.</p>';
    if (!m.pending.length) return h;
    var n = m.pending.length, max = 4, all = _rg.open.pend || n <= max + 1;
    var row = function(g) {
        return '<li><span class="rg-t"><b>' + escapeHtml(tpRuleWho(g.rgn, g.reg)) + '</b><small>' + _rgCfg(g.n) + ' · ' + _rgN(g.vol) + ' unidades</small></span>' +
            '<button type="button" class="tp-btn tp-btn-ghost" data-rgn="' + escapeHtml(g.rgn) + '" data-reg="' + escapeHtml(g.reg) + '" onclick="tpRuleEdit(null,{region:this.dataset.rgn,regulation:this.dataset.reg})">Pedir pruebas</button></li>';
    };
    return h + '<section class="rg-pend"><h3>Por decidir</h3><p>' + (n === 1 ? 'Una norma con producción no tiene regla: no se le piden pruebas.' : n + ' normas con producción no tienen regla: no se les piden pruebas.') + '</p><ul>' +
        m.pending.slice(0, all ? n : max).map(row).join('') + '</ul><div class="rg-acts">' +
        '<button type="button" class="tp-btn tp-btn-primary" onclick="tpRulesSettle()">✔ Así está bien</button>' +
        (all ? '' : '<button type="button" class="eq-link" onclick="_rg.open.pend=true;tpRender()">Ver las otras ' + (n - max) + '</button>') + '</div></section>';
}

function tpRenderRules(el) {
    var m = _tpRulesModelNow();
    var h = _rgPendingHTML(m);

    h += '<div class="rg-head"><h3 data-help="tp-ratio-help">Cuántas pruebas se piden</h3><button type="button" class="tp-btn tp-btn-ghost" onclick="tpRuleEdit(null)">+ Agregar</button></div>' +
         '<div class="rg-list">' + m.rows.map(_rgRuleHTML).join('');
    if (m.none.length) h += _rgDetails('none', 'rg-in', 'No se les piden pruebas', m.none.length === 1 ? '1 regla' : m.none.length + ' reglas', m.none.map(_rgRuleHTML).join(''));
    h += _tpExcludedFamiliesHTML() + '</div>';

    h += tpScoreSectionHTML();

    h += '<div class="rg-head"><h3>Otros ajustes</h3></div><div class="rg-list">' + _rgCorporateHTML() + _rgPurposesHTML() + _rgStartHTML() + _rgPresetsHTML() + '</div>';
    el.innerHTML = '<div class="rg">' + h + '</div>';
    // [3.26.0] La tabla de prioridad se arrastra: conectar sus tableros.
    tpScoreUiWire();
}

/** [2.36.0] Las familias fuera del conteo, con su motivo y el botón para regresarlas. */
function _tpExcludedFamiliesHTML() {
    var ex = tpState.reqFamilies || {};
    var keys = Object.keys(ex).filter(function(k) { return ex[k] && ex[k].excluded; });
    if (!keys.length) return '';
    return _rgDetails('fams', 'rg-in', 'Familias fuera del conteo', keys.length === 1 ? '1 familia' : keys.length + ' familias', keys.map(function(k) {
        var e = ex[k], cfg = (tpState.planData || []).find(function(c) { return tpFamilyKeyForCfg(c) === k; });
        var name = cfg ? tpFamilyShortLabel(cfg) : k.split('|').filter(function(x) { return x && x !== '0'; }).join(' ');
        return '<div class="rg-line"><span class="rg-t"><b>' + escapeHtml(name) + '</b><small>' + escapeHtml(e.reason || '') + (e.by ? ' · ' + escapeHtml(e.by) : '') +
            (e.at ? ' · ' + escapeHtml(String(e.at).slice(0, 10)) : '') + '</small></span>' +
            '<button type="button" class="tp-btn tp-btn-ghost" onclick="tpSetFamilyReqCount(\'' + escapeHtml(k).replace(/'/g, "\\'") + '\', true)">↩ Que cuente</button></div>';
    }).join(''));
}

/** [3.13.0] De dónde sale lo que se pide a las familias de CoP de corporativo. */
function _rgCorporateHTML() {
    var on = tpCopReqModeOn(), s = on ? tpCopReqSummary() : null;
    var body = '<p>A estas familias el armador les pide lo que les falta en el <b>año calendario</b>, con todos los años modelo juntos: el mismo número del estatus CoP. Las demás siguen con las reglas de arriba.</p>' +
        '<label class="rg-check"><input type="checkbox" id="tp-copreq-mode"' + (on ? ' checked' : '') + ' onchange="tpSetCopReqMode(this.checked)"><span>Usar lo que pide corporativo</span></label><ul class="rg-ul">' +
        (typeof COP_HQ_RULES !== 'undefined' ? COP_HQ_RULES : []).map(function(r) {
            return '<li><b>' + escapeHtml(r.label) + ':</b> ' + escapeHtml(typeof copYearRuleText === 'function' ? copYearRuleText(r.rule) : r.rule) + '</li>';
        }).join('') + '</ul>' +
        (s ? '<p>' + s.year + ': ' + (s.families === 1 ? '1 familia' : s.families + ' familias') + ', se piden ' + _rgTests(s.req) + ' y ' + (s.pending === 1 ? 'falta 1' : 'faltan ' + s.pending) + '.</p>'
           : on ? '' : '<p class="rg-warn">Apagado: estas familias usan las reglas de arriba, por configuración.</p>');
    return _rgDetails('copreq', '', 'CoP de corporativo', !on ? 'Apagado' : s && s.pending ? (s.pending === 1 ? 'Falta 1 prueba' : 'Faltan ' + s.pending + ' pruebas') : 'Encendido', body, on ? '' : 'warn');
}

/** [v23.1] Qué propósitos acreditan el REQ. Ver tpTestedCountsForReq, LA definición. */
function _rgPurposesHTML() {
    var rq = tpReqPurposes(), no = tpNoReqBreakdown();
    var on = TP_PURPOSES_VALID.filter(function(p) { return rq[p] !== false; }).length;
    var body = '<p>Una prueba de OBD II se registra, pero no es de emisiones y no cuenta. Quitar un propósito no borra nada: al volver a marcarlo regresan los mismos números.</p><div class="rg-grid">' +
        TP_PURPOSES_VALID.map(function(p) {
            var n = no.byPurpose[p] || 0;
            return '<label class="rg-check"><input type="checkbox"' + (rq[p] !== false ? ' checked' : '') + ' onchange="tpSetReqPurpose(\'' + p + '\', this.checked)"><span>' +
                   escapeHtml(uiLabel('purpose', p)) + (n ? ' <small>' + n + ' fuera</small>' : '') + '</span></label>';
        }).join('') + '</div>' + (no.total ? '<p>Hoy quedan fuera ' + _rgTests(no.total) + '.</p>' : '');
    return _rgDetails('req', '', 'Qué acredita el REQ de emisiones', on + ' de ' + TP_PURPOSES_VALID.length + ' propósitos', body);
}

/** [v15.8] Con qué propósito nace una prueba que se inicia desde el plan. */
function _rgStartHTML() {
    var sp = tpState.startPurposeByRegion || {};
    var body = '<p>Se pone solo en el Alta y siempre se puede cambiar ahí.</p>' + [['EUROPE', 'Europa'], ['*', 'Las demás regiones']].map(function(z) {
        return '<div class="rg-f"><span>' + z[1] + '</span><select class="tp-select" data-chips aria-label="Propósito para ' + z[1] + '" onchange="tpSetStartPurpose(\'' + z[0] + '\', this.value)">' +
            TP_PURPOSES_VALID.map(function(p) { return '<option value="' + p + '"' + (sp[z[0]] === p ? ' selected' : '') + '>' + escapeHtml(uiLabel('purpose', p)) + '</option>'; }).join('') + '</select></div>';
    }).join('');
    return _rgDetails('start', '', 'Propósito al iniciar una prueba', 'Europa: ' + escapeHtml(uiLabel('purpose', sp.EUROPE || 'COP-Emisiones')), body);
}

// ── 4. Plantillas ────────────────────────────────────────────────────────────

function _rgPresetsHTML() {
    var L = tpState.rulePresets || [];
    var body = '<p>Guardan las reglas y la tabla de prioridad, para volver a ellas.</p>' + L.map(function(p) {
        return '<div class="rg-line"><span class="rg-t"><b>' + escapeHtml(p.name) + '</b><small>' + (p.rules || []).length + ' reglas · ' + new Date(p.created).toLocaleDateString('es-MX') + '</small></span>' +
            '<button type="button" class="tp-btn tp-btn-ghost" onclick="tpLoadRulePreset(' + Number(p.id) + ')">Usar</button>' +
            '<button type="button" class="tp-btn tp-btn-ghost" aria-label="Borrar la plantilla ' + escapeHtml(p.name) + '" onclick="tpDeleteRulePreset(' + Number(p.id) + ')">🗑</button></div>';
    }).join('') + '<div class="rg-acts"><button type="button" class="tp-btn tp-btn-ghost" onclick="tpSaveRulePreset()">💾 Guardar las de hoy</button>' +
        '<button type="button" class="tp-btn tp-btn-ghost" onclick="tpRulesFactory()">↺ Volver a las de fábrica</button></div>';
    return _rgDetails('presets', '', 'Plantillas de reglas', L.length ? L.length + ' de 5' : 'Ninguna', body);
}

/** Reemplaza todas las reglas: las que ya existían conservan su identidad y se sellan ahora. */
function _tpRulesReplace(list, action, detail) {
    var at = new Date().toISOString(), map = function(a) { return a.map(function(r) { return tpRuleWho(r.region, r.regulation) + ': ' + tpRuleAsk(r); }); };
    var before = map(tpState.rules);
    tpState.rules = JSON.parse(JSON.stringify(list)).map(function(r) { r.updatedAt = at; return r; });
    if (typeof auditLog === 'function') auditLog('testplan', action, { type: 'config', label: 'Reglas del plan' }, detail, { before: { reglas: before }, after: { reglas: map(tpState.rules) } });
}

function tpRulesFactory() {
    if (typeof authRequire === 'function' && !authRequire('plan.manage', 'cambiar las reglas del plan')) return;
    showConfirmDialog({ title: '¿Volver a las reglas de fábrica?', message: 'Se reemplazan todas las de esta pantalla. La tabla de prioridad no cambia. Podrás deshacerlo unos segundos.', type: 'warning', confirmText: 'Reemplazar', cancelText: 'Cancelar' }).then(function(ok) {
        if (ok) undoableAction('testplan', 'Reglas de fábrica puestas', function() { _tpRulesReplace(tpDefaultRules(), 'reglas_restauradas', 'Reglas de fábrica'); tpSave(); tpRender(); });
    });
}

function tpSaveRulePreset() {
    if (typeof authRequire === 'function' && !authRequire('plan.manage', 'guardar una plantilla de reglas')) return;
    if (!tpState.rulePresets) tpState.rulePresets = [];
    if (tpState.rulePresets.length >= 5) { showToast('Ya hay 5 plantillas. Borra una para guardar otra.', 'warning'); return; }
    var sug = 'Reglas ' + new Date().toLocaleDateString('es-MX', { day: 'numeric', month: 'short' });
    uiPrompt({ title: '💾 Guardar plantilla', label: 'Nombre de la plantilla', value: sug, required: true, confirmText: 'Guardar' })
    .then(function(name) { if (name) _tpSaveRulePresetNamed(name); });
}

function _tpSaveRulePresetNamed(name) {
    var copy = function(x) { return JSON.parse(JSON.stringify(x)); };
    tpState.rulePresets.push({ id: Date.now(), name: name, rules: copy(tpState.rules), weights: copy(tpState.weights),
        regionPriority: copy(tpState.regionPriority || {}), scoreTable: copy(tpScoreTable()), created: new Date().toISOString() });
    tpSave(); tpRender();
    auditLog('tp', 'rule_saved', { type: 'rule', label: name }, 'Plantilla de reglas guardada');
    showToast('Plantilla "' + name + '" guardada', 'success');
}

function _tpPreset(id) { return (tpState.rulePresets || []).find(function(p) { return String(p.id) === String(id); }) || null; }

function tpLoadRulePreset(id) {
    if (typeof authRequire === 'function' && !authRequire('plan.manage', 'cambiar las reglas del plan')) return;
    var p = _tpPreset(id); if (!p) return;
    showConfirmDialog({ title: '¿Usar la plantilla «' + escapeHtml(p.name) + '»?', message: 'Reemplaza las reglas y la tabla de prioridad de todo el laboratorio. Podrás deshacerlo unos segundos.', type: 'warning', confirmText: 'Usar', cancelText: 'Cancelar' }).then(function(ok) {
        if (!ok) return;
        undoableAction('testplan', 'Plantilla «' + p.name + '» puesta', function() {
            var copy = function(x) { return JSON.parse(JSON.stringify(x)); };
            _tpRulesReplace(p.rules || [], 'plantilla_reglas', 'Plantilla «' + p.name + '»');
            if (p.weights) tpState.weights = copy(p.weights);
            if (p.regionPriority) tpState.regionPriority = copy(p.regionPriority);
            // [3.26.0] La tabla de prioridad viaja con la plantilla (sellada ahora, para que gane en el sync).
            if (p.scoreTable) {
                tpState.scoreTable = Object.assign(copy(p.scoreTable), { updatedAt: new Date().toISOString(), by: (typeof authGetCurrentUserName === 'function' && authGetCurrentUserName('')) || '' });
                _tpScoreDraft = null;
            }
            tpSave(); tpRender();
        });
    });
}

function tpDeleteRulePreset(id) {
    if (typeof authRequire === 'function' && !authRequire('plan.manage', 'borrar una plantilla de reglas')) return;
    var p = _tpPreset(id); if (!p) return;
    showConfirmDialog({ title: '¿Borrar la plantilla «' + escapeHtml(p.name) + '»?', message: 'Las reglas de hoy no cambian. Podrás deshacerlo unos segundos.', type: 'danger', confirmText: 'Borrar', cancelText: 'Cancelar' }).then(function(ok) {
        if (!ok) return;
        undoableAction('testplan', 'Plantilla borrada', function() {
            tpState.rulePresets = tpState.rulePresets.filter(function(x) { return String(x.id) !== String(id); });
            tpSave(); tpRender();
        });
    });
}
