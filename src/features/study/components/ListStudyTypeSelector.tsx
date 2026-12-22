import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { isLiteEdition } from "@/editions/edition";
import { useParams } from "react-router-dom";
import { ArrowRightLeft, BookOpen, Calculator, Image, Volume2, VolumeX } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { STUDY_TYPE_CONFIG, isSideAgnosticStudyType, supportsTTS } from "@/features/study/lib/studyTypeConfig";
import { SUPPORTED_LANGUAGES, getLangLabel, normalizeLangCode } from "@/features/study/lib/languages";
import { persistListPrimarySideFromCurrentRoute } from "@/lib/loadListPrimarySide";
import { useListPrimarySide } from "@/lib/useListPrimarySide";
import { isDesktopLocalRuntime } from "@/local";

const LANGUAGES = [
  ...SUPPORTED_LANGUAGES.map((language) => ({
    code: language.code,
    name: language.label,
    flag: language.flag,
  })),
  { code: "other", name: "Outro...", flag: "🌍" },
];

/**
 * The option of the language list that a stored code means. Lists keep regional codes ("pt-BR", 115 of the owner's
 * lists on side B), and the list only has "pt": without this, side B fell into the free-text field while side A
 * showed the list. Null only for a language the list really does not have.
 */
export function languageOption(code: string | null | undefined): string | null {
  const raw = (code ?? "").trim();
  if (!raw) return null;
  if (LANGUAGES.some((language) => language.code === raw && language.code !== "other")) return raw;
  const base = raw.split(/[-_]/)[0].toLowerCase();
  return LANGUAGES.some((language) => language.code === base && language.code !== "other") ? base : null;
}

export interface ListStudySettings {
  studyType: "language" | "general" | "math" | "visual";
  langA: string;
  langB: string;
  labelsA: string;
  labelsB: string;
  ttsEnabled: boolean;
  primarySide?: "a" | "b";
}

interface ListStudyTypeSelectorProps {
  value: ListStudySettings;
  onChange: (settings: ListStudySettings) => void;
}

const STUDY_TYPE_ICONS: Record<string, ReactNode> = {
  language: <Volume2 className="h-4 w-4" />,
  general: <BookOpen className="h-4 w-4" />,
  math: <Calculator className="h-4 w-4" />,
  visual: <Image className="h-4 w-4" />,
};

const languageName = (code: string) => getLangLabel(code);

