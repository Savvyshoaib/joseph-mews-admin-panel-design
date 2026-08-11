import { useEffect, useState, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import logoWhite from "../../../assets/images/JM_Core_White@3x.png";
import {
  Activity,
  Building2,
  Calculator,
  CreditCard,
  FileText,
  LayoutDashboard,
  Menu,
  MessageSquare,
  PanelLeft,
  PanelLeftClose,
  Radar,
  Settings,
  Users,
  UserCircle2,
  LogOut,
  Landmark,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/contexts/AuthContext";
import { roleLabel } from "@/permissions/can";
import type { Resource } from "@/permissions/can";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

const SIDEBAR_COLLAPSED_KEY = "jm-admin-sidebar-collapsed";

function SidebarBrand({ collapsed }: { collapsed?: boolean }) {
  if (collapsed) {
    return (
      <Link
        href="/"
        aria-label="Joseph Mews"
        className="flex size-9 items-center justify-center rounded-sm text-foreground transition-colors hover:bg-sidebar-accent"
      >
        <span className="font-serif text-3xl leading-none tracking-tight">J</span>
      </Link>
    );
  }

  return (
    <Link href="/" className="min-w-0 space-y-1" aria-label="Joseph Mews home">
      <img
        src={logoWhite}
        alt="Joseph Mews"
        className="h-8 w-auto max-w-[13rem] object-contain object-left sm:h-18"
      />
      <p className="label-eyebrow">Admin</p>
    </Link>
  );
}

const navItems: {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  resource: Resource;
}[] = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard, resource: "dashboard" },
  { href: "/investors", label: "Investors", icon: UserCircle2, resource: "investors" },
  { href: "/properties", label: "Properties", icon: Building2, resource: "properties" },
  { href: "/developments", label: "Developments", icon: Landmark, resource: "developments" },
  { href: "/enquiries", label: "Enquiries", icon: MessageSquare, resource: "enquiries" },
  { href: "/signals", label: "Intent Signals", icon: Radar, resource: "signals" },
  { href: "/payments", label: "Payments", icon: CreditCard, resource: "payments" },
  { href: "/assumptions", label: "Calculations & Assumptions", icon: Calculator, resource: "assumptions" },
  { href: "/content", label: "Content", icon: FileText, resource: "content" },
  { href: "/users", label: "Users & Roles", icon: Users, resource: "users" },
  { href: "/activity", label: "Activity Log", icon: Activity, resource: "activity" },
  { href: "/settings", label: "Settings", icon: Settings, resource: "settings" },
];

function NavLinks({
  onNavigate,
  pathname,
  collapsed,
}: {
  onNavigate?: () => void;
  pathname: string;
  collapsed?: boolean;
}) {
  const { canAccessNav } = useAuth();
  return (
    <nav className={cn("flex flex-col gap-0.5", collapsed ? "px-1.5" : "px-2")}>
      {navItems
        .filter((item) => canAccessNav(item.resource))
        .map((item) => {
          const active =
            item.href === "/"
              ? pathname === "/"
              : pathname === item.href || pathname.startsWith(`${item.href}/`);
          const Icon = item.icon;
          const link = (
            <Link
              href={item.href}
              onClick={onNavigate}
              aria-label={item.label}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex items-center rounded-sm text-sm transition-colors duration-150",
                collapsed ? "justify-center px-0 py-2.5" : "gap-2.5 px-3 py-2",
                active
                  ? "bg-sidebar-accent text-sidebar-accent-foreground"
                  : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground",
              )}
            >
              <Icon className="size-4 shrink-0 opacity-80" />
              {!collapsed && <span className="truncate">{item.label}</span>}
            </Link>
          );

          if (!collapsed) return <div key={item.href}>{link}</div>;

          return (
            <Tooltip key={item.href}>
              <TooltipTrigger asChild>{link}</TooltipTrigger>
              <TooltipContent side="right" sideOffset={10}>
                {item.label}
              </TooltipContent>
            </Tooltip>
          );
        })}
    </nav>
  );
}

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "1";
  } catch {
    return false;
  }
}

