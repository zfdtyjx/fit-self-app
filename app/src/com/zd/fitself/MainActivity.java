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
import android.content.pm.PackageInfo;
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

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedInputStream;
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
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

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
    /** v2.7.0 起轻量更新原生壳基线：只有改了安卓原生代码才递增，并与 version_code 保持一致 */
    private static final int LITE_NATIVE_BASELINE = 11;
    private WebView web;
    private volatile File activeHotDir = null;
    private volatile JSONObject activeLite = null;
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
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        s.setTextZoom(100);
        s.setGeolocationEnabled(true);
        createNotificationChannel();
        try {
            sensorMgr = (SensorManager) getSystemService(SENSOR_SERVICE);
            if (sensorMgr != null) stepSensor = sensorMgr.getDefaultSensor(Sensor.TYPE_STEP_COUNTER);
        } catch (Exception ignored) {}

        web.addJavascriptInterface(new Bridge(), "FitApp");
        initHotDir();
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri u = request.getUrl();
                if (u != null && HOST.equals(u.getHost())) {
                    String path = u.getPath();
                    if (path == null || path.equals("/")) path = "/index.html";
                    try {
                        InputStream is = openHotOrAsset(path);
                        Map<String, String> hdr = new HashMap<>();
                        hdr.put("Cache-Control", "no-cache");
                        return new WebResourceResponse(guessMime(path), mimeIsText(path) ? "utf-8" : null, 200, "OK", hdr, is);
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

    /* ======================= v2.7.0 App 整包轻量更新（网页资源热替换） ======================= */

    private File hotRootDir() { return new File(getFilesDir(), "hot"); }

    private int currentVersionCode() {
        try { return getPackageManager().getPackageInfo(getPackageName(), 0).versionCode; } catch (Exception e) { return 0; }
    }

    /** 优先用已应用的轻量更新目录里的文件，没有再用安装包内置 assets/www */
    private InputStream openHotOrAsset(String path) throws IOException {
        File dir = activeHotDir;
        if (dir != null) {
            String rel = path.startsWith("/") ? path.substring(1) : path;
            File f = new File(dir, rel);
            String base = dir.getCanonicalPath() + File.separator;
            if (f.isFile() && f.getCanonicalPath().startsWith(base)) {
                return new FileInputStream(f);
            }
        }
        return getAssets().open("www" + path);
    }

    private static int cmpVer(String a, String b) {
        String[] pa = String.valueOf(a == null ? "0" : a).split("[.\\-+]");
        String[] pb = String.valueOf(b == null ? "0" : b).split("[.\\-+]");
        int n = Math.max(pa.length, pb.length);
        for (int i = 0; i < n; i++) {
            int x = 0, y = 0;
            try { if (i < pa.length) x = Integer.parseInt(pa[i].replaceAll("[^0-9]", "")); } catch (Exception ignored) {}
            try { if (i < pb.length) y = Integer.parseInt(pb[i].replaceAll("[^0-9]", "")); } catch (Exception ignored) {}
            if (x != y) return x > y ? 1 : -1;
        }
        return 0;
    }

    /** 启动时读取已激活的轻量更新；原生壳基线变了或安装包已经不比热更旧就清掉旧热更文件 */
    private void initHotDir() {
        activeHotDir = null;
        activeLite = null;
        File root = hotRootDir();
        File af = new File(root, "active.json");
        if (!af.isFile()) return;
        try {
            JSONObject o = new JSONObject(readSmallText(af));
            int nc = o.optInt("native_code", -1);
            if (nc != LITE_NATIVE_BASELINE) {
                deleteTree(root);
                return;
            }
            String hver = o.optString("version", "");
            String apkVer = getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
            if (hver.length() == 0 || cmpVer(hver, apkVer) <= 0) {
                // 装上的完整 APK 已经是同一版或更新，就不再用旧的热更文件覆盖它
                deleteTree(root);
                return;
            }
            String dirName = o.optString("dir", "");
            if (!dirName.matches("[A-Za-z0-9._-]+")) { af.delete(); return; }
            File d = new File(root, dirName);
            if (d.isDirectory()) {
                activeHotDir = d;
                activeLite = o;
            } else {
                af.delete();
            }
        } catch (Exception e) {
            try { deleteTree(root); } catch (Exception ignored) {}
        }
    }

    private static String readSmallText(File f) throws IOException {
        FileInputStream in = new FileInputStream(f);
        try {
            int len = (int) Math.min(f.length(), 65536L);
            byte[] b = new byte[len];
            int off = 0, n;
            while (off < len && (n = in.read(b, off, len - off)) > 0) off += n;
            return new String(b, 0, off, "UTF-8");
        } finally {
            try { in.close(); } catch (Exception ignored) {}
        }
    }

    private static void deleteTree(File f) {
        if (f == null || !f.exists()) return;
        try {
            File[] kids = f.listFiles();
            if (kids != null) for (File k : kids) deleteTree(k);
            f.delete();
        } catch (Exception ignored) {}
    }

    private static String sha256File(File f) throws Exception {
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        FileInputStream in = new FileInputStream(f);
        try {
            byte[] buf = new byte[65536]; int n;
            while ((n = in.read(buf)) > 0) md.update(buf, 0, n);
        } finally {
            try { in.close(); } catch (Exception ignored) {}
        }
        return toHex(md.digest());
    }

    private void emitJson(String json) { emit(json); }

    private void emitLiteError(String msg) {
        try {
            JSONObject o = new JSONObject();
            o.put("type", "lite_error");
            o.put("msg", msg == null ? "轻量更新失败" : msg);
            emit(o.toString());
        } catch (Exception ignored) {}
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
            try { return getPackageManager().getPackageInfo(getPackageName(), 0).versionName; } catch (Exception e) { return "2.8.0"; }
        }

        @JavascriptInterface
        public int getVersionCode() {
            try { return getPackageManager().getPackageInfo(getPackageName(), 0).versionCode; } catch (Exception e) { return 11; }
        }

        /** v2.7.0 App 整包轻量更新状态：是否支持、当前原生壳基线、已应用的轻量版本 */
        @JavascriptInterface
        public String getLiteInfo() {
            try {
                PackageInfo pi = getPackageManager().getPackageInfo(getPackageName(), 0);
                JSONObject o = new JSONObject();
                o.put("supported", true);
                o.put("nativeVersion", pi.versionName);
                o.put("nativeCode", pi.versionCode);
                o.put("nativeBaseline", LITE_NATIVE_BASELINE);
                File dir = activeHotDir;
                JSONObject al = activeLite;
                o.put("active", dir != null && al != null);
                if (dir != null && al != null) {
                    o.put("version", al.optString("version", ""));
                    o.put("baseContent", al.optString("base_content", ""));
                    o.put("liteSize", al.optLong("size", 0));
                    o.put("appliedAt", al.optLong("ts", 0));
                }
                return o.toString();
            } catch (Exception e) {
                return "{\"supported\":false}";
            }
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

        /** v2.7.0：下载并应用 App 整包轻量更新（zip），校验 SHA-256/大小/清单后自动切换资源 */
        @JavascriptInterface
        public void downloadAppLite(final String url, final String sha256, final long size, final String version) {
            new Thread(new Runnable() { @Override public void run() { doDownloadAppLite(url, sha256, size, version); } }).start();
        }

        /** v2.8.0 久坐提醒：保存开关/间隔/安静时段，并由原生层重新安排系统闹钟（后台也会提醒） */
        @JavascriptInterface
        public void setSitReminder(final boolean enabled, final int interval, final int quietStart, final int quietEnd) {
            try {
                SitReminderReceiver.prefs(MainActivity.this).edit()
                    .putBoolean("enabled", enabled)
                    .putInt("interval", Math.max(15, Math.min(240, interval)))
                    .putInt("quietStart", Math.max(0, Math.min(23, quietStart)))
                    .putInt("quietEnd", Math.max(0, Math.min(23, quietEnd)))
                    .apply();
                SitReminderReceiver.schedule(MainActivity.this);
            } catch (Exception ignored) {}
        }

        /** v2.8.0 训练/户外运动进行中静音久坐提醒；结束时取消静音（静音最长保底 4 小时，防止异常退出后一直不提醒） */
        @JavascriptInterface
        public void setSitMuted(final boolean muted) {
            try {
                long until = muted ? System.currentTimeMillis() + 4L * 3600L * 1000L : 0L;
                SitReminderReceiver.prefs(MainActivity.this).edit().putLong("muteUntil", until).apply();
            } catch (Exception ignored) {}
        }

        @JavascriptInterface
        public String getSitInfo() {
            try {
                android.content.SharedPreferences sp = SitReminderReceiver.prefs(MainActivity.this);
                JSONObject o = new JSONObject();
                o.put("supported", true);
                o.put("enabled", sp.getBoolean("enabled", false));
                o.put("interval", SitReminderReceiver.intervalOf(sp));
                o.put("quietStart", sp.getInt("quietStart", 22));
                o.put("quietEnd", sp.getInt("quietEnd", 8));
                o.put("muted", sp.getLong("muteUntil", 0) > System.currentTimeMillis());
                return o.toString();
            } catch (Exception e) { return "{\"supported\":false}"; }
        }

        /** 立即发一条久坐提醒测试通知（需要通知权限） */
        @JavascriptInterface
        public void sitTest() {
            runOnUiThread(new Runnable() { @Override public void run() {
                try {
                    if (Build.VERSION.SDK_INT >= 33 && !hasPerm("android.permission.POST_NOTIFICATIONS")) {
                        emitSimple("sit_test", "ok", "0");
                        toast("请先开启通知权限");
                        return;
                    }
                    SitReminderReceiver.notifyNow(MainActivity.this, "久坐提醒（测试）", "起来活动 2 分钟：伸伸腰、走一走，做 5 次深蹲");
                    emitSimple("sit_test", "ok", "1");
                    toast("已发一条测试通知");
                } catch (Exception ignored) {}
            }});
        }

        /** v2.7.0：应用轻量更新后重新加载页面（让热更资源生效） */
        @JavascriptInterface
        public void reloadApp() {
            runOnUiThread(new Runnable() { @Override public void run() {
                try { if (web != null) web.loadUrl("https://" + HOST + "/index.html"); } catch (Exception ignored) {}
            }});
        }
    }

    /* ======================= v2.7.0 App 整包轻量更新实现 ======================= */

    private JSONObject unzipLite(File zip, File dest) {
        ZipInputStream zis = null;
        int count = 0;
        long total = 0;
        try {
            zis = new ZipInputStream(new BufferedInputStream(new FileInputStream(zip)));
            ZipEntry e;
            String base = dest.getCanonicalPath() + File.separator;
            byte[] buf = new byte[32768];
            while ((e = zis.getNextEntry()) != null) {
                String name = e.getName().replace('\\', '/');
                while (name.startsWith("./")) name = name.substring(2);
                if (name.endsWith("/") || name.length() == 0) continue;
                if (name.startsWith("/") || name.contains("..") || name.length() > 240) return null;
                if (++count > 800) return null;
                File out = new File(dest, name);
                if (!out.getCanonicalPath().startsWith(base)) return null;
                File parent = out.getParentFile();
                if (parent != null) parent.mkdirs();
                FileOutputStream fos = new FileOutputStream(out);
                try {
                    int n;
                    while ((n = zis.read(buf)) > 0) {
                        total += n;
                        if (total > 48L * 1024 * 1024) return null;
                        fos.write(buf, 0, n);
                    }
                } finally {
                    fos.close();
                }
            }
            File mf = new File(dest, "lite_manifest.json");
            if (!mf.isFile()) return null;
            return new JSONObject(readSmallText(mf));
        } catch (Exception e) {
            Log.w(TAG, "unzip lite failed", e);
            return null;
        } finally {
            try { if (zis != null) zis.close(); } catch (Exception ignored) {}
        }
    }

    private void doDownloadAppLite(String url, String sha256, long size, String version) {
        File tmpZip = new File(getCacheDir(), "lite-update.zip");
        HttpURLConnection conn = null;
        try {
            if (url == null || !url.startsWith("https://")) { emitLiteError("下载地址不合法"); return; }
            if (sha256 == null || !sha256.matches("[0-9a-fA-F]{64}")) { emitLiteError("轻量包缺少 SHA-256 校验值"); return; }
            if (version == null || !version.matches("[0-9A-Za-z._-]+")) { emitLiteError("版本号不合法"); return; }
            URL u = new URL(url);
            conn = (HttpURLConnection) u.openConnection();
            conn.setInstanceFollowRedirects(true);
            conn.setConnectTimeout(20000);
            conn.setReadTimeout(60000);
            conn.setRequestProperty("User-Agent", "FitSelf-Updater");
            conn.setRequestProperty("Accept", "application/zip,application/octet-stream,*/*");
            int code = conn.getResponseCode();
            if (code != HttpURLConnection.HTTP_OK) { emitLiteError("轻量包下载失败 HTTP " + code); return; }
            long total = conn.getContentLengthLong();
            if (size > 0 && total > 0 && total != size) {
                emitLiteError("轻量包大小不符（服务器 " + total + "B，清单 " + size + "B）");
                return;
            }
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            long done = 0, lastPct = -1;
            InputStream in = conn.getInputStream();
            FileOutputStream out = new FileOutputStream(tmpZip);
            try {
                byte[] buf = new byte[65536];
                int n;
                while ((n = in.read(buf)) > 0) {
                    done += n;
                    if (done > 32L * 1024 * 1024) { emitLiteError("轻量包超过 32MB 上限，已拒绝"); return; }
                    out.write(buf, 0, n);
                    md.update(buf, 0, n);
                    if (total > 0) {
                        long pct = done * 100 / total;
                        if (pct != lastPct) {
                            lastPct = pct;
                            emitJson("{\"type\":\"lite_progress\",\"pct\":" + (int) pct + "}");
                        }
                    }
                }
            } finally {
                try { out.close(); } catch (Exception ignored) {}
                try { in.close(); } catch (Exception ignored) {}
            }
            if (size > 0 && done != size) {
                tmpZip.delete();
                emitLiteError("轻量包大小不符（下载 " + done + "B，清单 " + size + "B）");
                return;
            }
            String actual = toHex(md.digest());
            if (!sha256.equalsIgnoreCase(actual)) {
                tmpZip.delete();
                emitLiteError("轻量包校验失败（SHA-256 不一致），已丢弃");
                return;
            }
            emitJson("{\"type\":\"lite_stage\",\"stage\":\"unzip\"}");
            int myCode = currentVersionCode();
            if (LITE_NATIVE_BASELINE <= 0) { emitLiteError("当前安装包不支持轻量更新，请下载完整安装包"); return; }
            File root = hotRootDir();
            root.mkdirs();
            String dirName = "v" + version.replaceAll("[^0-9A-Za-z._-]", "_");
            File stage = new File(root, "stage_" + dirName);
            deleteTree(stage);
            stage.mkdirs();
            JSONObject manifest = unzipLite(tmpZip, stage);
            if (manifest == null) {
                deleteTree(stage);
                emitLiteError("轻量包内容不完整或清单无效");
                return;
            }
            if (!version.equals(manifest.optString("version", ""))) {
                deleteTree(stage);
                emitLiteError("轻量包版本与更新清单不一致");
                return;
            }
            int minCode = manifest.optInt("min_native_code", 0);
            int nativeCode = manifest.optInt("native_code", 0);
            if (nativeCode != LITE_NATIVE_BASELINE || minCode > LITE_NATIVE_BASELINE) {
                deleteTree(stage);
                emitLiteError("当前安装包不满足轻量更新条件，请下载完整安装包");
                return;
            }
            JSONArray files = manifest.optJSONArray("files");
            if (files == null) {
                deleteTree(stage);
                emitLiteError("轻量包清单缺少文件列表");
                return;
            }
            String base = stage.getCanonicalPath() + File.separator;
            for (int i = 0; i < files.length(); i++) {
                JSONObject fi = files.optJSONObject(i);
                if (fi == null) { deleteTree(stage); emitLiteError("轻量包清单格式错误"); return; }
                String p = fi.optString("path", "");
                if (p.length() == 0 || p.startsWith("/") || p.contains("..")) { deleteTree(stage); emitLiteError("轻量包文件名不合法"); return; }
                File f = new File(stage, p);
                if (!f.isFile() || !f.getCanonicalPath().startsWith(base)) { deleteTree(stage); emitLiteError("轻量包缺少文件：" + p); return; }
                long want = fi.optLong("size", -1);
                if (want >= 0 && f.length() != want) { deleteTree(stage); emitLiteError("轻量包文件大小不符：" + p); return; }
                String wantSha = fi.optString("sha256", "");
                if (wantSha.length() > 0) {
                    String haveSha = sha256File(f);
                    if (!wantSha.equalsIgnoreCase(haveSha)) { deleteTree(stage); emitLiteError("轻量包文件校验失败：" + p); return; }
                }
            }
            File dir = new File(root, dirName);
            deleteTree(dir);
            if (!stage.renameTo(dir)) { deleteTree(stage); emitLiteError("轻量包写入失败，请检查存储空间"); return; }
            JSONObject act = new JSONObject();
            act.put("lite_update", true);
            act.put("version", version);
            act.put("native_code", LITE_NATIVE_BASELINE);
            act.put("base_content", manifest.optString("base_content", ""));
            act.put("dir", dirName);
            act.put("size", done);
            act.put("sha256", actual);
            act.put("ts", System.currentTimeMillis());
            File tmpAct = new File(root, "active.json.tmp");
            FileOutputStream fos = new FileOutputStream(tmpAct);
            try { fos.write(act.toString().getBytes("UTF-8")); } finally { fos.close(); }
            File af = new File(root, "active.json");
            if (af.exists()) af.delete();
            if (!tmpAct.renameTo(af)) { deleteTree(dir); emitLiteError("轻量更新激活失败，请重试"); return; }
            // 清理旧版本热更目录，只保留刚激活的这一份
            File[] kids = root.listFiles();
            if (kids != null) for (File k : kids) {
                String kn = k.getName();
                if (k.isDirectory() && !kn.equals(dirName)) deleteTree(k);
            }
            tmpZip.delete();
            activeHotDir = dir;
            activeLite = act;
            JSONObject doneEv = new JSONObject();
            doneEv.put("type", "lite_done");
            doneEv.put("version", version);
            doneEv.put("size", done);
            emit(doneEv.toString());
        } catch (Exception e) {
            Log.w(TAG, "lite update failed", e);
            emitLiteError(e.getMessage() == null ? e.toString() : e.getMessage());
        } finally {
            if (conn != null) conn.disconnect();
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