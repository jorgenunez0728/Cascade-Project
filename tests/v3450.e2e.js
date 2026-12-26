// [3.45.0] La ronda sobre el mapa, contada en toques. Teléfono 427×840, rol Técnico, 23 conectados,
// 25 en almacén: la ronda pide solo los 23, se teclea con el teclado propio, "= Igual" es un toque,
// avanza sola cuando no hay duda, y tocar un cilindro del mapa salta a él. Y el laboratorio: poner,
// intercambiar y arrastrar unidades sin teclear su VIN; el acceso directo del ícono abre la ronda.
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
const CH = process.env.CHROME_PATH || '/opt/pw-browsers/chromium';
const REPO = path.resolve(__dirname, '..');
const fallos = [];
const chk = (n, c, d) => { console.log((c ? '  ok  ' : '  FALLA  ') + n + (c || d === undefined ? '' : ' — ' + d)); if (!c) fallos.push(n); };
const SEED = () => {
    if (localStorage.getItem('kia_tour_done')) return;
    localStorage.setItem('kia_auth_session', JSON.stringify({ operatorId: 't1', operatorName: 'Beto Técnico', expiresAt: new Date(Date.now() + 11 * 3600e3).toISOString() }));
    localStorage.setItem('kia_panel_v1', JSON.stringify({ operators: [{ id: 't1', name: 'Beto Técnico', role: 'Técnico', active: true }, { id: 'm1', name: 'Ana Manager', role: 'Assistant Manager / Manager', active: true }], tasks: [], projects: [], alerts: [] }));
    localStorage.setItem('kia_fb_sync_modules', '{}');
    localStorage.setItem('kia_help_dismissed', JSON.stringify({ '*': true }));
    localStorage.setItem('kia_tour_done', '1');
    ['global', 'today', 'testplan', 'inventory', 'panel', 'cop', 'cop15'].forEach(m => localStorage.setItem('kia_tour_done_' + m, '1'));
};
const datos = () => {
    const dia = n => { const d = new Date(); d.setDate(d.getDate() - n); return localDateStr(d); };
    const g = (id, zone, status, psi) => ({ id, zone, status, gasType: 'CO', formula: 'CO', concNominal: '50 ppm', controlNo: 'K-' + id, initialPsi: 2200, readings: [4, 3, 2, 1].map(n => ({ date: dia(n), psi: psi + n * 50, shift: 'am' })) });
    const out = [];
    for (let i = 1; i <= 12; i++) out.push(g('c' + i, 'C' + String(i).padStart(2, '0'), 'In use', 1800));
    for (let i = 1; i <= 4; i++) out.push(g('b' + i, 'B0' + i, 'In use', 1500));
    for (let i = 1; i <= 7; i++) out.push(g('a' + i, 'A0' + i, 'In use', 900));
    for (let i = 1; i <= 14; i++) out.push(g('e' + i, 'E' + String(i).padStart(2, '0'), 'Stock', 2000));
    for (let i = 1; i <= 11; i++) out.push(g('f' + i, 'F' + String(i).padStart(2, '0'), 'Stock', 2000));
    out.find(x => x.id === 'e1').readings = [{ date: dia(25), psi: 2000, shift: 'am' }];
    invState.gases = out; invState.fuelTanks = []; invSave();
    localStorage.removeItem('kia_inv_round');
};
(async () => {
    const browser = await chromium.launch({ executablePath: fs.existsSync(CH) ? CH : undefined });
    const ctx = await browser.newContext({ viewport: { width: 427, height: 840 }, isMobile: true, hasTouch: true });
    const page = await ctx.newPage(), errores = [];
    page.on('pageerror', e => errores.push(e.message));
    await page.addInitScript(SEED);
    const url = 'file://' + path.join(REPO, 'index.html');
    await page.goto(url); await page.waitForFunction(() => typeof bootStageNow === 'function' && bootStageNow() === 'lista', null, { timeout: 15000 });
    await page.evaluate(datos);
    const idx = () => page.evaluate(() => _uf ? (_uf.final ? 'fin' : _uf.idx) : null);
    const lee = id => page.evaluate(id => { const r = invFindReadingOn(invState.gases.find(g => g.id === id), localToday(), invShiftNow()); return r && r.psi; }, id);
    let toques = 0;
    const tap = async s => { toques++; await page.locator(s).first().tap(); };
    const tecla = async t => { for (const c of t) await tap('.rnd-key[data-k="' + c + '"]'); };

    console.log('\n== Qué pide ==');
    await page.evaluate(() => invStartReadingRound());
    await page.waitForTimeout(250);
    chk('solo los 23 conectados (no los 25 del almacén)', await page.evaluate(() => _uf.steps.length) === 23);
    const pant = await page.evaluate(() => { const r = s => { const b = document.querySelector(s).getBoundingClientRect(); return { t: b.top, b: b.bottom, h: b.height }; };
        return { map: r('#rnd-map'), card: r('#uf-body'), pad: r('#rnd-pad'), H: innerHeight, scroll: document.getElementById('uf-body').scrollHeight - document.getElementById('uf-body').clientHeight,
                 mode: document.getElementById('round-reading-input').inputMode, sel: (document.querySelector('#rnd-svg .rm-cyl--sel') || { getAttribute: () => '' }).getAttribute('data-gas-id') }; });
    chk('mapa, tarjeta y teclado caben juntos, sin desplazar', pant.map.h >= 200 && pant.pad.b <= pant.H + 1 && pant.scroll <= 1, JSON.stringify(pant));
    chk('no abre el teclado del teléfono', pant.mode === 'none');
    chk('el mapa marca el que toca (A01)', pant.sel === 'a1', pant.sel);

    console.log('\n== Capturar ==');
    await tap('.rnd-quick .uf-alt');
    chk('"= Igual" guarda y avanza con un toque', await lee('a1') === 950 && await idx() === 1, await lee('a1') + '/' + await idx());
    await tap('.rnd-quick .uf-alt:nth-child(2)');
    chk('el escalón de abajo también (950 → 900)', await lee('a2') === 900 && await idx() === 2);
    await tecla('925');
    chk('escrito completo: espera un momento antes de avanzar', await idx() === 2 && await page.evaluate(() => document.querySelector('.rnd-next').classList.contains('is-arming')));
    await page.waitForFunction(() => _uf.idx === 3, null, { timeout: 2000 });
    chk('y avanza solo', await lee('a3') === 925);
    await tecla('92'); await page.waitForTimeout(900);
    chk('a medio escribir no avanza', await idx() === 3 && await lee('a4') === null);
    await tecla('0'); await tap('.rnd-key[data-k="del"]'); await page.waitForTimeout(900);
    chk('borrar detiene el avance', await idx() === 3 && await lee('a4') === null);
    await tap('.rnd-key[data-k="del"]'); await tap('.rnd-key[data-k="del"]');
    await tecla('200'); await page.waitForTimeout(900);
    chk('una caída grande espera el toque', await idx() === 3);
    await page.waitForTimeout(50); await tap('.rnd-next');
    chk('Siguiente la guarda (lo que diga el manómetro)', await lee('a4') === 200 && await idx() === 4);
    chk('la palomita sale en el mapa', await page.locator('#rnd-svg .rm-check').count() === 4, await page.locator('#rnd-svg .rm-check').count());

    console.log('\n== El mapa manda ==');
    await page.evaluate(() => uiFlowGoTo(7, true)); await page.waitForTimeout(700);
    await page.locator('#rnd-svg [data-gas-id="b3"] .rm-dome').tap({ force: true }); await page.waitForTimeout(400);
    chk('tocar un cilindro salta a él', await page.evaluate(() => _readingRound.items[_uf.idx].id) === 'b3');
    await page.evaluate(() => { uiFlowGoTo(11, true); }); await page.waitForTimeout(700);
    const c1 = await page.evaluate(() => ({ az: _rnd.view.az, sel: document.querySelector('#rnd-svg .rm-cyl--sel').getAttribute('data-code'), otras: document.querySelectorAll('#rnd-svg .rm-cyl[data-code^="B"]').length }));
    chk('al cambiar de pared la cámara llega de frente a la nueva y no quedan fantasmas', c1.sel === 'C01' && c1.otras === 0, JSON.stringify(c1));

    console.log('\n== Salir, volver y cuánto cuesta ==');
    await tap('.uf-x'); await page.waitForTimeout(200);
    await page.evaluate(() => invStartReadingRound()); await page.waitForTimeout(250);
    chk('la del mismo turno se retoma sola, donde iba', await page.evaluate(() => _uf && _uf.idx) === 11 && await page.locator('#globalModal').count() === 0);
    await page.evaluate(() => { uiFlowClose(); localStorage.removeItem('kia_inv_round'); invState.gases.forEach(g => g.readings = g.readings.filter(r => r.date !== localToday())); invStartReadingRound(); });
    toques = 0; const t0 = Date.now();
    for (let i = 0; i < 23; i++) await tap('.rnd-quick .uf-alt:nth-child(' + (i % 3 + 1) + ')');
    const seg = (Date.now() - t0) / 1000;
    chk('23 cilindros en 23 toques', await idx() === 'fin' && toques === 23, toques + ' toques');
    console.log('       (' + seg.toFixed(1) + ' s de pantalla en total: ' + (seg / 23 * 1000).toFixed(0) + ' ms por cilindro)');
    chk('la pantalla no hace esperar (< 400 ms por cilindro)', seg / 23 < 0.4, seg);
    const fin = await page.evaluate(() => document.getElementById('uf-body').innerText);
    chk('el resumen dice cuántas quedaron iguales y ofrece el almacén atrasado', /8 cilindros quedaron igual/.test(fin) && /1 cilindro guardado lleva 21 días/.test(fin), fin);
    await page.locator('text=Leer el almacén ahora').tap(); await page.waitForTimeout(300);
    chk('el almacén se lee aparte (25)', await page.evaluate(() => _uf.steps.length) === 25);
    await page.evaluate(() => uiFlowClose());
    chk('HOY la da por completa', await page.evaluate(() => { const s = invReadingStatusToday(); return s.capturedToday === 23 && s.inUseTotal === 23; }));

    console.log('\n== Desde el mapa ==');
    await page.evaluate(() => { uiPref('roomWhich', 'gases'); dashGo('inventory', 'inv-zonemap'); }); await page.waitForTimeout(900);
    chk('el botón Ronda está a la vista', await page.locator('.rm-foot-btn--go').isVisible());
    await page.evaluate(() => { invState.gases[0].readings.pop(); _invRoomTapGas('c1'); }); await page.waitForTimeout(200);
    const antes = await page.evaluate(() => invState.gases[0].readings.slice(-1)[0].psi);
    await page.locator('.rm-same').tap(); await page.waitForTimeout(150);
    chk('"= última" guarda con un toque en la ventana del cilindro', await lee('c1') === antes);

    console.log('\n== La hoja de la semana ==');
    await page.evaluate(() => {
        const lun = _invMondayOf(localToday()), pas = _invSheetAddDays(lun, -7);
        window._pas = pas;
        const g = (id, formula, concNominal, zone) => ({ id, formula, concNominal, zone, controlNo: 'K-' + id, status: 'In use', initialPsi: 2200, readings: [{ date: _invSheetAddDays(pas, -3), psi: 1450, shift: 'am' }] });
        invState.gases = [g('p1', 'CH4/Air', '20 ppm', 'A01'), g('p2', 'CH4/Air', '10 ppm', 'A02'), g('p3', 'C3H8/Air', '16.66 ppm', 'B01')]; invSave();
        document.querySelector('#inv-tabs-bar .tp-tab[onclick*="inv-sheet"]').click();
    });
    await page.waitForTimeout(400);
    chk('Captura abre en la hoja: 28 renglones con los nombres del papel', await page.evaluate(() => { const t = document.querySelectorAll('.hoja-t tbody tr'); return t.length === 28 && /C3H8\/AIR 50/.test(t[4].innerText); }));
    await page.locator('[aria-label="Semana anterior"]').tap(); await page.waitForTimeout(300);
    await page.locator('#hoja-p1-0').fill('1400'); await page.keyboard.press('Enter');
    chk('Enter baja al renglón de abajo, en la misma columna', await page.evaluate(() => document.activeElement.id) === 'hoja-p2-0');
    await page.keyboard.type('400'); await page.keyboard.press('Enter');
    chk('el dígito que faltó se marca al momento', await page.evaluate(() => document.getElementById('hoja-p2-0').classList.contains('is-warn') && /CH4\/AIR 10/.test(document.getElementById('hoja-msg').textContent)));
    await page.locator('#hoja-p2-0').fill('1400'); await page.locator('#hoja-n-p2').fill('regulador nuevo'); await page.keyboard.press('Enter'); await page.waitForTimeout(900);
    const hoja = await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('kia_lab_inventory')).gases, r = i => s[i].readings.filter(x => x.source === 'hoja').map(x => [x.date === window._pas, x.shift, x.psi].join()).join('|');
        return { a: r(0), b: r(1), n: s[1].sheetNotes[window._pas].text, warn: document.getElementById('hoja-p2-0').classList.contains('is-warn') }; });
    chk('queda guardado con su día y turno; corregir no duplica', hoja.a === 'true,am,1400' && hoja.b === 'true,am,1400' && !hoja.warn && hoja.n === 'regulador nuevo', JSON.stringify(hoja));
    await page.locator('#hoja-p1-0').fill(''); await page.locator('#hoja-p1-1').focus();
    chk('vaciar la celda no borra la lectura', await page.inputValue('#hoja-p1-0') === '1400');
    await page.locator('.hoja-bar button:has-text("Esta semana")').tap(); await page.waitForTimeout(300);
    await page.evaluate(() => { localStorage.removeItem('kia_inv_round'); invStartReadingRound({ fresh: true }); uiFlowGoTo(2, true); }); await page.waitForTimeout(500);
    chk('la ronda usa el mismo nombre que la hoja', await page.evaluate(() => document.querySelector('.uf-qrow').innerText.replace(/\s+/g, ' ').trim()) === 'C3H8/AIR 50 · 16.66 ppm');
    await tap('.rnd-quick .uf-alt:nth-child(2)'); await page.evaluate(() => { uiFlowClose(); invRender(); }); await page.waitForTimeout(300);
    const finde = await page.evaluate(() => [0, 6].includes(new Date().getDay()));
    chk('lo que toma la ronda aparece solo en la hoja', finde || await page.evaluate(() => [...document.querySelectorAll('input[data-gas="p3"]')].some(x => x.value === '1400')));

    console.log('\n== Unidades sin teclear el VIN ==');
    await page.evaluate(() => {
        const v = (id, vin, spot) => ({ id, vin, status: 'registered', registeredAt: new Date().toISOString(), config: { Modelo: 'K4' }, testData: {}, timeline: [], site: spot ? { spot, since: '', by: '' } : undefined });
        db.vehicles = [v('v1', 'KNATEST0000000001', 'c1'), v('v2', 'KNATEST0000000002', 'dino'), v('v3', 'KNATEST0000000003')]; saveDB();
        uiPref('roomWhich', 'lab'); dashGo('inventory', 'inv-zonemap');
    }); await page.waitForTimeout(1100);
    const donde = () => page.evaluate(() => db.vehicles.map(v => v.vin.slice(-1) + ':' + (v.site ? v.site.spot : '-')).join(' '));
    await page.evaluate(() => siteSelect('spot', 'c3')); await page.waitForTimeout(150);
    await page.locator('.st-cand').first().tap(); await page.waitForTimeout(200);
    chk('un cajón libre ofrece la unidad que falta ubicar, primero', await donde() === '1:c1 2:dino 3:c3', await donde());
    await page.evaluate(() => siteWhereToggle(true));
    await page.selectOption('#st-w-dino', 'veh:v1'); await page.waitForTimeout(200);
    chk('elegir una que está en otro lugar las intercambia', await donde() === '1:dino 2:c1 3:c3', await donde());
    await page.selectOption('#st-w-c3', ''); await page.waitForTimeout(200);
    chk('"libre" la saca del sitio', await donde() === '1:dino 2:c1 3:-', await donde());
    await page.evaluate(() => siteWhereToggle(false));
    const des = await browser.newContext({ viewport: { width: 1280, height: 860 } }), p2 = await des.newPage();
    p2.on('pageerror', e => errores.push(e.message));
    await p2.addInitScript(SEED); await p2.goto(url); await p2.waitForFunction(() => typeof bootStageNow === 'function' && bootStageNow() === 'lista', null, { timeout: 15000 });
    await p2.evaluate(() => { db.vehicles = [{ id: 'v1', vin: 'KNATEST0000000001', status: 'registered', registeredAt: '2026-12-01', config: {}, testData: {}, timeline: [], site: { spot: 'c1' } }]; saveDB(); uiPref('roomWhich', 'lab'); dashGo('inventory', 'inv-zonemap'); });
    await p2.waitForTimeout(1100);
    const xy = await p2.evaluate(() => { const c = s => { const n = document.querySelector(s).getBoundingClientRect(); return [n.x + n.width / 2, n.y + n.height / 2]; }; return [c('#st-svg [data-veh="v1"]'), c('#st-svg .st-spot[data-spot="c4"]')]; });
    await p2.mouse.move(...xy[0]); await p2.mouse.down(); await p2.mouse.move(...xy[1], { steps: 8 }); await p2.mouse.up(); await p2.waitForTimeout(200);
    chk('arrastrar el auto a otro cajón', await p2.evaluate(() => db.vehicles[0].site.spot) === 'c4');
    await des.close();

    console.log('\n== El acceso directo del ícono ==');
    const p3 = await ctx.newPage(); p3.on('pageerror', e => errores.push(e.message));
    await p3.addInitScript(SEED); await p3.goto(url + '#inventory-reading');
    await p3.waitForFunction(() => typeof _uf !== 'undefined' && _uf && _uf.opts.id === 'gasRound', null, { timeout: 15000 }).catch(() => {});
    chk('"Lectura Rápida" abre la ronda y limpia la dirección', await p3.evaluate(() => !!_uf && !location.hash));

    chk('sin errores de página', !errores.length, errores.join(' | '));
    await browser.close();
    console.log(fallos.length ? '\n' + fallos.length + ' FALLA(S)' : '\ntodo bien');
    process.exitCode = fallos.length ? 1 : 0;
})().catch(e => { console.error(e); process.exit(1); });
