package io.github.kidkolb.iptvplayer;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.net.Uri;
import android.os.SystemClock;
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
import java.util.concurrent.ConcurrentHashMap;

/**
 * Answers every request the pages make: their own files, and the few outside addresses they ask for.
 * Nothing goes to the network except through here, and only as GET. Runs on background threads.
 */
final class Local {
    private static final String LEAGUES = "https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl";
    private static final int MAX_IMAGE = 5 << 20;
    private static final int PATIENCE = 5_000; // For artwork, in ms. Without it the app is only plainer.
    private static final int MAX_WIDE = 480; // Wider than any artwork is shown.
    private static final long MAX_CACHE = 60 << 20;
    private static final String POLICY = "default-src 'self'; img-src 'self' data:; media-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

    private final Context context;
    /** Servers of artwork that did not answer: how often in a row, or from three, until when they are left alone. */
    private final Map<String, Long> silent = new ConcurrentHashMap<>();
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
                case "/native/get": return fetch(uri.getQueryParameter("u"), null, null);
                case "/native/image": return image(uri.getQueryParameter("u"), "160".equals(uri.getQueryParameter("w")) ? 160 : MAX_WIDE);
                case "/native/update": return fetch(BuildConfig.UPDATE_CHECK, null, null);
                case "/native/league": return league(uri.getQueryParameter("p"), uri.getQueryParameter("players"));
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
        if (type.equals("image/svg+xml")) headers.put("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; sandbox");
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

    private static HttpURLConnection connect(String address, String cookies, int patience) throws IOException {
        return connect(address, cookies, null, patience);
    }

    private static HttpURLConnection connect(String address, String cookies, String players, int patience) throws IOException {
        URL url = new URL(address);
        for (int hop = 0; hop < 6; hop++) {
            if (!url.getProtocol().equals("http") && !url.getProtocol().equals("https")) break;
            HttpURLConnection c = (HttpURLConnection) url.openConnection();
            c.setInstanceFollowRedirects(false); // It would not follow from http to https.
            c.setUseCaches(false); // Addresses can contain the login, so none are written to disk.
            c.setConnectTimeout(Math.min(patience, 10_000));
            c.setReadTimeout(patience);
            c.setRequestProperty("User-Agent", "iptv-player/0.1");
            if (cookies != null) c.setRequestProperty("Cookie", cookies);
            if (players != null) c.setRequestProperty("X-Fantasy-Filter", "{\"players\":{\"filterIds\":{\"value\":[" + players + "]}}}");
            int status = c.getResponseCode();
            String next = c.getHeaderField("Location");
            if (status / 100 != 3 || next == null || cookies != null) return c; // A sign-in never follows a redirect.
            c.disconnect();
            url = new URL(url, next);
        }
        throw new IOException("redirects");
    }

    private static WebResourceResponse fetch(String address, String cookies, String players) throws IOException {
        HttpURLConnection c = connect(address, cookies, players, 30_000);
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

    /** One league's scores, with the visitor's own ESPN sign-in if there is one, or facts about certain players. */
    private static WebResourceResponse league(String path, String players) throws IOException {
        if (path == null || !path.matches("/seasons/\\d{4}/segments/0/(leagues/\\d{1,15}|leaguedefaults/3)\\?[\\w=&]*")
                || (players != null && !players.matches("-?\\d{1,9}(,-?\\d{1,9}){0,60}"))) return plain(400, "ok");
        String cookies = CookieManager.getInstance().getCookie(LEAGUES);
        return fetch(LEAGUES + path, cookies == null ? "" : cookies, players);
    }

    private WebResourceResponse image(String address, int wide) throws IOException {
        // SVG can carry scripts, so it is taken from ESPN only (fantasy team logos), and only ever shown as a picture.
        boolean drawing = address.matches("https://[a-z]+\\.espncdn\\.com/[\\w./-]+\\.svg");
        boolean own = address.matches("https://mystique-api\\.fantasy\\.espn\\.com/apis/v1/domains/lm/images/[\\w-]{1,64}");
        String kind = drawing ? "image/svg+xml" : "image/*";
        File saved = new File(images, name(wide + address));
        if (saved.exists()) {
            saved.setLastModified(System.currentTimeMillis());
            return respond(kind, 200, "ok", new FileInputStream(saved));
        }
        String host = String.valueOf(Uri.parse(address).getHost());
        long now = SystemClock.elapsedRealtime(), end = now + 2 * PATIENCE, before = silent.getOrDefault(host, 0L);
        if (before > now) return plain(404, "ok");
        HttpURLConnection c;
        try {
            // Pictures people sent to ESPN for their team are shown only to those signed in. The sign-in goes nowhere else.
            String cookies = own ? CookieManager.getInstance().getCookie(address) : null;
            c = connect(address, cookies, PATIENCE);
            String next = cookies != null && c.getResponseCode() / 100 == 3 ? c.getHeaderField("Location") : null;
            if (next != null) {
                c.disconnect();
                c = connect(new URL(new URL(address), next).toString(), null, PATIENCE);
            }
        } catch (IOException e) {
            silent.put(host, before == 2 ? now + 10 * 60_000 : before > 2 ? 1 : before + 1);
            throw e;
        }
        silent.remove(host);
        try {
            String type = c.getContentType() == null ? "" : c.getContentType().split(";")[0].trim().toLowerCase();
            if (c.getResponseCode() != 200 || !own && !type.matches(drawing ? "image/svg\\+xml" : "image/(jpe?g|pjpeg|png|gif|webp|avif|bmp|x-icon|vnd\\.microsoft\\.icon)")) return plain(404, "ok");
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buffer = new byte[16 << 10];
            try (InputStream in = c.getInputStream()) {
                for (int n; (n = in.read(buffer)) > 0; ) {
                    out.write(buffer, 0, n);
                    if (out.size() > MAX_IMAGE || SystemClock.elapsedRealtime() > end) return plain(404, "ok");
                }
            }
            if (own && !isPicture(out.toByteArray())) return plain(404, "ok");
            byte[] data = smaller(out.toByteArray(), wide);
            store(saved, data);
            return respond(kind, 200, "ok", new ByteArrayInputStream(data));
        } finally {
            c.disconnect();
        }
    }

    private static boolean isPicture(byte[] data) {
        BitmapFactory.Options o = new BitmapFactory.Options();
        o.inJustDecodeBounds = true;
        BitmapFactory.decodeByteArray(data, 0, data.length, o);
        return o.outWidth > 0;
    }

    /**
     * Posters are often sent far larger than they are shown. Kept that way, a page of them takes hundreds of
     * megabytes to show, which is what makes scrolling through them slow.
     */
    private static synchronized byte[] smaller(byte[] data, int wide) { // One at a time: each can take many megabytes.
        BitmapFactory.Options o = new BitmapFactory.Options();
        o.inJustDecodeBounds = true;
        BitmapFactory.decodeByteArray(data, 0, data.length, o);
        if (o.outWidth <= wide || o.outHeight <= 0) return data; // Small enough, or of a kind only the browser knows.
        o.inJustDecodeBounds = false;
        o.inSampleSize = Integer.highestOneBit(o.outWidth / wide);
        Bitmap large = null, small = null;
        try {
            large = BitmapFactory.decodeByteArray(data, 0, data.length, o);
            if (large == null) return data;
            small = Bitmap.createScaledBitmap(large, wide, Math.max(1, Math.round((float) large.getHeight() * wide / large.getWidth())), true);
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
