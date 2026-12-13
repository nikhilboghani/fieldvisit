import { database } from "./db.js";
import { migrations } from "./database-migrations.js";
import { Prisma } from "./generated/prisma/client.js";

// Migrator and readiness handler share the migration markers. All SQL fragments are source constants.
const migrationMarkers = Prisma.join(
  migrations.map(([, marker]) => Prisma.sql`(${Prisma.raw(marker)})`),
  " union all ",
);

export async function databaseReady() {
  const [check] = await database().$queryRaw<{ ready: boolean }[]>`
    select current_user = 'fieldvisit_app'
      and row_security_active('fieldvisit.visits')
      and row_security_active('fieldvisit.visit_photos')
      and row_security_active('fieldvisit.followups')
      and row_security_active('fieldvisit.evidence_preservation_holds')
      and (select bool_and(applied) from (${migrationMarkers}) as migration_status)
      as ready
  `;
  return check?.ready === true;
}
