import React, {
  Children,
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
import * as z from "zod/mini";
import { Asterisk, Building2, CalendarClock, CalendarDays, CalendarPlus, CircleAlert, CircleX, ClipboardCheck, Clock3, LoaderCircle, MapPin, Pencil, Plus, Save as SaveIcon, Undo2, UserRoundCog, X, type LucideIcon } from "lucide-react";
import { ActionButton } from "./components/layout";
import { SearchableSelect } from "./components/searchable-select";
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
import { ServiceReport } from "./features/visits/service-report";
import { SiteDetails } from "./features/visits/site-details";
import { ChecklistEditor } from "./features/visits/checklist-editor";
import { SitePinPicker, SitePinReview, type SitePinDraft } from "./features/visits/site-pin-controls";
import { SiteAddress, type AddressMatch } from "./features/visits/site-address";
import { ScheduleWarnings } from "./features/visits/schedule-warnings";

type Close = () => void;
type FormValues = Record<string, string>;
type FormContext = { errors: Record<string, string>; requiredFields: ReadonlySet<string> };
const fieldErrors = createContext<FormContext>({ errors: {}, requiredFields: new Set() });

function requiredFieldNames(children: ReactNode) {
  const names = new Set<string>();
  function visit(node: ReactNode) {
    Children.forEach(node, (child) => {
      if (!isValidElement(child)) return;
      const props = child.props as { name?: unknown; required?: unknown; disabled?: unknown; children?: ReactNode };
      if (typeof props.name === "string" && props.required === true && props.disabled !== true) names.add(props.name);
      visit(props.children);
    });
  }
  visit(children);
  return [...names];
}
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
  onSaved?: (id: number, snapshot?: Workspace) => void,
) => Promise<void>;
export function Modal({
  title,
  children,
  close,
  width,
}: {
  title: string;
  children: ReactNode;
  close: Close;
  width?: "wide" | "form";
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      data-width={width}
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
  error: inlineError,
  action,
  externalLabel = false,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  wide?: boolean;
  children?: ReactNode;
  hint?: string;
  error?: string;
  action?: ReactNode;
  externalLabel?: boolean;
}) {
  const form = useContext(fieldErrors);
  const labelId = useId();
  const errorId = useId();
  const hintId = useId();
  const controlId = useId();
  const field = isValidElement<InputHTMLAttributes<HTMLInputElement>>(children) ? children : null;
  const control = field?.props ?? props;
  const name = props.name || field?.props.name;
  const required = Boolean(name && (form.requiredFields.has(name) || control.required));
  const error = inlineError ?? (name ? form.errors[name] : undefined);
  const describedBy = [control["aria-describedby"], hint && hintId, error && errorId].filter(Boolean).join(" ");
  const aria = {
    ...(!control["aria-label"] && !control["aria-labelledby"] && { "aria-labelledby": labelId }),
    ...(error && { "aria-invalid": true }),
    ...(describedBy && { "aria-describedby": describedBy }),
  };
  const fieldClass = wide ? "form-field wide" : "form-field";
  const id = control.id ?? controlId;
  const input = field ? cloneElement(field, { ...aria, id }) : children || <input {...props} {...aria} id={id} />;
  const feedback = <>
      {hint && <span className="field-hint" id={hintId}>{hint}</span>}
      {error && <span className="field-error" id={errorId} role="alert">{error}</span>}
  </>;
  const labelContent = <><span>{label}</span>{required && <Asterisk className="required-marker" size={12} strokeWidth={3} aria-hidden="true" />}</>;
  return action || externalLabel ? <div className={fieldClass}>
    <label htmlFor={id} id={labelId}>{labelContent}</label>
    {action ? <div className="form-field-control">{input}{action}</div> : input}
    {feedback}
  </div> : <label className={fieldClass}>
    <span id={labelId}>{labelContent}</span>
    {input}
    {feedback}
  </label>;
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
  error,
  hint,
  add,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & {
  label: string;
  options: (string | [string | number, string])[];
  first?: string;
  wide?: boolean;
  error?: string;
  hint?: string;
  add?: { label: string; onClick: () => void };
}) {
  return (
    <Field label={label} wide={wide} error={error} hint={hint} externalLabel action={add &&
      <button type="button" className="secondary field-add-button" aria-label={add.label} title={add.label}
        aria-haspopup="dialog" onClick={add.onClick}><Plus size={17} aria-hidden="true" /></button>}>
      <SearchableSelect {...props} label={label} options={options} first={first} />
    </Field>
  );
}

type DirectoryShortcut = {
  kind: EntityKind;
  record?: Editable;
  select: (id: number, snapshot?: Workspace) => void;
  fixedBranch?: number;
  forInvitation?: boolean;
};

export function DirectoryShortcutForm({ shortcut, data, save, close }: {
  shortcut: DirectoryShortcut;
  data: Workspace;
  save: Save;
  close: Close;
}) {
  function create(path: string, body: Record<string, unknown>, method = "POST") {
    return save(path, body, method, undefined, false, (id, snapshot) => {
      shortcut.select(id, snapshot);
      close();
    });
  }
  return shortcut.kind === "locations"
    ? <LocationForm data={data} record={shortcut.record ?? {}} close={close} button="Save and use location"
      save={(body) => create("/locations", body)} inlineSave={save} />
    : <EntityForm kind={shortcut.kind} record={shortcut.record} data={data} close={close} save={create}
      inlineSave={save} shortcut={shortcut} />;
}

