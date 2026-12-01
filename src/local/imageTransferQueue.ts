import type { SyncDatabase } from "./cloudRowSync";
import type { StoredStudyImage } from "./imageFileStore";
import { IMAGE_NATIVE_TYPES, IMAGE_QUEUE_MAX_ENQUEUE, IMAGE_TRANSFER_LEASE_MS, IMAGE_TRANSFER_MAX_WORKERS, IMAGE_TRANSFER_RETRY_MAX_MS } from "@/lib/imagePolicy";

export type ImageTransferDirection = "upload" | "download";
export interface ImageTransfer extends StoredStudyImage {
  owner: string;
  direction: ImageTransferDirection;
  attempt: number;
  token: string;
  uploadSessionUrl: string | null;
  uploadOffset: number;
}

const HASH = /^[a-f0-9]{64}$/;
const MIME = new Set<string>(IMAGE_NATIVE_TYPES);

/** A queue is local to one authenticated cloud account. No image bytes are stored here. */
export function imageTransferQueue(db: SyncDatabase) {
  const enqueueMany = async (owner: string, images: StoredStudyImage[], direction: ImageTransferDirection): Promise<void> => {
    if (!owner || images.length > IMAGE_QUEUE_MAX_ENQUEUE || !["upload", "download"].includes(direction) || images.some((image) => !HASH.test(image.hash) || !MIME.has(image.mime))) throw new Error("Transferência de imagem inválida.");
    await db.transaction(images.map((image) => ({ query: `INSERT INTO image_transfer_queue(owner_id,hash,mime,direction) VALUES ($1,$2,$3,$4)
      ON CONFLICT(owner_id,hash,direction) DO UPDATE SET state='pending',next_attempt_ms=0,last_error=NULL,
        lease_token=NULL,lease_until_ms=0,upload_session_url=NULL,upload_offset=0,verified_at_ms=0
      WHERE image_transfer_queue.state IN ('done','obsolete')`, values: [owner, image.hash, image.mime, direction] })));
  };
  return {
    async enqueue(owner: string, image: StoredStudyImage, direction: ImageTransferDirection): Promise<void> {
      await enqueueMany(owner, [image], direction);
    },
    enqueueMany,
    async claim(owner: string, now: number, limit: number, token: string): Promise<ImageTransfer[]> {
      const size = Math.max(0, Math.min(IMAGE_TRANSFER_MAX_WORKERS, Math.floor(limit)));
      if (!size) return [];
      const candidates = await db.select<{ hash: string; direction: ImageTransferDirection }>(
        `SELECT hash,direction FROM image_transfer_queue WHERE owner_id=$1 AND ((state='pending' AND next_attempt_ms <= $2) OR (state='running' AND lease_until_ms <= $2)) ORDER BY next_attempt_ms, hash LIMIT $3`,
        [owner, now, size],
      );
      if (!candidates.length) return [];
      await db.transaction(candidates.map((job) => ({
        query: `UPDATE image_transfer_queue SET state='running',lease_token=$1,lease_until_ms=$2,attempt=attempt+1
          WHERE owner_id=$3 AND hash=$4 AND direction=$5 AND ((state='pending' AND next_attempt_ms <= $6) OR (state='running' AND lease_until_ms <= $6))
          AND (SELECT COUNT(*) FROM image_transfer_queue AS active WHERE active.owner_id=$3 AND active.state='running' AND active.lease_until_ms > $6) < ${IMAGE_TRANSFER_MAX_WORKERS}`,
        values: [token, now + IMAGE_TRANSFER_LEASE_MS, owner, job.hash, job.direction, now],
      })));
      const rows = await db.select<{ owner_id: string; hash: string; mime: string; direction: ImageTransferDirection; attempt: number; upload_session_url: string | null; upload_offset: number }>(
        "SELECT owner_id,hash,mime,direction,attempt,upload_session_url,upload_offset FROM image_transfer_queue WHERE owner_id=$1 AND lease_token=$2 AND state='running'", [owner, token],
      );
      return rows.map((row) => ({ owner: row.owner_id, hash: row.hash, mime: row.mime, direction: row.direction, attempt: row.attempt, token,
        uploadSessionUrl: row.upload_session_url, uploadOffset: Number(row.upload_offset) || 0 }));
    },
    async saveUploadProgress(job: ImageTransfer, sessionUrl: string | null, offset: number): Promise<void> {
      if (!Number.isSafeInteger(offset) || offset < 0 || (sessionUrl !== null && (!sessionUrl.startsWith("https://") || sessionUrl.length > 2048))) throw new Error("Estado de upload inválido.");
      await db.transaction([{ query: `UPDATE image_transfer_queue SET upload_session_url=$1,upload_offset=$2
        WHERE owner_id=$3 AND hash=$4 AND direction='upload' AND state='running' AND lease_token=$5`,
        values: [sessionUrl, offset, job.owner, job.hash, job.token] }]);
    },
    async complete(job: ImageTransfer, verifiedAtMs = Date.now()): Promise<void> {
      if (!Number.isSafeInteger(verifiedAtMs) || verifiedAtMs < 0) throw new Error("Horário de verificação inválido.");
      await db.transaction([{ query: `UPDATE image_transfer_queue SET state='done',lease_token=NULL,lease_until_ms=0,last_error=NULL,upload_session_url=NULL,upload_offset=0,verified_at_ms=$1
        WHERE owner_id=$2 AND hash=$3 AND direction=$4 AND state='running' AND lease_token=$5`, values: [verifiedAtMs, job.owner, job.hash, job.direction, job.token] }]);
    },
    async obsolete(job: ImageTransfer): Promise<void> {
      await db.transaction([{ query: `UPDATE image_transfer_queue SET state='obsolete',lease_token=NULL,lease_until_ms=0,last_error=NULL,upload_session_url=NULL,upload_offset=0
        WHERE owner_id=$1 AND hash=$2 AND direction=$3 AND state='running' AND lease_token=$4`, values: [job.owner, job.hash, job.direction, job.token] }]);
    },
    async retry(job: ImageTransfer, now: number, error: unknown): Promise<void> {
      const delay = Math.min(IMAGE_TRANSFER_RETRY_MAX_MS, 2_000 * 2 ** Math.min(11, Math.max(0, job.attempt - 1)));
      // Persist only allowlisted diagnostic fields, never arbitrary error text or session URLs.
      const candidate = error as { stage?: unknown; code?: unknown; httpStatus?: unknown } | null;
      const stage = typeof candidate?.stage === "string" && ["authentication", "resume", "create_upload", "upload_chunk", "download", "verify_remote"].includes(candidate.stage) ? candidate.stage : "verification";
      const code = typeof candidate?.code === "string" && ["http_error", "network_or_policy", "storage_error", "session_unavailable"].includes(candidate.code) ? candidate.code : "transfer_failed";
      const status = typeof candidate?.httpStatus === "number" && Number.isInteger(candidate.httpStatus) && candidate.httpStatus >= 100 && candidate.httpStatus <= 599 ? candidate.httpStatus : null;
      const permanent = status !== null && [400, 403, 413, 415, 422].includes(status);
      const nextAttempt = permanent ? 8640000000000000 : now + delay;
      const diagnostic = JSON.stringify({ code, stage, http_status: status, attempted_at_ms: now, recoverable: !permanent });
      await db.transaction([{ query: `UPDATE image_transfer_queue SET state='pending',lease_token=NULL,lease_until_ms=0,next_attempt_ms=$1,last_error=$2
        WHERE owner_id=$3 AND hash=$4 AND direction=$5 AND state='running' AND lease_token=$6`,
        values: [nextAttempt, diagnostic, job.owner, job.hash, job.direction, job.token] }]);
    },
  };
}