export function ListStudyTypeSelector({ value, onChange }: ListStudyTypeSelectorProps) {
  const { id } = useParams();
  const fieldId = useId();
  const lite = isLiteEdition();
  // The Lite says what the switch does; "TTS" means nothing to a student.
  const voiceLabel = lite ? "Ler em voz alta" : "Ativar áudio (TTS)";
  const fieldHeight = lite ? "h-11" : "h-10";
  const sideLanguageLabel = (side: "a" | "b") => side === "a"
    ? (lite ? "Idioma da frente" : "Idioma do Lado A")
    : (lite ? "Idioma do verso" : "Idioma do Lado B");
  const sideAgnosticStudy = isSideAgnosticStudyType(value.studyType);
  const showPrimarySide = window.location.pathname.startsWith("/list/") && !sideAgnosticStudy;
  const { side: savedPrimarySide, loading: primarySideLoading } = useListPrimarySide(
    showPrimarySide ? id || null : null,
  );
  const hydratedListRef = useRef<string | null>(null);
  const [customLangA, setCustomLangA] = useState("");
  const [customLangB, setCustomLangB] = useState("");
  const [showCustomA, setShowCustomA] = useState(false);
  const [showCustomB, setShowCustomB] = useState(false);

  useEffect(() => {
    const knownA = languageOption(value.langA) !== null;
    const knownB = languageOption(value.langB) !== null;
    if (value.langA && !knownA) {
      setCustomLangA(value.langA);
      setShowCustomA(true);
    }
    if (value.langB && !knownB) {
      setCustomLangB(value.langB);
      setShowCustomB(true);
    }
  }, [value.langA, value.langB]);

  useEffect(() => {
    if (!showPrimarySide || !id || primarySideLoading || hydratedListRef.current === id) return;
    hydratedListRef.current = id;
    const currentSide = value.primarySide === "b" ? "b" : "a";
    if (currentSide !== savedPrimarySide) {
      onChange({ ...value, primarySide: savedPrimarySide });
    }
  }, [id, onChange, primarySideLoading, savedPrimarySide, showPrimarySide, value]);

  const primarySide = value.primarySide === "b" ? "b" : "a";
  const isLanguageMode = value.studyType === "language";
  const hasTTS = supportsTTS(value.studyType);
  const update = (patch: Partial<ListStudySettings>) => onChange({ ...value, ...patch });

  const handleStudyTypeChange = (studyType: string) => {
    const config = STUDY_TYPE_CONFIG[studyType];
    if (!config) return;
    if (studyType === "language") {
      const langA = value.langA || "en";
      const langB = value.langB || "pt";
      update({
        studyType: "language",
        ttsEnabled: true,
        langA,
        langB,
        labelsA: languageName(langA),
        labelsB: languageName(langB),
      });
      return;
    }
    // Knowledge keeps one language on both sides, so voice and hints know what they read.
    const content = isDesktopLocalRuntime() ? value.langA || "pt-BR" : "";
    update({
      studyType: studyType as ListStudySettings["studyType"],
      langA: content,
      langB: content,
      ttsEnabled: studyType === "visual" ? false : isDesktopLocalRuntime() ? false : value.ttsEnabled,
      labelsA: config.defaultLabelA,
      labelsB: config.defaultLabelB,
    });
  };

  const chooseLanguage = (side: "a" | "b", code: string) => {
    if (code === "other") {
      side === "a" ? setShowCustomA(true) : setShowCustomB(true);
      return;
    }
    if (side === "a") {
      setShowCustomA(false);
      update({ langA: code, labelsA: languageName(code) });
    } else {
      setShowCustomB(false);
      update({ langB: code, labelsB: languageName(code) });
    }
  };

  const updateCustomLanguage = (side: "a" | "b", rawValue: string) => {
    const normalized = normalizeLangCode(rawValue);
    if (side === "a") {
      setCustomLangA(rawValue);
      update({ langA: normalized, labelsA: getLangLabel(normalized) || rawValue.trim() });
    } else {
      setCustomLangB(rawValue);
      update({ langB: normalized, labelsB: getLangLabel(normalized) || rawValue.trim() });
    }
  };

  const swapLanguages = () => {
    update({
      langA: value.langB,
      langB: value.langA,
      labelsA: value.labelsB,
      labelsB: value.labelsA,
    });
    setCustomLangA(customLangB);
    setCustomLangB(customLangA);
    setShowCustomA(showCustomB);
    setShowCustomB(showCustomA);
  };

  const renderLanguageSelector = (side: "a" | "b") => {
    const custom = side === "a" ? customLangA : customLangB;
    const showCustom = side === "a" ? showCustomA : showCustomB;
    const language = side === "a" ? value.langA : value.langB;
    const resetLanguage = side === "a" ? "en" : "pt";

    if (showCustom) {
      return (
        <div className="flex gap-2">
          <Input
            id={`${fieldId}-lang-${side}`}
            value={custom}
            onChange={(event) => updateCustomLanguage(side, event.target.value)}
            placeholder={side === "a" ? "Ex: Japonês" : "Ex: Coreano"}
            className={fieldHeight}
          />
          <Button type="button" variant="ghost" size="sm" className={lite ? "min-h-11 min-w-11" : undefined} aria-label="Voltar para a lista de idiomas" title="Voltar para a lista de idiomas" onClick={() => chooseLanguage(side, resetLanguage)}>
            <span aria-hidden="true">✕</span>
          </Button>
        </div>
      );
    }

    return (
      <Select value={languageOption(language) ?? language} onValueChange={(code) => chooseLanguage(side, code)}>
        <SelectTrigger id={`${fieldId}-lang-${side}`} className={fieldHeight}><SelectValue /></SelectTrigger>
        <SelectContent>
          {LANGUAGES.map((item) => (
            <SelectItem key={item.code} value={item.code}>{item.flag} {item.name}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  };

  return (
    <div className="space-y-4">
      <div className="space-y-3 rounded-lg border bg-muted/30 p-4">
        <p id={`${fieldId}-type`} className="text-sm font-medium leading-none">Tipo de Estudo</p>
        {/* Each option takes the room its name needs (auto-fit), so "Conhecimento" never overflows its button. */}
        <div role="group" aria-labelledby={`${fieldId}-type`} className="grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-2">
          {Object.entries(STUDY_TYPE_CONFIG).filter(([key]) => !isDesktopLocalRuntime() || key === "language" || key === "general" || key === value.studyType).map(([key, config]) => (
            <Button key={key} type="button" variant={value.studyType === key ? "default" : "outline"} size="sm" aria-pressed={value.studyType === key} onClick={() => handleStudyTypeChange(key)} className="flex h-auto min-h-11 min-w-0 items-center justify-start gap-2 whitespace-normal text-left">
              <span className="shrink-0">{STUDY_TYPE_ICONS[key]}</span><span className="min-w-0 break-words text-xs">{config.label}</span>
            </Button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">{STUDY_TYPE_CONFIG[value.studyType]?.description}</p>
      </div>

      {showPrimarySide && (
        <div className="space-y-3 rounded-lg border bg-muted/30 p-4">
          <div>
            <p id={`${fieldId}-primary`} className="text-sm font-medium leading-none">Lado principal da lista</p>
            <p className="mt-1 text-xs text-muted-foreground">Define qual lado aparece primeiro nos jogos. Não altera o conteúdo dos cards.</p>
          </div>
          <div role="group" aria-labelledby={`${fieldId}-primary`} className="grid grid-cols-2 gap-2">
            {(["a", "b"] as const).map((side) => {
              const label = side === "a" ? value.labelsA || "Lado A" : value.labelsB || "Lado B";
              return (
                <Button key={side} type="button" variant={primarySide === side ? "default" : "outline"} aria-pressed={primarySide === side} onClick={() => update({ primarySide: side })} className="h-auto min-h-12 flex-col gap-0.5 whitespace-normal">
                  <span>{label}</span>
                  <span className={lite ? "text-xs" : "text-[10px] opacity-80"}>{lite ? (side === "a" ? "Frente" : "Verso") : `Lado ${side.toUpperCase()}`}{primarySide === side ? " • Principal" : ""}</span>
                </Button>
              );
            })}
          </div>
        </div>
      )}

      {isLanguageMode ? (
        <div className="space-y-4 rounded-lg border bg-muted/30 p-4">
          <div className={lite ? "grid items-end gap-3 sm:grid-cols-[1fr,auto,1fr]" : "grid grid-cols-[1fr,auto,1fr] items-end gap-3"}>
            <div className="min-w-0 space-y-2"><Label htmlFor={`${fieldId}-lang-a`} className="text-sm">{sideLanguageLabel("a")}</Label>{renderLanguageSelector("a")}</div>
            <Button type="button" variant="ghost" size="icon" className={lite ? "h-11 w-11 justify-self-center" : undefined} onClick={swapLanguages} title={lite ? "Inverter os idiomas" : "Inverter A ↔ B"} aria-label="Inverter os idiomas da frente e do verso"><ArrowRightLeft className="h-4 w-4" /></Button>
            <div className="min-w-0 space-y-2"><Label htmlFor={`${fieldId}-lang-b`} className="text-sm">{sideLanguageLabel("b")}</Label>{renderLanguageSelector("b")}</div>
          </div>
          <div className="flex items-center justify-between border-t pt-2">
            <div className="flex items-center gap-2">{value.ttsEnabled ? <Volume2 className="h-4 w-4 text-primary" /> : <VolumeX className="h-4 w-4 text-muted-foreground" />}<Label htmlFor="tts-toggle" className="cursor-pointer">{voiceLabel}</Label></div>
            <Switch id="tts-toggle" checked={value.ttsEnabled} onCheckedChange={(checked) => update({ ttsEnabled: checked })} />
          </div>
          {!lite && <div className="pt-2 text-xs text-muted-foreground">Lados: <strong>A · {value.labelsA || languageName(value.langA)}</strong>{" | "}<strong>B · {value.labelsB || languageName(value.langB)}</strong>{showPrimarySide && <span className="ml-2 font-semibold text-primary">Principal: {primarySide === "b" ? value.labelsB : value.labelsA}</span>}</div>}
        </div>
      ) : (
        <div className="space-y-4 rounded-lg border bg-muted/30 p-4">
          <div className="flex items-center gap-2">{STUDY_TYPE_ICONS[value.studyType]}<Badge variant="secondary">{STUDY_TYPE_CONFIG[value.studyType]?.label}</Badge></div>
          {sideAgnosticStudy && (
            <p className="rounded-lg border border-primary/20 bg-primary/5 p-3 text-xs leading-relaxed text-muted-foreground">
              Em Conhecimento, frente e verso são apenas posições do card. Não existe lado linguístico correto nem lado principal obrigatório.
            </p>
          )}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-2"><Label htmlFor={`${fieldId}-label-a`} className="text-sm">{sideAgnosticStudy ? "Nome da Frente" : "Label do Lado A"}</Label><Input id={`${fieldId}-label-a`} value={value.labelsA} onChange={(event) => update({ labelsA: event.target.value })} placeholder="Frente" className="h-10" /></div>
            <div className="space-y-2"><Label htmlFor={`${fieldId}-label-b`} className="text-sm">{sideAgnosticStudy ? "Nome do Verso" : "Label do Lado B"}</Label><Input id={`${fieldId}-label-b`} value={value.labelsB} onChange={(event) => update({ labelsB: event.target.value })} placeholder="Verso" className="h-10" /></div>
          </div>
          {hasTTS ? (
            <div className="flex items-center justify-between border-t pt-2">
              <div className="flex items-center gap-2">{value.ttsEnabled ? <Volume2 className="h-4 w-4 text-primary" /> : <VolumeX className="h-4 w-4 text-muted-foreground" />}<Label htmlFor="tts-toggle-general" className="cursor-pointer">{voiceLabel}</Label></div>
              <Switch id="tts-toggle-general" checked={value.ttsEnabled} onCheckedChange={(checked) => update({ ttsEnabled: checked })} />
            </div>
          ) : <div className="flex items-center gap-2 border-t pt-2 text-sm text-muted-foreground"><VolumeX className="h-4 w-4" /> Este modo não suporta áudio.</div>}
        </div>
      )}
    </div>
  );
}

export function getDefaultListStudySettings(): ListStudySettings {
  return { studyType: "language", langA: "en", langB: "pt", labelsA: "English", labelsB: "Português", ttsEnabled: true, primarySide: "a" };
}

export function listRowToSettings(row: { study_type?: string | null; lang_a?: string | null; lang_b?: string | null; labels_a?: string | null; labels_b?: string | null; tts_enabled?: boolean | null; primary_side?: string | null }): ListStudySettings {
  const studyType = (["language", "general", "math", "visual"].includes(row.study_type || "") ? row.study_type : "language") as ListStudySettings["studyType"];
  const isLanguageMode = studyType === "language";
  const content = isDesktopLocalRuntime() ? row.lang_a || "pt-BR" : "";
  const langA = isLanguageMode ? row.lang_a || "en" : content;
  const langB = isLanguageMode ? row.lang_b || "pt" : content;
  return {
    studyType,
    langA,
    langB,
    labelsA: row.labels_a || (studyType === "language" ? languageName(langA) : STUDY_TYPE_CONFIG[studyType]?.defaultLabelA || "Frente"),
    labelsB: row.labels_b || (studyType === "language" ? languageName(langB) : STUDY_TYPE_CONFIG[studyType]?.defaultLabelB || "Verso"),
    ttsEnabled: row.tts_enabled ?? studyType === "language",
    primarySide: row.primary_side === "b" ? "b" : "a",
  };
}

export function settingsToDbColumns(settings: ListStudySettings) {
  const isLanguageMode = settings.studyType === "language";
  if (!isSideAgnosticStudyType(settings.studyType)) {
    persistListPrimarySideFromCurrentRoute(settings.primarySide);
  }
  return {
    study_type: settings.studyType,
    // Non-language decks have two equivalent sides. Keeping the inherited
    // en/pt defaults here makes downstream glossary/TTS code treat them as a
    // directional language deck even though the user selected general study.
    lang_a: isLanguageMode ? settings.langA || "en" : isDesktopLocalRuntime() ? settings.langA || "pt-BR" : null,
    lang_b: isLanguageMode ? settings.langB || "pt" : isDesktopLocalRuntime() ? settings.langA || "pt-BR" : null,
    labels_a: settings.labelsA,
    labels_b: settings.labelsB,
    tts_enabled: settings.ttsEnabled,
  };
}
