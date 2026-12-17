import mongoose from 'mongoose';
import { env } from './config/env';
import { SavedUrlModel } from './urls/url.model';
import { UserSettingsModel } from './settings/settings.model';

/*
 * Moves the three tiles that rode spare Type keys onto their own.
 *
 *   lotus         -> lemonbets
 *   iceExchange   -> hublibook
 *   radheExchange -> parker789
 *
 * They were given spare keys in November because the production server was
 * unverified after the malware and could not be redeployed, so a brand-new
 * key would have been rejected with a 400. The label is client-side, so only
 * the stored string was ever wrong.
 *
 * Two collections hold it: savedurls.type, and the keys of the
 * usersettings.selectorKeys object.
 *
 * Safe to run twice - it only matches documents still on an old key, so a
 * second run reports zero and changes nothing.
 *
 *   MODE=plan    (default) read-only, report what would change
 *   MODE=apply   do it
 *   REVERSE=1    map the other way, to undo
 *
 * ORDER MATTERS. The backend must be deployed with the new keys in TYPE_KEYS
 * before this runs, or the mongoose enum on SavedUrl.type rejects the write.
 * And the app build carrying the new tile keys should follow closely: between
 * this migration and that build, devices on the old build look for 'lotus'
 * and the data says 'lemonbets', so those three tiles read empty.
 */
const FORWARD: Record<string, string> = {
  lotus: 'lemonbets',
  iceExchange: 'hublibook',
  radheExchange: 'parker789',
};

const MODE = process.env.MODE ?? 'plan';
const REVERSE = process.env.REVERSE === '1';

const MAP: Record<string, string> = REVERSE
  ? Object.fromEntries(Object.entries(FORWARD).map(([a, b]) => [b, a]))
  : FORWARD;

const run = async (): Promise<void> => {
  await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 15000 });
  console.log(`${REVERSE ? 'REVERSE' : 'FORWARD'}  mode=${MODE}`);
  for (const [from, to] of Object.entries(MAP)) console.log(`  ${from} -> ${to}`);

  // --- saved URLs ---------------------------------------------------------
  console.log('\nsavedurls.type');
  let urlTotal = 0;
  for (const [from, to] of Object.entries(MAP)) {
    const n = await SavedUrlModel.countDocuments({ type: from });
    urlTotal += n;
    console.log(`  ${from.padEnd(14)} ${String(n).padStart(5)} documents`);
    if (MODE === 'apply' && n) {
      const r = await SavedUrlModel.updateMany({ type: from }, { $set: { type: to } });
      console.log(`    -> ${to}: ${r.modifiedCount} updated`);
    }
  }

  // --- settings -----------------------------------------------------------
  // selectorKeys is Mixed, so the rename is per-document rather than a single
  // update: $rename does not reach into a nested object's keys the way it
  // would a top-level field.
  console.log('\nusersettings.selectorKeys');
  const settings = await UserSettingsModel.find({});
  let touched = 0;
  const hits: Record<string, number> = {};
  for (const doc of settings) {
    const keys = (doc.selectorKeys ?? {}) as Record<string, string>;
    let changed = false;
    const next: Record<string, string> = {};
    for (const [k, v] of Object.entries(keys)) {
      const mapped = MAP[k];
      if (mapped) {
        hits[k] = (hits[k] ?? 0) + 1;
        // If the user somehow has both, the new key wins - it is the one the
        // app will read from here on.
        if (!(mapped in keys)) next[mapped] = v;
        changed = true;
      } else {
        next[k] = v;
      }
    }
    if (!changed) continue;
    touched++;
    if (MODE === 'apply') {
      doc.selectorKeys = next;
      doc.markModified('selectorKeys');   // Mixed: mongoose cannot see the change otherwise
      await doc.save();
    }
  }
  for (const [k, n] of Object.entries(hits)) console.log(`  ${k.padEnd(14)} ${String(n).padStart(5)} users`);
  if (!Object.keys(hits).length) console.log('  (nothing on an old key)');

  console.log(
    `\n${MODE === 'apply' ? 'APPLIED' : 'PLAN'}: ${urlTotal} saved URLs, ${touched} settings documents`
  );
  if (MODE !== 'apply') console.log('Re-run with MODE=apply to make the change.');

  await mongoose.disconnect();
};

run().catch((err) => {
  console.error('Migration failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
