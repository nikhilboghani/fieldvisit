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
  smsProvider: process.env.SMS_PROVIDER,
  twilioAccountSid: process.env.TWILIO_ACCOUNT_SID,
  twilioAuthToken: process.env.TWILIO_AUTH_TOKEN,
  twilioFromNumber: process.env.TWILIO_FROM_NUMBER,
  emailProvider: process.env.EMAIL_PROVIDER,
  resendApiKey: process.env.RESEND_API_KEY,
  emailFrom: process.env.EMAIL_FROM || "FieldVisit <notifications@example.com>",
  stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET,
  stripeSecretKey: process.env.STRIPE_SECRET_KEY,
  stripePrices: {
    starterMonthly: process.env.STRIPE_PRICE_STARTER_MONTHLY,
    growthMonthly: process.env.STRIPE_PRICE_GROWTH_MONTHLY,
    scaleMonthly: process.env.STRIPE_PRICE_SCALE_MONTHLY,
    starterAnnual: process.env.STRIPE_PRICE_STARTER_ANNUAL,
    growthAnnual: process.env.STRIPE_PRICE_GROWTH_ANNUAL,
    scaleAnnual: process.env.STRIPE_PRICE_SCALE_ANNUAL,
  },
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
