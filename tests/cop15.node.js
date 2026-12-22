// ╔══════════════════════════════════════════════════════════════════════╗
// ║  Pruebas de cop15.js — el flujo diario del laboratorio               ║
// ╚══════════════════════════════════════════════════════════════════════╝
//
// `cop15.js` son 7.700 lineas con el doble ciego liberador/aprobador, el PDF
// COP15 (la evidencia regulatoria) y la cascada — y hasta v23.2 tenia CERO
// pruebas, contra las 45 de testplan.js. Era ademas el unico modulo grande que
// no entraba al arnes `vm`, porque lee `db`, que es `let db` en app.js.
//
// Resulta que si entra: basta con declarar los stubs que toca al parsear. Este
// archivo es ese arnes.

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const noop = () => {};
function _el() {
    const e = {
        textContent: '', value: '', innerHTML: '', style: {}, dataset: {}, isConnected: false,
        classList: { add: noop, remove: noop, contains: () => false, toggle: noop },
        setAttribute: noop, getAttribute: () => null, removeAttribute: noop,
        appendChild: noop, removeChild: noop, remove: noop, insertAdjacentHTML: noop,
        addEventListener: noop, removeEventListener: noop, focus: noop, click: noop,
        getBoundingClientRect: () => ({ top: 0, left: 0, width: 0, height: 0 }),
        closest: () => null, contains: () => false, children: [], parentElement: null
    };
    e.querySelector = () => e;
    e.querySelectorAll = () => [];
    return e;
}

const store = {};
const ctx = {
    console, Date, JSON, Object, Array, String, Number, Math, RegExp, Error,
    isNaN, parseInt, parseFloat, setTimeout, clearTimeout, setInterval, clearInterval,
    localStorage: {
        getItem: k => (k in store ? store[k] : null),
        setItem: (k, v) => { store[k] = String(v); },
        removeItem: k => { delete store[k]; }
    },
    document: {
        getElementById: () => null, querySelector: () => null, querySelectorAll: () => [],
        createElement: () => _el(), addEventListener: noop, body: _el(), documentElement: _el()
    },
    navigator: { userAgent: 'node' },
    // Dependencias que cop15.js toca al parsear (viven en app.js).
    debounce: f => f, autoSaveInit: noop, tokenColor: () => '#000',
    showToast: noop, showModal: noop, showConfirm: noop, saveDB: () => true,
    auditLog: noop, escapeHtml: s => String(s), emitEvent: noop,
    CASCADE_TOOLTIPS: {}, allConfigurations: [],
    // Vive en app.js; cop15 la usa dentro de validatePdfCompleteness.
    isEmissionsPurpose: p => /emisiones/i.test(String(p || '')),
    getRegulationProfile: () => null, localDateStr: d => new Date(d || Date.now()).toISOString().slice(0, 10),
    db: { vehicles: [], lastId: 0 },
    // Vive en app.js; toSI/fromSI la usan.
    UNIT_CONVERSION: { lb_to_kg: 0.45359237, kg_to_lb: 2.20462262, lbf_to_N: 4.4482216153, N_to_lbf: 0.2248089431, mph_to_kmh: 1.609344, kmh_to_mph: 0.6213711922 }
};
ctx.window = ctx;
ctx.globalThis = ctx;
vm.createContext(ctx);
// [2.30.0] Qué es "en curso"/"histórico" vive en app.js: se toma del código real.
vm.runInContext(/var VEHICLE_STATUS_HISTORIC = [\s\S]*?\nfunction vehicleListDate\(v\) \{[\s\S]*?\n\}/.exec(fs.readFileSync(path.join(__dirname, '..', 'js', 'app.js'), 'utf8'))[0], ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'cop15.js'), 'utf8'),
                ctx, { filename: 'cop15.js' });

let pasaron = 0, fallaron = 0;
function ok(nombre, cond, detalle) {
    if (cond) { pasaron++; console.log('  ok  ' + nombre); }
    else { fallaron++; console.log('  FALLA  ' + nombre + (detalle ? ' — ' + detalle : '')); }
}

// ── _libNormalizeVal: cifras significativas, no decimales fijos ────────────
console.log('\n== _libNormalizeVal ==');
{
    const n = ctx._libNormalizeVal;
    ok('vacio, null y undefined son null', n('') === null && n(null) === null && n(undefined) === null);
    ok('lo que no es numero es null', n('abc') === null);
    ok('acepta la coma decimal (teclado es-MX)', n('0,0013') === 0.0013);
    ok('el cero se conserva', n(0) === 0 && n('0') === 0);

    // El defecto de v18.2: redondear a 3 DECIMALES hacia 0.001 daba por
    // coincidentes 0.0013 y 0.0014 en el doble ciego. Los gases viven en 1e-3 g/km.
    ok('0.0013 y 0.0014 NO colapsan al mismo valor', n('0.0013') !== n('0.0014'),
        n('0.0013') + ' vs ' + n('0.0014'));
    ok('conserva magnitudes de 1e-3', n('0.0013') === 0.0013);
}

