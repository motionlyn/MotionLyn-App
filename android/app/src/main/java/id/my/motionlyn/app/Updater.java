package id.my.motionlyn.app;

import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.webkit.WebView;

import androidx.core.content.FileProvider;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/** Update di dalam aplikasi: unduh APK dari rilis MotionLyn lalu buka pemasang Android (js/35-update.js). */
final class Updater {
    private static final String PREFIX = "https://github.com/motionlyn/MotionLyn-App/releases/download/";

    private final Activity act;
    private final WebView web;
    private volatile int gen;            // unduhan yang masih berlaku; dibatalkan = dinaikkan
    private volatile boolean ready;      // APK sudah lengkap & lolos pemeriksaan
    private boolean waitPermission;

    Updater(Activity act, WebView web) {
        this.act = act;
        this.web = web;
    }

    private File dir() {
        File base = act.getExternalCacheDir();
        if (base == null) base = act.getCacheDir();
        File d = new File(base, "updates");
        d.mkdirs();
        return d;
    }

    private File apk() { return new File(dir(), "MotionLyn-update.apk"); }

    private void emit(String state, String value) {
        final String safe = value == null ? "" : value.replaceAll("[^A-Za-z0-9 .,:()_/-]", " ");
        final String js = "window.__mlUpdate&&window.__mlUpdate('" + state + "','" + safe + "')";
        act.runOnUiThread(() -> { if (!act.isDestroyed()) web.evaluateJavascript(js, null); });
    }

    String download(String url) {
        if (url == null || !url.startsWith(PREFIX)) return "link tidak valid";
        final int my = ++gen;
        ready = false;
        new Thread(() -> fetch(url, my)).start();
        return "ok";
    }

    void cancel() { gen++; }

    private void fetch(String url, int my) {
        File part = new File(dir(), "update-" + my + ".part");
        try {
            HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
            c.setConnectTimeout(20000);
            c.setReadTimeout(30000);
            c.setRequestProperty("User-Agent", "MotionLyn");
            int code = c.getResponseCode();
            if (code != 200) throw new IOException("server menjawab HTTP " + code);
            long len = -1;
            try { len = Long.parseLong(c.getHeaderField("Content-Length")); } catch (Exception ignored) { }
            long got = 0;
            int last = -1;
            try (InputStream in = c.getInputStream(); OutputStream os = new FileOutputStream(part)) {
                byte[] buf = new byte[32768];
                for (int n; (n = in.read(buf)) > 0; ) {
                    if (my != gen) return;
                    os.write(buf, 0, n);
                    got += n;
                    int pct = len > 0 ? (int) (got * 100 / len) : 0;
                    if (pct != last) { last = pct; emit("progress", String.valueOf(pct)); }
                }
            }
            if (my != gen) return;
            if (len > 0 && got != len) throw new IOException("unduhan terpotong");
            File out = apk();
            out.delete();
            if (!part.renameTo(out)) throw new IOException("tidak bisa menyimpan file");
            String bad = check(out);
            if (bad != null) { out.delete(); throw new IOException(bad); }
            ready = true;
            emit("done", "");
        } catch (Exception e) {
            if (my == gen) emit("error", String.valueOf(e.getMessage()));
        } finally {
            part.delete();
        }
    }

    /** Pastikan yang diunduh memang MotionLyn dan bukan versi lebih lama (tanda tangan diperiksa Android). */
    @SuppressWarnings("deprecation")
    private String check(File f) {
        try {
            PackageManager pm = act.getPackageManager();
            PackageInfo p = pm.getPackageArchiveInfo(f.getPath(), 0);
            if (p == null) return "file APK rusak";
            if (!act.getPackageName().equals(p.packageName)) return "APK itu bukan MotionLyn";
            if (p.versionCode < pm.getPackageInfo(act.getPackageName(), 0).versionCode) return "APK lebih lama dari yang terpasang";
            return null;
        } catch (Exception e) {
            return "APK tidak bisa diperiksa";
        }
    }

    /** "ok" = pemasang terbuka, "permission" = pengguna diminta mengizinkan dulu, selain itu pesan gagal. */
    String install() {
        try {
            File f = apk();
            if (!ready || !f.isFile()) return "file update belum ada, unduh dulu";
            if (Build.VERSION.SDK_INT >= 26 && !act.getPackageManager().canRequestPackageInstalls()) {
                waitPermission = true;
                act.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + act.getPackageName())));
                return "permission";
            }
            Intent i = new Intent(Intent.ACTION_VIEW);
            Uri u;
            if (Build.VERSION.SDK_INT >= 24) {
                u = FileProvider.getUriForFile(act, act.getPackageName() + ".files", f);
                i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            } else {
                f.setReadable(true, false);
                u = Uri.fromFile(f);
            }
            i.setDataAndType(u, "application/vnd.android.package-archive");
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            act.startActivity(i);
            return "ok";
        } catch (Exception e) {
            return String.valueOf(e.getMessage());
        }
    }

    /** Kembali dari layar izin: langsung lanjut memasang. */
    void onResume() {
        if (!waitPermission) return;
        waitPermission = false;
        if (Build.VERSION.SDK_INT >= 26 && !act.getPackageManager().canRequestPackageInstalls()) emit("error", "izin memasang belum diaktifkan");
        else {
            String r = install();
            if (!"ok".equals(r)) emit("error", r);
        }
    }
}
