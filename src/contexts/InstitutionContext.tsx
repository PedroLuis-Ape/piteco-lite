import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useLibraryChangeRevision } from "@/hooks/useLibraryChangeRevision";
import {
  migrateLegacyInstitution,
  readPersistedInstitution,
  writePersistedInstitution,
} from "@/lib/persistentStorage";
import {
  countLooseLocalLibrary,
  deleteEmptyLocalInstitution,
  isDesktopLocalRuntime,
  listLocalInstitutions,
  trashLocalInstitution,
  updateLocalInstitution,
  type InstitutionStudyKind,
  type LocalInstitutionSettings,
} from "@/local";

interface Institution {
  id: string;
  owner_id: string;
  name: string;
  description: string | null;
  color: string;
  icon: string | null;
  created_at: string;
  updated_at: string;
  study_kind?: InstitutionStudyKind;
  lang_a?: string | null;
  lang_b?: string | null;
  tts_enabled?: number;
}

interface InstitutionContextType {
  selectedInstitution: Institution | null;
  institutions: Institution[];
  setSelectedInstitution: (institution: Institution | null) => void;
  refreshInstitutions: () => Promise<void>;
  /** Reads them again without a loading state: the MCP can rename or remove one while the app is open. */
  reloadInstitutions: () => Promise<void>;
  /** With content, the name has to be typed: everything goes to the trash with the institution. Empty ones are removed. */
  deleteInstitution: (id: string, confirmName?: string) => Promise<void>;
  updateInstitution: (id: string, changes: LocalInstitutionSettings) => Promise<void>;
  /** Folders and lists outside every institution. The "no institution" view exists only while there are some. */
  looseLibraryCount: number;
  loading: boolean;
  libraryRevision: number;
}

const InstitutionContext = createContext<InstitutionContextType | undefined>(undefined);

