// ╔══════════════════════════════════════════════════════════════════════╗
// ║  ICMS POR FOTO                                                      ║
// ║  Foto de la pantalla del ICMS → ficha de la unidad, comprobada.     ║
// ╚══════════════════════════════════════════════════════════════════════╝
// [3.42.0] El ICMS vive en la computadora del trabajo y la unidad en la tableta. El Excel obligaba a
// abrir la plataforma en los dos lados. La pantalla del ICMS trae, además de f0, f1, f2 y TM, la ENERGÍA
// del ciclo que resulta de ellos (Low, Medium, High, Extra High): con la traza del WLTC se vuelve a
// calcular y, si un dígito se leyó mal, no cuadra. Por eso una foto puede ser tan confiable como el archivo.
//
// REGLA: lo leído (o tecleado) se acepta SOLO si la energía cuadra (icmsCheck). El lector propone; la
// física decide. Nada sale del equipo: el lector corre aquí (vendor/tess) y la foto no se guarda.
//
// Todo lo de arriba de "LECTOR" es PURO y se prueba en Node (tests/icmsfoto.node.js).

// ─── LA ENERGÍA DEL CICLO ─────────────────────────────────────────────────────

// Traza del WLTC clase 3b (UN R154 Anexo B1; Reg. (UE) 2017/1151 Anexo XXI): 1 801 velocidades, una por
// segundo, en décimas de km/h y en base 62 (dos caracteres cada una).
var ICMS_WLTC_B62 =
    '000000000000000000000000020H0s1b272j3V4C4R4X4Z4e4h4y595V5u6J6f6r6z757A7B786t6R5y5a5D4g433a3N3I392y2s2s2o2X271x1w1w1w1z22' +
    '2N2T2Z2c2l2s2v2y3H3k4H4o5G5Y5j5s626D6L6N6I6D615y5v5n5h5a5W594P3Y2k2I1w1T0w0a0M000000000000000000000000000000000000000000' +
    '000000000000000000000000000000000000020J0z1t2e333D3M3g464T4i4o4k4O3e2n291w222H2m3F3m474S4l515B5M5g6068625f504N45434B4U4i' +
    '4m4l4i4Z4D3o3O332l2X2L2D25211y1w1w1w1w21262G2Q2f343Q3q4L4m5A5g636K6X6i6x7G7b7u8A8M8V8Z8d8g8k8q8v90949797948r8X8E827w7o7Z' +
    '796h6N5y5a5D4g433a3N3I392y2s2s2o2X2L2U2t3K3k494d5F5p6I6a6v7A7P7Q7M7J736a685Y4z473S3G3h4I4s5V626Z767d7w827w7l7d7Y7X7Y7b7d' +
    '7d7b7W7O7E6z6k6a6V6T6P6K6D625o5Y5K574q4W4D4841413v3r3r3o3l3J2p2j2h2Z2W2Q2L2J2L2U2s3P3t4245474G4I4N4T4X4Y4X4W4V4V4X4Y4W4L' +
    '423k3X3P3L3L3M3Q3Z3n3v3x3q3R2r2K1v1e1R1I1A0z0n0b0N09000000000000050L0m1L1z2g3N3u4848413l3U3G312k2T2I2F2G2I2L2P2Z2o313532' +
    '2q2g2c2e2m353e4Q565O5P5I5953514w4i4J3i2w251F0c0D020000000000000000000000000000000000000000000000000000000000000000000000' +
    '0000000000000000000000000000000000000000000000000000000000000000050P141u2i3J3X3X3R3H362s2V1v1E0e0K0A000000020C0W0q1K2632' +
    '3j3x3x3v3o3b3F2z2m2d2U2N2J2D292727292E2L2f2k2k2k2U1d0m000000000000000000000000000000000000000000000000000000000000000000' +
    '000A0L0m1T2I3C474v5c6G6v7U7n7r7p7o7m7i7a7P7F7A797B7H7N7Q7Q7Q7R7X7h7t878K8U8Y8Y8X8V8U8Z8l8u8x9195999B9A928k8P857c6y6K5t5X' +
    '504C3L2U271w212G343k4W5A5U5o686S6V6X6I5l584N3g3P33333R3r4B4a4t4z51585H5M5E4Z4A3j3W3Q3O3O3N3D2t2R241w282l3P3W3Q2z2F1w1w26' +
    '2a2z3K3d3s4I4p5c666U6i6l6m6o6q6t6x7376777J7U7c7d7e7e7f7j7q7y8282817x7p7g7T736L5V4g3p2y2J1w242a353c484r5h6R7B7f8D8j959N9e' +
    '9rA1A8ADAGAKARAWAXAXAYAbAeAaAF9d8o7x7F6p6g6f6n7D7o8I8V8Y8T8H817e736P5j514F3X2u2k2u3S404V4y5K5f5z6H6g767T7h7m7r7x82868D8M' +
    '8T8b8n8z979A9C9E9J9T9h9r9xA3A9ADAEAFAPAcAmAsB6BTBfBkBqC2CGCMCLCICECAC4BvBjBVBMBIBIB8AyAyAyAzB2B4B5B3AzArAgASAGA6A19z9z9y' +
    '9v9p9d8o7x7F6p6g6f6n7D7o8I8V8i9C9N9Y9W9X9b9lA3AJAVALA7A09t9p9l9i9e9a9S9H98928x8s8m8j8i8h8h8i8k8s9094938t8V7o6x665F4O434C' +
    '4j5a6W7J7u8F8P8Q8P8L8D7w7P6Y5h4q3z372a281j1Q1A0t0W0B00000000000000000000000000000000000000000000000000000000000000000000' +
    '00000000000000080a1O2M3E3w4Y575e646P6h727Q7o898N8U8W8X8Z8b8Z8R8B7s7V746V5o4x463O2h2A1w1x242W3D3m3y444G4e585h6N7B7x8b969V' +
    '9sA6AAA59p9Z9S9S9T9U9U9U9X9h9xAAAHAJAFA39j9V9Q9U9iA3AJAPAOAFA09s9tA6AXAyBCBFBBAzAnAgAbATAC9j90897I6T5q5J4o4I3i382d2M2I2J' +
    '2M2R2e353d3w403f2o2E1w1w1w2F2r3g4P525g6M6r7K7m878U8n989P9g9vABANAbApB1BFBOBYBiBrByC5CCCJCRCZCfCkCrCxD4DADIDNDSDWDaDfDkDo' +
    'DvE0E6ECEFEJEMEPEUEYEcEgEjEmEpEsEyF1F3F5F7F9FAFBFDFEFGFHFIFKFLFNFOFQFRFSFUFVFXFYFaFcFeFgFhFiFiFiFiFhFhFhFhFgFfFeFdFbFYFV' +
    'FRFPFNFMFKFJFHFFFEFEFDFDFBF9F4EyEqEjEcEWEPEJEDE6DzDsDlDfDZDTDNDHDBD5CzCtCoClCiCfCcCZCWCTCQCNCGCGCGCFCFCECDCBC8C6C3BxBtBp' +
    'BrBwC5CHCXCmCxD2D4D4D4D4D4D3D0CxCuCtCsCsCsCtCuCyD2D6D9DADAD8D1CqCcCOC9BuBdBKB0AfAI9w9i9e9k9yA6A79z9g9Q9K9K9K9F948l8C7L6U' +
    '5d4m4P4j5J5k5v646M6r7V868W8l8r8r8p8j8a8P8B7v7e7I6k5t524S4L4P4R4Q4N4J4K4Y515c6C6b6j6b6B5h5X5a5r6N6k6r6l6T5u534C3K353B3P3Y' +
    '3Z3S3A2x2u2x2z2t2Q1b0k0C0000000000000000000000000000000000000000000000000000000M0i111H1U1g1r252N2k3C3j4J4v5V636Y6z7N7h7x' +
    '898H8P8V8c8i8n8s8y959E9R9iA3ARApBABPBbBjBqBuBxBwBsBhBQB4AgAKA29p9i9g9k9uACAaB2BYC5CeDCDhE6EMEWEcEgElEqExF4FCFJFRFaFlFxGC' +
    'GSGiGyHEHVHmI3ILIbIqJ4JHJTJeJmJsJwJxJwJtJqJlJhJbJUJMJDJ3ItIkIdIXITIPINILIHIDI6HyHpHfHVHNHHHCHAH8H8H8HAHBHEHIHOHVHeHpI1IE' +
    'IPIZIhInIpIoIkIaIMI4HlHTHGH7H4H3H3H2GzGvGqGmGkGlGqGxH7HIHVHjHxIBINIYIiIqIyJ6JEJMJUJcJjJrJyK4KAKEKIKLKOKQKRKSKTKTKTKSKQKN' +
    'KKKHKGKGKIKMKQKUKYKaKcKdKeKfKgKhKiKjKkKkKjKhKfKdKaKYKWKUKTKSKRKSKTKVKYKbKfKjKoKtKzL4L8LALBLAL5KwKiKPK1JcJCInIPI2HfHHGuGX' +
    'GCFuFgFTFIF8EyEoEgEYESENEIEDE8E3DyDtDnDiDcDWDQDKDED7CyClCUC7BfB9AdA79d9C8o8Q817Y716R5s5M4v4Z4F3w3d3J2w2V1z1P0q0000000000' +
    '00';
var ICMS_WLTC_PHASES = [589, 1022, 1477, 1800];           // último segundo de cada fase
var ICMS_WLTC_KM = [3.095, 4.756, 7.162, 8.254];          // distancia de cada fase, km
var ICMS_PHASES = ['low', 'mid', 'high', 'xhigh'];
var ICMS_PHASE_NAMES = { low: 'Low', mid: 'Medium', high: 'High', xhigh: 'Extra High', comb: 'Combined' };

