/**
 * React `cache()` wrappers so auth() and ensureUserProject() are called at
 * most once per server request, even when layout and page both import them.
 */
import { cache } from "react";
import { auth } from "@/auth";
import { ensureUserProject } from "@/lib/projects";

export const getSession = cache(async () => {
  return auth();
});

export const getProject = cache(async (userId: string) => {
  return ensureUserProject(userId);
});
