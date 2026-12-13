import { useState } from "react";
import { Link } from "react-router";
import { KeyRound, Link2, LogOut, MailX, Pencil, Plus, Save as SaveIcon, Shield, ShieldCheck, ShieldOff, Users } from "lucide-react";
import type {
  SessionUser,
  TeamAccount,
  Workspace,
} from "@fieldvisit/contracts";
import { canAddBranch, DirectoryShortcutForm, Field, Form, Modal, Pick, type Save } from "../../forms";
import { authConfigured, requestPasswordReset } from "../../auth";
import { Badge, Empty } from "../../dashboard";
import { availableBranches, errorText, formatTime, initials } from "../../lib";
import { ActionButton, ClearFilters, SearchBox, IconAction } from "../../components/layout";
import { Pagination, RowNumber, RowNumberHeading, rowNumber, useLocalPage } from "../../components/pagination";
import { settingPaths } from "../../app/navigation";

export const roleLabels = {
  owner: "Workspace owner",
  manager: "Operations manager",
  viewer: "Reporting user",
  technician: "Field employee",
};
const actionLabels = {
  edit: "Edit access",
  disable: "Disable access",
  enable: "Restore access",
  cancel: "Cancel invitation",
};
const actionIcons = { edit: Pencil, disable: ShieldOff, enable: ShieldCheck, cancel: MailX };

const roleDescriptions = {
  owner: "Manages workspace settings and team access across branches.",
  manager: "Schedules and reviews visits, manages customer sites, and tracks follow-ups for their branch.",
  viewer: "Views branch visits and exports reports.",
  technician: "Works on assigned visits, records location and evidence, and submits visits for review.",
};

const statuses: TeamAccount["status"][] = ["Active", "Invited", "Expired", "Cancelled", "Disabled"];

