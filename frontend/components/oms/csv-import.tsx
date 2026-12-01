"use client";

import { useRef, useState, useTransition } from "react";
import { UploadIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { importOrdersAction } from "@/app/actions/orders";

const HEADERS = ["external_ref", "consignee_name", "phone", "address", "city", "postcode", "sku_code", "qty", "payment_mode"];

/** RFC 4180-ish CSV parser (quoted fields, escaped quotes). */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((x) => x.trim()));
}

export function CsvImport({ sampleSku }: { sampleSku: string }) {
  const [rows, setRows] = useState<Record<string, string>[]>([]);
  const [fileName, setFileName] = useState("");
  const [result, setResult] = useState<{ created: number; errors: { row: number; message: string }[] } | null>(null);
  const [pending, start] = useTransition();
  const jobKey = useRef<string | null>(null);

  async function onFile(f: File | undefined) {
    if (!f) return;
    if (f.size > 2 * 1024 * 1024) {
      toast.add({ title: "File too large", description: "Max payload is 2 MB per upload (SEC-004).", type: "error" });
      return;
    }
    const text = await f.text();
    const [head, ...body] = parseCsv(text);
    const missing = HEADERS.filter((h) => !head?.map((x) => x.trim().toLowerCase()).includes(h));
    if (missing.length) {
      toast.add({ title: "Missing columns", description: missing.join(", "), type: "error" });
      return;
    }
    const idx = head.map((h) => h.trim().toLowerCase());
    setRows(body.map((r) => Object.fromEntries(idx.map((h, i) => [h, (r[i] ?? "").trim()]))));
    setFileName(f.name);
    setResult(null);
    jobKey.current = crypto.randomUUID();
  }

  const sample = `${HEADERS.join(",")}\nEXT-1001,Asha Menon,+91 9820012345,"12, Carter Rd",Mumbai,400050,${sampleSku},2,COD\nEXT-1002,Rahul Das,+91 9820067890,Hill Rd,Mumbai,400050,${sampleSku},1,PREPAID`;

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Upload a CSV with these columns: <code className="font-mono text-xs">{HEADERS.join(", ")}</code>. Each job is limited to 10,000 lines and
        runs as an async Celery job on the server. Re-submitting the same file uses the same job key, so orders are never created twice.
      </p>
      <details className="rounded-md border p-2 text-xs">
        <summary className="cursor-pointer text-muted-foreground">Sample file</summary>
        <pre className="mt-2 overflow-x-auto font-mono">{sample}</pre>
      </details>
      <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed p-4 text-sm hover:bg-muted has-focus-visible:ring-3 has-focus-visible:ring-ring/50">
        <UploadIcon className="size-4" aria-hidden />
        {fileName ? `${fileName} · ${rows.length} rows parsed` : "Choose CSV file"}
        <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} />
      </label>
      {rows.length > 0 && (
        <div className="max-h-48 overflow-auto rounded-md border">
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-muted">
              <tr>{HEADERS.map((h) => <th key={h} className="px-2 py-1 text-left font-medium">{h}</th>)}</tr>
            </thead>
            <tbody>
              {rows.slice(0, 50).map((r, i) => (
                <tr key={i} className="border-t">{HEADERS.map((h) => <td key={h} className="px-2 py-1">{r[h]}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Button
        disabled={!rows.length || pending}
        onClick={() =>
          start(async () => {
            const r = await importOrdersAction(rows, jobKey.current!);
            if (!r.ok) return void toast.add({ title: r.title, description: r.detail, type: "error" });
            setResult(r.data!);
            toast.add({ title: `${r.data!.created} draft orders created`, type: r.data!.errors.length ? "warning" : "success" });
          })
        }
      >
        {pending ? "Importing…" : `Import ${rows.length || ""} rows`}
      </Button>
      {result && result.errors.length > 0 && (
        <ul className="space-y-1 rounded-md border border-status-critical/30 bg-status-critical/5 p-3 text-xs">
          {result.errors.map((e) => (
            <li key={e.row}>Row {e.row}: {e.message}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
