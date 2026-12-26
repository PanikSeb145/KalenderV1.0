/* KalenderV1.0 – E2E-Testhelfer (Playwright/Edge gegen DesktopServer) */
'use strict';
const fs = require('fs');
const path = require('path');

const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const MONTHS_SHORT = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
const WEEKDAYS_LONG = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const WEEKDAYS_MED = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];

const pad2 = n => (n < 10 ? '0' + n : '' + n);
const toIso = d => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());

function dateInfo() {
  const now = new Date();
  const today = toIso(now);
  const nextFirst = new Date(now.getFullYear(), now.getMonth() + 1, 1, 12);
  const cur = { year: now.getFullYear(), month: now.getMonth() + 1 };
  const next = { year: nextFirst.getFullYear(), month: nextFirst.getMonth() + 1 };
  const d = (day) => next.year + '-' + pad2(next.month) + '-' + pad2(day);
  const short = (iso) => { const p = iso.split('-').map(Number); return p[2] + '. ' + MONTHS_SHORT[p[1] - 1] + ' ' + p[0]; };
  return { now, today, cur, next, nextTitle: MONTHS[next.month - 1] + ' ' + next.year, curTitle: MONTHS[cur.month - 1] + ' ' + cur.year, nextShort: MONTHS_SHORT[next.month - 1], D1: d(12), D2: d(18), D3: d(23), short };
}

function dayCell(date) { return `[data-testid="day-cell-${date}"]`; }

/** Einzelner Testfall mit Screenshot bei Fehler. */
class Runner {
  constructor(page, shotsDir) {
    this.page = page;
    this.shotsDir = shotsDir || '';
    this.results = [];
    this.failures = 0;
    this.n = 0;
  }
  async step(name, fn) {
    this.n += 1;
    const t0 = Date.now();
    try {
      await fn();
      this.results.push({ name, ok: true });
      console.log(`  PASS  ${name} (${Date.now() - t0} ms)`);
    } catch (e) {
      this.failures += 1;
      this.results.push({ name, ok: false, error: e.message });
      console.log(`  FAIL  ${name}: ${e.message}`);
      if (this.shotsDir) {
        try { await this.page.screenshot({ path: path.join(this.shotsDir, `_fail-${String(this.n).padStart(2, '0')}.png`) }); } catch (e2) { /* egal */ }
      }
      // Aufräumen, damit ein Fehler nicht alle Folgetests durch offene Dialoge blockiert
      try {
        await this.page.evaluate(() => {
          if (window.K && K.ui && K.ui.closeAllModals) K.ui.closeAllModals();
          const scrim = document.getElementById('drawer-scrim');
          const d = document.getElementById('drawer');
          if (d && d.classList.contains('is-open') && scrim) scrim.click();
        });
        await this.page.waitForTimeout(150);
      } catch (e3) { /* egal */ }
    }
  }
  section(title) { console.log('\n== ' + title); }
}

async function shot(page, shotsDir, name) {
  if (!shotsDir) return;
  await page.waitForTimeout(320);
  fs.mkdirSync(shotsDir, { recursive: true });
  await page.screenshot({ path: path.join(shotsDir, name) });
}

async function rpc(page, action, payload) {
  return await page.evaluate(async ({ action, payload }) => {
    const r = await fetch('/rpc', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: action, payload: payload || {} }) });
    return await r.json();
  }, { action, payload: payload || {} });
}

async function text(page, sel) {
  const el = page.locator(sel).first();
  return (await el.innerText()).trim();
}
async function count(page, sel) { return await page.locator(sel).count(); }
async function visible(page, sel) { return await page.locator(sel).first().isVisible().catch(() => false); }

async function waitToast(page, substr) {
  await page.waitForFunction((s) => {
    const toasts = Array.from(document.querySelectorAll('[data-testid="toast"]'));
    return toasts.some(t => t.innerText.indexOf(s) >= 0);
  }, substr, { timeout: 10000 });
}

/** Wartet, bis alle Toasts verschwunden sind (verhindert Überlappung bei Screenshots). */
async function waitToastsGone(page) {
  await page.waitForFunction(() => document.querySelectorAll('#toast-root .toast').length === 0, null, { timeout: 8000 }).catch(() => {});
}

async function openDrawer(page) {
  await page.waitForSelector('[data-testid="drawer-toggle"]');
  await page.click('[data-testid="drawer-toggle"]');
  await page.waitForFunction(() => document.getElementById('drawer').classList.contains('is-open'));
  await page.waitForTimeout(300);
}
async function closeDrawer(page) {
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.getElementById('drawer').classList.contains('is-open'));
  await page.waitForTimeout(160);
}
async function gotoNav(page, tab) {
  await openDrawer(page);
  await page.click(`[data-testid="nav-${tab}"]`);
  await page.waitForFunction(() => !document.getElementById('drawer').classList.contains('is-open'));
  await page.waitForTimeout(320);
}

async function confirmOk(page) {
  await page.waitForSelector('[data-testid="confirm-ok"]');
  await page.click('[data-testid="confirm-ok"]');
  await page.waitForFunction(() => !document.querySelector('[data-testid="confirm-dialog"]'));
}

async function login(page, identifier, password, remember) {
  await page.waitForSelector('[data-testid="login-identifier"]');
  await page.fill('[data-testid="login-identifier"]', identifier);
  await page.fill('[data-testid="login-password"]', password);
  if (remember === false) await page.uncheck('[data-testid="login-remember"]');
  else await page.check('[data-testid="login-remember"]');
  await page.click('[data-testid="login-submit"]');
  await page.waitForSelector('[data-testid="home-hero"]', { timeout: 15000 });
  await page.waitForTimeout(250);
}

async function logoutViaDrawer(page) {
  await openDrawer(page);
  await page.click('[data-testid="logout-btn"]');
  await page.waitForSelector('[data-testid="confirm-ok"]');
  await confirmOk(page);
  await page.waitForSelector('[data-testid="login-identifier"]');
  await page.waitForTimeout(200);
}

async function openDaySheetByCell(page, date) {
  await page.click(dayCell(date));
  await page.waitForSelector('[data-testid="day-sheet"] [data-testid="day-content"]');
}

async function closeDaySheet(page) {
  await page.click('[data-testid="day-sheet-close"]');
  await page.waitForFunction(() => !document.querySelector('[data-testid="day-sheet"]'));
}

async function itemByText(page, itemSel, label) {
  const items = page.locator(itemSel);
  const n = await items.count();
  for (let i = 0; i < n; i++) {
    if ((await items.nth(i).innerText()).indexOf(label) >= 0) return items.nth(i);
  }
  return null;
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg || 'Assertion fehlgeschlagen');
}

module.exports = {
  MONTHS, MONTHS_SHORT, WEEKDAYS_LONG, WEEKDAYS_MED, pad2, toIso, dateInfo, dayCell, Runner, shot, rpc, text, count, visible,
  waitToast, waitToastsGone, openDrawer, closeDrawer, gotoNav, confirmOk, login, logoutViaDrawer, openDaySheetByCell, closeDaySheet, itemByText, assert
};
