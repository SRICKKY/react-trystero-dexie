import type { IconPack, IconPackId } from "./types";

export const ICON_PACKS: Record<IconPackId, IconPack> = {
  kubernetes: {
    id: "kubernetes",
    name: "Kubernetes",
    color: "official",
    licence: "CC-BY-4.0 (or Apache-2.0)",
    source: "https://github.com/kubernetes/community/tree/master/icons",
  },
  generic: {
    id: "generic",
    name: "Tech",
    color: "stroke",
    licence: "ISC (Lucide)",
    source: "https://lucide.dev",
  },
  stickers: {
    id: "stickers",
    name: "Stickers",
    color: "official",
    licence: "CC-BY-4.0 (Twemoji)",
    source: "https://github.com/jdecked/twemoji",
  },
  people: {
    id: "people",
    name: "People",
    color: "official",
    licence: "CC0-1.0 (Open Peeps by Pablo Stanley)",
    source: "https://www.openpeeps.com",
  },
  flags: {
    id: "flags",
    name: "Flags",
    color: "official",
    licence: "MIT (flag-icons)",
    source: "https://github.com/lipis/flag-icons",
  },
  logos: {
    id: "logos",
    name: "Tech logos",
    // Most logos keep their brand colour; black ones follow the stroke colour.
    color: "official",
    licence: "CC0-1.0 (Simple Icons), a few under MIT, Apache-2.0, BSD or CC-BY",
    source: "https://simpleicons.org",
    note: "Logos are trademarks of their owners and don't imply endorsement.",
  },
};

/** Packs in the order the library panel lists them. */
export const ICON_PACK_ORDER: IconPackId[] = [
  "generic",
  "stickers",
  "people",
  "logos",
  "flags",
  "kubernetes",
];
