import { Capacitor, registerPlugin } from '@capacitor/core';
export const nativeAudio = registerPlugin<{ /** With `wait`, it settles when the last word was spoken. */speak(options:{text:string;wait?:boolean}):Promise<void>;/** One utterance in English to text, by the phone's own recogniser. */listen():Promise<{text:string}>;start():Promise<void>;stop():Promise<{data:string}>;cancel():Promise<void> }>('LearningAudio');
export const hasNativeAudio = () => Capacitor.isNativePlatform();
