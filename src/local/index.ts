export { isDesktopLocalRuntime, isLocalAppRuntime, assertLocalRuntime } from "./runtime";
export { openLocalDatabase, localDatabaseHealth, resetLocalDatabaseConnection, withLocalTransaction } from "./database";
export type { LocalTransaction } from "./database";
export { installDesktopNetworkGuard } from "./networkGuard";
export { validateLocalPackage, LOCAL_PACKAGE_VERSION } from "./packageSchema";
export type { LocalPackageValidation } from "./packageSchema";
export { buildLocalImportPlan, formatImportIssues, LOCAL_IMPORT_ORDER } from "./importPlan";
export { applyLocalImportPlan, importLocalPackage, LocalImportError } from "./localImporter";
export { createLocalBackup, exportLocalPackage, serializeLocalPackage, verifyLocalBackup, LOCAL_BACKUP_FORMAT } from "./backupPackage";
export { getLocalProfile, updateLocalProfile } from "./profileRepository";
export {
  countLooseLocalLibrary,
  createLocalInstitution,
  deleteEmptyLocalInstitution,
  describeLocalInstitution,
  listLocalInstitutions,
  listTrashedLocalInstitutions,
  restoreLocalInstitution,
  trashLocalInstitution,
  updateLocalInstitution,
} from "./institutionRepository";
export type { InstitutionContent, InstitutionStudyKind, LocalInstitution, LocalInstitutionSettings, TrashedInstitution } from "./institutionRepository";
export {
  listLocalFolders,
  createLocalFolder,
  deleteLocalFolders,
  updateLocalFolder,
  updateLocalFoldersInstitution,
  createLocalList,
  updateLocalList,
  deleteLocalLists,
  listLocalLists,
  getLocalList,
  getLocalListStudyImage,
  setLocalListStudyImage,
  getLocalCollection,
  listLocalCollectionFlashcards,
  listLocalFavoriteIds,
  setLocalFavorite,
  getLocalFolder,
  listLocalFlashcards,
  listLocalFlashcardsPage,
  countLocalFlashcards,
  listLocalCollectionFlashcardsPage,
  countLocalCollectionFlashcards,
  createLocalFlashcard,
  updateLocalFlashcard,
  deleteLocalFlashcards,
  swapLocalFlashcardsSides,
  swapLocalFlashcardSidesByIds,
  getLocalFolderText,
  saveLocalFolderText,
  deleteLocalFolderText,
} from "./libraryRepository";
export type { LocalCollection, LocalFavoriteResourceType, LocalFavoriteScope } from "./libraryRepository";
export {
  listLocalListGlossary,
  listLocalFolderGlossary,
  listLocalAccountGlossary,
  listLocalAccountGlossaryForList,
  listLocalAccountGlossaryForManagement,
  listLocalFolderGlossaryForManagement,
  pageLocalAccountGlossaryRows,
  pageLocalFolderGlossaryRows,
  statsLocalFolderGlossary,
  statsLocalAccountGlossary,
  clearLocalAccountGlossaryCache,
  canSearchInSql,
} from "./glossaryRepository";
export type { LocalGlossaryEntry } from "./glossaryRepository";
export {
  createLocalGlossaryEntry,
  deactivateLocalGlossaryEntriesAnywhere,
  editLocalGlossaryEntryAnywhere,
  findLocalGlossaryDuplicate,
  importLocalGlossaryEntries,
} from "./glossaryWrites";
export {
  getLocalStudySession,
  listLocalStudySessions,
  claimLocalStudySession,
  persistLocalStudySession,
  completeLocalStudySession,
} from "./studyRepository";
export {
  listApeNotebooks,
  getApeNotebook,
  createApeNotebook,
  updateApeNotebook,
  listApeSources,
  createApeTextSource,
  listApeSourceChunks,
  listApeNotes,
  createApeNote,
  updateApeNote,
  searchApeNotebook,
} from "./apeNotebookRepository";
export type { ApeNotebook, ApeSource, ApeSourceChunk, ApeNote, ApeSearchResult, ApeNotebookConflict } from "./apeNotebookRepository";

