/**
 * Lite replacement for src/features/personal-progress/cloudBackup.ts (the Personal cloud of the owner).
 *
 * The Lite has no account and no cloud. Same exports as the original, so shared modules that import it (cloud
 * library sync, cloud voice, the problem report) still compile, but nothing here names the owner's project, key or
 * pages, and no Supabase client library is bundled: the client is the Lite's offline stub, which answers every call
 * with LOCAL_ONLY.
 */
import { supabase } from "./supabaseClient";

const UNAVAILABLE = "Indisponível no Piteco Lite: não há conta nem nuvem.";

export const PERSONAL_PROGRESS_PROJECT_ID = "";
export const PERSONAL_PROGRESS_PROJECT_URL = "";
export const PERSONAL_PROGRESS_PUBLISHABLE_KEY = "";
export const AUTH_RETURN_PAGE = "";
export const personalProgressClient = supabase;

export type ProgressBackupRecord = {
  id: string;
  device_id: string;
  schema_version: number;
  payload: unknown;
  payload_sha256: string;
  record_counts: { studyAnswers: number; advancedAnswers: number };
  created_at: string;
};

export type ProgressSyncResult = {
  uploaded: boolean;
  downloaded: number;
  studyAnswersAdded: number;
  advancedAnswersAdded: number;
  alreadyPresent: number;
};

export async function requestProgressBackupCode(_email: string): Promise<void> {
  throw new Error(UNAVAILABLE);
}

export async function verifyProgressBackupCode(_email: string, _token: string): Promise<never> {
  throw new Error(UNAVAILABLE);
}

export async function listProgressBackups(_userId: string): Promise<ProgressBackupRecord[]> {
  return [];
}

export async function saveProgressBackup(_userId: string): Promise<ProgressBackupRecord> {
  throw new Error(UNAVAILABLE);
}

export type ProgressSyncRemote = {
  list: typeof listProgressBackups;
  save: (...args: unknown[]) => Promise<unknown>;
};

export class ProgressSyncConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProgressSyncConflictError";
  }
}

export function mergeCloudProgressPayloads<T>(local: T, _remote?: unknown): T {
  return local;
}

export async function syncProgress(..._args: unknown[]): Promise<ProgressSyncResult> {
  return { uploaded: false, downloaded: 0, studyAnswersAdded: 0, advancedAnswersAdded: 0, alreadyPresent: 0 };
}

export async function restoreProgressBackup(_record: ProgressBackupRecord): Promise<never> {
  throw new Error(UNAVAILABLE);
}
