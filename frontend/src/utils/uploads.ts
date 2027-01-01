import {
  createDirectory,
  listFiles,
  uploadFile,
  UploadConflictError,
  type UploadProgress,
} from "@/utils/api";
import { TEXT } from "@/config/texts";
import { joinPath } from "@/utils/paths";

export const MAX_UPLOAD_FILES = 1000;

const UPLOAD_CONCURRENCY = 4;

export interface UploadFile {
  file: File;
  relativePath: string;
}

export interface UploadJob {
  id: string;
  name: string;
  size: number;
  progress: number;
  loaded: number;
  status: "uploading" | "completed" | "failed";
  error?: string;
}

export type UploadJobUpdate = Partial<
  Pick<UploadJob, "progress" | "loaded" | "status" | "error">
>;

export function isExternalFileDrag(dataTransfer: DataTransfer) {
  const types = Array.from(dataTransfer.types);
  return (
    types.includes("Files") &&
    !types.includes("application/x-file-entry")
  );
}

export function toUploadFiles(files: File[]): UploadFile[] {
  return files.map((file) => ({ file, relativePath: file.name }));
}

export function toUploadFilesWithRelativePaths(files: File[]): UploadFile[] {
  return files.map((file) => ({
    file,
    relativePath:
      (file as File & { webkitRelativePath?: string }).webkitRelativePath ||
      file.name,
  }));
}

export function getDroppedEntries(
  dataTransfer: DataTransfer
): FileSystemEntry[] {
  return Array.from(dataTransfer.items)
    .map((item) => {
      const directoryItem = item as DataTransferItem & {
        webkitGetAsEntry?: () => FileSystemEntry | null;
      };
      return directoryItem.webkitGetAsEntry?.() ?? null;
    })
    .filter((entry): entry is FileSystemEntry => entry !== null);
}

export function createUploadJobs(files: UploadFile[]): UploadJob[] {
  return files.map(({ file, relativePath }) => ({
    id: `${Date.now()}-${Math.random().toString(36).slice(2)}-${relativePath}`,
    name: relativePath,
    size: file.size,
    progress: 0,
    loaded: 0,
    status: "uploading",
  }));
}

interface DirectoryCache {
  verified: Set<string>;
  pending: Map<string, Promise<void>>;
}

function createDirectoryCache(path: string): DirectoryCache {
  return {
    verified: new Set([path]),
    pending: new Map(),
  };
}

async function uploadJob(
  path: string,
  { file, relativePath }: UploadFile,
  job: UploadJob,
  cache: DirectoryCache,
  onUpdate: (jobId: string, update: UploadJobUpdate) => void
): Promise<void> {
  const segments = relativePath
    .replace(/\\/g, "/")
    .split("/")
    .filter((segment) => segment && segment !== "." && segment !== "..");

  if (segments.length === 0) {
    onUpdate(job.id, { status: "failed", error: TEXT.error.uploadFile });
    return;
  }

  const fileName = segments.pop()!;

  try {
    const parentPath = await ensureDirectories(path, segments, cache);
    await uploadFileConfirmed(
      joinPath(parentPath, fileName),
      file,
      (progress) => {
        onUpdate(job.id, {
          progress: progress.percent,
          loaded: progress.loaded,
        });
      }
    );
    onUpdate(job.id, {
      progress: 100,
      loaded: job.size,
      status: "completed",
    });
  } catch (err) {
    onUpdate(job.id, {
      status: "failed",
      error: err instanceof Error ? err.message : TEXT.error.uploadFile,
    });
  }
}

export async function uploadFiles(
  path: string,
  files: UploadFile[],
  jobs: UploadJob[],
  onUpdate: (jobId: string, update: UploadJobUpdate) => void
): Promise<void> {
  const cache = createDirectoryCache(path);
  let nextIndex = 0;

  const worker = async () => {
    for (;;) {
      const index = nextIndex;
      nextIndex += 1;
      if (index >= jobs.length) return;
      await uploadJob(path, files[index], jobs[index], cache, onUpdate);
    }
  };

  const workers = Array.from(
    { length: Math.min(UPLOAD_CONCURRENCY, jobs.length) },
    () => worker()
  );
  await Promise.all(workers);
}

