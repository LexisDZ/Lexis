package com.lexis.ai;

import android.content.Intent;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Text another app shares, or that was selected there. Kept until the page asks for it, once. */
@CapacitorPlugin(name = "SharedText")
public class SharedTextPlugin extends Plugin {
    private static final int LIMIT = 50000;
    private static String waiting = "";

    /** Returns whether the intent carried text. */
    static synchronized boolean receive(Intent intent) {
        if (intent == null || intent.getAction() == null) return false;
        CharSequence text = null;
        if (Intent.ACTION_SEND.equals(intent.getAction())) {
            text = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
            String title = intent.getStringExtra(Intent.EXTRA_SUBJECT);
            if (text != null && title != null && !title.isEmpty() && !text.toString().startsWith(title)) text = title + "\n" + text;
        } else if (Intent.ACTION_PROCESS_TEXT.equals(intent.getAction())) text = intent.getCharSequenceExtra(Intent.EXTRA_PROCESS_TEXT);
        if (text == null || text.toString().trim().isEmpty()) return false;
        waiting = text.toString().substring(0, Math.min(LIMIT, text.length()));
        // An activity made again after a rotation gets the same intent; it was read already.
        intent.setAction(Intent.ACTION_MAIN);
        return true;
    }

    private static synchronized String take() { String text = waiting; waiting = ""; return text; }

    @PluginMethod public void take(PluginCall call) {
        JSObject result = new JSObject(); result.put("text", take()); call.resolve(result);
    }

    @Override protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        if (receive(intent)) getBridge().triggerWindowJSEvent("lexis-shared");
    }
}
