import type { Capability } from "@/lib/rbac/model";

export type NavItem = {
  title: string;
  href: string;
  icon: string; // lucide icon key, resolved client-side
  caps: Capability[];
};

export type NavGroup = { label: string; items: NavItem[] };

/** Navigation filtered by capability (RBAC-013 UI hints; server re-checks every page). */
export const NAV: NavGroup[] = [
  {
    label: "Control Tower",
    items: [
      { title: "Overview", href: "/dashboard", icon: "gauge", caps: ["ana.view"] },
      { title: "Live map & exceptions", href: "/dashboard/map", icon: "map", caps: ["fleet.view"] },
    ],
  },
  {
    label: "Orders (OMS)",
    items: [
      { title: "Orders", href: "/orders", icon: "package", caps: ["oms.view"] },
      { title: "New order", href: "/orders/new", icon: "plus", caps: ["oms.create"] },
      { title: "Address exceptions", href: "/orders/exceptions", icon: "map-pin-off", caps: ["oms.view_all_merchants"] },
      { title: "ATP stock", href: "/orders/atp", icon: "boxes", caps: ["oms.view"] },
    ],
  },
  {
    label: "Warehouse (WMS)",
    items: [
      { title: "Inventory", href: "/wms", icon: "warehouse", caps: ["wms.view"] },
      { title: "Receiving & put-away", href: "/wms/receiving", icon: "scan-line", caps: ["wms.receive"] },
      { title: "Waves & picking", href: "/wms/waves", icon: "waves", caps: ["wms.release_wave", "wms.pick"] },
      { title: "Packing & labels", href: "/wms/labels", icon: "tag", caps: ["wms.print_label"] },
      { title: "Cycle counts", href: "/wms/cycle-counts", icon: "clipboard-check", caps: ["wms.cycle_count", "wms.approve_variance"] },
      { title: "Inventory ledger", href: "/wms/ledger", icon: "book-open", caps: ["wms.view_cost", "audit.view", "wms.approve_variance"] },
    ],
  },
  {
    label: "Transport (TMS)",
    items: [
      { title: "Shipments", href: "/tms", icon: "truck", caps: ["tms.view"] },
      { title: "Route optimisation", href: "/tms/routing", icon: "route", caps: ["tms.plan_routes"] },
      { title: "Carrier tenders", href: "/tms/tenders", icon: "handshake", caps: ["tms.tender", "tms.respond_tender", "tms.approve_tender"] },
      { title: "Dock & yard", href: "/tms/dock", icon: "door-open", caps: ["tms.dock"] },
    ],
  },
  {
    label: "Last mile",
    items: [
      { title: "Routes & ePOD", href: "/last-mile", icon: "navigation", caps: ["lmd.view"] },
      { title: "NDR rescue queue", href: "/last-mile/ndr", icon: "phone-call", caps: ["lmd.view", "lmd.rescue_ndr"] },
    ],
  },
  {
    label: "Fleet",
    items: [
      { title: "Vehicles", href: "/fleet", icon: "bus", caps: ["fleet.view"] },
      { title: "DVIR & maintenance", href: "/fleet/maintenance", icon: "wrench", caps: ["fleet.view"] },
      { title: "Telematics alerts", href: "/fleet/alerts", icon: "siren", caps: ["fleet.view"] },
    ],
  },
  {
    label: "Returns (RMA)",
    items: [{ title: "Returns", href: "/rma", icon: "undo", caps: ["rma.view"] }],
  },
  {
    label: "Finance",
    items: [
      { title: "Finance overview", href: "/finance", icon: "landmark", caps: ["fin.audit_invoices", "fin.view_margin"] },
      { title: "Rate cards & quotes", href: "/finance/rating", icon: "calculator", caps: ["fin.view_buy_rates", "fin.view_sell_rates"] },
      { title: "Freight audit", href: "/finance/audit", icon: "file-search", caps: ["fin.audit_invoices", "fin.submit_invoice"] },
      { title: "COD reconciliation", href: "/finance/cod", icon: "banknote", caps: ["fin.cod_handover", "fin.bank_reconcile", "fin.settle", "fin.bank_deposit_slip"] },
      { title: "Settlements", href: "/finance/settlements", icon: "receipt", caps: ["fin.settle", "fin.view_own_payouts"] },
    ],
  },
  {
    label: "Governance",
    items: [
      { title: "Roles & policies", href: "/admin/rbac", icon: "shield", caps: ["rbac.view", "rbac.view_team"] },
      { title: "Access review", href: "/admin/access-review", icon: "user-search", caps: ["rbac.view"] },
      { title: "JIT elevation", href: "/admin/jit", icon: "timer", caps: ["rbac.jit_request", "rbac.jit_approve"] },
      { title: "Audit log", href: "/admin/audit", icon: "scroll-text", caps: ["audit.view"] },
      { title: "Notifications", href: "/admin/notifications", icon: "bell", caps: ["rbac.manage"] },
    ],
  },
  {
    label: "Field apps",
    items: [
      { title: "Warehouse RF (PWA)", href: "/rf", icon: "scan-barcode", caps: ["wms.pick", "wms.receive"] },
      { title: "Driver app (PWA)", href: "/driver", icon: "smartphone", caps: ["lmd.execute_stop"] },
    ],
  },
];