async function uploadFileConfirmed(
  path: string,
  file: File,
  onProgress: (progress: UploadProgress) => void
) {
  try {
    await uploadFile(path, file, onProgress);
  } catch (err) {
    if (!(err instanceof UploadConflictError)) throw err;
    if (!window.confirm(TEXT.message.confirmOverwrite(file.name))) throw err;
    await uploadFile(path, file, onProgress, true);
  }
}

async function findDirectory(parentPath: string, directoryName: string) {
  let page = 1;

  for (;;) {
    const result = await listFiles(parentPath, {
      q: directoryName,
      page,
      pageSize: 1000,
    });
    const existing = result.entries.find(
      (entry) => entry.name === directoryName
    );
    if (existing || !result.has_more) return existing;
    page += 1;
  }
}

async function ensureDirectories(
  path: string,
  segments: string[],
  cache: DirectoryCache
): Promise<string> {
  let parentPath = path;

  for (const directoryName of segments) {
    const nextPath = joinPath(parentPath, directoryName);
    if (!cache.verified.has(nextPath)) {
      const parent = parentPath;
      let pending = cache.pending.get(nextPath);
      if (!pending) {
        pending = (async () => {
          const existing = await findDirectory(parent, directoryName);
          if (existing && !existing.is_dir) {
            throw new Error(`${directoryName} is not a directory`);
          }
          if (!existing) await createDirectory(nextPath);
        })();
        cache.pending.set(nextPath, pending);
      }
      try {
        await pending;
        cache.verified.add(nextPath);
      } finally {
        if (cache.pending.get(nextPath) === pending) {
          cache.pending.delete(nextPath);
        }
      }
    }
    parentPath = nextPath;
  }

  return parentPath;
}

async function walkDroppedEntries(
  entries: FileSystemEntry[],
  onFile: (file: UploadFile) => Promise<void>,
  parent = "",
  counter = { count: 0 }
): Promise<void> {
  for (const entry of entries) {
    const relativePath = parent ? `${parent}/${entry.name}` : entry.name;
    if (entry.isFile) {
      counter.count += 1;
      if (counter.count > MAX_UPLOAD_FILES) {
        throw new Error(TEXT.error.tooManyUploadFiles(MAX_UPLOAD_FILES));
      }
      const file = await new Promise<File>((resolve, reject) => {
        (entry as FileSystemFileEntry).file(resolve, reject);
      });
      await onFile({ file, relativePath });
      continue;
    }

    if (!entry.isDirectory) continue;
    const reader = (entry as FileSystemDirectoryEntry).createReader();
    while (true) {
      const batch = await new Promise<FileSystemEntry[]>((resolve, reject) => {
        reader.readEntries(resolve, reject);
      });
      if (batch.length === 0) break;
      await walkDroppedEntries(batch, onFile, relativePath, counter);
    }
  }
}

export async function uploadDroppedEntries(
  path: string,
  entries: FileSystemEntry[],
  onJob: (job: UploadJob) => void,
  onUpdate: (jobId: string, update: UploadJobUpdate) => void
): Promise<void> {
  const cache = createDirectoryCache(path);
  const active = new Set<Promise<void>>();

  const schedule = async (upload: UploadFile) => {
    const [job] = createUploadJobs([upload]);
    onJob(job);
    const task = uploadJob(path, upload, job, cache, onUpdate).finally(() => {
      active.delete(task);
    });
    active.add(task);
    if (active.size >= UPLOAD_CONCURRENCY) {
      await Promise.race(active);
    }
  };

  try {
    await walkDroppedEntries(entries, schedule);
  } finally {
    await Promise.all(active);
  }
}
