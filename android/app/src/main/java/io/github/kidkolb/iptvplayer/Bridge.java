package io.github.kidkolb.iptvplayer;

import android.webkit.JavascriptInterface;
import org.json.JSONArray;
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
        app.runOnUiThread(() -> app.screens().at(r.optInt("screen")).play(r));
    }

    @JavascriptInterface
    public void arrange(String places) throws JSONException {
        JSONArray all = new JSONArray(places);
        app.runOnUiThread(() -> app.screens().arrange(all));
    }

    @JavascriptInterface
    public void type(String request) throws JSONException {
        JSONObject r = new JSONObject(request);
        app.runOnUiThread(() -> app.type(r));
    }

    @JavascriptInterface public String version() { return BuildConfig.VERSION_NAME; }
    @JavascriptInterface public void update(String version) { app.runOnUiThread(() -> app.updater().start(version)); }
    @JavascriptInterface public void stop(int screen) { app.runOnUiThread(() -> app.screens().at(screen).stop()); }
    @JavascriptInterface public void pause(boolean paused) { app.runOnUiThread(() -> app.screens().at(0).pause(paused)); }
    @JavascriptInterface public void choose(boolean text, int key) { app.runOnUiThread(() -> app.screens().at(0).choose(text, key)); }
    @JavascriptInterface public void seek(double ms) { app.runOnUiThread(() -> app.screens().at(0).seek((long) ms)); }
    @JavascriptInterface public void speed(int screen, double rate) { app.runOnUiThread(() -> app.screens().at(screen).speed((float) rate)); }
    @JavascriptInterface public void espn() { app.runOnUiThread(app::openEspn); }
    @JavascriptInterface public String espnFound() { return EspnWindow.found(); }
    @JavascriptInterface public void getFile(String request) throws JSONException { app.downloads().get(new JSONObject(request)); }
    @JavascriptInterface public void stopFile() { app.downloads().stop(); }
    @JavascriptInterface public void dropFile(String file) { app.downloads().drop(file); }
    @JavascriptInterface public void exit() { app.runOnUiThread(app::finish); }
}
