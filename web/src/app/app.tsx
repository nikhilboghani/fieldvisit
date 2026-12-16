import { useEffect, useRef, useState } from "react";
import { Link, Navigate, useLocation, useNavigate, useNavigationType } from "react-router";
import {
  Building2,
  ChevronRight,
  Copy,
  LogOut,
  Menu,
  RefreshCw,
} from "lucide-react";
import type { SessionUser, Visit, Workspace } from "@fieldvisit/contracts";
import { hasSection } from "@fieldvisit/contracts/permissions";
import { emailAction, finishEmail, finishGoogle, getInvitation, hasEmailCallback, hasOAuthCallback, takeSignInReturn } from "../auth";
import { ActionButton, Brand, Header } from "../components/layout";
import { Dashboard } from "../dashboard";
import { SignIn } from "../features/auth/sign-in";
import { AccountSettings } from "../features/auth/account-settings";
import { PlatformAdmin } from "../features/platform/platform-admin";
import { CustomerDetail, Directory, entityPages } from "../features/directory/directory";
import { Calendar, Visits } from "../features/visits/pages";
import { Assignments } from "../features/visits/assignments";
import { clearVisitDrafts, flushVisitActions, visitSyncEvent } from "../features/visits/visit-draft";
import { evidenceUploadPath, flushEvidence, retryEvidenceSyncEvent, type OfflineEvidence } from "../features/visits/offline-evidence";
import { Notifications } from "../components/notifications";
import { ProductTour } from "../components/product-tour";
import { Followups, Reports } from "../features/workspace/pages";
import { WorkspaceSettings } from "../features/workspace/settings";
import {
  EntityForm,
  Field,
  LocationForm,
  Modal,
  VisitDetail,
  VisitForm,
  type Editable,
  type EntityFormKind,
} from "../forms";
import { api, currentDay, errorText, initials } from "../lib";
import {
  canOpenPage,
  canOpenSetting,
  customerPath,
  firstSetting,
  homePath,
  internalLocation,
  legacyPath,
  matchAppRoute,
  navigation,
  pageLabels,
  pagePaths,
  readVisitFilters,
  settingPaths,
  signInPath,
  visitPath,
  visitsLocation,
  type Filters,
  type ModalState,
  type Page,
} from "./navigation";
import "../styles.css";

