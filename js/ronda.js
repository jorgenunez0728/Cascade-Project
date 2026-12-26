// ══════════════════════════════════════════════════════════════════════
// [3.45.0] LA RONDA EN EL MAPA — leer los cilindros más rápido que con la hoja
//
// La hoja de papel gana por tres cosas: se ve todo, se anota sin abrir nada y se sigue
// caminando. La ronda de antes pedía también lo del almacén, abría el teclado del teléfono
// en cada cilindro y no enseñaba dónde estaba uno parado. Aquí:
//   · el mapa va arriba, de frente a la pared, con el cilindro que toca marcado;
//   · el teclado es propio (grande, siempre en el mismo lugar) y no tapa nada;
//   · un toque basta cuando el manómetro marca lo de ayer o el renglón de abajo.
//
// Sigue corriendo sobre uiFlow (js/uiflow.js) y escribiendo por invAddReading /
// invAddFuelReading: este archivo solo dibuja y decide lo que se ofrece. No guarda nada propio.
// ══════════════════════════════════════════════════════════════════════

var INV_ROUND_AUTO_MS = 650;                       // pausa antes de avanzar solo
var INV_ROUND_STORAGE_DAYS = 21;                   // el almacén se pide releer a los 21 días (la Lista de consumibles lo suelta a los 30)
var INV_ROUND_STEPS_PSI = [100, 50, 25, 20, 10];   // graduaciones de manómetro que se reconocen

/** Zonas con tablero (paredes) del cuarto de gases: ahí todo cilindro está conectado. */
function invWallZoneIds() {
    var L = typeof INV_ROOM_LAYOUT !== 'undefined' ? INV_ROOM_LAYOUT : null;
    return L ? Object.keys(L.zones).filter(function(k) { return L.zones[k].kind === 'wall'; }) : [];
}

/**
 * LA definición de "este cilindro se lee a diario". PURA (las zonas llegan en `wall`).
 * Conectado = marcado En uso, o en una pared con tablero (el mismo criterio de
 * invInstalledCylinders). Uno guardado y cerrado no cambia de presión de un turno a otro.
 */
function invReadsDaily(g, wall) {
    if (!g || g.status === 'Empty') return false;
    if (!g.status || g.status === 'In use') return true;
    var m = /^([A-Za-z]+)/.exec(String(g.zone || '').trim());
    return !!m && (wall || invWallZoneIds()).indexOf(m[1].toUpperCase()) >= 0;
}

/** Un tambo se lee a diario si está abierto o ya no está lleno. Cerrado y lleno no cambia. PURA. */
function invFuelReadsDaily(t) {
    if (!t || t.fuelStatus === 'Vacío') return false;
    if (t.fuelStatus !== 'Cerrado') return true;
    var lv = invFuelTankLevel(t);
    return typeof lv.pct === 'number' && lv.pct < 95;
}

/** Los cilindros de almacén que llevan mucho sin leerse (para ofrecerlos al final). PURA. */
function invStorageToRead(gases, today, days, wall) {
    var t = Date.parse(today + 'T00:00:00Z');
    return (gases || []).filter(function(g) {
        if (!g || g.status === 'Empty' || invReadsDaily(g, wall)) return false;
        var last = '';
        (g.readings || []).forEach(function(r) { if (r && !r.auto && r.date > last) last = r.date; });
        return !last || (t - Date.parse(last + 'T00:00:00Z')) / 86400000 >= days;
    });
}

/**
 * Lo que se ofrece con un toque. PURA → [última, un escalón menos, dos escalones menos].
 * El escalón es el del manómetro, deducido de cómo se ha leído ESE cilindro (al menos 4 lecturas
 * y 8 de cada 10 múltiplos del escalón). Si se lee de uno en uno no hay escalón: solo la última,
 * porque ofrecer números que el manómetro no marca sería invitar a inventar.
 */
