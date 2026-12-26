// KalenderV1.0 - erzeugt die App-Screenshots fuer README/Dokumentation.
// Laeuft gegen einen DesktopServer mit frischer Datenbank (siehe docs/TESTING.md) und legt
// die Demo-Daten per RPC an, bevor die Oberflaeche mit Playwright (Edge, 412x915 @2x) bedient wird.
//
// Aufruf: node tests/ui/screenshots.js <server-url> <ausgabe-ordner> <accounts-demo.json>
'use strict';
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright-core');
const H = require('./helpers');

const base = process.argv[2];
const outDir = process.argv[3];
const bundlePath = process.argv[4];
if (!base || !outDir || !bundlePath) {
  console.error('Aufruf: node screenshots.js <server-url> <ausgabe-ordner> <accounts-demo.json>');
  process.exit(2);
}
fs.mkdirSync(outDir, { recursive: true });

let errors = 0;
function assert(cond, msg) { if (!cond) throw new Error(msg); }

async function rpcNode(action, payload) {
  const res = await fetch(base.replace(/\/+$/, '') + '/rpc', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ action, payload: payload || {} })
  });
  const json = await res.json();
  if (!json.ok) throw new Error(action + ': ' + (json.error || 'unbekannter Fehler'));
  return json.data;
}

async function seedData() {
  const bundle = fs.readFileSync(bundlePath, 'utf8');
  await rpcNode('accounts.import', { data: bundle });
  await rpcNode('auth.login', { identifier: 'anna', password: 'Anna-Start!2026' });
  await rpcNode('settings.save', { theme: 'light', accent: '#4F6BED', fontScale: 1.0, weekStart: 1, defaultView: 'month', notifications: 1, reminderMinutes: 15 });

  const mk = (dates, label, color) => rpcNode('marking.addMany', { dates, label, color });
  await mk(['2027-01-11', '2027-01-12', '2027-01-13', '2027-01-14', '2027-01-15'], 'Urlaub', '#14B8A6');
  await mk(['2027-01-18', '2027-01-19', '2027-01-20'], 'Fokuszeit', '#F59E0B');
  await mk(['2027-01-21', '2027-01-22'], 'Projekttage', '#8B5CF6');
  await mk(['2027-01-27'], 'Geburtstag', '#EC4899');

  const ev = (date, title, allDay, startTime, endTime, color, note, reminder) =>
    rpcNode('event.add', { date, title, allDay, startTime: startTime || '', endTime: endTime || '', color, note: note || '', reminder: reminder === undefined ? 15 : reminder });
  await ev('2027-01-08', 'Team-Meeting', false, '10:00', '11:30', '#4F6BED', 'Agenda im Chat', 15);
  await ev('2027-01-11', 'Urlaub Lissabon', true, '', '', '#14B8A6', 'Ganztägig von Montag bis Freitag', 0);
  await ev('2027-01-12', 'Flug nach Lissabon', false, '06:40', '09:05', '#F97316', 'Treffpunkt Terminal 2', 60);
  await ev('2027-01-18', 'Projektmeeting Q1', false, '09:00', '11:00', '#4F6BED', 'Raum 3 · Unterlagen mitbringen', 15);
  await ev('2027-01-18', 'Mittag mit Sara', false, '12:00', '13:00', '#EC4899', '', 0);
  await ev('2027-01-18', 'Jahresgespräch', false, '14:00', '15:00', '#14B8A6', '', 15);
  await ev('2027-01-21', 'Workshop: Planung 2027', false, '09:30', '16:00', '#8B5CF6', 'Raum 3', 15);
  await ev('2027-01-27', 'Geburtstagsessen', false, '19:00', '22:00', '#EC4899', 'Tisch für 6 Personen reserviert', 60);
  await ev('2027-01-29', 'Zahnarzt', false, '08:30', '09:15', '#F59E0B', '', 60);

  const nt = (date, title, content) => rpcNode('note.add', { date, title, content });
  await nt('2027-01-12', 'Packliste', 'Reisepass, Ladekabel, Sonnencreme und Wanderjacke.');
  await nt('2027-01-18', 'Projektmeeting', 'Agenda: Quartalsziele, Risiken und nächste Schritte.');
  await nt('2027-01-21', 'Workshop', 'Material für Raum 3 vorbereiten.');
  await nt('2027-01-27', 'Geschenk', 'Fotoalbum besorgen.');
  await nt('2027-01-31', 'Monatsrückblick', 'Ziele für Februar festlegen.');
}

async function ensureMonth(page, titlePart) {
  for (let i = 0; i < 14; i++) {
    const t = await H.text(page, '#cal-title-main');
    if (t.indexOf(titlePart) >= 0) return;
    await page.click(t.indexOf('2027') >= 0 ? '[data-testid="cal-prev"]' : '[data-testid="cal-next"]');
    await page.waitForTimeout(250);
  }
  throw new Error('Monat ' + titlePart + ' nicht erreicht');
}