export function App() {
  const location = useLocation();
  const activePath = useRef(location.pathname);
  const sessionGeneration = useRef(0);
  const go = useNavigate();
  const navigationType = useNavigationType();
  const requested = matchAppRoute(location.pathname);
  const [session, setSession] = useState<{ user: SessionUser | null } | null>(
    null,
  );
  const [data, setData] = useState<Workspace | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [modal, setModal] = useState<ModalState | null>(null);
  const [previewVisit, setPreviewVisit] = useState<Visit>();
  const [menu, setMenu] = useState(false);
  async function refresh() {
    const generation = sessionGeneration.current;
    const result = await api<Workspace>("/workspace");
    if (generation === sessionGeneration.current) setData(result);
    return result;
  }
  async function load() {
    const generation = ++sessionGeneration.current;
    setError("");
    try {
      const result = await api<{ user: SessionUser | null }>("/session");
      if (generation !== sessionGeneration.current) return;
      if (result.user && result.user.role !== "technician") await refresh();
      else setData(null);
      if (generation === sessionGeneration.current) setSession(result);
    } catch (err) {
      if (generation === sessionGeneration.current) setError(errorText(err));
    }
  }
  useEffect(() => {
    async function start() {
      if (hasEmailCallback) {
        let failure = "";
        try { await finishEmail(); }
        catch (err) { failure = errorText(err); }
        await load();
        if (failure) {
          void go(signInPath, { replace: true, state: { returnTo: undefined } });
          setError(failure);
        }
        return;
      }
      if (!hasOAuthCallback) {
        await load();
        return;
      }
      const returnTo = takeSignInReturn();
      let failure = "";
      try { await finishGoogle(); }
      catch (err) { failure = errorText(err); }
      void go(signInPath, { replace: true, state: { returnTo } });
      await load();
      if (failure) setError(failure);
    }
    void start();
    const onSessionEnded = () => {
      sessionGeneration.current++;
      clearVisitDrafts();
      setData(null);
      setModal(null);
      setPreviewVisit(undefined);
      setSession({ user: null });
      setError("Your session ended. Sign in again to continue.");
    };
    window.addEventListener("fieldvisit:session-ended", onSessionEnded);
    return () => {
      window.removeEventListener("fieldvisit:session-ended", onSessionEnded);
    };
  }, []);
  useEffect(() => {
    const userId = session?.user?.id;
    if (!userId) return;
    let syncing = false;
    const sendEvidence = (item: OfflineEvidence) =>
      api<void>(evidenceUploadPath(item.visitId, item.kind, item.source, item.id), "POST", item.blob);
    const sync = () => {
      if (syncing) return;
      syncing = true;
      let evidenceSent = 0;
      let evidenceFailed = 0;
      const syncEvidence = async (visitId?: number) => {
        const result = await flushEvidence(userId, sendEvidence, visitId);
        evidenceSent += result.sent;
        evidenceFailed += result.failed;
        return result;
      };
      void flushVisitActions(userId, async (item) => {
        if (item.action === "submit") {
          const evidence = await syncEvidence(item.visitId);
          if (evidence.pending) throw new Error("Synchronize the visit evidence before submitting.");
        }
        return api<{ version?: number }>(`/assignments/${item.visitId}`, "PATCH", item.body);
      }).then(async (actions) => {
        await syncEvidence();
        if (actions.sent || evidenceSent || (evidenceFailed && navigator.onLine)) {
          window.dispatchEvent(new Event(visitSyncEvent));
          if ((actions.sent || evidenceSent) && session.user?.role !== "technician") void refresh().catch(() => {});
        }
      }).catch(() => {}).finally(() => { syncing = false; });
    };
    sync();
    window.addEventListener("online", sync);
    window.addEventListener(retryEvidenceSyncEvent, sync);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener(retryEvidenceSyncEvent, sync);
    };
  }, [session?.user?.id]);
  useEffect(() => {
    activePath.current = location.pathname;
    setModal(null);
    setMenu(false);
    if (navigationType === "PUSH" && (requested.kind === "customer" || (requested.kind === "page" && requested.page !== "settings")))
      window.scrollTo(0, 0);
  }, [location.pathname]);
  useEffect(() => {
    const title = requested.kind === "page" ? pageLabels[requested.page]
      : requested.kind === "customer" ? "Customer details"
      : requested.kind === "visit" ? "Visit details"
      : requested.kind === "sign-in" ? "Sign in"
      : requested.kind === "missing" ? "Page not found" : "";
    document.title = title ? title + " | FieldVisit" : "FieldVisit";
  }, [location.pathname]);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(""), message.startsWith("Saved with warning:") ? 9000 : 3000);
    return () => clearTimeout(timer);
  }, [message]);
  function navigate(target: Page, options: Filters = {}) {
    void go(target === "visits" ? visitsLocation(pagePaths.visits, options) : pagePaths[target]);
  }
  async function logout(everywhere = false) {
    await api(everywhere ? "/auth/logout-everywhere" : "/auth/logout", "POST");
    sessionGeneration.current++;
    clearVisitDrafts();
    setData(null);
    setSession({ user: null });
    setPreviewVisit(undefined);
    void go(signInPath, { replace: true });
    await load();
  }
  function onVisit(v?: Visit) {
    if (!v) return;
    setPreviewVisit(v);
    void go(visitPath(v.id), { state: { visitFrom: location.pathname + location.search } });
  }
  function closeVisit() {
    if (visitFrom) void go(-1);
    else void go({ pathname: pagePaths.visits, search: location.search }, { replace: true });
  }
  function open(kind: EntityFormKind, record?: Editable) {
    setModal({ kind, record });
  }
  function onNew(prefill?: string) {
    setModal({
      kind: "newVisit",
      prefill: typeof prefill === "string" ? prefill : undefined,
    });
  }
  async function save(
    path: string,
    body: Record<string, unknown>,
    method = "POST",
    keepVisitId?: number,
    close = true,
    onSaved?: (id: number, snapshot?: Workspace) => void,
  ) {
    const generation = sessionGeneration.current;
    const result = await api<{ invitation?: string; id?: number; ids?: number[]; warnings?: string[] }>(
      path,
      method,
      body,
    );
    if (generation !== sessionGeneration.current) return;
    if (activePath.current === location.pathname) {
      if (result.invitation) setModal({ kind: "invitation", link: result.invitation });
      else if (close) {
        setModal(null);
        if (keepVisitId && result.id && result.id !== keepVisitId)
          void go(visitPath(result.id), { replace: true, state: location.state });
      }
    }
    setMessage(result.warnings?.length ? `Saved with warning: ${result.warnings.join(" ")}` : "Changes saved.");
    let snapshot: Workspace | undefined;
    try {
      if (session?.user?.role === "technician")
        setSession(await api<{ user: SessionUser | null }>("/session"));
      else snapshot = await refresh();
    } catch (err) {
      setError(errorText(err));
    }
    const id = result.id ?? result.ids?.[0];
    if (generation === sessionGeneration.current && id !== undefined) onSaved?.(id, snapshot);
  }
  if (!session)
    return (
      <div className="loading">
        <Brand />
        {error ? (
          <>
            <p role="alert">{error}</p>
            <ActionButton icon={RefreshCw} onClick={load}>
              Try again
            </ActionButton>
          </>
        ) : (
          <p>Loading workspace…</p>
        )}
      </div>
    );
  const previousHash = requested.kind === "home" && legacyPath(location.hash);
  if (previousHash)
    return <Navigate replace to={{ pathname: previousHash, search: location.search }} />;
  if (requested.kind === "redirect")
    return <Navigate replace to={{ pathname: requested.to, search: location.search }} />;
  const next = internalLocation(location.state?.returnTo);
  if (getInvitation() || emailAction || !session.user) {
    if (requested.kind !== "sign-in")
      return <Navigate replace to={signInPath} state={{
        returnTo: requested.kind === "home" ? undefined : location.pathname + location.search,
      }} />;
    return <SignIn error={error} onDismiss={load} returnTo={next && next.pathname + next.search} />;
  }
  const user = data?.user ?? session.user;
  if (requested.kind === "home" || requested.kind === "sign-in")
    return <Navigate replace to={(requested.kind === "sign-in" && next) || homePath(user)} />;
  if (requested.kind === "missing")
    return <RouteMessage title="Page not found" description="Check the address or return to your workspace." home={homePath(user)} />;
  if (requested.kind === "page" && requested.page === "settings" && !requested.setting)
    return <Navigate replace to={settingPaths[firstSetting(user)]} />;
  const requestedPage = requested.kind === "visit" ? "visits" : requested.kind === "customer" ? "customers" : requested.page;
  const setting = requested.kind === "page" ? requested.setting : undefined;
  const allowed = user.role === "technician"
    ? requestedPage === "my-visits" || setting === "account"
    : canOpenPage(user, requestedPage) && (!setting || canOpenSetting(user, setting));
  if (!allowed)
    return <RouteMessage title="Access restricted" description="Your role does not have access to this page." home={homePath(user)} />;
  if (user.role === "technician")
    return (
      <>
        {requestedPage === "settings" ? (
          <div className="assignment-shell">
            <header className="topbar"><Brand /><div><Link className="settings-return" to={pagePaths["my-visits"]}>Back to my visits</Link></div></header>
            <main className="page settings-content">
              <Header title="My account" description="Manage your profile and sign-in security." />
              {error && <p className="form-error" role="alert">{error}</p>}
              <AccountSettings user={user} save={save} logoutEverywhere={() => logout(true)} />
            </main>
          </div>
        ) : <Assignments user={user} logout={logout} />}
        {message && <div className="toast" role="status">{message}</div>}
      </>
    );
  if (!data || data.user.id !== user.id || data.user.org_id !== user.org_id) return null;
  const visitFrom = requested.kind === "visit" ? internalLocation(location.state?.visitFrom) : undefined;
  const background = visitFrom && matchAppRoute(visitFrom.pathname);
  const customerRoute = requested.kind === "customer" ? requested
    : background?.kind === "customer" && canOpenPage(user, "customers") ? background : undefined;
  const page = customerRoute ? "customers"
    : background?.kind === "page" && canOpenPage(user, background.page) ? background.page : requestedPage;
  const filters = readVisitFilters(visitFrom?.search ?? location.search);
  const canSchedule = hasSection(data.user, "visits", "add")
    && (["customers", "employees", "workflows"] as const).every((section) => hasSection(data.user, section))
    ? onNew : undefined;
  const canViewVisits = hasSection(data.user, "visits");
  const id = requested.kind === "visit" ? requested.id : undefined;
  const storedVisit = data.visits.find((visit) => visit.id === id);
  const openedVisit = visitFrom && previewVisit?.id === id ? previewVisit : undefined;
  const selectedVisit = openedVisit && (!storedVisit || openedVisit.version > storedVisit.version)
    ? openedVisit
    : storedVisit;
  return (
    <div className="app-shell">
      {menu && (
        <button
          className="scrim"
          aria-label="Close navigation"
          onClick={() => setMenu(false)}
        />
      )}
      <aside className={"sidebar " + (menu ? "sidebar-open" : "")}>
        <Brand />
        <div className="workspace">
          <span className="workspace-icon">
            <Building2 size={17} />
          </span>
          <span>
            <strong>{data.user.organization}</strong>
            <small>{"Company workspace"}</small>
          </span>
        </div>
        <nav aria-label="Main navigation">
          {navigation
            .filter(
              ([label]) => label !== "Platform" || data.user.platform_admin,
            )
            .map(([label, items]) => [label, items.filter(([id]) => canOpenPage(data.user, id))] as const)
            .filter(([, items]) => items.length > 0)
            .map(([label, items]) => (
              <div className="nav-group" key={label}>
                <p>{label}</p>
                {items.map(([id, name, Icon]) => (
                  <Link
                    key={id}
                    to={pagePaths[id]}
                    className={page === id ? "nav-active" : ""}
                    aria-current={page === id ? "page" : undefined}
                    onClick={() => setMenu(false)}
                  >
                    <Icon size={18} />
                    {name}
                  </Link>
                ))}
              </div>
            ))}
        </nav>
        <div className="sidebar-user">
          <span className="avatar sidebar-avatar">
            {initials(data.user.name)}
          </span>
          <span>
            <strong>{data.user.name}</strong>
            <small>
              {
                {
                  owner: "Workspace owner",
                  manager: "Operations manager",
                  viewer: "Reporting user",
                  technician: "Field employee",
                }[data.user.role]
              }
            </small>
          </span>
          <button
            className="icon-button"
            onClick={() =>
              void logout().catch((err) => setError(errorText(err)))
            }
            aria-label="Sign out"
            title="Sign out"
          >
            <LogOut size={18} />
          </button>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div>
            <button
              className="icon-button menu-toggle"
              aria-label="Open navigation"
              title="Open navigation"
              onClick={() => setMenu(true)}
            >
              <Menu size={21} />
            </button>
            <span className="breadcrumb-root">Workspace</span>
            <ChevronRight size={14} />
            <strong>{pageLabels[page]}</strong>
          </div>
          <div>
            <ProductTour user={data.user} />
            {hasSection(data.user, "notifications") && <Notifications key={data.user.id} user={data.user} />}
            <Link className="top-profile" to={settingPaths.account} aria-label="My account" title="My account">
              <span className="avatar tiny tone-0">{initials(data.user.name)}</span>
            </Link>
          </div>
        </header>
        <main className="page">
          {error && (
            <p className="form-error" role="alert">
              {error}{" "}
              <ActionButton icon={RefreshCw} className="link-button" onClick={load}>
                Refresh
              </ActionButton>
            </p>
          )}
          {page === "platform" && <PlatformAdmin />}
          {requested.kind === "visit" && !selectedVisit && (
            <p className="form-error" role="alert">This visit couldn’t be found in your workspace.</p>
          )}
          {page === "overview" && (
            <Dashboard
              data={data}
              onNew={canSchedule}
              onVisit={onVisit}
              open={open}
              overview={(status) =>
                navigate("visits", { status, date: currentDay(data.user) })
              }
              navigate={navigate}
            />
          )}
          {page === "visits" && (
            <Visits
              data={data}
              onVisit={onVisit}
              onNew={canSchedule}
              filters={filters}
              setFilters={(nextFilters, replace) => {
                void go(visitsLocation(pagePaths.visits, nextFilters), { replace });
              }}
            />
          )}
          {page === "my-visits" && (data.user.employee_id !== null ? (
            <Assignments user={data.user} />
          ) : (
            <p>Link your sign-in from Employees → Add employee to work on your own visits.</p>
          ))}
          {page === "calendar" && (
            <Calendar data={data} onVisit={onVisit} onNew={canSchedule} />
          )}
          {customerRoute && <CustomerDetail key={customerRoute.id} id={customerRoute.id}
            search={visitFrom?.search ?? location.search} data={data} open={open} onVisit={onVisit}
            scheduleLocation={canSchedule ? (locationId) => setModal({ kind: "newVisit", locationId }) : undefined} />}
          {!customerRoute && page in entityPages && (
            <Directory
              key={page}
              kind={page as keyof typeof entityPages}
              data={data}
              open={open}
              refresh={refresh}
              save={save}
            />
          )}
          {page === "followups" && (
            <Followups data={data} open={open} save={save} onVisit={onVisit}
              onSchedule={canSchedule ? (followup, visit) => setModal({
                kind: "newVisit", locationId: visit.location_id, returnFrom: visit, followupId: followup.id,
                prefill: followup.due >= currentDay(data.user) ? followup.due : undefined,
                returnInstructions: followup.action,
              }) : undefined} />
          )}
          {page === "reports" && <Reports data={data} onVisit={onVisit} />}
          {page === "settings" && setting && (
            <WorkspaceSettings
              section={setting}
              data={data}
              open={open}
              save={save}
              logoutEverywhere={() => logout(true)}
            />
          )}
        </main>
      </div>
      {modal?.kind === "newVisit" && canSchedule && (
        <VisitForm
          data={data}
          close={() => setModal(null)}
          save={save}
          prefill={modal.prefill}
          initialLocationId={modal.locationId}
          returnFrom={modal.returnFrom}
          returnInstructions={modal.returnInstructions}
          followupId={modal.followupId}
        />
      )}
      {!modal && requested.kind === "visit" && selectedVisit && canViewVisits && (
        <VisitDetail
          key={selectedVisit.id + ":" + selectedVisit.version}
          visit={selectedVisit}
          data={data}
          close={closeVisit}
          save={save}
          onRelatedVisit={onVisit}
          scheduleReturn={canSchedule ? (visit, request) => {
            const followupId = request && data.followups.find((followup) => followup.visit_id === visit.id && followup.action === request.action && followup.due === request.due)?.id;
            setModal({
              kind: "newVisit", locationId: visit.location_id, returnFrom: visit, followupId,
              prefill: request && request.due > currentDay(data.user) ? request.due : undefined,
              returnInstructions: request?.action,
            });
          } : undefined}
          openFollowup={(request) => open("followups", {
            visit_id: selectedVisit.id, followup_action: request?.action, followup_due: request?.due,
          })}
        />
      )}
      {modal?.kind === "invitation" && (
        <Modal title="Share invitation" close={() => setModal(null)}>
          <div className="form-stack">
            <p className="muted">Share this one-time link with your team member. It expires in 7 days.</p>
            <Field label="Invitation link" readOnly value={modal.link} onFocus={(e) => e.currentTarget.select()} />
            <div className="form-actions">
              <ActionButton icon={Copy} className="primary"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(modal.link);
                    setMessage("Invitation link copied.");
                  } catch {
                    setMessage("Select the link to copy it.");
                  }
                }}
              >
                Copy link
              </ActionButton>
            </div>
          </div>
        </Modal>
      )}
      {modal?.kind === "locations" && <LocationForm key={modal.record?.id ?? modal.record?.customer_id} data={data}
        record={modal.record ?? {}} close={() => setModal(null)} inlineSave={save} save={(body) => {
          if (modal.record?.id) return save(`/locations/${modal.record.id}`, body, "PATCH");
          return save("/locations", body, "POST", undefined, true, () => {
            if (requested.kind === "page" && page === "customers" && activePath.current === location.pathname) {
              void go({ pathname: customerPath(Number(body.customer_id)), search: location.search });
            }
          });
        }} />}
      {modal &&
        modal.kind !== "locations" &&
        modal.kind !== "newVisit" &&
        modal.kind !== "invitation" && (
          <EntityForm
            key={modal.kind}
            kind={modal.kind}
            data={data}
            record={modal.record}
            close={() => setModal(null)}
            save={save}
          />
        )}
      {message && (
        <div className="toast" role="status">
          {message}
        </div>
      )}
    </div>
  );
}

function RouteMessage({ title, description, home }: { title: string; description: string; home: string }) {
  return (
    <main className="page route-message">
      <Brand />
      <Header title={title} description={description} />
      <Link className="primary" to={home} replace>Return to workspace</Link>
    </main>
  );
}