export function AdminShell({ children }: { children: ReactNode }) {
  const [location, setLocation] = useLocation();
  const { user, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(readCollapsed);

  useEffect(() => {
    try {
      localStorage.setItem(SIDEBAR_COLLAPSED_KEY, collapsed ? "1" : "0");
    } catch {
      /* ignore */
    }
  }, [collapsed]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mobileOpen]);

  const signOut = async () => {
    await logout();
    setLocation("/login");
  };

  return (
    <div className="flex min-h-dvh bg-background text-foreground">
      {/* Desktop sidebar — sticky so it stays fixed while content scrolls */}
      <aside
        data-admin-sidebar
        className={cn(
          "sticky top-0 z-40 hidden h-dvh shrink-0 flex-col border-r border-sidebar-border bg-sidebar transition-[width] duration-200 ease-out lg:flex",
          collapsed ? "w-16" : "w-68",
        )}
      >
        <div
          className={cn(
            "flex shrink-0 border-b border-sidebar-border",
            collapsed
              ? "flex-col items-center gap-2 px-2 py-3"
              : "items-center justify-between gap-2 px-4 py-4",
          )}
        >
          <SidebarBrand collapsed={collapsed} />
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="size-8 shrink-0"
                onClick={() => setCollapsed((c) => !c)}
                aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
                aria-expanded={!collapsed}
              >
                {collapsed ? (
                  <PanelLeft className="size-4" />
                ) : (
                  <PanelLeftClose className="size-4" />
                )}
              </Button>
            </TooltipTrigger>
            <TooltipContent side="right" sideOffset={8}>
              {collapsed ? "Expand sidebar" : "Collapse sidebar"}
            </TooltipContent>
          </Tooltip>
        </div>

        <div className="flex-1 overflow-y-auto overflow-x-hidden py-3">
          <NavLinks pathname={location} collapsed={collapsed} />
        </div>

        <div
          className={cn(
            "shrink-0 border-t border-sidebar-border",
            collapsed ? "p-2 space-y-2" : "p-4 space-y-3",
          )}
        >
          {!collapsed && (
            <>
              <div>
                <p className="truncate text-sm font-medium">{user?.name}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {user ? roleLabel(user.role) : ""}
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                className="w-full justify-start gap-2"
                onClick={signOut}
              >
                <LogOut className="size-3.5" />
                Sign out
              </Button>
            </>
          )}
          {collapsed && (
            <div className="flex flex-col items-center gap-2">
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="outline"
                    size="icon"
                    className="size-8"
                    onClick={signOut}
                    aria-label="Sign out"
                  >
                    <LogOut className="size-3.5" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="right" sideOffset={10}>
                  Sign out
                </TooltipContent>
              </Tooltip>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            className="absolute inset-0 bg-background/60 transition-opacity"
            aria-label="Close navigation"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="absolute inset-y-0 left-0 z-10 flex w-[min(18rem,85vw)] flex-col overflow-hidden border-r border-sidebar-border bg-sidebar shadow-xl">
            <div className="flex shrink-0 items-center justify-between border-b border-sidebar-border px-4 py-4">
              <SidebarBrand />
              <Button
                variant="ghost"
                size="icon"
                className="shrink-0"
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation"
              >
                <X className="size-4" />
              </Button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden py-3">
              <NavLinks pathname={location} onNavigate={() => setMobileOpen(false)} />
            </div>
            <div className="shrink-0 space-y-3 border-t border-sidebar-border p-4">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{user?.name}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {user ? roleLabel(user.role) : ""}
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                className="w-full justify-start gap-2"
                onClick={signOut}
              >
                <LogOut className="size-3.5" />
                Sign out
              </Button>
            </div>
          </aside>
        </div>
      )}

      <div className="flex min-w-0 w-full flex-1 flex-col">
        <header className="sticky top-0 z-40 flex w-full items-center gap-3 border-b border-border bg-background/90 px-4 py-3 backdrop-blur supports-[backdrop-filter]:bg-background/80 lg:px-8">
          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden"
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation"
          >
            <Menu className="size-5" />
          </Button>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm text-muted-foreground">
              <span className="sm:hidden">Joseph Mews Admin</span>
              <span className="hidden sm:inline">
                Operational control for the Joseph Mews Investor Platform
              </span>
            </p>
          </div>
          <div className="hidden min-w-0 text-right sm:block">
            <p className="truncate text-sm font-medium">{user?.name}</p>
            <p className="truncate text-xs text-muted-foreground">{user?.email}</p>
          </div>
        </header>
        <main className="w-full min-w-0 max-w-full flex-1 overflow-x-hidden px-4 py-6 sm:px-6 lg:px-8 lg:py-8">{children}</main>
      </div>
    </div>
  );
}
