package com.lexis.ai;
import android.app.*;
import android.content.*;
import android.os.Build;
import androidx.core.app.NotificationCompat;
public class LearningReminderReceiver extends BroadcastReceiver {
 @Override public void onReceive(Context context,Intent intent){
  long at=context.getSharedPreferences("learning-reminder",Context.MODE_PRIVATE).getLong("at",0);
  if(Intent.ACTION_BOOT_COMPLETED.equals(intent.getAction())){
   if(at>System.currentTimeMillis())((AlarmManager)context.getSystemService(Context.ALARM_SERVICE)).setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,at,LearningReminderPlugin.pending(context));
   return;
  }
  NotificationManager manager=(NotificationManager)context.getSystemService(Context.NOTIFICATION_SERVICE);
  if(Build.VERSION.SDK_INT>=26)manager.createNotificationChannel(new NotificationChannel("practice","学习提醒",NotificationManager.IMPORTANCE_DEFAULT));
  PendingIntent open=PendingIntent.getActivity(context,503,new Intent(context,MainActivity.class),PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
  try{manager.notify(502,new NotificationCompat.Builder(context,"practice").setSmallIcon(com.lexis.ai.R.drawable.ic_launcher).setContentTitle("给英语一点时间").setContentText("回忆几个词，或读一小段。").setContentIntent(open).setAutoCancel(true).build());}catch(SecurityException ignored){}
  context.getSharedPreferences("learning-reminder",Context.MODE_PRIVATE).edit().clear().apply();
 }
}
