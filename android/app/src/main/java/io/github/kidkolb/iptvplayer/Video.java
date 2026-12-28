package io.github.kidkolb.iptvplayer;

import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.SurfaceView;
import android.widget.FrameLayout;
import androidx.annotation.OptIn;
import androidx.media3.common.AudioAttributes;
import androidx.media3.common.C;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MimeTypes;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.common.Tracks;
import androidx.media3.common.VideoSize;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.datasource.HttpDataSource;
import androidx.media3.datasource.okhttp.OkHttpDataSource;
import androidx.media3.exoplayer.DefaultLoadControl;
import androidx.media3.exoplayer.DefaultRenderersFactory;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.extractor.DefaultExtractorsFactory;
import androidx.media3.extractor.ts.DefaultTsPayloadReaderFactory;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.TimeUnit;
import okhttp3.Call;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import org.json.JSONException;
import org.json.JSONObject;

/** The TV's own video player. Reports what happens; the pages decide when to try again. */
@OptIn(markerClass = UnstableApi.class)
final class Video {
    interface Listener { void event(JSONObject event); }

    private static final int REPORT_EVERY = 500;
    private final MainActivity app;
    private final Listener listener;
    private final SurfaceView surface;
    private final FrameLayout root;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final OkHttpClient client = new OkHttpClient.Builder()
            .connectTimeout(10, TimeUnit.SECONDS).readTimeout(20, TimeUnit.SECONDS).build();
    private ExoPlayer player;
    private Requests requests;
    private int id;

    Video(MainActivity app, FrameLayout root, Listener listener) {
        this.app = app;
        this.root = root;
        this.listener = listener;
        surface = new SurfaceView(app);
        root.addView(surface, new FrameLayout.LayoutParams(-1, -1, Gravity.CENTER));
    }

    /**
     * The requests of one stream. Releasing the player leaves a stalled request waiting for data until it
     * times out, and it holds one of the subscription's connections all that time, so they are cut here.
     */
    private static final class Requests implements Call.Factory {
        private final OkHttpClient client;
        private final List<Call> calls = new ArrayList<>();
        private boolean over;

        Requests(OkHttpClient client) { this.client = client; }

        @Override
        public synchronized Call newCall(Request request) {
            Call call = client.newCall(request);
            calls.removeIf(Call::isCanceled);
            if (calls.size() > 8) calls.remove(0); // Long finished: a stream has only a few at once.
            calls.add(call);
            if (over) call.cancel();
            return call;
        }

        synchronized void end() {
            over = true;
            for (Call call : calls) call.cancel();
            calls.clear();
        }
    }

