import React, { useState, type ReactNode } from "react";
import { Pagination, useLocalPage } from "./components/pagination";
import { ActionButton, IconAction } from "./components/layout";
import { hasSection } from "@fieldvisit/contracts/permissions";
import {
  Activity,
  CalendarDays,
  CalendarPlus,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Clock3,
  Eye,
  MapPin,
  TriangleAlert,
  UserRound,
} from "lucide-react";
import type {
  SessionUser,
  Visit,
  VisitStatus,
  Workspace,
} from "@fieldvisit/contracts";
import {
  dayKey,
  dayLabel,
  formatTime,
  initials,
  shiftDay,
  statusClass,
} from "./lib";

export function Badge({ children }: { children: string | ReactNode }) {
  return children ? (
    <span className={"badge " + statusClass(String(children))}>{children}</span>
  ) : (
    <span className="muted">—</span>
  );
}
export function Empty({
  text = "No records yet.",
  icon: Icon = ClipboardList,
}) {
  return (
    <div className="empty">
      <Icon size={23} />
      <p>{text}</p>
    </div>
  );
}
type VisitTableRow = Pick<Visit, "id" | "customer" | "address" | "work_order_reference" | "employee_id" | "employee" | "scheduled_at" | "workflow" | "status" | "checklist_exception">;

