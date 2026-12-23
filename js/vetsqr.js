// ╔══════════════════════════════════════════════════════════════════════╗
// ║  KIA EmLab — El reporte de VETS llega por códigos QR (3.43.0)        ║
// ╚══════════════════════════════════════════════════════════════════════╝
// La computadora de VETS no tiene red ni se le puede conectar nada, y a la tableta no le entra una
// USB. La página `vets-qr.html` (tools/vets-qr) corre en ESA computadora sin instalar nada: lee el
// Excel con el MISMO lector de js/vets.js, lo comprime y lo dibuja en uno o dos códigos QR. Aquí se
// leen con la cámara y entran por el mismo camino que el Excel (vetsOnRecord): mismos candados,
// misma vista previa, misma auditoría.

// ─── EL FORMATO (PURO, sin DOM: esta parte también va dentro de vets-qr.html) ───

/**
 * Lo que un reporte de VETS siempre repite (nombres de campos, de verificaciones, de normas), sin ningún
 * dato del laboratorio. Con él, el mismo reporte ocupa la mitad. Los dos lados tienen que tener EL MISMO
 * texto: cambiar una letra = un número nuevo aquí, y el anterior se queda (tests/vetsqr.node.js fija su huella).
 */
var VQ_DICTS = {
    1: '',
    2: '{"format":1,"testRef":"","testNumber":,"testName":"","procedure":"EPA 75 3 Bag","regulationSpec":"CFR1066","regulationDesc":"40 CFR Part 1066","vehicleName":"","fuelName":"","fuelType":"Gasoline E0","category":"Research and development","testStart":"","testEnd":"","distanceKm":,"vinFile":"","operator":"","driver":"","startKm":,"endKm":,"config":{},"configAll":{"DRIVE TYPE":{"code":"L","label":"LHD"}},"dyno":{"tA":,"tB":,"tC":,"dA":,"dB":,"dC":,"etw":,"units":"lbf"},"ambient":{"cellTempC":,"rhPct":},"gases":{"CO":{"value":,"unit":"g/mi","column":"BagCORegulated"},"CO2":{"value":,"unit":"g/mi","column":"BagCO2Regulated"},"THC":{"value":,"unit":"g/mi","column":"BagTHCRegulated"},"NMHC":{"value":,"unit":"g/mi","column":"BagNMHCRegulated"},"NOX":{"value":,"unit":"g/mi","column":"BagNOXRegulated"},"NMOG":{"value":,"unit":"g/mi","column":"BagNMOGRegulated"},"NMOGNOX":{"value":,"unit":"g/mi","column":"BagNMOGpNOXRegulated"},"CH4":{"value":,"unit":"g/mi","column":"BagCH4Regulated"},"HCNOX":{"value":,"unit":"g/mi","column":"BagHCpNOXRegulated"},"THCNOX":{"value":,"unit":"g/mi","NMHCNOX":{"value":,"unit":"g/mi","column":"BagNMHCpNOXRegulated"}},"vetsLimits":[{"name":"CO","unit":"g/mi","upper":0,"value":,"pass":true},{"name":"NOX","unit":"g/mi","upper":0.15,"value":,"pass":true},{"name":"NMOG","unit":"g/mi",{"name":"HCHO","unit":"g/mi","upper":0,"value":null,"pass":null},{"name":"PM","unit":"g/mi","upper":0,"value":null,"pass":null}],"checks":[{"name":"Ambient Bag Fill Proportionality Check","unit":"%","lo":0,"hi":0,"status":"PASS","where":[]},{"name":"Ambient Bag Read Delay","unit":"min","lo":0,"hi":60,"status":"PASS","where":[]},{"name":"Ambient Bag Read Delay For Intg","where":[]},{"name":"Cell Temperature","unit":"°C","lo":20,"hi":30,"status":"PASS","where":[],"ave":,"max":,"min":},{"name":"CVS Dilution Factor","unit":"ratio","lo":7,"hi":20,"status":"FAIL","where":["ciclo","muestra 2","muestra 3"],"value":},{"name":"Dilution Air Temp","unit":"°C","lo":15,"hi":52,"status":"PASS",{"name":"Sample Bag Fill Proportionality Check","where":[]},{"name":"Sample Bag Read Delay","unit":"min","lo":0,"hi":30,"status":"PASS","where":[]}],"drive":{"rmsse":,"rmsseUnit":"mph","iwr":,"er":,"dr":,"driverErrors":0,"violations":0},"obd":{"mil":"","milDistanceKm":null,"calid":"","cvn":""},"vinEcu":"","obfcm":null}{"format":1,"source":"reporte","procedure":"WLTC Class3b","regulationSpec":"Euro 6e R154L1a","regulationDesc":"(EC) No 715/2007, (EU) 2017/1151 of 2023, (EU) 2023/443, (EU) 2018/1832, WLTP 3rd Act, UN R154 Series 02 L1a, UN R83 Series 08","fuelType":"Gasoline E10","category":"Conformity of production","dyno":{"tA":,"tB":,"tC":,"dA":,"dB":,"dC":,"etw":,"units":"N"},"gases":{"CO2":{"value":,"unit":"g/km","column":"VETS Report · CO2"},"CO":{"value":,"unit":"mg/km","column":"VETS Report · CO"},"THC":{"value":,"unit":"mg/km","column":"VETS Report · THC"},"NOX":{"value":,"unit":"mg/km","column":"VETS Report · NOX"},"HCNOX":{"value":,"unit":"g/km","column":"VETS Report · HC+NOX"},"THCNOX":{"value":,"unit":"g/km","CH4":{"value":,"unit":"g/km","column":"VETS Report · CH4"},"NMHC":{"value":,"unit":"mg/km","column":"VETS Report · NMHC"},"NMHCNOX":{"value":,"unit":"g/km","column":"VETS Report · NMHC+NOX"},"PM":{"value":,"unit":"mg/km","column":"VETS Report · PM"},"PN":{"value":,"unit":"#/km","column":"VETS Report · PN"}},"unit":"mg/km","upper":1000,"value":,"pass":true},{"name":"NOX","unit":"mg/km",{"name":"HC","unit":"mg/km","upper":100,"value":,"pass":true},{"name":"NMHC","unit":"mg/km","upper":68,"value":,"pass":true},{"name":"PM","unit":"mg/km","upper":4.5,"value":,"pass":true},{"name":"PN","unit":"#/km","upper":600000000000,"value":,"pass":true}],"checks":[{"name":"Cell Temperature","unit":"°C","lo":18,"hi":28,"status":"PASS",{"name":"PM Pre Filter Temp","unit":"°C","lo":20,"hi":52,"status":"FAIL","where":["ciclo"],"ave":,"max":,"min":},"unit":"min","lo":null,"hi":30,"status":"PASS","where":[]},{"name":"Cycle Driver Errors Count","unit":"Integer","lo":null,"hi":10,"status":"PASS","where":[],"ave":},{"name":"IWR","unit":"%","lo":-2,"hi":4,"status":"PASS","where":[],"ave":},{"name":"RMSSE","unit":"km/h","lo":null,"hi":1.3,"status":"PASS","where":[],"ave":},{"name":"Sample Bag Read Delay","where":[]}],"drive":{"rmsse":,"rmsseUnit":"km/h","obd":{"mil":"OFF","milDistanceKm":0,"calid":"","cvn":""},"vinEcu":"","obfcm":{"fuelL":,"accuracyPct":,"fuelBeforeL":null,"fuelAfterL":null,"distKm":,"distBeforeKm":null,"distAfterKm":null,"testFuelL":}}"startKm":,"endKm":,"config":{"BODY TYPE":{"code":"A","label":"5DR"},"TRANSMISSION":{"code":"7","label":"6MT"},"EMISSION REGULATION":{"code":"P","label":"PRE-EURO 7"},"REGION":{"code":"E","label":"EUROPE"},"ENGINE CAPACITY":{"code":"1","label":"1000cc KAPPA PE"},"TIRE ASSY":{"code":"6","label":"205/55 R16"},"MODEL YEAR (VIN)":{"code":"T","label":"26 MODEL"}},"configAll":{"Modelo":{"code":"8G","label":"CL4"},"MODEL YEAR (VIN)":{"code":"T","label":"26 MODEL"},"TRANSMISSION":{"code":"7","label":"6MT"},"ENVIRONMENT PACKAGE":{"code":"0","label":"12V"},"EMISSION REGULATION":{"code":"P","label":"PRE-EURO 7"},"DRIVE TYPE":{"code":"L","label":"LHD"},"ENGINE CAPACITY":{"code":"1","label":"205/55 R16"},"REGION":{"code":"E","label":"EUROPE"},"BODY TYPE":{"code":"A","label":"5DR"}},"dyno":{"tA":,"tB":,"tC":,"dA":,"dB":,"dC":,"etw":,"units":"N"},"gases":{"CO":{"value":,"unit":"mg/km","column":"BagNMHCpNOXRegulated"},"column":"PM"}},"vetsLimits":[{"name":"CO","upper":600000000000,"value":null,"pass":null}],"checks":[{"name":"Ambient Bag Read Delay","unit":"Integer","lo":0,"hi":10,"status":"PASS","where":[],"ave":},{"name":"PM Pre Filter Temp","lo":0,"hi":1.3,"status":"PASS","cvn":""},"vinEcu":"","obfcm":{"fuelL":,"accuracyPct":,"fuelBeforeL":,"fuelAfterL":,"distKm":,"distBeforeKm":,"distAfterKm":,"testFuelL":}}'
};
var VQ_FORMAT = 2;
var VQ_PART_MAX = 2200;      // letras por código: arriba de esto el QR ya no se lee con comodidad
var VQ_B45 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';

