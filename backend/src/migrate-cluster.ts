/*
 * One-off: copy every collection from the current cluster to a new one.
 *
 *   TARGET_MONGODB_URI='mongodb+srv://...' npx ts-node src/migrate-cluster.ts          # dry run
 *   TARGET_MONGODB_URI='mongodb+srv://...' npx ts-node src/migrate-cluster.ts --write  # execute
 *
 * The target URI is passed in rather than hard-coded so no credential is
 * committed. Source is read from MONGODB_URI in .env.
 *
 * Non-destructive: it only reads the source, and refuses to write into any
 * target collection that already holds documents (see --force). Re-running it
 * without that guard would duplicate everything, since _id is preserved and
 * inserts are unordered, so duplicate-key errors would be silently skipped
 * while genuinely new docs still landed.
 */
import 'dotenv/config';
import { MongoClient, Db } from 'mongodb';

const SRC = process.env.MONGODB_URI;
const DST = process.env.TARGET_MONGODB_URI;
const WRITE = process.argv.includes('--write');
const FORCE = process.argv.includes('--force');
const BATCH = 1000;

// mongoose connects with no dbName and the URIs carry no path, so the app's
// data lives in the driver default, "test". The copy must land in the same
// place or the app will come up against an empty database.
const DB_NAME = process.env.MONGO_DB_NAME || 'test';

const SKIP_DBS = ['admin', 'local', 'config'];

async function copyCollection(src: Db, dst: Db, name: string) {
  const from = src.collection(name);
  const to = dst.collection(name);

  const total = await from.countDocuments();
  const existing = await to.countDocuments();

  if (existing > 0 && !FORCE) {
    console.log(`  SKIP  ${name.padEnd(26)} target already has ${existing} docs (use --force to add anyway)`);
    return { name, total, copied: 0, skipped: true };
  }

  if (!WRITE) {
    console.log(`  plan  ${name.padEnd(26)} ${String(total).padStart(7)} docs -> target has ${existing}`);
    return { name, total, copied: 0, skipped: false };
  }

  let copied = 0;
  const cursor = from.find({}, { batchSize: BATCH });
  let buf: any[] = [];
  const flush = async () => {
    if (!buf.length) return;
    // ordered:false so one bad doc cannot abort the rest of the batch
    const res = await to.insertMany(buf, { ordered: false });
    copied += res.insertedCount;
    buf = [];
  };
  for await (const doc of cursor) {
    buf.push(doc);
    if (buf.length >= BATCH) await flush();
  }
  await flush();

  // Indexes matter as much as documents: a unique index missing on the new
  // cluster means duplicates the old one would have rejected.
  const idx = await from.indexes();
  let madeIdx = 0;
  for (const i of idx) {
    if (i.name === '_id_') continue;
    const { key, name: iname, v, ns, ...opts } = i as any;
    try { await to.createIndex(key, { name: iname, ...opts }); madeIdx++; }
    catch (e: any) { console.log(`        ! index ${iname}: ${e.message}`); }
  }
  console.log(`  COPY  ${name.padEnd(26)} ${String(copied).padStart(7)}/${total} docs, ${madeIdx} indexes`);
  return { name, total, copied, skipped: false };
}

async function main() {
  if (!SRC) throw new Error('MONGODB_URI missing from .env');
  if (!DST) throw new Error('TARGET_MONGODB_URI not set');

  const host = (u: string) => (u.match(/@([^/?]+)/) || [])[1];
  console.log(`SOURCE : ${host(SRC)}  db "${DB_NAME}"`);
  console.log(`TARGET : ${host(DST)}  db "${DB_NAME}"`);
  console.log(`MODE   : ${WRITE ? 'WRITE' : 'DRY RUN (no changes)'}${FORCE ? '  +FORCE' : ''}\n`);

  const s = new MongoClient(SRC, { serverSelectionTimeoutMS: 15000 });
  const d = new MongoClient(DST, { serverSelectionTimeoutMS: 15000 });
  await s.connect();
  await d.connect();

  try {
    const srcDb = s.db(DB_NAME);
    const dstDb = d.db(DB_NAME);
    const cols = (await srcDb.listCollections().toArray())
      .map((c) => c.name)
      .filter((n) => !n.startsWith('system.'))
      .sort();

    if (!cols.length) {
      console.log(`Source db "${DB_NAME}" has no collections. Nothing to do.`);
      return;
    }

    const results = [];
    for (const name of cols) results.push(await copyCollection(srcDb, dstDb, name));

    console.log('\n--- verification ---');
    let ok = true;
    for (const r of results) {
      const after = await dstDb.collection(r.name).countDocuments();
      const match = after === r.total;
      if (!match && WRITE && !r.skipped) ok = false;
      console.log(`  ${match ? 'OK  ' : 'DIFF'}  ${r.name.padEnd(26)} source ${String(r.total).padStart(7)}  target ${String(after).padStart(7)}`);
    }
    console.log(WRITE ? (ok ? '\nAll collections match.' : '\nMISMATCH - do not cut over yet.') : '\nDry run only. Re-run with --write to execute.');
  } finally {
    await s.close();
    await d.close();
  }
}

main().catch((e) => { console.error('FAILED:', e.message); process.exit(1); });