// ── _libValuesMatch: la comparacion del doble ciego ────────────────────────
console.log('\n== _libValuesMatch: doble ciego ==');
{
    const m = ctx._libValuesMatch;
    ok('valores identicos coinciden', m('0.0130', '0.013') === true);
    // A 3 cifras significativas 0.013049 -> 0.0130 y 0.013051 -> 0.0131: SI difieren.
    // La tolerancia esta en la 4a cifra, no en la 3a.
    ok('coincide a 3 cifras significativas', m('0.0130491', '0.0130499') === true,
        'n=' + ctx._libSigFig(ctx._libNormalizeVal('0.0130491'), 3) + ' vs ' + ctx._libSigFig(ctx._libNormalizeVal('0.0130499'), 3));
    ok('una diferencia en la 3a cifra NO coincide', m('0.013049', '0.013051') === false);
    ok('una diferencia real NO coincide', m('0.0013', '0.0014') === false);
    ok('con la coma decimal tambien', m('0,013', '0.013') === true);
    ok('dos vacios coinciden', m('', '') === true);
    ok('vacio contra un numero NO coincide', m('', '0.013') === false);
    // [2.27.1] El caso reportado: VETS 6.389859, el reporte impreso dice 6.4.
    ok('6.4 tecleado coincide con 6.389859 de VETS', m('6.4', '6.389859') === true);
    ok('y al reves (el liberador redondeó, el aprobador trae todo)', m('6.389859', '6.4') === true);
    ok('6.3 NO coincide con 6.389859', m('6.3', '6.389859') === false);
    ok('piso de 2 cifras: "6" contra 6.39 NO coincide', m('6', '6.389859') === false);
    ok('CO2: 126 vs 134 sigue sin coincidir (con 2 cifras fijas daria 130 = 130)', m('126', '134') === false);
    ok('CO2: 126.4 coincide con 126.367152', m('126.4', '126.367152') === true);
    ok('un entero redondo cuenta sus ceros: 130 NO coincide con 126.37', m('130', '126.37') === false);
    ok('NOx 0.0064 coincide con 0.00643310999', m('0.0064', '0.00643310999') === true);
    ok('techo de 3 cifras: 6.38986 vs 6.38912 coinciden (6.39)', m('6.38986', '6.38912') === true);
}

// ── _libVerifyApproverMatch: el candado, ya en la capa de datos ────────────
console.log('\n== _libVerifyApproverMatch: el candado de aprobacion ==');
{
    const v = ctx._libVerifyApproverMatch;
    const perfil = { gases: [ { field: 'CO', label: 'CO' }, { field: 'NOx', label: 'NOx' } ] };

    ok('coinciden los dos gases -> ok',
        v(perfil, { CO: '0.5', NOx: '0.013' }, { CO: '0.5', NOx: '0.013' }).ok === true);

    const dif = v(perfil, { CO: '0.5', NOx: '0.014' }, { CO: '0.5', NOx: '0.013' });
    ok('un gas distinto -> NO ok', dif.ok === false);
    ok('dice CUAL gas no coincide', dif.mismatches.join() === 'NOx', JSON.stringify(dif));

    const falta = v(perfil, { CO: '0.5', NOx: null }, { CO: '0.5', NOx: '0.013' });
    ok('un gas sin capturar -> NO ok', falta.ok === false);
    ok('lo reporta como FALTANTE, no como desacuerdo',
        falta.missing.join() === 'NOx' && falta.mismatches.length === 0, JSON.stringify(falta));

    ok('un gas que el liberador no capturo no cuenta como desacuerdo',
        v(perfil, { CO: '0.5', NOx: '0.013' }, { CO: '0.5' }).ok === true);

    ok('sin perfil de limites no hay nada que verificar',
        v(null, {}, {}).sinPerfil === true && v(null, {}, {}).ok === true);

    // Es PURA: mismos argumentos, mismo resultado, sin DOM de por medio.
    const a = v(perfil, { CO: '1', NOx: '2' }, { CO: '1', NOx: '9' });
    const b = v(perfil, { CO: '1', NOx: '2' }, { CO: '1', NOx: '9' });
    ok('es pura (mismos argumentos -> mismo resultado)', JSON.stringify(a) === JSON.stringify(b));
}

// ── validatePdfCompleteness: la evidencia regulatoria ──────────────────────
console.log('\n== validatePdfCompleteness ==');
{
    ok('PDF_REQUIRED_FIELDS existe y tiene campos', Array.isArray(ctx.PDF_REQUIRED_FIELDS) && ctx.PDF_REQUIRED_FIELDS.length > 0,
        'n=' + (ctx.PDF_REQUIRED_FIELDS || []).length);
    ok('cada campo declara path y label',
        (ctx.PDF_REQUIRED_FIELDS || []).every(f => f && f.path && f.label));

    const vacio = ctx.validatePdfCompleteness({ vin: 'KNA0001', purpose: 'COP-Emisiones', testData: {} });
    ok('un vehiculo vacio NO esta completo', vacio && vacio.ok === false, JSON.stringify(vacio && vacio.ok));
    ok('y enumera lo que falta', vacio && Array.isArray(vacio.missing) && vacio.missing.length > 0);
    ok('no revienta con un vehiculo nulo', (() => {
        try { return ctx.validatePdfCompleteness(null).ok === false; } catch (e) { return false; }
    })());
    ok('cada faltante dice su label y su seccion',
        vacio.missing.every(m => m && m.label && m.section), JSON.stringify(vacio.missing.slice(0, 3)));
}