export type ImageQueue = ReturnType<typeof imageTransferQueue>;

/** Process a bounded batch and yield to the UI. Completion requires verified bytes and a verified association. */
export async function processImageTransfers(options: {
  queue: ImageQueue;
  owner: string;
  online: boolean;
  wifiOnly: boolean;
  network: "wifi" | "cellular" | "unknown";
  stillReferenced: (job: ImageTransfer) => Promise<boolean>;
  transferAndVerify: (job: ImageTransfer) => Promise<void>;
  confirmAssociation: (job: ImageTransfer) => Promise<boolean>;
  now?: () => number;
  token?: () => string;
}): Promise<number> {
  if (!options.online || (options.wifiOnly && options.network !== "wifi")) return 0;
  const now = options.now ?? Date.now;
  const jobs = await options.queue.claim(options.owner, now(), IMAGE_TRANSFER_MAX_WORKERS, (options.token ?? (() => crypto.randomUUID()))());
  await Promise.all(jobs.map(async (job) => {
    try {
      if (!(await options.stillReferenced(job))) { await options.queue.obsolete(job); return; }
      await options.transferAndVerify(job);
      if (!(await options.confirmAssociation(job))) throw new Error("association not confirmed");
      await options.queue.complete(job, now());
    } catch (error) {
      await options.queue.retry(job, now(), error);
    }
  }));
  return jobs.length;
}
