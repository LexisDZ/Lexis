package com.lexis.ai;
import android.Manifest;
import android.app.*;
import android.content.*;
import android.os.Build;
import com.getcapacitor.*;
import com.getcapacitor.annotation.*;
@CapacitorPlugin(name="LearningReminder",permissions={@Permission(alias="notifications",strings={Manifest.permission.POST_NOTIFICATIONS})})
public class LearningReminderPlugin extends Plugin {
 @PluginMethod public void schedule(PluginCall call){
  if(Build.VERSION.SDK_INT>=33&&getPermissionState("notifications")!=PermissionState.GRANTED){requestPermissionForAlias("notifications",call,"permissionResult");return;}
  scheduleAllowed(call);
 }
 @PermissionCallback private void permissionResult(PluginCall call){if(getPermissionState("notifications")==PermissionState.GRANTED)scheduleAllowed(call);else call.reject("通知权限未授予。");}
 private void scheduleAllowed(PluginCall call){
  Long time=call.getLong("at");
  if(time==null||time<System.currentTimeMillis()+1000||time>System.currentTimeMillis()+366L*86400000){call.reject("请选择未来一年内的提醒时间。");return;}
  if(!androidx.core.app.NotificationManagerCompat.from(getContext()).areNotificationsEnabled()){call.reject("系统通知已关闭，请在应用设置中启用。");return;}
  Context context=getContext();AlarmManager manager=(AlarmManager)context.getSystemService(Context.ALARM_SERVICE);
  manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,time.longValue(),pending(context));
  context.getSharedPreferences("learning-reminder",Context.MODE_PRIVATE).edit().putLong("at",time.longValue()).apply();
  call.resolve();
 }
 static PendingIntent pending(Context context){return PendingIntent.getBroadcast(context,502,new Intent(context,LearningReminderReceiver.class),PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);}
 @PluginMethod public void cancel(PluginCall call){((AlarmManager)getContext().getSystemService(Context.ALARM_SERVICE)).cancel(pending(getContext()));getContext().getSharedPreferences("learning-reminder",Context.MODE_PRIVATE).edit().clear().apply();call.resolve();}
 @PluginMethod public void status(PluginCall call){JSObject value=new JSObject();value.put("at",getContext().getSharedPreferences("learning-reminder",Context.MODE_PRIVATE).getLong("at",0));call.resolve(value);}
}
