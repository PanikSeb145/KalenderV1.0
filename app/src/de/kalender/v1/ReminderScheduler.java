package de.kalender.v1;

import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Plant lokale Terminerinnerungen ueber den AlarmManager.
 *
 * Die Web-Oberflaeche berechnet aus den Terminen des angemeldeten Kontos die
 * zukuenftigen Erinnerungszeitpunkte (K.syncReminders) und uebergibt sie als JSON-Liste:
 *   [{ id, triggerAt, title, body, date }, ...]
 * Der Scheduler loescht alte Alarme, plant die neuen (exakt, wenn erlaubt) und merkt
 * sich die Liste, damit BootReceiver sie nach einem Neustart wiederherstellen kann.
 */
final class ReminderScheduler {

    static final String CHANNEL_ID = "termine";
    static final String ACTION_FIRE = "de.kalender.v1.action.REMINDER_FIRE";
    static final String ACTION_OPEN = "de.kalender.v1.action.OPEN_DATE";
    static final String ACTION_SNOOZE = "de.kalender.v1.action.REMINDER_SNOOZE";
    static final long SNOOZE_MS = 10 * 60 * 1000L;

    private static final String PREFS = "kalender_reminders";
    private static final String KEY_LIST = "scheduled_v1";
    private static final String ALARM_URI = "kalender://reminder/";

    private ReminderScheduler() { }

    static void ensureChannel(Context ctx) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        try {
            NotificationChannel ch = new NotificationChannel(CHANNEL_ID, "Terminerinnerungen", NotificationManager.IMPORTANCE_HIGH);
            ch.setDescription("Erinnerungen an Termine aus KalenderV1.1");
            ch.enableVibration(true);
            nm.createNotificationChannel(ch);
        } catch (Exception ignore) { }
    }

    private static SharedPreferences prefs(Context ctx) {
        return ctx.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static String clean(String s) {
        return s == null ? "" : s;
    }

    /** Ersetzt alle geplanten Erinnerungen durch die uebergebene Liste. */
    static synchronized void sync(Context ctx, String json) {
        Context app = ctx.getApplicationContext();
        cancelStored(app);
        long now = System.currentTimeMillis();
        JSONArray keep = new JSONArray();
        if (json != null && json.trim().length() > 0) {
            try {
                JSONArray in = new JSONArray(json);
                for (int i = 0; i < in.length(); i++) {
                    JSONObject src = in.optJSONObject(i);
                    if (src == null) continue;
                    String id = clean(src.optString("id", "")).trim();
                    long at = src.optLong("triggerAt", 0L);
                    if (id.length() == 0 || id.length() > 80 || at <= now) continue;
                    String title = clean(src.optString("title", "Termin"));
                    String body = clean(src.optString("body", ""));
                    String date = clean(src.optString("date", ""));
                    if (scheduleAlarm(app, id, id, at, title, body, date)) {
                        try {
                            JSONObject o = new JSONObject();
                            o.put("id", id);
                            o.put("triggerAt", at);
                            o.put("title", title);
                            o.put("body", body);
                            o.put("date", date);
                            keep.put(o);
                        } catch (Exception ignore) { }
                    }
                }
            } catch (Exception ignore) { }
        }
        prefs(app).edit().putString(KEY_LIST, keep.toString()).apply();
    }

    /** Stellt gespeicherte Erinnerungen nach Geraete-Neustart / App-Update wieder her. */
    static synchronized void rescheduleStored(Context ctx) {
        Context app = ctx.getApplicationContext();
        String old = prefs(app).getString(KEY_LIST, "");
        if (old == null || old.length() == 0) return;
        long now = System.currentTimeMillis();
        try {
            JSONArray arr = new JSONArray(old);
            for (int i = 0; i < arr.length(); i++) {
                JSONObject o = arr.optJSONObject(i);
                if (o == null) continue;
                String id = clean(o.optString("id", ""));
                long at = o.optLong("triggerAt", 0L);
                if (id.length() == 0 || at <= now) continue;
                scheduleAlarm(app, id, id, at, clean(o.optString("title", "Termin")),
                        clean(o.optString("body", "")), clean(o.optString("date", "")));
            }
        } catch (Exception ignore) { }
    }

    /** Plant eine verschobene Erinnerung ("Spaeter erinnern") zehn Minuten in der Zukunft. */
    static void snooze(Context ctx, String id, String title, String body, String date) {
        if (id == null || id.length() == 0) return;
        scheduleAlarm(ctx.getApplicationContext(), id + "|snooze", id, System.currentTimeMillis() + SNOOZE_MS,
                clean(title), clean(body), clean(date));
    }

    private static void cancelStored(Context app) {
        SharedPreferences p = prefs(app);
        String old = p.getString(KEY_LIST, "");
        p.edit().remove(KEY_LIST).apply();
        if (old == null || old.length() == 0) return;
        AlarmManager am = (AlarmManager) app.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        try {
            JSONArray arr = new JSONArray(old);
            for (int i = 0; i < arr.length(); i++) {
                JSONObject o = arr.optJSONObject(i);
                if (o == null) continue;
                String id = clean(o.optString("id", ""));
                if (id.length() == 0) continue;
                PendingIntent pi = existingAlarmIntent(app, id);
                if (pi != null) {
                    am.cancel(pi);
                    pi.cancel();
                }
            }
        } catch (Exception ignore) { }
    }

    private static Intent alarmIntent(Context app, String alarmKey) {
        Intent in = new Intent(app, ReminderReceiver.class);
        in.setAction(ACTION_FIRE);
        in.setData(Uri.parse(ALARM_URI + Uri.encode(alarmKey)));
        return in;
    }

    private static PendingIntent existingAlarmIntent(Context app, String alarmKey) {
        return PendingIntent.getBroadcast(app, alarmKey.hashCode(), alarmIntent(app, alarmKey),
                PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE);
    }

    private static boolean scheduleAlarm(Context app, String alarmKey, String baseId, long triggerAt,
                                         String title, String body, String date) {
        AlarmManager am = (AlarmManager) app.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return false;
        try {
            Intent in = alarmIntent(app, alarmKey);
            in.putExtra("id", baseId);
            in.putExtra("baseId", baseId);
            in.putExtra("alarmKey", alarmKey);
            in.putExtra("title", title);
            in.putExtra("body", body);
            in.putExtra("date", date);
            PendingIntent pi = PendingIntent.getBroadcast(app, alarmKey.hashCode(), in,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            if (pi == null) return false;
            boolean exact = true;
            if (Build.VERSION.SDK_INT >= 31) {
                try {
                    exact = am.canScheduleExactAlarms();
                } catch (Exception e) {
                    exact = false;
                }
            }
            if (exact) {
                try {
                    am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pi);
                } catch (SecurityException se) {
                    am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pi);
                }
            } else {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pi);
            }
            return true;
        } catch (Exception e) {
            return false;
        }
    }
}
