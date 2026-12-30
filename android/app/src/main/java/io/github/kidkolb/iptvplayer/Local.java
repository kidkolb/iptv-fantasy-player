package io.github.kidkolb.iptvplayer;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.net.Uri;
import android.webkit.CookieManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.math.BigInteger;
import java.net.HttpURLConnection;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashMap;
import java.util.Map;

/**
 * Answers every request the pages make: their own files, and the few outside addresses they ask for.
 * Nothing goes to the network except through here, and only as GET. Runs on background threads.
 */
final class Local {
    private static final String LEAGUES = "https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl";
    private static final int MAX_IMAGE = 5 << 20;
    private static final int MAX_WIDE = 480; // Wider than any artwork is shown.
    private static final long MAX_CACHE = 60 << 20;
    private static final String POLICY = "default-src 'self'; img-src 'self' data:; media-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

    private final Context context;
    private final File images;

    Local(Context context) {
        this.context = context;
        images = new File(context.getCacheDir(), "art");
        images.mkdirs();
        new Thread(this::forgetOld).start();
    }

    WebResourceResponse answer(WebResourceRequest request) {
        Uri uri = request.getUrl();
        if (!MainActivity.HOST.equals(uri.getHost()) || !"GET".equals(request.getMethod())) return plain(403, "blocked");
        String path = uri.getPath() == null ? "/" : uri.getPath();
        try {
            switch (path) {
                case "/native/get": return fetch(uri.getQueryParameter("u"), null);
                case "/native/image": return image(uri.getQueryParameter("u"));
                case "/native/update": return fetch(BuildConfig.UPDATE_CHECK, null);
                case "/native/league": return league(uri.getQueryParameter("p"));
                default: return page(path);
            }
        } catch (SocketTimeoutException e) {
            return plain(504, "timeout");
        } catch (IOException | RuntimeException e) {
            return plain(502, "network");
        }
    }

    /** Versions before 1.8 kept artwork at its full size. */
    private void forgetOld() {
        File old = new File(context.getCacheDir(), "images");
        File[] files = old.listFiles();
        if (files == null) return;
        for (File f : files) f.delete();
        old.delete();
    }

    private static WebResourceResponse respond(String type, int status, String note, InputStream body) {
        Map<String, String> headers = new HashMap<>();
        headers.put("Cache-Control", "no-store");
        headers.put("X-Native", note);
        headers.put("X-Content-Type-Options", "nosniff");
        if (type.equals("text/html")) headers.put("Content-Security-Policy", POLICY);
        // Android refuses statuses in the 300s, which redirects have already been followed out of.
        int safe = status < 200 || status > 599 || status / 100 == 3 ? 502 : status;
        return new WebResourceResponse(type, type.startsWith("text/") ? "utf-8" : null, safe, "Status", headers, body);
    }

    private static WebResourceResponse plain(int status, String note) {
        return respond("text/plain", status, note, new ByteArrayInputStream(new byte[0]));
    }

    private WebResourceResponse page(String path) throws IOException {
        boolean file = path.lastIndexOf('.') > path.lastIndexOf('/');
        String name = file ? path : "/tv.html";
        String type = name.endsWith(".js") ? "text/javascript" : name.endsWith(".css") ? "text/css"
                : name.endsWith(".html") ? "text/html" : name.endsWith(".woff2") ? "font/woff2"
                : name.endsWith(".svg") ? "image/svg+xml" : name.endsWith(".webp") ? "image/webp"
                : name.endsWith(".webm") ? "video/webm" : "text/plain";
        try {
            return respond(type, 200, "ok", context.getAssets().open("web" + name));
        } catch (IOException e) {
            return plain(404, "ok");
        }
    }

    private static HttpURLConnection connect(String address, String cookies) throws IOException {
        URL url = new URL(address);
        for (int hop = 0; hop < 6; hop++) {
            if (!url.getProtocol().equals("http") && !url.getProtocol().equals("https")) break;
            HttpURLConnection c = (HttpURLConnection) url.openConnection();
            c.setInstanceFollowRedirects(false); // It would not follow from http to https.
            c.setUseCaches(false); // Addresses can contain the login, so none are written to disk.
            c.setConnectTimeout(10_000);
            c.setReadTimeout(30_000);
            c.setRequestProperty("User-Agent", "iptv-player/0.1");
            if (cookies != null) c.setRequestProperty("Cookie", cookies);
            int status = c.getResponseCode();
            String next = c.getHeaderField("Location");
            if (status / 100 != 3 || next == null || cookies != null) return c; // A sign-in never follows a redirect.
            c.disconnect();
            url = new URL(url, next);
        }
        throw new IOException("redirects");
    }

