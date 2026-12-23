import type { SketchElement } from "../../types/element";

/**
 * Element links. One `link` field holds either a web address
 * (`https://example.com`) or a link to another element on the same board
 * (`#element=<id>`). The server accepts the same two forms
 * (`editor/schema.rs`) and refuses anything else, such as `javascript:`.
 */

export const ELEMENT_LINK_PREFIX = "#element=";
/** Longest link the server keeps (`ELEMENT_LINK_MAX`). */
export const LINK_MAX_LENGTH = 2048;

const WEB_PROTOCOLS = new Set(["http:", "https:", "mailto:"]);

export type ParsedLink =
  { kind: "element"; elementId: string } | { kind: "web"; url: string };

/** `#element=<id>` for an element. */
export function elementLink(elementId: string): string {
  return `${ELEMENT_LINK_PREFIX}${elementId}`;
}

/**
 * The element id in `#element=<id>`, or in an http(s) address ending in
 * that hash (a copied "link to object"); otherwise null.
 */
export function linkedElementId(
  link: string | null | undefined,
): string | null {
  if (!link) return null;
  let hash: string;
  if (link.startsWith("#")) {
    hash = link;
  } else if (/^https?:\/\//i.test(link)) {
    try {
      hash = new URL(link).hash;
    } catch {
      return null;
    }
  } else {
    return null;
  }
  if (!hash.startsWith(ELEMENT_LINK_PREFIX)) return null;
  let id: string;
  try {
    id = decodeURIComponent(hash.slice(ELEMENT_LINK_PREFIX.length));
  } catch {
    return null;
  }
  return id && !/\s/.test(id) ? id : null;
}

/** An address the browser may open: http(s) or mailto, with a host for web. */
function safeWebUrl(value: string): string | null {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (!WEB_PROTOCOLS.has(url.protocol)) return null;
  if (url.protocol !== "mailto:" && !url.hostname) return null;
  return url.href;
}

/** What a stored link points at, or null for one that must not be opened. */
export function parseLink(link: string | null | undefined): ParsedLink | null {
  if (!link) return null;
  if (link.startsWith("#")) {
    const elementId = linkedElementId(link);
    return elementId ? { kind: "element", elementId } : null;
  }
  const url = safeWebUrl(link);
  return url ? { kind: "web", url } : null;
}

/** Whether the server will accept `link` as an element's link. */
export function isAllowedLink(link: string): boolean {
  return link.length <= LINK_MAX_LENGTH && parseLink(link) !== null;
}

/**
 * Turn what someone typed or pasted into a link to save, or explain why not.
 * Adds `https://` when there's no protocol; a pasted SketchFlow address of
 * an element on this board (`…#element=<id>`) becomes `#element=<id>`.
 */
export function normalizeLinkInput(
  input: string,
  currentBoardUrl?: string,
): { ok: true; link: string } | { ok: false; error: string } {
  const value = input.trim();
  if (!value) return { ok: false, error: "Enter a web address." };
  if (value.length > LINK_MAX_LENGTH) {
    return { ok: false, error: "That address is too long." };
  }
  if (value.startsWith("#")) {
    const id = linkedElementId(value);
    return id
      ? { ok: true, link: elementLink(id) }
      : { ok: false, error: "Element links look like #element=<id>." };
  }
  const id = linkedElementId(value);
  if (id && currentBoardUrl && sameBoard(value, currentBoardUrl)) {
    return { ok: true, link: elementLink(id) };
  }
  const hasProtocol = /^[a-z][a-z\d+.-]*:/i.test(value);
  if (hasProtocol && !/^(https?|mailto):/i.test(value)) {
    return {
      ok: false,
      error: "Only web (http, https) and email (mailto) links can be added.",
    };
  }
  const url = safeWebUrl(hasProtocol ? value : `https://${value}`);
  if (!url || (!hasProtocol && !url.includes("."))) {
    return { ok: false, error: "That doesn't look like a web address." };
  }
  if (url.length > LINK_MAX_LENGTH) {
    return { ok: false, error: "That address is too long." };
  }
  return { ok: true, link: url };
}

