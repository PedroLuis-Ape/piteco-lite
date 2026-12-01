import { Download, DownloadCloud } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { cn } from "@/lib/utils";
import { useLiteUpdate } from "./liteUpdate";

/** Exists only while a newer Lite version does; opens Ajustes › Atualizações. */
export function LiteUpdateBadge({ className, showLabel = false }: { className?: string; showLabel?: boolean }) {
  const update = useLiteUpdate();
  const navigate = useNavigate();
  if (update.status !== "available" && update.status !== "downloading" && update.status !== "installing") return null;
  const label = update.status === "available" ? `Nova versão ${update.latestVersion ?? ""}`.trim() : "Atualizando…";
  const Icon = update.status === "available" ? Download : DownloadCloud;
  return (
    <button
      type="button"
      onClick={() => navigate("/settings#atualizacoes")}
      aria-label={label}
      title={label}
      data-update-badge={update.status}
      className={cn(
        "relative inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-full border border-primary/40 bg-primary/10 px-3 text-sm font-semibold text-primary",
        "hover:bg-primary/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
    >
      <Icon className="h-5 w-5" aria-hidden="true" />
      {update.percent !== null && update.status === "downloading" ? <span className="tabular-nums">{update.percent}%</span> : null}
      {showLabel ? <span className="truncate">{label}</span> : null}
    </button>
  );
}
