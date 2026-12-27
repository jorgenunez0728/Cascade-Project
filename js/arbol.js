// ╔══════════════════════════════════════════════════════════════════════╗
// ║  🌳 EL ÁRBOL DE CONFIGURACIONES (Pruebas → Alta)             [3.50.0] ║
// ║  Una decisión a la vez, al frente. Cada punto es una configuración:   ║
// ║  al elegir, las que no aplican caen y las demás pasan a la siguiente. ║
// ║  Aquí solo se DIBUJA: arbolTree(o) recibe de quien lo usa qué hay,    ║
// ║  qué está elegido y a quién avisar (Alta: cop15.js · Plan: testplan). ║
// ╚══════════════════════════════════════════════════════════════════════╝

var ARBOL_FIELDS = {
    'Modelo':              { n: 'Modelo',            q: '¿Qué modelo es?' },
    'MODEL YEAR (VIN)':    { n: 'Año modelo',        q: '¿De qué año modelo?' },
    'ENGINE CAPACITY':     { n: 'Motor',             q: '¿Qué motor trae?' },
    'TRANSMISSION':        { n: 'Transmisión',       q: '¿Qué transmisión?' },
    'ENVIRONMENT PACKAGE': { n: 'Paquete ambiental', q: '¿Es híbrido ligero?' },
    'EMISSION REGULATION': { n: 'Regulación',        q: '¿Con qué norma?' },
    'REGION':              { n: 'Región',            q: '¿Para qué región?' },
    'TIRE ASSY':           { n: 'Llanta',            q: '¿Qué llanta trae?' },
    'BODY TYPE':           { n: 'Carrocería',        q: '¿Qué carrocería?' },
    'DRIVE TYPE':          { n: 'Volante',           q: '¿De qué lado va el volante?' },
    'ENGINE PACKAGE':      { n: 'Paquete de motor',  q: '¿Qué paquete de motor?' }
};

/** Cómo se lee un valor del catálogo. El valor guardado no cambia. PURA. */
function arbolValue(field, v) {
    v = String(v == null ? '' : v);
    if (field === 'MODEL YEAR (VIN)') return v.replace(/^(\d\d) MODEL$/, 'MY$1');
    if (field === 'ENVIRONMENT PACKAGE') return v === '0' ? 'No' : v === 'MILD HEV' ? 'Sí, MILD HEV' : v;
    if (field === 'ENGINE PACKAGE') return v === '0' ? 'Ninguno' : v;
    if (field === 'DRIVE TYPE') return v === 'LHD' ? 'Izquierdo (LHD)' : v === 'RHD' ? 'Derecho (RHD)' : v;
    if (field === 'REGION' && typeof uiLabel === 'function') return uiLabel('region', v);
    return v === '0' ? '—' : v;
}

function _arCounts(set, field) {
    var n = {};
    set.forEach(function(c) { if (c[field]) n[c[field]] = (n[c[field]] || 0) + 1; });
    return Object.keys(n).sort().map(function(v) { return { value: v, count: n[v] }; });
}

/**
 * Lo que se ve del árbol. PURA.
 * `steps`: lo ya resuelto, en orden; `auto` = solo había una opción, así que no fue una decisión.
 * `current`: la siguiente decisión de verdad (dos opciones o más), o null si ya no hay nada que decidir.
 */
function arbolModel(configs, sel, fields) {
    var set = configs, steps = [], current = null;
    fields.forEach(function(f) {
        var opts = _arCounts(set, f);
        if (sel[f]) {
            set = set.filter(function(c) { return c[f] === sel[f]; });
            steps.push({ field: f, value: sel[f], auto: opts.length < 2, left: set.length, options: opts });
        } else if (!current && opts.length > 1) current = { field: f, options: opts };
    });
    if (set.length < 2) current = null;
    return { total: configs.length, left: set.length, set: set, steps: steps, current: current, config: set.length === 1 ? set[0] : null };
}

/** Lo elegido más lo que se contesta solo: un campo con una sola opción, hasta la siguiente decisión. PURA. */
function arbolFill(rows, picks, fields) {
    var sel = Object.assign({}, picks), set = rows;
    for (var i = 0; i < fields.length; i++) {
        var f = fields[i], o = _arCounts(set, f);
        if (!sel[f] && o.length > 1) break;
        if (!sel[f] && o.length) sel[f] = o[0].value;
        if (sel[f]) set = set.filter(function(c) { return c[f] === sel[f]; });
    }
    // Lo que ya no se alcanza a decidir no puede quedar elegido por detrás.
    fields.slice(i).forEach(function(f) { delete sel[f]; });
    return sel;
}

/** La decisión que se abriría al elegir `value` (null = sin elegir todavía). PURA. */
function arbolNext(set, fields, field, value) {
    var s = value == null ? set : set.filter(function(c) { return c[field] === value; });
    for (var i = fields.indexOf(field) + 1; i < fields.length && s.length > 1; i++) {
        var o = _arCounts(s, fields[i]);
        if (o.length > 1) return { field: fields[i], options: o, left: s.length };
    }
    return { field: null, options: [], left: s.length };
}

/** El mayor número de opciones que se puede llegar a ver junto: con eso se fija el alto. PURA. */
function arbolMaxOptions(set, fields, from) {
    for (var i = from || 0; i < fields.length && set.length > 1; i++) {
        var o = _arCounts(set, fields[i]);
        if (o.length < 2) continue;
        return o.reduce(function(m, x) {
            return Math.max(m, arbolMaxOptions(set.filter(function(c) { return c[fields[i]] === x.value; }), fields, i + 1));
        }, o.length);
    }
    return 0;
}

// ── Movimiento: las cuentas ─────────────────────────────────────────────

