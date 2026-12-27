/* ══════════════════════════════════════════════════════════════════════════════════════════════════
   [3.45.0] LA HOJA DE LA SEMANA — la "Lectura de gases del laboratorio de emisiones" que vive en el
   portapapeles, igual: mismos 28 renglones, mismo orden, mismos nombres, lunes a viernes con dos
   lecturas por día y comentarios.
     · Se llena sola con lo que captura la ronda, y se puede teclear aquí lo que se anotó en papel.
     · Se imprime. Quien necesite la hoja en la mano la tiene sin volver a copiarla.
   No guarda lecturas propias: lee y escribe `gas.readings` por invAddReading. Lo único suyo es el
   comentario del renglón (`gas.sheetNotes[lunes]`), que viaja con el cilindro.
   ══════════════════════════════════════════════════════════════════════════════════════════════════ */

// Los renglones de la hoja, en SU orden y con SUS nombres; `f` y `c` son la fórmula y la concentración
// con que la app guarda el cilindro (INV_GAS_TYPES_SEED). El propano va en ppm de carbono: 50 = 16.66 × 3.
var INV_SHEET_ROWS = [
    { gas: 'CH4/AIR', ppm: '20', f: 'CH4/Air', c: '20 ppm' }, { gas: 'CH4/AIR', ppm: '10', f: 'CH4/Air', c: '10 ppm' },
    { gas: 'CH4/AIR', ppm: '5', f: 'CH4/Air', c: '5 ppm' }, { gas: 'CH4/AIR', ppm: '2', f: 'CH4/Air', c: '2 ppm' },
    { gas: 'C3H8/AIR', ppm: '50', f: 'C3H8/Air', c: '16.66 ppm' }, { gas: 'C3H8/AIR', ppm: '10', f: 'C3H8/Air', c: '3.33 ppm' },
    { gas: 'C3H8/AIR', ppm: '5', f: 'C3H8/Air', c: '1.66 ppm' }, { gas: 'C3H8/AIR', ppm: '2', f: 'C3H8/Air', c: '0.66 ppm' },
    { gas: 'CO/N2', ppm: '100', f: 'CO/N2', c: '100 ppm' }, { gas: 'CO/N2', ppm: '50', f: 'CO/N2', c: '50 ppm' },
    { gas: 'CO/N2', ppm: '20', f: 'CO/N2', c: '20 ppm' }, { gas: 'CO/N2', ppm: '10', f: 'CO/N2', c: '10 ppm' },
    { gas: 'NO/N2', ppm: '2', f: 'NO/N2', c: '2 ppm' }, { gas: 'NO/N2', ppm: '5', f: 'NO/N2', c: '5 ppm' },
    { gas: 'NO/N2', ppm: '10', f: 'NO/N2', c: '10 ppm' }, { gas: 'NO/N2', ppm: '50', f: 'NO/N2', c: '50 ppm' },
    { gas: 'CO2/N2', ppm: '0.5', f: 'CO2/N2', c: '0.5 %v' }, { gas: 'CO2/N2', ppm: '1', f: 'CO2/N2', c: '1 %v' },
    { gas: 'CO2/N2', ppm: '2', f: 'CO2/N2', c: '2 %v' },
    { gas: 'N2O/N2', ppm: '0.5', f: 'N2O/N2', c: '0.5 ppm' }, { gas: 'N2O/N2', ppm: '2.5', f: 'N2O/N2', c: '2.5 ppm' },
    { gas: 'N2O/N2', ppm: '5', f: 'N2O/N2', c: '5 ppm' },
    { gas: 'N2', ppm: '5.5', f: 'N2', c: '99.9995%' }, { gas: 'N2', ppm: '4.8', f: 'N2', c: '99.998%' },
    { gas: 'AIR O2', ppm: '21%', f: 'ZERO', c: 'AIR O2 rojo' }, { gas: 'ZERO AIR', ppm: '0%', f: 'O2/N2', c: '19-12%' },
    { gas: 'O2', ppm: '99.99%', f: 'O2', c: '99.993%' }, { gas: 'H2/HE', ppm: '40%', f: 'H2/He', c: '40%v' }
];
var INV_SHEET_DAYS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes'];
var INV_SHEET_NOTE_MAX = 120;

