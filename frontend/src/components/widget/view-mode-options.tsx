"use client";

import { TEXT } from "@/config/texts";
import Icon from "@/components/ui/icon";
import type { IconName } from "@/config/icons";
import {
  ListItem,
  SegmentedControl,
} from "@/components/ui/buttons";

export type ViewMode = "list" | "grid";
export type ViewModeOptionsVariant = "toggle" | "list";

const VIEW_MODES: { value: ViewMode; label: string; icon: IconName }[] = [
  { value: "list", label: TEXT.viewOptions.listView, icon: "viewList" },
  { value: "grid", label: TEXT.viewOptions.gridView, icon: "viewGrid" },
];

interface ViewModeOptionsProps {
  value: ViewMode;
  onChange: (mode: ViewMode) => void;
  variant?: ViewModeOptionsVariant;
}

export default function ViewModeOptions({
  value,
  onChange,
  variant = "toggle",
}: ViewModeOptionsProps) {
  if (variant === "toggle") {
    return (
      <SegmentedControl
        value={value}
        onChange={onChange}
        options={VIEW_MODES.map((mode) => ({
          ...mode,
          icon: <Icon name={mode.icon} />,
        }))}
        ariaLabel={TEXT.viewOptions.layout}
      />
    );
  }

  return (
    <div className="px-2 pb-1">
      {VIEW_MODES.map((mode) => {
        const active = value === mode.value;

        return (
          <ListItem
            key={mode.value}
            size="sm"
            active={active}
            leading={
              <span className="text-base leading-none">
                <Icon name={mode.icon} />
              </span>
            }
            trailing={active ? <Icon name="check" className="text-xs" /> : undefined}
            onClick={() => onChange(mode.value)}
          >
            {mode.label}
          </ListItem>
        );
      })}
    </div>
  );
}