// ── _libValueImplausible: avisa, nunca bloquea ─────────────────────────────
console.log('\n== _libValueImplausible ==');
{
    const imp = ctx._libValueImplausible;
    if (typeof imp !== 'function') { ok('_libValueImplausible existe', false); }
    else {
        ok('un CO normal es plausible', imp('CO', 0.5) === false);
        ok('un CO absurdo se marca', imp('CO', 9999) === true);
        ok('un gas desconocido no se marca', imp('XYZ', 12345) === false);
    }
}

// ── _pdfSafe: el PDF COP15-F05 solo sabe WinAnsi ─────────────────────────
// "≤ 1  PASA" salía como `"d 1 P A S A` y "CO₂" como "C O ,": un carácter fuera
// de WinAnsi hace que jsPDF espacie la cadena entera.
console.log('\n== _pdfSafe ==');
{
    const f = ctx._pdfSafe;
    ok('≤ se vuelve <=', f('≤ 1  PASA') === '<= 1  PASA');
    ok('subíndices a dígitos (CO₂, NOₓ)', f('CO₂') === 'CO2' && f('NOₓ') === 'NOx');
    ok('acentos y ñ se conservan (Latin-1)', f('Liberación Núñez') === 'Liberación Núñez');
    ok('guion largo, ³ y · se conservan (sí están en WinAnsi)', f('— m³/min · x') === '— m³/min · x');
    ok('lo que no tiene equivalente sale como ? visible, no desaparece', f('ok 🚗') === 'ok ?');
    ok('null/undefined dan cadena vacía', f(null) === '' && f(undefined) === '');
}

