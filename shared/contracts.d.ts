import type { ConfigurableRole, PermissionPolicy } from "./permissions";

export type Role = "owner" | "manager" | "viewer" | "technician";
export interface CompanyProfile {
  legal_name: string;
  industry: string;
  website: string;
  support_email: string;
  support_phone: string;
  address: string;
  city: string;
  region: string;
  postal_code: string;
  country: string;
  registration_number: string;
  tax_id: string;
}
export interface WorkspaceDefaults {
  default_visit_duration: number;
  default_geofence_radius: number;
  working_days: string[];
  working_hours: { start: string; end: string };
  early_checkin_minutes: number;
  late_grace_minutes: number;
  approval_policy: "Automatic approval" | "Manager review";
  evidence_retention_days: number;
  notification_preferences: { assignment: boolean; review: boolean; reschedule: boolean; reminder: boolean; followup: boolean };
}
export interface WorkspaceSubscription {
  plan: "starter" | "growth" | "scale";
  plan_label: string;
  status: "trialing" | "active" | "past_due" | "suspended" | "cancelled";
  trial_ends_at: string | null;
  renews_at: string | null;
  cancel_at: string | null;
  billing_grace_days: number;
  past_due_at: string | null;
  limits: { label: string; employees: number; branches: number; visitsPerMonth: number };
}
export interface BillingEvent {
  id: number;
  kind: string;
  status: "Recorded" | "Pending" | "Failed";
  amount_minor: number | null;
  currency: string;
  reason: string;
  occurred_at: string;
}
export interface BillingInvoice {
  id: number;
  status: string;
  amount_minor: number;
  currency: string;
  hosted_url: string;
  pdf_url: string;
  issued_at: string | null;
  due_at: string | null;
  paid_at: string | null;
  created_at: string;
}
export interface PlatformMetrics {
  organizations: { total: number; active: number; trialing: number; past_due: number; cancelled: number };
  active_employees: number;
  daily_active_employees: number;
  visits_last_30_days: number;
  completion_rate: number;
  missed_visits: number;
  exceptions: number;
  mrr_minor: number;
  payment_failures_30_days: number;
}
export interface ReportSchedule {
  id: number;
  frequency: "daily" | "weekly";
  report_kind: "visits" | "performance" | "exceptions";
  next_run: string;
  active: boolean;
}
export interface ReportExport {
  id: number;
  schedule_id: number | null;
  status: "Pending" | "Completed" | "Failed";
  error: string;
  created_at: string;
  completed_at: string | null;
}
export interface DataRequest {
  id: number;
  kind: "export" | "deletion";
  status: "Pending" | "Scheduled" | "Cancelled" | "Completed";
  reason: string;
  requested_by: string;
  requested_at: string;
  resolved_at: string | null;
  execute_after?: string | null;
}
export interface EvidencePreservationHold {
  id: number;
  visit_id: number;
  customer: string;
  location: string;
  scheduled_at: string;
  visit_status: VisitStatus;
  reason: string;
  status: "Active" | "Released";
  placed_by: string;
  placed_at: string;
  released_by: string | null;
  released_at: string | null;
}
export interface VisitRescheduleRequest {
  id: number;
  visit_id: number;
  customer: string;
  location: string;
  employee: string;
  current_scheduled_at: string;
  proposed_scheduled_at: string;
  reason: string;
  status: "Pending" | "Suggested" | "Approved" | "Rejected" | "Cancelled";
  requested_by: string;
  requested_at: string;
  review_reason: string;
}
export interface PageResult<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
}
export interface VisitNotification {
  id: number;
  visit_id: number;
  message: string;
  created_at: string;
  read_at: string | null;
}
export interface InboxPage extends PageResult<VisitNotification> {
  unread: number;
}
export interface SessionUser {
  id: number;
  org_id: number;
  name: string;
  email: string;
  role: Role;
  platform_admin: boolean;
  employee_id: number | null;
  branch_id: number | null;
  organization: string;
  timezone: string;
  permissions?: PermissionPolicy;
}
export interface DispatchContact {
  dispatch_contact_name: string;
  dispatch_phone: string;
}
export interface Branch extends DispatchContact {
  id: number;
  org_id: number;
  name: string;
  address: string;
  branch_code: string | null;
}
export interface Employee {
  id: number;
  org_id: number;
  name: string;
  branch_id: number;
  email: string;
  phone: string;
  designation: string;
  employee_code: string | null;
  reporting_manager_id: number | null;
  reporting_manager?: { id: number; name: string; role: Role; branch_id: number | null } | null;
  authorized_branch_ids?: number[];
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
  customer_code: string | null;
  category: string;
  status: "Active" | "Inactive";
}
export interface CustomerImportPreview {
  imported: number;
  import_id?: number;
  status?: "Preview" | "Completed" | "Failed";
  rows: { line: number; name: string; location: string; errors: string[] }[];
}
export interface CustomerImportRecord {
  id: number;
  branch_id: number;
  branch: string;
  status: "Preview" | "Completed" | "Failed";
  imported: number;
  failed: number;
  created_at: string;
}
export interface SiteArrival {
  site_contact_name: string;
  site_contact_phone: string;
  arrival_instructions: string;
  operating_hours: string;
}
export interface Location extends SiteArrival {
  id: number;
  org_id: number;
  name: string;
  customer_id: number;
  address: string;
  latitude: number | null;
  longitude: number | null;
  radius: number;
  status: "Active" | "Inactive";
}
export interface Workflow {
  id: number;
  org_id: number;
  name: string;
  description: string;
  duration: number;
  checklist: string;
  checklist_items: ChecklistItem[];
  default_priority: string;
  default_instructions: string;
  requires_photo: boolean;
  requires_signature: boolean;
}
export type ChecklistKind = "check" | "yes_no" | "text" | "number" | "select" | "multi_select" | "date";
export interface ChecklistItem {
  label: string;
  kind: ChecklistKind;
  required: boolean;
  unit?: string;
  min?: number;
  max?: number;
  options?: string[];
  evidence?: "photo" | "attachment";
  when?: { item: number; answer: boolean | string };
}
export type ChecklistAnswers = Record<string, string | string[] | number | boolean>;
export interface FollowupRequest {
  action: string;
  due: string;
}
export type VisitStatus =
  "Scheduled" | "In progress" | "Completed" | "Missed" | "Cancelled";
