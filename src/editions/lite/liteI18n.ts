/**
 * Texts of the shared catalog that would point a Lite student at something the Lite does not have. Applied once by
 * LiteApp over the shared i18n catalog (deep merge, overwrite), so the Personal catalog files stay unchanged.
 */
import i18n from "@/i18n";

const PT = {
  help: {
    guide: { searchPlaceholder: "Busque uma função, como importar ou favoritos" },
    entries: {
      cards: {
        import: {
          steps: {
            0: "Toque em Importar no menu.",
            1: "Escolha o arquivo ou cole as linhas (frente / verso), confira para onde os cards vão, revise a prévia e confirme.",
          },
        },
      },
    },
  },
};

const EN = {
  help: {
    guide: { searchPlaceholder: "Search a feature, such as import or favorites" },
    entries: {
      cards: {
        import: {
          steps: {
            0: "Tap Importar in the menu.",
            1: "Choose the file or paste the lines (front / back), check where the cards go, review the preview and confirm.",
          },
        },
      },
    },
  },
};

export function applyLiteTexts(): void {
  i18n.addResourceBundle("pt-BR", "translation", PT, true, true);
  for (const locale of ["en", "es", "fr", "it", "de"]) i18n.addResourceBundle(locale, "translation", EN, true, true);
}