// ── releaseChecklistRows: checklist de liberación del F05 ─────────────────
console.log('\n== releaseChecklistRows ==');
{
    const rows = ctx.releaseChecklistRows;
    const veh = (region, cl) => ({ purpose: 'COP-Emisiones', config: { REGION: region }, testData: cl ? { releaseChecklist: cl } : {} });
    const byKey = (st, k) => st.objects.concat(st.docs).find(r => r.key === k);

    const mx = rows(veh('MEXICO'));
    ok('Solo Europa fuera de Europa = No aplica automático',
        byKey(mx, 'obfcm').value === 'na' && byKey(mx, 'obfcm').auto && byKey(mx, 'coast').value === 'na');
    ok('Solo Cert. MX en México NO se autollena (región MX no implica certificación)',
        byKey(mx, 'f02').value === '' && !byKey(mx, 'f02').auto);

    const eu = rows(veh('EUROPE'));
    ok('Solo Cert. MX fuera de México = No aplica automático', byKey(eu, 'f03').value === 'na' && byKey(eu, 'f03').auto);
    ok('Solo Europa en Europa se pide al liberador', byKey(eu, 'obfcm').value === '' && !byKey(eu, 'obfcm').auto);
    ok('los objetos NUNCA se autollenan como retirados', eu.objects.every(r => r.value === '' && !r.auto));
    ok('Hoja F05 completa la decide el validador, no el técnico', byKey(eu, 'f05').auto === true);

    const hecho = rows(veh('EUROPE', { objects: { kds: 'ok', cardaq: 'na' }, docs: { vets: 'ok' } }));
    ok('lo capturado se lee', byKey(hecho, 'kds').value === 'ok' && byKey(hecho, 'cardaq').value === 'na' && byKey(hecho, 'vets').value === 'ok');
    ok('missing lista lo que falta', hecho.missing.some(r => r.key === 'remote') && !hecho.missing.some(r => r.key === 'kds'));

    // F05 "Completa" solo sin NINGÚN pendiente
    const lleno = { purpose: 'COP-Emisiones', status: 'ready-release', config: { REGION: 'EUROPE' }, testData: {} };
    ctx.PDF_REQUIRED_FIELDS.forEach(f => ctx._histSetPath(lleno, f.path, f.num ? 1 : 'x'));
    lleno.testData.testVerification.fanMode = 'speed_follow';
    const f05SinFirma = byKey(rows(lleno), 'f05');
    ok('F05 con solo firmas/gases pendientes: no dice Completa pero no bloquea el envío',
        f05SinFirma.value === '' && f05SinFirma.blocking === false && !rows(lleno).missing.some(r => r.key === 'f05'));
    const f05Falta = byKey(rows(veh('EUROPE')), 'f05');
    ok('F05 con campos de formulario vacíos bloquea', f05Falta.value === '' && f05Falta.blocking === true);
    const _vpc = ctx.validatePdfCompleteness;
    ctx.validatePdfCompleteness = () => ({ ok: true, missing: [] });
    const f05Ok = byKey(rows(lleno), 'f05');
    ctx.validatePdfCompleteness = _vpc;
    ok('F05 sin ningún pendiente = Completa', f05Ok.value === 'ok' && f05Ok.okText === 'Completa');

    // SOC al iniciar prueba: obligatorio en curso; pendiente SUAVE en lo liberado antes
    const soc = ctx.PDF_REQUIRED_FIELDS.find(f => f.path === 'testData.testVerification.batterySocPct');
    ok('SOC de prueba está en el descriptor de obligatorios', !!soc);
    ok('SOC de prueba es obligatorio en un vehículo sin liberar', soc.soft({}, { status: 'ready-release', testData: {} }) === false);
    const viejo = { status: 'archived', archivedAt: '2026-09-10T12:00:00', testData: { signatures: { releaser: { signedAt: '2026-09-10T11:00:00' } } } };
    ok('en una prueba liberada antes del checklist el SOC es pendiente suave', soc.soft({}, viejo) === true);
    const _vp = ctx.validatePdfCompleteness(Object.assign({ purpose: 'COP-Emisiones', config: {} }, viejo));
    ok('un pendiente suave no bloquea (va en soft, no en missing)',
        _vp.soft.some(m => /SOC de batería al iniciar/.test(m.label)) && !_vp.missing.some(m => /SOC de batería al iniciar/.test(m.label)));

    // Pruebas anteriores al checklist: se asienta solo (derivado, no escrito)
    ok('liberado antes del ' + ctx.RELEASE_CHECKLIST_SINCE + ' = anterior al checklist', ctx.releaseIsBeforeChecklist(viejo) === true);
    const hoy = { status: 'pending-approval', testData: { signatures: { releaser: { signedAt: new Date().toISOString() } } } };
    ok('liberado hoy NO es anterior al checklist', ctx.releaseIsBeforeChecklist(hoy) === false);
    ok('sin liberar NO es anterior al checklist', ctx.releaseIsBeforeChecklist({ status: 'ready-release', testData: {} }) === false);
    ok('archivado muy viejo sin fechas SÍ es anterior', ctx.releaseIsBeforeChecklist({ status: 'archived', testData: {} }) === true);
    // [3.2.1] Caso real (3KPFX51BXTE290469): prueba del 13-feb archivada el 9-oct, firma
    // del liberador capturada en Completar (fecha de hoy, retro). Antes salía en blanco.
    const tardio = { status: 'archived', purpose: 'COP-Emisiones', config: { REGION: 'EUROPE' }, archivedAt: '2026-10-09T18:00:00',
        testData: { testDatetime: '2026-02-13T09:30', signatures: { releaser: { signedAt: '2026-10-12T10:00:00', retro: true } },
                    releaseChecklist: { retro: true, by: 'X', at: '2026-10-12T10:00:00' } } };
    ok('prueba de febrero archivada en octubre = anterior al checklist', ctx.releaseIsBeforeChecklist(tardio) === true);
    const stT = rows(tardio);
    ok('prueba tardía: ningún objeto ni evidencia queda en blanco',
        stT.objects.concat(stT.docs).filter(r => r.key !== 'f05').every(r => r.value === 'ok' || r.value === 'na'),
        JSON.stringify(stT.objects.concat(stT.docs).map(r => r.key + '=' + r.value)));
    ok('prueba tardía de Europa: OBFCM y Coast/Down Adjunto, F02/F03 No aplica',
        byKey(stT, 'obfcm').value === 'ok' && byKey(stT, 'coast').value === 'ok' && byKey(stT, 'f02').value === 'na');
    const retroSola = { status: 'archived', archivedAt: '2026-09-10T12:00:00',
        testData: { signatures: { releaser: { signedAt: '2026-10-12T10:00:00', retro: true } } } };
    ok('una firma retroactiva no mueve la fecha de liberación', ctx.releaseIsBeforeChecklist(retroSola) === true);
    const enLib = { status: 'ready-release', testData: { testDatetime: '2026-02-13T09:30' } };
    ok('en Liberación nunca se asienta solo aunque la prueba sea vieja', ctx.releaseIsBeforeChecklist(enLib) === false);
    const nueva = { status: 'archived', archivedAt: '2026-10-05T12:00:00',
        testData: { testDatetime: '2026-10-01T09:00', signatures: { releaser: { signedAt: '2026-10-02T10:00:00' } } } };
    ok('prueba nueva (octubre) NO se asienta sola', ctx.releaseIsBeforeChecklist(nueva) === false);
    const vMx = Object.assign({ purpose: 'COP-Emisiones', config: { REGION: 'MEXICO' } }, JSON.parse(JSON.stringify(viejo)));
    const stMx = rows(vMx);
    ok('prueba vieja: objetos asentados como Retirado y marcados legacy',
        stMx.objects.every(r => r.value === 'ok' && r.legacy) && stMx.legacy === true);
    ok('prueba vieja en México: Cert. MX queda No aplica', byKey(stMx, 'f02').value === 'na');
    // La fila F05 NO se asienta sola: depende de que el formulario esté lleno de verdad.
    ok('prueba vieja: solo queda pendiente la F05 (si faltan campos reales)',
        stMx.missing.length === 1 && stMx.missing[0].key === 'f05' && !byKey(stMx, 'f05').legacy);
    ok('el derivado NO se escribe en el vehículo', !vMx.testData.releaseChecklist);
    vMx.testData.releaseChecklist = { objects: { cardaq: 'na' } };
    const stMx2 = rows(vMx);
    ok('lo corregido a mano manda sobre lo automático',
        byKey(stMx2, 'cardaq').value === 'na' && !byKey(stMx2, 'cardaq').legacy && byKey(stMx2, 'kds').legacy);

    const forzado = rows(veh('CANADA', { docs: { obfcm: 'ok' } }));
    ok('una regla automática gana sobre un valor guardado a mano', byKey(forzado, 'obfcm').value === 'na');
}

