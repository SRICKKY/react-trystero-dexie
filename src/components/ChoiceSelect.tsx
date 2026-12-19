import type { ReactNode } from "react";
import { Text } from "react-aria-components";
import { Check } from "lucide-react";
import {
  Select,
  SelectItem,
  type SelectProps,
  type SelectSize,
} from "./boardui/select";
import { cx } from "./boardui/cx";
import { useBoardUiDark } from "./boardui/portal";

export type Choice<V extends string> = {
  value: V;
  label: string;
  /** A second line under the label, in the open menu only. */
  description?: string;
  icon?: ReactNode;
};

/**
 * Pick one of a few values, as BoardUI's Select: a button showing the
 * current choice that opens a listbox. Menus with descriptions use the roomy
 * comfortable panel; plain lists use the compact one, as wide as the
 * trigger.
 */
export function ChoiceSelect<V extends string>({
  options,
  value,
  onChange,
  id,
  label,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledBy,
  placeholder,
  disabled = false,
  size = "md",
  className,
  triggerClassName,
  placement,
}: {
  options: readonly Choice<V>[];
  value: V | null;
  onChange: (value: V) => void;
  id?: string;
  /** Visible label above the trigger. Otherwise give aria-label or aria-labelledby. */
  label?: ReactNode;
  "aria-label"?: string;
  "aria-labelledby"?: string;
  placeholder?: string;
  disabled?: boolean;
  size?: SelectSize;
  className?: string;
  triggerClassName?: string;
  /** Where the menu opens against the trigger; by default centred below it. */
  placement?: SelectProps<object>["placement"];
}) {
  const selected = options.find((option) => option.value === value);
  const roomy = options.some((option) => option.description);
  const dark = useBoardUiDark();
  // The scope wrapper lets BoardUI's scoped styles reach a trigger placed
  // anywhere, such as in the editor; `display: contents` keeps it out of
  // the layout.
  return (
    <div className="bui-scope" style={{ display: "contents" }}>
      <Select
        id={id}
        label={label}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        placeholder={placeholder}
        isDisabled={disabled}
        size={size}
        variant={roomy ? "comfortable" : "compact"}
        className={cx("bui", dark && "dark", className)}
        triggerClassName={triggerClassName}
        placement={placement}
        value={selected ? selected.value : null}
        onChange={(key) => {
          const next = options.find((option) => option.value === key);
          if (next) onChange(next.value);
        }}
        renderValue={
          selected ? (
            <>
              {selected.icon ? <ChoiceIcon>{selected.icon}</ChoiceIcon> : null}
              <span className="truncate">{selected.label}</span>
            </>
          ) : undefined
        }
      >
        {options.map((option) => (
          <SelectItem
            key={option.value}
            id={option.value}
            textValue={option.label}
          >
            {option.icon ? <ChoiceIcon>{option.icon}</ChoiceIcon> : null}
            <span className="flex min-w-0 flex-1 flex-col">
              <Text slot="label" className="truncate">
                {option.label}
              </Text>
              {option.description ? (
                <Text
                  slot="description"
                  className="text-body-2-regular text-text-secondary"
                >
                  {option.description}
                </Text>
              ) : null}
            </span>
            {option.value === value ? (
              <Check
                className="size-4 shrink-0 text-text-secondary"
                aria-hidden
              />
            ) : null}
          </SelectItem>
        ))}
      </Select>
    </div>
  );
}

function ChoiceIcon({ children }: { children: ReactNode }) {
  return (
    <span
      aria-hidden
      className="flex size-5 shrink-0 items-center justify-center text-text-secondary [&_svg]:size-4"
    >
      {children}
    </span>
  );
}
