/**
 * The destination of "Criar flashcards" when no list was opened first.
 *
 * Nothing is created by opening the screen: the folder "Minhas listas" and the list are written in the transaction of
 * the first card, so a cancelled visit or a failed save leaves nothing behind. Afterwards the same list is used until
 * the student picks another one.
 */
import { insertLocalCard } from "@/local/cardWrites";
import { withLocalTransaction } from "@/local/database";
import { getLocalFolder, getLocalList, prepareLocalFolder, prepareLocalList } from "@/local/libraryRepository";
import { DEFAULT_FOLDER_TITLE } from "../defaultFolder";
import type { ImportFolderOption, ImportListOption } from "../import/importQueries";
import { listLanguages } from "../import/languageOptions";

export const FIRST_LIST_TITLE = "Minha primeira lista";
/** For someone who already has lists, "first" would be wrong. */
export const NEXT_LIST_TITLE = "Meus cards";

const STORAGE_KEY = "piteco-lite:quick-list";
const same = (a: string, b: string) => a.trim().toLocaleLowerCase("pt-BR") === b.trim().toLocaleLowerCase("pt-BR");

export interface QuickDestination {
  /** null: the list will be created with the first card. */
  listId: string | null;
  listTitle: string;
  /** null: the folder will be created too. */
  folderId: string | null;
  folderTitle: string;
  langA: string;
  langB: string;
  cardCount: number;
}

interface QuickLibrary {
  lists: readonly ImportListOption[];
  folders: readonly ImportFolderOption[];
}

const DEFAULT_LANGUAGES = { langA: "en", langB: "pt" };

export function destinationOfList(list: ImportListOption): QuickDestination {
  return {
    listId: list.id, listTitle: list.title, folderId: list.folderId, folderTitle: list.folderTitle ?? "",
    langA: list.langA?.trim() || DEFAULT_LANGUAGES.langA, langB: list.langB?.trim() || DEFAULT_LANGUAGES.langB, cardCount: list.cardCount,
  };
}

/** The list used last time if it still exists, or the default one, which may not exist yet. */
export function initialDestination(library: QuickLibrary, rememberedId: string | null): QuickDestination {
  const folder = library.folders.find((f) => !f.parentTitle && same(f.title, DEFAULT_FOLDER_TITLE)) ?? null;
  const inFolder = (title: string) => (folder ? library.lists.find((l) => l.folderId === folder.id && same(l.title, title)) : undefined);
  const list = library.lists.find((l) => l.id === rememberedId) ?? inFolder(FIRST_LIST_TITLE) ?? inFolder(NEXT_LIST_TITLE);
  if (list) return destinationOfList(list);
  return {
    listId: null, listTitle: library.lists.length === 0 ? FIRST_LIST_TITLE : NEXT_LIST_TITLE,
    folderId: folder?.id ?? null, folderTitle: DEFAULT_FOLDER_TITLE, ...DEFAULT_LANGUAGES, cardCount: 0,
  };
}

export function rememberedListId(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

export function rememberList(listId: string): void {
  try {
    localStorage.setItem(STORAGE_KEY, listId);
  } catch {
    // Without storage the next visit starts from the default list.
  }
}

export interface QuickCard {
  term: string;
  translation: string;
  hint?: string;
}

/** Stores the card, creating what the destination still lacks. Returns the destination as it is now. */
export async function saveQuickCard(ownerId: string, institutionId: string, destination: QuickDestination, card: QuickCard): Promise<QuickDestination> {
  if (destination.listId && !(await getLocalList(ownerId, destination.listId))) {
    throw new Error("Esta lista não existe mais. Escolha outra em Alterar.");
  }
  if (!destination.listId && destination.folderId && !(await getLocalFolder(ownerId, destination.folderId))) {
    throw new Error("Esta pasta não existe mais. Escolha outra em Alterar.");
  }
  const folder = destination.listId || destination.folderId
    ? null
    : await prepareLocalFolder({ owner_id: ownerId, title: destination.folderTitle, institution_id: institutionId }, crypto.randomUUID());
  const folderId = destination.folderId ?? folder?.id ?? null;
  const list = destination.listId
    ? null
    : await prepareLocalList({
        owner_id: ownerId, title: destination.listTitle, folder_id: folderId, institution_id: institutionId,
        ...listLanguages(destination.langA, destination.langB),
      }, crypto.randomUUID());
  const listId = destination.listId ?? list!.id;
  await withLocalTransaction(async (tx) => {
    if (folder) await tx.execute(folder.query, folder.values);
    if (list) await tx.execute(list.query, list.values);
    await insertLocalCard(tx, { id: crypto.randomUUID(), list_id: listId, owner_id: ownerId, term: card.term, translation: card.translation, hint: card.hint || null });
  });
  return { ...destination, listId, folderId, cardCount: destination.cardCount + 1 };
}
