// Un .xlsx armado con las hojas de un fixture de VETS (tests/fixtures/vets-*.json), como lo exporta STARS.
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const col = n => { let s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const nums = o => Object.keys(o).map(Number).sort((a, b) => a - b);
const sheet = g => '<worksheet><sheetData>' + nums(g).map(r => '<row r="' + r + '">' + nums(g[r]).map(c => {
    const v = g[r][c], ref = col(c) + r;
    return /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(v) ? '<c r="' + ref + '"><v>' + v + '</v></c>' : '<c r="' + ref + '" t="inlineStr"><is><t>' + esc(v) + '</t></is></c>';
}).join('') + '</row>').join('') + '</sheetData></worksheet>';
function zip(files) {
    const locals = [], centrals = []; let off = 0;
    Object.keys(files).forEach(name => {
        const raw = Buffer.from(files[name], 'utf8'), data = zlib.deflateRawSync(raw), nm = Buffer.from(name), lh = Buffer.alloc(30), ch = Buffer.alloc(46);
        lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(8, 8); lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(raw.length, 22); lh.writeUInt16LE(nm.length, 26);
        ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(8, 10); ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(raw.length, 24); ch.writeUInt16LE(nm.length, 28); ch.writeUInt32LE(off, 42);
        locals.push(lh, nm, data); centrals.push(ch, nm); off += 30 + nm.length + data.length;
    });
    const cd = Buffer.concat(centrals), eo = Buffer.alloc(22), n = centrals.length / 2;
    eo.writeUInt32LE(0x06054b50, 0); eo.writeUInt16LE(n, 8); eo.writeUInt16LE(n, 10); eo.writeUInt32LE(cd.length, 12); eo.writeUInt32LE(off, 16);
    return Buffer.concat(locals.concat([cd, eo]));
}
/** edit(grids) puede cambiar las hojas antes de escribir el archivo (p. ej. otro VIN). */
module.exports = function xlsxFixture(name, edit) {
    const g = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', name + '.json'), 'utf8')), names = Object.keys(g), f = {};
    if (edit) edit(g);
    f['xl/workbook.xml'] = '<workbook xmlns:r="r"><sheets>' + names.map((n, i) => '<sheet name="' + esc(n) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>').join('') + '</sheets></workbook>';
    f['xl/_rels/workbook.xml.rels'] = '<Relationships>' + names.map((n, i) => '<Relationship Id="rId' + (i + 1) + '" Target="worksheets/sheet' + (i + 1) + '.xml"/>').join('') + '</Relationships>';
    names.forEach((n, i) => { f['xl/worksheets/sheet' + (i + 1) + '.xml'] = sheet(g[n]); });
    return zip(f);
};
