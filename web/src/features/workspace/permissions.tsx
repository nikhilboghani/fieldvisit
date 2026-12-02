import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { ArrowUpRight, LockKeyhole, RotateCcw, Save as SaveIcon } from "lucide-react";
import {
  configurableRoles, fields, normalizeActions, permissionLabels, requiredAction, resolvePermissions, sections,
  type FieldAction, type FieldKey, type PermissionPolicy, type SectionAction, type SectionKey,
} from "@fieldvisit/contracts/permissions";
import type { TeamAccount, Workspace } from "@fieldvisit/contracts";
import { Form, Pick, type Save } from "../../forms";
import { ActionButton, ClearFilters, SearchBox } from "../../components/layout";
import { roleLabels } from "../auth/account-settings";
import { settingPaths } from "../../app/navigation";

export function Permissions({ policies, members, save }: { policies: Workspace["accessPolicies"]; members: TeamAccount[]; save: Save }) {
  const [role, setRole] = useState<(typeof configurableRoles)[number] | "owner">("manager");
  const activeMembers = members.filter((member) => member.role === role && member.status === "Active").length;
  return (
    <div className="settings-content">
      <section className="panel settings-panel">
        <div className="section-head">
          <div>
            <h2>Roles and permissions</h2>
            <p>Set what each role can open and which sensitive fields its members can view or edit.</p>
          </div>
        </div>
        <div className="permissions-role">
          <Pick label="Role" aria-label="Role" value={role}
            options={["owner", ...configurableRoles].map((entry) => [entry, roleLabels[entry as keyof typeof roleLabels]])}
            onChange={(event) => setRole(event.target.value as typeof role)}
          />
          <div className="permissions-role-meta">
            <span>{activeMembers} active {activeMembers === 1 ? "member" : "members"}</span>
            <Link to={settingPaths.team}>Team access <ArrowUpRight size={14} aria-hidden="true" /></Link>
          </div>
        </div>
      </section>
      {role === "owner" && (
        <section className="panel settings-panel">
          <div className="section-head"><div><h2>Workspace owner</h2><p>Owners have full workspace access, including team administration and role policies.</p></div><LockKeyhole size={19} aria-hidden="true" /></div>
        </section>
      )}
      {configurableRoles.map((entry) => {
        const baseline = policies?.[entry] ?? resolvePermissions(entry);
        return <div key={entry} hidden={role !== entry}>
          <PolicyEditor role={entry} baseline={baseline} save={save} />
        </div>;
      })}
    </div>
  );
}

