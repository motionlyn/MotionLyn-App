package id.my.motionlyn.app;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.app.DownloadManager;
import android.content.ContentValues;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.View;
import android.view.WindowManager;
import android.webkit.*;
import android.widget.Toast;

import androidx.core.content.FileProvider;
import androidx.webkit.WebViewAssetLoader;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class MainActivity extends Activity {

    private static final String HOST = "appassets.androidplatform.net";
    private static final String START_URL = "https://" + HOST + "/assets/index.html";
    private static final int REQ_FILE = 101, REQ_PERM = 102;
    /** Folder simpan versi APK: Download/MotionLynApp (versi web: MotionLynWeb) */
    private static final String DIR = "MotionLynApp";

    private WebView web;
    private Updater updater;
    private MediaLib mediaLib;
    private ProjectStore store;
    private final ExecutorService net = Executors.newFixedThreadPool(3);
    private HyperNative hyper;
    private ValueCallback<Uri[]> fileCallback;
    private PermissionRequest pendingPermission;

    // ---- Dialog izin penyimpanan ----
    private static final int REQ_STORAGE = 103;
    private static final long REMIND_MS = 60_000L; // "Ingatkan nanti" -> muncul lagi tiap 1 menit
    private final Handler ui = new Handler(Looper.getMainLooper());
    private final Runnable remindTask = this::showStoragePrompt;
    private AlertDialog storageDialog;

    // penyimpanan chunk untuk download blob
    private OutputStream saveOut;
    private Uri saveUri;   // Android 10+
    private File saveFile; // Android 5-9

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        web = new WebView(this);
        setContentView(web);

        final WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
                .setDomain(HOST)
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setLoadWithOverviewMode(true);
        s.setBuiltInZoomControls(false);
        s.setSupportZoom(false);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);

        hyper = new HyperNative(this);
        updater = new Updater(this, web);
        mediaLib = new MediaLib(this, web);
        store = new ProjectStore(this);
        web.addJavascriptInterface(new Bridge(), "AndroidBridge");
        web.addJavascriptInterface(new NativeSave(), "MotionLynNative"); // dipakai ML.saveBlob (js/01-core.js) agar nama file MotionLyn... terpakai

        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                // Proxy native untuk impor "Link AM" (lihat AmNet.java)
                if (HOST.equals(r.getUrl().getHost()) && AmNet.matches(r.getUrl())) return AmNet.handle(r);
                if (HOST.equals(r.getUrl().getHost()) && MocNet.matches(r.getUrl())) return MocNet.handle(r);
                if (HOST.equals(r.getUrl().getHost()) && MediaLib.matches(r.getUrl())) return MediaLib.handle(getApplicationContext(), r);
                if (HOST.equals(r.getUrl().getHost()) && ProjectStore.matches(r.getUrl())) return ProjectStore.handle(getApplicationContext(), r);
                return loader.shouldInterceptRequest(r.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return openOutside(r.getUrl()); }

            /** Android 5 & 6 hanya memanggil versi ini. */
            @SuppressWarnings("deprecation")
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, String url) { return openOutside(Uri.parse(url)); }

            private boolean openOutside(Uri u) {
                if (HOST.equals(u.getHost())) return false;
                String sc = u.getScheme();
                if ("http".equals(sc) || "https".equals(sc) || "mailto".equals(sc) || "tel".equals(sc)) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception ignored) {}
                }
                return true;
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public android.graphics.Bitmap getDefaultVideoPoster() { // tanpa ikon play abu-abu raksasa bawaan WebView
                return android.graphics.Bitmap.createBitmap(1, 1, android.graphics.Bitmap.Config.ARGB_8888);
            }

            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = cb;
                try {
                    startActivityForResult(p.createIntent(), REQ_FILE);
                } catch (Exception e) {
                    fileCallback = null;
                    return false;
                }
                return true;
            }

            @Override
            public void onPermissionRequest(final PermissionRequest req) {
                runOnUiThread(() -> {
                    boolean needCam = false, needMic = false;
                    for (String r : req.getResources()) {
                        if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r)) needCam = true;
                        if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r)) needMic = true;
                    }
                    if (Build.VERSION.SDK_INT < 23) { req.grant(req.getResources()); return; } // izin diberikan saat pasang
                    boolean haveCam = checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED;
                    boolean haveMic = checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED;
                    if ((needCam && !haveCam) || (needMic && !haveMic)) {
                        pendingPermission = req;
                        requestPermissions(new String[]{Manifest.permission.CAMERA, Manifest.permission.RECORD_AUDIO}, REQ_PERM);
                    } else {
                        req.grant(req.getResources());
                    }
                });
            }
        });

        web.setDownloadListener((url, ua, cd, mime, len) -> handleDownload(url, cd, mime));

        if (b == null) web.loadUrl(START_URL); else web.restoreState(b);

        // Saat aplikasi dibuka: minta izin penyimpanan jika belum diberikan
        web.post(this::showStoragePrompt);
    }

    // ---------- Izin penyimpanan ----------
    /** Android 10 ke bawah. Android 11+ memakai izin "Akses semua file" (lihat onAllowStorage). */
    private String[] storagePerms() {
        return new String[]{Manifest.permission.WRITE_EXTERNAL_STORAGE, Manifest.permission.READ_EXTERNAL_STORAGE};
    }

    private boolean hasStorage() {
        if (Build.VERSION.SDK_INT < 23) return true; // Android 5: izin sudah diberikan saat pasang
        if (Build.VERSION.SDK_INT >= 30) return Environment.isExternalStorageManager();
        for (String p : storagePerms()) {
            if (checkSelfPermission(p) != PackageManager.PERMISSION_GRANTED) return false;
        }
        return true;
    }

    private void showStoragePrompt() {
        ui.removeCallbacks(remindTask);
        if (isFinishing() || isDestroyed() || hasStorage()) return;
        if (storageDialog != null && storageDialog.isShowing()) return;

        storageDialog = new AlertDialog.Builder(this)
                .setTitle("Izinkan akses penyimpanan")
                .setMessage(Build.VERSION.SDK_INT >= 30
                        ? "Aktifkan \"Akses semua file\" supaya salinan proyek disimpan di folder MotionLyn di penyimpanan HP, jadi tidak hilang walau data aplikasi terhapus."
                        : "Izinkan penyimpanan supaya salinan proyek disimpan di folder MotionLyn di HP, jadi tidak hilang walau data aplikasi terhapus.")
                .setCancelable(false)
                .setPositiveButton("Izinkan", null)
                .setNegativeButton("Ingatkan nanti", null)
                .create();
        storageDialog.setOnShowListener(d -> {
            // listener diganti di sini supaya dialog tidak tertutup otomatis;
            // dialog baru hilang kalau izin sudah diberikan
            storageDialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v -> onAllowStorage());
            storageDialog.getButton(AlertDialog.BUTTON_NEGATIVE).setOnClickListener(v -> {
                storageDialog.dismiss();
                ui.postDelayed(remindTask, REMIND_MS);
            });
        });
        storageDialog.show();
    }

    private void onAllowStorage() {
        if (Build.VERSION.SDK_INT < 23) return;
        if (Build.VERSION.SDK_INT >= 30) {
            try {
                startActivity(new Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION,
                        Uri.fromParts("package", getPackageName(), null)));
            } catch (Exception e) {
                try { startActivity(new Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION)); }
                catch (Exception ignored) { Toast.makeText(this, "Buka Pengaturan > Aplikasi > MotionLyn > Izin", Toast.LENGTH_LONG).show(); }
            }
            return;
        }
        SharedPreferences sp = getSharedPreferences("ml_perm", MODE_PRIVATE);
        boolean asked = sp.getBoolean("storage_asked_w", false);
        boolean rationale = false;
        for (String p : storagePerms()) {
            if (shouldShowRequestPermissionRationale(p)) rationale = true;
        }
        if (asked && !rationale) {
            // Sudah ditolak permanen -> arahkan ke pengaturan aplikasi
            try {
                startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                        Uri.fromParts("package", getPackageName(), null)));
                Toast.makeText(this, "Buka Izin lalu aktifkan Penyimpanan", Toast.LENGTH_LONG).show();
            } catch (Exception ignored) {}
        } else {
            sp.edit().putBoolean("storage_asked_w", true).apply();
            requestPermissions(storagePerms(), REQ_STORAGE);
        }
    }

    private void closeStoragePromptIfGranted() {
        if (!hasStorage()) return;
        ui.removeCallbacks(remindTask);
        if (storageDialog != null && storageDialog.isShowing()) storageDialog.dismiss();
    }

    // ---------- Download ----------
    private void handleDownload(String url, String cd, String mime) {
        String name = URLUtil.guessFileName(url, cd, mime);
        if (url.startsWith("blob:")) {
            String js = "(async function(){try{var r=await fetch('" + url + "');var bl=await r.blob();"
                    + "AndroidBridge.begin(" + q(name) + "," + q(mime == null ? "application/octet-stream" : mime) + ");"
                    + "var C=786432,o=0;while(o<bl.size){var buf=await bl.slice(o,o+C).arrayBuffer();"
                    + "var u=new Uint8Array(buf),st='';for(var i=0;i<u.length;i+=8192){st+=String.fromCharCode.apply(null,u.subarray(i,i+8192));}"
                    + "AndroidBridge.chunk(btoa(st));o+=C;}AndroidBridge.end();}catch(e){AndroidBridge.fail(String(e));}})();";
            web.evaluateJavascript(js, null);
        } else if (url.startsWith("data:")) {
            try {
                int c = url.indexOf(',');
                String head = url.substring(0, c);
                String data = url.substring(c + 1);
                byte[] bytes = head.contains(";base64") ? Base64.decode(data, Base64.DEFAULT) : Uri.decode(data).getBytes("UTF-8");
                begin(name, mime);
                saveOut.write(bytes);
                end();
            } catch (Exception e) { fail(e.toString()); }
        } else {
            try {
                DownloadManager.Request r = new DownloadManager.Request(Uri.parse(url));
                r.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                r.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, DIR + "/" + name);
                ((DownloadManager) getSystemService(DOWNLOAD_SERVICE)).enqueue(r);
                toast("Mengunduh " + name);
            } catch (Exception e) { fail(e.toString()); }
        }
    }

    private static String q(String s) {
        return "'" + (s == null ? "" : s.replace("\\", "\\\\").replace("'", "\\'").replace("\n", " ")) + "'";
    }

    private void begin(String name, String mime) {
        try { openSave(name, mime); } catch (Exception e) { fail(e.toString()); }
    }

    /** Buka file keluaran di Download/MotionLynApp. */
    private void openSave(String name, String mime) throws Exception {
        if (saveOut != null) { try { saveOut.close(); } catch (Exception ignored) {} saveOut = null; }
        saveUri = null; saveFile = null;
        if (Build.VERSION.SDK_INT >= 29) {
            ContentValues v = new ContentValues();
            v.put(MediaStore.Downloads.DISPLAY_NAME, name);
            if (mime != null && !mime.isEmpty()) v.put(MediaStore.Downloads.MIME_TYPE, mime);
            v.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/" + DIR);
            saveUri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
            if (saveUri == null) throw new java.io.IOException("tidak bisa membuat file");
            saveOut = getContentResolver().openOutputStream(saveUri);
        } else {
            File dir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), DIR);
            if (!dir.isDirectory() && !dir.mkdirs()) throw new java.io.IOException("folder tidak bisa dibuat (cek izin penyimpanan)");
            String safe = name.replaceAll("[\\\\/:*?\"<>|]", "_");
            File f = new File(dir, safe);
            int dot = safe.lastIndexOf('.');
            for (int i = 1; f.exists() && i < 1000; i++) f = new File(dir, dot > 0 ? safe.substring(0, dot) + " (" + i + ")" + safe.substring(dot) : safe + " (" + i + ")");
            saveOut = new FileOutputStream(f);
            saveFile = f;
        }
        lastName = name;
    }

    /** Tutup file keluaran dan daftarkan ke galeri (Android 9 ke bawah). */
    private void closeSave() throws Exception {
        if (saveOut != null) saveOut.close();
        saveOut = null;
        if (saveFile != null) MediaScannerConnection.scanFile(getApplicationContext(), new String[]{saveFile.getAbsolutePath()}, null, null);
    }

    private String lastName = "";

    private void end() {
        try { closeSave(); } catch (Exception e) { fail(e.toString()); return; }
        toast("Tersimpan di Download/" + DIR + ": " + lastName);
    }

    private void fail(String m) {
        try { if (saveOut != null) saveOut.close(); } catch (Exception ignored) {}
        saveOut = null;
        toast("Gagal menyimpan: " + m);
    }

    private void toast(String m) {
        runOnUiThread(() -> Toast.makeText(this, m, Toast.LENGTH_LONG).show());
    }

    private class Bridge {
        @JavascriptInterface public void begin(String name, String mime) { MainActivity.this.begin(name, mime); }
        @JavascriptInterface public void chunk(String b64) {
            try { if (saveOut != null) saveOut.write(Base64.decode(b64, Base64.DEFAULT)); } catch (Exception e) { fail(e.toString()); }
        }
        @JavascriptInterface public void end() { MainActivity.this.end(); }
        @JavascriptInterface public void exitApp() { runOnUiThread(() -> finish()); }
        @JavascriptInterface public void hyperOn(boolean v) { hyper.on(); }
        @JavascriptInterface public void hyperOff(boolean v) { hyper.off(); }
        @JavascriptInterface public void fail(String m) { MainActivity.this.fail(m); }
    }

    /** Jembatan simpan file untuk ML.saveBlob: nama file dari JS dipakai apa adanya (MotionLynV-..., MotionLynML-..., dst). */
    private class NativeSave {
        /** Varian APK yang terpasang (universal/64bit/32bit/lollipop), dipakai pengecek update. */
        @JavascriptInterface public String variant() { return getString(R.string.ml_variant); }

        // ---------- Downloader & AI HD (js/39-mochilyn.js, MocNet.java) ----------
        private ByteArrayOutputStream upBuf;

        @JavascriptInterface public void netRequest(String id, String method, String url, String auth, String body) {
            net.execute(() -> reply(id, MocNet.request(method, url, auth, body)));
        }
        @JavascriptInterface public void netUpBegin() { upBuf = new ByteArrayOutputStream(); }
        @JavascriptInterface public boolean netUpChunk(String b64) {
            try {
                byte[] b = Base64.decode(b64, Base64.DEFAULT);
                if (upBuf == null || upBuf.size() + b.length > 50 * 1024 * 1024) { upBuf = null; return false; }
                upBuf.write(b, 0, b.length);
                return true;
            } catch (Throwable e) { upBuf = null; return false; }
        }
        @JavascriptInterface public void netUpSend(String id, String name, String mime) {
            final ByteArrayOutputStream data = upBuf;
            upBuf = null;
            net.execute(() -> reply(id, data == null ? new MocNet.Reply(0, new byte[0]) : MocNet.upload(data.toByteArray(), name, mime)));
        }
        // ---------- unggah Paket Proyek (js/43-linkml.js) ----------
        private File projFile;
        private OutputStream projOut;

        @JavascriptInterface public boolean netProjBegin() {
            closeProj(true);
            try { projFile = File.createTempFile("paket", ".mlproj", getCacheDir()); projOut = new FileOutputStream(projFile); return true; }
            catch (Exception e) { closeProj(true); return false; }
        }
        @JavascriptInterface public boolean netProjChunk(String b64) {
            try { projOut.write(Base64.decode(b64, Base64.DEFAULT)); return true; }
            catch (Throwable e) { closeProj(true); return false; }
        }
        @JavascriptInterface public void netProjSend(String id, String name, String key) {
            closeProj(false);
            final File f = projFile;
            projFile = null;
            if (id == null || !id.matches("[a-z0-9]{1,40}")) return;
            net.execute(() -> {
                MocNet.Reply r = f == null ? new MocNet.Reply(0, new byte[0]) : MocNet.uploadProject(f, name, key, pct ->
                        runOnUiThread(() -> { if (!isDestroyed()) web.evaluateJavascript("window.__mlUp&&window.__mlUp('" + id + "'," + pct + ")", null); }));
                if (f != null) f.delete();
                reply(id, r);
            });
        }
        @JavascriptInterface public void netProjCancel() { MocNet.cancelProject(); closeProj(true); }
        private void closeProj(boolean drop) {
            try { if (projOut != null) projOut.close(); } catch (Exception ignored) {}
            projOut = null;
            if (drop && projFile != null) { projFile.delete(); projFile = null; }
        }
        private void reply(String id, MocNet.Reply r) {
            if (id == null || !id.matches("[a-z0-9]{1,40}")) return;
            final String js = "window.__mocNet&&window.__mocNet('" + id + "'," + r.status + ",'" + Base64.encodeToString(r.body, Base64.NO_WRAP) + "')";
            runOnUiThread(() -> { if (!isDestroyed()) web.evaluateJavascript(js, null); });
        }
        // ---------- update di dalam aplikasi (js/35-update.js, Updater.java) ----------
        @JavascriptInterface public String updateDownload(String url) { return updater.download(url); }
        @JavascriptInterface public void updateCancel() { updater.cancel(); }
        @JavascriptInterface public String updateInstall() { return updater.install(); }

        /* galeri perangkat untuk panel tambah layer (lihat MediaLib.java) */
        @JavascriptInterface public boolean mediaHas(String type) { return mediaLib.has(type); }
        @JavascriptInterface public void mediaRequest(final String type) { runOnUiThread(() -> mediaLib.request(type)); }
        @JavascriptInterface public void mediaList(String id, String type) { mediaLib.list(id, type); }

        // ---------- salinan proyek di penyimpanan HP (js/42-backup.js, ProjectStore.java) ----------
        @JavascriptInterface public boolean storeOk() { return ProjectStore.allowed(MainActivity.this); }
        @JavascriptInterface public void storeRequest() { runOnUiThread(() -> { if (!hasStorage()) onAllowStorage(); else notifyStore(); }); }
        @JavascriptInterface public String storeList() { return store.list(); }
        @JavascriptInterface public double storeStamp(String pid) { return store.stamp(pid); }
        @JavascriptInterface public boolean storeText(String pid, String name, String text) { return store.writeText(pid, name, text); }
        @JavascriptInterface public double storeSize(String pid, String mid) { return store.mediaSize(pid, mid); }
        @JavascriptInterface public boolean storeBegin(String pid, String mid) { return store.begin(pid, mid); }
        @JavascriptInterface public boolean storeChunk(String b64) { return store.chunk(b64); }
        @JavascriptInterface public boolean storeEnd(String pid, String mid, double size) { return store.end(pid, mid, size); }
        @JavascriptInterface public void storeDelete(String pid) { store.remove(pid); }

        /** Unduh link hasil ke Download/MotionLynApp lewat pengelola unduhan Android. */
        @JavascriptInterface public String download(String url, String name) {
            try {
                if (url == null || !url.startsWith("https://")) return "link tidak valid";
                String safe = name == null || name.isEmpty() ? "MotionLyn" : name.replaceAll("[\\\\/:*?\"<>|]", "_");
                DownloadManager.Request r = new DownloadManager.Request(Uri.parse(url));
                r.setTitle(safe);
                r.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                r.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, DIR + "/" + safe);
                ((DownloadManager) getSystemService(DOWNLOAD_SERVICE)).enqueue(r);
                return "ok";
            } catch (Exception e) { return String.valueOf(e.getMessage()); }
        }

        @JavascriptInterface public String saveBegin(String name, String mime) {
            try { openSave(name, mime); return "ok"; }
            catch (Exception e) { return "error: " + e; }
        }
        /** Buka browser dalam aplikasi (BrowserActivity). Hanya http/https; selain itu dibuka ke beranda. */
        @JavascriptInterface public void openBrowser(String url) {
            final String u = (url != null && (url.startsWith("https://") || url.startsWith("http://"))) ? url : BrowserActivity.HOME;
            runOnUiThread(() -> {
                try {
                    startActivity(new Intent(MainActivity.this, BrowserActivity.class).putExtra(BrowserActivity.EXTRA_URL, u));
                } catch (Throwable e) {
                    // Cadangan: buka di browser sistem agar aplikasi tidak tertutup
                    Toast.makeText(MainActivity.this, "Browser internal gagal: " + e, Toast.LENGTH_LONG).show();
                    try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(u))); } catch (Throwable ignored) {}
                }
            });
        }
        // ---------- bagikan link / kartu QR lewat menu "Bagikan" Android ----------
        @JavascriptInterface public String shareText(String text) {
            try {
                Intent i = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text);
                startActivity(Intent.createChooser(i, "Bagikan link"));
                return "ok";
            } catch (Throwable e) { return String.valueOf(e.getMessage()); }
        }
        @JavascriptInterface public String shareImage(String b64, String name, String text) {
            try {
                File dir = new File(getCacheDir(), "share");
                if (!dir.isDirectory() && !dir.mkdirs()) return "folder tidak bisa dibuat";
                File[] old = dir.listFiles();
                if (old != null) for (File o : old) o.delete();
                File f = new File(dir, name == null ? "MotionLynQR.png" : name.replaceAll("[^A-Za-z0-9._ -]", "_"));
                try (OutputStream out = new FileOutputStream(f)) { out.write(Base64.decode(b64, Base64.DEFAULT)); }
                Uri u = FileProvider.getUriForFile(MainActivity.this, getPackageName() + ".files", f);
                Intent i = new Intent(Intent.ACTION_SEND).setType("image/png").putExtra(Intent.EXTRA_STREAM, u).putExtra(Intent.EXTRA_TEXT, text);
                i.setClipData(android.content.ClipData.newRawUri("", u));
                i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                startActivity(Intent.createChooser(i, "Bagikan gambar"));
                return "ok";
            } catch (Throwable e) { return String.valueOf(e.getMessage()); }
        }
        @JavascriptInterface public boolean saveChunk(String b64) {
            try { if (saveOut == null) return false; saveOut.write(Base64.decode(b64, Base64.DEFAULT)); return true; }
            catch (Exception e) { return false; }
        }
        @JavascriptInterface public String saveEnd() {
            try { closeSave(); } catch (Exception e) { saveOut = null; return "error: " + e; }
            toast("Tersimpan di Download/" + DIR + ": " + lastName);
            return "Download/" + DIR;
        }
        @JavascriptInterface public void saveAbort() {
            try { if (saveOut != null) saveOut.close(); } catch (Exception ignored) {}
            saveOut = null;
            try { if (saveUri != null) getContentResolver().delete(saveUri, null, null); } catch (Exception ignored) {}
            if (saveFile != null) saveFile.delete();
            saveUri = null; saveFile = null;
        }
    }

    // ---------- Result & lifecycle ----------
    @Override
    protected void onActivityResult(int req, int res, Intent data) {
        if (req == REQ_FILE && fileCallback != null) {
            fileCallback.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(res, data));
            fileCallback = null;
        } else super.onActivityResult(req, res, data);
    }

    @Override
    public void onRequestPermissionsResult(int req, String[] p, int[] r) {
        if (req == MediaLib.REQ_MEDIA) {
            mediaLib.notifyPermission();
        } else if (req == REQ_STORAGE) {
            closeStoragePromptIfGranted();
            mediaLib.notifyPermission();
            notifyStore();
        } else if (req == REQ_PERM && pendingPermission != null) {
            pendingPermission.grant(pendingPermission.getResources());
            pendingPermission = null;
        }
    }

    private void notifyStore() {
        web.post(() -> web.evaluateJavascript("window.__mlStore&&window.__mlStore()", null));
    }

    @Override
    public void onBackPressed() {
        web.evaluateJavascript("(function(){try{return window.__mlBack?window.__mlBack():false}catch(e){return false}})()",
                v -> { if (!"true".equals(v)) finish(); });
    }

    @Override protected void onSaveInstanceState(Bundle o) { super.onSaveInstanceState(o); web.saveState(o); }
    @Override protected void onPause() { super.onPause(); web.onPause(); }
    @Override protected void onResume() { super.onResume(); web.onResume(); closeStoragePromptIfGranted(); notifyStore(); mediaLib.notifyPermission(); if (updater != null) updater.onResume(); }
    @Override protected void onDestroy() {
        ui.removeCallbacksAndMessages(null);
        if (storageDialog != null && storageDialog.isShowing()) storageDialog.dismiss();
        hyper.off(); web.destroy(); super.onDestroy();
    }
}