/** El renglón de la hoja que le toca a un cilindro → {n, gas, ppm} | null si la hoja no lo trae. PURA. */
function invSheetRow(g) {
    var k = invGasConsumableKey(g);
    for (var i = 0; i < INV_SHEET_ROWS.length; i++) {
        var r = INV_SHEET_ROWS[i];
        if (invGasConsumableKey({ formula: r.f, concNominal: r.c }) === k) return { n: i, gas: r.gas, ppm: r.ppm };
    }
    return null;
}

/**
 * La hoja de una semana. PURA. Siempre salen los 28 renglones (sin cilindro conectado, `id: null`); un
 * cilindro conectado que la hoja no trae va al final con su propio nombre; dos del mismo gas, dos renglones.
 * Un cilindro que ya no está conectado sale solo si se leyó esa semana.
 * @param opts {today, daily(g) → se lee a diario, warn(g, psi, date, shift) → texto | null}
 */
function invSheetModel(gases, monday, opts) {
    opts = opts || {};
    var days = [0, 1, 2, 3, 4].map(function(i) { return _invSheetAddDays(monday, i); });
    var rows = [], got = {}, filled = 0, due = 0, by = {};
    (gases || []).forEach(function(g) {
        if (!g || !g.id) return;
        var live = opts.daily ? opts.daily(g) : g.status !== 'Empty', any = false;
        var cells = [];
        days.forEach(function(d) {
            ['am', 'pm'].forEach(function(sh) {
                var r = invFindReadingOn(g, d, sh);
                if (r) { any = true; if (r.by) by[r.by] = true; }
                cells.push({ date: d, shift: sh, psi: r ? r.psi : null, by: r ? r.by || '' : '',
                    warn: r && opts.warn ? opts.warn(g, r.psi, d, sh) || '' : '', future: !!opts.today && d > opts.today });
            });
        });
        if (!live && !any) return;
        var s = invSheetRow(g);
        if (s) got[s.n] = true;
        rows.push({ n: s ? s.n : INV_SHEET_ROWS.length, gas: s ? s.gas : String(g.formula || g.gasType || '?').toUpperCase(), ppm: s ? s.ppm : String(g.concNominal || ''),
            id: g.id, zone: g.zone || '', ctrl: g.controlNo || '', live: live, cells: cells, note: ((g.sheetNotes || {})[monday] || {}).text || '' });
        cells.forEach(function(c) { if (c.future) return; if (live) due++; if (live && c.psi !== null) filled++; });
    });
    INV_SHEET_ROWS.forEach(function(r, i) { if (!got[i]) rows.push({ n: i, gas: r.gas, ppm: r.ppm, id: null, zone: '', ctrl: '', live: false, cells: [], note: '' }); });
    rows.sort(function(a, b) { return a.n - b.n || (b.live - a.live) || String(a.zone).localeCompare(String(b.zone), 'es', { numeric: true }); });
    return { monday: monday, days: days, rows: rows, filled: filled, due: due, by: Object.keys(by).sort(),
             warns: rows.reduce(function(t, r) { return t + r.cells.filter(function(c) { return c.warn; }).length; }, 0) };
}
function _invSheetAddDays(iso, n) {
    var p = String(iso).split('-'), d = new Date(Date.UTC(+p[0], p[1] - 1, +p[2] + n));
    return d.toISOString().slice(0, 10);
}
var _INV_SHEET_MONTHS = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
function _invSheetSpan(m) {
    var a = m.days[0], z = m.days[4], ma = +a.slice(5, 7) - 1, mz = +z.slice(5, 7) - 1;
    return { month: _INV_SHEET_MONTHS[ma] + (mz !== ma ? ' / ' + _INV_SHEET_MONTHS[mz] : '') + ' ' + z.slice(0, 4), week: +a.slice(8) + '–' + (+z.slice(8)) };
}

