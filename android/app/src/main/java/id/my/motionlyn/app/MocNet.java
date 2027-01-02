package id.my.motionlyn.app;

import android.net.Uri;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.HashMap;
import java.util.Map;

/**
 * Jaringan native untuk Downloader & AI HD (js/39-mochilyn.js), supaya tidak terhalang CORS.
 * Hanya server API MochiLyn dan CDN-nya yang diizinkan.
 */
public final class MocNet {
    public static final String PATH = "/mocnet/";
    private static final String API_HOST = "uqruqyxcrrcbvxcnneoy.supabase.co";
    private static final String CDN_HOST = "cdn.zass.in";
    private static final int MAX_REPLY = 2 * 1024 * 1024;

    private MocNet() {}

    /** Balasan sederhana: status 0 = gagal terhubung. */
    static final class Reply {
        final int status;
        final byte[] body;
        Reply(int status, byte[] body) { this.status = status; this.body = body; }
    }

    private static boolean allowed(URL u) {
        if (!"https".equals(u.getProtocol())) return false;
        String h = u.getHost().toLowerCase();
        return h.equals(API_HOST) || h.equals(CDN_HOST);
    }

    private static HttpURLConnection open(URL url) throws Exception {
        HttpURLConnection c = (HttpURLConnection) url.openConnection();
        c.setConnectTimeout(20000);
        c.setReadTimeout(60000);
        c.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 MotionLyn");
        return c;
    }

    private static Reply read(HttpURLConnection c) throws Exception {
        int code = c.getResponseCode();
        InputStream in = code < 400 ? c.getInputStream() : c.getErrorStream();
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        if (in != null) {
            byte[] buf = new byte[8192];
            for (int n; (n = in.read(buf)) > 0 && out.size() < MAX_REPLY; ) out.write(buf, 0, n);
            in.close();
        }
        return new Reply(code, out.toByteArray());
    }

    /** Permintaan API (JSON). Header Authorization hanya dikirim ke server API, tanpa mengikuti redirect. */
    static Reply request(String method, String target, String auth, String body) {
        try {
            URL url = new URL(target);
            if (!allowed(url)) return new Reply(0, new byte[0]);
            HttpURLConnection c = open(url);
            c.setInstanceFollowRedirects(false);
            c.setRequestMethod(method);
            if (auth != null && !auth.isEmpty() && url.getHost().equalsIgnoreCase(API_HOST)) c.setRequestProperty("Authorization", auth);
            if (body != null && !body.isEmpty()) {
                c.setDoOutput(true);
                c.setRequestProperty("Content-Type", "application/json");
                OutputStream os = c.getOutputStream();
                os.write(body.getBytes("UTF-8"));
                os.close();
            }
            return read(c);
        } catch (Exception e) {
            return new Reply(0, new byte[0]);
        }
    }

    /** Unggah gambar ke CDN (multipart, field "file"). */
    static Reply upload(byte[] data, String name, String mime) {
        try {
            HttpURLConnection c = open(new URL("https://" + CDN_HOST + "/upload"));
            String b = "----MotionLyn" + System.currentTimeMillis();
            String safeName = name == null ? "image.png" : name.replaceAll("[^A-Za-z0-9._-]", "_");
            String safeMime = mime != null && mime.matches("image/[a-z]+") ? mime : "application/octet-stream";
            byte[] head = ("--" + b + "\r\nContent-Disposition: form-data; name=\"file\"; filename=\"" + safeName
                    + "\"\r\nContent-Type: " + safeMime + "\r\n\r\n").getBytes("UTF-8");
            byte[] tail = ("\r\n--" + b + "--\r\n").getBytes("UTF-8");
            c.setRequestMethod("POST");
            c.setDoOutput(true);
            c.setReadTimeout(180000);
            c.setRequestProperty("Content-Type", "multipart/form-data; boundary=" + b);
            c.setFixedLengthStreamingMode(head.length + data.length + tail.length);
            OutputStream os = c.getOutputStream();
            os.write(head);
            os.write(data);
            os.write(tail);
            os.close();
            return read(c);
        } catch (Exception e) {
            return new Reply(0, new byte[0]);
        }
    }

