/**
 * RBAC model mirrored from SRS §4.2 / §4.3.
 *
 * IMPORTANT (RBAC-013, RBAC-020): this is a *UI rendering hint* model. In
 * production the capability list is fetched from
 * GET /api/v1/auth/me/capabilities/ and the Django backend remains the sole
 * authoritative enforcement point. The Next.js server (DAL / Server Actions)
 * re-checks every capability independently — never trust the client.
 */

/** Domain action vocabulary (RBAC-003): CRUD + explicit workflow verbs. */
export const CAPABILITIES = [
  // OMS
  "oms.view",
  "oms.create",
  "oms.confirm",
  "oms.cancel",
  "oms.override_credit_hold",
  "oms.view_all_merchants",
  // WMS
  "wms.view",
  "wms.receive",
  "wms.putaway",
  "wms.pick",
  "wms.pack",
  "wms.print_label",
  "wms.release_wave",
  "wms.cycle_count",
  "wms.propose_adjustment",
  "wms.approve_variance",
  "wms.approve_high_variance",
  "wms.quarantine",
  "wms.release_quarantine",
  "wms.view_cost",
  // TMS
  "tms.view",
  "tms.plan_routes",
  "tms.tender",
  "tms.approve_tender",
  "tms.respond_tender",
  "tms.push_milestone",
  "tms.dock",
  // Last-mile
  "lmd.view",
  "lmd.execute_stop",
  "lmd.assign_routes",
  "lmd.rescue_ndr",
  "lmd.escalate_ndr",
  "lmd.convert_rto",
  "lmd.review_geofence",
  // Fleet
  "fleet.view",
  "fleet.manage",
  "fleet.submit_dvir",
  "fleet.review_dvir",
  "fleet.telemetry",
  // RMA
  "rma.view",
  "rma.create",
  "rma.approve",
  "rma.receive",
  "rma.inspect",
  "rma.dispose",
  "rma.witness_scrap",
  // Finance & COD
  "fin.view",
  "fin.view_buy_rates",
  "fin.view_sell_rates",
  "fin.view_margin",
  "fin.edit_rate_cards",
  "fin.audit_invoices",
  "fin.approve_invoice_payment",
  "fin.dispute_invoice",
  "fin.submit_invoice",
  "fin.cod_capture",
  "fin.cod_handover",
  "fin.bank_deposit_slip",
  "fin.bank_reconcile",
  "fin.settle",
  "fin.view_own_wallet",
  "fin.view_own_payouts",
  // Analytics
  "ana.view",
  "ana.export",
  // RBAC & governance
  "rbac.view",
  "rbac.manage",
  "rbac.view_team",
  "rbac.jit_request",
  "rbac.jit_approve",
  "rbac.manage_portal_users",
  "audit.view",
  "platform.tenants",
] as const;

export type Capability = (typeof CAPABILITIES)[number];

export type RoleSlug =
  | "platform_super_admin"
  | "tenant_admin"
  | "regional_ops_director"
  | "warehouse_manager"
  | "inventory_controller"
  | "floor_operator"
  | "fleet_dispatch_manager"
  | "delivery_driver"
  | "hub_cashier"
  | "bank_reconciler"
  | "freight_cod_auditor"
  | "rate_card_editor"
  | "cs_ndr_agent"
  | "shipper_merchant"
  | "external_carrier"
  | "auditor"
  | "rma_receiving_operator"
  | "scrap_witness";

export type Role = {
  slug: RoleSlug;
  name: string;
  /** Default JSONB constraint shown in governance UI (SRS §4.3). */
  constraint: string;
  capabilities: Capability[];
  mfaRequired: boolean;
  isSystem: boolean;
  delegatable: boolean;
  /** Fields stripped by RoleFieldAccessMixin (RBAC-012 anti-BOPLA). */
  maskedFields: MaskedField[];
  /** Which app surface this role lands on after login. */
  home: string;
};

/** Field groups that are stripped from payloads for roles lacking access. */
export type MaskedField =
  | "carrier_buy_rate"
  | "gross_margin"
  | "unit_cost"
  | "fraud_score"
  | "order_total"
  | "consignee_phone";

const VIEW_ALL: Capability[] = [
  "oms.view",
  "wms.view",
  "tms.view",
  "lmd.view",
  "fleet.view",
  "rma.view",
  "fin.view",
  "ana.view",
];

