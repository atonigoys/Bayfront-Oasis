import { Bell, ExternalLink, FlaskConical, LogOut, Menu, Moon, Sun, UserRound } from "lucide-react";
import * as React from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent } from "@/components/ui/dialog";
import { LoadingBlock } from "@/components/ui/display";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Tooltip,
} from "@/components/ui/menus";
import { useAuth, useProfile } from "@/features/auth/AuthProvider";
import { useBusinessSettings } from "@/features/content/api";
import {
  useMarkNotificationsRead,
  useNotifications,
  useUnreadNotificationCount,
} from "@/features/notifications/api";
import { BRAND, roleLabels } from "@/lib/constants";
import { timeAgo } from "@/lib/dates";
import { setTheme, useTheme } from "@/lib/theme";
import { cn, initials } from "@/lib/utils";
import { visibleNavGroups } from "./navigation";
import { displayUsername } from "@/lib/usernames";

function Wordmark({ className }: { className?: string }) {
  return (
    <Link to="/admin" className={cn("flex items-center gap-3", className)} aria-label={`${BRAND.name} Management, overview`}>
      <img src={BRAND.emblem} alt="" width={48} height={48} className="size-12 shrink-0 rounded-full ring-1 ring-gold/40 ring-offset-2 ring-offset-espresso" />
      <span className="min-w-0 flex-1">
        <img src={BRAND.wordmarkLight} alt="" width={1400} height={272} className="block h-auto w-full" />
        <span className="mt-1.5 block text-xs font-medium text-gold">Management</span>
      </span>
    </Link>
  );
}

