/* KalenderV1.0 – Dialoge für Termine, Notizen, Markierungen, Schnellauswahl & Monatssprung */
(function () {
  'use strict';
  var K = window.K = window.K || {};
  var U = K.util, esc = U.esc;
  var dialogs = K.dialogs = K.dialogs || {};

  var TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

  function inlineError(box, msg) {
    if (!msg) { box.hidden = true; box.innerHTML = ''; return; }
    box.hidden = false;
    box.innerHTML = '<div class="alert alert-danger" style="margin-bottom:12px" role="alert">' + K.icon('alert-circle', 18) + '<span>' + esc(msg) + '</span></div>';
  }

  function setBusy(btn, busy, idleHtml, busyText) {
    if (busy) {
      btn.disabled = true;
      btn.innerHTML = '<span class="spinner"></span> ' + esc(busyText || 'Speichere …');
    } else {
      btn.disabled = false;
      btn.innerHTML = idleHtml;
    }
  }

  function confirmDelete(title, message) {
    return K.ui.confirm({ title: title, message: message, confirmLabel: 'Löschen', cancelLabel: 'Abbrechen', danger: true, icon: 'trash' });
  }

  function afterChange(opts) {
    if (opts && typeof opts.onSaved === 'function') opts.onSaved();
    else if (K.calendar && K.calendar.changed) K.calendar.changed();
  }
  function afterDelete(opts) {
    if (opts && typeof opts.onDeleted === 'function') opts.onDeleted();
    else if (K.calendar && K.calendar.changed) K.calendar.changed();
  }

  // ---------------------------------------------------------------- Termin

  function openEventDialog(opts) {
    opts = opts || {};
    var ev = opts.event || null;
    var editing = !!ev;
    var date = ev ? ev.date : (opts.date || U.todayIso());
    var settings = K.state.settings || {};
    var defaultReminder = editing ? Number(ev.reminder) : Number(settings.reminderMinutes);
    if (isNaN(defaultReminder) || [-1, 0, 10, 15, 30, 60].indexOf(defaultReminder) < 0) defaultReminder = 15;

    var reminderOpts = [
      [-1, 'Keine Erinnerung'], [0, 'Zum Termin (Startzeit)'], [10, '10 Minuten vorher'], [15, '15 Minuten vorher'],
      [30, '30 Minuten vorher'], [60, '1 Stunde vorher']
    ];
    var reminderHtml = '';
    for (var i = 0; i < reminderOpts.length; i++) {
      reminderHtml += '<option value="' + reminderOpts[i][0] + '"' + (reminderOpts[i][0] === defaultReminder ? ' selected' : '') + '>' + esc(reminderOpts[i][1]) + '</option>';
    }

    var initialColor = editing ? U.normHex(ev.color) : '';
    var bodyHtml =
      '<div id="ev-error" hidden></div>' +
      '<div class="field">' +
        '<label class="label" for="ev-title">Titel <span class="opt">(Pflicht)</span></label>' +
        '<input class="input" id="ev-title" type="text" maxlength="120" placeholder="z. B. Zahnarzttermin" autocomplete="off" value="' + esc(editing ? ev.title : '') + '" data-testid="event-title">' +
      '</div>' +
      '<div class="field">' +
        '<label class="label" for="ev-date">Datum</label>' +
        '<input class="input" id="ev-date" type="date" value="' + esc(date) + '" data-testid="event-date">' +
      '</div>' +
      '<div class="set-row" style="padding:6px 0 8px">' +
        '<div><div class="set-row-title">Ganztägig</div><div class="set-row-desc">Termin ohne Uhrzeit für den ganzen Tag</div></div>' +
        '<label class="switch"><input type="checkbox" id="ev-allday" aria-label="Ganztägig" data-testid="event-allday"' + (editing && ev.allDay ? ' checked' : '') + '><span class="switch-track"></span></label>' +
      '</div>' +
      '<div class="form-row-2" id="ev-time-row">' +
        '<div class="field"><label class="label" for="ev-start">Beginn</label><input class="input" id="ev-start" type="time" value="' + esc(editing && ev.startTime ? ev.startTime : '09:00') + '" data-testid="event-start"></div>' +
        '<div class="field"><label class="label" for="ev-end">Ende</label><input class="input" id="ev-end" type="time" value="' + esc(editing && ev.endTime ? ev.endTime : '10:00') + '" data-testid="event-end"></div>' +
      '</div>' +
      '<div class="field" id="ev-duration-wrap">' +
        '<span class="label">Dauer-Schnellwahl</span>' +
        '<div class="duration-chips" data-testid="event-duration-chips">' +
          '<button type="button" class="chip duration-chip" data-minutes="30" data-testid="event-duration-30">30 Min.</button>' +
          '<button type="button" class="chip duration-chip" data-minutes="60" data-testid="event-duration-60">1 Std.</button>' +
          '<button type="button" class="chip duration-chip" data-minutes="90" data-testid="event-duration-90">1,5 Std.</button>' +
          '<button type="button" class="chip duration-chip" data-minutes="120" data-testid="event-duration-120">2 Std.</button>' +
        '</div>' +
      '</div>' +
      '<div class="field">' +
        '<label class="label" for="ev-reminder">Erinnerung</label>' +
        '<select class="select" id="ev-reminder" data-testid="event-reminder">' + reminderHtml + '</select>' +
      '</div>' +
      '<div class="field">' +
        '<span class="label">Farbe</span>' +
        '<div id="ev-colors">' + K.ui.colorGridHtml(initialColor, true, 'event-color') + '</div>' +
        '<div class="color-selected-row"><span class="color-selected-dot" id="ev-color-dot" style="background:' + esc(initialColor || '#4F6BED') + '"></span><span id="ev-color-text">' + (initialColor ? esc(initialColor) : 'Standardfarbe des Kontos') + '</span></div>' +
      '</div>' +
      '<div class="field" style="margin-bottom:4px">' +
        '<label class="label" for="ev-note">Notiz zum Termin <span class="opt">(optional)</span></label>' +
        '<textarea class="textarea" id="ev-note" maxlength="2000" rows="2" placeholder="z. B. Ort, Telefonnummer oder Vorbereitung" style="min-height:72px" data-testid="event-note">' + esc(editing ? ev.note : '') + '</textarea>' +
      '</div>';

    var footerHtml = (editing ? '<button type="button" class="btn btn-outline-danger" id="ev-delete" data-testid="event-delete">' + K.icon('trash', 17) + ' Löschen</button>' : '') +
      (editing ? '<button type="button" class="btn btn-secondary" id="ev-duplicate" data-testid="event-duplicate">' + K.icon('copy', 17) + ' Duplizieren</button>' : '') +
      '<button type="button" class="btn btn-secondary" data-role="close" data-testid="event-cancel">Abbrechen</button>' +
      '<button type="button" class="btn btn-primary" id="ev-save" data-testid="event-save">' + (editing ? 'Speichern' : 'Termin anlegen') + '</button>';

    var m = K.ui.modal({
      title: editing ? 'Termin bearbeiten' : 'Neuer Termin',
      sub: editing ? U.formatDayLong(date) : 'Für ' + U.formatDayLong(date),
      icon: 'calendar',
      testid: 'event-dialog',
      body: bodyHtml,
      footer: footerHtml
    });

    var body = m.body;
    var titleEl = body.querySelector('#ev-title');
    var dateEl = body.querySelector('#ev-date');
    var allDayEl = body.querySelector('#ev-allday');
    var timeRow = body.querySelector('#ev-time-row');
    var durationWrap = body.querySelector('#ev-duration-wrap');
    var startEl = body.querySelector('#ev-start');
    var endEl = body.querySelector('#ev-end');
    var reminderEl = body.querySelector('#ev-reminder');
    var noteEl = body.querySelector('#ev-note');
    var errBox = body.querySelector('#ev-error');
    var saveBtn = m.layer.querySelector('#ev-save');
    var delBtn = m.layer.querySelector('#ev-delete');
    var dupBtn = m.layer.querySelector('#ev-duplicate');
    var colorDot = body.querySelector('#ev-color-dot');
    var colorText = body.querySelector('#ev-color-text');
    var saveIdle = saveBtn.innerHTML;

    var picker = K.ui.bindColorGrid(body.querySelector('#ev-colors'), initialColor, true, function (c) {
      colorDot.style.background = c || '#4F6BED';
      colorText.textContent = c ? c : 'Standardfarbe des Kontos';
    });

    function toMin(t) {
      if (!TIME_RE.test(t || '')) return NaN;
      var p = t.split(':');
      return Number(p[0]) * 60 + Number(p[1]);
    }
    function fromMin(mins) {
      mins = Math.max(0, Math.min(23 * 60 + 59, mins));
      var h = Math.floor(mins / 60);
      var mm = mins % 60;
      return (h < 10 ? '0' : '') + h + ':' + (mm < 10 ? '0' : '') + mm;
    }
    function currentDuration() {
      var s = toMin((startEl.value || '').slice(0, 5));
      var e = toMin((endEl.value || '').slice(0, 5));
      if (!isNaN(s) && !isNaN(e) && e > s) return e - s;
      return 60;
    }

    var lastStart = (startEl.value || '').slice(0, 5);
    var endManuallySet = false;

    function applyAllDay() {
      var on = !!allDayEl.checked;
      timeRow.hidden = on;
      timeRow.style.display = on ? 'none' : '';
      durationWrap.hidden = on;
      durationWrap.style.display = on ? 'none' : '';
    }
    allDayEl.addEventListener('change', function () {
      applyAllDay();
      endManuallySet = false;
    });
    applyAllDay();

    startEl.addEventListener('change', function () {
      var sNew = (startEl.value || '').slice(0, 5);
      var sOld = lastStart;
      if (!TIME_RE.test(sNew)) { lastStart = sNew; return; }
      var sOldM = toMin(sOld);
      var eOldM = toMin((endEl.value || '').slice(0, 5));
      var sNewM = toMin(sNew);
      var dur = (!isNaN(sOldM) && !isNaN(eOldM) && eOldM > sOldM) ? (eOldM - sOldM) : 60;
      // Dauer beibehalten; wenn Endzeit ungueltig/<= Start war, ebenfalls auf Start+Dur setzen.
      endEl.value = fromMin(sNewM + dur);
      endManuallySet = false;
      lastStart = sNew;
    });
    endEl.addEventListener('input', function () { endManuallySet = true; });
    endEl.addEventListener('change', function () { endManuallySet = true; });

    var chips = body.querySelectorAll('.duration-chip[data-minutes]');
    for (var ci = 0; ci < chips.length; ci++) {
      chips[ci].addEventListener('click', function () {
        var mins = Number(this.getAttribute('data-minutes'));
        var s = (startEl.value || '').slice(0, 5);
        if (!TIME_RE.test(s)) {
          inlineError(errBox, 'Bitte zuerst eine gültige Startzeit angeben.');
          startEl.focus();
          return;
        }
        endEl.value = fromMin(toMin(s) + mins);
        endManuallySet = false;
        inlineError(errBox, '');
      });
    }

    titleEl.addEventListener('input', function () { titleEl.classList.remove('is-invalid'); inlineError(errBox, ''); });

    saveBtn.addEventListener('click', function () {
      inlineError(errBox, '');
      var title = titleEl.value.trim();
      var d = dateEl.value;
      var allDay = !!allDayEl.checked;
      var start = (startEl.value || '').slice(0, 5);
      var end = (endEl.value || '').slice(0, 5);
      var msg = '';
      if (!title) { titleEl.classList.add('is-invalid'); msg = 'Bitte gib einen Titel für den Termin ein.'; }
      else if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) msg = 'Bitte wähle ein gültiges Datum aus.';
      else if (!allDay && !TIME_RE.test(start)) msg = 'Bitte gib eine gültige Startzeit an (HH:MM).';
      else if (!allDay && !TIME_RE.test(end)) msg = 'Bitte gib eine gültige Endzeit an (HH:MM).';
      else if (!allDay && end <= start) msg = 'Die Endzeit muss nach der Startzeit liegen.';
      if (msg) {
        inlineError(errBox, msg);
        if (!title) titleEl.focus(); else if (!allDay) (TIME_RE.test(start) ? endEl : startEl).focus();
        return;
      }
      var payload = {
        title: title, date: d, allDay: allDay,
        startTime: allDay ? '' : start, endTime: allDay ? '' : end,
        color: picker.get() || '', note: noteEl.value.trim(),
        reminder: Number(reminderEl.value)
      };
      if (editing) payload.id = ev.id;
      setBusy(saveBtn, true, saveIdle);
      K.rpc(editing ? 'event.update' : 'event.add', payload).then(function (res) {
        m.close();
        K.ui.toast(editing ? 'Termin aktualisiert.' : 'Termin gespeichert.', 'success');
        afterChange(opts);
      }, function (e) {
        setBusy(saveBtn, false, saveIdle);
        inlineError(errBox, K.errMsg(e));
      });
    });

    if (dupBtn) {
      dupBtn.addEventListener('click', function (e) {
        if (e && e.preventDefault) e.preventDefault();
        var copy = {
          title: titleEl.value.trim(),
          date: dateEl.value,
          allDay: !!allDayEl.checked,
          startTime: (startEl.value || '').slice(0, 5),
          endTime: (endEl.value || '').slice(0, 5),
          color: picker.get() || '',
          note: noteEl.value,
          reminder: Number(reminderEl.value)
        };
        var onSaved = opts.onSaved;
        // Neuen Dialog zuerst oeffnen, dann alten schliessen (verhindert DOM-Luecke / Timeout im E2E).
        openEventDialog({ event: null, date: copy.date, preset: copy, onSaved: onSaved });
        m.close();
      });
    }

    if (delBtn) {
      delBtn.addEventListener('click', function () {
        confirmDelete('Termin löschen?', 'Der Termin „' + ev.title + '“ wird dauerhaft gelöscht.').then(function (ok) {
          if (!ok) return;
          delBtn.disabled = true;
          K.rpc('event.delete', { id: ev.id }).then(function () {
            m.close();
            K.ui.toast('Termin gelöscht.', 'success');
            afterDelete(opts);
          }, function (e) {
            delBtn.disabled = false;
            inlineError(errBox, K.errMsg(e));
          });
        });
      });
    }

    // Falls als Duplikat geöffnet: Felder aus Preset übernehmen.
    if (!editing && opts.preset) {
      var p = opts.preset;
      if (p.title) titleEl.value = p.title;
      if (p.date) dateEl.value = p.date;
      allDayEl.checked = !!p.allDay;
      if (p.startTime) startEl.value = p.startTime;
      if (p.endTime) endEl.value = p.endTime;
      if (typeof p.reminder === 'number' && [-1,0,10,15,30,60].indexOf(p.reminder) >= 0) reminderEl.value = String(p.reminder);
      if (p.note) noteEl.value = p.note;
      if (p.color) {
        picker.set(p.color);
        colorDot.style.background = p.color;
        colorText.textContent = p.color;
      }
      applyAllDay();
      lastStart = (startEl.value || '').slice(0, 5);
      endManuallySet = false;
    }

    return m;
  }

  // ---------------------------------------------------------------- Notiz

  function openNoteDialog(opts) {
    opts = opts || {};
    var note = opts.note || null;
    var editing = !!note;
    var date = note ? note.date : (opts.date || U.todayIso());
    var bodyHtml =
      '<div id="nt-error" hidden></div>' +
      (editing
        ? '<div class="alert alert-info" style="margin-bottom:14px">' + K.icon('calendar', 18) + '<span>' + esc(U.formatDayLong(date)) + '</span></div>'
        : '<div class="field"><label class="label" for="nt-date">Datum</label><input class="input" id="nt-date" type="date" value="' + esc(date) + '" data-testid="note-date"></div>') +
      '<div class="field">' +
        '<label class="label" for="nt-title">Titel <span class="opt">· optional</span></label>' +
        '<input class="input" id="nt-title" type="text" maxlength="120" placeholder="z. B. Packliste" autocomplete="off" value="' + esc(editing ? note.title : '') + '" data-testid="note-title">' +
      '</div>' +
      '<div class="field" style="margin-bottom:6px">' +
        '<label class="label" for="nt-content">Inhalt <span class="opt">· Pflicht</span></label>' +
        '<textarea class="textarea" id="nt-content" maxlength="5000" rows="5" placeholder="Schreibe hier deine Notiz …" style="min-height:132px" data-testid="note-content">' + esc(editing ? note.content : '') + '</textarea>' +
        '<div style="display:flex;justify-content:space-between;align-items:center"><span class="form-hint">Bleibt nur auf diesem Gerät gespeichert.</span><span class="form-hint" id="nt-count">0 / 5000</span></div>' +
      '</div>';

    var footerHtml = (editing ? '<button type="button" class="btn btn-outline-danger" id="nt-delete" data-testid="note-delete" style="margin-right:auto">' + K.icon('trash', 17) + ' Löschen</button>' : '') +
      '<button type="button" class="btn btn-secondary" data-role="close" data-testid="note-cancel">Abbrechen</button>' +
      '<button type="button" class="btn btn-primary" id="nt-save" data-testid="note-save">' + (editing ? 'Speichern' : 'Notiz anlegen') + '</button>';

    var m = K.ui.modal({
      title: editing ? 'Notiz bearbeiten' : 'Neue Notiz',
      sub: editing ? 'Zuletzt geändert ' + U.formatTimestamp(note.updatedAt) : 'Für ' + U.formatDayLong(date),
      icon: 'note',
      testid: 'note-dialog',
      body: bodyHtml,
      footer: footerHtml
    });
    var body = m.body;
    var titleEl = body.querySelector('#nt-title');
    var contentEl = body.querySelector('#nt-content');
    var countEl = body.querySelector('#nt-count');
    var errBox = body.querySelector('#nt-error');
    var saveBtn = m.layer.querySelector('#nt-save');
    var delBtn = m.layer.querySelector('#nt-delete');
    var saveIdle = saveBtn.innerHTML;

    function updateCount() { countEl.textContent = contentEl.value.length + ' / 5000'; }
    contentEl.addEventListener('input', function () { updateCount(); contentEl.classList.remove('is-invalid'); inlineError(errBox, ''); });
    updateCount();

    saveBtn.addEventListener('click', function () {
      inlineError(errBox, '');
      var content = contentEl.value.trim();
      var title = titleEl.value.trim();
      var dateVal = editing ? date : (body.querySelector('#nt-date').value || '');
      if (contentEl.value.length > 5000) { contentEl.classList.add('is-invalid'); inlineError(errBox, 'Die Notiz ist zu lang (max. 5000 Zeichen).'); return; }
      if (!content) { contentEl.classList.add('is-invalid'); inlineError(errBox, 'Bitte gib einen Inhalt für die Notiz ein.'); contentEl.focus(); return; }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateVal)) { inlineError(errBox, 'Bitte wähle ein gültiges Datum aus.'); return; }
      var payload = { date: dateVal, title: title, content: content };
      if (editing) payload.id = note.id;
      setBusy(saveBtn, true, saveIdle);
      K.rpc(editing ? 'note.update' : 'note.add', payload).then(function () {
        m.close();
        K.ui.toast(editing ? 'Notiz aktualisiert.' : 'Notiz gespeichert.', 'success');
        afterChange(opts);
      }, function (e) {
        setBusy(saveBtn, false, saveIdle);
        inlineError(errBox, K.errMsg(e));
      });
    });

    if (delBtn) {
      delBtn.addEventListener('click', function () {
        confirmDelete('Notiz löschen?', 'Die Notiz' + (note.title ? ' „' + note.title + '“' : '') + ' wird dauerhaft gelöscht.').then(function (ok) {
          if (!ok) return;
          delBtn.disabled = true;
          K.rpc('note.delete', { id: note.id }).then(function () {
            m.close();
            K.ui.toast('Notiz gelöscht.', 'success');
            afterDelete(opts);
          }, function (e) {
            delBtn.disabled = false;
            inlineError(errBox, K.errMsg(e));
          });
        });
      });
    }
    return m;
  }

  // ---------------------------------------------------------------- Markierung

  function openMarkingDialog(opts) {
    opts = opts || {};
    var marking = opts.marking || null;
    var editing = !!marking;
    var dates = null;
    if (!editing && opts.dates && opts.dates.length) {
      dates = opts.dates.slice().sort();
    } else if (!editing) {
      dates = [opts.date || U.todayIso()];
    }
    var isMulti = !editing && dates && dates.length > 1;
    var date = dates ? dates[0] : null;
    var initialColor = editing ? U.normHex(marking.color) : (K.ui.PALETTE[0] || '#4F6BED');
    var sub;
    if (editing) sub = U.formatDayLong(marking.date);
    else if (isMulti) sub = 'Für ' + dates.length + ' ausgewählte Tage';
    else sub = 'Für ' + U.formatDayLong(date);

    var bodyHtml =
      '<div id="mk-error" hidden></div>' +
      (!isMulti ? '' : '<div class="multi-banner">' + K.icon('check-square', 18) + '<span>' + dates.length + ' Tage ausgewählt: ' + esc(dates.slice(0, 4).map(function (d) { return U.formatDayShort(d); }).join(', ')) + (dates.length > 4 ? ' …' : '') + '</span></div>') +
      '<div class="field">' +
        '<label class="label" for="mk-label">Bezeichnung <span class="opt">(Pflicht, max. 40 Zeichen)</span></label>' +
        '<input class="input" id="mk-label" type="text" maxlength="40" placeholder="z. B. Urlaub, Klausur, Feiertag" autocomplete="off" value="' + esc(editing ? marking.label : '') + '" data-testid="marking-label">' +
        '<div class="marking-presets-wrap" style="margin-top:10px">' +
          '<div class="form-hint" style="margin:0 0 8px">Schnellauswahl</div>' +
          '<div class="marking-presets" id="mk-presets" data-testid="marking-presets"></div>' +
        '</div>' +
      '</div>' +
      '<div class="field">' +
        '<span class="label">Farbe</span>' +
        '<div id="mk-colors">' + K.ui.colorGridHtml(initialColor, false, 'marking-color') + '</div>' +
        '<div class="preview-chip" id="mk-preview"><span class="dot"></span><span id="mk-preview-label">' + (editing ? esc(marking.label) : 'Vorschau') + '</span><span class="color-selected-hex" id="mk-preview-hex" style="margin-left:auto">' + esc(initialColor) + '</span></div>' +
      '</div>' +
      '<p class="form-hint" style="margin-top:2px">Markierungen heben ganze Tage farbig hervor – unabhängig von Terminen. Du kannst mehrere Markierungen an einem Tag setzen.</p>';

    var footerHtml = (editing ? '<button type="button" class="btn btn-outline-danger" id="mk-delete" data-testid="marking-delete" style="margin-right:auto">' + K.icon('trash', 17) + ' Löschen</button>' : '') +
      '<button type="button" class="btn btn-secondary" data-role="close" data-testid="marking-cancel">Abbrechen</button>' +
      '<button type="button" class="btn btn-primary" id="mk-save" data-testid="marking-save">' + (isMulti ? dates.length + ' Tage markieren' : editing ? 'Speichern' : 'Markierung setzen') + '</button>';

    var m = K.ui.modal({
      title: editing ? 'Markierung bearbeiten' : (isMulti ? dates.length + ' Tage markieren' : 'Neue Markierung'),
      sub: sub,
      icon: 'tag',
      testid: 'marking-dialog',
      body: bodyHtml,
      footer: footerHtml
    });
    var body = m.body;
    var labelEl = body.querySelector('#mk-label');
    var preview = body.querySelector('#mk-preview');
    var previewLabel = body.querySelector('#mk-preview-label');
    var previewHex = body.querySelector('#mk-preview-hex');
    var errBox = body.querySelector('#mk-error');
    var saveBtn = m.layer.querySelector('#mk-save');
    var delBtn = m.layer.querySelector('#mk-delete');
    var saveIdle = saveBtn.innerHTML;

    function paintPreview(color) {
      var c = color || K.ui.PALETTE[0];
      preview.style.setProperty('--chip-color', c);
      preview.style.setProperty('--chip-rgb', U.hexToRgb(c).join(', '));
      previewHex.textContent = c;
      previewLabel.textContent = labelEl.value.trim() || 'Vorschau';
    }
    var picker = K.ui.bindColorGrid(body.querySelector('#mk-colors'), initialColor, false, paintPreview);
    paintPreview(picker.get());

    (function loadPresets() {
      var box = body.querySelector('#mk-presets');
      if (!box) return;
      function renderPresets(list) {
        box.innerHTML = '';
        for (var i = 0; i < list.length && i < 8; i++) {
          var p = list[i] || {};
          var label = String(p.label || '').trim();
          var color = U.normHex(p.color) || '';
          if (!label || !color) continue;
          var btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'preset-chip';
          btn.setAttribute('data-testid', 'marking-preset-' + i);
          btn.innerHTML = '<span class="preset-dot" style="background:' + esc(color) + '"></span><span>' + esc(label) + '</span>';
          btn.addEventListener('click', (function (pl, pc) {
            return function () {
              labelEl.value = pl;
              labelEl.classList.remove('is-invalid');
              inlineError(errBox, '');
              picker.set(pc);
              paintPreview(pc);
              try { labelEl.focus(); } catch (e) { /* egal */ }
            };
          })(label, color));
          box.appendChild(btn);
        }
      }
      var fallback = [
        { label: 'Urlaub', color: '#22C55E' },
        { label: 'Geburtstag', color: '#EC4899' },
        { label: 'Feiertag', color: '#14B8A6' },
        { label: 'Homeoffice', color: '#0EA5E9' },
        { label: 'Wichtig', color: '#EF4444' }
      ];
      K.rpc('marking.suggestions', {}).then(function (res) {
        var list = (res && res.suggestions && res.suggestions.length) ? res.suggestions : fallback;
        renderPresets(list);
      }, function () { renderPresets(fallback); });
    })();
    labelEl.addEventListener('input', function () {
      labelEl.classList.remove('is-invalid');
      inlineError(errBox, '');
      paintPreview(picker.get());
    });

    saveBtn.addEventListener('click', function () {
      inlineError(errBox, '');
      var label = labelEl.value.trim();
      if (!label) { labelEl.classList.add('is-invalid'); inlineError(errBox, 'Bitte gib eine Bezeichnung für die Markierung ein.'); labelEl.focus(); return; }
      if (label.length > 40) { labelEl.classList.add('is-invalid'); inlineError(errBox, 'Die Bezeichnung ist zu lang (max. 40 Zeichen).'); return; }
      var color = picker.get();
      if (!U.isHexColor(color)) { inlineError(errBox, 'Bitte wähle eine gültige Farbe aus.'); return; }
      var action, payload;
      if (editing) { action = 'marking.update'; payload = { id: marking.id, label: label, color: color }; }
      else if (isMulti) { action = 'marking.addMany'; payload = { dates: dates, label: label, color: color }; }
      else { action = 'marking.add'; payload = { date: date, label: label, color: color }; }
      setBusy(saveBtn, true, saveIdle);
      K.rpc(action, payload).then(function (res) {
        m.close();
        if (isMulti) K.ui.toast(res.created + (res.created === 1 ? ' Tag markiert.' : ' Tage markiert.'), 'success');
        else K.ui.toast(editing ? 'Markierung aktualisiert.' : 'Markierung gesetzt.', 'success');
        afterChange(opts);
      }, function (e) {
        setBusy(saveBtn, false, saveIdle);
        inlineError(errBox, K.errMsg(e));
      });
    });

    if (delBtn) {
      delBtn.addEventListener('click', function () {
        confirmDelete('Markierung löschen?', 'Die Markierung „' + marking.label + '“ am ' + U.formatDayShort(marking.date) + ' wird entfernt. Der Tag und seine Termine/Notizen bleiben erhalten.').then(function (ok) {
          if (!ok) return;
          delBtn.disabled = true;
          K.rpc('marking.delete', { id: marking.id }).then(function () {
            m.close();
            K.ui.toast('Markierung gelöscht.', 'success');
            afterDelete(opts);
          }, function (e) {
            delBtn.disabled = false;
            inlineError(errBox, K.errMsg(e));
          });
        });
      });
    }
    return m;
  }

  // ---------------------------------------------------------------- Monat/Jahr-Sprung

  function openJumpDialog(currentIso) {
    var cur = U.parseIso(currentIso || U.todayIso());
    var viewYear = cur.getFullYear();
    var curMonth = cur.getMonth() + 1;
    var m = K.ui.modal({
      title: 'Zu Monat springen',
      sub: 'Wähle Monat und Jahr',
      icon: 'calendar',
      centered: true,
      testid: 'jump-dialog',
      body: '<div class="jump-year">' +
          '<button type="button" class="icon-btn" id="jump-prev-year" aria-label="Vorheriges Jahr" data-testid="jump-prev-year">' + K.icon('chevron-left', 22) + '</button>' +
          '<span class="jump-year-label" id="jump-year-label" data-testid="jump-year">' + viewYear + '</span>' +
          '<button type="button" class="icon-btn" id="jump-next-year" aria-label="Nächstes Jahr" data-testid="jump-next-year">' + K.icon('chevron-right', 22) + '</button>' +
        '</div><div class="jump-grid" id="jump-grid"></div>',
      footer: '<button type="button" class="btn btn-secondary" data-role="close">Abbrechen</button>' +
              '<button type="button" class="btn btn-ghost" id="jump-today" data-testid="jump-today">' + K.icon('rotate-ccw', 16) + ' Heute</button>'
    });
    var grid = m.body.querySelector('#jump-grid');
    var yearLabel = m.body.querySelector('#jump-year-label');

    function paint() {
      yearLabel.textContent = String(viewYear);
      var h = '';
      for (var i = 0; i < 12; i++) {
        var active = viewYear === cur.getFullYear() && (i + 1) === curMonth;
        h += '<button type="button" class="jump-btn' + (active ? ' is-active' : '') + '" data-month="' + (i + 1) + '" data-testid="jump-month-' + (i + 1) + '">' + esc(U.MONTHS[i]) + '</button>';
      }
      grid.innerHTML = h;
    }
    function pick(iso) {
      m.close();
      K.goToDate(iso, K.state.view === 'day' ? 'day' : K.state.view);
    }
    m.body.querySelector('#jump-prev-year').addEventListener('click', function () { viewYear -= 1; paint(); });
    m.body.querySelector('#jump-next-year').addEventListener('click', function () { viewYear += 1; paint(); });
    grid.addEventListener('click', function (ev) {
      var t = ev.target;
      while (t && t !== grid) {
        if (t.getAttribute && t.getAttribute('data-month')) {
          var month = Number(t.getAttribute('data-month'));
          var iso = viewYear + '-' + U.pad2(month) + '-01';
          // Bei Tagesansicht auf den 1. des Monats, sonst Anker = 1. des Monats
          pick(iso);
          return;
        }
        t = t.parentNode;
      }
    });
    m.layer.querySelector('#jump-today').addEventListener('click', function () { pick(U.todayIso()); });
    paint();
    return m;
  }

  // ---------------------------------------------------------------- Schnell hinzufügen (FAB)

  dialogs.openQuickAdd = function (date) {
    K.ui.actionSheet({
      title: 'Neuer Eintrag',
      sub: U.formatDayLong(date),
      actions: [
        { id: 'event', label: 'Termin', desc: 'Mit oder ohne Uhrzeit', icon: 'calendar', testid: 'fab-event' },
        { id: 'note', label: 'Notiz', desc: 'Gedanken & Aufgaben festhalten', icon: 'note', testid: 'fab-note' },
        { id: 'marking', label: 'Markierung', desc: 'Tag farbig hervorheben', icon: 'tag', testid: 'fab-marking' }
      ]
    }).then(function (choice) {
      if (choice === 'event') openEventDialog({ date: date });
      else if (choice === 'note') openNoteDialog({ date: date });
      else if (choice === 'marking') openMarkingDialog({ date: date });
    });
  };

  dialogs.openEventDialog = openEventDialog;
  dialogs.openNoteDialog = openNoteDialog;
  dialogs.openMarkingDialog = openMarkingDialog;
  dialogs.openJumpDialog = openJumpDialog;
  dialogs.confirmDelete = confirmDelete;
})();
