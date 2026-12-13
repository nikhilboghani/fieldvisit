import { useId, useState, type KeyboardEvent } from "react";
import { Clock3, Download, Save as SaveIcon, Trash2 } from "lucide-react";
import type { CompanyProfile, SessionUser, Workspace } from "@fieldvisit/contracts";
import { Field, Form, Pick, type Save } from "../../forms";
import { formatTime } from "../../lib";

type ProfileValues = CompanyProfile & { name: string; timezone: string };
type ProfileTab = "identity" | "contacts" | "address" | "registration";
type ProfileField = {
  name: keyof ProfileValues;
  label: string;
  maxLength: number;
  autoComplete?: string;
  type?: string;
  placeholder?: string;
  wide?: boolean;
  required?: boolean;
};

const groups: { id: ProfileTab; label: string; title: string; description: string; private?: boolean; fields: ProfileField[] }[] = [
  {
    id: "identity", label: "Identity", title: "Business identity", description: "Company name and the time zone used for visits and reports.",
    fields: [
      { name: "name", label: "Company name", maxLength: 150, autoComplete: "organization", placeholder: "e.g. Meridian Facilities", required: true },
      { name: "legal_name", label: "Legal business name", maxLength: 150, placeholder: "e.g. Meridian Facilities Pvt. Ltd." },
      { name: "industry", label: "Industry", maxLength: 120, placeholder: "e.g. Facility maintenance" },
      { name: "timezone", label: "Time zone", maxLength: 150, placeholder: "e.g. Asia/Kolkata", required: true },
    ],
  },
  {
    id: "contacts", label: "Contacts", title: "Business contacts", description: "Your company’s website and general support contacts.",
    fields: [
      { name: "website", label: "Website", type: "url", maxLength: 300, autoComplete: "url", placeholder: "https://example.com" },
      { name: "support_email", label: "Support email", type: "email", maxLength: 254, autoComplete: "email", placeholder: "support@example.com" },
      { name: "support_phone", label: "Support phone", type: "tel", maxLength: 40, autoComplete: "tel", placeholder: "+91 98765 43210" },
    ],
  },
  {
    id: "address", label: "Address", title: "Registered address", description: "The legal or mailing address for this company.",
    fields: [
      { name: "address", label: "Street address", maxLength: 300, autoComplete: "street-address", placeholder: "e.g. 24 Industrial Estate Road, Mumbai", wide: true },
      { name: "city", label: "City", maxLength: 100, autoComplete: "address-level2", placeholder: "e.g. Mumbai" },
      { name: "region", label: "State or region", maxLength: 100, autoComplete: "address-level1", placeholder: "e.g. Maharashtra" },
      { name: "postal_code", label: "Postal code", maxLength: 25, autoComplete: "postal-code", placeholder: "e.g. 400001" },
      { name: "country", label: "Country", maxLength: 100, autoComplete: "country-name", placeholder: "e.g. India" },
    ],
  },
  {
    id: "registration", label: "Registration", title: "Business registration", description: "Visible to workspace owners.",
    private: true,
    fields: [
      { name: "registration_number", label: "Company registration number", maxLength: 80, placeholder: "e.g. U12345MH2020PTC000001" },
      { name: "tax_id", label: "Tax ID / GSTIN", maxLength: 80, placeholder: "e.g. 27ABCDE1234F1Z5" },
    ],
  },
];
const timeZones = Intl.supportedValuesOf?.("timeZone") ?? [];

export function CompanySettings({ data, save }: { data: Workspace; save: Save }) {
  const [tab, setTab] = useState<ProfileTab>("identity");
  const baseline = { ...data.companyProfile, name: data.user.organization, timezone: data.user.timezone };
  return <><CompanyEditor key={JSON.stringify(baseline)} baseline={baseline} user={data.user} save={save} tab={tab} setTab={setTab} />
    {data.user.role === "owner" && <PrivacyRequests data={data} save={save} />}
  </>;
}

