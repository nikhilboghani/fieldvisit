import { useState } from "react";
import { Building2, Eye, MapPin, Pencil, Plus, Upload, Users, Workflow } from "lucide-react";
import type { Workspace } from "@fieldvisit/contracts";
import { hasField, hasSection } from "@fieldvisit/contracts/permissions";
import { pageLabels, type Open, type VisitLink } from "../../app/navigation";
import { Header, SearchBox, IconAction } from "../../components/layout";
import { Pagination, useLocalPage } from "../../components/pagination";
import { Badge, Empty, VisitTable } from "../../dashboard";
import type { Editable } from "../../forms";
import { availableBranches, initials } from "../../lib";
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
  onVisit,
  refresh,
}: {
  kind: keyof typeof entityPages;
  data: Workspace;
  open: Open;
  onVisit: VisitLink;
  refresh: () => Promise<unknown>;
}) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<number | null>(null);
  const [importing, setImporting] = useState(false);
  const definition = entityPages[kind];
  const items: (Editable & { id: number; name: string })[] = data[kind].filter(
    (item) =>
      Object.values(item).some(
        (v) =>
          typeof v === "string" &&
          v.toLowerCase().includes(query.toLowerCase()),
      ),
  );
  const customer =
    kind === "customers" && data.customers.find((item) => item.id === selected);
  const page = useLocalPage(items, query);
  const locations = useLocalPage(data.locations.filter((row) => row.customer_id === selected), String(selected));
  const canAdd = hasSection(data.user, kind, "add");
  const canEdit = hasSection(data.user, kind, "edit");
  const canImport = kind === "customers" && hasSection(data.user, "customers", "import");
  const hasActions = kind === "customers" || canEdit;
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
      {importing && canImport && <ImportCustomers branches={availableBranches(data)} close={() => setImporting(false)} refresh={refresh} />}
      <section className="panel">
        <div className="filters">
          <SearchBox
            value={query}
            onChange={setQuery}
            placeholder={"Search " + pageLabels[kind].toLowerCase()}
          />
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
                {page.items.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <div className="person">
                        <span className={"avatar tone-" + (item.id % 5)}>
                          {initials(item.name)}
                        </span>
                        <div>
                          {kind === "customers" ? (
                            <button
                              className="text-row"
                              onClick={() => setSelected(item.id)}
                            >
                              {item.name}
                            </button>
                          ) : (
                            <strong>{item.name}</strong>
                          )}
                          {item.email && (
                            <span className="cell-sub">{item.email}</span>
                          )}
                          {kind === "employees" && item.employee_code && <span className="cell-sub">{item.employee_code}</span>}
                          {kind === "customers" && (item.customer_code || item.category) && (
                            <span className="cell-sub">{[item.customer_code, item.category].filter(Boolean).join(" · ")}</span>
                          )}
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
                          <IconAction icon={Eye} label={`View customer ${item.name}`} onClick={() => setSelected(item.id)} />
                        )}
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
      {customer && (
        <>
          <section className="panel visits-panel">
            <div className="section-head">
              <div>
                <h2>{customer.name}</h2>
                <p>Customer locations</p>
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
                {locations.items.map((l) => (
                    <div key={l.id}>
                      <span className="metric-icon violet">
                        <MapPin size={17} />
                      </span>
                      <div>
                        <strong>{l.name}</strong>
                        <span className="cell-sub">
                          {l.address}{hasField(data.user, "siteGeofence") && ` · ${l.radius} m geofence`}
                        </span>
                        {(l.site_contact_name || l.site_contact_phone) && (
                          <span className="cell-sub">{[l.site_contact_name, l.site_contact_phone].filter(Boolean).join(" · ")}</span>
                        )}
                        {l.arrival_instructions && <span className="cell-sub">{l.arrival_instructions}</span>}
                        {l.operating_hours && <span className="cell-sub">{l.operating_hours}</span>}
                        {l.status === "Inactive" && <Badge>Inactive</Badge>}
                      </div>
                      {canEdit && (
                        <IconAction icon={Pencil} label={`Edit location ${l.name}`} onClick={() => open("locations", l)} />
                      )}
                    </div>
                  ))}
              </div>
            ) : (
              <Empty text="No locations for this customer." icon={MapPin} />
            )}
            <Pagination {...locations.controls} label="Customer locations" />
          </section>
          <section className="panel visits-panel">
            <div className="section-head">
              <h2>Visit history</h2>
            </div>
            <VisitTable
              key={customer.id}
              rows={data.visits.filter((v) => v.customer_id === customer.id)}
              user={data.user}
              onVisit={onVisit}
            />
          </section>
        </>
      )}
    </>
  );
}
