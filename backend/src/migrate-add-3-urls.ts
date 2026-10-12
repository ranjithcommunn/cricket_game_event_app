import { connectDB } from './config/db';
import { UserModel } from './users/user.model';
import { SavedUrlModel } from './urls/url.model';
import mongoose from 'mongoose';

const NEW_URLS: { url: string; type: string }[] = [
  { url: 'https://mgm91.net/sports',      type: 'allPanel' },
  { url: 'https://strikerate365.com',     type: 'allPanel' },
  { url: 'https://cric365online.com',     type: 'allPanel' },
];

const run = async (): Promise<void> => {
  await connectDB();

  const users = await UserModel.find({ role: 'USER', status: 'active' }).select('_id username');
  console.log(`Found ${users.length} active users`);

  let added = 0;
  let skipped = 0;

  for (const user of users) {
    for (const { url, type } of NEW_URLS) {
      const existing = await SavedUrlModel.findOne({ userId: user._id, url });
      if (existing) {
        skipped++;
        continue;
      }
      await SavedUrlModel.create({ userId: user._id, type, url });
      added++;
      console.log(`  ✅ ${user.username} ← [${type}] ${url}`);
    }
  }

  console.log(`\nDone. Added: ${added}, Skipped (already existed): ${skipped}`);
  await mongoose.disconnect();
};

run().catch((err) => {
  console.error('❌ Migration failed:', err);
  process.exit(1);
});
