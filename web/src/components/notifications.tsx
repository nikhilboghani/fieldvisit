import { useCallback, useEffect, useState } from "react";
import { Bell, CheckCheck } from "lucide-react";
import { ActionButton } from "./layout";
import { hasSection } from "@fieldvisit/contracts/permissions";
import type { InboxPage, SessionUser } from "@fieldvisit/contracts";
import { Modal } from "../forms";
import { api, errorText, formatTime } from "../lib";
import { Pagination } from "./pagination";

export function Notifications({ user }: { user: SessionUser }) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [inbox, setInbox] = useState<InboxPage>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api<InboxPage>(`/notifications?page=${page}`), [page]);

  useEffect(() => {
    let active = true;
    const refresh = () => void load().then(
      (data) => { if (active) { setInbox(data); setError(""); } },
      (err) => { if (active) setError(errorText(err)); },
    );
    refresh();
    const timer = window.setInterval(refresh, 45_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [load, open]);

  async function markRead() {
    const through = inbox?.items[0]?.id;
    if (!through) return;
    setBusy(true);
    try {
      await api("/notifications/read", "PATCH", { through });
      setInbox(await load());
      setError("");
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  const unread = inbox?.unread ?? 0;
  return (
    <>
      <button type="button" className="icon-button inbox-button" aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`}
        title="Notifications"
        onClick={() => { setPage(1); setOpen(true); }}>
        <Bell size={19} />{unread > 0 && <span aria-hidden="true">{unread > 99 ? "99+" : unread}</span>}
      </button>
      {open && (
        <Modal title="Notifications" close={() => setOpen(false)}>
          {error && <p className="form-error" role="alert">{error}</p>}
          {!inbox && !error && <p role="status">Loading notifications…</p>}
          {inbox?.items.length === 0 && <p>No notifications yet.</p>}
          {inbox?.page === 1 && unread > 0 && hasSection(user, "notifications", "markRead") && <ActionButton icon={CheckCheck} disabled={busy} onClick={() => void markRead()}>Mark all as read</ActionButton>}
          {inbox?.items.map((item) => (
            <div key={item.id} className="history-row">
              <strong>{item.message}{!item.read_at && " · Unread"}</strong>
              <span>Visit #{item.visit_id} · {formatTime(item.created_at, user, { dateStyle: "medium", timeStyle: "short" })}</span>
            </div>
          ))}
          {inbox && <Pagination page={inbox.page} pageSize={inbox.pageSize} total={inbox.total} change={setPage} label="Notifications" />}
        </Modal>
      )}
    </>
  );
}
