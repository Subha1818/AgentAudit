import { redirect } from "next/navigation";
import { after } from "next/server";
import { and, eq, gt, isNull, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { approvals, incidents } from "@/db/schema";
import { getSession, getProject } from "@/lib/session";
import { expireStaleApprovals } from "@/lib/approvals";
import { advanceDemoRun, filterDemoRunIds } from "@/lib/demo/driver";
import { Sidebar } from "@/components/sidebar";

export const maxDuration = 60;

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getSession();
  if (!session?.user?.id) {
    redirect("/");
  }

  const project = await getProject(session.user.id);

  let openIncidentsCount = 0;
  let pendingApprovalsCount = 0;
  try {
    const expiredRunIds = await expireStaleApprovals(project.id);
    if (expiredRunIds.length > 0) {
      const demoRunIds = await filterDemoRunIds(project.id, expiredRunIds);
      if (demoRunIds.length > 0) {
        after(async () => {
          for (const runId of demoRunIds) {
            try {
              await advanceDemoRun(runId, project.id);
            } catch (err) {
              console.error("Failed to advance expired demo run:", err);
            }
          }
        });
      }
    }
    const [[incRow], [apprRow]] = await Promise.all([
      db
        .select({
          count: sql<number>`count(*)::int`,
        })
        .from(incidents)
        .where(
          and(eq(incidents.projectId, project.id), eq(incidents.status, "open"))
        ),
      db
        .select({
          count: sql<number>`count(*)::int`,
        })
        .from(approvals)
        .where(
          and(
            eq(approvals.projectId, project.id),
            eq(approvals.status, "pending"),
            or(isNull(approvals.expiresAt), gt(approvals.expiresAt, new Date()))
          )
        ),
    ]);
    openIncidentsCount = incRow?.count ?? 0;
    pendingApprovalsCount = apprRow?.count ?? 0;
  } catch {
    openIncidentsCount = 0;
    pendingApprovalsCount = 0;
  }

  return (
    <div className="flex min-h-screen bg-background">
      <Sidebar
        user={session.user}
        openIncidentsCount={openIncidentsCount}
        pendingApprovalsCount={pendingApprovalsCount}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 items-center justify-between border-b border-border bg-card/20 px-6 backdrop-blur">
          <div className="text-sm font-medium text-muted-foreground">
            Audit Workspace /{" "}
            <span className="text-foreground">{project.name}</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center rounded-md border border-neutral-800 bg-neutral-900 px-2.5 py-1 text-xs text-neutral-300">
              v0.1.0-alpha
            </span>
          </div>
        </header>
        <main className="flex-1 overflow-y-auto p-6 sm:p-8">{children}</main>
      </div>
    </div>
  );
}
