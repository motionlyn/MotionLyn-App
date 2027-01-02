package id.my.motionlyn.app;

import android.Manifest;
import android.content.Context;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.util.Base64;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;

import org.json.JSONArray;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.util.HashMap;
import java.util.Map;

/**
 * Salinan proyek di penyimpanan HP: /storage/emulated/0/MotionLyn/Proyek/&lt;id&gt;/.
 * Data utama tetap di IndexedDB; salinan ini dipakai js/42-backup.js untuk memulihkan proyek
 * bila data aplikasi terhapus (hapus data, pasang ulang, dsb.).
 */
final class ProjectStore {
    static final String PREFIX = "/mlstore/";

    private final Context ctx;
    private OutputStream out;
    private File tmp;
    private long written;

    ProjectStore(Context c) {
        ctx = c.getApplicationContext();
    }

    /** izin menulis ke luar folder aplikasi */
    static boolean allowed(Context c) {
        if (Build.VERSION.SDK_INT >= 30) return Environment.isExternalStorageManager();
        if (Build.VERSION.SDK_INT >= 23) {
            return c.checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED;
        }
        return true;
    }

    private static File base() {
        return new File(Environment.getExternalStorageDirectory(), "MotionLyn");
    }

    private static File root() {
        return new File(base(), "Proyek");
    }

    private static boolean okId(String s) {
        return s != null && s.matches("[A-Za-z0-9_-]{1,80}");
    }

    private static File dir(String pid) {
        return new File(root(), pid);
    }

    private static boolean ready(File d) {
        if (!d.isDirectory() && !d.mkdirs()) return false;
        try {
            File nm = new File(base(), ".nomedia"); // media cadangan tidak usah muncul di galeri
            if (!nm.exists()) new FileOutputStream(nm).close();
        } catch (Exception ignored) {}
        return true;
    }

    /** daftar id proyek yang lengkap (punya project.json dan media.json) */
    String list() {
        JSONArray a = new JSONArray();
        if (!allowed(ctx)) return a.toString();
        File[] all = root().listFiles();
        if (all != null) {
            for (File d : all) {
                if (d.isDirectory() && okId(d.getName()) && new File(d, "project.json").length() > 0
                        && new File(d, "media.json").length() > 0) a.put(d.getName());
            }
        }
        return a.toString();
    }

    /** waktu simpan terakhir (ms), 0 bila belum ada */
    double stamp(String pid) {
        if (!okId(pid) || !allowed(ctx)) return 0;
        return new File(dir(pid), "project.json").lastModified();
    }

    boolean writeText(String pid, String name, String text) {
        if (!okId(pid) || text == null || !("project.json".equals(name) || "media.json".equals(name))) return false;
        if (!allowed(ctx)) return false;
        File d = dir(pid);
        if (!ready(d)) return false;
        File t = new File(d, name + ".tmp");
        try (FileOutputStream f = new FileOutputStream(t)) {
            f.write(text.getBytes("UTF-8"));
            f.getFD().sync();
        } catch (Exception e) {
            t.delete();
            return false;
        }
        return t.renameTo(new File(d, name));
    }

    /** ukuran file media yang sudah tersalin, -1 bila belum ada */
    double mediaSize(String pid, String mid) {
        if (!okId(pid) || !okId(mid) || !allowed(ctx)) return -1;
        File f = new File(new File(dir(pid), "media"), mid);
        return f.isFile() ? f.length() : -1;
    }

    synchronized boolean begin(String pid, String mid) {
        abort();
        if (!okId(pid) || !okId(mid) || !allowed(ctx)) return false;
        File d = new File(dir(pid), "media");
        if (!ready(d)) return false;
        try {
            tmp = new File(d, mid + ".tmp");
            out = new FileOutputStream(tmp);
            written = 0;
            return true;
        } catch (Exception e) {
            abort();
            return false;
        }
    }

    synchronized boolean chunk(String b64) {
        if (out == null) return false;
        try {
            byte[] b = Base64.decode(b64, Base64.DEFAULT);
            out.write(b);
            written += b.length;
            return true;
        } catch (Throwable e) {
            abort();
            return false;
        }
    }

    synchronized boolean end(String pid, String mid, double size) {
        if (out == null || !okId(pid) || !okId(mid)) return false;
        try {
            out.close();
            out = null;
            if (written != (long) size) {
                abort();
                return false;
            }
            File f = new File(tmp.getParentFile(), mid);
            boolean ok = tmp.renameTo(f);
            tmp = null;
            return ok;
        } catch (Exception e) {
            abort();
            return false;
        }
    }

    synchronized void abort() {
        try {
            if (out != null) out.close();
        } catch (Exception ignored) {}
        out = null;
        if (tmp != null) tmp.delete();
        tmp = null;
    }

    void remove(String pid) {
        if (!okId(pid) || !allowed(ctx)) return;
        wipe(dir(pid));
    }

    private static void wipe(File f) {
        File[] kids = f.listFiles();
        if (kids != null) for (File k : kids) wipe(k);
        f.delete();
    }

    static boolean matches(Uri u) {
        return u.getPath() != null && u.getPath().startsWith(PREFIX);
    }

    /** /mlstore/&lt;pid&gt;/project.json | media.json | media/&lt;mid&gt; */
    static WebResourceResponse handle(Context c, WebResourceRequest r) {
        try {
            String[] p = r.getUrl().getPath().substring(PREFIX.length()).split("/");
            File f = null;
            String mime = "application/json";
            if (allowed(c) && p.length == 2 && okId(p[0]) && ("project.json".equals(p[1]) || "media.json".equals(p[1]))) {
                f = new File(dir(p[0]), p[1]);
            } else if (allowed(c) && p.length == 3 && okId(p[0]) && "media".equals(p[1]) && okId(p[2])) {
                f = new File(new File(dir(p[0]), "media"), p[2]);
                mime = "application/octet-stream";
            }
            if (f != null && f.isFile()) {
                Map<String, String> h = new HashMap<>();
                h.put("Cache-Control", "no-store");
                return new WebResourceResponse(mime, null, 200, "OK", h, new FileInputStream(f));
            }
        } catch (Exception ignored) {}
        return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", new HashMap<>(),
                new ByteArrayInputStream(new byte[0]));
    }
}
