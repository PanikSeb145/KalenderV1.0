/* KalenderV1.0 – Kalenderansichten (Monat/Woche/Tag), Tagesdetails, Mehrfachauswahl, Suche */
(function () {
  'use strict';
  var K = window.K = window.K || {};
  var U = K.util, esc = U.esc;
  var calendar = K.calendar = K.calendar || {};

  var cal = { requestSeq: 0, key: '', data: null, view: 'month', anchor: '', sheet: null, boundContent: null };
  // Bindung pro #content-Element (renderShell() kann ein neues Element erzeugen).

  // ---------------------------------------------------------------- Helfer

  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }

  function groupByDate(items) {
    var out = {};
    for (var i = 0; i < (items || []).length; i++) {
      var it = items[i];
      if (!out[it.date]) out[it.date] = [];
      out[it.date].push(it);
    }
    return out;
  }

  function findItem(data, kind, id) {
    if (!data) return null;
    var list = kind === 'event' ? data.events : kind === 'note' ? data.notes : data.markings;
    id = Number(id);
    for (var i = 0; i < (list || []).length; i++) if (Number(list[i].id) === id) return list[i];
    return null;
  }

  function loadingHtml() {
    return '<div style="display:flex;justify-content:center;padding:40px 0"><span class="spinner" style="color:var(--accent);width:26px;height:26px"></span></div>';
  }

  function computeOverlaps(events) {
    var res = {};
    var timed = [];
    for (var i = 0; i < (events || []).length; i++) {
      var e = events[i];
      if (!e.allDay && e.startTime && e.endTime) timed.push(e);
    }
    for (var a = 0; a < timed.length; a++) {
      for (var b = a + 1; b < timed.length; b++) {
        var x = timed[a], y = timed[b];
        if (x.startTime < y.endTime && y.startTime < x.endTime) {
          if (!res[x.id]) res[x.id] = [];
          if (!res[y.id]) res[y.id] = [];
          res[x.id].push(y.title);
          res[y.id].push(x.title);
        }
      }
    }
    return res;
  }
  calendar.computeOverlaps = computeOverlaps;

  function shortTitle(t, max) {
    t = String(t || '');
    return t.length > (max || 30) ? t.substring(0, (max || 30) - 1) + '…' : t;
  }

  // ---------------------------------------------------------------- Tagesdetails (gemeinsam für Sheet & Tagesansicht)

  function actionButtons(kind, id) {
    return '<div class="item-actions">' +
      '<button type="button" class="icon-btn" data-edit="' + kind + '" data-id="' + id + '" data-testid="edit-' + kind + '-' + id + '" aria-label="Bearbeiten" title="Bearbeiten">' + K.icon('edit', 18) + '</button>' +
      '<button type="button" class="icon-btn danger" data-delete="' + kind + '" data-id="' + id + '" data-testid="delete-' + kind + '-' + id + '" aria-label="Löschen" title="Löschen">' + K.icon('trash', 18) + '</button>' +
      '</div>';
  }

  function dayBodyHtml(date, data) {
    var events = (data && data.events) || [];
    var notes = (data && data.notes) || [];
    var markings = (data && data.markings) || [];
    var overlaps = computeOverlaps(events);
    var html = '<div class="day-content" data-testid="day-content">';

    // ---- Termine
    html += '<section class="day-section" data-section="events">' +
      '<div class="section-head"><h3>' + K.icon('calendar-days', 18) + ' Termine <span class="count-badge" data-testid="events-count">' + events.length + '</span></h3>' +
      '<button type="button" class="icon-btn section-add" data-add="event" data-testid="add-event" aria-label="Termin hinzufügen" title="Termin hinzufügen">' + K.icon('plus', 22) + '</button></div>';
    if (!events.length) {
      html += K.ui.emptyHtml('calendar-days', 'Noch keine Termine', 'Trage Termine mit oder ohne Uhrzeit ein – auch mehrere zur gleichen Zeit.', true);
    } else {
      html += '<div class="day-items" data-testid="events-list">';
      for (var i = 0; i < events.length; i++) {
        var ev = events[i];
        var col = U.normHex(ev.color) || 'var(--accent)';
        var ov = overlaps[ev.id];
        html += '<article class="card item-card" data-item="event" data-id="' + ev.id + '" data-testid="item-event-' + ev.id + '">' +
          '<span class="color-bar" style="--bar-color:' + col + '"></span>' +
          '<button type="button" class="item-main" data-edit="event" data-id="' + ev.id + '" aria-label="Termin bearbeiten">' +
            '<div class="item-title">' + esc(ev.title) + '</div>' +
            '<div class="item-meta">' + K.icon('clock', 13) + '<span>' + (ev.allDay ? 'Ganztägig' : esc(ev.startTime + ' – ' + ev.endTime)) + '</span>' +
              (Number(ev.reminder) >= 0 ? '<span class="meta-reminder">' + K.icon('bell', 12) + '<span>' + esc(U.reminderLabel(ev.reminder)) + '</span></span>' : '') +
            '</div>' +
            (ev.note ? '<div class="item-note">' + esc(ev.note) + '</div>' : '') +
            (ov && ov.length ? '<div class="overlap-chip" data-testid="overlap-' + ev.id + '">' + K.icon('alert', 13) + '<span>Überschneidet sich mit: ' + esc(ov.map(function (t) { return '„' + shortTitle(t, 28) + '“'; }).join(', ')) + '</span></div>' : '') +
          '</button>' +
          actionButtons('event', ev.id) +
          '</article>';
      }
      html += '</div>';
    }
    html += '</section>';

    // ---- Notizen
    html += '<section class="day-section" data-section="notes">' +
      '<div class="section-head"><h3>' + K.icon('note', 18) + ' Notizen <span class="count-badge" data-testid="notes-count">' + notes.length + '</span></h3>' +
      '<button type="button" class="icon-btn section-add" data-add="note" data-testid="add-note" aria-label="Notiz hinzufügen" title="Notiz hinzufügen">' + K.icon('plus', 22) + '</button></div>';
    if (!notes.length) {
      html += K.ui.emptyHtml('note', 'Noch keine Notizen', 'Halte Gedanken, Listen oder Aufgaben für diesen Tag fest.', true);
    } else {
      html += '<div class="day-items" data-testid="notes-list">';
      for (var n = 0; n < notes.length; n++) {
        var nt = notes[n];
        html += '<article class="card item-card" data-item="note" data-id="' + nt.id + '" data-testid="item-note-' + nt.id + '">' +
          '<span class="color-bar" style="--bar-color:var(--note)"></span>' +
          '<button type="button" class="item-main" data-edit="note" data-id="' + nt.id + '" aria-label="Notiz bearbeiten">' +
            (nt.title ? '<div class="note-title">' + esc(nt.title) + '</div>' : '') +
            '<div class="note-content">' + esc(nt.content) + '</div>' +
            '<div class="note-times"><span>' + K.icon('clock', 11) + ' Erstellt: ' + esc(U.formatTimestamp(nt.createdAt)) + '</span>' +
              (nt.updatedAt !== nt.createdAt ? '<span>Geändert: ' + esc(U.formatTimestamp(nt.updatedAt)) + '</span>' : '') + '</div>' +
          '</button>' +
          actionButtons('note', nt.id) +
          '</article>';
      }
      html += '</div>';
    }
    html += '</section>';

    // ---- Markierungen
    html += '<section class="day-section" data-section="markings">' +
      '<div class="section-head"><h3>' + K.icon('tag', 18) + ' Markierungen <span class="count-badge" data-testid="markings-count">' + markings.length + '</span></h3>' +
      '<button type="button" class="icon-btn section-add" data-add="marking" data-testid="add-marking" aria-label="Markierung hinzufügen" title="Markierung hinzufügen">' + K.icon('plus', 22) + '</button></div>';
    if (!markings.length) {
      html += K.ui.emptyHtml('tag', 'Noch keine Markierungen', 'Hebe diesen Tag mit einer Farbe und Bezeichnung hervor – z. B. Urlaub oder Klausur.', true);
    } else {
      html += '<div class="day-items" data-testid="markings-list">';
      for (var m = 0; m < markings.length; m++) {
        var mk = markings[m];
        var mcol = U.normHex(mk.color) || '#4F6BED';
        html += '<article class="card item-card mark-item" data-item="marking" data-id="' + mk.id + '" data-testid="item-marking-' + mk.id + '">' +
          '<span class="color-bar" style="--bar-color:' + mcol + '"></span>' +
          '<button type="button" class="item-main" data-edit="marking" data-id="' + mk.id + '" aria-label="Markierung bearbeiten">' +
            '<span class="mark-label">' + esc(mk.label) + '</span>' +
          '</button>' +
          actionButtons('marking', mk.id) +
          '</article>';
      }
      html += '</div>';
    }
    html += '</section>';
    html += '<div class="cal-legend" style="margin-top:18px"><span class="legend-item">' + K.icon('info', 13) + ' Änderungen werden sofort lokal gespeichert</span></div>';
    html += '</div>';
    return html;
  }
  calendar.dayBodyHtml = dayBodyHtml;

  // ---------------------------------------------------------------- Monatsansicht

  function monthBodyHtml(anchor, data) {
    var ws = K.state.settings.weekStart;
    var today = U.todayIso();
    var grid = U.monthGrid(anchor, ws);
    var ym = anchor.substring(0, 7);
    var evBy = groupByDate(data.events), mkBy = groupByDate(data.markings), ntBy = groupByDate(data.notes);
    var order = U.weekdayOrder(ws);
    var html = '<div class="card month-card" data-testid="month-view">';
    html += '<div class="cal-weekdays">';
    for (var w = 0; w < order.length; w++) {
      var dow = order[w];
      html += '<div class="cal-weekday' + (dow === 0 || dow === 6 ? ' is-weekend' : '') + '">' + esc(U.WEEKDAYS_SHORT[dow]) + '</div>';
    }
    html += '</div><div class="cal-grid" data-testid="month-grid">';
    for (var i = 0; i < grid.length; i++) {
      var date = grid[i];
      var evs = evBy[date] || [], mks = mkBy[date] || [], nts = ntBy[date] || [];
      var selected = !!K.state.selected[date];
      var cls = 'cell';
      if (date.substring(0, 7) !== ym) cls += ' is-other';
      if (date === today) cls += ' is-today';
      if (date < today) cls += ' is-past';
      if (selected) cls += ' is-selected';
      var aria = U.formatDayLong(date) + ': ' + plural(evs.length, 'Termin', 'Termine') + ', ' + plural(nts.length, 'Notiz', 'Notizen') + ', ' + plural(mks.length, 'Markierung', 'Markierungen');
      html += '<button type="button" class="' + cls + '" data-cell-date="' + date + '" data-testid="day-cell-' + date + '" aria-label="' + esc(aria) + '" aria-pressed="' + (selected ? 'true' : 'false') + '">';
      if (selected) html += '<span class="cell-check">' + K.icon('check', 11, 3) + '</span>';
      html += '<span class="cell-num">' + U.dayNumber(date) + '</span>';
      html += '<span class="cell-bars">';
      for (var b = 0; b < evs.length && b < 2; b++) {
        html += '<span class="cell-bar" style="background:' + (U.normHex(evs[b].color) || 'var(--accent)') + '"></span>';
      }
      html += '</span>';
      var hasDots = mks.length > 0 || nts.length > 0 || evs.length > 2;
      if (hasDots) {
        html += '<span class="cell-dots">';
        for (var d = 0; d < mks.length && d < 3; d++) {
          html += '<span class="cell-dot" style="background:' + (U.normHex(mks[d].color) || '#4F6BED') + '"></span>';
        }
        if (nts.length > 0) html += '<span class="cell-note"></span>';
        if (evs.length > 2) html += '<span class="cell-more">+' + (evs.length - 2) + '</span>';
        html += '</span>';
      }
      html += '</button>';
    }
    html += '</div></div>';
    html += '<div class="cal-legend">' +
      '<span class="legend-item"><span class="legend-bar"></span> Termine</span>' +
      '<span class="legend-item"><span class="legend-dot"></span> Markierungen</span>' +
      '<span class="legend-item"><span class="legend-note"></span> Notizen</span>' +
      '<span class="legend-item"><span class="legend-past"></span> Vergangene Tage</span>' +
      '</div>';
    html += '<div class="month-hint">' + K.icon(K.state.selectionMode ? 'check-square' : 'info', 14) + '<span>' +
      (K.state.selectionMode ? 'Mehrfachauswahl aktiv: Tippe Tage an, um sie aus- oder abzuwählen.' : 'Tippe auf einen Tag, um Termine, Notizen & Markierungen zu sehen und zu bearbeiten.') + '</span></div>';
    return html;
  }

  // ---------------------------------------------------------------- Wochenansicht

  function weekBodyHtml(anchor, data) {
    var ws = K.state.settings.weekStart;
    var start = U.startOfWeek(anchor, ws);
    var today = U.todayIso();
    var evBy = groupByDate(data.events), mkBy = groupByDate(data.markings), ntBy = groupByDate(data.notes);
    var html = '<div class="week-list" data-testid="week-view">';
    for (var i = 0; i < 7; i++) {
      var date = U.addDays(start, i);
      var dt = U.parseIso(date);
      var selected = !!K.state.selected[date];
      var isToday = date === today;
      var evs = evBy[date] || [], mks = mkBy[date] || [], nts = ntBy[date] || [];
      html += '<article class="card week-card' + (isToday ? ' is-today' : '') + (selected ? ' is-selected' : '') + '" data-week-card="' + date + '" data-testid="week-day-' + date + '">';
      html += '<button type="button" class="week-card-head" data-week-day="' + date + '" aria-pressed="' + (selected ? 'true' : 'false') + '" aria-label="' + esc(U.formatDayLong(date) + ': ' + plural(evs.length, 'Termin', 'Termine') + ', ' + plural(nts.length, 'Notiz', 'Notizen') + ', ' + plural(mks.length, 'Markierung', 'Markierungen')) + '">';
      if (K.state.selectionMode) html += '<span class="week-check' + (selected ? ' is-on' : '') + '">' + K.icon(selected ? 'check' : 'square', 18) + '</span>';
      html += '<span class="week-dayname' + (isToday ? ' is-today' : '') + '">' + esc(U.WEEKDAYS_LONG[dt.getDay()]) + '</span>';
      if (isToday) html += '<span class="badge badge-accent">Heute</span>';
      html += '<span class="week-date">' + dt.getDate() + '. ' + esc(U.MONTHS_SHORT[dt.getMonth()]) + '</span>';
      html += '<span class="chev">' + K.icon(K.state.selectionMode ? (selected ? 'check-square' : 'square') : 'chevron-right', 19) + '</span>';
      html += '</button>';

      var hasAny = evs.length || mks.length || nts.length;
      if (hasAny) {
        html += '<div class="week-body">';
        for (var e = 0; e < evs.length; e++) {
          var ev = evs[e];
          html += '<div class="week-row">' +
            '<span class="week-time">' + (ev.allDay ? 'Ganztägig' : esc(ev.startTime + ' – ' + ev.endTime)) + '</span>' +
            '<span class="color-bar" style="--bar-color:' + (U.normHex(ev.color) || 'var(--accent)') + '"></span>' +
            '<span class="week-rtitle">' + esc(ev.title) + '</span>' +
            (ev.note ? '<span class="muted" title="' + esc(ev.note) + '" style="color:var(--muted)">' + K.icon('note', 13) + '</span>' : '') +
            '</div>';
        }
        if (mks.length) html += '<div class="week-marks">' + K.marksChipsHtml(mks) + '</div>';
        if (nts.length) {
          var firstTitle = nts[0].title ? ': ' + nts[0].title : '';
          html += '<div class="week-note"><span class="note-dot"></span><span>' + plural(nts.length, 'Notiz', 'Notizen') + esc(firstTitle) + '</span></div>';
        }
        html += '</div>';
      } else {
        html += '<div class="week-empty">Keine Einträge' + (K.state.selectionMode ? '' : ' – tippe, um etwas hinzuzufügen') + '</div>';
      }
      html += '</article>';
    }
    html += '</div>';
    if (!K.state.selectionMode) {
      html += '<div class="month-hint">' + K.icon('info', 14) + '<span>Tippe auf einen Tag, um seine Details zu öffnen.</span></div>';
    }
    return html;
  }

  // ---------------------------------------------------------------- Kopfzeile / Rahmen

  function weekRangeLabel(from, to) {
    var a = U.parseIso(from), b = U.parseIso(to);
    if (a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear()) {
      return a.getDate() + '.–' + b.getDate() + '. ' + U.MONTHS_SHORT[a.getMonth()] + ' ' + a.getFullYear();
    }
    if (a.getFullYear() === b.getFullYear()) {
      return a.getDate() + '. ' + U.MONTHS_SHORT[a.getMonth()] + ' – ' + b.getDate() + '. ' + U.MONTHS_SHORT[b.getMonth()] + ' ' + a.getFullYear();
    }
    return a.getDate() + '. ' + U.MONTHS_SHORT[a.getMonth()] + ' ' + a.getFullYear() + ' – ' + b.getDate() + '. ' + U.MONTHS_SHORT[b.getMonth()] + ' ' + b.getFullYear();
  }

  function titleTexts(view, anchor, data) {
    var ws = K.state.settings.weekStart;
    var main, sub = '';
    if (view === 'month') {
      main = U.formatMonthYear(anchor);
      if (data) sub = plural(data.events.length, 'Termin', 'Termine') + ' · ' + plural(data.notes.length, 'Notiz', 'Notizen') + ' · ' + plural(data.markings.length, 'Markierung', 'Markierungen');
      else sub = 'Monatsansicht';
    } else if (view === 'week') {
      var from = U.startOfWeek(anchor, ws), to = U.addDays(from, 6);
      main = 'KW ' + U.isoWeekNumber(from) + ' · ' + weekRangeLabel(from, to);
      if (data) sub = plural(data.events.length, 'Termin', 'Termine') + ' · ' + plural(data.notes.length, 'Notiz', 'Notizen') + ' · ' + plural(data.markings.length, 'Markierung', 'Markierungen');
      else sub = 'Wochenansicht';
    } else {
      main = U.formatDayMedium(anchor);
      if (data) sub = U.relativeDayLabel(anchor) + ' · ' + plural(data.events.length, 'Termin', 'Termine') + ' · ' + plural(data.notes.length, 'Notiz', 'Notizen') + ' · ' + plural(data.markings.length, 'Markierung', 'Markierungen');
      else sub = 'Tagesansicht';
    }
    return { main: main, sub: sub };
  }

  function updateTitle() {
    var mainEl = document.getElementById('cal-title-main');
    var subEl = document.getElementById('cal-title-sub');
    if (!mainEl) return;
    var t = titleTexts(stateView(), stateAnchor(), currentData());
    mainEl.textContent = t.main;
    subEl.textContent = t.sub;
  }

  function stateView() { return K.state.view; }
  function stateAnchor() { return K.state.anchor; }
  function currentData() {
    if (K.state.view === 'day') return (cal.key === 'day|' + K.state.anchor) ? cal.data : null;
    return cal.data;
  }

  function viewFromState() { return ({ month: 1, week: 1, day: 1 })[K.state.view] ? K.state.view : 'month'; }
  function anchorFromState() { return /^\d{4}-\d{2}-\d{2}$/.test(K.state.anchor) ? K.state.anchor : U.todayIso(); }

  // ---------------------------------------------------------------- Rahmen rendern

  calendar.render = function (content) {
    cal.boundContent = content;
    bindContent(content);
    var state = K.state;
    var view = viewFromState();
    state.view = view;
    var anchor = anchorFromState();
    state.anchor = anchor;
    content.classList.add('cal-content');
    var t = titleTexts(view, anchor, null);

    content.innerHTML = '<div class="content-inner" id="cal-frame">' +
      K.ui.segHtml([
        { value: 'month', label: 'Monat', icon: 'calendar' },
        { value: 'week', label: 'Woche', icon: 'list' },
        { value: 'day', label: 'Tag', icon: 'clock' }
      ], view, 'view') +
      '<div class="cal-toolbar">' +
        '<button type="button" class="icon-btn" id="cal-prev" aria-label="Zurück" data-testid="cal-prev">' + K.icon('chevron-left', 24) + '</button>' +
        '<button type="button" class="cal-title-btn" id="cal-title-btn" data-testid="cal-title" aria-label="Monat auswählen">' +
          '<span class="cal-title-main"><span id="cal-title-main">' + esc(t.main) + '</span>' + K.icon('chevron-down', 16) + '</span>' +
          '<span class="cal-title-sub" id="cal-title-sub">' + esc(t.sub) + '</span>' +
        '</button>' +
        '<button type="button" class="today-btn" id="cal-today" data-testid="cal-today" title="Zu heute springen">Heute</button>' +
        '<button type="button" class="icon-btn" id="cal-next" aria-label="Weiter" data-testid="cal-next">' + K.icon('chevron-right', 24) + '</button>' +
      '</div>' +
      (state.selectionMode ? '<div class="multi-banner" data-testid="multi-banner">' + K.icon('check-square', 18) + '<span><b>Mehrfachauswahl:</b> Tippe mehrere Tage an und markiere sie danach gemeinsam mit einer Bezeichnung und Farbe.</span></div>' : '') +
      '<div id="cal-body">' + loadingHtml() + '</div>' +
      '</div>';

    // Ansicht wechseln
    K.ui.bindSeg(content.querySelector('#cal-frame .seg'), function (value) {
      if (value === state.view) return;
      K.setView(value, state.anchor);
    });
    // Navigation
    content.querySelector('#cal-prev').addEventListener('click', function () { navigate(-1); });
    content.querySelector('#cal-next').addEventListener('click', function () { navigate(1); });
    content.querySelector('#cal-today').addEventListener('click', function () {
      if (state.anchor === U.todayIso()) { load(); return; }
      K.setView(state.view, U.todayIso());
    });
    content.querySelector('#cal-title-btn').addEventListener('click', function () {
      K.dialogs.openJumpDialog(state.anchor);
    });

    renderFab();
    updateSelbar();
    load();
  };

  function navigate(dir) {
    var s = K.state;
    var next = s.anchor;
    if (s.view === 'month') {
      var d = U.parseIso(s.anchor);
      var ny = d.getFullYear(), nm = d.getMonth() + dir;
      var first = new Date(ny, nm, 1, 12);
      next = first.getFullYear() + '-' + U.pad2(first.getMonth() + 1) + '-01';
    } else if (s.view === 'week') {
      next = U.addDays(s.anchor, 7 * dir);
    } else {
      next = U.addDays(s.anchor, dir);
    }
    K.setView(s.view, next);
  }

  function renderFab() {
    var fab = document.getElementById('fab-root');
    if (!fab) return;
    fab.innerHTML = '<button type="button" class="fab" id="cal-fab" data-testid="fab-add" aria-label="Neuen Eintrag hinzufügen">' + K.icon('plus', 22) + '<span>Eintrag</span></button>';
    fab.querySelector('#cal-fab').addEventListener('click', function () {
      K.dialogs.openQuickAdd(defaultFabDate());
    });
  }

  function defaultFabDate() {
    var s = K.state, today = U.todayIso(), ws = s.settings.weekStart;
    if (s.view === 'day') return s.anchor;
    var from, to;
    if (s.view === 'week') { from = U.startOfWeek(s.anchor, ws); to = U.addDays(from, 6); }
    else { var g = U.monthGrid(s.anchor, ws); from = g[0]; to = g[g.length - 1]; }
    if (s.view === 'month') {
      var a = String(s.anchor || '').slice(0, 7);
      var t = String(today).slice(0, 7);
      if (a !== t) return s.anchor;
    }
    if (today >= from && today <= to) return today;
    return s.anchor;
  }

  // ---------------------------------------------------------------- Daten laden & zeichnen

  function dataRequest(view, anchor) {
    var ws = K.state.settings.weekStart;
    if (view === 'day') {
      return { key: 'day|' + anchor, action: 'day.get', payload: { date: anchor } };
    }
    var from, to;
    if (view === 'week') { from = U.startOfWeek(anchor, ws); to = U.addDays(from, 6); }
    else { var g = U.monthGrid(anchor, ws); from = g[0]; to = g[g.length - 1]; }
    return { key: 'range|' + from + '|' + to, action: 'calendar.range', payload: { from: from, to: to } };
  }

  function load() {
    var s = K.state;
    var view = viewFromState(), anchor = anchorFromState();
    s.view = view; s.anchor = anchor;
    var req = dataRequest(view, anchor);
    var seq = ++cal.requestSeq;
    if (cal.key === req.key && cal.data) {
      cal.view = view; cal.anchor = anchor;
      paintBody();
      return;
    }
    var bodyEl = document.getElementById('cal-body');
    if (bodyEl) bodyEl.innerHTML = loadingHtml();
    K.rpc(req.action, req.payload).then(function (data) {
      if (seq !== cal.requestSeq) return;
      cal.key = req.key; cal.data = data; cal.view = view; cal.anchor = anchor;
      paintBody();
    }, function (e) {
      if (seq !== cal.requestSeq) return;
      if (K.isAuthError(e)) return;
      var b = document.getElementById('cal-body');
      if (!b) return;
      b.innerHTML = K.errorBoxHtml(K.errMsg(e), 'cal-retry');
      var r = document.getElementById('cal-retry');
      if (r) r.addEventListener('click', function () { cal.key = ''; load(); });
    });
  }

  function paintBody() {
    var bodyEl = document.getElementById('cal-body');
    if (!bodyEl) return;
    var view = cal.view, anchor = cal.anchor, data = cal.data;
    if (view === 'month') bodyEl.innerHTML = monthBodyHtml(anchor, data);
    else if (view === 'week') bodyEl.innerHTML = weekBodyHtml(anchor, data);
    else bodyEl.innerHTML = '<div class="content-inner" data-testid="day-view" style="padding-top:4px">' + dayBodyHtml(anchor, data) + '</div>';
    updateTitle();
  }

  /** Nach Änderungen (CRUD): Hauptansicht und ggf. offenes Tages-Sheet aktualisieren. */
  calendar.changed = function () {
    cal.key = '';
    if (K.state.tab === 'calendar' && cal.boundContent && document.getElementById('cal-frame')) {
      cal.requestSeq++;
      load();
    }
    if (cal.sheet && !cal.sheet.closed) loadSheet();
    if (K.syncReminders) K.syncReminders();
  };
  calendar.refresh = function () { cal.key = ''; if (K.state.tab === 'calendar') { cal.requestSeq++; load(); } };

  // ---------------------------------------------------------------- Auswahl & Mehrfachauswahl

  function toggleSelected(date) {
    var sel = K.state.selected;
    if (sel[date]) delete sel[date];
    else {
      if (Object.keys(sel).length >= 200) { K.ui.toast('Maximal 200 Tage auf einmal.', 'error'); return; }
      sel[date] = true;
    }
    paintBody();
    updateSelbar();
  }

  function updateSelbar() {
    var root = document.getElementById('selbar-root');
    if (!root) return;
    var state = K.state;
    if (!state.selectionMode || state.tab !== 'calendar') { root.innerHTML = ''; return; }
    var dates = Object.keys(state.selected).sort();
    var n = dates.length;
    var preview = dates.map(function (d) { return U.formatDayShort(d); }).join(', ');
    if (preview.length > 46) preview = preview.substring(0, 44) + '…';
    root.innerHTML = '<div class="selbar" data-testid="selbar">' +
      '<div class="selbar-info"><div class="selbar-count" data-testid="selbar-count">' + plural(n, 'Tag', 'Tage') + ' ausgewählt</div>' +
      '<div class="selbar-sub" data-testid="selbar-dates">' + (n ? esc(preview) : 'Tippe Tage im Kalender an') + '</div></div>' +
      '<button type="button" class="btn btn-secondary btn-sm" id="sel-cancel" data-testid="selbar-cancel">Abbrechen</button>' +
      '<button type="button" class="btn btn-primary btn-sm" id="sel-mark" data-testid="selbar-mark"' + (n ? '' : ' disabled') + '>' + K.icon('tag', 16) + ' Markieren</button>' +
      '</div>';
    root.querySelector('#sel-cancel').addEventListener('click', cancelSelectionMode);
    root.querySelector('#sel-mark').addEventListener('click', function () {
      if (!dates.length) return;
      K.dialogs.openMarkingDialog({ dates: dates, onSaved: finishMultiMarking, onDeleted: finishMultiMarking });
    });
  }

  function cancelSelectionMode() {
    K.state.selectionMode = false;
    K.state.selected = {};
    K.renderTopbar();
    K.renderTab();
  }

  function finishMultiMarking() {
    K.state.selectionMode = false;
    K.state.selected = {};
    cal.key = '';
    K.renderTopbar();
    K.renderTab();
    if (K.syncReminders) K.syncReminders();
  }

  calendar.toggleSelectionMode = function (force) {
    var state = K.state;
    if (state.view === 'day') {
      K.ui.toast('Die Mehrfachauswahl ist in der Monats- und Wochenansicht verfügbar.', 'info');
      return;
    }
    state.selectionMode = (typeof force === 'boolean') ? force : !state.selectionMode;
    state.selected = {};
    K.renderTopbar();
    K.renderTab();
  };

  // ---------------------------------------------------------------- Tages-Sheet

  function updateSheetSub(sh) {
    if (!sh || !sh.data) return;
    var sub = sh.modal.layer.querySelector('.sheet-sub');
    if (sub) sub.textContent = U.relativeDayLabel(sh.date) + ' · ' + plural(sh.data.events.length, 'Termin', 'Termine') + ' · ' + plural(sh.data.notes.length, 'Notiz', 'Notizen') + ' · ' + plural(sh.data.markings.length, 'Markierung', 'Markierungen');
  }

  function loadSheet() {
    var sh = cal.sheet;
    if (!sh || sh.closed) return;
    var seq = ++sh.seq;
    K.rpc('day.get', { date: sh.date }).then(function (data) {
      if (!cal.sheet || cal.sheet !== sh || seq !== sh.seq || sh.closed) return;
      sh.data = data;
      sh.modal.body.innerHTML = dayBodyHtml(sh.date, data);
      updateSheetSub(sh);
    }, function (e) {
      if (!cal.sheet || cal.sheet !== sh || sh.closed) return;
      if (K.isAuthError(e)) { sh.modal.close(); return; }
      sh.modal.body.innerHTML = '<div class="alert alert-danger">' + K.icon('alert-circle', 18) + '<span>' + esc(K.errMsg(e)) + '</span></div>';
    });
  }

  function openDaySheet(date) {
    var sh = null;
    var modal = K.ui.modal({
      title: U.formatDayLong(date),
      sub: 'Lade Tagesdetails …',
      icon: 'calendar-days',
      testid: 'day-sheet',
      dismissible: true,
      body: '<div style="padding:24px;text-align:center"><span class="spinner"></span></div>',
      footer: '<button type="button" class="btn btn-secondary" data-role="close" data-testid="day-sheet-close">Schließen</button>',
      onClose: function () {
        if (sh) sh.closed = true;
        if (cal.sheet === sh) cal.sheet = null;
      }
    });
    sh = { modal: modal, date: date, data: null, seq: 0, closed: false };
    cal.sheet = sh;
    modal.layer.addEventListener('click', function (ev) {
      var t = ev.target;
      while (t && t !== modal.layer) {
        if (t.getAttribute) {
          var add = t.getAttribute('data-add');
          if (add) { openDayAdd(add, date); return; }
          var ed = t.getAttribute('data-edit');
          if (ed) {
            var item = findItem(sh.data, ed, t.getAttribute('data-id'));
            if (item) openDayEdit(ed, item);
            return;
          }
          var del = t.getAttribute('data-delete');
          if (del) { quickDelete(del, findItem(sh.data, del, t.getAttribute('data-id'))); return; }
        }
        t = t.parentNode;
      }
    });
    var origClose = modal.close;
    modal.close = function (r) {
      sh.closed = true;
      if (cal.sheet === sh) cal.sheet = null;
      origClose(r);
    };
    loadSheet();
    return modal;
  }

  function openDayAdd(kind, date) {
    if (kind === 'event') K.dialogs.openEventDialog({ date: date });
    else if (kind === 'note') K.dialogs.openNoteDialog({ date: date });
    else if (kind === 'marking') K.dialogs.openMarkingDialog({ date: date });
  }

  function openDayEdit(kind, item) {
    if (!item) return;
    if (kind === 'event') K.dialogs.openEventDialog({ event: item });
    else if (kind === 'note') K.dialogs.openNoteDialog({ note: item });
    else if (kind === 'marking') K.dialogs.openMarkingDialog({ marking: item });
  }

  function quickDelete(kind, item) {
    if (!item) return;
    var label = kind === 'event' ? 'Termin' : kind === 'note' ? 'Notiz' : 'Markierung';
    var name = kind === 'marking' ? item.label : kind === 'note' ? (item.title || 'ohne Titel') : item.title;
    K.dialogs.confirmDelete(label + ' löschen?', 'Die ' + (kind === 'note' ? '' : 'der ') + label + ' „' + name + '“ wird dauerhaft gelöscht.').then(function (ok) {
      if (!ok) return;
      K.rpc(kind + '.delete', { id: item.id }).then(function () {
        K.ui.toast(label + ' gelöscht.', 'success');
        calendar.changed();
      }, function (e) { K.ui.toast(K.errMsg(e), 'error'); });
    });
  }

  // ---------------------------------------------------------------- Klicks im Inhalt (Delegation)

  function bindContent(content) {
    if (!content || content.__calBound) return;
    content.__calBound = true;
    content.addEventListener('click', function (ev) {
      var t = ev.target;
      while (t && t !== content) {
        if (t.getAttribute) {
          var cell = t.getAttribute('data-cell-date');
          if (cell) { onDayTap(cell); return; }
          var wk = t.getAttribute('data-week-day');
          if (wk) { onDayTap(wk); return; }
          var sr = t.getAttribute('data-search-date');
          if (sr) { K.goToDate(sr, 'day'); return; }
          var add = t.getAttribute('data-add');
          if (add) { openDayAdd(add, K.state.anchor); return; }
          var ed = t.getAttribute('data-edit');
          if (ed) {
            if (K.state.tab === 'calendar' && K.state.view === 'day') {
              var editId = t.getAttribute('data-id');
              var editItem = findItem(cal.data, ed, editId);
              if (editItem) { openDayEdit(ed, editItem); return; }
              // Fallback bei Reload-Race: Tagesdaten frisch laden und dann öffnen.
              K.rpc('day.get', { date: K.state.anchor }).then(function (fresh) {
                if (fresh) { cal.data = fresh; cal.key = 'day|' + K.state.anchor; }
                openDayEdit(ed, findItem(fresh, ed, editId));
              }, function () {});
              return;
            }
          }
          var del = t.getAttribute('data-delete');
          if (del) {
            if (K.state.tab === 'calendar' && K.state.view === 'day') {
              var delId = t.getAttribute('data-id');
              var delItem = findItem(cal.data, del, delId);
              if (delItem) { quickDelete(del, delItem); return; }
              K.rpc('day.get', { date: K.state.anchor }).then(function (fresh) {
                if (fresh) { cal.data = fresh; cal.key = 'day|' + K.state.anchor; }
                quickDelete(del, findItem(fresh, del, delId));
              }, function () {});
              return;
            }
          }
        }
        t = t.parentNode;
      }
    });
  }

  function onDayTap(date) {
    if (K.state.selectionMode) toggleSelected(date);
    else openDaySheet(date);
  }

  // ---------------------------------------------------------------- Mini-Monat für die Startseite (nur lesen)

  calendar.miniMonthHtml = function (nextMonth, weekStart, today) {
    var ws = weekStart === 0 ? 0 : 1;
    var ym = nextMonth.year + '-' + U.pad2(nextMonth.month);
    var first = ym + '-01';
    var grid = U.monthGrid(first, ws);
    var offset = U.daysBetween(grid[0], first);
    var dim = new Date(nextMonth.year, nextMonth.month, 0).getDate();
    var weeks = Math.ceil((offset + dim) / 7);
    var cells = grid.slice(0, weeks * 7);
    var evBy = groupByDate(nextMonth.events), mkBy = groupByDate(nextMonth.markings), ntBy = groupByDate(nextMonth.notes || []);
    var order = U.weekdayOrder(ws);
    var html = '<div class="month-card mini-cal" data-testid="home-mini-cal">';
    html += '<div class="cal-weekdays">';
    for (var w = 0; w < order.length; w++) {
      var dow = order[w];
      html += '<div class="cal-weekday' + (dow === 0 || dow === 6 ? ' is-weekend' : '') + '">' + esc(U.WEEKDAYS_MIN[dow]) + '</div>';
    }
    html += '</div><div class="cal-grid">';
    for (var i = 0; i < cells.length; i++) {
      var date = cells[i];
      var evs = evBy[date] || [], mks = mkBy[date] || [], nts = ntBy[date] || [];
      var other = date.substring(0, 7) !== ym;
      var cls = 'mcell' + (other ? ' is-other' : '') + (date === today ? ' is-today' : '') + (date < today && !other ? ' is-past' : '');
      var aria = U.formatDayLong(date) + ': ' + plural(evs.length, 'Termin', 'Termine') + ', ' + plural(nts.length, 'Notiz', 'Notizen') + ', ' + plural(mks.length, 'Markierung', 'Markierungen');
      html += '<div class="' + cls + '" data-date="' + date + '" data-goto-date="' + date + '" data-testid="home-cal-cell-' + date + '" role="button" tabindex="0" aria-label="' + esc(aria) + '. Tippen, um Tagesansicht zu öffnen.">' +
        '<span class="mcell-num">' + U.dayNumber(date) + '</span>';
      var hasInd = evs.length || mks.length || nts.length;
      if (hasInd) {
        html += '<span class="mcell-ind">';
        for (var b = 0; b < evs.length && b < 2; b++) {
          html += '<span class="mcell-bar" style="background:' + (U.normHex(evs[b].color) || 'var(--accent)') + '"></span>';
        }
        for (var d = 0; d < mks.length && d < 3; d++) {
          html += '<span class="mcell-dot" style="background:' + (U.normHex(mks[d].color) || '#4F6BED') + '"></span>';
        }
        if (nts.length) html += '<span class="mcell-note"></span>';
        html += '</span>';
      }
      html += '</div>';
    }
    html += '</div></div>';
    return html;
  };

  // ---------------------------------------------------------------- Suche

  var searchSeq = 0;

  calendar.renderSearch = function (content) {
    K.state.tab = 'search';
    bindContent(content);
    content.classList.remove('cal-content');
    content.innerHTML = '<div class="content-inner">' +
      '<div class="search-bar">' + K.icon('search', 20) +
        '<input id="search-input" type="search" placeholder="Termine, Notizen, Markierungen suchen" autocomplete="off" autocapitalize="none" maxlength="80" data-testid="search-input" aria-label="Suchbegriff">' +
        '<button type="button" class="icon-btn" id="search-clear" aria-label="Suche löschen" data-testid="search-clear" hidden>' + K.icon('x', 18) + '</button>' +
      '</div>' +
      '<div class="search-filters" data-testid="search-filters">' +
        '<button type="button" class="search-filter-chip is-active" data-filter="all" data-testid="search-filter-all">Alle</button>' +
        '<button type="button" class="search-filter-chip" data-filter="events" data-testid="search-filter-events">Termine</button>' +
        '<button type="button" class="search-filter-chip" data-filter="notes" data-testid="search-filter-notes">Notizen</button>' +
        '<button type="button" class="search-filter-chip" data-filter="markings" data-testid="search-filter-markings">Markierungen</button>' +
      '</div>' +
      '<div class="search-summary" id="search-summary" data-testid="search-summary"></div>' +
      '<div id="search-results" data-testid="search-results"></div>' +
      '</div>';
    var input = content.querySelector('#search-input');
    var clearBtn = content.querySelector('#search-clear');
    var summary = content.querySelector('#search-summary');
    var results = content.querySelector('#search-results');
    var filter = 'all';
    var chips = content.querySelectorAll('.search-filter-chip[data-filter]');

    function setFilter(next) {
      filter = next || 'all';
      for (var i = 0; i < chips.length; i++) {
        var on = chips[i].getAttribute('data-filter') === filter;
        chips[i].classList.toggle('is-active', on);
        chips[i].setAttribute('aria-pressed', on ? 'true' : 'false');
      }
      doSearch();
    }
    for (var ci = 0; ci < chips.length; ci++) {
      chips[ci].addEventListener('click', function () { setFilter(this.getAttribute('data-filter') || 'all'); });
    }

    results.innerHTML = K.ui.emptyHtml('search', 'Kalender durchsuchen', 'Finde Termine, Notizen und Markierungen – auch aus vergangenen Monaten. Gib mindestens 2 Zeichen ein.');

    function doSearch() {
      var q = input.value.trim();
      clearBtn.hidden = !input.value;
      if (q.length < 2) {
        searchSeq++;
        summary.textContent = q.length === 1 ? 'Bitte gib mindestens 2 Zeichen für die Suche ein.' : '';
        results.innerHTML = K.ui.emptyHtml('search', q.length === 1 ? 'Noch zu kurz' : 'Kalender durchsuchen', q.length === 1 ? 'Gib mindestens 2 Zeichen ein.' : 'Finde Termine, Notizen und Markierungen – auch aus vergangenen Monaten.');
        return;
      }
      var seq = ++searchSeq;
      summary.textContent = 'Suche nach „' + q + '“ …';
      K.rpc('search', { query: q, type: filter }).then(function (res) {
        if (seq !== searchSeq) return;
        summary.textContent = plural(res.total, 'Treffer', 'Treffer') + ' für „' + res.query + '“';
        results.innerHTML = searchResultsHtml(res, q, filter);
      }, function (e) {
        if (seq !== searchSeq) return;
        if (K.isAuthError(e)) return;
        summary.textContent = '';
        results.innerHTML = '<div class="alert alert-danger">' + K.icon('alert-circle', 18) + '<span>' + esc(K.errMsg(e)) + '</span></div>';
      });
    }

    var debounced = U.debounce(doSearch, 220);
    input.addEventListener('input', function(){ clearBtn.hidden = !input.value; debounced(); });
    input.addEventListener('change', function(){ clearBtn.hidden = !input.value; debounced(); });
    input.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); doSearch(); } });
    clearBtn.addEventListener('click', function () { input.value = ''; clearBtn.hidden = true; searchSeq++; summary.textContent = ''; results.innerHTML = K.ui.emptyHtml('search', 'Kalender durchsuchen', 'Finde Termine, Notizen und Markierungen – auch aus vergangenen Monaten. Gib mindestens 2 Zeichen ein.'); input.focus(); });
    setTimeout(function () { try { input.focus(); } catch (e) { /* egal */ } }, 80);
  };

  function highlightText(text, query) {
    var raw = String(text || '');
    var q = String(query || '').trim();
    if (!q) return esc(raw);
    function foldWithMap(str) {
      var out = '';
      var map = [];
      str = String(str || '');
      for (var i = 0; i < str.length; i++) {
        var ch = str.charAt(i);
        var lower = ch.toLowerCase();
        if (lower === 'ß') { out += 'ss'; map.push(i); map.push(i); }
        else { out += lower; map.push(i); }
      }
      return { text: out, map: map };
    }
    var hay = foldWithMap(raw);
    var needle = foldWithMap(q).text;
    if (!needle) return esc(raw);
    var out = '';
    var pos = 0;
    var searchFrom = 0;
    var found = false;
    while (searchFrom <= hay.text.length - needle.length) {
      var idx = hay.text.indexOf(needle, searchFrom);
      if (idx < 0) break;
      found = true;
      var origStart = hay.map[idx];
      var origEnd = hay.map[idx + needle.length - 1] + 1;
      if (origStart > pos) out += esc(raw.slice(pos, origStart));
      out += '<mark class="search-hit">' + esc(raw.slice(origStart, origEnd)) + '</mark>';
      pos = origEnd;
      searchFrom = idx + needle.length;
      if (pos >= raw.length) break;
    }
    if (!found) return esc(raw);
    if (pos < raw.length) out += esc(raw.slice(pos));
    return out;
  }

  function searchResultsHtml(res, query, filter) {
    if (!res.total) {
      return K.ui.emptyHtml('search', 'Keine Treffer', 'Für „' + esc(res.query) + '“ wurden keine passenden Einträge gefunden. Versuche einen anderen Begriff oder Filter.');
    }
    var showEvents = !filter || filter === 'all' || filter === 'events';
    var showNotes = !filter || filter === 'all' || filter === 'notes';
    var showMarkings = !filter || filter === 'all' || filter === 'markings';
    var html = '';
    if (showEvents && res.events && res.events.length) {
      html += '<div class="search-group-title">Termine (' + res.events.length + ')</div>';
      for (var i = 0; i < res.events.length; i++) {
        var ev = res.events[i];
        var col = U.normHex(ev.color) || '#4F6BED';
        html += '<button type="button" class="search-result" data-search-date="' + esc(ev.date) + '" data-testid="search-result-event-' + ev.id + '">' +
          '<span class="res-ico" style="background:rgba(' + U.hexToRgb(col).join(',') + ',0.12);color:' + col + '">' + K.icon('calendar', 18) + '</span>' +
          '<span class="grow"><span class="res-date">' + esc(U.formatDayMedium(ev.date)) + ' · ' + (ev.allDay ? 'Ganztägig' : esc(ev.startTime + ' – ' + ev.endTime)) + '</span>' +
          '<span class="res-title" style="display:block">' + highlightText(ev.title, query) + '</span>' +
          (ev.snippet ? '<span class="res-snippet" style="display:block">' + highlightText(ev.snippet, query) + '</span>' : '') + '</span>' +
          K.icon('chevron-right', 17) + '</button>';
      }
    }
    if (showNotes && res.notes && res.notes.length) {
      html += '<div class="search-group-title">Notizen (' + res.notes.length + ')</div>';
      for (var n = 0; n < res.notes.length; n++) {
        var nt = res.notes[n];
        html += '<button type="button" class="search-result" data-search-date="' + esc(nt.date) + '" data-testid="search-result-note-' + nt.id + '">' +
          '<span class="res-ico" style="background:rgba(var(--warning-rgb),0.13);color:var(--note)">' + K.icon('note', 18) + '</span>' +
          '<span class="grow"><span class="res-date">' + esc(U.formatDayMedium(nt.date)) + '</span>' +
          '<span class="res-title" style="display:block">' + highlightText(nt.title || 'Notiz', query) + '</span>' +
          '<span class="res-snippet" style="display:block">' + highlightText(nt.snippet || '', query) + '</span></span>' +
          K.icon('chevron-right', 17) + '</button>';
      }
    }
    if (showMarkings && res.markings && res.markings.length) {
      html += '<div class="search-group-title">Markierungen (' + res.markings.length + ')</div>';
      for (var m = 0; m < res.markings.length; m++) {
        var mk = res.markings[m];
        var mcol = U.normHex(mk.color) || '#4F6BED';
        html += '<button type="button" class="search-result" data-search-date="' + esc(mk.date) + '" data-testid="search-result-marking-' + mk.id + '">' +
          '<span class="res-ico" style="background:rgba(' + U.hexToRgb(mcol).join(',') + ',0.12);color:' + mcol + '">' + K.icon('tag', 18) + '</span>' +
          '<span class="grow"><span class="res-date">' + esc(U.formatDayMedium(mk.date)) + '</span>' +
          '<span class="res-title" style="display:block">' + highlightText(mk.label, query) + '</span></span>' +
          K.icon('chevron-right', 17) + '</button>';
      }
    }
    return html;
  }

  function inputFocused() {
    var ae = document.activeElement;
    if (!ae) return false;
    var tag = (ae.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
    if (ae.isContentEditable) return true;
    return false;
  }
  function drawerOpen() {
    var d = document.getElementById('drawer');
    return !!(d && d.classList.contains('is-open'));
  }
  function canNavigateCalendar() {
    if (K.state.tab !== 'calendar') return false;
    if (inputFocused()) return false;
    if (K.ui && K.ui.hasOpenModal && K.ui.hasOpenModal()) return false;
    if (drawerOpen()) return false;
    return true;
  }

  // Tastatur: Kalender-Navigation
  document.addEventListener('keydown', function (ev) {
    if (!canNavigateCalendar()) return;
    if (ev.altKey || ev.ctrlKey || ev.metaKey) return;
    var key = ev.key;
    if (key === 'ArrowLeft') { ev.preventDefault(); navigate(-1); }
    else if (key === 'ArrowRight') { ev.preventDefault(); navigate(1); }
    else if (key === 't' || key === 'T' || key === 'Home') { ev.preventDefault(); K.setView(K.state.view, K.util.todayIso()); }
  });

  // Touch-Swipe auf #cal-body
  var swipeState = null;
  document.addEventListener('touchstart', function (ev) {
    if (!canNavigateCalendar()) return;
    var body = document.getElementById('cal-body');
    if (!body) return;
    var t = ev.target;
    var inside = false;
    while (t) { if (t === body) { inside = true; break; } t = t.parentNode; }
    if (!inside) return;
    if (!ev.touches || ev.touches.length !== 1) return;
    swipeState = { x: ev.touches[0].clientX, y: ev.touches[0].clientY };
  }, { passive: true });
  document.addEventListener('touchend', function (ev) {
    if (!swipeState) return;
    var st = swipeState; swipeState = null;
    if (!canNavigateCalendar()) return;
    if (!ev.changedTouches || ev.changedTouches.length !== 1) return;
    var dx = ev.changedTouches[0].clientX - st.x;
    var dy = ev.changedTouches[0].clientY - st.y;
    if (Math.abs(dx) < 56) return;
    if (Math.abs(dx) <= 1.8 * Math.abs(dy)) return;
    if (dx < 0) navigate(1);
    else navigate(-1);
  }, { passive: true });

  calendar.openDaySheet = openDaySheet;
})();
