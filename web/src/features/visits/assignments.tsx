import { useEffect, useState } from "react";
import { Link } from "react-router";
import { Navigation, RefreshCw } from "lucide-react";
import type { Assignment, SessionUser } from "@fieldvisit/contracts";
import { hasSection } from "@fieldvisit/contracts/permissions";
import { resolveChecklist } from "@fieldvisit/contracts/checklists";
import { phoneHref } from "@fieldvisit/contracts/phone";
import { ActionButton, Brand, ClearFilters, Header } from "../../components/layout";
import { Badge, Empty } from "../../dashboard";
import { Field } from "../../forms";
import { Pagination, rowNumber, useRemotePage } from "../../components/pagination";
import { Notifications } from "../../components/notifications";
import { ProductTour } from "../../components/product-tour";
import { currentDay, errorText, formatTime } from "../../lib";
import { VisitWork } from "./visit-work";
import { SiteDetails } from "./site-details";
import { RecordDetails } from "./record-details";
import { visitDraftKey, visitSyncEvent } from "./visit-draft";
import { settingPaths } from "../../app/navigation";

export function Assignments({
  user,
  logout,
}: {
  user: SessionUser;
  logout?: () => Promise<void>;
}) {
  const allowed = hasSection(user, "assignments");
  return (
    <div className={logout ? "assignment-shell" : undefined}>
      {logout && <FieldNavigation user={user} logout={logout} />}
      {allowed ? <AssignmentList user={user} standalone={Boolean(logout)} /> : (
        <main className="page">
          <Header title="My visits" description="Your role currently has no access to field assignments." />
        </main>
      )}
    </div>
  );
}

function FieldNavigation({ user, logout }: { user: SessionUser; logout: () => Promise<void> }) {
  const [error, setError] = useState("");
  return (
    <>
      <header className="topbar">
        <Brand />
        <div>
          <ProductTour user={user} />
          {hasSection(user, "notifications") && <Notifications user={user} />}
          <Link className="settings-return" to={settingPaths.account}>My account</Link>
          <button className="secondary" onClick={() => void logout().catch((err) => setError(errorText(err)))}>Sign out</button>
        </div>
      </header>
      {error && <p className="form-error" role="alert">{error}</p>}
    </>
  );
}

function AssignmentList({ user, standalone }: { user: SessionUser; standalone: boolean }) {
  const today = currentDay(user);
  const [date, setDate] = useState(today);
  const results = useRemotePage<Assignment>("/assignments", date ? { date } : {});
  const { reload } = results;
  useEffect(() => {
    const reloadAfterSync = () => void reload().catch(() => {});
    window.addEventListener(visitSyncEvent, reloadAfterSync);
    return () => window.removeEventListener(visitSyncEvent, reloadAfterSync);
  }, [reload]);
  return (
      <section className={standalone ? "page" : undefined}>
        <Header title="My visits" description={user.organization}>
          <ActionButton icon={RefreshCw} onClick={() => void results.reload().catch(() => {})} disabled={results.loading}>
            Refresh
          </ActionButton>
        </Header>
        <div className="assignment-filters">
          <Field label="Visit date" type="date" value={date} onChange={(event) => setDate(event.target.value)} />
          <button className="secondary" onClick={() => setDate("")}>
            All dates
          </button>
          <ClearFilters active={date !== today || results.controls.page > 1} title="Return to today"
            onClear={() => { setDate(today); results.controls.change(1); }} />
        </div>
        {results.error && <p className="form-error" role="alert">{results.error}</p>}
        {results.loading && <p role="status">Loading assignments…</p>}
        {!results.loading && !results.error && results.items.length === 0 && (
          <Empty text={date ? "No visits scheduled for this date." : "No assigned visits."} />
        )}
        {results.items.map((visit, index) => (
          <AssignmentCard key={visit.id} visit={visit} number={rowNumber(index, results.controls)} user={user} refresh={results.reload} />
        ))}
        <Pagination {...results.controls} label="Assignments" />
      </section>
  );
}

function AssignmentCard({ visit, number, user, refresh }: {
  visit: Assignment;
  number: number;
  user: SessionUser;
  refresh: () => Promise<void>;
}) {
  const checklist = resolveChecklist(visit.checklist_items, visit.checklist);
  const canWork = hasSection(user, "assignments", "edit");
  const dispatch = visit.dispatch;
  const dispatchPhone = dispatch?.dispatch_phone ? phoneHref(dispatch.dispatch_phone) : undefined;
  const scheduled = formatTime(visit.scheduled_at, user, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
  return (
    <details className="panel assignment-card">
      <summary>
        <strong><span className="list-row-number">{number}. </span>{visit.customer} · {visit.location}</strong>
        <span>{scheduled} · {visit.workflow} <Badge>{visit.status}</Badge></span>
      </summary>
      <div className="assignment-details">
        <div className="assignment-address">
          <p>{visit.address}</p>
          {visit.address && <a className="secondary link-button" target="_blank" rel="noreferrer"
            href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(visit.address)}`}>
            <Navigation size={16} aria-hidden="true" /> Get directions
          </a>}
        </div>
        {visit.work_order_reference && <p>Work order {visit.work_order_reference}</p>}
        <SiteDetails site={visit.site} />
        {(dispatch?.dispatch_contact_name || dispatch?.dispatch_phone) && (
          <div><h3>Branch dispatch</h3>
            {dispatch.dispatch_contact_name && <p>{dispatch.dispatch_contact_name}</p>}
            {dispatch.dispatch_phone && <p>{dispatchPhone ? <a href={dispatchPhone}>{dispatch.dispatch_phone}</a> : dispatch.dispatch_phone}</p>}
          </div>
        )}
        <p>{visit.duration} min · {visit.priority} priority</p>
        {canWork && visit.instructions && (
          <>
            <h3>Instructions</h3>
            <p>{visit.instructions}</p>
          </>
        )}
        {canWork ?
          <VisitWork visit={visit} checklist={checklist} refresh={refresh} draftKey={visitDraftKey(user.id, visit.id)} userId={user.id}
            canRemovePhotos={hasSection(user, "assignments", "delete")} /> :
          <>
            <p className="muted">This role can view assignments. Visit actions require management access.</p>
            <RecordDetails detail={{ ...visit, activity: [] }} timezone={user.timezone}
              photoPath={`/assignments/${visit.id}/photos`} showActivity={false} />
          </>}
      </div>
    </details>
  );
}
