package com.zd.fitself;

import android.Manifest;
import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.provider.MediaStore;
import android.provider.Settings;
import android.speech.tts.TextToSpeech;
import android.util.Log;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Locale;

/**
 * 自健 FitSelf · 安卓壳
 * 全部界面在 assets/www 下（离线）；本类负责：本地资源拦截、系统返回键、文件选择、震动、亮屏、APK 下载校验与安装。
 */
public class MainActivity extends Activity {
    private static final String TAG = "FitSelf";
    private static final String HOST = "appassets.androidplatform.net";
    private static final int REQ_FILE = 1001;
    private static final int REQ_PERM = 1002;
    private static final String CHANNEL_ID = "fitself_train";
    private WebView web;
    private ValueCallback<Uri[]> filePathCallback;
    private Uri pendingApkUri;
    private TextToSpeech tts;
    private volatile boolean ttsReady = false;
    private String pendingPermName = null;
    private String pendingGeoOrigin = null;
    private GeolocationPermissions.Callback pendingGeoCallback = null;
    private SensorManager sensorMgr;
    private Sensor stepSensor;
    private volatile float stepValue = -1f;
    private boolean stepListening = false;

    private final SensorEventListener stepListener = new SensorEventListener() {
        @Override public void onSensorChanged(SensorEvent event) {
            if (event != null && event.values != null && event.values.length > 0) stepValue = event.values[0];
        }
        @Override public void onAccuracyChanged(Sensor sensor, int accuracy) { }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().setBackgroundDrawableResource(R.color.bg);
        getWindow().setStatusBarColor(0xFF0C0E10);
        getWindow().setNavigationBarColor(0xFF0F1215);

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(0xFF0C0E10);
        web = new WebView(this);
        web.setBackgroundColor(0xFF0C0E10);
        root.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setTextZoom(100);
        s.setGeolocationEnabled(true);
        createNotificationChannel();
        try {
            sensorMgr = (SensorManager) getSystemService(SENSOR_SERVICE);
            if (sensorMgr != null) stepSensor = sensorMgr.getDefaultSensor(Sensor.TYPE_STEP_COUNTER);
        } catch (Exception ignored) {}

        web.addJavascriptInterface(new Bridge(), "FitApp");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri u = request.getUrl();
                if (u != null && HOST.equals(u.getHost())) {
                    String path = u.getPath();
                    if (path == null || path.equals("/")) path = "/index.html";
                    try {
                        InputStream is = getAssets().open("www" + path);
                        return new WebResourceResponse(guessMime(path), mimeIsText(path) ? "utf-8" : null, 200, "OK", null, is);
                    } catch (IOException e) {
                        return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", null,
                                new ByteArrayInputStream("not found".getBytes()));
                    }
                }
                return super.shouldInterceptRequest(view, request);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri u = request.getUrl();
                if (u == null) return false;
                String sch = u.getScheme();
                if ("http".equals(sch) || "https".equals(sch)) {
                    openExternal(u);
                    return true;
                }
                return false;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
                if (hasPerm(Manifest.permission.ACCESS_FINE_LOCATION) || hasPerm(Manifest.permission.ACCESS_COARSE_LOCATION)) {
                    callback.invoke(origin, true, false);
                } else {
                    pendingGeoOrigin = origin;
                    pendingGeoCallback = callback;
                    if (pendingPermName == null) pendingPermName = "location";
                    requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION}, REQ_PERM);
                }
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, WebChromeClient.FileChooserParams params) {
                if (filePathCallback != null) {
                    filePathCallback.onReceiveValue(null);
                }
                filePathCallback = callback;
                try {
                    Intent i = new Intent(Intent.ACTION_GET_CONTENT);
                    i.addCategory(Intent.CATEGORY_OPENABLE);
                    i.setType("audio/*");
                    startActivityForResult(Intent.createChooser(i, "选择音乐文件"), REQ_FILE);
                    return true;
                } catch (Exception e) {
                    filePathCallback = null;
                    return false;
                }
            }
        });
        try {
            tts = new TextToSpeech(this, new TextToSpeech.OnInitListener() {
                @Override public void onInit(int status) {
                    if (status == TextToSpeech.SUCCESS && tts != null) {
                        try {
                            int r = tts.setLanguage(Locale.CHINA);
                            ttsReady = (r != TextToSpeech.LANG_MISSING_DATA && r != TextToSpeech.LANG_NOT_SUPPORTED);
                        } catch (Exception ignored) {}
                    }
                }
            });
        } catch (Exception ignored) {}
        web.loadUrl("https://" + HOST + "/index.html");
    }

    private static String guessMime(String path) {
        String p = path.toLowerCase();
        if (p.endsWith(".html") || p.endsWith(".htm")) return "text/html";
        if (p.endsWith(".js")) return "application/javascript";
        if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".json")) return "application/json";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".jpg") || p.endsWith(".jpeg")) return "image/jpeg";
        if (p.endsWith(".svg")) return "image/svg+xml";
        if (p.endsWith(".ico")) return "image/x-icon";
        if (p.endsWith(".mp3")) return "audio/mpeg";
        if (p.endsWith(".m4a") || p.endsWith(".aac")) return "audio/mp4";
        if (p.endsWith(".ogg")) return "audio/ogg";
        if (p.endsWith(".wav")) return "audio/wav";
        return "application/octet-stream";
    }

    private static boolean mimeIsText(String path) {
        String p = path.toLowerCase();
        return p.endsWith(".html") || p.endsWith(".htm") || p.endsWith(".js") || p.endsWith(".css")
                || p.endsWith(".json") || p.endsWith(".svg");
    }

    private void openExternal(Uri u) {
        try {
            Intent i = new Intent(Intent.ACTION_VIEW, u);
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(i);
        } catch (Exception e) {
            toast("无法打开链接");
        }
    }

    private void toast(final String msg) {
        runOnUiThread(new Runnable() {
            @Override public void run() { Toast.makeText(MainActivity.this, msg, Toast.LENGTH_SHORT).show(); }
        });
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= 26) {
            try {
                NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
                if (nm != null) {
                    NotificationChannel ch = new NotificationChannel(CHANNEL_ID, "训练提醒", NotificationManager.IMPORTANCE_DEFAULT);
                    ch.setDescription("训练完成、户外运动完成等提醒");
                    nm.createNotificationChannel(ch);
                }
            } catch (Exception ignored) {}
        }
    }

    private boolean hasPerm(String p) {
        if (Build.VERSION.SDK_INT < 23) return true;
        try { return checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED; } catch (Exception e) { return false; }
    }

    /** 权限状态：location / activity / notification，返回 granted 或 denied */
    private String permState(String name) {
        if ("location".equals(name)) {
            return (hasPerm(Manifest.permission.ACCESS_FINE_LOCATION) || hasPerm(Manifest.permission.ACCESS_COARSE_LOCATION)) ? "granted" : "denied";
        }
        if ("activity".equals(name)) {
            if (Build.VERSION.SDK_INT < 29) return "granted";
            return hasPerm(Manifest.permission.ACTIVITY_RECOGNITION) ? "granted" : "denied";
        }
        if ("notification".equals(name)) {
            if (Build.VERSION.SDK_INT < 33) return "granted";
            return hasPerm("android.permission.POST_NOTIFICATIONS") ? "granted" : "denied";
        }
        return "denied";
    }

    private String permStatusJSON() {
        try {
            JSONObject o = new JSONObject();
            o.put("location", permState("location"));
            o.put("activity", permState("activity"));
            o.put("notification", permState("notification"));
            o.put("sdk", Build.VERSION.SDK_INT);
            return o.toString();
        } catch (Exception e) { return "{}"; }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode != REQ_PERM) return;
        boolean granted = false;
        if (grantResults != null) {
            for (int g : grantResults) { if (g == PackageManager.PERMISSION_GRANTED) { granted = true; break; } }
        }
        String name = pendingPermName;
        pendingPermName = null;
        try {
            if (pendingGeoCallback != null) {
                boolean geoOk = hasPerm(Manifest.permission.ACCESS_FINE_LOCATION) || hasPerm(Manifest.permission.ACCESS_COARSE_LOCATION);
                pendingGeoCallback.invoke(pendingGeoOrigin, geoOk, false);
                pendingGeoCallback = null;
                pendingGeoOrigin = null;
            }
        } catch (Exception ignored) {}
        try {
            JSONObject o = new JSONObject();
            o.put("type", "permission");
            if (name != null) o.put("name", name);
            o.put("granted", granted);
            o.put("status", permStatusJSON());
            emit(o.toString());
        } catch (Exception ignored) {}
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_FILE) {
            if (filePathCallback != null) {
                filePathCallback.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(resultCode, data));
                filePathCallback = null;
            }
        }
    }

    @Override
    public void onBackPressed() {
        if (web == null) { super.onBackPressed(); return; }
        web.evaluateJavascript("(window.__onBack && window.__onBack()) ? 'true' : 'false'", new ValueCallback<String>() {
            @Override
            public void onReceiveValue(String value) {
                boolean handled = value != null && value.contains("true");
                if (!handled) {
                    moveTaskToBack(true);
                }
            }
        });
    }

    @Override
    protected void onDestroy() {
        try { if (sensorMgr != null && stepListening) sensorMgr.unregisterListener(stepListener); } catch (Exception ignored) {}
        try { if (tts != null) { tts.stop(); tts.shutdown(); } } catch (Exception ignored) {}
        try { if (web != null) { web.destroy(); } } catch (Exception ignored) {}
        super.onDestroy();
    }

    private void emit(String json) {
        final String js = "window.__updateEvent && window.__updateEvent(" + json + ")";
        runOnUiThread(new Runnable() {
            @Override public void run() {
                try { if (web != null) web.evaluateJavascript(js, null); } catch (Exception ignored) {}
            }
        });
    }

    private void emitPermission(String name, boolean granted) {
        try {
            JSONObject o = new JSONObject();
            o.put("type", "permission");
            if (name != null) o.put("name", name);
            o.put("granted", granted);
            o.put("status", permStatusJSON());
            emit(o.toString());
        } catch (Exception ignored) {}
    }

    private void emitSimple(String type, String key, String value) {
        try {
            JSONObject o = new JSONObject();
            o.put("type", type);
            if (key != null) o.put(key, value);
            emit(o.toString());
        } catch (Exception ignored) {}
    }

    private static String toHex(byte[] bytes) {
        StringBuilder sb = new StringBuilder();
        for (byte b : bytes) sb.append(String.format("%02x", b));
        return sb.toString();
    }

    private void launchInstaller(Uri uri) {
        try {
            if (Build.VERSION.SDK_INT >= 26 && !getPackageManager().canRequestPackageInstalls()) {
                pendingApkUri = uri;
                emitSimple("need_permission", null, null);
                Intent i = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName()));
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(i);
                return;
            }
            Intent i = new Intent(Intent.ACTION_VIEW);
            i.setDataAndType(uri, "application/vnd.android.package-archive");
            i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            emitSimple("installing", null, null);
            startActivity(i);
        } catch (Exception e) {
            emitSimple("error", "msg", "无法调起安装器：" + e.getMessage());
        }
    }

    /** 供网页调用的原生能力 */
    class Bridge {
        @JavascriptInterface
        public String getVersionName() {
            try { return getPackageManager().getPackageInfo(getPackageName(), 0).versionName; } catch (Exception e) { return "2.6.0"; }
        }

        @JavascriptInterface
        public int getVersionCode() {
            try { return getPackageManager().getPackageInfo(getPackageName(), 0).versionCode; } catch (Exception e) { return 9; }
        }

        @JavascriptInterface
        public String getPermissionStatus() { return permStatusJSON(); }

        @JavascriptInterface
        public void requestPermission(final String name) {
            runOnUiThread(new Runnable() {
                @Override public void run() {
                    try {
                        String[] reqs;
                        if ("location".equals(name)) {
                            reqs = new String[]{Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION};
                        } else if ("activity".equals(name)) {
                            if (Build.VERSION.SDK_INT < 29) { emitPermission(name, true); return; }
                            reqs = new String[]{Manifest.permission.ACTIVITY_RECOGNITION};
                        } else if ("notification".equals(name)) {
                            if (Build.VERSION.SDK_INT < 33) { emitPermission(name, true); return; }
                            reqs = new String[]{"android.permission.POST_NOTIFICATIONS"};
                        } else { return; }
                        if ("granted".equals(permState(name))) { emitPermission(name, true); return; }
                        pendingPermName = name;
                        requestPermissions(reqs, REQ_PERM);
                    } catch (Exception e) {
                        emitPermission(name, false);
                    }
                }
            });
        }

        @JavascriptInterface
        public void openAppSettings() {
            runOnUiThread(new Runnable() {
                @Override public void run() {
                    try {
                        Intent i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName()));
                        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        startActivity(i);
                    } catch (Exception ignored) {}
                }
            });
        }

        /** 计步传感器累计步数（开机以来）；没有传感器或未授权 returns -1 */
        @JavascriptInterface
        public float getSteps() {
            try {
                if (stepSensor == null || sensorMgr == null) return -1f;
                if (Build.VERSION.SDK_INT >= 29 && !hasPerm(Manifest.permission.ACTIVITY_RECOGNITION)) return -1f;
                if (!stepListening) {
                    stepListening = sensorMgr.registerListener(stepListener, stepSensor, SensorManager.SENSOR_DELAY_NORMAL);
                }
                return stepValue;
            } catch (Exception e) { return -1f; }
        }

        @JavascriptInterface
        public void notifyDone(final String title, final String text) {
            try {
                if (Build.VERSION.SDK_INT >= 33 && !hasPerm("android.permission.POST_NOTIFICATIONS")) return;
                runOnUiThread(new Runnable() {
                    @Override public void run() {
                        try {
                            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
                            if (nm == null) return;
                            Intent open = new Intent(MainActivity.this, MainActivity.class);
                            open.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
                            int flags = PendingIntent.FLAG_UPDATE_CURRENT;
                            if (Build.VERSION.SDK_INT >= 23) flags |= PendingIntent.FLAG_IMMUTABLE;
                            PendingIntent pi = PendingIntent.getActivity(MainActivity.this, 0, open, flags);
                            Notification.Builder b;
                            if (Build.VERSION.SDK_INT >= 26) b = new Notification.Builder(MainActivity.this, CHANNEL_ID);
                            else b = new Notification.Builder(MainActivity.this);
                            b.setSmallIcon(android.R.drawable.ic_dialog_info)
                             .setContentTitle(title == null ? "自健 FitSelf" : title)
                             .setContentText(text == null ? "" : text)
                             .setAutoCancel(true)
                             .setContentIntent(pi);
                            nm.notify((int) (System.currentTimeMillis() % 100000), b.build());
                        } catch (Exception ignored) {}
                    }
                });
            } catch (Exception ignored) {}
        }

        @JavascriptInterface
        public void openUrl(final String url) {
            if (url == null || !(url.startsWith("http://") || url.startsWith("https://"))) return;
            runOnUiThread(new Runnable() { @Override public void run() { openExternal(Uri.parse(url)); } });
        }

        @JavascriptInterface
        public void vibrate(final int ms) {
            try {
                Vibrator v = (Vibrator) getSystemService(VIBRATOR_SERVICE);
                if (v == null || !v.hasVibrator()) return;
                long t = Math.max(1, Math.min(800, ms));
                if (Build.VERSION.SDK_INT >= 26) v.vibrate(VibrationEffect.createOneShot(t, VibrationEffect.DEFAULT_AMPLITUDE));
                else v.vibrate(t);
            } catch (Exception ignored) {}
        }

        @JavascriptInterface
        public void speak(final String text) {
            if (text == null || text.length() == 0) return;
            try {
                if (tts != null && ttsReady) {
                    tts.stop();
                    tts.speak(text.length() > 480 ? text.substring(0, 480) : text, TextToSpeech.QUEUE_FLUSH, null, "fitself");
                }
            } catch (Exception ignored) {}
        }

        @JavascriptInterface
        public void stopSpeak() {
            try { if (tts != null) tts.stop(); } catch (Exception ignored) {}
        }

        @JavascriptInterface
        public void setKeepScreenOn(final boolean on) {
            runOnUiThread(new Runnable() { @Override public void run() {
                if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            }});
        }

        @JavascriptInterface
        public void downloadAndInstall(final String url, final String sha256, final String filename) {
            new Thread(new Runnable() { @Override public void run() { doDownloadAndInstall(url, sha256, filename); } }).start();
        }

        @JavascriptInterface
        public void installPending() {
            runOnUiThread(new Runnable() { @Override public void run() {
                if (pendingApkUri != null) launchInstaller(pendingApkUri);
                else emitSimple("error", "msg", "安装包不存在，请重新下载");
            }});
        }
    }

    private void doDownloadAndInstall(String url, String sha256, String filename) {
        File tmp = new File(getCacheDir(), "update.apk");
        HttpURLConnection conn = null;
        try {
            if (url == null || !(url.startsWith("https://"))) { emitSimple("error", "msg", "下载地址不合法"); return; }
            URL u = new URL(url);
            conn = (HttpURLConnection) u.openConnection();
            conn.setInstanceFollowRedirects(true);
            conn.setConnectTimeout(20000);
            conn.setReadTimeout(60000);
            conn.setRequestProperty("User-Agent", "FitSelf-Updater");
            conn.setRequestProperty("Accept", "application/octet-stream");
            int code = conn.getResponseCode();
            if (code != HttpURLConnection.HTTP_OK) { emitSimple("error", "msg", "下载失败 HTTP " + code); return; }
            long total = conn.getContentLengthLong();
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            long done = 0; long lastPct = -1;
            InputStream in = conn.getInputStream();
            FileOutputStream out = new FileOutputStream(tmp);
            byte[] buf = new byte[65536];
            int n;
            while ((n = in.read(buf)) > 0) {
                out.write(buf, 0, n);
                md.update(buf, 0, n);
                done += n;
                if (total > 0) {
                    long pct = done * 100 / total;
                    if (pct != lastPct) {
                        lastPct = pct;
                        try { JSONObject o = new JSONObject(); o.put("type", "progress"); o.put("pct", (int) pct); emit(o.toString()); } catch (Exception ignored) {}
                    }
                }
            }
            out.close(); in.close();
            String actual = toHex(md.digest());
            if (sha256 != null && sha256.length() > 0 && !sha256.equalsIgnoreCase(actual)) {
                tmp.delete();
                emitSimple("error", "msg", "安装包校验失败（SHA-256 不一致），已丢弃");
                return;
            }
            if (filename == null || filename.length() == 0) filename = "fit-self-update.apk";
            if (!filename.endsWith(".apk")) filename = filename + ".apk";

            ContentValues v = new ContentValues();
            v.put(MediaStore.Downloads.DISPLAY_NAME, filename);
            v.put(MediaStore.Downloads.MIME_TYPE, "application/vnd.android.package-archive");
            v.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/FitSelf");
            v.put(MediaStore.Downloads.IS_PENDING, 1);
            Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
            if (uri == null) { emitSimple("error", "msg", "无法写入下载目录"); return; }
            OutputStream os = getContentResolver().openOutputStream(uri);
            FileInputStream fis = new FileInputStream(tmp);
            byte[] b2 = new byte[65536]; int m;
            while ((m = fis.read(b2)) > 0) os.write(b2, 0, m);
            os.close(); fis.close();
            ContentValues doneV = new ContentValues();
            doneV.put(MediaStore.Downloads.IS_PENDING, 0);
            getContentResolver().update(uri, doneV, null, null);
            tmp.delete();
            pendingApkUri = uri;
            emitSimple("saved", null, null);
            final Uri furi = uri;
            runOnUiThread(new Runnable() { @Override public void run() { launchInstaller(furi); } });
        } catch (Exception e) {
            Log.w(TAG, "update failed", e);
            emitSimple("error", "msg", e.getMessage() == null ? e.toString() : e.getMessage());
        } finally {
            if (conn != null) conn.disconnect();
        }
    }
}