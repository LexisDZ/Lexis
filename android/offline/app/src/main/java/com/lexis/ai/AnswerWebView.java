package com.lexis.ai;

import android.content.Context;
import android.text.InputType;
import android.util.AttributeSet;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputConnection;
import com.getcapacitor.CapacitorWebView;

/**
 * Keeps keyboards from giving the answer away. A field with autocomplete="off" asks for no suggestions, but Gboard
 * and others show them all the same; the one kind of field where they stay quiet is a visible password.
 */
public class AnswerWebView extends CapacitorWebView {
    public AnswerWebView(Context context, AttributeSet attrs) { super(context, attrs); }

    @Override
    public InputConnection onCreateInputConnection(EditorInfo info) {
        InputConnection connection = super.onCreateInputConnection(info);
        int type = info.inputType;
        if ((type & InputType.TYPE_MASK_CLASS) == InputType.TYPE_CLASS_TEXT && (type & InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS) != 0
            && (type & InputType.TYPE_MASK_VARIATION) == InputType.TYPE_TEXT_VARIATION_WEB_EDIT_TEXT) {
            info.inputType = (type & ~InputType.TYPE_MASK_VARIATION) | InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD;
        }
        return connection;
    }
}