export function TeamAccess({ data, save, invite }: { data: Workspace; save: Save; invite: () => void }) {
  const [query, setQuery] = useState("");
  const [role, setRole] = useState("");
  const [status, setStatus] = useState("");
  const branches = new Map(data.branches.map((branch) => [branch.id, branch.name]));
  const branchName = (member: TeamAccount) => member.branch_id === null ? "All branches" : branches.get(member.branch_id) ?? "Assigned branch";
  const search = query.trim().toLowerCase();
  const filtered = data.users.filter((member) =>
    (!role || member.role === role) &&
    (!status || member.status === status) &&
    [member.name, member.email, branchName(member)].some((value) => value.toLowerCase().includes(search)),
  );
  const page = useLocalPage(filtered, JSON.stringify([search, role, status]));
  const [change, setChange] = useState<{
    member: TeamAccount;
    action: keyof typeof actionLabels;
  } | null>(null);
  const [editBranch, setEditBranch] = useState("");
  const [addingBranch, setAddingBranch] = useState(false);
  const [renewing, setRenewing] = useState<number | null>(null);
  const [error, setError] = useState("");
  async function renew(member: TeamAccount) {
    setRenewing(member.id);
    setError("");
    try {
      await save("/users/" + member.id + "/invitation", {});
    } catch (err) {
      setError(errorText(err));
    } finally {
      setRenewing(null);
    }
  }
  function memberAction(member: TeamAccount, action: keyof typeof actionLabels) {
    return <IconAction icon={actionIcons[action]} label={`${actionLabels[action]} for ${member.name}`}
      danger={action === "disable" || action === "cancel"} onClick={() => {
        setEditBranch(String(member.branch_id ?? ""));
        setChange({ member, action });
      }} />;
  }
  return (
    <>
      <section className="panel settings-panel">
        <div className="section-head">
          <div>
            <h2>Team access</h2>
            <p>Find members, review their branch access, and manage sign-in invitations.</p>
          </div>
          <button className="primary" onClick={invite}><Plus size={16} /> Invite team member</button>
        </div>
        <details className="team-role-guide">
          <summary>
            <span className="team-role-guide-label">
              <strong>Role guide</strong>
              <small>Standard responsibilities; actual access follows your workspace permissions.</small>
            </span>
            <span className="team-role-guide-count">4 roles</span>
          </summary>
          <dl className="team-role-guide-roles">
            {Object.entries(roleDescriptions).map(([role, description]) => (
              <div key={role}>
                <dt>{roleLabels[role as keyof typeof roleLabels]}</dt>
                <dd>{description}</dd>
              </div>
            ))}
          </dl>
          <div className="team-role-guide-link"><Link to={settingPaths.permissions}>Edit role permissions</Link></div>
        </details>
        {error && (
          <p className="form-error settings-error" role="alert">
            {error}
          </p>
        )}
        <div className="filters settings-filters">
          <SearchBox value={query} onChange={setQuery} placeholder="Search name, email, or branch" />
          <Pick label="Role" aria-label="Role" first="All roles" options={Object.entries(roleLabels)} value={role} onChange={(event) => setRole(event.target.value)} />
          <Pick label="Status" aria-label="Status" first="All statuses" options={statuses} value={status} onChange={(event) => setStatus(event.target.value)} />
          <ClearFilters active={Boolean(query || role || status || page.controls.page > 1)} onClear={() => {
            setQuery(""); setRole(""); setStatus(""); page.controls.change(1);
          }} />
          <span className="result-count">{filtered.length} of {data.users.length} accounts</span>
        </div>
        {page.items.length ? (
          <div className="table-scroll">
            <table className="settings-table" role="table" aria-label="Team accounts">
              <thead>
                <tr>
                  <RowNumberHeading />
                  <th>Name</th>
                  <th>Role</th>
                  <th>Branch</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody role="rowgroup">
                {page.items.map((member, index) => (
                  <tr key={member.id} role="row">
                    <RowNumber value={rowNumber(index, page.controls)} />
                    <td role="cell">
                      <strong>{member.name}</strong>
                      <span className="cell-sub">{member.email}</span>
                    </td>
                    <td role="cell" data-label="Role">{roleLabels[member.role]}</td>
                    <td role="cell" data-label="Branch">{branchName(member)}</td>
                    <td role="cell" data-label="Status"><Badge>{member.status}</Badge>
                      {member.invitation_last_action && member.invitation_last_at && <span className="cell-sub">
                        {member.invitation_last_action} · {formatTime(member.invitation_last_at, data.user, { dateStyle: "medium", timeStyle: "short" })}
                      </span>}
                    </td>
                    <td role="cell" className="table-actions">
                      {member.role !== "owner" && (
                        <div className="row-actions">
                          {member.role !== "technician" && memberAction(member, "edit")}
                          {member.pending ? (
                            <>
                              <IconAction
                                icon={Link2}
                                label={`${renewing === member.id ? "Generating invitation link" : "Generate new invitation link"} for ${member.name}`}
                                busy={renewing === member.id}
                                disabled={renewing !== null}
                                onClick={() => void renew(member)}
                              />
                              {member.status !== "Cancelled" && memberAction(member, "cancel")}
                            </>
                          ) : memberAction(member, member.status === "Disabled" ? "enable" : "disable")}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty icon={Users} text={data.users.length ? "No accounts match these filters." : "No team accounts are available."} />}
        <Pagination {...page.controls} label="Team access" />
      </section>
      {change && (
        <Modal
          title={actionLabels[change.action]}
          close={() => setChange(null)}
        >
          <p className="modal-notice">
            <strong>{change.member.name}</strong><span className="cell-sub">{change.member.email}</span>
          </p>
          <Form
            buttonIcon={change.action === "edit" ? SaveIcon : actionIcons[change.action]}
            button={
              change.action === "edit"
                ? "Save changes"
                : actionLabels[change.action]
            }
            close={() => setChange(null)}
            onSave={async (body) => {
              await save(
                "/users/" + change.member.id,
                { ...body, action: change.action },
                "PATCH",
                undefined,
                false,
              );
              setChange(null);
            }}
          >
            {change.action === "edit" ? (
              <>
                <Pick
                  label="Role"
                  name="role"
                  options={[
                    ["manager", roleLabels.manager],
                    ["viewer", roleLabels.viewer],
                  ]}
                  defaultValue={change.member.role}
                />
                <Pick
                  label="Branch"
                  name="branch_id"
                  options={availableBranches(data).map((branch) => [
                    branch.id,
                    branch.name,
                  ])}
                  first="Select a branch"
                  value={editBranch}
                  onChange={(event) => setEditBranch(event.target.value)}
                  add={canAddBranch(data) ? { label: "Add branch", onClick: () => setAddingBranch(true) } : undefined}
                  required
                />
              </>
            ) : (
              <p className="muted wide">
                {
                  {
                    cancel:
                      "The link will stop working. You can generate a new one from Team access.",
                    disable:
                      "This signs the member out everywhere and blocks them from signing in.",
                    enable:
                      "This lets the member sign in again with their registered email.",
                  }[change.action]
                }
              </p>
            )}
        </Form>
        </Modal>
      )}
      {addingBranch && <DirectoryShortcutForm data={data} save={save} close={() => setAddingBranch(false)}
        shortcut={{ kind: "branches", select: (id) => setEditBranch(String(id)) }} />}
    </>
  );
}

export function AccountSettings({
  user,
  branch,
  save,
  logoutEverywhere,
}: {
  user: SessionUser;
  branch?: string;
  save: Save;
  logoutEverywhere: () => Promise<void>;
}) {
  const [confirmation, setConfirmation] = useState<"reset" | "sessions" | null>(null);
  const [notice, setNotice] = useState("");
  return (
    <>
      <section className="panel settings-panel">
        <div className="section-head">
          <div>
            <h2>My profile</h2>
            <p>Update the name shown on your FieldVisit account.</p>
          </div>
        </div>
        <div className="settings-identity">
          <span className="avatar tone-0" aria-hidden="true">{initials(user.name)}</span>
          <div><strong>{user.name}</strong><span className="cell-sub">{roleLabels[user.role]}</span></div>
        </div>
        <Form key={user.name} button="Save profile" buttonIcon={SaveIcon}
          onSave={(body) => save("/auth/profile", body, "PATCH", undefined, false)}
        >
          <Field label="Full name" name="name" defaultValue={user.name} autoComplete="name" maxLength={150} placeholder="e.g. Priya Sharma" required />
          <Field label="Sign-in email" aria-label="Sign-in email" type="email" value={user.email} readOnly hint="Use this email when signing in or recovering your account." />
        </Form>
        <dl className="settings-facts">
          <div><dt>Workspace</dt><dd>{user.organization}</dd></div>
          <div><dt>Branch access</dt><dd>{user.branch_id === null ? "All branches" : branch ?? "Assigned branch"}</dd></div>
        </dl>
      </section>
      <section className="panel settings-panel">
        <div className="section-head">
          <div>
            <h2>Sign-in and security</h2>
            <p>Manage access to FieldVisit on your devices.</p>
          </div>
          <Shield size={20} className="muted" aria-hidden="true" />
        </div>
        {authConfigured && (
          <div className="settings-action">
            <KeyRound size={19} aria-hidden="true" />
            <div><h3>Email password</h3><p>Request a recovery link if you sign in with an email and password.</p></div>
            <ActionButton icon={KeyRound} onClick={() => { setNotice(""); setConfirmation("reset"); }}>Send reset link</ActionButton>
          </div>
        )}
        {notice && <p className="settings-notice" role="status">{notice}</p>}
        <div className="settings-action">
          <LogOut size={19} aria-hidden="true" />
          <div><h3>FieldVisit sessions</h3><p>End all of your FieldVisit sessions, including this one.</p></div>
          <ActionButton icon={LogOut} onClick={() => setConfirmation("sessions")}>Sign out everywhere</ActionButton>
        </div>
      </section>
      {confirmation && (
        <Modal title={confirmation === "reset" ? "Send password reset link" : "Sign out everywhere"} close={() => setConfirmation(null)}>
          <Form grid={false} close={() => setConfirmation(null)}
            buttonIcon={confirmation === "reset" ? KeyRound : LogOut}
            button={confirmation === "reset" ? "Send reset link" : "Sign out everywhere"}
            onSave={async () => {
              if (confirmation === "reset") {
                await requestPasswordReset(user.email);
                setNotice("Check your email for a password reset link.");
              } else {
                await logoutEverywhere();
              }
              setConfirmation(null);
            }}
          >
            <p>{confirmation === "reset"
              ? <>Send a password recovery link to <strong>{user.email}</strong>.</>
              : "You’ll need to sign in again on each browser or device you use."}</p>
          </Form>
        </Modal>
      )}
    </>
  );
}
