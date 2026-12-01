"use server";

import { refresh } from "next/cache";
import { authorizeAction, problem, type ActionResult } from "@/lib/auth/dal";
import { db } from "@/lib/data/store";
import { appendAudit } from "@/lib/data/repo";
import { DEMO_USERS, ROLES, findSsdViolations, type RoleSlug } from "@/lib/rbac/model";

/** RBAC-005: simulate POST /api/v1/rbac/assignments/ — SSD violations fail atomically with 409. */
export async function assignRoleAction(userId: string, role?: string): Promise<ActionResult> {
  const auth = await authorizeAction("rbac.manage");
  if (auth.error) return auth.error;
  const target = DEMO_USERS.find((u) => u.id === userId);
  if (!target || !role || !(role in ROLES)) return problem(422, "Invalid request", "Choose a user and a role.");
  const next = Array.from(new Set([...target.roles, role as RoleSlug]));
  const violations = findSsdViolations(next);
  if (violations.length) {
    appendAudit(auth.user, { tier: 1, table: "rbac_user_role_assignment", action: "INSERT", objectId: userId, summary: `Assign ${role} to ${target.name} rejected 409 (${violations.map((v) => v.name).join("; ")})` });
    return problem(409, "Separation-of-duties conflict", `${target.name} would hold conflicting roles: ${violations.map((v) => v.name).join("; ")}.`);
  }
  if (target.roles.includes(role as RoleSlug)) return problem(409, "Already assigned", `${target.name} already holds ${ROLES[role as RoleSlug].name}.`);
  target.roles.push(role as RoleSlug);
  appendAudit(auth.user, { tier: 1, table: "rbac_user_role_assignment", action: "INSERT", objectId: userId, summary: `Assigned ${role} to ${target.name}; perm_version bumped (sessions refresh immediately)` });
  refresh();
  return { ok: true, message: `${ROLES[role as RoleSlug].name} assigned to ${target.name}` };
}

/** RBAC-014: time-bound JIT elevation (≤ 24 h, mandatory reason, dual approval). */
export async function requestJitAction(form: FormData): Promise<ActionResult> {
  const auth = await authorizeAction("rbac.jit_request");
  if (auth.error) return auth.error;
  const role = String(form.get("role") ?? "") as RoleSlug;
  const hours = Number(form.get("hours"));
  const justification = String(form.get("justification") ?? "").trim();
  if (!(role in ROLES)) return problem(422, "Invalid role", "Choose a role.");
  if (!(hours > 0 && hours <= 24)) return problem(422, "Window too long", "JIT grants are capped at 24 hours (valid_until − valid_from ≤ 24h).");
  if (justification.length < 15) return problem(422, "Justification required", "Explain why access is needed (at least 15 characters).");
  const now = Date.now();
  db().jitGrants.unshift({ id: `jit_${now.toString(36)}`, requesterId: auth.user.id, role, justification, validFrom: new Date(now).toISOString(), validUntil: new Date(now + hours * 3_600_000).toISOString(), status: "PENDING", approvals: [] });
  appendAudit(auth.user, { tier: 1, table: "rbac_jit_grant", action: "INSERT", objectId: role, summary: `JIT request ${role} for ${hours}h: ${justification}` });
  refresh();
  return { ok: true, message: "JIT request submitted. It needs two approvals." };
}

export async function approveJitAction(grantId: string, decision?: string): Promise<ActionResult> {
  const auth = await authorizeAction("rbac.jit_approve");
  if (auth.error) return auth.error;
  const g = db().jitGrants.find((x) => x.id === grantId);
  if (!g) return problem(404, "Not found", "Grant not found.");
  if (g.status !== "PENDING") return problem(409, "Not pending", `Grant is ${g.status}.`);
  if (g.requesterId === auth.user.id) return problem(403, "Self-approval blocked", "You can't approve your own elevation.");
  if (g.approvals.includes(auth.user.name)) return problem(409, "Already approved", "A different second approver is required (dual control).");
  if (decision?.startsWith("REJECT")) {
    g.status = "REJECTED";
  } else {
    g.approvals.push(auth.user.name);
    if (g.approvals.length >= 2) g.status = "ACTIVE";
  }
  appendAudit(auth.user, { tier: 1, table: "rbac_jit_grant", action: "UPDATE", objectId: g.id, summary: `JIT ${g.role}: ${decision ?? "APPROVE"} by ${auth.user.name} → ${g.status}` });
  refresh();
  return { ok: true, message: g.status === "ACTIVE" ? "Second approval recorded. Grant is active until expiry." : g.status === "REJECTED" ? "Rejected" : "First approval recorded. One more approver is needed." };
}
