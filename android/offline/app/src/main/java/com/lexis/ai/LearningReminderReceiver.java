package com.lexis.ai;
import android.app.*;
import android.content.*;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;
/** Shows the reminder and, for a daily one, sets the alarm for the next day. Quiet on a day that was already practised. */
public class LearningReminderReceiver extends BroadcastReceiver {
 private static void arm(Context context,long at){((AlarmManager)context.getSystemService(Context.ALARM_SERVICE)).setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,at,LearningReminderPlugin.pending(context));}
 /** The same clock time on the next day that is still to come, also across a change to summer time. */
 static long next(long at,long now){Calendar day=Calendar.getInstance();day.setTimeInMillis(at);while(day.getTimeInMillis()<=now)day.add(Calendar.DAY_OF_YEAR,1);return day.getTimeInMillis();}
 @Override public void onReceive(Context context,Intent intent){
  SharedPreferences saved=context.getSharedPreferences("learning-reminder",Context.MODE_PRIVATE);
  long at=saved.getLong("at",0),now=System.currentTimeMillis();boolean daily=saved.getBoolean("daily",false);
  if(at==0)return;
  if(Intent.ACTION_BOOT_COMPLETED.equals(intent.getAction())){
   if(daily)at=next(at,now);
   if(at>now){saved.edit().putLong("at",at).apply();arm(context,at);}
   return;
  }
  if(daily){long following=next(at,now);saved.edit().putLong("at",following).apply();arm(context,following);}
  else saved.edit().remove("at").apply();
  if(daily&&new SimpleDateFormat("yyyy-MM-dd",Locale.US).format(new Date(now)).equals(saved.getString("studied","")))return;
  NotificationManager manager=(NotificationManager)context.getSystemService(Context.NOTIFICATION_SERVICE);
  if(Build.VERSION.SDK_INT>=26)manager.createNotificationChannel(new NotificationChannel("practice","学习提醒",NotificationManager.IMPORTANCE_DEFAULT));
  PendingIntent open=PendingIntent.getActivity(context,503,new Intent(context,MainActivity.class),PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
  try{manager.notify(502,new NotificationCompat.Builder(context,"practice").setSmallIcon(com.lexis.ai.R.drawable.ic_launcher).setContentTitle("给英语一点时间").setContentText(saved.getString("text","回忆几个词，或读一小段。")).setContentIntent(open).setAutoCancel(true).build());}catch(SecurityException ignored){}
 }
}
