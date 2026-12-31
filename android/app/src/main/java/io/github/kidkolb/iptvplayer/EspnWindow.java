package io.github.kidkolb.iptvplayer;

import android.annotation.SuppressLint;
import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.net.Uri;
import android.os.SystemClock;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.webkit.CookieManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.view.inputmethod.InputMethodManager;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * ESPN's own site over the app, with a pointer moved by the remote. The visitor signs in with ESPN
 * directly: this app never sees the password, and the page has no access to the app.
 */
final class EspnWindow {
    private static final String START = "https://www.espn.com/fantasy/football/";
    private static volatile String seen;

    private final FrameLayout root;
    private final LinearLayout frame;
    private final WebView web;
    private final Pointer pointer;
    private final Runnable closed;

    @SuppressLint("SetJavaScriptEnabled")
    EspnWindow(Context context, FrameLayout root, Runnable closed) {
        this.root = root;
        this.closed = closed;
        frame = new LinearLayout(context);
        frame.setOrientation(LinearLayout.VERTICAL);
        web = new WebView(context);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMediaPlaybackRequiresUserGesture(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, true); // ESPN signs in through Disney.
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return request.isForMainFrame() && !allowed(request.getUrl());
            }

            @Override
            public void doUpdateVisitedHistory(WebView view, String url, boolean reload) {
                notice(Uri.parse(url));
            }
        });
        pointer = new Pointer(context);
        FrameLayout page = new FrameLayout(context);
        page.addView(web, new FrameLayout.LayoutParams(-1, -1));
        page.addView(pointer, new FrameLayout.LayoutParams(-1, -1));
        frame.addView(page, new LinearLayout.LayoutParams(-1, 0, 1));
        TextView help = new TextView(context);
        help.setText("Sign in and open your league. Arrows move the pointer, OK clicks, Back goes back. Hold Back to close.");
        help.setTextColor(Color.WHITE);
        help.setBackgroundColor(0xE60D1228);
        int pad = Math.round(8 * context.getResources().getDisplayMetrics().density);
        help.setPadding(2 * pad, pad, 2 * pad, pad);
        frame.addView(help, new LinearLayout.LayoutParams(-1, -2)); // Below the page, not over its buttons.
        root.addView(frame, new FrameLayout.LayoutParams(-1, -1));
        web.requestFocus();
        web.loadUrl(START);
    }

    private static boolean allowed(Uri uri) {
        String host = uri.getHost();
        return "https".equals(uri.getScheme()) && host != null && host.matches("(.*\\.)?(espn\\.com|go\\.com|espncdn\\.com|disney\\.com)");
    }

    /** ESPN puts the league, and on a team's page the team, in the address. */
    private void notice(Uri uri) {
        if (!"fantasy.espn.com".equals(uri.getHost())) return;
        String league = uri.getQueryParameter("leagueId");
        String team = uri.getQueryParameter("teamId");
        if (league == null || !league.matches("\\d{1,15}")) return;
        try {
            seen = new JSONObject().put("leagueId", league)
                    .put("teamId", team != null && team.matches("\\d{1,4}") ? team : JSONObject.NULL).toString();
        } catch (JSONException impossible) {
            throw new AssertionError(impossible);
        }
        CookieManager.getInstance().flush();
        if (member() != null) web.postDelayed(this::close, 1_500); // Signed in and in the league: done here.
    }

    /** The visitor's ESPN id, which tells their team from the others. */
    private static String member() {
        String cookies = CookieManager.getInstance().getCookie("https://fantasy.espn.com/");
        if (cookies == null) return null;
        for (String c : cookies.split("; ")) if (c.startsWith("SWID=") && c.contains("-")) return Uri.decode(c.substring(5));
        return null;
    }

    static String found() {
        String s = seen;
        if (s == null) return "";
        try {
            String member = member();
            return new JSONObject(s).put("member", member == null ? JSONObject.NULL : member).toString();
        } catch (JSONException impossible) {
            throw new AssertionError(impossible);
        }
    }

    void close() {
        if (frame.getParent() == null) return;
        root.removeView(frame);
        web.destroy();
        closed.run();
    }

    private boolean backHeld;

    boolean key(KeyEvent e) {
        boolean down = e.getAction() == KeyEvent.ACTION_DOWN;
        switch (e.getKeyCode()) {
            case KeyEvent.KEYCODE_DPAD_UP: if (down) pointer.move(0, -1, e.getRepeatCount()); return true;
            case KeyEvent.KEYCODE_DPAD_DOWN: if (down) pointer.move(0, 1, e.getRepeatCount()); return true;
            case KeyEvent.KEYCODE_DPAD_LEFT: if (down) pointer.move(-1, 0, e.getRepeatCount()); return true;
            case KeyEvent.KEYCODE_DPAD_RIGHT: if (down) pointer.move(1, 0, e.getRepeatCount()); return true;
            case KeyEvent.KEYCODE_DPAD_CENTER:
            case KeyEvent.KEYCODE_ENTER:
            case KeyEvent.KEYCODE_NUMPAD_ENTER: if (down && e.getRepeatCount() == 0) pointer.click(); return true;
            case KeyEvent.KEYCODE_BACK:
                if (down) {
                    if (e.getRepeatCount() == 0) backHeld = false;
                    else if (e.isLongPress() || e.getRepeatCount() > 10) backHeld = true;
                    return true;
                }
                if (backHeld || !web.canGoBack()) close(); else web.goBack();
                return true;
            default: return false;
        }
    }

    /** Some keyboards do not come up, or close at once, for a box in a web page: ask again. */
    private void keyboard() {
        if (frame.getParent() != null && web.onCheckIsTextEditor()) web.getContext().getSystemService(InputMethodManager.class).showSoftInput(web, 0);
    }

    /** Drawn over the page. It reaches every corner; pushed against the top or bottom, the page scrolls. */
    private final class Pointer extends View {
        private final Paint fill = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final Paint line = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final float unit = getResources().getDisplayMetrics().density;
        private float x = -1;
        private float y;

        Pointer(Context context) {
            super(context);
            fill.setColor(0xCCF4B13D);
            line.setColor(Color.BLACK);
            line.setStyle(Paint.Style.STROKE);
            line.setStrokeWidth(2 * unit);
        }

        @Override
        protected void onSizeChanged(int w, int h, int oldW, int oldH) {
            if (x < 0) { x = w / 2f; y = h / 2f; }
            x = Math.min(x, w);
            y = Math.min(y, h);
        }

        @Override
        protected void onDraw(Canvas canvas) {
            canvas.drawCircle(x, y, 9 * unit, fill);
            canvas.drawCircle(x, y, 9 * unit, line);
        }

        void move(int dx, int dy, int held) {
            float step = Math.min(8 + held * 2, 30) * unit;
            float edge = 2 * unit;
            x = Math.max(edge, Math.min(getWidth() - edge, x + dx * step));
            float to = y + dy * step;
            if (to < edge || to > getHeight() - edge) scroll(dy * step * 3);
            y = Math.max(edge, Math.min(getHeight() - edge, to));
            invalidate();
        }

        /** As a wheel turn, so whatever is under the pointer scrolls, not only the whole page. */
        private void scroll(float by) {
            MotionEvent.PointerProperties[] p = {new MotionEvent.PointerProperties()};
            p[0].toolType = MotionEvent.TOOL_TYPE_MOUSE;
            MotionEvent.PointerCoords[] c = {new MotionEvent.PointerCoords()};
            c[0].x = x;
            c[0].y = y;
            c[0].setAxisValue(MotionEvent.AXIS_VSCROLL, -by / (48 * unit));
            long now = SystemClock.uptimeMillis();
            MotionEvent e = MotionEvent.obtain(now, now, MotionEvent.ACTION_SCROLL, 1, p, c, 0, 0, 1, 1, 0, 0, android.view.InputDevice.SOURCE_MOUSE, 0);
            web.dispatchGenericMotionEvent(e);
            e.recycle();
        }

        void click() {
            long now = SystemClock.uptimeMillis();
            touch(now, now, MotionEvent.ACTION_DOWN);
            postDelayed(() -> { if (frame.getParent() != null) touch(now, SystemClock.uptimeMillis(), MotionEvent.ACTION_UP); }, 60);
            postDelayed(EspnWindow.this::keyboard, 700);
            postDelayed(EspnWindow.this::keyboard, 1_500);
        }

        private void touch(long from, long at, int action) {
            MotionEvent.PointerProperties[] p = {new MotionEvent.PointerProperties()};
            p[0].toolType = MotionEvent.TOOL_TYPE_FINGER;
            MotionEvent.PointerCoords[] c = {new MotionEvent.PointerCoords()};
            c[0].x = x;
            c[0].y = y;
            c[0].pressure = 1;
            c[0].size = 1;
            // As wide as a finger, so that a near miss still presses the button beside it.
            c[0].touchMajor = c[0].touchMinor = c[0].toolMajor = c[0].toolMinor = 30 * unit;
            MotionEvent e = MotionEvent.obtain(from, at, action, 1, p, c, 0, 0, 1, 1, 0, 0, android.view.InputDevice.SOURCE_TOUCHSCREEN, 0);
            web.dispatchTouchEvent(e);
            e.recycle();
        }
    }
}
