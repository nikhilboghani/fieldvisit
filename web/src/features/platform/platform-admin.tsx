import { useEffect, useState } from "react";
import { Eye } from "lucide-react";
import type {
  PlatformDetails,
  PlatformMetrics,
  PlatformOrganization,
  VisitDetails,
} from "@fieldvisit/contracts";
import { ClearFilters, Header, SearchBox, IconAction } from "../../components/layout";
import { Pagination, RowNumber, RowNumberHeading, rowNumber, useLocalPage } from "../../components/pagination";
import { Empty, Badge } from "../../dashboard";
import { api, errorText } from "../../lib";
import { Modal } from "../../forms";
import { RecordDetails } from "../visits/record-details";
import { roleLabels } from "../auth/account-settings";

export function PlatformAdmin() {
  const [workspaces, setWorkspaces] = useState<PlatformOrganization[]>([]);
  const [metrics, setMetrics] = useState<PlatformMetrics | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [visit, setVisit] = useState<PlatformDetails["recent_visits"][number] | null>(null);
  const [details, setDetails] = useState<PlatformDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [savingSubscription, setSavingSubscription] = useState(false);
  useEffect(() => {
    let active = true;
    api<PlatformOrganization[]>("/platform/organizations")
      .then((rows) => {
        if (active) setWorkspaces(rows);
      })
      .catch((err) => {
        if (active) setError(errorText(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    api<PlatformMetrics>("/platform/metrics").then(setMetrics).catch((err) => setError(errorText(err)));
  }, []);
  useEffect(() => {
    if (selected === null) return;
    let active = true;
    api<PlatformDetails>(`/platform/organizations/${selected}?page=${page}`)
      .then((result) => {
        if (active) setDetails(result);
      })
      .catch((err) => {
        if (active) setError(errorText(err));
      });
    return () => {
      active = false;
    };
  }, [selected, page]);
  const matching = workspaces.filter((workspace) => workspace.name.toLowerCase().includes(query.trim().toLowerCase()));
  const companies = useLocalPage(matching, query);
  const accounts = useLocalPage(details?.members ?? [], String(selected));
  function changePage(next: number) {
    setDetails(null);
    setError("");
    setPage(next);
  }
  async function updateSubscription(plan: PlatformOrganization["subscription_plan"], status: PlatformOrganization["subscription_status"]) {
    if (!details) return;
    setSavingSubscription(true);
    setError("");
    try {
      await api(`/platform/organizations/${details.workspace.id}/subscription`, "PATCH", { plan, status });
      setDetails({ ...details, workspace: { ...details.workspace, subscription_plan: plan, subscription_status: status } });
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSavingSubscription(false);
    }
  }
  return (
    <>
      <Header
        title="Platform admin"
        description="Review companies, accounts, and visit records across FieldVisit."
      />
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {metrics && <section className="panel"><div className="section-head"><div><h2>Seller health</h2><p>Platform-wide commercial and operational indicators. Customer evidence remains outside this summary.</p></div></div><div className="report-totals"><div><span>Active organizations</span><strong>{metrics.organizations.active}</strong></div><div><span>Monthly recurring revenue</span><strong>{(metrics.mrr_minor / 100).toLocaleString(undefined, { style: "currency", currency: "INR" })}</strong></div><div><span>Active employees</span><strong>{metrics.active_employees}</strong></div><div><span>Daily active employees</span><strong>{metrics.daily_active_employees}</strong></div><div><span>Visits / 30 days</span><strong>{metrics.visits_last_30_days}</strong></div><div><span>Completion rate</span><strong>{metrics.completion_rate}%</strong></div><div><span>Missed visits</span><strong>{metrics.missed_visits}</strong></div><div><span>Payment failures / 30 days</span><strong>{metrics.payment_failures_30_days}</strong></div></div></section>}
      <section className="panel">
        <div className="section-head">
          <h2>Workspaces</h2>
          <div className="filter-actions">
            <SearchBox value={query} onChange={setQuery} placeholder="Search companies" />
            <ClearFilters active={Boolean(query) || companies.controls.page > 1}
              onClear={() => { setQuery(""); companies.controls.change(1); }} />
          </div>
        </div>
        {loading ? (
          <Empty text="Loading workspaces..." />
        ) : matching.length === 0 ? (
          <Empty text="No matching workspaces." />
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <RowNumberHeading />
                  <th>Company</th>
                  <th>Time zone</th>
                  <th>Active accounts</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {companies.items.map((org, index) => (
                  <tr key={org.id}>
                    <RowNumber value={rowNumber(index, companies.controls)} />
                    <td>{org.name}</td>
                    <td>{org.timezone}</td>
                    <td>{org.active_accounts}</td>
                    <td className="table-actions">
                      <IconAction icon={Eye} label={`View workspace ${org.name}`}
                        onClick={() => {
                          if (org.id === selected && details) return;
                          setDetails(null);
                          setError("");
                          setPage(1);
                          setSelected(org.id);
                        }}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination {...companies.controls} label="Workspaces" />
      </section>
      {selected && !details && !error && (
        <p role="status">Loading workspace usage...</p>
      )}
      {details && (
        <section className="panel">
          <div className="section-head">
            <h2>{details.workspace.name}</h2>
          </div>
          <div className="panel-highlight">
            <div>
              <strong>Subscription</strong>
              <p className="muted">Control access before onboarding or changing a customer plan.</p>
            </div>
            <div className="filter-actions">
              <label>Plan <select value={details.workspace.subscription_plan} disabled={savingSubscription}
                onChange={(event) => void updateSubscription(event.target.value as PlatformOrganization["subscription_plan"], details.workspace.subscription_status)}>
                <option value="starter">Starter</option><option value="growth">Growth</option><option value="scale">Scale</option>
              </select></label>
              <label>Status <select value={details.workspace.subscription_status} disabled={savingSubscription}
                onChange={(event) => void updateSubscription(details.workspace.subscription_plan, event.target.value as PlatformOrganization["subscription_status"])}>
                <option value="trialing">Trialing</option><option value="active">Active</option><option value="past_due">Past due</option><option value="suspended">Suspended</option><option value="cancelled">Cancelled</option>
              </select></label>
            </div>
          </div>
          <table>
            <thead>
              <tr>
                <th>Branches</th>
                <th>Employees</th>
                <th>Customers</th>
                <th>Visits</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>{details.usage.branches}</td>
                <td>{details.usage.employees}</td>
                <td>{details.usage.customers}</td>
                <td>{details.usage.visits}</td>
              </tr>
            </tbody>
          </table>
          <div className="section-head">
            <h2>Visits by status</h2>
          </div>
          {details.visits.length ? (
            <table>
              <thead>
                <tr>
                  <th>Status</th>
                  <th>Visits</th>
                </tr>
              </thead>
              <tbody>
                {details.visits.map((row) => (
                  <tr key={row.status}>
                    <td>
                      <Badge>{row.status}</Badge>
                    </td>
                    <td>{row.total}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <Empty text="No visits scheduled." />
          )}
          <div className="section-head">
            <h2>Workspace accounts</h2>
          </div>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <RowNumberHeading />
                  <th>Name</th>
                  <th>Email</th>
                  <th>Role</th>
                  <th>Access</th>
                </tr>
              </thead>
              <tbody>
                {accounts.items.map((member, index) => (
                  <tr key={member.id}>
                    <RowNumber value={rowNumber(index, accounts.controls)} />
                    <td>{member.name}</td>
                    <td>{member.email}</td>
                    <td>{roleLabels[member.role]}</td>
                    <td>{member.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination {...accounts.controls} label="Workspace accounts" />
          <div className="section-head">
            <h2>Visit records</h2>
          </div>
          {details.recent_visits.length ? (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <RowNumberHeading />
                    <th>Visit type</th>
                    <th>Customer</th>
                    <th>Assigned to</th>
                    <th>Scheduled</th>
                    <th>Status</th>
                    <th>Outcome</th>
                    <th>Review</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {details.recent_visits.map((visit, index) => (
                    <tr key={visit.id}>
                      <RowNumber value={index + 1} />
                      <td><button className="text-row" onClick={() => setVisit(visit)}>{visit.visit_type}</button></td>
                      <td>{visit.customer} · {visit.location}
                        {visit.work_order_reference && <span className="cell-sub">{visit.work_order_reference}</span>}
                      </td>
                      <td>{visit.employee}</td>
                      <td>
                        {new Intl.DateTimeFormat("en-IN", {
                          dateStyle: "medium",
                          timeStyle: "short",
                          timeZone: details.workspace.timezone,
                        }).format(new Date(visit.scheduled_at))}
                      </td>
                      <td>
                        <Badge>{visit.status}</Badge>
                      </td>
                      <td>{visit.outcome || "None recorded"}</td>
                      <td>{visit.review || "—"}</td>
                      <td className="table-actions">
                        <IconAction icon={Eye} label={`View visit for ${visit.customer}`} onClick={() => setVisit(visit)} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty text="No visit records to display." />
          )}
          <Pagination page={page} pageSize={25} total={details.usage.visits} change={changePage} label="Platform visits" />
          <WorkspaceRecords key={details.workspace.id} records={details.records} />
          {visit && <PlatformVisit workspace={details.workspace} visit={visit} close={() => setVisit(null)} />}
        </section>
      )}
    </>
  );
}

function WorkspaceRecords({ records }: { records: PlatformDetails["records"] }) {
  const [directory, setDirectory] = useState<keyof PlatformDetails["records"]>("employees");
  const tables = {
    employees: { name: "Employees", columns: ["Name", "Employee code", "Email", "Phone", "Status"], rows: records.employees.map(
      (row) => [row.name, row.employee_code, row.email, row.phone, row.status]) },
    customers: { name: "Customers", columns: ["Name", "Customer code", "Category", "Contact", "Email", "Phone", "Status"], rows: records.customers.map(
      (row) => [row.name, row.customer_code, row.category, row.contact, row.email, row.phone, row.status]) },
    locations: { name: "Locations", columns: ["Name", "Address", "On-site contact", "On-site phone", "Arrival instructions", "Operating hours", "Status", "Latitude", "Longitude", "Radius (m)"], rows: records.locations.map(
      (row) => [row.name, row.address, row.site_contact_name, row.site_contact_phone, row.arrival_instructions, row.operating_hours, row.status, row.latitude, row.longitude, row.radius]) },
    branches: { name: "Branches", columns: ["Name", "Branch code", "Address", "Dispatch contact", "Dispatch phone"], rows: records.branches.map(
      (row) => [row.name, row.branch_code, row.address, row.dispatch_contact_name, row.dispatch_phone]) },
    workflows: { name: "Visit types", columns: ["Name", "Duration (min)", "Description", "Checklist"], rows: records.workflows.map(
      (row) => [row.name, row.duration, row.description, row.checklist]) },
    followups: { name: "Follow-ups", columns: ["Customer", "Action", "Due", "Status"], rows: records.followups.map(
      (row) => [row.customer, row.action, row.due, row.status]) },
  };
  const table = tables[directory];
  const page = useLocalPage(table.rows, directory);
  return (
    <section>
      <div className="section-head"><h2>Workspace records</h2></div>
      <div className="tabs">
        {(Object.keys(tables) as (keyof typeof tables)[]).map((key) => (
          <button key={key} className={key === directory ? "selected" : ""} onClick={() => setDirectory(key)}>{tables[key].name}</button>
        ))}
      </div>
      {table.rows.length === 0 ? <Empty text="No records yet." /> : <div className="table-scroll">
        <table aria-label={table.name}>
          <thead><tr><RowNumberHeading />{table.columns.map((column) => <th key={column}>{column}</th>)}</tr></thead>
          <tbody>{page.items.map((row, index) => (
            <tr key={index}><RowNumber value={rowNumber(index, page.controls)} />{row.map((cell, col) => <td key={col}>{cell ?? "—"}</td>)}</tr>
          ))}</tbody>
        </table>
      </div>}
      <Pagination {...page.controls} label={table.name} />
    </section>
  );
}

function PlatformVisit({ workspace, visit, close }: {
  workspace: PlatformOrganization;
  visit: PlatformDetails["recent_visits"][number];
  close: () => void;
}) {
  const [detail, setDetail] = useState<VisitDetails>();
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    api<VisitDetails>(`/platform/organizations/${workspace.id}/visits/${visit.id}`)
      .then((value) => { if (active) setDetail(value); })
      .catch((err) => { if (active) setError(errorText(err)); });
    return () => { active = false; };
  }, [workspace.id, visit.id]);
  return <Modal title={`${visit.customer} · ${visit.visit_type}`} close={close}>
    <div className="detail">
      <p>{visit.location} · {visit.employee}</p>
      {visit.work_order_reference && <p>Work order {visit.work_order_reference}</p>}
      <div className="detail-actions"><Badge>{visit.status}</Badge>{visit.review && <Badge>{visit.review}</Badge>}</div>
      {error && <p className="form-error" role="alert">{error}</p>}
      {!detail && !error && <p role="status">Loading visit details…</p>}
      {detail && <RecordDetails detail={detail} timezone={workspace.timezone} photoPath={`/platform/organizations/${workspace.id}/visits/${visit.id}/photos`} />}
    </div>
  </Modal>;
}
