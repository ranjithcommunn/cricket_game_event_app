import mongoose from 'mongoose';

// Copies every collection from SOURCE_URI into DEST_URI, dropping each
// destination collection first (full mirror, not a merge).
//
// Usage:
//   SOURCE_URI="mongodb+srv://..." DEST_URI="mongodb+srv://..." npx ts-node src/copy-db.ts

const SOURCE_URI = process.env.SOURCE_URI;
const DEST_URI = process.env.DEST_URI;

const run = async (): Promise<void> => {
  if (!SOURCE_URI || !DEST_URI) {
    throw new Error('Set SOURCE_URI and DEST_URI env vars before running this script.');
  }

  const source = await mongoose.createConnection(SOURCE_URI).asPromise();
  const dest = await mongoose.createConnection(DEST_URI).asPromise();

  const collections = await source.db!.listCollections().toArray();
  console.log(`Found ${collections.length} collections in source DB`);

  for (const { name } of collections) {
    const docs = await source.db!.collection(name).find({}).toArray();

    await dest.db!.collection(name).drop().catch(() => {
      // Collection didn't exist in dest yet — fine, nothing to drop.
    });

    if (docs.length) {
      await dest.db!.collection(name).insertMany(docs);
    }

    console.log(`  ✅ ${name}: ${docs.length} documents`);
  }

  console.log('\nDone.');
  await source.close();
  await dest.close();
};

run().catch((err) => {
  console.error('❌ Copy failed:', err);
  process.exit(1);
});
