import { describe, expect, it } from "vitest";
import {
  formatBytes,
  getFileIcon,
  getMediaType,
  isEditableFile,
  matchesTypeFilter,
} from "@/utils/media";
import {
  buildBreadcrumbs,
  getParentPath,
  isSameOrInside,
  joinPath,
} from "@/utils/paths";
import {
  getSavedCommandVariables,
  resolveSavedCommand,
  type SavedCommand,
} from "@/utils/saved-commands";

describe("getMediaType", () => {
  it("classifies by extension case-insensitively", () => {
    expect(getMediaType("foto.JPG")).toBe("image");
    expect(getMediaType("clip.mp4")).toBe("video");
    expect(getMediaType("cancion.mp3")).toBe("audio");
    expect(getMediaType("doc.pdf")).toBe("pdf");
    expect(getMediaType("app.tsx")).toBe("code");
    expect(getMediaType("archivo.bin")).toBe("none");
  });
});

describe("matchesTypeFilter", () => {
  it("matches folder only for directories", () => {
    expect(matchesTypeFilter("x", true, "folder")).toBe(true);
    expect(matchesTypeFilter("x.txt", false, "folder")).toBe(false);
  });

  it("matches document and other sets", () => {
    expect(matchesTypeFilter("doc.pdf", false, "document")).toBe(true);
    expect(matchesTypeFilter("nota.txt", false, "document")).toBe(true);
    expect(matchesTypeFilter("archivo.bin", false, "other")).toBe(true);
    expect(matchesTypeFilter("nota.txt", false, "other")).toBe(false);
    expect(matchesTypeFilter("app.rs", false, "code")).toBe(true);
  });
});

describe("getFileIcon and isEditableFile", () => {
  it("maps folders and known types", () => {
    expect(getFileIcon("carpeta", true)).toBe("folder");
    expect(getFileIcon("foto.png", false)).toBe("image");
    expect(getFileIcon("pack.zip", false)).toBe("archive");
    expect(getFileIcon("main.rs", false)).toBe("code");
    expect(getFileIcon("archivo.bin", false)).toBe("file");
  });

  it("only allows text-like files in the editor", () => {
    expect(isEditableFile("nota.txt")).toBe(true);
    expect(isEditableFile("main.rs")).toBe(true);
    expect(isEditableFile("app.tsx")).toBe(true);
    expect(isEditableFile("pack.zip")).toBe(false);
    expect(isEditableFile("foto.png")).toBe(false);
    expect(isEditableFile("doc.docx")).toBe(false);
  });
});

describe("formatBytes", () => {
  it("formats sizes", () => {
    expect(formatBytes(0)).toBe("—");
    expect(formatBytes(500)).toBe("500 B");
    expect(formatBytes(2048)).toBe("2.0 KB");
  });
});

describe("paths", () => {
  it("builds breadcrumbs", () => {
    expect(buildBreadcrumbs("/")).toEqual([]);
    expect(buildBreadcrumbs("/a/b")).toEqual([
      { name: "a", path: "/a" },
      { name: "b", path: "/a/b" },
    ]);
  });

  it("gets parents and joins paths", () => {
    expect(getParentPath("/a/b")).toBe("/a");
    expect(getParentPath("/a")).toBe("/");
    expect(getParentPath("/")).toBeNull();
    expect(joinPath("/a/", "b")).toBe("/a/b");
    expect(joinPath("/", "b")).toBe("/b");
  });

  it("checks containment segment-wise", () => {
    expect(isSameOrInside("/a/b", "/a")).toBe(true);
    expect(isSameOrInside("/a", "/a")).toBe(true);
    expect(isSameOrInside("/ab", "/a")).toBe(false);
  });
});

describe("saved commands", () => {
  const item: SavedCommand = {
    id: "1",
    name: "saludo",
    command: "echo {nombre} {apellido} {nombre}",
    arguments: "--extra {extra}",
    description: "",
    createdAt: 0,
    updatedAt: 0,
  };

  it("extracts variables without duplicates", () => {
    expect(getSavedCommandVariables(item)).toEqual([
      "nombre",
      "apellido",
      "extra",
    ]);
  });

  it("quotes values for the shell", () => {
    expect(
      resolveSavedCommand(
        { ...item, command: "echo {msg}", arguments: "" },
        { msg: "a'b" }
      )
    ).toBe("echo 'a'\\''b'");
    expect(
      resolveSavedCommand(
        { ...item, command: "echo {msg}", arguments: "" },
        {}
      )
    ).toBe("echo ''");
  });
});
