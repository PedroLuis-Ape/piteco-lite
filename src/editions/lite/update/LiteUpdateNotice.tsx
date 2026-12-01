/**
 * Tells the student, once per new version, that an update exists (spec 10: "notificação clara de atualização").
 *
 * The check itself runs in LiteShell (at most every 12 hours, silent offline). When it finds a newer Lite release,
 * this shows a notice with "Atualizar agora" (Windows: signed download and install over the current version;
 * Android: opens the official download page, the student installs over it) and "Depois". "Depois" hides the notice
 * for that version only; the badge in the menu and Ajustes › Atualizações stay available.
 */
import { useEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { isActiveStudyPath } from "@/lib/isActiveStudyPath";
import { useLiteUpdate } from "./liteUpdate";

const DISMISSED_KEY = "piteco-lite:update:dismissed-version";

function dismissedVersion(): string | null {
  try {
    return localStorage.getItem(DISMISSED_KEY);
  } catch {
    return null;
  }
}

export function LiteUpdateNotice() {
  const update = useLiteUpdate();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const shownFor = useRef<string | null>(null);
  const practicing = isActiveStudyPath(pathname);

  useEffect(() => {
    const version = update.latestVersion;
    if (update.status !== "available" || !version || practicing) return;
    if (shownFor.current === version || dismissedVersion() === version) return;
    shownFor.current = version;
    toast(`Nova versão do Piteco Lite: ${version}`, {
      id: "lite-update",
      description:
        update.platform === "android"
          ? "Baixe pela página oficial e instale por cima. Seus cards e seu progresso continuam."
          : "A atualização é conferida pela assinatura e instalada por cima. Seus cards e seu progresso continuam.",
      duration: 20_000,
      action: { label: "Atualizar agora", onClick: () => navigate("/settings#atualizacoes") },
      cancel: {
        label: "Depois",
        onClick: () => {
          try {
            localStorage.setItem(DISMISSED_KEY, version);
          } catch {
            /* the notice simply shows again next time */
          }
        },
      },
    });
  }, [navigate, practicing, update.latestVersion, update.platform, update.status]);

  return null;
}
