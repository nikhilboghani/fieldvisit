import { useId, useState, type KeyboardEvent } from "react";
import { Clock3, Save as SaveIcon } from "lucide-react";
import type { CompanyProfile, SessionUser, Workspace } from "@fieldvisit/contracts";
import { Field, Form, type Save } from "../../forms";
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
      { name: "name", label: "Company name", maxLength: 150, autoComplete: "organization", required: true },
      { name: "legal_name", label: "Legal business name", maxLength: 150 },
      { name: "industry", label: "Industry", maxLength: 120 },
      { name: "timezone", label: "Time zone", maxLength: 150, required: true },
    ],
  },
  {
    id: "contacts", label: "Contacts", title: "Business contacts", description: "Your company’s website and general support contacts.",
    fields: [
      { name: "website", label: "Website", type: "url", maxLength: 300, autoComplete: "url", placeholder: "https://example.com" },
      { name: "support_email", label: "Support email", type: "email", maxLength: 254, autoComplete: "email" },
      { name: "support_phone", label: "Support phone", type: "tel", maxLength: 40, autoComplete: "tel" },
    ],
  },
  {
    id: "address", label: "Address", title: "Registered address", description: "The legal or mailing address for this company.",
    fields: [
      { name: "address", label: "Street address", maxLength: 300, autoComplete: "street-address", wide: true },
      { name: "city", label: "City", maxLength: 100, autoComplete: "address-level2" },
      { name: "region", label: "State or region", maxLength: 100, autoComplete: "address-level1" },
      { name: "postal_code", label: "Postal code", maxLength: 25, autoComplete: "postal-code" },
      { name: "country", label: "Country", maxLength: 100, autoComplete: "country-name" },
    ],
  },
  {
    id: "registration", label: "Registration", title: "Business registration", description: "Visible to workspace owners.",
    private: true,
    fields: [
      { name: "registration_number", label: "Company registration number", maxLength: 80 },
      { name: "tax_id", label: "Tax ID / GSTIN", maxLength: 80 },
    ],
  },
];
const timeZones = Intl.supportedValuesOf?.("timeZone") ?? [];

export function CompanySettings({ data, save }: { data: Workspace; save: Save }) {
  const [tab, setTab] = useState<ProfileTab>("identity");
  const baseline = { ...data.companyProfile, name: data.user.organization, timezone: data.user.timezone };
  return <CompanyEditor key={JSON.stringify(baseline)} baseline={baseline} user={data.user} save={save} tab={tab} setTab={setTab} />;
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
