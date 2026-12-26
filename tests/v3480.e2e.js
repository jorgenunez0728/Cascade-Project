// [3.48.0] Equipos en pantalla: corto, sin perder nada, y cada acceso cae donde debe.
const { chromium } = require('playwright'), path = require('path');
const URL = 'file://' + path.join(__dirname, '..', process.env.BUNDLE ? 'kia-emlab-unified.html' : 'index.html');
let bad = 0; const chk = (t, c, x) => { if (!c) bad++; console.log((c ? '  ✓ ' : '  ✗ ') + t + (c ? '' : ' → ' + JSON.stringify(x))); };
const seed = () => { localStorage.setItem('kia_fb_sync_modules', '{}'); localStorage.setItem('kia_tour_done', '1');
    ['today', 'testplan', 'inventory', 'panel', 'cop', 'cop15'].forEach(m => localStorage.setItem('kia_tour_done_' + m, '1')); };
async function run(b, w, h) {
    const p = await b.newPage({ viewport: { width: w, height: h }, hasTouch: w < 1000 }), errs = [], T = w + ' px · ';
    p.on('pageerror', e => errs.push(e.message)); await p.route(/^https?:/, r => r.abort()); await p.addInitScript(seed);
    await p.goto(URL); await p.waitForFunction(() => typeof invEquipOpen === 'function' && document.readyState === 'complete'); await p.waitForTimeout(700);
    await p.evaluate(() => { const o = document.getElementById('auth-overlay'); if (o) o.remove();
        authState.currentUser = { id: 'u1', name: 'Persona Demo', role: 'Técnico' }; authState.sessionActive = true;
        invPreloadData(); uiNavHints(document); ['tp', 'inv', 'pn'].forEach(uiTabGroupsInit); uiTabRolesApply(); dashGo('inventory', 'inv-equipment'); });
    await p.waitForTimeout(500);
    const mide = () => p.evaluate(() => ({ alto: document.querySelector('#platform-inventory').scrollHeight / innerHeight, sobra: document.documentElement.scrollWidth - innerWidth,
        filas: document.querySelectorAll('.eq-group').length, on: document.querySelector('.eq-filters .is-on').textContent.trim(), secs: [...document.querySelectorAll('.eq-sec')].map(e => e.textContent.trim()) }));
    let m = await mide();
    chk(T + 'con los 49 de fábrica cabe en ' + m.alto.toFixed(1) + ' pantallas (tope 3; antes 9 a 14)', m.alto <= 3 && m.sobra <= 1, m);
    chk(T + 'abre en Pendientes con lo que detiene pruebas primero', /^Pendientes/.test(m.on) && /^Detienen pruebas/.test(m.secs[0]), m);
    chk(T + 'pregunta si falta subir el F11', await p.locator('.eq-note').count() === 1);
    chk(T + 'la pestaña Equipos queda a la vista', await p.evaluate(() => { const t = document.querySelector('#inv-tabs-bar .tp-tab.active').getBoundingClientRect(), r = document.getElementById('inv-tabs-bar').getBoundingClientRect(); return t.left >= r.left - 1 && t.right <= r.right + 1; }));
    const al = await p.evaluate(() => pnActiveAlertGroups().filter(g => g.kind === 'cal-vencida-prueba').reduce((s, g) => s + g.n, 0));
    chk(T + '"Detienen pruebas" es el mismo número que en Alertas', m.secs[0].endsWith(String(al)), { sec: m.secs[0], al });

    // Buscar: letra por letra, sin perder el foco, en todos.
    await p.focus('#inv-eq-q'); await p.keyboard.type('mass 10', { delay: 15 });
    const q = await p.evaluate(() => ({ foco: document.activeElement.id, v: document.getElementById('inv-eq-q').value, items: [...document.querySelectorAll('.eq-i-txt b')].map(e => e.textContent) }));
    chk(T + 'el buscador no pierde el foco y encuentra por nombre', q.foco === 'inv-eq-q' && q.v === 'mass 10' && q.items.some(x => /Mass 10/.test(x)), q);
    await p.fill('#inv-eq-q', 'zzz'); chk(T + 'sin resultados, dice qué hacer', /Ningún instrumento coincide/.test(await p.textContent('#inv-eq-body')));
    await p.evaluate(() => invEqSetFilter('pendientes'));

    // Abrir un equipo, registrar y que siga abierto.
    await p.locator('.eq-group > summary', { hasText: 'Dynamometer' }).first().click(); await p.waitForTimeout(150);
    const btn = await p.evaluate(() => { const b = [...document.querySelectorAll('.eq-group[open] .eq-item button')].filter(x => x.offsetWidth).map(x => x.getBoundingClientRect()); return Math.min(...b.map(r => Math.min(r.height, r.width))); });
    chk(T + 'los botones miden al menos ' + (w < 1000 ? 44 : 32) + ' px', Math.round(btn) >= (w < 1000 ? 44 : 32), btn);
    const antes = await p.evaluate(() => _invEqModel().counts.pendientes);
    await p.locator('.eq-group[open] .eq-item button', { hasText: 'Calibrado' }).first().click();
    await p.fill('#inv-calreg-date', '2099-01-01'); await p.click('#invModal button:has-text("Guardar")');
    chk(T + 'no acepta una fecha futura', await p.locator('#inv-calreg-date[aria-invalid="true"]').count() === 1);
    await p.evaluate(() => { document.getElementById('inv-calreg-date').value = localToday(); }); await p.click('#invModal button:has-text("Guardar")'); await p.waitForTimeout(400);
    const desp = await p.evaluate(() => ({ n: _invEqModel().counts.pendientes, abierto: !!document.querySelector('details.eq-group[open]') }));
    chk(T + 'al registrar baja el pendiente y el equipo sigue abierto', desp.n === antes - 1 && desp.abierto, { antes, desp });

    // Pocos pendientes y ninguno.
    await p.evaluate(() => { const iso = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
        invState.equipment.forEach((e, i) => { if (e.requiresCal !== 'No') e.nextCalDate = iso(i === 20 ? -12 : 200 + i); }); invSave(); invRender(); }); await p.waitForTimeout(300);
    const pocos = await p.evaluate(() => ({ filas: document.querySelectorAll('.eq-group').length, directo: !!document.querySelector('div.eq-group .eq-item'), nota: !!document.querySelector('.eq-note') }));
    chk(T + 'con uno pendiente sale directo, sin abrir nada', pocos.filas === 1 && pocos.directo && !pocos.nota, pocos);
    await p.evaluate(() => { invState.equipment.forEach(e => { if (e.nextCalDate && e.nextCalDate < localToday()) e.nextCalDate = '2099-01-01'; }); invSave(); invRender(); }); await p.waitForTimeout(300);
    chk(T + 'al día, lo dice y anuncia el siguiente', /Equipos al día.*El siguiente es/.test(await p.textContent('.eq-done')));

    // Accesos desde fuera.
    await p.evaluate(() => { const d = new Date(); d.setDate(d.getDate() + 5); const e = invState.equipment.find(x => x.requiresCal !== 'No'); e.nextCalDate = d.toISOString().slice(0, 10); invSave(); window.__id = e.id; });
    await p.evaluate(() => (0, eval)(PN_ALERT_KINDS['cal-7d'].go)); await p.waitForTimeout(400);
    chk(T + 'la alerta "vence esta semana" abre en Por vencer', /^Por vencer 1$/.test((await mide()).on.replace(/\s+/g, ' ')), await mide());
    const js = await p.evaluate(() => (dashCollectActivities().find(x => x.id === 'act-cal-' + window.__id) || { action: {} }).action.js);
    await p.evaluate(j => (0, eval)(j), js); await p.waitForTimeout(900);
    chk(T + '"Calibrar" desde HOY abre el registro, no la edición', await p.locator('#inv-calreg-date').isVisible(), js);
    chk(T + 'sin errores de JavaScript', !errs.length, errs);
    await p.close();
}
(async () => { const b = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
    await Promise.all([[427, 840], [820, 1180], [1280, 800]].map(v => run(b, v[0], v[1]))); await b.close();
    console.log(bad ? '✗ ' + bad + ' fallas' : '✓ 3.48.0 en orden'); process.exitCode = bad ? 1 : 0; })();
