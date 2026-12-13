"use client";

import { Button } from "@/components/ui/buttons";
import Icon from "@/components/ui/icon";
import {
  FileSortField,
  SortDirection,
} from "@/hooks/use-file-sort";

interface FileSortHeaderProps {
  field: FileSortField;
  label: string;
  activeField: FileSortField;
  direction: SortDirection;
  onSort: (field: FileSortField) => void;
}

export default function FileSortHeader({
  field,
  label,
  activeField,
  direction,
  onSort,
}: FileSortHeaderProps) {
  const isActive = field === activeField;

  return (
    <div
      role="columnheader"
      aria-sort={
        isActive ? (direction === "asc" ? "ascending" : "descending") : "none"
      }
    >
      <Button
        variant="ghost"
        size="none"
        active={isActive}
        className="gap-1 px-1.5 py-1 text-[11px] font-semibold uppercase tracking-wide"
        onClick={() => onSort(field)}
        aria-label={`Ordenar por ${label}`}
      >
        {label}
        {isActive && (
          <span aria-hidden="true">
            <Icon
              name="sort"
              className={direction === "asc" ? "rotate-90" : "-rotate-90"}
            />
          </span>
        )}
      </Button>
    </div>
  );
}
