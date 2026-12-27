/** The opening an ECO code stands for, without its variations; undefined for a missing code. */
export const ecoFamily = (eco: string | undefined): string | undefined =>
  // Loaded on first use, like the position names
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  eco ? (require('./ecoFamilies.json') as Record<string, string>)[eco.slice(0, 3).toUpperCase()] : undefined;
