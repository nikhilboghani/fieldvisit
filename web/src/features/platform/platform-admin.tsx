import { useEffect, useState } from "react";
import type {
  PlatformDetails,
  PlatformOrganization,
} from "@fieldvisit/contracts";
import { Header } from "../../components/layout";
import { Empty, Badge } from "../../dashboard";
import { api, errorText } from "../../lib";

export function PlatformAdmin() {
  const [workspaces, setWorkspaces] = useState<PlatformOrganization[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [details, setDetails] = useState<PlatformDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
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
    if (selected === null) return;
    let active = true;
    api<PlatformDetails>("/platform/organizations/" + selected)
      .then((result) => {
        if (active) setDetails(result);
      })
      .catch((err) => {
        if (active) setError(errorText(err));
      });
    return () => {
      active = false;
    };
  }, [selected]);
  return (
    <>
      <Header
        title="Platform admin"
        description="View customer workspaces and operational usage."
      />
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <section className="panel">
        <div className="section-head">
          <h2>Workspaces</h2>
        </div>
        {loading ? (
          <Empty text="Loading workspaces..." />
        ) : workspaces.length === 0 ? (
          <Empty text="No workspaces found." />
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Company</th>
                  <th>Time zone</th>
                  <th>Active accounts</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {workspaces.map((org) => (
                  <tr key={org.id}>
                    <td>{org.name}</td>
                    <td>{org.timezone}</td>
                    <td>{org.active_accounts}</td>
                    <td>
                      <button
                        className="link-button"
                        onClick={() => {
                          if (org.id === selected && details) return;
                          setDetails(null);
                          setError("");
                          setSelected(org.id);
                        }}
                      >
                        View usage
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {selected && !details && !error && (
        <p role="status">Loading workspace usage...</p>
      )}
      {details && (
        <section className="panel">
          <div className="section-head">
            <h2>{details.workspace.name}</h2>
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
                  <th>Name</th>
                  <th>Email</th>
                  <th>Role</th>
                  <th>Access</th>
                </tr>
              </thead>
              <tbody>
                {details.members.map((member) => (
                  <tr key={member.id}>
                    <td>{member.name}</td>
                    <td>{member.email}</td>
                    <td>{member.role}</td>
                    <td>{member.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="section-head">
            <h2>Recent scheduled visits</h2>
          </div>
          {details.recent_visits.length ? (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Visit type</th>
                    <th>Scheduled</th>
                    <th>Status</th>
                    <th>Outcome</th>
                  </tr>
                </thead>
                <tbody>
                  {details.recent_visits.map((visit) => (
                    <tr key={visit.id}>
                      <td>{visit.visit_type}</td>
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
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty text="No visit records to display." />
          )}
        </section>
      )}
    </>
  );
}
