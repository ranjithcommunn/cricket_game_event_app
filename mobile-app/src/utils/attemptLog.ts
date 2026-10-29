/**
 * Millisecond-stamped logging for the bet-attempt / connectivity test.
 *
 * Ordering between the network event and the state change is the whole point
 * of the physical-device test, and second-resolution logs cannot show it, so
 * the timestamp is formatted HH:MM:SS.mmm rather than relying on whatever
 * resolution the log viewer happens to apply.
 *
 * console.log alone is NOT sufficient here. React Native ships console output
 * over the Metro connection, so everything logged while the device is offline
 * is dropped, not queued — and "while the device is offline" is precisely the
 * window this feature exists for. The entries are therefore also kept in a
 * ring buffer the UI can render on-device, and replayed to the console once
 * the connection is back.
 */
const MAX_ENTRIES = 60;

export interface LogEntry {
  at: number;
  tag: 'MATCH_ODDS' | 'NETWORK';
  message: string;
  stamp: string;
}

let entries: LogEntry[] = [];
let listeners: Array<() => void> = [];

const stamp = (d: Date): string => {
  const p = (n: number, w = 2) => String(n).padStart(w, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`;
};

const record = (tag: LogEntry['tag'], message: string): void => {
  const d = new Date();
  const entry: LogEntry = { at: d.getTime(), tag, message, stamp: stamp(d) };
  entries = [...entries, entry].slice(-MAX_ENTRIES);
  console.log(`[${tag}][${entry.stamp}] ${message}`);
  listeners.forEach((l) => {
    try { l(); } catch {}
  });
};

export const logAttempt = (message: string): void => record('MATCH_ODDS', message);
export const logNetwork = (message: string): void => record('NETWORK', message);

export const getAttemptLog = (): LogEntry[] => entries;
export const clearAttemptLog = (): void => { entries = []; listeners.forEach((l) => l()); };

export const subscribeAttemptLog = (fn: () => void): (() => void) => {
  listeners = [...listeners, fn];
  return () => { listeners = listeners.filter((l) => l !== fn); };
};

/**
 * Replay the buffer to the console. Called on reconnect so entries written
 * while Metro was unreachable are not lost to the test.
 */
export const flushAttemptLogToConsole = (): void => {
  if (!entries.length) return;
  console.log(`[ATTEMPT_LOG] replaying ${entries.length} entries buffered while offline:`);
  entries.forEach((e) => console.log(`[ATTEMPT_LOG][${e.tag}][${e.stamp}] ${e.message}`));
};
