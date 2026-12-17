import mongoose from 'mongoose';
import { env } from './config/env';
import { TypeKey, isTypeKey } from './config/types';
import { SavedUrlModel } from './urls/url.model';
import { UserModel } from './users/user.model';

/*
 * Gives every user the standard site URLs, so nobody has to type the same
 * twelve addresses by hand.
 *
 * READ THIS LIST BEFORE RUNNING IT. These go out to every user, and a wrong
 * or dead address is then sitting in 50 accounts. Run MODE=plan first - it
 * prints every URL it would add and how many users would get it.
 *
 * Provenance, because it decides how much to trust each line:
 *   confirmed in use   sunexch.com, playsta.com, hublibook.app  (opened or
 *                      typed into the app during the 2026-12-17 session)
 *   reported as a copy bets99.com, said to be the same platform as playsta
 *   from code comments parker789.com, tenexch.com, lemonbets.co - the domain
 *                      each tile was built for, but nobody has confirmed the
 *                      exact URL users should open
 *
 * These sites also move between mirror domains, so treat this as a starting
 * set to edit rather than a fixed truth.
 */
const SITE_URLS: { type: TypeKey; url: string }[] = [
  { type: 'sunexch', url: 'https://sunexch.com' },
  { type: 'playsta', url: 'https://playsta.com' },
  { type: 'playsta', url: 'https://bets99.com' },
  { type: 'hublibook', url: 'https://hublibook.app' },
  { type: 'parker789', url: 'https://parker789.com' },
  { type: 'tenExchange', url: 'https://tenexch.com' },
  { type: 'lemonbets', url: 'https://lemonbets.co' },
];

const MODE = process.env.MODE ?? 'plan';
// Limit to one or more types, e.g. ONLY=sunexch,playsta
const ONLY = (process.env.ONLY ?? '').split(',').map((s) => s.trim()).filter(Boolean);

const run = async (): Promise<void> => {
  const bad = SITE_URLS.filter((s) => !isTypeKey(s.type));
  if (bad.length) throw new Error(`unknown type key: ${bad.map((b) => b.type).join(', ')}`);

  const wanted = ONLY.length ? SITE_URLS.filter((s) => ONLY.includes(s.type)) : SITE_URLS;
  if (!wanted.length) throw new Error(`ONLY matched nothing: ${ONLY.join(', ')}`);

  await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 15000 });

  const users = await UserModel.find({}, { _id: 1 });
  console.log(`mode=${MODE}  ${users.length} users  ${wanted.length} URLs`);
  for (const s of wanted) console.log(`  ${s.type.padEnd(14)} ${s.url}`);

  let added = 0, skipped = 0;
  const perUrl: Record<string, number> = {};

  for (const user of users) {
    for (const { type, url } of wanted) {
      // The unique index is on (userId, url), so a user who already has this
      // address keeps whatever Type they filed it under - their choice, not
      // ours to overwrite.
      const exists = await SavedUrlModel.exists({ userId: user._id, url });
      if (exists) { skipped++; continue; }
      perUrl[url] = (perUrl[url] ?? 0) + 1;
      added++;
      if (MODE === 'apply') {
        await SavedUrlModel.create({ userId: user._id, type, url });
      }
    }
  }

  console.log('\nwould add:');
  for (const [url, n] of Object.entries(perUrl)) console.log(`  ${url.padEnd(30)} ${String(n).padStart(4)} users`);
  if (!Object.keys(perUrl).length) console.log('  (nothing — every user already has all of them)');

  console.log(`\n${MODE === 'apply' ? 'APPLIED' : 'PLAN'}: ${added} to add, ${skipped} already present`);
  if (MODE !== 'apply') console.log('Re-run with MODE=apply to write it.');

  await mongoose.disconnect();
};

run().catch((err) => {
  console.error('Seed failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
