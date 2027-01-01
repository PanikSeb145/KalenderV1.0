/* KalenderV1.0 – UI-Bausteine: Toasts, Sheets/Modals, Bestätigungen, Farbwahl */
(function () {
  'use strict';
  var K = window.K = window.K || {};
  K.ui = K.ui || {};

  var PALETTE = ['#4F6BED', '#7C3AED', '#EC4899', '#EF4444', '#F97316', '#F59E0B', '#22C55E', '#14B8A6', '#0EA5E9', '#64748B'];
  var layers = [];
  var esc = function (s) { return K.util.esc(s); };

  // ---------------------------------------------------------------- Toast

  function toast(message, type) {
    var root = document.getElementById('toast-root');
    if (!root) return;
    while (root.children.length >= 3) root.removeChild(root.firstChild);
    var el = document.createElement('div');
    el.className = 'toast' + (type === 'error' ? ' toast-error' : type === 'success' ? ' toast-success' : '');
    el.setAttribute('role', type === 'error' ? 'alert' : 'status');
    el.setAttribute('data-testid', 'toast');
    var ico = type === 'error' ? 'alert-circle' : type === 'success' ? 'check' : 'info';
    el.innerHTML = K.icon(ico, 18, 2.2) + '<span>' + esc(message) + '</span>';
    root.appendChild(el);
    setTimeout(function () {
      el.className += ' is-leaving';
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 260);
    }, type === 'error' ? 4200 : 2800);
  }

  // ---------------------------------------------------------------- Modal / Sheet

  var modalSeq = 0;
  function modal(opts) {
    opts = opts || {};
    var root = document.getElementById('modal-root');
    var layer = document.createElement('div');
    layer.className = 'modal-layer' + (opts.centered ? ' is-centered' : '');
    layer.style.zIndex = String(80 + layers.length);
    var iconHtml = opts.icon ? '<div class="empty-ico" style="margin:0;flex:none">' + K.icon(opts.icon, 22) + '</div>' : '';
    var titleId = 'modal-title-' + (++modalSeq);
    layer.innerHTML =
      '<div class="modal-scrim" data-role="scrim"></div>' +
      '<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="' + titleId + '" ' + (opts.testid ? 'data-testid="' + esc(opts.testid) + '"' : '') + '>' +
        '<div class="sheet-handle"></div>' +
        '<div class="sheet-head">' + iconHtml +
          '<div class="sheet-head-titles">' +
            '<div class="sheet-title" id="' + titleId + '">' + esc(opts.title || '') + '</div>' +
            (opts.sub ? '<div class="sheet-sub">' + esc(opts.sub) + '</div>' : '') +
          '</div>' +
          (opts.dismissible === false ? '' : '<button type="button" class="icon-btn sheet-close" data-role="close" aria-label="Schließen" data-testid="modal-close">' + K.icon('x', 22) + '</button>') +
        '</div>' +
        '<div class="sheet-body" data-role="body"></div>' +
        (opts.footer ? '<div class="sheet-footer">' + opts.footer + '</div>' : '') +
      '</div>';
    root.appendChild(layer);

    var prevFocus = document.activeElement;
    var entry = { layer: layer, closed: false, onClose: opts.onClose || null };
    var body = layer.querySelector('[data-role="body"]');
    if (typeof opts.body === 'string') body.innerHTML = opts.body;
    else if (opts.body) body.appendChild(opts.body);

    function close(result) {
      if (entry.closed) return;
      entry.closed = true;
      var idx = layers.indexOf(entry);
      if (idx >= 0) layers.splice(idx, 1);
      if (layer.parentNode) layer.parentNode.removeChild(layer);
      try { document.removeEventListener('keydown', trapFocus, true); } catch (e3) { /* egal */ }
      if (entry.onClose) { try { entry.onClose(result); } catch (e) { /* egal */ } }
      try { if (prevFocus && prevFocus.focus && document.contains(prevFocus)) prevFocus.focus(); } catch (e2) { /* egal */ }
    }
    entry.close = close;
    entry.body = body;
    entry.layer = layer;
    layers.push(entry);

    function trapFocus(ev) {
      if (!ev || ev.key !== 'Tab') return;
      if (topLayer() !== entry || entry.closed) return;
      var nodes = layer.querySelectorAll('button:not([disabled]), [href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])');
      var f = [];
      for (var fi = 0; fi < nodes.length; fi++) { if (nodes[fi].offsetParent !== null || layer === nodes[fi]) f.push(nodes[fi]); }
      if (!f.length) { ev.preventDefault(); try { layer.querySelector('.sheet').focus(); } catch (e) {} return; }
      var first = f[0], last = f[f.length - 1];
      var active = document.activeElement;
      var inside = layer.contains(active);
      if (ev.shiftKey) {
        if (!inside || active === first) { ev.preventDefault(); last.focus(); }
      } else {
        if (!inside || active === last) { ev.preventDefault(); first.focus(); }
      }
    }
    layer.addEventListener('keydown', trapFocus);
    document.addEventListener('keydown', trapFocus, true);

    layer.addEventListener('click', function (ev) {
      var t = ev.target;
      while (t && t !== layer) {
        if (t.getAttribute && (t.getAttribute('data-role') === 'close' || t.getAttribute('data-role') === 'scrim')) {
          if (opts.dismissible !== false) close(null);
          return;
        }
        t = t.parentNode;
      }
    });

    // Fokus auf erstes sinnvolles Element (mobil: nicht-input zuerst, damit Fokus-Trap greift ohne Tastaturzwang)
    setTimeout(function () {
      if (entry.closed) return;
      try {
        var isTouchSmall = ('ontouchstart' in window && window.innerWidth < 700);
        var first = null;
        if (!isTouchSmall) {
          first = body.querySelector('input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="file"]), textarea, select');
        }
        if (!first) {
          var focusables = layer.querySelectorAll('button:not([disabled]), [href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])');
          for (var i = 0; i < focusables.length; i++) {
            var el = focusables[i];
            if (isTouchSmall && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT')) continue;
            first = el; break;
          }
          if (!first && focusables.length) first = focusables[0];
        }
        if (first && first.focus) first.focus();
        else { var sheet = layer.querySelector('.sheet'); if (sheet) { sheet.setAttribute('tabindex','-1'); sheet.focus(); } }
      } catch (e) { /* egal */ }
    }, 60);

    return entry;
  }

  function closeAll() {
    while (layers.length) layers[layers.length - 1].close(null);
  }

  function topLayer() { return layers.length ? layers[layers.length - 1] : null; }
  function hasOpenModal() { return layers.length > 0; }

  // ---------------------------------------------------------------- Bestätigung

  function confirmDialog(opts) {
    return new Promise(function (resolve) {
      var settled = false;
      function done(v) { if (!settled) { settled = true; resolve(v); } }
      var m = modal({
        title: opts.title || 'Bestätigen',
        icon: opts.icon || (opts.danger ? 'trash' : 'info'),
        centered: true,
        dismissible: true,
        testid: 'confirm-dialog',
        body: '<p style="font-size:0.94rem;color:var(--text-2);line-height:1.5;margin:2px 0 6px">' + esc(opts.message || '') + '</p>',
        footer: '<button type="button" class="btn btn-secondary" data-role="cancel" data-testid="confirm-cancel">' + esc(opts.cancelLabel || 'Abbrechen') + '</button>' +
                '<button type="button" class="btn ' + (opts.danger ? 'btn-danger' : 'btn-primary') + '" data-role="ok" data-testid="confirm-ok">' + esc(opts.confirmLabel || 'OK') + '</button>',
        onClose: function () { done(false); }
      });
      m.layer.querySelector('[data-role="cancel"]').addEventListener('click', function () { done(false); m.close(); });
      m.layer.querySelector('[data-role="ok"]').addEventListener('click', function () {
        done(true);
        // Layer direkt entfernen (onClose soll nicht false nachschieben)
        settled = true;
        m.close();
      });
    });
  }

  // ---------------------------------------------------------------- Auswahl-Sheet

  function actionSheet(opts) {
    return new Promise(function (resolve) {
      var rows = '';
      for (var i = 0; i < opts.actions.length; i++) {
        var a = opts.actions[i];
        rows += '<button type="button" class="up-item" data-idx="' + i + '" style="width:100%;border-radius:16px" data-testid="' + esc(a.testid || ('action-' + i)) + '">' +
          '<span class="empty-ico" style="margin:0;width:42px;height:42px;border-radius:13px;color:var(--accent);background:rgba(var(--accent-rgb),0.1)">' + K.icon(a.icon || 'plus', 20) + '</span>' +
          '<span class="up-body"><span class="up-title" style="display:block">' + esc(a.label) + '</span>' +
          (a.desc ? '<span class="up-meta" style="font-size:0.8rem">' + esc(a.desc) + '</span>' : '') + '</span>' +
          K.icon('chevron-right', 18) + '</button>';
      }
      var m = modal({
        title: opts.title || 'Auswählen',
        sub: opts.sub || '',
        testid: 'action-sheet',
        body: '<div class="stack" style="gap:4px;padding-bottom:4px">' + rows + '</div>',
        onClose: function (v) { resolve(v); }
      });
      m.layer.addEventListener('click', function (ev) {
        var t = ev.target;
        while (t && t !== m.layer) {
          if (t.getAttribute && t.getAttribute('data-idx') != null) {
            var a = opts.actions[Number(t.getAttribute('data-idx'))];
            m.close(a ? a.id : null);
            return;
          }
          t = t.parentNode;
        }
      });
    });
  }

  // ---------------------------------------------------------------- Bausteine

  function emptyHtml(icon, title, text, compact) {
    return '<div class="empty' + (compact ? ' compact' : '') + '">' +
      '<div class="empty-ico">' + K.icon(icon || 'inbox', compact ? 18 : 22) + '</div>' +
      '<div><div class="empty-title">' + esc(title || '') + '</div>' +
      (text ? '<div class="empty-text">' + esc(text) + '</div>' : '') + '</div></div>';
  }

  var COLOR_NAMES = {
    '#4F6BED': 'Indigo', '#3B82F6': 'Blau', '#0EA5E9': 'Hellblau', '#14B8A6': 'Türkis',
    '#22C55E': 'Grün', '#84CC16': 'Hellgrün', '#EAB308': 'Gelb', '#F59E0B': 'Orange',
    '#F97316': 'Aprikose', '#EF4444': 'Rot', '#EC4899': 'Pink', '#A855F7': 'Violett',
    '#8B5CF6': 'Lila', '#64748B': 'Grau', '#78716C': 'Braungrau'
  };
  function colorName(hex) { var n = COLOR_NAMES[K.util.normHex(hex) || '']; return n || 'Benutzerdefiniert'; }

  function colorGridHtml(selected, allowNone, testPrefix) {
    var sel = K.util.normHex(selected);
    var html = '<div class="color-grid" role="radiogroup" aria-label="Farbe">';
    if (allowNone) {
      html += '<button type="button" class="swatch swatch-none' + (sel ? '' : ' is-active') + '" data-color="" aria-label="Keine Farbe" data-testid="' + testPrefix + '-none">' + K.icon('minus', 18) + '</button>';
    }
    for (var i = 0; i < PALETTE.length; i++) {
      var c = PALETTE[i];
      var cname = colorName(c);
      html += '<button type="button" class="swatch' + (sel === c ? ' is-active' : '') + '" style="background:' + c + '" data-color="' + c + '" aria-label="Farbe ' + esc(cname) + ' (' + c + ')" data-testid="' + testPrefix + '-' + c.replace('#', '').toLowerCase() + '"></button>';
    }
    html += '<span class="swatch-custom-wrap" title="Eigene Farbe">' +
      '<input type="color" data-role="custom-color" value="' + esc(sel || '#4f6bed') + '" aria-label="Eigene Farbe wählen" data-testid="' + testPrefix + '-custom">' +
      '</span></div>';
    return html;
  }

  /** Verdrahtet die Farbwahl innerhalb eines Containers. getColor/setColor als Callback. */
  function bindColorGrid(container, initial, allowNone, onChange) {
    var current = K.util.normHex(initial);
    var custom = container.querySelector('[data-role="custom-color"]');

    function paint() {
      var sw = container.querySelectorAll('.swatch');
      var known = false;
      for (var i = 0; i < sw.length; i++) {
        var c = sw[i].getAttribute('data-color');
        var active = (c === '' && !current) || (c !== '' && current === c);
        if (active) known = true;
        sw[i].classList.toggle('is-active', active);
      }
      var wrap = container.querySelector('.swatch-custom-wrap');
      if (wrap) wrap.classList.toggle('is-active', !!current && !known);
      if (wrap) wrap.style.boxShadow = (current && !known) ? '0 0 0 2px var(--surface), 0 0 0 4.5px var(--text)' : '';
      if (custom) custom.value = (current || '#4f6bed').toLowerCase();
    }

    container.addEventListener('click', function (ev) {
      var t = ev.target;
      while (t && t !== container) {
        if (t.classList && t.classList.contains('swatch')) {
          current = K.util.normHex(t.getAttribute('data-color'));
          paint();
          onChange(current);
          return;
        }
        t = t.parentNode;
      }
    });
    if (custom) {
      custom.addEventListener('input', function () {
        current = K.util.normHex(custom.value);
        paint();
        onChange(current);
      });
    }
    paint();
    return { get: function () { return current; }, set: function (c) { current = K.util.normHex(c); paint(); } };
  }

  function segHtml(options, selected, testPrefix) {
    var html = '<div class="seg" role="tablist">';
    for (var i = 0; i < options.length; i++) {
      var o = options[i];
      html += '<button type="button" class="seg-btn' + (String(o.value) === String(selected) ? ' is-active' : '') + '" data-value="' + esc(o.value) + '" role="tab" aria-selected="' + (String(o.value) === String(selected) ? 'true' : 'false') + '" data-testid="' + testPrefix + '-' + esc(o.value) + '">' +
        (o.icon ? '<span class="seg-ico">' + K.icon(o.icon, 16) + '</span>' : '') + esc(o.label) + '</button>';
    }
    return html + '</div>';
  }

  function bindSeg(container, onChange) {
    container.addEventListener('click', function (ev) {
      var t = ev.target;
      while (t && t !== container) {
        if (t.classList && t.classList.contains('seg-btn')) {
          var v = t.getAttribute('data-value');
          var all = container.querySelectorAll('.seg-btn');
          for (var i = 0; i < all.length; i++) {
            var on = all[i] === t;
            all[i].classList.toggle('is-active', on);
            all[i].setAttribute('aria-selected', on ? 'true' : 'false');
          }
          onChange(v, t);
          return;
        }
        t = t.parentNode;
      }
    });
  }

  // Tastatur: Escape schliesst oberstes Modal
  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' || ev.keyCode === 27) {
      var top = topLayer();
      if (top) {
        var layer = top.layer;
        var sheet = layer.querySelector('.sheet');
        // nicht schliessbar, wenn kein Schliessen-Button und kein Scrim-Dismiss gewollt
        if (sheet && layer.querySelector('[data-role="close"]')) top.close(null);
      }
    }
  });

  K.ui.toast = toast;
  K.ui.modal = modal;
  K.ui.closeAllModals = closeAll;
  K.ui.hasOpenModal = hasOpenModal;
  K.ui.confirm = confirmDialog;
  K.ui.actionSheet = actionSheet;
  K.ui.emptyHtml = emptyHtml;
  K.ui.colorGridHtml = colorGridHtml;
  K.ui.bindColorGrid = bindColorGrid;
  K.ui.segHtml = segHtml;
  K.ui.bindSeg = bindSeg;
  K.ui.PALETTE = PALETTE;
})();
