import { useEffect, useState } from "react";
import {
  Building2,
  ChevronDown,
  ChevronRight,
  LogOut,
  Menu,
} from "lucide-react";
import type { SessionUser, Visit, Workspace } from "@fieldvisit/contracts";
import { emailAction, finishGoogle, getInvitation } from "../auth";
import { Brand } from "../components/layout";
import { Dashboard } from "../dashboard";
import { SignIn } from "../features/auth/sign-in";
import { PlatformAdmin } from "../features/platform/platform-admin";
import { Directory, entityPages } from "../features/directory/directory";
import { Calendar, Visits } from "../features/visits/pages";
import {
  Followups,
  Reports,
  WorkspaceSettings,
} from "../features/workspace/pages";
import {
  EntityForm,
  Modal,
  VisitDetail,
  VisitForm,
  type Editable,
  type EntityFormKind,
} from "../forms";
import { api, currentDay, errorText, initials } from "../lib";
import {
  navigation,
  pageLabels,
  route,
  type Filters,
  type ModalState,
  type Page,
} from "./navigation";
import "../styles.css";

export function App() {
  const [session, setSession] = useState<{ user: SessionUser | null } | null>(
    null,
  );
  const [data, setData] = useState<Workspace | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [page, setPage] = useState(route);
  const [modal, setModal] = useState<ModalState | null>(null);
  const [menu, setMenu] = useState(false);
  const [filters, setFilters] = useState<Filters>({});
  async function refresh() {
    const result = await api<Workspace>("/workspace");
    setData(result);
    return result;
  }
  async function load() {
    setError("");
    try {
      const result = await api<{ user: SessionUser | null }>("/session");
      if (result.user) await refresh();
      else setData(null);
      setSession(result);
    } catch (err) {
      setError(errorText(err));
    }
  }
  useEffect(() => {
    finishGoogle()
      .then(load)
      .catch(async (err) => {
        await load();
        setError(errorText(err));
      });
    const onNavigation = () => {
      setPage(route());
      setModal(null);
      setMenu(false);
    };
    window.addEventListener("hashchange", onNavigation);
    const onSessionEnded = () => {
      setData(null);
      setModal(null);
      setSession({ user: null });
      setError("Your session ended. Sign in again to continue.");
    };
    window.addEventListener("fieldvisit:session-ended", onSessionEnded);
    return () => {
      window.removeEventListener("hashchange", onNavigation);
      window.removeEventListener("fieldvisit:session-ended", onSessionEnded);
    };
  }, []);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(""), 3000);
    return () => clearTimeout(timer);
  }, [message]);
  function navigate(target: Page, options: Filters = {}) {
    setFilters(options);
    setMenu(false);
    setPage(target);
    setModal(null);
    if (route() !== target || !location.hash) location.hash = target;
  }
  async function logout(everywhere = false) {
    await api(everywhere ? "/auth/logout-everywhere" : "/auth/logout", "POST");
    setData(null);
    setSession({ user: null });
    navigate("overview");
    await load();
  }
  function onVisit(v?: Visit) {
    if (v) setModal({ kind: "detail", id: v.id });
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
  ) {
    const result = await api<{ invitation?: string; id?: number }>(
      path,
      method,
      body,
    );
    if (result.invitation)
      setModal({ kind: "invitation", link: result.invitation });
    else if (close)
      setModal(
        keepVisitId ? { kind: "detail", id: result.id ?? keepVisitId } : null,
      );
    setMessage("Changes saved.");
    try {
      await refresh();
    } catch (err) {
      setError(errorText(err));
    }
  }
  if (!session)
    return (
      <div className="loading">
        <Brand />
        {error ? (
          <>
            <p role="alert">{error}</p>
            <button className="secondary" onClick={load}>
              Try again
            </button>
          </>
        ) : (
          <p>Loading workspace…</p>
        )}
      </div>
    );
  if (!data || getInvitation() || emailAction)
    return <SignIn error={error} onDismiss={load} />;
  const canSchedule = data.user.role === "viewer" ? undefined : onNew;
  const selectedVisit = data.visits.find(
    (v) => modal?.kind === "detail" && v.id === modal.id,
  );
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
            .map(([label, items]) => (
              <div className="nav-group" key={label}>
                <p>{label}</p>
                {items.map(([id, name, Icon]) => (
                  <button
                    key={id}
                    className={page === id ? "nav-active" : ""}
                    aria-current={page === id ? "page" : undefined}
                    onClick={() => navigate(id)}
                  >
                    <Icon size={18} />
                    {name}
                  </button>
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
              onClick={() => setMenu(true)}
            >
              <Menu size={21} />
            </button>
            <span className="breadcrumb-root">Workspace</span>
            <ChevronRight size={14} />
            <strong>{pageLabels[page]}</strong>
          </div>
          <button
            className="top-profile"
            onClick={() => navigate("settings")}
            aria-label="Workspace settings"
          >
            <span className="avatar tiny tone-0">
              {initials(data.user.name)}
            </span>
            <ChevronDown size={14} />
          </button>
        </header>
        <main className="page">
          {error && (
            <p className="form-error" role="alert">
              {error}{" "}
              <button className="link-button" onClick={load}>
                Refresh
              </button>
            </p>
          )}
          {page === "platform" &&
            (data.user.platform_admin ? (
              <PlatformAdmin />
            ) : (
              <p role="alert">Platform administrator access is required.</p>
            ))}
          {page === "overview" && (
            <Dashboard
              data={data}
              onNew={canSchedule}
              onVisit={onVisit}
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
              setFilters={setFilters}
            />
          )}
          {page === "calendar" && (
            <Calendar data={data} onVisit={onVisit} onNew={canSchedule} />
          )}
          {page in entityPages && (
            <Directory
              key={page}
              kind={page as keyof typeof entityPages}
              data={data}
              open={open}
              onVisit={onVisit}
            />
          )}
          {page === "followups" && (
            <Followups data={data} open={open} save={save} onVisit={onVisit} />
          )}
          {page === "reports" && <Reports data={data} onVisit={onVisit} />}
          {page === "settings" && (
            <WorkspaceSettings
              data={data}
              open={open}
              save={save}
              logoutEverywhere={() => logout(true)}
            />
          )}
        </main>
      </div>
      {modal?.kind === "newVisit" && (
        <VisitForm
          data={data}
          close={() => setModal(null)}
          save={save}
          prefill={modal.prefill}
        />
      )}
      {modal?.kind === "detail" && selectedVisit && (
        <VisitDetail
          key={selectedVisit.id + ":" + selectedVisit.version}
          visit={selectedVisit}
          data={data}
          close={() => setModal(null)}
          save={save}
          openFollowup={() => open("followups", { visit_id: selectedVisit.id })}
        />
      )}
      {modal?.kind === "invitation" && (
        <Modal title="Share invitation" close={() => setModal(null)}>
          <p>
            Share this one-time link with your team member. It expires in 7
            days.
          </p>
          <input
            className="invite-link"
            aria-label="Invitation link"
            readOnly
            value={modal.link}
            onFocus={(e) => e.currentTarget.select()}
          />
          <button
            className="primary"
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
          </button>
        </Modal>
      )}
      {modal &&
        modal.kind !== "newVisit" &&
        modal.kind !== "detail" &&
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
