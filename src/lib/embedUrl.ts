import { EMBED_URL_MAX } from "../types/element";

const YOUTUBE_ID = /^[\w-]{11}$/;
const YOUTUBE_HOSTS = new Set([
  "youtu.be",
  "youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "www.youtube.com",
  "www.youtube-nocookie.com",
  "youtube-nocookie.com",
]);

/** Empty string is a placeholder. `null` means the input is not a safe http(s) URL. */
export function parseEmbedUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (trimmed.length > EMBED_URL_MAX) return null;
  try {
    const withProtocol = /^[a-zA-Z][a-zA-Z\d+.-]*:/.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    const url = new URL(withProtocol);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (url.username || url.password) return null;
    return url.href;
  } catch {
    return null;
  }
}

export function embedHostname(url: string): string {
  if (!url) return "Paste a URL";
  try {
    return new URL(url).hostname || "Web embed";
  } catch {
    return "Web embed";
  }
}

/** Src that can actually load in an iframe (YouTube watch links become /embed/). */
export function iframeSrcForEmbed(raw: string): string | null {
  const parsed = parseEmbedUrl(raw);
  if (!parsed) return parsed;
  return rewriteToEmbeddable(parsed);
}

export function isVideoEmbedSrc(src: string): boolean {
  try {
    const host = new URL(src).hostname.replace(/^www\./, "");
    return (
      host === "youtube.com" ||
      host === "youtube-nocookie.com" ||
      host === "player.vimeo.com"
    );
  } catch {
    return false;
  }
}

export function youtubeIdFromUrl(raw: string): string | null {
  const parsed = parseEmbedUrl(raw);
  if (!parsed) return null;
  try {
    return youtubeVideoId(new URL(parsed));
  } catch {
    return null;
  }
}

export function youtubePosterUrl(videoId: string): string {
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
}

export function withAutoplay(src: string): string {
  try {
    const url = new URL(src);
    url.searchParams.set("autoplay", "1");
    return url.href;
  } catch {
    return src;
  }
}

function rewriteToEmbeddable(href: string): string {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return href;
  }

  const videoId = youtubeVideoId(url);
  if (videoId) {
    const embed = new URL(`https://www.youtube-nocookie.com/embed/${videoId}`);
    embed.searchParams.set("rel", "0");
    embed.searchParams.set("modestbranding", "1");
    embed.searchParams.set("playsinline", "1");
    const start = youtubeStartSeconds(url);
    if (start) embed.searchParams.set("start", String(start));
    return embed.href;
  }

  const vimeoId = vimeoVideoId(url);
  if (vimeoId) {
    return `https://player.vimeo.com/video/${vimeoId}`;
  }

  return href;
}

function youtubeVideoId(url: URL): string | null {
  const host = url.hostname.replace(/^www\./, "");
  if (!YOUTUBE_HOSTS.has(host) && !YOUTUBE_HOSTS.has(url.hostname)) return null;

  if (host === "youtu.be") {
    const id = url.pathname.split("/").filter(Boolean)[0];
    return id && YOUTUBE_ID.test(id) ? id : null;
  }

  const fromQuery = url.searchParams.get("v");
  if (fromQuery && YOUTUBE_ID.test(fromQuery)) return fromQuery;

  const parts = url.pathname.split("/").filter(Boolean);
  const kind = parts[0];
  const id = parts[1];
  if (kind && id && ["embed", "shorts", "live", "v"].includes(kind) && YOUTUBE_ID.test(id)) {
    return id;
  }
  return null;
}

function youtubeStartSeconds(url: URL): number | null {
  const start = url.searchParams.get("start");
  if (start && /^\d+$/.test(start)) return Number(start);
  const t = url.searchParams.get("t");
  if (!t) return null;
  if (/^\d+$/.test(t)) return Number(t);
  const match = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/i.exec(t);
  if (!match) return null;
  const hours = Number(match[1] ?? 0);
  const minutes = Number(match[2] ?? 0);
  const seconds = Number(match[3] ?? 0);
  const total = hours * 3600 + minutes * 60 + seconds;
  return total > 0 ? total : null;
}

function vimeoVideoId(url: URL): string | null {
  const host = url.hostname.replace(/^www\./, "");
  if (host === "player.vimeo.com") {
    const id = url.pathname.split("/").filter(Boolean)[1];
    return id && /^\d+$/.test(id) ? id : null;
  }
  if (host !== "vimeo.com") return null;
  const id = url.pathname.split("/").filter(Boolean)[0];
  return id && /^\d+$/.test(id) ? id : null;
}
