/**
 * For live messages: load at once, then at most once in `gap` milliseconds, with
 * the last message always followed by a load. On a busy evening there are more
 * than a hundred messages a minute, and the server refuses a person who asks
 * more than 1,000 times in 15 minutes.
 */
export const spaced = (load, gap = 2000) => {
  let last = 0;
  let timer = null;
  const run = () => { timer = null; last = Date.now(); load(); };
  const ask = () => {
    if (timer !== null) return;
    const wait = last + gap - Date.now();
    if (wait <= 0) run();
    else timer = setTimeout(run, wait);
  };
  ask.stop = () => clearTimeout(timer);
  return ask;
};
