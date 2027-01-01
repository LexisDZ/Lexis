package com.lexis.ai;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.util.Base64;
import androidx.core.content.pm.ShortcutInfoCompat;
import androidx.core.content.pm.ShortcutManagerCompat;
import androidx.core.graphics.drawable.IconCompat;
import java.util.Arrays;
import java.util.List;

/**
 * The icon on the home screen. An app cannot repaint it, so the manifest has one entry per icon and this turns one on and
 * the others off. That happens when the app is left: while it is in front, some systems would close it.
 */
final class LauncherIcon {
    private static final String STORE = "launcher-icon", WANTED = "wanted";
    /** The first is the app's own. */
    static final List<String> NAMES = Arrays.asList("", "deepseek", "claude", "gpt", "grok", "qwen", "kimi", "glm", "gemini");

    private LauncherIcon() {}

    static boolean want(Context context, String name) {
        if (!NAMES.contains(name)) return false;
        store(context).edit().putString(WANTED, name).apply();
        return true;
    }

    static void putOn(Context context) {
        String wanted = store(context).getString(WANTED, null);
        if (wanted == null || !NAMES.contains(wanted)) return;
        PackageManager manager = context.getPackageManager();
        if (isOn(manager, context, wanted)) return;
        // The new one first, so that there is never a moment without any.
        turn(manager, context, wanted, true);
        for (String name : NAMES) if (!name.equals(wanted) && isOn(manager, context, name)) turn(manager, context, name, false);
    }

    /** A second icon with a picture of the learner's own. The launcher asks before it adds one. */
    static boolean pin(Context context, String picture) {
        if (!ShortcutManagerCompat.isRequestPinShortcutSupported(context)) return false;
        byte[] data = Base64.decode(picture, Base64.DEFAULT);
        Bitmap bitmap = BitmapFactory.decodeByteArray(data, 0, data.length);
        if (bitmap == null) return false;
        Intent open = new Intent(context, MainActivity.class).setAction(Intent.ACTION_MAIN).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        // Another id each time: one that is already on the home screen keeps its picture.
        ShortcutInfoCompat shortcut = new ShortcutInfoCompat.Builder(context, "own-" + System.currentTimeMillis()).setShortLabel("Lexis").setIcon(IconCompat.createWithAdaptiveBitmap(bitmap)).setIntent(open).build();
        return ShortcutManagerCompat.requestPinShortcut(context, shortcut, null);
    }

    private static SharedPreferences store(Context context) { return context.getSharedPreferences(STORE, Context.MODE_PRIVATE); }
    private static ComponentName entry(Context context, String name) { return new ComponentName(context, "com.lexis.ai.Icon" + (name.isEmpty() ? "" : "_" + name)); }
    private static boolean isOn(PackageManager manager, Context context, String name) {
        int state = manager.getComponentEnabledSetting(entry(context, name));
        return state == PackageManager.COMPONENT_ENABLED_STATE_ENABLED || state == PackageManager.COMPONENT_ENABLED_STATE_DEFAULT && name.isEmpty();
    }
    private static void turn(PackageManager manager, Context context, String name, boolean on) {
        manager.setComponentEnabledSetting(entry(context, name), on ? PackageManager.COMPONENT_ENABLED_STATE_ENABLED : PackageManager.COMPONENT_ENABLED_STATE_DISABLED, PackageManager.DONT_KILL_APP);
    }
}