/** Bytes → base45 (RFC 9285): el alfabeto que un QR guarda más apretado, y que todo lector devuelve como texto. PURA. */
function vqB45(u8) {
    var s = '', i, n;
    for (i = 0; i + 1 < u8.length; i += 2) {
        n = u8[i] * 256 + u8[i + 1];
        s += VQ_B45.charAt(n % 45) + VQ_B45.charAt(Math.floor(n / 45) % 45) + VQ_B45.charAt(Math.floor(n / 2025));
    }
    if (i < u8.length) { n = u8[i]; s += VQ_B45.charAt(n % 45) + VQ_B45.charAt(Math.floor(n / 45)); }
    return s;
}

/** base45 → bytes, o null si no lo es. PURA. */
function vqUnB45(s) {
    if (s.length % 3 === 1) return null;
    var out = [], i, a, b, c, n;
    for (i = 0; i < s.length; i += 3) {
        a = VQ_B45.indexOf(s.charAt(i)); b = VQ_B45.indexOf(s.charAt(i + 1));
        c = i + 2 < s.length ? VQ_B45.indexOf(s.charAt(i + 2)) : 0;
        if (a < 0 || b < 0 || c < 0) return null;
        n = a + b * 45 + c * 2025;
        if (i + 2 < s.length) { if (n > 65535) return null; out.push(n >> 8, n & 255); }
        else { if (n > 255) return null; out.push(n); }
    }
    return new Uint8Array(out);
}