// ── v23.4: vacío ≠ 0 en el dinamómetro ────────────────────────────────────
console.log('\n== dinamómetro: vacío no es 0 ==');
{
    const si = ctx.toSI({ etw: null, tA: 100, dA: null, tB: 0, dB: null, tC: null, dC: null }, 'EN');
    ok('toSI conserva null (antes null*k daba 0)', si.etw === null && si.dA === null);
    ok('toSI convierte los números', Math.abs(si.tA - 100 * 4.4482216) < 0.01);
    ok('toSI conserva un 0 real de Target B (f1 = 0 es legítimo)', si.tB === 0);

    const base = () => { const v = { purpose: 'COP-Emisiones', status: 'ready-release', config: {}, testData: {} };
        ctx.PDF_REQUIRED_FIELDS.forEach(f => ctx._histSetPath(v, f.path, f.num ? 1 : 'x'));
        v.testData.testVerification.fanMode = 'speed_follow'; return v; };
    const nuevo = base(); nuevo.testData.etw = 0;
    ok('ETW = 0 en una prueba nueva es FALTANTE (bloquea)', ctx.validatePdfCompleteness(nuevo).missing.some(m => m.label === 'ETW'));
    const viejo = base(); viejo.testData.etw = 0; viejo.status = 'archived'; viejo.archivedAt = '2026-09-01T10:00:00';
    const cv = ctx.validatePdfCompleteness(viejo);
    ok('ETW = 0 en una prueba vieja es pendiente SUAVE (no bloquea su PDF)',
        !cv.missing.some(m => m.label === 'ETW') && cv.soft.some(m => m.label === 'ETW'));
    const b0 = base(); b0.testData.targetB = 0;
    ok('Target B = 0 NO se toma como vacío', !ctx.validatePdfCompleteness(b0).missing.some(m => m.label === 'Target B'));
}

// ── v23.4: cascadeFrequentValues ─────────────────────────────────────────
console.log('\n== cascadeFrequentValues ==');
{
    const f = ctx.cascadeFrequentValues;
    const A = (id, cfg, tank, at, status) => ({ id, configCode: cfg, status: status || 'archived', archivedAt: at, testData: { preconditioning: { tankCapacityL: tank } } });
    const vs = [A(1, 'C1', 42, '2026-09-01'), A(2, 'C1', 42, '2026-09-02'), A(3, 'C1', 50, '2026-09-10'),
                A(4, 'C2', 60, '2026-09-11'), A(5, 'C1', 99, '2026-09-12', 'testing'), A(6, 'C1', 0, '2026-09-13'), A(7, 'C1', '', '2026-09-14')];
    const r = f(vs, 'C1', 'testData.preconditioning.tankCapacityL', { skipZero: true });
    ok('el más repetido va primero', r[0].value === 42 && r[0].count === 2);
    ok('solo la misma configuración y solo archivados', !r.some(x => x.value === 60 || x.value === 99));
    ok('ignora vacíos y, con skipZero, los ceros', !r.some(x => x.value === 0) && r.length === 2);
    const last = f(vs, 'C1', 'testData.preconditioning.tankCapacityL', { mode: 'last', skipZero: true });
    ok('mode last = el archivado más reciente con dato', last.length === 1 && last[0].value === 50);
    ok('excludeId saca al vehículo actual', !f(vs, 'C1', 'testData.preconditioning.tankCapacityL', { excludeId: 3 }).some(x => x.value === 50));
    ok('sin configuración → nada', f(vs, '', 'x').length === 0);
}

// ── v23.4: reposo derivado ────────────────────────────────────────────────
console.log('\n== cascadeSoakHours / cascadePrecondVerdict ==');
{
    const h = ctx.cascadeSoakHours;
    ok('20 h entre 08:00 y 04:00 del día siguiente', h('2026-09-20T08:00', '2026-09-21T04:00') === 20);
    ok('redondea a un decimal', h('2026-09-20T08:00', '2026-09-20T20:20') === 12.3);
    ok('falta una fecha → null', h('', '2026-09-21T04:00') === null && h('2026-09-20T08:00', null) === null);
    ok('prueba ANTES del precond → null (no se inventa un número)', h('2026-09-21T08:00', '2026-09-20T08:00') === null);
    const v = ctx.cascadePrecondVerdict;
    ok('20 h ≥ 12 h → Sí cumple', v(20, { hours: 12, label: 'x' }).value === 'yes');
    ok('10 h < 12 h → No cumple', v(10, { hours: 12, label: 'x' }).value === 'no');
    ok('justo en el límite cumple', v(12, { hours: 12, label: 'x' }).value === 'yes');
    ok('sin reposo o sin regla → sin sugerencia', v(null, { hours: 12 }) === null && v(20, null) === null);
}

// ── v23.4: el PDF imprime nombres, no códigos ──────────────────────────────
console.log('\n== cascadeValueLabel ==');
{
    const L = ctx.cascadeValueLabel;
    ok('PemexPremium → Premium Mexicana', L('fuel', 'PemexPremium') === 'Premium Mexicana');
    ok('UDDS → FTP Fase 1 y 2', L('cycle', 'UDDS') === 'FTP Fase 1 y 2');
    ok('0.125 → 1/8 (la foto del F05 decía "(0.125)")', L('fraction', 0.125) === '1/8' && L('fraction', '0.125') === '1/8');
    ok('un valor de "Otro…" sale tal cual', L('fuel', 'Gasolina E5 prueba') === 'Gasolina E5 prueba');
    ok('vacío → vacío', L('fuel', '') === '' && L('fuel', null) === '');
}