    private static WebResourceResponse fetch(String address, String cookies) throws IOException {
        HttpURLConnection c = connect(address, cookies);
        int status = c.getResponseCode();
        InputStream body = status >= 400 ? c.getErrorStream() : c.getInputStream();
        if (body == null) body = new ByteArrayInputStream(new byte[0]);
        return respond("text/plain", status, "ok", new FilterInputStream(body) {
            @Override
            public void close() throws IOException {
                super.close();
                c.disconnect();
            }
        });
    }

    /** One league's scores, with the visitor's own ESPN sign-in if there is one. */
    private static WebResourceResponse league(String path) throws IOException {
        if (path == null || !path.matches("/seasons/\\d{4}/segments/0/leagues/\\d{1,15}\\?[\\w=&]*")) return plain(400, "ok");
        String cookies = CookieManager.getInstance().getCookie(LEAGUES);
        return fetch(LEAGUES + path, cookies == null ? "" : cookies);
    }

    private WebResourceResponse image(String address) throws IOException {
        File saved = new File(images, name(address));
        if (saved.exists()) {
            saved.setLastModified(System.currentTimeMillis());
            return respond("image/*", 200, "ok", new FileInputStream(saved));
        }
        HttpURLConnection c = connect(address, null);
        try {
            String type = c.getContentType() == null ? "" : c.getContentType().split(";")[0].trim().toLowerCase();
            // SVG is left out because it can carry scripts.
            if (c.getResponseCode() != 200 || !type.matches("image/(jpe?g|pjpeg|png|gif|webp|avif|bmp|x-icon|vnd\\.microsoft\\.icon)")) return plain(404, "ok");
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buffer = new byte[16 << 10];
            try (InputStream in = c.getInputStream()) {
                for (int n; (n = in.read(buffer)) > 0; ) {
                    out.write(buffer, 0, n);
                    if (out.size() > MAX_IMAGE) return plain(404, "ok");
                }
            }
            byte[] data = smaller(out.toByteArray());
            store(saved, data);
            return respond("image/*", 200, "ok", new ByteArrayInputStream(data));
        } finally {
            c.disconnect();
        }
    }

    /**
     * Posters are often sent far larger than they are shown. Kept that way, a page of them takes hundreds of
     * megabytes to show, which is what makes scrolling through them slow.
     */
    private static byte[] smaller(byte[] data) {
        BitmapFactory.Options o = new BitmapFactory.Options();
        o.inJustDecodeBounds = true;
        BitmapFactory.decodeByteArray(data, 0, data.length, o);
        if (o.outWidth <= MAX_WIDE || o.outHeight <= 0) return data; // Small enough, or of a kind only the browser knows.
        o.inJustDecodeBounds = false;
        o.inSampleSize = Integer.highestOneBit(o.outWidth / MAX_WIDE);
        Bitmap large = null, small = null;
        try {
            large = BitmapFactory.decodeByteArray(data, 0, data.length, o);
            if (large == null) return data;
            small = Bitmap.createScaledBitmap(large, MAX_WIDE, Math.max(1, Math.round((float) large.getHeight() * MAX_WIDE / large.getWidth())), true);
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            return small.compress(Bitmap.CompressFormat.WEBP, 82, out) ? out.toByteArray() : data;
        } catch (OutOfMemoryError tooLarge) {
            return data;
        } finally {
            if (large != null) large.recycle();
            if (small != null) small.recycle();
        }
    }

    private void store(File target, byte[] data) {
        File part = new File(images, target.getName() + "." + Thread.currentThread().getId());
        try (FileOutputStream out = new FileOutputStream(part)) {
            out.write(data);
        } catch (IOException full) {
            part.delete();
            return;
        }
        part.renameTo(target);
        if (Math.random() < 0.05) trim();
    }

    /** Artwork not seen for longest goes first. */
    private void trim() {
        File[] files = images.listFiles();
        if (files == null) return;
        Map<File, Long> age = new HashMap<>();
        long total = 0;
        for (int i = 0; i < files.length; i++) {
            total += files[i].length();
            age.put(files[i], files[i].lastModified()); // Read once: sorting needs steady values.
        }
        Arrays.sort(files, Comparator.comparing(age::get));
        for (int i = 0; i < files.length && total > MAX_CACHE; i++) {
            total -= files[i].length();
            files[i].delete();
        }
    }

    private static String name(String address) {
        try {
            byte[] hash = MessageDigest.getInstance("SHA-256").digest(address.getBytes(StandardCharsets.UTF_8));
            return new BigInteger(1, hash).toString(36);
        } catch (NoSuchAlgorithmException impossible) {
            throw new AssertionError(impossible);
        }
    }
}