var _icmsTrace = null;
function icmsWltcTrace() {
    if (_icmsTrace) return _icmsTrace;
    var A = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz', out = [];
    for (var i = 0; i < ICMS_WLTC_B62.length; i += 2) out.push((A.indexOf(ICMS_WLTC_B62[i]) * 62 + A.indexOf(ICMS_WLTC_B62[i + 1])) / 10);
    return (_icmsTrace = out);
}

/**
 * Energía demandada en el WLTC, kJ. PURA. UN R154 Anexo B7 §5: por segundo, F = f0 + f1·v + f2·v² + 1.03·TM·a,
 * y solo suma cuando F > 0. → {low, mid, high, xhigh, comb}
 */
function icmsCycleEnergy(f0, f1, f2, tm) {
    var v = icmsWltcTrace(), e = [0, 0, 0, 0], p = 0;
    for (var i = 1; i < v.length; i++) {
        if (i > ICMS_WLTC_PHASES[p]) p++;
        var s = v[i] + v[i - 1], vm = s / 2, F = f0 + f1 * vm + f2 * vm * vm + 1.03 * tm * (v[i] - v[i - 1]) / 3.6;
        if (F > 0) e[p] += F * s / 7.2;
    }
    e = e.map(function(x) { return x / 1000; });
    return { low: e[0], mid: e[1], high: e[2], xhigh: e[3], comb: e[0] + e[1] + e[2] + e[3] };
}

// ─── LA COMPROBACIÓN ──────────────────────────────────────────────────────────

var ICMS_F_RANGE = { f0: [20, 400], f1: [-3, 5], f2: [0.01, 0.09], tm: [800, 4000] };

/** Cuántos decimales trae un número como se escribió ('0.036' → 3). PURA. */
function _icmsDecimals(x) { var m = /\.(\d+)$/.exec(String(x == null ? '' : x).trim()); return m ? m[1].length : 0; }
function _icmsN(x) { if (x === null || x === undefined || String(x).trim() === '') return null; var n = Number(String(x).replace(/,(?=\d{3}(\D|$))/g, '')); return isFinite(n) ? n : null; }

/** Lo que se mueve la energía de cada fase por unidad de cada dato, y el margen que deja su redondeo. PURA. */
function _icmsSlopes(f0, f1, f2, tm, base) {
    var d = function(e, h) { var o = {}; ICMS_PHASES.concat('comb').forEach(function(p) { o[p] = (e[p] - base[p]) / h; }); return o; };
    return { f0: d(icmsCycleEnergy(f0 + 1, f1, f2, tm), 1), f1: d(icmsCycleEnergy(f0, f1 + 0.01, f2, tm), 0.01),
             f2: d(icmsCycleEnergy(f0, f1, f2 + 0.0001, tm), 0.0001), tm: d(icmsCycleEnergy(f0, f1, f2, tm + 10), 10) };
}

/**
 * LA comprobación de f0, f1, f2 y TM contra la energía del ciclo que da el propio ICMS. PURA.
 * r = {f0, f1, f2, tm, e:{low, mid, high, xhigh, comb}} (números o texto como se leyó).
 * → {state:'ok'|'falta'|'no', f2, f2Solved, res:{fase: kJ}, tol:{fase: kJ}, missing:[]}
 *
 * El margen es solo el redondeo de lo que muestra la pantalla (≈ 1.5 a 2 kJ por fase). f2 a veces sale con
 * menos decimales que en el Excel: si con lo leído no cuadra pero sí con un f2 que redondea a lo leído, ése
 * es el valor completo (`f2Solved`).
 */
function icmsEnergyCheck(r) {
    var out = { state: 'falta', f2: null, f2Solved: false, res: {}, tol: {}, missing: [] }, e = (r && r.e) || {}, x = {};
    ['f0', 'f1', 'f2', 'tm'].forEach(function(k) { x[k] = _icmsN(r && r[k]); if (x[k] === null) out.missing.push(k); });
    var E = {}, got = [];
    ICMS_PHASES.concat('comb').forEach(function(p) { var n = _icmsN(e[p]); if (n !== null) { E[p] = n; got.push(p); } });
    // Con el combinado, una fase sin leer se conoce por diferencia: hacen falta 4 de los 5.
    if (got.length < 4) ICMS_PHASES.concat('comb').forEach(function(p) { if (E[p] === undefined) out.missing.push(p); });
    if (out.missing.length) return out;
    var bad = Object.keys(ICMS_F_RANGE).some(function(k) { return x[k] < ICMS_F_RANGE[k][0] || x[k] > ICMS_F_RANGE[k][1]; });
    if (bad) { out.state = 'no'; return out; }
    var b = icmsCycleEnergy(x.f0, x.f1, x.f2, x.tm), s = _icmsSlopes(x.f0, x.f1, x.f2, x.tm, b);
    var half = function(k) { return 0.5 * Math.pow(10, -_icmsDecimals(r[k])); };
    got.forEach(function(p) { out.tol[p] = 1.1 + Math.abs(s.f0[p]) * 0.05 + Math.abs(s.f1[p]) * 0.0005 + Math.abs(s.tm[p]) * 0.5; });
    // f2 que mejor explica las energías, dentro de lo que redondea a lo leído.
    var num = 0, den = 0;
    got.forEach(function(p) { var w = 1 / (out.tol[p] * out.tol[p]); num += w * s.f2[p] * (E[p] - b[p]); den += w * s.f2[p] * s.f2[p]; });
    var h2 = Math.max(half('f2'), 0.000005), step = Math.max(-h2, Math.min(h2, num / den));
    var useSolved = Math.abs(step) > 0.00003, f2 = useSolved ? Math.round((x.f2 + step) * 100000) / 100000 : x.f2;
    var c = useSolved ? icmsCycleEnergy(x.f0, x.f1, f2, x.tm) : b;
    var ok = true;
    got.forEach(function(p) { out.res[p] = Math.round((c[p] - E[p]) * 100) / 100; if (Math.abs(c[p] - E[p]) > out.tol[p]) ok = false; });
    out.f2 = f2; out.f2Solved = useSolved;
    out.state = ok ? 'ok' : 'no';
    return out;
}

/**
 * Cuando no cuadra: ¿qué dato, cambiado él solo, hace que todo cuadre? PURA. → [{key, value}]
 * Es una sugerencia para comparar contra la foto, no una corrección automática.
 */
function icmsSuggest(r) {
    var x = {}, out = [], e = (r && r.e) || {};
    ['f0', 'f1', 'f2', 'tm'].forEach(function(k) { x[k] = _icmsN(r[k]); });
    var have = ['f0', 'f1', 'f2', 'tm'].filter(function(k) { return x[k] !== null; });
    if (have.length < 3) return out;
    var dec = { f0: 1, f1: 3, f2: Math.max(3, _icmsDecimals(r.f2)), tm: 0 }, mid = { f0: 120, f1: 0.1, f2: 0.034, tm: 1600 };
    ['f0', 'f1', 'f2', 'tm'].forEach(function(k) {
        if (have.length === 3 && x[k] !== null) return;      // falta uno: solo ése se puede despejar
        var got = ICMS_PHASES.concat('comb').filter(function(p) { return _icmsN(e[p]) !== null; });
        if (got.length < 4) return;
        var y = Object.assign({}, x), step = { f0: 1, f1: 0.01, f2: 0.0001, tm: 10 };
        y[k] = mid[k];
        // f2 redondeado en la pantalla: se despeja junto con el dato dudoso, o su redondeo se cargaría a ése.
        var free = k !== 'f2' && dec.f2 < 5 ? [k, 'f2'] : [k];
        var f = function(z) { return icmsCycleEnergy(z.f0, z.f1, z.f2, z.tm); };
        for (var it = 0; it < 5; it++) {                  // casi lineal: converge en 2 o 3 vueltas
            var a = f(y), J = free.map(function(q) { var z = Object.assign({}, y); z[q] += step[q]; var b = f(z); return got.map(function(p) { return (b[p] - a[p]) / step[q]; }); });
            var R = got.map(function(p) { return _icmsN(e[p]) - a[p]; }), dot = function(u, w) { return u.reduce(function(t, n, i) { return t + n * w[i]; }, 0); };
            if (free.length === 1) y[k] += dot(J[0], R) / dot(J[0], J[0]);
            else {
                var A = dot(J[0], J[0]), B = dot(J[0], J[1]), D = dot(J[1], J[1]), P = dot(J[0], R), Q = dot(J[1], R), det = A * D - B * B;
                if (!det) return;
                y[k] += (P * D - Q * B) / det; y.f2 += (A * Q - B * P) / det;
            }
        }
        var v = y[k];
        var txt = v.toFixed(k === 'f2' ? 5 : dec[k]);
        if (k === 'f2' && dec.f2 === 3 && Math.abs(Number(v.toFixed(3)) - v) < 0.00003) txt = v.toFixed(3);
        var t = Object.assign({}, r); t[k] = txt;
        if (icmsEnergyCheck(t).state === 'ok' && Number(txt) !== x[k]) out.push({ key: k, value: txt });
    });
    // Una energía mal leída: los cuatro datos cuadran con las demás.
    ICMS_PHASES.concat('comb').forEach(function(p) {
        if (_icmsN(e[p]) === null) return;
        var t = Object.assign({}, r, { e: Object.assign({}, e) }); t.e[p] = null;
        var c = icmsEnergyCheck(t);
        if (c.state === 'ok') out.push({ key: 'e.' + p, value: String(Math.round(icmsCycleEnergy(x.f0, x.f1, c.f2, x.tm)[p])) });
    });
    return out;
}

/** MR = 3 % de (CVW + 100 kg): la masa en orden de marcha (CVW + 75) más 25, UN R154 Anexo B4. PURA. → true/false, o null sin datos. */
function icmsMrCheck(mr, cvw) {
    var m = _icmsN(mr), c = _icmsN(cvw);
    if (m === null || c === null) return null;
    return Math.abs(m - 0.03 * (c + 100)) <= 0.11;
}

