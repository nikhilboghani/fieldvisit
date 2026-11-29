import { createClient } from "@supabase/supabase-js";
import { requireAuthConfig } from "./config.js";
import { createDatabase } from "./db.js";
import { email, str } from "./http.js";
import { createWorkspace } from "./modules/auth/auth.repository.js";

async function seed() {
  const address = email(process.env.PLATFORM_ADMIN_EMAIL);
  const name = str(
    process.env.PLATFORM_ADMIN_NAME || "Platform administrator",
    "Name",
  );
  const password = process.env.PLATFORM_ADMIN_PASSWORD;
  const serviceKey = str(
    process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY,
    "Supabase service key",
    4096,
  );
  const databaseUrl = str(
    process.env.ADMIN_DATABASE_URL,
    "Administrator database URL",
    4096,
  );
  const { url, key } = requireAuthConfig();
  const auth = {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  };
  const admin = createClient(url, serviceKey, { auth });
  const client = createDatabase(databaseUrl, 1);
  try {
    await client.$transaction(
      async (db) => {
        const rows = await db.$queryRaw<
          { id: number; subject: string | null }[]
        >`
        select id,subject from fieldvisit.users where email=${address} for update
      `;
        const existing = rows[0];
        let id: number;
        if (existing) {
          if (!existing.subject)
            throw new Error("This email has a pending FieldVisit invitation.");
          const check = await admin.auth.admin.getUserById(existing.subject);
          if (
            check.error ||
            check.data.user?.email?.toLowerCase() !== address ||
            !check.data.user.email_confirmed_at
          )
            throw new Error(
              "The existing account did not match a verified Supabase identity.",
            );
          id = existing.id;
        } else {
          if (
            !password ||
            password.length < 12 ||
            password.length > 72 ||
            Buffer.byteLength(password) > 72
          )
            throw new Error(
              "Set a platform administrator password between 12 and 72 bytes.",
            );
          const created = await admin.auth.admin.createUser({
            email: address,
            password,
            email_confirm: true,
          });
          let identity = created.data.user;
          if (created.error) {
            if (
              !["email_exists", "user_already_exists"].includes(
                created.error.code || "",
              )
            )
              throw new Error(
                "Supabase could not create the platform administrator account.",
              );
            const signIn = await createClient(url, key, {
              auth,
            }).auth.signInWithPassword({ email: address, password });
            identity = signIn.data.user;
            if (!identity?.email_confirmed_at)
              throw new Error(
                "The Supabase account already exists. Supply its current password, or sign in to FieldVisit first.",
              );
            await admin.auth.admin.signOut(
              signIn.data.session!.access_token,
              "local",
            );
          }
          if (!identity)
            throw new Error("Supabase did not return the new account.");
          id = (
            await createWorkspace(
              db,
              name,
              address,
              identity.id,
              "FieldVisit Platform",
            )
          ).id;
        }
        await db.platformAdmin.createMany({
          data: [{ user_id: id }],
          skipDuplicates: true,
        });
      },
      { maxWait: 10_000, timeout: 30_000 },
    );
    console.log("Platform administrator access seeded.");
  } finally {
    await client.$disconnect();
  }
}
seed().catch((error) => {
  console.error(
    error instanceof Error
      ? error.message
      : "Unable to seed the platform administrator.",
  );
  process.exitCode = 1;
});