export interface VisitRescheduleSummary {
  id: number;
  status: "Pending" | "Suggested";
  proposed_scheduled_at: string;
  reason: string;
}
export interface VisitRecord {
  id: number;
  org_id: number;
  branch_id: number;
  location_id: number;
  employee_id: number;
  workflow_id: number;
  previous_visit_id: number | null;
  checklist: string;
  checklist_items: ChecklistItem[];
  checklist_exception: boolean;
  requires_photo: boolean;
  requires_signature: boolean;
  scheduled_at: string;
  duration: number;
  priority: string;
  instructions: string;
  work_order_reference: string;
  status: VisitStatus;
  outcome: string;
  verification: string;
  review: string;
  version: number;
  additional_employees?: { id: number; name: string }[];
  assignment_attention?: "Employee inactive";
  reschedule_request?: VisitRescheduleSummary;
}
export interface Visit extends VisitRecord {
  location: string;
  address: string;
  site: SiteArrival;
  customer_id: number;
  customer: string;
  employee: string;
  workflow: string;
  branch: string;
}
export type VisitReportRow = Pick<Visit,
  "id" | "customer_id" | "customer" | "location" | "address" | "employee_id" | "employee" | "scheduled_at"
  | "workflow" | "status" | "outcome" | "verification" | "review" | "work_order_reference" | "checklist_exception"
> & { customer_category: string; latitude: number | null; longitude: number | null };
export interface ReportSchedule {
  id: number;
  frequency: "daily" | "weekly";
  report_kind: "visits" | "performance" | "exceptions";
  next_run: string;
  active: boolean;
}
export interface ReportExport {
  id: number;
  schedule_id: number | null;
  status: "Pending" | "Completed" | "Failed";
  error: string;
  created_at: string;
  completed_at: string | null;
}
export interface EmployeeHistory {
  employee: Employee;
  metrics: {
    total: number;
    completed: number;
    missed: number;
    cancelled: number;
    scheduled: number;
    in_progress: number;
    exceptions: number;
    approved: number;
    pending_review: number;
    completion_rate: number;
  };
  visits: (VisitReportRow & { branch: string })[];
}
export type Assignment = Pick<
  Visit,
  | "id" | "scheduled_at" | "duration" | "priority" | "status"
  | "customer" | "location" | "address" | "site" | "workflow" | "instructions" | "checklist" | "checklist_items" | "work_order_reference"
  | "version" | "outcome" | "verification" | "review" | "requires_photo" | "requires_signature"
  | "additional_employees"
  | "reschedule_request"
