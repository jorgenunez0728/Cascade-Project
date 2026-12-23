// ╔══════════════════════════════════════════════════════════════════════╗
// ║  3.41.0 — CoP de Europa: respaldo del COC, requisitos, OBFCM, reposo   ║
// ╚══════════════════════════════════════════════════════════════════════╝
// La vista Europa dice qué ensayos no cuentan y los arregla ahí mismo con el archivo del ICMS; el
// Panorama y el estatus cambian solos. 1440×950 y 412×900.
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs'), os = require('os');
const REPO = path.resolve(__dirname, '..'), SHOTS = process.env.SHOTS || '';
let fallas = 0;
const ok = (n, c, d) => { console.log((c ? '  ok  ' : '  FALLA  ') + n + (c || d === undefined ? '' : '  → ' + (typeof d === 'string' ? d : JSON.stringify(d)))); if (!c) fallas++; };

const SEED = () => {
    if (sessionStorage.getItem('__seeded')) return;
    sessionStorage.setItem('__seeded', '1');
    localStorage.setItem('kia_auth_session', JSON.stringify({ operatorId: 'ana', operatorName: 'Ana Signataria', expiresAt: '2099-01-01T00:00:00.000Z' }));
    localStorage.setItem('kia_panel_v1', JSON.stringify({ operators: [{ id: 'ana', name: 'Ana Signataria', role: 'Manager', active: true }], tasks: [], projects: [], alerts: [] }));
    localStorage.setItem('kia_fb_sync_modules', '{}'); localStorage.setItem('kia_tour_done', '1');
    ['global', 'today', 'testplan', 'inventory', 'panel', 'cop', 'cop15'].forEach(m => localStorage.setItem('kia_tour_done_' + m, '1'));
    const y = new Date().getFullYear(), yy = String(y).slice(2), jan = d => y + '-01-' + String(d).padStart(2, '0');
    const cfg = { mod: 'CL4', my: '26 MODEL', eng: '1000cc KAPPA PE', tx: '6MT', reg: 'PRE-EURO 7', ep: '0', engpkg: '0', body: '5DR', drv: 'LHD', tire: '205/55 R16', rgn: 'EUROPE' };
    localStorage.setItem('kia_testplan_v1', JSON.stringify({ months: ['Jan-' + yy], testedList: [], weeklyPlans: [], planImportDate: y + '-01-01T15:00:00.000Z', planFirstMonth: 'Jan-' + yy,
        planData: [Object.assign({ desc: 'EU1', hist: 0, total: 4000, m: [4000] }, cfg)] }));
    const H = { f0: 102.5, f1: 0.147, f2: 0.03331, tm: 1506, mr: 43.2, co2Target: 129, workOrder: 'WO1', source: 'icms', at: jan(2) + 'T08:00:00.000Z' };
    const veh = (i, o, td) => Object.assign({ id: 'u' + i, vin: 'KNA6BA1D5T143287' + i, status: 'archived', purpose: 'COP-Emisiones', configCode: 'EU1', registeredAt: jan(3) + 'T08:00:00.000Z', homolog: Object.assign({}, H), timeline: [],
        config: { 'Modelo': 'CL4', 'ENGINE CAPACITY': cfg.eng, 'TRANSMISSION': cfg.tx, 'MODEL YEAR (VIN)': cfg.my, 'EMISSION REGULATION': cfg.reg, 'ENVIRONMENT PACKAGE': '0', 'ENGINE PACKAGE': '0', 'BODY TYPE': '5DR', 'REGION': 'EUROPE', 'DRIVE TYPE': 'LHD' },
        testData: Object.assign({ testDatetime: jan(i + 5) + 'T10:00', preconditioning: { datetime: jan(i + 4) + 'T16:00' }, targetA: 102.5, targetB: 0.147, targetC: 0.03331, etw: 1549.2,
            vets: { testNumber: 100 + i, testRef: 'r' + i, drive: { iwr: 0.4, rmsse: 0.6, rmsseUnit: 'km/h' }, obfcm: { testFuelL: 1.3696 + i / 1000, fuelL: 1.37, accuracyPct: 0, distKm: 23 }, gases: { PM: { v: 0.2, u: 'mg/km' }, PN: { v: 1e10, u: '#/km' } } },
            gasResults: { aprobador: { values: { CO: 0.2 + i / 1000, THC: 0.03, NMHC: 0.02, NOx: 0.01, CO2: 128 + i / 10 } } } }, td) }, o);
    localStorage.setItem('kia_db_v11', JSON.stringify({ lastId: 100, vehicles: [veh(1), veh(2), veh(3, { homolog: null }), veh(4, {}, { etw: 1506 }), veh(5, { homolog: null, status: 'ready-release' })] }));
    localStorage.setItem('kia_cop_v1', JSON.stringify({ view: 'overview', families: { 'CL4|1000cc KAPPA PE|6MT|26 MODEL|PRE-EURO 7|||5DR': { co2Fcf: 1.0035, co2Evc: 0.995, updatedAt: 'x' } } }));
};

