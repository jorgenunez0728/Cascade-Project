// ╔══════════════════════════════════════════════════════════════════════╗
// ║  Operación en seis pasos (3.39.0) — funciones puras                  ║
// ╚══════════════════════════════════════════════════════════════════════╝
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ctx = { console, JSON, Object, Array, String, Number, Math, Date, parseFloat, isNaN, window: {}, document: { addEventListener() {} } };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'opcards.js'), 'utf8'), ctx, { filename: 'opcards.js' });
// Lo que propone la app vive en cop15.js: se toma el código REAL, por bloque.
const cop = fs.readFileSync(path.join(__dirname, '..', 'js', 'cop15.js'), 'utf8');
const fn = (n) => { const m = cop.match(new RegExp('\\nfunction ' + n + '\\([\\s\\S]*?\\n}\\n')); if (!m) throw new Error('falta ' + n); return m[0]; };
const ini = cop.indexOf('var CASCADE_USUAL_FIELDS = {'), fin = cop.indexOf('/** "Todo conforme": marca los puntos');
if (ini < 0 || fin < 0) throw new Error('falta el bloque de propuestas');
vm.runInContext([fn('_histBlank'), fn('_histGetPath'), fn('cascadeSoakHours'), fn('cascadePrecondVerdict'), cop.slice(ini, fin)].join('\n'), ctx);

let pasaron = 0, fallaron = 0;
function ok(nombre, cond, detalle) {
    if (cond) { pasaron++; console.log('  ok  ' + nombre); }
    else { fallaron++; console.log('  FALLA  ' + nombre + (detalle ? ' — ' + detalle : '')); }
}
const J = JSON.stringify;

console.log('\n== opStepsFrom ==');
{
    const defs = [
        { key: 'a', title: 'A', ask: ['odo', 'psi'], auto: ['quien', 'tanque'], extra: ['nota'] },
        { key: 'b', title: 'B', ask: ['tunel', 'vel'], auto: ['cumple'], when: 'testing' }
    ];
    const base = { status: 'in-progress', values: {}, required: { odo: true, psi: true, quien: true, tanque: true, tunel: true, vel: true, cumple: true },
                   present: { vel: false }, proposals: { quien: { value: 'Beto', why: 'tu sesión' } } };
    const r = ctx.opStepsFrom(defs, base);
    ok('lo que la app sabe no se pregunta', r.steps[0].auto.map(x => x.id).join() === 'quien' && r.steps[0].auto[0].pending);
    ok('lo que la app no sabe se pregunta', r.steps[0].ask.join() === 'odo,psi,tanque', J(r.steps[0].ask));
    ok('un paso de la prueba está cerrado hasta iniciarla y no cuenta como pendiente', r.steps[1].locked && r.unlocked === 1 && r.pending.join() === '0');
    ok('y se cierra otra vez cuando ya está en Liberación', ctx.opStepsFrom(defs, Object.assign({}, base, { status: 'ready-release' })).steps[1].locked);
    const t = ctx.opStepsFrom(defs, Object.assign({}, base, { status: 'testing' }));
    ok('al iniciar la prueba se abre', !t.steps[1].locked && t.pending.join() === '0,1');
    ok('un campo que no aplica no se pregunta', t.steps[1].ask.join() === 'tunel,cumple', J(t.steps[1].ask));
    const lleno = ctx.opStepsFrom(defs, Object.assign({}, base, { values: { odo: '0', psi: '33', tanque: '50' } }));
    ok('cero es un valor; falta guardar lo que pone la app', lleno.steps[0].missing.length === 0 && lleno.pending.join() === '0', J(lleno.steps[0]));
    const listo = ctx.opStepsFrom(defs, Object.assign({}, base, { values: { odo: '0', psi: '33', tanque: '50', quien: 'Ana' } }));
    ok('lo ya capturado manda sobre la propuesta', listo.steps[0].auto.find(x => x.id === 'quien').value === 'Ana' && listo.firstPending === -1);
    const abierto = ctx.opStepsFrom(defs, Object.assign({}, base, { values: { quien: 'Ana' }, open: { a: true } }));
    ok('"Cambiar" lo vuelve pregunta', abierto.steps[0].ask.includes('quien') && abierto.steps[0].auto.length === 0);
    const fijo = ctx.opStepsFrom(defs, Object.assign({}, base, { values: { tanque: '50' }, sticky: { a: { tanque: true } } }));
    ok('un campo no desaparece mientras se contesta', fijo.steps[0].ask.includes('tanque'));
    ok('sin datos no truena', ctx.opStepsFrom(null).steps.length === 0 && ctx.opStepsFrom(defs, null).steps.length === 2);
}

console.log('\n== OP_STEPS contra el formulario real ==');
{
    const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
    const ids = [];
    ctx.OP_STEPS.forEach(s => ids.push(...(s.ask || []), ...(s.auto || []), ...(s.extra || [])));
    const huerfanos = ids.filter(id => !html.includes('id="' + id + '"'));
    ok('todo campo de los pasos existe en index.html', huerfanos.length === 0, huerfanos.join());
    ok('ninguno se pide dos veces', new Set(ids).size === ids.length, ids.filter((x, i) => ids.indexOf(x) !== i).join());
    // Cada obligatorio del F05 que se captura en Operación tiene su paso.
    const bloque = cop.slice(cop.indexOf('PDF_REQUIRED_FIELDS = ['), cop.indexOf('];', cop.indexOf('PDF_REQUIRED_FIELDS = [')));
    const op = html.slice(html.indexOf('id="op-emissions-block"'), html.indexOf('id="op-simple-block"'));
    const refs = [...bloque.matchAll(/refId:\s*'([^']+)'/g)].map(m => m[1]).filter(id => op.includes('id="' + id + '"'));
    const sinPaso = refs.filter(id => !ids.includes(id) && !ctx.OP_STEP_HIDDEN.includes(id));
    ok('todo obligatorio del F05 de Operación está en un paso (' + refs.length + ')', refs.length > 30 && sinPaso.length === 0, sinPaso.join());
    ok('son seis pasos', ctx.OP_STEPS.length === 6);
    const preg = ctx.OP_STEPS.reduce((n, s) => n + s.ask.length, 0);
    ok('se pregunta a lo más 28 campos con la app sabiendo lo demás', preg <= 28, String(preg));
}

