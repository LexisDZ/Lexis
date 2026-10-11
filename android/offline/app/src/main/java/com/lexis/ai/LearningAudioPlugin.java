package com.lexis.ai;
import android.Manifest;
import android.media.MediaRecorder;
import android.os.Handler;
import android.os.Looper;
import android.speech.tts.TextToSpeech;
import android.util.Base64;
import com.getcapacitor.*;
import com.getcapacitor.annotation.*;
import java.io.File;
import java.io.FileInputStream;
import java.io.ByteArrayOutputStream;
import java.util.Locale;

@CapacitorPlugin(name="LearningAudio", permissions={@Permission(alias="microphone", strings={Manifest.permission.RECORD_AUDIO})})
public class LearningAudioPlugin extends Plugin {
 private TextToSpeech tts; private boolean ready=false;
 private MediaRecorder recorder; private File recording;
 private final Handler handler=new Handler(Looper.getMainLooper());
 private final Runnable deadline=()->finishRecording(null);
 @Override public void load() {
  getActivity().runOnUiThread(()->{tts=new TextToSpeech(getContext(), status->{if(status==TextToSpeech.SUCCESS){int result=tts.setLanguage(Locale.US);ready=result>=TextToSpeech.LANG_AVAILABLE;}});});
 }
 @PluginMethod public void speak(PluginCall call){
  String text=call.getString("text","");
  if(text.isEmpty()||text.length()>12000){call.reject("朗读文字无效。");return;}
  getActivity().runOnUiThread(()->{
   if(!ready||tts==null){call.reject("请安装或启用系统英语语音包。");return;}
   tts.setSpeechRate(.85f);
   if(tts.speak(text,TextToSpeech.QUEUE_FLUSH,null,"lexis")==TextToSpeech.ERROR)call.reject("朗读失败。");else call.resolve();
  });
 }
 @PluginMethod public void start(PluginCall call){
  if(getPermissionState("microphone")!=PermissionState.GRANTED){requestPermissionForAlias("microphone",call,"permissionResult");return;}
  begin(call);
 }
 @PermissionCallback private void permissionResult(PluginCall call){if(getPermissionState("microphone")==PermissionState.GRANTED)begin(call);else call.reject("麦克风权限未授予。");}
 private synchronized void begin(PluginCall call){
  if(recorder!=null){call.reject("已在录音。");return;}
  try{
   if(recording!=null)recording.delete();
   recording=new File(getContext().getCacheDir(),"lexis-practice.m4a");
   recorder=new MediaRecorder();recorder.setAudioSource(MediaRecorder.AudioSource.MIC);
   recorder.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4);recorder.setAudioEncoder(MediaRecorder.AudioEncoder.AAC);
   recorder.setAudioEncodingBitRate(64000);recorder.setAudioSamplingRate(44100);recorder.setOutputFile(recording.getAbsolutePath());
   recorder.prepare();recorder.start();handler.postDelayed(deadline,60000);call.resolve();
  }catch(Exception error){release();call.reject("录音启动失败，请检查麦克风权限。");}
 }
 @PluginMethod public void stop(PluginCall call){finishRecording(call);}
 private synchronized void finishRecording(PluginCall call){
  handler.removeCallbacks(deadline);
  try{
   if(recorder!=null){recorder.stop();release();}
   if(recording==null||!recording.isFile()||recording.length()>2000000)throw new Exception();
   if(call!=null){byte[] bytes;try(FileInputStream input=new FileInputStream(recording);ByteArrayOutputStream output=new ByteArrayOutputStream()){byte[] buffer=new byte[8192];int n;while((n=input.read(buffer))!=-1)output.write(buffer,0,n);bytes=output.toByteArray();}JSObject result=new JSObject();result.put("data","data:audio/mp4;base64,"+Base64.encodeToString(bytes,Base64.NO_WRAP));call.resolve(result);}
  }catch(Exception error){release();if(call!=null)call.reject("录音过短或无法读取，请重新录制。");}
 }
 private void release(){if(recorder!=null){try{recorder.release();}catch(Exception ignored){}recorder=null;}}
 @PluginMethod public void cancel(PluginCall call){handler.removeCallbacks(deadline);release();if(recording!=null)recording.delete();if(tts!=null)tts.stop();call.resolve();}
 @Override protected void handleOnPause(){finishRecording(null);}
 @Override protected void handleOnDestroy(){handler.removeCallbacks(deadline);release();if(tts!=null){tts.stop();tts.shutdown();}if(recording!=null)recording.delete();}
}
