/** One move at random, each as likely as its share of the total weight. */
export function pickWeighted(options: Array<{ move: string; weight: number }>, random = Math.random): string {
  let left = random() * options.reduce((sum, o) => sum + o.weight, 0);
  for (const { move, weight } of options) {
    left -= weight;
    if (left < 0) return move;
  }
  return options[options.length - 1].move;
}
