/** Canonical cross-runtime policy. Rust reads this same JSON with include_str!. */
import policy from "../../shared/image-policy.json";

export const IMAGE_SOURCE_MAX_BYTES = policy.max_source_bytes;
export const IMAGE_SOURCE_MAX_MIB = IMAGE_SOURCE_MAX_BYTES / (1024 * 1024);
export const IMAGE_MAX_PIXELS = policy.max_pixels;
export const IMAGE_LEGACY_MAX_SIDE = policy.legacy_max_side;
export const IMAGE_LEGACY_JPEG_QUALITY = policy.legacy_jpeg_quality;
export const IMAGE_NATIVE_TYPES = [...policy.native_mime_types] as const;
export const IMAGE_LEGACY_INPUT_TYPES = [...policy.input_mime_types] as const;
export const IMAGE_MCP_MAX_FILES = policy.mcp_max_files_per_operation;
export const IMAGE_MCP_MAX_TOTAL_BYTES = policy.mcp_max_total_bytes;
export const IMAGE_QUEUE_MAX_ENQUEUE = policy.queue_max_enqueue_batch;
export const IMAGE_TRANSFER_MAX_WORKERS = policy.max_concurrent_transfers;
export const IMAGE_LEGACY_MIGRATION_BATCH = policy.legacy_migration_batch;
export const IMAGE_LEGACY_MIGRATION_SCAN = policy.legacy_migration_scan;
export const IMAGE_TRANSFER_LEASE_MS = policy.transfer_lease_ms;
export const IMAGE_TRANSFER_RETRY_MAX_MS = policy.transfer_retry_max_ms;
export const IMAGE_TRANSFER_CHUNK_BYTES = policy.transfer_chunk_bytes;
export const IMAGE_OPTIMIZATION_MIN_SAVINGS_PERCENT = policy.optimization_min_savings_percent;
export const IMAGE_URL_MAX_REDIRECTS = policy.url_max_redirects;
