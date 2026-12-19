export type IconPackId =
  "kubernetes" | "generic" | "logos" | "stickers" | "people" | "flags";

/** One icon in the lightweight index loaded with the library panel. */
export interface IconEntry {
  /** e.g. "k8s/pod" or "generic/database". */
  id: string;
  pack: IconPackId;
  category: string;
  name: string;
  /** Lower-case words people might search for, name included. */
  keywords: string[];
  /** Overrides the pack's colour rule, e.g. a black logo that follows the stroke colour. */
  color?: "official" | "stroke";
}

export interface IconPack {
  id: IconPackId;
  name: string;
  /** "official" keeps the pack's own colours; "stroke" follows the board's stroke colour. */
  color: "official" | "stroke";
  licence: string;
  source: string;
  /** Shown above the pack's icons, e.g. a trademark notice. */
  note?: string;
}