/** El CO₂ combinado es el promedio de las fases, ponderado por distancia. PURA. → true/false, o null si falta algo. */
function icmsCo2Check(co2) {
    var c = co2 || {}, sum = 0, km = 0, comb = _icmsN(c.comb);
    if (comb === null) return null;
    for (var i = 0; i < 4; i++) { var n = _icmsN(c[ICMS_PHASES[i]]); if (n === null) return null; sum += n * ICMS_WLTC_KM[i]; km += ICMS_WLTC_KM[i]; }
    return Math.abs(sum / km - comb) <= 1.05;
}

// Formas fijas: L = letra, D = dígito. El lector confunde O/0, I/1, S/5…: la posición dice cuál es.
var ICMS_SHAPES = { workOrder: 'LDDDDLDDDLDDL', variant: 'LDLDD', version: 'LDDLDD' };   // E2607B021C31A · C5P21 · D62A11
/** Texto leído → valor con su forma, o ''. PURA. */
function icmsShape(kind, txt) {
    var shape = ICMS_SHAPES[kind], s = String(txt || '').toUpperCase().replace(/\u00a3/g, 'E').replace(/[^A-Z0-9]/g, '');
    if (kind === 'version') s = s.replace(/[NM]$/, '11');      // «11» pegado se lee «N» o «M»
    var toD = { O: '0', Q: '0', D: '0', U: '0', I: '1', L: '1', T: '1', Z: '2', S: '5', G: '6', B: '8' }, toL = { '0': 'O', '1': 'I', '2': 'Z', '5': 'S', '6': 'G', '8': 'B', '4': 'A' };
    for (var i = 0; i + shape.length <= s.length; i++) {
        var out = '', fixes = 0;
        for (var k = 0; k < shape.length; k++) {
            var ch = s[i + k], isD = /\d/.test(ch);
            if (shape[k] === 'D' && !isD) { ch = toD[ch]; fixes++; }
            else if (shape[k] === 'L' && isD) { ch = toL[ch]; fixes++; }
            if (!ch) break;
            out += ch;
        }
        // En una Work Order, los cuatro dígitos son año y mes (2611): descarta un empate corrido.
        if (out.length === shape.length && fixes <= (kind === 'workOrder' ? 3 : 2) && (kind !== 'workOrder' || /^[A-Z]2\d[01]\d/.test(out))) return out;
    }
    return '';
}

/** Lo que el lector vio en una celda → valores posibles, ya con su punto decimal. PURA. */
function icmsCellValues(key, txt) {
    var s = String(txt || '').replace(/\s+/g, '').replace(/[Oo]/g, '0').replace(/[Il|]/g, '1').replace(/^[.,]+|[.,]+$/g, ''), d = s.replace(/\D/g, ''), out = [];
    if (!d) return out;
    var put = function(v) { if (v !== null && out.indexOf(v) < 0) out.push(v); };
    if (key === 'f0' || key === 'mr') {           // 175.7 · 46.5 — siempre un decimal
        if (d.length >= 3 && d.length <= 4) put(d.slice(0, -1) + '.' + d.slice(-1));
        else if (d.length === 2 && key === 'mr') put(d + '.0');
    } else if (key === 'fc') {                    // 7.1 · 10.4
        if (d.length === 2 || d.length === 3) put(d.slice(0, -1) + '.' + d.slice(-1));
    } else if (key === 'f1' || key === 'f2') {    // 0.029 · 0.03331
        var z = d.replace(/^0+/, ''), q = /^\d*[.,](\d+)$/.exec(s);
        if (q) put('0.' + q[1]);
        if (/^0/.test(d) && d.length >= 4) put('0.' + d.slice(1));
        else if (!q && z && d.length === 3) put('0.' + d);
    } else {                                       // enteros con separador de miles
        put(String(Number(d)));
    }
    return out;
}

/**
 * De todas las lecturas de cada celda, la combinación que la física confirma. PURA.
 * cands = {f0:[…], f1:[…], f2:[…], tm:[…], low:[…], mid:[…], high:[…], xhigh:[…], comb:[…]} en orden de preferencia.
 * → {rec:{f0,f1,f2,tm,e}, check}. Si ninguna cuadra, la preferida de cada una (y su comprobación, que dirá que no).
 */
function icmsPick(cands) {
    var c = function(k) { return (cands[k] || []).slice(0, 4); }, first = function(k) { return c(k).length ? c(k)[0] : ''; };
    var E = function(p) { return c(p).length ? c(p) : ['']; }, best = null;
    var energies = [], K = ICMS_PHASES.concat('comb');
    // Con todas las energías y, si no, soltando una: sirven para comprobar, y con 4 de 5 alcanza.
    [''].concat(K).forEach(function(drop) {
        var L = K.map(function(p) { return p === drop ? [''] : E(p); });
        (function walk(i, cur) {
            if (energies.length >= 60) return;
            if (i === 5) {
                var n = cur.slice(0, 4).map(_icmsN), T = _icmsN(cur[4]);
                // Las fases y el combinado se comprueban entre sí: descarta casi todas las lecturas malas sin calcular nada.
                if (n.indexOf(null) < 0 && T !== null && Math.abs(n[0] + n[1] + n[2] + n[3] - T) > 4) return;
                if (n.concat(T).filter(function(x) { return x !== null; }).length < 4) return;
                energies.push({ low: cur[0], mid: cur[1], high: cur[2], xhigh: cur[3], comb: cur[4] });
                return;
            }
            L[i].forEach(function(v) { walk(i + 1, cur.concat(v)); });
        })(0, []);
    });
    if (!energies.length) energies.push({ low: first('low'), mid: first('mid'), high: first('high'), xhigh: first('xhigh'), comb: first('comb') });
    var tries = 0;
    energies.some(function(e) { return c('f0').some(function(f0) { return c('f1').some(function(f1) { return c('f2').some(function(f2) { return c('tm').some(function(tm) {
        if (++tries > 1500) return true;
        var r = { f0: f0, f1: f1, f2: f2, tm: tm, e: e }, k = icmsEnergyCheck(r);
        if (k.state === 'ok') { best = { rec: r, check: k }; return true; }
        return false;
    }); }); }); }); });
    if (best) return best;
    var r0 = { f0: first('f0'), f1: first('f1'), f2: first('f2'), tm: first('tm'), e: { low: first('low'), mid: first('mid'), high: first('high'), xhigh: first('xhigh'), comb: first('comb') } };
    return { rec: r0, check: icmsEnergyCheck(r0) };
}

/**
 * Votos de todas las fotos → la ficha propuesta. PURA. votes = {clave: {valor: votos}}.
 * → {rec:{clave: texto}, doubt:{workOrder:[opciones]}}
 */
function icmsResolveCells(votes) {
    var list = function(k) { var o = votes[k] || {}; return Object.keys(o).sort(function(a, b) { return o[b] - o[a]; }); }, top = function(k) { return list(k)[0] || ''; };
    var rec = {}, doubt = {}, c = { f0: list('f0'), f1: list('f1'), f2: list('f2'), tm: list('tm') };
    ICMS_PHASES.concat('comb').forEach(function(p) { c[p] = list('e.' + p); });
    var best = icmsPick(c).rec;
    ['f0', 'f1', 'f2', 'tm'].forEach(function(k) { rec[k] = best[k] || ''; });
    ICMS_PHASES.concat('comb').forEach(function(p) { rec['e.' + p] = best.e[p] || ''; });
    rec.mr = top('mr'); rec.cvw = top('cvw');
    list('mr').some(function(m) { return list('cvw').some(function(w) { if (!icmsMrCheck(m, w)) return false; rec.mr = m; rec.cvw = w; return true; }); });
    var P = ICMS_PHASES.map(function(p) { return list('co2.' + p).slice(0, 3); }).concat([list('co2.comb').slice(0, 3)]), got = P.map(function(l) { return l[0] || ''; });
    if (P.every(function(l) { return l.length; })) {
        (function walk(i, cur) {
            if (i === 5) { if (!icmsCo2Check({ low: cur[0], mid: cur[1], high: cur[2], xhigh: cur[3], comb: cur[4] })) return false; got = cur; return true; }
            return P[i].some(function(v) { return walk(i + 1, cur.concat(v)); });
        })(0, []);
    }
    ICMS_PHASES.concat('comb').forEach(function(p, i) { rec['co2.' + p] = got[i]; });
    rec['fc.comb'] = top('fc.comb');
    rec.workOrder = top('wo'); rec.variant = top('variant'); rec.version = top('version'); rec.ocn = top('ocn');
    var wo = list('wo');
    if (wo.length > 1 && votes.wo[wo[1]] > 0.25 * votes.wo[wo[0]]) doubt.workOrder = wo.slice(0, 3);
    return { rec: rec, doubt: doubt };
}

function _icmsGroup(rec, pre) { var o = {}; ICMS_PHASES.concat('comb').forEach(function(p) { o[p] = rec[pre + '.' + p]; }); return o; }

/**
 * LA decisión de si lo leído o tecleado se puede usar. PURA.
 * → {dyno, mr, co2, wo: {state:'ok'|'falta'|'no', text}, check, suggest:[…], ready, why, withCo2}
 */
