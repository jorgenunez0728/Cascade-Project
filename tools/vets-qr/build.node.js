// [3.43.0] Arma vets-qr.html: la página que corre en la computadora de VETS, en UN archivo y sin red.
// Lleva el lector de js/vets.js y el formato de js/vetsqr.js tal como los usa la plataforma (nunca una
// copia a mano), más las dos librerías de vendor/qr. La corre build.sh; las pruebas la comparan.
const fs = require('fs'), path = require('path');
const REPO = path.resolve(__dirname, '..', '..');
const read = f => fs.readFileSync(path.join(REPO, f), 'utf8');
const until = (src, mark, file) => {
    const i = src.indexOf(mark);
    if (i < 0) throw new Error('Falta la marca ' + mark + ' en ' + file);
    return src.slice(0, src.lastIndexOf('\n', i) + 1);
};
function build() {
    const put = {
        FFLATE: read('vendor/qr/fflate.js'),
        QR: read('vendor/qr/qrcode.js'),
        VETS: until(read('js/vets.js'), '// @@vets-lector-fin', 'js/vets.js'),
        FORMATO: until(read('js/vetsqr.js'), '// @@vetsqr-formato-fin', 'js/vetsqr.js')
    };
    let h = read('tools/vets-qr/pagina.html');
    Object.keys(put).forEach(k => {
        const mark = '/*@@' + k + '@@*/';
        if (!h.includes(mark)) throw new Error('La plantilla no tiene ' + mark);
        h = h.replace(mark, () => put[k].replace(/<\/script/gi, '<\\/script'));
    });
    return h;
}
module.exports = { build, reader: () => until(read('js/vets.js'), '// @@vets-lector-fin', 'js/vets.js') };
if (require.main === module) {
    const h = build();
    fs.writeFileSync(path.join(REPO, 'vets-qr.html'), h);
    console.log('vets-qr.html: ' + Math.round(h.length / 1024) + ' KB');
}
