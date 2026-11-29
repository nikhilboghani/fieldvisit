import type { EntityKind } from "@fieldvisit/contracts";
import { transaction, type Database } from "../../db.js";
import {
  choose,
  email,
  HttpError,
  int,
  requireWrite,
  str,
  type User,
} from "../../http.js";
import * as records from "./directory.repository.js";

export async function save(
  kind: EntityKind,
  body: Record<string, unknown>,
  user: User,
  id?: number,
) {
  requireWrite(user, records.ownerOnly[kind]);
  return transaction(async (db) => {
    const previous = id
      ? await records.find(db, kind, id, user, true)
      : undefined;
    const name = str(body.name, "Name");
    switch (kind) {
      case "branches":
        return records.save(
          db,
          user,
          {
            kind,
            data: { name, address: str(body.address, "Address", 500, false) },
          },
          id,
        );
      case "employees":
      case "customers": {
        const branch = await records.find(
          db,
          "branches",
          int(body.branch_id, "Branch"),
          user,
        );
        const status = choose(
          body.status ?? "Active",
          ["Active", "Inactive"],
          "Status",
        );
        const address = body.email ? email(body.email) : "";
        const phone = str(body.phone, "Phone", 40, false);
        if (
          previous &&
          "branch_id" in previous &&
          previous.branch_id !== branch.id
        ) {
          requireWrite(user, true);
          await ensureTransferAllowed(db, kind, previous.id, user);
        }
        const common = {
          name,
          email: address,
          phone,
          branch_id: branch.id,
          status,
        };
        return kind === "employees"
          ? records.save(
              db,
              user,
              {
                kind,
                data: {
                  ...common,
                  designation: str(body.designation, "Designation", 120, false),
                },
              },
              id,
            )
          : records.save(
              db,
              user,
              {
                kind,
                data: {
                  ...common,
                  contact: str(body.contact, "Contact", 150, false),
                },
              },
              id,
            );
      }
      case "locations": {
        const customer = await records.find(
          db,
          "customers",
          int(body.customer_id, "Customer"),
          user,
        );
        if (
          previous &&
          "customer_id" in previous &&
          previous.customer_id !== customer.id
        )
          throw new HttpError(
            400,
            "A location cannot move to a different customer.",
          );
        const latitude = coordinate(body.latitude, 90, "Latitude");
        const longitude = coordinate(body.longitude, 180, "Longitude");
        if ((latitude === null) !== (longitude === null))
          throw new HttpError(400, "Enter both latitude and longitude.");
        return records.save(
          db,
          user,
          {
            kind,
            data: {
              name,
              customer_id: customer.id,
              address: str(body.address, "Address", 500),
              latitude,
              longitude,
              radius: int(body.radius ?? 100, "Geofence radius", 5, 5000),
            },
          },
          id,
        );
      }
      case "workflows":
        return records.save(
          db,
          user,
          {
            kind,
            data: {
              name,
              description: str(body.description, "Description", 1000, false),
              duration: int(body.duration ?? 60, "Duration", 5, 1440),
              checklist: str(body.checklist, "Checklist", 5000, false),
            },
          },
          id,
        );
    }
  }, user.org_id);
}
async function ensureTransferAllowed(
  db: Database,
  kind: "employees" | "customers",
  id: number,
  user: User,
) {
  const pending = await db.visit.findFirst({
    where: {
      org_id: user.org_id,
      status: { in: ["Scheduled", "In progress"] },
      ...(kind === "employees"
        ? { employee_id: id }
        : { location: { customer_id: id } }),
    },
    select: { id: true },
  });
  if (pending)
    throw new HttpError(
      409,
      "Resolve active visits before moving this record to another branch.",
    );
}
function coordinate(value: unknown, limit: number, label: string) {
  if (value === "" || value == null) return null;
  const number = Number(value);
  if (
    (typeof value !== "number" && typeof value !== "string") ||
    !Number.isFinite(number) ||
    Math.abs(number) > limit
  )
    throw new HttpError(400, label + " is invalid.");
  return number;
}