function icmsReview(rec, doubt) {
    var chk = icmsEnergyCheck({ f0: rec.f0, f1: rec.f1, f2: rec.f2, tm: rec.tm, e: _icmsGroup(rec, 'e') });
    var name = function(k) { return ICMS_PHASE_NAMES[k] || { f0: 'f0', f1: 'f1', f2: 'f2', tm: 'TM' }[k]; }, out = { check: chk, suggest: [] };
    var calc = chk.state === 'ok' ? icmsCycleEnergy(_icmsN(rec.f0), _icmsN(rec.f1), chk.f2, _icmsN(rec.tm)) : null, shown = _icmsN(rec['e.comb']);
    out.dyno = chk.state === 'ok' ? { state: 'ok', text: 'La energía del ciclo calculada con estos números es la que muestra el ICMS' + (shown !== null ? ' (' + Math.round(calc.comb).toLocaleString('en-US') + ' contra ' + shown.toLocaleString('en-US') + ' kJ)' : '') + '.' }
        : chk.state === 'falta' ? { state: 'falta', text: 'Falta ' + chk.missing.map(name).join(', ') + '.' }
        : { state: 'no', text: 'Con estos números la energía del ciclo no es la que muestra el ICMS: hay un dígito distinto. Compáralos con la foto.' };
    if (chk.state === 'no' || (chk.state === 'falta' && chk.missing.length === 1 && ICMS_F_RANGE[chk.missing[0]])) out.suggest = icmsSuggest({ f0: rec.f0, f1: rec.f1, f2: rec.f2, tm: rec.tm, e: _icmsGroup(rec, 'e') });
    var mr = icmsMrCheck(rec.mr, rec.cvw), c2 = _icmsGroup(rec, 'co2'), co2 = icmsCo2Check(c2), some = Object.keys(c2).some(function(k) { return _icmsN(c2[k]) !== null; });
    out.mr = mr === true ? { state: 'ok', text: 'MR es 3 % de (CVW + 100).' } : mr === null ? { state: 'falta', text: 'Falta ' + (_icmsN(rec.mr) === null ? 'MR' : 'CVW, que comprueba MR') + '.' }
        : { state: 'no', text: 'MR debe ser 3 % de (CVW + 100): con ' + rec.cvw + ' sale ' + (0.03 * (_icmsN(rec.cvw) + 100)).toFixed(1) + '.' };
    out.co2 = co2 === true ? { state: 'ok', text: 'El combinado es el promedio de las fases por distancia.' } : co2 === false ? { state: 'no', text: 'El CO₂ combinado no es el promedio de sus fases: hay un dígito distinto.' }
        : { state: 'falta', text: some ? 'Faltan fases del CO₂ para comprobar el combinado.' : 'Falta el CO₂ declarado: está en la pestaña «WLTP - ICE/HEV».' };
    var wo = String(rec.workOrder || '').trim();
    out.wo = !wo ? { state: 'falta', text: 'Falta la Work Order.' } : doubt && doubt.workOrder ? { state: 'no', text: 'El lector dudó en la Work Order. Elige la que dice la foto.' }
        : icmsShape('workOrder', wo) === wo.toUpperCase() ? { state: 'ok', text: '' } : { state: 'raro', text: 'La Work Order no tiene la forma de siempre (E2607B021C31A). Revísala.' };
    var stop = [out.dyno, out.mr, out.wo].filter(function(x) { return x.state === 'falta' || x.state === 'no'; })[0];
    // El CO₂ puede llegar después (no hace falta para probar); a medias o sin cuadrar, no entra.
    if (!stop && (out.co2.state === 'no' || (out.co2.state === 'falta' && some))) stop = out.co2;
    out.ready = !stop; out.why = stop ? stop.text : ''; out.withCo2 = out.co2.state === 'ok';
    return out;
}

/**
 * Lo revisado → registro del ICMS (la misma forma que da el Excel). PURA. `cat` = esa Work Order en el catálogo:
 * si ya se cargó con su Excel y es la misma, manda el Excel (trae más decimales y el MC code).
 */
function icmsRowFromRec(rec, via, cat) {
    var chk = icmsEnergyCheck({ f0: rec.f0, f1: rec.f1, f2: rec.f2, tm: rec.tm, e: _icmsGroup(rec, 'e') });
    if (chk.state !== 'ok') return null;
    var num = function(g) { var o = {}; Object.keys(g).forEach(function(k) { var n = _icmsN(g[k]); if (n !== null) o[k] = n; }); return o; };
    var photo = { via: via, e: num(_icmsGroup(rec, 'e')), cvw: _icmsN(rec.cvw) }, c2 = num(_icmsGroup(rec, 'co2'));
    if (Object.keys(c2).length) photo.co2 = c2;
    if (chk.f2Solved) photo.f2Screen = _icmsN(rec.f2);
    var row = { mcCode: '', workOrder: String(rec.workOrder || '').trim().toUpperCase(), ocn: rec.ocn || '', wvta: '', variant: rec.variant || '', version: rec.version || '',
        f0: _icmsN(rec.f0), f1: _icmsN(rec.f1), f2: chk.f2, tm: _icmsN(rec.tm), mr: _icmsN(rec.mr), co2Combined: _icmsN(rec['co2.comb']), fcCombined: _icmsN(rec['fc.comb']), photo: photo };
    if (cat && !cat.photo && cat.f0 === row.f0 && cat.f1 === row.f1 && cat.tm === row.tm && cat.f2 != null && Math.abs(cat.f2 - row.f2) <= 0.0001) {
        ['mcCode', 'ocn', 'wvta', 'variant', 'version', 'f2', 'mr', 'co2Combined', 'fcCombined'].forEach(function(k) { if (cat[k] != null && cat[k] !== '') row[k] = cat[k]; });
    }
    return row;
}

/**
 * ¿Dos fotos pueden ser de la misma Work Order? Iguales, o distintas solo en un 0/1 (lo que el lector confunde, y
 * entonces lo elige una persona). Cualquier otra diferencia es OTRA unidad: dos Work Order seguidas cambian en un
 * solo dígito. PURA.
 */
function icmsSameWo(a, b) {
    if (!a || !b || a === b) return true;
    if (a.length !== b.length) return false;
    var d = a.split('').filter(function(c, i) { return c !== b.charAt(i); }), e = b.split('').filter(function(c, i) { return c !== a.charAt(i); });
    return d.length === 1 && /[01]/.test(d[0]) && /[01]/.test(e[0]);
}

/** Lo que una ficha ya comprobada aporta para seguir (falta su CO₂): los mismos campos de la pantalla, o null. PURA. */
function icmsRecFromFicha(h) {
    var p = h && h.photo; if (!p || !p.e) return null;
    var r = icmsResolveCells({}).rec, put = function(k, v) { if (v != null && v !== '') r[k] = String(v); };
    ['f0', 'f1', 'tm', 'mr', 'workOrder', 'variant', 'version', 'ocn'].forEach(function(k) { put(k, h[k]); });
    put('f2', p.f2Screen != null ? p.f2Screen : h.f2); put('cvw', p.cvw); put('fc.comb', h.fcCombined);
    ICMS_PHASES.concat('comb').forEach(function(k) { put('e.' + k, p.e[k]); put('co2.' + k, (p.co2 || {})[k]); });
    return r;
}

/** ¿Alguna palabra de la foto termina con el VIN de la unidad? (si la foto alcanzó la búsqueda del ICMS). PURA. */
function icmsVinSeen(tokens, vin) {
    var f = function(s) { return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/[OQ]/g, '0').replace(/[IL]/g, '1'); }, tail = f(vin).slice(-6);
    return tail.length === 6 && (tokens || []).some(function(t) { var x = f(t); return x.length <= 18 && x.slice(-6) === tail; });
}

// ─── ENDEREZAR LA PANTALLA (PURO) ─────────────────────────────────────────────

// Dónde está cada letrero de la pantalla del ICMS, en unidades propias (un renglón de abajo = 80). Salió de
// medir dos fotos reales: el mismo molde explica las dos con menos de 1 % de error. Un letrero repetido
// (Low, High…) lista todos sus lugares y el ajuste decide cuál es.
var ICMS_ANCHORS = {
    certification: [[340, -816]], base: [[397, -815]], info: [[448, -819]], work: [[270, -744]], order: [[336, -745]], ocn: [[580, -752]], wvta: [[692, -753]],
    variant: [[871, -757]], version: [[980, -762]], cd: [[1364, -768]], af: [[1461, -768]], mr: [[1648, -770]], option: [[1840, -768]], view: [[1810, -246]],
    coefficient: [[299, -68]], resistance: [[515, -67]], cycle: [[1232, -67]], fuel: [[1145, -72]], consumption: [[1246, -72]], emission: [[361, -73]],
    f0: [[417, 0]], f1: [[417, 80]], f2: [[417, 160]], tm: [[417, 240]],
    low: [[1303, 0], [437, -5]], medium: [[1302, 80], [441, 76]], high: [[1303, 160], [1330, 240], [1330, 400], [440, 155], [467, 236]],
    extra: [[1276, 240], [1276, 400], [417, 234]], combined: [[1301, 320], [443, 313]]
};
// Celdas que se leen: [x0, x1, y]. El alto es ±23 (adentro del recuadro); a lo ancho sobra tantito, y la raya
// vertical del recuadro se borra al emparejar el fondo por columna.
var ICMS_CELLS = {
    coef: { f0: [760, 1026, 0], f1: [760, 1026, 80], f2: [760, 1026, 160], tm: [760, 1026, 240] },
    energy: { low: [1720, 1930, 0], mid: [1720, 1930, 80], high: [1720, 1930, 160], xhigh: [1720, 1930, 240], comb: [1720, 1930, 320] },
    co2: { low: [820, 1026, 0], mid: [820, 1026, 80], high: [820, 1026, 160], xhigh: [820, 1026, 240], comb: [820, 1026, 320] },
    fc: { comb: [1760, 1930, 320] },
    base: { wo: [212, 428, -673], ocn: [545, 622, -679], variant: [826, 924, -683], version: [928, 1034, -685], cvw: [1508, 1602, -692], mr: [1604, 1700, -694] }
};

