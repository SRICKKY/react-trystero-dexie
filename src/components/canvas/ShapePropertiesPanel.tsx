import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  ChartPie,
  ChevronDown,
  Clock3,
  RotateCw,
  X,
  type LucideIcon,
} from "lucide-react";
import {
  isGeometryShape,
  type CanvasEngine,
  type ShapeGeometryPatch,
} from "../../features/canvas/engine/CanvasEngine";
import { selectionBounds } from "../../features/canvas/geometry/bounds";
import { FULL_ELLIPSE_SWEEP, type SketchElement } from "../../types/element";
import "./ShapePropertiesPanel.css";

const SHAPE_NAMES = {
  rectangle: "Rectangle",
  ellipse: "Ellipse",
  diamond: "Diamond",
} as const;

/** Redraw whenever the board, the selection or the history changes. */
function useEngineTick(engine: CanvasEngine): void {
  const [, setTick] = useState(0);
  useEffect(() => {
    const bump = () => setTick((tick) => tick + 1);
    const offs = (["change", "selection", "history", "remote"] as const).map(
      (event) => engine.on(event, bump),
    );
    return () => offs.forEach((off) => off());
  }, [engine]);
}

/** Board numbers to two decimals, without trailing zeros. */
function format(value: number): string {
  return String(Math.round(value * 100) / 100);
}

function toDegrees(radians: number): number {
  const degrees = ((radians * 180) / Math.PI) % 360;
  return degrees < 0 ? degrees + 360 : degrees;
}

/**
 * Excalidraw-style "Canvas & Shape properties": the board's size, and the
 * selected rectangle, ellipse or diamond's position, size and angle. An
 * ellipse also gets the start and sweep of its arc.
 */
export function ShapePropertiesPanel({
  engine,
  onClose,
}: {
  engine: CanvasEngine;
  onClose: () => void;
}) {
  useEngineTick(engine);
  const [generalOpen, setGeneralOpen] = useState(true);
  const [shapeOpen, setShapeOpen] = useState(true);
  const elements = engine.getElements();
  const scene = selectionBounds(elements);
  const selected = engine.selectedElements();
  const shape = selected.length === 1 ? selected[0]! : null;

  return (
    <aside
      className="shape-properties pointer-events-auto"
      aria-label="Canvas and shape properties"
      onPointerDown={(event) => event.stopPropagation()}
    >
      <header className="shape-properties-header">
        <h2>Properties</h2>
        <button
          type="button"
          className="shape-properties-close"
          aria-label="Close properties"
          onClick={onClose}
        >
          <X aria-hidden="true" />
        </button>
      </header>

      <Section title="General" open={generalOpen} onToggle={setGeneralOpen}>
        <h3>Scene</h3>
        <dl className="shape-properties-stats">
          <Stat label="Shapes" value={String(elements.length)} />
          <Stat label="Width" value={scene ? format(scene.width) : "0"} />
          <Stat label="Height" value={scene ? format(scene.height) : "0"} />
        </dl>
      </Section>

      <Section
        title="Shape properties"
        open={shapeOpen}
        onToggle={setShapeOpen}
      >
        {shape && isGeometryShape(shape) ? (
          <ShapeFields engine={engine} shape={shape} />
        ) : (
          <p className="shape-properties-empty">
            {selected.length > 1
              ? "Select one shape to edit its properties."
              : "Select a rectangle, ellipse or diamond to edit it."}
          </p>
        )}
      </Section>
    </aside>
  );
}