// ── [2.4.0] ✏️ Corregir alta ───────────────────────────────────────────────
console.log('\n== vinCheckDigit / altaConfigFromCatalog ==');
{
    ok('VIN válido con su dígito correcto', ctx.vinCheckDigit('1M8GDM9AXKP042788').valid === true);
    ok('dígito equivocado se detecta y dice cuál esperaba',
        ctx.vinCheckDigit('1M8GDM9A1KP042788').valid === false && ctx.vinCheckDigit('1M8GDM9A1KP042788').expected === 'X');
    ok('VIN incompleto: no aplica (null)', ctx.vinCheckDigit('KNA123').valid === null);
    ok('I, O, Q no son válidos', ctx.vinCheckDigit('KNA6BA1D5T10000IO').valid === null);
    const cfg = ctx.altaConfigFromCatalog({ codigo_config_text: 'X1', Modelo: 'SELTOS', 'BODY TYPE': 'WGN', REGION: '' },
                                          ['Modelo', 'BODY TYPE', 'REGION']);
    ok('solo columnas de la cascada, sin código ni vacíos', JSON.stringify(cfg) === '{"Modelo":"SELTOS","BODY TYPE":"WGN"}');
}

console.log('\n== vehicleAltaCorrectionPlan ==');
{
    const P = ctx.vehicleAltaCorrectionPlan;
    const base = (status, extra) => Object.assign({
        id: 7, vin: '1M8GDM9AXKP042788', status, configCode: 'C-5DR',
        config: { Modelo: 'SELTOS', 'BODY TYPE': '5DR', 'EMISSION REGULATION': 'EURO-6', REGION: 'EUROPE' },
        testData: {}
    }, extra || {});
    const wgn = { Modelo: 'SELTOS', 'BODY TYPE': 'WGN', 'EMISSION REGULATION': 'EURO-6', REGION: 'EUROPE' };
    const otraReg = { Modelo: 'SELTOS', 'BODY TYPE': 'WGN', 'EMISSION REGULATION': 'SULEV 30', REGION: 'USA' };
    const fam = v => (v.config || {})['BODY TYPE'] + '|' + (v.config || {})['EMISSION REGULATION'];

    let r = P(base('in-progress'), { configCode: 'C-WGN', config: wgn }, { vehicles: [], famKeyOf: fam });
    ok('en curso: 5DR → WGN se permite sin firma', r.ok && !r.requiresSignature && r.perm === 'test.register');
    ok('lista el cambio de carrocería con antes y después',
        r.changes.some(c => c.campo === 'Carrocería' && c.key === 'BODY TYPE' && c.antes === '5DR' && c.despues === 'WGN'));
    ok('avisa que cambia la familia CoP', r.famChanged && r.warnings.some(w => /familia CoP/.test(w)));

    r = P(base('in-progress'), {}, { vehicles: [] });
    ok('sin cambios no se guarda', !r.ok && /No hay cambios/.test(r.errors[0]));

    r = P(base('in-progress'), { vin: 'KNA123' }, { vehicles: [] });
    ok('VIN inválido se rechaza con el porqué', !r.ok && /17 caracteres/.test(r.errors[0]));
    r = P(base('in-progress'), { vin: '1M8GDM9A1KP042788' }, { vehicles: [] });
    ok('dígito verificador malo: avisa pero no bloquea', r.ok && r.warnings.some(w => /dígito verificador/.test(w)));
    r = P(base('in-progress'), { vin: 'KNA6BA1D5T1000065' }, { vehicles: [{ id: 9, vin: 'KNA6BA1D5T1000065', status: 'ready-release' }] });
    ok('no se puede tomar el VIN de otro vehículo EN CURSO', !r.ok && /EN CURSO/.test(r.errors[0]));
    r = P(base('in-progress'), { vin: 'KNA6BA1D5T1000065' }, { vehicles: [{ id: 9, vin: 'KNA6BA1D5T1000065', status: 'archived' }] });
    ok('un VIN con pruebas archivadas: re-ensayo, solo aviso', r.ok && r.warnings.some(w => /re-ensayo/.test(w)));

    r = P(base('pending-approval', { testData: { signatures: { releaser: { dataUrl: 'x' } } } }), { configCode: 'C-WGN', config: wgn }, { vehicles: [] });
    ok('enviado a aprobación: pide firma de quien libera, misma regulación → sin regresar',
        r.ok && r.requiresSignature && r.perm === 'test.release' && !r.resetRelease);
    r = P(base('pending-approval', { testData: { signatures: { releaser: { dataUrl: 'x' } } } }), { configCode: 'C-US', config: otraReg }, { vehicles: [] });
    ok('enviado a aprobación + otra regulación → regresa a Listo para liberar', r.ok && r.resetRelease && r.regChanged);

    r = P(base('archived'), { configCode: 'C-WGN', config: wgn }, { vehicles: [] });
    ok('archivado, misma regulación (el caso WGN/5DR): se permite con firma', r.ok && r.requiresSignature && r.perm === 'test.retro_edit');
    r = P(base('archived'), { configCode: 'C-US', config: otraReg }, { vehicles: [] });
    ok('archivado + otra regulación: NO se permite y dice por qué', !r.ok && /volver a evaluar/.test(r.errors[0]));
    r = P(base('archived', { regulationOverride: { name: 'EURO-6' } }), { configCode: 'C-US', config: otraReg }, { vehicles: [] });
    ok('con regulación elegida a mano al liberar, la config no la mueve', r.ok && !r.regChanged);
    r = P(base('in-progress', { homolog: { mcCode: 'MC1', f0: 100 } }), { configCode: 'C-WGN', config: wgn }, { vehicles: [] });
    ok('Europa con ficha de homologación: pide revisarla', r.warnings.some(w => /homologación/.test(w)));

    // [3.22.0] El propósito se corrige aquí, sin cambiar de formato.
    r = P(base('archived', { purpose: 'COP-Emisiones' }), { purpose: 'EO-Emisiones' }, { vehicles: [] });
    ok('archivado: CoP → EO se permite con firma y queda en los cambios', r.ok && r.purposeChanged && r.requiresSignature &&
        r.changes.some(c => c.campo === 'Propósito' && c.key === 'purpose'));
    r = P(base('in-progress', { purpose: 'COP-Emisiones' }), { purpose: 'COP-OBD2' }, { vehicles: [] });
    ok('emisiones → OBD cambia el formato: no es corrección de alta', !r.ok && /formato/.test(r.errors[0]));
    r = P(base('in-progress', { purpose: 'COP-Emisiones' }), { purpose: 'COP-Emisiones' }, { vehicles: [] });
    ok('el mismo propósito no es un cambio', !r.ok && /No hay cambios/.test(r.errors[0]));
    ok('formatos: emisiones / simple / training', ctx.altaPurposeGroup('ND-Emisiones') === 'emisiones' && ctx.altaPurposeGroup('Investigacion') === 'simple');
}