function _icmsSolve(A, b) {
    var n = b.length, i, r, c;
    for (i = 0; i < n; i++) {
        var p = i; for (r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
        if (Math.abs(A[p][i]) < 1e-12) return null;
        var t = A[i]; A[i] = A[p]; A[p] = t; t = b[i]; b[i] = b[p]; b[p] = t;
        for (r = 0; r < n; r++) if (r !== i) { var f = A[r][i] / A[i][i]; for (c = i; c < n; c++) A[r][c] -= f * A[i][c]; b[r] -= f * b[i]; }
    }
    return b.map(function(x, k) { return x / A[k][k]; });
}
/** Perspectiva (homografía) por mínimos cuadrados. pairs = [[x, y, X, Y]]. PURA. → [8 coeficientes] o null. */
function icmsHomography(pairs) {
    if (pairs.length < 4) return null;
    var A = [], b = [], i, j, S = 1000;
    for (i = 0; i < 8; i++) { A.push([0, 0, 0, 0, 0, 0, 0, 0]); b.push(0); }
    var add = function(row, y) { for (i = 0; i < 8; i++) { for (j = 0; j < 8; j++) A[i][j] += row[i] * row[j]; b[i] += row[i] * y; } };
    pairs.forEach(function(q) { var x = q[0] / S, y = q[1] / S, X = q[2] / S, Y = q[3] / S; add([x, y, 1, 0, 0, 0, -x * X, -y * X], X); add([0, 0, 0, x, y, 1, -x * Y, -y * Y], Y); });
    return _icmsSolve(A, b);
}
function icmsProject(h, x, y) { x /= 1000; y /= 1000; var w = h[6] * x + h[7] * y + 1; return [(h[0] * x + h[1] * y + h[2]) / w * 1000, (h[3] * x + h[4] * y + h[5]) / w * 1000]; }

/**
 * Palabras leídas → perspectiva de la pantalla. PURA y determinista. words = [{text, x, y}] (centro).
 * Prueba grupos de cuatro letreros y se queda con el ajuste que explica más. → {toImage, inliers, total} o null.
 * toImage va del molde a la foto (es lo que hace falta para recortar).
 */
function icmsFitScreen(words) {
    var C = [];
    (words || []).forEach(function(w, i) {
        var k = String(w.text || '').toLowerCase().replace(/[^a-z0-9]/g, '').replace(/^fo$/, 'f0').replace(/^(fl|fi)$/, 'f1').replace(/^™$/, 'tm');
        (ICMS_ANCHORS[k] || []).forEach(function(p) { C.push([p[0], p[1], w.x, w.y, i, k]); });
    });
    if (C.length < 6) return null;
    var seed = 7, rnd = function(n) { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 2147483648 * n); };
    var xs = words.map(function(w) { return w.x; }), span = Math.max.apply(null, xs) - Math.min.apply(null, xs) || 1000, tol = span * 0.012, best = null;
    var inliers = function(h, t) {
        var used = {}, out = [];
        C.forEach(function(c) { var p = icmsProject(h, c[0], c[1]), d = Math.hypot(p[0] - c[2], p[1] - c[3]); if (d <= t && (!used[c[4]] || used[c[4]].d > d)) used[c[4]] = { c: c, d: d }; });
        Object.keys(used).forEach(function(k) { out.push(used[k].c); });
        return out;
    };
    for (var it = 0; it < 2500; it++) {
        var q = [C[rnd(C.length)], C[rnd(C.length)], C[rnd(C.length)], C[rnd(C.length)]], ids = {};
        q.forEach(function(c) { ids[c[4]] = 1; });
        if (Object.keys(ids).length < 4) continue;
        var X = q.map(function(c) { return c[0]; }), Y = q.map(function(c) { return c[1]; });
        if (Math.max.apply(null, X) - Math.min.apply(null, X) < 500 || Math.max.apply(null, Y) - Math.min.apply(null, Y) < 150) continue;
        var h = icmsHomography(q);
        if (!h) continue;
        // La pantalla sale derecha y sin espejo: x crece a la derecha y y hacia abajo.
        var o = icmsProject(h, 1000, 0), rx = icmsProject(h, 1500, 0), dy = icmsProject(h, 1000, 300);
        if (!(rx[0] - o[0] > 0.1 * span) || !(dy[1] - o[1] > 0.05 * span)) continue;
        var inl = inliers(h, tol);
        if (!best || inl.length > best.length) best = inl;
    }
    if (!best || best.length < 7) return null;
    var H = null;
    for (var k = 0; k < 4; k++) { H = icmsHomography(best); if (!H) return null; best = inliers(H, tol * 1.2); if (best.length < 7) return null; }
    return { toImage: H, inliers: best.length, total: C.length, hits: best.map(function(c) { return c[5]; }) };
}

// ─── LECTOR (navegador) ───────────────────────────────────────────────────────

// [3.42.0] El motor (Tesseract 5.1.1) vive en el sitio: la red del laboratorio bloquea CDNs. ~7 MB, solo la
// primera vez que alguien usa la foto. Nunca al arrancar.
var ICMS_TESS = { script: 'vendor/tess/tesseract.min.js', worker: 'vendor/tess/worker.min.js', core: 'vendor/tess/tesseract-core-simd-lstm.wasm.js', lang: 'vendor/tess' };
var _icmsWorker = null;

function _icmsUrl(p) { return new URL(p, document.baseURI).href; }
function _icmsLoadEngine(onProgress) {
    if (_icmsWorker) return _icmsWorker;
    var script = window.Tesseract ? Promise.resolve() : new Promise(function(ok, no) {
        var s = document.createElement('script');
        s.src = ICMS_TESS.script; s.onload = ok; s.onerror = function() { s.remove(); no(new Error('No se pudo descargar el lector. Con internet se baja una sola vez.')); };
        document.head.appendChild(s);
    });
    _icmsWorker = script.then(function() {
        return Tesseract.createWorker('eng', 1, { workerPath: _icmsUrl(ICMS_TESS.worker), corePath: _icmsUrl(ICMS_TESS.core), langPath: _icmsUrl(ICMS_TESS.lang), workerBlobURL: false,
            logger: function(m) { if (onProgress && m && m.status !== 'recognizing text' && typeof m.progress === 'number') onProgress('Preparando el lector (solo la primera vez)', m.progress); } });
    });
    _icmsWorker.catch(function() { _icmsWorker = null; });
    return _icmsWorker;
}
function icmsReaderClose() { var w = _icmsWorker; _icmsWorker = null; if (w) w.then(function(x) { x.terminate(); }, function() {}); }

/** Foto → grises {w, h, g: Float32Array}. Se lleva a ~2 300 px de ancho (también si es chica: el lector necesita letra grande). */
function _icmsGray(blob) {
    var from = typeof createImageBitmap === 'function' ? createImageBitmap(blob, { imageOrientation: 'from-image' }).catch(function() { return createImageBitmap(blob); }) : Promise.reject(new Error('Este navegador no puede abrir la foto.'));
    return from.then(function(bmp) {
        var k = Math.min(2300 / bmp.width, 2.4, Math.sqrt(8e6 / (bmp.width * bmp.height))), w = Math.round(bmp.width * k), h = Math.round(bmp.height * k), c = document.createElement('canvas');
        c.width = w; c.height = h;
        var x = c.getContext('2d', { willReadFrequently: true });
        x.imageSmoothingQuality = 'high'; x.drawImage(bmp, 0, 0, w, h);
        if (bmp.close) bmp.close();
        var d = x.getImageData(0, 0, w, h).data, g = new Float32Array(w * h);
        for (var i = 0, j = 0; i < g.length; i++, j += 4) g[i] = 0.299 * d[j] + 0.587 * d[j + 1] + 0.114 * d[j + 2];
        return { w: w, h: h, g: g, canvas: c };
    });
}
/** Desenfoque suave: quita las rayas que salen al fotografiar una pantalla. */
function _icmsBlur(im, sigma) {
    var r = Math.max(1, Math.ceil(sigma * 2.5)), K = [], s = 0, i;
    for (i = -r; i <= r; i++) { var v = Math.exp(-i * i / (2 * sigma * sigma)); K.push(v); s += v; }
    K = K.map(function(v) { return v / s; });
    var w = im.w, h = im.h, a = im.g, t = new Float32Array(w * h), o = new Float32Array(w * h), x, y, q;
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) { q = 0; for (i = -r; i <= r; i++) { var xx = x + i; if (xx < 0) xx = 0; else if (xx >= w) xx = w - 1; q += K[i + r] * a[y * w + xx]; } t[y * w + x] = q; }
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) { q = 0; for (i = -r; i <= r; i++) { var yy = y + i; if (yy < 0) yy = 0; else if (yy >= h) yy = h - 1; q += K[i + r] * t[yy * w + x]; } o[y * w + x] = q; }
    return { w: w, h: h, g: o };
}
function _icmsToCanvas(im, lo, hi) {
    var c = document.createElement('canvas'); c.width = im.w; c.height = im.h;
    var x = c.getContext('2d'), d = x.createImageData(im.w, im.h), f = 255 / Math.max(1, hi - lo);
    for (var i = 0, j = 0; i < im.g.length; i++, j += 4) { var v = (im.g[i] - lo) * f; d.data[j] = d.data[j + 1] = d.data[j + 2] = v < 0 ? 0 : v > 255 ? 255 : v; d.data[j + 3] = 255; }
    x.putImageData(d, 0, 0);
    return c;
}
function _icmsPct(g, p) { var a = Array.prototype.slice.call(g.length > 40000 ? g.filter(function(_, i) { return i % Math.ceil(g.length / 40000) === 0; }) : g).sort(function(x, y) { return x - y; }); return a[Math.min(a.length - 1, Math.max(0, Math.floor(a.length * p)))]; }

