package com.lexis.ai;

import android.content.res.Configuration;
import android.os.Build;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import androidx.core.content.ContextCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Makes the status and gesture bars follow the theme chosen in the app, which may differ from the system's.
 * WebViews before 140 cannot draw under the bars, so Capacitor pads the window there and its own colour shows.
 */
@CapacitorPlugin(name = "SystemLook")
public class SystemLookPlugin extends Plugin {
    private Boolean dark;

    @PluginMethod
    public void apply(PluginCall call) {
        dark = call.getBoolean("dark", false);
        render();
        call.resolve();
    }

    @PluginMethod
    public void keepOn(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        getActivity().runOnUiThread(() -> {
            Window window = getActivity().getWindow();
            if (on) window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            call.resolve();
        });
    }

    @PluginMethod
    public void widget(PluginCall call) {
        LearningWidget.remember(getContext(), call.getString("day", ""), call.getInt("minutes", 0), call.getString("title", ""));
        call.resolve();
    }

    @PluginMethod
    public void icon(PluginCall call) {
        if (LauncherIcon.want(getContext(), call.getString("name", ""))) call.resolve(); else call.reject("没有这个图标。");
    }

    @PluginMethod
    public void pin(PluginCall call) {
        String picture = call.getString("picture", "");
        if (picture.isEmpty() || picture.length() > 3000000) { call.reject("这张图片用不了，换一张试试。"); return; }
        JSObject answer = new JSObject();
        try { answer.put("asked", LauncherIcon.pin(getContext(), picture)); } catch (IllegalArgumentException | IllegalStateException wrong) { call.reject("这张图片用不了，换一张试试。"); return; }
        call.resolve(answer);
    }

    /** Capacitor resets the bars to the system theme here, so the app's choice is put back after it. */
    @Override
    protected void handleOnConfigurationChanged(Configuration newConfig) {
        super.handleOnConfigurationChanged(newConfig);
        if (dark != null) render();
    }

    private void render() {
        Window window = getActivity().getWindow();
        View decor = window.getDecorView();
        decor.post(() -> {
            WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(window, decor);
            bars.setAppearanceLightStatusBars(!dark);
            bars.setAppearanceLightNavigationBars(!dark);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) window.setNavigationBarContrastEnforced(false);
            decor.setBackgroundColor(ContextCompat.getColor(getContext(), dark ? R.color.page_dark : R.color.page_light));
        });
    }
}