export function VisitTable<Row extends VisitTableRow>({
  rows,
  user,
  onVisit,
  short = false,
  filterKey = "",
}: {
  rows: Row[];
  user: SessionUser;
  onVisit?: (visit: Row) => void;
  short?: boolean;
  filterKey?: string;
}) {
  const page = useLocalPage(rows, filterKey);
  if (!rows.length)
    return <Empty text="No visits match this view." icon={CalendarDays} />;
  return (
    <><div className="table-scroll">
      <table>
        <thead>
          <tr>
            <th>Customer / Location</th>
            <th>Assigned to</th>
            <th>Scheduled</th>
            {!short && <th>Visit type</th>}
            <th>Status</th>
            {onVisit && <th>Actions</th>}
          </tr>
        </thead>
        <tbody>
          {page.items.map((v) => (
            <tr key={v.id}>
              <td>
                {onVisit ? <button className="text-row" onClick={() => onVisit(v)}>
                  {v.customer}
                </button> : <strong>{v.customer}</strong>}
                <span className="cell-sub">
                  <MapPin size={12} />
                  {v.address}
                </span>
                {v.work_order_reference && <span className="cell-sub">{v.work_order_reference}</span>}
              </td>
              <td>
                <div className="person">
                  <span className={"avatar tiny tone-" + (v.employee_id % 5)}>
                    {initials(v.employee)}
                  </span>
                  {v.employee}
                </div>
              </td>
              <td>
                <span className="cell-strong">
                  {formatTime(v.scheduled_at, user)}
                </span>
                {!short && (
                  <span className="cell-sub">
                    {dayLabel(dayKey(v.scheduled_at, user), {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                    })}
                  </span>
                )}
              </td>
              {!short && <td>{v.workflow}</td>}
              <td>
                <Badge>{v.status}</Badge>
                {v.checklist_exception && <span className="cell-sub">Reading outside expected range</span>}
              </td>
              {onVisit && <td className="table-actions">
                <IconAction icon={Eye} label={`View visit for ${v.customer}`}
                  onClick={() => onVisit(v)} />
              </td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div><Pagination {...page.controls} label="Visits" /></>
  );
}
const groups: {
  title: VisitStatus;
  icon: typeof CalendarDays;
  style: string;
  match: (visit: Visit) => boolean;
}[] = [
  {
    title: "Scheduled",
    icon: CalendarDays,
    style: "violet",
    match: (v) => v.status === "Scheduled",
  },
  {
    title: "In progress",
    icon: Clock3,
    style: "blue",
    match: (v) => v.status === "In progress",
  },
  {
    title: "Completed",
    icon: CheckCircle2,
    style: "green",
    match: (v) => v.status === "Completed",
  },
  {
    title: "Missed",
    icon: TriangleAlert,
    style: "amber",
    match: (v) => v.status === "Missed",
  },
];

export function Dashboard({
  data,
  overview,
  onNew,
  onVisit,
  navigate,
}: {
  data: Workspace;
  overview: (status: VisitStatus) => void;
  onNew?: () => void;
  onVisit: (visit: Visit) => void;
  navigate: (page: "employees" | "visits" | "customers" | "workflows", options?: { review?: boolean }) => void;
}) {
  const [range, setRange] = useState(7);
  const user = data.user;
  const today = dayKey(Date.now(), user);
  const todays = data.visits.filter(
    (v) => dayKey(v.scheduled_at, user) === today,
  );
  const active = todays.filter(
    (v) => !["Cancelled", "Missed", "Completed"].includes(v.status),
  ).length;
  const dates = Array.from({ length: range }, (_, index) =>
    shiftDay(today, index - range + 1),
  );
  const stats = dates.map((key) => {
    const rows = data.visits.filter(
      (v) => dayKey(v.scheduled_at, user) === key && v.status !== "Cancelled",
    );
    return {
      key,
      count: rows.length,
      done: rows.filter((v) => v.status === "Completed").length,
    };
  });
  const max = Math.max(
    4,
    Math.ceil(Math.max(...stats.map((x) => x.count)) / 4) * 4,
  );
  const activePeople = data.employees.filter((e) => e.status === "Active");
  const upcoming = todays.filter((v) => v.status === "Scheduled").slice(0, 3);
  const forReview = data.visits.filter((visit) => ["Pending review", "Investigating"].includes(visit.review)).length;
  return (
    <>
      <div className="page-title">
        <div>
          <h1>Operations overview</h1>
          <p>
            Track visits, team activity, and work that needs your attention.
          </p>
        </div>
        <div className="title-actions">
          <span className="date-label">
            <CalendarDays size={16} />
            {dayLabel(today)}
          </span>
          {onNew && (
            <button className="primary" onClick={onNew}>
              <CalendarPlus size={17} aria-hidden="true" />
              New visit
            </button>
          )}
        </div>
      </div>
      {user.role === "owner" && data.visits.length === 0 && (
        <section className="panel">
          <div className="section-head"><h2>Set up your first visit</h2></div>
          <div className="detail-actions">
            <button className="secondary" onClick={() => navigate("employees")}>1. Add yourself or an employee</button>
            <button className="secondary" onClick={() => navigate("customers")}>2. Add a customer and site</button>
            <button className="secondary" onClick={() => navigate("workflows")}>3. Create a visit type</button>
            <ActionButton icon={CalendarPlus} onClick={onNew}>4. Schedule a visit</ActionButton>
          </div>
        </section>
      )}
      {forReview > 0 && hasSection(user, "visits", "review") && (
        <div className="detail-actions"><ActionButton icon={ClipboardList} className="primary" onClick={() => navigate("visits", { review: true })}>
          Review {forReview} {forReview === 1 ? "visit" : "visits"}
        </ActionButton></div>
      )}
      <section className="hero">
        <div className="hero-content">
          <div className="hero-eyebrow">
            <Activity size={15} /> TODAY'S FIELD OPERATIONS
          </div>
          <h2>
            Good{" "}
            {Number(
              formatTime(Date.now(), user, {
                hour: "2-digit",
                hourCycle: "h23",
              }),
            ) < 12
              ? "morning"
              : Number(
                    formatTime(Date.now(), user, {
                      hour: "2-digit",
                      hourCycle: "h23",
                    }),
                  ) < 18
                ? "afternoon"
                : "evening"}
            , {user.name.split(" ")[0]}.
          </h2>
          <p>
            {active
              ? `${active} ${active === 1 ? "visit is" : "visits are"} scheduled or in progress today.`
              : "You have no scheduled or in-progress visits today."}
          </p>
        </div>
        <div className="hero-art" aria-hidden="true">
          <i />
          <i />
          <i />
          <span>
            <MapPin size={36} strokeWidth={1.35} />
          </span>
          <b />
          <b />
          <b />
        </div>
      </section>
      <div className="metric-grid">
        {groups.map(({ title, icon: Icon, style, match }) => (
          <button
            key={title}
            className="metric panel"
            onClick={() => overview(title)}
          >
            <span className={"metric-icon " + style}>
              <Icon size={19} />
            </span>
            <span className="metric-label">{title}</span>
            <strong>{todays.filter(match).length}</strong>
            <span className="metric-period">Today</span>
          </button>
        ))}
      </div>
      <div className="dashboard-grid">
        <section className="panel chart-panel">
          <div className="section-head">
            <div>
              <h2>Visit activity</h2>
              <p>Scheduled and completed visits by day</p>
            </div>
            <select
              className="compact-select"
              value={range}
              onChange={(e) => setRange(Number(e.target.value))}
              aria-label="Visit activity range"
            >
              <option value="7">Last 7 days</option>
              <option value="14">Last 14 days</option>
            </select>
          </div>
          <div className="legend">
            <span>
              <i className="violet-key" /> Total visits
            </span>
            <span>
              <i className="green-key" /> Completed
            </span>
          </div>
          <div className="chart">
            <div className="axis">
              {[1, 0.75, 0.5, 0.25, 0].map((fraction) => (
                <span key={fraction}>{max * fraction}</span>
              ))}
            </div>
            <div className="plot">
              <div className="grid-lines">
                {[0, 1, 2, 3, 4].map((x) => (
                  <i key={x} />
                ))}
              </div>
              <div className="columns">
                {stats.map(({ key, count, done }) => (
                  <div
                    key={key}
                    className="bar-day"
                    title={
                      dayLabel(key) +
                      ": " +
                      count +
                      " visits, " +
                      done +
                      " completed"
                    }
                  >
                    <div className="bars">
                      <i style={{ height: (count / max) * 100 + "%" }} />
                      <i style={{ height: (done / max) * 100 + "%" }} />
                    </div>
                    <span>
                      {dayLabel(
                        key,
                        range === 7 ? { weekday: "short" } : { day: "numeric" },
                      )}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
        <section className="panel team-panel">
          <div className="section-head">
            <div>
              <h2>Team on the ground</h2>
              <p>
                {activePeople.length} active{" "}
                {activePeople.length === 1 ? "employee" : "employees"}
              </p>
            </div>
            <span className="metric-icon violet">
              <UserRound size={18} />
            </span>
          </div>
          {upcoming.length ? (
            <div className="team-list">
              {upcoming.map((v) => (
                <button
                  className="team-row"
                  key={v.id}
                  onClick={() => onVisit(v)}
                >
                  <span className={"avatar tone-" + (v.employee_id % 5)}>
                    {initials(v.employee)}
                  </span>
                  <span>
                    <strong>{v.employee}</strong>
                    <small>{v.customer}</small>
                  </span>
                  <time>{formatTime(v.scheduled_at, user)}</time>
                </button>
              ))}
            </div>
          ) : (
            <Empty text="No scheduled visits today." icon={UserRound} />
          )}
          <button className="link-button" onClick={() => navigate("employees")}>
            View employees <ChevronRight size={15} />
          </button>
        </section>
      </div>
      <section className="panel visits-panel">
        <div className="section-head">
          <div>
            <h2>Today's visits</h2>
            <p>
              {todays.length} {todays.length === 1 ? "visit" : "visits"} on the
              schedule
            </p>
          </div>
          <button className="secondary" onClick={() => navigate("visits")}>
            View all visits <ChevronRight size={15} />
          </button>
        </div>
        <VisitTable rows={todays} user={user} onVisit={onVisit} short />
      </section>
    </>
  );
}
