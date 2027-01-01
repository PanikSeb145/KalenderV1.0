package de.kalender.v1;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.OpenableColumns;
import android.util.Log;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.ConsoleMessage;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import com.kalender.core.Backend;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

/**
 * KalenderV1.0 – einzige Android-Activity.
 *
 * Die komplette Oberflaeche liegt als lokale Web-App in assets/www und wird in einem
 * WebView geladen. Alle Datenoperationen laufen ueber NativeBridge.rpc direkt in die
 * reine Java-Backend-Schicht (com.kalender.core.Backend) mit lokaler SQLite-Datenbank.
 * Es gibt keine Netzwerkkommunikation: die App besitzt nicht einmal die INTERNET-Berechtigung.
 */
public final class MainActivity extends Activity {

    static final String VERSION_NAME = "1.1.0";

    private static final String TAG = "KalenderV1";
    private static final int REQ_PICK = 4101;
    private static final int REQ_SAVE = 4102;
    private static final int REQ_NOTIF_PERM = 4103;
    private static final int MAX_FILE_BYTES = 6 * 1024 * 1024;
    private static final String DEFAULT_LIGHT_BG = "#F3F4F9";
    private static final String DEFAULT_DARK_BG = "#0D0F15";

    private WebView webView;
    private FrameLayout rootView;
    private Backend backend;
    private NativeBridge bridge;

    private boolean pageLoaded;
    private String pendingDate;

    private String pickId;
    private String saveId;
    private String saveName;
    private String saveContent;

    private final List<String> pendingPermissionIds = new ArrayList<String>();
    private boolean permissionRequestRunning;

    private boolean chromeDark;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        backend = new Backend(new AndroidSqlDb(this, "kalender.db"), VERSION_NAME);
        bridge = new NativeBridge(this, backend);
        ReminderScheduler.ensureChannel(this);

        pendingDate = dateFromIntent(getIntent());

        rootView = new FrameLayout(this);
        rootView.setBackgroundColor(parseColorSafe(DEFAULT_LIGHT_BG, Color.rgb(243, 244, 249)));