var AR_PERSP = 1100, AR_CARD_GAP = 8;

/** Resorte críticamente amortiguado, un paso exacto (no se inestabiliza con cuadros lentos). PURA. */
function arbolSpring(x, v, target, response, dt) {
    var w = 2 * Math.PI / response, e = Math.exp(-w * dt), d = x - target, b = v + w * d;
    return [target + (d + b * dt) * e, (v - w * b * dt) * e];
}

/** Dónde queda una columna según a cuántas decisiones está del frente (d). PURA. */
function arbolPlace(d, W, cw, narrow) {
    var side = narrow ? W / 2 + cw / 2 - 18 : W / 2 - cw * 0.36, a = Math.abs(d), k = Math.min(1, a);
    var x = (d < 0 ? -1 : 1) * (k * side + Math.max(0, a - 1) * 90);
    return { x: x, z: -k * 170 - Math.max(0, a - 1) * 120, r: (d < 0 ? 1 : -1) * k * 34,
             op: d < 0 ? Math.max(0, 1 - 0.12 * k - Math.max(0, a - 1) * 0.75) : Math.max(0, 1 - 0.55 * k - Math.max(0, a - 1) * 2) };
}

/** Un punto del plano de una columna, en la pantalla (la misma perspectiva que usa el CSS). PURA. */
function arbolProject(p, lx, ly, W, H) {
    var r = p.r * Math.PI / 180, z = p.z - lx * Math.sin(r), s = AR_PERSP / (AR_PERSP - z);
    return [W / 2 + (p.x + lx * Math.cos(r)) * s, H / 2 + ly * s];
}

/**
 * Un árbol en pantalla. `o` = { pre, host: ids · fields: campos en orden · data(): todas las filas ·
 * rows(): las que pasan el buscador · sel(): lo elegido (con lo automático) · pick(campo, valor),
 * undo(campo), home() (quita lo elegido), reset() (y el buscador) · end(fila): los botones de la
 * tarjeta final · extra(fila), note(), root(), none(): textos · tone(fila): punto fuerte o tenue ·
 * brief: la tarjeta final calla lo que no lleva · limits: avisa de las normas sin límites }. Las filas usan los nombres de campo del catálogo.
 */