/** CRC-32 en hexadecimal: detecta un código mal leído o de otro reporte. No es una firma. PURA. */
function vqCrc(u8) {
    var c = -1, i, k;
    for (i = 0; i < u8.length; i++) { c ^= u8[i]; for (k = 0; k < 8; k++) c = (c >>> 1) ^ (0xEDB88320 & -(c & 1)); }
    return ('0000000' + ((c ^ -1) >>> 0).toString(16)).slice(-8).toUpperCase();
}

/**
 * El registro de VETS → {sum, body}. `deflate(bytes, diccionario)` se inyecta. PURA.
 * payload = {f:1, x: versión del lector, file, size, sha, rec}
 */
// @entrypoint — la llaman vets-qr.html y las pruebas; la plataforma solo lee.
function vqEncode(payload, deflate) {
    var enc = new TextEncoder(), z = deflate(enc.encode(JSON.stringify(payload)), enc.encode(VQ_DICTS[VQ_FORMAT]));
    return { sum: vqCrc(z), body: vqB45(z) };
}

/** Los textos de los `n` códigos: KEV2.<cuál>.<cuántos>.<huella>.<datos>. PURA. */
// @entrypoint — la llaman vets-qr.html y las pruebas.
function vqSplit(e, n) {
    var size = Math.ceil(e.body.length / n), out = [], i;
    for (i = 0; i < n; i++) out.push('KEV' + VQ_FORMAT + '.' + (i + 1) + '.' + n + '.' + e.sum + '.' + e.body.substr(i * size, size));
    return out;
}

/** Un código leído → {fmt, i, n, sum, body}, o null si no es de esta página. PURA. */
function vqParse(text) {
    var m = /^KEV(\d+)\.(\d+)\.(\d+)\.([0-9A-F]{8})\.([\s\S]+)$/.exec(String(text || ''));
    if (!m) return null;
    var i = Number(m[2]), n = Number(m[3]);
    return i >= 1 && i <= n && n <= 40 ? { fmt: Number(m[1]), i: i, n: n, sum: m[4], body: m[5] } : null;
}

/**
 * Suma un código a lo leído. `got` = {key, n, parts}. Si es de otro reporte (u otra partición), se empieza
 * de nuevo con ese: es lo que la persona tiene enfrente. → {got, added, done}. PURA.
 */
function vqAdd(got, p) {
    var key = p.fmt + '.' + p.n + '.' + p.sum, g = got && got.key === key ? got : { key: key, fmt: p.fmt, n: p.n, sum: p.sum, parts: {} };
    var added = g.parts[p.i] !== p.body;
    if (added) { g = { key: g.key, fmt: g.fmt, n: g.n, sum: g.sum, parts: Object.assign({}, g.parts) }; g.parts[p.i] = p.body; }
    return { got: g, added: added, done: Object.keys(g.parts).length === g.n };
}

/**
 * Todos los códigos → el registro. Un diccionario se le da al descompresor como un primer bloque sin comprimir
 * (así basta el que trae el navegador). `inflate(bytes) → Promise<bytes>`.
 */
function vqDecode(got, inflate) {
    var dict = VQ_DICTS[got.fmt], s = '', i;
    if (dict === undefined) return Promise.reject(new Error('Ese código es de una página más nueva que esta aplicación. Actualiza la aplicación.'));
    for (i = 1; i <= got.n; i++) s += got.parts[i] || '';
    var z = vqUnB45(s);
    if (!z || vqCrc(z) !== got.sum) return Promise.reject(new Error('El código se leyó incompleto. Vuelve a apuntarle.'));
    var d = new TextEncoder().encode(dict), all = z;
    if (d.length) {
        all = new Uint8Array(5 + d.length + z.length);
        all.set([0, d.length & 255, d.length >> 8, ~d.length & 255, (~d.length >> 8) & 255]);
        all.set(d, 5); all.set(z, 5 + d.length);
    }
    return Promise.resolve(inflate(all)).then(function(b) {
        var o = JSON.parse(new TextDecoder('utf-8').decode(b.subarray(d.length)));
        // Lo que entra por una cámara se revisa como lo que entra de un archivo: un gas es un número, o no es una prueba.
        var g = o && o.rec && o.rec.gases;
        if (!g || o.f !== 1 || o.rec.format !== 1 || Object.keys(g).some(function(k) { return !g[k] || typeof g[k].value !== 'number'; })) throw new Error('El código no trae una prueba de VETS.');
        return o;
    });
}
// @@vetsqr-formato-fin — hasta aquí lo copia tools/vets-qr/build.node.js