        webView = new WebView(this);
        webView.setBackgroundColor(parseColorSafe(DEFAULT_LIGHT_BG, Color.rgb(243, 244, 249)));
        WebSettings ws = webView.getSettings();
        ws.setJavaScriptEnabled(true);
        ws.setDomStorageEnabled(true);
        ws.setAllowFileAccess(true);
        ws.setAllowContentAccess(false);
        ws.setSupportZoom(false);
        ws.setBuiltInZoomControls(false);
        ws.setDisplayZoomControls(false);
        ws.setLoadWithOverviewMode(false);
        ws.setUseWideViewPort(true);
        ws.setTextZoom(100);
        ws.setMediaPlaybackRequiresUserGesture(true);
        ws.setCacheMode(WebSettings.LOAD_NO_CACHE);
        ws.setAllowFileAccessFromFileURLs(false);
        ws.setAllowUniversalAccessFromFileURLs(false);
        if (Build.VERSION.SDK_INT >= 26) {
            ws.setSafeBrowsingEnabled(false);
        }

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request != null ? request.getUrl() : null;
                if (uri == null) return true;
                String scheme = uri.getScheme();
                if ("file".equals(scheme)) return false;
                if ("http".equals(scheme) || "https".equals(scheme)) {
                    openExternalUrl(uri.toString());
                }
                return true;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                pageLoaded = true;
                deliverPendingDate();
            }
        });
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onConsoleMessage(ConsoleMessage cm) {
                if (cm != null) Log.d(TAG, "JS: " + cm.message() + " (" + cm.sourceId() + ":" + cm.lineNumber() + ")");
                return true;
            }
        });
        webView.addJavascriptInterface(bridge, "AndroidBridge");

        rootView.addView(webView, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));

        // Ab Android 15 (API 35) erzwingt das System Edge-to-Edge fuer targetSdk 35:
        // Systemleisten- und Tastatur-Abstaende werden als Innenabstand der Wurzel ausgeglichen.
        // Auf aelteren Versionen uebernehmen Statusleiste/Navigationsleiste und adjustResize das Layout.
        if (Build.VERSION.SDK_INT >= 35) {
            rootView.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
                @Override
                public WindowInsets onApplyWindowInsets(View v, WindowInsets insets) {
                    Insets bars = insets.getInsets(WindowInsets.Type.systemBars()
                            | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                    v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                    return insets;
                }
            });
        }

        setContentView(rootView);
        applyChrome(chromeDark ? DEFAULT_DARK_BG : DEFAULT_LIGHT_BG, chromeDark, "#4F6BED");
        webView.loadUrl("file:///android_asset/www/index.html");
    }

    // ------------------------------------------------------------------ Chrome / Systemleisten

    /** Wird von der Web-Oberflaeche (K.bridge.setChrome) aufgerufen, wenn Design/Akzentfarbe wechseln. */
    void applyChrome(final String bgHex, final boolean dark, final String accentHex) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                int bg = parseColorSafe(bgHex, parseColorSafe(dark ? DEFAULT_DARK_BG : DEFAULT_LIGHT_BG, Color.WHITE));
                chromeDark = dark;
                if (rootView != null) rootView.setBackgroundColor(bg);
                if (webView != null) webView.setBackgroundColor(bg);
                Window w = getWindow();
                if (w == null) return;
                if (Build.VERSION.SDK_INT >= 35) {
                    // Edge-to-Edge: Leisten sind transparent, die Wurzel zeichnet die Hintergrundfarbe.
                    w.setStatusBarColor(Color.TRANSPARENT);
                    w.setNavigationBarColor(Color.TRANSPARENT);
                } else {
                    w.setStatusBarColor(bg);
                    w.setNavigationBarColor(bg);
                }
                if (Build.VERSION.SDK_INT >= 30) {
                    WindowInsetsController c = w.getInsetsController();
                    if (c != null) {
                        int mask = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                                | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                        c.setSystemBarsAppearance(dark ? 0 : mask, mask);
                    }
                } else {
                    View decor = w.getDecorView();
                    int flags = decor.getSystemUiVisibility();
                    int light = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
                    if (dark) flags &= ~light;
                    else flags |= light;
                    decor.setSystemUiVisibility(flags);
                }
            }
        });
    }

    // ------------------------------------------------------------------ Zurueck-Taste & Benachrichtigungen

    @Override
    public void onBackPressed() {
        if (webView == null || !pageLoaded) {
            super.onBackPressed();
            return;
        }
        webView.evaluateJavascript(
                "(function(){try{return (window.K && K.nativeBack) ? K.nativeBack() : 'exit';}catch(e){return 'exit';}})()",
                new ValueCallback<String>() {
                    @Override
                    public void onReceiveValue(String value) {
                        if (value == null || value.indexOf("exit") >= 0) finish();
                    }
                });
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        String date = dateFromIntent(intent);
        if (date != null) {
            pendingDate = date;
            deliverPendingDate();
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null && pageLoaded) {
            webView.evaluateJavascript("window.KalenderNative && window.KalenderNative.onResume && window.KalenderNative.onResume()", null);
        }
    }

    private String dateFromIntent(Intent intent) {
        if (intent == null) return null;
        Uri data = intent.getData();
        if (data != null && "kalender".equals(data.getScheme()) && "open".equals(data.getHost())) {
            String d = data.getLastPathSegment();
            if (d != null && d.matches("\\d{4}-\\d{2}-\\d{2}")) return d;
        }
        String extra = intent.getStringExtra("openDate");
        if (extra != null && extra.matches("\\d{4}-\\d{2}-\\d{2}")) return extra;
        return null;
    }

    private void deliverPendingDate() {
        if (!pageLoaded || pendingDate == null || webView == null) return;
        final String d = pendingDate;
        pendingDate = null;
        webView.evaluateJavascript("window.KalenderNative && window.KalenderNative.onNotificationDate("
                + JSONObject.quote(d) + ")", null);
    }

    // ------------------------------------------------------------------ Benachrichtigungs-Berechtigung

    void requestNotificationPermission(final String id) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (Build.VERSION.SDK_INT < 33) {
                    permissionResult(id, true);
                    return;
                }
                if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED) {
                    permissionResult(id, true);
                    return;
                }
                pendingPermissionIds.add(id);
                if (permissionRequestRunning) return;
                permissionRequestRunning = true;
                try {
                    requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQ_NOTIF_PERM);
                } catch (Exception e) {
                    finishPermissionRequest(false);
                }
            }
        });
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_NOTIF_PERM) {
            boolean granted = grantResults != null && grantResults.length > 0
                    && grantResults[0] == PackageManager.PERMISSION_GRANTED;
            finishPermissionRequest(granted);
        }
    }

    private void finishPermissionRequest(boolean granted) {
        permissionRequestRunning = false;
        List<String> copy = new ArrayList<String>(pendingPermissionIds);
        pendingPermissionIds.clear();
        for (String pid : copy) permissionResult(pid, granted);
    }

    private void permissionResult(final String id, final boolean granted) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (webView == null) return;
                webView.evaluateJavascript("window.KalenderNative && window.KalenderNative.onPermissionResult("
                        + JSONObject.quote(id) + "," + (granted ? "true" : "false") + ")", null);
            }
        });
    }

    // ------------------------------------------------------------------ Datei-Auswahl (Import) & Speichern (Export)

    void startPickFile(final String id) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                pickId = id;
                Intent in = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                in.addCategory(Intent.CATEGORY_OPENABLE);
                in.setType("*/*");
                try {
                    startActivityForResult(in, REQ_PICK);
                } catch (ActivityNotFoundException e) {
                    pickId = null;
                    fileResult(id, false, "Kein Dateiauswahl-Dialog verfuegbar.", "");
                } catch (Exception e) {
                    pickId = null;
                    fileResult(id, false, "Die Datei konnte nicht geoeffnet werden.", "");
                }
            }
        });
    }

    void startSaveFile(final String id, final String name, final String mime, final String content) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                saveId = id;
                saveName = name;
                saveContent = content;
                Intent in = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                in.addCategory(Intent.CATEGORY_OPENABLE);
                in.setType(mime != null && mime.length() > 0 ? mime : "application/json");
                in.putExtra(Intent.EXTRA_TITLE, name != null && name.length() > 0 ? name : "datei.json");
                try {
                    startActivityForResult(in, REQ_SAVE);
                } catch (ActivityNotFoundException e) {
                    saveId = null;
                    fileResult(id, false, "Kein Speichern-Dialog verfuegbar.", "");
                } catch (Exception e) {
                    saveId = null;
                    fileResult(id, false, "Die Datei konnte nicht gespeichert werden.", "");
                }
            }
        });
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_PICK) {
            String id = pickId;
            pickId = null;
            if (id == null) return;
            if (resultCode != RESULT_OK || data == null || data.getData() == null) {
                fileResult(id, false, "", "");
                return;
            }
            Uri uri = data.getData();
            String name = displayName(uri, "kalender-accounts.json");
            try {
                InputStream in = getContentResolver().openInputStream(uri);
                if (in == null) {
                    fileResult(id, false, "Die Datei konnte nicht gelesen werden.", "");
                    return;
                }
                ByteArrayOutputStream bos = new ByteArrayOutputStream();
                try {
                    byte[] buf = new byte[8192];
                    int n;
                    int total = 0;
                    while ((n = in.read(buf)) > 0) {
                        total += n;
                        if (total > MAX_FILE_BYTES) {
                            fileResult(id, false, "Die Datei ist zu gross (max. 6 MB).", "");
                            return;
                        }
                        bos.write(buf, 0, n);
                    }
                } finally {
                    try { in.close(); } catch (Exception ignore) { }
                }
                String text = new String(bos.toByteArray(), StandardCharsets.UTF_8);
                if (text.length() > 0 && text.charAt(0) == 0xFEFF) text = text.substring(1);
                fileResult(id, true, text, name);
            } catch (Exception e) {
                fileResult(id, false, "Die Datei konnte nicht gelesen werden.", "");
            }
            return;
        }
        if (requestCode == REQ_SAVE) {
            String id = saveId;
            String name = saveName;
            String content = saveContent;
            saveId = null;
            saveName = null;
            saveContent = null;
            if (id == null) return;
            if (resultCode != RESULT_OK || data == null || data.getData() == null) {
                fileResult(id, false, "", "");
                return;
            }
            Uri uri = data.getData();
            try {
                OutputStream out = getContentResolver().openOutputStream(uri, "wt");
                if (out == null) {
                    fileResult(id, false, "Die Datei konnte nicht gespeichert werden.", "");
                    return;
                }
                try {
                    out.write((content == null ? "" : content).getBytes(StandardCharsets.UTF_8));
                    out.flush();
                } finally {
                    try { out.close(); } catch (Exception ignore) { }
                }
                String actual = displayName(uri, name == null || name.length() == 0 ? "datei.json" : name);
                fileResult(id, true, "", actual);
            } catch (Exception e) {
                fileResult(id, false, "Die Datei konnte nicht gespeichert werden.", "");
            }
        }
    }

    private String displayName(Uri uri, String fallback) {
        String name = null;
        Cursor c = null;
        try {
            c = getContentResolver().query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null);
            if (c != null && c.moveToFirst()) {
                int i = c.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (i >= 0) name = c.getString(i);
            }
        } catch (Exception ignore) {
        } finally {
            if (c != null) {
                try { c.close(); } catch (Exception ignore) { }
            }
        }
        if (name == null || name.length() == 0) {
            String last = uri != null ? uri.getLastPathSegment() : null;
            name = (last != null && last.length() > 0) ? last : fallback;
        }
        return name;
    }

    private void fileResult(final String id, final boolean ok, final String contentOrError, final String name) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (webView == null) return;
                String js = "window.KalenderNative && window.KalenderNative.onFileResult("
                        + JSONObject.quote(id) + "," + (ok ? "true" : "false") + ","
                        + JSONObject.quote(contentOrError == null ? "" : contentOrError) + ","
                        + JSONObject.quote(name == null ? "" : name) + ")";
                webView.evaluateJavascript(js, null);
            }
        });
    }

    // ------------------------------------------------------------------ Externe Links & Clipboard

    void openExternalUrl(final String url) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (url == null) return;
                try {
                    Intent in = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                    in.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(in);
                } catch (Exception e) {
                    Log.d(TAG, "Kein Handler fuer URL: " + url);
                }
            }
        });
    }

    void copyToClipboardNow(final String label, final String text) {
        try {
            android.content.ClipboardManager cm = (android.content.ClipboardManager) getSystemService(CLIPBOARD_SERVICE);
            if (cm != null) {
                cm.setPrimaryClip(android.content.ClipData.newPlainText(label == null ? "KalenderV1.0" : label, text == null ? "" : text));
            }
        } catch (Exception e) {
            Log.d(TAG, "Clipboard nicht verfuegbar");
        }
    }

    // ------------------------------------------------------------------ Lebenszyklus

    @Override
    protected void onDestroy() {
        if (webView != null) {
            try {
                rootView.removeView(webView);
                webView.removeJavascriptInterface("AndroidBridge");
                webView.destroy();
            } catch (Exception ignore) { }
            webView = null;
        }
        if (backend != null) {
            try { backend.close(); } catch (Exception ignore) { }
            backend = null;
        }
        super.onDestroy();
    }

    private static int parseColorSafe(String hex, int fallback) {
        if (hex == null) return fallback;
        try {
            return Color.parseColor(hex.trim());
        } catch (Exception e) {
            return fallback;
        }
    }
}
