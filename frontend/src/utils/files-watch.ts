import { wsBaseUrl } from "@/config/env";

export function filesWatchSocketUrl(path: string): string {
  const params = new URLSearchParams();
  if (path) params.set("path", path);
  return `${wsBaseUrl()}/api/files/watch?${params.toString()}`;
}
