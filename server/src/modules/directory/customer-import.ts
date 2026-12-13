import { parse } from "csv-parse/sync";
import type { CustomerImportPreview } from "@fieldvisit/contracts";
import type { CustomerImportRecord } from "@fieldvisit/contracts";
import type { Prisma } from "../../generated/prisma/client.js";
import { transaction } from "../../db.js";
import { email, fieldError, HttpError, int, str, validateField, type User } from "../../http.js";
import { coordinate, directoryCode, phoneNumber } from "./directory.service.js";
import * as directory from "./directory.repository.js";
import { assertEditableFields, requireSection } from "../workspace/access.js";
import { workspaceDefaults } from "../workspace/settings.service.js";

const columns = ["name", "contact", "email", "phone", "location", "address", "latitude", "longitude",
  "site_contact_name", "site_contact_phone", "arrival_instructions", "customer_code", "category", "operating_hours"];
const normalize = (name: string) => name.trim().toLowerCase();
const entryKey = (row: { customer_code: string | null; name: string }) => row.customer_code ? `code:${row.customer_code}` : `name:${normalize(row.name)}`;

function readRows(value: unknown) {
  const text = validateField("csv", () => str(value, "CSV file", 48_000));
  if (Buffer.byteLength(text) > 48_000) throw fieldError("csv", "Choose a CSV file up to 48 KB.");
  let parsed: { record: string[]; info: { lines: number } }[];
  try {
    // The array overload does not describe the record wrapper returned by info: true.
    parsed = parse(text, { bom: true, trim: true, skip_empty_lines: true, info: true, to: 102 }) as unknown as typeof parsed;
  } catch (error) {
    const line = error && typeof error === "object" && "lines" in error && Number.isSafeInteger(error.lines) ? ` on line ${error.lines}` : "";
    throw fieldError("csv", `The CSV format is invalid${line}. Check quotes and column counts.`);
  }
  const [header, ...rows] = parsed;
  const names = header?.record.map(normalize) ?? [];
  if (!names.includes("name") || names.some((name) => !columns.includes(name)) || new Set(names).size !== names.length)
    throw fieldError("csv", "Use the template column names. The name column is required.");
  if (rows.length === 0 || rows.length > 100) throw fieldError("csv", "Include 1–100 customers in each file.");
  return rows.map(({ record, info }) => ({
    line: info.lines,
    values: Object.fromEntries(names.map((name, index) => [name, record[index]])),
  }));
}

