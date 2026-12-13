import { database, transaction, type Database } from "../../db.js";

async function processOrganizationRetention(db: Database, orgId: number, days: number) {
  const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const expired = await db.visitPhoto.findMany({
    where: {
      org_id: orgId,
      created_at: { lt: cutoff },
      visit: { preservation_holds: { none: { status: "Active" } }, status: { in: ["Completed", "Cancelled", "Missed"] } },
    },
    select: { id: true, visit_id: true },
  });
  if (!expired.length) return 0;
  const visitIds = [...new Set(expired.map((row) => row.visit_id))];
  await db.activity.createMany({
    data: visitIds.map((visit_id) => ({
      org_id: orgId,
      visit_id,
      actor: "FieldVisit automation",
      action: "Evidence retention applied",
      details: `${expired.filter((row) => row.visit_id === visit_id).length} evidence file(s) removed after the configured retention period.`,
    })),
  });
  await db.visitPhoto.deleteMany({ where: { org_id: orgId, id: { in: expired.map((row) => row.id) } } });
  return expired.length;
}

export async function processEvidenceRetention() {
  const organizations = await database().organization.findMany({ select: { id: true, evidence_retention_days: true } });
  let removed = 0;
  for (const organization of organizations)
    removed += await transaction((db) => processOrganizationRetention(db, organization.id, organization.evidence_retention_days), organization.id);
  return removed;
}
