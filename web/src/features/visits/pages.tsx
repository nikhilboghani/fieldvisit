import { useState } from "react";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import type { Visit, VisitStatus, Workspace } from "@fieldvisit/contracts";
import type { Filters, NewVisit, VisitLink } from "../../app/navigation";
import { Header, SearchBox } from "../../components/layout";
import { VisitTable } from "../../dashboard";
import { currentDay, dayKey, dayLabel, shiftDay } from "../../lib";

const statuses = [
  "Scheduled",
  "In progress",
  "Completed",
  "Missed",
  "Cancelled",
];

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
  setFilters: (filters: Filters) => void;
}) {
  const [query, setQuery] = useState("");
  const matches = data.visits.filter(
    (visit) =>
      (!filters.status || visit.status === filters.status) &&
      (!filters.date ||
        dayKey(visit.scheduled_at, data.user) === filters.date) &&
      (!filters.review ||
        ["Pending review", "Correction requested", "Investigating"].includes(
          visit.review,
        )) &&
      [
        visit.customer,
        visit.employee,
        visit.location,
        visit.workflow,
        visit.address,
      ].some((v) => v.toLowerCase().includes(query.toLowerCase())),
  );
  return (
    <>
      <Header
        title="Visits"
        description="Schedule assignments and review the status of customer visits."
      >
        {onNew && (
          <button className="primary" onClick={() => onNew()}>
            <Plus size={17} />
            New visit
          </button>
        )}
      </Header>
      <section className="panel">
        <div className="filters">
          <SearchBox
            value={query}
            onChange={setQuery}
            placeholder="Search visits"
          />
          <select
            aria-label="Visit status"
            value={filters.status || ""}
            onChange={(e) =>
              setFilters({
                ...filters,
                status: e.target.value as VisitStatus | "",
              })
            }
          >
            <option value="">All statuses</option>
            {statuses.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <input
            type="date"
            aria-label="Scheduled date"
            value={filters.date || ""}
            onChange={(e) => setFilters({ ...filters, date: e.target.value })}
          />
          <label className="check">
            <input
              type="checkbox"
              checked={filters.review || false}
              onChange={(e) =>
                setFilters({ ...filters, review: e.target.checked })
              }
            />
            Needs review
          </label>
          <span className="result-count">{matches.length} visits</span>
        </div>
        <VisitTable rows={matches} user={data.user} onVisit={onVisit} />
      </section>
    </>
  );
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
            <Plus size={17} />
            New visit
          </button>
        )}
      </Header>
      <section className="panel calendar">
        <div className="section-head">
          <h2>{dayLabel(start, { year: "numeric", month: "long" })}</h2>
          <div className="cal-actions">
            <button
              className="icon-button"
              aria-label="Previous month"
              onClick={() => change(-1)}
            >
              <ChevronLeft size={19} />
            </button>
            <button
              className="secondary"
              onClick={() => {
                setMonth(today.slice(0, 7));
                setSelected(today);
              }}
            >
              Today
            </button>
            <button
              className="icon-button"
              aria-label="Next month"
              onClick={() => change(1)}
            >
              <ChevronRight size={19} />
            </button>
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
          user={data.user}
          onVisit={onVisit}
        />
      </section>
    </>
  );
}
