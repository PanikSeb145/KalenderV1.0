/* KalenderV1.0 – App-Steuerung: Boot, Anmeldung, Kontenimport, Rahmen, Startseite */
(function () {
  'use strict';
  var K = window.K = window.K || {};
  var U = K.util;
  var esc = U.esc;

  var DEFAULT_SETTINGS = { theme: 'system', accent: '#4F6BED', fontScale: 1.0, weekStart: 1, defaultView: 'month', notifications: 1, reminderMinutes: 15 };

  var state = K.state = {
    status: null,
    user: null,
    settings: DEFAULT_SETTINGS,
    tab: 'home',
    view: 'month',
    anchor: U.todayIso(),
    selectionMode: false,
    selected: {},
    drawerOpen: false
  };

  // ---------------------------------------------------------------- RPC

  K.rpc = function (action, payload) {
    return K.bridge.rpc(action, payload || {}).then(function (env) {
      if (env && env.ok === true) return env.data || {};
      var err = new Error((env && env.error) ? env.error : 'Unbekannter Fehler.');
      err.userFacing = true;
      throw err;
    });
  };

  function errMsg(e) {
    if (e && e.message) return e.message;
    return 'Es ist ein Fehler aufgetreten. Bitte versuche es erneut.';
  }
  K.errMsg = errMsg;

  // ---------------------------------------------------------------- Darstellung / Theme

  function effectiveTheme(settings) {
    var t = settings.theme || 'system';
    if (t === 'system') {
      try {
        if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) return 'dark';
      } catch (e) { /* egal */ }
      return 'light';
    }
    return t === 'dark' ? 'dark' : 'light';
  }

  K.applyVisuals = function (settings, skipStore) {
    var s = settings || DEFAULT_SETTINGS;
    var theme = effectiveTheme(s);
    var root = document.documentElement;
    root.setAttribute('data-theme', theme);
    var accent = U.normHex(s.accent) || '#4F6BED';
    var rgb = U.hexToRgb(accent);
    root.style.setProperty('--accent', accent);
    root.style.setProperty('--accent-rgb', rgb.join(', '));
    root.style.setProperty('--accent-ink', U.colorInk(accent));
    var scale = Number(s.fontScale) || 1;
    root.style.fontSize = (16 * scale).toFixed(2) + 'px';
    var bg = theme === 'dark' ? '#0D0F15' : '#F3F4F9';
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', bg);
    K.bridge.setChrome(bg, theme === 'dark', accent);
    if (!skipStore) {
      try { U.storeSet('kv1.visuals', JSON.stringify({ theme: s.theme, accent: accent, fontScale: scale })); } catch (e) { /* egal */ }
    }
  };

  function bootVisuals() {
    try {
      var cached = JSON.parse(U.storeGet('kv1.visuals', 'null'));
      if (cached) K.applyVisuals(cached, true);
      else K.applyVisuals(DEFAULT_SETTINGS, true);
    } catch (e) { K.applyVisuals(DEFAULT_SETTINGS, true); }
  }

  try {
    if (window.matchMedia) {
      var mq = window.matchMedia('(prefers-color-scheme: dark)');
      var onScheme = function () {
        if (state.user && state.settings && (state.settings.theme || 'system') === 'system') K.applyVisuals(state.settings, true);
      };
      if (mq.addEventListener) mq.addEventListener('change', onScheme);
      else if (mq.addListener) mq.addListener(onScheme);
    }
  } catch (e) { /* egal */ }

  // ---------------------------------------------------------------- Fehlerbildschirm

  function renderFatal(message) {
    var app = document.getElementById('app');
    app.innerHTML = '<div class="screen-login"><div class="login-wrap"><div class="login-card" style="text-align:center">' +
      '<div class="empty-ico" style="margin:0 auto 10px">' + K.icon('alert', 22) + '</div>' +
      '<h2>Etwas ist schiefgelaufen</h2><p class="login-sub" style="margin-top:6px">' + esc(message || 'Die App konnte nicht gestartet werden.') + '</p>' +
      '<button type="button" class="btn btn-primary btn-block" id="fatal-retry">Erneut versuchen</button></div></div></div>';
    var b = document.getElementById('fatal-retry');
    if (b) b.addEventListener('click', function () { boot(); });
  }

  // ---------------------------------------------------------------- Anmeldung

  function infoSetupModal() {
    K.ui.modal({
      title: 'Offline-Einrichtung',
      icon: 'shield',
      centered: true,
      testid: 'setup-info',
      body:
        '<div class="stack" style="gap:12px;font-size:0.92rem;color:var(--text-2);line-height:1.5">' +
        '<p><b>1. Konten anlegen:</b> Der Administrator legt am Windows-PC mit <b>KalenderAdmin</b> Konten an und exportiert eine <b>Kontodatei</b> (JSON).</p>' +
        '<p><b>2. Kontodatei übertragen:</b> Die Datei wird auf das Gerät kopiert (z. B. per USB, Messenger oder Cloud) und hier über <b>„Kontodatei importieren“</b> eingelesen.</p>' +
        '<p><b>3. Anmelden &amp; loslegen:</b> Jedes Konto hat ein eigenes Passwort und einen eigenen, getrennten Kalender. Alle Daten bleiben offline auf diesem Gerät.</p>' +
        '<div class="alert alert-info" style="margin:0">' + K.icon('wifi-off', 18) + '<span>Kein Konto nötig, keine Cloud: Die App benötigt keine Internetverbindung.</span></div>' +
        '</div>',
      footer: '<button type="button" class="btn btn-primary" data-role="close">Verstanden</button>'
    });
  }

  function accountImportModal(onDone) {
    var picked = '';
    var m = K.ui.modal({
      title: 'Kontodatei importieren',
      sub: 'Konten vom Administrator übernehmen',
      icon: 'upload',
      centered: false,
      testid: 'account-import-modal',
      body:
        '<div class="alert alert-info">' + K.icon('info', 18) + '<span>Die Datei enthält nur Kontostammdaten und gehashte Passwörter. Bestehende Konten werden aktualisiert, nicht mehr enthaltene Konten werden deaktiviert (ihre Daten bleiben erhalten).</span></div>' +
        '<button type="button" class="drop-zone" id="acc-pick" style="width:100%" data-testid="account-import-pick">' +
          K.icon('file', 22) + '<span><b>Kontodatei auswählen</b> (.json)</span>' +
        '</button>' +
        '<div class="file-picked" id="acc-picked" hidden></div>' +
        '<div class="or-line">oder Inhalt einfügen</div>' +
        '<textarea class="textarea" id="acc-text" rows="5" spellcheck="false" autocomplete="off" placeholder=\'{"format":"kalender-accounts","version":1,"accounts":[...]}\' data-testid="account-import-text" style="font-family:ui-monospace,Consolas,monospace;font-size:0.8rem;min-height:92px"></textarea>' +
        '<div id="acc-error" style="margin-top:10px" hidden></div>',
      footer:
        '<button type="button" class="btn btn-secondary" data-role="close">Abbrechen</button>' +
        '<button type="button" class="btn btn-primary" id="acc-submit" data-testid="account-import-submit">' + K.icon('download', 18) + ' Importieren</button>'
    });
    var text = m.body.querySelector('#acc-text');
    var errBox = m.body.querySelector('#acc-error');
    var pickedLabel = m.body.querySelector('#acc-picked');
    var submit = m.layer.querySelector('#acc-submit');
    var pick = m.body.querySelector('#acc-pick');

    function showErr(msg) {
      errBox.hidden = false;
      errBox.innerHTML = '<div class="alert alert-danger" style="margin:0" data-testid="account-import-error">' + K.icon('alert-circle', 18) + '<span>' + esc(msg) + '</span></div>';
    }
    function clearErr() { errBox.hidden = true; errBox.innerHTML = ''; }

    pick.addEventListener('click', function () {
      clearErr();
      pick.disabled = true;
      K.bridge.pickTextFile('kalender-accounts.json').then(function (r) {
        pick.disabled = false;
        if (r && r.ok) {
          picked = r.name || 'Kontodatei';
          text.value = r.content;
          pickedLabel.hidden = false;
          pickedLabel.textContent = '✓ ' + picked + ' ausgewählt';
        } else if (r && !r.cancelled && r.error) {
          showErr(r.error);
        }
      }, function () { pick.disabled = false; showErr('Die Datei konnte nicht gelesen werden.'); });
    });
    text.addEventListener('input', function () { picked = ''; pickedLabel.hidden = true; clearErr(); });

    submit.addEventListener('click', function () {
      clearErr();
      var data = text.value.trim();
      if (!data) { showErr('Bitte wähle eine Kontodatei aus oder füge den Inhalt ein.'); return; }
      submit.disabled = true;
      submit.innerHTML = '<span class="spinner"></span> Importiere …';
      K.rpc('accounts.import', { data: data }).then(function (res) {
        m.close();
        var summary = res.total + ' Konten übernommen (' + res.added + ' neu, ' + res.updated + ' aktualisiert' + (res.disabled ? ', ' + res.disabled + ' deaktiviert' : '') + ').';
        K.ui.toast(summary, 'success');
        if (onDone) onDone(res);
      }, function (e) {
        submit.disabled = false;
        submit.innerHTML = K.icon('download', 18) + ' Importieren';
        showErr(errMsg(e));
      });
    });
  }

  function renderLogin(notice) {
    state.user = null;
    state.tab = 'home';
    K.ui.closeAllModals();
    var app = document.getElementById('app');
    var st = state.status || { hasAccounts: false, totalAccounts: 0, activeAccounts: 0, version: '1.1.0' };
    var hasAccounts = !!st.hasAccounts;
    var info = K.bridge.appInfo();

    app.innerHTML =
      '<div class="screen-login">' +
        '<div class="login-wrap">' +
          '<div class="login-hero">' +
            '<div class="logo-mark" data-logo></div>' +
            '<h1>KalenderV1.1</h1>' +
            '<p>Dein persönlicher Offline-Kalender</p>' +
          '</div>' +
          '<div class="login-card">' +
            '<h2>Anmelden</h2>' +
            '<p class="login-sub" data-testid="login-accounts-hint">' + (hasAccounts
              ? (st.activeAccounts === 1 ? '1 aktives Konto auf diesem Gerät' : st.activeAccounts + ' aktive Konten auf diesem Gerät')
              : 'Noch keine Konten auf diesem Gerät') + '</p>' +
            (hasAccounts ? '' :
              '<div class="alert alert-info" data-testid="login-no-accounts">' + K.icon('info', 18) +
              '<span>Importiere zuerst die <b>Kontodatei</b>, die du von deinem Administrator erhalten hast.</span></div>') +
            '<div id="login-error" hidden></div>' +
            '<form id="login-form" novalidate autocomplete="on">' +
              '<div class="field">' +
                '<label class="label" for="login-identifier">Benutzername oder E-Mail</label>' +
                '<input class="input" id="login-identifier" name="username" type="text" inputmode="email" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="z. B. anna oder anna@example.de" data-testid="login-identifier">' +
              '</div>' +
              '<div class="field">' +
                '<label class="label" for="login-password">Passwort</label>' +
                '<div class="input-wrap">' +
                  '<input class="input" id="login-password" name="password" type="password" autocomplete="current-password" placeholder="Dein Passwort" data-testid="login-password" style="padding-right:54px">' +
                  '<button type="button" class="input-affix" id="login-eye" aria-label="Passwort anzeigen" data-testid="login-eye">' + K.icon('eye', 20) + '</button>' +
                '</div>' +
              '</div>' +
              '<label class="checkbox-row" style="margin:-2px 0 12px">' +
                '<input type="checkbox" id="login-remember" checked data-testid="login-remember">' +
                '<span>Auf diesem Gerät angemeldet bleiben</span>' +
              '</label>' +
              '<button type="submit" class="btn btn-primary btn-block" id="login-submit" data-testid="login-submit">Anmelden</button>' +
            '</form>' +
          '</div>' +
          '<div class="login-links">' +
            '<button type="button" class="btn-link" id="login-import" data-testid="import-accounts-open">' + K.icon('upload', 17) + ' Kontodatei importieren</button>' +
            '<button type="button" class="btn-link" id="login-info" data-testid="setup-info-open">' + K.icon('info', 17) + ' So funktioniert die Offline-Einrichtung</button>' +
          '</div>' +
          '<div class="login-foot"><span>Version ' + esc(info.version || '1.1.0') + '</span><span class="sep">·</span><span>Offline</span><span class="sep">·</span><span>Lokale Daten</span></div>' +
        '</div>' +
      '</div>';

    K.mountLogos(app);

    var form = document.getElementById('login-form');
    var idInput = document.getElementById('login-identifier');
    var pwInput = document.getElementById('login-password');
    var remember = document.getElementById('login-remember');
    var submit = document.getElementById('login-submit');
    var errBox = document.getElementById('login-error');
    var eye = document.getElementById('login-eye');

    function showError(msg) {
      errBox.hidden = false;
      errBox.innerHTML = '<div class="alert alert-danger" role="alert" data-testid="login-error">' + K.icon('alert-circle', 18) + '<span>' + esc(msg) + '</span></div>';
    }
    function clearError() { errBox.hidden = true; errBox.innerHTML = ''; }
    function markInvalid(el, bad) {
      if (bad) el.classList.add('is-invalid'); else el.classList.remove('is-invalid');
    }

    idInput.addEventListener('input', function () { clearError(); markInvalid(idInput, false); });
    pwInput.addEventListener('input', function () { clearError(); markInvalid(pwInput, false); });

    eye.addEventListener('click', function () {
      var show = pwInput.type === 'password';
      pwInput.type = show ? 'text' : 'password';
      eye.innerHTML = K.icon(show ? 'eye-off' : 'eye', 20);
      eye.setAttribute('aria-label', show ? 'Passwort verbergen' : 'Passwort anzeigen');
    });

    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      clearError();
      var identifier = idInput.value.trim();
      var password = pwInput.value;
      var bad = false;
      if (!identifier) { markInvalid(idInput, true); bad = true; }
      if (!password) { markInvalid(pwInput, true); bad = true; }
      if (bad) {
        showError(!identifier && !password ? 'Bitte gib Benutzername und Passwort ein.' : !identifier ? 'Bitte gib deinen Benutzernamen oder deine E-Mail-Adresse ein.' : 'Bitte gib dein Passwort ein.');
        if (!identifier) idInput.focus(); else pwInput.focus();
        return;
      }
      submit.disabled = true;
      submit.innerHTML = '<span class="spinner"></span> Anmelden …';
      K.rpc('auth.login', { identifier: identifier, password: password, remember: !!remember.checked }).then(function (data) {
        submit.disabled = false;
        submit.textContent = 'Anmelden';
        pwInput.value = '';
        var first = String((data.user && data.user.displayName) || identifier).split(/\s+/)[0];
        K.enterApp(data.user, data.settings);
        K.ui.toast('Willkommen, ' + first + '!', 'success');
        K.syncReminders();
      }, function (e) {
        submit.disabled = false;
        submit.textContent = 'Anmelden';
        showError(errMsg(e));
        pwInput.classList.add('is-invalid');
        pwInput.focus();
        pwInput.select();
      });
    });

    document.getElementById('login-import').addEventListener('click', function () {
      accountImportModal(function () {
        K.rpc('auth.status').then(function (st) {
          state.status = st;
          renderLogin();
        }, function (e) { K.ui.toast(errMsg(e), 'error'); });
      });
    });
    document.getElementById('login-info').addEventListener('click', infoSetupModal);

    if (notice === 'logout') K.ui.toast('Du wurdest abgemeldet.', 'success');
    else if (notice === 'switched') K.ui.toast('Konto gewechselt. Melde dich mit einem anderen Konto an.', 'success');
    else if (notice && typeof notice === 'string') {
      var loginErr = document.getElementById('login-error');
      if (loginErr) {
        loginErr.hidden = false;
        loginErr.innerHTML = '<div class="alert alert-info" style="margin-bottom:12px" role="status">' + K.icon('info', 18) + '<span>' + esc(notice) + '</span></div>';
      }
      K.ui.toast(notice, 'info');
    }
  }

  // ---------------------------------------------------------------- Rahmen (Shell)

  function drawerHtml() {
    var u = state.user || {};
    var info = K.bridge.appInfo();
    var role = u.role === 'admin' ? '<span class="role-badge">' + K.icon('shield', 11) + ' Administrator</span>' : '';
    function item(id, label, icon) {
      return '<button type="button" class="nav-item' + (state.tab === id ? ' is-active' : '') + '" data-nav="' + id + '" data-testid="nav-' + id + '">' +
        '<span class="nav-ico">' + K.icon(icon, 21) + '</span><span>' + esc(label) + '</span></button>';
    }
    return drawerShellHtml(u, role, info);
  }

  function drawerShellHtml(u, role, info) {
    return drawerInner(u, role, info);
  }

  function drawerInner(u, role, info) {
    return '<div class="drawer-head">' +
        '<div class="avatar" aria-hidden="true">' + esc(U.initials(u.displayName || u.username)) + '</div>' +
        '<div class="drawer-user">' +
          '<div class="drawer-name">' + esc(u.displayName || u.username || '') + '</div>' +
          '<div class="drawer-handle">@' + esc(u.username || '') + (u.email ? ' · ' + esc(u.email) : '') + '</div>' +
          role +
        '</div>' +
        '<button type="button" class="icon-btn" id="drawer-close" aria-label="Menü schließen" style="margin-left:auto;align-self:flex-start">' + K.icon('x', 20) + '</button>' +
      '</div>' +
      '<nav class="drawer-nav" aria-label="Hauptnavigation">' +
        navItem('home', 'Startseite', 'home', 'Übersicht & nächster Monat') +
        navItem('calendar', 'Kalender', 'calendar-days', 'Termine, Notizen & Markierungen') +
        navItem('search', 'Suche', 'search', 'Kalender durchsuchen') +
        '<div class="nav-sep"></div>' +
        navItem('settings', 'Einstellungen', 'settings', 'Design, Konto & Backup') +
      '</nav>' +
      '<div class="drawer-foot">' +
        '<div class="drawer-foot-row">' +
          '<span class="version-pill" data-testid="drawer-version">v' + esc(info.version || '1.1.0') + '</span>' +
          '<span class="offline-note">' + K.icon('wifi-off', 15) + ' Offline · Lokale Daten</span>' +
        '</div>' +
        '<div class="row" style="gap:8px">' +
          '<button type="button" class="btn btn-outline btn-sm grow" id="drawer-switch" data-testid="switch-account-btn">' + K.icon('users', 16) + ' Konto wechseln</button>' +
          '<button type="button" class="btn btn-ghost btn-sm" id="drawer-logout" data-testid="logout-btn" style="color:var(--danger)">' + K.icon('logout', 16) + ' Abmelden</button>' +
        '</div>' +
      '</div>';
  }

  function navItem(id, label, icon, desc) {
    return '<button type="button" class="nav-item' + (state.tab === id ? ' is-active' : '') + '" data-nav="' + id + '" data-testid="nav-' + id + '">' +
      '<span class="nav-ico">' + K.icon(icon, 21) + '</span>' +
      '<span class="grow" style="display:flex;flex-direction:column;align-items:flex-start"><span>' + esc(label) + '</span>' +
      '<span style="font-size:0.72rem;font-weight:500;color:var(--muted)">' + esc(desc) + '</span></span></button>';
  }

  function renderShell() {
    var app = document.getElementById('app');
    app.innerHTML =
      '<div class="drawer-scrim" id="drawer-scrim"></div>' +
      '<aside class="drawer" id="drawer" data-testid="drawer" aria-hidden="true" aria-label="Menü">' + drawerHtml() + '</aside>' +
      '<div class="shell">' +
        '<header class="topbar" id="topbar"></header>' +
        '<main class="content" id="content" tabindex="-1"></main>' +
        '<div id="fab-root"></div>' +
        '<div id="selbar-root"></div>' +
      '</div>';

    // Drawer-Ereignisse
    document.getElementById('drawer-scrim').addEventListener('click', closeDrawer);
    document.getElementById('drawer-close').addEventListener('click', closeDrawer);
    document.getElementById('drawer').addEventListener('click', function (ev) {
      var t = ev.target;
      while (t && t.id !== 'drawer') {
        if (t.getAttribute && t.getAttribute('data-nav')) {
          setTab(t.getAttribute('data-nav'));
          closeDrawer();
          return;
        }
        t = t.parentNode;
      }
    });
    document.getElementById('drawer-logout').addEventListener('click', function () { confirmLogout(false); });
    document.getElementById('drawer-switch').addEventListener('click', function () { confirmLogout(true); });

    var content = document.getElementById('content');
    content.addEventListener('scroll', function () {
      var tb = document.getElementById('topbar');
      if (tb) tb.classList.toggle('is-scrolled', content.scrollTop > 4);
    });

    renderTopbar();
    renderTab();
  }

  var drawerPrevFocus = null;
  function drawerFocusables() {
    var d = document.getElementById('drawer');
    if (!d) return [];
    var nodes = d.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])');
    var out = [];
    for (var i = 0; i < nodes.length; i++) out.push(nodes[i]);
    return out;
  }
  function openDrawer() {
    drawerPrevFocus = document.activeElement;
    state.drawerOpen = true;
    var d = document.getElementById('drawer'), s = document.getElementById('drawer-scrim');
    if (d) { d.classList.add('is-open'); d.setAttribute('aria-hidden', 'false'); }
    if (s) s.classList.add('is-open');
    setTimeout(function () {
      var f = drawerFocusables();
      if (f.length) { try { f[0].focus(); } catch (e) {} }
    }, 0);
  }
  function closeDrawer() {
    state.drawerOpen = false;
    var d = document.getElementById('drawer'), s = document.getElementById('drawer-scrim');
    if (d) { d.classList.remove('is-open'); d.setAttribute('aria-hidden', 'true'); }
    if (s) s.classList.remove('is-open');
    try {
      if (drawerPrevFocus && drawerPrevFocus.focus && document.contains(drawerPrevFocus)) drawerPrevFocus.focus();
    } catch (e) { /* egal */ }
    drawerPrevFocus = null;
  }
  document.addEventListener('keydown', function (ev) {
    if (!state.drawerOpen) return;
    if (ev.key === 'Escape' || ev.key === 'Esc') { ev.preventDefault(); closeDrawer(); return; }
    if (ev.key !== 'Tab') return;
    var f = drawerFocusables();
    if (!f.length) { ev.preventDefault(); return; }
    var first = f[0], last = f[f.length - 1];
    if (ev.shiftKey) {
      if (document.activeElement === first || document.activeElement === document.body) { ev.preventDefault(); last.focus(); }
    } else {
      if (document.activeElement === last) { ev.preventDefault(); first.focus(); }
    }
  });

  function confirmLogout(switching) {
    closeDrawer();
    K.ui.confirm({
      title: switching ? 'Konto wechseln?' : 'Abmelden?',
      message: switching
        ? 'Du wirst abgemeldet und kannst dich mit einem anderen Konto anmelden. Alle Daten bleiben in ihren Konten lokal gespeichert.'
        : 'Möchtest du dich abmelden? Deine Daten bleiben lokal in deinem Konto gespeichert.',
      confirmLabel: switching ? 'Konto wechseln' : 'Abmelden',
      danger: false,
      icon: switching ? 'users' : 'logout'
    }).then(function (ok) {
      if (!ok) return;
      K.logout(switching ? 'switched' : 'logout');
    });
  }

  K.logout = function (notice) {
    return K.rpc('auth.logout').then(function () {
      state.user = null;
      state.selectionMode = false;
      state.selected = {};
      // Geplante Erinnerungen des abgemeldeten Kontos sofort entfernen
      try { K.bridge.syncReminders([]); } catch (e) { /* egal */ }
      try {
      U.storeRemove(viewStoreKey('lastView'));
      U.storeRemove(viewStoreKey('lastAnchor'));
      // Alt-Schluessel (V1.0 global) ebenfalls entfernen
      U.storeRemove('kv1.lastView');
      U.storeRemove('kv1.lastAnchor');
    } catch (e) { /* egal */ }
      return K.rpc('auth.status').then(function (st) {
        state.status = st;
        renderLogin(notice ? notice : null);
      });
    }, function (e) {
      K.ui.toast(errMsg(e), 'error');
    });
  };

  function viewStoreKey(suffix) {
    var u = (state && state.user && (state.user.username || state.user.displayName)) || '';
    var name = String(u).toLowerCase().replace(/[^a-z0-9._-]/g, '_');
    return 'kv1.' + suffix + '.' + (name || 'anon');
  }

  K.enterApp = function (user, settings) {
    state.user = user;
    state.settings = normalizeSettings(settings);
    state.status = null;
    K.applyVisuals(state.settings);
    var allowed = { month: 1, week: 1, day: 1 };
    var savedView = U.storeGet(viewStoreKey('lastView'), '');
    state.view = allowed[savedView] ? savedView : (allowed[state.settings.defaultView] ? state.settings.defaultView : 'month');
    var savedAnchor = U.storeGet(viewStoreKey('lastAnchor'), '');
    state.anchor = /^\d{4}-\d{2}-\d{2}$/.test(savedAnchor) && !isNaN(U.parseIso(savedAnchor).getTime()) ? savedAnchor : U.todayIso();
    state.tab = 'home';
    state.selectionMode = false;
    state.selected = {};
    K.ui.closeAllModals();
    renderShell();
    applyPendingDate();
  };

  var pendingOpenDate = null;
  function applyPendingDate() {
    if (!pendingOpenDate || !state.user) return;
    var d = pendingOpenDate;
    pendingOpenDate = null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(d)) K.goToDate(d, 'day');
  }

  K.normalizeSettings = normalizeSettings;
  function normalizeSettings(s) {
    var out = {};
    for (var k in DEFAULT_SETTINGS) if (DEFAULT_SETTINGS.hasOwnProperty(k)) out[k] = (s && s[k] !== undefined && s[k] !== null) ? s[k] : DEFAULT_SETTINGS[k];
    out.fontScale = Number(out.fontScale) || 1;
    out.weekStart = Number(out.weekStart) === 0 ? 0 : 1;
    out.notifications = Number(out.notifications) === 0 ? 0 : 1;
    out.theme = (out.theme === 'light' || out.theme === 'dark') ? out.theme : 'system';
    out.defaultView = ({ month: 1, week: 1, day: 1 })[out.defaultView] ? out.defaultView : 'month';
    return out;
  }

  K.setSettings = function (settings) {
    state.settings = normalizeSettings(settings);
    K.applyVisuals(state.settings);
  };

  K.setUser = function (user) { if (user) state.user = user; };

  // ---------------------------------------------------------------- Topbar & Tabs

  function renderTopbar() {
    var tb = document.getElementById('topbar');
    if (!tb) return;
    var title = 'Startseite', sub = '';
    var actions = '';
    var u = state.user || {};
    if (state.tab === 'home') {
      title = 'Startseite';
      sub = u.displayName || '';
      actions = '<button type="button" class="icon-btn" id="tb-search" aria-label="Suche" data-testid="topbar-search">' + K.icon('search', 21) + '</button>';
    } else if (state.tab === 'calendar') {
      title = 'Kalender';
      sub = state.view === 'month' ? U.formatMonthYear(state.anchor) : state.view === 'week' ? 'Woche ' + U.isoWeekNumber(U.startOfWeek(state.anchor, state.settings.weekStart)) : U.formatDayMedium(state.anchor);
      var on = state.selectionMode;
      actions = (state.view !== 'day' ? '<button type="button" class="icon-btn' + (on ? ' is-active-toggle' : '') + '" id="tb-multi" aria-label="Mehrfachauswahl" aria-pressed="' + (on ? 'true' : 'false') + '" data-testid="multi-toggle" style="' + (on ? 'background:rgba(var(--accent-rgb),0.13);color:var(--accent)' : '') + '">' + K.icon('check-square', 21) + '</button>' : '') +
        '<button type="button" class="icon-btn" id="tb-search" aria-label="Suche" data-testid="topbar-search">' + K.icon('search', 21) + '</button>';
    } else if (state.tab === 'search') {
      title = 'Suche';
      sub = 'Termine, Notizen & Markierungen';
    } else {
      title = 'Einstellungen';
      sub = 'Konto, Design & Daten';
    }
    tb.innerHTML =
      '<button type="button" class="icon-btn" id="tb-menu" aria-label="Menü öffnen" data-testid="drawer-toggle">' + K.icon('menu', 23) + '</button>' +
      '<div class="topbar-title-wrap"><div class="topbar-title">' + esc(title) + '</div>' + (sub ? '<div class="topbar-sub">' + esc(sub) + '</div>' : '') + '</div>' +
      '<div class="topbar-actions">' + actions + '</div>';
    tb.classList.toggle('is-scrolled', (document.getElementById('content') || {}).scrollTop > 4);

    document.getElementById('tb-menu').addEventListener('click', openDrawer);
    var sBtn = document.getElementById('tb-search');
    if (sBtn) sBtn.addEventListener('click', function () { setTab('search'); });
    var mBtn = document.getElementById('tb-multi');
    if (mBtn) mBtn.addEventListener('click', function () {
      if (K.calendar && K.calendar.toggleSelectionMode) K.calendar.toggleSelectionMode();
    });
  }
  K.renderTopbar = renderTopbar;

  function setTab(tab) {
    if (tab !== 'calendar' && state.selectionMode) {
      state.selectionMode = false;
      state.selected = {};
    }
    state.tab = tab;
    closeDrawer();
    var c = document.getElementById('content');
    if (c) c.scrollTop = 0;
    renderTopbar();
    renderTab();
  }
  K.setTab = setTab;

  K.setView = function (view, anchor) {
    var allowed = { month: 1, week: 1, day: 1 };
    if (!allowed[view]) view = 'month';
    state.view = view;
    if (anchor) state.anchor = anchor;
    if (state.tab !== 'calendar') state.tab = 'calendar';
    U.storeSet(viewStoreKey('lastView'), state.view);
    U.storeSet(viewStoreKey('lastAnchor'), state.anchor);
    renderTopbar();
    renderTab();
  };

  K.goToDate = function (date, view) {
    var targetView = view || 'day';
    K.setView(targetView, date);
  };

  function renderTab() {
    var content = document.getElementById('content');
    if (!content) return;
    var fab = document.getElementById('fab-root');
    var sel = document.getElementById('selbar-root');
    if (fab) fab.innerHTML = '';
    if (sel) sel.innerHTML = '';
    content.className = 'content';
    content.innerHTML = '<div style="display:flex;justify-content:center;padding:48px 0"><span class="spinner" style="color:var(--accent);width:26px;height:26px"></span></div>';
    var tab = state.tab;
    if (tab === 'home') renderHome(content);
    else if (tab === 'calendar' && K.calendar) K.calendar.render(content);
    else if (tab === 'search' && K.calendar) K.calendar.renderSearch(content);
    else if (tab === 'settings' && K.settings) K.settings.render(content);
  }
  K.renderTab = renderTab;
  K.refreshTab = renderTab;

  // ---------------------------------------------------------------- Startseite

  function renderHome(content) {
    K.rpc('home.get').then(function (data) {
      if (state.tab !== 'home') return;
      content.innerHTML = homeHtml(data);
      var goto = content.querySelectorAll('[data-goto-date]');
      for (var i = 0; i < goto.length; i++) {
        goto[i].addEventListener('click', function () {
          var d = this.getAttribute('data-goto-date');
          if (d) K.goToDate(d, 'day');
        });
        goto[i].addEventListener('keydown', function (ev) {
          if (ev.key === 'Enter' || ev.key === ' ') {
            var d = this.getAttribute('data-goto-date');
            if (d) { ev.preventDefault(); K.goToDate(d, 'day'); }
          }
        });
      }
    }, function (e) {
      if (state.tab !== 'home') return;
      if (isAuthError(e)) return; // Backend hat ggf. Sitzung beendet -> Logout erzwingen
      content.innerHTML = errorBoxHtml(errMsg(e), 'home-retry');
      var r = document.getElementById('home-retry');
      if (r) r.addEventListener('click', function () { renderTab(); });
    });
  }

  K.homeHtml = function (data) { return homeHtml(data); };

  function homeHtml(data) {
    var today = data.today || U.todayIso();
    var now = new Date();
    var u = state.user || {};
    var nextMonth = data.nextMonth || { year: now.getFullYear(), month: now.getMonth() + 1, markings: [], events: [], notes: [] };
    var monthLabel = U.monthName(nextMonth.month - 1) + ' ' + nextMonth.year;
    var stats = data.stats || { events: 0, notes: 0, markings: 0, markedDays: 0 };
    var upcoming = data.upcoming || [];
    var html = '';

    html += '<div class="content-inner">';
    html += '<div class="greeting"><h1>' + esc(U.greeting(now.getHours())) + ', ' + esc(u.displayName || u.username || '') + '</h1>' +
      '<p>Heute ist ' + esc(U.formatDayLong(today)) + '</p></div>';

    // Heute (Nur-Lese-Kompaktkarte)
    var todaySummary = data.todaySummary || { date: today, events: [], notes: [], markings: [] };
    var tEvs = todaySummary.events || [];
    var tNotes = todaySummary.notes || [];
    var tMarks = todaySummary.markings || [];
    var tTotal = tEvs.length + tNotes.length + tMarks.length;
    html += '<section class="card home-card today-card" aria-label="Heute auf einen Blick" data-testid="home-today">';
    html += '<div class="today-card-head"><div><div class="hero-kicker">Heute auf einen Blick</div><h2 class="today-card-title">' + esc(U.formatDayLong(today)) + '</h2>' +
      '<div class="today-card-sub">' + (tTotal === 0 ? 'Heute ist nichts eingetragen.' : (tTotal + ' ' + (tTotal === 1 ? 'Eintrag' : 'Einträge') + ' für heute')) + '</div></div>' +
      '<span class="readonly-badge">' + K.icon('lock', 13) + ' Nur Lesen</span></div>';
    if (tTotal === 0) {
      html += '<div class="today-empty" data-testid="home-today-empty">Freier Tag – keine Termine, Notizen oder Markierungen.</div>';
    } else {
      html += '<div class="today-list">';
      for (var te = 0; te < tEvs.length; te++) {
        var tev = tEvs[te];
        var tdot = U.normHex(tev.color) || '#4F6BED';
        var tmeta = tev.allDay ? 'Ganztägig' : ((tev.startTime || '') + (tev.endTime ? ' – ' + tev.endTime : ''));
        if (Number(tev.reminder) >= 0 && !tev.allDay) tmeta += ' · Erinnerung';
        html += '<button type="button" class="today-item" data-goto-date="' + esc(tev.date || today) + '" data-testid="home-today-event-' + tev.id + '">' +
          '<span class="today-dot" style="background:' + esc(tdot) + '"></span>' +
          '<span class="today-item-main"><span class="today-item-title">' + esc(tev.title || 'Termin') + '</span>' +
          '<span class="today-item-meta">' + esc(tmeta) + '</span></span>' +
          K.icon('chevron-right', 16) + '</button>';
      }
      for (var tn = 0; tn < tNotes.length; tn++) {
        var tnt = tNotes[tn];
        html += '<button type="button" class="today-item" data-goto-date="' + esc(tnt.date || today) + '" data-testid="home-today-note-' + tnt.id + '">' +
          '<span class="today-dot is-note"></span>' +
          '<span class="today-item-main"><span class="today-item-title">' + esc(tnt.title || 'Notiz') + '</span>' +
          '<span class="today-item-meta">Notiz</span></span>' +
          K.icon('chevron-right', 16) + '</button>';
      }
      for (var tm = 0; tm < tMarks.length; tm++) {
        var tmk = tMarks[tm];
        var mcol = U.normHex(tmk.color) || '#4F6BED';
        html += '<button type="button" class="today-item" data-goto-date="' + esc(tmk.date || today) + '" data-testid="home-today-marking-' + tmk.id + '">' +
          '<span class="today-dot is-marking" style="background:' + esc(mcol) + '"></span>' +
          '<span class="today-item-main"><span class="today-item-title">' + esc(tmk.label || 'Markierung') + '</span>' +
          '<span class="today-item-meta">Markierung</span></span>' +
          K.icon('chevron-right', 16) + '</button>';
      }
      html += '</div>';
    }
    html += '</section>';

    // Hero: nächster Monat (nur lesen)
    html += '<section class="card hero-card" aria-label="Nächster Monat" data-testid="home-hero">';
    html += '<div class="hero-head">' +
        '<div class="hero-titles"><div class="hero-kicker">Nächster Monat</div><h2 data-testid="home-next-month">' + esc(monthLabel) + '</h2></div>' +
        '<span class="readonly-badge" data-testid="home-readonly-badge">' + K.icon('lock', 13) + ' Nur Lesen</span>' +
      '</div>';
    html += '<div data-testid="home-calendar">' + (K.calendar ? K.calendar.miniMonthHtml(nextMonth, state.settings.weekStart, today) : '') + '</div>';
    html += '<div class="cal-legend" style="margin-top:8px">' +
        '<span class="legend-item"><span class="legend-bar"></span> Termine</span>' +
        '<span class="legend-item"><span class="legend-dot"></span> Markierungen</span>' +
        '<span class="legend-item"><span class="legend-note"></span> Notizen</span>' +
      '</div>';
    html += '<div class="stats-row" data-testid="home-stats">' +
        statTile(stats.events, 'Termine', 'calendar-days', 'home-stat-events') +
        statTile(stats.notes, 'Notizen', 'note', 'home-stat-notes') +
        statTile(stats.markedDays, 'Markierte Tage', 'tag', 'home-stat-marked') +
      '</div>';
    html += '<p class="form-hint" style="text-align:center;margin-top:10px">Nur-Lese-Übersicht · Bearbeiten im Kalender-Tab</p>';
    html += '</section>';

    // Demnächst
    html += '<div class="section-head"><h3>' + K.icon('clock', 18) + ' Demnächst <span class="count-badge">' + upcoming.length + '</span></h3></div>';
    html += '<div class="card home-card" data-testid="home-upcoming">';
    if (!upcoming.length) {
      html += K.ui.emptyHtml('calendar-days', 'Keine anstehenden Termine', 'Lege im Kalender-Tab deinen nächsten Termin an.');
    } else {
      html += '<div class="up-list">';
      for (var i = 0; i < upcoming.length; i++) {
        var ev = upcoming[i];
        var dot = U.normHex(ev.color) || '';
        var d = U.parseIso(ev.date);
        var meta = '<span>' + esc(U.relativeDayLabel(ev.date, today)) + '</span>';
        meta += '<span>·</span><span>' + esc(ev.allDay ? 'Ganztägig' : (ev.startTime + ' – ' + ev.endTime)) + '</span>';
        if (Number(ev.reminder) >= 0) meta += '<span>·</span><span>' + K.icon('bell', 12) + '</span>';
        html += '<button type="button" class="up-item" data-goto-date="' + esc(ev.date) + '" data-testid="home-upcoming-' + ev.id + '">' +
          '<span class="up-date' + (ev.date === today ? ' is-today' : '') + '"><span class="up-day">' + d.getDate() + '</span><span class="up-mon">' + esc(U.MONTHS_SHORT[d.getMonth()]) + '</span></span>' +
          '<span class="up-body"><span class="up-title" style="display:block">' + esc(ev.title) + '</span><span class="up-meta">' + meta + '</span></span>' +
          (dot ? '<span class="up-color" style="background:' + dot + '"></span>' : '') +
          '</button>';
      }
      html += '</div>';
    }
    html += '</div>';

    // Markierte Tage im nächsten Monat
    var byDate = {}, markedDates = [];
    var marks = nextMonth.markings || [];
    for (var m = 0; m < marks.length; m++) {
      var mk = marks[m];
      if (!byDate[mk.date]) { byDate[mk.date] = []; markedDates.push(mk.date); }
      byDate[mk.date].push(mk);
    }
    markedDates.sort();
    html += '<div class="section-head"><h3>' + K.icon('tag', 18) + ' Markierte Tage im ' + esc(U.monthName(nextMonth.month - 1)) + ' <span class="count-badge">' + markedDates.length + '</span></h3></div>';
    html += '<div class="card home-card" data-testid="home-marked">';
    if (!markedDates.length) {
      html += K.ui.emptyHtml('tag', 'Keine Markierungen im nächsten Monat', 'Markiere Tage im Kalender-Tab, um sie hier zu sehen.');
    } else {
      html += '<div class="marked-list">';
      for (var r = 0; r < markedDates.length; r++) {
        var dt = markedDates[r];
        var dd = U.parseIso(dt);
        html += '<button type="button" class="marked-row" data-goto-date="' + esc(dt) + '" data-testid="home-marked-row-' + esc(dt) + '">' +
          '<span class="marked-date">' + U.WEEKDAYS_SHORT[dd.getDay()] + ', ' + dd.getDate() + '. ' + esc(U.MONTHS_SHORT[dd.getMonth()]) + '</span>' +
          '<span class="chips">' + marksChipsHtml(byDate[dt]) + '</span></button>';
      }
      html += '</div>';
    }
    html += '</div>';

    // Notizen im nächsten Monat
    var notes = nextMonth.notes || [];
    html += '<div class="section-head"><h3>' + K.icon('note', 18) + ' Notizen im ' + esc(U.monthName(nextMonth.month - 1)) + ' <span class="count-badge">' + notes.length + '</span></h3></div>';
    html += '<div class="card home-card" data-testid="home-notes">';
    if (!notes.length) {
      html += K.ui.emptyHtml('note', 'Keine Notizen im nächsten Monat', 'Halte Gedanken und Aufgaben direkt an einem Tag fest.');
    } else {
      html += '<div class="marked-list">';
      for (var n = 0; n < notes.length; n++) {
        var nt = notes[n];
        var nd = U.parseIso(nt.date);
        html += '<button type="button" class="marked-row" data-goto-date="' + esc(nt.date) + '" data-testid="home-note-row-' + nt.id + '">' +
          '<span class="marked-date">' + U.WEEKDAYS_SHORT[nd.getDay()] + ', ' + nd.getDate() + '. ' + esc(U.MONTHS_SHORT[nd.getMonth()]) + '</span>' +
          '<span class="grow" style="min-width:0;text-align:left"><span style="display:block;font-weight:650;font-size:0.9rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + esc(nt.title || 'Notiz') + '</span>' +
          '<span class="tiny muted" style="display:block">Aktualisiert ' + esc(U.formatTimestamp(nt.updatedAt)) + '</span></span>' +
          K.icon('chevron-right', 17) + '</button>';
      }
      html += '</div>';
    }
    html += '</div>';
    html += '<div style="height:16px"></div>';
    html += '</div>';
    return html;
  }

  function statTile(value, label, icon, testid) {
    return '<div class="stat-tile" data-testid="' + testid + '"><div class="stat-value">' + Number(value || 0) + '</div><div class="stat-label">' + K.icon(icon, 12) + ' ' + esc(label) + '</div></div>';
  }

  function marksChipsHtml(list) {
    var out = '';
    for (var i = 0; i < list.length; i++) {
      var m = list[i];
      var col = U.normHex(m.color) || '#4F6BED';
      var rgb = U.hexToRgb(col).join(', ');
      out += '<span class="mark-chip" style="--chip-color:' + col + ';--chip-rgb:' + rgb + '"><span class="dot"></span><span class="chip-label">' + esc(m.label) + '</span></span>';
    }
    return out;
  }
  K.marksChipsHtml = marksChipsHtml;

  function isAuthError(e) {
    var msg = (e && e.message) ? e.message.toLowerCase() : '';
    if (msg.indexOf('melde dich') >= 0 || msg.indexOf('nicht mehr aktiv') >= 0) {
      // Sitzung serverseitig beendet -> Status neu laden
      K.rpc('auth.status').then(function (st) {
        state.status = st;
        if (!st.signedIn) renderLogin();
      }, function () { /* egal */ });
      return true;
    }
    return false;
  }
  K.isAuthError = isAuthError;

  function errorBoxHtml(msg, retryId) {
    return '<div class="content-inner" style="padding-top:16px"><div class="card card-pad" style="text-align:center" data-testid="error-box">' +
      '<div class="empty-ico" style="margin:0 auto 10px;color:var(--danger)">' + K.icon('alert', 22) + '</div>' +
      '<div class="empty-title">Das hat nicht geklappt</div><div class="empty-text" style="margin:4px auto 14px">' + esc(msg) + '</div>' +
      (retryId ? '<button type="button" class="btn btn-secondary" id="' + esc(retryId) + '">' + K.icon('refresh', 17) + ' Erneut versuchen</button>' : '') +
      '</div></div>';
  }
  K.errorBoxHtml = errorBoxHtml;

  // ---------------------------------------------------------------- Erinnerungen (Benachrichtigungen)

  function computeTriggers(events) {
    var out = [];
    var now = new Date().getTime();
    for (var i = 0; i < (events || []).length; i++) {
      var ev = events[i];
      if (Number(ev.reminder) < 0) continue;
      var dp = String(ev.date || '').split('-');
      if (dp.length !== 3) continue;
      var y = Number(dp[0]), mo = Number(dp[1]) - 1, da = Number(dp[2]);
      var when;
      if (ev.allDay) when = new Date(y, mo, da, 8, 0, 0, 0);
      else {
        var tp = String(ev.startTime || '09:00').split(':');
        when = new Date(y, mo, da, Number(tp[0]) || 0, Number(tp[1]) || 0, 0, 0);
      }
      when.setMinutes(when.getMinutes() - Number(ev.reminder));
      var ts = when.getTime();
      if (ts <= now) continue;
      out.push({
        id: String(ev.id),
        triggerAt: ts,
        title: ev.title || 'Termin',
        body: (ev.allDay ? 'Ganztägig' : (ev.startTime + ' – ' + ev.endTime)) + ' · ' + U.formatDayLong(ev.date),
        date: ev.date
      });
    }
    out.sort(function (a, b) { return a.triggerAt - b.triggerAt; });
    return out;
  }
  K.computeTriggers = computeTriggers;

  K.syncReminders = function () {
    if (!state.user) return Promise.resolve([]);
    return K.rpc('reminders.upcoming').then(function (data) {
      var list = data.enabled ? computeTriggers(data.events || []) : [];
      return K.bridge.syncReminders(list).then(function () { return list; });
    }, function () { return []; });
  };

  K.onNativeResume = function () {
    if (!state.user) return;
    K.syncReminders();
    if (state.tab === 'home') renderTab();
  };
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && state.user) {
      K.syncReminders();
      if (state.tab === 'home') renderTab();
    }
  });
  K.onNotificationDate = function (date) {
    var d = String(date || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return;
    pendingOpenDate = d;
    applyPendingDate();
  };

  /** Android-Hardware-Zurück: Dialoge/Schublade/Auswahl schließen, sonst Startseite, sonst App verlassen. */
  K.nativeBack = function () {
    if (document.querySelector('#modal-root .modal-layer')) { K.ui.closeAllModals(); return 'handled'; }
    if (state.drawerOpen) { closeDrawer(); return 'handled'; }
    if (state.selectionMode) { if (K.calendar) K.calendar.toggleSelectionMode(false); return 'handled'; }
    if (state.tab !== 'home') { setTab('home'); return 'handled'; }
    return 'exit';
  };

  // ---------------------------------------------------------------- Tastatur

  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' || ev.keyCode === 27) {
      var anyModal = document.querySelector('#modal-root .modal-layer');
      if (!anyModal && state.drawerOpen) closeDrawer();
    }
  });

  // ---------------------------------------------------------------- Boot

  function boot() {
    bootVisuals();
    K.rpc('auth.status').then(function (st) {
      state.status = st;
      if (st.signedIn && st.user) {
        K.enterApp(st.user, st.settings);
        K.syncReminders();
      } else {
        renderLogin();
      }
    }, function (e) {
      renderFatal(errMsg(e));
    });
  }

  K.boot = boot;
  K.renderLogin = renderLogin;
  K.accountImportModal = accountImportModal;
})();