function arbolTree(o) {
    // ── Movimiento ──────────────────────────────────────────────────────────
    // Todo sale de UNA cámara (`cam.x`, en decisiones) movida por un resorte: elegir, regresar o
    // arrastrar solo le cambian el destino, así que se puede interrumpir a medio camino.

    var _ar = { cols: [], cam: { x: 0, v: 0 }, D: 0, dots: null, num: 0, raf: 0, last: 0, W: 0, H: 0, hover: null, drag: null };

    function _arReduce() { return typeof _invRoomReduceMotion === 'function' && _invRoomReduceMotion(); }
    function _arNarrow() { return _ar.W < 700; }
    function _arEl(id) { return document.getElementById(o.pre + id); }

    function _arMeasure() {
        var st = _arEl('stage'), sec = st && st.closest('.platform-section');
        if (!st || sec && !sec.classList.contains('active') || st.closest('details:not([open])')) return false;   // oculta: no se obliga al navegador a medir
        var W = st.clientWidth;
        if (!W) return false;
        var all = o.data();
        if (!_ar.maxOpt || _ar.maxFor !== all.length) { _ar.maxOpt = arbolMaxOptions(all, o.fields); _ar.maxFor = all.length; }
        _ar.W = W;
        _ar.cw = _arNarrow() ? Math.min(330, W - 44) : Math.min(340, Math.max(280, W * 0.3));
        _ar.ch = 52;
        _ar.H = Math.max(_arNarrow() ? 376 : 400, _ar.maxOpt * (_ar.ch + AR_CARD_GAP) + 32);
        st.style.height = _ar.H + 'px';
        st.style.setProperty('--ar-cw', _ar.cw + 'px');
        st.style.setProperty('--ar-ch', _ar.ch + 'px');
        var cv = _arEl('dots'), dpr = Math.min(2, window.devicePixelRatio || 1);
        cv.width = Math.round(W * dpr); cv.height = Math.round(_ar.H * dpr);
        _ar.dpr = dpr;
        var cs = getComputedStyle(document.documentElement);
        _ar.color = { on: cs.getPropertyValue('--link').trim() || '#0b5cad', off: '#94a3b8', line: '#94a3b8' };
        return true;
    }

    /** El armazón. Si la pantalla que lo contiene se volvió a pintar, se arma otra vez donde iba, sin animar. */
    function _arMount() {
        var host = document.getElementById(o.host);
        if (!host) return false;
        if (_arEl('stage')) return true;
        _ar.snap = !!_ar.dots; _ar.cols = []; _ar.W = 0; _ar.drag = null;
        host.innerHTML =
            '<div class="ar-head"><div class="ar-left"><b id="' + o.pre + 'num" class="ar-num" aria-hidden="true"></b><span id="' + o.pre + 'of" class="ar-of"></span></div>' +
                '<div class="ar-ask"><span id="' + o.pre + 'q" class="ar-q"></span><small id="' + o.pre + 'skip" class="ar-skip"></small></div>' +
                '<div class="ar-btns"><button type="button" class="tp-btn tp-btn-ghost" id="' + o.pre + 'back" data-ar="back">‹ Atrás</button>' +
                '<button type="button" class="tp-btn tp-btn-ghost" id="' + o.pre + 'reset" data-ar="reset" aria-label="Empezar de nuevo" title="Empezar de nuevo">↺</button></div></div>' +
            '<div class="ar-rail" id="' + o.pre + 'rail"></div>' +
            '<div class="ar-stage" id="' + o.pre + 'stage"><div class="ar-world" id="' + o.pre + 'world"></div><canvas id="' + o.pre + 'dots" aria-hidden="true"></canvas></div>' +
            '<div id="' + o.pre + 'note"></div><div class="sr-only" id="' + o.pre + 'live" aria-live="polite"></div>';
        var st = _arEl('stage');
        _arGestures(st);
        if (!host._ar) host._ar = host.addEventListener('click', function(e) {
            var b = e.target.closest('[data-ar],[data-ar-undo]');
            if (!b) return;
            if (b.dataset.arUndo) o.undo(b.dataset.arUndo); else if (b.dataset.ar === 'back') back(); else o[b.dataset.ar]();
        }) || true;
        if (typeof ResizeObserver !== 'undefined') new ResizeObserver(function() {
            // Cuando la pestaña estaba oculta no había ancho: aquí es donde por fin se puede pintar.
            if (st.clientWidth && st.clientWidth !== _ar.W) { _ar.W = 0; render(); }
        }).observe(st);
        return true;
    }

    function _arCardHTML(op, field, ghost) {
        var ev = field === 'EMISSION REGULATION' && _isEVRegulation(op.value);
        var np = o.limits && field === 'EMISSION REGULATION' && !ev && typeof getRegulationProfile === 'function' && !getRegulationProfile(op.value);
        var inner = '<span class="ar-lab">' + (ev ? '⚡ ' : np ? '⚠ ' : '') + escapeHtml(arbolValue(field, op.value)).replace(/-/g, '\u2011') + '</span><span class="ar-n">' + op.count + '</span>';
        return ghost ? '<div class="ar-card" aria-hidden="true">' + inner + '</div>'
            : '<button type="button" class="ar-card' + (np ? ' ar-card--np' : '') + '" data-v="' + escapeHtml(op.value) + '"' +
              (np ? ' title="Sin límites configurados: hacen falta para liberar emisiones"' : ev ? ' title="Eléctrico: no lleva límites de emisiones"' : '') + '>' + inner + '</button>';
    }

    function _arCol(key, kind, field, options) {
        var el = document.createElement('div');
        el.className = 'ar-col ar-col--' + kind;
        var c = { key: key, kind: kind, field: field, options: options, el: el, a: 0, ta: 1, cards: [] };
        if (kind === 'root') el.innerHTML = '<button type="button" class="ar-card"><span class="ar-lab">' + escapeHtml(o.root && o.root() || 'Todo el catálogo') + '</span><span class="ar-n">' + options[0].count + '</span></button>';
        else if (kind === 'final') el.innerHTML = '<div class="ar-final"></div>';
        else el.innerHTML = options.map(function(x) { return _arCardHTML(x, field, kind === 'ghost'); }).join('');
        _arEl('world').appendChild(el);
        var n = el.children.length;
        [].forEach.call(el.children, function(e, i) { c.cards.push({ el: e, y: (i - (n - 1) / 2) * (_ar.ch + AR_CARD_GAP) }); });
        return c;
    }

    /** Pone el árbol al día con lo elegido. */
    function render() {
        if (!_arMount()) return;
        var fields = o.fields, m = arbolModel(o.rows ? o.rows() : o.data(), o.sel(), fields);
        _ar.m = m; _ar.hover = null;
        var hay = _ar.W || _arMeasure();
        _arHeadPaint(m);
        if (!hay) return;

        // La clave es lo decidido hasta ahí (sin lo automático) y sus opciones: la misma decisión conserva su columna.
        var sig = function(l) { return l.map(function(x) { return x.value + x.count; }).join(); };
        var want = [{ key: 'root' + (o.root && o.root() || '') + m.total, kind: 'root', field: null, options: [{ value: null, count: m.total }], chosen: 0 }], acc = '';
        m.steps.forEach(function(s) {
            if (s.auto) return;
            want.push({ key: 'd' + acc + sig(s.options), kind: 'opts', field: s.field, options: s.options, chosen: s.options.findIndex(function(o) { return o.value === s.value; }) });
            acc += '|' + s.value;
        });
        if (m.current) want.push({ key: 'd' + acc + sig(m.current.options), kind: 'opts', field: m.current.field, options: m.current.options, chosen: -1 });
        else if (m.left) want.push({ key: 'f' + acc + '=' + m.left, kind: 'final', field: null, options: [], chosen: -1 });

        var old = _ar.cols.filter(function(c) { return !c.dying; }), used = [];
        var cols = want.map(function(w, i) {
            var c = old.find(function(x) { return x.key === w.key; });
            if (c) used.push(c); else { c = _arCol(w.key, w.kind, w.field, w.options);
                // Lo que se asomaba a la derecha ES esta columna: toma su lugar en vez de encimarse.
                var gh = _ar.cols.filter(function(g) { return g.kind === 'ghost' && g.k === i - 1; });
                gh.forEach(function(g) { g.el.remove(); });
                _ar.cols = _ar.cols.filter(function(g) { return gh.indexOf(g) < 0; });
                if (gh.length || _ar.snap || _arReduce()) c.a = 1;
            }
            c.k = i - 1; c.chosen = w.chosen; c.ta = 1;
            return c;
        });
        old.forEach(function(c) { if (used.indexOf(c) < 0) { c.dying = true; c.ta = 0; c.el.setAttribute('aria-hidden', 'true'); c.el.style.pointerEvents = 'none'; } });
        _ar.cols = cols.concat(_ar.cols.filter(function(c) { return c.dying; }));
        _ar.D = cols[cols.length - 1].k;
        cols.forEach(_arColState);
        if (!m.current && m.left) _arFinalPaint(cols[cols.length - 1], m);
        _arGhost();
        _arDotsAssign(m);
        if (_ar.snap) { _ar.cam.x = _ar.D; _ar.cam.v = 0; _ar.num = m.left; }
        kick();
    }

    /** Qué se puede tocar de cada columna y cómo se lee. */
    function _arColState(c) {
        c.cards.forEach(function(k, i) {
            var past = c.k < _ar.D, on = past && i === c.chosen;
            k.el.classList.toggle('is-on', on);
            if (k.el.tagName !== 'BUTTON') return;
            k.el.tabIndex = past ? (on && (c.kind !== 'root' || _ar.D > 0) ? 0 : -1) : 0;
            if (on) k.el.setAttribute('aria-label', c.kind === 'root' ? 'Empezar de nuevo' : 'Cambiar ' + ARBOL_FIELDS[c.field].n + ': ' + arbolValue(c.field, c.options[i].value));
            else k.el.removeAttribute('aria-label');
        });
    }

    function _arHeadPaint(m) {
        var F = m.current ? ARBOL_FIELDS[m.current.field] : null, dec = m.steps.filter(function(s) { return !s.auto; });
        var last = m.steps.map(function(s) { return s.auto; }).lastIndexOf(false), autos = m.steps.slice(last + 1);
        _arEl('of').textContent = m.left === 1 ? 'Es ésta' : m.left ? (m.left === o.data().length ? (_arNarrow() ? '' : 'configuraciones') : (_arNarrow() ? 'de ' : 'configuraciones, de ') + o.data().length) : 'Ninguna';
        _arEl('q').textContent = F ? F.q : m.left === 1 ? 'Configuración completa' : m.left ? 'Quedan ' + m.left + ' iguales en el catálogo' : (o.none && o.none() || 'No hay ninguna así en el catálogo');
        _arEl('skip').textContent = F && autos.length ? 'Ya quedó: ' + autos.map(function(s) { return ARBOL_FIELDS[s.field].n.toLowerCase() + ' ' + arbolValue(s.field, s.value); }).join(' · ') + ' (solo había una)' : '';
        _arEl('back').disabled = !dec.length;
        _arEl('reset').disabled = !dec.length && !(o.root && o.root());
        var rail = _arEl('rail');
        rail.innerHTML = '<button type="button" class="ar-step"' + (dec.length ? ' data-ar="home"' : ' disabled') + '><span>Todas</span><b>' + m.total + '</b></button>' +
            m.steps.map(function(s) {
                var n = ARBOL_FIELDS[s.field].n, t = (s.field === 'ENVIRONMENT PACKAGE' || s.field === 'ENGINE PACKAGE' ? n + ': ' : '') + escapeHtml(arbolValue(s.field, s.value));
                return s.auto ? '<span class="ar-auto" title="' + n + ': solo había una opción">' + t + '</span>'
                    : '<button type="button" class="ar-step" data-ar-undo="' + s.field + '" aria-label="Cambiar ' + n + ', ' + t + '. Quedaron ' + s.left + '"><span>' + t + '</span><b>' + s.left + '</b></button>';
            }).join('');
        if (_ar.W) rail.scrollLeft = rail.scrollWidth;
        var np = o.limits && F && m.current.field === 'EMISSION REGULATION' && m.current.options.some(function(o) { return !_isEVRegulation(o.value) && !getRegulationProfile(o.value); });
        _arEl('note').innerHTML = np ? '<p class="ar-np">⚠ Sin límites configurados: se puede elegir, pero harán falta para liberar emisiones. <button type="button" class="eq-link" onclick="dashGo(\'panel\',\'pn-regulations\')">Configurar</button></p>' : o.note ? o.note() : '';
        var say = (m.left === 1 ? '' : 'Quedan ' + m.left + '. ') + _arEl('q').textContent;
        if (_arEl('live').textContent !== say) _arEl('live').textContent = say;
        if (!_ar.W || _arReduce()) { _ar.num = m.left; _arEl('num').textContent = m.left; }
    }

    function _arFinalPaint(c, m) {
        var g = m.set[0], main = ['Modelo', 'MODEL YEAR (VIN)', 'ENGINE CAPACITY'];
        c.h = 0;
        c.cards[0].el.innerHTML = '<h3><span class="ar-ok" aria-hidden="true">✓</span>' + main.map(function(f) { return escapeHtml(arbolValue(f, g[f])); }).join(' · ') + '</h3><dl>' +
            o.fields.filter(function(f) { return main.indexOf(f) < 0 && !(o.brief && g[f] === '0'); }).map(function(f) {
                return '<div><dt>' + ARBOL_FIELDS[f].n + '</dt><dd>' + escapeHtml(arbolValue(f, g[f]) || '—') + '</dd></div>'; }).join('') +
            (o.extra ? o.extra(g) : '') + '</dl>' + o.end(g);
    }

    /** En pantalla ancha se asoma lo que sigue; al pasar por una opción, lo que ESA opción abre. */
    function _arGhost() {
        if (_arNarrow() || !_ar.m || !_ar.m.current) return;
        var cur = _ar.m.current, v = _ar.hover, nx = arbolNext(_ar.m.set, o.fields, cur.field, v);
        var key = 'g' + nx.field + nx.options.map(function(o) { return o.value + o.count; }).join('|');
        var g = _ar.cols.find(function(c) { return c.kind === 'ghost' && !c.dying; });
        if (g && g.key === key && g.k === _ar.D + 1) return;
        if (g) { g.dying = true; g.ta = 0; }
        if (!nx.field) return;
        g = _arCol(key, 'ghost', nx.field, nx.options);
        g.k = _ar.D + 1; g.chosen = -1;
        var t = document.createElement('div');
        t.className = 'ar-ghost-t'; t.textContent = 'Después: ' + ARBOL_FIELDS[nx.field].n.toLowerCase();
        t.style.top = (g.cards[0].y - _ar.ch / 2 - 30) + 'px';
        g.el.appendChild(t);
        _ar.cols.push(g);
    }

    // ── Los puntos ──────────────────────────────────────────────────────────

    function _arDotsAssign(m) {
        var all = o.data(), first = !_ar.dots || _ar.dots.length !== all.length;
        if (!first && _ar.dots[0] && _ar.dots[0].c !== all[0]) _ar.dots.forEach(function(d, i) { d.c = all[i]; });   // misma lista, recalculada
        if (first) _ar.dots = all.map(function(c, i) {
            return { c: c, x: _ar.W / 2, y: _ar.H / 2, vx: 0, vy: 0, a: 0, live: false, r: 0.34 + (i * 7 % 11) / 45 };
        });
        var cur = m.current, idx = {}, n = {}, alive = new Set(m.set);
        if (cur) cur.options.forEach(function(o, i) { idx[o.value] = i; n[i] = 0; });
        _ar.dots.forEach(function(d) {
            var live = alive.has(d.c);
            if (live && !d.live && !first) { d.x = -10; d.y = _ar.H / 2; d.vx = d.vy = 0; }   // las que regresan entran por donde se fue lo elegido
            d.live = live; d.soft = !!o.tone && !o.tone(d.c);
            d.i = live && cur ? idx[d.c[cur.field]] : -1;
            if (live && cur && d.i !== undefined) d.j = n[d.i]++;
            if (!live) { d.vx *= 0.3; d.vy = 0; }
        });
        var max = cur ? Math.max.apply(null, cur.options.map(function(o) { return o.count; })) : 1;
        var dw = _ar.cw * (_arNarrow() ? 0.32 : 0.33), dh = _ar.ch - 16;
        _ar.sp = Math.min(8, Math.sqrt(dw * dh / Math.max(1, max)));
        _ar.rows = Math.max(1, Math.floor(dh / _ar.sp));
        // El texto de cada opción deja libre lo que ocupan sus puntos.
        var col = _ar.cols.find(function(c) { return c.k === _ar.D && !c.dying; });
        if (cur && col) col.cards.forEach(function(k, i) { k.el.style.setProperty('--ar-dw', Math.ceil(cur.options[i].count / _ar.rows) * _ar.sp + 8 + 'px'); });
    }

    function kick() {
        if (_ar.raf || !_ar.W) return;
        _ar.last = 0;
        _ar.raf = requestAnimationFrame(_arFrame);
    }

    function _arFrame(ts) {
        _ar.raf = 0;
        if (!_ar.W) return;
        if (!_arEl('stage')) { _ar.W = 0; return; }   // la pantalla se volvió a pintar a medio movimiento
        var dt = _ar.last ? Math.min(0.033, (ts - _ar.last) / 1000) : 0.016, still = _arReduce() || _ar.snap, busy = false;
        _ar.last = ts;
        var cam = _ar.cam;
        if (still) { cam.x = _ar.D; cam.v = 0; }
        else if (!_ar.drag) {
            var r = arbolSpring(cam.x, cam.v, _ar.D, 0.62, dt); cam.x = r[0]; cam.v = r[1];
            if (Math.abs(cam.x - _ar.D) < 0.0008 && Math.abs(cam.v) < 0.005) { cam.x = _ar.D; cam.v = 0; } else busy = true;
        }
        // Columnas
        _ar.cols = _ar.cols.filter(function(c) {
            if (c.a !== c.ta) { var st = still ? 1 : dt * (c.dying ? 6 : 5); c.a = c.a < c.ta ? Math.min(c.ta, c.a + st) : Math.max(c.ta, c.a - st); busy = true; }
            if (c.dying && c.a <= 0) { c.el.remove(); return false; }
            var d = c.k - cam.x, far = Math.abs(d) > 2.4;
            if (far !== c.far) { c.far = far; c.el.style.display = far ? 'none' : ''; }
            c.el.classList.toggle('is-front', Math.abs(d) < 0.5);
            c.p = arbolPlace(d, _ar.W, _ar.cw, _arNarrow());
            if (far) return true;
            c.el.style.transform = 'translate3d(' + c.p.x.toFixed(2) + 'px,0,' + c.p.z.toFixed(2) + 'px) rotateY(' + c.p.r.toFixed(2) + 'deg)';
            c.el.style.zIndex = String(100 - Math.round(Math.abs(d) * 10));
            var back = Math.min(1, Math.max(0, -d));
            c.cards.forEach(function(k, i) {
                var on = i === c.chosen;
                k.yy = c.kind === 'final' ? -(c.h || (c.h = k.el.offsetHeight)) / 2 : on ? k.y * (1 - back) : k.y;
                var op = c.p.op * c.a * (on || c.chosen < 0 ? 1 : Math.max(0, 1 - back * 1.8));
                k.el.style.transform = 'translateY(' + k.yy.toFixed(2) + 'px)';
                k.el.style.opacity = op.toFixed(3);
                k.el.style.pointerEvents = !c.dying && c.kind !== 'ghost' && (c.k === _ar.D || on && c.k < _ar.D) && op > 0.1 ? 'auto' : 'none';
            });
            return true;
        });
        if (_arDotsStep(dt, still)) busy = true;
        // El número cuenta hacia abajo al mismo tiempo que caen los puntos.
        var left = _ar.m.left, el = _arEl('num');
        if (_ar.num !== left) {
            _ar.num += (left - _ar.num) * (still ? 1 : 1 - Math.exp(-dt * 7));
            if (Math.abs(_ar.num - left) < 0.5) _ar.num = left; else busy = true;
        }
        var txt = String(Math.round(_ar.num)); if (el.textContent !== txt) el.textContent = txt;
        if (_ar.snap) { _ar.snap = false; busy = true; }
        if (busy) _ar.raf = requestAnimationFrame(_arFrame);
    }

    function _arDotsStep(dt, still) {
        var g = _arEl('dots').getContext('2d'), W = _ar.W, H = _ar.H, busy = false;
        g.setTransform(_ar.dpr, 0, 0, _ar.dpr, 0, 0);
        g.clearRect(0, 0, W, H);
        var live = _ar.cols.filter(function(c) { return !c.dying && !c.far; }).sort(function(a, b) { return a.k - b.k; });
        // Ramas: de lo elegido a cada opción
        var c0w = Math.min(520, _ar.cw + 160);
        g.lineWidth = 2; g.strokeStyle = _ar.color.line;
        for (var i = 1; i < live.length; i++) {
            var a = live[i - 1], b = live[i], src = a.chosen >= 0 ? a.chosen : _ar.hover != null ? a.options.findIndex(function(o) { return o.value === _ar.hover; }) : -1;
            if (src < 0 || !a.cards[src]) continue;
            var p0 = arbolProject(a.p, _ar.cw / 2, a.cards[src].yy, W, H);
            b.cards.forEach(function(k, j) {
                var back = b.chosen >= 0 && j !== b.chosen ? Math.max(0, 1 - Math.max(0, _ar.cam.x - b.k) * 1.8) : 1;
                var p1 = arbolProject(b.p, -(b.kind === 'final' ? c0w : _ar.cw) / 2, b.kind === 'final' ? 0 : k.yy, W, H), mx = (p0[0] + p1[0]) / 2;
                g.globalAlpha = 0.55 * b.p.op * b.a * back;
                if (g.globalAlpha < 0.02 || p1[0] - p0[0] < 10) return;
                if (b.k === _ar.D && _ar.hover != null && b.options[j] && b.options[j].value === _ar.hover) { g.strokeStyle = _ar.color.on; g.globalAlpha = 0.9; } else g.strokeStyle = _ar.color.line;
                g.beginPath(); g.moveTo(p0[0], p0[1]); g.bezierCurveTo(mx, p0[1], mx, p1[1], p1[0], p1[1]); g.stroke();
            });
        }
        // Puntos
        var col = live.find(function(c) { return c.k === _ar.D; }), cur = _ar.m.current, rad = Math.max(1.3, _ar.sp * 0.34);
        (_ar.dots || []).forEach(function(d) {
            if (!d.live) {
                if (d.a <= 0) return;
                d.vy += 900 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.a = still ? 0 : Math.max(0, d.a - dt * 1.9);
                busy = true; g.fillStyle = _ar.color.off;
            } else {
                if (!col || !col.p) return;
                var t, ta = 1;
                if (cur && d.i >= 0 && col.cards[d.i]) t = arbolProject(col.p, _ar.cw / 2 - 64 - (Math.floor(d.j / _ar.rows) + 0.5) * _ar.sp, col.cards[d.i].yy + (d.j % _ar.rows - (_ar.rows - 1) / 2) * _ar.sp, W, H);
                else { t = arbolProject(col.p, 0, -(col.h || 0) / 2 + 40, W, H); ta = 0; }
                if (still) { d.x = t[0]; d.y = t[1]; d.a = ta; }
                else {
                    var sx = arbolSpring(d.x, d.vx, t[0], d.r, dt), sy = arbolSpring(d.y, d.vy, t[1], d.r * 0.8, dt);
                    d.x = sx[0]; d.vx = sx[1]; d.y = sy[0]; d.vy = sy[1];
                    var near = Math.abs(d.x - t[0]) + Math.abs(d.y - t[1]);
                    if (near > 0.4) busy = true;
                    if (ta === 0 && near > 24) ta = 1;
                    if (d.a !== ta) { d.a = d.a < ta ? Math.min(ta, d.a + dt * 5) : Math.max(ta, d.a - dt * 5); busy = true; }
                }
                g.fillStyle = d.soft ? _ar.color.off : _ar.color.on;
            }
            if (d.a <= 0) return;
            g.globalAlpha = d.a * (d.live && _ar.hover != null && cur && d.c[cur.field] !== _ar.hover ? 0.25 : 1);
            g.beginPath(); g.arc(d.x, d.y, cur ? rad : 4, 0, 6.2832); g.fill();
        });
        g.globalAlpha = 1;
        return busy;
    }

    // ── Lo que se toca ──────────────────────────────────────────────────────

    function _arPick(btn, e) {
        var cEl = btn.closest('.ar-col'), c = _ar.cols.find(function(x) { return x.el === cEl; });
        if (!c || c.dying || c.kind === 'ghost') return;
        if (c.kind === 'root') { if (_ar.D > 0) o.home(); return; }
        if (c.k < _ar.D) { o.undo(c.field); return; }
        var kbd = e && e.detail === 0;
        o.pick(c.field, btn.getAttribute('data-v'));
        _arIntoView();
        if (kbd) {
            var n = _ar.cols.find(function(x) { return x.k === _ar.D && !x.dying && x.kind !== 'ghost'; }), f = n && n.el.querySelector('button');
            if (f) f.focus({ preventScroll: true });
        }
    }

    /** ‹ Atrás: regresa a la última decisión (lo que se contestó solo se vuelve a contestar solo). */
    function back() {
        var dec = _ar.m ? _ar.m.steps.filter(function(s) { return !s.auto; }) : [];
        if (dec.length) o.undo(dec[dec.length - 1].field);
    }

    /** El escenario completo a la vista, sin mover la página si ya lo está. */
    function _arIntoView() {
        var box = document.getElementById(o.host), r = box.getBoundingClientRect(), nav = document.querySelector('.bottom-nav');
        var bottom = innerHeight - (nav && nav.offsetParent !== null || nav && getComputedStyle(nav).display !== 'none' ? 70 : 0);
        if (r.top < 60 || r.bottom > bottom) box.scrollIntoView({ block: 'start', behavior: _arReduce() ? 'auto' : 'smooth' });
    }

    function _arHover(v) {
        if (_ar.hover === v || !_ar.m || !_ar.m.current) return;
        _ar.hover = v;
        clearTimeout(_ar.hoverT);
        _ar.hoverT = setTimeout(function() { _arGhost(); kick(); }, 90);
        kick();
    }

    function _arGestures(st) {
        st.addEventListener('click', function(e) {
            if (_ar.noClick) { _ar.noClick = false; return; }
            var b = e.target.closest('button.ar-card');
            if (b) _arPick(b, e);
        });
        var over = function(e) {
            if (e.pointerType === 'touch') return;
            var b = e.target.closest('button.ar-card'), c = b && _ar.cols.find(function(x) { return x.el === b.parentNode; });
            _arHover(c && c.k === _ar.D && c.kind === 'opts' ? b.getAttribute('data-v') : null);
        };
        st.addEventListener('pointerover', over);
        st.addEventListener('pointerleave', function() { _arHover(null); });
        st.addEventListener('focusin', function(e) { if (e.target.matches(':focus-visible')) over({ target: e.target }); });
        st.addEventListener('keydown', function(e) {
            if (e.key === 'ArrowLeft') { if (_ar.D > 0) { e.preventDefault(); back(); } return; }
            var step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
            if (!step) return;
            var c = _ar.cols.find(function(x) { return x.k === _ar.D && x.kind === 'opts' && !x.dying; }), l = c ? [].slice.call(c.el.children) : [];
            if (!l.length) return;
            e.preventDefault();
            var i = l.indexOf(document.activeElement);
            l[i < 0 ? 0 : (i + step + l.length) % l.length].focus({ preventScroll: true });
        });
        // Deslizar a la derecha = regresar. El escenario sigue al dedo y se puede soltar a medio camino.
        ['touchstart', 'touchmove', 'touchend'].forEach(function(ev) { st.addEventListener(ev, function(e) { e.stopPropagation(); }, { passive: true }); });
        var s = null;
        st.addEventListener('pointerdown', function(e) { _ar.noClick = false; if (e.pointerType !== 'mouse') s = { x: e.clientX, y: e.clientY, px: e.clientX, t: e.timeStamp, v: 0 }; });
        st.addEventListener('pointermove', function(e) {
            if (!s) return;
            var dx = e.clientX - s.x, unit = Math.max(200, _ar.W * 0.8);
            if (!_ar.drag) {
                if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(e.clientY - s.y)) return;
                _ar.drag = { cam: _ar.cam.x, x: e.clientX }; _ar.noClick = true;
                try { st.setPointerCapture(e.pointerId); } catch (er) {}
            }
            var dt = Math.max(1, e.timeStamp - s.t);
            s.v = 0.7 * (-(e.clientX - s.px) / unit / dt * 1000) + 0.3 * s.v; s.px = e.clientX; s.t = e.timeStamp;
            var x = _ar.drag.cam - (e.clientX - _ar.drag.x) / unit, lo = Math.max(0, _ar.D - 1);
            _ar.cam.x = x > _ar.D ? _ar.D + (x - _ar.D) * 0.25 : x < lo ? lo + (x - lo) * 0.25 : x;
            kick();
        });
        var end = function(e) {
            if (_ar.drag) {
                _ar.drag = null; _ar.cam.v = s ? s.v : 0;
                if (e.type === 'pointerup' && _ar.D > 0 && _ar.cam.x + (s ? s.v : 0) * 0.2 < _ar.D - 0.4) back(); else kick();
            }
            s = null;
        };
        st.addEventListener('pointerup', end);
        st.addEventListener('pointercancel', end);
    }

    return { render: render, state: _ar };
}

