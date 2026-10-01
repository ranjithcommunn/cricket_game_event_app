import bcrypt from "bcryptjs";
import { connectDB } from "./config/db";
import { UserModel } from "./users/user.model";
import { SavedUrlModel } from "./urls/url.model";
import { UserSettingsModel } from "./settings/settings.model";
import mongoose from "mongoose";

const SALT_ROUNDS = 10;

// Existing users to rename → new username/name/password
const RENAME_MAP: { oldUsername: string; newIndex: number }[] = [
  { oldUsername: "testuser1", newIndex: 1 },
  { oldUsername: "testuser2", newIndex: 2 },
  { oldUsername: "user3",     newIndex: 3 },
  { oldUsername: "user4",     newIndex: 4 },
  { oldUsername: "user5",     newIndex: 5 },
  { oldUsername: "user6",     newIndex: 6 },
  { oldUsername: "user7",     newIndex: 7 },
  { oldUsername: "user8",     newIndex: 8 },
  { oldUsername: "user9",     newIndex: 9 },
  { oldUsername: "user10",    newIndex: 10 },
  { oldUsername: "user11",    newIndex: 11 },
];

// New users to create: User12 → User50
const CREATE_START = 12;
const CREATE_END = 50;

// Copy URLs from this user to all newly created users
const TEMPLATE_USERNAME = "user3";

const run = async (): Promise<void> => {
  await connectDB();

  // ── Step 1: Rename existing users ───────────────────────────────────────
  console.log("── Renaming existing users ──────────────────────────────────");
  for (const { oldUsername, newIndex } of RENAME_MAP) {
    const newUsername = `User${newIndex}`;
    const newPassword = `User${newIndex}@`;

    const user = await UserModel.findOne({ username: oldUsername });
    if (!user) {
      console.log(`⚠️  "${oldUsername}" not found — skipping rename`);
      continue;
    }

    user.username = newUsername;
    user.name = newUsername;
    user.passwordHash = await bcrypt.hash(newPassword, SALT_ROUNDS);
    user.refreshTokenHash = null; // force re-login with new credentials
    await user.save();
    console.log(`✅ Renamed: ${oldUsername} → ${newUsername} / ${newPassword}`);
  }

  // ── Step 2: Get template URLs ────────────────────────────────────────────
  console.log("\n── Fetching template URLs ───────────────────────────────────");
  const templateUser = await UserModel.findOne({ username: TEMPLATE_USERNAME });
  if (!templateUser) {
    // TEMPLATE_USERNAME was renamed — find by new name
    const renamed = RENAME_MAP.find((r) => r.oldUsername === TEMPLATE_USERNAME);
    if (!renamed) {
      console.error(`❌ Template user "${TEMPLATE_USERNAME}" not found after rename`);
      process.exit(1);
    }
  }
  // Find by new username after rename
  const renamedTemplate = RENAME_MAP.find((r) => r.oldUsername === TEMPLATE_USERNAME);
  const lookupUsername = renamedTemplate ? `User${renamedTemplate.newIndex}` : TEMPLATE_USERNAME;
  const templateUserDoc = await UserModel.findOne({ username: lookupUsername });
  if (!templateUserDoc) {
    console.error(`❌ Could not find template user "${lookupUsername}"`);
    process.exit(1);
  }
  const templateUrls = await SavedUrlModel.find({ userId: templateUserDoc._id });
  const templateSettings = await UserSettingsModel.findOne({ userId: templateUserDoc._id });
  console.log(`📋 ${lookupUsername} has ${templateUrls.length} URLs to copy`);
  console.log(`📋 Settings: stake=${templateSettings?.defaultStake}, direction=${templateSettings?.direction}, selectorKeys=${JSON.stringify(templateSettings?.selectorKeys)}\n`);

  // ── Step 3: Create new users User12–User50 ───────────────────────────────
  console.log("── Creating new users ───────────────────────────────────────");
  let createdUsers = 0;
  let skippedUsers = 0;
  let addedUrls = 0;

  for (let i = CREATE_START; i <= CREATE_END; i++) {
    const username = `User${i}`;
    const password = `User${i}@`;

    const existing = await UserModel.findOne({ username });
    if (existing) {
      console.log(`⚠️  "${username}" already exists — skipping`);
      skippedUsers++;
      continue;
    }

    const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
    const newUser = await UserModel.create({
      name: username,
      username,
      passwordHash,
      role: "USER",
      status: "active",
    });
    console.log(`✅ Created: ${username} / ${password}`);
    createdUsers++;

    for (const urlDoc of templateUrls) {
      await SavedUrlModel.create({
        userId: newUser._id,
        type: urlDoc.type,
        url: urlDoc.url,
      });
      addedUrls++;
    }

    // Copy settings (selectorKeys, defaultStake, direction) from template user
    await UserSettingsModel.create({
      userId: newUser._id,
      defaultStake: templateSettings?.defaultStake ?? 0,
      direction: templateSettings?.direction ?? 'up',
      game: templateSettings?.game ?? 'ball',
      selectorKeys: templateSettings?.selectorKeys ?? {},
    });

    console.log(`   └─ Added ${templateUrls.length} URLs + settings`);
  }

  console.log(`\n✅ All done!`);
  console.log(`   Existing users renamed: ${RENAME_MAP.length}`);
  console.log(`   New users created: ${createdUsers}`);
  console.log(`   New users skipped: ${skippedUsers}`);
  console.log(`   URLs added: ${addedUrls}`);

  await mongoose.disconnect();
};

run().catch((err) => {
  console.error("❌ Script failed:", err);
  process.exit(1);
});
