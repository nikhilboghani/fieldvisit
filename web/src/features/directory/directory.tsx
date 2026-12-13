import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { ArrowLeft, Building2, CalendarPlus, Eye, MapPin, Pencil, Plus, Upload, Users, Workflow } from "lucide-react";
import type { EmployeeHistory, Workspace } from "@fieldvisit/contracts";
import { hasField, hasSection } from "@fieldvisit/contracts/permissions";
import { customerPath, pageLabels, pagePaths, type Open, type VisitLink } from "../../app/navigation";
import { ClearFilters, Header, SearchBox, IconAction } from "../../components/layout";
import { Pagination, RowNumber, RowNumberHeading, rowNumber, useLocalPage } from "../../components/pagination";
import { Badge, Empty, VisitTable } from "../../dashboard";
import type { Editable, Save } from "../../forms";
import { api, errorText, initials } from "../../lib";
import { Modal } from "../../forms";
import { ImportCustomers } from "./import-customers";

export const entityPages = {
  customers: {
    name: "Customer",
    description: "Manage customer records and the locations your team visits.",
    icon: Building2,
  },
  employees: {
    name: "Employee",
    description:
      "Manage field employees and see who can receive visit assignments.",
    icon: Users,
  },
  workflows: {
    name: "Visit type",
    description:
      "Define visit durations, instructions, and reusable checklists.",
    icon: Workflow,
  },
};
export function Directory({
  kind,
  data,
  open,
  refresh,
  save,
}: {
  kind: keyof typeof entityPages;
  data: Workspace;
  open: Open;
  refresh: () => Promise<unknown>;
  save: Save;
}) {
  const [localQuery, setLocalQuery] = useState("");
  const [importing, setImporting] = useState(false);
  const [historyEmployee, setHistoryEmployee] = useState<number | null>(null);
  const go = useNavigate();
  const [params, setParams] = useSearchParams();
  const customers = kind === "customers";
  const query = customers ? (params.get("search") ?? "").slice(0, 150) : localQuery;
  const requestedPage = Number(params.get("page"));
  const customerPage = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  const customerSearch = (value: string, page = 1) => {
    const next = new URLSearchParams();
    if (value) next.set("search", value);
    if (page > 1) next.set("page", String(page));
    return next;
  };
  const definition = entityPages[kind];
  const items: (Editable & { id: number; name: string })[] = data[kind].filter(
    (item) =>
      Object.values(item).some(
        (v) =>
          typeof v === "string" &&
          v.toLowerCase().includes(query.toLowerCase()),
      ),
  );
  const page = useLocalPage(items, query, customers ? {
    page: customerPage, change: (page) => setParams(customerSearch(query, page), { replace: true }),
  } : undefined);
  const detailLink = (id: number) => ({ pathname: customerPath(id), search: customerSearch(query, page.controls.page).toString() });
  const canAdd = hasSection(data.user, kind, "add");
  const canEdit = hasSection(data.user, kind, "edit");
  const canImport = kind === "customers" && hasSection(data.user, "customers", "import");
  const hasActions = kind === "customers" || kind === "employees" || canEdit;
  const locationCounts = new Map<number, number>();
  if (kind === "customers") {
    for (const site of data.locations) locationCounts.set(site.customer_id, (locationCounts.get(site.customer_id) ?? 0) + 1);
  }
  return (
    <>
      <Header title={pageLabels[kind]} description={definition.description}>
        {canImport && <button className="secondary" onClick={() => setImporting(true)}>
          <Upload size={16} aria-hidden="true" /> Import customers
        </button>}
        {canAdd && (
          <button className="primary" onClick={() => open(kind)}>
            <Plus size={17} />
            Add {definition.name.toLowerCase()}
          </button>
        )}
      </Header>
      {importing && canImport && <ImportCustomers data={data} close={() => setImporting(false)} refresh={refresh} save={save} />}
      <section className="panel">
        <div className="filters">
          <SearchBox
            value={query}
            onChange={(value) => customers ? setParams(customerSearch(value.slice(0, 150)), { replace: true }) : setLocalQuery(value)}
            placeholder={"Search " + pageLabels[kind].toLowerCase()}
          />
          <ClearFilters active={Boolean(query) || page.controls.page > 1} onClear={() => {
            if (customers) setParams(customerSearch(""), { replace: true });
            else { setLocalQuery(""); page.controls.change(1); }
          }} />
          <span className="result-count">{items.length} records</span>
        </div>
        {!items.length ? (
          <Empty
            text={
              query
                ? "No matching records."
                : "No " + pageLabels[kind].toLowerCase() + " yet."
            }
            icon={definition.icon}
          />
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <RowNumberHeading />
                  <th>Name</th>
                  {kind === "workflows" ? (
                    <>
                      <th>Duration</th>
                      <th>Checklist items</th>
                    </>
                  ) : (
                    <>
                      <th>
                        {kind === "customers" ? "Contact" : "Designation"}
                      </th>
                      <th>Branch</th>
                      <th>Status</th>
                    </>
                  )}
                  {hasActions && <th>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {page.items.map((item, index) => (
                  <tr key={item.id}>
                    <RowNumber value={rowNumber(index, page.controls)} />
                    <td>
                      <div className="person">
                        <span className={"avatar tone-" + (item.id % 5)}>
                          {initials(item.name)}
                        </span>
                        <div>
                          {kind === "customers" ? (
                            <Link
                              className="text-row"
                              to={detailLink(item.id)}
                            >
                              {item.name}
                            </Link>
                          ) : (
                            <strong>{item.name}</strong>
                          )}
                          {item.email && (
                            <span className="cell-sub">{item.email}</span>
                          )}
                          {kind === "employees" && item.employee_code && <span className="cell-sub">{item.employee_code}</span>}
                          {kind === "employees" && item.reporting_manager?.name && <span className="cell-sub">Reports to {item.reporting_manager.name}</span>}
                          {kind === "customers" && (item.customer_code || item.category) && (
                            <span className="cell-sub">{[item.customer_code, item.category].filter(Boolean).join(" · ")}</span>
                          )}
                          {kind === "customers" && <span className="cell-sub">{locationCounts.get(item.id) ?? 0} {(locationCounts.get(item.id) ?? 0) === 1 ? "location" : "locations"}</span>}
                        </div>
                      </div>
                    </td>
                    {kind === "workflows" ? (
                      <>
                        <td>{item.duration} min</td>
                        <td>
                          {
                            (item.checklist ?? "").split("\n").filter(Boolean)
                              .length
                          }
                        </td>
                      </>
                    ) : (
                      <>
                        <td>
                          {item.contact || item.designation || "—"}
                          {item.phone && (
                            <span className="cell-sub">{item.phone}</span>
                          )}
                        </td>
                        <td>
                          {data.branches.find((b) => b.id === item.branch_id)
                            ?.name || "—"}
                        </td>
                        <td>
                          <Badge>{item.status}</Badge>
                        </td>
                      </>
                    )}
                    {hasActions && <td className="table-actions">
                      <div className="row-actions">
                        {kind === "customers" && (
                          <IconAction icon={Eye} label={`View customer ${item.name}`} onClick={() => void go(detailLink(item.id))} />
                        )}
                        {kind === "customers" && canAdd && (
                          <IconAction icon={MapPin} label={`Add location for ${item.name}`}
                            onClick={() => open("locations", { customer_id: item.id })} />
                        )}
                        {kind === "employees" && <IconAction icon={Eye} label={`View history for ${item.name}`}
                          onClick={() => setHistoryEmployee(item.id)} />}
                        {canEdit && (
                          <IconAction icon={Pencil} label={`Edit ${definition.name.toLowerCase()} ${item.name}`}
                            onClick={() => open(kind, item)} />
                        )}
                      </div>
                    </td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination {...page.controls} label={pageLabels[kind]} />
      </section>
      {historyEmployee !== null && <EmployeeHistoryPanel id={historyEmployee} data={data} close={() => setHistoryEmployee(null)} />}
    </>
  );
}

function EmployeeHistoryPanel({ id, data, close }: { id: number; data: Workspace; close: () => void }) {
  const [history, setHistory] = useState<EmployeeHistory>();
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    api<EmployeeHistory>(`/employees/${id}/history`).then((result) => {
      if (active) setHistory(result);
    }, (reason) => {
      if (active) setError(errorText(reason));
    });
    return () => { active = false; };
  }, [id]);
  return <Modal title={history ? `${history.employee.name} · History` : "Employee history"} close={close} width="wide">
    {error && <p className="form-error" role="alert">{error}</p>}
    {!history && !error && <p role="status">Loading employee history…</p>}
    {history && <>
      <p className="muted">{history.employee.designation || "Field employee"}{history.employee.reporting_manager?.name ? ` · Reports to ${history.employee.reporting_manager.name}` : ""}</p>
      <div className="report-totals">
        {[
          ["Assigned", history.metrics.total], ["Completed", history.metrics.completed],
          ["Missed", history.metrics.missed], ["Exceptions", history.metrics.exceptions],
          ["Completion rate", history.metrics.completion_rate + "%"],
        ].map(([label, value]) => <div key={String(label)}><span>{label}</span><strong>{value}</strong></div>)}
      </div>
      {!history.visits.length ? <Empty text="No visit history for this employee." /> : <div className="table-scroll">
        <table aria-label="Employee visit history"><thead><tr><th>Scheduled</th><th>Customer / location</th><th>Visit type</th><th>Branch</th><th>Status</th><th>Review</th></tr></thead>
          <tbody>{history.visits.map((visit) => <tr key={visit.id}>
            <td>{new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: data.user.timezone }).format(new Date(visit.scheduled_at))}</td>
            <td>{visit.customer}<span className="cell-sub">{visit.location}</span></td>
            <td>{visit.workflow}</td><td>{visit.branch}</td><td><Badge>{visit.status}</Badge></td><td>{visit.review || "—"}</td>
          </tr>)}</tbody>
        </table>
      </div>}
    </>}
  </Modal>;
}

export function CustomerDetail({ id, search, data, open, onVisit, scheduleLocation }: {
  id: number;
  search: string;
  data: Workspace;
  open: Open;
  onVisit: VisitLink;
  scheduleLocation?: (id: number) => void;
}) {
  const customer = data.customers.find((item) => item.id === id);
  const locations = useLocalPage(data.locations.filter((row) => row.customer_id === id), String(id));
  const canAdd = hasSection(data.user, "customers", "add");
  const canEdit = hasSection(data.user, "customers", "edit");
  const branch = data.branches.find((item) => item.id === customer?.branch_id);
  const description = [customer?.customer_code, customer?.category, branch?.name].filter(Boolean).join(" · ");
  const contacts = [customer?.contact, customer?.email, customer?.phone].filter(Boolean);
  return (
    <div className="customer-detail">
      <Link className="settings-return" to={{ pathname: pagePaths.customers, search }}><ArrowLeft size={16} aria-hidden="true" /> Back to customers</Link>
      {customer ? <>
        <Header title={customer.name} description={description || "Customer profile"}>
          <Badge>{customer.status}</Badge>
          {canEdit && <button className="secondary" onClick={() => open("customers", customer)}>
            <Pencil size={16} aria-hidden="true" /> Edit customer
          </button>}
        </Header>
        {contacts.length > 0 && <div className="customer-contacts">{contacts.map((contact, index) => <span key={index}>{contact}</span>)}</div>}
        <section className="panel" aria-labelledby="customer-locations-heading">
          <div className="section-head">
            <div>
              <h2 id="customer-locations-heading">Locations</h2>
            </div>
            {canAdd && (
              <button
                className="secondary"
                onClick={() =>
                  open("locations", { customer_id: customer.id })
                }
              >
                <Plus size={16} />
                Add location
              </button>
            )}
          </div>
          {locations.items.length ? (
            <div className="location-list">
              {locations.items.map((l, index) => (
                <div key={l.id}>
                  <span className="list-row-number">{rowNumber(index, locations.controls)}.</span>
                  <span className="metric-icon violet">
                    <MapPin size={17} />
                  </span>
                  <div>
                    <strong>{l.name}</strong>
                    <span className="cell-sub">{l.address}</span>
                    {hasField(data.user, "siteGeofence") && <span className="cell-sub">
                      {l.latitude === null || l.longitude === null ? "Entrance pin can be added later" : "Entrance pin saved"}
                    </span>}
                    {(l.site_contact_name || l.site_contact_phone) && (
                      <span className="cell-sub">{[l.site_contact_name, l.site_contact_phone].filter(Boolean).join(" · ")}</span>
                    )}
                    {l.arrival_instructions && <span className="cell-sub">{l.arrival_instructions}</span>}
                    {l.operating_hours && <span className="cell-sub">{l.operating_hours}</span>}
                    {l.status === "Inactive" && <Badge>Inactive</Badge>}
                  </div>
                  <div className="row-actions location-actions">
                    {scheduleLocation && customer.status === "Active" && l.status === "Active" && (
                      <IconAction icon={CalendarPlus} label={`Schedule a visit at ${l.name}`} onClick={() => scheduleLocation(l.id)} />
                    )}
                    {canEdit && (
                      <IconAction icon={Pencil} label={`Edit location ${l.name}`} onClick={() => open("locations", l)} />
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <Empty text={canAdd ? "Add a location to record where your team visits this customer." : "No locations for this customer."} icon={MapPin} />
          )}
          <Pagination {...locations.controls} label="Customer locations" />
        </section>
        {hasSection(data.user, "visits") && <section className="panel">
          <div className="section-head">
            <h2>Visit history</h2>
          </div>
          <VisitTable
            key={customer.id}
            rows={data.visits.filter((v) => v.customer_id === customer.id)}
            user={data.user}
            onVisit={onVisit}
          />
        </section>}
      </> : <Empty icon={Building2} text="This customer couldn’t be found in your workspace." />}
    </div>
  );
}
