package com.zd.fitself;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** 开机或 App 升级后恢复久坐提醒的定时 */
public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        try {
            String a = intent == null ? "" : String.valueOf(intent.getAction());
            if (Intent.ACTION_BOOT_COMPLETED.equals(a) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(a)) {
                SitReminderReceiver.schedule(context);
            }
        } catch (Exception ignored) {}
    }
}
