/** Moves rarer than this share of the favourite are left out: that is where the blunders are. */
const MIN_SHARE = 0.1;

/** One of the usual moves at random, each as likely as its share of their total weight. */
export function pickWeighted(all: Array<{ move: string; weight: number }>, random = Math.random): string {
  const favourite = Math.max(...all.map(o => o.weight));
  const options = all.filter(o => o.weight >= favourite * MIN_SHARE);
  let left = random() * options.reduce((sum, o) => sum + o.weight, 0);
  for (const { move, weight } of options) {
    left -= weight;
    if (left < 0) return move;
  }
  return options[options.length - 1].move;
}
