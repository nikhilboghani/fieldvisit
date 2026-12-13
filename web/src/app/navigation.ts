import {
  Building2,
  CalendarDays,
  ChartColumn,
  ClipboardList,
  House,
  MapPin,
  Settings,
  CreditCard,
  Shield,
  Users,
  Workflow,
} from "lucide-react";
import type { Editable, EntityFormKind } from "../forms";
import type { SessionUser, Visit, VisitStatus } from "@fieldvisit/contracts";
import { hasField, hasSection, type SectionKey } from "@fieldvisit/contracts/permissions";
import { matchRoutes, type RouteObject } from "react-router";

export type Page =
  | "overview"
  | "visits"
  | "my-visits"
  | "calendar"
  | "followups"
  | "customers"
  | "employees"
  | "workflows"
  | "reports"
  | "settings"
  | "platform";
export type Filters = {
  status?: VisitStatus | "";
  date?: string;
  review?: boolean;
  search?: string;
};
export const visitStatuses = ["Scheduled", "In progress", "Completed", "Missed", "Cancelled"] as const satisfies readonly VisitStatus[];
export type Open = (kind: EntityFormKind, record?: Editable) => void;
export type VisitLink = (visit?: Visit) => void;
export type NewVisit = (prefill?: string) => void;
export type ModalState =
  | { kind: "newVisit"; prefill?: string; locationId?: number; returnFrom?: Visit; returnInstructions?: string; followupId?: number }
  | { kind: EntityFormKind; record?: Editable }
  | { kind: "invitation"; link: string };

export const navigation: [string, [Page, string, typeof House][]][] = [
  [
    "Workspace",
    [
      ["overview", "Overview", House],
      ["visits", "Visits", ClipboardList],
      ["my-visits", "My visits", MapPin],
      ["calendar", "Calendar", CalendarDays],
      ["followups", "Follow-ups", MapPin],
    ],
  ],
  [
    "Management",
    [
      ["customers", "Customers", Building2],
      ["employees", "Employees", Users],
      ["workflows", "Visit types", Workflow],
      ["reports", "Reports", ChartColumn],
      ["settings", "Settings", Settings],
    ],
  ],
  ["Platform", [["platform", "Platform admin", Shield]]],
];
export const pageLabels = Object.fromEntries(
  navigation.flatMap(([, items]) => items.map(([key, label]) => [key, label])),
);
const pageSection: Partial<Record<Page, SectionKey>> = {
  overview: "visits",
  calendar: "visits",
  visits: "visits",
  "my-visits": "assignments",
  followups: "followups",
  customers: "customers",
  employees: "employees",
  workflows: "workflows",
  reports: "reports",
};

export function canOpenPage(user: SessionUser, page: Page) {
  if (page === "platform") return user.platform_admin;
  if (page === "my-visits" && user.employee_id === null) return false;
  const section = pageSection[page];
  return section === undefined || hasSection(user, section);
}
export const pagePaths: Record<Page, string> = {
  overview: "/dashboard",
  visits: "/visits",
  "my-visits": "/my-visits",
  calendar: "/calendar",
  followups: "/follow-ups",
  customers: "/customers",
  employees: "/employees",
  workflows: "/visit-types",
  reports: "/reports",
  settings: "/settings",
  platform: "/platform",
};

export const settingPaths = {
  company: "/settings/company",
  branches: "/settings/branches",
  policies: "/settings/visit-policies",
  team: "/settings/team-access",
  permissions: "/settings/roles-and-permissions",
  billing: "/settings/billing",
  account: "/settings/account",
} as const;
export type Setting = keyof typeof settingPaths;
export const signInPath = "/sign-in";
export const visitPath = (id: number) => pagePaths.visits + "/" + id;
export const customerPath = (id: number) => pagePaths.customers + "/" + id;
export function canOpenSetting(user: SessionUser, setting: Setting) {
  if (setting === "account") return true;
  if (user.role === "technician") return false;
  if (setting === "team" || setting === "permissions") return user.role === "owner";
  if (setting === "billing") return user.role === "owner";
  if (setting === "policies") return hasSection(user, "workflows") || hasField(user, "siteGeofence");
  return hasSection(user, setting);
}
export function firstSetting(user: SessionUser) {
  return (Object.keys(settingPaths) as Setting[]).find((setting) => canOpenSetting(user, setting)) ?? "account";
}
export function homePath(user: SessionUser) {
  if (user.role === "technician") return pagePaths["my-visits"];
  const entry = navigation.flatMap(([, items]) => items).find(([page]) => canOpenPage(user, page));
  return entry ? pagePaths[entry[0]] : settingPaths.account;
}

