import React, {
  cloneElement,
  createContext,
  isValidElement,
  useContext,
  useId,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
} from "react";
import { CalendarClock, CalendarDays, CalendarPlus, CircleAlert, CircleX, ClipboardCheck, Clock3, LoaderCircle, MapPin, Pencil, Plus, Save as SaveIcon, Undo2, UserRoundCog, X, type LucideIcon } from "lucide-react";
import { ActionButton } from "./components/layout";
import { phoneHint, phoneInput, phoneProblem } from "@fieldvisit/contracts/phone";
import { resolveChecklist } from "@fieldvisit/contracts/checklists";
import { hasField, hasSection, type FieldKey } from "@fieldvisit/contracts/permissions";
import { Badge, Empty } from "./dashboard";
import type {
  VisitDetails,
  FollowupRequest,
  DirectoryRows,
  EntityKind,
  Visit,
  Workspace,
} from "@fieldvisit/contracts";
import { api, ApiError, availableBranches, formatTime, isoFromLocal, localValue, tz } from "./lib";
import { RecordDetails } from "./features/visits/record-details";
import { SiteDetails } from "./features/visits/site-details";
import { ChecklistEditor } from "./features/visits/checklist-editor";

type Close = () => void;
type FormValues = Record<string, string>;
const fieldErrors = createContext<Record<string, string>>({});
export type EntityFormKind = EntityKind | "users" | "followups";
export type Editable = Partial<
  DirectoryRows["branches"] &
    DirectoryRows["employees"] &
    DirectoryRows["customers"] &
    DirectoryRows["locations"] &
    DirectoryRows["workflows"] & { visit_id: number; followup_action: string; followup_due: string }
>;
export type Save = (
  path: string,
  body: Record<string, unknown>,
  method?: string,
  keepVisitId?: number,
  close?: boolean,
) => Promise<void>;
export function Modal({
  title,
  children,
  close,
}: {
  title: string;
  children: ReactNode;
  close: Close;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === dialog.current) close();
      }}
    >
      <div className="modal-content">
        <div className="modal-head">
          <h2 id={titleId}>{title}</h2>
          <button
            className="icon-button"
            aria-label="Close dialog"
            title="Close dialog"
            onClick={close}
          >
            <X size={21} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
