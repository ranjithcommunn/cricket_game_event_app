import mongoose from 'mongoose';
import { env } from './config/env';
import { DEFAULT_SELECTOR_KEYS } from './config/types';
import { UserSettingsModel } from './settings/settings.model';

/*
 * Writes the per-Type default Selector Key into every user's stored settings,
 * for any Type they have not set themselves.
 *
 * The app also falls back to the same defaults at signal time, which covers
 * anyone on a current build without touching the database. This migration
 * exists for the users who are NOT on a current build: their app reads only
 * what is stored, so seeding is the only way to reach them.
 *
 * A key the user has set is never overwritten, including one that looks
 * wrong - that is their choice to change in Settings. Blank and
 * whitespace-only values ARE replaced: they are what the automation was
 * silently skipping on.
 *
 * Seeding makes the value explicit, so a user seeded today keeps that key
 * even if the default changes later. That is the trade for reaching old
 * builds; the app-side fallback has no such stickiness.
 *
 *   MODE=plan   (default) read-only, report what would change
 *   MODE=apply  do it
 */
const MODE = process.env.MODE ?? 'plan';

const run = async (): Promise<void> => {
  await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 15000 });

  const defaults = Object.entries(DEFAULT_SELECTOR_KEYS) as [string, string][];
  console.log(`mode=${MODE}, ${defaults.length} defaults`);
  for (const [k, v] of defaults) console.log(`  ${k.padEnd(14)} -> ${v}`);

  const all = await UserSettingsModel.find({});
  console.log(`\n${all.length} settings documents`);

  const filled: Record<string, number> = {};
  let touched = 0;

  for (const doc of all) {
    const keys = (doc.selectorKeys ?? {}) as Record<string, string>;
    const next = { ...keys };
    let changed = false;

    for (const [type, fallback] of defaults) {
      const current = (keys[type] ?? '').trim();
      if (current !== '') continue;        // the user's own choice stands
      next[type] = fallback;
      filled[type] = (filled[type] ?? 0) + 1;
      changed = true;
    }
    if (!changed) continue;

    touched++;
    if (MODE === 'apply') {
      doc.selectorKeys = next;
      doc.markModified('selectorKeys');    // Mixed: mongoose sees nothing otherwise
      await doc.save();
    }
  }

  console.log('\nwould fill:');
  for (const [k, n] of Object.entries(filled).sort((a, b) => b[1] - a[1])) {
    console.log(`  ${k.padEnd(14)} ${String(n).padStart(4)} users`);
  }
  if (!Object.keys(filled).length) console.log('  (nothing missing — every user already has one)');

  console.log(`\n${MODE === 'apply' ? 'APPLIED' : 'PLAN'}: ${touched} of ${all.length} users affected`);
  if (MODE !== 'apply') console.log('Re-run with MODE=apply to write it.');

  await mongoose.disconnect();
};

run().catch((err) => {
  console.error('Seed failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