// ── El del Alta ─────────────────────────────────────────────────────────

var _arAlta = arbolTree({
    pre: 'ar-', host: 'cascade-tree-container', limits: true, fields: Object.keys(fieldMapping),
    data: function() { return allConfigurations; },
    sel: function() { return cascadeSelections; },
    pick: function(f, v) { selectCascadeChip(f, v); },
    undo: function(f) { deselectCascadeLevel(f); },
    home: function() { resetCascadeTree(); },
    reset: function() { resetCascadeTree(); },
    end: function() { return '<button type="button" class="tp-btn tp-btn-primary" onclick="arbolGoVin()">Seguir con el VIN</button>'; }
});
var _ar = _arAlta.state;

/** La llama renderCascadeTree(). */
function arbolRender() { _arAlta.render(); }

function arbolGoVin() {
    var v = document.getElementById('vin');
    if (!v) return;
    var reduce = typeof _invRoomReduceMotion === 'function' && _invRoomReduceMotion();
    v.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
    v.focus({ preventScroll: true });
}

// ── [3.51.0] El mismo árbol para elegir una configuración en cualquier pantalla ──────────

/**
 * Un selector completo: buscador + lista + árbol. LA forma de elegir una configuración fuera del Alta.
 * o = { pre: prefijo de ids · rows(): filas de tpPickTreeRows · pick(desc): qué hacer con la elegida ·
 *       label: texto del botón · tires: hay que decir qué llanta trae · quick(): renglones de
 *       tpPickerRows que se ofrecen de entrada, con quickTitle · extra(fila), foot(fila), note(),
 *       root(): textos · tone(fila) · plain: sin puntos ni pendientes }. Devuelve { mount(el) }: se puede
 *       volver a montar si su pantalla se repinta, y conserva lo elegido.
 */
