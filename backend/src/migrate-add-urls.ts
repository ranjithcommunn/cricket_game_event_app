import { connectDB } from './config/db';
import { UserModel } from './users/user.model';
import { SavedUrlModel } from './urls/url.model';
import mongoose from 'mongoose';

const NEW_URLS: { url: string; type: string }[] = [
  { url: 'https://247horses.com',     type: 'allPanel' },
  { url: 'https://star111.live',      type: 'allPanel' },
  { url: 'https://eaglebook365.club', type: 'allPanel' },
  { url: 'https://laxmi100.co',       type: 'allPanel' },
  { url: 'https://gamewin247.com',    type: 'allPanel' },
  { url: 'https://cric777.co',        type: 'allPanel' },
  { url: 'https://winplayexch.com',   type: 'allPanel' },
  { url: 'https://run321.games',      type: 'allPanel' },
  { url: 'https://9wicket.com',       type: 'allPanel' },
  { url: 'https://baazi567.com',      type: 'allPanel' },
  { url: 'https://cric365day.com',    type: 'allPanel' },
  { url: 'https://lotusrun365.com',   type: 'allPanel' },
  { url: 'https://lordsx.com',        type: 'lordsExchange' },
  { url: 'https://jsk1.com',           type: 'allPanel' },
  { url: 'https://lemonexch7.com',    type: 'allPanel' },
  { url: 'https://clickbetexch1.co',         type: 'allPanel' },
  { url: 'https://royalexh.com',             type: 'allPanel' },
  { url: 'https://bxawscf.sky-exchange.com', type: 'allPanel' },
  { url: 'https://skybet365.live',           type: 'allPanel' },
  { url: 'https://peach777.com',             type: 'allPanel' },
  { url: 'https://sam247online.com',         type: 'allPanel' },
  { url: 'https://playinboss.com',           type: 'allPanel' },
  { url: 'https://playinmatch99.com',        type: 'allPanel' },
  { url: 'https://www.guru365.io',           type: 'allPanel' },
  { url: 'https://www.onex777.com',          type: 'allPanel' },
  { url: 'https://mahiplay.club',            type: 'allPanel' },
  { url: 'https://khelking.buzz',            type: 'allPanel' },
  { url: 'https://www.vipking.site',         type: 'allPanel' },
  { url: 'https://ult.regibet365.live',      type: 'allPanel' },
  { url: 'https://paribook247.pro',          type: 'allPanel' },
  { url: 'https://govinda247.pro',           type: 'allPanel' },
  { url: 'https://www.mahakal365.com',       type: 'allPanel' },
  { url: 'https://www.funbuzz9.in',          type: 'allPanel' },
  { url: 'https://exchbet365.live',          type: 'betexch' },
  { url: 'https://gamexch.com',              type: 'allPanel' },
  { url: 'https://bsf111.com',               type: 'bsf111'   },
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
