// ╔══════════════════════════════════════════════════════════════════════╗
// ║  🌳 EL ÁRBOL DE CONFIGURACIONES (Pruebas → Alta)             [3.50.0] ║
// ║  Una decisión a la vez, al frente. Cada punto es una configuración:   ║
// ║  al elegir, las que no aplican caen y las demás pasan a la siguiente. ║
// ║  Aquí solo se DIBUJA. Lo elegido vive en cascadeSelections (cop15.js) ║
// ║  y se cambia con selectCascadeChip / deselectCascadeLevel.            ║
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
    return v;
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

// ── Movimiento ──────────────────────────────────────────────────────────
// Todo sale de UNA cámara (`cam.x`, en decisiones) movida por un resorte: elegir, regresar o
// arrastrar solo le cambian el destino, así que se puede interrumpir a medio camino.

var AR_PERSP = 1100, AR_CARD_GAP = 8;
var _ar = { cols: [], cam: { x: 0, v: 0 }, D: 0, dots: null, num: 0, raf: 0, last: 0, W: 0, H: 0, hover: null, drag: null };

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

function _arReduce() { return typeof _invRoomReduceMotion === 'function' && _invRoomReduceMotion(); }
function _arNarrow() { return _ar.W < 700; }
function _arEl(id) { return document.getElementById(id); }

function _arMeasure() {
    var st = _arEl('ar-stage'), sec = st && st.closest('.platform-section');
    if (!st || sec && !sec.classList.contains('active')) return false;   // oculta: no se obliga al navegador a medir
    var W = st.clientWidth;
    if (!W) return false;
    if (!_ar.maxOpt || _ar.maxFor !== allConfigurations.length) {
        _ar.maxOpt = arbolMaxOptions(allConfigurations, Object.keys(fieldMapping));
        _ar.maxFor = allConfigurations.length;
    }
    _ar.W = W;
    _ar.cw = _arNarrow() ? Math.min(330, W - 44) : Math.min(340, Math.max(280, W * 0.3));
    _ar.ch = 52;
    _ar.H = Math.max(_arNarrow() ? 376 : 400, _ar.maxOpt * (_ar.ch + AR_CARD_GAP) + 32);
    st.style.height = _ar.H + 'px';
    st.style.setProperty('--ar-cw', _ar.cw + 'px');
    st.style.setProperty('--ar-ch', _ar.ch + 'px');
    var cv = _arEl('ar-dots'), dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(W * dpr); cv.height = Math.round(_ar.H * dpr);
    _ar.dpr = dpr;
    var cs = getComputedStyle(document.documentElement);
    _ar.color = { on: cs.getPropertyValue('--link').trim() || '#0b5cad', off: '#94a3b8', line: '#94a3b8' };
    return true;
}

/** El armazón (una sola vez). */
function _arMount() {
    var host = _arEl('cascade-tree-container');
    if (!host) return false;
    if (_arEl('ar-stage')) return true;
    host.innerHTML =
        '<div class="ar-head"><div class="ar-left"><b id="ar-num" aria-hidden="true"></b><span id="ar-of"></span></div>' +
            '<div class="ar-ask"><span id="ar-q"></span><small id="ar-skip"></small></div>' +
            '<div class="ar-btns"><button type="button" class="tp-btn tp-btn-ghost" id="ar-back" onclick="arbolBack()">‹ Atrás</button>' +
            '<button type="button" class="tp-btn tp-btn-ghost" id="ar-reset" onclick="resetCascadeTree()" aria-label="Empezar de nuevo" title="Empezar de nuevo">↺</button></div></div>' +
        '<div class="ar-rail" id="ar-rail"></div>' +
        '<div class="ar-stage" id="ar-stage"><div class="ar-world" id="ar-world"></div><canvas id="ar-dots" aria-hidden="true"></canvas></div>' +
        '<div id="ar-note"></div><div class="sr-only" id="ar-live" aria-live="polite"></div>';
    var st = _arEl('ar-stage');
    _arGestures(st);
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(function() {
        // Cuando la pestaña estaba oculta no había ancho: aquí es donde por fin se puede pintar.
        if (st.clientWidth && st.clientWidth !== _ar.W) { _ar.W = 0; arbolRender(); }
    }).observe(st);
    return true;
}

