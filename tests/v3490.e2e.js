// ╔══════════════════════════════════════════════════════════════════════╗
// ║  3.49.0 — Plan → Reglas en el teléfono y en la computadora             ║
// ╚══════════════════════════════════════════════════════════════════════╝
// App real con el catálogo completo: cuánto mide, decidir lo pendiente, corregir una regla
// tocándola, borrar y deshacer, y mover la tabla de prioridad.
const { chromium } = require('playwright');
const path = require('path');
const ROOT = 'file://' + path.join(__dirname, '..', process.env.E2E_BUNDLE ? 'kia-emlab-unified.html' : 'index.html');
let fallas = 0;
const ok = (n, c, d) => { console.log((c ? '  ok  ' : '  FALLA  ') + n + (c || d === undefined ? '' : '  → ' + d)); if (!c) fallas++; };

(async () => {
    const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
    await Promise.all([[427, 840], [1280, 800]].map(async ([w, h]) => {
        const T = w + ': ', errs = [];
        const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: w < 900, timezoneId: 'America/Mexico_City', locale: 'es-MX' });
        const page = await ctx.newPage();
        page.on('pageerror', e => errs.push(e.message));
        await page.route(/^https?:/, r => r.abort());
        await page.addInitScript(() => {
            if (sessionStorage.getItem('s')) return; sessionStorage.setItem('s', '1');
            localStorage.setItem('kia_auth_session', JSON.stringify({ operatorId: 'ana', operatorName: 'Ana', expiresAt: '2099-01-01T00:00:00.000Z' }));
            localStorage.setItem('kia_panel_v1', JSON.stringify({ operators: [{ id: 'ana', name: 'Ana', role: 'Manager', active: true }], tasks: [], projects: [], alerts: [] }));
            localStorage.setItem('kia_fb_sync_modules', '{}'); localStorage.setItem('kia_tour_done', '1');
            ['global', 'today', 'testplan', 'inventory', 'panel', 'cop', 'cop15'].forEach(m => localStorage.setItem('kia_tour_done_' + m, '1'));
        });
        await page.goto(ROOT);
        await page.waitForFunction(() => typeof tpRenderRules === 'function' && allConfigurations.length > 100 && document.getElementById('auth-overlay').classList.contains('is-gone'), null, { timeout: 30000 });
        await page.evaluate(() => {
            tpState.rules = tpDefaultRules(); tpState.months = ['Dec-26', 'Jan-27']; tpState.planFirstMonth = 'Dec-26';
            tpState.planData = allConfigurations.map((c, i) => { const g = k => String(c[k] || '').trim(), v = [0, 1200, 300, 5400, 80, 0, 2600, 950][i % 8];
                return { id: i, desc: g('codigo_config_text'), mod: g('Modelo'), my: g('MODEL YEAR (VIN)'), tx: g('TRANSMISSION'), ep: g('ENVIRONMENT PACKAGE'), reg: g('EMISSION REGULATION'), drv: g('DRIVE TYPE'),
                    eng: g('ENGINE CAPACITY'), tire: g('TIRE ASSY'), rgn: g('REGION'), body: g('BODY TYPE'), engpkg: g('ENGINE PACKAGE'), hist: 0, m: [v, v], total: 2 * v }; });
            tpSave(); dashGo('testplan', 'tp-rules');
        });
        await page.waitForSelector('.rg-rule');
        const med = () => page.evaluate(() => ({ alto: document.getElementById('platform-testplan').scrollHeight / innerHeight, ancho: document.documentElement.scrollWidth - innerWidth }));
        const a = await med();
        ok(T + 'mide menos de 3 pantallas (antes 17 en el teléfono)', a.alto < 3 && a.ancho <= 0, JSON.stringify(a));
        const chicos = await page.evaluate(() => [...document.querySelectorAll('.rg button, .rg summary')].filter(e => e.offsetParent && !e.classList.contains('cascade-help-btn') && e.getBoundingClientRect().height < 30).map(e => e.textContent.trim().slice(0, 30)));
        ok(T + 'todo lo que se toca mide al menos 30 px de alto', !chicos.length, chicos.join(' | '));

        // Decidir lo pendiente, y deshacerlo.
        const tot = () => page.evaluate(() => tpGetAnalysis().reduce((s, x) => s + x.required, 0));
        const antes = await tot();
        ok(T + 'arriba sale lo que falta decidir', /normas con producción no tienen regla/.test(await page.locator('.rg-pend').innerText()));
        await page.locator('.rg-pend button', { hasText: 'Así está bien' }).click();
        await page.waitForTimeout(500);
        ok(T + '"Así está bien" lo quita sin cambiar lo que se pide', await page.locator('.rg-pend').count() === 0 && await tot() === antes);
        ok(T + 'queda en el grupo de las que no piden pruebas', /No se les piden pruebas/.test(await page.locator('.rg').innerText()));

        // Corregir una regla.
        const usa = page.locator('.rg-rule', { hasText: 'EE. UU. · SULEV 30' });
        await usa.click();
        const lee = () => page.locator('#rg-prev').innerText();
        const p0 = await lee();
        await page.fill('#rg-ratio', '20');
        const p1 = await lee();
        ok(T + 'al teclear dice qué va a cambiar', /Aplica a 14 configuraciones y pide/.test(p0) && /El total de estas reglas pasa de/.test(p1), p0 + ' / ' + p1);
        ok(T + 'el número se ve completo', await page.evaluate(() => ['ratio', 'per'].every(k => { const e = document.getElementById('rg-' + k); return e.scrollWidth <= e.clientWidth && e.clientWidth > 60; })));
        await page.fill('#rg-per', '');
        await page.locator('#globalModal button', { hasText: 'Guardar' }).click();
        ok(T + 'sin unidades no guarda y lo dice en el campo', await page.locator('#rg-per[aria-invalid="true"]').count() === 1);
        await page.fill('#rg-per', '15000');
        await page.locator('#globalModal button', { hasText: 'Guardar' }).click();
        await page.waitForTimeout(500);
        ok(T + 'guardada: la frase cambia, el plan pide más y queda en el historial', /20 pruebas por cada 15,000 unidades/.test(await usa.innerText()) && await tot() > antes &&
            await page.evaluate(() => auditGetTrail().some(e => e.action === 'regla_editada')));

        // Una igual a otra no entra.
        await page.locator('.rg-head button', { hasText: 'Agregar' }).click();
        await page.selectOption('#rg-region', 'USA'); await page.selectOption('#rg-regulation', 'SULEV 30');
        await page.locator('#globalModal button', { hasText: 'Guardar' }).click();
        ok(T + 'no deja una segunda regla para lo mismo', /Ya hay una regla para eso/.test(await page.locator('#globalModal').innerText()));
        await page.locator('#globalModal button', { hasText: 'Cancelar' }).click();
        await page.waitForTimeout(300);

        // Borrar y deshacer.
        const n0 = await page.evaluate(() => tpState.rules.length);
        await usa.click();
        await page.locator('#rg-del').click();
        await page.locator('.custom-modal-overlay [data-action="confirm"]').click();
        await page.waitForTimeout(400);
        const n1 = await page.evaluate(() => tpState.rules.length);
        await page.locator('#toast-container button, .toast button', { hasText: 'Deshacer' }).last().click();
        await page.waitForTimeout(400);
        ok(T + 'borrar pregunta, y Deshacer la regresa', n1 === n0 - 1 && await page.evaluate(() => tpState.rules.length) === n0, n0 + '→' + n1);

        // La tabla de prioridad: una cosa a la vez, y un borrador no se confunde con lo vigente.
        ok(T + 'cerrada muestra cinco familias, y por qué al tocar', await page.locator('.tp-score-prev > li').count() === 5);
        await page.locator('.tp-score-prev summary').first().click();
        ok(T + 'el porqué suma el total', await page.evaluate(() => { const li = document.querySelector('.tp-score-prev > li');
            return [...li.querySelectorAll('.tp-score-why b')].reduce((s, b) => s + Number(b.textContent), 0) === parseFloat(li.querySelector('.tp-score-total').textContent); }));
        const orden = () => page.evaluate(() => [...document.querySelectorAll('.tp-score-prev > li')].slice(0, 5).map(l => l.querySelector('.tp-score-name').textContent).join('|'));
        const o0 = await orden();
        await page.locator('#tp-score-head button', { hasText: 'Cambiar' }).click();
        ok(T + 'abierta enseña un solo tablero', await page.locator('.tp-score-board').count() === 1);
        await page.locator('.tp-score-chip', { hasText: /^PRE-EURO 7$/ }).click();
        await page.locator('.tp-score-level[data-drag-cell="reg::0"]').click();
        await page.waitForTimeout(400);
        await page.locator('#tp-score-ui .hist-chip', { hasText: 'Familia' }).click();
        ok(T + 'cambiar de tablero conserva lo movido', await page.evaluate(() => _tpScoreDirty()) && await page.locator('#tp-score-board-fam').count() === 1);
        ok(T + 'Familia cuenta las que nadie ha movido en vez de pintarlas todas', await page.locator('#tp-score-board-fam .tp-score-chip').count() < 9 && /familias. Busca la que quieras mover/.test(await page.locator('#tp-score-board-fam').innerText()));
        await page.fill('.tp-score-search', 'cl4mh');
        await page.locator('#tp-score-board-fam .tp-score-chip').first().click();
        await page.locator('.tp-score-level[data-drag-cell="fam::9"]').click();
        ok(T + 'buscarla y tocar el nivel la mueve', await page.locator('.tp-score-level[data-drag-cell="fam::9"] .tp-score-chip').count() === 1);
        ok(T + 'la lista enseña las que se movieron, no las primeras', await page.evaluate(() => { const l = [...document.querySelectorAll('.tp-score-prev > li')];
            return l.length > 0 && l.every(x => x.querySelector('.tp-score-up, .tp-score-down')); }));
        await page.locator('#tp-score-ui .hist-chip', { hasText: 'Puntos' }).click();
        const corta = await page.evaluate(() => [...document.querySelectorAll('.tp-score-num input')].filter(e => { const c = e.closest('.tp-score-tiers').getBoundingClientRect(), r = e.parentElement.lastElementChild.getBoundingClientRect();
            return e.scrollWidth > e.clientWidth || r.right > c.right; }).length);
        ok(T + 'los puntos caben en su recuadro y se leen completos', corta === 0, corta);
        await page.locator('#tp-score-head button', { hasText: 'Cerrar' }).click();
        ok(T + 'al cerrar sin guardar sigue el orden vigente y lo avisa', await orden() === o0 && /no la has guardado/.test(await page.locator('#tp-score-head').innerText()));
        const b = await med();
        ok(T + 'nada se sale a lo ancho', b.ancho <= 0, JSON.stringify(b));
        ok(T + 'sin errores de página', !errs.length, errs.join(' | '));
        await ctx.close();
    }));
    await browser.close();
    console.log(fallas ? '\nv3490: ' + fallas + ' falla(s)' : '\nv3490: todo ok');
    process.exitCode = fallas ? 1 : 0;
})().catch(e => { console.error(e); process.exit(1); });
