import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { Building2, ChevronRight, CreditCard, LockKeyhole, MapPin, Pencil, Plus, Save as SaveIcon, Shield, UserRound, Workflow } from "lucide-react";
import type { BillingEvent, BillingInvoice, Workspace } from "@fieldvisit/contracts";
import { hasField, hasSection } from "@fieldvisit/contracts/permissions";
import { canOpenSetting, pagePaths, settingPaths, type Open, type Setting } from "../../app/navigation";
import { ClearFilters, Header, SearchBox, IconAction } from "../../components/layout";
import { Pagination, RowNumber, RowNumberHeading, rowNumber, useLocalPage } from "../../components/pagination";
import { Badge, Empty } from "../../dashboard";
import { Field, Form, Pick, type Save } from "../../forms";
import { AccountSettings, TeamAccess } from "../auth/account-settings";
import { Permissions } from "./permissions";
import { CompanySettings } from "./company-settings";
import { api, errorText } from "../../lib";

const sections = [
  { id: "company", label: "Company profile", icon: Building2 },
  { id: "branches", label: "Branches", icon: MapPin },
  { id: "policies", label: "Visit policies", icon: Workflow },
  { id: "team", label: "Team access", icon: Shield },
  { id: "permissions", label: "Roles and permissions", icon: LockKeyhole },
  { id: "billing", label: "Billing", icon: CreditCard },
  { id: "account", label: "My account", icon: UserRound },
] as const;
function matches(query: string, ...values: (string | null | undefined)[]) {
  return values.some((value) => value?.toLowerCase().includes(query.trim().toLowerCase()));
}

const weekdays = [
  ["Mon", "Monday"], ["Tue", "Tuesday"], ["Wed", "Wednesday"], ["Thu", "Thursday"],
  ["Fri", "Friday"], ["Sat", "Saturday"], ["Sun", "Sunday"],
] as const;

function WorkspaceDefaultsForm({ data, save }: { data: Workspace; save: Save }) {
  const defaults = data.defaults;
  const workingDays = defaults?.working_days ?? ["Mon", "Tue", "Wed", "Thu", "Fri"];
  const notificationPreferences = defaults?.notification_preferences ?? { assignment: true, review: true, reschedule: true, reminder: true, followup: true };
  const notificationOptions = [
    ["assignment", "Assignment changes"], ["review", "Visit review and exceptions"], ["reschedule", "Rescheduling"],
    ["reminder", "Visit reminders"], ["followup", "Follow-up handoffs"],
  ] as const;
  return <>
    <div className="section-head">
      <div><h2>Workspace defaults</h2><p>Set defaults for new visit types and customer sites.</p></div>
    </div>
    <Form columns={4} button="Save workspace defaults" buttonIcon={SaveIcon} onSave={(body) => {
      const days = weekdays.filter(([day]) => body[day] === "on").map(([day]) => day);
      if (!days.length) throw new Error("Select at least one working day.");
      const {
        default_visit_duration, default_geofence_radius, working_hours_start, working_hours_end,
        early_checkin_minutes, late_grace_minutes, approval_policy,
      } = body;
      return save("/organization", {
        default_visit_duration, default_geofence_radius, working_hours_start, working_hours_end,
        early_checkin_minutes, late_grace_minutes, approval_policy,
        working_days: days.join(","),
        ...Object.fromEntries(notificationOptions.map(([key]) => [`notification_${key}`, body[`notification_${key}`] === "on"])),
      }, "PATCH", undefined, false);
    }}>
      <Field name="default_visit_duration" label="New visit type duration (minutes)" type="number" min={5} max={1440} placeholder="e.g. 60"
        defaultValue={defaults?.default_visit_duration ?? 60} required />
      <Field name="default_geofence_radius" label="New site geofence radius (metres)" type="number" min={5} max={5000} placeholder="e.g. 100"
        defaultValue={defaults?.default_geofence_radius ?? 100} required />
      <fieldset className="settings-working-days wide">
        <legend>Working days</legend>
        <p className="field-hint">Visits outside these days or hours can still be saved. Times use {data.user.timezone}.</p>
        <div>
          {weekdays.map(([day, label]) => <label className="check" key={day}>
            <input type="checkbox" name={day} defaultChecked={workingDays.includes(day)} /> {label}
          </label>)}
        </div>
      </fieldset>
      <Field name="working_hours_start" label="Working hours start" type="time"
        defaultValue={defaults?.working_hours?.start ?? "09:00"} required />
      <Field name="working_hours_end" label="Working hours end" type="time"
        defaultValue={defaults?.working_hours?.end ?? "18:00"} required />
      <Field name="early_checkin_minutes" label="Early arrival allowance (minutes)" type="number" min={0} max={1440} placeholder="e.g. 30"
        defaultValue={defaults?.early_checkin_minutes ?? 30} required
        hint="Earlier check-ins are flagged. Technicians can continue." />
      <Field name="late_grace_minutes" label="Late arrival grace period (minutes)" type="number" min={0} max={1440} placeholder="e.g. 15"
        defaultValue={defaults?.late_grace_minutes ?? 15} required
        hint="Later check-ins are flagged. Technicians can continue." />
      <Pick name="approval_policy" label="Visit approval"
        defaultValue={defaults?.approval_policy ?? "Manager review"}
        options={[["Manager review", "Manager reviews all visits"], ["Automatic approval", "Automatically approve eligible visits"]]}
        hint="Exceptions, corrections, and linked return visits still go to a manager." />
      <fieldset className="settings-working-days wide">
        <legend>In-app notifications</legend>
        <p className="field-hint">Choose which operational notifications appear in the workspace inbox.</p>
        <div>
          {notificationOptions.map(([key, label]) => <label className="check" key={key}>
            <input type="checkbox" name={`notification_${key}`} defaultChecked={notificationPreferences[key]} /> {label}
          </label>)}
        </div>
      </fieldset>
    </Form>
  </>;
}

