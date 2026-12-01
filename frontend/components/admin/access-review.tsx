"use client";

import { useState } from "react";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Label } from "@/components/ui/label";

type U = { id: string; name: string; roles: string[]; caps: string[]; scope: string };

/** RBAC-013 symmetric review: user → effective permissions, and permission → holders. */
export function AccessReview({ users, capabilities }: { users: U[]; capabilities: string[] }) {
  const [userId, setUserId] = useState(users[0]?.id);
  const [cap, setCap] = useState(capabilities[0]);
  const u = users.find((x) => x.id === userId);
  const holders = users.filter((x) => x.caps.includes(cap));

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="space-y-3">
        <div className="space-y-1">
          <Label htmlFor="ar-user">GET /rbac/review/users/{"{id}"}/effective-permissions/</Label>
          <NativeSelect id="ar-user" value={userId} onChange={(e) => setUserId(e.target.value)} className="w-full">
            {users.map((x) => <NativeSelectOption key={x.id} value={x.id}>{x.name}</NativeSelectOption>)}
          </NativeSelect>
        </div>
        {u && (
          <div className="space-y-2 text-sm">
            <p>Roles: <span className="font-medium">{u.roles.join(", ")}</span></p>
            <p className="font-mono text-xs text-muted-foreground">scope: {u.scope}</p>
            <ul className="flex flex-wrap gap-1">
              {u.caps.map((c) => <li key={c} className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px]">{c}</li>)}
            </ul>
          </div>
        )}
      </div>
      <div className="space-y-3">
        <div className="space-y-1">
          <Label htmlFor="ar-cap">GET /rbac/review/permissions/{"{action}"}/holders/</Label>
          <NativeSelect id="ar-cap" value={cap} onChange={(e) => setCap(e.target.value)} className="w-full">
            {capabilities.map((c) => <NativeSelectOption key={c} value={c}>{c}</NativeSelectOption>)}
          </NativeSelect>
        </div>
        <ul className="divide-y text-sm">
          {holders.length === 0 && <li className="py-2 text-muted-foreground">No holders.</li>}
          {holders.map((h) => (
            <li key={h.id} className="py-2">
              <span className="font-medium">{h.name}</span>
              <span className="block text-xs text-muted-foreground">via {h.roles.join(", ")}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
