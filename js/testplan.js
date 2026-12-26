// ╔══════════════════════════════════════════════════════════════════════╗
// ║  KIA EmLab — Test Plan Manager Module                              ║
// ╚══════════════════════════════════════════════════════════════════════╝

// ── [Fase 2.1] Debounced render wrappers for search inputs ──
var _tpDebouncedDashRender = debounce(tpRenderDashTable, 250);
var _tpDebouncedRender = debounce(tpRender, 250);

// ── [Fase 2.4] Memoization cache for expensive TP calculations ──
var _tpCache = { planHash: null, families: null, analysis: null };
function _tpInvalidateCache() { _tpCache.planHash = null; }
function _tpGetPlanHash() {
    if (!tpState || !tpState.planData) return '';
    // [2.31.0] + _tpCopUsableRev: si un ensayo deja de servir para CoP, el conteo cambia.
    return tpState.planData.length + '_' + tpState.testedList.length + '_' + (tpState._lastSave || 0) + '_' + (_tpCopUsableRev || 0) + '_' + tpCopReqRev();
}

// ======================================================================
// WEEKLY PLAN HELPERS
// ======================================================================
function tpRemoveWeeklyItem(wk, idx) {
    var _n = _tpIdx(wk, idx);
    if (!_n) return _tpRefLost();
    wk = _n.weekIdx; idx = _n.itemIdx;
    var _plan = _n.plan;
    var _lbl = _n.item.desc || '';
    var _pid = tpPlanId(_plan), _uid = _n.item.uid;
    showConfirmDialog({ title: '⚠️ Quitar del plan', message: '¿Quitar del plan?', type: 'warning', confirmText: 'Sí', cancelText: 'Cancelar' }).then(function(ok) {
        if (!ok) return;
        // [2.22.0] Por identidad, no por el índice de cuando se abrió el diálogo.
        var r = tpRemoveWeeklyItemNow(_pid, _uid != null ? _uid : idx);
        if (!r.ok) { if (typeof showToast === 'function') showToast(r.reason, 'error'); return; }
        tpRender();
    });
}

/**
 * [3.18.0] Marca de borrado de una fila (`plan.removedItems[uid]`). La fusión entre equipos es
 * aditiva: sin la marca, una fila quitada regresaba desde otro equipo que la seguía teniendo.
 * Devolverla deja `removed:false` con fecha más nueva (la marca nunca se borra: gana la más
 * reciente, fbPlanRowMarksUnion). Todo camino que saque una fila de `plan.items` la llama.
 */
function tpRowMarkSet(plan, uid, removed) {
    if (!plan || uid === undefined || uid === null || uid === '') return;
    if (!plan.removedItems || typeof plan.removedItems !== 'object') plan.removedItems = {};
    plan.removedItems[uid] = { removed: !!removed, at: new Date().toISOString(),
        by: (typeof authGetCurrentUserName === 'function') ? authGetCurrentUserName('') : '' };
}

/**
 * [3.18.0] Tras restaurar una foto del plan (Deshacer): las marcas no retroceden. Una fila que
 * la foto devuelve se marca devuelta, y una que la foto quita se marca quitada — si no, la
 * fusión con los otros equipos desharía el Deshacer (o lo ignoraría).
 * `antes` = weeklyPlans justo antes de restaurar.
 */
function tpRowMarksAfterRestore(antes) {
    var previo = {};
    (antes || []).forEach(function(p) { if (p) previo[tpPlanId(p)] = p; });
    (tpState.weeklyPlans || []).forEach(function(p) {
        var q = p && previo[tpPlanId(p)];
        if (!q) return;
        var marcas = (typeof fbPlanRowMarksUnion === 'function') ? fbPlanRowMarksUnion(p.removedItems, q.removedItems)
            : Object.assign({}, p.removedItems || {}, q.removedItems || {});
        var ahora = {};
        (p.items || []).forEach(function(it) { if (it && it.uid) ahora[it.uid] = true; });
        var tenia = {};
        (q.items || []).forEach(function(it) { if (it && it.uid) tenia[it.uid] = true; });
        p.removedItems = marcas;
        Object.keys(ahora).forEach(function(uid) { if (marcas[uid] && marcas[uid].removed) tpRowMarkSet(p, uid, false); });
        Object.keys(tenia).forEach(function(uid) { if (!ahora[uid]) tpRowMarkSet(p, uid, true); });
        if (!Object.keys(p.removedItems).length) delete p.removedItems;
    });
}

/**
 * [2.22.0] ÚNICO escritor de "quitar una prueba del plan". Sin diálogo: lo llaman
 * tpRemoveWeeklyItem (tras su confirmación) y la revisión de la semana (la ficha
 * "Quitar" + Guardar es la confirmación). Acción destructiva: undoPush + auditoría.
 * Devuelve {ok, item, atIdx, planId} — lo que hace falta para devolverla.
 */
function tpRemoveWeeklyItemNow(planRef, itemRef, opts) {
    opts = opts || {};
    var _n = _tpIdx(planRef, itemRef);
    if (!_n) return { ok: false, reason: 'No se encontró esa prueba (el plan cambió).' };
    if (typeof undoPush === 'function') undoPush('testplan', 'Quitar del plan semanal');
    var item = _n.plan.items.splice(_n.itemIdx, 1)[0];
    tpRowMarkSet(_n.plan, item && item.uid, true);
    tpBoardInvalidate();
    _tpTouchPlan(_n.weekIdx);
    if (typeof auditLog === 'function') {
        auditLog('tp', 'week_item_removed', { type: 'plan', label: item.desc || '' },
                 'Semana del ' + (_n.plan.weekDate || '—') + (opts.via ? ' · ' + opts.via : ''));
    }
    return { ok: true, item: item, atIdx: _n.itemIdx, planId: tpPlanId(_n.plan) };
}

/**
 * [2.22.0] Devolver una prueba quitada: reinserta ESE objeto (mismo uid, misma
 * posición). No es "agregar otra": conserva origen, cola y propósito. Se niega si
 * el uid ya volvió (dos toques no duplican).
 */
function tpRestoreWeeklyItem(planRef, item, atIdx) {
    var _n = _tpIdx(planRef);
    if (!_n || !item) return { ok: false, reason: 'No se encontró esa semana (el plan cambió).' };
    var plan = _n.plan;
    if (!Array.isArray(plan.items)) plan.items = [];
    if (item.uid && plan.items.some(function(it) { return it && it.uid === item.uid; })) {
        return { ok: false, reason: 'Esa prueba ya está en la semana.' };
    }
    var at = Math.max(0, Math.min(plan.items.length, typeof atIdx === 'number' ? atIdx : plan.items.length));
    plan.items.splice(at, 0, item);
    tpRowMarkSet(plan, item.uid, false);
    tpBoardInvalidate();
    _tpTouchPlan(_n.weekIdx);
    if (typeof auditLog === 'function') {
        auditLog('tp', 'week_item_restored', { type: 'plan', label: item.desc || '' }, 'Semana del ' + (plan.weekDate || '—'));
    }
    return { ok: true };
}

/**
 * Asigna a un item el primer par (preacon → prueba) con lugar libre en la semana.
 * NO se usa tpAssignSchedule aquí: baraja, así que reprogramaría toda una semana
 * ya publicada solo por agregar un vehículo.
 */
function tpAssignSlotForItem(plan, item) {
    var slots = tpBuildTestSlots(plan.workDays || window._tpWorkDays || {});
    var perSlot = Math.max(1, parseInt(tpState.vehiclesPerSlot, 10) || 1);
    var count = {};
    (plan.items || []).forEach(function(it) { if (it.testDay) count[it.testDay] = (count[it.testDay] || 0) + 1; });
    for (var i = 0; i < slots.length; i++) {
        if ((count[slots[i].test] || 0) < perSlot) {
            item.preconDay = slots[i].precon; item.testDay = slots[i].test;
            item.preconLabel = slots[i].preconLabel; item.testLabel = slots[i].testLabel;
            item.unscheduled = false;
            return true;
        }
    }
    item.preconDay = null; item.testDay = null;
    item.preconLabel = null; item.testLabel = null;
    item.unscheduled = true;
    return false;
}


// ======================================================================
// EXPORT WEEKLY PLAN (Share/Clipboard)
// ======================================================================
function tpExportWeeklyPlan(wk) {
    var _n = _tpIdx(wk);
    if (!_n) return _tpRefLost();
    wk = _n.weekIdx;
    const plan = _n.plan;
    const dt = plan.weekDate ? new Date(plan.weekDate + 'T12:00:00').toLocaleDateString('es-MX',{day:'numeric',month:'long',year:'numeric'}) : new Date(plan.created).toLocaleDateString('es-MX',{day:'numeric',month:'long',year:'numeric'});
    const done = plan.items.filter(i=>i.completed).length;
    const carryover = plan.items.filter(i=>i.status==='carryover').length;
    let t = `PLAN SEMANAL #${wk+1}\nSemana del: ${dt}\n${done}/${plan.items.length} completadas${carryover > 0 ? ' | ' + carryover + ' carryover' : ''}\n${'─'.repeat(28)}\n\n`;
    plan.items.forEach((item, i) => {
        const schedStr = item.testLabel ? ` [Preacon ${item.preconLabel} → Prueba ${item.testLabel}]` : '';
        const statusIcon = item.completed ? '[X]' : item.status === 'carryover' ? '[C]' : '[ ]';
        t += `${statusIcon} ${i+1}. ${item.desc}\n    ${item.rgn||'?'} | ${item.reg||'?'}${item.manual?' (obligatoria)':''}${item.carriedOver?' (carryover)':''}${schedStr}\n\n`;
    });
    t += `${'─'.repeat(28)}\nKIA EmLab ${new Date().toLocaleString('es-MX')}`;
    if (navigator.share) {
        navigator.share({ title: 'Plan Semanal #'+(wk+1), text: t }).catch(() => {
            navigator.clipboard.writeText(t).then(() => showToast('Copiado al portapapeles', 'success'));
        });
    } else {
        navigator.clipboard.writeText(t).then(() => showToast('Copiado al portapapeles', 'success'));
    }
}

// ======================================================================
// PLAN VS ACTUAL + CARRY-OVER
// ======================================================================
function tpRenderPlanActual(el) {
    const plans = tpState.weeklyPlans || [];
    if (plans.length === 0) { el.innerHTML = '<div class="tp-card" style="text-align:center;padding: var(--space-3xl);color:var(--tp-dim);">No hay planes generados.<br><button class="tp-btn tp-btn-primary" onclick="tpOpenArmar();" style="margin-top: var(--space-md);">🎛️ Armar la semana</button></div>'; return; }
    const wData = plans.map((w,i) => {
        const t = w.items.length, d = w.items.filter(x=>x.completed).length, co = w.items.filter(x=>x.status==='carryover').length;
        return { week:i+1, total:t, done:d, carryover:co, pct:t>0?Math.round(d/t*100):0, created:w.created, weekDate:w.weekDate, accepted:w.accepted };
    });
    const avgPct = Math.round(wData.reduce((s,w)=>s+w.pct,0)/wData.length);
    const totDone = wData.reduce((s,w)=>s+w.done,0);
    const avgVel = (totDone/wData.length).toFixed(1);
    const lastAcc = [...plans].reverse().find(p=>p.accepted);
    const carry = lastAcc ? lastAcc.items.filter(i=>!i.completed) : [];

    el.innerHTML = `
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(100px,1fr));gap: var(--space-sm);margin-bottom: var(--space-md);">
        <div class="tp-metric"><div class="tp-metric-val" style="color:var(--tp-blue)">${plans.length}</div><div class="tp-metric-label">Semanas</div></div>
        <div class="tp-metric"><div class="tp-metric-val" style="color:var(--tp-green)">${totDone}</div><div class="tp-metric-label">Completadas</div></div>
        <div class="tp-metric"><div class="tp-metric-val" style="color:var(--tp-amber)">${avgPct}%</div><div class="tp-metric-label">Cumplimiento</div></div>
        <div class="tp-metric"><div class="tp-metric-val" style="color:var(--tp-blue)">${avgVel}</div><div class="tp-metric-label">Vel (pruebas/sem)</div></div>
    </div>
    ${carry.length>0?`
    <div class="tp-card" style="border-left:3px solid var(--tp-red);">
        <div class="tp-card-title"><span style="color:var(--tp-red);font-size: var(--fs-sm);">🔄 Carry-over (${carry.length} pendientes)</span>
        <button class="tp-btn tp-btn-primary" onclick="tpCarryOver()" style="font-size: var(--fs-sm);">Agregar al próximo</button></div>
        ${carry.map(c=>`<div style="padding: var(--space-2xs) var(--space-sm);font-size: var(--fs-xs);color:var(--tp-amber);border:1px solid var(--tp-border);border-radius: var(--radius-md);margin-bottom: var(--space-2xs);">${c.desc}</div>`).join('')}
    </div>`:''}
    <div class="tp-card">
        <div class="tp-card-title"><span>Cumplimiento</span></div>
        <div style="display:flex;align-items:flex-end;gap: var(--space-2xs);height:100px;padding:8px 0;">
            ${wData.map(w=>`
            <div style="flex:1;display:flex;flex-direction:column;align-items:center;gap: var(--space-2xs);">
                <span style="font-size: var(--fs-sm);font-weight:700;color:${w.pct===100?'var(--tp-green)':w.pct>=50?'var(--tp-amber)':'var(--tp-red)'};">${w.pct}%</span>
                <div style="width:100%;max-width:35px;background:var(--tp-border);border-radius: var(--radius-md);height:65px;position:relative;overflow:hidden;">
                    <div style="position:absolute;bottom:0;width:100%;height:${w.pct}%;background:${w.pct===100?'var(--tp-green)':w.pct>=50?'var(--tp-amber)':'var(--tp-red)'};border-radius: var(--radius-md);"></div>
                </div>
                <span style="font-size: var(--fs-xs);color:var(--tp-dim);">S${w.week}</span>
            </div>`).join('')}
        </div>
    </div>
    <div class="tp-card">
        <div class="tp-card-title"><span>Detalle</span></div>
        <div style="overflow-x:auto;">
        <table class="tp-table" style="width:100%;">
            <thead><tr><th>Sem</th><th>Fecha</th><th>Plan</th><th>OK</th><th>%</th><th></th></tr></thead>
            <tbody>${wData.map(w=>`<tr>
                <td style="font-weight:700;">S${w.week}</td>
                <td style="font-size: var(--fs-xs);">${new Date(w.created).toLocaleDateString('es-MX',{day:'numeric',month:'short'})}</td>
                <td>${w.total}</td>
                <td style="font-weight:700;color:${w.done===w.total?'var(--tp-green)':'var(--tp-red)'};">${w.done}</td>
                <td><div class="tp-bar" style="width:40px;"><div class="tp-bar-fill" style="width:${w.pct}%;background:${w.pct===100?'var(--tp-green)':'var(--tp-amber)'}"></div><span class="tp-bar-text" style="font-size: var(--fs-xs);">${w.pct}%</span></div></td>
                <td><button class="tp-btn tp-btn-ghost" onclick="tpExportWeeklyPlan(${w.week-1})" style="font-size: var(--fs-sm);">📤</button></td>
            </tr>`).join('')}</tbody>
        </table></div>
    </div>`;
}

function tpCarryOver() {
    const plans = tpState.weeklyPlans || [];
    const last = [...plans].reverse().find(p=>p.accepted);
    if (!last) { showToast('No hay plan aceptado previo', 'warning'); return; }
    const inc = last.items.filter(i=>!i.completed);
    if (inc.length===0) { showToast('Todo completado', 'success'); return; }
    window._tpWeeklyManualPicks = window._tpWeeklyManualPicks || [];
    inc.forEach(i => { if (!window._tpWeeklyManualPicks.includes(i.desc)) window._tpWeeklyManualPicks.push(i.desc); });
    tpOpenArmar();
    showToast(inc.length + ' pendientes agregadas como obligatorias.', 'info');
}

// ======================================================================
// CONFIG PANEL
// ======================================================================

function tpRenderPlanHistory(el) {
    var diff = tpState.lastDiff || null;
    var history = tpState.planHistory || [];

    var html = '<div class="tp-card"><div class="tp-card-title"><span>Historial de Importaciones</span></div>';
    if (history.length === 0) {
        html += '<div style="text-align:center;padding: var(--space-xl);color:var(--tp-dim);font-size: var(--fs-sm);">Sin historial previo.</div>';
    } else {
        html += '<table class="tp-table" style="width:100%;"><thead><tr><th>Fecha</th><th>Configs</th><th>Vol Total</th></tr></thead><tbody>';
        history.forEach(function(h) {
            html += '<tr><td style="font-size: var(--fs-xs);">' + new Date(h.date).toLocaleDateString('es-MX',{day:'numeric',month:'short',year:'numeric'}) + '</td><td>' + h.configCount + '</td><td>' + h.totalVol.toLocaleString() + '</td></tr>';
        });
        html += '</tbody></table>';
    }
    html += '</div>';

    if (diff) {
        html += '<div class="tp-card" style="border-left:3px solid var(--tp-blue);">';
        html += '<div class="tp-card-title"><span>Ultimo Cambio (' + new Date(tpState.lastDiffDate||'').toLocaleDateString('es-MX',{day:'numeric',month:'short'}) + ')</span></div>';

        html += '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(75px,1fr));gap: var(--space-xs);margin-bottom: var(--space-sm);">';
        html += '<div class="tp-metric"><div class="tp-metric-val" style="color:var(--tp-green)">' + diff.added.length + '</div><div class="tp-metric-label">Nuevas</div></div>';
        html += '<div class="tp-metric"><div class="tp-metric-val" style="color:var(--tp-red)">' + diff.removed.length + '</div><div class="tp-metric-label">Retiradas</div></div>';
        html += '<div class="tp-metric"><div class="tp-metric-val" style="color:var(--ok-text)">' + diff.volUp.length + '</div><div class="tp-metric-label">Vol +</div></div>';
        html += '<div class="tp-metric"><div class="tp-metric-val" style="color:var(--danger-text)">' + diff.volDown.length + '</div><div class="tp-metric-label">Vol -</div></div>';
        html += '</div>';

        if (diff.monthsDetected) {
            html += '<div style="font-size: var(--fs-xs);color:var(--tp-dim);margin-bottom: var(--space-sm);padding: var(--space-sm) var(--space-sm);background:var(--tp-bg);border-radius: var(--radius-lg);">';
            html += '📅 Meses detectados en el CSV: ' + (diff.monthsDetected.length ? diff.monthsDetected.join(', ') : '<span style="color:var(--tp-amber);">ninguno</span>');
            if (diff.unrecognizedCols && diff.unrecognizedCols.length > 0) {
                html += '<br>⚠ Columnas no reconocidas (ni campo conocido ni formato de mes): ' + diff.unrecognizedCols.join(', ');
            }
            html += '</div>';
        }

        if (diff.volUp.length > 0) {
            html += '<div style="margin-bottom: var(--space-sm);"><div style="font-size: var(--fs-sm);font-weight:700;color:var(--ok-text);margin-bottom: var(--space-2xs);">\u{1F4C8} Subieron volumen</div>';
            diff.volUp.slice(0,20).forEach(function(d) {
                html += '<div style="display:flex;justify-content:space-between;padding: var(--space-2xs) var(--space-sm);font-size: var(--fs-xs);border:1px solid rgba(16,185,129,0.2);border-radius: var(--radius-md);margin-bottom: var(--space-2xs);background:rgba(16,185,129,0.05);">';
                html += '<span style="color:var(--tp-amber);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:60%;">' + d.desc + '</span>';
                html += '<span><span style="color:var(--tp-dim);">' + d.oldVol.toLocaleString() + '</span> \u2192 <span style="color:var(--ok-text);font-weight:700;">' + d.newVol.toLocaleString() + '</span></span></div>';
            });
            html += '</div>';
        }

        if (diff.volDown.length > 0) {
            html += '<div style="margin-bottom: var(--space-sm);"><div style="font-size: var(--fs-sm);font-weight:700;color:var(--danger-text);margin-bottom: var(--space-2xs);">\u{1F4C9} Bajaron volumen</div>';
            diff.volDown.slice(0,20).forEach(function(d) {
                html += '<div style="display:flex;justify-content:space-between;padding: var(--space-2xs) var(--space-sm);font-size: var(--fs-xs);border:1px solid rgba(239,68,68,0.2);border-radius: var(--radius-md);margin-bottom: var(--space-2xs);background:rgba(239,68,68,0.05);">';
                html += '<span style="color:var(--tp-amber);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:60%;">' + d.desc + '</span>';
                html += '<span><span style="color:var(--tp-dim);">' + d.oldVol.toLocaleString() + '</span> \u2192 <span style="color:var(--danger-text);font-weight:700;">' + d.newVol.toLocaleString() + '</span></span></div>';
            });
            html += '</div>';
        }

        if (diff.added.length > 0) {
            html += '<div style="margin-bottom: var(--space-sm);"><div style="font-size: var(--fs-sm);font-weight:700;color:var(--tp-green);margin-bottom: var(--space-2xs);">\u{1F195} Nuevas</div>';
            diff.added.slice(0,15).forEach(function(c) {
                html += '<div style="padding: var(--space-2xs) var(--space-sm);font-size: var(--fs-xs);color:var(--tp-green);border:1px solid rgba(16,185,129,0.2);border-radius: var(--radius-md);margin-bottom: var(--space-2xs);">' + c.desc + ' \u2014 ' + c.total.toLocaleString() + ' uds</div>';
            });
            if (diff.added.length > 15) html += '<div style="font-size: var(--fs-xs);color:var(--tp-dim);">... y ' + (diff.added.length-15) + ' mas</div>';
            html += '</div>';
        }

        if (diff.removed.length > 0) {
            html += '<div><div style="font-size: var(--fs-sm);font-weight:700;color:var(--tp-red);margin-bottom: var(--space-2xs);">\u{1F5D1} Retiradas (conservadas vol=0)</div>';
            diff.removed.slice(0,15).forEach(function(c) {
                html += '<div style="padding: var(--space-2xs) var(--space-sm);font-size: var(--fs-xs);color:var(--tp-red);opacity:0.7;border:1px solid rgba(239,68,68,0.2);border-radius: var(--radius-md);margin-bottom: var(--space-2xs);">' + c.desc + '</div>';
            });
            html += '</div>';
        }

        html += '</div>';
    } else {
        html += '<div class="tp-card" style="text-align:center;padding: var(--space-xl);color:var(--tp-dim);">Importa un plan actualizado para ver cambios.</div>';
    }

    el.innerHTML = html;
}


// ======================================================================
// RA: OUTLIER DETECTION
// ======================================================================


// ╔══════════════════════════════════════════════════════════════════════╗
// ║  [M16] TEST PLAN MANAGER — ENGINE                                  ║
// ╚══════════════════════════════════════════════════════════════════════╝

const TP_PURPOSES_VALID = ['Correlacion', 'Investigacion', 'COP-Emisiones', 'EO-Emisiones', 'COP-OBD2', 'EO-OBD2', 'ND-Emisiones', 'ND-OBD2'];
// [v23.1] Los tres propósitos de OBD2. Va JUNTO a la lista de arriba y no más abajo:
// `_tpEnsureState()` corre al parsear el archivo y llama a `tpReqPurposes()`, así que
// una `var` declarada después estaría hoisted pero en `undefined` y la app no arrancaría.
const TP_PURPOSES_OBD = ['COP-OBD2', 'EO-OBD2', 'ND-OBD2'];
const TP_MONTHS = ['Feb-26','Mar-26','Apr-26','May-26','Jun-26','Jul-26']; // semilla por defecto; los meses reales viven en tpState.months (dinámicos)

// ── Meses de producción dinámicos (etiquetas 'MMM-YY') ──
var _TP_MON_ABBR = { jan:1,feb:2,mar:3,apr:4,may:5,jun:6,jul:7,aug:8,sep:9,sept:9,oct:10,nov:11,dec:12,
                     ene:1,abr:4,ago:8,dic:12,
                     enero:1,febrero:2,marzo:3,abril:4,mayo:5,junio:6,julio:7,agosto:8,septiembre:9,setiembre:9,octubre:10,noviembre:11,diciembre:12,
                     january:1,february:2,march:3,april:4,june:6,july:7,august:8,september:9,october:10,november:11,december:12 };
var _TP_MON_NAMES = ['','Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
// v16.2: formatos más tolerantes — antes solo "Feb-26" (3-4 letras + guión opcional + 2
// dígitos); ahora también espacio como separador, nombre completo (Agosto/August), año de
// 4 dígitos (Ago-2026) y formato ISO "2026-08" — para que un CSV con encabezados de mes en
// otro formato SÍ se reconozca en vez de desaparecer silenciosamente de tpMonths().
function _tpParseMonthLabel(label) {
    var s = (label == null ? '' : String(label)).trim();
    var m = /^([A-Za-z]{3,10})[-\s]?(\d{2}|\d{4})$/.exec(s);
    if (m) {
        var word = m[1].toLowerCase();
        var mo = _TP_MON_ABBR[word] || _TP_MON_ABBR[word.slice(0, 4)] || _TP_MON_ABBR[word.slice(0, 3)];
        if (mo) {
            var yy = parseInt(m[2], 10);
            if (yy > 99) yy = yy % 100;
            return { mo: mo, yy: yy, key: yy * 12 + mo };
        }
    }
    var iso = /^(\d{4})[-\/](\d{1,2})$/.exec(s);
    if (iso) {
        var moN = parseInt(iso[2], 10);
        if (moN >= 1 && moN <= 12) {
            var yy2 = parseInt(iso[1], 10) % 100;
            return { mo: moN, yy: yy2, key: yy2 * 12 + moN };
        }
    }
    return null;
}
function _tpIsMonthLabel(label) { return !!_tpParseMonthLabel(label); }
function _tpCanonMonth(label) {
    var p = _tpParseMonthLabel(label);
    return p ? (_TP_MON_NAMES[p.mo] + '-' + String(p.yy).padStart(2, '0')) : label;
}
function _tpSortMonths(labels) {
    return labels.slice().sort(function(a, b) {
        var pa = _tpParseMonthLabel(a), pb = _tpParseMonthLabel(b);
        return (pa ? pa.key : 0) - (pb ? pb.key : 0);
    });
}
function tpMonths() { return (tpState.months && tpState.months.length) ? tpState.months : TP_MONTHS; }

// v16.2: ¿lleva 3+ meses seguidos (los más recientes) sin volumen planeado? cfg.m está
// alineado posicionalmente con tpMonths() (ya ordenado cronológicamente en el import).
function tpIsDormant(cfg) {
    if (!cfg || !cfg.m || cfg.m.length < 3 || tpMonths().length < 3) return false;
    return cfg.m.slice(-3).every(function(v) { return !v; });
}

const TP_LS_KEY = 'kia_testplan_v1';

let tpState = safeParse(TP_LS_KEY, null) || {
    planData: [],        // production plan configs
    testedList: [],
    weeklyPlans: [],
    planHistory: [],
    weekHistory: [],     // archived accepted weeks for historical consultation
    lastDiff: null,      // [{configText, date, note, source, purpose}]
    rules: [
        {id:1,region:"USA",regulation:"SULEV 30",ratio:3,per:1000,label:"USA / SULEV 30"},
        {id:2,region:"USA",regulation:"*",ratio:3,per:1000,label:"USA / Otros"},
        {id:3,region:"CANADA",regulation:"*",ratio:3,per:1000,label:"Canada"},
        {id:4,region:"EUROPE",regulation:"EURO-6C",ratio:4,per:1000,label:"Europe / EURO-6C"},
        {id:5,region:"EUROPE",regulation:"*",ratio:3,per:1000,label:"Europe / Otros"},
        {id:6,region:"MEXICO",regulation:"*",ratio:2,per:1000,label:"Mexico"},
        {id:7,region:"GENERAL",regulation:"EURO-6C",ratio:3,per:1000,label:"General / EURO-6C"},
        {id:8,region:"GENERAL",regulation:"*",ratio:2,per:1000,label:"General / Otros"},
        {id:9,region:"MIDDLE EAST",regulation:"*",ratio:2,per:1000,label:"Middle East"},
        {id:10,region:"BRAZIL",regulation:"*",ratio:2,per:1000,label:"Brazil"},
        {id:11,region:"AUSTRALIA",regulation:"*",ratio:2,per:1000,label:"Australia"},
        {id:12,region:"*",regulation:"*",ratio:1,per:1000,label:"Por defecto (todo lo demás)"},
    ],
    weights: { volume:35, compliance:25, region:20, newConfig:10, urgency:10 },
    regionPriority: { EUROPE:100, USA:90, CANADA:80, GENERAL:60, MEXICO:55, 'MIDDLE EAST':50, BRAZIL:50, RUSSIA:45, AUSTRALIA:40, '*':50 },
    familyOverrides: {}, // { [familyKey]: {criticality:'critical'|'high'|'normal', deadline:'YYYY-MM-DD', note} }
    configOverrides: {}, // { [configDesc]: {deadline:'YYYY-MM-DD'} } — deadline particular por variante
    fixedPlan: null,     // {date, plan[]}
    fixedWeeklyPlan: null, // {fixedDate, capacity, numWeeks, weeks[{week, items[{desc,completed,...}]}]}
    capacity: 8,
    weeks: 4,
    activeTab: 'tp-dashboard',
    planImportDate: null,
    rulePresets: [],
};
// ═══════════════════════════════════════════════════════════════════════════════
// [v20] BLINDAJE DE tpState — LA garantía de que la plataforma Plan abre
//
// `tpState = safeParse(TP_LS_KEY, null) || { ...defaults }` (arriba): los defaults
// del literal **solo aplican en un dispositivo virgen**. Con cualquier estado
// guardado se salta el objeto entero y solo rellenan los `if (!tpState.x)` de
// abajo — y `planData`, `testedList`, `rules` y `weights` NO estaban entre ellos.
//
// Eso no es teórico: `_fbPullSeed` hace `tpState = remoteData` y solo preserva una
// lista fija, así que un pull desde un dispositivo con código viejo (o cualquier
// remoto sin esas claves) deja `tpState.weights` en `undefined` y revienta la
// cadena tpPriorityScore → tpGetAnalysis → tpCoverageSummary → tpUpdateBadges →
// **switchPlatform**: la pestaña Plan deja de abrir por completo. Reproducido.
//
// REGLA: toda clave nueva de tpState que se lea con `.algo` se registra AQUÍ, no
// solo en el literal de defaults.
// ═══════════════════════════════════════════════════════════════════════════════
function _tpEnsureState() {
    if (!Array.isArray(tpState.planData))    tpState.planData = [];
    if (!Array.isArray(tpState.testedList))  tpState.testedList = [];
    if (!Array.isArray(tpState.weeklyPlans)) tpState.weeklyPlans = [];
    if (!Array.isArray(tpState.planHistory)) tpState.planHistory = [];
    if (!Array.isArray(tpState.weekHistory)) tpState.weekHistory = [];
    if (!Array.isArray(tpState.rulePresets)) tpState.rulePresets = [];
    if (!Array.isArray(tpState.deletedPlans)) tpState.deletedPlans = [];
    // [2.33.0] Lo borrado no regresa y toda semana es un lunes (también tras cada pull).
    _tpNormalizePlans();
    // [3.26.0] Un pull puede traer el plan con el Modelo vacío (CSV de producción).
    if (typeof allConfigurations !== 'undefined' && allConfigurations.length) tpRepairPlanModels();

    // [v23.2] Resembrar la CONFIGURACIÓN nunca es silencioso en un laboratorio que ya
    // tiene datos.
    //
    // En un dispositivo virgen resembrar es correcto y no hay nada que avisar. Pero
    // `_tpEnsureState()` también corre después de cada pull (vía `_fbTpUISync`), y ahí
    // resembrar significa que el remoto NO traía esas claves: hasta v23.2 eso devolvía
    // en silencio las reglas de ratio y los pesos a VALORES DE FÁBRICA, que es
    // exactamente lo que fija el REQ y la cobertura de todo el laboratorio. Nadie se
    // enteraba: ni error, ni toast, ni entrada de auditoría.
    // Ahora la lista de preservación de `_fbPullSeed` evita la pérdida, y este aviso es
    // la red por si algún camino nuevo vuelve a caer aquí.
    var _yaConfigurado = (tpState.planData && tpState.planData.length > 0);
    var _resembrado = [];

    if (!Array.isArray(tpState.rules) || !tpState.rules.length) {
        if (_yaConfigurado) _resembrado.push('reglas de ratio');
        tpState.rules = tpDefaultRules();
    }
    if (!tpState.weights || typeof tpState.weights !== 'object') {
        if (_yaConfigurado) _resembrado.push('pesos de prioridad');
        tpState.weights = { volume:35, compliance:25, region:20, newConfig:10, urgency:10 };
    }
    if (tpState.weights.region === undefined) tpState.weights.region = 0; // no rompe sumas viejas
    if (!tpState.regionPriority || typeof tpState.regionPriority !== 'object') {
        if (_yaConfigurado) _resembrado.push('prioridad por región');
        tpState.regionPriority = { EUROPE:100, USA:90, CANADA:80, GENERAL:60, MEXICO:55, 'MIDDLE EAST':50, BRAZIL:50, RUSSIA:45, AUSTRALIA:40, '*':50 };
    }

    if (_resembrado.length) {
        var _msg = 'Se restauraron a valores de fábrica: ' + _resembrado.join(', ') +
                   '. Revisa Plan → Reglas antes de generar la semana.';
        console.warn('TP: ' + _msg);
        try { if (typeof showToast === 'function') showToast('⚠️ ' + _msg, 'warning'); } catch (e) {}
        try { if (typeof auditLog === 'function') auditLog('testplan', 'config_resembrada',
            { type: 'config', label: 'tpState' }, _resembrado.join(', ')); } catch (e) {}
    }
    if (!tpState.familyOverrides) tpState.familyOverrides = {};
    if (!tpState.reqFamilies || typeof tpState.reqFamilies !== 'object') tpState.reqFamilies = {}; // [2.36.0]
    if (!tpState.blockNotes || typeof tpState.blockNotes !== 'object') tpState.blockNotes = {};    // [3.24.0] motivos de los bloques
    if (!tpState.configOverrides) tpState.configOverrides = {};
    if (typeof tpState.capacity !== 'number') tpState.capacity = 8;
    if (typeof tpState.weeks !== 'number')    tpState.weeks = 4;
    if (!tpState._migr || typeof tpState._migr !== 'object') tpState._migr = {}; // guardas de migración
    if (typeof tpSoakCfg === 'function') tpSoakCfg();                            // v20: horas de reposo
    if (typeof tpReqPurposes === 'function') tpReqPurposes();                    // v23.1: qué acredita el REQ
    // v20.8: la carrocería entró a la clave de familia — remapear claves guardadas
    try { _tpMigrateFamilyKeysBody(); } catch (e) {}
    return tpState;
}

/**
 * Las reglas de ratio por default — extraídas para que _tpEnsureState pueda resembrarlas.
 * [2.36.0] Son las del laboratorio (7-oct-2026) y NO hay regla comodín: una configuración
 * sin regla NO cuenta para el plan (ver tpGetRule). Agregar una fila "Todas / Todas" en
 * Plan → Reglas sería volver a contar todo, y es decisión de quien edita las reglas.
 */
function tpDefaultRules() {
    return [
        {id:1,region:"USA",regulation:"SULEV 30",ratio:2,per:15000,label:"USA / SULEV 30"},
        {id:2,region:"MEXICO",regulation:"*",ratio:1,per:10000,label:"Mexico"},
        {id:3,region:"EUROPE",regulation:"PRE-EURO 7",ratio:3,per:7500,label:"EuropeCOP"},
        {id:4,region:"AUSTRALIA",regulation:"*",ratio:1,per:15000,label:"Australia"},
        {id:5,region:"GENERAL",regulation:"EURO-6C",ratio:1,per:10000,label:"General"},
        {id:6,region:"MIDDLE EAST",regulation:"*",ratio:1,per:10000,label:"Middle East"},
    ];
}

_tpEnsureState();
// ── Migración suave para datos ya guardados en localStorage ──
// ── [Recuperación] Estado para el Plan de Recuperación ──
if (!tpState.priorityRules) tpState.priorityRules = tpDefaultPriorityRules();
else tpEnsurePriorityRuleDefaults(); // v15.8: añade P4/P5 a estados persistidos (respeta personalizaciones)
if (!tpState.weekAvailability) tpState.weekAvailability = {}; // { 'YYYY-MM-DD'(lunes): {available, capacity, workDays, note} }
if (tpState.recoveryHorizonWeeks === undefined) tpState.recoveryHorizonWeeks = 12;
if (tpState.recoveryUntil === undefined) tpState.recoveryUntil = null; // fecha límite de visualización 'YYYY-MM-DD'
if (tpState.maxTiers === undefined) tpState.maxTiers = 5; // niveles de prioridad (1..10)
if (!tpState.months || !tpState.months.length) tpState.months = TP_MONTHS.slice(); // meses de producción dinámicos
// v15.8: propósito precargado al iniciar prueba desde el plan, por región (regla "COP solo
// cuando la región es Europa" del corporativo; el resto son auditorías internas). Editable en Reglas.
if (!tpState.startPurposeByRegion) tpState.startPurposeByRegion = { 'EUROPE': 'COP-Emisiones', '*': 'EO-Emisiones' };
// v16.4 — Capacidad real y backlog.
// vehiclesPerSlot arranca en 1 a propósito: 1 por par es lo único que la app afirmaba hasta
// ahora, y no corresponde inventar un dato físico del laboratorio. Se configura una vez en
// Plan → Semanal y viaja por sync a todos los dispositivos.
if (tpState.vehiclesPerSlot === undefined) tpState.vehiclesPerSlot = 1;
// Empuje por antigüedad: una config postergada N semanas sube de puntaje para que el backlog
// no se estanque. Va como boost FUERA del promedio ponderado (ver tpPriorityScore).
if (!tpState.agingBoost) tpState.agingBoost = { perWeek: 6, max: 30 };
// { [configDesc]: {at, by, reason} } — sacadas de la cola sin tocar el déficit ni la cobertura.
if (!tpState.carryoverDismissed) tpState.carryoverDismissed = {};

// ── v18: configuración del planificador semanal ──────────────────────────────
// Ojo con el orden de carga: _TP_RULE_ALLFIELDS y AUTOPLAN_LS_KEY se ASIGNAN más
// abajo en este mismo archivo, así que aquí solo se usan literales.
if (!tpState.plannerCfg) tpState.plannerCfg = {};
if (tpState.plannerCfg.carryoverOn       === undefined) tpState.plannerCfg.carryoverOn = true;
if (tpState.plannerCfg.carryoverTtlWeeks === undefined) tpState.plannerCfg.carryoverTtlWeeks = 4;  // 0 = sin caducidad
if (tpState.plannerCfg.carryoverMaxPct   === undefined) tpState.plannerCfg.carryoverMaxPct = 50;   // tope de capacidad para la cola
if (tpState.plannerCfg.filtersOn         === undefined) tpState.plannerCfg.filtersOn = false;
if (!tpState.plannerCfg.filters) tpState.plannerCfg.filters =
    { familyMatch:'', region:'', regulation:'', modelMatch:'', engMatch:'', bodyMatch:'', drvMatch:'' };
// [v23] `tpState.autoPlanLastRun` y `kia_autoplan_lastrun` se retiraron con el auto-plan.

// ── v20: identidad estable de los planes (weekNum índice → planId) ──
// Va envuelto porque corre al PARSEAR el archivo: un throw aquí se llevaría
// entera la definición de testplan.js. La guarda vive en tpState._migr, que se
// preserva en _fbPullSeed — si no, un pull desde código viejo la borraría y la
// migración volvería a correr (la trampa que documenta tpPlannerCfg en v18.0).
try { tpEnsurePlanIds(); tpMigrateWeekHistoryIds(); } catch (e) { console.warn('tpMigrateWeekHistoryIds:', e); }

/**
 * LA forma de leer la configuración del planificador. Nunca leer
 * `tpState.plannerCfg.x` directo: `_fbPullSeed` (firebase-sync.js) hace
 * `tpState = remoteData` y solo rellena una lista fija de campos, así que un pull
 * desde un dispositivo con código viejo dejaría plannerCfg en undefined y la
 * migración de arranque ya no vuelve a correr. Esto reaplica los defaults.
 */
function tpPlannerCfg() {
    if (!tpState.plannerCfg) tpState.plannerCfg = {};
    var p = tpState.plannerCfg;
    if (p.carryoverOn       === undefined) p.carryoverOn = true;
    if (p.carryoverTtlWeeks === undefined) p.carryoverTtlWeeks = 4;
    if (p.carryoverMaxPct   === undefined) p.carryoverMaxPct = 50;
    if (p.filtersOn         === undefined) p.filtersOn = false;
    if (p.checkInventory    === undefined) p.checkInventory = true;   // v23.1: era `!== false` disperso
    if (!p.filters) p.filters = { familyMatch:'', region:'', regulation:'', modelMatch:'', engMatch:'', bodyMatch:'', drvMatch:'' };
    // [3.28.0] Mercados de la semana: VARIAS regiones (el filtro `region` solo admite una).
    // Vacío = todos. Va aparte de `filtersOn`: es lo primero que se decide, no un ajuste fino.
    if (!Array.isArray(p.markets)) p.markets = [];
    return p;
}

function tpSave() {
    _tpInvalidateCache();
    tpInvalidateCache(); // v16.2: tpSave() ahora invalida TAMBIÉN el cache de tpGetAnalysis()
                          // (antes solo invalidaba el de familias) — editar una regla, un
                          // volumen o pausar una config sin cambiar el conteo de configs/
                          // probadas dejaba el análisis (REQ/déficit/cobertura) obsoleto.
    tpState._lastSave = Date.now();
    // [v23.5] Sella `updatedAt` en cada plan semanal que cambió aquí: es lo que deja
    // que un "mover al jueves" o un aceptar gane en el sync (ver stampRevisions, app.js).
    if (typeof stampRevisions === 'function') {
        try { stampRevisions(tpState.weeklyPlans, new Date().toISOString()); } catch (e) { console.warn('stampRevisions:', e); }
    }
    try {
        localStorage.setItem(TP_LS_KEY, JSON.stringify(tpState));
    } catch(e) {
        console.error('tpSave: localStorage lleno', e);
        try { showToast('⚠️ Almacenamiento lleno — no se guardó el Plan. Libera espacio en Panel → Sistema.', 'error'); } catch(e2) {}
        tabCacheInvalidate('tp');
        return false;
    }
    tabCacheInvalidate('tp');
    // [2.26.0] Aviso LIGERO de que el plan cambió (lo escucha momentos.js). No es
    // 'data:saved' a propósito: ese dispara repintados de HOY, Datos y el sync de vehículos,
    // y el plan se guarda en cada arrastre del tablero.
    try { window.dispatchEvent(new CustomEvent('tp:saved')); } catch (e) {}
    return true;
}


// ── Data helpers ──
// Propósito precargado según región del plan (v15.8). Valida contra TP_PURPOSES_VALID.
function tpPurposeForRegion(rgn) {
    var map = tpState.startPurposeByRegion || {};
    var p = map[_tpNorm(rgn)] || map['*'];
    return (p && TP_PURPOSES_VALID.indexOf(p) !== -1) ? p : 'COP-Emisiones';
}

/**
 * [3.22.0] El propósito con el que nace una prueba de esta configuración. Es el de su
 * región (Plan → Reglas), salvo que diga CoP y la configuración NO sea conformidad de la
 * producción: fuera del alcance CoP (p. ej. Europa EURO-5) o de una familia que el
 * laboratorio sacó del reporte del año (unidades piloto, híbridos nuevos). Ahí nace EO:
 * así se marcaron como CoP pruebas que no lo eran. Es solo el default: el Alta lo cambia.
 */
function tpPurposeForCfg(cfg) {
    var p = tpPurposeForRegion(cfg && cfg.rgn);
    if (!cfg || !/^COP-/.test(p) || typeof copInScope !== 'function') return p;
    var eo = p.replace(/^COP-/, 'EO-');
    if (TP_PURPOSES_VALID.indexOf(eo) === -1) return p;
    try {
        if (!copInScope(cfg).ok) return eo;
        if (typeof copYearKeyOf === 'function' && typeof copRepExclusionFor === 'function' && typeof copState !== 'undefined' && copState && copState.yearExclude) {
            var year = Number(String(_tpCopReqAt || localToday()).slice(0, 4));
            if (copRepExclusionFor(copState.yearExclude, copYearKeyOf(tpFamilyKeyForCfg(cfg), year))) return eo;
        }
    } catch (e) {}
    return p;
}
// ══════════════════════════════════════════════════════════════════════
// [v23.1] QUÉ ACREDITA EL REQ DE EMISIONES
//
// Hasta v23 los OCHO propósitos de Cascade acreditaban por igual: `tpGetAnalysis`
// contaba toda fila con `configText === cfg.desc` sin mirar `purpose`, así que
// **una prueba de OBD2 bajaba el déficit de EMISIONES**. v23 sólo expuso el número
// (`tpCoverageSummary().totalNoEmisiones`) porque separarlo mueve la cobertura del
// laboratorio de un día para otro y eso es una decisión de política, no un arreglo.
// Confirmada, aquí está: OBD2 deja de acreditar.
//
// REGLAS QUE NO SE ROMPEN:
//
//  1. **La evidencia NO se toca.** Una prueba de OBD2 se sigue registrando en
//     `testedList` — ocurrió. Lo que cambia es quién la CUENTA para el REQ. Filtrar
//     en el conteo y no en la captura es lo que hace el cambio reversible: apagar
//     el filtro devuelve exactamente los números de antes, sin recuperar nada.
//  2. **La ausencia de `purpose` CUENTA** (opt-out, patrón de `verified` en v20):
//     `purpose` sólo se escribe desde v23, así que las filas históricas no lo traen
//     y degradarlas a "no acredita" borraría de golpe años de cobertura real.
//  3. **`tpTestedCountsForReq(t)` es LA definición** — todo consumidor nuevo que
//     cuente probadas contra el REQ la llama, en vez de filtrar por `configText`
//     a secas. Ya migrados: `tpGetAnalysis`, `tpBuildFamilies` (conteo y VINes),
//     la continuidad por MY, `tpBuildScoreDetail`, `_tpMakeItem`, el lazo de
//     Recuperación y el snapshot del generador mensual.
//  4. **El plan es otra cosa.** Palomear una fila de OBD2 en Mi semana la marca
//     como hecha igual que siempre: el compromiso de la semana se cumplió. Lo que
//     no baja es el déficit de emisiones de esa configuración.
//
// La lista es EDITABLE (Plan → Reglas) porque el criterio fino es del laboratorio:
// `Correlacion`, `Investigacion` y `ND-Emisiones` SÍ acreditan por defecto — son
// mediciones de emisiones sobre la configuración — pero si mañana se decide que
// sólo `COP-Emisiones` cuenta para el CoP, es una casilla, no una ronda de código.
// ══════════════════════════════════════════════════════════════════════

/** Default: acredita todo MENOS OBD2. */
function _tpReqPurposeDefaults() {
    var d = {};
    TP_PURPOSES_VALID.forEach(function(p) { d[p] = (TP_PURPOSES_OBD.indexOf(p) === -1); });
    return d;
}

/**
 * LA forma de leer qué propósitos acreditan — nunca `tpState.reqPurposes.x` directo.
 * Reaplica defaults en CADA lectura (patrón de `tpPlannerCfg`, v18.0): un pull de
 * sync desde código anterior deja la clave en undefined y la migración de arranque
 * ya no vuelve a correr.
 */
function tpReqPurposes() {
    if (!tpState.reqPurposes || typeof tpState.reqPurposes !== 'object') tpState.reqPurposes = {};
    var d = _tpReqPurposeDefaults();
    for (var k in d) { if (tpState.reqPurposes[k] === undefined) tpState.reqPurposes[k] = d[k]; }
    return tpState.reqPurposes;
}

/** ¿Este propósito acredita el REQ de emisiones? Sin propósito ⇒ sí (regla 2). */
function tpPurposeCountsForReq(purpose) {
    if (!purpose) return true;
    var p = String(purpose).trim();
    if (!p || p === 'Manual') return true;   // captura manual: el operador ya decidió
    var map = tpReqPurposes();
    return (map[p] === undefined) ? true : !!map[p];
}

/** ¿Esta fila de `testedList` acredita el REQ? */
function tpTestedCountsForReq(t) {
    return !!t && tpPurposeCountsForReq(t.purpose) && !tpTestedCopUnusable(t);
}

// [2.31.0] Una prueba ACEPTADA que no sirve para CoP (copTestUsable, p. ej. IWR fuera
// de −2…+4 %) tampoco acredita el REQ: el REQ es el número de ensayos de CoP de la familia,
// y contarla dejaría la familia "cubierta" sin un solo ensayo válido nuevo. Mismo
// patrón que OBD II (v23.1): la evidencia NO se toca, lo que cambia es quién la cuenta.
// Se DERIVA del vehículo (no se guarda en la fila), así que cubre lo ya registrado.
var _tpCopUsableRev = 0;
var _tpCopUnusableMemo = { key: null, vref: null, map: {} };
if (typeof window !== 'undefined' && window && typeof window.addEventListener === 'function') {
    window.addEventListener('data:saved', function(e) {
        var m = e && e.detail && e.detail.module;
        if (!m || m === 'cop15') _tpCopUsableRev++;
    });
}
function _tpCopUnusableMap() {
    if (typeof copTestUsable !== 'function' || typeof db === 'undefined' || !db || !Array.isArray(db.vehicles)) return {};
    var key = db.vehicles.length + ':' + _tpCopUsableRev;
    if (_tpCopUnusableMemo.key === key && _tpCopUnusableMemo.vref === db.vehicles) return _tpCopUnusableMemo.map;
    var map = {};
    db.vehicles.forEach(function(v) {
        if (!v || v.id == null) return;
        var u = copTestUsable(v);
        if (!u.usable) map[String(v.id)] = u.text || 'No sirve para CoP';
    });
    _tpCopUnusableMemo = { key: key, vref: db.vehicles, map: map };
    return map;
}
/** Motivo por el que esta fila de `testedList` no sirve para CoP ('' si sirve). */
function tpTestedCopUnusable(t) {
    if (!t || t.vehicleId == null || t.source === 'plan-manual') return '';
    return _tpCopUnusableMap()[String(t.vehicleId)] || '';
}

/**
 * LA forma de listar las probadas de una configuración que acreditan el REQ.
 * @param {string} desc  cfg.desc
 * @param {Array}  [list] por defecto tpState.testedList (los generadores pasan su copia)
 */
function tpTestedForConfig(desc, list) {
    var src = list || tpState.testedList || [];
    return src.filter(function(t) { return t && t.configText === desc && tpTestedCountsForReq(t); });
}

/** Cuántas probadas de esa configuración acreditan el REQ. */
function tpTestedCountFor(desc, list) {
    return tpTestedForConfig(desc, list).length;
}

/** Diagnóstico: cuántas filas quedaron FUERA del REQ, por propósito. */
function tpNoReqBreakdown() {
    var out = { total: 0, byPurpose: {} };
    (tpState.testedList || []).forEach(function(t) {
        if (!t || tpTestedCountsForReq(t)) return;
        out.total++;
        var p = tpTestedCopUnusable(t) ? 'No sirve para CoP (trazo de manejo)' : (t.purpose || '(sin propósito)');
        out.byPurpose[p] = (out.byPurpose[p] || 0) + 1;
    });
    return out;
}

/** Enciende/apaga un propósito. Cambia el REQ de todo el sistema: se audita. */
function tpSetReqPurpose(purpose, on) {
    if (TP_PURPOSES_VALID.indexOf(purpose) === -1) return false;
    if (typeof authRequire === 'function' && !authRequire('plan.manage', 'cambiar qué acredita el REQ')) return false;
    var map = tpReqPurposes();
    map[purpose] = !!on;
    tpSave();
    if (typeof auditLog === 'function') {
        auditLog('tp', 'req_purpose_changed', { type: 'config', label: purpose },
                 (on ? 'ACREDITA' : 'ya NO acredita') + ' el REQ de emisiones');
    }
    tpRender();
    if (typeof tpUpdateBadges === 'function') tpUpdateBadges();
    return true;
}

function tpSetStartPurpose(regionKey, value) {
    if (!tpState.startPurposeByRegion) tpState.startPurposeByRegion = {};
    tpState.startPurposeByRegion[regionKey] = value;
    tpSave();
    if (typeof showToast === 'function') showToast('Propósito por región actualizado', 'success');
}

// v16.2: matching normalizado (trim + mayúsculas) — antes una regla con espacios o minúsculas
// nunca matcheaba. Se marca qué tipo de match ocurrió (_matchType) para mostrarlo en la UI.
// [2.36.0] Orden: región+norma exacta → región + "Todas" → "Todas" + norma → "Todas"+"Todas".
// SIN REGLA NO CUENTA: antes caía a un 1/1000 escrito a mano y toda configuración sin regla
// exigía pruebas. Ahora devuelve ratio 0 (`_matchType: 'sin-regla'`): fuera del REQ, de la
// cobertura y del generador. Las reglas de Plan → Reglas son la lista de lo que cuenta.
function tpGetRule(cfg) {
    const r = tpState.rules || [];
    const rgn = _tpNorm(cfg.rgn), reg = _tpNorm(cfg.reg);
    const isAll = v => { v = _tpNorm(v); return v === '*' || v === ''; };
    let rule = r.find(x => _tpNorm(x.region) === rgn && _tpNorm(x.regulation) === reg);
    if (rule) return Object.assign({}, rule, { _matchType: 'exacta' });
    rule = r.find(x => _tpNorm(x.region) === rgn && isAll(x.regulation));
    if (rule) return Object.assign({}, rule, { _matchType: 'region' });
    rule = r.find(x => isAll(x.region) && _tpNorm(x.regulation) === reg);
    if (rule) return Object.assign({}, rule, { _matchType: 'comodín' });
    rule = r.find(x => isAll(x.region) && isAll(x.regulation));
    if (rule) return Object.assign({}, rule, { _matchType: 'comodín' });
    return { ratio: 0, per: 1000, label: 'Sin regla — no cuenta', _matchType: 'sin-regla' };
}

/**
 * [2.36.0] LA regla con la que una configuración cuenta para el plan: la de Plan → Reglas,
 * salvo que su familia esté fuera del conteo (Plan → Familias). Ratio 0 = no cuenta.
 * Todo cálculo de REQ la usa; tpGetRule queda para mostrar qué regla empata.
 */
function tpReqRuleFor(cfg) {
    const rule = tpGetRule(cfg);
    if (rule._matchType === 'sin-regla') return rule;
    const off = tpFamilyReqExcluded(tpFamilyKeyForCfg(cfg));
    if (off) return Object.assign({}, rule, { ratio: 0, _matchType: 'excluida', _ruleLabel: rule.label,
                                              label: 'Familia fuera del conteo', _excluded: off });
    return rule;
}

function tpCalcRequired(cfg, rule) {
    if (!rule || !(Number(rule.ratio) > 0) || !(Number(rule.per) > 0)) return 0; // [2.36.0] no cuenta
    const vol = cfg.total + cfg.hist;
    if (vol === 0) return 0; // v16.2: sin volumen no exige piso mínimo de 1 prueba
    return Math.max(1, Math.ceil((vol * rule.ratio) / rule.per));
}

// ── [3.30.0] El rin no separa pruebas ──────────────────────────────────────────
// Decisión del laboratorio (3-nov-2026): "engloba en todas las familias todos los tipos de
// rin, no los pruebo por separado". Las configuraciones que solo difieren en la llanta son
// UNA unidad de planeación: su REQ sale del volumen de todas, una prueba de cualquiera de
// ellas cuenta para todas, y el pendiente se le pone a UNA (la de más volumen, `rep`).
// Las demás piden 0 y llevan `tireOf`. Con un solo rin nada cambia.

/** Los campos que identifican una configuración para planear: todos menos la llanta. */
var TP_TIRE_FREE_FIELDS = ['mod', 'my', 'tx', 'ep', 'reg', 'drv', 'eng', 'rgn', 'body', 'engpkg'];

/** LA clave de una configuración sin el rin. PURA. */
function tpTireGroupKey(cfg) {
    return TP_TIRE_FREE_FIELDS.map(function(f) { return _tpFitNorm(cfg && cfg[f]); }).join('|');
}

/** El rin corto para leer ("R16"), o la llanta completa si no trae rodada. */
function tpTireShort(tire) {
    var m = String(tire || '').match(/R\s*(\d{2})/i);
    return m ? 'R' + m[1] : String(tire || '').trim();
}

/**
 * LA definición de los grupos de rin y de su REQ. PURA.
 * configs: filas de planData · counts: {desc: {n, nDecl}} (probadas que acreditan el REQ)
 * ruleFor(cfg): la regla con que cuenta (tpReqRuleFor).
 * Devuelve {byDesc: {desc: clave}, groups: {clave: {key, members, tires, rep, n, nDecl,
 * req, rule, total, hist}}}. El REQ es el de la suma de las que no están pausadas; las
 * probadas de TODAS (pausadas incluidas) cuentan.
 */
function tpTireGroupsCompute(configs, counts, ruleFor) {
    var byDesc = {}, groups = {};
    (configs || []).forEach(function(c) {
        if (!c || !c.desc) return;
        var k = tpTireGroupKey(c);
        byDesc[c.desc] = k;
        (groups[k] || (groups[k] = { key: k, cfgs: [] })).cfgs.push(c);
    });
    var vol = function(c) { return (Number(c.total) || 0) + (Number(c.hist) || 0); };
    Object.keys(groups).forEach(function(k) {
        var g = groups[k];
        var live = g.cfgs.filter(function(c) { return !c.paused; });
        var pool = (live.length ? live : g.cfgs).slice()
            .sort(function(a, b) { return (vol(b) - vol(a)) || (a.desc < b.desc ? -1 : 1); });
        g.rep = pool[0].desc;
        g.members = g.cfgs.map(function(c) { return c.desc; });
        g.tires = [];
        g.cfgs.forEach(function(c) { var t = String(c.tire || '').trim(); if (t && g.tires.indexOf(t) === -1) g.tires.push(t); });
        g.tires.sort();
        g.total = live.reduce(function(s, c) { return s + (Number(c.total) || 0); }, 0);
        g.hist = live.reduce(function(s, c) { return s + (Number(c.hist) || 0); }, 0);
        g.n = 0; g.nDecl = 0;
        g.cfgs.forEach(function(c) { var e = (counts || {})[c.desc]; if (e) { g.n += e.n || 0; g.nDecl += e.nDecl || 0; } });
        g.rule = ruleFor ? ruleFor(pool[0]) : null;
        g.req = live.length ? tpCalcRequired({ total: g.total, hist: g.hist }, g.rule) : 0;
        delete g.cfgs;
    });
    return { byDesc: byDesc, groups: groups };
}

/** Conteo {desc: {n, nDecl}} de una lista de probadas (solo lo que acredita el REQ). */
function _tpTireCounts(list) {
    var out = {};
    (list || []).forEach(function(t) {
        if (!t || !tpTestedCountsForReq(t)) return;
        var e = out[t.configText] || (out[t.configText] = { n: 0, nDecl: 0 });
        e.n++;
        if (tpTestedIsDeclared(t)) e.nDecl++;
    });
    return out;
}

/** Los rines de la configuración (todas las llantas del plan con la misma clave sin rin). */
function tpTireGroupTires(cfg) {
    if (!cfg) return [];
    var k = tpTireGroupKey(cfg), out = [];
    (tpState.planData || []).forEach(function(c) {
        var t = c && String(c.tire || '').trim();
        if (t && out.indexOf(t) === -1 && tpTireGroupKey(c) === k) out.push(t);
    });
    var own = String(cfg.tire || '').trim();
    if (own && out.indexOf(own) === -1) out.push(own);
    return out.sort();
}

/** El grupo de rin de UNA configuración contra una lista (la real por defecto). */
function tpTireGroupFor(cfg, list) {
    if (!cfg || !cfg.desc) return null;
    var k = tpTireGroupKey(cfg);
    var mates = (tpState.planData || []).filter(function(c) { return c && tpTireGroupKey(c) === k; });
    if (!mates.some(function(c) { return c.desc === cfg.desc; })) mates.push(cfg);
    var G = tpTireGroupsCompute(mates, _tpTireCounts(list || tpState.testedList), tpReqRuleFor);
    return G.groups[k] || null;
}

// ── [2.36.0] Familias fuera del conteo ─────────────────────────────────────────
// `tpState.reqFamilies` = { [familyKey]: {excluded, at, by, reason} }. Una entrada con
// excluded:false NO se borra: es la marca de "volvió a contar" y gana por fecha en el sync
// (si se borrara, la exclusión vieja de otro equipo regresaría). Viaja con testplan y se
// une con tpReqFamiliesUnion en cada pull, igual que las marcas de planes borrados.

/** La exclusión vigente de una familia, o null si cuenta. */
function tpFamilyReqExcluded(key) {
    if (!key) return null;
    const e = (tpState.reqFamilies || {})[key];
    return e && e.excluded ? e : null;
}

/** Une las marcas de dos equipos: por familia gana la de fecha más reciente. PURA y simétrica. */
function tpReqFamiliesUnion(a, b) {
    const out = {};
    [a || {}, b || {}].forEach(function(src) {
        Object.keys(src).forEach(function(k) {
            const e = src[k];
            if (!k || !e || typeof e !== 'object') return;
            const cur = out[k];
            const ea = String(e.at || ''), ca = cur ? String(cur.at || '') : '';
            if (!cur || ea > ca || (ea === ca && JSON.stringify(e) > JSON.stringify(cur))) out[k] = e;
        });
    });
    return out;
}

/** ¿`incoming` trae alguna marca más nueva que `known`? PURA (la usa el sync). */
function tpReqFamiliesNewTo(known, incoming) {
    known = known || {};
    return Object.keys(incoming || {}).some(function(k) {
        const e = incoming[k];
        if (!k || !e) return false;
        const c = known[k];
        return !c || String(e.at || '') > String(c.at || '') ||
               (String(e.at || '') === String(c.at || '') && JSON.stringify(e) > JSON.stringify(c));
    });
}

/**
 * Saca o regresa una familia al conteo del plan. Cambia el REQ de todo el laboratorio:
 * permiso del plan, motivo al sacarla y auditoría con antes/después.
 */
function tpSetFamilyReqCount(key, count, reason) {
    if (!key) return false;
    if (typeof authRequire === 'function' && !authRequire('plan.manage', count ? 'regresar una familia al conteo' : 'sacar una familia del conteo')) return false;
    const before = !tpFamilyReqExcluded(key);
    if (before === !!count) return true;
    reason = String(reason || '').trim();
    if (!count && reason.length < 5) {
        if (typeof showToast === 'function') showToast('Escribe el motivo (5 letras o más) para sacar la familia del conteo.', 'warning');
        return false;
    }
    if (typeof undoPush === 'function') undoPush('testplan', count ? 'Regresar familia al conteo' : 'Sacar familia del conteo');
    if (!tpState.reqFamilies || typeof tpState.reqFamilies !== 'object') tpState.reqFamilies = {};
    const by = (typeof authGetCurrentUser === 'function' && authGetCurrentUser() && authGetCurrentUser().name) || '';
    tpState.reqFamilies[key] = { excluded: !count, at: new Date().toISOString(), by: by, reason: count ? '' : reason };
    tpInvalidateCache();
    tpSave();
    if (typeof auditLog === 'function') {
        auditLog('testplan', count ? 'familia_cuenta' : 'familia_fuera_del_conteo', { type: 'family', id: key, label: key },
                 count ? 'Vuelve a contar para el plan' : 'Fuera del conteo del plan: ' + reason,
                 { before: { cuenta: before }, after: { cuenta: !!count, motivo: count ? '' : reason } });
    }
    if (typeof tabCacheInvalidate === 'function') tabCacheInvalidate('tp');
    tpRender();
    if (typeof tpUpdateBadges === 'function') tpUpdateBadges();
    if (typeof showToast === 'function') showToast(count ? 'La familia vuelve a contar para el plan' : 'Familia fuera del conteo del plan', 'success');
    return true;
}

/** Pide el motivo y saca la familia del conteo. */
function tpFamilyReqExcludeAsk(key) {
    if (typeof uiPrompt !== 'function') return;
    uiPrompt({ title: 'Sacar familia del conteo', label: 'Motivo (queda en el historial de cambios)',
               placeholder: 'Ej.: no se produce para el mercado que auditamos', required: true, multiline: true,
               value: '' }).then(function(v) {
        if (v == null) return;
        tpSetFamilyReqCount(key, false, v);
    });
}

// ═══════════════════════════════════════════════════════════════════════════════
// EL REQ DE UNA FAMILIA — [v20.9] la unidad de muestreo es la FAMILIA ·
// [2.36.0] la TASA sale de la regla de su norma (Plan → Reglas)
// ═══════════════════════════════════════════════════════════════════════════════
//
// `tpCalcRequired` (arriba) sigue siendo el REQ POR CONFIGURACIÓN: alimenta al
// planificador semanal, que decide QUÉ variante correr. La familia NO suma esos REQ
// (v20.9: cada variante traía su propio piso de 1 y una familia con 5 variantes pedía
// más que otra con 2 y el mismo volumen): se aplica la tasa UNA vez sobre el volumen
// de la familia.
//
// Hasta 2.35 esa tasa era una regla fija de lotes (3 por cada 5 000, segundo lote
// arriba de 7 500) IGUAL PARA TODAS LAS NORMAS — SULEV 30, EURO-5, Brasil y los EV —,
// y no tenía nada que ver con las reglas por región/norma que el laboratorio edita en
// Plan → Reglas y que ya usaba el REQ por configuración. Ahora las dos preguntas usan
// las MISMAS reglas: `tpGetRule(cfg)` de cada configuración de la familia.
//
// Una familia puede juntar regiones con reglas distintas (p. ej. USA + Canadá, o
// México + Australia): su tasa es el promedio ponderado por volumen de las de sus
// configuraciones (`tpFamilyRate`). Si todas comparten regla, es esa regla tal cual.

/**
 * LA tasa de una familia. PURA. `items` = [{vol, ratio, per, label}] (una por
 * configuración vigente). Devuelve {ratio, per, mixed, labels}: con una sola regla,
 * la regla exacta; con varias, pruebas por 1 000 unidades ponderadas por volumen
 * (sin volumen, promedio simple), redondeada a 4 decimales — el libro de auditoría
 * escribe ESE número, así que la app y la fórmula de Excel dan lo mismo.
 */
function tpFamilyRate(items) {
    var list = (items || []).filter(function(x) { return x && Number(x.per) > 0 && Number(x.ratio) > 0; });
    // [2.36.0] Sin ninguna configuración que cuente, la familia no exige nada.
    if (!list.length) return { ratio: 0, per: 1000, mixed: false, none: true, labels: [] };
    var labels = [], vistos = {}, firma = {};
    list.forEach(function(x) {
        var l = x.label || (x.ratio + '/' + x.per);
        if (!vistos[l]) { vistos[l] = true; labels.push(l); }
        firma[Number(x.ratio) + '/' + Number(x.per)] = true;
    });
    if (Object.keys(firma).length === 1) {
        return { ratio: Number(list[0].ratio), per: Number(list[0].per), mixed: false, labels: labels };
    }
    var conVol = list.filter(function(x) { return Number(x.vol) > 0; });
    var base = conVol.length ? conVol : list;
    var peso = 0, suma = 0;
    base.forEach(function(x) {
        var w = conVol.length ? Number(x.vol) : 1;
        peso += w; suma += w * Number(x.ratio) * 1000 / Number(x.per);
    });
    return { ratio: Math.round((suma / peso) * 10000) / 10000, per: 1000, mixed: true, labels: labels };
}

/** La tasa de una familia a partir de sus configuraciones (vigentes, con su volumen). */
function tpFamilyRateForConfigs(cfgs) {
    return tpFamilyRate((cfgs || []).filter(function(c) { return c && !c.paused; }).map(function(c) {
        var r = tpReqRuleFor(c);
        return { vol: (Number(c.total) || 0) + (Number(c.hist) || 0), ratio: r.ratio, per: r.per, label: r.label };
    }));
}

/**
 * LA definición de cuántos ensayos exige una familia dado su volumen y su tasa.
 * Todo consumidor nuevo debe llamarla en vez de sumar el REQ de las configuraciones.
 * Misma forma que `tpCalcRequired`: sin volumen no exige nada; con volumen, al menos 1.
 * El redondeo a 6 decimales antes del techo es el mismo que escribe el libro
 * (`_tpAuditReqF`): sin él, 1000 × 0.3/100 daría 3.0000000000000004 → 4.
 */
function tpFamilyRequired(vol, rate) {
    var v = Number(vol) || 0;
    var r = rate || {};
    if (v <= 0 || !(Number(r.ratio) > 0) || !(Number(r.per) > 0)) return 0; // [2.36.0] no cuenta
    var x = Math.round((v * Number(r.ratio) / Number(r.per)) * 1e6) / 1e6;
    return Math.max(1, Math.ceil(x));
}

// v16.2: pausar/reactivar una configuración dormant (3+ meses seguidos en 0). Pausada =
// required 0 y fuera del denominador de cobertura (tpCoverageSummary). "Confirmar activa"
// no pausa nada — solo marca que ya se revisó, para no volver a preguntar.
function tpPauseConfig(desc) {
    var cfg = tpState.planData.find(c => c.desc === desc);
    if (!cfg) return;
    if (typeof undoPush === 'function') undoPush('testplan', 'Pausar configuración');
    cfg.paused = true;
    cfg.pausedDecided = true;
    tpSave();
    if (typeof auditLog === 'function') auditLog('testplan', 'config_paused', { type: 'config', label: desc }, '3+ meses sin producción planeada');
    tpRender();
    if (typeof showToast === 'function') showToast('Configuración pausada — ya no exige pruebas', 'success', null, undoPop);
}
function tpResumeConfig(desc) {
    var cfg = tpState.planData.find(c => c.desc === desc);
    if (!cfg) return;
    if (typeof undoPush === 'function') undoPush('testplan', 'Reactivar configuración');
    cfg.paused = false;
    cfg.pausedDecided = false;
    tpSave();
    if (typeof auditLog === 'function') auditLog('testplan', 'config_resumed', { type: 'config', label: desc }, '');
    tpRender();
    if (typeof showToast === 'function') showToast('Configuración reactivada', 'success', null, undoPop);
}
function tpConfirmDormantActive(desc) {
    var cfg = tpState.planData.find(c => c.desc === desc);
    if (!cfg) return;
    cfg.pausedDecided = true;
    tpSave();
    if (typeof auditLog === 'function') auditLog('testplan', 'config_dormant_confirmed', { type: 'config', label: desc }, 'Sigue contabilizando pese a 3+ meses en 0');
    tpRender();
}

// Replica la clave de familia usada en tpBuildFamilies() para un config suelto.
// [v20.8] La carrocería ENTRÓ a la clave: 5DR y WGN no se prueban igual — son familias
// distintas, con contador y tarjeta propios, no variantes de la misma. La clave pasa de
// 7 a 8 segmentos; `_tpMigrateFamilyKeysBody()` remapea lo guardado con clave vieja
// (overrides, soak) y el CoP empata juicios viejos por prefijo (no se pierde historia).
// ═══════════════════════════════════════════════════════════════════════════════
// [2.0.0] UN SOLO CATÁLOGO — el Alta y el Plan ven las mismas configuraciones.
//
// El Alta leía `allConfigurations` (catálogo horneado + manuales) y el Plan SOLO
// `tpState.planData` (el último CSV de producción importado): todo lo que el catálogo
// tenía y ese CSV no, era invisible para agregar, sustituir o vincular.
// La regla: las ACCIONES MANUALES del plan resuelven contra `tpConfigCatalog()`; lo
// AUTOMÁTICO (análisis, REQ, cobertura, generador) sigue sobre `planData`, porque el
// REQ es de producción. Una config sin volumen tiene REQ 0: se puede planear a mano,
// el generador no la elige por su cuenta y no mueve la cobertura.
// ═══════════════════════════════════════════════════════════════════════════════

/** Fila del catálogo (encabezados del CSV) → forma de `planData`. PURA. */
function tpCfgFromCatalogRow(row) {
    if (!row) return null;
    var desc = String(row.codigo_config_text || '').trim();
    if (!desc) return null;
    var g = function(k) { return String(row[k] == null ? '' : row[k]).trim(); };
    var eng = g('ENGINE CAPACITY');
    var reg = g('EMISSION REGULATION');
    // Misma normalización que tpImportPlanCSV, para que tpFamilyKeyForCfg empate.
    if (typeof _normalizeRegulation === 'function') reg = _normalizeRegulation(reg, eng);
    var cfg = { id: '', desc: desc, mod: g('Modelo'), my: g('MODEL YEAR (VIN)'), tx: g('TRANSMISSION'),
                ep: g('ENVIRONMENT PACKAGE'), reg: reg, drv: g('DRIVE TYPE'), eng: eng, tire: g('TIRE ASSY'),
                rgn: g('REGION'), body: g('BODY TYPE'), engpkg: g('ENGINE PACKAGE'),
                hist: 0, total: 0, m: [], _catalogOnly: true };
    if (row._source === 'manual') cfg._manual = true;
    return cfg;
}

var _tpCatalogCache = { key: '', list: null, byDesc: null };

/**
 * LA definición del universo de configuraciones planeables: `planData` ∪ catálogo del
 * Alta, por `desc`. Gana la fila de `planData` (trae volumen); lo que solo existe en el
 * catálogo sale marcado `_catalogOnly`. Memoizada.
 */
function tpConfigCatalog() {
    if (!_tpCatalogCache) _tpCatalogCache = { key: '', list: null, byDesc: null };
    var plan = tpState.planData || [];
    var cat = (typeof allConfigurations !== 'undefined' && Array.isArray(allConfigurations)) ? allConfigurations : [];
    var key = plan.length + '|' + (tpState._lastSave || 0) + '|' + cat.length + '|' +
              cat.filter(function(c) { return c && c._source === 'manual'; }).length;
    if (_tpCatalogCache.key === key && _tpCatalogCache.list) return _tpCatalogCache.list;
    var byDesc = {}, list = [];
    plan.forEach(function(c) { if (c && c.desc && !byDesc[c.desc]) { byDesc[c.desc] = c; list.push(c); } });
    cat.forEach(function(row) {
        var c = tpCfgFromCatalogRow(row);
        if (c && !byDesc[c.desc]) { byDesc[c.desc] = c; list.push(c); }
    });
    _tpCatalogCache = { key: key, list: list, byDesc: byDesc };
    return list;
}

/** LA forma de resolver un `desc` a su configuración (producción primero, luego catálogo). */
function tpConfigByDesc(desc) {
    if (!desc) return null;
    tpConfigCatalog();
    return (_tpCatalogCache.byDesc && _tpCatalogCache.byDesc[desc]) || null;
}

/** Configuraciones del catálogo que el CSV de producción importado no trae. */
function tpCatalogOnlyCount() {
    return tpConfigCatalog().filter(function(c) { return c._catalogOnly; }).length;
}

/** Una línea que DECLARA la diferencia entre el catálogo del Alta y el plan de producción. */
function tpCatalogOnlyNoteHTML() {
    var n = tpCatalogOnlyCount();
    if (!n) return '';
    var fecha = tpState.planImportDate ? String(tpState.planImportDate).slice(0, 10) : null;
    return '<p class="tp-armar-hint">📦 ' + n + ' configuraci' + (n === 1 ? 'ón' : 'ones') + ' del catálogo del Alta no ' +
           (n === 1 ? 'viene' : 'vienen') + ' en el plan de producción importado' + (fecha ? ' (' + fecha + ')' : '') +
           '. Se pueden planear a mano (salen al final de la lista), pero no tienen REQ ni cuentan para la cobertura.</p>';
}

function tpCatalogInvalidate() { _tpCatalogCache = { key: '', list: null, byDesc: null }; }

/**
 * [3.26.0] El Modelo de una configuración del plan que el CSV de producción trae VACÍO
 * (pasa con los híbridos CL4MH). Sin Modelo su familia sale como "(sin modelo)" y no
 * empata con los vehículos del Alta (que sí lo traen del catálogo). PURA.
 * `catalog` = configuraciones cortas del catálogo (tpCfgFromCatalogRow). Orden:
 *  1. la misma configuración (desc) en el catálogo;
 *  2. el primer segmento del desc ("CL4MH-27 MODEL-…"), si es un Modelo del catálogo;
 *  3. el ÚNICO Modelo del catálogo con mismo motor, transmisión, norma, región,
 *     carrocería, paquete ambiental y de motor. Con dos posibles no se adivina: ''.
 */
function tpInferModel(cfg, catalog) {
    if (!cfg) return '';
    var cat = (catalog || []).filter(function(c) { return c && c.mod; });
    var n = function(v) { var t = String(v == null ? '' : v).trim().toUpperCase(); return t === '0' ? '' : t; };
    var desc = String(cfg.desc || '').trim();
    var same = desc ? cat.find(function(c) { return c.desc === desc; }) : null;
    if (same) return same.mod;
    var pre = n(desc.split('-')[0]);
    if (pre) {
        var byPre = cat.find(function(c) { return n(c.mod) === pre; });
        if (byPre) return byPre.mod;
    }
    var keys = ['eng', 'tx', 'reg', 'rgn', 'body', 'ep', 'engpkg'];
    var mods = {};
    cat.forEach(function(c) {
        if (keys.every(function(k) { return n(c[k]) === n(cfg[k]); })) mods[c.mod] = true;
    });
    var list = Object.keys(mods);
    return list.length === 1 ? list[0] : '';
}

/**
 * [3.26.0] Rellena el Modelo vacío de `tpState.planData` (tpInferModel) y lo marca
 * `modInferred` para poder declararlo. Idempotente; corre al importar, al arrancar (tras
 * cargar el catálogo) y después de cada pull. Devuelve cuántas filas cambió.
 */
function tpRepairPlanModels() {
    var plan = tpState.planData || [];
    if (!plan.some(function(c) { return c && !c.mod; })) return 0;
    var rows = (typeof allConfigurations !== 'undefined' && Array.isArray(allConfigurations)) ? allConfigurations : [];
    var cat = rows.map(tpCfgFromCatalogRow).filter(Boolean);
    if (!cat.length) return 0;
    var changed = 0;
    plan.forEach(function(c) {
        if (!c || c.mod) return;
        var m = tpInferModel(c, cat);
        if (m) { c.mod = m; c.modInferred = true; changed++; }
    });
    if (changed) { tpCatalogInvalidate(); tpInvalidateCache(); }
    return changed;
}

function tpFamilyKeyForCfg(cfg) {
    return `${cfg.mod}|${cfg.eng}|${cfg.tx}|${cfg.my}|${cfg.reg}|${(cfg.ep&&cfg.ep!=='0')?cfg.ep:''}|${(cfg.engpkg&&cfg.engpkg!=='0')?cfg.engpkg:''}|${(cfg.body&&cfg.body!=='0')?cfg.body:''}`;
}

/**
 * [v20.8] Migración de claves de familia 7→8 segmentos (la carrocería entró a la
 * identidad). Idempotente y barata: solo actúa sobre claves con 7 segmentos, así que
 * puede correr en cada arranque y tras cada pull de sync (un dispositivo sin
 * actualizar puede reintroducir claves viejas). Una clave vieja se duplica a TODAS
 * las carrocerías que esa familia agrupaba en el catálogo — el override o el soak
 * eran de la familia combinada, así que aplican a cada mitad por igual.
 */
function _tpMigrateFamilyKeysBody() {
    var plan = tpState.planData || [];
    if (!plan.length) return;
    var bodiesByOldKey = null; // se calcula una sola vez, y solo si hay algo que migrar
    function bodiesFor(oldKey) {
        if (!bodiesByOldKey) {
            bodiesByOldKey = {};
            plan.forEach(function(c) {
                var nk = tpFamilyKeyForCfg(c);
                var ok = nk.split('|').slice(0, 7).join('|');
                (bodiesByOldKey[ok] = bodiesByOldKey[ok] || {})[(c.body && c.body !== '0') ? c.body : ''] = true;
            });
        }
        return Object.keys(bodiesByOldKey[oldKey] || {});
    }
    function remap(map) {
        if (!map || typeof map !== 'object') return false;
        var moved = false;
        Object.keys(map).forEach(function(k) {
            if (String(k).split('|').length !== 7) return;
            var bodies = bodiesFor(k);
            if (!bodies.length) return; // familia que ya no está en el catálogo: se deja tal cual
            bodies.forEach(function(b) {
                var nk = k + '|' + b;
                if (map[nk] === undefined) map[nk] = map[k];
            });
            delete map[k];
            moved = true;
        });
        return moved;
    }
    var m1 = remap(tpState.familyOverrides);
    var m2 = remap(tpState.soak && tpState.soak.byFamily);
    if ((m1 || m2) && typeof tpInvalidateCache === 'function') tpInvalidateCache();
}

// Override manual de familia (criticidad + deadline). Devuelve {boost, criticality, deadline, days}.
function tpFamilyOverrideFor(cfg) {
    var ov = (tpState.familyOverrides || {})[tpFamilyKeyForCfg(cfg)];
    if (!ov) return null;
    var boost = 0, days = null;
    if (ov.criticality === 'critical') boost += 40;
    else if (ov.criticality === 'high') boost += 20;
    if (ov.deadline) {
        days = Math.ceil((new Date(ov.deadline + 'T12:00:00') - Date.now()) / 86400000);
        if (days <= 30) boost += Math.max(0, 30 - days) * 1.2; // más cerca → más boost
    }
    return { boost: boost, criticality: ov.criticality || 'normal', deadline: ov.deadline || '', days: days };
}

// ═══════════════════════════════════════════════════════════════════════════════
// [3.26.0] TABLA DE PRIORIDAD — el score es una SUMA DE PUNTOS, sin porcentajes
//
// Reemplaza el promedio ponderado (tpState.weights, 5 porcentajes que suman 100), los
// 10 deslizadores de región, la criticidad por familia (+20/+40) y el empuje por
// antigüedad de sus propios deslizadores. Cada fila del plan dice de dónde salió cada
// punto. La tabla vive en tpState.scoreTable (sincronizada, gana la edición más
// reciente) y se edita arrastrando en Plan → Reglas → 🎯 Tabla de prioridad.
//   · Regulación, Actividad y Familia: niveles 0–10 (empates permitidos).
//   · Pendientes, días sin probar, probadas en el año, volumen: tramos editables.
//   · Configuración nueva, auditoría, fecha límite, postergada: bonos.
// LA definición: tpScoreCompute(facts, table) (PURA). tpScoreFacts arma los hechos.
// ═══════════════════════════════════════════════════════════════════════════════

/** Tabla de fábrica. Se copia al crear la del laboratorio; después solo manda la guardada. */
function tpScoreTableDefault() {
    return {
        v: 1,
        reg: { 'PRE-EURO 7': 10, 'EURO 7': 10, 'SULEV 30': 9, 'NOM-042 C-VP': 8, 'EURO-6C': 7, 'EURO-5': 6,
               'BRAZIL L8': 5, 'EURO-4': 4, 'EURO-3': 3, 'EURO-2': 2, '120V': 0, '220V': 0, 'EV': 0 },
        regDefault: 0,
        act: { 'COP-OBD2': 10, 'COP-Emisiones': 9, 'EO-Emisiones': 8, 'EO-OBD2': 7, 'ND-Emisiones': 6,
               'ND-OBD2': 5, 'Correlacion': 4, 'Investigacion': 3 },
        actDefault: 0,
        fam: {}, famDefault: 5,
        pend: { per: 3, max: 9 },
        days: [{ min: 31, pts: 2 }, { min: 61, pts: 4 }, { min: 91, pts: 6 }], never: 6,
        year: [{ min: 0, pts: 4 }, { min: 1, pts: 2 }, { min: 3, pts: 0 }],
        vol: [{ min: 1, pts: 1 }, { min: 1000, pts: 2 }, { min: 5000, pts: 3 }],
        newCfg: 2, audit: 3, deadline: { days: 30, pts: 3 }, aging: { per: 1, max: 5 }
    };
}

/** Normaliza una tabla (rellena lo que falte con la de fábrica). PURA. */
function tpScoreTableNormalize(t) {
    var d = tpScoreTableDefault();
    t = (t && typeof t === 'object') ? t : {};
    var num = function(x, def) { var n = Number(x); return isFinite(n) ? n : def; };
    var map = function(x, def) { return (x && typeof x === 'object' && !Array.isArray(x)) ? Object.assign({}, x) : Object.assign({}, def); };
    var tiers = function(x, def) {
        var arr = Array.isArray(x) ? x : def;
        return arr.filter(function(r) { return r && isFinite(Number(r.min)); })
            .map(function(r) { return { min: Number(r.min), pts: num(r.pts, 0) }; })
            .sort(function(a, b) { return a.min - b.min; });
    };
    return {
        v: 1,
        reg: map(t.reg, d.reg), regDefault: num(t.regDefault, d.regDefault),
        act: map(t.act, d.act), actDefault: num(t.actDefault, d.actDefault),
        fam: map(t.fam, d.fam), famDefault: num(t.famDefault, d.famDefault),
        pend: { per: num(t.pend && t.pend.per, d.pend.per), max: num(t.pend && t.pend.max, d.pend.max) },
        days: tiers(t.days, d.days), never: num(t.never, d.never),
        year: tiers(t.year, d.year), vol: tiers(t.vol, d.vol),
        newCfg: num(t.newCfg, d.newCfg), audit: num(t.audit, d.audit),
        deadline: { days: num(t.deadline && t.deadline.days, d.deadline.days), pts: num(t.deadline && t.deadline.pts, d.deadline.pts) },
        aging: { per: num(t.aging && t.aging.per, d.aging.per), max: num(t.aging && t.aging.max, d.aging.max) },
        updatedAt: t.updatedAt || '', by: t.by || ''
    };
}

/**
 * LA forma de leer la tabla del laboratorio (nunca tpState.scoreTable.x directo).
 * Mientras nadie la edite, la Familia sale de la criticidad de siempre (crítico 10,
 * alto 8): así el orden no salta al actualizar.
 */
function tpScoreTable() {
    if (tpState.scoreTable) return tpScoreTableNormalize(tpState.scoreTable);
    var t = tpScoreTableDefault();
    var ov = tpState.familyOverrides || {};
    Object.keys(ov).forEach(function(k) {
        if (ov[k] && ov[k].criticality === 'critical') t.fam[k] = 10;
        else if (ov[k] && ov[k].criticality === 'high') t.fam[k] = 8;
    });
    return tpScoreTableNormalize(t);
}

/** Une la tabla de dos equipos: gana la edición más reciente. PURA y simétrica. */
function tpScoreTableUnion(a, b) {
    var ok = function(x) { return x && typeof x === 'object' && x.updatedAt; };
    if (!ok(a)) return ok(b) ? b : (a || b || null);
    if (!ok(b)) return a;
    var aa = String(a.updatedAt), ba = String(b.updatedAt);
    if (aa !== ba) return aa > ba ? a : b;
    return JSON.stringify(a) >= JSON.stringify(b) ? a : b;
}
/** ¿`incoming` trae una tabla más nueva que `known`? PURA (la usa el sync). */
function tpScoreTableNewTo(known, incoming) {
    if (!incoming || typeof incoming !== 'object' || !incoming.updatedAt) return false;
    return tpScoreTableUnion(known, incoming) === incoming && JSON.stringify(known || null) !== JSON.stringify(incoming);
}

/**
 * [3.27.0] Dónde el año modelo NO separa familias para el score (decisión del laboratorio,
 * 30-oct-2026): Europa PRE-EURO 7 / EURO 7 y todo Middle East. Ahí MY26 y MY27 son UNA
 * familia (como la cuenta corporativo en el CoP por año calendario): mismo nivel de Familia,
 * mismos días sin probar, mismas probadas en el año, los pendientes, el volumen, "nueva" y
 * "postergada" de la familia entera. Solo la Actividad sigue siendo del año modelo (el OBD-II
 * es del MY nuevo). Una región/norma más = una fila aquí.
 */
var TP_SCORE_MY_MERGE = [
    { rgn: 'EUROPE', regs: ['PRE-EURO 7', 'EURO 7'] },
    { rgn: 'MIDDLE EAST' }
];

/** ¿El score junta los años modelo de esta configuración? PURA. */
function tpScoreMergesMy(cfg) {
    if (!cfg) return false;
    var n = function(v) { return String(v || '').trim().toUpperCase().replace(/\s+/g, ' '); };
    var rgn = n(cfg.rgn), reg = n(cfg.reg);
    if (rgn === 'EUROPA') rgn = 'EUROPE';
    return TP_SCORE_MY_MERGE.some(function(r) {
        if (n(r.rgn) !== rgn) return false;
        return !r.regs || r.regs.some(function(x) { return n(x).replace(/-/g, ' ') === reg.replace(/-/g, ' '); });
    });
}

/**
 * LA familia del score de una configuración: la de siempre (tpFamilyKeyForCfg), o sin año
 * modelo donde tpScoreMergesMy (segmento 'MY*'; la carrocería compartida del WVTA también se
 * une, COP_WVTA_SHARED_BODY). Ocho segmentos, así que todo parseo por posición sigue valiendo.
 */
function tpScoreFamKey(cfg) {
    var fk = tpFamilyKeyForCfg(cfg);
    if (!tpScoreMergesMy(cfg)) return fk;
    var p = fk.split('|');
    p[3] = 'MY*';
    if (typeof copBodySharedFor === 'function' && copBodySharedFor(p[0])) p[7] = '';
    return p.join('|');
}

/**
 * [3.29.2] LA forma de nombrar una familia del score. Donde el score junta años modelo
 * (tpScoreMergesMy), el MY se dice con todos los de la familia ("MY26+27") y, si la familia
 * del WVTA cubre todas las carrocerías (copBodySharedFor), la carrocería no se dice.
 * La usan el tablero de familias, "Cómo queda el orden" y el Resumen del año.
 */
function tpScoreFamLabel(cfg) {
    if (!cfg) return '';
    if (!tpScoreMergesMy(cfg)) return tpFamilyShortLabel(cfg);
    var fk = tpScoreFamKey(cfg), mys = {};
    (tpState.planData || []).forEach(function(o) {
        if (o && !o.paused && tpScoreFamKey(o) === fk && tpMyNum(o.my) !== null) mys[tpMyNum(o.my)] = true;
    });
    var shared = typeof copBodySharedFor === 'function' && copBodySharedFor(cfg.mod);
    var label = tpFamilyShortLabel(shared ? Object.assign({}, cfg, { body: '' }) : cfg);
    var my = Object.keys(mys).sort();
    if (!my.length) return label;
    return /\bMY\d{2,4}\b/.test(label) ? label.replace(/\bMY\d{2,4}\b/, 'MY' + my.join('+')) : label + ' MY' + my.join('+');
}

/**
 * Nivel (0–10) de una familia en la tabla de prioridad guardada. `oldKey` = la clave por año
 * modelo, por si el laboratorio guardó el nivel antes de que el score juntara los MY.
 */
function tpScoreFamilyLevel(famKey, oldKey) {
    var t = tpScoreTable();
    if (Object.prototype.hasOwnProperty.call(t.fam, famKey)) return Number(t.fam[famKey]);
    if (oldKey && Object.prototype.hasOwnProperty.call(t.fam, oldKey)) return Number(t.fam[oldKey]);
    return t.famDefault;
}

/**
 * Cambia el nivel de UNA familia directo en la tabla del laboratorio (Plan → Familias).
 * Mismo candado y auditoría que guardar la tabla entera; no toca un borrador abierto en Reglas.
 */
function tpScoreSetFamilyLevel(famKey, level) {
    if (typeof authRequire === 'function' && !authRequire('plan.manage', 'cambiar la prioridad de una familia')) { tpRefreshFamilies(); return false; }
    if (!famKey || !isFinite(level)) return false;
    var t = tpScoreTable(), before = tpScoreFamilyLevel(famKey);
    if (before === level) return true;
    t.fam[famKey] = level;
    t.updatedAt = new Date().toISOString();
    t.by = (typeof authState !== 'undefined' && authState.currentUser && authState.currentUser.name) || '';
    tpState.scoreTable = t;
    if (_tpScoreDraft) _tpScoreDraft.fam[famKey] = level;
    tpInvalidateCache();
    tpSave();
    if (typeof auditLog === 'function') auditLog('tp', 'tabla_prioridad', { type: 'family', label: famKey },
        'Nivel de la familia en la tabla de prioridad: ' + before + ' → ' + level, { before: { level: before }, after: { level: level } });
    tpRefreshFamilies();
    return true;
}

/** Puntos de un tramo: el del mayor `min` que no pasa de `x`. PURA. */
function tpScoreTier(tiers, x) {
    var pts = 0, v = Number(x) || 0;
    (tiers || []).forEach(function(t) { if (v >= t.min) pts = t.pts; });
    return pts;
}

/** Nivel de una clave en una tabla 0–10 (sin mayúsculas ni espacios de por medio). PURA. */
function tpScoreLevel(map, key, def) {
    var k = String(key || '').trim().toUpperCase();
    if (!k) return def;
    var hit = Object.keys(map || {}).find(function(m) { return String(m).trim().toUpperCase() === k; });
    return hit !== undefined ? Number(map[hit]) : def;
}

/**
 * LA definición del score. PURA: `f` son los hechos de una configuración y `t` la tabla.
 * f = {reg, act, actWhy, famKey, famLabel, hasReq, deficit, daysSince (null = nunca),
 *      yearCount, vol, isNew, audit, auditWhy, deadlineDays (null = sin fecha), agingWeeks}
 * Devuelve {total, parts:[{k, label, pts, why}]} — parts en el orden de la tabla.
 */
function tpScoreCompute(f, t) {
    f = f || {}; t = tpScoreTableNormalize(t);
    var parts = [];
    var add = function(k, label, pts, why) { parts.push({ k: k, label: label, pts: Math.round((Number(pts) || 0) * 10) / 10, why: why || '' }); };
    add('reg', 'Regulación', tpScoreLevel(t.reg, f.reg, t.regDefault), f.reg || '—');
    add('act', 'Actividad', tpScoreLevel(t.act, f.act, t.actDefault), f.actWhy || f.act || '—');
    var has = function(k) { return k && Object.prototype.hasOwnProperty.call(t.fam, k); };
    var famPts = has(f.famKey) ? Number(t.fam[f.famKey]) : has(f.famKeyOld) ? Number(t.fam[f.famKeyOld]) : t.famDefault;
    add('fam', 'Familia', famPts, f.famLabel || '');
    if (f.hasReq) {
        var dfc = Math.max(0, Number(f.deficit) || 0);
        add('pend', 'Pendientes', Math.min(dfc * t.pend.per, t.pend.max), dfc + ' por probar');
    } else {
        var yc = Math.max(0, Number(f.yearCount) || 0);
        add('year', 'Probadas en el año', tpScoreTier(t.year, yc), yc + ' en el año · sin REQ');
    }
    if (f.daysSince === null || f.daysSince === undefined) add('days', 'Sin probar', t.never, 'nunca probada');
    else add('days', 'Sin probar', tpScoreTier(t.days, f.daysSince), f.daysSince + ' días');
    add('vol', 'Volumen', tpScoreTier(t.vol, f.vol), (Number(f.vol) || 0).toLocaleString('es-MX') + ' u');
    if (f.isNew) add('new', 'Configuración nueva', t.newCfg, 'sin histórico');
    if (f.audit) add('audit', 'Auditoría', t.audit, f.auditWhy || '');
    if (f.deadlineDays !== null && f.deadlineDays !== undefined && f.deadlineDays <= t.deadline.days)
        add('deadline', 'Fecha límite', t.deadline.pts, f.deadlineDays < 0 ? 'vencida' : f.deadlineDays + ' días');
    var ag = Math.max(0, Number(f.agingWeeks) || 0);
    if (ag) add('aging', 'Postergada', Math.min(ag * t.aging.per, t.aging.max), ag + ' sem.');
    var total = parts.reduce(function(s, p) { return s + p.pts; }, 0);
    return { total: Math.round(total * 10) / 10, parts: parts };
}

/** Año modelo como número ("27 MODEL" → 27). PURA. */
function tpMyNum(my) { var m = /(\d{2,4})/.exec(String(my || '')); return m ? Number(m[1]) % 100 : null; }

/**
 * Índice de la evidencia para el score: por familia, la última fecha y cuántas en el año;
 * y qué modelo+año modelo ya tiene una prueba de OBD-II. Memoizado por lista.
 */
var _tpScoreIdxMemo = { list: null, key: '', data: null };
function _tpScoreIndex(list) {
    list = list || tpState.testedList || [];
    var vehs = (typeof db !== 'undefined' && db && Array.isArray(db.vehicles)) ? db.vehicles : [];
    var key = list.length + '|' + (tpState._lastSave || 0) + '|' + vehs.length + '|' + localToday();
    if (_tpScoreIdxMemo.list === list && _tpScoreIdxMemo.key === key) return _tpScoreIdxMemo.data;
    var year = localToday().slice(0, 4);
    var fam = {}, obd = {}, newestMy = {};
    (tpState.planData || []).forEach(function(c) {
        var n = tpMyNum(c.my), m = String(c.mod || '').toUpperCase();
        if (m && n !== null && (newestMy[m] === undefined || n > newestMy[m])) newestMy[m] = n;
    });
    list.forEach(function(t) {
        if (!t) return;
        var cfg = tpConfigByDesc(t.configText);
        if (!cfg) return;
        if (/OBD2/.test(String(t.purpose || ''))) obd[String(cfg.mod || '').toUpperCase() + '|' + tpMyNum(cfg.my)] = true;
        if (!tpTestedCountsForReq(t)) return;
        var fk = tpScoreFamKey(cfg), d = String(t.date || '').slice(0, 10);
        var e = fam[fk] || (fam[fk] = { last: '', year: 0 });
        if (d > e.last) e.last = d;
        if (d.slice(0, 4) === year) e.year++;
    });
    vehs.forEach(function(v) {
        if (!v || !/OBD2/.test(String(v.purpose || '')) || !v.config) return;
        obd[String(v.config['Modelo'] || '').toUpperCase() + '|' + tpMyNum(v.config['MODEL YEAR (VIN)'])] = true;
    });
    // [3.27.0] Lo de la familia entera para las que juntan años modelo: volumen, si ya tuvo
    // producción (para "nueva"), semanas postergada (la mayor) y los años modelo que la forman.
    var agg = {};
    (tpState.planData || []).forEach(function(c) {
        if (!c || c.paused || !tpScoreMergesMy(c)) return;
        var k = tpScoreFamKey(c);
        var a = agg[k] || (agg[k] = { vol: 0, hist: 0, total: 0, aging: 0, mys: {} });
        a.vol += (Number(c.total) || 0) + (Number(c.hist) || 0);
        a.hist += Number(c.hist) || 0;
        a.total += Number(c.total) || 0;
        a.aging = Math.max(a.aging, typeof tpCarryoverAge === 'function' ? tpCarryoverAge(c.desc) : 0);
        var my = tpMyNum(c.my);
        if (my !== null) a.mys[my] = true;
    });
    var data = { fam: fam, obd: obd, newestMy: newestMy, agg: agg };
    _tpScoreIdxMemo = { list: list, key: key, data: data };
    return data;
}

/**
 * La actividad que pide una configuración. OBD-II solo con el año modelo NUEVO (el más
 * reciente del modelo en el plan) que todavía no tiene una prueba de OBD-II registrada
 * (decisión del laboratorio, 30-oct-2026); si no, su propósito de siempre.
 */
function tpActivityFor(cfg, idx) {
    var p = tpPurposeForCfg(cfg);
    idx = idx || _tpScoreIndex();
    var m = String(cfg.mod || '').toUpperCase(), my = tpMyNum(cfg.my);
    if (m && my !== null && idx.newestMy[m] === my && !idx.obd[m + '|' + my]) {
        var o = /^COP-/.test(p) ? 'COP-OBD2' : /^ND-/.test(p) ? 'ND-OBD2' : 'EO-OBD2';
        return { act: o, why: o + ' · año modelo ' + my + ' nuevo, sin OBD-II registrada' };
    }
    return { act: p, why: p };
}

/** Los hechos de una configuración para el score. ctx = {deficit, hasReq, list}. */
function tpScoreFacts(cfg, testedN, ctx) {
    ctx = ctx || {};
    var idx = _tpScoreIndex(ctx.list);
    var famKeyOld = tpFamilyKeyForCfg(cfg);
    var famKey = tpScoreFamKey(cfg);
    var merged = famKey !== famKeyOld || tpScoreMergesMy(cfg);
    var ag = merged ? (idx.agg[famKey] || null) : null;
    var fe = idx.fam[famKey] || null;
    // [3.29.0] ctx.asOf: el día en que se evalúa (la proyección al 31 dic). Sin él, hoy.
    var today = ctx.asOf || localToday();
    var daysSince = null;
    if (fe && fe.last) daysSince = Math.max(0, Math.round((Date.parse(today + 'T12:00:00Z') - Date.parse(fe.last + 'T12:00:00Z')) / 86400000));
    // [3.27.0] Familia que junta años modelo: los pendientes son los de la familia entera
    // (los suma _tpAnalyze en ctx.famDeficit/famHasReq).
    var deficit = (merged && ctx.famDeficit !== undefined) ? ctx.famDeficit : ctx.deficit;
    var hasReq = (merged && ctx.famHasReq !== undefined) ? ctx.famHasReq : ctx.hasReq;
    if (deficit === undefined || hasReq === undefined) {
        var req = cfg.paused ? 0 : tpCalcRequired(cfg, tpReqRuleFor(cfg));
        if (deficit === undefined) deficit = Math.max(0, req - (testedN || 0));
        if (hasReq === undefined) hasReq = req > 0;
    }
    var reg = (typeof labRegionRegulation === 'function' && labRegionRegulation(cfg.reg, cfg.rgn)) || cfg.reg || '';
    var act = tpActivityFor(cfg, idx);
    var inCop = false;
    try { inCop = typeof copInScope === 'function' && copInScope(cfg).ok; } catch (e) {}
    var me = String(cfg.rgn || '').trim().toUpperCase() === 'MIDDLE EAST';
    var ov = (tpState.familyOverrides || {})[famKeyOld];
    var dl = null;
    if (ov && ov.deadline) dl = Math.ceil((Date.parse(ov.deadline + 'T12:00:00Z') - Date.parse(today + 'T12:00:00Z')) / 86400000);
    return {
        reg: reg, act: act.act, actWhy: act.why, famKey: famKey, famKeyOld: famKeyOld,
        famLabel: ag ? 'MY' + Object.keys(ag.mys).sort().join('+') + ' juntos' : '',
        hasReq: !!hasReq, deficit: deficit, daysSince: daysSince, yearCount: fe ? fe.year : 0,
        vol: ag ? ag.vol : (Number(cfg.total) || 0) + (Number(cfg.hist) || 0),
        isNew: ag ? (ag.hist === 0 && ag.total > 0) : (Number(cfg.hist) || 0) === 0 && (Number(cfg.total) || 0) > 0,
        audit: inCop || me, auditWhy: inCop ? 'alcance CoP' : (me ? 'Middle East' : ''),
        deadlineDays: dl,
        agingWeeks: ag ? ag.aging : (typeof tpCarryoverAge === 'function' ? tpCarryoverAge(cfg.desc) : 0)
    };
}

/** El score con su desglose. `table` opcional (la vista previa pasa la que se está editando). */
function tpScoreBreakdown(cfg, testedN, ctx, table) {
    return tpScoreCompute(tpScoreFacts(cfg, testedN, ctx), table || tpScoreTable());
}

/**
 * [3.26.0] El score de una configuración = suma de puntos de la tabla de prioridad
 * (tpScoreCompute). ctx = {deficit, hasReq, list}: sin ctx se calcula de la regla.
 */
function tpPriorityScore(cfg, testedN, ctx) {
    return tpScoreBreakdown(cfg, testedN, ctx).total;
}

// Texto "por qué se priorizó": [3.26.0] los puntos de la tabla, de mayor a menor.
function tpScoreReason(cfg, testedN, ctx) {
    var b = tpScoreBreakdown(cfg, testedN, ctx);
    return b.parts.filter(function(p) { return p.pts; }).sort(function(a, c) { return c.pts - a.pts; })
        .map(function(p) { return p.label + ' ' + p.pts + (p.why ? ' (' + p.why + ')' : ''); }).join(' · ');
}

// Detalle de score para mostrar el "por qué" en cada item del plan.
function tpBuildScoreDetail(cfg, n, req, score) {
    // [v23.1] Solo las que acreditan el REQ: una prueba de OBD2 no debe "refrescar"
    // la antigüedad de emisiones de esa configuración ni bajarle el empuje.
    var lastTested = '';
    for (var i = tpState.testedList.length - 1; i >= 0; i--) {
        var _t = tpState.testedList[i];
        if (_t && _t.configText === cfg.desc && tpTestedCountsForReq(_t)) { lastTested = _t.date || ''; break; }
    }
    return { deficit: Math.max(0, req - n), score: score, lastTested: lastTested, reason: tpScoreReason(cfg, n, { deficit: Math.max(0, req - n), hasReq: req > 0 }) };
}

// Cache for tpGetAnalysis — invalidated on plan/tested changes
var _tpAnalysisCache = { key: '', data: null };

function tpGetAnalysis() {
    // v20: `_lastSave` entra en la clave. Sin él, quitar y agregar una prueba el mismo
    // día dejaba la clave IDÉNTICA y el análisis servía datos viejos — justo lo que
    // pasa al palomear y despalomear en el plan.
    var cacheKey = tpState.planData.length + ':' + tpState.testedList.length + ':' +
                   (tpState.testedList.length > 0 ? tpState.testedList[tpState.testedList.length-1].date : '') +
                   ':' + (tpState._lastSave || 0) + ':' + _tpCopUsableRev + ':' + tpCopReqRev();
    if (_tpAnalysisCache.key === cacheKey && _tpAnalysisCache.data) return _tpAnalysisCache.data;

    var result = _tpAnalyze(tpState.testedList);

    _tpAnalysisCache = { key: cacheKey, data: result };
    return result;
}

// ═══════════════════════════════════════════════════════════════════════════════
// [3.13.0] EL REQ DE CORPORATIVO EN EL PLAN
//
// Para las parejas de COP_HQ_RULES ([3.22.0] Europa PRE-EURO 7 y EURO 7, Medio Oriente BL7m
// EURO-5) el Plan ya no pide lo de Plan → Reglas por configuración: pide lo que le
// falta a la familia DEL AÑO CALENDARIO según corporativo — el mismo número del
// estatus semanal (copYearReportModel). Sin esto el armador proponía MY27 en familias
// que corporativo ya daba por cumplidas con los MY26 del año.
//   pendiente = REQ del año − ensayos que cuentan − en curso − declaradas/propuestas
// y se reparte entre las configuraciones que siguen en producción (copYearPlanSplit).
// El resto del catálogo (USA, Canadá, México, Australia, General EURO-2/4…) sigue con
// sus reglas. Se apaga en Plan → Reglas (tpState.copReqMode, sincronizado).
// ═══════════════════════════════════════════════════════════════════════════════

/** ¿El Plan usa el REQ de corporativo? Encendido salvo que el laboratorio lo apague. */
function tpCopReqModeOn() {
    var m = tpState.copReqMode;
    return !(m && typeof m === 'object' && m.on === false);
}

/** Une el interruptor de dos equipos: gana el cambio más reciente. PURA y simétrica. */
function tpCopReqModeUnion(a, b) {
    var ok = function(x) { return x && typeof x === 'object' && typeof x.on === 'boolean'; };
    if (!ok(a)) return ok(b) ? b : (a || b || null);
    if (!ok(b)) return a;
    var aa = String(a.at || ''), ba = String(b.at || '');
    if (aa !== ba) return aa > ba ? a : b;
    return JSON.stringify(a) >= JSON.stringify(b) ? a : b;
}

/** ¿`incoming` trae un cambio del interruptor más nuevo que `known`? PURA (la usa el sync). */
function tpCopReqModeNewTo(known, incoming) {
    if (!incoming || typeof incoming !== 'object' || typeof incoming.on !== 'boolean') return false;
    if (!known || typeof known !== 'object' || typeof known.on !== 'boolean') return true;
    return tpCopReqModeUnion(known, incoming) === incoming && JSON.stringify(known) !== JSON.stringify(incoming);
}

/** Enciende o apaga el REQ de corporativo en el Plan (permiso del plan, auditado). */
function tpSetCopReqMode(on) {
    if (typeof authRequire === 'function' && !authRequire('plan.manage', 'cambiar de dónde sale el REQ de CoP')) return false;
    var before = tpCopReqModeOn();
    on = !!on;
    if (before === on) return true;
    var who = (typeof authState !== 'undefined' && authState.currentUser && authState.currentUser.name) || '';
    tpState.copReqMode = { on: on, at: new Date().toISOString(), by: who };
    _tpCopReqMemo = { key: null, data: null };
    if (typeof auditLog === 'function') {
        auditLog('testplan', 'req_cop_corporativo', { type: 'plan', label: 'REQ de CoP en el Plan' },
                 on ? 'El Plan pide el REQ de corporativo (año calendario)' : 'El Plan vuelve a las reglas de Plan → Reglas para CoP',
                 { before: { copCorporativo: before }, after: { copCorporativo: on } });
    }
    tpSave();
    if (typeof tpRender === 'function') tpRender();
    return true;
}

/** Huella de lo que mueve el REQ de corporativo (para las cachés que cuentan probadas). */
function tpCopReqRev() {
    if (!tpCopReqModeOn()) return 'off';
    return String((typeof _copRev !== 'undefined') ? _copRev : 0) + ':' + (_tpCopReqAt || localToday());
}

var _tpCopReqMemo = { key: null, data: null };
var _tpCopReqAt = null;      // [3.46.0] ver tpSelectWeeklyItems
/**
 * [3.13.0] Lo que no depende de la lista de probadas: REQ y hechas de cada familia del
 * año (del estatus de corporativo), los vehículos en curso y los meses que vienen.
 * Memoizada. null si el modo está apagado o el módulo CoP no está.
 */
function tpCopReqBase() {
    if (!tpCopReqModeOn()) return null;
    if (typeof copYearReportModel !== 'function' || typeof copHqRuleFor !== 'function' ||
        typeof copYearKeyOf !== 'function' || typeof copInScope !== 'function') return null;
    var vehs = (typeof db !== 'undefined' && db && Array.isArray(db.vehicles)) ? db.vehicles : [];
    var today = _tpCopReqAt || localToday();      // [3.46.0] el año de la semana que se arma
    var key = [today, vehs.length, _tpCopUsableRev, (typeof _copRev !== 'undefined') ? _copRev : 0,
               tpState._lastSave || 0, tpState.planData.length].join('|');
    if (_tpCopReqMemo.key === key) return _tpCopReqMemo.data;
    var data = null;
    try {
        var model = copYearReportModel({ cutIso: today });
        var year = model.year;
        var fams = {};
        model.rows.forEach(function(r) {
            fams[r.key] = { key: r.key, label: r.label, rule: r.rule, req: r.req, done: r.done, inFlight: 0, vol: r.vol };
        });
        var excluded = {};
        (model.excluded || []).forEach(function(x) { excluded[x.key] = x; });
        // [3.29.0] En curso: una sola definición (copYearInFlight), la misma que lee el reporte.
        var inFlightIds = {};
        (typeof copYearInFlight === 'function' ? copYearInFlight(vehs, year) : []).forEach(function(x) {
            if (!fams[x.yk]) return;
            fams[x.yk].inFlight++;
            inFlightIds[String(x.id)] = true;
        });
        // Meses que vienen (este incluido): de ahí sale qué configuración sigue en producción.
        var ty = Number(today.slice(0, 4)), tm = Number(today.slice(5, 7));
        var upIdx = [];
        tpMonths().forEach(function(l, i) {
            var p = (typeof _copRepMonth === 'function') ? _copRepMonth(l) : null;
            if (p && (p.y > ty || (p.y === ty && p.m >= tm))) upIdx.push(i);
        });
        data = { year: year, fams: fams, excluded: excluded, inFlightIds: inFlightIds, upIdx: upIdx };
    } catch (e) {
        console.warn('tpCopReqBase:', e);
        data = null;
    }
    _tpCopReqMemo = { key: key, data: data };
    return data;
}

/**
 * [3.13.0] El reparto del REQ de corporativo sobre una lista de probadas (la real o la
 * rodante del horizonte). Cuenta lo declarado del año y las filas que el generador
 * simula (`source:'plan'`): así una semana propuesta baja el pendiente de la siguiente.
 * Devuelve null si no aplica, o {year, byDesc:{desc: yk}, fam:{yk:{…, pending, split}}}.
 */
function _tpCopReqPlan(list, base) {
    if (!base) return null;
    var byDesc = {}, fam = {};
    tpState.planData.forEach(function(cfg) {
        if (!cfg || !cfg.desc || !copInScope(cfg).ok || !copHqRuleFor(cfg)) return;
        var yk = copYearKeyOf(tpFamilyKeyForCfg(cfg), base.year);
        if (!yk) return;
        byDesc[cfg.desc] = yk;
        var up = 0;
        base.upIdx.forEach(function(i) { up += Number((cfg.m || [])[i]) || 0; });
        var f = fam[yk] || (fam[yk] = { key: yk, cfgs: [], declared: 0 });
        f.cfgs.push({ desc: cfg.desc, upcoming: up, total: cfg.total || 0, paused: !!cfg.paused });
    });
    (list || []).forEach(function(t) {
        if (!t || !tpTestedCountsForReq(t)) return;
        var yk = byDesc[t.configText];
        if (!yk) return;
        // [3.22.0] Una declaración con otro propósito (EO, correlación…) no cubre el CoP.
        if (t.purpose && typeof copPurposeCounts === 'function' && !copPurposeCounts(t.purpose)) return;
        if (t.source === 'plan') {                                       // propuesta del horizonte
            // [3.46.0] La de una semana de diciembre no cubre el año siguiente.
            var _d = String(t.week || t.date);
            if (/^\d{4}-/.test(_d) && _d.slice(0, 4) !== String(base.year)) return;
            fam[yk].declared++; return;
        }
        if (!tpTestedIsDeclared(t)) return;                              // lo demás ya está en db
        if (String(t.date || '').slice(0, 4) !== String(base.year)) return;
        if (t.vehicleId != null && base.inFlightIds[String(t.vehicleId)]) return;  // ya cuenta en curso
        fam[yk].declared++;
    });
    Object.keys(fam).forEach(function(yk) {
        var f = fam[yk], b = base.fams[yk];
        f.excluded = !!base.excluded[yk];
        f.req = b ? b.req : 0;
        f.done = b ? b.done : 0;
        f.inFlight = b ? b.inFlight : 0;
        f.label = b ? b.label : (base.excluded[yk] ? base.excluded[yk].label : '');
        f.rule = b ? b.rule : '';
        f.pending = f.excluded ? 0 : copYearPlanPending(f);
        f.covered = Math.max(0, f.req - f.pending);
        // [3.30.0] El rin no separa pruebas: el reparto va por grupo de rin, no por llanta.
        f.split = copYearPlanSplit(f.pending, _tpTireCollapseSplit(f.cfgs));
        // A quién se le acredita lo ya cubierto: la primera del reparto, o la de más volumen.
        var rep = Object.keys(f.split)[0];
        if (!rep) {
            var live = f.cfgs.filter(function(c) { return !c.paused; });
            var pool = live.length ? live : f.cfgs;
            pool = pool.slice().sort(function(a, b2) { return (b2.upcoming - a.upcoming) || (b2.total - a.total) || (a.desc < b2.desc ? -1 : 1); });
            rep = pool.length ? pool[0].desc : '';
        }
        f.rep = rep;
    });
    return { year: base.year, byDesc: byDesc, fam: fam };
}

/**
 * [3.30.0] Junta las configuraciones de una familia de corporativo que solo difieren en el
 * rin: una entrada por grupo (la de más producción por venir lleva el nombre, los volúmenes
 * se suman). Así copYearPlanSplit no reparte la familia entre llantas.
 */
function _tpTireCollapseSplit(cfgs) {
    var by = {}, out = [];
    (cfgs || []).forEach(function(c) {
        var cfg = tpConfigByDesc(c.desc) || c;
        var k = tpTireGroupKey(cfg);
        var e = by[k];
        if (!e) { e = by[k] = { list: [] }; out.push(e); }
        e.list.push(c);
    });
    return out.map(function(e) {
        var live = e.list.filter(function(c) { return !c.paused; });
        var pool = (live.length ? live : e.list).slice().sort(function(a, b) {
            return ((b.upcoming || 0) - (a.upcoming || 0)) || ((b.total || 0) - (a.total || 0)) || (a.desc < b.desc ? -1 : 1);
        });
        return { desc: pool[0].desc, paused: !live.length,
                 upcoming: live.reduce(function(s, c) { return s + (Number(c.upcoming) || 0); }, 0),
                 total: live.reduce(function(s, c) { return s + (Number(c.total) || 0); }, 0) };
    });
}

/** [3.13.0] Lo que dice el Plan de una familia de corporativo (para la cobertura y las tarjetas). */
function tpCopReqSummary() {
    var base = tpCopReqBase();
    var P = _tpCopReqPlan(tpState.testedList, base);
    if (!P) return null;
    var list = Object.keys(P.fam).map(function(k) { return P.fam[k]; }).filter(function(f) { return f.req > 0 || f.excluded; });
    return {
        year: P.year, families: list.length,
        req: list.reduce(function(s, f) { return s + f.req; }, 0),
        pending: list.reduce(function(s, f) { return s + f.pending; }, 0),
        configs: Object.keys(P.byDesc).length,
        byKey: P.fam
    };
}

/**
 * [v23.1] El cálculo del análisis SOBRE UNA LISTA CUALQUIERA de probadas.
 *
 * Se extrajo de `tpGetAnalysis` (que queda como el envoltorio memoizado sobre
 * `tpState.testedList`) para que los generadores de HORIZONTE — el mes y el
 * simulador — puedan preguntar "¿cómo queda el déficit DESPUÉS de la semana 1?"
 * en vez de reimplementar la resta a mano. Ése era el corazón de la deuda de los
 * tres lazos greedy: cada uno llevaba su propio `Map` de conteo simulado y su
 * propia fórmula de déficit, así que las mejoras del semanal (cuota de la cola,
 * filtros, inventario, obligatorias) no llegaban nunca.
 *
 * PURA respecto a `tpState.testedList`: no lee ni escribe la lista global.
 */
function _tpAnalyze(list, opts) {
    var src = list || [];
    var asOf = (opts && opts.asOf) || null;
    var porDesc = {};
    src.forEach(function(t) {
        if (!t || !tpTestedCountsForReq(t)) return;
        (porDesc[t.configText] || (porDesc[t.configText] = [])).push(t);
    });
    // [3.13.0] Las familias de corporativo se cuentan por año calendario (ver tpCopReqBase).
    var _hq = _tpCopReqPlan(src, tpCopReqBase());
    // [3.30.0] El rin no separa pruebas: REQ y probadas por grupo de rin (tpTireGroupsCompute).
    var _counts = {};
    Object.keys(porDesc).forEach(function(d) {
        _counts[d] = { n: porDesc[d].length, nDecl: porDesc[d].filter(tpTestedIsDeclared).length };
    });
    var _TG = tpTireGroupsCompute(tpState.planData.filter(function(c) { return !(_hq && _hq.byDesc[c.desc]); }),
                                  _counts, tpReqRuleFor);
    var rows = tpState.planData.map(cfg => {
        if (_hq && _hq.byDesc[cfg.desc]) return _tpAnalyzeCopCfg(cfg, porDesc[cfg.desc] || [], _hq.fam[_hq.byDesc[cfg.desc]], _hq.year, src);
        const g = _TG.groups[_TG.byDesc[cfg.desc]];
        const rule = g.rule || tpReqRuleFor(cfg);
        // [v23.1] `tpTestedCountsForReq` es LA forma de contar contra el REQ: filtra los
        // propósitos que no acreditan (OBD2 por defecto). Ver tpReqPurposes().
        const filas = porDesc[cfg.desc] || [];
        const n = filas.length;
        // v20: aditivo. `testedN` NO cambia de significado — sigue contando todo, para
        // que la palomita manual sí baje el déficit (es justo su razón de ser). Al lado
        // va el número solo-verificadas, que nunca se oculta.
        const nDecl = filas.filter(tpTestedIsDeclared).length;
        const nVer = n - nDecl;
        // [3.30.0] `testedN` sigue siendo la evidencia de ESTA configuración; contra el REQ
        // cuentan las del grupo de rin (`reqTested`). Solo la `rep` pide.
        const isRep = g.rep === cfg.desc;
        const many = g.members.length > 1;
        const req = isRep ? g.req : 0; // v16.2: pausada = no exige (ya excluida del volumen del grupo)
        const gn = g.n;
        const comp = req > 0 ? Math.min(gn / req, 1) : 1;
        const st = comp >= 1 ? 'ok' : comp >= 0.5 ? 'warn' : 'crit';
        // v16.2: cuánto volumen entra al cálculo y qué regla se usó — para transparencia total
        const ruleInfo = { label: rule.label || '(sin nombre)', matchType: rule._matchType, ratio: rule.ratio, per: rule.per,
            vol: many ? g.total + g.hist : cfg.total + cfg.hist,
            formula: many
                ? (isRep ? 'Rines juntos (' + g.tires.map(tpTireShort).join(', ') + '): (' + g.total.toLocaleString() + ' plan + ' + g.hist.toLocaleString() + ' hist) × ' + rule.ratio + '/' + rule.per.toLocaleString() + ' · probadas de cualquier rin: ' + gn
                         : 'El rin no separa pruebas: el REQ lo lleva ' + (tpConfigByDesc(g.rep) ? tpTireShort(tpConfigByDesc(g.rep).tire) : g.rep) + ' con todos los rines juntos')
                : '(' + cfg.total.toLocaleString() + ' plan + ' + cfg.hist.toLocaleString() + ' hist) × ' + rule.ratio + '/' + rule.per.toLocaleString() };
        const row = { ...cfg, testedN: n, testedVerified: nVer, testedDeclared: nDecl,
                 required: req, deficit: Math.max(0, req - gn), compliance: comp, status: st, score: 0, ruleInfo: ruleInfo,
                 reqTested: gn, reqVerified: gn - g.nDecl,
                 _scoreHasReq: req > 0 };
        if (many) row.tireGroup = { key: g.key, rep: g.rep, members: g.members, tires: g.tires, n: gn, req: g.req };
        if (many && !isRep) row.tireOf = g.rep;
        return row;
    });
    // [3.27.0] Segunda pasada: el score. Donde el score junta años modelo (tpScoreMergesMy), los
    // pendientes son la suma de la familia entera; así MY26 y MY27 de una familia valen lo mismo.
    var fam = {};
    rows.forEach(function(r) {
        if (!tpScoreMergesMy(r)) return;
        var k = tpScoreFamKey(r), e = fam[k] || (fam[k] = { deficit: 0, hasReq: false });
        e.deficit += Number(r.deficit) || 0;
        if (r._scoreHasReq) e.hasReq = true;
    });
    rows.forEach(function(r) {
        var e = tpScoreMergesMy(r) ? fam[tpScoreFamKey(r)] : null;
        r.scoreCtx = { deficit: r.deficit, hasReq: !!r._scoreHasReq };
        if (asOf) r.scoreCtx.asOf = asOf;
        // [3.29.0] Con una lista que no es la real (la proyección), el desglose que se pinte
        // después tiene que leer ESA lista o diría otros puntos. No enumerable: no se copia.
        if (src !== tpState.testedList) Object.defineProperty(r.scoreCtx, 'list', { value: src, enumerable: false });
        if (e) { r.scoreCtx.famDeficit = e.deficit; r.scoreCtx.famHasReq = e.hasReq; }
        delete r._scoreHasReq;
        r.score = tpPriorityScore(r, r.testedN, Object.assign({ list: src }, r.scoreCtx));
    });
    return rows.sort((a, b) => b.score - a.score);
}

/**
 * [3.13.0] Una configuración de una familia de corporativo. `required`/`deficit` salen de
 * la familia del año: la configuración a la que le toca el reparto pide su parte; la que
 * acredita lo cubierto lleva además las hechas (así la familia cumplida cuenta como
 * cumplida en la cobertura); las demás piden 0. `testedN` sigue siendo la evidencia de la
 * configuración. `copYear` lo declara.
 */
function _tpAnalyzeCopCfg(cfg, filas, f, year, list) {
    const n = filas.length;
    const nDecl = filas.filter(tpTestedIsDeclared).length;
    const share = (f.split && f.split[cfg.desc]) || 0;
    const credited = (f.rep === cfg.desc) ? f.covered : 0;
    const req = share + credited;
    const comp = req > 0 ? credited / req : 1;
    const st = req === 0 || share === 0 ? 'ok' : comp >= 0.5 ? 'warn' : 'crit';
    const ruleTxt = f.rule === 'one' ? '1 ensayo por familia al año' : 'lotes de producción';
    const ruleInfo = { label: 'CoP corporativo ' + year + ' (' + ruleTxt + ')', matchType: 'cop-corporativo', ratio: 0, per: 0,
        vol: cfg.total + cfg.hist,
        formula: f.excluded ? 'Familia fuera del reporte CoP ' + year + ' (⚙️ Familias): no pide.'
            : 'Familia ' + year + ': REQ ' + f.req + ' − hechas ' + f.done + ' − en curso ' + f.inFlight +
              ' − declaradas ' + f.declared + ' = faltan ' + f.pending + (share ? ' · a esta configuración: ' + share : '') };
    return { ...cfg, testedN: n, testedVerified: n - nDecl, testedDeclared: nDecl,
             required: req, deficit: share, compliance: comp, status: st, score: 0, _scoreHasReq: f.req > 0 && !f.excluded, ruleInfo: ruleInfo,
             copYear: { year: year, key: f.key, label: f.label, rule: f.rule, req: f.req, done: f.done, inFlight: f.inFlight,
                        declared: f.declared, pending: f.pending, share: share, excluded: f.excluded } };
}

function tpInvalidateCache() {
    _tpAnalysisCache = { key: '', data: null };
    // v16.4: el backlog se deriva del análisis, así que comparte su ciclo de invalidación
    // (incluido el pull de Firebase, que entra por _fbTpUISync → tpInvalidateCache).
    if (typeof tpBacklogInvalidate === 'function') tpBacklogInvalidate();
    _tpAgesCache = { key: '', data: null };
    // v20: el tablero de la semana también se deriva del plan y de db.vehicles.
    if (typeof tpBoardInvalidate === 'function') tpBoardInvalidate();
    // v23: y el plan vigente de cada semana (aceptar/desaceptar/borrar lo cambia).
    if (typeof tpWeekPlanInvalidate === 'function') tpWeekPlanInvalidate();
    // 2.0.0: el catálogo unificado depende de planData y de las configs manuales.
    tpCatalogInvalidate();
}

// v16.2: LA definición única de "cobertura" en toda la plataforma — % de configuraciones
// vigentes (con volumen > 0, sin pausar) cuyo REQ ya está cumplido. Antes cada pantalla
// (badge del Plan, HOY, Ejecutivo, PDF) calculaba su propio número por su cuenta y no
// coincidían entre sí; ahora todas llaman a este único helper.
function tpCoverageSummary() {
    var analysis = tpGetAnalysis();
    var vigentes = analysis.filter(function(a) { return a.required > 0; }); // paused/sin-vol ya vienen con required=0
    var ok = vigentes.filter(function(a) { return a.status === 'ok'; }).length;
    var totalReq = analysis.reduce(function(s, a) { return s + a.required; }, 0);
    var totalTested = analysis.reduce(function(s, a) { return s + a.testedN; }, 0);
    var deficit = analysis.reduce(function(s, a) { return s + a.deficit; }, 0);
    // v20 — ADITIVO. Ninguna llave existente cambia de significado: `pct`, `deficit` y
    // `totalTested` siguen contando las declaradas a mano, porque la palomita existe
    // justo para que el operador diga "esto ya se hizo, deja de proponérmelo"; si no
    // bajara el déficit, la config volvería la semana siguiente y la palomita sería
    // inútil. Pero el número solo-verificadas va AL LADO, siempre visible: nunca
    // ocultar, siempre declarar (el principio del semáforo del CoP).
    var totalDeclared = analysis.reduce(function(s, a) { return s + (a.testedDeclared || 0); }, 0);
    var okVerified = vigentes.filter(function(a) { return (a.reqVerified != null ? a.reqVerified : (a.testedVerified || 0)) >= a.required; }).length;
    var _noReq = tpNoReqBreakdown();
    return {
        vigentes: vigentes.length,
        ok: ok,
        pct: vigentes.length > 0 ? Math.round((ok / vigentes.length) * 100) : 0,
        totalReq: totalReq,
        totalTested: totalTested,
        deficit: deficit,
        totalDeclared: totalDeclared,
        // [v23.1] Ya NO es un diagnóstico: es lo que quedó FUERA del REQ. `totalTested`
        // (y por tanto `pct`/`deficit`) cuenta solo lo que acredita — ver
        // `tpTestedCountsForReq`. Lo excluido se declara aquí y se pinta en Probados:
        // nunca se oculta, el principio del semáforo del CoP.
        totalNoEmisiones: _noReq.total,
        noReqPorProposito: _noReq.byPurpose,
        totalRegistradas: (tpState.testedList || []).length,
        totalVerified: totalTested - totalDeclared,
        okVerified: okVerified,
        pctVerified: vigentes.length > 0 ? Math.round((okVerified / vigentes.length) * 100) : 0,
        // [3.13.0] De dónde sale el REQ de las familias de corporativo (null = apagado):
        // esas configuraciones cuentan por familia del año, no por regla de ratio.
        copCorporativo: (function() {
            var c = tpCopReqSummary();
            return c ? { year: c.year, families: c.families, req: c.req, pending: c.pending, configs: c.configs } : null;
        })()
    };
}

// ── Init: load plan from embedded CSV data ──
function tpInit() {
    // v23: migraciones de una sola vez, VERSIONADAS (ver _tpMigrPending). Van aquí y no
    // al parsear el archivo porque necesitan `tpWeekCapacity`/`tpPlanId`, que se definen
    // más abajo. Son derivaciones puras: repetirlas no cuesta nada.
    try { tpMigrateCapacity(); } catch (e) { console.error('tpMigrateCapacity:', e); }
    try { tpEnsureItemUids(); } catch (e) { console.error('tpEnsureItemUids:', e); }
    // [2.33.0] El módulo abre en el CALENDARIO: es la única vista de planeación; de ahí
    // se entra a una semana ("Mi semana") para mover y asignar sus pruebas.
    tpState.activeTab = 'tp-calendar';
    window._tpLastTab = null;
    if (tpState.planData.length === 0) {
        tpLoadPlanFromCSV_CONFIGURATIONS();
    }
    tpRender();
}

function tpLoadPlanFromCSV_CONFIGURATIONS() {
    // Build plan from the embedded CSV + use the production plan CSV structure
    // For now, create entries from allConfigurations with zero production data
    // The real plan gets loaded via CSV import
    // We check if there's already saved plan data
    if (tpState.planData.length > 0) return;
    console.log('TP: No plan data found. Use CSV import in Production tab to load plan.');
}

// ── Auto-feed from COP15 releases ──
// opts.skipSave: el llamador (cascada de liberación) hace un único tpSave al final
function tpAutoFeedFromRelease(vehicle, opts) {
    opts = opts || {};
    if (!vehicle || !vehicle.configCode) return false;
    if (!TP_PURPOSES_VALID.includes(vehicle.purpose)) return false;
    // Las pruebas marcadas "Fuera de Plan" (v.adhoc) se excluyen a proposito del conteo del plan.
    if (vehicle.adhoc) {
        console.log('TP: se omite el auto-feed de una prueba fuera de plan', vehicle.vin || vehicle.id);
        return false;
    }

    if (!Array.isArray(tpState.testedList)) tpState.testedList = [];

    // v23: DEDUP POR VEHICULO. Rearchivar el mismo vehiculo (desarchivar y volver a
    // aprobar, o correr el lote dos veces) empujaba una segunda fila y contaba la
    // misma prueba dos veces en la cobertura. La identidad es el id del vehiculo;
    // el VIN cubre las filas escritas antes de v23.
    var yaEsta = tpState.testedList.some(function(t) {
        if (!t || t.source === 'plan-manual') return false;
        if (t.vehicleId != null && vehicle.id != null) return t.vehicleId === vehicle.id;
        return !!vehicle.vin && tpTestedVin(t) === vehicle.vin;
    });
    if (yaEsta) {
        console.log('TP: ese vehículo ya estaba registrado como probado', vehicle.vin || vehicle.id);
        return false;
    }

    // v23: la fecha es la de la PRUEBA, no la del dia en que se aprobo. Una prueba del
    // viernes aprobada el lunes se contaba en la semana equivocada.
    var fecha = opts.date || _tpVehicleTestDate(vehicle);

    const entry = {
        configText: vehicle.configCode,
        date: fecha,
        vin: vehicle.vin || '',
        vehicleId: vehicle.id,
        note: `VIN: ${vehicle.vin} — Auto desde COP15`,
        source: 'cop15-release',
        purpose: vehicle.purpose,
    };
    // v20: una declaracion a mano es un MARCADOR de posicion hasta que hay evidencia
    // real. Al llegar la liberacion de esa config, la mas vieja se retira: si no, la
    // misma prueba contaria dos veces (declarada + verificada) e inflaria la cobertura.
    //
    // v23: acotada a la SEMANA de la prueba. Antes empataba solo por `configText`, asi
    // que liberar una config borraba la primera declaracion de esa config en TODA la
    // historia — incluida la de otra semana, que quedaba con `declared:true` y sin
    // ninguna fila que la respaldara.
    var semana = (typeof _tpMonday === 'function' && typeof _tpFmtDate === 'function')
                 ? _tpFmtDate(_tpMonday(new Date(fecha + 'T12:00:00'))) : null;
    var finSemana = null;
    if (semana) {
        var f = new Date(semana + 'T00:00:00'); f.setDate(f.getDate() + 6);
        finSemana = _tpFmtDate(f);
    }
    // v23.1: solo una liberación que ACREDITA retira la declarada. Una prueba de OBD2
    // no es la prueba de emisiones que esa declaración prometía: retirarla dejaría a la
    // configuración sin nada que la respalde y le subiría el déficit sin avisar.
    //
    // [2.27.0] Si el llamador ya sabe QUÉ fila va a acreditar (`opts.creditRow`), se
    // retira la declaración de ESA fila y de ninguna otra: con dos filas declaradas de
    // la misma config, empatar por `configText` podía borrar la de la fila equivocada.
    var _cr = opts.creditRow || null;
    var _decl = !tpTestedCountsForReq(entry) ? -1 : tpState.testedList.findIndex(function(t) {
        if (!t || !tpTestedIsDeclared(t)) return false;
        if (_cr) return t.planId === _cr.planId && !!_cr.uid && t.itemUid === _cr.uid;
        if (t.configText !== vehicle.configCode) return false;
        if (!semana) return true;
        return t.date >= semana && t.date <= finSemana;
    });
    if (_decl >= 0) {
        entry.promotedFrom = 'plan-manual';
        entry.note += ' (sustituye una declarada a mano)';
        tpState.testedList.splice(_decl, 1);
    }
    tpState.testedList.push(entry);
    if (typeof tpInvalidateCache === 'function') tpInvalidateCache();
    if (!opts.skipSave) tpSave();
    tpUpdateBadges();
    auditLog('tp', 'vehicle_tested', {type:'plan', label:vehicle.configCode}, 'VIN: ' + (vehicle.vin || ''));
    return true;
}

// ═══════════════════════════════════════════════════════════════════════════════
// [v23] EL CREDITO DE UNA LIBERACION — una sola definicion
//
// Antes eran dos llamadas sueltas en dos sitios (`approveAndArchive` y
// `v7BatchRelease`) que ya divergian: el lote descartaba el resultado del marcado
// y por tanto no ofrecia sustitucion. Y faltaba lo principal: si ninguna fila del
// plan empataba, el vehiculo liberado quedaba INVISIBLE en Mi semana. Sumaba a la
// cobertura, pero la semana no lo mostraba — que es justo lo que el laboratorio
// reportaba como "corri la prueba y el plan sigue en rojo".
//
// Reglas:
//  · La semana es la de la PRUEBA, no la de hoy. Una prueba del viernes aprobada
//    el lunes acredita la semana en que se corrio, o el avance de la semana miente.
//  · Solo se toca el plan VIGENTE de esa semana (`tpWeekPlanFor`), nunca una
//    propuesta sin aceptar ni una semana futura.
//  · Si no hay fila que empate, se AGREGA una marcada `unplanned` — y se puede
//    quitar del plan sin tocar la cobertura.
//  · Si esa semana no tiene ningun plan, NO se inventa uno. Crear un plan como
//    efecto secundario de archivar un vehiculo es exactamente la clase de bug que
//    produjo el issue #126. La evidencia queda en `testedList` y el tablero lo
//    declara en su estado vacio.
// ═══════════════════════════════════════════════════════════════════════════════

/** La fecha en que se CORRIO la prueba (no la de aprobacion). Devuelve 'YYYY-MM-DD'. */
function _tpVehicleTestDate(v) {
    if (!v) return (typeof localToday === 'function') ? localToday() : '';
    var td = v.testData || {};
    var cand = td.testDatetime || (td.preconditioning && td.preconditioning.datetime) || v.archivedAt || v.registeredAt;
    if (cand) {
        var iso = String(cand).slice(0, 10);
        if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
    }
    return (typeof localToday === 'function') ? localToday() : '';
}

/** El dia de la semana ('lun'…'dom') de una fecha 'YYYY-MM-DD'. */
function _tpDayKeyOf(fecha) {
    var d = new Date(fecha + 'T12:00:00');
    if (isNaN(d.getTime())) return null;
    return TP_DAY_ORDER[d.getDay()];
}

/**
 * Agrega al plan una fila YA HECHA por una prueba que nadie habia planeado.
 * El dia sale de las fechas REALES del vehiculo, no de un hueco libre: el punto
 * es registrar lo que paso. Si eso deja el dia por encima del cupo, se marca —
 * es cierto, y esconderlo seria mentir sobre la carga de la semana.
 */
function _tpAppendCreditedItem(plan, vehicle, fechaPrueba) {
    var cfg = tpConfigByDesc(vehicle.configCode);
    var item = cfg ? _tpMakeItem(cfg, (tpState.testedList || []).slice(), {})
                   : { uid: _tpItemUid(), desc: vehicle.configCode, required: 0, deficit: 0, score: 0 };
    if (!item.uid) item.uid = _tpItemUid();

    item.origin = 'cascade';
    item.unplanned = true;
    item.completed = true;
    item.completedDate = fechaPrueba;
    item.declared = false;                   // hay vehiculo liberado: es evidencia real
    item.linkedVehicleId = vehicle.id;
    item.linkedVin = vehicle.vin || '';
    item.linkedAt = new Date().toISOString();
    item.linkedBy = 'auto';
    item.linkedVia = 'liberacion';
    item.addedAt = item.linkedAt;
    item.addedBy = 'auto';
    if (vehicle.purpose) item.purpose = vehicle.purpose;

    var soak = cfg ? tpSoakHoursFor(cfg) : { hours: tpSoakCfg().defaultHours, source: 'laboratorio' };
    item.soakHours = soak.hours;
    item.soakSource = soak.source;

    var diaPrueba = _tpDayKeyOf(fechaPrueba);
    var workDays = tpWorkDaysFor(plan);
    var par = diaPrueba ? tpSlotsForSoak(soak.hours, workDays).filter(function(sl) { return sl.test === diaPrueba; })[0] : null;
    if (par) {
        item.testDay = par.test; item.preconDay = par.precon;
        item.testLabel = par.testLabel; item.preconLabel = par.preconLabel;
    } else {
        // El dia real no forma un par legal con este reposo (p. ej. se corrio en
        // sabado). Se respeta el dia REAL y se deja el preacon vacio: el dato es
        // lo que ocurrio, no lo que el modelo permitiria.
        item.testDay = diaPrueba || null;
        item.preconDay = null;
        item.testLabel = diaPrueba ? TP_DAY_LABELS[diaPrueba] : null;
    }
    item.plannedTestDay = item.testDay;      // no fue "movida": nacio en su dia

    if (item.testDay) {
        var perSlot = Math.max(1, parseInt(tpState.vehiclesPerSlot, 10) || 1);
        var ocupado = (plan.items || []).filter(function(it) { return it.testDay === item.testDay; }).length;
        if (ocupado >= perSlot) item.overCapacity = true;
    }

    if (!Array.isArray(plan.items)) plan.items = [];
    plan.items.push(item);
    return item;
}

/**
 * LA definicion del credito de una liberacion. La llaman `approveAndArchive` y
 * `v7BatchRelease` — las dos, por aqui, para que no vuelvan a divergir.
 *
 * [2.27.0] Sobre el emparejador unico (`tpCreditCandidatesFor`):
 *  0) si el vehiculo ya acredita una fila viva (se vinculo mientras estaba en curso,
 *     o se rearchiva), esa fila se completa y ya;
 *  1) si hay una fila sin duda (la del alta, la exacta, o una sola variante), se
 *     acredita — como SUSTITUCION con sus diferencias cuando no es la exacta;
 *  2) si no, entra a la semana como ⚡ no planeada y `alternatives` trae las filas
 *     que podrian ser la suya: el llamador pregunta (`tpCreditChoiceOpen`).
 * Nunca se acredita otra semana que la de la prueba.
 *
 * @returns {{evidence:boolean, matched:boolean, appended:object|null,
 *            weekDate:string, planId:string|null, noPlan:boolean, unknownConfig:boolean,
 *            credited:{planId,uid,desc,day}|null, fit:object|null, why:string,
 *            alternatives:Array}}
 */
function tpCreditReleaseToWeek(vehicle, opts) {
    opts = opts || {};
    var out = { evidence: false, matched: false, appended: null, weekDate: null,
                planId: null, noPlan: false, unknownConfig: false,
                credited: null, fit: null, why: '', alternatives: [] };
    if (!vehicle) return out;

    var fecha = _tpVehicleTestDate(vehicle);
    out.weekDate = _tpWeekOf(fecha);

    // Fuera de plan o proposito no contable: se registra (o no) la evidencia y se termina.
    if (vehicle.adhoc || !TP_PURPOSES_VALID.includes(vehicle.purpose)) {
        out.evidence = tpAutoFeedFromRelease(vehicle, { skipSave: true, date: fecha });
        return out;
    }

    // Una configuracion que no existe en el plan de produccion no baja ningun deficit,
    // y hasta v23 eso pasaba EN SILENCIO. `configCode` es 'MANUAL' en toda alta manual.
    var conocida = (tpState.planData || []).some(function(c) { return c.desc === vehicle.configCode; });
    if (!conocida) out.unknownConfig = true;

    var ya = tpVehicleLinkIndex()[vehicle.id] || null;
    var pick = ya ? null : tpCreditCandidatesFor(vehicle, { date: fecha });
    var destino = ya ? { plan: ya.plan, item: ya.item } : (pick && pick.auto) ? pick.auto : null;

    // 1) Evidencia en testedList (dedup por vehiculo), retirando la declaracion de la
    //    fila que se va a acreditar — no la de otra.
    out.evidence = tpAutoFeedFromRelease(vehicle, {
        skipSave: true, date: fecha,
        creditRow: destino ? { planId: tpPlanId(destino.plan), uid: destino.item.uid || null } : null
    });

    function _fin(plan, item) {
        out.matched = true;
        out.planId = tpPlanId(plan);
        out.credited = { planId: out.planId, uid: item.uid || null, desc: item.desc, day: tpItemDay(item),
                         weekDate: plan.weekDate || null };
        tpSyncWeekHistoryFor(out.planId);
        tpBoardInvalidate();
        if (typeof tpInvalidateCache === 'function') tpInvalidateCache();
        if (!opts.skipSave) tpSave();
        return out;
    }

    // 0) Ya estaba vinculado a una fila viva: completarla.
    if (ya) {
        var r0 = _tpCreditRow(ya.plan, ya.item, vehicle, { via: ya.item.linkedVia || 'liberacion', by: ya.item.linkedBy,
                                                         auto: ya.item.linkedBy === 'auto' });
        out.fit = r0.fit; out.why = 'ya-vinculada';
        return _fin(ya.plan, ya.item);
    }

    // 1) Una fila sin duda.
    if (pick.auto) {
        var r1 = _tpCreditRow(pick.auto.plan, pick.auto.item, vehicle, {
            via: pick.why === 'alta' ? 'alta' : 'liberacion', auto: true });
        out.fit = r1.fit; out.why = pick.why;
        out.alternatives = pick.candidates.filter(function(c) { return c.item !== pick.auto.item; });
        if (typeof auditLog === 'function') {
            auditLog('tp', 'week_item_credited', { type: 'plan', label: pick.auto.item.desc },
                     'VIN ' + (vehicle.vin || '?') + ' acredita la fila del ' + (TP_DAY_LABELS[tpItemDay(pick.auto.item)] || '—') +
                     ' (semana ' + (pick.auto.plan.weekDate || '—') + ')' +
                     (r1.fit.level !== 'exacta' ? ' como sustitución · ' + tpFitDiffText(r1.fit) : '') +
                     (pick.why === 'alta' ? ' · fila del alta' : '') + (r1.eraDeclarada ? ' · era declarada a mano' : ''));
        }
        return _fin(pick.auto.plan, pick.auto.item);
    }

    // 2) Sin fila segura. Si esa semana no tiene ningun plan, NO se inventa uno (#126).
    if (!out.weekDate) return out;
    var vig = tpWeekPlanFor(out.weekDate);
    if (!vig) { out.noPlan = true; return out; }
    out.planId = vig.planId;
    out.why = pick.why || 'sin-fila';
    out.alternatives = pick.candidates.slice();
    out.appended = _tpAppendCreditedItem(vig.plan, vehicle, fecha);
    tpSyncWeekHistoryFor(vig.planId);
    if (typeof tpBoardInvalidate === 'function') tpBoardInvalidate();
    if (typeof tpInvalidateCache === 'function') tpInvalidateCache();
    if (typeof auditLog === 'function') {
        auditLog('tp', 'week_item_credited', { type: 'plan', label: vehicle.configCode },
                 'Prueba no planeada agregada a la semana del ' + out.weekDate +
                 ' · VIN ' + (vehicle.vin || '?') +
                 (out.alternatives.length ? ' · ' + out.alternatives.length + ' fila(s) posibles por decidir' : ''));
    }
    if (!opts.skipSave) tpSave();
    return out;
}

/**
 * Quitar del plan una fila que se agrego sola. La evidencia NO se toca: sale de la
 * semana, no de la cobertura. Es la valvula de escape del auto-agregado.
 */
function tpUnplanCreditedItem(weekIdx, itemIdx) {
    var _n = _tpIdx(weekIdx, itemIdx);
    if (!_n) return _tpRefLost();
    if (!_n.item.unplanned) { showToast('Esa prueba si estaba planeada — usa "Quitar del plan".', 'info'); return; }
    var lbl = _n.item.desc;
    if (typeof undoPush === 'function') undoPush('testplan', 'Quitar prueba no planeada');
    _n.plan.items.splice(_n.itemIdx, 1);
    tpRowMarkSet(_n.plan, _n.item.uid, true);
    _tpTouchPlan(_n.weekIdx);
    if (typeof auditLog === 'function') {
        auditLog('tp', 'week_item_unplanned_removed', { type: 'plan', label: lbl }, 'Semana ' + (_n.plan.weekDate || '—'));
    }
    showToast('Fuera del plan. La prueba sigue contando en la cobertura: la evidencia no se borro.',
              'success', null, (typeof undoPop === 'function') ? undoPop : null);
    _tpBoardRepaint();
}

// ── CSV Import ──
/**
 * [3.46.0] De cuándo es el acumulado (`count_hist`) del plan vigente y desde qué mes trae plan. PURA.
 * Lo normal: del día de la importación. Pero el primer CSV de enero puede traer todavía el
 * acumulado del año anterior; entonces las configuraciones lo dicen (`histAsOf` = 31 dic).
 */
function tpHistInfo(st) {
    if (!st || !st.planImportDate) return null;
    var iso = String(st.planImportDate), day = iso.slice(0, 10);
    try { if (iso.length > 10 && typeof localDateStr === 'function') day = localDateStr(new Date(iso)); } catch (e) {}
    var last = '';
    (st.planData || []).forEach(function(c) { if (c && !c._retired && c.histAsOf > last) last = c.histAsOf; });
    if (last && last.slice(0, 4) < day.slice(0, 4)) day = last;
    return { asOf: day, firstMonth: st.planFirstMonth || null };
}

/**
 * [3.46.0] La producción de un año, tal como estaba en el plan antes de que un CSV del año
 * siguiente reemplazara su acumulado. Solo lo que el CoP lee (regiones del alcance, con algo
 * producido o planeado ese año). null si el plan no era de ese año. PURA respecto a `st`.
 */
function tpProdSnapshot(st, year, at, by) {
    var hist = tpHistInfo(st), months = (st && st.months) || [];
    if (!hist || Number(hist.asOf.slice(0, 4)) !== Number(year)) return null;
    var idx = [];
    months.forEach(function(l, i) { var p = _copRepMonth(l); if (p && p.y === Number(year)) idx.push(i); });
    var rows = [];
    (st.planData || []).forEach(function(c) {
        if (!c || !copScopeHasRegion(c.rgn)) return;
        var m = idx.map(function(i) { return Number((c.m || [])[i]) || 0; });
        var asOf = c.histAsOf || (c._retired ? '' : hist.asOf);
        var h = asOf.slice(0, 4) === String(year) ? Number(c.hist) || 0 : 0;
        if (!h && !m.some(Boolean)) return;
        var o = { m: m, hist: h, histAsOf: h ? asOf : '' };
        ['desc', 'mod', 'my', 'eng', 'tx', 'reg', 'ep', 'engpkg', 'body', 'rgn'].forEach(function(k) { if (c[k]) o[k] = c[k]; });
        if (c._retired) o._retired = true;
        rows.push(o);
    });
    return { year: Number(year), at: at, by: by || '', months: idx.map(function(i) { return months[i]; }), hist: hist, planData: rows };
}

/** Une la producción guardada de dos equipos: por año gana la más reciente. PURA y simétrica. */
function tpProdArchiveUnion(a, b) {
    var out = {};
    [a || {}, b || {}].forEach(function(src) {
        Object.keys(src).forEach(function(y) {
            var n = src[y], c = out[y];
            if (!n || !n.planData) return;
            if (!c || String(n.at) > String(c.at) || (n.at === c.at && JSON.stringify(n) > JSON.stringify(c))) out[y] = n;
        });
    });
    return out;
}

/**
 * [3.46.0] ¿De qué año es el acumulado del CSV? Solo se pregunta mientras el plan vigente siga
 * siendo del año anterior. Devuelve null (no hay duda) o {prevYear, year, total, before, guess}. PURA.
 */
function tpHistYearDoubt(st, csvTotal, today) {
    var h = tpHistInfo(st), y = Number(String(today).slice(0, 4));
    if (!h || !(csvTotal > 0)) return null;
    var py = Number(h.asOf.slice(0, 4));
    if (py >= y) return null;
    var before = (st.planData || []).reduce(function(s, c) { return s + (c && !c._retired ? Number(c.hist) || 0 : 0); }, 0);
    // Un acumulado parecido al último del año anterior todavía no se reinició.
    return { prevYear: py, year: y, total: csvTotal, before: before, asOf: h.asOf, guess: before > 0 && csvTotal >= before * 0.5 ? py : y };
}

/** Pregunta de qué año es el acumulado y sigue con la importación. */
function _tpHistYearAsk(csvText, q) {
    var n = function(v) { return Number(v).toLocaleString('es-MX'); };
    var opt = function(y) {
        return { label: 'Es de ' + y, cls: y === q.guess ? 'btn-primary' : '', onclick: function() {
            var g = document.getElementById('globalModal'); if (g) g.remove();
            tpImportPlanCSV(csvText, { histYear: y });
        } };
    };
    showModal({ title: '¿De qué año es el acumulado de este archivo?', type: 'warning',
        body: '<p>Es el primer archivo de producción que subes en ' + q.year + '. Su columna <b>count_hist</b> suma <b>' + n(q.total) + '</b> unidades' +
              (q.before ? '; la última vez (' + String(q.asOf).split('-').reverse().join('/') + ') sumaba ' + n(q.before) : '') + '.</p>' +
              '<p>' + (q.guess === q.prevYear ? 'Por la cantidad, <b>parece que todavía es lo producido en ' + q.prevYear + '</b>.'
                                              : 'Por la cantidad, <b>parece que ya empezó de cero en ' + q.year + '</b>.') + '</p>' +
              '<p class="u-muted">De esto depende cuántos ensayos CoP pide cada familia. Si no estás seguro, pregúntale a quien te manda el archivo. El cierre de ' + q.prevYear + ' queda guardado en los dos casos.</p>',
        buttons: [{ label: 'No importar todavía' }, opt(q.prevYear), opt(q.year)] });
}

function tpImportPlanCSV(csvText, opts) {
    opts = opts || {};
    if (typeof authRequire === 'function' && !authRequire('plan.manage', 'importar el plan de producción')) return;
    const lines = csvText.trim().split('\n');
    if (lines.length < 2) { showToast('CSV vacío', 'error'); return; }
    const header = lines[0].split(',').map(h => h.trim());

    const idxId = header.indexOf('codigo_config');
    const idxDesc = header.indexOf('codigo_config_text');
    const idxMod = header.indexOf('Modelo');
    const idxMY = header.indexOf('MODEL YEAR (VIN)');
    const idxTX = header.indexOf('TRANSMISSION');
    const idxEP = header.indexOf('ENVIRONMENT PACKAGE');
    const idxReg = header.indexOf('EMISSION REGULATION');
    const idxDrv = header.indexOf('DRIVE TYPE');
    const idxEng = header.indexOf('ENGINE CAPACITY');
    const idxTire = header.indexOf('TIRE ASSY');
    const idxRgn = header.indexOf('REGION');
    const idxBody = header.indexOf('BODY TYPE');
    const idxEngPkg = header.indexOf('ENGINE PACKAGE');
    const idxHist = header.indexOf('count_hist');
    // Detectar dinámicamente TODAS las columnas de mes del header (no solo un set fijo)
    const csvMonths = [];
    header.forEach((h, ci) => { if (_tpIsMonthLabel(h)) csvMonths.push({ label: _tpCanonMonth(h), idx: ci }); });
    const idxTotalCalc = header.indexOf('Total_Calc');

    if (idxDesc < 0 || idxRgn < 0) { showToast('CSV sin columnas requeridas (codigo_config_text, REGION)', 'error'); return; }

    // [3.22.0] `count_hist` es lo producido de enero a la fecha del CSV en el año en curso
    // (confirmado por el laboratorio): cada configuración guarda de cuándo es su acumulado,
    // para que el CoP por año calendario lo sume sin confundirlo con el de otro año.
    const _hoy = (typeof localToday === 'function') ? localToday() : new Date().toISOString().slice(0, 10);
    // [3.46.0] El primer CSV del año puede traer todavía el acumulado del anterior: se pregunta.
    if (!opts.histYear && idxHist >= 0) {
        const _csvTotal = lines.slice(1).reduce((s, l) => { const c = l.split(','); return c.length < 5 ? s : s + (parseInt(c[idxHist]) || 0); }, 0);
        const _q = tpHistYearDoubt(tpState, _csvTotal, _hoy);
        if (_q) { _tpHistYearAsk(csvText, _q); return; }
    }
    const _histAsOf = (opts.histYear && Number(opts.histYear) < Number(_hoy.slice(0, 4))) ? opts.histYear + '-12-31' : _hoy;
    const _prevImportDay = tpState.planImportDate ? String(tpState.planImportDate).slice(0, 10) : '';
    const newData = [];
    for (let i = 1; i < lines.length; i++) {
        const cols = lines[i].split(',').map(c => c.trim());
        if (cols.length < 5) continue;
        newData.push({
            id: cols[idxId] || '',
            desc: cols[idxDesc] || '',
            mod: cols[idxMod] || '',
            my: cols[idxMY] || '',
            tx: cols[idxTX] || '',
            ep: cols[idxEP] || '',
            // v16.1: celda de regulación vacía (típico EV) → misma normalización que el
            // catálogo (parseCSV en cop15.js), para que las claves de familia no diverjan.
            // Solo si la columna existe en el header — un CSV sin la columna se queda en ''.
            reg: (idxReg >= 0 && typeof _normalizeRegulation === 'function') ? _normalizeRegulation(cols[idxReg], idxEng >= 0 ? cols[idxEng] : '') : (cols[idxReg] || ''),
            drv: cols[idxDrv] || '',
            eng: cols[idxEng] || '',
            tire: cols[idxTire] || '',
            rgn: cols[idxRgn] || '',
            body: cols[idxBody] || '',
            engpkg: cols[idxEngPkg] || '',
            hist: parseInt(cols[idxHist]) || 0,
            histAsOf: _histAsOf,
            _cvals: (function(){ var o = {}; csvMonths.forEach(function(mc){ o[mc.label] = parseInt(cols[mc.idx]) || 0; }); return o; })(),
            total: parseInt(cols[idxTotalCalc]) || 0,
        });
    }

    // v16.2: feedback de qué columnas se reconocieron como mes y cuáles no — responde
    // directamente "no veo los meses que esperaba" (o el CSV no los trae, o su encabezado
    // no calza con ningún formato reconocido por _tpIsMonthLabel).
    const _tpKnownIdx = new Set([idxId, idxDesc, idxMod, idxMY, idxTX, idxEP, idxReg, idxDrv, idxEng, idxTire, idxRgn, idxBody, idxEngPkg, idxHist, idxTotalCalc].filter(i => i >= 0));
    const _tpMonthIdx = new Set(csvMonths.map(mc => mc.idx));
    const monthsDetected = csvMonths.map(mc => mc.label);
    const unrecognizedCols = header.filter((h, ci) => h && !_tpKnownIdx.has(ci) && !_tpMonthIdx.has(ci));

    // ── Compare with existing plan ──
    const oldData = tpState.planData || [];
    const diff = { added:[], removed:[], volUp:[], volDown:[], unchanged:0, monthsDetected: monthsDetected, unrecognizedCols: unrecognizedCols };
    const oldMap = {};
    oldData.forEach(c => { oldMap[c.desc] = c; });
    const newMap = {};
    newData.forEach(c => { newMap[c.desc] = c; });

    newData.forEach(c => {
        const old = oldMap[c.desc];
        // v16.2: preservar flags de pausado/dormant-decidido a través del re-import — si no,
        // cada CSV nuevo "resucitaba" configs que el operador ya había marcado como pausadas.
        if (old) {
            if (old.paused) c.paused = true;
            if (old.pausedDecided) c.pausedDecided = true;
        }
        if (!old) { diff.added.push(c); }
        else if (c.total !== old.total) {
            if (c.total > old.total) diff.volUp.push({ desc:c.desc, oldVol:old.total, newVol:c.total });
            else diff.volDown.push({ desc:c.desc, oldVol:old.total, newVol:c.total });
        } else { diff.unchanged++; }
    });
    // Configs removed from new plan: keep them (vol=0) preservando su histórico de meses
    oldData.forEach(c => {
        if (!newMap[c.desc]) {
            diff.removed.push(c);
            // Su acumulado es el de la importación anterior (la última donde apareció).
            const histAsOf = c.histAsOf || (!c._retired ? _prevImportDay : '');
            newData.push({ ...c, total: 0, _retired: true, histAsOf: histAsOf });
        }
    });

    // ── Meses: unión (preserva histórico) + orden cronológico, y re-alinear m de cada config ──
    const oldMonths = (tpState.months && tpState.months.length) ? tpState.months.slice() : TP_MONTHS.slice();
    const monthSet = {};
    oldMonths.forEach(l => { monthSet[l] = true; });
    csvMonths.forEach(mc => { monthSet[mc.label] = true; });
    const unionMonths = _tpSortMonths(Object.keys(monthSet));
    function _oldVal(desc, label) {
        const oc = oldMap[desc];
        if (!oc || !oc.m) return undefined;
        const k = oldMonths.indexOf(label);
        return k >= 0 ? oc.m[k] : undefined;
    }
    newData.forEach(c => {
        c.m = unionMonths.map(label => {
            if (c._cvals && Object.prototype.hasOwnProperty.call(c._cvals, label)) return c._cvals[label]; // valor del CSV nuevo
            const ov = _oldVal(c.desc, label);                                                             // si no viene en el CSV, preservar el previo
            return (ov === undefined || ov === null) ? 0 : ov;
        });
        delete c._cvals;
    });
    tpState.months = unionMonths;

    // ── Save plan history snapshot ──
    if (!tpState.planHistory) tpState.planHistory = [];
    if (oldData.length > 0) {
        tpState.planHistory.push({
            date: tpState.planImportDate || new Date().toISOString(),
            configCount: oldData.filter(c => c.total > 0).length,
            totalVol: oldData.reduce((s,c) => s + c.total, 0)
        });
    }

    // [3.46.0] El acumulado del año anterior está por reemplazarse: su producción queda guardada,
    // o el estatus CoP de ese año dejaría de poder calcularse.
    const _prevHist = tpHistInfo(tpState);
    if (_prevHist && _prevHist.asOf.slice(0, 4) < _histAsOf.slice(0, 4) && typeof _copRepMonth === 'function' && typeof copScopeHasRegion === 'function') {
        const _py = _prevHist.asOf.slice(0, 4);
        const _who = (typeof authState !== 'undefined' && authState.currentUser && authState.currentUser.name) || '';
        const _snap = tpProdSnapshot(Object.assign({}, tpState, { months: oldMonths }), Number(_py), new Date().toISOString(), _who);
        if (_snap && _snap.planData.length) {
            tpState.prodArchive = Object.assign({}, tpState.prodArchive || {}, { [_py]: _snap });
            if (typeof auditLog === 'function') auditLog('tp', 'produccion_anual_guardada', { type: 'plan', label: 'Producción ' + _py },
                _snap.planData.length + ' configuraciones, con el acumulado al ' + _prevHist.asOf);
        }
    }

    tpState.lastDiff = diff;
    tpState.lastDiffDate = new Date().toISOString();
    tpState.planData = newData;
    tpState.planImportDate = new Date().toISOString();
    // [3.26.0] El CSV trae algunas configuraciones sin Modelo (CL4MH): se infiere del catálogo.
    const _modFixed = tpRepairPlanModels();
    if (_modFixed) diff.modInferred = _modFixed;
    // [3.22.0] Desde qué mes trae plan el CSV: los meses anteriores del año van en `count_hist`.
    tpState.planFirstMonth = csvMonths.length ? _tpSortMonths(csvMonths.map(mc => mc.label))[0] : null;
    if (typeof auditLog === 'function') auditLog('tp', 'plan_imported', {type:'plan', label:'producción'}, newData.length + ' configs · +' + (diff.added ? diff.added.length : 0) + ' / -' + (diff.removed ? diff.removed.length : 0));
    tpSave();

    // Force an immediate Firebase push so the CSV import isn't lost if the user closes the tab
    // before the 2s debounce fires (also surfaces quota/network errors instead of failing silent).
    if (typeof fbPush === 'function' && typeof fbSync !== 'undefined' && fbSync.enabled
        && typeof fbSyncModules !== 'undefined' && fbSyncModules.testplan) {
        fbPush('testplan', tpState, function(ok, err) {
            if (ok) showToast('Plan de producción subido a Firebase', 'success');
            else if (err) showToast('Plan guardado local; error subiendo a Firebase: ' + err, 'warning');
        }, { immediate: true });
    }

    let msg = 'Plan importado: ' + newData.filter(c=>c.total>0).length + ' configs activas\n\n';
    if (diff.added.length) msg += 'Nuevas: ' + diff.added.length + '\n';
    if (diff.removed.length) msg += 'Retiradas (conservadas vol=0): ' + diff.removed.length + '\n';
    if (diff.volUp.length) msg += 'Subieron volumen: ' + diff.volUp.length + '\n';
    if (diff.volDown.length) msg += 'Bajaron volumen: ' + diff.volDown.length + '\n';
    msg += 'Sin cambios: ' + diff.unchanged;
    showToast(newData.filter(c=>c.total>0).length + ' configs importadas. ' + diff.added.length + ' nuevas, ' + diff.removed.length + ' retiradas.', 'success');

    tpRender();
    tpUpdateBadges();
}

// ── Badges ──
function tpUpdateBadges() {
    const n = tpState.planData.length;
    // v16.2: badge de cobertura — LA fuente de verdad es tpCoverageSummary() (% de configs
    // vigentes al día); antes se calculaba localmente aquí y de otra forma en HOY/Ejecutivo.
    if (n > 0) {
        const cov = tpCoverageSummary();
        const cb = document.getElementById('tp-coverage-badge');
        cb.textContent = cov.pct + '% cobertura';
        cb.hidden = !cov.vigentes;
    }

    // COP15 badge
    const active = db.vehicles ? db.vehicles.filter(v => vehicleIsLive(v)).length : 0;
    document.getElementById('cop15-count-badge').textContent = active + ' activos';
}



// ╔══════════════════════════════════════════════════════════════════════╗
// ║  [M17] TEST PLAN MANAGER — RENDERER                                ║
// ╚══════════════════════════════════════════════════════════════════════╝

// v23: fuera 'tp-weekly' (el armador vive dentro de Mi semana) y fuera
// 'tp-planactual'/'tp-planhistory', declaradas desde hace rondas sin ningún botón
// que las alcanzara.
var _tpTabs = ['tp-calendar','tp-myweek','tp-dashboard','tp-yearsummary','tp-recovery','tp-tested','tp-families','tp-rules','tp-simulator','tp-production'];

function tpSwitchTab(tabId) {
    tpState.activeTab = tabId;
    window._tpLastTab = tabId;
    document.querySelectorAll('#tp-tabs-bar .tp-tab').forEach(b => b.classList.remove('active'));
    var _activeBtn = null;
    if (event && event.target && event.target.classList.contains('tp-tab')) {
        event.target.classList.add('active');
        _activeBtn = event.target;
    } else {
        var btn = document.querySelector('#tp-tabs-bar .tp-tab[onclick*="' + tabId + '"]');
        if (btn) { btn.classList.add('active'); _activeBtn = btn; }
    }
    if (typeof a11yTablist === 'function') a11yTablist(document.getElementById('tp-tabs-bar'));
    if (typeof a11yTablistSync === 'function' && _activeBtn) {
        a11yTablistSync(document.getElementById('tp-tabs-bar'), _activeBtn);
    }
    // keepCache: el salto de pestana es el UNICO caso donde reusar lo ya pintado
    // ayuda. Todo lo demas repinta (issue #110) — ver tabCacheSwitch en app.js.
    tpRender({ keepCache: true });
}

function _tpGetRenderer(tabId) {
    var map = {
        'tp-dashboard': tpRenderDashboard, 'tp-tested': tpRenderTested,
        'tp-families': tpRenderFamilies, 'tp-planactual': tpRenderPlanActual,
        'tp-planhistory': tpRenderPlanHistory, 'tp-rules': tpRenderRules,
        'tp-myweek': tpRenderMyWeek,
        'tp-simulator': tpRenderSimulator,
        'tp-production': tpRenderProduction, 'tp-calendar': tpRenderCalendar,
        'tp-recovery': tpRenderRecovery,
        // [3.29.0] Resumen del año (js/resumen.js, carga después de este archivo).
        'tp-yearsummary': (typeof tpRenderYearSummary === 'function') ? tpRenderYearSummary : null
    };
    return map[tabId] || null;
}

function tpRender(opts) {
    if (!document.getElementById('tp-content')) return;
    if (!_tabCache['tp']) tabCacheInit('tp', _tpTabs);
    // Keep the active tab button in sync with tpState.activeTab (covers programmatic
    // navigation, e.g. deep-links from the Hoy dashboard or the exec summary).
    var _bar = document.getElementById('tp-tabs-bar');
    if (_bar) {
        var _btn = _bar.querySelector('.tp-tab[onclick*="' + tpState.activeTab + '"]');
        if (_btn) { _bar.querySelectorAll('.tp-tab').forEach(function(b){ b.classList.remove('active'); }); _btn.classList.add('active'); }
    }
    var tab = tpState.activeTab;
    var renderer = _tpGetRenderer(tab);
    if (renderer) tabCacheSwitch('tp', tab, renderer, opts);
    // v16.0: banners/tooltips de ayuda — tabCacheSwitch puede diferir el render real a un RAF
    if (typeof cascadeInjectTooltipsDeferred === 'function') cascadeInjectTooltipsDeferred();
    if (typeof helpBtnSync === 'function') helpBtnSync();   // [3.47.0]
    // [v17.4] Mismo problema de RAF diferido: los <div onclick> de la pestaña activa
    // (tarjetas de familia, celdas del calendario, filas del plan semanal) necesitan
    // quedar alcanzables por teclado sin importar qué pestaña se acabe de renderizar.
    if (typeof a11yClickables === 'function') {
        requestAnimationFrame(function () {
            requestAnimationFrame(function () {
                var content = document.getElementById('tp-content');
                if (content) a11yClickables(content);
            });
        });
    }
}

// ── Color helpers ──
const tpStatusColor = { ok:'var(--tp-green)', warn:'var(--tp-amber)', crit:'var(--tp-red)' };
const tpStatusLabel = { ok:'Completo', warn:'Parcial', crit:'Crítico' };
function tpRegionColor(r) { return r==='USA'?'var(--tp-red)':r==='EUROPE'?'var(--tp-blue)':r==='MEXICO'?'var(--tp-green)':'var(--tp-dim)'; }
function tpEpLabel(v) { return !v||v==='0'?'':v==='M'?'48V':v; }

// Generate colored config badges HTML for a config item or planData entry
// Falls back to planData lookup if item is legacy (missing fields)
function tpConfigBadges(item, opts) {
    opts = opts || {};
    var sz = opts.fontSize || 'var(--fs-xs)';
    // For legacy items missing fields, try to resolve from planData
    var c = item;
    if (!c.my && c.desc) {
        var found = tpConfigByDesc(c.desc);
        if (found) c = Object.assign({}, found, item);
    }
    var h = '';
    if (c.mod) h += '<span class="tp-badge" style="background:rgba(59,130,246,0.2);color:var(--info-text);font-size:'+sz+';font-weight:800;">'+c.mod+'</span>';
    if (c.body) h += '<span class="tp-badge" style="background:rgba(148,163,184,0.15);color:var(--muted);font-size:'+sz+';">'+c.body+'</span>';
    if (c.eng) h += '<span class="tp-badge" style="background:rgba(16,185,129,0.15);color:var(--ok-text);font-size:'+sz+';">'+c.eng+'</span>';
    if (c.tx) h += '<span class="tp-badge" style="background:rgba(251,191,36,0.15);color:#fbbf24;font-size:'+sz+';">'+c.tx+'</span>';
    if (c.my) h += '<span class="tp-badge" style="background:rgba(6,182,212,0.15);color:#06b6d4;font-size:'+sz+';">'+c.my+'</span>';
    if (c.reg) h += '<span class="tp-badge" style="background:rgba(139,92,246,0.15);color:#8b5cf6;font-size:'+sz+';">'+c.reg+'</span>';
    if (c.rgn) h += '<span class="tp-badge" style="background:'+tpRegionColor(c.rgn)+'20;color:'+tpRegionColor(c.rgn)+';font-size:'+sz+';">'+c.rgn+'</span>';
    if (c.drv) h += '<span class="tp-badge" style="background:rgba(236,72,153,0.15);color:#ec4899;font-size:'+sz+';">'+c.drv+'</span>';
    var ep = tpEpLabel(c.ep);
    if (ep) h += '<span class="tp-badge" style="background:rgba(251,146,60,0.15);color:#fb923c;font-size:'+sz+';">'+ep+'</span>';
    if (c.engpkg && c.engpkg !== '0') h += '<span class="tp-badge" style="background:rgba(168,85,247,0.15);color:#a855f7;font-size:'+sz+';">'+c.engpkg+'</span>';
    // [3.30.0] El rin no separa pruebas: el chip dice TODOS los rines de esta configuración.
    var _tires = tpTireGroupTires(c);
    if (_tires.length > 1) h += '<span class="tp-badge" style="background:rgba(56,189,248,0.15);color:#38bdf8;font-size:'+sz+';" title="El rin no separa pruebas: cualquiera de estos sirve (' + escapeHtml(_tires.join(', ')) + ')">rines ' + escapeHtml(_tires.map(tpTireShort).join(' · ')) + '</span>';
    else if (c.tire) h += '<span class="tp-badge" style="background:rgba(56,189,248,0.15);color:#38bdf8;font-size:'+sz+';">'+c.tire+'</span>';
    return h;
}

// ═══ DASHBOARD ═══
// ── Resumen ejecutivo: foto instantánea de pendientes/prioridades/urgencias ──
function tpRenderExecSummary() {
    if (tpState.planData.length === 0) return '';
    var analysis = tpGetAnalysis();
    var families = typeof tpBuildFamilies === 'function' ? tpBuildFamilies() : [];
    var totalReq = analysis.reduce(function(s,a){return s+a.required;},0);
    var totalT = analysis.reduce(function(s,a){return s+a.testedN;},0);
    var deficit = Math.max(0, totalReq - totalT);
    var covPct = totalReq > 0 ? Math.round(totalT/totalReq*100) : 100;
    var highRisk = families.filter(function(f){return f.riskLevel==='high';}).length;
    var critFams = families.filter(function(f){return f.criticality==='critical' || f.criticality==='high';}).length;
    var dueSoon  = families.filter(function(f){return f.daysToDeadline!==null && f.daysToDeadline<=14;}).length;

    // Velocidad reciente (pruebas en últimos 28 días) y ETA al ritmo actual
    var now = Date.now();
    var recent = tpState.testedList.filter(function(t){ var d=new Date(t.date); return !isNaN(d.getTime()) && (now-d.getTime())<=28*86400000; }).length;
    var velo = recent/4; // por semana
    var etaWeeks = velo>0 ? Math.ceil(deficit/velo) : null;
    var gd = tpState.deadline ? Math.ceil((new Date(tpState.deadline+'T12:00:00')-now)/86400000) : null;
    var gdWeeks = gd!==null ? Math.ceil(gd/7) : null;
    var etaColor = (etaWeeks!==null && gdWeeks!==null) ? (etaWeeks>gdWeeks?'var(--tp-red)':'var(--tp-green)') : 'var(--tp-text)';
    var etaTxt = etaWeeks===null ? '—' : etaWeeks + ' sem';

    var top = analysis.filter(function(a){return a.deficit>0;}).slice(0,8);
    var deadlines = families.filter(function(f){return f.daysToDeadline!==null;}).sort(function(a,b){return a.daysToDeadline-b.daysToDeadline;}).slice(0,8);

    var html = '<div class="tp-card" style="border-left:3px solid var(--tp-amber);margin-bottom: var(--space-lg);background:linear-gradient(135deg,rgba(245,158,11,0.05),transparent);">';
    html += '<div class="tp-card-title"><span style="font-size:14px;">📸 Resumen Ejecutivo — Foto del Plan</span></div>';
    html += '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(95px,1fr));gap: var(--space-sm);margin:8px 0;">';
    html += '<div class="tp-metric"><div class="tp-metric-val" style="color:var(--tp-red)">'+deficit+'</div><div class="tp-metric-label">Pruebas pendientes</div></div>';
    html += '<div class="tp-metric"><div class="tp-metric-val" style="color:'+(covPct>=80?'var(--tp-green)':covPct>=40?'var(--tp-amber)':'var(--tp-red)')+'">'+covPct+'%</div><div class="tp-metric-label" title="Pruebas realizadas ÷ pruebas requeridas (por volumen) — no confundir con el % de configs al día del badge">Pruebas cumplidas</div></div>';
    html += '<div class="tp-metric"><div class="tp-metric-val" style="color:var(--tp-red)">'+highRisk+'</div><div class="tp-metric-label">Familias riesgo alto</div></div>';
    html += '<div class="tp-metric"><div class="tp-metric-val" style="color:var(--tp-amber)">'+critFams+'</div><div class="tp-metric-label">Críticas/Altas</div></div>';
    html += '<div class="tp-metric"><div class="tp-metric-val" style="color:var(--tp-amber)">'+dueSoon+'</div><div class="tp-metric-label">Fecha límite ≤ 14 días</div></div>';
    html += '<div class="tp-metric"><div class="tp-metric-val" style="color:'+etaColor+'">'+etaTxt+'</div><div class="tp-metric-label">ETA ritmo actual</div></div>';
    html += '</div>';
    if (etaWeeks!==null && gdWeeks!==null) {
        html += '<div style="font-size: var(--fs-xs);color:var(--tp-dim);margin-bottom: var(--space-xs);">Al ritmo de '+velo.toFixed(1)+' pruebas/sem terminas en ~'+etaWeeks+' sem; deadline global en '+gdWeeks+' sem '+(etaWeeks>gdWeeks?'<span style="color:var(--tp-red);font-weight:700;">(EN RIESGO)</span>':'<span style="color:var(--tp-green);font-weight:700;">(a tiempo)</span>')+'.</div>';
    }

    // 🔥 Prioridades — qué probar ahora
    html += '<div style="margin-top: var(--space-md);"><div style="font-size: var(--fs-sm);font-weight:700;color:var(--tp-text);margin-bottom: var(--space-xs);">🔥 Prioridades — qué probar ahora</div>';
    if (top.length === 0) html += '<div style="font-size: var(--fs-xs);color:var(--tp-dim);">Sin déficit pendiente. 🎉</div>';
    else top.forEach(function(a){
        var reason = tpScoreReason(a, a.testedN, a.scoreCtx || { deficit: a.deficit, hasReq: a.required > 0 });
        var modSafe = (a.mod||'').replace(/'/g,"\\'");
        html += '<div onclick="window._tpFamModel=\''+modSafe+'\';tpSwitchTab(\'tp-families\');" style="display:flex;align-items:center;gap: var(--space-sm);padding: var(--space-xs) var(--space-sm);margin-bottom: var(--space-2xs);border:1px solid var(--tp-border);border-radius: var(--radius-lg);background:var(--tp-card);cursor:pointer;flex-wrap:wrap;">';
        html += '<span class="tp-badge" style="background:'+tpRegionColor(a.rgn)+'20;color:'+tpRegionColor(a.rgn)+';font-size: var(--fs-sm);">'+(a.rgn||'?')+'</span>';
        html += '<span style="font-size: var(--fs-xs);font-weight:700;">'+a.mod+'</span><span style="font-size: var(--fs-xs);color:var(--tp-dim);">'+a.eng+' '+a.tx+' '+a.my+'</span>';
        html += '<span style="font-size: var(--fs-xs);color:var(--tp-dim);flex:1;min-width:80px;">'+reason+'</span>';
        html += '<span style="font-size: var(--fs-sm);font-weight:700;color:var(--tp-red);">déficit '+a.deficit+'</span>';
        html += '<span style="font-size: var(--fs-xs);color:var(--tp-dim);">›</span></div>';
    });
    html += '</div>';

    // ⏰ Deadlines próximos
    if (deadlines.length > 0) {
        html += '<div style="margin-top: var(--space-md);"><div style="font-size: var(--fs-sm);font-weight:700;color:var(--tp-text);margin-bottom: var(--space-xs);">⏰ Deadlines próximos</div>';
        deadlines.forEach(function(f){
            var c = f.daysToDeadline < 7 ? 'var(--tp-red)' : f.daysToDeadline < 14 ? 'var(--tp-amber)' : 'var(--tp-blue)';
            var t = f.daysToDeadline < 0 ? 'VENCIDO' : f.daysToDeadline + ' días';
            var modSafe = (f.mod||'').replace(/'/g,"\\'");
            html += '<div onclick="window._tpFamModel=\''+modSafe+'\';tpSwitchTab(\'tp-families\');" style="display:flex;align-items:center;gap: var(--space-sm);padding: var(--space-xs) var(--space-sm);margin-bottom: var(--space-2xs);border:1px solid '+c+'40;border-radius: var(--radius-lg);background:'+c+'10;cursor:pointer;flex-wrap:wrap;">';
            html += tpFamilyFlagBadge(f);
            html += '<span style="font-size: var(--fs-xs);font-weight:700;">'+f.mod+'</span><span style="font-size: var(--fs-xs);color:var(--tp-dim);">'+f.eng+' '+f.tx+' '+f.my+' · '+f.reg+'</span>';
            html += '<span style="font-size: var(--fs-sm);font-weight:700;color:'+c+';margin-left:auto;">'+t+' ('+f.overrideDeadline+')</span>';
            html += '<span style="font-size: var(--fs-sm);font-weight:700;color:var(--tp-red);">déficit '+f.deficit+'</span></div>';
        });
        html += '</div>';
    }

    html += '</div>';
    return html;
}

// v15.8: Presupuesto anual — pendiente del año (por prioridad) vs capacidad restante del
// laboratorio. Adaptado del tablero del laboratorio hermano ("70 requeridas vs 120/año").
function tpRenderAnnualBudgetCard(analysis, stats) {
    var year = new Date().getFullYear();
    var weekCap = parseInt(tpState.capacity, 10) || 8;

    // Lunes del año: totales, y capacidad de las semanas restantes (respeta weekAvailability)
    var mon = new Date(year, 0, 1);
    while (mon.getDay() !== 1) mon.setDate(mon.getDate() + 1); // primer lunes del año
    var today = new Date(); today.setHours(0, 0, 0, 0);
    var avail = tpState.weekAvailability || {};
    var totalWeeks = 0, remainingWeeks = 0, capacityRemaining = 0;
    while (mon.getFullYear() === year) {
        totalWeeks++;
        if (mon >= today || _tpMonday(today).getTime() === mon.getTime()) {
            remainingWeeks++;
            var av = avail[_tpFmtDate(mon)] || {};
            if (av.available !== false) {
                capacityRemaining += (av.capacity !== undefined && av.capacity !== null) ? av.capacity : weekCap;
            }
        }
        mon = new Date(mon); mon.setDate(mon.getDate() + 7);
    }
    var capacityAnnual = totalWeeks * weekCap;

    // Pendiente (déficit) por tier de prioridad
    var byTier = {}, deficit = 0;
    analysis.forEach(function(a) {
        if (!(a.deficit > 0)) return;
        deficit += a.deficit;
        var t = tpClassifyTier(a) || 0; // 0 = sin prioridad
        byTier[t] = (byTier[t] || 0) + a.deficit;
    });
    var tiers = Object.keys(byTier).map(Number).sort(function(x, y) { return (x || 99) - (y || 99); });

    var verdict, vColor;
    if (capacityRemaining >= deficit * 1.2) { verdict = '✓ El año alcanza con margen'; vColor = 'var(--tp-green)'; }
    else if (capacityRemaining >= deficit)  { verdict = '⚠ Alcanza justo — sin holgura'; vColor = 'var(--tp-amber)'; }
    else { verdict = '✗ Capacidad insuficiente para cerrar el año'; vColor = 'var(--tp-red)'; }

    var maxBar = Math.max(deficit, capacityRemaining, 1);
    var pendSegs = tiers.map(function(t) {
        var n = byTier[t];
        var label = t ? 'P' + t : 'Sin prioridad';
        return '<div title="' + label + ' · ' + n + ' pruebas" style="flex:0 0 ' + (n / maxBar * 100) + '%;background:' + tpTierColor(t) + ';display:flex;align-items:center;justify-content:center;color:#fff;font-size: var(--fs-sm);font-weight:800;overflow:hidden;white-space:nowrap;">' + (n / maxBar > 0.06 ? label + ' · ' + n : '') + '</div>';
    }).join('');
    var legend = tiers.map(function(t) {
        return '<span style="font-size: var(--fs-xs);color:var(--tp-dim);"><span style="display:inline-block;width:8px;height:8px;border-radius: var(--radius-sm);background:' + tpTierColor(t) + ';margin-right: var(--space-2xs);"></span>' + (t ? 'P' + t : 'Sin prioridad') + ' · ' + byTier[t] + '</span>';
    }).join('');

    return `
    <div class="tp-card" style="border-left:3px solid ${vColor};margin-bottom: var(--space-lg);">
        <div class="tp-card-title" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap: var(--space-sm);">
            <span>📅 Presupuesto Anual ${year}</span>
            <span style="font-size: var(--fs-sm);font-weight:800;color:${vColor};">${verdict}</span>
        </div>
        <div style="font-size: var(--fs-xs);color:var(--tp-dim);margin-bottom: var(--space-sm);">
            Requeridas del año: <b style="color:var(--tp-text);">${stats.totalReq}</b> ·
            Probadas: <b style="color:var(--tp-green);">${stats.totalT}</b> ·
            Pendiente: <b style="color:var(--tp-red);">${deficit}</b> &nbsp;|&nbsp;
            Capacidad restante: <b style="color:var(--tp-text);">${capacityRemaining}</b> pruebas
            (${remainingWeeks} sem × ~${weekCap}/sem) · Capacidad anual ≈ ${capacityAnnual}
        </div>
        <div style="font-size: var(--fs-xs);color:var(--tp-dim);margin-bottom: var(--space-2xs);">Pendiente por prioridad</div>
        <div style="display:flex;height:18px;border-radius: var(--radius-lg);overflow:hidden;background:var(--tp-bg);border:1px solid var(--tp-border);margin-bottom: var(--space-sm);">${pendSegs || '<div style="flex:1;display:flex;align-items:center;justify-content:center;font-size: var(--fs-xs);color:var(--tp-green);">Sin pendientes 🎉</div>'}</div>
        <div style="font-size: var(--fs-xs);color:var(--tp-dim);margin-bottom: var(--space-2xs);">Capacidad restante del año</div>
        <div style="display:flex;height:18px;border-radius: var(--radius-lg);overflow:hidden;background:var(--tp-bg);border:1px solid var(--tp-border);">
            <div style="flex:0 0 ${capacityRemaining / maxBar * 100}%;background:var(--tp-green);opacity:0.75;display:flex;align-items:center;justify-content:center;color:#fff;font-size: var(--fs-sm);font-weight:800;">${capacityRemaining}</div>
        </div>
        ${legend ? '<div style="display:flex;gap: var(--space-md);flex-wrap:wrap;margin-top: var(--space-sm);">' + legend + '</div>' : ''}
    </div>`;
}

function tpRenderDashboard(el) {
    if (tpState.planData.length === 0) {
        el.innerHTML = `<div class="tp-card" style="text-align:center;padding: var(--space-4xl) var(--space-xl);">
            <div style="font-size:48px;margin-bottom: var(--space-lg);">📋</div>
            <h3 style="color:var(--tp-amber);margin-bottom: var(--space-sm);">No hay plan de producción cargado</h3>
            <p style="color:var(--tp-dim);margin-bottom: var(--space-xl);">Ve a la pestaña 🏭 Producción para importar tu CSV del plan de producción.</p>
            <button class="tp-btn tp-btn-primary" onclick="tpSwitchTab('tp-production');">Ir a Producción →</button>
        </div>`;
        return;
    }

    const analysis = tpGetAnalysis();
    const stats = {
        total: analysis.length,
        ok: analysis.filter(a => a.status === 'ok').length,
        warn: analysis.filter(a => a.status === 'warn').length,
        crit: analysis.filter(a => a.status === 'crit').length,
        totalReq: analysis.reduce((s,a) => s + a.required, 0),
        totalT: analysis.reduce((s,a) => s + a.testedN, 0),
        neverTested: analysis.filter(a => a.testedN === 0 && a.total > 0).length,
    };
    stats.deficit = Math.max(0, stats.totalReq - stats.totalT);

    // Fixed plan banner
    const fixedBanner = tpState.fixedPlan
        ? `<div class="tp-plan-fixed">📌 Plan Fijado: ${new Date(tpState.fixedPlan.date).toLocaleDateString('es-MX')} — ${tpState.fixedPlan.configs} configuraciones, ${tpState.fixedPlan.totalTests} pruebas requeridas</div>`
        : '';

    // Audit summary data
    var auditFamilies = typeof tpBuildFamilies === 'function' ? tpBuildFamilies() : [];
    var auditTotalFam = auditFamilies.length;
    var auditRepTested = auditFamilies.filter(function(f) { return f.repTested; }).length;
    var auditFullCov = auditFamilies.filter(function(f) { return f.coverage >= 1; }).length;
    var auditPartial = auditFamilies.filter(function(f) { return f.coverage > 0 && f.coverage < 1; }).length;
    var auditNone = auditFamilies.filter(function(f) { return f.coverage === 0 || (f.totalTested === 0 && f.totalRequired > 0); }).length;
    var auditRepPct = auditTotalFam > 0 ? Math.round((auditRepTested / auditTotalFam) * 100) : 0;
    var auditGlobalPct = stats.totalReq > 0 ? Math.round((stats.totalT / stats.totalReq) * 100) : 100;

    el.innerHTML = `
    <div style="display:flex;justify-content:flex-end;margin-bottom: var(--space-sm);"><button class="tp-btn tp-btn-ghost" onclick="switchPlatform('panel');if(typeof pnSwitchTab==='function')pnSwitchTab('pn-dashboard');" style="font-size: var(--fs-sm);" title="Resumen cross-módulo del laboratorio">📊 Ver Resumen del Lab →</button></div>
    ${tpRenderExecSummary()}
    ${fixedBanner}
    ${tpRenderAlertsBanner()}
    ${tpRenderAuditReadinessCard()}
    ${tpRenderCoverageHeatmap()}

    <div style="display:flex;justify-content:space-between;align-items:center;gap: var(--space-md);flex-wrap:wrap;margin-bottom: var(--space-sm);">
      <button class="tp-btn tp-btn-ghost" onclick="tpExportPlanJSON()" title="Exporta unidades probadas/liberadas, plan semanal, familias, calendario y KPIs en JSON" style="font-size: var(--fs-sm);">📦 Exportar datos (JSON)</button>
      <label style="display:flex;align-items:center;gap: var(--space-sm);font-size: var(--fs-sm);cursor:pointer;color:var(--tp-dim);">
        <input type="checkbox" onchange="window._tpAuditView=this.checked;tpRender();" ${window._tpAuditView ? 'checked' : ''}>
        Vista Auditoria (cobertura por representativa)
      </label>
    </div>

    ${window._tpAuditView ? `
    <div class="tp-card tp-audit-card" style="border-left:3px solid var(--tp-blue);margin-bottom: var(--space-lg);">
      <div class="tp-card-title" style="color:var(--tp-blue);font-size:12px;">RESUMEN PARA AUDITORIA</div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(90px,1fr));gap: var(--space-sm);margin:8px 0;">
        <div class="tp-metric"><div class="tp-metric-val" style="color:var(--tp-blue)">${auditTotalFam}</div><div class="tp-metric-label">Familias</div></div>
        <div class="tp-metric"><div class="tp-metric-val" style="color:var(--tp-green)">${auditFullCov}</div><div class="tp-metric-label">Cubiertas</div></div>
        <div class="tp-metric"><div class="tp-metric-val" style="color:var(--tp-amber)">${auditPartial}</div><div class="tp-metric-label">Parcial</div></div>
        <div class="tp-metric"><div class="tp-metric-val" style="color:var(--tp-red)">${auditNone}</div><div class="tp-metric-label">Sin cobertura</div></div>
      </div>
      <div style="margin-bottom: var(--space-sm);">
        <div style="font-size: var(--fs-xs);color:var(--tp-dim);margin-bottom: var(--space-2xs);">Pruebas realizadas: ${stats.totalT} / ${stats.totalReq} (${auditGlobalPct}%)</div>
        <div class="tp-bar" style="height:8px;"><div class="tp-bar-fill" style="width:${auditGlobalPct}%;background:var(--tp-green);"></div></div>
      </div>
      <div>
        <div style="font-size: var(--fs-xs);color:var(--tp-dim);margin-bottom: var(--space-2xs);">Representativas probadas: ${auditRepTested} / ${auditTotalFam} familias (${auditRepPct}%)</div>
        <div class="tp-bar" style="height:8px;"><div class="tp-bar-fill" style="width:${auditRepPct}%;background:var(--tp-blue);"></div></div>
      </div>
    </div>` : ''}

    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap: var(--space-md);margin-bottom: var(--space-lg);">
        <div class="tp-metric"><div class="tp-metric-val" style="color:var(--tp-blue)">${stats.total}</div><div class="tp-metric-label">Configuraciones</div></div>
        <div class="tp-metric"><div class="tp-metric-val" style="color:var(--tp-amber)">${stats.totalReq}</div><div class="tp-metric-label">Pruebas Requeridas</div></div>
        <div class="tp-metric"><div class="tp-metric-val" style="color:var(--tp-green)">${stats.totalT}</div><div class="tp-metric-label">Probadas</div></div>
        <div class="tp-metric"><div class="tp-metric-val" style="color:var(--tp-red)">${stats.deficit}</div><div class="tp-metric-label">Déficit</div></div>
        <div class="tp-metric"><div class="tp-metric-val" style="color:var(--tp-amber)">${stats.neverTested}</div><div class="tp-metric-label">Sin Probar (c/prod)</div></div>
    </div>

    ${tpRenderAnnualBudgetCard(analysis, stats)}

    <!-- Status bars -->
    <div class="tp-status-bar">
        ${[['ok',stats.ok],['warn',stats.warn],['crit',stats.crit]].map(([s,n]) => `
            <div class="tp-status-segment" style="flex:${Math.max(n,1)};background:${tpStatusColor[s]}18;border:1px solid ${tpStatusColor[s]}40;" onclick="window._tpDashFilter=window._tpDashFilter==='${s}'?'ALL':'${s}';tpRender();">
                <span style="font-size:18px;font-weight:800;color:${tpStatusColor[s]}">${n}</span>
                <span style="font-size: var(--fs-xs);color:var(--tp-dim);margin-left: var(--space-xs);">${tpStatusLabel[s]}</span>
            </div>
        `).join('')}
    </div>

    <!-- Region chart with config panel -->
    <div class="tp-card">
        <div class="tp-card-title" style="display:flex;justify-content:space-between;align-items:center;">
            <span>📊 ${window._tpChartGroupBy==='family'?'Familias':window._tpChartGroupBy==='regulation'?'Regulación':window._tpChartGroupBy==='model'?'Modelo':'Región'} — ${window._tpChartMetric==='pct'?'% Cumplimiento':'Cantidad'}</span>
            <button class="tp-btn tp-btn-ghost" onclick="window._tpChartCfgOpen=!window._tpChartCfgOpen;tpRender();" style="font-size: var(--fs-sm);">⚙️</button>
        </div>
        ${window._tpChartCfgOpen ? `
        <div style="padding: var(--space-md);background:var(--tp-bg);border:1px solid var(--tp-border);border-radius: var(--radius-xl);margin-bottom: var(--space-md);">
            <div style="display:flex;gap: var(--space-md);flex-wrap:wrap;align-items:flex-end;">
                <div>
                    <label style="font-size: var(--fs-xs);color:var(--tp-dim);display:block;margin-bottom: var(--space-2xs);">Agrupar por</label>
                    <select class="tp-select" data-chips style="font-size: var(--fs-base);" onchange="window._tpChartGroupBy=this.value;if(typeof chartConfigSet==='function')chartConfigSet('tp_dashboard','groupBy',this.value);tpRender();">
                        <option value="region" ${(window._tpChartGroupBy||'region')==='region'?'selected':''}>Region</option>
                        <option value="model" ${window._tpChartGroupBy==='model'?'selected':''}>Modelo</option>
                        <option value="regulation" ${window._tpChartGroupBy==='regulation'?'selected':''}>Regulacion</option>
                        <option value="family" ${window._tpChartGroupBy==='family'?'selected':''}>Familia</option>
                    </select>
                </div>
                <div>
                    <label style="font-size: var(--fs-xs);color:var(--tp-dim);display:block;margin-bottom: var(--space-2xs);">Metrica Y</label>
                    <select class="tp-select" data-chips style="font-size: var(--fs-base);" onchange="window._tpChartMetric=this.value;if(typeof chartConfigSet==='function')chartConfigSet('tp_dashboard','metric',this.value);tpRender();">
                        <option value="qty" ${(window._tpChartMetric||'qty')==='qty'?'selected':''}>Cantidad (Req vs Probadas)</option>
                        <option value="pct" ${window._tpChartMetric==='pct'?'selected':''}>% Cumplimiento</option>
                        <option value="deficit" ${window._tpChartMetric==='deficit'?'selected':''}>Deficit</option>
                    </select>
                </div>
                <div>
                    <label style="font-size: var(--fs-xs);color:var(--tp-dim);display:block;margin-bottom: var(--space-2xs);">Tipo de grafica</label>
                    <select class="tp-select" data-chips style="font-size: var(--fs-base);" onchange="window._tpChartType=this.value;if(typeof chartConfigSet==='function')chartConfigSet('tp_dashboard','chartType',this.value);tpRender();">
                        <option value="bar" ${(window._tpChartType||'bar')==='bar'?'selected':''}>Barras</option>
                        <option value="hbar" ${window._tpChartType==='hbar'?'selected':''}>Barras Horizontales</option>
                        <option value="stacked" ${window._tpChartType==='stacked'?'selected':''}>Barras Apiladas</option>
                    </select>
                </div>
                <div>
                    <label style="font-size: var(--fs-xs);color:var(--tp-dim);display:block;margin-bottom: var(--space-2xs);">Y max (0=auto)</label>
                    <input type="number" class="tp-select" style="width:70px;font-size: var(--fs-base);" value="${window._tpDashYMax || 0}" min="0" onchange="window._tpDashYMax=parseInt(this.value);if(typeof chartConfigSet==='function')chartConfigSet('tp_dashboard','yMax',parseInt(this.value));tpRender();">
                </div>
                <div>
                    <label style="font-size: var(--fs-xs);color:var(--tp-dim);display:block;margin-bottom: var(--space-2xs);">Altura (px)</label>
                    <input type="number" class="tp-select" style="width:70px;font-size: var(--fs-base);" value="${window._tpDashChartH || 0}" min="0" max="500" onchange="window._tpDashChartH=parseInt(this.value);if(typeof chartConfigSet==='function')chartConfigSet('tp_dashboard','chartH',parseInt(this.value));tpRender();">
                </div>
            </div>
        </div>` : ''}
        ${tpRenderDashChart(analysis)}
    </div>

    <!-- Burndown chart -->
    <div class="tp-card">
        <details ${window._tpBurndownOpen ? 'open' : ''}>
            <summary onclick="window._tpBurndownOpen=!this.parentElement.open;" style="cursor:pointer;font-weight:700;font-size:12px;color:var(--tp-amber);user-select:none;padding:4px 0;">📉 Cuánto falta y cuándo se termina (déficit semana a semana)</summary>
            <div style="display:flex;align-items:center;gap: var(--space-sm);margin:10px 0 6px;flex-wrap:wrap;">
                <label style="font-size: var(--fs-xs);color:var(--tp-dim);">Fecha límite:</label>
                <input type="date" id="tp-deadline-input" value="${tpState.deadline || ''}" onchange="tpState.deadline=this.value;tpSave();document.getElementById('tp-burndown-container').innerHTML=tpRenderBurndownChart(tpGetAnalysis());" style="background:var(--tp-card);color:var(--tp-text);border:1px solid var(--tp-border);border-radius: var(--radius-lg);padding: var(--space-xs) var(--space-sm);font-size: var(--fs-sm);">
                ${tpState.deadline ? "<button class=\"tp-btn tp-btn-ghost\" onclick=\"tpState.deadline=&#39;&#39;;tpSave();document.getElementById(&#39;tp-deadline-input&#39;).value=&#39;&#39;;document.getElementById(&#39;tp-burndown-container&#39;).innerHTML=tpRenderBurndownChart(tpGetAnalysis());\" style=\"font-size: var(--fs-sm);\">Quitar deadline</button>" : ''}
            </div>
            <div style="margin-top: var(--space-md);" id="tp-burndown-container">${tpRenderBurndownChart(stats)}</div>
        </details>
    </div>

    <!-- Fix plan button -->
    <div class="tp-card" style="display:flex;gap: var(--space-md);align-items:center;flex-wrap:wrap;">
        <button class="tp-btn tp-btn-primary" onclick="tpFixPlan()">📌 Fijar Plan de Pruebas</button>
        <button class="tp-btn tp-btn-ghost" onclick="tpExportGapCSV()" style="font-size: var(--fs-sm);">Exportar CSV</button>
        <span style="font-size: var(--fs-sm);color:var(--tp-dim);">Guarda una foto del plan actual, con fecha, para compararla después</span>
        ${tpState.fixedPlan ? `<button class="tp-btn tp-btn-ghost" onclick="tpState.fixedPlan=null;tpSave();tpRender();" style="margin-left:auto;">Desfijar</button>` : ''}
    </div>

    <!-- Config table -->
    <div class="tp-card">
        <div class="tp-card-title">
            <span>🔍 Qué falta — por configuración</span>
            <span style="font-size: var(--fs-xs);color:var(--tp-dim);" id="tp-dash-count"></span>
        </div>
        <div style="display:flex;gap: var(--space-sm);margin-bottom: var(--space-md);flex-wrap:wrap;">
            <input class="tp-input" aria-label="Buscar configuración" placeholder="Buscar (Ej.: cl4 wgn)" style="max-width:220px;" id="tp-dash-search" oninput="_tpDebouncedDashRender()">
            <select class="tp-select" id="tp-dash-fmodel" onchange="tpRenderDashTable()">
                <option value="ALL">Todos los modelos</option>
                ${[...new Set(tpState.planData.map(c=>c.mod))].sort().map(m=>`<option>${m}</option>`).join('')}
            </select>
            <select class="tp-select" id="tp-dash-fregion" onchange="tpRenderDashTable()">
                <option value="ALL">Todas las regiones</option>
                ${[...new Set(tpState.planData.map(c=>c.rgn))].sort().map(r=>`<option>${r}</option>`).join('')}
            </select>
            <button class="tp-btn tp-btn-ghost" onclick="document.getElementById('tp-dash-search').value='';document.getElementById('tp-dash-fmodel').value='ALL';document.getElementById('tp-dash-fregion').value='ALL';window._tpDashFilter='ALL';tpRenderDashTable();">Limpiar</button>
        </div>
        <div style="max-height:420px;overflow-y:auto;" id="tp-dash-table-container"></div>
    </div>
    `;

    tpRenderDashTable();
}

// ═══ BURNDOWN CHART ═══
function tpRenderBurndownChart(stats) {
    var tested = (tpState.testedList || []).slice();
    if (tested.length < 2) return '<div style="text-align:center;padding: var(--space-xl);color:var(--tp-dim);font-size: var(--fs-xs);">Necesitas al menos 2 pruebas completadas para generar burndown.</div>';

    tested.sort(function(a, b) { return (a.date || '').localeCompare(b.date || ''); });

    // Group by ISO week
    var weekMap = {};
    var totalReq = stats.totalReq || 0;
    tested.forEach(function(t) {
        if (!t.date) return;
        var d = new Date(t.date);
        var wk = tpISOWeekKey(d);
        weekMap[wk] = (weekMap[wk] || 0) + 1;
    });

    var weeks = Object.keys(weekMap).sort();
    var cumul = 0;
    var series = weeks.map(function(wk) {
        cumul += weekMap[wk];
        return { week: wk, tested: weekMap[wk], cumulative: cumul, remaining: Math.max(0, totalReq - cumul) };
    });

    // Velocity metrics
    var totalWeeks = series.length;
    var avgVelocity = totalWeeks > 0 ? cumul / totalWeeks : 0;
    var recent = series.slice(-2);
    var recentVelocity = recent.length > 0 ? recent.reduce(function(s, p) { return s + p.tested; }, 0) / recent.length : 0;
    var remaining = series.length > 0 ? series[series.length - 1].remaining : totalReq;
    var weeksLeft = recentVelocity > 0 ? Math.ceil(remaining / recentVelocity) : (avgVelocity > 0 ? Math.ceil(remaining / avgVelocity) : 0);
    var completionDate = '—';
    if (weeksLeft > 0 && weeksLeft < 200) {
        var est = new Date();
        est.setDate(est.getDate() + weeksLeft * 7);
        completionDate = est.toLocaleDateString('es-MX');
    } else if (remaining === 0) {
        completionDate = 'Completado';
    }

    // Linear regression for forecast line
    var forecastPts = [];
    if (series.length >= 2 && remaining > 0) {
        var xs = series.map(function(_, i) { return i; });
        var ys = series.map(function(p) { return p.remaining; });
        var n = xs.length;
        var sumX = xs.reduce(function(s, v) { return s + v; }, 0);
        var sumY = ys.reduce(function(s, v) { return s + v; }, 0);
        var sumXY = xs.reduce(function(s, v, i) { return s + v * ys[i]; }, 0);
        var sumX2 = xs.reduce(function(s, v) { return s + v * v; }, 0);
        var slope = (n * sumXY - sumX * sumY) / (n * sumX2 - sumX * sumX);
        var intercept = (sumY - slope * sumX) / n;
        // Project forward
        for (var i = 0; i <= n + weeksLeft + 2; i++) {
            var y = intercept + slope * i;
            forecastPts.push(Math.max(0, y));
        }
    }

    // Build chart labels
    var labels = series.map(function(p) { return p.week; });
    // Extend labels for forecast
    if (forecastPts.length > labels.length) {
        var lastDate = series.length > 0 ? new Date(series[series.length - 1].week + 'T00:00:00') : new Date();
        for (var i = labels.length; i < forecastPts.length; i++) {
            lastDate.setDate(lastDate.getDate() + 7);
            labels.push(tpISOWeekKey(lastDate));
        }
    }

    // ── [R2-M9] Risk Assessment ──
    var deadline = tpState.deadline || null;
    var deadlineWeeks = 0;
    var requiredVelocity = 0;
    var riskLevel = 'unknown';
    var riskColor = '#64748b';
    var riskIcon = '❓';
    var riskMsg = '';

    if (deadline && remaining > 0) {
        var now = new Date();
        var dl = new Date(deadline);
        deadlineWeeks = Math.max(0, Math.ceil((dl - now) / (7 * 86400000)));
        requiredVelocity = deadlineWeeks > 0 ? remaining / deadlineWeeks : remaining;

        if (recentVelocity >= requiredVelocity) {
            riskLevel = 'on-track';
            riskColor = '#10b981';
            riskIcon = '✅';
            riskMsg = 'En camino. ETA: ' + completionDate + (weeksLeft > 0 && deadlineWeeks > weeksLeft ? ' (' + (deadlineWeeks - weeksLeft) + ' sem antes del deadline)' : '');
        } else if (recentVelocity >= requiredVelocity * 0.8) {
            riskLevel = 'at-risk';
            riskColor = '#f59e0b';
            riskIcon = '⚠️';
            riskMsg = 'En riesgo. Vel. actual: ' + recentVelocity.toFixed(1) + '/sem. Necesitas: ' + requiredVelocity.toFixed(1) + '/sem (+' + Math.round((requiredVelocity/recentVelocity - 1)*100) + '%)';
        } else {
            riskLevel = 'behind';
            riskColor = '#ef4444';
            riskIcon = '🔴';
            var delayWeeks = recentVelocity > 0 ? Math.ceil(remaining / recentVelocity) - deadlineWeeks : 99;
            riskMsg = 'Atrasado. Vel. actual: ' + recentVelocity.toFixed(1) + '/sem. Necesitas: ' + requiredVelocity.toFixed(1) + '/sem. Retraso est: ~' + delayWeeks + ' semanas';
        }
    } else if (remaining === 0) {
        riskLevel = 'complete';
        riskColor = '#10b981';
        riskIcon = '🏆';
        riskMsg = 'Plan completado al 100%';
    }

    // Velocity trend (last 4 weeks)
    var velTrend = series.slice(-4).map(function(s) { return s.tested; });

    // Risk alert banner
    var html = '';
    if (riskMsg) {
        html += '<div style="padding: var(--space-md) var(--space-lg);background:' + riskColor + '15;border:1px solid ' + riskColor + '40;border-radius: var(--radius-xl);margin-bottom: var(--space-md);display:flex;align-items:center;gap: var(--space-md);">' +
            '<span style="font-size:18px;">' + riskIcon + '</span>' +
            '<div><div style="font-size:12px;font-weight:700;color:' + riskColor + ';">' + riskMsg + '</div>';
        if (deadline) html += '<div style="font-size: var(--fs-xs);color:var(--tp-dim);margin-top: var(--space-2xs);">Fecha límite: ' + new Date(deadline).toLocaleDateString('es-MX') + ' (' + deadlineWeeks + ' semanas restantes)</div>';
        html += '</div></div>';
    }

    // Metrics
    html += '<div style="display:flex;gap: var(--space-sm);margin-bottom: var(--space-md);flex-wrap:wrap;">' +
        '<div class="tp-metric" style="flex:1"><div class="tp-metric-val" style="color:var(--tp-amber);font-size:14px;">' + avgVelocity.toFixed(1) + '</div><div class="tp-metric-label">Vel. Promedio/sem</div></div>' +
        '<div class="tp-metric" style="flex:1"><div class="tp-metric-val" style="color:var(--tp-blue);font-size:14px;">' + recentVelocity.toFixed(1) + '</div><div class="tp-metric-label">Vel. Reciente/sem</div></div>' +
        '<div class="tp-metric" style="flex:1"><div class="tp-metric-val" style="color:var(--tp-red);font-size:14px;">' + remaining + '</div><div class="tp-metric-label">Déficit Actual</div></div>' +
        '<div class="tp-metric" style="flex:1"><div class="tp-metric-val" style="color:#8b5cf6;font-size:14px;">' + (weeksLeft > 0 ? weeksLeft : '—') + '</div><div class="tp-metric-label">Semanas Rest.</div></div>' +
        '<div class="tp-metric" style="flex:1"><div class="tp-metric-val" style="color:var(--tp-green);font-size:13px;">' + completionDate + '</div><div class="tp-metric-label">Est. Completacion</div></div>' +
    '</div>';

    // Velocity trend mini-table
    if (velTrend.length >= 2) {
        html += '<div style="display:flex;gap: var(--space-xs);margin-bottom: var(--space-sm);align-items:center;">' +
            '<span style="font-size: var(--fs-xs);color:var(--tp-dim);margin-right: var(--space-xs);">Vel. reciente:</span>';
        velTrend.forEach(function(v, i) {
            var prevV = i > 0 ? velTrend[i-1] : v;
            var arrow = v > prevV ? '↑' : v < prevV ? '↓' : '→';
            var clr = v > prevV ? '#10b981' : v < prevV ? '#ef4444' : '#64748b';
            html += '<span style="font-size: var(--fs-sm);font-weight:700;color:' + clr + ';padding: var(--space-2xs) var(--space-sm);background:' + clr + '15;border-radius: var(--radius-md);">' + v + ' ' + arrow + '</span>';
        });
        html += '</div>';
    }

    html += (typeof chartConfigBuildPanel === 'function' ? chartConfigBuildPanel('tp_burndown', '_tpBurndownChart', {rerenderFn:'tpRender();'}) : '');
    html += '<div id="tp_burndown-wrapper" style="height:' + (typeof chartConfigGet==='function'?chartConfigGet('tp_burndown').height:250) + 'px;"><canvas id="tp-burndown-canvas"></canvas></div>';

    // Schedule chart render after DOM update
    setTimeout(function() {
        if (window._tpBurndownChart) { try { window._tpBurndownChart.destroy(); } catch(e) {} }
        var ctx = document.getElementById('tp-burndown-canvas');
        if (!ctx || typeof Chart === 'undefined') return;

        // [R2-M9] Risk band datasets
        var datasets = [];

        // Calculate risk bands if deadline exists
        if (deadline && totalReq > 0 && labels.length > 0) {
            var onTrackLine = [];
            var atRiskLine = [];
            var behindLine = [];
            for (var bi = 0; bi < labels.length; bi++) {
                // Ideal pace: linear from first remaining to 0 at deadline
                var startRemaining = series.length > 0 ? series[0].remaining + series[0].tested : totalReq;
                var idealPerWeek = startRemaining / Math.max(1, labels.length - 1);
                var idealRemaining = Math.max(0, startRemaining - idealPerWeek * bi);
                onTrackLine.push(idealRemaining);
                atRiskLine.push(Math.min(idealRemaining * 1.2, totalReq));
                behindLine.push(Math.min(idealRemaining * 1.5, totalReq));
            }
            datasets.push({ label: 'Zona Atrasado', data: behindLine, borderColor: 'transparent', backgroundColor: 'rgba(239,68,68,0.06)', pointRadius: 0, borderWidth: 0, fill: true, order: 10 });
            datasets.push({ label: 'Zona En Riesgo', data: atRiskLine, borderColor: 'transparent', backgroundColor: 'rgba(245,158,11,0.06)', pointRadius: 0, borderWidth: 0, fill: true, order: 9 });
            datasets.push({ label: 'Zona On Track', data: onTrackLine, borderColor: 'transparent', backgroundColor: 'rgba(16,185,129,0.06)', pointRadius: 0, borderWidth: 0, fill: true, order: 8 });
        }

        datasets.push(
            { label: 'Déficit Restante', data: series.map(function(p) { return p.remaining; }), borderColor: '#3b82f6', backgroundColor: 'rgba(59,130,246,0.1)', pointRadius: 4, borderWidth: 2, fill: true, tension: 0.1, order: 1 }
        );
        if (forecastPts.length > 0) {
            var forecastData = [];
            for (var i = 0; i < series.length - 1; i++) forecastData.push(null);
            for (var i = Math.max(0, series.length - 1); i < forecastPts.length; i++) forecastData.push(forecastPts[i]);
            datasets.push({ label: 'Forecast (regresion)', data: forecastData, borderColor: '#64748b', borderDash: [6, 4], borderWidth: 1.5, pointRadius: 0, fill: false, tension: 0, order: 2 });
        }
        datasets.push({ label: 'Meta (0)', data: Array(labels.length).fill(0), borderColor: '#10b981', borderDash: [4, 4], borderWidth: 1, pointRadius: 0, fill: false, order: 3 });

        window._tpBurndownChart = new Chart(ctx, {
            type: 'line',
            data: { labels: labels, datasets: datasets },
            options: {
                responsive: true, maintainAspectRatio: false,
                plugins: { legend: { labels: { color: '#94a3b8', font: { size: 9 } } } },
                scales: {
                    x: { ticks: { color: '#64748b', font: { size: 8 }, maxRotation: 45 }, grid: { color: 'rgba(15,23,42,0.08)' } },
                    y: { title: { display: true, text: 'Deficit', color: '#64748b', font: { size: 9 } }, ticks: { color: '#64748b', font: { size: 9 } }, grid: { color: 'rgba(15,23,42,0.08)' }, min: 0 }
                }
            }
        });
    }, 50);

    return html;
}

function tpISOWeekKey(d) {
    // parse local ('YYYY-MM-DD' con new Date() es UTC y corre el día); copiar si ya es Date
    var dt = (d instanceof Date) ? new Date(d) : parseLocalDate(d);
    dt.setHours(0, 0, 0, 0);
    dt.setDate(dt.getDate() - (dt.getDay() || 7) + 1); // Monday
    return localDateStr(dt);
}

// ═══ DASHBOARD CHART RENDERER ═══
function tpRenderDashChart(analysis) {
    // Restore persisted config
    if (typeof chartConfigGet === 'function') {
        var _tpDashCfg = chartConfigGet('tp_dashboard');
        if (_tpDashCfg.groupBy && !window._tpChartGroupBy) window._tpChartGroupBy = _tpDashCfg.groupBy;
        if (_tpDashCfg.metric && !window._tpChartMetric) window._tpChartMetric = _tpDashCfg.metric;
        if (_tpDashCfg.chartType && !window._tpChartType) window._tpChartType = _tpDashCfg.chartType;
        if (_tpDashCfg.yMax && !window._tpDashYMax) window._tpDashYMax = _tpDashCfg.yMax;
        if (_tpDashCfg.chartH && !window._tpDashChartH) window._tpDashChartH = _tpDashCfg.chartH;
    }
    const groupBy = window._tpChartGroupBy || 'region';
    const metric = window._tpChartMetric || 'qty';
    const chartType = window._tpChartType || 'bar';
    const userYMax = window._tpDashYMax || 0;
    const chartH = window._tpDashChartH || 0;

    // Build grouped data
    const groupMap = {};
    analysis.forEach(a => {
        let key;
        if (groupBy === 'region') key = a.rgn || 'Otro';
        else if (groupBy === 'model') key = a.mod || 'Otro';
        else if (groupBy === 'regulation') key = a.reg || 'Otro';
        else if (groupBy === 'family') {
            // Group by model+engine family
            key = (a.mod || '?') + ' ' + (a.eng || '?');
        }
        if (!groupMap[key]) groupMap[key] = {name:key, req:0, tested:0, vol:0};
        groupMap[key].req += a.required;
        groupMap[key].tested += a.testedN;
        groupMap[key].vol += a.total;
    });
    let data = Object.values(groupMap).sort((a,b) => b.vol - a.vol);
    // Limit to top 15 groups for readability
    if (data.length > 15) data = data.slice(0, 15);

    if (data.length === 0) return '<div style="text-align:center;padding: var(--space-xl);color:var(--tp-dim);">Sin datos</div>';

    const hStyle = chartH > 0 ? `height:${chartH}px;` : '';
    const autoMax = metric === 'pct' ? 100 : metric === 'deficit' ? Math.max(...data.map(r => Math.max(0, r.req - r.tested)), 1) : Math.max(...data.map(r => r.req), 1);
    const maxVal = userYMax > 0 ? userYMax : autoMax;
    const legend = metric === 'qty' ? '<span style="font-size: var(--fs-xs);color:var(--tp-amber);">■ Requeridas</span><span style="font-size: var(--fs-xs);color:var(--tp-green);">■ Probadas</span>' : metric === 'pct' ? '<span style="font-size: var(--fs-xs);color:var(--tp-dim);">% Cumplimiento</span>' : '<span style="font-size: var(--fs-xs);color:var(--tp-red);">■ Déficit</span>';

    // Horizontal bars
    if (chartType === 'hbar') {
        return `<div style="display:flex;flex-direction:column;gap: var(--space-xs);">
            ${data.map(r => {
                const val = metric === 'pct' ? (r.req > 0 ? Math.round(r.tested / r.req * 100) : 0) : metric === 'deficit' ? Math.max(0, r.req - r.tested) : r.req;
                const val2 = metric === 'qty' ? r.tested : 0;
                const pct1 = maxVal > 0 ? Math.min(100, Math.round(val / maxVal * 100)) : 0;
                const pct2 = metric === 'qty' && maxVal > 0 ? Math.min(100, Math.round(val2 / maxVal * 100)) : 0;
                const color = metric === 'pct' ? (val >= 100 ? 'var(--tp-green)' : val >= 50 ? 'var(--tp-amber)' : 'var(--tp-red)') : metric === 'deficit' ? 'var(--tp-red)' : 'var(--tp-amber)';
                return `<div style="display:flex;align-items:center;gap: var(--space-sm);">
                    <div style="width:80px;font-size: var(--fs-xs);color:var(--tp-text);text-align:right;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${r.name}">${r.name}</div>
                    <div style="flex:1;height:18px;background:var(--tp-border);border-radius: var(--radius-md);position:relative;overflow:hidden;">
                        ${metric === 'qty' ? `
                        <div style="position:absolute;height:100%;width:${pct1}%;background:${color};border-radius: var(--radius-md);opacity:0.4;"></div>
                        <div style="position:absolute;height:100%;width:${pct2}%;background:var(--tp-green);border-radius: var(--radius-md);"></div>
                        ` : `
                        <div style="position:absolute;height:100%;width:${pct1}%;background:${color};border-radius: var(--radius-md);"></div>
                        `}
                    </div>
                    <div style="width:55px;font-size: var(--fs-sm);font-weight:700;color:var(--tp-text);text-align:left;">${metric === 'pct' ? val + '%' : metric === 'qty' ? val2 + '/' + val : val}</div>
                </div>`;
            }).join('')}
        </div>
        <div style="display:flex;gap: var(--space-lg);justify-content:center;margin-top: var(--space-sm);">${legend}</div>`;
    }

    // Stacked bars (vertical)
    if (chartType === 'stacked') {
        return `<div class="tp-chart-bar" style="${hStyle}">
            ${data.map(r => {
                const testedH = Math.min(100, (r.tested / maxVal) * 100);
                const defH = Math.min(100 - testedH, (Math.max(0, r.req - r.tested) / maxVal) * 100);
                const pct = r.req > 0 ? Math.round(r.tested / r.req * 100) : 0;
                return `<div class="tp-chart-col">
                    <div class="tp-chart-value" style="font-size: var(--fs-xs);">${r.tested}/${r.req}</div>
                    <div class="tp-chart-group" style="position:relative;">
                        <div style="position:absolute;bottom:0;width:100%;height:${testedH + defH}%;display:flex;flex-direction:column;justify-content:flex-end;">
                            <div style="height:${defH > 0 ? (defH/(testedH+defH)*100) : 0}%;background:var(--tp-red);opacity:0.3;border-radius:3px 3px 0 0;"></div>
                            <div style="height:${testedH > 0 ? (testedH/(testedH+defH)*100) : 0}%;background:var(--tp-green);border-radius:0 0 3px 3px;"></div>
                        </div>
                    </div>
                    <div class="tp-chart-label">${r.name.length > 8 ? r.name.slice(0,7) + '..' : r.name}</div>
                    <div style="font-size: var(--fs-sm);font-weight:700;color:${pct>=100?'var(--tp-green)':pct>=50?'var(--tp-amber)':'var(--tp-red)'};">${pct}%</div>
                </div>`;
            }).join('')}
        </div>
        <div style="display:flex;gap: var(--space-lg);justify-content:center;margin-top: var(--space-sm);">
            <span style="font-size: var(--fs-xs);color:var(--tp-green);">■ Probadas</span>
            <span style="font-size: var(--fs-xs);color:var(--tp-red);opacity:0.5;">■ Deficit</span>
        </div>`;
    }

    // Default vertical bars
    return `<div class="tp-chart-bar" style="${hStyle}">
        ${data.map(r => {
            const pct = r.req > 0 ? Math.round(r.tested / r.req * 100) : 0;
            if (metric === 'pct') {
                return `<div class="tp-chart-col">
                    <div class="tp-chart-value">${pct}%</div>
                    <div class="tp-chart-group">
                        <div class="tp-chart-fill" style="height:${Math.min(100,pct)}%;background:${pct>=100?'var(--tp-green)':pct>=50?'var(--tp-amber)':'var(--tp-red)'};"></div>
                    </div>
                    <div class="tp-chart-label">${r.name.length > 8 ? r.name.slice(0,7) + '..' : r.name}</div>
                </div>`;
            }
            if (metric === 'deficit') {
                const def = Math.max(0, r.req - r.tested);
                return `<div class="tp-chart-col">
                    <div class="tp-chart-value">${def}</div>
                    <div class="tp-chart-group">
                        <div class="tp-chart-fill" style="height:${maxVal>0?Math.min(100,(def/maxVal)*100):0}%;background:var(--tp-red);"></div>
                    </div>
                    <div class="tp-chart-label">${r.name.length > 8 ? r.name.slice(0,7) + '..' : r.name}</div>
                </div>`;
            }
            return `<div class="tp-chart-col">
                <div class="tp-chart-value">${r.tested}/${r.req}</div>
                <div class="tp-chart-group">
                    <div class="tp-chart-fill" style="height:${Math.min(100,(r.req/maxVal)*100)}%;background:var(--tp-amber);"></div>
                    <div class="tp-chart-fill" style="height:${Math.min(100,(r.tested/maxVal)*100)}%;background:var(--tp-green);"></div>
                </div>
                <div class="tp-chart-label">${r.name.length > 8 ? r.name.slice(0,7) + '..' : r.name}</div>
                <div style="font-size: var(--fs-sm);font-weight:700;color:${pct>=100?'var(--tp-green)':pct>=50?'var(--tp-amber)':'var(--tp-red)'};">${pct}%</div>
            </div>`;
        }).join('')}
    </div>
    <div style="display:flex;gap: var(--space-lg);justify-content:center;margin-top: var(--space-sm);">${legend}</div>`;
}

function tpRenderDashTable() {
    const container = document.getElementById('tp-dash-table-container');
    if (!container) return;
    const analysis = tpGetAnalysis();
    const search = (document.getElementById('tp-dash-search')?.value || '').toLowerCase();
    const fModel = document.getElementById('tp-dash-fmodel')?.value || 'ALL';
    const fRegion = document.getElementById('tp-dash-fregion')?.value || 'ALL';
    const fStatus = window._tpDashFilter || 'ALL';

    const filtered = analysis.filter(a => {
        if (fModel !== 'ALL' && a.mod !== fModel) return false;
        if (fRegion !== 'ALL' && a.rgn !== fRegion) return false;
        if (fStatus !== 'ALL' && a.status !== fStatus) return false;
        // [3.29.1] Por palabras, en cualquier orden, sobre el código y el nombre de la familia.
        if (search && !tpSearchMatch(a.desc + ' ' + a.id + ' ' + tpFamilyShortLabel(a) + ' ' + (a.rgn || ''), search)) return false;
        return true;
    });

    document.getElementById('tp-dash-count').textContent = `${filtered.length} de ${analysis.length}`;

    container.innerHTML = `
    <table class="u-cards tp-table">
        <thead><tr>
            <th></th><th>Config Text</th><th>Mod</th><th>Región</th><th>Reg.</th><th>Motor</th><th>TX</th>
            <th style="text-align:right">Vol.Plan</th><th style="text-align:right">Hist</th>
            <th style="text-align:right" data-help="tp-req-help">Req.</th><th style="text-align:right">Prob.</th><th style="text-align:right">Déf.</th>
            <th>Score</th><th>Estado</th>
        </tr></thead>
        <tbody>
            ${filtered.slice(0,80).map(a => {
                var noRule = a.reg && a.rgn && (a.ruleInfo.matchType === 'comodín' || a.ruleInfo.matchType === 'default');
                var reqTitle = a.ruleInfo.formula + ' = ' + a.required + ' · Regla: ' + a.ruleInfo.label + ' (' + a.ruleInfo.matchType + ')';
                var dormant = !a.paused && !a.pausedDecided && tpIsDormant(a);
                var descAttr = a.desc.replace(/'/g, "\\'");
                return `
                <tr style="${a.paused ? 'opacity:0.55;' : ''}">
                    <td><span class="tp-dot" style="background:${tpStatusColor[a.status]}"></span></td>
                    <td style="font-size: var(--fs-xs);color:var(--tp-amber);max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${a.desc}">${a.desc}${a.paused ? ` <span title="Pausada — no exige pruebas ni cuenta en cobertura. Toca para reactivar." style="cursor:pointer;" onclick="tpResumeConfig('${descAttr}')">⏸</span>` : ''}</td>
                    <td>${a.mod}</td>
                    <td><span class="tp-badge" style="background:${tpRegionColor(a.rgn)}20;color:${tpRegionColor(a.rgn)};border:1px solid ${tpRegionColor(a.rgn)}40;font-size: var(--fs-xs);">${a.rgn}</span></td>
                    <td style="font-size: var(--fs-xs)">${a.reg}</td>
                    <td style="font-size: var(--fs-xs)">${a.eng}</td>
                    <td style="font-size: var(--fs-xs)">${a.tx}</td>
                    <td style="text-align:right;font-family:monospace">${a.total.toLocaleString()}</td>
                    <td style="text-align:right;font-family:monospace;color:var(--tp-dim)">${a.hist.toLocaleString()}</td>
                    <td style="text-align:right;font-weight:700;cursor:help;" title="${escapeHtml(reqTitle)}">${a.required}${noRule ? ' <span style="color:var(--tp-amber);" title="No hay regla específica para ' + escapeHtml(a.rgn) + ' / ' + escapeHtml(a.reg) + ' — se usó la regla \'' + escapeHtml(a.ruleInfo.label) + '\'">●</span>' : ''}</td>
                    <td style="text-align:right;color:var(--tp-green);font-weight:700">${a.testedN}</td>
                    <td style="text-align:right;color:${a.deficit>0?'var(--tp-red)':'var(--tp-green)'};font-weight:700">${a.deficit}</td>
                    <td><div class="tp-bar" style="width:55px"><div class="tp-bar-fill" style="width:${Math.min(a.score,100)}%;background:${tpStatusColor[a.status]}"></div><span class="tp-bar-text">${a.score.toFixed(0)}</span></div></td>
                    <td><span class="tp-badge" style="background:${tpStatusColor[a.status]}20;color:${tpStatusColor[a.status]};border:1px solid ${tpStatusColor[a.status]}40;font-size: var(--fs-xs);">${tpStatusLabel[a.status]}</span></td>
                </tr>
                ${dormant ? `
                <tr>
                    <td colspan="14" style="background:rgba(245,158,11,0.08);padding: var(--space-xs) var(--space-md);">
                        <div style="display:flex;align-items:center;gap: var(--space-sm);flex-wrap:wrap;font-size: var(--fs-xs);" data-help="tp-dormant-help">
                            <span>😴 3+ meses sin producción — ¿seguir contabilizando esta configuración?</span>
                            <button class="tp-btn tp-btn-ghost" style="font-size: var(--fs-sm);" onclick="tpConfirmDormantActive('${descAttr}')">Sí, seguir</button>
                            <button class="tp-btn tp-btn-ghost" style="font-size: var(--fs-sm);color:var(--tp-red);" onclick="tpPauseConfig('${descAttr}')">⏸ Pausar</button>
                        </div>
                    </td>
                </tr>` : ''}
            `;}).join('')}
        </tbody>
    </table>
    ${filtered.length > 80 ? `<div style="padding: var(--space-sm);text-align:center;color:var(--tp-dim);font-size: var(--fs-xs);">Mostrando 80 de ${filtered.length}</div>` : ''}
    `;
    if (typeof cascadeInjectTooltipsDeferred === 'function') cascadeInjectTooltipsDeferred();
}

function tpFixPlan() {
    const analysis = tpGetAnalysis();
    tpState.fixedPlan = {
        date: new Date().toISOString(),
        configs: analysis.length,
        totalTests: analysis.reduce((s,a) => s + a.required, 0),
        testedAtFix: analysis.reduce((s,a) => s + a.testedN, 0),
        deficit: analysis.reduce((s,a) => s + a.deficit, 0),
        snapshot: analysis.map(a => ({desc:a.desc, req:a.required, tested:a.testedN, status:a.status})),
    };
    tpSave();
    tpRender();
    showToast('Plan fijado con fecha ' + new Date().toLocaleDateString('es-MX'), 'success');
}

// ═══ CSV EXPORT for Gap Analysis ═══
function tpExportGapCSV() {
    var analysis = tpGetAnalysis();
    if (analysis.length === 0) { showToast('Sin datos para exportar', 'warning'); return; }
    var rows = ['Config,Modelo,Regulacion,Region,Requeridas,Probadas,Deficit,Score,Status'];
    analysis.forEach(function(a) {
        rows.push([
            '"' + (a.desc || '').replace(/"/g,'""') + '"',
            a.mod || '', a.reg || '', a.rgn || '',
            a.required, a.testedN, a.deficit,
            a.score.toFixed(1), a.status
        ].join(','));
    });
    var blob = new Blob([rows.join('\n')], {type:'text/csv;charset=utf-8;'});
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'gap_analysis_' + localToday() + '.csv';
    a.click();
    showToast('CSV gap analysis exportado', 'success');
}

// ═══ JSON EXPORT — Reporte ejecutivo del Plan (para presentaciones) ═══
// Agrupa unidades probadas/liberadas, plan semanal + cumplimiento, familias +
// calendario y KPIs en un solo archivo .json listo para analizar después.
function tpExportPlanJSON() {
    try {
        function tally(arr, keyFn) {
            var m = {};
            (arr || []).forEach(function(x) { var k = keyFn(x) || '(sin dato)'; m[k] = (m[k] || 0) + 1; });
            return m;
        }
        var ver = (typeof getAppVersionInfo === 'function') ? getAppVersionInfo() : { version: '?', build: null, publishedES: null };
        var families = (typeof tpBuildFamilies === 'function') ? (tpBuildFamilies() || []) : [];
        var analysis = (typeof tpGetAnalysis === 'function') ? (tpGetAnalysis() || []) : [];
        var tested = (typeof tpState !== 'undefined' && tpState.testedList) ? tpState.testedList : [];
        var weekly = (typeof tpState !== 'undefined' && tpState.weeklyPlans) ? tpState.weeklyPlans : [];
        var vehicles = (typeof db !== 'undefined' && db && db.vehicles) ? db.vehicles : [];

        // Unidades liberadas (archivadas) desde COP15
        var released = vehicles.filter(function(v) { return v.status === 'archived'; }).map(function(v) {
            var arch = null;
            if (v.timeline && v.timeline.length) {
                var e = v.timeline.filter(function(t) { return /archiv|liber/i.test(t.action || ''); }).pop();
                if (e) arch = e.timestamp;
            }
            var gas = v.testData && (v.testData.gasResults || v.testData.gases);
            return {
                vin: v.vin || null,
                configCode: v.configCode || null,
                proposito: v.purpose || null,
                modelo: (v.config && (v.config['Modelo'] || v.config['MODEL'])) || null,
                regulacion: (v.config && v.config['EMISSION REGULATION']) || null,
                registeredAt: v.registeredAt || null,
                archivedAt: arch,
                tieneResultadosGas: !!gas
            };
        });

        // Unidades probadas agrupadas por configuración
        var byConfig = {};
        tested.forEach(function(t) {
            var k = t.configText || '(sin config)';
            if (!byConfig[k]) byConfig[k] = { configText: k, probadas: 0, fechas: [], purposes: {} };
            byConfig[k].probadas++;
            if (t.date) byConfig[k].fechas.push(t.date);
            var p = t.purpose || '(sin propósito)';
            byConfig[k].purposes[p] = (byConfig[k].purposes[p] || 0) + 1;
        });
        var porConfiguracion = Object.keys(byConfig).map(function(k) {
            var o = byConfig[k]; var f = o.fechas.slice().sort();
            return { configText: k, probadas: o.probadas, purposes: o.purposes, primeraFecha: f[0] || null, ultimaFecha: f[f.length - 1] || null };
        }).sort(function(a, b) { return b.probadas - a.probadas; });

        // Plan semanal + cumplimiento
        var planSemanal = weekly.map(function(w, i) {
            var items = w.items || [];
            var done = items.filter(function(x) { return x.completed; }).length;
            var carry = items.filter(function(x) { return x.status === 'carryover'; }).length;
            return {
                semana: i + 1, weekDate: w.weekDate || null, created: w.created || null,
                aceptada: !!w.accepted, capacidad: w.capacity || null,
                total: items.length, completadas: done, pendientes: items.length - done, carryover: carry,
                cumplimientoPct: items.length ? Math.round(done / items.length * 100) : 0,
                items: items.map(function(x) {
                    return {
                        desc: x.desc, modelo: x.mod, region: x.rgn, regulacion: x.reg, motor: x.eng,
                        requeridas: x.required, deficit: x.deficit,
                        completada: !!x.completed, completedDate: x.completedDate || null, status: x.status || null
                    };
                })
            };
        });
        var totalWeekItems = planSemanal.reduce(function(s, w) { return s + w.total; }, 0);
        var totalWeekDone = planSemanal.reduce(function(s, w) { return s + w.completadas; }, 0);

        // Familias + calendario
        var familias = families.map(function(f) {
            return {
                key: f.key, modelo: f.mod, motor: f.eng, transmision: f.tx, modelYear: f.my,
                regulacion: f.reg, regiones: f.rgns, carrocerias: f.bodies, traccion: f.drvs,
                volumenTotal: f.totalVol, configs: f.configs ? f.configs.length : 0,
                probadas: f.totalTested, requeridas: f.totalRequired,
                coberturaPct: typeof f.coverage === 'number' ? Math.round(f.coverage * 100) : null,
                deficit: f.deficit, riesgo: f.riskLevel, criticidad: f.criticality,
                deadline: f.overrideDeadline || null,
                diasParaDeadline: (typeof f.daysToDeadline === 'number' ? f.daysToDeadline : null),
                recurso: f.resourceStatus || null
            };
        });
        var calendario = familias.filter(function(f) { return f.deadline; })
            .map(function(f) { return { familia: f.key, modelo: f.modelo, regulacion: f.regulacion, deadline: f.deadline, diasRestantes: f.diasParaDeadline, criticidad: f.criticidad, coberturaPct: f.coberturaPct }; })
            .sort(function(a, b) { return String(a.deadline).localeCompare(String(b.deadline)); });

        // Calendario por variante (deadlines particulares de cada configuración)
        var calendarioVariantes = [];
        families.forEach(function(f) {
            (f.configs || []).forEach(function(c) {
                if (c.overrideDeadline) {
                    calendarioVariantes.push({
                        familia: f.key, modelo: f.mod, carroceria: c.body || null, tire: c.tire || null,
                        region: c.rgn || null, configText: c.desc,
                        deadline: c.overrideDeadline, diasRestantes: c.daysToDeadline,
                        probadas: c.testedN, requeridas: c.required
                    });
                }
            });
        });
        calendarioVariantes.sort(function(a, b) { return String(a.deadline).localeCompare(String(b.deadline)); });

        var totalReq = analysis.reduce(function(s, a) { return s + (a.required || 0); }, 0);
        var totalT = analysis.reduce(function(s, a) { return s + (a.testedN || 0); }, 0);

        var payload = {
            meta: {
                app: 'KIA EmLab',
                version: ver.version, build: ver.build, publicadaApp: ver.publishedES,
                exportadoEl: new Date().toISOString(),
                exportadoEsMX: new Date().toLocaleString('es-MX'),
                planImportadoEl: (typeof tpState !== 'undefined' && tpState.planImportDate) || null,
                descripcion: 'Exportación del Test Plan Manager (KIA EmLab) para reporte ejecutivo / presentación.'
            },
            resumenEjecutivo: {
                configuraciones: analysis.length,
                pruebasRequeridas: totalReq,
                pruebasRealizadas: totalT,
                deficit: Math.max(0, totalReq - totalT),
                coberturaGlobalPct: totalReq ? Math.round(totalT / totalReq * 100) : 100,
                configsSinProbar: analysis.filter(function(a) { return a.testedN === 0 && a.total > 0; }).length,
                totalUnidadesProbadas: tested.length,
                totalUnidadesLiberadas: released.length,
                familias: familias.length,
                familiasCubiertas: familias.filter(function(f) { return f.coberturaPct != null && f.coberturaPct >= 100; }).length,
                familiasCriticas: familias.filter(function(f) { return f.criticidad === 'critical'; }).length,
                cumplimientoSemanalPct: totalWeekItems ? Math.round(totalWeekDone / totalWeekItems * 100) : 0
            },
            unidades: {
                totalProbadas: tested.length,
                totalLiberadas: released.length,
                probadasPorProposito: tally(tested, function(t) { return t.purpose; }),
                probadasPorFuente: tally(tested, function(t) { return t.source; }),
                liberadasPorModelo: tally(released, function(r) { return r.modelo; }),
                liberadasPorRegulacion: tally(released, function(r) { return r.regulacion; }),
                porConfiguracion: porConfiguracion,
                liberadas: released,
                registroProbadas: tested
            },
            planSemanal: planSemanal,
            familias: familias,
            calendario: calendario,
            calendarioVariantes: calendarioVariantes
        };

        var json = JSON.stringify(payload, null, 2);
        var blob = new Blob([json], { type: 'application/json;charset=utf-8;' });
        var a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'kia_emlab_plan_' + localToday() + '.json';
        a.click();
        setTimeout(function() { URL.revokeObjectURL(a.href); }, 1000);
        showToast('Datos del Plan exportados (JSON) — ' + tested.length + ' probadas, ' + released.length + ' liberadas', 'success');
    } catch (e) {
        console.error('tpExportPlanJSON error:', e);
        showToast('Error al exportar: ' + e.message, 'error');
    }
}


// ═══ TESTED TAB ═══
function tpRenderTested(el) {
    var _cs = tpCoverageSummary();
    el.innerHTML = `
    ${_cs.totalNoEmisiones ? `<div class="tp-card" style="border-left:3px solid var(--warn-text);">
        <div style="font-size: var(--fs-sm);color:var(--tp-text);">
            🏷 <strong>${_cs.totalNoEmisiones}</strong> de las ${_cs.totalRegistradas} pruebas registradas
            <strong>no acreditan el REQ de emisiones</strong> y quedan fuera de la cobertura:
            ${Object.keys(_cs.noReqPorProposito || {}).map(k => `${k} (${_cs.noReqPorProposito[k]})`).join(' · ')}.
            <br><span style="color:var(--tp-dim);">Siguen registradas como evidencia — se hicieron.
            Lo que cambia es que ya no bajan el déficit. Qué propósito acredita se decide en
            <button class="tp-btn tp-btn-ghost" style="font-size:var(--fs-xs);padding:var(--space-2xs) var(--space-sm);"
                onclick="tpSwitchTab('tp-rules')">Reglas</button>.</span>
        </div>
    </div>` : ''}
    <div style="display:flex;gap: var(--space-sm);margin-bottom: var(--space-lg);flex-wrap:wrap;">
        <button class="tp-btn ${window._tpTestedMode!=='json'?'tp-btn-primary':'tp-btn-ghost'}" onclick="window._tpTestedMode='manual';tpRender();">✏️ Captura Manual</button>
        <button class="tp-btn ${window._tpTestedMode==='json'?'tp-btn-primary':'tp-btn-ghost'}" onclick="window._tpTestedMode='json';tpRender();">📥 Importar JSON</button>
        <button class="tp-btn tp-btn-ghost" onclick="tpRecoverFromCOP15()" style="border-color:#8b5cf6;color:#8b5cf6;">🔄 Recuperar de COP15</button>
    </div>

    ${window._tpTestedMode !== 'json' ? `
    <div class="tp-card">
        <div class="tp-card-title"><span>✏️ Registrar Vehículo Probado</span></div>
        <div style="display:flex;gap: var(--space-md);align-items:flex-start;flex-wrap:wrap;">
            <div style="flex:1;min-width:250px;position:relative;">
                <label style="font-size: var(--fs-xs);color:var(--tp-dim);display:block;margin-bottom: var(--space-2xs);">Config Text (escribe para buscar)</label>
                <input class="tp-input" id="tp-manual-config" placeholder="Ej.: BL7m-27 MODEL-6AT..." oninput="tpShowSuggestions()">
                <div id="tp-suggestions" class="tp-suggestions" style="display:none;"></div>
            </div>
            <div style="width:130px;">
                <label style="font-size: var(--fs-xs);color:var(--tp-dim);display:block;margin-bottom: var(--space-2xs);">Fecha</label>
                <input class="tp-input" type="date" id="tp-manual-date" value="${localToday()}">
            </div>
            <div style="flex:1;min-width:150px;">
                <label style="font-size: var(--fs-xs);color:var(--tp-dim);display:block;margin-bottom: var(--space-2xs);">Nota (VIN, etc.)</label>
                <input class="tp-input" id="tp-manual-note" placeholder="VIN, observaciones...">
            </div>
            <div style="padding-top: var(--space-lg);">
                <button class="tp-btn tp-btn-primary" onclick="tpAddManual()">+ Agregar</button>
            </div>
        </div>
        <div id="tp-manual-msg" style="margin-top: var(--space-sm);font-size: var(--fs-sm);"></div>
    </div>
    ` : `
    <div class="tp-card">
        <div class="tp-card-title"><span>📥 Importar desde JSON (COP15)</span></div>
        <p style="font-size: var(--fs-sm);color:var(--tp-dim);margin-bottom: var(--space-sm);">Pega el JSON exportado de tu herramienta COP15. Se busca el campo <code style="color:var(--tp-amber)">configCode</code> en cada registro.</p>
        <textarea id="tp-json-input" placeholder='Pega aquí el JSON...' style="width:100%;height:100px;background:#161f2e;border:1px solid var(--tp-border);border-radius: var(--radius-lg);padding: var(--space-md);color:var(--tp-text);font-size: var(--fs-sm);font-family:monospace;resize:vertical;"></textarea>
        <div style="margin-top: var(--space-sm);display:flex;gap: var(--space-sm);">
            <button class="tp-btn tp-btn-primary" onclick="tpImportJSON()">Importar</button>
            <button class="tp-btn tp-btn-ghost" onclick="document.getElementById('tp-json-input').value='';">Limpiar</button>
        </div>
        <div id="tp-json-msg" style="margin-top: var(--space-sm);font-size: var(--fs-sm);"></div>
    </div>
    `}

    <div class="tp-card">
        <div class="tp-card-title">
            <span>📋 Registro de Pruebas (${tpState.testedList.length})</span>
            ${tpState.testedList.length > 0 ? `<button class="tp-btn tp-btn-danger" onclick="showConfirm('¿Borrar todos los registros de pruebas?',function(){if(typeof undoPush==='function')undoPush('testplan','Borrar registros de pruebas');tpState.testedList=[];tpSave();tpRender();tpUpdateBadges();showToast('Registros borrados','success',null,undoPop);},{title:'Borrar registros',type:'danger',confirmText:'Borrar todo'})" style="font-size: var(--fs-xs);">🗑 Borrar todo</button>` : ''}
        </div>
        ${tpState.testedList.length === 0 ? `<div style="text-align:center;padding: var(--space-xl);color:var(--tp-dim);"><div style="font-size:24px;margin-bottom: var(--space-sm);">📭</div>No hay vehículos probados registrados<br><small style="color:var(--tp-dim);">Se agregan automáticamente al liberar vehículos en COP15 (Correlation, COP-Emisiones, EO-Emisiones, Investigación)</small><br><button class="tp-btn tp-btn-primary" onclick="window._tpTestedMode='manual';tpRender();" style="margin-top: var(--space-md);">✏️ Agregar Manual</button></div>` : `
        <div style="display:flex;gap: var(--space-sm);margin-bottom: var(--space-sm);flex-wrap:wrap;align-items:flex-end;">
            <div>
                <label style="font-size: var(--fs-xs);color:var(--tp-dim);display:block;">Desde</label>
                <input type="date" class="tp-input" id="tp-tested-from" value="${window._tpTestedFrom||''}" onchange="window._tpTestedFrom=this.value;tpRender();" style="font-size: var(--fs-base);">
            </div>
            <div>
                <label style="font-size: var(--fs-xs);color:var(--tp-dim);display:block;">Hasta</label>
                <input type="date" class="tp-input" id="tp-tested-to" value="${window._tpTestedTo||''}" onchange="window._tpTestedTo=this.value;tpRender();" style="font-size: var(--fs-base);">
            </div>
            <button class="tp-btn tp-btn-ghost" onclick="window._tpTestedFrom='';window._tpTestedTo='';tpRender();" style="font-size: var(--fs-sm);">Limpiar filtro</button>
            <span style="font-size: var(--fs-xs);color:var(--tp-dim);margin-left:auto;">${(() => {
                const from = window._tpTestedFrom || '';
                const to = window._tpTestedTo || '';
                const filtered = tpState.testedList.filter(t => {
                    if (from && t.date < from) return false;
                    if (to && t.date > to) return false;
                    return true;
                });
                return from || to ? filtered.length + ' de ' + tpState.testedList.length + ' mostrados' : '';
            })()}</span>
        </div>
        <div style="max-height:350px;overflow-y:auto;">
            <table class="u-cards tp-table">
                <thead><tr><th>Config</th><th>VIN</th><th>Fecha</th><th>Fuente</th><th>Proposito</th><th></th></tr></thead>
                <tbody>
                    ${tpState.testedList.filter(t => {
                        const from = window._tpTestedFrom || '';
                        const to = window._tpTestedTo || '';
                        if (from && t.date < from) return false;
                        if (to && t.date > to) return false;
                        return true;
                    }).map((t,i) => {
                        const origIdx = tpState.testedList.indexOf(t);
                        // v23: un solo lector, `tpTestedVin` — prefiere el campo `vin`
                        // (que las filas nuevas ya traen) y solo cae al texto de la nota
                        // para las viejas. Antes había DOS regex distintas conviviendo.
                        const vin = tpTestedVin(t);
                        return `
                        <tr>
                            <td style="max-width:260px;">${tpConfigBadges({desc:t.configText},{fontSize:'var(--fs-sm)'})}</td>
                            <td style="font-family:monospace;font-size: var(--fs-sm);font-weight:700;color:var(--tp-amber);white-space:nowrap;letter-spacing:0.3px;">${vin || '—'}</td>
                            <td style="font-size: var(--fs-xs);white-space:nowrap;">${t.date}</td>
                            <td><span class="tp-badge" style="background:${tpTestedIsDeclared(t)?'rgba(245,158,11,0.15);color:var(--tp-amber)':t.source==='cop15-release'?'rgba(139,92,246,0.15);color:#8b5cf6':'rgba(6,182,212,0.15);color:#06b6d4'};border:1px solid currentColor;font-size: var(--fs-xs);" title="${tpTestedIsDeclared(t)?'Declarada a mano en el plan — sin vehículo liberado que la respalde':'Evidencia registrada'}">${tpTestedIsDeclared(t)?'✋ declarada':t.source}</span></td>
                            <td style="font-size: var(--fs-xs)">${t.purpose||'—'}</td>
                            <td><button onclick="tpState.testedList.splice(${origIdx},1);tpSave();tpRender();tpUpdateBadges();" style="background:none;border:none;color:var(--tp-red);cursor:pointer;font-size:14px;">×</button></td>
                        </tr>`;
                    }).join('')}
                </tbody>
            </table>
        </div>
        `}
    </div>
    `;
}

function tpShowSuggestions() {
    const input = document.getElementById('tp-manual-config');
    const box = document.getElementById('tp-suggestions');
    const val = input.value.toLowerCase();
    if (val.length < 3) { box.style.display = 'none'; return; }

    const matches = tpState.planData.filter(c => c.desc.toLowerCase().includes(val)).slice(0, 6);
    if (matches.length === 0) { box.style.display = 'none'; return; }

    box.style.display = 'block';
    box.innerHTML = matches.map(m => `
        <div class="tp-suggestion" onclick="document.getElementById('tp-manual-config').value='${m.desc}';document.getElementById('tp-suggestions').style.display='none';">
            <span style="color:var(--tp-amber)">${m.desc}</span>
            <span style="color:var(--tp-dim);font-size: var(--fs-xs);margin-left: var(--space-sm);">[${m.id}]</span>
        </div>
    `).join('');
}

function tpAddManual() {
    const configText = document.getElementById('tp-manual-config').value.trim();
    const date = document.getElementById('tp-manual-date').value;
    const note = document.getElementById('tp-manual-note').value.trim();
    const msg = document.getElementById('tp-manual-msg');

    if (!configText) { msg.innerHTML = '<span style="color:var(--tp-red)">❌ Escribe una configuración</span>'; return; }

    tpState.testedList.push({ configText, date, note, source:'manual', purpose:'Manual' });
    tpSave();
    document.getElementById('tp-manual-config').value = '';
    document.getElementById('tp-manual-note').value = '';
    msg.innerHTML = `<span style="color:var(--tp-green)">✅ ${configText.substring(0,40)}... registrado</span>`;
    tpRender();
    tpUpdateBadges();
}

function tpImportJSON() {
    const raw = document.getElementById('tp-json-input').value.trim();
    const msg = document.getElementById('tp-json-msg');
    try {
        const data = JSON.parse(raw);
        const records = Array.isArray(data) ? data : data.vehicles || [data];
        let added = 0;
        records.forEach(r => {
            const configText = r.configCode || r.codigo_config_text || r.configText || '';
            const purpose = r.purpose || '';
            if (configText && TP_PURPOSES_VALID.includes(purpose)) {
                const tsImp = r.archivedAt || r.registeredAt;
                tpState.testedList.push({ configText, date: tsImp ? localDateStr(new Date(tsImp)) : localToday(), note: `VIN: ${r.vin||'?'}`, source:'json-import', purpose });
                added++;
            }
        });
        tpSave();
        msg.innerHTML = `<span style="color:var(--tp-green)">✅ ${added} registros importados (solo propósitos válidos: Correlación, COP-Emisiones, EO-Emisiones, Investigación)</span>`;
        tpRender();
        tpUpdateBadges();
    } catch(e) {
        msg.innerHTML = `<span style="color:var(--tp-red)">❌ JSON inválido: ${e.message}</span>`;
    }
}


// ── Recover tested vehicles from COP15 history (archived vehicles) ──
function tpRecoverFromCOP15() {
    if (typeof db === 'undefined' || !db.vehicles || db.vehicles.length === 0) {
        showToast('No hay vehículos en COP15', 'error');
        return;
    }

    // Get all archived (released) vehicles with valid purpose and configCode
    var archived = db.vehicles.filter(function(v) {
        return v.status === 'archived' && v.configCode && v.configCode !== 'MANUAL' &&
            TP_PURPOSES_VALID.includes(v.purpose);
    });

    if (archived.length === 0) {
        showToast('No hay vehículos liberados con propósito válido en COP15', 'info');
        return;
    }

    // v23: la identidad sale de `tpTestedVin`/`tpTestedVehicleId`, no de una regex
    // propia. Las filas nuevas traen `vin` y `vehicleId` como campos.
    var existingVINs = {}, existingIds = {};
    (tpState.testedList || []).forEach(function(t) {
        var v = tpTestedVin(t); if (v) existingVINs[v] = true;
        var id = tpTestedVehicleId(t); if (id != null) existingIds[id] = true;
    });

    // Also check by configText+date as secondary dedup
    var existingKeys = {};
    (tpState.testedList || []).forEach(function(t) {
        existingKeys[t.configText + '|' + (t.date || '')] = true;
    });

    var added = 0, skipped = 0;
    if (!tpState.testedList) tpState.testedList = [];

    archived.forEach(function(v) {
        // Ya registrado: por id del vehículo (fuerte) o por VIN (filas viejas).
        if (existingIds[v.id] || existingVINs[v.vin]) { skipped++; return; }

        var tsArch = v.archivedAt || v.registeredAt;
        var date = tsArch ? localDateStr(new Date(tsArch)) : localToday();
        var key = v.configCode + '|' + date;

        // Also skip if same configText+date already exists (unlikely but safe)
        if (existingKeys[key] && existingVINs[v.vin]) { skipped++; return; }

        tpState.testedList.push({
            configText: v.configCode,
            date: date,
            vin: v.vin || '',
            vehicleId: v.id,
            note: 'VIN: ' + v.vin + ' — Recuperado de COP15',
            source: 'cop15-recovery',
            purpose: v.purpose
        });
        existingVINs[v.vin] = true;
        existingIds[v.id] = true;
        existingKeys[key] = true;
        added++;
    });

    if (added > 0) {
        tpSave();
        tpRender();
        tpUpdateBadges();
    }

    var msg = added + ' vehículos recuperados de COP15';
    if (skipped > 0) msg += ', ' + skipped + ' duplicados omitidos';
    showToast(msg, added > 0 ? 'success' : 'info');
}

// ═══ RULES TAB ═══
function tpRenderRules(el) {
    const regions = ['*','AUSTRALIA','BRAZIL','CANADA','EUROPE','GENERAL','MEXICO','MIDDLE EAST','RUSSIA','USA'];
    const regulations = ['*','120V','220V','BRAZIL L8','EURO-2','EURO-3','EURO-4','EURO-5','EURO-6C','PRE-EURO 7','SULEV 30'];
    const w = tpState.weights;
    const wTotal = w.volume + w.compliance + (w.region||0) + w.newConfig + w.urgency;
    const rp = tpState.regionPriority || {};

    // v16.2: cuántas configs resuelve cada regla (matching normalizado) — y cuáles no
    // encontraron una regla específica (cayeron en la comodín o en el default 1/1000).
    const _tpRuleUsage = {};
    const _tpNoSpecificRule = [];
    tpState.planData.forEach(function(c) {
        var rr = tpGetRule(c);
        _tpRuleUsage[rr.label] = (_tpRuleUsage[rr.label] || 0) + 1;
        if (!c.paused && rr._matchType === 'sin-regla') _tpNoSpecificRule.push(c); // [2.36.0] no cuentan
    });

    // [v23.1] Qué propósitos acreditan el REQ de emisiones. Vive JUNTO a las reglas de
    // ratio porque las dos deciden lo mismo: el denominador y el numerador de la
    // cobertura. Ver `tpTestedCountsForReq` (testplan.js) — LA definición.
    const _rq = tpReqPurposes();
    const _rqNo = tpNoReqBreakdown();
    // [v24] Las cuatro tarjetas de Reglas son uiCard plegables con su dato clave en el
    // encabezado: era la pantalla con más controles de la app (>110), todo abierto a la vez.
    const _rqOn = TP_PURPOSES_VALID.filter(function(pp) { return _rq[pp] !== false; }).length;
    const _rqBody = `
            <p style="font-size: var(--fs-xs);color:var(--tp-dim);margin-bottom: var(--space-sm);">
                Una prueba de <strong>OBD II no es una prueba de emisiones</strong>: se hace, se
                registra y se ve en el historial, pero no baja el déficit ni sube la cobertura.
                Desmarcar un propósito lo saca del conteo; la evidencia no se pierde ni se borra,
                así que volver a marcarlo devuelve los números exactos de antes.
            </p>
            <div style="display:flex;flex-wrap:wrap;gap: var(--space-sm);">
                ${TP_PURPOSES_VALID.map(function(pp) {
                    var on = _rq[pp] !== false;
                    var n = _rqNo.byPurpose[pp] || 0;
                    return '<label class="u-hit" style="display:flex;align-items:center;gap:var(--space-sm);'
                         + 'flex:1 1 200px;cursor:pointer;padding:var(--space-sm) var(--space-md);'
                         + 'border:1px solid ' + (on ? 'var(--tp-border)' : 'var(--warn-text)') + ';'
                         + 'border-radius:var(--radius-lg);background:' + (on ? 'var(--surface)' : 'var(--warn-bg)') + ';">'
                         + '<input type="checkbox" ' + (on ? 'checked' : '')
                         + ' onchange="tpSetReqPurpose(\'' + pp + '\', this.checked)">'
                         + '<span style="font-size:var(--fs-sm);color:var(--tp-text);font-weight:700;">' + uiLabel('purpose', pp) + '</span>'
                         + (n ? '<span style="margin-left:auto;font-size:var(--fs-2xs);color:var(--tp-dim);">'
                                + n + ' fuera</span>' : '')
                         + '</label>';
                }).join('')}
            </div>
            ${_rqNo.total ? `<p style="font-size: var(--fs-xs);color:var(--tp-dim);margin-top: var(--space-sm);">
                Hoy quedan <strong>${_rqNo.total}</strong> pruebas registradas fuera del REQ.
            </p>` : ''}`;
    const _rqHTML = uiCard({ id: 'tp-rules-req', icon: '🏷', title: 'Qué acredita el REQ de emisiones', accent: 'testplan',
        help: 'tp-reqpurpose-help', body: _rqBody, defaultOpen: false,
        count: { label: _rqOn + ' de ' + TP_PURPOSES_VALID.length + ' cuentan' } });

    const _ratioActions = `<div style="display:flex;gap: var(--space-sm);">
                    <button class="tp-btn tp-btn-primary" onclick="tpAddRule()">+ Nueva</button>
                    <button class="tp-btn tp-btn-ghost" onclick="showConfirm('¿Restaurar las reglas del laboratorio? Se reemplazan las de esta lista.',function(){tpState.rules=tpDefaultRules();tpSave();tpRender();if(typeof auditLog==='function')auditLog('testplan','reglas_restauradas',{type:'config',label:'Reglas de ratio'},'Reglas del laboratorio restauradas');},{title:'Restaurar reglas',type:'warning',confirmText:'Restaurar'})">↺ Restaurar</button>
                </div>`;
    const _ratioBody = `<p style="font-size: var(--fs-xs);color:var(--tp-dim);margin-bottom: var(--space-sm);"><strong>Solo cuenta para el plan lo que tiene regla aquí</strong>: cuántas pruebas por cada N unidades. Una configuración sin regla no exige pruebas, no entra a la cobertura ni al generador. La regla de región + norma gana sobre la de región con "Todas". Para dejar fuera una familia aunque su norma tenga regla, apágala en Plan → Familias.</p>
            <div>
                <table class="u-cards tp-table">
                    <thead><tr><th>Región</th><th>Regulación</th><th>Ratio</th><th>Por</th><th>Nombre</th><th title="Configs vigentes cuyo REQ usa esta regla">Aplica a</th><th></th></tr></thead>
                    <tbody>
                        ${tpState.rules.map((r,i) => `
                            <tr>
                                <td><select class="tp-select" style="width:100%;font-size: var(--fs-base);" onchange="tpState.rules[${i}].region=this.value;tpSave();">${regions.map(o=>`<option value="${o}" ${r.region===o?'selected':''}>${uiLabel('region', o)}</option>`).join('')}</select></td>
                                <td><select class="tp-select" style="width:100%;font-size: var(--fs-base);" onchange="tpState.rules[${i}].regulation=this.value;tpSave();">${regulations.map(o=>`<option value="${o}" ${r.regulation===o?'selected':''}>${uiLabel('region', o)}</option>`).join('')}</select></td>
                                <td><input class="tp-input" type="number" data-num="step" inputmode="numeric" min="0" value="${r.ratio}" style="text-align:center;" onchange="tpState.rules[${i}].ratio=+this.value;tpSave();"></td>
                                <td><input class="tp-input" type="number" data-num="step" inputmode="numeric" min="100" step="100" value="${r.per}" style="text-align:center;" onchange="tpState.rules[${i}].per=+this.value;tpSave();"></td>
                                <td><input class="tp-input" value="${r.label}" style="font-size: var(--fs-base);" onchange="tpState.rules[${i}].label=this.value;tpSave();"></td>
                                <td style="text-align:center;font-size: var(--fs-xs);font-family:monospace;color:var(--tp-dim);">${_tpRuleUsage[r.label] || 0}</td>
                                <td><button type="button" onclick="tpDeleteRatioRule(${i})" aria-label="Eliminar regla" style="background:none;border:none;color:var(--tp-red);cursor:pointer;font-size:14px;min-width:32px;min-height:32px;">×</button></td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>
            ${_tpNoSpecificRule.length > 0 ? `
            <details style="margin-top: var(--space-sm);">
                <summary style="cursor:pointer;font-size: var(--fs-sm);color:var(--tp-amber);font-weight:700;">⚠ ${_tpNoSpecificRule.length} configuración(es) sin regla — NO cuentan para el plan</summary>
                <p style="font-size: var(--fs-xs);color:var(--tp-dim);margin: var(--space-sm) 0;">Si alguna sí debe contar, agrégale su regla. Agrupadas por región y norma:</p>
                <div style="max-height:220px;overflow-y:auto;font-size: var(--fs-sm);">
                    ${_tpNoRuleGroups(_tpNoSpecificRule).map(g => `<div style="display:flex;align-items:center;gap: var(--space-sm);padding: var(--space-2xs) 0;border-bottom:1px solid var(--tp-border);">
                        <span style="flex:1;min-width:0;"><strong>${escapeHtml(uiLabel('region', g.rgn))} / ${escapeHtml(g.reg || '—')}</strong>
                        <span style="color:var(--tp-dim);"> · ${g.n} config(s) · ${g.vol.toLocaleString('es-MX')} unidades</span></span>
                        <button class="tp-btn tp-btn-ghost" style="font-size: var(--fs-sm);" onclick="tpAddRule('${escapeHtml(g.rgn).replace(/'/g, "\\'")}','${escapeHtml(g.reg).replace(/'/g, "\\'")}')">+ Regla</button>
                    </div>`).join('')}
                </div>
            </details>` : ''}
            ${_tpExcludedFamiliesHTML()}
        `;
    const _spBody = `<p style="font-size: var(--fs-xs);color:var(--tp-dim);margin-bottom: var(--space-md);">Propósito precargado en Alta según la región de la config (regla corporativa: COP solo para Europa; el resto son auditorías internas). El técnico siempre puede cambiarlo en Alta.</p>
                ${[['EUROPE','🇪🇺 Europa'],['*','🌐 Resto de regiones']].map(([key,label]) => `
                    <div style="display:flex;justify-content:space-between;align-items:center;gap: var(--space-sm);margin-bottom: var(--space-sm);">
                        <span style="font-size: var(--fs-sm);font-weight:600;">${label}</span>
                        <select class="tp-select" data-chips style="font-size: var(--fs-base);" onchange="tpSetStartPurpose('${key}', this.value)">
                            ${TP_PURPOSES_VALID.map(p => `<option value="${p}" ${(tpState.startPurposeByRegion&&tpState.startPurposeByRegion[key])===p?'selected':''}>${uiLabel('purpose', p)}</option>`).join('')}
                        </select>
                    </div>
                `).join('')}
            `;
    const _prActions = `<button class="tp-btn tp-btn-primary" onclick="tpSaveRulePreset()" style="font-size: var(--fs-sm);">+ Guardar Actual</button>`;
    const _prBody = `<p style="font-size: var(--fs-xs);color:var(--tp-dim);margin-bottom: var(--space-sm);">Guarda hasta 5 combinaciones de reglas+pesos para cargar rápidamente.</p>
                ${(tpState.rulePresets||[]).length === 0 ? '<div style="text-align:center;padding: var(--space-lg);color:var(--tp-dim);font-size: var(--fs-sm);">No hay plantillas guardadas.</div>' :
                (tpState.rulePresets||[]).map((p,i) => `
                    <div style="display:flex;justify-content:space-between;align-items:center;padding: var(--space-sm);margin-bottom: var(--space-xs);border:1px solid var(--tp-border);border-radius: var(--radius-lg);background:var(--tp-card);">
                        <div>
                            <div style="font-size:12px;font-weight:700;color:var(--tp-text);">${p.name}</div>
                            <div style="font-size: var(--fs-xs);color:var(--tp-dim);">${p.rules.length} reglas · ${new Date(p.created).toLocaleDateString('es-MX')}</div>
                        </div>
                        <div style="display:flex;gap: var(--space-xs);">
                            <button class="tp-btn tp-btn-primary" onclick="tpLoadRulePreset(${i})" style="font-size: var(--fs-sm);">Cargar</button>
                            <button class="tp-btn tp-btn-ghost" onclick="tpDeleteRulePreset(${i})" style="font-size: var(--fs-sm);color:var(--tp-red);">🗑</button>
                        </div>
                    </div>
                `).join('')}
            `;

    // [3.13.0] De dónde sale el REQ de las familias de CoP de corporativo.
    const _crOn = tpCopReqModeOn();
    const _crSum = _crOn ? tpCopReqSummary() : null;
    const _crRules = (typeof COP_HQ_RULES !== 'undefined') ? COP_HQ_RULES : [];
    const _crBody = `
            <p style="font-size: var(--fs-xs);color:var(--tp-dim);margin-bottom: var(--space-sm);">
                Para estas normas el Plan pide lo que le falta a cada familia en el <strong>año calendario</strong>
                (todos los años modelo juntos), el mismo número del estatus CoP de corporativo: REQ del año
                menos ensayos que cuentan, en curso y declaradas. Así no propone un año modelo nuevo de una
                familia que ya está cumplida. El resto del catálogo sigue con las reglas de abajo.
            </p>
            <label class="u-hit" style="display:flex;align-items:center;gap:var(--space-sm);cursor:pointer;margin-bottom: var(--space-sm);">
                <input type="checkbox" id="tp-copreq-mode" ${_crOn ? 'checked' : ''} onchange="tpSetCopReqMode(this.checked)">
                <span style="font-size:var(--fs-sm);font-weight:700;color:var(--tp-text);">Usar el REQ de corporativo (año calendario)</span>
            </label>
            <div style="display:flex;flex-direction:column;gap: var(--space-xs);">
                ${_crRules.map(function(r) {
                    return '<div style="font-size:var(--fs-sm);color:var(--tp-text);"><strong>' + escapeHtml(r.label) + '</strong> — ' +
                           escapeHtml(typeof copYearRuleText === 'function' ? copYearRuleText(r.rule) : r.rule) + '</div>';
                }).join('')}
            </div>
            ${_crSum ? `<p style="font-size: var(--fs-xs);color:var(--tp-dim);margin-top: var(--space-sm);">
                ${_crSum.year}: <strong>${_crSum.families}</strong> familias, REQ <strong>${_crSum.req}</strong>,
                faltan <strong>${_crSum.pending}</strong> (${_crSum.configs} configuraciones del plan).</p>` :
              (_crOn ? '' : `<p style="font-size: var(--fs-xs);color:var(--warn-text);margin-top: var(--space-sm);">Apagado: estas normas cuentan con las reglas de ratio, por configuración.</p>`)}`;
    const _crHTML = uiCard({ id: 'tp-rules-copreq', icon: '🏁', title: 'CoP de corporativo', accent: 'testplan',
        help: 'tp-copreq-help', body: _crBody, defaultOpen: false,
        count: { label: _crOn ? (_crSum ? 'faltan ' + _crSum.pending : 'encendido') : 'apagado', tone: _crOn ? 'ok' : 'warn' } });

    el.innerHTML = `
    <div style="display:grid;grid-template-columns:1fr;gap: var(--space-lg);">
        ${_crHTML}
        ${_rqHTML}
        ${uiCard({ id: 'tp-rules-ratio', icon: '⚙️', title: 'Reglas de ratio', accent: 'testplan', help: 'tp-ratio-help',
            count: { label: tpState.rules.length + ' reglas' + (_tpNoSpecificRule.length ? ' · ' + _tpNoSpecificRule.length + ' no cuentan' : ''), tone: _tpNoSpecificRule.length ? 'warn' : 'ok' },
            actions: _ratioActions, body: _ratioBody })}
        <div>
            ${tpBuildPriorityKnobsHTML()}
            ${uiCard({ id: 'tp-rules-startpurpose', icon: '🎯', title: 'Propósito al iniciar prueba desde el plan', accent: 'testplan',
                help: 'tp-purpose-region-help', defaultOpen: false, body: _spBody,
                count: { label: 'Europa: ' + uiLabel('purpose', (tpState.startPurposeByRegion || {}).EUROPE || 'COP-Emisiones') } })}
            ${uiCard({ id: 'tp-rules-presets', icon: '💾', title: 'Plantillas de reglas', accent: 'testplan', defaultOpen: false,
                count: { label: (tpState.rulePresets || []).length + ' de 5' }, actions: _prActions, body: _prBody })}
        </div>
    </div>
    `;
    // [3.26.0] La tabla de prioridad se arrastra: conectar sus tableros.
    tpScoreUiWire();
}

// [2.36.0] Una regla nueva nace con ratio 0 (no cuenta) hasta que se escriba el suyo: con
// "Todas / Todas" y ratio 1 contaba TODO el plan en cuanto se tocaba "+ Nueva".
function tpAddRule(region, regulation) {
    const maxId = Math.max(0, ...tpState.rules.map(r => r.id)) + 1;
    const rgn = region || '*', reg = regulation || '*';
    tpState.rules.push({id:maxId, region:rgn, regulation:reg, ratio: region ? 1 : 0, per: region ? 10000 : 1000,
                        label: region ? (rgn + ' / ' + reg) : 'Nueva regla — elige región, norma y ratio'});
    tpSave();
    if (typeof auditLog === 'function') auditLog('testplan', 'regla_agregada', { type: 'config', label: rgn + ' / ' + reg }, 'Regla de ratio nueva');
    tpRender();
}

/** [2.36.0] Configuraciones sin regla agrupadas por región y norma (para Reglas). PURA. */
function _tpNoRuleGroups(cfgs) {
    const by = {};
    (cfgs || []).forEach(function(c) {
        const k = (c.rgn || '') + '|' + (c.reg || '');
        const g = by[k] || (by[k] = { rgn: c.rgn || '', reg: c.reg || '', n: 0, vol: 0 });
        g.n++; g.vol += (Number(c.total) || 0) + (Number(c.hist) || 0);
    });
    return Object.keys(by).map(function(k) { return by[k]; }).sort(function(a, b) { return b.vol - a.vol || b.n - a.n; });
}

/** [2.36.0] Las familias fuera del conteo, con su motivo y el botón para regresarlas. */
function _tpExcludedFamiliesHTML() {
    const ex = tpState.reqFamilies || {};
    const keys = Object.keys(ex).filter(function(k) { return ex[k] && ex[k].excluded; });
    if (!keys.length) return '';
    return '<div style="margin-top: var(--space-md);padding: var(--space-sm) var(--space-md);border:1px dashed var(--tp-border);border-radius: var(--radius-lg);">' +
        '<div style="font-size: var(--fs-sm);font-weight:700;margin-bottom: var(--space-xs);">🚫 ' + keys.length + ' familia(s) fuera del conteo</div>' +
        keys.map(function(k) {
            const e = ex[k], cfg = (tpState.planData || []).find(function(c) { return tpFamilyKeyForCfg(c) === k; });
            const name = cfg ? tpFamilyShortLabel(cfg) : k.split('|').filter(function(x) { return x && x !== '0'; }).join(' ');
            return '<div style="display:flex;align-items:center;gap: var(--space-sm);padding: var(--space-2xs) 0;border-top:1px solid var(--tp-border);font-size: var(--fs-sm);">' +
                '<span style="flex:1;min-width:0;"><strong>' + escapeHtml(name) + '</strong><br><span style="color:var(--tp-dim);font-size: var(--fs-xs);">' +
                escapeHtml(e.reason || '') + (e.by ? ' · ' + escapeHtml(e.by) : '') + (e.at ? ' · ' + escapeHtml(String(e.at).slice(0, 10)) : '') + '</span></span>' +
                '<button class="tp-btn tp-btn-ghost" style="font-size: var(--fs-sm);" onclick="tpSetFamilyReqCount(\'' + escapeHtml(k).replace(/'/g, "\\'") + '\', true)">↩ Que cuente</button></div>';
        }).join('') + '</div>';
}

function tpSaveRulePreset() {
    if (!tpState.rulePresets) tpState.rulePresets = [];
    if (tpState.rulePresets.length >= 5) { showToast('Máximo 5 plantillas. Elimina una primero.', 'warning'); return; }
    var _sug = 'Reglas ' + new Date().toLocaleDateString('es-MX', { day: 'numeric', month: 'short' });
    uiPrompt({ title: '💾 Guardar plantilla', label: 'Nombre de la plantilla', value: _sug, required: true, confirmText: 'Guardar' })
    .then(function(name) { if (name) _tpSaveRulePresetNamed(name); });
}

function _tpSaveRulePresetNamed(name) {
    tpState.rulePresets.push({
        id: Date.now(),
        name: name,
        rules: JSON.parse(JSON.stringify(tpState.rules)),
        weights: JSON.parse(JSON.stringify(tpState.weights)),
        regionPriority: JSON.parse(JSON.stringify(tpState.regionPriority || {})),
        scoreTable: JSON.parse(JSON.stringify(tpScoreTable())),   // [3.26.0]
        created: new Date().toISOString()
    });
    tpSave(); tpRender();
    auditLog('tp', 'rule_saved', {type:'rule', label:name}, 'Plantilla de reglas guardada');
    showToast('Plantilla "' + name + '" guardada', 'success');
}

function tpLoadRulePreset(idx) {
    if (!tpState.rulePresets || !tpState.rulePresets[idx]) return;
    showConfirmDialog({ title: '⚠️ Cargar plantilla', message: '¿Cargar plantilla "' + tpState.rulePresets[idx].name + '"? Esto reemplazará las reglas actuales.', type: 'warning', confirmText: 'Cargar', cancelText: 'Cancelar' }).then(function(ok) {
        if (!ok) return;
        var preset = tpState.rulePresets[idx];
        tpState.rules = JSON.parse(JSON.stringify(preset.rules));
        tpState.weights = JSON.parse(JSON.stringify(preset.weights));
        if (preset.regionPriority) tpState.regionPriority = JSON.parse(JSON.stringify(preset.regionPriority));
        // [3.26.0] La tabla de prioridad viaja con la plantilla (sellada ahora, para que gane en el sync).
        if (preset.scoreTable) {
            tpState.scoreTable = Object.assign(JSON.parse(JSON.stringify(preset.scoreTable)), { updatedAt: new Date().toISOString(),
                by: (typeof authState !== 'undefined' && authState.currentUser && authState.currentUser.name) || '' });
            _tpScoreDraft = null;
        }
        tpSave(); tpRender(); tpInvalidateCache();
        showToast('Plantilla "' + preset.name + '" cargada', 'success');
    });
}

function tpDeleteRulePreset(idx) {
    if (!tpState.rulePresets || !tpState.rulePresets[idx]) return;
    showConfirmDialog({ title: '⚠️ Eliminar plantilla', message: '¿Eliminar plantilla "' + tpState.rulePresets[idx].name + '"?', type: 'danger', confirmText: 'Eliminar', cancelText: 'Cancelar' }).then(function(ok) {
        if (!ok) return;
        undoableAction('testplan', 'Plantilla eliminada', function() {
            tpState.rulePresets.splice(idx, 1);
            tpSave(); tpRender();
        });
    });
}


// ═══════════════════════════════════════════════════════════════════════════════
// [v20] MODELO DE DÍAS — derivado del soak REAL, no de un supuesto
//
// Hasta v18.6 esto eran pares de días CONSECUTIVOS a fuego, con el comentario
// "min 12h soak". Pero el soak por defecto de la app es de 24 h y ofrece 36
// (index.html, #soak_timer_hours), y el flujo real del laboratorio son 8 etapas
// (CASCADE_STAGES), no 2. Por eso los días que daba el plan no coincidían con la
// realidad y cada semana generaba arrastre estructural.
//
// Ahora el hueco se DERIVA de las horas de reposo de cada configuración. Con
// 24 h el par sigue siendo de días consecutivos (o sea: con los defaults la
// salida es idéntica a la de antes); con 36 h la prueba se va dos días después y
// la capacidad de la semana baja de forma honesta en vez de prometer pruebas que
// no caben.
// ═══════════════════════════════════════════════════════════════════════════════

var TP_DAY_ORDER  = ['dom','lun','mar','mie','jue','vie','sab'];
var TP_DAY_LABELS = {dom:'Domingo',lun:'Lunes',mar:'Martes',mie:'Miércoles',jue:'Jueves',vie:'Viernes',sab:'Sábado'};
// Dos letras: 'M' sola no distingue martes de miércoles en la tira de la tarjeta.
var TP_DAY_SHORT  = {dom:'Do',lun:'Lu',mar:'Ma',mie:'Mi',jue:'Ju',vie:'Vi',sab:'Sa'};
var TP_SOAK_DEFAULT_H = 24;   // el mismo default que el <select> de soak de la app
// [3.41.0] El reposo que ACEPTA el laboratorio (lo confirmó el 23-dic-2026). UN R154 Anexo B6
// §2.7.2 pide de 6 a 36 h; el mínimo de 12 es del laboratorio. TP_SOAK_DEFAULT_H es otra cosa: con
// cuántas horas se PLANEA (el hueco entre el día de preparar y el de probar). Juzgar una prueba con
// 24 h marcaba "No cumple" a un reposo válido de 14 h, y sin máximo daba por bueno uno de 60 h.
var TP_SOAK_MIN_H = 12, TP_SOAK_MAX_H = 36;

/** Estado del soak. Se siembra en 24 h para TODO: no se inventan datos físicos del laboratorio. */
function tpSoakCfg() {
    if (!tpState.soak || typeof tpState.soak !== 'object') tpState.soak = {};
    var s = tpState.soak;
    if (typeof s.defaultHours !== 'number' || !(s.defaultHours > 0)) s.defaultHours = TP_SOAK_DEFAULT_H;
    if (!s.byRegulation || typeof s.byRegulation !== 'object') s.byRegulation = {};
    if (!s.byFamily || typeof s.byFamily !== 'object') s.byFamily = {};
    return s;
}

/**
 * LA definición de cuánto reposa una configuración, y de dónde salió ese número.
 * Orden: override por familia → default por norma → default del laboratorio.
 * Devuelve {hours, source, label} — la procedencia se muestra en pantalla, igual
 * que `ruleInfo._matchType` en tpGetRule: el usuario tiene que poder ver si el
 * número es suyo o es el default.
 */
function tpSoakHoursFor(cfg) {
    var s = tpSoakCfg();
    if (cfg) {
        var fk = (typeof tpFamilyKeyForCfg === 'function') ? tpFamilyKeyForCfg(cfg) : null;
        if (fk && typeof s.byFamily[fk] === 'number' && s.byFamily[fk] > 0) {
            return { hours: s.byFamily[fk], source: 'familia', label: 'definido para esta familia' };
        }
        var reg = cfg.reg || cfg['EMISSION REGULATION'];
        if (reg && typeof s.byRegulation[reg] === 'number' && s.byRegulation[reg] > 0) {
            return { hours: s.byRegulation[reg], source: 'regulacion', label: 'definido para ' + reg };
        }
    }
    return { hours: s.defaultHours, source: 'laboratorio', label: 'regla general del laboratorio' };
}

/** Días de calendario que hay entre preacondicionar y probar, dadas N horas de reposo. */
function tpSoakGapDays(hours) {
    var h = parseFloat(hours);
    if (!isFinite(h) || h <= 0) h = TP_SOAK_DEFAULT_H;
    return Math.max(1, Math.ceil(h / 24));
}

/**
 * Pares (preacon → prueba) posibles en la semana para un soak dado.
 *
 * Reemplaza al motor viejo, que exigía días CONSECUTIVOS (dayOrder[i+1]) y por eso
 * perdía cualquier par no contiguo. Aquí solo se exige que el día de preacon y el
 * de prueba sean laborables: los días intermedios el vehículo reposa solo, no hace
 * falta que haya nadie.
 *
 * NO hay opción de "prohibir que repose el fin de semana", a propósito: la semana
 * se modela como un arreglo dom→sáb, así que un día intermedio de fin de semana
 * exigiría preacondicionar antes del sábado y probar después del domingo — los dos
 * extremos del arreglo. Es imposible por construcción, y esos casos ya salen como
 * `spillsNextWeek`. Una perilla que nunca puede hacer nada es peor que no tenerla.
 */
function tpSlotsForSoak(hours, workDays) {
    var wd = workDays || {};
    var gap = tpSoakGapDays(hours);
    var soakH = parseFloat(hours) || TP_SOAK_DEFAULT_H;
    var slots = [];
    for (var i = 0; i < TP_DAY_ORDER.length; i++) {
        var pre = TP_DAY_ORDER[i];
        if (!wd[pre]) continue;
        var j = i + gap;
        var spills = j > TP_DAY_ORDER.length - 1;
        var test = spills ? null : TP_DAY_ORDER[j];
        if (spills) {
            // El día de prueba cae en la semana siguiente. No cuenta para la capacidad,
            // pero se DECLARA: ese día sí sirve para preparar la semana que entra.
            slots.push({ precon: pre, test: null, preconLabel: TP_DAY_LABELS[pre], testLabel: null,
                         soakHours: soakH, gapDays: gap, spanDays: TP_DAY_ORDER.slice(i),
                         spillsNextWeek: true, key: pre + '>+' });
            continue;
        }
        if (!wd[test]) continue;
        slots.push({ precon: pre, test: test, preconLabel: TP_DAY_LABELS[pre], testLabel: TP_DAY_LABELS[test],
                     soakHours: soakH, gapDays: gap, spanDays: TP_DAY_ORDER.slice(i, j + 1),
                     spillsNextWeek: false, key: pre + '>' + test });
    }
    return slots;
}

/**
 * Compatibilidad: la firma vieja, ahora sobre el motor nuevo con el soak default.
 * Así tpAssignSlotForItem, tpBuildSchedulePreview y tpRecoveryWeeks siguen sin
 * tocarse, y el mes/Simulador/Recuperación heredan el modelo nuevo gratis.
 * Los pares que se derraman a la semana siguiente NO se devuelven aquí: los
 * llamadores viejos cuentan `.length` como capacidad.
 */
function tpBuildTestSlots(workDays) {
    return tpSlotsForSoak(tpSoakCfg().defaultHours, workDays || {})
        .filter(function(s) { return !s.spillsNextWeek; });
}

// v16.4 — LA definición única de "cuántas pruebas caben en una semana".
// La capacidad física son los pares preacon→prueba disponibles por los vehículos que caben
// en cada par; el campo de capacidad del formulario NO puede pasarse de aquí. Antes eran dos
// números sin relación (el campo arrancaba en 8, los pares eran 4), y planear el doble de lo
// que cabe generaba carryover garantizado cada semana aunque todo saliera perfecto.
// v20: se le AGREGAN campos (soakHours/soakSource/spill), nunca se le quitan — la leen
// tpSelectWeeklyItems, el planificador y Recuperación. Con el soak default de 24 h el
// resultado es idéntico al de v16.4.
function tpWeekCapacity(workDays) {
    var soak = tpSoakCfg();
    var todos = tpSlotsForSoak(soak.defaultHours, workDays || {});
    var usables = todos.filter(function(s) { return !s.spillsNextWeek; });
    var perSlot = Math.max(1, parseInt(tpState.vehiclesPerSlot, 10) || 1);
    return {
        slots: usables.length, perSlot: perSlot, max: usables.length * perSlot,
        soakHours: soak.defaultHours,
        gapDays: tpSoakGapDays(soak.defaultHours),
        spill: todos.filter(function(s) { return s.spillsNextWeek; }).map(function(s) { return s.precon; })
    };
}

/**
 * [v23] LA definición de cuántas pruebas se planean en una semana.
 *
 * Lo que estaba roto y produjo el "6/40" del issue #126: había TRES nociones de
 * capacidad y el generador semanal usaba la peor de las tres.
 *   · `tpWeekCapacity().max` = pares usables × `vehiclesPerSlot` — el tope FÍSICO.
 *     Con 5 días, 24 h de reposo y 10 vehículos por par son 40.
 *   · `tpState.capacity` (default 8) — la capacidad práctica… que el generador
 *     semanal NO leía jamás. Solo la usaban el presupuesto anual y el simulador.
 *   · El valor del input `#tp-weekly-cap`, que los TRES generadores leían del DOM.
 *     Cuando la pestaña no estaba montada —justo el caso del auto-plan, que corría
 *     3 s después de cargar la app— el elemento no existía, `parseInt` daba NaN,
 *     el `||` caía al tope físico y la semana salía con 40 pruebas.
 *
 * Reglas de ahora en adelante:
 *   · La capacidad es DATO PERSISTIDO (`tpState.capacity`, o el override de la
 *     semana en `weekAvailability[lunes].capacity`), nunca el valor de un input.
 *   · El tope físico solo ACOTA; no es un default. Un 0 no significa "el máximo".
 *   · Ningún generador vuelve a llamar a `document.getElementById`.
 *
 * @param {string|null} weekDate lunes 'YYYY-MM-DD' (para el override de la semana)
 * @param {object} workDays      días de asistencia
 * @returns {{cap:number, practica:number, max:number, slots:number, perSlot:number,
 *            soakHours:number, gapDays:number, spill:string[], acotada:boolean,
 *            source:'semana'|'laboratorio'}}
 */
function tpWeeklyCapacityFor(weekDate, workDays) {
    var fisica = tpWeekCapacity(workDays);
    var practica = null, source = 'laboratorio';
    var av = (tpState.weekAvailability || {})[weekDate];
    if (av && av.capacity !== undefined && av.capacity !== null && av.capacity !== '') {
        var n = parseInt(av.capacity, 10);
        if (!isNaN(n) && n >= 0) { practica = n; source = 'semana'; }
    }
    if (practica === null) {
        var c = parseInt(tpState.capacity, 10);
        practica = (isNaN(c) || c < 0) ? 8 : c;
    }
    var tope = Math.min(fisica.max, TP_WEEK_MAX_TESTS);
    var cap = Math.max(1, Math.min(practica, tope));
    return {
        cap: cap, practica: practica, max: tope, acotada: practica > tope,
        slots: fisica.slots, perSlot: fisica.perSlot, soakHours: fisica.soakHours,
        gapDays: fisica.gapDays, spill: fisica.spill, source: source
    };
}

// ═══════════════════════════════════════════════════════════════════════════════
// [3.28.0] LA SEMANA, DÍA POR DÍA — antes de elegir qué probar
//
// El laboratorio define primero cómo va a ser la semana: qué días se trabaja (o es
// asueto), cuántas pruebas de emisiones y cuántas de correlación hay cada día, y qué
// otras actividades ocupan la celda (quality checks, mantenimiento, proyecto,
// capacitación…). Con eso sale cuántos lugares hay que llenar con la tabla de
// prioridad; la correlación ocupa su lugar pero NO es una configuración del plan, así
// que no acredita REQ ni CoP.
//
// Se guarda en `tpState.weekAvailability[lunes].setup` (viaja con el plan; desde
// 3.28.0 weekAvailability se une por semana — tpWeekAvUnion). Sin setup guardado, la
// semana se DERIVA de los días de asistencia y la capacidad de siempre, así que nada
// cambia hasta que alguien la toque. El asueto se escribe además en `workDays` de la
// semana: así los bloques de la celda lo explican solos ("Día festivo").
// ═══════════════════════════════════════════════════════════════════════════════

/** Actividades de un día que NO son una prueba. Los ids coinciden con los motivos de los bloques. */
var TP_DAY_ACTS = [
    { id: 'qc',       icon: '🔬', label: 'Quality checks' },
    { id: 'mtto',     icon: '🛠️', label: 'Mantenimiento / calibración' },
    { id: 'proyecto', icon: '🗂️', label: 'Proyecto' },
    { id: 'personal', icon: '🎓', label: 'Capacitación' },
    { id: 'otra',     icon: '📝', label: 'Otra' }
];
/** Lo más que se ofrece por día (con más de lo instalado se avisa, no se impide). */
var TP_DAY_MAX_TESTS = 4;
var TP_DAY_MAX_CORR = 2;
/** Días que se muestran siempre en la tira; sábado y domingo solo si se trabajan. */
var TP_WEEK_STRIP_DAYS = ['lun', 'mar', 'mie', 'jue', 'vie'];

function tpDayAct(id) {
    for (var i = 0; i < TP_DAY_ACTS.length; i++) if (TP_DAY_ACTS[i].id === id) return TP_DAY_ACTS[i];
    return null;
}

/** Un día guardado, normalizado. PURA. */
function _tpSetupDayNorm(d) {
    d = d || {};
    var n = function(x, max) { var v = parseInt(x, 10); return isNaN(v) || v < 0 ? 0 : Math.min(v, max); };
    return {
        off: !!d.off, work: d.work === undefined ? undefined : !!d.work,
        tests: n(d.tests, 20), corr: n(d.corr, 20),
        acts: (Array.isArray(d.acts) ? d.acts : []).filter(function(a) { return !!tpDayAct(a); }),
        note: String(d.note || '').slice(0, 120)
    };
}

/**
 * La semana DERIVADA (sin setup guardado): días de asistencia de siempre y la capacidad
 * práctica repartida entre los días en que se puede probar, de izquierda a derecha.
 * PURA. src = {workDays, soakHours, cap}.
 */
function tpWeekSetupDefault(src) {
    var wd = (src && src.workDays) || TP_WORKDAYS_DEFAULT;
    var slots = tpSlotsForSoak((src && src.soakHours) || TP_SOAK_DEFAULT_H, wd).filter(function(s) { return !s.spillsNextWeek; });
    var testDays = slots.map(function(s) { return s.test; });
    var cap = Math.max(0, parseInt(src && src.cap, 10) || 0);
    var days = {};
    TP_DAY_ORDER.forEach(function(d) { days[d] = { off: false, work: !!wd[d], tests: 0, corr: 0, acts: [], note: '' }; });
    for (var i = 0; testDays.length && i < cap; i++) days[testDays[i % testDays.length]].tests++;
    return { days: days, masterId: null, derived: true };
}

/**
 * LA definición de la semana por día. PURA.
 * setup = {days:{dia:{off, work, tests, corr, acts, note}}, masterId}
 * opts  = {soakHours, perSlot}
 * Un día es "de prueba" si existe su par legal: el día de preacondicionar (tantos días
 * antes como pide el reposo) se trabaja y no es asueto. Si no, sus pruebas cuentan 0 y
 * se dice por qué (`why`). Devuelve {days:[…], totals:{tests, corr, slots, off, over},
 * workDays}.
 */
function tpWeekSetupModel(setup, opts) {
    opts = opts || {};
    var soakH = parseFloat(opts.soakHours) || TP_SOAK_DEFAULT_H;
    var perSlot = Math.max(1, parseInt(opts.perSlot, 10) || 1);
    var gap = tpSoakGapDays(soakH);
    var raw = (setup && setup.days) || {};
    var wd = {};
    TP_DAY_ORDER.forEach(function(d) {
        var x = _tpSetupDayNorm(raw[d]);
        var defWork = TP_WORKDAYS_DEFAULT[d];
        wd[d] = !x.off && (x.work === undefined ? defWork : x.work);
    });
    var totals = { tests: 0, corr: 0, slots: 0, off: 0, over: 0 };
    var days = TP_DAY_ORDER.map(function(d, i) {
        var x = _tpSetupDayNorm(raw[d]);
        var pre = i - gap >= 0 ? TP_DAY_ORDER[i - gap] : null;
        var why = '';
        if (x.off) why = 'Asueto';
        else if (!wd[d]) why = 'No se trabaja';
        else if (!pre) why = 'No hay día para preacondicionar antes (reposo ' + soakH + ' h)';
        else if (!wd[pre]) why = 'Su preacondicionamiento sería el ' + TP_DAY_LABELS[pre].toLowerCase() +
                                 (raw[pre] && raw[pre].off ? ' (asueto)' : ' (no se trabaja)');
        var testable = !why;
        var tests = testable ? x.tests : 0, corr = testable ? x.corr : 0;
        var slots = tests + corr;
        if (x.off) totals.off++;
        if (slots > perSlot) totals.over++;
        totals.tests += tests; totals.corr += corr; totals.slots += slots;
        return { key: d, label: TP_DAY_LABELS[d], off: x.off, work: wd[d], testable: testable, why: why,
                 precon: testable ? pre : null, tests: tests, corr: corr, slots: slots,
                 asked: { tests: x.tests, corr: x.corr }, acts: x.acts, note: x.note,
                 over: slots > perSlot, perSlot: perSlot };
    });
    return { days: days, totals: totals, workDays: wd, gap: gap, soakHours: soakH,
             masterId: (setup && setup.masterId) || null };
}

/** La semana de un lunes: la guardada, o la derivada. */
function tpWeekSetupFor(monday) {
    var av = (tpState.weekAvailability || {})[monday] || null;
    if (av && av.setup && av.setup.days) return { setup: av.setup, stored: true };
    var wd = (av && av.workDays) || (window._tpWorkDays && window._tpWeekDate === monday ? window._tpWorkDays : null) || TP_WORKDAYS_DEFAULT;
    var cap = tpWeeklyCapacityFor(monday, wd);
    return { setup: tpWeekSetupDefault({ workDays: wd, soakHours: tpSoakCfg().defaultHours, cap: cap.cap }), stored: false };
}

/** El modelo de un lunes, con el reposo y la capacidad instalada de hoy. */
function tpWeekSetupModelFor(monday) {
    var s = tpWeekSetupFor(monday);
    var m = tpWeekSetupModel(s.setup, { soakHours: tpSoakCfg().defaultHours,
                                         perSlot: Math.max(1, parseInt(tpState.vehiclesPerSlot, 10) || 1) });
    m.stored = s.stored;
    return m;
}

function _tpWeekAvTouch(av) {
    if (!av) return;
    av.updatedAt = new Date().toISOString();
    av.by = (typeof authState !== 'undefined' && authState.currentUser && authState.currentUser.name) || '';
}

/**
 * Cambia UN día de la semana. patch = {off, tests, corr, acts, note, work}. Materializa la
 * semana derivada la primera vez, escribe el asueto en workDays (lo leen los bloques y el
 * tablero) y actualiza los días del plan vigente si todavía es propuesta.
 */
function tpWeekSetupSet(monday, day, patch) {
    if (!monday || TP_DAY_ORDER.indexOf(day) < 0) return false;
    var av = _tpEnsureWeekAv(monday);
    if (!av.setup || !av.setup.days) {
        var base = tpWeekSetupFor(monday).setup;
        av.setup = { days: JSON.parse(JSON.stringify(base.days)), masterId: base.masterId || null };
    }
    var d = av.setup.days[day] = _tpSetupDayNorm(Object.assign({}, av.setup.days[day] || {}, patch || {}));
    if (d.work === undefined) d.work = TP_WORKDAYS_DEFAULT[day];
    _tpWeekSetupSyncWorkDays(monday, av);
    _tpWeekAvTouch(av);
    tpInvalidateCache(); tpBoardInvalidate();
    tpSave();
    return true;
}

/** Datos de la semana entera (vehículo Master de la correlación). */
function tpWeekSetupSetMaster(monday, masterId) {
    var av = _tpEnsureWeekAv(monday);
    if (!av.setup || !av.setup.days) {
        var base = tpWeekSetupFor(monday).setup;
        av.setup = { days: JSON.parse(JSON.stringify(base.days)), masterId: null };
    }
    av.setup.masterId = masterId || null;
    _tpWeekAvTouch(av);
    tpSave();
}

/** Vuelve a la semana derivada (borra lo que se definió día por día). */
function tpWeekSetupReset(monday) {
    var av = (tpState.weekAvailability || {})[monday];
    if (!av || !av.setup) return;
    av.setup = null;
    av.workDays = null;
    _tpWeekAvTouch(av);
    _tpWeekSetupSyncPlan(monday, TP_WORKDAYS_DEFAULT);
    tpInvalidateCache(); tpBoardInvalidate();
    tpSave();
}

/** Copia cómo se definió la semana anterior (días, pruebas, actividades; no las notas). */
function tpWeekSetupCopyPrev(monday) {
    var prev = tpIsoAddDays(monday, -7);
    var src = tpWeekSetupFor(prev);
    var av = _tpEnsureWeekAv(monday);
    var days = JSON.parse(JSON.stringify(src.setup.days));
    Object.keys(days).forEach(function(k) { days[k].note = ''; });
    av.setup = { days: days, masterId: src.setup.masterId || null };
    _tpWeekSetupSyncWorkDays(monday, av);
    _tpWeekAvTouch(av);
    tpInvalidateCache(); tpBoardInvalidate();
    tpSave();
    return src.stored;
}

function _tpWeekSetupSyncWorkDays(monday, av) {
    var m = tpWeekSetupModel(av.setup, { soakHours: tpSoakCfg().defaultHours });
    av.workDays = m.workDays;
    if (window._tpWeekDate === monday) window._tpWorkDays = m.workDays;
    _tpWeekSetupSyncPlan(monday, m.workDays);
}

/** Una propuesta (no aceptada) toma los días nuevos; un plan aceptado no se toca. */
function _tpWeekSetupSyncPlan(monday, workDays) {
    var vig = tpWeekPlanFor(monday);
    if (vig && vig.plan && !vig.accepted) vig.plan.workDays = JSON.parse(JSON.stringify(workDays));
}

/**
 * Reparte las filas de emisiones en los días según cuántas pruebas lleva cada uno. PURA
 * respecto a tpState. Las filas van en el orden recibido (prioridad): la primera al primer
 * día con lugar. Cada una respeta SU reposo (`soakHours`): necesita su día de
 * preacondicionar trabajado. Lo que no cabe queda `unscheduled` y se declara.
 */
function tpAssignWeekDays(items, model) {
    var room = {};
    model.days.forEach(function(d) { room[d.key] = d.tests; });
    items.forEach(function(it) {
        var gap = tpSoakGapDays(it.soakHours || model.soakHours);
        var placed = null;
        for (var i = 0; i < TP_DAY_ORDER.length && !placed; i++) {
            var d = TP_DAY_ORDER[i];
            if (!(room[d] > 0)) continue;
            var pre = i - gap >= 0 ? TP_DAY_ORDER[i - gap] : null;
            if (!pre || !model.workDays[pre]) continue;
            placed = { test: d, precon: pre };
        }
        if (placed) {
            room[placed.test]--;
            it.testDay = placed.test; it.preconDay = placed.precon;
            it.testLabel = TP_DAY_LABELS[placed.test]; it.preconLabel = TP_DAY_LABELS[placed.precon];
            it.unscheduled = false;
        } else {
            it.testDay = null; it.preconDay = null; it.testLabel = null; it.preconLabel = null;
            it.unscheduled = true;
        }
    });
    return items;
}

/**
 * Las filas de correlación de la semana: una por lugar de correlación de cada día. No son
 * una configuración del plan (no acreditan REQ ni CoP); ocupan el lugar en la celda. Si la
 * semana tiene vehículo Master, la fila lo lleva.
 */
function tpWeekCorrRows(model, master) {
    var rows = [];
    model.days.forEach(function(d) {
        for (var k = 0; k < d.corr; k++) {
            rows.push({
                uid: _tpItemUid(), activity: 'correlacion', purpose: 'Correlacion',
                desc: 'Prueba de correlación' + (master ? ' · ' + (master.name || master.vin || '') : ''),
                masterId: master ? master.id : null, masterVin: master ? (master.vin || '') : '',
                vin: master ? (master.vin || '') : '',
                testDay: d.key, preconDay: d.precon, testLabel: TP_DAY_LABELS[d.key],
                preconLabel: d.precon ? TP_DAY_LABELS[d.precon] : null,
                soakHours: model.soakHours, soakSource: 'laboratorio', unscheduled: false,
                plannedTestDay: d.key, required: 0, deficit: 0, score: 0, completed: false
            });
        }
    });
    return rows;
}

/** ¿Esta fila es una actividad que ocupa lugar pero no es una configuración (correlación)? */
function tpItemIsActivity(item) { return !!(item && item.activity); }

/** Une la disponibilidad de dos equipos: por semana, gana la edición más reciente. PURA y simétrica. */
function tpWeekAvUnion(a, b) {
    var out = {};
    [a || {}, b || {}].forEach(function(src) {
        Object.keys(src).forEach(function(k) {
            var v = src[k];
            if (!v || typeof v !== 'object') return;
            var cur = out[k];
            if (!cur) { out[k] = v; return; }
            var ca = String(cur.updatedAt || ''), va = String(v.updatedAt || '');
            if (va > ca || (va === ca && JSON.stringify(v) > JSON.stringify(cur))) out[k] = v;
        });
    });
    return out;
}
/** ¿`incoming` trae alguna semana más nueva que `known`? PURA (la usa el sync). */
function tpWeekAvNewTo(known, incoming) {
    known = known || {};
    return Object.keys(incoming || {}).some(function(k) {
        var v = incoming[k];
        if (!v || typeof v !== 'object' || !v.updatedAt) return false;
        var c = known[k];
        return !c || String(v.updatedAt) > String(c.updatedAt || '');
    });
}

/** Capacidad práctica del laboratorio. Persiste y viaja por sync — no vive en un input. */
function tpSetWeeklyCapacity(val) {
    var n = parseInt(val, 10);
    if (isNaN(n) || n < 1) return;
    n = Math.min(n, TP_WEEK_MAX_TESTS);
    var prev = parseInt(tpState.capacity, 10) || 8;
    if (n === prev) return;
    tpState.capacity = n;
    tpInvalidateCache();
    tpSave();
    if (typeof auditLog === 'function') {
        auditLog('testplan', 'capacity_changed', { type: 'plan', label: 'pruebas por semana' }, prev + ' → ' + n);
    }
}

function tpSetVehiclesPerSlot(val) {
    var n = Math.max(1, Math.min(10, parseInt(val, 10) || 1));
    var prev = tpState.vehiclesPerSlot;
    if (n === prev) return;
    tpState.vehiclesPerSlot = n;
    tpSave(); tpRender();
    if (typeof auditLog === 'function') auditLog('tp', 'capacity_changed', { type: 'plan', label: 'vehículos por par' }, prev + ' → ' + n);
}

function tpBuildSchedulePreview(workDays) {
    const slots = tpBuildTestSlots(workDays);
    if (slots.length === 0) return '<span style="color:var(--tp-red);">No hay pares preacon/prueba posibles con estos días.</span>';
    const cap = tpWeekCapacity(workDays);
    let html = '<span style="font-weight:700;">Pares disponibles:</span> ';
    html += slots.map(s => `<span style="padding: var(--space-2xs) var(--space-xs);background:rgba(59,130,246,0.1);border-radius: var(--radius-md);margin:0 2px;">Preacon ${s.preconLabel} → Prueba ${s.testLabel}</span>`).join(' ');
    html += `<br><span style="font-weight:700;">Máximo pruebas posibles:</span> ${cap.slots} par(es) × ${cap.perSlot} veh/par = <b style="color:var(--tp-blue);">${cap.max}</b> prueba(s)`;
    return html;
}

// ══════════════════════════════════════════════════════════════════════
// BACKLOG — lo que se viene arrastrando, con antigüedad
// ══════════════════════════════════════════════════════════════════════
// No hay estado paralelo: tpState.weekHistory ya archiva cada semana aceptada con sus items y
// su status, así que la antigüedad se DERIVA de ahí. Antes el "carryover" se leía solo del
// último plan aceptado, lo cual lo hacía a la vez inflado (se inyectaba entero, sin importar
// la capacidad) y con fugas (tpSmartGenerate tiraba el excedente en silencio).
var _tpBacklogCache = { key: '', data: null };

function tpBacklogInvalidate() { _tpBacklogCache = { key: '', data: null }; }

// Semanas consecutivas que una config lleva pendiente, contando hacia atrás desde la semana
// aceptada más reciente y CORTANDO en la primera donde aparece completada.
function _tpBuildCarryAges() {
    var ages = {};
    var hist = (tpState.weekHistory || []).slice();
    // weekHistory se agrega en orden de aceptación; recorrer del más reciente al más viejo.
    for (var w = hist.length - 1; w >= 0; w--) {
        var items = hist[w].items || [];
        for (var i = 0; i < items.length; i++) {
            var it = items[i];
            if (!it || !it.desc) continue;
            if (ages[it.desc] && ages[it.desc]._closed) continue;
            if (it.completed) { ages[it.desc] = ages[it.desc] || { weeks: 0 }; ages[it.desc]._closed = true; continue; }
            if (!ages[it.desc]) ages[it.desc] = { weeks: 0, firstSeenWeek: null };
            ages[it.desc].weeks++;
            ages[it.desc].firstSeenWeek = hist[w].weekDate || hist[w].acceptedDate || null;
        }
    }
    return ages;
}

// Antigüedad en semanas de una config (0 si no viene arrastrada). O(1) tras el primer cálculo:
// tpPriorityScore se llama en bucles sobre todo planData.
function tpCarryoverAge(desc) {
    var ages = _tpBacklogAges();
    var a = ages[desc];
    return a && !a._closed ? a.weeks : 0;
}

var _tpAgesCache = { key: '', data: null };
function _tpBacklogAges() {
    var key = String(tpState._lastSave || 0) + ':' + ((tpState.weekHistory || []).length);
    if (_tpAgesCache.key === key && _tpAgesCache.data) return _tpAgesCache.data;
    _tpAgesCache = { key: key, data: _tpBuildCarryAges() };
    return _tpAgesCache.data;
}

// Empuje por antigüedad. Mismo patrón que el boost de tpFamilyOverrideFor: se suma FUERA del
// promedio ponderado, porque tpState.weights suma 100 y se divide entre 100 — meter un peso
// más ahí diluiría los otros cuatro en vez de agregar señal.
/**
 * ¿Esta config pasa el filtro de la semana? `plannerCfg.filters` tiene a propósito
 * la misma forma que una regla de prioridad, así que _tpRuleMatchField y
 * tpRuleFieldOptions sirven SIN modificarse (vacío y '*' son comodín).
 * Esto es todo el filtro por body type / regulación: cero matching nuevo.
 */
function tpPassesWeekFilter(cfg) {
    var p = tpPlannerCfg();
    if (!cfg) return true;
    if (p.markets.length && p.markets.map(_tpNorm).indexOf(_tpNorm(cfg.rgn)) === -1) return false;
    if (!p.filtersOn) return true;
    return _TP_RULE_ALLFIELDS.every(function(f) { return _tpRuleMatchField(cfg, p.filters, f); });
}

/**
 * Reparte la cola cruda de tpBacklog() en tres cubetas según la configuración
 * vigente. La caducidad es DERIVADA: no guarda estado, sobrevive al sync, se
 * autocorrige al cambiar el TTL y NO toca `deficit` — así `tpCoverageSummary()`
 * queda intacta (descartar/caducar no es haber probado).
 * -> { eligible:[], expired:[], filtered:[] }
 */
function tpBacklogEligible() {
    var p = tpPlannerCfg();
    var ttl = parseInt(p.carryoverTtlWeeks, 10) || 0;
    var out = { eligible: [], expired: [], filtered: [] };
    tpBacklog().forEach(function(b) {
        if (ttl > 0 && b.weeksCarried > ttl) { out.expired.push(b); return; }
        if (!tpPassesWeekFilter(b.cfg)) { out.filtered.push(b); return; }
        out.eligible.push(b);
    });
    return out;
}

/**
 * ¿El descarte de esta config sigue vigente? Un descarte se hace con un déficit
 * concreto a la vista; si después el déficit CRECE por encima de ese valor, la
 * situación cambió y la config vuelve a la cola sola.
 * Los registros viejos (sin `deficitAt`) conservan la semántica permanente de
 * antes — migración suave, sin reescribir datos.
 */
function _tpDismissActive(desc, cfg) {
    var d = (tpState.carryoverDismissed || {})[desc];
    if (!d) return false;
    if (typeof d.deficitAt !== 'number') return true;
    return !cfg || cfg.deficit <= d.deficitAt;
}

// El backlog vigente: configs arrastradas que TODAVÍA tienen déficit y no fueron descartadas.
// Si una config se probó por otra vía, deja de arrastrarse sola (sin déficit no hay backlog).
function tpBacklog() {
    var key = String(tpState._lastSave || 0) + ':' + ((tpState.weekHistory || []).length) + ':' + Object.keys(tpState.carryoverDismissed || {}).length + ':' + tpCopReqRev();
    if (_tpBacklogCache.key === key && _tpBacklogCache.data) return _tpBacklogCache.data;

    var ages = _tpBacklogAges();
    var dismissed = tpState.carryoverDismissed || {};
    var analysis = tpGetAnalysis();
    var byDesc = {};
    analysis.forEach(function(a) { byDesc[a.desc] = a; });

    var out = [];
    Object.keys(ages).forEach(function(desc) {
        var a = ages[desc];
        if (!a || a._closed || !a.weeks) return;
        var cfg = byDesc[desc];
        if (!cfg || cfg.deficit <= 0) return;   // ya cubierta: no se arrastra
        // El descarte se evalúa DESPUÉS del déficit: para una config ya cubierta el
        // registro queda inerte en vez de convertirse en lápida, y un déficit NUEVO
        // la devuelve a la cola (ver _tpDismissActive).
        if (_tpDismissActive(desc, cfg)) return;
        out.push({
            desc: desc, cfg: cfg, weeksCarried: a.weeks, firstSeenWeek: a.firstSeenWeek,
            deficit: cfg.deficit, score: cfg.score
        });
    });
    out.sort(function(x, y) { return y.score - x.score; });
    _tpBacklogCache = { key: key, data: out };
    return out;
}

// Sacar de la cola SIN tocar la cobertura: el déficit sigue ahí y la config volverá a
// proponerse por prioridad cuando toque. Descartar no es haber probado.
function tpDismissCarryover(desc, opts) {
    if (typeof authRequire === 'function' && !authRequire('plan.manage', 'descartar del backlog')) return;
    var run = function() {
        if (!tpState.carryoverDismissed) tpState.carryoverDismissed = {};
        // deficitAt: el descarte caduca solo si el déficit crece por encima de este valor.
        var _cur = tpGetAnalysis().filter(function(a) { return a.desc === desc; })[0];
        tpState.carryoverDismissed[desc] = {
            at: new Date().toISOString(),
            by: (typeof authGetCurrentUserName === 'function' ? authGetCurrentUserName('') : ''),
            reason: (opts && opts.reason) || '',
            deficitAt: _cur ? _cur.deficit : 0
        };
        tpBacklogInvalidate();
        tpSave(); tpRender();
        if (typeof auditLog === 'function') auditLog('tp', 'carryover_dismissed', { type: 'plan', label: desc }, 'Sacada de la cola (déficit y cobertura no cambian). Vuelve si el déficit pasa de ' + (_cur ? _cur.deficit : 0));
        showToast('Sacada de la cola. Sigue contando como déficit.', 'info');
    };
    if (opts && opts.skipConfirm) { run(); return; }
    showConfirm(
        'Se deja de arrastrar semana a semana.\n\nOJO: esto NO cuenta como probada — el déficit y la cobertura no cambian. Podrás restaurarla desde "Descartadas".',
        run,
        { title: '✕ Sacar de la cola', type: 'warning', confirmText: 'Sacar de la cola' }
    );
}

function tpRestoreCarryover(desc) {
    if (typeof authRequire === 'function' && !authRequire('plan.manage', 'restaurar en el backlog')) return;
    if (tpState.carryoverDismissed) delete tpState.carryoverDismissed[desc];
    tpBacklogInvalidate();
    tpSave(); tpRender();
    if (typeof auditLog === 'function') auditLog('tp', 'carryover_restored', { type: 'plan', label: desc }, 'Devuelta a la cola de pendientes');
    showToast('Devuelta a la cola.', 'success');
}

function tpClearCarryover() {
    if (typeof authRequire === 'function' && !authRequire('plan.manage', 'limpiar el backlog')) return;
    var list = tpBacklog();
    if (!list.length) { showToast('La cola ya está vacía', 'info'); return; }
    showConfirm(
        'Se sacan de la cola ' + list.length + ' configuracion(es).\n\nOJO: NO cuentan como probadas — el déficit y la cobertura quedan igual. Quedan en "Descartadas" y se pueden restaurar.',
        function() {
            if (!tpState.carryoverDismissed) tpState.carryoverDismissed = {};
            var stamp = new Date().toISOString();
            var who = (typeof authGetCurrentUserName === 'function' ? authGetCurrentUserName('') : '');
            list.forEach(function(b) { tpState.carryoverDismissed[b.desc] = { at: stamp, by: who, reason: 'limpieza masiva', deficitAt: b.deficit }; });
            tpBacklogInvalidate();
            tpSave(); tpRender();
            if (typeof auditLog === 'function') auditLog('tp', 'carryover_cleared', { type: 'plan', label: list.length + ' configs' }, 'Limpieza de la cola de pendientes (el déficit y la cobertura no cambian)');
            showToast(list.length + ' sacadas de la cola. La cobertura no cambió.', 'success');
        },
        { title: '🧹 Limpiar la cola', type: 'warning', confirmText: 'Limpiar' }
    );
}

// Agrega al plan solo lo que CABE, en orden de puntaje (que ya incluye la antigüedad).
// Antes esto volcaba los pendientes completos a las obligatorias, y como las obligatorias no
// respetaban la capacidad, un clic producía semanas de 33 pruebas para 4 huecos reales.
function tpLoadCarryoverPicks() {
    // Solo lo elegible: respeta la caducidad y los filtros de la semana, igual que
    // el generador — si no, este botón reintroducía justo lo que el TTL descartó.
    var backlog = tpBacklogEligible().eligible;
    if (!backlog.length) { showToast('No hay pendientes vigentes que incluir', 'info'); return; }
    var workDays = window._tpWorkDays || { dom:false, lun:true, mar:true, mie:true, jue:true, vie:true, sab:false };
    var cap = tpWeekCapacity(workDays);
    window._tpWeeklyManualPicks = window._tpWeeklyManualPicks || [];
    var room = Math.max(0, cap.max - window._tpWeeklyManualPicks.length);
    if (room === 0) { showToast('Ya llenaste la capacidad de la semana (' + cap.max + ')', 'warning'); return; }
    var added = 0;
    for (var i = 0; i < backlog.length && added < room; i++) {
        if (window._tpWeeklyManualPicks.includes(backlog[i].desc)) continue;
        window._tpWeeklyManualPicks.push(backlog[i].desc);
        added++;
    }
    tpRender();
    var left = backlog.length - added;
    showToast(added + ' incluidas' + (left > 0 ? ' · ' + left + ' siguen en la cola (no caben esta semana)' : ''), 'info');
}

// Assign precon/test days to items, randomizing the order
function tpAssignSchedule(items, workDays, opts) {
    const slots = tpBuildTestSlots(workDays);
    if (slots.length === 0) return items; // No assignment possible
    // Shuffle items for randomization. La vista previa pasa {shuffle:false} para que
    // los días no bailen en cada tecla; los generadores reales siguen barajando.
    const shuffled = items.slice();
    if (!opts || opts.shuffle !== false) {
        for (let i = shuffled.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
        }
    }
    // v16.4: repartir respetando cuántos vehículos caben por par. Antes se ciclaba con
    // slots[i % slots.length], que con 33 items y 4 pares metía 8 vehículos en el mismo par
    // — un calendario que ya nacía imposible. Lo que no cabe se queda SIN día asignado y
    // visible como tal, en vez de fingir que está programado.
    const perSlot = Math.max(1, parseInt(tpState.vehiclesPerSlot, 10) || 1);
    shuffled.forEach((item, i) => {
        const slotIdx = Math.floor(i / perSlot);
        const slot = slots[slotIdx];
        if (!slot) {
            item.preconDay = null; item.testDay = null;
            item.preconLabel = null; item.testLabel = null;
            item.unscheduled = true;
            return;
        }
        item.preconDay = slot.precon;
        item.testDay = slot.test;
        item.preconLabel = slot.preconLabel;
        item.testLabel = slot.testLabel;
        item.unscheduled = false;
    });
    return shuffled;
}

// ═══════════════════════════════════════════════════════════════════════════
// [v18] PLANIFICADOR — perillas compartidas, filtros de la semana y vista previa
// Las perillas de RANKING (pesos, prioridad por región, empuje por antigüedad)
// se muestran tanto en Reglas como en el Plan Semanal: son las que solo reordenan
// candidatos, justo lo que la vista previa puede mostrar. Las reglas de ratio se
// quedan solo en Reglas porque cambian `required`/`deficit` y con eso el Dashboard,
// Recuperación y el presupuesto anual — previsualizarlas contra una semana engaña.
// ═══════════════════════════════════════════════════════════════════════════

/** Un slider con su lectura. `onInput` es el callback de re-render (difiere por pestaña). */
function _tpSliderHTML(o) {
    return '<div style="margin-bottom: var(--space-md);">' +
        '<div style="display:flex;justify-content:space-between;margin-bottom: var(--space-2xs);">' +
        '<span style="font-size: var(--fs-sm);' + (o.labelColor ? 'color:' + o.labelColor + ';font-weight:600;' : '') + '">' + o.label + '</span>' +
        '<span style="font-size:12px;font-weight:700;font-family:monospace;color:var(--tp-amber)">' + o.value + (o.unit || '') + '</span>' +
        '</div>' +
        '<input type="range" min="' + o.min + '" max="' + o.max + '" step="' + (o.step || 1) + '" value="' + o.value + '"' +
        ' style="width:100%;accent-color:' + (o.accent || 'var(--tp-amber)') + ';"' +
        ' oninput="' + o.set + ';tpInvalidateCache();' + o.onInput + '" onchange="tpSave();">' +
        '</div>';
}

// ═══════════════════════════════════════════════════════════════════════════════
// [3.26.0] 🎯 TABLA DE PRIORIDAD — editar arrastrando y ver cómo se mueve el orden
//
// Se edita sobre un BORRADOR (`_tpScoreDraft`, en memoria): la vista previa compara el
// orden con la tabla guardada contra el borrador, en cada cambio. Guardar pide
// plan.manage, se audita con antes/después y viaja a todos los equipos.
// Niveles 0–10 de Regulación / Actividad / Familia: arrastrar la ficha a otro nivel, o
// tocarla y tocar el nivel (gridDragInit con tapToMove: sirve con el pulgar y con teclado).
// ═══════════════════════════════════════════════════════════════════════════════
var _tpScoreDraft = null;
var _tpScoreUi = { famQ: '', all: false };

function _tpScoreDraftGet() {
    if (!_tpScoreDraft) _tpScoreDraft = JSON.parse(JSON.stringify(tpScoreTable()));
    return _tpScoreDraft;
}
function _tpScoreDirty() {
    if (!_tpScoreDraft) return false;
    var strip = function(t) { var c = JSON.parse(JSON.stringify(t)); delete c.updatedAt; delete c.by; return stableStringify(c); };
    return strip(_tpScoreDraft) !== strip(tpScoreTable());
}

var TP_SCORE_LEVELS = [10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0];

/** Lo que va en cada tablero de niveles: [{key, label, level}]. */
function _tpScoreBoardItems(kind, t) {
    var out = [], seen = {};
    var push = function(key, label, lvl) {
        var k = String(key || '').trim();
        if (!k || seen[k.toUpperCase()]) return;
        seen[k.toUpperCase()] = true;
        out.push({ key: k, label: label || k, level: lvl });
    };
    if (kind === 'reg') {
        Object.keys(t.reg).forEach(function(k) { push(k, k, Number(t.reg[k])); });
        (tpState.planData || []).forEach(function(c) {
            var r = (typeof labRegionRegulation === 'function' && labRegionRegulation(c.reg, c.rgn)) || c.reg;
            if (r) push(r, r, tpScoreLevel(t.reg, r, t.regDefault));
        });
    } else if (kind === 'act') {
        Object.keys(t.act).concat(TP_PURPOSES_VALID).forEach(function(k) {
            push(k, (typeof uiLabel === 'function' ? uiLabel('purpose', k) : k), tpScoreLevel(t.act, k, t.actDefault));
        });
    } else if (kind === 'fam') {
        (tpState.planData || []).forEach(function(c) {
            if (c._retired || c.paused) return;
            // [3.27.0] Una ficha por familia del SCORE: donde se juntan años modelo, MY26 y MY27 son una.
            var fk = tpScoreFamKey(c), old = tpFamilyKeyForCfg(c);
            if (seen[fk.toUpperCase()]) return;
            var lvl = Object.prototype.hasOwnProperty.call(t.fam, fk) ? Number(t.fam[fk])
                    : Object.prototype.hasOwnProperty.call(t.fam, old) ? Number(t.fam[old]) : t.famDefault;
            var label = tpScoreFamLabel(c);
            push(fk, label + (c.rgn ? ' · ' + c.rgn : ''), lvl);
        });
        out.sort(function(a, b) { return a.label < b.label ? -1 : 1; });
    }
    return out;
}

/**
 * [3.29.1] ¿El texto tiene TODAS las palabras de la búsqueda, en cualquier orden? PURA.
 * Sin acentos ni mayúsculas (_uiFold): "cl4 wgn" encuentra "CL4 1.0 KAPPA PE … WGN · EUROPE".
 * Búsqueda vacía = todo pasa.
 */
function tpSearchMatch(text, query) {
    var fold = typeof _uiFold === 'function' ? _uiFold : function(x) { return String(x || '').toLowerCase(); };
    var words = fold(query).split(/\s+/).filter(Boolean);
    if (!words.length) return true;
    var hay = fold(text);
    return words.every(function(w) { return hay.indexOf(w) >= 0; });
}

function _tpScoreBoardHTML(kind, title, hint, t) {
    var items = _tpScoreBoardItems(kind, t);
    var q = kind === 'fam' ? String(_tpScoreUi.famQ || '').trim() : '';
    var shown = q ? items.filter(function(i) { return tpSearchMatch(i.label, q); }) : items;
    var h = '<div class="tp-score-board" data-kind="' + kind + '">';
    h += '<div class="tp-score-board-head"><strong>' + title + '</strong><span class="tp-score-hint">' + hint + '</span></div>';
    if (kind === 'fam') {
        h += '<input type="search" class="tp-select tp-score-search" placeholder="Buscar familia, en cualquier orden (Ej.: cl4 wgn 1.0)" value="' + escapeHtml(_tpScoreUi.famQ || '') + '" ' +
             'oninput="_tpScoreUi.famQ=this.value;_tpScoreRepaintBoard(\'fam\')">';
        if (q) h += '<p class="tp-score-hint">' + shown.length + ' de ' + items.length + ' familias (' + (items.length - shown.length) + ' ocultas por la búsqueda)</p>';
    }
    TP_SCORE_LEVELS.forEach(function(lv) {
        var inLv = shown.filter(function(i) { return Math.round(i.level) === lv; });
        h += '<div class="tp-score-level" data-drag-cell="' + kind + '::' + lv + '" aria-label="Nivel ' + lv + '">' +
             '<span class="tp-score-lv">' + lv + '</span><div class="tp-score-chips">';
        inLv.forEach(function(i) {
            h += '<button type="button" class="tp-score-chip" data-drag-id="' + escapeHtml(kind + '::' + i.key) + '" data-drag-cell="' + kind + '::' + lv + '" ' +
                 'aria-label="' + escapeHtml(i.label) + ', nivel ' + lv + '" title="Arrastra a otro nivel, o tócala y toca el nivel">' + escapeHtml(i.label) + '</button>';
        });
        if (!inLv.length) h += '<span class="tp-score-empty">—</span>';
        h += '</div></div>';
    });
    // Lo que no cae en un nivel entero (escrito a mano en otro equipo) se declara.
    var odd = shown.filter(function(i) { return TP_SCORE_LEVELS.indexOf(Math.round(i.level)) < 0; });
    if (odd.length) h += '<p class="tp-score-hint">Fuera de 0–10: ' + odd.map(function(i) { return escapeHtml(i.label) + ' (' + i.level + ')'; }).join(', ') + '</p>';
    return h + '</div>';
}

/** Un campo numérico del borrador. path = 'pend.per', 'days.1.pts', 'newCfg'… */
function _tpScoreNum(path, label, t, unit) {
    var v = path.split('.').reduce(function(o, k) { return o == null ? o : o[k]; }, t);
    return '<label class="tp-score-num"><span>' + label + '</span><input type="number" class="tp-select" inputmode="numeric" data-num="step" step="1" ' +
           'value="' + (v == null ? '' : v) + '" oninput="_tpScoreSetNum(\'' + path + '\', this.value)">' + (unit ? '<small>' + unit + '</small>' : '') + '</label>';
}
function _tpScoreTiersHTML(key, label, unit, t) {
    var h = '<div class="tp-score-tiers"><strong>' + label + '</strong>';
    (t[key] || []).forEach(function(r, i) {
        h += '<div class="tp-score-tier">' + _tpScoreNum(key + '.' + i + '.min', 'desde', t, unit) + _tpScoreNum(key + '.' + i + '.pts', '→ puntos', t) + '</div>';
    });
    return h + '</div>';
}

function _tpScoreSetNum(path, value) {
    var t = _tpScoreDraftGet();
    var parts = path.split('.'), o = t;
    for (var i = 0; i < parts.length - 1; i++) { if (o[parts[i]] == null) return; o = o[parts[i]]; }
    var n = Number(value);
    if (value === '' || !isFinite(n)) return;
    o[parts[parts.length - 1]] = n;
    _tpScorePreviewSoon();
}

/** La vista previa: el orden con la tabla guardada contra el borrador. */
function _tpScorePreviewHTML() {
    var an = (typeof tpGetAnalysis === 'function') ? tpGetAnalysis() : [];
    var draft = _tpScoreDraftGet();
    var rows = an.filter(function(a) { return !a.paused && (_tpScoreUi.all || a.deficit > 0); });
    var withRank = function(list, key) { list.slice().sort(function(a, b) { return (b[key] - a[key]) || (a.key < b.key ? -1 : 1); }).forEach(function(r, i) { r[key + 'Rank'] = i + 1; }); };
    // [3.29.2] Un renglón por FAMILIA del score (tpScoreFamKey): MY26 y MY27 de Europa PRE-EURO 7
    // (y las variantes de llanta o manejo) ya valen lo mismo, así que se leen juntas. La
    // representa su configuración de mayor score, la que el armador pondría primero.
    var fams = {};
    rows.forEach(function(a) {
        var b = tpScoreBreakdown(a, a.testedN, a.scoreCtx || { deficit: a.deficit, hasReq: a.required > 0 }, draft);
        var k = tpScoreFamKey(a), f = fams[k] || (fams[k] = { key: k, n: 0, before: -Infinity, after: -Infinity, a: null, parts: [] });
        f.n++;
        if (a.score > f.before) f.before = a.score;
        if (b.total > f.after || !f.a) { f.after = b.total; f.a = a; f.parts = b.parts; }
    });
    var R = Object.keys(fams).map(function(k) { return fams[k]; });
    withRank(R, 'before'); withRank(R, 'after');
    R.sort(function(x, y) { return x.afterRank - y.afterRank; });
    var moved = R.filter(function(r) { return r.afterRank !== r.beforeRank; }).length;
    var h = '<div class="tp-score-prev-head"><strong>Cómo queda el orden</strong> ' +
            '<span class="tp-score-hint">' + (_tpScoreDirty() ? moved + ' de ' + R.length + ' familias cambian de lugar con lo que estás moviendo' : 'sin cambios por guardar') + '</span>' +
            '<label class="u-hit tp-score-hint"><input type="checkbox" ' + (_tpScoreUi.all ? 'checked' : '') + ' onchange="_tpScoreUi.all=this.checked;_tpScorePreviewSoon()"> Ver también las que no tienen pendientes</label></div>';
    if (!R.length) return h + '<p class="tp-score-hint">No hay familias con pendientes en el plan.</p>';
    h += '<ol class="tp-score-prev">';
    R.slice(0, 15).forEach(function(r) {
        var d = r.beforeRank - r.afterRank;
        var mv = d > 0 ? '<span class="tp-score-up">▲' + d + '</span>' : d < 0 ? '<span class="tp-score-down">▼' + (-d) + '</span>' : '<span class="tp-score-same">=</span>';
        var chips = r.parts.filter(function(p) { return p.pts; }).map(function(p) {
            return '<span class="tp-score-part" title="' + escapeHtml(p.why || '') + '">' + escapeHtml(p.label) + ' ' + p.pts + '</span>';
        }).join('');
        h += '<li><span class="tp-score-rank">' + r.afterRank + '</span>' + mv +
             '<span class="tp-score-name">' + escapeHtml(tpScoreFamLabel(r.a) || r.a.desc) + ' <small>' + escapeHtml(r.a.rgn || '') +
             (r.n > 1 ? ' · ' + r.n + ' configuraciones' : '') + '</small></span>' +
             '<span class="tp-score-total">' + r.after + (r.after !== r.before ? ' <small>(antes ' + r.before + ')</small>' : '') + '</span>' +
             '<span class="tp-score-parts">' + chips + '</span></li>';
    });
    h += '</ol>';
    if (R.length > 15) h += '<p class="tp-score-hint">Se muestran las primeras 15 de ' + R.length + ' familias.</p>';
    return h;
}

/** El cuerpo entero de la tarjeta (sin la tarjeta). */
function tpScoreUiHTML() {
    var t = _tpScoreDraftGet();
    var saved = tpScoreTable();
    var h = '<p class="tp-score-hint">El score de cada configuración es la <b>suma de estos puntos</b>. Arrastra una ficha a otro nivel (o tócala y toca el nivel); ' +
            'empates permitidos. Abajo ves cómo se mueve el orden antes de guardar.' +
            (saved.updatedAt ? ' Guardada ' + escapeHtml(String(saved.updatedAt).slice(0, 10)) + (saved.by ? ' por ' + escapeHtml(saved.by) : '') + '.' : ' Todavía es la tabla de fábrica.') + '</p>';
    h += '<div class="tp-score-actions">' +
         '<button class="tp-btn tp-btn-primary" onclick="tpScoreTableSave()"' + (_tpScoreDirty() ? '' : ' disabled') + '>💾 Guardar tabla</button>' +
         '<button class="tp-btn tp-btn-ghost" onclick="tpScoreDraftDiscard()"' + (_tpScoreDirty() ? '' : ' disabled') + '>↩ Descartar cambios</button>' +
         '<button class="tp-btn tp-btn-ghost" onclick="tpScoreDraftFactory()">🏭 Valores de fábrica</button></div>';
    h += '<div class="tp-score-grid">';
    h += '<div id="tp-score-board-reg">' + _tpScoreBoardHTML('reg', '📜 Regulación', 'La norma con que se juzga (México = NOM-042).', t) + '</div>';
    h += '<div id="tp-score-board-act">' + _tpScoreBoardHTML('act', '🧪 Actividad', 'OBD-II solo cuenta con el año modelo nuevo sin OBD-II registrada.', t) + '</div>';
    h += '</div>';
    h += '<div id="tp-score-board-fam">' + _tpScoreBoardHTML('fam', '👪 Familia', 'Todas empiezan en ' + t.famDefault + '. Sube las que importan más.', t) + '</div>';
    h += '<div class="tp-score-nums">';
    h += '<div class="tp-score-tiers"><strong>Pendientes (familias con REQ)</strong>' + _tpScoreNum('pend.per', 'por ensayo', t, 'pts') + _tpScoreNum('pend.max', 'tope', t, 'pts') + '</div>';
    h += _tpScoreTiersHTML('days', 'Días sin probar la familia', 'días', t).replace('</div>' + '', '</div>');
    h += '<div class="tp-score-tiers"><strong>Nunca probada</strong>' + _tpScoreNum('never', 'puntos', t) + '</div>';
    h += _tpScoreTiersHTML('year', 'Probadas en el año (familias sin REQ)', 'pruebas', t);
    h += _tpScoreTiersHTML('vol', 'Volumen de la configuración', 'u', t);
    h += '<div class="tp-score-tiers"><strong>Bonos</strong>' + _tpScoreNum('newCfg', 'Config. nueva', t, 'pts') +
         _tpScoreNum('audit', 'Auditoría (CoP y Middle East)', t, 'pts') +
         _tpScoreNum('deadline.pts', 'Fecha límite', t, 'pts') + _tpScoreNum('deadline.days', 'a menos de', t, 'días') +
         _tpScoreNum('aging.per', 'Postergada, por semana', t, 'pts') + _tpScoreNum('aging.max', 'tope', t, 'pts') + '</div>';
    h += '</div>';
    h += '<div id="tp-score-preview" class="tp-score-preview">' + _tpScorePreviewHTML() + '</div>';
    return h;
}

/** Pinta la tarjeta en su lugar (sin repintar Reglas entera) y conecta el arrastre. */
function tpScoreUiRepaint() {
    var host = document.getElementById('tp-score-ui');
    if (!host) return;
    host.innerHTML = tpScoreUiHTML();
    tpScoreUiWire();
}
function _tpScoreRepaintBoard(kind) {
    var host = document.getElementById('tp-score-board-' + kind);
    if (!host) return;
    var focused = document.activeElement && document.activeElement.classList.contains('tp-score-search');
    host.innerHTML = _tpScoreBoardHTML(kind, kind === 'fam' ? '👪 Familia' : kind === 'reg' ? '📜 Regulación' : '🧪 Actividad',
        kind === 'fam' ? 'Todas empiezan en ' + _tpScoreDraftGet().famDefault + '. Sube las que importan más.'
        : kind === 'reg' ? 'La norma con que se juzga (México = NOM-042).' : 'OBD-II solo cuenta con el año modelo nuevo sin OBD-II registrada.', _tpScoreDraftGet());
    _tpScoreWireBoard(host);
    if (focused) { var s = host.querySelector('.tp-score-search'); if (s) { s.focus(); s.setSelectionRange(s.value.length, s.value.length); } }
}
var _tpScorePrevTimer = null;
function _tpScorePreviewSoon() {
    clearTimeout(_tpScorePrevTimer);
    _tpScorePrevTimer = setTimeout(function() {
        var p = document.getElementById('tp-score-preview');
        if (p) p.innerHTML = _tpScorePreviewHTML();
        var acts = document.querySelectorAll('#tp-score-ui .tp-score-actions button');
        if (acts.length >= 2) { acts[0].disabled = !_tpScoreDirty(); acts[1].disabled = !_tpScoreDirty(); }
    }, 150);
}

function _tpScoreWireBoard(host) {
    if (typeof gridDragInit !== 'function' || !host) return;
    var kind = host.id.replace('tp-score-board-', '');
    gridDragInit(host, {
        ns: 'tp-score-' + kind,
        itemSelector: '.tp-score-chip, .tp-score-level',
        refocusSelector: '.tp-score-level',
        idAttr: 'data-drag-id', cellAttr: 'data-drag-cell',
        selectedClass: 'tp-score-chip--sel', ghostWidth: 96, tapToMove: true, autoScroll: true,
        label: function(id, el) { return (el && el.textContent) || 'La ficha'; },
        canDrop: function(id, from, to, el) {
            if (!to || to === from || (el && el.getAttribute('data-drag-id'))) return false;
            return String(id).split('::')[0] === String(to).split('::')[0];
        },
        onDrop: function(id, from, to) { tpScoreSetLevel(id, Number(String(to).split('::')[1])); }
    });
}
function tpScoreUiWire() {
    ['reg', 'act', 'fam'].forEach(function(k) { _tpScoreWireBoard(document.getElementById('tp-score-board-' + k)); });
    if (typeof uiNumEnhance === 'function') { var h = document.getElementById('tp-score-ui'); if (h) uiNumEnhance(h); }
}

/** Mueve una ficha a un nivel en el BORRADOR. id = 'reg::EURO-5' | 'act::COP-OBD2' | 'fam::<clave>'. */
function tpScoreSetLevel(id, level) {
    var s = String(id || ''), i = s.indexOf('::');
    if (i < 0 || !isFinite(level)) return;
    var kind = s.slice(0, i), key = s.slice(i + 2), t = _tpScoreDraftGet();
    if (!t[kind] || typeof t[kind] !== 'object') return;
    var hit = Object.keys(t[kind]).find(function(k) { return k.toUpperCase() === key.toUpperCase(); });
    t[kind][hit !== undefined ? hit : key] = level;
    _tpScoreRepaintBoard(kind);
    _tpScorePreviewSoon();
}

function tpScoreDraftDiscard() { _tpScoreDraft = null; tpScoreUiRepaint(); }
function tpScoreDraftFactory() {
    var keepFam = _tpScoreDraftGet().fam;
    _tpScoreDraft = tpScoreTableNormalize(Object.assign(tpScoreTableDefault(), { fam: keepFam }));
    tpScoreUiRepaint();
    showToast('Borrador con los valores de fábrica (las familias se conservan). Revisa el orden y guarda si te convence.', 'info');
}

/** Guarda el borrador como la tabla del laboratorio (plan.manage, auditado con antes/después). */
function tpScoreTableSave() {
    if (typeof authRequire === 'function' && !authRequire('plan.manage', 'cambiar la tabla de prioridad')) return false;
    if (!_tpScoreDirty()) return false;
    var before = tpScoreTable();
    var who = (typeof authState !== 'undefined' && authState.currentUser && authState.currentUser.name) || '';
    var after = JSON.parse(JSON.stringify(_tpScoreDraft));
    after.updatedAt = new Date().toISOString(); after.by = who;
    tpState.scoreTable = after;
    _tpScoreDraft = null;
    tpInvalidateCache();
    tpSave();
    if (typeof auditLog === 'function') {
        var strip = function(t) { var c = JSON.parse(JSON.stringify(t)); delete c.updatedAt; delete c.by; return c; };
        auditLog('tp', 'tabla_prioridad', { type: 'plan', label: 'Tabla de prioridad' }, 'Tabla de prioridad guardada',
                 { before: strip(before), after: strip(after) });
    }
    showToast('Tabla de prioridad guardada: el armador ya ordena con ella', 'success');
    tpScoreUiRepaint();
    return true;
}

/** La tarjeta de Reglas. (Reemplaza las perillas de porcentaje de v18–v24.) */
function tpBuildPriorityKnobsHTML() {
    var t = tpScoreTable();
    var dirty = _tpScoreDirty();
    return uiCard({
        id: 'tp-score-table', icon: '🎯', title: 'Tabla de prioridad', accent: 'testplan', help: 'tp-score-help',
        count: { label: dirty ? 'cambios sin guardar' : (t.updatedAt ? 'guardada' : 'de fábrica'), tone: dirty ? 'warn' : 'ok' },
        body: '<div id="tp-score-ui">' + tpScoreUiHTML() + '</div>'
    });
}

/** Cola de pendientes: encendido, caducidad y cuota máxima de la capacidad. */
function tpBuildCarryoverPanelHTML() {
    var p = tpPlannerCfg();
    var B = tpBacklogEligible();
    var h = '<div class="tp-card" style="margin-top: var(--space-lg);">';
    h += '<div class="tp-card-title" data-help="tp-carryover-help"><span>🔄 Cola de pendientes</span></div>';
    h += '<label style="display:flex;align-items:center;gap: var(--space-sm);cursor:pointer;margin-bottom: var(--space-md);font-size: var(--fs-sm);">' +
         '<input type="checkbox" ' + (p.carryoverOn ? 'checked' : '') +
         ' onchange="tpSetPlannerFlag(\'carryoverOn\', this.checked)">' +
         '<span>Incluir pendientes de semanas anteriores</span></label>';
    if (p.carryoverOn) {
        h += _tpSliderHTML({ label: '🕒 Caducan a las', value: (+p.carryoverTtlWeeks || 0), unit: (p.carryoverTtlWeeks ? ' sem' : ' (sin límite)'),
            min: 0, max: 12, step: 1, set: "tpPlannerCfg().carryoverTtlWeeks=+this.value", onInput: '_tpDebouncedPreview()' });
        h += _tpSliderHTML({ label: '📐 Máximo de la semana', value: (+p.carryoverMaxPct || 0), unit: '%',
            min: 0, max: 100, step: 10, set: "tpPlannerCfg().carryoverMaxPct=+this.value", onInput: '_tpDebouncedPreview()' });
        h += '<p style="font-size: var(--fs-xs);color:var(--tp-dim);margin-top: var(--space-xs);">' +
             'El resto de los lugares queda reservado para las prioridades de hoy. Antes la cola se llevaba la semana entera.</p>';
    }
    h += '<div style="margin-top: var(--space-sm);font-size: var(--fs-xs);color:var(--tp-dim);">' +
         '✅ ' + B.eligible.length + ' vigentes · 🕒 ' + B.expired.length + ' caducadas · 🔎 ' + B.filtered.length + ' fuera del filtro</div>';
    if (B.eligible.length || B.expired.length) {
        h += '<div style="display:flex;gap: var(--space-sm);margin-top: var(--space-sm);flex-wrap:wrap;">' +
             '<button class="tp-btn tp-btn-ghost" style="font-size: var(--fs-sm);" onclick="tpLoadCarryoverPicks()">➕ Incluir las que quepan</button>' +
             '<button class="tp-btn tp-btn-ghost" style="font-size: var(--fs-sm);color:var(--tp-red);" onclick="tpClearCarryover()">🧹 Vaciar la cola</button>' +
             '</div>';
    }

    // [v23.2] La cola vigente, con su ✕ por fila.
    //
    // Hasta v23.2 el ÚNICO botón que existía era "🧹 Vaciar la cola", que entierra el
    // backlog COMPLETO — y tanto su diálogo como la ayuda de `tpBacklog` prometían
    // que "puedes restaurarla desde Descartadas". `tpDismissCarryover` y
    // `tpRestoreCarryover` estaban escritas, completas, con permiso y auditoría… y
    // sin una sola UI que las llamara. El "✕" por fila que menciona la ayuda no
    // existía. Y como `carryoverDismissed` se sincroniza, el entierro se propagaba a
    // todos los dispositivos sin vuelta atrás.
    if (B.eligible.length) {
        h += '<details style="margin-top: var(--space-md);"><summary style="cursor:pointer;font-size: var(--fs-sm);color:var(--tp-dim);">' +
             'Ver las ' + B.eligible.length + ' vigentes</summary>';
        h += '<div class="inv-row-list-2col" style="margin-top: var(--space-sm);">';
        B.eligible.forEach(function(b) {
            h += '<div style="display:flex;align-items:center;gap: var(--space-sm);padding: var(--space-xs) var(--space-sm);border:1px solid var(--tp-border);border-radius: var(--radius-md);">' +
                 '<span style="flex:1;font-size: var(--fs-sm);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="' + escapeHtml(b.desc) + '">' + escapeHtml(b.desc) + '</span>' +
                 (b.deficit ? '<span class="tp-badge" style="font-size: var(--fs-2xs);">déficit ' + b.deficit + '</span>' : '') +
                 '<button class="tp-btn tp-btn-ghost u-hit" style="font-size: var(--fs-sm);color:var(--tp-red);" ' +
                 'title="Sacar de la cola (NO cuenta como probada)" aria-label="Sacar de la cola ' + escapeHtml(b.desc) + '" ' +
                 'onclick="tpDismissCarryover(\'' + escapeHtml(String(b.desc).replace(/'/g, "\\'")) + '\')">✕</button>' +
                 '</div>';
        });
        h += '</div></details>';
    }

    // Y la vista "Descartadas" propiamente dicha, con su botón de restaurar.
    var dism = tpState.carryoverDismissed || {};
    var dismKeys = Object.keys(dism);
    if (dismKeys.length) {
        dismKeys.sort(function(a, b) { return String((dism[b] || {}).at || '').localeCompare(String((dism[a] || {}).at || '')); });
        h += '<details style="margin-top: var(--space-md);"><summary style="cursor:pointer;font-size: var(--fs-sm);color:var(--tp-dim);">' +
             '🗃 Descartadas (' + dismKeys.length + ') — se pueden restaurar</summary>';
        h += '<p style="font-size: var(--fs-xs);color:var(--tp-dim);margin: var(--space-xs) 0;">' +
             'Sacarlas de la cola NO cuenta como probarlas: el déficit y la cobertura no cambiaron.</p>';
        h += '<div class="inv-row-list-2col" style="margin-top: var(--space-sm);">';
        dismKeys.forEach(function(desc) {
            var d = dism[desc] || {};
            var cuando = String(d.at || '').slice(0, 10);
            h += '<div style="display:flex;align-items:center;gap: var(--space-sm);padding: var(--space-xs) var(--space-sm);border:1px solid var(--tp-border);border-radius: var(--radius-md);">' +
                 '<span style="flex:1;font-size: var(--fs-sm);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="' + escapeHtml(desc) + '">' + escapeHtml(desc) + '</span>' +
                 '<span style="font-size: var(--fs-2xs);color:var(--tp-dim);">' + escapeHtml(cuando + (d.by ? ' · ' + d.by : '')) + '</span>' +
                 '<button class="tp-btn tp-btn-ghost u-hit" style="font-size: var(--fs-sm);" ' +
                 'title="Devolver a la cola" aria-label="Devolver a la cola ' + escapeHtml(desc) + '" ' +
                 'onclick="tpRestoreCarryover(\'' + escapeHtml(String(desc).replace(/'/g, "\\'")) + '\')">↩︎ Restaurar</button>' +
                 '</div>';
        });
        h += '</div>';
        h += '<button class="tp-btn tp-btn-ghost" style="font-size: var(--fs-sm);margin-top: var(--space-sm);" onclick="tpRestoreAllCarryover()">↩︎ Restaurar todas</button>';
        h += '</details>';
    }

    h += '</div>';
    return h;
}

/**
 * Devuelve TODAS las descartadas a la cola. El acompañante de "🧹 Vaciar la cola":
 * si una acción masiva puede enterrar el backlog entero de un clic, su inversa
 * también tiene que ser de un clic.
 */
function tpRestoreAllCarryover() {
    if (typeof authRequire === 'function' && !authRequire('plan.manage', 'restaurar el backlog')) return;
    var n = Object.keys(tpState.carryoverDismissed || {}).length;
    if (!n) { showToast('No hay descartadas', 'info'); return; }
    showConfirm(
        'Se devuelven ' + n + ' configuracion(es) a la cola de pendientes.',
        function() {
            tpState.carryoverDismissed = {};
            tpBacklogInvalidate();
            tpSave(); tpRender();
            if (typeof auditLog === 'function') auditLog('testplan', 'carryover_restored_all', { type: 'plan', label: n + ' configs' }, 'Todas devueltas a la cola');
            showToast(n + ' devueltas a la cola.', 'success');
        },
        { title: '↩︎ Restaurar todas', confirmText: 'Restaurar' }
    );
}

/**
 * Filtros de la semana. `plannerCfg.filters` tiene la forma de una regla de
 * prioridad a propósito, así que se reusa tpRuleFieldOptions tal cual — incluida
 * la opción "(actual)" cuando el valor vigente queda fuera del conjunto reducido.
 */
function tpBuildWeekFilterHTML() {
    var p = tpPlannerCfg();
    var cols = [['familyMatch','Familia'], ['region','Región'], ['regulation','Regulación'],
                ['modelMatch','Modelo'], ['engMatch','Cilindrada'], ['bodyMatch','Body'], ['drvMatch','Manejo']];
    var active = cols.filter(function(c) { return p.filters[c[0]]; }).length;

    var h = '<div class="tp-card" style="margin-top: var(--space-lg);">';
    h += '<div class="tp-card-title" data-help="tp-weekfilter-help"><span>🔎 Filtros de la semana</span>' +
         (active ? '<span class="tp-badge" style="background:rgba(245,158,11,0.15);color:var(--tp-amber);font-size: var(--fs-xs);">' + active + ' activo(s)</span>' : '') +
         '</div>';
    h += '<label style="display:flex;align-items:center;gap: var(--space-sm);cursor:pointer;margin-bottom: var(--space-md);font-size: var(--fs-sm);">' +
         '<input type="checkbox" ' + (p.filtersOn ? 'checked' : '') +
         ' onchange="tpSetPlannerFlag(\'filtersOn\', this.checked)">' +
         '<span>Probar solo lo que cumpla estos filtros</span></label>';
    if (p.filtersOn) {
        // Grid propio: .inv-row-list-2col depende del ancho de VENTANA, y aquí lo que
        // manda es el ancho de la columna izquierda del planificador.
        h += '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap: var(--space-xs) var(--space-md);">';
        cols.forEach(function(c) {
            var field = c[0], cur = p.filters[field] || '';
            var opts = [];
            try { opts = tpRuleFieldOptions(p.filters, field) || []; } catch (e) { opts = []; }
            var has = opts.some(function(o) { return o.value === cur; });
            h += '<div class="form-group" style="margin-bottom: var(--space-sm);">' +
                 '<label style="font-size: var(--fs-sm);">' + c[1] + '</label>' +
                 '<select class="tp-select" style="font-size: var(--fs-base);" onchange="tpSetWeekFilter(\'' + field + '\', this.value)">' +
                 '<option value="">Todas</option>' +
                 opts.map(function(o) {
                     return '<option value="' + escapeHtml(o.value) + '"' + (o.value === cur ? ' selected' : '') + '>' + escapeHtml(o.label) + '</option>';
                 }).join('') +
                 (cur && !has ? '<option value="' + escapeHtml(cur) + '" selected>' + escapeHtml(cur) + ' (actual)</option>' : '') +
                 '</select></div>';
        });
        h += '</div>';
        if (active) {
            h += '<button class="tp-btn tp-btn-ghost" style="font-size: var(--fs-sm);margin-top: var(--space-sm);" onclick="tpClearWeekFilters()">Limpiar filtros</button>';
        }
    }
    h += '</div>';
    return h;
}

// ── Setters del planificador ────────────────────────────────────────────────
// Patrón del módulo: mutar + invalidar caché + repintar SOLO la vista previa.
// tpSave() persiste (y ensucia las otras pestañas, que es lo correcto).

function tpSetPlannerFlag(key, value) {
    tpPlannerCfg()[key] = value;
    tpInvalidateCache();
    tpSave();
    tpRender();   // cambia la forma del panel (muestra/oculta controles)
}

function tpSetWeekFilter(field, value) {
    tpPlannerCfg().filters[field] = value || '';
    tpInvalidateCache();
    tpSave();
    tpRender();   // el cascade de los demás selects se estrecha
}

function tpClearWeekFilters() {
    var f = tpPlannerCfg().filters;
    Object.keys(f).forEach(function(k) { f[k] = ''; });
    tpInvalidateCache();
    tpSave();
    tpRender();
    showToast('Filtros limpiados', 'info');
}

function tpPinPreviewItem(desc) {
    window._tpWeeklyManualPicks = window._tpWeeklyManualPicks || [];
    if (window._tpWeeklyManualPicks.indexOf(desc) === -1) window._tpWeeklyManualPicks.push(desc);
    window._tpWeekExclude = (window._tpWeekExclude || []).filter(function(d) { return d !== desc; });
    tpRenderPlannerPreview();
}

function tpUnpinPreviewItem(desc) {
    window._tpWeeklyManualPicks = (window._tpWeeklyManualPicks || []).filter(function(d) { return d !== desc; });
    tpRenderPlannerPreview();
}

function tpExcludePreviewItem(desc) {
    window._tpWeekExclude = window._tpWeekExclude || [];
    if (window._tpWeekExclude.indexOf(desc) === -1) window._tpWeekExclude.push(desc);
    window._tpWeeklyManualPicks = (window._tpWeeklyManualPicks || []).filter(function(d) { return d !== desc; });
    tpRenderPlannerPreview();
}

function tpUnexcludePreviewItem(desc) {
    window._tpWeekExclude = (window._tpWeekExclude || []).filter(function(d) { return d !== desc; });
    tpRenderPlannerPreview();
}

/**
 * Opciones que alimentan tanto la vista previa como el botón Generar.
 * [3.28.0] Los lugares de emisiones y los días salen de la semana definida día por día
 * (tpWeekSetupModelFor), nunca de un campo en pantalla.
 */
function tpPlannerOpts(extra) {
    var weekDate = window._tpWeekDate || (typeof tpBoardWeekDate === 'function' ? tpBoardWeekDate() : null);
    var model = weekDate ? tpWeekSetupModelFor(weekDate) : null;
    var workDays = model ? model.workDays : (window._tpWorkDays || TP_WORKDAYS_DEFAULT);
    var o = {
        weekDate: weekDate, workDays: workDays,
        capacity: model ? model.totals.tests : tpWeeklyCapacityFor(null, workDays).cap,
        capacityExact: !!model,
        manualPicks: (window._tpWeeklyManualPicks || []).slice(),
        exclude: (window._tpWeekExclude || []).slice()
    };
    return Object.assign(o, extra || {});
}

/** [3.46.0] En diciembre, una semana de enero se arma con lo que pide el año que entra: se dice. */
function _tpNextYearNoteHTML(weekDate) {
    var y = String(weekDate || '').slice(0, 4);
    if (!y || y <= localToday().slice(0, 4) || !tpCopReqModeOn()) return '';
    var n = 0;
    try { n = copYearReportModel({ cutIso: weekDate }).rows.length; } catch (e) { return ''; }
    return '<p class="tp-armar-hint" data-next-year="' + y + '">📅 Es una semana de ' + y + ': los ensayos CoP que propone son los de ' + y + ', no los de este año.' +
           (n ? '' : ' El plan de producción importado todavía no trae ' + y + ', así que aún no pide ninguno.') + '</p>';
}

/**
 * Repinta SOLO #tp-planner-preview. No persiste nada: tpSelectWeeklyItems es pura
 * respecto a tpState (copia testedList y no muta nada global).
 */
function tpRenderPlannerPreview() {
    var host = document.getElementById('tp-planner-preview');
    if (!host) return;   // el debounce puede caer después de cambiar de pestaña

    var R;
    try { R = tpSelectWeeklyItems(tpPlannerOpts({ dryRun: true })); }
    catch (e) {
        console.error('tpRenderPlannerPreview:', e);
        host.innerHTML = '<div style="padding: var(--space-md);color:var(--tp-red);font-size: var(--fs-sm);">No se pudo calcular la propuesta: ' + escapeHtml(e.message) + '</div>';
        return;
    }
    // shuffle:false para que los días no bailen en cada tecla
    var _wk = tpPlannerOpts().weekDate;
    var rows = _wk ? tpAssignWeekDays(R.items.slice(), tpWeekSetupModelFor(_wk))
                   : tpAssignSchedule(R.items.slice(), tpPlannerOpts().workDays, { shuffle: false });
    var pins = window._tpWeeklyManualPicks || [];
    var excl = window._tpWeekExclude || [];

    var h = '';
    h += '<div style="display:flex;align-items:center;gap: var(--space-md);flex-wrap:wrap;margin-bottom: var(--space-sm);">';
    h += '<span style="font-size:18px;font-weight:800;color:var(--tp-text);">' + rows.length + ' / ' + R.capacity + '</span>';
    h += '<span style="font-size: var(--fs-xs);color:var(--tp-dim);">' +
         R.freshTaken + ' frescas · ' + R.carryTaken + ' de cola' +
         (R.carryCap ? ' (máx ' + R.carryCap + ')' : '') + '</span>';
    h += '</div>' + _tpNextYearNoteHTML(_wk);

    if (!rows.length) {
        h += '<div class="empty-state" style="padding: var(--space-lg);text-align:center;font-size: var(--fs-sm);color:var(--tp-dim);">' +
             'Nada que proponer con estos ajustes. Afloja los filtros o revisa el déficit.</div>';
    } else {
        rows.forEach(function(it, i) {
            var origen = it.manual ? ['📌 Obligatoria', 'var(--tp-blue)']
                       : it.carriedOver ? ['🔄 Cola ' + (tpCarryoverAge(it.desc) || 1) + ' sem', 'var(--tp-amber)']
                       : ['🆕 Déficit', 'var(--tp-green)'];
            h += '<div style="display:flex;align-items:center;gap: var(--space-sm);padding: var(--space-sm) var(--space-xs);border-bottom:1px solid var(--tp-border);flex-wrap:wrap;">';
            h += '<span style="font-family:monospace;font-size: var(--fs-xs);color:var(--tp-dim);min-width:18px;">' + (i + 1) + '</span>';
            h += '<div style="flex:1;min-width:180px;">';
            h += '<div style="font-size: var(--fs-xs);color:var(--tp-dim);margin-bottom: var(--space-2xs);">' +
                 (it.unscheduled ? '<span style="color:var(--tp-red);">sin día</span>' : 'Preacon ' + (it.preconLabel || '?') + ' → Prueba ' + (it.testLabel || '?')) +
                 ' · <span style="color:' + origen[1] + ';font-weight:700;">' + origen[0] + '</span></div>';
            h += (typeof tpConfigBadges === 'function' ? tpConfigBadges(it) : escapeHtml(it.desc));
            h += '</div>';
            h += (typeof tpScoreBadge === 'function' ? tpScoreBadge(it) : '');
            h += '<button class="tp-btn tp-btn-ghost" style="font-size: var(--fs-sm);" title="' +
                 (it.manual ? 'Quitar de obligatorias' : 'Fijar: que entre siempre') + '" onclick="' +
                 (it.manual ? "tpUnpinPreviewItem('" + _tpQ(it.desc) + "')" : "tpPinPreviewItem('" + _tpQ(it.desc) + "')") + '">' +
                 (it.manual ? '📌✓' : '📌') + '</button>';
            h += '<button class="tp-btn tp-btn-ghost" style="font-size: var(--fs-sm);color:var(--tp-red);" title="No esta semana" onclick="tpExcludePreviewItem(\'' + _tpQ(it.desc) + '\')">🚫</button>';
            h += '</div>';
        });
    }

    // Avisos
    if (R.outOfFilter && R.outOfFilter.length) {
        h += '<div style="margin-top: var(--space-sm);font-size: var(--fs-xs);color:var(--tp-amber);">⚠ ' + R.outOfFilter.length +
             ' obligatoria(s) fuera del filtro — entran igual porque las fijaste a mano.</div>';
    }
    // [3.30.0] Dos filas que solo difieren en el rin son la MISMA prueba dos veces: se dice.
    var _tgCount = {};
    rows.forEach(function(it) { var k = tpTireGroupKey(tpConfigByDesc(it.desc) || it); _tgCount[k] = (_tgCount[k] || 0) + 1; });
    var _tgDup = Object.keys(_tgCount).filter(function(k) { return _tgCount[k] > 1; });
    if (_tgDup.length) {
        h += '<div style="margin-top: var(--space-sm);font-size: var(--fs-xs);color:var(--tp-amber);">ℹ️ ' + _tgDup.length +
             ' configuración(es) van más de una vez esta semana (el rin no separa pruebas: son la misma). Quita las que no necesites con 🚫 o 📌✓.</div>';
    }
    if (R.expiredCount || R.filteredCount) {
        h += '<div style="margin-top: var(--space-sm);font-size: var(--fs-xs);color:var(--tp-dim);">🕒 ' + R.expiredCount +
             ' caducadas · 🔎 ' + R.filteredCount + ' fuera del filtro (no compiten esta semana).</div>';
    }

    // Siguientes candidatos — la vía fácil para añadir
    var usados = {};
    rows.forEach(function(it) { usados[tpTireGroupKey(tpConfigByDesc(it.desc) || it)] = true; });
    var cands = tpGetAnalysis().filter(function(c) {
        return c.deficit > 0 && !usados[tpTireGroupKey(c)] && excl.indexOf(c.desc) === -1 && tpPassesWeekFilter(c);
    }).slice(0, 6);
    if (cands.length) {
        h += '<details style="margin-top: var(--space-md);"><summary style="cursor:pointer;font-size: var(--fs-sm);color:var(--tp-dim);">➕ Siguientes candidatos (' + cands.length + ')</summary><div style="padding-top: var(--space-sm);">';
        cands.forEach(function(c) {
            h += '<div style="display:flex;align-items:center;gap: var(--space-sm);padding: var(--space-xs) var(--space-xs);border-bottom:1px solid var(--tp-border);">' +
                 '<div style="flex:1;min-width:150px;font-size: var(--fs-xs);">' + escapeHtml(c.desc) + '</div>' +
                 '<span style="font-family:monospace;font-size: var(--fs-xs);color:var(--tp-dim);">S:' + Math.round(c.score) + '</span>' +
                 '<button class="tp-btn tp-btn-ghost" style="font-size: var(--fs-sm);" title="Fijar en la semana" onclick="tpPinPreviewItem(\'' + _tpQ(c.desc) + '\')">➕</button>' +
                 '</div>';
        });
        h += '</div></details>';
    }

    // Excluidas
    if (excl.length) {
        h += '<details style="margin-top: var(--space-sm);"><summary style="cursor:pointer;font-size: var(--fs-sm);color:var(--tp-dim);">🚫 Excluidas esta semana (' + excl.length + ')</summary><div style="padding-top: var(--space-sm);">';
        excl.forEach(function(d) {
            h += '<div style="display:flex;align-items:center;gap: var(--space-sm);padding: var(--space-xs);font-size: var(--fs-xs);">' +
                 '<span style="flex:1;">' + escapeHtml(d) + '</span>' +
                 '<button class="tp-btn tp-btn-ghost" style="font-size: var(--fs-sm);" onclick="tpUnexcludePreviewItem(\'' + _tpQ(d) + '\')">↩ Devolver</button></div>';
        });
        h += '</div></details>';
    }

    host.innerHTML = h;
    if (typeof cascadeInjectTooltipsDeferred === 'function') cascadeInjectTooltipsDeferred();
}

/** Escapa una cadena para meterla en un atributo onclick con comillas simples. */
function _tpQ(s) { return String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/'/g, "\\'"); }

var _tpDebouncedPreview = debounce(tpRenderPlannerPreview, 200);

// ═══════════════════════════════════════════════════════════════════════════════
// [v20] MI SEMANA — LA definición del estado de la semana (patrón CoP v19)
//
// Lo que hizo funcionar al CoP no fue el CSS: fue que `copPortfolioRows()` pasó a
// ser LA definición del estado y `copFamilyRisk()` LA definición pura del semáforo,
// y todo lo demás se volvió consumidor. El planificador no tenía eso: cada pantalla
// (HOY, Panel, Consumibles, la ETA de COP15) rebuscaba en `tpState.weeklyPlans` con
// su propio criterio, y por eso HOY podía dictar el día con un plan de hace tres
// semanas.
//
//   tpWeekBoardRows(opts)     LA definición del estado de la semana. Memoizada.
//   tpWeekItemRisk(row, ctx)  LA definición del semáforo de UNA prueba. PURA.
//
// El semáforo hereda las reglas de honestidad del CoP: es un aviso interno, no un
// juicio, y sin información no se pinta verde.
// ═══════════════════════════════════════════════════════════════════════════════

var TP_WORKDAYS_DEFAULT = { dom:false, lun:true, mar:true, mie:true, jue:true, vie:true, sab:false };

/** Días laborables aplicables a un plan: los suyos congelados → los de la UI → el default. */
function tpWorkDaysFor(plan) {
    if (plan && plan.workDays && typeof plan.workDays === 'object') return plan.workDays;
    if (window._tpWorkDays && typeof window._tpWorkDays === 'object') return window._tpWorkDays;
    return TP_WORKDAYS_DEFAULT;
}

/** El día EFECTIVO de prueba. `testDay` sigue siendo el plan vigente; esto solo lo lee. */
function tpItemDay(item) { return (item && item.testDay) || null; }

/**
 * "Movida" es DERIVADO, nunca una bandera que mantener sincronizada.
 * `plannedTestDay` es una SOMBRA: se estampa una vez al generar y jamás se reescribe.
 */
function tpItemMoved(item) {
    return !!(item && item.plannedTestDay && item.plannedTestDay !== item.testDay);
}

/**
 * La identidad de FAMILIA en una línea. Los mismos campos que tpFamilyKeyForCfg.
 * `tpConfigBadges` emite hasta 9 chips y el `desc` mide 58-84 caracteres: en una
 * tarjeta de columna eso es ilegible. Aquí se parte donde importa.
 */
function tpConfigShortName(cfg) {
    if (!cfg) return '';
    var c = cfg;
    if (!c.my && c.desc) {
        var f = tpConfigByDesc(c.desc);
        if (f) c = Object.assign({}, f, cfg);
    }
    var partes = [];
    if (c.mod) partes.push(c.mod);
    var motor = [c.eng, (c.engpkg && c.engpkg !== '0') ? c.engpkg : ''].filter(Boolean).join(' ');
    if (motor) partes.push(motor);
    if (c.tx) partes.push(c.tx);
    // El catálogo trae `my` como '26' en unas filas y '26 MODEL' en otras: sufijar a
    // ciegas producía '26 MODELMY'.
    if (c.my) partes.push(/^\d+$/.test(String(c.my).trim()) ? c.my + 'MY' : c.my);
    return partes.join(' · ') || (c.desc || '').slice(0, 40);
}

/**
 * Lo que distingue a la VARIANTE — exactamente lo que una sustitución puede cambiar
 * (_tpFlexFields). El rin no es decoración: es el dato de la decisión al sustituir.
 */
function tpConfigVariantTag(cfg) {
    if (!cfg) return '';
    var c = cfg;
    if (!c.my && c.desc) {
        var f = tpConfigByDesc(c.desc);
        if (f) c = Object.assign({}, f, cfg);
    }
    var out = [];
    var ep = (typeof tpEpLabel === 'function') ? tpEpLabel(c.ep) : '';
    if (ep) out.push(ep);
    if (c.body) out.push(c.body);
    if (c.drv && c.drv !== '2WD') out.push(c.drv);
    if (c.tire) out.push(c.tire);
    return out.join(' · ');
}

var TP_RISK_LABEL = {
    hecha:      { icon: '✅', text: 'Hecha' },
    ok:         { icon: '⬜', text: 'En tiempo' },
    atencion:   { icon: '⚠️', text: 'Atención' },
    riesgo:     { icon: '🔴', text: 'En riesgo' },
    'sin-datos':{ icon: '❔', text: 'Sin información' }
};

/**
 * LA definición del semáforo de UNA prueba. PURA: recibe la fila y el contexto, no
 * toca el DOM ni `tpState`, así que se puede probar en Node.
 *
 * `ctx = {todayIdx, weekIsPast, weekIsFuture, dayLoad:{dia:n}, perSlot}`.
 * `todayIdx` es el índice en TP_DAY_ORDER, o -1 si la semana no es la actual.
 *
 * Honestidad, igual que copFamilyRisk: sin día asignado NUNCA es verde, y el nivel
 * es un aviso interno anticipado — no dice que la prueba vaya a fallar.
 */
function tpWeekItemRisk(row, ctx) {
    ctx = ctx || {};
    var razones = [];
    if (!row) return { level: 'sin-datos', reasons: [{ code: 'sin-fila', text: 'Sin datos' }] };
    if (row.done) return { level: 'hecha', reasons: [] };

    var dia = row.testDay;
    if (!dia) {
        razones.push({ code: 'sin-dia', text: 'Sin día asignado: no cabe en los pares de esta semana' });
        return { level: 'atencion', reasons: razones };
    }

    var idx = TP_DAY_ORDER.indexOf(dia);
    var hoy = (typeof ctx.todayIdx === 'number') ? ctx.todayIdx : -1;

    // El preacondicionamiento tiene que existir y ser laborable: si no, el soak no cuadra
    // y la prueba no se puede correr aunque el día de prueba esté libre.
    if (!row.preconDay) {
        razones.push({ code: 'sin-precon', text: 'Sin día de preacondicionamiento' });
    } else if (ctx.workDays && ctx.workDays[row.preconDay] === false) {
        razones.push({ code: 'precon-no-laborable', text: 'El preacondicionamiento cae en un día no laborable' });
    } else if (row.gapDays) {
        var pi = TP_DAY_ORDER.indexOf(row.preconDay);
        if (pi >= 0 && idx - pi !== row.gapDays) {
            razones.push({ code: 'soak-no-cuadra',
                           text: row.soakHours + ' h de reposo piden ' + row.gapDays + ' día(s) entre preacon y prueba; el plan tiene ' + (idx - pi) });
        }
    }

    if (ctx.dayLoad && ctx.perSlot && (ctx.dayLoad[dia] || 0) > ctx.perSlot) {
        razones.push({ code: 'sobrecupo', text: 'Ese día tiene ' + ctx.dayLoad[dia] + ' pruebas y el laboratorio corre ' + ctx.perSlot });
    }

    if (ctx.weekIsPast || (hoy >= 0 && idx < hoy)) {
        razones.push({ code: 'vencida', text: 'Su día ya pasó y sigue pendiente' });
        return { level: 'riesgo', reasons: razones };
    }

    if (hoy >= 0 && !row.vehicle) {
        var pi2 = row.preconDay ? TP_DAY_ORDER.indexOf(row.preconDay) : idx;
        if (pi2 >= 0 && pi2 <= hoy) {
            razones.push({ code: 'sin-vehiculo', text: 'Su preacondicionamiento era hoy o antes y no hay vehículo dado de alta' });
            return { level: 'riesgo', reasons: razones };
        }
        if (pi2 === hoy + 1) razones.push({ code: 'precon-manana', text: 'Se preacondiciona mañana y aún no hay vehículo' });
    }

    if (razones.some(function(r) { return r.code === 'soak-no-cuadra' || r.code === 'precon-no-laborable' || r.code === 'sobrecupo'; })) {
        return { level: 'atencion', reasons: razones };
    }
    return { level: razones.length ? 'atencion' : 'ok', reasons: razones };
}

var _tpBoardCache = { key: '', data: null };
function tpBoardInvalidate() { _tpBoardCache = { key: '', data: null }; }

/**
 * LA definición del estado de la semana. Une plan + soak resuelto + vehículos de
 * COP15 + testedList + riesgo. Todo consumidor nuevo la llama en vez de rebuscar
 * en `weeklyPlans` por su cuenta.
 *
 * opts.weekDate  — lunes a mostrar. Por default, la semana EN CURSO.
 * opts.planId    — un plan concreto (gana sobre weekDate).
 *
 * Memoizada obligatoriamente (patrón `_copRev` del CoP): la lee HOY en cada render.
 */
function tpWeekBoardRows(opts) {
    opts = opts || {};
    var hoyD = new Date();
    var monHoy = (typeof _tpMonday === 'function' && typeof _tpFmtDate === 'function')
                 ? _tpFmtDate(_tpMonday(hoyD)) : null;
    var quiero = opts.weekDate || monHoy;
    var clave = (opts.planId || '') + '|' + (quiero || '') + '|' + (tpState._lastSave || 0) + '|' +
                ((typeof db === 'object' && db && db.vehicles) ? db.vehicles.length : 0) + '|' +
                (window._tpVehRev || 0);
    if (_tpBoardCache.key === clave && _tpBoardCache.data) return _tpBoardCache.data;

    tpEnsurePlanIds();
    var planes = tpState.weeklyPlans || [];
    var planIdx = -1;
    var _vig = null;
    if (opts.planId) planIdx = tpFindPlanIndexById(opts.planId);
    if (planIdx < 0) {
        // v23: el plan de la semana es el VIGENTE (aceptado primero), no el ÚLTIMO del
        // arreglo con esa fecha. Cada "Generar" empuja un plan nuevo, así que lo normal
        // es el aceptado + N propuestas viejas: el tablero mostraba la propuesta más
        // reciente mientras el Gantt (que sí resolvía bien desde v20.10) mostraba el
        // aceptado. Dos pantallas, dos verdades, sobre el mismo lunes.
        _vig = tpWeekPlanFor(quiero);
        if (_vig) planIdx = _vig.planIdx;
    }
    var plan = planIdx >= 0 ? planes[planIdx] : null;
    var workDays = tpWorkDaysFor(plan);
    var perSlot = Math.max(1, parseInt(tpState.vehiclesPerSlot, 10) || 1);
    var weekDate = plan ? plan.weekDate : quiero;

    // ¿Qué día de la semana es hoy DENTRO de esta semana? -1 si no es la semana actual.
    var todayIdx = (weekDate && monHoy && weekDate === monHoy) ? hoyD.getDay() : -1;
    var weekIsPast   = !!(weekDate && monHoy && weekDate < monHoy);
    var weekIsFuture = !!(weekDate && monHoy && weekDate > monHoy);

    // Carga por día, para detectar sobrecupo.
    var dayLoad = {};
    (plan && plan.items || []).forEach(function(it) {
        var d = tpItemDay(it); if (d) dayLoad[d] = (dayLoad[d] || 0) + 1;
    });

    // [2.30.0] Una prueba histórica (VETS, anterior a la plataforma) no respalda filas del plan.
    var vehiculos = (typeof db === 'object' && db && Array.isArray(db.vehicles))
        ? db.vehicles.filter(function(v) { return !(typeof vehicleIsHistoric === 'function' && vehicleIsHistoric(v)); }) : [];
    var ctx = { todayIdx: todayIdx, weekIsPast: weekIsPast, weekIsFuture: weekIsFuture,
                dayLoad: dayLoad, perSlot: perSlot, workDays: workDays };

    // Un vehículo no puede acreditar dos filas (ver abajo). Los vínculos EXPLÍCITOS
    // (`item.linkedVehicleId`) se precargan ANTES de resolver ninguna fila, y de
    // TODAS las semanas, no solo esta — si no, una fila auto-resuelta podía "ganarle"
    // el vehículo a una vinculada a mano, o mostrar en esta semana un VIN cuyo
    // vínculo real vive en otra. El vínculo explícito SIEMPRE gana.
    var _usados = {};
    Object.keys(_tpVehicleLinksElsewhere(null)).forEach(function(id) { _usados[id] = true; });
    var rows = (plan && plan.items || []).map(function(item, itemIdx) {
        var cfg = tpConfigByDesc(item.desc) || item;
        var soak = tpSoakHoursFor(cfg);
        // El soak CONGELADO en el item manda: si la tabla cambia, un plan ya publicado
        // no debe empezar a mentir sobre con qué reposo se armó.
        var horas = (typeof item.soakHours === 'number' && item.soakHours > 0) ? item.soakHours : soak.hours;
        var fuente = item.soakSource || soak.source;

        // El vehículo de esta fila.
        //
        // v20.1: el vínculo EXPLÍCITO manda (`item.linkedVehicleId`, puesto a mano desde
        // "🔗 Vincular"). Si no lo hay, se resuelve por configuración, pero **REPARTIENDO**:
        // dos pruebas de la MISMA configuración en la misma semana —que es justo lo que el
        // laboratorio necesita hacer— apuntaban las dos al mismo vehículo y la segunda
        // parecía tener uno cuando no lo tenía. `_usados` garantiza que cada vehículo
        // acredite a lo sumo una fila.
        var veh = null;
        if (item.linkedVehicleId != null) {
            veh = vehiculos.find(function(v) { return v && v.id == item.linkedVehicleId; }) || null;
        }
        if (!veh) {
            var _arch = null;
            for (var k = vehiculos.length - 1; k >= 0; k--) {
                var v = vehiculos[k];
                if (!v || v.configCode !== item.desc) continue;
                if (_usados[v.id]) continue;
                // [v20.8] Un liberado solo respalda una fila YA completada: un archivado
                // es una prueba que ya ocurrió, y si esta fila fuera esa prueba estaría
                // marcada (tpCreditReleaseToWeek la marca al liberar). Prestárselo a
                // una fila pendiente pintaba el mismo VIN "liberado" en dos semanas
                // distintas con una sola prueba real de por medio.
                if (v.status === 'archived') { if (!_arch && item.completed) _arch = v; continue; }
                veh = v; break;
            }
            if (!veh) veh = _arch;
        }
        if (veh) _usados[veh.id] = true;
        var stage = (veh && typeof cascadeVehicleStage === 'function') ? cascadeVehicleStage(veh) : null;
        var eta   = (veh && typeof cascadeVehicleETA === 'function') ? cascadeVehicleETA(veh) : null;

        var row = {
            // v23: `planIdx`/`itemIdx` siguen aquí para los consumidores viejos, pero
            // TODO onclick generado usa `planId`/`uid` — un índice deja de ser válido
            // en cuanto el arreglo cambia bajo los pies (issue #126).
            planIdx: planIdx, planId: plan ? tpPlanId(plan) : null, itemIdx: itemIdx,
            uid: item.uid || null, item: item,
            cfg: cfg, desc: item.desc,
            shortName: tpConfigShortName(cfg), variantTag: tpConfigVariantTag(cfg),
            rgn: cfg.rgn || item.rgn, reg: cfg.reg || item.reg,
            testDay: tpItemDay(item), preconDay: item.preconDay || null,
            plannedTestDay: item.plannedTestDay || null, moved: tpItemMoved(item),
            soakHours: horas, soakSource: fuente, gapDays: tpSoakGapDays(horas),
            spanDays: (function() {
                var pi = item.preconDay ? TP_DAY_ORDER.indexOf(item.preconDay) : -1;
                var ti = item.testDay ? TP_DAY_ORDER.indexOf(item.testDay) : -1;
                return (pi >= 0 && ti >= pi) ? TP_DAY_ORDER.slice(pi, ti + 1) : [];
            })(),
            done: !!item.completed, declared: !!item.declared,
            unplanned: !!item.unplanned, origin: item.origin || null,
            purpose: item.purpose || null, actualPurpose: item.actualPurpose || null,
            substituted: !!item.substituted, substitution: item.substitution || null,
            carriedOver: !!item.carriedOver, manual: !!item.manual,
            vehicle: veh && vehicleIsLive(veh) ? veh : null,
            // v20.1: `vehicle` sigue significando "vivo, en curso" — de eso dependen el
            // semáforo y la ETA. Pero el vehículo RESUELTO se expone aparte: con dos
            // pruebas idénticas la segunda suele quedar cubierta por uno ya liberado, y
            // sin esto la tarjeta se veía vacía como si nadie la hubiera corrido.
            vehicleAny: veh || null,
            vehicleArchived: !!(veh && veh.status === 'archived'),
            linkedVehicle: (item.linkedVehicleId != null && veh) ? veh : null,
            linkedManually: item.linkedVehicleId != null,
            stage: stage, eta: eta
        };
        row.state = row.done ? (row.declared ? 'declarada' : 'hecha')
                  : row.vehicle ? 'encurso'
                  : row.substituted ? 'sustituida' : 'pendiente';
        row.risk = tpWeekItemRisk(row, ctx);
        return row;
    });

    // Columnas: un día laborable cada una. Las tarjetas viven UNA sola vez, en su
    // columna de PRUEBA — duplicarlas en la de preacon obliga a averiguar cuál es cuál
    // y vuelve ambiguo el arrastre. El preacon se ve en el medidor de carga de su
    // columna y en la tira de días de la tarjeta.
    var lunes = weekDate ? new Date(weekDate + 'T00:00:00') : null;
    // [3.28.0] La semana día por día: cuántas pruebas lleva cada día, sus otras actividades
    // y el asueto (que se ve como columna, sin pruebas, para que no parezca que falta).
    var _sm = weekDate ? tpWeekSetupModelFor(weekDate) : null;
    var _sd = {};
    if (_sm) _sm.days.forEach(function(x) { _sd[x.key] = x; });
    var dias = TP_DAY_ORDER.filter(function(d) {
        return workDays[d] || (_sd[d] && _sd[d].off && TP_WEEK_STRIP_DAYS.indexOf(d) >= 0);
    }).map(function(d) {
        var off = TP_DAY_ORDER.indexOf(d);         // dom=0 … sab=6, y `lunes` es lun
        var fecha = null;
        if (lunes && !isNaN(lunes.getTime())) {
            fecha = new Date(lunes); fecha.setDate(lunes.getDate() + (off === 0 ? 6 : off - 1));
        }
        return {
            key: d, label: TP_DAY_LABELS[d],
            date: fecha && typeof _tpFmtDate === 'function' ? _tpFmtDate(fecha) : null,
            dayNum: fecha ? fecha.getDate() : null,
            isToday: todayIdx >= 0 && TP_DAY_ORDER[todayIdx] === d,
            isPast: todayIdx >= 0 ? TP_DAY_ORDER.indexOf(d) < todayIdx : weekIsPast,
            rows: rows.filter(function(r) { return r.testDay === d; }),
            preconCount: rows.filter(function(r) { return r.preconDay === d; }).length,
            perSlot: (_sm && _sm.stored && _sd[d]) ? _sd[d].slots : perSlot,
            off: !!(_sd[d] && _sd[d].off), acts: (_sd[d] && _sd[d].acts) || [], note: (_sd[d] && _sd[d].note) || ''
        };
    });

    // v20.1: dos pruebas de la MISMA configuración en la semana son legítimas (dos
    // vehículos idénticos). Se numeran "1 de 2", "2 de 2" para que se distingan en el
    // tablero en vez de parecer un error de captura.
    var _cuenta = {};
    rows.forEach(function(r) { _cuenta[r.desc] = (_cuenta[r.desc] || 0) + 1; });
    var _visto = {};
    rows.forEach(function(r) {
        if (_cuenta[r.desc] < 2) return;
        _visto[r.desc] = (_visto[r.desc] || 0) + 1;
        r.dupOf = r.desc; r.dupIdx = _visto[r.desc]; r.dupTotal = _cuenta[r.desc];
    });

    var out = {
        plan: plan, planIdx: planIdx, planId: plan ? tpPlanId(plan) : null,
        weekDate: weekDate, monHoy: monHoy,
        isCurrentWeek: !!(weekDate && monHoy && weekDate === monHoy),
        weekIsPast: weekIsPast, weekIsFuture: weekIsFuture,
        accepted: !!(plan && plan.accepted),
        // Propuestas de ESTA misma semana que no son la vigente. Se declaran para poder
        // limpiarlas: hasta v22.7 se acumulaban sin que ninguna pantalla lo dijera.
        otrosPlanes: (_vig && _vig.otros) ? _vig.otros.length : 0,
        workDays: workDays, perSlot: perSlot, todayIdx: todayIdx, ctx: ctx,
        days: dias, rows: rows,
        unscheduled: rows.filter(function(r) { return !r.testDay; }),
        kpis: {
            // v23: `planeadas` es el COMPROMISO — no incluye lo que entró solo al
            // liberar. Sumarlas haría que el plan pareciera haber previsto algo que
            // nadie previó, que es justo lo que un plan no debe decir.
            planeadas: rows.filter(function(r) { return !r.unplanned; }).length,
            noPlaneadas: rows.filter(function(r) { return r.unplanned; }).length,
            hechas: rows.filter(function(r) { return r.done; }).length,
            declaradas: rows.filter(function(r) { return r.done && r.declared; }).length,
            encurso: rows.filter(function(r) { return r.state === 'encurso'; }).length,
            movidas: rows.filter(function(r) { return r.moved; }).length,
            riesgo: rows.filter(function(r) { return r.risk.level === 'riesgo'; }).length,
            atencion: rows.filter(function(r) { return r.risk.level === 'atencion'; }).length,
            capMax: tpWeekCapacity(workDays).max
        }
    };
    _tpBoardCache = { key: clave, data: out };
    return out;
}

/**
 * Mover una prueba de día — NO EXISTÍA NINGUNA función que cambiara el día de una
 * prueba, y por eso el único vocabulario del sistema era `completed` sí/no: no había
 * forma de decir "esto se recorrió al jueves".
 *
 * Deriva hacia atrás el preacondicionamiento legal con tpSlotsForSoak. Si no existe
 * ninguno, RECHAZA CON EL MOTIVO ESCRITO en vez de mover a un día imposible: ese
 * rechazo con nombre es justo el valor de derivar del soak real.
 *
 * `undoPush('testplan', …)` — NUNCA 'tp': undoPush solo conoce cop15/testplan/
 * inventory y 'tp' sería un no-op silencioso (la trampa que documenta el CoP).
 */
function tpMoveItemToDay(weekIdx, itemIdx, day, opts) {
    opts = opts || {};
    var _n = _tpIdx(weekIdx, itemIdx);
    if (!_n) return { ok: false, reason: 'No se encontró esa prueba (el plan cambió).' };
    weekIdx = _n.weekIdx; itemIdx = _n.itemIdx;
    var plan = _n.plan;
    var item = _n.item;
    if (item.testDay === day) return { ok: false, reason: 'Ya está en ese día.' };

    var workDays = tpWorkDaysFor(plan);
    if (!workDays[day]) return { ok: false, reason: TP_DAY_LABELS[day] + ' no es día laborable esta semana.' };

    var cfg = tpConfigByDesc(item.desc) || item;
    var horas = (typeof item.soakHours === 'number' && item.soakHours > 0) ? item.soakHours : tpSoakHoursFor(cfg).hours;
    var par = tpSlotsForSoak(horas, workDays).filter(function(s) { return s.test === day; })[0];
    if (!par) {
        // El motivo con nombre: qué soak, y qué día sí se puede.
        var posibles = tpSlotsForSoak(horas, workDays).filter(function(s) { return !s.spillsNextWeek; });
        var sugerido = posibles.map(function(s) { return TP_DAY_LABELS[s.test]; }).join(', ');
        return { ok: false,
                 reason: horas + ' h de reposo no caben antes del ' + TP_DAY_LABELS[day] + '.' +
                         (sugerido ? ' Con este soak los días posibles son: ' + sugerido + '.' : ' Con este soak no hay ningún día posible esta semana.'),
                 candidates: posibles.map(function(s) { return s.test; }) };
    }

    var perSlot = Math.max(1, parseInt(tpState.vehiclesPerSlot, 10) || 1);
    var ocupado = plan.items.filter(function(it, i) { return i !== itemIdx && it.testDay === day; }).length;
    if (ocupado >= perSlot && !opts.overCapacity) {
        return { ok: false, full: true, occupied: ocupado, perSlot: perSlot,
                 reason: TP_DAY_LABELS[day] + ' ya tiene ' + ocupado + ' prueba(s) y el laboratorio corre ' + perSlot + '.' };
    }

    if (typeof undoPush === 'function') undoPush('testplan', 'Mover prueba de día');

    // SOMBRA: se estampa una vez y jamás se reescribe. "Movida" se DERIVA comparándola.
    if (!item.plannedTestDay) { item.plannedTestDay = item.testDay; item.plannedPreconDay = item.preconDay; }
    // Y el soak con el que se resolvió, congelado: si mañana cambia la tabla, el plan
    // no debe empezar a decir otra cosa sobre cómo se armó.
    item.soakHours = horas;
    if (!item.soakSource) item.soakSource = tpSoakHoursFor(cfg).source;

    var deDia = item.testDay;
    item.testDay = par.test; item.preconDay = par.precon;
    item.testLabel = par.testLabel; item.preconLabel = par.preconLabel;
    item.unscheduled = false;
    if (ocupado >= perSlot) item.overCapacity = true; else delete item.overCapacity;

    if (!Array.isArray(item.moves)) item.moves = [];
    item.moves.push({
        from: deDia || null, to: par.test, at: new Date().toISOString(),
        by: (typeof authGetCurrentUser === 'function' && authGetCurrentUser()) ? authGetCurrentUser().name : '',
        reason: opts.reason || '', via: opts.via || 'ui'
    });
    if (item.moves.length > 10) item.moves = item.moves.slice(-10);   // append-only con tope

    tpBoardInvalidate();
    _tpTouchPlan(weekIdx);
    if (typeof auditLog === 'function') {
        auditLog('tp', 'week_item_moved', { type: 'plan', label: item.desc },
                 (TP_DAY_LABELS[deDia] || '—') + ' → ' + TP_DAY_LABELS[par.test] +
                 ' · preacon ' + TP_DAY_LABELS[par.precon] + ' · ' + horas + ' h de reposo' +
                 (item.overCapacity ? ' · SOBRE CUPO' : ''));
    }
    return { ok: true, from: deDia, to: par.test, precon: par.precon, overCapacity: !!item.overCapacity };
}

// ═══════════════════════════════════════════════════════════════════════════════
// [v20] MI SEMANA — la pantalla
//
// `tpRenderWeekly` era UN SOLO innerHTML de 223 líneas que hacía cuatro trabajos:
// configurar, ponderar, previsualizar y mostrar el plan — y EL PLAN era el último
// bloque, a 2062 px de alto. "El plan sale hasta el mero fondo", literal.
//
// Aquí el plan es lo PRIMERO y lo único: una columna por día laborable. Con
// capacidad de 4-8 pruebas son 1-2 tarjetas por columna y cabe en una pantalla.
// ═══════════════════════════════════════════════════════════════════════════════

/** [3.47.0] El lunes de una semana como se dice: '2026-12-21' → '21 dic' (con año si no es el actual). PURA. */
function tpWeekLabel(iso, thisYear) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
    if (!m) return '—';
    var y = thisYear || new Date().getFullYear();
    return Number(m[3]) + ' ' + ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'][Number(m[2]) - 1] +
           (Number(m[1]) === y ? '' : ' ' + m[1]);
}

/** Semana que está mirando el tablero. Vive en window: es estado de vista, no dato. */
function tpBoardWeekDate() {
    if (window._tpBoardWeek) return tpMondayIso(window._tpBoardWeek) || window._tpBoardWeek;
    try { return _tpFmtDate(_tpMonday(new Date())); } catch (e) { return null; }
}
function tpBoardShiftWeek(deltaSemanas) {
    var sig = tpIsoAddDays(tpBoardWeekDate(), deltaSemanas * 7);
    if (!sig) return;
    window._tpBoardWeek = sig;
    tpBoardInvalidate();
    _tpBoardRepaint();
}
function tpBoardGoToday() { window._tpBoardWeek = null; tpBoardInvalidate(); _tpBoardRepaint(); }

/**
 * Repinta SOLO el tablero. Nunca tpRender(): eso repinta la pestaña entera y
 * resetea el scroll, que es media queja del usuario.
 */
function _tpBoardRepaint() {
    tpBoardInvalidate();
    // El anfitrión se guarda al pintar: `tabCacheSwitch` crea un contenedor propio por
    // pestaña, así que no hay un id fijo al que agarrarse desde fuera.
    var host = window._tpMyWeekHost;
    if (!host || !host.isConnected) { tpRender(); return; }
    tpRenderMyWeek(host);
}

var TP_STATE_CHIP = {
    pendiente:  { icon: '⬜', label: 'Pendiente' },
    encurso:    { icon: '🔬', label: 'En curso' },
    hecha:      { icon: '✅', label: 'Hecha' },
    declarada:  { icon: '✋', label: 'Declarada' },
    sustituida: { icon: '🔄', label: 'Sustituida' }
};

/** La tira de 7 días de la tarjeta: preacon · reposo · prueba. Autocontenida. */
function _tpWeekSpanHTML(row, workDays) {
    var pi = row.preconDay ? TP_DAY_ORDER.indexOf(row.preconDay) : -1;
    var ti = row.testDay ? TP_DAY_ORDER.indexOf(row.testDay) : -1;
    var h = '<div class="tp-week-span" role="img" aria-label="' +
            (row.preconDay ? 'Preacondiciona ' + TP_DAY_LABELS[row.preconDay] + ', ' : '') +
            row.soakHours + ' horas de reposo' +
            (row.testDay ? ', prueba ' + TP_DAY_LABELS[row.testDay] : '') + '">';
    TP_DAY_ORDER.forEach(function(d, i) {
        var cls = 'tp-week-span-cell';
        var txt = TP_DAY_SHORT[d] || d;
        if (!workDays[d]) cls += ' tp-week-span-cell--off';
        if (i === pi) { cls += ' tp-week-span-cell--pre'; txt = 'P'; }
        else if (i === ti) { cls += ' tp-week-span-cell--test'; txt = 'T'; }
        else if (pi >= 0 && ti > pi && i > pi && i < ti) { cls += ' tp-week-span-cell--soak'; txt = '·'; }
        h += '<span class="' + cls + '" title="' + TP_DAY_LABELS[d] + '">' + txt + '</span>';
    });
    h += '<span class="tp-week-span-note">' + row.soakHours + ' h</span>';
    return h + '</div>';
}

function _tpWeekCardHTML(row, workDays, opts) {
    opts = opts || {};
    var chip = TP_STATE_CHIP[row.state] || TP_STATE_CHIP.pendiente;
    var mods = [];
    if (row.done) mods.push('tp-week-card--done');
    if (row.risk.level === 'riesgo') mods.push('tp-week-card--risk');
    else if (row.risk.level === 'atencion') mods.push('tp-week-card--warn');
    if (row.unplanned) mods.push('tp-week-card--unplanned');
    if (row.moved) mods.push('tp-week-card--moved');
    if (row.substituted) mods.push('tp-week-card--subst');

    // v23: los atributos y los onclick llevan IDENTIDAD, no índices. `_tpRef` es
    // literalmente lo que se interpola en cada handler generado.
    var _p = row.planId || row.planIdx, _i = row.uid || row.itemIdx;
    var _ref = "'" + _p + "','" + _i + "'";
    var h = '<div class="tp-week-card ' + mods.join(' ') + '" data-plan="' + _p + '" data-item="' + _i + '">';
    h += '<div class="tp-week-card-top">';
    // El asa. La TARJETA no puede ser el <button> (contiene botones), así que el origen del
    // arrastre y del teclado es este elemento — el mismo patrón que conserva v17.8.
    if (!row.done && !opts.readOnly) {
        h += '<button type="button" class="tp-week-grip" ' +
             // Separador '::' y no ':' — un planId lleva fechas con guiones y un
             // `Date.now()`, y partir por ':' rompería en cuanto cambie el formato.
             'data-drag-id="' + _p + '::' + _i + '" ' +
             'data-drag-cell="' + (row.testDay || '_sin') + '" ' +
             'aria-label="Mover ' + (row.shortName || row.desc) + '. Enter para seleccionar y elegir otro día." ' +
             'title="' + (row.moved ? 'Planeada para ' + (TP_DAY_LABELS[row.plannedTestDay] || '—') + '. ' : '') +
             'Arrastra (mantén pulsado) o pulsa Enter para mover a otro día">⠿</button>';
    }
    h += '<button class="tp-week-check" onclick="tpToggleWeeklyItem(' + _ref + ');_tpBoardRepaint();" ' +
         'title="' + (row.done ? 'Quitar la palomita' : 'Marcar como hecha (queda registrada como declarada a mano)') + '" ' +
         'aria-pressed="' + (row.done ? 'true' : 'false') + '">' + chip.icon + '</button>';
    var _nom = row.shortName || row.desc;
    h += '<div class="tp-week-card-id">' +
         // El nombre se recorta a una línea (v23), así que el completo va en el title.
         '<div class="tp-week-name" title="' + _tpQ(row.desc || _nom) + '">' + _nom + '</div>' +
         (row.variantTag ? '<div class="tp-week-variant" title="' + _tpQ(row.variantTag) + '">' + row.variantTag + '</div>' : '') +
         '</div>';
    if (row.rgn) h += '<span class="tp-week-rgn" style="--rgn:' + tpRegionColor(row.rgn) + '">' + row.rgn + '</span>';
    h += '</div>';

    h += _tpWeekSpanHTML(row, workDays || tpWorkDaysFor(null));

    var marcas = [];
    // v20.1: "movida desde el martes" YA NO se pinta en la tarjeta. Que el plan se
    // reacomode es normal, no una excepción que haya que señalar todos los días: el
    // aviso era ruido en la pantalla que más se mira. El registro NO se pierde — sigue
    // en `moves[]` (append-only), en la auditoría, y a la vista en el menú ⋯ y en el
    // título del asa. El borde punteado de la tarjeta lo insinúa sin gritarlo.
    if (row.item && row.item.activity === 'correlacion') {
        marcas.push('<span class="tp-week-flag tp-week-flag--purpose" title="Ocupa un lugar de la celda; no es una configuración del plan, así que no cuenta para el REQ ni para el CoP.">🎯 correlación · no cuenta para REQ/CoP</span>');
    } else if (row.purpose && !/^(COP|EO)-Emisiones$/.test(row.purpose)) {
        marcas.push('<span class="tp-week-flag tp-week-flag--purpose" title="Tipo de actividad. Las de emisiones no llevan chip: son el caso normal.">🏷 ' + row.purpose + '</span>');
    }
    if (row.unplanned) marcas.push('<span class="tp-week-flag tp-week-flag--unplanned" title="Se liberó una prueba de esta configuración y no había fila que la registrara: entró sola. Se puede quitar del plan sin perder la evidencia.">⚡ no planeada</span>');
    if (row.declared) marcas.push('<span class="tp-week-flag tp-week-flag--declared" title="Sin vehículo liberado que la respalde">✋ declarada a mano</span>');
    if (row.carriedOver) marcas.push('<span class="tp-week-flag">🔄 viene de la cola</span>');
    // 2.0.0: una config del catálogo que el CSV de producción no trae — se corre, pero no
    // tiene REQ ni cuenta para la cobertura. Se declara para que nadie lo descubra tarde.
    var _cfgRow = tpConfigByDesc(row.desc || (row.item && row.item.desc));
    if (_cfgRow && _cfgRow._catalogOnly) marcas.push('<span class="tp-week-flag tp-week-flag--warn" title="Esta configuración está en el catálogo del Alta pero no en el plan de producción importado: no tiene REQ y no cuenta para la cobertura.">📦 sin volumen</span>');
    if (row.substituted) {
        // [2.27.0] Qué se corrió en su lugar, a la vista: "sustituida" a secas obligaba a abrir el menú.
        var _sd = (row.substitution && row.substitution.differences) || [];
        marcas.push('<span class="tp-week-flag tp-week-flag--subst" title="' +
                    _tpQ(_sd.map(function(d) { return d.label + ': ' + d.planned + ' → ' + d.actual; }).join(' · ')) + '">🔄 sustituida' +
                    (_sd.length ? ' · ' + _sd.map(function(d) { return d.actual; }).join(' · ') : '') + '</span>');
    }
    if (row.item && row.item.overCapacity) marcas.push('<span class="tp-week-flag tp-week-flag--warn">⬆ sobre cupo</span>');
    if (row.dupOf) marcas.push('<span class="tp-week-flag" title="Otra prueba de la misma configuración esta semana">⧉ ' + row.dupIdx + ' de ' + row.dupTotal + '</span>');
    // [3.14.0] Hay una unidad de esta configuración en el laboratorio (celda o acondicionamiento).
    if (!row.vehicleAny && !(row.item && row.item.completed) && typeof siteConfigsOnSite === 'function') {
        var _onSite = siteConfigsOnSite()[row.desc || (row.item && row.item.desc)] || 0;
        if (_onSite) marcas.push('<span class="tp-week-flag tp-week-flag--live" title="Unidad de esta configuración en el laboratorio (Consumibles → 🗺️ Cuarto → 🚗 Laboratorio)">📍 ' + (_onSite > 1 ? _onSite + ' unidades' : 'unidad') + ' en sitio</span>');
    }
    if (row.vehicleAny && row.stage) {
        var _v = row.vehicleAny;
        marcas.push('<span class="tp-week-flag tp-week-flag--live"' +
            (row.linkedManually ? ' title="Vinculada a mano"' : '') + '>' +
            (row.linkedManually ? '🔗 ' : row.vehicleArchived ? '✅ ' : '🔬 ') +
            (_v.vin ? '…' + String(_v.vin).slice(-6) + ' · ' : '') +
            (row.vehicleArchived ? 'liberado' : row.stage.label + ' (' + row.stage.index + '/' + row.stage.total + ')') +
            '</span>');
    }
    row.risk.reasons.forEach(function(r) {
        marcas.push('<span class="tp-week-flag tp-week-flag--' + (row.risk.level === 'riesgo' ? 'risk' : 'warn') + '">' +
                    (row.risk.level === 'riesgo' ? '🔴' : '⚠️') + ' ' + r.text + '</span>');
    });
    if (marcas.length) h += '<div class="tp-week-flags">' + marcas.join('') + '</div>';

    // [2.27.0] Una prueba liberada de la semana que puede ser la de esta fila: un toque.
    var _sg = !opts.readOnly && opts.suggest ? opts.suggest[row.planId + '::' + row.uid] : null;
    if (_sg) {
        h += '<button class="tp-week-suggest" onclick="tpDoLinkVehicle(' + _ref + ',' + JSON.stringify(_sg.vehicle.id) + ',true)" ' +
             'title="' + _tpQ(_tpSuggestReasonText(_sg)) + '">💡 ¿Es …' + String(_sg.vehicle.vin || '').slice(-6) + '? ' +
             (_sg.cand.fit.level === 'exacta' ? 'Misma configuración' : tpFitDiffText(_sg.cand.fit)) +
             ' · <strong>Acreditar</strong></button>';
    }

    if (opts.readOnly) return h + '</div>';

    h += '<div class="tp-week-actions">';
    if (!row.done && !row.vehicle) {
        h += '<button class="tp-week-act" onclick="tpStartTestFromPlan(' + _ref + ')" title="Dar de alta el vehículo en Pruebas">▶ Iniciar</button>';
    } else if (row.vehicle) {
        h += '<button class="tp-week-act" onclick="tpOpenVehicleFromPlan(' + row.vehicle.id + ')" title="Abrir el vehículo en Pruebas">🔬 Abrir</button>';
    }
    h += '<button class="tp-week-act" onclick="tpWeekMoveMenu(' + _ref + ')" title="Mover a otro día">↪ Mover</button>';
    h += '<button class="tp-week-act" onclick="tpLinkVehicleMenu(' + _ref + ')" ' +
         'title="Vincular con una prueba ya liberada esta semana">🔗 Vincular</button>';
    h += '<button class="tp-week-act tp-week-act--ghost" onclick="tpWeekCardMenu(' + _ref + ')" title="Más acciones" aria-label="Más acciones">⋯</button>';
    h += '</div>';
    return h + '</div>';
}

// ═══════════════════════════════════════════════════════════════════════════════
// [v23] ARMAR LA SEMANA — dentro de Mi semana, no en otra pestaña
//
// "Armar semana" era una pantalla aparte con ~40 controles: enfoque, tres botones
// de generar distintos, días de asistencia, la cola, las descartadas, las
// obligatorias, 21 deslizadores de ponderación, siete filtros y una vista previa en
// una columna lateral. El usuario lo describió como "muy cluster", y el problema de
// fondo era peor que la densidad: para ver el resultado había que cambiar de
// pantalla, así que la propuesta y el plan nunca se miraban juntos.
//
// Ahora es una tarjeta plegable ENCIMA del tablero, en la misma pantalla. Se abre,
// se mueven cuatro cosas, se ve la propuesta, se genera — y el tablero de abajo ya
// es el resultado. La tarjeta se cierra sola al generar.
//
// Lo que se fue y a dónde:
//  · Los 21 deslizadores de ranking → Reglas, donde ya vivían las de ratio. Una
//    perilla que cambia el orden de TODAS las semanas futuras no va en la pantalla
//    que se abre a diario. `tpBuildPriorityKnobsHTML` ya estaba montado allí.
//  · "⚡ Smart" era `opts.checkInventory` y nada más: ahora es una casilla.
//  · "📅 Generar Mes" escribía CUATRO propuestas de un clic sin preguntar — el
//    segundo sospechoso de "planes que yo no hice". Queda detrás de un diálogo que
//    dice exactamente qué va a crear.
//
// La vista previa sigue siendo `tpRenderPlannerPreview` SIN TOCAR: escribe solo en
// `#tp-planner-preview`, se protege con `if (!host) return` y termina en
// `cascadeInjectTooltipsDeferred`. Pintar la propuesta como un SEGUNDO tablero de
// cinco columnas al lado del real es inusable en un teléfono, que es donde se opera.
// ═══════════════════════════════════════════════════════════════════════════════

/** ¿Está abierta la tarjeta de armar? El colapso vive en uiPref('cards'), como todas. */
function tpArmarAbierto() {
    if (window._tpArmarForce) return true;
    return (typeof uiCardOpen === 'function') ? uiCardOpen('tp-armar', false) : false;
}

/**
 * Abrir el armador sobre una semana concreta. Es el punto de entrada desde HOY,
 * desde el índice de semanas y desde el estado vacío del tablero.
 */
function tpOpenArmar(weekDate) {
    window._tpArmarForce = true;
    if (weekDate) { weekDate = tpMondayIso(weekDate) || weekDate; window._tpBoardWeek = weekDate; window._tpWeekDate = weekDate; }
    if (typeof uiPref === 'function') {
        var c = uiPref('cards') || {}; c['tp-armar'] = true; uiPref('cards', c);
    }
    if (typeof switchPlatform === 'function' && document.getElementById('platform-testplan') &&
        document.getElementById('platform-testplan').style.display === 'none') {
        switchPlatform('testplan');
    }
    if (tpState.activeTab !== 'tp-myweek') { tpSwitchTab('tp-myweek'); }
    else { tpBoardInvalidate(); _tpBoardRepaint(); }
    setTimeout(function() {
        window._tpArmarForce = false;
        var c = document.querySelector('.ui-card[data-armar]');
        if (c && c.scrollIntoView) c.scrollIntoView({ block: 'nearest' });
    }, 300);
}

function tpSetPlannerInventory(on) {
    tpPlannerCfg().checkInventory = !!on;
    tpSave();
    _tpDebouncedPreview();
}

/**
 * El builder de la tarjeta. PURO respecto al DOM: devuelve HTML.
 * [3.28.0] Tres pasos, en el orden en que se decide una semana:
 *   ① La semana — día por día: asueto, pruebas, correlación y otras actividades.
 *   ② Qué probar — mercados (filtros), lo que recomienda la tabla de prioridad y un
 *      selector en cascada para elegir a mano sin buscar en una lista de 300.
 *   ③ Generar.
 */
function tpBuildArmarCardHTML(b) {
    var weekDate = tpMondayIso((b && b.weekDate) || tpBoardWeekDate()) || tpBoardWeekDate();
    var model = tpWeekSetupModelFor(weekDate);
    window._tpWorkDays = model.workDays;
    window._tpWeekDate = weekDate;
    var pCfg = tpPlannerCfg();
    var T = model.totals;

    var body = '<p class="tp-armar-lead">Primero <strong>cómo va a ser la semana</strong> (qué días, cuántas pruebas, ' +
               'qué más hay en la celda); después <strong>qué probar</strong>. Abajo ves en vivo lo que se propondría.</p>';
    body += '<div class="tp-armar-row"><label class="tp-armar-field"><span>Semana del</span>' +
            '<input type="date" id="tp-weekly-date" class="tp-select" value="' + (weekDate || '') + '" ' +
            'onchange="window._tpWeekDate=tpMondayIso(this.value)||this.value;window._tpBoardWeek=window._tpWeekDate;tpBoardInvalidate();_tpBoardRepaint();"></label></div>';

    body += '<section class="tp-armar-step" data-step="1"><h4 class="tp-armar-steph"><span class="tp-armar-stepn">1</span> La semana</h4>';
    body += tpWeekStripHTML(weekDate, model);
    body += '</section>';

    body += '<section class="tp-armar-step" data-step="2"><h4 class="tp-armar-steph"><span class="tp-armar-stepn">2</span> Qué probar · ' +
            T.tests + ' lugar' + (T.tests === 1 ? '' : 'es') + ' de emisiones</h4>';
    body += tpArmarPickStepHTML(model);
    body += '</section>';

    body += '<section class="tp-armar-step" data-step="3"><h4 class="tp-armar-steph"><span class="tp-armar-stepn">3</span> Generar</h4>' +
            '<div class="tp-armar-actions">' +
            '<label class="tp-armar-check u-hit"><input type="checkbox" ' + (pCfg.checkInventory !== false ? 'checked' : '') +
            ' onchange="tpSetPlannerInventory(this.checked)"> Revisar inventario</label>' +
            '<span class="tp-armar-spacer"></span>' +
            '<button class="tp-btn tp-btn-ghost" onclick="tpSwitchTab(\'tp-rules\')" title="La tabla de prioridad (Plan → Reglas)">🎯 Cómo se elige</button>' +
            '<button class="tp-btn tp-btn-primary tp-armar-go" onclick="tpGenerarSemana()">🚀 Generar</button>' +
            '</div></section>';

    var chip = { label: T.slots + ' prueba' + (T.slots === 1 ? '' : 's') + (T.off ? ' · ' + T.off + ' asueto' : ''), tone: T.slots ? 'neutral' : 'warn' };
    return (typeof uiCard === 'function')
        ? uiCard({ id: 'tp-armar', icon: '🎛️', title: 'Armar la semana', accent: 'testplan',
                   help: 'tp-armar-help', body: body, defaultOpen: false,
                   open: (window._tpArmarForce || (b && b.weekDate && !b.plan)) ? true : undefined, count: chip })
        : '<div class="tp-card"><div class="tp-card-title"><span>🎛️ Armar la semana</span></div>' + body + '</div>';
}

/** ① La tira de días. */
function tpWeekStripHTML(weekDate, model) {
    var T = model.totals;
    var wq = "'" + weekDate + "'";
    var showDays = TP_WEEK_STRIP_DAYS.slice();
    ['sab', 'dom'].forEach(function(d) {
        var dd = model.days.filter(function(x) { return x.key === d; })[0];
        if (dd && (dd.work || dd.off)) showDays.push(d);
    });
    var h = '<div class="tp-wd-tools">' +
            '<button class="tp-btn tp-btn-ghost" onclick="tpWeekSetupCopyPrevUI(' + wq + ')">📋 Copiar la semana anterior</button>' +
            (showDays.indexOf('sab') < 0 ? '<button class="tp-btn tp-btn-ghost" onclick="tpWeekSetupSet(' + wq + ',\'sab\',{work:true});_tpBoardRepaint();">＋ Sábado</button>' : '') +
            (model.stored ? '<button class="tp-btn tp-btn-ghost" onclick="tpWeekSetupReset(' + wq + ');_tpBoardRepaint();" title="Volver a los días y la capacidad de siempre">↺ Restablecer</button>' : '') +
            '</div>';
    h += '<div class="tp-wd-grid">';
    showDays.forEach(function(k) {
        var d = model.days.filter(function(x) { return x.key === k; })[0];
        var iso = tpIsoAddDays(weekDate, k === 'dom' ? 6 : TP_DAY_ORDER.indexOf(k) - 1);
        var dq = "'" + k + "'";
        var cls = 'tp-wd' + (d.off ? ' tp-wd--off' : '') + (!d.testable && !d.off ? ' tp-wd--notest' : '') + (d.over ? ' tp-wd--over' : '');
        h += '<div class="' + cls + '" data-day="' + k + '">';
        h += '<div class="tp-wd-head"><strong>' + d.label + ' ' + (iso ? Number(iso.slice(8, 10)) : '') + '</strong>' +
             '<button class="tp-wd-off" aria-pressed="' + d.off + '" onclick="tpWeekSetupSet(' + wq + ',' + dq + ',{off:' + (!d.off) + '});_tpBoardRepaint();" ' +
             'title="' + (d.off ? 'Volver a día laborable' : 'Marcar el día como asueto: no se prueba ni se preacondiciona') + '">' +
             (d.off ? '🏖️ Asueto' : 'Laborable') + '</button></div>';
        if (d.off) {
            h += '<div class="tp-wd-why">Sin pruebas ni preacondicionamiento. Los bloques de la celda lo dicen solos.</div></div>';
            return;
        }
        if (!d.work) {
            h += '<div class="tp-wd-why">No se trabaja.</div>' +
                 '<button class="tp-btn tp-btn-ghost" onclick="tpWeekSetupSet(' + wq + ',' + dq + ',{work:true});_tpBoardRepaint();">Trabajar este día</button></div>';
            return;
        }
        h += '<div class="tp-wd-sub">' + (d.testable ? 'preacond. ' + TP_DAY_LABELS[d.precon].toLowerCase() : '⚠ ' + escapeHtml(d.why)) + '</div>';
        if (d.testable) {
            h += _tpWdChips(wq, dq, 'tests', 'Pruebas', d.asked.tests, Math.max(TP_DAY_MAX_TESTS, d.perSlot));
            h += _tpWdChips(wq, dq, 'corr', 'Correlación', d.asked.corr, TP_DAY_MAX_CORR);
            if (d.over) h += '<div class="tp-wd-warn">' + d.slots + ' pruebas: más de lo instalado (' + d.perSlot + ' por día).</div>';
        }
        // Solo se ven las actividades elegidas; las demás, bajo "＋ Actividad" (cinco fichas
        // por día hacían cada tarjeta el doble de alta en el teléfono).
        var actBtn = function(a) {
            var on = d.acts.indexOf(a.id) >= 0;
            var next = on ? d.acts.filter(function(x) { return x !== a.id; }) : d.acts.concat([a.id]);
            return '<button class="tp-wd-act" aria-pressed="' + on + '" title="' + escapeHtml(on ? 'Quitar ' + a.label : a.label) + '" ' +
                   'onclick="tpWeekSetupSet(' + wq + ',' + dq + ',{acts:' + escapeHtml(JSON.stringify(next)) + '});_tpBoardRepaint();">' +
                   a.icon + ' ' + escapeHtml(a.label) + (on ? ' ✕' : '') + '</button>';
        };
        var resto = TP_DAY_ACTS.filter(function(a) { return d.acts.indexOf(a.id) < 0; });
        h += '<div class="tp-wd-acts" role="group" aria-label="Otras actividades del ' + d.label + '">';
        TP_DAY_ACTS.forEach(function(a) { if (d.acts.indexOf(a.id) >= 0) h += actBtn(a); });
        if (resto.length) h += '<details class="tp-wd-more"><summary>＋ Actividad</summary><div class="tp-wd-acts">' + resto.map(actBtn).join('') + '</div></details>';
        h += '</div>';
        if (d.acts.length || d.note) {
            h += '<input type="text" class="tp-select tp-wd-note" maxlength="120" placeholder="Nota (Ej.: QC del analizador a las 9)" value="' + escapeHtml(d.note) + '" ' +
                 'onchange="tpWeekSetupSet(' + wq + ',' + dq + ',{note:this.value});">';
        }
        h += '</div>';
    });
    h += '</div>';

    // Resumen de la semana y el Master de la correlación.
    var partes = [T.tests + ' de emisiones'];
    if (T.corr) partes.push(T.corr + ' de correlación');
    var actos = [];
    model.days.forEach(function(d) {
        d.acts.forEach(function(a) { var x = tpDayAct(a); if (x) actos.push(x.icon + ' ' + x.label.toLowerCase() + ' el ' + d.label.toLowerCase()); });
    });
    h += '<p class="tp-wd-sum"><strong>' + T.slots + ' prueba' + (T.slots === 1 ? '' : 's') + ' en la semana</strong> (' + partes.join(' + ') + ')' +
         (T.off ? ' · ' + T.off + ' día' + (T.off === 1 ? '' : 's') + ' de asueto' : '') +
         (actos.length ? ' · ' + escapeHtml(actos.join(', ')) : '') + '.' +
         (model.stored ? '' : ' <span class="u-muted">Sale de los días y la capacidad de siempre: cámbiala día por día.</span>') + '</p>';
    if (T.corr) {
        var masters = (typeof db !== 'undefined' && db && Array.isArray(db.siteMasters)) ? db.siteMasters.filter(function(m) { return m && !m.deleted; }) : [];
        h += '<p class="tp-wd-sum">🎯 La correlación ocupa su lugar en la celda pero <strong>no cuenta para el REQ ni para el CoP</strong>.' +
             (masters.length ? ' Vehículo Master: <select class="tp-select tp-wd-master" onchange="tpWeekSetupSetMaster(' + wq + ',this.value);_tpBoardRepaint();">' +
                 '<option value="">— sin elegir —</option>' +
                 masters.map(function(m) { return '<option value="' + escapeHtml(String(m.id)) + '"' + (String(m.id) === String(model.masterId) ? ' selected' : '') + '>' +
                     escapeHtml((m.name || 'Master') + (m.vin ? ' · ' + String(m.vin).slice(-6) : '')) + '</option>'; }).join('') + '</select>' : '') + '</p>';
    }
    // Lo de siempre (por omisión), plegado: casi nunca se toca.
    var perSlot = Math.max(1, parseInt(tpState.vehiclesPerSlot, 10) || 1);
    h += '<details class="tp-workdays"><summary>⚙️ Capacidad instalada y valores por omisión</summary>' +
         '<div class="tp-armar-row">' +
         '<label class="tp-armar-field"><span>Veh. por par</span><input type="number" id="tp-veh-per-slot" data-num="step" inputmode="numeric" class="tp-select" min="1" max="10" value="' + perSlot + '" ' +
         'onchange="tpSetVehiclesPerSlot(this.value);_tpBoardRepaint();"><small>pruebas instaladas por día</small></label>' +
         '<label class="tp-armar-field"><span>Pruebas por semana</span><input type="number" data-num="step" inputmode="numeric" class="tp-select" min="1" max="' + TP_WEEK_MAX_TESTS + '" value="' + (parseInt(tpState.capacity, 10) || 8) + '" ' +
         'onchange="tpSetWeeklyCapacity(this.value);_tpBoardRepaint();"><small>con lo que arranca una semana sin definir</small></label>' +
         '</div><p class="tp-armar-hint">Reposo de ' + model.soakHours + ' h: se preacondiciona ' + model.gap + ' día(s) antes de probar.</p></details>';
    return h;
}

function _tpWdChips(wq, dq, field, label, val, max) {
    var h = '<div class="tp-wd-row"><span class="tp-wd-lbl">' + label + '</span><div class="tp-wd-chips" role="radiogroup" aria-label="' + label + '">';
    for (var n = 0; n <= max; n++) {
        h += '<button class="tp-wd-chip" role="radio" aria-checked="' + (n === val) + '" ' +
             'onclick="tpWeekSetupSet(' + wq + ',' + dq + ',{' + field + ':' + n + '});_tpBoardRepaint();">' + n + '</button>';
    }
    return h + '</div></div>';
}

function tpWeekSetupCopyPrevUI(monday) {
    var stored = tpWeekSetupCopyPrev(monday);
    _tpBoardRepaint();
    showToast(stored ? 'Copiada la semana anterior (días, pruebas y actividades).' : 'La semana anterior no estaba definida: se copiaron sus días y capacidad de siempre.', 'info');
}

/**
 * [3.28.0] Mercados de la semana: fichas de un toque, una por región con pendientes. Lo
 * que queda fuera se CUENTA (regla v22.5: un filtro puesto dice cuánto esconde).
 */
function tpMarketsModel(analysis, markets) {
    var by = {}, sel = (markets || []).map(_tpNorm);
    (analysis || []).forEach(function(a) {
        var r = String(a.rgn || '').trim();
        if (!r) return;
        var k = _tpNorm(r);
        by[k] = by[k] || { value: r, pend: 0, configs: 0 };
        if (a.deficit > 0) { by[k].pend += a.deficit; by[k].configs++; }
    });
    var opts = Object.keys(by).map(function(k) { var o = by[k]; o.on = sel.indexOf(k) !== -1; return o; })
        .filter(function(o) { return o.configs || o.on; })
        .sort(function(a, b) { return (b.pend - a.pend) || (a.value < b.value ? -1 : 1); });
    var hidden = sel.length ? opts.filter(function(o) { return !o.on; }).reduce(function(s, o) { return s + o.configs; }, 0) : 0;
    return { options: opts, all: !sel.length, hidden: hidden };
}
function tpMarketsHTML() {
    var p = tpPlannerCfg();
    var M = tpMarketsModel(typeof tpGetAnalysis === 'function' ? tpGetAnalysis() : [], p.markets);
    if (!M.options.length) return '';
    var h = '<div class="tp-armar-markets"><span class="tp-wd-lbl">🌍 Mercados</span><div class="tp-wd-chips" role="group" aria-label="Mercados de la semana">' +
            '<button class="tp-wd-chip tp-mkt" aria-pressed="' + M.all + '" onclick="tpSetMarket(\'\')">Todos</button>';
    M.options.forEach(function(o) {
        h += '<button class="tp-wd-chip tp-mkt" aria-pressed="' + o.on + '" onclick="tpSetMarket(\'' + _tpQ(o.value) + '\')" ' +
             'title="' + o.configs + ' configuración(es) con ' + o.pend + ' prueba(s) pendientes">' + escapeHtml(o.value) +
             ' <small>' + o.pend + '</small></button>';
    });
    h += '</div>';
    if (M.hidden) h += '<span class="tp-wd-warn">' + M.hidden + ' configuración(es) con pendientes quedan fuera de estos mercados.</span>';
    return h + '</div>';
}
/** Prende o apaga un mercado ('' = todos). Las obligatorias (fijadas) entran igual. */
function tpSetMarket(rgn) {
    var p = tpPlannerCfg();
    if (!rgn) p.markets = [];
    else {
        var k = _tpNorm(rgn), i = p.markets.map(_tpNorm).indexOf(k);
        if (i === -1) p.markets.push(rgn); else p.markets.splice(i, 1);
    }
    tpInvalidateCache();
    tpSave();
    _tpBoardRepaint();
}

/** ② Qué probar: mercados, recomendadas, selector en cascada, cola. */
function tpArmarPickStepHTML(model) {
    var T = model.totals;
    var picks = window._tpWeeklyManualPicks || [];
    var h = '';
    if (!T.tests) {
        return '<p class="tp-armar-hint">La semana no tiene lugares de emisiones' + (T.corr ? ' (solo correlación)' : '') + '. Súmalos en ① si hace falta.</p>';
    }
    h += '<p class="tp-armar-hint">' + (picks.length ? '📌 ' + picks.length + ' elegida' + (picks.length === 1 ? '' : 's') + ' a mano; ' : '') +
         'los demás lugares los llena la <a href="#" onclick="tpSwitchTab(\'tp-rules\');return false;">tabla de prioridad</a> con lo que pase los filtros.</p>';
    var p = tpPlannerCfg();
    var active = Object.keys(p.filters || {}).filter(function(k) { return p.filters[k]; }).length;
    h += tpMarketsHTML();
    h += '<details class="tp-armar-filters"' + (p.filtersOn ? ' open' : '') + '><summary>🔎 Más filtros' +
         (p.filtersOn && active ? ' · ' + active + ' activo(s)' : '') + '</summary>' + tpBuildWeekFilterHTML() + '</details>';
    h += '<div class="tp-armar-preview"><div class="tp-armar-subhead" data-help="tp-preview-help">⭐ Recomendadas para estos lugares</div>' +
         '<div id="tp-planner-preview"></div></div>';
    // [3.31.0] El buscador va FUERA del bloque que se repinta: así no pierde el foco al teclear.
    h += '<div class="tp-armar-sub"><div class="tp-armar-subhead">🔎 Elegir otra (en cascada)</div>' +
         '<input type="search" id="tp-pick-q" class="tp-pick-q" placeholder="Buscar: ej.: cl4mh wgn, hibrido 27, kappa usa" ' +
         'value="' + escapeHtml(window._tpPickQ || '') + '" oninput="tpPickSearch(this.value)" aria-label="Buscar configuración por palabras, en cualquier orden">' +
         '<div id="tp-armar-picker">' + tpArmarPickerHTML() + '</div></div>';
    var backlog = (typeof tpBacklog === 'function') ? tpBacklog() : [];
    if (backlog.length) {
        var room = Math.max(0, T.tests - picks.length);
        h += '<details class="tp-armar-sub"><summary>🔄 Vienen de semanas anteriores (' + backlog.length + ')</summary>' +
             '<button class="tp-btn tp-btn-ghost" onclick="tpLoadCarryoverPicks();_tpBoardRepaint();"' + (room === 0 ? ' disabled' : '') + '>Incluir las que quepan (' + room + ')</button>' +
             '<div class="tp-armar-chips">';
        backlog.slice(0, 8).forEach(function(bk) {
            var puesta = picks.indexOf(bk.desc) !== -1;
            h += '<button class="tp-armar-chip' + (puesta ? ' tp-armar-chip--on' : '') + '" onclick="tpPinPreviewItem(\'' + _tpQ(bk.desc) + '\');tpArmarPickerRepaint();" title="' +
                 bk.weeksCarried + ' semana(s) en la cola">🔄 ' + escapeHtml(tpConfigShortName(bk.cfg || { desc: bk.desc })) + '</button>';
        });
        h += '</div>' + tpBuildCarryoverPanelHTML() + '</details>';
    }
    return h;
}

// ── El selector en cascada ─────────────────────────────────────────────────────
// Los niveles en el orden de la cascada del Alta (Modelo → Año modelo → Motor → …).
// Un nivel con una sola opción se toma solo. [3.30.0] La llanta ya no es un nivel: el rin
// no separa pruebas, así que las que solo difieren en él salen como UNA fila.
var TP_PICK_LEVELS = [
    ['mod', 'Modelo'], ['my', 'Año modelo'], ['eng', 'Motor'], ['tx', 'Transmisión'],
    ['ep', 'Paquete ambiental'], ['reg', 'Regulación'], ['rgn', 'Región'], ['body', 'Carrocería'],
    ['drv', 'Manejo'], ['engpkg', 'Paquete de motor']
];
var TP_PICK_SHOW = 6;

function _tpPickVal(v) { var t = String(v == null ? '' : v).trim(); return t === '0' ? '' : t; }

/**
 * LA ramificación del selector. PURA.
 * configs: [{desc, mod, my, …}] · picks: {campo: valor elegido} · levels: TP_PICK_LEVELS
 * Recorre los niveles en orden: lo elegido filtra; un nivel con UNA opción se toma solo
 * (`auto`); el primero con varias es el que se pregunta. Devuelve {crumbs:[{field, label,
 * value, auto}], level:{field,label}|null, options:[{value, n}], matches:[config]}.
 */
function tpPickerModel(configs, picks, levels) {
    picks = picks || {};
    var matches = (configs || []).filter(function(c) {
        return Object.keys(picks).every(function(f) { return _tpPickVal(c[f]) === picks[f]; });
    });
    var crumbs = [], level = null, options = [];
    for (var i = 0; i < levels.length && !level; i++) {
        var f = levels[i][0], label = levels[i][1];
        if (Object.prototype.hasOwnProperty.call(picks, f)) { crumbs.push({ field: f, label: label, value: picks[f], auto: false }); continue; }
        var cnt = {};
        matches.forEach(function(c) { var v = _tpPickVal(c[f]); cnt[v] = (cnt[v] || 0) + 1; });
        var vals = Object.keys(cnt);
        if (vals.length === 1) { crumbs.push({ field: f, label: label, value: vals[0], auto: true }); continue; }
        if (vals.length > 1) {
            level = { field: f, label: label };
            options = vals.sort(function(a, b) { return a < b ? -1 : 1; }).map(function(v) { return { value: v, n: cnt[v] }; });
        }
    }
    return { crumbs: crumbs, level: level, options: options, matches: matches };
}

/**
 * [3.30.0] Las filas del selector: una por configuración sin rin. PURA (recibe el análisis).
 * La fila elegible es la que lleva el pendiente del grupo (la de más déficit, o la `rep`);
 * `deficit` es la suma del grupo y `members` todos sus `desc`. Orden: con pendiente
 * primero, luego score.
 */
function tpPickerRows(matches, an) {
    var by = {}, out = [];
    (matches || []).forEach(function(c) {
        var k = tpTireGroupKey(c);
        var g = by[k];
        if (!g) { g = by[k] = { key: k, list: [] }; out.push(g); }
        g.list.push(c);
    });
    out = out.map(function(g) {
        var best = g.list.slice().sort(function(x, y) {
            var ax = an[x.desc] || {}, ay = an[y.desc] || {};
            return ((ay.deficit || 0) - (ax.deficit || 0)) ||
                   ((ay.tireOf ? 0 : 1) - (ax.tireOf ? 0 : 1)) ||
                   ((ay.score || 0) - (ax.score || 0)) || (x.desc < y.desc ? -1 : 1);
        })[0];
        var tires = [];
        g.list.forEach(function(c) { var t = String(c.tire || '').trim(); if (t && tires.indexOf(t) === -1) tires.push(t); });
        tires.sort();
        return { c: best, a: an[best.desc] || null, members: g.list.map(function(c) { return c.desc; }), tires: tires,
                 deficit: g.list.reduce(function(s, c) { return s + ((an[c.desc] && an[c.desc].deficit) || 0); }, 0) };
    });
    return out.sort(function(x, y) {
        var dx = x.deficit > 0 ? 1 : 0, dy = y.deficit > 0 ? 1 : 0;
        return (dy - dx) || (((y.a && y.a.score) || 0) - ((x.a && x.a.score) || 0)) || (x.c.desc < y.c.desc ? -1 : 1);
    });
}

/** [3.30.0] Los niveles cuyo valor todavía cambia entre las configuraciones dadas. PURA. */
function tpPickerVaryFields(cfgs, levels) {
    return (levels || []).filter(function(l) {
        var seen = {};
        (cfgs || []).forEach(function(c) { seen[_tpFitNorm(c[l[0]])] = true; });
        return Object.keys(seen).length > 1;
    });
}

/**
 * [3.31.0] LAS configuraciones que ofrece el selector: el MISMO catálogo del Alta de Cascade
 * (`allConfigurations`: el catálogo horneado + las dadas de alta a mano), con los datos de
 * producción de `planData` encimados por `desc` (volumen, pausa) pero con la IDENTIDAD del
 * catálogo: si producción trae el Modelo vacío (CL4MH), manda lo que dice Cascade. Lo que solo
 * existe en producción no se puede dar de alta en Cascade, así que no se ofrece: se cuenta en
 * `planOnly` y la pantalla lo dice. Memoizada con la llave de tpConfigCatalog.
 */
var _tpPickSrcMemo = { key: '', data: null };
function tpPickerSource() {
    var plan = tpState.planData || [];
    var cat = (typeof allConfigurations !== 'undefined' && Array.isArray(allConfigurations)) ? allConfigurations : [];
    var key = plan.length + '|' + (tpState._lastSave || 0) + '|' + cat.length + '|' +
              cat.filter(function(c) { return c && c._source === 'manual'; }).length;
    if (_tpPickSrcMemo.key === key && _tpPickSrcMemo.data) return _tpPickSrcMemo.data;
    var byPlan = {};
    plan.forEach(function(c) { if (c && c.desc) byPlan[c.desc] = c; });
    var seen = {}, list = [];
    cat.forEach(function(row) {
        var c = tpCfgFromCatalogRow(row);
        if (!c || seen[c.desc]) return;
        seen[c.desc] = true;
        var p = byPlan[c.desc];
        if (p) {
            var ident = {};
            TP_TIRE_FREE_FIELDS.concat(['tire']).forEach(function(f) { if (c[f]) ident[f] = c[f]; });
            c = Object.assign({}, p, ident);
            delete c._catalogOnly;
        }
        list.push(c);
    });
    var planOnly = plan.filter(function(c) { return c && c.desc && !seen[c.desc]; }).length;
    _tpPickSrcMemo = { key: key, data: { list: list, planOnly: planOnly } };
    return _tpPickSrcMemo.data;
}

/** [3.31.0] El texto en el que busca el selector: código, nombre, familia y todos sus campos. */
function tpPickerHay(c) {
    if (!c) return '';
    var parts = [c.desc, c.mod, c.my, c.eng, c.engpkg, c.tx, c.ep, c.reg, c.rgn, c.body, c.drv, c.tire,
                 tpTireShort(c.tire), tpConfigShortName(c)];
    var ep = typeof tpEpLabel === 'function' ? tpEpLabel(c.ep) : '';
    if (ep) parts.push(ep);
    if (typeof tpScoreFamLabel === 'function') { try { parts.push(tpScoreFamLabel(c)); } catch (e) {} }
    // [3.40.0] La región también como se lee en pantalla: "europa", "medio oriente".
    if (typeof uiLabel === 'function') parts.push(uiLabel('region', c.rgn));
    // Se escribe "híbrido" más que "HEV" o "CL4MH".
    if (/HEV/i.test(String(c.ep || '')) || /MH$/i.test(String(c.mod || ''))) parts.push('hibrido hybrid hev');
    return parts.filter(Boolean).join(' ');
}

function tpPickSearch(q) {
    window._tpPickQ = String(q || '');
    clearTimeout(window._tpPickQT);
    window._tpPickQT = setTimeout(tpArmarPickerRepaint, 120);
}

function tpArmarPickerHTML() {
    var picks = window._tpPick || {};
    var src = tpPickerSource();
    var q = String(window._tpPickQ || '').trim();
    var cat = q ? src.list.filter(function(c) { return tpSearchMatch(tpPickerHay(c), q); }) : src.list;
    var M = tpPickerModel(cat, picks, TP_PICK_LEVELS);
    var an = {};
    (typeof tpGetAnalysis === 'function' ? tpGetAnalysis() : []).forEach(function(a) { an[a.desc] = a; });
    var chosen = window._tpWeeklyManualPicks || [];
    var h = '';
    var manualCrumbs = M.crumbs.filter(function(c) { return !c.auto; });
    if (manualCrumbs.length) {
        h += '<div class="tp-pick-crumbs">';
        M.crumbs.forEach(function(c) {
            if (c.auto) { h += '<span class="tp-pick-crumb tp-pick-crumb--auto" title="' + escapeHtml(c.label) + ': única opción">' + escapeHtml(c.value || '—') + '</span>'; return; }
            h += '<button class="tp-pick-crumb" onclick="tpPickUndo(\'' + c.field + '\')" title="Quitar ' + escapeHtml(c.label) + ' y lo que sigue">' +
                 escapeHtml(c.label) + ': <strong>' + escapeHtml(c.value || '—') + '</strong> ✕</button>';
        });
        h += '<button class="tp-btn tp-btn-ghost" onclick="tpPickClear()">Empezar de nuevo</button></div>';
    }
    if (M.level) {
        h += '<div class="tp-pick-level"><span class="tp-wd-lbl">' + escapeHtml(M.level.label) + '</span><div class="tp-pick-opts">';
        M.options.forEach(function(o) {
            h += '<button class="tp-pick-opt" onclick="tpPickSet(\'' + M.level.field + '\',\'' + _tpQ(o.value) + '\')">' +
                 escapeHtml(o.value || '—') + ' <small>' + o.n + '</small></button>';
        });
        h += '</div></div>';
    }
    // [3.30.0] Una fila por configuración SIN rin (tpTireGroupKey): los rines van juntos.
    var rows = tpPickerRows(M.matches, an);
    var _planOnly = src.planOnly ? '<p class="tp-armar-hint u-muted">' + src.planOnly +
        ' configuración(es) del plan de producción no están en el catálogo de Cascade: no se pueden dar de alta, así que no se ofrecen aquí.</p>' : '';
    if (!manualCrumbs.length && !q && rows.length > TP_PICK_SHOW) {
        return h + '<p class="tp-armar-hint">' + rows.length + ' configuraciones (el catálogo de Cascade): empieza por el modelo o escribe arriba.</p>' + _planOnly;
    }
    // Lo que distingue a las filas que quedan: los campos que todavía cambian entre ellas.
    // (Modelo, motor, paquete de motor, transmisión y año ya van en el nombre.)
    var vary = tpPickerVaryFields(rows.map(function(r) { return r.c; }), TP_PICK_LEVELS)
        .filter(function(l) { return ['mod', 'eng', 'engpkg', 'tx', 'my'].indexOf(l[0]) === -1; });
    h += '<div class="tp-pick-list">';
    rows.slice(0, TP_PICK_SHOW).forEach(function(r) {
        var veces = chosen.filter(function(d) { return r.members.indexOf(d) !== -1; }).length;
        var tag = vary.map(function(f) { return _tpFitShow(f[0], r.c[f[0]]); });
        var meta = [r.c.body, r.c.rgn, r.c.reg].filter(Boolean).filter(function(v) { return tag.indexOf(v) === -1; });
        var rines = r.tires.length ? (r.tires.length > 1 ? 'rines ' : 'rin ') + r.tires.map(tpTireShort).join(', ') : '';
        h += '<div class="tp-pick-row"><div class="tp-pick-name">' + escapeHtml(tpConfigShortName(r.c)) +
             (tag.length ? ' <strong class="tp-pick-diff">' + escapeHtml(tag.join(' · ')) + '</strong>' : '') +
             ' <small>' + escapeHtml(meta.concat(rines ? [rines] : []).join(' · ')) + '</small></div>' +
             (r.a ? '<span class="tp-pick-score" title="' + escapeHtml(tpScoreReason(r.a, r.a.testedN, r.a.scoreCtx)) + '">' + Math.round(r.a.score) + ' pts' +
                    (r.deficit > 0 ? ' · faltan ' + r.deficit : '') + '</span>'
                  : '<span class="tp-pick-score u-muted">sin volumen</span>') +
             '<button class="tp-btn ' + (veces ? 'tp-btn-ghost' : 'tp-btn-primary') + '" onclick="tpPickAdd(\'' + _tpQ(r.c.desc) + '\')">' +
             (veces ? '＋ otra (' + veces + ')' : '＋ Elegir') + '</button></div>';
    });
    h += '</div>';
    if (rows.length > TP_PICK_SHOW) h += '<p class="tp-armar-hint">y ' + (rows.length - TP_PICK_SHOW) + ' más: sigue eligiendo o escribe más palabras para acotar.</p>';
    if (!rows.length) h += '<p class="tp-armar-hint">Nada coincide' + (q ? ' con "' + escapeHtml(q) + '"' + (manualCrumbs.length ? ' dentro de lo elegido: prueba con «Empezar de nuevo».' : '.') : '.') + '</p>';
    return h + _planOnly;
}

function tpArmarPickerRepaint() {
    var host = document.getElementById('tp-armar-picker');
    if (host) host.innerHTML = tpArmarPickerHTML();
}
function tpPickSet(field, value) {
    window._tpPick = Object.assign({}, window._tpPick || {});
    window._tpPick[field] = value;
    tpArmarPickerRepaint();
}
/** Quita un nivel elegido y los que vienen después en la cascada. */
function tpPickUndo(field) {
    var p = Object.assign({}, window._tpPick || {});
    var idx = TP_PICK_LEVELS.map(function(l) { return l[0]; }).indexOf(field);
    TP_PICK_LEVELS.forEach(function(l, i) { if (i >= idx) delete p[l[0]]; });
    window._tpPick = p;
    tpArmarPickerRepaint();
}
function tpPickClear() {
    window._tpPick = {};
    window._tpPickQ = '';
    var inp = document.getElementById('tp-pick-q');
    if (inp) inp.value = '';
    tpArmarPickerRepaint();
}
/** Elegir una configuración = fijarla en la semana (las repetidas son dos vehículos iguales). */
function tpPickAdd(desc) {
    window._tpWeeklyManualPicks = window._tpWeeklyManualPicks || [];
    window._tpWeeklyManualPicks.push(desc);
    window._tpWeekExclude = (window._tpWeekExclude || []).filter(function(d) { return d !== desc; });
    tpArmarPickerRepaint();
    tpRenderPlannerPreview();
}

/** Generar: un solo camino. La casilla de inventario es lo que distinguía a "Smart". */
function tpGenerarSemana() {
    if (!tpState.planData || tpState.planData.length === 0) { showToast('Importa el plan de producción primero', 'warning'); return; }
    var antes = (tpState.weeklyPlans || []).length;
    var weekDate = tpMondayIso(window._tpWeekDate || tpBoardWeekDate()) || tpBoardWeekDate();
    // [2.33.0] Una semana tiene UN plan. Uno aceptado no se pisa; una propuesta se
    // reemplaza (antes cada "Generar" apilaba otra y nadie las podía borrar todas).
    var _vig = tpWeekPlanFor(weekDate);
    if (_vig && _vig.accepted) {
        showToast('La semana del ' + weekDate + ' ya tiene un plan aceptado. Muévelo o agrégale pruebas en el tablero, o bórralo (🗑) para generar otro.', 'warning');
        return;
    }
    var _viejas = (tpState.weeklyPlans || []).filter(function(p) { return p && p.weekDate === weekDate && !p.accepted; });
    if (_viejas.some(function(p) { return (p.items || []).some(function(i) { return i && (i.completed || i.linkedVehicleId != null); }); })) {
        showToast('La propuesta de esta semana ya tiene pruebas hechas o vinculadas: no se reemplaza. Edítala en el tablero o bórrala (🗑).', 'warning');
        return;
    }
    // [3.28.0] La semana día por día: cuántos lugares de emisiones y de correlación hay
    // cada día. Las de emisiones las elige la tabla de prioridad (más las fijadas a mano);
    // las de correlación ocupan su lugar sin ser una configuración del plan.
    window._tpWeekDate = weekDate;
    var model = tpWeekSetupModelFor(weekDate);
    var workDays = model.workDays;
    if (!model.totals.slots) {
        showToast('La semana no tiene pruebas: define en ① cuántas van cada día.', 'warning');
        return;
    }
    var pCfg = tpPlannerCfg();
    var R = model.totals.tests
        ? tpSelectWeeklyItems(tpPlannerOpts({ workDays: workDays, weekDate: weekDate, checkInventory: pCfg.checkInventory !== false }))
        : { items: [], capacity: 0, overflowManual: [], skippedInv: [] };
    if (!R.items.length && !model.totals.corr) { showToast('No hay configuraciones pendientes que quepan con estos ajustes.', 'info'); return; }

    var master = null;
    if (model.masterId && typeof db !== 'undefined' && db && Array.isArray(db.siteMasters)) {
        master = db.siteMasters.find(function(m) { return m && !m.deleted && String(m.id) === String(model.masterId); }) || null;
    }
    var scheduled = tpAssignWeekDays(R.items, model).concat(tpWeekCorrRows(model, master));
    if (_viejas.length) {
        var _ahora = new Date().toISOString();
        tpState.deletedPlans = tpPlanTombstonesUnion(tpState.deletedPlans, _viejas.map(function(p) {
            return { planId: tpPlanId(p), weekDate: weekDate, at: _ahora, by: 'reemplazada' };
        }));
        _tpNormalizePlans();
    }
    tpState.weeklyPlans.push({
        id: Date.now(), created: new Date().toISOString(), weekDate: weekDate,
        workDays: JSON.parse(JSON.stringify(workDays)), capacity: model.totals.slots,
        items: scheduled, accepted: false,
        skippedInventory: R.skippedInv || []
    });
    window._tpWeeklyManualPicks = [];
    window._tpWeekExclude = [];
    tpInvalidateCache(); tpBoardInvalidate(); tpWeekPlanInvalidate();
    tpSave(); tpUpdateBadges();
    if (typeof fbPostPlanGenerated === 'function') fbPostPlanGenerated(scheduled.length);

    // La tarjeta se cierra: el resultado es el tablero de abajo, no el formulario.
    if (typeof uiPref === 'function') { var c = uiPref('cards') || {}; c['tp-armar'] = false; uiPref('cards', c); }
    window._tpBoardWeek = weekDate;
    _tpBoardRepaint();

    var msg = scheduled.length + ' prueba(s) propuestas para la semana del ' + weekDate + (_viejas.length ? ' (reemplaza la propuesta anterior)' : '') + ' — revísalas y acéptalas.';
    if (R.overflowManual && R.overflowManual.length) msg += ' ' + R.overflowManual.length + ' fijada(s) no cupieron.';
    if (R.skippedInv && R.skippedInv.length) msg += ' ' + R.skippedInv.length + ' omitida(s) por inventario bajo.';
    showToast(msg, 'success');
    if ((tpState.weeklyPlans || []).length === antes) return;
    if (typeof invGetPlanImpactWarning === 'function') {
        var w = invGetPlanImpactWarning(scheduled);
        if (w) setTimeout(function() { showToast('⚠️ ' + w, 'warning'); }, 1500);
    }
}


/**
 * [v23] Las columnas por día, extraídas para que HOY pinte la semana con EL MISMO
 * marcado que Mi semana. Antes vivían dentro de `tpRenderMyWeek`; duplicarlas en
 * HOY habría dado dos definiciones de "cómo se ve un día" que se desincronizarían
 * a la primera ronda.
 *
 * @param {object} b     lo que devuelve `tpWeekBoardRows`
 * @param {object} opts  `readOnly` (sin ＋, sin arrastre, sin acciones de tarjeta)
 *                       `extraByDay` {dia: [htmlDeTarjeta]} — actividades que NO son
 *                       pruebas (proyectos, calibraciones). Solo las pasa HOY: la
 *                       pantalla del Plan muestra pruebas y nada más.
 *                       `boardId` id del contenedor (default 'tp-myweek-board')
 */
function tpBuildDayColumnsHTML(b, opts) {
    opts = opts || {};
    var extra = opts.extraByDay || {};
    var h = '<div class="tp-week-board' + (opts.readOnly ? ' tp-week-board--ro' : '') +
            '" id="' + (opts.boardId || 'tp-myweek-board') + '">';
    b.days.forEach(function(d) {
        var cls = 'tp-week-col' + (d.isToday ? ' tp-week-col--today' : '') + (d.isPast && !d.isToday ? ' tp-week-col--past' : '');
        var sueltas = extra[d.key] || [];
        h += '<section class="' + cls + '" data-day="' + d.key + '">';
        h += '<header class="tp-week-col-head">' +
             '<span class="tp-week-col-day">' + d.label + (d.isToday ? ' · hoy' : '') + '</span>' +
             (d.dayNum ? '<span class="tp-week-col-date">' + d.dayNum + '</span>' : '<span></span>') +
             (opts.readOnly || d.off ? '<span></span>'
                : '<button class="tp-week-coladd" onclick="tpWeekAddMenu(\'' + b.planId + '\',\'' + d.key + '\')" ' +
                  'title="Agregar una prueba el ' + d.label + '" aria-label="Agregar una prueba el ' + d.label + '">＋</button>') +
             '<span class="tp-week-col-load' + (d.rows.length > d.perSlot ? ' tp-week-col-load--over' : '') + '">' +
               d.rows.length + '/' + d.perSlot + ' prueba' + (d.perSlot === 1 && d.rows.length === 1 ? '' : 's') +
               (d.preconCount ? ' · ' + d.preconCount + ' preacon' : '') +
               (sueltas.length ? ' · ' + sueltas.length + ' pendiente' + (sueltas.length === 1 ? '' : 's') : '') +
             '</span></header>';
        // [3.28.0] Lo que la semana trae ese día además de las pruebas.
        if (d.off || (d.acts && d.acts.length)) {
            h += '<div class="tp-week-col-acts">' + (d.off ? '<span class="tp-week-act tp-week-act--off">🏖️ Asueto</span>' : '') +
                 (d.acts || []).map(function(a) { var x = tpDayAct(a); return x ? '<span class="tp-week-act">' + x.icon + ' ' + escapeHtml(x.label) + '</span>' : ''; }).join('') +
                 (d.note ? '<span class="tp-week-act tp-week-act--note">' + escapeHtml(d.note) + '</span>' : '') + '</div>';
        }
        h += '<div class="tp-week-col-body" data-drag-cell="' + d.key + '">';
        if (d.off && !d.rows.length && !sueltas.length) {
            h += '<div class="tp-week-col-empty">Sin pruebas</div>';
        } else if (!d.rows.length && !sueltas.length) {
            h += opts.readOnly
                ? '<div class="tp-week-col-empty">Sin pendientes</div>'
                : '<button class="tp-week-col-empty tp-week-col-empty--add" onclick="tpWeekAddMenu(\'' + b.planId + '\',\'' + d.key + '\')">＋ agregar</button>';
        } else {
            d.rows.forEach(function(r) { h += _tpWeekCardHTML(r, b.workDays, opts); });
            sueltas.forEach(function(x) { h += x; });
        }
        h += '</div></section>';
    });
    return h + '</div>';
}

function tpRenderMyWeek(el) {
    if (!el) return;
    window._tpMyWeekHost = el;
    var b = tpWeekBoardRows({ weekDate: tpBoardWeekDate() });

    var h = '<div class="tp-week-wrap">';

    // ── Encabezado: qué semana, en qué estado, y de un toque a la de hoy ──
    var etiqueta = b.isCurrentWeek ? '<span class="tp-week-tag tp-week-tag--now">Semana en curso</span>'
                 : b.weekIsPast ? '<span class="tp-week-tag tp-week-tag--past">Semana pasada</span>'
                 : '<span class="tp-week-tag tp-week-tag--next">Semana futura</span>';
    h += '<div class="tp-week-head">' +
         '<div class="tp-week-nav">' +
           // [2.33.0] El tablero es el "zoom" de una semana del calendario: de aquí se regresa.
           '<button class="tp-btn tp-btn-ghost" id="tp-week-to-cal" onclick="tpCalendarOpenMonthOf(\'' + (b.weekDate || '') + '\')" aria-label="Volver al Calendario">🗓️<span> Calendario</span></button>' +
           '<button class="tp-btn tp-btn-ghost" onclick="tpBoardShiftWeek(-1)" aria-label="Semana anterior">◀</button>' +
           '<div class="tp-week-title"><strong>Semana del ' + tpWeekLabel(b.weekDate) + '</strong>' + etiqueta + '</div>' +
           '<button class="tp-btn tp-btn-ghost" onclick="tpBoardShiftWeek(1)" aria-label="Semana siguiente">▶</button>' +
           (b.isCurrentWeek ? '' : '<button class="tp-btn tp-btn-ghost" onclick="tpBoardGoToday()">Ir a hoy</button>') +
         '</div>' +
         '<div class="tp-week-headacts">';
    if (b.plan) {
        h += b.accepted
            ? '<span class="tp-week-tag tp-week-tag--ok">✔ Aceptado</span>' +
              '<button class="tp-btn tp-btn-ghost" onclick="tpUnacceptWeeklyPlan(\'' + b.planId + '\')">↩️ Desaceptar</button>'
            : '<span class="tp-week-tag">Propuesta</span>' +
              // [2.22.0] Revisar prueba por prueba es el camino principal; aceptar sin
              // revisar sigue a un toque, como secundario.
              '<button class="tp-btn tp-btn-primary" onclick="tpReviewWeekOpen(\'' + b.weekDate + '\')">🔎 Revisar y aceptar</button>' +
              '<button class="tp-btn tp-btn-ghost" onclick="tpAcceptWeeklyPlan(\'' + b.planId + '\')">✔ Aceptar</button>';
    }
    // [v24] Sin plan el armador ya se muestra abierto abajo: un segundo botón que lleva
    // al mismo sitio es una decisión de más.
    if (b.plan) h += '<button class="tp-btn tp-btn-ghost" onclick="tpOpenArmar()">🎛️ Armar semana</button>';
    // [2.33.0] Borrar vive aquí, sobre la semana que se está mirando, aceptada o no.
    if (b.plan) h += '<button class="tp-btn tp-btn-ghost tp-week-del" id="tp-week-del" onclick="tpDeleteWeek(\'' + b.weekDate + '\')">🗑 Borrar semana</button>';
    h += '</div></div>';

    // v23: el armador vive AQUÍ, encima del tablero. Se abre, se mueven cuatro cosas,
    // se ve la propuesta, y al generar el tablero de abajo ya es el resultado.
    // [v24] Solo cuando hay plan: sin plan se pinta UNA vez, abajo del aviso. Antes se
    // pintaba dos veces y los ids (`tp-weekly-date`, `tp-planner-preview`…) se duplicaban:
    // getElementById leía la primera copia y la vista previa llenaba solo una.
    if (b.plan) h += '<div data-armar="1">' + tpBuildArmarCardHTML(b) + '</div>';

    if (!b.plan) {
        // v23: si esa semana SÍ tuvo pruebas, decirlo. Una semana sin plan pero con
        // trabajo hecho no es una semana vacía, y hasta ahora se veía igual que una.
        // [2.33.0] Contadas con la definición del calendario (día de PRUEBA, no de liberación).
        var _hechasSinPlan = 0;
        try {
            if (b.weekDate) _hechasSinPlan = tpCalendarTests(b.weekDate, tpIsoAddDays(b.weekDate, 6)).all.length;
        } catch (e) {}
        // [3.28.0] Sin plan, el armador va hasta arriba: es lo único que hay que hacer aquí.
        h += '<div data-armar="1">' + tpBuildArmarCardHTML(b) + '</div>';
        h += '<div class="tp-week-empty tp-card">' +
             '<div class="tp-week-empty-icon">📅</div>' +
             '<div><strong>No hay plan para esta semana.</strong></div>' +
             (_hechasSinPlan
                ? '<p><strong>' + _hechasSinPlan + ' prueba(s) se corrieron igual</strong> y cuentan en la cobertura. ' +
                  'No se inventa un plan al liberar: si quieres registrarlas aquí, arma la semana y vincúlalas.</p>'
                : '') +
             '<p>Las pruebas ya liberadas siguen contando en la cobertura — un plan es la agenda, no el registro. ' +
             'Ármala arriba, o regresa al <button class="tp-btn tp-btn-ghost" onclick="tpCalendarOpenMonthOf(\'' + (b.weekDate || '') + '\')">🗓️ Calendario</button>.</p>' +
             '</div>';
        // [3.24.0] Una semana sin plan también tiene bloques: lo que se corrió, o por qué no.
        if (b.weekDate && typeof tpBlocksCardHTML === 'function') h += tpBlocksCardHTML(b.weekDate);
        h += '</div>';
        el.innerHTML = h;
        requestAnimationFrame(function() {
            requestAnimationFrame(function() { if (typeof tpRenderPlannerPreview === 'function') tpRenderPlannerPreview(); });
        });
        if (typeof a11yClickables === 'function') a11yClickables(el);
        if (typeof cascadeInjectTooltipsDeferred === 'function') cascadeInjectTooltipsDeferred();
        return;
    }

    // ── KPIs ──
    var k = b.kpis;
    function kpi(v, lbl, cls, title) {
        return '<div class="tp-week-kpi ' + (cls || '') + '"' + (title ? ' title="' + title + '"' : '') + '>' +
               '<div class="tp-week-kpi-n">' + v + '</div><div class="tp-week-kpi-l">' + lbl + '</div></div>';
    }
    h += '<div class="tp-week-kpis" data-help="tp_week_kpis">' +
         kpi(k.planeadas, 'planeadas', '', 'Lo que la semana se comprometió a correr') +
         (k.noPlaneadas ? kpi(k.noPlaneadas, 'no planeadas', 'tp-week-kpi--unplanned',
             'Pruebas liberadas en Cascade que no tenían fila en el plan: entraron solas y ya cuentan como hechas') : '') +
         kpi(k.hechas, 'hechas', k.hechas ? 'tp-week-kpi--ok' : '',
             k.declaradas ? k.declaradas + ' declarada(s) a mano, sin vehículo liberado' : 'Con evidencia registrada') +
         kpi(k.encurso, 'en curso', k.encurso ? 'tp-week-kpi--live' : '') +
         kpi(k.movidas, 'movidas', k.movidas ? 'tp-week-kpi--moved' : '', 'Cambiaron de día respecto al plan original') +
         kpi(k.riesgo, 'en riesgo', k.riesgo ? 'tp-week-kpi--risk' : '', 'Aviso interno anticipado, no un juicio') +
         '</div>';
    // [2.27.0] Pruebas liberadas de esta semana que pueden cubrir una fila y no lo hacen
    // (sueltas, ⚡ no planeadas, o acreditando otra semana). Se DICE aquí y en la tarjeta.
    var _sug = (b.plan && !b.weekIsFuture) ? tpWeekCreditSuggestions(b.weekDate) : [];
    var _sugPorFila = {};
    _sug.forEach(function(s) { if (s.cand.uid) _sugPorFila[s.cand.planId + '::' + s.cand.uid] = s; });
    if (_sug.length) {
        h += '<div class="tp-week-note tp-week-note--link">🔗 ' + _sug.length + ' prueba' + (_sug.length === 1 ? '' : 's') +
             ' liberada' + (_sug.length === 1 ? '' : 's') + ' de esta semana ' + (_sug.length === 1 ? 'puede' : 'pueden') +
             ' cubrir una fila del plan y no la acredita' + (_sug.length === 1 ? '' : 'n') + '. ' +
             '<button class="tp-btn tp-btn-primary" onclick="tpWeekReconcileOpen(\'' + b.weekDate + '\')">Revisar</button></div>';
    }
    if (k.declaradas) {
        h += '<div class="tp-week-note">✋ ' + k.declaradas + ' de las hechas están <strong>declaradas a mano</strong>, sin vehículo liberado que las respalde. ' +
             '<button class="tp-btn tp-btn-ghost" onclick="tpWeekReconcileOpen(\'' + b.weekDate + '\')">🔗 Buscar su vehículo</button></div>';
    }

    // ── El tablero ──
    h += tpBuildDayColumnsHTML(b, { suggest: _sugPorFila });

    // ── Lo que no cupo: se DECLARA, nunca se esconde (principio del CoP) ──
    if (b.unscheduled.length) {
        h += '<div class="tp-week-unsched tp-card"><h4>⚠️ Sin día asignado (' + b.unscheduled.length + ')</h4>' +
             '<p>No caben en los pares preacon→prueba de esta semana. Muévelas a un día posible o quítalas.</p>' +
             '<div class="tp-week-unsched-list">';
        b.unscheduled.forEach(function(r) { h += _tpWeekCardHTML(r, b.workDays, { suggest: _sugPorFila }); });
        h += '</div></div>';
    }
    // [3.24.0] Los bloques de la celda: cada lugar de prueba, con su prueba o su motivo.
    if (b.weekDate && typeof tpBlocksCardHTML === 'function') h += tpBlocksCardHTML(b.weekDate);


    h += '</div>';
    el.innerHTML = h;
    // Arrastre + teclado. Se vuelve a montar en cada pintado porque el DOM es nuevo;
    // gridDragInit desmonta los listeners anteriores por su cuenta (ns 'tp-week').
    tpWeekBoardDragInit(el);
    // La propuesta se pinta con doble RAF: tpRenderMyWeek corre dentro del
    // requestAnimationFrame de tabCacheSwitch y el nodo aún no está en pantalla.
    requestAnimationFrame(function() {
        requestAnimationFrame(function() { if (typeof tpRenderPlannerPreview === 'function') tpRenderPlannerPreview(); });
    });
    if (typeof cascadeInjectTooltipsDeferred === 'function') cascadeInjectTooltipsDeferred();
    if (typeof a11yClickables === 'function') a11yClickables(el);
}

// ═══════════════════════════════════════════════════════════════════════════════
// [v20.1] AGREGAR Y REPETIR — dos vehículos idénticos en la misma semana
//
// EL BLOQUEO ERA REAL Y ESTABA EN CUATRO SITIOS a la vez:
//   1. `tpSelectWeeklyItems` lleva un Set `used` por `desc` — el generador nunca
//      propone dos de la misma configuración.
//   2. `window._tpWeeklyManualPicks` es un array de `desc` filtrado con `.includes()`
//      — fijar la misma dos veces era imposible.
//   3. `tpAddToWeek` ofrecía `allConfigs.filter(c => !w.items.some(i => i.desc === c))`
//      — la configuración ya presente ni siquiera aparecía en el desplegable.
//   4. Y aunque se colaran dos, `tpWeekBoardRows` apuntaba las dos al MISMO vehículo.
//
// Decisión: el generador AUTOMÁTICO sigue sin repetir por su cuenta (repetir gasta
// capacidad que el déficit necesita, y nadie se lo pidió), pero **lo que el usuario
// pide a mano sí se repite**. Repetir es una intención explícita, no un accidente.
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * LA definición de "agregar una prueba al plan de una semana" desde el tablero.
 * No filtra duplicados a propósito (ver arriba). Devuelve el índice del item nuevo.
 */
function tpAddItemToWeekDay(weekIdx, desc, day, opts) {
    opts = opts || {};
    var _n = _tpIdx(weekIdx);
    if (!_n) return { ok: false, reason: 'No se encontró esa semana (el plan cambió).' };
    weekIdx = _n.weekIdx;
    var plan = _n.plan;
    var cfg = tpConfigByDesc(desc);
    if (!cfg) return { ok: false, reason: 'Esa configuración no está ni en el plan de producción ni en el catálogo.' };

    if (typeof undoPush === 'function') undoPush('testplan', 'Agregar prueba al plan');
    if (!Array.isArray(plan.items)) plan.items = [];

    var item = _tpMakeItem(cfg, (tpState.testedList || []).slice(), { manual: true, purpose: opts.purpose });
    var soak = tpSoakHoursFor(cfg);
    item.soakHours = soak.hours; item.soakSource = soak.source;

    var workDays = tpWorkDaysFor(plan);
    var par = day ? tpSlotsForSoak(soak.hours, workDays).filter(function(sl) { return sl.test === day; })[0] : null;
    if (day && !par) {
        var posibles = tpSlotsForSoak(soak.hours, workDays).filter(function(sl) { return !sl.spillsNextWeek; });
        return { ok: false,
                 reason: soak.hours + ' h de reposo no caben antes del ' + (TP_DAY_LABELS[day] || day) + '.' +
                         (posibles.length ? ' Días posibles: ' + posibles.map(function(sl) { return TP_DAY_LABELS[sl.test]; }).join(', ') + '.'
                                          : ' Con este reposo no hay ningún día posible esta semana.') };
    }
    if (par) {
        item.preconDay = par.precon; item.testDay = par.test;
        item.preconLabel = par.preconLabel; item.testLabel = par.testLabel;
        var perSlot = Math.max(1, parseInt(tpState.vehiclesPerSlot, 10) || 1);
        var ocupado = plan.items.filter(function(it) { return it.testDay === par.test; }).length;
        if (ocupado >= perSlot) item.overCapacity = true;
    } else {
        // Sin día pedido: el primer par libre; si no hay, queda declarada sin día.
        if (!tpAssignSlotForItem(plan, item)) item.unscheduled = true;
    }

    plan.items.push(item);
    var idx = plan.items.length - 1;
    tpBoardInvalidate();
    _tpTouchPlan(weekIdx);
    if (typeof auditLog === 'function') {
        var repetida = plan.items.filter(function(it) { return it.desc === desc; }).length;
        auditLog('tp', 'week_item_added', { type: 'plan', label: desc },
                 'Semana del ' + (plan.weekDate || '—') + ' · ' + (item.testDay ? TP_DAY_LABELS[item.testDay] : 'sin día') +
                 (repetida > 1 ? ' · ' + repetida + 'ª prueba de esta configuración en la semana' : '') +
                 (opts.via ? ' · ' + opts.via : ''));
    }
    return { ok: true, itemIdx: idx, testDay: item.testDay, overCapacity: !!item.overCapacity, unscheduled: !!item.unscheduled,
             catalogOnly: !!cfg._catalogOnly };
}

/**
 * Duplicar: el caso exacto que pidió el laboratorio — dos vehículos IDÉNTICOS de la
 * misma configuración en la misma semana. Busca el siguiente día legal libre; si no
 * hay, la agrega sin día y lo DECLARA en vez de inventarse un hueco.
 */
function tpDuplicateItem(weekIdx, itemIdx) {
    var _n = _tpIdx(weekIdx, itemIdx);
    if (!_n) return _tpRefLost();
    weekIdx = _n.weekIdx; itemIdx = _n.itemIdx;
    var plan = _n.plan;
    var item = _n.item;
    var cfg = tpConfigByDesc(item.desc) || item;
    var horas = (typeof item.soakHours === 'number' && item.soakHours > 0) ? item.soakHours : tpSoakHoursFor(cfg).hours;
    var perSlot = Math.max(1, parseInt(tpState.vehiclesPerSlot, 10) || 1);
    var pares = tpSlotsForSoak(horas, tpWorkDaysFor(plan)).filter(function(sl) { return !sl.spillsNextWeek; });

    // Primero un día con lugar; si todos están llenos, el siguiente día legal marcado
    // como sobrecupo — el laboratorio a veces sí se pasa, y mentirle no ayuda.
    var libre = pares.filter(function(sl) {
        return plan.items.filter(function(it) { return it.testDay === sl.test; }).length < perSlot;
    })[0] || pares[0] || null;

    var r = tpAddItemToWeekDay(weekIdx, item.desc, libre ? libre.test : null, { via: 'duplicar' });
    if (!r.ok) { showToast(r.reason, 'error'); return; }
    var n = plan.items.filter(function(it) { return it.desc === item.desc; }).length;
    showToast('Segunda unidad agregada (' + n + ' de esta configuración esta semana)' +
              (r.unscheduled ? ' — sin día libre, quedó declarada sin horario'
                             : ' · ' + TP_DAY_LABELS[r.testDay] + (r.overCapacity ? ' (sobre cupo)' : '')),
              r.unscheduled ? 'warning' : 'success', null, (typeof undoPop === 'function') ? undoPop : null);
    _tpBoardRepaint();
}

/** El selector para agregar al tablero. Reusa los optgroups por familia y el buscador. */
function tpWeekAddMenu(weekIdx, day) {
    var _n = _tpIdx(weekIdx);
    if (!_n) { showToast('Primero arma la semana.', 'info'); return; }
    weekIdx = _n.weekIdx;
    var plan = _n.plan;
    var _pid = tpPlanId(plan);
    var an = (typeof tpGetAnalysis === 'function') ? tpGetAnalysis() : [];
    // Se sugiere lo que más falta hace y NO está ya en la semana; pero abajo el
    // desplegable ofrece TODO, incluido lo repetido, que es justo lo que faltaba.
    var enSemana = {};
    (plan.items || []).forEach(function(it) { enSemana[it.desc] = (enSemana[it.desc] || 0) + 1; });
    var sug = an.filter(function(a) { return a.deficit > 0 && !enSemana[a.desc]; }).slice(0, 5);
    var todas = tpConfigCatalog().map(function(c) { return c.desc; }).sort();

    var body = '<div class="tp-week-movebox">' +
        '<p class="tp-week-movehint">Se agrega a <strong>' + (day ? TP_DAY_LABELS[day] : 'el primer día libre') + '</strong>' +
        ' de la semana del ' + (plan.weekDate || '—') + '.<br>' +
        'Puedes agregar una configuración <strong>que ya esté en la semana</strong>: son dos vehículos distintos de la misma configuración.</p>';

    // [v24] El tipo de actividad va PRIMERO: los botones de "las que más falta hacen"
    // lo leen al tocarse, y antes estaba debajo de ellos — se agregaba como
    // COP-Emisiones sin que el técnico viera que había algo que elegir.
    body += '<label class="tp-armar-field"><span>Tipo de actividad</span>' +
        '<select id="tp-week-add-purpose" class="tp-select" data-chips>' +
        TP_PURPOSES_VALID.map(function(pp) {
            return '<option value="' + pp + '"' + (pp === 'COP-Emisiones' ? ' selected' : '') + '>' +
                   (typeof uiLabel === 'function' ? uiLabel('purpose', pp) : pp) + '</option>';
        }).join('') +
        '</select></label>';

    if (sug.length) {
        body += '<div class="tp-week-addsug"><strong>Las que más falta hacen</strong>';
        sug.forEach(function(a) {
            body += '<button class="tp-week-movebtn" onclick="tpWeekDoAdd(\'' + _pid + '\',\'' + _tpQ(a.desc) + '\',' + (day ? "'" + day + "'" : 'null') + ')">' +
                    '<span class="tp-week-movebtn-day">' + tpConfigShortName(a) + '</span>' +
                    '<span class="tp-week-movebtn-sub">' + (tpConfigVariantTag(a) || '') + ' · faltan ' + a.deficit + ' de ' + a.required + '</span></button>';
        });
        body += '</div>';
    }

    body += '<div class="tp-week-addpick">' +
        '<input type="search" id="tp-week-add-search" class="tp-select" placeholder="Filtrar (modelo, motor, región…)" oninput="tpFilterPickOptions(this.value,\'tp-week-add-select\')">' +
        '<select id="tp-week-add-select" class="tp-select" size="8">' + tpBuildPickOptgroupsHTML(todas) + '</select>' +
        '<button class="tp-btn tp-btn-primary" onclick="tpWeekDoAdd(\'' + _pid + '\',null,' + (day ? "'" + day + "'" : 'null') + ')">➕ Agregar la seleccionada</button>' +
        '</div>' + tpCatalogOnlyNoteHTML() + '</div>';

    showModal({ title: '➕ Agregar prueba a la semana', type: 'info', body: body, buttons: [{ label: 'Cerrar', cls: '' }] });
    setTimeout(function() { var i = document.getElementById('tp-week-add-search'); if (i) i.focus(); }, 60);
}

function tpWeekDoAdd(weekIdx, desc, day) {
    if (!desc) {
        var sel = document.getElementById('tp-week-add-select');
        desc = sel && sel.value;
        if (!desc) { showToast('Elige una configuración de la lista.', 'info'); return; }
    }
    var _pp = document.getElementById('tp-week-add-purpose');
    var purpose = (_pp && TP_PURPOSES_VALID.indexOf(_pp.value) !== -1) ? _pp.value : null;
    var m = document.getElementById('globalModal'); if (m) m.remove();
    var r = tpAddItemToWeekDay(weekIdx, desc, day || null, { via: 'tablero', purpose: purpose });
    if (!r.ok) { showToast(r.reason, 'error'); return; }
    showToast('Agregada' + (r.unscheduled ? ' sin día libre — quedó declarada sin horario'
                                          : ' · se prueba ' + TP_DAY_LABELS[r.testDay] + (r.overCapacity ? ' (sobre cupo)' : '')) +
              (r.catalogOnly ? ' · 📦 sin volumen de producción: no cuenta para el REQ' : ''),
              r.unscheduled ? 'warning' : 'success', null, (typeof undoPop === 'function') ? undoPop : null);
    _tpBoardRepaint();
}

/**
 * [v20] Arrastrar una prueba a otro día. Usa `gridDragInit` (app.js), el mismo motor
 * del mapa del cuarto de gases: long-press de 380 ms, umbral de 15 px, dedo y ratón —
 * el laboratorio trabaja en tablet — y la alternativa de teclado de v17.8 gratis.
 *
 * El origen es el asa `.tp-week-grip` (la tarjeta no puede serlo: contiene botones) y
 * el destino es `.tp-week-col-body`. Los dos llevan `data-drag-cell`; sólo el asa lleva
 * `data-drag-id`, que es exactamente el modelo del motor: "celda con carga" vs "celda
 * vacía". Un tirón siempre pasa por `tpMoveItemToDay`, así que el rechazo con el motivo
 * escrito y el consentimiento del sobrecupo se comportan igual que por el menú.
 */
function tpWeekBoardDragInit(host) {
    if (typeof gridDragInit !== 'function' || !host) return;
    gridDragInit(host, {
        ns: 'tp-week',
        itemSelector: '.tp-week-grip, .tp-week-col-body',
        refocusSelector: '.tp-week-col-body',
        idAttr: 'data-drag-id',
        cellAttr: 'data-drag-cell',
        selectedClass: 'tp-week-grip--sel',
        ghostWidth: 44,
        // [v23] Dos cosas que faltaban para poder operar el tablero con el pulgar:
        //
        //  · `tapToMove`: un TOQUE en el asa selecciona y un toque en un día mueve —
        //    la misma máquina de estados del teclado (v17.8), que ya existía y solo se
        //    alcanzaba con Enter. En un teléfono de 427 px el tablero se apila en una
        //    columna por día; el arrastre hace `preventDefault` en `touchmove` (la
        //    página no puede desplazarse mientras arrastras) y el destino se resuelve
        //    con `elementFromPoint`, que solo ve lo que está en pantalla. Mover del
        //    lunes al viernes con el dedo era imposible. Es la pantalla desde la que
        //    se reportó el #126.
        //  · `autoScroll`: para el arrastre de verdad, desplazar al llegar al borde.
        //    Va detrás de una opción para NO tocar `invInitZoneDrag`, cuya rejilla no
        //    se desplaza.
        tapToMove: true,
        autoScroll: true,
        label: function(id, el) { return (el && el.getAttribute('aria-label')) || 'La prueba'; },
        canDrop: function(id, from, to, el) {
            if (!to || to === from || to === '_sin') return false;
            if (el && el.getAttribute('data-drag-id')) return false;   // el destino es una columna, no otra asa
            // v23: 'planId::uid'. Se parte por '::' porque un planId lleva fechas con
            // guiones y un Date.now(); partir por ':' rompería en cuanto cambie el formato.
            var p = String(id || '').split('::');
            var _n = _tpIdx(p[0], p[1]);
            if (!_n) return false;
            var plan = _n.plan, item = _n.item;
            var cfg = tpConfigByDesc(item.desc) || item;
            var horas = (typeof item.soakHours === 'number' && item.soakHours > 0) ? item.soakHours : tpSoakHoursFor(cfg).hours;
            // Sólo se pinta en verde y sólo se acepta lo que el reposo permite de verdad.
            return tpSlotsForSoak(horas, tpWorkDaysFor(plan)).some(function(sl) { return sl.test === to; });
        },
        onDrop: function(id, from, to) {
            var p = String(id || '').split('::');
            tpWeekDoMove(p[0], p[1], to, false);
        }
    });
    _tpWireSelectionBar();
}

/**
 * La barra de "estás moviendo algo".
 *
 * Se cablea UNA vez para toda la plataforma y NO repinta el tablero: repintar
 * destruiría el elemento que el usuario acaba de tocar.
 *
 * Va `position: fixed` al pie de la ventana, FUERA del flujo, y colgada de <body>.
 * La primera versión la insertaba antes del tablero y eso movía todo hacia abajo:
 * el `click` que el navegador sintetiza después de un `touchend` llega a las mismas
 * coordenadas de pantalla, que para entonces son de OTRO elemento — en la prueba a
 * 427 px, tocar el asa terminaba abriendo el modal de "Agregar prueba". Una barra
 * que aparece bajo el dedo no puede empujar lo que hay bajo el dedo. De paso, al
 * pie es donde alcanza el pulgar.
 */
function _tpWireSelectionBar() {
    if (window._tpSelBarWired) return;
    window._tpSelBarWired = true;
    document.addEventListener('grid:selection', function(e) {
        var d = (e && e.detail) || {};
        var bar = document.getElementById('tp-week-selbar');
        var board = document.getElementById('tp-myweek-board');
        if (d.ns !== 'tp-week' || !d.id) {
            if (bar) bar.remove();
            if (board) board.classList.remove('tp-week-board--picking');
            return;
        }
        if (board) board.classList.add('tp-week-board--picking');
        if (!bar) {
            bar = document.createElement('div');
            bar.id = 'tp-week-selbar';
            bar.className = 'tp-week-selbar';
            bar.setAttribute('role', 'status');
            document.body.appendChild(bar);
        }
        bar.innerHTML = '<span class="tp-week-selbar-txt">Moviendo <strong>' +
            String(d.label || 'la prueba').replace(/^Mover /, '').split('.')[0] +
            '</strong> — toca el día donde va</span>' +
            '<button class="tp-btn tp-btn-ghost" onclick="gridKbdCancel()">Cancelar</button>';
    });
}

/**
 * Abrir en Pruebas el vehículo vivo de una fila del tablero. Ir a la plataforma no
 * basta: hay que seleccionarlo en `#activeVehSelect` y disparar `loadVehicle()`, que
 * es la única forma en que COP15 carga uno. Se hace tras un RAF porque la plataforma
 * repuebla el selector al mostrarse.
 */
function tpOpenVehicleFromPlan(vehicleId) {
    // [2.12.0] Antes buscaba la pestaña "operacion" (la real es "seguimiento") y cargaba
    // el vehículo sin mostrar Operación. La navegación vive en cop15.js.
    cascadeOpenInOperation(vehicleId);
}

/**
 * Mover a otro día — POR TECLADO, y se entrega antes que el arrastre a propósito:
 * el tablero tiene que ser usable aunque el arrastre se posponga. Los días
 * imposibles salen deshabilitados CON EL MOTIVO ESCRITO, no simplemente ausentes.
 */
function tpWeekMoveMenu(weekIdx, itemIdx) {
    var _n = _tpIdx(weekIdx, itemIdx);
    if (!_n) return _tpRefLost();
    weekIdx = _n.weekIdx; itemIdx = _n.itemIdx;
    var plan = _n.plan;
    var item = _n.item;
    var _pid = tpPlanId(plan), _uid = (item && item.uid) || itemIdx, _ref = "'" + _pid + "','" + _uid + "'";
    var workDays = tpWorkDaysFor(plan);
    var cfg = tpConfigByDesc(item.desc) || item;
    var horas = (typeof item.soakHours === 'number' && item.soakHours > 0) ? item.soakHours : tpSoakHoursFor(cfg).hours;
    var pares = tpSlotsForSoak(horas, workDays);
    var usables = {};
    pares.forEach(function(s) { if (!s.spillsNextWeek) usables[s.test] = s; });
    var perSlot = Math.max(1, parseInt(tpState.vehiclesPerSlot, 10) || 1);

    var body = '<div class="tp-week-movebox">' +
        '<p class="tp-week-movehint">' + tpConfigShortName(cfg) + ' · <strong>' + horas + ' h de reposo</strong> ' +
        '(' + tpSoakHoursFor(cfg).label + ') → ' + tpSoakGapDays(horas) + ' día(s) entre preacon y prueba.</p>';
    TP_DAY_ORDER.forEach(function(d) {
        var s = usables[d];
        var ocupado = plan.items.filter(function(it, i) { return i !== itemIdx && it.testDay === d; }).length;
        var actual = item.testDay === d;
        var motivo = '';
        if (!workDays[d]) motivo = 'no es día laborable';
        else if (!s) motivo = horas + ' h de reposo no caben antes de este día';
        else if (actual) motivo = 'ya está aquí';
        var lleno = s && ocupado >= perSlot;
        body += '<button class="tp-week-movebtn' + (actual ? ' tp-week-movebtn--now' : '') + (lleno ? ' tp-week-movebtn--full' : '') + '"' +
                (motivo ? ' disabled title="' + motivo + '"' : '') +
                (motivo ? '' : ' onclick="tpWeekDoMove(' + _ref + ',\'' + d + '\',' + (lleno ? 'true' : 'false') + ')"') + '>' +
                '<span class="tp-week-movebtn-day">' + TP_DAY_LABELS[d] + '</span>' +
                '<span class="tp-week-movebtn-sub">' +
                  (motivo ? motivo : 'preacon ' + TP_DAY_LABELS[s.precon] + ' · ' + ocupado + '/' + perSlot +
                                      (lleno ? ' · SOBRE CUPO' : '')) +
                '</span></button>';
    });
    body += '</div>';

    showModal({
        title: '↪ Mover a otro día', type: 'info', body: body,
        buttons: [{ label: 'Cerrar', cls: '' }]
    });
}

/** Ejecuta el movimiento desde el menú. Confirma el sobrecupo en vez de mentir. */
function tpWeekDoMove(weekIdx, itemIdx, day, lleno) {
    var cerrar = function() { var m = document.getElementById('globalModal'); if (m) m.remove(); };
    var aplicar = function(over) {
        var r = tpMoveItemToDay(weekIdx, itemIdx, day, { overCapacity: !!over, via: over ? 'menu-sobrecupo' : 'menu' });
        cerrar();
        // El arrastre no sabe de antemano si el día está lleno (el menú sí lo pinta): si
        // resulta que lo estaba, se pide consentimiento en vez de fallar en seco.
        if (!r.ok && r.full && !over) { tpWeekDoMove(weekIdx, itemIdx, day, true); return; }
        if (!r.ok) { showToast(r.reason, 'error'); return; }
        showToast('Movida a ' + TP_DAY_LABELS[r.to] + ' · preacondiciona ' + TP_DAY_LABELS[r.precon] +
                  (r.overCapacity ? ' (sobre cupo)' : ''), 'success', null,
                  (typeof undoPop === 'function') ? undoPop : null);
        _tpBoardRepaint();
    };
    if (lleno) {
        cerrar();
        showConfirmDialog({
            title: '⬆ Ese día ya está lleno',
            message: TP_DAY_LABELS[day] + ' ya tiene su cupo de pruebas.\n\n' +
                     'El laboratorio a veces sí se pasa; si la mueves, queda MARCADA como sobre cupo ' +
                     'para que el número no mienta.',
            type: 'warning', confirmText: 'Mover de todos modos', cancelText: 'Cancelar'
        }).then(function(ok) { if (ok) aplicar(true); });
        return;
    }
    aplicar(false);
}

/** Acciones secundarias de la tarjeta. */
function tpWeekCardMenu(weekIdx, itemIdx) {
    var _n = _tpIdx(weekIdx, itemIdx);
    if (!_n) return _tpRefLost();
    weekIdx = _n.weekIdx; itemIdx = _n.itemIdx;
    var plan = _n.plan;
    var item = _n.item;
    var _pid = tpPlanId(plan), _uid = (item && item.uid) || itemIdx, _ref = "'" + _pid + "','" + _uid + "'";
    var body = '<div class="tp-week-movebox">' +
        '<p class="tp-week-movehint">' + (item.desc || '') + '</p>' +
        '<button class="tp-week-movebtn" onclick="document.getElementById(\'globalModal\').remove();tpDuplicateItem(' + _ref + ')">' +
          '<span class="tp-week-movebtn-day">⧉ Otra unidad igual</span>' +
          '<span class="tp-week-movebtn-sub">Un SEGUNDO vehículo de esta misma configuración en la semana</span></button>' +
        '<button class="tp-week-movebtn" onclick="document.getElementById(\'globalModal\').remove();tpWeekMoveMenu(' + _ref + ')">' +
          '<span class="tp-week-movebtn-day">↪ Mover a otro día</span></button>' +
        '<button class="tp-week-movebtn" onclick="document.getElementById(\'globalModal\').remove();tpLinkVehicleMenu(' + _ref + ')">' +
          '<span class="tp-week-movebtn-day">🔗 Vincular con una prueba</span>' +
          '<span class="tp-week-movebtn-sub">Las pruebas de la semana, por VIN</span></button>' +
        '<button class="tp-week-movebtn" onclick="document.getElementById(\'globalModal\').remove();tpOpenSubstituteModal(' + _ref + ')">' +
          '<span class="tp-week-movebtn-day">🔄 Sustituir</span>' +
          '<span class="tp-week-movebtn-sub">Misma familia, misma norma o misma región</span></button>' +
        (item.unplanned
          ? '<button class="tp-week-movebtn tp-week-movebtn--danger" onclick="document.getElementById(\'globalModal\').remove();tpUnplanCreditedItem(' + _ref + ')">' +
              '<span class="tp-week-movebtn-day">⚡ Quitar del plan (entró sola)</span>' +
              '<span class="tp-week-movebtn-sub">Sale de la semana. La prueba sigue contando en la cobertura: la evidencia no se borra.</span></button>'
          : '') +
        '<button class="tp-week-movebtn tp-week-movebtn--danger" onclick="document.getElementById(\'globalModal\').remove();tpRemoveWeeklyItem(' + _ref + ')">' +
          '<span class="tp-week-movebtn-day">🗑 Quitar del plan</span></button>';
    if (Array.isArray(item.moves) && item.moves.length) {
        body += '<div class="tp-week-moves"><strong>Movimientos</strong>' +
                item.moves.slice().reverse().map(function(m) {
                    return '<div>' + (TP_DAY_LABELS[m.from] || '—') + ' → ' + (TP_DAY_LABELS[m.to] || '—') +
                           ' · ' + String(m.at || '').slice(0, 10) + (m.by ? ' · ' + m.by : '') + '</div>';
                }).join('') + '</div>';
    }
    body += '</div>';
    showModal({ title: '⋯ Acciones', type: 'info', body: body, buttons: [{ label: 'Cerrar', cls: '' }] });
}

// ═══ WEEKLY PLAN TAB ═══
/**
 * El `<select>` de configuraciones eran 173 opciones PLANAS con el `desc` completo
 * (58-84 caracteres): imposible de recorrer. Se agrupa por familia — la misma
 * `tpFamilyKeyForCfg` que usa todo lo demás — y cada opción muestra solo lo que la
 * distingue dentro de su grupo.
 */
function tpBuildPickOptgroupsHTML(descs) {
    var porFamilia = {};
    (descs || []).forEach(function(d) {
        var c = tpConfigByDesc(d);
        if (!c) { (porFamilia['(sin catálogo)'] = porFamilia['(sin catálogo)'] || []).push({ desc: d, etiqueta: d }); return; }
        // 2.0.0: lo que solo existe en el catálogo del Alta se DECLARA en su propio
        // grupo, al final — se puede planear a mano, pero no cuenta para el REQ.
        var fam = (c._catalogOnly ? '\uFFFF' : '') + tpConfigShortName(c) + ' · ' + (c.rgn || '?') +
                  (c._catalogOnly ? ' · sin volumen de producción' : '');
        (porFamilia[fam] = porFamilia[fam] || []).push({ desc: d, etiqueta: tpConfigVariantTag(c) || d, cfg: c });
    });
    return Object.keys(porFamilia).sort().map(function(famKey) {
        var fam = famKey.replace(/^\uFFFF/, '📦 ');
        return '<optgroup label="' + fam + '">' + porFamilia[famKey].map(function(o) {
            // El `desc` completo va en data-full para que el buscador empate por
            // cualquier campo, no solo por lo que se ve.
            return '<option value="' + o.desc + '" data-full="' + o.desc.toLowerCase() + '">' + o.etiqueta + '</option>';
        }).join('') + '</optgroup>';
    }).join('');
}

/** Buscador del selector. Oculta opciones y los grupos que se quedan vacíos. */
function tpFilterPickOptions(q, selectId) {
    var sel = document.getElementById(selectId || 'tp-manual-pick-select');
    if (!sel) return;
    var t = String(q || '').trim();
    Array.prototype.forEach.call(sel.querySelectorAll('optgroup'), function(g) {
        var visibles = 0;
        Array.prototype.forEach.call(g.querySelectorAll('option'), function(o) {
            var ok = tpSearchMatch((o.getAttribute('data-full') || o.value || '') + ' ' + g.label, t);
            o.hidden = !ok;
            if (ok) visibles++;
        });
        g.hidden = visibles === 0;
    });
}

// [v23] `tpGenerateAndOpen` y `tpRenderWeekly` se ELIMINARON con la pestaña
// "Armar semana". `tpRenderWeekly` era un solo `innerHTML` de ~140 líneas que hacía
// cuatro trabajos —configurar, ponderar, previsualizar y listar semanas— en una
// pantalla distinta de la que mostraba el resultado. Su contenido vive ahora en
// `tpBuildArmarCardHTML`, dentro de Mi semana, reducido a cuatro decisiones; las
// perillas de ranking se mudaron a Reglas y el índice de semanas al pie del tablero.

function tpScoreBadge(item) {
    if (!item._scoreDetail) return '';
    var d = item._scoreDetail;
    var color = d.deficit >= 3 ? 'var(--tp-red)' : d.deficit >= 1 ? 'var(--tp-amber)' : 'var(--tp-green)';
    var icon = d.deficit >= 3 ? '🔴' : d.deficit >= 1 ? '🟡' : '🟢';
    var lastStr = d.lastTested ? ' | Ultimo: ' + d.lastTested : '';
    return '<span style="font-size: var(--fs-xs);padding: var(--space-2xs) var(--space-xs);border-radius: var(--radius-md);background:' + color + '15;color:' + color + ';border:1px solid ' + color + '30;flex-shrink:0;cursor:help;" title="Score: ' + (d.score||0).toFixed(1) + ' | Deficit: ' + d.deficit + lastStr + ' | ' + d.reason + '">' + icon + ' D:' + d.deficit + ' S:' + (d.score||0).toFixed(1) + '</span>';
}

// Renders the "Iniciar test" button shown on each weekly-plan item
// (hidden while the week is in edit mode or the item is already completed).
function tpStartTestButton(weekIdx, itemIdx, item, isEdit) {
    if (isEdit || item.completed) return '';
    return '<button onclick="tpStartTestFromPlan(' + (typeof weekIdx === 'string' ? "'" + weekIdx + "'" : weekIdx) + ',' + (typeof itemIdx === 'string' ? "'" + itemIdx + "'" : itemIdx) + ')" ' +
        'class="tp-btn tp-btn-primary" ' +
        'style="font-size: var(--fs-sm);padding: var(--space-2xs) var(--space-sm);white-space:nowrap;" ' +
        'title="Da de alta la unidad de esta fila: solo pide el VIN">' +
        '▶ Iniciar test</button>';
}

// Kick off a test for a planned configuration. Stores a preload payload
// and jumps to COP15 → Alta, where cop15PreloadFromPlan() fills the form.
function tpStartTestFromPlan(weekIdx, itemIdx) {
    var _n = _tpIdx(weekIdx, itemIdx);
    if (!_n) return _tpRefLost();
    weekIdx = _n.weekIdx; itemIdx = _n.itemIdx;
    var item = _n.item;

    // [3.28.0] Una fila de correlación no es una configuración del plan: precarga el VIN del
    // Master, el propósito y la configuración de su última prueba (si tiene), nunca el texto
    // de la fila como si fuera un código.
    if (tpItemIsActivity(item)) {
        var mv = String(item.masterVin || '').toUpperCase(), prevV = null;
        if (mv && typeof db !== 'undefined' && db && Array.isArray(db.vehicles)) {
            db.vehicles.forEach(function(v) {
                if (v && String(v.vin || '').toUpperCase() === mv && v.configCode &&
                    (!prevV || String(v.registeredAt || '') > String(prevV.registeredAt || ''))) prevV = v;
            });
        }
        window._pendingCop15Preload = {
            source: 'weekly-plan', activity: item.activity, weekIdx: weekIdx, itemIdx: itemIdx,
            planId: tpPlanId(_n.plan), itemUid: item.uid || null,
            configCode: prevV ? prevV.configCode : '', purpose: item.purpose || 'Correlacion', vin: mv, planItem: null
        };
    } else
    window._pendingCop15Preload = {
        source: 'weekly-plan',
        weekIdx: weekIdx,
        itemIdx: itemIdx,
        // v23: identidad estable del plan y del item. `weekIdx`/`itemIdx` viajan solo
        // como respaldo — el vehículo puede tardar días en liberarse y para entonces
        // los índices ya no significan lo mismo.
        planId: tpPlanId(_n.plan),
        itemUid: item.uid || null,
        configCode: item.desc || '',
        // v23: el propósito de la FILA manda; `tpPurposeForRegion` solo es el default
        // con el que nació. Si alguien planeó un EO-OBD2, el alta no debe proponer COP.
        purpose: item.purpose || tpPurposeForCfg(item),
        planItem: {
            desc: item.desc,
            mod: item.mod || '', my: item.my || '', eng: item.eng || '',
            tx: item.tx || '', reg: item.reg || '', ep: item.ep || '',
            rgn: item.rgn || '', drv: item.drv || '', body: item.body || '',
            tire: item.tire || '', engpkg: item.engpkg || ''
        }
    };

    // [3.40.0] La configuración ya la dice la fila: solo falta el VIN. La hoja "Llegó una unidad"
    // lo pide y nada más. Si la configuración no está en el catálogo, el Alta de siempre.
    var _pre = window._pendingCop15Preload;
    if (!tpItemIsActivity(item) && typeof diaLlegadaOpen === 'function' && tpPickerSource().list.some(function(c) { return c.desc === item.desc; })) {
        window._pendingCop15Preload = null;
        diaLlegadaOpen({ desc: item.desc, purpose: _pre.purpose, pre: _pre });
        return;
    }

    if (typeof showToast === 'function') {
        showToast('Abriendo Alta con configuración precargada…', 'info');
    }

    // Switch platform to COP15, then to the Alta tab, then apply preload.
    if (typeof switchPlatform === 'function') {
        switchPlatform('cop15');
    }
    setTimeout(function () {
        var altaTab = document.querySelector('#platform-cop15 .tab[data-tab="alta"]');
        if (altaTab) altaTab.click();
        setTimeout(function () {
            if (typeof cop15PreloadFromPlan === 'function') {
                cop15PreloadFromPlan(window._pendingCop15Preload);
            }
        }, 120);
    }, 150);
}

// ═══════════════════════════════════════════════════════════════════════════════
// [v20] LA PALOMITA MANUAL, DURABLE Y HONESTA
//
// Antes `tpToggleWeeklyItem` solo escribía `item.completed` DENTRO del plan y nunca
// tocaba `testedList`. Borrar el plan se llevaba la palomita: la única prueba de que
// alguien declaró "esto ya se hizo" desaparecía, y la configuración volvía a
// proponerse la semana siguiente. Ésa fue la pérdida real que reportó el laboratorio.
//
// Ahora la palomita deja un registro propio en `testedList`, marcado como DECLARADO
// (`source:'plan-manual'`, `verified:false`) — nunca disfrazado de liberación real.
//
// `verified` es OPT-OUT a propósito: su AUSENCIA significa verificada. Así las ~500
// filas que ya existen no necesitan migración y un pull desde código viejo no las
// degrada. Barato, a prueba de sync, sin migración.
// ═══════════════════════════════════════════════════════════════════════════════

var TP_DECLARED_NOTE = 'Declarada en el plan — sin vehículo liberado';

/** ¿Esta fila de `testedList` es evidencia real o una declaración a mano? */
function tpTestedIsDeclared(t) { return !!(t && t.verified === false); }

/** ¿Hay evidencia REAL (liberación) de esa config dentro de la semana del plan? */
function _tpHasVerifiedInWeek(plan, desc) {
    var d0 = plan && plan.weekDate;
    if (!d0) return false;
    var fin = new Date(d0 + 'T00:00:00');
    if (isNaN(fin.getTime())) return false;
    fin.setDate(fin.getDate() + 6);
    var d1 = (typeof _tpFmtDate === 'function') ? _tpFmtDate(fin) : d0;
    return (tpState.testedList || []).some(function(t) {
        return t && t.configText === desc && !tpTestedIsDeclared(t) && t.date >= d0 && t.date <= d1;
    });
}

/**
 * Escribe la declaración. Idempotente por planId + identidad del item.
 *
 * v23: se empata por `itemUid`, no por `itemIdx`. `itemIdx` es un índice dentro de
 * `plan.items` y `tpRemoveWeeklyItem` hace `splice()`: al quitar una fila, TODAS las
 * declaraciones posteriores quedaban apuntando en silencio a otro item. Con las filas
 * auto-agregadas de Cascade (que se pueden quitar del plan) eso pasaría a diario.
 * `itemIdx` se sigue escribiendo y leyendo como respaldo de las filas pre-v23.
 */
function _tpDeclareTested(plan, item, itemIdx) {
    if (!Array.isArray(tpState.testedList)) tpState.testedList = [];
    var pid = tpPlanId(plan);
    var uid = item && item.uid;
    var ya = tpState.testedList.some(function(t) {
        if (!t || t.planId !== pid || !tpTestedIsDeclared(t)) return false;
        return uid ? (t.itemUid === uid || (!t.itemUid && t.itemIdx === itemIdx))
                   : (t.itemIdx === itemIdx);
    });
    if (ya) return false;
    tpState.testedList.push({
        itemUid: uid || null,
        configText: item.desc,
        date: (typeof localToday === 'function') ? localToday() : new Date().toISOString().slice(0, 10),
        note: TP_DECLARED_NOTE,
        source: 'plan-manual',
        // [v23.1] La declaración hereda el propósito de la fila: palomear una prueba de
        // OBD2 la marca como hecha (el compromiso de la semana se cumplió) pero no baja
        // el déficit de emisiones. Sin este campo la declaración acreditaría por omisión.
        purpose: (item && item.purpose) || null,
        verified: false,
        planId: pid,
        itemIdx: itemIdx,
        by: (typeof authGetCurrentUser === 'function' && authGetCurrentUser()) ? authGetCurrentUser().name : ''
    });
    return true;
}

/**
 * Retira la declaración. Empata por planId + identidad del item, NUNCA por `desc`:
 * dos semanas distintas comparten descripción y despalomear una borraría la otra.
 * v23: `itemUid` primero, `itemIdx` como respaldo para las filas pre-v23.
 */
function _tpUndeclareTested(plan, itemIdx, item) {
    if (!Array.isArray(tpState.testedList)) return false;
    var pid = tpPlanId(plan);
    var uid = item && item.uid;
    var antes = tpState.testedList.length;
    tpState.testedList = tpState.testedList.filter(function(t) {
        if (!t || t.planId !== pid || !tpTestedIsDeclared(t)) return true;
        var empata = uid ? (t.itemUid === uid || (!t.itemUid && t.itemIdx === itemIdx))
                         : (t.itemIdx === itemIdx);
        return !empata;
    });
    return tpState.testedList.length < antes;
}

function tpToggleWeeklyItem(weekIdx, itemIdx) {
    var _n = _tpIdx(weekIdx, itemIdx);
    if (!_n) return _tpRefLost();
    weekIdx = _n.weekIdx; itemIdx = _n.itemIdx;
    const plan = _n.plan;
    const item = _n.item;
    tpEnsurePlanIds();
    item.completed = !item.completed;
    item.completedDate = item.completed ? new Date().toISOString() : null;

    if (item.completed) {
        // Si YA hay evidencia real de esa config dentro de la semana del plan, la
        // palomita solo confirma lo que existe: no se declara nada y no se cuenta
        // doble. `declared` es lo que distingue una cosa de la otra, y viaja a la
        // foto archivada (_tpWeekHistoryEntry ya lo lee).
        item.declared = !_tpHasVerifiedInWeek(plan, item.desc);
        if (item.declared) _tpDeclareTested(plan, item, itemIdx);
        // NO se llama a tpCreditReleaseToWeek: palomear ESTE item no debe
        // acreditar de rebote el mismo `desc` en otra semana. Una prueba, un item.
        if (typeof auditLog === 'function') {
            auditLog('tp', item.declared ? 'week_item_declared' : 'week_item_checked',
                     { type: 'plan', label: item.desc },
                     'Semana del ' + (plan.weekDate || '—') + (item.declared ? ' · declarada a mano, sin vehículo liberado' : ''));
        }
    } else {
        var quitada = _tpUndeclareTested(plan, itemIdx, item);
        delete item.declared;
        if (typeof auditLog === 'function') {
            auditLog('tp', 'week_item_unchecked', { type: 'plan', label: item.desc },
                     'Semana del ' + (plan.weekDate || '—') + (quitada ? ' · se retiró la declaración' : ''));
        }
    }

    // Obligatorio: la clave del cache de tpGetAnalysis es (nº configs, nº probadas,
    // última fecha) — palomear y despalomear el mismo día la deja idéntica.
    tpInvalidateCache();
    _tpTouchPlan(weekIdx);
    tpRender(); tpUpdateBadges();
}

// ╔══════════════════════════════════════════════════════════════════════╗
// ║  PLAN DE RECUPERACIÓN — capacidad restante × prioridad × deadlines    ║
// ╚══════════════════════════════════════════════════════════════════════╝

// Reglas de prioridad por defecto (editables en la pestaña Recuperación).
// Esquema corporativo: P1 = EU COP (Euro6e); P2 = COP Euro5~Euro6d; P3 = US CL4 1.6/2.0.
// (PVV standardization se omite por indicación del usuario.)
function tpDefaultPriorityRules() {
    return [
        { id:'p1eu7',  tier:1, region:'EUROPE', regulation:'PRE-EURO 7', modelMatch:'',    engMatch:'',     label:'P1 · EU COP (Pre-Euro7/Euro6e)' },
        { id:'p1eu',   tier:1, region:'EUROPE', regulation:'*',          modelMatch:'',    engMatch:'',     label:'P1 · EU COP (Europa)' },
        { id:'p2e5',   tier:2, region:'*',      regulation:'EURO-5',     modelMatch:'',    engMatch:'',     label:'P2 · COP Euro5' },
        { id:'p2e6',   tier:2, region:'*',      regulation:'EURO-6C',    modelMatch:'',    engMatch:'',     label:'P2 · COP Euro6' },
        { id:'p3c16',  tier:3, region:'USA',    regulation:'*',          modelMatch:'CL4', engMatch:'1.6',  label:'P3 · US CL4 1.6' },
        { id:'p3c16b', tier:3, region:'USA',    regulation:'*',          modelMatch:'CL4', engMatch:'1600', label:'P3 · US CL4 1600cc' },
        { id:'p3c20',  tier:3, region:'USA',    regulation:'*',          modelMatch:'CL4', engMatch:'2.0',  label:'P3 · US CL4 2.0' },
        { id:'p3c20b', tier:3, region:'USA',    regulation:'*',          modelMatch:'CL4', engMatch:'2000', label:'P3 · US CL4 2000cc' },
        // P4/P5 (v15.8, adaptado del esquema del laboratorio hermano). Nota: P1 EUROPE/* va
        // antes y "primera regla gana" — un Euro-2 europeo sigue siendo P1 (COP UE manda).
        { id:'p4e2',   tier:4, region:'*',      regulation:'EURO-2',     modelMatch:'',    engMatch:'',     label:'P4 · Legacy Euro 2' },
        { id:'p4e3',   tier:4, region:'*',      regulation:'EURO-3',     modelMatch:'',    engMatch:'',     label:'P4 · Legacy Euro 3' },
        { id:'p4e4',   tier:4, region:'*',      regulation:'EURO-4',     modelMatch:'',    engMatch:'',     label:'P4 · Legacy Euro 4' },
        { id:'p5ev1',  tier:5, region:'*',      regulation:'120V',       modelMatch:'',    engMatch:'',     label:'P5 · EV/Eléctrico (120V)' },
        { id:'p5ev2',  tier:5, region:'*',      regulation:'220V',       modelMatch:'',    engMatch:'',     label:'P5 · EV/Eléctrico (220V)' }
    ];
}

// Migración suave (v15.8): añade las reglas default P4/P5 a estados persistidos, respetando
// personalizaciones — solo si no existe ya el id NI ninguna regla propia en ese tier.
function tpEnsurePriorityRuleDefaults() {
    var rules = tpState.priorityRules;
    if (!rules || !rules.length) return;
    var added = [];
    tpDefaultPriorityRules().forEach(function(d) {
        if (d.tier < 4) return;
        if (rules.some(function(r) { return r.id === d.id; })) return;
        if (rules.some(function(r) { return r.tier === d.tier; })) return; // tier ya personalizado
        rules.push(d); added.push(d.label);
    });
    if (added.length) {
        if (!(parseInt(tpState.maxTiers, 10) >= 5)) tpState.maxTiers = 5;
        tpSave();
        if (typeof auditLog === 'function') auditLog('tp', 'priority_rules_migrated', null, 'Reglas default añadidas: ' + added.join(', '));
    }
}

function _tpNorm(s) { return (s == null ? '' : String(s)).trim().toUpperCase(); }

// Niveles de prioridad configurables (1..10) y su paleta de color.
// [v17.4] Paleta P1..P10 recalculada: la original fallaba contraste AA en 9 de 10 colores
// como relleno con texto blanco encima (usado en la barra de recuperación, tpTierColor()).
// Mismos matices, oscurecidos hasta pasar >=4.5:1 con blanco (ver CHANGELOG v17.4).
var _TP_TIER_COLORS = ['#eb1515', '#9e6506', '#1e6ff5', '#8452f5', '#0b815a', '#e0177a', '#047a8f', '#c35305', '#54820e', '#64748b'];
function tpMaxTiers() { var n = parseInt(tpState.maxTiers, 10); return (isNaN(n) || n < 1) ? 3 : Math.min(n, 10); }
function tpTierColor(t) { return (!t || t < 1) ? 'var(--border-strong)' : _TP_TIER_COLORS[(t - 1) % _TP_TIER_COLORS.length]; }

// v15.8: badge "última prueba" de una familia (verde <30d, ámbar 30-90d, rojo >90d).
function tpLastTestBadge(f) {
    if (!f.lastTestDate) {
        if (!(f.totalRequired > 0)) return '';
        return '<span class="tp-badge" style="background:rgba(148,163,184,0.15);color:var(--muted);font-size: var(--fs-xs);" title="Sin pruebas registradas">⏱ Nunca</span>';
    }
    var d = f.daysSinceTest;
    var color = d < 30 ? 'var(--tp-green)' : d <= 90 ? 'var(--tp-amber)' : 'var(--tp-red)';
    var bg = d < 30 ? 'rgba(34,197,94,0.15)' : d <= 90 ? 'rgba(245,158,11,0.15)' : 'rgba(239,68,68,0.15)';
    var fecha = new Date(f.lastTestDate + 'T12:00:00').toLocaleDateString('es-MX');
    var txt = d === 0 ? 'hoy' : 'hace ' + d + 'd';
    return '<span class="tp-badge" style="background:' + bg + ';color:' + color + ';font-size: var(--fs-sm);font-weight:700;" title="Última prueba: ' + fecha + '">⏱ ' + txt + '</span>';
}
function tpSetMaxTiers(val) {
    var n = parseInt(val, 10);
    tpState.maxTiers = isNaN(n) ? 3 : Math.min(Math.max(n, 1), 10);
    tpSave(); tpRender();
}

// Mapa campo-de-regla -> campo-de-config ('familyMatch' es especial, no está aquí).
var _TP_RULE_FIELDS = { region: 'rgn', regulation: 'reg', modelMatch: 'mod', engMatch: 'eng', bodyMatch: 'body', drvMatch: 'drv' };
// Orden de evaluación / columnas (familia primero, luego atributos).
var _TP_RULE_ALLFIELDS = ['familyMatch', 'region', 'regulation', 'modelMatch', 'engMatch', 'bodyMatch', 'drvMatch'];

// ¿La config cumple la restricción de la regla para un campo? familia = clave exacta; región/regulación = exacto; resto = substring.
function _tpRuleMatchField(cfg, rule, field) {
    if (field === 'familyMatch') {
        var fv = rule.familyMatch;
        if (!fv || fv === '*') return true;
        return tpFamilyKeyForCfg(cfg) === fv;
    }
    var val = rule[field];
    if (!val || val === '*') return true;
    var cv = _tpNorm(cfg[_TP_RULE_FIELDS[field]]);
    if (field === 'region' || field === 'regulation') return cv === _tpNorm(val);
    return cv.indexOf(_tpNorm(val)) !== -1;
}

// Clasifica una config en P1..PN según las reglas (primera coincidencia gana). null = sin prioridad.
function tpClassifyTier(cfg) {
    var rules = tpState.priorityRules || [];
    for (var i = 0; i < rules.length; i++) {
        var r = rules[i], ok = true;
        for (var j = 0; j < _TP_RULE_ALLFIELDS.length; j++) {
            if (!_tpRuleMatchField(cfg, r, _TP_RULE_ALLFIELDS[j])) { ok = false; break; }
        }
        if (ok) return r.tier;
    }
    return null;
}

// Etiqueta legible de la familia (mismo agrupamiento que el dashboard de Familias: tpFamilyKeyForCfg).
function tpFamilyLabel(cfg) {
    var parts = [cfg.mod, cfg.eng, cfg.tx, cfg.my, cfg.reg];
    if (cfg.ep && cfg.ep !== '0') parts.push(cfg.ep);
    if (cfg.engpkg && cfg.engpkg !== '0') parts.push(cfg.engpkg);
    return parts.filter(Boolean).join(' · ');
}

// Cascade: opciones {value,label} para un campo, dado lo ya elegido en los OTROS campos de la regla.
function tpRuleFieldOptions(rule, field) {
    var configs = (tpState.planData || []).filter(function(c) {
        return _TP_RULE_ALLFIELDS.every(function(f) { return f === field ? true : _tpRuleMatchField(c, rule, f); });
    });
    if (field === 'familyMatch') {
        var seen = {}, out = [];
        configs.forEach(function(c) { var k = tpFamilyKeyForCfg(c); if (!seen[k]) { seen[k] = true; out.push({ value: k, label: tpFamilyLabel(c) }); } });
        out.sort(function(a, b) { return a.label < b.label ? -1 : a.label > b.label ? 1 : 0; });
        return out;
    }
    var self = _TP_RULE_FIELDS[field], set = {};
    configs.forEach(function(c) { var v = c[self]; if (v !== undefined && v !== null && v !== '') set[v] = true; });
    return Object.keys(set).sort().map(function(v) { return { value: v, label: v }; });
}

// Pendientes (déficit) clasificados por prioridad, con deadline de familia. Reúsa tpGetAnalysis + tpFamilyOverrideFor.
function tpRecoveryPending() {
    var analysis = tpGetAnalysis();
    var maxT = tpMaxTiers();
    var byTier = { none: [] };
    var totals = { tiers: {}, none: 0, totalDeficit: 0 };
    var t;
    for (t = 1; t <= maxT; t++) { byTier[t] = []; totals.tiers[t] = 0; }
    var maxSeen = maxT;
    analysis.forEach(function(cfg) {
        if (cfg.deficit <= 0) return;
        var tier = tpClassifyTier(cfg);
        if (tier && tier > 0) {
            if (!byTier[tier]) { byTier[tier] = []; totals.tiers[tier] = 0; }
            if (tier > maxSeen) maxSeen = tier;
        } else {
            tier = null;
        }
        var ov = tpFamilyOverrideFor(cfg);
        var item = {
            desc: cfg.desc, mod: cfg.mod, rgn: cfg.rgn, reg: cfg.reg, eng: cfg.eng,
            deficit: cfg.deficit, score: cfg.score, tier: tier,
            familyKey: tpFamilyKeyForCfg(cfg),
            deadline: ov && ov.deadline ? ov.deadline : '',
            daysToDeadline: ov ? ov.days : null,
            criticality: ov ? ov.criticality : 'normal'
        };
        (tier ? byTier[tier] : byTier.none).push(item);
        if (tier) totals.tiers[tier] += cfg.deficit; else totals.none += cfg.deficit;
        totals.totalDeficit += cfg.deficit;
    });
    function ord(a, b) {
        var aHas = a.daysToDeadline !== null && a.deadline, bHas = b.daysToDeadline !== null && b.deadline;
        if (aHas && bHas && a.daysToDeadline !== b.daysToDeadline) return a.daysToDeadline - b.daysToDeadline;
        if (aHas && !bHas) return -1;
        if (!aHas && bHas) return 1;
        return b.score - a.score;
    }
    var tiers = [];
    for (t = 1; t <= maxSeen; t++) { if (!byTier[t]) { byTier[t] = []; totals.tiers[t] = 0; } tiers.push(t); }
    Object.keys(byTier).forEach(function(k) { byTier[k].sort(ord); });
    return { byTier: byTier, totals: totals, tiers: tiers };
}

// Lunes (Date) de la semana que contiene a d.
function _tpMonday(d) {
    var dt = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    var day = dt.getDay();              // 0=Dom .. 6=Sab
    dt.setDate(dt.getDate() + (day === 0 ? -6 : 1 - day));
    return dt;
}
function _tpFmtDate(dt) {
    return dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0') + '-' + String(dt.getDate()).padStart(2, '0');
}

// Deadline más lejano (global + por familia) para extender el horizonte; null si no hay.
function tpRecoveryHorizonEnd() {
    var dates = [];
    if (tpState.recoveryUntil) dates.push(tpState.recoveryUntil);
    if (tpState.deadline) dates.push(tpState.deadline);
    var fo = tpState.familyOverrides || {};
    Object.keys(fo).forEach(function(k) { if (fo[k] && fo[k].deadline) dates.push(fo[k].deadline); });
    if (!dates.length) return new Date().getFullYear() + '-12-31'; // por defecto: hasta fin del año en curso
    dates.sort();
    return dates[dates.length - 1];
}

var _TP_DEFAULT_WD = { dom: false, lun: true, mar: true, mie: true, jue: true, vie: true, sab: false };

// Lista de semanas (lunes) desde fromDate hasta el horizonte, con disponibilidad/capacidad resueltas.
function tpRecoveryWeeks(fromDate) {
    var start = _tpMonday(fromDate || new Date());
    var endMon = _tpMonday(new Date(tpRecoveryHorizonEnd() + 'T12:00:00'));
    var nWeeks = Math.floor((endMon - start) / (7 * 86400000)) + 1;
    nWeeks = Math.min(Math.max(nWeeks, 1), 60);
    var dayKeys = ['dom', 'lun', 'mar', 'mie', 'jue', 'vie', 'sab'];
    var weeks = [];
    for (var i = 0; i < nWeeks; i++) {
        var mon = new Date(start); mon.setDate(start.getDate() + i * 7);
        var key = _tpFmtDate(mon);
        var av = (tpState.weekAvailability || {})[key] || {};
        var available = av.available !== false;                 // default disponible
        var workDays = av.workDays || _TP_DEFAULT_WD;
        var attendDays = dayKeys.filter(function(d) { return workDays[d]; }).length;
        var slots = tpBuildTestSlots(workDays).length;
        var capNum = (av.capacity !== undefined && av.capacity !== null) ? av.capacity : (tpState.capacity || 8);
        // v20: el tope físico es el nº de pares preacon→prueba que caben en la semana, por los
        // vehículos que caben en cada par. ANTES effCap usaba capNum a secas e IGNORABA `slots`,
        // así que con lun-vie (4 pares × 1 veh) Recuperación agendaba 8 donde caben 4 — el doble.
        // Es el mismo tope que tpWeekCapacity ya aplica en el plan semanal desde v16.4.
        var _perSlot = Math.max(1, parseInt(tpState.vehiclesPerSlot, 10) || 1);
        var capFisica = slots * _perSlot;
        var effCap = available ? Math.max(0, Math.min(capNum, capFisica)) : 0;
        weeks.push({ monday: key, mondayDate: mon, available: available, capacity: capNum, slots: slots, attendDays: attendDays, workDays: workDays, effCap: effCap, note: av.note || '' });
    }
    return weeks;
}

// Motor: asigna los pendientes (P1→P3, urgencia de deadline, score) a las semanas disponibles.
function tpBuildRecoveryPlan() {
    var pend = tpRecoveryPending();
    var weeks = tpRecoveryWeeks(new Date());
    var ordered = [];
    pend.tiers.forEach(function(t) { ordered = ordered.concat(pend.byTier[t]); });
    ordered = ordered.concat(pend.byTier.none);
    var units = [];
    ordered.forEach(function(it) { for (var k = 0; k < it.deficit; k++) units.push(it); });

    var schedule = weeks.map(function(w) {
        return { monday: w.monday, mondayDate: w.mondayDate, available: w.available, effCap: w.effCap, items: [] };
    });
    var unscheduled = [], deadlineRisk = [], ui = 0;
    for (var wi = 0; wi < schedule.length && ui < units.length; wi++) {
        var wk = schedule[wi];
        if (!wk.available || wk.effCap <= 0) continue;
        for (var c = 0; c < wk.effCap && ui < units.length; c++) {
            var unit = units[ui++];
            wk.items.push(unit);
            if (unit.deadline) {
                var dlMon = _tpMonday(new Date(unit.deadline + 'T12:00:00'));
                if (wk.mondayDate > dlMon) deadlineRisk.push({ item: unit, week: wk.monday });
            }
        }
    }
    for (; ui < units.length; ui++) unscheduled.push(units[ui]);

    function etaFor(tier) {
        if (unscheduled.some(function(it) { return it.tier === tier; })) return null;
        var last = -1;
        schedule.forEach(function(w, idx) { if (w.items.some(function(it) { return it.tier === tier; })) last = idx; });
        return last < 0 ? 0 : last + 1;
    }
    var lastUsed = schedule.reduce(function(m, w, idx) { return w.items.length ? idx : m; }, -1);
    var etaByTier = {};
    pend.tiers.forEach(function(t) { etaByTier[t] = etaFor(t); });
    var summary = {
        pending: pend.totals,
        tiers: pend.tiers,
        availWeeks: weeks.filter(function(w) { return w.available && w.effCap > 0; }).length,
        totalCap: schedule.reduce(function(s, w) { return s + (w.available ? w.effCap : 0); }, 0),
        scheduledCount: units.length - unscheduled.length,
        unscheduledCount: unscheduled.length,
        deadlineRiskCount: deadlineRisk.length,
        etaByTier: etaByTier,
        etaAll: unscheduled.length > 0 ? null : (lastUsed + 1)
    };
    return { schedule: schedule, unscheduled: unscheduled, deadlineRisk: deadlineRisk, summary: summary, pending: pend, weeks: weeks };
}

// ── Mutadores de disponibilidad semanal ──
function _tpEnsureWeekAv(monday) {
    if (!tpState.weekAvailability) tpState.weekAvailability = {};
    if (!tpState.weekAvailability[monday]) tpState.weekAvailability[monday] = { available: true, capacity: null, workDays: null, note: '' };
    return tpState.weekAvailability[monday];
}
function tpToggleWeekAvailable(monday) {
    var av = _tpEnsureWeekAv(monday);
    av.available = !(av.available !== false);
    _tpWeekAvTouch(av);
    tpSave(); tpRender();
}
function tpSetWeekCapacity(monday, val) {
    var av = _tpEnsureWeekAv(monday);
    var n = parseInt(val, 10);
    av.capacity = (isNaN(n) || n < 0) ? null : Math.min(n, TP_WEEK_MAX_TESTS);
    _tpWeekAvTouch(av);
    tpSave(); tpRender();
}
function tpSetWeekDay(monday, day, checked) {
    var av = _tpEnsureWeekAv(monday);
    if (!av.workDays) av.workDays = JSON.parse(JSON.stringify(_TP_DEFAULT_WD));
    av.workDays[day] = !!checked;
    _tpWeekAvTouch(av);
    tpSave(); tpRender();
}
function tpSetRecoveryUntil(val) {
    tpState.recoveryUntil = val || null;
    tpSave(); tpRender();
}

// ── Editores de reglas de prioridad ──
function tpAddPriorityRule() {
    if (!tpState.priorityRules) tpState.priorityRules = [];
    tpState.priorityRules.push({ id: 'r' + Date.now(), tier: 3, region: '*', regulation: '*', modelMatch: '', engMatch: '', label: 'Nueva regla' });
    tpSave(); tpRender();
}
// [v24] Las reglas de ratio y de prioridad se borraban de un toque, sin preguntar ni
// deshacer — y una regla de ratio cambia el REQ y la cobertura de todo el laboratorio.
function tpDeleteRatioRule(i) {
    var r = (tpState.rules || [])[i]; if (!r) return;
    var nombre = r.label || ((r.region || '*') + ' / ' + (r.regulation || '*'));
    showConfirmDialog({ title: '¿Eliminar la regla «' + escapeHtml(nombre) + '»?',
        message: 'Cambia el REQ de las configuraciones que cubría. Podrás deshacerlo unos segundos.',
        type: 'danger', confirmText: 'Eliminar', cancelText: 'Cancelar' }).then(function(ok) {
        if (!ok) return;
        undoableAction('testplan', 'Se eliminó la regla «' + nombre + '»', function() {
            tpState.rules.splice(i, 1); tpSave(); tpRender();
        });
    });
}
function tpDeletePriorityRule(id) {
    var r = (tpState.priorityRules || []).find(function(x) { return x.id === id; }); if (!r) return;
    var nombre = r.label || ('P' + (r.tier || ''));
    showConfirmDialog({ title: '¿Eliminar la regla de prioridad «' + escapeHtml(nombre) + '»?',
        message: 'Podrás deshacerlo unos segundos.', type: 'danger', confirmText: 'Eliminar', cancelText: 'Cancelar' }).then(function(ok) {
        if (!ok) return;
        undoableAction('testplan', 'Se eliminó la regla «' + nombre + '»', function() {
            tpState.priorityRules = (tpState.priorityRules || []).filter(function(x) { return x.id !== id; });
            tpSave(); tpRender();
        });
    });
}
function tpSetPriorityRule(id, field, val) {
    var r = (tpState.priorityRules || []).find(function(x) { return x.id === id; });
    if (!r) return;
    r[field] = (field === 'tier') ? (parseInt(val, 10) || 3) : val;
    tpSave(); tpRender();
}
function tpResetPriorityRules() {
    var n = (tpState.priorityRules || []).length;
    showConfirmDialog({ title: '¿Volver a las reglas de prioridad de fábrica?',
        message: 'Se reemplazan tus ' + n + ' regla(s) por las predeterminadas. Podrás deshacerlo unos segundos.',
        type: 'warning', confirmText: 'Restaurar', cancelText: 'Cancelar' }).then(function(ok) {
        if (!ok) return;
        undoableAction('testplan', 'Reglas de prioridad restauradas', function() {
            tpState.priorityRules = tpDefaultPriorityRules();
            tpSave(); tpRender();
        });
    });
}

// Materializa el cronograma en planes semanales reales (reúsa la forma de item + tpAssignSchedule).
// ── Render de la pestaña Recuperación ──
function tpRenderRecovery(el) {
    if (!tpState.planData || tpState.planData.length === 0) {
        el.innerHTML = '<div class="tp-card" style="text-align:center;padding: var(--space-3xl);color:var(--tp-dim);">Para calcular la recuperación hace falta el plan de producción.<p style="margin-top: var(--space-md);"><button class="tp-btn tp-btn-primary" onclick="tpSwitchTab(\'tp-production\')">📥 Ir a Producción para importarlo</button></p></div>';
        return;
    }
    var R = tpBuildRecoveryPlan();
    var s = R.summary;
    var dayLabels = { dom: 'D', lun: 'L', mar: 'M', mie: 'X', jue: 'J', vie: 'V', sab: 'S' };
    var dayOrder = ['lun', 'mar', 'mie', 'jue', 'vie', 'sab', 'dom'];
    var html = '';

    // Banner
    html += '<div class="tp-card" style="border:2px solid var(--tp-amber);background:linear-gradient(135deg,rgba(245,158,11,0.08),transparent);">';
    html += '<div style="font-size:16px;font-weight:800;color:var(--tp-amber);">🚑 Plan de Recuperación</div>';
    html += '<div style="font-size: var(--fs-sm);color:var(--tp-dim);margin-top: var(--space-2xs);">Dinamómetro en mantenimiento — agenda las pruebas pendientes por prioridad en las semanas disponibles.</div></div>';

    // KPIs
    function kpi(val, label, color) { return '<div class="tp-card" style="text-align:center;padding: var(--space-md);"><div style="font-size:24px;font-weight:800;color:' + color + ';">' + val + '</div><div style="font-size: var(--fs-xs);color:var(--tp-dim);">' + label + '</div></div>'; }
    html += '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap: var(--space-sm);margin-bottom: var(--space-md);">';
    s.tiers.forEach(function(t) { html += kpi(s.pending.tiers[t] || 0, 'Pendientes P' + t, tpTierColor(t)); });
    if (s.pending.none > 0) html += kpi(s.pending.none, 'Sin prioridad', '#94a3b8');
    html += kpi(s.availWeeks, 'Semanas disp.', '#10b981');
    html += kpi(s.totalCap, 'Capacidad total', '#06b6d4');
    html += '</div>';

    // Feasibility
    var etaTxt = s.etaAll === null
        ? '<span style="color:var(--tp-red);font-weight:700;">No alcanza en el horizonte (' + s.unscheduledCount + ' pruebas sin lugar)</span>'
        : '<span style="color:var(--tp-green);font-weight:700;">Todo cabe en ' + s.etaAll + ' semana(s)</span>';
    html += '<div class="tp-card" style="font-size: var(--fs-sm);">🏁 ' + etaTxt;
    html += ' &nbsp;·&nbsp; ' + s.tiers.map(function(t) { return 'P' + t + ': ' + (s.etaByTier[t] === null ? '⚠️ no alcanza' : s.etaByTier[t] + ' sem'); }).join(' · ');
    if (s.deadlineRiskCount > 0) html += '<div style="color:var(--tp-red);margin-top: var(--space-xs);">⏰ ' + s.deadlineRiskCount + ' prueba(s) quedarían después del deadline de su familia.</div>';
    html += '</div>';

    // Actions
    html += '<div class="tp-card" style="display:flex;gap: var(--space-sm);flex-wrap:wrap;">';
    html += '<button class="tp-btn tp-btn-primary" onclick="tpRender()" style="font-size:12px;">🔄 Recalcular</button>';
    html += '<button class="tp-btn tp-btn-ghost" onclick="tpSwitchTab(\'tp-calendar\')" style="font-size:12px;">🗓️ Ver Calendario</button></div>';

    // Weekly availability
    html += '<div class="tp-card"><div class="tp-card-title" data-help="tp-availability-help"><span>📆 Disponibilidad de la celda por semana</span><span style="font-size: var(--fs-xs);color:var(--tp-dim);font-weight:400;">' + R.weeks.length + ' semanas</span></div>';
    var _endYear = new Date().getFullYear() + '-12-31';
    html += '<div style="display:flex;gap: var(--space-sm);align-items:center;flex-wrap:wrap;margin-bottom: var(--space-sm);font-size: var(--fs-xs);">';
    html += '<label style="color:var(--tp-dim);">📅 Planear hasta: <input type="date" value="' + (tpState.recoveryUntil || '') + '" onchange="tpSetRecoveryUntil(this.value)" style="background:var(--tp-card);border:1px solid var(--tp-border);border-radius: var(--radius-md);color:var(--tp-text);padding: var(--space-2xs) var(--space-xs);"></label>';
    html += '<button class="tp-btn tp-btn-ghost" onclick="tpSetRecoveryUntil(\'' + _endYear + '\')" style="font-size: var(--fs-sm);">Fin de año</button>';
    if (tpState.recoveryUntil) html += '<button class="tp-btn tp-btn-ghost" onclick="tpSetRecoveryUntil(\'\')" style="font-size: var(--fs-sm);">Auto</button>';
    html += '</div>';
    html += '<p style="font-size: var(--fs-xs);color:var(--tp-dim);margin-bottom: var(--space-sm);">Marca las semanas en que NO probarás (mantenimiento) y ajusta días/capacidad. La capacidad es el nº de pruebas por semana — puedes preparar/probar más de un vehículo por día.</p>';
    R.weeks.forEach(function(w) {
        var dt = w.mondayDate.toLocaleDateString('es-MX', { day: 'numeric', month: 'short' });
        html += '<div style="border:1px solid var(--tp-border);border-radius: var(--radius-xl);padding: var(--space-sm);margin-bottom: var(--space-sm);background:' + (w.available ? 'transparent' : 'rgba(239,68,68,0.06)') + ';opacity:' + (w.available ? '1' : '0.6') + ';">';
        html += '<div style="display:flex;align-items:center;gap: var(--space-sm);flex-wrap:wrap;">';
        html += '<div style="font-size: var(--fs-sm);font-weight:700;min-width:74px;">Sem ' + dt + '</div>';
        html += '<button class="tp-btn ' + (w.available ? 'tp-btn-primary' : 'tp-btn-danger') + '" onclick="tpToggleWeekAvailable(\'' + w.monday + '\')" style="font-size: var(--fs-sm);padding: var(--space-2xs) var(--space-sm);">' + (w.available ? '✅ Disponible' : '🚫 No disponible') + '</button>';
        html += '<label style="font-size: var(--fs-xs);color:var(--tp-dim);">Cap: <input type="number" min="0" value="' + w.capacity + '" onchange="tpSetWeekCapacity(\'' + w.monday + '\',this.value)" inputmode="numeric" style="width:4rem;background:var(--tp-card);border:1px solid var(--tp-border);border-radius: var(--radius-md);color:var(--tp-text);padding: var(--space-2xs) var(--space-xs);"></label>';
        html += '<span style="font-size: var(--fs-xs);color:var(--tp-dim);">días: ' + w.attendDays + ' · capacidad: <strong style="color:' + (w.effCap > 0 ? 'var(--tp-green)' : 'var(--tp-red)') + ';">' + w.effCap + '</strong>/sem</span>';
        // [v24] Los 7 días de cada semana van plegados: ~15 semanas × 7 casillas eran más de
        // cien controles a la vista. El resumen dice qué días se trabajan.
        var _diasOn = dayOrder.filter(function(d) { return w.workDays[d]; }).map(function(d) { return dayLabels[d]; }).join(' ');
        html += '</div><details class="tp-rec-days" style="margin-top: var(--space-xs);"><summary style="cursor:pointer;font-size: var(--fs-sm);color:var(--tp-dim);padding: var(--space-2xs) 0;">Días: <b>' + (_diasOn || 'ninguno') + '</b> — cambiar</summary>' +
                '<div style="display:flex;gap: var(--space-xs);margin-top: var(--space-sm);flex-wrap:wrap;">';
        dayOrder.forEach(function(d) {
            var on = w.workDays[d];
            html += '<label style="font-size: var(--fs-sm);padding: var(--space-2xs) var(--space-sm);border:1px solid var(--tp-border);border-radius: var(--radius-lg);cursor:pointer;background:' + (on ? 'rgba(59,130,246,0.12)' : 'transparent') + ';"><input type="checkbox" ' + (on ? 'checked' : '') + ' onchange="tpSetWeekDay(\'' + w.monday + '\',\'' + d + '\',this.checked)" style="accent-color:var(--tp-blue);transform:scale(0.8);"> ' + dayLabels[d] + '</label>';
        });
        html += '</div></details>';
        // v16.4: aviso de mantenimiento programado (COP15-F11) sobre equipos que bloquean pruebas — solo avisa, no bloquea solo.
        if (w.available && typeof invMaintPlannedForWeek === 'function') {
            var mtto = invMaintPlannedForWeek(w.monday).filter(function(m) { return m.asset && m.asset.blocksTesting; });
            if (mtto.length > 0) {
                html += '<div style="margin-top: var(--space-sm);padding: var(--space-sm) var(--space-sm);background:rgba(245,158,11,0.1);border:1px solid rgba(245,158,11,0.3);border-radius: var(--radius-lg);display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap: var(--space-sm);">';
                html += '<span style="font-size: var(--fs-xs);color:#92400e;">🛠️ Mantenimiento programado: ' + mtto.map(function(m) { return escapeHtml(m.asset.name + ' — ' + m.act.desc); }).join(', ') + '</span>';
                html += '<button class="tp-btn tp-btn-ghost" onclick="_tpEnsureWeekAv(\'' + w.monday + '\').available=false;tpSave();tpRender();" style="font-size: var(--fs-sm);">Marcar no disponible</button>';
                html += '</div>';
            }
        }
        html += '</div>';
    });
    html += '</div>';

    // Priority rules
    html += '<div class="tp-card"><div class="tp-card-title" data-help="tp-priority-help"><span>🎯 Reglas de Prioridad (editables)</span><span style="display:flex;align-items:center;gap: var(--space-sm);"><label style="font-size: var(--fs-xs);color:var(--tp-dim);font-weight:400;">Niveles: <input type="number" min="1" max="10" value="' + tpMaxTiers() + '" onchange="tpSetMaxTiers(this.value)" style="width:42px;background:var(--tp-card);border:1px solid var(--tp-border);border-radius: var(--radius-md);color:var(--tp-text);padding: var(--space-2xs) var(--space-xs);"></label><button class="tp-btn tp-btn-ghost" onclick="tpResetPriorityRules()" style="font-size: var(--fs-sm);">Restaurar default</button></span></div>';
    html += '<p style="font-size: var(--fs-xs);color:var(--tp-dim);margin-bottom: var(--space-sm);">Se evalúan de arriba a abajo; la primera coincidencia asigna la prioridad. Cada filtro es un menú que se va acotando con lo ya seleccionado (estilo Cascade); "Todas" = comodín. Puedes definir hasta 10 niveles (P1 = más alta).</p>';
    html += '<div style="overflow-x:auto;"><table class="u-cards" style="width:100%;border-collapse:collapse;font-size: var(--fs-xs);"><tr style="color:var(--tp-dim);text-align:left;"><th>P</th><th>Familia</th><th>Región</th><th>Regulación</th><th>Modelo</th><th>Cilindrada</th><th>Carrocería</th><th>Manejo</th><th></th></tr>';
    (tpState.priorityRules || []).forEach(function(r) {
        function sel(field, cur, w) {
            var opts = tpRuleFieldOptions(r, field);
            cur = cur || '';
            function esc(x) { return String(x).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'); }
            var o = '<select onchange="tpSetPriorityRule(\'' + r.id + '\',\'' + field + '\',this.value)" style="max-width:' + (w || 120) + 'px;background:var(--tp-card);border:1px solid var(--tp-border);border-radius: var(--radius-md);color:var(--tp-text);padding: var(--space-2xs) var(--space-xs);font-size: var(--fs-base);">';
            o += '<option value="" ' + (!cur ? 'selected' : '') + '>Todas</option>';
            var has = false;
            opts.forEach(function(op) { var sd = _tpNorm(op.value) === _tpNorm(cur); if (sd) has = true; o += '<option value="' + esc(op.value) + '" ' + (sd ? 'selected' : '') + '>' + esc(op.label) + '</option>'; });
            if (cur && !has && cur !== '*') o += '<option value="' + esc(cur) + '" selected>' + (field === 'familyMatch' ? 'familia actual' : esc(cur) + ' (actual)') + '</option>';
            return o + '</select>';
        }
        html += '<tr style="border-top:1px solid var(--tp-border);">';
        var _topts = ''; for (var _tt = 1; _tt <= Math.max(tpMaxTiers(), r.tier || 1); _tt++) _topts += '<option value="' + _tt + '" ' + (r.tier === _tt ? 'selected' : '') + '>P' + _tt + '</option>';
        html += '<td><select data-chips onchange="tpSetPriorityRule(\'' + r.id + '\',\'tier\',this.value)" style="background:var(--tp-card);border:1px solid var(--tp-border);border-radius: var(--radius-md);color:var(--tp-text);font-size: var(--fs-base);">' + _topts + '</select></td>';
        html += '<td>' + sel('familyMatch', r.familyMatch, 170) + '</td>';
        html += '<td>' + sel('region', r.region) + '</td><td>' + sel('regulation', r.regulation) + '</td><td>' + sel('modelMatch', r.modelMatch) + '</td><td>' + sel('engMatch', r.engMatch) + '</td><td>' + sel('bodyMatch', r.bodyMatch) + '</td><td>' + sel('drvMatch', r.drvMatch) + '</td>';
        html += '<td><button class="tp-btn tp-btn-danger" onclick="tpDeletePriorityRule(\'' + r.id + '\')" style="font-size: var(--fs-sm);padding: var(--space-2xs) var(--space-sm);">✕</button></td></tr>';
    });
    html += '</table></div><button class="tp-btn tp-btn-ghost" onclick="tpAddPriorityRule()" style="font-size: var(--fs-sm);margin-top: var(--space-sm);">+ Agregar regla</button></div>';

    // Pending by priority
    function tierSection(title, color, arr) {
        var cnt = arr.reduce(function(a, b) { return a + b.deficit; }, 0);
        var h = '<div class="tp-card"><div class="tp-card-title"><span style="color:' + color + ';">' + title + '</span><span style="font-size: var(--fs-sm);color:' + color + ';font-weight:700;">' + cnt + ' pruebas / ' + arr.length + ' configs</span></div>';
        if (!arr.length) return h + '<div style="font-size: var(--fs-xs);color:var(--tp-dim);">Sin pendientes.</div></div>';
        arr.slice(0, 15).forEach(function(it) {
            var dl = it.deadline ? ' · ⏰ ' + (it.daysToDeadline < 0 ? 'vencido' : it.daysToDeadline + 'd') : '';
            h += '<div style="display:flex;justify-content:space-between;gap: var(--space-sm);padding:4px 0;border-bottom:1px solid var(--tp-border);font-size: var(--fs-xs);"><span style="flex:1;color:var(--tp-text);">' + it.desc + '</span><span style="white-space:nowrap;color:var(--tp-dim);">×' + it.deficit + dl + '</span></div>';
        });
        if (arr.length > 15) h += '<div style="font-size: var(--fs-xs);color:var(--tp-dim);text-align:center;margin-top: var(--space-xs);">+' + (arr.length - 15) + ' más…</div>';
        return h + '</div>';
    }
    s.tiers.forEach(function(t) { html += tierSection('Prioridad ' + t, tpTierColor(t), R.pending.byTier[t]); });
    if (R.pending.byTier.none.length) html += tierSection('Sin prioridad', '#94a3b8', R.pending.byTier.none);

    // Schedule
    html += '<div class="tp-card"><div class="tp-card-title"><span>🗓️ Cronograma de Recuperación</span></div>';
    var anyWk = R.schedule.filter(function(w) { return w.items.length > 0; });
    if (!anyWk.length) html += '<div style="font-size: var(--fs-xs);color:var(--tp-dim);">No hay semanas disponibles con capacidad. Marca semanas disponibles arriba.</div>';
    anyWk.forEach(function(w) {
        var dt = w.mondayDate.toLocaleDateString('es-MX', { day: 'numeric', month: 'short' });
        html += '<div style="margin-bottom: var(--space-sm);"><div style="font-size: var(--fs-sm);font-weight:700;color:var(--tp-blue);">Semana ' + dt + ' (' + w.items.length + '/' + w.effCap + ')</div>';
        w.items.forEach(function(it) {
            var tc = tpTierColor(it.tier);
            html += '<div style="display:flex;gap: var(--space-sm);align-items:center;padding:2px 0;font-size: var(--fs-sm);"><span style="padding: var(--space-2xs) var(--space-xs);border-radius: var(--radius-md);background:' + tc + '20;color:' + tc + ';font-weight:700;">' + (it.tier ? 'P' + it.tier : '—') + '</span><span style="flex:1;color:var(--tp-text);">' + it.desc + '</span></div>';
        });
        html += '</div>';
    });
    if (R.unscheduled.length) {
        var byT = {};
        R.unscheduled.forEach(function(it) { var k = it.tier || 'none'; byT[k] = (byT[k] || 0) + 1; });
        var uparts = s.tiers.filter(function(t) { return byT[t]; }).map(function(t) { return 'P' + t + ': ' + byT[t]; });
        if (byT.none) uparts.push('Sin prioridad: ' + byT.none);
        html += '<div style="border-top:1px solid var(--tp-border);margin-top: var(--space-sm);padding-top: var(--space-sm);"><div style="font-size: var(--fs-sm);font-weight:700;color:var(--tp-red);">⚠️ No alcanzan (' + R.unscheduled.length + ')</div><div style="font-size: var(--fs-xs);color:var(--tp-dim);">' + uparts.join(' · ') + '</div></div>';
    }
    html += '</div>';

    el.innerHTML = html;
}

// ══════════════════════════════════════════════════════════════════════
// SELECCIÓN DE LA SEMANA — una sola implementación
// ══════════════════════════════════════════════════════════════════════
// tpGenerateWeekly y tpSmartGenerate duplicaban ~60 líneas de selección y divergían
// justo en el bug: una metía TODAS las obligatorias sin mirar la capacidad (de ahí las
// semanas de 33 pruebas para 4 huecos), la otra topaba el carryover pero tiraba el
// excedente en silencio. Ahora las dos entran por aquí y el tope se respeta siempre;
// lo que no cabe se REPORTA en vez de perderse.
function _tpMakeItem(cfg, testedCopy, flags) {
    var n = tpTestedCountFor(cfg.desc, testedCopy);
    // [3.30.0] El REQ y lo que falta son los del grupo de rin (todas las llantas juntas).
    var _tg = tpTireGroupFor(cfg, testedCopy);
    var req = _tg ? _tg.req : tpCalcRequired(cfg, tpReqRuleFor(cfg));
    var deficit = Math.max(0, req - (_tg ? _tg.n : n));
    // [3.13.0] En una familia de corporativo la fila guarda el REQ y lo que falta del AÑO.
    var _hq = _tpCopReqPlan(testedCopy, tpCopReqBase());
    var _hf = (_hq && _hq.byDesc[cfg.desc]) ? _hq.fam[_hq.byDesc[cfg.desc]] : null;
    if (_hf) { req = _hf.req; deficit = _hf.pending; }
    var sc = tpPriorityScore(cfg, n, { deficit: deficit, hasReq: req > 0, list: testedCopy });
    return {
        uid: _tpItemUid(),
        desc: cfg.desc, id: cfg.id, mod: cfg.mod, rgn: cfg.rgn, reg: cfg.reg, eng: cfg.eng,
        tx: cfg.tx, my: cfg.my, drv: cfg.drv, body: cfg.body, ep: cfg.ep, engpkg: cfg.engpkg,
        tire: cfg.tire, required: req, deficit: deficit, score: sc,
        completed: false, completedDate: null,
        // [v23] El PROPÓSITO de la prueba: los mismos 8 de Cascade
        // (TP_PURPOSES_VALID). Antes una fila del plan era implícitamente una prueba
        // de emisiones y no había forma de planear OBD ni Nuevos Modelos. Opcional y
        // retrocompatible: una fila sin `purpose` se comporta igual que antes.
        purpose: (flags && flags.purpose) || tpPurposeForCfg(cfg),
        manual: !!(flags && flags.manual), carriedOver: !!(flags && flags.carriedOver),
        _scoreDetail: tpBuildScoreDetail(cfg, _tg ? _tg.n : n, req, sc)
    };
}

/**
 * [3.46.0] Una semana del año que entra se arma con los pendientes de ESE año: los de este ya no
 * se pueden cubrir ahí. `_tpCopReqAt` vale solo mientras corre la selección (es síncrona) y entra
 * en las llaves de las cachés por `tpCopReqRev()`.
 */
function tpSelectWeeklyItems(opts) {
    var wk = String((opts && opts.weekDate) || ''), prev = _tpCopReqAt;
    _tpCopReqAt = /^\d{4}-\d{2}-\d{2}$/.test(wk) && wk.slice(0, 4) > String(localToday()).slice(0, 4) ? wk : null;
    try { return _tpSelectWeeklyItems(opts); }
    finally { _tpCopReqAt = prev; }
}

function _tpSelectWeeklyItems(opts) {
    opts = opts || {};
    var workDays = opts.workDays || { dom:false, lun:true, mar:true, mie:true, jue:true, vie:true, sab:false };
    var capReal = tpWeekCapacity(workDays);
    // v23: el tope duro sigue siendo la capacidad física, pero el DEFAULT ya no es ese
    // tope: es la capacidad práctica persistida (`tpWeeklyCapacityFor`). Un `opts.capacity`
    // ausente o 0 significaba "el máximo" y por eso el auto-plan —que corría sin la
    // pantalla montada— generaba 40 pruebas para una semana de 8 (issue #126).
    var capPedida = parseInt(opts.capacity, 10);
    if (isNaN(capPedida) || capPedida <= 0) capPedida = tpWeeklyCapacityFor(opts.weekDate || null, workDays).cap;
    var capacity = Math.max(1, Math.min(capPedida, capReal.max, TP_WEEK_MAX_TESTS));
    // [3.28.0] Con la semana definida día por día, los lugares de emisiones son EXACTOS
    // (pueden ser 0, o más que lo instalado: eso se avisa en la tira, no aquí).
    if (opts.capacityExact) capacity = Math.max(0, Math.min(parseInt(opts.capacity, 10) || 0, TP_WEEK_MAX_TESTS));
    var manualPicks = opts.manualPicks || [];
    // [v23.1] `opts.testedSeed` es lo que abre esta función al HORIZONTE. Sin él, la
    // semana siempre parte del `testedList` real; con él, parte de donde quedó la
    // semana anterior de la simulación, y el déficit decae solo. Es lo que permite
    // que el mes y el simulador dejen de llevar su propio lazo greedy.
    var seeded = Array.isArray(opts.testedSeed);
    var testedCopy = (seeded ? opts.testedSeed : tpState.testedList).slice();
    var items = [], used = new Set(), overflowManual = [], skippedInv = [], outOfFilter = [];

    var backlogDescs = new Set(tpBacklog().map(function(b) { return b.desc; }));
    var byDesc = {};
    tpState.planData.forEach(function(c) { byDesc[c.desc] = c; });

    var pCfg = tpPlannerCfg();
    var excl = new Set(opts.exclude || []);
    var useFilter = !opts.ignoreFilters;
    var passes = function(cfg) { return !useFilter || tpPassesWeekFilter(cfg); };
    // El análisis vigente de ESTA semana: el memoizado en el caso normal (la vista
    // previa lo llama en cada tecla), o el recalculado sobre la semilla en horizonte.
    var _ana = function() { return seeded ? _tpAnalyze(testedCopy) : tpGetAnalysis(); };
    var B = tpBacklogEligible();
    if (seeded) {
        // Una config de la cola cuyo déficit ya se cubrió en una semana anterior de la
        // simulación deja de arrastrarse: si no, el mes la repetiría cuatro veces.
        var _defNow = {};
        _ana().forEach(function(a) { _defNow[a.desc] = a.deficit; });
        B = { eligible: B.eligible.filter(function(b) { return (_defNow[b.desc] || 0) > 0; }),
              expired: B.expired, filtered: B.filtered };
    }

    // v20.1: `allowRepeat` sólo lo pasan las OBLIGATORIAS. El generador automático
    // (cola y déficit) sigue sin repetir por su cuenta: repetir gasta capacidad que el
    // déficit necesita y nadie se lo pidió. Pero fijar la misma configuración dos veces
    // a mano es una intención explícita — dos vehículos idénticos — y ahora se respeta.
    function take(cfg, flags, allowRepeat) {
        if (!cfg) return false;
        // [3.30.0] "Repetir" es por configuración SIN rin: dos llantas son la misma prueba.
        if (!allowRepeat && used.has(tpTireGroupKey(cfg))) return false;
        if (excl.has(cfg.desc)) return false;
        if (items.length >= capacity) return false;
        if (opts.checkInventory) {
            var chk = tpCheckInventoryForConfig(cfg);
            if (!chk.ok) { skippedInv.push({ desc: cfg.desc, reason: chk.reason }); return false; }
        }
        items.push(_tpMakeItem(cfg, testedCopy, flags));
        // [v23.1] El propósito viaja en la copia rodante: si la región tiene configurado
        // un propósito que NO acredita, esta fila sintética tampoco debe bajar el déficit.
        testedCopy.push({ configText: cfg.desc, date: 'Plan', week: opts.weekDate || '', source: 'plan',
                          purpose: (flags && flags.purpose) || tpPurposeForCfg(cfg) });
        used.add(tpTireGroupKey(cfg));
        return true;
    }

    // 1) Obligatorias — primero, pero SIN saltarse el tope. Quedan EXENTAS del filtro
    //    y de la caducidad: fijar a mano es una intención explícita. Si una fijada no
    //    pasa el filtro se avisa, no se descarta.
    var manualTaken = 0;
    manualPicks.forEach(function(pick) {
        // 2.0.0: una fijada a mano puede venir del catálogo (sin volumen de producción).
        var cfg = byDesc[pick] || tpConfigByDesc(pick);
        if (!cfg) return;
        if (items.length >= capacity) { overflowManual.push(pick); return; }
        if (take(cfg, { manual: true, carriedOver: backlogDescs.has(pick) }, true)) {
            manualTaken++;
            if (useFilter && !tpPassesWeekFilter(cfg)) outOfFilter.push(pick);
        } else {
            overflowManual.push(pick);
        }
    });

    // 2) Cola de pendientes ACOTADA POR CUOTA — el arreglo central.
    //    Antes se volcaba el backlog completo antes de mirar el déficit fresco, así que
    //    con una cola de 20+ y capacidad 4 el paso 3 NUNCA corría y una config recién
    //    repriorizada no podía entrar. Ahora la cola tiene un techo.
    var carryTaken = items.filter(function(it) { return it.carriedOver; }).length;
    var carryCap = 0;
    if (pCfg.carryoverOn) {
        carryCap = Math.floor(capacity * (parseInt(pCfg.carryoverMaxPct, 10) || 0) / 100);
        // Con capacidad >= 2 siempre dejamos al menos un hueco de cola; a capacidad 1
        // gana lo fresco (si no, la única prueba de la semana sería siempre arrastre).
        if (carryCap < 1 && capacity >= 2) carryCap = 1;
    }
    if (pCfg.carryoverOn) {
        B.eligible.forEach(function(b) {
            if (items.length >= capacity || carryTaken >= carryCap) return;
            if (take(byDesc[b.desc], { carriedOver: true })) carryTaken++;
        });
    }

    // 3) Déficit fresco por puntaje — ahora SIEMPRE corre, porque el paso 2 no puede
    //    pasar de carryCap.
    var pool = _ana().filter(function(c) { return c.deficit > 0 && passes(c); })
                     .sort(function(a, b) { return b.score - a.score; });
    for (var i = 0; i < pool.length && items.length < capacity; i++) {
        take(byDesc[pool[i].desc], {});
    }

    // 4) Relleno: si el pool fresco se agotó, no desperdiciar huecos — se completan
    //    con cola elegible aunque se pase de la cuota (la cuota reserva, no limita).
    if (pCfg.carryoverOn && items.length < capacity) {
        B.eligible.forEach(function(b) {
            if (items.length >= capacity) return;
            if (take(byDesc[b.desc], { carriedOver: true })) carryTaken++;
        });
    }

    return {
        items: items, overflowManual: overflowManual, skippedInv: skippedInv,
        capacity: capacity, capReal: capReal,
        outOfFilter: outOfFilter,
        expiredCount: B.expired.length, filteredCount: B.filtered.length,
        carryTaken: carryTaken, carryCap: carryCap,
        freshTaken: items.length - carryTaken - manualTaken,
        // [v23.1] La lista rodante DESPUÉS de esta semana — se pasa como `testedSeed`
        // de la siguiente para encadenar un horizonte sin duplicar el lazo.
        tested: testedCopy
    };
}

// [v23] Un solo generador: `tpGenerarSemana` (junto a la tarjeta de armar).
// `tpGenerateWeekly` y `tpSmartGenerate` se conservan como ALIAS porque los llama
// código de fuera del módulo (la paleta de comandos de app.js) y HTML ya pintado.
// La diferencia entre ambos era `checkInventory` y nada más — ahora es una casilla.
function tpGenerateWeekly() { return tpGenerarSemana(); }
function tpSmartGenerate() { return tpGenerarSemana(); }

function tpCheckInventoryForConfig(cfg) {
    if (typeof invState === 'undefined' || !invState.gases) return { ok: true, reason: '' };
    var reg = cfg.reg || '';
    // Check if there's at least one non-empty gas cylinder with sufficient level
    var gases = invState.gases.filter(function(g) {
        return g.status !== 'Empty' && g.readings && g.readings.length > 0;
    });
    if (gases.length === 0) return { ok: true, reason: 'sin datos inventario' };

    // [v23.2] Antes: `lvl.pct < 10`, un sexto umbral distinto. `invGasIsLow` es LA
    // definición de "está bajo" desde v21.1.
    var lowGases = gases.filter(function(g) {
        return typeof invGasIsLow === 'function' ? invGasIsLow(g) : false;
    });

    // If more than half of the gases are critically low, warn
    if (lowGases.length > gases.length * 0.5) {
        return { ok: false, reason: lowGases.length + ' cilindros nivel crítico (<10%)' };
    }
    return { ok: true, reason: '' };
}

// ══════════════════════════════════════════════════════════════════════
// [v23.1] tpPlanHorizon — UN SOLO lazo para todo lo que planea VARIAS semanas
//
// Deuda anotada desde v18.0 y repetida en v20 y v23: `tpGenerateMonthly` y
// `tpRunSimulation` eran copias cercanas del lazo de `tpSelectWeeklyItems` con su
// propio `Map` de conteo simulado. Consecuencia real, no teórica: **ninguna de las
// dos conocía la cuota de la cola (`carryoverMaxPct`) ni los filtros de la semana
// (`tpPassesWeekFilter`)**, así que "Generar mes" podía escribir cuatro semanas de
// puro arrastre y el simulador prometía una curva de cobertura que el generador
// semanal nunca iba a producir. Tampoco veían las obligatorias, el inventario, la
// caducidad de la cola ni la disponibilidad por semana.
//
// Ahora las dos entran por aquí, y aquí sólo hay UNA cosa nueva: encadenar la
// lista rodante (`R.tested` → `testedSeed` de la siguiente). Toda la selección la
// sigue haciendo `tpSelectWeeklyItems`, que es LA definición.
//
// `tpPlanHorizon` NO escribe nada: devuelve las semanas y quien llama decide si
// sólo las mide (el simulador; el "Generar mes" que las escribía se retiró en 2.33.0). Pura respecto a
// `tpState` — testeable en Node.
//
// @param {{weeks?:number, startDate?:string, capacity?:number, workDays?:object,
//          respectAvailability?:boolean, selectOpts?:object}} opts
// @returns {{weeks:Array, tested:Array, totalItems:number}}
//   weeks[i] = { weekDate, workDays, capacity, items, sel }
// ══════════════════════════════════════════════════════════════════════
function tpPlanHorizon(opts) {
    opts = opts || {};
    var n = Math.max(1, parseInt(opts.weeks, 10) || 4);
    var baseStr = opts.startDate || (typeof localToday === 'function' ? localToday() : '');
    var base = new Date(baseStr + 'T12:00:00');
    if (isNaN(base.getTime())) base = new Date();
    var wdDefault = opts.workDays || window._tpWorkDays || _TP_DEFAULT_WD;
    var rolling = (tpState.testedList || []).slice();
    var out = [];

    for (var w = 0; w < n; w++) {
        var d = new Date(base.getTime());
        d.setDate(base.getDate() + w * 7);
        var weekStr = (typeof localDateStr === 'function') ? localDateStr(d) : _tpFmtDate(d);

        // La disponibilidad por semana (festivos, capacidad reducida, días hábiles)
        // ya vivía en `weekAvailability` y ninguno de los dos lazos la miraba.
        var av = (tpState.weekAvailability || {})[weekStr] || {};
        if (opts.respectAvailability !== false && av.available === false) {
            out.push({ weekDate: weekStr, workDays: wdDefault, capacity: 0, items: [], sel: null, unavailable: true });
            continue;
        }
        var workDays = av.workDays || wdDefault;
        var cap = opts.capacity || tpWeeklyCapacityFor(weekStr, workDays).cap;

        // Las obligatorias son de UNA semana concreta: sólo la primera del horizonte
        // las hereda, o el mes repetiría el mismo vehículo fijado cuatro veces.
        var sel = tpSelectWeeklyItems(Object.assign({}, opts.selectOpts || {}, {
            weekDate: weekStr, workDays: workDays, capacity: cap,
            testedSeed: rolling,
            manualPicks: (w === 0 ? ((opts.selectOpts || {}).manualPicks || []) : [])
        }));
        rolling = sel.tested;
        out.push({ weekDate: weekStr, workDays: workDays, capacity: sel.capacity,
                   items: sel.items, sel: sel });
    }
    return { weeks: out, tested: rolling,
             totalItems: out.reduce(function(s, x) { return s + x.items.length; }, 0) };
}

// ═══════════════════════════════════════════════════════════════════════════════
// [v20] CICLO DE VIDA DEL PLAN — identidad estable, desaceptar, borrar de verdad
//
// Lo que estaba roto y por qué dolió:
//  · NO existía desaceptar. `plan.accepted = true` era la única asignación en todo
//    el repo, así que BORRAR era el único camino para revertir una aceptación.
//  · Borrar era un `onclick` inline con `weeklyPlans.splice()`: sin deshacer, sin
//    auditoría, sin permiso y sin tocar weekHistory — que quedaba mintiendo.
//  · weekHistory guardaba `weekNum = weekIdx + 1`, un ÍNDICE DE ARRAY. Tras un
//    splice todas las semanas posteriores se recorren y el histórico deja de
//    corresponder. Aceptar dos veces empujaba dos entradas para la misma semana,
//    y _tpBuildCarryAges las contaba dobles: la antigüedad de la cola se inflaba.
//  · La copia archivada era una FOTO del momento de aceptar que nadie volvía a
//    sincronizar: si liberabas el jueves, seguía diciendo `completed:false` para
//    siempre.
// ═══════════════════════════════════════════════════════════════════════════════

// ═══════════════════════════════════════════════════════════════════════════════
// [2.33.0] UNA SEMANA = UN LUNES = UN PLAN, y lo borrado no regresa
//
// Tres cosas hacían que "Semanas generadas" se llenara de semanas imposibles de borrar:
//  · La fusión de sync es ADITIVA: un plan borrado aquí volvía en el siguiente pull
//    desde la nube o desde otro equipo (issue #181). Ahora borrar deja una MARCA
//    (`tpState.deletedPlans`, por `planId`) que viaja por el sync y se aplica en cada
//    arranque y en cada pull, igual que `db.deletedVehicles` (v24.2).
//  · Había planes con `weekDate` que no era lunes (p. ej. un miércoles tecleado en el
//    campo de fecha): el tablero solo camina de lunes en lunes y nunca llegaba a ellos.
//    `_tpNormalizePlans` los lleva al lunes de su semana; los escritores ya escriben lunes.
//  · Cada "Generar" empujaba OTRA propuesta a la misma semana. Ahora la reemplaza.
// ═══════════════════════════════════════════════════════════════════════════════
var TP_PLAN_TOMBS_MAX = 500;
// Tope duro de pruebas en un plan semanal. La capacidad física (pares × vehículos por
// par) llegaba a 40-60 y una semana "llenaba todo el requerimiento de golpe".
var TP_WEEK_MAX_TESTS = 20;

/** El lunes de la semana de 'YYYY-MM-DD', sin zona horaria. PURA. */
function tpMondayIso(iso) {
    var wd = tpIsoWeekday(iso);
    if (wd === null) return null;
    return tpIsoAddDays(iso, wd === 0 ? -6 : 1 - wd);
}

/** Une dos listas de marcas de planes borrados, sin repetir, con tope. PURA y simétrica. */
function tpPlanTombstonesUnion(a, b) {
    var by = {};
    (a || []).concat(b || []).forEach(function(t) {
        if (!t || !t.planId) return;
        var prev = by[t.planId];
        if (!prev || String(t.at || '') < String(prev.at || '')) by[t.planId] = t;
    });
    return Object.keys(by).map(function(k) { return by[k]; })
        .sort(function(x, y) { return String(y.at || '').localeCompare(String(x.at || '')) || (x.planId < y.planId ? -1 : 1); })
        .slice(0, TP_PLAN_TOMBS_MAX);
}

/**
 * Aplica las marcas de borrado y lleva cada plan al lunes de su semana. Idempotente:
 * corre en `_tpEnsureState` (arranque y después de cada pull). Devuelve cuántos cambió.
 */
function _tpNormalizePlans() {
    if (!Array.isArray(tpState.weeklyPlans)) return 0;
    var muertos = {};
    (tpState.deletedPlans || []).forEach(function(t) { if (t && t.planId) muertos[t.planId] = true; });
    var cambios = 0;
    var vivos = tpState.weeklyPlans.filter(function(p) {
        if (!p) { cambios++; return false; }
        if (!p.planId) p.planId = tpPlanId(p);       // la identidad se fija ANTES de mover la fecha
        if (muertos[p.planId]) { cambios++; return false; }
        return true;
    });
    vivos.forEach(function(p) {
        var base = p.weekDate || String(p.created || '').slice(0, 10);
        var lunes = tpMondayIso(base);
        if (lunes && lunes !== p.weekDate) {
            if (p.weekDate) p.weekDateOriginal = p.weekDate;
            p.weekDate = lunes;
            cambios++;
        }
    });
    if (vivos.length !== tpState.weeklyPlans.length) {
        tpState.weeklyPlans = vivos;
        if (Array.isArray(tpState.weekHistory)) {
            tpState.weekHistory = tpState.weekHistory.filter(function(w) { return !w || !muertos[w.planId]; });
        }
    }
    return cambios;
}

/**
 * [2.33.0] Borrar el plan de una semana, aceptado o no, de un toque y con deshacer. La
 * evidencia (`testedList`) NO se toca: las pruebas siguen contando y siguen en el
 * calendario en su día de prueba. Deja marca para que el sync no lo traiga de vuelta.
 */
function tpDeleteWeek(weekDate) {
    if (typeof authRequire === 'function' && !authRequire('plan.manage', 'Borrar el plan de la semana')) return;
    var wd = tpMondayIso(weekDate) || weekDate;
    var planes = (tpState.weeklyPlans || []).filter(function(p) { return p && p.weekDate === wd; });
    if (!planes.length) { showToast('La semana del ' + wd + ' no tiene plan.', 'info'); return; }
    var filas = 0, hechas = 0, aceptado = false;
    planes.forEach(function(p) {
        aceptado = aceptado || !!p.accepted;
        (p.items || []).forEach(function(i) { filas++; if (i && i.completed) hechas++; });
    });
    showConfirmDialog({
        title: '🗑 Borrar el plan de la semana del ' + wd,
        message: 'Se borra' + (planes.length > 1 ? 'n ' + planes.length + ' planes' : ' el plan') +
                 (aceptado ? ' (está aceptado)' : '') + ' con ' + filas + ' fila(s).' +
                 (hechas ? '\n\n' + hechas + ' ya están hechas: esas pruebas NO se borran, siguen contando y siguen en el calendario.' : '') +
                 '\n\nPodrás deshacerlo unos segundos.',
        type: 'warning', confirmText: 'Borrar', cancelText: 'Cancelar'
    }).then(function(ok) {
        if (!ok) return;
        var hacer = function() { _tpDeleteWeekDo(wd); };
        if (typeof undoableAction === 'function') undoableAction('testplan', 'Plan de la semana del ' + wd + ' borrado', hacer);
        else hacer();
    });
}

function _tpDeleteWeekDo(wd) {
    var quien = (typeof authGetCurrentUser === 'function' && authGetCurrentUser()) ? authGetCurrentUser().name : '';
    var ahora = new Date().toISOString();
    var planes = (tpState.weeklyPlans || []).filter(function(p) { return p && p.weekDate === wd; });
    var marcas = planes.map(function(p) { return { planId: tpPlanId(p), weekDate: wd, at: ahora, by: quien }; });
    tpState.deletedPlans = tpPlanTombstonesUnion(tpState.deletedPlans, marcas);
    _tpNormalizePlans();
    tpInvalidateCache(); tpBoardInvalidate(); tpWeekPlanInvalidate();
    tpSave(); tpUpdateBadges();
    if (typeof auditLog === 'function') auditLog('testplan', 'plan_semana_borrado', { type: 'plan', label: wd },
        planes.length + ' plan(es), ' + planes.reduce(function(n, p) { return n + (p.items || []).length; }, 0) + ' fila(s)');
    _tpBoardRepaint();
}

/** Identidad estable de un plan. Legible y ordenable; nunca un índice de array. */
function tpPlanId(plan) {
    if (!plan) return '';
    if (plan.planId) return plan.planId;
    return 'W' + (plan.weekDate || String(plan.created || '').slice(0, 10) || '?') + '-' + (plan.id || plan.created || '?');
}

function tpEnsurePlanIds() {
    (tpState.weeklyPlans || []).forEach(function(p) { if (p && !p.planId) p.planId = tpPlanId(p); });
}

function tpFindPlanIndexById(planId) {
    return (tpState.weeklyPlans || []).findIndex(function(p) { return p && tpPlanId(p) === planId; });
}

// ═══════════════════════════════════════════════════════════════════════════════
// [v23] IDENTIDAD ESTABLE EN LA FRONTERA DE LA UI
//
// El issue #126 ("se aceptaron planes que yo no hice") no tenía un camino que
// pusiera `accepted = true` solo: en todo el repo hay UNA sola asignación, detrás
// de un botón. Lo que fallaba es a QUÉ plan apuntaba ese botón.
//
// Cada `onclick` generado llevaba un ÍNDICE de `tpState.weeklyPlans`. Entre que se
// pinta la pantalla y el técnico toca el botón, el arreglo puede crecer o
// reordenarse: un pull de sync, o —hasta v22.7— el auto-plan a los 3 s. El índice
// pasa a apuntar a OTRO plan y el técnico acepta, borra o mueve algo que no estaba
// mirando. Es la tercera vez que este repo paga la misma lección (`weekNum` en v20,
// `w.week` en el merge de sync en v20).
//
// REGLA: la UI habla por IDENTIDAD, nunca por índice.
//
// Cómo, sin reescribir 25 funciones: los resolvedores aceptan AMBAS formas. Un
// número se trata como índice (código viejo y, sobre todo, DOM ya pintado: v22
// cachea las pestañas con `tabCacheSwitch`, así que un panel renderizado antes de
// esta versión sigue vivo con sus onclick numéricos hasta que se repinte). Una
// cadena se resuelve por identidad. Los emisores de HTML pasan a cadenas; las
// firmas y la aridad no cambian.
// ═══════════════════════════════════════════════════════════════════════════════

/** Identificador de un item del plan. Corto, ordenable, único entre dispositivos. */
function _tpItemUid() {
    return 'I' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

/**
 * Resuelve una referencia de plan. Número → índice (compatibilidad). Cadena → planId.
 * @returns {{plan:object, idx:number}|null}
 */
function _tpRefPlan(ref) {
    var planes = tpState.weeklyPlans || [];
    var idx = -1;
    if (typeof ref === 'number') idx = ref;
    else if (typeof ref === 'string' && ref !== '') {
        idx = tpFindPlanIndexById(ref);
        if (idx < 0) {
            var n = parseInt(ref, 10);          // '3' desde un onclick viejo
            if (!isNaN(n) && String(n) === ref.trim()) idx = n;
        }
    }
    if (idx < 0 || idx >= planes.length || !planes[idx]) return null;
    return { plan: planes[idx], idx: idx };
}

/**
 * Resuelve un item dentro de un plan. Número → índice. Cadena → `item.uid`.
 * @returns {{item:object, idx:number}|null}
 */
function _tpRefItem(plan, ref) {
    var items = (plan && plan.items) || [];
    var idx = -1;
    if (typeof ref === 'number') idx = ref;
    else if (typeof ref === 'string' && ref !== '') {
        idx = items.findIndex(function(it) { return it && it.uid === ref; });
        if (idx < 0) {
            var n = parseInt(ref, 10);
            if (!isNaN(n) && String(n) === ref.trim()) idx = n;
        }
    }
    if (idx < 0 || idx >= items.length || !items[idx]) return null;
    return { item: items[idx], idx: idx };
}

/** Aviso único cuando una referencia ya no existe: el plan cambió bajo los pies. */
function _tpRefLost() {
    if (typeof showToast === 'function') {
        showToast('Ese plan cambió mientras lo mirabas (se sincronizó otro dispositivo). Se recargó la semana.', 'warning');
    }
    if (typeof tpBoardInvalidate === 'function') tpBoardInvalidate();
    return null;
}

// ── Guardas de migración VERSIONADAS ────────────────────────────────────────
// `_fbPullSeed` hace `tpState = remoteData` y preserva `_migr`. O sea: un pull
// desde un dispositivo con código viejo puede DESHACER los datos migrados y
// conservar la guarda que dice "ya migré" — y la migración no vuelve a correr
// jamás. Guardar un NÚMERO de versión en vez de `true` lo arregla: mientras la
// guarda sea menor que la versión vigente, se repite. Todas estas migraciones son
// derivaciones puras e idempotentes, así que repetirlas no cuesta nada.
var TP_MIGR_VERSIONS = { itemUids: 1, capacity: 1, testedVins: 1 };
function _tpMigrPending(key) {
    if (!tpState._migr || typeof tpState._migr !== 'object') tpState._migr = {};
    var v = tpState._migr[key];
    if (v === true) v = 1;                      // guardas booleanas de v20
    return (parseInt(v, 10) || 0) < (TP_MIGR_VERSIONS[key] || 1);
}
function _tpMigrDone(key) {
    if (!tpState._migr || typeof tpState._migr !== 'object') tpState._migr = {};
    tpState._migr[key] = TP_MIGR_VERSIONS[key] || 1;
}

/**
 * Sella `uid` en todo item que no lo tenga y arrastra la referencia de las
 * declaraciones de `testedList` (que hasta ahora empataban por `itemIdx`, un índice
 * dentro de `plan.items` — y `tpRemoveWeeklyItem` hace `splice`, así que cada
 * borrado reasignaba en silencio las declaraciones posteriores a OTRO item).
 * Corre mientras los índices todavía son correctos.
 */
function tpEnsureItemUids() {
    if (!_tpMigrPending('itemUids')) return 0;
    tpEnsurePlanIds();
    var tocados = 0;
    var porRef = {};
    (tpState.weeklyPlans || []).forEach(function(plan) {
        var pid = tpPlanId(plan);
        (plan.items || []).forEach(function(item, i) {
            if (!item) return;
            if (!item.uid) { item.uid = _tpItemUid(); tocados++; }
            porRef[pid + '|' + i] = item.uid;
        });
    });
    (tpState.testedList || []).forEach(function(t) {
        if (!t || t.itemUid || !t.planId || typeof t.itemIdx !== 'number') return;
        var uid = porRef[t.planId + '|' + t.itemIdx];
        if (uid) t.itemUid = uid;
    });
    _tpMigrDone('itemUids');
    if (tocados) tpSave();
    return tocados;
}

/**
 * [3.29.0] LA definición de "lo que dice el plan" de una fecha a otra: semana por semana, el
 * plan VIGENTE (tpWeekPlanFor: los aceptados, o la propuesta) y cada fila con su día y su
 * estado. status: 'done' (palomeada) · 'inflight' (vinculada a un vehículo, sin terminar) ·
 * 'late' (abierta y su día ya pasó: se planeó y no se hizo) · 'open' (agendada).
 * Devuelve {weeks:[{monday, state:'accepted'|'proposal'|'none', rows:[{item, date, status,
 * proposal, planId}]}]}. La usan el plan al 31 dic del reporte CoP y la proyección del score.
 */
function tpPlanRowsUntil(fromIso, toIso) {
    var weeks = [], first = tpMondayIso(fromIso);
    if (!first || !toIso) return { weeks: weeks };
    for (var mon = first; mon <= toIso; mon = tpIsoAddDays(mon, 7)) {
        var vig = tpWeekPlanFor(mon), plans = [], state = 'none';
        if (vig && vig.plan) {
            state = vig.accepted ? 'accepted' : 'proposal';
            plans = vig.accepted ? (vig.plans || [vig.plan]) : [vig.plan];
        }
        var rows = [];
        plans.forEach(function(p) {
            (p.items || []).forEach(function(it) {
                if (!it) return;
                var date = it.testDay ? (tpWeekDayIso(mon, it.testDay) || mon) : mon;
                if (date > toIso) return;
                var status = it.completed ? 'done' : (it.linkedVehicleId != null ? 'inflight' : (date < fromIso ? 'late' : 'open'));
                rows.push({ item: it, date: date, status: status, proposal: !p.accepted, planId: tpPlanId(p) });
            });
        });
        weeks.push({ monday: mon, state: state, rows: rows });
    }
    return { weeks: weeks };
}

/**
 * [3.29.0] El análisis "como si lo agendado se hiciera": la lista de probadas más una fila
 * simulada (`source:'plan'`, la misma forma que usa el horizonte) por cada prueba agendada
 * de hoy al `asOf` (default 31 dic), evaluado ese día. No escribe nada.
 * opts = {asOf, proposals:true|false}. Una fila vinculada a un vehículo que el CoP de
 * corporativo ya cuenta "en curso" no se simula otra vez. Devuelve {rows, sim, asOf}.
 */
function tpProjectedAnalysis(opts) {
    opts = opts || {};
    var today = localToday();
    var asOf = opts.asOf || (today.slice(0, 4) + '-12-31');
    var base = (typeof tpCopReqBase === 'function') ? tpCopReqBase() : null;
    var sim = [];
    tpPlanRowsUntil(today, asOf).weeks.forEach(function(w) {
        w.rows.forEach(function(r) {
            var it = r.item;
            if (r.status !== 'open' && r.status !== 'inflight') return;
            if (r.proposal && !opts.proposals) return;
            if (tpItemIsActivity(it)) return;
            if (r.status === 'inflight' && base && base.inFlightIds && base.inFlightIds[String(it.linkedVehicleId)]) return;
            var cfg = tpConfigByDesc(it.desc) || it;
            sim.push({ configText: it.desc, date: r.date, source: 'plan', verified: false, simulated: true,
                       purpose: it.actualPurpose || it.purpose || tpPurposeForCfg(cfg), planId: r.planId, itemUid: it.uid || null });
        });
    });
    var list = (tpState.testedList || []).concat(sim);
    return { rows: _tpAnalyze(list, { asOf: asOf }), sim: sim, asOf: asOf };
}

/**
 * [v23] LA definición de "el plan vigente de una semana".
 *
 * `tpState.weeklyPlans` puede tener VARIOS planes de la misma `weekDate`: cada
 * "Generar" empuja uno nuevo, así que lo normal es el aceptado + N propuestas
 * viejas. v20.10 resolvió esto en `tpFamilyWeeklyProgress` pero NO en
 * `tpWeekBoardRows`, que CLAUDE.md declara "LA definición del estado de la semana"
 * y que elegía el ÚLTIMO del arreglo con esa fecha — no el aceptado. Por eso el
 * tablero podía estar mostrando una propuesta vieja mientras el Gantt mostraba
 * el plan real.
 *
 * Criterio: aceptado primero (el de `acceptedDate` más reciente si hay varios);
 * si no hay ninguno, la propuesta con `created` más reciente. `plans` expone
 * TODOS los aceptados, porque una semana partida en dos planes aceptados es un
 * caso legítimo que `tpFamilyWeeklyProgress` ya contemplaba.
 *
 * @returns {{plan, planIdx, planId, accepted, proposal, plans, otros}|null}
 */
var _tpWeekPlanCache = { key: '', data: null };
function tpWeekPlanFor(weekDate) {
    if (!weekDate) return null;
    var clave = weekDate + '|' + (tpState._lastSave || 0) + '|' + (tpState.weeklyPlans || []).length;
    if (_tpWeekPlanCache.key === clave) return _tpWeekPlanCache.data;

    var planes = tpState.weeklyPlans || [];
    var aceptados = [], propuestas = [];
    planes.forEach(function(p, i) {
        if (!p || p.weekDate !== weekDate) return;
        (p.accepted ? aceptados : propuestas).push({ p: p, i: i });
    });
    var out = null;
    if (aceptados.length) {
        var elegido = aceptados.reduce(function(a, b) {
            return String(b.p.acceptedDate || '') >= String(a.p.acceptedDate || '') ? b : a;
        });
        out = { plan: elegido.p, planIdx: elegido.i, planId: tpPlanId(elegido.p),
                accepted: true, proposal: false,
                plans: aceptados.map(function(x) { return x.p; }),
                otros: propuestas.map(function(x) { return x.p; }) };
    } else if (propuestas.length) {
        var prop = propuestas.reduce(function(a, b) {
            return String(b.p.created || '') >= String(a.p.created || '') ? b : a;
        });
        out = { plan: prop.p, planIdx: prop.i, planId: tpPlanId(prop.p),
                accepted: false, proposal: true,
                plans: [prop.p],
                otros: propuestas.filter(function(x) { return x.p !== prop.p; }).map(function(x) { return x.p; }) };
    }
    _tpWeekPlanCache = { key: clave, data: out };
    return out;
}
function tpWeekPlanInvalidate() { _tpWeekPlanCache = { key: '', data: null }; }

/**
 * Normaliza los dos argumentos que TODA la UI del tablero recibe. Acepta índices
 * (código y DOM viejos) o identidades (`planId`, `item.uid`). Devuelve null cuando
 * la referencia ya no existe — que es justo el caso que antes aceptaba el plan
 * equivocado en silencio.
 * @returns {{weekIdx:number, itemIdx:number, plan:object, item:object}|null}
 */
function _tpIdx(weekRef, itemRef) {
    var r = _tpRefPlan(weekRef);
    if (!r) return null;
    var out = { weekIdx: r.idx, plan: r.plan, itemIdx: -1, item: null };
    if (arguments.length < 2 || itemRef === undefined || itemRef === null) return out;
    var it = _tpRefItem(r.plan, itemRef);
    if (!it) return null;
    out.itemIdx = it.idx; out.item = it.item;
    return out;
}

/** La referencia estable de una fila del tablero, para los onclick generados. */
/**
 * Acota una vez la capacidad práctica al techo físico del laboratorio.
 *
 * `tpState.capacity` viene de fábrica en 8, pero con el default real de
 * `vehiclesPerSlot` (=1), lunes-viernes y 24 h de reposo el tope físico son CUATRO
 * pares. Sin esta migración el campo diría "8" y la semana saldría con 4 — que se lee
 * como un bug nuevo justo en la ronda que arregla el de la capacidad.
 */
/**
 * [v23] Quita las propuestas REDUNDANTES de una semana.
 *
 * Una propuesta es redundante cuando (a) no esta aceptada, (b) hay otro plan de la
 * MISMA semana, y (c) su conjunto de configuraciones ya esta contenido en el plan
 * vigente de esa semana. Es exactamente lo que producian el auto-plan y los "Generar"
 * repetidos entre dispositivos: N copias del mismo contenido, cada una con su propio
 * `id` (Date.now() por dispositivo), asi que el merge las conservaba todas.
 *
 * NUNCA toca un plan aceptado, ni uno con items completados, ni uno cuyo contenido
 * difiera: eso seria tirar trabajo. Devuelve cuantas quito.
 */
function tpDedupeWeeklyPlans(opts) {
    opts = opts || {};
    var planes = tpState.weeklyPlans || [];
    if (planes.length < 2) return 0;
    tpEnsurePlanIds();

    var firma = function(p) {
        return (p.items || []).map(function(i) { return i.desc; }).sort().join('|');
    };
    var vigentePorSemana = {};
    planes.forEach(function(p) {
        if (!p || !p.weekDate) return;
        if (vigentePorSemana[p.weekDate] === undefined) {
            var v = tpWeekPlanFor(p.weekDate);
            vigentePorSemana[p.weekDate] = v ? v.plan : null;
        }
    });

    var quitados = [];
    var conservados = planes.filter(function(p) {
        if (!p || !p.weekDate) return true;
        if (p.accepted) return true;
        var vig = vigentePorSemana[p.weekDate];
        if (!vig || vig === p) return true;
        // Con trabajo hecho encima no se tira: es evidencia, aunque sea una propuesta.
        if ((p.items || []).some(function(i) { return i.completed || i.linkedVehicleId != null; })) return true;
        if (firma(p) !== firma(vig)) return true;
        quitados.push(p);
        return false;
    });
    if (!quitados.length) return 0;

    tpState.weeklyPlans = conservados;
    // La foto archivada de un plan que ya no existe se marca huerfana, no se borra
    // (mismo criterio que tpMigrateWeekHistoryIds).
    var ids = {};
    quitados.forEach(function(p) { ids[tpPlanId(p)] = true; });
    (tpState.weekHistory || []).forEach(function(w) { if (w && ids[w.planId]) w.orphan = true; });

    if (typeof tpInvalidateCache === 'function') tpInvalidateCache();
    if (!opts.skipSave) tpSave();
    if (typeof auditLog === 'function') {
        auditLog('tp', 'weekplans_deduped', { type: 'plan', label: 'propuestas duplicadas' },
                 quitados.length + ' propuesta(s) identica(s) al plan vigente de su semana');
    }
    return quitados.length;
}

function tpMigrateCapacity() {
    if (!_tpMigrPending('capacity')) return false;
    var wd = { dom:false, lun:true, mar:true, mie:true, jue:true, vie:true, sab:false };
    var techo = tpWeekCapacity(wd).max;
    var actual = parseInt(tpState.capacity, 10);
    if (isNaN(actual) || actual < 1) actual = 8;
    var nueva = Math.max(1, Math.min(actual, techo));
    var cambio = nueva !== tpState.capacity;
    tpState.capacity = nueva;
    _tpMigrDone('capacity');
    if (cambio) tpSave();
    return cambio;
}

function tpItemRef(planIdOrPlan, item) {
    var pid = (typeof planIdOrPlan === 'string') ? planIdOrPlan : tpPlanId(planIdOrPlan);
    return { plan: pid, item: (item && item.uid) || '' };
}

/** La foto archivada de un plan, reconstruida desde el plan VIVO. */
function _tpWeekHistoryEntry(plan) {
    return {
        planId: tpPlanId(plan),
        weekDate: plan.weekDate || null,
        created: plan.created,
        acceptedDate: plan.acceptedDate,
        capacity: plan.capacity,
        workDays: plan.workDays || null,
        total: (plan.items || []).length,
        completed: (plan.items || []).filter(function(i) { return i.completed; }).length,
        carryover: (plan.items || []).filter(function(i) { return i.status === 'carryover'; }).length,
        items: (plan.items || []).map(function(i) {
            return {
                desc: i.desc, mod: i.mod, rgn: i.rgn, reg: i.reg, eng: i.eng,
                completed: i.completed, completedDate: i.completedDate,
                status: i.status || (i.completed ? 'completed' : 'carryover'),
                manual: i.manual, carriedOver: i.carriedOver,
                declared: i.declared || false,
                substituted: i.substituted || false,
                substitution: i.substitution || null,
                preconDay: i.preconDay, testDay: i.testDay,
                preconLabel: i.preconLabel, testLabel: i.testLabel,
                plannedTestDay: i.plannedTestDay || null, moved: !!(i.plannedTestDay && i.plannedTestDay !== i.testDay)
            };
        })
    };
}

/**
 * Re-sincroniza la foto archivada con el plan vivo. Se llama desde TODO mutador
 * vía _tpTouchPlan: un helper único es lo que evita que se olvide uno.
 */
function tpSyncWeekHistoryFor(planId) {
    if (!planId || !Array.isArray(tpState.weekHistory)) return false;
    var idx = tpFindPlanIndexById(planId);
    if (idx < 0) return false;
    var plan = tpState.weeklyPlans[idx];
    if (!plan || !plan.accepted) return false;
    var h = tpState.weekHistory.findIndex(function(w) { return w && w.planId === planId; });
    if (h < 0) return false;
    tpState.weekHistory[h] = _tpWeekHistoryEntry(plan);
    return true;
}

/** Guardar + resincronizar la foto + invalidar cachés. Todo mutador del plan pasa por aquí. */
function _tpTouchPlan(weekIdx) {
    var plan = (tpState.weeklyPlans || [])[weekIdx];
    if (plan) tpSyncWeekHistoryFor(tpPlanId(plan));
    if (typeof tpInvalidateCache === 'function') tpInvalidateCache();
    if (typeof tpBacklogInvalidate === 'function') tpBacklogInvalidate();
    tpSave();
}

/**
 * Migración de una sola vez: weekNum (índice) → planId (estable).
 * Empata por weekDate+acceptedDate, luego weekDate, luego created. Lo que no
 * empata NO se tira: se marca `orphan` — su plan se borró, pero la entrada sigue
 * siendo evidencia válida de qué se arrastró esa semana.
 * Y deduplica: dos entradas con el mismo planId eran el daño de los dobles-aceptar.
 */
function tpMigrateWeekHistoryIds() {
    if (!tpState._migr) tpState._migr = {};
    if (tpState._migr.weekIds) return 0;
    tpEnsurePlanIds();
    var planes = tpState.weeklyPlans || [];
    var tocadas = 0;
    (tpState.weekHistory || []).forEach(function(w, i) {
        if (!w || w.planId) return;
        var p = planes.find(function(x) { return x.weekDate && x.weekDate === w.weekDate && x.acceptedDate === w.acceptedDate; })
             || planes.find(function(x) { return x.weekDate && x.weekDate === w.weekDate; })
             || planes.find(function(x) { return x.created && x.created === w.created; });
        if (p) { w.planId = tpPlanId(p); }
        else   { w.planId = 'H' + (w.weekDate || w.created || i) + '-' + i; w.orphan = true; }
        tocadas++;
    });
    // Deduplicar por planId conservando la aceptación más reciente.
    var vistos = {}, limpias = [];
    (tpState.weekHistory || []).forEach(function(w) {
        if (!w || !w.planId) { limpias.push(w); return; }
        var prev = vistos[w.planId];
        if (prev === undefined) { vistos[w.planId] = limpias.length; limpias.push(w); return; }
        if (String(w.acceptedDate || '') > String(limpias[prev].acceptedDate || '')) limpias[prev] = w;
    });
    var dups = (tpState.weekHistory || []).length - limpias.length;
    tpState.weekHistory = limpias;
    tpState._migr.weekIds = true;
    if (tocadas || dups) {
        tpSave();
        if (typeof auditLog === 'function') {
            auditLog('tp', 'weekhistory_migrated', { type: 'plan', label: 'historial de semanas' },
                     tocadas + ' semana(s) con identidad estable' + (dups ? ' · ' + dups + ' duplicada(s) por doble aceptación' : ''));
        }
    }
    return tocadas;
}

/** Aceptar — ahora IDEMPOTENTE: aceptar dos veces no duplica el archivo. */
function tpAcceptWeeklyPlan(weekIdx) {
    if (typeof authRequire === 'function' && !authRequire('plan.manage', 'aceptar un plan semanal')) return;
    // v23: acepta índice (DOM viejo) o planId. Si la referencia ya no existe, se
    // avisa en vez de aceptar el plan que quedó en esa posición — que es el bug #126.
    var _n = _tpIdx(weekIdx);
    if (!_n) return _tpRefLost();
    weekIdx = _n.weekIdx;
    const plan = _n.plan;
    tpEnsurePlanIds();
    var pid = tpPlanId(plan);
    if (!Array.isArray(tpState.weekHistory)) tpState.weekHistory = [];

    if (plan.accepted) {
        // Ya estaba aceptado: solo refrescar la foto. Antes esto empujaba una
        // SEGUNDA entrada y _tpBuildCarryAges contaba doble la antigüedad.
        tpSyncWeekHistoryFor(pid);
        tpSave(); tpRender(); tpUpdateBadges();
        showToast('Este plan ya estaba aceptado — se actualizó su registro.', 'info');
        return;
    }

    plan.accepted = true;
    plan.acceptedDate = new Date().toISOString();
    // [2.37.0] Quién aceptó: lo dice el aviso de plan aceptado (js/digest.js).
    plan.acceptedBy = (typeof authGetCurrentUserName === 'function') ? authGetCurrentUserName('') : '';
    plan.items.forEach(item => { if (!item.completed) item.status = 'carryover'; });

    var h = tpState.weekHistory.findIndex(function(w) { return w && w.planId === pid; });
    if (h >= 0) tpState.weekHistory[h] = _tpWeekHistoryEntry(plan);
    else tpState.weekHistory.push(_tpWeekHistoryEntry(plan));

    if (typeof tpBacklogInvalidate === 'function') tpBacklogInvalidate();
    tpSave(); tpRender(); tpUpdateBadges();
    if (typeof fbPostPlanAccepted === 'function') fbPostPlanAccepted(weekIdx + 1);
    if (typeof auditLog === 'function') {
        auditLog('tp', 'week_accepted', { type: 'plan', label: plan.weekDate || tpPlanId(plan) },
                 plan.items.filter(i => i.status === 'carryover').length + ' pendiente(s) a la cola');
    }
    showToast('Plan de la semana del ' + (plan.weekDate || '—') + ' aceptado. ' +
              plan.items.filter(i => i.status === 'carryover').length + ' pendiente(s) pasan a la cola.', 'success');
}

/**
 * Desaceptar — NO EXISTÍA, y por eso borrar era el único camino.
 * Quitar la entrada de weekHistory es justo lo que le quita el sello de arrastre
 * a los pendientes de esa semana.
 */
function tpUnacceptWeeklyPlan(weekIdx) {
    var _n = _tpIdx(weekIdx);
    if (!_n) return _tpRefLost();
    weekIdx = _n.weekIdx;
    var plan = _n.plan;
    if (!plan.accepted) { showToast('Ese plan no está aceptado.', 'info'); return; }
    if (typeof authRequire === 'function' && !authRequire('plan.manage', 'desaceptar un plan')) return;

    var pid = tpPlanId(plan);
    var enCola = (plan.items || []).filter(function(i) { return i.status === 'carryover'; }).length;
    showConfirmDialog({
        title: '↩️ Desaceptar el plan',
        message: 'La semana del ' + (plan.weekDate || '—') + ' vuelve a quedar como propuesta.\n\n' +
                 (enCola ? enCola + ' configuración(es) saldrán de la cola de pendientes.\n' : '') +
                 'Las pruebas ya realizadas siguen contando: la cobertura no cambia.',
        type: 'warning', confirmText: 'Desaceptar', cancelText: 'Cancelar'
    }).then(function(ok) {
        if (!ok) return;
        if (typeof undoPush === 'function') undoPush('testplan', 'Desaceptar plan semanal');
        plan.accepted = false;
        delete plan.acceptedDate;
        delete plan.acceptedBy;
        (plan.items || []).forEach(function(i) { if (i.status === 'carryover') delete i.status; });
        tpState.weekHistory = (tpState.weekHistory || []).filter(function(w) { return !w || w.planId !== pid; });
        if (typeof tpBacklogInvalidate === 'function') tpBacklogInvalidate();
        if (typeof tpInvalidateCache === 'function') tpInvalidateCache();
        tpSave(); tpRender(); tpUpdateBadges();
        if (typeof auditLog === 'function') {
            auditLog('tp', 'week_unaccepted', { type: 'plan', label: plan.weekDate || pid }, enCola + ' salieron de la cola');
        }
        showToast(enCola ? enCola + ' configuración(es) salieron de la cola. La cobertura no cambia — probar es lo que la mueve.'
                         : 'Plan desaceptado.', 'success');
    });
}

// ══════════════════════════════════════════════════════════════
// [v23] AUTO-PLAN — ELIMINADO
//
// `tpShouldAutoGenerate` / `tpAutoGenerateIfNeeded` corrían desde `initializeSystem`
// (app.js) 3 s después de cargar la app, en CADA dispositivo, los viernes ≥14:00,
// sábados y domingos. Dos cosas lo volvieron la causa raíz del issue #126:
//
//  · Su guard (`tpState.autoPlanLastRun`) se SINCRONIZA, y el sync es eventual: dos
//    equipos abiertos a la vez pasaban los dos el guard. El merge de `weeklyPlans`
//    empata por `tpPlanId()` = 'W'+weekDate+'-'+id, con `id = Date.now()` POR
//    dispositivo, así que ninguno reconocía al otro como duplicado: sobrevivían todos.
//  · Si `tpSmartGenerate()` salía temprano (sin planData, o sin items con inventario)
//    NO empujaba nada, pero el código seguía y hacía
//    `weeklyPlans[length-1].weekDate = próximoLunes` sobre un plan PREEXISTENTE —
//    incluido uno ya ACEPTADO— sin pasar por `_tpTouchPlan`.
//
// No se reemplaza por una versión "con mejor guard": ningún guard sincronizado gana
// una carrera entre dispositivos. Lo que queda es un AVISO pasivo en HOY
// (`dashCollectActivities`, app.js): "la semana del X no tiene plan". Un aviso no
// escribe estado, no se sincroniza y no se duplica.
// ══════════════════════════════════════════════════════════════

// ── Flexible Substitution ──
// Maps vehicle.config full field names → weekly plan item short field names
var _tpFieldMap = {
    'Modelo': 'mod',
    'MODEL YEAR (VIN)': 'my',
    'ENGINE CAPACITY': 'eng',
    'TRANSMISSION': 'tx',
    'ENVIRONMENT PACKAGE': 'ep',
    'EMISSION REGULATION': 'reg',
    'REGION': 'rgn',
    'TIRE ASSY': 'tire',
    'BODY TYPE': 'body',
    'DRIVE TYPE': 'drv',
    'ENGINE PACKAGE': 'engpkg'
};

// Core fields that MUST match for substitution eligibility
var _tpCoreFields = ['mod', 'eng', 'tx', 'my', 'reg', 'rgn'];
// Flexible fields that CAN differ
var _tpFlexFields = ['tire', 'body', 'drv', 'ep', 'engpkg'];
var _tpFlexLabels = { tire: 'Rin/Llanta', body: 'Tipo Carrocería', drv: 'Tipo Tracción', ep: 'Paq. Ambiental', engpkg: 'Paq. Motor' };

// ═══════════════════════════════════════════════════════════════════════════════
// [2.27.0] EL EMPAREJADOR — qué fila del plan cubre una prueba real
//
// Antes había CUATRO lógicas distintas para la misma pregunta, y ninguna completa:
//  · `tpAutoMarkWeeklyCompletion` empataba solo por `desc` EXACTO y, si la semana de
//    la prueba no tenía la fila, caminaba hacia ATRÁS por todas las semanas: una
//    liberación de hoy acreditaba una fila pendiente de hace un mes, y el vehículo
//    quedaba "tomado" allá sin que nadie lo viera.
//  · El alta desde el plan (▶ Iniciar) perdía el enlace en cuanto el técnico cambiaba
//    el rin en la cascada — justo lo que el aviso del Alta le pide hacer.
//  · `tpFindFlexibleMatches` barría todos los planes por índice, y su modal nunca se
//    abría (la aprobación preguntaba primero por `appended`, que siempre era cierto).
//  · El menú Vincular escondía en silencio los vehículos ya vinculados (aun en una
//    propuesta muerta o en otra semana) y medía la semana con `archivedAt`.
//
// Ahora hay una sola definición (`tpConfigFit` + `tpCreditCandidatesFor`) y un solo
// escritor (`_tpCreditRow`), y los usan la liberación, Vincular y la revisión de la
// semana. Reglas:
//  · La semana es la de la PRUEBA (`_tpVehicleTestDate`), nunca otra.
//  · Solo cuentan los planes VIVOS (`_tpLivePlans`): un vínculo en una propuesta que
//    nadie aceptó no reserva el vehículo.
//  · Una fila abierta es la pendiente O la declarada a mano: la declaración era un
//    marcador de posición, y el vehículo que llega es justo lo que prometía.
//  · Automático solo cuando no hay duda: la fila del alta, la configuración exacta, o
//    UNA sola variante (mismo núcleo) ese día / esa semana. Si hay duda se pregunta.
//  · Lo que se acredita con otra variante queda como SUSTITUCIÓN con sus diferencias.
//  · Nada se esconde: un vehículo ya vinculado se muestra con dónde está y se puede
//    mover de un toque.
// ═══════════════════════════════════════════════════════════════════════════════

var TP_FIT_ORDER = { exacta: 0, variante: 1, otra: 2 };
var TP_FIT_LABEL = {
    exacta:   '✓ misma configuración',
    variante: '≈ misma familia, otra variante',
    otra:     '⚠️ otra configuración'
};

/** Un campo listo para comparar: '0', '-', 'N/A' y vacío significan lo mismo — nada. */
function _tpFitNorm(v) {
    var s = String(v == null ? '' : v).trim().toUpperCase();
    return (s === '0' || s === '-' || s === 'N/A' || s === 'NA' || s === 'NONE') ? '' : s;
}

/** Cómo se LEE un valor en una diferencia: '0' es "ninguno", no un número. */
function _tpFitShow(f, v) {
    if (!_tpFitNorm(v)) return (f === 'ep' || f === 'engpkg') ? 'ninguno' : '—';
    return (f === 'ep' && typeof tpEpLabel === 'function') ? (tpEpLabel(v) || String(v)) : String(v);
}

/** La configuración REAL de un vehículo con campos cortos: el catálogo, o su `config` del alta. */
function _tpVehicleCfg(v) {
    if (!v) return null;
    var c = tpConfigByDesc(v.configCode);
    if (c) return c;
    var src = v.config || {};
    var out = { desc: v.configCode || '' };
    Object.keys(_tpFieldMap).forEach(function(full) { out[_tpFieldMap[full]] = String(src[full] || '').trim(); });
    return out;
}

/**
 * LA definición de qué tan bien una configuración REAL cubre una PLANEADA. PURA.
 *  · exacta   — el mismo `desc`, o ningún campo distinto (el rin no cuenta, 3.30.0).
 *  · variante — mismo núcleo (modelo, motor, transmisión, año, norma, región); cambia
 *               rin, carrocería, tracción o paquete. Es la sustitución equivalente.
 *  · otra     — cambia algo del núcleo. Se puede vincular a mano, nunca solo.
 * `diffs` trae TODOS los campos distintos, marcando los del núcleo (`core`).
 */
function tpConfigFit(actual, planned) {
    if (!actual || !planned) return { level: 'otra', diffs: [], breaksCore: true };
    if (actual.desc && planned.desc && actual.desc === planned.desc) return { level: 'exacta', diffs: [], breaksCore: false };
    var diffs = [], breaksCore = false;
    _tpCoreFields.concat(_tpFlexFields).forEach(function(f) {
        // [3.30.0] El rin no separa pruebas: otra llanta es la MISMA configuración.
        if (f === 'tire') return;
        var a = _tpFitNorm(planned[f]), b = _tpFitNorm(actual[f]);
        if (a === b) return;
        var core = _tpCoreFields.indexOf(f) !== -1;
        if (core) breaksCore = true;
        diffs.push({ field: f, label: _tpFlexLabels[f] || _tpFieldLabel(f),
                     planned: _tpFitShow(f, planned[f]), actual: _tpFitShow(f, actual[f]), core: core });
    });
    return { level: breaksCore ? 'otra' : (diffs.length ? 'variante' : 'exacta'), diffs: diffs, breaksCore: breaksCore };
}

/** Las diferencias en una línea: "Rin/Llanta: 205/55 R16 → 225/45 R17". */
function tpFitDiffText(fit) {
    return ((fit && fit.diffs) || []).map(function(d) { return d.label + ': ' + d.planned + ' → ' + d.actual; }).join(' · ');
}

/** ¿Esta fila puede recibir una prueba? Pendiente, o declarada a mano sin vehículo. */
function _tpRowOpen(item) {
    return !!item && item.linkedVehicleId == null && (!item.completed || !!item.declared);
}

/** El lunes de la semana de una fecha 'YYYY-MM-DD'. */
function _tpWeekOf(fecha) {
    if (!fecha) return null;
    var d = new Date(fecha + 'T12:00:00');
    return isNaN(d.getTime()) ? null : _tpFmtDate(_tpMonday(d));
}

/** Primer y último día (lunes…domingo) de una semana. */
function _tpWeekRange(weekDate) {
    var f = new Date(weekDate + 'T00:00:00');
    if (isNaN(f.getTime())) return { d0: weekDate, d1: weekDate };
    f.setDate(f.getDate() + 6);
    return { d0: weekDate, d1: _tpFmtDate(f) };
}

/**
 * Los planes VIVOS: el vigente de cada semana (`tpWeekPlanFor` — todos los aceptados, o
 * la propuesta más reciente). Las propuestas superadas no cuentan para nada.
 */
function _tpLivePlans() {
    var semanas = {}, out = [];
    (tpState.weeklyPlans || []).forEach(function(p) {
        if (!p) return;
        if (!p.weekDate) { out.push(p); return; }
        semanas[p.weekDate] = true;
    });
    Object.keys(semanas).sort().forEach(function(wd) {
        var v = tpWeekPlanFor(wd);
        if (v) v.plans.forEach(function(p) { out.push(p); });
    });
    return out;
}

/**
 * LA definición de "dónde está acreditado cada vehículo". Solo planes VIVOS.
 * @returns {{[vehicleId]: {plan, item, planId, uid, weekDate}}}
 */
function tpVehicleLinkIndex(excludeItem) {
    var out = {};
    _tpLivePlans().forEach(function(p) {
        (p.items || []).forEach(function(it) {
            if (!it || it === excludeItem || it.linkedVehicleId == null) return;
            if (out[it.linkedVehicleId]) return;
            out[it.linkedVehicleId] = { plan: p, item: it, planId: tpPlanId(p), uid: it.uid || null, weekDate: p.weekDate || null };
        });
    });
    return out;
}

function _tpCandCmp(a, b) {
    return (TP_FIT_ORDER[a.fit.level] - TP_FIT_ORDER[b.fit.level]) ||
           // [3.30.0] Entre dos exactas, la del mismo `desc` (mismo rin) primero.
           ((b.sameDesc ? 1 : 0) - (a.sameDesc ? 1 : 0)) ||
           ((b.sameDay ? 1 : 0) - (a.sameDay ? 1 : 0)) ||
           ((b.declared ? 1 : 0) - (a.declared ? 1 : 0)) ||
           (a.fit.diffs.length - b.fit.diffs.length) ||
           (a.idx - b.idx);
}

/**
 * LA definición de "a qué fila le toca esta prueba".
 * Devuelve las filas ABIERTAS de los planes vigentes de la semana de la prueba,
 * ordenadas, y `auto` cuando hay una elección sin duda:
 *  1) la fila desde la que se dio de alta (▶ Iniciar), si el núcleo coincide — aunque
 *     el técnico haya cambiado el rin: es ESA prueba, sustituida;
 *  2) la configuración exacta (la del mismo día primero);
 *  3) una sola variante ese día, o una sola en toda la semana.
 * Si hay dos o más variantes posibles, `auto` es null y `why` = 'ambigua': se pregunta.
 * `opts.includeOther` agrega las de otro núcleo (solo para mostrarlas, nunca auto).
 */
function tpCreditCandidatesFor(vehicle, opts) {
    opts = opts || {};
    var out = { weekDate: null, testDay: null, candidates: [], auto: null, why: '' };
    if (!vehicle) return out;
    var fecha = opts.date || _tpVehicleTestDate(vehicle);
    out.weekDate = opts.weekDate || _tpWeekOf(fecha);
    out.testDay = _tpDayKeyOf(fecha);
    var actual = _tpVehicleCfg(vehicle);

    // [3.28.0] Una prueba de correlación llena un LUGAR de correlación de su semana (no es
    // una configuración del plan). Primero la del mismo día y el mismo Master; nunca una
    // fila de emisiones.
    if (String(vehicle.purpose || '') === 'Correlacion') {
        var vigC = out.weekDate ? tpWeekPlanFor(out.weekDate) : null;
        var fitC = { level: 'exacta', diffs: [], breaksCore: false, activity: true };
        var vinC = String(vehicle.vin || '').toUpperCase();
        (vigC ? vigC.plans : []).forEach(function(p) {
            (p.items || []).forEach(function(it, i) {
                if (!it || it.activity !== 'correlacion' || !_tpRowOpen(it)) return;
                out.candidates.push({ plan: p, planId: tpPlanId(p), item: it, uid: it.uid || null, idx: i, fit: fitC,
                                      sameDay: !!out.testDay && tpItemDay(it) === out.testDay, declared: !!it.declared,
                                      sameMaster: !!vinC && String(it.masterVin || '').toUpperCase() === vinC });
            });
        });
        out.candidates.sort(function(a, b) { return (b.sameDay - a.sameDay) || (b.sameMaster - a.sameMaster); });
        var mismoDiaC = out.candidates.filter(function(c) { return c.sameDay; });
        if (mismoDiaC.length) out.auto = mismoDiaC[0];
        else if (out.candidates.length === 1) out.auto = out.candidates[0];
        out.why = out.auto ? 'correlacion' : (out.candidates.length ? 'ambigua' : '');
        return out;
    }

    var link = vehicle.fromPlanItem;
    if (!opts.ignoreAlta && link && (link.itemUid || typeof link.itemIdx === 'number')) {
        var wi = link.planId ? tpFindPlanIndexById(link.planId) : -1;
        if (wi < 0 && !link.planId && typeof link.weekIdx === 'number') wi = link.weekIdx;
        var lp = wi >= 0 ? tpState.weeklyPlans[wi] : null;
        var ri = (lp && _tpLivePlans().indexOf(lp) !== -1) ? _tpRefItem(lp, link.itemUid || link.itemIdx) : null;
        if (ri && _tpRowOpen(ri.item)) {
            var fitL = tpConfigFit(actual, tpConfigByDesc(ri.item.desc) || ri.item);
            if (fitL.level !== 'otra') {
                out.auto = { plan: lp, planId: tpPlanId(lp), item: ri.item, uid: ri.item.uid || null, idx: ri.idx,
                             fit: fitL, sameDay: !!out.testDay && tpItemDay(ri.item) === out.testDay,
                             declared: !!ri.item.declared, fromAlta: true };
                out.why = 'alta';
            }
        }
    }

    var vig = out.weekDate ? tpWeekPlanFor(out.weekDate) : null;
    (vig ? vig.plans : []).forEach(function(p) {
        (p.items || []).forEach(function(it, i) {
            if (!_tpRowOpen(it) || tpItemIsActivity(it)) return;
            var fit = tpConfigFit(actual, tpConfigByDesc(it.desc) || it);
            if (fit.level === 'otra' && !opts.includeOther) return;
            out.candidates.push({ plan: p, planId: tpPlanId(p), item: it, uid: it.uid || null, idx: i, fit: fit,
                                  sameDay: !!out.testDay && tpItemDay(it) === out.testDay, declared: !!it.declared,
                                  sameDesc: !!actual.desc && actual.desc === it.desc });
        });
    });
    out.candidates.sort(_tpCandCmp);

    if (!out.auto && out.candidates.length) {
        var best = out.candidates[0];
        if (best.fit.level === 'exacta') { out.auto = best; out.why = 'exacta'; }
        else if (best.fit.level === 'variante') {
            var variantes = out.candidates.filter(function(c) { return c.fit.level === 'variante'; });
            var mismoDia = variantes.filter(function(c) { return c.sameDay; });
            if (mismoDia.length === 1) { out.auto = mismoDia[0]; out.why = 'variante-dia'; }
            else if (!mismoDia.length && variantes.length === 1) { out.auto = variantes[0]; out.why = 'variante-unica'; }
            else out.why = 'ambigua';
        }
    }
    return out;
}

/**
 * El ÚNICO escritor de "esta fila la cubrió este vehículo". Lo usan la liberación,
 * Vincular y la revisión de la semana. No revisa candados: el llamador ya decidió.
 * La fila queda completa SOLO si el vehículo está liberado — uno en curso la deja
 * "en curso" y la liberación la completa después.
 */
function _tpCreditRow(plan, item, vehicle, opts) {
    opts = opts || {};
    var idx = (plan.items || []).indexOf(item);
    var fit = tpConfigFit(_tpVehicleCfg(vehicle), tpConfigByDesc(item.desc) || item);
    var quien = opts.by || ((typeof authGetCurrentUser === 'function' && authGetCurrentUser()) ? authGetCurrentUser().name : '');
    var ahora = new Date().toISOString();
    var liberado = vehicle.status === 'archived';

    var mismo = item.linkedVehicleId != null && String(item.linkedVehicleId) === String(vehicle.id);
    item.linkedVehicleId = vehicle.id;
    item.linkedVin = vehicle.vin || '';
    if (!mismo || !item.linkedAt) item.linkedAt = ahora;
    item.linkedBy = opts.auto ? 'auto' : quien;
    item.linkedVia = opts.via || 'manual';
    if (vehicle.purpose) item.actualPurpose = vehicle.purpose;
    item.completed = liberado;
    item.completedDate = liberado ? _tpVehicleTestDate(vehicle) : null;

    // La declaración a mano de ESTA fila (y solo de esta) se retira: ya hay VIN.
    var eraDeclarada = !!item.declared;
    _tpUndeclareTested(plan, idx, item);
    delete item.declared;

    var previa = item.substitution || null;
    if (fit.level !== 'exacta') {
        item.substituted = true;
        item.substitution = { originalDesc: item.desc, testedDesc: vehicle.configCode || '', testedVin: vehicle.vin || null,
                              differences: fit.diffs, linkedAt: ahora, by: item.linkedBy, via: item.linkedVia,
                              scope: fit.breaksCore ? 'otra' : 'familia', breaksCore: fit.breaksCore };
        // Si la fila ya se había cambiado a mano (🔄 Sustituir), ese registro se conserva.
        if (previa && previa.swappedAt) item.substitution.swap = previa.swap || previa;
    } else if (previa && previa.linkedAt) {
        if (previa.swap) item.substitution = previa.swap;
        else { delete item.substituted; delete item.substitution; }
    }

    // La evidencia: la liberación ya la escribió (tpAutoFeedFromRelease); vincular a mano
    // un liberado cuya evidencia no está (vehículo viejo, otro equipo) la completa aquí.
    if (liberado && vehicle.configCode && vehicle.configCode !== 'MANUAL') {
        var ya = (tpState.testedList || []).some(function(t) {
            if (!t || tpTestedIsDeclared(t)) return false;
            var vid = tpTestedVehicleId(t);
            if (vid != null) return String(vid) === String(vehicle.id);
            return !!vehicle.vin && tpTestedVin(t) === vehicle.vin;
        });
        if (!ya) {
            if (!Array.isArray(tpState.testedList)) tpState.testedList = [];
            tpState.testedList.push({
                configText: vehicle.configCode, date: _tpVehicleTestDate(vehicle),
                vin: vehicle.vin || '', vehicleId: vehicle.id,
                note: 'VIN: ' + (vehicle.vin || '?') + ' — Vinculada desde el plan',
                source: 'plan-link', purpose: vehicle.purpose || 'Manual',
                planId: tpPlanId(plan), itemUid: item.uid || null
            });
        }
    }
    if (typeof tpInvalidateCache === 'function') tpInvalidateCache();
    tpBoardInvalidate();
    return { fit: fit, eraDeclarada: eraDeclarada, released: liberado };
}

/**
 * Suelta el vehículo de TODA otra fila (planes vivos y propuestas muertas). La fila que
 * solo existía para registrarlo (⚡ no planeada) se quita; una fila planeada vuelve a
 * pendiente. La evidencia de `testedList` no se toca.
 * @returns {Array<{planId, weekDate, desc, day, removed}>}
 */
function _tpReleaseVehicleLinks(vehicleId, keepItem) {
    var sueltas = [];
    (tpState.weeklyPlans || []).forEach(function(p) {
        if (!p || !Array.isArray(p.items)) return;
        var tocado = false;
        for (var i = p.items.length - 1; i >= 0; i--) {
            var it = p.items[i];
            if (!it || it === keepItem || it.linkedVehicleId == null || String(it.linkedVehicleId) !== String(vehicleId)) continue;
            var info = { planId: tpPlanId(p), weekDate: p.weekDate || null, desc: it.desc, day: tpItemDay(it), removed: false };
            if (it.unplanned && it.origin === 'cascade') { p.items.splice(i, 1); tpRowMarkSet(p, it.uid, true); info.removed = true; }
            else _tpClearLink(it);
            sueltas.push(info);
            tocado = true;
        }
        if (tocado) tpSyncWeekHistoryFor(tpPlanId(p));
    });
    if (sueltas.length) tpBoardInvalidate();
    return sueltas;
}

/** Deja una fila como si nunca se hubiera vinculado. */
function _tpClearLink(it) {
    delete it.linkedVehicleId; delete it.linkedVin; delete it.linkedAt; delete it.linkedBy;
    delete it.linkedVia; delete it.actualPurpose;
    it.completed = false; it.completedDate = null;
    // La sustitución que NACIÓ del vínculo se va con él; una hecha a mano se queda.
    if (it.substitution && it.substitution.linkedAt) {
        if (it.substitution.swap) it.substitution = it.substitution.swap;
        else { delete it.substituted; delete it.substitution; }
    }
}

/**
 * [2.27.0] Las pruebas LIBERADAS de una semana que podrían acreditar una fila abierta y
 * no lo hacen: sueltas, metidas como "no planeada", o acreditando por error una fila de
 * otra semana (el daño del emparejador viejo, que caminaba hacia atrás). Empareja sin
 * repetir vehículo ni fila, las mejores primero. No escribe nada.
 * @returns {Array<{vehicle, cand, reason, from}>}
 */
function tpWeekCreditSuggestions(weekDate) {
    var out = [];
    if (!weekDate || typeof db !== 'object' || !db || !Array.isArray(db.vehicles)) return out;
    if (!tpWeekPlanFor(weekDate)) return out;
    var rng = _tpWeekRange(weekDate);
    var links = tpVehicleLinkIndex();
    var pares = [];
    db.vehicles.forEach(function(v) {
        if (!v || v.status !== 'archived' || v.adhoc || TP_PURPOSES_VALID.indexOf(v.purpose) === -1) return;
        var f = _tpVehicleTestDate(v);
        if (!f || f < rng.d0 || f > rng.d1) return;
        var ya = links[v.id] || null;
        var reason;
        if (!ya) reason = 'suelta';
        else if (ya.weekDate !== weekDate) {
            // Un vínculo puesto por una persona en otra semana es una decisión: no se discute.
            // Solo se ofrece mover lo que acreditó la máquina.
            var it = ya.item;
            if (it.linkedAt && it.linkedVia !== 'liberacion') return;
            reason = 'otra-semana';
        }
        else if (ya.item.unplanned) reason = 'no-planeada';
        else return;
        tpCreditCandidatesFor(v, { date: f, weekDate: weekDate, ignoreAlta: true }).candidates.forEach(function(c) {
            pares.push({ vehicle: v, cand: c, reason: reason, from: ya });
        });
    });
    pares.sort(function(a, b) { return _tpCandCmp(a.cand, b.cand); });
    var vUsado = {}, fUsada = {};
    pares.forEach(function(p) {
        var fk = p.cand.planId + '::' + (p.cand.uid || p.cand.idx);
        if (vUsado[p.vehicle.id] || fUsada[fk]) return;
        vUsado[p.vehicle.id] = true; fUsada[fk] = true;
        out.push(p);
    });
    return out;
}

/** Cómo se lee cada motivo de una sugerencia. */
function _tpSuggestReasonText(s) {
    if (s.reason === 'suelta') return 'no acredita ninguna fila';
    if (s.reason === 'no-planeada') return 'entró como ⚡ no planeada';
    if (s.reason === 'otra-semana') return 'hoy acredita una fila de la semana del ' + (s.from && s.from.weekDate || '—');
    return '';
}


// ═══════════════════════════════════════════════════════════════════════════════
// [v20] SUSTITUIR DESDE LA UI
//
// La dirección "ya probé este vehículo, ¿a qué renglón del plan lo acredito?" la
// resuelve el emparejador (`tpConfigFit` / `tpCreditCandidatesFor`, 2.27.0).
//
// Lo que faltaba es la otra dirección, que es la que pidió el laboratorio: "el
// vehículo de esta fila no llegó, ¿qué variante puedo correr en su lugar?".
// CERO matemática nueva: se reusan las MISMAS listas `_tpCoreFields`/`_tpFlexFields`
// que usa `tpConfigFit` al acreditar, así que las dos direcciones no se pueden
// desincronizar.
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * [v20.1] Los TRES niveles de cercanía de una sustitución. El laboratorio pidió poder
 * salir de la familia estricta ("cualquier Europe de la misma regulación"), pero eso
 * NO puede pasar en silencio: a mayor distancia, menos equivalente es lo que se corre.
 * Cada nivel declara qué campos exige iguales y qué tan lejos queda de lo planeado.
 */
var TP_SUBST_SCOPES = {
    familia: { label: '🎯 Misma familia', keep: _tpCoreFields,
               nota: 'Mismo modelo, motor, transmisión, año, norma y región. Solo cambia rin, carrocería, tracción o paquete — es la sustitución equivalente.' },
    norma:   { label: '📋 Misma región y norma', keep: ['rgn', 'reg'],
               nota: 'Mismo mercado y misma regulación de emisiones, pero PUEDE cambiar el modelo, el motor o la transmisión. Ya no es un vehículo equivalente: sirve para cubrir la norma, no para sustituir esa familia.' },
    region:  { label: '🌍 Misma región', keep: ['rgn'],
               nota: 'Solo comparte el mercado. Cambia hasta la norma de emisiones — úsalo cuando lo que importa es aprovechar la celda, no cubrir esta configuración.' }
};

/**
 * LA definición de "qué puedo correr en lugar de esto".
 * `opts.scope` = 'familia' (default) | 'norma' | 'region'.
 * Cero matemática nueva en el nivel 'familia': sigue usando las MISMAS listas
 * `_tpCoreFields`/`_tpFlexFields` que decide la elegibilidad en la liberación.
 */
function tpSubstituteCandidatesFor(item, opts) {
    if (!item) return [];
    opts = opts || {};
    var scope = TP_SUBST_SCOPES[opts.scope] ? opts.scope : 'familia';
    var keep = TP_SUBST_SCOPES[scope].keep;
    var base = tpConfigByDesc(item.desc) || item;
    var an = (typeof tpGetAnalysis === 'function') ? tpGetAnalysis() : [];
    var porDesc = {};
    an.forEach(function(a) { porDesc[a.desc] = a; });

    var out = [];
    // 2.0.0: el universo es el catálogo unificado — una config que el Alta ofrece
    // también se puede sustituir aquí (sale marcada `catalogOnly`, déficit 0).
    tpConfigCatalog().forEach(function(c) {
        if (c.desc === item.desc) return;
        for (var i = 0; i < keep.length; i++) {
            var f = keep[i];
            if (String(base[f] || '').toUpperCase() !== String(c[f] || '').toUpperCase()) return;
        }
        // Las diferencias se listan sobre TODOS los campos que importan, no solo los
        // flexibles: fuera del nivel 'familia' lo que cambia puede ser el motor, y
        // ocultarlo sería justo lo peligroso.
        var campos = scope === 'familia' ? _tpFlexFields : _tpCoreFields.concat(_tpFlexFields);
        var diffs = [], rompeNucleo = false;
        campos.forEach(function(ff) {
            var a = String(base[ff] || '').toUpperCase(), b = String(c[ff] || '').toUpperCase();
            if (a === b || (!a && !b)) return;
            if (_tpCoreFields.indexOf(ff) !== -1) rompeNucleo = true;
            diffs.push({ field: ff, label: _tpFlexLabels[ff] || _tpFieldLabel(ff), planned: base[ff] || '—', actual: c[ff] || '—' });
        });
        if (!diffs.length) return;   // idéntica: no es una sustitución
        var a2 = porDesc[c.desc] || {};
        out.push({ cfg: c, desc: c.desc, diffs: diffs, scope: scope, breaksCore: rompeNucleo,
                   deficit: a2.deficit || 0, required: a2.required || 0, testedN: a2.testedN || 0,
                   paused: !!c.paused, catalogOnly: !!c._catalogOnly });
    });
    // Primero la equivalente, luego la que más falta hace, luego la que menos se aleja.
    out.sort(function(x, y) {
        return (x.breaksCore - y.breaksCore) || (y.deficit - x.deficit) || (x.diffs.length - y.diffs.length);
    });
    return out;
}

/** Etiqueta legible de un campo del núcleo (los flexibles ya tienen `_tpFlexLabels`). */
function _tpFieldLabel(f) {
    return ({ mod: 'Modelo', eng: 'Motor', tx: 'Transmisión', my: 'Año', reg: 'Regulación', rgn: 'Región' })[f] || f;
}

/**
 * Cambia la configuración de una fila del plan por una variante compatible.
 * NO la marca como hecha: sustituir es reprogramar qué se va a correr, no declarar
 * que ya se corrió. (Acreditar con otra variante es `_tpCreditRow`, al liberar o al
 * vincular — son dos cosas distintas y se quedan separadas.)
 */
function tpSwapItemConfig(weekIdx, itemIdx, nuevoDesc, opts) {
    opts = opts || {};
    var _n = _tpIdx(weekIdx, itemIdx);
    if (!_n) return { ok: false, reason: 'No se encontró esa prueba (el plan cambió).' };
    weekIdx = _n.weekIdx; itemIdx = _n.itemIdx;
    var plan = _n.plan;
    var item = _n.item;
    if (item.completed) return { ok: false, reason: 'Esa prueba ya está marcada como hecha.' };
    var nueva = tpConfigByDesc(nuevoDesc);
    if (!nueva) return { ok: false, reason: 'Esa configuración ya no está ni en el plan de producción ni en el catálogo.' };

    // v20.1: se busca en el nivel pedido y, si no aparece, se va ampliando. Así el
    // llamador no tiene que saber de antemano en qué nivel cae la candidata.
    var cand = null, scopeUsado = null;
    ['familia', 'norma', 'region'].forEach(function(sc) {
        if (cand) return;
        var c = tpSubstituteCandidatesFor(item, { scope: sc }).find(function(x) { return x.desc === nuevoDesc; });
        if (c) { cand = c; scopeUsado = sc; }
    });
    if (!cand) return { ok: false, reason: 'Esa configuración no comparte ni la región con la planeada — no se puede sustituir.' };

    if (typeof undoPush === 'function') undoPush('testplan', 'Sustituir configuración del plan');

    var original = item.desc;
    ['mod','eng','tx','my','reg','rgn','ep','engpkg','body','drv','tire'].forEach(function(f) {
        if (nueva[f] !== undefined) item[f] = nueva[f];
    });
    item.desc = nueva.desc;
    item.substituted = true;
    item.substitution = { originalDesc: original, testedDesc: nueva.desc, testedVin: null,
                          differences: cand.diffs, swappedAt: new Date().toISOString(),
                          // El nivel queda GRABADO: una sustitución "misma región" no es
                          // lo mismo que una equivalente, y dentro de un mes nadie se
                          // acuerda de cuál fue cuál si no está escrito.
                          scope: scopeUsado, breaksCore: !!cand.breaksCore,
                          by: (typeof authGetCurrentUser === 'function' && authGetCurrentUser()) ? authGetCurrentUser().name : '',
                          reason: opts.reason || '' };

    // El soak puede cambiar con la variante; se recongela para que el par siga siendo
    // legal, y si deja de serlo la fila se queda sin día y lo DECLARA (no se esconde).
    var soak = tpSoakHoursFor(nueva);
    item.soakHours = soak.hours; item.soakSource = soak.source;
    var par = tpSlotsForSoak(soak.hours, tpWorkDaysFor(plan)).filter(function(s) { return s.test === item.testDay; })[0];
    if (!par) {
        var libres = tpSlotsForSoak(soak.hours, tpWorkDaysFor(plan)).filter(function(s) { return !s.spillsNextWeek; });
        if (libres.length) { item.preconDay = libres[0].precon; item.testDay = libres[0].test;
                             item.preconLabel = libres[0].preconLabel; item.testLabel = libres[0].testLabel; }
        else { item.preconDay = null; item.testDay = null; item.preconLabel = null; item.testLabel = null; item.unscheduled = true; }
    } else { item.preconDay = par.precon; item.preconLabel = par.preconLabel; }

    tpBoardInvalidate();
    _tpTouchPlan(weekIdx);
    if (typeof auditLog === 'function') {
        auditLog('tp', 'week_item_substituted', { type: 'plan', label: nueva.desc },
                 'Sustituye a ' + original + ' · alcance ' + scopeUsado + (cand.breaksCore ? ' (NO equivalente: cambia el núcleo)' : '') +
                 ' · ' + cand.diffs.map(function(d) { return d.label + ': ' + d.planned + ' → ' + d.actual; }).join(', '));
    }
    return { ok: true, from: original, to: nueva.desc, diffs: cand.diffs, testDay: item.testDay,
             scope: scopeUsado, breaksCore: !!cand.breaksCore };
}

/**
 * El modal de sustitución. v20.1: tres niveles de cercanía, y el que se aleja del
 * núcleo se marca — el laboratorio pidió poder salir de la familia estricta, pero eso
 * no puede pasar en silencio.
 */
function tpOpenSubstituteModal(weekIdx, itemIdx, scope) {
    var _n = _tpIdx(weekIdx, itemIdx);
    if (!_n) return _tpRefLost();
    weekIdx = _n.weekIdx; itemIdx = _n.itemIdx;
    var plan = _n.plan;
    var item = _n.item;
    var _pid = tpPlanId(plan), _uid = (item && item.uid) || itemIdx, _ref = "'" + _pid + "','" + _uid + "'";
    scope = TP_SUBST_SCOPES[scope] ? scope : 'familia';
    var info = TP_SUBST_SCOPES[scope];
    var cands = tpSubstituteCandidatesFor(item, { scope: scope });

    var body = '<div class="tp-week-movebox">' +
        '<p class="tp-week-movehint">En lugar de <strong>' + tpConfigShortName(item) + '</strong>' +
        (tpConfigVariantTag(item) ? ' · ' + tpConfigVariantTag(item) : '') + '</p>';

    // Selector de alcance, siempre visible: es la decisión, no un ajuste escondido.
    body += '<div class="tp-subst-scopes">';
    Object.keys(TP_SUBST_SCOPES).forEach(function(k) {
        var n = tpSubstituteCandidatesFor(item, { scope: k }).length;
        body += '<button class="tp-subst-scope' + (k === scope ? ' tp-subst-scope--on' : '') + '" ' +
                'onclick="document.getElementById(\'globalModal\').remove();tpOpenSubstituteModal(' + _ref + ',\'' + k + '\')">' +
                TP_SUBST_SCOPES[k].label + ' <span class="tp-subst-scope-n">' + n + '</span></button>';
    });
    body += '</div>';
    body += '<p class="tp-subst-nota' + (scope === 'familia' ? '' : ' tp-subst-nota--warn') + '">' +
            (scope === 'familia' ? '' : '⚠️ ') + info.nota + '</p>';

    if (!cands.length) {
        body += '<div class="tp-week-col-empty">No hay ninguna candidata en este alcance.</div>';
    } else {
        cands.slice(0, 15).forEach(function(c) {
            var titulo = c.breaksCore ? tpConfigShortName(c.cfg) : (tpConfigVariantTag(c.cfg) || tpConfigShortName(c.cfg));
            body += '<button class="tp-week-movebtn' + (c.breaksCore ? ' tp-week-movebtn--full' : '') + (c.paused ? ' tp-week-movebtn--danger' : '') + '" ' +
                    'onclick="tpDoSwapItem(' + _ref + ',\'' + _tpQ(c.desc) + '\')">' +
                    '<span class="tp-week-movebtn-day">' + (c.breaksCore ? '⚠️ ' : '') + titulo + '</span>' +
                    '<span class="tp-week-movebtn-sub">' +
                      c.diffs.map(function(d) { return d.label + ': ' + d.planned + ' → ' + d.actual; }).join(' · ') +
                      (c.catalogOnly ? ' · 📦 sin volumen de producción (no cuenta para el REQ)'
                                     : ' · faltan ' + c.deficit + ' de ' + c.required) +
                      (c.paused ? ' · PAUSADA' : '') +
                    '</span></button>';
        });
        if (cands.length > 15) body += '<p class="tp-week-movehint">y ' + (cands.length - 15) + ' más — se muestran las más cercanas y las que más falta hacen.</p>';
    }
    body += '</div>';
    showModal({ title: '🔄 Sustituir', type: 'info', body: body, buttons: [{ label: 'Cerrar', cls: '' }] });
}

// ═══════════════════════════════════════════════════════════════════════════════
// [v20.1] VINCULAR CON UNA PRUEBA — el respaldo manual del acreditado automático
//
// `tpCreditReleaseToWeek` acredita solo al liberar cuando no hay duda (2.27.0: la fila
// del alta, la exacta, o una sola variante). Cuando hay duda, o el vehículo se registró
// por fuera, o son dos idénticos y hay que decir cuál es cuál, esta es la puerta.
// Sin esta puerta la única salida era la palomita a mano, que deja la prueba "declarada"
// aunque SÍ exista el vehículo y su evidencia.
//
// Vincular es lo contrario de declarar: **sí hay evidencia y aquí está el VIN**.
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * [v20.8] El candado: un vehículo real es UNA prueba — nunca puede acreditar dos filas
 * del plan a la vez, ni siquiera en semanas distintas. Devuelve `{vehicleId: item}`.
 * [2.27.0] Solo cuentan los planes VIVOS (`tpVehicleLinkIndex`): un vínculo que quedó en
 * una propuesta superada no reserva el vehículo — antes lo escondía del menú Vincular
 * para siempre, sin que ninguna pantalla mostrara dónde estaba.
 */
function _tpVehicleLinksElsewhere(excludeItem) {
    var idx = tpVehicleLinkIndex(excludeItem), out = {};
    Object.keys(idx).forEach(function(id) { out[id] = idx[id].item; });
    return out;
}

/**
 * LA definición de "qué pruebas puedo vincular a esta fila".
 * [2.27.0]
 *  · La semana se mide con la fecha de la PRUEBA (`_tpVehicleTestDate`), no con
 *    `archivedAt`/`registeredAt`: un vehículo dado de alta el viernes y probado el
 *    lunes es de la semana del lunes.
 *  · La cercanía es `tpConfigFit`: exacta → variante (mismo núcleo, con sus
 *    diferencias) → otra. Antes una variante con otro rin se leía igual que otro motor.
 *  · Un vehículo que ya acredita OTRA fila NO se esconde: sale con `taken` (dónde está)
 *    para poder moverlo de un toque. Esconderlo era lo que hacía decir "no hay pruebas
 *    registradas en esta semana" con dos liberadas en ella.
 */
function tpLinkableVehiclesFor(item, opts) {
    opts = opts || {};
    if (!item || typeof db !== 'object' || !db || !Array.isArray(db.vehicles)) return [];
    var plan = opts.plan || null;
    var rng = plan && plan.weekDate ? _tpWeekRange(plan.weekDate) : null;
    var base = tpConfigByDesc(item.desc) || item;
    var links = tpVehicleLinkIndex(item);

    var out = [];
    db.vehicles.forEach(function(v) {
        if (!v || (typeof vehicleIsHistoric === 'function' && vehicleIsHistoric(v))) return;   // [2.30.0]
        if (item.linkedVehicleId != null && String(item.linkedVehicleId) === String(v.id)) return;
        var fecha = _tpVehicleTestDate(v);
        var enSemana = !rng || (!!fecha && fecha >= rng.d0 && fecha <= rng.d1);
        if (!enSemana && !opts.all) return;

        var cfgV = _tpVehicleCfg(v);
        var fit = tpConfigFit(cfgV, base);
        var ya = links[v.id] || null;
        out.push({
            vehicle: v, id: v.id, vin: v.vin || '', configCode: v.configCode || '',
            shortName: cfgV && cfgV.mod ? tpConfigShortName(cfgV) : (v.configCode || '—'),
            variantTag: cfgV ? tpConfigVariantTag(cfgV) : '',
            status: v.status, statusLabel: (typeof CONFIG === 'object' && CONFIG.statusLabels && CONFIG.statusLabels[v.status]) || v.status,
            released: v.status === 'archived', date: fecha, day: _tpDayKeyOf(fecha), inWeek: enSemana,
            fit: fit, cercania: TP_FIT_ORDER[fit.level], exact: fit.level === 'exacta',
            taken: ya ? { planId: ya.planId, uid: ya.uid, desc: ya.item.desc, weekDate: ya.weekDate,
                          day: tpItemDay(ya.item), unplanned: !!(ya.item.unplanned && ya.item.origin === 'cascade'),
                          sameWeek: !!(plan && ya.weekDate === plan.weekDate) } : null
        });
    });
    // De la semana primero; luego la más parecida; libres antes que tomadas; liberadas
    // antes que en curso; lo más reciente arriba.
    out.sort(function(a, b) {
        return ((b.inWeek ? 1 : 0) - (a.inWeek ? 1 : 0)) || (a.cercania - b.cercania) ||
               ((a.taken ? 1 : 0) - (b.taken ? 1 : 0)) || ((b.released ? 1 : 0) - (a.released ? 1 : 0)) ||
               String(b.date).localeCompare(String(a.date));
    });
    return out;
}

/**
 * Vincula un vehículo real a una fila del plan (y la acredita si está liberado).
 * Si la configuración no es la planeada queda como SUSTITUCIÓN con sus diferencias.
 *
 * [2.27.0] `opts.move`: si el vehículo ya acredita otra fila, se MUEVE — esa fila vuelve
 * a pendiente (o se quita, si era una ⚡ no planeada que solo existía para registrarlo).
 * Sin `move` el candado global sigue en pie y el rechazo dice dónde está (`taken`).
 * `opts.via` ('manual' | 'revision' | 'liberacion'), `opts.noUndo` (el llamador ya lo hizo).
 */
function tpLinkVehicleToItem(weekIdx, itemIdx, vehicleId, opts) {
    opts = opts || {};
    var _n = _tpIdx(weekIdx, itemIdx);
    if (!_n) return { ok: false, reason: 'No se encontró esa prueba (el plan cambió).' };
    var plan = _n.plan;
    var item = _n.item;
    var v = (typeof db === 'object' && db && db.vehicles || []).find(function(x) { return x && x.id == vehicleId; });
    if (!v) return { ok: false, reason: 'Ese vehículo ya no existe.' };
    if (item.linkedVehicleId != null && String(item.linkedVehicleId) === String(v.id)) {
        return { ok: false, reason: 'Esa fila ya está vinculada a ese vehículo.' };
    }

    var ya = tpVehicleLinkIndex(item)[v.id] || null;
    if (ya && !opts.move) {
        var dnd = ya.weekDate ? 'la semana del ' + ya.weekDate : 'otra semana';
        return { ok: false, taken: ya,
                 reason: '🔒 Ese vehículo ya acredita "' + (ya.item.desc || 'otra prueba') + '" en ' + dnd +
                         '. Un vehículo acredita UNA sola prueba: usa "Mover aquí" para cambiarlo de fila.' };
    }

    if (!opts.noUndo && typeof undoPush === 'function') undoPush('testplan', 'Vincular prueba con vehículo');
    // Lo que la fila tenía antes se suelta (otro vehículo deja de estar "tomado").
    var anterior = item.linkedVehicleId != null ? item.linkedVin || String(item.linkedVehicleId) : null;
    var sueltas = _tpReleaseVehicleLinks(v.id, item);
    var r = _tpCreditRow(plan, item, v, { via: opts.via || 'manual' });

    var weekIdx2 = (tpState.weeklyPlans || []).indexOf(plan);
    _tpTouchPlan(weekIdx2);
    if (typeof auditLog === 'function') {
        auditLog('tp', sueltas.length ? 'week_item_link_moved' : 'week_item_linked', { type: 'plan', label: item.desc },
                 'VIN ' + (v.vin || v.id) + ' · ' + (r.released ? 'liberado' : 'en curso') +
                 (r.fit.level !== 'exacta' ? ' · sustitución (' + tpFitDiffText(r.fit) + ')' : '') +
                 (sueltas.length ? ' · movido desde ' + sueltas.map(function(x) {
                     return (x.removed ? 'fila no planeada (se quitó)' : '"' + x.desc + '"') + ' semana ' + (x.weekDate || '—');
                 }).join(', ') : '') +
                 (anterior ? ' · reemplaza a ' + anterior : '') +
                 (r.eraDeclarada ? ' · era declarada a mano' : '') +
                 (opts.via ? ' · vía ' + opts.via : ''));
    }
    return { ok: true, vin: v.vin, distinta: r.fit.level !== 'exacta', diffs: r.fit.diffs, fit: r.fit,
             released: r.released, moved: sueltas, eraDeclarada: r.eraDeclarada };
}

/**
 * [2.4.0] Diferencias entre la configuración PLANEADA (`desc` de la fila) y la que de
 * verdad se corrió (`configCode` del vehículo). Una sola definición para vincular
 * (tpLinkVehicleToItem) y para corregir un alta (tpOnVehicleAltaCorrected).
 */
function _tpConfigDiffs(plannedDesc, actualCode, plannedFallback) {
    var distinta = !!actualCode && actualCode !== plannedDesc;
    var diffs = [];
    if (distinta) {
        var a = tpConfigByDesc(plannedDesc) || plannedFallback || {};
        var b = tpConfigByDesc(actualCode);
        if (b) {
            _tpCoreFields.concat(_tpFlexFields).forEach(function(f) {
                var x = String(a[f] || '').toUpperCase(), y = String(b[f] || '').toUpperCase();
                if (x !== y && (x || y)) diffs.push({ field: f, label: _tpFlexLabels[f] || _tpFieldLabel(f), planned: a[f] || '—', actual: b[f] || '—' });
            });
        }
    }
    return { distinta: distinta, diffs: diffs };
}

/**
 * [2.4.0] ✏️ Corregir alta: el vehículo cambió de VIN y/o de configuración. Mueve su
 * evidencia (`testedList`) y rehace la sustitución de las filas del plan que acredita.
 * NO crea ni borra evidencia — la prueba ocurrió; lo que cambia es a qué VIN y a qué
 * configuración cuenta. `before` = {vin, configCode}. Devuelve {tested, items}.
 */
function tpOnVehicleAltaCorrected(vehicle, before) {
    var out = { tested: 0, items: 0 };
    if (!vehicle || typeof tpState !== 'object' || !tpState) return out;
    before = before || {};
    var vinCambio = !!before.vin && vehicle.vin !== before.vin;
    var cfgCambio = !!before.configCode && vehicle.configCode !== before.configCode;
    // [3.22.0] El propósito corregido viaja a su evidencia: es lo que decide qué acredita.
    var propCambio = before.purpose !== undefined && String(vehicle.purpose || '') !== String(before.purpose || '');
    var filas = {};   // planId::uid (o ::#idx) de las filas que acredita su evidencia
    (tpState.testedList || []).forEach(function(t) {
        if (!t) return;
        var vid = tpTestedVehicleId(t);
        var mia = (vid != null && String(vid) === String(vehicle.id)) ||
                  (vid == null && !!before.vin && tpTestedVin(t) === before.vin);
        if (!mia) return;
        var cambio = false;
        if (vinCambio) {
            if (t.vin) { t.vin = vehicle.vin; cambio = true; }
            if (t.note && t.note.indexOf(before.vin) !== -1) { t.note = t.note.split(before.vin).join(vehicle.vin); cambio = true; }
        }
        if (cfgCambio && t.configText === before.configCode) { t.configText = vehicle.configCode; cambio = true; }
        if (propCambio && t.purpose !== vehicle.purpose) { t.purpose = vehicle.purpose || ''; cambio = true; }
        if (vid == null) { t.vehicleId = vehicle.id; cambio = true; }
        if (cambio) out.tested++;
        if (t.planId) filas[t.planId + '::' + (t.itemUid ? t.itemUid : '#' + t.itemIdx)] = true;
    });
    var ahora = new Date().toISOString();
    (tpState.weeklyPlans || []).forEach(function(p, pi) {
        if (!p) return;
        var pid = tpPlanId(p), tocado = false;
        (p.items || []).forEach(function(it, i) {
            var ligada = it.linkedVehicleId != null && String(it.linkedVehicleId) === String(vehicle.id);
            var acreditada = filas[pid + '::' + (it.uid || '')] || filas[pid + '::#' + i];
            if (!ligada && !acreditada) return;
            if (ligada && vinCambio) it.linkedVin = vehicle.vin || '';
            if (propCambio) it.actualPurpose = vehicle.purpose || '';
            if (cfgCambio || vinCambio) {
                var d = _tpConfigDiffs(it.desc, vehicle.configCode, it);
                if (d.distinta) {
                    it.substituted = true;
                    it.substitution = Object.assign({}, it.substitution || {}, {
                        originalDesc: it.desc, testedDesc: vehicle.configCode, testedVin: vehicle.vin || null,
                        differences: d.diffs, correctedAt: ahora });
                } else if (it.substituted && it.substitution &&
                           (it.substitution.testedDesc === before.configCode || it.substitution.testedVin === before.vin)) {
                    // La corrección hizo que coincida con lo planeado: ya no es una sustitución.
                    delete it.substituted; delete it.substitution;
                }
            }
            tocado = true;
            out.items++;
        });
        if (tocado) _tpTouchPlan(pi);
    });
    if (out.tested || out.items) {
        if (typeof tpInvalidateCache === 'function') tpInvalidateCache();
        tpBoardInvalidate();
    }
    return out;
}

/** Deshacer el vínculo. La fila vuelve a pendiente; la evidencia en Probados se queda. */
function tpUnlinkVehicleFromItem(weekIdx, itemIdx) {
    var _n = _tpIdx(weekIdx, itemIdx);
    if (!_n) return _tpRefLost();
    weekIdx = _n.weekIdx; itemIdx = _n.itemIdx;
    var item = _n.item;
    if (item.linkedVehicleId == null) return;
    if (typeof undoPush === 'function') undoPush('testplan', 'Quitar vínculo de prueba');
    var vin = item.linkedVin;
    _tpClearLink(item);
    tpBoardInvalidate();
    _tpTouchPlan(weekIdx);
    if (typeof auditLog === 'function') {
        auditLog('tp', 'week_item_unlinked', { type: 'plan', label: item.desc }, 'VIN ' + (vin || '—'));
    }
    showToast('Vínculo quitado. La prueba vuelve a pendiente; lo registrado en Probados se conserva.', 'success',
              null, (typeof undoPop === 'function') ? undoPop : null);
    _tpBoardRepaint();
}

/** Una línea del menú Vincular / de la elección tras liberar. */
function _tpLinkChoiceHTML(c, ref, opts) {
    opts = opts || {};
    var nivel = TP_FIT_LABEL[c.fit.level] || '';
    var dif = tpFitDiffText(c.fit);
    var cls = 'tp-week-movebtn tp-link-opt tp-link-opt--' + c.fit.level + (c.taken ? ' tp-link-opt--taken' : '');
    var dia = c.day ? TP_DAY_LABELS[c.day] + ' ' + String(c.date || '').slice(8, 10) : (c.date || '');
    var h = '<button class="' + cls + '" onclick="tpDoLinkVehicle(' + ref + ',' + JSON.stringify(c.id) + (c.taken ? ',true' : '') + ')">' +
            '<span class="tp-week-movebtn-day">' + (c.released ? '✅ ' : '🔬 ') + (c.vin || 'sin VIN') +
              ' <span class="tp-link-opt-fit">' + nivel + '</span></span>' +
            '<span class="tp-week-movebtn-sub">' + c.shortName + (c.variantTag ? ' · ' + c.variantTag : '') +
              ' · ' + c.statusLabel + (dia ? ' · probada ' + dia : '') + (c.inWeek ? '' : ' · FUERA DE LA SEMANA') + '</span>';
    if (dif) h += '<span class="tp-link-opt-diff">' + (c.fit.level === 'otra' ? '⚠️ ' : '🔄 ') + dif + '</span>';
    if (c.taken) {
        h += '<span class="tp-link-opt-taken">🔒 ' +
             (c.taken.unplanned ? 'Está como ⚡ no planeada del ' + (TP_DAY_LABELS[c.taken.day] || '—') + ' — al moverla aquí esa fila se quita'
              : 'Hoy acredita "' + tpConfigShortName(tpConfigByDesc(c.taken.desc) || { desc: c.taken.desc }) + '"' +
                (c.taken.sameWeek ? ' (' + (TP_DAY_LABELS[c.taken.day] || 'sin día') + ')' : ' en la semana del ' + (c.taken.weekDate || '—')) +
                ' — al moverla aquí esa fila vuelve a pendiente') +
             ' · <strong>Mover aquí</strong></span>';
    }
    return h + '</button>';
}

/** El menú: las pruebas de la semana, con VIN, parecido y dónde están, para elegir a mano. */
function tpLinkVehicleMenu(weekIdx, itemIdx, verTodas) {
    var _n = _tpIdx(weekIdx, itemIdx);
    if (!_n) return _tpRefLost();
    var plan = _n.plan;
    var item = _n.item;
    var _pid = tpPlanId(plan), _uid = (item && item.uid) || _n.itemIdx, _ref = "'" + _pid + "','" + _uid + "'";
    var lista = tpLinkableVehiclesFor(item, { plan: plan, all: !!verTodas });

    var body = '<div class="tp-week-movebox">' +
        '<p class="tp-week-movehint">Planeada: <strong>' + tpConfigShortName(item) + '</strong>' +
        (tpConfigVariantTag(item) ? ' · ' + tpConfigVariantTag(item) : '') +
        (tpItemDay(item) ? ' · ' + TP_DAY_LABELS[tpItemDay(item)] : '') + '<br>' +
        'Elige la prueba real que cubre esta fila. Si la configuración no es la misma, se registra como <strong>sustitución</strong> con sus diferencias.</p>';

    if (item.linkedVehicleId != null) {
        body += '<div class="tp-link-current">Vinculada a <strong>' + (item.linkedVin || item.linkedVehicleId) + '</strong>' +
                (item.linkedBy === 'auto' ? ' · la acreditó la liberación' : item.linkedBy ? ' · por ' + item.linkedBy : '') +
                '<button class="tp-week-movebtn tp-week-movebtn--danger" style="margin-top: var(--space-sm);" ' +
                'onclick="document.getElementById(\'globalModal\').remove();tpUnlinkVehicleFromItem(' + _ref + ')">' +
                '<span class="tp-week-movebtn-day">✕ Quitar el vínculo</span></button></div>';
    }

    var enSemana = lista.filter(function(c) { return c.inWeek; });
    var fuera = lista.filter(function(c) { return !c.inWeek; });
    if (!enSemana.length && !verTodas) {
        body += '<div class="tp-week-col-empty">Ningún vehículo tiene fecha de prueba en esta semana.</div>';
    }
    if (enSemana.length) {
        body += '<p class="tp-link-sec">Probadas esta semana (' + enSemana.length + ')</p>';
        enSemana.forEach(function(c) { body += _tpLinkChoiceHTML(c, _ref); });
    }
    if (verTodas) {
        if (!fuera.length && !enSemana.length) body += '<div class="tp-week-col-empty">No hay ningún vehículo dado de alta que se pueda vincular.</div>';
        if (fuera.length) {
            body += '<p class="tp-link-sec">De otras semanas (' + fuera.length + ')</p>';
            fuera.slice(0, 25).forEach(function(c) { body += _tpLinkChoiceHTML(c, _ref); });
            if (fuera.length > 25) body += '<p class="tp-week-movehint">y ' + (fuera.length - 25) + ' más (se muestran las más parecidas y recientes).</p>';
        }
    } else {
        body += '<button class="tp-week-movebtn" onclick="document.getElementById(\'globalModal\').remove();tpLinkVehicleMenu(' + _ref + ',true)">' +
                '<span class="tp-week-movebtn-day">🔎 Ver también los de otras semanas</span></button>';
    }
    body += '</div>';
    showModal({ title: '🔗 Vincular con una prueba', type: 'info', body: body, buttons: [{ label: 'Cerrar', cls: '' }] });
}

function tpDoLinkVehicle(weekIdx, itemIdx, vehicleId, mover) {
    var m = document.getElementById('globalModal'); if (m) m.remove();
    function hacer() {
        var r = tpLinkVehicleToItem(weekIdx, itemIdx, vehicleId, { move: !!mover });
        if (!r.ok) { showToast(r.reason, 'error'); return; }
        var mv = (r.moved || []).filter(function(x) { return !x.removed; })[0];
        var desde = mv ? ' La fila de ' + (mv.weekDate ? 'la semana del ' + mv.weekDate : 'otra semana') +
                         (mv.day ? ' (' + TP_DAY_LABELS[mv.day] + ')' : '') + ' volvió a pendiente.' : '';
        var _vin = r.vin ? '…' + String(r.vin).slice(-6) : 'el vehículo';
        showToast('Vinculada con ' + _vin +
                  (r.distinta ? ' como sustitución (' + r.fit.diffs.map(function(d) { return d.actual; }).join(' · ') + ').'
                              : (r.released ? ' · liberado.' : ' · aún en curso: se completa al liberarse.')) + desde,
                  r.distinta ? 'warning' : 'success', null, (typeof undoPop === 'function') ? undoPop : null);
        _tpBoardRepaint();
    }
    // Mover un vehículo que acredita una fila PLANEADA la regresa a pendiente: se confirma.
    // Si solo está en una ⚡ no planeada (o en una propuesta muerta), no hay nada que perder.
    var ya = mover ? (function() {
        var n = _tpIdx(weekIdx, itemIdx);
        return n ? tpVehicleLinkIndex(n.item)[vehicleId] : null;
    })() : null;
    if (ya && !(ya.item.unplanned && ya.item.origin === 'cascade')) {
        showConfirm('El vehículo <b>' + (ya.item.linkedVin || vehicleId) + '</b> hoy acredita <b>' +
                    tpConfigShortName(tpConfigByDesc(ya.item.desc) || ya.item) + '</b> en la semana del ' + (ya.weekDate || '—') +
                    (tpItemDay(ya.item) ? ' (' + TP_DAY_LABELS[tpItemDay(ya.item)] + ')' : '') +
                    '.<br><br>Si lo mueves aquí, <b>esa fila vuelve a pendiente</b>. Un vehículo acredita una sola prueba.',
                    hacer, { title: 'Mover el vínculo', type: 'warning', confirmText: 'Mover aquí' });
        return;
    }
    hacer();
}

// ═══════════════════════════════════════════════════════════════════════════════
// [2.27.0] ¿A QUÉ FILA LE TOCABA? — elegir tras liberar, y revisar la semana
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * Tras liberar, cuando la prueba entró como ⚡ no planeada pero hay filas que podrían
 * ser la suya (p. ej. dos variantes posibles). Elegir una MUEVE el crédito (la fila no
 * planeada se quita); cerrar la deja como está — nada se pierde por no contestar.
 */
function tpCreditChoiceOpen(vehicleId) {
    var v = (typeof db === 'object' && db && db.vehicles || []).find(function(x) { return x && x.id == vehicleId; });
    if (!v) return;
    var pick = tpCreditCandidatesFor(v, { ignoreAlta: true });
    if (!pick.candidates.length) return;
    var cfgV = _tpVehicleCfg(v);
    var body = '<div class="tp-week-movebox">' +
        '<p class="tp-week-movehint">Se liberó <strong>' + (v.vin || 'el vehículo') + '</strong> · ' +
        tpConfigShortName(cfgV) + (tpConfigVariantTag(cfgV) ? ' · ' + tpConfigVariantTag(cfgV) : '') +
        (pick.testDay ? ' · probado el ' + TP_DAY_LABELS[pick.testDay] : '') + '.<br>' +
        'Entró a la semana como <strong>⚡ no planeada</strong> porque hay más de una fila que podría ser la suya. ' +
        '¿Cuál cubrió? Se registra como sustitución con sus diferencias.</p>';
    pick.candidates.slice(0, 8).forEach(function(c) {
        var ref = "'" + c.planId + "','" + (c.uid || c.idx) + "'";
        body += '<button class="tp-week-movebtn tp-link-opt tp-link-opt--' + c.fit.level + '" ' +
                'onclick="tpDoLinkVehicle(' + ref + ',' + JSON.stringify(v.id) + ',true)">' +
                '<span class="tp-week-movebtn-day">' + (TP_DAY_LABELS[tpItemDay(c.item)] || 'Sin día') + ' · ' +
                  tpConfigShortName(tpConfigByDesc(c.item.desc) || c.item) +
                  ' <span class="tp-link-opt-fit">' + TP_FIT_LABEL[c.fit.level] + '</span></span>' +
                '<span class="tp-week-movebtn-sub">' + (tpConfigVariantTag(tpConfigByDesc(c.item.desc) || c.item) || '') +
                  (c.declared ? ' · ✋ declarada a mano' : ' · pendiente') + (c.sameDay ? ' · mismo día' : '') + '</span>' +
                (c.fit.diffs.length ? '<span class="tp-link-opt-diff">🔄 ' + tpFitDiffText(c.fit) + '</span>' : '') +
                '</button>';
    });
    body += '<p class="tp-week-movehint">Si ninguna es, ciérralo: queda como no planeada y ya cuenta como hecha.</p></div>';
    showModal({ title: '🔗 ¿A qué fila le tocaba?', type: 'info', body: body, buttons: [{ label: 'Dejar como no planeada', cls: '' }] });
}

/**
 * La revisión de la semana: todas las sugerencias de `tpWeekCreditSuggestions` en una
 * lista, cada una con su "Acreditar" y un "Acreditar todas" con un solo deshacer.
 */
function tpWeekReconcileOpen(weekDate) {
    weekDate = weekDate || tpBoardWeekDate();
    var sug = tpWeekCreditSuggestions(weekDate);
    var body = '<div class="tp-week-movebox">';
    if (!sug.length) {
        body += '<p class="tp-week-movehint">No encontré ninguna prueba liberada con fecha de esta semana que pueda cubrir una fila pendiente o declarada. ' +
                'Si el vehículo es de otra configuración, usa <strong>🔗 Vincular</strong> en la tarjeta y busca en "otras semanas".</p>' +
                '<button class="tp-week-movebtn" onclick="document.getElementById(\'globalModal\').remove();tpRecoverFromCOP15();_tpBoardRepaint();">' +
                '<span class="tp-week-movebtn-day">🔄 Recuperar evidencia de Pruebas</span>' +
                '<span class="tp-week-movebtn-sub">Registra en Probados los liberados que falten (cuentan en la cobertura)</span></button>';
    } else {
        body += '<p class="tp-week-movehint">Pruebas liberadas de esta semana (por su fecha de prueba) y la fila que cada una puede cubrir. ' +
                'Las variantes quedan como <strong>sustitución</strong> con sus diferencias. Revisa y acredita.</p>';
        sug.forEach(function(s) {
            var c = s.cand, v = s.vehicle, cfgV = _tpVehicleCfg(v);
            var ref = "'" + c.planId + "','" + (c.uid || c.idx) + "'";
            var dv = _tpDayKeyOf(_tpVehicleTestDate(v));
            body += '<div class="tp-reconcile-row tp-link-opt--' + c.fit.level + '">' +
                    '<div class="tp-reconcile-veh">✅ <strong>' + (v.vin || v.id) + '</strong> · ' + tpConfigShortName(cfgV) +
                      (tpConfigVariantTag(cfgV) ? ' · ' + tpConfigVariantTag(cfgV) : '') + (dv ? ' · probado ' + TP_DAY_LABELS[dv] : '') +
                      '<span class="tp-reconcile-why">' + _tpSuggestReasonText(s) + '</span></div>' +
                    '<div class="tp-reconcile-arrow">→ ' + (TP_DAY_LABELS[tpItemDay(c.item)] || 'Sin día') + ' · ' +
                      tpConfigShortName(tpConfigByDesc(c.item.desc) || c.item) + ' · ' +
                      (tpConfigVariantTag(tpConfigByDesc(c.item.desc) || c.item) || '') +
                      (c.declared ? ' · ✋ declarada' : ' · pendiente') +
                      ' <span class="tp-link-opt-fit">' + TP_FIT_LABEL[c.fit.level] + '</span></div>' +
                    (c.fit.diffs.length ? '<div class="tp-link-opt-diff">🔄 ' + tpFitDiffText(c.fit) + '</div>' : '') +
                    '<button class="tp-btn tp-btn-primary tp-reconcile-go" onclick="tpWeekReconcileApply(\'' + weekDate + '\',' + ref + ',' + JSON.stringify(v.id) + ')">Acreditar</button>' +
                    '</div>';
        });
    }
    body += '</div>';
    var botones = [{ label: 'Cerrar', cls: '' }];
    if (sug.length > 1) botones.unshift({ label: 'Acreditar las ' + sug.length, cls: 'btn-primary',
                                          onclick: function() { tpWeekReconcileApplyAll(weekDate); } });
    showModal({ title: '🔗 Revisar vínculos de la semana', type: 'info', body: body, buttons: botones });
}

function tpWeekReconcileApply(weekDate, planId, uid, vehicleId) {
    var m = document.getElementById('globalModal'); if (m) m.remove();
    var r = tpLinkVehicleToItem(planId, uid, vehicleId, { move: true, via: 'revision' });
    if (!r.ok) { showToast(r.reason, 'error'); return; }
    showToast('Acreditada con …' + String(r.vin || '').slice(-6) + (r.distinta ? ' como sustitución (' + r.fit.diffs.map(function(d) { return d.actual; }).join(' · ') + ')' : ''),
              'success', null, (typeof undoPop === 'function') ? undoPop : null);
    _tpBoardRepaint();
    if (tpWeekCreditSuggestions(weekDate).length) tpWeekReconcileOpen(weekDate);
}

function tpWeekReconcileApplyAll(weekDate) {
    var m = document.getElementById('globalModal'); if (m) m.remove();
    var sug = tpWeekCreditSuggestions(weekDate);
    if (!sug.length) return;
    if (typeof undoPush === 'function') undoPush('testplan', 'Acreditar las pruebas de la semana');
    var ok = 0;
    sug.forEach(function(s) {
        var r = tpLinkVehicleToItem(s.cand.planId, s.cand.uid || s.cand.idx, s.vehicle.id, { move: true, via: 'revision', noUndo: true });
        if (r.ok) ok++;
    });
    showToast(ok + ' prueba' + (ok === 1 ? '' : 's') + ' acreditada' + (ok === 1 ? '' : 's') + ' a su fila.', 'success',
              null, (typeof undoPop === 'function') ? undoPop : null);
    _tpBoardRepaint();
}

function tpDoSwapItem(weekIdx, itemIdx, desc) {
    var m = document.getElementById('globalModal'); if (m) m.remove();
    var r = tpSwapItemConfig(weekIdx, itemIdx, desc);
    if (!r.ok) { showToast(r.reason, 'error'); return; }
    showToast((r.breaksCore ? '⚠️ Sustituida por una NO equivalente: ' : 'Sustituida: ') +
              r.diffs.map(function(d) { return d.label + ' ' + d.planned + ' → ' + d.actual; }).join(', ') +
              (r.testDay ? ' · se prueba ' + TP_DAY_LABELS[r.testDay] : ' · quedó sin día'),
              r.breaksCore ? 'warning' : 'success', null, (typeof undoPop === 'function') ? undoPop : null);
    _tpBoardRepaint();
}

// ═══ PRODUCTION TAB ═══
function tpRenderProduction(el) {
    const plan = tpState.planData;
    const hasData = plan.length > 0;

    el.innerHTML = `
    <div class="tp-card">
        <div class="tp-card-title" data-help="tp-csvimport-help">
            <span>📥 Importar Plan de Producción (CSV)</span>
            ${tpState.planImportDate ? `<span style="font-size: var(--fs-xs);color:var(--tp-dim);">Última importación: ${new Date(tpState.planImportDate).toLocaleDateString('es-MX')}</span>` : ''}
        </div>
        <p style="font-size: var(--fs-sm);color:var(--tp-dim);margin-bottom: var(--space-md);">Carga el CSV con columnas: codigo_config, codigo_config_text, Modelo, ... , count_hist, Feb-26, Mar-26, ..., Total_Calc</p>
        <div style="display:flex;gap: var(--space-md);align-items:center;">
            <input type="file" accept=".csv" id="tp-csv-file" style="font-size:12px;color:var(--tp-text);">
            <button class="tp-btn tp-btn-primary" onclick="tpHandleCSVUpload()">📤 Importar CSV</button>
            ${hasData ? `<span style="font-size: var(--fs-sm);color:var(--tp-green);">✅ ${plan.length} configs cargadas</span>` : ''}
        </div>
    </div>

    ${hasData ? `
    <div class="tp-card">
        <div class="tp-card-title" style="display:flex;justify-content:space-between;align-items:center;">
            <span>📈 Producción Mensual Planeada</span>
            <button class="tp-btn tp-btn-ghost" onclick="window._tpProdChartCfg=!window._tpProdChartCfg;tpRender();" style="font-size: var(--fs-sm);">⚙️</button>
        </div>
        ${window._tpProdChartCfg ? `
        <div style="padding: var(--space-md);background:var(--tp-bg);border:1px solid var(--tp-border);border-radius: var(--radius-xl);margin-bottom: var(--space-md);">
            <div style="display:flex;gap: var(--space-md);flex-wrap:wrap;align-items:flex-end;">
                <div>
                    <label style="font-size: var(--fs-xs);color:var(--tp-dim);display:block;margin-bottom: var(--space-2xs);">Altura grafica (px)</label>
                    <input type="number" class="tp-select" style="width:70px;font-size: var(--fs-base);" value="${window._tpProdChartH || 140}" min="80" max="400" onchange="window._tpProdChartH=parseInt(this.value);tpRender();">
                </div>
                <div>
                    <label style="font-size: var(--fs-xs);color:var(--tp-dim);display:block;margin-bottom: var(--space-2xs);">Y max (0=auto)</label>
                    <input type="number" class="tp-select" style="width:80px;font-size: var(--fs-base);" value="${window._tpProdYMax || 0}" min="0" onchange="window._tpProdYMax=parseInt(this.value);tpRender();">
                </div>
                <div>
                    <label style="font-size: var(--fs-xs);color:var(--tp-dim);display:block;margin-bottom: var(--space-2xs);">Tipo</label>
                    <select class="tp-select" style="font-size: var(--fs-base);" onchange="window._tpProdChartType=this.value;tpRender();">
                        <option value="bar" ${(window._tpProdChartType||'bar')==='bar'?'selected':''}>Barras</option>
                        <option value="hbar" ${window._tpProdChartType==='hbar'?'selected':''}>Horizontal</option>
                    </select>
                </div>
                <div>
                    <label style="font-size: var(--fs-xs);color:var(--tp-dim);display:block;margin-bottom: var(--space-2xs);">Agrupar por</label>
                    <select class="tp-select" style="font-size: var(--fs-base);" onchange="window._tpProdGroupBy=this.value;tpRender();">
                        <option value="month" ${(window._tpProdGroupBy||'month')==='month'?'selected':''}>Mes</option>
                        <option value="region" ${window._tpProdGroupBy==='region'?'selected':''}>Region</option>
                        <option value="model" ${window._tpProdGroupBy==='model'?'selected':''}>Modelo</option>
                    </select>
                </div>
            </div>
        </div>` : ''}
        ${(() => {
            const chartH = window._tpProdChartH || 140;
            const groupBy = window._tpProdGroupBy || 'month';
            const chartType = window._tpProdChartType || 'bar';

            if (groupBy === 'month') {
                const totals = tpMonths().map((m,i) => plan.reduce((s,c) => s + c.m[i], 0));
                const maxT = window._tpProdYMax > 0 ? window._tpProdYMax : Math.max(...totals, 1);
                if (chartType === 'hbar') {
                    return `<div style="display:flex;flex-direction:column;gap: var(--space-2xs);">
                        ${tpMonths().map((m,i) => `<div style="display:flex;align-items:center;gap: var(--space-sm);">
                            <div style="width:45px;font-size: var(--fs-xs);color:var(--tp-dim);text-align:right;">${m}</div>
                            <div style="flex:1;height:16px;background:var(--tp-border);border-radius: var(--radius-md);overflow:hidden;">
                                <div style="height:100%;width:${Math.min(100,(totals[i]/maxT)*100)}%;background:var(--tp-blue);border-radius: var(--radius-md);"></div>
                            </div>
                            <div style="width:50px;font-size: var(--fs-sm);font-weight:700;color:var(--tp-text);">${totals[i].toLocaleString()}</div>
                        </div>`).join('')}
                    </div>`;
                }
                return `<div style="overflow-x:auto;"><div class="tp-chart-bar" style="height:${chartH}px;min-width:${tpMonths().length*46}px;">
                    ${tpMonths().map((m,i) => `
                        <div class="tp-chart-col">
                            <div class="tp-chart-value">${totals[i].toLocaleString()}</div>
                            <div class="tp-chart-group">
                                <div class="tp-chart-fill" style="height:${Math.min(100,(totals[i]/maxT)*100)}%;background:var(--tp-blue);"></div>
                            </div>
                            <div class="tp-chart-label">${m}</div>
                        </div>
                    `).join('')}
                </div></div>`;
            }
            // Group by region or model
            const gMap = {};
            plan.forEach(c => {
                const k = groupBy === 'region' ? (c.rgn||'?') : (c.mod||'?');
                gMap[k] = (gMap[k]||0) + c.total;
            });
            let gData = Object.entries(gMap).sort((a,b) => b[1]-a[1]);
            if (gData.length > 12) gData = gData.slice(0,12);
            const maxG = window._tpProdYMax > 0 ? window._tpProdYMax : Math.max(...gData.map(g => g[1]), 1);
            if (chartType === 'hbar') {
                return `<div style="display:flex;flex-direction:column;gap: var(--space-2xs);">
                    ${gData.map(([k,v]) => `<div style="display:flex;align-items:center;gap: var(--space-sm);">
                        <div style="width:70px;font-size: var(--fs-xs);color:var(--tp-dim);text-align:right;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${k}</div>
                        <div style="flex:1;height:16px;background:var(--tp-border);border-radius: var(--radius-md);overflow:hidden;">
                            <div style="height:100%;width:${Math.min(100,(v/maxG)*100)}%;background:var(--tp-blue);border-radius: var(--radius-md);"></div>
                        </div>
                        <div style="width:55px;font-size: var(--fs-sm);font-weight:700;color:var(--tp-text);">${v.toLocaleString()}</div>
                    </div>`).join('')}
                </div>`;
            }
            return `<div class="tp-chart-bar" style="height:${chartH}px;">
                ${gData.map(([k,v]) => `
                    <div class="tp-chart-col">
                        <div class="tp-chart-value">${v.toLocaleString()}</div>
                        <div class="tp-chart-group">
                            <div class="tp-chart-fill" style="height:${Math.min(100,(v/maxG)*100)}%;background:var(--tp-blue);"></div>
                        </div>
                        <div class="tp-chart-label">${k.length>6?k.slice(0,5)+'..':k}</div>
                    </div>
                `).join('')}
            </div>`;
        })()}
    </div>

    <div class="tp-card">
        <div class="tp-card-title"><span>📋 Detalle (${plan.length} configs)</span>
            <span style="font-size: var(--fs-xs);color:var(--tp-dim);font-weight:400;">${tpMonths().length} mes(es) cargados: ${tpMonths()[0]} — ${tpMonths()[tpMonths().length-1]}</span>
        </div>
        <div style="max-height:400px;overflow:auto;">
            <table class="u-cards tp-table">
                <thead><tr>
                    <th>Configuración</th><th>Modelo</th><th>MY</th><th>Norma</th><th>Región</th><th>Motor</th><th>Trans.</th><th>Carrocería</th>
                    <th style="text-align:right">Hist</th>
                    ${tpMonths().map(m => `<th style="text-align:right">${m}</th>`).join('')}
                    <th style="text-align:right" title="Total anual (columna Total_Calc del CSV) — puede no coincidir con la suma de los meses visibles si el CSV trae el total sin desglose mensual">Total</th>
                </tr></thead>
                <tbody>
                    ${plan.sort((a,b)=>b.total-a.total).slice(0,100).map(c => {
                        const mSum = (c.m || []).reduce((s,v) => s + (v||0), 0);
                        const mismatch = c.total !== mSum;
                        const totalTitle = mismatch ? `Total_Calc del CSV = ${c.total.toLocaleString()}; los meses visibles suman ${mSum.toLocaleString()}` : '';
                        return `
                        <tr>
                            <td style="font-size: var(--fs-xs);color:var(--tp-amber);max-width:160px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${c.desc}">${c.desc}</td>
                            <td>${c.mod}</td><td style="color:var(--tp-dim)">${c.my}</td>
                            <td style="font-size: var(--fs-xs)">${c.reg}</td><td>${c.rgn}</td>
                            <td style="font-size: var(--fs-xs)">${c.eng}</td><td>${c.tx}</td><td>${c.body}</td>
                            <td style="text-align:right;font-family:monospace;color:var(--tp-dim)">${c.hist.toLocaleString()}</td>
                            ${c.m.map(v => `<td style="text-align:right;font-family:monospace;color:${v===0?'var(--tp-dim)':'var(--tp-text)'}">${v>0?v.toLocaleString():'—'}</td>`).join('')}
                            <td style="text-align:right;font-weight:700;font-family:monospace;color:var(--tp-amber);${mismatch?'cursor:help;':''}" ${mismatch?`title="${totalTitle}"`:''}>${c.total.toLocaleString()}${mismatch ? ' ⚠' : ''}</td>
                        </tr>
                    `;}).join('')}
                </tbody>
            </table>
            ${plan.length > 100 ? `<div style="padding: var(--space-sm);text-align:center;color:var(--tp-dim);font-size: var(--fs-xs);">Mostrando 100 de ${plan.length}</div>` : ''}
        </div>
    </div>
    ` : `
    <div class="tp-card" style="text-align:center;padding: var(--space-3xl);">
        <div style="font-size:40px;margin-bottom: var(--space-md);">📊</div>
        <p style="color:var(--tp-dim);">No hay plan cargado. Importa tu CSV usando el botón de arriba.</p>
    </div>
    `}
    `;
}

function tpHandleCSVUpload() {
    const fileInput = document.getElementById('tp-csv-file');
    if (!fileInput.files[0]) { showToast('Selecciona un archivo CSV', 'warning'); return; }
    const reader = new FileReader();
    reader.onload = function(e) { tpImportPlanCSV(e.target.result); };
    reader.readAsText(fileInput.files[0]);
}



// ╔══════════════════════════════════════════════════════════════════════╗
// ║  [M18] ALERT CENTER                                                 ║
// ╚══════════════════════════════════════════════════════════════════════╝

function tpGenerateAlerts() {
    if (tpState.planData.length === 0) return [];
    const alerts = [];
    const analysis = tpGetAnalysis();

    // 1. High-volume configs never tested
    const neverTestedHigh = analysis.filter(a => a.testedN === 0 && a.total > 1000).sort((a,b) => b.total - a.total);
    if (neverTestedHigh.length > 0) {
        alerts.push({ type:'critical', icon:'🚨', msg:`${neverTestedHigh.length} configs con >1,000 uds planeadas nunca probadas. Mayor: ${neverTestedHigh[0].mod} ${neverTestedHigh[0].rgn} (${neverTestedHigh[0].total.toLocaleString()} uds)` });
    }

    // 2. Weekly plan progress
    const wplans = tpState.weeklyPlans || [];
    if (wplans.length > 0) {
        const lastPlan = wplans[wplans.length - 1];
        const total = lastPlan.items.length;
        const done = lastPlan.items.filter(i => i.completed).length;
        const pct = total > 0 ? Math.round((done/total)*100) : 0;
        if (pct < 100 && total > 0) {
            alerts.push({ type: pct < 30 ? 'critical' : 'warning', icon:'📅', msg:`Plan semana ${wplans.length}: ${done}/${total} completadas (${pct}%). Faltan ${total-done} pruebas.` });
        }
        const pending = lastPlan.items.filter(i => !i.completed).length;
        if (pending > 0) {
            alerts.push({ type:'info', icon:'📌', msg:`Semana actual: ${pending} pruebas pendientes.` });
        }
    }

    // 3. Regions with 0% coverage
    const regionMap = {};
    analysis.forEach(a => {
        if (!regionMap[a.rgn]) regionMap[a.rgn] = {tested:0, total:0};
        regionMap[a.rgn].tested += a.testedN;
        regionMap[a.rgn].total += a.required;
    });
    Object.entries(regionMap).forEach(([rgn, d]) => {
        if (d.tested === 0 && d.total > 5) {
            alerts.push({ type:'warning', icon:'🌍', msg:`Región ${rgn}: 0 pruebas de ${d.total} requeridas.` });
        }
    });

    // 4. New model year configs (27 MODEL) with no history
    const newConfigs = analysis.filter(a => a.my === '27 MODEL' && a.hist === 0 && a.total > 0);
    if (newConfigs.length > 0) {
        alerts.push({ type:'info', icon:'🆕', msg:`${newConfigs.length} configs de 27 MODEL sin historial previo — considerar priorizar.` });
    }

    // 5. Overall coverage
    const okPct = analysis.length > 0 ? Math.round((analysis.filter(a=>a.status==='ok').length / analysis.length)*100) : 0;
    if (okPct < 20) {
        alerts.push({ type:'critical', icon:'📊', msg:`Cobertura general: solo ${okPct}% de configs cumplidas.` });
    } else if (okPct < 50) {
        alerts.push({ type:'warning', icon:'📊', msg:`Cobertura general: ${okPct}% de configs cumplidas.` });
    }

    return alerts;
}

function tpRenderAlertsBanner() {
    const alerts = tpGenerateAlerts();
    if (alerts.length === 0) return '';
    const typeColor = { critical:'var(--tp-red)', warning:'var(--tp-amber)', info:'var(--tp-blue)' };
    return `
    <div class="tp-card" style="padding: var(--space-md) var(--space-lg);border-color:${typeColor[alerts[0].type]};">
        <div class="tp-card-title" style="margin-bottom: var(--space-sm);"><span>🔎 Qué revisar en el plan</span></div>
        ${alerts.slice(0,6).map(a => `
            <div style="display:flex;align-items:flex-start;gap: var(--space-sm);padding:5px 0;border-bottom:1px solid var(--tp-border)15;">
                <span style="font-size:14px;flex-shrink:0;">${a.icon}</span>
                <span style="font-size: var(--fs-sm);color:${typeColor[a.type]};">${a.msg}</span>
            </div>
        `).join('')}
    </div>`;
}



// ╔══════════════════════════════════════════════════════════════════════╗
// ║  [M19] FAMILIES / RISK ANALYSIS                                     ║
// ╚══════════════════════════════════════════════════════════════════════╝

function tpBuildFamilies() {
    var h = _tpGetPlanHash();
    if (_tpCache.planHash === h && _tpCache.families !== null) return _tpCache.families;
    _tpCache.planHash = h;
    var _hqSum = tpCopReqSummary();   // [3.13.0] null con el modo apagado
    // [v20.8] Un pull de sync desde un dispositivo sin actualizar puede reintroducir
    // claves de 7 segmentos en overrides/soak — la migración es idempotente y barata.
    try { _tpMigrateFamilyKeysBody(); } catch (e) {}
    const families = {};
    // [3.30.0] El rin no separa pruebas: REQ y probadas por configuración sin rin.
    const _TG = tpTireGroupsCompute(tpState.planData, _tpTireCounts(tpState.testedList), tpReqRuleFor);
    tpState.planData.forEach(cfg => {
        const key = tpFamilyKeyForCfg(cfg); // [v20.8] única definición — incluye carrocería
        if (!families[key]) {
            families[key] = { key, mod:cfg.mod, eng:cfg.eng, tx:cfg.tx, my:cfg.my, reg:cfg.reg, rgns:new Set(), drvs:new Set(), bodies:new Set(), ep:cfg.ep||'', engpkg:cfg.engpkg||'', configs:[], totalVol:0, totalHist:0, activeVol:0, testedConfigs:0, totalTested:0, totalRequired:0, configRequiredSum:0, pausedCount:0, dormantCount:0, _rateItems:[], reqVol:0, uncountedVol:0, noRuleCount:0 };
        }
        // [2.36.0] Cuenta solo lo que tiene regla en Plan → Reglas y no está fuera del conteo.
        const rule = tpReqRuleFor(cfg);
        if (!cfg.paused) {
            if (rule.ratio > 0) {
                families[key]._rateItems.push({ vol: cfg.total + cfg.hist, ratio: rule.ratio, per: rule.per, label: rule.label });
                families[key].reqVol += cfg.total + cfg.hist;
            } else {
                families[key].uncountedVol += cfg.total + cfg.hist;
                if (rule._matchType === 'sin-regla') families[key].noRuleCount++;
            }
        }
        // [v23.1] Contra el REQ solo cuentan los propósitos que acreditan (OBD2 no).
        const vins = tpTestedForConfig(cfg.desc);
        const n = vins.length;
        const _g = _TG.groups[_TG.byDesc[cfg.desc]];
        const _isRep = _g.rep === cfg.desc;
        const req = _isRep ? _g.req : 0; // v16.2: pausada no exige · [3.30.0] el REQ lo lleva la `rep` del rin
        const _cfgRow = { ...cfg, testedN:n, required:req, deficit:Math.max(0,req-_g.n), vins, reqTested:_g.n, groupReq:_g.req };
        if (_g.members.length > 1 && !_isRep) _cfgRow.tireOf = _g.rep;
        families[key].configs.push(_cfgRow);
        // v15.8: fecha del ensayo más reciente de la familia (ISO 'YYYY-MM-DD' → max lexicográfico)
        vins.forEach(v => { if (v.date && v.date > (families[key].lastTestDate || '')) families[key].lastTestDate = v.date; });
        families[key].bodies.add(cfg.body||'');
        families[key].drvs.add(cfg.drv||'');
        families[key].rgns.add(cfg.rgn||'');
        families[key].totalVol += cfg.total;
        families[key].totalHist += cfg.hist;
        // v20.9: el volumen que cuenta para el REQ de la familia excluye las pausadas
        // (misma regla que el REQ por config: pausada = no exige).
        if (!cfg.paused) families[key].activeVol += (cfg.total + cfg.hist);
        families[key].configRequiredSum += req;   // suma por config — la usa el planificador
        families[key].totalTested += n;
        if (n > 0) families[key].testedConfigs++;
        if (cfg.paused) families[key].pausedCount++;
        else if (typeof tpIsDormant === 'function' && tpIsDormant(cfg)) families[key].dormantCount++;
    });

    // maxVol izado fuera del loop: recomputarlo por familia era O(familias²)
    const maxVol = Math.max(...Object.values(families).map(x => x.totalVol + x.totalHist), 1);
    Object.values(families).forEach(f => {
        f.bodies = [...f.bodies].filter(Boolean).sort();
        f.drvs  = [...f.drvs].filter(Boolean).sort();
        f.rgns  = [...f.rgns].filter(Boolean).sort();
        f.configCount = f.configs.length;
        // v20.9: el REQ de la familia sale de SU volumen, no de sumar el REQ de cada
        // variante — la norma muestrea la familia, no la variante. [2.36.0] Con la tasa
        // de la regla de su norma (Plan → Reglas), no con lotes fijos.
        f.rate = tpFamilyRate(f._rateItems);
        delete f._rateItems;
        // [2.36.0] Solo el volumen de las configuraciones que cuentan (con regla, familia dentro).
        f.totalRequired = tpFamilyRequired(f.reqVol, f.rate);
        f.reqExcluded = tpFamilyReqExcluded(f.key);
        f.reqStatus = f.reqExcluded ? 'excluida'
                    : f.rate.none ? 'sin-regla'
                    : f.noRuleCount > 0 ? 'parcial' : 'cuenta';
        // [3.13.0] Familia de corporativo: el Plan la pide por año calendario (se declara).
        if (_hqSum && typeof copYearKeyOf === 'function') {
            var _hqE = _hqSum.byKey[copYearKeyOf(f.key, _hqSum.year)];
            if (_hqE) f.copYear = { year: _hqSum.year, label: _hqE.label, rule: _hqE.rule, req: _hqE.req, done: _hqE.done,
                                    inFlight: _hqE.inFlight, declared: _hqE.declared, pending: _hqE.pending, excluded: _hqE.excluded };
        }
        f.coverage = f.totalRequired > 0 ? Math.min(1, f.totalTested / f.totalRequired) : 1;
        f.configCoverage = f.configCount > 0 ? f.testedConfigs / f.configCount : 1;
        f.deficit = Math.max(0, f.totalRequired - f.totalTested);
        f.riskScore = ((1 - f.coverage) * 60) + (((f.totalVol + f.totalHist) / maxVol) * 30) + ((1 - f.configCoverage) * 10);
        f.riskLevel = f.riskScore > 60 ? 'high' : f.riskScore > 30 ? 'medium' : 'low';
        // v15.8: días desde la última prueba (T12:00 evita corrimiento de zona horaria)
        f.daysSinceTest = f.lastTestDate ? Math.floor((Date.now() - new Date(f.lastTestDate + 'T12:00:00').getTime()) / 86400000) : null;

        // Override manual (criticidad + deadline por familia)
        var _ov = (tpState.familyOverrides || {})[f.key] || {};
        // [3.26.0] La importancia de la familia es su nivel en la tabla de prioridad (0–10):
        // ⚑ crítico = 10, ▲ alto = 8 o 9. Una sola fuente, la que suma al score.
        var _sk = (f.configs && f.configs[0]) ? tpScoreFamKey(f.configs[0]) : f.key;
        f.scoreKey = _sk;
        f.scoreLevel = tpScoreFamilyLevel(_sk, f.key);
        f.criticality = f.scoreLevel >= 10 ? 'critical' : f.scoreLevel >= 8 ? 'high' : 'normal';
        f.familyDeadline = _ov.deadline || ''; // deadline propio de la familia (para el input de familia)

        // Deadline particular por variante (configuración)
        var _cov = tpState.configOverrides || {};
        var _dlDays = function(d) { return d ? Math.ceil((new Date(d + 'T12:00:00') - Date.now()) / 86400000) : null; };
        f.configs.forEach(function(c) {
            var co = _cov[c.desc];
            c.overrideDeadline = (co && co.deadline) || '';
            c.daysToDeadline = _dlDays(c.overrideDeadline);
        });

        // Deadline efectivo de la familia = el más próximo entre el propio y los de sus variantes
        var _allDl = [];
        if (f.familyDeadline) _allDl.push(f.familyDeadline);
        f.configs.forEach(function(c) { if (c.overrideDeadline) _allDl.push(c.overrideDeadline); });
        _allDl.sort(function(a, b) { return String(a).localeCompare(String(b)); });
        f.overrideDeadline = _allDl[0] || '';
        f.daysToDeadline = _dlDays(f.overrideDeadline);
        f.deadlineFromVariant = !!(f.overrideDeadline && f.overrideDeadline !== f.familyDeadline);

        // [V7-A3] Gas/fuel availability indicator
        f.resourceStatus = 'green'; // 🟢 default
        if (typeof invState !== 'undefined' && invState.gases) {
            var inUse = invState.gases.filter(function(g) { return g.status === 'In use'; });
            var lowGas = inUse.filter(function(g) {
                if (!g.readings || g.readings.length === 0) return false;
                var lastPsi = g.readings[g.readings.length - 1].psi;
                var maxPsi = g.initialPsi || 2200;
                return (lastPsi / maxPsi) < 0.25;
            });
            var emptyGas = inUse.filter(function(g) {
                if (!g.readings || g.readings.length === 0) return true;
                return g.readings[g.readings.length - 1].psi <= 0;
            });
            if (emptyGas.length > 0) f.resourceStatus = 'red';
            else if (lowGas.length > 0) f.resourceStatus = 'yellow';
            // Check if enough tests remain based on PSI
            var testsRemaining = f.deficit;
            if (testsRemaining > 0 && lowGas.length > 0) f.resourceStatus = 'yellow';
            if (testsRemaining > 0 && emptyGas.length > 0) f.resourceStatus = 'red';
        }

        // Representative coverage: highest-volume config is the "representative"
        f.configs.sort(function(a, b) { return (b.total + b.hist) - (a.total + a.hist); });
        var rep = f.configs[0];
        f.representative = rep;
        f.repTested = rep.testedN > 0;
        f.configs.forEach(function(c) {
            c.isRepresentative = (c === rep);
            c.coveredByRep = (!c.isRepresentative && c.testedN === 0 && f.repTested);
        });
        f.auditCoverage = f.repTested ? Math.max(f.coverage, 0.85) : f.coverage;
        f.auditRiskScore = ((1 - f.auditCoverage) * 60) + (((f.totalVol + f.totalHist) / Math.max(...Object.values(families).map(function(x) { return x.totalVol + x.totalHist; }), 1)) * 30) + ((1 - f.configCoverage) * 10);
        f.auditRiskLevel = f.auditRiskScore > 60 ? 'high' : f.auditRiskScore > 30 ? 'medium' : 'low';
    });

    // ==================================================================
    // [AUDIT-EXT] Continuidad MY + Equivalencia cruzada entre familias
    // ==================================================================
    var famArr = Object.values(families);
    var continuityMap = (tpState && tpState.myContinuity) || {};

    // Pass 1: continuity coverage per config (same family, previous MY)
    famArr.forEach(function(f) {
        f.continuityCoveredCount = 0;
        f.configs.forEach(function(c) {
            c.coveredByContinuity = null;
            if (c.testedN > 0) return;
            var cont = continuityMap[c.desc];
            if (!cont || !cont.prevConfigDesc) return;
            var prevTests = tpTestedForConfig(cont.prevConfigDesc);
            if (prevTests.length === 0) return;
            c.coveredByContinuity = {
                prevMy: cont.prevMy || '',
                prevConfigDesc: cont.prevConfigDesc,
                prevTestDate: prevTests[0].date || '',
                prevTestVin: _tpExtractVin(prevTests[0].note || ''),
                note: cont.note || ''
            };
            f.continuityCoveredCount++;
        });
    });

    // Pass 2: Auto-continuidad MY — si un MY anterior del mismo powertrain tiene pruebas,
    // marcar automáticamente las configs no probadas como cubiertas por continuidad.
    function _myNum(s) { var n = parseInt(s); return isNaN(n) ? 0 : n; }
    famArr.forEach(function(f) {
        f.coveredByEquivalent = null; // No longer used but kept for UI compatibility
        if (f.continuityCoveredCount === f.configCount) return;
        // Find closest previous MY sibling (same powertrain + regulation)
        var prevSiblings = famArr.filter(function(g) {
            if (g === f) return false;
            if (g.mod !== f.mod || g.eng !== f.eng || g.tx !== f.tx) return false;
            if (g.reg !== f.reg || g.ep !== f.ep || g.engpkg !== f.engpkg) return false;
            return _myNum(g.my) < _myNum(f.my) && g.totalTested > 0;
        });
        if (prevSiblings.length === 0) return;
        prevSiblings.sort(function(a, b) { return _myNum(b.my) - _myNum(a.my); });
        var prevFam = prevSiblings[0];
        var testedInPrev = prevFam.configs.filter(function(pc) { return pc.testedN > 0; });
        if (testedInPrev.length === 0) return;
        f.configs.forEach(function(c) {
            if (c.testedN > 0 || c.coveredByContinuity) return;
            // Best match: same tire → same body+drv → any tested config in prev family
            var match = testedInPrev.find(function(pc) { return pc.tire === c.tire; })
                     || testedInPrev.find(function(pc) { return pc.body === c.body && pc.drv === c.drv; })
                     || testedInPrev[0];
            c.coveredByContinuity = {
                prevMy: prevFam.my,
                prevConfigDesc: match.desc,
                prevTestDate: match.vins.length > 0 ? (match.vins[0].date || '') : '',
                prevTestVin: match.vins.length > 0 ? _tpExtractVin(match.vins[0].note || '') : '',
                note: 'Auto-detectado: mismo powertrain en ' + prevFam.my,
                auto: true
            };
            f.continuityCoveredCount++;
        });
    });

    // Pass 3: recompute auditCoverage/auditRiskLevel with new signals
    var maxVol2 = Math.max.apply(null, famArr.map(function(x) { return x.totalVol + x.totalHist; }).concat([1]));
    famArr.forEach(function(f) {
        var base = f.auditCoverage != null ? f.auditCoverage : f.coverage;
        if (f.continuityCoveredCount > 0 && f.configCount > 0) {
            var effectiveCfgs = f.testedConfigs + f.continuityCoveredCount;
            base = Math.max(base, effectiveCfgs / f.configCount);
        }
        f.auditCoverage = base;
        f.auditRiskScore = ((1 - f.auditCoverage) * 60) + (((f.totalVol + f.totalHist) / maxVol2) * 30) + ((1 - f.configCoverage) * 10);
        f.auditRiskLevel = f.auditRiskScore > 60 ? 'high' : f.auditRiskScore > 30 ? 'medium' : 'low';

        // Coverage category for audit card (E) / heatmap (F)
        if (f.totalTested > 0 && f.coverage >= 1) f.auditCoverageKind = 'direct';
        else if (f.totalTested > 0) f.auditCoverageKind = 'partial';
        else if (f.continuityCoveredCount > 0 && f.continuityCoveredCount === f.configCount) f.auditCoverageKind = 'continuity';
        else if (f.coveredByEquivalent) f.auditCoverageKind = 'equivalent';
        else f.auditCoverageKind = 'none';
    });

    _tpCache.families = famArr;
    return _tpCache.families;
}

// ═══════════════════════════════════════════════════════════════════════════════
// [v20.5] AVANCE SEMANAL POR FAMILIA — el Gantt de Panorama (CoP) lo consume
// ═══════════════════════════════════════════════════════════════════════════════
//
// LA definición de "qué semanas del plan tocan a esta familia". Recorre
// `tpState.weeklyPlans` (vivo: incluye semanas pasadas YA aceptadas — se quedan ahí,
// nunca se mudan a otro lado — y semanas futuras propuestas), resuelve cada item a
// su config completa vía `tpState.planData` (mismo patrón que `tpWeekBoardRows`,
// porque un item de un plan viejo solo trae `desc` + un puñado de campos, no la
// config completa) y agrupa por `tpFamilyKeyForCfg`. No inventa fechas ni required:
// el llamador ya tiene `totalRequired` de `tpBuildFamilies()`/`copPortfolioRows()`.
//
/**
 * @param {string} familyKey - misma clave que tpFamilyKeyForCfg()/copFamilies() usan.
 * @returns {Array<{weekDate, done, verified, declared, planned, items}>} una fila por
 *   semana con actividad (con items o planeada) para esa familia, ordenadas por fecha.
 *   `done` = items marcados completed (verified+declared); `planned` = items de esa
 *   semana aún sin completar (pronóstico, no promesa: puede moverse o sustituirse).
 */
function tpFamilyWeeklyProgress(familyKey) {
    if (!familyKey || typeof tpFamilyKeyForCfg !== 'function') return [];
    var planData = tpState.planData || [];
    var cfgByDesc = {};
    planData.forEach(function(c) { cfgByDesc[c.desc] = c; });

    // [v20.10] UNA fila por SEMANA, no por plan. Generar deja un plan nuevo cada vez, así
    // que una misma semana suele tener el aceptado + varias propuestas viejas; contarlos
    // todos sumaba la misma semana varias veces e inflaba el total ("+7 programado" con 2
    // en la columna). El plan VIGENTE de una semana es:
    //   · el aceptado, si lo hay (es el compromiso; si hubiera más de uno, se suman —
    //     es raro pero legítimo cuando se parte el plan de una semana en dos);
    //   · si no, la propuesta MÁS RECIENTE, marcada `proposal:true` para que la UI pueda
    //     distinguirla. Los borradores anteriores se descartan.
    // v23: el criterio de "plan vigente" salió de aquí a `tpWeekPlanFor`, que ahora es
    // LA definición y la comparten el tablero, HOY, las alertas y esta vista. Era la
    // única implementación correcta del repo y estaba encerrada en esta función.
    var semanas = [];
    (tpState.weeklyPlans || []).forEach(function(p) {
        if (p && p.weekDate && semanas.indexOf(p.weekDate) === -1) semanas.push(p.weekDate);
    });

    var rows = semanas.map(function(weekDate) {
        var v = tpWeekPlanFor(weekDate);
        if (!v) return null;
        // `plans` trae TODOS los aceptados a propósito: una semana partida en dos planes
        // aceptados es un caso legítimo. Con propuesta, es una sola.
        var vigentes = v.plans;
        var esPropuesta = v.proposal;

        var done = 0, verified = 0, declared = 0, planned = 0, items = [];
        vigentes.forEach(function(plan) {
            (plan.items || []).forEach(function(item) {
                var cfg = cfgByDesc[item.desc] || item;
                if (tpFamilyKeyForCfg(cfg) !== familyKey) return;
                if (item.completed) {
                    done++;
                    if (item.declared) declared++; else verified++;
                } else {
                    planned++;
                }
                items.push({ desc: item.desc, testDay: item.testDay || null, completed: !!item.completed, declared: !!item.declared });
            });
        });
        if (!items.length) return null;
        return { weekDate: weekDate,
                 planId: v.planId,
                 proposal: esPropuesta, plans: vigentes.length,
                 done: done, verified: verified, declared: declared, planned: planned, items: items };
    }).filter(Boolean);

    rows.sort(function(a, b) { return (a.weekDate || '').localeCompare(b.weekDate || ''); });
    return rows;
}

/**
 * [v23] LA definicion de "que vehiculo respalda esta fila de `testedList`".
 *
 * Hasta v22.7 el VIN vivia SOLO dentro del texto libre de `note`, y se leia con
 * DOS expresiones regulares distintas (`[^\s—-]+` en un sitio, `[^\s—]+` en otro)
 * mas `note.includes('VIN: ' + vin)` en cop15.js — que es inseguro por prefijo:
 * borrar el vehiculo `KNA123` se llevaba tambien la evidencia de `KNA1234`.
 *
 * Desde v23 las filas nuevas traen `vin` y `vehicleId` como campos propios. Este
 * lector los prefiere y cae al texto solo para las filas viejas, asi que no hace
 * falta migrar nada para que empiece a funcionar bien.
 */
function tpTestedVin(t) {
    if (!t) return '';
    if (t.vin) return String(t.vin);
    return _tpExtractVin(t.note);
}

/** La identidad fuerte de la fila, cuando la hay: el id del vehiculo. */
function tpTestedVehicleId(t) {
    return (t && t.vehicleId != null) ? t.vehicleId : null;
}

/**
 * Extrae el VIN del texto de una nota. PURA.
 *
 * v23: se le quito el "respaldo" que partia la nota por el guion largo y devolvia
 * el primer trozo. Con `TP_DECLARED_NOTE` ("Declarada en el plan — sin vehiculo
 * liberado") eso devolvia la cadena `Declarada en el plan` COMO SI FUERA UN VIN, y
 * cualquier consumidor que comparara VINes la trataba como uno real. Si no hay un
 * "VIN:" explicito, no hay VIN: se devuelve cadena vacia.
 */
function _tpExtractVin(note) {
    if (!note) return '';
    var m = String(note).match(/VIN:\s*([^\s,;—-]+)/);
    return m ? m[1] : '';
}

// Force re-render of families tab (bypasses tabCache so filters/sort take effect immediately)
function tpRefreshFamilies() {
    tabCacheInvalidate('tp', 'tp-families');
    tpRender();
}
function tpClearFamilyFilters() {
    window._tpFamRegion = 'ALL';
    window._tpFamMY = 'ALL';
    window._tpFamModel = 'ALL';
    window._tpReadinessFilter = 'ALL';
    tpRefreshFamilies();
}

// [2.36.0] Chip del estado de conteo de una familia (solo cuando NO cuenta completa).
function tpFamilyReqChip(f) {
    if (!f || f.reqStatus === 'cuenta' || !f.reqStatus) return '';
    if (f.reqStatus === 'excluida') return '<span class="tp-badge" style="background:var(--surface-2,#f1f5f9);color:var(--tp-dim);font-size: var(--fs-xs);" title="Fuera del conteo: ' + escapeHtml((f.reqExcluded && f.reqExcluded.reason) || '') + '">🚫 Fuera del conteo</span>';
    if (f.reqStatus === 'sin-regla') return '<span class="tp-badge" style="background:var(--surface-2,#f1f5f9);color:var(--tp-dim);font-size: var(--fs-xs);" title="Su región y norma no tienen regla en Plan → Reglas">Sin regla · no cuenta</span>';
    return '<span class="tp-badge" style="background:rgba(245,158,11,0.15);color:var(--tp-amber);font-size: var(--fs-xs);" title="' + f.noRuleCount + ' configuración(es) sin regla no cuentan (' + (f.uncountedVol || 0).toLocaleString('es-MX') + ' unidades)">⚠ ' + f.noRuleCount + ' sin regla</span>';
}

// [2.36.0] Renglón "Conteo del plan" dentro de la familia: qué regla usa y el interruptor.
function tpFamilyReqRowHTML(f) {
    var k = String(f.key || '').replace(/'/g, "\\'");
    var txt, btn = '';
    if (f.copYear) {
        // [3.13.0] Cuenta con la regla de corporativo, por año calendario (todos los MY juntos).
        var cy = f.copYear;
        txt = '🏁 <strong>CoP de corporativo ' + cy.year + '</strong> (año calendario, todos los años modelo) · ' +
              (cy.excluded ? 'familia fuera del reporte: no pide'
                           : (cy.rule === 'one' ? '1 ensayo por familia' : 'lotes de producción') + ': REQ <strong>' + cy.req + '</strong> · hechas ' + cy.done +
                             (cy.inFlight ? ' · en curso ' + cy.inFlight : '') + (cy.declared ? ' · declaradas ' + cy.declared : '') +
                             ' · <strong>' + (cy.pending ? 'faltan ' + cy.pending : 'cumplida') + '</strong>');
        btn = (typeof copRepOpen === 'function') ? '<button class="tp-btn tp-btn-ghost" style="font-size: var(--fs-sm);" onclick="copRepOpen()">🏁 Estatus CoP</button>' : '';
    } else if (f.reqStatus === 'excluida') {
        txt = '🚫 <strong>Fuera del conteo</strong> — ' + escapeHtml((f.reqExcluded && f.reqExcluded.reason) || '') +
              (f.reqExcluded && f.reqExcluded.by ? ' <span style="color:var(--tp-dim);">(' + escapeHtml(f.reqExcluded.by) + ')</span>' : '');
        btn = '<button class="tp-btn tp-btn-ghost" style="font-size: var(--fs-sm);" onclick="tpSetFamilyReqCount(\'' + k + '\', true)">↩ Que cuente</button>';
    } else if (f.reqStatus === 'sin-regla') {
        txt = 'No cuenta: <strong>' + escapeHtml((f.rgns || []).join(', ')) + ' / ' + escapeHtml(f.reg || '') + '</strong> no tiene regla en Plan → Reglas.';
        btn = '<button class="tp-btn tp-btn-ghost" style="font-size: var(--fs-sm);" onclick="tpSwitchTab(\'tp-rules\')">⚙️ Ir a Reglas</button>';
    } else {
        var r = f.rate || {};
        txt = '📏 Cuenta: <strong>' + r.ratio + ' prueba(s) por cada ' + Number(r.per || 0).toLocaleString('es-MX') + ' unidades</strong>' +
              (r.mixed ? ' (promedio ponderado)' : '') + ' · ' + escapeHtml((r.labels || []).join(' + ')) +
              (f.noRuleCount ? ' · <span style="color:var(--tp-amber);">' + f.noRuleCount + ' config(s) sin regla no cuentan (' + (f.uncountedVol || 0).toLocaleString('es-MX') + ' u.)</span>' : '');
        btn = '<button class="tp-btn tp-btn-ghost" style="font-size: var(--fs-sm);" onclick="tpFamilyReqExcludeAsk(\'' + k + '\')">🚫 Sacar del conteo</button>';
    }
    return '<div style="display:flex;align-items:center;gap: var(--space-sm);flex-wrap:wrap;padding: var(--space-xs) var(--space-sm);margin-bottom: var(--space-sm);border:1px dashed var(--tp-border);border-radius: var(--radius-lg);font-size: var(--fs-sm);">' +
           '<span style="flex:1;min-width:200px;">' + txt + '</span>' + btn + '</div>';
}

// Set/clear criticidad o deadline manual de una familia.
function tpSetFamilyOverride(key, field, value) {
    if (!tpState.familyOverrides) tpState.familyOverrides = {};
    var ov = tpState.familyOverrides[key] || {};
    if (value === '' || value === 'normal' || value == null) { delete ov[field]; }
    else { ov[field] = value; }
    if (!Object.keys(ov).length) delete tpState.familyOverrides[key];
    else tpState.familyOverrides[key] = ov;
    tpInvalidateCache();
    tpSave();
    tpRefreshFamilies();
}

// Set/clear deadline particular de una variante (configuración), keyed por su desc.
function tpSetConfigOverride(desc, value) {
    if (!desc) return;
    if (!tpState.configOverrides) tpState.configOverrides = {};
    if (value === '' || value == null) { delete tpState.configOverrides[desc]; }
    else { tpState.configOverrides[desc] = { deadline: value }; }
    tpInvalidateCache();
    tpSave();
    tpRefreshFamilies();
}

// Badge visible de criticidad/deadline de familia (para summaries y resumen ejecutivo).
function tpFamilyFlagBadge(f) {
    var h = '';
    if (f.criticality === 'critical') h += '<span class="tp-badge" style="background:rgba(239,68,68,0.2);color:var(--danger-text);font-size: var(--fs-sm);font-weight:800;">⚑ CRÍTICO</span>';
    else if (f.criticality === 'high') h += '<span class="tp-badge" style="background:rgba(245,158,11,0.2);color:var(--warn-text);font-size: var(--fs-sm);font-weight:800;">▲ ALTO</span>';
    if (f.daysToDeadline !== null) {
        var c = f.daysToDeadline < 7 ? '#ef4444' : f.daysToDeadline < 14 ? '#f59e0b' : '#06b6d4';
        var t = f.daysToDeadline < 0 ? 'vencido' : f.daysToDeadline + 'd';
        h += '<span class="tp-badge" style="background:' + c + '20;color:' + c + ';font-size: var(--fs-sm);font-weight:700;">⏰ ' + t + '</span>';
    }
    return h;
}

function tpRenderFamilies(el) {
    if (tpState.planData.length === 0) { el.innerHTML = '<div class="tp-card" style="text-align:center;padding: var(--space-3xl);color:var(--tp-dim);">Hace falta el plan de producción.<p style="margin-top: var(--space-md);"><button class="tp-btn tp-btn-primary" onclick="tpSwitchTab(\'tp-production\')">📥 Ir a Producción para importarlo</button></p></div>'; return; }
    const families = tpBuildFamilies();
    const sortBy        = window._tpFamSort    || 'risk';
    const regionFilter  = window._tpFamRegion  || 'ALL';
    const myFilter      = window._tpFamMY      || 'ALL';
    const modelFilter   = window._tpFamModel   || 'ALL';
    const readinessFilter = window._tpReadinessFilter || 'ALL';

    const allRegions = [...new Set(families.flatMap(f => f.rgns && f.rgns.length ? f.rgns : ['?']))].sort();
    const allMYs     = [...new Set(families.map(f => f.my || '?'))].sort((a,b)=>parseInt(b)-parseInt(a));
    const allModels  = [...new Set(families.map(f => f.mod || '?'))].sort();

    let filtered = families;
    if (regionFilter !== 'ALL') filtered = filtered.filter(f => f.rgns && f.rgns.includes(regionFilter));
    if (myFilter     !== 'ALL') filtered = filtered.filter(f => f.my === myFilter);
    if (modelFilter  !== 'ALL') filtered = filtered.filter(f => f.mod === modelFilter);
    if (readinessFilter !== 'ALL') filtered = filtered.filter(f => f.auditCoverageKind === readinessFilter);

    const _activeFilters = [regionFilter,myFilter,modelFilter,readinessFilter].filter(x=>x!=='ALL').length;
    var _rkScore = window._tpAuditView ? 'auditRiskScore' : 'riskScore';
    var _covVal = function(f){ return window._tpAuditView ? f.auditCoverage : f.coverage; };
    var _myN    = function(f){ return parseInt(f.my) || 0; };
    const sorted = [...filtered].sort((a,b) => {
        if (sortBy === 'risk')         return b[_rkScore] - a[_rkScore];
        if (sortBy === 'volume')       return (b.totalVol+b.totalHist) - (a.totalVol+a.totalHist);
        if (sortBy === 'cov_asc')      return _covVal(a) - _covVal(b);
        if (sortBy === 'cov_desc')     return _covVal(b) - _covVal(a);
        if (sortBy === 'my_desc')      return _myN(b) - _myN(a);
        if (sortBy === 'my_asc')       return _myN(a) - _myN(b);
        if (sortBy === 'model')        return (a.mod||'').localeCompare(b.mod||'');
        if (sortBy === 'deficit')      return b.deficit - a.deficit;
        return 0;
    });
    const rc = { high:'var(--tp-red)', medium:'var(--tp-amber)', low:'var(--tp-green)' };
    const rl = { high:'Alto', medium:'Medio', low:'Bajo' };
    var _rkKey = window._tpAuditView ? 'auditRiskLevel' : 'riskLevel';
    const hR = filtered.filter(function(f) { return f[_rkKey] === 'high'; }).length;
    const mR = filtered.filter(function(f) { return f[_rkKey] === 'medium'; }).length;
    const lR = filtered.filter(function(f) { return f[_rkKey] === 'low'; }).length;

    // Compliance summary (global, all families before region/readiness filter)
    const _totalFams = families.length;
    const _directCount = families.filter(function(f){return f.auditCoverageKind==='direct';}).length;
    const _partialCount = families.filter(function(f){return f.auditCoverageKind==='partial';}).length;
    const _equivCount = families.filter(function(f){return f.auditCoverageKind==='equivalent';}).length;
    const _contCount = families.filter(function(f){return f.auditCoverageKind==='continuity';}).length;
    const _noneCount = families.filter(function(f){return f.auditCoverageKind==='none';}).length;
    const _coveredCount = _directCount + _partialCount + _equivCount + _contCount;
    const _covPct = Math.round(_coveredCount / Math.max(_totalFams, 1) * 100);
    const _dirPct = Math.round(_directCount / Math.max(_totalFams, 1) * 100);
    const _parPct = Math.round(_partialCount / Math.max(_totalFams, 1) * 100);
    const _eqPct  = Math.round(_equivCount / Math.max(_totalFams, 1) * 100);
    const _coPct  = Math.round(_contCount / Math.max(_totalFams, 1) * 100);

    function epLabel(v) { return !v||v==='0'?'12V':v==='M'?'48V':v; }
    function _bodyBadge(b) {
        if (!b) return '';
        const bColors = {'4DR':'#3b82f6','5DR':'#8b5cf6','WGN':'#14b8a6','WGN LONG':'#10b981','2DR':'#f59e0b'};
        const c = bColors[b] || '#64748b';
        return `<span class="tp-badge" style="background:${c}22;color:${c};font-size: var(--fs-xs);border:1px solid ${c}44;">${b}</span>`;
    }
    function getDiffFields(configs) {
        const fields = ['body','rgn','drv','tire','ep','engpkg'];
        const lbls = {tire:'Llanta',ep:'Paquete ambiental',engpkg:'Paquete de motor',drv:'Tracción',body:'Carrocería',rgn:'Región'};
        return fields.filter(f => {
            const vals = [...new Set(configs.map(c => c[f]||''))];
            return vals.length > 1;
        }).map(f => ({field:f, label:lbls[f]}));
    }

    var _readinessLabels = { direct:'Probadas', partial:'Parciales', equivalent:'Cubiertas por similar', continuity:'Continuidad MY', none:'Sin cubrir' };
    var _readinessBanner = readinessFilter !== 'ALL' ? `
        <div style="display:flex;align-items:center;gap: var(--space-sm);padding: var(--space-sm) var(--space-md);background:rgba(56,189,248,0.08);border:1px solid rgba(56,189,248,0.3);border-radius: var(--radius-lg);margin-bottom: var(--space-sm);font-size: var(--fs-sm);">
            <span>Filtro estado: <b>${_readinessLabels[readinessFilter] || readinessFilter}</b></span>
            <button class="tp-btn tp-btn-ghost" onclick="window._tpReadinessFilter='ALL';tpRefreshFamilies();" style="font-size: var(--fs-sm);margin-left:auto;">Quitar</button>
        </div>` : '';

    el.innerHTML = `
    ${_readinessBanner}
    <div style="margin-bottom: var(--space-md);padding: var(--space-md) var(--space-md);background:var(--tp-card);border-radius: var(--radius-xl);border:1px solid var(--tp-border);">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom: var(--space-sm);">
            <span style="font-size: var(--fs-sm);font-weight:700;color:var(--tp-text);letter-spacing:0.03em;">CUMPLIMIENTO DE FAMILIAS</span>
            <span style="font-size:15px;font-weight:800;color:${_covPct>=80?'var(--tp-green)':_covPct>=40?'var(--tp-amber)':'var(--tp-red)'};">${_coveredCount}/${_totalFams} <span style="font-size: var(--fs-xs);font-weight:600;">(${_covPct}%)</span></span>
        </div>
        <div style="height:9px;border-radius: var(--radius-lg);background:var(--tp-border);overflow:hidden;display:flex;gap: var(--space-2xs);">
            <div style="width:${_dirPct}%;background:var(--tp-green);transition:width 0.4s;" title="Directas: ${_directCount}"></div>
            <div style="width:${_parPct}%;background:var(--tp-amber);transition:width 0.4s;" title="Parciales: ${_partialCount}"></div>
            <div style="width:${_eqPct}%;background:#38bdf8;transition:width 0.4s;" title="Equivalencia: ${_equivCount}"></div>
            <div style="width:${_coPct}%;background:#84cc16;transition:width 0.4s;" title="Continuidad: ${_contCount}"></div>
        </div>
        <div style="display:flex;gap: var(--space-md);margin-top: var(--space-xs);flex-wrap:wrap;">
            <span style="font-size: var(--fs-xs);color:var(--tp-green);cursor:pointer;" onclick="window._tpReadinessFilter='direct';tpRefreshFamilies();">● Directas ${_directCount}</span>
            <span style="font-size: var(--fs-xs);color:var(--tp-amber);cursor:pointer;" onclick="window._tpReadinessFilter='partial';tpRefreshFamilies();">● Parciales ${_partialCount}</span>
            <span style="font-size: var(--fs-xs);color:#38bdf8;cursor:pointer;" onclick="window._tpReadinessFilter='equivalent';tpRefreshFamilies();">● Equiv ${_equivCount}</span>
            <span style="font-size: var(--fs-xs);color:#84cc16;cursor:pointer;" onclick="window._tpReadinessFilter='continuity';tpRefreshFamilies();">● Cont ${_contCount}</span>
            <span style="font-size: var(--fs-xs);color:var(--tp-dim);cursor:pointer;" onclick="window._tpReadinessFilter='none';tpRefreshFamilies();">● Sin cubrir ${_noneCount}</span>
        </div>
    </div>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(90px,1fr));gap: var(--space-sm);margin-bottom: var(--space-md);">
        <div class="tp-metric"><div class="tp-metric-val" style="color:var(--tp-blue)">${filtered.length}</div><div class="tp-metric-label">Familias</div></div>
        <div class="tp-metric"><div class="tp-metric-val" style="color:var(--tp-red)">${hR}</div><div class="tp-metric-label">Alto</div></div>
        <div class="tp-metric"><div class="tp-metric-val" style="color:var(--tp-amber)">${mR}</div><div class="tp-metric-label">Medio</div></div>
        <div class="tp-metric"><div class="tp-metric-val" style="color:var(--tp-green)">${lR}</div><div class="tp-metric-label">Bajo</div></div>
    </div>
    <div class="tp-card">
        <div style="display:flex;align-items:center;justify-content:space-between;gap: var(--space-sm);margin-bottom: var(--space-sm);flex-wrap:wrap;">
            <span style="font-size: var(--fs-sm);font-weight:700;color:var(--tp-text);">Familias <span style="font-size: var(--fs-xs);font-weight:400;color:var(--tp-dim);">${filtered.length} mostradas</span></span>
            ${_activeFilters > 0 ? `<button class="tp-btn tp-btn-ghost" onclick="tpClearFamilyFilters();" style="font-size: var(--fs-sm);color:var(--tp-red);border-color:rgba(239,68,68,0.3);">✕ Quitar ${_activeFilters} filtro${_activeFilters>1?'s':''}</button>` : ''}
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap: var(--space-xs);margin-bottom: var(--space-sm);">
            <select class="tp-select" onchange="window._tpFamRegion=this.value;tpRefreshFamilies();" style="font-size: var(--fs-base);${regionFilter!=='ALL'?'border-color:#38bdf8;color:#38bdf8;':''}" title="Filtrar por región de mercado">
                <option value="ALL">📍 Región: Todas</option>
                ${allRegions.map(r => `<option value="${r}" ${r===regionFilter?'selected':''}>${r}</option>`).join('')}
            </select>
            <select class="tp-select" onchange="window._tpFamMY=this.value;tpRefreshFamilies();" style="font-size: var(--fs-base);${myFilter!=='ALL'?'border-color:#06b6d4;color:#06b6d4;':''}" title="Filtrar por Model Year">
                <option value="ALL">📅 MY: Todos</option>
                ${allMYs.map(m => `<option value="${m}" ${m===myFilter?'selected':''}>${m}</option>`).join('')}
            </select>
            <select class="tp-select" onchange="window._tpFamModel=this.value;tpRefreshFamilies();" style="font-size: var(--fs-base);${modelFilter!=='ALL'?'border-color:#a855f7;color:#a855f7;':''}" title="Filtrar por modelo de vehículo">
                <option value="ALL">🚗 Modelo: Todos</option>
                ${allModels.map(m => `<option value="${m}" ${m===modelFilter?'selected':''}>${m}</option>`).join('')}
            </select>
            <select class="tp-select" onchange="window._tpFamSort=this.value;tpRefreshFamilies();" style="font-size: var(--fs-base);" title="Ordenar familias">
                <option value="risk"     ${sortBy==='risk'    ?'selected':''}>↕ Riesgo</option>
                <option value="volume"   ${sortBy==='volume'  ?'selected':''}>↕ Volumen</option>
                <option value="cov_asc"  ${sortBy==='cov_asc' ?'selected':''}>↑ Cobertura (menor)</option>
                <option value="cov_desc" ${sortBy==='cov_desc'?'selected':''}>↓ Cobertura (mayor)</option>
                <option value="my_desc"  ${sortBy==='my_desc' ?'selected':''}>↕ MY nuevo → antiguo</option>
                <option value="my_asc"   ${sortBy==='my_asc'  ?'selected':''}>↕ MY antiguo → nuevo</option>
                <option value="model"    ${sortBy==='model'   ?'selected':''}>↕ Modelo A–Z</option>
                <option value="deficit"  ${sortBy==='deficit' ?'selected':''}>↕ Déficit (más urgente)</option>
            </select>
        </div>
        ${sorted.map((f, fi) => {
            const diffs = getDiffFields(f.configs);
            const epTag = f.ep&&f.ep!=='0' ? `<span class="tp-badge" style="background:rgba(251,146,60,0.15);color:#fb923c;font-size: var(--fs-xs);">${epLabel(f.ep)}</span>` : '';
            const engTag = f.engpkg&&f.engpkg!=='0' ? `<span class="tp-badge" style="background:rgba(168,85,247,0.15);color:#a855f7;font-size: var(--fs-xs);">${f.engpkg}</span>` : '';
            var _fRisk = window._tpAuditView ? f.auditRiskLevel : f.riskLevel;
            var _fCov = window._tpAuditView ? f.auditCoverage : f.coverage;
            var _repStar = (window._tpAuditView && f.repTested) ? '<span style="font-size: var(--fs-xs);color:var(--tp-blue);" title="Representativa probada: ' + (f.representative && f.representative.tire || '') + '"> &#9733;</span>' : '';
            var _equivBadge = (window._tpAuditView && f.coveredByEquivalent) ? '<span class="tp-badge" style="background:rgba(56,189,248,0.18);color:#38bdf8;font-size: var(--fs-xs);" title="Cubierta por similar: ' + f.coveredByEquivalent.siblingLabel + ' (difiere en ' + f.coveredByEquivalent.reasons.join('/') + ')">≈ ' + f.coveredByEquivalent.reasons.join('/') + '</span>' : '';
            var _autoContCount = f.configs.filter(function(c){return c.coveredByContinuity&&c.coveredByContinuity.auto;}).length;
            var _manContCount  = f.continuityCoveredCount - _autoContCount;
            var _contBadge = (f.continuityCoveredCount > 0) ? '<span class="tp-badge" style="background:rgba(34,197,94,0.15);color:#22c55e;font-size: var(--fs-xs);" title="' + _manContCount + ' manual + ' + _autoContCount + ' auto-detectadas por MY">↪ Cont ' + (_autoContCount > 0 ? _autoContCount + ' auto' : f.continuityCoveredCount) + '</span>' : '';
            var _evidBtn = (f.totalTested > 0) ? '<button class="tp-btn tp-btn-ghost" onclick="event.preventDefault();event.stopPropagation();tpOpenFamilyEvidence(\'' + f.key.replace(/'/g, "\\'") + '\');" style="font-size: var(--fs-sm);padding: var(--space-2xs) var(--space-sm);" title="Ver VINs y evidencia">📋</button>' : '';
            return `
            <details style="margin-bottom: var(--space-xs);border:1px solid var(--tp-border);border-radius: var(--radius-xl);overflow:hidden;border-left:3px solid ${rc[_fRisk]};">
                <summary style="display:flex;justify-content:space-between;align-items:center;padding: var(--space-sm) var(--space-md);cursor:pointer;list-style:none;background:var(--tp-card);gap: var(--space-xs);flex-wrap:wrap;">
                    <div style="display:flex;align-items:center;gap: var(--space-xs);flex:1;min-width:140px;flex-wrap:wrap;">
                        <span style="font-weight:800;font-size: var(--fs-sm);">${f.mod}</span>
                        ${(f.bodies||[]).map(_bodyBadge).join('')}
                        <span style="font-size: var(--fs-xs);color:var(--tp-dim);">${f.eng} ${f.tx}</span>
                        <span class="tp-badge" style="background:rgba(6,182,212,0.15);color:#06b6d4;font-size: var(--fs-xs);">${f.my}</span>
                        <span class="tp-badge" style="background:rgba(139,92,246,0.15);color:#8b5cf6;font-size: var(--fs-xs);">${f.reg}</span>
                        ${(f.rgns||[]).map(r=>`<span class="tp-badge" style="background:${tpRegionColor(r)}20;color:${tpRegionColor(r)};font-size: var(--fs-xs);">${r}</span>`).join('')}
                        ${(f.drvs||[]).map(d=>`<span class="tp-badge" style="background:rgba(236,72,153,0.15);color:#ec4899;font-size: var(--fs-xs);">${d}</span>`).join('')}
                        ${epTag}${engTag}${_repStar}${_equivBadge}${_contBadge}${tpFamilyFlagBadge(f)}
                    </div>
                    <div style="display:flex;align-items:center;gap: var(--space-xs);">
                        ${(f.pausedCount > 0 || f.dormantCount > 0) ? `<span class="tp-badge" style="background:rgba(245,158,11,0.15);color:var(--tp-amber);font-size: var(--fs-xs);" title="${f.pausedCount} pausada(s) que ya no exigen pruebas, ${f.dormantCount} dormida(s) sin decisión (3+ meses en 0)">${f.pausedCount > 0 ? '⏸' + f.pausedCount : ''}${f.dormantCount > 0 ? ' 😴' + f.dormantCount : ''}</span>` : ''}
                        ${tpFamilyReqChip(f)}
                        ${tpLastTestBadge(f)}
                        ${_evidBtn}
                        <span style="font-size: var(--fs-sm);font-weight:700;color:${f.totalTested>0?'var(--tp-green)':'var(--tp-red)'};">${f.totalTested}/${(f.reqStatus === 'excluida' || f.reqStatus === 'sin-regla') ? '—' : f.totalRequired}</span>
                        <div class="tp-bar" style="width:40px;"><div class="tp-bar-fill" style="width:${Math.round(_fCov*100)}%;background:${rc[_fRisk]};"></div><span class="tp-bar-text" style="font-size: var(--fs-xs);">${Math.round(_fCov*100)}%</span></div>
                    </div>
                </summary>
                <div style="padding: var(--space-sm) var(--space-sm);background:var(--tp-dark);border-top:1px solid var(--tp-border);">
                    ${tpFamilyReqRowHTML(f)}
                    <div style="display:flex;align-items:center;gap: var(--space-sm);flex-wrap:wrap;padding: var(--space-xs) var(--space-sm);margin-bottom: var(--space-sm);background:rgba(245,158,11,0.05);border:1px dashed rgba(245,158,11,0.3);border-radius: var(--radius-lg);">
                        <span style="font-size: var(--fs-sm);font-weight:700;color:var(--tp-amber);">⚑ Prioridad</span>
                        <label style="font-size: var(--fs-sm);color:var(--tp-dim);display:flex;align-items:center;gap: var(--space-2xs);" title="Puntos de la familia en la tabla de prioridad (Plan → Reglas)">Nivel en la tabla de prioridad${f.scoreKey && f.scoreKey !== f.key ? ' <small>(el mismo para todos sus años modelo)</small>' : ''}
                            <select class="tp-select" style="font-size: var(--fs-sm);padding: var(--space-2xs) var(--space-xs);" onchange="tpScoreSetFamilyLevel('${(f.scoreKey || f.key).replace(/'/g,"\\'")}', +this.value);">
                                ${TP_SCORE_LEVELS.map(n => `<option value="${n}" ${f.scoreLevel===n?'selected':''}>${n}</option>`).join('')}
                            </select>
                        </label>
                        <label style="font-size: var(--fs-sm);color:var(--tp-dim);display:flex;align-items:center;gap: var(--space-2xs);">Fecha límite de la familia
                            <input type="date" value="${f.familyDeadline||''}" class="tp-select" style="font-size: var(--fs-sm);padding: var(--space-2xs) var(--space-xs);" onchange="tpSetFamilyOverride('${f.key.replace(/'/g,"\\'")}','deadline',this.value);">
                        </label>
                        ${f.familyDeadline?`<button class="tp-btn tp-btn-ghost" onclick="tpSetFamilyOverride('${f.key.replace(/'/g,"\\'")}','deadline','');" style="font-size: var(--fs-sm);padding: var(--space-2xs) var(--space-xs);color:var(--tp-red);">Quitar deadline</button>`:''}
                        <span style="font-size: var(--fs-sm);color:var(--tp-dim);font-style:italic;">· o pon un deadline por variante abajo ↓</span>
                    </div>
                    ${diffs.length > 0 ? `<div style="font-size: var(--fs-sm);color:var(--tp-dim);margin-bottom: var(--space-xs);letter-spacing:0.02em;">Variantes por: <span style="color:var(--tp-text);font-weight:600;">${diffs.map(d=>d.label).join(' · ')}</span></div>` : ''}
                    ${f.configs.sort((a,b)=>b.total-a.total).map((c, _ci) => {
                        let badges = '';
                        if (diffs.length > 0) {
                            badges = diffs.map(d => {
                                let v = c[d.field]||'';
                                if (d.field==='ep') v = epLabel(v);
                                if (!v||v==='0') v = '-';
                                const _fldColors = {tire:'#38bdf8',ep:'#fb923c',engpkg:'#a855f7',drv:'#ec4899',rgn:'#f97316'};
                                const _bodyColors = {'4DR':'#3b82f6','5DR':'#8b5cf6','WGN':'#14b8a6','WGN LONG':'#10b981','2DR':'#f59e0b'};
                                const _c = d.field === 'body' ? (_bodyColors[v] || '#64748b') : (_fldColors[d.field] || '#888');
                                return `<span style="font-size: var(--fs-sm);padding: var(--space-2xs) var(--space-xs);border-radius: var(--radius-md);background:${_c}22;color:${_c};border:1px solid ${_c}44;">${v}</span>`;
                            }).join(' ');
                        } else {
                            // Single config - show tire as identifier
                            const tire = c.tire || c.desc.match(/\d{3}\/\d{2}\s*R\d+/)?.[0] || '';
                            if (tire) badges = `<span style="font-size: var(--fs-sm);padding: var(--space-2xs) var(--space-xs);border-radius: var(--radius-md);background:#38bdf815;color:#38bdf8;border:1px solid #38bdf830;">${tire}</span>`;
                        }
                        // Build VIN sublist for tested configs
                        let vinHtml = '';
                        if (c.testedN > 0 && c.vins && c.vins.length > 0) {
                            var _vinId = 'tp-vins-' + fi + '-' + _ci;
                            vinHtml = `<div id="${_vinId}" style="display:none;padding: var(--space-xs) var(--space-sm) var(--space-xs) var(--space-xl);background:var(--tp-dark);border-top:1px solid var(--tp-border);">`;
                            c.vins.forEach(function(v) {
                                const vin = tpTestedVin(v) || '—';
                                vinHtml += `<div style="display:flex;justify-content:space-between;align-items:center;padding: var(--space-2xs) var(--space-xs);border-bottom:1px solid var(--tp-border);color:var(--tp-text);">
                                    <span style="font-family:monospace;font-size: var(--fs-sm);color:var(--tp-text);">${vin}</span>
                                    <span style="font-size: var(--fs-sm);color:var(--tp-dim);">${v.date || '?'}</span>
                                </div>`;
                            });
                            vinHtml += `</div>`;
                        }
                        var _dotColor, _dotTitle;
                        // [3.30.0] Contra el REQ cuentan las probadas de todos los rines (`reqTested`).
                        var _rt = c.reqTested != null ? c.reqTested : c.testedN, _rq = c.groupReq != null ? c.groupReq : c.required;
                        if (_rt >= _rq) { _dotColor = 'var(--tp-green)'; _dotTitle = (c.tireOf && c.testedN === 0 && _rt > 0) ? 'Cubierta con otro rin (el rin no separa pruebas)' : 'Probada'; }
                        else if (c.coveredByContinuity) { _dotColor = '#84cc16'; _dotTitle = 'Continuidad MY ' + c.coveredByContinuity.prevMy + ' (' + c.coveredByContinuity.prevTestVin + ')'; }
                        else if (c.coveredByRep && window._tpAuditView) { _dotColor = 'var(--tp-blue)'; _dotTitle = 'Cubierta por representativa (' + (f.representative && f.representative.tire || '') + ')'; }
                        else if (_rt > 0) { _dotColor = 'var(--tp-amber)'; _dotTitle = 'Parcial'; }
                        else { _dotColor = 'var(--tp-red)'; _dotTitle = 'Sin pruebas'; }
                        var _repBadge = c.isRepresentative && window._tpAuditView ? '<span style="font-size: var(--fs-sm);color:var(--tp-blue);font-weight:700;" title="Representativa (mayor volumen)">REP</span>' : '';
                        var _isAutoCont = c.coveredByContinuity && c.coveredByContinuity.auto;
                        var _contTag = c.coveredByContinuity ? '<span style="font-size: var(--fs-sm);padding: var(--space-2xs) var(--space-xs);border-radius: var(--radius-md);background:rgba(132,204,22,0.2);color:#84cc16;' + (_isAutoCont ? 'border:1px dashed #84cc16;' : '') + '" title="' + (c.coveredByContinuity.note || 'Carry-over sin cambios de emisiones') + '">' + (_isAutoCont ? 'AUTO ' : '') + 'CONT ' + c.coveredByContinuity.prevMy + '</span>' : '';
                        var _contBtn = (c.testedN === 0) ? '<button class="tp-btn tp-btn-ghost" onclick="event.stopPropagation();tpOpenContinuityModal(' + JSON.stringify(c.desc).replace(/"/g, '&quot;') + ',' + JSON.stringify(c.my || '').replace(/"/g, '&quot;') + ');" style="font-size: var(--fs-sm);padding: var(--space-2xs) var(--space-xs);" title="Marcar continuidad técnica vs MY previo">↪</button>' : '';
                        // Deadline particular por variante
                        var _descArg = JSON.stringify(c.desc).replace(/"/g, '&quot;');
                        var _cDeadBadge = '';
                        if (c.overrideDeadline) {
                            var _cd = c.daysToDeadline;
                            var _cc = _cd < 7 ? '#ef4444' : _cd < 14 ? '#f59e0b' : '#06b6d4';
                            var _ct = _cd < 0 ? 'vencido' : _cd + 'd';
                            _cDeadBadge = '<span style="font-size: var(--fs-sm);font-weight:700;color:' + _cc + ';" title="Fecha límite ' + c.overrideDeadline + '">⏰' + _ct + '</span>';
                        }
                        var _cDeadCtrl = '<input type="date" value="' + (c.overrideDeadline || '') + '" class="tp-select" title="Fecha límite de esta variante" onclick="event.stopPropagation();" onchange="event.stopPropagation();tpSetConfigOverride(' + _descArg + ',this.value);" style="font-size: var(--fs-sm);padding: var(--space-2xs) var(--space-xs);width:132px;">'
                            + (c.overrideDeadline ? '<button class="tp-btn tp-btn-ghost" onclick="event.stopPropagation();tpSetConfigOverride(' + _descArg + ',&quot;&quot;);" style="font-size: var(--fs-sm);padding:0 4px;color:var(--tp-red);" title="Quitar deadline de variante">✕</button>' : '');
                        const clickable = c.testedN > 0 ? `onclick="var el=document.getElementById('tp-vins-${fi}-${_ci}');if(el)el.style.display=el.style.display==='none'?'block':'none';" style="cursor:pointer;"` : '';
                        return `
                        <div style="margin-bottom: var(--space-2xs);border:1px solid var(--tp-border);border-radius: var(--radius-md);background:var(--tp-card);overflow:hidden;">
                            <div style="display:flex;justify-content:space-between;align-items:center;padding: var(--space-2xs) var(--space-sm);font-size: var(--fs-sm);flex-wrap:wrap;gap: var(--space-xs);" ${clickable}>
                                <div style="display:flex;align-items:center;gap: var(--space-xs);flex:1;min-width:0;flex-wrap:wrap;">
                                    <span class="tp-dot" style="background:${_dotColor};" title="${_dotTitle}"></span>${_repBadge}${_contTag}
                                    ${badges}
                                    ${c.testedN > 0 ? '<span style="font-size: var(--fs-sm);color:var(--tp-dim);">▼</span>' : ''}
                                </div>
                                <div style="display:flex;gap: var(--space-xs);align-items:center;flex-wrap:wrap;">
                                    ${_cDeadBadge}${_cDeadCtrl}
                                    ${_contBtn}
                                    <span style="font-size: var(--fs-sm);font-weight:700;color:${(c.reqTested!=null?c.reqTested:c.testedN)>=c.required?'var(--tp-green)':'var(--tp-red)'};" title="${c.tireOf?'El rin no separa pruebas: el REQ lo lleva otra llanta de esta configuración':(c.reqTested!=null&&c.reqTested!==c.testedN?'Probadas de cualquier rin: '+c.reqTested:'')}">${c.reqTested!=null&&c.reqTested!==c.testedN?c.testedN+' ('+c.reqTested+' con todos los rines)':c.testedN}/${c.tireOf?'—':c.required}</span>
                                    <span style="font-size: var(--fs-sm);color:var(--tp-dim);">${c.total.toLocaleString()}</span>
                                </div>
                            </div>
                            ${vinHtml}
                        </div>`;
                    }).join('')}
                </div>
            </details>`;
        }).join('')}
    </div>`;
}



// ╔══════════════════════════════════════════════════════════════════════╗
// ║  [M20] SIMULATOR / WHAT-IF                                          ║
// ╚══════════════════════════════════════════════════════════════════════╝

function tpRenderSimulator(el) {
    if (tpState.planData.length === 0) {
        el.innerHTML = '<div class="tp-card" style="text-align:center;padding: var(--space-3xl);color:var(--tp-dim);">Importa el plan de producción primero.</div>';
        return;
    }

    const simCap = window._tpSimCap || tpState.capacity;
    const simWeeks = window._tpSimWeeks || 26;

    // Run simulation
    const sim = tpRunSimulation(simCap, simWeeks);

    el.innerHTML = `
    <div class="tp-card">
        <div class="tp-card-title"><span>🔮 Simulador: ¿qué pasaría si…?</span></div>
        <p style="font-size: var(--fs-sm);color:var(--tp-dim);margin-bottom: var(--space-lg);">Simula escenarios ajustando la capacidad semanal para ver en cuánto tiempo alcanzas cobertura completa.</p>
        <div style="display:flex;gap: var(--space-lg);align-items:flex-end;flex-wrap:wrap;margin-bottom: var(--space-lg);">
            <div>
                <label style="font-size: var(--fs-xs);color:var(--tp-dim);display:block;margin-bottom: var(--space-2xs);">Capacidad Semanal</label>
                <input class="tp-input" type="range" min="1" max="30" value="${simCap}" id="tp-sim-cap" style="width:100%;max-width:20rem;accent-color:var(--tp-amber);" oninput="document.getElementById('tp-sim-cap-val').textContent=this.value;" onchange="window._tpSimCap=+this.value;tpRender();">
                <span id="tp-sim-cap-val" style="font-weight:800;color:var(--tp-amber);font-size:14px;margin-left: var(--space-sm);">${simCap}</span> <span style="font-size: var(--fs-xs);color:var(--tp-dim);">pruebas/semana</span>
            </div>
            <div>
                <label style="font-size: var(--fs-xs);color:var(--tp-dim);display:block;margin-bottom: var(--space-2xs);">Horizonte (semanas)</label>
                <input class="tp-input" type="number" data-num="step" inputmode="numeric" min="4" max="52" value="${simWeeks}" id="tp-sim-weeks" style="text-align:center;" onchange="window._tpSimWeeks=+this.value||26;tpRender();">
            </div>
            <!-- [v24] Sin botón "Simular": el resultado se recalcula al soltar el deslizador o cambiar el horizonte. -->
        </div>
    </div>

    <!-- Key results -->
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap: var(--space-md);margin-bottom: var(--space-lg);">
        <div class="tp-metric"><div class="tp-metric-val" style="color:${sim.weeksTo100<=simWeeks?'var(--tp-green)':'var(--tp-red)'}">${sim.weeksTo100 <= simWeeks ? sim.weeksTo100 : '>' + simWeeks}</div><div class="tp-metric-label">Semanas a 100%</div></div>
        <div class="tp-metric"><div class="tp-metric-val" style="color:var(--tp-amber)">${sim.totalTestsNeeded}</div><div class="tp-metric-label">Pruebas necesarias</div></div>
        <div class="tp-metric"><div class="tp-metric-val" style="color:var(--tp-blue)">${sim.currentCoverage}%</div><div class="tp-metric-label">Cobertura actual</div></div>
        <div class="tp-metric"><div class="tp-metric-val" style="color:var(--tp-green)">${sim.coverageAtEnd}%</div><div class="tp-metric-label">Cobertura sem. ${simWeeks}</div></div>
    </div>

    <!-- Coverage curve chart -->
    <div class="tp-card">
        <div class="tp-card-title"><span>📈 Curva de Cobertura Proyectada</span></div>
        <div style="display:flex;align-items:flex-end;gap: var(--space-2xs);height:160px;padding:10px 0;">
            ${sim.curve.map((pt, i) => `
                <div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%;">
                    <div style="width:100%;background:${pt.pct>=100?'var(--tp-green)':pt.pct>=50?'var(--tp-amber)':'var(--tp-red)'};border-radius:2px 2px 0 0;height:${pt.pct}%;min-height:2px;transition:height .3s;opacity:0.8;"></div>
                    ${i % Math.max(1, Math.floor(sim.curve.length/12)) === 0 ? `<div style="font-size: var(--fs-xs);color:var(--tp-dim);margin-top: var(--space-2xs);">S${pt.week}</div>` : ''}
                </div>
            `).join('')}
        </div>
        <div style="display:flex;justify-content:space-between;font-size: var(--fs-xs);color:var(--tp-dim);padding:0 4px;">
            <span>Semana 1</span>
            <span>Semana ${simWeeks}</span>
        </div>
    </div>

    <!-- Capacity comparison table -->
    <div class="tp-card">
        <div class="tp-card-title"><span>📊 Comparación de Escenarios</span></div>
        <p style="font-size: var(--fs-xs);color:var(--tp-dim);margin-bottom: var(--space-md);">Para presentar a gerencia: qué capacidad necesitas para alcanzar cobertura en diferentes plazos.</p>
        <table class="u-cards tp-table">
            <thead><tr><th>Capacidad</th><th>Semanas a 100%</th><th>Pruebas Total</th><th>Cobertura Sem 8</th><th>Cobertura Sem 16</th><th>Cobertura Sem 26</th></tr></thead>
            <tbody>
                ${[4, 6, 8, 10, 12, 15, 20].map(cap => {
                    const s = tpRunSimulation(cap, 26);
                    const s8 = tpRunSimulation(cap, 8);
                    const s16 = tpRunSimulation(cap, 16);
                    return `
                        <tr style="${cap === simCap ? 'background:rgba(245,158,11,0.1);' : ''}">
                            <td style="font-weight:700;${cap===simCap?'color:var(--tp-amber);':''}">${cap}/sem${cap===tpState.capacity?' (actual)':''}</td>
                            <td style="font-weight:700;color:${s.weeksTo100<=26?'var(--tp-green)':'var(--tp-red)'};">${s.weeksTo100<=26?s.weeksTo100:'>26'}</td>
                            <td>${s.totalTestsNeeded}</td>
                            <td>${s8.coverageAtEnd}%</td>
                            <td>${s16.coverageAtEnd}%</td>
                            <td>${s.coverageAtEnd}%</td>
                        </tr>
                    `;
                }).join('')}
            </tbody>
        </table>
    </div>
    `;
}

/**
 * [v23.1] El simulador dejó de tener su propio lazo greedy.
 *
 * Antes elegía "las de más déficit por score" y nada más: no conocía la cuota de la
 * cola, ni los filtros de la semana, ni la caducidad, ni la disponibilidad. O sea que
 * su curva prometía una cobertura que el generador real NO iba a producir — el peor
 * tipo de simulador, el que miente con confianza. Ahora corre el MISMO
 * `tpSelectWeeklyItems` semana a semana vía `tpPlanHorizon`.
 *
 * `capacity` sigue siendo el número que el usuario teclea en el Simulador (esa
 * pantalla es un "¿y si tuviera N por semana?"), así que se pasa como override.
 */
function tpRunSimulation(capacity, maxWeeks) {
    const analysis = tpGetAnalysis();
    const totalConfigs = analysis.length;
    const totalRequired = analysis.reduce((s,a) => s + a.required, 0);
    const currentTested = analysis.reduce((s,a) => s + a.testedN, 0);
    const currentOk = analysis.filter(a => a.status === 'ok').length;
    const currentCoverage = totalConfigs > 0 ? Math.round((currentOk / totalConfigs) * 100) : 0;
    const totalDeficit = Math.max(0, totalRequired - currentTested);

    var H = tpPlanHorizon({
        weeks: maxWeeks,
        startDate: (typeof localToday === 'function') ? localToday() : '',
        capacity: capacity,
        // La simulación es un "¿cuántas semanas me toma?", no un calendario: marcar
        // una semana como no disponible en Recuperación no debe deformar la curva.
        respectAvailability: false,
        selectOpts: { dryRun: true }
    });

    const curve = [];
    let weeksTo100 = maxWeeks + 1;
    var rolling = (tpState.testedList || []).slice();

    H.weeks.forEach(function(w, i) {
        rolling = w.sel ? w.sel.tested : rolling;
        var ok = _tpAnalyze(rolling).filter(function(a) { return a.required > 0 ? a.deficit === 0 : true; }).length;
        var pct = totalConfigs > 0 ? Math.round((ok / totalConfigs) * 100) : 0;
        curve.push({ week: i + 1, pct: pct, ok: ok, planned: w.items.length });
        if (pct >= 100 && weeksTo100 > maxWeeks) weeksTo100 = i + 1;
    });

    const coverageAtEnd = curve.length > 0 ? curve[curve.length - 1].pct : currentCoverage;
    return { totalTestsNeeded: totalDeficit, currentCoverage, coverageAtEnd, weeksTo100, curve };
}



// ╔══════════════════════════════════════════════════════════════════════╗
// ║  [2.32.0] CALENDARIO DE PRUEBAS — cada prueba en su DÍA DE PRUEBA     ║
// ╚══════════════════════════════════════════════════════════════════════╝
// El calendario anterior ponía lo completado en el día en que se palomeó o liberó
// (`completedDate`), lo pendiente en el día en que se GENERÓ el plan, y leía
// 'YYYY-MM-DD' con `new Date()` (UTC): en México toda prueba salía un día antes.
// Ahora hay UNA definición de "prueba realizada el día X" y la usan el calendario del
// Plan, el de Datos y el libro de auditoría (.xlsx).

/** 'YYYY-MM-DD' + días → 'YYYY-MM-DD', sin zona horaria. PURA. */
function tpIsoAddDays(iso, n) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
    if (!m) return null;
    var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + (n || 0)));
    return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
}

/** Día de la semana (0 = domingo) de 'YYYY-MM-DD', sin zona horaria. PURA. */
function tpIsoWeekday(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
    return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay() : null;
}

/** La fecha de un día del plan: `weekDate` es el lunes y 'dom' cierra la semana. PURA. */
function tpWeekDayIso(weekDate, dayKey) {
    var off = TP_DAY_ORDER.indexOf(dayKey);
    if (off < 0 || !weekDate) return null;
    return tpIsoAddDays(weekDate, off === 0 ? 6 : off - 1);
}

/**
 * Nombre CORTO y ÚNICO de una familia (todos los campos de tpFamilyKeyForCfg, carrocería
 * incluida — `tpFamilyLabel` no la trae y 5DR/WGN chocaban). Es el texto de la lista
 * desplegable del libro de auditoría, así que se puede teclear. PURA.
 */
function tpFamilyShortLabel(cfg) {
    if (!cfg) return '';
    var nz = function(v) { v = String(v == null ? '' : v).trim(); return (v && v !== '0') ? v : ''; };
    var eng = nz(cfg.eng).replace(/^(\d{3,4})\s*cc\b\s*/i, function(_, n) { return (Number(n) / 1000).toFixed(1) + ' '; }).trim();
    var my = nz(cfg.my), m = /^(\d{2,4})/.exec(my);
    var ep = nz(cfg.ep);
    var parts = [nz(cfg.mod), eng, nz(cfg.engpkg), ep === 'MILD HEV' ? 'MHEV' : ep, nz(cfg.tx),
                 m ? 'MY' + m[1] : my, nz(cfg.reg), nz(cfg.body)];
    return parts.filter(Boolean).join(' ');
}

/** La configuración (forma de planData) de un vehículo, con la norma normalizada. */
function _tpCalVehicleCfg(v) {
    var c = typeof _tpVehicleCfg === 'function' ? _tpVehicleCfg(v) : null;
    if (c && c.mod) return c;
    var row = Object.assign({ codigo_config_text: (v && v.configCode) || 'sin-codigo' }, (v && v.config) || {});
    return tpCfgFromCatalogRow(row);
}

/** ¿Este vehículo ya es una prueba REALIZADA? (no: registrado, en operación, histórico rechazado) */
function _tpCalVehicleTested(v, today) {
    if (!v) return false;
    if (v.status === 'archived' || v.status === 'pending-approval' || v.status === 'ready-release') return true;
    if (v.status === 'historico') return !(v.historic && v.historic.state === 'rechazado');
    // En prueba: cuenta una vez que su día de prueba llegó (la prueba ya ocurrió o está ocurriendo).
    if (v.status === 'testing') {
        var d = String((v.testData || {}).testDatetime || '').slice(0, 10);
        return !!d && d <= today;
    }
    return false;
}

/**
 * LA definición de "pruebas realizadas por día". La fecha es SIEMPRE la de la PRUEBA
 * (`testData.testDatetime`), nunca la de liberación, aprobación o archivo: una prueba
 * del martes aprobada el jueves sale el martes y sólo el martes.
 *
 *  · Fuente 1 — db.vehicles (manda): archivados, en aprobación, liberados, en prueba con
 *    su día ya llegado e históricos no rechazados. Sin `testDatetime` → `undated`
 *    (se declara, no se inventa un día).
 *  · Fuente 2 — testedList, SÓLO las filas sin vehículo en db (capturadas a mano o
 *    importadas). Una declaración del plan va al día de prueba de su fila
 *    (weekDate + testDay), no al día en que se palomeó.
 *
 * `fromIso`/`toIso` (opcionales, inclusivos) acotan `all`/`byDay`; `undated` se devuelve
 * completo. Devuelve {byDay:{iso:[test]}, all:[test], undated:[test]}.
 * test = {date, familyKey, familyShort, configCode, vin, purpose, status, source, vehicleId, declared}
 */
function tpCalendarTests(fromIso, toIso, opts) {
    // [3.24.0] opts.datedOnly: solo lo fechado dentro del rango (sin la lista de sin fecha).
    // El rango se revisa ANTES de armar la configuración: es lo caro y casi todo queda fuera.
    var datedOnly = !!(opts && opts.datedOnly);
    var outOfRange = function(d) { return /^\d{4}-\d{2}-\d{2}$/.test(d) ? ((fromIso && d < fromIso) || (toIso && d > toIso)) : datedOnly; };
    var today = (typeof localToday === 'function') ? localToday() : new Date().toISOString().slice(0, 10);
    var vehicles = (typeof db !== 'undefined' && db && Array.isArray(db.vehicles)) ? db.vehicles : [];
    var tombs = (typeof db !== 'undefined' && db && Array.isArray(db.deletedVehicles)) ? db.deletedVehicles : [];
    var all = [], undated = [];
    var dbIds = {}, dbVins = {};
    var fam = function(cfg) {
        return cfg ? { familyKey: tpFamilyKeyForCfg(cfg), familyShort: tpFamilyShortLabel(cfg) } : { familyKey: '', familyShort: '' };
    };
    var push = function(t) {
        _tpCalReqNote(t);
        if (!t.date) { undated.push(t); return; }
        if (fromIso && t.date < fromIso) return;
        if (toIso && t.date > toIso) return;
        all.push(t);
    };

    vehicles.forEach(function(v) {
        if (!v) return;
        if (v.id != null) dbIds[String(v.id)] = true;
        if (v.vin) dbVins[v.vin] = true;
        if (tombs.length && typeof vehicleIsTombstoned === 'function' && vehicleIsTombstoned(v, tombs)) return;
        if (!_tpCalVehicleTested(v, today)) return;
        var td = v.testData || {};
        var d = String(td.testDatetime || '').slice(0, 10);
        if (outOfRange(d)) return;
        var cfg = _tpCalVehicleCfg(v);
        var f = fam(cfg);
        push({
            date: /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null,
            familyKey: f.familyKey, familyShort: f.familyShort,
            configCode: v.configCode || (cfg && cfg.desc !== 'sin-codigo' ? cfg.desc : '') || '',
            vin: v.vin || '', purpose: v.purpose || td.purpose || '',
            status: v.status === 'historico' ? 'historico-' + ((v.historic && v.historic.state) || 'pendiente') : v.status,
            source: v.status === 'historico' ? 'vets-historico' : 'cascade',
            vehicleId: v.id, declared: false
        });
    });

    var itemDay = {};   // planId|uid → fecha de prueba de la fila
    (tpState.weeklyPlans || []).forEach(function(p) {
        if (!p) return;
        var pid = tpPlanId(p);
        (p.items || []).forEach(function(it, i) {
            if (!it || !it.testDay) return;
            var iso = tpWeekDayIso(p.weekDate, it.testDay);
            if (!iso) return;
            if (it.uid) itemDay[pid + '|' + it.uid] = iso;
            itemDay[pid + '|#' + i] = iso;
        });
    });

    (tpState.testedList || []).forEach(function(t) {
        if (!t) return;
        var vid = tpTestedVehicleId(t), vin = tpTestedVin(t);
        if (vid != null && dbIds[String(vid)]) return;   // ya cuenta por su vehículo
        if (vin && dbVins[vin]) return;
        if (vin && tombs.some(function(x) { return x && x.vin === vin && (vid == null || String(x.id) === String(vid)); })) return;
        var declared = tpTestedIsDeclared(t);
        var date = null;
        if (declared && t.planId) date = itemDay[t.planId + '|' + t.itemUid] || itemDay[t.planId + '|#' + t.itemIdx] || null;
        if (!date) date = /^\d{4}-\d{2}-\d{2}/.test(String(t.date || '')) ? String(t.date).slice(0, 10) : null;
        if (outOfRange(date || '')) return;
        var cfg = tpConfigByDesc(t.configText);
        var f = fam(cfg);
        push({
            date: date, familyKey: f.familyKey, familyShort: f.familyShort || String(t.configText || ''),
            configCode: t.configText || '', vin: vin || '', purpose: t.purpose || '',
            status: declared ? 'declarada' : 'registrada', source: t.source || 'manual',
            vehicleId: null, declared: declared
        });
    });

    var cmp = function(a, b) {
        return String(a.date || '').localeCompare(String(b.date || '')) ||
               a.familyShort.localeCompare(b.familyShort) || String(a.vin).localeCompare(String(b.vin));
    };
    all.sort(cmp); undated.sort(cmp);
    var byDay = {};
    all.forEach(function(t) { (byDay[t.date] = byDay[t.date] || []).push(t); });
    return { byDay: byDay, all: all, undated: undated };
}

/**
 * ¿La prueba acredita el REQ de emisiones? Misma regla que la cobertura
 * (tpTestedCountsForReq: propósito + sirve para CoP). Si no, `reqNote` dice por qué.
 */
function _tpCalReqNote(t) {
    if (!t) return;
    var row = { purpose: t.purpose || null, vehicleId: t.vehicleId, source: t.declared ? 'plan-manual' : t.source };
    t.countsForReq = (typeof tpTestedCountsForReq === 'function') ? tpTestedCountsForReq(row) : true;
    t.reqNote = '';
    if (!t.countsForReq) {
        t.reqNote = (typeof tpPurposeCountsForReq === 'function' && !tpPurposeCountsForReq(t.purpose))
            ? 'purpose' : 'cop-invalid';
    }
}

/**
 * Lo PLANEADO por día (no hecho todavía): filas pendientes del plan VIGENTE de cada semana
 * (tpWeekPlanFor), en su día de prueba. `proposal` = la semana no tiene plan aceptado.
 * Devuelve {iso:[{desc, familyShort, proposal, planId, uid}]}.
 */
function tpCalendarPlanned(fromIso, toIso) {
    var out = {}, vistos = {};
    (tpState.weeklyPlans || []).forEach(function(p) {
        if (!p || !p.weekDate || vistos[p.weekDate]) return;
        vistos[p.weekDate] = true;
        var r = tpWeekPlanFor(p.weekDate);
        if (!r) return;
        (r.plans || []).forEach(function(plan) {
            (plan.items || []).forEach(function(it) {
                if (!it || it.completed || !it.testDay) return;
                var iso = tpWeekDayIso(plan.weekDate, it.testDay);
                if (!iso || (fromIso && iso < fromIso) || (toIso && iso > toIso)) return;
                var cfg = tpConfigByDesc(it.desc);
                (out[iso] = out[iso] || []).push({ desc: it.desc, familyShort: cfg ? tpFamilyShortLabel(cfg) : it.desc,
                    proposal: !!r.proposal, planId: tpPlanId(plan), uid: it.uid || null });
            });
        });
    });
    return out;
}

/**
 * LA definición del REQ de una familia MES POR MES, sobre la producción ACUMULADA. PURA.
 * El volumen se acumula desde `hist` y cada mes pide lo que su acumulado agrega al REQ:
 * req_i = tpFamilyRequired(acum_i, tasa) − tpFamilyRequired(acum_{i−1}, tasa). Así la
 * suma del periodo es exactamente REQ(hist + Σ meses) − REQ(hist) — no se reparte a ojo.
 * El libro de auditoría escribe la misma regla como fórmula de Excel.
 */
function tpFamilyMonthlyRequired(vols, hist, rate) {
    var prevCum = Number(hist) || 0, prevReq = tpFamilyRequired(prevCum, rate);
    return (vols || []).map(function(v) {
        var cum = prevCum + (Number(v) || 0);
        var req = tpFamilyRequired(cum, rate);
        var out = Math.max(0, req - prevReq);
        prevCum = cum; prevReq = req;
        return out;
    });
}

// ── Calendario del Plan ──────────────────────────────────────────────────────

var _tpCalendarMonth = null; // { year, month } — null = el mes actual

function tpCalendarNav(delta) {
    if (!_tpCalendarMonth) {
        var now = new Date();
        _tpCalendarMonth = { year: now.getFullYear(), month: now.getMonth() };
    }
    _tpCalendarMonth.month += delta;
    if (_tpCalendarMonth.month > 11) { _tpCalendarMonth.month = 0; _tpCalendarMonth.year++; }
    if (_tpCalendarMonth.month < 0) { _tpCalendarMonth.month = 11; _tpCalendarMonth.year--; }
    tpRender();
}

/** [2.33.0] Zoom: del calendario a "Mi semana" de esa semana. */
function tpCalendarOpenWeek(iso) {
    var lunes = tpMondayIso(iso) || iso;
    window._tpBoardWeek = lunes;
    window._tpWeekDate = lunes;
    if (typeof tpBoardInvalidate === 'function') tpBoardInvalidate();
    if (typeof tabCacheInvalidate === 'function') tabCacheInvalidate('tp', 'tp-myweek');
    tpSwitchTab('tp-myweek');
    try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (e) {}
}

/** [2.33.0] Regresar del tablero al calendario, en el mes de esa semana. */
function tpCalendarOpenMonthOf(iso) {
    var m = /^(\d{4})-(\d{2})/.exec(String(iso || ''));
    _tpCalendarMonth = m ? { year: +m[1], month: +m[2] - 1 } : null;
    if (typeof tabCacheInvalidate === 'function') tabCacheInvalidate('tp', 'tp-calendar');
    tpSwitchTab('tp-calendar');
}

var TP_CAL_MONTHS = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];

function _tpCalMonthRange(year, month) {
    var from = year + '-' + String(month + 1).padStart(2, '0') + '-01';
    var last = new Date(year, month + 1, 0).getDate();
    return { from: from, to: year + '-' + String(month + 1).padStart(2, '0') + '-' + String(last).padStart(2, '0'), days: last };
}

/** [2.32.1] Los últimos 6 del VIN (el número de serie): con eso el laboratorio reconoce la unidad. */
var TP_VIN_TAIL = 6;
function _tpCalVinTail(vin) { vin = String(vin || '').trim(); return vin.length > TP_VIN_TAIL ? vin.slice(-TP_VIN_TAIL) : vin; }

function tpRenderCalendar(el) {
    var now = new Date();
    if (!_tpCalendarMonth) _tpCalendarMonth = { year: now.getFullYear(), month: now.getMonth() };
    var year = _tpCalendarMonth.year, month = _tpCalendarMonth.month;
    var rng = _tpCalMonthRange(year, month);
    var tests = tpCalendarTests(rng.from, rng.to);
    var planned = tpCalendarPlanned(rng.from, rng.to);
    var todayKey = (typeof localToday === 'function') ? localToday() : localDateStr(now);
    var nPlan = 0, nProp = 0;
    Object.keys(planned).forEach(function(k) { planned[k].forEach(function(p) { if (p.proposal) nProp++; else nPlan++; }); });
    var fams = {};
    tests.all.forEach(function(t) { fams[t.familyKey] = true; });

    var h = '<div class="tp-card tp-cal">';
    h += '<div class="tp-cal-head">' +
         '<button class="tp-btn tp-btn-ghost" onclick="tpCalendarNav(-1)" aria-label="Mes anterior">◀</button>' +
         '<div class="tp-cal-title"><div class="tp-cal-month">' + TP_CAL_MONTHS[month] + ' ' + year + '</div>' +
         '<div class="tp-cal-sub">Cada prueba sale en su <strong>día de prueba</strong>, no en el de liberación o aprobación.</div></div>' +
         '<button class="tp-btn tp-btn-ghost" onclick="tpCalendarNav(1)" aria-label="Mes siguiente">▶</button></div>';
    h += '<div class="tp-cal-actions">';
    if (year !== now.getFullYear() || month !== now.getMonth()) {
        h += '<button class="tp-btn tp-btn-ghost" onclick="_tpCalendarMonth=null;tpRender();">Ir a este mes</button>';
    }
    h += '<button class="tp-btn" id="tp-cal-xlsx" onclick="tpAuditXlsxExportOpen()">📤 Excel para auditoría</button>' +
         '<button class="tp-btn" id="tp-cal-png" onclick="tpCalendarImageExport()" title="El mes completo como imagen, con los nombres enteros">🖼️ Imagen del mes</button></div>';

    h += '<div class="tp-cal-metrics">' +
         '<div class="tp-metric"><div class="tp-metric-val tp-cal-ok">' + tests.all.length + '</div><div class="tp-metric-label">Pruebas realizadas</div></div>' +
         '<div class="tp-metric"><div class="tp-metric-val">' + Object.keys(fams).length + '</div><div class="tp-metric-label">Familias probadas</div></div>' +
         '<div class="tp-metric"><div class="tp-metric-val tp-cal-warn">' + nPlan + '</div><div class="tp-metric-label">Planeadas pendientes</div></div>' +
         '<div class="tp-metric"><div class="tp-metric-val tp-cal-dim">' + nProp + '</div><div class="tp-metric-label">En propuesta</div></div></div>';

    // [2.33.0] Una fila por SEMANA (lunes a domingo) con su ▸ al inicio: es la entrada a
    // "Mi semana" para esa semana (armar, mover, vincular). El calendario es la vista de
    // planeación; el tablero, su zoom.
    // [3.32.0] Sábado y domingo se angostan cuando el mes no tiene nada en ellos: el ancho se
    // lo llevan los días hábiles y los nombres de familia caben.
    var slimWe = !tpCalendarWeekendUsed(rng, tests.byDay, planned);
    h += '<div class="tp-cal-grid tp-cal-grid--weeks' + (slimWe ? ' tp-cal-grid--slimwe' : '') + '" role="grid">';
    h += '<div class="tp-cal-dow tp-cal-dow--wk" role="columnheader" aria-label="Semana"></div>';
    ['Lun','Mar','Mié','Jue','Vie','Sáb','Dom'].forEach(function(dn) { h += '<div class="tp-cal-dow" role="columnheader">' + dn + '</div>'; });
    for (var lunes = tpMondayIso(rng.from); lunes && lunes <= rng.to; lunes = tpIsoAddDays(lunes, 7)) {
        var vig = tpWeekPlanFor(lunes);
        var est = !vig ? '' : vig.accepted ? '✔' : '⏳';
        var estTxt = !vig ? 'sin plan' : vig.accepted ? 'plan aceptado' : 'propuesta sin aceptar';
        h += '<button type="button" class="tp-cal-wk' + (vig ? (vig.accepted ? ' tp-cal-wk--ok' : ' tp-cal-wk--prop') : '') + '" data-cal-week="' + lunes +
             '" aria-label="Abrir la semana del ' + lunes + ' (' + estTxt + ')" title="Abrir la semana del ' + lunes + ' (' + estTxt + ')" ' +
             'onclick="tpCalendarOpenWeek(\'' + lunes + '\')"><span class="tp-cal-wk-ico">▸</span>' +
             (est ? '<span class="tp-cal-wk-st">' + est + '</span>' : '') + '</button>';
        for (var i = 0; i < 7; i++) {
            var key = tpIsoAddDays(lunes, i);
            if (key < rng.from || key > rng.to) { h += '<div class="tp-cal-cell tp-cal-cell--out"></div>'; continue; }
            var d = +key.slice(8, 10);
            var dayTests = tests.byDay[key] || [], dayPlan = planned[key] || [];
            var cls = 'tp-cal-cell' + (key === todayKey ? ' tp-cal-cell--today' : '') + (i >= 5 ? ' tp-cal-cell--weekend' : '') +
                      (dayTests.length ? ' tp-cal-cell--has' : '');
            var label = d + ' de ' + TP_CAL_MONTHS[month].toLowerCase() + ': ' + dayTests.length + ' prueba(s) realizada(s), ' + dayPlan.length + ' planeada(s)';
            h += '<button type="button" class="' + cls + '" data-cal-day="' + key + '" aria-label="' + escapeHtml(label) + '" onclick="tpCalendarDayDetail(\'' + key + '\')">';
            h += '<span class="tp-cal-num">' + d + (dayTests.length ? '<span class="tp-cal-count">' + dayTests.length + '</span>' : '') + '</span>';
            var pills = dayTests.map(function(t) {
                return '<span class="tp-cal-pill tp-cal-pill--done" title="' + escapeHtml(t.familyShort + ' · ' + t.vin) + '">' +
                       escapeHtml(t.familyShort) + (t.vin ? ' · ' + escapeHtml(_tpCalVinTail(t.vin)) : '') + '</span>';
            }).concat(dayPlan.map(function(p) {
                return '<span class="tp-cal-pill ' + (p.proposal ? 'tp-cal-pill--prop' : 'tp-cal-pill--plan') + '" title="' +
                       escapeHtml((p.proposal ? 'Propuesta: ' : 'Planeada: ') + p.desc) + '">' + escapeHtml(p.familyShort) + '</span>';
            }));
            h += pills.slice(0, TP_CAL_PILLS_MAX).join('');
            if (pills.length > TP_CAL_PILLS_MAX) h += '<span class="tp-cal-more">+' + (pills.length - TP_CAL_PILLS_MAX) + '</span>';
            h += '</button>';
        }
    }
    h += '</div>';

    h += '<div class="tp-cal-legend"><span><i class="tp-cal-dot tp-cal-dot--done"></i> Realizada (día de prueba)</span>' +
         '<span><i class="tp-cal-dot tp-cal-dot--plan"></i> Planeada, pendiente</span>' +
         '<span><i class="tp-cal-dot tp-cal-dot--prop"></i> En una propuesta sin aceptar</span>' +
         '<span><b>▸</b> abre la semana para armarla y mover pruebas (✔ aceptada · ⏳ propuesta)</span></div>';
    if (tests.undated.length) {
        h += '<p class="tp-cal-undated">⚠️ ' + tests.undated.length + ' prueba' + (tests.undated.length === 1 ? '' : 's') +
             ' sin fecha de prueba no aparece' + (tests.undated.length === 1 ? '' : 'n') + ' en el calendario: ' +
             tests.undated.slice(0, 6).map(function(t) {
                 var lbl = escapeHtml(t.vin || t.configCode || '?');
                 return (t.vehicleId != null && typeof fichaLinkHTML === 'function') ? fichaLinkHTML('vehiculo', t.vehicleId, lbl) : lbl;
             }).join(', ') + (tests.undated.length > 6 ? '…' : '') + '. Captura su fecha de prueba en Operación o en Historial → 📝 Completar.</p>';
    }
    h += '</div><div id="tp-calendar-detail"></div>';
    el.innerHTML = h;
}

/** [3.32.0] Cuántas pruebas se ven por día en el calendario antes de "+N" (el resto, en el detalle). */
var TP_CAL_PILLS_MAX = 6;

/** [3.32.0] ¿El mes tiene algo en sábado o domingo? PURA (fechas 'AAAA-MM-DD'). */
function tpCalendarWeekendUsed(rng, byDay, planned) {
    var has = function(map) {
        return Object.keys(map || {}).some(function(k) {
            if (k < rng.from || k > rng.to || !(map[k] && map[k].length)) return false;
            var wd = tpIsoWeekday(k);   // 0 = domingo … 6 = sábado
            return wd === 0 || wd === 6;
        });
    };
    return has(byDay) || has(planned);
}

// ── [3.32.0] El mes como imagen ──────────────────────────────────────────────
// Se dibuja con Canvas a partir de los MISMOS datos del calendario (tpCalendarTests y
// tpCalendarPlanned), no se fotografía la pantalla: así sale con los nombres completos sin
// importar el ancho del equipo, y no depende de ninguna librería de un CDN (la red del
// laboratorio los bloquea).

/** Los datos del mes para la imagen. PURA respecto al DOM. */
function tpCalendarImageModel(year, month) {
    var rng = _tpCalMonthRange(year, month);
    var tests = tpCalendarTests(rng.from, rng.to);
    var planned = tpCalendarPlanned(rng.from, rng.to);
    var days = {}, fams = {}, nPlan = 0, nProp = 0;
    Object.keys(tests.byDay || {}).forEach(function(k) {
        (tests.byDay[k] || []).forEach(function(t) {
            fams[t.familyKey] = true;
            (days[k] = days[k] || []).push({ kind: 'done', text: (t.familyShort || t.configCode || '?') + (t.vin ? ' · ' + _tpCalVinTail(t.vin) : '') });
        });
    });
    Object.keys(planned).forEach(function(k) {
        planned[k].forEach(function(p) {
            if (p.proposal) nProp++; else nPlan++;
            (days[k] = days[k] || []).push({ kind: p.proposal ? 'prop' : 'plan', text: p.familyShort || p.desc });
        });
    });
    return { year: year, month: month, title: TP_CAL_MONTHS[month] + ' ' + year, rng: rng, days: days,
             slimWeekend: !tpCalendarWeekendUsed(rng, tests.byDay, planned),
             totals: { done: tests.all.length, fams: Object.keys(fams).length, plan: nPlan, prop: nProp, undated: tests.undated.length } };
}

/** Parte un texto en renglones que caben en `maxW`. `measure(texto)` da el ancho. PURA. */
function tpCalWrap(text, maxW, measure) {
    var out = [], line = '';
    String(text || '').split(/\s+/).filter(Boolean).forEach(function(w) {
        var tryLine = line ? line + ' ' + w : w;
        if (measure(tryLine) <= maxW) { line = tryLine; return; }
        if (line) out.push(line);
        // Una palabra más ancha que la celda se corta por letras.
        line = '';
        var chunk = '';
        w.split('').forEach(function(ch) {
            if (measure(chunk + ch) > maxW && chunk) { out.push(chunk); chunk = ch; } else chunk += ch;
        });
        line = chunk;
    });
    if (line) out.push(line);
    return out.length ? out : [''];
}

var TP_CAL_IMG = { W: 1800, pad: 28, head: 96, legend: 56, dow: 32, wk: 0, gap: 6, cellPad: 8, dayH: 24, lineH: 19, pillGap: 4,
                   font: '15px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif', minRow: 72, weW: 0.35 };

/**
 * El acomodo de la imagen: columnas, alto de cada semana y renglones de cada pastilla. PURA.
 * `measure(texto)` mide con la letra de las pastillas (en la app, el contexto del canvas).
 */
function tpCalendarImageLayout(model, measure, cfg) {
    cfg = cfg || TP_CAL_IMG;
    var inner = cfg.W - 2 * cfg.pad;
    var weights = [1, 1, 1, 1, 1, model.slimWeekend ? cfg.weW : 1, model.slimWeekend ? cfg.weW : 1];
    var sumW = weights.reduce(function(a, b) { return a + b; }, 0);
    var colsW = inner - cfg.gap * 6;
    var cols = [], x = cfg.pad;
    weights.forEach(function(w) { var cw = colsW * w / sumW; cols.push({ x: x, w: cw }); x += cw + cfg.gap; });
    var weeks = [], y = cfg.pad + cfg.head + cfg.dow;
    for (var lunes = tpMondayIso(model.rng.from); lunes && lunes <= model.rng.to; lunes = tpIsoAddDays(lunes, 7)) {
        var cells = [], rowH = cfg.minRow;
        for (var i = 0; i < 7; i++) {
            var key = tpIsoAddDays(lunes, i);
            var inMonth = key >= model.rng.from && key <= model.rng.to;
            var textW = cols[i].w - 2 * cfg.cellPad - 8;
            var pills = (inMonth ? (model.days[key] || []) : []).map(function(it) {
                return { kind: it.kind, lines: tpCalWrap(it.text, textW, measure) };
            });
            var h = cfg.cellPad * 2 + cfg.dayH;
            pills.forEach(function(p) { h += p.lines.length * cfg.lineH + 6 + cfg.pillGap; });
            rowH = Math.max(rowH, h);
            cells.push({ key: key, day: +key.slice(8, 10), inMonth: inMonth, weekend: i >= 5, pills: pills });
        }
        weeks.push({ y: y, h: rowH, cells: cells });
        y += rowH + cfg.gap;
    }
    return { W: cfg.W, H: y + cfg.legend + cfg.pad, cols: cols, weeks: weeks, cfg: cfg };
}

var TP_CAL_IMG_COLORS = {
    done: { bg: '#dcfce7', fg: '#166534' }, plan: { bg: '#fef3c7', fg: '#92400e' }, prop: { bg: '#f1f5f9', fg: '#475569', dash: true },
    cell: '#ffffff', cellHas: '#f0fdf4', weekend: '#f8fafc', out: '#f1f5f9', border: '#cbd5e1', text: '#0f172a', muted: '#64748b'
};

function _tpCalImgRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
}

/** Dibuja el mes en un canvas nuevo y lo devuelve. */
function tpCalendarImageCanvas(year, month) {
    var model = tpCalendarImageModel(year, month);
    var cfg = TP_CAL_IMG, C = TP_CAL_IMG_COLORS;
    var probe = document.createElement('canvas').getContext('2d');
    probe.font = cfg.font;
    var L = tpCalendarImageLayout(model, function(t) { return probe.measureText(t).width; }, cfg);
    var scale = 2;   // nítida al imprimir o al pegar en un correo
    var cv = document.createElement('canvas');
    cv.width = L.W * scale; cv.height = L.H * scale;
    var ctx = cv.getContext('2d');
    ctx.scale(scale, scale);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, L.W, L.H);
    ctx.textBaseline = 'top';
    // Encabezado
    ctx.fillStyle = C.text; ctx.font = 'bold 30px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
    ctx.fillText('Plan de pruebas — ' + model.title, cfg.pad, cfg.pad);
    ctx.fillStyle = C.muted; ctx.font = '16px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
    var t = model.totals;
    ctx.fillText(t.done + ' pruebas realizadas · ' + t.fams + ' familias probadas · ' + t.plan + ' planeadas pendientes · ' +
                 t.prop + ' en propuesta' + (t.undated ? ' · ' + t.undated + ' sin fecha de prueba (no aparecen)' : ''), cfg.pad, cfg.pad + 42);
    ctx.fillText('KIA EmLab · cada prueba en su día de prueba · generado ' + (typeof localToday === 'function' ? localToday() : ''), cfg.pad, cfg.pad + 64);
    // Días de la semana
    ctx.fillStyle = C.muted; ctx.font = 'bold 15px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
    ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].forEach(function(dn, i) {
        var c = L.cols[i];
        ctx.fillText(dn, c.x + c.w / 2 - ctx.measureText(dn).width / 2, cfg.pad + cfg.head + 6);
    });
    // Semanas
    L.weeks.forEach(function(wk) {
        wk.cells.forEach(function(cell, i) {
            var c = L.cols[i];
            ctx.fillStyle = !cell.inMonth ? C.out : cell.pills.some(function(p) { return p.kind === 'done'; }) ? C.cellHas : cell.weekend ? C.weekend : C.cell;
            _tpCalImgRect(ctx, c.x, wk.y, c.w, wk.h, 8); ctx.fill();
            ctx.strokeStyle = C.border; ctx.lineWidth = 1; ctx.setLineDash([]); ctx.stroke();
            if (!cell.inMonth) return;
            ctx.fillStyle = C.text; ctx.font = 'bold 16px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
            ctx.fillText(String(cell.day), c.x + cfg.cellPad, wk.y + cfg.cellPad);
            var y = wk.y + cfg.cellPad + cfg.dayH;
            ctx.font = cfg.font;
            cell.pills.forEach(function(p) {
                var col = C[p.kind] || C.plan;
                var ph = p.lines.length * cfg.lineH + 6;
                _tpCalImgRect(ctx, c.x + cfg.cellPad - 2, y, c.w - 2 * cfg.cellPad + 4, ph, 5);
                ctx.fillStyle = col.bg; ctx.fill();
                if (col.dash) { ctx.setLineDash([4, 3]); ctx.strokeStyle = C.border; ctx.stroke(); ctx.setLineDash([]); }
                ctx.fillStyle = col.fg;
                p.lines.forEach(function(line, j) { ctx.fillText(line, c.x + cfg.cellPad + 2, y + 3 + j * cfg.lineH); });
                y += ph + cfg.pillGap;
            });
        });
    });
    // Leyenda
    var ly = L.H - cfg.pad - 24, lx = cfg.pad;
    ctx.font = '15px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
    [['done', 'Realizada (día de prueba) · VIN corto'], ['plan', 'Planeada, pendiente'], ['prop', 'En una propuesta sin aceptar']].forEach(function(it) {
        var col = C[it[0]];
        _tpCalImgRect(ctx, lx, ly, 22, 18, 4); ctx.fillStyle = col.bg; ctx.fill();
        ctx.strokeStyle = C.border; ctx.setLineDash(col.dash ? [4, 3] : []); ctx.stroke(); ctx.setLineDash([]);
        ctx.fillStyle = C.text; ctx.fillText(it[1], lx + 30, ly + 1);
        lx += 30 + ctx.measureText(it[1]).width + 36;
    });
    return cv;
}

/** Descarga el mes que se ve en el calendario como PNG. */
function tpCalendarImageExport() {
    try {
        var now = new Date();
        var m = _tpCalendarMonth || { year: now.getFullYear(), month: now.getMonth() };
        var cv = tpCalendarImageCanvas(m.year, m.month);
        var name = 'plan-pruebas-' + m.year + '-' + String(m.month + 1).padStart(2, '0') + '.png';
        cv.toBlob(function(blob) {
            if (!blob) { showToast('No se pudo crear la imagen en este equipo.', 'error'); return; }
            var a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = name;
            document.body.appendChild(a); a.click();
            setTimeout(function() { try { URL.revokeObjectURL(a.href); a.remove(); } catch (e) {} }, 1500);
            showToast('🖼️ Imagen descargada: ' + name, 'success');
        }, 'image/png');
    } catch (e) {
        console.error('tpCalendarImageExport:', e);
        showToast('No se pudo crear la imagen: ' + e.message, 'error');
    }
}

function tpCalendarDayDetail(dateKey) {
    var detailEl = document.getElementById('tp-calendar-detail');
    if (!detailEl) return;
    var p = dateKey.split('-');
    var dateLabel = parseInt(p[2], 10) + '/' + parseInt(p[1], 10) + '/' + p[0];
    var tests = (tpCalendarTests(dateKey, dateKey).byDay[dateKey]) || [];
    var planned = tpCalendarPlanned(dateKey, dateKey)[dateKey] || [];
    var total = tests.length + planned.length;
    var h = '<div class="tp-card tp-cal-detail">';
    var abrir = '<div class="tp-cal-detail-acts"><button class="tp-btn tp-btn-primary" id="tp-cal-open-week" onclick="tpCalendarOpenWeek(\'' + dateKey + '\')">📅 Abrir la semana</button></div>';
    if (!total) {
        h += '<p class="tp-cal-empty">Sin pruebas el ' + dateLabel + '.</p>' + abrir + '</div>';
    } else {
        h += '<div class="tp-card-title"><span>📋 ' + dateLabel + ' — ' + tests.length + ' realizada' + (tests.length === 1 ? '' : 's') +
             (planned.length ? ', ' + planned.length + ' planeada' + (planned.length === 1 ? '' : 's') : '') + '</span></div>';
        tests.forEach(function(t) {
            var vin = escapeHtml(t.vin || '—');
            var stLbl = (typeof CONFIG !== 'undefined' && CONFIG.statusLabels && CONFIG.statusLabels[t.status]) ||
                        (t.status === 'declarada' ? 'Declarada en el plan (sin vehículo)' : t.status === 'registrada' ? 'Registrada a mano' :
                         /^historico/.test(t.status) ? 'Histórico (VETS)' : t.status);
            h += '<div class="tp-cal-row"><span class="tp-cal-dot tp-cal-dot--done"></span><div class="tp-cal-row-main">' +
                 '<div class="tp-cal-row-title">' + escapeHtml(t.familyShort || t.configCode || '?') + '</div>' +
                 '<div class="tp-cal-row-sub">VIN ' + ((t.vehicleId != null && typeof fichaLinkHTML === 'function') ? fichaLinkHTML('vehiculo', t.vehicleId, vin) : vin) +
                 ' · ' + escapeHtml(stLbl) + (t.purpose ? ' · ' + escapeHtml(typeof uiLabel === 'function' ? uiLabel('purpose', t.purpose) : t.purpose) : '') + '</div></div></div>';
        });
        planned.forEach(function(x) {
            h += '<div class="tp-cal-row"><span class="tp-cal-dot ' + (x.proposal ? 'tp-cal-dot--prop' : 'tp-cal-dot--plan') + '"></span><div class="tp-cal-row-main">' +
                 '<div class="tp-cal-row-title">' + escapeHtml(x.familyShort) + '</div>' +
                 '<div class="tp-cal-row-sub">' + (x.proposal ? 'En una propuesta sin aceptar' : 'Planeada, pendiente') + ' · ' + escapeHtml(x.desc) + '</div></div></div>';
        });
        h += abrir + '</div>';
    }
    detailEl.innerHTML = h;
    try { detailEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) {}
}


// ╔══════════════════════════════════════════════════════════════════════╗
// ║  [2.32.0] LIBRO DE AUDITORÍA (.xlsx) — el plan de pruebas en Excel    ║
// ╚══════════════════════════════════════════════════════════════════════╝
// Reemplaza el Excel que el laboratorio armaba a mano en 2025 (una hoja por mes con
// familias + calendario). Dos piezas:
//  · tpAuditXlsxModel(opts) — junta los datos de la plataforma (o nada, si es plantilla).
//  · tpAuditXlsxSpec(model) — PURA: el modelo → el libro (hojas, fórmulas, estilos).
// La plantilla en blanco y el archivo exportado salen de la MISMA función: por eso son
// idénticos y el laboratorio puede llenar a mano un año entero con el mismo formato.
// El libro va en INGLÉS (decisión del laboratorio: lo lee un auditor).

var TP_AUDIT_ACTIVITIES = ['Quality Checks', 'Preconditioning', 'Development Testing', 'Correlation',
    'Dyno Calibration', 'Equipment Maintenance', 'Training', 'Holiday',
    // [3.24.0] Los motivos de un bloque de la celda sin prueba (TP_BLOCK_REASONS[].audit).
    'Project', 'No vehicle', 'Cell out of service', 'Invalid / repeated test', 'No staff / training'];
var TP_AUDIT_EXTRA_ROWS = 15;   // renglones en blanco para familias que el laboratorio agregue a mano
var TP_AUDIT_SLOTS = 6;         // renglones por día en el calendario (la exportación crece si hace falta)
var TP_AUDIT_MAX_MONTHS = 24;
var _TP_AUDIT_MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
var _TP_AUDIT_MON_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
var _TP_AUDIT_PURPOSE = { 'Correlacion': 'Correlation', 'Investigacion': 'Investigation', 'COP-Emisiones': 'CoP Emissions',
    'EO-Emisiones': 'EO Emissions', 'COP-OBD2': 'CoP OBD II', 'EO-OBD2': 'EO OBD II', 'ND-Emisiones': 'ND Emissions', 'ND-OBD2': 'ND OBD II' };
var _TP_AUDIT_STATUS = { 'archived': 'Approved (archived)', 'pending-approval': 'Released, awaiting approval',
    'ready-release': 'Tested, to be released', 'testing': 'In test', 'historico-pendiente': 'Historic (VETS), to be confirmed',
    'historico-confirmado': 'Historic (VETS), confirmed', 'declarada': 'Declared in the plan (no vehicle)', 'registrada': 'Recorded manually' };
var _TP_AUDIT_SOURCE = { 'cascade': 'Cascade', 'vets-historico': 'VETS import', 'plan-manual': 'Plan (manual)', 'cop15-auto': 'Cascade',
    'manual': 'Manual' };

/** Los meses de 'YYYY-MM' a 'YYYY-MM' (inclusivo, tope 24). PURA. */
function tpAuditMonths(fromYm, toYm) {
    var a = /^(\d{4})-(\d{2})$/.exec(String(fromYm || '')), b = /^(\d{4})-(\d{2})$/.exec(String(toYm || ''));
    if (!a || !b) return [];
    var y = +a[1], m = +a[2] - 1, end = (+b[1]) * 12 + (+b[2] - 1), out = [];
    while (y * 12 + m <= end && out.length < TP_AUDIT_MAX_MONTHS) {
        var mm = String(m + 1).padStart(2, '0');
        var last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
        out.push({ y: y, m: m, ym: y + '-' + mm, label: _TP_AUDIT_MON[m] + '-' + String(y % 100).padStart(2, '0'),
                   name: _TP_AUDIT_MON_LONG[m] + ' ' + y, from: y + '-' + mm + '-01', to: y + '-' + mm + '-' + String(last).padStart(2, '0') });
        m++; if (m > 11) { m = 0; y++; }
    }
    return out;
}

/** La etiqueta de una prueba en el calendario: la familia, y entre corchetes si NO acredita el REQ. */
function _tpAuditTestLabel(t) {
    var base = t.familyShort || t.configCode || '?';
    if (t.countsForReq === false) {
        base += ' [' + (t.reqNote === 'purpose' ? (_TP_AUDIT_PURPOSE[t.purpose] || t.purpose || 'not emissions') : 'not CoP-valid') + ']';
    }
    return base;
}

/** [2.36.0] Qué regla usa una familia del libro, en inglés y dicho completo. PURA. */
function _tpAuditRuleText(f) {
    var nr = Object.keys(f.noRuleRgns || {}).filter(Boolean);
    if (f.excluded) return 'NOT COUNTED — family excluded in the platform (Plan → Families)' + (f.excluded.reason ? ': ' + f.excluded.reason : '');
    if (!f.rate || f.rate.none) return 'NOT COUNTED — no rule for its region/regulation (Plan → Rules)';
    return (f.rate.mixed ? 'Weighted: ' : '') + f.rate.labels.join(' + ') +
           (nr.length ? ' · not counted (no rule): ' + nr.join(', ') : '');
}

/**
 * Los datos del libro. `opts` = {from:'YYYY-MM', to:'YYYY-MM', template:boolean, generated:'YYYY-MM-DD'}.
 * Plantilla = todas las familias del catálogo, sin producción, sin pruebas, sin plan.
 */
function tpAuditXlsxModel(opts) {
    opts = opts || {};
    var months = tpAuditMonths(opts.from, opts.to);
    var template = !!opts.template;
    var model = { template: template, months: months, families: [], tests: [], undated: [], planned: [], blocks: [], blockEntries: [],
                  activities: TP_AUDIT_ACTIVITIES.slice(), generated: opts.generated || '',
                  appVersion: (typeof APP_VERSION !== 'undefined') ? APP_VERSION : '' };
    if (!months.length) return model;
    var pFrom = months[0].from, pTo = months[months.length - 1].to;
    var byShort = {}, list = [];
    var fam = function(cfg, short) {
        short = short || tpFamilyShortLabel(cfg);
        if (!short) return null;
        if (!byShort[short]) {
            byShort[short] = { short: short, key: cfg ? tpFamilyKeyForCfg(cfg) : '', reg: cfg ? (cfg.reg || '') : '', _cfg: cfg || null,
                               configs: 0, start: 0, vols: months.map(function() { return 0; }),
                               platformReq: null, hasVolume: false, hasPlan: false, _descs: {}, _rateItems: [],
                               uncounted: 0, noRuleRgns: {}, excluded: cfg ? tpFamilyReqExcluded(tpFamilyKeyForCfg(cfg)) : null };
            list.push(byShort[short]);
        }
        return byShort[short];
    };
    tpConfigCatalog().forEach(function(cfg) {
        var f = fam(cfg);
        if (f && cfg.desc && !f._descs[cfg.desc]) {
            f._descs[cfg.desc] = true; f.configs++;
            // [2.36.0] La tasa de la familia = la regla de su norma (Plan → Reglas), ponderada
            // por el volumen de todo el plan de producción — la misma que tpBuildFamilies.
            // Solo cuenta lo que tiene regla y cuya familia no está fuera del conteo.
            if (!cfg.paused) {
                var rule = tpReqRuleFor(cfg);
                if (rule.ratio > 0) {
                    f._rateItems.push({ vol: template ? 0 : (Number(cfg.total) || 0) + (Number(cfg.hist) || 0),
                                       ratio: rule.ratio, per: rule.per, label: rule.label });
                } else if (rule._matchType === 'sin-regla') {
                    f.noRuleRgns[cfg.rgn || '?'] = true;
                }
            }
        }
    });
    list.forEach(function(f) { f.rate = tpFamilyRate(f._rateItems); });

    if (!template) {
        // Producción: `cfg.m` está alineado con tpMonths(). Lo producido antes del periodo
        // se suma al arranque del acumulado (las pruebas ya exigidas no se vuelven a pedir).
        var labels = tpMonths().map(function(l) {
            var p = _tpParseMonthLabel(l);
            return p ? (2000 + p.yy) + '-' + String(p.mo).padStart(2, '0') : null;
        });
        (tpState.planData || []).forEach(function(cfg) {
            if (!cfg || cfg.paused) return;
            var f = fam(cfg);
            if (!f) return;
            // [2.36.0] La producción de lo que no cuenta (sin regla o familia fuera) NO entra
            // al acumulado: se declara aparte en la columna "Not counted".
            if (!(tpReqRuleFor(cfg).ratio > 0)) {
                f.uncounted += (Number(cfg.total) || 0) + (Number(cfg.hist) || 0);
                if (f.uncounted) f.hasVolume = true;
                return;
            }
            f.start += Number(cfg.hist) || 0;
            (cfg.m || []).forEach(function(v, i) {
                var ym = labels[i], n = Number(v) || 0;
                if (!ym || !n) return;
                if (ym < months[0].ym) f.start += n;
                else {
                    var k = months.findIndex(function(mo) { return mo.ym === ym; });
                    if (k >= 0) f.vols[k] += n;
                }
            });
            if (f.start || f.vols.some(Boolean)) f.hasVolume = true;
        });
        try {
            tpBuildFamilies().forEach(function(bf) {
                list.forEach(function(f) { if (f.key === bf.key) f.platformReq = bf.totalRequired; });
            });
        } catch (e) {}

        var cal = tpCalendarTests(pFrom, pTo);
        model.tests = cal.all.map(function(t) {
            var f = fam(t.familyKey ? tpConfigByDesc(t.configCode) : null, t.familyShort || t.configCode);
            return Object.assign({}, t, { label: _tpAuditTestLabel(t), family: f ? f.short : t.familyShort });
        });
        model.undated = cal.undated.map(function(t) { return Object.assign({}, t, { label: _tpAuditTestLabel(t) }); });

        // [2.32.1] Lo PENDIENTE de los planes ACEPTADOS va al calendario en su día de prueba,
        // SIN VIN: cuenta en Planned y no en Tested. Lo ya hecho no se repite: ya está como
        // prueba realizada (con VIN). Una fila vinculada a un vehículo que ya aparece como
        // prueba tampoco se repite.
        var enCal = {};
        model.tests.forEach(function(t) { if (t.vehicleId != null) enCal[String(t.vehicleId)] = true; });
        model.planned = [];
        var vistos = {};
        (tpState.weeklyPlans || []).forEach(function(p) {
            if (!p || !p.weekDate || vistos[p.weekDate]) return;
            vistos[p.weekDate] = true;
            var r = tpWeekPlanFor(p.weekDate);
            if (!r || !r.accepted) return;
            (r.plans || []).forEach(function(plan) {
                (plan.items || []).forEach(function(it) {
                    if (!it || !it.testDay || it.completed) return;
                    if (it.linkedVehicleId != null && enCal[String(it.linkedVehicleId)]) return;
                    var iso = tpWeekDayIso(plan.weekDate, it.testDay);
                    if (!iso || iso < pFrom || iso > pTo) return;
                    var cfg = tpConfigByDesc(it.desc);
                    var f = fam(cfg, cfg ? null : it.desc);
                    if (!f) return;
                    f.hasPlan = true;
                    var pt = { date: iso, familyShort: f.short, configCode: it.desc, vin: '', purpose: it.purpose || '',
                               countsForReq: !it.purpose || typeof tpPurposeCountsForReq !== 'function' || tpPurposeCountsForReq(it.purpose),
                               reqNote: 'purpose', planned: true };
                    pt.label = _tpAuditTestLabel(pt);
                    model.planned.push(pt);
                });
            });
        });
    }

    // [3.24.0] Los bloques de la celda de cada semana del periodo (hasta la semana que entra):
    // su motivo va al calendario como actividad y la bitácora completa a la hoja "Cell use".
    if (!template && typeof tpBlocksForWeek === 'function') {
        var lastWeek = tpIsoAddDays(tpMondayIso((typeof localToday === 'function') ? localToday() : pTo), 7);
        for (var wk = tpMondayIso(pFrom); wk && wk <= pTo && wk <= lastWeek; wk = tpIsoAddDays(wk, 7)) {
            var br = tpBlocksForWeek(wk);
            br.blocks.forEach(function(b) {
                if (b.iso < pFrom || b.iso > pTo) return;
                model.blocks.push(b);
                var R = (b.state === 'motivo' || b.state === 'auto') ? tpBlockReason(b.reason) : null;
                if (R) model.blockEntries.push({ date: b.iso, label: R.audit, vin: '', activity: true });
            });
        }
    }

    var active = function(f) {
        return f.hasVolume || f.hasPlan || model.tests.some(function(t) { return t.family === f.short; });
    };
    list.forEach(function(f) {
        if (!f.rate) f.rate = f._cfg ? tpFamilyRateForConfigs([f._cfg]) : tpFamilyRate([]);
        f.ruleText = _tpAuditRuleText(f);
        f._active = !template && active(f); delete f._descs; delete f._rateItems; delete f._cfg;
    });
    list.sort(function(a, b) { return (b._active - a._active) || a.short.localeCompare(b.short); });
    model.families = list;
    return model;
}

// ── El libro (PURO) ──────────────────────────────────────────────────────────

var _TP_AX = {
    title:  { font: { b: true, sz: 16, color: '1F2937' } },
    sub:    { font: { i: true, sz: 10, color: '4B5563' } },
    note:   { font: { sz: 10, color: '374151' }, align: { wrap: true, v: 'top' } },
    h2:     { font: { b: true, sz: 12, color: '1F3A5F' } },
    hdr:    { font: { b: true, color: 'FFFFFF' }, fill: '1F3A5F', border: 'thin', align: { h: 'center', v: 'center', wrap: true } },
    hdrL:   { font: { b: true, color: 'FFFFFF' }, fill: '1F3A5F', border: 'thin', align: { v: 'center', wrap: true } },
    fam:    { border: 'thin', align: { v: 'center' } },
    famIn:  { border: 'thin', fill: 'FFF9DB', align: { v: 'center' } },
    txt:    { border: 'thin', align: { h: 'center', v: 'center' } },
    input:  { border: 'thin', fill: 'FFF9DB', align: { h: 'center' }, numFmt: '#,##0' },
    rate:   { border: 'thin', fill: 'FFF9DB', align: { h: 'center' } },
    calc:   { border: 'thin', fill: 'F3F4F6', align: { h: 'center' }, numFmt: '#,##0' },
    pct:    { border: 'thin', fill: 'F3F4F6', align: { h: 'center' }, numFmt: '0%' },
    total:  { border: 'thin', fill: 'E5E7EB', font: { b: true }, align: { h: 'center' }, numFmt: '#,##0' },
    totalL: { border: 'thin', fill: 'E5E7EB', font: { b: true } },
    day:    { border: 'thin', fill: 'DBEAFE', font: { b: true, color: '1E3A8A' }, align: { h: 'center' }, numFmt: '[$-409]ddd d mmm' },
    dayOut: { border: 'thin', fill: 'F3F4F6', font: { color: '9CA3AF' }, align: { h: 'center' }, numFmt: '[$-409]ddd d mmm' },
    slot:   { border: 'thin', fill: 'FFFDF2', font: { sz: 9 }, align: { v: 'center', wrap: true } },
    slotV:  { border: 'thin', fill: 'FFFDF2', font: { sz: 9, color: '374151' }, align: { h: 'center', v: 'center' } },
    slotOut:{ border: 'thin', fill: 'F3F4F6' },
    date:   { border: 'thin', align: { h: 'center' }, numFmt: 'yyyy-mm-dd' }
};

// Color por norma (como los colores por región del Excel de 2025). El orden importa:
// la primera regla que aplica gana el relleno, y PRE-EURO contiene "EURO-".
var TP_AUDIT_REG_COLORS = [
    { text: 'SULEV', fill: 'BFDBFE', label: 'SULEV (USA / Canada / Mexico)' },
    { text: 'PRE-EURO', fill: 'FDBA74', label: 'PRE-EURO 7' },
    { text: 'EURO-5', fill: 'FED7AA', label: 'EURO-5' },
    { text: 'EURO-6', fill: 'FED7AA', label: 'EURO-6' },
    { text: 'EURO-4', fill: 'FEF3C7', label: 'EURO-2 / 3 / 4' },
    { text: 'EURO-3', fill: 'FEF3C7' },
    { text: 'EURO-2', fill: 'FEF3C7' },
    { text: 'BRAZIL', fill: 'BBF7D0', label: 'BRAZIL L8' },
    { text: '220V', fill: 'E9D5FF', label: 'EV (120V / 220V)' },
    { text: '120V', fill: 'E9D5FF' }
];

function _tpAuditCf(sqrefs, activities) {
    var out = [];
    sqrefs.forEach(function(sq) {
        TP_AUDIT_REG_COLORS.forEach(function(c) { out.push({ sqref: sq, type: 'containsText', text: c.text, style: { fill: c.fill } }); });
        activities.forEach(function(a) { out.push({ sqref: sq, type: 'containsText', text: a, style: { fill: 'E5E7EB' } }); });
        out.push({ sqref: sq, type: 'containsText', text: '[', style: { font: { color: '6B7280' } } });
    });
    return out;
}

/**
 * `IF(OR(x<=0,N(ratio)<=0),0,MAX(1,ROUNDUP(ROUND(x*ratio/per,6),0)))` — tpFamilyRequired como
 * fórmula de Excel. `ratio` y `per` son referencias a las celdas de la tasa de la familia;
 * Tests = 0 (o vacío) es "no cuenta".
 */
function _tpAuditReqF(x, ratio, per) {
    return 'IF(OR((' + x + ')<=0,N(' + ratio + ')<=0),0,MAX(1,ROUNDUP(ROUND((' + x + ')*' + ratio + '/' + per + ',6),0)))';
}

function _tpAuditQ(name) { return "'" + String(name).replace(/'/g, "''") + "'"; }

/** El calendario de un mes: semanas lunes→domingo que lo cubren. PURA. */
function _tpAuditWeeks(mo) {
    var wd = tpIsoWeekday(mo.from);
    var start = tpIsoAddDays(mo.from, -((wd + 6) % 7));
    var weeks = [];
    for (var d = start; d <= mo.to; d = tpIsoAddDays(d, 7)) {
        weeks.push([0, 1, 2, 3, 4, 5, 6].map(function(i) { return tpIsoAddDays(d, i); }));
    }
    return weeks;
}

/**
 * LA definición del libro de auditoría. PURA: modelo → spec de xwBuild.
 * Hojas: Instructions · Summary · Projection · una por mes · Test Log · Lists (oculta).
 * Familia i vive en el renglón 5+i de Projection, de cada mes y de Summary.
 */
function tpAuditXlsxSpec(model) {
    var X = _TP_AX;
    var months = model.months || [], fams = model.families || [], acts = model.activities || [];
    var nM = months.length, nF = fams.length, nRows = nF + TP_AUDIT_EXTRA_ROWS;
    var R0 = 5, lastFamRow = R0 + nRows - 1, totRow = lastFamRow + 1;
    var famAt = function(i) { return i < nF ? fams[i] : null; };
    var sheets = [];

    // Valores ya calculados (los mismos que darán las fórmulas al abrir el archivo).
    var reqByFam = fams.map(function(f) { return tpFamilyMonthlyRequired(f.vols, f.start, f.rate); });

    // Calendario: ubicar cada prueba en su día y medir cuántos renglones necesita cada semana.
    // Por día: primero lo probado (con VIN), después lo planeado pendiente (sin VIN).
    var testsByDay = {};
    (model.tests || []).concat(model.planned || [], model.blockEntries || []).forEach(function(t) { (testsByDay[t.date] = testsByDay[t.date] || []).push(t); });
    // Lo que darán las fórmulas: Planned = apariciones de la familia en el calendario (con o
    // sin VIN); Tested = apariciones con VIN al lado. Mismo criterio que COUNTIF / COUNTIFS.
    var testedCount = months.map(function() { return {}; });
    var plannedCount = months.map(function() { return {}; });

    // ── Projection ──
    // [2.36.0] Cada familia lleva su TASA (la regla de su norma en Plan → Reglas): "Tests"
    // por cada "per units". Son celdas amarillas: el auditor ve con qué regla se calculó y
    // una familia agregada a mano escribe la suya.
    var P = { name: 'Projection', tabColor: '1F3A5F', showGrid: false, cells: [], merges: [], cf: [], freeze: { row: R0, col: 2 },
              cols: [{ min: 1, max: 1, width: 44 }, { min: 2, max: 2, width: 12 }, { min: 3, max: 3, width: 8 }, { min: 4, max: 4, width: 26 },
                     { min: 5, max: 6, width: 8 }, { min: 7, max: 7, width: 13 }],
              rows: { 4: { height: 42 } }, print: { landscape: true, fitWidth: 1 } };
    var cRule = 4, cRatio = 5, cPer = 6, cStart = 7;
    var cVol0 = cStart + 1, cTot = cVol0 + nM, cReq0 = cTot + 2, cReqTot = cReq0 + nM, cCum = cReqTot + 1, cPlat = cCum + 1, cNot = cPlat + 1;
    var colStart = '$' + xwColName(cStart);
    P.cols.push({ min: cVol0, max: cTot, width: 9 }, { min: cTot + 1, max: cTot + 1, width: 2 },
                { min: cReq0, max: cReqTot - 1, width: 8 }, { min: cReqTot, max: cNot, width: 12 });
    P.cells.push({ r: 1, c: 1, v: 'Production projection and required tests', s: X.title });
    P.cells.push({ r: 2, c: 1, v: 'Yellow cells are input. Only the rules of the platform (Plan → Rules) count: Tests per N units produced, at least 1 once there is ' +
        'production. A configuration without a rule, or a family excluded in Plan → Families, does not count (Tests = 0; its units go to "Not counted"). ' +
        'Required per month = tests added by the cumulative production of that month.', s: X.sub });
    P.cells.push({ r: 3, c: cRule, v: 'Rule', s: X.h2 }, { r: 3, c: cVol0, v: 'Production (units)', s: X.h2 }, { r: 3, c: cReq0, v: 'Required tests', s: X.h2 });
    [['Family', X.hdrL], ['Regulation', X.hdr], ['Configs', X.hdr], ['Rule (Plan → Rules)', X.hdrL], ['Tests', X.hdr], ['per units', X.hdr],
     ['Produced before ' + (months[0] ? months[0].label : ''), X.hdr]].forEach(function(h, i) {
        P.cells.push({ r: 4, c: i + 1, v: h[0], s: h[1] });
    });
    months.forEach(function(mo, j) {
        P.cells.push({ r: 4, c: cVol0 + j, v: mo.label, s: X.hdr });
        P.cells.push({ r: 4, c: cReq0 + j, v: mo.label, s: X.hdr });
    });
    P.cells.push({ r: 4, c: cTot, v: 'Total produced', s: X.hdr }, { r: 4, c: cReqTot, v: 'Required in period', s: X.hdr },
                 { r: 4, c: cCum, v: 'Required to date (cumulative)', s: X.hdr }, { r: 4, c: cPlat, v: 'Platform REQ (whole production plan)', s: X.hdr },
                 { r: 4, c: cNot, v: 'Not counted (units, whole plan)', s: X.hdr });
    for (var i = 0; i < nRows; i++) {
        var r = R0 + i, f = famAt(i), rate = f ? f.rate : null;
        var ratioRef = '$' + xwColName(cRatio) + r, perRef = '$' + xwColName(cPer) + r;
        var reqF = function(x) { return _tpAuditReqF(x, ratioRef, perRef); };
        P.cells.push({ r: r, c: 1, v: f ? f.short : '', s: f ? X.fam : X.famIn });
        P.cells.push({ r: r, c: 2, v: f ? f.reg : '', s: f ? X.txt : X.famIn });
        P.cells.push({ r: r, c: 3, v: f ? f.configs : '', s: f ? X.txt : X.famIn });
        P.cells.push({ r: r, c: cRule, v: f ? f.ruleText : '', s: f ? X.fam : X.famIn });
        P.cells.push({ r: r, c: cRatio, v: rate ? rate.ratio : '', s: X.rate });
        P.cells.push({ r: r, c: cPer, v: rate ? rate.per : 1000, s: X.input });
        P.cells.push({ r: r, c: cStart, v: f && f.start ? f.start : '', s: X.input });
        var cum = f ? f.start : 0;
        months.forEach(function(mo, j) {
            var vol = f ? f.vols[j] : 0;
            cum += vol;
            P.cells.push({ r: r, c: cVol0 + j, v: vol || '', s: X.input });
            var cumF = colStart + r + '+SUM(' + xwRef(r, cVol0) + ':' + xwRef(r, cVol0 + j) + ')';
            var prevF = j === 0 ? colStart + r : colStart + r + '+SUM(' + xwRef(r, cVol0) + ':' + xwRef(r, cVol0 + j - 1) + ')';
            P.cells.push({ r: r, c: cReq0 + j, f: reqF(cumF) + '-' + reqF(prevF), v: f ? reqByFam[i][j] : 0, s: X.calc });
        });
        P.cells.push({ r: r, c: cTot, f: colStart + r + '+SUM(' + xwRef(r, cVol0) + ':' + xwRef(r, cTot - 1) + ')', v: cum, s: X.calc });
        P.cells.push({ r: r, c: cReqTot, f: 'SUM(' + xwRef(r, cReq0) + ':' + xwRef(r, cReqTot - 1) + ')',
                       v: f ? reqByFam[i].reduce(function(a, b) { return a + b; }, 0) : 0, s: X.calc });
        P.cells.push({ r: r, c: cCum, f: reqF(xwRef(r, cTot)), v: tpFamilyRequired(cum, rate), s: X.calc });
        P.cells.push({ r: r, c: cPlat, v: (f && f.platformReq != null) ? f.platformReq : '', s: X.txt });
        P.cells.push({ r: r, c: cNot, v: f && f.uncounted ? f.uncounted : '', s: X.txt });
    }
    P.cells.push({ r: totRow, c: 1, v: 'Total', s: X.totalL });
    for (var c0 = 2; c0 < cStart; c0++) P.cells.push({ r: totRow, c: c0, v: '', s: X.totalL });
    for (var c = cStart; c <= cNot; c++) {
        if (c === cTot + 1) continue;
        var colSum = 0;
        P.cells.forEach(function(x) { if (x.c === c && x.r >= R0 && x.r <= lastFamRow && typeof x.v === 'number') colSum += x.v; });
        P.cells.push({ r: totRow, c: c, f: 'SUM(' + xwRef(R0, c) + ':' + xwRef(lastFamRow, c) + ')', v: colSum, s: X.total });
    }
    P.cf = _tpAuditCf(['A' + R0 + ':A' + lastFamRow], acts).concat([
        // [2.36.0] Lo que no cuenta se lee en gris (la regla lo dice en la columna D).
        { sqref: xwRange(R0, 1, lastFamRow, cRule), type: 'expression', formula: 'ISNUMBER(SEARCH("NOT COUNTED",$' + xwColName(cRule) + R0 + '))', style: { font: { color: '9CA3AF' } } },
        { sqref: xwRange(R0, cReq0, lastFamRow, cCum), type: 'expression', formula: xwRef(R0, cReq0) + '=0', style: { font: { color: 'B0B7C3' } } }
    ]);
    P.autoFilter = 'A4:' + xwRef(lastFamRow, cNot);
    var projReq = function(i, j) { return 'Projection!' + xwRef(R0 + i, cReq0 + j, true); };

    // ── Hojas por mes ──
    var monthSheets = months.map(function(mo, k) {
        var S = { name: mo.label, tabColor: '2563EB', showGrid: false, cells: [], merges: [], cf: [], validations: [],
                  freeze: { row: R0, col: 1 }, rows: { 4: { height: 20 } }, print: { landscape: true, fitWidth: 1 }, zoom: 90,
                  cols: [{ min: 1, max: 1, width: 42 }, { min: 2, max: 5, width: 10 }, { min: 6, max: 6, width: 2 }] };
        var C0 = 7;
        for (var d = 0; d < 7; d++) S.cols.push({ min: C0 + 2 * d, max: C0 + 2 * d, width: 28 }, { min: C0 + 2 * d + 1, max: C0 + 2 * d + 1, width: 10 });
        S.cells.push({ r: 1, c: 1, v: 'Test Plan — ' + mo.name, s: X.title });
        S.cells.push({ r: 2, c: 1, v: (model.template ? 'Blank template. ' : 'Generated ' + model.generated + ' from KIA EmLab ' + model.appVersion + '. ') +
            'Planned = times the family appears in the calendar; Tested = only those with a VIN next to it.', s: X.sub });
        S.cells.push({ r: 1, c: C0, v: 'Calendar — every test on its TEST day', s: X.h2 });
        S.cells.push({ r: 2, c: C0, v: 'Per day: Family (drop-down list, free text allowed) | VIN (last ' + TP_VIN_TAIL + ' digits). No VIN = planned; with VIN = tested. [brackets] = does not count for the emissions REQ.', s: X.sub });
        ['Family', 'Required', 'Planned', 'Tested', 'Gap'].forEach(function(h, i) { S.cells.push({ r: 4, c: i + 1, v: h, s: i ? X.hdr : X.hdrL }); });
        ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].forEach(function(dn, d) {
            S.cells.push({ r: 4, c: C0 + 2 * d, v: dn, s: X.hdr }, { r: 4, c: C0 + 2 * d + 1, v: '', s: X.hdr });
            S.merges.push(xwRange(4, C0 + 2 * d, 4, C0 + 2 * d + 1));
        });

        // Calendario.
        var r = R0, famSq = [];
        var countLbl = testedCount[k], countPl = plannedCount[k];
        _tpAuditWeeks(mo).forEach(function(week) {
            var n = TP_AUDIT_SLOTS;
            week.forEach(function(iso) { if (iso >= mo.from && iso <= mo.to) n = Math.max(n, (testsByDay[iso] || []).length); });
            week.forEach(function(iso, d) {
                var inM = iso >= mo.from && iso <= mo.to, cF = C0 + 2 * d;
                S.cells.push({ r: r, c: cF, v: { date: iso }, s: inM ? X.day : X.dayOut }, { r: r, c: cF + 1, v: '', s: inM ? X.day : X.dayOut });
                S.merges.push(xwRange(r, cF, r, cF + 1));
                var list = inM ? (testsByDay[iso] || []) : [];
                for (var s = 0; s < n; s++) {
                    var t = list[s];
                    S.cells.push({ r: r + 1 + s, c: cF, v: t ? t.label : '', s: inM ? X.slot : X.slotOut });
                    S.cells.push({ r: r + 1 + s, c: cF + 1, v: t ? _tpCalVinTail(t.vin) : '', s: inM ? X.slotV : X.slotOut });
                    if (t) {
                        var key = String(t.label).toLowerCase();
                        countPl[key] = (countPl[key] || 0) + 1;
                        if (_tpCalVinTail(t.vin)) countLbl[key] = (countLbl[key] || 0) + 1;
                    }
                }
                if (inM) famSq.push(xwRange(r + 1, cF, r + n, cF));
            });
            r += n + 1;
        });
        var calEnd = r - 1, calRange = xwRange(R0, C0, calEnd, C0 + 13, true);
        // Familia y VIN como dos rangos del mismo tamaño corridos una columna: COUNTIFS empareja
        // cada celda con la de su derecha (Family ↔ VIN). Las columnas de VIN quedan emparejadas
        // con la familia del día siguiente, pero un VIN nunca es igual al nombre de una familia.
        var famRange = xwRange(R0, C0, calEnd, C0 + 12, true), vinRange = xwRange(R0, C0 + 1, calEnd, C0 + 13, true);
        if (famSq.length) S.validations.push({ sqref: famSq.join(' '), list: 'Lists!$A$2:$A$' + (1 + acts.length + nRows), allowOther: true });

        // Tabla de familias (renglón 5+i = familia i, igual que Projection).
        for (var i = 0; i < nRows; i++) {
            var rr = R0 + i, f = famAt(i), pr = 'Projection!$A$' + rr;
            var tested = f ? (countLbl[f.short.toLowerCase()] || 0) : '';
            var planned = f ? (countPl[f.short.toLowerCase()] || 0) : '';
            var req = f ? reqByFam[i][k] : '';
            S.cells.push({ r: rr, c: 1, f: 'IF(' + pr + '="","",' + pr + ')', v: f ? f.short : '', s: X.fam });
            S.cells.push({ r: rr, c: 2, f: 'IF($A' + rr + '="","",' + projReq(i, k) + ')', v: req, s: X.calc });
            S.cells.push({ r: rr, c: 3, f: 'IF($A' + rr + '="","",COUNTIF(' + calRange + ',$A' + rr + '))', v: planned, s: X.calc });
            S.cells.push({ r: rr, c: 4, f: 'IF($A' + rr + '="","",COUNTIFS(' + famRange + ',$A' + rr + ',' + vinRange + ',"<>"))', v: tested, s: X.calc });
            S.cells.push({ r: rr, c: 5, f: 'IF($A' + rr + '="","",MAX(0,N($B' + rr + ')-N($D' + rr + ')))',
                           v: f ? Math.max(0, req - tested) : '', s: X.calc });
        }
        S.cells.push({ r: totRow, c: 1, v: 'Total', s: X.totalL });
        [2, 3, 4, 5].forEach(function(c) {
            var sum = 0;
            S.cells.forEach(function(x) { if (x.c === c && x.r >= R0 && x.r <= lastFamRow && typeof x.v === 'number') sum += x.v; });
            S.cells.push({ r: totRow, c: c, f: 'SUM(' + xwRef(R0, c) + ':' + xwRef(lastFamRow, c) + ')', v: sum, s: X.total });
        });
        S.cells.push({ r: totRow + 1, c: 1, v: 'Calendar entries this month (all, incl. activities)', s: X.sub });
        var allEntries = 0;
        Object.keys(countPl).forEach(function(kk) { allEntries += countPl[kk]; });
        if (famSq.length) S.cells.push({ r: totRow + 1, c: 4, f: famSq.map(function(sq) { return 'COUNTA(' + sq + ')'; }).join('+'),
                                         v: allEntries, s: X.calc });
        S.cf = _tpAuditCf([xwRange(R0, C0, calEnd, C0 + 13), 'A' + R0 + ':A' + lastFamRow], acts).concat([
            { sqref: 'B' + R0 + ':E' + lastFamRow, type: 'expression', formula: 'B' + R0 + '=0', style: { font: { color: 'B0B7C3' } } },
            { sqref: 'E' + R0 + ':E' + lastFamRow, type: 'expression', formula: 'N(E' + R0 + ')>0', style: { font: { b: true, color: 'B3261E' } } }
        ]);
        return S;
    });

    // ── Summary ──
    var SM = { name: 'Summary', active: true, tabColor: '0F7A3D', showGrid: false, cells: [], merges: [], cf: [], freeze: { row: R0, col: 2 },
               cols: [{ min: 1, max: 1, width: 44 }, { min: 2, max: 2, width: 12 }, { min: 3, max: 7, width: 10 }, { min: 8, max: 7 + nM, width: 8 }],
               rows: { 4: { height: 32 } }, print: { landscape: true, fitWidth: 1 } };
    SM.cells.push({ r: 1, c: 1, v: 'Test Plan ' + (months[0] ? months[0].label : '') + ' to ' + (months[nM - 1] ? months[nM - 1].label : '') + ' — Summary', s: X.title });
    SM.cells.push({ r: 2, c: 1, v: model.template ? 'Blank template — fill Projection (production) and the calendar of each month. Planned and Tested are counted from the calendar.' :
        'Generated ' + model.generated + ' from KIA EmLab ' + model.appVersion + '. Families = test families of the platform (body type included).', s: X.sub });
    SM.cells.push({ r: 3, c: 8, v: 'Tested per month', s: X.h2 });
    ['Family', 'Regulation', 'Required', 'Planned', 'Tested', 'Gap', 'Progress'].forEach(function(h, i) { SM.cells.push({ r: 4, c: i + 1, v: h, s: i ? X.hdr : X.hdrL }); });
    months.forEach(function(mo, j) { SM.cells.push({ r: 4, c: 8 + j, v: mo.label, s: X.hdr }); });
    var sumTot = [0, 0, 0, 0];
    for (var i2 = 0; i2 < nRows; i2++) {
        var rs = R0 + i2, f2 = famAt(i2), pa = 'Projection!$A$' + rs;
        var reqT = f2 ? reqByFam[i2].reduce(function(a, b) { return a + b; }, 0) : 0;
        var plT = 0, teT = 0;
        months.forEach(function(mo, j) { if (f2) plT += plannedCount[j][f2.short.toLowerCase()] || 0; });
        months.forEach(function(mo, j) {
            var n = f2 ? (testedCount[j][f2.short.toLowerCase()] || 0) : 0;
            teT += n;
            SM.cells.push({ r: rs, c: 8 + j, f: 'IF($A' + rs + '="","",' + _tpAuditQ(mo.label) + '!$D$' + rs + ')', v: f2 ? n : '', s: X.calc });
        });
        var monthsRef = function(col) { return months.map(function(mo) { return 'N(' + _tpAuditQ(mo.label) + '!$' + col + '$' + rs + ')'; }).join('+') || '0'; };
        SM.cells.push({ r: rs, c: 1, f: 'IF(' + pa + '="","",' + pa + ')', v: f2 ? f2.short : '', s: X.fam });
        SM.cells.push({ r: rs, c: 2, f: 'IF(Projection!$B$' + rs + '="","",Projection!$B$' + rs + ')', v: f2 ? f2.reg : '', s: X.txt });
        SM.cells.push({ r: rs, c: 3, f: 'IF($A' + rs + '="","",' + 'Projection!' + xwRef(rs, cReqTot, true) + ')', v: f2 ? reqT : '', s: X.calc });
        SM.cells.push({ r: rs, c: 4, f: 'IF($A' + rs + '="","",' + monthsRef('C') + ')', v: f2 ? plT : '', s: X.calc });
        SM.cells.push({ r: rs, c: 5, f: 'IF($A' + rs + '="","",' + monthsRef('D') + ')', v: f2 ? teT : '', s: X.calc });
        SM.cells.push({ r: rs, c: 6, f: 'IF($A' + rs + '="","",MAX(0,C' + rs + '-E' + rs + '))', v: f2 ? Math.max(0, reqT - teT) : '', s: X.calc });
        SM.cells.push({ r: rs, c: 7, f: 'IF(N(C' + rs + ')=0,"",MIN(1,E' + rs + '/C' + rs + '))', v: (f2 && reqT) ? Math.min(1, teT / reqT) : '', s: X.pct });
        if (f2) { sumTot[0] += reqT; sumTot[1] += plT; sumTot[2] += teT; sumTot[3] += Math.max(0, reqT - teT); }
    }
    SM.cells.push({ r: totRow, c: 1, v: 'Total', s: X.totalL }, { r: totRow, c: 2, v: '', s: X.totalL });
    [3, 4, 5, 6].forEach(function(c, i) { SM.cells.push({ r: totRow, c: c, f: 'SUM(' + xwRef(R0, c) + ':' + xwRef(lastFamRow, c) + ')', v: sumTot[i], s: X.total }); });
    SM.cells.push({ r: totRow, c: 7, f: 'IF(C' + totRow + '=0,"",MIN(1,E' + totRow + '/C' + totRow + '))',
                    v: sumTot[0] ? Math.min(1, sumTot[2] / sumTot[0]) : '', s: X.pct });
    months.forEach(function(mo, j) {
        var s = 0; SM.cells.forEach(function(x) { if (x.c === 8 + j && x.r >= R0 && x.r <= lastFamRow && typeof x.v === 'number') s += x.v; });
        SM.cells.push({ r: totRow, c: 8 + j, f: 'SUM(' + xwRef(R0, 8 + j) + ':' + xwRef(lastFamRow, 8 + j) + ')', v: s, s: X.total });
    });
    SM.autoFilter = 'A4:' + xwRef(lastFamRow, 7 + nM);
    SM.cf = _tpAuditCf(['A' + R0 + ':A' + lastFamRow], acts).concat([
        { sqref: 'G' + R0 + ':G' + totRow, type: 'expression', formula: 'AND(G' + R0 + '<>"",G' + R0 + '>=1)', style: { fill: 'BBF7D0' } },
        { sqref: 'G' + R0 + ':G' + totRow, type: 'expression', formula: 'AND(G' + R0 + '<>"",G' + R0 + '<1)', style: { fill: 'FEF3C7' } },
        { sqref: 'F' + R0 + ':F' + lastFamRow, type: 'expression', formula: 'N(F' + R0 + ')>0', style: { font: { b: true, color: 'B3261E' } } },
        { sqref: xwRange(R0, 3, lastFamRow, 7 + nM), type: 'expression', formula: 'C' + R0 + '=0', style: { font: { color: 'B0B7C3' } } }
    ]);

    // ── Test Log ──
    var TL = { name: 'Test Log', tabColor: '6B7280', showGrid: false, cells: [], cf: [], freeze: { row: R0, col: 1 },
               cols: [{ min: 1, max: 1, width: 12 }, { min: 2, max: 2, width: 6 }, { min: 3, max: 3, width: 44 }, { min: 4, max: 4, width: 60 },
                      { min: 5, max: 5, width: 20 }, { min: 6, max: 6, width: 16 }, { min: 7, max: 7, width: 14 }, { min: 8, max: 8, width: 30 }, { min: 9, max: 9, width: 14 }] };
    TL.cells.push({ r: 1, c: 1, v: 'Test Log — one row per test, dated by its TEST day', s: X.title });
    TL.cells.push({ r: 2, c: 1, v: 'Release and approval dates are not used: a test run on Tuesday and approved on Thursday is listed on Tuesday.', s: X.sub });
    var hdrTL = ['Test date', 'Day', 'Family', 'Configuration code', 'VIN', 'Purpose', 'Counts for REQ', 'Status', 'Source'];
    hdrTL.forEach(function(h, i) { TL.cells.push({ r: 4, c: i + 1, v: h, s: i === 2 || i === 3 ? X.hdrL : X.hdr }); });
    var DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    var logRow = function(r, t, dated) {
        TL.cells.push({ r: r, c: 1, v: dated ? { date: t.date } : '—', s: X.date });
        TL.cells.push({ r: r, c: 2, v: dated ? DOW[tpIsoWeekday(t.date)] : '', s: X.txt });
        TL.cells.push({ r: r, c: 3, v: t.familyShort || '', s: X.fam });
        TL.cells.push({ r: r, c: 4, v: t.configCode || '', s: X.fam });
        TL.cells.push({ r: r, c: 5, v: t.vin || '', s: X.txt });
        TL.cells.push({ r: r, c: 6, v: _TP_AUDIT_PURPOSE[t.purpose] || t.purpose || '', s: X.txt });
        TL.cells.push({ r: r, c: 7, v: t.countsForReq === false ? (t.reqNote === 'purpose' ? 'No (purpose)' : 'No (not CoP-valid)') : 'Yes', s: X.txt });
        TL.cells.push({ r: r, c: 8, v: _TP_AUDIT_STATUS[t.status] || t.status || '', s: X.fam });
        TL.cells.push({ r: r, c: 9, v: _TP_AUDIT_SOURCE[t.source] || t.source || '', s: X.txt });
    };
    var tests = model.tests || [];
    tests.forEach(function(t, i) { logRow(R0 + i, t, true); });
    var lastLog = R0 + Math.max(tests.length, 1) - 1;
    if (!tests.length) TL.cells.push({ r: R0, c: 1, v: model.template ? '' : 'No tests in the period.', s: X.sub });
    TL.autoFilter = 'A4:' + xwRef(lastLog, 9);
    TL.cf = _tpAuditCf(['C' + R0 + ':C' + lastLog], acts).concat([
        { sqref: 'G' + R0 + ':G' + lastLog, type: 'containsText', text: 'No', style: { font: { b: true, color: '9A5B00' } } }]);
    if ((model.undated || []).length) {
        var ru = lastLog + 3;
        TL.cells.push({ r: ru, c: 1, v: 'Tests without a test date (' + model.undated.length + ') — not placed in any calendar', s: X.h2 });
        hdrTL.forEach(function(h, i) { TL.cells.push({ r: ru + 1, c: i + 1, v: h, s: X.hdr }); });
        model.undated.forEach(function(t, i) { logRow(ru + 2 + i, t, false); });
    }

    // ── Instructions ──
    var IN = { name: 'Instructions', tabColor: '9CA3AF', showGrid: false, cells: [], cols: [{ min: 1, max: 1, width: 4 }, { min: 2, max: 2, width: 120 }] };
    var lines = [
        ['title', 'KIA Emissions Laboratory — Test Plan workbook'],
        ['sub', model.template ? 'Blank template generated by KIA EmLab ' + model.appVersion + '.'
                               : 'Generated ' + model.generated + ' by KIA EmLab ' + model.appVersion + ' (Plan → Calendar → Excel for audit).'],
        ['', ''],
        ['h2', 'Sheets'],
        ['', 'Summary — one row per family: Required, Planned and Tested in the period, Gap and Progress, and tests per month.'],
        ['', 'Projection — units produced per family and month (yellow, input). Required tests are calculated from it.'],
        ['', 'One sheet per month — left: the families with Required / Planned / Tested / Gap; right: the calendar, Monday to Sunday.'],
        ['', 'Test Log — every test of the period with its test date, family, configuration, VIN, purpose and status.'],
        ['', 'Cell use — every test block of the installed capacity, week by week: the test that filled it, or why there was none (recorded by a signatory).'],
        ['', ''],
        ['h2', 'Rules'],
        ['', 'Every test is placed on its TEST day. Release and approval dates are never used.'],
        ['', 'Required = the rule of the family regulation (platform: Plan → Rules), written in Projection as Tests per N units: Required = ROUNDUP(units × Tests / N), at least 1 once there is production. ' +
              'ONLY those rules count: a configuration without a rule, or a family excluded in Plan → Families, requires nothing (Tests = 0) and its units are listed as "Not counted". ' +
              'A family that mixes regions with different rules uses their average weighted by production. ' +
              'Each month asks for the tests its CUMULATIVE production adds (production before the period is in "Produced before").'],
        ['', 'Planned = how many times the family appears in the month calendar (exact name), with or without VIN. Tested = only the entries that have a VIN in the cell next to it. ' +
              'An entry with [brackets] counts for neither (OBD II purpose, or not valid for CoP).'],
        ['', 'A family is the platform test family: model, engine, engine package, environment package, transmission, model year, regulation and body type.'],
        ['', ''],
        ['h2', 'Filling it by hand'],
        ['', '1. Projection: type the units produced per month (and before the period) for each family. Add new families in the blank yellow rows at the bottom.'],
        ['', '2. Each month: pick the family from the drop-down list in the day of the test (planned or run). When the test is run, type the last ' + TP_VIN_TAIL + ' digits of the VIN next to it: from then on it counts as Tested. ' +
              'Activities (Quality Checks, Preconditioning, …) are in the same list and do not count as tests.'],
        ['', '3. Planned, Tested, Gap and Summary update by themselves. A past month filled without a plan still gets its Planned: every test that appears counts.'],
        ['', ''],
        ['h2', 'Colors (by regulation)']
    ];
    var rI = 1;
    lines.forEach(function(l) {
        IN.cells.push({ r: rI, c: 2, v: l[1], s: l[0] === 'title' ? X.title : l[0] === 'sub' ? X.sub : l[0] === 'h2' ? X.h2 : X.note });
        rI++;
    });
    TP_AUDIT_REG_COLORS.filter(function(c) { return c.label; }).forEach(function(c) {
        IN.cells.push({ r: rI, c: 1, v: '', s: { fill: c.fill, border: 'thin' } }, { r: rI, c: 2, v: c.label, s: X.note });
        rI++;
    });
    IN.cells.push({ r: rI, c: 1, v: '', s: { fill: 'E5E7EB', border: 'thin' } }, { r: rI, c: 2, v: 'Lab activity (not a test)', s: X.note }); rI++;
    IN.cells.push({ r: rI, c: 1, v: '', s: { fill: 'FFF9DB', border: 'thin' } }, { r: rI, c: 2, v: 'Input cell', s: X.note });

    // ── Lists (oculta): fuente de las listas desplegables ──
    var L = { name: 'Lists', hidden: true, cells: [{ r: 1, c: 1, v: 'Calendar entries' }], cols: [{ min: 1, max: 1, width: 44 }] };
    acts.forEach(function(a, i) { L.cells.push({ r: 2 + i, c: 1, v: a }); });
    for (var i3 = 0; i3 < nRows; i3++) {
        var f3 = famAt(i3), pa3 = 'Projection!$A$' + (R0 + i3);
        L.cells.push({ r: 2 + acts.length + i3, c: 1, f: 'IF(' + pa3 + '="","",' + pa3 + ')', v: f3 ? f3.short : '' });
    }

    sheets.push(IN, SM, P);
    monthSheets.forEach(function(s) { sheets.push(s); });
    sheets.push(TL);
    if ((model.blocks || []).length) sheets.push(_tpAuditCellUseSheet(model.blocks, X));
    sheets.push(L);
    return { title: 'Test Plan', creator: 'KIA EmLab', appVersion: model.appVersion, sheets: sheets };
}

/**
 * [3.24.0] La hoja "Cell use" del libro: arriba una fila por semana (fórmulas COUNTIFS sobre
 * la bitácora, cada una con su valor), abajo la bitácora de bloques. PURA.
 */
function _tpAuditCellUseSheet(blocks, X) {
    var rows = blocks.map(tpBlockLogRow);
    var weeks = [];
    rows.forEach(function(x) { if (weeks.indexOf(x.week) < 0) weeks.push(x.week); });
    weeks.sort();
    var reasons = TP_BLOCK_REASONS;
    var S = { name: 'Cell use', tabColor: 'B45309', showGrid: false, cells: [], cf: [], freeze: { row: 5, col: 2 },
              cols: [{ min: 1, max: 1, width: 13 }, { min: 2, max: 3, width: 9 }, { min: 4, max: 4 + reasons.length, width: 13 },
                     { min: 5 + reasons.length, max: 6 + reasons.length, width: 11 }], rows: { 4: { height: 32 } } };
    S.cells.push({ r: 1, c: 1, v: 'Cell use — every test block, week by week', s: X.title });
    S.cells.push({ r: 2, c: 1, v: 'A block is one test of the installed capacity (day pairs × vehicles per pair). Blocks without a test carry a reason, recorded by a signatory ' +
        '(or set by the platform: holiday, cell not available, maintenance of equipment that stops testing).', s: X.sub });
    var hdr = ['Week (Mon)', 'Blocks', 'Tests'].concat(reasons.map(function(R) { return R.en; }), ['Not explained', 'Cell use']);
    hdr.forEach(function(t, i) { S.cells.push({ r: 4, c: 1 + i, v: t, s: X.hdr }); });
    var R0 = 5, LH = R0 + weeks.length + 2, L0 = LH + 1, L1 = Math.max(L0, L0 + rows.length - 1);
    var col = function(c) { return xwRange(L0, c, L1, c, true); };
    weeks.forEach(function(w, i) {
        var r = R0 + i, mine = rows.filter(function(x) { return x.week === w; }), wk = xwRef(r, 1);
        S.cells.push({ r: r, c: 1, v: { date: w }, s: X.date });
        S.cells.push({ r: r, c: 2, f: 'COUNTIF(' + col(1) + ',' + wk + ')', v: mine.length, s: X.calc });
        S.cells.push({ r: r, c: 3, f: 'COUNTIFS(' + col(1) + ',' + wk + ',' + col(5) + ',"Test")', v: mine.filter(function(x) { return x.state === 'prueba'; }).length, s: X.calc });
        reasons.forEach(function(R, k) {
            S.cells.push({ r: r, c: 4 + k, f: 'COUNTIFS(' + col(1) + ',' + wk + ',' + col(9) + ',"' + R.en + '")',
                           v: mine.filter(function(x) { return x.reason === R.en; }).length, s: X.calc });
        });
        var cNe = 4 + reasons.length;
        S.cells.push({ r: r, c: cNe, f: 'COUNTIFS(' + col(1) + ',' + wk + ',' + col(5) + ',"NOT EXPLAINED")',
                       v: mine.filter(function(x) { return x.state === 'sin-explicar'; }).length, s: X.calc });
        S.cells.push({ r: r, c: cNe + 1, f: 'IF(N(' + xwRef(r, 2) + ')=0,"",' + xwRef(r, 3) + '/' + xwRef(r, 2) + ')',
                       v: mine.length ? mine.filter(function(x) { return x.state === 'prueba'; }).length / mine.length : '', s: X.pct });
    });
    var lastW = R0 + Math.max(weeks.length, 1) - 1;
    S.cf.push({ sqref: xwRange(R0, 4 + reasons.length, lastW, 4 + reasons.length), type: 'expression',
                formula: 'N(' + xwRef(R0, 4 + reasons.length) + ')>0', style: { font: { b: true, color: 'B3261E' } } });
    S.cf.push({ sqref: xwRange(R0, 2, lastW, 4 + reasons.length), type: 'expression', formula: xwRef(R0, 2) + '=0', style: { font: { color: 'B0B7C3' } } });
    var hdrL = ['Week', 'Date', 'Day', 'Block', 'Status', 'Family', 'VIN', 'Purpose', 'Reason', 'Note', 'Recorded by'];
    hdrL.forEach(function(t, i) { S.cells.push({ r: LH, c: 1 + i, v: t, s: X.hdr }); });
    rows.forEach(function(x, i) {
        var r = L0 + i, st = { border: 'thin', fill: (typeof _TP_BLK_FILL !== 'undefined' && _TP_BLK_FILL[x.state]) || 'FFFFFF' };
        S.cells.push({ r: r, c: 1, v: { date: x.week }, s: X.date }, { r: r, c: 2, v: { date: x.date }, s: X.date }, { r: r, c: 3, v: x.day, s: X.txt },
                     { r: r, c: 4, v: x.block, s: X.txt }, { r: r, c: 5, v: x.status, s: st }, { r: r, c: 6, v: x.family, s: X.fam },
                     { r: r, c: 7, v: x.vin, s: X.txt }, { r: r, c: 8, v: x.purpose, s: X.txt }, { r: r, c: 9, v: x.reason, s: X.fam },
                     { r: r, c: 10, v: x.note, s: X.fam }, { r: r, c: 11, v: x.by, s: X.txt });
    });
    S.autoFilter = 'A' + LH + ':' + xwRef(L1, hdrL.length);
    return S;
}

/** Exportar desde la plataforma: elige el periodo y descarga el .xlsx. */
function tpAuditXlsxExportOpen() {
    var y = new Date().getFullYear();
    var body = '<div class="tp-audit-xlsx">' +
        '<p class="tp-armar-hint">Un libro de Excel en inglés para el auditor: resumen, proyección, una hoja por mes con su calendario ' +
        '(cada prueba en su <strong>día de prueba</strong>) y la bitácora de pruebas. Se puede seguir llenando a mano.</p>' +
        '<div class="tp-audit-xlsx-row"><label for="tp-audit-from">Desde</label><input type="month" id="tp-audit-from" value="' + y + '-01"></div>' +
        '<div class="tp-audit-xlsx-row"><label for="tp-audit-to">Hasta</label><input type="month" id="tp-audit-to" value="' + y + '-12"></div>' +
        '<label class="tp-audit-xlsx-check"><input type="checkbox" id="tp-audit-template"> Plantilla en blanco (sin producción ni pruebas del laboratorio)</label>' +
        '</div>';
    showModal({ title: '📤 Excel para auditoría', type: 'info', body: body, buttons: [
        { label: 'Cancelar', cls: '' },
        { label: '📤 Descargar', cls: 'btn-primary', onclick: function() { tpAuditXlsxExport(); } }
    ] });
}

function tpAuditXlsxExport(opts) {
    opts = opts || {};
    var gv = function(id) { var e = document.getElementById(id); return e ? e.value : ''; };
    var from = opts.from || gv('tp-audit-from'), to = opts.to || gv('tp-audit-to');
    var tplEl = document.getElementById('tp-audit-template');
    var template = opts.template != null ? !!opts.template : !!(tplEl && tplEl.checked);
    if (!/^\d{4}-\d{2}$/.test(from) || !/^\d{4}-\d{2}$/.test(to) || from > to) {
        var bad = document.getElementById(/^\d{4}-\d{2}$/.test(from) ? 'tp-audit-to' : 'tp-audit-from');
        if (bad && typeof uiInvalid === 'function') return uiInvalid(bad, 'Elige un mes de inicio y uno de fin (el fin no puede ser antes del inicio).');
        showToast('Elige un mes de inicio y uno de fin.', 'error');
        return false;
    }
    var months = tpAuditMonths(from, to);
    if (months.length >= TP_AUDIT_MAX_MONTHS && months[months.length - 1].ym !== to) {
        showToast('El libro llega a lo más a ' + TP_AUDIT_MAX_MONTHS + ' meses; se cortó en ' + months[months.length - 1].label + '.', 'warning');
    }
    var model = tpAuditXlsxModel({ from: from, to: to, template: template, generated: (typeof localToday === 'function') ? localToday() : '' });
    var name = 'Test_Plan_' + (template ? 'Template_' : '') + from + '_' + to + '.xlsx';
    var m = document.getElementById('globalModal'); if (m) m.remove();
    return xwBuildCompressed(tpAuditXlsxSpec(model)).then(function(bytes) {
        _tpAuditDownload(bytes, name);
        if (typeof auditLog === 'function') auditLog('tp', 'calendario_xlsx_exportado', name,
            { from: from, to: to, template: template, families: model.families.length, tests: model.tests.length, undated: model.undated.length });
        showToast('Descargado: ' + name + (model.undated.length ? ' · ' + model.undated.length + ' prueba(s) sin fecha de prueba van al final de Test Log' : ''), 'success');
        return true;
    }).catch(function(e) {
        showToast('No se pudo armar el Excel: ' + (e && e.message ? e.message : e) + '. Usa 🐞 para reportarlo.', 'error');
        return false;
    });
}

function _tpAuditDownload(bytes, name) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function() { try { URL.revokeObjectURL(a.href); a.remove(); } catch (e) {} }, 1500);
}


// ╔══════════════════════════════════════════════════════════════════════╗
// ║  [M21] COP15 ALTA — SUGGESTION PANEL                               ║
// ╚══════════════════════════════════════════════════════════════════════╝

function tpGetAltaSuggestion(configText) {
    // Returns suggestion HTML to show in COP15 Alta when registering a vehicle
    if (tpState.planData.length === 0) return '';
    const cfg = tpState.planData.find(c => c.desc === configText);
    if (!cfg) return '';

    // [3.30.0] Lo que pide y lo probado son de la configuración con TODOS sus rines.
    const g = tpTireGroupFor(cfg);
    const n = g ? g.n : tpTestedCountFor(configText);
    const req = g ? g.req : tpCalcRequired(cfg, tpReqRuleFor(cfg));
    const deficit = Math.max(0, req - n);

    // Get weekly plan pending items
    // [3.40.0] Las de ESTA semana, del plan vigente. Antes se leía el último plan creado, que
    // puede ser el de otra semana, y se anunciaba como "Pendientes esta semana".
    const wk = tpWeekPlanFor(tpMondayIso(localToday()));
    const weeklyPending = [];
    ((wk && wk.plans) || []).forEach(p => (p.items || []).forEach(i => { if (!i.completed && !tpItemIsActivity(i)) weeklyPending.push(i); }));

    return { cfg, tested: n, required: req, deficit, weeklyPending };
}

function tpRenderAltaSuggestionPanel(configText) {
    const panel = document.getElementById('tp-alta-suggestion');
    if (!panel) return;
    if (!configText || tpState.planData.length === 0) { panel.innerHTML = ''; panel.style.display = 'none'; return; }

    const info = tpGetAltaSuggestion(configText);
    if (!info || !info.cfg) { panel.innerHTML = ''; panel.style.display = 'none'; return; }

    const weeklyHTML = info.weeklyPending.length > 0 ? `
        <div style="margin-top: var(--space-sm);padding: var(--space-sm);background:var(--surface-alt);border-radius: var(--radius-lg);border:1px solid #e2e5ea;">
            <div style="font-size: var(--fs-sm);font-weight:700;color:var(--warn-text);margin-bottom: var(--space-xs);">📌 Pendientes esta semana:</div>
            ${info.weeklyPending.slice(0,4).map(i => `
                <div style="font-size: var(--fs-xs);color:var(--muted);padding:2px 0;display:flex;justify-content:space-between;">
                    <span style="max-width:70%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${i.desc}</span>
                    <span style="color:${i.desc===configText?'var(--ok-text)':'var(--muted)'};font-weight:700;">${i.desc===configText?'← ESTE':'pendiente'}</span>
                </div>
            `).join('')}
            ${info.weeklyPending.length > 4 ? `<div style="font-size: var(--fs-xs);color:var(--muted);">+${info.weeklyPending.length-4} más</div>` : ''}
        </div>
    ` : '';

    panel.style.display = 'block';
    panel.innerHTML = `
        <div style="background:linear-gradient(135deg,#fffbeb,#fef3c7);border:1px solid #f59e0b40;border-radius: var(--radius-xl);padding: var(--space-md) var(--space-lg);margin-top: var(--space-md);">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom: var(--space-sm);">
                <span style="font-weight:800;font-size: var(--fs-sm);color:#92400e;">📊 Test Plan Manager</span>
                <span style="font-size: var(--fs-sm);padding: var(--space-2xs) var(--space-sm);border-radius: var(--radius-xl);font-weight:700;background:${info.deficit>0?'#fef2f2;color:var(--danger-text);border:1px solid #fca5a5':'#ecfdf5;color:#059669;border:1px solid #6ee7b7'};">${info.deficit>0?info.tested+'/'+info.required+' (faltan '+info.deficit+')':'✅ Cubierta'}</span>
            </div>
            <div style="font-size: var(--fs-xs);color:#78350f;">
                ${info.cfg.mod} | ${info.cfg.rgn} | ${info.cfg.eng} | Vol: ${(info.cfg.total+info.cfg.hist).toLocaleString()} uds
            </div>
            ${weeklyHTML}
        </div>
    `;
}



// ╔══════════════════════════════════════════════════════════════════════╗
// ║  [M22] HOOK SUGGESTION INTO COP15 ALTA FLOW                        ║
// ╚══════════════════════════════════════════════════════════════════════╝

// ══════════════════════════════════════════════════════════════════
// MEJORA B: SUBSTITUTION PREDICTION ENGINE
// ══════════════════════════════════════════════════════════════════

function tpBuildSubstitutionHistory() {
    var history = {}; // { originalDesc: { testedDesc: count, ... } }
    if (!tpState.weeklyPlans) return history;

    tpState.weeklyPlans.forEach(function(plan) {
        if (!plan.items) return;
        plan.items.forEach(function(item) {
            if (item.substituted && item.substitution) {
                var orig = item.substitution.originalDesc || item.desc;
                var tested = item.substitution.testedDesc;
                if (!tested || orig === tested) return;
                if (!history[orig]) history[orig] = {};
                history[orig][tested] = (history[orig][tested] || 0) + 1;
            }
        });
    });
    return history;
}

function tpPredictSubstitutions(items) {
    var history = tpBuildSubstitutionHistory();
    if (Object.keys(history).length === 0) return [];

    var predictions = [];
    items.forEach(function(item, idx) {
        if (item.completed) return;
        var desc = item.desc;
        if (!history[desc]) return;

        // Find most common substitution
        var subs = history[desc];
        var totalSubs = 0;
        var bestSub = null;
        var bestCount = 0;

        Object.keys(subs).forEach(function(testedDesc) {
            totalSubs += subs[testedDesc];
            if (subs[testedDesc] > bestCount) {
                bestCount = subs[testedDesc];
                bestSub = testedDesc;
            }
        });

        // Count total times this config appeared in plans (substituted or not)
        var totalAppearances = 0;
        tpState.weeklyPlans.forEach(function(plan) {
            if (!plan.items) return;
            plan.items.forEach(function(i) {
                if (i.desc === desc || (i.substitution && i.substitution.originalDesc === desc)) totalAppearances++;
            });
        });

        if (totalAppearances < 2) return; // Need at least 2 data points
        var probability = Math.round((totalSubs / totalAppearances) * 100);

        if (probability >= 30 && bestSub) {
            // Find the differences between planned and predicted
            var diffs = [];
            var planned = tpConfigByDesc(desc);
            var predicted = tpConfigByDesc(bestSub);
            if (planned && predicted) {
                var flexFields = ['ep', 'engpkg', 'tire', 'drv', 'body'];
                flexFields.forEach(function(f) {
                    var pv = (planned[f] || '').toUpperCase();
                    var rv = (predicted[f] || '').toUpperCase();
                    if (pv !== rv && (pv || rv)) {
                        diffs.push({ field: f, planned: planned[f] || '—', predicted: predicted[f] || '—' });
                    }
                });
            }

            predictions.push({
                itemIdx: idx,
                desc: desc,
                predictedSub: bestSub,
                probability: probability,
                count: bestCount,
                totalSubs: totalSubs,
                diffs: diffs
            });
        }
    });

    return predictions.sort(function(a, b) { return b.probability - a.probability; });
}

function tpGetSubstitutionBadge(item, itemIdx, predictions) {
    if (!predictions || predictions.length === 0) return '';
    var pred = predictions.find(function(p) { return p.itemIdx === itemIdx; });
    if (!pred) return '';

    var color = pred.probability >= 70 ? '#f59e0b' : '#8b5cf6';
    var diffsText = pred.diffs.map(function(d) { return d.field + ': ' + d.planned + ' → ' + d.predicted; }).join(', ');
    return '<span style="font-size: var(--fs-xs);padding: var(--space-2xs) var(--space-xs);border-radius: var(--radius-sm);background:' + color + '15;color:' + color + ';border:1px solid ' + color + '30;cursor:help;" title="Sustitucion probable (' + pred.probability + '%) → ' + diffsText + '">🔮 ' + pred.probability + '%</span>';
}

// Override/extend the cascade filter result to also show TP suggestion

function tpHookCascadeResult() {
    // Watch for changes in cfg_result to trigger suggestion
    const observer = new MutationObserver(() => {
        const resultEl = document.getElementById('cfg_result');
        if (!resultEl) return;
        // Look for the monospace config text that appears when a unique config is found
        const monoDiv = resultEl.querySelector('div[style*="monospace"]');
        if (monoDiv && monoDiv.textContent.trim()) {
            tpRenderAltaSuggestionPanel(monoDiv.textContent.trim());
        } else {
            const panel = document.getElementById('tp-alta-suggestion');
            if (panel) { panel.innerHTML = ''; panel.style.display = 'none'; }
        }
    });
    const target = document.getElementById('cfg_result');
    if (target) observer.observe(target, { childList: true, characterData: true, subtree: true });
}


// ╔══════════════════════════════════════════════════════════════════════╗
// ║  [AUDIT-EXT] Continuidad MY, Evidencia, Readiness Card, Heatmap     ║
// ╚══════════════════════════════════════════════════════════════════════╝

function _tpEnsureAuditState() {
    if (!tpState.myContinuity) tpState.myContinuity = {};
}

function tpOpenContinuityModal(configDesc, currentMy) {
    _tpEnsureAuditState();
    if (!tpState.planData || tpState.planData.length === 0) {
        showToast('Importa el plan de producción primero', 'error');
        return;
    }
    var cfg = tpState.planData.find(function(c) { return c.desc === configDesc; });
    if (!cfg) { showToast('Configuración no encontrada', 'error'); return; }

    var candidates = tpState.planData.filter(function(c) {
        if (c.desc === configDesc) return false;
        if (c.my === cfg.my) return false;
        return c.mod === cfg.mod && c.eng === cfg.eng && c.tx === cfg.tx &&
               c.reg === cfg.reg && c.rgn === cfg.rgn &&
               (c.tire || '') === (cfg.tire || '');
    });

    var existing = tpState.myContinuity[configDesc] || null;

    var html = '';
    html += '<div style="text-align:left;font-size:12px;max-width:560px;">';
    html += '<div style="background:rgba(132,204,22,0.08);border:1px solid rgba(132,204,22,0.25);border-radius: var(--radius-lg);padding: var(--space-sm);margin-bottom: var(--space-md);">';
    html += '<div style="font-weight:700;color:var(--ok-text);margin-bottom: var(--space-2xs);">Config actual</div>';
    html += '<div style="font-family:monospace;font-size: var(--fs-sm);color:#374151;">' + cfg.desc + '</div>';
    html += '</div>';
    html += '<p style="color:#4b5563;font-size: var(--fs-sm);margin:6px 0 10px;">Marcar como "continuidad técnica" si el powertrain y las calibraciones de emisiones no cambiaron respecto al Model Year previo. La cobertura se hereda de la prueba anterior.</p>';

    if (candidates.length === 0) {
        html += '<div style="background:#fef2f2;border:1px solid #fecaca;border-radius: var(--radius-lg);padding: var(--space-sm);color:#991b1b;font-size: var(--fs-sm);">No se encontraron configs equivalentes en otros Model Years (mismo powertrain+region+regulación+llanta).</div>';
        html += '</div>';
        showModal({ title: '↪ Continuidad entre Model Years', message: html, confirmText: 'Cerrar', showCancel: false, type: 'info' });
        return;
    }

    candidates.sort(function(a, b) { return String(a.my).localeCompare(String(b.my)); });

    html += '<label style="display:block;font-weight:700;margin-bottom: var(--space-xs);">MY previo equivalente</label>';
    html += '<select id="_tp-cont-select" style="width:100%;padding: var(--space-sm) var(--space-sm);border:1px solid var(--border);border-radius: var(--radius-lg);font-size: var(--fs-sm);font-family:monospace;">';
    candidates.forEach(function(c) {
        var tested = tpState.testedList.filter(function(t) { return t.configText === c.desc; }).length;
        var mark = tested > 0 ? ' ✓' + tested : ' (sin pruebas)';
        var sel = existing && existing.prevConfigDesc === c.desc ? ' selected' : '';
        html += '<option value="' + c.desc.replace(/"/g, '&quot;') + '" data-my="' + (c.my || '') + '"' + sel + '>[' + (c.my || '?') + ']' + mark + ' — ' + c.desc + '</option>';
    });
    html += '</select>';
    html += '<label style="display:block;font-weight:700;margin-top: var(--space-md);margin-bottom: var(--space-xs);">Nota (opcional)</label>';
    html += '<textarea id="_tp-cont-note" rows="2" style="width:100%;padding: var(--space-sm) var(--space-sm);border:1px solid var(--border);border-radius: var(--radius-lg);font-size: var(--fs-sm);" placeholder="Ej.: Carry-over sin cambios de hardware ni calibración de emisiones">' + ((existing && existing.note) || '') + '</textarea>';
    if (existing) {
        html += '<div style="margin-top: var(--space-sm);padding: var(--space-sm) var(--space-sm);background:#f3f4f6;border-radius: var(--radius-lg);font-size: var(--fs-xs);color:var(--muted);">Marcada previamente el ' + (existing.markedAt || '?') + (existing.markedBy ? ' por ' + existing.markedBy : '') + '</div>';
    }
    html += '</div>';

    showModal({
        title: '↪ Continuidad entre Model Years',
        message: html,
        confirmText: 'Guardar continuidad',
        cancelText: existing ? 'Cancelar' : 'Cerrar',
        type: 'info',
        onConfirm: function() {
            var sel = document.getElementById('_tp-cont-select');
            var note = document.getElementById('_tp-cont-note');
            if (!sel || !sel.value) return;
            var opt = sel.options[sel.selectedIndex];
            tpState.myContinuity[configDesc] = {
                prevConfigDesc: sel.value,
                prevMy: opt.getAttribute('data-my') || '',
                note: note ? note.value : '',
                markedAt: localToday(),
                markedBy: (typeof getCurrentUser === 'function' ? (getCurrentUser() || '') : '')
            };
            tpSave();
            _tpInvalidateCache();
            tpRender();
            showToast('Continuidad MY guardada', 'success');
        }
    });

    if (existing) {
        setTimeout(function() {
            var box = document.querySelector('.custom-modal-box');
            if (!box) return;
            var actions = box.querySelector('.custom-modal-actions');
            if (!actions || actions.querySelector('#_tp-cont-remove')) return;
            var rm = document.createElement('button');
            rm.id = '_tp-cont-remove';
            rm.className = 'modal-btn-cancel';
            rm.style.color = '#dc2626';
            rm.textContent = 'Quitar continuidad';
            rm.onclick = function() {
                delete tpState.myContinuity[configDesc];
                tpSave();
                _tpInvalidateCache();
                tpRender();
                showToast('Continuidad MY eliminada', 'success');
                var overlay = document.querySelector('.custom-modal-overlay');
                if (overlay && overlay.parentNode) overlay.parentNode.removeChild(overlay);
            };
            actions.insertBefore(rm, actions.firstChild);
        }, 30);
    }
}

function tpOpenFamilyEvidence(famKey) {
    var families = tpBuildFamilies();
    var f = families.find(function(x) { return x.key === famKey; });
    if (!f) { showToast('Familia no encontrada', 'error'); return; }

    var rows = [];
    f.configs.forEach(function(c) {
        (c.vins || []).forEach(function(v) {
            var vin = _tpExtractVin(v.note || '');
            var vehicle = null;
            if (typeof db !== 'undefined' && db.vehicles && vin) {
                vehicle = db.vehicles.find(function(veh) { return veh.vin === vin; });
            }
            rows.push({
                vin: vin,
                date: v.date || '',
                operator: vehicle ? (vehicle.registeredBy || '') : '',
                purpose: vehicle ? (vehicle.purpose || '') : '',
                status: vehicle ? (vehicle.status || '') : '',
                vehicleId: vehicle ? vehicle.id : null,
                tire: c.tire || '',
                rep: c.isRepresentative ? 'REP' : ''
            });
        });
    });
    // v15.8: más recientes primero (fechas vacías al final)
    rows.sort(function(a, b) { return String(b.date || '').localeCompare(String(a.date || '')); });

    var html = '';
    html += '<div style="text-align:left;font-size:12px;max-width:720px;">';
    html += '<div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius: var(--radius-lg);padding: var(--space-sm);margin-bottom: var(--space-md);">';
    html += '<div style="font-weight:700;color:#1e40af;">' + f.mod + ' · ' + f.eng + ' ' + f.tx + ' · ' + f.my + '</div>';
    html += '<div style="font-size: var(--fs-xs);color:var(--muted);">' + f.reg + ' · ' + f.rgn + (f.drv ? ' · ' + f.drv : '') + (f.body ? ' · ' + f.body : '') + '</div>';
    html += '<div style="font-size: var(--fs-xs);color:var(--muted);margin-top: var(--space-2xs);">' + f.totalTested + '/' + f.totalRequired + ' pruebas · ' + Math.round((f.coverage || 0) * 100) + '% cobertura directa</div>';
    html += '</div>';

    if (rows.length === 0) {
        html += '<div style="color:var(--muted);font-size: var(--fs-sm);padding: var(--space-md);text-align:center;">Sin VINs registrados en esta familia.</div>';
    } else {
        html += '<div style="max-height:340px;overflow:auto;border:1px solid var(--border);border-radius: var(--radius-lg);">';
        html += '<table style="width:100%;font-size: var(--fs-xs);border-collapse:collapse;">';
        html += '<thead style="background:var(--surface-alt);position:sticky;top:0;"><tr>';
        ['VIN', 'Fecha', 'Operador', 'Propósito', 'Estado', 'Variante', ''].forEach(function(h) {
            html += '<th style="padding: var(--space-xs) var(--space-sm);text-align:left;font-weight:700;color:#374151;border-bottom:1px solid var(--border);">' + h + '</th>';
        });
        html += '</tr></thead><tbody>';
        rows.forEach(function(r, idx) {
            var isLatest = idx === 0 && r.date;
            html += '<tr style="border-bottom:1px solid #f3f4f6;' + (isLatest ? 'background:#eff6ff;' : '') + '">';
            html += '<td style="padding: var(--space-xs) var(--space-sm);font-family:monospace;color:#1f2937;">' + (r.vin || '?') + (r.rep ? ' <span style="font-size: var(--fs-sm);color:#2563eb;font-weight:700;">REP</span>' : '') + '</td>';
            var dateCell = '—';
            if (r.date) {
                var _d = new Date(r.date + 'T12:00:00');
                var _days = Math.floor((Date.now() - _d.getTime()) / 86400000);
                dateCell = '<strong style="color:' + (isLatest ? '#1d4ed8' : '#1f2937') + ';">' + _d.toLocaleDateString('es-MX') + '</strong>' +
                           ' <span style="font-size: var(--fs-xs);color:var(--muted);">' + (_days === 0 ? 'hoy' : 'hace ' + _days + 'd') + '</span>' +
                           (isLatest ? ' <span style="font-size: var(--fs-sm);color:#1d4ed8;font-weight:700;">ÚLTIMA</span>' : '');
            }
            html += '<td style="padding: var(--space-xs) var(--space-sm);color:#4b5563;white-space:nowrap;" title="' + r.date + '">' + dateCell + '</td>';
            html += '<td style="padding: var(--space-xs) var(--space-sm);color:#4b5563;">' + (r.operator || '—') + '</td>';
            html += '<td style="padding: var(--space-xs) var(--space-sm);color:#4b5563;">' + (r.purpose || '—') + '</td>';
            html += '<td style="padding: var(--space-xs) var(--space-sm);color:#4b5563;">' + (r.status || '—') + '</td>';
            html += '<td style="padding: var(--space-xs) var(--space-sm);color:var(--muted);font-size: var(--fs-xs);">' + (r.tire || '—') + '</td>';
            if (r.vehicleId != null) {
                html += '<td style="padding: var(--space-xs) var(--space-sm);"><button onclick="tpGoToVehicle(' + r.vehicleId + ')" style="background:none;border:1px solid #bfdbfe;color:#1d4ed8;font-size: var(--fs-sm);padding: var(--space-2xs) var(--space-sm);border-radius: var(--radius-md);cursor:pointer;">Ver</button></td>';
            } else {
                html += '<td></td>';
            }
            html += '</tr>';
        });
        html += '</tbody></table></div>';
        html += '<div style="margin-top: var(--space-sm);display:flex;justify-content:space-between;align-items:center;">';
        html += '<span style="font-size: var(--fs-xs);color:var(--muted);">Total: ' + rows.length + ' evidencias</span>';
        html += '<button onclick="tpExportFamilyEvidenceCSV(\'' + famKey.replace(/'/g, "\\'") + '\')" style="background:#e0e7ff;border:1px solid #a5b4fc;color:#3730a3;font-size: var(--fs-sm);padding: var(--space-2xs) var(--space-sm);border-radius: var(--radius-md);cursor:pointer;">Exportar CSV</button>';
        html += '</div>';
    }
    html += '</div>';

    showModal({
        title: '📋 Evidencia · Familia',
        message: html,
        confirmText: 'Cerrar',
        showCancel: false,
        type: 'info'
    });
}

function tpGoToVehicle(vehicleId) {
    if (typeof switchPlatform === 'function') switchPlatform('cop15');
    setTimeout(function() {
        var sel = document.getElementById('activeVehSelect');
        if (sel) {
            sel.value = vehicleId;
            if (typeof loadVehicle === 'function') loadVehicle();
        }
        var opTab = document.querySelector('[onclick*="switchTab(\'op-\'"]');
        var rel = document.querySelector('[onclick*="cop15-release"]');
        if (rel) try { rel.click(); } catch(e){}
    }, 120);
    var overlay = document.querySelector('.custom-modal-overlay');
    if (overlay && overlay.parentNode) overlay.parentNode.removeChild(overlay);
}

function tpExportFamilyEvidenceCSV(famKey) {
    var families = tpBuildFamilies();
    var f = families.find(function(x) { return x.key === famKey; });
    if (!f) return;
    var entries = [];
    f.configs.forEach(function(c) {
        (c.vins || []).forEach(function(v) {
            var vin = _tpExtractVin(v.note || '');
            var vehicle = null;
            if (typeof db !== 'undefined' && db.vehicles && vin) {
                vehicle = db.vehicles.find(function(veh) { return veh.vin === vin; });
            }
            entries.push({ date: v.date || '', cols: [
                vin,
                v.date || '',
                vehicle ? (vehicle.registeredBy || '') : '',
                vehicle ? (vehicle.purpose || '') : '',
                vehicle ? (vehicle.status || '') : '',
                c.tire || '',
                (vehicle && vehicle.configCode) || ''
            ]});
        });
    });
    // v15.8: mismo orden que la vista — más recientes primero
    entries.sort(function(a, b) { return String(b.date).localeCompare(String(a.date)); });
    var lines = ['VIN,Fecha,Operador,Proposito,Estado,Variante,ConfigCode'];
    entries.forEach(function(e) {
        lines.push(e.cols.map(function(x) { return '"' + String(x).replace(/"/g, '""') + '"'; }).join(','));
    });
    var csv = lines.join('\n');
    var blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'evidencia_' + f.mod + '_' + f.eng.replace(/\s+/g, '') + '_' + f.my + '.csv';
    a.click();
    URL.revokeObjectURL(url);
}

function tpRenderAuditReadinessCard() {
    var families = tpBuildFamilies();
    if (families.length === 0) return '';
    var direct = families.filter(function(f) { return f.auditCoverageKind === 'direct'; }).length;
    var partial = families.filter(function(f) { return f.auditCoverageKind === 'partial'; }).length;
    var equiv = families.filter(function(f) { return f.auditCoverageKind === 'equivalent'; }).length;
    var cont = families.filter(function(f) { return f.auditCoverageKind === 'continuity'; }).length;
    var none = families.filter(function(f) { return f.auditCoverageKind === 'none'; }).length;
    var total = families.length;

    var coveredFullOrMitigated = direct + equiv + cont;
    var effectivePct = total > 0 ? Math.round(((coveredFullOrMitigated + partial * 0.5) / total) * 100) : 0;

    var verdict, verdictColor, verdictIcon;
    if (none === 0 && partial === 0) { verdict = 'Listo para auditoría'; verdictColor = '#22c55e'; verdictIcon = '✅'; }
    else if (none === 0) { verdict = 'Listo con brechas parciales'; verdictColor = '#84cc16'; verdictIcon = '🟡'; }
    else if (none <= 3) { verdict = 'Atender ' + none + ' brecha' + (none === 1 ? '' : 's'); verdictColor = '#f59e0b'; verdictIcon = '⚠️'; }
    else { verdict = 'Requiere plan inmediato — ' + none + ' brechas críticas'; verdictColor = '#ef4444'; verdictIcon = '❌'; }

    var html = '';
    html += '<div class="tp-card" style="border-left:3px solid ' + verdictColor + ';margin-bottom: var(--space-md);">';
    html += '<div style="display:flex;justify-content:space-between;align-items:center;gap: var(--space-md);flex-wrap:wrap;margin-bottom: var(--space-sm);">';
    html += '<div style="font-weight:800;font-size:13px;color:var(--tp-text);">🛡️ Preparación para auditoría</div>';
    html += '<div style="display:flex;align-items:center;gap: var(--space-sm);">';
    html += '<span style="font-size:22px;font-weight:800;font-family:monospace;color:' + verdictColor + ';">' + effectivePct + '%</span>';
    html += '<span style="font-size: var(--fs-sm);font-weight:700;color:' + verdictColor + ';">' + verdictIcon + ' ' + verdict + '</span>';
    html += '</div>';
    html += '</div>';
    html += '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap: var(--space-sm);margin-bottom: var(--space-sm);">';
    html += '<div class="tp-metric" onclick="window._tpReadinessFilter=\'direct\';tpSwitchTab(\'tp-families\');tpRender();" style="cursor:pointer;"><div class="tp-metric-val" style="color:var(--tp-green)">' + direct + '</div><div class="tp-metric-label">Probadas</div></div>';
    html += '<div class="tp-metric" onclick="window._tpReadinessFilter=\'partial\';tpSwitchTab(\'tp-families\');tpRender();" style="cursor:pointer;"><div class="tp-metric-val" style="color:var(--tp-amber)">' + partial + '</div><div class="tp-metric-label">Parciales</div></div>';
    html += '<div class="tp-metric" onclick="window._tpReadinessFilter=\'equivalent\';tpSwitchTab(\'tp-families\');tpRender();" style="cursor:pointer;" title="Cubiertas por familia similar (body/drive/region)"><div class="tp-metric-val" style="color:#38bdf8">' + equiv + '</div><div class="tp-metric-label">Por similar</div></div>';
    html += '<div class="tp-metric" onclick="window._tpReadinessFilter=\'continuity\';tpSwitchTab(\'tp-families\');tpRender();" style="cursor:pointer;" title="Configs cubiertas por continuidad MY"><div class="tp-metric-val" style="color:#84cc16">' + cont + '</div><div class="tp-metric-label">Continuidad MY</div></div>';
    html += '<div class="tp-metric" onclick="window._tpReadinessFilter=\'none\';tpSwitchTab(\'tp-families\');tpRender();" style="cursor:pointer;"><div class="tp-metric-val" style="color:var(--tp-red)">' + none + '</div><div class="tp-metric-label">Sin cubrir</div></div>';
    html += '</div>';
    html += '<div class="tp-bar" style="height:10px;"><div class="tp-bar-fill" style="width:' + effectivePct + '%;background:' + verdictColor + ';"></div></div>';
    if (none > 0) {
        html += '<div style="margin-top: var(--space-sm);font-size: var(--fs-xs);color:var(--tp-dim);">Las brechas sin cubrir son las que un auditor va a cuestionar primero. Considera marcar continuidad MY donde aplique o priorizar pruebas físicas en el plan semanal.</div>';
    }
    html += '</div>';
    return html;
}

function tpRenderCoverageHeatmap() {
    var families = tpBuildFamilies();
    if (families.length === 0) return '';

    var axisY = window._tpHeatmapY || 'eng_tx';
    var rowKeyFn = function(f) {
        if (axisY === 'eng') return f.eng;
        if (axisY === 'model') return f.mod;
        return f.eng + ' · ' + f.tx;
    };

    var cells = {};
    var rowSet = {};
    var colSet = {};
    families.forEach(function(f) {
        var r = rowKeyFn(f);
        var c = f.rgn + ' · ' + f.reg;
        rowSet[r] = true;
        colSet[c] = true;
        var k = r + '||' + c;
        if (!cells[k]) cells[k] = { families: [], kinds: {} };
        cells[k].families.push(f);
        cells[k].kinds[f.auditCoverageKind] = (cells[k].kinds[f.auditCoverageKind] || 0) + 1;
    });

    var rows = Object.keys(rowSet).sort();
    var cols = Object.keys(colSet).sort();

    function cellColor(cell) {
        if (!cell) return 'transparent';
        var k = cell.kinds;
        if (k.none) return 'rgba(239,68,68,0.85)';
        if (k.partial) return 'rgba(245,158,11,0.85)';
        if (k.equivalent && !k.direct && !k.continuity) return 'rgba(56,189,248,0.80)';
        if (k.continuity && !k.direct) return 'rgba(132,204,22,0.80)';
        if (k.direct) return 'rgba(34,197,94,0.85)';
        return 'rgba(148,163,184,0.3)';
    }
    function cellLabel(cell) {
        if (!cell) return '';
        var k = cell.kinds;
        var n = cell.families.length;
        if (k.none) return k.none + '/' + n;
        return n;
    }

    var html = '';
    html += '<div class="tp-card">';
    html += '<div class="tp-card-title" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap: var(--space-sm);">';
    html += '<span>🧭 Matriz de cobertura</span>';
    html += '<select class="tp-select" style="font-size: var(--fs-base);" onchange="window._tpHeatmapY=this.value;tpRender();">';
    html += '<option value="eng_tx"' + (axisY === 'eng_tx' ? ' selected' : '') + '>Engine + Transmisión</option>';
    html += '<option value="eng"' + (axisY === 'eng' ? ' selected' : '') + '>Engine</option>';
    html += '<option value="model"' + (axisY === 'model' ? ' selected' : '') + '>Modelo</option>';
    html += '</select>';
    html += '</div>';
    html += '<div style="overflow-x:auto;">';
    html += '<table class="tp-heatmap" style="border-collapse:collapse;font-size: var(--fs-xs);min-width:100%;">';
    html += '<thead><tr><th style="padding: var(--space-xs) var(--space-sm);text-align:left;color:var(--tp-dim);font-weight:600;position:sticky;left:0;background:var(--tp-card);z-index:2;">' + (axisY === 'model' ? 'Modelo' : axisY === 'eng' ? 'Engine' : 'Engine+Tx') + '</th>';
    cols.forEach(function(c) {
        html += '<th style="padding: var(--space-xs) var(--space-sm);text-align:center;color:var(--tp-dim);font-weight:600;font-size: var(--fs-xs);white-space:nowrap;">' + c + '</th>';
    });
    html += '</tr></thead><tbody>';
    rows.forEach(function(r) {
        html += '<tr>';
        html += '<td style="padding: var(--space-xs) var(--space-sm);color:var(--tp-text);font-weight:600;white-space:nowrap;position:sticky;left:0;background:var(--tp-card);z-index:1;">' + r + '</td>';
        cols.forEach(function(c) {
            var cell = cells[r + '||' + c];
            var color = cellColor(cell);
            var label = cellLabel(cell);
            var tip = '';
            if (cell) {
                var bits = [];
                ['direct','partial','equivalent','continuity','none'].forEach(function(kk) {
                    if (cell.kinds[kk]) bits.push(kk + ':' + cell.kinds[kk]);
                });
                tip = r + ' / ' + c + ' · ' + bits.join(' · ');
            }
            var clickAttr = cell ? 'onclick="window._tpFamRegion=\'' + (cell.families[0].rgn || 'ALL') + '\';tpSwitchTab(\'tp-families\');tpRender();" style="cursor:pointer;"' : '';
            html += '<td class="tp-heatmap-cell" ' + clickAttr + ' title="' + tip + '" style="padding:0;">';
            html += '<div style="width:38px;height:30px;margin: var(--space-2xs);border-radius: var(--radius-md);background:' + color + ';color:#fff;display:flex;align-items:center;justify-content:center;font-weight:700;font-size: var(--fs-xs);">' + label + '</div>';
            html += '</td>';
        });
        html += '</tr>';
    });
    html += '</tbody></table></div>';
    html += '<div style="margin-top: var(--space-sm);display:flex;gap: var(--space-sm);flex-wrap:wrap;font-size: var(--fs-xs);color:var(--tp-dim);">';
    html += '<span><span style="display:inline-block;width:10px;height:10px;background:rgba(34,197,94,0.85);border-radius: var(--radius-sm);vertical-align:middle;"></span> Probada</span>';
    html += '<span><span style="display:inline-block;width:10px;height:10px;background:rgba(132,204,22,0.80);border-radius: var(--radius-sm);vertical-align:middle;"></span> Continuidad MY</span>';
    html += '<span><span style="display:inline-block;width:10px;height:10px;background:rgba(56,189,248,0.80);border-radius: var(--radius-sm);vertical-align:middle;"></span> Por similar</span>';
    html += '<span><span style="display:inline-block;width:10px;height:10px;background:rgba(245,158,11,0.85);border-radius: var(--radius-sm);vertical-align:middle;"></span> Parcial</span>';
    html += '<span><span style="display:inline-block;width:10px;height:10px;background:rgba(239,68,68,0.85);border-radius: var(--radius-sm);vertical-align:middle;"></span> Sin cubrir</span>';
    html += '<span style="color:var(--tp-dim);">Click en celda para filtrar familias</span>';
    html += '</div>';
    html += '</div>';
    return html;
}



// ══════════════════════════════════════════════════════════════════════
// [2.22.0] REVISAR Y ACEPTAR LA SEMANA — una prueba a la vez (uiFlow)
//
// Aceptar era UN botón sobre un tablero de cinco columnas: en el teléfono nadie
// revisaba prueba por prueba. Aquí cada prueba de la PROPUESTA es una tarjeta con su
// semáforo (tpWeekItemRisk, la definición única) y una decisión: así está / otro día /
// quitar. Al final, el resumen y "Aceptar la semana".
//  - Todo por IDENTIDAD (planId + uid), nunca índice — la regla de v23.
//  - Escribe solo con los escritores de siempre: tpMoveItemToDay, tpRemoveWeeklyItemNow,
//    tpRestoreWeeklyItem, tpAcceptWeeklyPlan. "Así está" no escribe nada.
//  - Deshacer un "Quitar" es "↩ Devolver" en el resumen (reinserta ESE objeto). Un
//    undoableAction restauraría la foto entera y se llevaría los movimientos posteriores.
// ══════════════════════════════════════════════════════════════════════

/**
 * Qué se revisa y en qué orden. PURA (recibe el tablero de tpWeekBoardRows).
 * Lo que no tiene día va primero (es lo que pide atención); luego por día de prueba.
 * Las ya hechas no se preguntan: se cuentan aparte.
 */
function tpReviewWeekPick(board) {
    var rows = (board && board.rows) || [];
    var order = TP_DAY_ORDER;
    var pend = rows.filter(function(r) { return r && !r.done; }).map(function(r, i) { return { r: r, i: i }; });
    pend.sort(function(a, b) {
        var da = a.r.testDay ? order.indexOf(a.r.testDay) : -1;
        var db = b.r.testDay ? order.indexOf(b.r.testDay) : -1;
        return da !== db ? da - db : a.i - b.i;
    });
    return {
        rows: pend.map(function(x) { return x.r; }),
        sectionOf: function(r) { return r.testDay ? (TP_DAY_LABELS[r.testDay] || r.testDay) : 'Sin día'; },
        done: rows.filter(function(r) { return r && r.done; }).length
    };
}

var _tpReview = null;   // {planId, weekDate, choice:{uid:'ok'|'move'|'drop'}, day:{uid:dia}, moved:[], removed:[]}

function tpReviewWeekOpen(weekDate) {
    var wd = weekDate || (typeof tpBoardWeekDate === 'function' ? tpBoardWeekDate() : null);
    var vig = tpWeekPlanFor(wd);
    if (!vig || !vig.plan) { showToast('Esta semana no tiene plan. Ármalo primero en Plan → Mi semana.', 'info'); return false; }
    if (vig.accepted) { showToast('La semana del ' + wd + ' ya está aceptada.', 'info'); return false; }
    tpEnsureItemUids();
    var b = tpWeekBoardRows({ planId: vig.planId });
    var pick = tpReviewWeekPick(b);
    if (!pick.rows.length) {
        showToast('La propuesta no tiene pruebas pendientes que revisar.', 'info');
        return false;
    }
    _tpReview = { planId: vig.planId, weekDate: wd, choice: {}, day: {}, moved: [], removed: [], doneBefore: pick.done };
    return uiFlowOpen({
        id: 'weekReview',
        title: '🔎 Revisar la semana',
        subtitle: 'del ' + wd,
        saveLabel: 'Listo ▸',
        steps: pick.rows.map(function(r) {
            var uid = r.uid;
            return {
                key: uid,
                section: pick.sectionOf(r),
                title: r.shortName || r.desc,
                render: function(host) { _tpReviewCard(host, uid); },
                save: function(host) { return _tpReviewSave(host, uid); }
            };
        }),
        onFinal: _tpReviewFinalHTML,
        onClose: function() {
            _tpReview = null;
            if (typeof tpRender === 'function') tpRender();
            if (typeof tpUpdateBadges === 'function') tpUpdateBadges();
        }
    });
}

/** La fila VIVA de un uid (el plan pudo cambiar a media revisión). */
function _tpReviewRow(uid) {
    if (!_tpReview) return null;
    var b = tpWeekBoardRows({ planId: _tpReview.planId });
    return ((b && b.rows) || []).filter(function(r) { return r.uid === uid; })[0] || null;
}

function _tpReviewCard(host, uid) {
    var r = _tpReviewRow(uid);
    if (!r) {
        host.innerHTML = '<p class="uf-note">Esta prueba ya no está en la semana (se quitó o cambió desde otro equipo). Toca <b>Después</b> para seguir.</p>';
        return;
    }
    var ch = _tpReview.choice[uid] || 'ok';
    var lvl = r.risk && r.risk.level;
    var dias = (r.preconDay ? (TP_DAY_LABELS[r.preconDay] || r.preconDay) + ' → ' : '') + (r.testDay ? (TP_DAY_LABELS[r.testDay] || r.testDay) : 'sin día');
    var veh = r.vehicleAny
        ? '🚗 …' + escapeHtml(String(r.vehicleAny.vin || '').slice(-6)) + (r.stage ? ' · ' + escapeHtml(r.stage.label) : '')
        : 'Sin vehículo todavía';
    var h = '<div class="uf-kicker">' + escapeHtml(r.variantTag || '') + (r.rgn ? ' · ' + escapeHtml(r.rgn) : '') + (r.reg ? ' · ' + escapeHtml(r.reg) : '') + '</div>' +
        '<div class="uf-q">' + escapeHtml(r.shortName || r.desc) + '</div>' +
        '<div class="uf-facts">' +
            '<div><span>Preacon → prueba</span><b>' + escapeHtml(dias) + '</b></div>' +
            '<div><span>Reposo</span><b>' + (r.soakHours || '—') + ' h</b></div>' +
            '<div><span>Vehículo</span><b>' + veh + '</b></div>' +
        '</div>';
    if (r.risk && r.risk.reasons && r.risk.reasons.length) {
        h += '<div class="uf-list ' + (lvl === 'riesgo' ? 'is-bad' : 'is-warn') + '"><b>' + (lvl === 'riesgo' ? '🔴 Revisa' : '⚠️ Atención') + '</b>' +
             r.risk.reasons.map(function(x) { return '<div>' + escapeHtml(x.text) + '</div>'; }).join('') + '</div>';
    }
    h += '<div class="uf-choices" role="radiogroup" aria-label="¿Qué hacemos con esta prueba?">' +
        _tpReviewChoiceBtn(uid, 'ok', '✔ Así está', ch) +
        _tpReviewChoiceBtn(uid, 'move', '📅 Otro día', ch) +
        _tpReviewChoiceBtn(uid, 'drop', '✕ Quitar de la semana', ch) +
        '</div>';
    if (ch === 'move') {
        var _pl = _tpIdx(_tpReview.planId);
        var workDays = _pl ? tpWorkDaysFor(_pl.plan) : {};
        var slots = tpSlotsForSoak(r.soakHours || tpSoakHoursFor(r.cfg || {}).hours, workDays)
            .filter(function(s) { return !s.spillsNextWeek && s.test !== r.testDay; });
        var sel = _tpReview.day[uid] || '';
        h += '<div class="uf-field"><span>¿Qué día se prueba?</span><div class="uf-choices" id="uf-tp-day">' +
            (slots.length ? slots.map(function(s) {
                return '<button type="button" class="uf-choice' + (sel === s.test ? ' is-on' : '') + '" aria-pressed="' + (sel === s.test) + '" ' +
                       'onclick="_tpReviewPickDay(\'' + uid + '\',\'' + s.test + '\')">' + escapeHtml(s.testLabel) +
                       ' <small>(preacon ' + escapeHtml(s.preconLabel) + ')</small></button>';
            }).join('') : '<p class="uf-note">Con ' + (r.soakHours || '—') + ' h de reposo no hay otro día posible esta semana.</p>') +
            '</div></div>';
    } else if (ch === 'drop') {
        h += '<p class="uf-note">Sale de esta semana. Si te equivocas, al final puedes devolverla.</p>';
    }
    host.innerHTML = h;
}

function _tpReviewChoiceBtn(uid, val, label, cur) {
    var on = cur === val;
    return '<button type="button" role="radio" class="uf-choice' + (on ? ' is-on' : '') + '" aria-checked="' + on + '" ' +
           'onclick="_tpReviewChoose(\'' + uid + '\',\'' + val + '\')">' + label + '</button>';
}

function _tpReviewChoose(uid, val) {
    if (!_tpReview) return;
    _tpReview.choice[uid] = val;
    var host = document.querySelector('#ui-flow .uf-card');
    if (host) _tpReviewCard(host, uid);
}
function _tpReviewPickDay(uid, day) {
    if (!_tpReview) return;
    _tpReview.day[uid] = day;
    var host = document.querySelector('#ui-flow .uf-card');
    if (host) _tpReviewCard(host, uid);
}

function _tpReviewSave(host, uid) {
    if (!_tpReview) return { ok: false, msg: 'La revisión ya se cerró.' };
    var r = _tpReviewRow(uid);
    if (!r) return { ok: false, msg: 'Esta prueba ya no está en la semana: toca "Después".' };
    var ch = _tpReview.choice[uid] || 'ok';
    if (ch === 'ok') return { ok: true };
    if (ch === 'move') {
        var day = _tpReview.day[uid];
        var box = host && host.querySelector('#uf-tp-day');
        if (!day) return { ok: false, field: box, msg: 'Elige el día, o toca "✔ Así está".' };
        var res = tpMoveItemToDay(_tpReview.planId, uid, day, { via: 'revision' });
        if (!res.ok) return { ok: false, field: box, msg: res.reason };
        _tpReview.moved.push({ uid: uid, name: r.shortName || r.desc, from: res.from, to: res.to });
        return { ok: true };
    }
    var rm = tpRemoveWeeklyItemNow(_tpReview.planId, uid, { via: 'revisión de la semana' });
    if (!rm.ok) return { ok: false, msg: rm.reason };
    _tpReview.removed.push({ uid: uid, name: r.shortName || r.desc, item: rm.item, atIdx: rm.atIdx, back: false });
    return { ok: true };
}

/** ↩ Devolver desde el resumen: reinserta ese mismo objeto. */
function tpReviewRestore(uid) {
    if (!_tpReview) return;
    var x = _tpReview.removed.filter(function(y) { return y.uid === uid; })[0];
    if (!x || x.back) return;
    var res = tpRestoreWeeklyItem(_tpReview.planId, x.item, x.atIdx);
    if (!res.ok) { showToast(res.reason, 'error'); return; }
    x.back = true;
    showToast('Volvió a la semana: ' + x.name, 'success');
    var body = document.getElementById('uf-body');
    if (body && typeof uiFlowGoTo === 'function') uiFlowGoTo(9999);   // repinta el resumen
}

function tpReviewAccept() {
    if (!_tpReview) return;
    var pid = _tpReview.planId;
    if (typeof authCan === 'function' && !authCan('plan.manage')) {
        if (typeof authRequire === 'function') authRequire('plan.manage', 'aceptar un plan semanal');
        return;
    }
    tpAcceptWeeklyPlan(pid);
    var n = _tpIdx(pid);
    if (n && n.plan && n.plan.accepted && typeof uiFlowClose === 'function') uiFlowClose('done');
}

function _tpReviewFinalHTML(model) {
    if (!_tpReview) return '';
    var b = tpWeekBoardRows({ planId: _tpReview.planId });
    var rows = (b && b.rows) || [];
    var riesgo = rows.filter(function(r) { return !r.done && r.risk && r.risk.level === 'riesgo'; }).length;
    var sinRev = model.cards.filter(function(c) { return c.status !== 'hecho'; }).length;
    var h = '<div class="uf-final-title">' + (b && b.accepted ? '✔ Semana aceptada' : 'Semana del ' + tpWeekLabel(_tpReview.weekDate)) + '</div>';
    h += '<div class="uf-stats">' +
        '<div class="uf-stat"><b>' + rows.length + '</b><span>Pruebas en la semana</span></div>' +
        '<div class="uf-stat"><b class="is-ok">' + _tpReview.moved.length + '</b><span>Movidas</span></div>' +
        '<div class="uf-stat"><b class="' + (riesgo ? 'is-bad' : 'is-ok') + '">' + riesgo + '</b><span>Con riesgo</span></div>' +
        '</div>';
    if (_tpReview.moved.length) {
        h += '<div class="uf-list is-ok"><b>📅 Movidas</b>' + _tpReview.moved.map(function(m) {
            return '<div>' + escapeHtml(m.name) + ': ' + escapeHtml(TP_DAY_LABELS[m.from] || 'sin día') + ' → ' + escapeHtml(TP_DAY_LABELS[m.to] || m.to) + '</div>';
        }).join('') + '</div>';
    }
    if (_tpReview.removed.length) {
        h += '<div class="uf-list"><b>✕ Quitadas</b>' + _tpReview.removed.map(function(x) {
            return '<div class="uf-row">' + escapeHtml(x.name) + (x.back
                ? ' <span class="u-muted">· devuelta</span>'
                : ' <button type="button" class="uf-link" onclick="tpReviewRestore(\'' + x.uid + '\')">↩ Devolver</button>') + '</div>';
        }).join('') + '</div>';
    }
    if (sinRev) h += '<div class="uf-list is-warn">' + sinRev + ' prueba(s) sin revisar. Puedes aceptar igual o seguir revisando.</div>';
    if (_tpReview.doneBefore) h += '<p class="uf-note">' + _tpReview.doneBefore + ' prueba(s) ya estaban hechas y no se preguntaron.</p>';
    if (b && !b.accepted) {
        var why = (typeof authCan === 'function' && !authCan('plan.manage'))
            ? 'Tu rol no permite aceptar el plan. Lo acepta quien administra el plan; lo que moviste ya quedó guardado.' : '';
        h += '<button type="button" class="btn-primary uf-next" id="uf-tp-accept" onclick="tpReviewAccept()"' +
             (why ? ' disabled data-why="' + escapeHtml(why) + '" title="' + escapeHtml(why) + '"' : '') + '>✔ Aceptar la semana (' + rows.length + ' prueba' + (rows.length === 1 ? '' : 's') + ')</button>';
        if (why) h += '<p class="uf-note">' + escapeHtml(why) + '</p>';
    }
    return h;
}

// ══════════════════════════════════════════════════════════════════════
// v16.0 — Banners de ayuda de las pestañas de Test Plan (HELP_TABS vive en
// app.js, que carga primero, así que ya existe cuando se ejecuta esta línea).
// ══════════════════════════════════════════════════════════════════════
if (typeof HELP_TABS !== 'undefined') Object.assign(HELP_TABS, {
    'tp-dashboard': {
        title: 'Plan — resumen',
        text: 'Cobertura del plan de producción: cuántas pruebas exige el año, cuántas van y el presupuesto anual. Rojo = configuraciones críticas sin probar.',
        tips: [
            'Si no ves datos, ve primero a 🏭 Producción para importar el CSV del plan.',
            'La tarjeta "Presupuesto Anual" te dice si la capacidad del laboratorio alcanza para lo que falta del año.',
            'Toca cualquier barra o segmento de las gráficas para filtrar la tabla de configuraciones.'
        ]
    },
    'tp-myweek': {
        title: 'Mi semana',
        text: 'El tablero de lo que toca correr: una columna por día laborable. Cada prueba vive una sola vez, en su columna de PRUEBA — el preacondicionamiento se ve en el medidor del encabezado y en la tira de días de la tarjeta.',
        tips: [
            'Se entra desde el 🗓️ Calendario (▸ de cada semana) y se regresa con "🗓️ Calendario". La columna de HOY va resaltada; ◀ ▶ mueven de semana y "Ir a hoy" regresa.',
            'Una semana tiene UN plan. "Generar" reemplaza la propuesta que hubiera; uno aceptado no se pisa. "🗑 Borrar semana" quita el plan (aceptado o no) sin tocar las pruebas hechas, y el borrado ya no regresa con la sincronización.',
            'Con una propuesta, "🔎 Revisar y aceptar" te lleva prueba por prueba: así está, otro día (solo los días donde cabe el reposo) o quitarla. Lo quitado se puede devolver en el resumen, antes de aceptar.',
            'La tira de colores de cada tarjeta es su recorrido real: P = preacondicionamiento, · = reposo, T = prueba. Un soak de 36 h ocupa más días, y se ve.',
            '"↪ Mover" ofrece solo los días donde el reposo SÍ cabe; los imposibles salen deshabilitados con el motivo escrito.',
            'Marcar ✅ a mano deja un registro permanente marcado como "declarada" — sobrevive aunque borres el plan, pero nunca se disfraza de liberación real.',
            'El semáforo (⚠️ / 🔴) es un aviso interno anticipado, no un juicio: dice qué mirar hoy, no qué va a fallar.',
            'El ＋ de cada día agrega configuraciones, incluidas las que YA están en la semana: dos vehículos idénticos son un caso normal y ahora se pueden planear (se numeran "1 de 2" y "2 de 2").',
            '🔗 Vincular acredita una fila con una prueba real por VIN cuando el automático no la empató. Deja evidencia; palomear a mano solo declara.',
            'En un teléfono, TOCA el asa ⠿ y luego el día: el arrastre necesita ver el destino en pantalla y en móvil no cabe. Funciona igual con el plan ya aceptado.',
            '"🎛️ Armar semana" abre el generador AQUÍ MISMO: mueve los controles, mira la propuesta y genera — el tablero de abajo ya es el resultado. Una semana lleva a lo más ' + TP_WEEK_MAX_TESTS + ' pruebas.',
            'Las pruebas marcadas "⚡ no planeada" se liberaron en Pruebas sin que hubiera una fila que las esperara: entraron solas. Se pueden quitar del plan sin perder la evidencia.'
        ]
    },
    'tp-recovery': {
        title: 'Recuperación',
        text: 'Clasifica TODO lo pendiente por prioridad (P1 Europa COP → P5 EV), reparte en las semanas disponibles y avisa qué no alcanza. Marca semanas no disponibles y define "planear hasta".',
        tips: [
            'Marca como "no disponible" las semanas con paro/mantenimiento para que el reparto no cuente con esa capacidad.',
            'El indicador de riesgo de fecha límite (deadline) te avisa si algo urgente no va a alcanzar a tiempo con la capacidad actual.',
            'Es un pronóstico: no escribe planes. Para agendar una semana, ábrela desde el 🗓️ Calendario y usa "Armar la semana".'
        ]
    },
    'tp-production': {
        title: 'Producción',
        text: 'Importa aquí el CSV del plan de producción (se FUSIONA con lo anterior, no lo borra). De estos volúmenes salen las pruebas requeridas.',
        tips: [
            'El import es acumulativo: puedes volver a importar un CSV actualizado sin perder los meses ya cargados.',
            'Cada fila del CSV se agrupa en una "configuración" según Modelo, Motor, Transmisión, Regulación, etc.'
        ]
    },
    'tp-tested': {
        title: 'Probados',
        text: 'Registro manual de pruebas ya realizadas que no pasaron por el flujo normal de la plataforma (por ejemplo, capturadas antes de usar el sistema).',
        tips: ['Úsalo solo para poner al día el histórico — las pruebas nuevas deben registrarse desde Pruebas → Alta.']
    },
    'tp-families': {
        title: 'Familias',
        text: 'Agrupación por familia de emisiones: cobertura, evidencia de VINes (📋) y hace cuánto no se prueba cada familia (⏱).',
        tips: [
            'Una familia agrupa configuraciones con el mismo Modelo, Motor, Transmisión, Año y Regulación — se consideran equivalentes para efectos de prueba.',
            'El botón 📋 muestra los VINes probados de esa familia, ordenados del más reciente al más antiguo.',
            'El badge ⏱ se pone en rojo si la familia lleva más de 90 días sin probarse.'
        ]
    },
    'tp-planactual': {
        title: 'Plan actual',
        text: 'Vista consolidada del plan vigente: qué se ha decidido probar y en qué orden.'
    },
    'tp-planhistory': {
        title: 'Historial de planes',
        text: 'Planes semanales anteriores, para consultar qué se planeó y qué tanto se cumplió en semanas pasadas.'
    },
    'tp-rules': {
        title: 'Reglas',
        text: 'Cuántas pruebas por cada N unidades según región y norma: solo cuenta para el plan lo que tiene regla aquí. También la tabla de prioridad (en qué orden propone el armador) y el propósito precargado por región (COP solo Europa).',
        tips: [
            'Una configuración sin regla no exige pruebas: no entra al REQ, a la cobertura ni al generador.',
            'La regla de región + norma exacta tiene prioridad sobre la de región con "Todas".',
            'Para dejar fuera una familia aunque su norma tenga regla: Plan → Familias → 🚫 Sacar del conteo.',
            'Tabla de prioridad: el score es la suma de puntos. Arrastra regulaciones, actividades y familias a su nivel (0–10) y mira cómo se mueve el orden antes de guardar.',
            'El propósito por región define qué se precarga en Alta al iniciar una prueba desde el plan (editable aquí).'
        ]
    },
    'tp-simulator': {
        title: 'Simulador',
        text: '"¿Qué pasa si corro N pruebas/semana?" — proyecta cuándo llegas a 100% de cobertura con distintas capacidades. Útil para pedir recursos.',
        tips: ['Compara varios escenarios de capacidad (4, 8, 12, 20 pruebas/semana) para justificar una solicitud de más turnos o dinamómetros.']
    },
    'tp-calendar': {
        title: 'Calendario',
        text: 'La vista de planeación. Cada prueba realizada aparece en su DÍA DE PRUEBA (la fecha de prueba de Operación), nunca en el día en que se liberó o aprobó. En ámbar, lo planeado que falta; en gris, lo de una propuesta sin aceptar.',
        tips: ['El ▸ al inicio de cada semana la abre en Mi semana: ahí se arma, se mueven las pruebas de día y se vinculan. ✔ = plan aceptado, ⏳ = propuesta.',
               'Toca un día para ver sus pruebas con VIN; el VIN abre la ficha del vehículo, y "📅 Abrir la semana" lleva al tablero.',
               'Una prueba sin fecha de prueba no se puede poner en el calendario: se lista abajo para completarla.',
               '📤 Excel para auditoría arma el libro en inglés (resumen, proyección, un mes por hoja y la bitácora). Con "Plantilla en blanco" sale el mismo libro vacío para llenarse a mano.']
    },
});

// v16.0 — Tooltips de campo/control para Test Plan (registro global CASCADE_TOOLTIPS,
// definido en cop15.js que carga antes que este archivo).
if (typeof CASCADE_TOOLTIPS !== 'undefined') Object.assign(CASCADE_TOOLTIPS, {
    'tp-weekly-date': { title: 'Semana del', text: 'Lunes de la semana para la que vas a generar el plan. Por default toma el próximo lunes.' },
    'tp-armar-help': { title: 'Armar la semana', text: 'Tres pasos en orden. ① La semana: cada día dice si es asueto (no se prueba ni se preacondiciona), cuántas pruebas de emisiones y de correlación lleva, y qué más hay en la celda (quality checks, mantenimiento, capacitación…). Un día solo puede probar si el día de preacondicionar se trabaja: por eso el lunes no prueba (su preacondicionamiento sería el domingo) y el día después de un asueto tampoco. La correlación ocupa su lugar pero no cuenta para el REQ ni para el CoP. ② Qué probar: elige los mercados, mira lo que recomienda la tabla de prioridad y, si quieres otra, búscala en cascada (modelo → año → motor → …). ③ Generar reparte las pruebas en los días que definiste.' },
    'tp-veh-per-slot': { title: 'Vehículos por par', text: 'Cuántos vehículos puedes preacondicionar y probar en el MISMO par de días (lun→mar, mar→mie, …). Depende de cuántas celdas o áreas de soak tiene el laboratorio. La capacidad máxima de la semana es pares × este número. Se comparte con todos los dispositivos.' },
    'tpBacklog': { title: 'Pendientes de semanas anteriores', text: 'Configuraciones que ya se planearon antes y siguen sin probarse. Cada semana que pasa suben de prioridad para que no se queden al fondo. Solo entra a la semana lo que cabe en la capacidad — el resto se queda en la cola. "✕" la saca de la cola pero NO cuenta como probada: el déficit y la cobertura no cambian, y puedes restaurarla desde "Descartadas".' },
    'tp-copreq-help': { title: 'CoP de corporativo', text: 'Corporativo cuenta el CoP por año calendario: lo producido de enero a diciembre por familia, todos los años modelo juntos. Europa PRE-EURO 7 y General EURO-6C piden 3 ensayos hasta 7,500 unidades y 3 más por cada 5,000 (o fracción); Medio Oriente EURO-5 pide 1 ensayo por familia con producción en el año. Encendido, el Plan propone solo lo que le falta a cada familia y se lo pide a las configuraciones que siguen en producción. Apagado, esas normas vuelven a las reglas de ratio.' },
    'tp-reqpurpose-help': { title: 'Qué acredita el REQ de emisiones', text: 'Cascade tiene ocho propósitos de prueba y no todos miden emisiones. Una prueba de OBD II verifica el diagnóstico a bordo, no el escape: se registra y se ve en el historial, pero no baja el déficit de emisiones ni sube la cobertura. Aquí decides cuáles sí cuentan. Desmarcar no borra nada — la evidencia sigue guardada, así que volver a marcar devuelve los mismos números.' },
    'tp-ratio-help': { title: 'Reglas de Ratio', text: 'Define cuántas pruebas exige cada configuración por cada N unidades producidas, según región y regulación. SOLO cuenta para el plan lo que tiene regla aquí: una configuración sin regla no exige pruebas, no entra a la cobertura, al generador ni al Excel para auditoría. La regla de región + norma exacta gana sobre la de región con "Todas". Para dejar fuera una familia completa aunque su norma tenga regla, usa "🚫 Sacar del conteo" en Plan → Familias (pide motivo y queda en el historial).' },
    'tp-carryover-help': { title: 'Cola de pendientes', text: 'Lo que quedó sin hacer en semanas anteriores. "Caducan" descarta lo que lleva demasiado tiempo arrastrándose (útil cuando cambian las prioridades) y "Máximo de la semana" limita cuántos lugares puede ocupar la cola, para que siempre quede espacio a lo actual. Ni caducar ni descartar cuentan como probado: el déficit y la cobertura no cambian.' },
    'tp-weekfilter-help': { title: 'Filtros de la semana', text: 'Restringe la propuesta a un subconjunto — por ejemplo solo body type 5DR y regulación EURO-6C — para dedicar la semana a ese tipo de vehículo. Los selectores se van estrechando entre sí, como la cascada del Alta. Las pruebas que fijaste a mano entran aunque no cumplan el filtro (se avisa).' },
    'tp-preview-help': { title: 'Propuesta en vivo', text: 'Lo que crearía "Generar" en este momento, con el día de preacondicionamiento y prueba de cada vehículo, su puntaje y de dónde salió (obligatoria, cola o déficit). Cambia solo al mover cualquier control de la izquierda.' },
    'tp-score-help': { title: 'Tabla de prioridad', text: 'El orden en que el armador propone pruebas sale de esta tabla: el score de cada configuración es la SUMA de sus puntos (regulación, actividad, familia, pendientes, días sin probar, volumen y bonos). Arrastra una ficha a otro nivel, o tócala y toca el nivel; varios pueden compartir nivel. Abajo se ve cómo se mueve el orden ANTES de guardar. Guardar cambia la tabla para todo el laboratorio y queda en el historial de cambios.' },
    'tp-purpose-region-help': { title: 'Propósito por región', text: 'Qué propósito se precarga automáticamente en Alta cuando inicias una prueba desde el plan, según la región de la configuración (regla: COP solo para Europa; el resto son auditorías internas). El técnico siempre puede cambiarlo manualmente en Alta.' },
    'tp-csvimport-help': { title: 'Importar Plan de Producción', text: 'El CSV se FUSIONA con lo que ya tenías cargado — no borra meses anteriores, solo agrega o actualiza los que vengan en el archivo nuevo. Columnas esperadas: codigo_config, Modelo, Motor, Regulación, Región, etc. y una columna por mes (ej. Feb-26).' },
    'tp-availability-help': { title: 'Disponibilidad por semana', text: 'Marca "No disponible" las semanas de mantenimiento/paro del dinamómetro (no cuentan capacidad). "Cap" = número de pruebas que caben esa semana; "días" = cuántos días de la semana asistes. La capacidad real es pruebas/semana, no pruebas/día — puedes correr más de una por día.' },
    'tp-priority-help': { title: 'Reglas de Prioridad', text: 'Se evalúan de arriba a abajo — la PRIMERA regla que coincide asigna la prioridad (P1 = más urgente). Cada columna es un filtro que se va acotando en cascada; "Todas" es comodín. "Niveles" define cuántas prioridades (P1..P10) existen.' },
    'tp-req-help': { title: 'Pruebas requeridas (Req.)', text: 'Se calcula así: (Vol.Plan + Hist) × ratio / por, según la regla de Reglas → Ratio que coincida con la región y regulación de esta configuración. Toca el número de cualquier fila para ver la fórmula exacta y qué regla se usó. Un punto ámbar ● significa que no hay regla específica para esa región/regulación — se usó una regla comodín.' },
    'tp_week_add': { title: 'Agregar una prueba', text: 'El ＋ de cada día agrega una configuración a ese día. Puedes agregar una que YA esté en la semana: son dos vehículos distintos de la misma configuración, que es un caso normal del laboratorio. El menú ⋯ de una tarjeta tiene el atajo "⧉ Otra unidad igual".' },
    'tp_week_link': { title: 'Vincular con una prueba', text: 'Cuando la liberación no acreditó la fila sola (el vehículo se registró por fuera del plan, o son dos idénticos y hay que decir cuál es cuál), aquí eliges la prueba real por VIN. Vincular NO es lo mismo que palomear a mano: palomear declara sin respaldo, vincular deja el VIN. Si el vehículo es de otra configuración, queda registrado como sustitución con sus diferencias.' },
    'tp_week_subst': { title: 'Alcance de la sustitución', text: '🎯 Misma familia es la sustitución equivalente: solo cambia rin, carrocería, tracción o paquete. 📋 Misma región y norma puede cambiar hasta el motor — sirve para cubrir la norma, no para sustituir esa familia. 🌍 Misma región solo comparte el mercado. Las que se alejan del núcleo salen marcadas ⚠️ y el nivel queda grabado en el registro.' },
    'tp_week_kpis': { title: 'La semana de un vistazo', text: 'Planeadas / hechas / en curso / movidas / en riesgo. "Hechas" incluye las declaradas a mano (pasa el cursor para ver cuántas). "Movidas" son las que cambiaron de día respecto al plan original — no es un error, es el registro de que la semana se reacomodó. "En riesgo" es un aviso interno anticipado, no un juicio.' },
    'tp-dormant-help': { title: 'Configuración inactiva', text: 'Lleva 3 o más meses seguidos sin volumen planeado. Puedes marcarla "Pausada" (deja de exigir pruebas y de contar en cobertura) o confirmar que sigue vigente.' }
});