function _arCardHTML(o, field, ghost) {
    var ev = field === 'EMISSION REGULATION' && _isEVRegulation(o.value);
    var np = field === 'EMISSION REGULATION' && !ev && typeof getRegulationProfile === 'function' && !getRegulationProfile(o.value);
    var inner = '<span class="ar-lab">' + (ev ? '⚡ ' : np ? '⚠ ' : '') + escapeHtml(arbolValue(field, o.value)).replace(/-/g, '\u2011') + '</span><span class="ar-n">' + o.count + '</span>';
    return ghost ? '<div class="ar-card" aria-hidden="true">' + inner + '</div>'
        : '<button type="button" class="ar-card' + (np ? ' ar-card--np' : '') + '" data-v="' + escapeHtml(o.value) + '"' +
          (np ? ' title="Sin límites configurados: hacen falta para liberar emisiones"' : ev ? ' title="Eléctrico: no lleva límites de emisiones"' : '') + '>' + inner + '</button>';
}

function _arCol(key, kind, field, options) {
    var el = document.createElement('div');
    el.className = 'ar-col ar-col--' + kind;
    var c = { key: key, kind: kind, field: field, options: options, el: el, a: 0, ta: 1, cards: [] };
    if (kind === 'root') el.innerHTML = '<button type="button" class="ar-card"><span class="ar-lab">Todo el catálogo</span><span class="ar-n">' + options[0].count + '</span></button>';
    else if (kind === 'final') el.innerHTML = '<div class="ar-final"></div>';
    else el.innerHTML = options.map(function(o) { return _arCardHTML(o, field, kind === 'ghost'); }).join('');
    _arEl('ar-world').appendChild(el);
    var n = el.children.length;
    [].forEach.call(el.children, function(e, i) { c.cards.push({ el: e, y: (i - (n - 1) / 2) * (_ar.ch + AR_CARD_GAP) }); });
    return c;
}

