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
} from "lucide-react";
import { cn } from "@/lib/utils";

const navigation = [
  { name: "Overview", href: "/dashboard", icon: LayoutDashboard },
  { name: "Runs", href: "/dashboard/runs", icon: PlayCircle },
  { name: "Incidents", href: "/dashboard/incidents", icon: AlertTriangle },
  { name: "Approvals", href: "/dashboard/approvals", icon: CheckSquare },
  { name: "Costs", href: "/dashboard/costs", icon: DollarSign },
  { name: "Settings", href: "/dashboard/settings", icon: Settings },
];

export function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="sticky top-0 flex h-screen w-64 shrink-0 flex-col border-r border-border bg-card/60 backdrop-blur">
      {/* Brand */}
      <div className="flex h-16 items-center gap-3 border-b border-border px-6">
        <div className="flex h-8 w-8 items-center justify-center rounded-md border border-neutral-700 bg-neutral-900">
          <Shield className="h-4 w-4 text-neutral-100" />
        </div>
        <Link href="/" className="text-lg font-bold text-neutral-100 hover:opacity-80">
          AgentAudit
        </Link>
      </div>

      {/* Navigation */}
      <div className="flex-1 space-y-1 px-3 py-6">
        <div className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Monitoring & Governance
        </div>
        {navigation.map((item) => {
          const isActive =
            item.href === "/dashboard" ? pathname === "/dashboard" : pathname.startsWith(item.href);
          const Icon = item.icon;

          return (
            <Link
              key={item.name}
              href={item.href}
              className={cn(
                "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                isActive
                  ? "bg-accent font-semibold text-accent-foreground"
                  : "text-muted-foreground hover:bg-accent/50 hover:text-foreground"
              )}
            >
              <Icon className="h-4 w-4" />
              <span>{item.name}</span>
            </Link>
          );
        })}
      </div>

      {/* Footer Info */}
      <div className="border-t border-border p-4">
        <div className="rounded-lg border border-neutral-800 bg-neutral-900/60 p-3">
          <p className="text-xs font-medium text-neutral-300">Environment</p>
          <div className="mt-1 flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            <span className="text-xs text-neutral-400">Production Guard Active</span>
          </div>
        </div>
      </div>
    </aside>
  );
}