    // ---------- unggah paket proyek (Link ML, js/43-linkml.js) ----------
    private static final String PROJECT_URL = "https://" + API_HOST + "/functions/v1/mochilyn-api/v1/mlproyek";
    private static volatile HttpURLConnection projectConn;
    private static volatile boolean projectStop;

    interface Progress { void at(int percent); }

    static void cancelProject() {
        projectStop = true;
        final HttpURLConnection c = projectConn;
        if (c != null) new Thread(c::disconnect).start(); // disconnect tidak boleh di thread UI
    }

    /** Multipart field "file", dialirkan dari file sementara. Kunci hanya dikirim ke alamat tetap ini, tanpa redirect. */
    static Reply uploadProject(File file, String name, String key, Progress progress) {
        projectStop = false;
        try {
            HttpURLConnection c = open(new URL(PROJECT_URL));
            projectConn = c;
            String b = "----MotionLyn" + System.currentTimeMillis();
            String safeName = name == null ? "proyek.mlproj" : name.replaceAll("[^A-Za-z0-9._ -]", "_");
            byte[] head = ("--" + b + "\r\nContent-Disposition: form-data; name=\"file\"; filename=\"" + safeName
                    + "\"\r\nContent-Type: application/octet-stream\r\n\r\n").getBytes("UTF-8");
            byte[] tail = ("\r\n--" + b + "--\r\n").getBytes("UTF-8");
            long size = file.length(), sent = 0, total = head.length + size + tail.length;
            if (total > Integer.MAX_VALUE) return new Reply(413, new byte[0]);
            c.setInstanceFollowRedirects(false);
            c.setRequestMethod("POST");
            c.setDoOutput(true);
            c.setReadTimeout(180000);
            c.setRequestProperty("X-API-Key", key == null ? "" : key);
            c.setRequestProperty("Content-Type", "multipart/form-data; boundary=" + b);
            c.setFixedLengthStreamingMode((int) total);
            int last = -1;
            try (OutputStream os = c.getOutputStream(); InputStream in = new FileInputStream(file)) {
                os.write(head);
                byte[] buf = new byte[32768];
                for (int n; (n = in.read(buf)) > 0; ) {
                    if (projectStop) return new Reply(0, new byte[0]);
                    os.write(buf, 0, n);
                    sent += n;
                    int pct = (int) (sent * 100 / Math.max(1, size));
                    if (pct != last) { last = pct; progress.at(pct); }
                }
                os.write(tail);
            }
            return read(c);
        } catch (Exception e) {
            return new Reply(0, new byte[0]);
        } finally {
            projectConn = null;
        }
    }

    public static boolean matches(Uri u) {
        String p = u.getPath();
        return p != null && p.startsWith(PATH);
    }

    private static WebResourceResponse err(int code) {
        return new WebResourceResponse("text/plain", "UTF-8", code, "Error", new HashMap<String, String>(), new ByteArrayInputStream(new byte[0]));
    }

    /** GET gambar hasil (tanpa kunci), dialirkan ke WebView: /mocnet/?u=<url>. */
    public static WebResourceResponse handle(WebResourceRequest r) {
        try {
            String target = r.getUrl().getQueryParameter("u");
            if (target == null) return err(400);
            URL url = new URL(target);
            if (!allowed(url)) return err(403);
            HttpURLConnection c = open(url);
            int code = c.getResponseCode();
            if (code != 200) return err(code >= 400 && code < 600 ? code : 502); // teruskan 404 dll.
            String ct = c.getContentType();
            String mime = ct == null || ct.isEmpty() ? "application/octet-stream" : ct.split(";")[0].trim();
            Map<String, String> h = new HashMap<>();
            return new WebResourceResponse(mime, null, 200, "OK", h, c.getInputStream());
        } catch (Exception e) {
            return err(502);
        }
    }
}