export const ROLES: Record<RoleSlug, Role> = {
  platform_super_admin: {
    slug: "platform_super_admin",
    name: "Platform Super Admin",
    constraint: "global (break-glass audited)",
    capabilities: [...VIEW_ALL, "platform.tenants", "rbac.view", "rbac.manage", "audit.view", "fin.view_margin", "fin.view_buy_rates", "fin.view_sell_rates", "wms.view_cost", "ana.export"],
    mfaRequired: true,
    isSystem: true,
    delegatable: false,
    maskedFields: [],
    home: "/dashboard",
  },
  tenant_admin: {
    slug: "tenant_admin",
    name: "Tenant Admin",
    constraint: 'tenant_id = "$tenant"',
    capabilities: [...VIEW_ALL, "rbac.view", "rbac.manage", "rbac.jit_approve", "audit.view", "fin.view_buy_rates", "fin.view_sell_rates", "ana.export", "oms.view_all_merchants"],
    mfaRequired: true,
    isSystem: true,
    delegatable: false,
    maskedFields: [],
    home: "/dashboard",
  },
  regional_ops_director: {
    slug: "regional_ops_director",
    name: "Regional Ops Director",
    constraint: 'warehouse__region_id__in = "$regions"',
    capabilities: [...VIEW_ALL, "oms.override_credit_hold", "oms.view_all_merchants", "wms.approve_variance", "wms.approve_high_variance", "tms.approve_tender", "lmd.escalate_ndr", "fin.view_margin", "fin.view_buy_rates", "fin.view_sell_rates", "rbac.jit_request", "rbac.jit_approve", "ana.export", "wms.view_cost"],
    mfaRequired: false,
    isSystem: true,
    delegatable: true,
    maskedFields: [],
    home: "/dashboard",
  },
  warehouse_manager: {
    slug: "warehouse_manager",
    name: "Warehouse Manager",
    constraint: 'warehouse_id__in = "$warehouses"',
    capabilities: ["oms.view", "oms.view_all_merchants", "wms.view", "wms.receive", "wms.putaway", "wms.pick", "wms.pack", "wms.print_label", "wms.release_wave", "wms.approve_variance", "wms.quarantine", "wms.release_quarantine", "wms.view_cost", "tms.view", "tms.dock", "lmd.view", "rma.view", "rma.approve", "rma.receive", "rma.inspect", "rma.dispose", "fin.view", "ana.view", "rbac.view_team"],
    mfaRequired: true,
    isSystem: true,
    delegatable: true,
    maskedFields: ["carrier_buy_rate", "gross_margin", "fraud_score"],
    home: "/wms",
  },
  inventory_controller: {
    slug: "inventory_controller",
    name: "Inventory Controller",
    constraint: 'warehouse_id__in = "$warehouses"',
    capabilities: ["oms.view", "wms.view", "wms.cycle_count", "wms.propose_adjustment", "wms.quarantine", "ana.view"],
    mfaRequired: false,
    isSystem: true,
    delegatable: false,
    maskedFields: ["carrier_buy_rate", "gross_margin", "fraud_score", "order_total"],
    home: "/wms/cycle-counts",
  },
  floor_operator: {
    slug: "floor_operator",
    name: "Warehouse Floor Operator",
    constraint: 'warehouse_id = "$wh", zone_id__in = "$zones"',
    capabilities: ["wms.view", "wms.receive", "wms.putaway", "wms.pick", "wms.pack", "wms.print_label", "rma.receive"],
    mfaRequired: false,
    isSystem: true,
    delegatable: false,
    maskedFields: ["carrier_buy_rate", "gross_margin", "unit_cost", "fraud_score", "order_total", "consignee_phone"],
    home: "/rf",
  },
  fleet_dispatch_manager: {
    slug: "fleet_dispatch_manager",
    name: "Fleet & Dispatch Manager",
    constraint: 'branch_id__in = "$branches"',
    capabilities: ["oms.view", "oms.view_all_merchants", "wms.view", "tms.view", "tms.plan_routes", "tms.tender", "tms.dock", "lmd.view", "lmd.assign_routes", "lmd.review_geofence", "fleet.view", "fleet.manage", "fleet.review_dvir", "fleet.telemetry", "fin.view", "fin.view_buy_rates", "ana.view"],
    mfaRequired: false,
    isSystem: true,
    delegatable: true,
    maskedFields: ["gross_margin", "fraud_score"],
    home: "/tms",
  },
  delivery_driver: {
    slug: "delivery_driver",
    name: "Delivery Driver / Courier",
    constraint: 'driver_id = "$user", status IN active',
    capabilities: ["lmd.execute_stop", "fleet.submit_dvir", "fin.cod_capture", "fin.view_own_wallet"],
    mfaRequired: false,
    isSystem: true,
    delegatable: false,
    maskedFields: ["carrier_buy_rate", "gross_margin", "unit_cost", "fraud_score"],
    home: "/driver",
  },
  hub_cashier: {
    slug: "hub_cashier",
    name: "Hub Cashier",
    constraint: 'hub_id = "$hub"',
    capabilities: ["lmd.view", "fin.view", "fin.cod_handover", "fin.bank_deposit_slip"],
    mfaRequired: false,
    isSystem: true,
    delegatable: false,
    maskedFields: ["carrier_buy_rate", "gross_margin", "fraud_score"],
    home: "/finance/cod",
  },
  bank_reconciler: {
    slug: "bank_reconciler",
    name: "Bank Deposit Reconciler",
    constraint: 'tenant_id = "$tenant"',
    capabilities: ["fin.view", "fin.bank_reconcile"],
    mfaRequired: true,
    isSystem: true,
    delegatable: false,
    maskedFields: ["carrier_buy_rate", "gross_margin"],
    home: "/finance/cod",
  },
  freight_cod_auditor: {
    slug: "freight_cod_auditor",
    name: "Finance & Freight Auditor",
    constraint: 'tenant_id = "$tenant"',
    capabilities: ["oms.view", "oms.view_all_merchants", "wms.view", "tms.view", "lmd.view", "fin.view", "fin.view_buy_rates", "fin.view_sell_rates", "fin.view_margin", "fin.audit_invoices", "fin.approve_invoice_payment", "fin.dispute_invoice", "fin.bank_reconcile", "fin.settle", "ana.view", "ana.export"],
    mfaRequired: true,
    isSystem: true,
    delegatable: false,
    maskedFields: [],
    home: "/finance",
  },
  rate_card_editor: {
    slug: "rate_card_editor",
    name: "Carrier Rate Card Editor",
    constraint: 'tenant_id = "$tenant"',
    capabilities: ["fin.view", "fin.view_buy_rates", "fin.view_sell_rates", "fin.edit_rate_cards"],
    mfaRequired: true,
    isSystem: true,
    delegatable: false,
    maskedFields: [],
    home: "/finance/rating",
  },
  cs_ndr_agent: {
    slug: "cs_ndr_agent",
    name: "Customer Service / NDR Agent",
    constraint: 'tenant_id = "$tenant"',
    capabilities: ["oms.view", "oms.create", "oms.view_all_merchants", "wms.view", "tms.view", "lmd.view", "lmd.rescue_ndr", "rma.view", "rma.create", "rma.approve"],
    mfaRequired: false,
    isSystem: true,
    delegatable: false,
    maskedFields: ["carrier_buy_rate", "gross_margin", "unit_cost", "fraud_score"],
    home: "/last-mile/ndr",
  },
  shipper_merchant: {
    slug: "shipper_merchant",
    name: "Shipper / Merchant Portal User",
    constraint: 'merchant_id = "$merchant"',
    capabilities: ["oms.view", "oms.create", "oms.confirm", "oms.cancel", "wms.view", "tms.view", "lmd.view", "rma.view", "rma.create", "fin.view", "fin.view_sell_rates", "fin.view_own_payouts", "rbac.manage_portal_users"],
    mfaRequired: false,
    isSystem: true,
    delegatable: false,
    maskedFields: ["carrier_buy_rate", "gross_margin", "unit_cost", "fraud_score"],
    home: "/orders",
  },
  external_carrier: {
    slug: "external_carrier",
    name: "External Carrier / 3PL Partner",
    constraint: 'carrier_id = "$carrier"',
    capabilities: ["tms.view", "tms.respond_tender", "tms.push_milestone", "fin.view", "fin.submit_invoice"],
    mfaRequired: false,
    isSystem: true,
    delegatable: false,
    maskedFields: ["gross_margin", "unit_cost", "fraud_score", "order_total"],
    home: "/tms/tenders",
  },
  auditor: {
    slug: "auditor",
    name: "External / Internal Auditor",
    constraint: 'tenant_id = "$tenant" (view only)',
    capabilities: [...VIEW_ALL, "audit.view", "rbac.view", "fin.view_buy_rates", "fin.view_sell_rates", "fin.view_margin", "oms.view_all_merchants", "wms.view_cost"],
    mfaRequired: true,
    isSystem: true,
    delegatable: false,
    maskedFields: [],
    home: "/admin/audit",
  },
  rma_receiving_operator: {
    slug: "rma_receiving_operator",
    name: "RMA Receiving Operator",
    constraint: 'warehouse_id__in = "$warehouses"',
    capabilities: ["rma.view", "rma.receive", "rma.inspect", "wms.view"],
    mfaRequired: false,
    isSystem: true,
    delegatable: false,
    maskedFields: ["carrier_buy_rate", "gross_margin", "fraud_score"],
    home: "/rma",
  },
  scrap_witness: {
    slug: "scrap_witness",
    name: "Scrap Destruction Witness",
    constraint: 'warehouse_id__in = "$warehouses"',
    capabilities: ["rma.view", "rma.witness_scrap"],
    mfaRequired: false,
    isSystem: true,
    delegatable: false,
    maskedFields: ["carrier_buy_rate", "gross_margin"],
    home: "/rma",
  },
};