/** La hoja para imprimir, en el formato de siempre. PURA, con estilos literales (sale de la app). */
function invSheetPrintHTML(m) {
    var sp = _invSheetSpan(m), e = function(s) { return escapeHtml(String(s)); };
    return '<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Lectura de gases ' + e(m.monday) + '</title><style>' +
        '@page{size:letter landscape;margin:9mm}body{font:10px Arial,sans-serif;color:#000;margin:0}h1{font-size:14px;text-align:center;margin:0 0 6px}' +
        'p{display:flex;justify-content:space-between;margin:0 0 4px;font-size:11px}table{width:100%;border-collapse:collapse;table-layout:fixed}' +
        'th,td{border:1px solid #000;padding:2.5px 3px;text-align:center;height:12px}td.c{text-align:left}.s th{font-size:8px;font-weight:400}</style></head><body>' +
        '<h1>LECTURA DE GASES DEL LABORATORIO DE EMISIONES</h1><p><span>Mes: <b>' + e(sp.month) + '</b></span><span>Semana: <b>' + e(sp.week) + '</b></span></p>' +
        '<table><colgroup><col style="width:9%"><col style="width:6%">' + m.days.map(function() { return '<col style="width:6.2%"><col style="width:6.2%">'; }).join('') + '<col></colgroup>' +
        '<thead><tr><th rowspan="2">Gas</th><th rowspan="2">% ppm</th>' + INV_SHEET_DAYS.map(function(d, i) { return '<th colspan="2">' + d + ' ' + (+m.days[i].slice(8)) + '</th>'; }).join('') +
        '<th rowspan="2">Comentarios</th></tr><tr class="s">' + m.days.map(function() { return '<th>Mañana</th><th>Tarde</th>'; }).join('') + '</tr></thead><tbody>' +
        m.rows.map(function(r) {
            var cs = r.cells.length ? r.cells : m.days.concat(m.days).map(function() { return {}; });
            return '<tr><td><i>' + e(r.gas) + '</i></td><td>' + e(r.ppm) + '</td>' + cs.map(function(c) { return '<td>' + (c.psi == null ? '' : e(c.psi)) + '</td>'; }).join('') + '<td class="c">' + e(r.note) + '</td></tr>';
        }).join('') + '</tbody></table><p style="margin-top:6px"><span>' + (m.by.length ? 'Tomaron: ' + e(m.by.join(', ')) : '') + '</span><span>Presión en PSI</span></p></body></html>';
}

// ── La pantalla ──
var _hoja = { monday: '', timer: 0 };

function _invSheetNow() {
    var wall = invWallZoneIds();
    if (!_hoja.monday) _hoja.monday = _invMondayOf(localToday());
    // [3.52.0] Una semana ya archivada: sus lecturas completas viven en la nube y se traen al abrirla.
    var A = invArchGasesFor([0, 1, 2, 3, 4].map(function(i) { return _invSheetAddDays(_hoja.monday, i); }));
    _hoja.missing = A.missing;
    return invSheetModel(A.gases, _hoja.monday, { today: localToday(), daily: function(g) { return invReadsDaily(g, wall); }, warn: invReadingWarning });
}