/** Recorta una celda ya enderezada: `s` píxeles por unidad del molde. */
function _icmsCrop(im, H, cell, s, half) {
    var w = Math.round((cell[1] - cell[0]) * s), h = Math.round(2 * half * s), g = new Float32Array(w * h);
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
        var p = icmsProject(H, cell[0] + x / s, cell[2] - half + y / s), px = p[0], py = p[1], x0 = Math.floor(px), y0 = Math.floor(py), fx = px - x0, fy = py - y0;
        if (x0 < 0 || y0 < 0 || x0 >= im.w - 1 || y0 >= im.h - 1) { g[y * w + x] = 255; continue; }
        var i = y0 * im.w + x0;
        g[y * w + x] = (im.g[i] * (1 - fx) + im.g[i + 1] * fx) * (1 - fy) + (im.g[i + im.w] * (1 - fx) + im.g[i + im.w + 1] * fx) * fy;
    }
    return { w: w, h: h, g: g };
}
/** Empareja el fondo (brillo de la ventana) y estira el contraste. Con margen blanco: el lector lo necesita. */
function _icmsCellCanvas(crop) {
    var w = crop.w, h = crop.h, bg = new Float32Array(w), x, y;
    for (x = 0; x < w; x++) { var col = []; for (y = 0; y < h; y++) col.push(crop.g[y * w + x]); col.sort(function(a, b) { return a - b; }); bg[x] = col[Math.floor(h * 0.7)]; }
    var out = new Float32Array(w * h);
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) out[y * w + x] = crop.g[y * w + x] - bg[x];
    var c = _icmsToCanvas({ w: w, h: h, g: out }, _icmsPct(out, 0.005), 0), m = 14, o = document.createElement('canvas');
    o.width = w + 2 * m; o.height = h + 2 * m;
    var k = o.getContext('2d'); k.fillStyle = '#fff'; k.fillRect(0, 0, o.width, o.height); k.drawImage(c, m, m);
    return o;
}
/** Una región de la pantalla, enderezada y con el fondo parejo, como lienzo. */
function _icmsRegion(im, H, x0, x1, y0, y1, s) {
    var c = _icmsCrop(im, H, [x0, x1, (y0 + y1) / 2], s, (y1 - y0) / 2), k = 8, w = Math.ceil(c.w / k), h = Math.ceil(c.h / k), sm = new Float32Array(w * h), n = new Float32Array(w * h), i, x, y;
    for (y = 0; y < c.h; y++) for (x = 0; x < c.w; x++) { i = Math.floor(y / k) * w + Math.floor(x / k); sm[i] += c.g[y * c.w + x]; n[i]++; }
    for (i = 0; i < sm.length; i++) sm[i] /= n[i];
    var bg = _icmsBlur({ w: w, h: h, g: sm }, 4).g, out = new Float32Array(c.g.length);
    for (y = 0; y < c.h; y++) for (x = 0; x < c.w; x++) { i = y * c.w + x; out[i] = c.g[i] / Math.max(20, bg[Math.floor(y / k) * w + Math.floor(x / k)]) * 200; }
    return _icmsToCanvas({ w: c.w, h: c.h, g: out }, 60, 205);
}

function _icmsWords(data, minConf) { return ((data && data.words) || []).filter(function(w) { return w.confidence >= minConf && String(w.text).trim(); }).map(function(w) { return { text: w.text, x: (w.bbox.x0 + w.bbox.x1) / 2, y: (w.bbox.y0 + w.bbox.y1) / 2, box: w.bbox, conf: w.confidence }; }); }

/** Segunda vuelta: con la pantalla ya derecha se leen más letreros y el ajuste queda fino. */
function _icmsRefine(w, im, fit) {
    var S = 1.4, soft = _icmsBlur(im, 1), blocks = [[180, 1960, -110, 430], [180, 1960, -840, -640]], pairs = [], seen = [];
    return w.setParameters({ tessedit_pageseg_mode: '11', tessedit_char_whitelist: '' }).then(function() {
        return blocks.reduce(function(pr, b) {
            return pr.then(function() { return w.recognize(_icmsRegion(soft, fit.toImage, b[0], b[1], b[2], b[3], S)); }).then(function(r) {
                _icmsWords(r.data, 45).forEach(function(q) {
                    var X = b[0] + q.x / S, Y = b[2] + q.y / S, k = String(q.text).toLowerCase().replace(/[^a-z0-9]/g, '').replace(/^fo$/, 'f0').replace(/^(fl|fi)$/, 'f1'), best = null;
                    seen.push({ text: q.text, x: X, y: Y, right: b[0] + q.box.x1 / S, conf: q.conf });
                    (ICMS_ANCHORS[k] || []).forEach(function(p) { var d = Math.hypot(p[0] - X, p[1] - Y); if (d < 55 && (!best || d < best.d)) best = { p: p, d: d }; });
                    if (best) { var z = icmsProject(fit.toImage, X, Y); pairs.push([best.p[0], best.p[1], z[0], z[1]]); }
                });
            });
        }, Promise.resolve());
    }).then(function() {
        if (pairs.length < 8) return { H: fit.toImage, seen: seen, n: pairs.length };
        var H = icmsHomography(pairs);
        for (var k = 0; k < 3 && H; k++) {
            var keep = pairs.filter(function(p) { var z = icmsProject(H, p[0], p[1]); return Math.hypot(z[0] - p[2], z[1] - p[3]) < im.w * 0.008; });
            if (keep.length < 8) break;
            H = icmsHomography(keep) || H;
        }
        H = H || fit.toImage;
        // Lo leído quedó en coordenadas del primer ajuste: se pasa al fino, que es el que se usa para recortar.
        var back = icmsHomography([[200, -800], [1900, -800], [200, 400], [1900, 400], [1000, -200]].map(function(q) { var z = icmsProject(H, q[0], q[1]); return [z[0], z[1], q[0], q[1]]; }));
        if (back) seen.forEach(function(s) {
            var move = function(x, y) { var z = icmsProject(fit.toImage, x, y); return icmsProject(back, z[0], z[1]); }, e = move(s.right, s.y), c = move(s.x, s.y);
            s.right = e[0]; s.x = c[0]; s.y = c[1];
        });
        return { H: H, seen: seen, n: pairs.length };
    });
}

/**
 * Lee UNA foto. → Promise<{kind:'energia'|'co2'|'', cells:{clave:[{v, n}]}, crops:{clave:dataURL}, tokens:[texto]}>
 * kind vacío = no se reconoció la pantalla del ICMS.
 */
function icmsReadPhoto(blob, onProgress) {
    var tick = function(m, p) { if (onProgress) onProgress(m, p); }, W = null, im = null, tokens = [];
    return _icmsLoadEngine(tick).then(function(w) { W = w; tick('Buscando la pantalla', 0.1); return _icmsGray(blob); }).then(function(g) {
        im = g;
        // Tres maneras de mirarla: la primera que reconoce la pantalla gana.
        return [1, 0, 1.8].reduce(function(pr, sigma) {
            return pr.then(function(fit) {
                if (fit) return fit;
                var b = sigma ? _icmsBlur(im, sigma) : im;
                return W.setParameters({ tessedit_pageseg_mode: '11', tessedit_char_whitelist: '' }).then(function() { return W.recognize(_icmsToCanvas(b, _icmsPct(b.g, 0.01), _icmsPct(b.g, 0.99))); }).then(function(r) {
                    var words = _icmsWords(r.data, 40);
                    tokens = tokens.concat(words.map(function(w) { return w.text; }));
                    return icmsFitScreen(words);
                });
            });
        }, Promise.resolve(null));
    }).then(function(fit) {
        if (!fit) return { kind: '', cells: {}, crops: {}, tokens: tokens };
        tick('Leyendo los números', 0.45);
        // Cuál de las dos pestañas es. "CO2" no sirve para distinguirlas: también es el nombre de otra pestaña.
        var kindOf = function(q) {
            var txt = tokens.concat(q.seen.map(function(s) { return s.text; })).map(function(t) { return String(t).toLowerCase().replace(/[^a-z0-9]/g, ''); });
            var has = function(l) { return l.filter(function(k) { return txt.indexOf(k) >= 0; }).length; }, a = has(['coefficient', 'resistance', 'cycle', 'f0', 'f1', 'f2', 'tm']), c = has(['emission', 'fuel', 'consumption']);
            return a > c ? 'energia' : c > a ? 'co2' : '';
        };
        return _icmsRefine(W, im, fit).then(function(q) { return kindOf(q) ? q : _icmsRefine(W, im, { toImage: q.H }); }).then(function(q) {
            var kind = kindOf(q);
            tokens = tokens.concat(q.seen.map(function(s) { return s.text; }));
            var defs = {}, put = function(g, pre) { Object.keys(ICMS_CELLS[g]).forEach(function(k) { defs[pre + k] = ICMS_CELLS[g][k]; }); };
            put('base', '');
            if (kind === 'energia') { put('coef', ''); put('energy', 'e.'); }
            if (kind === 'co2') { put('co2', 'co2.'); put('fc', 'fc.'); }
            var out = { kind: kind, cells: {}, crops: {}, tokens: tokens }, unit = Math.max(1, im.w / 2212), votes = {}, soft = {};
            var blurOf = function(s) { return soft[s] || (soft[s] = _icmsBlur(im, s * unit)); };
            // Lo que ya se alcanzó a leer dice cuánto quedó corrido cada bloque: cada renglón con el suyo, y el que no se vio con la mediana.
            [['coef', '', 1000], ['co2', 'co2.', 1000], ['energy', 'e.', 1900], ['fc', 'fc.', 1900]].forEach(function(col) {
                var ks = Object.keys(ICMS_CELLS[col[0]]).filter(function(k) { return defs[col[1] + k]; }), dx = [], dy = [], own = {}, mid = function(a) { a.sort(function(x, y) { return x - y; }); return a[Math.floor(a.length / 2)]; };
                q.seen.forEach(function(s) { if (/^[\d.,]{2,}$/.test(String(s.text).trim()) && Math.abs(s.right - col[2]) < 60) ks.forEach(function(k) { var d = defs[col[1] + k]; if (Math.abs(s.y - d[2]) < 34) { dx.push(s.right - col[2]); dy.push(s.y - d[2]); own[k] = s.y - d[2]; } }); });
                if (dx.length < 2) return;
                var ox = Math.max(0, mid(dx)), oy = mid(dy);
                ks.forEach(function(k) { var d = defs[col[1] + k]; defs[col[1] + k] = [d[0], d[1] + ox, d[2] + (own[k] === undefined ? oy : own[k])]; });
            });
            // Lee cada celda con varias nitideces y suma votos. looks = [[desenfoque, píxeles por unidad]].
            var pass = function(keys, looks, from, to) {
                var done = 0;
                return keys.reduce(function(pr, key) {
                    return pr.then(function() {
                        var bare = key.replace(/^(e|co2)\./, 'n.').replace(/^fc\..*/, 'fc'), shape = key === 'wo' ? 'workOrder' : key, text = ICMS_SHAPES[shape] || key === 'ocn', vs = votes[key] = votes[key] || {};
                        var add = function(v, conf) { if (v) vs[v] = (vs[v] || 0) + Math.max(5, conf); };
                        var see = function(t, conf) {
                            if (key === 'ocn') { var o = String(t).toUpperCase().replace(/[^A-Z0-9]/g, ''); if (o.length === 4) add(o, conf); }
                            else if (text) add(icmsShape(shape, t), conf);
                            else icmsCellValues(bare, t).forEach(function(v, i) { add(v, conf / (i + 1)); });
                        };
                        if (from < 0.6) q.seen.forEach(function(s) { if (s.x > defs[key][0] && s.x < defs[key][1] && Math.abs(s.y - defs[key][2]) < 24) see(s.text, s.conf); });
                        // Sin restringir el alfabeto en los textos: con solo mayúsculas, «11» salía «N».
                        return W.setParameters({ tessedit_pageseg_mode: '7', tessedit_char_whitelist: text ? '' : '0123456789.,' }).then(function() {
                            return looks.reduce(function(p2, look) {
                                return p2.then(function() {
                                    var cv = _icmsCellCanvas(_icmsCrop(blurOf(look[0]), q.H, defs[key], key === 'wo' ? Math.max(3, look[1]) : look[1], 23));
                                    if (look[0] === 1) out.crops[key] = cv.toDataURL('image/png');
                                    return W.recognize(cv).then(function(r2) { see(r2.data.text, r2.data.confidence); });
                                });
                            }, Promise.resolve());
                        }).then(function() { tick('Leyendo los números', from + (to - from) * (++done / keys.length)); });
                    });
                }, Promise.resolve());
            };
            var good = function() {
                var R = icmsResolveCells(votes).rec, g = function(p) { return _icmsGroup(R, p); };
                return kind === 'energia' ? icmsEnergyCheck({ f0: R.f0, f1: R.f1, f2: R.f2, tm: R.tm, e: g('e') }).state === 'ok' : kind === 'co2' ? icmsCo2Check(g('co2')) === true : true;
            };
            return pass(Object.keys(defs), [[1.6, 2.2], [1, 2.2]], 0.5, 0.9).then(function() {
                // No cuadra: antes de preguntarle a nadie, se relee con otra nitidez.
                return good() ? null : pass(Object.keys(defs).filter(function(k) { return !ICMS_CELLS.base[k]; }), [[0.6, 3.4], [2.2, 3]], 0.9, 1);
            }).then(function() {
                Object.keys(votes).forEach(function(k) { out.cells[k] = Object.keys(votes[k]).map(function(v) { return { v: v, n: votes[k][v] }; }).sort(function(x, y) { return y.n - x.n; }); });
                return out;
            });
        });
    });
}

