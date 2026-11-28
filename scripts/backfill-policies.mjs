import path from "node:path";
import { config as loadEnv } from "dotenv";

loadEnv({ path: path.resolve(process.cwd(), ".env.local") });
loadEnv({ path: path.resolve(process.cwd(), ".env") });

async function main() {
  const { db } = await import("../src/db/index.ts");
  const { projects } = await import("../src/db/schema.ts");
  const { seedDefaultPolicies } = await import("../src/lib/policy/seed.ts");

  const allProjects = await db.select({ id: projects.id, name: projects.name }).from(projects);
  console.log(`Seeding default policies for ${allProjects.length} project(s)...`);

  for (const project of allProjects) {
    await seedDefaultPolicies(project.id);
    console.log(`  Seeded: ${project.name} (${project.id})`);
  }

  console.log("Done.");
}

main().catch((err) => {
  console.error("Backfill policies failed:", err);
  process.exit(1);
});