// ─── ¿DE QUIÉN ES? (PURO) ─────────────────────────────────────────────────────

/**
 * A qué vehículo le toca una prueba de VETS, por su VIN (el del ECU o el tecleado). `preferId` = la unidad que
 * ya se tenía abierta. PURA. → {do, v, list}
 *   'abrir'    → v: una unidad en curso.            'comparar' → v: su prueba ya está cerrada.
 *   'otra'     → v: el reporte es de esa, no de la que estaba abierta.
 *   'elegir'   → list: varias posibles.             'ya'       → v: esa prueba ya está adjunta.
 *   'aprobacion' → v: ya se envió a aprobación.     'nadie'    → ninguna unidad con ese VIN.
 */
function vqMatch(rec, vehicles, preferId) {
    var norm = function(s) { return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); };
    var vins = [norm(rec.vinEcu), norm(rec.vinFile)].filter(Boolean), day = String(rec.testStart || '').slice(0, 10);
    var mine = (vehicles || []).filter(function(v) { return v && vins.indexOf(norm(v.vin)) >= 0; });
    var ya = mine.filter(function(v) { return ((vetsEvidence(v) || {}).testRef || (v.historic || {}).testRef) === rec.testRef && !!rec.testRef; })[0];
    if (preferId !== null && preferId !== undefined) {
        var p = (vehicles || []).filter(function(v) { return v && v.id == preferId; })[0];
        if (!p) return { do: 'nadie', v: null, list: [] };
        // Sin nadie más con ese VIN, manda la unidad abierta: la vista previa dice que el VIN no coincide.
        if (mine.indexOf(p) >= 0 || !mine.length) return { do: vehicleIsLive(p) && p.status !== 'pending-approval' ? 'abrir' : p.status === 'pending-approval' ? 'aprobacion' : 'comparar', v: p, list: [] };
    }
    var live = mine.filter(function(v) { return vehicleIsLive(v) && v.status !== 'pending-approval' && v !== ya; });
    var shut = mine.filter(function(v) { return v.status === 'archived' && isEmissionsPurpose(v.purpose) && v !== ya; });
    var same = shut.filter(function(v) { return day && vehicleTestDate(v) === day; });
    var fit = live.concat(same), wait = mine.filter(function(v) { return v.status === 'pending-approval' && v !== ya; });
    if (preferId !== null && preferId !== undefined && (fit[0] || shut[0])) return { do: 'otra', v: fit[0] || shut[0], list: [] };
    if (ya) return { do: 'ya', v: ya, list: [] };
    if (!fit.length) { if (wait.length) return { do: 'aprobacion', v: wait[0], list: [] }; fit = shut; }
    if (!fit.length) return { do: 'nadie', v: null, list: [] };
    if (fit.length > 1) return { do: 'elegir', v: null, list: fit };
    return { do: vehicleIsLive(fit[0]) ? 'abrir' : 'comparar', v: fit[0], list: [] };
}

// ─── EL LECTOR DE CÓDIGOS ─────────────────────────────────────────────────────

var VQ_ENGINE = { script: 'vendor/zxing/zxing-reader.js', wasm: 'vendor/zxing/zxing_reader.wasm' };
var _vqEngineP = null;

/** Carga ZXing la primera vez (viene con la app, sin CDN). Si no se puede, usa el lector del navegador. → Promise<leer(canvas) → Promise<[texto]>> */
function _vqEngine() {
    if (_vqEngineP) return _vqEngineP;
    _vqEngineP = new Promise(function(res, rej) {
        if (typeof ZXingWASM !== 'undefined') return res();
        var s = document.createElement('script');
        s.src = VQ_ENGINE.script; s.onload = function() { res(); }; s.onerror = function() { s.remove(); rej(new Error('sin red')); };
        document.head.appendChild(s);
    }).then(function() {
        return ZXingWASM.prepareZXingModule({ overrides: { locateFile: function() { return VQ_ENGINE.wasm; } }, fireImmediately: true });
    }).then(function() {
        return function(cv) {
            var im = cv.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, cv.width, cv.height);
            return ZXingWASM.readBarcodes(im, { formats: ['QRCode'], tryHarder: true, tryInvert: false, tryRotate: false, maxNumberOfSymbols: 6 })
                .then(function(l) { return l.filter(function(r) { return r.isValid; }).map(function(r) { return r.text; }); });
        };
    }).catch(function(e) {
        if (typeof BarcodeDetector !== 'undefined') {
            var d = new BarcodeDetector({ formats: ['qr_code'] });
            return function(cv) { return d.detect(cv).then(function(l) { return l.map(function(r) { return r.rawValue; }); }); };
        }
        _vqEngineP = null;
        throw new Error('No se pudo cargar el lector de códigos. La primera vez necesita internet: conéctate y vuelve a abrir.');
    });
    return _vqEngineP;
}