function invRoundQuickValues(last, readings) {
    last = Number(last);
    if (!isFinite(last) || last <= 0) return [];
    var hum = (readings || []).filter(function(r) { return r && !r.auto && r.psi > 0; }).slice(-12).map(function(r) { return Number(r.psi); });
    var step = 0;
    if (hum.length >= 4) step = INV_ROUND_STEPS_PSI.filter(function(s) {
        return hum.filter(function(v) { return Math.abs(v / s - Math.round(v / s)) < 1e-9; }).length >= hum.length * 0.8;
    })[0] || 0;
    var out = [last];
    if (step) { var a = (Math.ceil(last / step) - 1) * step; [a, a - step].forEach(function(v) { if (v > 0) out.push(v); }); }
    return out;
}

/**
 * ¿Se puede avanzar solo con lo tecleado? PURA. Solo lo que no deja duda: tantas cifras como la
 * última lectura, igual o hasta 25 % abajo, y sin aviso. Una subida, una caída grande o un cilindro
 * recién cambiado esperan el toque de Siguiente.
 */
function invRoundAutoReady(text, last, warning) {
    text = String(text || '').trim();
    last = Number(last);
    if (warning || !/^\d+$/.test(text) || !(last >= 100)) return false;
    var v = parseInt(text, 10);
    return text.length === String(Math.trunc(last)).length && v <= last && v >= last * 0.75;
}

// ── La vista del mapa ────────────────────────────────────────────────────

/**
 * Dónde se para la cámara para ver un cilindro de frente. PURA.
 * view = {w, h} en px. → {az, el, wx, wy (punto del piso), ox, oy (corrimiento en pantalla), ppu, zone}
 * Encuadra a los que SÍ hay (una pared medio vacía no se ve medio vacía) y no se sale de ellos.
 */
function invRoundView(layout, scene, id, view) {
    var slot = (scene.slots || []).find(function(s) { return s.gasId === id; });
    if (!slot || !view || !(view.w > 0) || !(view.h > 0)) return null;
    var def = layout.zones[slot.zone] || {}, C = invRoomCenter(layout);
    var cam = { az: def.face || 0, el: def.kind === 'cart' ? 20 : def.kind === 'loose' || def.kind === 'tote' ? 16 : 12 };
    var at = function(s, z) { var ex = invRoomExplodeOffset(def, s.n, 1); return invRoomProject(s.x + ex[0], s.y + ex[1], z, cam, C); };
    var mine = scene.slots.filter(function(s) { return s.zone === slot.zone && s.gasId; });
    var xs = mine.map(function(s) { return at(s, 0).x; }).sort(function(a, b) { return a - b; });
    var gap = Infinity;
    for (var i = 1; i < xs.length; i++) { var d = xs[i] - xs[i - 1]; if (d > 1 && d < gap) gap = d; }
    var b = at(slot, 0), t = at(slot, def.kind === 'wall' ? 1.22 : 1.12);
    var LBL = 58;   // px para la posición, el nombre y el nivel, debajo del cilindro
    var fit = (view.h - LBL - 10) / (b.y - t.y);
    var ppu = Math.max(0.35, Math.min(fit, isFinite(gap) ? 150 / gap : 9));
    // En una pantalla chica se acerca un poco más (se recorta el tablero de arriba, no el número).
    if (isFinite(gap)) ppu = Math.max(ppu, Math.min(46 / gap, fit * 1.4));
    var half = view.w / ppu / 2, m = Math.min(half, Math.max(52 / ppu, (def.r || (layout.item === 'drum' ? 0.27 : 0.1)) * INV_ROOM_S * 1.35));
    var lo = xs[0] - m + half, hi = xs[xs.length - 1] + m - half;
    var cx = lo > hi ? (xs[0] + xs[xs.length - 1]) / 2 : Math.max(lo, Math.min(hi, b.x));
    var cy = Math.max((t.y - 10 / ppu + b.y + LBL / ppu) / 2, b.y + (LBL - view.h / 2) / ppu);
    var ex0 = invRoomExplodeOffset(def, slot.n, 1);
    return { az: cam.az, el: cam.el, wx: slot.x + ex0[0], wy: slot.y + ex0[1], ox: cx - b.x, oy: cy - b.y, ppu: ppu, zone: slot.zone, code: slot.code };
}

