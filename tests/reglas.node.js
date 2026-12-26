// ╔══════════════════════════════════════════════════════════════════════╗
// ║  3.49.0 — Plan → Reglas: qué falta decidir y qué pide cada regla       ║
// ╚══════════════════════════════════════════════════════════════════════╝
// Código REAL de testplan.js + reglas.js en un `vm` sin DOM.
const fs = require('fs'), path = require('path'), vm = require('vm');
process.chdir(path.join(__dirname, '..'));
let pass = 0, fail = 0;
const ok = (n, c, d) => { if (c) pass++; else { fail++; console.log('  FALLA  ' + n + (d === undefined ? '' : '  → ' + d)); } };

const store = {}, toasts = [], audits = [];
let puede = true;
const sb = {
    console, Date, Math, JSON, Object, Array, Number, String, Set, Map, isFinite, parseInt, parseFloat, RegExp, Error, Promise, setTimeout, clearTimeout,
    localStorage: { getItem: k => store[k] || null, setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } },
    document: { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], addEventListener() {} },
    CustomEvent: function() {}, addEventListener() {}, dispatchEvent() {},
    safeParse: (k, d) => { try { return JSON.parse(store[k]) || d; } catch (e) { return d; } },
    localToday: () => '2026-12-26', escapeHtml: s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])),
    CASCADE_TOOLTIPS: {}, HELP_TABS: {}, db: { vehicles: [] }, allConfigurations: [], CONFIG: { operators: [] },
    showToast: m => toasts.push(m), auditLog: (...a) => audits.push(a), authRequire: () => puede, authGetCurrentUserName: () => 'Ana',
    debounce: f => f, tokenColor: () => '#000', tabCacheInvalidate() {}, tabCacheSwitch() {}, undoPush() {}, undoableAction: (m, l, f) => f(),
    uiLabel: (k, v) => ({ USA: 'EE. UU.', MEXICO: 'México' }[v] || v)
};
sb.window = sb; sb.globalThis = sb;
vm.createContext(sb);
const app = fs.readFileSync('js/app.js', 'utf8'), cop = fs.readFileSync('js/cop15.js', 'utf8');
const fn = (src, n) => { const m = new RegExp('\\n( *)function ' + n + '\\([\\s\\S]*?\\n\\1\\}').exec(src); if (!m) throw new Error('no está ' + n); return m[0]; };
vm.runInContext(fn(app, 'stableStringify') + fn(cop, '_isEVRegulation'), sb);
vm.runInContext(fs.readFileSync('js/testplan.js', 'utf8') + '\nvar __tp = function(){ return tpState; };', sb, { filename: 'testplan.js' });
vm.runInContext(fs.readFileSync('js/reglas.js', 'utf8'), sb, { filename: 'reglas.js' });
sb.tpRender = () => {};
const S = sb.__tp();

const C = (desc, rgn, reg, vol, x) => Object.assign({ desc, rgn, reg, total: vol, hist: 0, mod: desc, my: '27 MODEL', tx: 'AT', ep: '0', drv: 'LHD', eng: '2000', tire: '0', body: '4DR', engpkg: '0', m: [] }, x);
const R = (id, region, regulation, ratio, per) => ({ id, region, regulation, ratio, per, label: region + ' / ' + regulation });
const M = (rules, configs, o) => sb.tpRulesModel(Object.assign({ rules, configs, isEV: sb._isEVRegulation }, o));

// ── Lo pendiente ──
let m = M([R(1, 'USA', 'SULEV 30', 2, 15000)], [
    C('a', 'USA', 'SULEV 30', 30000), C('b', 'CANADA', 'SULEV 30', 500), C('b2', 'Canada ', 'sulev 30', 700),
    C('c', 'BRAZIL', 'BRAZIL L8', 0), C('d', 'MEXICO', '120V', 900), C('e', 'RUSSIA', 'EURO-5', 100, { paused: true }), C('f', 'EUROPE', 'PRE-EURO 7', 8000)
], { corporate: c => c.rgn === 'EUROPE' });
ok('por decidir = con producción, sin regla y sin que la lleve corporativo', m.pending.length === 1 && m.pending[0].n === 2 && m.pending[0].vol === 1200, JSON.stringify(m.pending));
ok('ni eléctricos, ni sin producción, ni pausadas se preguntan', !m.pending.some(p => /120V|L8|EURO-5/.test(p.reg)) && m.unruled === 4, m.unruled);
ok('lo que pide una regla es la cuenta del plan', m.rows[0].req === 4 && m.rows[0].req === sb.tpCalcRequired(C('a', '', '', 30000), { ratio: 2, per: 15000 }), m.rows[0].req);

// ── Lo que corporativo lleva no se le suma a la regla ──
m = M([R(1, 'EUROPE', '*', 3, 7500), R(2, 'MEXICO', '*', 1, 10000)], [C('f', 'EUROPE', 'PRE-EURO 7', 90000), C('g', 'MEXICO', 'EURO-5', 100)], { corporate: c => c.rgn === 'EUROPE' });
ok('una regla que solo cubre lo de corporativo no pide nada y va al final', m.rows[1].rule.id === 1 && m.rows[1].hq === 1 && m.rows[1].req === 0 && m.rows[0].rule.id === 2, JSON.stringify(m.rows));
m = M([R(2, 'MEXICO', '*', 1, 10000)], [C('g', 'MEXICO', 'EURO-5', 100), C('h', 'MEXICO', 'EURO-5', 100)], { off: c => c.desc === 'g' });
ok('una familia fuera del conteo no se le suma', m.rows[0].n === 2 && m.rows[0].req === 1, JSON.stringify(m.rows[0]));

