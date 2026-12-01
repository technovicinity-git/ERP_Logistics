import type { Metadata } from "next";
import { requireCap } from "@/lib/auth/dal";
import { PageBody, PageHeader, Section, TableScroll } from "@/components/app/primitives";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { StatusBadge } from "@/components/app/status-badge";
import { fmtDateTime, humanize } from "@/lib/format";
import * as repo from "@/lib/data/repo";

export const metadata: Metadata = { title: "Notifications" };

export default async function NotificationsPage() {
  await requireCap("rbac.manage");
  const rows = repo.listNotifications();
  return (
    <>
      <PageHeader
        title="Notification engine & webhooks"
        description="Web Push (VAPID), email, SMS, WhatsApp Business Cloud API and HMAC-SHA256-signed tenant webhooks, with versioned templates, delivery tracking and opt-out enforcement. Outbound webhooks are sent through the transactional outbox with capped exponential retry for up to 24 h, then moved to a DLQ."
        reqs={["FR-ANA-003", "INT-API-004", "INT-API-005"]}
      />
      <PageBody>
        <Section title="Recent deliveries">
          <TableScroll>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>When</TableHead>
                  <TableHead>Channel</TableHead>
                  <TableHead>Template</TableHead>
                  <TableHead>Recipient (masked)</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((n) => (
                  <TableRow key={n.id}>
                    <TableCell className="whitespace-nowrap text-muted-foreground">{fmtDateTime(n.at)}</TableCell>
                    <TableCell>{humanize(n.channel)}</TableCell>
                    <TableCell className="font-mono text-xs">{n.template} v{n.templateVersion}</TableCell>
                    <TableCell className="font-mono text-xs">{n.recipient}</TableCell>
                    <TableCell><StatusBadge status={n.status} tone={n.status === "OPTED_OUT" ? "neutral" : undefined} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableScroll>
        </Section>
        <Section title="Webhook signing (receiver verification)">
          <pre className="overflow-x-auto rounded-lg bg-muted p-3 font-mono text-xs">{`X-Webhook-Timestamp: 1764579600
X-Webhook-Signature: sha256=HMAC_SHA256(secret, timestamp + "." + raw_body)
// Reject if |now − timestamp| > 300 s, compare in constant time, dedupe on event id.`}</pre>
        </Section>
      </PageBody>
    </>
  );
}
