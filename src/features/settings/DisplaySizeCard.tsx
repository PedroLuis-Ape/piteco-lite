import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DISPLAY_SIZES, applyDisplaySize, readDisplaySize, writeDisplaySize, type DisplaySizeId } from "@/lib/displaySize";
import { zoomAvailable } from "@/lib/uiZoom";
import { ZoomPanel } from "./ZoomControl";

/**
 * The scale of the interface in one place: the base size (automatic with the window, or fixed) and the zoom on top of
 * it. Both are kept on this computer. The magnifier in the side bar opens the same zoom panel.
 */
export function DisplaySizeCard() {
  const [size, setSize] = useState<DisplaySizeId>(() => readDisplaySize());

  const choose = (id: DisplaySizeId) => {
    setSize(id);
    writeDisplaySize(id);
    applyDisplaySize(id);
  };

  return (
    <Card className="space-y-4 p-4" aria-label="Tamanho da interface">
      <div className="space-y-1">
        <h2 className="font-semibold">Tamanho da interface</h2>
        <p className="text-sm text-muted-foreground">
          Fica salvo neste computador. O tamanho base decide como é 100%; o zoom aumenta ou diminui tudo a partir dele.
        </p>
      </div>
      <div className="grid grid-cols-2 gap-2" role="group" aria-label="Tamanho base">
        {DISPLAY_SIZES.map((entry) => (
          <Button
            key={entry.id}
            type="button"
            variant={size === entry.id ? "default" : "outline"}
            aria-pressed={size === entry.id}
            className="h-auto w-full flex-col gap-0 py-2"
            onClick={() => choose(entry.id)}
          >
            <span className="font-semibold">{entry.label}</span>
            <span className="text-xs font-normal opacity-80">{entry.hint}</span>
          </Button>
        ))}
      </div>
      {zoomAvailable() ? (
        <div className="space-y-2 border-t pt-4">
          <h3 className="text-sm font-semibold">Zoom</h3>
          <ZoomPanel className="max-w-sm" />
        </div>
      ) : null}
      <p className="text-base">Assim fica o texto deste tamanho.</p>
    </Card>
  );
}
