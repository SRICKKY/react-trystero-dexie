/* eslint-disable no-script-url -- these tests check that script links are refused. */
import type { SketchElement } from "../../types/element";
import {
  elementIdFromHash,
  elementLabel,
  elementLink,
  isAllowedLink,
  linkDestinationLabel,
  linkedElementId,
  normalizeLinkInput,
  parseLink,
  remapElementLink,
  shareableElementUrl,
} from "./linkUtils";

const element = (fields: Record<string, unknown>) =>
  fields as unknown as SketchElement;

describe("element links", () => {
  it("reads element ids from hashes and copied addresses", () => {
    expect(linkedElementId("#element=abc")).toBe("abc");
    expect(
      linkedElementId("https://sketchflow.online/board/b1#element=abc"),
    ).toBe("abc");
    expect(linkedElementId("#element=")).toBeNull();
    expect(linkedElementId("#element=a b")).toBeNull();
    expect(linkedElementId("#elsewhere")).toBeNull();
    expect(linkedElementId("javascript:x#element=abc")).toBeNull();
    expect(elementIdFromHash("#element=a%2Fb")).toBe("a/b");
    expect(elementIdFromHash("#room=1")).toBeNull();
  });

  it("only opens web, email and element links", () => {
    expect(parseLink("https://example.com/a")).toEqual({
      kind: "web",
      url: "https://example.com/a",
    });
    expect(parseLink("mailto:team@example.com")?.kind).toBe("web");
    expect(parseLink("#element=x")).toEqual({
      kind: "element",
      elementId: "x",
    });
    for (const bad of [
      "javascript:alert(1)",
      "JaVaScRiPt:alert(1)",
      "data:text/html,hi",
      "file:///etc/passwd",
      "https://",
      "",
      null,
    ]) {
      expect(parseLink(bad)).toBeNull();
    }
    expect(isAllowedLink("https://example.com")).toBe(true);
    expect(isAllowedLink("javascript:alert(1)")).toBe(false);
    expect(isAllowedLink(`https://example.com/${"a".repeat(2048)}`)).toBe(
      false,
    );
  });

  it("tidies what people type into a link", () => {
    expect(normalizeLinkInput("example.com/docs")).toEqual({
      ok: true,
      link: "https://example.com/docs",
    });
    expect(normalizeLinkInput("  http://localhost:3000/x ")).toEqual({
      ok: true,
      link: "http://localhost:3000/x",
    });
    expect(normalizeLinkInput("#element=abc")).toEqual({
      ok: true,
      link: "#element=abc",
    });
    // A copied link to an element on this board becomes an element link.
    expect(
      normalizeLinkInput(
        "https://sketchflow.online/board/b1#element=abc",
        "https://sketchflow.online/board/b1?present=1",
      ),
    ).toEqual({ ok: true, link: "#element=abc" });
    // On another board it stays a web address.
    expect(
      normalizeLinkInput(
        "https://sketchflow.online/board/b2#element=abc",
        "https://sketchflow.online/board/b1",
      ),
    ).toEqual({
      ok: true,
      link: "https://sketchflow.online/board/b2#element=abc",
    });
    for (const bad of [
      "",
      "javascript:alert(1)",
      "ftp://x.com",
      "hello",
      "#nope",
    ]) {
      expect(normalizeLinkInput(bad).ok).toBe(false);
    }
  });

  it("builds a shareable address without transient modes", () => {
    expect(
      shareableElementUrl("abc", {
        origin: "https://sketchflow.online",
        pathname: "/u/0/canvas/xyz",
        search: "?room=r1&setup=1&present=1",
      }),
    ).toBe("https://sketchflow.online/u/0/canvas/xyz?room=r1#element=abc");
    expect(
      shareableElementUrl("abc", {
        origin: "https://sketchflow.online",
        pathname: "/board/b1",
        search: "",
      }),
    ).toBe("https://sketchflow.online/board/b1#element=abc");
  });

  it("labels destinations and elements", () => {
    const shape = element({ id: "s", type: "rectangle" });
    const label = element({
      id: "t",
      type: "text",
      text: "Billing  service",
      containerId: "s",
    });
    const frame = element({ id: "f", type: "frame", name: "Slide 2" });
    const map = new Map([
      ["s", shape],
      ["t", label],
      ["f", frame],
    ]);
    expect(elementLabel(shape, map)).toBe("Billing service");
    expect(elementLabel(frame)).toBe("Slide 2");
    const entityBox = element({ id: "eb", type: "rectangle", groupId: "g" });
    const entityMap = new Map([
      ["eb", entityBox],
      [
        "et",
        element({
          id: "et",
          type: "text",
          text: "Customer",
          y: 10,
          groupId: "g",
        }),
      ],
      [
        "ef",
        element({ id: "ef", type: "text", text: "- id", y: 60, groupId: "g" }),
      ],
    ]);
    expect(elementLabel(entityBox, entityMap)).toBe("Customer");
    expect(elementLabel(element({ id: "e", type: "ellipse" }))).toBe("Ellipse");
    expect(linkDestinationLabel("#element=f", map)).toBe("Slide 2");
    expect(linkDestinationLabel("#element=gone", map)).toBe("Missing element");
    expect(linkDestinationLabel("https://example.com/a", map)).toBe(
      "example.com/a",
    );
  });

  it("points copied element links at the copies", () => {
    const ids = new Map([["a", "a2"]]);
    expect(remapElementLink(elementLink("a"), ids)).toBe("#element=a2");
    expect(remapElementLink("#element=b", ids)).toBe("#element=b");
    expect(remapElementLink("https://example.com", ids)).toBe(
      "https://example.com",
    );
    expect(remapElementLink(null, ids)).toBeNull();
  });
});