// ─── LA PANTALLA ──────────────────────────────────────────────────────────────

var _vq = null;     // {mode, vehicleId, got, stage, note, stream, timer, side, closeDialog, payload, match}

/** ¿Este equipo se apunta? (teléfono o tableta). En una computadora lo normal es elegir el archivo. */
function vqTouch() { try { return !!(window.matchMedia && matchMedia('(pointer: coarse)').matches && navigator.mediaDevices); } catch (e) { return false; } }

/** Sin argumentos: lee el reporte y encuentra la unidad por su VIN. opts = {mode, vehicleId}: para una unidad ya abierta; found = lo ya leído, para preguntar de quién es. */
function vqOpen(opts) {
    opts = opts || {};
    if (!opts.mode && typeof _cascadeGate === 'function' && !_cascadeGate('test.vets', 'adjuntar la prueba VETS')) return;
    if (_vq) vqClose();
    _vq = { mode: opts.mode || '', vehicleId: opts.vehicleId === undefined ? null : opts.vehicleId, got: null, stage: vqTouch() ? 'camara' : 'inicio', note: '', closeDialog: null };
    if (opts.found) { Object.assign(_vq, opts.found); _vq.stage = 'quien'; }
    var v = _vqVeh(_vq.vehicleId), el = document.createElement('div');
    el.id = 'vets-qr'; el.className = 'ficha vq';
    el.innerHTML = '<div class="ficha-backdrop" onclick="vqClose()"></div><div class="ficha-sheet" role="document"><div class="dia-l-top"><h2 id="vq-title">Reporte de VETS' + (v ? ' de …' + escapeHtml(String(v.vin || '').slice(-6)) : '') + '</h2>' +
        '<button type="button" class="ficha-x" onclick="vqClose()" aria-label="Cerrar">✕</button></div><div class="ficha-body dia-l-scroll" id="vq-body"></div><div class="dia-l-foot" id="vq-foot"></div></div>' +
        '<input type="file" id="vq-photo" class="sr-only" accept="image/*" aria-label="Foto del código" onchange="vqPhotoFile(this)">';
    document.body.appendChild(el);
    ['touchstart', 'touchmove', 'touchend'].forEach(function(ev) { el.addEventListener(ev, function(e) { e.stopPropagation(); }, { passive: true }); });
    if (typeof a11yDialog === 'function') _vq.closeDialog = a11yDialog(el, { labelId: 'vq-title', onClose: function() { if (_vq) { _vq.closeDialog = null; vqClose(); } } });
    _vqPaint();
}
function vqClose() {
    var I = _vq; _vqStop(); _vq = null;
    var el = document.getElementById('vets-qr'); if (el) el.remove();
    if (I && I.closeDialog) { var c = I.closeDialog; I.closeDialog = null; c(); }
}
function vqStage(stage) { if (!_vq) return; _vqStop(); _vq.stage = stage; _vq.note = ''; _vqPaint(); }
function vqPhotoPick() { var f = document.getElementById('vq-photo'); if (f) f.click(); }
/** El Excel de siempre, para la misma unidad o para la que diga su VIN. */
function vqFile() { var I = _vq; if (!I) return; vqClose(); vetsPickFile(I.mode, I.vehicleId); }

function _vqVeh(id) { return id === null || id === undefined ? null : (db.vehicles || []).find(function(x) { return x && x.id == id; }) || null; }
function _vqTail(v) { return '…' + escapeHtml(String((v && v.vin) || '').slice(-6)); }

