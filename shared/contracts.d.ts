export type Role = "owner" | "manager" | "viewer";
export interface SessionUser {
  id: number;
  org_id: number;
  name: string;
  email: string;
  role: Role;
  platform_admin: boolean;
  branch_id: number | null;
  organization: string;
  timezone: string;
}
export interface Branch {
  id: number;
  org_id: number;
  name: string;
  address: string;
}
export interface Employee {
  id: number;
  org_id: number;
  name: string;
  branch_id: number;
  email: string;
  phone: string;
  designation: string;
  status: "Active" | "Inactive";
}
export interface Customer {
  id: number;
  org_id: number;
  name: string;
  branch_id: number;
  email: string;
  phone: string;
  contact: string;
  status: "Active" | "Inactive";
}
export interface Location {
  id: number;
  org_id: number;
  name: string;
  customer_id: number;
  address: string;
  latitude: number | null;
  longitude: number | null;
  radius: number;
}
export interface Workflow {
  id: number;
  org_id: number;
  name: string;
  description: string;
  duration: number;
  checklist: string;
}
export type VisitStatus =
  "Scheduled" | "In progress" | "Completed" | "Missed" | "Cancelled";
export interface VisitRecord {
  id: number;
  org_id: number;
  branch_id: number;
  location_id: number;
  employee_id: number;
  workflow_id: number;
  previous_visit_id: number | null;
  checklist: string;
  scheduled_at: string;
  duration: number;
  priority: string;
  instructions: string;
  status: VisitStatus;
  outcome: string;
  verification: string;
  review: string;
  version: number;
}
export interface Visit extends VisitRecord {
  location: string;
  address: string;
  customer_id: number;
  customer: string;
  employee: string;
  workflow: string;
  branch: string;
}
export interface Activity {
  id: number;
  actor: string;
  action: string;
  at: string;
  details: string;
}
export interface Followup {
  id: number;
  org_id: number;
  visit_id: number;
  action: string;
  due: string;
  status: string;
  customer: string;
  location: string;
}
export interface TeamAccount {
  id: number;
  name: string;
  email: string;
  role: Role;
  branch_id: number | null;
  pending: boolean;
  status: "Active" | "Invited" | "Expired" | "Cancelled" | "Disabled";
  status: "Active" | "Invited" | "Expired" | "Cancelled" | "Disabled";
}
export interface DirectoryRows {
  branches: Branch;
  employees: Employee;
  customers: Customer;
  locations: Location;
  workflows: Workflow;
}
export type EntityKind = keyof DirectoryRows;
export type DirectoryData = { [K in EntityKind]: DirectoryRows[K][] };
export interface Workspace extends DirectoryData {
  user: SessionUser;
  visits: Visit[];
  followups: Followup[];
  users: TeamAccount[];
}

export interface PlatformOrganization {
  id: number;
  name: string;
  timezone: string;
  active_accounts: number;
}
export interface PlatformDetails {
  workspace: PlatformOrganization;
  usage: {
    branches: number;
    employees: number;
    customers: number;
    visits: number;
  };
  visits: { status: string; total: number }[];
  members: {
    id: number;
    name: string;
    email: string;
    role: Role;
    status: string;
  }[];
  recent_visits: {
    id: number;
    scheduled_at: string;
    visit_type: string;
    status: VisitStatus;
    outcome: string;
  }[];
}
