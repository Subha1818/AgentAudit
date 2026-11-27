import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { ensureUserProject } from "@/lib/projects";
import { Sidebar } from "@/components/sidebar";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/");
  }

  const project = await ensureUserProject(session.user.id);

  return (
    <div className="flex min-h-screen bg-background">
      <Sidebar user={session.user} />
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
