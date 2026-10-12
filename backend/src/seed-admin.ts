import bcrypt from 'bcryptjs';
import { connectDB } from './config/db';
import { UserModel } from './users/user.model';
import mongoose from 'mongoose';

const SALT_ROUNDS = 10;

const seedUsers = [
  { name: 'Super Admin', username: 'superadmin', password: 'SuperAdmin@123', role: 'SUPER_ADMIN' as const },
  { name: 'Admin User', username: 'admin', password: 'Admin@123', role: 'ADMIN' as const },
  { name: 'Test User One', username: 'testuser1', password: 'User@123', role: 'USER' as const },
  { name: 'Test User Two', username: 'testuser2', password: 'User@123', role: 'USER' as const },
];

const run = async (): Promise<void> => {
  await connectDB();

  for (const seedUser of seedUsers) {
    const existing = await UserModel.findOne({ username: seedUser.username });
    if (existing) {
      console.log(`⚠️  User "${seedUser.username}" already exists — skipping`);
      continue;
    }

    const passwordHash = await bcrypt.hash(seedUser.password, SALT_ROUNDS);
    await UserModel.create({
      name: seedUser.name,
      username: seedUser.username,
      passwordHash,
      role: seedUser.role,
      status: 'active',
    });

    console.log(`✅ Created ${seedUser.role}: ${seedUser.username} / ${seedUser.password}`);
  }

  await mongoose.disconnect();
  console.log('Done.');
};

run().catch((err) => {
  console.error('❌ Seed failed:', err);
  process.exit(1);
});