function PrivacyRequests({ data, save }: { data: Workspace; save: Save }) {
  const [reason, setReason] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [holdVisit, setHoldVisit] = useState("");
  const [holdReason, setHoldReason] = useState("");
  const deletion = (data.dataRequests ?? []).find((request) => request.kind === "deletion" && (request.status === "Pending" || request.status === "Scheduled"));
  const pending = Boolean(deletion);
  return <section className="panel settings-panel">
    <div className="section-head"><div><h2>Data &amp; privacy</h2><p>Download your workspace data or request a controlled organization deletion review. Deletion requires exact organization-name confirmation and a seven-day waiting period.</p></div>
      <a className="button secondary" href="/api/organization/export" download><Download size={16} />Download workspace export</a></div>
    <Form grid={false} buttonIcon={Trash2} button={pending ? "Deletion request pending" : "Request organization deletion review"} submitDisabled={pending}
      onSave={async (body) => { await save("/organization/data-requests", { kind: "deletion", reason: body.reason }, "POST", undefined, false); setReason(""); }}>
      <Field name="reason" label="Deletion request reason" value={reason} required maxLength={1200} wide
        placeholder="Explain the legal, contractual, or business reason for this request."
        onChange={(event) => setReason(event.target.value)} disabled={pending} />
    </Form>
    <div className="section-head"><div><h3>Evidence preservation holds</h3><p>Place a hold on a visit to prevent automated evidence retention from removing its photos, signatures, or documents. Release the hold when the legal or contractual need ends.</p></div></div>
    <Form grid={false} button="Place evidence preservation hold" buttonIcon={SaveIcon}
      onSave={async (body) => { await save("/organization/preservation-holds", { visit_id: Number(body.visit_id), reason: body.reason }, "POST", undefined, false); setHoldVisit(""); setHoldReason(""); }}>
      <Pick name="visit_id" label="Visit to preserve" first="Choose a visit" value={holdVisit} required
        options={data.visits.map((visit) => [String(visit.id), `#${visit.id} · ${visit.customer} · ${visit.location} · ${new Date(visit.scheduled_at).toLocaleDateString()}`] as [string, string])}
        onChange={(event) => setHoldVisit(event.target.value)} />
      <Field name="reason" label="Preservation reason" value={holdReason} required maxLength={1200} wide placeholder="Explain the legal, contractual, or investigation reason for preserving this evidence." onChange={(event) => setHoldReason(event.target.value)} />
    </Form>
    {(data.preservationHolds ?? []).length > 0 && <div className="table-scroll"><table className="settings-table" role="table" aria-label="Evidence preservation holds"><thead><tr><th>Visit</th><th>Reason</th><th>Status</th><th>Placed</th><th /></tr></thead><tbody>
      {(data.preservationHolds ?? []).map((hold) => <tr key={hold.id}><td data-label="Visit">#{hold.visit_id} · {hold.customer} · {hold.location}</td><td data-label="Reason">{hold.reason}</td><td data-label="Status">{hold.status}</td><td data-label="Placed">{new Date(hold.placed_at).toLocaleString()}</td><td>{hold.status === "Active" && <button type="button" className="link-button" onClick={() => void save(`/organization/preservation-holds/${hold.id}/release`, {}, "PATCH", undefined, false)}>Release</button>}</td></tr>)}
    </tbody></table></div>}
    {deletion?.status === "Pending" && <Form grid={false} button="Schedule deletion after seven days" buttonClassName="secondary danger"
      onSave={async (body) => { await save(`/organization/data-requests/${deletion.id}/schedule`, { confirmation: body.confirmation }, "POST", undefined, false); setConfirmation(""); }}>
      <Field name="confirmation" label="Type the organization name to schedule deletion" value={confirmation} required maxLength={200} placeholder={data.user.organization} onChange={(event) => setConfirmation(event.target.value)} />
    </Form>}
    {deletion?.status === "Scheduled" && <>
      <p className="notice">Deletion is scheduled for {deletion.execute_after ? new Date(deletion.execute_after).toLocaleString() : "the end of the waiting period"}. You can cancel it before then.</p>
      {deletion.execute_after && Date.parse(deletion.execute_after) <= Date.now() && <Form grid={false} button="Permanently delete workspace" buttonClassName="secondary danger"
        onSave={async (body) => { await save(`/organization/data-requests/${deletion.id}/execute`, { confirmation: body.confirmation }, "POST", undefined, false); }}>
        <Field name="confirmation" label="Confirm organization name to permanently delete this workspace" value={confirmation} required maxLength={200} placeholder={data.user.organization} onChange={(event) => setConfirmation(event.target.value)} />
      </Form>}
    </>}
    {(data.dataRequests ?? []).length > 0 && <div className="table-scroll"><table className="settings-table" role="table" aria-label="Data requests"><thead><tr><th>Request</th><th>Status</th><th>Requested by</th><th>Date</th><th /></tr></thead><tbody>
      {(data.dataRequests ?? []).map((request) => <tr key={request.id}><td data-label="Request">{request.kind === "deletion" ? "Organization deletion" : "Data export"}</td><td data-label="Status">{request.status}</td><td data-label="Requested by">{request.requested_by}</td><td data-label="Date">{new Date(request.requested_at).toLocaleString()}</td><td>{request.status === "Pending" && <button type="button" className="link-button" onClick={() => void save(`/organization/data-requests/${request.id}/cancel`, {}, "PATCH", undefined, false)}>Cancel</button>}</td></tr>)}
    </tbody></table></div>}
  </section>;
}

function CompanyEditor({ baseline, user, save, tab, setTab }: {
  baseline: Partial<ProfileValues>;
  user: SessionUser;
  save: Save;
  tab: ProfileTab;
  setTab: (tab: ProfileTab) => void;
}) {
  const owner = user.role === "owner";
  const [draft, setDraft] = useState(baseline);
  const [exampleTime] = useState(() => new Date());
  const timeZoneList = useId();
  const tabsId = useId();
  const changed = Object.fromEntries(Object.entries(draft).filter(([name, value]) =>
    value !== (baseline[name as keyof ProfileValues] ?? "")
  ));
  const dirty = Object.keys(changed).length > 0;
  const zone = draft.timezone?.trim();
  let preview = "";
  if (zone) {
    try {
      preview = formatTime(exampleTime, { ...user, timezone: zone }, { dateStyle: "medium", timeStyle: "short" });
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
    }
  }
  const visibleGroups = groups.filter((group) => owner || !group.private);
  const selected = visibleGroups.find((group) => group.id === tab) ?? visibleGroups[0];
  const tabId = (id: ProfileTab) => tabsId + "-" + id;
  function moveTab(event: KeyboardEvent<HTMLDivElement>) {
    const index = visibleGroups.indexOf(selected);
    const count = visibleGroups.length;
    const positions = {
      ArrowLeft: (index + count - 1) % count,
      ArrowRight: (index + 1) % count,
      Home: 0,
      End: count - 1,
    };
    if (!Object.hasOwn(positions, event.key)) return;
    const target = positions[event.key as keyof typeof positions];
    event.preventDefault();
    const next = visibleGroups[target].id;
    setTab(next);
    document.getElementById(tabId(next))?.focus();
  }
  const content = visibleGroups.map(({ id, title, description, fields }) => (
    <section className="settings-profile-group" key={id} hidden={id !== selected.id}
      role="tabpanel" aria-labelledby={tabId(id)} id={tabId(id) + "-panel"} data-section={id}>
      <div className="settings-group-title">
        <h3>{title}</h3><p>{description}</p>
      </div>
      {owner ? <div className="form-grid">
        {fields.map((field) => (
          <Field key={field.name} {...field} label={field.required ? field.label + " (required)" : field.label}
            list={field.name === "timezone" ? timeZoneList : undefined}
            value={draft[field.name] ?? ""}
            onChange={(event) => setDraft({ ...draft, [field.name]: event.target.value })} />
        ))}
        {id === "identity" && <>
          <datalist id={timeZoneList}>
            {[...new Set([user.timezone, "UTC", "Asia/Kolkata", ...timeZones])].map((value) => <option key={value} value={value} />)}
          </datalist>
          <div className="settings-time-preview wide" aria-live="polite">
            <Clock3 size={16} aria-hidden="true" />
            <span>{preview ? `Schedule preview · ${preview} (${zone})` : "Enter a region and city, such as Asia/Kolkata."}</span>
          </div>
        </>}
      </div> : <dl className="settings-profile-values">
        {fields.map(({ name, label }) => <div key={name}><dt>{label}</dt><dd>{baseline[name] || "Not set"}</dd></div>)}
      </dl>}
    </section>
  ));
  return (
    <section className="panel settings-panel settings-profile">
      <div className="section-head">
        <h2>Company profile</h2>
      </div>
      <div className="permission-switch settings-profile-tabs" role="tablist" aria-label="Company profile sections" onKeyDown={moveTab}>
        {visibleGroups.map(({ id, label }) => (
          <button key={id} type="button" role="tab" id={tabId(id)} aria-controls={tabId(id) + "-panel"}
            aria-selected={id === selected.id} tabIndex={id === selected.id ? 0 : -1} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>
      {owner ? (
        <Form grid={false} button="Save profile" buttonIcon={SaveIcon}
          actionBar={{ dirty, status: dirty ? "Unsaved changes" : "No unsaved changes", discard: () => setDraft(baseline) }}
          onInvalidField={(name) => {
            const group = visibleGroups.find((group) => group.fields.some((field) => field.name === name));
            if (group) setTab(group.id);
          }}
          onSave={() => save("/organization", changed, "PATCH", undefined, false)}>
          {content}
        </Form>
      ) : content}
    </section>
  );
}
