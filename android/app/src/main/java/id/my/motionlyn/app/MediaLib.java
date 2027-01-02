package id.my.motionlyn.app;

import android.Manifest;
import android.app.Activity;
import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.net.Uri;
import android.os.Build;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Size;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.InputStream;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Galeri perangkat (MediaStore) untuk panel "tambah layer": daftar foto/video/lagu,
 * thumbnail, dan isi file lewat alamat /mocmedia/ (hanya bisa diakses halaman aplikasi).
 */
final class MediaLib {
    static final String PREFIX = "/mocmedia/";
    static final int REQ_MEDIA = 4107;

    private final Activity act;
    private final WebView web;
    private final ExecutorService io = Executors.newSingleThreadExecutor();

    MediaLib(Activity a, WebView w) {
        act = a;
        web = w;
    }

    // ---------- izin ----------
    private static String[] perms(String type) {
        if (Build.VERSION.SDK_INT >= 33) {
            if ("audio".equals(type)) return new String[]{Manifest.permission.READ_MEDIA_AUDIO};
            return new String[]{Manifest.permission.READ_MEDIA_IMAGES, Manifest.permission.READ_MEDIA_VIDEO};
        }
        if (Build.VERSION.SDK_INT >= 29) return new String[]{Manifest.permission.READ_EXTERNAL_STORAGE};
        return new String[]{Manifest.permission.WRITE_EXTERNAL_STORAGE};
    }

    /** cukup salah satu (foto atau video) untuk galeri */
    boolean has(String type) {
        if (Build.VERSION.SDK_INT < 23) return true;
        if (Build.VERSION.SDK_INT >= 30 && android.os.Environment.isExternalStorageManager()) return true;
        for (String p : perms(type)) {
            if (act.checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED) return true;
        }
        return false;
    }