type RouteHandle =
  | { kind: "home" }
  | { kind: "sign-in" }
  | { kind: "visit" }
  | { kind: "customer" }
  | { kind: "page"; page: Page; setting?: Setting }
  | { kind: "redirect"; to: string };
export type AppRoute = Exclude<RouteHandle, { kind: "visit" | "customer" }>
  | { kind: "missing" }
  | { kind: "visit"; id: number }
  | { kind: "customer"; id: number };

const aliases = {
  "/overview": pagePaths.overview,
  "/followups": pagePaths.followups,
  "/workflows": pagePaths.workflows,
  "/settings/team": settingPaths.team,
  "/settings/policies": settingPaths.policies,
  "/settings/permissions": settingPaths.permissions,
};
const definitions: (RouteObject & { handle: RouteHandle })[] = [
  { path: "/", handle: { kind: "home" } },
  { path: signInPath, handle: { kind: "sign-in" } },
  { path: pagePaths.visits + "/:id", handle: { kind: "visit" } },
  { path: pagePaths.customers + "/:id", handle: { kind: "customer" } },
  ...(Object.keys(pagePaths) as Page[]).map((page) => ({
    path: pagePaths[page], handle: { kind: "page" as const, page },
  })),
  ...(Object.keys(settingPaths) as Setting[]).map((setting) => ({
    path: settingPaths[setting], handle: { kind: "page" as const, page: "settings" as const, setting },
  })),
  ...Object.entries(aliases).map(([path, to]) => ({ path, handle: { kind: "redirect" as const, to } })),
];

export function matchAppRoute(pathname: string): AppRoute {
  const match = matchRoutes(definitions, pathname)?.at(-1);
  const handle: RouteHandle | undefined = match?.route.handle;
  if (!handle) return { kind: "missing" };
  if (handle.kind === "visit" || handle.kind === "customer") {
    const raw = match?.params.id ?? "";
    const id = Number(raw);
    return /^[1-9]\d*$/.test(raw) && Number.isSafeInteger(id) ? { kind: handle.kind, id } : { kind: "missing" };
  }
  if (handle.kind === "home" || handle.kind === "sign-in") return { kind: handle.kind };
  return handle;
}

export function legacyPath(hash: string) {
  const [page, setting, extra] = hash.slice(1).split("/");
  if (extra !== undefined) return undefined;
  if (page === "settings" && setting && Object.hasOwn(settingPaths, setting)) return settingPaths[setting as Setting];
  if (setting !== undefined) return undefined;
  if (page === "dashboard") return pagePaths.overview;
  return Object.hasOwn(pagePaths, page) ? pagePaths[page as Page] : undefined;
}

export function internalLocation(value: unknown) {
  if (typeof value !== "string" || !value.startsWith("/")) return undefined;
  try {
    const url = new URL(value, location.origin);
    if (url.origin !== location.origin || matchAppRoute(url.pathname).kind === "sign-in") return undefined;
    return { pathname: url.pathname, search: url.search };
  } catch {
    return undefined;
  }
}

export function readVisitFilters(search: string): Filters {
  const params = new URLSearchParams(search);
  const status = visitStatuses.find((entry) => entry === params.get("status"));
  const date = params.get("date") ?? "";
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(date) && !date.startsWith("0000") &&
    new Date(date + "T00:00:00Z").toJSON()?.slice(0, 10) === date;
  return { status, date: validDate ? date : undefined, review: params.get("review") === "true", search: (params.get("search") ?? "").slice(0, 150) };
}

export function visitsLocation(pathname: string, filters: Filters) {
  const params = new URLSearchParams();
  if (filters.status) params.set("status", filters.status);
  if (filters.date) params.set("date", filters.date);
  if (filters.review) params.set("review", "true");
  if (filters.search) params.set("search", filters.search);
  return { pathname, search: params.toString() };
}