/** Pone el árbol al día con lo elegido. Lo llama renderCascadeTree(). */
function arbolRender() {
    if (!_arMount()) return;
    var fields = Object.keys(fieldMapping), m = arbolModel(allConfigurations, cascadeSelections, fields);
    _ar.m = m; _ar.hover = null;
    var hay = _ar.W || _arMeasure();
    _arHeadPaint(m);
    if (!hay) return;

    // La clave es lo decidido hasta ahí (sin lo automático): la misma decisión conserva su columna.
    var want = [{ key: 'root', kind: 'root', field: null, options: [{ value: null, count: m.total }], chosen: 0 }], acc = '';
    m.steps.forEach(function(s) {
        if (s.auto) return;
        want.push({ key: 'd' + acc, kind: 'opts', field: s.field, options: s.options, chosen: s.options.findIndex(function(o) { return o.value === s.value; }) });
        acc += '|' + s.value;
    });
    if (m.current) want.push({ key: 'd' + acc, kind: 'opts', field: m.current.field, options: m.current.options, chosen: -1 });
    else if (m.left) want.push({ key: 'f' + acc, kind: 'final', field: null, options: [], chosen: -1 });

    var old = _ar.cols.filter(function(c) { return !c.dying; }), used = [];
    var cols = want.map(function(w, i) {
        var c = old.find(function(o) { return o.key === w.key && o.kind === w.kind && o.options.length === w.options.length; });
        if (c) used.push(c); else { c = _arCol(w.key, w.kind, w.field, w.options);
            // Lo que se asomaba a la derecha ES esta columna: toma su lugar en vez de encimarse.
            var gh = _ar.cols.filter(function(g) { return g.kind === 'ghost' && g.k === i - 1; });
            gh.forEach(function(g) { g.el.remove(); });
            _ar.cols = _ar.cols.filter(function(g) { return gh.indexOf(g) < 0; });
            if (gh.length || _arReduce()) c.a = 1;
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
    arbolKick();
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
    _arEl('ar-of').textContent = m.left === 1 ? 'Es ésta' : m.left ? (_arNarrow() ? 'de ' : 'configuraciones, de ') + m.total : 'Ninguna';
    _arEl('ar-q').textContent = F ? F.q : m.left === 1 ? 'Configuración completa' : m.left ? 'Quedan ' + m.left + ' iguales en el catálogo' : 'No hay ninguna así en el catálogo';
    _arEl('ar-skip').textContent = F && autos.length ? 'Ya quedó: ' + autos.map(function(s) { return ARBOL_FIELDS[s.field].n.toLowerCase() + ' ' + arbolValue(s.field, s.value); }).join(' · ') + ' (solo había una)' : '';
    _arEl('ar-back').disabled = _arEl('ar-reset').disabled = !dec.length;
    var rail = _arEl('ar-rail');
    rail.innerHTML = '<button type="button" class="ar-step"' + (dec.length ? ' onclick="resetCascadeTree()"' : ' disabled') + ' aria-label="Todo el catálogo, ' + m.total + '"><span>Todas</span><b>' + m.total + '</b></button>' +
        m.steps.map(function(s) {
            var n = ARBOL_FIELDS[s.field].n, t = (s.field === 'ENVIRONMENT PACKAGE' || s.field === 'ENGINE PACKAGE' ? n + ': ' : '') + escapeHtml(arbolValue(s.field, s.value));
            return s.auto ? '<span class="ar-auto" title="' + n + ': solo había una opción">' + t + '</span>'
                : '<button type="button" class="ar-step" onclick="deselectCascadeLevel(\'' + s.field + '\')" aria-label="Cambiar ' + n + ', ' + t + '. Quedaron ' + s.left + '"><span>' + t + '</span><b>' + s.left + '</b></button>';
        }).join('');
    if (_ar.W) rail.scrollLeft = rail.scrollWidth;
    var np = F && m.current.field === 'EMISSION REGULATION' && m.current.options.some(function(o) { return !_isEVRegulation(o.value) && !getRegulationProfile(o.value); });
    _arEl('ar-note').innerHTML = np ? '<p class="ar-np">⚠ Sin límites configurados: se puede elegir, pero harán falta para liberar emisiones. <button type="button" class="eq-link" onclick="dashGo(\'panel\',\'pn-regulations\')">Configurar</button></p>' : '';
    var say = (m.left === 1 ? '' : 'Quedan ' + m.left + '. ') + _arEl('ar-q').textContent;
    if (_arEl('ar-live').textContent !== say) _arEl('ar-live').textContent = say;
    if (!_ar.W || _arReduce()) { _ar.num = m.left; _arEl('ar-num').textContent = m.left; }
}

function _arFinalPaint(c, m) {
    var g = m.set[0], main = ['Modelo', 'MODEL YEAR (VIN)', 'ENGINE CAPACITY'];
    c.h = 0;
    c.cards[0].el.innerHTML = '<h3><span class="ar-ok" aria-hidden="true">✓</span>' + main.map(function(f) { return escapeHtml(arbolValue(f, g[f])); }).join(' · ') + '</h3><dl>' +
        Object.keys(fieldMapping).filter(function(f) { return main.indexOf(f) < 0; }).map(function(f) {
            return '<div><dt>' + ARBOL_FIELDS[f].n + '</dt><dd>' + escapeHtml(arbolValue(f, g[f]) || '—') + '</dd></div>'; }).join('') +
        '</dl><button type="button" class="tp-btn tp-btn-primary" onclick="arbolGoVin()">Seguir con el VIN</button>';
}

/** En pantalla ancha se asoma lo que sigue; al pasar por una opción, lo que ESA opción abre. */
function _arGhost() {
    if (_arNarrow() || !_ar.m || !_ar.m.current) return;
    var cur = _ar.m.current, v = _ar.hover, nx = arbolNext(_ar.m.set, Object.keys(fieldMapping), cur.field, v);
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
    var first = !_ar.dots || _ar.dots.length !== allConfigurations.length;
    if (first) _ar.dots = allConfigurations.map(function(c, i) {
        return { c: c, x: _ar.W / 2, y: _ar.H / 2, vx: 0, vy: 0, a: 0, live: false, r: 0.34 + (i * 7 % 11) / 45 };
    });
    var cur = m.current, idx = {}, n = {}, alive = new Set(m.set);
    if (cur) cur.options.forEach(function(o, i) { idx[o.value] = i; n[i] = 0; });
    _ar.dots.forEach(function(d) {
        var live = alive.has(d.c);
        if (live && !d.live && !first) { d.x = -10; d.y = _ar.H / 2; d.vx = d.vy = 0; }   // las que regresan entran por donde se fue lo elegido
        d.live = live;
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

/** Un punto del plano de una columna, en la pantalla (la misma perspectiva que usa el CSS). PURA. */
function arbolProject(p, lx, ly, W, H) {
    var r = p.r * Math.PI / 180, z = p.z - lx * Math.sin(r), s = AR_PERSP / (AR_PERSP - z);
    return [W / 2 + (p.x + lx * Math.cos(r)) * s, H / 2 + ly * s];
}

function arbolKick() {
    if (_ar.raf || !_ar.W) return;
    _ar.last = 0;
    _ar.raf = requestAnimationFrame(_arFrame);
}

function _arFrame(ts) {
    _ar.raf = 0;
    if (!_ar.W) return;
    var dt = _ar.last ? Math.min(0.033, (ts - _ar.last) / 1000) : 0.016, still = _arReduce(), busy = false;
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
    var left = _ar.m.left, el = _arEl('ar-num');
    if (_ar.num !== left) {
        _ar.num += (left - _ar.num) * (still ? 1 : 1 - Math.exp(-dt * 7));
        if (Math.abs(_ar.num - left) < 0.5) _ar.num = left; else busy = true;
    }
    var txt = String(Math.round(_ar.num)); if (el.textContent !== txt) el.textContent = txt;
    if (busy) _ar.raf = requestAnimationFrame(_arFrame);
}

function _arDotsStep(dt, still) {
    var g = _arEl('ar-dots').getContext('2d'), W = _ar.W, H = _ar.H, busy = false;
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
            g.fillStyle = _ar.color.on;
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
    if (c.kind === 'root') { if (_ar.D > 0) resetCascadeTree(); return; }
    if (c.k < _ar.D) { deselectCascadeLevel(c.field); return; }
    var kbd = e && e.detail === 0;
    selectCascadeChip(c.field, btn.getAttribute('data-v'));
    _arIntoView();
    if (kbd) {
        var n = _ar.cols.find(function(x) { return x.k === _ar.D && !x.dying && x.kind !== 'ghost'; }), f = n && n.el.querySelector('button');
        if (f) f.focus({ preventScroll: true });
    }
}

/** ‹ Atrás: regresa a la última decisión (lo que se contestó solo se vuelve a contestar solo). */
function arbolBack() {
    var dec = _ar.m ? _ar.m.steps.filter(function(s) { return !s.auto; }) : [];
    if (dec.length) deselectCascadeLevel(dec[dec.length - 1].field);
}

/** El escenario completo a la vista, sin mover la página si ya lo está. */
function _arIntoView() {
    var box = _arEl('cascade-tree-container'), r = box.getBoundingClientRect(), nav = document.querySelector('.bottom-nav');
    var bottom = innerHeight - (nav && nav.offsetParent !== null || nav && getComputedStyle(nav).display !== 'none' ? 70 : 0);
    if (r.top < 60 || r.bottom > bottom) box.scrollIntoView({ block: 'start', behavior: _arReduce() ? 'auto' : 'smooth' });
}

function arbolGoVin() {
    var v = _arEl('vin');
    if (!v) return;
    v.scrollIntoView({ block: 'center', behavior: _arReduce() ? 'auto' : 'smooth' });
    v.focus({ preventScroll: true });
}

function _arHover(v) {
    if (_ar.hover === v || !_ar.m || !_ar.m.current) return;
    _ar.hover = v;
    clearTimeout(_ar.hoverT);
    _ar.hoverT = setTimeout(function() { _arGhost(); arbolKick(); }, 90);
    arbolKick();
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
        if (e.key === 'ArrowLeft') { if (_ar.D > 0) { e.preventDefault(); arbolBack(); } return; }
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
        arbolKick();
    });
    var end = function(e) {
        if (_ar.drag) {
            _ar.drag = null; _ar.cam.v = s ? s.v : 0;
            if (e.type === 'pointerup' && _ar.D > 0 && _ar.cam.x + (s ? s.v : 0) * 0.2 < _ar.D - 0.4) arbolBack(); else arbolKick();
        }
        s = null;
    };
    st.addEventListener('pointerup', end);
    st.addEventListener('pointercancel', end);
}
