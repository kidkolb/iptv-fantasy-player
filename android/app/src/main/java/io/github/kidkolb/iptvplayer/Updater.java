package io.github.kidkolb.iptvplayer;

import android.annotation.SuppressLint;
import android.app.PendingIntent;
import android.content.ActivityNotFoundException;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Arrays;
import java.util.HashSet;
import org.json.JSONException;
import org.json.JSONObject;

/** Downloads a newer version from the project's releases and hands it to Android, which asks the viewer. */
final class Updater {
    private static final String RESULT = "io.github.kidkolb.iptvplayer.UPDATE";
    private static final long MAX = 100 << 20;

    private final MainActivity app;
    private final BroadcastReceiver results = new BroadcastReceiver() {
        @Override public void onReceive(Context context, Intent intent) { result(intent); }
    };
    private boolean busy; // Main thread only.

    @SuppressLint("UnspecifiedRegisterReceiverFlag") // The flag exists from Android 13.
    Updater(MainActivity app) {
        this.app = app;
        if (Build.VERSION.SDK_INT >= 33) app.registerReceiver(results, new IntentFilter(RESULT), Context.RECEIVER_NOT_EXPORTED);
        else app.registerReceiver(results, new IntentFilter(RESULT));
    }

    void close() {
        app.unregisterReceiver(results);
    }

    void start(String version) {
        // The page gives only a number: the address is fixed when the app is built.
        if (busy || !version.matches("\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}")) return;
        if (Build.VERSION.SDK_INT >= 26 && !app.getPackageManager().canRequestPackageInstalls()) {
            say("permission", 0);
            try {
                app.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + app.getPackageName())));
            } catch (ActivityNotFoundException | SecurityException e) {
                // Not every TV has this screen. The page says where to find the setting.
            }
            return;
        }
        busy = true;
        say("downloading", 0);
        new Thread(() -> {
            File file = new File(app.getCacheDir(), "update.apk");
            String problem;
            try {
                download(BuildConfig.UPDATE_FILE.replace("{version}", version), file);
                problem = inspect(file);
                if (problem == null) install(file);
            } catch (IOException | RuntimeException e) {
                problem = "failed";
            }
            file.delete();
            String end = problem;
            if (end != null) app.runOnUiThread(() -> finish(end));
        }, "update").start();
    }

    private void download(String address, File file) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(address).openConnection();
        c.setConnectTimeout(10_000);
        c.setReadTimeout(30_000);
        c.setRequestProperty("User-Agent", "iptv-player/0.1");
        try (InputStream in = c.getInputStream(); OutputStream out = new FileOutputStream(file)) {
            if (c.getResponseCode() != 200) throw new IOException("status");
            long size = c.getContentLengthLong();
            long done = 0;
            int shown = 0;
            byte[] buffer = new byte[32 << 10];
            for (int n; (n = in.read(buffer)) > 0; ) {
                out.write(buffer, 0, n);
                done += n;
                if (done > MAX) throw new IOException("size");
                int percent = size > 0 ? (int) (done * 100 / size) : 0;
                if (percent >= shown + 5) {
                    shown = percent;
                    app.runOnUiThread(() -> say("downloading", percent));
                }
            }
            if (size > 0 && done != size) throw new IOException("cut short");
        } finally {
            c.disconnect();
        }
    }

    /** Android checks all this too, but says only "App not installed". */
    @SuppressWarnings("deprecation")
    @SuppressLint("PackageManagerGetSignatures") // Compared for a clear message; Android makes the real check.
    private String inspect(File file) {
        PackageManager packages = app.getPackageManager();
        PackageInfo next = packages.getPackageArchiveInfo(file.getPath(), PackageManager.GET_SIGNATURES);
        if (next == null || !app.getPackageName().equals(next.packageName) || next.versionCode <= BuildConfig.VERSION_CODE) return "failed";
        try {
            PackageInfo now = packages.getPackageInfo(app.getPackageName(), PackageManager.GET_SIGNATURES);
            if (next.signatures != null && next.signatures.length > 0
                    && !new HashSet<>(Arrays.asList(next.signatures)).equals(new HashSet<>(Arrays.asList(now.signatures)))) return "key";
        } catch (PackageManager.NameNotFoundException impossible) {
            throw new AssertionError(impossible);
        }
        return null;
    }

    private void install(File file) throws IOException {
        PackageInstaller installer = app.getPackageManager().getPackageInstaller();
        for (PackageInstaller.SessionInfo old : installer.getMySessions()) {
            try {
                installer.abandonSession(old.getSessionId());
            } catch (SecurityException gone) {
                // Already finished.
            }
        }
        PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        params.setAppPackageName(app.getPackageName());
        params.setSize(file.length());
        int id = installer.createSession(params);
        try (PackageInstaller.Session session = installer.openSession(id)) {
            try (InputStream in = new FileInputStream(file); OutputStream out = session.openWrite("app", 0, file.length())) {
                byte[] buffer = new byte[32 << 10];
                for (int n; (n = in.read(buffer)) > 0; ) out.write(buffer, 0, n);
                session.fsync(out);
            }
            int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0); // Android fills in the result.
            Intent intent = new Intent(RESULT).setPackage(app.getPackageName());
            session.commit(PendingIntent.getBroadcast(app, id, intent, flags).getIntentSender());
        }
    }

    @SuppressWarnings("deprecation")
    private void result(Intent intent) {
        int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            Intent ask = intent.getParcelableExtra(Intent.EXTRA_INTENT);
            try {
                app.startActivity(ask);
                finish("asked"); // The viewer can also leave that question unanswered, so the button works again.
            } catch (RuntimeException e) {
                finish("failed");
            }
        } else if (status == PackageInstaller.STATUS_FAILURE_ABORTED) finish("cancelled");
        else if (status == PackageInstaller.STATUS_FAILURE_CONFLICT || status == PackageInstaller.STATUS_FAILURE_INCOMPATIBLE) finish("key");
        else if (status != PackageInstaller.STATUS_SUCCESS) finish("failed");
    }

    private void finish(String state) {
        busy = false;
        say(state, 0);
    }

    private void say(String state, int percent) {
        try {
            app.send(new JSONObject().put("type", "update").put("state", state).put("percent", percent));
        } catch (JSONException impossible) {
            throw new AssertionError(impossible);
        }
    }
}
