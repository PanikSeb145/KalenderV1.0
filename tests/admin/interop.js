// Interop-Test: Kontodatei aus der Admin-EXE (KalenderAdmin.exe --selftest) in den
// Java-Backend-Server (DesktopServer) importieren und Anmeldung pruefen.
// Aufruf: node interop.js <server-url> <pfad/zur/selftest-accounts.json>
'use strict';
const fs = require('fs');

async function rpc(base, action, payload) {
  const res = await fetch(base.replace(/\/+$/, '') + '/rpc', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ action, payload: payload || {} })
  });
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch (e) { throw new Error('Ungueltige RPC-Antwort: ' + text.slice(0, 200)); }
  return json;
}

let pass = 0, fail = 0;
function check(name, ok, detail) {
  if (ok) pass++; else fail++;
  console.log((ok ? 'PASS' : 'FAIL') + '  ' + name + (detail ? '  – ' + detail : ''));
}

(async () => {
  const base = process.argv[2];
  const bundlePath = process.argv[3];
  if (!base || !bundlePath) { console.error('Aufruf: node interop.js <server-url> <selftest-accounts.json>'); process.exit(2); }
  const bundleText = fs.readFileSync(bundlePath, 'utf8');

  const imp = await rpc(base, 'accounts.import', { data: bundleText });
  check('accounts.import akzeptiert Admin-Kontodatei', imp.ok === true, imp.ok ? ('total=' + imp.data.total + ', added=' + imp.data.added + ', activeInFile=' + imp.data.activeInFile) : imp.error);
  check('4 Konten importiert', imp.ok && imp.data.total === 4 && imp.data.added === 4, imp.ok ? JSON.stringify(imp.data) : '');

  const byName = await rpc(base, 'auth.login', { identifier: 'carla', password: 'Carla-Start-2026!' });
  check('Login ueber Benutzernamen (carla, PBKDF2-Hash aus der EXE)', byName.ok === true && byName.data && byName.data.user && byName.data.user.username === 'carla', byName.ok ? ('Rolle=' + byName.data.user.role + ', Anzeigename=' + byName.data.user.displayName) : byName.error);

  const byMail = await rpc(base, 'auth.login', { identifier: 'CARLA@example.de', password: 'Carla-Start-2026!' });
  check('Login ueber E-Mail (Gross-/Kleinschreibung egal, ohne alte Sitzung)', byMail.ok === true && byMail.data && byMail.data.user && byMail.data.user.username === 'carla', byMail.ok ? 'ok' : byMail.error);

  const wrong = await rpc(base, 'auth.login', { identifier: 'carla', password: 'Carla-Start-2026' });
  check('Falsches Passwort wird abgelehnt', wrong.ok === false, wrong.ok ? 'unerwartet ok' : wrong.error);

  const admin = await rpc(base, 'auth.login', { identifier: 'tom.admin', password: 'x' });
  check('Konto mit unbekanntem Passwort wird abgelehnt', admin.ok === false, admin.ok ? 'unerwartet ok' : admin.error);

  const bundle = JSON.parse(bundleText);
  const carla = bundle.accounts.find(a => a.username === 'carla');
  check('Kontodatei enthaelt keine Klartext-Passwoerter', !/Carla-Start-2026!/.test(bundleText) && carla && /^pbkdf2-sha256\$210000\$/.test(carla.passwordHash), 'Hashformat ' + (carla ? carla.passwordHash.split('$').slice(0, 2).join('$') : '?'));
  check('Sonderzeichen im Anzeigenamen (CSV-Escaping) erhalten', bundle.accounts.some(a => a.username === 'bernd' && a.displayName === 'Becker; "Bernd"'), 'bernd.displayName=' + (bundle.accounts.find(a => a.username === 'bernd') || {}).displayName);

  console.log('Ergebnis: ' + pass + ' bestanden, ' + fail + ' fehlgeschlagen');
  process.exit(fail === 0 ? 0 : 1);
})().catch(e => { console.error('Interop-Test abgebrochen: ' + e.stack); process.exit(1); });
