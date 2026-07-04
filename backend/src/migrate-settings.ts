import { connectDB } from './config/db';
import { UserModel } from './users/user.model';
import { UserSettingsModel } from './settings/settings.model';
import mongoose from 'mongoose';

// Settings to apply to all users who have empty/missing selectorKeys
const DEFAULT_SELECTOR_KEYS = {
  allPanel: 'gameball',
  noh555: 'gameballNoH777',
  lordsExchange: 'gameBallLordsExch',
};

const run = async (): Promise<void> => {
  await connectDB();

  const users = await UserModel.find({ role: 'USER', status: 'active' }).select('_id username');
  console.log(`Found ${users.length} active users\n`);

  let updated = 0;
  let skipped = 0;

  for (const user of users) {
    const settings = await UserSettingsModel.findOne({ userId: user._id });

    if (!settings) {
      // No settings at all — create with defaults
      await UserSettingsModel.create({
        userId: user._id,
        defaultStake: 100,
        direction: 'up',
        game: 'ball',
        selectorKeys: DEFAULT_SELECTOR_KEYS,
      });
      console.log(`✅ Created settings for ${user.username}`);
      updated++;
    } else if (!settings.selectorKeys || Object.keys(settings.selectorKeys).length === 0) {
      // Settings exist but selectorKeys is empty
      settings.selectorKeys = DEFAULT_SELECTOR_KEYS;
      await settings.save();
      console.log(`✅ Updated selectorKeys for ${user.username}`);
      updated++;
    } else {
      console.log(`⏭  ${user.username} already has selectorKeys — skipping`);
      skipped++;
    }
  }

  console.log(`\n✅ Done! Updated: ${updated}, Skipped: ${skipped}`);
  await mongoose.disconnect();
};

run().catch((err) => {
  console.error('❌ Migration failed:', err);
  process.exit(1);
});
