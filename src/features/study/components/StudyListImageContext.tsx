import { createContext, useContext, type ReactNode } from "react";

export interface StudyListImageValue {
  source: string | null;
  onSave?: (value: string | null) => Promise<void>;
}

const StudyListImageContext = createContext<StudyListImageValue | null>(null);

export function StudyListImageProvider({ value, children }: { value: StudyListImageValue; children: ReactNode }) {
  return <StudyListImageContext.Provider value={value}>{children}</StudyListImageContext.Provider>;
}

export function useStudyListImage() {
  return useContext(StudyListImageContext);
}
