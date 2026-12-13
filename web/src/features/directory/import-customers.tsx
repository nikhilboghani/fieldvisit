import { useEffect, useState } from "react";
import { Download, Eye, Upload } from "lucide-react";
import { ActionButton } from "../../components/layout";
import type { Workspace, CustomerImportPreview, CustomerImportRecord } from "@fieldvisit/contracts";
import { Pagination, useLocalPage } from "../../components/pagination";
import { canAddBranch, DirectoryShortcutForm, Field, Form, Modal, Pick, type Save } from "../../forms";
import { api, availableBranches, errorText } from "../../lib";

function downloadTemplate() {
  const text = "name,contact,email,phone,location,address,latitude,longitude,site_contact_name,site_contact_phone,arrival_instructions,customer_code,category,operating_hours\r\nExample Customer,,,,Main site,10 Example Road,,,Site supervisor,,Sign in at reception,CUST-104,Commercial,Mon-Fri 09:00-17:00\r\n";
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "fieldvisit-customers.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ImportCustomers({ data, close, refresh, save }: {
  data: Workspace;
  save: Save;
  close: () => void;
  refresh: () => Promise<unknown>;
}) {
  const branches = availableBranches(data);
  const [branch, setBranch] = useState(String(branches[0]?.id ?? ""));
  const [addingBranch, setAddingBranch] = useState(false);
  const [file, setFile] = useState<File>();
  const [preview, setPreview] = useState<CustomerImportPreview>();
  const [history, setHistory] = useState<CustomerImportRecord[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const page = useLocalPage(preview?.rows ?? [], `${file?.name}:${branch}`);
  const canImport = preview && !preview.imported && preview.rows.every((row) => row.errors.length === 0);

  useEffect(() => { void api<CustomerImportRecord[]>("/customers/imports").then(setHistory).catch(() => {}); }, []);

  async function run(confirm: boolean) {
    if (!file || !file.name.toLowerCase().endsWith(".csv") || !file.size || file.size > 48_000)
      throw new Error("Choose a CSV file up to 48 KB.");
    setError("");
    const result = await api<CustomerImportPreview>("/customers/import", "POST", { branch_id: branch, csv: await file.text(), confirm });
    setPreview(result);
    if (result.import_id) setHistory((items) => [{ id: result.import_id!, branch_id: Number(branch), branch: branches.find((row) => String(row.id) === branch)?.name ?? "", status: result.status ?? (result.imported ? "Completed" : "Preview"), imported: result.imported, failed: result.rows.filter((row) => row.errors.length).length, created_at: new Date().toISOString() }, ...items.filter((item) => item.id !== result.import_id)]);
    if (result.imported) await refresh();
  }
  async function confirm() {
    setBusy(true);
    try { await run(true); }
    catch (err) { setError(errorText(err)); }
    finally { setBusy(false); }
  }
  return (
    <>
    <Modal title="Import customers" close={close}>
      <div className="modal-notice">
        <p>Import up to 100 customers into one branch. Include a site name and address to create a visit location.</p>
        <ActionButton icon={Download} className="link-button" onClick={downloadTemplate}>Download CSV template</ActionButton>
      </div>
      {history.length > 0 && <section className="panel compact-panel"><h3>Recent import history</h3><div className="table-scroll"><table><thead><tr><th>Created</th><th>Branch</th><th>Status</th><th>Rows</th></tr></thead><tbody>{history.map((item) => <tr key={item.id}><td>{new Date(item.created_at).toLocaleString()}</td><td>{item.branch}</td><td>{item.status}</td><td>{item.imported} imported{item.failed ? ` · ${item.failed} failed` : ""}</td></tr>)}</tbody></table></div></section>}
      <Form grid={false} button="Preview CSV" buttonIcon={Eye} onSave={async () => {
        setBusy(true);
        try { await run(false); } finally { setBusy(false); }
      }}>
        <Pick label="Branch" name="branch_id" value={branch} required disabled={busy}
          onChange={(event) => { setBranch(event.target.value); setPreview(undefined); }}
          add={!busy && canAddBranch(data) ? { label: "Add branch", onClick: () => setAddingBranch(true) } : undefined}
          options={branches.map((row) => [row.id, row.name])} />
        <Field label="Customer CSV" name="csv" type="file" accept=".csv,text/csv" required disabled={busy}
          onChange={(event) => { setFile(event.target.files?.[0]); setPreview(undefined); }} />
      </Form>
      {error && <p className="form-error" role="alert">{error}</p>}
      {preview && (
        <section>
          <h3>{preview.imported ? `${preview.imported} customers imported` : "Import preview"}</h3>
          <div className="table-scroll"><table>
            <thead><tr><th>CSV line</th><th>Customer</th><th>Site</th><th>Result</th></tr></thead>
            <tbody>{page.items.map((row) => (
              <tr key={row.line}><td>{row.line}</td><td>{row.name || "—"}</td><td>{row.location || "—"}</td>
                <td>{row.errors.length ? row.errors.join(" ") : preview.imported ? "Imported" : "Ready"}</td></tr>
            ))}</tbody>
          </table></div>
          <Pagination {...page.controls} label="Import preview" />
          {canImport && <ActionButton icon={Upload} className="primary" onClick={() => void confirm()} disabled={busy}>{busy ? "Importing…" : "Confirm import"}</ActionButton>}
          {!canImport && !preview.imported && <p>Fix the listed rows and preview the corrected CSV. This file has not been imported.</p>}
        </section>
      )}
    </Modal>
    {addingBranch && <DirectoryShortcutForm data={data} save={save} close={() => setAddingBranch(false)}
      shortcut={{ kind: "branches", select: (id) => { setBranch(String(id)); setPreview(undefined); } }} />}
    </>
  );
}
