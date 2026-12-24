export interface VoiceSettings {
  /** Android's name for the voice; absent means the phone's default English one. */
  name?: string;
  rate: number;
}

export const DEFAULT_VOICE: VoiceSettings = { rate: 1 };
export const VOICE_RATES = [
  { label: 'Slow', rate: 0.8 },
  { label: 'Normal', rate: 1 },
  { label: 'Fast', rate: 1.25 },
];
