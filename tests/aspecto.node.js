// [3.47.0] El marco de la app: el rojo es un problema, un solo número de alertas y la ayuda en el "?".
const fs = require('fs'), path = require('path'), vm = require('vm');
const R = path.join(__dirname, '..'), rd = f => fs.readFileSync(path.join(R, f), 'utf8');
let bad = 0, n = 0;
const chk = (t, c, x) => { n++; if (!c) bad++; console.log((c ? '  ✓ ' : '  ✗ ') + t + (c ? '' : ' → ' + (x || ''))); };
const css = rd('styles.css').replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' ')), html = rd('index.html');
const js = fs.readdirSync(path.join(R, 'js')).filter(f => f.endsWith('.js'));

// Marca: la línea de la barra, la barrita y el logo de la bienvenida. Nada más.
const reds = css.split('\n').filter(l => /var\(--kia-red/.test(l));
chk('--kia-red solo en la marca (3 usos en styles.css)', reds.length === 3, reds.join(' | '));
const inline = [];
[['index.html', html]].concat(js.map(f => [f, rd('js/' + f)])).forEach(([f, s]) => s.split('\n').forEach((l, i) => {
    if (/var\(--kia-red/.test(l) && !/^\s*(\/\/|\*)/.test(l)) inline.push(f + ':' + (i + 1));
}));
chk('ningún HTML pinta con --kia-red', !inline.length, inline.join(', '));
const val = k => (new RegExp('--' + k + ':\\s*(#[0-9a-f]{6})', 'i').exec(css) || [])[1];
const lum = h => { const c = [1, 3, 5].map(i => parseInt(h.substr(i, 2), 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
['primary', 'primary-hover', 'link'].forEach(k => chk('--' + k + ' se lee sobre blanco (≥ 4.5:1)', val(k) && 1.05 / (lum(val(k)) + 0.05) >= 4.5, val(k)));

chk('no queda ninguna banda de título de módulo', !/class="(tp-header|topbar)"/.test(html));
chk('no queda ningún recuadro de ayuda por pestaña', !/help-banner-slot/.test(html) && !js.some(f => /helpBannerHTML|helpInjectBanner/.test(rd('js/' + f))));
chk('el "?" está en las dos barras (teléfono/tableta y escritorio)', (html.match(/data-help-screen/g) || []).length === 2);

const src = (f, name) => { const s = rd(f), i = s.indexOf('function ' + name + '('); if (i < 0) throw new Error(name);
    let d = 0, j = s.indexOf('{', i); for (; j < s.length; j++) { if (s[j] === '{') d++; else if (s[j] === '}' && !--d) break; } return s.slice(i, j + 1); };
const ctx = vm.createContext({});
vm.runInContext([src('js/panel.js', 'pnAlertCountsText'), "var PN_ALERT_INV_SOURCES = { Inventario: 1, Mantenimiento: 1, Consumo: 1 };", src('js/panel.js', 'pnAlertGroupsOfInventory'),
    src('js/app.js', 'helpIsNew'), src('js/testplan.js', 'tpWeekLabel')].join('\n'), ctx);
const T = (e, w) => { const g = vm.runInContext(e, ctx); chk(e + ' = ' + JSON.stringify(w), JSON.stringify(g) === JSON.stringify(w), JSON.stringify(g)); };
T('pnAlertCountsText({CRITICA:1,ALTA:2,MEDIA:1})', '1 detiene pruebas · 2 por atender · 1 aviso');
T('pnAlertCountsText({CRITICA:2,MEDIA:3})', '2 detienen pruebas · 3 avisos');
T('pnAlertCountsText({})', 'Sin alertas');
T("pnAlertGroupsOfInventory([{source:'COP15'},{source:'Consumo'},{source:'Inventario'}]).length", 2);
T("helpIsNew('a',{a:1},{})", true); T("helpIsNew('a',{a:1},{a:1})", false); T("helpIsNew('b',{a:1},{})", false); T("helpIsNew('a',{a:1},{'*':true})", false);
T("tpWeekLabel('2026-12-21',2026)", '21 dic'); T("tpWeekLabel('2026-12-28',2027)", '28 dic 2026'); T("tpWeekLabel('')", '—');
console.log((bad ? '✗ ' + bad + ' de ' : '✓ ') + n + ' comprobaciones del marco'); process.exitCode = bad ? 1 : 0;
