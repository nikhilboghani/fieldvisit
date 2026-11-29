import { useState } from "react";
import { Download, Plus } from "lucide-react";
import type { Workspace } from "@fieldvisit/contracts";
import type { Open, VisitLink } from "../../app/navigation";
import { Header } from "../../components/layout";
import { Badge, Empty, VisitTable } from "../../dashboard";
import { Field, Form, Pick, type Save } from "../../forms";
import {
  currentDay,
  dayKey,
  dayLabel,
  downloadVisits,
  errorText,
} from "../../lib";

import { AccountSettings, TeamAccess } from "../auth/account-settings";

const settingsTabs = ["Company", "Branches", "Team access", "Account"];

export function Followups({
  data,
  open,
  save,
  onVisit,
}: {
  data: Workspace;
  open: Open;
  save: Save;
  onVisit: VisitLink;
}) {
  const canWrite = data.user.role !== "viewer";
  const [error, setError] = useState("");
  async function update(id: number, status: string) {
    setError("");
    try {
      await save("/followups/" + id, { status }, "PATCH", undefined, false);
    } catch (err) {
      setError(errorText(err));
    }
  }
  return (
    <>
      <Header
        title="Follow-ups"
        description="Track outstanding work linked to an earlier customer visit."
      >
        {canWrite && (
          <button className="primary" onClick={() => open("followups")}>
            <Plus size={17} />
            Add follow-up
          </button>
        )}
      </Header>
      <section className="panel">
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {!data.followups.length ? (
          <Empty text="No follow-ups yet." />
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Required action</th>
                  <th>Customer</th>
                  <th>Due date</th>
                  <th>Status</th>
                  {canWrite && <th>Update status</th>}
                </tr>
              </thead>
              <tbody>
                {data.followups.map((f) => (
                  <tr key={f.id}>
                    <td>
                      <button
                        className="text-row"
                        onClick={() =>
                          onVisit(data.visits.find((v) => v.id === f.visit_id))
                        }
                      >
                        {f.action}
                      </button>
                    </td>
                    <td>{f.customer}</td>
                    <td>
                      {dayLabel(f.due, {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })}
                    </td>
                    <td>
                      <Badge>
                        {f.due < currentDay(data.user) &&
                        ["Open", "In progress"].includes(f.status)
                          ? "Overdue"
                          : f.status}
                      </Badge>
                    </td>
                    {canWrite && (
                      <td>
                        <select
                          aria-label={"Status for " + f.action}
                          value={f.status}
                          onChange={(e) => update(f.id, e.target.value)}
                        >
                          {[
                            "Open",
                            "In progress",
                            "Completed",
                            "Cancelled",
                          ].map((s) => (
                            <option key={s}>{s}</option>
                          ))}
                        </select>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
export function Reports({
  data,
  onVisit,
}: {
  data: Workspace;
  onVisit: VisitLink;
}) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [employee, setEmployee] = useState("");
  const rows = data.visits.filter((v) => {
    const day = dayKey(v.scheduled_at, data.user);
    return (
      (!from || day >= from) &&
      (!to || day <= to) &&
      (!employee || Number(employee) === v.employee_id)
    );
  });
  return (
    <>
      <Header
        title="Reports"
        description="Filter visit records and download a spreadsheet-ready report."
      >
        <button
          className="secondary"
          onClick={() => downloadVisits(rows, data.user)}
          disabled={!rows.length}
        >
          <Download size={17} />
          Download CSV
        </button>
      </Header>
      <section className="panel">
        <div className="filters reports-filters">
          <Field
            label="From"
            value={from}
            type="date"
            onChange={(e) => setFrom(e.target.value)}
          />
          <Field
            label="To"
            value={to}
            type="date"
            onChange={(e) => setTo(e.target.value)}
          />
          <Pick
            label="Employee"
            first="All employees"
            options={data.employees.map((e) => [e.id, e.name])}
            value={employee}
            onChange={(e) => setEmployee(e.target.value)}
          />
        </div>
        <div className="report-totals">
          {[
            ["Total visits", rows.length],
            ["Completed", rows.filter((v) => v.status === "Completed").length],
            ["Missed", rows.filter((v) => v.status === "Missed").length],
            ["Cancelled", rows.filter((v) => v.status === "Cancelled").length],
          ].map(([label, total]) => (
            <div key={label}>
              <span>{label}</span>
              <strong>{total}</strong>
            </div>
          ))}
        </div>
        <VisitTable rows={rows} user={data.user} onVisit={onVisit} />
      </section>
    </>
  );
}
export function WorkspaceSettings({
  data,
  open,
  save,
  logoutEverywhere,
}: {
  data: Workspace;
  open: Open;
  save: Save;
  logoutEverywhere: () => Promise<void>;
}) {
  const [tab, setTab] = useState(settingsTabs[0]);
  const owner = data.user.role === "owner";
  return (
    <>
      <Header
        title="Settings"
        description="Manage your workspace profile, branches, and access."
      />
      <div className="tabs">
        {(owner ? settingsTabs : ["Company", "Branches", "Account"]).map(
          (label) => (
            <button
              className={label === tab ? "selected" : ""}
              key={label}
              onClick={() => setTab(label)}
            >
              {label}
            </button>
          ),
        )}
      </div>
      <section className="panel settings-panel">
        <div className="section-head">
          <h2>{tab === "Company" ? "Company profile" : tab}</h2>
          {owner && (tab === "Branches" || tab === "Team access") && (
            <button
              className="secondary"
              onClick={() => open(tab === "Branches" ? "branches" : "users")}
            >
              <Plus size={16} />
              {tab === "Branches" ? "Add branch" : "Invite team member"}
            </button>
          )}
        </div>
        {tab === "Company" &&
          (owner ? (
            <Form
              key={data.user.organization + data.user.timezone}
              onSave={(body) =>
                save("/organization", body, "PATCH", undefined, false)
              }
            >
              <Field
                label="Company name"
                name="name"
                defaultValue={data.user.organization}
                disabled={!owner}
                required
              />
              <Field
                label="Time zone"
                name="timezone"
                defaultValue={data.user.timezone}
                disabled={!owner}
                required
              />
            </Form>
          ) : (
            <div className="location-list">
              <div>
                {data.user.organization} ? {data.user.timezone}
              </div>
            </div>
          ))}
        {tab === "Branches" && (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Branch</th>
                  <th>Address</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {data.branches.map((b) => (
                  <tr key={b.id}>
                    <td>
                      <strong>{b.name}</strong>
                    </td>
                    <td>{b.address || "—"}</td>
                    <td>
                      {owner && (
                        <button
                          className="link-button"
                          onClick={() => open("branches", b)}
                        >
                          Edit
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {tab === "Team access" && <TeamAccess data={data} save={save} />}
        {tab === "Account" && (
          <AccountSettings
            user={data.user}
            save={save}
            logoutEverywhere={logoutEverywhere}
          />
        )}
      </section>
    </>
  );
}