export type SodRule = {
  id: string;
  name: string;
  enforcement: "STATIC_SSD" | "DYNAMIC_DSD";
  conflictingRoles: RoleSlug[];
  maxCardinality: number;
  isLocked: boolean;
};

/** RBAC-006: four locked, pre-seeded SSD rules + one tenant DSD rule. */
export const SOD_RULES: SodRule[] = [
  { id: "ssd-1", name: "Hub Cashier ⊥ Bank Deposit Reconciler", enforcement: "STATIC_SSD", conflictingRoles: ["hub_cashier", "bank_reconciler"], maxCardinality: 1, isLocked: true },
  { id: "ssd-2", name: "Rate Card Editor ⊥ Freight Invoice Payment Approver", enforcement: "STATIC_SSD", conflictingRoles: ["rate_card_editor", "freight_cod_auditor"], maxCardinality: 1, isLocked: true },
  { id: "ssd-3", name: "Inventory Cycle Counter ⊥ Variance Adjustment Approver", enforcement: "STATIC_SSD", conflictingRoles: ["inventory_controller", "warehouse_manager"], maxCardinality: 1, isLocked: true },
  { id: "ssd-4", name: "RMA Receiving Operator ⊥ Scrap Destruction Witness", enforcement: "STATIC_SSD", conflictingRoles: ["rma_receiving_operator", "scrap_witness"], maxCardinality: 1, isLocked: true },
  { id: "dsd-1", name: "Dispatch ⊥ Customer Service (one per session)", enforcement: "DYNAMIC_DSD", conflictingRoles: ["fleet_dispatch_manager", "cs_ndr_agent"], maxCardinality: 1, isLocked: false },
];

