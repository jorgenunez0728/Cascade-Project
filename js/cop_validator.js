// ─── CoP Type 1 Validator — Cascade Module ───────────────────────────────────
// Validación estadística de Conformidad de Producción (CoP) Tipo 1
// [3.15.0] Gases: UN R154 §2.1.1 (Xtests con DF asignado contra A·L − VAR/L), el mismo
// cálculo que la hoja de evaluación estadística de corporativo.

// ─── CO₂ — Verificación de familia, UN R154 (WLTP GTR) §3.3.1, Tabla A2/3 ────
// Fórmula y tabla verificadas contra el texto oficial (Excel de referencia con
// extracto de la norma adjunto, mismo texto que Reg. (UE) 2017/1151 Ap.1 §4 para
// el caso general de CO2/EC con A=1,01 y L=1). NO es el mismo test que gases
// (§2.1.1, copGasJudge de abajo): aquí no hay U ni división entre s — la banda
// se compara directo contra el promedio normalizado, así que se define aparte.
var COP_CO2_A = 1.01;
var COP_CO2_TABLE = {
    3:  { tP1: 1.686, tP2: 0.438, tF1: 1.686, tF2: 0.438 },
    4:  { tP1: 1.125, tP2: 0.425, tF1: 1.177, tF2: 0.438 },
    5:  { tP1: 0.850, tP2: 0.401, tF1: 0.953, tF2: 0.438 },
    6:  { tP1: 0.673, tP2: 0.370, tF1: 0.823, tF2: 0.438 },
    7:  { tP1: 0.544, tP2: 0.335, tF1: 0.734, tF2: 0.438 },
    8:  { tP1: 0.443, tP2: 0.299, tF1: 0.670, tF2: 0.438 },
    9:  { tP1: 0.361, tP2: 0.263, tF1: 0.620, tF2: 0.438 },
    10: { tP1: 0.292, tP2: 0.226, tF1: 0.580, tF2: 0.438 },
    11: { tP1: 0.232, tP2: 0.190, tF1: 0.546, tF2: 0.438 },
    12: { tP1: 0.178, tP2: 0.153, tF1: 0.518, tF2: 0.438 },
    13: { tP1: 0.129, tP2: 0.116, tF1: 0.494, tF2: 0.438 },
    14: { tP1: 0.083, tP2: 0.078, tF1: 0.473, tF2: 0.438 },
    15: { tP1: 0.040, tP2: 0.038, tF1: 0.455, tF2: 0.438 },
    16: { tP1: 0.000, tP2: 0.000, tF1: 0.438, tF2: 0.438 }
};

/**
 * LA definición del veredicto estadístico de CO₂ de una familia. El Excel de
 * referencia (con el extracto oficial adjunto) calcula DOS pruebas en paralelo
 * sobre el mismo x_i, como verificación cruzada — no es que sobre una:
 *
 *   x_i = (CO2_medido_i × EvC × FCF) / CO2_declarado_i
 *   X̄ = promedio de x_i · VAR = varianza muestral (n−1) · s = √VAR
 *
 *   PRINCIPAL [3.15.0] — UN R154 (WLTP GTR) §3.3.1, Tabla A2/3 (banda con t de
 *   Student por tamaño de muestra). Es la que corre la hoja de evaluación
 *   estadística de corporativo (HQ), así que es la que describe la conclusión:
 *     Pasa  si X̄ ≤ A − (tP1+tP2)·s
 *     Falla si X̄ >  A + (tF1−tF2)·s
 *
 *   SEGUNDA PRUEBA — Reg. (UE) 2017/1151, Anexo XXI Apéndice I §4 (caso CO2/EC,
 *   A=1,01 y L=1 simplifican la fórmula general de gases a esto). Hasta 3.14 era
 *   la principal:
 *     Pasa  si X̄ <  A − VAR
 *     Falla si X̄ >  A − ((n−3)/13)·VAR
 *
 * A = 1,01 fijo por la norma en ambas — no es una tolerancia configurable
 * como en gases. FCF (Family Correction Factor) y EvC (Evolution Factor) SÍ
 * son de la familia (Ajustes → esta pantalla) y entran multiplicando el CO₂
 * medido, tal cual la hoja de referencia (columna CO2 = raw × EvC × FCF).
 *
 * A n=16 cada banda colapsa a un solo punto — el Apéndice I en A−VAR y R154 en
 * A (tP1=tP2=0, tF1=tF2) —, por eso comparten el tope de muestra. [2.27.3] NO es
 * el mismo punto: difieren en VAR. Más allá de 16 se evalúa con esa fila tope y
 * se marca `overSample`.
 *
 * rows = [{measured, target}, …] (mismo shape que copCo2RowsFor). Con
 * menos de 3 pares válidos devuelve decision:'SIN DATOS' — mismo criterio que
 * copCalcStats para gases.
 */
function copCo2CalcStats(rows, fcf, evc) {
    var f = (typeof fcf === 'number' && fcf > 0) ? fcf : 1;
    var e = (typeof evc === 'number' && evc > 0) ? evc : 1;
    var x = [];
    (rows || []).forEach(function(r) {
        var m = parseFloat(r.measured), t = parseFloat(r.target);
        if (!isFinite(m) || !isFinite(t) || t === 0) return;
        x.push({ vin: r.vin, measured: m, target: t, x: (m * e * f) / t });
    });
    var n = x.length;
    if (n < 3) return { n: n, mean: null, s: null, fcf: f, evc: e, A: COP_CO2_A, decision: 'SIN DATOS', x: x };
    var j = _copCo2Judge(x.map(function(r) { return r.x; }));
    return {
        n: n, mean: j.mean, s: j.s, var: j.var, fcf: f, evc: e, A: COP_CO2_A,
        overSample: n > 16, x: x,
        // Compatibilidad de nivel superior = la prueba PRINCIPAL ([3.15.0] UN R154, la
        // de HQ): así el resto de la pantalla (gauge, conclusión, congelado del juicio)
        // no necesita saber que hay dos pruebas para pintar el veredicto de arriba.
        principal: 'r154',
        decision: j.r154.decision, passBound: j.r154.passBound, failBound: j.r154.failBound,
        appendixI: { decision: j.appendixI.decision, passBound: j.appendixI.passBound, failBound: j.appendixI.failBound, source: 'Reg. (UE) 2017/1151 Anexo XXI Apéndice I §4' },
        r154: { decision: j.r154.decision, passBound: j.r154.passBound, failBound: j.r154.failBound, table: j.r154.table, tableN: j.r154.tableN, source: 'UN R154 (WLTP GTR) §3.3.1 — Tabla A2/3' }
    };
}

/**
 * [2.31.0] Las dos pruebas sobre una lista de x normalizados (n ≥ 3). PURA. Es LA
 * fórmula: la usan copCo2CalcStats y copCo2Combinations, así una combinación y la
 * muestra completa no pueden calcular distinto. [3.41.0] `A` opcional: la verificación del
 * OBFCM (copeu.js) usa la misma tabla con A = 1.0526.
 */
function _copCo2Judge(xs, A) {
    A = A || COP_CO2_A;
    var n = xs.length;
    var mean = xs.reduce(function(s, v) { return s + v; }, 0) / n;
    var vr = xs.reduce(function(acc, v) { return acc + Math.pow(v - mean, 2); }, 0) / (n - 1);
    var s = Math.sqrt(vr);
    var nClamped = Math.max(3, Math.min(n, 16));

    // ── Segunda prueba: Apéndice I §4 (VAR directa, sin tabla) ──
    var apPassBound = A - vr;
    var apFailBound = A - ((nClamped - 3) / 13) * vr;
    var apDecision = mean < apPassBound ? 'PASS' : mean > apFailBound ? 'FAIL' : 'CONTINUE';

    // ── Principal [3.15.0]: R154 §3.3.1 (tabla t, banda más estrecha) ──
    var t = COP_CO2_TABLE[nClamped];
    var r154PassBound = A - (t.tP1 + t.tP2) * s;
    var r154FailBound = A + (t.tF1 - t.tF2) * s;
    var r154Decision = mean <= r154PassBound ? 'PASS' : mean > r154FailBound ? 'FAIL' : 'CONTINUE';
    return { n: n, mean: mean, s: s, var: vr,
             appendixI: { decision: apDecision, passBound: apPassBound, failBound: apFailBound },
             r154: { decision: r154Decision, passBound: r154PassBound, failBound: r154FailBound, table: t, tableN: nClamped } };
}

/**
 * [2.31.0] La prueba de CO₂ como la corre la norma: SECUENCIAL, en el orden en que se
 * hicieron los ensayos. Con 3 se evalúa; si no decide, se agrega el 4.º y se vuelve a
 * evaluar con la fila de n = 4 de la tabla, y así hasta 16. PURA.
 *
 * rows = [{vin, measured, target, date}] (copCo2RowsFor). Las filas sin fecha van al final
 * en el orden de la mesa y se cuentan en `undated`.
 * → {steps:[{n, vin, date, mean, s, appendixI:{decision,passBound,failBound},
 *            r154:{decision,passBound,failBound}}], first:{appendixI, r154}, final,
 *    undated, n, continuedAfter:{appendixI, r154}}
 *
 * `first.x` = el primer n en que esa prueba decidió (PASS o FAIL). Si se siguió
 * ensayando después y el veredicto con todos cambió, `continuedAfter.x` lo dice.
 * Las combinaciones de vehículos (cualquier subconjunto) están en copCo2Combinations.
 */
function copCo2Sequence(rows, fcf, evc) {
    var valid = _copCo2Ordered(rows);
    var undated = valid.filter(function(r) { return !r.date; }).length;
    var steps = [], first = { appendixI: null, r154: null };
    for (var k = 1; k <= valid.length; k++) {
        var add = valid[k - 1];
        var step = { n: k, vin: add.vin, date: add.date, mean: null, s: null, appendixI: null, r154: null };
        if (k >= 3) {
            var st = copCo2CalcStats(valid.slice(0, k), fcf, evc);
            step.mean = st.mean; step.s = st.s;
            step.appendixI = { decision: st.appendixI.decision, passBound: st.appendixI.passBound, failBound: st.appendixI.failBound };
            step.r154 = { decision: st.r154.decision, passBound: st.r154.passBound, failBound: st.r154.failBound };
            if (!first.appendixI && st.appendixI.decision !== 'CONTINUE') first.appendixI = { n: k, decision: st.appendixI.decision };
            if (!first.r154 && st.r154.decision !== 'CONTINUE') first.r154 = { n: k, decision: st.r154.decision };
        }
        steps.push(step);
    }
    var final = steps.length >= 3 ? steps[steps.length - 1] : null;
    var cont = function(which) {
        var f = first[which];
        return !!(f && final && f.n < final.n && final[which].decision !== f.decision);
    };
    return { steps: steps, first: first, final: final, undated: undated, n: valid.length,
             continuedAfter: { appendixI: cont('appendixI'), r154: cont('r154') } };
}

/** Texto de una decisión para la secuencia. */
function _copSeqWord(d) {
    return d === 'PASS' ? 'CONCORDANTE' : d === 'FAIL' ? 'NO CONCORDANTE' : d === 'CONTINUE' ? 'otro ensayo' : '—';
}

/** La secuencia en pantalla (plegada). PURA. */
function copCo2SequenceHTML(seq) {
    if (!seq || seq.n < 3) return '';
    var f4 = function(v) { return (v === null || v === undefined || !isFinite(v)) ? '—' : Number(v).toFixed(4); };
    var cls = function(d) { return d === 'PASS' ? 'cop-seq--pass' : d === 'FAIL' ? 'cop-seq--fail' : d === 'CONTINUE' ? 'cop-seq--cont' : ''; };
    var fr = seq.first.r154, fa = seq.first.appendixI;
    var h = '<details class="cop-seq" data-cop-seq="1"><summary>🔢 Secuencia en orden de prueba (n = 3 … ' + seq.n + ')</summary>';
    h += '<p class="cop-seq-lead">La norma evalúa con 3 ensayos y, si no decide, agrega el siguiente en el orden en que se hicieron y vuelve a evaluar con los valores de ese n. ' +
         '<b>UN R154</b>: ' + (fr ? 'decide en n = ' + fr.n + ' — ' + _copSeqWord(fr.decision) : 'todavía pide otro ensayo') + '. ' +
         '<b>Apéndice I</b>: ' + (fa ? 'decide en n = ' + fa.n + ' — ' + _copSeqWord(fa.decision) : 'todavía pide otro ensayo') + '.</p>';
    ['r154', 'appendixI'].forEach(function(w) {
        if (!seq.continuedAfter[w]) return;
        h += '<div class="cop-note cop-note--warn">⚠ ' + (w === 'r154' ? 'UN R154' : 'El Apéndice I') + ' ya había decidido en n = ' + seq.first[w].n +
             ' (' + _copSeqWord(seq.first[w].decision) + ') y se siguió ensayando: con los ' + seq.final.n + ' ensayos sale ' +
             _copSeqWord(seq.final[w].decision) + '. Para la norma la decisión es la primera.</div>';
    });
    if (seq.undated) h += '<p class="u-muted-xs">' + seq.undated + ' ensayo(s) sin fecha de prueba van al final, en el orden de la mesa.</p>';
    h += '<div style="overflow-x:auto;"><table class="cop-seq-table u-cards u-cards-grid"><thead><tr>' +
         ['n', 'Se agrega', 'Fecha', 'X̄', 's', 'R154 pasa si ≤', 'R154 falla si >', 'UN R154', 'Apéndice I'].map(function(t) { return '<th>' + t + '</th>'; }).join('') +
         '</tr></thead><tbody>';
    seq.steps.forEach(function(st) {
        var r = st.r154, a = st.appendixI;
        var mark = (fr && fr.n === st.n) || (fa && fa.n === st.n);
        h += '<tr' + (mark ? ' class="cop-seq-first"' : '') + '>' +
             '<td data-label="n">' + st.n + '</td>' +
             '<td data-label="Se agrega" style="font-family:monospace;">' + _copEsc(st.vin || '—') + '</td>' +
             '<td data-label="Fecha">' + _copEsc(String(st.date || '').slice(0, 10) || '—') + '</td>' +
             '<td data-label="X̄">' + f4(st.mean) + '</td>' +
             '<td data-label="s">' + f4(st.s) + '</td>' +
             '<td data-label="R154 pasa si ≤">' + (r ? f4(r.passBound) : '—') + '</td>' +
             '<td data-label="R154 falla si >">' + (r ? f4(r.failBound) : '—') + '</td>' +
             '<td data-label="UN R154" class="' + cls(r && r.decision) + '">' + (r ? _copSeqWord(r.decision) : 'faltan ' + (3 - st.n)) + '</td>' +
             '<td data-label="Apéndice I" class="' + cls(a && a.decision) + '">' + (a ? _copSeqWord(a.decision) : '') + '</td></tr>';
    });
    h += '</tbody></table></div>';
    return h + '</details>';
}

/** Pares válidos (CO₂ medido y declarado) en orden de PRUEBA; sin fecha al final. PURA. */
function _copCo2Ordered(rows) {
    var valid = [];
    (rows || []).forEach(function(r, i) {
        var m = parseFloat(r.measured), t = parseFloat(r.target);
        if (!isFinite(m) || !isFinite(t) || t === 0) return;
        valid.push({ vin: r.vin, measured: m, target: t, date: r.date || '', _i: i });
    });
    valid.sort(function(a, b) {
        if (!a.date && !b.date) return a._i - b._i;
        if (!a.date) return 1;
        if (!b.date) return -1;
        return a.date < b.date ? -1 : a.date > b.date ? 1 : a._i - b._i;
    });
    return valid;
}

// ═══════════════════════════════════════════════════════════════════════════════
// [2.31.0] COMBINACIONES DE VEHÍCULOS — la iteración del Excel "statistika" del
// laboratorio: toda combinación de 3 o más vehículos (1-2-3, 1-2-4, 1-2-3-4, …), cada
// una evaluada con la fila de la tabla de SU n, para saber si alguna logra la
// concordancia. Los vehículos se numeran en orden de prueba (#1 = el más viejo), igual
// que en la secuencia. Herramienta de análisis del laboratorio: no cambia el veredicto
// de la familia (que sigue siendo con todos los ensayos que cuentan) ni el juicio.
// ═══════════════════════════════════════════════════════════════════════════════

var COP_CO2_COMBO_MAX = 18;      // 2^18 = 262 144 combinaciones: lo que un teléfono calcula en ~1 s
var COP_CO2_COMBO_KEEP = 3000;   // concordantes que se guardan para la lista (se cuentan todas)
var COP_CO2_COMBO_NEAR = 20;     // las no concordantes que más se acercan, para cuando no hay ninguna
var COP_CO2_COMBO_POOL = 20000;  // concordantes que se ordenan antes de quedarse con las KEEP mejores

/**
 * Todas las combinaciones de ≥ 3 vehículos de la mesa y su veredicto de CO₂. PURA.
 * rows = copCo2RowsFor(…). Con más de COP_CO2_COMBO_MAX vehículos se usan los más
 * recientes y el resto se reporta en `dropped`.
 * → {order:[{num, vin, date}], dropped:[{vin, date}], total,
 *    counts:{r154, appendixI, both}, bySize:{k:{total, r154, appendixI, both}},
 *    pass:[combo] (concordantes con alguna de las dos, mejores primero, hasta KEEP),
 *    near:[combo] (las que no pasan con R154 y más se acercan),
 *    full: combo (todos los vehículos)}
 * combo = {nums:[1,2,4], vins, n, mean, s, r154:{decision,passBound,failBound},
 *          appendixI:{decision,passBound,failBound}, margin} — margin = cuánto le falta
 *          (positivo) o le sobra (negativo) a X̄ para el "pasa si ≤" de R154.
 */
function copCo2Combinations(rows, fcf, evc) {
    var f = (typeof fcf === 'number' && fcf > 0) ? fcf : 1;
    var e = (typeof evc === 'number' && evc > 0) ? evc : 1;
    var all = _copCo2Ordered(rows), dropped = [];
    if (all.length > COP_CO2_COMBO_MAX) {
        dropped = all.slice(0, all.length - COP_CO2_COMBO_MAX).map(function(r) { return { vin: r.vin, date: r.date }; });
        all = all.slice(all.length - COP_CO2_COMBO_MAX);
    }
    var N = all.length;
    var order = all.map(function(r, i) { return { num: i + 1, vin: r.vin, date: r.date }; });
    var xs = all.map(function(r) { return (r.measured * e * f) / r.target; });
    var out = { order: order, dropped: dropped, total: 0, counts: { r154: 0, appendixI: 0, both: 0 },
                bySize: {}, pass: [], near: [], full: null, n: N };
    if (N < 3) return out;
    var mk = function(idx, j) {
        return { nums: idx.map(function(i) { return i + 1; }), vins: idx.map(function(i) { return all[i].vin; }),
                 n: j.n, mean: j.mean, s: j.s,
                 r154: { decision: j.r154.decision, passBound: j.r154.passBound, failBound: j.r154.failBound },
                 appendixI: { decision: j.appendixI.decision, passBound: j.appendixI.passBound, failBound: j.appendixI.failBound },
                 margin: j.mean - j.r154.passBound };
    };
    var pass = [], near = [], lim = 1 << N;
    for (var mask = 1; mask < lim; mask++) {
        var idx = [];
        for (var b = 0; b < N; b++) if (mask & (1 << b)) idx.push(b);
        if (idx.length < 3) continue;
        var j = _copCo2Judge(idx.map(function(i) { return xs[i]; }));
        var pr = j.r154.decision === 'PASS', pa = j.appendixI.decision === 'PASS';
        var k = idx.length, sz = out.bySize[k] = out.bySize[k] || { total: 0, r154: 0, appendixI: 0, both: 0 };
        out.total++; sz.total++;
        if (pr) { out.counts.r154++; sz.r154++; }
        if (pa) { out.counts.appendixI++; sz.appendixI++; }
        if (pr && pa) { out.counts.both++; sz.both++; }
        if (mask === lim - 1) out.full = mk(idx, j);
        if (pr || pa) {
            if (pass.length < COP_CO2_COMBO_POOL) pass.push(mk(idx, j));
        } else {
            var m = j.mean - j.r154.passBound;
            if (near.length < COP_CO2_COMBO_NEAR || m < near[near.length - 1].margin) {
                near.push(mk(idx, j));
                near.sort(function(a, c) { return a.margin - c.margin; });
                if (near.length > COP_CO2_COMBO_NEAR) near.pop();
            }
        }
    }
    var rank = function(c) { return (c.r154.decision === 'PASS' ? 2 : 0) + (c.appendixI.decision === 'PASS' ? 1 : 0); };
    pass.sort(function(a, c) { return (rank(c) - rank(a)) || (c.n - a.n) || (a.margin - c.margin); });
    out.pass = pass.slice(0, COP_CO2_COMBO_KEEP);
    out.near = near;
    return out;
}

var _copComboMemo = { key: null, data: null };
function _copCo2CombosFor(rows, fcf, evc) {
    var key = JSON.stringify([fcf, evc, _copCo2Ordered(rows).map(function(r) { return [r.vin, r.measured, r.target, r.date]; })]);
    if (_copComboMemo.key !== key) _copComboMemo = { key: key, data: copCo2Combinations(rows, fcf, evc) };
    return _copComboMemo.data;
}

/** Qué prueba filtra la lista: 'r154' | 'appendixI' | 'both' (preferencia del equipo). */
function _copComboTest() {
    var p = (typeof uiPref === 'function') ? (uiPref('copCombos') || {}) : {};
    return (p && (p.test === 'appendixI' || p.test === 'both')) ? p.test : 'r154';
}
function copComboSetTest(t) {
    if (typeof uiPref === 'function') uiPref('copCombos', { test: t });
    copCo2CombosPaint();
}

/** Lo que va dentro de la tarjeta de combinaciones. PURA (recibe el resultado y la prueba). */
function copCo2CombosHTML(c, test) {
    if (!c || c.n < 3) return '<p class="u-muted-xs">Hacen falta al menos 3 vehículos con CO₂ medido y declarado.</p>';
    var f4 = function(v) { return (v === null || v === undefined || !isFinite(v)) ? '—' : Number(v).toFixed(4); };
    var cls = function(d) { return d === 'PASS' ? 'cop-seq--pass' : d === 'FAIL' ? 'cop-seq--fail' : 'cop-seq--cont'; };
    var ok = function(x) { return test === 'both' ? (x.r154.decision === 'PASS' && x.appendixI.decision === 'PASS') : x[test].decision === 'PASS'; };
    var nombre = { r154: 'UN R154', appendixI: 'el Apéndice I', both: 'las dos pruebas' }[test];
    var cuenta = test === 'both' ? c.counts.both : c.counts[test];
    // [3.41.0] Escoger la combinación que pasa no es CoP: R154 §8.2.1 (al azar) y Ap. 2 (en el orden en que se ensayó).
    var h = '<div class="cop-note cop-note--warn" data-cop-combo-caution="1"><b>Análisis interno, no evidencia.</b> La norma toma los vehículos al azar y los evalúa en el orden en que se probaron. Presentar solo los que pasan es escoger el resultado, y un auditor lo va a ver así. El veredicto de la familia es el de arriba, con todos.</div>' +
            '<p class="cop-seq-lead">' + c.total + ' combinaciones de 3 a ' + c.n + ' vehículos. Concordantes: <b>' + c.counts.r154 + '</b> con UN R154, <b>' +
            c.counts.appendixI + '</b> con el Apéndice I, <b>' + c.counts.both + '</b> con las dos. Con todos los vehículos: UN R154 ' +
            _copSeqWord(c.full.r154.decision) + ', Apéndice I ' + _copSeqWord(c.full.appendixI.decision) + '.</p>';
    if (c.dropped.length) h += '<p class="u-muted-xs">Hay ' + (c.dropped.length + c.n) + ' vehículos: se combinan los ' + c.n + ' más recientes (' + c.dropped.length + ' más viejos no entran: ' + c.dropped.map(function(d) { return _copEsc(d.vin); }).join(', ') + ').</p>';
    h += '<div class="cop-combo-tests" role="radiogroup" aria-label="Prueba con la que se filtra">' + [['r154', 'UN R154'], ['appendixI', 'Apéndice I'], ['both', 'Las dos']].map(function(o) {
        return '<button type="button" role="radio" aria-checked="' + (o[0] === test) + '" class="btn btn-sm ' + (o[0] === test ? '' : 'btn-ghost') + '"' +
               (o[0] === test ? ' style="background:var(--accent-cop);color:#fff;"' : '') + ' onclick="copComboSetTest(\'' + o[0] + '\')">' + o[1] + '</button>';
    }).join('') + '</div>';
    // Vehículos por número (orden de prueba)
    h += '<div class="cop-combo-legend">' + c.order.map(function(o) {
        return '<span><b>#' + o.num + '</b> <span style="font-family:monospace;">' + _copEsc(o.vin) + '</span>' + (o.date ? ' · ' + _copEsc(String(o.date).slice(0, 10)) : '') + '</span>';
    }).join('') + '</div>';
    // Por tamaño
    h += '<div style="overflow-x:auto;"><table class="cop-seq-table u-cards u-cards-grid"><thead><tr><th>Vehículos</th><th>Combinaciones</th><th>UN R154</th><th>Apéndice I</th><th>Las dos</th></tr></thead><tbody>';
    Object.keys(c.bySize).sort(function(a, b) { return a - b; }).forEach(function(k) {
        var z = c.bySize[k];
        h += '<tr><td data-label="Vehículos">' + k + '</td><td data-label="Combinaciones">' + z.total + '</td><td data-label="UN R154">' + z.r154 +
             '</td><td data-label="Apéndice I">' + z.appendixI + '</td><td data-label="Las dos">' + z.both + '</td></tr>';
    });
    h += '</tbody></table></div>';
    var lista = c.pass.filter(ok), titulo;
    if (lista.length) {
        titulo = cuenta + ' combinación(es) concordante(s) con ' + nombre + (lista.length < cuenta ? ' — se muestran ' + lista.length : '') + ', las de más vehículos primero';
    } else {
        lista = c.near.slice(0, 10);
        titulo = 'Ninguna combinación es concordante con ' + nombre + '. Las que más se acercan (UN R154):';
    }
    var max = 200, mostrar = lista.slice(0, max);
    h += '<p class="cop-combo-title" data-cop-combo-count="' + cuenta + '"><b>' + titulo + '</b>' + (lista.length > max ? ' (primeras ' + max + ')' : '') + '</p>';
    h += '<div style="overflow-x:auto;"><table class="cop-seq-table u-cards u-cards-grid"><thead><tr>' +
         ['Vehículos', 'n', 'X̄', 's', 'R154 pasa si ≤', 'R154 falla si >', 'UN R154', 'Apéndice I'].map(function(t) { return '<th>' + t + '</th>'; }).join('') +
         '</tr></thead><tbody>';
    mostrar.forEach(function(x) {
        h += '<tr data-cop-combo="' + x.nums.join('-') + '"><td data-label="Vehículos" title="' + _copEsc(x.vins.join(', ')) + '">' + x.nums.map(function(n) { return '#' + n; }).join(' ') + '</td>' +
             '<td data-label="n">' + x.n + '</td><td data-label="X̄">' + f4(x.mean) + '</td><td data-label="s">' + f4(x.s) + '</td>' +
             '<td data-label="R154 pasa si ≤">' + f4(x.r154.passBound) + '</td><td data-label="R154 falla si >">' + f4(x.r154.failBound) + '</td>' +
             '<td data-label="UN R154" class="' + cls(x.r154.decision) + '">' + _copSeqWord(x.r154.decision) + '</td>' +
             '<td data-label="Apéndice I" class="' + cls(x.appendixI.decision) + '">' + _copSeqWord(x.appendixI.decision) + '</td></tr>';
    });
    h += '</tbody></table></div>';
    h += '<p class="u-muted-xs">Cada combinación se evalúa con la fila de la tabla de su propio n. El veredicto de la familia arriba sigue siendo con todos los vehículos que cuentan.</p>';
    return h;
}

/** Calcula y pinta las combinaciones al abrir su tarjeta (no en cada repintado). */
function copCo2CombosPaint() {
    var host = document.getElementById('cop-co2-combos-body');
    if (!host) return;
    var det = host.closest ? host.closest('details') : null;
    if (det && !det.open) return;
    var vins = copMesaRows().map(function(v) { return v.vin; }).filter(Boolean);
    var rows = copCo2RowsFor(vins, copState.familyKey);
    var fx = copCo2Factors();
    var pintar = function() {
        if (!host.isConnected) return;
        host.innerHTML = copCo2CombosHTML(_copCo2CombosFor(rows, fx.fcf, fx.evc), _copComboTest());
        if (typeof uiTableCards === 'function') { try { uiTableCards(host); } catch (e) {} }
    };
    // Con muchos vehículos son cientos de miles de combinaciones: primero se pinta
    // "Calculando…" y después se ocupa el hilo.
    if (_copCo2Ordered(rows).length > 12) { host.innerHTML = '<p class="u-muted-xs">Calculando combinaciones…</p>'; setTimeout(pintar, 30); }
    else pintar();
}

/** Último juicio guardado de una familia (o null). */
function _copLatestJudgment(key) {
    var j = null;
    (copState.saved || []).forEach(function(x) {
        if (x && _copJudgmentMatchesFamily(x, key) && (!j || (x.date || '') > (j.date || ''))) j = x;
    });
    return j;
}

/**
 * [2.31.0] VINes con valores en un juicio guardado que HOY no cuentan para CoP (no
 * usables o sin aprobar). El juicio no se reescribe —es evidencia congelada—; se avisa
 * que hay que volver a guardarlo. → [{vin, text}]
 */
function copJudgmentStale(j) {
    if (!j || !j.familyKey) return [];
    var ex = _copMesaExclusions(j.familyKey), out = [];
    (j.vehicles || []).forEach(function(r) {
        if (!r || !r.vin) return;
        var conValor = Object.keys(r.values || {}).some(function(k) { return _copNum(r.values[k]) !== null; });
        var t = ex[_copVinKey(r.vin)];
        if (conValor && t) out.push({ vin: r.vin, text: t });
    });
    return out;
}

/** Aviso de juicio con ensayos que ya no cuentan. '' si no aplica. */
function _copJudgmentStaleNoteHTML(j, withButton) {
    var st = copJudgmentStale(j);
    if (!st.length) return '';
    return '<div class="cop-note cop-note--bad" data-cop-stale="' + st.length + '">' +
        '<div class="cop-note-title">⚠ El juicio guardado el ' + _copEsc(String(j.date || '').slice(0, 10)) + ' incluye ' + st.length + ' ensayo(s) que hoy no cuentan para CoP</div>' +
        st.map(function(x) { return '<div><span style="font-family:monospace;">' + _copEsc(x.vin) + '</span> — ' + _copEsc(x.text) + '</div>'; }).join('') +
        '<div class="u-muted-xs" style="margin-top: var(--space-xs);">El juicio no se modifica (es evidencia de lo que se decidió entonces). Revisa la mesa y guárdalo de nuevo para que el vigente salga sin esos ensayos.</div>' +
        (withButton ? '<button class="btn btn-sm" style="margin-top: var(--space-sm);background:var(--accent-cop);color:#fff;" onclick="copSaveJudgment()">💾 Guardar el juicio de nuevo</button>' : '') +
        '</div>';
}

/**
 * Los FCF/Evolution Factor de una familia. Sin `key`, la que está abierta.
 * Sin ajustar, 1 = sin corrección. Acepta `key` explícito para el PDF, que
 * puede exportar una familia distinta a la que está abierta en pantalla.
 * [3.41.0] No crea la mesa de la familia (se pide para todas en cada render), y si la familia no los
 * tiene los toma de la MISMA familia contada de otra forma (año calendario ↔ año modelo): `from` lo
 * dice. `set: false` = nadie los capturó: el CO₂ no se puede dar por decidido (R154 Tabla A7/1,
 * paso 5: la corrección ATCT es obligatoria en Europa).
 */
function copCo2Factors(key) {
    var k = key || copState.familyKey || '', fams = copState.families || {};
    var has = function(f) { return !!(f && ((typeof f.co2Fcf === 'number' && f.co2Fcf > 0) || (typeof f.co2Evc === 'number' && f.co2Evc > 0))); };
    var fam = k ? fams[k] : copState._noFamily, from = '';
    if (k && !has(fam) && typeof copYearKeyOf === 'function') {
        var base = copYearKeyOf(k, 1);
        Object.keys(fams).forEach(function(x) {
            if (x === k || !has(fams[x]) || !base || copYearKeyOf(x, 1) !== base) return;
            if (!from || String(fams[x].updatedAt || '') > String(fams[from].updatedAt || '')) from = x;
        });
        if (from) fam = fams[from];
    }
    fam = fam || {};
    return {
        fcf: (typeof fam.co2Fcf === 'number' && fam.co2Fcf > 0) ? fam.co2Fcf : 1,
        evc: (typeof fam.co2Evc === 'number' && fam.co2Evc > 0) ? fam.co2Evc : 1,
        set: has(fam), from: from
    };
}

/** Guarda FCF/Evolution Factor de la familia abierta. Ahí es "settings, por familia". */
function copSetCo2Factors(fcfRaw, evcRaw) {
    var f = parseFloat(fcfRaw), e = parseFloat(evcRaw);
    if (!isFinite(f) || f <= 0 || !isFinite(e) || e <= 0) {
        if (typeof showToast === 'function') showToast('FCF y Evolution Factor deben ser números mayores a 0.', 'warning');
        return;
    }
    var fam = copFamilyState(copState.familyKey);
    fam.co2Fcf = f; fam.co2Evc = e;
    fam.updatedAt = new Date().toISOString();
    fam.updatedBy = _copWho();
    copPersist();
    _copPushNow();
    if (typeof auditLog === 'function') {
        auditLog('cop', 'co2_factors_set', { type: 'cop', label: copState.familyLabel || '(sin familia)' },
                 'FCF=' + f + ' · Evolution Factor=' + e);
    }
    // copRenderStats() SOLO repinta #cop-stats-section (dentro de copBuildStatsHTML) —
    // la tarjeta de CO2 vive en copBuildValidatorHTML, un nivel arriba de esa sección,
    // así que un repintado parcial la deja mostrando el veredicto viejo. copRender()
    // completo es correcto aquí: a diferencia de copHandleInput (que corre en cada
    // tecla), esto solo dispara al pulsar "Guardar".
    copRender();
    if (typeof showToast === 'function') showToast('Factores de CO₂ guardados — el veredicto se recalculó.', 'success');
}

/**
 * La frase de conclusión, con los números reales — lo que pide una auditoría. Usa la
 * prueba PRINCIPAL ([3.15.0] UN R154 §3.3.1, la de la hoja de HQ) y agrega una línea
 * con el Apéndice I — si las dos coinciden lo dice de pasada; si dan veredictos
 * OPUESTOS lo declara en rojo, porque eso es justo lo que un auditor necesita ver.
 */
function copCo2ConclusionHTML(stats) {
    if (!stats || stats.decision === 'SIN DATOS' || !stats.r154) return '';
    var pr = stats.r154, t = pr.table || {};
    var cmpTxt;
    if (pr.decision === 'PASS') {
        cmpTxt = 'X̄ = ' + stats.mean.toFixed(4) + ' es menor o igual que A − (tP1 + tP2)·s = ' + stats.A.toFixed(2) + ' − (' +
            t.tP1 + ' + ' + t.tP2 + ')' + (typeof stats.s === 'number' ? ' × ' + stats.s.toFixed(4) : '·s') + ' = ' + pr.passBound.toFixed(4);
    } else if (pr.decision === 'FAIL') {
        cmpTxt = 'X̄ = ' + stats.mean.toFixed(4) + ' supera A + (tF1 − tF2)·s = ' + pr.failBound.toFixed(4);
    } else {
        cmpTxt = 'X̄ = ' + stats.mean.toFixed(4) + ' cae entre ' + pr.passBound.toFixed(4) + ' y ' + pr.failBound.toFixed(4) + ' — todavía sin decidir';
    }
    var frase = pr.decision === 'PASS'
        ? 'Como ' + cmpTxt + ' (n=' + stats.n + ' ensayos), <b>se acepta la familia</b> — el CO₂ CONCUERDA con el valor declarado.'
        : pr.decision === 'FAIL'
        ? 'Como ' + cmpTxt + ' (n=' + stats.n + ' ensayos), <b>se rechaza la familia</b> — el CO₂ NO CONCUERDA con el valor declarado.'
        : cmpTxt + ' (n=' + stats.n + ' de hasta 16 ensayos): hace falta otro vehículo para decidir.';
    var icon = pr.decision === 'PASS' ? '✅' : pr.decision === 'FAIL' ? '❌' : '⏳';
    var confirm = copCo2ConfirmHTML(stats);
    return '<p class="cop-co2-conclusion cop-co2-conclusion--' + pr.decision.toLowerCase() + '">' + icon + ' ' + frase +
           (stats.overSample ? ' <span style="opacity:0.75;">(n&gt;16: evaluado con la fila tope, n=16.)</span>' : '') +
           '<br>' + confirm + '</p>';
}

/**
 * [2.27.3] Cómo se relacionan las dos pruebas de CO₂ (PURA):
 *   'coinciden'         — mismo veredicto.
 *   'opuestas'          — PASS contra FAIL: conflicto real, se pinta en rojo.
 *   'r154-pide-mas'     — el Apéndice I ya decidió y R154 sigue en muestreo.
 *   'apendice-pide-mas' — al revés.
 * Las dos últimas NO son contradicción: una prueba pide más vehículos. La banda de
 * R154 usa s con un factor t (a n=3, 2.124·s); la del Apéndice I usa VAR = s² sobre
 * un cociente (del orden de 1e-4), así que con pocos ensayos R154 casi siempre pide más.
 */
function copCo2Agreement(stats) {
    if (!stats || !stats.appendixI || !stats.r154) return null;
    var a = stats.appendixI.decision, r = stats.r154.decision;
    if (a === r) return 'coinciden';
    if (r === 'CONTINUE') return 'r154-pide-mas';
    if (a === 'CONTINUE') return 'apendice-pide-mas';
    return 'opuestas';
}

/** [3.15.0] La línea del Apéndice I bajo la conclusión (la principal es UN R154). */
function copCo2ConfirmHTML(stats) {
    var kind = copCo2Agreement(stats);
    if (!kind) return '';
    var ap = stats.appendixI, r154 = stats.r154, t = r154.table || {};
    if (kind === 'coinciden') {
        return '<span style="opacity:0.8;">El Apéndice I (Reg. (UE) 2017/1151) da lo mismo: ' + _copDecisionWord(ap.decision) + '.</span>';
    }
    if (kind === 'opuestas') {
        return '<b style="color:var(--danger-text,#991b1b);">⚠ El Apéndice I (Reg. (UE) 2017/1151) da ' + _copDecisionWord(ap.decision) +
            ': las dos pruebas dan veredictos OPUESTOS. Revisar antes de aceptar.</b>';
    }
    var warn = 'color:var(--warn-text,#92400e);';
    if (kind === 'apendice-pide-mas') {
        return '<span style="opacity:0.8;">El Apéndice I todavía no decide con n=' + stats.n +
            '. No contradice a UN R154, que es el veredicto de arriba.</span>';
    }
    // R154 (principal) sigue en muestreo y el Apéndice I ya decidió.
    var txt = 'El Apéndice I ya da ' + _copDecisionWord(ap.decision) + ', pero el veredicto es el de UN R154 §3.3.1 (el de la hoja de HQ), que con n=' +
        stats.n + ' todavía pide otro vehículo: su banda usa la desviación estándar' +
        (typeof stats.s === 'number' ? ' (s = ' + stats.s.toFixed(4) + ')' : '');
    if (ap.decision === 'PASS') {
        txt += '. Para aceptar pide X̄ ≤ ' + r154.passBound.toFixed(4) + ' (aquí ' + stats.mean.toFixed(4) + ')';
        var k = (t.tP1 || 0) + (t.tP2 || 0);
        if (k > 0 && stats.mean < stats.A) {
            txt += ', o que los vehículos varíen menos entre sí (s ≤ ' + ((stats.A - stats.mean) / k).toFixed(4) + ')';
        }
    } else {
        txt += '. Rechaza solo con X̄ > ' + r154.failBound.toFixed(4) + ' (aquí ' + stats.mean.toFixed(4) + ')';
    }
    return '<span style="' + warn + '">ℹ️ ' + txt + '.</span>';
}

// ─── [2.28.0] CO₂ — el cálculo paso a paso ──────────────────────────────────
// Dos desgloses plegables (Apéndice I y UN R154 §3.3.1) con los números reales
// sustituidos en cada fórmula, para poder seguirlos a mano o contra el Excel.
// NO calculan nada propio: leen el resultado de copCo2CalcStats (LA definición)
// y solo lo muestran. Si un número de aquí no sale de `stats`, está mal.

function _copCo2Fmt(v, d) {
    return (typeof v === 'number' && isFinite(v)) ? v.toFixed(d) : '—';
}

function _copCo2Check(cond) {
    return cond
        ? '<span class="cop-step-yes">sí ✓</span>'
        : '<span class="cop-step-no">no ✗</span>';
}

/**
 * [2.28.0] PURA. HTML de los dos desgloses de CO₂.
 * opts: {openAp, openR154, note} — `note` es HTML ya formado (vista previa).
 */
function copCo2StepsHTML(stats, opts) {
    var o = opts || {};
    if (!stats) return '';
    var x = stats.x || [];
    var n = stats.n || 0;
    var A = stats.A;
    var esc = function(s) { return (typeof _copEsc === 'function') ? _copEsc(String(s)) : String(s); };
    var mono = function(s) { return '<code class="cop-step-f">' + s + '</code>'; };
    var step = function(title, body) { return '<li><b>' + title + '</b>' + body + '</li>'; };
    var resumen = function(d) {
        var cls = d === 'PASS' ? 'pass' : d === 'FAIL' ? 'fail' : 'continue';
        return '<p class="cop-co2-conclusion cop-co2-conclusion--' + cls + '">Resultado: <b>' +
            _copDecisionWord(d) + '</b></p>';
    };
    var html = '';
    var head = o.note ? '<div class="cop-step-note">' + o.note + '</div>' : '';

    // ── Paso 1 (compartido): normalizar cada vehículo ──
    var p1 = '<p>' + mono('x<sub>i</sub> = (CO₂ medido × EvC × FCF) ÷ CO₂ declarado') +
        ' con EvC = ' + stats.evc + ' y FCF = ' + stats.fcf + '.</p>';
    if (x.length) {
        p1 += '<div class="cop-step-scroll"><table class="u-cards cop-step-table"><thead><tr>' +
            '<th>VIN</th><th>CO₂ medido</th><th>× EvC × FCF</th><th>÷ declarado</th><th>xᵢ</th>' +
            '</tr></thead><tbody>';
        x.forEach(function(r) {
            p1 += '<tr><td>' + esc(r.vin || '—') + '</td>' +
                '<td>' + r.measured + '</td>' +
                '<td>' + r.measured + ' × ' + stats.evc + ' × ' + stats.fcf + ' = ' + _copCo2Fmt(r.measured * stats.evc * stats.fcf, 4) + '</td>' +
                '<td>÷ ' + r.target + '</td>' +
                '<td><b>' + _copCo2Fmt(r.x, 6) + '</b></td></tr>';
        });
        p1 += '</tbody></table></div>';
    } else {
        p1 += '<p class="u-muted">Ningún vehículo trae CO₂ medido y declarado a la vez.</p>';
    }

    // ── Apéndice I ──
    var ap = '';
    if (n < 3 || typeof stats.mean !== 'number') {
        ap += '<ol class="cop-steps">' + step('Paso 1 — Normalizar cada vehículo', p1) + '</ol>';
        ap += '<p class="u-muted">Hacen falta al menos 3 vehículos para seguir (hay ' + n + ').</p>';
    } else {
        var sum = x.reduce(function(s, r) { return s + r.x; }, 0);
        var p2 = '<p>' + mono('X̄ = Σx<sub>i</sub> ÷ n') + '</p><p>' + mono('X̄ = (' +
            x.map(function(r) { return _copCo2Fmt(r.x, 6); }).join(' + ') + ') ÷ ' + n +
            ' = ' + _copCo2Fmt(sum, 6) + ' ÷ ' + n + ' = <b>' + _copCo2Fmt(stats.mean, 6) + '</b>') + '</p>';

        var sq = x.map(function(r) { return Math.pow(r.x - stats.mean, 2); });
        var sqSum = sq.reduce(function(s, v) { return s + v; }, 0);
        var p3 = '<p>' + mono('VAR = Σ(x<sub>i</sub> − X̄)² ÷ (n − 1)') + ' — varianza muestral.</p><ul class="cop-step-list">' +
            x.map(function(r, i) {
                return '<li>' + mono('(' + _copCo2Fmt(r.x, 6) + ' − ' + _copCo2Fmt(stats.mean, 6) + ')² = ' + _copCo2Fmt(sq[i], 8)) + '</li>';
            }).join('') + '</ul>' +
            '<p>' + mono('VAR = ' + _copCo2Fmt(sqSum, 8) + ' ÷ ' + (n - 1) + ' = <b>' + _copCo2Fmt(stats.var, 8) + '</b>') + '</p>';

        var a = stats.appendixI;
        var p4 = '<p>' + mono('Se acepta si X̄ &lt; A − VAR') + '</p><p>' +
            mono('A − VAR = ' + A + ' − ' + _copCo2Fmt(stats.var, 8) + ' = <b>' + _copCo2Fmt(a.passBound, 6) + '</b>') + '</p>' +
            '<p>¿' + _copCo2Fmt(stats.mean, 6) + ' &lt; ' + _copCo2Fmt(a.passBound, 6) + '? ' + _copCo2Check(stats.mean < a.passBound) + '</p>';

        var nC = Math.max(3, Math.min(n, 16));
        var p5 = '<p>' + mono('Se rechaza si X̄ &gt; A − ((n − 3) ÷ 13) × VAR') + '</p><p>' +
            mono('A − ((' + nC + ' − 3) ÷ 13) × VAR = ' + A + ' − ' + _copCo2Fmt((nC - 3) / 13, 4) + ' × ' +
                 _copCo2Fmt(stats.var, 8) + ' = <b>' + _copCo2Fmt(a.failBound, 6) + '</b>') + '</p>' +
            (stats.overSample ? '<p class="u-muted">n = ' + n + ' es mayor que 16: se evalúa con n = 16.</p>' : '') +
            '<p>¿' + _copCo2Fmt(stats.mean, 6) + ' &gt; ' + _copCo2Fmt(a.failBound, 6) + '? ' + _copCo2Check(stats.mean > a.failBound) + '</p>';

        ap += '<ol class="cop-steps">' +
            step('Paso 1 — Normalizar cada vehículo', p1) +
            step('Paso 2 — Promedio', p2) +
            step('Paso 3 — Varianza', p3) +
            step('Paso 4 — Límite para aceptar', p4) +
            step('Paso 5 — Límite para rechazar', p5) +
            '</ol>' + resumen(a.decision) +
            (a.decision === 'CONTINUE' ? '<p class="u-muted">Ni acepta ni rechaza: hace falta otro vehículo.</p>' : '');
    }
    html += '<details class="cop-step-details"' + (o.openAp ? ' open' : '') +
        ' ontoggle="if(typeof uiCardToggle===\'function\')uiCardToggle(\'cop-co2-steps-ap1\',this)">' +
        '<summary>🧮 Apéndice I — el cálculo paso a paso</summary>' + head + ap + '</details>';

    // ── UN R154 §3.3.1 ──
    var rb = '';
    if (n < 3 || !stats.r154 || typeof stats.s !== 'number') {
        rb += '<p class="u-muted">Hacen falta al menos 3 vehículos para calcular X̄ y s (hay ' + n + ').</p>';
    } else {
        var r = stats.r154, t = r.table || {};
        var q1 = '<p>Salen de los pasos 1 a 3 del Apéndice I.</p><p>' +
            mono('X̄ = <b>' + _copCo2Fmt(stats.mean, 6) + '</b>') + '</p><p>' +
            mono('s = √VAR = √' + _copCo2Fmt(stats.var, 8) + ' = <b>' + _copCo2Fmt(stats.s, 6) + '</b>') + '</p>';
        var q2 = '<p>Fila n = ' + r.tableN + (stats.overSample ? ' (n = ' + n + ' es mayor que 16: se usa la fila tope)' : '') + ':</p>' +
            '<p>' + mono('t<sub>P1</sub> = ' + t.tP1 + ' · t<sub>P2</sub> = ' + t.tP2 + ' · t<sub>F1</sub> = ' + t.tF1 + ' · t<sub>F2</sub> = ' + t.tF2) + '</p>';
        var kP = t.tP1 + t.tP2, kF = t.tF1 - t.tF2;
        var q3 = '<p>' + mono('Se acepta si X̄ ≤ A − (t<sub>P1</sub> + t<sub>P2</sub>) × s') + '</p><p>' +
            mono(A + ' − (' + t.tP1 + ' + ' + t.tP2 + ') × ' + _copCo2Fmt(stats.s, 6) + ' = ' + A + ' − ' +
                 _copCo2Fmt(kP, 3) + ' × ' + _copCo2Fmt(stats.s, 6) + ' = <b>' + _copCo2Fmt(r.passBound, 6) + '</b>') + '</p>' +
            '<p>¿' + _copCo2Fmt(stats.mean, 6) + ' ≤ ' + _copCo2Fmt(r.passBound, 6) + '? ' + _copCo2Check(stats.mean <= r.passBound) + '</p>';
        var q4 = '<p>' + mono('Se rechaza si X̄ &gt; A + (t<sub>F1</sub> − t<sub>F2</sub>) × s') + '</p><p>' +
            mono(A + ' + (' + t.tF1 + ' − ' + t.tF2 + ') × ' + _copCo2Fmt(stats.s, 6) + ' = ' + A + ' + ' +
                 _copCo2Fmt(kF, 3) + ' × ' + _copCo2Fmt(stats.s, 6) + ' = <b>' + _copCo2Fmt(r.failBound, 6) + '</b>') + '</p>' +
            '<p>¿' + _copCo2Fmt(stats.mean, 6) + ' &gt; ' + _copCo2Fmt(r.failBound, 6) + '? ' + _copCo2Check(stats.mean > r.failBound) + '</p>';
        rb += '<ol class="cop-steps">' +
            step('Paso 1 — Promedio y desviación estándar', q1) +
            step('Paso 2 — Factores de la Tabla A2/3', q2) +
            step('Paso 3 — Límite para aceptar', q3) +
            step('Paso 4 — Límite para rechazar', q4) +
            '</ol>' + resumen(r.decision) +
            (r.decision === 'CONTINUE' ? '<p class="u-muted">Ni acepta ni rechaza: hace falta otro vehículo. Es la prueba principal (la de la hoja de HQ).</p>' : '');
    }
    html += '<details class="cop-step-details"' + (o.openR154 ? ' open' : '') +
        ' ontoggle="if(typeof uiCardToggle===\'function\')uiCardToggle(\'cop-co2-steps-r154\',this)">' +
        '<summary>🧮 UN R154 §3.3.1 — el cálculo paso a paso</summary>' + head + rb + '</details>';
    return html;
}

// ─── [3.15.0] GASES — el método de HQ: UN R154 §2.1.1 (= Reg. (UE) 2017/1151) ───
// Reemplaza al muestreo secuencial con el estadístico U y la tabla A(n)/B(n) (R83 Rev.5
// Apéndice 2), que es lo que la plataforma usó hasta 3.14.x. Decisión del laboratorio
// (20-oct-2026): el juicio tiene que dar lo mismo que el formato "Statistical Evaluation"
// que se entrega a HQ.
//
//   EM_i   = medido_i × DF + KI         (DF asignado de la norma; KI = 0 sin regeneración)
//   Xtests = promedio de EM_i · VAR = varianza muestral (n−1)
//   Pasa la familia      si Xtests <  A·L − VAR/L
//   Falla la familia     si Xtests >  A·L − ((n−3)/13)·VAR/L
//   Otra medición        si queda en medio.                     A = 1.05
//
// A n = 16 las dos cotas coinciden (decide sí o sí); más allá se evalúa con n = 16 y se
// marca `overSample`. El DF entra SOLO al juicio CoP de la familia: el PASA/FALLA de cada
// prueba en Liberación sigue con el valor medido (2.29.0).
var COP_GAS_A = 1.05;
var COP_GAS_NMAX = 16;
// Factores de deterioro asignados (R83 / R154). Son los de la hoja de HQ: CO 1.5, THC 1.3,
// NMHC 1.3, NOx 1.6, PM y PN 1.0 para encendido por chispa. Un gas sin DF asignado usa 1.
var COP_ASSIGNED_DF = {
    PI: { CO: 1.5, THC: 1.3, NMHC: 1.3, NOX: 1.6, PM: 1.0, PN: 1.0 },
    CI: { CO: 1.5, NOX: 1.1, HCNOX: 1.1, PM: 1.0, PN: 1.0 }
};
var COP_GAS_KI = 0;

/** DF y KI de un gas. PURA. `fuelType` 'CI'/'Híbrido CI' = diésel; cualquier otro, chispa. */
function copGasDf(gasId, fuelType) {
    var table = /\bCI\b/.test(String(fuelType || '')) ? COP_ASSIGNED_DF.CI : COP_ASSIGNED_DF.PI;
    var k = String(gasId || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    var df = table[k];
    return { df: df || 1, ki: COP_GAS_KI, assigned: !!df };
}

/**
 * [3.15.0] LA definición del juicio CoP de un gas (UN R154 §2.1.1). PURA.
 * raw = valores medidos (sin DF), limit = L. → null con menos de 3 valores o sin límite;
 * si no {n, em, mean (Xtests), rawMean, var, s, df, ki, A, passBound, failBound, decision
 * ('PASS'|'FAIL'|'CONTINUE'), pos (0 = en la cota de pasa, 1 = en la de falla), overSample}.
 */
function copGasJudge(raw, limit, df, ki) {
    var d = (typeof df === 'number' && isFinite(df) && df > 0) ? df : 1;
    var k = (typeof ki === 'number' && isFinite(ki)) ? ki : 0;
    var vals = (raw || []).filter(function(v) { return v !== null && v !== '' && v !== undefined && !isNaN(v); }).map(Number);
    var n = vals.length;
    var L = Number(limit);
    if (n < 3 || !(L > 0)) return null;
    var em = vals.map(function(v) { return v * d + k; });
    var mean = em.reduce(function(s, v) { return s + v; }, 0) / n;
    var rawMean = vals.reduce(function(s, v) { return s + v; }, 0) / n;
    var vr = em.reduce(function(acc, v) { return acc + Math.pow(v - mean, 2); }, 0) / (n - 1);
    var nC = Math.min(n, COP_GAS_NMAX);
    var pass = COP_GAS_A * L - vr / L;
    var fail = COP_GAS_A * L - ((nC - 3) / 13) * vr / L;
    var decision = mean < pass ? 'PASS' : mean > fail ? 'FAIL' : 'CONTINUE';
    var pos = fail > pass ? Math.max(0, Math.min(1, (mean - pass) / (fail - pass))) : (decision === 'PASS' ? 0 : 1);
    return { n: n, em: em, mean: mean, rawMean: rawMean, var: vr, s: Math.sqrt(vr), df: d, ki: k, A: COP_GAS_A,
             passBound: pass, failBound: fail, decision: decision, pos: pos, overSample: n > COP_GAS_NMAX };
}

// ─── LÍMITES DE EMISIÓN Euro 6 ────────────────────────────────────────────────
var COP_PI_LIMITS = [
    { id: 'CO',   label: 'CO',    limit: 1.0000, unit: 'g/km', active: true  },
    { id: 'THC',  label: 'THC',   limit: 0.1000, unit: 'g/km', active: true  },
    { id: 'NMHC', label: 'NMHC',  limit: 0.0680, unit: 'g/km', active: true  },
    { id: 'NOx',  label: 'NOₓ',   limit: 0.0600, unit: 'g/km', active: true  },
    { id: 'PM',   label: 'PM',    limit: 0.0045, unit: 'g/km', active: false, note: 'solo DI' },
    { id: 'PN',   label: 'PN',    limit: 6.0e11, unit: '#/km', active: false, note: 'solo DI', isPn: true },
];

var COP_CI_LIMITS = [
    { id: 'CO',    label: 'CO',     limit: 0.5000, unit: 'g/km', active: true },
    { id: 'HCNOx', label: 'HC+NOₓ', limit: 0.1700, unit: 'g/km', active: true },
    { id: 'NOx',   label: 'NOₓ',    limit: 0.0800, unit: 'g/km', active: true },
    { id: 'PM',    label: 'PM',     limit: 0.0045, unit: 'g/km', active: true },
    { id: 'PN',    label: 'PN',     limit: 6.0e11, unit: '#/km', active: true, isPn: true },
];

var COP_FUEL_LIMITS = {
    'PI':         COP_PI_LIMITS,
    'CI':         COP_CI_LIMITS,
    'Híbrido PI': COP_PI_LIMITS,
    'Híbrido CI': COP_CI_LIMITS,
};

// ═══════════════════════════════════════════════════════════════════════════════
// [v19.0] ALCANCE DEL CoP — [3.13.0] desde 3.13.0 lo definen las parejas de
// COP_HQ_RULES (abajo); COP_SCOPE_DEFAULT queda solo para un alcance personalizado
// guardado antes. El resto del catálogo (EURO-2/3/4, SULEV 30,
// BRAZIL L8, EVs) se prueba pero NO entra al juicio de conformidad.
//
// Esto además tapa un agujero real: COP_PI_LIMITS/COP_CI_LIMITS tienen los límites
// Euro 6 escritos a fuego y NUNCA consultan getRegulationProfile(). Fuera de este
// alcance eso juzga mal — EURO-2 (CO 2.2 real vs 1.0 aplicado) y EURO-4 (NOx 0.08
// vs 0.06) salen NO CONCORDANTE sin serlo, y SULEV 30 se compara en g/km contra
// datos capturados en g/mi, que es el sentido peligroso (aprobar lo que falla).
// DENTRO del alcance no hay problema: EURO-5, EURO-6C/6E y PRE-EURO 7 comparten
// exactamente estos valores. copLimitsForFamily() lo verifica en cada render en
// vez de confiar en que siga siendo cierto.
// ═══════════════════════════════════════════════════════════════════════════════
var COP_SCOPE_DEFAULT = {
    regulations: ['EURO-5', 'EURO-6E', 'PRE-EURO 7'],
    regions:     ['EUROPE', 'MIDDLE EAST']
};

// ═══════════════════════════════════════════════════════════════════════════════
// [3.13.0] REGLAS DE CORPORATIVO — LA definición de qué entra al CoP y cuánto pide
//
// El alcance ya no es "estas normas × estas regiones" (eso metía Europa EURO-5, que no
// pide, y dejaba fuera General EURO-6C). Es una lista de PAREJAS región + norma, cada
// una con su regla del año calendario:
//   'lot' → copLotRequired (3 hasta 7,500 u; +3 por cada 5,000 o fracción después)
//   'one' → 1 ensayo por familia con producción en el año
// Decisión del laboratorio (20-oct-2026). Una pareja nueva = una fila aquí.
// [3.22.0] Alcance corregido por el laboratorio (27-oct-2026): PRE-EURO 7 y EURO 7 (lotes)
// y, en Medio Oriente, SOLO el BL7m EURO-5 (1 por familia). General EURO-6C y las CL4 de
// Medio Oriente salen. `mod` (opcional) acota la fila a un modelo.
// ═══════════════════════════════════════════════════════════════════════════════
var COP_HQ_RULES = [
    { region: 'EUROPE',      reg: 'PRE-EURO 7', rule: 'lot', label: 'Europa · PRE-EURO 7' },
    { region: 'EUROPE',      reg: 'EURO 7',     rule: 'lot', label: 'Europa · EURO 7' },
    { region: 'MIDDLE EAST', reg: 'EURO-5', mod: 'BL7m', rule: 'one', label: 'Medio Oriente · BL7m EURO-5' }
];

/** Normaliza para comparar normas/regiones: sin acentos, sin separadores, mayúsculas. */
function _copNormKey(s) {
    return String(s == null ? '' : s)
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .toUpperCase().replace(/[\s\-_/.]+/g, '');
}
/** Región normalizada: EUROPA y EUROPE son la misma (homoIsEurope acepta ambas). */
function _copNormRegion(s) {
    var k = _copNormKey(s);
    return k === 'EUROPA' ? 'EUROPE' : k;
}
/** Región y norma de una config del plan (`{rgn, reg}`) o de un vehículo (`{config:{…}}`). */
function _copRgnReg(x) {
    var cfg = (x && x.config) || x || {};
    return { rgn: cfg['REGION'] || cfg.rgn || (x && x.rgn) || '',
             reg: cfg['EMISSION REGULATION'] || cfg.reg || (x && x.reg) || '',
             mod: cfg['Modelo'] || cfg.mod || (x && x.mod) || '' };
}

/**
 * [3.13.0] LA regla de corporativo de una configuración o un vehículo. PURA.
 * Devuelve la fila de COP_HQ_RULES (`{region, reg, rule, label}`) o null.
 */
function copHqRuleFor(x, rules) {
    if (!x) return null;
    var rr = _copRgnReg(x);
    var rk = _copNormRegion(rr.rgn), gk = _copNormKey(rr.reg);
    if (!rk || !gk) return null;
    var list = rules || COP_HQ_RULES;
    var mk = _copNormKey(rr.mod);
    for (var i = 0; i < list.length; i++) {
        if (_copNormRegion(list[i].region) !== rk || _copNormKey(list[i].reg) !== gk) continue;
        if (list[i].mod && _copNormKey(list[i].mod) !== mk) continue;   // [3.22.0] fila de un solo modelo
        return list[i];
    }
    return null;
}

// copYearRequired(rule, units) — cuántos pide cada regla — vive en copreport.js, junto a copLotRequired.

/** ¿Hay un alcance personalizado guardado? (anterior a 3.13.0; ninguna pantalla lo escribe). */
function _copCustomScope() {
    var s = (typeof copState !== 'undefined' && copState.scope) ? copState.scope : null;
    return !!(s && ((Array.isArray(s.regulations) && s.regulations.length) || (Array.isArray(s.regions) && s.regions.length)));
}

/** El alcance vigente. Sin uno personalizado, las normas y regiones de COP_HQ_RULES. */
function copScope() {
    var s = (typeof copState !== 'undefined' && copState.scope) ? copState.scope : null;
    if (!_copCustomScope()) {
        var regs = [], rgns = [];
        COP_HQ_RULES.forEach(function(r) {
            if (regs.indexOf(r.reg) === -1) regs.push(r.reg);
            if (rgns.indexOf(r.region) === -1) rgns.push(r.region);
        });
        return { regulations: regs, regions: rgns, pairs: COP_HQ_RULES };
    }
    return {
        regulations: (Array.isArray(s.regulations) && s.regulations.length) ? s.regulations : COP_SCOPE_DEFAULT.regulations,
        regions:     (Array.isArray(s.regions)     && s.regions.length)     ? s.regions     : COP_SCOPE_DEFAULT.regions,
        pairs: null
    };
}

/** [3.13.0] El alcance dicho en una línea, para los textos ("Europa · PRE-EURO 7 · …"). */
function copScopeLabel() {
    var sc = copScope();
    if (sc.pairs) return sc.pairs.map(function(r) { return r.label; }).join(' · ');
    return sc.regulations.join(' · ') + ' en ' + sc.regions.join(' y ');
}

function copScopeHasReg(reg) {
    var k = _copNormKey(reg);
    if (!k) return false;
    return copScope().regulations.some(function(r) { return _copNormKey(r) === k; });
}
function copScopeHasRegion(rgn) {
    var k = _copNormRegion(rgn);
    if (!k) return false;
    return copScope().regions.some(function(r) { return _copNormRegion(r) === k; });
}

/**
 * LA definición de "esto entra al CoP". Acepta una config del plan (`{rgn, reg}`) o
 * un vehículo de db.vehicles (`{config:{REGION, 'EMISSION REGULATION'}}`).
 * Devuelve {ok, reason, kind, region, reg, rule} — el motivo se muestra en pantalla: lo
 * que queda fuera se declara, nunca se oculta en silencio.
 * [3.13.0] Sin alcance personalizado, entra lo que tiene regla de corporativo (pareja).
 */
function copInScope(x) {
    if (!x) return { ok: false, reason: 'sin datos' };
    var rr = _copRgnReg(x), rgn = rr.rgn, reg = rr.reg;
    if (!copScopeHasRegion(rgn)) return { ok: false, reason: 'región ' + (rgn || '(sin región)') + ' fuera del alcance CoP', kind: 'region', region: rgn, reg: reg };
    if (!_copCustomScope()) {
        var rule = copHqRuleFor(x);
        if (!rule) {
            // [3.22.0] La norma sí está en una fila pero acotada a otro modelo: se dice así.
            var porModelo = COP_HQ_RULES.filter(function(r) { return r.mod && _copNormRegion(r.region) === _copNormRegion(rgn) && _copNormKey(r.reg) === _copNormKey(reg); });
            if (porModelo.length) return { ok: false, reason: 'en ' + rgn + ' ' + reg + ' solo cuenta ' + porModelo.map(function(r) { return r.mod; }).join(', ') + ' para CoP', kind: 'model', region: rgn, reg: reg };
            return { ok: false, reason: 'norma ' + (reg || '(sin norma)') + ' en ' + rgn + ' fuera del alcance CoP', kind: 'regulation', region: rgn, reg: reg };
        }
        return { ok: true, reason: '', region: rgn, reg: reg, rule: rule };
    }
    if (!copScopeHasReg(reg))    return { ok: false, reason: 'norma ' + (reg || '(sin norma)') + ' fuera del alcance CoP', kind: 'regulation', region: rgn, reg: reg };
    return { ok: true, reason: '', region: rgn, reg: reg, rule: copHqRuleFor(x) };
}

// ─── CACHE DEL PANORAMA ───────────────────────────────────────────────────────
// copPortfolioRows() recorre db.vehicles × familias × gases y la consume también
// pnGetActiveAlerts, que corre en CADA render del Panel. Sin memo el Panel se
// arrastra. La clave es barata a propósito: no se serializa nada.
var _copRev = 0;
var _copPortfolioCache = null;
function _copBumpRev() { _copRev++; _copPortfolioCache = null; }
function copInvalidateCache() { _copBumpRev(); }

// ─── ESTADO ───────────────────────────────────────────────────────────────────
var COP_LS_KEY = 'kia_cop_v1';
var copState = {
    view:          'overview', // 'overview' | 'validator' | 'spc' | 'dossier'
    regulation:    'R154',
    fuelType:      'PI',
    region:        '',      // filtro de región para el selector de familia
    familyKey:     '',      // familia seleccionada (misma clave que el Plan)
    familyLabel:   '',
    activePolls:   null,
    vehicles:      null,    // filas = VINes: {id, vin, values:{pollId}, source:'auto'|'manual'}
    showTable:     false,
    showFormula:   false,
    _lastDecision: null,
    saved:         [],      // juicios guardados
    spc:           null,    // estado de la sub-pestaña Control SPC
    scope:         null,    // alcance CoP (null = COP_SCOPE_DEFAULT) — ver copScope()
};

function copPersist() {
    try {
        localStorage.setItem(COP_LS_KEY, JSON.stringify({
            view: copState.view, regulation: copState.regulation, fuelType: copState.fuelType,
            region: copState.region, familyKey: copState.familyKey, familyLabel: copState.familyLabel,
            activePolls: copState.activePolls, vehicles: copState.vehicles, saved: copState.saved,
            spc: copState.spc, scope: copState.scope,
            present: copState.present, ovFilter: copState.ovFilter,
            families: copCleanFamilies(copState.families), copSchema: copState.copSchema,
            // [3.12.0] Producción real del año y cortes semanales del reporte CoP (compartidos)
            yearProd: copState.yearProd, yearCuts: copState.yearCuts, yearExclude: copState.yearExclude,
            yearNotes: copState.yearNotes,  // [3.23.0] nota del laboratorio por semana
            _syncBase: copState._syncBase   // [3.44.0] sello de la última versión de la nube (envivo.js)
        }));
        _copBumpRev();
        return true;
    } catch (e) {
        console.error('copPersist: no se pudo guardar', e);
        if (typeof showToast === 'function') showToast('⚠️ Almacenamiento lleno — el CoP no se guardó. Libera espacio en Panel → Sistema.', 'error');
        return false;
    }
}
function copLoad() {
    var raw = null;
    try { raw = JSON.parse(localStorage.getItem(COP_LS_KEY)); } catch (e) {}
    if (raw && typeof raw === 'object') {
        ['view','regulation','fuelType','region','familyKey','familyLabel','activePolls','vehicles','saved','spc','scope','present','ovFilter','families','copSchema','yearProd','yearCuts','yearExclude','yearNotes','_syncBase'].forEach(function(k) {
            if (raw[k] !== undefined && raw[k] !== null) copState[k] = raw[k];
        });
        copCleanFamilies(copState.families);
    }
}
var _copLoaded = false;
function copInitState() {
    if (!_copLoaded) { copLoad(); _copLoaded = true; }
    if (!copState.activePolls) {
        copState.activePolls = {};
        (COP_FUEL_LIMITS[copState.fuelType] || COP_PI_LIMITS).forEach(function(p) { copState.activePolls[p.id] = p.active; });
    }
    if (!copState.vehicles || !copState.vehicles.length) {
        copState.vehicles = [
            { id: 1, vin: '', values: {}, source: 'manual' },
            { id: 2, vin: '', values: {}, source: 'manual' },
            { id: 3, vin: '', values: {}, source: 'manual' },
        ];
    }
    if (!copState.saved) copState.saved = [];
    if (!copState.spc || typeof copState.spc !== 'object') {
        copState.spc = { familyKey: '', gas: '', showZones: true, showLimit: true, pctMode: false, allScopes: false };
    }
    if (copState.spc.allScopes === undefined) copState.spc.allScopes = false;
    if (!COP_VIEWS.some(function(t) { return t[0] === copState.view; })) copState.view = 'overview';

    // ── Migración a mesa de trabajo por familia (v19.0) ───────────────────────
    // IDEMPOTENTE a propósito: copSyncReload() la vuelve a ejecutar en cada pull
    // de Firebase, así que no puede duplicar ni volver a sembrar nada.
    if (!copState.families) copState.families = {};
    if (copState.copSchema !== 2) {
        var tieneAlgo = (copState.vehicles || []).some(function(v) {
            return v.vin || Object.keys(v.values || {}).length;
        });
        if (copState.familyKey && tieneAlgo && !copState.families[copState.familyKey]) {
            copState.families[copState.familyKey] = {
                key: copState.familyKey,
                vehicles: copState.vehicles,
                activePolls: JSON.parse(JSON.stringify(copState.activePolls || {})),
                fuelType: copState.fuelType, regulation: copState.regulation,
                updatedAt: new Date().toISOString(), updatedBy: ''
            };
        }
        copState.copSchema = 2;
    }

    // ── [v20.8] La carrocería entró a la clave de familia (7 → 8 segmentos) ───
    // Idempotente (solo actúa sobre claves de 7 segmentos) y corre también tras cada
    // pull de sync, porque un dispositivo sin actualizar puede reintroducir claves
    // viejas. Una mesa de trabajo vieja solo se adopta si la familia tenía UNA sola
    // carrocería en el catálogo (los VINes capturados son de una carrocería concreta
    // — repartirlos a ciegas sería inventar); si tenía varias, se queda con su clave
    // vieja, inofensiva. `ovHidden` sí se duplica a todas: ocultar era una intención
    // sobre el grupo entero. Los juicios guardados NUNCA se reescriben — se empatan
    // por prefijo en _copJudgmentMatchesFamily.
    try {
        var _bodiesOf = function(oldKey) {
            var out = {};
            if (typeof tpState === 'object' && tpState && Array.isArray(tpState.planData) &&
                typeof tpFamilyKeyForCfg === 'function') {
                tpState.planData.forEach(function(c) {
                    var nk = tpFamilyKeyForCfg(c);
                    if (nk.split('|').slice(0, 7).join('|') === oldKey) out[nk] = true;
                });
            }
            return Object.keys(out);
        };
        Object.keys(copState.families).forEach(function(k) {
            if (String(k).split('|').length !== 7) return;
            var nks = _bodiesOf(k);
            if (nks.length === 1 && !copState.families[nks[0]]) {
                copState.families[nks[0]] = copState.families[k];
                copState.families[nks[0]].key = nks[0];
                delete copState.families[k];
                if (copState.familyKey === k) copState.familyKey = nks[0];
            }
        });
        if (copState.ovHidden) {
            Object.keys(copState.ovHidden).forEach(function(k) {
                if (String(k).split('|').length !== 7) return;
                _bodiesOf(k).forEach(function(nk) { copState.ovHidden[nk] = true; });
                delete copState.ovHidden[k];
            });
        }
        // Selecciones de UI con clave vieja que no se pudo remapear: a limpio.
        if (copState.familyKey && String(copState.familyKey).split('|').length === 7) {
            var _nksSel = _bodiesOf(copState.familyKey);
            copState.familyKey = _nksSel.length === 1 ? _nksSel[0] : '';
            if (!copState.familyKey) copState.familyLabel = '';
        }
        if (copState.spc && copState.spc.familyKey && String(copState.spc.familyKey).split('|').length === 7) {
            var _nksSpc = _bodiesOf(copState.spc.familyKey);
            copState.spc.familyKey = _nksSpc.length === 1 ? _nksSpc[0] : '';
        }
    } catch (e) {}

    // Reengancha el alias tras un copLoad() (el array recuperado del disco es otro
    // objeto que el guardado dentro de families).
    if (copState.familyKey && copState.families[copState.familyKey]) {
        var _f = copState.families[copState.familyKey];
        if (_f.vehicles && _f.vehicles.length) copState.vehicles = _f.vehicles;
        else _f.vehicles = copState.vehicles;
    }
}

// Recargar copState desde localStorage (lo usa Firebase sync tras hacer pull/merge).
function copSyncReload() {
    _copLoaded = false;
    copInitState();
    _copBumpRev();
    if (!document.getElementById('platform-cop') || typeof copRender !== 'function') return;
    // v19.0: si el técnico está capturando un valor, un pull de la nube le borraba
    // lo que llevaba escrito (copRender rehace el innerHTML entero). Se difiere el
    // repintado hasta que suelte el campo.
    var ae = document.activeElement;
    if (ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName) && ae.closest && ae.closest('#platform-cop')) {
        if (!_copPendingRender) {
            _copPendingRender = true;
            ae.addEventListener('blur', function once() {
                ae.removeEventListener('blur', once);
                _copPendingRender = false;
                if (document.getElementById('platform-cop')) copRender();
            });
        }
        return;
    }
    copRender();
}
var _copPendingRender = false;

// ═══════════════════════════════════════════════════════════════════════════════
// [v19.0] MESA DE TRABAJO POR FAMILIA
//
// Hasta v18.6 existía UNA sola tabla (`copState.vehicles`) y copAutoPopulateVins la
// reasignaba entera al elegir familia: cambiar de familia borraba sin avisar lo que
// se había capturado a mano en la anterior. Con 45 configuraciones en el alcance eso
// hace imposible llevar varias familias en paralelo, que es el trabajo real.
//
// `copState.vehicles` SIGUE existiendo como ALIAS VIVO del array de la familia
// abierta, así que los ~20 sitios que leen o mutan elementos no se tocan. El único
// punto autorizado de REASIGNACIÓN es _copSetVehicles().
//
// REGLA: nunca escribir `copState.vehicles = ...` directo. Siempre _copSetVehicles().
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * [2.29.1] Sin familia abierta NO hay mesa que guardar. Antes se creaba
 * `families['']` (al pintar el Validador, vía copCo2Factors) y Firestore rechaza un
 * nombre de campo vacío: cada subida del CoP desde ese equipo fallaba (#175).
 * PURA: quita la clave vacía de un mapa de familias (devuelve el mismo objeto).
 */
function copCleanFamilies(families) {
    if (families && typeof families === 'object' && Object.prototype.hasOwnProperty.call(families, '')) delete families[''];
    return families;
}

/** Estado guardado de una familia (lo crea si no existía). Sin clave: una mesa en memoria. */
function copFamilyState(key) {
    if (!copState.families) copState.families = {};
    var k = key || '';
    if (!k) {
        if (!copState._noFamily) copState._noFamily = {
            key: '', vehicles: null, activePolls: JSON.parse(JSON.stringify(copState.activePolls || {})),
            fuelType: copState.fuelType, regulation: copState.regulation, updatedAt: '', updatedBy: ''
        };
        return copState._noFamily;
    }
    if (!copState.families[k]) {
        copState.families[k] = {
            key: k, vehicles: null,
            activePolls: JSON.parse(JSON.stringify(copState.activePolls || {})),
            fuelType: copState.fuelType, regulation: copState.regulation,
            updatedAt: '', updatedBy: ''
        };
    }
    return copState.families[k];
}

/** ÚNICO punto de reasignación del array. Mantiene el alias y sella la familia. */
function _copSetVehicles(arr) {
    copState.vehicles = arr;
    var f = copFamilyState(copState.familyKey);
    f.vehicles = arr;
    f.activePolls = JSON.parse(JSON.stringify(copState.activePolls || {}));
    f.fuelType = copState.fuelType;
    f.regulation = copState.regulation;
    f.updatedAt = new Date().toISOString();
    f.updatedBy = _copWho();
}

/** Abre la mesa de trabajo de una familia: la recupera si ya existía. */
function _copOpenFamilyState(key) {
    var f = copFamilyState(key);
    if (f.vehicles && f.vehicles.length) {
        copState.vehicles = f.vehicles;           // MISMA referencia: el alias vive
        if (f.activePolls) copState.activePolls = f.activePolls;
        if (f.fuelType) copState.fuelType = f.fuelType;
        if (f.regulation) copState.regulation = f.regulation;
        return true;
    }
    return false;
}

// ─── FAMILIA + VINes + GUARDADO ──────────────────────────────────────────────
function _copEsc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'); }
function copPlanData() { return (typeof tpState !== 'undefined' && tpState.planData) ? tpState.planData : []; }
function copRegions() {
    // Solo las regiones del alcance que además existen en el plan importado.
    var set = {};
    copPlanData().forEach(function(c) { if (c.rgn && copScopeHasRegion(c.rgn)) set[c.rgn] = true; });
    return Object.keys(set).sort();
}

/**
 * [v19.0] Lo que queda FUERA del alcance CoP, agrupado por motivo. El Panorama lo
 * declara — una configuración que no aparece porque se filtró es exactamente el tipo
 * de omisión que un auditor pregunta.
 */
function copOutOfScopeSummary() {
    var byReason = {}, total = 0;
    copPlanData().forEach(function(c) {
        var s = copInScope(c);
        if (s.ok) return;
        total++;
        var label = s.kind === 'region' ? ('Región ' + (s.region || '(sin región)'))
                  : s.kind === 'model' ? ('Otro modelo en ' + (s.region || '') + ' ' + (s.reg || ''))
                                        : ('Norma ' + (s.reg || '(sin norma)'));
        if (!byReason[label]) byReason[label] = { label: label, kind: s.kind, n: 0 };
        byReason[label].n++;
    });
    return {
        total: total,
        groups: Object.keys(byReason).map(function(k) { return byReason[k]; })
                      .sort(function(a, b) { return b.n - a.n; })
    };
}

// Familias reusando el MISMO agrupamiento del Plan (tpFamilyKeyForCfg).
// v19.0: solo las del alcance CoP (copInScope).
function copFamilies() {
    var fams = {};
    copPlanData().forEach(function(c) {
        if (typeof tpFamilyKeyForCfg !== 'function') return;
        if (!copInScope(c).ok) return;
        var k = tpFamilyKeyForCfg(c);
        if (!fams[k]) fams[k] = { key: k, mod: c.mod, eng: c.eng, tx: c.tx, my: c.my, reg: c.reg,
                                  ep: (c.ep && c.ep !== '0') ? c.ep : '',
                                  engpkg: (c.engpkg && c.engpkg !== '0') ? c.engpkg : '',
                                  body: (c.body && c.body !== '0') ? c.body : '', rgns: {} };
        if (c.rgn) fams[k].rgns[c.rgn] = true;
    });
    return Object.keys(fams).map(function(k) {
        var f = fams[k];
        // v20.8: el tren motriz (MILD HEV, HIGH/LOW POWER) y la carrocería SON parte del
        // nombre — dos familias que solo difieren en eso se veían idénticas en pantalla.
        f.label = [f.mod, f.eng, f.tx, f.my, f.reg, f.ep, f.engpkg, f.body].filter(Boolean).join(' · ');
        f.regionsArr = Object.keys(f.rgns);
        return f;
    }).sort(function(a, b) { return a.label < b.label ? -1 : a.label > b.label ? 1 : 0; });
}
// Clave de familia derivada de un vehículo COP15 (db.vehicles) — replica tpFamilyKeyForCfg con headers crudos.
function copVehicleFamilyKey(v) {
    var cfg = (v && v.config) ? v.config : {};
    var mod = cfg['Modelo'] || '', eng = cfg['ENGINE CAPACITY'] || '', tx = cfg['TRANSMISSION'] || '',
        my = cfg['MODEL YEAR (VIN)'] || '', reg = cfg['EMISSION REGULATION'] || '',
        ep = cfg['ENVIRONMENT PACKAGE'] || '', engpkg = cfg['ENGINE PACKAGE'] || '',
        body = cfg['BODY TYPE'] || '';
    return mod + '|' + eng + '|' + tx + '|' + my + '|' + reg + '|' + ((ep && ep !== '0') ? ep : '') + '|' + ((engpkg && engpkg !== '0') ? engpkg : '') + '|' + ((body && body !== '0') ? body : '');
}

// [3.12.0] Familia del AÑO CALENDARIO — encima de la clave de siempre (ver copreport.js).
// ─── La familia del año calendario ──────────────────────────────────────────
// Misma clave de 8 segmentos (mod|eng|tx|MY|reg|ep|engpkg|body) con el MY reemplazado:
// así `_copFamilyEmissionReg` (parts[4]) y todo parseo por posición siguen sirviendo, y
// la mesa del validador vive en copState.families[clave] como cualquier otra.
var COP_YEAR_SEG = 'CAL ';

/**
 * [3.26.0] Modelos cuya familia del WVTA (familia de interpolación) cubre TODAS sus
 * carrocerías: en el CoP de corporativo su 5DR y su WGN son UNA familia. Lo confirmó el
 * laboratorio con el WVTA de CL4MH (30-oct-2026). Solo cambia la familia del AÑO
 * CALENDARIO (encima de la clave de siempre, regla v19.1): la clave por año modelo,
 * las series SPC y los juicios guardados siguen separando la carrocería (v20.8).
 * Un modelo nuevo con familia compartida = una entrada aquí.
 */
var COP_WVTA_SHARED_BODY = ['CL4MH'];

/** ¿La carrocería deja de separar familias de este modelo en el CoP del año? PURA. */
function copBodySharedFor(mod) {
    var m = String(mod || '').trim().toUpperCase();
    return !!m && COP_WVTA_SHARED_BODY.some(function(x) { return String(x).toUpperCase() === m; });
}

/** Clave de la familia del año calendario a partir de la clave de siempre. PURA. */
function copYearKeyOf(familyKey, year) {
    var p = String(familyKey || '').split('|');
    if (p.length < 8) return '';
    p[3] = COP_YEAR_SEG + year;
    if (copBodySharedFor(p[0])) p[7] = '';
    return p.join('|');
}
/** El año de una clave de año calendario, o null si es una clave por año modelo. PURA. */
function copYearOfKey(key) {
    var p = String(key || '').split('|');
    var m = p.length >= 8 ? /^CAL (\d{4})$/.exec(p[3]) : null;
    return m ? Number(m[1]) : null;
}

/**
 * LA forma de preguntar si un vehículo es de una familia (por año modelo O por año
 * calendario). En una familia de año calendario entran todos los MY de la familia, y
 * solo los ensayos con fecha de prueba en ese año (`vehicleTestDate`).
 */
function copVehicleInFamily(v, key) {
    if (!v || !key) return false;
    var fk = copVehicleFamilyKey(v);
    var y = copYearOfKey(key);
    if (y === null) return fk === key;
    if (copYearKeyOf(fk, y) !== key) return false;
    var d = (typeof vehicleTestDate === 'function') ? vehicleTestDate(v) : '';
    return !!d && Number(d.slice(0, 4)) === y;
}

/**
 * [2.4.0] ✏️ Corregir alta: el VIN y/o la familia de un vehículo cambiaron.
 * - El VIN se renombra en toda mesa de trabajo donde aparezca.
 * - Si cambió la familia, sus filas AUTOMÁTICAS salen de la familia anterior (vinieron
 *   de las pruebas de esa familia y ya no le pertenecen); copSyncVinsFromTests las
 *   traerá a la nueva al abrirla. Las MANUALES se quedan: las tecleó alguien y decidir
 *   a dónde van no le toca a la app.
 * - Los JUICIOS guardados (copState.saved) NO se tocan: son evidencia congelada.
 * `before` = {vin, famKey}. Devuelve {renamed, removed, manualLeft}.
 */
function copOnVehicleAltaCorrected(vehicle, before) {
    var out = { renamed: 0, removed: 0, manualLeft: 0 };
    if (!vehicle || typeof copState !== 'object' || !copState || !copState.families) return out;
    before = before || {};
    var newKey = copVehicleFamilyKey(vehicle);
    var oldKey = before.famKey || '';
    var ahora = new Date().toISOString();
    // [3.22.0] Dejó de ser conformidad de la producción: sus filas automáticas salen de la mesa.
    var yaNoCuenta = before.purpose !== undefined && copPurposeCounts(before.purpose) && !copPurposeCounts(vehicle.purpose);
    Object.keys(copState.families).forEach(function(k) {
        var f = copState.families[k];
        if (!f || !Array.isArray(f.vehicles)) return;
        var tocada = false;
        for (var i = f.vehicles.length - 1; i >= 0; i--) {
            var r = f.vehicles[i];
            if (!r || !r.vin || (r.vin !== before.vin && r.vin !== vehicle.vin)) continue;
            if ((oldKey && oldKey !== newKey && k === oldKey) || (yaNoCuenta && r.vin === vehicle.vin)) {
                if (r.source === 'auto') { f.vehicles.splice(i, 1); out.removed++; tocada = true; continue; }
                out.manualLeft++;
            }
            if (before.vin && r.vin === before.vin && vehicle.vin !== before.vin) { r.vin = vehicle.vin; out.renamed++; tocada = true; }
        }
        if (tocada) {
            f.vehicles.forEach(function(r, idx) { if (r) r.id = idx + 1; });   // mismo criterio que el merge: renumerar
            f.updatedAt = ahora;
        }
    });
    if (out.renamed || out.removed) {
        if (typeof copInvalidateCache === 'function') copInvalidateCache();
        copPersist();
    }
    return out;
}

// [v20.8] La clave de familia pasó de 7 a 8 segmentos (entró la carrocería). Los
// juicios guardados con la clave vieja NO se reescriben — son evidencia congelada —
// sino que se EMPATAN por prefijo: el juicio de la familia combinada de entonces
// cubría ambas carrocerías, así que aparece en la historia de las dos.
function _copFamKeyLegacy(key) {
    var p = String(key || '').split('|');
    return p.length >= 8 ? p.slice(0, 7).join('|') : null;
}
function _copJudgmentMatchesFamily(j, familyKey) {
    if (!j || !j.familyKey) return false;
    if (j.familyKey === familyKey) return true;
    var legacy = _copFamKeyLegacy(familyKey);
    return !!legacy && j.familyKey === legacy;
}
/** [3.12.0] Validador por año calendario ('cal') o por año modelo ('my'). Preferencia del equipo. */
function copSetGroupBy(mode) {
    var m = mode === 'my' ? 'my' : 'cal';
    if (uiPref('copGroupBy') === m) return;
    uiPref('copGroupBy', m);
    var isYear = copYearOfKey(copState.familyKey) !== null;
    if (copState.familyKey && isYear !== (m === 'cal')) { copState.familyKey = ''; copState.familyLabel = ''; }
    copPersist(); copRender();
}
function copSetRegion(r) { copState.region = r; copState.familyKey = ''; copState.familyLabel = ''; copPersist(); copRender(); }
function copSelectFamily(key) {
    copState.familyKey = key;
    var fam = copPortfolioRows().find(function(f) { return f.key === key; })
           || copFamilies().find(function(f) { return f.key === key; })
           || (copYearOfKey(key) !== null && typeof copYearValidatorFamilies === 'function' ? copYearValidatorFamilies(copYearOfKey(key)).find(function(f) { return f.key === key; }) : null);
    copState.familyLabel = fam ? fam.label : '';
    if (key) {
        // Si esta familia ya tenía mesa de trabajo, se recupera tal cual quedó; si no,
        // se ARRANCA EN LIMPIO antes de sembrarla desde los vehículos probados. Sin ese
        // borrón, copState.vehicles seguía apuntando al array de la familia anterior y
        // la nueva heredaba sus VINes (incluidos los capturados a mano).
        if (!_copOpenFamilyState(key)) copState.vehicles = [];
        copSyncVinsFromTests(key);
    }
    copPersist(); copRender();
}

/**
 * [v19.0] Sincroniza la tabla con los vehículos ya probados de la familia.
 * Reemplaza a copAutoPopulateVins, que REEMPLAZABA la tabla entera.
 *
 * Reglas, en este orden:
 *   1. Las filas manuales no se tocan nunca.
 *   2. Una celda con valor NO se sobrescribe jamás. Si el laboratorio tiene otro
 *      número, se marca la fila `staleAuto` y se avisa — reescribir en silencio un
 *      valor sobre el que ya se emitió un juicio es exactamente el hallazgo que este
 *      módulo existe para evitar.
 *   3. Los VINes probados que no estén en la tabla se agregan.
 */
function copSyncVinsFromTests(key) {
    var vehicles = (typeof db !== 'undefined' && db.vehicles) ? db.vehicles : [];
    var rows = (copState.vehicles && copState.vehicles.length) ? copState.vehicles.slice() : [];
    // [2.31.0] Una fila AUTOMÁTICA que vino de una prueba que no sirve para CoP sale de la
    // mesa: la puso la máquina con un dato que ya no vale. Las manuales se quedan (las
    // decide una persona) y _copMesaExclusions las deja fuera del cálculo.
    var removed = 0;
    rows = rows.filter(function(r) {
        if (r.source !== 'auto' || !r.vin) return true;
        if (!_copRowFromUnusable(r, key, vehicles)) return true;
        removed++;
        return false;
    });
    var byVin = {};
    rows.forEach(function(r) { if (r.vin) byVin[String(r.vin).trim().toUpperCase()] = r; });
    var nextId = rows.reduce(function(m, r) { return Math.max(m, r.id || 0); }, 0) + 1;
    var added = 0, stale = 0;

    var visto = {};
    vehicles.forEach(function(v) {
        if (!v.vin || !copVehicleInFamily(v, key)) return;   // [3.12.0] también por año calendario
        // [2.30.0] Una prueba histórica de VETS entra solo ya confirmada por quien aprueba.
        if (typeof vehicleIsHistoric === 'function' && vehicleIsHistoric(v) && !(v.historic && v.historic.state === 'confirmado')) return;
        // [2.31.0] Aceptada pero no usable para CoP (p. ej. IWR fuera de rango): no entra.
        if (!copTestUsable(v).usable) return;
        // [3.22.0] Ni una prueba que no se registró como conformidad de la producción.
        if (!copPurposeCounts(v.purpose)) return;
        var vk = String(v.vin).trim().toUpperCase();
        // [3.41.0] Un VIN = una prueba: la misma para los gases y para el CO₂ (_copVinBestTest). Si
        // ninguna cuenta, solo espera en la mesa la que todavía no se aprueba; las demás se declaran.
        if (visto[vk]) return;
        var best = _copVinBestTest(v.vin, key, vehicles, true);
        if (best) v = best;
        else if (copResultApproved(v)) return;
        visto[vk] = true;
        var row = byVin[vk];
        if (!row) {
            var values = {};
            copGetActiveLimits().forEach(function(p) {
                var val = copResultValue(v, p.id);
                if (val !== null && val !== undefined) values[p.id] = String(val);
            });
            row = { id: nextId++, vin: v.vin, values: values, source: 'auto' };
            rows.push(row); byVin[vk] = row; added++;
            return;
        }
        if (row.source === 'manual') return;                 // regla 1
        var diff = false;
        copGetActiveLimits().forEach(function(p) {
            var val = copResultValue(v, p.id);
            if (val === null || val === undefined) return;
            var cur = row.values[p.id];
            if (cur === undefined || cur === '') { row.values[p.id] = String(val); return; }
            if (Math.abs(parseFloat(cur) - val) > 1e-9) diff = true;   // regla 2
        });
        if (diff) { row.staleAuto = true; stale++; } else { delete row.staleAuto; }
    });

    while (rows.length < 3) rows.push({ id: nextId++, vin: '', values: {}, source: 'manual' });
    _copSetVehicles(rows);
    return { added: added, stale: stale, removed: removed };
}

// ═══════════════════════════════════════════════════════════════════════════════
// [2.31.0] ¿ESTE ENSAYO SIRVE PARA CoP?
//
// Una prueba se puede aceptar (aprobar, archivar, quedar en el historial y en el F05)
// y aun así no servir para juzgar la conformidad de la familia: el caso que lo pidió
// es el índice de manejo de WLTP (IWR fuera de −2…+4 %). copTestUsable es LA
// definición; la usan la mesa del validador, el SPC, el Panorama, el expediente y el
// REQ del plan (tpTestedCountsForReq). Lo excluido se DECLARA, nunca se oculta.
// ═══════════════════════════════════════════════════════════════════════════════

/** ¿El ensayo de este vehículo sirve para CoP? → {usable, reasons, text}. */
function copTestUsable(vehicle) {
    var s = typeof vetsEvidence === 'function' ? vetsEvidence(vehicle) : (vehicle && vehicle.testData && vehicle.testData.vets);
    var reasons = (s && typeof vetsDriveTraceInvalid === 'function') ? vetsDriveTraceInvalid(s) : [];
    // [3.25.0] Una prueba que el aprobador declaró INVÁLIDA (falla con causa ajena al
    // vehículo) no cuenta. Una falla VÁLIDA sí: su valor entra al muestreo como cualquiera.
    var f = vehicle && vehicle.testData && vehicle.testData.failure;
    if (f && f.verdict === 'invalida') {
        reasons = reasons.concat([{ id: 'invalida', text: 'prueba invalidada al aprobar' + (f.causeLabel ? ': ' + f.causeLabel : '') }]);
    }
    return { usable: !reasons.length, reasons: reasons,
             text: reasons.map(function(r) { return r.text; }).join(' · ') };
}

function _copVinKey(v) { return String(v || '').trim().toUpperCase(); }

// [3.22.0] Al CoP solo entra lo que se registró como CONFORMIDAD DE LA PRODUCCIÓN
// (decisión del laboratorio, 27-oct-2026). EO, nuevo desarrollo, correlación,
// investigación u OBD no cuentan aunque sean de una familia del alcance. Sin propósito
// tampoco: "solo lo marcado". Esto es para la conformidad (mesa, veredicto, estatus del
// año, REQ de corporativo en el Plan); el SPC sigue leyendo todo lo aprobado
// (_copFinalGasValues), porque es control de proceso.
var COP_PURPOSES = ['COP-Emisiones'];

/** ¿Este propósito es conformidad de la producción? PURA. */
function copPurposeCounts(purpose) {
    return COP_PURPOSES.indexOf(String(purpose || '')) !== -1;
}

/**
 * [3.41.0] ¿El ensayo se corrió con los datos del COC (ICMS) de su unidad? homoCocCheck
 * (homolog.js) es LA definición. Solo aplica a Europa: UN R154 Apéndice 1 §1.1.
 */
function copCocCheck(v) {
    return (typeof homoCocCheck === 'function') ? homoCocCheck(v) : { applies: false, ok: true, state: 'na', text: '' };
}

/** Por qué un ensayo CoP de Europa YA PROBADO no tiene respaldo de su COC. '' si lo tiene o no aplica. */
function copNoCocText(v) {
    if (!v || !copPurposeCounts(v.purpose) || !copInScope(v).ok || !(typeof vehicleTestDate === 'function' && vehicleTestDate(v))) return '';
    var c = copCocCheck(v);
    return c.ok ? '' : c.text;
}

/** ¿Este ensayo cuenta para CoP? Propósito CoP, aprobado, usable Y (Europa) con el respaldo de su COC. */
function copTestCounts(v) {
    return !!v && copPurposeCounts(v.purpose) && copResultApproved(v) && copTestUsable(v).usable && !!_copRawGasValues(v) && copCocCheck(v).ok;
}

/** Por qué un ensayo del laboratorio no cuenta (o '' si cuenta). */
function copTestWhyNot(v) {
    if (v && !copPurposeCounts(v.purpose)) {
        var pl = (typeof uiLabel === 'function' && v.purpose) ? uiLabel('purpose', v.purpose) : (v.purpose || 'sin propósito');
        return 'se registró como ' + pl + ', no como conformidad de la producción';
    }
    var u = copTestUsable(v);
    if (!u.usable) return u.text;
    if (!copResultApproved(v)) return 'su prueba aún no está aprobada';
    if (!_copRawGasValues(v)) return 'sin resultados capturados';
    var coc = copCocCheck(v);
    return coc.ok ? '' : coc.text;
}

/** Orden de prueba; lo que no tiene fecha va al final. */
function _copByTestDate(a, b) {
    var da = _copSpcDate(a), dbb = _copSpcDate(b);
    if (!da !== !dbb) return da ? -1 : 1;
    return da < dbb ? -1 : da > dbb ? 1 : 0;
}

/** Ensayos del laboratorio de ese VIN en esa familia. */
function _copVinTests(vin, key, vehicles) {
    var vk = _copVinKey(vin);
    return vehicles.filter(function(v) { return v && v.vin && _copVinKey(v.vin) === vk && copVehicleInFamily(v, key); });
}

/**
 * ¿Una fila AUTOMÁTICA de la mesa ya no debe estar? Sale si sus valores son los de un
 * ensayo que no cuenta (no usable o sin aprobar: la pasada siguiente la vuelve a poner
 * vacía o con los de la re-prueba buena), o si está vacía y todos los ensayos de ese VIN
 * en la familia son no usables. Una fila vacía de una prueba en curso se queda: es el
 * lugar donde caerá su resultado al aprobarse.
 */
function _copRowFromUnusable(row, key, vehicles) {
    var mine = _copVinTests(row.vin, key, vehicles);
    if (!mine.length) return false;              // no es de este laboratorio/familia: no se toca
    var conValor = Object.keys(row.values || {}).some(function(k) { return _copNum(row.values[k]) !== null; });
    if (!conValor) return mine.every(function(v) { return !copTestUsable(v).usable || !copPurposeCounts(v.purpose); });
    return mine.filter(function(v) { return !copTestCounts(v) && _copRawGasValues(v); }).some(function(v) {
        var raw = _copRawGasValues(v), igual = true, alguno = false;
        Object.keys(row.values || {}).forEach(function(pid) {
            var cur = _copNum(row.values[pid]), val = copResultValue(v, pid, raw);
            if (cur === null || val === null) return;
            alguno = true;
            if (Math.abs(cur - val) > 1e-9) igual = false;
        });
        return alguno && igual;
    });
}

/**
 * VINes de la mesa que NO cuentan: los que en el laboratorio tienen ensayos en esa
 * familia y ninguno cuenta (no usable para CoP, o sin aprobar). → {VIN: texto}. Una fila
 * manual con ese VIN se queda en la tabla (la puso una persona) pero no entra al cálculo.
 */
function _copMesaExclusions(key) {
    var out = {};
    if (!key) return out;
    var vehicles = (typeof db !== 'undefined' && db.vehicles) ? db.vehicles : [];
    var porVin = {};
    vehicles.forEach(function(v) {
        if (!v || !v.vin || !copVehicleInFamily(v, key)) return;
        if (typeof vehicleIsHistoric === 'function' && vehicleIsHistoric(v) && !(v.historic && v.historic.state === 'confirmado')) return;
        if (!_copRawGasValues(v)) return;
        var vk = _copVinKey(v.vin);
        var e = porVin[vk] = porVin[vk] || { buenas: 0, texto: '' };
        if (copTestCounts(v)) e.buenas++; else e.texto = e.texto || copTestWhyNot(v);
    });
    Object.keys(porVin).forEach(function(vk) { if (!porVin[vk].buenas && porVin[vk].texto) out[vk] = porVin[vk].texto; });
    return out;
}

/**
 * El ensayo que representa a un VIN en la familia: el PRIMERO que cuenta, en orden de prueba (de
 * la familia primero). null si ninguno cuenta (o el VIN no es del laboratorio).
 * [3.41.0] Era el más reciente, y los gases de la mesa salían de otro (el primero de la lista):
 * una familia podía juzgarse con los gases de una prueba y el CO₂ de la repetición. Además, con el
 * más reciente bastaba repetir un vehículo hasta que saliera bien para borrar un mal resultado. La
 * norma pide vehículos distintos (R154 §8.2.1): una prueba válida no se reemplaza; la inválida (sin
 * COC, trazo fuera, invalidada al aprobar) nunca fue la primera que cuenta.
 */
function _copVinBestTest(vin, key, vehicles, familyOnly) {
    vehicles = vehicles || ((typeof db !== 'undefined' && db.vehicles) ? db.vehicles : []);
    var buenas = _copVinTests(vin, key, vehicles).filter(copTestCounts);
    if (familyOnly && !buenas.length) return null;
    // Una mesa con clave anterior a v20.8, o un VIN que alguien agregó a mano de otra
    // familia: se toma la prueba que cuenta de ese VIN, sea de la familia que sea.
    if (!buenas.length) {
        var vk = _copVinKey(vin);
        buenas = vehicles.filter(function(v) { return v && v.vin && _copVinKey(v.vin) === vk && copTestCounts(v); });
    }
    buenas.sort(_copByTestDate);
    return buenas.length ? buenas[0] : null;
}

/**
 * [2.31.0] Filas de CO₂ de la familia para estos VINes: el CO₂ APROBADO del ensayo que
 * cuenta (no el del liberador ni el de cualquier prueba con ese VIN) + el declarado del
 * ICMS + la fecha de la prueba (la secuencia de R154 va en orden de prueba).
 * Reemplaza a homoCo2RowsForVins (homolog.js, retirada en 2.31.0).
 */
function copCo2RowsFor(vins, key) {
    var vehicles = (typeof db !== 'undefined' && db.vehicles) ? db.vehicles : [];
    return (vins || []).filter(Boolean).map(function(vin) {
        var veh = _copVinBestTest(vin, key, vehicles);
        var vals = veh ? _copFinalGasValues(veh) : null;
        var m = vals ? _copNum(vals.CO2 != null ? vals.CO2 : vals.co2) : null;
        if (m === null && veh && typeof homoMeasuredCo2 === 'function') m = homoMeasuredCo2(veh);
        var h = (veh && typeof homoVehicleData === 'function') ? homoVehicleData(veh) : null;
        return { vin: vin, measured: m, target: h ? h.co2Target : null, homolog: h,
                 date: veh ? String(_copSpcDate(veh) || '') : '', vehicleId: veh ? veh.id : null };
    });
}

/**
 * [3.15.0] PM (g/km) y PN (#/km) de la prueba de VETS adjunta a un vehículo, o null. Solo
 * de una prueba aprobada (`copResultApproved`): la misma regla que el resto de los gases.
 * Una unidad que no se sabe convertir devuelve null — nunca un número inventado.
 */
function copVetsPmPn(vehicle, pollId) {
    if (!vehicle || !copResultApproved(vehicle)) return null;
    var ve = typeof vetsEvidence === 'function' ? vetsEvidence(vehicle) : (vehicle.testData && vehicle.testData.vets);
    var g = ve && ve.gases && ve.gases[pollId];
    var v = g ? _copNum(g.v) : null;
    if (v === null) {
        // [3.16.0] Sin VETS: lo que se cargó del COP Master (testData.extResults, ya en g/km y #/km).
        var ext = vehicle.testData && vehicle.testData.extResults;
        var ev = ext && ext.values ? _copNum(ext.values[pollId]) : null;
        return ev;
    }
    var u = String(g.u || '').trim().toLowerCase();
    if (pollId === 'PN') return (!u || u === '#/km') ? v : null;
    var F = { 'g/km': 1, 'mg/km': 0.001 };
    return F.hasOwnProperty(u) ? v * F[u] : null;
}

/** Filas de la mesa que entran al cálculo (gases y CO₂). */
function copMesaRows() {
    var ex = _copMesaExclusions(copState.familyKey);
    return (copState.vehicles || []).filter(function(r) { return !(r && r.vin && ex[_copVinKey(r.vin)]); });
}

/**
 * Ensayos con gases finales que NO sirven para CoP, para declararlos. Con `spc`, solo los que
 * tampoco entran a la carta de control (trazo de manejo, prueba invalidada); sin él, también los de
 * CoP sin el respaldo de su COC [3.41.0].
 * opts: {familyKey, allScopes, spc} → [{id, vin, familyKey, date, text, coc}]
 */
function copExcludedTests(opts) {
    opts = opts || {};
    var vehicles = (typeof db !== 'undefined' && db.vehicles) ? db.vehicles : [];
    var out = [];
    vehicles.forEach(function(v) {
        if (!v || !_copFinalGasValues(v)) return;
        var u = copTestUsable(v), coc = null;
        if (u.usable) {
            if (opts.spc || !copPurposeCounts(v.purpose)) return;
            coc = copCocCheck(v);
            if (coc.ok) return;
        }
        if (!opts.allScopes && !copInScope(v).ok) return;
        var k = copVehicleFamilyKey(v);
        if (opts.familyKey && !copVehicleInFamily(v, opts.familyKey)) return;
        out.push({ id: v.id, vin: v.vin || '(sin VIN)', familyKey: k, date: _copSpcDate(v), text: coc ? coc.text : u.text, coc: coc ? coc.state : '' });
    });
    return out;
}

/** Aviso de ensayos fuera del cálculo (validador, SPC). '' si no hay. */
function _copExcludedNoteHTML(list, where) {
    if (!list || !list.length) return '';
    var h = '<div class="cop-note cop-note--warn" data-cop-excluded="' + list.length + '">';
    h += '<div class="cop-note-title">⊘ ' + list.length + ' ensayo(s) aceptado(s) que NO cuentan para ' + _copEsc(where || 'CoP') + '</div>';
    h += '<ul style="margin: var(--space-xs) 0 0; padding-left: var(--space-lg);">';
    list.forEach(function(x) {
        h += '<li><span style="font-family:monospace;">' + _copEsc(x.vin) + '</span>' +
             (x.date ? ' · ' + _copEsc(String(x.date).slice(0, 10)) : '') + ' — ' + _copEsc(x.text) + '</li>';
    });
    var nCoc = list.filter(function(x) { return x.coc; }).length;
    h += '</ul><div class="u-muted-xs" style="margin-top: var(--space-xs);">Siguen en el historial y en su F05: la prueba se aceptó. ' +
         'Lo que no hacen es entrar al veredicto de CoP ni al REQ' + (nCoc ? '' : ', ni a la carta SPC') + '.</div>' +
         (nCoc && typeof copCocOpen === 'function' ? '<button type="button" class="btn btn-sm" style="margin-top: var(--space-sm);" onclick="copCocOpen()">📄 Revisar el respaldo del COC</button>' : '') + '</div>';
    return h;
}
// Compatibilidad: el nombre viejo sigue funcionando (ahora fusiona, no reemplaza).
function copAutoPopulateVins(key) { return copSyncVinsFromTests(key); }

/** Trae los valores del laboratorio para un VIN marcado `staleAuto`, a petición. */
function copAcceptLabValues(rowId) {
    var row = (copState.vehicles || []).find(function(r) { return r.id === rowId; });
    if (!row || !row.vin) return;
    var veh = _copVinBestTest(row.vin, copState.familyKey);   // [3.41.0] la que cuenta, no la primera con ese VIN
    if (!veh) return;
    var cambios = [];
    copGetActiveLimits().forEach(function(p) {
        var val = copResultValue(veh, p.id);
        if (val === null || val === undefined) return;
        if (String(row.values[p.id]) !== String(val)) {
            cambios.push(p.label + ': ' + row.values[p.id] + ' → ' + val);
            row.values[p.id] = String(val);
        }
    });
    delete row.staleAuto;
    _copSetVehicles(copState.vehicles);
    copPersist();
    if (typeof auditLog === 'function' && cambios.length) {
        auditLog('cop', 'lab_values_accepted', { type: 'cop', label: row.vin }, cambios.join(' · '));
    }
    if (typeof showToast === 'function') {
        showToast(cambios.length ? 'Valores del laboratorio aplicados a ' + row.vin : 'Ya coincidían', 'success');
    }
    copRender();
}
// Autollenado desde valores FINALES verificados (testData.gasResults capturados en
// liberación/aprobación) — nunca bolsas crudas del analizador: el juicio regulatorio
// exige valores finales. La celda queda source:'auto' y el técnico puede corregirla.
var COP_VALUE_FIELDS = { CO: 'CO', THC: 'THC', NMHC: 'NMHC', NOx: 'NOx', PM: 'PM', PN: 'PN' };

function _copNum(v) {
    if (v === null || v === undefined || v === '') return null;
    var n = parseFloat(String(v).replace(',', '.'));
    return isFinite(n) ? n : null;
}

/**
 * [2.31.0] ¿El resultado de este vehículo ya está APROBADO? Solo lo aprobado entra al
 * CoP: un archivado, o una prueba histórica confirmada. Una prueba que espera
 * aprobación trae los valores del liberador, que todavía pueden devolverse.
 */
function copResultApproved(v) {
    if (!v) return false;
    if (v.status === 'archived') return true;
    if (typeof vehicleIsHistoric === 'function' && vehicleIsHistoric(v)) return !!(v.historic && v.historic.state === 'confirmado');
    return false;
}

/** Valores capturados, aprobados o no (aprobador → liberador). Solo para comparar. */
function _copRawGasValues(vehicle) {
    var gr = vehicle && vehicle.testData && vehicle.testData.gasResults;
    if (!gr) return null;
    if (gr.aprobador && gr.aprobador.values) return gr.aprobador.values;
    if (gr.liberador && gr.liberador.values) return gr.liberador.values;
    return null;
}

/** Valores finales que cuentan para CoP/SPC: solo de un resultado aprobado. */
function _copFinalGasValues(vehicle) {
    return copResultApproved(vehicle) ? _copRawGasValues(vehicle) : null;
}

// ¿La regulación del vehículo guarda el combinado THC+NOx bajo el campo THC? (caso EURO-2)
function _copRegCombinesTHC(vehicle) {
    try {
        if (typeof _libGetVehicleRegulation !== 'function' || typeof getRegulationProfile !== 'function') return false;
        var prof = getRegulationProfile(_libGetVehicleRegulation(vehicle));
        if (!prof || !prof.gases) return false;
        var g = prof.gases.find(function(x) { return x.field === 'THC'; });
        return !!(g && /\+\s*NO/i.test(g.label || ''));
    } catch (e) { return false; }
}

function copResultValue(vehicle, pollId, rawValues) {
    var values = rawValues || _copFinalGasValues(vehicle);
    if (!values) return null;
    if (pollId === 'HCNOx') {
        var thc = _copNum(values.THC), nox = _copNum(values.NOx);
        if (thc !== null && nox !== null) return Math.round((thc + nox) * 10000) / 10000;
        if (thc !== null && nox === null && _copRegCombinesTHC(vehicle)) return thc;
        return null;
    }
    var field = COP_VALUE_FIELDS[pollId];
    var got = field ? _copNum(values[field]) : null;
    // [3.15.0] PM y PN no están en los perfiles de regulación (no se teclean al liberar):
    // salen de la prueba de VETS adjunta, que es la evidencia de ESA prueba aprobada.
    if (got === null && vehicle && !rawValues && (pollId === 'PM' || pollId === 'PN')) got = copVetsPmPn(vehicle, pollId);
    return got;
}
function copAddManualRow() {
    copInitState();
    var maxId = copState.vehicles.reduce(function(m, v) { return Math.max(m, v.id); }, 0);
    copState.vehicles.push({ id: maxId + 1, vin: '', values: {}, source: 'manual' });
    copPersist(); copRender();
}
function copRemoveRow(id) {
    var fila = copState.vehicles.find(function(v) { return v.id === id; }); if (!fila) return;
    var conDatos = fila.values && Object.keys(fila.values).some(function(k) { return fila.values[k] !== '' && fila.values[k] != null; });
    var quitar = function() {
        // [v24] Una fila con valores se iba de un toque y sin deshacer. `undoPush('cop')` es
        // no-op (CLAUDE.md v19.0), así que la foto se toma aquí.
        var antes = JSON.parse(JSON.stringify(copState.vehicles));
        _copSetVehicles(copState.vehicles.filter(function(v) { return v.id !== id; }));
        if (!copState.vehicles.length) copState.vehicles.push({ id: 1, vin: '', values: {}, source: 'manual' });
        copPersist(); copRender();
        toastUndo('Se quitó el VIN ' + (fila.vin || '(sin VIN)'), function() { _copSetVehicles(antes); copPersist(); copRender(); });
    };
    if (!conDatos) { quitar(); return; }  // una fila vacía no amerita pregunta
    showConfirmDialog({ title: '¿Quitar el VIN ' + _copEsc(fila.vin || '(sin VIN)') + '?',
        message: 'Se pierden los valores capturados en esa fila. Podrás deshacerlo unos segundos.',
        type: 'danger', confirmText: 'Quitar', cancelText: 'Cancelar' }).then(function(ok) { if (ok) quitar(); });
}
function copSetVin(el) {
    var id = parseInt(el.dataset.vid);
    var v = copState.vehicles.find(function(x) { return x.id === id; });
    if (v) v.vin = el.value;
    if (v && v.source !== 'auto') _copInTone(el, el.value);
    copPersist(); // sin re-render para no perder el foco
}
/** [3.24.0] La fecha de prueba de un VIN que el laboratorio no tiene (fila manual). */
function copSetRowDate(el) {
    var id = parseInt(el.dataset.vid);
    var v = copState.vehicles.find(function(x) { return x.id === id; });
    if (!v) return;
    var d = String(el.value || '');
    if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d)) return;
    if (d) v.testDate = d; else delete v.testDate;
    _copInTone(el, d);
    _copSetVehicles(copState.vehicles);
    copPersist();
}
/** [3.24.0] Ordena la mesa por fecha de prueba (lo que no tiene fecha va al final). */
function copSortMesaByDate() {
    copInitState();
    var key = copState.familyKey, vehicles = (typeof db !== 'undefined' && db.vehicles) ? db.vehicles : [];
    var conDia = copState.vehicles.map(function(r, i) { return { r: r, i: i, d: copMesaRowDate(r, key, vehicles).date }; });
    conDia.sort(function(a, b) {
        if (!a.d !== !b.d) return a.d ? -1 : 1;
        return a.d < b.d ? -1 : a.d > b.d ? 1 : a.i - b.i;
    });
    _copSetVehicles(conDia.map(function(x) { return x.r; }));
    copPersist(); copRender();
    if (typeof showToast === 'function') showToast('Mesa ordenada por fecha de prueba', 'success');
}
/**
 * v19.0 — el registro se CONGELA con lo que se usó para decidir.
 *
 * Un juicio tiene que poder leerse dentro de años sin el sistema que lo produjo:
 * si mañana cambia COP_PI_LIMITS o el perfil de la norma, un registro que solo
 * guarda "FAIL" deja de ser reproducible y por tanto deja de ser evidencia.
 * Se guardan escalares y cadenas — NUNCA objetos de db.vehicles ni la serie SPC
 * completa (la trampa de almacenamiento de v18.1).
 */
function copSaveJudgment() {
    if (typeof authRequire === 'function' && !authRequire('cop.judge', 'guardar el juicio CoP')) return;
    copInitState();
    var pollStats = copGetPollStats();
    var mv = copMesaVerdict(pollStats), decision = mv.verdict;
    var lim = copLimitsForFamily(copState.familyLabel ? _copFamilyEmissionReg(copState.familyKey) : '');

    copState.saved.unshift({
        id: 'cop_' + Date.now(),
        date: new Date().toISOString(),
        by: _copWho(),
        region: copState.region, familyKey: copState.familyKey, familyLabel: copState.familyLabel,
        regulation: copState.regulation, fuelType: copState.fuelType,
        emissionReg: _copFamilyEmissionReg(copState.familyKey),
        activePolls: JSON.parse(JSON.stringify(copState.activePolls)),
        // [3.24.0] Con la fecha de prueba de cada VIN: un registro dice CUÁNDO se ensayó cada uno.
        vehicles: JSON.parse(JSON.stringify(copMesaRows())).map(function(r) {
            var d = copMesaRowDate(r, copState.familyKey);
            if (d.date) { r.testDate = d.date; if (d.approx) r.testDateApprox = true; }
            return r;
        }),
        // [2.31.0] Lo que se dejó fuera, y por qué: el registro tiene que decirlo.
        excluded: copExcludedTests({ familyKey: copState.familyKey, allScopes: true }).map(function(x) {
            return { vin: x.vin, date: String(x.date || '').slice(0, 10), reason: x.text };
        }),
        // ── congelado: sin esto el registro no es reproducible ──
        limitsUsed: copGetActiveLimits().map(function(p) {
            return { id: p.id, label: p.label, limit: p.limit, unit: p.unit, isPn: !!p.isPn };
        }),
        limitsSource: (lim && lim.mismatches && lim.mismatches.length) ? 'euro6-integrado (NO coincide con el perfil)'
                     : (lim && lim.profile) ? 'perfil ' + (lim.profile.name || '') : 'euro6-integrado',
        // [3.15.0] Método de HQ: Xtests con DF contra A·L − VAR/L (los juicios anteriores
        // traen U/a/b de R83 y se leen con su método: `method` ausente = 'r83-u').
        cvSource: 'UN R154 §2.1.1 (A = 1.05) · DF asignado R83/R154',
        method: 'r154-2.1.1',
        stats: pollStats.filter(function(p) { return p.stats; }).map(function(p) {
            return { poll: p.label, id: p.id, n: p.stats.n, mean: p.stats.mean, rawMean: p.stats.rawMean, s: p.stats.s,
                     var: p.stats.var, df: p.stats.df, ki: p.stats.ki, A: p.stats.A,
                     passBound: p.stats.passBound, failBound: p.stats.failBound, decision: p.stats.decision };
        }),
        // [v20.2] CO₂ — congelado igual que los gases: si mañana cambia el FCF/Evolution
        // Factor de la familia, este juicio no debe empezar a decir otra cosa sobre con
        // qué se decidió entonces. `co2Source` cita la norma, igual que `cvSource` arriba.
        co2: (function() {
            if (typeof homoVehicleData !== 'function') return null;
            var vins = copMesaRows().map(function(v) { return v.vin; }).filter(Boolean);
            if (!vins.length) return null;
            var rows = copCo2RowsFor(vins, copState.familyKey);
            var factors = copCo2Factors();
            var st = copCo2CalcStats(rows, factors.fcf, factors.evc);
            if (st.decision === 'SIN DATOS') return null;
            var seq = copCo2Sequence(rows, factors.fcf, factors.evc);
            return { n: st.n, mean: st.mean, s: st.s, var: st.var, fcf: st.fcf, evc: st.evc, A: st.A,
                     // [3.15.0] Las filas con que se decidió (la hoja de HQ las necesita tal cual).
                     rows: rows.filter(function(r) { return r.measured != null && r.target != null; })
                         .map(function(r) { return { vin: r.vin, measured: r.measured, target: r.target, date: r.date || '' }; }),
                     decision: st.decision, overSample: !!st.overSample,
                     appendixI: st.appendixI, r154: st.r154,
                     // [2.31.0] En qué n decidió cada prueba, en orden de ensayo.
                     sequence: { first: seq.first, continuedAfter: seq.continuedAfter, order: seq.steps.map(function(x) { return x.vin; }) } };
        })(),
        co2Source: 'UN R154 §3.3.1 (Tabla A2/3) · segunda prueba Reg. (UE) 2017/1151 Anexo XXI Apéndice I §4',
        appVersion: (typeof APP_VERSION !== 'undefined') ? APP_VERSION : '',
        // [3.41.0] `decision` es el veredicto de la FAMILIA (gases y, en Europa, CO₂); la hoja de HQ
        // de gases se compara con gasDecision.
        gasDecision: mv.gasVerdict || 'INCOMPLETO',
        co2Open: mv.co2 && !mv.co2.decision ? mv.co2.why : '',
        decision: decision || 'INCOMPLETO'
    });
    _copTrimSaved();
    if (!copPersist()) { copRender(); return; } // no reportar éxito si no se pudo guardar
    _copPushNow();
    if (typeof auditLog === 'function') auditLog('cop', 'judgment_saved', {type:'cop', label:(copState.familyLabel || '(sin familia)')}, 'Veredicto: ' + (decision === 'PASS' ? 'CONCORDANTE' : decision === 'FAIL' ? 'NO CONCORDANTE' : (decision || 'INCOMPLETO')));
    // [2.26.0] Concordante: un momento con lo que significa (una vez por juicio). Si no, el toast de siempre.
    var _mom = typeof momentCopFacts === 'function' ? momentCopFacts({ id: copState.saved[0].id, decision: decision,
        familyLabel: copState.familyLabel, n: copMesaRows().filter(function(v) { return v && v.vin; }).length }) : null;
    if (!(_mom && typeof momentShow === 'function' && momentShow(_mom)) && typeof showToast === 'function') {
        showToast('Juicio guardado' + (copState.familyLabel ? ' — ' + copState.familyLabel : ''), 'success');
    }
    copRender();
}

/** Norma de emisiones de una familia (5º campo de la clave). */
function _copFamilyEmissionReg(familyKey) {
    var parts = String(familyKey || '').split('|');
    return parts.length >= 5 ? parts[4] : '';
}

/**
 * Cap de juicios guardados. NO borra: COMPACTA — conserva la cabecera y la
 * estadística (que es lo que hace reproducible el veredicto) y suelta el detalle
 * de VINes, marcando `evidencePurged`. Mismo principio que `snapshotPurged` en
 * _fbMergeTrimHistory (v18.1). Y nunca toca el registro más reciente de una
 * familia: perder el juicio vigente de una familia sería perder el expediente.
 */
var COP_SAVED_MAX = 200;
var COP_SAVED_PER_FAMILY = 24;
function _copTrimSaved() {
    var saved = copState.saved || [];
    if (saved.length <= COP_SAVED_MAX) return;
    var seen = {};
    saved.forEach(function(j, i) {
        var k = j.familyKey || '';
        seen[k] = (seen[k] || 0) + 1;
        var esElVigente = seen[k] === 1;              // la lista está en orden desc
        var sobraPorFamilia = seen[k] > COP_SAVED_PER_FAMILY;
        var sobraGlobal = i >= COP_SAVED_MAX;
        if (!esElVigente && (sobraGlobal || sobraPorFamilia) && j.vehicles) {
            delete j.vehicles;
            j.evidencePurged = true;
        }
    });
}

// Push inmediato del estado CoP persistido (los juicios no esperan al ciclo de fbPushAll).
// No se engancha copPersist en fbHookSaves porque corre en cada tecla; solo guardar/borrar juicio.
function _copPushNow() {
    try {
        if (typeof fbPush !== 'function' || typeof fbSync === 'undefined' || !fbSync.enabled) return;
        if (typeof fbSyncModules === 'undefined' || !fbSyncModules.cop) return;
        var raw = JSON.parse(localStorage.getItem(COP_LS_KEY));
        if (raw) { copCleanFamilies(raw.families); fbPush('cop', raw); }
    } catch (e) {}
}
function copLoadJudgment(id) {
    var rec = (copState.saved || []).find(function(r) { return r.id === id; });
    if (!rec) return;
    copState.regulation = rec.regulation; copState.fuelType = rec.fuelType;
    copState.region = rec.region; copState.familyKey = rec.familyKey; copState.familyLabel = rec.familyLabel;
    copState.activePolls = JSON.parse(JSON.stringify(rec.activePolls));
    _copSetVehicles(JSON.parse(JSON.stringify(rec.vehicles || [])));
    copPersist(); copRender();
    if (typeof showToast === 'function') showToast('Juicio cargado', 'info');
}
function copDeleteJudgment(id) {
    copState.saved = (copState.saved || []).filter(function(r) { return r.id !== id; });
    if (copPersist()) _copPushNow();
    copRender();
}

// ─── LÓGICA DE NEGOCIO ───────────────────────────────────────────────────────
/** Juicio de un gas con su DF: envoltura de copGasJudge. `dfo` = copGasDf(...) o {df, ki}. */
function copCalcStats(rawValues, limit, dfo) {
    return copGasJudge(rawValues, limit, dfo && dfo.df, dfo && dfo.ki);
}

function copFmtVal(v, isPn) {
    if (v === null || v === undefined || isNaN(v)) return '—';
    return isPn ? v.toExponential(3) : v.toFixed(5);
}
function copFmtLimit(v, isPn) { return isPn ? v.toExponential(2) : v.toFixed(4); }

function copGetActiveLimits() {
    var limits = COP_FUEL_LIMITS[copState.fuelType] || COP_PI_LIMITS;
    return limits.filter(function(p) { return copState.activePolls[p.id]; });
}

/**
 * [v19.0] Verifica los límites aplicados contra el perfil REAL de la norma.
 *
 * El validador aplica COP_PI_LIMITS/COP_CI_LIMITS (Euro 6) a todo. Dentro del
 * alcance CoP (EURO-5 / EURO-6E / PRE-EURO 7) eso es correcto porque los tres
 * perfiles traen los mismos valores — pero es una coincidencia, no una garantía.
 * Esta función la comprueba en cada render: si mañana entra una norma al alcance
 * cuyo perfil difiere, sale el aviso en vez de un veredicto silenciosamente malo.
 *
 * Devuelve {limits, profile, emissionReg, mismatches:[{poll, applied, profile, unit}],
 *           profileMissing} — nunca cambia el número aplicado por su cuenta: avisar
 * es correcto, recalcular a espaldas del técnico un veredicto ya emitido no lo es.
 */
function copLimitsForFamily(emissionReg) {
    var limits = copGetActiveLimits();
    var out = { limits: limits, profile: null, emissionReg: emissionReg || '', mismatches: [], profileMissing: false };
    if (!emissionReg || typeof getRegulationProfile !== 'function') return out;

    var prof = null;
    try { prof = getRegulationProfile(emissionReg); } catch (e) {}
    if (!prof || !prof.gases || !prof.gases.length) { out.profileMissing = true; return out; }
    out.profile = prof;

    limits.forEach(function(p) {
        // HCNOx no existe como campo suelto en los perfiles: EURO-2 lo guarda bajo THC
        // con la etiqueta "THC+NOx" (mismo caso que resuelve _copRegCombinesTHC).
        var g = prof.gases.find(function(x) {
            return x.field === p.id || (p.id === 'HCNOx' && x.field === 'THC' && /\+\s*NO/i.test(x.label || ''));
        });
        if (!g || g.limit === null || g.limit === undefined) return;
        var sameUnit = _copNormKey(g.unit) === _copNormKey(p.unit);
        var sameLimit = Math.abs(Number(g.limit) - Number(p.limit)) <= Math.abs(Number(p.limit)) * 1e-9;
        if (!sameUnit || !sameLimit) {
            out.mismatches.push({ poll: p.label || p.id, applied: p.limit, appliedUnit: p.unit,
                                  profile: g.limit, profileUnit: g.unit, unitDiffers: !sameUnit });
        }
    });
    return out;
}

function copGetPollStats() {
    var filas = copMesaRows();   // [2.31.0] sin los VINes cuyo ensayo no sirve para CoP
    return copGetActiveLimits().map(function(p) {
        var rawValues = filas.map(function(v) {
            var raw = v.values[p.id];
            return (raw === '' || raw === undefined) ? NaN : parseFloat(raw);
        });
        var validValues = rawValues.filter(function(v) { return !isNaN(v); });
        var stats = copCalcStats(validValues, p.limit, copGasDf(p.id, copState.fuelType));
        return Object.assign({}, p, { validCount: validValues.length, stats: stats });
    });
}

function copGetOverallDecision(pollStats) {
    // [3.41.0] Un gas activo sin 3 valores deja el muestreo abierto (antes se ignoraba).
    return copCriteriaVerdict(pollStats.map(function(p) { return { id: p.id, decision: p.stats ? p.stats.decision : null }; }));
}

/** ¿La mesa abierta es de Europa? Por los vehículos de la familia; sin ellos, por la región elegida (al abrir
 *  una familia desde el Panorama la región del selector queda vacía o en otra). */
function _copMesaIsEurope() {
    if (typeof homoIsEurope !== 'function') return false;
    var vs = ((typeof db !== 'undefined' && db.vehicles) || []).filter(function(v) { return v && copState.familyKey && copVehicleInFamily(v, copState.familyKey); });
    return vs.length ? copNeedsCo2(vs) : homoIsEurope(copState.region);
}

/** [3.41.0] El veredicto de la mesa abierta: gases activos y, en Europa, CO₂. {verdict, gasVerdict, co2} */
function copMesaVerdict(pollStats) {
    var gas = copGetOverallDecision(pollStats || copGetPollStats());
    var eu = _copMesaIsEurope();
    var vins = copMesaRows().map(function(v) { return v.vin; }).filter(Boolean);
    if (!eu || !vins.length) return { verdict: gas, gasVerdict: gas, co2: null };
    var c = copCo2Part(copCo2RowsFor(vins, copState.familyKey), copState.familyKey);
    return { verdict: gas === null ? null : copCriteriaVerdict([{ decision: gas }, c]), gasVerdict: gas, co2: c };
}

// ═══════════════════════════════════════════════════════════════════════════════
// [v19.0] PANORAMA — el estado CoP de TODAS las familias del alcance
//
// Hasta v18.6 había que elegir una familia en un <select> para ver algo: ninguna
// pantalla respondía "¿cómo va el CoP del laboratorio?". copPortfolioRows() es LA
// definición de esa respuesta — todo consumidor nuevo (Panorama, CSV, encabezado
// del expediente, alertas) la llama en vez de recalcular por su cuenta.
//
// NO hay matemática nueva aquí: compone copCalcStats (veredicto secuencial),
// copSpcStats/copSpcFlags (Cpk y Nelson) y tpBuildFamilies (cobertura del plan,
// ya cacheada por _tpGetPlanHash).
// ═══════════════════════════════════════════════════════════════════════════════

var COP_RISK_THRESHOLDS = {
    bandNearB:  0.75,  // [3.15.0] Xtests en el 75% superior de la zona "otra medición" (entre las dos cotas)
    marginHigh: 0.90,  // media ≥ 90% del límite
    marginWarn: 0.80,  // media ≥ 80% del límite
    cpkBad:     0.67,
    cpkWarn:    1.00,
    staleDays:  120    // informativo: no pinta riesgo por sí solo
};

/** Gases con límite regulatorio de una familia (CO2 fuera: no tiene límite fijo). */
function copFamilyGases(fam) {
    return copSpcGases(fam).filter(function(g) {
        return g.field !== 'CO2' && g.limit !== null && g.limit !== undefined;
    });
}

/** Los ensayos que cuentan, uno por VIN (el primero), en orden de prueba. [3.41.0] */
function copFirstPerVin(vehs) {
    var seen = {};
    return (vehs || []).filter(Boolean).slice().sort(_copByTestDate).filter(function(v) {
        var k = _copVinKey(v.vin);
        if (!k) return true;
        if (seen[k]) return false;
        return (seen[k] = true);
    });
}

/** Los vehículos cuyos ensayos sostienen a una familia (año modelo o año calendario). */
function copFamilyCounting(key, vehicles) {
    vehicles = vehicles || ((typeof db !== 'undefined' && db.vehicles) ? db.vehicles : []);
    return copFirstPerVin(vehicles.filter(function(v) { return v && copVehicleInFamily(v, key) && copTestCounts(v); }));
}

/**
 * [3.41.0] LA regla del veredicto de una familia (UN R154 §8.2.3.2). PURA.
 * parts = [{id, label, decision:'PASS'|'FAIL'|'CONTINUE'|null}] — uno por criterio que se le pide.
 * Falla uno → no concordante. Concordante SOLO si todos concordaron. Uno sin decidir (o sin datos
 * suficientes) deja el muestreo abierto. null = no hay ninguno calculado.
 */
function copCriteriaVerdict(parts) {
    var ds = (parts || []).map(function(x) { return x.decision || null; });
    if (ds.indexOf('FAIL') >= 0) return 'FAIL';
    if (!ds.some(Boolean)) return null;
    return ds.every(function(d) { return d === 'PASS'; }) ? 'PASS' : 'CONTINUE';
}

/** ¿El CO₂ es criterio de esta familia? Solo Europa (R154); lo demás se juzga por gases. */
function copNeedsCo2(vehs) {
    return typeof homoIsEurope === 'function' && (vehs || []).some(function(v) { return v && homoIsEurope(v.config && v.config['REGION']); });
}

/**
 * El CO₂ como criterio de la familia. Sin FCF capturado no se da por decidido: la corrección de
 * temperatura (ATCT) es obligatoria en Europa y FCF = 1 haría ver el CO₂ mejor de lo que es.
 */
function copCo2Part(rows, key) {
    var f = copCo2Factors(key), st = copCo2CalcStats(rows, f.fcf, f.evc);
    var part = { id: 'CO2', label: 'CO₂', n: st.n || 0, decision: null, why: '', stats: st, factors: f };
    if (st.decision === 'SIN DATOS') part.why = 'faltan ' + Math.max(1, 3 - part.n) + ' con CO₂ medido y declarado';
    else if (!f.set) part.why = 'falta capturar el FCF de la familia';
    else part.decision = st.decision;
    return part;
}

/**
 * Los criterios de una familia con ESTOS ensayos (vehículos que ya cuentan, uno por VIN):
 * gases con límite, PM y PN cuando hay con qué, y CO₂ si es de Europa.
 */
function copFamilyCriteria(key, vehs, regName) {
    vehs = vehs || [];
    var fam = { tests: vehs.map(function(v) { return { vin: v.vin, date: _copSpcDate(v), values: _copFinalGasValues(v) || {} }; }), regName: regName || '' };
    var parts = !vehs.length ? [] : copFamilyGases(fam).map(function(g) {
        var vals = copSpcSeries(fam, g.field).map(function(x) { return x.v; });
        var st = copCalcStats(vals, g.limit, copGasDf(g.field));
        return { id: g.field, label: g.label || g.field, n: vals.length, limit: g.limit, unit: g.unit || '', decision: st ? st.decision : null, stats: st,
                 why: st ? '' : 'faltan ' + (3 - vals.length) + ' ensayos' };
    });
    var pm = {};
    if (copNeedsCo2(vehs)) {
        COP_PI_LIMITS.forEach(function(p) {
            if (p.id !== 'PM' && p.id !== 'PN') return;
            var vals = vehs.map(function(v) { return copVetsPmPn(v, p.id); }).filter(function(x) { return x !== null; });
            var st = copCalcStats(vals, p.limit, copGasDf(p.id));
            pm[p.id] = { id: p.id, label: p.label, n: vals.length, limit: p.limit, unit: p.unit, isPn: !!p.isPn, decision: st ? st.decision : null, stats: st };
            if (st) parts.push(pm[p.id]);      // sin 3 datos se declara (copeu.js), no se juzga
        });
        parts.push(copCo2Part(copCo2RowsFor(vehs.map(function(v) { return v.vin; }), key), key));
    }
    var gases = parts.filter(function(x) { return x.id !== 'CO2'; });
    return { verdict: copCriteriaVerdict(parts), gasVerdict: copCriteriaVerdict(gases), parts: parts, particles: pm,
             co2: parts.filter(function(x) { return x.id === 'CO2'; })[0] || null };
}

/**
 * LA definición del semáforo de riesgo. PURA: recibe la fila ya calculada, así que
 * se puede probar sin DOM ni globales.
 *
 * Es un AVISO INTERNO ANTICIPADO, no un veredicto regulatorio — la UI lo dice con
 * esas palabras. Reglas de honestidad, deliberadas:
 *   · Sin datos NUNCA es verde. Con n<3 el muestreo secuencial no decide nada, y
 *     pintar verde ahí sería afirmar algo que la estadística no sostiene.
 *   · Nada de "va a fallar": el texto dice qué se observó, no qué va a pasar.
 *   · `confidence` baja sola con n chico o con la familia sin ensayar hace mucho.
 */
function copFamilyRisk(row) {
    var reasons = [], level = 'ok';
    var bump = function(l) {
        var order = { ok: 0, atencion: 1, riesgo: 2 };
        if (order[l] > order[level]) level = l;
    };

    if (!row || !row.n || row.n < 3) {
        return {
            level: 'sin-datos',
            confidence: 'ninguna',
            reasons: [{ code: 'no_data', text: row && row.n
                ? 'Solo ' + row.n + ' VIN(es) con ensayo que cuenta: faltan ' + (3 - row.n) + ' para que el muestreo pueda decidir.'
                : 'Sin ensayos con resultados finales capturados.' }]
        };
    }

    if (row.verdict === 'FAIL') {
        var falla = (row.open || []).filter(function(x) { return x.decision === 'FAIL'; }).map(function(x) { return x.label; });
        reasons.push({ code: 'verdict_fail', text: 'Veredicto NO CONCORDANTE' + (falla.length ? ' en ' + falla.join(' y ') : row.worstPoll ? ' en ' + row.worstPoll : '') + '.' });
        bump('riesgo');
    }
    // [3.41.0] Los gases ya concordaron y falta el CO₂: la familia no está cumplida todavía.
    if (row.co2 && row.gasVerdict === 'PASS' && row.co2.decision !== 'PASS' && row.co2.decision !== 'FAIL') {
        reasons.push({ code: 'co2_open', text: 'Los gases ya concuerdan; el CO₂ no está decidido' + (row.co2.why ? ': ' + row.co2.why : ': el muestreo pide otro vehículo') + '.' });
        bump('atencion');
    }
    if (row.bandPos !== null && row.bandPos !== undefined && row.bandPos >= COP_RISK_THRESHOLDS.bandNearB && row.verdict !== 'FAIL') {
        reasons.push({ code: 'band_near_b', text: 'El promedio con DF de ' + (row.worstPoll || 'el peor gas') +
            ' está en el ' + Math.round(row.bandPos * 100) + '% superior de la zona sin decidir (entre A·L − VAR/L y la cota de falla): más cerca de NO CONCORDANTE que de CONCORDANTE.' });
        bump('atencion');
    }
    // Margen delgado NO es rojo por sí solo: la familia aprobó el muestreo, y pintar
    // un PASS con el mismo rojo que un NO CONCORDANTE confunde dos situaciones muy
    // distintas y quema la credibilidad del tablero. Sube a rojo solo cuando además
    // el proceso no es capaz de sostener ese margen (Cpk < 1).
    var marginHigh = false;
    if (row.marginRatio !== null && row.marginRatio !== undefined) {
        if (row.marginRatio >= COP_RISK_THRESHOLDS.marginHigh) {
            marginHigh = true;
            reasons.push({ code: 'margin_high', text: 'La media de ' + (row.worstPoll || 'el peor gas') + ' va al ' +
                Math.round(row.marginRatio * 100) + '% del límite: casi sin margen.' });
            bump('atencion');
        } else if (row.marginRatio >= COP_RISK_THRESHOLDS.marginWarn) {
            reasons.push({ code: 'margin_warn', text: 'La media de ' + (row.worstPoll || 'el peor gas') + ' va al ' +
                Math.round(row.marginRatio * 100) + '% del límite: margen delgado.' });
            bump('atencion');
        }
    }
    if (row.cpkMin !== null && row.cpkMin !== undefined && row.cpkReliable) {
        if (row.cpkMin < COP_RISK_THRESHOLDS.cpkBad) {
            reasons.push({ code: 'cpk_bad', text: 'Cpk ' + row.cpkMin.toFixed(2) + ' en ' + (row.cpkMinGas || 'un gas') +
                ': el proceso no es capaz de sostener el límite.' });
            bump('riesgo');
        } else if (row.cpkMin < COP_RISK_THRESHOLDS.cpkWarn) {
            reasons.push({ code: 'cpk_warn', text: 'Cpk ' + row.cpkMin.toFixed(2) + ' en ' + (row.cpkMinGas || 'un gas') +
                ': por debajo de 1.00, los resultados están cerca del límite.' });
            bump('atencion');
            if (marginHigh) {
                reasons.push({ code: 'margin_and_cpk', text: 'Margen casi agotado Y proceso no capaz: un lote peor de lo normal deja de concordar.' });
                bump('riesgo');
            }
        }
    }
    if (row.spcAlarms && row.spcAlarms.length) {
        var r1 = row.spcAlarms.filter(function(a) { return a.rule === 'R1'; }).length;
        reasons.push({ code: r1 ? 'spc_r1' : 'spc_shift',
            text: row.spcAlarms.length + ' alarma(s) de control de proceso' + (r1 ? ' (punto fuera de ±3σ)' : ' (corrimiento o tendencia)') + '.' });
        bump('atencion');
    }
    // [v19.1] Un vehículo cuya masa de ensayo o CO₂ declarado caen fuera del rango
    // de su propia familia IP es un problema de EVIDENCIA, no de emisiones: o el
    // dato del ICMS está mal, o el vehículo no pertenece a esa familia. Se avisa
    // sin tocar el veredicto.
    if (row.ipOutliers && row.ipOutliers.length) {
        reasons.push({ code: 'ip_outlier',
            text: row.ipOutliers.length + ' vehículo(s) fuera del rango de su familia IP: ' +
                  row.ipOutliers.slice(0, 2).map(function(o) { return o.text; }).join(' · ') });
        bump('atencion');
    }

    var confidence = row.n >= COP_SPC_RELIABLE ? 'alta' : row.n >= 5 ? 'media' : 'baja';
    if (row.daysSinceTest !== null && row.daysSinceTest !== undefined && row.daysSinceTest > COP_RISK_THRESHOLDS.staleDays) {
        // No sube el nivel a propósito: una familia sin ensayar hace tiempo no está en
        // riesgo estadístico, solo hace menos confiable lo que se sabe de ella.
        reasons.push({ code: 'stale', text: 'Último ensayo hace ' + row.daysSinceTest + ' días: el panorama puede estar desactualizado.' });
        if (confidence === 'alta') confidence = 'media';
        else if (confidence === 'media') confidence = 'baja';
    }

    if (!reasons.length) {
        reasons.push({ code: 'clear', text: row.verdict === 'PASS'
            ? 'Familia CONCORDANTE, sin señales de deriva.'
            : 'En muestreo, sin señales de deriva.' });
    }
    return { level: level, confidence: confidence, reasons: reasons };
}

/**
 * LA definición del estado CoP de todas las familias del alcance.
 * Memoizada: pnGetActiveAlerts corre en cada render del Panel.
 */
function copPortfolioRows(opts) {
    var force = !!(opts && opts.force);
    var nVeh = 0;
    try { nVeh = (db.vehicles || []).length; } catch (e) {}
    var nTested = 0;
    try { nTested = (tpState.testedList || []).length; } catch (e) {}
    var cacheKey = nVeh + '|' + nTested + '|' + _copRev + '|' + ((copState.saved || []).length);
    if (!force && _copPortfolioCache && _copPortfolioCache.key === cacheKey) return _copPortfolioCache.rows;

    var fams = {};

    // (1) Lo que el PLAN dice que debe probarse — una familia planeada sin ensayos
    //     tiene que aparecer (en gris), no desaparecer: es justo lo que se pregunta.
    var planFams = {};
    try {
        if (typeof tpBuildFamilies === 'function') {
            tpBuildFamilies().forEach(function(f) { planFams[f.key] = f; });
        }
    } catch (e) {}
    copFamilies().forEach(function(f) {
        var pf = planFams[f.key] || {};
        fams[f.key] = {
            key: f.key, label: f.label, regionsArr: f.regionsArr || [],
            emissionReg: f.reg || '', regName: f.reg || '',
            planRequired: pf.totalRequired || 0, planTested: pf.totalTested || 0,
            planDeficit: pf.deficit || 0,
            planCoverage: (pf.coverage === undefined || pf.coverage === null) ? null : pf.coverage,
            lastTestDate: pf.lastTestDate || '', daysSinceTest: (pf.daysSinceTest === undefined) ? null : pf.daysSinceTest,
            bodiesArr: pf.bodies || [],
            tests: [], inPlan: true
        };
    });

    // (2) Lo que YA se probó (db.vehicles con gases finales verificados).
    copSpcFamilies().forEach(function(sf) {
        var r = fams[sf.key];
        if (!r) {
            r = fams[sf.key] = {
                key: sf.key, label: sf.label, regionsArr: sf.region ? [sf.region] : [],
                emissionReg: sf.emissionReg || '', regName: sf.regName || sf.emissionReg || '',
                planRequired: 0, planTested: 0, planDeficit: 0, planCoverage: null,
                lastTestDate: '', daysSinceTest: null, bodiesArr: [], tests: [], inPlan: false
            };
        }
        r.tests = sf.tests || [];
        r.regName = sf.regName || r.regName;
        r.spcFam = sf;
        if (!r.lastTestDate && r.tests.length) {
            var last = r.tests[r.tests.length - 1];
            r.lastTestDate = (last.date || '').slice(0, 10);
            if (r.lastTestDate) {
                r.daysSinceTest = Math.floor((Date.now() - new Date(r.lastTestDate + 'T12:00:00').getTime()) / 86400000);
            }
        }
    });

    // (2b) [2.31.0] Ensayos aceptados que no cuentan para CoP — se declaran por familia.
    var excludedByFam = {};
    try {
        copExcludedTests({ allScopes: true }).forEach(function(x) {
            (excludedByFam[x.familyKey] = excludedByFam[x.familyKey] || []).push(x);
        });
    } catch (e) {}

    // (3) Alarmas SPC indexadas UNA vez (el barrido es caro; nunca por familia).
    var alarmsByFam = {};
    try {
        copSpcScanAlarms().forEach(function(a) {
            (alarmsByFam[a.famKey] = alarmsByFam[a.famKey] || []).push(a);
        });
    } catch (e) {}

    // (4) Último juicio guardado por familia.
    var lastJudgment = {};
    (copState.saved || []).forEach(function(j) {
        if (!j || !j.familyKey) return;
        if (!lastJudgment[j.familyKey] || (j.date || '') > (lastJudgment[j.familyKey].date || '')) {
            lastJudgment[j.familyKey] = j;
        }
    });

    var rows = Object.keys(fams).map(function(k) {
        var r = fams[k];
        r.excluded = excludedByFam[k] || [];
        r.excludedN = r.excluded.length;
        var fam = r.spcFam || { tests: r.tests, regName: r.regName };
        var gases = r.tests.length ? copFamilyGases(fam) : [];

        r.polls = [];
        var worst = null, nMax = 0, cpkMin = null, cpkMinGas = null, cpkReliable = false;

        // [3.41.0] El veredicto sale SOLO de los ensayos que cuentan (propósito CoP, COC, uno por
        // VIN); la carta de control (Cpk, alarmas) sigue con todos: es control de proceso.
        var counting = copFamilyCounting(k), crit = copFamilyCriteria(k, counting, r.regName);
        r.countingVins = counting.map(function(v) { return v.vin; });
        gases.forEach(function(g) {
            var pt = crit.parts.filter(function(x) { return x.id === g.field; })[0];
            var vals = { length: pt ? pt.n : 0 };
            if (vals.length > nMax) nMax = vals.length;
            var st = pt ? pt.stats : null;
            var sp = copSpcStats(copSpcSeries(fam, g.field).map(function(p) { return p.v; }), g.limit);
            // [3.15.0] El margen y la banda salen del juicio de HQ (con DF): mean = Xtests.
            var marginRatio = (st && g.limit) ? (st.mean / g.limit) : null;
            var bandPos = (st && st.decision === 'CONTINUE') ? st.pos : null;
            var p = {
                field: g.field, label: g.label || g.field, unit: g.unit || '', limit: g.limit,
                n: vals.length, stats: st, marginRatio: marginRatio, bandPos: bandPos,
                cpk: (sp && sp.n >= COP_SPC_RELIABLE) ? sp.cpk : null
            };
            r.polls.push(p);
            if (p.cpk !== null && p.cpk !== undefined && (cpkMin === null || p.cpk < cpkMin)) {
                cpkMin = p.cpk; cpkMinGas = p.label; cpkReliable = true;
            }
            // "Peor" = el que más manda sobre el veredicto: primero un FAIL, luego el
            // que esté más arriba en la banda, y como desempate el de menos margen.
            var score = (st && st.decision === 'FAIL' ? 1000 : 0)
                      + (bandPos !== null ? bandPos * 100 : 0)
                      + (marginRatio !== null ? marginRatio : 0);
            if (!worst || score > worst._score) { worst = Object.assign({ _score: score }, p); }
        });

        var withStats = r.polls.filter(function(p) { return p.stats; });
        r.n = nMax;
        r.nWithStats = withStats.length;
        r.verdict = crit.verdict;
        r.gasVerdict = crit.gasVerdict;
        // Lo que no es un gas con límite: CO₂, y PM/PN cuando hay con qué.
        r.open = crit.parts.filter(function(x) { return x.decision !== 'PASS'; }).map(function(x) {
            return { id: x.id, label: x.label, decision: x.decision, why: x.why || '' };
        });
        r.co2 = crit.co2 ? { decision: crit.co2.decision, why: crit.co2.why, n: crit.co2.n } : null;
        r.worstPoll   = worst ? worst.label : '';
        r.worstMean   = worst && worst.stats ? worst.stats.mean : null;
        r.band        = worst && worst.stats ? { pass: worst.stats.passBound, fail: worst.stats.failBound } : null;
        r.bandPos     = worst ? worst.bandPos : null;
        r.marginRatio = worst ? worst.marginRatio : null;
        r.marginPct   = (r.marginRatio === null || r.marginRatio === undefined) ? null : r.marginRatio * 100;
        r.cpkMin = cpkMin; r.cpkMinGas = cpkMinGas; r.cpkReliable = cpkReliable;
        r.spcAlarms = alarmsByFam[k] || [];

        // v20.8: un juicio guardado con la clave vieja de 7 segmentos (antes de que la
        // carrocería entrara a la identidad) cubría la familia combinada — vale para
        // cada una de sus mitades. El juicio exacto de la clave nueva siempre gana.
        var j = lastJudgment[k] || lastJudgment[_copFamKeyLegacy(k)];
        r.judgmentStale = j ? copJudgmentStale(j) : [];
        r.judgedAt = j ? j.date : '';
        r.judgedDecision = j ? j.decision : '';
        r.judgmentId = j ? j.id : '';

        // [v19.1] Familia de interpolación del WVTA (solo Europa). Es INFORMATIVA
        // sobre la fila: la clave de agrupación sigue siendo copVehicleFamilyKey,
        // que es la identidad de las series SPC y de todos los juicios guardados.
        r.ipFamilies = [];
        r.ipOutliers = [];
        try {
            if (typeof homoIpFamilyForVehicle === 'function') {
                var vinsFam = {};
                (r.tests || []).forEach(function(t) { if (t.vin) vinsFam[String(t.vin).toUpperCase()] = true; });
                var vehsFam = ((typeof db !== 'undefined' && db.vehicles) ? db.vehicles : []).filter(function(v) {
                    return v.vin && vinsFam[String(v.vin).toUpperCase()];
                });
                var codes = {};
                vehsFam.forEach(function(v) {
                    var res = homoIpFamilyForVehicle(v);
                    if (res && res.family) codes[res.family.code] = true;
                });
                r.ipFamilies = Object.keys(codes);
                if (typeof homoIpScanOutliers === 'function') r.ipOutliers = homoIpScanOutliers(vehsFam);
            }
        } catch (e) {}

        // El límite aplicado vs el perfil real de la norma (§ copLimitsForFamily).
        r.limitsCheck = null;
        try { r.limitsCheck = copLimitsForFamily(r.regName || r.emissionReg); } catch (e) {}

        r.risk = copFamilyRisk(r);
        delete r.spcFam; // no arrastrar la familia SPC entera en la fila
        return r;
    });

    // Peor primero: es el orden en que se quiere leer un tablero de conformidad.
    var rank = { riesgo: 0, atencion: 1, 'sin-datos': 2, ok: 3 };
    rows.sort(function(a, b) {
        var d = rank[a.risk.level] - rank[b.risk.level];
        if (d) return d;
        var am = a.marginRatio === null ? -1 : a.marginRatio, bm = b.marginRatio === null ? -1 : b.marginRatio;
        if (bm !== am) return bm - am;
        return a.label < b.label ? -1 : a.label > b.label ? 1 : 0;
    });

    _copPortfolioCache = { key: cacheKey, rows: rows };
    return rows;
}

/** Resumen de KPIs del Panorama — deriva de copPortfolioRows, no recuenta. */
function copPortfolioSummary(rows) {
    rows = rows || copPortfolioRows();
    var s = { total: rows.length, pass: 0, fail: 0, cont: 0, sinDatos: 0, riesgo: 0, atencion: 0, alarmas: 0 };
    rows.forEach(function(r) {
        if (r.verdict === 'PASS') s.pass++;
        else if (r.verdict === 'FAIL') s.fail++;
        else if (r.verdict === 'CONTINUE') s.cont++;
        else s.sinDatos++;
        if (r.risk.level === 'riesgo') s.riesgo++;
        else if (r.risk.level === 'atencion') s.atencion++;
        s.alarmas += (r.spcAlarms || []).length;
    });
    return s;
}

// ─── MANEJADORES DE EVENTOS ──────────────────────────────────────────────────
function copSetRegulation(r) {
    copState.regulation = r;
    copPersist();
    copRender();
}

// ─── Panorama: manejadores ────────────────────────────────────────────────────
function copOpenFamily(key) {
    copSelectFamily(key);
    copState.view = 'validator';
    copPersist();
    copRender();
    try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (e) { }
}
function copSetOvFilter(what, val) {
    copState.ovFilter = copState.ovFilter || {};
    copState.ovFilter[what] = val;
    copPersist();
    copRender();
}

// [v20.5] Ocultar/mostrar familias del Panorama — declutter, no tracking: la
// familia sigue en copPortfolioRows() (KPIs, alertas, SPC), solo se retira de la
// retícula y del Gantt de esta pantalla. Estado de UI POR DISPOSITIVO a propósito
// (mismo criterio que view/region/ovFilter/spc en fbPullApply): lo que un técnico
// decide esconder para su propia lectura del tablero no debe saltarle al resto.
function copHideFamily(key) {
    if (!key) return;
    copState.ovHidden = copState.ovHidden || {};
    copState.ovHidden[key] = true;
    copPersist();
    copRender();
}
function copShowFamily(key) {
    if (copState.ovHidden) delete copState.ovHidden[key];
    copPersist();
    copRender();
}
function copShowAllFamilies() {
    copState.ovHidden = {};
    copPersist();
    copRender();
}
/** Modo presentación: sube la escala SOLO dentro del CoP (body.cop-present). */
function copTogglePresent() {
    copState.present = !copState.present;
    try { document.body.classList.toggle('cop-present', !!copState.present); } catch (e) { }
    copPersist();
    copRender();
}
function copSetFuel(fuel) {
    copState.fuelType = fuel;
    var newLimits = COP_FUEL_LIMITS[fuel] || COP_PI_LIMITS;
    copState.activePolls = {};
    newLimits.forEach(function(p) { copState.activePolls[p.id] = p.active; });
    _copSetVehicles(copState.vehicles.map(function(v) { return { id: v.id, vin: v.vin, values: {}, source: v.source }; }));
    copState._lastDecision = null;
    copPersist();
    copRender();
}

function copTogglePoll(pollId) {
    copState.activePolls[pollId] = !copState.activePolls[pollId];
    copPersist();
    copRender();
}

function copHandleInput(el) {
    var vid = parseInt(el.dataset.vid);
    var pid = el.dataset.pid;
    var vehicle = copState.vehicles.find(function(v) { return v.id === vid; });
    if (vehicle) vehicle.values[pid] = el.value;
    _copInTone(el, el.value);
    copPersist();
    copRenderStats();
}
/** [3.24.0] El color de una celda tecleada: vacía = amarilla (teclea aquí); con valor = blanca. */
function _copInTone(el, val) {
    if (!el || !el.classList) return;
    el.classList.remove('cop-in--lab', 'cop-in--todo', 'cop-in--manual');
    el.classList.add(String(val || '') === '' ? 'cop-in--todo' : 'cop-in--manual');
}

function copClearData() {
    // [v24] Borraba TODOS los valores capturados de un toque, sin preguntar ni deshacer.
    var conValor = copState.vehicles.filter(function(v) { return v.values && Object.keys(v.values).length; }).length;
    if (!conValor) { showToast('No hay valores que limpiar.', 'info'); return; }
    var hacer = function() {
        var antes = JSON.parse(JSON.stringify(copState.vehicles));
        // [3.24.0] La fecha de prueba de una fila manual no es un "valor": se queda.
        _copSetVehicles(copState.vehicles.map(function(v) { var r = { id: v.id, vin: v.vin, values: {}, source: v.source }; if (v.testDate) r.testDate = v.testDate; return r; }));
        copState._lastDecision = null;
        copPersist();
        copRender();
        toastUndo('Valores de ' + conValor + ' VIN(es) borrados', function() {
            _copSetVehicles(antes); copPersist(); copRender();
        });
    };
    showConfirmDialog({ title: '¿Limpiar los valores de ' + conValor + ' VIN(es)?', type: 'warning',
        message: 'Se borran los gases capturados de esta familia; los VINes se quedan. Podrás deshacerlo unos segundos.',
        confirmText: 'Limpiar' }).then(function(ok) { if (ok) hacer(); });
}

function copToggleTable() {
    copState.showTable = !copState.showTable;
    var el = document.getElementById('cop-cv-table-body');
    var chevron = document.getElementById('cop-cv-chevron');
    if (!el) { copRender(); return; }
    if (copState.showTable) {
        el.style.display = '';
        if (chevron) chevron.textContent = '▾';
    } else {
        el.style.display = 'none';
        if (chevron) chevron.textContent = '▸';
    }
}

function copToggleFormula() {
    copState.showFormula = !copState.showFormula;
    copRenderStats();
}

// ─── RENDER ──────────────────────────────────────────────────────────────────
function copRender() {
    copInitState();
    var container = document.getElementById('platform-cop');
    if (!container) return;
    // El modo presentación vive en <body> para poder subir la escala SOLO del CoP.
    try { document.body.classList.toggle('cop-present', !!copState.present); } catch (e) { }
    container.innerHTML = copBuildHTML();
    // setTimeout, no llamada directa: justo tras activar la pestaña (o volver a
    // ella) el contenedor todavía no terminó su reflow y Chart.js mide un canvas
    // 0x0 — mismo patrón que pnProjSCurveRender (projects.js) para ese mismo bug.
    if (copState.view === 'spc') setTimeout(copSpcRenderCharts, 30);
    // v16.0: banners/tooltips de ayuda (render síncrono — sin caché de pestañas de por medio)
    if (typeof cascadeInjectTooltips === 'function') cascadeInjectTooltips();
    if (typeof a11yClickables === 'function') a11yClickables(container);
}

// v22.2 — LA definición de las vistas del CoP. Estaba escrita en línea dentro del
// forEach que pinta la nav, así que era la única fuente de navegación de la app que
// el lanzador (uiNavRegistry, app.js) no podía descubrir: la nav del CoP se pinta
// bajo demanda, no vive en el DOM inicial como las barras de pestañas.
var COP_VIEWS = [
    ['overview',  '📊 Panorama'],
    ['europe',    '🇪🇺 Europa'],          // [3.41.0] js/copeu.js
    ['validator', '📋 Validador'],
    ['spc',       '📈 Control SPC'],
    ['dossier',   '🗂️ Expediente']
];

function copSetView(v) {
    copState.view = COP_VIEWS.some(function(t) { return t[0] === v; }) ? v : 'overview';
    copPersist();
    copRender();
}

function copRenderStats() {
    var el = document.getElementById('cop-stats-section');
    if (el) el.innerHTML = copBuildStatsHTML();
}

// ─── HELPERS DE ESTILO (Cascade design tokens) ───────────────────────────────
function _copTh() {
    return 'padding: var(--space-md) var(--space-md);font-size: var(--fs-sm);font-weight:700;color:var(--muted);text-transform:uppercase;' +
           'letter-spacing:0.5px;border-bottom:1.5px solid var(--border);text-align:center;white-space:nowrap;';
}
function _copTd() {
    return 'padding: var(--space-sm) var(--space-md);font-size:12px;border-bottom:1px solid var(--border);text-align:center;';
}
function _copDecClass(decision) {
    return { PASS: 'badge badge-success', FAIL: 'badge badge-danger', CONTINUE: 'badge badge-warning' }[decision] || 'badge badge-neutral';
}
function _copDecLabel(decision) {
    return { PASS: '✓ PASS', FAIL: '✗ FAIL', CONTINUE: '⧗ CONTINUAR' }[decision] || decision;
}
/**
 * [3.15.0] Un renglón del indicador: dónde cae Xtests (con DF) respecto a las dos cotas de
 * UN R154 §2.1.1. La zona de "pasa" va de 0 a A·L − VAR/L (el 60 % izquierdo, proporcional
 * a qué tan lejos está de la cota), la de "otra medición" entre las dos cotas y la de
 * "falla" a la derecha. Un valor muy alejado se clava en el extremo.
 */
function _copGaugeRowHTML(p) {
    var st = p.stats, pass = st.passBound, fail = st.failBound;
    var PASS_W = 60, BAND_W = 20, FAIL_W = 20;
    var pos;
    if (st.mean < pass) pos = pass > 0 ? Math.max(0, st.mean / pass) * PASS_W : 0;
    else if (st.mean > fail) pos = PASS_W + BAND_W + Math.min(1, (st.mean - fail) / (fail || 1)) * FAIL_W * 0.9;
    else pos = PASS_W + (fail > pass ? (st.mean - pass) / (fail - pass) : 0.5) * BAND_W;
    pos = Math.max(0.5, Math.min(99.5, pos));
    var fmt = function(v) { return copFmtVal(v, p.isPn); };

    var vu = _copVerdictUI(st.decision === 'PASS' ? 'PASS' : st.decision === 'FAIL' ? 'FAIL' : 'CONTINUE');
    var html = '<div class="cop-gauge-row">';
    html += '<div class="cop-gauge-name">' + p.label +
            '<small>L = ' + copFmtLimit(p.limit, p.isPn) + ' ' + _copEsc(p.unit) + ' · DF ' + st.df + ' · n=' + st.n + '</small></div>';

    html += '<div class="cop-gauge" role="img" aria-label="' + _copEsc(p.label) + ': Xtests ' + fmt(st.mean) +
            ', pasa si es menor que ' + fmt(pass) + ', falla si es mayor que ' + fmt(fail) + ', ' + _copEsc(vu.word) + '">';
    html += '<div class="cop-gauge-zone cop-gauge-zone--pass" style="width:' + PASS_W + '%;"><span>Concordante · &lt; ' + fmt(pass) + '</span></div>';
    html += '<div class="cop-gauge-zone cop-gauge-zone--mid"  style="width:' + BAND_W + '%;"><span>otra medición</span></div>';
    html += '<div class="cop-gauge-zone cop-gauge-zone--fail" style="width:' + FAIL_W + '%;"><span>&gt; ' + fmt(fail) + '</span></div>';
    html += '<div class="cop-gauge-marker" style="left:' + pos.toFixed(1) + '%;" title="Xtests = ' + fmt(st.mean) + '"></div>';
    html += '</div>';

    html += '<div class="cop-gauge-val"><span class="cop-chip ' + vu.chip + '">' + vu.short + '</span>' +
            '<small>Xtests = ' + fmt(st.mean) + '</small></div>';
    return html + '</div>';
}

// ─── HTML: SECCIÓN DE ESTADÍSTICAS (se actualiza por separado en inputs) ─────
function copBuildStatsHTML() {
    var pollStats = copGetPollStats();
    var mv = copMesaVerdict(pollStats), overallDecision = mv.verdict;
    var html = '';

    // ── Indicador: dónde cae Xtests respecto a las cotas de R154 §2.1.1 ───────
    // La tabla de abajo dice los números; esto dice qué SIGNIFICAN. Sin este
    // gráfico el muestreo secuencial es ilegible para cualquiera que no sea del
    // laboratorio — que es justo quien lo va a ver en una auditoría.
    var conGauge = pollStats.filter(function(p) { return p.stats; });
    if (conGauge.length) {
        html += '<div class="card" style="margin-bottom: var(--space-lg);">';
        html += '<div class="card-title" data-help="cop-gauge-help">🎯 Qué tan cerca está cada gas de decidir</div>';
        conGauge.forEach(function(p) { html += _copGaugeRowHTML(p); });
        html += '<div class="cop-gauge-legend">';
        html += '<span><span class="cop-chip cop-chip--ok">CONCORDANTE</span> Xtests &lt; A·L − VAR/L: la familia ya cumplió, puedes dejar de ensayar.</span>';
        html += '<span><span class="cop-chip cop-chip--warn">SIN DECIDIR</span> entre las dos cotas: hace falta otro vehículo.</span>';
        html += '<span><span class="cop-chip cop-chip--bad">NO CONCORDANTE</span> Xtests &gt; A·L − ((n−3)/13)·VAR/L.</span>';
        html += '</div></div>';
    }

    // Card de análisis
    html += '<div class="card" style="margin-bottom: var(--space-lg);">';
    html += '<div style="display:flex;align-items:center;gap: var(--space-md);margin-bottom: var(--space-lg);border-bottom:2px solid var(--accent-cop);padding-bottom: var(--space-md);">';
    html += '<span style="font-size:var(--font-base);font-weight:var(--weight-bold);color:var(--text);flex:1;">📈 Análisis Estadístico</span>';
    html += '<button onclick="copToggleFormula()" class="btn btn-sm btn-ghost" style="font-size: var(--fs-sm);">' +
            (copState.showFormula ? 'Ocultar fórmula' : 'Ver fórmula') + '</button>';
    html += '</div>';

    if (copState.showFormula) {
        html += '<div style="background:var(--bg);border:1px solid var(--border);border-radius:var(--radius-md);' +
                'padding: var(--space-md) var(--space-lg);margin-bottom: var(--space-lg);">';
        html += '<p style="font-size:14px;color:var(--text);font-weight:700;font-family:monospace;margin-bottom: var(--space-md);">' +
                'EM = medido × DF + KI · Xtests = promedio de EM · VAR = varianza (n−1) · A = 1.05</p>';
        html += '<div style="display:flex;flex-wrap:wrap;gap: var(--space-sm);">';
        html += '<span class="badge badge-success" style="padding: var(--space-xs) var(--space-md);border-radius:var(--radius-sm);font-size:12px;">Xtests &lt; A·L − VAR/L → PASS</span>';
        html += '<span class="badge badge-danger" style="padding: var(--space-xs) var(--space-md);border-radius:var(--radius-sm);font-size:12px;">Xtests &gt; A·L − ((n−3)/13)·VAR/L → FAIL</span>';
        html += '<span class="badge badge-warning" style="padding: var(--space-xs) var(--space-md);border-radius:var(--radius-sm);font-size:12px;">en medio → añadir vehículo</span>';
        html += '<span class="badge" style="padding: var(--space-xs) var(--space-md);border-radius:var(--radius-sm);font-size:12px;">UN R154 §2.1.1 · DF asignado R83/R154</span>';
        html += '</div>';
        html += '</div>';
    }

    html += '<div style="overflow-x:auto;">';
    // [3.35.0] 8 columnas no caben en un teléfono (medía 890 px en 349): bajo 640 px cada
    // contaminante es una tarjeta con sus valores en dos columnas.
    html += '<table class="u-cards u-cards-grid" style="border-collapse:collapse;width:100%;min-width:500px;">';
    html += '<thead><tr style="background:var(--bg);">';
    ['Contaminante', 'n válido', 'DF', 'Xtests (con DF)', 'VAR', 'Pasa si <', 'Falla si >', 'Decisión'].forEach(function(h) {
        html += '<th style="' + _copTh() + '">' + h + '</th>';
    });
    html += '</tr></thead><tbody>';

    pollStats.forEach(function(p) {
        var st = p.stats;
        if (!st) {
            html += '<tr>';
            html += '<td style="' + _copTd() + 'font-weight:600;text-align:left;padding-left: var(--space-md);">' + p.label + '</td>';
            html += '<td style="' + _copTd() + 'color:var(--muted);">' + p.validCount + '</td>';
            html += '<td colspan="6" data-label="" style="' + _copTd() + 'color:var(--muted);font-size: var(--fs-sm);">';
            html += p.validCount === 0 ? 'Sin datos' : 'Faltan ' + (3 - p.validCount) + ' vehículo(s) para calcular';
            html += '</td></tr>';
            return;
        }

        html += '<tr>';
        html += '<td style="' + _copTd() + 'font-weight:600;text-align:left;padding-left: var(--space-md);">' + p.label + '</td>';
        html += '<td style="' + _copTd() + 'color:var(--muted);">' + st.n + '</td>';
        html += '<td style="' + _copTd() + 'color:var(--muted);">' + st.df + '</td>';
        html += '<td style="' + _copTd() + 'font-weight:700;">' + copFmtVal(st.mean, p.isPn) + '</td>';
        html += '<td style="' + _copTd() + '">' + st.var.toExponential(3) + '</td>';
        html += '<td style="' + _copTd() + 'color:var(--success);font-size: var(--fs-sm);">' + copFmtVal(st.passBound, p.isPn) + '</td>';
        html += '<td style="' + _copTd() + 'color:var(--danger);font-size: var(--fs-sm);">' + copFmtVal(st.failBound, p.isPn) + '</td>';
        html += '<td style="' + _copTd() + '">';
        html += '<span class="' + _copDecClass(st.decision) + '" style="padding: var(--space-xs) var(--space-md);border-radius:var(--radius-sm);font-size: var(--fs-sm);font-weight:700;white-space:nowrap;">' +
                _copDecLabel(st.decision) + '</span>';
        html += '</td>';
        html += '</tr>';
    });

    html += '</tbody></table></div>';
    html += '</div>'; // stats card

    // Veredicto de concordancia de la familia — banner protagonista (v19.0)
    if (overallDecision) {
        var vCls = { PASS: 'pass', FAIL: 'fail', CONTINUE: 'cont' }[overallDecision] || 'none';
        var vWord = { PASS: '✓ CONCORDANTE', FAIL: '✗ NO CONCORDANTE', CONTINUE: '⧗ EN MUESTREO' }[overallDecision];
        var vSub = {
            PASS:     'La familia cumple: UN R154 §2.1.1 decidió a favor en todos los contaminantes activos' + (mv.co2 ? ' y §3.3.1 en CO₂.' : '.'),
            FAIL:     mv.gasVerdict === 'FAIL' ? 'Algún contaminante superó la cota de falla (A·L − ((n−3)/13)·VAR/L). La familia no cumple.'
                                               : 'El CO₂ superó la cota de falla de UN R154 §3.3.1. La familia no cumple aunque los gases concuerden.',
            CONTINUE: mv.co2 && mv.gasVerdict === 'PASS'
                ? 'Los gases ya concuerdan, pero la norma pide también el CO₂ y no está decidido: ' + (mv.co2.why || 'el muestreo pide otro vehículo') + '.'
                : 'Aún sin decidir: agrega otro VIN con resultados para que el muestreo concluya.'
        }[overallDecision];
        // [2.31.0] Solo las filas que entran al cálculo y traen algún valor.
        var nVin = copMesaRows().filter(function(v) {
            return v.vin && copGetActiveLimits().some(function(p) { return v.values[p.id] !== undefined && v.values[p.id] !== ''; });
        }).length;

        html += '<div class="cop-verdict cop-verdict--' + vCls + '" data-help="cop-verdict-help">';
        html += '<div style="flex:1;min-width:240px;">';
        html += '<div class="cop-verdict-word">' + vWord + '</div>';
        html += '<div class="cop-verdict-meta">' + vSub +
            // [3.21.0] ¿Por qué? → la ficha de la norma de la familia (método, A, DF, cotas).
            (typeof normaWhyHTML === 'function' && typeof _copFamilyEmissionReg === 'function' ? ' ' + normaWhyHTML(_copFamilyEmissionReg(copState.familyKey), '¿Por qué?') : '') +
            '</div>';
        html += '</div>';
        html += '<div style="text-align:right;">';
        html += '<div class="cop-verdict-word" style="font-size:var(--fs-md);">n = ' + nVin + '</div>';
        html += '<div class="cop-verdict-meta">VIN(es) con resultados</div>';
        html += '</div>';
        html += '</div>';

        // Toast único al cambiar a NO CONCORDANTE
        if (overallDecision === 'FAIL' && copState._lastDecision !== 'FAIL' && typeof showToast === 'function') {
            showToast('⚠ Familia NO CONCORDANTE', 'error');
        }
        copState._lastDecision = overallDecision;
    } else {
        var faltan = 3 - copMesaRows().filter(function(v) {
            return copGetActiveLimits().some(function(p) { return v.values[p.id] !== undefined && v.values[p.id] !== ''; });
        }).length;
        html += '<div class="cop-verdict cop-verdict--none" data-help="cop-verdict-help">';
        html += '<div style="flex:1;min-width:240px;">';
        html += '<div class="cop-verdict-word">SIN VEREDICTO</div>';
        html += '<div class="cop-verdict-meta">El muestreo secuencial necesita al menos 3 VINes con valor por contaminante' +
                (faltan > 0 && faltan < 3 ? ' — faltan ' + faltan + '.' : '.') +
                ' Con menos datos no se afirma nada.</div>';
        html += '</div></div>';
        copState._lastDecision = null;
    }

    return html;
}

// ═══════════════════════════════════════════════════════════════════════════════
// [v19.0] HTML: PANORAMA — todas las familias del alcance en una pantalla
// Pensado para proyectarse: una palabra grande por familia, el margen como barra
// y el motivo escrito. Sin Chart.js a propósito (nada de destruir/crear canvas).
// ═══════════════════════════════════════════════════════════════════════════════

var COP_VERDICT_UI = {
    PASS:     { cls: 'ok',   chip: 'cop-chip--ok',   word: 'CONCORDANTE',     short: 'CONCORDANTE' },
    FAIL:     { cls: 'bad',  chip: 'cop-chip--bad',  word: 'NO CONCORDANTE',  short: 'NO CONCORDA.' },
    CONTINUE: { cls: 'warn', chip: 'cop-chip--warn', word: 'EN MUESTREO',     short: 'EN MUESTREO' }
};
var COP_RISK_UI = {
    riesgo:      { cls: 'bad',  chip: 'cop-chip--bad',  glyph: '🔴', label: 'Riesgo alto' },
    atencion:    { cls: 'warn', chip: 'cop-chip--warn', glyph: '🟡', label: 'Atención' },
    ok:          { cls: 'ok',   chip: 'cop-chip--ok',   glyph: '🟢', label: 'Sin señales' },
    'sin-datos': { cls: 'none', chip: 'cop-chip--none', glyph: '⚪', label: 'Sin datos' }
};
function _copVerdictUI(v) { return COP_VERDICT_UI[v] || { cls: 'none', chip: 'cop-chip--none', word: 'SIN VEREDICTO', short: 'SIN VEREDICTO' }; }
function _copRiskUI(l) { return COP_RISK_UI[l] || COP_RISK_UI['sin-datos']; }

function copBuildOverviewHTML() {
    var rows = copPortfolioRows();
    var s = copPortfolioSummary(rows);
    var f = copState.ovFilter || {};
    var html = '';
    // [3.12.0] El estatus del año calendario (lo que pide corporativo), con su botón.
    if (typeof copRepOverviewCardHTML === 'function') html += copRepOverviewCardHTML();
    if (typeof copEuNoteHTML === 'function') html += copEuNoteHTML();   // [3.41.0] ensayos sin respaldo del COC

    // ── KPIs ──────────────────────────────────────────────────────────────────
    var kpis = [
        { n: s.total,     l: 'Familias en alcance', k: 'none' },
        { n: s.pass,      l: 'Concordantes',        k: 'ok' },
        { n: s.cont,      l: 'En muestreo',         k: 'warn' },
        { n: s.fail,      l: 'No concordantes',     k: 'bad' },
        { n: s.sinDatos,  l: 'Sin datos',           k: 'none' },
        { n: s.riesgo,    l: 'Riesgo alto',         k: s.riesgo ? 'bad' : 'none' }
    ];
    html += '<div class="cop-kpis" data-help="cop-kpis-help">';
    kpis.forEach(function(k) {
        html += '<div class="cop-kpi cop-kpi--' + k.k + '"><div class="cop-kpi-n">' + k.n + '</div>' +
                '<div class="cop-kpi-l">' + k.l + '</div></div>';
    });
    html += '</div>';

    // ── Filtros ───────────────────────────────────────────────────────────────
    var regions = {};
    rows.forEach(function(r) { (r.regionsArr || []).forEach(function(x) { if (x) regions[x] = true; }); });
    html += '<div class="cop-toolbar">';
    html += '<div><p class="label-title" style="margin-bottom: var(--space-sm);">Región</p>';
    html += '<select aria-label="Filtrar por región" data-chips class="cop-select" onchange="copSetOvFilter(\'region\', this.value)" ' +
            'style="padding: var(--space-sm) var(--space-md);font-size:var(--fs-sm);border:1px solid var(--border);border-radius:var(--radius-md);background:var(--surface);color:var(--text);">';
    html += '<option value="">Todas</option>';
    Object.keys(regions).sort().forEach(function(r) {
        html += '<option value="' + _copEsc(r) + '"' + (f.region === r ? ' selected' : '') + '>' + _copEsc(uiLabel('region', r)) + '</option>';
    });
    html += '</select></div>';

    html += '<div><p class="label-title" style="margin-bottom: var(--space-sm);">Mostrar</p><div style="display:flex;gap: var(--space-sm);flex-wrap:wrap;">';
    [['', 'Todas'], ['riesgo', '🔴 Riesgo'], ['atencion', '🟡 Atención'], ['sin-datos', '⚪ Sin datos']].forEach(function(o) {
        var active = (f.risk || '') === o[0];
        html += '<button type="button" class="cop-nav-btn' + (active ? ' active' : '') + '" ' +
                'onclick="copSetOvFilter(\'risk\', \'' + o[0] + '\')">' + o[1] + '</button>';
    });
    html += '</div></div>';

    html += '<div style="margin-left:auto;"><p class="label-title" style="margin-bottom: var(--space-sm);">Sala</p>';
    html += '<button type="button" class="cop-nav-btn' + (copState.present ? ' active' : '') + '" ' +
            'data-help="cop-present-help" onclick="copTogglePresent()">🖥️ Modo presentación</button></div>';
    html += '</div>';

    // ── Aviso de límites que no coinciden con el perfil ───────────────────────
    var mism = rows.filter(function(r) { return r.limitsCheck && r.limitsCheck.mismatches && r.limitsCheck.mismatches.length; });
    if (mism.length) {
        html += '<div class="cop-note cop-note--bad"><div class="cop-note-title">⚠ Límite aplicado distinto al perfil de la norma</div>';
        html += mism.length + ' familia(s) se están juzgando contra un límite que NO coincide con su perfil de regulación. ' +
                'El veredicto de esas familias no es válido hasta corregirlo en Datos → Regulaciones:';
        html += '<ul style="margin:6px 0 0 18px;">';
        mism.slice(0, 6).forEach(function(r) {
            var m = r.limitsCheck.mismatches[0];
            html += '<li>' + _copEsc(r.label) + ' — ' + _copEsc(m.poll) + ': aplicado ' + m.applied + ' ' + _copEsc(m.appliedUnit) +
                    ', perfil ' + m.profile + ' ' + _copEsc(m.profileUnit) + (m.unitDiffers ? ' <b>(¡unidad distinta!)</b>' : '') + '</li>';
        });
        html += '</ul></div>';
    }

    // ── Retícula de familias ──────────────────────────────────────────────────
    var shown = rows.filter(function(r) {
        if (f.region && (r.regionsArr || []).indexOf(f.region) === -1) return false;
        if (f.risk && r.risk.level !== f.risk) return false;
        return true;
    });

    // [v20.5] Ocultar/mostrar — declutter de la LECTURA, no del tracking: una
    // familia oculta se sigue contando en los KPIs de arriba (que usan `rows`, no
    // `visible`) y en alertas/SPC; solo desaparece de la retícula y del Gantt.
    var hiddenSet = copState.ovHidden || {};
    var visible = shown.filter(function(r) { return !hiddenSet[r.key]; });
    var hidden = shown.filter(function(r) { return hiddenSet[r.key]; });

    if (hidden.length) {
        html += '<details class="cop-hidden-strip"><summary>➖ ' + hidden.length + ' familia(s) oculta(s) — siguen contando en KPIs y alertas' +
                '<button type="button" class="btn btn-sm btn-ghost" style="margin-left: var(--space-md);" onclick="event.preventDefault();copShowAllFamilies()">Mostrar todas</button></summary>';
        html += '<div class="cop-hidden-chips">';
        hidden.forEach(function(r) {
            html += '<button type="button" class="cop-chip cop-chip--none" onclick="copShowFamily(\'' +
                    _copEsc(r.key).replace(/'/g, '&#39;') + '\')" title="Mostrar de nuevo">' + _copEsc(r.label) + ' ✕</button>';
        });
        html += '</div></details>';
    }

    if (!rows.length) {
        html += '<div class="cop-note cop-note--warn"><div class="cop-note-title">Aún no hay familias en el alcance CoP</div>' +
                'El alcance vigente es ' + _copEsc(copScopeLabel()) + '. ' +
                'Importa el plan de producción en Plan → Producción, o libera vehículos de esas familias en Pruebas.</div>';
    } else if (!shown.length) {
        html += '<div class="cop-note">Ninguna familia coincide con el filtro. ' +
                '<button type="button" class="btn btn-sm btn-ghost" onclick="copSetOvFilter(\'risk\',\'\')">Quitar filtro</button></div>';
    } else if (!visible.length) {
        html += '<div class="cop-note">Todas las familias que coinciden con el filtro están ocultas. ' +
                '<button type="button" class="btn btn-sm btn-ghost" onclick="copShowAllFamilies()">Mostrar todas</button></div>';
    } else {
        html += _copFamilyGanttHTML(visible);
        html += '<div class="cop-fam-grid">';
        visible.forEach(function(r) { html += _copFamCardHTML(r); });
        html += '</div>';
    }

    // ── Lo que queda FUERA del alcance — se declara, no se esconde ────────────
    var oos = copOutOfScopeSummary();
    if (oos.total) {
        html += '<details class="card" style="margin-top: var(--space-lg);">';
        html += '<summary data-help="cop-scope-help" style="cursor:pointer;font-weight:var(--weight-bold);color:var(--text);">' +
                'Fuera del alcance CoP: ' + oos.total + ' configuración(es) ' +
                '<span class="cop-chip cop-chip--none">no se juzgan aquí</span></summary>';
        html += '<div style="margin-top: var(--space-md);">';
        html += '<p class="label-title" style="margin-bottom: var(--space-sm);">El laboratorio hace CoP sobre <b>' +
                _copEsc(copScopeLabel()) +
                '</b>. Estas configuraciones se prueban, pero no entran al juicio de conformidad:</p>';
        html += '<div style="display:flex;gap: var(--space-sm);flex-wrap:wrap;">';
        oos.groups.forEach(function(g) {
            html += '<span class="cop-chip cop-chip--none">' + _copEsc(g.label) + ' · ' + g.n + '</span>';
        });
        html += '</div></div></details>';
    }

    return html;
}

// ═══════════════════════════════════════════════════════════════════════════════
// [v19.0] EXPEDIENTE — la dimensión temporal
// copState.saved era una lista plana pintada como renglones diminutos: no había
// forma de ver la historia de UNA familia. La cronología se DERIVA (mismo principio
// que pnProjectTimeline y v.timeline): mezcla los juicios guardados con los ensayos
// de la familia. No se guarda nada nuevo.
// ═══════════════════════════════════════════════════════════════════════════════

/** LA definición de la cronología de una familia. Eventos más recientes primero. */
function copFamilyHistory(familyKey) {
    var ev = [];
    (copState.saved || []).forEach(function(j) {
        if (_copJudgmentMatchesFamily(j, familyKey)) { // v20.8: incluye juicios con clave vieja (prefijo)
            ev.push({
                at: j.date, kind: 'juicio', decision: j.decision, id: j.id,
                by: j.by || '', n: (j.vehicles || []).filter(function(v) { return v.vin; }).length,
                text: 'Juicio emitido: ' + _copDecisionWord(j.decision) +
                      (j.by ? ' — ' + j.by : '') + ' · n=' + (j.vehicles || []).filter(function(v) { return v.vin; }).length
            });
        }
    });
    var rows = copPortfolioRows();
    var row = rows.find(function(r) { return r.key === familyKey; });
    (row && row.tests ? row.tests : []).forEach(function(t) {
        ev.push({ at: t.date, kind: 'ensayo', text: 'Ensayo liberado — VIN ' + (t.vin || '(sin VIN)') });
    });
    (row && row.spcAlarms ? row.spcAlarms : []).forEach(function(a) {
        ev.push({ at: a.date, kind: 'alarma',
                  text: 'Alarma de control ' + a.rule + ' en ' + (a.gasLabel || a.gas) + ' — ' + (COP_SPC_RULES[a.rule] || '') });
    });
    return ev.sort(function(a, b) { return (b.at || '').localeCompare(a.at || ''); });
}

function _copDecisionWord(d) {
    return d === 'PASS' ? 'CONCORDANTE' : d === 'FAIL' ? 'NO CONCORDANTE'
         : d === 'CONTINUE' ? 'EN MUESTREO (sin decidir)' : (d || 'INCOMPLETO');
}

/** Veredicto vigente de una familia en una fecha — el último juicio hasta ese día. */
function copVerdictAt(familyKey, isoDate) {
    var best = null;
    (copState.saved || []).forEach(function(j) {
        if (!_copJudgmentMatchesFamily(j, familyKey)) return; // v20.8: clave vieja empata por prefijo
        if ((j.date || '') > isoDate) return;
        if (!best || (j.date || '') > (best.date || '')) best = j;
    });
    return best ? best.decision : null;
}

function copBuildDossierHTML() {
    var rows = copPortfolioRows();
    var key = copState.familyKey;
    var row = rows.find(function(r) { return r.key === key; });
    var html = '';

    // Selector de familia
    html += '<div class="card" style="margin-bottom: var(--space-lg);">';
    html += '<div class="card-title" data-help="cop-dossier-help">🗂️ Expediente de familia</div>';
    html += '<div style="display:flex;gap: var(--space-md);flex-wrap:wrap;align-items:flex-end;">';
    html += '<div style="flex:1;min-width:280px;"><p class="label-title" style="margin-bottom: var(--space-sm);">Familia</p>';
    html += '<select aria-label="Familia del expediente" onchange="copSelectFamily(this.value)" ' +
            'style="width:100%;padding: var(--space-sm) var(--space-md);font-size:var(--fs-sm);border:1px solid var(--border);border-radius:var(--radius-md);background:var(--surface);color:var(--text);">';
    html += '<option value="">— Selecciona una familia —</option>';
    rows.forEach(function(r) {
        html += '<option value="' + _copEsc(r.key) + '"' + (r.key === key ? ' selected' : '') + '>' +
                _copEsc(r.label) + ' — ' + _copVerdictUI(r.verdict).word + '</option>';
    });
    html += '</select></div>';
    if (row) {
        html += '<button type="button" class="btn btn-sm" style="background:var(--accent-cop);color:#fff;" ' +
                'onclick="copFamilyPDF()">📄 Expediente PDF</button>';
        html += '<button type="button" class="btn btn-sm btn-ghost" onclick="copExportFamilyCSV()">CSV</button>';
    }
    if (typeof copMasterImportOpen === 'function') {
        html += '<button type="button" class="btn btn-sm btn-ghost" onclick="copMasterImportOpen()" title="PM/PN, ficha del ICMS y EvC/FCF desde el COP Master del laboratorio">📥 COP Master</button>';
    }
    // [3.15.0] La hoja de HQ del juicio más reciente de la familia (aunque la familia ya no esté en el plan).
    var _hqJ = key ? (copState.saved || []).find(function(j) { return _copJudgmentMatchesFamily(j, key) && !j.evidencePurged; }) : null;
    if (_hqJ && typeof copHqXlsxExport === 'function') {
        html += '<button type="button" class="btn btn-sm btn-ghost" onclick="copHqXlsxExport(\'' + _hqJ.id + '\')" ' +
                'title="Hoja de evaluación estadística de HQ con el juicio del ' + String(_hqJ.date || '').slice(0, 10) + '">📤 Excel para HQ</button>';
    }
    html += '</div></div>';

    if (!row) {
        html += '<div class="cop-note">Elige una familia para ver su historia: juicios emitidos, ensayos liberados y alarmas de control, en orden cronológico.</div>';
        return html;
    }
    // [2.31.0] Juicio vigente con ensayos que ya no cuentan, y ensayos aceptados fuera del CoP.
    html += _copJudgmentStaleNoteHTML(_copLatestJudgment(key), false);
    html += _copExcludedNoteHTML(copExcludedTests({ familyKey: key, allScopes: true }), 'el CoP de esta familia');

    // Franja del año
    var year = copYearOfKey(row.key) || (typeof copRepYear === 'function' ? copRepYear() : new Date().getFullYear());
    var meses = ['E', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
    html += '<div class="card" style="margin-bottom: var(--space-lg);">';
    html += '<div class="card-title" data-help="cop-strip-help">📅 Veredicto vigente por mes — ' + year + '</div>';
    html += '<div class="cop-strip">';
    for (var m = 0; m < 12; m++) {
        var lastDay = new Date(year, m + 1, 0);
        var iso = year + '-' + String(m + 1).padStart(2, '0') + '-' + String(lastDay.getDate()).padStart(2, '0');
        var v = copVerdictAt(row.key, iso + 'T23:59:59');
        var cls = v === 'PASS' ? 'cop-cell--pass' : v === 'FAIL' ? 'cop-cell--fail'
                : v === 'CONTINUE' ? 'cop-cell--cont' : 'cop-cell--none';
        html += '<div class="cop-strip-cell ' + cls + '" title="' + meses[m] + ' ' + year + ': ' +
                (v ? _copDecisionWord(v) : 'sin juicio emitido') + '">' + meses[m] + '</div>';
    }
    html += '</div>';
    html += '<p class="label-title" style="margin-top: var(--space-sm);font-size:var(--fs-sm);">Un mes en gris significa que ese mes no había un juicio emitido — nunca se pinta verde por omisión.</p>';
    html += '</div>';

    // Cronología
    var ev = copFamilyHistory(row.key);
    html += '<div class="card" style="margin-bottom: var(--space-lg);">';
    html += '<div class="card-title">🕒 Cronología — ' + _copEsc(row.label) + '</div>';
    if (!ev.length) {
        html += '<p class="label-title">Sin eventos registrados todavía para esta familia.</p>';
    } else {
        html += '<div class="cop-timeline">';
        ev.slice(0, 60).forEach(function(e) {
            var dot = e.kind === 'juicio' ? (e.decision === 'PASS' ? 'cop-tl-dot--ok' : e.decision === 'FAIL' ? 'cop-tl-dot--bad' : 'cop-tl-dot--warn')
                    : e.kind === 'alarma' ? 'cop-tl-dot--warn' : '';
            html += '<div class="cop-tl-item"><div class="cop-tl-dot ' + dot + '"></div>';
            html += '<div class="cop-tl-date">' + _copEsc((e.at || '').slice(0, 10) || 's/f') + '</div>';
            html += '<div class="cop-tl-body">' + _copEsc(e.text) + '</div></div>';
        });
        html += '</div>';
        if (ev.length > 60) html += '<p class="label-title" style="margin-top: var(--space-sm);">Mostrando los 60 eventos más recientes de ' + ev.length + '.</p>';
    }
    html += '</div>';
    // [2.5.0] OBFCM de la familia, de las pruebas VETS adjuntas (vets.js)
    if (typeof copObfcmCardHTML === 'function') html += copObfcmCardHTML(row.key);   // [3.41.0] con su evaluación
    return html;
}

/** Una tarjeta de familia del Panorama. */
function _copFamCardHTML(r) {
    var vu = _copVerdictUI(r.verdict), ru = _copRiskUI(r.risk.level);
    var keyEsc = _copEsc(r.key).replace(/'/g, '&#39;');
    // div, no <button>: necesita un <button> real anidado adentro (ocultar) y un
    // <button> no puede contener otro. a11yClickables()/el listener global de
    // Enter-Espacio (app.js) le dan el mismo comportamiento de teclado que un botón.
    var html = '<div class="cop-fam-card cop-fam-card--' + ru.cls + '" ' +
               'onclick="copOpenFamily(\'' + keyEsc + '\')" ' +
               'aria-label="Abrir familia ' + _copEsc(r.label) + '">';

    html += '<button type="button" class="cop-fam-hide-btn" title="Ocultar ' + _copEsc(r.label) + ' del Panorama (sigue contando en KPIs y alertas)" ' +
            'aria-label="Ocultar familia ' + _copEsc(r.label) + '" ' +
            'onclick="event.stopPropagation();copHideFamily(\'' + keyEsc + '\')">➖</button>';

    html += '<div class="cop-fam-head">';
    html += '<div><div class="cop-fam-title">' + _copEsc(r.label) + '</div>';
    // v20.8: la carrocería y el tren motriz ya viven en el TÍTULO (label incluye
    // ep/engpkg/body desde que entraron a la identidad de la familia) — repetirlos
    // aquí era ruido. El sub queda para lo que el título no dice: regiones y norma.
    html += '<div class="cop-fam-sub">' + _copEsc((r.regionsArr || []).join(', ') || '—') +
            (r.emissionReg ? ' · ' + _copEsc(r.emissionReg) : '') + '</div>';
    if (r.ipFamilies && r.ipFamilies.length) {
        html += '<div class="cop-fam-sub" style="font-family:monospace;">🧬 ' +
                _copEsc(r.ipFamilies.join(' · ')) + '</div>';
    }
    html += '</div>';
    html += '<span class="cop-chip ' + ru.chip + '" title="' + _copEsc(ru.label) + '">' + ru.glyph + '</span>';
    html += '</div>';

    html += '<div><span class="cop-chip ' + vu.chip + '">' + vu.word + '</span></div>';

    // Barra de margen: el único número que un no-laboratorista entiende sin ayuda.
    if (r.marginPct !== null && r.marginPct !== undefined) {
        var pct = Math.max(0, Math.min(100, r.marginPct));
        var barCls = r.marginPct >= 90 ? 'bad' : r.marginPct >= 80 ? 'warn' : 'ok';
        html += '<div><div class="cop-bar-label"><span>' + _copEsc(r.worstPoll || 'peor gas') + ' vs límite</span>' +
                '<span><b>' + Math.round(r.marginPct) + '%</b></span></div>';
        html += '<div class="cop-bar"><div class="cop-bar-fill cop-bar-fill--' + barCls + '" style="width:' + pct + '%;"></div></div></div>';
    }

    html += '<div class="cop-fam-metrics">';
    html += '<div class="cop-fam-metric"><div class="cop-fam-metric-n">' + (r.n || 0) + '</div><div class="cop-fam-metric-l">VIN</div></div>';
    html += '<div class="cop-fam-metric"><div class="cop-fam-metric-n">' +
            (r.cpkMin === null || r.cpkMin === undefined ? '—' : r.cpkMin.toFixed(2)) +
            '</div><div class="cop-fam-metric-l">Cpk mín</div></div>';
    html += '<div class="cop-fam-metric"><div class="cop-fam-metric-n">' +
            (r.daysSinceTest === null || r.daysSinceTest === undefined ? '—' : r.daysSinceTest) +
            '</div><div class="cop-fam-metric-l">días</div></div>';
    html += '</div>';

    html += '<div class="cop-fam-reason">' + _copEsc(r.risk.reasons[0].text) + '</div>';
    if (r.judgmentStale && r.judgmentStale.length) {
        html += '<div class="cop-fam-sub" style="color:var(--danger-text);" data-cop-stale-card="1">⚠ El juicio guardado incluye ' + r.judgmentStale.length + ' ensayo(s) que ya no cuentan: guárdalo de nuevo</div>';
    }
    if (r.excludedN) {
        html += '<div class="cop-fam-sub" title="' + _copEsc((r.excluded || []).map(function(x) { return x.vin + ': ' + x.text; }).join('\n')) + '">⊘ ' +
                r.excludedN + ' ensayo(s) aceptado(s) no cuentan para CoP</div>';
    }
    return html + '</div>';
}

// ═══════════════════════════════════════════════════════════════════════════════
// [v20.5] GANTT DE PANORAMA — cruza el plan (Mi semana) con las familias que se
// están mostrando (no ocultas) para responder "¿cuándo se completan los vehículos
// que le faltan a esta familia?". Se deriva de tpFamilyWeeklyProgress() en cada
// render — no guarda nada, así que una semana que se mueve o se sustituye en Mi
// semana se refleja aquí solo (nada que resincronizar).
//
// A propósito NO pretende reconciliar esto con `planTested`/cobertura (que cuentan
// TODO testedList, incluida evidencia fuera de cualquier plan semanal): esta es
// la lectura "según lo programado en el Plan", una lente distinta y más angosta.
// ═══════════════════════════════════════════════════════════════════════════════
function _copFamilyGanttHTML(rows) {
    if (typeof tpFamilyWeeklyProgress !== 'function') return '';
    var data = rows.map(function(r) {
        return { row: r, weeks: tpFamilyWeeklyProgress(r.key) };
    }).filter(function(d) { return d.weeks.length; });

    var card = '<div class="card" style="margin-bottom: var(--space-lg);">' +
        '<div class="card-title" data-help="cop-gantt-help">📅 Progreso semanal — familias mostradas</div>';

    if (!data.length) {
        return card + '<p class="label-title" style="margin:0;">Ninguna de las familias que se muestran tiene actividad programada en Plan → Mi semana todavía.</p></div>';
    }

    // Eje de semanas COMPARTIDO: unión de fechas con actividad en cualquier familia
    // mostrada, para que todas las filas se lean en la misma columna de calendario.
    var weekSet = {};
    data.forEach(function(d) { d.weeks.forEach(function(w) { weekSet[w.weekDate] = true; }); });
    var allWeeks = Object.keys(weekSet).sort();
    var MAX_COLS = 12;
    var weekDates = allWeeks.length > MAX_COLS ? allWeeks.slice(-MAX_COLS) : allWeeks;

    function weekLabel(iso) {
        var d = new Date(iso + 'T00:00:00');
        if (isNaN(d.getTime())) return iso;
        var end = new Date(d); end.setDate(d.getDate() + 6);
        var fmt = function(x) { return String(x.getDate()).padStart(2, '0') + '/' + String(x.getMonth() + 1).padStart(2, '0'); };
        return fmt(d) + '–' + fmt(end);
    }
    var todayMon = (typeof _tpMonday === 'function' && typeof _tpFmtDate === 'function') ? _tpFmtDate(_tpMonday(new Date())) : null;

    var html = card;
    if (allWeeks.length > MAX_COLS) {
        html += '<p class="label-title" style="margin:0 0 10px;">Mostrando las ' + MAX_COLS + ' semanas más recientes/próximas de ' + allWeeks.length + ' con actividad.</p>';
    }
    html += '<div class="cop-gantt-scroll"><table class="cop-gantt">';
    html += '<thead><tr><th class="cop-gantt-fam">Familia</th>';
    weekDates.forEach(function(wd) {
        html += '<th class="cop-gantt-wk' + (wd === todayMon ? ' cop-gantt-wk--now' : '') + '">' + weekLabel(wd) + '</th>';
    });
    html += '<th class="cop-gantt-total">En el Plan</th></tr></thead><tbody>';

    data.forEach(function(d) {
        var r = d.row;
        var byWeek = {};
        d.weeks.forEach(function(w) { byWeek[w.weekDate] = w; });
        var totalDone = d.weeks.reduce(function(a, w) { return a + w.done; }, 0);
        var totalPlanned = d.weeks.reduce(function(a, w) { return a + w.planned; }, 0);
        var required = r.planRequired || 0;
        var pending = Math.max(0, required - totalDone);

        // v20.8: carrocería y tren motriz SEPARADOS, como chips propios — no pegados al
        // nombre. Los segmentos salen de la clave (mod|eng|tx|my|reg|ep|engpkg|body),
        // que es la única fuente que ambos orígenes de fila (plan y SPC) comparten.
        var seg = String(r.key).split('|');
        var nombre = seg.slice(0, 5).filter(Boolean).join(' · ') || r.label;
        var chips = '';
        if (seg[7]) chips += '<span class="cop-gantt-chip cop-gantt-chip--body">' + _copEsc(seg[7]) + '</span>';
        if (seg[5]) chips += '<span class="cop-gantt-chip cop-gantt-chip--pt">' + _copEsc(seg[5]) + '</span>';
        if (seg[6]) chips += '<span class="cop-gantt-chip cop-gantt-chip--pt">' + _copEsc(seg[6]) + '</span>';

        html += '<tr>';
        html += '<td class="cop-gantt-fam"><button type="button" class="cop-gantt-fam-btn" onclick="copOpenFamily(\'' +
                _copEsc(r.key).replace(/'/g, '&#39;') + '\')">' + _copEsc(nombre) + '</button>' +
                (chips ? '<div class="cop-gantt-chips">' + chips + '</div>' : '') +
                '<div class="cop-gantt-fam-sub">' + (required ? ('requiere ' + required) : 'sin cuota vigente') + '</div></td>';

        weekDates.forEach(function(wd) {
            var w = byWeek[wd];
            var nowCls = wd === todayMon ? ' cop-gantt-cell--nowcol' : '';
            if (!w) { html += '<td class="cop-gantt-cell cop-gantt-cell--empty' + nowCls + '"></td>'; return; }
            var parts = [];
            if (w.verified) parts.push('<span class="cop-gantt-n cop-gantt-n--verified">' + w.verified + '</span>');
            if (w.declared) parts.push('<span class="cop-gantt-n cop-gantt-n--declared">' + w.declared + '</span>');
            if (w.planned) parts.push('<span class="cop-gantt-n cop-gantt-n--planned">' + w.planned + '</span>');
            var title = w.verified + ' verificado(s) · ' + w.declared + ' declarado(s) · ' + w.planned +
                        ' programado(s) sin correr — semana ' + weekLabel(wd) +
                        (w.proposal ? ' · plan aún NO aceptado (propuesta)' : '');
            // v20.10: una semana cuyo plan sigue siendo propuesta no es compromiso — se
            // marca en vez de leerse igual que una semana aceptada.
            html += '<td class="cop-gantt-cell' + nowCls + (w.proposal ? ' cop-gantt-cell--prop' : '') +
                    '" title="' + _copEsc(title) + '">' + parts.join('') + '</td>';
        });

        // Barra de avance done/required — el número queda, la barra lo hace legible de lejos.
        var barHtml = '';
        if (required > 0) {
            var pct = Math.max(0, Math.min(100, Math.round(totalDone / required * 100)));
            barHtml = '<div class="cop-gantt-mini"><div class="cop-gantt-mini-fill' + (pct >= 100 ? ' cop-gantt-mini-fill--done' : '') + '" style="width:' + pct + '%;"></div></div>';
        }
        html += '<td class="cop-gantt-total-cell"><b>' + totalDone + (required ? (' / ' + required) : '') + '</b>' + barHtml +
                (pending ? '<div class="cop-gantt-pending">faltan ' + pending + '</div>' : (required ? '<div class="cop-gantt-done-tag">✓ cumplida</div>' : '')) +
                (totalPlanned ? '<div class="cop-gantt-fam-sub">+' + totalPlanned + ' programado(s)</div>' : '') +
                '</td>';
        html += '</tr>';
    });

    html += '</tbody></table></div>';
    html += '<div class="cop-gantt-legend"><span><span class="cop-gantt-n cop-gantt-n--verified">n</span> verificado</span>' +
            '<span><span class="cop-gantt-n cop-gantt-n--declared">n</span> declarado (sin evidencia aún)</span>' +
            '<span><span class="cop-gantt-n cop-gantt-n--planned">n</span> programado, todavía sin correr</span>' +
            '<span><span class="cop-gantt-chip cop-gantt-chip--body">5DR</span> carrocería</span>' +
            '<span><span class="cop-gantt-chip cop-gantt-chip--pt">MILD HEV</span> tren motriz</span>' +
            '<span><span class="cop-gantt-propdot"></span> semana con plan aún no aceptado</span>' +
            '<span>"En el Plan" cuenta solo lo que pasó por Mi semana — puede no coincidir con la cobertura total si hubo evidencia capturada fuera del plan.</span></div>';
    html += '</div>';
    return html;
}

// ─── HTML: PÁGINA COMPLETA (Panorama | Validador | Control SPC | Expediente) ──
function copBuildHTML() {
    var view = copState.view || 'overview';
    var html = '<div class="container cop-main" style="padding-top: var(--space-xl);padding-bottom: var(--space-xl);">';

    // Cabecera de plataforma — las otras 4 plataformas la tienen; el CoP no la tenía.
    html += '<div class="cop-header">';
    html += '<div class="cop-header-title">🔬 Conformidad de Producción — Tipo 1';
    if (copState.present) html += '<span class="cop-chip cop-chip--info">Modo presentación</span>';
    html += '</div>';
    html += '<div class="cop-header-sub">UN R154, párrafo 8 y Apéndices 1 y 2 · Alcance: <b>' +
            _copEsc(copScopeLabel()) + '</b></div>';
    html += '</div>';

    // Navegación
    html += '<nav class="cop-nav" aria-label="Vistas de CoP">';
    COP_VIEWS.forEach(function(t) {
        var active = view === t[0];
        html += '<button type="button" class="cop-nav-btn' + (active ? ' active' : '') + '"' +
                (active ? ' aria-current="page"' : '') +
                ' onclick="copSetView(\'' + t[0] + '\')">' + t[1] + '</button>';
    });
    html += '</nav>';

    // v16.0: el banner de ayuda de esta pestaña. HELP_TABS traía las entradas del CoP
    // desde v16.0 pero nadie llamaba helpBannerHTML() aquí, así que nunca se vieron.
    var helpKey = { overview: 'cop-overview', europe: 'cop-europe', validator: 'cop-validator', spc: 'cop-spc', dossier: 'cop-dossier' }[view];
    if (helpKey && typeof helpBannerHTML === 'function') {
        try { html += helpBannerHTML(helpKey); } catch (e) { }
    }

    html += view === 'overview' ? copBuildOverviewHTML()
          : view === 'europe'   ? copBuildEuropeHTML()
          : view === 'spc'      ? copBuildSpcHTML()
          : view === 'dossier'  ? copBuildDossierHTML()
          :                       copBuildValidatorHTML();
    html += '</div>'; // container
    return html;
}

// ─── HTML: VISTA VALIDADOR ────────────────────────────────────────────────────
/** [3.24.0] La celda de la fecha de prueba: del laboratorio (bloqueada) o tecleada. */
function _copMesaDateCellHTML(row, d) {
    if (d.source === 'lab') {
        return '<span class="cop-date cop-date--lab" title="' + (d.approx
                    ? 'La prueba no trae fecha de prueba: es el día en que se capturaron los resultados. Corrígela en Historial → 📝 Completar.'
                    : 'Fecha de la prueba en el laboratorio. No se teclea aquí: si está mal, corrígela en Historial → 📝 Completar.') + '">' +
               '🔒 ' + _copEsc(d.date) + (d.approx ? ' <b>≈</b>' : '') + '</span>';
    }
    return '<input type="date" class="cop-in cop-in--date ' + (d.date ? 'cop-in--manual' : 'cop-in--todo') + '" value="' + _copEsc(d.date || '') + '" ' +
           'data-vid="' + row.id + '" onchange="copSetRowDate(this)" aria-label="Fecha de prueba — VIN ' + _copEsc(row.vin || '(sin VIN)') + '" ' +
           'title="Este VIN no está en el laboratorio: teclea el día en que se probó" />';
}

/** [3.24.0] La leyenda de colores de la mesa: qué sale solo y dónde se teclea. */
function _copMesaLegendHTML() {
    return '<div class="cop-legend" role="note" aria-label="Qué significa cada color">' +
        '<span class="cop-legend-item"><span class="cop-swatch cop-in--lab" aria-hidden="true"></span><b>Azul</b> = viene del laboratorio (prueba aprobada)</span>' +
        '<span class="cop-legend-item"><span class="cop-swatch cop-in--todo" aria-hidden="true"></span><b>Amarillo</b> = vacío: <b>teclea aquí</b></span>' +
        '<span class="cop-legend-item"><span class="cop-swatch cop-in--manual" aria-hidden="true"></span><b>Blanco</b> = tecleado a mano</span>' +
        '<span class="cop-legend-item"><span class="cop-date cop-date--lab" aria-hidden="true">🔒</span> fecha de la prueba, no se edita aquí</span>' +
        '<span class="cop-legend-item"><span aria-hidden="true">⊘</span> tachado = no cuenta para CoP (se dice por qué)</span>' +
    '</div>';
}

function copBuildValidatorHTML() {
    var limits = COP_FUEL_LIMITS[copState.fuelType] || COP_PI_LIMITS;
    var activeLimits = copGetActiveLimits();
    var n = copState.vehicles.length;

    var html = '';

    // ── Cabecera + Configuración ──────────────────────────────────────────────
    html += '<div class="card" style="margin-bottom: var(--space-lg);">';
    // [3.12.0] Corporativo cuenta el CoP por AÑO CALENDARIO (todos los MY de la familia).
    var _copCal = uiPref('copGroupBy') !== 'my';
    var _copYr = copYearOfKey(copState.familyKey) || (typeof copRepYear === 'function' ? copRepYear() : new Date().getFullYear());
    html += '<div class="card-title" data-help="cop-validator-help" style="border-bottom-color:var(--accent-cop);">📋 ' +
            (_copCal ? 'Validador ' + _copYr + ' · año calendario' : 'Validador de conformidad · por año modelo') + '</div>';
    // El reglamento (R154/R83) es el PROCEDIMIENTO de ensayo; la norma de emisiones
    // (EURO-5, PRE-EURO 7…) es de dónde salen los límites. Son dos cosas distintas y
    // la cabecera las confundía escribiendo "Euro 6" fijo.
    var _famReg = _copFamilyEmissionReg(copState.familyKey);
    html += '<p class="label-title" style="margin-bottom: var(--space-lg);">' +
            'Tipo 1 · Apéndice 2 · Muestreo secuencial σ desconocida · Procedimiento ' +
            copState.regulation + ' (' + (copState.regulation === 'R154' ? 'WLTP' : 'NEDC') + ')' +
            (_famReg ? ' · Norma de emisiones <b>' + _copEsc(_famReg) + '</b>' : '') + '</p>';


    // ── Selección de familia (filtrable por región) ───────────────────────────
    // [v24] La FAMILIA va primero: es la entrada principal. Antes había que pasar por
    // reglamento, combustible y contaminantes (que salen de la familia) antes de elegirla.
    html += '<p class="label-title" data-help="cop-family-help" style="margin-bottom: var(--space-sm);font-weight:700;color:var(--text);">👪 Familia a evaluar</p>';
    html += '<div style="display:flex;gap: var(--space-lg);flex-wrap:wrap;align-items:flex-end;">';
    html += '<div><p class="label-title" style="margin-bottom: var(--space-sm);">Contar por</p>' +
            '<select aria-label="Contar familias por" data-chips onchange="copSetGroupBy(this.value)">' +
            '<option value="cal"' + (_copCal ? ' selected' : '') + '>Año calendario ' + _copYr + '</option>' +
            '<option value="my"' + (_copCal ? '' : ' selected') + '>Año modelo</option></select></div>';
    // [3.46.0] El año se elige: en enero se siguen cerrando juicios con ensayos de diciembre.
    var _copYrPick = _copCal && typeof copYearPickerHTML === 'function' ? copYearPickerHTML(_copYr) : '';
    if (_copYrPick) html += '<div><p class="label-title" style="margin-bottom: var(--space-sm);">Año</p>' + _copYrPick + '</div>';
    var _copRegs = copRegions();
    if (_copRegs.length) html += '<div><p class="label-title" style="margin-bottom: var(--space-sm);">Región</p>';
    if (_copRegs.length) html += '<select aria-label="Región" data-chips onchange="copSetRegion(this.value)" style="padding: var(--space-sm) var(--space-md);font-size:12px;border:1px solid var(--border);border-radius:var(--radius-sm);background:var(--bg);color:var(--text);">';
    if (_copRegs.length) {
        html += '<option value="">Todas</option>';
        _copRegs.forEach(function(r) { html += '<option value="' + _copEsc(r) + '" ' + (copState.region === r ? 'selected' : '') + '>' + _copEsc(uiLabel('region', r)) + '</option>'; });
        html += '</select></div>';
    }
    // v19.0: la lista sale del Panorama (unión de plan + vehículos ya probados). Antes
    // solo leía tpState.planData, así que una familia con ensayos pero sin plan
    // importado salía como "Familia (0)" aunque estuviera abierta y con datos en pantalla.
    var _copFams = (_copCal && typeof copYearValidatorFamilies === 'function' ? copYearValidatorFamilies(_copYr) : copPortfolioRows()).filter(function(f) {
        return !copState.region || (f.regionsArr || []).indexOf(copState.region) !== -1;
    });
    html += '<div style="flex:1;min-width:260px;"><p class="label-title" style="margin-bottom: var(--space-sm);">Familia (' + _copFams.length + ')</p>';
    html += '<select aria-label="Familia a evaluar" onchange="copSelectFamily(this.value)" style="width:100%;padding: var(--space-sm) var(--space-md);font-size:12px;border:1px solid var(--border);border-radius:var(--radius-sm);background:var(--bg);color:var(--text);">';
    html += '<option value="">— Selecciona una familia —</option>';
    _copFams.forEach(function(f) {
        html += '<option value="' + _copEsc(f.key) + '" ' + (copState.familyKey === f.key ? 'selected' : '') + '>' +
                _copEsc(f.label) + (f.inPlan ? '' : ' (sin plan)') + '</option>';
    });
    html += '</select></div>';
    html += '</div>';
    if (!_copFams.length) {
        html += '<p style="margin-top: var(--space-md);color:var(--warn-text);font-size: var(--fs-sm);font-weight:600;">No hay familias en el alcance CoP todavía. ' +
                'Importa el plan de producción, o libera vehículos de ' + _copEsc(copScopeLabel()) + '. ' +
                '<button onclick="switchPlatform(\'testplan\');if(typeof tpSwitchTab===\'function\')tpSwitchTab(\'tp-production\');" class="btn btn-sm btn-ghost" style="font-size: var(--fs-sm);margin-left: var(--space-sm);">📥 Ir a Producción →</button></p>';
    } else if (copState.familyLabel) {
        html += '<p class="label-title" style="margin-top: var(--space-md);color:var(--accent-cop);">Evaluando: ' + _copEsc(copState.familyLabel) + '</p>';
    }
    var _nPolls = Object.keys(copState.activePolls || {}).filter(function(k) { return copState.activePolls[k]; }).length;
    var cfgHtml = '';
    cfgHtml += '<div style="display:flex;flex-wrap:wrap;gap: var(--space-xl);align-items:flex-start;">';

    // Reglamento
    cfgHtml += '<div>';
    cfgHtml += '<p class="label-title" style="margin-bottom: var(--space-sm);">Reglamento</p>';
    cfgHtml += '<div style="display:flex;gap: var(--space-sm);">';
    ['R154', 'R83'].forEach(function(r) {
        var active = copState.regulation === r;
        cfgHtml += '<button onclick="copSetRegulation(\'' + r + '\')" class="btn btn-sm ' +
                (active ? '' : 'btn-ghost') + '" ' +
                (active ? 'style="background:var(--accent-cop);color:#fff;"' : '') +
                '>' + r + '</button>';
    });
    cfgHtml += '</div></div>';

    // Tipo de combustible
    cfgHtml += '<div>';
    cfgHtml += '<p class="label-title" style="margin-bottom: var(--space-sm);">Tipo de Combustible</p>';
    cfgHtml += '<div style="display:flex;gap: var(--space-sm);flex-wrap:wrap;">';
    ['PI', 'CI', 'Híbrido PI', 'Híbrido CI'].forEach(function(f) {
        var active = copState.fuelType === f;
        cfgHtml += '<button onclick="copSetFuel(\'' + f + '\')" class="btn btn-sm ' +
                (active ? '' : 'btn-ghost') + '" ' +
                (active ? 'style="background:var(--accent-cop);color:#fff;"' : '') +
                '>' + f + '</button>';
    });
    cfgHtml += '</div></div>';

    // Contaminantes activos
    cfgHtml += '<div>';
    cfgHtml += '<p class="label-title" style="margin-bottom: var(--space-sm);">Contaminantes Activos</p>';
    cfgHtml += '<div style="display:flex;gap: var(--space-sm);flex-wrap:wrap;">';
    limits.forEach(function(p) {
        var active = !!copState.activePolls[p.id];
        var label = p.label + (p.note ? ' <span style="font-size: var(--fs-xs);opacity:0.65;">(' + p.note + ')</span>' : '');
        cfgHtml += '<button onclick="copTogglePoll(\'' + p.id + '\')" class="btn btn-sm ' +
                (active ? '' : 'btn-ghost') + '" ' +
                (active ? 'style="background:var(--accent-cop);color:#fff;"' : '') +
                '>' + label + '</button>';
    });
    cfgHtml += '</div></div>';

    cfgHtml += '</div>'; // config row
    html += '<details class="cop-cfg-details" style="margin-top: var(--space-lg);">' +
            '<summary style="cursor:pointer;font-size: var(--fs-sm);color:var(--muted);padding: var(--space-xs) 0;">' +
            '⚙️ Procedimiento <b>' + _copEsc(copState.regulation) + '</b> · Combustible <b>' + _copEsc(copState.fuelType) + '</b> · <b>' + _nPolls + '</b> contaminantes — <u>Cambiar</u></summary>' +
            '<div style="padding-top: var(--space-md);">' + cfgHtml + '</div></details>';
    html += '</div>'; // header card (familia + ajustes)

    // ── Tabla de datos de vehículos ───────────────────────────────────────────
    html += '<div class="card" style="margin-bottom: var(--space-lg);">';
    html += '<div style="display:flex;align-items:center;gap: var(--space-md);margin-bottom: var(--space-lg);' +
            'border-bottom:2px solid var(--accent-cop);padding-bottom: var(--space-md);">';
    html += '<span style="font-size:var(--font-base);font-weight:var(--weight-bold);color:var(--text);flex:1;">' +
            '🚗 Datos de Vehículos</span>';
    html += '<span class="label-title">' + n + ' VIN(es)</span>';
    html += '</div>';

    html += '<div style="display:flex;gap: var(--space-sm);margin-bottom: var(--space-lg);flex-wrap:wrap;">';
    html += '<button onclick="copAddManualRow()" class="btn btn-sm btn-ghost" style="color:var(--info);">➕ VIN manual</button>';
    html += '<button onclick="copSortMesaByDate()" class="btn btn-sm btn-ghost" title="Ordena los VINes de la prueba más vieja a la más reciente">↕ Por fecha de prueba</button>';
    html += '<button onclick="copClearData()" class="btn btn-sm btn-ghost">Limpiar valores</button>';
    html += '<button onclick="copSaveJudgment()" class="btn btn-sm" style="background:var(--accent-cop);color:#fff;margin-left:auto;">💾 Guardar juicio</button>';
    html += '</div>';

    if (activeLimits.length === 0) {
        html += '<p class="label-title" style="text-align:center;padding: var(--space-xl);">Activa al menos un contaminante para introducir datos.</p>';
    } else {
        // [2.31.0] Un juicio guardado con ensayos que hoy no cuentan: se avisa, no se reescribe.
        html += _copJudgmentStaleNoteHTML(_copLatestJudgment(copState.familyKey), true);
        // [2.31.0] Ensayos aceptados de esta familia que no cuentan (se declaran).
        html += _copExcludedNoteHTML(copExcludedTests({ familyKey: copState.familyKey, allScopes: true }), 'el veredicto de esta familia');
        var _mesaEx = _copMesaExclusions(copState.familyKey);
        var _stale = (copState.vehicles || []).filter(function(v) { return v.staleAuto; });
        if (_stale.length) {
            html += '<div class="cop-note cop-note--warn">';
            html += '<div class="cop-note-title">↻ ' + _stale.length + ' VIN(es) con un valor distinto en el laboratorio</div>';
            html += 'La celda que ya tenía valor NO se sobrescribió: el laboratorio registró otro número para ' +
                    _copEsc(_stale.map(function(v) { return v.vin; }).join(', ')) +
                    '. Revisa cuál es el correcto y usa ↻ en la fila para traer el del laboratorio.';
            html += '</div>';
        }
        // [3.24.0] Qué es cada color: qué sale solo y dónde se teclea.
        html += _copMesaLegendHTML();
        var _ajenos = _copForeignVins();
        if (_ajenos.length) {
            html += '<div class="cop-note cop-note--warn" data-cop-foreign="' + _ajenos.length + '"><b>' + _ajenos.length + ' VIN(es) sin prueba en la plataforma:</b> ' + _copEsc(_ajenos.join(', ')) +
                    '. Se tecleó el resultado a mano, así que no hay cómo comprobar que corrieron con los datos de su COC. Si son del laboratorio, impórtalos con su prueba de VETS.</div>';
        }
        var _vehs = (typeof db !== 'undefined' && db.vehicles) ? db.vehicles : [];
        // Encabezado de límites por contaminante (columnas)
        html += '<div style="overflow-x:auto;">';
        html += '<table class="u-cards u-cards-grid" style="border-collapse:collapse;width:100%;min-width:520px;">';
        html += '<caption class="sr-only">VINes de la familia y su resultado por gas</caption>';
        html += '<thead><tr style="background:var(--bg);">';
        html += '<th scope="col" style="' + _copTh() + 'text-align:left;padding-left: var(--space-lg);">VIN</th>';
        html += '<th scope="col" style="' + _copTh() + 'text-align:left;" data-help="cop-mesa-date-help">Fecha de prueba</th>';
        activeLimits.forEach(function(p) {
            html += '<th scope="col" style="' + _copTh() + '">' + p.label +
                    '<br><span style="font-size: var(--fs-xs);font-weight:400;color:var(--muted);text-transform:none;">L=' + copFmtLimit(p.limit, p.isPn) + ' ' + p.unit + '</span></th>';
        });
        html += '<th scope="col" style="' + _copTh() + '"><span class="sr-only">Acciones</span></th>';
        html += '</tr></thead><tbody>';

        // Una fila por VIN
        copState.vehicles.forEach(function(v) {
            var _exTxt = v.vin ? _mesaEx[_copVinKey(v.vin)] : '';
            html += '<tr' + (_exTxt ? ' class="cop-row--excluded" title="No cuenta para CoP: ' + _copEsc(_exTxt) + '"' : '') + '>';
            html += '<td style="' + _copTd() + 'text-align:left;padding-left: var(--space-md);">';
            if (_exTxt) html += '<div class="cop-row-excluded-why">⊘ No cuenta: ' + _copEsc(_exTxt) + '</div>';
            var _auto = v.source === 'auto';
            html += '<input type="text" aria-label="VIN" value="' + _copEsc(v.vin || '') + '" data-vid="' + v.id + '" ' +
                    'oninput="copSetVin(this)" placeholder="Ej.: KNAE2E…" ' +
                    'title="' + (_auto ? 'Viene de un vehículo probado de esta familia' : 'VIN tecleado a mano') + '" ' +
                    'class="cop-in cop-in--vin ' + (_auto ? 'cop-in--lab' : (v.vin ? 'cop-in--manual' : 'cop-in--todo')) + '" />';
            html += '</td>';
            html += '<td style="' + _copTd() + 'text-align:left;white-space:nowrap;">' + _copMesaDateCellHTML(v, copMesaRowDate(v, copState.familyKey, _vehs)) + '</td>';
            activeLimits.forEach(function(p) {
                var _val = v.values[p.id] !== undefined ? v.values[p.id] : '';
                var _cls = _val === '' ? 'cop-in--todo' : (_auto && !v.staleAuto ? 'cop-in--lab' : 'cop-in--manual');
                html += '<td style="' + _copTd() + 'padding: var(--space-sm) var(--space-sm);">';
                html += '<input type="number" step="any" inputmode="decimal" placeholder="Ej.: 0.12" aria-label="' + _copEsc(p.label) + ' (' + _copEsc(p.unit) + ') — VIN ' + _copEsc(v.vin || '(sin VIN)') + '" ';
                html += 'value="' + _val + '" ';
                html += 'data-vid="' + v.id + '" data-pid="' + p.id + '" ';
                html += 'oninput="copHandleInput(this)" ';
                html += 'title="' + (_cls === 'cop-in--lab' ? 'Resultado aprobado en el laboratorio' : _cls === 'cop-in--todo' ? 'Teclea el resultado en ' + _copEsc(p.unit) : 'Valor tecleado a mano') + '" ';
                html += 'class="cop-in cop-in--num ' + _cls + '" />';
                html += '</td>';
            });
            html += '<td style="' + _copTd() + 'padding: var(--space-xs);white-space:nowrap;">';
            if (v.staleAuto) {
                // El laboratorio tiene otro valor para este VIN. Se AVISA, no se pisa:
                // reescribir en silencio un número sobre el que ya se emitió un juicio
                // es exactamente el hallazgo que este módulo existe para evitar.
                html += '<button onclick="copAcceptLabValues(' + v.id + ')" class="btn btn-sm btn-ghost" ' +
                        'title="El laboratorio tiene otro valor para este VIN — traerlo" ' +
                        'style="padding: var(--space-2xs) var(--space-sm);color:var(--warn-text);">↻</button>';
            }
            html += '<button onclick="copRemoveRow(' + v.id + ')" class="btn btn-sm btn-ghost" title="Quitar VIN" style="padding: var(--space-2xs) var(--space-sm);">✕</button></td>';
            html += '</tr>';
        });

        html += '</tbody></table>';
        html += '</div>'; // overflow-x
        html += '<p class="cop-guide">El veredicto se recalcula en vivo mientras tecleas. Hacen falta <b>3 VINes o más con valor</b> en cada contaminante. ' +
                'Las unidades son las del encabezado de cada columna.</p>';
    }
    html += '</div>'; // data card

    // ── Análisis estadístico + decisión global ────────────────────────────────
    html += '<div id="cop-stats-section">' + copBuildStatsHTML() + '</div>';

    // ── [3.15.0] La regla y los DF de la norma (antes: tabla A(n)/B(n) de R83) ─────
    html += '<div class="card" style="margin-bottom: var(--space-lg);">';
    html += '<div style="display:flex;align-items:center;cursor:pointer;" onclick="copToggleTable()">';
    html += '<span style="font-size:var(--font-base);font-weight:var(--weight-bold);color:var(--text);flex:1;">' +
            '📊 Regla de la norma y DF asignados</span>';
    html += '<span id="cop-cv-chevron" style="color:var(--muted);font-size:14px;">' +
            (copState.showTable ? '▾' : '▸') + '</span>';
    html += '</div>';
    html += '<div id="cop-cv-table-body" style="' + (copState.showTable ? '' : 'display:none;') + 'margin-top: var(--space-lg);overflow-x:auto;">';
    html += '<p style="font-size:var(--fs-sm);line-height:1.6;margin:0 0 var(--space-md);">UN R154 §2.1.1 (el método del formato de HQ): ' +
            'EM = medido × DF + KI; Xtests = promedio de EM; VAR = varianza (n − 1); A = ' + COP_GAS_A + '. ' +
            'Pasa si Xtests &lt; A·L − VAR/L; falla si Xtests &gt; A·L − ((n − 3)/13)·VAR/L; en medio, otra medición. ' +
            'A n = ' + COP_GAS_NMAX + ' las dos cotas coinciden. El DF solo entra a este juicio: en Liberación cada prueba se compara con su valor medido.</p>';
    html += '<table style="border-collapse:collapse;min-width:200px;"><thead><tr style="background:var(--bg);">';
    ['Gas', 'DF', 'KI'].forEach(function(h) { html += '<th style="' + _copTh() + 'min-width:70px;">' + h + '</th>'; });
    html += '</tr></thead><tbody>';
    copGetActiveLimits().forEach(function(p) {
        var d = copGasDf(p.id, copState.fuelType);
        html += '<tr><td style="' + _copTd() + '">' + _copEsc(p.label) + '</td><td style="' + _copTd() + '">' + d.df.toFixed(1) +
                (d.assigned ? '' : ' <small style="color:var(--muted);">(sin DF asignado)</small>') + '</td><td style="' + _copTd() + '">' + d.ki + '</td></tr>';
    });
    html += '</tbody></table>';
    html += '</div>'; // table body
    html += '</div>'; // cv card

    // ── Juicios guardados ──────────────────────────────────────────────────────
    if (copState.saved && copState.saved.length) {
        html += '<div class="card" style="margin-bottom: var(--space-lg);">';
        html += '<div class="card-title" style="border-bottom-color:var(--accent-cop);display:flex;align-items:center;gap: var(--space-sm);flex-wrap:wrap;"><span>💾 Juicios guardados (' + copState.saved.length + ')</span>' +
                (typeof copMasterImportOpen === 'function' ? '<button type="button" class="btn btn-sm btn-ghost" style="margin-left:auto;font-size: var(--fs-sm);" onclick="copMasterImportOpen()" title="PM/PN, ficha del ICMS y EvC/FCF desde el COP Master del laboratorio">📥 COP Master</button>' : '') + '</div>';
        copState.saved.forEach(function(r) {
            var decTxt = r.decision === 'PASS' ? 'CONCORDANTE' : r.decision === 'FAIL' ? 'NO CONCORDANTE' : r.decision === 'CONTINUE' ? 'INCOMPLETO' : r.decision;
            html += '<div style="display:flex;gap: var(--space-sm);align-items:center;flex-wrap:wrap;padding:6px 0;border-bottom:1px solid var(--border);">';
            html += '<span style="font-size: var(--fs-xs);color:var(--muted);min-width:74px;">' + new Date(r.date).toLocaleDateString('es-MX') + '</span>';
            html += '<span style="flex:1;min-width:160px;font-size: var(--fs-sm);color:var(--text);">' + _copEsc(r.familyLabel || '(sin familia)') + ' · ' + r.fuelType + ' · ' + r.regulation + '</span>';
            html += '<span class="' + _copDecClass(r.decision) + '" style="padding: var(--space-2xs) var(--space-md);border-radius:var(--radius-sm);font-size: var(--fs-sm);font-weight:700;">' + decTxt + '</span>';
            html += '<button onclick="copLoadJudgment(\'' + r.id + '\')" class="btn btn-sm btn-ghost" style="font-size: var(--fs-sm);">Cargar</button>';
            // [3.15.0] La hoja de evaluación estadística de corporativo, con un clic.
            if (typeof copHqXlsxExport === 'function' && !r.evidencePurged) {
                html += '<button onclick="copHqXlsxExport(\'' + r.id + '\')" class="btn btn-sm btn-ghost" style="font-size: var(--fs-sm);" title="Descargar la hoja de evaluación estadística de HQ llena con este juicio">📤 Excel HQ</button>';
            }
            html += '<button onclick="copDeleteJudgment(\'' + r.id + '\')" class="btn btn-sm btn-ghost" style="font-size: var(--fs-sm);" title="Borrar">✕</button>';
            html += '</div>';
        });
        html += '</div>';
    }

    // ── CO₂ vs target declarado (v17.14) ──────────────────────────────────────
    html += _copBuildCo2HTML();

    // ── Disclaimer regulatorio ─────────────────────────────────────────────────
    html += '<div class="cop-note cop-note--warn">';
    html += '<div class="cop-note-title">⚠ Advertencia regulatoria</div>';
    html += '<p style="font-size:var(--fs-sm);line-height:1.7;margin:0;">' +
            'El juicio sigue UN R154 §2.1.1 con los DF asignados (R83 / R154), igual que el formato de HQ. ' +
            'Verificar contra el texto oficial del reglamento antes de su uso en homologación real. ' +
            'Los límites aplicados corresponden a ' + _copEsc(copScope().regulations.join(' / ')) +
            ', que comparten los mismos valores de Tipo 1; el validador avisa arriba si el perfil de la ' +
            'norma de una familia no coincide con el límite aplicado. ' +
            'La decisión es independiente por contaminante: la familia se declara NO CONCORDANTE si ' +
            'cualquier contaminante lo es.' +
            '</p>';
    html += '</div>';

    return html;
}

// ═══════════════════════════════════════════════════════════════════════════════
// CONTROL SPC — Carta I-MR por familia × gas (adaptado del tablero VETS del
// laboratorio hermano). Serie = valores FINALES verificados por vehículo liberado
// (gasResults.aprobador, fallback liberador), ordenados por fecha de captura.
// σ estimada del rango móvil (MR̄/1.128); reglas de alarma Nelson R1/R2/R3;
// Cpk = (Límite − media)/(3σ) con n≥8. CO2 se grafica para vigilancia pero no alarma.
// ═══════════════════════════════════════════════════════════════════════════════
var COP_SPC_MIN = 4;      // n mínimo para límites de control y alarmas
var COP_SPC_RELIABLE = 8; // n para límites confiables y Cpk
var COP_SPC_RULES = { R1: 'Fuera de ±3σ', R2: 'Corrimiento (8 de un lado)', R3: 'Tendencia (6 en fila)' };

function _copSpcDate(v) {
    var td = v && v.testData, gr = td && td.gasResults;
    if (!gr) return '';
    // [3.24.0] Orden de PRUEBA, de verdad: el día de la prueba (testDatetime, o el del formato
    // simple), como el calendario (2.32.0). Antes solo el histórico lo usaba y el resto tomaba
    // el día en que el aprobador capturó: una prueba del martes aprobada el jueves salía el
    // jueves en la mesa, la carta I-MR y la secuencia de CO₂.
    if (td.testDatetime) return String(td.testDatetime);
    if (td.simple && td.simple.datetime) return String(td.simple.datetime);
    // Sin fecha de prueba (registros viejos): el día de captura, y se marca como aproximado.
    var rec = (gr.aprobador && gr.aprobador.values) ? gr.aprobador
            : (gr.liberador && gr.liberador.values) ? gr.liberador : null;
    return (rec && rec.capturedAt) || '';
}

/**
 * [3.24.0] LA fecha de prueba de un ensayo del CoP → {date: 'AAAA-MM-DD' | '', approx}.
 * `approx` = la prueba no trae fecha y se tomó el día en que se capturaron los resultados.
 */
function copTestDate(v) {
    var td = (v && v.testData) || {};
    var real = String(td.testDatetime || (td.simple && td.simple.datetime) || '').slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(real)) return { date: real, approx: false };
    var d = String(_copSpcDate(v) || '').slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(d) ? { date: d, approx: true } : { date: '', approx: false };
}

/**
 * [3.24.0] LA fecha de prueba de una fila de la mesa → {date, source: 'lab'|'manual'|'',
 * approx, vehicleId}. Si el VIN es del laboratorio, sale de SU prueba (la que cuenta, o la
 * más reciente de la familia) y no se teclea. Solo un VIN que el laboratorio no tiene usa la
 * fecha que se capturó en la fila (`row.testDate`).
 */
function copMesaRowDate(row, key, vehicles) {
    if (!row) return { date: '', source: '', approx: false, vehicleId: null };
    vehicles = vehicles || ((typeof db !== 'undefined' && db.vehicles) ? db.vehicles : []);
    if (row.vin) {
        var veh = _copVinBestTest(row.vin, key, vehicles);
        if (!veh) {
            var mine = _copVinTests(row.vin, key, vehicles).filter(function(v) { return copTestDate(v).date; });
            mine.sort(function(a, b) { var da = _copSpcDate(a), dbb = _copSpcDate(b); return da < dbb ? -1 : da > dbb ? 1 : 0; });
            veh = mine.length ? mine[mine.length - 1] : null;
        }
        if (veh) {
            var d = copTestDate(veh);
            if (d.date) return { date: d.date, source: 'lab', approx: d.approx, vehicleId: veh.id };
        }
    }
    var m = String(row.testDate || '');
    return /^\d{4}-\d{2}-\d{2}$/.test(m) ? { date: m, source: 'manual', approx: false, vehicleId: null }
                                         : { date: '', source: '', approx: false, vehicleId: null };
}

function _copSpcFmt(v, dec) {
    if (v === null || v === undefined || isNaN(v)) return '—';
    if (dec !== undefined) return Number(v).toFixed(dec);
    var a = Math.abs(v);
    return Number(v).toFixed(a >= 100 ? 1 : a >= 1 ? 2 : 4);
}

// Familias con datos: agrupa db.vehicles con gases finales por copVehicleFamilyKey.
// Excluye familias con Modelo/Motor/Regulación vacíos (equivale a excluir OTHER/(sin dato)).
//
// v19.0 — `opts.allScopes`: el SPC es control de PROCESO, no juicio de conformidad, y
// sirve igual en familias fuera del alcance CoP (detecta deriva antes de rebasar un
// límite). Por eso `copSpcScanAlarms()` sigue barriendo TODO — quitarle al Panel las
// alarmas de las 31 configuraciones EURO-5 de MEXICO sería perder una red de seguridad
// sin que nadie lo pidiera. La UI del CoP sí filtra por alcance salvo que se destilde.
// Cada familia trae `inScope` para que la pantalla pueda etiquetarlas.
function copSpcFamilies(opts) {
    var allScopes = !!(opts && opts.allScopes);
    var vehicles = (typeof db !== 'undefined' && db.vehicles) ? db.vehicles : [];
    var fams = {};
    vehicles.forEach(function(v) {
        var values = _copFinalGasValues(v);
        if (!values) return;
        // [2.31.0] Un ensayo aceptado pero inválido para CoP (IWR) tampoco entra a la
        // carta: no es una medición válida del proceso. Se declara con copExcludedTests.
        if (!copTestUsable(v).usable) return;
        var cfg = v.config || {};
        var mod = cfg['Modelo'], eng = cfg['ENGINE CAPACITY'], reg = cfg['EMISSION REGULATION'];
        if (!mod || !eng || !reg) return;
        var scope = copInScope(v);
        if (!allScopes && !scope.ok) return;
        var key = copVehicleFamilyKey(v);
        if (!fams[key]) {
            var _ep = cfg['ENVIRONMENT PACKAGE'], _epk = cfg['ENGINE PACKAGE'], _bd = cfg['BODY TYPE'];
            fams[key] = {
                key: key,
                // v20.8: mismo formato de nombre que copFamilies — tren motriz y carrocería incluidos
                label: [mod, eng, cfg['TRANSMISSION'], cfg['MODEL YEAR (VIN)'], reg,
                        (_ep && _ep !== '0') ? _ep : '', (_epk && _epk !== '0') ? _epk : '',
                        (_bd && _bd !== '0') ? _bd : ''].filter(Boolean).join(' · '),
                regName: (typeof _libGetVehicleRegulation === 'function') ? _libGetVehicleRegulation(v) : reg,
                region: cfg['REGION'] || '',
                emissionReg: reg,
                inScope: scope.ok,
                scopeReason: scope.reason,
                tests: []
            };
        }
        fams[key].tests.push({ id: v.id, vin: v.vin || '(sin VIN)', date: _copSpcDate(v), values: values });
    });
    return Object.keys(fams).map(function(k) {
        var f = fams[k];
        f.tests.sort(function(a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
        f.n = f.tests.length;
        return f;
    }).sort(function(a, b) { return (b.n - a.n) || (a.label < b.label ? -1 : 1); });
}

// Gases de la familia según su perfil de regulación: [{field,label,unit,limit}]
function copSpcGases(fam) {
    if (!fam) return [];
    var prof = (typeof getRegulationProfile === 'function') ? getRegulationProfile(fam.regName) : null;
    // Campos presentes en los datos
    var fields = {};
    fam.tests.forEach(function(t) { Object.keys(t.values || {}).forEach(function(f) { fields[f] = true; }); });
    if (prof && prof.gases && prof.gases.length) {
        // [2.2.0] Un perfil que cambió de gases (SULEV 30 → NMOG+NOx) no debe esconder
        // la serie histórica de los campos anteriores: se agregan sin límite.
        var extra = Object.keys(fields).filter(function(f) { return !prof.gases.some(function(g) { return g.field === f; }); });
        return prof.gases.concat(extra.map(function(f) { return { field: f, label: f, unit: '', limit: null }; }));
    }
    // Fallback: campos presentes en los datos, sin límite conocido
    return Object.keys(fields).map(function(f) { return { field: f, label: f, unit: '', limit: null }; });
}

// Serie temporal de un gas en una familia: [{vin,date,v}]
function copSpcSeries(fam, gasField) {
    var pts = [];
    (fam ? fam.tests : []).forEach(function(t) {
        var v = _copNum(t.values[gasField]);
        if (v !== null) pts.push({ vin: t.vin, date: t.date, v: v });
    });
    return pts;
}

// Estadística I-MR: media, MR̄, σ=MR̄/1.128, UCL/LCL=media±3σ, MR-UCL=3.267·MR̄, Cpk.
function copSpcStats(vals, limit) {
    var n = vals.length;
    if (!n) return null;
    var mean = vals.reduce(function(a, b) { return a + b; }, 0) / n;
    var mrs = [];
    for (var i = 1; i < n; i++) mrs.push(Math.abs(vals[i] - vals[i - 1]));
    var mrbar = mrs.length ? mrs.reduce(function(a, b) { return a + b; }, 0) / mrs.length : 0;
    var sigma = mrbar / 1.128;
    var lim = (limit !== null && limit !== undefined) ? limit : null;
    var cpk = (sigma > 0 && lim !== null) ? (lim - mean) / (3 * sigma) : null;
    return {
        n: n, mean: mean, sigma: sigma, mrbar: mrbar,
        ucl: mean + 3 * sigma, lcl: Math.max(0, mean - 3 * sigma), lclRaw: mean - 3 * sigma,
        mrucl: 3.267 * mrbar, lim: lim, cpk: cpk, vals: vals, mrs: mrs
    };
}

// Reglas de Nelson: R1 punto fuera de ±3σ · R2 8 seguidos del mismo lado ·
// R3 6 en fila monótonos. Devuelve array de arrays de códigos por punto.
function copSpcFlags(st) {
    var v = st.vals;
    var fl = v.map(function() { return []; });
    if (st.sigma > 0 && st.n >= COP_SPC_MIN) {
        v.forEach(function(x, i) { if (x > st.ucl || x < st.lclRaw) fl[i].push('R1'); });
        var run = 0, side = 0, i, j, s;
        for (i = 0; i < v.length; i++) {
            s = v[i] > st.mean ? 1 : (v[i] < st.mean ? -1 : 0);
            if (s !== 0 && s === side) run++; else { run = s !== 0 ? 1 : 0; side = s; }
            if (run >= 8) for (j = i - 7; j <= i; j++) fl[j].push('R2');
        }
        var inc = 1, dec = 1;
        for (i = 1; i < v.length; i++) {
            inc = v[i] > v[i - 1] ? inc + 1 : 1;
            dec = v[i] < v[i - 1] ? dec + 1 : 1;
            if (inc >= 6) for (j = i - 5; j <= i; j++) fl[j].push('R3');
            if (dec >= 6) for (j = i - 5; j <= i; j++) fl[j].push('R3');
        }
    }
    return fl;
}

// Escaneo de alarmas en todas las familias con n≥4 (gases ≠ CO2). Lo consume
// también el Panel (alertas del laboratorio).
//
// v19.0 — barre TODAS las familias a propósito, también las de fuera del alcance CoP:
// el SPC vigila el proceso del laboratorio, no la conformidad, y acotarlo al alcance
// apagaría en silencio la detección de deriva de las familias que más se prueban.
// Cada alarma trae `inScope` para que la UI del CoP las separe. La firma no cambia:
// pnGetActiveAlerts la consume con guarda `typeof`.
function copSpcScanAlarms() {
    var out = [];
    copSpcFamilies({ allScopes: true }).filter(function(f) { return f.n >= COP_SPC_MIN; }).forEach(function(f) {
        copSpcGases(f).forEach(function(g) {
            if (g.field === 'CO2') return;
            var pts = copSpcSeries(f, g.field);
            var st = copSpcStats(pts.map(function(p) { return p.v; }), g.limit);
            if (!st || st.n < COP_SPC_MIN) return;
            var fl = copSpcFlags(st);
            var idx = [];
            fl.forEach(function(a, i) { if (a.length) idx.push(i); });
            if (idx.length) {
                var last = idx[idx.length - 1];
                out.push({
                    famKey: f.key, famLabel: f.label, gas: g.field, gasLabel: g.label,
                    rule: fl[last][0], val: pts[last].v, date: pts[last].date, unit: g.unit || '',
                    inScope: !!f.inScope
                });
            }
        });
    });
    return out;
}

// ═══════════════════════════════════════════════════════════════════════════════
// [3.25.0] CARTA DE CONTROL DE LOS VEHÍCULOS MASTER — la deriva de la CELDA
//
// Un Master (db.siteMasters, 3.17.0) es el mismo vehículo probado una y otra vez. Si sus
// resultados se mueven, lo que cambió es la celda (analizador, dinamómetro, procedimiento),
// no el producto. La carta de familias vigila el producto; ésta vigila el laboratorio.
// Misma matemática (copSpcStats / copSpcFlags / Nelson); cambia QUÉ se agrupa: todas las
// pruebas APROBADAS del VIN del Master que sirven (copTestUsable), con los gases del
// formato simple (testData.simple.master, capturados en Operación) o, si la prueba fue de
// emisiones, los finales de siempre. Aquí el CO₂ SÍ alarma: es el indicador clásico de
// correlación (combustible y carga del dinamómetro).
// ═══════════════════════════════════════════════════════════════════════════════

/** Valores de gases de una prueba de un Master, o null si no cuenta. */
function copMasterTestValues(v) {
    if (!v || !copResultApproved(v) || !copTestUsable(v).usable) return null;
    var m = v.testData && v.testData.simple && v.testData.simple.master;
    if (m && m.values && Object.keys(m.values).some(function(k) { return _copNum(m.values[k]) !== null; })) return m.values;
    return _copRawGasValues(v);
}

/** Fecha de la prueba de un Master (formato simple o emisiones). */
function _copMasterTestDate(v) {
    var td = (v && v.testData) || {};
    return String(td.testDatetime || (td.simple && td.simple.datetime) || _copSpcDate(v) || '');
}

/**
 * Una "familia" de la carta por cada Master vivo: {key:'MASTER:<id>', masterId, master:true,
 * label, regName, region, tests:[{vin, date, values, vehicleId}], n}. opts: {masters, vehicles}.
 */
function copMasterFamilies(opts) {
    opts = opts || {};
    var masters = opts.masters || ((typeof db !== 'undefined' && db && db.siteMasters) || []);
    var vehicles = opts.vehicles || ((typeof db !== 'undefined' && db && db.vehicles) || []);
    return masters.filter(function(m) { return m && !m.deleted && m.vin; }).map(function(m) {
        var vk = _copVinKey(m.vin), regName = '', region = '';
        var tests = [];
        vehicles.forEach(function(v) {
            if (!v || _copVinKey(v.vin) !== vk) return;
            var vals = copMasterTestValues(v);
            if (!vals) return;
            var sm = v.testData && v.testData.simple && v.testData.simple.master;
            regName = (sm && sm.profile && sm.profile.name) ||
                      ((typeof _libGetVehicleRegulation === 'function') ? _libGetVehicleRegulation(v) : '') || regName;
            region = ((v.config || {})['REGION']) || region;
            tests.push({ vin: v.vin, date: _copMasterTestDate(v), values: vals, vehicleId: v.id });
        });
        tests.sort(function(a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
        var tail = String(m.vin).slice(-6);
        return { key: 'MASTER:' + m.id, masterId: m.id, master: true, inScope: true,
                 label: '🎯 ' + (m.name || 'Master') + ' · …' + tail, regName: regName, region: region,
                 tests: tests, n: tests.length };
    }).sort(function(a, b) { return (b.n - a.n) || (a.label < b.label ? -1 : 1); });
}

/** Alarmas Nelson de las cartas de los Master (CO₂ incluido). → [{famKey, famLabel, gas, gasLabel, rule, val, date, unit, master:true}] */
function copMasterScanAlarms(opts) {
    var out = [];
    copMasterFamilies(opts).filter(function(f) { return f.n >= COP_SPC_MIN; }).forEach(function(f) {
        copSpcGases(f).forEach(function(g) {
            var pts = copSpcSeries(f, g.field);
            var st = copSpcStats(pts.map(function(p) { return p.v; }), g.limit);
            if (!st || st.n < COP_SPC_MIN) return;
            var fl = copSpcFlags(st), idx = [];
            fl.forEach(function(a, i) { if (a.length) idx.push(i); });
            if (!idx.length) return;
            var last = idx[idx.length - 1];
            out.push({ famKey: f.key, famLabel: f.label, gas: g.field, gasLabel: g.label, rule: fl[last][0],
                       val: pts[last].v, date: pts[last].date, unit: g.unit || '', master: true, inScope: true });
        });
    });
    return out;
}

/** Cambia qué vigila la carta: 'familia' (producto) | 'master' (celda). */
function copSpcSetSource(src) {
    copState.spc.source = src === 'master' ? 'master' : 'familia';
    copPersist(); copRender();
}

/** Abre la carta de la celda (desde una alerta o el mapa). id opcional del Master. */
function copSpcOpenMaster(masterId) {
    if (typeof switchPlatform === 'function') switchPlatform('cop');
    copState.spc.source = 'master';
    if (masterId) copState.spc.masterKey = 'MASTER:' + masterId;
    copPersist();
    if (typeof copSetView === 'function') copSetView('spc'); else copRender();
}

// ═══════════════════════════════════════════════════════════════════════════════
// [3.25.0] AL APROBAR: ¿ESTE RESULTADO ES NORMAL PARA SU FAMILIA?
//
// La carta de control solo ve lo ya aprobado; nada en la aprobación decía "este NOx está
// muy fuera de lo normal para esta familia". Aquí cada gas se compara contra la media ± 3σ
// de los ensayos APROBADOS de su familia (la misma serie y la misma σ = MR̄/1.128 de la
// carta I-MR). Es un AVISO, nunca bloquea: atrapa una unidad equivocada (g/mi vs g/km),
// una bolsa mal leída o un cero de más antes de que entren al CoP. Lo que se vio queda
// congelado en gasResults.aprobador.familyCheck.
// ═══════════════════════════════════════════════════════════════════════════════
var COP_FAMCHECK_WARN_Z = 2;   // > 2σ: poco común
var COP_FAMCHECK_ALARM_Z = 3;  // > 3σ: atípico (fuera de los límites de control)

/**
 * Compara valores contra la historia de la familia. PURA.
 * history = [{values}] (orden de prueba) · values = {campo: número} · gases = [{field,label,unit,limit}]
 * → {n, rows:[{field,label,unit,value,n,mean,sigma,lo,hi,z,status}], atypical:[row], rare:[row]}
 *   status: 'normal' | 'raro' | 'atipico' | 'pocos' (n < COP_SPC_MIN) | 'sin-variacion'
 */
function copFamilyCheck(history, values, gases) {
    var rows = [], nMax = 0;
    (gases || []).forEach(function(g) {
        var x = _copNum(values && values[g.field]);
        if (x === null) return;
        var vals = [];
        (history || []).forEach(function(t) { var v = _copNum(t && t.values && t.values[g.field]); if (v !== null) vals.push(v); });
        nMax = Math.max(nMax, vals.length);
        var row = { field: g.field, label: g.label || g.field, unit: g.unit || '', value: x, n: vals.length };
        if (vals.length < COP_SPC_MIN) { row.status = 'pocos'; rows.push(row); return; }
        var st = copSpcStats(vals, null);
        row.mean = st.mean; row.sigma = st.sigma;
        if (!(st.sigma > 0)) { row.status = 'sin-variacion'; rows.push(row); return; }
        row.lo = Math.max(0, st.mean - COP_FAMCHECK_ALARM_Z * st.sigma);
        row.hi = st.mean + COP_FAMCHECK_ALARM_Z * st.sigma;
        row.z = (x - st.mean) / st.sigma;
        var az = Math.abs(row.z);
        row.status = az > COP_FAMCHECK_ALARM_Z ? 'atipico' : az > COP_FAMCHECK_WARN_Z ? 'raro' : 'normal';
        rows.push(row);
    });
    return { n: nMax, rows: rows,
             atypical: rows.filter(function(r) { return r.status === 'atipico'; }),
             rare: rows.filter(function(r) { return r.status === 'raro'; }) };
}

/** La historia (aprobada) de la familia de un vehículo y sus gases. → {fam, gases} | null */
function copFamilyHistoryFor(vehicle) {
    if (!vehicle) return null;
    var key = copVehicleFamilyKey(vehicle);
    var fam = copSpcFamilies({ allScopes: true }).filter(function(f) { return f.key === key; })[0] || null;
    var prof = (typeof _libGasProfileForVehicle === 'function') ? _libGasProfileForVehicle(vehicle) : null;
    var gases = (prof && prof.gases) || (fam ? copSpcGases(fam) : []);
    // La serie no incluye a este mismo vehículo (aún no está aprobado; y si lo estuviera, no
    // se compararía consigo mismo).
    var hist = fam ? fam.tests.filter(function(t) { return _copVinKey(t.vin) !== _copVinKey(vehicle.vin) || t.date !== _copSpcDate(vehicle); }) : [];
    return { fam: fam, famLabel: fam ? fam.label : '', history: hist, gases: gases };
}

/** Texto corto de un número para la tabla. */
function _copFcFmt(x) { return (typeof _copSpcFmt === 'function') ? _copSpcFmt(x) : String(x); }

/** Tarjeta "comparado con su familia". PURA (recibe el resultado de copFamilyCheck). */
function copFamilyCheckHTML(res, famLabel) {
    if (!res || !res.rows.length) return '';
    var esc = _copEsc;
    var chip = { normal: '<span class="fc-chip fc-ok">✓ normal</span>', raro: '<span class="fc-chip fc-warn">⚠ poco común</span>',
                 atipico: '<span class="fc-chip fc-bad">⚠ atípico</span>', pocos: '<span class="fc-chip fc-na">sin historia</span>',
                 'sin-variacion': '<span class="fc-chip fc-na">sin variación</span>' };
    var h = '<div class="fc-card' + (res.atypical.length ? ' fc-card--bad' : '') + '">';
    h += '<div class="fc-title" data-help="appr_family_check">📊 Comparado con su familia' + (res.n ? ' (' + res.n + ' ensayo' + (res.n === 1 ? '' : 's') + ' aprobado' + (res.n === 1 ? '' : 's') + ')' : '') + '</div>';
    if (famLabel) h += '<div class="u-muted-xs">' + esc(famLabel) + '</div>';
    if (res.n < COP_SPC_MIN) {
        h += '<p class="fc-text">Su familia tiene ' + res.n + ' ensayo(s) aprobado(s): hacen falta ' + COP_SPC_MIN + ' para saber qué es normal. No hay con qué comparar todavía.</p></div>';
        return h;
    }
    h += '<table class="fc-table"><thead><tr><th>Gas</th><th>Este</th><th>Normal en la familia</th><th></th></tr></thead><tbody>';
    res.rows.forEach(function(r) {
        var rango = (r.lo !== undefined) ? _copFcFmt(r.lo) + ' – ' + _copFcFmt(r.hi) : (r.mean !== undefined ? '≈ ' + _copFcFmt(r.mean) : '—');
        h += '<tr class="fc-row fc-row--' + r.status + '"><td>' + esc(r.label) + '</td><td><b>' + _copFcFmt(r.value) + '</b> ' + esc(r.unit) + '</td>' +
             '<td>' + rango + (r.mean !== undefined ? ' <span class="u-muted-xs">(media ' + _copFcFmt(r.mean) + ')</span>' : '') + '</td><td>' + (chip[r.status] || '') + '</td></tr>';
    });
    h += '</tbody></table>';
    if (res.atypical.length) {
        h += '<p class="fc-text"><b>' + res.atypical.map(function(r) { return esc(r.label); }).join(', ') + '</b> está muy fuera de lo normal para esta familia (más de 3σ). ' +
             'Antes de aprobar revisa la unidad (g/mi contra g/km), la bolsa y que no sobre ni falte un cero. <b>No bloquea</b>: si el valor es real, apruébalo y quedará anotado.</p>';
    } else if (res.rare.length) {
        h += '<p class="fc-text">' + res.rare.map(function(r) { return esc(r.label); }).join(', ') + ' está en la orilla de lo normal (más de 2σ). Vale la pena una segunda mirada.</p>';
    } else {
        h += '<p class="fc-text">Todo dentro de lo normal para su familia.</p>';
    }
    return h + '</div>';
}

/** Lo que se congela en el registro de aprobación (sin claves undefined). PURA. */
function copFamilyCheckRecord(res, nowIso) {
    if (!res || res.n < COP_SPC_MIN) return null;
    var pick = function(r) { return { field: r.field, label: r.label, value: r.value, mean: r.mean, sigma: r.sigma, z: Math.round(r.z * 100) / 100 }; };
    return { n: res.n, at: nowIso, atypical: res.atypical.map(pick), rare: res.rare.map(pick) };
}

// ─── SPC: manejadores ─────────────────────────────────────────────────────────
function copSpcSelectFamily(key) {
    // [3.25.0] La carta de la celda recuerda su propio Master elegido.
    if (String(key).indexOf('MASTER:') === 0) copState.spc.masterKey = key; else copState.spc.familyKey = key;
    copPersist(); copRender();
}
function copSpcSelectGas(f) { copState.spc.gas = f; copPersist(); copRender(); }
function copSpcToggle(opt, el) { copState.spc[opt] = !!(el && el.checked); copPersist(); copRender(); }
function copSpcGotoAlarm(famKey, gas) {
    if (String(famKey).indexOf('MASTER:') === 0) { copState.spc.source = 'master'; copState.spc.masterKey = famKey; }   // [3.25.0]
    else { copState.spc.source = 'familia'; copState.spc.familyKey = famKey; }
    copState.spc.gas = gas;
    copPersist();
    copRender();
    var chart = document.getElementById('cop-spc-ichart-wrapper');
    if (chart && chart.scrollIntoView) chart.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

// Resuelve familia y gas seleccionados (con defaults sensatos).
function _copSpcSelection() {
    // [3.25.0] Producto (familias) o celda (vehículos Master): misma carta, otras series.
    var master = copState.spc.source === 'master';
    var fams = master ? copMasterFamilies() : copSpcFamilies();
    if (!fams.length) return { fams: fams, fam: null, gases: [], gas: null, master: master };
    var want = master ? copState.spc.masterKey : copState.spc.familyKey;
    var fam = fams.find(function(f) { return f.key === want; }) || fams[0];
    var gases = copSpcGases(fam);
    var gas = gases.find(function(g) { return g.field === copState.spc.gas; }) || gases[0] || null;
    return { fams: fams, fam: fam, gases: gases, gas: gas, master: master };
}

// ─── SPC: HTML ────────────────────────────────────────────────────────────────
function copBuildSpcHTML() {
    var sel = _copSpcSelection();
    var html = '';

    // Panel de alarmas (retráctil)
    // [3.25.0] Las alarmas de la celda (Master) van en la misma lista, marcadas.
    var alarms = copSpcScanAlarms().concat(copMasterScanAlarms());
    html += '<details class="card" style="margin-bottom: var(--space-lg);" ' + (alarms.length ? 'open' : '') + '>';
    html += '<summary data-help="cop-spc-alarms-help" style="cursor:pointer;display:flex;align-items:center;gap: var(--space-md);font-weight:var(--weight-bold);color:var(--text);">' +
            '🚨 Alarmas de control de proceso ' +
            '<span class="badge ' + (alarms.length ? 'badge-danger' : 'badge-success') + '" style="padding: var(--space-2xs) var(--space-md);border-radius:var(--radius-sm);font-size: var(--fs-sm);">' +
            (alarms.length ? alarms.length + ' alarma(s)' : 'sin alarmas') + '</span></summary>';
    html += '<div style="margin-top: var(--space-md);">';
    if (!alarms.length) {
        html += '<p class="label-title" style="margin:0;">Las familias con datos suficientes (n≥' + COP_SPC_MIN + ') están bajo control estadístico.</p>';
    } else {
        alarms.forEach(function(a) {
            html += '<div onclick="copSpcGotoAlarm(\'' + _copEsc(a.famKey).replace(/'/g, '&#39;') + '\',\'' + _copEsc(a.gas) + '\')" ' +
                    'role="button" tabindex="0" aria-label="Ver carta de ' + _copEsc(a.gasLabel) + ' de ' + _copEsc(a.famLabel) + '" ' +
                    'style="display:flex;gap: var(--space-md);align-items:center;flex-wrap:wrap;padding: var(--space-sm) var(--space-md);margin-bottom: var(--space-sm);cursor:pointer;' +
                    'border:1px solid rgba(239,68,68,0.35);border-radius:var(--radius-sm);background:rgba(239,68,68,0.05);">';
            html += '<span class="badge badge-danger" style="padding: var(--space-2xs) var(--space-sm);border-radius:var(--radius-sm);font-size: var(--fs-sm);font-weight:800;">' + a.rule + '</span>';
            if (a.master) html += '<span class="cop-spc-cell-tag" title="Vehículo Master: si se mueve, lo que cambió es la celda">🎯 Celda</span>';
            html += '<b style="font-size:12px;">' + _copEsc(a.gasLabel) + '</b>';
            html += '<span style="font-size:12px;color:var(--text);">' + _copEsc(a.famLabel) + '</span>';
            html += '<span style="margin-left:auto;font-size: var(--fs-sm);color:var(--muted);">' + COP_SPC_RULES[a.rule] +
                    ' · último ' + _copSpcFmt(a.val) + ' ' + _copEsc(a.unit) + (a.date ? ' · ' + a.date.slice(0, 10) : '') + '</span>';
            html += '</div>';
        });
    }
    html += '</div></details>';

    // Selección familia + gas + toggles
    html += '<div class="card" style="margin-bottom: var(--space-lg);">';
    html += sel.master
        ? '<div class="card-title" data-help="cop-spc-master-help" style="border-bottom-color:var(--accent-cop);">🎯 Carta de control de la celda (vehículos Master)</div>'
        : '<div class="card-title" data-help="cop-spc-help" style="border-bottom-color:var(--accent-cop);">📈 Carta de control I-MR por familia × gas</div>';
    // [3.25.0] Qué se vigila: el producto (familias) o la celda (el mismo vehículo una y otra vez).
    html += '<div class="cop-spc-source" role="group" aria-label="Qué vigilar">' +
        '<button type="button" class="cop-spc-src' + (sel.master ? '' : ' is-on') + '" aria-pressed="' + !sel.master + '" onclick="copSpcSetSource(\'familia\')">📈 Producto (familias)</button>' +
        '<button type="button" class="cop-spc-src' + (sel.master ? ' is-on' : '') + '" aria-pressed="' + sel.master + '" onclick="copSpcSetSource(\'master\')">🎯 Celda (vehículos Master)</button>' +
        '</div>';
    if (sel.master) {
        html += '<p class="cop-guide">El Master es el mismo vehículo probado una y otra vez: si sus resultados se mueven, lo que cambió es la ' +
                '<b>celda</b> (analizador, dinamómetro, procedimiento), no el producto. Una alarma aquí pide revisar el equipo antes de seguir probando. ' +
                'Aquí el CO₂ también alarma.</p>';
    }
    if (!sel.fams.length && sel.master) {
        html += '<p class="label-title" style="margin:0;color:var(--warning);">No hay vehículos Master dados de alta. Se agregan en el mapa del laboratorio ' +
                '(Pruebas → Consumibles → 🗺️ Mapa → Laboratorio, estacionamiento de afuera).</p></div>';
        return html;
    }
    if (!sel.fams.length) {
        html += '<p class="label-title" style="margin:0;color:var(--warning);">Aún no hay vehículos liberados con gases capturados. ' +
                'Conforme se aprueben liberaciones con valores por gas, las familias aparecerán aquí. ' +
                '<button onclick="switchPlatform(\'cop15\');setTimeout(function(){var t=document.querySelector(\'.tab[data-tab=liberacion]\');if(t)t.click();},150);" class="btn btn-sm btn-ghost" style="font-size: var(--fs-sm);margin-left: var(--space-sm);">🔬 Ir a Liberación →</button></p>';
        html += '</div>';
        return html;
    }
    html += '<div style="display:flex;gap: var(--space-lg);flex-wrap:wrap;align-items:flex-end;margin-bottom: var(--space-md);">';
    html += '<div style="flex:1;min-width:260px;"><p class="label-title" style="margin-bottom: var(--space-sm);">' + (sel.master ? 'Vehículo Master' : 'Familia') + ' (' + sel.fams.length + ')</p>';
    html += '<select aria-label="' + (sel.master ? 'Vehículo Master' : 'Familia') + ' para Control SPC" onchange="copSpcSelectFamily(this.value)" style="width:100%;padding: var(--space-sm) var(--space-md);font-size:12px;border:1px solid var(--border);border-radius:var(--radius-sm);background:var(--bg);color:var(--text);">';
    sel.fams.forEach(function(f) {
        html += '<option value="' + _copEsc(f.key) + '" ' + (sel.fam && f.key === sel.fam.key ? 'selected' : '') + '>' +
                _copEsc(f.label) + ' (' + f.n + ' ensayo' + (f.n === 1 ? '' : 's') + ')</option>';
    });
    html += '</select></div>';
    html += '<div><p class="label-title" style="margin-bottom: var(--space-sm);">Gas</p><div style="display:flex;gap: var(--space-sm);flex-wrap:wrap;">';
    sel.gases.forEach(function(g) {
        var active = sel.gas && g.field === sel.gas.field;
        html += '<button onclick="copSpcSelectGas(\'' + _copEsc(g.field) + '\')" class="btn btn-sm ' + (active ? '' : 'btn-ghost') + '" ' +
                (active ? 'style="background:var(--accent-cop);color:#fff;"' : '') + '>' + _copEsc(g.label) + '</button>';
    });
    html += '</div></div>';
    html += '</div>';

    var hasLimit = !!(sel.gas && sel.gas.limit !== null && sel.gas.limit !== undefined);
    html += '<div style="display:flex;gap: var(--space-lg);flex-wrap:wrap;margin-bottom: var(--space-xs);">';
    [['showZones', 'Zonas σ', true], ['showLimit', 'Límite regulatorio', hasLimit], ['pctMode', '% del límite', hasLimit]].forEach(function(t) {
        html += '<label style="display:flex;align-items:center;gap: var(--space-sm);font-size:12px;color:' + (t[2] ? 'var(--text)' : 'var(--muted)') + ';cursor:pointer;">' +
                '<input type="checkbox" onchange="copSpcToggle(\'' + t[0] + '\', this)" ' +
                (copState.spc[t[0]] ? 'checked' : '') + (t[2] ? '' : ' disabled') + '> ' + t[1] + '</label>';
    });
    html += '</div>';

    // [2.31.0] Ensayos de la familia fuera de la carta (aceptados, inválidos para CoP).
    if (sel.fam && !sel.master) html += _copExcludedNoteHTML(copExcludedTests({ familyKey: sel.fam.key, allScopes: true, spc: true }), 'la carta de control');

    // Serie + estadística
    var pts = copSpcSeries(sel.fam, sel.gas ? sel.gas.field : '');
    var st = pts.length ? copSpcStats(pts.map(function(p) { return p.v; }), sel.gas ? sel.gas.limit : null) : null;
    var unit = sel.gas ? (sel.gas.unit || '') : '';

    if (!st) {
        html += sel.master && sel.fam && !sel.fam.n
            ? '<p class="cop-guide" style="margin-top: var(--space-md);">Este Master aún no tiene pruebas aprobadas con gases. En su prueba de correlación, ' +
              'Operación (formato simple) muestra el bloque <b>🎯 Gases del vehículo Master</b>: captúralos del reporte del banco. ' +
              'Con ' + COP_SPC_MIN + ' pruebas aprobadas la carta ya tiene límites de control.</p>'
            : '<p class="label-title" style="margin-top: var(--space-md);">Sin datos para este gas en ' + (sel.master ? 'el Master seleccionado' : 'la familia seleccionada') + '.</p>';
        html += '</div>';
        return html;
    }

    var noCtl = st.n < COP_SPC_MIN;
    var prelim = st.n < COP_SPC_RELIABLE;
    html += '<div style="display:flex;gap: var(--space-lg);flex-wrap:wrap;margin-top: var(--space-md);font-size:12px;color:var(--text);">';
    html += '<span>n = <b>' + st.n + '</b></span>';
    html += '<span>media <b>' + _copSpcFmt(st.mean) + '</b> ' + _copEsc(unit) + '</span>';
    html += '<span>σ <b>' + _copSpcFmt(st.sigma) + '</b></span>';
    if (noCtl) {
        html += '<span style="color:var(--warning);">⚠ &lt;' + COP_SPC_MIN + ' ensayos: sin límites de control</span>';
    } else {
        html += '<span>UCL <b>' + _copSpcFmt(st.ucl) + '</b></span><span>LCL <b>' + _copSpcFmt(st.lcl) + '</b></span>';
        if (st.cpk !== null && st.n >= COP_SPC_RELIABLE) {
            var cpkColor = st.cpk >= 1.33 ? 'var(--success)' : st.cpk >= 1.0 ? 'var(--warning)' : 'var(--danger)';
            html += '<span>Cpk <b style="color:' + cpkColor + ';">' + _copSpcFmt(st.cpk, 2) + '</b></span>';
        }
        if (prelim) html += '<span style="color:var(--warning);">límites preliminares (&lt;' + COP_SPC_RELIABLE + ')</span>';
    }
    html += '</div>';

    html += '<div id="cop-spc-ichart-wrapper" style="margin-top: var(--space-lg);height:300px;position:relative;"><canvas id="cop-spc-ichart"></canvas></div>';
    html += '</div>'; // card carta I

    // Carta MR
    html += '<div class="card" style="margin-bottom: var(--space-lg);">';
    html += '<div class="card-title" style="border-bottom-color:var(--accent-cop);">📉 Carta de rangos móviles (MR)</div>';
    if (st.mrs.length < 1) {
        html += '<p class="label-title" style="margin:0;">Se necesitan ≥2 ensayos.</p>';
    } else {
        html += '<div id="cop-spc-mrchart-wrapper" style="height:200px;position:relative;"><canvas id="cop-spc-mrchart"></canvas></div>';
    }
    html += '</div>';

    // Ayuda
    html += '<details class="card" style="margin-bottom: var(--space-lg);">';
    html += '<summary style="cursor:pointer;font-weight:var(--weight-bold);color:var(--text);">ℹ️ Cómo leer estas cartas</summary>';
    html += '<div style="font-size:12px;color:var(--muted);line-height:1.7;margin-top: var(--space-md);">';
    html += '<p><b>Carta de individuos (I-MR):</b> cada ensayo es una medición única por familia. La línea central es la media histórica de esa familia para el gas elegido; UCL/LCL son media ± 3σ, con σ estimada del rango móvil (MR̄/1.128). Son los <b>límites de control del proceso</b>, distintos del límite regulatorio (línea ámbar).</p>';
    html += '<p><b>Reglas de alarma (Nelson):</b> R1 = punto fuera de ±3σ (rojo); R2 = 8 puntos seguidos del mismo lado de la media (corrimiento); R3 = 6 puntos en fila subiendo o bajando (tendencia). Cualquiera dispara la alarma de la familia.</p>';
    html += '<p><b>Cpk:</b> capacidad del proceso frente al límite regulatorio = (Límite − media) / 3σ. Cpk ≥ 1.33 se considera capaz; &lt; 1.0 indica resultados demasiado cerca (o por encima) del límite. Se calcula con ≥ ' + COP_SPC_RELIABLE + ' ensayos.</p>';
    html += '<p><b>Celda (vehículos Master):</b> la misma carta, pero con las pruebas de un mismo vehículo. Como el vehículo no cambia, una alarma apunta al laboratorio: revisa calibración del analizador, dinamómetro y procedimiento antes de seguir probando. En la celda el CO₂ sí genera alarmas.</p>';
    html += '<p><b>Umbrales:</b> n&lt;' + COP_SPC_MIN + ' → datos insuficientes; ' + COP_SPC_MIN + '–' + (COP_SPC_RELIABLE - 1) + ' → límites preliminares; ≥' + COP_SPC_RELIABLE + ' → confiables. CO2 se grafica para vigilancia pero no genera alarmas (no tiene límite).</p>';
    html += '</div></details>';

    return html;
}

// ─── SPC: charts (Chart.js, convención del proyecto) ─────────────────────────
function _copSpcDestroyCharts() {
    if (window._copSpcIChart) { try { window._copSpcIChart.destroy(); } catch (e) {} window._copSpcIChart = null; }
    if (window._copSpcMrChart) { try { window._copSpcMrChart.destroy(); } catch (e) {} window._copSpcMrChart = null; }
}

/**
 * [2.28.1] Una carta que no se pudo dibujar lo DICE en su lugar. Antes, sin Chart.js
 * (bloqueado por la red) o con un error al crearla, la tarjeta quedaba en blanco y
 * se leía como "no carga nada" (2.10.0: nada falla en silencio).
 */
function _copSpcChartFail(msg, err) {
    ['cop-spc-ichart-wrapper', 'cop-spc-mrchart-wrapper'].forEach(function(id) {
        var w = document.getElementById(id);
        if (!w) return;
        w.style.height = 'auto';
        w.innerHTML = '<p class="cop-spc-chart-fail" role="alert">⚠️ ' + msg + '</p>';
    });
    if (err && typeof _bugRecordError === 'function') {
        _bugRecordError('spc-chart', err.message || String(err), 'cop_validator.js', 0, 0, err.stack);
    }
}

function copSpcRenderCharts() {
    _copSpcDestroyCharts();
    if (typeof Chart === 'undefined') {
        _copSpcChartFail('No se pudo cargar la librería de gráficas (Chart.js). Los números de arriba sí son ' +
            'correctos. Recarga la página; si sigue igual, repórtalo con 🐞.');
        return;
    }
    try {
        _copSpcRenderChartsNow();
    } catch (err) {
        _copSpcDestroyCharts();
        _copSpcChartFail('La carta no se pudo dibujar (' + _copEsc(err && err.message ? err.message : String(err)) +
            '). Los números de arriba sí son correctos. Repórtalo con 🐞 desde esta pantalla.', err);
    }
}

function _copSpcRenderChartsNow() {
    var sel = _copSpcSelection();
    if (!sel.fam || !sel.gas) return;
    var pts = copSpcSeries(sel.fam, sel.gas.field);
    if (!pts.length) return;
    var st = copSpcStats(pts.map(function(p) { return p.v; }), sel.gas.limit);
    var flags = copSpcFlags(st);
    var unit = sel.gas.unit || '';
    var noCtl = st.n < COP_SPC_MIN;
    var hasLimit = st.lim !== null;
    var pct = !!(copState.spc.pctMode && hasLimit && st.lim > 0);
    var scale = pct ? (100 / st.lim) : 1;
    var dispUnit = pct ? '% del límite' : unit;

    var labels = pts.map(function(p) { return p.date ? p.date.slice(0, 10) : ''; });
    var pointColors = flags.map(function(f) {
        return f.indexOf('R1') !== -1 ? '#ef4444' : f.length ? '#f59e0b' : '#10b981';
    });
    var constLine = function(v, color, dashed, label, width) {
        return {
            label: label, data: pts.map(function() { return v * scale; }),
            borderColor: color, borderWidth: width || 1.4, borderDash: dashed ? [6, 4] : [],
            pointRadius: 0, pointHitRadius: 0, fill: false, tension: 0, order: 2
        };
    };
    var datasets = [{
        label: sel.gas.label, data: pts.map(function(p) { return p.v * scale; }),
        borderColor: 'rgba(8,145,178,0.55)', borderWidth: 1.6, tension: 0, fill: false,
        pointBackgroundColor: pointColors, pointBorderColor: pointColors,
        pointRadius: flags.map(function(f) { return f.length ? 5.5 : 4; }), order: 1
    }];
    datasets.push(constLine(st.mean, '#0891b2', false, 'media'));
    if (!noCtl) {
        datasets.push(constLine(st.ucl, '#ef4444', true, 'UCL'));
        if (st.lclRaw > 0) datasets.push(constLine(st.lcl, '#ef4444', true, 'LCL'));
        if (copState.spc.showZones && st.sigma > 0) {
            [1, 2, -1, -2].forEach(function(k) {
                var z = st.mean + k * st.sigma;
                if (z > 0) datasets.push(constLine(z, 'rgba(245,158,11,0.35)', true, (k > 0 ? '+' : '') + k + 'σ', 1));
            });
        }
    }
    if (copState.spc.showLimit && hasLimit) datasets.push(constLine(st.lim, '#f59e0b', true, 'Límite', 1.8));

    var iCanvas = document.getElementById('cop-spc-ichart');
    if (iCanvas) {
        window._copSpcIChart = new Chart(iCanvas, {
            type: 'line',
            data: { labels: labels, datasets: datasets },
            options: {
                responsive: true, maintainAspectRatio: false, animation: false,
                // [2.29.1] #173: 'index' y no 'nearest'. Con 'nearest', cerca de una línea de
                // control el elemento activo era esa línea, el filtro la quitaba y el tooltip
                // quedaba sin elementos (Chart.js decide mostrarlo ANTES de filtrar).
                interaction: { intersect: false, mode: 'index' },
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        filter: function(item) { return item.datasetIndex === 0; },
                        callbacks: {
                            title: function(items) {
                                var p = items && items.length ? pts[items[0].dataIndex] : null;
                                if (!p) return '';
                                return (p.date ? p.date.slice(0, 10) + ' · ' : '') + p.vin;
                            },
                            label: function(item) {
                                return sel.gas.label + ' = ' + _copSpcFmt(item.parsed.y) + ' ' + dispUnit;
                            },
                            footer: function(items) {
                                if (!items || !items.length) return '';
                                var f = flags[items[0].dataIndex] || [];
                                return f.length ? '⚠ ' + f.map(function(x) { return COP_SPC_RULES[x]; }).join(', ') : 'en control';
                            }
                        }
                    }
                },
                scales: {
                    x: { ticks: { font: { size: 10 }, maxTicksLimit: 8 }, grid: { display: false } },
                    y: { title: { display: !!dispUnit, text: dispUnit, font: { size: 10 } }, ticks: { font: { size: 10 } } }
                }
            }
        });
    }

    // Carta MR
    var mrCanvas = document.getElementById('cop-spc-mrchart');
    if (mrCanvas && st.mrs.length) {
        var mrLabels = st.mrs.map(function(_, i) { return (i + 1) + '→' + (i + 2); });
        var mrColors = st.mrs.map(function(v) { return (!noCtl && v > st.mrucl) ? '#ef4444' : '#10b981'; });
        var mrDatasets = [{
            label: 'MR', data: st.mrs.map(function(v) { return v * scale; }),
            borderColor: 'rgba(8,145,178,0.55)', borderWidth: 1.6, tension: 0, fill: false,
            pointBackgroundColor: mrColors, pointBorderColor: mrColors, pointRadius: 4, order: 1
        }];
        if (!noCtl) {
            mrDatasets.push({ label: 'MR-UCL', data: st.mrs.map(function() { return st.mrucl * scale; }),
                borderColor: '#ef4444', borderWidth: 1.4, borderDash: [6, 4], pointRadius: 0, fill: false, tension: 0, order: 2 });
            mrDatasets.push({ label: 'MR̄', data: st.mrs.map(function() { return st.mrbar * scale; }),
                borderColor: '#0891b2', borderWidth: 1.2, pointRadius: 0, fill: false, tension: 0, order: 2 });
        }
        window._copSpcMrChart = new Chart(mrCanvas, {
            type: 'line',
            data: { labels: mrLabels, datasets: mrDatasets },
            options: {
                responsive: true, maintainAspectRatio: false, animation: false,
                interaction: { intersect: false, mode: 'index' },
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        filter: function(item) { return item.datasetIndex === 0; },
                        callbacks: {
                            label: function(item) {
                                var over = !noCtl && st.mrs[item.dataIndex] > st.mrucl;
                                return 'MR = ' + _copSpcFmt(item.parsed.y) + ' ' + dispUnit + (over ? ' · ⚠ salto anómalo' : '');
                            }
                        }
                    }
                },
                scales: {
                    x: { ticks: { font: { size: 10 }, maxTicksLimit: 10 }, grid: { display: false } },
                    y: { beginAtZero: true, ticks: { font: { size: 10 } } }
                }
            }
        });
    }
}

// ══════════════════════════════════════════════════
// v16.0: Ayuda — banners de pestaña y tooltips de campo
// ══════════════════════════════════════════════════
if (typeof HELP_TABS !== 'undefined') Object.assign(HELP_TABS, {
    'cop-overview': { title: 'Panorama CoP', text: 'El estado de conformidad de TODAS las familias del alcance en una pantalla: veredicto, qué tan cerca del límite van, Cpk y desde cuándo no se ensayan. Pensado para proyectarse en una auditoría.', tips: [
        'El color del borde es el aviso interno de riesgo; el chip de adentro es el veredicto estadístico. Son dos cosas distintas a propósito.',
        'Gris nunca significa "bien": significa que con menos de 3 VINes el muestreo no puede decidir nada.',
        'La barra compara la media del peor gas contra su límite — es el número que se entiende sin ser del laboratorio.',
        'Toca una familia para abrirla en el Validador. 🖥️ Modo presentación agranda todo para la sala de juntas.',
        'Una familia es concordante solo si pasa en todos sus gases y, en Europa, también en CO₂. Lo que queda fuera del alcance se declara al final de la pantalla.'
    ]},
    'cop-dossier': { title: 'Expediente', text: 'La historia de una familia: los juicios emitidos, los ensayos liberados y las alarmas de control, en orden. De aquí sale el PDF que se entrega en auditoría.', tips: [
        'La franja de meses muestra qué veredicto estaba vigente en cada mes. Gris = ese mes no había juicio emitido.',
        'El PDF cita los límites CONGELADOS en el juicio, no los de hoy: por eso sigue siendo válido dentro de años.',
        'Si generas el PDF sin un juicio guardado, sale marcado PRELIMINAR — a propósito.'
    ]},
    'cop-validator': { title: 'Validador CoP', text: 'Valida la conformidad de producción de una familia: elige región y familia, la tabla se llena con los VINes ya probados, y el veredicto CONCORDANTE se calcula en vivo (muestreo secuencial, mínimo 3 VINes).', tips: [
        'Colores de la tabla: azul = viene del laboratorio; amarillo = vacío, teclea ahí; blanco = tecleado a mano.',
        'La fecha de prueba de cada VIN sale sola (🔒) si el VIN es del laboratorio; solo un VIN manual pide teclearla. ↕ ordena la tabla por fecha.',
        'Necesitas al menos 3 VINes con valor por contaminante para obtener un veredicto.',
        'Guarda el juicio con 💾 para dejar constancia auditable de la evaluación.'
    ]},
    'cop-spc': { title: 'Control SPC', text: 'Carta de control I-MR por familia y gas: detecta corrimientos y tendencias (reglas de Nelson) ANTES de fallar un límite. Cpk = margen del proceso contra el límite.', tips: [
        'Las alarmas se disparan con datos de ≥4 ensayos por familia/gas.',
        'Un punto rojo = fuera de ±3σ (R1); ámbar = corrimiento o tendencia (R2/R3).',
        'Cpk ≥ 1.33 es un proceso capaz; < 1.0 significa que los resultados están muy cerca del límite.'
    ]}
});
if (typeof CASCADE_TOOLTIPS !== 'undefined') Object.assign(CASCADE_TOOLTIPS, {
    'cop-validator-help': { title: 'Validador CoP Tipo 1', text: 'Evalúa si una familia de vehículos es CONCORDANTE con el límite regulatorio, con la regla de UN R154 §2.1.1: promedio de las emisiones × DF asignado (Xtests) contra A·L − VAR/L (pasa) y A·L − ((n−3)/13)·VAR/L (falla), con A = 1.05. Desde 3 VINes; entre las dos cotas hace falta otra medición, hasta 16.' },
    'cop-mesa-date-help': { title: 'Fecha de prueba', text: 'El día en que se corrió la prueba de ese VIN (no el de liberación ni el de aprobación), el mismo que usa el calendario del Plan. Con 🔒 viene del laboratorio: si está mal, se corrige en Historial → 📝 Completar. Con ≈ la prueba no traía fecha y se muestra el día en que se capturaron los resultados. Un VIN que el laboratorio no tiene pide teclear la fecha en el campo amarillo.' },
    'cop-family-help': { title: 'Familia a evaluar', text: 'Elige primero la región (opcional, filtra la lista) y luego la familia de emisiones. Las familias vienen del plan de producción importado en Plan → Producción.' },
    'cop-verdict-help': { title: 'Concordancia de familia', text: 'PASS = la familia es CONCORDANTE con el límite (puedes dejar de ensayar); FAIL = NO CONCORDANTE (algún contaminante superó la cota de falla); CONTINUAR = aún faltan datos para decidir, agrega más VINes.' },
    'cop-spc-alarms-help': { title: 'Alarmas de control', text: 'Lista las combinaciones familia×gas que dispararon una regla de Nelson (R1/R2/R3) con los datos más recientes. Toca una alarma para ir directo a su carta.' },
    'cop-spc-master-help': { title: 'Carta de la celda (vehículos Master)', text: 'Cada punto es una prueba aprobada del mismo vehículo Master. Si se sale de control, el producto no cambió: revisa la celda (analizador, dinamómetro, procedimiento) antes de seguir probando. Los gases se capturan en Operación, en la prueba de correlación del Master.' },
    'cop-spc-help': { title: 'Selección de carta', text: 'Elige la familia y el gas para ver su carta de control I-MR. Los toggles cambian qué líneas de referencia se muestran (zonas σ, límite regulatorio, % del límite).' },
    'cop-kpis-help': { title: 'Resumen del alcance', text: 'Cuántas familias hay en el alcance CoP y cómo se reparten. "Sin datos" son familias con menos de 3 VINes con resultados: no se puede afirmar nada de ellas todavía, ni bueno ni malo. "Riesgo alto" es el aviso interno del laboratorio, no un veredicto regulatorio.' },
    'cop-gauge-help': { title: 'Qué tan cerca está de decidir', text: 'La barra compara Xtests (el promedio con DF) contra dos cotas de UN R154 §2.1.1 que dependen de cuántos vehículos llevas y de su dispersión (VAR). A la izquierda de la cota de paso la familia es CONCORDANTE; a la derecha de la cota de falla es NO CONCORDANTE; en medio, hace falta otro vehículo. La marca negra es dónde está Xtests ahora.' },
    'cop-present-help': { title: 'Modo presentación', text: 'Agranda letras, tarjetas y tablas solo dentro del CoP, para proyectar en una sala sin tocar el tamaño con el que los técnicos usan la app en el celular. Se apaga con el mismo botón.' },
    'cop-scope-help': { title: 'Alcance del CoP', text: '' },   // [3.24.0] se arma del alcance real (abajo)
    'cop-dossier-help': { title: 'Expediente de familia', text: 'La cronología completa de una familia: qué se ensayó, cuándo, qué juicios se emitieron y qué alarmas de control saltaron. Se deriva de los datos existentes — no es una bitácora que alguien tenga que llenar.' },
    'cop-gantt-help': { title: 'Progreso semanal', text: 'Cruza Plan → Mi semana con las familias que se están mostrando aquí (usa ➖ en una tarjeta para ocultarla de esta pantalla sin sacarla del seguimiento). Cada celda es una semana: verde = verificado, ámbar = declarado sin evidencia, gris = programado y aún sin correr. Sirve para ver de un vistazo cuándo se completan los vehículos que le faltan a cada familia — útil para mostrar avance a gerencia.' },
    'cop-strip-help': { title: 'Veredicto por mes', text: 'Qué veredicto estaba vigente al cierre de cada mes, según el último juicio emitido hasta esa fecha. Un mes en gris significa que ese mes no había juicio emitido: nunca se pinta verde por omisión.' }
});

// ═══════════════════════════════════════════════════════════════════════════════
// [v17.14] CO₂ vs TARGET DECLARADO
// El CO₂ no tiene un límite regulatorio fijo como los demás contaminantes: su
// referencia es el valor DECLARADO de cada vehículo (el "Combined" del ICMS,
// capturado en el Alta). Por eso no entra al muestreo secuencial de arriba, sino
// que se evalúa aparte: desviación % por vehículo contra SU propio target, y el
// promedio de la familia contra la tolerancia configurable
// (Datos → 🇪🇺 Homologación). La tabla deja constancia de con qué coeficientes
// de dinamómetro se corrió cada vehículo.
// La lógica vive en homolog.js — aquí solo se pinta.
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * [v20.2] El gauge de CO₂ — mismo lenguaje visual que `_copGaugeRowHTML` (gases),
 * pero NO se reusa esa función tal cual: ahí "a"/"b" nombran los límites de la
 * banda U y aquí "A" ya es el nombre que la norma le da al centro (1,01) — mezclar
 * las dos notaciones en el mismo componente iba a confundir más que ayudar.
 */
function _copCo2GaugeHTML(stats) {
    var a = stats.passBound, b = stats.failBound, span = b - a;
    var PASS_W = 20, BAND_W = 60, FAIL_W = 20;
    var pos;
    if (span <= 0) {
        pos = stats.mean <= stats.A ? PASS_W * 0.5 : PASS_W + BAND_W + FAIL_W * 0.5;
    } else if (stats.mean <= a) {
        var over = Math.min(1, (a - stats.mean) / span);
        pos = PASS_W - over * PASS_W * 0.9;
    } else if (stats.mean >= b) {
        var over2 = Math.min(1, (stats.mean - b) / span);
        pos = PASS_W + BAND_W + over2 * FAIL_W * 0.9;
    } else {
        pos = PASS_W + ((stats.mean - a) / span) * BAND_W;
    }
    pos = Math.max(0.5, Math.min(99.5, pos));

    var vu = _copVerdictUI(stats.decision === 'PASS' ? 'PASS' : stats.decision === 'FAIL' ? 'FAIL' : 'CONTINUE');
    var html = '<div class="cop-gauge-row">';
    html += '<div class="cop-gauge-name">CO₂ normalizado (X̄)<small>A = ' + stats.A.toFixed(2) + ' · n=' + stats.n + '</small></div>';
    html += '<div class="cop-gauge" role="img" aria-label="CO₂: X̄ ' + stats.mean.toFixed(4) +
            ', banda ' + a.toFixed(4) + ' a ' + b.toFixed(4) + ', ' + _copEsc(vu.word) + '">';
    html += '<div class="cop-gauge-zone cop-gauge-zone--pass" style="width:' + PASS_W + '%;"><span>Concordante</span></div>';
    html += '<div class="cop-gauge-zone cop-gauge-zone--mid"  style="width:' + BAND_W + '%;"><span>' + a.toFixed(4) + ' — sin decidir — ' + b.toFixed(4) + '</span></div>';
    html += '<div class="cop-gauge-zone cop-gauge-zone--fail" style="width:' + FAIL_W + '%;"><span>No concord.</span></div>';
    html += '<div class="cop-gauge-marker" style="left:' + pos.toFixed(1) + '%;" title="X̄ = ' + stats.mean.toFixed(4) + '"></div>';
    html += '</div>';
    html += '<div class="cop-gauge-val"><span class="cop-chip ' + vu.chip + '">' + vu.short + '</span>' +
            '<small>X̄ = ' + stats.mean.toFixed(4) + '</small></div>';
    return html + '</div>';
}

/**
 * [v20.2] CO₂ — verificación estadística de familia, UN R154 §3.3.1 (Tabla A2/3).
 * Reemplaza al promedio-vs-tolerancia de v17.14 (`homoCo2Assess`) por el método
 * REAL de la norma — el mismo que ya se aplica a los gases, con su propia tabla.
 * Recalcula solo con leer `copState.vehicles` en cada render: agregar/quitar un
 * VIN (mismo flujo que gases) hace que esta tarjeta se rehaga sin cableado nuevo.
 */
function _copBuildCo2HTML() {
    if (typeof homoVehicleData !== 'function') return '';

    var vins = copMesaRows().map(function(v) { return v.vin; }).filter(function(v) { return v; });
    if (!vins.length) return '';

    var rows = copCo2RowsFor(vins, copState.familyKey);
    var conDatos = rows.filter(function(r) { return r.target != null || r.measured != null; });
    if (!conDatos.length) return '';

    var factors = copCo2Factors();
    var stats = copCo2CalcStats(rows, factors.fcf, factors.evc);
    var html = '<div class="card" style="margin-bottom: var(--space-lg);">';
    html += '<p class="label-title" data-help="cop-co2-help" style="margin-bottom: var(--space-sm);">🌱 CO₂ vs valor declarado (UN R154 §3.3.1 · segunda prueba Reg. 2017/1151 Ap.I)</p>';

    // ── Ajustes de familia: FCF y Evolution Factor, "settings, ahí mismo" ──
    html += '<div class="cop-co2-settings" data-help="cop-co2-factors-help">';
    html += '<label>FCF (Family Correction Factor)<input type="number" id="cop-co2-fcf" inputmode="decimal" step="0.0001" min="0.0001" value="' + factors.fcf + '" oninput="copCo2StepsLive()"></label>';
    html += '<label>Evolution Factor<input type="number" id="cop-co2-evc" inputmode="decimal" step="0.0001" min="0.0001" value="' + factors.evc + '" oninput="copCo2StepsLive()"></label>';
    html += '<button class="tp-btn tp-btn-primary" onclick="copSetCo2Factors(document.getElementById(\'cop-co2-fcf\').value, document.getElementById(\'cop-co2-evc\').value)">Guardar</button>';
    html += '</div>';
    if (!factors.set) html += '<div class="cop-note cop-note--warn" data-cop-nofcf="1"><b>Falta el FCF de esta familia.</b> La corrección de temperatura (ATCT) es obligatoria en Europa: con 1 el CO₂ se ve mejor de lo que es, así que no se da por decidido. Está en el COP Master (se puede importar) o en el certificado de la familia. Si de verdad es 1, guárdalo.</div>';
    else if (factors.from) html += '<p class="u-muted-xs">Tomados de la misma familia ' + (copYearOfKey(factors.from) !== null ? 'por año calendario' : 'por año modelo') + '. Guardar los fija también aquí.</p>';
    html += _copEvcOdoHTML(rows, factors);

    if (stats.decision === 'SIN DATOS') {
        html += '<p style="font-size: var(--fs-sm);color:var(--muted);margin:10px 0;">' +
            'Hacen falta al menos 3 vehículos con CO₂ medido y declarado a la vez (hay ' + stats.n + ').</p>';
    } else {
        html += _copCo2GaugeHTML(stats);
        html += copCo2ConclusionHTML(stats);
    }

    // [2.28.0] El cálculo paso a paso (plegado); copCo2StepsLive lo repinta al teclear FCF/EvC.
    html += '<div id="cop-co2-steps" class="cop-co2-steps">' + _copCo2StepsFor(stats, null) + '</div>';
    // [2.31.0] La secuencia de la norma: n = 3, 4, 5… en orden de prueba.
    html += copCo2SequenceHTML(copCo2Sequence(rows, factors.fcf, factors.evc));
    // [2.31.0] Combinaciones de vehículos: se calculan al abrir la tarjeta.
    if (_copCo2Ordered(rows).length >= 3) {
        html += '<details class="cop-seq" data-cop-combos="1" ontoggle="if(this.open)copCo2CombosPaint()"><summary>🧮 Combinaciones de vehículos — ¿alguna es concordante?</summary>' +
                '<div id="cop-co2-combos-body"><p class="u-muted-xs">Calculando…</p></div></details>';
    }

    // Tabla por vehículo
    html += '<div style="overflow-x:auto;margin-top: var(--space-md);"><table class="u-cards" style="width:100%;border-collapse:collapse;font-size: var(--fs-xs);">';
    html += '<thead><tr>' +
        ['VIN', 'Fecha de prueba', 'MC code', 'CO₂ medido', 'CO₂ declarado', 'X normalizado', 'Desviación', 'f0', 'f1', 'f2', 'TM'].map(function(h) {
            return '<th style="' + _copTh() + 'text-align:left;">' + h + '</th>';
        }).join('') + '</tr></thead><tbody>';

    var xByVin = {};
    (stats.x || []).forEach(function(r) { xByVin[r.vin] = r.x; });

    rows.forEach(function(r) {
        var h = r.homolog || {};
        var dev = (typeof homoCo2Deviation === 'function') ? homoCo2Deviation(r.measured, r.target) : null;
        var devTxt = dev === null ? '—' : (dev >= 0 ? '+' : '') + dev.toFixed(2) + '%';
        var xVal = xByVin[r.vin];
        var xTxt = xVal === undefined ? '—' : xVal.toFixed(4);
        var xColor = xVal === undefined ? 'var(--muted)'
                   : xVal <= (stats.passBound != null ? stats.passBound : stats.A) ? 'var(--ok-text,#166534)'
                   : xVal > (stats.failBound != null ? stats.failBound : stats.A) ? 'var(--danger-text,#991b1b)' : 'var(--warn-text,#92400e)';
        var cell = function(v, extra) {
            return '<td style="padding: var(--space-xs) var(--space-sm);border-bottom:1px solid var(--border);' + (extra || '') + '">' +
                (v == null || v === '' ? '<span style="color:var(--muted);">—</span>' : _copEsc(String(v))) + '</td>';
        };
        html += '<tr>';
        html += cell(r.vin, 'font-weight:700;white-space:nowrap;');
        html += cell(r.date ? String(r.date).slice(0, 10) : null, 'white-space:nowrap;');
        html += cell(h.mcCode);
        html += cell(r.measured == null ? null : Number(r.measured).toFixed(1));
        html += cell(r.target == null ? null : Number(r.target).toFixed(1));
        html += '<td style="padding: var(--space-xs) var(--space-sm);border-bottom:1px solid var(--border);font-weight:700;color:' + xColor + ';">' + xTxt + '</td>';
        html += '<td style="padding: var(--space-xs) var(--space-sm);border-bottom:1px solid var(--border);color:var(--muted);">' + devTxt + '</td>';
        html += cell(h.f0); html += cell(h.f1); html += cell(h.f2); html += cell(h.tm);
        html += '</tr>';
    });
    html += '</tbody></table></div>';

    var sinFicha = rows.filter(function(r) { return !r.homolog; }).length;
    if (sinFicha) {
        html += '<p style="font-size: var(--fs-xs);color:var(--warn-text,#92400e);margin-top: var(--space-sm);">' +
            '⚠️ ' + sinFicha + ' vehículo(s) sin ficha de homologación: se capturan en el Alta ' +
            '(solo aparece para región EUROPE) o se completan importando el catálogo del ICMS en Datos → 🇪🇺 Homologación.</p>';
    }
    html += '<p style="font-size: var(--fs-xs);color:var(--muted);margin-top: var(--space-sm);">' +
        '"X normalizado" = (CO₂ medido × Evolution Factor × FCF) / CO₂ declarado. A = 1,01 fijo por la norma. ' +
        'Verificar contra el texto oficial (Reg. (UE) 2017/1151 Anexo XXI Apéndice I §4 y UN R154 §3.3.1) antes de uso en homologación real.</p>';
    html += '</div>';
    return html;
}

/** Kilometraje al empezar la prueba: VETS, o lo capturado en Operación. null si no hay. PURA. */
function copTestOdoKm(v) {
    var td = (v && v.testData) || {};
    return [(typeof vetsEvidence === 'function' && vetsEvidence(v) || {}).startKm, td.preconditioning && td.preconditioning.odoPretestKm, td.odometer].map(_copNum).filter(function(x) { return x !== null; })[0] || null;
}

/** R154 §8.2.4.3: el factor de evolución ASIGNADO (0.98) solo vale con 80 km o menos al empezar. */
var COP_EVC_ASSIGNED = { value: 0.98, maxKm: 80 };
function _copEvcOdoHTML(rows, factors) {
    if (Math.abs(factors.evc - COP_EVC_ASSIGNED.value) > 1e-9) return '';
    var by = {};
    ((typeof db !== 'undefined' && db.vehicles) || []).forEach(function(v) { if (v) by[String(v.id)] = v; });
    var over = rows.map(function(r) { return { vin: r.vin, km: copTestOdoKm(by[String(r.vehicleId)]) }; }).filter(function(x) { return x.km > COP_EVC_ASSIGNED.maxKm; });
    if (!over.length) return '';
    return '<div class="cop-note cop-note--warn" data-cop-evc="' + over.length + '"><b>Revisa el factor de evolución.</b> 0.98 es el valor asignado por UN R154 §8.2.4.3 y solo vale con ' + COP_EVC_ASSIGNED.maxKm + ' km o menos al empezar la prueba. Lo rebasan: ' +
        over.map(function(x) { return '…' + _copEsc(String(x.vin).slice(-6)) + ' (' + Math.round(x.km) + ' km)'; }).join(', ') + '. Si 0.98 viene del certificado de la familia, no hay problema.</div>';
}

/** [3.41.0] VINes tecleados a mano en la mesa de una familia de Europa que no tienen prueba en la plataforma. */
function _copForeignVins() {
    if (!_copMesaIsEurope()) return [];
    return copMesaRows().filter(function(r) {
        return r.vin && r.source === 'manual' && Object.keys(r.values || {}).some(function(k) { return _copNum(r.values[k]) !== null; }) && !_copVinTests(r.vin, copState.familyKey).length;
    }).map(function(r) { return r.vin; });
}

/** [2.28.0] Los desgloses con el colapso que este equipo recuerda (uiPref('cards')). */
function _copCo2StepsFor(stats, note) {
    var open = function(id) { return (typeof uiCardOpen === 'function') ? uiCardOpen(id, false) : false; };
    return copCo2StepsHTML(stats, { openAp: open('cop-co2-steps-ap1'), openR154: open('cop-co2-steps-r154'), note: note });
}

/**
 * [2.28.0] Recalcula el paso a paso con lo que se está tecleando en FCF/EvC, sin
 * guardar. Solo repinta #cop-co2-steps: el medidor y la conclusión de arriba siguen
 * con los factores GUARDADOS (son lo que cuenta y lo que congela un juicio), y la
 * nota de vista previa lo dice para que nadie lea el desglose como el veredicto.
 */
function copCo2StepsLive() {
    var host = document.getElementById('cop-co2-steps');
    if (!host || typeof homoVehicleData !== 'function') return;
    var vins = copMesaRows().map(function(v) { return v.vin; }).filter(function(v) { return v; });
    var rows = copCo2RowsFor(vins, copState.familyKey);
    var saved = copCo2Factors();
    var fEl = document.getElementById('cop-co2-fcf'), eEl = document.getElementById('cop-co2-evc');
    var f = parseFloat(fEl ? fEl.value : ''), e = parseFloat(eEl ? eEl.value : '');
    var valid = isFinite(f) && f > 0 && isFinite(e) && e > 0;
    var note = null, useF = saved.fcf, useE = saved.evc;
    if (!valid) {
        note = '⚠ FCF y Evolution Factor tienen que ser números mayores a 0. Mientras tanto se muestran los guardados ' +
            '(FCF = ' + saved.fcf + ' · EvC = ' + saved.evc + ').';
    } else if (f !== saved.fcf || e !== saved.evc) {
        useF = f; useE = e;
        note = '👁 Vista previa con FCF = ' + f + ' · EvC = ' + e + ', <b>sin guardar</b>. El veredicto de arriba sigue con los ' +
            'guardados (FCF = ' + saved.fcf + ' · EvC = ' + saved.evc + ') hasta que pulses Guardar.';
    }
    host.innerHTML = _copCo2StepsFor(copCo2CalcStats(rows, useF, useE), note);
}

if (typeof CASCADE_TOOLTIPS !== 'undefined') Object.assign(CASCADE_TOOLTIPS, {
    'cop-co2-help': { title: 'CO₂ vs declarado', text: 'El CO₂ no tiene un límite fijo como CO/THC/NOₓ: cada vehículo se compara contra SU propio valor declarado de homologación (el "Combined" del ICMS, capturado en el Alta). El veredicto usa la tabla de UN R154 §3.3.1 (la misma prueba de la hoja de HQ) y se acompaña del Reg. (UE) 2017/1151 Anexo XXI Apéndice I §4 ("A menos varianza") — dos pruebas sobre el mismo dato, no el mismo test que gases.' },
    'cop-co2-factors-help': { title: 'FCF y Evolution Factor', text: 'Factores de la FAMILIA (no del vehículo), tal como los trae el reporte de interpolación WLTP. FCF (Family Correction Factor) y Evolution Factor multiplican el CO₂ medido antes de compararlo contra el declarado. Sin ajustar valen 1 (sin corrección). Se guardan por familia — cambiarlos recalcula el veredicto al instante.' }
});

// ═══════════════════════════════════════════════════════════════════════════════
// [v19.0] EXPORTACIONES — lo que se entrega en una auditoría
//
// Hasta v18.6 el módulo CoP no tenía NI UNA exportación, y el Centro de Reportes
// tenía 17 renglones y ninguno de CoP: el expediente había que armarlo a mano.
// ═══════════════════════════════════════════════════════════════════════════════

function _copCsvCell(v) {
    var s = (v === null || v === undefined) ? '' : String(v);
    if (s.indexOf(',') >= 0 || s.indexOf('"') >= 0 || s.indexOf('\n') >= 0) s = '"' + s.replace(/"/g, '""') + '"';
    return s;
}
function _copDownloadCsv(csv, filename) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' }));
    a.download = filename;
    a.click();
    if (typeof showToast === 'function') showToast('Exportado: ' + filename, 'success');
}
function _copToday() { return (typeof localToday === 'function') ? localToday() : new Date().toISOString().slice(0, 10); }
function _copWho() {
    try {
        var u = (typeof authGetCurrentUser === 'function') ? authGetCurrentUser() : null;
        return u ? (u.name || '') : '';
    } catch (e) { return ''; }
}
function _copFileSafe(s) { return String(s || 'familia').replace(/[^a-z0-9]+/gi, '_').replace(/^_+|_+$/g, '').slice(0, 60); }

/** Un renglón por familia del alcance: el tablero de conformidad, en Excel. */
function copExportPortfolioCSV() {
    var rows = copPortfolioRows();
    if (!rows.length) { if (typeof showToast === 'function') showToast('No hay familias en el alcance CoP', 'warning'); return; }
    var csv = 'Familia,Región,Norma,VINes con resultado,Veredicto,Gas crítico,% del límite (con DF),Xtests (con DF),Pasa si <,Falla si >,Cpk mín,Alarmas SPC,Último ensayo,Días sin ensayar,Requeridas (plan),Probadas (plan),Déficit,Riesgo,Confianza,Motivo,Último juicio,Decisión del juicio\n';
    rows.forEach(function(r) {
        csv += [
            r.label, (r.regionsArr || []).join(' / '), r.emissionReg, r.n,
            _copDecisionWord(r.verdict), r.worstPoll,
            r.marginPct === null || r.marginPct === undefined ? '' : Math.round(r.marginPct),
            r.worstMean === null || r.worstMean === undefined ? '' : r.worstMean,
            r.band ? r.band.pass : '', r.band ? r.band.fail : '',
            r.cpkMin === null || r.cpkMin === undefined ? '' : r.cpkMin.toFixed(2),
            (r.spcAlarms || []).length,
            (r.lastTestDate || '').slice(0, 10),
            r.daysSinceTest === null || r.daysSinceTest === undefined ? '' : r.daysSinceTest,
            r.planRequired, r.planTested, r.planDeficit,
            _copRiskUI(r.risk.level).label, r.risk.confidence,
            r.risk.reasons.map(function(x) { return x.text; }).join(' | '),
            (r.judgedAt || '').slice(0, 10), _copDecisionWord(r.judgedDecision)
        ].map(_copCsvCell).join(',') + '\n';
    });
    _copDownloadCsv(csv, 'CoP_Panorama_' + _copToday() + '.csv');
}

/** Los datos crudos VIN × gas de una familia. */
function copExportFamilyCSV(familyKey) {
    var key = familyKey || copState.familyKey;
    var row = copPortfolioRows().find(function(r) { return r.key === key; });
    if (!row) { if (typeof showToast === 'function') showToast('Abre primero una familia en CoP', 'warning'); return; }

    var gases = row.polls || [];
    var csv = 'Familia,' + _copCsvCell(row.label) + '\n';
    csv += 'Región,' + _copCsvCell((row.regionsArr || []).join(' / ')) + '\n';
    csv += 'Norma,' + _copCsvCell(row.emissionReg) + '\n';
    csv += 'Generado,' + _copToday() + ',' + _copCsvCell(_copWho()) + '\n\n';
    csv += 'VIN,Fecha de ensayo,' + gases.map(function(g) { return _copCsvCell(g.label + ' (' + g.unit + ')'); }).join(',') + '\n';
    (row.tests || []).forEach(function(t) {
        csv += [t.vin, (t.date || '').slice(0, 10)].concat(gases.map(function(g) {
            var v = _copNum(t.values[g.field]);
            return v === null ? '' : v;
        })).map(_copCsvCell).join(',') + '\n';
    });
    csv += '\nLímite aplicado,,' + gases.map(function(g) { return g.limit; }).map(_copCsvCell).join(',') + '\n';
    csv += 'DF,,' + gases.map(function(g) { return g.stats ? g.stats.df : ''; }).map(_copCsvCell).join(',') + '\n';
    csv += 'Xtests (con DF),,' + gases.map(function(g) { return g.stats ? g.stats.mean : ''; }).map(_copCsvCell).join(',') + '\n';
    csv += 'Pasa si <,,' + gases.map(function(g) { return g.stats ? g.stats.passBound : ''; }).map(_copCsvCell).join(',') + '\n';
    csv += 'Falla si >,,' + gases.map(function(g) { return g.stats ? g.stats.failBound : ''; }).map(_copCsvCell).join(',') + '\n';
    csv += 'Decisión,,' + gases.map(function(g) { return g.stats ? g.stats.decision : ''; }).map(_copCsvCell).join(',') + '\n';
    _copDownloadCsv(csv, 'CoP_' + _copFileSafe(row.label) + '_' + _copToday() + '.csv');
}

/** Historial de juicios emitidos — la traza de quién dictaminó qué y cuándo. */
function copExportJudgmentsCSV() {
    var saved = copState.saved || [];
    if (!saved.length) { if (typeof showToast === 'function') showToast('Aún no hay juicios guardados', 'warning'); return; }
    var csv = 'Fecha,Familia,Región,Norma CoP,Combustible,VINes,Decisión,Emitido por,Límites congelados\n';
    saved.forEach(function(j) {
        csv += [
            (j.date || '').slice(0, 10), j.familyLabel || '(sin familia)', j.region || '',
            j.regulation || '', j.fuelType || '',
            (j.vehicles || []).filter(function(v) { return v.vin; }).length,
            _copDecisionWord(j.decision), j.by || '',
            (j.limitsUsed || []).map(function(l) { return l.label + '=' + l.limit + l.unit; }).join(' ') || '(no registrados)'
        ].map(_copCsvCell).join(',') + '\n';
    });
    _copDownloadCsv(csv, 'CoP_Juicios_' + _copToday() + '.csv');
}

/**
 * [v19.0] Expediente PDF de una familia — el documento que se entrega en auditoría.
 * Esqueleto tomado de pnProjectPDF (projects.js): cursor y/ML/CW, doc.rect para las
 * cajas, splitTextToSize y corte de página.
 *
 * Principio: el documento no puede sonar más seguro que la pantalla. Cita los
 * límites con los que se decidió, dice si el veredicto viene de un juicio guardado
 * o del estado en vivo (y en ese caso lo marca PRELIMINAR), y reproduce la
 * advertencia regulatoria tal cual.
 */
function copFamilyPDF(familyKey) {
    if (typeof window.jspdf === 'undefined') {
        if (typeof showToast === 'function') showToast('jsPDF no está disponible.', 'error');
        return;
    }
    var key = familyKey || copState.familyKey;
    var row = copPortfolioRows().find(function(r) { return r.key === key; });
    if (!row) {
        if (typeof showToast === 'function') showToast('Abre primero una familia en CoP → Panorama', 'warning');
        return;
    }

    var saved = (copState.saved || []).filter(function(j) { return j.familyKey === key; })
                    .sort(function(a, b) { return (b.date || '').localeCompare(a.date || ''); });
    var judgment = saved[0] || null;
    var preliminar = !judgment;

    var doc = new window.jspdf.jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' });
    var W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
    var ML = 14, CW = W - ML * 2, y = 16;
    var brk = function(need) { if (y > H - (need || 18)) { doc.addPage(); y = 18; } };
    var h2 = function(t) { brk(24); doc.setFontSize(10); doc.setFont('helvetica', 'bold'); doc.setTextColor(0); doc.text(t, ML, y); y += 5; };

    // ── 1. Identificación ─────────────────────────────────────────────────────
    doc.setFontSize(15); doc.setFont('helvetica', 'bold');
    doc.text('Expediente de Conformidad de Producción', ML, y); y += 6;
    doc.setFontSize(11); doc.text(row.label, ML, y); y += 6;

    doc.setFontSize(8); doc.setFont('helvetica', 'normal'); doc.setTextColor(100);
    var head = [];
    head.push('Región: ' + ((row.regionsArr || []).join(' / ') || '—'));
    // Procedimiento CoP (R154/R83) y norma de emisiones son DOS cosas distintas:
    // el auditor pregunta por ambas y la pantalla las confundía.
    head.push('Procedimiento: ' + (copState.regulation || 'R154') + (copState.regulation === 'R83' ? ' (NEDC)' : ' (WLTP)'));
    head.push('Norma de emisiones: ' + (row.emissionReg || '—'));
    doc.text(head.join('   ·   '), ML, y); y += 4;
    // [v19.1] Familia de interpolación + certificado WVTA (solo Europa). Es lo
    // primero que un auditor europeo busca para saber contra qué está juzgando.
    if (r.ipFamilies && r.ipFamilies.length) {
        var ipInfo = [];
        r.ipFamilies.forEach(function(code) {
            var f = (typeof homoIpFamilyByCode === 'function') ? homoIpFamilyByCode(code) : null;
            ipInfo.push(code + (f && f.tml ? ' (TML ' + f.tml + ' / TMH ' + f.tmh + ' kg)' : ''));
        });
        doc.text('Familia(s) de interpolacion: ' + ipInfo.join('   ·   '), ML, y); y += 4;
        var prim = (typeof homoIpFamilyByCode === 'function') ? homoIpFamilyByCode(r.ipFamilies[0]) : null;
        if (prim && prim.wvta) {
            doc.text('WVTA: ' + prim.wvta + (prim.wvtaDate ? '   ·   ' + prim.wvtaDate : '') +
                     (prim.type ? '   ·   tipo ' + prim.type : ''), ML, y); y += 4;
        }
    }
    var head2 = ['Generado: ' + _copToday()];
    if (_copWho()) head2.push('por ' + _copWho());
    if (typeof APP_VERSION !== 'undefined') head2.push('KIA EmLab v' + APP_VERSION);
    doc.text(head2.join('   ·   '), ML, y); y += 7;
    doc.setTextColor(0);

    // ── 2. Veredicto ──────────────────────────────────────────────────────────
    var decision = judgment ? judgment.decision : row.verdict;
    doc.setDrawColor(150); doc.setLineWidth(0.4);
    doc.rect(ML, y, CW, 18);
    doc.setFontSize(14); doc.setFont('helvetica', 'bold');
    if (decision === 'PASS') doc.setTextColor(19, 108, 58);
    else if (decision === 'FAIL') doc.setTextColor(179, 38, 30);
    else doc.setTextColor(138, 83, 0);
    doc.text(_copDecisionWord(decision), ML + 4, y + 8);
    doc.setTextColor(80); doc.setFontSize(8); doc.setFont('helvetica', 'normal');
    var basis = 'Basado en n = ' + row.n + ' ensayo(s)';
    if (row.tests && row.tests.length) {
        basis += ' entre ' + (row.tests[0].date || '').slice(0, 10) + ' y ' + (row.tests[row.tests.length - 1].date || '').slice(0, 10);
    }
    doc.text(basis, ML + 4, y + 14);
    doc.setTextColor(0);
    y += 22;

    if (preliminar) {
        doc.setFillColor(253, 236, 234); doc.setDrawColor(179, 38, 30);
        doc.rect(ML, y, CW, 11, 'FD');
        doc.setFontSize(9); doc.setFont('helvetica', 'bold'); doc.setTextColor(179, 38, 30);
        doc.text('PRELIMINAR — no corresponde a un juicio guardado', ML + 4, y + 5);
        doc.setFontSize(7); doc.setFont('helvetica', 'normal');
        doc.text('Refleja el estado en vivo al momento de generarlo. Para un expediente firmable, guarda el juicio en CoP → Validador.', ML + 4, y + 9);
        doc.setTextColor(0); y += 15;
    } else {
        doc.setFontSize(8); doc.setTextColor(100);
        doc.text('Juicio emitido el ' + (judgment.date || '').slice(0, 10) + (judgment.by ? ' por ' + judgment.by : ''), ML, y);
        doc.setTextColor(0); y += 6;
    }

    // [2.31.0] Ensayos aceptados que no entraron al juicio (p. ej. IWR fuera de rango):
    // se declaran en el expediente. Un juicio anterior a 2.31.0 no trae `excluded`.
    var _excl = (judgment && Array.isArray(judgment.excluded)) ? judgment.excluded
        : (!judgment ? copExcludedTests({ familyKey: key, allScopes: true }).map(function(x) { return { vin: x.vin, date: String(x.date || '').slice(0, 10), reason: x.text }; }) : []);
    if (_excl.length) {
        doc.setFontSize(7); doc.setTextColor(138, 83, 0);
        doc.splitTextToSize('Ensayos aceptados que NO entran al juicio (' + _excl.length + '): ' +
            _excl.map(function(x) { return x.vin + (x.date ? ' (' + x.date + ')' : '') + ' - ' + x.reason; }).join('; ') + '.', CW - 4)
            .forEach(function(ln) { brk(); doc.text(String(ln).replace(/\u2212/g, '-'), ML + 2, y); y += 3.4; });
        doc.setTextColor(0); y += 2;
    }
    var _stale = judgment ? copJudgmentStale(judgment) : [];
    if (_stale.length) {
        doc.setFontSize(7); doc.setTextColor(179, 38, 30);
        doc.splitTextToSize('ATENCION: este juicio incluye ' + _stale.length + ' ensayo(s) que hoy no cuentan para CoP (' +
            _stale.map(function(x) { return x.vin + ' - ' + x.text; }).join('; ') + '). Hay que guardar el juicio de nuevo.', CW - 4)
            .forEach(function(ln) { brk(); doc.text(String(ln).replace(/\u2212/g, '-'), ML + 2, y); y += 3.4; });
        doc.setTextColor(0); y += 2;
    }

    // ── 3. Aviso de riesgo (con su etiqueta honesta) ──────────────────────────
    h2('Vigilancia interna');
    doc.setFontSize(8); doc.setFont('helvetica', 'normal');
    doc.text('Nivel: ' + _copRiskUI(row.risk.level).label + '  ·  confianza ' + row.risk.confidence, ML + 2, y); y += 4;
    row.risk.reasons.forEach(function(rn) {
        brk(); doc.setTextColor(90);
        doc.splitTextToSize('- ' + rn.text, CW - 4).forEach(function(ln) { brk(); doc.text(ln, ML + 2, y); y += 3.6; });
        doc.setTextColor(0);
    });
    doc.setFontSize(7); doc.setTextColor(120);
    y += 1;
    doc.splitTextToSize('Aviso interno anticipado del laboratorio. No sustituye el veredicto estadistico ni constituye juicio regulatorio.', CW - 4)
       .forEach(function(ln) { brk(); doc.text(ln, ML + 2, y); y += 3.4; });
    doc.setTextColor(0); y += 4;

    // ── 4. Bases del juicio: límites CONGELADOS ───────────────────────────────
    h2('Bases del juicio — límites aplicados');
    var limitsUsed = (judgment && judgment.limitsUsed && judgment.limitsUsed.length)
        ? judgment.limitsUsed
        : (row.polls || []).map(function(p) { return { label: p.label, limit: p.limit, unit: p.unit }; });
    doc.setFontSize(7); doc.setFillColor(240); doc.rect(ML, y - 3.5, CW, 5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.text('Contaminante', ML + 2, y); doc.text('Límite', ML + 50, y); doc.text('Unidad', ML + 78, y); doc.text('Fuente', ML + 104, y);
    y += 4; doc.setFont('helvetica', 'normal');
    limitsUsed.forEach(function(l) {
        brk();
        doc.text(String(l.label), ML + 2, y);
        doc.text(String(l.limit), ML + 50, y);
        doc.text(String(l.unit || ''), ML + 78, y);
        doc.text(judgment ? 'congelado en el juicio' : 'perfil vigente', ML + 104, y);
        y += 4;
    });
    y += 2;
    if (row.limitsCheck && row.limitsCheck.mismatches && row.limitsCheck.mismatches.length) {
        doc.setTextColor(179, 38, 30); doc.setFontSize(7);
        doc.splitTextToSize('ATENCION: el limite aplicado no coincide con el perfil de la norma ' + (row.emissionReg || '') +
            '. El veredicto de esta familia no es válido hasta corregirlo.', CW - 4)
            .forEach(function(ln) { brk(); doc.text(ln, ML + 2, y); y += 3.4; });
        doc.setTextColor(0); y += 2;
    }

    // ── 5. Estadística por contaminante ───────────────────────────────────────
    // [3.15.0] Un juicio anterior a 3.15.0 se imprime con SU método (U contra A(n)/B(n) de R83):
    // es evidencia congelada y no se reinterpreta.
    var statRows = (judgment && judgment.stats && judgment.stats.length)
        ? judgment.stats
        : (row.polls || []).filter(function(p) { return p.stats; }).map(function(p) {
              return { poll: p.label, n: p.stats.n, mean: p.stats.mean, var: p.stats.var, df: p.stats.df,
                       passBound: p.stats.passBound, failBound: p.stats.failBound, decision: p.stats.decision };
          });
    var oldMethod = statRows.some(function(s) { return s && s.U !== undefined && s.passBound === undefined; });
    var num = function(v, d) { return v === null || v === undefined || isNaN(v) ? '—' : (Math.abs(Number(v)) >= 1e6 ? Number(v).toExponential(3) : Number(v).toFixed(d)); };
    h2(oldMethod ? 'Estadística por contaminante (muestreo secuencial, R83)' : 'Estadística por contaminante (UN R154 sección 2.1.1)');
    var statCols = oldMethod
        ? [[ML + 2, 'Gas'], [ML + 32, 'n'], [ML + 42, 'media'], [ML + 68, 's'], [ML + 92, 'U'], [ML + 112, 'A(n)'], [ML + 132, 'B(n)'], [ML + 152, 'Decisión']]
        : [[ML + 2, 'Gas'], [ML + 26, 'n'], [ML + 34, 'DF'], [ML + 44, 'Xtests'], [ML + 70, 'VAR'], [ML + 96, 'Pasa si <'], [ML + 124, 'Falla si >'], [ML + 152, 'Decisión']];
    doc.setFontSize(7); doc.setFillColor(240); doc.rect(ML, y - 3.5, CW, 5, 'F');
    doc.setFont('helvetica', 'bold');
    statCols.forEach(function(c) { doc.text(c[1], c[0], y); });
    y += 4; doc.setFont('helvetica', 'normal');
    statRows.forEach(function(s) {
        brk();
        if (s.decision === 'FAIL') doc.setTextColor(179, 38, 30);
        var cells = oldMethod
            ? [String(s.poll), String(s.n), num(s.mean, 5), num(s.s, 5), num(s.U, 3), num(s.a, 3), num(s.b, 3), _copDecisionWord(s.decision)]
            : [String(s.poll), String(s.n), num(s.df, 1), num(s.mean, 5), (s.var === null || s.var === undefined ? '—' : Number(s.var).toExponential(3)),
               num(s.passBound, 5), num(s.failBound, 5), _copDecisionWord(s.decision)];
        cells.forEach(function(t, k) { doc.text(t, statCols[k][0], y); });
        doc.setTextColor(0);
        y += 4;
    });
    y += 2;
    doc.setFontSize(7); doc.setTextColor(110);
    doc.text(oldMethod
        ? 'U = (media - L) * raiz(n) / s   ·   U <= A(n): concordante   ·   U >= B(n): no concordante   ·   entre A y B: ensayar otro vehiculo'
        : 'EM = medido x DF + KI   ·   pasa si Xtests < A*L - VAR/L   ·   falla si Xtests > A*L - ((n-3)/13)*VAR/L   ·   A = 1.05', ML + 2, y);
    doc.setTextColor(0); y += 6;

    // ── 6. Evidencia: VINes ───────────────────────────────────────────────────
    h2('Evidencia — vehículos ensayados');
    var gases = (row.polls || []).slice(0, 5);
    doc.setFontSize(7); doc.setFillColor(240); doc.rect(ML, y - 3.5, CW, 5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.text('VIN', ML + 2, y); doc.text('Fecha de prueba', ML + 42, y);
    gases.forEach(function(g, i) { doc.text(String(g.label).slice(0, 6), ML + 66 + i * 23, y); });
    y += 4; doc.setFont('helvetica', 'normal');
    (row.tests || []).forEach(function(t) {
        brk();
        doc.text(String(t.vin || '—').slice(0, 20), ML + 2, y);
        doc.text((t.date || '').slice(0, 10) || '—', ML + 42, y);
        gases.forEach(function(g, i) {
            var v = _copNum(t.values[g.field]);
            doc.text(v === null ? '—' : String(v), ML + 66 + i * 23, y);
        });
        y += 4;
    });
    if (!(row.tests || []).length) { doc.setTextColor(120); doc.text('Sin ensayos liberados con resultados finales.', ML + 2, y); doc.setTextColor(0); y += 4; }
    y += 4;

    // ── 7. CO2 vs declarado (solo Europa) — UN R154 §3.3.1 ────────────────────
    try {
        if (typeof homoVehicleData === 'function' && typeof copCo2CalcStats === 'function' &&
            (row.regionsArr || []).some(function(r) { return typeof homoIsEurope === 'function' && homoIsEurope(r); })) {
            var vins = (row.tests || []).map(function(t) { return t.vin; }).filter(Boolean);
            var co2rows = copCo2RowsFor(vins, key);
            if (co2rows.some(function(c) { return c.target != null || c.measured != null; })) {
                // Congelado si hay juicio guardado (reproducible), en vivo si no (PRELIMINAR,
                // igual que el resto del documento en ese caso).
                var co2Stats = (judgment && judgment.co2)
                    ? Object.assign({ x: [] }, judgment.co2)
                    : copCo2CalcStats(co2rows, copCo2Factors(key).fcf, copCo2Factors(key).evc);
                var xByVin = {};
                if (!judgment || !judgment.co2) (co2Stats.x || []).forEach(function(r) { xByVin[r.vin] = r.x; });

                h2('CO₂ vs valor declarado (' + (judgment && judgment.co2Source ? judgment.co2Source : 'UN R154 §3.3.1') + ')');
                doc.setFontSize(7); doc.setFont('helvetica', 'normal');
                if (co2Stats.decision && co2Stats.decision !== 'SIN DATOS') {
                    doc.text('Veredicto: ' + _copDecisionWord(co2Stats.decision) +
                        '   ·   X̄ = ' + co2Stats.mean.toFixed(4) +
                        '   ·   FCF = ' + co2Stats.fcf + '   ·   Evolution Factor = ' + co2Stats.evc +
                        '   ·   n=' + co2Stats.n, ML + 2, y);
                    y += 4;
                    var concl = (typeof copCo2ConclusionHTML === 'function') ? copCo2ConclusionHTML(co2Stats).replace(/<[^>]+>/g, '') : '';
                    if (concl) { doc.text(doc.splitTextToSize(concl, CW - 4), ML + 2, y); y += 8; }
                    // [2.31.0] En qué n decidió cada prueba (congelado o en vivo).
                    var _sq = (judgment && judgment.co2) ? (judgment.co2.sequence || null)
                        : (function() { var q = copCo2Sequence(co2rows, copCo2Factors(key).fcf, copCo2Factors(key).evc); return { first: q.first, continuedAfter: q.continuedAfter }; })();
                    if (_sq && _sq.first) {
                        var _sw = function(f) { return f ? 'decide en n=' + f.n + ' (' + _copDecisionWord(f.decision) + ')' : 'pide otro ensayo'; };
                        doc.text('Secuencia en orden de prueba: UN R154 ' + _sw(_sq.first.r154) + ' - Apendice I ' + _sw(_sq.first.appendixI) +
                            ((_sq.continuedAfter && (_sq.continuedAfter.r154 || _sq.continuedAfter.appendixI)) ? '. Se siguio ensayando despues de la decision: para la norma vale la primera.' : '.'), ML + 2, y);
                        y += 4;
                    }
                } else {
                    doc.text('Sin suficientes vehículos con CO2 medido y declarado a la vez para decidir (n<3).', ML + 2, y);
                    y += 5;
                }
                doc.setFillColor(240); doc.rect(ML, y - 3.5, CW, 5, 'F'); doc.setFont('helvetica', 'bold');
                ['VIN', 'MC code', 'medido', 'declarado', 'X norm.', 'desv.', 'f0', 'f1', 'f2', 'TM'].forEach(function(hh, i) {
                    doc.text(hh, ML + 2 + i * 18, y);
                });
                y += 4; doc.setFont('helvetica', 'normal');
                co2rows.forEach(function(c) {
                    brk();
                    var hg = c.homolog || {};
                    var dev = (typeof homoCo2Deviation === 'function') ? homoCo2Deviation(c.measured, c.target) : null;
                    var xVal = xByVin[c.vin];
                    [String(c.vin || '').slice(0, 11), hg.mcCode || '—',
                     c.measured == null ? '—' : Number(c.measured).toFixed(1),
                     c.target == null ? '—' : Number(c.target).toFixed(1),
                     xVal === undefined ? '—' : xVal.toFixed(4),
                     dev === null ? '—' : (dev >= 0 ? '+' : '') + dev.toFixed(1) + '%',
                     hg.f0 == null ? '—' : hg.f0, hg.f1 == null ? '—' : hg.f1,
                     hg.f2 == null ? '—' : hg.f2, hg.tm == null ? '—' : hg.tm
                    ].forEach(function(cell, i) { doc.text(String(cell), ML + 2 + i * 18, y); });
                    y += 4;
                });
                y += 2;
                doc.setFontSize(6.5); doc.setTextColor(110);
                doc.text('X normalizado = (CO2 medido x Evolution Factor x FCF) / CO2 declarado. Los f0/f1/f2 y el CO2 declarado', ML + 2, y); y += 3.2;
                doc.text('provienen del catalogo ICMS, no del certificado WVTA. Verificar contra el texto oficial (Reg. 2017/1151 Ap.I / R154).', ML + 2, y);
                doc.setTextColor(0); y += 6;
            }
        }
    } catch (e) { }

    // ── 8. Histórico de juicios ───────────────────────────────────────────────
    if (saved.length) {
        h2('Histórico de juicios de esta familia');
        doc.setFontSize(7); doc.setFillColor(240); doc.rect(ML, y - 3.5, CW, 5, 'F');
        doc.setFont('helvetica', 'bold');
        doc.text('Fecha', ML + 2, y); doc.text('n', ML + 32, y); doc.text('Decisión', ML + 44, y); doc.text('Emitido por', ML + 96, y);
        y += 4; doc.setFont('helvetica', 'normal');
        saved.forEach(function(j) {
            brk();
            doc.text((j.date || '').slice(0, 10), ML + 2, y);
            doc.text(String((j.vehicles || []).filter(function(v) { return v.vin; }).length), ML + 32, y);
            doc.text(_copDecisionWord(j.decision), ML + 44, y);
            doc.text(String(j.by || '—'), ML + 96, y);
            y += 4;
        });
        y += 4;
    }

    // ── 9. Advertencia regulatoria — textual, la misma de la pantalla ─────────
    brk(30);
    h2('Advertencia regulatoria');
    doc.setFontSize(7); doc.setFont('helvetica', 'normal'); doc.setTextColor(90);
    doc.splitTextToSize(
        'El juicio sigue UN R154 seccion 2.1.1 con los DF asignados (R83 / R154). Verificar contra el texto oficial ' +
        'del reglamento antes de su uso en homologacion real. La decision es independiente por contaminante: la familia se ' +
        'declara NO CONCORDANTE si cualquier contaminante lo es.', CW - 4)
        .forEach(function(ln) { brk(); doc.text(ln, ML + 2, y); y += 3.5; });
    doc.setTextColor(0); y += 6;

    // ── 10. Firmas ────────────────────────────────────────────────────────────
    brk(34);
    h2('Firmas');
    var bw = (CW - 8) / 3;
    ['Elaboró', 'Revisó', 'Aprobó'].forEach(function(rol, i) {
        var x = ML + i * (bw + 4);
        doc.setDrawColor(150); doc.rect(x, y, bw, 24);
        doc.setFontSize(7); doc.setTextColor(110);
        doc.text(rol, x + 2, y + 4);
        doc.setDrawColor(190);
        doc.line(x + 3, y + 15, x + bw - 3, y + 15);
        doc.text('Nombre y firma', x + 3, y + 18);
        doc.line(x + 3, y + 21.5, x + bw - 3, y + 21.5);
        doc.setTextColor(0);
    });
    y += 28;

    // Pie por página (segunda pasada: jsPDF necesita saber el total).
    var total = doc.getNumberOfPages();
    for (var pg = 1; pg <= total; pg++) {
        doc.setPage(pg);
        doc.setFontSize(6.5); doc.setTextColor(130);
        doc.text('Pagina ' + pg + ' de ' + total + '  ·  CoP ' + row.label + '  ·  ' + _copToday() +
                 (preliminar ? '  ·  PRELIMINAR' : ''), ML, H - 8);
        doc.setTextColor(0);
    }

    doc.save('CoP_Expediente_' + _copFileSafe(row.label) + '_' + _copToday() + '.pdf');
    if (typeof showToast === 'function') showToast('Expediente generado', 'success');
    if (typeof auditLog === 'function') {
        auditLog('cop', 'dossier_exported', { type: 'cop', label: row.label },
                 'Expediente PDF' + (preliminar ? ' (preliminar)' : ' del juicio del ' + (judgment.date || '').slice(0, 10)));
    }
}

// [3.24.0] La ayuda del alcance se arma de COP_HQ_RULES al abrirla: un texto escrito a mano
// se quedó diciendo "EURO-5, EURO-6E y PRE-EURO 7" después de que el alcance cambió (3.22.0).
if (typeof CASCADE_TOOLTIPS !== 'undefined' && CASCADE_TOOLTIPS['cop-scope-help']) {
    Object.defineProperty(CASCADE_TOOLTIPS['cop-scope-help'], 'text', { enumerable: true, configurable: true, get: function() {
        var alc = (typeof copScopeLabel === 'function') ? copScopeLabel() : '';
        return 'El laboratorio hace Conformidad de Producción sobre: ' + (alc || 'las parejas región + norma de corporativo') + '. ' +
               'Solo cuentan las pruebas registradas como CoP · Emisiones. El resto del catálogo se prueba, pero no entra al juicio de ' +
               'conformidad: aquí se listan esas configuraciones para que quede claro qué NO cubre esta pantalla.';
    } });
}
