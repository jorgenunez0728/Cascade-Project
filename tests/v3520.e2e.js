// 3.52.0 — El archivo de Consumibles en pantalla: la hoja de una semana vieja y la trazabilidad (427×840 y 1280×800).
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const CHROME = [process.env.CHROME_PATH, '/opt/pw-browsers/chromium'].find(p => p && fs.existsSync(p));
const ARCHIVO = process.env.BUNDLE ? 'kia-emlab-unified.html' : 'index.html';
let fallas = 0;
const ok = (n, c, d) => { console.log((c ? '  ok  ' : '  FALLA  ') + n + (c || d === undefined ? '' : '  → ' + JSON.stringify(d))); if (!c) fallas++; };

(async () => {
    const b = await chromium.launch(CHROME ? { executablePath: CHROME } : {});
    for (const vp of [{ width: 427, height: 840, tactil: true }, { width: 1280, height: 800 }]) {
        console.log('\n== ' + vp.width + '×' + vp.height + ' ==');
        const ctx = await b.newContext({ viewport: { width: vp.width, height: vp.height }, hasTouch: !!vp.tactil, isMobile: !!vp.tactil, timezoneId: 'America/Mexico_City', locale: 'es-MX' });
        await ctx.addInitScript(() => {
            localStorage.setItem('kia_auth_session', JSON.stringify({ operatorId: 'm1', operatorName: 'Ana Real', expiresAt: new Date(Date.now() + 9e6).toISOString() }));
            localStorage.setItem('kia_panel_v1', JSON.stringify({ operators: [{ id: 'm1', name: 'Ana Real', role: 'Assistant Manager / Manager', active: true }], tasks: [], projects: [], alerts: [] }));
            localStorage.setItem('kia_fb_sync_modules', '{}');
            ['', '_global', '_today', '_testplan', '_inventory', '_panel', '_cop', '_cop15'].forEach(m => localStorage.setItem('kia_tour_done' + m, '1'));
        });
        const p = await ctx.newPage(), errores = [];
        p.on('pageerror', e => errores.push(e.message));
        await p.goto('file://' + path.resolve(__dirname, '..', ARCHIVO));
        await p.waitForFunction(() => typeof bootStageNow === 'function' && bootStageNow() === 'lista', null, { timeout: 30000 });
        await p.waitForTimeout(500);
        // Cinco semanas de lecturas de hace cuatro meses, archivadas de verdad con las funciones de la app; la nube es de mentira.
        const lunes = await p.evaluate(() => {
            window.__nube = {}; window.__red = true;
            _archGet = function(ym, k) { return window.__red ? Promise.resolve({ data: (window.__nube[ym] || {})[k] || null, ut: 'x' }) : Promise.reject(new Error('Failed to fetch')); };
            const d = new Date(); d.setMonth(d.getMonth() - 4, 10);
            const lun = _invMondayOf(d.toISOString().slice(0, 10));
            const g = invState.gases.filter(x => x.status === 'In use').slice(0, 3);
            g.forEach((x, i) => { x.readings = [];
                for (let s = 0; s < 5; s++) for (let k = 0; k < 5; k++) ['am', 'pm'].forEach((sh, j) => x.readings.push({ date: _invSheetAddDays(lun, s * 7 + k), shift: sh, psi: 1900 - i * 100 - s * 90 - k * 10 - j * 4, by: 'Beto', at: _invSheetAddDays(lun, s * 7 + k) + 'T15:00:00Z' }));
                x.readings.push({ date: localToday(), shift: 'am', psi: 1200, by: 'Beto', at: new Date().toISOString() }); });
            invState.usageLog = [{ date: lun, vin: '3KPFT51B7TE400001', configCode: 'CFG', purpose: 'COP-Emisiones', regulation: 'EURO-5', timestamp: lun + 'T18:00:00Z', cylinders: g.map(x => ({ id: x.id, controlNo: x.controlNo, formula: x.formula, lotNumber: 'LOTE-9', psi: 1900 })) },
                                 { date: localToday(), vin: '3KPFT51B7TE400002', configCode: 'CFG', purpose: 'COP-Emisiones', regulation: 'EURO-5', timestamp: new Date().toISOString(), cylinders: g.map(x => ({ id: x.id, controlNo: x.controlNo, formula: x.formula, lotNumber: 'LOTE-9', psi: 1200 })) }];
            const plan = invArchPlan(invState, localToday(), {});
            Object.keys(plan.months).forEach(m => { window.__nube[m] = plan.months[m]; });
            window.__antes = g[0].readings.length;
            _archApply(plan.months, localToday(), 2);
            window.__g = g.map(x => x.id);
            return lun;
        });
        const r = await p.evaluate(() => ({ antes: window.__antes, ahora: invState.gases.find(g => g.id === window.__g[0]).readings.length, u: invState.usageLog.filter(u => u.arch).length }));
        ok('el equipo se queda con una lectura por semana y la última', r.antes === 51 && r.ahora <= 9 && r.u === 1, r);

        // Sin red: se dice, y no se deja teclear a ciegas.
        await p.evaluate(l => { window.__red = false; dashGo('inventory', 'inv-sheet'); _hoja.monday = l; invRender(); }, lunes);
        await p.waitForTimeout(700);
        const sin = await p.evaluate(() => ({ msg: document.getElementById('hoja-msg').textContent, activos: [...document.querySelectorAll('.hoja-t input')].filter(i => !i.disabled).length }));
        ok('sin internet lo dice y no deja teclear encima', /hace falta internet/.test(sin.msg) && sin.activos === 0, sin);
        await p.evaluate(() => { window.__red = true; invRender(); });
        await p.waitForTimeout(700);
        const hoja = await p.evaluate(() => { const g = window.__g[0], v = [...document.querySelectorAll('.hoja-t input[data-gas="' + g + '"]')].map(i => i.value);
            return { v, msg: document.getElementById('hoja-msg').textContent, on: !document.querySelector('.hoja-t input[data-gas="' + g + '"]').disabled }; });
        ok('con internet la semana vieja sale completa y se puede corregir', hoja.v.length === 10 && hoja.v[0] === '1900' && hoja.v.every(Boolean) && hoja.on && !hoja.msg, hoja);
        if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/hoja-' + vp.width + '.png' });
        await p.evaluate(() => { const i = document.querySelector('.hoja-t input[data-gas="' + window.__g[0] + '"]'); i.value = '1890'; invSheetSet(i); });
        await p.evaluate(() => { _invSheetFlush(); invRender(); });
        await p.waitForTimeout(300);
        ok('una corrección se ve por encima de lo archivado', await p.evaluate(() => document.querySelector('.hoja-t input[data-gas="' + window.__g[0] + '"]').value) === '1890');

        // Trazabilidad por lote.
        await p.evaluate(() => { _arch.mem = {}; dashGo('inventory', 'inv-trace'); });
        await p.waitForTimeout(500);
        await p.evaluate(() => { const m = document.getElementById('inv-trace-mode'); m.value = 'lot'; m.dispatchEvent(new Event('change')); document.getElementById('inv-trace-q').value = 'LOTE-9'; invTraceSearch(); });
        const t1 = await p.evaluate(() => document.getElementById('inv-trace-results').innerText);
        ok('trazabilidad: sale la reciente y ofrece buscar en las anteriores', /1 prueba encontrada/.test(t1) && /Buscar también en las anteriores/.test(t1), t1.slice(0, 200));
        await p.locator('.arch-more button').click();
        await p.waitForFunction(() => /2 pruebas encontradas/.test(document.getElementById('inv-trace-results').innerText), null, { timeout: 4000 }).catch(() => {});
        const t2 = await p.evaluate(() => document.getElementById('inv-trace-results').innerText);
        ok('y al pedirlo salen las dos', /2 pruebas encontradas/.test(t2) && !/Buscar también/.test(t2), t2.slice(0, 200));
        if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/traza-' + vp.width + '.png' });
        ok('nada se sale a los lados', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
        ok('sin errores de JavaScript', !errores.length, errores);
        await ctx.close();
    }
    await b.close();
    console.log('\n' + (fallas ? fallas + ' FALLAS' : 'todo bien'));
    process.exit(fallas ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
