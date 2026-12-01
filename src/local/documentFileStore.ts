import { invoke } from "@tauri-apps/api/core";

export interface StoredStudyDocument { hash: string; mime: "application/pdf"; size: number }
export const STUDY_DOCUMENT_MAX_BYTES = 50 * 1024 * 1024;
const HASH = /^[a-f0-9]{64}$/;

function isPdf(bytes: Uint8Array): boolean {
  if (bytes.length < 8 || new TextDecoder().decode(bytes.subarray(0, 5)) !== "%PDF-") return false;
  const tail = bytes.subarray(Math.max(0, bytes.length - 2048));
  return new TextDecoder().decode(tail).includes("%%EOF");
}

async function digest(bytes: Uint8Array): Promise<string> {
  const value = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(value), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Sends exact PDF bytes to the native content-addressed store; no Base64 or blob enters SQLite. */
export async function putStudyDocument(file: Blob): Promise<StoredStudyDocument> {
  if (file.size < 8 || file.size > STUDY_DOCUMENT_MAX_BYTES || (file.type && file.type !== "application/pdf")) {
    throw new Error("Escolha um PDF válido de até 50 MiB.");
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!isPdf(bytes)) throw new Error("O conteúdo não é um PDF íntegro.");
  const expected = await digest(bytes);
  const stored = await invoke<StoredStudyDocument>("document_put", bytes);
  if (stored.hash !== expected || stored.size !== bytes.byteLength || stored.mime !== "application/pdf") {
    throw new Error("O armazenamento local não confirmou o PDF original.");
  }
  return stored;
}

/** Reads an immutable PDF and verifies its content address before returning it. */
export async function getStudyDocument(document: Pick<StoredStudyDocument, "hash" | "mime">): Promise<Blob> {
  if (document.mime !== "application/pdf" || !HASH.test(document.hash)) throw new Error("Referência de PDF inválida.");
  const result = await invoke<unknown>("document_get", { hash: document.hash });
  const bytes = result instanceof ArrayBuffer ? new Uint8Array(result) : Array.isArray(result) ? Uint8Array.from(result as number[]) : null;
  if (!bytes || !isPdf(bytes) || await digest(bytes) !== document.hash) throw new Error("A integridade do PDF local não confere.");
  return new Blob([bytes], { type: "application/pdf" });
}

/** Stores bytes already verified by SHA-256 during cloud download without modifying the original document. */
export async function putVerifiedStudyDocument(document: StoredStudyDocument, bytes: Blob): Promise<void> {
  if (bytes.size < 8 || bytes.size > STUDY_DOCUMENT_MAX_BYTES || bytes.type !== "application/pdf") throw new Error("PDF recebido inválido.");
  const input = new Uint8Array(await bytes.arrayBuffer());
  if (!isPdf(input) || await digest(input) !== document.hash) throw new Error("A integridade SHA-256 do PDF recebido não confere.");
  const stored = await invoke<StoredStudyDocument>("document_put", input);
  if (stored.hash !== document.hash || stored.size !== input.length || stored.mime !== document.mime) throw new Error("O Piteco não confirmou os bytes originais do PDF.");
}