function invRenderSheet(el) {
    var m = _invSheetNow(), sp = _invSheetSpan(m), hoy = localToday(), actual = _invMondayOf(hoy) === m.monday, e = function(s) { return escapeHtml(String(s)); };
    el.innerHTML = '<div class="tp-card hoja"><div class="tp-card-title" data-help="inv-hoja"><span>📋 Lectura de gases · ' + e(sp.month) + ', semana ' + e(sp.week) + '</span></div>' +
        '<div class="hoja-bar">' +
            '<button type="button" class="tp-btn tp-btn-ghost" onclick="invSheetWeek(-1)" aria-label="Semana anterior">‹</button>' +
            '<button type="button" class="tp-btn tp-btn-ghost" onclick="invSheetWeek(0)"' + (actual ? ' disabled' : '') + '>Esta semana</button>' +
            '<button type="button" class="tp-btn tp-btn-ghost" onclick="invSheetWeek(1)" aria-label="Semana siguiente"' + (actual ? ' disabled' : '') + '>›</button>' +
            '<span class="hoja-count" id="hoja-count">' + _invSheetCount(m) + '</span>' +
            '<button type="button" class="tp-btn tp-btn-ghost" onclick="invSheetPrint()">🖨️ Imprimir</button>' +
            '<button type="button" class="tp-btn tp-btn-primary" onclick="invStartReadingRound()">▶ Hacer la ronda</button></div>' +
        '<p class="hoja-guide">Se llena sola con la ronda. Si lo anotaste en papel, tecléalo aquí: cada número se guarda al pasar al siguiente, y Enter baja al renglón de abajo.</p>' +
        '<div class="hoja-msg" id="hoja-msg" role="status" aria-live="polite"></div>' +
        '<div class="hoja-wrap"><table class="hoja-t"><thead><tr><th rowspan="2" class="hoja-gas">Gas</th>' +
        INV_SHEET_DAYS.map(function(d, i) { return '<th colspan="2"' + (m.days[i] === hoy ? ' class="is-hoy"' : '') + '>' + d + ' ' + (+m.days[i].slice(8)) + '</th>'; }).join('') +
        '<th rowspan="2" class="hoja-com">Comentarios</th></tr><tr>' + m.days.map(function(d) { var c = d === hoy ? ' class="is-hoy"' : ''; return '<th' + c + '>Mañana</th><th' + c + '>Tarde</th>'; }).join('') + '</tr></thead><tbody>' +
        m.rows.map(function(r) {
            var head = '<th scope="row" class="hoja-gas"><b>' + e(r.gas) + '</b> <span>' + e(r.ppm) + '</span>' + (r.zone ? '<small>' + e(r.zone) + '</small>' : '') + '</th>';
            if (!r.id) return '<tr class="is-none">' + head + '<td colspan="11">Sin cilindro conectado</td></tr>';
            return '<tr>' + head + r.cells.map(function(c, i) {
                return '<td' + (c.date === hoy ? ' class="is-hoy"' : '') + '><input type="text" inputmode="numeric" autocomplete="off" enterkeyhint="next" id="hoja-' + e(r.id) + '-' + i + '" data-gas="' + e(r.id) + '" data-date="' + c.date + '" data-shift="' + c.shift + '" data-col="' + i + '"' +
                    ' value="' + (c.psi === null ? '' : e(c.psi)) + '"' + (c.warn ? ' class="is-warn" title="' + e(c.warn) + '"' : c.by ? ' title="' + e(c.by) + '"' : '') + (c.future ? ' disabled' : '') +
                    ' aria-label="' + e(r.gas + ' ' + r.ppm + ', ' + INV_SHEET_DAYS[i >> 1] + ' ' + invShiftLabel(c.shift)) + '" onfocus="this.select();if (this.classList.contains(\'is-warn\')) _invSheetSay(this.title)" onkeydown="_invSheetKey(event)" onchange="invSheetSet(this)"></td>';
            }).join('') + '<td class="hoja-com"><input type="text" maxlength="' + INV_SHEET_NOTE_MAX + '" id="hoja-n-' + e(r.id) + '" value="' + e(r.note) + '" aria-label="Comentario de ' + e(r.gas + ' ' + r.ppm) + '" onchange="invSheetNote(\'' + e(r.id) + '\', this.value)"></td></tr>';
        }).join('') + '</tbody></table></div></div>';
    _invSheetArchive();
    // En una pantalla angosta la hoja abre en el día de hoy, no en el lunes.
    setTimeout(function() {
        var w = el.querySelector('.hoja-wrap'), h = el.querySelector('thead .is-hoy'), g = el.querySelector('.hoja-gas');
        if (w && h && w.scrollWidth > w.clientWidth) w.scrollLeft = h.offsetLeft - g.offsetWidth;
    }, 30);
}
/** [3.52.0] Trae lo archivado de la semana abierta y repinta. */
function _invSheetArchive() {
    if (!_hoja.missing.length) return;
    var lunes = _hoja.monday, x = document.getElementById('hoja-msg');
    if (x) x.textContent = 'Trayendo las lecturas de esa semana…';
    document.querySelectorAll('.hoja-t input').forEach(function(i) { i.disabled = true; });     // sin ver lo que ya hay, teclear encima sería a ciegas
    Promise.all(_hoja.missing.map(invArchLoad)).then(function() { if (_hoja.monday === lunes && document.querySelector('.hoja-t')) invRender(); }, function() {
        if (_hoja.monday === lunes) _invSheetSay('Esta semana está en el archivo y hace falta internet para verla completa. Aquí sale solo la última lectura de la semana.');
    });
}
function _invSheetCount(m) {
    return '<b>' + m.filled + '</b> de ' + m.due + ' lecturas' + (m.warns ? ' · <span class="hoja-w">⚠ ' + m.warns + ' por revisar</span>' : '');
}
function _invSheetSay(t) { var x = document.getElementById('hoja-msg'); if (x) x.textContent = t ? '⚠ ' + t : ''; }

/** ± semana, o 0 = la de hoy. Lo que se esté tecleando se guarda antes (el foco sale del campo). */
function invSheetWeek(d) {
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    var hoy = _invMondayOf(localToday()), to = d ? _invSheetAddDays(_hoja.monday || hoy, d * 7) : hoy;
    _hoja.monday = to > hoy ? hoy : to;
    invRender();
}