export function InstitutionProvider({ children }: { children: ReactNode }) {
  const [selectedInstitution, setSelectedInstitutionRaw] = useState<Institution | null>(null);
  const [institutions, setInstitutions] = useState<Institution[]>([]);
  const [loading, setLoading] = useState(true);
  const [looseLibraryCount, setLooseLibraryCount] = useState(0);
  const { userId, status } = useAuth();
  const libraryRevision = useLibraryChangeRevision();

  const setSelectedInstitution = useCallback((institution: Institution | null) => {
    setSelectedInstitutionRaw(institution);
    if (userId) writePersistedInstitution(userId, institution?.id ?? null);
  }, [userId]);

  const fetchInstitutions = useCallback(async (ownerId: string): Promise<Institution[]> => {
    if (isDesktopLocalRuntime()) return listLocalInstitutions(ownerId);
    const { data, error } = await supabase
      .from("institutions")
      .select("*")
      .eq("owner_id", ownerId)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return Array.isArray(data) ? data : [];
  }, []);

  const restoreSavedSelection = useCallback(async (ownerId: string, available: Institution[]) => {
    const saved = migrateLegacyInstitution(ownerId) ?? readPersistedInstitution(ownerId);
    const found = saved?.institutionId ? available.find((institution) => institution.id === saved.institutionId) : undefined;
    if (isDesktopLocalRuntime()) {
      const loose = await countLooseLocalLibrary(ownerId);
      setLooseLibraryCount(loose);
      // On Windows everything lives in an institution, so "none" is only a real place while something is still outside.
      const stayOnNone = saved?.institutionId === null && loose > 0;
      const next = found ?? (stayOnNone ? null : available[0] ?? null);
      writePersistedInstitution(ownerId, next?.id ?? null);
      setSelectedInstitutionRaw(next);
      return;
    }
    if (!saved) {
      writePersistedInstitution(ownerId, null);
      setSelectedInstitutionRaw(null);
      return;
    }
    if (saved.institutionId === null) {
      setSelectedInstitutionRaw(null);
      return;
    }
    if (found) {
      setSelectedInstitutionRaw(found);
      return;
    }
    writePersistedInstitution(ownerId, null);
    setSelectedInstitutionRaw(null);
  }, []);

  const refreshInstitutions = useCallback(async () => {
    if (!userId || status !== "authenticated") return;
    setLoading(true);
    try {
      const list = await fetchInstitutions(userId);
      setInstitutions(list);
      await restoreSavedSelection(userId, list);
    } catch (error) {
      console.error("Error loading institutions:", error);
    } finally {
      setLoading(false);
    }
  }, [fetchInstitutions, restoreSavedSelection, status, userId]);

  const deleteInstitution = useCallback(async (id: string, confirmName?: string) => {
    if (isDesktopLocalRuntime()) {
      if (!userId) return;
      if (confirmName === undefined) await deleteEmptyLocalInstitution(userId, id);
      else await trashLocalInstitution(userId, id, confirmName);
      const list = await listLocalInstitutions(userId);
      setInstitutions(list);
      if (selectedInstitution?.id === id) setSelectedInstitution(list[0] ?? null);
      return;
    }
    try {
      const { error: updateError } = await supabase
        .from("folders")
        .update({ institution_id: null })
        .eq("institution_id", id);
      if (updateError) throw updateError;

      const { error: deleteError } = await supabase
        .from("institutions")
        .delete()
        .eq("id", id);
      if (deleteError) throw deleteError;

      setInstitutions((previous) => previous.filter((institution) => institution.id !== id));
      if (selectedInstitution?.id === id) setSelectedInstitution(null);
    } catch (error) {
      console.error("Error deleting institution:", error);
      throw error;
    }
  }, [selectedInstitution?.id, setSelectedInstitution, userId]);

  const updateInstitution = useCallback(async (id: string, changes: LocalInstitutionSettings) => {
    if (!userId) return;
    await updateLocalInstitution(userId, id, changes);
    const list = await listLocalInstitutions(userId);
    setInstitutions(list);
    if (selectedInstitution?.id === id) setSelectedInstitutionRaw(list.find((institution) => institution.id === id) ?? null);
  }, [selectedInstitution?.id, userId]);

  const reloadInstitutions = useCallback(async () => {
    if (!userId || status !== "authenticated" || !isDesktopLocalRuntime()) return;
    try {
      const list = await listLocalInstitutions(userId);
      setInstitutions(list);
      await restoreSavedSelection(userId, list);
    } catch (error) {
      console.error("Error loading institutions:", error);
    }
  }, [restoreSavedSelection, status, userId]);

  useEffect(() => {
    if (libraryRevision > 0) void reloadInstitutions();
  }, [libraryRevision, reloadInstitutions]);

  useEffect(() => {
    if (status === "initializing") return;
    if (status === "authenticated" && userId) {
      let cancelled = false;
      setLoading(true);
      fetchInstitutions(userId)
        .then(async (list) => {
          if (cancelled) return;
          setInstitutions(list);
          await restoreSavedSelection(userId, list);
        })
        .catch((error) => {
          if (!cancelled) console.error("Error loading institutions:", error);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
      return () => { cancelled = true; };
    }
    if (status === "anonymous") {
      setInstitutions([]);
      setSelectedInstitutionRaw(null);
      setLoading(false);
    }
  }, [fetchInstitutions, restoreSavedSelection, status, userId]);

  const contextValue = useMemo(() => ({
    selectedInstitution,
    institutions,
    setSelectedInstitution,
    refreshInstitutions,
    reloadInstitutions,
    deleteInstitution,
    updateInstitution,
    looseLibraryCount,
    loading,
    libraryRevision,
  }), [selectedInstitution, institutions, setSelectedInstitution, refreshInstitutions, reloadInstitutions, deleteInstitution, updateInstitution, looseLibraryCount, loading, libraryRevision]);

  return (
    <InstitutionContext.Provider value={contextValue}>
      {children}
    </InstitutionContext.Provider>
  );
}

export function useInstitution() {
  const context = useContext(InstitutionContext);
  if (context === undefined) throw new Error("useInstitution must be used within InstitutionProvider");
  return context;
}

export function useOptionalInstitution() {
  return useContext(InstitutionContext);
}
