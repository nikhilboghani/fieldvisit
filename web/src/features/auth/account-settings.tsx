import { useState } from "react";
import type {
  SessionUser,
  TeamAccount,
  Workspace,
} from "@fieldvisit/contracts";
import { Field, Form, Modal, Pick, type Save } from "../../forms";
import { errorText } from "../../lib";

const roleLabels = {
  owner: "Workspace owner",
  manager: "Operations manager",
  viewer: "Reporting user",
};
const actionLabels = {
  edit: "Edit access",
  disable: "Disable access",
  enable: "Restore access",
  cancel: "Cancel invitation",
};

export function TeamAccess({ data, save }: { data: Workspace; save: Save }) {
  const [change, setChange] = useState<{
    member: TeamAccount;
    action: keyof typeof actionLabels;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function renew(member: TeamAccount) {
    setBusy(true);
    setError("");
    try {
      await save("/users/" + member.id + "/invitation", {});
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Email</th>
              <th>Role</th>
              <th>Branch</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {data.users.map((member) => (
              <tr key={member.id}>
                <td>
                  <strong>{member.name}</strong>
                </td>
                <td>{member.email}</td>
                <td>{roleLabels[member.role]}</td>
                <td>
                  {data.branches.find(
                    (branch) => branch.id === member.branch_id,
                  )?.name || "All branches"}
                </td>
                <td>{member.status}</td>
                <td>
                  {member.role !== "owner" && (
                    <div className="row-actions">
                      <button
                        className="link-button"
                        onClick={() => setChange({ member, action: "edit" })}
                      >
                        Edit access
                      </button>
                      {member.pending ? (
                        <>
                          <button
                            className="link-button"
                            disabled={busy}
                            onClick={() => void renew(member)}
                          >
                            Generate new link
                          </button>
                          {member.status !== "Cancelled" && (
                            <button
                              className="link-button"
                              onClick={() =>
                                setChange({ member, action: "cancel" })
                              }
                            >
                              Cancel invitation
                            </button>
                          )}
                        </>
                      ) : (
                        <button
                          className="link-button"
                          onClick={() =>
                            setChange({
                              member,
                              action:
                                member.status === "Disabled"
                                  ? "enable"
                                  : "disable",
                            })
                          }
                        >
                          {member.status === "Disabled"
                            ? "Restore access"
                            : "Disable access"}
                        </button>
                      )}
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {change && (
        <Modal
          title={actionLabels[change.action]}
          close={() => setChange(null)}
        >
          <p>
            {change.member.name} ? {change.member.email}
          </p>
          <Form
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
                  options={data.branches.map((branch) => [
                    branch.id,
                    branch.name,
                  ])}
                  defaultValue={change.member.branch_id ?? ""}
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
    </>
  );
}

export function AccountSettings({
  user,
  save,
  logoutEverywhere,
}: {
  user: SessionUser;
  save: Save;
  logoutEverywhere: () => Promise<void>;
}) {
  const [showConfirmation, setShowConfirmation] = useState(false);
  return (
    <>
      <Form
        key={user.name}
        onSave={(body) =>
          save("/auth/profile", body, "PATCH", undefined, false)
        }
      >
        <Field
          label="Full name"
          name="name"
          defaultValue={user.name}
          maxLength={150}
          required
        />
        <Field label="Account email" type="email" value={user.email} readOnly />
      </Form>
      <div className="section-head">
        <div>
          <h2>Sessions</h2>
          <p>Sign out of FieldVisit on all browsers and devices.</p>
        </div>
        <button className="secondary" onClick={() => setShowConfirmation(true)}>
          Sign out everywhere
        </button>
      </div>
      {showConfirmation && (
        <Modal
          title="Sign out everywhere"
          close={() => setShowConfirmation(false)}
        >
          <Form
            grid={false}
            button="Sign out everywhere"
            close={() => setShowConfirmation(false)}
            onSave={async () => {
              await logoutEverywhere();
              setShowConfirmation(false);
            }}
          >
            <p>
              This ends your current session and all other FieldVisit sessions.
            </p>
          </Form>
        </Modal>
      )}
    </>
  );
}
