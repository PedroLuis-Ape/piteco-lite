/**
 * The one profile of the Windows edition: a name and a picture, written by the person, kept in the local database
 * (and so in every backup) and never sent anywhere.
 */
import { openLocalDatabase } from "./database";

const OWNER = "local-admin";
export const DEFAULT_PROFILE_NAME = "Usuário local";
export const MAX_PROFILE_NAME_LENGTH = 60;
/** A 256 px picture is a few dozen KB as text. Anything far above that was not made by the picture screen. */
const MAX_AVATAR_CHARS = 400_000;

export interface LocalProfile {
  firstName: string;
  avatarUrl: string | null;
}

export async function getLocalProfile(): Promise<LocalProfile> {
  const rows = await (await openLocalDatabase()).select<Array<{ first_name: string | null; avatar_url: string | null }>>(
    "SELECT first_name, avatar_url FROM profiles WHERE id = $1 LIMIT 1",
    [OWNER],
  );
  return { firstName: rows[0]?.first_name?.trim() || DEFAULT_PROFILE_NAME, avatarUrl: rows[0]?.avatar_url || null };
}

export function cleanProfileName(name: string): string {
  const clean = name.replace(/\s+/g, " ").trim();
  if (!clean) throw new Error("Digite um nome.");
  if (clean.length > MAX_PROFILE_NAME_LENGTH) throw new Error(`O nome pode ter até ${MAX_PROFILE_NAME_LENGTH} letras.`);
  return clean;
}

export async function updateLocalProfile(changes: { firstName?: string; avatarUrl?: string | null }): Promise<LocalProfile> {
  const current = await getLocalProfile();
  const firstName = changes.firstName === undefined ? current.firstName : cleanProfileName(changes.firstName);
  const avatarUrl = changes.avatarUrl === undefined ? current.avatarUrl : changes.avatarUrl;
  if (avatarUrl && !/^data:image\/(jpeg|png|webp);base64,/.test(avatarUrl)) throw new Error("A foto precisa ser uma imagem JPEG, PNG ou WebP.");
  if (avatarUrl && avatarUrl.length > MAX_AVATAR_CHARS) throw new Error("A foto ficou grande demais. Escolha outra.");
  await (await openLocalDatabase()).execute(
    "INSERT INTO profiles (id, first_name, avatar_url, updated_at) VALUES ($1, $2, $3, datetime('now')) ON CONFLICT(id) DO UPDATE SET first_name = excluded.first_name, avatar_url = excluded.avatar_url, updated_at = excluded.updated_at",
    [OWNER, firstName, avatarUrl],
  );
  return { firstName, avatarUrl };
}