/** Punto intermedio entre dos vistas (k de 0 a 1), girando por el camino corto. PURA. */
function invRoundViewLerp(a, b, k) {
    var out = {}, daz = ((b.az - a.az + 540) % 360) - 180;
    ['el', 'wx', 'wy', 'ox', 'oy', 'ppu'].forEach(function(p) { out[p] = a[p] + (b[p] - a[p]) * k; });
    out.az = a.az + daz * k; out.zone = b.zone; out.code = b.code;
    return out;
}

var _rnd = null;   // {fuel, view, tok, wake}

function invRoundStageHTML() {
    return '<div class="rnd-map" id="rnd-map"><svg class="rnd-svg" id="rnd-svg" role="img" aria-label="Dónde está el cilindro que toca leer" preserveAspectRatio="xMidYMid meet"></svg>' +
           '<p class="rnd-none" id="rnd-none" hidden></p></div>';
}

/** Teclado propio: siempre en el mismo lugar, sin abrir el del teléfono. */
function invRoundPadHTML() {
    var k = function(v, l, aria) { return '<button type="button" class="rnd-key" data-k="' + v + '" onclick="invRoundKey(\'' + v + '\')"' + (aria ? ' aria-label="' + aria + '"' : '') + '>' + (l || v) + '</button>'; };
    return '<div class="rnd-pad" id="rnd-pad" onpointerdown="invRoundPadHold(event)" onmousedown="invRoundPadHold(event)">' +
        k(1) + k(2) + k(3) + k('del', '⌫', 'Borrar') +
        k(4) + k(5) + k(6) + '<button type="button" class="uf-later rnd-key rnd-key--txt" onclick="uiFlowLater()" title="Avanzar sin registrar este punto">Después</button>' +
        k(7) + k(8) + k(9) + '<button type="button" class="uf-save rnd-next" onclick="uiFlowSave()"></button>' +
        '<button type="button" class="uf-back rnd-key" onclick="uiFlowBack()" aria-label="El anterior">‹</button>' + k(0) + k('x', '00') +
        '</div>';
}

/** Tocar el teclado no le quita el foco al campo (con teclado físico se puede seguir escribiendo). */
function invRoundPadHold(e) { if (e && e.preventDefault) e.preventDefault(); }

function invRoundKey(k) {
    var inp = document.getElementById('round-reading-input');
    if (!inp) return;
    var v = String(inp.value || '');
    // Lo que ya estaba guardado se reemplaza al teclear, no se le pegan cifras.
    if (inp.dataset.fresh === '1') { v = ''; inp.dataset.fresh = ''; }
    if (k === 'del') v = v.slice(0, -1);
    else if (k === 'x') v += _rnd && _rnd.fuel ? (v.indexOf('.') >= 0 ? '' : v ? '.' : '0.') : (v ? '00' : '');
    else v += k;
    if (v.length > 7) return;
    // Un <input type="number"> borra un "12." a medio escribir: por eso el de la ronda es de texto.
    inp.value = v;
    inp.dispatchEvent(new Event('input', { bubbles: true }));
}

function invRoundAutoOn() { return typeof uiPref === 'function' ? uiPref('roundAuto') !== false : false; }
function invRoundAutoToggle() {
    if (typeof uiPref === 'function') uiPref('roundAuto', !invRoundAutoOn());
    invRoundAutoCancel();
    var b = document.getElementById('rnd-auto');
    if (b) { b.setAttribute('aria-pressed', String(invRoundAutoOn())); b.textContent = _rndAutoLabel(); }
}
function _rndAutoLabel() { return '⏩ Avanza solo: ' + (invRoundAutoOn() ? 'sí' : 'no'); }

