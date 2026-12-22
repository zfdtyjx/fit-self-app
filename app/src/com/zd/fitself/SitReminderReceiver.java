package com.zd.fitself;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;

import java.util.Calendar;

/**
 * 自健 FitSelf v2.8.0 · 久坐提醒
 * 用 AlarmManager 定时发系统通知（App 退到后台也会提醒）；训练/户外运动进行中由网页端设置静音时段；
 * 夜间安静时段不发通知，自动顺延到安静时段结束。
 */
public class SitReminderReceiver extends BroadcastReceiver {
    public static final String CHANNEL_ID = "fitself_sit";
    public static final String PREFS = "fitself_sit";
    private static final int REQ_ALARM = 4101;
    private static final int NOTIFY_ID = 4201;

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static void ensureChannel(Context c) {
        if (Build.VERSION.SDK_INT >= 26) {
            try {
                NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
                if (nm != null && nm.getNotificationChannel(CHANNEL_ID) == null) {
                    NotificationChannel ch = new NotificationChannel(CHANNEL_ID, "久坐提醒", NotificationManager.IMPORTANCE_DEFAULT);
                    ch.setDescription("久坐一段时间后提醒起身活动");
                    nm.createNotificationChannel(ch);
                }
            } catch (Exception ignored) {}
        }
    }

    static boolean inQuiet(int hour, int qs, int qe) {
        if (qs == qe) return false;
        if (qs < qe) return hour >= qs && hour < qe;
        return hour >= qs || hour < qe;
    }

    static int intervalOf(SharedPreferences sp) {
        return Math.max(15, Math.min(240, sp.getInt("interval", 60)));
    }

    static long nextTrigger(Context c, long now) {
        SharedPreferences sp = prefs(c);
        long t = now + intervalOf(sp) * 60000L;
        int qs = sp.getInt("quietStart", 22), qe = sp.getInt("quietEnd", 8);
        Calendar cal = Calendar.getInstance();
        cal.setTimeInMillis(t);
        int h = cal.get(Calendar.HOUR_OF_DAY);
        if (inQuiet(h, qs, qe)) {
            cal.set(Calendar.HOUR_OF_DAY, qe);
            cal.set(Calendar.MINUTE, 0);
            cal.set(Calendar.SECOND, 0);
            cal.set(Calendar.MILLISECOND, 0);
            if (cal.getTimeInMillis() <= t) cal.add(Calendar.DAY_OF_MONTH, 1);
            t = cal.getTimeInMillis();
        }
        return t;
    }

    static PendingIntent pending(Context c) {
        Intent i = new Intent(c, SitReminderReceiver.class);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= 23) flags |= PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getBroadcast(c, REQ_ALARM, i, flags);
    }

    /** 按当前设置排下一次提醒；关闭时取消闹钟 */
    static void schedule(Context c) {
        try {
            SharedPreferences sp = prefs(c);
            AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
            if (am == null) return;
            PendingIntent pi = pending(c);
            if (!sp.getBoolean("enabled", false)) {
                am.cancel(pi);
                return;
            }
            long t = nextTrigger(c, System.currentTimeMillis());
            try {
                if (Build.VERSION.SDK_INT >= 23) am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, t, pi);
                else am.set(AlarmManager.RTC_WAKEUP, t, pi);
            } catch (Exception e) {
                try { am.set(AlarmManager.RTC_WAKEUP, t, pi); } catch (Exception ignored) {}
            }
        } catch (Exception ignored) {}
    }

    static void cancel(Context c) {
        try {
            AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
            if (am != null) am.cancel(pending(c));
        } catch (Exception ignored) {}
    }

    static void notifyNow(Context c, String title, String text) {
        try {
            if (Build.VERSION.SDK_INT >= 33 && c.checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED) return;
            ensureChannel(c);
            NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;
            Intent open = new Intent(c, MainActivity.class);
            open.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            int flags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= 23) flags |= PendingIntent.FLAG_IMMUTABLE;
            PendingIntent pi = PendingIntent.getActivity(c, 0, open, flags);
            Notification.Builder b;
            if (Build.VERSION.SDK_INT >= 26) b = new Notification.Builder(c, CHANNEL_ID);
            else b = new Notification.Builder(c);
            b.setSmallIcon(android.R.drawable.ic_dialog_info)
             .setContentTitle(title == null ? "久坐提醒" : title)
             .setContentText(text == null ? "" : text)
             .setStyle(new Notification.BigTextStyle().bigText(text == null ? "" : text))
             .setAutoCancel(true)
             .setContentIntent(pi);
            nm.notify(NOTIFY_ID, b.build());
        } catch (Exception ignored) {}
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        SharedPreferences sp = prefs(context);
        if (!sp.getBoolean("enabled", false)) return;
        long now = System.currentTimeMillis();
        long muteUntil = sp.getLong("muteUntil", 0);
        long last = sp.getLong("lastNotify", 0);
        int interval = intervalOf(sp);
        int qs = sp.getInt("quietStart", 22), qe = sp.getInt("quietEnd", 8);
        int hour = Calendar.getInstance().get(Calendar.HOUR_OF_DAY);
        boolean should = muteUntil <= now && !inQuiet(hour, qs, qe) && (now - last >= interval * 60000L * 7 / 10);
        if (should) {
            String[] tips = {
                "坐太久了，起来活动 2 分钟：伸伸腰、走一走，做 5 次深蹲",
                "起来接杯水、转转肩颈，看看远处让眼睛也歇一下",
                "久坐容易腰背发紧，站起来走两步，顺便深呼吸几次"
            };
            int idx = (int) ((now / 60000L) % tips.length);
            notifyNow(context, "久坐提醒", tips[idx]);
            sp.edit().putLong("lastNotify", now).apply();
        }
        schedule(context);
    }
}