export function canAddBranch(data: Workspace) {
  return data.user.branch_id === null && hasSection(data.user, "branches", "add");
}
export function Form({
  children,
  onSave,
  close,
  button = "Save changes",
  buttonIcon,
  buttonClassName,
  submitDisabled = false,
  grid = true,
  columns,
  actionBar,
  onInvalidField,
}: {
  children: ReactNode;
  onSave: (body: FormValues) => Promise<void>;
  close?: Close;
  button?: string;
  buttonIcon?: LucideIcon;
  buttonClassName?: string;
  submitDisabled?: boolean;
  grid?: boolean;
  columns?: 3 | 4;
  actionBar?: { status: string; dirty: boolean; discard: () => void };
  onInvalidField?: (name: string) => void;
}) {
  const [error, setError] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const schema = z.object(Object.fromEntries(
    requiredFieldNames(children).map((name) => [name, z.string().check(z.trim(), z.minLength(1, "Enter a value for this field."))]),
  ));
  const requiredFields = new Set(Object.keys(schema.shape));
  const SubmitIcon = buttonIcon && (busy ? LoaderCircle : buttonIcon);
  function focusField(input?: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement) {
    if (!input) return;
    const disclosure = input.closest("details");
    if (disclosure) disclosure.open = true;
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
    const formData = new FormData(form);
    const body = Object.fromEntries(
      Array.from(formData, ([key, value]) => [key, String(value)]),
    );
    for (const input of inputs) {
      if (!input.name || !input.willValidate) continue;
      if (!input.validity.valid) invalid[input.name] = input.validationMessage;
    }
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const name = issue.path[0];
        if (typeof name === "string" && !invalid[name]) invalid[name] = issue.message;
      }
    }
    setError("");
    setErrors(invalid);
    if (Object.keys(invalid).length) {
      focusField(inputs.find((input) => Object.hasOwn(invalid, input.name)));
      return;
    }
    setBusy(true);
    try {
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
    <form noValidate onSubmit={submit} className={grid ? "form-grid" : "form-stack"} data-columns={columns}
      onChange={(event) => {
        const control = event.target;
        const name = control instanceof HTMLInputElement || control instanceof HTMLSelectElement || control instanceof HTMLTextAreaElement
          ? control.name : "";
        if (name && Object.hasOwn(errors, name)) setErrors(({ [name]: _changed, ...rest }) => rest);
      }}>
      <fieldErrors.Provider value={{ errors, requiredFields }}>{children}</fieldErrors.Provider>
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
        <button className={["primary", buttonClassName].filter(Boolean).join(" ")} type="submit" disabled={busy || submitDisabled || actionBar?.dirty === false} aria-busy={busy || undefined}>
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
function customerPayload(values: FormValues, count: number) {
  const customer: FormValues = {};
  const locations = Array.from({ length: count }, (): FormValues => ({}));
  for (const [key, value] of Object.entries(values)) {
    const match = /^locations\.(\d+)\.(\w+)$/.exec(key);
    if (!match) customer[key] = value;
    else locations[Number(match[1])][match[2]] = value;
  }
  locations.forEach((site, index) => {
    if (site.unconfirmed_site_pin)
      throw new ApiError(`Location ${index + 1}: confirm the selected entrance or discard the selection before saving.`);
  });
  return { ...customer, locations };
}

export function EntityForm({
  kind,
  data,
  record = {},
  close,
  save,
  inlineSave = save,
  shortcut,
}: {
  kind: Exclude<EntityFormKind, "locations">;
  data: Workspace;
  record?: Editable;
  close: Close;
  save: Save;
  inlineSave?: Save;
  shortcut?: DirectoryShortcut;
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
  const [nested, setNested] = useState<DirectoryShortcut>();
  const [addRelatedVisit, setAddRelatedVisit] = useState(false);
  const [relatedVisit, setRelatedVisit] = useState(String(record.visit_id ?? ""));
  const [inviteEmployee, setInviteEmployee] = useState("");
  const addingEmployee = kind === "employees" && !edit;
  const addingCustomer = kind === "customers" && !edit;
  const [sites, setSites] = useState<number[]>([]);
  const nextSite = useRef(0);
  const technician = kind === "users" && role === "technician";
  const branchOptions = availableBranches(data);
  const reportingManagers = data.users
    .filter((account) => (account.role === "owner" || account.role === "manager") && account.status === "Active")
    .map((account) => [account.id, `${account.name} (${account.role === "owner" ? "Owner" : "Manager"})`] as [number, string]);
  const [branchId, setBranchId] = useState(String(shortcut?.fixedBranch ?? record.branch_id ?? branchOptions[0]?.id ?? ""));
  const canCreateVisit = hasSection(data.user, "visits", "add") &&
    (["customers", "employees", "workflows"] as const).every((section) => hasSection(data.user, section));
  const button = edit ? "Save changes" : addingCustomer ? "Save customer" : "Add " + label;
  return (
    <>
    <Modal title={(edit ? "Edit " : "Add ") + label} close={close}
      width={["customers", "employees", "workflows"].includes(kind) ? "form" : undefined}>
      <Form
        columns={kind === "customers" ? 4 : kind === "employees" || kind === "workflows" ? 3 : undefined}
        close={close}
        button={self ? "Add myself" : invite ? "Add employee and create link" : button}
        buttonIcon={edit ? SaveIcon : Plus}
        onSave={(body) => {
          return save(
            "/" + kind + (edit ? "/" + record.id : ""),
            {
              ...(addingCustomer ? customerPayload(body, sites.length) : kind === "workflows" ? Object.fromEntries(Object.entries(body).filter(([name]) => !name.startsWith("checklist_"))) : body),
              ...(self && { self: true }),
              ...(shortcut?.fixedBranch !== undefined && { branch_id: shortcut.fixedBranch }),
              ...(addingEmployee && invite && !self && { invite: true }),
              ...(kind === "workflows" && { requires_photo: body.requires_photo === "on" }),
              ...(kind === "workflows" && { requires_signature: body.requires_signature === "on" }),
              ...(kind === "workflows" && (!edit || checklistChanged) && { checklist_items: checklistItems }),
              ...(kind === "employees" && data.user.role === "owner" && {
                authorized_branch_ids: data.branches
                  .filter((branch) => body[`authorized_branch_${branch.id}`] === "on")
                  .map((branch) => branch.id),
              }),
              ...(kind === "followups" && body.action === record.followup_action && body.due === record.followup_due &&
                Number(body.visit_id) === record.visit_id && { from_request: true }),
            },
            edit ? "PATCH" : "POST",
          );
        }}
      >
        {addingEmployee && !shortcut?.forInvitation && data.user.role === "owner" && data.user.employee_id === null && (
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
            value={inviteEmployee}
            onChange={(event) => setInviteEmployee(event.target.value)}
            add={hasSection(data.user, "employees", "add") ? { label: "Add employee", onClick: () => setNested({
              kind: "employees", forInvitation: true, select: (id) => setInviteEmployee(String(id)),
            }) } : undefined}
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
          />
        )}
        {!technician && ["customers", "employees", "users"].includes(kind) && (
          <Pick
            label="Branch"
            name="branch_id"
            options={pair(branchOptions)}
            value={branchId}
            onChange={(event) => setBranchId(event.target.value)}
            disabled={shortcut?.fixedBranch !== undefined}
            add={shortcut?.fixedBranch === undefined && canAddBranch(data) ? { label: "Add branch", onClick: () =>
              setNested({ kind: "branches", select: (id) => setBranchId(String(id)) }) } : undefined}
            required
          />
        )}
        {kind === "employees" && data.user.role === "owner" && (
          <fieldset className="settings-working-days wide">
            <legend>Authorized branches</legend>
            <p className="field-hint">The employee keeps the selected primary branch for history, and may receive visits from any checked branch.</p>
            <div>
              {data.branches.map((branch) => <label className="check" key={branch.id}>
                <input type="checkbox" name={`authorized_branch_${branch.id}`}
                  defaultChecked={(record.authorized_branch_ids ?? [Number(branchId)]).includes(branch.id)} />
                {branch.name}
              </label>)}
            </div>
          </fieldset>
        )}
        {kind === "customers" && (
          <>
            <Field label="Customer code (optional)" name="customer_code" placeholder="e.g. CUST-104" maxLength={30}
              pattern={String.raw`[A-Za-z0-9][A-Za-z0-9_\-]{0,29}`} title="Letters, numbers, hyphens, or underscores"
              defaultValue={record.customer_code ?? ""} />
            <Field label="Category (optional)" name="category" list="customer-categories" placeholder="e.g. Industrial"
              maxLength={60} defaultValue={record.category} />
            <datalist id="customer-categories">
              {[...new Set(["Residential", "Commercial", "Industrial", ...data.customers.map((row) => row.category).filter(Boolean)])].map(
                (category) => <option key={category} value={category} />,
              )}
            </datalist>
            {showField("customerContact") && <Field label="Contact person" name="contact" placeholder="e.g. Meera Rao"
              maxLength={150} defaultValue={record.contact} disabled={!hasField(data.user, "customerContact", fieldAction)} />}
          </>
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
          {data.user.role === "owner" && reportingManagers.length > 0 && <Pick
            label="Reporting manager (optional)"
            name="reporting_manager_id"
            options={reportingManagers}
            first="No reporting manager"
            defaultValue={record.reporting_manager_id ? String(record.reporting_manager_id) : ""}
          />}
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
            required={kind === "users" || invite || shortcut?.forInvitation}
          />
        )}
        {["customers", "employees"].includes(kind) && (
          <>
            {showField(kind === "customers" ? "customerPhone" : "employeePhone") && (
              <PhoneField label="Phone (optional)" name="phone" defaultValue={record.phone}
                disabled={kind === "customers" && !hasField(data.user, "customerPhone", fieldAction)} />
            )}
            {!shortcut && <Pick
              label="Status"
              name="status"
              options={["Active", "Inactive"]}
              defaultValue={record.status || "Active"}
            />}
          </>
        )}
        {addingCustomer && <section className="customer-sites wide" aria-label="Customer locations">
          <div>
            <h3>Site locations (optional)</h3>
            <p className="field-hint">Add a service address now or save the customer and add locations later.</p>
          </div>
          {sites.map((key, index) => (
            <fieldset key={key} className="form-grid">
              <legend>Location {index + 1}</legend>
              <LocationFields data={data} record={{}} prefix={`locations.${index}.`} fullName={false} />
              <button type="button" className="link-button danger wide" onClick={() => setSites(sites.filter(id => id !== key))}>
                Remove location {index + 1}
              </button>
            </fieldset>
          ))}
          <ActionButton icon={Plus} onClick={() => setSites([...sites, nextSite.current++])}>
            {sites.length ? "Add another location" : "Add location"}
          </ActionButton>
        </section>}
        {addingEmployee && !self && !shortcut && (
          <label className="check wide">
            <input
              type="checkbox"
              checked={invite}
              onChange={(event) => setInvite(event.target.checked)}
            />
            Create a sign-in invitation
          </label>
        )}
        {kind === "branches" && (
          <>
            <Field label="Branch code (optional)" name="branch_code" placeholder="e.g. MUM-WEST" maxLength={30}
              pattern={String.raw`[A-Za-z0-9][A-Za-z0-9_\-]{0,29}`} title="Letters, numbers, hyphens, or underscores"
              defaultValue={record.branch_code ?? ""} />
            <Field label="Address" name="address" placeholder="e.g. 24 Industrial Estate Road, Mumbai"
              maxLength={500} defaultValue={record.address} wide />
            <Field label="Dispatch contact (optional)" name="dispatch_contact_name" placeholder="e.g. West branch dispatch desk"
              maxLength={150} defaultValue={record.dispatch_contact_name} />
            <PhoneField label="Dispatch phone (optional)" name="dispatch_phone" defaultValue={record.dispatch_phone} />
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
            <Pick label="Default priority" name="default_priority" options={["Low", "Normal", "High", "Urgent"]}
              defaultValue={record.default_priority || "Normal"} />
            <div className="form-grid wide">
            <Field label="Description">
              <textarea name="description" rows={3} placeholder="e.g. Inspect the unit and record its operating condition." maxLength={1000} defaultValue={record.description} />
            </Field>
            <Field label="Default visit instructions">
              <textarea name="default_instructions" placeholder="e.g. Bring the pressure gauge and check in with the site supervisor."
                maxLength={4000} rows={3} defaultValue={record.default_instructions} />
            </Field>
            </div>
            <ChecklistEditor items={checklistItems} change={(items) => {
              setChecklistItems(items);
              setChecklistChanged(true);
            }} />
            <div className="form-grid wide">
            <label className="check">
              <input type="checkbox" name="requires_photo" defaultChecked={record.requires_photo} />
              Require a visit photo before submission
            </label>
            <label className="check">
              <input type="checkbox" name="requires_signature" defaultChecked={record.requires_signature} />
              Require a customer signature or an acknowledgement exception
            </label>
            </div>
          </>
        )}
        {kind === "users" && (
          <>
            <p className="muted wide">
              Share the invitation link with the team member. They’ll sign in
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
              value={relatedVisit}
              onChange={(event) => setRelatedVisit(event.target.value)}
              add={canCreateVisit ? { label: "Schedule a visit", onClick: () => setAddRelatedVisit(true) } : undefined}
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
    {nested && <DirectoryShortcutForm shortcut={nested} data={data} save={inlineSave} close={() => setNested(undefined)} />}
    {addRelatedVisit && <VisitForm data={data} close={() => setAddRelatedVisit(false)} single inlineSave={inlineSave}
      save={(path, body, method) => inlineSave(path, body, method, undefined, false, (id) => {
        setRelatedVisit(String(id));
        setAddRelatedVisit(false);
      })} />}
    </>
  );
}
function LocationFields({ data, record, prefix = "", fullName }: {
  data: Workspace;
  record: Editable;
  prefix?: string;
  fullName: boolean;
}) {
  const edit = Boolean(record.id);
  const fieldAction = edit ? "edit" : "add";
  const show = (field: FieldKey) => hasField(data.user, field, edit ? "view" : "add");
  const change = (field: FieldKey) => hasField(data.user, field, fieldAction);
  const [address, setAddress] = useState(record.address ?? "");
  const [pinDraft, setPinDraft] = useState<SitePinDraft>();
  const [radius, setRadius] = useState(String(record.radius || data.defaults?.default_geofence_radius || 100));
  const pin = record.latitude == null || record.longitude == null
    ? undefined : { latitude: record.latitude, longitude: record.longitude };
  const searchable = data.siteAddressSearch === true && change("siteGeofence");
  function chooseAddress({ label, latitude, longitude }: AddressMatch) {
    setAddress(label);
    setPinDraft({ point: { latitude, longitude }, focus: true });
  }
  return <>
    <Field label="Location name" name={prefix + "name"} placeholder="e.g. Andheri warehouse" maxLength={150} required wide={fullName}
      defaultValue={record.name} hint="Use a name your team will recognize when scheduling a visit." />
    <SiteAddress name={prefix + "address"} address={address} searchable={searchable}
      change={(value) => { setAddress(value); setPinDraft(undefined); }}
      choose={chooseAddress} />
    {show("siteGeofence") && <SitePinPicker prefix={prefix} address={address} initialAddress={record.address} initial={pin}
      radius={Number(radius)} editable={change("siteGeofence")} draft={pinDraft} onDraftChange={setPinDraft}
      searchable={searchable} chooseAddress={chooseAddress} />}
    <details className="location-disclosure wide">
      <summary><span>Help technicians find the site</span><span>Contact, opening hours and arrival instructions</span></summary>
      <div className="form-grid">
        {show("siteContact") && <Field label="On-site contact" name={prefix + "site_contact_name"} maxLength={150}
          placeholder="e.g. Neha Shah" defaultValue={record.site_contact_name} disabled={!change("siteContact")} />}
        {show("sitePhone") && <PhoneField label="On-site phone" name={prefix + "site_contact_phone"}
          defaultValue={record.site_contact_phone} disabled={!change("sitePhone")} />}
        <Field label="Opening hours" name={prefix + "operating_hours"} maxLength={300}
          placeholder="e.g. Mon–Fri, 9 am–5 pm" defaultValue={record.operating_hours} wide />
        <Field label="Arrival instructions" wide>
          <textarea name={prefix + "arrival_instructions"} rows={2} maxLength={1500} defaultValue={record.arrival_instructions}
            placeholder="e.g. Enter through Gate 2 and sign in at reception." />
        </Field>
      </div>
    </details>
    {(edit || show("siteGeofence")) && <details className="location-disclosure wide">
      <summary><span>Location settings</span><span>{edit ? "Availability and check-in distance" : "Check-in distance"}</span></summary>
      <div className="form-grid">
        {edit && <Pick label="Availability" name={prefix + "status"} defaultValue={record.status || "Active"}
          options={[["Active", "Active — can schedule visits"], ["Inactive", "Inactive — hide from scheduling"]]} />}
        {show("siteGeofence") && <Field label="Check-in distance (metres)" name={prefix + "radius"} type="number" min="5" max="5000"
          value={radius} onChange={(event) => setRadius(event.target.value)} disabled={!change("siteGeofence")} required
          hint="How far from the saved entrance a technician can check in." />}
      </div>
    </details>}
  </>;
}

export function LocationForm({ data, record, close, save, button, inlineSave }: {
  data: Workspace;
  record: Editable;
  close: Close;
  save: (body: FormValues) => Promise<void>;
  button?: string;
  inlineSave?: Save;
}) {
  const edit = Boolean(record.id);
  const customer = data.customers.find((item) => item.id === record.customer_id);
  const [customerId, setCustomerId] = useState("");
  const [addCustomer, setAddCustomer] = useState(false);
  const branch = data.branches.find((item) => item.id === customer?.branch_id);
  const customerDetails = [customer?.customer_code, branch?.name].filter(Boolean).join(" · ");
  return (
    <>
    <Modal title={edit ? "Edit location" : "Add location"} close={close}>
      {customer && <p className="location-context"><Building2 size={16} aria-hidden="true" />
        <span><strong>{customer.name}</strong>{customerDetails && ` · ${customerDetails}`}</span>
      </p>}
      <Form close={close} button={button ?? (edit ? "Save changes" : "Save location")} buttonIcon={edit ? SaveIcon : Plus}
        onSave={(body) => {
          if (body.unconfirmed_site_pin) throw new ApiError("Confirm the selected entrance or discard the selection before saving.");
          return save(body);
        }}>
        {customer
          ? <input type="hidden" name="customer_id" value={customer.id} />
          : <Pick label="Customer" name="customer_id" first="Select a customer" required value={customerId}
            onChange={(event) => setCustomerId(event.target.value)}
            add={inlineSave && hasSection(data.user, "customers", "add") ? {
              label: "Add customer", onClick: () => setAddCustomer(true),
            } : undefined}
            options={data.customers.map((item) =>
              [item.id, item.customer_code ? `${item.name} · ${item.customer_code}` : item.name])} />}
        <LocationFields data={data} record={record} fullName={Boolean(customer)} />
      </Form>
    </Modal>
    {addCustomer && inlineSave && <DirectoryShortcutForm data={data} save={inlineSave} close={() => setAddCustomer(false)}
      shortcut={{ kind: "customers", select: (id) => setCustomerId(String(id)) }} />}
    </>
  );
}

export function VisitForm({
  data,
  close,
  save,
  prefill,
  initialLocationId,
  inlineSave = save,
  single = false,
  returnFrom,
  returnInstructions,
  followupId,
}: {
  data: Workspace;
  close: Close;
  save: Save;
  prefill?: string;
  initialLocationId?: number;
  inlineSave?: Save;
  single?: boolean;
  returnFrom?: Visit;
  returnInstructions?: string;
  followupId?: number;
}) {
  const initialLocation = data.locations.find((item) => item.id === initialLocationId);
  const [customerId, setCustomer] = useState(String(initialLocation?.customer_id ?? ""));
  const initialWorkflow = returnFrom && data.workflows.find((item) => item.id === returnFrom.workflow_id);
  const [workflowId, setWorkflow] = useState(String(initialWorkflow?.id ?? ""));
  const [repeat, setRepeat] = useState(false);
  const [scheduledAt, setScheduledAt] = useState(() => prefill ? prefill + "T09:00" : localValue(Date.now() + 3_600_000, data.user));
  const [occurrences, setOccurrences] = useState("4");
  const [interval, setIntervalDays] = useState("7");
  const [duration, setDuration] = useState<number | string>(initialWorkflow?.duration ?? data.defaults?.default_visit_duration ?? 60);
  const [priority, setPriority] = useState(initialWorkflow?.default_priority ?? "Normal");
  const [instructions, setInstructions] = useState(returnInstructions ?? initialWorkflow?.default_instructions ?? "");
  const customer = data.customers.find((c) => c.id === Number(customerId));
  const [locationId, setLocation] = useState(String(initialLocation?.id ?? ""));
  const [nested, setNested] = useState<DirectoryShortcut>();
  const [employeeId, setEmployee] = useState(String(data.employees.find((item) =>
    item.id === returnFrom?.employee_id && item.status === "Active" &&
    (item.authorized_branch_ids ?? [item.branch_id]).includes(customer?.branch_id ?? -1))?.id ?? ""));
  const [additionalEmployeeIds, setAdditionalEmployeeIds] = useState<number[]>([]);
  const location = data.locations.find((item) => item.id === Number(locationId));
  const selectedEmployee = data.employees.find((item) => item.id === Number(employeeId));
  const fieldAccount = data.users.find((member) => member.employee_id === selectedEmployee?.id);
  const missing = [
    !data.customers.some((c) => c.status === "Active") && "an active customer",
    !data.employees.some((e) => e.status === "Active") && "an active employee",
    !data.workflows.length && "a visit type",
  ].filter(Boolean);
  const customerLocations = data.locations.filter((l) => l.customer_id === customer?.id && l.status !== "Inactive");
  const availableEmployees = data.employees.filter((e) => e.status === "Active" &&
    (e.authorized_branch_ids ?? [e.branch_id]).includes(customer?.branch_id ?? -1));
  const siteHint = location ? [location.address, location.operating_hours,
    hasField(data.user, "siteGeofence") && (location.latitude === null || location.longitude === null)
      ? "The technician can suggest an entrance pin on arrival." : undefined,
  ].filter(Boolean).join(" · ") : undefined;
  const employeeHint = selectedEmployee && fieldAccount && fieldAccount.status !== "Active"
    ? `Sign-in is ${fieldAccount.status.toLowerCase()}. Check Team access before the visit.`
    : selectedEmployee && !fieldAccount && data.user.role === "owner"
      ? "Send a sign-in invitation from Team access so this employee can open the assignment."
      : undefined;
  const canAddLocation = hasSection(data.user, "customers", "add");
  function selectCustomer(id: string) {
    setCustomer(id);
    setLocation("");
    setEmployee("");
    setAdditionalEmployeeIds([]);
  }
  function selectWorkflow(id: string, snapshot = data) {
    const previous = data.workflows.find((row) => row.id === Number(workflowId));
    const next = snapshot.workflows.find((row) => row.id === Number(id));
    setWorkflow(id);
    if (id && !next) return;
    const defaultDuration = data.defaults?.default_visit_duration ?? 60;
    setDuration((value) => Number(value) === (previous?.duration ?? defaultDuration) ? next?.duration ?? defaultDuration : value);
    setPriority((value) => value === (previous?.default_priority || "Normal") ? next?.default_priority || "Normal" : value);
    setInstructions((value) => value === (previous?.default_instructions || "") ? next?.default_instructions || "" : value);
  }
  return (
    <>
      <Modal title={returnFrom ? "Schedule a return visit" : "Schedule a visit"} close={close} width="form">
        {missing.length > 0 && <p className="schedule-setup">Before you can schedule this visit, add {missing.join(", ")}.</p>}
        <Form
          columns={4}
          close={close}
          button={returnFrom ? "Schedule return visit" : "Schedule visit"}
          buttonIcon={CalendarPlus}
          onSave={(body) =>
            save("/visits", {
              ...body,
              scheduled_at: isoFromLocal(body.scheduled_at, data.user),
              override: body.override === "on",
              ...(returnFrom && { return_from: returnFrom.id, location_id: locationId }),
              ...(followupId !== undefined && { followup_id: followupId }),
              ...(!returnFrom && { additional_employee_ids: additionalEmployeeIds }),
            })
          }
        >
          {returnFrom && <p className="schedule-setup wide">Linked to visit #{returnFrom.id} at {returnFrom.location}.</p>}
          <Pick
            label="Customer"
            name="customer_id"
            options={data.customers.filter((c) => c.status === "Active")
              .map((c) => [c.id, [c.name, c.customer_code,
                data.user.branch_id === null && data.branches.length > 1 ? data.branches.find((branch) => branch.id === c.branch_id)?.name : undefined,
              ].filter(Boolean).join(" · ")])}
            first="Select a customer"
            value={customerId}
            onChange={(e) => selectCustomer(e.target.value)}
            add={canAddLocation && !returnFrom ? { label: "Add customer", onClick: () => setNested({
              kind: "customers", select: (id, snapshot) => {
                selectCustomer(String(id));
                const first = snapshot?.locations.filter(site => site.customer_id === id && site.status === "Active")
                  .sort((a, b) => a.id - b.id)[0];
                if (first) setLocation(String(first.id));
              },
            }) } : undefined}
            required
            disabled={Boolean(returnFrom)}
          />
          <Pick label="Location" name="location_id" options={pair(customerLocations)}
            hint={siteHint}
            first={!customer ? "Choose a customer first" : !customerLocations.length ? "No active locations" : "Select a location"}
            value={locationId} onChange={(e) => setLocation(e.target.value)} disabled={!customer || Boolean(returnFrom)} required
            add={customer && canAddLocation && !returnFrom ? { label: "Add location", onClick: () => setNested({
              kind: "locations", record: { customer_id: customer.id }, select: (id) => setLocation(String(id)),
            }) } : undefined} />
          <Pick
            label="Assigned employee"
            name="employee_id"
            hint={employeeHint}
            options={pair(availableEmployees)}
            first={!customer ? "Choose a customer first" : !availableEmployees.length ? "No active employees in this branch" : "Select an employee"}
            value={employeeId}
            onChange={(e) => { setEmployee(e.target.value); setAdditionalEmployeeIds((current) => current.filter((id) => String(id) !== e.target.value)); }}
            disabled={!customer}
            required
            add={customer && hasSection(data.user, "employees", "add") ? { label: "Add employee", onClick: () => setNested({
              kind: "employees", fixedBranch: customer.branch_id, select: (id) => setEmployee(String(id)),
            }) } : undefined}
          />
          <Pick
            label="Visit type"
            name="workflow_id"
            options={pair(data.workflows)}
            first="Select a visit type"
            value={workflowId}
            onChange={(e) => selectWorkflow(e.target.value)}
            add={hasSection(data.user, "workflows", "add") ? { label: "Add visit type", onClick: () => setNested({
              kind: "workflows", select: (id, snapshot) => selectWorkflow(String(id), snapshot),
            }) } : undefined}
            required
          />
          {!returnFrom && <fieldset className="settings-working-days wide">
            <legend>Additional employees (optional)</legend>
            <p className="field-hint">Co-assignees can open this visit and coordinate with the primary employee. Select only people authorized for this branch.</p>
            <div>
              {availableEmployees.filter((employee) => String(employee.id) !== employeeId).map((employee) => <label className="check" key={employee.id}>
                <input type="checkbox" checked={additionalEmployeeIds.includes(employee.id)} disabled={!customer || additionalEmployeeIds.length >= 5 && !additionalEmployeeIds.includes(employee.id)}
                  onChange={(event) => setAdditionalEmployeeIds((current) => event.target.checked ? [...current, employee.id] : current.filter((id) => id !== employee.id))} />
                {employee.name}
              </label>)}
            </div>
          </fieldset>}
          <Field
            label={"Arrival time (" + tz(data.user) + ")"}
            name="scheduled_at"
            type="datetime-local"
            value={scheduledAt}
            onChange={(event) => setScheduledAt(event.target.value)}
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
          <Field label="Work order or ticket reference (optional)" name="work_order_reference"
            placeholder="e.g. WO-2026-0142" defaultValue={returnFrom?.work_order_reference} maxLength={80} />
          <Field label="Instructions" wide>
            <textarea name="instructions" placeholder="e.g. Inspect unit A-12 and bring the replacement filter." rows={2}
              maxLength={4000} value={instructions} onChange={(event) => setInstructions(event.target.value)} />
          </Field>
          {!returnFrom && !single && <label className="check wide">
            <input
              type="checkbox"
              checked={repeat}
              onChange={(e) => setRepeat(e.target.checked)}
            />
            Repeat this visit
          </label>}
          {repeat && (
            <>
              <Field
                label="Total visits (including the first)"
                type="number"
                min="2"
                max="26"
                name="occurrences"
              placeholder="e.g. 4"
                value={occurrences}
                onChange={(event) => setOccurrences(event.target.value)}
                required
              />
              <Field
                label="Repeat every (days)"
                type="number"
                name="interval_days"
              placeholder="e.g. 7"
                min="1"
                max="180"
                value={interval}
                onChange={(event) => setIntervalDays(event.target.value)}
                required
              />
            </>
          )}
          <ScheduleWarnings data={data} time={scheduledAt} duration={Number(duration)}
            employeeIds={[Number(employeeId), ...additionalEmployeeIds]}
            occurrences={repeat ? Number(occurrences) : 1} interval={repeat ? Number(interval) : 7} />
          <label className="check wide">
            <input type="checkbox" name="override" />
            Allow overlapping assignments
          </label>
        </Form>
      </Modal>
      {nested && <DirectoryShortcutForm shortcut={nested} data={data} save={inlineSave} close={() => setNested(undefined)} />}
    </>
  );
}
export function VisitDetail({
  visit,
  data,
  close,
  save,
  openFollowup,
  onRelatedVisit,
  scheduleReturn,
}: {
  visit: Visit;
  data: Workspace;
  close: Close;
  save: Save;
  openFollowup: (request?: FollowupRequest) => void;
  onRelatedVisit: (visit: Visit) => void;
  scheduleReturn?: (visit: Visit, request?: FollowupRequest) => void;
}) {
  const [detail, setDetail] = useState<VisitDetails | null>(null);
  const [error, setError] = useState("");
  const [action, setAction] = useState("");
  const [newTime, setNewTime] = useState(() => localValue(visit.scheduled_at, data.user));
  const [review, setReview] = useState("Approved");
  const [reassignEmployee, setReassignEmployee] = useState("");
  const [addReassignEmployee, setAddReassignEmployee] = useState(false);
  const [section, setSection] = useState<"summary" | "evidence" | "report">("summary");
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
  const nextVisit = data.visits.find((row) => row.previous_visit_id === visit.id);
  const previousVisit = visit.previous_visit_id && data.visits.find((row) => row.id === visit.previous_visit_id);
  const canScheduleReturn = scheduleReturn &&
    (visit.status === "Completed" || (visit.status === "Cancelled" && previousVisit)) && !nextVisit &&
    data.locations.some((row) => row.id === visit.location_id && row.status === "Active") &&
    data.customers.some((row) => row.id === visit.customer_id && row.status === "Active");
  const canPrint = visit.status === "Completed" && visit.review === "Approved" && hasSection(data.user, "reports");
  return (
    <>
    <Modal title={visit.customer} close={close} width="wide">
      <div className="detail">
        <div className="detail-top">
          <span>
            <MapPin size={16} />
            {visit.location} · {visit.address}
          </span>
          <Badge>{visit.status}</Badge>
        </div>
        <div className="permission-switch visit-detail-switch" role="group" aria-label="Visit details">
          <button type="button" aria-pressed={section === "summary"} onClick={() => setSection("summary")}>Summary</button>
          <button type="button" aria-pressed={section === "evidence"} onClick={() => setSection("evidence")}>Work and activity</button>
          {canPrint && <button type="button" aria-pressed={section === "report"} onClick={() => setSection("report")}>Service report</button>}
        </div>
        {section === "summary" && <>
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
          {visit.additional_employees?.length ? <div>
            <span>Also assigned</span>
            <strong>{visit.additional_employees.map((employee) => employee.name).join(", ")}</strong>
          </div> : null}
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
        {detail && <SitePinReview key={visit.id} execution={detail.execution}
          canDecide={hasSection(data.user, "visits", "review") && hasField(data.user, "siteGeofence", "edit")}
          decide={(action) => save(`/visits/${visit.id}/site-pin`, { action, version: visit.version }, "PATCH", visit.id, false)} />}
        <div className="detail-actions">
          {previousVisit && <ActionButton icon={CalendarDays} onClick={() => onRelatedVisit(previousVisit)}>
            Previous visit #{previousVisit.id}
          </ActionButton>}
          {nextVisit && <ActionButton icon={CalendarDays} onClick={() => onRelatedVisit(nextVisit)}>
            {visit.status === "Missed" ? "Replacement" : "Return visit"} #{nextVisit.id}
          </ActionButton>}
          {canScheduleReturn && <ActionButton icon={CalendarPlus} onClick={() => scheduleReturn(visit, followupRequest ?? undefined)}>
            {visit.status === "Cancelled" ? "Rebook linked visit" : "Schedule return visit"}
          </ActionButton>}
          {mutable && (
            <>
              {(visit.status === "Scheduled" || hasSection(data.user, "visits", "add")) &&
                <ActionButton icon={CalendarClock} onClick={() => setAction("reschedule")}>Reschedule</ActionButton>}
              {hasSection(data.user, "employees") && <ActionButton icon={UserRoundCog}
                onClick={() => { setReassignEmployee(""); setAction("reassign"); }}>Reassign</ActionButton>}
              {visit.status === "Scheduled" && <ActionButton icon={Pencil} onClick={() => setAction("edit-reference")}>Edit work order</ActionButton>}
              {visit.status === "Scheduled" &&
                Date.parse(visit.scheduled_at) + (visit.duration + (data.defaults?.late_grace_minutes ?? 15)) * 60_000 <= Date.now() && (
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
            {action === "reschedule" && (<>
              <Field
                label={"New time (" + tz(data.user) + ")"}
                type="datetime-local"
                name="scheduled_at"
                value={newTime}
                onChange={(event) => setNewTime(event.target.value)}
                required
                wide
              />
              <ScheduleWarnings data={data} time={newTime} duration={visit.duration}
                employeeIds={[visit.employee_id, ...visit.additional_employees?.map(({ id }) => id) ?? []]} exclude={visit.id} />
            </>)}
            {action === "reassign" && (
              <Pick
                label="New employee"
                options={pair(
                  data.employees.filter(
                    (e) =>
                      e.status === "Active" &&
                      (e.authorized_branch_ids ?? [e.branch_id]).includes(visit.branch_id) &&
                      e.id !== visit.employee_id,
                  ),
                )}
                first="Select an employee"
                name="employee_id"
                value={reassignEmployee}
                onChange={(event) => setReassignEmployee(event.target.value)}
                add={hasSection(data.user, "employees", "add") ? {
                  label: "Add employee", onClick: () => setAddReassignEmployee(true),
                } : undefined}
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
        </>}
        {section === "evidence" && detail && <>
          <RecordDetails detail={detail} timezone={data.user.timezone} photoPath={`/visits/${visit.id}/photos`} />
          {reviewable && <div className="detail-actions"><ActionButton icon={ClipboardCheck} className="primary"
            onClick={() => { setSection("summary"); setAction("review"); }}>Review visit</ActionButton></div>}
        </>}
        {section === "report" && canPrint && detail && <ServiceReport visit={visit} detail={detail} user={data.user} />}
        {error && <p role="alert" className="form-error">{error}</p>}
        {!detail && !error && <p role="status">Loading visit details…</p>}
      </div>
    </Modal>
    {addReassignEmployee && <DirectoryShortcutForm data={data} save={save} close={() => setAddReassignEmployee(false)}
      shortcut={{ kind: "employees", fixedBranch: visit.branch_id, select: (id) => setReassignEmployee(String(id)) }} />}
    </>
  );
}
