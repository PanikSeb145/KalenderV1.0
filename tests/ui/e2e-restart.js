/* KalenderV1.0 – UI-End-to-End-Test (Phase 2): Persistenz nach Server-Neustart.
 * Aufruf: node e2e-restart.js <baseUrl> <state.json> <backup.json> <shotsDir>
 * Der Server muss zuvor mit derselben Datenbank neu gestartet worden sein.
 */
'use strict';
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright-core');
const H = require('./helpers');
const { Runner, dayCell, shot, text, count, waitToast, waitToastsGone, gotoNav, confirmOk, login, openDrawer, assert } = H;

(async () => {
  const base = process.argv[2] || 'http://127.0.0.1:17322';
  const state = JSON.parse(fs.readFileSync(process.argv[3], 'utf8'));
  const backup = JSON.parse(fs.readFileSync(process.argv[4], 'utf8'));
  const shotsDir = process.argv[5] || '';
  const { D1, D2, D3, nextTitle } = state;

  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const context = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2 });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', e => errors.push('PAGEERROR: ' + (e.stack || e.message)));
  page.on('console', m => { if (m.type() === 'error' && !/favicon/.test(m.text())) errors.push('CONSOLE: ' + m.text()); });
  const r = new Runner(page, shotsDir);
  async function shotS(n) { await shot(page, shotsDir, n); }
  async function statVal(id) { return (await text(page, `[data-testid="${id}"] .stat-value`)).trim(); }
  async function waitTitle(substr) {
    await page.waitForFunction((s) => { const el = document.getElementById('cal-title-main'); return el && el.textContent.indexOf(s) >= 0; }, substr);
  }

  try { await page.goto(base, { waitUntil: 'networkidle' }); } catch (e) { console.error('Server nicht erreichbar: ' + e.message); process.exit(2); }

  r.section('L. Persistenz nach Server-Neustart (gleiche Datenbank)');

  await r.step('Angemeldet-bleiben: Neuer Browser lädt nach Server-Neustart direkt Annas Konto', async () => {
    await page.waitForSelector('[data-testid="home-hero"]', { timeout: 15000 });
    assert((await page.locator('.greeting').innerText()).indexOf('Anna Muster') >= 0, 'Nicht als Anna angemeldet');
    assert(await statVal('home-stat-events') === '2' && await statVal('home-stat-notes') === '1' && await statVal('home-stat-marked') === '3', 'Statistiken nach Neustart verändert');
    assert(await page.evaluate(() => document.documentElement.getAttribute('data-theme')) === 'dark', 'Design nach Neustart verloren');
    assert(await page.evaluate(() => document.documentElement.style.getPropertyValue('--accent').trim().toUpperCase()) === '#EC4899', 'Akzentfarbe nach Neustart verloren');
    await page.waitForFunction(() => Array.isArray(window.__kalenderReminders) && window.__kalenderReminders.length === 2);
    await shotS('e2e-24-nach-neustart-home.png');
  });

  await r.step('Alle Einstellungen sind nach Neustart erhalten', async () => {
    await gotoNav(page, 'settings');
    await page.waitForSelector('[data-testid="settings-view"]');
    assert(await page.locator('[data-testid="set-theme-dark"]').getAttribute('aria-selected') === 'true', 'Design nicht dunkel');
    assert(/is-active/.test(await page.locator('[data-testid="set-accent-ec4899"]').getAttribute('class')), 'Akzent nicht pink');
    assert(await page.locator('[data-testid="set-font-1.2"]').getAttribute('aria-selected') === 'true', 'Schriftgröße nicht XL');
    assert(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize) === '19.2px', 'Schriftgröße CSS falsch');
    assert(await page.locator('[data-testid="set-weekstart-0"]').getAttribute('aria-selected') === 'true', 'Wochenstart nicht Sonntag');
    assert(await page.locator('[data-testid="set-defaultview-week"]').getAttribute('aria-selected') === 'true', 'Standardansicht nicht Woche');
    assert(await page.locator('[data-testid="set-notifications"]').isChecked(), 'Benachrichtigungen aus');
    assert((await page.inputValue('[data-testid="set-reminder-minutes"]')) === '30', 'Erinnerungszeit nicht 30');
  });

  await r.step('Kalender öffnet mit Standardansicht "Woche" und Sonntag als Wochenstart', async () => {
    await gotoNav(page, 'calendar');
    await page.waitForSelector('[data-testid="week-view"]');
    assert((await page.locator('#cal-frame .seg-btn.is-active').innerText()).indexOf('Woche') >= 0, 'Nicht Wochenansicht');
    const firstDay = await text(page, '[data-testid="week-view"] .week-card:first-child .week-dayname');
    assert(/Sonntag/.test(firstDay), 'Woche beginnt nicht mit Sonntag: ' + firstDay);
    assert(await count(page, '[data-testid="week-view"] .week-card') === 7, 'Wochenkarten != 7');
  });

  await r.step('Termine, Notiz und Markierungen sind nach Neustart im Kalender sichtbar', async () => {
    // Deterministisch in den Januar 2027 springen (Wochenstart Sonntag: 27.12.–02.01.)
    await page.click('[data-testid="cal-title"]');
    await page.waitForSelector('[data-testid="jump-dialog"]');
    await page.click('[data-testid="jump-next-year"]');
    await page.waitForFunction(() => document.querySelector('[data-testid="jump-year"]').textContent.trim() === '2027');
    await page.click('[data-testid="jump-month-1"]');
    await page.waitForFunction(() => !document.querySelector('[data-testid="jump-dialog"]'));
    await page.waitForSelector('[data-testid="week-day-2027-01-02"]');
    // Eine Woche weiter: 03.–09.01., noch eine: 10.–16.01. mit D1 (12.01.)
    await page.click('[data-testid="cal-next"]');
    await page.waitForSelector('[data-testid="week-day-2027-01-03"]');
    await page.click('[data-testid="cal-next"]');
    await page.waitForSelector('[data-testid="week-day-' + D1 + '"]');
    const d1 = await text(page, '[data-testid="week-day-' + D1 + '"]');
    assert(/Ganztägig Urlaub/.test(d1) && /Urlaub/.test(d1), 'D1 nach Neustart unvollständig: ' + d1);
    await page.click('[data-testid="cal-next"]');
    await page.waitForSelector('[data-testid="week-day-' + D2 + '"]');
    const d2 = await text(page, '[data-testid="week-day-' + D2 + '"]');
    assert(/Projektmeeting Q1/.test(d2) && /09:00 – 11:00/.test(d2), 'D2 Termin nach Neustart fehlt');
    await shotS('e2e-25-nach-neustart-woche.png');
    await page.click('[data-testid="view-month"]');
    await page.waitForSelector(dayCell(D2));
    await page.click(dayCell(D2));
    await page.waitForSelector('[data-testid="day-sheet"] [data-testid="day-content"]');
    const st = await page.locator('[data-testid="day-sheet"]').innerText();
    assert(/Projektmeeting Q1/.test(st) && /Packliste Sommer/.test(st) && /Reisepass/.test(st) && /Urlaub/.test(st), 'Tages-Sheet nach Neustart unvollständig');
    assert((await text(page, '[data-testid="day-sheet"] [data-testid="events-count"]')) === '1', 'Terminzähler nach Neustart falsch');
    assert((await text(page, '[data-testid="day-sheet"] [data-testid="markings-count"]')) === '1', 'Markierungszähler nach Neustart falsch');
    await shotS('e2e-26-nach-neustart-tag.png');
    await page.click('[data-testid="day-sheet-close"]');
    await page.waitForFunction(() => !document.querySelector('[data-testid="day-sheet"]'));
    assert(await count(page, dayCell(D1) + ' .cell-bar') === 1 && await count(page, dayCell(D2) + ' .cell-bar') === 1, 'Monatsbalken nach Neustart fehlen');
    assert(await count(page, dayCell(D3) + ' .cell-dot') === 1, 'Markierungspunkt nach Neustart fehlt');
  });

  await r.step('Suche funktioniert nach Neustart auf den persistenten Daten', async () => {
    await page.click('[data-testid="topbar-search"]');
    await page.waitForSelector('[data-testid="search-input"]');
    await page.fill('[data-testid="search-input"]', 'Reisepass');
    await page.waitForFunction(() => /1 Treffer/.test(document.querySelector('[data-testid="search-summary"]').innerText));
    assert(await count(page, '[data-testid^="search-result-note-"]') === 1, 'Notiztreffer nach Neustart fehlt');
    await page.click('[data-testid^="search-result-note-"]');
    await page.waitForSelector('[data-testid="day-view"]');
    await waitTitle('18. Jan 2027');
    assert(/Packliste Sommer/.test(await text(page, '[data-testid="day-view"]')), 'Notiz nach Sprung fehlt');
  });

  await r.step('Abmelden und erneut anmelden nach Neustart (Kontodaten bleiben erhalten)', async () => {
    // Zurück zur Startseite, dann abmelden
    await gotoNav(page, 'home');
    await page.waitForSelector('[data-testid="home-hero"]');
    await openDrawer(page);
    await page.click('[data-testid="logout-btn"]');
    await page.waitForSelector('[data-testid="confirm-dialog"]');
    await confirmOk(page);
    await page.waitForSelector('[data-testid="login-identifier"]');
    await waitToast(page, 'Du wurdest abgemeldet.');
    await waitToastsGone(page);
    await login(page, 'anna', 'Anna-Start!2026');
    await page.waitForSelector(`[data-testid="home-cal-cell-${D1}"]`);
    assert(await statVal('home-stat-events') === '2' && await statVal('home-stat-notes') === '1' && await statVal('home-stat-marked') === '3', 'Daten nach erneutem Login fehlen');
    assert(await page.evaluate(() => document.documentElement.getAttribute('data-theme')) === 'dark', 'Design nach erneutem Login verloren');
  });

  await r.step('Backup-Datei aus Phase 1 bleibt konsistent zum gespeicherten Stand', async () => {
    assert(backup.format === 'kalender-backup' && backup.events.length === 2 && backup.notes.length === 1 && backup.markings.length === 3, 'Backup-Struktur weicht ab');
    assert(backup.events.some(e => e.title === 'Projektmeeting Q1') && backup.events.some(e => e.title === 'Ganztägig Urlaub'), 'Backup-Termine unvollständig');
  });

  r.section('Ergebnis Phase 2 (Neustart-Persistenz)');
  const failed = r.failures;
  console.log(`\n${r.results.length - failed} bestanden, ${failed} fehlgeschlagen`);
  if (errors.length) console.log('JS-Fehler:\n' + errors.join('\n')); else console.log('JS-Fehler: keine');
  await browser.close();
  process.exit(failed || errors.length ? 1 : 0);
})().catch(e => { console.error('E2E-Restart abgebrochen:', e); process.exit(1); });
