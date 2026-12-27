// ╔══════════════════════════════════════════════════════════════════════╗
// ║  3.51.0 — El árbol en toda la plataforma, y Recuperación fuera         ║
// ╚══════════════════════════════════════════════════════════════════════╝
// Agregar, Sustituir, Corregir alta y Probados con el catálogo real; la semana sin celda;
// y que lo que apuntaba a la pestaña retirada caiga en el calendario.
const { chromium } = require('playwright');
const path = require('path');
const ROOT = 'file://' + path.join(__dirname, '..', process.env.E2E_BUNDLE ? 'kia-emlab-unified.html' : 'index.html');
let fallas = 0;
const ok = (n, c, d) => { console.log((c ? '  ok  ' : '  FALLA  ') + n + (c || d === undefined ? '' : '  → ' + d)); if (!c) fallas++; };

(async () => {
    const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
    await Promise.all([[427, 840], [1280, 800], [820, 1180, 'reduce']].map(async ([w, h, red]) => {
        const T = w + ': ', errs = [];
        const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: w < 1000, reducedMotion: red || 'no-preference', timezoneId: 'America/Mexico_City', locale: 'es-MX' });
        const page = await ctx.newPage();
        page.on('pageerror', e => errs.push(e.message));
        await page.route(/^https?:/, r => r.abort());
        await page.addInitScript(() => {
            if (localStorage.getItem('kia_panel_v1')) return;
            localStorage.setItem('kia_auth_session', JSON.stringify({ operatorId: 'ana', operatorName: 'Ana', expiresAt: '2099-01-01T00:00:00.000Z' }));
            localStorage.setItem('kia_panel_v1', JSON.stringify({ operators: [{ id: 'ana', name: 'Ana', role: 'Manager', active: true }], tasks: [], projects: [], alerts: [] }));
            localStorage.setItem('kia_fb_sync_modules', '{}'); localStorage.setItem('kia_tour_done', '1');
            ['global', 'today', 'testplan', 'inventory', 'panel', 'cop', 'cop15'].forEach(m => localStorage.setItem('kia_tour_done_' + m, '1'));
        });
        await page.goto(ROOT);
        await page.waitForFunction(() => typeof cfgPickOpen === 'function' && allConfigurations.length > 100 && document.getElementById('auth-overlay').classList.contains('is-gone'), null, { timeout: 30000 });
        const W = await page.evaluate(() => {
            tpState.planData = allConfigurations.filter((c, i) => i % 3 !== 1).map((c, i) => { const x = Object.assign(tpCfgFromCatalogRow(c), { id: 'x' + i, total: 200 + (i * 37 % 9) * 400, m: [] }); delete x._catalogOnly; return x; });
            tpState.rules = [{ id: 'r1', rgn: '*', reg: '*', ratio: 1, per: 1000, label: 'Todas' }];
            tpState.weeklyPlans = []; tpState.testedList = []; tpSave(); tpInvalidateCache();
            dashGo('testplan', 'tp-myweek');
            const lunes = tpIsoAddDays(tpBoardWeekDate(), 7);
            window._tpWeekDate = window._tpBoardWeek = lunes; tpGenerarSemana();
            return { lunes, pid: tpPlanId(tpWeekPlanFor(lunes).plan) };
        });
        const tocar = async loc => { await (w < 1000 ? loc.tap() : loc.click()); };
        const hoja = page.locator('#cfg-sheet');
        const recorrer = async () => {   // contesta siempre la primera opción hasta la tarjeta final
            for (let i = 0; i < 12 && !await page.locator('#cfg-sheet .ar-final [data-cfg]').count(); i++) {
                await page.waitForSelector('#cfg-sheet .is-front button.ar-card'); await tocar(page.locator('#cfg-sheet .is-front button.ar-card').first()); await page.waitForTimeout(450);
            }
        };
        // El contador baja animado: se espera a que llegue.
        const cuenta = n => page.waitForFunction(n => +document.getElementById('cfg-num').textContent === n, n, { timeout: 8000 }).then(() => true, () => false);
        const cabe = () => page.evaluate(() => { const b = document.querySelector('#cfg-sheet .ficha-body'); return b.scrollWidth <= b.clientWidth + 1; });

        // ── Agregar una prueba ──
        await page.evaluate(pid => tpWeekAddMenu(pid, 'jue'), W.pid); await cuenta(await page.evaluate(() => tpPickTreeRows().length));
        const ini = await page.evaluate(() => ({ n: +document.getElementById('cfg-num').textContent, t: tpPickTreeRows().length, q: [...document.querySelectorAll('.cfg-list [data-cfg]')].map(b => b.dataset.cfg),
            top: tpPickTreeRows().map(g => g.r).filter(r => r.deficit > 0).slice(0, 3).map(r => r.c.desc), txt: document.querySelector('.cfg-sub').textContent }));
        ok(T + 'Agregar: todo el catálogo en el árbol y las 3 que más faltan de entrada', ini.n === ini.t && ini.q.length === 3 && /jueves/.test(ini.txt), JSON.stringify(ini));
        ok(T + 'la hoja no se desborda', await cabe());
        await page.fill('#cfg-find', 'europa wgn'); await page.waitForTimeout(350);
        ok(T + 'buscar conserva el cursor y baja los puntos', await page.evaluate(() => document.activeElement.id === 'cfg-find' && document.querySelectorAll('.cfg-list .tp-pick-row').length > 0));
        await page.fill('#cfg-find', ''); await page.waitForTimeout(300);
        await recorrer();
        const cfg = await page.locator('#cfg-sheet .ar-final [data-cfg]').first().getAttribute('data-cfg');
        await tocar(page.locator('#cfg-sheet .ar-final [data-cfg]').first()); await page.waitForTimeout(300);
        const add = await page.evaluate(([pid, d]) => { const i = _tpIdx(pid).plan.items.filter(x => x.desc === d).pop(); return { dia: i && tpItemDay(i), p: i && i.purpose, esp: tpPurposeForCfg(tpConfigByDesc(d)), abierta: !!document.getElementById('cfg-sheet') }; }, [W.pid, cfg]);
        ok(T + 'queda en su día, con el propósito de su configuración, y la hoja se cierra', add.dia === 'jue' && (add.p || add.esp) === add.esp && !add.abierta, JSON.stringify(add));

        // ── Sustituir ──
        const s = await page.evaluate(pid => { const p = _tpIdx(pid).plan, it = p.items[0]; tpOpenSubstituteModal(pid, it.uid);
            const own = tpTireGroupKey(tpConfigByDesc(it.desc)); return { uid: it.uid, desc: it.desc, esp: tpPickTreeRows().filter(g => g.r.c.rgn === tpConfigByDesc(it.desc).rgn && tpTireGroupKey(g.r.c) !== own).length }; }, W.pid);
        await page.waitForTimeout(900);
        ok(T + 'Sustituir: se alcanzan todas las de su región', await cuenta(s.esp), s.esp);
        const otra = await page.evaluate(([pid, uid]) => { const it = _tpIdx(pid, uid).item, c = tpSubstituteCandidatesFor(it, { scope: 'region' }).filter(x => x.breaksCore && tpPickTreeRows().some(g => g.r.c.desc === x.desc))[0]; return c && { d: c.desc, f: tpPickTreeRows().filter(g => g.r.c.desc === c.desc).map(g => Object.keys(TP_PICK_TREE).map(k => g[k]))[0] }; }, [W.pid, s.uid]);
        for (let i = 0; i < 12 && !await page.locator('#cfg-sheet .ar-final [data-cfg]').count(); i++) {
            await page.evaluate(vs => { const b = [...document.querySelectorAll('#cfg-sheet .is-front button.ar-card')].filter(x => vs.includes(x.dataset.v))[0]; b.click(); }, otra.f); await page.waitForTimeout(450);
        }
        ok(T + 'una no equivalente lo dice antes de elegirla', /No es equivalente/.test(await page.innerText('#cfg-sheet .ar-final')) && /→/.test(await page.innerText('#cfg-sheet .cfg-foot')));
        await tocar(page.locator('#cfg-sheet .ar-final [data-cfg]').first()); await page.waitForTimeout(300);
        const sw = await page.evaluate(([pid, uid]) => { const i = _tpIdx(pid, uid).item; return { d: i.desc, sc: i.substitution && i.substitution.scope }; }, [W.pid, s.uid]);
        ok(T + 'sustituye y deja escrito el alcance', sw.d === otra.d && !!sw.sc && sw.sc !== 'familia', JSON.stringify(sw));

        // ── Corregir alta: la hoja encima del diálogo ──
        await page.evaluate(() => { const g = tpPickTreeRows().find(x => x.r.members.length > 1 && x.r.c.rgn === 'EUROPE'), row = allConfigurations.find(c => c.codigo_config_text === g.r.members[0]);
            const r = cascadeRegisterVehicle({ vin: 'KNA6BA1D7T1432873', purpose: 'COP-Emisiones', config: altaConfigFromCatalog(row, Object.keys(fieldMapping)), configCode: row.codigo_config_text, operator: 'Ana' });
            vehicleCorrectAltaOpen(r.vehicle.id, null, true); });
        await page.waitForTimeout(400); await tocar(page.locator('#altaCorrCfg .btn-secondary')); await page.waitForTimeout(500);
        ok(T + 'Corregir alta: la hoja queda encima y pregunta la llanta', await page.evaluate(() => { const r = document.querySelector('#cfg-sheet h2').getBoundingClientRect(); return !!document.elementFromPoint(r.x + 5, r.y + 5).closest('#cfg-sheet') && !!document.querySelector('.cfg-tires'); }));
        await page.keyboard.press('Escape'); await page.waitForTimeout(200);
        ok(T + 'Escape cierra la hoja, no el diálogo', !await hoja.count() && await page.locator('#altaCorrMotivo').isVisible());
        await page.evaluate(() => _altaCorrPick()); await page.waitForTimeout(400);
        await tocar(page.locator('#cfg-sheet .cfg-tires [data-cfg]').nth(1)); await page.waitForTimeout(300);
        ok(T + 'cambiar solo la llanta se ve como cambio', /Nueva/.test(await page.innerText('#altaCorrCfg')) && await page.evaluate(() => _altaCorr.plan.changes.map(c => c.campo).join() === 'Configuración,Llantas'), await page.innerText('#altaCorrEfectos'));
        await page.evaluate(() => { _altaCorrClose(); document.querySelectorAll('.custom-modal-overlay').forEach(o => o.remove()); });

        // ── Probados ──
        await page.evaluate(() => { dashGo('testplan', 'tp-tested'); }); await page.waitForTimeout(700);
        const reg = page.locator('.tp-tst-form > button');
        await tocar(reg);
        ok(T + 'Probados: sin configuración no registra y lo dice en el campo', await page.evaluate(() => !tpState.testedList.length && document.getElementById('tp-manual-config').getAttribute('aria-invalid') === 'true'));
        await tocar(page.locator('#tp-manual-config')); await page.waitForTimeout(400);
        await page.fill('#cfg-find', 'mexico'); await page.waitForTimeout(350); await tocar(page.locator('#cfg-sheet .cfg-list [data-cfg]').first()); await page.waitForTimeout(200);
        await page.fill('#tp-manual-vin', 'kna6'); await tocar(reg);
        ok(T + 'un VIN a medias se rechaza', await page.evaluate(() => !tpState.testedList.length));
        await page.fill('#tp-manual-vin', 'kna6ba1d5t1000065'); await tocar(reg); await page.waitForTimeout(400);
        const t1 = await page.evaluate(() => tpState.testedList[0]);
        ok(T + 'registra configuración del catálogo y VIN en su campo', t1 && t1.vin === 'KNA6BA1D5T1000065' && !!(await page.evaluate(d => !!tpConfigByDesc(d), t1.configText)), JSON.stringify(t1));
        await tocar(page.locator('.tp-tst-x').first()); await page.waitForTimeout(300);
        ok(T + 'quitar pregunta antes', await page.evaluate(() => tpState.testedList.length) === 1);
        await page.evaluate(() => [...document.querySelectorAll('.custom-modal-overlay button')].filter(b => b.textContent.trim() === 'Quitar')[0].click()); await page.waitForTimeout(400);
        const q = await page.evaluate(() => { const n = tpState.testedList.length; [...document.querySelectorAll('.toast button')].filter(b => /Deshacer/.test(b.textContent)).pop().click(); return [n, tpState.testedList.length]; });
        ok(T + 'y se puede deshacer', q.join() === '0,1', q.join());
        const tec = await page.evaluate(() => { authState.currentUser.role = 'Técnico'; tpTestedRemove(_tpTestedKey(tpState.testedList[0])); tpAddManual(); const r = tpWeekClosedSet('2030-01-07', true); authState.currentUser.role = 'Manager'; return [tpState.testedList.length, r, document.querySelectorAll('.custom-modal-overlay').length].join(); });
        ok(T + 'sin permiso del plan no se toca nada', tec === '1,false,0', tec);

        // ── Semana sin celda ──
        const c = await page.evaluate(async () => {
            const lunes = tpIsoAddDays(tpBoardWeekDate(), 14); window._tpWeekDate = window._tpBoardWeek = lunes; dashGo('testplan', 'tp-myweek'); window._tpArmarForce = true;
            tpWeekClosedSet(lunes, true, 'Mantenimiento mayor'); _tpBoardRepaint(); await new Promise(r => setTimeout(r, 500));
            const txt = document.getElementById('tp-content').innerText, n = tpState.weeklyPlans.length; window._tpWeekDate = lunes; tpGenerarSemana();
            const o = { av: tpState.weekAvailability[lunes], dice: /no hay celda.*Mantenimiento mayor/s.test(txt), pasos: document.querySelectorAll('.tp-armar-step').length, gen: tpState.weeklyPlans.length - n, bloques: tpBlocksForWeek(lunes, { today: '2099-01-01' }).days.reduce((a, d) => a.concat(d.blocks), []).filter(b => b.reason === 'celda').length };
            tpWeekClosedSet(lunes, false); _tpBoardRepaint(); await new Promise(r => setTimeout(r, 400)); o.abre = document.querySelectorAll('.tp-armar-step').length; return o;
        });
        ok(T + 'sin celda: lo dice, no se genera, y sus bloques quedan explicados', c.dice && c.pasos === 1 && c.gen === 0 && c.bloques > 0 && c.av.updatedAt, JSON.stringify(c));
        ok(T + 'se reabre', c.abre === 3, c.abre);

        // ── Recuperación ya no está ──
        const r = await page.evaluate(async () => {
            tpSwitchTab('tp-recovery'); await new Promise(x => setTimeout(x, 400)); const a = tpState.activeTab, vacio = !document.getElementById('tp-content').innerText.trim();
            tpState.activeTab = 'tp-recovery'; tpRender(); return { a, vacio, b: tpState.activeTab, nav: /Recuperaci/.test(document.getElementById('tp-tabs-bar').textContent), dest: uiNavRegistry().some(d => /recovery/.test(JSON.stringify(d))) };
        });
        ok(T + 'un enlace viejo a Recuperación abre el Calendario', r.a === 'tp-calendar' && r.b === 'tp-calendar' && !r.vacio && !r.nav && !r.dest, JSON.stringify(r));
        await page.evaluate(() => { tpSwitchTab('tp-dashboard'); }); await page.waitForTimeout(500);
        ok(T + 'el presupuesto del año reparte lo pendiente por región', /Pendiente por región/.test(await page.innerText('#tp-content')));
        ok(T + 'los recuadros de Cobertura no cortan su texto', await page.evaluate(() => [...document.querySelectorAll('#tp-content .tp-metric')].filter(e => e.offsetParent && e.scrollWidth > e.clientWidth + 1).map(e => e.innerText).join('|')) === '', await page.evaluate(() => [...document.querySelectorAll('#tp-content .tp-metric')].map(e => e.innerText.replace(/\s+/g, ' ') + ':' + e.scrollWidth + '/' + e.clientWidth).join(' | ')));
        await page.evaluate(() => { tpSwitchTab('tp-simulator'); }); await page.waitForTimeout(500);
        ok(T + 'el horizonte del Simulador se lee', await page.evaluate(() => { const e = document.getElementById('tp-sim-weeks'), s = getComputedStyle(e); return e.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight); }) > 24);

        // ── CoP sin familia ──
        const cop = await page.evaluate(async () => {
            switchPlatform('cop'); copSetView('validator'); copState.familyKey = ''; copState.familyLabel = '';
            const real = copExcludedTests; window.copExcludedTests = () => [{ vin: 'X', date: '2026-01-01', text: 'de otra familia' }]; copRender(); await new Promise(x => setTimeout(x, 300));
            const nota = !!document.querySelector('[data-cop-excluded]'), n = copState.saved.length; copSaveJudgment(); window.copExcludedTests = real; return [nota, copState.saved.length - n].join();
        });
        ok(T + 'el Validador sin familia no enseña ensayos ajenos ni guarda un juicio', cop === 'false,0', cop);
        await page.evaluate(() => { dashGo('panel', 'pn-homolog'); }); await page.waitForTimeout(700);
        ok(T + 'Homologación no se sale de la pantalla', await page.evaluate(() => [...document.querySelectorAll('input[type=file]')].filter(e => e.offsetParent && !e.classList.contains('sr-only')).every(e => e.getBoundingClientRect().right <= innerWidth) && document.documentElement.scrollWidth <= innerWidth));
        ok(T + 'sin errores de la app', !errs.length, errs.slice(0, 3).join(' | '));
        await ctx.close();
    }));
    await browser.close();
    console.log(fallas ? '\n' + fallas + ' FALLAS' : '\nTodo bien');
    process.exitCode = fallas ? 1 : 0;
})().catch(e => { console.error(e); process.exit(1); });
