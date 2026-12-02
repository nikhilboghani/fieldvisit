import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { Building2, ChevronRight, LockKeyhole, MapPin, Pencil, Plus, Save as SaveIcon, Shield, UserRound, Workflow } from "lucide-react";
import type { Workspace } from "@fieldvisit/contracts";
import { hasField, hasSection } from "@fieldvisit/contracts/permissions";
import { canOpenSetting, pagePaths, settingPaths, type Open, type Setting } from "../../app/navigation";
import { ClearFilters, Header, SearchBox, IconAction } from "../../components/layout";
import { Pagination, RowNumber, RowNumberHeading, rowNumber, useLocalPage } from "../../components/pagination";
import { Badge, Empty } from "../../dashboard";
import { Field, Form, type Save } from "../../forms";
import { AccountSettings, TeamAccess } from "../auth/account-settings";
import { Permissions } from "./permissions";
import { CompanySettings } from "./company-settings";

const sections = [
  { id: "company", label: "Company profile", icon: Building2 },
  { id: "branches", label: "Branches", icon: MapPin },
  { id: "policies", label: "Visit policies", icon: Workflow },
  { id: "team", label: "Team access", icon: Shield },
  { id: "permissions", label: "Roles and permissions", icon: LockKeyhole },
  { id: "account", label: "My account", icon: UserRound },
] as const;
function matches(query: string, ...values: (string | null | undefined)[]) {
  return values.some((value) => value?.toLowerCase().includes(query.trim().toLowerCase()));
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
          <div className="section-head"><div><h2>Workspace defaults</h2><p>Set the values that prefill new visit types and customer sites.</p></div></div>
          <Form key={JSON.stringify(data.defaults)} button="Save workspace defaults" buttonIcon={SaveIcon}
            onSave={(body) => save("/organization", body, "PATCH", undefined, false)}>
            <Field name="default_visit_duration" label="New visit type duration (minutes)" type="number" min={5} max={1440} step={1}
              defaultValue={data.defaults?.default_visit_duration ?? 60} required />
            <Field name="default_geofence_radius" label="New site geofence radius (metres)" type="number" min={5} max={5000} step={1}
              defaultValue={data.defaults?.default_geofence_radius ?? 100} required />
          </Form>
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