function cfgPicker(o) {
    var F = Object.keys(TP_PICK_TREE), P = { picks: {}, q: '' }, el = null;
    var found = function() { return tpPickFind(o.rows(), P.q); };
    var set = function(p) { P.picks = p; paint(); };
    var btn = function(r) {
        var b = function(c, t) { return '<button type="button" class="tp-btn tp-btn-primary" data-cfg="' + escapeHtml(c.desc) + '">' + escapeHtml(t) + '</button>'; };
        var mates = o.tires ? tpPickMates(r.c) : [];
        return mates.length > 1 ? '<span class="cfg-tires"><small>¿Qué llanta trae?</small>' + mates.map(function(c) { return b(c, c.tire || 'Sin dato'); }).join('') + '</span>' : b(mates[0] || r.c, o.label || 'Elegir');
    };
    var tree = arbolTree({
        pre: o.pre, host: o.pre + 'host', brief: true, fields: F, data: o.rows, rows: found,
        sel: function() { return arbolFill(found(), P.picks, F); },
        pick: function(f, v) { var p = Object.assign({}, P.picks); p[f] = v; set(p); },
        undo: function(f) { var p = {}; F.slice(0, F.indexOf(f)).forEach(function(x) { if (P.picks[x]) p[x] = P.picks[x]; }); set(p); },
        home: function() { set({}); },
        reset: function() { P.q = ''; el.querySelector('.tp-pick-q').value = ''; set({}); },
        root: function() { return P.q.trim() ? '«' + P.q.trim() + '»' : o.root ? o.root() : ''; },
        none: function() { return 'Ninguna coincide con lo que buscas'; },
        tone: o.tone, note: o.note,
        extra: function(g) { return o.extra ? o.extra(g) : ''; },
        end: function(g) { return (o.foot ? o.foot(g) : '') + '<div class="ar-end">' + btn(g.r) + '</div>'; }
    });
    function paint() {
        if (!el || !el.isConnected) return;
        var q = P.q.trim(), quick = !q && !Object.keys(P.picks).length && o.quick ? o.quick() : [];
        var rows = q ? found().filter(function(g) { return Object.keys(P.picks).every(function(f) { return g[f] === P.picks[f]; }); }).map(function(g) { return g.r; }) : quick;
        el.querySelector('.cfg-list').innerHTML = (quick.length ? '<h4 class="cfg-h">' + o.quickTitle + '</h4>' : '') + tpPickListHTML(rows, btn, q ? 'sigue en el árbol' : '', o.plain) +
            (quick.length ? '<h4 class="cfg-h">O búscala en el árbol</h4>' : '');
        tree.render();
    }
    function mount(host) {
        el = host;
        el.classList.add('cfg-pick');
        el.innerHTML = '<input type="search" class="tp-pick-q" id="' + o.pre + 'find" placeholder="Buscar: ej.: cl4 wgn europa" aria-label="Buscar configuración por palabras, en cualquier orden">' +
            '<div class="cfg-list"></div><div id="' + o.pre + 'host" class="ar-tree"></div>';
        var inp = el.querySelector('.tp-pick-q'), t = 0;
        inp.value = P.q;
        inp.addEventListener('input', function() {
            P.q = inp.value; P.picks = {};   // buscar otra cosa es empezar de nuevo
            clearTimeout(t); t = setTimeout(paint, 120);
        });
        if (!el._cfg) el._cfg = el.addEventListener('click', function(e) {
            var b = e.target.closest('[data-cfg]');
            if (b && el.contains(b)) o.pick(b.getAttribute('data-cfg'));
        }) || true;
        paint();
    }
    return { mount: mount };
}