function _vqPaint() {
    var I = _vq, body = document.getElementById('vq-body'), foot = document.getElementById('vq-foot');
    if (!I || !body) return;
    var note = I.note ? '<div class="ifo-msg is-no" role="alert">⚠️ ' + escapeHtml(I.note) + '</div>' : '';
    var link = function(fn, t) { return '<button type="button" class="dia-link" onclick="' + fn + '">' + t + '</button>'; };
    var alt = function(l) { return '<div class="ifo-alt">' + l.join('') + '</div>'; }, excel = link('vqFile()', '📄 Tengo el Excel'), falta = link('vqStage(\'pagina\')', 'Falta la página en la PC de VETS');
    if (I.stage === 'camara') {
        body.innerHTML = note + '<p class="vq-lead">En la PC de VETS arrastra el Excel a la página <b>VETS a QR</b> y apunta aquí el código.</p>' +
            '<div class="vq-view"><video id="vq-video" playsinline muted aria-label="Vista de la cámara"></video><span class="vq-frame" aria-hidden="true"></span></div>' +
            '<div class="vq-steps" id="vq-steps"></div><p class="vq-say" id="vq-say" role="status">Abriendo la cámara…</p>';
        foot.innerHTML = alt([link('vqPhotoPick()', '🖼️ Con una foto'), excel, falta]);
        _vqProgress(); _vqStart();
    } else if (I.stage === 'inicio') {
        body.innerHTML = note + '<p class="ifo-lead">El reporte de una prueba entra de dos maneras. La unidad se encuentra sola, por su VIN.</p><ol class="ifo-shots">' +
            '<li><b>Con el Excel de VETS</b><span>Si ya lo tienes en este equipo</span></li><li><b>Con la cámara</b><span>Los códigos QR que muestra la PC de VETS: hazlo desde la tableta</span></li></ol>';
        foot.innerHTML = '<button type="button" class="btn-primary dia-l-main" onclick="vqFile()">📄 Elegir el Excel</button>' + alt([link('vqStage(\'camara\')', '📷 Usar la cámara de este equipo'), link('vqPhotoPick()', '🖼️ Con una foto'), falta]);
    } else if (I.stage === 'pagina') {
        body.innerHTML = '<p class="ifo-lead">La PC de VETS necesita una página, <b>una sola vez</b>. No instala nada y no se conecta a nada.</p><ol class="ifo-shots">' +
            '<li><b>Baja la página</b><span>Desde una computadora: abre la plataforma, ＋ Crear, «Reporte de VETS»</span></li>' +
            '<li><b>Pásala con una USB</b><span>A la PC de VETS. Avísale antes a quien la administra</span></li>' +
            '<li><b>Ábrela con doble clic</b><span>Con Edge o Chrome. Se puede quedar abierta todo el día: solo arrastras el Excel</span></li></ol>';
        foot.innerHTML = '<a class="btn-primary dia-l-main vq-down" href="vets-qr.html" download="VETS a QR.html">⬇ Bajar la página</a>' + alt([link('vqStage(\'' + (vqTouch() ? 'camara' : 'inicio') + '\')', '‹ Regresar')]);
    } else if (I.stage === 'sincamara') {
        body.innerHTML = note + '<p class="ifo-lead">También sirve una <b>foto del código</b>, tomada de frente y que se vea completo.</p>';
        foot.innerHTML = '<button type="button" class="btn-primary dia-l-main" onclick="vqPhotoPick()">🖼️ Tomar o elegir la foto</button>' + alt([link('vqStage(\'camara\')', '📷 Probar otra vez la cámara'), excel, falta]);
    } else if (I.stage === 'quien') _vqPaintWho(body, foot, link, alt);
}

/** Lo que falta por leer, y qué se está haciendo. */
function _vqProgress(say) {
    var I = _vq, s = document.getElementById('vq-steps'), t = document.getElementById('vq-say'), h = '', i;
    if (!I) return;
    if (s) { for (i = 1; I.got && I.got.n > 1 && i <= I.got.n; i++) h += '<span class="vq-step' + (I.got.parts[i] ? ' is-on' : '') + '"></span>'; s.innerHTML = h; }
    if (say && t && t.textContent !== say) t.textContent = say;
}

// ─── LA CÁMARA ────────────────────────────────────────────────────────────────

