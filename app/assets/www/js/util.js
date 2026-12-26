/* KalenderV1.0 – Datums-, Farb- und Formatierungshelfer (ES5, WebView-tauglich) */
(function () {
  'use strict';
  var K = window.K = window.K || {};

  var MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
  var MONTHS_SHORT = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
  var WEEKDAYS_LONG = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
  var WEEKDAYS_SHORT = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
  var WEEKDAYS_MIN = ['S', 'M', 'D', 'M', 'D', 'F', 'S'];

  function pad2(n) { return n < 10 ? '0' + n : '' + n; }

  function toIso(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }

  function parseIso(iso) {
    var p = String(iso || '').split('-');
    if (p.length !== 3) return new Date(NaN);
    var d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]), 12, 0, 0, 0);
    return d;
  }

  function todayIso() { return toIso(new Date()); }

  function addDays(iso, n) {
    var d = parseIso(iso);
    d.setDate(d.getDate() + n);
    return toIso(d);
  }

  function daysBetween(a, b) {
    var da = parseIso(a), db = parseIso(b);
    return Math.round((db.getTime() - da.getTime()) / 86400000);
  }

  function daysInMonth(year, month) { return new Date(year, month, 0).getDate(); }

  function firstOfMonth(iso) { var d = parseIso(iso); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-01'; }

  function addMonths(iso, n) {
    var d = parseIso(iso);
    var day = d.getDate();
    var target = new Date(d.getFullYear(), d.getMonth() + n, 1, 12);
    var max = daysInMonth(target.getFullYear(), target.getMonth() + 1);
    target.setDate(Math.min(day, max));
    return toIso(target);
  }

  // weekStart: 1 = Montag, 0 = Sonntag
  function startOfWeek(iso, weekStart) {
    var d = parseIso(iso);
    var wd = d.getDay(); // 0 = So .. 6 = Sa
    var ws = weekStart === 0 ? 0 : 1;
    var diff = (wd - ws + 7) % 7;
    return addDays(iso, -diff);
  }

  function weekdayOrder(weekStart) {
    var ws = weekStart === 0 ? 0 : 1;
    var out = [];
    for (var i = 0; i < 7; i++) out.push((ws + i) % 7);
    return out;
  }

  /** 42-Tage-Raster (6 Wochen) fuer die Monatsansicht. */
  function monthGrid(iso, weekStart) {
    var first = firstOfMonth(iso);
    var start = startOfWeek(first, weekStart);
    var out = [];
    for (var i = 0; i < 42; i++) out.push(addDays(start, i));
    return out;
  }

  function isoWeekNumber(iso) {
    var d = parseIso(iso);
    var target = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    var dayNr = (target.getDay() + 6) % 7;
    target.setDate(target.getDate() - dayNr + 3);
    var firstThursday = new Date(target.getFullYear(), 0, 4);
    var ftDay = (firstThursday.getDay() + 6) % 7;
    firstThursday.setDate(firstThursday.getDate() - ftDay + 3);
    return 1 + Math.round((target.getTime() - firstThursday.getTime()) / (7 * 86400000));
  }

  function monthName(monthIdx, short) { return (short ? MONTHS_SHORT : MONTHS)[monthIdx]; }

  function formatDayLong(iso) {
    var d = parseIso(iso);
    if (isNaN(d.getTime())) return '';
    return WEEKDAYS_LONG[d.getDay()] + ', ' + d.getDate() + '. ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear();
  }

  function formatDayMedium(iso) {
    var d = parseIso(iso);
    return WEEKDAYS_SHORT[d.getDay()] + ', ' + d.getDate() + '. ' + MONTHS_SHORT[d.getMonth()] + ' ' + d.getFullYear();
  }

  function formatDayShort(iso) {
    var d = parseIso(iso);
    return d.getDate() + '. ' + MONTHS_SHORT[d.getMonth()] + ' ' + d.getFullYear();
  }

  function formatMonthYear(iso) {
    var d = parseIso(iso);
    return MONTHS[d.getMonth()] + ' ' + d.getFullYear();
  }

  function dayNumber(iso) { return String(Number(String(iso || '').split('-')[2])); }

  function relativeDayLabel(iso, today) {
    var diff = daysBetween(today || todayIso(), iso);
    if (diff === 0) return 'Heute';
    if (diff === 1) return 'Morgen';
    if (diff === -1) return 'Gestern';
    var d = parseIso(iso);
    var t = parseIso(today || todayIso());
    if (d.getFullYear() === t.getFullYear()) return WEEKDAYS_SHORT[d.getDay()] + ', ' + d.getDate() + '. ' + MONTHS_SHORT[d.getMonth()];
    return formatDayShort(iso);
  }

  /** ISO-Zeitstempel (UTC) -> lokale Anzeige "24.12.2026, 14:05". */
  function formatTimestamp(iso) {
    if (!iso) return '–';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    return pad2(d.getDate()) + '.' + pad2(d.getMonth() + 1) + '.' + d.getFullYear() + ', ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  function formatTimeRange(ev) {
    if (ev.allDay) return 'Ganztägig';
    if (ev.startTime && ev.endTime) return ev.startTime + ' – ' + ev.endTime;
    return ev.startTime || '';
  }

  function reminderLabel(min) {
    var m = Number(min);
    if (m < 0) return 'Keine Erinnerung';
    if (m === 0) return 'Zum Termin';
    if (m === 60) return '1 Stunde vorher';
    return m + ' Minuten vorher';
  }

  function greeting(hour) {
    if (hour < 11) return 'Guten Morgen';
    if (hour < 18) return 'Hallo';
    return 'Guten Abend';
  }

  // ---------------------------------------------------------------- HTML / Farben

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function nl2br(s) { return esc(s).replace(/\n/g, '<br>'); }

  function isHexColor(c) { return /^#[0-9A-Fa-f]{6}$/.test(String(c || '')); }

  function normHex(c) { return isHexColor(c) ? String(c).toUpperCase() : ''; }

  function hexToRgb(hex) {
    var h = String(hex || '').replace('#', '');
    if (h.length !== 6) return [79, 107, 237];
    return [parseInt(h.substring(0, 2), 16), parseInt(h.substring(2, 4), 16), parseInt(h.substring(4, 6), 16)];
  }

  function colorInk(hex) {
    var c = hexToRgb(hex);
    // relative Helligkeit (wahrgenommener Kontrast)
    var lum = (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]);
    return lum > 150 ? '#141826' : '#FFFFFF';
  }

  function initials(name) {
    var parts = String(name || '?').trim().split(/\s+/);
    if (!parts[0]) return '?';
    if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
    return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
  }

  // ---------------------------------------------------------------- Speicher (beste effort)

  function storeGet(key, fallback) {
    try {
      var v = window.localStorage.getItem(key);
      return v == null ? fallback : v;
    } catch (e) { return fallback; }
  }
  function storeSet(key, value) {
    try { window.localStorage.setItem(key, String(value)); } catch (e) { /* egal */ }
  }
  function storeRemove(key) {
    try { window.localStorage.removeItem(key); } catch (e) { /* egal */ }
  }

  function debounce(fn, ms) {
    var t = null;
    return function () {
      var args = arguments, self = this;
      if (t) clearTimeout(t);
      t = setTimeout(function () { t = null; fn.apply(self, args); }, ms || 200);
    };
  }

  K.util = {
    MONTHS: MONTHS, MONTHS_SHORT: MONTHS_SHORT,
    WEEKDAYS_LONG: WEEKDAYS_LONG, WEEKDAYS_SHORT: WEEKDAYS_SHORT, WEEKDAYS_MIN: WEEKDAYS_MIN,
    pad2: pad2, toIso: toIso, parseIso: parseIso, todayIso: todayIso, addDays: addDays, daysBetween: daysBetween,
    daysInMonth: daysInMonth, firstOfMonth: firstOfMonth, addMonths: addMonths, startOfWeek: startOfWeek,
    weekdayOrder: weekdayOrder, monthGrid: monthGrid, isoWeekNumber: isoWeekNumber,
    monthName: monthName, formatDayLong: formatDayLong, formatDayMedium: formatDayMedium, formatDayShort: formatDayShort,
    formatMonthYear: formatMonthYear, dayNumber: dayNumber, relativeDayLabel: relativeDayLabel,
    formatTimestamp: formatTimestamp, formatTimeRange: formatTimeRange, reminderLabel: reminderLabel,
    greeting: greeting, esc: esc, nl2br: nl2br, isHexColor: isHexColor, normHex: normHex, hexToRgb: hexToRgb,
    colorInk: colorInk, initials: initials, storeGet: storeGet, storeSet: storeSet, storeRemove: storeRemove, debounce: debounce
  };
})();