// ─── LA PANTALLA ──────────────────────────────────────────────────────────────

var _ifo = null;     // {vin, onUse, onFile, votes, rec, doubt, crops, kinds, tokens, edited, via, busy, closeDialog}
var ICMS_LABELS = { f0: 'f0', f1: 'f1', f2: 'f2', tm: 'TM', mr: 'MR', cvw: 'CVW', workOrder: 'Work Order', variant: 'Variante', version: 'Versión', 'fc.comb': 'Consumo' };
var ICMS_CELL_OF = { workOrder: 'wo' };

/** opts = {vin, onUse(r), onFile(), have}. onUse recibe lo mismo que homoIcmsReadFor; have = la ficha que ya tiene (se sigue desde ahí). */
function icmsPhotoOpen(opts) {
    if (_ifo) icmsPhotoClose();
    _ifo = { vin: String(opts.vin || ''), onUse: opts.onUse, onFile: opts.onFile || null, votes: {}, rec: null, doubt: {}, crops: {}, kinds: {}, tokens: [], edited: {}, via: 'foto', busy: '', note: '', closeDialog: null };
    var base = icmsRecFromFicha(opts.have);
    if (base) {
        _ifo.rec = base; _ifo.wo = base.workOrder; _ifo.kinds = { energia: true, co2: !!base['co2.comb'] }; _ifo.via = opts.have.photo.via || 'foto';
        Object.keys(base).forEach(function(k) { if (base[k]) { (_ifo.votes[k === 'workOrder' ? 'wo' : k] = {})[base[k]] = 500; } });
    }
    var el = document.createElement('div');
    el.id = 'icms-foto'; el.className = 'ficha ifo';
    el.innerHTML = '<div class="ficha-backdrop" onclick="icmsPhotoClose()"></div><div class="ficha-sheet" role="document"><div class="dia-l-top"><h2 id="ifo-title">ICMS' + (_ifo.vin ? ' de …' + escapeHtml(_ifo.vin.slice(-6)) : '') + '</h2>' +
        '<button type="button" class="ficha-x" onclick="icmsPhotoClose()" aria-label="Cerrar">✕</button></div><div class="ficha-body dia-l-scroll" id="ifo-body"></div><div class="dia-l-foot" id="ifo-foot"></div></div>' +
        '<input type="file" id="ifo-file" class="sr-only" accept="image/*" multiple aria-label="Fotos de la pantalla del ICMS" onchange="icmsPhotoFiles(this)">';
    document.body.appendChild(el);
    ['touchstart', 'touchmove', 'touchend'].forEach(function(ev) { el.addEventListener(ev, function(e) { e.stopPropagation(); }, { passive: true }); });
    if (typeof a11yDialog === 'function') _ifo.closeDialog = a11yDialog(el, { labelId: 'ifo-title', onClose: function() { if (_ifo) { _ifo.closeDialog = null; icmsPhotoClose(); } } });
    _ifoPaint();
}
function icmsPhotoClose() {
    var I = _ifo; _ifo = null;
    var el = document.getElementById('icms-foto'); if (el) el.remove();
    icmsReaderClose();
    if (I && I.closeDialog) { var c = I.closeDialog; I.closeDialog = null; c(); }
}
function icmsPhotoPick() { var f = document.getElementById('ifo-file'); if (f) f.click(); }
function icmsPhotoType() { if (!_ifo) return; _ifo.via = 'tecleado'; _ifo.rec = _ifo.rec || icmsResolveCells({}).rec; _ifoPaint(); }
/** Teclear solo la parte que falta, en vez de tomarle su foto. */
function icmsPhotoKind(kind) { if (!_ifo) return; _ifo.kinds[kind] = true; _ifoPaint(); }
function icmsPhotoReset() { if (!_ifo) return; Object.assign(_ifo, { votes: {}, rec: null, doubt: {}, crops: {}, kinds: {}, tokens: [], edited: {}, via: 'foto', note: '', wo: '' }); _ifoPaint(); }
function icmsPhotoExcel() { var f = _ifo && _ifo.onFile; icmsPhotoClose(); if (f) f(); }

function icmsPhotoFiles(input) {
    var files = Array.prototype.slice.call(input.files || []), I = _ifo;
    input.value = '';
    if (!I || !files.length) return;
    var fallas = [], step = function(i, m, p) { I.busy = (files.length > 1 ? 'Foto ' + (i + 1) + ' de ' + files.length + '. ' : '') + m + '…'; I.pct = p; _ifoProgress(); };
    I.note = ''; step(0, 'Abriendo la foto', 0); _ifoPaint();
    files.reduce(function(pr, file, i) {
        return pr.then(function() {
            if (_ifo !== I) return;
            return icmsReadPhoto(file, function(m, p) { step(i, m, p); }).then(function(r) {
                if (_ifo !== I) return;
                if (!r.kind) { fallas.push('No se reconoció la pantalla del ICMS en una foto. Tómala de frente, sin acercarte de más: que se vea desde «Work Order No.» hasta el último renglón de abajo.'); return; }
                var wo = r.cells.wo && r.cells.wo[0] ? r.cells.wo[0].v : '';
                if (!icmsSameWo(I.wo, wo)) { fallas.push('Esa foto es de otra Work Order (' + wo + ') y ya tenías ' + I.wo + ': no se mezclaron. Si la buena es la nueva, empieza de nuevo.'); return; }
                I.wo = I.wo || wo;
                I.tokens = I.tokens.concat(r.tokens);
                I.kinds[r.kind] = true;
                Object.keys(r.cells).forEach(function(k) { var o = I.votes[k] = I.votes[k] || {}; r.cells[k].forEach(function(c) { o[c.v] = (o[c.v] || 0) + c.n; }); });
                Object.keys(r.crops).forEach(function(k) { I.crops[k] = r.crops[k]; });
            });
        }).catch(function(e) { fallas.push(e && e.message ? e.message : 'No se pudo leer la foto.'); });
    }, Promise.resolve()).then(function() {
        if (_ifo !== I) return;
        I.busy = '';
        if (Object.keys(I.votes).length) {
            var res = icmsResolveCells(I.votes), old = I.rec || {};
            Object.keys(res.rec).forEach(function(k) { if (I.edited[k]) res.rec[k] = old[k]; });
            I.rec = res.rec; I.doubt = I.edited.workOrder ? {} : res.doubt; I.via = 'foto';
        }
        I.note = fallas.filter(function(x, k) { return fallas.indexOf(x) === k; }).join(' ');
        _ifoPaint();
    });
}
function _ifoProgress() { var a = document.getElementById('ifo-busy-text'), b = document.getElementById('ifo-busy-bar'); if (a && _ifo) a.textContent = _ifo.busy; if (b && _ifo) b.style.transform = 'scaleX(' + Math.max(0.04, Math.min(1, _ifo.pct || 0)) + ')'; }

