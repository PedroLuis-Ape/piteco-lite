import { useEffect, useState } from "react";
import { Minus, Plus, RotateCcw, ZoomIn } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Slider } from "@/components/ui/slider";
import { cn } from "@/lib/utils";
import { ZOOM_DEFAULT, ZOOM_MAX, ZOOM_MIN, currentZoom, setZoom, stepZoom, subscribeZoom, zoomAvailable } from "@/lib/uiZoom";

/** The current zoom, kept in step with the shortcuts and every other control. */
export function useUiZoom(): number {
  const [zoom, setLocal] = useState(currentZoom);
  useEffect(() => subscribeZoom(setLocal), []);
  return zoom;
}

/** − 110% + , the slider and "100%": the same controls in the magnifier pop-up and in Configurações. */
export function ZoomPanel({ className }: { className?: string }) {
  const zoom = useUiZoom();
  return (
    <div className={cn("space-y-3", className)} data-zoom-panel="true">
      <div className="flex items-center gap-2">
        <Button type="button" variant="outline" size="icon" className="h-11 w-11 shrink-0" aria-label="Diminuir o zoom (Ctrl −)" disabled={zoom <= ZOOM_MIN} onClick={() => setZoom(stepZoom(zoom, -1))}>
          <Minus className="h-4 w-4" />
        </Button>
        <output className="min-w-[4.5rem] flex-1 text-center text-lg font-bold tabular-nums" aria-live="polite">{zoom}%</output>
        <Button type="button" variant="outline" size="icon" className="h-11 w-11 shrink-0" aria-label="Aumentar o zoom (Ctrl +)" disabled={zoom >= ZOOM_MAX} onClick={() => setZoom(stepZoom(zoom, 1))}>
          <Plus className="h-4 w-4" />
        </Button>
      </div>
      <Slider
        min={ZOOM_MIN}
        max={ZOOM_MAX}
        step={5}
        value={[zoom]}
        onValueChange={([value]) => setZoom(value)}
        aria-label="Zoom da interface"
      />
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>{ZOOM_MIN}%</span>
        <Button type="button" variant="ghost" size="sm" className="w-auto gap-1.5" disabled={zoom === ZOOM_DEFAULT} onClick={() => setZoom(ZOOM_DEFAULT)}>
          <RotateCcw className="h-3.5 w-3.5" />Voltar a 100% <span className="opacity-70">(Ctrl 0)</span>
        </Button>
        <span>{ZOOM_MAX}%</span>
      </div>
    </div>
  );
}

/**
 * The magnifier: a discreet button in the same places as the problem report (side bar, top of the practices) that opens
 * the zoom panel. Desktop app only; on a phone it renders nothing.
 */
export function ZoomButton({ className, showLabel = false }: { className?: string; showLabel?: boolean }) {
  const zoom = useUiZoom();
  if (!zoomAvailable()) return null;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className={cn("w-auto shrink-0 text-muted-foreground", className)}
          aria-label={`Zoom da interface: ${zoom}%`}
          title={`Zoom ${zoom}% (Ctrl + e Ctrl −)`}
          data-zoom-button="true"
        >
          <ZoomIn className={cn("h-[18px] w-[18px]", showLabel && "mr-1.5")} />
          {showLabel ? <span>Zoom</span> : null}
          {zoom !== ZOOM_DEFAULT || showLabel ? <span className={cn("text-xs tabular-nums", showLabel && "ml-auto")}>{zoom}%</span> : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" side="top" className="w-72">
        <p className="mb-3 text-sm font-semibold">Zoom da interface</p>
        <ZoomPanel />
        <p className="mt-3 text-xs text-muted-foreground">Fica salvo neste computador. Também funciona com Ctrl + roda do mouse.</p>
      </PopoverContent>
    </Popover>
  );
}
