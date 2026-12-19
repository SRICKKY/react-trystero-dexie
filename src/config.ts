/**
 * Where "Sign up" and "Create a workspace" lead: SketchFlow's paid
 * workspaces. Set VITE_SKETCHFLOW_URL to point them somewhere else.
 */
export const SKETCHFLOW_URL = (
  import.meta.env.VITE_SKETCHFLOW_URL ?? "https://sketchflow.online"
).replace(/\/+$/, "");

export const CREATE_WORKSPACE_URL = `${SKETCHFLOW_URL}/register?callbackUrl=%2Fworkspaces%2Fnew`;