(async () => {
    // El archivo real del ICMS de la unidad 3 (termina en 432873).
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'v3410-'));
    const src = fs.readdirSync(path.join(REPO, 'tests/fixtures/icms')).find(f => /^VIN_432873/.test(f));
    const file = path.join(dir, src); fs.copyFileSync(path.join(REPO, 'tests/fixtures/icms', src), file);   // export real: f0 102.5, f1 0.147, f2 0.03331, TM 1506, MR 43.2, CO₂ 129
    const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
    for (const [w, h, nom] of [[1440, 950, 'pc'], [412, 900, 'tel']]) {
        console.log('\n== ' + w + '×' + h + ' ==');
        const context = await browser.newContext({ viewport: { width: w, height: h }, timezoneId: 'America/Mexico_City', locale: 'es-MX', acceptDownloads: true, deviceScaleFactor: SHOTS ? 2 : 1 });
        const page = await context.newPage(), errores = [];
        page.setDefaultTimeout(8000);
        page.on('pageerror', e => errores.push(e.message));
        page.on('dialog', d => { errores.push('dialog: ' + d.message()); d.dismiss(); });
        await page.route(u => !/^(file|blob|data):/.test(u.href), r => r.abort());
        await page.addInitScript(SEED);
        await page.goto('file://' + path.join(REPO, 'index.html'));
        await page.waitForFunction(() => typeof copEuModel === 'function' && typeof db !== 'undefined' && db.vehicles.length === 5, null, { timeout: 20000 });
        await page.waitForTimeout(700);
        const shot = async (n, full) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, nom + '-' + n + '.png'), fullPage: !!full }); };
        const wide = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        await page.evaluate(() => { switchPlatform('cop'); copSetView('overview'); });
        await page.waitForTimeout(500);
        ok('el Panorama avisa: 2 no cuentan', await page.locator('[data-cop-coc="2"]').count() === 1);
        ok('el estatus del año cuenta 2 de 3', /2 de 3 ensayos/.test(await page.locator('.cop-rep-card').innerText()), await page.locator('.cop-rep-card').innerText());
        await shot('1-panorama');
        await page.locator('[data-cop-coc] button').click();
        await page.waitForTimeout(400);
        const t = await page.locator('#cop-eu').innerText();
        ok('la vista dice qué falta y por qué', /Falta cargar su ICMS \(1\)/i.test(t) && /Corrió con otros datos \(1\)/i.test(t) && /la TM sola \(1506 kg\): faltó sumar MR/i.test(t) && !/undefined|NaN/.test(t));
        ok('nada se sale de la pantalla', await wide() <= 0, await wide());
        await shot('2-europa', true);

        await page.setInputFiles('.cop-eu-file input', file);
        await page.waitForSelector('#globalModal .homo-batch-row', { timeout: 10000 });
        const plan = await page.locator('#globalModal').innerText();
        ok('el archivo se liga por el VIN del nombre y pide revisar antes de aplicar', /432873/.test(plan) && /Llena:/.test(plan), plan.slice(0, 300));
        await shot('3-archivo');
        await page.locator('#globalModal button', { hasText: 'Aplicar' }).click();
        await page.waitForTimeout(600);
        const r = await page.evaluate(() => { const v = db.vehicles.find(x => x.id === 'u3'); return { st: homoCocCheck(v), n: copRepYearTests(new Date().getFullYear()).length, tl: v.timeline.length, view: copState.view }; });
        ok('la prueba vieja ya cuenta, y dice que el ICMS se cargó después', r.st.ok && r.st.after && r.n === 3 && r.tl === 1 && r.view === 'europe', r);
        const fam = await page.locator('.cop-eu-fam').innerText();
        ok('con 3 ensayos la familia queda cumplida: gases, PM, PN, CO₂ y OBFCM', /Cumplido/.test(fam) && (fam.match(/Concordante/g) || []).length === 5, fam);
        ok('trazo y reposo en rango', /3 de 3 en rango/.test(fam) && /12 a 36 h/.test(fam));
        await page.locator('.cop-eu-fam').scrollIntoViewIfNeeded(); await shot('4-familia');

        const [d1] = await Promise.all([page.waitForEvent('download'), page.locator('#cop-eu button', { hasText: 'Excel del respaldo' }).click()]);
        ok('baja el Excel del respaldo', /Respaldo COC Europa \d{4}\.xlsx/.test(d1.suggestedFilename()));
        await page.locator('.cop-eu-fam button', { hasText: 'Validador' }).click(); await page.waitForTimeout(500);
        const val = await page.locator('#platform-cop').innerText();
        ok('el Validador abre la familia: concordante en gases y CO₂', /CONCORDANTE/.test(await page.locator('.cop-verdict').innerText()) && /§3\.3\.1 en CO₂/.test(val), await page.locator('.cop-verdict').innerText());
        ok('dice de dónde tomó los factores', /misma familia por año modelo/.test(val));
        await page.evaluate(() => { copSelectFamily(copPortfolioRows()[0].key); copSetView('dossier'); }); await page.waitForTimeout(400);
        const [d2] = await Promise.all([page.waitForEvent('download'), page.locator('[data-cop-obfcm] button', { hasText: 'Hoja de cálculo' }).click()]);
        ok('la tarjeta del OBFCM decide y baja su hoja', await page.locator('[data-cop-obfcm="PASS"]').count() === 1 && /^OBFCM CoP/.test(d2.suggestedFilename()));
        ok('nada se sale de la pantalla en el Expediente', await wide() <= 0, await wide());

        // Liberación avisa antes de que sea tarde
        await page.evaluate(() => { switchPlatform('cop15'); const b = document.querySelector('#platform-cop15 .tab[data-tab="liberacion"]'); if (b) b.click(); });
        await page.waitForTimeout(400);
        await page.evaluate(() => { const s = document.getElementById('lib_vehicle') || document.querySelector('#platform-cop15 select[id*="release"]'); activeVehicleId = 'u5'; if (typeof loadRelease === 'function') loadRelease('u5'); });
        await page.waitForTimeout(500);
        ok('Liberación avisa que sin ICMS no contará', await page.evaluate(() => { const e = document.getElementById('lib-action-note'); return !!e && /no contará para CoP/.test(e.textContent) && !!e.querySelector('button'); }));
        ok('sin errores de JS', !errores.length, errores.slice(0, 3));
        await context.close();
    }
    await browser.close(); fs.rmSync(dir, { recursive: true, force: true });
    console.log(fallas ? '\n' + fallas + ' FALLARON' : '\nTodo bien');
    process.exitCode = fallas ? 1 : 0;
})().catch(e => { console.error('FALLA ' + e.message); process.exit(1); });
