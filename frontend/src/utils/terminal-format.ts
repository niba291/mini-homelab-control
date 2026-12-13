import { SavedCommand } from "@/utils/saved-commands";

export function savedCommandText(item: SavedCommand) {
  return [item.command, item.arguments].filter(Boolean).join(" ");
}
