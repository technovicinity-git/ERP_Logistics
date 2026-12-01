import type { Metadata } from "next";
import { requireCap } from "@/lib/auth/dal";
import { PageBody, PageHeader, Section } from "@/components/app/primitives";
import { AccessReview } from "@/components/admin/access-review";
import { CAPABILITIES, DEMO_USERS, ROLES } from "@/lib/rbac/model";

export const metadata: Metadata = { title: "Access review" };

export default async function AccessReviewPage() {
  await requireCap("rbac.view");
  const users = DEMO_USERS.map((u) => ({
    id: u.id,
    name: `${u.name} (${u.title})`,
    roles: u.roles.map((r) => ROLES[r].name),
    caps: Array.from(new Set(u.roles.flatMap((r) => ROLES[r].capabilities))).sort(),
    scope: JSON.stringify(u.scope),
  }));

  return (
    <>
      <PageHeader
        title="Symmetric access review"
        description="Look at access from either side: what a user can do, or who holds a given permission. Use this for periodic recertification and auditor evidence. The UI uses /auth/me/capabilities/ only as a hint; the server stays authoritative."
        reqs={["RBAC-013"]}
      />
      <PageBody>
        <Section title="Review">
          <AccessReview users={users} capabilities={[...CAPABILITIES]} />
        </Section>
      </PageBody>
    </>
  );
}
