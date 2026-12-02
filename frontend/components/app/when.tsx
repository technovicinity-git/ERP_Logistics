import { fmtDate, fmtDateTime } from "@/lib/format";

/**
 * Renders a UTC timestamp inside <time dateTime>. Besides being semantic HTML,
 * DataTable reads the dateTime attribute to sort date columns chronologically.
 */
export function When({ iso, date = false, className }: { iso: string; date?: boolean; className?: string }) {
  return (
    <time dateTime={iso} className={className}>
      {date ? fmtDate(iso) : fmtDateTime(iso)}
    </time>
  );
}
