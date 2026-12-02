"use client";

import { isValidElement, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { ArrowDownIcon, ArrowUpDownIcon, ArrowUpIcon, ChevronLeftIcon, ChevronRightIcon, ChevronsLeftIcon, ChevronsRightIcon, EyeIcon, SearchIcon, XIcon } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { cn } from "@/lib/utils";
import { humanize } from "@/lib/format";

export type DataColumn = {
  label: string;
  /** Applied to both header and cells (alignment, width). */
  className?: string;
  /** Hide the header text visually (e.g. action columns). */
  srOnly?: boolean;
  /** Leave this column out of the details modal. */
  hideInDetails?: boolean;
  /** Set false for columns that hold only actions or controls. */
  sortable?: boolean;
};

export type DataRow = {
  id: string;
  cells: ReactNode[];
  /** Modal title; defaults to the first cell. */
  title?: ReactNode;
  /** Extra fields shown only in the details modal. */
  details?: [string, ReactNode][];
  /** Text matched by the search box (case-insensitive). */
  search?: string;
  /** Values for the dropdown filters, keyed by filter id. */
  facets?: Record<string, string>;
};

/** A dropdown filter; its options are built from the rows' facet values. */
export type DataFilter = { id: string; label: string };

const PAGE_SIZES = [10, 25, 50, 100];

type SortKey = number | string | null;

/** First <time dateTime> found in a cell, so date columns sort chronologically. */
function findDate(node: ReactNode): string | undefined {
  if (Array.isArray(node)) {
    for (const n of node) {
      const d = findDate(n);
      if (d) return d;
    }
    return undefined;
  }
  if (!isValidElement(node)) return undefined;
  const props = node.props as { dateTime?: unknown; children?: ReactNode };
  if (typeof props.dateTime === "string") return props.dateTime;
  return findDate(props.children);
}

/** Visible text of a cell, including text passed via common props (label/status/value). */
function textOf(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join(" ");
  if (!isValidElement(node)) return "";
  const props = node.props as { children?: ReactNode; label?: unknown; status?: unknown; value?: unknown };
  if (props.children !== undefined) return textOf(props.children);
  for (const v of [props.label, props.status, props.value]) if (typeof v === "string") return v;
  return "";
}

const NUMERIC = /^(?:[-−+])?\s*(?:[₹$€#]\s*)?(?:[-−+])?\s*(\d[\d,]*(?:\.\d+)?)\s*(?:%|kg|km|s|h|m|d|°C|t|CBM)?$/i;

function sortKeyOf(node: ReactNode): SortKey {
  const date = findDate(node);
  if (date) {
    const t = Date.parse(date);
    if (!Number.isNaN(t)) return t;
  }
  const text = textOf(node).replace(/\s+/g, " ").trim();
  if (!text || text === "—" || text === "-") return null;
  const m = text.match(NUMERIC);
  if (m) {
    const n = Number(m[1].replace(/,/g, ""));
    return /^\s*[-−]|[-−]\s*[₹$€]/.test(text) ? -n : n;
  }
  return text.toLowerCase();
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

function compareKeys(a: SortKey, b: SortKey): number {
  if (typeof a === "number" && typeof b === "number") return a - b;
  if (typeof a === "number") return -1; // numbers before text
  if (typeof b === "number") return 1;
  return collator.compare(a as string, b as string);
}
const INTERACTIVE = "button, a, input, select, textarea, label, [role='button'], [role='checkbox'], [data-no-row-click]";

/**
 * Shared paginated table (UI-001). Click a row, or focus it and press Enter, to
 * open its details in a modal. Arrow keys move between rows. Clicks on
 * buttons/links/inputs inside a row keep their own behaviour.
 */
export function DataTable({
  columns,
  rows: allRows,
  pageSize: initialSize = 10,
  minWidth,
  empty = "No records.",
  ariaLabel,
  detailsDescription,
  onRowKeyDown,
  rowClassName,
  footer,
  searchPlaceholder,
  filters,
}: {
  columns: DataColumn[];
  rows: DataRow[];
  pageSize?: number;
  minWidth?: string;
  empty?: string;
  ariaLabel?: string;
  detailsDescription?: string;
  onRowKeyDown?: (e: KeyboardEvent<HTMLTableRowElement>, row: DataRow) => void;
  rowClassName?: (row: DataRow) => string | undefined;
  footer?: ReactNode;
  /** Shows a search box when set. */
  searchPlaceholder?: string;
  filters?: DataFilter[];
}) {
  const [size, setSize] = useState(initialSize);
  const [pageRaw, setPage] = useState(0);
  const [openId, setOpenId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Record<string, string>>({});
  const [sort, setSort] = useState<{ col: number; dir: "asc" | "desc" } | null>(null);
  const bodyRef = useRef<HTMLTableSectionElement>(null);

  const needle = query.trim().toLowerCase();
  const active = Object.entries(selected).filter(([, v]) => v);
  const filteredRows = allRows.filter(
    (r) =>
      (!needle || (r.search ?? "").toLowerCase().includes(needle)) &&
      active.every(([id, v]) => r.facets?.[id] === v),
  );
  // Sort after filtering, before paging. Empty values always go last.
  const rows = sort
    ? filteredRows
        .map((r) => ({ r, k: sortKeyOf(r.cells[sort.col]) }))
        .sort((a, b) => {
          if (a.k === null && b.k === null) return 0;
          if (a.k === null) return 1;
          if (b.k === null) return -1;
          const c = compareKeys(a.k, b.k);
          return sort.dir === "asc" ? c : -c;
        })
        .map((x) => x.r)
    : filteredRows;
  const isSortable = (c: DataColumn) => c.sortable !== false && !c.srOnly;
  function cycleSort(col: number) {
    setSort((prev) => (prev?.col !== col ? { col, dir: "asc" } : prev.dir === "asc" ? { col, dir: "desc" } : null));
    setPage(0);
  }
  const filtering = !!needle || active.length > 0;
  const optionsFor = (id: string) =>
    Array.from(new Set(allRows.map((r) => r.facets?.[id]).filter((v): v is string => !!v))).sort((a, b) => a.localeCompare(b));
  const label = (v: string) => (/^[A-Z0-9_]+$/.test(v) ? humanize(v) : v);

  const pages = Math.max(1, Math.ceil(rows.length / size));
  const page = Math.min(pageRaw, pages - 1); // clamp when filters shrink the data
  const start = page * size;
  const visible = rows.slice(start, start + size);
  const open = rows.find((r) => r.id === openId);

  function onKey(e: KeyboardEvent<HTMLTableRowElement>, row: DataRow, idx: number) {
    if ((e.target as HTMLElement).closest(INTERACTIVE) && e.target !== e.currentTarget) return;
    const trs = bodyRef.current?.querySelectorAll<HTMLTableRowElement>("tr[data-row]");
    if (e.key === "ArrowDown") trs?.[Math.min(idx + 1, visible.length - 1)]?.focus();
    else if (e.key === "ArrowUp") trs?.[Math.max(idx - 1, 0)]?.focus();
    else if (e.key === "Enter") setOpenId(row.id);
    else {
      onRowKeyDown?.(e, row);
      return;
    }
    e.preventDefault();
  }

  return (
    <div className="space-y-3">
      {(searchPlaceholder || filters?.length) && (
        <div className="flex flex-wrap items-center gap-2" role="search">
          {searchPlaceholder && (
            <div className="relative w-full sm:w-64">
              <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(0);
                }}
                placeholder={searchPlaceholder}
                className="pl-8"
                aria-label={searchPlaceholder}
              />
            </div>
          )}
          {filters?.map((f) => (
            <NativeSelect
              key={f.id}
              value={selected[f.id] ?? ""}
              onChange={(e) => {
                setSelected({ ...selected, [f.id]: e.target.value });
                setPage(0);
              }}
              aria-label={f.label}
            >
              <NativeSelectOption value="">All {f.label.toLowerCase()}</NativeSelectOption>
              {optionsFor(f.id).map((v) => (
                <NativeSelectOption key={v} value={v}>
                  {label(v)}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          ))}
          {filtering && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setQuery("");
                setSelected({});
                setPage(0);
              }}
            >
              <XIcon aria-hidden /> Clear
            </Button>
          )}
          <span className="text-sm text-muted-foreground tabular-nums">
            {filtering ? `${rows.length} of ${allRows.length}` : `${allRows.length}`} records
          </span>
        </div>
      )}
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm" style={minWidth ? { minWidth } : undefined} aria-label={ariaLabel}>
          <thead className="bg-muted/60 text-left text-xs text-muted-foreground">
            <tr>
              {columns.map((c, i) => {
                const dir = sort?.col === i ? sort.dir : null;
                return (
                  <th
                    key={i}
                    scope="col"
                    aria-sort={dir === "asc" ? "ascending" : dir === "desc" ? "descending" : isSortable(c) ? "none" : undefined}
                    className={cn("px-3 py-2 font-medium whitespace-nowrap", c.className)}
                  >
                    {c.srOnly ? (
                      <span className="sr-only">{c.label}</span>
                    ) : isSortable(c) ? (
                      <button
                        type="button"
                        onClick={() => cycleSort(i)}
                        className={cn(
                          "-mx-1 inline-flex items-center gap-1 rounded px-1 py-0.5 hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none",
                          dir && "text-foreground",
                        )}
                        title={dir === "asc" ? "Sorted ascending: click for descending" : dir === "desc" ? "Sorted descending: click to clear" : `Sort by ${c.label}`}
                      >
                        {c.label}
                        {dir === "asc" ? (
                          <ArrowUpIcon className="size-3.5" aria-hidden />
                        ) : dir === "desc" ? (
                          <ArrowDownIcon className="size-3.5" aria-hidden />
                        ) : (
                          <ArrowUpDownIcon className="size-3.5 opacity-40" aria-hidden />
                        )}
                      </button>
                    ) : (
                      c.label
                    )}
                  </th>
                );
              })}
              <th scope="col" className="w-10 px-2 py-2">
                <span className="sr-only">Details</span>
              </th>
            </tr>
          </thead>
          <tbody ref={bodyRef}>
            {visible.map((row, idx) => (
              <tr
                key={row.id}
                data-row
                tabIndex={0}
                onClick={(e) => {
                  if (!(e.target as HTMLElement).closest(INTERACTIVE)) setOpenId(row.id);
                }}
                onKeyDown={(e) => onKey(e, row, idx)}
                className={cn(
                  "cursor-pointer border-t align-top outline-none hover:bg-muted/40 focus-visible:bg-primary/5 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset",
                  rowClassName?.(row),
                )}
              >
                {row.cells.map((cell, i) => (
                  <td key={i} className={cn("px-3 py-2", columns[i]?.className)}>
                    {cell}
                  </td>
                ))}
                <td className="px-2 py-2 text-right">
                  <Button variant="ghost" size="icon-sm" aria-label="View details" onClick={() => setOpenId(row.id)}>
                    <EyeIcon aria-hidden />
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p className="p-8 text-center text-sm text-muted-foreground">{filtering ? "No records match these filters." : empty}</p>}
      </div>

      {rows.length > 0 && (
        <nav className="flex flex-wrap items-center justify-between gap-3 text-sm" aria-label="Pagination">
          <div className="flex items-center gap-2 text-muted-foreground">
            <span className="tabular-nums">
              {start + 1}–{Math.min(start + size, rows.length)} of {rows.length}
            </span>
            <NativeSelect
              size="sm"
              value={size}
              onChange={(e) => {
                setSize(Number(e.target.value));
                setPage(0);
              }}
              aria-label="Rows per page"
            >
              {PAGE_SIZES.map((s) => (
                <NativeSelectOption key={s} value={s}>
                  {s} / page
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
          <div className="flex items-center gap-1">
            <Button variant="outline" size="icon-sm" onClick={() => setPage(0)} disabled={page === 0} aria-label="First page">
              <ChevronsLeftIcon aria-hidden />
            </Button>
            <Button variant="outline" size="icon-sm" onClick={() => setPage(page - 1)} disabled={page === 0} aria-label="Previous page">
              <ChevronLeftIcon aria-hidden />
            </Button>
            <span className="px-2 tabular-nums" aria-current="page">
              Page {page + 1} of {pages}
            </span>
            <Button variant="outline" size="icon-sm" onClick={() => setPage(page + 1)} disabled={page >= pages - 1} aria-label="Next page">
              <ChevronRightIcon aria-hidden />
            </Button>
            <Button variant="outline" size="icon-sm" onClick={() => setPage(pages - 1)} disabled={page >= pages - 1} aria-label="Last page">
              <ChevronsRightIcon aria-hidden />
            </Button>
          </div>
        </nav>
      )}
      {footer}

      <Dialog open={!!open} onOpenChange={(o) => !o && setOpenId(null)}>
        <DialogContent className="max-h-[85svh] overflow-y-auto sm:max-w-2xl">
          {open && (
            <>
              <DialogHeader>
                <DialogTitle>{open.title ?? open.cells[0]}</DialogTitle>
                {detailsDescription && <DialogDescription>{detailsDescription}</DialogDescription>}
              </DialogHeader>
              <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-[minmax(8rem,auto)_1fr]">
                {columns.map((c, i) =>
                  c.hideInDetails || open.cells[i] === undefined || open.cells[i] === null ? null : (
                    <div key={i} className="contents">
                      <dt className="text-muted-foreground">{c.label || "Actions"}</dt>
                      <dd className="min-w-0 break-words">{open.cells[i]}</dd>
                    </div>
                  ),
                )}
                {open.details?.map(([k, v]) => (
                  <div key={k} className="contents">
                    <dt className="text-muted-foreground">{k}</dt>
                    <dd className="min-w-0 break-words">{v}</dd>
                  </div>
                ))}
              </dl>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