// ── [3.9.1] Revisión del F05 según el día de la hoja ──────────────────────
console.log('\n== f05RevisionFor / f05RefDay ==');
{
    const R = ctx.f05RevisionFor, D = ctx.f05RefDay;
    ok('prueba de marzo 2026 = Rev 7 del 28-11-2025', R('2026-03-10').rev === '7' && R('2026-03-10').emission === '28-11-2025');
    ok('el 3 de mayo todavía es Rev 7', R('2026-05-03').rev === '7');
    ok('desde el 4 de mayo = Rev 8 del 04-05-2026', R('2026-05-04').rev === '8' && R('2026-05-04').emission === '04-05-2026');
    ok('sin fecha = la vigente hoy', R('', null, '2026-10-15').rev === '8');
    ok('antes de la primera revisión conocida = la más vieja (no se inventa)', R('2025-06-01').rev === '7');
    ok('una revisión nueva al final entra en vigor sola',
        R('2027-02-01', ctx.F05_REVISIONS.concat([{ rev: '9', since: '2027-01-15', emission: '15-01-2027' }])).rev === '9');
    // Caso del laboratorio: prueba de febrero archivada en octubre con firma retroactiva.
    const tardio = { status: 'archived', archivedAt: '2026-10-09T18:00:00',
        testData: { datetime: '2026-02-12T08:00', testDatetime: '2026-02-13T09:30',
                    signatures: { releaser: { signedAt: '2026-10-12T10:00:00', retro: true } } } };
    ok('el día de la hoja es el más antiguo (recepción), no el archivado', D(tardio) === '2026-02-12');
    ok('prueba tardía imprime Rev 7', R(D(tardio)).rev === '7');
    const retro = { archivedAt: '2026-10-09T18:00:00', testData: { signatures: { releaser: { signedAt: '2026-01-01T10:00:00', retro: true } } } };
    ok('una firma retroactiva no fecha la hoja', D(retro) === '2026-10-09');
    ok('sin fechas = vacío', D({ testData: {} }) === '' && D(null) === '');
    const nueva = { testData: { datetime: '2026-09-18T15:00:00', testDatetime: '2026-09-20T16:01:00' } };
    ok('prueba de septiembre 2026 imprime Rev 8', R(D(nueva)).rev === '8');
}

console.log('\n== [3.18.0] Cambios cruzados: nombre del campo y qué se puede recuperar ==');
{
    ok('una ruta del F05 lleva su nombre', ctx.vehicleFieldLabel('testData.odometer') === 'Odómetro');
    ok('el checklist se nombra por su sección', /^Checklist de liberación/.test(ctx.vehicleFieldLabel('testData.releaseChecklist.objetos')));
    ok('el estado es "Estado"', ctx.vehicleFieldLabel('status') === 'Estado');
    ok('una ruta desconocida se muestra tal cual', ctx.vehicleFieldLabel('raro.x') === 'raro.x');
    const R = ctx.vehicleLostValueRestorable;
    ok('un dato de captura se puede recuperar', R('testData.odometer') && R('testData.releaseChecklist.objetos'));
    ok('firmas, gases (doble ciego), VETS, revisión y el estado NO', !R('testData.signatures.releaser') && !R('testData.gasResults.liberador') &&
        !R('testData.vets.testRef') && !R('testData.review') && !R('status'));
}