function _ifoRow(key, o) {
    var I = _ifo, id = 'ifo-' + key.replace('.', '-'), crop = I.crops[ICMS_CELL_OF[key] || key], label = (o && o.label) || ICMS_LABELS[key] || ICMS_PHASE_NAMES[key.split('.')[1]], text = /^(workOrder|variant|version)$/.test(key);
    return '<div class="ifo-row' + (key === 'workOrder' ? ' is-wide' : '') + '"><label for="' + id + '">' + escapeHtml(label) + '</label>' + (crop ? '<img class="ifo-crop" src="' + crop + '" alt="Así se ve en la foto">' : '<span class="ifo-crop is-none"></span>') +
        '<input id="' + id + '" data-k="' + key + '" value="' + escapeHtml(I.rec[key] || '') + '" autocomplete="off" spellcheck="false" ' + (text ? 'autocapitalize="characters"' : 'inputmode="decimal"') + ' oninput="icmsPhotoEdit(this)"></div>';
}
function icmsPhotoEdit(input) {
    if (!_ifo) return;
    var k = input.getAttribute('data-k');
    _ifo.rec[k] = input.value.trim(); _ifo.edited[k] = true;
    if (k === 'workOrder') _ifo.doubt = {};
    _ifoStatus();
}
function icmsPhotoSet(key, value) {
    if (!_ifo) return;
    _ifo.rec[key] = value; _ifo.edited[key] = true;
    if (key === 'workOrder') _ifo.doubt = {};
    _ifoPaint();
}

/** Repinta solo lo que cambia al teclear: los avisos, la inercia y el botón. El campo no pierde el foco. */
function _ifoStatus() {
    var I = _ifo, R = icmsReview(I.rec, I.doubt), put = function(id, h) { var e = document.getElementById(id); if (e) e.innerHTML = h; };
    var line = function(x) { return '<div class="ifo-msg is-' + x.state + '">' + (x.state === 'ok' ? '✓ ' : x.state === 'no' ? '⚠️ ' : '') + escapeHtml(x.text) + '</div>'; };
    put('ifo-st-dyno', line(R.dyno) + (R.suggest.length ? '<div class="ifo-sug"><span>La cuenta cierra con:</span>' + R.suggest.slice(0, 4).map(function(s) {
        return '<button type="button" class="dia-l-pick" onclick="icmsPhotoSet(\'' + s.key + '\',\'' + s.value + '\')">' + escapeHtml((/^e\./.test(s.key) ? 'Energía ' + ICMS_PHASE_NAMES[s.key.slice(2)] : ICMS_LABELS[s.key]) + ' = ' + s.value) + '</button>'; }).join('') + '</div>' : '') +
        (R.mr.state === 'ok' ? '' : line(R.mr)));
    var inr = R.mr.state === 'ok' && R.dyno.state === 'ok' ? homoWltpInertia({ tm: _icmsN(I.rec.tm), mr: _icmsN(I.rec.mr) }) : null;
    put('ifo-inr', inr ? 'Inercia (TM + MR): <b>' + inr.inertia + ' kg</b>' + (R.check.f2Solved ? ' · f2 completo: <b>' + R.check.f2 + '</b> (la pantalla lo redondea)' : '') : '');
    // La pantalla no trae el VIN: que esa Work Order sea la de esta unidad lo confirma quien la buscó.
    var seen = icmsVinSeen(I.tokens, I.vin);
    put('ifo-st-wo', (I.vin && R.wo.state === 'ok' ? '<div class="ifo-msg is-' + (seen ? 'ok">✓ En la foto aparece el VIN …' + escapeHtml(I.vin.slice(-6)) : 'falta">La foto no dice de qué VIN es. Confirma que esta es la Work Order de …' + escapeHtml(I.vin.slice(-6))) + '.</div>' : '') + (R.wo.text ? line(R.wo) : '') + (I.doubt.workOrder ? '<div class="ifo-sug">' + I.doubt.workOrder.map(function(w) { return '<button type="button" class="dia-l-pick" onclick="icmsPhotoSet(\'workOrder\',\'' + w + '\')">' + w + '</button>'; }).join('') + '</div>' : ''));
    put('ifo-st-co2', line(R.co2));
    var det = document.getElementById('ifo-energy'); if (det && R.dyno.state !== 'ok') det.open = true;
    var b = document.getElementById('ifo-use');
    if (b) { b.textContent = (R.ready && !R.withCo2 ? 'Usar sin CO₂ por ahora' : 'Usar estos datos') + (I.vin ? ' en …' + I.vin.slice(-6) : ''); uiExplainDisabled(b, R.why); }
}

function _ifoPaint() {
    var I = _ifo, body = document.getElementById('ifo-body'), foot = document.getElementById('ifo-foot');
    if (!I || !body) return;
    var note = I.note ? '<div class="ifo-msg is-no" role="alert">⚠️ ' + escapeHtml(I.note) + '</div>' : '';
    if (I.busy) {
        body.innerHTML = '<div class="ifo-busy" role="status"><div id="ifo-busy-text">' + escapeHtml(I.busy) + '</div><div class="ifo-bar"><span id="ifo-busy-bar"></span></div><p class="dia-l-help">La foto se lee en este equipo y no se guarda.</p></div>';
        foot.innerHTML = ''; _ifoProgress(); return;
    }
    if (!I.rec) {
        body.innerHTML = note + '<p class="ifo-lead">En la página del ICMS, toma <b>dos fotos</b> de la pantalla:</p><ol class="ifo-shots">' +
            '<li><b>WLTP Driving energy</b><span>f0, f1, f2, TM y la energía del ciclo</span></li><li><b>WLTP - ICE/HEV</b><span>CO₂ y consumo declarados</span></li></ol>' +
            '<p class="dia-l-help">De frente, que se vea desde «Work Order No.» hasta el último renglón. Puedes tomar una y luego la otra.</p>';
        foot.innerHTML = '<button type="button" class="btn-primary dia-l-main" onclick="icmsPhotoPick()">📷 Tomar o elegir fotos</button>' +
            '<div class="ifo-alt">' + (I.onFile ? '<button type="button" class="dia-link" onclick="icmsPhotoExcel()">📄 Tengo el Excel</button>' : '') + '<button type="button" class="dia-link" onclick="icmsPhotoType()">Teclear los números</button></div>';
        return;
    }
    var typed = I.via === 'tecleado', needCo2 = !typed && !I.kinds.co2, needE = !typed && !I.kinds.energia, energies = ICMS_PHASES.concat('comb');
    var more = function(t, k) { return '<button type="button" class="btn-secondary ifo-more" onclick="icmsPhotoPick()">📷 Agregar la foto de «' + t + '»</button><button type="button" class="dia-link" onclick="icmsPhotoKind(\'' + k + '\')">o teclearlo</button>'; };
    body.innerHTML = note + '<section class="ifo-sec"><h3>Dinamómetro</h3>' + (needE ? more('WLTP Driving energy', 'energia') : '') + '<div id="ifo-st-dyno" aria-live="polite"></div>' + ['f0', 'f1', 'f2', 'tm', 'mr'].map(function(k) { return _ifoRow(k); }).join('') + '<div class="ifo-inr" id="ifo-inr"></div>' +
        '<details class="ifo-det" id="ifo-energy"' + (typed ? ' open' : '') + '><summary>Con qué se comprueba: energía del ciclo y CVW</summary>' + energies.map(function(p) { return _ifoRow('e.' + p); }).join('') + _ifoRow('cvw') + '</details></section>' +
        '<section class="ifo-sec"><h3>Unidad</h3><div id="ifo-st-wo" aria-live="polite"></div>' + _ifoRow('workOrder') + _ifoRow('variant') + _ifoRow('version') + '</section>' +
        '<section class="ifo-sec"><h3>CO₂ declarado</h3>' + (needCo2 ? more('WLTP - ICE/HEV', 'co2') : '') + '<div id="ifo-st-co2" aria-live="polite"></div>' + (needCo2 ? '' : _ifoRow('co2.comb') +
            '<details class="ifo-det"' + (typed || icmsReview(I.rec, I.doubt).co2.state !== 'ok' ? ' open' : '') + '><summary>Por fase y consumo</summary>' + ICMS_PHASES.map(function(p) { return _ifoRow('co2.' + p); }).join('') + _ifoRow('fc.comb') + '</details>') + '</section>';
    foot.innerHTML = '<button type="button" class="btn-primary dia-l-main" id="ifo-use" onclick="icmsPhotoUse()"></button><div class="ifo-alt"><button type="button" class="dia-link" onclick="icmsPhotoPick()">📷 Otra foto</button><button type="button" class="dia-link" onclick="icmsPhotoReset()">Empezar de nuevo</button></div>';
    _ifoStatus();
}

function icmsPhotoUse() {
    var I = _ifo; if (!I || !I.rec) return;
    var R = icmsReview(I.rec, I.doubt);
    if (!R.ready) { showToast(R.why, 'warning'); return; }     // la regla vive aquí, no en el botón
    var row = icmsRowFromRec(I.rec, I.via, typeof homoFindByKey === 'function' ? homoFindByKey(I.rec.workOrder) : null);
    if (!row) return;
    var cb = I.onUse, name = I.via === 'foto' ? 'Foto de la pantalla del ICMS' : 'Pantalla del ICMS, tecleado y comprobado', seen = icmsVinSeen(I.tokens, I.vin);
    icmsPhotoClose();
    if (cb) cb({ fileName: name, rows: [row], row: row, tail: seen ? I.vin.slice(-6) : '', check: seen ? 'coincide' : 'sin-dato', confirmed: true });
}
