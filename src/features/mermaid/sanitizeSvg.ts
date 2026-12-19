import DOMPurify from "dompurify";
import { SVG_ELEMENT_MAX } from "../../types/element";

function hasUnsafeUrl(value: string): boolean {
  const urls = value.matchAll(/url\(([^)]*)\)/gi);
  for (const match of urls) {
    const target = match[1]?.trim().replace(/^['"]|['"]$/g, "");
    if (target && !target.startsWith("#")) return true;
  }
  return false;
}

function hasUnsafeCss(value: string): boolean {
  return (
    /@import|expression\s*\(|javascript:/i.test(value) ||
    hasUnsafeUrl(value)
  );
}

export function sanitizeSvg(source: string): string {
  if (!source || source.length > SVG_ELEMENT_MAX) {
    throw new Error("The rendered SVG is empty or too large to import.");
  }

  const clean = DOMPurify.sanitize(source, {
    USE_PROFILES: { svg: true, svgFilters: true },
    // <use> repeats a shape already in the SVG (flags draw their stars with
    // it); the href check below drops any reference that is not "#…".
    ADD_TAGS: ["use"],
    ADD_ATTR: ["href"],
    FORBID_TAGS: [
      "a",
      "embed",
      "foreignObject",
      "iframe",
      "image",
      "object",
      "script",
    ],
  });
  const parsed = new DOMParser().parseFromString(clean, "image/svg+xml");
  const root = parsed.documentElement;
  if (
    root.localName.toLowerCase() !== "svg" ||
    parsed.querySelector("parsererror") ||
    root.namespaceURI !== "http://www.w3.org/2000/svg"
  ) {
    throw new Error("Mermaid produced invalid SVG output.");
  }

  const nodes = [root, ...Array.from(root.querySelectorAll("*"))];
  if (nodes.length > 50_000) {
    throw new Error("The rendered diagram contains too many SVG nodes.");
  }
  for (const node of nodes) {
    for (const attribute of Array.from(node.attributes)) {
      const name = attribute.name.toLowerCase();
      const value = attribute.value.trim();
      if (name.startsWith("on")) {
        node.removeAttribute(attribute.name);
      } else if (
        /javascript:/i.test(value) ||
        hasUnsafeUrl(value)
      ) {
        node.removeAttribute(attribute.name);
      } else if (name === "href" || name === "xlink:href") {
        if (value && !value.startsWith("#")) {
          node.removeAttribute(attribute.name);
        }
      } else if (name === "style" && hasUnsafeCss(value)) {
        node.removeAttribute(attribute.name);
      }
    }

    if (node.localName.toLowerCase() === "style") {
      if (hasUnsafeCss(node.textContent ?? "")) node.remove();
    }
  }

  return new XMLSerializer().serializeToString(root);
}