function PolicyEditor({ role, baseline, save }: {
  role: Exclude<keyof typeof roleLabels, "owner">;
  baseline: PermissionPolicy;
  save: Save;
}) {
  const revision = JSON.stringify(baseline);
  const [edit, setEdit] = useState({ revision, value: baseline });
  if (edit.revision !== revision) setEdit({ revision, value: baseline });
  const draft = edit.revision === revision ? edit.value : baseline;
  const setDraft = (value: PermissionPolicy) => setEdit({ revision, value });
  const [area, setArea] = useState<"sections" | "fields">("sections");
  const [query, setQuery] = useState("");
  const defaults = resolvePermissions(role);
  const sectionRows = (Object.keys(sections) as SectionKey[]).filter((key) => defaults.sections[key].length > 0);
  const fieldRows = (Object.keys(fields) as FieldKey[]).filter((key) => defaults.fields[key].length > 0);
  const fieldSection = (key: FieldKey) => role === "technician" ? "assignments" : fields[key].section;
  const enabledFieldActions = (key: FieldKey) => defaults.fields[key].filter((action) => draft.sections[fieldSection(key)].includes(action));
  const matches = fieldRows.filter((key) =>
    `${fields[key].label} ${sections[fieldSection(key)].label}`.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const changes = sectionRows.filter((key) => draft.sections[key].join() !== baseline.sections[key].join()).length
    + fieldRows.filter((key) => draft.fields[key].join() !== baseline.fields[key].join()).length;
  const sectionColumns = columns.filter((action) => sectionRows.some((key) => defaults.sections[key].includes(action)));
  const sectionOther = sectionRows.some((key) => extraActions(defaults.sections[key]).length > 0);
  const fieldColumns = columns.filter((action) => fieldRows.some((key) => defaults.fields[key].some((fieldAction) => fieldAction === action)));
  const sectionAll = sectionRows.map((key) => [defaults.sections[key], draft.sections[key]] as const);
  const fieldAll = matches.map((key) => [enabledFieldActions(key), draft.fields[key]] as const);
  return (
    <section className="panel settings-panel permission-editor">
      <Form grid={false} button="Save permissions" buttonIcon={SaveIcon}
        actionBar={{
          dirty: changes > 0,
          status: changes ? `${changes} unsaved ${changes === 1 ? "change" : "changes"}` : "No unsaved changes",
          discard: () => setDraft(baseline),
        }}
        onSave={() => save("/organization/permissions/" + role, {
        policy: draft,
        previous: baseline,
      }, "PATCH", undefined, false)}>
        <div className="permission-switch" role="group" aria-label="Permission category">
          <button type="button" aria-pressed={area === "sections"} onClick={() => setArea("sections")}>Section access</button>
          <button type="button" aria-pressed={area === "fields"} onClick={() => setArea("fields")}>Field access</button>
        </div>
        {area === "sections" ? <div className="permission-list">
          <p className="permission-hint">
            Actions require View and apply within the member’s branch or assigned visits.
            {defaults.sections.customers.includes("import") && " Import requires Add."}
            {defaults.sections.assignments.includes("delete") && " Photo removal requires Edit."}
          </p>
          <PermissionMatrix label="Section permissions" columns={sectionColumns} otherActions={sectionOther}
            all={sectionAll} onAll={(checked) => {
              const next = { ...draft.sections };
              for (const key of sectionRows) next[key] = checked ? defaults.sections[key] : [];
              setDraft({ ...draft, sections: next });
            }}>
            {sectionRows.map((key) => (
              <PermissionRow key={key} label={sections[key].label} columns={sectionColumns}
                supported={defaults.sections[key]} enabled={defaults.sections[key]} value={draft.sections[key]}
                otherActions={sectionOther}
                detail={key === "assignments" ? "Edit includes adding evidence. Delete removes unsubmitted photos." : undefined}
                onToggle={(action, checked) => setDraft({ ...draft, sections: {
                  ...draft.sections, [key]: toggleAction(defaults.sections[key], draft.sections[key], action, checked),
                } })}
                onAll={(checked) => setDraft({ ...draft, sections: { ...draft.sections, [key]: checked ? defaults.sections[key] : [] } })}
              />
            ))}
          </PermissionMatrix>
        </div> : <div className="permission-list">
          <p className="permission-hint">Add sets a field on new records. Edit changes it on existing records. Both require View and the corresponding section access. All applies to displayed fields.</p>
          <div className="permission-search" onKeyDown={(event) => {
            if (event.key === "Enter") event.preventDefault();
          }}>
            <SearchBox value={query} onChange={setQuery} placeholder="Find a field or section" />
            <ClearFilters active={Boolean(query)} onClear={() => setQuery("")} />
          </div>
          {!matches.length && <p className="permission-hint" role="status">No fields match your search.</p>}
          {matches.length > 0 && <PermissionMatrix label="Field permissions" allLabel="All displayed field permissions" columns={fieldColumns} all={fieldAll}
            onAll={(checked) => {
              const next = { ...draft.fields };
              for (const key of matches) {
                const enabled = enabledFieldActions(key);
                if (enabled.length) next[key] = checked ? normalizeActions(defaults.fields[key], [...draft.fields[key], ...enabled]) : [];
              }
              setDraft({ ...draft, fields: next });
            }}>
            {(Object.keys(sections) as SectionKey[]).filter((key) => matches.some((field) => fieldSection(field) === key)).map((key) => (
              <Fragment key={key}>
                <tr className="permission-field-group"><th scope="row" colSpan={2 + fieldColumns.length}>{sections[key].label}</th></tr>
                {matches.filter((field) => fieldSection(field) === key).map((field) => {
                  const enabled = enabledFieldActions(field);
                  return <PermissionRow<FieldAction> key={field} label={fields[field].label} columns={fieldColumns}
                    detail={enabled.length ? undefined : "Section view is off"}
                    supported={defaults.fields[field]} enabled={enabled} value={draft.fields[field]}
                    onToggle={(action, checked) => setDraft({ ...draft, fields: {
                      ...draft.fields, [field]: toggleAction(defaults.fields[field], draft.fields[field], action, checked),
                    } })}
                    onAll={(checked) => setDraft({ ...draft, fields: {
                      ...draft.fields, [field]: checked ? normalizeActions(defaults.fields[field], [...draft.fields[field], ...enabled]) : [],
                    } })}
                  />;
                })}
              </Fragment>
            ))}
          </PermissionMatrix>}
        </div>}
        <div className="permission-reset">
          <ActionButton icon={RotateCcw} className="link-button" onClick={() => setDraft(defaults)}>Restore role defaults</ActionButton>
        </div>
      </Form>
    </section>
  );
}

const columns = ["view", "add", "edit", "delete"] as const;
const extraActions = <Action extends SectionAction>(actions: readonly Action[]) =>
  actions.filter((action) => !columns.some((column) => column === action));

function toggleAction<Action extends SectionAction>(
  supported: readonly Action[], selected: Action[], action: Action, checked: boolean,
) {
  const next = new Set<SectionAction>(selected);
  if (checked) {
    next.add(action);
    for (let dependency = requiredAction(action); dependency; dependency = requiredAction(dependency))
      next.add(dependency);
  } else next.delete(action);
  return normalizeActions(supported, [...next]);
}

function AllCheckbox({ label, groups, onChange }: {
  label: string;
  groups: readonly (readonly [readonly SectionAction[], readonly SectionAction[]])[];
  onChange: (checked: boolean) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const total = groups.reduce((sum, [enabled]) => sum + enabled.length, 0);
  const selected = groups.reduce((sum, [enabled, value]) => sum + enabled.filter((action) => value.includes(action)).length, 0);
  const indeterminate = selected > 0 && selected < total;
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = indeterminate;
  }, [indeterminate]);
  return <input ref={ref} type="checkbox" aria-label={label} title={label} disabled={total === 0}
    checked={total > 0 && selected === total} onChange={(event) => onChange(event.target.checked)} />;
}

