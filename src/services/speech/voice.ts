import { NativeModules, PermissionsAndroid } from 'react-native';
import { distinctVoices, PhoneVoice } from './distinctVoices';
import { VoiceSettings } from './voiceSettings';

const Voice = NativeModules.KingsideVoice;

export const voiceAvailable = Boolean(Voice);

let sounds: Record<string, string | null> = {};

/**
 * English voices on the phone, best first within each accent, each sound once. `chosen` is
 * the one kept when it sounds like another.
 */
export async function listVoices(chosen?: string): Promise<PhoneVoice[]> {
  let voices: PhoneVoice[] = await Voice.voices();
  // A speech service that has only just started lists nothing for a moment
  for (let tries = 0; voices.length === 0 && tries < 5; tries++) {
    await new Promise(resolve => setTimeout(resolve, 400));
    voices = await Voice.voices();
  }
  const untried = voices.map(v => v.name).filter(name => !sounds[name]);
  if (untried.length > 0) sounds = { ...sounds, ...await Voice.soundOf(untried) };
  return distinctVoices(voices, sounds, chosen);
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
