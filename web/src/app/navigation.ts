import {
  Building2,
  CalendarDays,
  ChartColumn,
  ClipboardList,
  House,
  MapPin,
  Settings,
  Shield,
  Users,
  Workflow,
} from "lucide-react";
import type { Editable, EntityFormKind } from "../forms";
import type { Visit, VisitStatus } from "@fieldvisit/contracts";

export type Page =
  | "overview"
  | "visits"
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
};
export type Open = (kind: EntityFormKind, record?: Editable) => void;
export type VisitLink = (visit?: Visit) => void;
export type NewVisit = (prefill?: string) => void;
export type ModalState =
  | { kind: "newVisit"; prefill?: string }
  | { kind: "detail"; id: number }
  | { kind: EntityFormKind; record?: Editable }
  | { kind: "invitation"; link: string };

export const navigation: [string, [Page, string, typeof House][]][] = [
  [
    "Workspace",
    [
      ["overview", "Overview", House],
      ["visits", "Visits", ClipboardList],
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
export const route = (): Page =>
  Object.hasOwn(pageLabels, location.hash.slice(1))
    ? (location.hash.slice(1) as Page)
    : "overview";
