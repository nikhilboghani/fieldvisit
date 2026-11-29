import type { DirectoryRows, EntityKind } from "@fieldvisit/contracts";
import type { Database } from "../../db.js";
import { Prisma } from "../../generated/prisma/client.js";
import { HttpError, type User } from "../../http.js";

export const ownerOnly = {
  branches: true,
  employees: true,
  customers: false,
  locations: false,
  workflows: true,
} satisfies Record<EntityKind, boolean>;

const tables = {
  branches: Prisma.sql`fieldvisit.branches`,
  employees: Prisma.sql`fieldvisit.employees`,
  customers: Prisma.sql`fieldvisit.customers`,
  locations: Prisma.sql`fieldvisit.locations`,
  workflows: Prisma.sql`fieldvisit.workflows`,
} satisfies Record<EntityKind, Prisma.Sql>;

const orderBy = [{ name: "asc" }, { id: "asc" }] as const;
async function findRows<K extends EntityKind>(
  db: Database,
  kind: K,
  user: User,
  id?: number,
): Promise<DirectoryRows[K][]> {
  const where = { org_id: user.org_id, ...(id === undefined ? {} : { id }) };
  const branch = user.branch_id ?? undefined;
  const take = id === undefined ? undefined : 1;
  const options = { orderBy: [...orderBy], take };
  // Employee and customer status values are constrained by the SQL schema.
  let rows;
  switch (kind) {
    case "branches":
      if (branch !== undefined && id !== undefined && id !== branch) return [];
      rows = await db.branch.findMany({
        where: { ...where, id: id ?? branch },
        ...options,
      });
      break;
    case "employees":
      rows = await db.employee.findMany({
        where: { ...where, branch_id: branch },
        ...options,
      });
      break;
    case "customers":
      rows = await db.customer.findMany({
        where: { ...where, branch_id: branch },
        ...options,
      });
      break;
    case "locations":
      rows = await db.location.findMany({
        where: {
          ...where,
          customer: branch === undefined ? undefined : { branch_id: branch },
        },
        ...options,
      });
      break;
    case "workflows":
      rows = await db.workflow.findMany({ where, ...options });
      break;
  }
  return rows as DirectoryRows[K][];
}
export const list = <K extends EntityKind>(db: Database, kind: K, user: User) =>
  findRows(db, kind, user);

export async function find<K extends EntityKind>(
  db: Database,
  kind: K,
  id: number,
  user: User,
  lock = false,
) {
  const [row] = await findRows(db, kind, user, id);
  if (!row) throw new HttpError(404, "Record not found.");
  if (!lock) return row;
  await db.$queryRaw`select id from ${tables[kind]} where org_id=${user.org_id} and id=${id} for update`;
  const [locked] = await findRows(db, kind, user, id);
  if (!locked) throw new HttpError(404, "Record not found.");
  return locked;
}

type Write = {
  [K in EntityKind]: { kind: K; data: Omit<DirectoryRows[K], "id" | "org_id"> };
}[EntityKind];
export function save(db: Database, user: User, record: Write, id?: number) {
  const org_id = user.org_id;
  const where = id === undefined ? undefined : { id, org_id };
  const select = { id: true } as const;
  switch (record.kind) {
    case "branches":
      return where
        ? db.branch.update({ where, data: record.data, select })
        : db.branch.create({ data: { ...record.data, org_id }, select });
    case "employees":
      return where
        ? db.employee.update({ where, data: record.data, select })
        : db.employee.create({ data: { ...record.data, org_id }, select });
    case "customers":
      return where
        ? db.customer.update({ where, data: record.data, select })
        : db.customer.create({ data: { ...record.data, org_id }, select });
    case "locations":
      return where
        ? db.location.update({ where, data: record.data, select })
        : db.location.create({ data: { ...record.data, org_id }, select });
    case "workflows":
      return where
        ? db.workflow.update({ where, data: record.data, select })
        : db.workflow.create({ data: { ...record.data, org_id }, select });
  }
}
