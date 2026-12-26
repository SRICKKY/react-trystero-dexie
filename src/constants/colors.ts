import oc from "open-color";

/**
 * SketchFlow's colours, all from Open Color (https://yeun.github.io/open-color/).
 * Its 13 hues have matching perceived brightness at each shade index, 0 the
 * lightest and 9 the darkest, so colours picked at the same step carry the
 * same visual weight.
 *
 * Boards store these light mode hex codes. Dark mode redraws them at render
 * time (features/canvas/renderers/ink.ts) without changing the saved values.
 */

export const OPEN_COLOR_HUES = [
  "gray",
  "red",
  "pink",
  "grape",
  "violet",
  "indigo",
  "blue",
  "cyan",
  "teal",
  "green",
  "lime",
  "yellow",
  "orange",
] as const;

export type OpenColorHue = (typeof OPEN_COLOR_HUES)[number];

/** The shade indexes the stroke and fill grids offer, lightest first. */
export const SHADE_STEPS = [1, 3, 5, 7, 9] as const;

export type ShadeStep = (typeof SHADE_STEPS)[number];

/** One hue's colours in a grid, lightest first. */
export type ShadeColumn = {
  hue: OpenColorHue;
  /** One colour per row of the grid. */
  shades: readonly string[];
};

export type RolePalette = {
  /** The swatches shown in one row for a single click. */
  quickPicks: readonly string[];
  /** Every hue as a column, for the full grid. */
  columns: readonly ShadeColumn[];
};

export type PaletteRole =
  "canvasBackground" | "elementStroke" | "elementBackground";

export const TRANSPARENT = "transparent";

/** New shapes, arrows and text start with this ink. */
export const DEFAULT_STROKE_COLOR = "#1e1e1e";
export const DEFAULT_BACKGROUND_COLOR = TRANSPARENT;
export const DEFAULT_CANVAS_BACKGROUND = "#ffffff";

const shadeColumns = (steps: readonly number[]): ShadeColumn[] =>
  OPEN_COLOR_HUES.map((hue) => ({
    hue,
    shades: steps.map((step) => oc[hue][step]),
  }));

export const COLOR_PALETTE: Readonly<Record<PaletteRole, RolePalette>> = {
  canvasBackground: {
    quickPicks: [
      DEFAULT_CANVAS_BACKGROUND,
      oc.gray[0],
      oc.blue[0],
      oc.yellow[0],
      oc.green[0],
    ],
    columns: shadeColumns([0]),
  },
  elementStroke: {
    quickPicks: [
      DEFAULT_STROKE_COLOR,
      oc.red[9],
      oc.green[9],
      oc.blue[9],
      oc.orange[9],
    ],
    columns: shadeColumns(SHADE_STEPS),
  },
  elementBackground: {
    quickPicks: [TRANSPARENT, oc.red[2], oc.green[2], oc.blue[2], oc.yellow[2]],
    columns: shadeColumns(SHADE_STEPS),
  },
};

/** The six shades the picker's Shades row shows for a hue, lightest first. */
export const SHADE_ROW_STEPS = [1, 3, 5, 6, 7, 9] as const;

/**
 * The picker's Colors grid: 15 swatches, picked with the letter keys. Strokes
 * get the default ink, white, and every hue at a deep shade; fills get white,
 * the lightest gray and every hue at a pastel shade.
 */
export const PICKER_COLORS: Readonly<
  Record<Exclude<PaletteRole, "canvasBackground">, readonly string[]>
> = {
  elementStroke: [
    DEFAULT_STROKE_COLOR,
    oc.white,
    ...OPEN_COLOR_HUES.map((hue) => oc[hue][8]),
  ],
  elementBackground: [
    oc.white,
    oc.gray[0],
    ...OPEN_COLOR_HUES.map((hue) => oc[hue][2]),
  ],
};

