import type { Role } from "./contracts";

export type ConfigurableRole = Exclude<Role, "owner">;
export type FieldAction = "view" | "add" | "edit";
export type SectionAction = FieldAction | "delete" | "cancel" | "review" | "import" | "markRead";
export type SectionKey =
  | "visits" | "customers" | "employees" | "workflows" | "followups" | "reports"
  | "company" | "branches" | "notifications" | "assignments";
export type FieldKey =
  | "customerContact" | "customerEmail" | "customerPhone" | "siteContact" | "sitePhone"
  | "siteGeofence" | "employeeEmail" | "employeePhone" | "dispatchContact" | "dispatchPhone"
  | "visitGps" | "visitPhotos" | "visitSignatures";

export interface PermissionPolicy {
  sections: Record<SectionKey, SectionAction[]>;
  fields: Record<FieldKey, FieldAction[]>;
}
export interface PermissionUser { role: Role; permissions?: PermissionPolicy }
export const configurableRoles: ConfigurableRole[];
export const sections: Record<SectionKey, { label: string } & Partial<Record<Role, readonly SectionAction[]>>>;
export const fields: Record<FieldKey, { label: string; section: SectionKey }>;
export const permissionLabels: Record<SectionAction, string>;
export function requiredAction(action: SectionAction): SectionAction | undefined;
export function normalizeActions<Action extends SectionAction>(allowed: readonly Action[], stored?: unknown): Action[];
export function resolvePermissions(role: Role, stored?: unknown): PermissionPolicy;
export function hasSection(user: PermissionUser, section: SectionKey, action?: SectionAction): boolean;
export function hasField(user: PermissionUser, field: FieldKey, action?: FieldAction): boolean;
