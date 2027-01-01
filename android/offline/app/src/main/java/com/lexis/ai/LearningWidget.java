package com.lexis.ai;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.widget.RemoteViews;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/** What is left of today's lesson, on the home screen. The app writes it; on a new day the widget says so by itself. */
public class LearningWidget extends AppWidgetProvider {
    private static SharedPreferences saved(Context context) { return context.getSharedPreferences("learning-widget", Context.MODE_PRIVATE); }

    static void remember(Context context, String day, int minutes, String title) {
        saved(context).edit().putString("day", day).putInt("minutes", Math.max(0, minutes)).putString("title", title).apply();
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, LearningWidget.class));
        if (ids.length > 0) draw(context, manager, ids);
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) { draw(context, manager, ids); }

    private static void draw(Context context, AppWidgetManager manager, int[] ids) {
        SharedPreferences now = saved(context);
        boolean today = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date()).equals(now.getString("day", ""));
        int minutes = now.getInt("minutes", 0);
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.learning_widget);
        views.setTextViewText(R.id.widget_main, !today ? "开始今天的课" : minutes > 0 ? "还剩 " + minutes + " 分钟" : "今天上完了");
        views.setTextViewText(R.id.widget_detail, today ? now.getString("title", "") : "");
        views.setOnClickPendingIntent(R.id.widget_root, PendingIntent.getActivity(context, 504, new Intent(context, MainActivity.class), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        manager.updateAppWidget(ids, views);
    }
}
