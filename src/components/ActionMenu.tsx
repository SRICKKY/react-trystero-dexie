import {
  createContext,
  useContext,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { Check } from "lucide-react";
import {
  Dropdown,
  DropdownDivider,
  DropdownPopover,
  DropdownTrigger,
  type DropdownPopoverProps,
} from "./boardui/dropdown";
import { MENU_ITEM, MENU_ITEM_INTERACTIVE } from "./boardui/menu-styles";
import { cx } from "./boardui/cx";
import { MENU_PANEL, MENU_ROW, MENU_SEPARATOR } from "./menuStyle";

const CloseMenu = createContext<() => void>(() => {});

/** Classes that make a button look like a Radix Themes IconButton. */
export function radixIconButtonClass({
  size,
  variant,
}: {
  size: "1" | "2" | "3";
  variant: "ghost" | "soft" | "outline" | "surface" | "solid";
}): string {
  return `rt-reset rt-BaseButton rt-r-size-${size} rt-variant-${variant} rt-IconButton`;
}

/**
 * A menu of actions, as BoardUI's compact Dropdown: a trigger button that
 * opens a panel of rows. Choosing a row runs it and closes the menu. Arrow
 * keys move between rows. Anything else placed inside (a theme switch, a
 * swatch row) is shown as it is.
 */
export function ActionMenu({
  label,
  trigger,
  triggerLabel,
  triggerClassName,
  triggerAttributes,
  disabled = false,
  placement = "bottom end",
  offset,
  className,
  onOpenChange,
  children,
}: {
  /** Accessible name of the open menu. */
  label: string;
  /** The trigger's content, usually an icon. */
  trigger: ReactNode;
  triggerLabel: string;
  triggerClassName?: string;
  /** Extra attributes for the trigger, such as data-accent-color or aria-pressed. */
  triggerAttributes?: Record<string, string | boolean | undefined>;
  disabled?: boolean;
  placement?: DropdownPopoverProps["placement"];
  offset?: number;
  /** Classes on the panel, such as a width. */
  className?: string;
  onOpenChange?: (open: boolean) => void;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const change = (next: boolean) => {
    setOpen(next);
    onOpenChange?.(next);
  };
  return (
    <Dropdown isOpen={open} onOpenChange={change}>
      <DropdownTrigger
        aria-label={triggerLabel}
        isDisabled={disabled}
        className={triggerClassName}
        {...triggerAttributes}
      >
        {trigger}
      </DropdownTrigger>
      <DropdownPopover
        aria-label={label}
        placement={placement}
        offset={offset}
        variant="compact"
        className={cx(
          "w-max min-w-[200px] max-w-[320px]",
          MENU_PANEL,
          className,
        )}
      >
        <CloseMenu.Provider value={() => change(false)}>
          <div
            role="menu"
            aria-label={label}
            className="flex flex-col gap-1"
            onKeyDown={moveFocus}
          >
            {children}
          </div>
        </CloseMenu.Provider>
      </DropdownPopover>
    </Dropdown>
  );
}

function moveFocus(event: KeyboardEvent<HTMLDivElement>) {
  const keys = ["ArrowDown", "ArrowUp", "Home", "End"];
  if (!keys.includes(event.key)) return;
  const rows = Array.from(
    event.currentTarget.querySelectorAll<HTMLElement>(
      '[role^="menuitem"]:not([aria-disabled="true"])',
    ),
  );
  if (!rows.length) return;
  event.preventDefault();
  const at = rows.indexOf(document.activeElement as HTMLElement);
  let next = 0;
  if (event.key === "End") next = rows.length - 1;
  else if (event.key === "ArrowDown")
    next = at < 0 ? 0 : (at + 1) % rows.length;
  else if (event.key === "ArrowUp")
    next = at < 0 ? rows.length - 1 : (at - 1 + rows.length) % rows.length;
  rows[next].focus();
}

const ROW = cx(MENU_ITEM, MENU_ROW);

export function ActionMenuItem({
  icon,
  shortcut,
  trailing,
  danger = false,
  disabled = false,
  onSelect,
  children,
}: {
  icon?: ReactNode;
  /** Keyboard shortcut shown at the end of the row. */
  shortcut?: string;
  /** Anything else at the end of the row, such as a count or badge. */
  trailing?: ReactNode;
  danger?: boolean;
  disabled?: boolean;
  onSelect: () => void;
  children: ReactNode;
}) {
  const close = useContext(CloseMenu);
  return (
    <button
      type="button"
      role="menuitem"
      aria-disabled={disabled || undefined}
      tabIndex={-1}
      className={cx(
        ROW,
        disabled
          ? // Dimmed rather than BoardUI's disabled text colour, which
            // nearly matches the dark panel.
            cx(
              "cursor-not-allowed opacity-45",
              danger && "text-text-destructive",
            )
          : cx(MENU_ITEM_INTERACTIVE, danger && "text-text-destructive"),
      )}
      onClick={() => {
        if (disabled) return;
        close();
        onSelect();
      }}
    >
      {icon ? <RowIcon inherit={danger}>{icon}</RowIcon> : null}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {trailing}
      {shortcut ? (
        <kbd className="shrink-0 font-[inherit] text-text-tertiary">
          {shortcut}
        </kbd>
      ) : null}
    </button>
  );
}

/** A row that turns a setting on or off. The menu stays open. */
export function ActionMenuCheckItem({
  checked,
  onChange,
  children,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="menuitemcheckbox"
      aria-checked={checked}
      tabIndex={-1}
      className={cx(ROW, MENU_ITEM_INTERACTIVE)}
      onClick={() => onChange(!checked)}
    >
      <RowIcon>{checked ? <Check /> : null}</RowIcon>
      <span className="min-w-0 flex-1 truncate">{children}</span>
    </button>
  );
}

/** A muted heading over the rows that follow it. */
export function ActionMenuLabel({ children }: { children: ReactNode }) {
  return (
    <div className="px-2 pt-1.5 pb-0.5 text-[12px] leading-none font-medium text-text-secondary">
      {children}
    </div>
  );
}

export function ActionMenuDivider() {
  return <DropdownDivider className={MENU_SEPARATOR} />;
}

function RowIcon({
  inherit = false,
  children,
}: {
  /** Take the row's colour, as a destructive row's icon does. */
  inherit?: boolean;
  children: ReactNode;
}) {
  return (
    <span
      aria-hidden
      className={cx(
        "flex size-4 shrink-0 items-center justify-center [&_svg]:size-4",
        !inherit && "text-text-secondary",
      )}
    >
      {children}
    </span>
  );
}
