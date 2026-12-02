import type { PageResult, VisitStatus } from "@fieldvisit/contracts";
import type { Database } from "../../db.js";
import type { Prisma } from "../../generated/prisma/client.js";
import { hasSection } from "@fieldvisit/contracts/permissions";
import { calendarDate, choose, int, str, type User } from "../../http.js";

const statuses = ["Scheduled", "In progress", "Completed", "Missed", "Cancelled"] as const satisfies readonly VisitStatus[];

export function visitQuery(query: Record<string, unknown>) {
  return {
    page: int(query.page ?? 1, "Page", 1, 1_000_000),
    pageSize: int(query.page_size ?? 25, "Page size", 1, 100),
    date: query.date === undefined ? undefined : calendarDate(query.date, "Visit date"),
    status: query.status === undefined ? undefined : choose(query.status, statuses, "Visit status"),
    review: query.review === undefined ? false : choose(query.review, ["true", "false"], "Needs review") === "true",
    search: str(query.search, "Search", 150, false),
  };
}

export type VisitQuery = ReturnType<typeof visitQuery>;

export async function visitFilters(db: Database, query: VisitQuery, user: User): Promise<Prisma.VisitWhereInput> {
  const where: Prisma.VisitWhereInput = {};
  if (query.date) {
    const [window] = await db.$queryRaw<{ start: Date; end: Date }[]>`
      select ${query.date}::date::timestamp at time zone ${user.timezone} as start,
        (${query.date}::date + 1)::timestamp at time zone ${user.timezone} as end
    `;
    where.scheduled_at = { gte: window.start, lt: window.end };
  }
  if (query.status) where.status = query.status;
  if (query.review) where.AND = [{ OR: [
    { review: { in: ["Pending review", "Investigating"] } },
    { verification: "Location pending review" },
  ] }];
  if (query.search) {
    const term = { contains: query.search.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" as const };
    const customer: Prisma.CustomerWhereInput[] = [{ name: term }];
    if (hasSection(user, "customers")) customer.push({ customer_code: term }, { category: term });
    where.OR = [
      { work_order_reference: term },
      { employee: { name: term } },
      { workflow: { name: term } },
      { location: { OR: [{ name: term }, { address: term }, { customer: { OR: customer } }] } },
    ];
  }
  return where;
}

export async function visitPage<T>(
  db: Database,
  where: Prisma.VisitWhereInput,
  query: VisitQuery,
  load: (page: { skip: number; take: number }) => Promise<T[]>,
): Promise<PageResult<T>> {
  const total = await db.visit.count({ where });
  const page = Math.min(query.page, Math.max(1, Math.ceil(total / query.pageSize)));
  return { items: await load({ skip: (page - 1) * query.pageSize, take: query.pageSize }), page, pageSize: query.pageSize, total };
}
