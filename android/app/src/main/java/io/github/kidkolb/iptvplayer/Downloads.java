package io.github.kidkolb.iptvplayer;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import okhttp3.Call;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import org.json.JSONException;
import org.json.JSONObject;

/** Fetches movies to the TV, one at a time. Which one, and when to try again, is up to the pages. */
final class Downloads {
    private static final long SPARE = 500_000_000; // Left free on the TV.

    private final MainActivity app;
    private final File folder;
    private final OkHttpClient client = new OkHttpClient.Builder().connectTimeout(15, TimeUnit.SECONDS).readTimeout(30, TimeUnit.SECONDS).build();
    private final ExecutorService worker = Executors.newSingleThreadExecutor((r) -> {
        Thread t = new Thread(r, "downloads");
        t.setPriority(Thread.MIN_PRIORITY); // The picture and the remote come first.
        return t;
    });
    private Call call; // Guarded by this.
    private int current;

    Downloads(MainActivity app) {
        this.app = app;
        folder = new File(app.getFilesDir(), "movies");
    }

    File file(String name) {
        if (!name.matches("[A-Za-z0-9-]{1,100}\\.[a-z0-9]{1,5}")) throw new IllegalArgumentException("file name");
        return new File(folder, name);
    }

    void get(JSONObject r) {
        int id = r.optInt("id");
        File file = file(r.optString("file"));
        stop();
        synchronized (this) { current = id; }
        worker.execute(() -> {
            try {
                fetch(id, file, r.optString("url"), r.optLong("size"));
            } catch (IOException | RuntimeException e) {
                tell(id, "error", file.length(), 0, "network", 0, 0);
            }
        });
    }

    synchronized void stop() {
        current = 0;
        if (call != null) call.cancel();
        call = null;
    }

    void drop(String name) {
        File file = file(name);
        worker.execute(file::delete);
    }

    private Response ask(int id, String url, long from) throws IOException {
        Request.Builder r = new Request.Builder().url(url).header("User-Agent", "iptv-player/0.1").header("Accept-Encoding", "identity");
        if (from > 0) r.header("Range", "bytes=" + from + "-");
        Call mine = client.newCall(r.build());
        synchronized (this) {
            if (current != id) throw new IOException("stopped");
            call = mine;
        }
        return mine.execute();
    }

    private void fetch(int id, File file, String url, long known) throws IOException {
        folder.mkdirs();
        long from = file.length();
        Response response = ask(id, url, from);
        try {
            if (from > 0) {
                String range = response.header("Content-Range", "");
                long total = range.matches(".*/\\d+") ? Long.parseLong(range.substring(range.lastIndexOf('/') + 1)) : 0;
                if (response.code() == 416 && total == from) {
                    tell(id, "done", from, from, null, 0, 0);
                    return;
                }
                if (response.code() == 416 || (response.code() == 206 && known > 0 && total != known)) { // Another file than last time.
                    response.close();
                    from = 0;
                    response = ask(id, url, 0);
                }
            }
            if (!response.isSuccessful()) {
                tell(id, "error", from, 0, "http", response.code(), 0);
                return;
            }
            if (response.header("Content-Type", "").matches("(?i).*(html|mpegurl).*")) {
                tell(id, "error", from, 0, "page", 0, 0);
                return;
            }
            if (response.code() != 206) from = 0; // It cannot continue halfway.
            long length = Math.max(0, response.body().contentLength());
            long size = length > 0 ? from + length : 0;
            long free = Math.max(0, folder.getUsableSpace() + (from == 0 ? file.length() : 0) - SPARE);
            if (length > free) {
                tell(id, "error", from, length, "space", 0, free);
                return;
            }
            long bytes = from;
            tell(id, "going", bytes, size, null, 0, 0);
            try (InputStream in = response.body().byteStream(); FileOutputStream out = new FileOutputStream(file, from > 0)) {
                byte[] block = new byte[128 << 10];
                long told = System.nanoTime();
                for (int n; (n = in.read(block)) > 0; ) {
                    if (size == 0 && folder.getUsableSpace() < SPARE) {
                        tell(id, "error", bytes, bytes, "space", 0, 0);
                        return;
                    }
                    out.write(block, 0, n);
                    bytes += n;
                    if (System.nanoTime() - told > 900_000_000L) {
                        told = System.nanoTime();
                        tell(id, "going", bytes, size, null, 0, 0);
                    }
                }
            }
            if (size > 0 && bytes < size) throw new IOException("cut short");
            tell(id, "done", bytes, bytes, null, 0, 0);
        } finally {
            response.close();
        }
    }

    private void tell(int id, String state, long bytes, long size, String code, int status, long free) {
        synchronized (this) { if (current != id) return; }
        try {
            JSONObject e = new JSONObject().put("type", "download").put("id", id).put("state", state).put("bytes", bytes).put("size", size)
                    .putOpt("code", code).put("status", status).put("free", free);
            app.runOnUiThread(() -> app.send(e));
        } catch (JSONException impossible) {
            throw new AssertionError(impossible);
        }
    }
}
