// Dekodiert die vom Admin-Selbsttest erzeugten QR-PNGs mit jsQR und vergleicht sie mit den URLs.
// Aufruf: node verify-qr.js <admin-test-ordner>
// Benoetigt die npm-Pakete jsqr und pngjs (NODE_PATH setzen, siehe docs/TESTING.md).
'use strict';
const fs = require('fs');
const path = require('path');
const { PNG } = require('pngjs');
const jsQR = require('jsqr');

const dir = process.argv[2];
if (!dir) { console.error('Aufruf: node verify-qr.js <ordner>'); process.exit(2); }
const info = JSON.parse(fs.readFileSync(path.join(dir, 'qr-info.json'), 'utf8'));
let pass = 0, fail = 0;
for (const entry of info) {
  const file = path.join(dir, entry.png);
  const png = PNG.sync.read(fs.readFileSync(file));
  const res = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);
  const decoded = res ? res.data : null;
  const ok = decoded === entry.url;
  if (ok) pass++; else fail++;
  console.log((ok ? 'PASS' : 'FAIL') + '  ' + entry.png + '  v' + entry.version + ' ' + entry.size + 'x' + entry.size + '  ' + png.width + 'x' + png.height + 'px  ->  ' + (decoded || '(nicht dekodierbar)'));
}
console.log('Ergebnis: ' + pass + ' bestanden, ' + fail + ' fehlgeschlagen');
process.exit(fail === 0 ? 0 : 1);
