import { describe, expect, it } from "vitest";
import { redactSecrets } from "./redact";

describe("redactSecrets", () => {
  it("masks Google API keys, GitHub tokens, Slack tokens, JWTs, and DB connection strings", () => {
    const googleKey = ["AIzaSyD", "9xK2mP4qR8tV1wX3yZ5aB7cD9eF0gH1"].join("-");
    const ghClassic = ["ghp", "1234567890abcdefghijklmnopqrstuv"].join("_");
    const ghFine = ["github", "pat", "11ABCDEFG0123456789", "abcdefghijklmnopqr"].join("_");
    const slackBot = ["xoxb", "123456789012", "1234567890123", "abcdefghijklmnopqrstuvwx"].join("-");
    const jwt =
      "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U";
    const pgUrl = "postgres://admin:supersecret@db.example.com:5432/prod?ssl=true";
    const mysqlUrl = "mysql://root:p@ssw0rd@mysql.internal:3306/app";
    const mongoUrl = "mongodb+srv://appuser:s3cr3tPass@cluster0.mongodb.net/db";

    const input = {
      googleKey,
      ghClassic,
      ghFine,
      slackBot,
      jwt,
      pgUrl,
      mysqlUrl,
      mongoUrl,
      nested: [
        `Authorization: Bearer ${jwt}`,
        `Connect using ${pgUrl}`,
      ],
    };

    const output = redactSecrets(input) as typeof input;
    expect(output.googleKey).toBe("[REDACTED]");
    expect(output.ghClassic).toBe("[REDACTED]");
    expect(output.ghFine).toBe("[REDACTED]");
    expect(output.slackBot).toBe("[REDACTED]");
    expect(output.jwt).toBe("[REDACTED]");
    expect(output.pgUrl).toBe("[REDACTED]");
    expect(output.mysqlUrl).toBe("[REDACTED]");
    expect(output.mongoUrl).toBe("[REDACTED]");
    expect(output.nested[0]).not.toContain(jwt);
    expect(output.nested[1]).not.toContain("supersecret");
  });

  it("masks sensitive object keys and preserves ordinary text without mangling", () => {
    const input = {
      api_key: "plain-value",
      summary:
        "Analyzed 42 events across v1.2.3 and https://example.com/docs/api-v2.json with 0 errors.",
      notes: "User asked about postgres://localhost/app without credentials.",
      metrics: { latencyMs: 125, ok: true, tags: ["prod", "v2.0.1"] },
    };

    const output = redactSecrets(input) as typeof input;
    expect(output.api_key).toBe("[REDACTED]");
    expect(output.summary).toBe(input.summary);
    expect(output.notes).toBe(input.notes);
    expect(output.metrics).toEqual(input.metrics);
  });
});
