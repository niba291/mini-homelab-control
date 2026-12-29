import { describe, expect, it } from "vitest";
import { isFileSortField, isFileTypeFilter } from "@/config/file-options";

describe("file options validation", () => {
  it("accepts known filters and sort fields", () => {
    expect(isFileTypeFilter("document")).toBe(true);
    expect(isFileTypeFilter("unknown")).toBe(false);
    expect(isFileSortField("date")).toBe(true);
    expect(isFileSortField("created")).toBe(false);
  });
});