function _vqStop() {
    var I = _vq; if (!I) return;
    clearTimeout(I.timer); I.run = (I.run || 0) + 1;
    if (I.stream) { I.stream.getTracks().forEach(function(t) { t.stop(); }); I.stream = null; }
}
function _vqStart() {
    var I = _vq;
    I.run = (I.run || 0) + 1;
    // Todo lo que llega tarde (la cámara, el lector) se ignora si la persona ya pasó a otra cosa.
    var run = I.run, live = function() { return _vq === I && I.run === run; };
    var no = function(msg) { if (!live()) return; _vqStop(); I.stage = 'sincamara'; I.note = msg; _vqPaint(); };
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return no('Este navegador no deja usar la cámara desde la aplicación.');
    var cam = navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } }).then(function(st) {
        if (!live()) { st.getTracks().forEach(function(t) { t.stop(); }); return null; }
        I.stream = st;
        var tr = st.getVideoTracks()[0], vd = document.getElementById('vq-video');
        try { if (tr.getCapabilities && (tr.getCapabilities().focusMode || []).indexOf('continuous') >= 0) tr.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(function() {}); } catch (e) {}
        vd.srcObject = st;
        return vd.play().catch(function() {}).then(function() { return vd; });
    }).catch(function(e) {
        no(e && e.name === 'NotAllowedError' ? 'La aplicación no tiene permiso para usar la cámara. Dáselo en el candado 🔒 junto a la dirección y vuelve a probar.'
            : e && e.name === 'NotFoundError' ? 'Este equipo no tiene cámara.' : 'No se pudo abrir la cámara. Si otra aplicación la está usando, ciérrala.');
        return null;
    });
    Promise.all([cam, _vqEngine()]).then(function(r) {
        var vd = r[0], read = r[1], cv = document.createElement('canvas'), t0 = Date.now(), last = t0;
        if (!vd || !live()) return;
        I.side = 1080;
        _vqProgress('Buscando el código…');
        (function look() {
            if (!live()) return;
            // Al volver de otra aplicación, Android puede haber cerrado la cámara: se abre otra vez.
            if (!document.hidden && I.stream && I.stream.getVideoTracks()[0].readyState === 'ended') { _vqStop(); _vqPaint(); return; }
            var w = vd.videoWidth, h = vd.videoHeight, side = Math.min(w, h), a = Date.now();
            if (!side || document.hidden) { I.timer = setTimeout(look, 200); return; }
            // Se lee el mismo cuadro que se ve en pantalla (el centro de la imagen).
            cv.width = cv.height = Math.min(side, I.side);
            cv.getContext('2d', { willReadFrequently: true }).drawImage(vd, (w - side) / 2, (h - side) / 2, side, side, 0, 0, cv.width, cv.height);
            read(cv).catch(function() { return []; }).then(function(l) {
                if (!live()) return;
                if (Date.now() - a > 350 && I.side > 800) I.side = 800;      // equipo lento: menos puntos, más cuadros
                var had = l.length && vqTake(l);
                if (!live()) return;
                if (had) last = Date.now();
                else if (Date.now() - last > 12000) _vqProgress('Acércate hasta que el código llene el cuadro. Si hay reflejo, inclina un poco la tableta. En la PC, toca «Más grande».');
                I.timer = setTimeout(look, 40);
            });
        })();
    }).catch(function(e) { no(e.message); });
}
/** Los textos que se leyeron en un cuadro o en una foto. → true si alguno sirvió. */
function vqTake(texts) {
    var I = _vq, use = false, done = false;
    if (!I) return false;
    texts.forEach(function(t) {
        var p = vqParse(t); if (!p || done) return;
        var r = vqAdd(I.got, p); I.got = r.got; use = true; done = r.done;
        if (r.added && navigator.vibrate) { try { navigator.vibrate(40); } catch (e) {} }
    });
    if (!use) { _vqProgress(texts.length ? 'Ese código no es de la página «VETS a QR».' : ''); return false; }
    _vqProgress(done ? 'Listo.' : 'Va ' + Object.keys(I.got.parts).length + ' de ' + I.got.n + '. No muevas la tableta: el código cambia solo.');
    if (done) {
        var got = I.got; I.got = null; _vqStop();
        vqDecode(got, _vetsInflateBrowser).then(function(o) { if (_vq === I) _vqGot(o); })
            .catch(function(e) { if (_vq === I) { I.note = (e && e.message) || 'No se pudo leer el código.'; _vqPaint(); } });
    }
    return true;
}
function vqPhotoFile(input) {
    var f = input.files && input.files[0], I = _vq; input.value = '';
    if (!f || !I) return;
    _vqStop();
    var bad = function(m) { if (_vq === I) { if (I.stage === 'camara') I.stage = 'sincamara'; I.note = m; _vqPaint(); } };
    Promise.all([createImageBitmap(f), _vqEngine()]).then(function(r) {
        var k = Math.min(1, 2600 / Math.max(r[0].width, r[0].height)), cv = document.createElement('canvas');
        cv.width = Math.round(r[0].width * k); cv.height = Math.round(r[0].height * k);
        cv.getContext('2d', { willReadFrequently: true }).drawImage(r[0], 0, 0, cv.width, cv.height);
        return r[1](cv);
    }).then(function(l) {
        if (_vq !== I) return;
        if (!l.length) return bad('No se encontró ningún código en la foto. Tómala de frente, con el código completo y sin reflejo.');
        if (!vqTake(l)) return bad('Ese código no es de la página «VETS a QR».');
        if (I.got) bad('Va ' + Object.keys(I.got.parts).length + ' de ' + I.got.n + '. Toma la foto del siguiente código.');
    }).catch(function(e) { bad((e && e.message) || 'No se pudo abrir la foto.'); });
}

// ─── LO LEÍDO → LA UNIDAD ─────────────────────────────────────────────────────

function _vqGot(o) {
    if (navigator.vibrate) { try { navigator.vibrate([60, 60, 60]); } catch (e) {} }
    var who = (typeof authGetCurrentUserName === 'function') ? authGetCurrentUserName('') : '';
    vqRoute(o.rec, { fileName: String(o.file || 'Reporte de VETS'), size: o.size || null, sha256: String(o.sha || ''), at: new Date().toISOString(), by: who, via: 'qr', oldPage: (o.x || 0) < VETS_EXTRACT_VERSION });
}

/** Una prueba ya leída (por QR o por Excel) → la unidad que le toca. Lo que no es claro se pregunta. */
function vqRoute(rec, meta, opts) {
    var o = _vq || opts || {}, id = o.vehicleId === undefined ? null : o.vehicleId, m = vqMatch(rec, db.vehicles, id), found = { rec: rec, meta: meta, match: m };
    if (m.v && (m.do === 'abrir' || m.do === 'comparar')) { _vq = Object.assign(_vq || { mode: o.mode || '', vehicleId: id }, found); return vqUse(m.v.id); }
    if (!_vq) return vqOpen({ mode: o.mode || '', vehicleId: id, found: found });
    Object.assign(_vq, found); _vq.stage = 'quien'; _vqPaint();
}

