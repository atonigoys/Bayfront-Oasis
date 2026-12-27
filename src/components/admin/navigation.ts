import {
  Banknote,
  CalendarDays,
  CalendarHeart,
  ChartColumn,
  ClipboardClock,
  FileText,
  Globe,
  History,
  LayoutDashboard,
  type LucideIcon,
  Receipt,
  Settings,
  UserCog,
  Users,
  UtensilsCrossed,
  Wallet,
} from "lucide-react";

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Match the path exactly (used for the overview at /admin). */
  end?: boolean;
  /** Visible to administrators only. */
  adminOnly?: boolean;
}

export interface NavGroup {
  label: string | null;
  adminOnly?: boolean;
  items: NavItem[];
}

/**
 * The dashboard's sections. Staff see daily operations; administrators also
 * see finance and administration. The database enforces the same split.
 */
export const navGroups: NavGroup[] = [
  {
    label: null,
    items: [
      { to: "/admin", label: "Overview", icon: LayoutDashboard, end: true },
      { to: "/admin/reservations", label: "Reservations", icon: CalendarDays },
      { to: "/admin/sales", label: "Sales", icon: Receipt },
      { to: "/admin/customers", label: "Customers", icon: Users },
      { to: "/admin/menu", label: "Menu", icon: UtensilsCrossed },
      { to: "/admin/packages", label: "Event packages", icon: CalendarHeart },
    ],
  },
  {
    label: "Finance",
    adminOnly: true,
    items: [
      { to: "/admin/analytics", label: "Revenue analytics", icon: ChartColumn, adminOnly: true },
      { to: "/admin/financials", label: "Financial performance", icon: Wallet, adminOnly: true },
      { to: "/admin/expenses", label: "Expenses", icon: Banknote, adminOnly: true },
      { to: "/admin/reports", label: "Reports", icon: FileText, adminOnly: true },
    ],
  },
  {
    label: "Administration",
    adminOnly: true,
    items: [
      { to: "/admin/website", label: "Website", icon: Globe, adminOnly: true },
      { to: "/admin/staff", label: "Staff", icon: UserCog, adminOnly: true },
      { to: "/admin/hours", label: "Staff hours", icon: ClipboardClock, adminOnly: true },
      { to: "/admin/audit", label: "Audit log", icon: History, adminOnly: true },
      { to: "/admin/settings", label: "Settings", icon: Settings, adminOnly: true },
    ],
  },
];

export function visibleNavGroups(isAdmin: boolean): NavGroup[] {
  return navGroups
    .filter((group) => isAdmin || !group.adminOnly)
    .map((group) => ({ ...group, items: group.items.filter((item) => isAdmin || !item.adminOnly) }))
    .filter((group) => group.items.length > 0);
}
