/**
 * Where "Save to Cloud" and "Create a workspace" lead: SketchFlow's paid
 * workspaces. Set VITE_SKETCHFLOW_URL to point them somewhere else.
 */
export const SKETCHFLOW_URL = (
  import.meta.env.VITE_SKETCHFLOW_URL ?? "https://sketchflow.online"
).replace(/\/+$/, "");

export const CREATE_WORKSPACE_URL = `${SKETCHFLOW_URL}/register?callbackUrl=%2Fworkspaces%2Fnew`;

/**
 * TURN servers relay a live session when browsers can't connect directly
 * (strict firewalls, some mobile networks, some browser and OS settings).
 * Without them, those people can't join. Set VITE_TURN_URLS to one or more
 * comma-separated turn:/turns: URLs, with VITE_TURN_USERNAME and
 * VITE_TURN_CREDENTIAL.
 */
export const TURN_SERVERS = (() => {
  const urls = (import.meta.env.VITE_TURN_URLS ?? "")
    .split(",")
    .map((url: string) => url.trim())
    .filter(Boolean);
  if (urls.length === 0) return [];
  return [
    {
      urls,
      username: import.meta.env.VITE_TURN_USERNAME || undefined,
      credential: import.meta.env.VITE_TURN_CREDENTIAL || undefined,
    },
  ];
})();