function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  const { isAdmin } = useAuth();
  const groups = visibleNavGroups(isAdmin);
  return (
    <nav aria-label="Dashboard" className="scrollbar-quiet flex-1 overflow-y-auto border-t border-ivory/10 px-3 pb-6 pt-5">
      {groups.map((group, index) => (
        <div key={group.label ?? index} className={cn(index > 0 && "mt-5 border-t border-ivory/10 pt-5")}>
          {group.label ? <p className="mb-2 px-3 text-xs font-medium text-gold/80">{group.label}</p> : null}
          <ul className="space-y-0.5">
            {group.items.map((item) => (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  end={item.end}
                  onClick={onNavigate}
                  className={({ isActive }) =>
                    cn(
                      "group relative flex items-center gap-3 rounded-sm px-3 py-2 text-sm transition-colors duration-200",
                      isActive
                        ? "bg-gold/15 font-medium text-[#f0dcb4] before:absolute before:inset-y-2 before:left-0 before:w-[3px] before:rounded-full before:bg-gold [&_svg]:text-gold"
                        : "text-ivory/80 hover:bg-ivory/[0.07] hover:text-ivory [&_svg]:text-ivory/55",
                    )
                  }
                >
                  <item.icon className="size-[18px] shrink-0 transition-colors duration-200 group-hover:text-gold" strokeWidth={1.75} aria-hidden />
                  {item.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function NotificationBell() {
  const navigate = useNavigate();
  const [open, setOpen] = React.useState(false);
  const unread = useUnreadNotificationCount();
  const list = useNotifications({ limit: 8 });
  const markRead = useMarkNotificationsRead();
  const count = unread.data ?? 0;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label={count > 0 ? `Notifications, ${count} unread` : "Notifications"}>
          <Bell aria-hidden />
          {count > 0 ? (
            <span className="tnum absolute right-1 top-1 grid min-w-[18px] place-items-center rounded-full bg-danger px-1 text-[11px] font-semibold leading-[18px] text-white">
              {count > 99 ? "99+" : count}
            </span>
          ) : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(22rem,calc(100vw-1.5rem))] p-0">
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <p className="text-sm font-semibold text-charcoal">Notifications</p>
          {count > 0 ? (
            <button
              type="button"
              className="text-[13px] text-gold-deep hover:underline"
              onClick={() => markRead.mutate(undefined)}
              disabled={markRead.isPending}
            >
              Mark all as read
            </button>
          ) : null}
        </div>
        <div className="scrollbar-quiet max-h-80 overflow-y-auto">
          {list.isPending ? (
            <LoadingBlock className="min-h-24" />
          ) : !list.data || list.data.length === 0 ? (
            <p className="px-4 py-8 text-center text-[13px] text-muted">Nothing new. Reservation requests from the website appear here.</p>
          ) : (
            <ul className="divide-y divide-line">
              {list.data.map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    className="flex w-full gap-3 px-4 py-3 text-left transition-colors hover:bg-ivory"
                    onClick={() => {
                      if (!n.read_at) markRead.mutate(n.id);
                      setOpen(false);
                      if (n.link) navigate(n.link);
                    }}
                  >
                    <span
                      className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.read_at ? "bg-transparent" : "bg-gold")}
                      aria-hidden
                    />
                    <span className="min-w-0">
                      <span className={cn("block text-sm text-charcoal", !n.read_at && "font-medium")}>
                        {n.title}
                        {!n.read_at ? <span className="sr-only"> (unread)</span> : null}
                      </span>
                      {n.body ? <span className="mt-0.5 block text-[13px] leading-snug text-muted">{n.body}</span> : null}
                      <span className="mt-1 block text-xs text-faint">{timeAgo(n.created_at)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="border-t border-line p-1">
          <Link
            to="/admin/notifications"
            onClick={() => setOpen(false)}
            className="block rounded-sm px-3 py-2 text-center text-[13px] text-charcoal hover:bg-sand"
          >
            See all notifications
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function ThemeToggle() {
  const dark = useTheme() === "dark";
  const label = dark ? "Switch to light mode" : "Switch to dark mode";
  return (
    <Tooltip label={label} side="bottom">
      <Button variant="ghost" size="icon" aria-label={label} onClick={() => setTheme(dark ? "light" : "dark")}>
        {dark ? <Sun aria-hidden /> : <Moon aria-hidden />}
      </Button>
    </Tooltip>
  );
}

function UserMenu() {
  const profile = useProfile();
  const { signOut } = useAuth();
  const navigate = useNavigate();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="flex items-center gap-2.5 rounded-sm py-1 pl-1 pr-2 text-left transition-colors hover:bg-sand"
          aria-label={`Account menu for ${profile.full_name || displayUsername(profile.email)}`}
        >
          <span className="on-dark grid size-9 place-items-center rounded-full bg-espresso text-xs font-semibold text-gold ring-1 ring-gold/50 ring-offset-2 ring-offset-white in-data-[theme=dark]:ring-offset-[#211913]" aria-hidden>
            {initials(profile.full_name || displayUsername(profile.email))}
          </span>
          <span className="hidden min-w-0 sm:block">
            <span className="block max-w-40 truncate text-[13px] font-medium leading-tight text-charcoal">
              {profile.full_name || displayUsername(profile.email)}
            </span>
            <span className="block text-xs leading-tight text-muted">{roleLabels[profile.role]}</span>
          </span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-56">
        <div className="px-2.5 py-2">
          <p className="truncate text-sm font-medium text-charcoal">{profile.full_name || "Unnamed"}</p>
          <p className="truncate text-xs text-muted">{displayUsername(profile.email)}</p>
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => navigate("/admin/account")}>
          <UserRound aria-hidden />
          Your account
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => window.open("/", "_blank", "noopener")}>
          <ExternalLink aria-hidden />
          View the website
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={async () => {
            await signOut();
            navigate("/admin/login", { replace: true });
          }}
        >
          <LogOut aria-hidden />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The dashboard frame: dark sidebar, top bar, and the current page. */
export function AdminLayout() {
  const [menuOpen, setMenuOpen] = React.useState(false);
  const { isAdmin } = useAuth();
  const { settings } = useBusinessSettings();
  const location = useLocation();

  // Start each page at the top.
  React.useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [location.pathname]);

  return (
    <div className="min-h-dvh bg-ivory lg:grid lg:grid-cols-[17rem_minmax(0,1fr)]">
      <aside className="on-dark admin-sidebar no-print sticky top-0 hidden h-dvh flex-col lg:flex">
        <Wordmark className="px-6 pb-6 pt-7" />
        <SidebarNav />
      </aside>

      <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        <SheetContent side="left" width="max-w-[17.5rem]" className="on-dark admin-sidebar [&>button]:text-ivory/70 [&>button]:hover:bg-walnut [&>button]:hover:text-ivory" aria-describedby={undefined}>
          <Wordmark className="pb-7 pl-6 pr-14 pt-7" />
          <SidebarNav onNavigate={() => setMenuOpen(false)} />
        </SheetContent>
      </Sheet>

      <div className="flex min-w-0 flex-col">
        <header className="no-print sticky top-0 z-30 flex h-16 items-center gap-2 border-b border-line bg-white/90 px-3 backdrop-blur-sm sm:px-6 lg:px-8">
          <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setMenuOpen(true)} aria-label="Open the menu">
            <Menu aria-hidden />
          </Button>
          <span className="flex min-w-0 items-center gap-2 lg:hidden">
            <img src={BRAND.emblem} alt="" width={32} height={32} className="size-8 shrink-0" />
            <img src={BRAND.wordmark} alt={BRAND.name} width={1400} height={272} className="h-auto max-h-6 w-auto min-w-0 in-data-[theme=dark]:hidden" />
            <img src={BRAND.wordmarkLight} alt={BRAND.name} width={1400} height={272} className="hidden h-auto max-h-6 w-auto min-w-0 in-data-[theme=dark]:block" />
          </span>
          <div className="ml-auto flex shrink-0 items-center gap-1">
            <ThemeToggle />
            <NotificationBell />
            <UserMenu />
          </div>
        </header>

        {settings.sample_data_loaded ? (
          <div className="no-print flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-warning/20 bg-warning-wash px-4 py-2 text-[13px] text-warning sm:px-6 lg:px-8">
            <FlaskConical className="size-4 shrink-0" aria-hidden />
            <span>
              <strong className="font-semibold">Sample data is loaded.</strong> Figures and lists include demonstration
              records, not real business.
            </span>
            {isAdmin ? (
              <Link to="/admin/settings#sample-data" className="font-medium underline underline-offset-2">
                Manage sample data
              </Link>
            ) : null}
          </div>
        ) : null}

        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <div className="mx-auto w-full max-w-[100rem]">
            <React.Suspense fallback={<LoadingBlock className="min-h-[50vh]" />}>
              <Outlet />
            </React.Suspense>
          </div>
        </main>
      </div>
    </div>
  );
}
