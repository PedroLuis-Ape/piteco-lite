/**
 * Ajustes of the Piteco Lite. Same look as the Personal "Configurações" (src/pages/AppSettings.tsx), with only the
 * Lite's entries: no account, sync, MCP, AI activity or cloud backup (not even by name). Updates live here too.
 */
import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Archive, ChevronRight, CircleHelp, Download, Gauge, Keyboard, Mic, RefreshCw, ShieldCheck, Volume2, Trash2 } from "lucide-react";
import { ThemeSwitch } from "@/components/layout/ThemeSwitch";
import { DisplaySizeCard } from "@/features/settings/DisplaySizeCard";
import { ApeAppBar } from "@/components/ape/ApeAppBar";
import { Button } from "@/components/ui/button";
import { stickerToneAt } from "@/lib/stickerTone";
import { TourSettingsSection } from "./tour/TourSettingsSection";
import { LITE_DOWNLOAD_PAGE, checkForLiteUpdate, installLiteUpdate, openLiteDownloadPage, useLiteUpdate } from "./update/liteUpdate";

const LITE_SETTINGS_ENTRIES = [
  { label: "Voz", description: "Voz de cada idioma, velocidade, repetição e reprodução automática", icon: Mic, path: "/settings/voice" },
  { label: "Som dos jogos", description: "Volume e efeitos de acerto e erro", icon: Volume2, path: "/settings/sound" },
  { label: "Desempenho", description: "Efeitos visuais leves ou nenhum", icon: Gauge, path: "/settings/performance" },
  { label: "Atalhos", description: "Teclas usadas durante o estudo", icon: Keyboard, path: "/settings/shortcuts" },
  { label: "Cópia de segurança", description: "Guardar, restaurar ou exportar os seus cards", icon: Archive, path: "/local-backup" },
  { label: "Lixeira", description: "Pastas, listas e cards apagados: recupere quando quiser", icon: Trash2, path: "/trash" },
  { label: "Ajuda e manual", description: "Como usar, importar e pedir cards a uma IA, mesmo sem internet", icon: CircleHelp, path: "/help" },
  { label: "Privacidade e licenças", description: "O que o app guarda e os componentes que ele usa", icon: ShieldCheck, path: "/settings/about" },
];

function UpdateSection() {
  const update = useLiteUpdate();
  const busy = update.status === "checking" || update.status === "downloading" || update.status === "installing";
  const android = update.platform === "android";
  const shop = { store: "A Microsoft Store", play: "O Google Play", direct: null }[update.channel];
  return (
    <section id="atualizacoes" aria-labelledby="lite-update-title" className="rounded-[14px] border border-border bg-card p-4">
      <h2 id="lite-update-title" className="flex items-center gap-2 text-sm font-bold">
        <RefreshCw className="h-4 w-4 text-primary" aria-hidden="true" />
        Atualizações
      </h2>
      <p className="mt-1 text-xs text-muted-foreground">
        Versão instalada: <span className="font-semibold tabular-nums">{update.currentVersion ?? "—"}</span>.{" "}
        {shop
          ? `${shop} cuida das atualizações do Piteco Lite. Seus cards, anotações, progresso e áudios continuam.`
          : android
          ? "No celular, o app avisa quando houver versão nova e abre a página oficial para baixar. Instale por cima: seus cards continuam."
          : "A atualização é baixada só do canal oficial do Piteco Lite e só é instalada se a assinatura conferir. Seus cards, anotações, progresso e áudios continuam."}
      </p>
      {update.status === "available" && (
        <p className="mt-3 text-sm font-semibold" role="status">
          Nova versão disponível: <span className="tabular-nums">{update.latestVersion}</span>
        </p>
      )}
      {update.status === "none" && <p className="mt-3 text-sm" role="status">Você já está na versão mais nova.</p>}
      {update.status === "downloading" && (
        <p className="mt-3 text-sm" role="status">
          Baixando… <span className="tabular-nums">{update.percent ?? 0}%</span>
        </p>
      )}
      {update.status === "installing" && (
        <p className="mt-3 text-sm" role="status">Instalando. O Piteco Lite vai fechar e abrir de novo sozinho.</p>
      )}
      {update.message && (
        <p className="mt-3 text-sm text-destructive" role="alert">
          {update.message}
        </p>
      )}
      {!shop && <div className="mt-3 flex flex-wrap gap-2">
        {update.status === "available" ? (
          <Button onClick={() => void installLiteUpdate()} disabled={busy} className="min-h-[44px]">
            <Download className="mr-2 h-4 w-4" aria-hidden="true" />
            {android ? "Baixar a versão nova" : "Atualizar agora"}
          </Button>
        ) : (
          <Button variant="outline" onClick={() => void checkForLiteUpdate({ manual: true })} disabled={busy} className="min-h-[44px]">
            {update.status === "checking" ? "Procurando…" : "Procurar atualização"}
          </Button>
        )}
        <Button variant="ghost" onClick={() => void openLiteDownloadPage()} className="min-h-[44px]">
          Página oficial
        </Button>
      </div>}
      {!shop && <p className="mt-2 break-all text-[11px] text-muted-foreground">{LITE_DOWNLOAD_PAGE}</p>}
    </section>
  );
}

export default function LiteSettings() {
  const navigate = useNavigate();
  const { hash } = useLocation();

  useEffect(() => {
    if (hash === "#atualizacoes") document.getElementById("atualizacoes")?.scrollIntoView({ block: "start" });
  }, [hash]);

  useEffect(() => {
    void checkForLiteUpdate();
  }, []);

  return (
    <div className="min-h-screen bg-background">
      <ApeAppBar title="Ajustes" />
      <div className="mx-auto max-w-2xl space-y-3 p-4 pb-32">
        <DisplaySizeCard />
        {LITE_SETTINGS_ENTRIES.map(({ label, description, icon: Icon, path }, index) => (
          <Button
            key={path}
            variant="outline"
            className="h-auto min-h-[44px] w-full justify-start gap-3 whitespace-normal p-4 text-left sm:w-full sm:whitespace-normal"
            data-tour={`settings-entry:${path}`}
            onClick={() => navigate(path)}
          >
            <Icon className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" data-chip={stickerToneAt(index)} />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold">{label}</span>
              <span className="block text-xs font-normal text-muted-foreground">{description}</span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          </Button>
        ))}
        <UpdateSection />
        <TourSettingsSection />
        <div className="mt-4 space-y-3 px-1" data-tour="settings-theme">
          <div>
            <p className="mb-2 text-sm font-semibold">Tema</p>
            <ThemeSwitch className="max-w-xs" />
          </div>
        </div>
      </div>
    </div>
  );
}
