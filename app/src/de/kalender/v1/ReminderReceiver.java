package de.kalender.v1;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.drawable.Icon;
import android.net.Uri;
import android.os.Build;

/**
 * Empfaengt faellige Erinnerungen des AlarmManager und zeigt eine lokale Benachrichtigung.
 * Aktionen: "Spaeter erinnern" (10 Minuten) und Tippen (oeffnet den Tag in der App).
 */
public final class ReminderReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null || intent == null) return;
        final Context app = context.getApplicationContext();
        String action = intent.getAction();
        String baseId = intent.getStringExtra("baseId");
        if (baseId == null) baseId = intent.getStringExtra("id");
        if (baseId == null || baseId.length() == 0) return;
        String title = intent.getStringExtra("title");
        if (title == null || title.length() == 0) title = "Termin";
        String body = intent.getStringExtra("body");
        if (body == null) body = "";
        String date = intent.getStringExtra("date");
        if (date == null) date = "";

        if (ReminderScheduler.ACTION_SNOOZE.equals(action)) {
            ReminderScheduler.snooze(app, baseId, title, body, date);
            NotificationManager nm = (NotificationManager) app.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) {
                try { nm.cancel(baseId.hashCode()); } catch (Exception ignore) { }
            }
            return;
        }

        ReminderScheduler.ensureChannel(app);

        if (Build.VERSION.SDK_INT >= 33) {
            if (app.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                return;
            }
        }

        NotificationManager nm = (NotificationManager) app.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        try {
            // Tippen auf die Benachrichtigung: Tag in der App oeffnen
            Intent open = new Intent(app, MainActivity.class);
            open.setAction(ReminderScheduler.ACTION_OPEN);
            open.setData(Uri.parse("kalender://open/" + Uri.encode(date)));
            open.putExtra("openDate", date);
            open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            PendingIntent contentPi = PendingIntent.getActivity(app, baseId.hashCode(), open,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

            // Aktion "Spaeter erinnern"
            Intent snooze = new Intent(app, ReminderReceiver.class);
            snooze.setAction(ReminderScheduler.ACTION_SNOOZE);
            snooze.setData(Uri.parse("kalender://snooze/" + Uri.encode(baseId)));
            snooze.putExtra("id", baseId);
            snooze.putExtra("baseId", baseId);
            snooze.putExtra("title", title);
            snooze.putExtra("body", body);
            snooze.putExtra("date", date);
            PendingIntent snoozePi = PendingIntent.getBroadcast(app, baseId.hashCode() + 17, snooze,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

            Notification.Action snoozeAction = new Notification.Action.Builder(
                    Icon.createWithResource(app, R.drawable.ic_stat_calendar),
                    "Später erinnern (10 Min.)", snoozePi).build();

            Notification.Builder b = new Notification.Builder(app, ReminderScheduler.CHANNEL_ID)
                    .setSmallIcon(R.drawable.ic_stat_calendar)
                    .setContentTitle(title)
                    .setContentText(body)
                    .setStyle(new Notification.BigTextStyle().bigText(body))
                    .setAutoCancel(true)
                    .setCategory(Notification.CATEGORY_REMINDER)
                    .setVisibility(Notification.VISIBILITY_PRIVATE)
                    .setColor(0xFF4F6BED)
                    .setWhen(System.currentTimeMillis())
                    .setShowWhen(true)
                    .setContentIntent(contentPi)
                    .addAction(snoozeAction);

            nm.notify(baseId.hashCode(), b.build());
        } catch (Exception ignore) {
            // Benachrichtigung ist eine Komfortfunktion und darf nie zum Absturz fuehren.
        }
    }
}