export function WorkspaceSettings({
  data,
  section,
  open,
  save,
  logoutEverywhere,
}: {
  data: Workspace;
  section: Setting;
  open: Open;
  save: Save;
  logoutEverywhere: () => Promise<void>;
}) {
  const top = useRef<HTMLDivElement>(null);
  const tabs = useRef<HTMLElement>(null);
  const available = sections.filter(({ id }) => canOpenSetting(data.user, id));
  useEffect(() => {
    const nav = tabs.current;
    const active = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (nav && active) {
      const item = active.getBoundingClientRect();
      const viewport = nav.getBoundingClientRect();
      if (item.left < viewport.left) nav.scrollLeft += item.left - viewport.left;
      if (item.right > viewport.right) nav.scrollLeft += item.right - viewport.right;
    }
    if (top.current && top.current.getBoundingClientRect().top < 0)
      top.current.scrollIntoView({ block: "start" });
  }, [section]);

  return (
    <div className="settings-screen" ref={top}>
      <Header title="Settings" description={data.user.organization} />
      <div className="settings-layout">
        <nav className="panel settings-nav" aria-label="Settings sections" ref={tabs}>
          {available.map(({ id, label, icon: Icon }) => (
            <Link key={id} to={settingPaths[id]} className="settings-nav-link"
              aria-current={section === id ? "page" : undefined}>
              <Icon size={17} aria-hidden="true" /><span>{label}</span>
            </Link>
          ))}
        </nav>
        <div className="settings-content">
          {canOpenSetting(data.user, "company") && <div hidden={section !== "company"}><CompanySettings data={data} save={save} /></div>}
          {section === "branches" && <Branches data={data} open={open} />}
          {section === "policies" && <VisitPolicies data={data} open={open} save={save} />}
          {section === "team" && <TeamAccess data={data} save={save} invite={() => open("users")} />}
          {canOpenSetting(data.user, "permissions") && <div hidden={section !== "permissions"}><Permissions policies={data.accessPolicies} members={data.users} save={save} /></div>}
          {section === "billing" && <BillingSettings data={data} save={save} />}
          {section === "account" && (
            <AccountSettings
              user={data.user}
              branch={data.branches.find((branch) => branch.id === data.user.branch_id)?.name}
              save={save}
              logoutEverywhere={logoutEverywhere}
            />
          )}
        </div>
      </div>
    </div>
  );
}

