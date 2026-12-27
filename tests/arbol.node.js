// ╔══════════════════════════════════════════════════════════════════════╗
// ║  3.50.0 — El árbol de configuraciones: qué se pregunta y qué se salta  ║
// ╚══════════════════════════════════════════════════════════════════════╝
// Las funciones PURAS de arbol.js contra el catálogo REAL (248 configuraciones).
const fs = require('fs'), path = require('path'), vm = require('vm');
process.chdir(path.join(__dirname, '..'));
let pass = 0, fail = 0;
const ok = (n, c, d) => { if (c) pass++; else { fail++; console.log('  FALLA  ' + n + (d === undefined ? '' : '  → ' + d)); } };
const app = fs.readFileSync('js/app.js', 'utf8');
const sb = { console, Math, Object, String, Set, window: {}, document: {}, uiLabel: (k, v) => ({ EUROPE: 'Europa' }[v] || v) };
vm.createContext(sb);
vm.runInContext(/const fieldMapping = \{[\s\S]*?\};/.exec(app)[0].replace('const', 'var') + '\n' + /CSV_CONFIGURATIONS = `[\s\S]*?`/.exec(app)[0].replace(/^/, 'var ') + '\n' + fs.readFileSync('js/arbol.js', 'utf8'), sb);
const L = sb.CSV_CONFIGURATIONS.trim().split('\n').map(l => l.split(',')), H = L[0].map(h => h.trim());
const ALL = L.slice(1).map(r => Object.fromEntries(H.map((h, i) => [h, (r[i] || '').trim()]))), F = Object.keys(sb.fieldMapping);
ALL.forEach(c => { if (!c['EMISSION REGULATION']) c['EMISSION REGULATION'] = 'N/A'; });
ok('el catálogo y sus 11 campos', ALL.length > 200 && F.length === 11 && F.every(f => sb.ARBOL_FIELDS[f]));

// Contestar solo lo que pregunta el árbol lleva a cada configuración, sin preguntar nada de más.
let maxDec = 0, minDec = 99, malas = 0, sobra = 0, sube = 0, siguiente = 0, maxOpt = 0;
ALL.forEach(c => {
    const sel = {}; let m = sb.arbolModel(ALL, sel, F), dec = 0, left = m.left;
    while (m.current) {
        maxOpt = Math.max(maxOpt, m.current.options.length);
        if (m.current.options.length < 2 || m.current.options.reduce((s, o) => s + o.count, 0) !== m.left) sobra++;
        const nx = sb.arbolNext(m.set, F, m.current.field, c[m.current.field]);
        sel[m.current.field] = c[m.current.field]; dec++;
        // lo automático, como autoAdvanceCascade
        for (const f of F) { if (sel[f]) continue; const o = [...new Set(ALL.filter(x => F.every(g => !sel[g] || x[g] === sel[g])).map(x => x[f]).filter(Boolean))]; if (o.length !== 1) break; sel[f] = o[0]; }
        m = sb.arbolModel(ALL, sel, F);
        if ((m.current ? m.current.field : null) !== nx.field || m.left !== nx.left) siguiente++;
        if (m.left >= left) sube++;
        left = m.left;
    }
    if (m.config !== c) malas++;
    if (m.steps.filter(s => !s.auto).length !== dec) sobra++;
    maxDec = Math.max(maxDec, dec); minDec = Math.min(minDec, dec);
});
ok('cada configuración del catálogo es alcanzable y termina en ella', malas === 0, malas);
ok('solo se pregunta con dos opciones o más, y sus puntos suman lo que queda', sobra === 0, sobra);
ok('cada decisión deja menos configuraciones', sube === 0, sube);
ok('lo que se asoma como "Después" es lo que de verdad sigue', siguiente === 0, siguiente);
ok('entre 1 y 8 decisiones en vez de 11 pasos', minDec >= 1 && maxDec <= 8, minDec + '–' + maxDec);
ok('el alto se calcula con el mayor número de opciones que se llega a ver', sb.arbolMaxOptions(ALL, F) === maxOpt, sb.arbolMaxOptions(ALL, F) + ' / ' + maxOpt);

// arbolFill: lo que se contesta solo, igual que en el Alta
let f = sb.arbolFill(ALL, {}, F);
ok('sin elegir nada no inventa una elección', Object.keys(f).length === 0, JSON.stringify(f));
const uno = ALL.find(c => c.Modelo === 'CL4MH'); f = sb.arbolFill(ALL, { Modelo: 'CL4MH' }, F);
const resto = ALL.filter(c => c.Modelo === 'CL4MH'), dosOp = F.find(k => new Set(resto.map(c => c[k])).size > 1);
ok('llena lo único que hay hasta la siguiente decisión, y ahí se detiene', F.slice(0, F.indexOf(dosOp)).every(k => f[k] === uno[k]) && !f[dosOp], JSON.stringify(f));
ok('lo elegido más adelante sin lo de antes no cuenta', !sb.arbolFill(ALL, { REGION: 'EUROPE' }, F).REGION);

// Bordes
let m = sb.arbolModel(ALL, { Modelo: 'NADA' }, F);
ok('sin coincidencias no inventa una pregunta', m.left === 0 && !m.current && !m.config);
const dos = [{ Modelo: 'A', REGION: 'X' }, { Modelo: 'A', REGION: 'X' }];
m = sb.arbolModel(dos, {}, F);
ok('dos iguales: nada que decidir y no se da ninguna por elegida', m.left === 2 && !m.current && !m.config);
ok('una lista vacía no truena', sb.arbolModel([], {}, F).left === 0 && sb.arbolMaxOptions([], F) === 0);

// Cómo se lee
ok('MY, "0" y volante se leen sin clave', sb.arbolValue('MODEL YEAR (VIN)', '27 MODEL') === 'MY27' && sb.arbolValue('ENGINE PACKAGE', '0') === 'Ninguno' && sb.arbolValue('ENVIRONMENT PACKAGE', '0') === 'No' && /LHD/.test(sb.arbolValue('DRIVE TYPE', 'LHD')) && sb.arbolValue('REGION', 'EUROPE') === 'Europa');

// Movimiento
let x = 0, v = 0, pico = 0;
for (let i = 0; i < 120; i++) { [x, v] = sb.arbolSpring(x, v, 1, 0.62, 1 / 60); pico = Math.max(pico, x); }
ok('el resorte llega y no se pasa', Math.abs(x - 1) < 0.001 && pico <= 1.0001, x + ' ' + pico);
[x, v] = sb.arbolSpring(0, 0, 1, 0.62, 5);
ok('un cuadro perdido no lo desestabiliza', x > 0.99 && x <= 1.0001, x);
const p = sb.arbolPlace(0, 1000, 300, false);
ok('la decisión de hoy queda de frente y al centro', p.x === 0 && p.z === 0 && Math.abs(p.r) === 0 && p.op === 1);
const izq = sb.arbolPlace(-1, 1000, 300, false), der = sb.arbolPlace(1, 1000, 300, false);
ok('lo elegido se va a la izquierda y lo que sigue llega por la derecha', izq.x < 0 && der.x > 0 && izq.r === -der.r && izq.op > der.op);
const q = sb.arbolProject(p, 10, -20, 1000, 400);
ok('los puntos caen donde los pinta el navegador', q[0] === 510 && q[1] === 180, q);
console.log(pass + ' ok, ' + fail + ' fallas');
process.exitCode = fail ? 1 : 0;
