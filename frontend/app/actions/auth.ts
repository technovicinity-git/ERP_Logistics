"use server";

import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { clearSession, readSession, writeSession } from "@/lib/auth/session";
import { getCurrentUser } from "@/lib/auth/dal";
import { ROLES, dsdConflict, getDemoUser, type RoleSlug } from "@/lib/rbac/model";
import { appendAudit } from "@/lib/data/repo";

export type LoginState = {
  step: "credentials" | "mfa";
  userId?: string;
  error?: string;
};

/** Demo credentials. In production these calls go to POST /api/v1/auth/login/. */
const DEMO_PASSWORD = "nexus-demo-2026";
const DEMO_TOTP = "246810";

// SEC-002: brute-force lockout (in-memory stand-in for Redis throttling).
const failures = new Map<string, { count: number; until: number }>();
const MAX_FAILS = 5;
const LOCK_MS = 5 * 60_000;

function locked(key: string): boolean {
  const f = failures.get(key);
  return !!f && f.count >= MAX_FAILS && f.until > Date.now();
}
function fail(key: string) {
  const f = failures.get(key) ?? { count: 0, until: 0 };
  f.count += 1;
  if (f.count >= MAX_FAILS) f.until = Date.now() + LOCK_MS;
  failures.set(key, f);
}

const GENERIC = "Invalid credentials or verification code."; // no user enumeration

export async function loginAction(_prev: LoginState, form: FormData): Promise<LoginState> {
  const userId = String(form.get("userId") ?? "");
  const password = String(form.get("password") ?? "");
  const otp = String(form.get("otp") ?? "").replace(/\s/g, "");
  const user = getDemoUser(userId);

  if (locked(userId)) {
    return { step: "credentials", userId, error: "Too many attempts. Try again in 5 minutes." };
  }
  if (!user || password !== DEMO_PASSWORD) {
    fail(userId);
    return { step: "credentials", userId, error: GENERIC };
  }

  const role = user.roles[0];
  const mfaRequired = ROLES[role].mfaRequired;
  if (mfaRequired && !otp) {
    return { step: "mfa", userId };
  }
  if (mfaRequired && otp !== DEMO_TOTP) {
    fail(userId);
    return { step: "mfa", userId, error: GENERIC };
  }

  failures.delete(userId);
  await writeSession({ uid: user.id, role, pv: 1, mfa: mfaRequired });
  appendAudit(
    { name: user.name, activeRole: role },
    { tier: 1, table: "auth_session", action: "LOGIN", objectId: user.id, summary: `Login${mfaRequired ? " with TOTP MFA" : ""}; new refresh-token family issued` },
  );
  redirect(ROLES[role].home);
}

export async function logoutAction(): Promise<void> {
  const user = await getCurrentUser();
  if (user) {
    appendAudit(user, { tier: 1, table: "auth_session", action: "UPDATE", objectId: user.id, summary: "Logout — token family revoked" });
  }
  await clearSession();
  redirect("/login");
}

/**
 * RBAC-007: POST /api/v1/auth/session/switch-role/. Only roles the user holds
 * may be activated; activating one deactivates the other (DSD) and is audited.
 */
export async function switchRoleAction(role: RoleSlug): Promise<{ ok: boolean; error?: string }> {
  const claims = await readSession();
  const user = await getCurrentUser();
  if (!claims || !user) return { ok: false, error: "Session expired" };
  if (!user.roles.includes(role)) return { ok: false, error: "Role not assigned to you" };
  if (ROLES[role].mfaRequired && !claims.mfa) return { ok: false, error: "This role requires MFA — sign in again" };
  const conflict = dsdConflict(user.activeRole, role);
  await writeSession({ uid: claims.uid, role, pv: claims.pv + 1, mfa: claims.mfa, fam: claims.fam });
  appendAudit(user, {
    tier: 1,
    table: "rbac_session_active_role",
    action: "ROLE_SWITCH",
    objectId: claims.fam.slice(0, 12),
    summary: `Session role switched ${user.activeRole} → ${role}${conflict ? ` (DSD rule "${conflict.name}")` : ""}`,
  });
  refresh();
  return { ok: true };
}
