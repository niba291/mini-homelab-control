import { ENV } from "@/config/env";

export interface SavedCommand {
  id: string;
  name: string;
  command: string;
  arguments: string;
  description: string;
  createdAt: number;
  updatedAt: number;
}

const STORAGE_KEY = `${ENV.storagePrefix}:terminal-saved-commands`;
const VARIABLE_PATTERN = /\{([a-zA-Z_][a-zA-Z0-9_-]*)\}/g;

export function getSavedCommandVariables(item: SavedCommand): string[] {
  const command = [item.command, item.arguments].join(" ");
  return [...new Set([...command.matchAll(VARIABLE_PATTERN)].map((match) => match[1]))];
}

export function resolveSavedCommand(
  item: SavedCommand,
  values: Record<string, string>
): string {
  const command = [item.command, item.arguments].filter(Boolean).join(" ");
  return command.replace(VARIABLE_PATTERN, (_marker, name: string) => {
    const value = values[name] ?? "";
    return `'${value.replace(/'/g, "'\\''")}'`;
  });
}

export function parseSavedCommands(value: unknown): SavedCommand[] {
  if (!Array.isArray(value)) return [];

  return value
    .filter(
      (item): item is Record<string, unknown> =>
        !!item && typeof item === "object"
    )
    .map((item) => ({
      id:
        typeof item.id === "string"
          ? item.id
          : `saved-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      name: typeof item.name === "string" ? item.name : "",
      command: typeof item.command === "string" ? item.command : "",
      arguments: typeof item.arguments === "string" ? item.arguments : "",
      description:
        typeof item.description === "string" ? item.description : "",
      createdAt: typeof item.createdAt === "number" ? item.createdAt : Date.now(),
      updatedAt: typeof item.updatedAt === "number" ? item.updatedAt : Date.now(),
    }))
    .filter((item) => item.name.trim() && item.command.trim());
}

export function readSavedCommands(): SavedCommand[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return parseSavedCommands(raw ? JSON.parse(raw) : []);
  } catch {
    return [];
  }
}

export function writeSavedCommands(items: SavedCommand[]) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    return;
  }
}

export function createSavedCommand(input: {
  name: string;
  command: string;
  arguments?: string;
  description?: string;
}): SavedCommand {
  const now = Date.now();
  return {
    id: `saved-${now}-${Math.random().toString(36).slice(2, 8)}`,
    name: input.name.trim(),
    command: input.command.trim(),
    arguments: (input.arguments || "").trim(),
    description: (input.description || "").trim(),
    createdAt: now,
    updatedAt: now,
  };
}
