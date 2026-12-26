// [3.48.0] Equipos: primero lo que necesita atención.
const fs = require('fs'), path = require('path'), vm = require('vm');
const S = fs.readFileSync(path.join(__dirname, '..', 'js/inventory.js'), 'utf8');
let bad = 0, n = 0;
const chk = (t, c, x) => { n++; if (!c) bad++; console.log((c ? '  ✓ ' : '  ✗ ') + t + (c ? '' : ' → ' + JSON.stringify(x))); };
const a = S.indexOf('var INV_EQ_OPEN_MAX'), b = S.indexOf('var _invEqOpen = {}');
const st0 = S.indexOf('function invCalStatus('), st1 = S.indexOf('// Próxima fecha de calibración');
const ctx = vm.createContext({ localToday: () => '2026-12-26' });
vm.runInContext(S.slice(st0, st1) + S.slice(a, b), ctx);
const { invEquipModel, invDaysText, invCalText, invEquipAttention, invCalStatus } = ctx;

chk('días, meses y años', [1, 59, 60, 243, 2961].map(invDaysText).join() === '1 día,59 días,2 meses,8 meses,8 años', [1, 59, 60, 243, 2961].map(invDaysText));
chk('vencido en frase', invCalText({ code: 'vencido', days: -12 }) === 'Venció hace 12 días');
chk('vence hoy', invCalText({ code: 'porvencer', days: 0 }) === 'Vence hoy');
chk('vencido en equipo de prueba detiene; en otro, se atiende', invEquipAttention({ code: 'vencido' }, true) === 'detiene' && invEquipAttention({ code: 'vencido' }, false) === 'atender');
chk('fuera a calibrar no pide nada, salvo que no haya regresado', invEquipAttention({ code: 'encalibracion', late: 0 }, true) === '' && invEquipAttention({ code: 'encalibracion', late: 3 }) === 'atender');
chk('vigente y no aplica no piden nada', !invEquipAttention({ code: 'vigente' }, true) && !invEquipAttention({ code: 'noaplica' }));

const E = (id, assetId, next, o) => Object.assign({ id, name: 'Inst ' + id, assetId, requiresCal: 'Si', nextCalDate: next }, o);
const src = { statusOf: invCalStatus, match: (t, q) => t.toLowerCase().includes(q.toLowerCase()),
    assets: [{ id: 'V', name: 'VETS' }, { id: 'D', name: 'Dynamometer', blocksTesting: true }],
    equipment: [E('v1', 'V', '2027-06-01'), E('v2', 'V', '2026-10-01'), E('d1', 'D', '2026-12-01', { critical: 'Si' }), E('d2', 'D', '2026-01-01'),
        E('d3', 'D', '2027-01-10', { critical: 'Si' }), E('s1', 'V', ''), E('f1', 'V', '2026-01-01', { calOut: { at: '2026-12-20', expectedBack: '2027-01-15' } }),
        E('n1', 'V', '', { requiresCal: 'No' }), E('x1', 'nadie', '2026-12-20')] };
let m = invEquipModel(src);
chk('abre en Pendientes, en orden detiene → atender → pronto', m.filter === 'pendientes' && m.sections.map(s => s.key).join() === 'detiene,atender,pronto', m.sections);
chk('cuentas por estado', m.counts.all === 9 && m.counts.pendientes === 6 && m.counts.vencido === 4 && m.counts.sinregistro === 1 && m.counts.encalibracion === 1 && m.counts.vigente === 1 && m.counts.noaplica === 1 && m.counts.porvencer === 1, m.counts);
chk('la suma de los bloques es lo pendiente', m.sections.reduce((s, x) => s + x.n, 0) === m.counts.pendientes);
chk('lo más viejo primero dentro del equipo', m.sections[0].groups[0].items.map(r => r.eq.id).join() === 'd2,d1');
chk('cuenta los críticos vencidos (no los que apenas vencen)', m.sections[0].criticos === 1 && m.sections[2].criticos === 0);
chk('los equipos van del más atrasado al menos; sin fecha no se adelanta', m.sections[1].groups.map(g => g.name).join() === 'VETS,Sin equipo padre' && m.sections[1].groups[0].items.map(r => r.eq.id).join() === 'v2,s1', m.sections[1].groups);
chk('con pocos se ve todo abierto', m.open === true);
chk('dice cuál es el siguiente en vencer', m.next.eq.id === 'v1');
m = invEquipModel(Object.assign({}, src, { q: 'v1' }));
chk('buscar encuentra lo vigente aunque el filtro sea Pendientes', m.filter === 'all' && m.shown === 1 && m.sections[0].groups[0].items[0].eq.id === 'v1', m);
m = invEquipModel(Object.assign({}, src, { q: 'dynamo' }));
chk('buscar por el nombre del equipo', m.shown === 3);
m = invEquipModel(Object.assign({}, src, { filter: 'all' }));
chk('Todos: ninguno se pierde y va en el orden del F11', m.shown === 9 && m.sections[0].groups.map(g => g.name).join() === 'VETS,Dynamometer,Sin equipo padre' && !m.open, m);
chk('"N de M vigentes" no cuenta lo que no requiere calibración', m.sections[0].groups[0].req === 4 && m.sections[0].groups[0].items.length === 5, m.sections[0].groups[0]);
m = invEquipModel(Object.assign({}, src, { equipment: [src.equipment[0]] }));
chk('sin pendientes, nada que mostrar', m.shown === 0 && !m.sections.length);
console.log((bad ? '✗ ' + bad + ' de ' : '✓ ') + n + ' comprobaciones de Equipos'); process.exitCode = bad ? 1 : 0;