> & { execution: VisitExecution; photos: VisitPhoto[]; dispatch: DispatchContact; site_pin_needed?: boolean };
export interface VisitPhoto {
  id: number;
  source: "camera" | "gallery" | "signature" | "attachment";
  created_at: string;
  captured_at?: string;
  sha256: string;
}
export interface LocationReading {
  recorded_at: string;
  captured_at?: string;
  arrival_timing?: "Early arrival" | "Late arrival";
  latitude?: number;
  longitude?: number;
  accuracy?: number;
  distance?: number;
  radius: number;
  result: "Verified" | "Captured offline" | "Outside geofence" | "Inaccurate GPS" | "Location unavailable" | "Site coordinates missing";
  reason?: string;
}
export interface VisitExecution {
  site_pin_review?: { status: "Pending" | "Approved" | "Dismissed"; reviewed_at?: string };
  check_in?: LocationReading;
  started_at?: string;
  check_out?: LocationReading;
  completed_items?: number[];
  answers?: ChecklistAnswers;
  outcome_reason?: string;
  followup_request?: FollowupRequest | null;
  notes?: string;
  acknowledgement?: CustomerAcknowledgement;
  otp?: CustomerOtp;
  submitted_at?: string;
  review_note?: string;
  submissions?: VisitSubmission[];
}
export interface CustomerOtp {
  status: "Pending" | "Verified" | "Expired" | "Locked";
  expires_at: string;
  attempts: number;
  verified_at?: string;
}
export interface VisitSubmission {
  completed_items: number[];
  answers?: ChecklistAnswers;
  outcome_reason?: string;
  followup_request?: FollowupRequest;
  notes: string;
  outcome: string;
  acknowledgement: CustomerAcknowledgement;
  submitted_at: string;
  photo_ids?: number[];
  request_id?: string;
}
export type CustomerAcknowledgement = { name: string; signature_id?: number; method?: "manual" | "otp"; otp_verified_at?: string } | { reason: string };
export interface VisitDetails {
  activity: Activity[];
  execution: VisitExecution;
  checklist: string;
  checklist_items: ChecklistItem[];
  instructions: string;
  photos: VisitPhoto[];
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
  return_visit_id: number | null;
  return_visit_status?: VisitStatus;
  return_visit_employee?: string;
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
  employee_id: number | null;
  pending: boolean;
  status: "Active" | "Invited" | "Expired" | "Cancelled" | "Disabled";
  status: "Active" | "Invited" | "Expired" | "Cancelled" | "Disabled";
  invitation_last_action: "Created" | "Resent" | "Cancelled" | "Accepted" | null;
  invitation_last_status: "Generated" | "Cancelled" | "Accepted" | null;
  invitation_last_at: string | null;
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
  companyProfile?: CompanyProfile;
  defaults?: WorkspaceDefaults;
  subscription?: WorkspaceSubscription;
  siteAddressSearch?: boolean;
  accessPolicies?: Record<ConfigurableRole, PermissionPolicy>;
  dataRequests?: DataRequest[];
  preservationHolds?: EvidencePreservationHold[];
  rescheduleRequests?: VisitRescheduleRequest[];
}

export interface PlatformOrganization {
  id: number;
  name: string;
  timezone: string;
  active_accounts: number;
  subscription_plan: "starter" | "growth" | "scale";
  subscription_status: "trialing" | "active" | "past_due" | "suspended" | "cancelled";
  trial_ends_at: string | null;
  subscription_renews_at: string | null;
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
  records: DirectoryData & { followups: Followup[] };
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
    review: string;
    employee: string;
    location: string;
    customer: string;
    work_order_reference: string;
  }[];
}