// ── Reglas que no se están usando ──
m = M([R(1, 'USA', '*', 1, 1000), R(2, 'usa ', '*', 5, 1000), R(3, 'MEXICO', '*', 1, 0), R(4, 'RUSSIA', '*', 0, 1000)], [C('a', 'USA', 'SULEV 30', 1000), C('r', 'RUSSIA', 'EURO-5', 10)]);
const por = id => m.rows.concat(m.none).find(x => x.rule.id === id);
ok('la segunda igual se marca repetida (manda la primera)', por(2).issue === 'repetida' && por(2).n === 0 && por(1).n === 1);
ok('una sin unidades se dice', por(3).issue === 'sin-unidades');
ok('una regla de 0 es una decisión: no queda por decidir', m.none.length === 1 && m.none[0].n === 1 && m.pending.length === 0);

// ── Escribir ──
S.rules = [R(1, 'USA', 'SULEV 30', 2, 15000), R(2, 'MEXICO', '*', 1, 10000)];
S.planData = [C('a', 'USA', 'SULEV 30', 30000), C('b', 'CANADA', 'SULEV 30', 500)];
ok('no deja una regla igual a otra', sb.tpRuleSave(null, { region: 'USA', regulation: 'sulev 30', ratio: 1, per: 1000 }).field === 'regulation' && S.rules.length === 2);
ok('ni pruebas en blanco o negativas, ni sin unidades', ['', '-1', 'x'].every(v => sb.tpRuleCheck([], null, { region: '*', regulation: '*', ratio: v, per: 10 }).field === 'ratio') &&
    ['', '0', '-5'].every(v => sb.tpRuleCheck([], null, { region: '*', regulation: '*', ratio: 1, per: v }).field === 'per'));
ok('con 0 pruebas no hacen falta las unidades', sb.tpRuleCheck([], null, { region: '*', regulation: '*', ratio: '0', per: '' }).ok);
let r = sb.tpRuleSave('2', { region: 'MEXICO', regulation: 'EURO-5', ratio: '3', per: '7501', label: 'MEXICO / *' });
ok('editar sella hora y persona y deja antes y después', r.ok && S.rules[1].ratio === 3 && S.rules[1].per === 7501 && !!S.rules[1].updatedAt && S.rules[1].by === 'Ana' &&
    audits.some(a => a[1] === 'regla_editada' && a[4].before.ratio === 1 && a[4].after.ratio === 3), JSON.stringify(S.rules[1]));
S.rules[1].label = 'Mexico'; sb.tpRuleSave('2', { region: 'MEXICO', regulation: '*', ratio: 3, per: 7501, label: 'Mexico' });
ok('el nombre que escribió una persona se conserva', S.rules[1].label === 'Mexico');
S.rules[0].label = 'USA / SULEV 30'; sb.tpRuleSave(1, { region: 'CANADA', regulation: 'SULEV 30', ratio: 2, per: 15000, label: 'USA / SULEV 30' });
ok('el que puso la app sigue a la regla', S.rules[0].label === 'CANADA / SULEV 30', S.rules[0].label);
sb.tpRuleSave(1, { region: 'USA', regulation: 'SULEV 30', ratio: 2, per: 15000, label: '' });
const na = audits.length;
ok('guardar sin cambios no deja rastro', sb.tpRuleSave(1, { region: 'USA', regulation: 'SULEV 30', ratio: '2', per: '15000', label: '' }).same && audits.length === na);
ok('si otra persona la borró, lo dice', /borró/.test(sb.tpRuleSave(99, { region: '*', regulation: '*', ratio: 1, per: 1 }).msg));
puede = false;
ok('sin plan.manage no escribe', !sb.tpRuleSave(1, { region: 'USA', regulation: 'SULEV 30', ratio: 9, per: 1 }).ok && S.rules[0].ratio === 2);
puede = true;

// ── "Así está bien" no mueve ningún número ──
sb.tpSave();
const req = () => { sb.tpInvalidateCache(); return JSON.stringify(sb.tpGetAnalysis().map(a => [a.desc, a.required, a.deficit]).sort()) + sb.tpCoverageSummary().pct; };
const antes = req();
sb.tpRulesSettle();
ok('"Así está bien" deja escrita la decisión y no cambia lo que se pide', S.rules.some(x => x.region === 'CANADA' && x.ratio === 0) && req() === antes && sb._tpRulesModelNow().pending.length === 0);

// ── Cómo se dice ──
ok('las reglas se leen como frase', sb.tpRuleAsk({ ratio: 1, per: 10000 }) === '1 prueba por cada 10,000 unidades' && sb.tpRuleAsk({ ratio: 0 }) === 'No se le piden pruebas' &&
    sb.tpRuleWho('MEXICO', '*') === 'México · todas las normas' && sb.tpRuleWho('*', '*') === 'Todo lo demás');
ok('un equipo nuevo nace con las reglas del laboratorio, sin comodín', sb.tpDefaultRules().every(x => x.region !== '*') && !/id:12,region:"\*"/.test(fs.readFileSync('js/testplan.js', 'utf8')));

console.log(fail ? '\nreglas: ' + fail + ' falla(s), ' + pass + ' ok' : 'reglas: ' + pass + ' ok');
process.exitCode = fail ? 1 : 0;
