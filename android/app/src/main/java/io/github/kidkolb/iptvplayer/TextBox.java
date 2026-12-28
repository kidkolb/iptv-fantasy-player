package io.github.kidkolb.iptvplayer;

import android.app.Activity;
import android.app.Dialog;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.text.InputFilter;
import android.text.InputType;
import android.view.Gravity;
import android.view.Window;
import android.view.WindowManager.LayoutParams;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputMethodManager;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;
import org.json.JSONObject;

/**
 * Typing happens here and not in the page: a web view opens and closes the keyboard as it sees fit, and on
 * some TVs that closed it at once. This is a window of its own, so the page cannot reach its keyboard.
 */
final class TextBox {
    interface Listener { void typed(String text); }

    private final Dialog dialog;

    TextBox(Activity app, JSONObject r, Listener done) {
        float unit = app.getResources().getDisplayMetrics().density;
        int pad = Math.round(16 * unit);
        LinearLayout box = new LinearLayout(app);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(pad, pad, pad, pad);
        box.setBackgroundColor(0xFF141B3C);

        TextView label = new TextView(app);
        label.setText(r.optString("label"));
        label.setTextColor(Color.WHITE);
        label.setTextSize(16);
        box.addView(label);

        EditText edit = new EditText(app);
        edit.setId(android.R.id.edit);
        edit.setTextColor(Color.WHITE);
        edit.setTextSize(20);
        edit.setSingleLine(true);
        edit.setInputType(typeOf(r.optString("kind")));
        int max = r.optInt("max");
        if (max > 0) edit.setFilters(new InputFilter[] {new InputFilter.LengthFilter(max)});
        edit.setImeOptions(EditorInfo.IME_ACTION_DONE | EditorInfo.IME_FLAG_NO_FULLSCREEN | EditorInfo.IME_FLAG_NO_EXTRACT_UI);
        edit.setText(r.optString("value"));
        edit.setSelection(edit.length());
        box.addView(edit, new LinearLayout.LayoutParams(-1, -2));

        Button ok = new Button(app);
        ok.setText("Done");
        box.addView(ok, new LinearLayout.LayoutParams(-2, -2));

        InputMethodManager keyboard = app.getSystemService(InputMethodManager.class);
        dialog = new Dialog(app) {
            @Override
            public void dismiss() { // Otherwise the keyboard stays up over the page.
                keyboard.hideSoftInputFromWindow(edit.getWindowToken(), 0);
                super.dismiss();
            }
        };
        dialog.requestWindowFeature(Window.FEATURE_NO_TITLE);
        dialog.setContentView(box);
        Window w = dialog.getWindow();
        w.setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));
        w.setLayout(Math.round(app.getResources().getDisplayMetrics().widthPixels * 0.6f), -2);
        w.setGravity(Gravity.TOP | Gravity.CENTER_HORIZONTAL); // Clear of the keyboard.
        w.setSoftInputMode(LayoutParams.SOFT_INPUT_STATE_ALWAYS_VISIBLE | LayoutParams.SOFT_INPUT_ADJUST_NOTHING);

        ok.setOnClickListener((v) -> dialog.dismiss());
        edit.setOnEditorActionListener((v, action, event) -> { dialog.dismiss(); return true; });
        // Back keeps what was typed too: losing it would mean picking every letter again.
        dialog.setOnDismissListener((d) -> done.typed(edit.getText().toString()));
        dialog.show();
        edit.requestFocus();
        edit.postDelayed(() -> { // Some keyboards ignore the window's own request.
            if (dialog.isShowing()) keyboard.showSoftInput(edit, 0);
        }, 200);
    }

    void close() {
        dialog.dismiss();
    }

    private static int typeOf(String kind) {
        switch (kind) {
            case "number": return InputType.TYPE_CLASS_NUMBER;
            case "url": return InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI;
            case "password": return InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD;
            case "exact": return InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS;
            default: return InputType.TYPE_CLASS_TEXT;
        }
    }
}
