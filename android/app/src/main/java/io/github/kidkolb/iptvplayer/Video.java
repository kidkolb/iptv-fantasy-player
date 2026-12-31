package io.github.kidkolb.iptvplayer;

import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.SurfaceView;
import android.view.View;
import android.widget.FrameLayout;
import androidx.annotation.OptIn;
import androidx.media3.common.AudioAttributes;
import androidx.media3.common.C;
import androidx.media3.common.Format;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MimeTypes;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.common.TrackSelectionOverride;
import androidx.media3.common.TrackSelectionParameters;
import androidx.media3.common.Tracks;
import androidx.media3.common.VideoSize;
import androidx.media3.common.text.CueGroup;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.datasource.DefaultDataSource;
import androidx.media3.datasource.HttpDataSource;
import androidx.media3.datasource.okhttp.OkHttpDataSource;
import androidx.media3.exoplayer.DefaultLoadControl;
import androidx.media3.exoplayer.DefaultRenderersFactory;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.extractor.DefaultExtractorsFactory;
import androidx.media3.extractor.ts.DefaultTsPayloadReaderFactory;
import androidx.media3.ui.DefaultTrackNameProvider;
import androidx.media3.ui.SubtitleView;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.TimeUnit;
import okhttp3.Call;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** One screen with the TV's own video player. Reports what happens; the pages decide when to try again. */
@OptIn(markerClass = UnstableApi.class)
final class Video {
    interface Listener { void event(JSONObject event); }

    private static final int REPORT_EVERY = 500;
    private final MainActivity app;
    private final Listener listener;
    private final SurfaceView surface;
    private final SubtitleView subtitles;
    /** Holds the picture and the subtitles over it. */
    private final FrameLayout frame;
    private final FrameLayout root;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final OkHttpClient client = new OkHttpClient.Builder()
            .connectTimeout(10, TimeUnit.SECONDS).readTimeout(20, TimeUnit.SECONDS).build();
    private ExoPlayer player;
    private Requests requests;
    private int id;
    /** Where on the TV, as parts of the whole: left, top, width, height. */
    private final double[] box = {0, 0, 1, 1};
    private VideoSize size = VideoSize.UNKNOWN;
    /** Only one screen has sound. The others do not even decode it. */
    private boolean loud = true;

    Video(MainActivity app, FrameLayout root, Listener listener) {
        this.app = app;
        this.root = root;
        this.listener = listener;
        surface = new SurfaceView(app);
        subtitles = new SubtitleView(app);
        subtitles.setUserDefaultStyle(); // As chosen in the TV's own settings.
        subtitles.setUserDefaultTextSize();
        frame = new FrameLayout(app);
        frame.addView(surface, new FrameLayout.LayoutParams(-1, -1, Gravity.CENTER));
        frame.addView(subtitles, new FrameLayout.LayoutParams(-1, -1));
        frame.setVisibility(View.GONE);
        root.addView(frame, 0, new FrameLayout.LayoutParams(-1, -1, Gravity.TOP | Gravity.LEFT)); // Below the pages.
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
        size = VideoSize.UNKNOWN;
        place(r);
        int of = Math.max(1, r.optInt("of", 1)); // How many screens share the memory.
        boolean live = r.optBoolean("live");
        int start = r.optInt("startBuffer", 2_000);
        int again = r.optInt("rebuffer", 5_000);
        DefaultLoadControl load = new DefaultLoadControl.Builder()
                .setBufferDurationsMs(Math.max(of > 1 ? 15_000 : 30_000, again), of > 1 ? 30_000 : 60_000, start, again)
                .setTargetBufferBytes(of > 1 ? Math.max(14, 72 / of) << 20 : 64 << 20) // TVs have little memory; this is still over 20 s of good HD.
                .build();
        requests = new Requests(client);
        OkHttpDataSource.Factory http = new OkHttpDataSource.Factory(requests).setUserAgent("iptv-player/0.1");
        DefaultExtractorsFactory formats = new DefaultExtractorsFactory()
                .setConstantBitrateSeekingEnabled(true)
                .setTsExtractorFlags(DefaultTsPayloadReaderFactory.FLAG_ALLOW_NON_IDR_KEYFRAMES | DefaultTsPayloadReaderFactory.FLAG_DETECT_ACCESS_UNITS);
        player = new ExoPlayer.Builder(app, new DefaultRenderersFactory(app).setEnableDecoderFallback(true))
                .setLoadControl(load)
                .setMediaSourceFactory(new DefaultMediaSourceFactory(new DefaultDataSource.Factory(app, http), formats))
                .build();
        // Where the provider offers several sizes, a small screen gets a small one.
        if (of > 1) player.setTrackSelectionParameters(player.getTrackSelectionParameters().buildUpon()
                .setMaxVideoSize(of > 3 ? 960 : 1280, of > 3 ? 540 : 720).build());
        sound();
        // What was chosen for the last movie is chosen for this one too, where it has it. Otherwise no subtitles.
        TrackSelectionParameters.Builder wanted = player.getTrackSelectionParameters().buildUpon()
                .setIgnoredTextSelectionFlags(C.SELECTION_FLAG_DEFAULT);
        if (!r.optString("audio").isEmpty()) wanted.setPreferredAudioLanguage(r.optString("audio"));
        if (!r.optString("text").isEmpty()) wanted.setPreferredTextLanguage(r.optString("text"));
        player.setTrackSelectionParameters(wanted.build());
        player.addListener(new Player.Listener() {
            @Override public void onPlaybackStateChanged(int state) { report(null); }
            @Override public void onIsPlayingChanged(boolean playing) { app.keepAwake(); }
            @Override public void onPlayWhenReadyChanged(boolean ready, int reason) { report(null); }
            @Override public void onVideoSizeChanged(VideoSize now) { size = now; fit(); }
            @Override public void onPlayerError(PlaybackException e) { report(e); }

            @Override
            public void onTracksChanged(Tracks tracks) {
                // Otherwise a picture this TV cannot decode would leave sound over a black screen.
                if (tracks.containsType(C.TRACK_TYPE_VIDEO) && !tracks.isTypeSupported(C.TRACK_TYPE_VIDEO, true)) emit("error", "unsupported", 0);
                else tellTracks(tracks);
            }

            @Override public void onCues(CueGroup now) { subtitles.setCues(now.cues); }
        });
        player.setVideoSurfaceView(surface);
        MediaItem.Builder item = new MediaItem.Builder().setUri(uriOf(r.optString("url")));
        if (r.optString("type").equals("hls")) item.setMimeType(MimeTypes.APPLICATION_M3U8);
        if (live) player.setMediaItem(item.build());
        else player.setMediaItem(item.build(), r.optLong("start"));
        player.setPlayWhenReady(true);
        player.prepare();
        app.keepAwake();
        main.postDelayed(tick, REPORT_EVERY);
    }