console.log('\n== cascadeUsualValue ==');
{
    const veh = (id, code, extra, tank, at) => ({ id, status: 'archived', configCode: code, archivedAt: at || '2026-10-01',
        config: Object.assign({ Modelo: 'K4', 'ENGINE CAPACITY': '1.6', REGION: 'EUROPE', 'EMISSION REGULATION': 'PRE-EURO 7' }, extra), testData: { preconditioning: { tankCapacityL: tank } } });
    const yo = { id: 'yo', configCode: 'X1', status: 'registered', config: { Modelo: 'K4', 'ENGINE CAPACITY': '1.6', REGION: 'EUROPE', 'EMISSION REGULATION': 'PRE-EURO 7' } };
    const P = 'testData.preconditioning.tankCapacityL';
    const u = (l, like) => ctx.cascadeUsualValue(l, yo, P, like || 'motor');
    ok('las 3 de la misma configuración coinciden → se propone', J(u([veh(1, 'X1', {}, 50), veh(2, 'X1', {}, 50), veh(3, 'X1', {}, 50)])) === J({ value: 50, n: 3, scope: 'config' }));
    ok('una distinta entre las 3 últimas → se pregunta', u([veh(1, 'X1', {}, 50, '2026-10-01'), veh(2, 'X1', {}, 47, '2026-10-02')]) === null);
    ok('una distinta más vieja que las 3 últimas no estorba', u([veh(0, 'X1', {}, 47, '2026-01-01'), veh(1, 'X1', {}, 50, '2026-10-01'), veh(2, 'X1', {}, 50, '2026-10-02'), veh(3, 'X1', {}, 50, '2026-10-03')]).value === 50);
    ok('configuración nueva: mismo modelo y motor', (u([veh(1, 'Z', {}, 52)]) || {}).scope === 'modelo y motor');
    ok('otro motor no sirve para el tanque', u([veh(1, 'Z', { 'ENGINE CAPACITY': '2.0' }, 52)]) === null);
    ok('por norma: otra región no se mezcla', u([veh(1, 'Z', { REGION: 'MEXICO' }, 52)], 'norma') === null);
    ok('una prueba en curso no es referencia', u([Object.assign(veh(1, 'X1', {}, 50), { status: 'testing' })]) === null);
    ok('sin historia → null', u([]) === null && ctx.cascadeUsualValue(null, { config: {} }, P, 'motor') === null);
}

console.log('\n== opProposals ==');
{
    const v = { id: 'yo', configCode: 'X1', config: { REGION: 'EUROPE' } };
    const p = ctx.opProposals(v, [], { user: 'Beto', now: '2026-12-22T10:00', precondAt: '2026-12-21T09:00', required: { hours: 24, label: '' }, region: 'EUROPE' });
    ok('quién = la sesión', p.op_recep.value === 'Beto' && p.test_responsible.value === 'Beto');
    ok('cuándo = al guardar', p.test_datetime.now === true);
    ok('reposo calculado y cumple', p.soak_time.value === 25 && p.precond_ok.value === 'yes');
    const c = ctx.opProposals(v, [], { user: 'Beto', now: '2026-12-22T10:00', precondAt: '2026-12-22T00:00', required: { hours: 24, label: '' } });
    ok('con reposo corto NO se propone nada: lo contesta una persona', c.soak_time.value === 10 && !c.precond_ok);
    ok('sin preacondicionamiento no inventa reposo', !ctx.opProposals(v, [], { now: '2026-12-22T10:00' }).soak_time);
    const h = [{ id: 1, status: 'archived', configCode: 'X1', config: { REGION: 'MEXICO' }, testData: { testVerification: { mexWaitCheck: 'ok' } } }];
    ok('la verificación FTP75–HWY de México nunca se propone', !ctx.opProposals(v, h, { region: 'MEXICO' }).test_mex_waitcheck && !!ctx.opProposals(v, h, { region: 'EUROPE' }).test_mex_waitcheck);
}

console.log('\n== cascadeCellConforms ==');
{
    ok('en México el capó va abierto; en lo demás, cerrado', ctx.cascadeCellConforms('Mexico').test_hood === 'open' && ctx.cascadeCellConforms('EUROPE').test_hood === 'closed');
    const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
    const malos = ['MEXICO', 'EUROPE'].flatMap(r => Object.entries(ctx.cascadeCellConforms(r))).filter(([id, val]) => {
        const i = html.indexOf('<select id="' + id + '"'); return i < 0 || !html.slice(i, html.indexOf('</select>', i)).includes('value="' + val + '"'); });
    ok('cada valor conforme existe en su lista', malos.length === 0, J(malos));
}

console.log('\n== opCardsWanted ==');
{
    ok('teléfono o tableta → sí, con cualquier rol', ctx.opCardsWanted('auto', true));
    ok('computadora → no', !ctx.opCardsWanted('auto', false));
    ok('encendido a mano → sí en cualquier equipo', ctx.opCardsWanted(true, false));
    ok('apagado a mano → no', !ctx.opCardsWanted(false, true));
}

console.log('\n' + pasaron + ' pasaron, ' + fallaron + ' fallaron');
process.exitCode = fallaron ? 1 : 0;