console.log('\n[3.19.0] Repintar por un cambio remoto (cascadeRepaintPlan)');
{
    const P = ctx.cascadeRepaintPlan;
    const loaded = { '#a': '1', '#b': '2', '#c': '3', 'gas|CO': '' };
    const mine   = { '#a': '1', '#b': '20', '#c': '30', 'gas|CO': '0.5' };   // tocó b, c y CO
    const fresh  = { '#a': '9', '#b': '2', '#c': '7', 'gas|CO': '' };       // otro equipo cambió a y c
    const dirty  = { '#b': true, '#c': true, 'gas|CO': true };
    const r = P(loaded, mine, fresh, dirty);
    ok('lo que la persona tocó se conserva (b, c y el gas tecleado)', r.keep.slice().sort().join(',') === '#b,#c,gas|CO', r.keep.join(','));
    ok('lo que cambió otro equipo y aquí no se tocó se marca (a)', r.flash.join(',') === '#a', r.flash.join(','));
    ok('los dos cambiaron el mismo campo (c): se pregunta', r.clash.length === 1 && r.clash[0].key === '#c' && r.clash[0].mine === '30' && r.clash[0].theirs === '7', JSON.stringify(r.clash));
    ok('sin cambio remoto no hay nada que marcar', P(loaded, loaded, loaded, {}).flash.length === 0);
    ok('el otro equipo llegó al mismo valor que el mío: no es choque', P({ '#x': '1' }, { '#x': '5' }, { '#x': '5' }, { '#x': true }).clash.length === 0);
    ok('un campo que ya no existe en pantalla no se toca', P({}, {}, { '#n': '1' }, {}).flash.length === 0);
}

console.log('\n[3.38.2] Operadores, doble ciego y línea de tiempo');
{
    const O = ctx.operatorNamesFor;
    ok('se ofrecen los operadores ACTIVOS del panel, no los del código',
        O([{ name: 'Beto' }, { name: 'Gaby', active: false }, { name: ' Ana ' }], ['Fijo'], '').join() === 'Beto,Ana');
    ok('quien tiene la sesión siempre aparece, una sola vez', O([{ name: 'Beto' }], [], 'Sara').join() === 'Beto,Sara' && O([{ name: 'Beto' }], [], 'Beto').join() === 'Beto');
    ok('sin operadores en el panel se usa la lista de respaldo', O([], ['Fijo'], '').join() === 'Fijo');

    const pend = { id: 5, status: 'pending-approval', purpose: 'COP-Emisiones' };
    const apr = Object.assign({}, pend, { status: 'archived' });
    ok('doble ciego en curso: solo por aprobar y de emisiones', ctx.vehicleBlindPending(pend) && !ctx.vehicleBlindPending(apr) &&
        !ctx.vehicleBlindPending({ status: 'pending-approval', purpose: 'OBD2' }) && !ctx.vehicleBlindPending(null));
    const viejo = { action: 'Enviado a Aprobación con resultado sobre el límite (NOx, CO)', data: { failing: ['NOx', 'CO'] } };
    const nuevo = { action: 'Enviado a Aprobación', data: { failing: ['NOx'] } };
    ok('por aprobar no se dice el resultado (evento nuevo y anterior)',
        ctx.vehicleTimelineText(pend, viejo) === 'Enviado a Aprobación' && ctx.vehicleTimelineText(pend, nuevo) === 'Enviado a Aprobación');
    ok('ya aprobada, sí', /sobre el límite \(NOx\)/.test(ctx.vehicleTimelineText(apr, nuevo)) && ctx.vehicleTimelineText(apr, viejo) === viejo.action);
    const ev = { id: 'e', action: 'falla_declarada', entity: { type: 'vehicle', id: 5 }, details: 'NOx', before: {}, after: { valores: { NOx: 0.07 } }, hash: 'h' };
    const m = ctx.auditBlindView(ev, [pend]);
    ok('la auditoría reserva los valores y no toca el evento guardado', !/0\.07|NOx/.test(JSON.stringify(m)) && m.hash === 'h' && ev.after.valores.NOx === 0.07);
    ok('al aprobar se lee completa; otros eventos pasan tal cual', ctx.auditBlindView(ev, [apr]) === ev && ctx.auditBlindView({ action: 'x', entity: { id: 5 } }, [pend]).action === 'x');

    const R = 'Datos de prueba actualizados';
    const tl = [{ action: 'Vehículo Registrado' }, { action: 'Prueba repetida', data: { discardedValues: { NOx: 0.071 } } }]
        .concat(Array.from({ length: 80 }, (_, i) => ({ action: R, n: i })), [{ action: 'Archivado' }]);
    const c = ctx.timelineTrim(tl, 60);
    ok('se acorta soltando lo rutinario más viejo; el alta y el re-test se quedan',
        c.length === 60 && c[0].action === 'Vehículo Registrado' && c[1].data.discardedValues.NOx === 0.071 && c[2].n === 23 && c[59].action === 'Archivado', JSON.stringify(c.slice(0, 3)));
    ok('lo que es evidencia no se suelta aunque pase del tope', ctx.timelineTrim(Array.from({ length: 90 }, () => ({ action: 'Estado cambiado a: X' })), 60).length === 90);
    const t0 = Date.parse('2026-12-22T15:00:00Z');
    const D = (min, user) => ctx.timelineRoutineDue([{ action: R, user: 'Beto', timestamp: '2026-12-22T15:00:00Z' }], user, t0 + min * 60000);
    ok('un "se guardó" por persona cada 15 minutos', !D(5, 'Beto') && D(16, 'Beto') && D(5, 'Ana') && ctx.timelineRoutineDue([], 'Beto', t0));
}

console.log('\n' + pasaron + ' pasaron, ' + fallaron + ' fallaron');
process.exit(fallaron ? 1 : 0);
