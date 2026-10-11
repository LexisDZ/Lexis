import { Capacitor, registerPlugin } from '@capacitor/core';
export const nativeAudio = registerPlugin<{ speak(options:{text:string}):Promise<void>;start():Promise<void>;stop():Promise<{data:string}>;cancel():Promise<void> }>('LearningAudio');
export const hasNativeAudio = () => Capacitor.isNativePlatform();
