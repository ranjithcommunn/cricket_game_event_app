/**
 * Millisecond-stamped logging for the bet-attempt / connectivity test.
 *
 * Ordering between the network event and the state change is the whole point
 * of the physical-device test, and second-resolution logs cannot show it, so
 * the timestamp is formatted HH:MM:SS.mmm rather than relying on whatever
 * resolution the log viewer happens to apply.
 */
const stamp = (): string => {
  const d = new Date();
  const p = (n: number, w = 2) => String(n).padStart(w, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`;
};

export const logAttempt = (message: string): void => {
  console.log(`[MATCH_ODDS][${stamp()}] ${message}`);
};

export const logNetwork = (message: string): void => {
  console.log(`[NETWORK][${stamp()}] ${message}`);
};