function BillingSettings({ data, save }: { data: Workspace; save: Save }) {
  const [events, setEvents] = useState<BillingEvent[]>([]);
  const [invoices, setInvoices] = useState<BillingInvoice[]>([]);
  const [cancelReason, setCancelReason] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [cancelAt, setCancelAt] = useState(data.subscription?.cancel_at ?? null);
  const [graceDays, setGraceDays] = useState(String(data.subscription?.billing_grace_days ?? 7));
  const [checkoutPlan, setCheckoutPlan] = useState(data.subscription?.plan ?? "starter");
  const [checkoutInterval, setCheckoutInterval] = useState("monthly");
  const [hasPaidSubscription, setHasPaidSubscription] = useState<boolean>();
  const subscription = data.subscription;
  async function load() {
    const result = await api<{
      events: BillingEvent[]; invoices: BillingInvoice[];
      subscription: { stripe_subscription_id: string | null; subscription_status: string };
    }>("/organization/billing");
    setEvents(result.events); setInvoices(result.invoices);
    setHasPaidSubscription(Boolean(result.subscription.stripe_subscription_id) && result.subscription.subscription_status !== "cancelled");
  }
  useEffect(() => { void load().catch((reason) => setError(errorText(reason))); }, []);
  if (!subscription) return <section className="panel"><h2>Billing</h2><p>Billing details are unavailable.</p></section>;
  async function cancel() {
    if (!cancelReason.trim()) { setError("Explain why you are cancelling before continuing."); return; }
    setBusy(true); setError("");
    try { const result = await api<{ cancel_at: string }>("/organization/billing/cancel", "POST", { reason: cancelReason }); setCancelAt(result.cancel_at); setCancelReason(""); await load(); }
    catch (reason) { setError(errorText(reason)); } finally { setBusy(false); }
  }
  async function resume() {
    setBusy(true); setError("");
    try { await api("/organization/billing/resume", "POST"); setCancelAt(null); await load(); }
    catch (reason) { setError(errorText(reason)); } finally { setBusy(false); }
  }
  async function saveGracePeriod() {
    setBusy(true); setError("");
    try { await save("/organization", { billing_grace_days: Number(graceDays) }, "PATCH", undefined, false); }
    catch (reason) { setError(errorText(reason)); } finally { setBusy(false); }
  }
  async function checkout() {
    setBusy(true); setError("");
    try {
      const result = hasPaidSubscription
        ? await api<{ url: string }>("/organization/billing/portal", "POST")
        : await api<{ url: string }>("/organization/billing/checkout", "POST", { plan: checkoutPlan, interval: checkoutInterval });
      window.location.assign(result.url);
    } catch (reason) { setError(errorText(reason)); setBusy(false); }
  }
  return <section className="panel settings-panel billing-panel">
    <div className="section-head"><div><h2>Billing</h2><p>Manage the workspace subscription and keep a record of commercial changes.</p></div><Badge>{subscription.status}</Badge></div>
    <div className="report-totals"><div><span>Plan</span><strong>{subscription.plan_label}</strong></div><div><span>Employee limit</span><strong>{subscription.limits.employees}</strong></div><div><span>Renewal</span><strong>{subscription.renews_at ? new Date(subscription.renews_at).toLocaleDateString() : "Not scheduled"}</strong></div></div>
    {data.user.role === "owner" && hasPaidSubscription === true && <div className="form-stack">
      <h3>Paid subscription</h3>
      <p className="field-hint">Open Stripe to manage your plan and payment method.</p>
      <button className="primary" type="button" disabled={busy} onClick={() => void checkout()}>Manage paid subscription</button>
    </div>}
    {data.user.role === "owner" && hasPaidSubscription === false && <div className="form-stack"><h3>Change plan</h3><p className="field-hint">Checkout opens securely with the configured payment provider. The new plan applies only after payment confirmation.</p><Pick label="Plan" value={checkoutPlan} options={[["starter", "Starter"], ["growth", "Growth"], ["scale", "Scale"]]} onChange={(event) => setCheckoutPlan(event.target.value as "starter" | "growth" | "scale")} /><Pick label="Billing interval" value={checkoutInterval} options={[["monthly", "Monthly"], ["annual", "Annual"]]} onChange={(event) => setCheckoutInterval(event.target.value)} /><button className="primary" type="button" disabled={busy} onClick={() => void checkout()}>Continue to secure checkout</button></div>}
    {data.user.role === "owner" && <div className="form-stack"><Field label="Failed-payment grace period (days)" type="number" min={0} max={90} placeholder="e.g. 7" value={graceDays} onChange={(event) => setGraceDays(event.target.value)} /><button className="secondary" type="button" disabled={busy} onClick={() => void saveGracePeriod()}>Save grace period</button><p className="field-hint">Operational changes remain available during this period after a failed payment; billing and historical data stay accessible.</p></div>}
    {cancelAt ? <div className="notice"><p>Cancellation is scheduled for {new Date(cancelAt).toLocaleDateString()}.</p><button className="secondary" type="button" disabled={busy} onClick={() => void resume()}>Keep subscription</button></div> : <div className="form-stack"><Field label="Cancellation reason" value={cancelReason} maxLength={1200} placeholder="Tell us why you are leaving." onChange={(event) => setCancelReason(event.target.value)} /><button className="secondary danger" type="button" disabled={busy} onClick={() => void cancel()}>Schedule cancellation</button></div>}
    {error && <p className="form-error" role="alert">{error}</p>}
    <h3>Invoices</h3>
    {!invoices.length ? <p className="muted">Invoices will appear here after the payment provider confirms one.</p> : <div className="table-scroll"><table><thead><tr><th>Issued</th><th>Amount</th><th>Status</th><th>Invoice</th></tr></thead><tbody>{invoices.map((invoice) => <tr key={invoice.id}><td>{invoice.issued_at ? new Date(invoice.issued_at).toLocaleDateString() : new Date(invoice.created_at).toLocaleDateString()}</td><td>{(invoice.amount_minor / 100).toLocaleString(undefined, { style: "currency", currency: invoice.currency })}</td><td>{invoice.status}</td><td>{invoice.pdf_url ? <a className="button secondary" href={invoice.pdf_url} target="_blank" rel="noreferrer">Download PDF</a> : invoice.hosted_url ? <a className="button secondary" href={invoice.hosted_url} target="_blank" rel="noreferrer">View invoice</a> : "—"}</td></tr>)}</tbody></table></div>}
    <h3>Billing activity</h3>
    {!events.length ? <p className="muted">No billing activity recorded yet.</p> : <div className="table-scroll"><table><thead><tr><th>Date</th><th>Event</th><th>Status</th><th>Reason</th></tr></thead><tbody>{events.map((event) => <tr key={event.id}><td>{new Date(event.occurred_at).toLocaleString()}</td><td>{event.kind.replaceAll("_", " ")}</td><td>{event.status}</td><td>{event.reason || "—"}</td></tr>)}</tbody></table></div>}
  </section>;
}

