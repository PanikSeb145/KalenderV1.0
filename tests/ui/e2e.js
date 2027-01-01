/* KalenderV1.0 – UI-End-to-End-Test (Phase 1) gegen DesktopServer.
 * Aufruf: node e2e.js <baseUrl> <accounts.json> <stateOut.json> <shotsDir>
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright-core');
const H = require('./helpers');
const { Runner, dateInfo, dayCell, shot, rpc, text, count, waitToast, waitToastsGone, openDrawer, closeDrawer, gotoNav, confirmOk, login, logoutViaDrawer, assert } = H;

(async () => {
  const base = process.argv[2] || 'http://127.0.0.1:17321';
  const accountsPath = process.argv[3];
  const stateOut = process.argv[4];
  const shotsDir = process.argv[5] || '';
  const bundle = fs.readFileSync(accountsPath, 'utf8');
  const info = dateInfo();
  const { D1, D2, D3, nextTitle, curTitle } = info;
  const prevD = info.now.getFullYear() + '-' + H.pad2(info.now.getMonth() + 1);

  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const context = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, acceptDownloads: true });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', e => errors.push('PAGEERROR: ' + (e.stack || e.message)));
  page.on('console', m => { if (m.type() === 'error' && !/favicon/.test(m.text())) errors.push('CONSOLE: ' + m.text()); });
  const r = new Runner(page, shotsDir);

  async function shotS(name) { await shot(page, shotsDir, name); }
  async function waitTitle(substr, timeout) {
    await page.waitForFunction((s) => {
      const el = document.getElementById('cal-title-main');
      return el && el.textContent.indexOf(s) >= 0;
    }, substr, { timeout: timeout || 10000 });
  }
  async function sheetWait(sel, n) {
    await page.waitForFunction(({ sel, n }) => {
      const el = document.querySelector('[data-testid="day-sheet"] ' + sel);
      return el && Number(el.textContent.trim()) === n;
    }, { sel, n }, { timeout: 10000 });
  }
  async function openSheet(date) {
    await page.click(dayCell(date));
    await page.waitForSelector('[data-testid="day-sheet"] [data-testid="day-content"]');
  }
  async function closeSheet() {
    await page.click('[data-testid="day-sheet-close"]');
    await page.waitForFunction(() => !document.querySelector('[data-testid="day-sheet"]'));
  }
  async function sheetText() { return await page.locator('[data-testid="day-sheet"]').innerText(); }
  async function statVal(id) { return (await text(page, `[data-testid="${id}"] .stat-value`)).trim(); }
  async function clickAndToast(sel, toastSub) {
    await page.click(sel);
    await waitToast(page, toastSub);
  }
  async function clearToasts() { await waitToastsGone(page); }

  try {
    await page.goto(base, { waitUntil: 'networkidle' });
  } catch (e) { console.error('Server nicht erreichbar: ' + e.message); process.exit(2); }

  // ============================================================ A. Ersteinrichtung & Anmeldung
  r.section('A. Ersteinrichtung, Kontoimport & Anmeldung');

  await r.step('Login zeigt Hinweis "Noch keine Konten"', async () => {
    await page.waitForSelector('[data-testid="login-identifier"]');
    assert(await count(page, '[data-testid="login-no-accounts"]') === 1, 'Hinweis fehlt');
    assert((await text(page, '[data-testid="login-accounts-hint"]')) === 'Noch keine Konten auf diesem Gerät', 'Hinweis falsch');
    await shotS('e2e-01-login-leer.png');
  });

  await r.step('Anmeldung ohne Konten zeigt Fehlermeldung', async () => {
    await page.fill('[data-testid="login-identifier"]', 'anna');
    await page.fill('[data-testid="login-password"]', 'Anna-Start!2026');
    await page.click('[data-testid="login-submit"]');
    await page.waitForSelector('[data-testid="login-error"]');
    assert(/falsch/i.test(await text(page, '[data-testid="login-error"]')), 'Fehlermeldung erwartet');
    await clearToasts();
  });

  await r.step('Kontodatei per Einfügen importieren', async () => {
    await page.click('[data-testid="import-accounts-open"]');
    await page.waitForSelector('[data-testid="account-import-text"]');
    await page.fill('[data-testid="account-import-text"]', bundle);
    await page.click('[data-testid="account-import-submit"]');
    await waitToast(page, '4 Konten übernommen');
    await page.waitForFunction(() => !document.querySelector('[data-testid="account-import-modal"]'));
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="login-no-accounts"]').length === 0);
    assert((await text(page, '[data-testid="login-accounts-hint"]')).indexOf('3 aktive Konten') === 0, 'Kontohinweis falsch');
    await clearToasts();
  });

  await r.step('Ungültige Kontodatei wird abgelehnt', async () => {
    await page.click('[data-testid="import-accounts-open"]');
    await page.waitForSelector('[data-testid="account-import-text"]');
    await page.fill('[data-testid="account-import-text"]', '{"format":"quatsch"}');
    await page.click('[data-testid="account-import-submit"]');
    await page.waitForSelector('[data-testid="account-import-error"]');
    assert((await text(page, '[data-testid="account-import-error"]')).length > 5, 'Fehlertext fehlt');
    await page.click('[data-testid="account-import-modal"] [data-role="close"]');
    await page.waitForFunction(() => !document.querySelector('[data-testid="account-import-modal"]'));
  });

  await r.step('Kontodatei per Dateiauswahl (Browser-Fallback) importieren', async () => {
    await page.click('[data-testid="import-accounts-open"]');
    await page.waitForSelector('[data-testid="account-import-pick"]');
    const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-testid="account-import-pick"]')]);
    await fc.setFiles({ name: 'accounts-demo.json', mimeType: 'application/json', buffer: Buffer.from(bundle, 'utf8') });
    await page.waitForFunction(() => {
      const t = document.querySelector('[data-testid="account-import-text"]');
      return t && t.value.length > 50;
    });
    await page.click('[data-testid="account-import-submit"]');
    await waitToast(page, '4 Konten übernommen');
    await page.waitForFunction(() => !document.querySelector('[data-testid="account-import-modal"]'));
    await clearToasts();
  });

  await r.step('Falsches Passwort wird abgelehnt', async () => {
    await page.fill('[data-testid="login-identifier"]', 'anna');
    await page.fill('[data-testid="login-password"]', 'falsch');
    await page.click('[data-testid="login-submit"]');
    await page.waitForFunction(() => {
      const e = document.querySelector('[data-testid="login-error"]');
      return e && /Benutzername oder Passwort ist falsch/.test(e.innerText);
    });
  });

  await r.step('Deaktiviertes Konto wird mit klarer Meldung abgelehnt', async () => {
    await page.fill('[data-testid="login-identifier"]', 'carla');
    await page.fill('[data-testid="login-password"]', 'Carla-Start!2026');
    await page.click('[data-testid="login-submit"]');
    await page.waitForFunction(() => {
      const e = document.querySelector('[data-testid="login-error"]');
      return e && /deaktiviert/i.test(e.innerText);
    });
    await shotS('e2e-02-login-deaktiviert.png');
  });

  await r.step('Anmeldung als Anna (Benutzername) erfolgreich', async () => {
    await page.fill('[data-testid="login-identifier"]', 'anna');
    await page.fill('[data-testid="login-password"]', 'Anna-Start!2026');
    await page.click('[data-testid="login-submit"]');
    await page.waitForSelector('[data-testid="home-hero"]');
    await page.waitForSelector(`[data-testid="home-cal-cell-${D1}"]`);
    assert((await page.locator('.greeting').innerText()).indexOf('Anna Muster') >= 0, 'Begrüßung ohne Namen');
  });

  // ============================================================ B. Startseite (leer, nur lesen)
  r.section('B. Startseite: Nur-Lese-Übersicht');

  await r.step('Startseite zeigt nächsten Monat, Statistiken 0 und Leerzustände', async () => {
    assert((await text(page, '[data-testid="home-next-month"]')) === nextTitle, 'Nächster Monat falsch');
    assert(/Nur Lesen/.test(await text(page, '[data-testid="home-readonly-badge"]')), 'Nur-Lesen-Badge fehlt');
    assert(await statVal('home-stat-events') === '0' && await statVal('home-stat-notes') === '0' && await statVal('home-stat-marked') === '0', 'Statistiken nicht 0');
    const up = await text(page, '[data-testid="home-upcoming"]');
    assert(/Keine anstehenden Termine/.test(up), 'Leerzustand Termine fehlt');
    assert(/Keine Markierungen/.test(await text(page, '[data-testid="home-marked"]')), 'Leerzustand Markierungen fehlt');
    assert(/Keine Notizen/.test(await text(page, '[data-testid="home-notes"]')), 'Leerzustand Notizen fehlt');
  });

  await r.step('Startseite enthält keine Bearbeiten-/Hinzufügen-Elemente (nur lesen)', async () => {
    const n = await page.locator('#content [data-edit], #content [data-add], #content [data-delete], #content [data-cell-date], #content input, #content textarea').count();
    assert(n === 0, 'Bearbeitbare Elemente auf Startseite gefunden: ' + n);
    const miniCells = await count(page, '[data-testid="home-mini-cal"] .mcell');
    assert(miniCells === 35 || miniCells === 42 || miniCells === 28, 'Mini-Kalender Zellen unerwartet: ' + miniCells);
    await shotS('e2e-03-home-leer.png');
  });

  // ============================================================ C. Navigation & Monatsansicht
  r.section('C. Navigation (Drawer) & Monatsansicht');

  await r.step('Drawer öffnet mit Navigation und Konto', async () => {
    await openDrawer(page);
    for (const t of ['home', 'calendar', 'search', 'settings']) assert(await count(page, `[data-testid="nav-${t}"]`) === 1, 'Nav-Eintrag fehlt: ' + t);
    assert((await text(page, '[data-testid="drawer"]')).indexOf('Anna Muster') >= 0, 'Kontoname im Drawer fehlt');
    await shotS('e2e-04-drawer.png');
    await page.click('[data-testid="nav-calendar"]');
    await page.waitForSelector('[data-testid="month-grid"]');
  });

  await r.step('Monatsansicht zeigt aktuellen Monat mit 42 Tagen und Heute-Markierung', async () => {
    await waitTitle(curTitle);
    assert(await count(page, '[data-testid="month-grid"] .cell') === 42, 'Zellenzahl != 42');
    assert(await count(page, '.cal-weekdays .cal-weekday') === 7, 'Wochentage != 7');
    const todayCls = await page.locator(dayCell(info.today)).getAttribute('class');
    assert(/is-today/.test(todayCls), 'Heute-Zelle nicht markiert');
    assert(/Mo/i.test(await text(page, '.cal-weekdays .cal-weekday:first-child')), 'Woche beginnt nicht mit Montag');
  });

  await r.step('Monatswechsel vor/zurück (Jahreswechsel) aktualisiert Titel', async () => {
    await page.click('[data-testid="cal-next"]');
    await waitTitle(nextTitle);
    await page.waitForSelector(dayCell(D1));
    await page.click('[data-testid="cal-prev"]');
    await waitTitle(curTitle);
    await page.click('[data-testid="cal-prev"]');
    const prevDate = new Date(info.now.getFullYear(), info.now.getMonth() - 1, 1, 12);
    await waitTitle(H.MONTHS[prevDate.getMonth()] + ' ' + prevDate.getFullYear());
    await page.click('[data-testid="cal-next"]');
    await waitTitle(curTitle);
    await page.click('[data-testid="cal-next"]');
    await waitTitle(nextTitle);
    await page.waitForSelector(dayCell(D1));
  });

  await r.step('Monat/Jahr-Sprungdialog funktioniert', async () => {
    await page.click('[data-testid="cal-title"]');
    await page.waitForSelector('#jump-grid');
    assert((await text(page, '[data-testid="jump-year"]')) === String(info.next.year), 'Jahr im Sprungdialog falsch');
    await page.click('[data-testid="jump-prev-year"]');
    assert((await text(page, '[data-testid="jump-year"]')) === String(info.next.year - 1), 'Jahr zurück falsch');
    await page.click('[data-testid="jump-next-year"]');
    assert((await text(page, '[data-testid="jump-year"]')) === String(info.next.year), 'Jahr vor falsch');
    await shotS('e2e-05-jump-dialog.png');
    await page.click('[data-testid="jump-month-1"]');
    await page.waitForFunction(() => !document.querySelector('[data-testid="jump-dialog"]'));
    await waitTitle(H.MONTHS[0] + ' ' + info.next.year);
    await page.click('[data-testid="cal-today"]');
    await waitTitle(curTitle);
    await page.click('[data-testid="cal-next"]');
    await waitTitle(nextTitle);
    await page.waitForSelector(dayCell(D1));
  });

  // ============================================================ D. Mehrfachauswahl & Markierungen
  r.section('D. Mehrfachauswahl und Markierungen');

  await r.step('Mehrfachauswahl-Modus aktivieren, Tage auswählen, abbrechen', async () => {
    await page.click('[data-testid="multi-toggle"]');
    await page.waitForSelector('[data-testid="multi-banner"]');
    await page.waitForSelector('[data-testid="selbar"]');
    assert(/0 Tage ausgewählt/.test(await text(page, '[data-testid="selbar-count"]')), 'Startzähler falsch');
    assert(await page.locator('[data-testid="selbar-mark"]').isDisabled(), 'Markieren-Knopf sollte deaktiviert sein');
    await page.click(dayCell(D1));
    await page.click(dayCell(D2));
    await page.waitForFunction(() => /2 Tage ausgewählt/.test(document.querySelector('[data-testid="selbar-count"]').innerText));
    assert(/is-selected/.test(await page.locator(dayCell(D2)).getAttribute('class')), 'Zelle nicht als ausgewählt markiert');
    await page.click('[data-testid="selbar-cancel"]');
    await page.waitForFunction(() => !document.querySelector('[data-testid="selbar"]') && !document.querySelector('[data-testid="multi-banner"]'));
    assert(!/is-selected/.test(await page.locator(dayCell(D2)).getAttribute('class')), 'Auswahl nicht zurückgesetzt');
  });

  await r.step('Drei Tage auswählen und gemeinsam als "Urlaub" (grün) markieren', async () => {
    await page.click('[data-testid="multi-toggle"]');
    await page.waitForSelector('[data-testid="selbar"]');
    await page.click(dayCell(D1));
    await page.click(dayCell(D2));
    await page.click(dayCell(D3));
    await page.waitForFunction(() => /3 Tage ausgewählt/.test(document.querySelector('[data-testid="selbar-count"]').innerText));
    await shotS('e2e-06-mehrfachauswahl.png');
    await page.click('[data-testid="selbar-mark"]');
    await page.waitForSelector('[data-testid="marking-dialog"]');
    assert(/3 ausgewählte Tage/.test(await text(page, '[data-testid="marking-dialog"] .sheet-sub')), 'Dialog-Untertitel falsch');
    await page.click('[data-testid="marking-save"]');
    await page.waitForSelector('[data-testid="marking-dialog"] .alert-danger');
    assert(/Bezeichnung/.test(await text(page, '[data-testid="marking-dialog"] .alert-danger')), 'Validierung Bezeichnung fehlt');
    await page.fill('[data-testid="marking-label"]', 'Urlaub');
    await page.click('[data-testid="marking-color-22c55e"]');
    assert((await text(page, '#mk-preview-label')) === 'Urlaub', 'Vorschau-Label falsch');
    assert((await text(page, '#mk-preview-hex')) === '#22C55E', 'Vorschau-Farbe falsch');
    await shotS('e2e-07-markierung-dialog.png');
    await page.click('[data-testid="marking-save"]');
    await waitToast(page, '3 Tage markiert.');
    await page.waitForFunction(() => !document.querySelector('[data-testid="multi-banner"]') && !document.querySelector('[data-testid="selbar"]'));
    await page.waitForFunction((d) => {
      const c = document.querySelector(`[data-testid="day-cell-${d}"]`);
      return c && c.querySelectorAll('.cell-dot').length === 1;
    }, D1);
    assert(await page.locator('[data-testid="multi-toggle"]').getAttribute('aria-pressed') === 'false', 'Mehrfachauswahl nicht beendet');
    await clearToasts();
  });

  await r.step('Markierungen erscheinen als farbige Punkte in allen drei Tagen', async () => {
    for (const d of [D1, D2, D3]) {
      assert(await count(page, `${dayCell(d)} .cell-dot`) === 1, 'Farbpunkt fehlt am ' + d);
      const bg = await page.locator(`${dayCell(d)} .cell-dot`).first().evaluate(el => getComputedStyle(el).backgroundColor);
      assert(bg === 'rgb(34, 197, 94)', 'Farbpunkt nicht grün: ' + bg);
    }
    await shotS('e2e-08-monat-markiert.png');
  });

  // ============================================================ E. Tagesdetails & Notizen
  r.section('E. Tagesdetails & Notizen am markierten Tag');

  await r.step('Tages-Sheet öffnet per Tipp auf markierten Tag', async () => {
    await openSheet(D2);
    const st = await sheetText();
    assert(/Urlaub/.test(st), 'Markierung fehlt im Tages-Sheet');
    assert((await text(page, '[data-testid="day-sheet"] [data-testid="markings-count"]')) === '1', 'Markierungszähler != 1');
    assert((await text(page, '[data-testid="day-sheet"] [data-testid="notes-count"]')) === '0', 'Notizzähler != 0');
    assert((await text(page, '[data-testid="day-sheet"] [data-testid="events-count"]')) === '0', 'Terminzähler != 0');
    assert(/Noch keine Notizen/.test(st) && /Noch keine Termine/.test(st), 'Leerzustände im Sheet fehlen');
  });

  await r.step('Notiz-Validierung: leerer Inhalt wird abgelehnt', async () => {
    await page.click('[data-testid="day-sheet"] [data-testid="add-note"]');
    await page.waitForSelector('[data-testid="note-dialog"]');
    await page.click('[data-testid="note-dialog"] [data-testid="note-save"]');
    await page.waitForSelector('[data-testid="note-dialog"] .alert-danger');
    assert(/Inhalt/.test(await text(page, '[data-testid="note-dialog"] .alert-danger')), 'Validierungstext fehlt');
    await page.click('[data-testid="note-dialog"] [data-testid="note-cancel"]');
    await page.waitForFunction(() => !document.querySelector('[data-testid="note-dialog"]'));
  });

  await r.step('Notiz am markierten Tag anlegen', async () => {
    await page.click('[data-testid="day-sheet"] [data-testid="add-note"]');
    await page.waitForSelector('[data-testid="note-dialog"]');
    await page.fill('[data-testid="note-title"]', 'Packliste');
    await page.fill('[data-testid="note-content"]', 'Badesachen, Reisepass und Ladekabel nicht vergessen.');
    await shotS('e2e-09-notiz-dialog.png');
    await page.click('[data-testid="note-dialog"] [data-testid="note-save"]');
    await waitToast(page, 'Notiz gespeichert.');
    await sheetWait('[data-testid="notes-count"]', 1);
    const st = await sheetText();
    assert(/Packliste/.test(st) && /Reisepass/.test(st), 'Notiz nicht im Sheet');
    assert(/Erstellt:/.test(st), 'Erstellungszeit fehlt');
    assert(/Urlaub/.test(st), 'Markierung nach Notizanlage verloren');
    assert(!/Noch keine Notizen/.test(st), 'Leerzustand noch sichtbar');
    await clearToasts();
  });

  await r.step('Notiz bearbeiten: Titel ändern, Zeitstempel "Geändert" erscheint', async () => {
    await page.waitForTimeout(1100);
    await page.click('[data-testid="day-sheet"] [data-edit="note"]');
    await page.waitForSelector('[data-testid="note-dialog"]');
    assert((await page.inputValue('[data-testid="note-title"]')) === 'Packliste', 'Titel im Dialog falsch');
    await page.fill('[data-testid="note-title"]', 'Packliste Sommer');
    await page.click('[data-testid="note-dialog"] [data-testid="note-save"]');
    await waitToast(page, 'Notiz aktualisiert.');
    await page.waitForFunction(() => {
      const el = document.querySelector('[data-testid="day-sheet"] [data-testid="notes-list"]');
      return el && /Packliste Sommer/.test(el.innerText) && /Geändert:/.test(el.innerText);
    });
    await clearToasts();
  });

  await r.step('Sicherheit: HTML/Script in Notiz wird nur als Text dargestellt', async () => {
    await closeSheet();
    await openSheet(D3);
    await page.click('[data-testid="day-sheet"] [data-testid="add-note"]');
    await page.waitForSelector('[data-testid="note-dialog"]');
    await page.fill('[data-testid="note-title"]', '<b>Titel</b>');
    await page.fill('[data-testid="note-content"]', '<img src=x onerror="window.__xss=1"> <b>nicht fett</b>');
    await page.click('[data-testid="note-dialog"] [data-testid="note-save"]');
    await waitToast(page, 'Notiz gespeichert.');
    await sheetWait('[data-testid="notes-count"]', 1);
    const check = await page.evaluate(() => {
      const list = document.querySelector('[data-testid="day-sheet"] [data-testid="notes-list"]');
      return { html: list.innerHTML, xss: window.__xss, imgCount: list.querySelectorAll('img').length, boldCount: list.querySelectorAll('b').length, txt: list.innerText };
    });
    assert(check.xss === undefined, 'XSS ausgeführt!');
    assert(check.imgCount === 0 && check.boldCount === 0, 'HTML wurde interpretiert');
    assert(check.txt.indexOf('<img src=x') >= 0 && check.txt.indexOf('<b>nicht fett</b>') >= 0, 'Escapeter Text fehlt');
    await page.click('[data-testid="day-sheet"] [data-testid="notes-list"] [data-delete="note"]');
    await page.waitForSelector('[data-testid="confirm-dialog"]');
    await confirmOk(page);
    await waitToast(page, 'Notiz gelöscht.');
    await sheetWait('[data-testid="notes-count"]', 0);
    await clearToasts();
    await closeSheet();
  });

  // ============================================================ F. Termine
  r.section('F. Termine: getaktet, ganztägig, Überschneidung, Bearbeiten/Löschen');

  await r.step('Termin-Dialog: Pflichtfelder und Zeitvalidierung', async () => {
    await openSheet(D2);
    await page.click('[data-testid="day-sheet"] [data-testid="add-event"]');
    await page.waitForSelector('[data-testid="event-dialog"]');
    assert((await page.inputValue('[data-testid="event-date"]')) === D2, 'Vorbelegtes Datum falsch');
    assert((await page.inputValue('[data-testid="event-reminder"]')) === '15', 'Standard-Erinnerung nicht 15');
    await page.click('[data-testid="event-dialog"] [data-testid="event-save"]');
    await page.waitForSelector('[data-testid="event-dialog"] .alert-danger');
    assert(/Titel/.test(await text(page, '[data-testid="event-dialog"] .alert-danger')), 'Titelvalidierung fehlt');
    await page.fill('[data-testid="event-title"]', 'Projektmeeting');
    await page.fill('[data-testid="event-start"]', '09:00');
    await page.fill('[data-testid="event-end"]', '08:00');
    await page.click('[data-testid="event-dialog"] [data-testid="event-save"]');
    await page.waitForFunction(() => {
      const e = document.querySelector('[data-testid="event-dialog"] .alert-danger');
      return e && /Endzeit muss nach der Startzeit/.test(e.innerText);
    });
    await page.fill('[data-testid="event-end"]', '11:00');
    await page.fill('[data-testid="event-note"]', 'Raum 3, bitte Unterlagen mitbringen.');
    await page.click('[data-testid="event-color-f97316"]');
    await shotS('e2e-10-termin-dialog.png');
    await page.click('[data-testid="event-dialog"] [data-testid="event-save"]');
    await waitToast(page, 'Termin gespeichert.');
    await sheetWait('[data-testid="events-count"]', 1);
    const st = await sheetText();
    assert(/Projektmeeting/.test(st) && /09:00 – 11:00/.test(st), 'Termin nicht im Sheet');
    assert(/15 Minuten vorher/.test(st), 'Erinnerungsanzeige fehlt');
    assert(/Raum 3/.test(st), 'Terminnotiz fehlt');
    assert(/Urlaub/.test(st) && /Packliste Sommer/.test(st), 'Tag-Einträge verloren');
    await clearToasts();
  });

  await r.step('Zweiter Termin mit Überschneidung (10:00–12:00) wird nicht blockiert, sondern markiert', async () => {
    await page.click('[data-testid="day-sheet"] [data-testid="add-event"]');
    await page.waitForSelector('[data-testid="event-dialog"]');
    await page.fill('[data-testid="event-title"]', 'Zahnarzt');
    await page.fill('[data-testid="event-start"]', '10:00');
    await page.fill('[data-testid="event-end"]', '12:00');
    await page.click('[data-testid="event-color-ef4444"]');
    await page.click('[data-testid="event-dialog"] [data-testid="event-save"]');
    await waitToast(page, 'Termin gespeichert.');
    await sheetWait('[data-testid="events-count"]', 2);
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="day-sheet"] [data-testid^="overlap-"]').length === 2);
    const st = await sheetText();
    assert(/Überschneidet sich mit/.test(st), 'Überschneidungshinweis fehlt');
    assert(/Zahnarzt/.test(st) && /Projektmeeting/.test(st), 'Termine fehlen');
    await shotS('e2e-11-tages-sheet.png');
    await clearToasts();
  });

  await r.step('Termin bearbeiten (Titel ändern)', async () => {
    // Projektmeeting-Eintrag gezielt über seinen Titel öffnen (Überschneidungstexte nicht verwechseln)
    const items = page.locator('[data-testid="day-sheet"] [data-item="event"]');
    const n = await items.count();
    let target = null;
    for (let i = 0; i < n; i++) { if ((await items.nth(i).locator('.item-title').innerText()).trim() === 'Projektmeeting') { target = items.nth(i); break; } }
    assert(target, 'Projektmeeting-Eintrag nicht gefunden');
    await target.locator('[data-testid^="edit-event-"]').click();
    await page.waitForSelector('[data-testid="event-dialog"]');
    assert((await page.inputValue('[data-testid="event-title"]')) === 'Projektmeeting', 'Titel im Bearbeiten-Dialog falsch');
    assert((await page.inputValue('[data-testid="event-start"]')) === '09:00', 'Startzeit im Dialog falsch');
    await page.fill('[data-testid="event-title"]', 'Projektmeeting Q1');
    await page.click('[data-testid="event-dialog"] [data-testid="event-save"]');
    await waitToast(page, 'Termin aktualisiert.');
    await page.waitForFunction(() => {
      const el = document.querySelector('[data-testid="day-sheet"] [data-testid="events-list"]');
      return el && /Projektmeeting Q1/.test(el.innerText);
    });
    await clearToasts();
  });

  await r.step('Termin löschen: Abbrechen bricht ab, Bestätigen löscht', async () => {
    const items = page.locator('[data-testid="day-sheet"] [data-item="event"]');
    const n = await items.count();
    let target = null;
    for (let i = 0; i < n; i++) { if ((await items.nth(i).locator('.item-title').innerText()).trim() === 'Zahnarzt') { target = items.nth(i); break; } }
    assert(target, 'Zahnarzt-Eintrag nicht gefunden');
    await target.locator('[data-delete="event"]').click();
    await page.waitForSelector('[data-testid="confirm-dialog"]');
    assert(/Termin löschen/.test(await text(page, '[data-testid="confirm-dialog"] .sheet-title')), 'Bestätigungstitel falsch');
    await page.click('[data-testid="confirm-cancel"]');
    await page.waitForFunction(() => !document.querySelector('[data-testid="confirm-dialog"]'));
    assert((await text(page, '[data-testid="day-sheet"] [data-testid="events-count"]')) === '2', 'Abbruch hat Termin gelöscht');
    await target.locator('[data-delete="event"]').click();
    await confirmOk(page);
    await waitToast(page, 'Termin gelöscht.');
    await sheetWait('[data-testid="events-count"]', 1);
    assert(!/Zahnarzt/.test(await text(page, '[data-testid="day-sheet"] [data-testid="events-list"]')), 'Gelöschter Termin noch sichtbar');
    await clearToasts();
  });

  await r.step('Ganztägigen Termin am markierten Tag anlegen (ohne Uhrzeit)', async () => {
    await closeSheet();
    await openSheet(D1);
    await page.click('[data-testid="day-sheet"] [data-testid="add-event"]');
    await page.waitForSelector('[data-testid="event-dialog"]');
    await page.fill('[data-testid="event-title"]', 'Ganztägig Urlaub');
    await page.click('[data-testid="event-allday"]');
    assert(await page.locator('#ev-time-row').isHidden(), 'Zeitfelder bei ganztägig nicht ausgeblendet');
    await page.click('[data-testid="event-color-0ea5e9"]');
    await page.click('[data-testid="event-dialog"] [data-testid="event-save"]');
    await waitToast(page, 'Termin gespeichert.');
    await sheetWait('[data-testid="events-count"]', 1);
    const st = await sheetText();
    assert(/Ganztägig Urlaub/.test(st) && /Ganztägig/.test(st), 'Ganztägiger Termin fehlt');
    assert(/Urlaub/.test(st), 'Markierung fehlt');
    await clearToasts();
    await closeSheet();
  });

  await r.step('Monatsansicht zeigt Terminbalken und Markierungspunkte', async () => {
    await page.waitForSelector(dayCell(D2));
    assert(await count(page, `${dayCell(D2)} .cell-bar`) === 1, 'Terminbalken an D2 fehlt');
    assert(await count(page, `${dayCell(D1)} .cell-bar`) === 1, 'Terminbalken an D1 fehlt');
    assert(await count(page, `${dayCell(D2)} .cell-dot`) === 1, 'Markierungspunkt an D2 fehlt');
    assert(await count(page, `${dayCell(D1)} .cell-note`) === 0, 'Notizmarker an D1 unerwartet');
    await shotS('e2e-12-monat-mit-daten.png');
  });

  // ============================================================ G. Ansichten & FAB
  r.section('G. Wochen-/Tagesansicht, FAB & Ansichtswechsel');

  await r.step('FAB öffnet Schnellauswahl (Termin/Notiz/Markierung)', async () => {
    await page.click('[data-testid="fab-add"]');
    await page.waitForSelector('[data-testid="action-sheet"]');
    assert(await page.locator('[data-testid="fab-event"]').isVisible() && await page.locator('[data-testid="fab-note"]').isVisible() && await page.locator('[data-testid="fab-marking"]').isVisible(), 'FAB-Optionen fehlen');
    await shotS('e2e-13-fab-sheet.png');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('[data-testid="action-sheet"]'));
  });

  await r.step('FAB → Notiz-Dialog mit vorbelegtem Datum', async () => {
    await page.click('[data-testid="fab-add"]');
    await page.waitForSelector('[data-testid="action-sheet"]');
    await page.click('[data-testid="fab-note"]');
    await page.waitForSelector('[data-testid="note-dialog"]');
    const dv = await page.inputValue('[data-testid="note-date"]');
    assert(/^\d{4}-\d{2}-\d{2}$/.test(dv), 'Datum im FAB-Notizdialog ungültig: ' + dv);
    assert(dv === info.next.year + '-01-01', 'FAB-Datum sollte auf den 1. des angezeigten Monats zeigen, war: ' + dv);
    await page.click('[data-testid="note-dialog"] [data-testid="note-cancel"]');
    await page.waitForFunction(() => !document.querySelector('[data-testid="note-dialog"]'));
  });

  await r.step('Wochenansicht: 7 Tageskarten, Navigation, Einträge', async () => {
    await page.click('[data-testid="view-week"]');
    await page.waitForSelector('[data-testid="week-view"]');
    assert(await count(page, '[data-testid="week-view"] .week-card') === 7, 'Wochenkarten != 7');
    assert(/KW/.test(await text(page, '#cal-title-main')), 'KW im Titel fehlt');
    await page.click('[data-testid="cal-next"]');
    await page.click('[data-testid="cal-next"]');
    await page.waitForSelector('[data-testid="week-day-' + D1 + '"]');
    const d1 = await text(page, '[data-testid="week-day-' + D1 + '"]');
    assert(/Dienstag/.test(d1) && /Ganztägig Urlaub/.test(d1) && /Urlaub/.test(d1), 'Wochenkarte D1 unvollständig: ' + d1);
    assert(/Keine Einträge/.test(await text(page, '[data-testid="week-view"] .week-card:last-child')), 'Leerzustand Wochenkarte fehlt');
    await shotS('e2e-14-woche.png');
    await page.click('[data-testid="cal-next"]');
    await page.waitForSelector('[data-testid="week-day-' + D2 + '"]');
    const d2 = await text(page, '[data-testid="week-day-' + D2 + '"]');
    assert(/Projektmeeting Q1/.test(d2) && /09:00 – 11:00/.test(d2), 'Wochenkarte D2 unvollständig: ' + d2);
    assert(/Notiz/.test(d2), 'Notizhinweis in Wochenkarte fehlt');
    await page.click('[data-testid="cal-prev"]');
    await page.waitForSelector('[data-testid="week-day-' + D1 + '"]');
  });

  await r.step('Tipp auf Wochenkarte öffnet Tages-Sheet', async () => {
    await page.click('[data-testid="week-day-' + D1 + '"] .week-card-head');
    await page.waitForSelector('[data-testid="day-sheet"] [data-testid="day-content"]');
    assert(/Ganztägig Urlaub/.test(await sheetText()), 'Sheet aus Woche ohne Termin');
    await closeSheet();
  });

  await r.step('Tagesansicht: Navigation, Abschnitte, Bearbeiten aus Tagesansicht', async () => {
    await page.click('[data-testid="view-day"]');
    await page.waitForSelector('[data-testid="day-view"]');
    await waitTitle('15. Jan 2027');
    assert(await count(page, '[data-testid="day-view"] .day-section') === 3, 'Tagesabschnitte != 3');
    assert((await text(page, '[data-testid="day-view"] [data-testid="events-count"]')) === '0', 'Tagesansicht 15.01. sollte leer sein');
    await page.click('[data-testid="cal-next"]');
    await waitTitle('16. Jan 2027');
    await page.click('[data-testid="cal-next"]');
    await waitTitle('17. Jan 2027');
    await page.click('[data-testid="cal-next"]');
    await waitTitle('18. Jan 2027');
    await page.waitForFunction(() => {
      const el = document.querySelector('[data-testid="day-view"] [data-testid="events-count"]');
      return el && el.textContent.trim() === '1';
    });
    assert((await text(page, '[data-testid="day-view"] [data-testid="notes-count"]')) === '1', 'Notizzähler Tagesansicht != 1');
    assert((await text(page, '[data-testid="day-view"] [data-testid="markings-count"]')) === '1', 'Markierungszähler Tagesansicht != 1');
    assert(/Montag/.test(await text(page, '[data-testid="day-view"]')) || /18\. Jan 2027/.test(await text(page, '#cal-title-main')), 'Datumstitel Tagesansicht fehlt');
    await shotS('e2e-15-tag.png');
    await page.click('[data-testid="day-view"] [data-testid="events-list"] [data-edit="event"]');
    await page.waitForSelector('[data-testid="event-dialog"]');
    assert((await page.inputValue('[data-testid="event-title"]')) === 'Projektmeeting Q1', 'Bearbeiten aus Tagesansicht öffnet falschen Termin');
    await page.click('[data-testid="event-dialog"] [data-testid="event-cancel"]');
    await page.waitForFunction(() => !document.querySelector('[data-testid="event-dialog"]'));
  });

  await r.step('Zurück zur Monatsansicht über Segmentwechsel', async () => {
    await page.click('[data-testid="view-month"]');
    await page.waitForSelector('[data-testid="month-view"]');
    await waitTitle(nextTitle);
    assert(await count(page, '[data-testid="month-grid"] .cell-bar') === 2, 'Terminbalken != 2');
  });

  // ============================================================ H. Suche
  r.section('H. Suche');

  await r.step('Suche über Topbar: Begriff "Projekt" findet Termin', async () => {
    await page.click('[data-testid="topbar-search"]');
    await page.waitForSelector('[data-testid="search-input"]');
    assert(/Kalender durchsuchen/.test(await text(page, '[data-testid="search-results"]')), 'Such-Leerzustand fehlt');
    await page.fill('[data-testid="search-input"]', 'Projekt');
    await page.waitForFunction(() => /1 Treffer/.test(document.querySelector('[data-testid="search-summary"]').innerText));
    assert(await count(page, '[data-testid^="search-result-event-"]') === 1, 'Termin-Treffer != 1');
    assert(/Projektmeeting Q1/.test(await text(page, '[data-testid^="search-result-event-"]')), 'Treffertext falsch');
    await shotS('e2e-16-suche-projekt.png');
  });

  await r.step('Suche "Urlaub" findet Termin und drei Markierungen', async () => {
    await page.fill('[data-testid="search-input"]', 'Urlaub');
    await page.waitForFunction(() => /4 Treffer/.test(document.querySelector('[data-testid="search-summary"]').innerText));
    assert(await count(page, '[data-testid^="search-result-event-"]') === 1, 'Termin-Treffer != 1');
    assert(await count(page, '[data-testid^="search-result-marking-"]') === 3, 'Markierungs-Treffer != 3');
    assert(await count(page, '[data-testid^="search-result-note-"]') === 0, 'Notiz-Treffer unerwartet');
    assert(/Markierungen \(3\)/i.test(await text(page, '[data-testid="search-results"]')), 'Gruppenüberschrift fehlt');
    await shotS('e2e-17-suche-urlaub.png');
  });

  await r.step('Suche ohne Treffer, zu kurzer Begriff und Zurücksetzen', async () => {
    await page.fill('[data-testid="search-input"]', 'xyzgibtsnicht');
    await page.waitForFunction(() => {
      const el = document.querySelector('[data-testid="search-results"]');
      return el && /Keine Treffer/.test(el.innerText);
    });
    await page.fill('[data-testid="search-input"]', 'q');
    await page.waitForFunction(() => /mindestens 2 Zeichen/.test(document.querySelector('[data-testid="search-summary"]').innerText));
    await page.click('[data-testid="search-clear"]');
    await page.waitForFunction(() => {
      const el = document.querySelector('[data-testid="search-results"]');
      return el && /Kalender durchsuchen/.test(el.innerText) && document.querySelector('[data-testid="search-input"]').value === '';
    });
  });

  await r.step('Notizsuche "Reisepass" und Sprung zum Tag', async () => {
    await page.fill('[data-testid="search-input"]', 'Reisepass');
    await page.waitForFunction(() => /1 Treffer/.test(document.querySelector('[data-testid="search-summary"]').innerText));
    assert(await count(page, '[data-testid^="search-result-note-"]') === 1, 'Notiz-Treffer != 1');
    assert(/Packliste Sommer/.test(await text(page, '[data-testid^="search-result-note-"]')), 'Notiztreffer ohne Titel');
    await page.click('[data-testid^="search-result-note-"]');
    await page.waitForSelector('[data-testid="day-view"]');
    await waitTitle('18. Jan 2027');
    assert(/Packliste Sommer/.test(await text(page, '[data-testid="day-view"]')), 'Notiz nach Sprung nicht sichtbar');
  });

  // ============================================================ I. Startseite mit Daten
  r.section('I. Startseite mit Daten (Nur-Lese-Übersicht)');

  await r.step('Startseite zeigt Statistiken, Mini-Kalender, Demnächst, Markierungen & Notizen', async () => {
    await gotoNav(page, 'home');
    await page.waitForSelector('[data-testid="home-hero"]');
    await page.waitForSelector(`[data-testid="home-cal-cell-${D1}"]`);
    assert(await statVal('home-stat-events') === '2', 'Terminstatistik != 2: ' + await statVal('home-stat-events'));
    assert(await statVal('home-stat-notes') === '1', 'Notizstatistik != 1');
    assert(await statVal('home-stat-marked') === '3', 'Markiert-Statistik != 3');
    assert(await count(page, '[data-testid^="home-upcoming-"]') === 2, 'Demnächst-Einträge != 2');
    const up = await text(page, '[data-testid="home-upcoming"]');
    assert(/Projektmeeting Q1/.test(up) && /Ganztägig Urlaub/.test(up), 'Demnächst unvollständig');
    assert(await count(page, '[data-testid^="home-marked-row-"]') === 3, 'Markierte Tage != 3');
    assert(await count(page, '[data-testid^="home-note-row-"]') === 1, 'Notizzeilen != 1');
    assert(/Packliste Sommer/.test(await text(page, '[data-testid="home-notes"]')), 'Notiz fehlt auf Startseite');
    assert(await count(page, '[data-testid="home-mini-cal"] .mcell-bar') === 2, 'Mini-Balken != 2');
    assert(await count(page, '[data-testid="home-mini-cal"] .mcell-dot') === 3, 'Mini-Punkte != 3');
    assert(await count(page, '[data-testid="home-mini-cal"] .mcell-note') === 1, 'Mini-Notizmarker != 1');
    const editable = await page.locator('#content [data-edit], #content [data-add], #content [data-delete], #content [data-cell-date], #content input, #content textarea').count();
    assert(editable === 0, 'Startseite nicht schreibgeschützt');
    await shotS('e2e-18-home-daten.png');
  });

  await r.step('Klick auf markierten Tag / Termin öffnet Tagesansicht (Bearbeiten im Kalender-Tab)', async () => {
    await page.click(`[data-testid="home-marked-row-${D2}"]`);
    await page.waitForSelector('[data-testid="day-view"]');
    await waitTitle('18. Jan 2027');
    assert(await count(page, '[data-testid="day-view"] [data-testid="events-list"] [data-edit="event"]') >= 1, 'Tagesansicht nicht bearbeitbar');
    await gotoNav(page, 'home');
    await page.waitForSelector('[data-testid="home-upcoming"]');
    await page.locator('[data-testid^="home-upcoming-"]').first().click();
    await page.waitForSelector('[data-testid="day-view"]');
    await waitTitle('12. Jan 2027');
    assert(/Ganztägig Urlaub/.test(await text(page, '[data-testid="day-view"]')), 'Falscher Tag nach Demnächst-Klick');
  });

  // ============================================================ J. Einstellungen
  r.section('J. Einstellungen');

  await r.step('Einstellungen zeigen Konto, Rolle und alle Bereiche', async () => {
    await gotoNav(page, 'settings');
    await page.waitForSelector('[data-testid="settings-view"]');
    const st = await text(page, '[data-testid="settings-view"]');
    assert(/Anna Muster/.test(st) && /@anna/.test(st) && /anna@example\.de/.test(st), 'Kontodaten fehlen');
    assert((await text(page, '[data-testid="settings-role"]')) === 'Benutzer', 'Rollen-Badge falsch');
    const stl = st.toLowerCase();
    for (const sec of ['darstellung', 'kalender', 'erinnerungen', 'konto', 'daten & backup', 'über']) assert(stl.indexOf(sec) >= 0, 'Bereich fehlt: ' + sec);
    assert(await count(page, '[data-testid="set-theme-dark"]') === 1 && await count(page, '[data-testid="set-accent-4f6bed"]') === 1, 'Steuerelemente fehlen');
  });

  await r.step('Design Dunkel, Schriftgröße XL, Akzentfarbe Pink, Wochenstart Sonntag, Standardansicht Woche', async () => {
    await clickAndToast('[data-testid="set-theme-dark"]', 'Design gespeichert.');
    await page.waitForFunction(() => document.documentElement.getAttribute('data-theme') === 'dark');
    await clickAndToast('[data-testid="set-font-1.2"]', 'Schriftgröße gespeichert.');
    await page.waitForFunction(() => getComputedStyle(document.documentElement).fontSize === '19.2px');
    await clickAndToast('[data-testid="set-accent-ec4899"]', 'Akzentfarbe gespeichert.');
    await page.waitForFunction(() => document.documentElement.style.getPropertyValue('--accent').trim().toUpperCase() === '#EC4899');
    await clearToasts();
    await clickAndToast('[data-testid="set-weekstart-0"]', 'Wochenstart gespeichert.');
    await clickAndToast('[data-testid="set-defaultview-week"]', 'Standardansicht gespeichert.');
    await clearToasts();
    const seg = await page.locator('#set-weekstart-seg .seg-btn.is-active').innerText();
    assert(/Sonntag/.test(seg), 'Wochenstart nicht aktiv');
    const seg2 = await page.locator('#set-defaultview-seg .seg-btn.is-active').innerText();
    assert(/Woche/.test(seg2), 'Standardansicht nicht aktiv');
  });

  await r.step('Standard-Erinnerung auf 30 Minuten umstellen', async () => {
    await page.selectOption('[data-testid="set-reminder-minutes"]', '30');
    await waitToast(page, 'Standard-Erinnerung gespeichert.');
    const res = await rpc(page, 'auth.status', {});
    assert(res.ok && res.data.settings.reminderMinutes === 30, 'reminderMinutes nicht gespeichert');
    await clearToasts();
  });

  await r.step('Benachrichtigungen aus- und wieder einschalten plant lokale Erinnerungen (2 Termine)', async () => {
    const sw = page.locator('[data-testid="set-notifications"]');
    const startOn = await sw.isChecked();
    if (startOn) {
      // Standard ist "an": zuerst das Ausschalten testen
      await page.locator('label.switch:has([data-testid="set-notifications"])').click();
      await waitToast(page, 'Erinnerungen deaktiviert.');
      await page.waitForSelector('[data-testid="set-notifications"]:not(:checked)');
      await page.waitForFunction(() => Array.isArray(window.__kalenderReminders) && window.__kalenderReminders.length === 0);
      const offText = await text(page, '[data-testid="settings-view"]');
      assert(/Benachrichtigungen sind ausgeschaltet/.test(offText), 'Aus-Hinweis fehlt');
      await clearToasts();
    }
    // Einschalten über das zugehörige Label (Checkbox ist visuell transparent)
    await page.locator('label.switch:has([data-testid="set-notifications"])').click();
    await waitToast(page, 'Erinnerungen aktiviert.');
    await page.waitForSelector('[data-testid="set-notifications"]:checked');
    await page.waitForFunction(() => Array.isArray(window.__kalenderReminders) && window.__kalenderReminders.length === 2);
    const list = await page.evaluate(() => window.__kalenderReminders);
    assert(list[0].date <= list[1].date, 'Erinnerungen nicht sortiert');
    const dates = list.map(i => i.date).sort();
    assert(dates[0] === D1 && dates[1] === D2, 'Erinnerungsdaten falsch: ' + dates.join(','));
    for (const it of list) assert(typeof it.triggerAt === 'number' && it.triggerAt > Date.now() && it.title && it.body && it.id, 'Erinnerungseintrag unvollständig');
    const st = await text(page, '[data-testid="settings-view"]');
    assert(/Benachrichtigungen sind aktiv/.test(st), 'Aktiv-Hinweis fehlt');
    await clearToasts();
  });

  await r.step('Einstellungen bleiben nach Seiten-Reload erhalten (Sitzung merkt sich Konto)', async () => {
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('[data-testid="home-hero"]');
    await page.waitForFunction(() => document.documentElement.getAttribute('data-theme') === 'dark');
    const fs = await page.evaluate(() => getComputedStyle(document.documentElement).fontSize);
    assert(fs === '19.2px', 'Schriftgröße nach Reload falsch: ' + fs);
    const acc = await page.evaluate(() => document.documentElement.style.getPropertyValue('--accent').trim().toUpperCase());
    assert(acc === '#EC4899', 'Akzentfarbe nach Reload falsch: ' + acc);
    assert(await statVal('home-stat-events') === '2', 'Daten nach Reload nicht da');
    await shotS('e2e-19-home-dark.png');
    await gotoNav(page, 'settings');
    await page.waitForSelector('[data-testid="settings-view"]');
    assert(await page.locator('[data-testid="set-theme-dark"]').getAttribute('aria-selected') === 'true', 'Theme nicht dunkel');
    assert(await page.locator('[data-testid="set-accent-ec4899"]').getAttribute('class') && /is-active/.test(await page.locator('[data-testid="set-accent-ec4899"]').getAttribute('class')), 'Akzent nicht aktiv');
    assert(await page.locator('[data-testid="set-font-1.2"]').getAttribute('aria-selected') === 'true', 'Schriftgröße nicht aktiv');
    assert(await page.locator('[data-testid="set-weekstart-0"]').getAttribute('aria-selected') === 'true', 'Wochenstart nicht aktiv');
    assert(await page.locator('[data-testid="set-notifications"]').isChecked(), 'Benachrichtigungen nach Reload aus');
    assert((await page.inputValue('[data-testid="set-reminder-minutes"]')) === '30', 'Erinnerungszeit nach Reload falsch');
    await shotS('e2e-20-settings-dark.png');
  });

  // ============================================================ K. Backup, Kontowechsel, Trennung
  r.section('K. Backup, Kontowechsel & Datentrennung');

  let backup = null;
  await r.step('Backup exportieren (Download) enthält Termine, Notizen, Markierungen', async () => {
    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 15000 }),
      page.click('[data-testid="backup-export"]')
    ]);
    const p = path.join(path.dirname(stateOut), 'backup-anna.json');
    await download.saveAs(p);
    backup = JSON.parse(fs.readFileSync(p, 'utf8'));
    assert(backup.format === 'kalender-backup' && backup.version === 1, 'Backup-Format falsch');
    assert(backup.account && backup.account.username === 'anna', 'Backup-Konto falsch');
    assert(backup.events.length === 2 && backup.notes.length === 1 && backup.markings.length === 3, 'Backup-Anzahlen falsch: ' + backup.events.length + '/' + backup.notes.length + '/' + backup.markings.length);
    assert(/kalender-backup-anna-\d{4}-\d{2}-\d{2}\.json/.test(download.suggestedFilename()), 'Backup-Dateiname falsch: ' + download.suggestedFilename());
    await waitToast(page, 'Backup gespeichert');
    await clearToasts();
  });

  await r.step('Konto wechseln über Einstellungen → Abmeldung mit Hinweis', async () => {
    await page.click('[data-testid="settings-switch"]');
    await page.waitForSelector('[data-testid="confirm-dialog"]');
    assert(/Konto wechseln/.test(await text(page, '[data-testid="confirm-dialog"] .sheet-title')), 'Bestätigungstitel falsch');
    await confirmOk(page);
    await page.waitForSelector('[data-testid="login-identifier"]');
    await waitToast(page, 'Konto gewechselt');
    await clearToasts();
  });

  await r.step('Bernd anmelden: keine Daten von Anna sichtbar (Datentrennung)', async () => {
    await login(page, 'bernd', 'Bernd-Start!2026');
    await page.waitForSelector(`[data-testid="home-cal-cell-${D1}"]`);
    assert(await statVal('home-stat-events') === '0' && await statVal('home-stat-notes') === '0' && await statVal('home-stat-marked') === '0', 'Bernd sieht Annas Statistiken');
    const hs = await text(page, '#content');
    assert(!/Projektmeeting|Packliste|Urlaub/.test(hs.replace(/Ganztägig Urlaub|Markierung|Markierungen|Termine/g, '')), 'Annas Inhalte bei Bernd sichtbar');
    assert(/Keine anstehenden Termine/.test(hs), 'Leerzustand bei Bernd fehlt');
    // Einstellungen sind kontobezogen (Standardwerte)
    assert(await page.evaluate(() => document.documentElement.getAttribute('data-theme')) === 'light', 'Bernd erbt Annas dunkles Design');
    assert(await page.evaluate(() => document.documentElement.style.getPropertyValue('--accent').trim().toUpperCase()) === '#4F6BED', 'Bernd erbt Annas Akzentfarbe');
    await shotS('e2e-21-bernd-leer.png');
  });

  await r.step('Suche bei Bernd findet keine von Annas Einträgen', async () => {
    await page.click('[data-testid="topbar-search"]');
    await page.waitForSelector('[data-testid="search-input"]');
    await page.fill('[data-testid="search-input"]', 'Projekt');
    await page.waitForFunction(() => /Keine Treffer/.test(document.querySelector('[data-testid="search-results"]').innerText));
  });

  await r.step('Backup-Import: ungültige Datei wird abgelehnt', async () => {
    await gotoNav(page, 'settings');
    await page.waitForSelector('[data-testid="backup-import-open"]');
    await page.click('[data-testid="backup-import-open"]');
    await page.waitForSelector('[data-testid="backup-import-modal"]');
    await page.fill('[data-testid="backup-import-text"]', '{"format":"kalender-backup","version":1,"events":[{"date":"2027-02-30"}]}');
    await page.click('[data-testid="backup-import-submit"]');
    await page.waitForSelector('[data-testid="backup-import-modal"] .alert-danger');
    const err = await text(page, '[data-testid="backup-import-modal"] .alert-danger');
    assert(/Termin Nr\. 1/.test(err), 'Backup-Fehlermeldung unerwartet: ' + err);
  });

  await r.step('Backup in Bernd importieren (Zusammenführen) stellt alle Daten wieder her', async () => {
    await page.fill('[data-testid="backup-import-text"]', JSON.stringify(backup));
    await shotS('e2e-22-backup-import.png');
    await page.click('[data-testid="backup-import-submit"]');
    await waitToast(page, 'Backup importiert: 2 Termine, 1 Notizen, 3 Markierungen');
    await page.waitForFunction(() => !document.querySelector('[data-testid="backup-import-modal"]'));
    await clearToasts();
    await gotoNav(page, 'home');
    await page.waitForSelector(`[data-testid="home-cal-cell-${D1}"]`);
    assert(await statVal('home-stat-events') === '2' && await statVal('home-stat-notes') === '1' && await statVal('home-stat-marked') === '3', 'Daten nach Merge-Import unvollständig');
    assert(/Projektmeeting Q1/.test(await text(page, '[data-testid="home-upcoming"]')), 'Termin nach Import fehlt');
  });

  await r.step('Backup erneut importieren mit Modus "Ersetzen" verdoppelt keine Daten', async () => {
    await gotoNav(page, 'settings');
    await page.waitForSelector('[data-testid="backup-import-open"]');
    await page.click('[data-testid="backup-import-open"]');
    await page.waitForSelector('[data-testid="backup-import-modal"]');
    await page.fill('[data-testid="backup-import-text"]', JSON.stringify(backup));
    await page.locator('[data-testid="backup-mode-replace"]').check();
    await page.click('[data-testid="backup-import-submit"]');
    await waitToast(page, 'Backup importiert: 2 Termine, 1 Notizen, 3 Markierungen (ersetzt).');
    await page.waitForFunction(() => !document.querySelector('[data-testid="backup-import-modal"]'));
    await clearToasts();
    await gotoNav(page, 'home');
    await page.waitForSelector(`[data-testid="home-cal-cell-${D1}"]`);
    assert(await statVal('home-stat-events') === '2' && await statVal('home-stat-notes') === '1' && await statVal('home-stat-marked') === '3', 'Replace-Import hat Daten verdoppelt');
    await shotS('e2e-23-bernd-mit-backup.png');
  });

  await r.step('Abmelden über Drawer mit Bestätigung', async () => {
    await openDrawer(page);
    await page.click('[data-testid="logout-btn"]');
    await page.waitForSelector('[data-testid="confirm-dialog"]');
    await confirmOk(page);
    await page.waitForSelector('[data-testid="login-identifier"]');
    await waitToast(page, 'Du wurdest abgemeldet.');
    await clearToasts();
  });

  await r.step('Anna erneut anmelden: eigene Daten und Einstellungen unverändert', async () => {
    await login(page, 'anna@example.de', 'Anna-Start!2026'); // Anmeldung per E-Mail
    await page.waitForSelector(`[data-testid="home-cal-cell-${D1}"]`);
    assert(await statVal('home-stat-events') === '2' && await statVal('home-stat-notes') === '1' && await statVal('home-stat-marked') === '3', 'Annas Daten nach erneutem Login verändert');
    assert(await page.evaluate(() => document.documentElement.getAttribute('data-theme')) === 'dark', 'Annas dunkles Design verloren');
    await clearToasts();
  });

  await r.step('Annas Daten sind nach erneutem Login unabhängig von Bernds Import (weiterhin 2/1/3)', async () => {
    const res = await rpc(page, 'calendar.range', { from: D1, to: D3 });
    assert(res.ok && res.data.events.length === 2 && res.data.notes.length === 1 && res.data.markings.length === 3, 'Annas Daten im Zeitraum falsch: ' + JSON.stringify(res.ok ? { e: res.data.events.length, n: res.data.notes.length, m: res.data.markings.length } : res));
  });


  r.section('V1.1 Features');
  await r.step('Startseite: Heute-Karte und klickbarer Mini-Kalender (read-only)', async () => {
    await gotoNav(page, 'home');
    await page.waitForSelector('[data-testid="home-today"]');
    assert(await count(page, '#content [data-edit]') === 0, 'Startseite enthält editierbare Elemente');
    assert(await count(page, '#content [data-add], #content [data-delete], #content [data-cell-date], #content input, #content textarea') === 0, 'Startseite enthält unerlaubte Formular/Editor-Elemente');
    const todayCell = page.locator('[data-goto-date="' + info.today + '"]').first();
    assert(await todayCell.count() > 0, 'Heute-Zelle im Mini-Kalender fehlt');
    await todayCell.click();
    await page.waitForSelector('[data-testid="day-view"]');
    await gotoNav(page, 'home');
    await page.waitForSelector('[data-testid="home-today"]');
  });

  await r.step('Termin: Dauerchips, Endzeit-Mitführung und Duplizieren', async () => {
    await gotoNav(page, 'calendar');
    await page.click('[data-testid="view-day"]');
    await page.waitForSelector('[data-testid="day-view"]');
    await page.click('[data-testid="fab-add"]');
    await page.waitForSelector('[data-testid="action-sheet"]');
    await page.click('[data-testid="fab-event"]');
    await page.waitForSelector('[data-testid="event-dialog"]');
    await page.fill('[data-testid="event-title"]', 'V11 Dauer');
    await page.fill('[data-testid="event-start"]', '09:00');
    await page.fill('[data-testid="event-end"]', '10:00');
    await page.fill('[data-testid="event-start"]', '10:00');
    assert(await page.inputValue('[data-testid="event-end"]') === '11:00', 'Endzeit wurde bei Startänderung nicht mitgeführt');
    assert(await page.locator('[data-testid="event-duration-chips"]').isVisible(), 'Dauerchips fehlen');
    await page.click('[data-testid="event-duration-30"]');
    assert(await page.inputValue('[data-testid="event-end"]') === '10:30', '30-Min-Chip setzt Endzeit nicht korrekt');
    await page.click('[data-testid="event-save"]');
    await waitToast(page, 'Termin gespeichert.');
    await page.waitForFunction(() => !document.querySelector('[data-testid="event-dialog"]'));
    await clearToasts();
    const v11Row = page.locator('[data-testid="day-view"] [data-testid="events-list"] [data-item="event"]', { hasText: 'V11 Dauer' }).first();
    await v11Row.waitFor({ state: 'visible', timeout: 10000 });
    await v11Row.locator('[data-edit="event"]').first().click();
    await page.waitForSelector('[data-testid="event-dialog"]');
    assert(await page.locator('[data-testid="event-duplicate"]').isVisible(), 'Duplizieren fehlt');
    await page.click('[data-testid="event-duplicate"]');
    await page.waitForSelector('[data-testid="event-dialog"]');
    assert(await page.inputValue('[data-testid="event-title"]') === 'V11 Dauer', 'Duplikat-Titel nicht übernommen');
    await page.fill('[data-testid="event-title"]', 'V11 Dauer Kopie');
    await page.click('[data-testid="event-save"]');
    await waitToast(page, 'Termin gespeichert.');
    await page.waitForFunction(() => !document.querySelector('[data-testid="event-dialog"]'));
    await clearToasts();
  });

  await r.step('Markierung: Schnellvorschläge', async () => {
    await page.click('[data-testid="fab-add"]');
    await page.waitForSelector('[data-testid="action-sheet"]');
    await page.click('[data-testid="fab-marking"]');
    await page.waitForSelector('[data-testid="marking-dialog"]');
    await page.waitForSelector('[data-testid="marking-presets"]');
    const presetCount = await count(page, '[data-testid="marking-presets"] .preset-chip');
    assert(presetCount >= 1, 'Keine Markierungsvorschläge angezeigt');
    await page.click('[data-testid="marking-presets"] .preset-chip:first-child');
    const label = await page.inputValue('[data-testid="marking-label"]');
    assert(label.length > 0, 'Preset hat Bezeichnung nicht übernommen');
    await page.click('[data-testid="marking-dialog"] [data-testid="marking-cancel"]');
    await page.waitForFunction(() => !document.querySelector('[data-testid="marking-dialog"]'));
  });

  await r.step('Suche: Filterchips und Treffer-Hervorhebung', async () => {
    await gotoNav(page, 'search');
    await page.waitForSelector('[data-testid="search-input"]');
    assert(await page.locator('[data-testid="search-filter-all"]').isVisible(), 'Filter Alle fehlt');
    assert(await page.locator('[data-testid="search-filter-events"]').isVisible(), 'Filter Termine fehlt');
    assert(await page.locator('[data-testid="search-filter-notes"]').isVisible(), 'Filter Notizen fehlt');
    assert(await page.locator('[data-testid="search-filter-markings"]').isVisible(), 'Filter Markierungen fehlt');
    await page.fill('[data-testid="search-input"]', 'V11');
    await page.waitForTimeout(400);
    await page.waitForSelector('[data-testid="search-results"] .search-result');
    assert(await count(page, 'mark.search-hit') >= 1, 'Treffer-Hervorhebung fehlt');
    await page.click('[data-testid="search-filter-events"]');
    await page.waitForTimeout(400);
    assert(await count(page, '[data-testid^="search-result-note-"]') === 0, 'Notiz-Treffer trotz Termin-Filter angezeigt');
  });

  await r.step('Einstellungen: ICS-Export und Kontodatei-Import-Dialog', async () => {
    await gotoNav(page, 'settings');
    await page.waitForSelector('[data-testid="ics-export"]');
    await page.click('[data-testid="ics-export"]');
    await page.waitForTimeout(500);
    await page.waitForSelector('[data-testid="settings-import-accounts"]');
    await page.click('[data-testid="settings-import-accounts"]');
    await page.waitForSelector('[data-testid="account-import-modal"]');
    await page.click('[data-testid="account-import-modal"] [data-testid="modal-close"]');
    await page.waitForFunction(() => !document.querySelector('[data-testid="account-import-modal"]'));
  });
  // ============================================================ Abschluss
  r.section('Ergebnis Phase 1');
  const failed = r.failures;
  console.log(`\n${r.results.length - failed} bestanden, ${failed} fehlgeschlagen`);
  if (errors.length) console.log('JS-Fehler:\n' + errors.join('\n')); else console.log('JS-Fehler: keine');
  fs.writeFileSync(stateOut, JSON.stringify({
    D1, D2, D3, nextTitle, curTitle, today: info.today,
    nextYear: info.next.year, backupEvents: backup ? backup.events.length : 0
  }, null, 2), 'utf8');
  await browser.close();
  process.exit(failed || errors.length ? 1 : 0);
})().catch(e => { console.error('E2E abgebrochen:', e); process.exit(1); });