var _rndAutoT = null;
function invRoundAutoCancel() {
    clearTimeout(_rndAutoT); _rndAutoT = null;
    var b = document.querySelector('#ui-flow .rnd-next');
    if (b) b.classList.remove('is-arming');
}
/** Tras cada tecla: si lo escrito no deja duda, avanza solo. Cualquier otra tecla lo detiene. */
function invRoundAutoArm(text, last, warning) {
    invRoundAutoCancel();
    if (!invRoundAutoOn() || !invRoundAutoReady(text, last, warning)) return;
    var b = document.querySelector('#ui-flow .rnd-next');
    if (b) { void b.offsetWidth; b.classList.add('is-arming'); }
    _rndAutoT = setTimeout(function() { invRoundAutoCancel(); if (typeof uiFlowSave === 'function') uiFlowSave(); }, INV_ROUND_AUTO_MS);
}

/** Un toque en "= 1850" o en el escalón de abajo: se escribe y se guarda. */
function invRoundPick(v) {
    invRoundAutoCancel();
    var inp = document.getElementById('round-reading-input');
    if (inp) inp.value = v;
    uiFlowSave();
}

function invRoundStageOpen() {
    _rnd = { fuel: null, view: null, tok: 0, wake: null };
    // Que la pantalla no se apague a media caminata.
    try { if (navigator.wakeLock) navigator.wakeLock.request('screen').then(function(w) { if (_rnd) _rnd.wake = w; else w.release(); }, function() {}); } catch (e) {}
    var map = document.getElementById('rnd-map');
    if (map) map.addEventListener('click', function(e) {
        var c = e.target.closest && e.target.closest('[data-gas-id]');
        if (c) _rndGoTo(c.getAttribute('data-gas-id'));
    });
}
function invRoundStageClose() {
    invRoundAutoCancel();
    if (_rnd && _rnd.wake) { try { _rnd.wake.release(); } catch (e) {} }
    _rnd = null;
}

/** Tocar otro cilindro en el mapa salta a él. */
function _rndGoTo(id) {
    if (!_readingRound) return;
    var i = _readingRound.items.findIndex(function(x) { return x.id === id; });
    if (i >= 0) { invRoundAutoCancel(); uiFlowGoTo(i, true); }
    else if (typeof showToast === 'function') showToast('Ese no entra en la ronda del turno (está en almacén).', 'info');
}

/** Nombre de la pared o tarima de un punto (va junto a su posición). */
function _rndZoneLabel(ref, fuel) {
    var L = fuel ? INV_FUEL_ROOM_LAYOUT : INV_ROOM_LAYOUT;
    var c = invRoomParseCode(fuel ? ref.pos : ref.zone, Object.keys(L.zones), fuel ? L.codeSep : undefined);
    return c && L.zones[c.zone] ? L.zones[c.zone].label || '' : '';
}

