import { useState } from "react";
import { Building2, MapPin, Plus, Users, Workflow } from "lucide-react";
import type { Workspace } from "@fieldvisit/contracts";
import { pageLabels, type Open, type VisitLink } from "../../app/navigation";
import { Header, SearchBox } from "../../components/layout";
import { Badge, Empty, VisitTable } from "../../dashboard";
import type { Editable } from "../../forms";
import { initials } from "../../lib";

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
}: {
  kind: keyof typeof entityPages;
  data: Workspace;
  open: Open;
  onVisit: VisitLink;
}) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<number | null>(null);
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
  const canWrite =
    kind === "customers"
      ? data.user.role !== "viewer"
      : data.user.role === "owner";
  return (
    <>
      <Header title={pageLabels[kind]} description={definition.description}>
        {canWrite && (
          <button className="primary" onClick={() => open(kind)}>
            <Plus size={17} />
            Add {definition.name.toLowerCase()}
          </button>
        )}
      </Header>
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
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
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
                    <td>
                      <div className="row-actions">
                        {kind === "customers" && (
                          <button
                            className="link-button"
                            onClick={() => setSelected(item.id)}
                          >
                            View
                          </button>
                        )}
                        {canWrite && (
                          <button
                            className="link-button"
                            onClick={() => open(kind, item)}
                          >
                            Edit
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {customer && (
        <>
          <section className="panel visits-panel">
            <div className="section-head">
              <div>
                <h2>{customer.name}</h2>
                <p>Customer locations</p>
              </div>
              {canWrite && (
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
            {data.locations.filter((l) => l.customer_id === customer.id)
              .length ? (
              <div className="location-list">
                {data.locations
                  .filter((l) => l.customer_id === customer.id)
                  .map((l) => (
                    <div key={l.id}>
                      <span className="metric-icon violet">
                        <MapPin size={17} />
                      </span>
                      <div>
                        <strong>{l.name}</strong>
                        <span className="cell-sub">
                          {l.address} · {l.radius} m geofence
                        </span>
                      </div>
                      {canWrite && (
                        <button
                          className="link-button"
                          onClick={() => open("locations", l)}
                        >
                          Edit
                        </button>
                      )}
                    </div>
                  ))}
              </div>
            ) : (
              <Empty text="No locations for this customer." icon={MapPin} />
            )}
          </section>
          <section className="panel visits-panel">
            <div className="section-head">
              <h2>Visit history</h2>
            </div>
            <VisitTable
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
