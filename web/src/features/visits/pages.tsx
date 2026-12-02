import { useState } from "react";
import { CalendarDays, CalendarPlus, ChevronLeft, ChevronRight, RefreshCw } from "lucide-react";
import type { Visit, VisitStatus, Workspace } from "@fieldvisit/contracts";
import { visitStatuses, type Filters, type NewVisit, type VisitLink } from "../../app/navigation";
import { ActionButton, ClearFilters, Header, SearchBox, IconAction } from "../../components/layout";
import { Pagination, rowNumber, useRemotePage } from "../../components/pagination";
import { SearchableSelect } from "../../components/searchable-select";
import { VisitTable } from "../../dashboard";
import { currentDay, dayKey, dayLabel, shiftDay } from "../../lib";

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
          <ClearFilters active={Boolean(query || filters.status || filters.date || filters.review || results.controls.page > 1)}
            onClear={() => { results.controls.change(1); setFilters({}, true); }} />
          <span className="result-count">{results.controls.total} visits</span>
        </div>
        {results.loading && <p role="status">Loading visits…</p>}
        {results.error && <p className="form-error" role="alert">{results.error} <ActionButton icon={RefreshCw} className="link-button" onClick={() => void results.reload().catch(() => {})}>Retry</ActionButton></p>}
        {!results.loading && !results.error && <VisitTable rows={results.items} user={data.user} onVisit={onVisit}
          firstNumber={rowNumber(0, results.controls)} />}
        <Pagination {...results.controls} label="Visits" />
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
