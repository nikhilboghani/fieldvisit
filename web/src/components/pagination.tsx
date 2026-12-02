import { useCallback, useEffect, useRef, useState } from "react";
import type { PageResult } from "@fieldvisit/contracts";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { api, errorText } from "../lib";

const size = 25;

export function rowNumber(index: number, controls: { page: number; pageSize: number }) {
  return (controls.page - 1) * controls.pageSize + index + 1;
}

export function RowNumberHeading() {
  return <th scope="col" className="row-number">Sr. No.</th>;
}

export function RowNumber({ value }: { value: number }) {
  return <td role="cell" className="row-number">{value}</td>;
}

export function Pagination({ page, pageSize, total, change, label = "Records" }: {
  page: number;
  pageSize: number;
  total: number;
  change: (page: number) => void;
  label?: string;
}) {
  if (total <= pageSize) return null;
  const last = Math.ceil(total / pageSize);
  return (
    <nav className="pagination" aria-label={`${label} pagination`}>
      <span aria-live="polite">{(page - 1) * pageSize + 1}–{Math.min(total, page * pageSize)} of {total}</span>
      <button type="button" className="secondary" disabled={page <= 1} onClick={() => change(page - 1)}><ChevronLeft size={16} aria-hidden="true" /> Previous</button>
      <span>Page {page} of {last}</span>
      <button type="button" className="secondary" disabled={page >= last} onClick={() => change(page + 1)}>Next <ChevronRight size={16} aria-hidden="true" /></button>
    </nav>
  );
}

export function usePageNumber(key: string) {
  const [selection, setSelection] = useState({ key, page: 1 });
  if (selection.key !== key) setSelection({ key, page: 1 });
  return {
    page: selection.key === key ? selection.page : 1,
    change: (page: number) => setSelection({ key, page }),
  };
}

export function useLocalPage<T>(rows: T[], key = "", controlled?: ReturnType<typeof usePageNumber>) {
  const local = usePageNumber(key);
  const selection = controlled ?? local;
  const page = Math.min(selection.page, Math.max(1, Math.ceil(rows.length / size)));
  return {
    items: rows.slice((page - 1) * size, page * size),
    controls: { page, pageSize: size, total: rows.length, change: selection.change },
  };
}

export function useRemotePage<T>(path: string, filters: Record<string, string>, revision?: unknown) {
  const params = new URLSearchParams(filters);
  const selection = usePageNumber(path + "?" + params);
  params.set("page", String(selection.page));
  params.set("page_size", String(size));
  const url = path + "?" + params;
  const [result, setResult] = useState<{ url: string; page: PageResult<T> }>();
  const [error, setError] = useState<{ url: string; message: string }>();
  const counter = useRef(0);
  const reload = useCallback(async () => {
    const request = ++counter.current;
    setError(undefined);
    try {
      const page = await api<PageResult<T>>(url);
      if (request === counter.current) setResult({ url, page });
    } catch (err) {
      if (request === counter.current) setError({ url, message: errorText(err) });
      throw err;
    }
  }, [url]);
  useEffect(() => {
    void reload().catch(() => {});
    return () => { counter.current++; };
  }, [reload, revision]);
  const page = result?.url === url ? result.page : undefined;
  const message = error?.url === url ? error.message : "";
  return {
    items: page?.items ?? [],
    controls: { page: page?.page ?? selection.page, pageSize: size, total: page?.total ?? 0, change: selection.change },
    loading: !page && !message,
    error: message,
    reload,
  };
}