    /** A movie kept on the TV, or an address. */
    private Uri uriOf(String url) {
        return url.startsWith("download:") ? Uri.fromFile(app.downloads().file(url.substring(9))) : Uri.parse(url);
    }

    private final Runnable tick = new Runnable() {
        @Override
        public void run() {
            if (player == null) return;
            report(null);
            main.postDelayed(this, REPORT_EVERY);
        }
    };

    /** Moves the screen, hides it, or gives it the sound. */
    void place(JSONObject r) {
        double w = r.optDouble("w", 1);
        box[0] = r.optDouble("x", 0);
        box[1] = r.optDouble("y", 0);
        box[2] = w;
        box[3] = r.optDouble("h", 1);
        frame.setVisibility(w > 0 ? View.VISIBLE : View.INVISIBLE);
        if (w > 0) fit();
        boolean now = r.optBoolean("loud", true);
        if (now == loud) return;
        loud = now;
        if (player != null) sound();
    }

    boolean loud() { return loud; }

    private void sound() {
        player.setAudioAttributes(new AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_MOVIE).build(), loud);
        player.setTrackSelectionParameters(player.getTrackSelectionParameters().buildUpon().setTrackTypeDisabled(C.TRACK_TYPE_AUDIO, !loud).build());
    }

    boolean wantsToPlay() {
        return player != null && player.getPlayWhenReady() && player.getPlaybackState() != Player.STATE_ENDED;
    }

    void stop() {
        main.removeCallbacks(tick);
        if (player == null) return;
        ExoPlayer old = player;
        player = null; // First, so the last events of the old stream go nowhere.
        old.release();
        requests.end();
        subtitles.setCues(null);
        frame.setVisibility(View.GONE);
        app.keepAwake();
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

    /** Tells the pages which languages there are to choose from. */
    private void tellTracks(Tracks tracks) {
        try {
            DefaultTrackNameProvider names = new DefaultTrackNameProvider(app.getResources());
            JSONArray audio = new JSONArray();
            JSONArray text = new JSONArray();
            for (int g = 0; g < tracks.getGroups().size(); g++) {
                Tracks.Group group = tracks.getGroups().get(g);
                JSONArray to = group.getType() == C.TRACK_TYPE_AUDIO ? audio : group.getType() == C.TRACK_TYPE_TEXT ? text : null;
                if (to == null) continue;
                // Several in one group are the same words in another quality.
                for (int i = 0; i < group.length; i++) {
                    if (!group.isTrackSupported(i)) continue;
                    Format f = group.getTrackFormat(i);
                    to.put(new JSONObject().put("key", g).put("name", names.getTrackName(f)).putOpt("language", f.language).put("on", group.isSelected()));
                    break;
                }
            }
            listener.event(new JSONObject().put("type", "tracks").put("id", id).put("audio", audio).put("text", text));
        } catch (JSONException impossible) {
            throw new AssertionError(impossible);
        }
    }

    /** Chooses a language from the last list sent. A key below zero is none. */
    void choose(boolean text, int key) {
        if (player == null) return;
        int type = text ? C.TRACK_TYPE_TEXT : C.TRACK_TYPE_AUDIO;
        TrackSelectionParameters.Builder b = player.getTrackSelectionParameters().buildUpon().clearOverridesOfType(type).setTrackTypeDisabled(type, key < 0);
        List<Tracks.Group> groups = player.getCurrentTracks().getGroups();
        if (key >= 0 && key < groups.size() && groups.get(key).getType() == type) b.setOverrideForType(new TrackSelectionOverride(groups.get(key).getMediaTrackGroup(), 0));
        player.setTrackSelectionParameters(b.build());
    }

    /** Keeps the picture's shape. */
    private void fit() {
        int w = (int) Math.round(root.getWidth() * box[2]);
        int h = (int) Math.round(root.getHeight() * box[3]);
        if (w == 0 || h == 0) return;
        FrameLayout.LayoutParams f = (FrameLayout.LayoutParams) frame.getLayoutParams();
        f.width = w;
        f.height = h;
        f.leftMargin = (int) Math.round(root.getWidth() * box[0]);
        f.topMargin = (int) Math.round(root.getHeight() * box[1]);
        frame.setLayoutParams(f);
        float shape = size.width == 0 || size.height == 0 ? 16f / 9 : size.width * size.pixelWidthHeightRatio / size.height;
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
