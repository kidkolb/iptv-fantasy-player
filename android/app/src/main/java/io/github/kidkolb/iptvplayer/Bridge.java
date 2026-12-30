package io.github.kidkolb.iptvplayer;

import android.webkit.JavascriptInterface;
import org.json.JSONException;
import org.json.JSONObject;

/** What the app's own pages may ask of the TV. See web/src/tv/native.ts. */
final class Bridge {
    private final MainActivity app;
    private final Vault vault;

    Bridge(MainActivity app, Vault vault) {
        this.app = app;
        this.vault = vault;
    }

    @JavascriptInterface public String load() { return vault.load(); }
    @JavascriptInterface public void save(String data) { vault.save(data); }

    @JavascriptInterface
    public void play(String request) throws JSONException {
        JSONObject r = new JSONObject(request);
        app.runOnUiThread(() -> app.video().play(r));
    }

    @JavascriptInterface
    public void type(String request) throws JSONException {
        JSONObject r = new JSONObject(request);
        app.runOnUiThread(() -> app.type(r));
    }

    @JavascriptInterface public String version() { return BuildConfig.VERSION_NAME; }
    @JavascriptInterface public void update(String version) { app.runOnUiThread(() -> app.updater().start(version)); }
    @JavascriptInterface public void stop() { app.runOnUiThread(() -> app.video().stop()); }
    @JavascriptInterface public void pause(boolean paused) { app.runOnUiThread(() -> app.video().pause(paused)); }
    @JavascriptInterface public void seek(double ms) { app.runOnUiThread(() -> app.video().seek((long) ms)); }
    @JavascriptInterface public void speed(double rate) { app.runOnUiThread(() -> app.video().speed((float) rate)); }
    @JavascriptInterface public void espn() { app.runOnUiThread(app::openEspn); }
    @JavascriptInterface public String espnFound() { return EspnWindow.found(); }
    @JavascriptInterface public void exit() { app.runOnUiThread(app::finish); }
}
