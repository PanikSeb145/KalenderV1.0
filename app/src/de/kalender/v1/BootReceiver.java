package de.kalender.v1;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * Stellt geplante Terminerinnerungen nach Neustart, App-Update oder Zeit-/Zeitzonenwechsel wieder her.
 */
public final class BootReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null || intent == null || intent.getAction() == null) return;
        String action = intent.getAction();
        if (Intent.ACTION_BOOT_COMPLETED.equals(action)
                || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)
                || Intent.ACTION_TIME_CHANGED.equals(action)
                || Intent.ACTION_TIMEZONE_CHANGED.equals(action)
                || "android.intent.action.QUICKBOOT_POWERON".equals(action)) {
            try {
                ReminderScheduler.ensureChannel(context);
                ReminderScheduler.rescheduleStored(context);
            } catch (Exception ignore) { }
        }
    }
}