/** RBAC-005: would granting `roles` to one user violate any STATIC_SSD rule? */
export function findSsdViolations(roles: RoleSlug[]): SodRule[] {
  return SOD_RULES.filter(
    (r) =>
      r.enforcement === "STATIC_SSD" &&
      r.conflictingRoles.filter((c) => roles.includes(c)).length > r.maxCardinality,
  );
}

/** RBAC-007: may `next` be activated alongside the currently active role? */
export function dsdConflict(active: RoleSlug, next: RoleSlug): SodRule | undefined {
  return SOD_RULES.find(
    (r) =>
      r.enforcement === "DYNAMIC_DSD" &&
      r.conflictingRoles.includes(active) &&
      r.conflictingRoles.includes(next) &&
      active !== next,
  );
}

export type Scope = {
  tenantId: string;
  regionIds?: string[];
  warehouseIds?: string[];
  zoneIds?: string[];
  branchIds?: string[];
  hubId?: string;
  merchantId?: string;
  carrierId?: string;
  driverId?: string;
};

export type DemoUser = {
  id: string;
  name: string;
  email: string;
  title: string;
  roles: RoleSlug[];
  scope: Scope;
  persona: string;
  interface: string;
};

export const TENANT_ID = "tnt_01HNX";

/** Fictional demo identities — one per persona in SRS §2.2. */
export const DEMO_USERS: DemoUser[] = [
  { id: "usr_superadmin", name: "Avery Quinn", email: "avery@nexuslogix.example", title: "Platform Super Admin", roles: ["platform_super_admin"], scope: { tenantId: "*" }, persona: "Platform Super Admin", interface: "Desktop web" },
  { id: "usr_tadmin", name: "Morgan Ellis", email: "morgan@acme3pl.example", title: "Tenant Admin", roles: ["tenant_admin"], scope: { tenantId: TENANT_ID }, persona: "Tenant Admin", interface: "Desktop web" },
  { id: "usr_director", name: "Riya Kapoor", email: "riya@acme3pl.example", title: "Regional Ops Director, West", roles: ["regional_ops_director"], scope: { tenantId: TENANT_ID, regionIds: ["reg_west"], warehouseIds: ["wh_mum", "wh_pun"] }, persona: "Regional Ops Director", interface: "Desktop / tablet" },
  { id: "usr_whmgr", name: "Daniel Okafor", email: "daniel@acme3pl.example", title: "Warehouse Manager, Mumbai DC", roles: ["warehouse_manager"], scope: { tenantId: TENANT_ID, warehouseIds: ["wh_mum"] }, persona: "Warehouse Manager", interface: "Desktop / tablet" },
  { id: "usr_invctl", name: "Sofia Marin", email: "sofia@acme3pl.example", title: "Inventory Controller", roles: ["inventory_controller"], scope: { tenantId: TENANT_ID, warehouseIds: ["wh_mum"] }, persona: "Inventory Controller", interface: "Desktop / RF handheld" },
  { id: "usr_floor", name: "Arjun Mehta", email: "arjun@acme3pl.example", title: "Floor Operator, Zone A/B", roles: ["floor_operator"], scope: { tenantId: TENANT_ID, warehouseIds: ["wh_mum"], zoneIds: ["z_a", "z_b"] }, persona: "Warehouse Floor Operator", interface: "Rugged handheld PWA" },
  { id: "usr_dispatch", name: "Lena Fischer", email: "lena@acme3pl.example", title: "Fleet & Dispatch Manager / CS backup", roles: ["fleet_dispatch_manager", "cs_ndr_agent"], scope: { tenantId: TENANT_ID, branchIds: ["br_mum"] }, persona: "Fleet & Dispatch Manager", interface: "Desktop + live map" },
  { id: "usr_cashier", name: "Tomás Rivera", email: "tomas@acme3pl.example", title: "Hub Cashier, Andheri Hub", roles: ["hub_cashier"], scope: { tenantId: TENANT_ID, hubId: "hub_andheri" }, persona: "Hub Cashier", interface: "Desktop + scanner" },
  { id: "usr_driver", name: "Kiran Rao", email: "kiran@acme3pl.example", title: "Delivery Driver", roles: ["delivery_driver"], scope: { tenantId: TENANT_ID, driverId: "drv_kiran", hubId: "hub_andheri" }, persona: "Delivery Driver / Courier", interface: "Mobile PWA (offline-first)" },
  { id: "usr_finance", name: "Hannah Brooks", email: "hannah@acme3pl.example", title: "Finance & Freight Auditor", roles: ["freight_cod_auditor"], scope: { tenantId: TENANT_ID }, persona: "Finance & Freight Auditor", interface: "Desktop web" },
  { id: "usr_cs", name: "Yusuf Demir", email: "yusuf@acme3pl.example", title: "CS / NDR Agent", roles: ["cs_ndr_agent"], scope: { tenantId: TENANT_ID }, persona: "Customer Service / NDR Agent", interface: "Desktop web" },
  { id: "usr_merchant", name: "Chloé Martin", email: "ops@lumenstore.example", title: "Lumen Store — Ops", roles: ["shipper_merchant"], scope: { tenantId: TENANT_ID, merchantId: "mer_lumen" }, persona: "Shipper / Merchant Portal", interface: "Web portal" },
  { id: "usr_carrier", name: "Ravi Shah", email: "dispatch@swiftline.example", title: "SwiftLine Freight — Dispatch", roles: ["external_carrier"], scope: { tenantId: TENANT_ID, carrierId: "car_swift" }, persona: "External Carrier / 3PL", interface: "Web portal / EDI" },
  { id: "usr_auditor", name: "Grace Liu", email: "grace@audit.example", title: "External Auditor", roles: ["auditor"], scope: { tenantId: TENANT_ID }, persona: "External / Internal Auditor", interface: "Desktop web (read-only)" },
];

export function getDemoUser(id: string): DemoUser | undefined {
  return DEMO_USERS.find((u) => u.id === id);
}

export function capabilitiesFor(role: RoleSlug): Set<Capability> {
  return new Set(ROLES[role].capabilities);
}
