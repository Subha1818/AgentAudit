declare module "drizzle-orm/neon-http" {
  export function drizzle<TSchema extends Record<string, unknown> = Record<string, never>>(
    client: unknown,
    config?: { schema?: TSchema; logger?: boolean }
  ): unknown;
}