/** The colours new shapes, arrows, text and boards start with. */
export function getDefaultPaletteColors(): {
  strokeColor: string;
  backgroundColor: string;
  canvasBackground: string;
} {
  return {
    strokeColor: DEFAULT_STROKE_COLOR,
    backgroundColor: DEFAULT_BACKGROUND_COLOR,
    canvasBackground: DEFAULT_CANVAS_BACKGROUND,
  };
}

/** True for "no colour": transparent, none, or a colour with zero alpha. */
export function isTransparent(color: string): boolean {
  const value = color.trim().toLowerCase();
  if (value === "" || value === TRANSPARENT || value === "none") return true;
  if (/^#[0-9a-f]{8}$/.test(value)) return value.endsWith("00");
  if (/^#[0-9a-f]{4}$/.test(value)) return value.endsWith("0");
  // rgb()/hsl() with a fourth (alpha) part: "0, 0, 0, 0" or "0 0 0 / 0%".
  const fn = /^(?:rgba?|hsla?)\((.*)\)$/.exec(value);
  if (!fn) return false;
  const parts = fn[1].split(/[\s,/]+/).filter(Boolean);
  return parts.length === 4 && Number.parseFloat(parts[3]) === 0;
}

// ---------------------------------------------------------------------------
// Older colours

function parseHex(value: string): [number, number, number] | null {
  const raw = value.trim().toLowerCase();
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(raw);
  const full = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/.exec(raw);
  const parts = short
    ? short.slice(1).map((digit) => digit + digit)
    : full?.slice(1);
  if (!parts) return null;
  return parts.map((part) => Number.parseInt(part, 16)) as [
    number,
    number,
    number,
  ];
}

/** "Redmean" distance: cheap, and close to how far apart colours look. */
function colorDistance(
  [r1, g1, b1]: [number, number, number],
  [r2, g2, b2]: [number, number, number],
): number {
  const mean = (r1 + r2) / 2;
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return Math.sqrt(
    (2 + mean / 256) * dr * dr +
      4 * dg * dg +
      (2 + (255 - mean) / 256) * db * db,
  );
}

/** Every colour the pickers offer, once each. */
export const PALETTE_COLORS: readonly string[] = [
  ...new Set(
    [
      ...COLOR_PALETTE.elementStroke.quickPicks,
      ...COLOR_PALETTE.elementBackground.quickPicks,
      ...COLOR_PALETTE.canvasBackground.quickPicks,
      ...OPEN_COLOR_HUES.flatMap((hue) => oc[hue]),
    ].filter((color) => !isTransparent(color)),
  ),
];

const PALETTE_RGB = PALETTE_COLORS.map(
  (color) => [color, parseHex(color)!] as const,
);

/** Colours further than this from every swatch have no close match. */
const NEAREST_LIMIT = 60;

/**
 * The Open Color swatch closest to `hex`, for a colour saved before boards
 * used Open Color (or typed in by hand). Returns `hex` unchanged when it
 * isn't a hex code, already is a swatch, or nothing is close.
 *
 * Boards still draw the colour they saved; this only tells the picker which
 * swatch the colour is nearest.
 */
export function migrateLegacyColor(hex: string): string {
  const rgb = parseHex(hex);
  if (!rgb) return hex;
  let best = hex;
  let bestDistance = NEAREST_LIMIT;
  for (const [color, swatch] of PALETTE_RGB) {
    const distance = colorDistance(rgb, swatch);
    if (distance === 0) return color;
    if (distance < bestDistance) {
      best = color;
      bestDistance = distance;
    }
  }
  return best;
}

const HUE_RGB = OPEN_COLOR_HUES.flatMap((hue) =>
  oc[hue].map((color) => [hue, parseHex(color)!] as const),
);

/**
 * The Open Color hue `color` belongs to, or is nearest; null for a colour
 * far from every hue (or not a hex code). Near-black and white count as gray.
 */
export function openColorHueOf(color: string): OpenColorHue | null {
  const rgb = parseHex(color);
  if (!rgb) return null;
  let best: OpenColorHue | null = null;
  let bestDistance = NEAREST_LIMIT;
  for (const [hue, swatch] of HUE_RGB) {
    const distance = colorDistance(rgb, swatch);
    if (distance < bestDistance) {
      best = hue;
      bestDistance = distance;
    }
  }
  return best;
}

/** The Shades row for `color`: its Open Color hue's six steps, or null. */
export function openColorShadesOf(color: string): string[] | null {
  const hue = openColorHueOf(color);
  return hue ? SHADE_ROW_STEPS.map((step) => oc[hue][step]) : null;
}

function luminance([r, g, b]: [number, number, number]): number {
  const linear = (channel: number) => {
    const c = channel / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

const DARK_TEXT_LUMINANCE = luminance(parseHex(oc.gray[9])!);

/**
 * True when Open Color's darkest gray reads better than white on `color`,
 * for letters and icons drawn on a swatch.
 */
export function prefersDarkText(color: string): boolean {
  const rgb = parseHex(color);
  if (!rgb) return false;
  const background = luminance(rgb);
  const onWhite = 1.05 / (background + 0.05);
  const onDark = (background + 0.05) / (DARK_TEXT_LUMINANCE + 0.05);
  return onDark > onWhite;
}

// ---------------------------------------------------------------------------
// Canvas paper in light and dark mode

/**
 * Dark mode papers, one per light quick pick, in the same order. Open Color
 * has no shades dark enough for paper, so these are its own.
 */
export const DARK_CANVAS_BACKGROUNDS = [
  "#121212",
  "#1c1917",
  "#0f172a",
  "#1c1910",
  "#0f1f17",
] as const;

/** Papers boards could pick before Open Color, light and dark. */
const LEGACY_PAPER_PAIRS: readonly (readonly [string, string])[] = [
  ["#f3efe7", "#1c1917"],
  ["#e8f3ff", "#0f172a"],
  ["#fef6d8", "#1c1910"],
  ["#fde8ef", "#2a161c"],
];

/**
 * The paper to switch to when the theme flips: a quick pick's pair in the
 * other theme, or null for a custom paper, which stays as it is.
 */
export function pairedCanvasBackground(
  color: string,
  toDark: boolean,
): string | null {
  const value = color.trim().toLowerCase();
  const light = COLOR_PALETTE.canvasBackground.quickPicks;
  const pairs: (readonly [string, string])[] = [
    ...light.map(
      (paper, index) => [paper, DARK_CANVAS_BACKGROUNDS[index]] as const,
    ),
    ...LEGACY_PAPER_PAIRS,
  ];
  const pair = pairs.find(([lightPaper, darkPaper]) =>
    toDark ? lightPaper === value : darkPaper === value,
  );
  if (!pair) return null;
  return toDark ? pair[1] : pair[0];
}

// ---------------------------------------------------------------------------
// Collaborators

export type CollaboratorColor = {
  /** Cursor, rings and follow frame; white text sits on it at 4.5:1. */
  solid: string;
  /** Avatar background and translucent selection boxes. */
  soft: string;
  /** Initials on `soft`. */
  text: string;
};

/**
 * One colour per collaborator, each from a different Open Color hue. Badges
 * use the lightest shade of each hue that still carries white text at 4.5:1,
 * so names stay readable; green, orange, yellow and lime are left out
 * because none of their shades does.
 */
export const COLLABORATOR_COLORS: readonly CollaboratorColor[] = [
  { solid: oc.teal[9], soft: oc.teal[0], text: oc.teal[9] },
  { solid: oc.blue[8], soft: oc.blue[1], text: oc.blue[9] },
  { solid: oc.violet[6], soft: oc.violet[1], text: oc.violet[9] },
  { solid: oc.pink[7], soft: oc.pink[1], text: oc.pink[9] },
  { solid: oc.cyan[9], soft: oc.cyan[1], text: oc.cyan[9] },
  { solid: oc.indigo[7], soft: oc.indigo[1], text: oc.indigo[9] },
  { solid: oc.red[8], soft: oc.red[1], text: oc.red[9] },
  { solid: oc.grape[7], soft: oc.grape[1], text: oc.grape[9] },
];