function Branches({ data, open }: { data: Workspace; open: Open }) {
  const [query, setQuery] = useState("");
  const owner = data.user.role === "owner";
  const showDispatch = hasField(data.user, "dispatchContact") || hasField(data.user, "dispatchPhone");
  const rows = data.branches.filter((row) => matches(query, row.name, row.branch_code, row.address, row.dispatch_contact_name, row.dispatch_phone));
  const page = useLocalPage(rows, query);
  return (
    <>
      <section className="panel settings-panel">
        <div className="section-head">
          <div>
            <h2>Branches</h2>
            <p>Find the office address and dispatch contact for each branch you can access.</p>
          </div>
          {owner && <button className="primary" onClick={() => open("branches")}><Plus size={16} /> Add branch</button>}
        </div>
        {data.branches.length > 0 && (
          <div className="filters">
            <SearchBox value={query} onChange={setQuery} placeholder="Search branches" />
            <ClearFilters active={Boolean(query) || page.controls.page > 1}
              onClear={() => { setQuery(""); page.controls.change(1); }} />
            <span className="result-count">{rows.length} of {data.branches.length} branches</span>
          </div>
        )}
        {rows.length ? (
          <div className="table-scroll">
            <table className="settings-table" role="table" aria-label="Branches">
              <thead><tr><RowNumberHeading /><th>Branch</th><th>Address</th>{showDispatch && <th>Dispatch contact</th>}{owner && <th>Actions</th>}</tr></thead>
              <tbody role="rowgroup">
                {page.items.map((row, index) => (
                  <tr key={row.id} role="row">
                    <RowNumber value={rowNumber(index, page.controls)} />
                    <td role="cell"><strong>{row.name}</strong>{row.branch_code && <span className="cell-sub">{row.branch_code}</span>}</td>
                    <td role="cell" data-label="Address">{row.address || <span className="muted">No address</span>}</td>
                    {showDispatch && <td role="cell" data-label="Dispatch contact">
                      <div>
                        {row.dispatch_contact_name || (!row.dispatch_phone && <span className="muted">No dispatch contact</span>)}
                        {row.dispatch_phone && <span className={row.dispatch_contact_name ? "cell-sub" : undefined}>{row.dispatch_phone}</span>}
                      </div>
                    </td>}
                    {owner && <td role="cell" className="table-actions"><IconAction icon={Pencil} label={"Edit branch " + row.name} onClick={() => open("branches", row)} /></td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty icon={MapPin} text={query.trim() ? "No branches match your search." : "No branches are available."} />}
        <Pagination {...page.controls} label="Branches" />
      </section>
      <section className="panel settings-panel">
        <div className="section-head">
          <div>
            <h2>Branch access and dispatch</h2>
            <p>Managers and reporting users are assigned to a branch. Field employees see the branch dispatch contact on their visit assignments.</p>
          </div>
        </div>
        {owner && <div className="settings-link"><Link to={settingPaths.team}>Manage team access <ChevronRight size={15} aria-hidden="true" /></Link></div>}
      </section>
    </>
  );
}

function VisitPolicies({ data, open, save }: { data: Workspace; open: Open; save: Save }) {
  const [typeQuery, setTypeQuery] = useState("");
  const [siteQuery, setSiteQuery] = useState("");
  const owner = data.user.role === "owner";
  const canViewSites = hasField(data.user, "siteGeofence");
  const canEditSites = hasField(data.user, "siteGeofence", "edit");
  const canViewTypes = hasSection(data.user, "workflows");
  const options = [
    { id: "defaults", label: "Workspace defaults", visible: owner },
    { id: "types", label: "Visit types", visible: canViewTypes },
    { id: "geofences", label: "Site geofences", visible: canViewSites },
  ].filter((item) => item.visible);
  const [selected, setSelected] = useState(options[0]?.id);
  const current = options.find(({ id }) => id === selected)?.id ?? options[0]?.id;
  const customers = new Map(data.customers.map((customer) => [customer.id, customer.name]));
  const types = useLocalPage(data.workflows.filter((row) => matches(typeQuery, row.name, row.description)), typeQuery);
  const sites = useLocalPage(data.locations.filter((row) => matches(siteQuery, row.name, row.address, customers.get(row.customer_id))), siteQuery);

  return (
    <>
      {options.length > 1 && <div className="panel permission-switch settings-subnav" role="group" aria-label="Visit policy category">
        {options.map(({ id, label }) => <button type="button" key={id} aria-pressed={current === id}
          onClick={() => setSelected(id)}>{label}</button>)}
      </div>}
      {owner && (
        <section className="panel settings-panel" hidden={current !== "defaults"}>
          <WorkspaceDefaultsForm key={JSON.stringify(data.defaults)} data={data} save={save} />
        </section>
      )}
      {current === "types" && <section className="panel settings-panel">
        <div className="section-head">
          <div>
            <h2>Visit type defaults</h2>
            <p>Scheduling a visit uses the selected type’s duration, priority, checklist, and evidence requirements.</p>
          </div>
          {owner && <button className="primary" onClick={() => open("workflows")}><Plus size={16} /> Add visit type</button>}
        </div>
        {data.workflows.length > 0 && <div className="filters">
          <SearchBox value={typeQuery} onChange={setTypeQuery} placeholder="Search visit types" />
          <ClearFilters active={Boolean(typeQuery) || types.controls.page > 1}
            onClear={() => { setTypeQuery(""); types.controls.change(1); }} />
        </div>}
        {types.items.length ? (
          <div className="table-scroll">
            <table className="settings-table" role="table" aria-label="Visit type defaults">
              <thead><tr><RowNumberHeading /><th>Visit type</th><th>Duration</th><th>Priority</th><th>Required evidence</th>{owner && <th>Actions</th>}</tr></thead>
              <tbody role="rowgroup">
                {types.items.map((row, index) => (
                  <tr key={row.id} role="row">
                    <RowNumber value={rowNumber(index, types.controls)} />
                    <td role="cell"><strong>{row.name}</strong></td>
                    <td role="cell" data-label="Duration">{row.duration} min</td>
                    <td role="cell" data-label="Priority">{row.default_priority}</td>
                    <td role="cell" data-label="Required evidence">{[row.requires_photo && "Photo", row.requires_signature && "Signature"].filter(Boolean).join(", ") || "Optional"}</td>
                    {owner && <td role="cell" className="table-actions"><IconAction icon={Pencil} label={"Edit visit type " + row.name} onClick={() => open("workflows", row)} /></td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty icon={Workflow} text={typeQuery.trim() ? "No visit types match your search." : "No visit types have been added."} />}
        <Pagination {...types.controls} label="Visit types" />
      </section>}
      {current === "geofences" && <section className="panel settings-panel">
        <div className="section-head">
          <div>
            <h2>Site geofences</h2>
            <p>FieldVisit checks technician check-ins and checkouts against each site’s coordinates and radius.</p>
          </div>
        </div>
        {data.locations.length > 0 && <div className="filters">
          <SearchBox value={siteQuery} onChange={setSiteQuery} placeholder="Search sites or customers" />
          <ClearFilters active={Boolean(siteQuery) || sites.controls.page > 1}
            onClear={() => { setSiteQuery(""); sites.controls.change(1); }} />
        </div>}
        {sites.items.length ? (
          <div className="table-scroll">
            <table className="settings-table" role="table" aria-label="Site geofences">
              <thead><tr><RowNumberHeading /><th>Site</th><th>Customer</th><th>Geofence radius</th><th>Site status</th>{canEditSites && <th>Actions</th>}</tr></thead>
              <tbody role="rowgroup">
                {sites.items.map((row, index) => (
                  <tr key={row.id} role="row">
                    <RowNumber value={rowNumber(index, sites.controls)} />
                    <td role="cell"><strong>{row.name}</strong></td>
                    <td role="cell" data-label="Customer">{customers.get(row.customer_id) ?? "Customer"}</td>
                    <td role="cell" data-label="Geofence radius">{row.latitude !== null && row.longitude !== null ? row.radius + " m" : <span className="muted">Coordinates needed</span>}</td>
                    <td role="cell" data-label="Status"><Badge>{row.status}</Badge></td>
                    {canEditSites && <td role="cell" className="table-actions"><IconAction icon={Pencil} label={"Edit site " + row.name} onClick={() => open("locations", row)} /></td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty icon={MapPin} text={siteQuery.trim() ? "No sites match your search." : "No customer sites have been added."} />}
        <Pagination {...sites.controls} label="Site geofences" />
        <div className="settings-link"><Link to={pagePaths.customers}>Open customer directory <ChevronRight size={15} aria-hidden="true" /></Link></div>
      </section>}
    </>
  );
}
