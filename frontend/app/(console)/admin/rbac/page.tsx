import type { Metadata } from "next";
import { LockIcon } from "lucide-react";
import { hasCap, requireCap } from "@/lib/auth/dal";
import { PageBody, PageHeader, Section, TableScroll } from "@/components/app/primitives";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { StatusBadge } from "@/components/app/status-badge";
import { ActionButton } from "@/components/app/action-button";
import { assignRoleAction } from "@/app/actions/rbac";
import { DEMO_USERS, ROLES, SOD_RULES } from "@/lib/rbac/model";

export const metadata: Metadata = { title: "Roles & policies" };

const MODULES: { label: string; prefix: string[] }[] = [
  { label: "OMS & RMA", prefix: ["oms.", "rma."] },
  { label: "WMS", prefix: ["wms."] },
  { label: "TMS & fleet", prefix: ["tms.", "fleet."] },
  { label: "Last mile", prefix: ["lmd."] },
  { label: "Finance & COD", prefix: ["fin."] },
  { label: "RBAC & audit", prefix: ["rbac.", "audit.", "platform."] },
];

export default async function RbacPage() {
  const user = await requireCap("rbac.view", "rbac.view_team");
  const canManage = hasCap(user, "rbac.manage");
  const roles = Object.values(ROLES);
  const roleOpts = roles.map((r) => ({ value: r.slug, label: r.name }));

  return (
    <>
      <PageHeader
        title="Roles, policies & separation of duties"
        description="Five layers: token family and instant revocation → hierarchical RBAC with SSD/DSD → JSON object constraints → field-level anti-BOPLA → forced PostgreSQL RLS. DENY overrides ALLOW. Access is always granted through a role, never directly to a user."
        reqs={["RBAC-001", "RBAC-003", "RBAC-004", "RBAC-005", "RBAC-006", "RBAC-007", "RBAC-008", "RBAC-012"]}
      />
      <PageBody>
        <Section title="Separation-of-duties rules" description="Four locked SSD rules are seeded for every tenant. The DSD rule allows one active role per session.">
          <ul className="grid gap-2 md:grid-cols-2">
            {SOD_RULES.map((r) => (
              <li key={r.id} className="flex items-start justify-between gap-2 rounded-lg border p-3 text-sm">
                <span>
                  <span className="font-medium">{r.name}</span>
                  <span className="block text-xs text-muted-foreground">
                    {r.enforcement === "STATIC_SSD" ? "Static: can never be held together" : "Dynamic: one active per session"} · max {r.maxCardinality} of {r.conflictingRoles.length}
                  </span>
                </span>
                <span className="flex items-center gap-1">
                  <StatusBadge status={r.enforcement} tone={r.enforcement === "STATIC_SSD" ? "info" : "pending"} label={r.enforcement === "STATIC_SSD" ? "SSD" : "DSD"} />
                  {r.isLocked && <LockIcon className="size-3.5 text-muted-foreground" aria-label="Locked system rule" />}
                </span>
              </li>
            ))}
          </ul>
        </Section>

        {canManage && (
          <Section title="Assign role (SSD-checked)" description="Simulates POST /api/v1/rbac/assignments/. A conflicting assignment fails atomically with HTTP 409.">
            <ul className="divide-y text-sm">
              {DEMO_USERS.filter((u) => u.scope.tenantId !== "*").map((u) => (
                <li key={u.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span>
                    <span className="font-medium">{u.name}</span>
                    <span className="block text-xs text-muted-foreground">{u.roles.map((r) => ROLES[r].name).join(", ")}</span>
                  </span>
                  <ActionButton variant="outline" action={assignRoleAction.bind(null, u.id)} reason={{ title: `Assign role to ${u.name}`, description: "Try giving Sofia (Inventory Controller) the Warehouse Manager role to see the SSD block.", codes: roleOpts, freeText: false }}>
                    Assign role
                  </ActionButton>
                </li>
              ))}
            </ul>
          </Section>
        )}

        <Section title="Role-to-permission governance matrix" description="Default out-of-the-box permissions. Tenant Admins can customise roles within the SSD locks.">
          <TableScroll>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Role</TableHead>
                  <TableHead>Default constraint (JSONB)</TableHead>
                  {MODULES.map((m) => <TableHead key={m.label}>{m.label}</TableHead>)}
                  <TableHead>Masked fields</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {roles.map((r) => (
                  <TableRow key={r.slug}>
                    <TableCell className="align-top">
                      <span className="font-medium">{r.name}</span>
                      <span className="block font-mono text-xs text-muted-foreground">{r.slug}{r.mfaRequired ? " · MFA" : ""}{r.delegatable ? " · delegatable" : ""}</span>
                    </TableCell>
                    <TableCell className="align-top font-mono text-xs">{r.constraint}</TableCell>
                    {MODULES.map((m) => {
                      const caps = r.capabilities.filter((c) => m.prefix.some((p) => c.startsWith(p)));
                      return (
                        <TableCell key={m.label} className="max-w-48 align-top text-xs">
                          {caps.length ? caps.map((c) => c.split(".")[1].replaceAll("_", " ")).join(", ") : <span className="text-muted-foreground">—</span>}
                        </TableCell>
                      );
                    })}
                    <TableCell className="align-top text-xs">{r.maskedFields.length ? r.maskedFields.map((f) => f.replaceAll("_", " ")).join(", ") : "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableScroll>
        </Section>

        <Section title="Constraint language" description="JSON object = AND, JSON list = OR, and multiple permissions on one model also combine as OR. Tokens are substituted only as leaf values, and every traversal path is checked against a per-model allowlist.">
          <pre className="overflow-x-auto rounded-lg bg-muted p-3 font-mono text-xs">{`[
  { "warehouse_id__in": "$user_warehouses", "status": "CONFIRMED" },
  { "created_by_id": "$user" }
]
// tokens: $user  $tenant  $user_warehouses  $user_branches  $user_groups  $now
// rejected: "created_by__password__startswith" (path not in allowlist)`}</pre>
        </Section>
      </PageBody>
    </>
  );
}
