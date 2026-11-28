import fs from "node:fs";
import path from "node:path";
import { config as loadEnv } from "dotenv";
import { neon } from "@neondatabase/serverless";

loadEnv({ path: path.resolve(process.cwd(), ".env.local") });
loadEnv({ path: path.resolve(process.cwd(), ".env") });

const filePath = process.argv[2];
if (!filePath) {
  console.error("Usage: node scripts/apply-sql.mjs <path-to-sql-file>");
  process.exit(1);
}

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("DATABASE_URL is not set");
  process.exit(1);
}

const resolved = path.resolve(process.cwd(), filePath);
const rawSql = fs.readFileSync(resolved, "utf8");
const statements = rawSql
  .split("--> statement-breakpoint")
  .map((s) => s.trim())
  .filter(Boolean);

const sql = neon(databaseUrl);

async function main() {
  console.log(`Applying ${statements.length} statement(s) from ${filePath}...`);
  for (let i = 0; i < statements.length; i++) {
    const stmt = statements[i];
    await sql.query(stmt);
    console.log(`  [${i + 1}/${statements.length}] OK`);
  }
  console.log("Migration SQL applied successfully.");
}

main().catch((err) => {
  console.error("Failed to apply SQL:", err);
  process.exit(1);
});