    /** dipanggil di UI thread */
    void request(String type) {
        if (Build.VERSION.SDK_INT < 23 || has(type)) { notifyPermission(); return; }
        SharedPreferences sp = act.getSharedPreferences("ml_perm", Context.MODE_PRIVATE);
        boolean asked = sp.getBoolean("media_asked_" + type, false);
        boolean rationale = false;
        for (String p : perms(type)) {
            if (act.shouldShowRequestPermissionRationale(p)) rationale = true;
        }
        if (asked && !rationale) { // sudah ditolak permanen
            try {
                act.startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                        Uri.fromParts("package", act.getPackageName(), null)));
            } catch (Exception ignored) {}
        } else {
            sp.edit().putBoolean("media_asked_" + type, true).apply();
            act.requestPermissions(perms(type), REQ_MEDIA);
        }
    }

    void notifyPermission() {
        web.post(() -> web.evaluateJavascript("window.__mlMediaPerm&&window.__mlMediaPerm()", null));
    }

    // ---------- daftar ----------
    /** type: "visual" (foto + video) atau "audio". Hasil dikirim ke window.__mlMedia(id, data). */
    void list(final String id, final String type) {
        io.execute(() -> {
            String json;
            try {
                JSONArray items = new JSONArray();
                if ("audio".equals(type)) {
                    audio(items);
                } else {
                    visual(items, MediaStore.Images.Media.EXTERNAL_CONTENT_URI, false);
                    visual(items, MediaStore.Video.Media.EXTERNAL_CONTENT_URI, true);
                }
                json = new JSONObject().put("items", items).toString();
            } catch (Throwable e) {
                json = "{\"error\":" + JSONObject.quote(String.valueOf(e.getMessage())) + "}";
            }
            final String js = "window.__mlMedia&&window.__mlMedia(" + JSONObject.quote(id) + "," + json + ")";
            web.post(() -> web.evaluateJavascript(js, null));
        });
    }

    private static String str(Cursor c, String col) {
        int i = c.getColumnIndex(col);
        String s = i < 0 ? null : c.getString(i);
        return s == null ? "" : s;
    }

    private static long num(Cursor c, String col) {
        int i = c.getColumnIndex(col);
        return i < 0 ? 0 : c.getLong(i);
    }

    /** baris: [id, "i"|"v", nama, folder, tanggal, ukuran, durasiMs, lebar, tinggi, mime] */
    private void visual(JSONArray out, Uri base, boolean video) {
        String[] cols = video
                ? new String[]{"_id", "_display_name", "bucket_display_name", "date_modified", "_size", "duration", "width", "height", "mime_type"}
                : new String[]{"_id", "_display_name", "bucket_display_name", "date_modified", "_size", "width", "height", "mime_type"};
        if (!has("visual")) return;
        try (Cursor c = act.getContentResolver().query(base, cols, null, null, "date_modified DESC")) {
            while (c != null && c.moveToNext()) {
                JSONArray r = new JSONArray();
                r.put(num(c, "_id")).put(video ? "v" : "i").put(str(c, "_display_name")).put(str(c, "bucket_display_name"))
                        .put(num(c, "date_modified")).put(num(c, "_size")).put(num(c, "duration"))
                        .put(num(c, "width")).put(num(c, "height")).put(str(c, "mime_type"));
                out.put(r);
            }
        }
    }

    /** baris: [id, nama, judul, artis, album, durasiMs, ukuran, tanggal, mime, folder] */
    private void audio(JSONArray out) {
        String[] cols = {"_id", "_display_name", "title", "artist", "album", "duration", "_size", "date_modified", "mime_type", "_data"};
        if (!has("audio")) return;
        try (Cursor c = act.getContentResolver().query(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, cols, null, null, "date_modified DESC")) {
            while (c != null && c.moveToNext()) {
                String path = str(c, "_data"), folder = "";
                File parent = path.isEmpty() ? null : new File(path).getParentFile();
                if (parent != null) folder = parent.getName();
                JSONArray r = new JSONArray();
                r.put(num(c, "_id")).put(str(c, "_display_name")).put(str(c, "title")).put(str(c, "artist")).put(str(c, "album"))
                        .put(num(c, "duration")).put(num(c, "_size")).put(num(c, "date_modified")).put(str(c, "mime_type")).put(folder);
                out.put(r);
            }
        }
    }

    // ---------- thumbnail & isi file ----------
    static boolean matches(Uri u) {
        String p = u.getPath();
        return p != null && p.startsWith(PREFIX);
    }

    /** /mocmedia/t/{i|v}/{id}?s=256  (thumbnail)  atau  /mocmedia/f/{i|v|a}/{id}  (file asli) */
    static WebResourceResponse handle(Context ctx, WebResourceRequest req) {
        try {
            Uri url = req.getUrl();
            List<String> seg = url.getPathSegments();
            String mode = seg.get(1), kind = seg.get(2);
            long id = Long.parseLong(seg.get(3));
            Uri base = "i".equals(kind) ? MediaStore.Images.Media.EXTERNAL_CONTENT_URI
                    : "v".equals(kind) ? MediaStore.Video.Media.EXTERNAL_CONTENT_URI
                    : MediaStore.Audio.Media.EXTERNAL_CONTENT_URI;
            Uri item = ContentUris.withAppendedId(base, id);
            ContentResolver cr = ctx.getContentResolver();
            Map<String, String> head = new HashMap<>();
            head.put("Cache-Control", "private, max-age=86400");
            if ("f".equals(mode)) {
                String mime = cr.getType(item);
                if (mime == null) mime = "i".equals(kind) ? "image/jpeg" : "v".equals(kind) ? "video/mp4" : "audio/mpeg";
                InputStream in = cr.openInputStream(item);
                return new WebResourceResponse(mime, null, 200, "OK", head, in);
            }
            int size = 256;
            String s = url.getQueryParameter("s");
            if (s != null) size = Math.max(64, Math.min(1600, Integer.parseInt(s)));
            Bitmap bm = thumbnail(cr, item, id, "v".equals(kind), size);
            if (bm == null) return notFound();
            ByteArrayOutputStream bytes = new ByteArrayOutputStream();
            bm.compress(Bitmap.CompressFormat.JPEG, 80, bytes);
            return new WebResourceResponse("image/jpeg", null, 200, "OK", head, new ByteArrayInputStream(bytes.toByteArray()));
        } catch (Throwable e) {
            return notFound();
        }
    }

    @SuppressWarnings("deprecation")
    private static Bitmap thumbnail(ContentResolver cr, Uri item, long id, boolean video, int size) throws Exception {
        if (Build.VERSION.SDK_INT >= 29) return cr.loadThumbnail(item, new Size(size, size), null);
        if (video) return MediaStore.Video.Thumbnails.getThumbnail(cr, id, MediaStore.Video.Thumbnails.MINI_KIND, null);
        Bitmap b = MediaStore.Images.Thumbnails.getThumbnail(cr, id, MediaStore.Images.Thumbnails.MINI_KIND, null);
        if (b != null) return b;
        BitmapFactory.Options o = new BitmapFactory.Options();
        o.inJustDecodeBounds = true;
        try (InputStream in = cr.openInputStream(item)) { BitmapFactory.decodeStream(in, null, o); }
        int sample = 1;
        while (Math.max(o.outWidth, o.outHeight) / sample > size * 2) sample *= 2;
        o.inJustDecodeBounds = false;
        o.inSampleSize = sample;
        try (InputStream in = cr.openInputStream(item)) { return BitmapFactory.decodeStream(in, null, o); }
    }

    private static WebResourceResponse notFound() {
        return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", null, new ByteArrayInputStream(new byte[0]));
    }
}
