"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  PlayCircle,
  AlertTriangle,
  CheckSquare,
  DollarSign,
  Settings,
  Shield,
  LayoutDashboard,
  LogOut,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { signOutUser } from "@/lib/auth-actions";

const navigation = [
  { name: "Overview", href: "/dashboard", icon: LayoutDashboard },
  { name: "Runs", href: "/dashboard/runs", icon: PlayCircle },
  { name: "Incidents", href: "/dashboard/incidents", icon: AlertTriangle },
  { name: "Approvals", href: "/dashboard/approvals", icon: CheckSquare },
  { name: "Costs", href: "/dashboard/costs", icon: DollarSign },
  { name: "Settings", href: "/dashboard/settings", icon: Settings },
];

interface SidebarProps {
  user: {
    name?: string | null;
    email?: string | null;
    image?: string | null;
  };
  openIncidentsCount?: number;
  pendingApprovalsCount?: number;
}

export function Sidebar({
  user,
  openIncidentsCount = 0,
  pendingApprovalsCount = 0,
}: SidebarProps) {
  const pathname = usePathname();
  const initials = (user.name || user.email || "U")
    .slice(0, 2)
    .toUpperCase();

  return (
    <aside className="sticky top-0 flex h-screen w-64 shrink-0 flex-col border-r border-border bg-card/60 backdrop-blur">
      {/* Brand */}
      <div className="flex h-16 items-center gap-3 border-b border-border px-6">
        <div className="flex h-8 w-8 items-center justify-center rounded-md border border-neutral-700 bg-neutral-900">
          <Shield className="h-4 w-4 text-neutral-100" />
        </div>
        <Link
          href="/"
          className="text-lg font-bold text-neutral-100 hover:opacity-80"
        >
          AgentAudit
        </Link>
      </div>

      {/* Navigation */}
      <div className="flex-1 space-y-1 px-3 py-6">
        <div className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Monitoring &amp; Governance
        </div>
        {navigation.map((item) => {
          const isActive =
            item.href === "/dashboard"
              ? pathname === "/dashboard"
              : pathname.startsWith(item.href);
          const Icon = item.icon;
          const showIncidentBadge =
            item.name === "Incidents" && openIncidentsCount > 0;
          const showApprovalBadge =
            item.name === "Approvals" && pendingApprovalsCount > 0;

          return (
            <Link
              key={item.name}
              href={item.href}
              className={cn(
                "flex items-center justify-between rounded-md px-3 py-2 text-sm font-medium transition-all active:scale-[0.98]",
                isActive
                  ? "bg-accent font-semibold text-accent-foreground"
                  : "text-muted-foreground hover:bg-accent/50 hover:text-foreground"
              )}
            >
              <span className="flex items-center gap-3">
                <Icon className="h-4 w-4" />
                <span>{item.name}</span>
              </span>
              {showIncidentBadge && (
                <span className="inline-flex min-w-5 items-center justify-center rounded-full border border-red-800/80 bg-red-950/80 px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-red-300">
                  {openIncidentsCount}
                </span>
              )}
              {showApprovalBadge && (
                <span className="inline-flex min-w-5 items-center justify-center rounded-full border border-amber-800/80 bg-amber-950/80 px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-amber-300">
                  {pendingApprovalsCount}
                </span>
              )}
            </Link>
          );
        })}
      </div>

      {/* User Profile & Sign Out */}
      <div className="space-y-3 border-t border-border p-4">
        <div className="flex items-center gap-3">
          {user.image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={user.image}
              alt={user.name || "User avatar"}
              className="h-8 w-8 rounded-full border border-neutral-700 object-cover"
              referrerPolicy="no-referrer"
            />
          ) : (
            <div className="flex h-8 w-8 items-center justify-center rounded-full border border-neutral-700 bg-neutral-800 text-xs font-medium text-neutral-200">
              {initials}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-foreground">
              {user.name || "User"}
            </p>
            <p className="truncate text-xs text-muted-foreground">
              {user.email || ""}
            </p>
          </div>
        </div>

        <form action={signOutUser}>
          <button
            type="submit"
            className="flex w-full items-center gap-2 rounded-md border border-neutral-800 bg-neutral-900/60 px-3 py-1.5 text-xs font-medium text-neutral-300 transition-colors hover:bg-neutral-800 hover:text-neutral-100"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign out</span>
          </button>
        </form>
      </div>
    </aside>
  );
}