    void play(JSONObject r) {
        stop();
        id = r.optInt("id");
        boolean live = r.optBoolean("live");
        int start = r.optInt("startBuffer", 2_000);
        int again = r.optInt("rebuffer", 5_000);
        DefaultLoadControl load = new DefaultLoadControl.Builder()
                .setBufferDurationsMs(Math.max(30_000, again), 60_000, start, again)
                .setTargetBufferBytes(64 << 20) // TVs have little memory; this is still over 20 s of good HD.
                .build();
        requests = new Requests(client);
        OkHttpDataSource.Factory http = new OkHttpDataSource.Factory(requests).setUserAgent("iptv-player/0.1");
        DefaultExtractorsFactory formats = new DefaultExtractorsFactory()
                .setConstantBitrateSeekingEnabled(true)
                .setTsExtractorFlags(DefaultTsPayloadReaderFactory.FLAG_ALLOW_NON_IDR_KEYFRAMES | DefaultTsPayloadReaderFactory.FLAG_DETECT_ACCESS_UNITS);
        player = new ExoPlayer.Builder(app, new DefaultRenderersFactory(app).setEnableDecoderFallback(true))
                .setLoadControl(load)
                .setMediaSourceFactory(new DefaultMediaSourceFactory(http, formats))
                .setAudioAttributes(new AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_MOVIE).build(), true)
                .build();
        player.addListener(new Player.Listener() {
            @Override public void onPlaybackStateChanged(int state) { report(null); }
            @Override public void onIsPlayingChanged(boolean playing) { app.keepAwake(playing || wantsToPlay()); }
            @Override public void onPlayWhenReadyChanged(boolean ready, int reason) { report(null); }
            @Override public void onVideoSizeChanged(VideoSize size) { fit(size); }
            @Override public void onPlayerError(PlaybackException e) { report(e); }

            @Override
            public void onTracksChanged(Tracks tracks) {
                // Otherwise a picture this TV cannot decode would leave sound over a black screen.
                if (tracks.containsType(C.TRACK_TYPE_VIDEO) && !tracks.isTypeSupported(C.TRACK_TYPE_VIDEO, true)) emit("error", "unsupported", 0);
            }
        });
        player.setVideoSurfaceView(surface);
        MediaItem.Builder item = new MediaItem.Builder().setUri(r.optString("url"));
        if (r.optString("type").equals("hls")) item.setMimeType(MimeTypes.APPLICATION_M3U8);
        if (live) player.setMediaItem(item.build());
        else player.setMediaItem(item.build(), r.optLong("start"));
        player.setPlayWhenReady(true);
        player.prepare();
        app.keepAwake(true);
        main.postDelayed(tick, REPORT_EVERY);
    }

    private final Runnable tick = new Runnable() {
        @Override
        public void run() {
            if (player == null) return;
            report(null);
            main.postDelayed(this, REPORT_EVERY);
        }
    };

    private boolean wantsToPlay() {
        return player != null && player.getPlayWhenReady() && player.getPlaybackState() != Player.STATE_ENDED;
    }

    void stop() {
        main.removeCallbacks(tick);
        if (player == null) return;
        ExoPlayer old = player;
        player = null; // First, so the last events of the old stream go nowhere.
        old.release();
        requests.end();
        app.keepAwake(false);
    }

    void pause(boolean paused) {
        if (player == null) return;
        if (!paused && player.getPlaybackState() == Player.STATE_ENDED) player.seekTo(0);
        player.setPlayWhenReady(!paused);
    }

    void seek(long ms) {
        if (player != null) player.seekTo(ms);
        report(null);
    }

    void speed(float rate) {
        if (player != null) player.setPlaybackSpeed(rate);
    }

    /** Keeps the picture's shape. */
    private void fit(VideoSize size) {
        if (size.width == 0 || size.height == 0) return;
        float shape = size.width * size.pixelWidthHeightRatio / size.height;
        int w = root.getWidth();
        int h = root.getHeight();
        FrameLayout.LayoutParams p = (FrameLayout.LayoutParams) surface.getLayoutParams();
        p.width = Math.min(w, Math.round(h * shape));
        p.height = Math.min(h, Math.round(w / shape));
        // A pixel or two of black at the edge is only rounding.
        if (w - p.width < w / 100) p.width = w;
        if (h - p.height < h / 100) p.height = h;
        surface.setLayoutParams(p);
    }

    private void report(PlaybackException error) {
        if (player == null) return;
        if (error == null) {
            int s = player.getPlaybackState();
            if (s == Player.STATE_IDLE) return; // Reported as an error, or not started.
            emit(s == Player.STATE_READY ? "ready" : s == Player.STATE_ENDED ? "ended" : "buffering", null, 0);
            return;
        }
        int status = 0;
        for (Throwable t = error; t != null; t = t.getCause()) {
            if (t instanceof HttpDataSource.InvalidResponseCodeException) status = ((HttpDataSource.InvalidResponseCodeException) t).responseCode;
        }
        int kind = error.errorCode / 1000;
        String code = status > 0 ? "http"
                : error.errorCode == PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_TIMEOUT ? "timeout"
                : kind == 3 ? "format" : kind == 4 ? "unsupported" : "network";
        emit("error", code, status);
    }

    private void emit(String state, String code, int status) {
        try {
            listener.event(new JSONObject().put("type", "player").put("id", id).put("state", state)
                    .put("playing", player.getPlayWhenReady())
                    .put("position", player.getCurrentPosition())
                    .put("duration", player.getDuration() == C.TIME_UNSET ? 0 : player.getDuration())
                    .put("ahead", player.getTotalBufferedDuration())
                    .putOpt("code", code).put("status", status));
        } catch (JSONException impossible) {
            throw new AssertionError(impossible);
        }
    }
}
