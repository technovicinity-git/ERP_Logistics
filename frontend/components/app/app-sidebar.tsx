"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BellIcon,
  BookOpenIcon,
  BoxesIcon,
  BanknoteIcon,
  BusIcon,
  CalculatorIcon,
  ClipboardCheckIcon,
  DoorOpenIcon,
  FileSearchIcon,
  GaugeIcon,
  HandshakeIcon,
  LandmarkIcon,
  MapIcon,
  MapPinOffIcon,
  NavigationIcon,
  PackageIcon,
  PhoneCallIcon,
  PlusIcon,
  ReceiptIcon,
  RouteIcon,
  ScanBarcodeIcon,
  ScanLineIcon,
  ScrollTextIcon,
  ShieldIcon,
  SirenIcon,
  SmartphoneIcon,
  TagIcon,
  TimerIcon,
  TruckIcon,
  Undo2Icon,
  UserSearchIcon,
  WarehouseIcon,
  WavesIcon,
  WrenchIcon,
  type LucideIcon,
} from "lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from "@/components/ui/sidebar";
import type { NavGroup } from "@/lib/nav";

const ICONS: Record<string, LucideIcon> = {
  gauge: GaugeIcon,
  map: MapIcon,
  package: PackageIcon,
  plus: PlusIcon,
  "map-pin-off": MapPinOffIcon,
  boxes: BoxesIcon,
  warehouse: WarehouseIcon,
  "scan-line": ScanLineIcon,
  waves: WavesIcon,
  tag: TagIcon,
  "clipboard-check": ClipboardCheckIcon,
  "book-open": BookOpenIcon,
  truck: TruckIcon,
  route: RouteIcon,
  handshake: HandshakeIcon,
  "door-open": DoorOpenIcon,
  navigation: NavigationIcon,
  "phone-call": PhoneCallIcon,
  bus: BusIcon,
  wrench: WrenchIcon,
  siren: SirenIcon,
  undo: Undo2Icon,
  landmark: LandmarkIcon,
  calculator: CalculatorIcon,
  "file-search": FileSearchIcon,
  banknote: BanknoteIcon,
  receipt: ReceiptIcon,
  shield: ShieldIcon,
  "user-search": UserSearchIcon,
  timer: TimerIcon,
  "scroll-text": ScrollTextIcon,
  bell: BellIcon,
  "scan-barcode": ScanBarcodeIcon,
  smartphone: SmartphoneIcon,
};

export function AppSidebar({ groups, footer }: { groups: NavGroup[]; footer: React.ReactNode }) {
  const pathname = usePathname();
  const allHrefs = groups.flatMap((g) => g.items.map((i) => i.href));
  // Longest matching prefix wins so /orders/new doesn't also light up /orders.
  const active = allHrefs
    .filter((h) => pathname === h || pathname.startsWith(h + "/"))
    .sort((a, b) => b.length - a.length)[0];

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <Link href="/dashboard" className="flex items-center gap-2 rounded-md px-2 py-1.5">
          <span className="grid size-7 shrink-0 place-items-center rounded-md bg-primary text-primary-foreground">
            <TruckIcon className="size-4" aria-hidden />
          </span>
          <span className="truncate font-semibold group-data-[collapsible=icon]:hidden">NexusLogix</span>
        </Link>
      </SidebarHeader>
      <SidebarContent>
        {groups.map((g) => (
          <SidebarGroup key={g.label}>
            <SidebarGroupLabel>{g.label}</SidebarGroupLabel>
            <SidebarMenu>
              {g.items.map((item) => {
                const Icon = ICONS[item.icon] ?? PackageIcon;
                return (
                  <SidebarMenuItem key={item.href}>
                    <SidebarMenuButton
                      isActive={item.href === active}
                      tooltip={item.title}
                      render={<Link href={item.href} />}
                    >
                      <Icon aria-hidden />
                      <span>{item.title}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroup>
        ))}
      </SidebarContent>
      <SidebarFooter>{footer}</SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
