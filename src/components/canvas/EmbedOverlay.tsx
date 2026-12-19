import { useEffect, useState } from "react";
import { Play } from "lucide-react";
import type { CanvasEngine } from "../../features/canvas/engine/CanvasEngine";
import type { EmbedElement } from "../../types/element";
import { EMBED_CHROME_HEIGHT, EMBED_INSET, isEmbed } from "../../types/element";
import { elementCenter } from "../../features/canvas/geometry/bounds";
import {
  embedHostname,
  iframeSrcForEmbed,
  isVideoEmbedSrc,
  withAutoplay,
  youtubeIdFromUrl,
  youtubePosterUrl,
} from "../../lib/embedUrl";

const URL_BAR_HEIGHT = 56;

export function EmbedOverlay({
  engine,
  readOnly,
}: {
  engine: CanvasEngine | null;
  readOnly?: boolean;
}) {
  const [, setTick] = useState(0);
  const [playing, setPlaying] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!engine) return;
    const bump = () => setTick((n) => n + 1);
    const unsubs = [
      engine.on("camera", bump),
      engine.on("selection", bump),
      engine.on("change", bump),
      engine.on("history", bump),
    ];
    let raf = 0;
    const poll = () => {
      const t = engine.interaction.type;
      if (t === "moving" || t === "resizing" || t === "rotating") bump();
      raf = requestAnimationFrame(poll);
    };
    raf = requestAnimationFrame(poll);
    return () => {
      cancelAnimationFrame(raf);
      unsubs.forEach((off) => off());
    };
  }, [engine]);

  if (!engine) return null;

  const embeds = engine.getElements().filter(isEmbed);
  if (embeds.length === 0) return null;

  return (
    <>
      {embeds.map((el) => (
        <EmbedFrame
          key={el.id}
          element={el}
          engine={engine}
          selected={engine.selection.has(el.id)}
          readOnly={Boolean(readOnly)}
          playing={Boolean(playing[el.id])}
          onPlay={() => setPlaying((prev) => ({ ...prev, [el.id]: true }))}
        />
      ))}
    </>
  );
}

function EmbedFrame({
  element,
  engine,
  selected,
  readOnly,
  playing,
  onPlay,
}: {
  element: EmbedElement;
  engine: CanvasEngine;
  selected: boolean;
  readOnly: boolean;
  playing: boolean;
  onPlay: () => void;
}) {
  const zoom = engine.camera.zoom;
  const center = engine.camera.worldToScreen(elementCenter(element), engine.viewport);
  const width = Math.max(1, element.width * zoom);
  const height = Math.max(1, element.height * zoom);
  const src = iframeSrcForEmbed(element.url) || "";
  const video = Boolean(src && isVideoEmbedSrc(src));
  const youtubeId = youtubeIdFromUrl(element.url);
  const inset = Math.max(10, EMBED_INSET * zoom);
  const chrome = Math.max(24, EMBED_CHROME_HEIGHT * zoom);
  const barWidth = Math.max(width, 360);
  const mediaTop = chrome;
  const mediaLeft = inset;
  const mediaWidth = Math.max(1, width - inset * 2);
  const mediaHeight = Math.max(1, height - chrome - inset);
  const mediaStyle = {
    top: mediaTop,
    left: mediaLeft,
    width: mediaWidth,
    height: mediaHeight,
  } as const;

  return (
    <div
      className="embed-overlay"
      style={{
        left: center.x - width / 2,
        top: center.y - height / 2,
        width,
        height,
        transform: element.rotation ? `rotate(${element.rotation}rad)` : undefined,
        pointerEvents: "none",
      }}
    >
      {selected && !readOnly ? (
        <form
          className="embed-overlay-chrome"
          style={{
            width: barWidth,
            height: URL_BAR_HEIGHT,
            marginLeft: (width - barWidth) / 2,
            pointerEvents: "auto",
          }}
          onSubmit={(e) => {
            e.preventDefault();
            const value = new FormData(e.currentTarget).get("url");
            engine.setEmbedUrl(element.id, typeof value === "string" ? value : "");
          }}
        >
          <textarea
            name="url"
            defaultValue={element.url}
            placeholder="https://example.com"
            aria-label="Embed URL"
            spellCheck={false}
            rows={2}
            key={element.url}
            onPointerDown={(e) => e.stopPropagation()}
            onBlur={(e) => engine.setEmbedUrl(element.id, e.currentTarget.value)}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                e.currentTarget.blur();
              }
            }}
          />
        </form>
      ) : null}

      {video && youtubeId && !playing ? (
        <button
          type="button"
          className="embed-play"
          style={mediaStyle}
          aria-label="Play YouTube video"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onPlay();
          }}
        >
          <img src={youtubePosterUrl(youtubeId)} alt="" draggable={false} />
          <span className="embed-play-btn">
            <Play className="embed-play-icon" fill="currentColor" />
          </span>
        </button>
      ) : src ? (
        <div className="embed-overlay-media" style={mediaStyle}>
          <iframe
            className="embed-overlay-frame"
            title={embedHostname(src)}
            src={video && playing ? withAutoplay(src) : src}
            width={Math.round(mediaWidth)}
            height={Math.round(mediaHeight)}
            sandbox={
              video
                ? undefined
                : "allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"
            }
            allow={
              video
                ? "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                : undefined
            }
            allowFullScreen={video}
            referrerPolicy={video ? "origin-when-cross-origin" : "no-referrer"}
            style={{
              pointerEvents: selected || playing || (video && !youtubeId) ? "auto" : "none",
            }}
          />
        </div>
      ) : null}
    </div>
  );
}
