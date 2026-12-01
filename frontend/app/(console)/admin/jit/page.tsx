import type { Metadata } from "next";
import { hasCap, requireCap } from "@/lib/auth/dal";
import { PageBody, PageHeader, Section } from "@/components/app/primitives";
import { StatusBadge } from "@/components/app/status-badge";
import { ActionButton } from "@/components/app/action-button";
import { JitRequestForm } from "@/components/admin/jit-request-form";
import { approveJitAction } from "@/app/actions/rbac";
import { DEMO_USERS, ROLES, type RoleSlug } from "@/lib/rbac/model";
import { fmtDateTime, fmtDuration } from "@/lib/format";
import * as repo from "@/lib/data/repo";

export const metadata: Metadata = { title: "JIT elevation" };

export default async function JitPage() {
  const user = await requireCap("rbac.jit_request", "rbac.jit_approve");
  const grants = repo.listJit();
  const name = (id: string) => DEMO_USERS.find((u) => u.id === id)?.name ?? id;

  return (
    <>
      <PageHeader
        title="Just-in-time elevation & delegation"
        description="Temporary access: up to 24 hours, a mandatory reason, two approvers, and it expires automatically. Delegated grants become void the moment the delegator loses the source role."
        reqs={["RBAC-014", "RBAC-015"]}
      />
      <PageBody>
        {hasCap(user, "rbac.jit_request") && (
          <Section title="Request elevation">
            <JitRequestForm roles={Object.values(ROLES).filter((r) => r.slug !== "platform_super_admin").map((r) => ({ slug: r.slug, name: r.name }))} />
          </Section>
        )}
        <Section title="Grants">
          <ul className="divide-y">
            {grants.map((g) => (
              <li key={g.id} className="flex flex-wrap items-start justify-between gap-3 py-3 first:pt-0">
                <div className="min-w-0 text-sm">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{name(g.requesterId)}</span> → {ROLES[g.role as RoleSlug]?.name ?? g.role}
                    <StatusBadge status={g.status} />
                  </p>
                  <p className="text-muted-foreground">{g.justification}</p>
                  <p className="text-xs text-muted-foreground">
                    {fmtDateTime(g.validFrom)} → {fmtDateTime(g.validUntil)} ({fmtDuration(g.validFrom, g.validUntil)}) · approvals: {g.approvals.join(", ") || "none"} ({g.approvals.length}/2)
                  </p>
                </div>
                {g.status === "PENDING" && hasCap(user, "rbac.jit_approve") && (
                  <ActionButton action={approveJitAction.bind(null, g.id)} reason={{ title: "JIT decision", description: "Dual control: two different approvers, and you can't approve your own request.", codes: ["APPROVE", "REJECT"], freeText: false }}>
                    Review
                  </ActionButton>
                )}
              </li>
            ))}
          </ul>
        </Section>
      </PageBody>
    </>
  );
}
