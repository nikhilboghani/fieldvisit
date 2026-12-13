import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type Prisma } from "./generated/prisma/client.js";
import { config } from "./config.js";
import { HttpError } from "./http.js";

export type Database = Prisma.TransactionClient;

export function createDatabase(connectionString: string, max = 5) {
  return new PrismaClient({ adapter: new PrismaPg({ connectionString, max }) });
}

const client = config.databaseUrl
  ? createDatabase(config.databaseUrl, config.databasePoolSize)
  : undefined;

export function database(): PrismaClient {
  if (!client)
    throw new HttpError(
      503,
      "Set DATABASE_URL and apply the database migration before opening a workspace.",
    );
  return client;
}

export async function disconnectDatabase() {
  await client?.$disconnect();
}

export function setTenant(db: Database, orgId: number) {
  return db.$queryRaw`select set_config('fieldvisit.org_id', ${String(orgId)}, true)`;
}

export function transaction<T>(
  run: (db: Database) => Promise<T>,
  orgId?: number,
): Promise<T> {
  return database().$transaction(
    async (db) => {
      if (orgId !== undefined) await setTenant(db, orgId);
      return run(db);
    },
    { maxWait: 10_000, timeout: 15_000 },
  );
}