function PermissionMatrix({ label, allLabel = "All section permissions", columns, all, onAll, children, otherActions }: {
  label: string;
  allLabel?: string;
  columns: readonly SectionAction[];
  all: readonly (readonly [readonly SectionAction[], readonly SectionAction[]])[];
  onAll: (checked: boolean) => void;
  children: ReactNode;
  otherActions?: boolean;
}) {
  return <div className="permission-matrix-scroll">
    <table className="permission-matrix" aria-label={label}>
      <thead><tr>
        <th scope="col">Permission</th>
        <th scope="col"><label className="permission-check"><AllCheckbox label={allLabel} groups={all} onChange={onAll} /> All</label></th>
        {columns.map((action) => <th key={action} scope="col">{permissionLabels[action]}</th>)}
        {otherActions && <th scope="col">Other actions</th>}
      </tr></thead>
      <tbody>{children}</tbody>
    </table>
  </div>;
}

function PermissionRow<Action extends SectionAction>({ label, detail, columns, supported, enabled, value, otherActions, onToggle, onAll }: {
  label: string;
  detail?: string;
  columns: readonly SectionAction[];
  supported: readonly Action[];
  enabled: readonly Action[];
  value: Action[];
  otherActions?: boolean;
  onToggle: (action: Action, checked: boolean) => void;
  onAll: (checked: boolean) => void;
}) {
  function checkbox(action: Action) {
    const active = enabled.includes(action);
    const name = action === "delete" ? "Delete unsubmitted photos" : permissionLabels[action];
    const text = `${name} · ${label}`;
    return <input type="checkbox" aria-label={text} title={active ? text : "Enable corresponding section access"}
      checked={active && value.includes(action)} disabled={!active}
      onChange={(event) => onToggle(action, event.target.checked)} />;
  }
  return <tr>
    <th scope="row">{label}{detail && <small>{detail}</small>}</th>
    <td><AllCheckbox label={`All · ${label}`} groups={[[enabled, value]]} onChange={onAll} /></td>
    {columns.map((column) => {
      const action = supported.find((item) => item === column);
      return <td key={column}>{action ? checkbox(action) : <span aria-label="Unavailable" className="permission-unavailable">—</span>}</td>;
    })}
    {otherActions && <td><div className="permission-extra">
      {extraActions(supported).map((action) => (
        <label className="permission-check" key={action}>{checkbox(action)} {permissionLabels[action]}</label>
      ))}
    </div></td>}
  </tr>;
}
