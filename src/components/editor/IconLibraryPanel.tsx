import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { ChevronDown, Search, Star, X } from "lucide-react";
import { gooeyToast as toast } from "goey-toast";
import type { CanvasEngine } from "../../features/canvas/engine/CanvasEngine";
import { loadIconIndex, loadIconPack } from "../../features/icons/library";
import { ICON_PACK_ORDER, ICON_PACKS } from "../../features/icons/packs";
import {
  readIconPreferences,
  toggleFavouriteIcon,
  type IconPreferences,
} from "../../features/icons/preferences";
import { createIconSearch } from "../../features/icons/search";
import {
  ICON_DRAG_TYPE,
  iconDragData,
  placeIcon,
} from "../../features/icons/place";
import { sanitizeIconSvg } from "../../features/icons/createIconElement";
import type { IconEntry, IconPackId } from "../../features/icons/types";

const COLUMNS = 5;

type Svgs = Partial<Record<IconPackId, Record<string, string>>>;

/**
 * The icon library: search, browse by pack and category, and add icons by
 * clicking (middle of the view) or dragging onto the board.
 */
export default function IconLibraryPanel({
  engine,
  userId,
  disabled,
  onClose,
}: {
  engine: CanvasEngine | null;
  userId: string;
  disabled?: boolean;
  onClose: () => void;
}) {
  const [index, setIndex] = useState<IconEntry[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [svgs, setSvgs] = useState<Svgs>({});
  const [preferences, setPreferences] = useState<IconPreferences>(() =>
    readIconPreferences(userId),
  );
  const [collapsed, setCollapsed] = useState<Set<string>>(
    () => new Set([
      "pack:stickers",
      "pack:people",
      "pack:logos",
      "pack:flags",
      "pack:kubernetes",
    ]),
  );
  const [activeId, setActiveId] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const tileRefs = useRef(new Map<string, HTMLButtonElement>());
  const available = true;

  useEffect(() => {
    let cancelled = false;
    loadIconIndex()
      .then((entries) => {
        if (!cancelled) setIndex(entries);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    searchRef.current?.focus();
    return () => {
      cancelled = true;
    };
  }, []);

  const byId = useMemo(
    () => new Map((index ?? []).map((entry) => [entry.id, entry])),
    [index],
  );
  const search = useMemo(() => createIconSearch(index ?? []), [index]);
  const results = useMemo(() => search(query), [search, query]);
  const searching = query.trim().length > 0;

  const favourites = preferences.favourites
    .map((id) => byId.get(id))
    .filter((entry): entry is IconEntry => Boolean(entry));
  const recent = preferences.recent
    .map((id) => byId.get(id))
    .filter((entry): entry is IconEntry => Boolean(entry));

  // Groups shown when not searching: pack → category → icons.
  const groups = useMemo(() => {
    const out: { pack: IconPackId; categories: [string, IconEntry[]][] }[] = [];
    for (const pack of ICON_PACK_ORDER) {
      const categories = new Map<string, IconEntry[]>();
      for (const entry of index ?? []) {
        if (entry.pack !== pack) continue;
        const list = categories.get(entry.category) ?? [];
        list.push(entry);
        categories.set(entry.category, list);
      }
      out.push({ pack, categories: [...categories] });
    }
    return out;
  }, [index]);

  // The icons a keyboard user can move through, in reading order.
  const visible = useMemo(() => {
    if (searching) return results;
    const list = [...favourites, ...recent];
    for (const group of groups) {
      if (collapsed.has(`pack:${group.pack}`)) continue;
      for (const [category, entries] of group.categories) {
        if (!collapsed.has(`category:${group.pack}:${category}`)) list.push(...entries);
      }
    }
    return list;
  }, [searching, results, favourites, recent, groups, collapsed]);

  // Fetch the SVGs of every pack that has a visible icon.
  useEffect(() => {
    const needed = new Set(visible.map((entry) => entry.pack));
    for (const pack of needed) {
      if (svgs[pack]) continue;
      loadIconPack(pack)
        .then((raw) => {
          const clean: Record<string, string> = {};
          for (const [id, svg] of Object.entries(raw)) {
            try {
              clean[id] = sanitizeIconSvg(svg);
            } catch {
              // Skip an icon that cannot be shown rather than the whole pack.
            }
          }
          setSvgs((current) => ({ ...current, [pack]: clean }));
        })
        .catch(() => setFailed(true));
    }
  }, [visible, svgs]);

  const tileKey = (section: string, id: string) => `${section}|${id}`;
  // The first place each icon appears is the one keyboard focus moves to.
  const firstSection = useMemo(() => {
    const map = new Map<string, string>();
    if (searching) {
      for (const entry of results) map.set(entry.id, "results");
      return map;
    }
    for (const entry of favourites) if (!map.has(entry.id)) map.set(entry.id, "favourites");
    for (const entry of recent) if (!map.has(entry.id)) map.set(entry.id, "recent");
    for (const group of groups) {
      for (const [category, entries] of group.categories) {
        for (const entry of entries) {
          if (!map.has(entry.id)) map.set(entry.id, `${group.pack}:${category}`);
        }
      }
    }
    return map;
  }, [searching, results, favourites, recent, groups]);
  const order = useMemo(() => {
    const seen = new Set<string>();
    return visible.filter((entry) => !seen.has(entry.id) && seen.add(entry.id));
  }, [visible]);
  const currentId =
    activeId && order.some((entry) => entry.id === activeId)
      ? activeId
      : order[0]?.id ?? null;

  const focusTile = useCallback(
    (id: string) => {
      setActiveId(id);
      const section = firstSection.get(id);
      if (section) tileRefs.current.get(tileKey(section, id))?.focus();
    },
    [firstSection],
  );

  const add = useCallback(
    async (entry: IconEntry) => {
      if (!engine || disabled || !available) return;
      try {
        await placeIcon(engine, entry, userId);
        setPreferences(readIconPreferences(userId));
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Could not add that icon.");
      }
    },
    [engine, disabled, available, userId],
  );

  const toggleFavourite = (entry: IconEntry) => {
    setPreferences(toggleFavouriteIcon(userId, entry.id));
  };

  const onTileKeyDown = (event: ReactKeyboardEvent, entry: IconEntry) => {
    const position = order.findIndex((item) => item.id === entry.id);
    const move = (to: number) => {
      const next = order[Math.max(0, Math.min(order.length - 1, to))];
      if (next) {
        event.preventDefault();
        focusTile(next.id);
      }
    };
    switch (event.key) {
      case "ArrowRight":
        move(position + 1);
        break;
      case "ArrowLeft":
        move(position - 1);
        break;
      case "ArrowDown":
        move(position + COLUMNS);
        break;
      case "ArrowUp":
        if (position < COLUMNS) {
          event.preventDefault();
          searchRef.current?.focus();
        } else {
          move(position - COLUMNS);
        }
        break;
      case "Home":
        move(0);
        break;
      case "End":
        move(order.length - 1);
        break;
      case "f":
      case "F":
        event.preventDefault();
        toggleFavourite(entry);
        break;
      case "Escape":
        event.preventDefault();
        onClose();
        break;
      default:
        return;
    }
  };

  const renderTiles = (section: string, entries: IconEntry[], label: string) => (
    <div className="icon-library-grid" role="group" aria-label={label}>
      {entries.map((entry) => {
        const svg = svgs[entry.pack]?.[entry.id];
        const pack = ICON_PACKS[entry.pack];
        const favourite = preferences.favourites.includes(entry.id);
        const primary = firstSection.get(entry.id) === section;
        return (
          <div key={entry.id} className="icon-library-tile-wrap">
            <button
              ref={(node) => {
                const key = tileKey(section, entry.id);
                if (node) tileRefs.current.set(key, node);
                else tileRefs.current.delete(key);
              }}
              type="button"
              className="icon-library-tile"
              data-pack={entry.pack}
              title={`${entry.name} · ${pack.name}`}
              aria-label={`${entry.name}, ${pack.name}${favourite ? ", favourite" : ""}`}
              tabIndex={primary && entry.id === currentId ? 0 : -1}
              disabled={disabled || !available}
              draggable={!disabled && available}
              onFocus={() => setActiveId(entry.id)}
              onDragStart={(event) => {
                event.dataTransfer.setData(ICON_DRAG_TYPE, iconDragData(entry));
                event.dataTransfer.effectAllowed = "copy";
              }}
              onClick={() => void add(entry)}
              onKeyDown={(event) => onTileKeyDown(event, entry)}
            >
              {svg ? (
                <span
                  className="icon-library-svg"
                  aria-hidden="true"
                  // Sanitised when the pack loaded.
                  dangerouslySetInnerHTML={{ __html: svg }}
                />
              ) : (
                <span className="icon-library-placeholder" aria-hidden="true" />
              )}
              <span className="icon-library-name" aria-hidden="true">
                {entry.name}
              </span>
            </button>
            <button
              type="button"
              className="icon-library-star"
              data-on={favourite}
              tabIndex={-1}
              aria-label={`${favourite ? "Remove" : "Add"} ${entry.name} ${favourite ? "from" : "to"} favourites`}
              title={favourite ? "Remove from favourites (F)" : "Add to favourites (F)"}
              onClick={() => toggleFavourite(entry)}
            >
              <Star aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );

  const toggle = (key: string) =>
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  return (
    <aside className="icon-library pointer-events-auto" aria-label="Icon library">
      <header className="icon-library-head">
        <h2>Icons</h2>
        <button
          type="button"
          className="icon-library-close"
          aria-label="Close icon library"
          onClick={onClose}
        >
          <X aria-hidden="true" />
        </button>
      </header>
      <label className="icon-library-search">
        <Search aria-hidden="true" />
        <input
          ref={searchRef}
          type="search"
          value={query}
          placeholder="Search icons"
          aria-label="Search icons"
          aria-describedby="icon-library-count"
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown" && currentId) {
              event.preventDefault();
              focusTile(currentId);
            } else if (event.key === "Enter" && searching && results[0]) {
              event.preventDefault();
              void add(results[0]);
            } else if (event.key === "Escape") {
              event.preventDefault();
              if (query) setQuery("");
              else onClose();
            }
          }}
        />
      </label>
      <p id="icon-library-count" className="icon-library-count" aria-live="polite">
        {searching
          ? results.length
            ? `${results.length} icon${results.length === 1 ? "" : "s"}`
            : "No icons match. Try a service or shape name."
          : "Click to add, or drag onto the board."}
      </p>

      <div className="icon-library-body">
        {!available ? (
          <p className="icon-library-note">The icon library is part of SketchFlow Pro.</p>
        ) : failed ? (
          <p className="icon-library-note">The icon library could not load. Check your connection and reopen the panel.</p>
        ) : !index ? (
          <p className="icon-library-note">Loading icons…</p>
        ) : searching ? (
          results.length ? renderTiles("results", results, "Search results") : null
        ) : (
          <>
            {favourites.length ? (
              <section className="icon-library-section">
                <h3 className="icon-library-subhead">Favourites</h3>
                {renderTiles("favourites", favourites, "Favourites")}
              </section>
            ) : null}
            {recent.length ? (
              <section className="icon-library-section">
                <h3 className="icon-library-subhead">Recently used</h3>
                {renderTiles("recent", recent, "Recently used")}
              </section>
            ) : null}
            {groups.map((group) => {
              const packKey = `pack:${group.pack}`;
              const open = !collapsed.has(packKey);
              const pack = ICON_PACKS[group.pack];
              return (
                <section key={group.pack} className="icon-library-section">
                  <h3>
                    <button
                      type="button"
                      className="icon-library-pack"
                      aria-expanded={open}
                      onClick={() => toggle(packKey)}
                    >
                      <ChevronDown aria-hidden="true" data-open={open} />
                      {pack.name}
                      <span>{group.categories.reduce((n, [, list]) => n + list.length, 0)}</span>
                    </button>
                  </h3>
                  {open && pack.note ? (
                    <p className="icon-library-pack-note">{pack.note}</p>
                  ) : null}
                  {open
                    ? group.categories.map(([category, entries]) => {
                        const key = `category:${group.pack}:${category}`;
                        const categoryOpen = !collapsed.has(key);
                        return (
                          <div key={category} className="icon-library-category">
                            <h4>
                              <button
                                type="button"
                                aria-expanded={categoryOpen}
                                onClick={() => toggle(key)}
                              >
                                <ChevronDown aria-hidden="true" data-open={categoryOpen} />
                                {category}
                              </button>
                            </h4>
                            {categoryOpen
                              ? renderTiles(`${group.pack}:${category}`, entries, `${pack.name} ${category}`)
                              : null}
                          </div>
                        );
                      })
                    : null}
                </section>
              );
            })}
          </>
        )}
      </div>
      <footer className="icon-library-foot">
        <a href={`${import.meta.env.BASE_URL.replace(/\/$/, "")}/icons/LICENSES.md`} target="_blank" rel="noreferrer">
          Icon licences
        </a>
      </footer>
    </aside>
  );
}
