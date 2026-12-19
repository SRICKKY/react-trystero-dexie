import type { IconEntry } from "./types";

interface Prepared {
  entry: IconEntry;
  name: string;
  nameWords: string[];
  keywords: string[];
  keywordWords: string[];
}

function words(text: string): string[] {
  return text.split(/[^a-z0-9]+/).filter(Boolean);
}

/** True when every letter of `needle` appears in `haystack` in order. */
function subsequenceGap(needle: string, haystack: string): number | null {
  let position = 0;
  let gaps = 0;
  for (const char of needle) {
    const found = haystack.indexOf(char, position);
    if (found < 0) return null;
    gaps += found - position;
    position = found + 1;
  }
  return gaps;
}

/**
 * Logos found only through their search words rank below generic icons, so
 * "bucket" finds Object storage before MinIO while "minio" still finds MinIO.
 */
const LOGO_KEYWORD_PENALTY = 10;
/** A whole word of a logo's name names the product: "kafka" is Apache Kafka. */
const LOGO_NAME_WORD_SCORE = 90;

function tokenScore(token: string, item: Prepared): number {
  const [score, byName] = matchScore(token, item);
  if (item.entry.pack !== "logos" || score === 0) return score;
  if (!byName) return Math.max(1, score - LOGO_KEYWORD_PENALTY);
  if (score < LOGO_NAME_WORD_SCORE && item.nameWords.includes(token)) {
    return LOGO_NAME_WORD_SCORE;
  }
  return score;
}

/** The match score, and whether it came from the icon's name. */
function matchScore(token: string, item: Prepared): [number, boolean] {
  if (item.name === token) return [100, true];
  if (item.name.startsWith(token)) return [80, true];
  if (item.nameWords.some((word) => word.startsWith(token))) return [70, true];
  if (item.keywords.includes(token)) return [75, false];
  if (item.keywords.some((keyword) => keyword.startsWith(token))) return [55, false];
  if (item.keywordWords.some((word) => word.startsWith(token))) return [45, false];
  // Matches inside words, or letters in order, are too loose for one or two
  // letters: "db" would find "feedback".
  if (token.length < 3) return [0, false];
  if (item.name.includes(token)) return [40, true];
  if (item.keywords.some((keyword) => keyword.includes(token))) return [30, false];
  {
    const gap = subsequenceGap(token, item.name);
    if (gap !== null) return [Math.max(5, 20 - gap), true];
  }
  return [0, false];
}

/**
 * Builds a search over the icon index. Results rank exact names first, then
 * names that start with the query, then search words, then looser matches
 * such as "dply" for Deployment. Every word of the query has to match.
 */
export function createIconSearch(entries: IconEntry[]) {
  const prepared: Prepared[] = entries.map((entry) => {
    const name = entry.name.toLowerCase();
    const keywords = entry.keywords.map((keyword) => keyword.toLowerCase());
    return {
      entry,
      name,
      nameWords: words(name),
      keywords,
      keywordWords: keywords.flatMap(words),
    };
  });

  return function search(query: string, limit = 60): IconEntry[] {
    const tokens = words(query.toLowerCase());
    if (tokens.length === 0) return [];
    const scored: { item: Prepared; score: number }[] = [];
    for (const item of prepared) {
      let total = 0;
      for (const token of tokens) {
        const score = tokenScore(token, item);
        if (score === 0) {
          total = 0;
          break;
        }
        total += score;
      }
      if (total > 0) scored.push({ item, score: total });
    }
    scored.sort(
      (a, b) =>
        b.score - a.score ||
        a.item.name.length - b.item.name.length ||
        a.item.name.localeCompare(b.item.name),
    );
    return scored.slice(0, limit).map(({ item }) => item.entry);
  };
}