function _vqPaintWho(body, foot, link, alt) {
    var I = _vq, m = I.match, r = I.rec, vin = r.vinEcu || r.vinFile || '', arg = function(v) { return '\'' + _fichaArg(v.id) + '\''; };
    var opt = function(v) { return '<button type="button" class="vq-opt" onclick="vqUse(' + arg(v) + ')"><b>' + _vqTail(v) + '</b> ' + escapeHtml(typeof diaName === 'function' ? diaName(_tpVehicleCfg(v)) : '') +
        '<span>' + escapeHtml(CONFIG.statusLabels[v.status] || v.status) + (vehicleTestDate(v) ? ' · probada el ' + escapeHtml(_diaDayName(vehicleTestDate(v))) : '') + '</span></button>'; };
    var h = '<p class="ifo-lead">Prueba VETS <b>#' + escapeHtml(String(r.testNumber || '—')) + '</b>' + (r.testStart ? ' del ' + escapeHtml(r.testStart.replace('T', ' ')) : '') + '<br>VIN <b>' + escapeHtml(vin || 'sin capturar en VETS') + '</b></p>';
    var again = link('vqStage(\'' + (vqTouch() ? 'camara' : 'inicio') + '\')', 'Leer otro reporte'), main = '';
    if (m.do === 'otra') {
        h += '<div class="ifo-msg is-no" role="alert">⚠️ Este reporte es de ' + _vqTail(m.v) + ', no de ' + _vqTail(_vqVeh(I.vehicleId)) + '.</div>';
        main = '<button type="button" class="btn-primary dia-l-main" onclick="vqUse(' + arg(m.v) + ')">Llevarlo a ' + _vqTail(m.v) + '</button>';
    } else if (m.do === 'ya') {
        h += '<div class="ifo-msg is-ok">✓ Esta prueba ya está adjunta a ' + _vqTail(m.v) + '. No hay nada más que hacer.</div>';
        main = '<button type="button" class="btn-primary dia-l-main" onclick="vqClose()">Entendido</button>';
    } else if (m.do === 'aprobacion') {
        h += '<div class="ifo-msg is-no">' + _vqTail(m.v) + ' ya se envió a aprobación. Su reporte se compara cuando la prueba quede cerrada.</div>';
        main = '<button type="button" class="btn-primary dia-l-main" onclick="vqClose()">Entendido</button>';
    } else if (m.do === 'elegir') {
        h += '<p class="dia-l-help">Hay más de una prueba con ese VIN. ¿De cuál es?</p>' + m.list.map(opt).join('');
    } else {
        var sin = (db.vehicles || []).filter(function(v) { return vehicleIsLive(v) && v.status !== 'pending-approval' && isEmissionsPurpose(v.purpose) && !(v.testData && v.testData.vets); });
        h += '<div class="ifo-msg is-no" role="alert">⚠️ Ninguna unidad dada de alta tiene ese VIN.</div>' +
            (sin.length ? '<p class="dia-l-help">Si en VETS se tecleó mal, elige la unidad. El siguiente paso te pide confirmar el VIN:</p>' + sin.map(opt).join('') : '<p class="dia-l-help">Da de alta la unidad y vuelve a leer el código.</p>');
        if (vin.length === 17 && typeof diaLlegadaOpen === 'function') main = '<button type="button" class="btn-secondary dia-l-second" onclick="vqClose();diaLlegadaOpen({vin:\'' + escapeHtml(vin.replace(/[^A-Z0-9]/gi, '')) + '\'})">＋ Dar de alta ese VIN</button>';
    }
    body.innerHTML = h; foot.innerHTML = main + alt([again]);
}

/** Lleva la prueba a ESA unidad: abre su pantalla y ahí la vista previa de siempre (vets.js). */
function vqUse(id) {
    var I = _vq, v = _vqVeh(id);
    if (!I || !I.rec || !v) return;
    var rec = I.rec, meta = I.meta, here = I.vehicleId == id && I.vehicleId !== null, live = vehicleIsLive(v);
    var mode = !live ? 'comparar' : here && I.mode && I.mode !== 'comparar' ? I.mode : v.status === 'ready-release' ? 'liberar' : 'operacion';
    vqClose();
    var open = function() { if (vetsBegin(mode, v.id)) vetsOnRecord(rec, meta); };
    if (here || !live) { setTimeout(open, 60); return; }
    // La unidad se abre primero: así lo que llena VETS se ve en su paso, y no en la pantalla de otra.
    if (mode === 'liberar') v7GoToVehicle(v.id, 'release-tab'); else cascadeOpenInOperation(v.id);
    var t0 = Date.now(), sel = mode === 'liberar' ? 'releaseVehSelect' : 'activeVehSelect';
    (function wait() {
        var s = document.getElementById(sel);
        if ((s && s.value === String(v.id) && activeVehicleId == v.id) || Date.now() - t0 > 3000) { setTimeout(open, 200); return; }
        setTimeout(wait, 60);
    })();
}