export function importCustomers(user: User, body: Record<string, unknown>): Promise<CustomerImportPreview> {
  requireSection(user, "customers", "import");
  const rows = readRows(body.csv);
  for (const { values } of rows) {
    const populated = Object.fromEntries(Object.entries(values).filter(([, value]) => value));
    assertEditableFields(user, "customers", populated, "add");
    assertEditableFields(user, "locations", populated, "add");
  }
  const branchId = validateField("branch_id", () => int(body.branch_id, "Branch"));
  return transaction(async (db) => {
    const branch = await directory.find(db, "branches", branchId, user, body.confirm === true);
    const existing = await db.customer.findMany({ where: { org_id: user.org_id }, select: { name: true, branch_id: true, customer_code: true } });
    const seenNames = new Set(existing.filter((row) => row.branch_id === branchId).map((row) => normalize(row.name)));
    const seenCodes = new Set(existing.map((row) => row.customer_code).filter(Boolean));
    const prepared = rows.map(({ line, values }) => {
      const errors: string[] = [];
      function check<T>(validate: () => T, fallback: T): T {
        try {
          return validate();
        } catch (error) {
          if (!(error instanceof HttpError)) throw error;
          errors.push(error.message);
          return fallback;
        }
      }
      const name = check(() => str(values.name, "Customer name"), values.name || "");
      const customer_code = check(() => directoryCode(values.customer_code, "customer_code", "Customer code"), null);
      const category = check(() => str(values.category, "Category", 60, false), "");
      const contact = check(() => str(values.contact, "Contact", 150, false), "");
      const address = check(() => str(values.address, "Site address", 500, false), "");
      const location = check(() => str(values.location, "Site name", 150, false), "");
      const phone = check(() => phoneNumber(values.phone), "");
      const addressEmail = check(() => values.email ? email(values.email) : "", "");
      const latitude = check(() => coordinate(values.latitude, 90, "Latitude"), null);
      const longitude = check(() => coordinate(values.longitude, 180, "Longitude"), null);
      const site = {
        site_contact_name: check(() => str(values.site_contact_name, "On-site contact", 150, false), ""),
        site_contact_phone: check(() => phoneNumber(values.site_contact_phone), ""),
        arrival_instructions: check(() => str(values.arrival_instructions, "Arrival instructions", 1500, false), ""),
        operating_hours: check(() => str(values.operating_hours, "Operating hours", 300, false), ""),
      };
      if ((latitude === null) !== (longitude === null)) errors.push("Enter both latitude and longitude.");
      if ((location || address || latitude !== null || longitude !== null || Object.values(site).some(Boolean)) && (!location || !address))
        errors.push("Enter both a site name and address when importing a location.");
      const key = normalize(name);
      if (customer_code && seenCodes.has(customer_code)) errors.push("This customer code already appears in the file or workspace.");
      if (!customer_code && key && seenNames.has(key)) errors.push("This customer name already appears in the file or selected branch. Use a unique code for a separate customer with the same name.");
      if (customer_code) seenCodes.add(customer_code);
      if (key) seenNames.add(key);
      return { line, name, customer_code, category, contact, email: addressEmail, phone, address, location, latitude, longitude, site, errors };
    });
    const preview = prepared.map(({ line, name, location, errors }) => ({ line, name, location, errors }));
    const failed = prepared.filter((row) => row.errors.length).length;
    const importRow = await db.customerImport.create({
      data: {
        org_id: user.org_id,
        requested_by: user.id,
        branch_id: branch.id,
        status: body.confirm === true && failed ? "Failed" : body.confirm === true ? "Completed" : "Preview",
        imported_count: 0,
        failed_count: failed,
        rows: preview as unknown as Prisma.InputJsonValue,
      },
      select: { id: true },
    });
    if (body.confirm !== true || failed) return { imported: 0, import_id: importRow.id, status: failed ? "Failed" : "Preview", rows: preview };
    const created = await db.customer.createManyAndReturn({
      data: prepared.map(({ name, customer_code, category, contact, email, phone }) => ({ org_id: user.org_id, branch_id: branchId, name, customer_code, category, contact, email, phone })),
      select: { id: true, name: true, customer_code: true },
    });
    const ids = new Map(created.map((row) => [entryKey(row), row.id]));
    const locations = prepared.filter((row) => row.location);
    if (locations.length) {
      const { default_geofence_radius } = await workspaceDefaults(db, user.org_id);
      await db.location.createMany({
      data: locations.map(({ name, customer_code, address, location, latitude, longitude, site }) => ({
        org_id: user.org_id, customer_id: ids.get(entryKey({ name, customer_code }))!, name: location, address, latitude, longitude, radius: default_geofence_radius, ...site,
      })),
      });
    }
    await db.customerImport.update({ where: { id: importRow.id, org_id: user.org_id }, data: { imported_count: created.length } });
    return { imported: created.length, import_id: importRow.id, status: "Completed", rows: preview };
  }, user.org_id);
}

export function listCustomerImports(user: User): Promise<CustomerImportRecord[]> {
  requireSection(user, "customers", "import");
  return transaction(async (db) => {
    const rows = await db.customerImport.findMany({
      where: { org_id: user.org_id, ...(user.branch_id === null ? {} : { branch_id: user.branch_id }) },
      orderBy: [{ created_at: "desc" }, { id: "desc" }],
      take: 50,
      include: { branch: { select: { name: true } } },
    });
    return rows.map((row) => ({
      id: row.id, branch_id: row.branch_id, branch: row.branch.name,
      status: row.status as CustomerImportRecord["status"], imported: row.imported_count,
      failed: row.failed_count, created_at: row.created_at.toISOString(),
    }));
  }, user.org_id);
}