export function Field({
  label,
  children,
  wide = false,
  hint,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  wide?: boolean;
  children?: ReactNode;
  hint?: string;
}) {
  const errors = useContext(fieldErrors);
  const errorId = useId();
  const hintId = useId();
  const field = isValidElement<{ name?: string; "aria-invalid"?: boolean; "aria-describedby"?: string }>(children) ? children : null;
  const name = props.name || field?.props.name;
  const error = name ? errors[name] : undefined;
  const describedBy = [field?.props["aria-describedby"] ?? props["aria-describedby"], hint && hintId, error && errorId].filter(Boolean).join(" ");
  const aria = {
    ...(error && { "aria-invalid": true }),
    ...(describedBy && { "aria-describedby": describedBy }),
  };
  return (
    <label className={wide ? "wide" : undefined}>
      <span>{label}</span>
      {field ? cloneElement(field, aria) : children || <input {...props} {...aria} />}
      {hint && <span className="field-hint" id={hintId}>{hint}</span>}
      {error && <span className="field-error" id={errorId} role="alert">{error}</span>}
    </label>
  );
}
function PhoneField({ label, name, defaultValue, disabled }: { label: string; name: string; defaultValue?: string; disabled?: boolean }) {
  const initial = phoneInput(defaultValue ?? "");
  const [value, setValue] = useState(initial);
  return (
    <Field label={label} hint={phoneHint}>
      <input
        name={name}
        type="tel"
        inputMode="tel"
        autoComplete={name === "phone" ? "tel" : "off"}
        placeholder="+91 98765 43210"
        maxLength={40}
        disabled={disabled}
        value={value}
        onChange={(event) => {
          const next = phoneInput(event.currentTarget.value);
          event.currentTarget.setCustomValidity(next === initial ? "" : phoneProblem(next));
          setValue(next);
        }}
      />
    </Field>
  );
}
export function Pick({
  label,
  options,
  first,
  wide,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & {
  label: string;
  options: (string | [string | number, string])[];
  first?: string;
  wide?: boolean;
}) {
  return (
    <Field label={label} wide={wide}>
      <select {...props}>
        {first && <option value="">{first}</option>}
        {options.map((option) =>
          Array.isArray(option) ? (
            <option key={option[0]} value={option[0]}>
              {option[1]}
            </option>
          ) : (
            <option key={option} value={option}>
              {option}
            </option>
          ),
        )}
      </select>
    </Field>
  );
}
export function Form({
  children,
  onSave,
  close,
  button = "Save changes",
  buttonIcon,
  grid = true,
  actionBar,
  onInvalidField,
}: {
  children: ReactNode;
  onSave: (body: FormValues) => Promise<void>;
  close?: Close;
  button?: string;
  buttonIcon?: LucideIcon;
  grid?: boolean;
  actionBar?: { status: string; dirty: boolean; discard: () => void };
  onInvalidField?: (name: string) => void;
}) {
  const [error, setError] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const SubmitIcon = buttonIcon && (busy ? LoaderCircle : buttonIcon);
  function focusField(input?: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement) {
    if (!input) return;
    if (onInvalidField && input.closest("[hidden]")) {
      onInvalidField(input.name);
      requestAnimationFrame(() => input.focus());
    } else input.focus();
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || actionBar?.dirty === false) return;
    const form = event.currentTarget;
    const inputs = Array.from(form.elements).filter((element): element is HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement =>
      element instanceof HTMLInputElement || element instanceof HTMLSelectElement || element instanceof HTMLTextAreaElement,
    );
    const invalid: Record<string, string> = {};
    for (const input of inputs) {
      if (!input.name || !input.willValidate) continue;
      if (!input.validity.valid) invalid[input.name] = input.validationMessage;
      else if (input.required && input.type !== "password" && !input.value.trim())
        invalid[input.name] = "Enter a value for this field.";
    }
    setError("");
    setErrors(invalid);
    if (Object.keys(invalid).length) {
      focusField(inputs.find((input) => Object.hasOwn(invalid, input.name)));
      return;
    }
    setBusy(true);
    try {
      const body = Object.fromEntries(
        Array.from(new FormData(form), ([key, value]) => [
          key,
          String(value),
        ]),
      );
      await onSave(body);
    } catch (err) {
      const reported = err instanceof ApiError ? err.fields : undefined;
      const first = reported && inputs.find((input) => Object.hasOwn(reported, input.name));
      if (reported && first) {
        setErrors(reported);
        focusField(first);
      } else setError(err instanceof Error ? err.message : "Unable to save changes.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form noValidate onSubmit={submit} className={grid ? "form-grid" : "form-stack"}
      onChange={(event) => {
        const control = event.target;
        const name = control instanceof HTMLInputElement || control instanceof HTMLSelectElement || control instanceof HTMLTextAreaElement
          ? control.name : "";
        if (name && Object.hasOwn(errors, name)) setErrors(({ [name]: _changed, ...rest }) => rest);
      }}>
      <fieldErrors.Provider value={errors}>{children}</fieldErrors.Provider>
      {error && (
        <p className="form-error wide" role="alert">
          {error}
        </p>
      )}
      <div className={`form-actions wide${actionBar ? " settings-savebar" : ""}`}>
        {actionBar && <>
          <span className="settings-save-status" role="status" data-dirty={actionBar.dirty}>
            {actionBar.status}
          </span>
          <ActionButton icon={Undo2} disabled={busy || !actionBar.dirty} onClick={() => {
            setError("");
            setErrors({});
            actionBar.discard();
          }}>Discard changes</ActionButton>
        </>}
        {close && (
          <button type="button" className="secondary" onClick={close}>
            Cancel
          </button>
        )}
        <button className="primary" type="submit" disabled={busy || actionBar?.dirty === false} aria-busy={busy || undefined}>
          {SubmitIcon && <SubmitIcon size={16} aria-hidden="true" className={busy ? "action-spinner" : undefined} />}
          {busy ? "Saving…" : button}
        </button>
      </div>
    </form>
  );
}
const pair = (list: { id: number; name: string }[]): [number, string][] =>
  list.map((item) => [item.id, item.name]);
const labels = {
  customers: "customer",
  employees: "employee",
  locations: "location",
  workflows: "visit type",
  branches: "branch",
  users: "team member",
  followups: "follow-up",
};
const nameExamples = {
  customers: "e.g. Meridian Facilities",
  employees: "e.g. Priya Sharma",
  locations: "e.g. Andheri warehouse",
  workflows: "e.g. Monthly equipment inspection",
  branches: "e.g. Mumbai West",
  users: "e.g. Arjun Patel",
  followups: "",
};
export function EntityForm({
  kind,
  data,
  record = {},
  close,
  save,
}: {
  kind: EntityFormKind;
  data: Workspace;
  record?: Editable;
  close: Close;
  save: Save;
}) {
  const edit = Boolean(record.id) && !["users", "followups"].includes(kind);
  const fieldAction = edit ? "edit" : "add";
  const showField = (field: FieldKey) => hasField(data.user, field, edit ? "view" : "add");
  const label = labels[kind];
  const [role, setRole] = useState("manager");
  const [invite, setInvite] = useState(false);
  const [self, setSelf] = useState(false);
  const [checklistItems, setChecklistItems] = useState(() => kind === "workflows" ? resolveChecklist(record.checklist_items, record.checklist) : []);
  const [checklistChanged, setChecklistChanged] = useState(false);
  const addingEmployee = kind === "employees" && !edit;
  const technician = kind === "users" && role === "technician";
  const branchOptions = availableBranches(data);
  const button = edit ? "Save changes" : "Add " + label;
  return (
    <Modal title={(edit ? "Edit " : "Add ") + label} close={close}>
      <Form
        close={close}
        button={self ? "Add myself" : invite ? "Add employee and create link" : button}
        buttonIcon={edit ? SaveIcon : Plus}
        onSave={(body) => {
          if (kind === "locations" && Boolean(body.latitude) !== Boolean(body.longitude)) {
            const message = "Enter both latitude and longitude.";
            throw new ApiError(message, { [body.latitude ? "longitude" : "latitude"]: message });
          }
          return save(
            "/" + kind + (edit ? "/" + record.id : ""),
            {
              ...(kind === "workflows" ? Object.fromEntries(Object.entries(body).filter(([name]) => !name.startsWith("checklist_"))) : body),
              ...(self && { self: true }),
              ...(addingEmployee && invite && !self && { invite: true }),
              ...(kind === "workflows" && { requires_photo: body.requires_photo === "on" }),
              ...(kind === "workflows" && { requires_signature: body.requires_signature === "on" }),
              ...(kind === "workflows" && (!edit || checklistChanged) && { checklist_items: checklistItems }),
              ...(kind === "followups" && body.action === record.followup_action && body.due === record.followup_due &&
                Number(body.visit_id) === record.visit_id && { from_request: true }),
            },
            edit ? "PATCH" : "POST",
          );
        }}
      >
        {addingEmployee && data.user.role === "owner" && data.user.employee_id === null && (
          <label className="check wide">
            <input type="checkbox" checked={self} onChange={(event) => setSelf(event.target.checked)} />
            Add myself so I can carry out visits with this sign-in
          </label>
        )}
        {kind === "users" && (
          <Pick
            label="Role"
            name="role"
            value={role}
            onChange={(event) => setRole(event.target.value)}
            options={[
              ["manager", "Operations manager"],
              ["viewer", "Reporting user"],
              ["technician", "Field employee"],
            ]}
            wide
          />
        )}
        {technician && (
          <Pick
            label="Employee"
            name="employee_id"
            options={data.employees
              .filter((employee) => employee.status === "Active" && employee.email &&
                !data.users.some((user) => user.employee_id === employee.id))
              .map((employee) => [employee.id, `${employee.name} (${employee.email})`])}
            first="Select an active employee with an email"
            required
            wide
          />
        )}
        {kind !== "followups" && !technician && (
          <Field
            key={self ? "self-name" : "name"}
            label={kind === "workflows" ? "Visit type name" : "Name"}
            name="name"
            placeholder={nameExamples[kind]}
            defaultValue={self ? data.user.name : record.name}
            maxLength={150}
            required
            wide={["locations", "branches", "workflows"].includes(kind)}
          />
        )}
        {!technician && ["customers", "employees", "users"].includes(kind) && (
          <Pick
            label="Branch"
            name="branch_id"
            options={pair(branchOptions)}
            defaultValue={record.branch_id || branchOptions[0]?.id}
            required
          />
        )}
        {kind === "customers" && (
          <>{showField("customerContact") && <Field
            label="Contact person"
            name="contact"
            placeholder="e.g. Meera Rao, facilities coordinator"
            maxLength={150}
            defaultValue={record.contact}
            disabled={!hasField(data.user, "customerContact", fieldAction)}
          />}
          <Field label="Customer code (optional)" name="customer_code" placeholder="e.g. CUST-104" maxLength={30}
            pattern={String.raw`[A-Za-z0-9][A-Za-z0-9_\-]{0,29}`} title="Letters, numbers, hyphens, or underscores"
            defaultValue={record.customer_code ?? ""} />
          <Field label="Category (optional)" name="category" list="customer-categories" placeholder="e.g. Industrial"
            maxLength={60} defaultValue={record.category} />
          <datalist id="customer-categories">
            {[...new Set(["Residential", "Commercial", "Industrial", ...data.customers.map((row) => row.category).filter(Boolean)])].map(
              (category) => <option key={category} value={category} />,
            )}
          </datalist></>
        )}
        {kind === "employees" && (
          <><Field
            label="Designation"
            name="designation"
            placeholder="e.g. Field service technician"
            maxLength={120}
            defaultValue={record.designation}
          />
          <Field label="Employee code (optional)" name="employee_code" placeholder="e.g. TECH-014" maxLength={30}
            pattern={String.raw`[A-Za-z0-9][A-Za-z0-9_\-]{0,29}`} title="Letters, numbers, hyphens, or underscores"
            defaultValue={record.employee_code ?? ""} />
          </>
        )}
        {!technician && (kind === "users" || (kind === "employees" && showField("employeeEmail")) || (kind === "customers" && showField("customerEmail"))) && (
          <Field
            key={self ? "self-email" : "email"}
            label="Email"
            type="email"
            name="email"
            placeholder={kind === "customers" ? "facilities@example.com" : "name@example.com"}
            maxLength={254}
            defaultValue={self ? data.user.email : record.email}
            readOnly={self}
            disabled={kind === "customers" && !hasField(data.user, "customerEmail", fieldAction)}
            required={kind === "users" || invite}
          />
        )}
        {["customers", "employees"].includes(kind) && (
          <>
            {showField(kind === "customers" ? "customerPhone" : "employeePhone") && (
              <PhoneField label="Phone (optional)" name="phone" defaultValue={record.phone}
                disabled={kind === "customers" && !hasField(data.user, "customerPhone", fieldAction)} />
            )}
            <Pick
              label="Status"
              name="status"
              options={["Active", "Inactive"]}
              defaultValue={record.status || "Active"}
            />
          </>
        )}
        {addingEmployee && !self && (
          <label className="check wide">
            <input
              type="checkbox"
              checked={invite}
              onChange={(event) => setInvite(event.target.checked)}
            />
            Create a sign-in invitation
          </label>
        )}
        {["locations", "branches"].includes(kind) && (
          <Field
            label="Address"
            name="address"
            placeholder="e.g. 24 Industrial Estate Road, Andheri East, Mumbai 400093"
            maxLength={500}
            defaultValue={record.address}
            required={kind === "locations"}
            wide
          />
        )}
        {kind === "branches" && (
          <>
            <Field label="Branch code (optional)" name="branch_code" placeholder="e.g. MUM-WEST" maxLength={30}
              pattern={String.raw`[A-Za-z0-9][A-Za-z0-9_\-]{0,29}`} title="Letters, numbers, hyphens, or underscores"
              defaultValue={record.branch_code ?? ""} />
            <Field label="Dispatch contact (optional)" name="dispatch_contact_name" placeholder="e.g. West branch dispatch desk"
              maxLength={150} defaultValue={record.dispatch_contact_name} />
            <PhoneField label="Dispatch phone (optional)" name="dispatch_phone" defaultValue={record.dispatch_phone} />
          </>
        )}
        {kind === "locations" && (
          <>
            <Pick
              label="Customer"
              name="customer_id"
              options={pair(
                record.id
                  ? data.customers.filter((c) => c.id === record.customer_id)
                  : data.customers,
              )}
              defaultValue={record.customer_id || ""}
              first="Select a customer"
              required
              wide
            />
            {showField("siteGeofence") && <><Field
              label="Latitude"
              name="latitude"
              placeholder="e.g. 19.1197"
              type="number"
              step="any"
              min="-90"
              max="90"
              defaultValue={record.latitude ?? ""}
              disabled={!hasField(data.user, "siteGeofence", fieldAction)}
            />
            <Field
              label="Longitude"
              name="longitude"
              placeholder="e.g. 72.8464"
              type="number"
              step="any"
              min="-180"
              max="180"
              defaultValue={record.longitude ?? ""}
              disabled={!hasField(data.user, "siteGeofence", fieldAction)}
            />
            <Field
              label="Geofence radius (metres)"
              name="radius"
              placeholder="e.g. 100"
              type="number"
              min="5"
              max="5000"
              defaultValue={record.radius || data.defaults?.default_geofence_radius || 100}
              disabled={!hasField(data.user, "siteGeofence", fieldAction)}
              required
            /></>}
            {showField("siteContact") && <Field label="On-site contact (optional)" name="site_contact_name" placeholder="e.g. Neha Shah, site supervisor"
              maxLength={150} defaultValue={record.site_contact_name} disabled={!hasField(data.user, "siteContact", fieldAction)} />}
            {showField("sitePhone") && <PhoneField label="On-site phone (optional)" name="site_contact_phone"
              defaultValue={record.site_contact_phone} disabled={!hasField(data.user, "sitePhone", fieldAction)} />}
            <Pick label="Site status" name="status" options={["Active", "Inactive"]} defaultValue={record.status || "Active"} />
            <Field label="Site operating hours (optional)" name="operating_hours" maxLength={300}
              placeholder="e.g. Mon–Fri 09:00–17:00, by appointment after hours" defaultValue={record.operating_hours} />
            <Field label="Arrival instructions (optional)" wide hint="Shown to technicians assigned to this site.">
              <textarea name="arrival_instructions" placeholder="e.g. Enter Gate 2, park in the visitor bay, and sign in at reception."
                maxLength={1500} rows={3} defaultValue={record.arrival_instructions} />
            </Field>
          </>
        )}
        {kind === "workflows" && (
          <>
            <Field
              label="Expected duration (minutes)"
              name="duration"
              placeholder="e.g. 60"
              type="number"
              min="5"
              max="1440"
              defaultValue={record.duration || data.defaults?.default_visit_duration || 60}
              required
            />
            <Field label="Description" wide>
              <textarea name="description" placeholder="e.g. Inspect the unit and record its operating condition." maxLength={1000} defaultValue={record.description} />
            </Field>
            <Pick label="Default priority" name="default_priority" options={["Low", "Normal", "High", "Urgent"]}
              defaultValue={record.default_priority || "Normal"} />
            <Field label="Default visit instructions" wide>
              <textarea name="default_instructions" placeholder="e.g. Bring the pressure gauge and check in with the site supervisor."
                maxLength={4000} rows={3} defaultValue={record.default_instructions} />
            </Field>
            <ChecklistEditor items={checklistItems} change={(items) => {
              setChecklistItems(items);
              setChecklistChanged(true);
            }} />
            <label className="check wide">
              <input type="checkbox" name="requires_photo" defaultChecked={record.requires_photo} />
              Require a visit photo before submission
            </label>
            <label className="check wide">
              <input type="checkbox" name="requires_signature" defaultChecked={record.requires_signature} />
              Require a customer signature or an acknowledgement exception
            </label>
          </>
        )}
        {kind === "users" && (
          <>
            <p className="muted wide">
              Share the invitation link with the team member. They?ll sign in
              with this email address using a password or Google.
            </p>
          </>
        )}
        {kind === "followups" && (
          <>
            <Pick
              label="Related visit"
              name="visit_id"
              options={data.visits.map((v) => [
                v.id,
                "#" + v.id + " · " + v.customer,
              ])}
              first="Select a visit"
              defaultValue={record.visit_id || ""}
              required
              wide
            />
            <Field label="Required action" wide>
              <textarea name="action" placeholder="e.g. Confirm the replacement part and schedule a return visit."
                maxLength={1200} rows={3} defaultValue={record.followup_action} required />
            </Field>
            <Field label="Due date" name="due" type="date" defaultValue={record.followup_due} required />
          </>
        )}
      </Form>
    </Modal>
  );
}
export function VisitForm({
  data,
  close,
  save,
  prefill,
}: {
  data: Workspace;
  close: Close;
  save: Save;
  prefill?: string;
}) {
  const [customerId, setCustomer] = useState("");
  const [workflowId, setWorkflow] = useState("");
  const [repeat, setRepeat] = useState(false);
  const [duration, setDuration] = useState<number | string>(60);
  const [priority, setPriority] = useState("Normal");
  const [instructions, setInstructions] = useState("");
  const customer = data.customers.find((c) => c.id === Number(customerId));
  const [locationId, setLocation] = useState("");
  const [employeeId, setEmployee] = useState("");
  const location = data.locations.find((item) => item.id === Number(locationId));
  const selectedEmployee = data.employees.find((item) => item.id === Number(employeeId));
  const fieldAccount = data.users.find((member) => member.employee_id === selectedEmployee?.id);
  const missing = [
    !data.customers.some(
      (c) =>
        c.status === "Active" &&
        data.locations.some((l) => l.customer_id === c.id && l.status !== "Inactive"),
    ) && "a customer with an active location",
    !data.employees.some((e) => e.status === "Active") && "an active employee",
    !data.workflows.length && "a visit type",
  ].filter(Boolean);
  return (
    <Modal title="Schedule a visit" close={close}>
      {missing.length ? (
        <p className="modal-notice">
          Before scheduling, add {missing.join(", ")}.
        </p>
      ) : (
        <Form
          close={close}
          button="Schedule visit"
          buttonIcon={CalendarPlus}
          onSave={(body) =>
            save("/visits", {
              ...body,
              scheduled_at: isoFromLocal(body.scheduled_at, data.user),
              override: body.override === "on",
            })
          }
        >
          <Pick
            label="Customer"
            name="customer_id"
            options={data.customers.filter((c) => c.status === "Active" && data.locations.some(
              (site) => site.customer_id === c.id && site.status !== "Inactive",
            )).map((c) => [c.id, c.customer_code ? `${c.name} · ${c.customer_code}` : c.name])}
            first="Select a customer"
            value={customerId}
            onChange={(e) => {
              setCustomer(e.target.value);
              setLocation("");
              setEmployee("");
            }}
            required
          />
          <Pick
            label="Location"
            name="location_id"
            options={pair(
              data.locations.filter((l) => l.customer_id === customer?.id && l.status !== "Inactive"),
            )}
            first="Select a location"
            value={locationId}
            onChange={(e) => setLocation(e.target.value)}
            required
          />
          <Pick
            label="Assigned employee"
            name="employee_id"
            options={pair(
              data.employees.filter(
                (e) =>
                  e.status === "Active" && e.branch_id === customer?.branch_id,
              ),
            )}
            first="Select an employee"
            value={employeeId}
            onChange={(e) => setEmployee(e.target.value)}
            required
          />
          {selectedEmployee && data.user.role === "owner" && !fieldAccount && (
            <p className="muted wide">This employee needs a sign-in invitation from Settings → Team access to open the assignment.</p>
          )}
          {selectedEmployee && fieldAccount && fieldAccount.status !== "Active" && (
            <p className="muted wide">This employee’s sign-in is {fieldAccount.status.toLowerCase()}. Check Team access before the visit.</p>
          )}
          {location && (location.latitude === null || location.longitude === null) && (
            <p className="muted wide">Add site coordinates for GPS verification. The employee can record a location exception if coordinates are missing.</p>
          )}
          {location?.operating_hours && <p className="muted wide">Site hours: {location.operating_hours}</p>}
          <Pick
            label="Visit type"
            name="workflow_id"
            options={pair(data.workflows)}
            first="Select a visit type"
            value={workflowId}
            onChange={(e) => {
              const previous = data.workflows.find((row) => row.id === Number(workflowId));
              const next = data.workflows.find((row) => row.id === Number(e.target.value));
              setWorkflow(e.target.value);
              setDuration(next?.duration || 60);
              setPriority((value) => value === (previous?.default_priority || "Normal") ? next?.default_priority || "Normal" : value);
              setInstructions((value) => value === (previous?.default_instructions || "") ? next?.default_instructions || "" : value);
            }}
            required
          />
          <Field
            label={"Arrival time (" + tz(data.user) + ")"}
            name="scheduled_at"
            type="datetime-local"
            defaultValue={
              prefill
                ? prefill + "T09:00"
                : localValue(Date.now() + 3_600_000, data.user)
            }
            required
          />
          <Field
            label="Duration (minutes)"
            name="duration"
            type="number"
            min="5"
            max="1440"
            value={duration}
            onChange={(e) => setDuration(e.target.value)}
            required
          />
          <Pick
            label="Priority"
            name="priority"
            options={["Low", "Normal", "High", "Urgent"]}
            value={priority}
            onChange={(event) => setPriority(event.target.value)}
          />
          <Field label="Instructions" wide>
            <textarea name="instructions" placeholder="e.g. Inspect unit A-12 and bring the replacement filter." rows={2}
              maxLength={4000} value={instructions} onChange={(event) => setInstructions(event.target.value)} />
          </Field>
          <Field label="Work order or ticket reference (optional)" name="work_order_reference"
            placeholder="e.g. WO-2026-0142" maxLength={80} wide />
          <label className="check wide">
            <input
              type="checkbox"
              checked={repeat}
              onChange={(e) => setRepeat(e.target.checked)}
            />
            Repeat this visit
          </label>
          {repeat && (
            <>
              <Field
                label="Total visits (including the first)"
                type="number"
                min="2"
                max="26"
                name="occurrences"
              placeholder="e.g. 4"
                defaultValue="4"
                required
              />
              <Field
                label="Repeat every (days)"
                type="number"
                name="interval_days"
              placeholder="e.g. 7"
                min="1"
                max="180"
                defaultValue="7"
                required
              />
            </>
          )}
          <label className="check wide">
            <input type="checkbox" name="override" />
            Allow overlapping assignments
          </label>
        </Form>
      )}
    </Modal>
  );
}
export function VisitDetail({
  visit,
  data,
  close,
  save,
  openFollowup,
}: {
  visit: Visit;
  data: Workspace;
  close: Close;
  save: Save;
  openFollowup: (request?: FollowupRequest) => void;
}) {
  const [detail, setDetail] = useState<VisitDetails | null>(null);
  const [error, setError] = useState("");
  const [action, setAction] = useState("");
  const [review, setReview] = useState("Approved");
  useEffect(() => {
    let live = true;
    api<VisitDetails>("/visits/" + visit.id)
      .then((result) => {
        if (live) setDetail(result);
      })
      .catch((err) => {
        if (live)
          setError(
            err instanceof Error ? err.message : "Unable to save changes.",
          );
      });
    return () => {
      live = false;
    };
  }, [visit.id, visit.version]);
  const canEdit = hasSection(data.user, "visits", "edit");
  const mutable =
    ["Scheduled", "Missed"].includes(visit.status) &&
    canEdit;
  const reviewable =
    visit.status === "Completed" &&
    ["Pending review", "Investigating"].includes(visit.review) &&
    hasSection(data.user, "visits", "review");
  const followupRequest = detail?.execution.followup_request;
  const followupCreated = followupRequest && data.followups.some((row) => row.visit_id === visit.id &&
    row.action === followupRequest.action && row.due === followupRequest.due && row.status !== "Cancelled");
  return (
    <Modal title={visit.customer} close={close}>
      <div className="detail">
        <div className="detail-top">
          <span>
            <MapPin size={16} />
            {visit.location} · {visit.address}
          </span>
          <Badge>{visit.status}</Badge>
        </div>
        <div className="detail-grid">
          <div>
            <span>
              <CalendarDays size={15} /> Scheduled arrival
            </span>
            <strong>
              {formatTime(visit.scheduled_at, data.user, {
                day: "numeric",
                month: "short",
                year: "numeric",
                hour: "numeric",
                minute: "2-digit",
              })}
            </strong>
          </div>
          <div>
            <span>
              <Clock3 size={15} /> Duration
            </span>
            <strong>{visit.duration} min</strong>
          </div>
          <div>
            <span>Assigned to</span>
            <strong>{visit.employee}</strong>
          </div>
          <div>
            <span>Visit type</span>
            <strong>
              {visit.workflow} · {visit.priority}
            </strong>
          </div>
          {visit.outcome && (
            <div>
              <span>Outcome</span>
              <strong>{visit.outcome}</strong>
            </div>
          )}
          {visit.verification && (
            <div>
              <span>Location verification</span>
              <strong>{visit.verification}</strong>
            </div>
          )}
          {visit.review && (
            <div>
              <span>Review</span>
              <Badge>{visit.review}</Badge>
            </div>
          )}
        </div>
        {visit.work_order_reference && <p><strong>Work order</strong> {visit.work_order_reference}</p>}
        <SiteDetails site={visit.site} />
        {detail && <RecordDetails detail={detail} timezone={data.user.timezone} photoPath={`/visits/${visit.id}/photos`} />}
        <div className="detail-actions">
          {mutable && (
            <>
              {(visit.status === "Scheduled" || hasSection(data.user, "visits", "add")) &&
                <ActionButton icon={CalendarClock} onClick={() => setAction("reschedule")}>Reschedule</ActionButton>}
              {hasSection(data.user, "employees") && <ActionButton icon={UserRoundCog}
                onClick={() => setAction("reassign")}>Reassign</ActionButton>}
              {visit.status === "Scheduled" && <ActionButton icon={Pencil} onClick={() => setAction("edit-reference")}>Edit work order</ActionButton>}
              {visit.status === "Scheduled" && Date.parse(visit.scheduled_at) + visit.duration * 60_000 <= Date.now() && (
                <ActionButton icon={CircleAlert} onClick={() => setAction("mark-missed")}>Mark missed</ActionButton>
              )}
            </>
          )}
          {visit.status === "Scheduled" && hasSection(data.user, "visits", "cancel") &&
            <ActionButton icon={CircleX} className="secondary danger" onClick={() => setAction("cancel")}>Cancel visit</ActionButton>}
          {reviewable && detail && (
            <ActionButton icon={ClipboardCheck} onClick={() => setAction("review")}>Review visit</ActionButton>
          )}
          {hasSection(data.user, "followups", "add") && (
            <ActionButton icon={Plus} onClick={() => openFollowup(followupCreated ? undefined : followupRequest ?? undefined)}>
              {followupRequest && !followupCreated ? "Create requested follow-up" : "Add follow-up"}
            </ActionButton>
          )}
          {followupCreated && <span>Requested follow-up created</span>}
        </div>
        {action && (
          <Form
            key={action}
            close={() => setAction("")}
            buttonIcon={action === "cancel" ? CircleX : action === "mark-missed" ? CircleAlert : SaveIcon}
            button={
              action === "cancel" ? "Confirm cancellation" : action === "mark-missed" ? "Confirm missed visit" :
                action === "edit-reference" ? "Save work order" : "Save decision"
            }
            onSave={(body) =>
              save(
                "/visits/" + visit.id,
                {
                  ...body,
                  action,
                  version: visit.version,
                  ...(action === "reschedule" && {
                    scheduled_at: isoFromLocal(body.scheduled_at, data.user),
                  }),
                  override: body.override === "on",
                },
                "PATCH",
                visit.id,
              )
            }
          >
            {action === "reschedule" && (
              <Field
                label={"New time (" + tz(data.user) + ")"}
                type="datetime-local"
                name="scheduled_at"
                defaultValue={localValue(visit.scheduled_at, data.user)}
                required
                wide
              />
            )}
            {action === "reassign" && (
              <Pick
                label="New employee"
                options={pair(
                  data.employees.filter(
                    (e) =>
                      e.status === "Active" &&
                      e.branch_id === visit.branch_id &&
                      e.id !== visit.employee_id,
                  ),
                )}
                first="Select an employee"
                name="employee_id"
                required
                wide
              />
            )}
            {action === "review" && (
              <Pick
                label="Decision"
                options={[
                  "Approved",
                  "Rejected",
                  "Correction requested",
                  "Investigating",
                ]}
                value={review}
                onChange={(e) => setReview(e.target.value)}
                name="review"
                wide
              />
            )}
            {action === "edit-reference" ? <Field label="Work order or ticket reference (optional)" name="work_order_reference"
              placeholder="e.g. WO-2026-0142" maxLength={80} defaultValue={visit.work_order_reference} wide /> : <Field
              label={
                action === "review" && review === "Approved"
                  ? "Notes (optional)"
                  : "Reason"
              }
              wide
            >
              <textarea
                name="reason"
                placeholder={action === "review"
                  ? "e.g. Include the equipment model in the work notes."
                  : "e.g. The customer requested a different arrival time."}
                maxLength={900}
                required={action !== "review" || review !== "Approved"}
              />
            </Field>}
            {["reschedule", "reassign"].includes(action) && (
              <label className="check wide">
                <input type="checkbox" name="override" />
                Allow overlapping assignments
              </label>
            )}
          </Form>
        )}
        {error && <p role="alert" className="form-error">{error}</p>}
        {!detail && !error && <p role="status">Loading visit details…</p>}
      </div>
    </Modal>
  );
}