(async () => {
  await seedData();

  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, locale: 'de-DE' });
  const page = await ctx.newPage();
  page.on('pageerror', e => { errors++; console.log('JS-FEHLER: ' + e.message); });

  const shot = async (name) => {
    await H.waitToastsGone(page);
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(outDir, name) });
    console.log('Shot: ' + name);
  };

  await page.goto(base, { waitUntil: 'load' });
  await page.waitForSelector('[data-testid="home-hero"], [data-testid="login-identifier"]');
  if (await H.count(page, '[data-testid="login-identifier"]') > 0) await H.login(page, 'anna', 'Anna-Start!2026');
  await page.waitForSelector('[data-testid="home-hero"]');

  // 1) Startseite (hell, Nur-Lesen)
  await shot('app-01-start-hell.png');
  // 2) Navigation
  await H.openDrawer(page);
  await shot('app-02-navigation.png');
  await H.closeDrawer(page);

  // 3) Monatsansicht Januar 2027
  await H.gotoNav(page, 'calendar');
  await page.waitForSelector('[data-testid="month-grid"], [data-testid="week-view"], [data-testid="day-view"]');
  if (await H.count(page, '[data-testid="month-grid"]') === 0) await page.click('[data-testid="view-month"]');
  await page.waitForSelector('[data-testid="month-grid"]');
  await ensureMonth(page, 'Januar 2027');
  await shot('app-03-monat-hell.png');

  // 4) Tages-Sheet mit Markierung, Terminen und Notiz (18.01.2027)
  await H.openDaySheetByCell(page, '2027-01-18');
  await shot('app-04-tag-details.png');
  await H.closeDaySheet(page);

  // 5) Termin-Dialog (aus dem FAB)
  await page.click('[data-testid="fab-add"]');
  await page.waitForSelector('[data-testid="fab-event"]');
  await page.click('[data-testid="fab-event"]');
  await page.waitForSelector('[data-testid="event-dialog"]');
  await page.fill('[data-testid="event-date"]', '2027-01-20');
  await page.fill('[data-testid="event-title"]', 'Kaffee mit Lena');
  await page.fill('[data-testid="event-start"]', '15:00');
  await page.fill('[data-testid="event-end"]', '16:00');
  await page.fill('[data-testid="event-note"]', 'Café am Markt');
  await shot('app-05-termin-dialog.png');
  await page.evaluate(() => { if (window.K && K.ui && K.ui.closeAllModals) K.ui.closeAllModals(); });
  await page.waitForTimeout(350);

  // 6) Wochenansicht (Woche 18.-24. Januar 2027)
  await page.click('[data-testid="view-week"]');
  await page.waitForSelector('[data-testid="week-view"]');
  for (let i = 0; i < 8 && await H.count(page, '[data-testid="week-day-2027-01-18"]') === 0; i++) {
    await page.click('[data-testid="cal-next"]');
    await page.waitForTimeout(250);
  }
  await page.waitForSelector('[data-testid="week-day-2027-01-18"]');
  await shot('app-06-woche.png');

  // 7) Tagesansicht (18. Januar 2027)
  await page.click('[data-testid="view-day"]');
  await page.waitForSelector('[data-testid="day-view"]');
  let onTarget = false;
  for (let i = 0; i < 14; i++) {
    const t = await H.text(page, '#cal-title-main');   // z. B. "Mo, 18. Jan 2027"
    const m = t.match(/(\d{1,2})\.\s+([^\s]+)\s+(\d{4})/);
    if (m && m[1] === '18' && /^Jan/.test(m[2]) && m[3] === '2027') { onTarget = true; break; }
    const goNext = m ? (m[1] === '18' ? false : parseInt(m[1], 10) < 18) : true;
    await page.click(goNext ? '[data-testid="cal-next"]' : '[data-testid="cal-prev"]');
    await page.waitForTimeout(300);
  }
  assert(onTarget, 'Tagesansicht nicht auf 18. Jan 2027: ' + (await H.text(page, '#cal-title-main')));
  await shot('app-07-tag.png');

  // 8) Einstellungen hell
  await H.gotoNav(page, 'settings');
  await page.waitForSelector('[data-testid="settings-view"]');
  await shot('app-08-einstellungen-hell.png');

  // 9) Dunkles Design
  await page.click('[data-testid="set-theme-dark"]');
  await page.waitForFunction(() => document.documentElement.getAttribute('data-theme') === 'dark');
  await H.waitToastsGone(page);
  await shot('app-09-einstellungen-dunkel.png');

  await H.gotoNav(page, 'home');
  await page.waitForSelector('[data-testid="home-hero"]');
  await shot('app-10-start-dunkel.png');

  await H.gotoNav(page, 'calendar');
  await page.waitForSelector('[data-testid="month-grid"], [data-testid="week-view"], [data-testid="day-view"]');
  if (await H.count(page, '[data-testid="month-grid"]') === 0) await page.click('[data-testid="view-month"]');
  await page.waitForSelector('[data-testid="month-grid"]');
  await ensureMonth(page, 'Januar 2027');
  await shot('app-11-monat-dunkel.png');

  await H.openDaySheetByCell(page, '2027-01-18');
  await shot('app-12-tag-details-dunkel.png');
  await H.closeDaySheet(page);

  await browser.close();
  assert(errors === 0, errors + ' JavaScript-Fehler waehrend der Screenshot-Erstellung');
  console.log('Screenshots erstellt: ' + outDir);
})().catch(e => { console.error('Screenshot-Erstellung fehlgeschlagen: ' + e.stack); process.exit(1); });
