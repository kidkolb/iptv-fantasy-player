package io.github.kidkolb.iptvplayer;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.KeyEvent;
import android.view.WindowManager;
import android.view.inputmethod.InputMethodManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import org.json.JSONObject;

/** The app's one screen: video at the back, the app's pages see-through on top of it. */
public final class MainActivity extends Activity {
    /** Reserved by Google for pages inside an app. Every request to it is answered by Local. */
    static final String HOST = "appassets.androidplatform.net";

    private FrameLayout root;
    private WebView web;
    private Screens screens;
    private Updater updater;
    private EspnWindow espn;
    private TextBox typing;
    private boolean slept;
    private Downloads downloads;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        root = new FrameLayout(this);
        setContentView(root);
        screens = new Screens(this, root, this::send);
        updater = new Updater(this);
        downloads = new Downloads(this);
        openPages();
    }

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    private void openPages() {
        WebView.setWebContentsDebuggingEnabled(BuildConfig.WEB_DEBUG);
        web = new WebView(this);
        web.setBackgroundColor(Color.TRANSPARENT);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true); // Only the app's own pages are ever loaded here.
        s.setDomStorageEnabled(true);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setTextZoom(100);
        s.setMediaPlaybackRequiresUserGesture(false); // For the clips of big plays, which have no sound.
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        Local local = new Local(this);
        web.addJavascriptInterface(new Bridge(this, new Vault(this)), "Tv");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return local.answer(request);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !HOST.equals(request.getUrl().getHost());
            }

            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                screens.stop(); // The TV ran short of memory. Start the pages again.
                root.removeView(view);
                view.destroy();
                openPages();
                return true;
            }
        });
        root.addView(web, screens.count(), new FrameLayout.LayoutParams(-1, -1));
        web.requestFocus();
        web.loadUrl("https://" + HOST + "/");
    }

    Screens screens() {
        return screens;
    }

    Downloads downloads() {
        return downloads;
    }

    Updater updater() {
        return updater;
    }

    /** Hands an event to the pages. The argument is always JSON. */
    void send(JSONObject event) {
        if (web != null) web.evaluateJavascript("window.tvEvent&&tvEvent(" + event + ")", null);
    }

    private void send(String type, String key) {
        try {
            send(new JSONObject().put("type", type).putOpt("key", key));
        } catch (org.json.JSONException impossible) {
            throw new AssertionError(impossible);
        }
    }

    private void press(String key, boolean repeat) {
        try {
            send(new JSONObject().put("type", "key").put("key", key).put("repeat", repeat));
        } catch (org.json.JSONException impossible) {
            throw new AssertionError(impossible);
        }
    }

    void type(JSONObject request) {
        if (typing != null || isFinishing()) return;
        typing = new TextBox(this, request, (text) -> {
            typing = null;
            web.requestFocus();
            // The page has a text box selected, so the system may hand the keyboard over to it.
            for (int ms : new int[] {150, 600}) root.postDelayed(() -> {
                if (typing == null) getSystemService(InputMethodManager.class).hideSoftInputFromWindow(root.getWindowToken(), 0);
            }, ms);
            try {
                send(new JSONObject().put("type", "text").put("value", text));
            } catch (org.json.JSONException impossible) {
                throw new AssertionError(impossible);
            }
        });
    }

    void openEspn() {
        if (espn == null) espn = new EspnWindow(this, root, () -> {
            espn = null;
            web.requestFocus();
        });
    }

    private static String nameOf(int code) {
        switch (code) {
            case KeyEvent.KEYCODE_DPAD_UP: return "up";
            case KeyEvent.KEYCODE_DPAD_DOWN: return "down";
            case KeyEvent.KEYCODE_DPAD_LEFT: return "left";
            case KeyEvent.KEYCODE_DPAD_RIGHT: return "right";
            case KeyEvent.KEYCODE_DPAD_CENTER: return "ok";
            case KeyEvent.KEYCODE_BACK: return "back";
            case KeyEvent.KEYCODE_MENU: return "menu";
            case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE: return "playpause";
            case KeyEvent.KEYCODE_MEDIA_PLAY: return "play";
            case KeyEvent.KEYCODE_MEDIA_PAUSE: return "pause";
            case KeyEvent.KEYCODE_MEDIA_REWIND: return "rewind";
            case KeyEvent.KEYCODE_MEDIA_FAST_FORWARD: return "forward";
            case KeyEvent.KEYCODE_CHANNEL_UP: return "channelup";
            case KeyEvent.KEYCODE_CHANNEL_DOWN: return "channeldown";
            default: return null;
        }
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        if (espn != null) return espn.key(event) || super.dispatchKeyEvent(event);
        String key = nameOf(event.getKeyCode());
        if (key == null) return super.dispatchKeyEvent(event);
        if (key.equals("ok")) {
            onOk(event);
            return true;
        }
        boolean arrow = key.equals("up") || key.equals("down") || key.equals("left") || key.equals("right");
        if (event.getAction() == KeyEvent.ACTION_DOWN && (arrow || event.getRepeatCount() == 0)) press(key, event.getRepeatCount() > 0);
        return true;
    }

    private boolean okDown, okHeld;

    /** A press counts when let go. Held for half a second it is the menu button instead, which few remotes have. */
    private void onOk(KeyEvent event) {
        if (event.getAction() == KeyEvent.ACTION_DOWN) {
            if (event.getRepeatCount() == 0) {
                okDown = true;
                okHeld = false;
            } else if (okDown && !okHeld && (event.isLongPress() || event.getEventTime() - event.getDownTime() >= 500)) {
                okHeld = true;
                press("menu", false);
            }
        } else if (event.getAction() == KeyEvent.ACTION_UP) {
            if (okDown && !okHeld && !event.isCanceled()) press("ok", false);
            okDown = false;
        }
    }

    void keepAwake() {
        if (screens != null && screens.playing()) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }

    @Override
    protected void onStop() {
        super.onStop();
        // Let go of the stream: it holds one of the subscription's connections.
        slept = true;
        screens.stop();
        send("sleep", null);
        web.onPause();
    }

    @Override
    protected void onStart() {
        super.onStart();
        if (!slept) return;
        slept = false;
        web.onResume();
        send("wake", null);
    }

    @Override
    protected void onDestroy() {
        screens.stop();
        updater.close();
        if (typing != null) typing.close();
        if (espn != null) espn.close();
        web.destroy();
        super.onDestroy();
    }
}