var _cfgSheet = null;   // la hoja abierta: { el, close }

/** El selector en una hoja. o = lo de cfgPicker + title, sub (HTML), top (HTML). Se cierra al elegir. */
function cfgPickOpen(o) {
    cfgPickClose();
    var el = document.createElement('div');
    el.id = 'cfg-sheet';
    el.className = 'ficha cfg-sheet';
    el.innerHTML = '<div class="ficha-backdrop" onclick="cfgPickClose()"></div>' +
        '<div class="ficha-sheet" role="document"><div class="dia-l-top"><h2 id="cfg-sheet-t">' + escapeHtml(o.title) + '</h2>' +
            '<button type="button" class="ficha-x" onclick="cfgPickClose()" aria-label="Cerrar">✕</button></div>' +
        '<div class="ficha-body dia-l-scroll">' + (o.sub ? '<p class="cfg-sub">' + o.sub + '</p>' : '') + (o.top || '') + '<div id="cfg-sheet-pick"></div></div></div>';
    document.body.appendChild(el);
    document.body.classList.add('ficha-open');
    ['touchstart', 'touchmove', 'touchend'].forEach(function(ev) { el.addEventListener(ev, function(e) { e.stopPropagation(); }, { passive: true }); });
    // Puede abrirse encima de un diálogo: Escape cierra solo esta hoja, no lo de abajo.
    var esc = function(e) { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); cfgPickClose(); } };
    window.addEventListener('keydown', esc, true);
    _cfgSheet = { el: el, esc: esc, close: a11yDialog(el, { labelId: 'cfg-sheet-t' }) };
    cfgPicker(Object.assign({ pre: 'cfg-' }, o, { pick: function(d) { if (o.pick(d) !== false) cfgPickClose(); } })).mount(document.getElementById('cfg-sheet-pick'));
}
function cfgPickClose() {
    var s = _cfgSheet;
    if (!s) return;
    _cfgSheet = null;
    window.removeEventListener('keydown', s.esc, true);
    s.el.remove();
    if (!document.getElementById('ficha') && !document.getElementById('dia-llegada')) document.body.classList.remove('ficha-open');
    s.close();
}
