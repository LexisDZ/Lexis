package com.lexis.ai;
import android.Manifest;
import android.content.Intent;
import android.media.MediaRecorder;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import android.util.Base64;
import com.getcapacitor.*;
import com.getcapacitor.annotation.*;
import java.io.File;
import java.io.FileInputStream;
import java.io.ByteArrayOutputStream;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

@CapacitorPlugin(name="LearningAudio", permissions={@Permission(alias="microphone", strings={Manifest.permission.RECORD_AUDIO})})
public class LearningAudioPlugin extends Plugin {
 private TextToSpeech tts; private boolean ready=false;
 private MediaRecorder recorder; private File recording;
 private final Handler handler=new Handler(Looper.getMainLooper());
 private final Runnable deadline=()->finishRecording(null);
 /** Calls that wait for the last word. A new sentence or a stop ends them early. */
 private final Map<String,PluginCall> speaking=new ConcurrentHashMap<>();
 private int sentences=0; private SpeechRecognizer recognizer;
 private void spoken(String id,boolean failed){PluginCall call=id==null?null:speaking.remove(id);if(call!=null){if(failed)call.reject("朗读失败。");else call.resolve();}}
 private void endSpeaking(){for(String id:speaking.keySet())spoken(id,false);}
 @Override public void load() {
  getActivity().runOnUiThread(()->{tts=new TextToSpeech(getContext(), status->{if(status==TextToSpeech.SUCCESS){int result=tts.setLanguage(Locale.US);ready=result>=TextToSpeech.LANG_AVAILABLE;}});
   tts.setOnUtteranceProgressListener(new UtteranceProgressListener(){@Override public void onStart(String id){}@Override public void onDone(String id){spoken(id,false);}@Override public void onError(String id){spoken(id,true);}@Override public void onStop(String id,boolean interrupted){spoken(id,false);}});});
 }
 private boolean installed(){try{Voice voice=tts.getVoice();return voice!=null&&voice.getFeatures()!=null&&!voice.getFeatures().contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED);}catch(Exception unknown){return false;}}
 @PluginMethod public void speak(PluginCall call){
  String text=call.getString("text","");
  if(text.isEmpty()||text.length()>12000){call.reject("朗读文字无效。");return;}
  getActivity().runOnUiThread(()->{
   if(!ready||tts==null){call.reject("请安装或启用系统英语语音包。");return;}
   boolean chinese="zh".equals(call.getString("lang","en"));
   // The engine may name a language whose voice was never downloaded; it would then say nothing and report nothing.
   if(chinese&&(tts.setLanguage(Locale.CHINA)<TextToSpeech.LANG_AVAILABLE||!installed())){tts.setLanguage(Locale.US);call.reject("没有中文语音包。");return;}
   if(!chinese)tts.setLanguage(Locale.US);
   tts.setSpeechRate(chinese?1f:Math.max(.5f,Math.min(1.2f,call.getFloat("rate",.85f))));
   endSpeaking();
   boolean wait=Boolean.TRUE.equals(call.getBoolean("wait",false));String id="lexis-"+(++sentences);
   if(wait)speaking.put(id,call);
   if(tts.speak(text,TextToSpeech.QUEUE_FLUSH,null,id)==TextToSpeech.ERROR){speaking.remove(id);call.reject("朗读失败。");}else if(!wait)call.resolve();
  });
 }
 @PluginMethod public void start(PluginCall call){
  if(getPermissionState("microphone")!=PermissionState.GRANTED){requestPermissionForAlias("microphone",call,"permissionResult");return;}
  begin(call);
 }
 /** One utterance to text with the phone's own recogniser, which may use its maker's service. */
 @PluginMethod public void listen(PluginCall call){
  if(getPermissionState("microphone")!=PermissionState.GRANTED){requestPermissionForAlias("microphone",call,"listenPermission");return;}
  hear(call);
 }
 @PermissionCallback private void listenPermission(PluginCall call){if(getPermissionState("microphone")==PermissionState.GRANTED)hear(call);else call.reject("麦克风权限未授予。");}
 private void stopHearing(){if(recognizer!=null){recognizer.destroy();recognizer=null;}}
 private void hear(PluginCall call){
  getActivity().runOnUiThread(()->{
   if(!SpeechRecognizer.isRecognitionAvailable(getContext())){call.reject("这台手机没有语音识别，请打字。");return;}
   if(tts!=null)tts.stop();
   endSpeaking();stopHearing();
   recognizer=SpeechRecognizer.createSpeechRecognizer(getContext());
   recognizer.setRecognitionListener(new RecognitionListener(){
    @Override public void onResults(Bundle results){
     java.util.ArrayList<String> heard=results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);stopHearing();
     if(heard==null||heard.isEmpty()||heard.get(0).trim().isEmpty()){call.reject("没有听清，再说一次或直接打字。");return;}
     JSObject result=new JSObject();result.put("text",heard.get(0));call.resolve(result);
    }
    @Override public void onError(int error){
     stopHearing();
     call.reject(error==SpeechRecognizer.ERROR_NO_MATCH||error==SpeechRecognizer.ERROR_SPEECH_TIMEOUT?"没有听到，再说一次或直接打字。":error==SpeechRecognizer.ERROR_NETWORK||error==SpeechRecognizer.ERROR_NETWORK_TIMEOUT||error==SpeechRecognizer.ERROR_SERVER?"语音识别连不上网，请打字。":"没有听清，再说一次或直接打字。");
    }
    @Override public void onReadyForSpeech(Bundle p){}@Override public void onBeginningOfSpeech(){}@Override public void onRmsChanged(float v){}@Override public void onBufferReceived(byte[] b){}@Override public void onEndOfSpeech(){}@Override public void onPartialResults(Bundle b){}@Override public void onEvent(int t,Bundle p){}
   });
   recognizer.startListening(new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL,RecognizerIntent.LANGUAGE_MODEL_FREE_FORM).putExtra(RecognizerIntent.EXTRA_LANGUAGE,"en-US").putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE,getContext().getPackageName()).putExtra(RecognizerIntent.EXTRA_MAX_RESULTS,1));
  });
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
 @PluginMethod public void cancel(PluginCall call){handler.removeCallbacks(deadline);release();if(recording!=null)recording.delete();if(tts!=null)tts.stop();endSpeaking();call.resolve();}
 @Override protected void handleOnPause(){finishRecording(null);}
 @Override protected void handleOnDestroy(){stopHearing();handler.removeCallbacks(deadline);release();if(tts!=null){tts.stop();tts.shutdown();}if(recording!=null)recording.delete();}
}
