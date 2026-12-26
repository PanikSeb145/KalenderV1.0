/* KalenderV1.0 – Plattform-Bruecke
 * Android: window.AndroidBridge (Java, synchrones RPC + asynchrone Datei-Dialoge)
 * Browser (nur Tests/Screenshots): /rpc per fetch, Datei-Zugriff ueber HTML-Inputs
 */
(function () {
  'use strict';
  var K = window.K = window.K || {};
  var nativeBridge = (typeof window.AndroidBridge !== 'undefined' && window.AndroidBridge) ? window.AndroidBridge : null;
  var pending = {};
  var seq = 0;

  function newId(prefix) {
    seq += 1;
    return prefix + seq + '_' + Date.now();
  }

  window.KalenderNative = {
    onFileResult: function (id, ok, contentOrError, fileName) {
      var p = pending[id];
      if (!p) return;
      delete pending[id];
      ok = (ok === true || ok === 'true');
      if (ok) p.resolve({ ok: true, content: String(contentOrError == null ? '' : contentOrError), name: String(fileName || p.defaultName || 'datei.json') });
      else p.resolve({ ok: false, error: String(contentOrError || 'Dateiaktion abgebrochen.'), cancelled: String(contentOrError || '') === '' });
    },
    onPermissionResult: function (id, granted) {
      var p = pending[id];
      if (!p) return;
      delete pending[id];
      p.resolve(granted === true || granted === 'true');
    },
    onNavigateDate: function (date) {
      if (K.onNotificationDate) K.onNotificationDate(String(date || ''));
    },
    onResume: function () {
      if (K.onNativeResume) K.onNativeResume();
    }
  };

  function browserPickFile() {
    return new Promise(function (resolve) {
      var input = document.createElement('input');
      input.type = 'file';
      input.accept = '.json,application/json,text/plain';
      input.style.position = 'fixed';
      input.style.left = '-9999px';
      input.setAttribute('data-k-file-input', '1');
      document.body.appendChild(input);
      var done = false;
      function finish(r) {
        if (done) return;
        done = true;
        setTimeout(function () { if (input.parentNode) input.parentNode.removeChild(input); }, 150);
        resolve(r);
      }
      input.addEventListener('change', function () {
        var f = input.files && input.files[0];
        if (!f) { finish({ ok: false, error: 'Keine Datei ausgewaehlt.' }); return; }
        if (f.size > 6 * 1024 * 1024) { finish({ ok: false, error: 'Die Datei ist zu gross (max. 6 MB).' }); return; }
        var reader = new FileReader();
        reader.onload = function () { finish({ ok: true, content: String(reader.result || ''), name: f.name }); };
        reader.onerror = function () { finish({ ok: false, error: 'Die Datei konnte nicht gelesen werden.' }); };
        try { reader.readAsText(f, 'utf-8'); } catch (e) { finish({ ok: false, error: 'Die Datei konnte nicht gelesen werden.' }); }
      });
      input.click();
    });
  }

  K.bridge = {
    isNative: !!nativeBridge,
    rpc: function (action, payload) {
      if (nativeBridge) {
        try {
          var raw = nativeBridge.rpc(String(action), JSON.stringify(payload || {}));
          return Promise.resolve(JSON.parse(raw));
        } catch (e) {
          return Promise.resolve({ ok: false, error: 'Die App konnte die Anfrage nicht verarbeiten.' });
        }
      }
      return fetch('/rpc', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: action, payload: payload || {} })
      }).then(function (r) { return r.text(); })
        .then(function (t) { return JSON.parse(t); })
        .catch(function () { return { ok: false, error: 'Verbindung fehlgeschlagen. Bitte versuche es erneut.' }; });
    },
    appInfo: function () {
      if (nativeBridge && nativeBridge.getAppInfo) {
        try { return JSON.parse(nativeBridge.getAppInfo()); } catch (e) { /* Fallback */ }
      }
      return { version: '1.0.0', platform: 'browser', sdk: 0 };
    },
    setChrome: function (bg, dark, accent) {
      if (nativeBridge && nativeBridge.setChrome) {
        try { nativeBridge.setChrome(String(bg), dark ? '1' : '0', String(accent)); } catch (e) { /* egal */ }
      }
    },
    copyText: function (text) {
      if (nativeBridge && nativeBridge.copyToClipboard) {
        try { nativeBridge.copyToClipboard('KalenderV1.0', String(text)); return Promise.resolve(true); } catch (e) { /* Fallback */ }
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        return navigator.clipboard.writeText(String(text)).then(function () { return true; }, function () { return false; });
      }
      return Promise.resolve(false);
    },
    pickTextFile: function (defaultName) {
      if (nativeBridge && nativeBridge.pickFile) {
        var id = newId('f');
        return new Promise(function (resolve) {
          pending[id] = { resolve: resolve, defaultName: defaultName || 'datei.json' };
          try { nativeBridge.pickFile(id); } catch (e) { delete pending[id]; resolve({ ok: false, error: 'Dateiauswahl nicht verfuegbar.' }); }
        });
      }
      return browserPickFile();
    },
    saveTextFile: function (defaultName, mime, content) {
      if (nativeBridge && nativeBridge.saveFile) {
        var id = newId('s');
        return new Promise(function (resolve) {
          pending[id] = { resolve: resolve, defaultName: defaultName || 'datei.json' };
          try { nativeBridge.saveFile(id, String(defaultName || 'datei.json'), String(mime || 'application/json'), String(content)); }
          catch (e) { delete pending[id]; resolve({ ok: false, error: 'Speichern nicht verfuegbar.' }); }
        });
      }
      try {
        var blob = new Blob([String(content)], { type: mime || 'application/json' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = defaultName || 'datei.json';
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        setTimeout(function () { if (a.parentNode) a.parentNode.removeChild(a); URL.revokeObjectURL(url); }, 1500);
        return Promise.resolve({ ok: true, name: defaultName || 'datei.json' });
      } catch (e) {
        return Promise.resolve({ ok: false, error: 'Speichern nicht moeglich.' });
      }
    },
    syncReminders: function (list) {
      window.__kalenderReminders = list;
      if (nativeBridge && nativeBridge.syncReminders) {
        try { nativeBridge.syncReminders(JSON.stringify(list || [])); } catch (e) { /* egal */ }
      }
      return Promise.resolve(true);
    },
    ensureNotificationPermission: function () {
      if (nativeBridge && nativeBridge.ensureNotificationPermission) {
        var id = newId('p');
        return new Promise(function (resolve) {
          pending[id] = { resolve: resolve };
          try { nativeBridge.ensureNotificationPermission(id); } catch (e) { delete pending[id]; resolve(false); }
        });
      }
      return Promise.resolve(true);
    },
    openUrl: function (url) {
      if (nativeBridge && nativeBridge.openUrl) {
        try { nativeBridge.openUrl(String(url)); return; } catch (e) { /* Fallback */ }
      }
      try { window.open(String(url), '_blank', 'noopener'); } catch (e) { /* egal */ }
    }
  };
})();
