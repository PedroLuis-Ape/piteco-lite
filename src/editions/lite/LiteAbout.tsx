/**
 * Ajustes › Privacidade e licenças. The terms of use (with the use restrictions the voice licence requires every
 * user to follow), the full OpenRAIL-M licence of the Supertonic 3 voice, the licences and notices of every other
 * component (made by scripts/lite/make-third-party-licences.mjs), and the app version.
 */
import { useEffect, useState } from "react";
import { getVersion } from "@tauri-apps/api/app";
import { ApeAppBar } from "@/components/ape/ApeAppBar";
import { Button } from "@/components/ui/button";
import terms from "./legal/TERMOS-DE-USO.txt?raw";
import voiceLicense from "./legal/LICENSE-supertonic-3.txt?raw";

/** The components file has about 20,000 lines: in parts, a slow phone only lays out the part on the screen. */
const LINES_PER_PART = 150;

function TextBlock({ text }: { text: string }) {
  const lines = text.replace(/^\uFEFF/, "").split("\n");
  const parts = Array.from({ length: Math.ceil(lines.length / LINES_PER_PART) }, (_, i) =>
    lines.slice(i * LINES_PER_PART, (i + 1) * LINES_PER_PART).join("\n"),
  );
  return (
    <pre className="max-h-[60vh] overflow-auto whitespace-pre-wrap break-words rounded-[12px] border border-border bg-muted/40 p-3 font-sans text-xs leading-relaxed">
      {parts.map((part, i) => (
        <div key={i} style={{ contentVisibility: "auto", containIntrinsicSize: "auto 3000px" }}>
          {part}
        </div>
      ))}
    </pre>
  );
}

export default function LiteAbout() {
  const [showLicense, setShowLicense] = useState(false);
  const [thirdParty, setThirdParty] = useState<string | null>(null);
  const [version, setVersion] = useState<string | null>(null);
  useEffect(() => {
    void getVersion().then(setVersion).catch(() => setVersion(null));
  }, []);
  return (
    <div className="min-h-screen bg-background">
      <ApeAppBar title="Privacidade e licenças" />
      <div className="mx-auto max-w-2xl space-y-4 p-4 pb-32">
        <section className="space-y-2 rounded-[14px] border border-border bg-card p-4">
          <h2 className="text-sm font-bold">Resumo</h2>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            <li>Sem conta, sem login e sem nuvem. Tudo fica neste aparelho.</li>
            <li>Nenhum card, anotação ou progresso é enviado para lugar nenhum.</li>
            <li>Sem publicidade, sem rastreamento e sem estatísticas de uso.</li>
            <li>A única conexão é a procura por versão nova no canal oficial do Piteco Lite.</li>
          </ul>
          <p className="text-xs text-muted-foreground">Piteco Lite {version ?? ""}</p>
        </section>
        <section className="space-y-2">
          <h2 className="px-1 text-sm font-bold">Termos de uso</h2>
          <TextBlock text={terms} />
        </section>
        <section className="space-y-2">
          <h2 className="px-1 text-sm font-bold">Licença da voz Supertonic 3 (OpenRAIL-M)</h2>
          <p className="px-1 text-sm">A voz do Piteco Lite é o Supertonic 3, da Supertone Inc. Copyright (c) 2026 Supertone Inc.</p>
          {showLicense ? (
            <TextBlock text={voiceLicense} />
          ) : (
            <Button variant="outline" className="min-h-[44px]" onClick={() => setShowLicense(true)}>
              Ver a licença completa (em inglês)
            </Button>
          )}
        </section>
        <section className="space-y-2">
          <h2 className="px-1 text-sm font-bold">Outros componentes</h2>
          <p className="px-1 text-sm">
            O Piteco Lite é código aberto (Apache-2.0) e usa programas e fontes de outras pessoas, cada um com a sua licença.
          </p>
          {thirdParty ? (
            <TextBlock text={thirdParty} />
          ) : (
            <Button
              variant="outline"
              className="min-h-[44px]"
              onClick={() => void import("./legal/LICENCAS-DE-TERCEIROS.txt?raw").then((file) => setThirdParty(file.default))}
            >
              Ver os componentes e as licenças
            </Button>
          )}
        </section>
      </div>
    </div>
  );
}
