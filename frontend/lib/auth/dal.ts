import "server-only";
import { cache } from "react";
import { forbidden, redirect } from "next/navigation";
import { readSession } from "./session";
import {
  ROLES,
  getDemoUser,
  type Capability,
  type MaskedField,
  type RoleSlug,
  type Scope,
} from "@/lib/rbac/model";

/**
 * Data Access Layer (SRS §1.4.3 "DAL", RBAC-020).
 * Every Server Component, Server Action and Route Handler resolves the user
 * here and re-checks capabilities itself; proxy.ts is never trusted for auth.
 */

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  title: string;
  roles: RoleSlug[];
  activeRole: RoleSlug;
  activeRoleName: string;
  scope: Scope;
  capabilities: Capability[];
  maskedFields: MaskedField[];
  mfaRequired: boolean;
  mfaVerified: boolean;
  home: string;
};

export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const claims = await readSession();
  if (!claims) return null;
  const user = getDemoUser(claims.uid);
  // Active-user check (RBAC-019): unknown / removed users fail closed.
  if (!user) return null;
  const activeRole = user.roles.includes(claims.role) ? claims.role : user.roles[0];
  const role = ROLES[activeRole];
  if (role.mfaRequired && !claims.mfa) return null;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    title: user.title,
    roles: user.roles,
    activeRole,
    activeRoleName: role.name,
    scope: user.scope,
    capabilities: role.capabilities,
    maskedFields: role.maskedFields,
    mfaRequired: role.mfaRequired,
    mfaVerified: claims.mfa,
    home: role.home,
  };
});

export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

export function hasCap(user: SessionUser, cap: Capability): boolean {
  return user.capabilities.includes(cap);
}

export function hasAnyCap(user: SessionUser, caps: Capability[]): boolean {
  return caps.some((c) => user.capabilities.includes(c));
}

/** Deny-by-default gate (SEC-005). Renders app/forbidden.tsx on failure. */
export async function requireCap(...caps: Capability[]): Promise<SessionUser> {
  const user = await requireUser();
  if (!hasAnyCap(user, caps)) forbidden();
  return user;
}

export function canSee(user: SessionUser, field: MaskedField): boolean {
  return !user.maskedFields.includes(field);
}

/** Error returned from Server Actions (RFC 9457-style problem detail). */
export type ActionResult<T = undefined> =
  | { ok: true; data?: T; message?: string }
  | { ok: false; status: 400 | 403 | 404 | 409 | 422; title: string; detail: string };

export function problem(
  status: 400 | 403 | 404 | 409 | 422,
  title: string,
  detail: string,
): ActionResult<never> {
  return { ok: false, status, title, detail };
}

/** Use inside Server Actions: returns the user or a 403 problem. */
export async function authorizeAction(
  ...caps: Capability[]
): Promise<{ user: SessionUser; error?: undefined } | { user?: undefined; error: ActionResult<never> }> {
  const user = await getCurrentUser();
  if (!user) return { error: problem(403, "Not authenticated", "Your session has expired. Sign in again.") };
  if (!hasAnyCap(user, caps)) {
    return {
      error: problem(403, "Forbidden", `Your active role (${user.activeRoleName}) lacks ${caps.join(" or ")}.`),
    };
  }
  return { user };
}
