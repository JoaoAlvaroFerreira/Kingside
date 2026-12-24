import { NativeModules, PermissionsAndroid } from 'react-native';
import { VoiceSettings } from './voiceSettings';

export interface PhoneVoice {
  name: string;
  /** Country code of the accent, such as US or GB. */
  country: string;
  quality: number;
}

const Voice = NativeModules.KingsideVoice;

export const voiceAvailable = Boolean(Voice);

/** English voices installed on the phone, best first within each accent. */
export async function listVoices(): Promise<PhoneVoice[]> {
  const voices: PhoneVoice[] = await Voice.voices();
  return voices.sort((a, b) =>
    a.country.localeCompare(b.country) || b.quality - a.quality || a.name.localeCompare(b.name));
}

/** Resolves when it has been said, or cut off by the next thing to say. */
export const speak = (text: string, settings: VoiceSettings): Promise<void> =>
  Voice.speak(text, settings.name ?? null, settings.rate);

export const stopSpeaking = (): void => Voice?.stopSpeaking();

export interface Heard {
  alternatives: string[];
  /** False when the phone could not promise to recognize without sending the audio out. */
  onDevice: boolean;
}

export async function mayListen(): Promise<boolean> {
  const result = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
  return result === PermissionsAndroid.RESULTS.GRANTED;
}

/** Listens until the user stops talking. `hints` are phrases to expect. */
export const listen = (hints: string[]): Promise<Heard> => Voice.listen(hints);

export const stopListening = (): void => Voice?.stopListening();
