import { config as loadEnv } from "dotenv";
import { fileURLToPath } from "node:url";

loadEnv({
  path: fileURLToPath(new URL("../.env", import.meta.url)),
  quiet: true,
});

export const config = {
  port: Number(process.env.PORT || 3001),
  host: process.env.HOST || "127.0.0.1",
  databaseUrl: process.env.DATABASE_URL,
  databasePoolSize: Number(process.env.DATABASE_POOL_SIZE || 5),
  supabaseUrl: process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL,
  supabaseKey:
    process.env.SUPABASE_PUBLISHABLE_KEY ??
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  appOrigin: process.env.APP_ORIGIN || "http://127.0.0.1:5173",
  geocodingKey: process.env.GEOAPIFY_API_KEY,
  secure: process.env.NODE_ENV === "production",
  proxy: process.env.TRUST_PROXY === "1",
};

export function requireAuthConfig() {
  if (!config.supabaseUrl || !config.supabaseKey) {
    throw Object.assign(
      new Error(
        "Configure the Supabase URL and publishable key before signing in.",
      ),
      { status: 503 },
    );
  }
  return { url: config.supabaseUrl, key: config.supabaseKey };
}
