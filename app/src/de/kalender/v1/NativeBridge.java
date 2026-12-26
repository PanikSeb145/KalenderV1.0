package de.kalender.v1;

import android.os.Build;
import android.webkit.JavascriptInterface;

import com.kalender.core.Backend;

import org.json.JSONObject;

/**
 * JavaScript-Bruecke (window.AndroidBridge).
 *
 * Alle Methoden werden vom WebView auf seinem JavaBridge-Thread aufgerufen, nicht auf dem
 * UI-Thread. RPC-Aufrufe laufen deshalb direkt und synchron in das Backend; UI-nahe
 * Aktionen (Berechtigung, Dateidialoge, Systemleisten) werden in MainActivity auf den
 * UI-Thread weitergereicht.
 */
public final class NativeBridge {

    private final MainActivity activity;
    private final Backend backend;

    NativeBridge(MainActivity activity, Backend backend) {
        this.activity = activity;
        this.backend = backend;
    }

    /** Synchroner RPC-Aufruf: liefert exakt das JSON-Format von Backend.handle zurueck. */
    @JavascriptInterface
    public String rpc(String action, String payloadJson) {
        try {
            return backend.handle(action, payloadJson);
        } catch (Throwable t) {
            return "{\"ok\":false,\"error\":\"Interner Fehler. Bitte versuche es erneut.\"}";
        }
    }

    @JavascriptInterface
    public String getAppInfo() {
        try {
            JSONObject o = new JSONObject();
            o.put("version", MainActivity.VERSION_NAME);
            o.put("platform", "android");
            o.put("sdk", Build.VERSION.SDK_INT);
            o.put("device", Build.MANUFACTURER + " " + Build.MODEL);
            o.put("android", Build.VERSION.RELEASE);
            return o.toString();
        } catch (Exception e) {
            return "{\"version\":\"" + MainActivity.VERSION_NAME + "\",\"platform\":\"android\",\"sdk\":0}";
        }
    }

    @JavascriptInterface
    public void setChrome(String bg, String dark, String accent) {
        activity.applyChrome(bg, "1".equals(dark), accent);
    }

    @JavascriptInterface
    public void copyToClipboard(String label, String text) {
        activity.copyToClipboardNow(label, text);
    }

    @JavascriptInterface
    public void pickFile(String id) {
        activity.startPickFile(id);
    }

    @JavascriptInterface
    public void saveFile(String id, String name, String mime, String content) {
        activity.startSaveFile(id, name, mime, content);
    }

    @JavascriptInterface
    public void syncReminders(String json) {
        try {
            ReminderScheduler.sync(activity.getApplicationContext(), json);
        } catch (Throwable t) {
            // Erinnerungen sind eine Zusatzfunktion; Fehler duerfen die App nie stoeren.
        }
    }

    @JavascriptInterface
    public void ensureNotificationPermission(String id) {
        activity.requestNotificationPermission(id);
    }

    @JavascriptInterface
    public void openUrl(String url) {
        activity.openExternalUrl(url);
    }
}
