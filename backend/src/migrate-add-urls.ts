import { connectDB } from './config/db';
import { UserModel } from './users/user.model';
import { SavedUrlModel } from './urls/url.model';
import mongoose from 'mongoose';

const NEW_URLS = [
  'https://247horses.com',
  'https://star111.live',
  'https://eaglebook365.club',
  'https://laxmi100.co',
  'https://gamewin247.com',
  'https://cric777.co',
  'https://winplayexch.com',
  'https://run321.games',
  'https://9wicket.com',
  'https://baazi567.com',
  'https://cric365day.com',
];

const run = async (): Promise<void> => {
  await connectDB();

  const users = await UserModel.find({ role: 'USER', status: 'active' }).select('_id username');
  console.log(`Found ${users.length} active users`);

  let added = 0;
  let skipped = 0;

  for (const user of users) {
    for (const url of NEW_URLS) {
      const existing = await SavedUrlModel.findOne({ userId: user._id, url });
      if (existing) {
        skipped++;
        continue;
      }
      await SavedUrlModel.create({ userId: user._id, type: 'allPanel', url });
      added++;
      console.log(`  ✅ ${user.username} ← ${url}`);
    }
  }

  console.log(`\nDone. Added: ${added}, Skipped (already existed): ${skipped}`);
  await mongoose.disconnect();
};

run().catch((err) => {
  console.error('❌ Migration failed:', err);
  process.exit(1);
});