function sameBoard(a: string, b: string): boolean {
  try {
    const left = new URL(a);
    const right = new URL(b);
    return left.origin === right.origin && left.pathname === right.pathname;
  } catch {
    return false;
  }
}

/** Query parameters that start a mode rather than show the board. */
const TRANSIENT_PARAMS = ["present", "setup"];

/**
 * The shareable address of an element: this board's address (keeping a
 * live room such as `?room=`) with `#element=<id>`.
 */
export function shareableElementUrl(
  elementId: string,
  location: Pick<Location, "origin" | "pathname" | "search"> = window.location,
): string {
  const params = new URLSearchParams(location.search);
  for (const key of TRANSIENT_PARAMS) params.delete(key);
  const search = params.toString();
  return `${location.origin}${location.pathname}${search ? `?${search}` : ""}${elementLink(encodeURIComponent(elementId))}`;
}

/** The element a `#element=<id>` address hash names, or null. */
export function elementIdFromHash(hash: string): string | null {
  return hash.startsWith(ELEMENT_LINK_PREFIX) ? linkedElementId(hash) : null;
}

/** How a link reads in a preview: the address, or what the element says. */
export function linkDestinationLabel(
  link: string,
  elements: ReadonlyMap<string, SketchElement>,
): string {
  const parsed = parseLink(link);
  if (!parsed) return link;
  if (parsed.kind === "web") {
    return parsed.url.replace(/^mailto:/, "").replace(/^https?:\/\//, "");
  }
  const target = elements.get(parsed.elementId);
  return target ? elementLabel(target, elements) : "Missing element";
}

const TYPE_NAMES: Record<SketchElement["type"], string> = {
  rectangle: "Rectangle",
  ellipse: "Ellipse",
  diamond: "Diamond",
  line: "Line",
  arrow: "Arrow",
  freehand: "Drawing",
  text: "Text",
  image: "Image",
  note: "Note",
  frame: "Frame",
  embed: "Embed",
  svg: "Icon",
};

/** The element's type as people say it. */
export function elementTypeName(element: SketchElement): string {
  if (element.type === "svg" && !element.icon) return "SVG";
  return TYPE_NAMES[element.type];
}

/** A short text for an element: its words, name or type. */
export function elementLabel(
  element: SketchElement,
  elements?: ReadonlyMap<string, SketchElement>,
): string {
  const text = elementText(element, elements);
  const trimmed = text.replace(/\s+/g, " ").trim();
  if (!trimmed) return elementTypeName(element);
  return trimmed.length > 48 ? `${trimmed.slice(0, 47)}…` : trimmed;
}

function elementText(
  element: SketchElement,
  elements?: ReadonlyMap<string, SketchElement>,
): string {
  switch (element.type) {
    case "text":
    case "note":
      return element.text;
    case "frame":
      return element.name;
    case "svg":
      return element.icon?.id.split("/").pop()?.replace(/[-_]/g, " ") ?? "";
    case "embed":
      return element.url;
    default: {
      if (!elements) return "";
      for (const other of elements.values()) {
        if (other.type === "text" && other.containerId === element.id) {
          return other.text;
        }
      }
      // A box grouped with free text, such as an entity: its top line of
      // text is the title.
      if (element.groupId) {
        let title: { y: number; text: string } | null = null;
        for (const other of elements.values()) {
          if (
            other.type === "text" &&
            !other.containerId &&
            other.groupId === element.groupId &&
            other.text.trim() &&
            (!title || other.y < title.y)
          ) {
            title = { y: other.y, text: other.text };
          }
        }
        if (title) return title.text;
      }
      return "";
    }
  }
}

/** Point copied internal links at the copies, after ids are re-minted. */
export function remapElementLink(
  link: string | null | undefined,
  idMap: ReadonlyMap<string, string>,
): string | null | undefined {
  const target = link?.startsWith("#") ? linkedElementId(link) : null;
  const next = target ? idMap.get(target) : undefined;
  return next ? elementLink(next) : link;
}
