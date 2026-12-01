import type { Metadata } from "next";
import { requireCap } from "@/lib/auth/dal";
import { PageBody, PageHeader, Section } from "@/components/app/primitives";
import { AuditTable } from "@/components/admin/audit-table";
import * as repo from "@/lib/data/repo";

export const metadata: Metadata = { title: "Audit log" };

export default async function AuditLogPage() {
  await requireCap("audit.view");
  return (
    <>
      <PageHeader
        title="Immutable audit log"
        description="Tier 1: trigger-enforced django-pghistory on RBAC, custody and financial tables, written in the same ACID transaction, with UPDATE/DELETE grants revoked. Tier 2: lightweight django-auditlog diffs with PII masking and read-access logging. Each event carries the actor, active role, IP and OpenTelemetry trace id."
        reqs={["§4.4", "SEC-009", "NFR-MNT-001"]}
      />
      <PageBody>
        <Section title="Events">
          <AuditTable events={repo.listAudit()} />
        </Section>
      </PageBody>
    </>
  );
}
