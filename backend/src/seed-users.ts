import bcrypt from 'bcryptjs';
import { connectDB } from './config/db';
import { UserModel } from './users/user.model';
import { SavedUrlModel } from './urls/url.model';
import mongoose from 'mongoose';

const SALT_ROUNDS = 10;
const START = 12;
const END = 50;

// Copy all URLs from this existing user to the new ones
const TEMPLATE_USERNAME = 'user3';

const run = async (): Promise<void> => {
  await connectDB();

  // Get template user's URLs to copy to new users
  const templateUser = await UserModel.findOne({ username: TEMPLATE_USERNAME });
  if (!templateUser) {
    console.error(`❌ Template user "${TEMPLATE_USERNAME}" not found`);
    process.exit(1);
  }
  const templateUrls = await SavedUrlModel.find({ userId: templateUser._id });
  console.log(`📋 Template: ${TEMPLATE_USERNAME} has ${templateUrls.length} URLs to copy\n`);

  let createdUsers = 0;
  let skippedUsers = 0;
  let addedUrls = 0;

  for (let i = START; i <= END; i++) {
    const username = `User${i}`;
    const password = `User${i}@`;
    const name = `User${i}`;

    // Create user
    const existing = await UserModel.findOne({ username });
    if (existing) {
      console.log(`⚠️  User "${username}" already exists — skipping`);
      skippedUsers++;
    } else {
      const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
      const newUser = await UserModel.create({
        name,
        username,
        passwordHash,
        role: 'USER',
        status: 'active',
      });
      console.log(`✅ Created: ${username} / ${password}`);
      createdUsers++;

      // Copy all URLs from template user
      for (const urlDoc of templateUrls) {
        await SavedUrlModel.create({
          userId: newUser._id,
          type: urlDoc.type,
          url: urlDoc.url,
        });
        addedUrls++;
      }
      console.log(`   └─ Added ${templateUrls.length} URLs`);
    }
  }

  console.log(`\n✅ Done!`);
  console.log(`   Users created: ${createdUsers}`);
  console.log(`   Users skipped: ${skippedUsers}`);
  console.log(`   URLs added: ${addedUrls}`);

  await mongoose.disconnect();
};

run().catch((err) => {
  console.error('❌ Seed failed:', err);
  process.exit(1);
});