/** Enter baja por la misma columna, como se llena la hoja. */
function _invSheetKey(ev) {
    if (ev.key !== 'Enter' || ev.isComposing) return;
    ev.preventDefault();
    var all = Array.prototype.slice.call(document.querySelectorAll('.hoja-t input[data-col="' + ev.target.getAttribute('data-col') + '"]')), nx = all[all.indexOf(ev.target) + 1];
    if (nx) nx.focus(); else ev.target.blur();
}

/** Una celda: se guarda sola por el escritor único. Vaciarla no borra una lectura. */
function invSheetSet(inp) {
    var g = (invState.gases || []).find(function(x) { return x.id === inp.getAttribute('data-gas'); });
    if (!g) return;
    var d = inp.getAttribute('data-date'), sh = inp.getAttribute('data-shift'), was = invFindReadingOn(invArchGasesFor([d]).gases.find(function(x) { return x.id === g.id; }) || g, d, sh), back = was ? String(was.psi) : '';
    var raw = inp.value.trim();
    if (raw === back) return;
    if (!/^\d{1,5}$/.test(raw)) {
        inp.value = back;
        if (raw || back) _invSheetSay(raw ? '«' + raw + '» no es una presión: escribe solo el número.' : 'Una lectura guardada no se borra desde la hoja; escribe el número correcto encima.');
        return;
    }
    if (typeof authRequire === 'function' && !authRequire('inventory.manage', 'registrar lecturas')) { inp.value = back; return; }
    var res = invAddReading(g.id, parseInt(raw, 10), { date: d, shift: sh, source: 'hoja', silent: true, skipSave: true });
    if (!res.ok) { inp.value = back; _invSheetSay(res.reason); return; }
    _invSheetSaveSoon();
    // Una lectura cambia el aviso de la siguiente: se repasa el renglón, sin repintar la tabla (el foco ya va en otra celda).
    var m = _invSheetNow(), row = m.rows.find(function(r) { return r.id === g.id; });
    if (row) row.cells.forEach(function(c, i) { var x = document.getElementById('hoja-' + g.id + '-' + i); if (x) { x.classList.toggle('is-warn', !!c.warn); x.title = c.warn || c.by; } });
    var n = document.getElementById('hoja-count'); if (n) n.innerHTML = _invSheetCount(m);
    var s = invSheetRow(g);
    _invSheetSay(res.warning ? (s ? s.gas + ' ' + s.ppm : g.controlNo) + ': ' + res.warning : '');
}

function invSheetNote(id, text) {
    var g = (invState.gases || []).find(function(x) { return x.id === id; });
    if (!g) return;
    if (typeof authRequire === 'function' && !authRequire('inventory.manage', 'comentar la hoja de gases')) return;
    g.sheetNotes = g.sheetNotes || {};
    g.sheetNotes[_hoja.monday] = { text: String(text || '').trim().slice(0, INV_SHEET_NOTE_MAX), at: new Date().toISOString(), by: typeof authGetCurrentUserName === 'function' ? authGetCurrentUserName('Laboratorio') : '' };
    _invSheetSaveSoon();
}

/** Un guardado por tanda de tecleo: reentrena el consumo y guarda. */
function _invSheetSaveSoon() {
    clearTimeout(_hoja.timer);
    _hoja.timer = setTimeout(_invSheetFlush, 700);
}
function _invSheetFlush() {
    if (!_hoja.timer) return;
    clearTimeout(_hoja.timer); _hoja.timer = 0;
    invUpdateConsumptionModel(); invSave();
}
window.addEventListener('pagehide', _invSheetFlush);

function invSheetPrint() {
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    var f = document.createElement('iframe');
    f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
    document.body.appendChild(f);
    f.onload = function() {
        try { f.contentWindow.focus(); f.contentWindow.print(); }
        catch (e) { showToast('Este navegador no dejó imprimir. Ábrelo en la computadora e inténtalo de nuevo.', 'error'); }
        setTimeout(function() { f.remove(); }, 60000);
    };
    f.srcdoc = invSheetPrintHTML(_invSheetNow());
}

Object.assign(CASCADE_TOOLTIPS, {
    'inv-hoja': { title: 'La hoja de la semana', text: 'Los mismos renglones y nombres de la hoja de papel. Lo que captura la ronda aparece aquí solo. En ámbar, lo que no cuadra con la lectura anterior: subió o cayó mucho. Revisa si faltó un dígito o si se cambió el cilindro.' }
});
