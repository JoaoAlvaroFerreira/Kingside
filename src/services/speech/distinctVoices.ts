export interface PhoneVoice {
  name: string;
  /** Country code of the accent, such as US or GB. */
  country: string;
  quality: number;
}

/** Drops voices that sound like an earlier one of the same accent. `sounds` is a hash by voice name. */
export function distinctVoices(
  voices: PhoneVoice[], sounds: Record<string, string | null>, chosen?: string,
): PhoneVoice[] {
  const heard = new Set<string>();
  return [...voices]
    .sort((a, b) => Number(b.name === chosen) - Number(a.name === chosen)
      || b.quality - a.quality || a.name.localeCompare(b.name))
    .filter(({ name, country }) => {
      const sound = sounds[name];
      if (!sound) return true;
      const key = `${country}|${sound}`;
      if (heard.has(key)) return false;
      heard.add(key);
      return true;
    })
    .sort((a, b) =>
      a.country.localeCompare(b.country) || b.quality - a.quality || a.name.localeCompare(b.name));
}
