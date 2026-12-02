import { useEffect, useState } from "react";
import { Download, Eye, Plus } from "lucide-react";
import type { VisitReportRow, Workspace } from "@fieldvisit/contracts";
import { hasSection } from "@fieldvisit/contracts/permissions";
import type { Open, VisitLink } from "../../app/navigation";
import { ClearFilters, Header, IconAction } from "../../components/layout";
import { Pagination, RowNumber, RowNumberHeading, rowNumber, useLocalPage } from "../../components/pagination";
import { SearchableSelect } from "../../components/searchable-select";
import { Badge, Empty, VisitTable } from "../../dashboard";
import { Field, Pick, type Save } from "../../forms";
import {
  currentDay,
  api,
  dayKey,
  dayLabel,
  downloadVisits,
  errorText,
} from "../../lib";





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
  const canAdd = hasSection(data.user, "followups", "add");
  const canEdit = hasSection(data.user, "followups", "edit");
  const canCancel = hasSection(data.user, "followups", "cancel");
  const canOpenVisit = hasSection(data.user, "visits");
  const page = useLocalPage(data.followups);
  const relatedVisits = new Map(data.visits.map((visit) => [visit.id, visit]));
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
        {canAdd && canOpenVisit && (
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
                  <RowNumberHeading />
                  <th>Required action</th>
                  <th>Customer</th>
                  <th>Due date</th>
                  <th>Status</th>
                  {(canEdit || canCancel) && <th>Update status</th>}
                  {canOpenVisit && <th>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {page.items.map((f, index) => {
                  const visit = relatedVisits.get(f.visit_id);
                  return (
                    <tr key={f.id}>
                      <RowNumber value={rowNumber(index, page.controls)} />
                      <td>
                        {canOpenVisit && visit
                          ? <button className="text-row" onClick={() => onVisit(visit)}>{f.action}</button>
                          : <strong>{f.action}</strong>}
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
                      {(canEdit || canCancel) && (
                        <td>
                          <SearchableSelect
                            label={"Status for " + f.action}
                            value={f.status}
                            disabled={!canEdit && f.status === "Cancelled"}
                            onChange={(e) => update(f.id, e.target.value)}
                            options={[
                              "Open",
                              "In progress",
                              "Completed",
                              "Cancelled",
                            ].filter((status) => status === f.status || (status === "Cancelled" ? canCancel : canEdit))}
                          />
                        </td>
                      )}
                      {canOpenVisit && <td className="table-actions">
                        {visit && <IconAction icon={Eye} label={`View visit for ${f.customer}`}
                          onClick={() => onVisit(visit)} />}
                      </td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <Pagination {...page.controls} label="Follow-ups" />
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
  const [customer, setCustomer] = useState("");
  const [category, setCategory] = useState("");
  const [report, setReport] = useState("visits");
  const [records, setRecords] = useState<VisitReportRow[]>();
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    api<VisitReportRow[]>("/reports/visits").then(
      (result) => { if (active) { setRecords(result); setError(""); } },
      (reason) => { if (active) { setRecords(undefined); setError(errorText(reason)); } },
    );
    return () => { active = false; };
  }, [data]);
  const invalidDates = Boolean(from && to && from > to);
  const filterKey = JSON.stringify([from, to, employee, customer, category, report]);
  function clearFilters() {
    setFrom("");
    setTo("");
    setEmployee("");
    setCustomer("");
    setCategory("");
    setReport("visits");
  }
  const employees = new Map(records?.map((row) => [row.employee_id, row.employee]));
  const customers = new Map(records?.map((row) => [row.customer_id, row.customer]));
  const categories = [...new Set(records?.map((row) => row.customer_category).filter(Boolean))].sort();
  const visits = new Map(data.visits.map((row) => [row.id, row]));
  const rows = (records ?? []).filter((v) => {
    const day = dayKey(v.scheduled_at, data.user);
    return (
      (!from || day >= from) &&
      (!to || day <= to) &&
      (!employee || Number(employee) === v.employee_id) &&
      (!customer || Number(customer) === v.customer_id) &&
      (!category || v.customer_category === category) &&
      (report !== "exceptions" || v.status === "Missed" || ["Location exception", "Location pending review"].includes(v.verification) || v.checklist_exception ||
        v.review === "Investigating" || Boolean(v.outcome && v.outcome !== "Successfully completed"))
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
            max={to || undefined}
            onChange={(e) => setFrom(e.target.value)}
          />
          <Field
            label="To"
            value={to}
            type="date"
            min={from || undefined}
            onChange={(e) => setTo(e.target.value)}
          />
          <Pick
            label="Employee"
            first="All employees"
            options={[...employees]}
            value={employee}
            onChange={(e) => setEmployee(e.target.value)}
          />
          <Pick label="Customer" first="All customers" options={[...customers]}
            value={customer} onChange={(event) => setCustomer(event.target.value)} />
          {categories.length > 0 && <Pick label="Customer category" first="All categories" options={categories}
            value={category} onChange={(event) => setCategory(event.target.value)} />}
          <Pick label="Report" options={[["visits", "Visit records"], ["performance", "Employee performance"], ["exceptions", "Exceptions"]]}
            value={report} onChange={(event) => setReport(event.target.value)} />
          <ClearFilters active={Boolean(from || to || employee || customer || category || report !== "visits")} onClear={clearFilters} />
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        {!records && !error && <p className="settings-link" role="status">Loading report…</p>}
        {invalidDates && <p className="form-error" role="alert">Choose an end date on or after the start date.</p>}
        {records && <><div className="report-totals">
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
        {report === "performance" && <PerformanceReport key={filterKey} rows={rows} />}
        <VisitTable rows={rows} user={data.user} onVisit={hasSection(data.user, "visits") ? (row) => onVisit(visits.get(row.id)) : undefined} filterKey={filterKey} /></>}
      </section>
    </>
  );
}
function PerformanceReport({ rows }: { rows: VisitReportRow[] }) {
  const summary = new Map<number, { name: string; total: number; completed: number; missed: number }>();
  for (const visit of rows) {
    const record = summary.get(visit.employee_id) ?? { name: visit.employee, total: 0, completed: 0, missed: 0 };
    record.total++;
    if (visit.status === "Completed") record.completed++;
    if (visit.status === "Missed") record.missed++;
    summary.set(visit.employee_id, record);
  }
  const page = useLocalPage([...summary].sort(([, a], [, b]) => a.name.localeCompare(b.name)));
  if (!page.items.length) return null;
  return <><div className="table-scroll"><table aria-label="Employee performance">
    <thead><tr><RowNumberHeading /><th>Employee</th><th>Assigned</th><th>Completed</th><th>Missed</th></tr></thead>
    <tbody>{page.items.map(([id, row], index) => (
      <tr key={id}><RowNumber value={rowNumber(index, page.controls)} /><td>{row.name}</td><td>{row.total}</td><td>{row.completed}</td><td>{row.missed}</td></tr>
    ))}</tbody>
  </table></div><Pagination {...page.controls} label="Employee performance" /></>;
}
