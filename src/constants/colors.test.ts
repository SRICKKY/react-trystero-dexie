import oc from "open-color";
import {
  COLLABORATOR_COLORS,
  COLOR_PALETTE,
  DARK_CANVAS_BACKGROUNDS,
  OPEN_COLOR_HUES,
  SHADE_STEPS,
  PICKER_COLORS,
  getDefaultPaletteColors,
  openColorHueOf,
  openColorShadesOf,
  prefersDarkText,
  isTransparent,
  migrateLegacyColor,
  pairedCanvasBackground,
} from "./colors";
import { DEFAULT_STYLE } from "../types/element";

/** WCAG contrast ratio between two hex colours. */
function contrastRatio(a: string, b: string): number {
  const luminance = (hex: string) => {
    const value = Number.parseInt(hex.slice(1), 16);
    const [r, g, b] = [value >> 16, (value >> 8) & 255, value & 255].map(
      (channel) => {
        const c = channel / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      },
    );
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

describe("Open Color palette", () => {
  it("offers five quick picks and a column per hue for each role", () => {
    for (const role of Object.values(COLOR_PALETTE)) {
      expect(role.quickPicks).toHaveLength(5);
      expect(role.columns.map((column) => column.hue)).toEqual([
        ...OPEN_COLOR_HUES,
      ]);
    }
    expect(COLOR_PALETTE.elementStroke.quickPicks[0]).toBe("#1e1e1e");
    expect(COLOR_PALETTE.elementBackground.quickPicks[0]).toBe("transparent");
    const blue = COLOR_PALETTE.elementStroke.columns.find(
      (column) => column.hue === "blue",
    )!;
    expect(blue.shades).toEqual(SHADE_STEPS.map((step) => oc.blue[step]));
    for (const column of COLOR_PALETTE.canvasBackground.columns) {
      expect(column.shades).toEqual([oc[column.hue][0]]);
    }
  });

  it("starts new elements with the palette defaults", () => {
    const defaults = getDefaultPaletteColors();
    expect(DEFAULT_STYLE.strokeColor).toBe(defaults.strokeColor);
    expect(DEFAULT_STYLE.backgroundColor).toBe(defaults.backgroundColor);
    expect(defaults.canvasBackground).toBe("#ffffff");
  });

  it("knows a transparent colour in any spelling", () => {
    for (const color of [
      "transparent",
      " None ",
      "",
      "#ffffff00",
      "#fff0",
      "rgba(0, 0, 0, 0)",
      "rgb(0 0 0 / 0%)",
    ]) {
      expect(isTransparent(color)).toBe(true);
    }
    for (const color of [
      "#ffffff",
      "#1e1e1e",
      "rgba(0, 0, 0, 0.5)",
      "rgb(0, 0, 0)",
      "rgb(0 0 0)",
      "#ffffff80",
    ]) {
      expect(isTransparent(color)).toBe(false);
    }
  });
});

describe("migrateLegacyColor", () => {
  it("finds the closest Open Color swatch for an older colour", () => {
    expect(migrateLegacyColor("#c52222")).toBe(oc.red[9]);
    expect(migrateLegacyColor("#1c1917")).toBe("#1e1e1e");
  });

  it("leaves swatches, far colours and non-hex values alone", () => {
    expect(migrateLegacyColor(oc.teal[5])).toBe(oc.teal[5]);
    expect(migrateLegacyColor("#00ff00")).toBe("#00ff00");
    expect(migrateLegacyColor("transparent")).toBe("transparent");
  });
});

describe("canvas papers across themes", () => {
  it("pairs each quick pick with a dark paper and back", () => {
    COLOR_PALETTE.canvasBackground.quickPicks.forEach((light, index) => {
      const dark = DARK_CANVAS_BACKGROUNDS[index];
      expect(pairedCanvasBackground(light, true)).toBe(dark);
      expect(pairedCanvasBackground(dark, false)).toBe(light);
    });
  });

  it("still swaps the papers boards picked before Open Color", () => {
    expect(pairedCanvasBackground("#f3efe7", true)).toBe("#1c1917");
    expect(pairedCanvasBackground("#2a161c", false)).toBe("#fde8ef");
  });

  it("leaves custom papers as they are", () => {
    expect(pairedCanvasBackground("#123456", true)).toBeNull();
  });
});

describe("collaborator colours", () => {
  it("keeps names readable on every badge and avatar", () => {
    const hues = new Set<string>();
    for (const color of COLLABORATOR_COLORS) {
      expect(contrastRatio(color.solid, "#ffffff")).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(color.text, color.soft)).toBeGreaterThanOrEqual(4.5);
      const hue = OPEN_COLOR_HUES.find((name) =>
        (oc[name] as string[]).includes(color.solid),
      );
      expect(hue).toBeDefined();
      hues.add(hue!);
    }
    expect(hues.size).toBe(COLLABORATOR_COLORS.length);
  });
});

describe("picker colours", () => {
  it("has 15 swatches per role, one per key", () => {
    expect(PICKER_COLORS.elementStroke).toHaveLength(15);
    expect(PICKER_COLORS.elementBackground).toHaveLength(15);
    expect(new Set(PICKER_COLORS.elementStroke).size).toBe(15);
    expect(new Set(PICKER_COLORS.elementBackground).size).toBe(15);
  });

  it("finds the hue of Open Color, older and neutral colours", () => {
    expect(openColorHueOf(oc.teal[4])).toBe("teal");
    expect(openColorHueOf("#c52222")).toBe("red");
    expect(openColorHueOf("#1e1e1e")).toBe("gray");
    expect(openColorHueOf("#ffffff")).toBe("gray");
    expect(openColorHueOf("#00ff00")).toBeNull();
    expect(openColorShadesOf("#00ff00")).toBeNull();
    expect(openColorShadesOf(oc.grape[9])).toEqual(
      [1, 3, 5, 6, 7, 9].map((step) => oc.grape[step]),
    );
  });
});

describe("text on swatches", () => {
  it("puts white on deep and mid colours, dark on light ones", () => {
    for (const color of [oc.red[8], oc.teal[8], oc.blue[8], "#1e1e1e"]) {
      expect(prefersDarkText(color)).toBe(false);
    }
    for (const color of ["#ffffff", oc.yellow[2], oc.lime[8], oc.cyan[2]]) {
      expect(prefersDarkText(color)).toBe(true);
    }
  });
});
