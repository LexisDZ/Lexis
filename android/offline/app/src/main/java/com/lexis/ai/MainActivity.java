package com.lexis.ai;

import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.core.splashscreen.SplashScreen;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private static final String ASK_PAGE = "(function(){try{return !!(window.lexisHandleBack&&window.lexisHandleBack())}catch(e){return false}})()";

    @Override
    public void onCreate(Bundle savedInstanceState) {
        SplashScreen.installSplashScreen(this);
        registerPlugin(LearningFilesPlugin.class);
        registerPlugin(ModelGatewayPlugin.class);
        registerPlugin(LearningAudioPlugin.class);
        registerPlugin(LearningReminderPlugin.class);
        super.onCreate(savedInstanceState);
        // The web router keeps its stack in history (pushState), which the WebView counts as
        // back entries. Without this the system back key finishes the activity from any screen.
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView webView = getBridge() == null ? null : getBridge().getWebView();
                if (webView == null) {
                    leave();
                    return;
                }
                // An open overlay (the lookup sheet) takes the key first, as a bottom sheet would.
                webView.evaluateJavascript(ASK_PAGE, consumed -> {
                    if ("true".equals(consumed)) return;
                    if (webView.canGoBack()) webView.goBack(); else leave();
                });
            }

            /** Today is the bottom of the stack: hand the key back to the system, which leaves the app. */
            private void leave() {
                setEnabled(false);
                getOnBackPressedDispatcher().onBackPressed();
                setEnabled(true);
            }
        });
    }
}
