import { useState } from "react";
import { CalendarDays, CalendarPlus, ChevronLeft, ChevronRight, RefreshCw, UsersRound } from "lucide-react";
import type { Visit, VisitRescheduleRequest, VisitStatus, Workspace } from "@fieldvisit/contracts";
import { visitStatuses, type Filters, type NewVisit, type VisitLink } from "../../app/navigation";
import { ActionButton, ClearFilters, Header, SearchBox, IconAction } from "../../components/layout";
import { Pagination, rowNumber, useRemotePage } from "../../components/pagination";
import { SearchableSelect } from "../../components/searchable-select";
import { Field, Form, Modal } from "../../forms";
import { VisitTable } from "../../dashboard";
import { api, currentDay, dayKey, dayLabel, errorText, formatTime, isoFromLocal, localValue, shiftDay } from "../../lib";

export function Visits({
  data,
  onVisit,
  onNew,
  filters,
  setFilters,
}: {
  data: Workspace;
  onVisit: VisitLink;
  onNew?: NewVisit;
  filters: Filters;
  setFilters: (filters: Filters, replace?: boolean) => void;
}) {
  const query = filters.search ?? "";
  const results = useRemotePage<Visit>("/visits", {
    ...(filters.status && { status: filters.status }),
    ...(filters.date && { date: filters.date }),
    ...(filters.review && { review: "true" }),
    ...(query.trim() && { search: query.trim() }),
  }, data.visits);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [bulkEmployee, setBulkEmployee] = useState("");
  const [bulkReason, setBulkReason] = useState("");
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkError, setBulkError] = useState("");
  const activeEmployees = data.employees.filter((employee) => employee.status === "Active");
  async function bulkAssign() {
    if (!selected.size || !bulkEmployee || !bulkReason.trim()) return;
    setBulkBusy(true); setBulkError("");
    try {
      await api("/visits/bulk-assign", "POST", { visit_ids: [...selected], employee_id: Number(bulkEmployee), reason: bulkReason });
      setSelected(new Set()); setBulkReason(""); await results.reload();
    } catch (error) { setBulkError(errorText(error)); } finally { setBulkBusy(false); }
  }
  return (
    <>
      <Header
        title="Visits"
        description="Schedule assignments and review the status of customer visits."
      >
        {onNew && (
          <button className="primary" onClick={() => onNew()}>
            <CalendarPlus size={17} aria-hidden="true" />
            New visit
          </button>
        )}
      </Header>
      {data.rescheduleRequests?.some((request) => request.status === "Pending" || request.status === "Suggested") &&
        <RescheduleRequests data={data} reload={results.reload} />}
      {selected.size > 0 && <section className="panel bulk-assignment">
        <div className="section-head"><div><h2>Bulk assign {selected.size} visit{selected.size === 1 ? "" : "s"}</h2><p>Only scheduled visits in branches authorized for the selected employee can be reassigned.</p></div></div>
        {bulkError && <p className="form-error" role="alert">{bulkError}</p>}
        <div className="form-grid"><SearchableSelect label="Assign to" value={bulkEmployee} onChange={(event) => setBulkEmployee(event.target.value)} first="Choose an employee" options={activeEmployees.map((employee) => [String(employee.id), employee.name])} />
          <Field label="Reason" value={bulkReason} required maxLength={900} placeholder="e.g. Route coverage changed." onChange={(event) => setBulkReason(event.target.value)} />
          <ActionButton icon={UsersRound} className="primary" disabled={bulkBusy || !bulkEmployee || !bulkReason.trim()} onClick={() => void bulkAssign()}>Apply assignment</ActionButton>
        </div>
      </section>}
      <section className="panel">
        <div className="filters">
          <SearchBox
            value={query}
            onChange={(search) => setFilters({ ...filters, search: search.slice(0, 150) }, true)}
            placeholder="Search visits"
          />
          <SearchableSelect
            label="Visit status"
            value={filters.status || ""}
            onChange={(e) =>
              setFilters({
                ...filters,
                status: e.target.value as VisitStatus | "",
              })
            }
            first="All statuses"
            options={[...visitStatuses]}
          />
          <input
            type="date"
            aria-label="Scheduled date"
            value={filters.date || ""}
            onChange={(e) => setFilters({ ...filters, date: e.target.value })}
          />
          <label className="check" data-tour-review>
            <input
              type="checkbox"
              checked={filters.review || false}
              onChange={(e) =>
                setFilters({ ...filters, review: e.target.checked })
              }
            />
            Needs review
          </label>
          <ClearFilters active={Boolean(query || filters.status || filters.date || filters.review || results.controls.page > 1)}
            onClear={() => { results.controls.change(1); setFilters({}, true); }} />
          <span className="result-count">{results.controls.total} visits</span>
        </div>
        {results.loading && <p role="status">Loading visits…</p>}
        {results.error && <p className="form-error" role="alert">{results.error} <ActionButton icon={RefreshCw} className="link-button" onClick={() => void results.reload().catch(() => {})}>Retry</ActionButton></p>}
        {!results.loading && !results.error && <VisitTable rows={results.items} user={data.user} onVisit={onVisit}
          selectedIds={selected} toggleSelected={(id) => setSelected((current) => { const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next; })}
          firstNumber={rowNumber(0, results.controls)} />}
        <Pagination {...results.controls} label="Visits" />
      </section>
    </>
  );
}