/** Pinta el mapa del punto que toca: se desliza dentro de la pared y vuela al cambiar de zona. */
function invRoundStagePaint(item) {
    var svg = document.getElementById('rnd-svg'), map = document.getElementById('rnd-map');
    if (!_rnd || !svg || !map || !item || !_readingRound) return;
    invRoundAutoCancel();
    var fuel = item.kind === 'fuel', layout = fuel ? INV_FUEL_ROOM_LAYOUT : INV_ROOM_LAYOUT;
    var scene = fuel ? invRoomScene(layout, invFuelRoomZones(layout), invFuelRoomItems(invState.fuelTanks || []))
                     : invRoomScene(layout, invState.zones || [], invState.gases || []);
    var info = fuel ? _invFuelRoomInfo(scene) : _invGasRoomInfo(scene);
    // La palomita es la de ESTA ronda (su fecha y su turno), no la de la hora del equipo.
    var hecho = {};
    _readingRound.results.forEach(function(x) { if (!x.skipped) hecho[x.id] = true; });
    if (!fuel) invState.gases.forEach(function(g) { if (invFindReadingOn(g, _readingRound.date, _readingRound.shift)) hecho[g.id] = true; });
    var look = {};
    Object.keys(info).forEach(function(id) { var i = info[id]; look[id] = Object.assign({}, i, { check: !!hecho[id], pin: '', sub: '', ctrl: '' }); });
    scene.slots = scene.slots.filter(function(s) { return s.gasId; });   // las posiciones libres no se leen
    var view = { w: svg.clientWidth || map.clientWidth, h: svg.clientHeight || map.clientHeight };
    var to = invRoundView(layout, scene, item.id, view), from = _rnd.view;
    var none = document.getElementById('rnd-none');
    var tok = ++_rnd.tok, otroCuarto = _rnd.fuel !== fuel;
    _rnd.fuel = fuel; _rnd.view = to;
    map.className = 'rnd-map rm-room--' + (fuel ? 'gasolina' : 'gases');
    var kx = document.querySelector('#rnd-pad [data-k="x"]');
    if (kx) kx.textContent = fuel ? '.' : '00';
    if (none) { none.hidden = !!to; none.textContent = to ? '' : 'Este ' + (fuel ? 'tambo' : 'cilindro') + ' no tiene posición en el mapa.'; }
    if (!to) { svg.innerHTML = ''; return; }

    var C = invRoomCenter(layout);
    var box = function(v) {
        var p = invRoomProject(v.wx, v.wy, 0, v, C), w = view.w / v.ppu, h = view.h / v.ppu;
        svg.setAttribute('viewBox', [p.x + v.ox - w / 2, p.y + v.oy - h / 2, w, h].map(function(n) { return n.toFixed(1); }).join(' '));
    };
    var draw = function(v, o) {
        svg.innerHTML = invRoomSceneSVG(scene, v, look, Object.assign({ layout: layout, uid: '-rnd', sel: item.id, labels: false, pxPerUnit: v.ppu }, o)).svg;
        box(v);
    };
    var final = function() {
        var ex = {}; ex[to.zone] = 1;
        svg.style.setProperty('--rm-off', '0');
        draw(to, { focus: to.zone, only: to.zone, explode: ex, focusLabels: to.zone });
    };
    var quieto = _invRoomReduceMotion();
    if (!from || otroCuarto || quieto) { final(); return; }
    var mismo = from.zone === to.zone, DUR = mismo ? 260 : 460, t0 = null;
    if (mismo) final();
    var step = function(ts) {
        if (!_rnd || tok !== _rnd.tok) return;
        if (t0 === null) t0 = ts;
        var t = Math.min(1, (ts - t0) / DUR), k = 1 - Math.pow(1 - t, 3), v = invRoundViewLerp(from, to, k);
        if (mismo) { box(v); }
        else {
            var ex = {}; ex[from.zone] = 1 - k; ex[to.zone] = k;
            svg.style.setProperty('--rm-off', (1 - Math.abs(2 * k - 1)).toFixed(2));
            draw(v, { focus: k < 0.5 ? from.zone : to.zone, explode: ex, lite: true });
        }
        if (t < 1) requestAnimationFrame(step); else if (!mismo) final();
    };
    requestAnimationFrame(step);
}

if (typeof CASCADE_TOOLTIPS !== 'undefined') Object.assign(CASCADE_TOOLTIPS, {
    'inv-ronda': { title: 'La ronda', text: 'Pide solo lo que cambia de un turno a otro: los cilindros conectados y los tambos abiertos. El mapa enseña cuál toca y los ya leídos llevan palomita; toca otro cilindro para saltar a él. Teclea la presión, o toca "= última" o el escalón de abajo si eso marca el manómetro. Con "Avanza solo" no hace falta tocar Siguiente cuando el número no deja duda. "Después" no guarda nada: queda pendiente. Lo del almacén se ofrece al final cuando lleva tiempo sin leerse.' }
});