function ShapeFields({
  engine,
  shape,
}: {
  engine: CanvasEngine;
  shape: Extract<SketchElement, { type: "rectangle" | "ellipse" | "diamond" }>;
}) {
  const disabled = engine.readOnly || shape.locked;
  const set = (patch: ShapeGeometryPatch) =>
    engine.setShapeGeometry(shape.id, patch, { live: true });
  const finish = (keep: boolean) => engine.finishShapeGeometryEdit(keep);
  return (
    <>
      <h3>{SHAPE_NAMES[shape.type]}</h3>
      {shape.locked ? (
        <p className="shape-properties-empty">Unlock this shape to edit it.</p>
      ) : null}
      <div className="shape-properties-grid">
        <NumberField
          label="X"
          title="X position"
          value={shape.x}
          disabled={disabled}
          onFinish={finish}
          onValue={(x) => set({ x })}
        />
        <NumberField
          label="Y"
          title="Y position"
          value={shape.y}
          disabled={disabled}
          onFinish={finish}
          onValue={(y) => set({ y })}
        />
        <NumberField
          label="W"
          title="Width"
          value={shape.width}
          min={1}
          disabled={disabled}
          onFinish={finish}
          onValue={(width) => set({ width })}
        />
        <NumberField
          label="H"
          title="Height"
          value={shape.height}
          min={1}
          disabled={disabled}
          onFinish={finish}
          onValue={(height) => set({ height })}
        />
        <NumberField
          label="Angle"
          icon={RotateCw}
          title="Angle in degrees"
          value={toDegrees(shape.rotation)}
          unit="°"
          disabled={disabled}
          onFinish={finish}
          onValue={(angle) => set({ angle })}
        />
        {shape.type === "ellipse" ? (
          <>
            <NumberField
              label="Start"
              icon={Clock3}
              title="Where the arc starts, in degrees clockwise from 3 o'clock"
              value={shape.startAngle ?? 0}
              unit="°"
              disabled={disabled}
              onFinish={finish}
              onValue={(startAngle) => set({ startAngle })}
            />
            <NumberField
              label="Sweep"
              icon={ChartPie}
              title="How far the arc reaches, in degrees (360 is a whole ellipse)"
              value={shape.sweepAngle ?? FULL_ELLIPSE_SWEEP}
              unit="°"
              min={1}
              max={FULL_ELLIPSE_SWEEP}
              disabled={disabled}
              onFinish={finish}
              onValue={(sweepAngle) => set({ sweepAngle })}
            />
          </>
        ) : null}
      </div>
    </>
  );
}

function Section({
  title,
  open,
  onToggle,
  children,
}: {
  title: string;
  open: boolean;
  onToggle: (open: boolean) => void;
  children: ReactNode;
}) {
  return (
    <section className="shape-properties-section">
      <button
        type="button"
        className="shape-properties-toggle"
        aria-expanded={open}
        onClick={() => onToggle(!open)}
      >
        {title}
        <ChevronDown aria-hidden="true" data-open={open ? "" : undefined} />
      </button>
      {open ? <div className="shape-properties-body">{children}</div> : null}
    </section>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  const id = useId();
  return (
    <div className="shape-properties-stat">
      <dt id={id}>{label}</dt>
      <dd aria-labelledby={id}>{value}</dd>
    </div>
  );
}

/**
 * A number that changes the shape as it is typed or stepped with the arrow
 * keys. Leaving the field (or Enter) keeps the edit as one undo step; Escape
 * puts the shape back.
 */
function NumberField({
  label,
  icon: Icon,
  title,
  value,
  unit,
  min,
  max,
  disabled,
  onValue,
  onFinish,
}: {
  label: string;
  /** Shown in place of the label; the input's aria-label names it. */
  icon?: LucideIcon;
  title: string;
  value: number;
  unit?: string;
  min?: number;
  max?: number;
  disabled?: boolean;
  /** Applied right away, on every change. */
  onValue: (value: number) => void;
  /** The edit is over: keep it, or undo it (Escape). */
  onFinish: (keep: boolean) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const cancelled = useRef(false);
  const change = (text: string) => {
    setDraft(text);
    const next = Number.parseFloat(text);
    // Half-typed values ("", "-", "1e") wait for the next keystroke.
    if (!Number.isFinite(next)) return;
    let clamped = next;
    if (min != null) clamped = Math.max(min, clamped);
    if (max != null) clamped = Math.min(max, clamped);
    onValue(clamped);
  };
  const finish = () => {
    const keep = !cancelled.current;
    cancelled.current = false;
    setDraft(null);
    onFinish(keep);
  };
  return (
    <label className="shape-properties-field" title={title}>
      <span className="shape-properties-label">
        {Icon ? <Icon aria-hidden="true" /> : label}
      </span>
      <input
        type="number"
        inputMode="decimal"
        step="any"
        min={min}
        max={max}
        aria-label={title}
        value={draft ?? format(value)}
        disabled={disabled}
        onChange={(event) => change(event.currentTarget.value)}
        onBlur={finish}
        onKeyDown={(event) => {
          // Keep Delete, letters and arrows from reaching the canvas.
          event.stopPropagation();
          if (event.key === "Enter") {
            event.currentTarget.blur();
          } else if (event.key === "Escape") {
            cancelled.current = true;
            event.currentTarget.blur();
          }
        }}
      />
      {unit ? <span className="shape-properties-unit">{unit}</span> : null}
    </label>
  );
}

export default ShapePropertiesPanel;
