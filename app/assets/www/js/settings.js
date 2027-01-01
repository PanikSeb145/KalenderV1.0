/* KalenderV1.0 – Einstellungen: Design, Kalender, Erinnerungen, Konto, Backup, Über */
(function () {
  'use strict';
  var K = window.K = window.K || {};
  var U = K.util, esc = U.esc;
  var settings = K.settings = K.settings || {};

  var FONT_OPTIONS = [
    { value: '0.9', label: 'Klein' },
    { value: '1', label: 'Standard' },
    { value: '1.1', label: 'Groß' },
    { value: '1.2', label: 'XL' }
  ];

  function cur() { return K.state.settings; }

  function onErr(e) {
    K.ui.toast(K.errMsg(e), 'error');
    var c = document.getElementById('content');
    if (c && K.state.tab === 'settings') settings.render(c);
  }

  function save(patch, okMsg) {
    return K.rpc('settings.save', patch).then(function (res) {
      K.setSettings(res.settings);
      if (patch.notifications !== undefined || patch.reminderMinutes !== undefined) K.syncReminders();
      if (okMsg) K.ui.toast(okMsg, 'success');
      return res.settings;
    });
  }

  // ---------------------------------------------------------------- HTML

  function fontValue(s) {
    for (var i = 0; i < FONT_OPTIONS.length; i++) if (Math.abs(Number(FONT_OPTIONS[i].value) - Number(s.fontScale)) < 0.005) return FONT_OPTIONS[i].value;
    return '';
  }

  function accentIs(s, hex) { return U.normHex(s.accent) === hex; }

  function htmlFor(s, u, info) {
    var accent = U.normHex(s.accent) || '#4F6BED';
    var customActive = K.ui.PALETTE.map(function (c) { return U.normHex(c); }).indexOf(accent) < 0;
    var h = '<div class="content-inner settings-wrap" data-testid="settings-view">';

    // ---- Darstellung
    h += '<div class="section-title">Darstellung</div><div class="card settings-card">';
    h += '<div class="set-block" data-setting="theme"><div class="set-row-title">Design</div><div class="set-row-desc" style="margin-bottom:8px">Systemvorgabe übernehmen oder fest hell/dunkel wählen.</div>' +
      '<div id="set-theme-seg">' + K.ui.segHtml([
        { value: 'system', label: 'System', icon: 'monitor' },
        { value: 'light', label: 'Hell', icon: 'sun' },
        { value: 'dark', label: 'Dunkel', icon: 'moon' }
      ], s.theme, 'set-theme') + '</div></div>';

    h += '<div class="set-block" data-setting="accent"><div class="set-row-title">Akzentfarbe</div><div class="set-row-desc" style="margin-bottom:10px">Farbe für Buttons, Hervorhebungen und die aktive Ansicht.</div>' +
      '<div class="swatch-row" id="set-accent-row">';
    for (var i = 0; i < K.ui.PALETTE.length; i++) {
      var c = K.ui.PALETTE[i];
      h += '<button type="button" class="swatch-btn' + (accent === c ? ' is-active' : '') + '" style="background:' + c + '" data-accent="' + c + '" aria-label="Akzentfarbe ' + accentName(c) + ' (' + c + ')" aria-pressed="' + (accent === c ? 'true' : 'false') + '" data-testid="set-accent-' + c.replace('#', '').toLowerCase() + '"></button>';
    }
    h += '<label class="swatch-custom' + (customActive ? ' is-active' : '') + '" id="set-accent-custom-wrap" title="Eigene Akzentfarbe" style="' + (customActive ? 'background:' + accent + ';border-color:transparent' : '') + '">' +
      '<input type="color" id="set-accent-custom" value="' + esc(accent.toLowerCase()) + '" aria-label="Eigene Akzentfarbe wählen" data-testid="set-accent-custom"></label>';
    h += '</div></div>';

    h += '<div class="set-block" data-setting="font"><div class="set-row-title">Schriftgröße</div><div class="set-row-desc" style="margin-bottom:8px">Skaliert alle Texte der App.</div>' +
      '<div id="set-font-seg">' + K.ui.segHtml(FONT_OPTIONS, fontValue(s), 'set-font') + '</div></div>';
    h += '</div>';

    // ---- Kalender
    h += '<div class="section-title">Kalender</div><div class="card settings-card">';
    h += '<div class="set-block" data-setting="weekStart"><div class="set-row-title">Wochenstart</div><div class="set-row-desc" style="margin-bottom:8px">Erster Tag in Monats- und Wochenansicht.</div>' +
      '<div id="set-weekstart-seg">' + K.ui.segHtml([{ value: '1', label: 'Montag' }, { value: '0', label: 'Sonntag' }], String(s.weekStart), 'set-weekstart') + '</div></div>';
    h += '<div class="set-block" data-setting="defaultView"><div class="set-row-title">Standardansicht</div><div class="set-row-desc" style="margin-bottom:8px">Ansicht, die beim Öffnen des Kalender-Tabs gestartet wird.</div>' +
      '<div id="set-defaultview-seg">' + K.ui.segHtml([
        { value: 'month', label: 'Monat', icon: 'calendar' },
        { value: 'week', label: 'Woche', icon: 'list' },
        { value: 'day', label: 'Tag', icon: 'clock' }
      ], s.defaultView, 'set-defaultview') + '</div></div>';
    h += '</div>';

    // ---- Benachrichtigungen
    h += '<div class="section-title">Erinnerungen</div><div class="card settings-card">';
    h += '<div class="set-row">' +
      '<div class="grow"><div class="set-row-title">Benachrichtigungen</div><div class="set-row-desc">Lokale Erinnerungen für Termine mit Erinnerungszeit – auch bei geschlossener App.</div></div>' +
      '<label class="switch"><input type="checkbox" id="set-notifications" aria-label="Erinnerungen aktiv" data-testid="set-notifications"' + (Number(s.notifications) ? ' checked' : '') + '><span class="switch-track"></span></label>' +
      '</div>';
    var remOpts = [[0, 'Zum Termin (Startzeit)'], [10, '10 Minuten vorher'], [15, '15 Minuten vorher'], [30, '30 Minuten vorher'], [60, '1 Stunde vorher']];
    var remHtml = '';
    for (var r = 0; r < remOpts.length; r++) remHtml += '<option value="' + remOpts[r][0] + '"' + (Number(s.reminderMinutes) === remOpts[r][0] ? ' selected' : '') + '>' + remOpts[r][1] + '</option>';
    h += '<div class="set-block" style="padding-top:13px"><div class="set-row-title" id="set-standard-reminder-title">Standard-Erinnerung für neue Termine</div>' +
      '<div class="set-row-desc" style="margin-bottom:8px">Wird beim Anlegen eines Termins vorausgewählt und kann dort geändert werden.</div>' +
      '<select class="select" id="set-reminder-minutes" aria-labelledby="set-standard-reminder-title" data-testid="set-reminder-minutes">' + remHtml + '</select>' +
      '<div class="form-hint" style="margin-top:8px">' + (Number(s.notifications) ? 'Benachrichtigungen sind aktiv. Erinnerungen werden offline auf diesem Gerät geplant.' : 'Benachrichtigungen sind ausgeschaltet. Es werden keine Erinnerungen angezeigt.') + '</div>' +
      '</div></div>';

    // ---- Konto
    var roleLabel = u.role === 'admin' ? 'Administrator' : 'Benutzer';
    h += '<div class="section-title">Konto</div><div class="card settings-card">';
    h += '<div class="account-card">' +
      '<div class="avatar" aria-hidden="true">' + esc(U.initials(u.displayName || u.username)) + '</div>' +
      '<div class="grow"><div class="account-name">' + esc(u.displayName || u.username) + '</div>' +
        '<div class="account-meta">@' + esc(u.username) + (u.email ? ' · ' + esc(u.email) : '') + '</div>' +
        '<div style="margin-top:4px"><span class="badge badge-accent" data-testid="settings-role">' + esc(roleLabel) + '</span></div></div>' +
      '</div>';
    h += '<div class="form-hint" style="margin:-2px 0 10px">Angemeldet seit ' + esc(U.formatTimestamp(u.lastLoginAt || U.todayIso())) + ' · Konto erstellt ' + esc(U.formatTimestamp(u.createdAt)) + '</div>';
    h += '<div class="settings-actions">' +
      '<button type="button" class="btn btn-outline btn-block" id="set-import-accounts" data-testid="settings-import-accounts">' + K.icon('upload', 18) + ' Kontodatei importieren</button>' +
      '<button type="button" class="btn btn-outline btn-block" id="set-switch" data-testid="settings-switch">' + K.icon('users', 18) + ' Konto wechseln</button>' +
      '<button type="button" class="btn btn-outline-danger btn-block" id="set-logout" data-testid="settings-logout">' + K.icon('logout', 18) + ' Abmelden</button>' +
      '</div></div>';

    // ---- Daten & Backup
    h += '<div class="section-title">Daten &amp; Backup</div><div class="card settings-card">';
    h += '<div class="set-block"><div class="set-row-title">Backup</div><div class="set-row-desc" style="margin-bottom:10px">Sichere Termine, Notizen und Markierungen als JSON-Datei oder stelle sie wieder her. Backups können im KalenderAdmin-Programm für Statistiken importiert werden (dort werden nur Metadaten gespeichert).</div>' +
      '<div class="stack">' +
      '<button type="button" class="btn btn-outline btn-block" id="backup-export" data-testid="backup-export" style="justify-content:flex-start">' + K.icon('download', 18) + ' Backup exportieren</button>' +
      '<button type="button" class="btn btn-outline btn-block" id="backup-import-open" data-testid="backup-import-open" style="justify-content:flex-start">' + K.icon('upload', 18) + ' Backup importieren</button>' +
      '<button type="button" class="btn btn-outline btn-block" id="ics-export" data-testid="ics-export" style="justify-content:flex-start">' + K.icon('calendar', 18) + ' Termine als ICS exportieren (.ics)</button>' +
      '</div></div></div>';

    // ---- Über
    h += '<div class="section-title">Über</div><div class="card settings-card">';
    h += '<div class="about-box"><div class="logo-mark" data-logo></div><div><div class="about-name">KalenderV1.1</div><div class="about-ver">Version ' + esc(info.version || '1.1.0') + ' · Datenmodell v' + esc(info.dataModelVersion || 1) + '</div></div></div>';
    h += '<p class="about-text">Dein persönlicher Offline-Kalender: Termine, Notizen und farbige Markierungen – übersichtlich in Monats-, Wochen- und Tagesansicht. Alle Daten bleiben lokal in einer SQLite-Datenbank auf diesem Gerät. Keine Cloud, kein Konto, keine Internetberechtigung.</p>';
    h += '<div class="stack" style="padding-bottom:10px">' +
      '<button type="button" class="btn btn-ghost" id="about-github" data-testid="about-github" style="justify-content:flex-start">' + K.icon('github', 18) + ' Projekt auf GitHub</button>' +
      '</div>';
    h += '<p class="about-text" style="border-top:1px solid var(--border);padding-top:10px">Konten werden am Windows-PC mit <b>KalenderAdmin</b> verwaltet und als Kontodatei auf das Gerät übertragen. Die App benötigt keine Internetverbindung.</p>';
    h += '</div>';

    h += '<div style="height:12px"></div></div>';
    return h;
  }

  // ---------------------------------------------------------------- Backup-Import

  function openBackupImportModal() {
    var picked = '';
    var m = K.ui.modal({
      title: 'Backup importieren',
      sub: 'Termine, Notizen & Markierungen wiederherstellen',
      icon: 'upload',
      testid: 'backup-import-modal',
      body:
        '<div id="bkp-error" hidden></div>' +
        '<button type="button" class="drop-zone" id="bkp-pick" style="width:100%" data-testid="backup-import-pick">' + K.icon('file', 22) + '<span><b>Backup-Datei auswählen</b> (.json)</span></button>' +
        '<div class="file-picked" id="bkp-picked" hidden></div>' +
        '<div class="or-line">oder Inhalt einfügen</div>' +
        '<textarea class="textarea" id="bkp-text" rows="4" spellcheck="false" autocomplete="off" placeholder=\'{"format":"kalender-backup","version":1,...}\' data-testid="backup-import-text" style="font-family:ui-monospace,Consolas,monospace;font-size:0.78rem;min-height:82px"></textarea>' +
        '<div style="margin-top:14px"><div class="label" style="margin-bottom:2px">Importmodus</div>' +
        '<div class="radio-list" id="bkp-modes">' +
          '<label class="radio-item is-checked"><input type="radio" name="bkp-mode" value="merge" checked data-testid="backup-mode-merge"><span><span class="radio-title">Zusammenführen (empfohlen)</span><span class="radio-desc">Bestehende Einträge bleiben erhalten; Backup-Einträge werden ergänzt.</span></span></label>' +
          '<label class="radio-item"><input type="radio" name="bkp-mode" value="replace" data-testid="backup-mode-replace"><span><span class="radio-title">Vorhandene Daten ersetzen</span><span class="radio-desc">Alle bisherigen Termine, Notizen und Markierungen dieses Kontos werden vorher gelöscht.</span></span></label>' +
        '</div></div>',
      footer:
        '<button type="button" class="btn btn-secondary" data-role="close">Abbrechen</button>' +
        '<button type="button" class="btn btn-primary" id="bkp-submit" data-testid="backup-import-submit">' + K.icon('download', 18) + ' Importieren</button>'
    });
    var body = m.body;
    var text = body.querySelector('#bkp-text');
    var errBox = body.querySelector('#bkp-error');
    var pickedLabel = body.querySelector('#bkp-picked');
    var pick = body.querySelector('#bkp-pick');
    var submit = m.layer.querySelector('#bkp-submit');
    var modes = body.querySelector('#bkp-modes');

    function showErr(msg) {
      errBox.hidden = false;
      errBox.innerHTML = '<div class="alert alert-danger" style="margin-bottom:12px" role="alert">' + K.icon('alert-circle', 18) + '<span>' + esc(msg) + '</span></div>';
    }
    function clearErr() { errBox.hidden = true; errBox.innerHTML = ''; }
    function mode() {
      var r = body.querySelector('input[name="bkp-mode"]:checked');
      return r ? r.value : 'merge';
    }

    modes.addEventListener('change', function () {
      var items = modes.querySelectorAll('.radio-item');
      for (var i = 0; i < items.length; i++) items[i].classList.toggle('is-checked', !!items[i].querySelector('input:checked'));
    });
    pick.addEventListener('click', function () {
      clearErr();
      pick.disabled = true;
      K.bridge.pickTextFile('kalender-backup.json').then(function (r) {
        pick.disabled = false;
        if (r && r.ok) {
          picked = r.name || 'Backup-Datei';
          text.value = r.content;
          pickedLabel.hidden = false;
          pickedLabel.textContent = '✓ ' + picked + ' ausgewählt';
        } else if (r && !r.cancelled && r.error) showErr(r.error);
      }, function () { pick.disabled = false; showErr('Die Datei konnte nicht gelesen werden.'); });
    });
    text.addEventListener('input', function () { picked = ''; pickedLabel.hidden = true; clearErr(); });

    submit.addEventListener('click', function () {
      clearErr();
      var data = text.value.trim();
      if (!data) { showErr('Bitte wähle eine Backup-Datei aus oder füge den Inhalt ein.'); return; }
      var chosenMode = mode();
      submit.disabled = true;
      submit.innerHTML = '<span class="spinner"></span> Importiere …';
      K.rpc('backup.import', { data: data, mode: chosenMode }).then(function (res) {
        m.close();
        K.ui.toast('Backup importiert: ' + res.events + ' Termine, ' + res.notes + ' Notizen, ' + res.markings + ' Markierungen' + (chosenMode === 'replace' ? ' (ersetzt)' : '') + '.', 'success');
        if (K.calendar && K.calendar.changed) K.calendar.changed();
      }, function (e) {
        submit.disabled = false;
        submit.innerHTML = K.icon('download', 18) + ' Importieren';
        showErr(K.errMsg(e));
      });
    });
    return m;
  }
  settings.openBackupImportModal = openBackupImportModal;

  function exportBackup() {
    var btn = document.getElementById('backup-export');
    if (!btn || btn.disabled) return;
    var idle = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner"></span> Erstelle Backup …';
    K.rpc('backup.export').then(function (data) {
      var json = JSON.stringify(data, null, 2);
      var name = 'kalender-backup-' + K.state.user.username + '-' + U.todayIso() + '.json';
      return K.bridge.saveTextFile(name, 'application/json', json).then(function (r) {
        btn.disabled = false; btn.innerHTML = idle;
        if (r && r.ok) K.ui.toast('Backup gespeichert: ' + (r.name || name), 'success');
        else if (r && r.error) K.ui.toast(r.error, 'error');
      });
    }, function (e) {
      btn.disabled = false; btn.innerHTML = idle;
      K.ui.toast(K.errMsg(e), 'error');
    });
  }

  // ---------------------------------------------------------------- Render & Binden

  var ACCENT_NAMES = {
    '#4F6BED': 'Indigo', '#3B82F6': 'Blau', '#0EA5E9': 'Hellblau', '#14B8A6': 'Türkis',
    '#22C55E': 'Grün', '#84CC16': 'Hellgrün', '#EAB308': 'Gelb', '#F59E0B': 'Orange',
    '#F97316': 'Aprikose', '#EF4444': 'Rot', '#EC4899': 'Pink', '#A855F7': 'Violett',
    '#8B5CF6': 'Lila', '#64748B': 'Grau', '#78716C': 'Braungrau'
  };
  function accentName(hex){ var n = ACCENT_NAMES[String(hex||'').toUpperCase()]; return n || 'Benutzerdefiniert'; }

  settings.render = function (content) {
    var s = cur(), u = K.state.user || {};
    var info = K.bridge.appInfo();
    content.innerHTML = htmlFor(s, u, info);
    K.mountLogos(content);

    // Design
    K.ui.bindSeg(content.querySelector('#set-theme-seg .seg'), function (value) {
      save({ theme: value }, 'Design gespeichert.').catch(onErr);
    });

    // Akzentfarbe
    var accentRow = content.querySelector('#set-accent-row');
    var customInput = content.querySelector('#set-accent-custom');
    var customWrap = content.querySelector('#set-accent-custom-wrap');
    function paintAccent(hex, isCustom) {
      var btns = accentRow.querySelectorAll('.swatch-btn');
      for (var i = 0; i < btns.length; i++) {
        var on = !isCustom && U.normHex(btns[i].getAttribute('data-accent')) === hex;
        btns[i].classList.toggle('is-active', on);
        btns[i].setAttribute('aria-pressed', on ? 'true' : 'false');
      }
      customWrap.classList.toggle('is-active', !!isCustom);
      customWrap.style.background = isCustom ? hex : '';
      customWrap.style.borderColor = isCustom ? 'transparent' : '';
    }
    accentRow.addEventListener('click', function (ev) {
      var t = ev.target;
      while (t && t !== accentRow) {
        if (t.getAttribute && t.getAttribute('data-accent')) {
          var hex = U.normHex(t.getAttribute('data-accent'));
          paintAccent(hex, false);
          save({ accent: hex }, 'Akzentfarbe gespeichert.').catch(onErr);
          return;
        }
        t = t.parentNode;
      }
    });
    var saveCustomAccent = U.debounce(function () {
      var hex = U.normHex(customInput.value);
      if (!hex) return;
      paintAccent(hex, true);
      save({ accent: hex }, 'Akzentfarbe gespeichert.').catch(onErr);
    }, 180);
    customInput.addEventListener('input', function () {
      var hex = U.normHex(customInput.value);
      if (hex) { paintAccent(hex, true); saveCustomAccent(); }
    });

    // Schriftgröße
    K.ui.bindSeg(content.querySelector('#set-font-seg .seg'), function (value) {
      save({ fontScale: Number(value) }, 'Schriftgröße gespeichert.').catch(onErr);
    });

    // Wochenstart
    K.ui.bindSeg(content.querySelector('#set-weekstart-seg .seg'), function (value) {
      save({ weekStart: Number(value) }, 'Wochenstart gespeichert.').catch(onErr);
    });

    // Standardansicht
    K.ui.bindSeg(content.querySelector('#set-defaultview-seg .seg'), function (value) {
      save({ defaultView: value }, 'Standardansicht gespeichert.').then(function () {
        var u = (K.state && K.state.user && (K.state.user.username || K.state.user.displayName)) || '';
        var key = 'kv1.lastView.' + String(u).toLowerCase().replace(/[^a-z0-9._-]/g, '_');
        U.storeSet(key || 'kv1.lastView.anon', value);
        K.state.view = value;
        K.renderTopbar();
      }, onErr);
    });

    // Benachrichtigungen
    var notif = content.querySelector('#set-notifications');
    notif.addEventListener('change', function () {
      if (notif.checked) {
        notif.disabled = true;
        K.bridge.ensureNotificationPermission().then(function (granted) {
          notif.disabled = false;
          if (!granted) {
            notif.checked = false;
            K.ui.toast('Benachrichtigungen sind nicht erlaubt. Bitte erlaube sie in den Android-Einstellungen.', 'error');
            return;
          }
          save({ notifications: true }, 'Erinnerungen aktiviert.').then(function () {
            var c = document.getElementById('content'); if (c && K.state.tab === 'settings') settings.render(c);
          }, onErr);
        });
      } else {
        save({ notifications: false }, 'Erinnerungen deaktiviert.').then(function () {
          var c = document.getElementById('content'); if (c && K.state.tab === 'settings') settings.render(c);
        }, onErr);
      }
    });
    var remSel = content.querySelector('#set-reminder-minutes');
    remSel.addEventListener('change', function () {
      save({ reminderMinutes: Number(remSel.value) }, 'Standard-Erinnerung gespeichert.').catch(onErr);
    });

    // Konto
    var importAcc = content.querySelector('#set-import-accounts');
    if (importAcc) importAcc.addEventListener('click', function () {
      K.accountImportModal(function () {
        K.rpc('auth.status').then(function (st) {
          if (st && st.signedIn && st.user) {
            K.state.user = st.user;
            if (st.settings) K.state.settings = st.settings;
            K.ui.toast('Kontodatei importiert. Dein Konto ist weiterhin aktiv.', 'success');
            K.settings.render(content);
          } else {
            K.state.user = null;
            K.ui.closeAllModals();
            try { K.bridge.syncReminders([]).catch(function () {}); } catch (e) { /* egal */ }
            K.renderLogin('Dein Konto wurde über die Kontodatei deaktiviert. Bitte melde dich erneut an.');
          }
        }, function (e) {
          K.ui.toast(K.errMsg(e), 'error');
        });
      });
    });

    content.querySelector('#set-switch').addEventListener('click', function () {
      K.ui.confirm({
        title: 'Konto wechseln?', icon: 'users', confirmLabel: 'Konto wechseln',
        message: 'Du wirst abgemeldet und kannst dich mit einem anderen Konto anmelden. Alle Daten bleiben in ihren Konten lokal gespeichert.'
      }).then(function (ok) { if (ok) K.logout('switched'); });
    });
    content.querySelector('#set-logout').addEventListener('click', function () {
      K.ui.confirm({
        title: 'Abmelden?', icon: 'logout', confirmLabel: 'Abmelden',
        message: 'Möchtest du dich abmelden? Deine Daten bleiben lokal in deinem Konto gespeichert.'
      }).then(function (ok) { if (ok) K.logout('logout'); });
    });

    // Backup
    content.querySelector('#backup-export').addEventListener('click', exportBackup);
    content.querySelector('#backup-import-open').addEventListener('click', function () { openBackupImportModal(); });
    var icsBtn = content.querySelector('#ics-export');
    if (icsBtn) icsBtn.addEventListener('click', function () {
      icsBtn.disabled = true;
      K.rpc('ics.export', {}).then(function (res) {
        var filename = res.filename || ('kalender-termine-' + ((K.state.user && K.state.user.username) || 'benutzer') + '-' + K.util.todayIso() + '.ics');
        var mime = res.mime || 'text/calendar';
        var contentText = res.content || '';
        return K.bridge.saveTextFile(filename, mime, contentText).then(function (r) {
          icsBtn.disabled = false;
          if (r && r.cancelled) return;
          K.ui.toast('ICS-Export gespeichert (' + Number(res.count || 0) + ' Termine).', 'success');
        });
      }, function (e) {
        icsBtn.disabled = false;
        K.ui.toast(K.errMsg(e), 'error');
      });
    });

    // Über
    content.querySelector('#about-github').addEventListener('click', function () {
      K.bridge.openUrl('https://github.com/PanikSeb145/KalenderV1.0');
    });
  };
})();
