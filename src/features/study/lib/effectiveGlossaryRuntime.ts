import { folderGlossaryIdentity } from "./folderGlossaryCompact";
import type { AccountGlossaryEntry } from "./accountGlossaryTypes";

/**
 * Runtime precedence:
 *   account glossary < folder/class glossary < card-local word_hints
 *
 * The account layer arrives already pruned to the current list. Production
 * prefers get_account_glossary_for_list_v1 when it matches the current user;
 * otherwise a cached client fallback prunes the user's own global glossary
 * before it reaches Study.
 */
function glossaryIdentity(entry: Pick<AccountGlossaryEntry, "side" | "original_text">): string {
  return `${entry.side}|${folderGlossaryIdentity(entry.original_text)}`;
}

export function composeEffectiveGlossary(
  accountGlossary: AccountGlossaryEntry[],
  scopedGlossary: AccountGlossaryEntry[],
): AccountGlossaryEntry[] {
  const activeAccount = accountGlossary.filter((entry) => entry.is_active);
  const activeScoped = scopedGlossary.filter((entry) => entry.is_active);
  const scopedKeys = new Set(activeScoped.map(glossaryIdentity));

  return [
    ...activeAccount.filter((entry) => !scopedKeys.has(glossaryIdentity(entry))),
    ...activeScoped,
  ];
}
