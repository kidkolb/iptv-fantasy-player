/** Hands out numbers below `size` at random, each once before any comes again, and never the same one twice in a row. */
export function shuffled(size: number, random = Math.random) {
  let left: number[] = [];
  let last = -1;
  return () => {
    if (!left.length) left = Array.from({ length: size }, (_, i) => i);
    const options = left.length > 1 ? left.filter((n) => n !== last) : left;
    last = options[Math.floor(random() * options.length)]!;
    left = left.filter((n) => n !== last);
    return last;
  };
}
