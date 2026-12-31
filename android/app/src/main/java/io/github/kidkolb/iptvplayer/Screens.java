package io.github.kidkolb.iptvplayer;

import android.widget.FrameLayout;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

/** The screens that show video: one, or up to six beside each other. */
final class Screens {
    private final MainActivity app;
    private final FrameLayout root;
    private final Video.Listener listener;
    private final List<Video> all = new ArrayList<>();

    Screens(MainActivity app, FrameLayout root, Video.Listener listener) {
        this.app = app;
        this.root = root;
        this.listener = listener;
        at(0);
    }

    /** Made when first needed, and kept. */
    Video at(int number) {
        while (all.size() <= Math.min(number, 5)) all.add(new Video(app, root, listener));
        return all.get(Math.max(0, Math.min(number, 5)));
    }

    int count() { return all.size(); }

    /** Those that go quiet do so first, so that two never speak at once. */
    void arrange(JSONArray places) {
        for (boolean loud : new boolean[] {false, true}) {
            for (int i = 0; i < places.length(); i++) {
                JSONObject p = places.optJSONObject(i);
                if (p != null && p.optBoolean("loud") == loud) at(p.optInt("screen")).place(p);
            }
        }
    }

    boolean playing() {
        for (Video v : all) if (v.wantsToPlay()) return true;
        return false;
    }

    void stop() {
        for (Video v : all) v.stop();
    }
}
