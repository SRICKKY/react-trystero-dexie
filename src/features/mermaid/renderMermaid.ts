import { MERMAID_SOURCE_MAX } from "../../types/element";
import { sanitizeSvg } from "./sanitizeSvg";

export type MermaidTheme = "default" | "neutral" | "dark" | "forest" | "base";

export interface MermaidRenderOptions {
  theme?: MermaidTheme;
  timeoutMs?: number;
}

export interface MermaidRenderResult {
  svg: string;
  diagramType: string;
}

export class MermaidRenderError extends Error {
  readonly line?: number;

  constructor(message: string) {
    super(message);
    this.name = "MermaidRenderError";
    this.line = Number(/line\s+(\d+)/i.exec(message)?.[1]) || undefined;
  }
}

let renderId = 0;
let renderQueue: Promise<void> = Promise.resolve();
let layoutsRegistered = false;

export function stripMermaidFence(source: string): string {
  return source
    .replace(/^\uFEFF/, "")
    .trim()
    .replace(/^```(?:mermaid)?\s*\r?\n([\s\S]*?)\r?\n```\s*$/i, "$1")
    .trim();
}

async function renderUnqueued(
  source: string,
  options: MermaidRenderOptions,
): Promise<MermaidRenderResult> {
  const { default: mermaid } = await import("mermaid");
  const { default: elkLayouts } = await import("@mermaid-js/layout-elk");
  if (!layoutsRegistered) {
    mermaid.registerLayoutLoaders(elkLayouts);
    layoutsRegistered = true;
  }
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: "strict",
    suppressErrorRendering: true,
    theme: options.theme ?? "default",
    htmlLabels: false,
    flowchart: { htmlLabels: false },
  });

  await document.fonts?.ready;
  const metadata = await mermaid.parse(source);
  if (!metadata) throw new MermaidRenderError("Mermaid could not parse this diagram.");
  const rendered = await mermaid.render(
    `sketchflow-mermaid-${++renderId}`,
    source,
  );
  return {
    svg: sanitizeSvg(rendered.svg),
    diagramType: metadata.diagramType,
  };
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: number | undefined;
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => {
      timer = window.setTimeout(
        () => reject(new MermaidRenderError("Mermaid rendering timed out.")),
        timeoutMs,
      );
    }),
  ]).finally(() => {
    if (timer !== undefined) window.clearTimeout(timer);
  });
}

export function renderMermaid(
  input: string,
  options: MermaidRenderOptions = {},
): Promise<MermaidRenderResult> {
  const source = stripMermaidFence(input);
  if (!source) {
    return Promise.reject(new MermaidRenderError("Enter Mermaid diagram code."));
  }
  if (source.length > MERMAID_SOURCE_MAX) {
    return Promise.reject(
      new MermaidRenderError(
        `Mermaid source exceeds the ${MERMAID_SOURCE_MAX.toLocaleString()} character limit.`,
      ),
    );
  }

  const task = renderQueue.then(() => renderUnqueued(source, options));
  renderQueue = task.then(
    () => undefined,
    () => undefined,
  );
  return withTimeout(task, options.timeoutMs ?? 10_000).catch((error: unknown) => {
    if (error instanceof MermaidRenderError) throw error;
    const message = error instanceof Error ? error.message : String(error);
    throw new MermaidRenderError(message);
  });
}
