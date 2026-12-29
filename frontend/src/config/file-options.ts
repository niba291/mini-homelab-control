import type { IconName } from "@/config/icons";
import { TEXT } from "@/config/texts";
import type { FileSortField, SortDirection } from "@/utils/api";
import type { FileTypeFilter } from "@/utils/media";

export const FILE_FILTERS: {
  value: FileTypeFilter;
  label: string;
  icon: IconName;
}[] = [
  { value: "all", label: TEXT.viewOptions.filters.all, icon: "all" },
  { value: "folder", label: TEXT.viewOptions.filters.folder, icon: "folder" },
  { value: "image", label: TEXT.viewOptions.filters.image, icon: "image" },
  { value: "video", label: TEXT.viewOptions.filters.video, icon: "video" },
  { value: "audio", label: TEXT.viewOptions.filters.audio, icon: "audio" },
  { value: "document", label: TEXT.viewOptions.filters.document, icon: "document" },
  { value: "code", label: TEXT.viewOptions.filters.code, icon: "code" },
  { value: "other", label: TEXT.viewOptions.filters.other, icon: "other" },
];

export const FILE_SORT_FIELDS: { value: FileSortField; label: string }[] = [
  { value: "name", label: TEXT.label.name },
  { value: "size", label: TEXT.label.size },
  { value: "date", label: TEXT.label.modified },
];

export const DEFAULT_SORT_DIRECTION: Record<FileSortField, SortDirection> = {
  name: "asc",
  size: "desc",
  date: "desc",
};

export function isFileTypeFilter(value: unknown): value is FileTypeFilter {
  return FILE_FILTERS.some((filter) => filter.value === value);
}

export function isFileSortField(value: unknown): value is FileSortField {
  return FILE_SORT_FIELDS.some((field) => field.value === value);
}
