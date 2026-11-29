import React, {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
} from "react";
import { CalendarDays, Clock3, MapPin, X } from "lucide-react";
import { Badge, Empty } from "./dashboard";
import type {
  Activity,
  DirectoryRows,
  EntityKind,
  Visit,
  Workspace,
} from "@fieldvisit/contracts";
import { api, formatTime, isoFromLocal, localValue, tz } from "./lib";

type Close = () => void;
type FormValues = Record<string, string>;
export type EntityFormKind = EntityKind | "users" | "followups";
export type Editable = Partial<
  DirectoryRows["branches"] &
    DirectoryRows["employees"] &
    DirectoryRows["customers"] &
    DirectoryRows["locations"] &
    DirectoryRows["workflows"] & { visit_id: number }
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
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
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
          <h2>{title}</h2>
          <button
            className="icon-button"
            aria-label="Close dialog"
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
  ...props
}: InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  wide?: boolean;
  children?: ReactNode;
}) {
  return (
    <label className={wide ? "wide" : undefined}>
      <span>{label}</span>
      {children || <input {...props} />}
    </label>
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
  grid = true,
}: {
  children: ReactNode;
  onSave: (body: FormValues) => Promise<void>;
  close?: Close;
  button?: string;
  grid?: boolean;
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const body = Object.fromEntries(
        Array.from(new FormData(event.currentTarget), ([key, value]) => [
          key,
          String(value),
        ]),
      );
      await onSave(body);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save changes.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className={grid ? "form-grid" : "form-stack"}>
      {children}
      {error && (
        <p className="form-error wide" role="alert">
          {error}
        </p>
      )}
      <div className="form-actions wide">
        {close && (
          <button type="button" className="secondary" onClick={close}>
            Cancel
          </button>
        )}
        <button className="primary" disabled={busy}>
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
  const label = labels[kind];
  return (
    <Modal title={(edit ? "Edit " : "Add ") + label} close={close}>
      <Form
        close={close}
        button={edit ? "Save changes" : "Add " + label}
        onSave={(body) =>
          save(
            "/" + kind + (edit ? "/" + record.id : ""),
            body,
            edit ? "PATCH" : "POST",
          )
        }
      >
        {kind !== "followups" && (
          <Field
            label={kind === "workflows" ? "Visit type name" : "Name"}
            name="name"
            defaultValue={record.name}
            required
            wide={["locations", "branches", "workflows"].includes(kind)}
          />
        )}
        {["customers", "employees", "users"].includes(kind) && (
          <Pick
            label="Branch"
            name="branch_id"
            options={pair(data.branches)}
            defaultValue={record.branch_id || data.branches[0]?.id}
            required
          />
        )}
        {kind === "customers" && (
          <Field
            label="Contact person"
            name="contact"
            defaultValue={record.contact}
          />
        )}
        {kind === "employees" && (
          <Field
            label="Designation"
            name="designation"
            defaultValue={record.designation}
          />
        )}
        {["customers", "employees", "users"].includes(kind) && (
          <Field
            label="Email"
            type="email"
            name="email"
            defaultValue={record.email}
            required={kind === "users"}
          />
        )}
        {["customers", "employees"].includes(kind) && (
          <>
            <Field
              label="Phone"
              name="phone"
              type="tel"
              defaultValue={record.phone}
            />
            <Pick
              label="Status"
              name="status"
              options={["Active", "Inactive"]}
              defaultValue={record.status || "Active"}
            />
          </>
        )}
        {["locations", "branches"].includes(kind) && (
          <Field
            label="Address"
            name="address"
            defaultValue={record.address}
            required={kind === "locations"}
            wide
          />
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
            <Field
              label="Latitude"
              name="latitude"
              type="number"
              step="any"
              min="-90"
              max="90"
              defaultValue={record.latitude ?? ""}
            />
            <Field
              label="Longitude"
              name="longitude"
              type="number"
              step="any"
              min="-180"
              max="180"
              defaultValue={record.longitude ?? ""}
            />
            <Field
              label="Geofence radius (metres)"
              name="radius"
              type="number"
              min="5"
              max="5000"
              defaultValue={record.radius || 100}
              required
            />
          </>
        )}
        {kind === "workflows" && (
          <>
            <Field
              label="Expected duration (minutes)"
              name="duration"
              type="number"
              min="5"
              max="1440"
              defaultValue={record.duration || 60}
              required
            />
            <Field label="Description" wide>
              <textarea name="description" defaultValue={record.description} />
            </Field>
            <Field label="Checklist items (one per line)" wide>
              <textarea
                name="checklist"
                rows={4}
                defaultValue={record.checklist}
              />
            </Field>
          </>
        )}
        {kind === "users" && (
          <>
            <Pick
              label="Role"
              name="role"
              options={[
                ["manager", "Operations manager"],
                ["viewer", "Reporting user"],
              ]}
            />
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
              <textarea name="action" rows={3} required />
            </Field>
            <Field label="Due date" name="due" type="date" required />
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
  const customer = data.customers.find((c) => c.id === Number(customerId));
  const [locationId, setLocation] = useState("");
  const [employeeId, setEmployee] = useState("");
  const missing = [
    !data.customers.some(
      (c) =>
        c.status === "Active" &&
        data.locations.some((l) => l.customer_id === c.id),
    ) && "a customer with a location",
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
            options={pair(data.customers.filter((c) => c.status === "Active"))}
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
              data.locations.filter((l) => l.customer_id === customer?.id),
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
          <Pick
            label="Visit type"
            name="workflow_id"
            options={pair(data.workflows)}
            first="Select a visit type"
            value={workflowId}
            onChange={(e) => {
              setWorkflow(e.target.value);
              setDuration(
                data.workflows.find((w) => w.id === Number(e.target.value))
                  ?.duration || 60,
              );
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
            defaultValue="Normal"
          />
          <Field label="Instructions" wide>
            <textarea name="instructions" rows={2} />
          </Field>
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
                defaultValue="4"
                required
              />
              <Field
                label="Repeat every (days)"
                type="number"
                name="interval_days"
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
  openFollowup: Close;
}) {
  const [detail, setDetail] = useState<{ activity: Activity[] } | null>(null);
  const [error, setError] = useState("");
  const [action, setAction] = useState("");
  const [review, setReview] = useState("Approved");
  useEffect(() => {
    let live = true;
    api<{ activity: Activity[] }>("/visits/" + visit.id)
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
  const mutable =
    ["Scheduled", "Missed"].includes(visit.status) &&
    data.user.role !== "viewer";
  const reviewable =
    visit.status === "Completed" &&
    visit.review &&
    visit.review !== "Approved" &&
    data.user.role !== "viewer";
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
        {visit.instructions && (
          <div>
            <h3>Instructions</h3>
            <p>{visit.instructions}</p>
          </div>
        )}
        {visit.checklist && (
          <div>
            <h3>Assigned checklist</h3>
            <ul>
              {visit.checklist
                .split("\n")
                .filter(Boolean)
                .map((item, index) => (
                  <li key={index}>{item}</li>
                ))}
            </ul>
          </div>
        )}
        <div className="detail-actions">
          {mutable && (
            <>
              <button
                className="secondary"
                onClick={() => setAction("reschedule")}
              >
                Reschedule
              </button>
              <button
                className="secondary"
                onClick={() => setAction("reassign")}
              >
                Reassign
              </button>
              {visit.status === "Scheduled" && (
                <button
                  className="secondary danger"
                  onClick={() => setAction("cancel")}
                >
                  Cancel visit
                </button>
              )}
            </>
          )}
          {reviewable && (
            <button className="secondary" onClick={() => setAction("review")}>
              Review visit
            </button>
          )}
          {data.user.role !== "viewer" && (
            <button className="secondary" onClick={openFollowup}>
              Add follow-up
            </button>
          )}
        </div>
        {action && (
          <Form
            key={action}
            close={() => setAction("")}
            button={
              action === "cancel" ? "Confirm cancellation" : "Save decision"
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
            <Field
              label={
                action === "review" && review === "Approved"
                  ? "Notes (optional)"
                  : "Reason"
              }
              wide
            >
              <textarea
                name="reason"
                required={action !== "review" || review !== "Approved"}
              />
            </Field>
            {["reschedule", "reassign"].includes(action) && (
              <label className="check wide">
                <input type="checkbox" name="override" />
                Allow overlapping assignments
              </label>
            )}
          </Form>
        )}
        <div>
          <h3>Activity history</h3>
          {error && (
            <p role="alert" className="form-error">
              {error}
            </p>
          )}
          {!detail && !error && <p>Loading activity…</p>}
          {detail?.activity.length === 0 && (
            <Empty text="No activity recorded." />
          )}
          {detail?.activity.map((event) => (
            <div key={event.id} className="history-row">
              <strong>{event.action}</strong>
              <span>
                {event.actor} ·{" "}
                {formatTime(event.at, data.user, {
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                  hour: "numeric",
                  minute: "2-digit",
                })}
              </span>
              {event.details && <p>{event.details}</p>}
            </div>
          ))}
        </div>
      </div>
    </Modal>
  );
}