function RescheduleRequests({ data, reload }: { data: Workspace; reload: () => Promise<void> }) {
  const [decided, setDecided] = useState<number[]>([]);
  const [decision, setDecision] = useState<{ request: VisitRescheduleRequest; action: "approve" | "reject" | "suggest" }>();
  const [notice, setNotice] = useState("");
  const pending = data.rescheduleRequests?.filter((request) => request.status === "Pending" && !decided.includes(request.id)) ?? [];
  const close = () => setDecision(undefined);
  const title = decision?.action === "approve" ? "Approve request"
    : decision?.action === "suggest" ? "Suggest a time" : "Reject request";
  async function saveDecision(body: Record<string, string>) {
    if (!decision) return;
    const { request, action } = decision;
    const result = await api<{ status: string; warnings?: string[] }>(`/reschedule-requests/${request.id}`, "PATCH", {
      action,
      reason: body.reason,
      ...(action === "suggest" && { scheduled_at: isoFromLocal(body.scheduled_at, data.user) }),
    });
    setDecided((current) => [...current, request.id]);
    setNotice([action === "suggest" ? "Suggested time sent." : `Request ${result.status.toLowerCase()}.`, ...result.warnings ?? []].join(" "));
    close();
    void reload();
  }
  return <>
    {notice && <p className="notice" role="status">{notice}</p>}
    {pending.length > 0 && <section className="panel reschedule-requests">
    <div className="section-head"><div><h2>Reschedule requests</h2><p>Approve, suggest, or reject employee requests. A suggestion waits for employee acceptance; approval changes the visit time and refreshes reminders.</p></div></div>
    <div className="table-scroll"><table><thead><tr><th>Visit</th><th>Current time</th><th>Requested time</th><th>Reason</th><th>Requested by</th><th /></tr></thead><tbody>
      {pending.map((request) => <tr key={request.id}><td>{request.customer} · {request.location}</td><td>{formatTime(request.current_scheduled_at, data.user)}</td><td>{formatTime(request.proposed_scheduled_at, data.user)}</td><td>{request.reason}</td><td>{request.requested_by}</td><td><div className="detail-actions">
        <button className="primary" onClick={() => setDecision({ request, action: "approve" })}>Approve</button>
        <button className="secondary" onClick={() => setDecision({ request, action: "suggest" })}>Suggest time</button>
        <button className="secondary" onClick={() => setDecision({ request, action: "reject" })}>Reject</button>
      </div></td></tr>)}
    </tbody></table></div>
    </section>}
    {decision && <Modal title={title} close={close}>
      <Form button={title} close={close} onSave={saveDecision} grid={false}>
        {decision.action === "suggest"
          ? <Field name="scheduled_at" label="Suggested appointment" type="datetime-local"
              defaultValue={localValue(decision.request.proposed_scheduled_at, data.user)} hint={data.user.timezone} required />
          : <p>{decision.request.customer} · {formatTime(decision.request.proposed_scheduled_at, data.user)}</p>}
        <Field name="reason" label={decision.action === "reject" ? "Reason for rejection" : "Reason (optional)"}
          maxLength={1200} required={decision.action === "reject"} />
      </Form>
    </Modal>}
  </>;
}
export function Calendar({
  data,
  onVisit,
  onNew,
}: {
  data: Workspace;
  onVisit: VisitLink;
  onNew?: NewVisit;
}) {
  const today = currentDay(data.user);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [selected, setSelected] = useState(today);
  const start = month + "-01";
  const firstIndex = (new Date(start + "T00:00:00Z").getUTCDay() + 6) % 7;
  const dates = Array.from({ length: 42 }, (_, i) =>
    shiftDay(start, i - firstIndex),
  );
  const visits = new Map<string, Visit[]>();
  for (const visit of data.visits) {
    const key = dayKey(visit.scheduled_at, data.user);
    visits.set(key, [...(visits.get(key) || []), visit]);
  }
  function change(by: number) {
    const target = new Date(start + "T00:00:00Z");
    target.setUTCMonth(target.getUTCMonth() + by);
    setMonth(target.toISOString().slice(0, 7));
    setSelected(target.toISOString().slice(0, 10));
  }
  return (
    <>
      <Header
        title="Calendar"
        description="See visit assignments by date and plan upcoming work."
      >
        {onNew && (
          <button className="primary" onClick={() => onNew(selected)}>
            <CalendarPlus size={17} aria-hidden="true" />
            New visit
          </button>
        )}
      </Header>
      <section className="panel calendar">
        <div className="section-head">
          <h2>{dayLabel(start, { year: "numeric", month: "long" })}</h2>
          <div className="cal-actions">
            <IconAction icon={ChevronLeft} label="Previous month" onClick={() => change(-1)} />
            <ActionButton icon={CalendarDays}
              onClick={() => {
                setMonth(today.slice(0, 7));
                setSelected(today);
              }}
            >
              Today
            </ActionButton>
            <IconAction icon={ChevronRight} label="Next month" onClick={() => change(1)} />
          </div>
        </div>
        <div className="calendar-grid">
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day) => (
            <strong key={day}>{day}</strong>
          ))}
          {dates.map((key) => {
            const total = visits.get(key)?.length ?? 0;
            return (
              <button
                key={key}
                aria-label={
                  dayLabel(key) +
                  ", " +
                  (visits.get(key)?.length || 0) +
                  " visits"
                }
                aria-pressed={key === selected}
                className={
                  (key === selected ? "selected " : "") +
                  (key.startsWith(month) ? "" : "other-month")
                }
                onClick={() => {
                  setSelected(key);
                  setMonth(key.slice(0, 7));
                }}
              >
                <span>{Number(key.slice(-2))}</span>
                {total > 0 && (
                  <small>
                    {total} {total === 1 ? "visit" : "visits"}
                  </small>
                )}
              </button>
            );
          })}
        </div>
      </section>
      <section className="panel visits-panel">
        <div className="section-head">
          <h2>{dayLabel(selected)}</h2>
        </div>
        <VisitTable
          rows={visits.get(selected) || []}
          filterKey={selected}
          user={data.user}
          onVisit={onVisit}
        />
      </section>
    </>
  );
}
