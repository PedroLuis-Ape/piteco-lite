import { EDITION_FEATURES } from "@/editions/features";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent } from "react";
import { createPortal } from "react-dom";
import { Image as ImageIcon, RotateCcw, X, ZoomIn, ZoomOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useStudyImageSource } from "@/features/study/hooks/useStudyImageSource";

/**
 * The picture of a card or of a rule, the same way in every study game.
 *
 * - A "Ver imagem" button in the header row of the card.
 * - Computer: resting the mouse on the button shows the picture large; moving away hides it. A click keeps it open
 *   (with zoom and drag); another click, the close button, a click outside the picture or Esc closes it.
 * - Phone: a tap opens the picture with pinch zoom and drag; a tap on the button again, on the close button or outside
 *   the picture closes it. A double tap zooms in and back.
 */

export interface GameImage {
  src: string;
  /** What the picture is: the language of its side, or "Regra". */
  label: string;
}

/** Transforms known cloud links into direct image links. */
export function resolveImageUrl(url: string): string {
  if (url.includes("dropbox.com") && !url.includes("dl=1")) {
    return url.replace("dl=0", "dl=1").replace(/\?$/, "") + (url.includes("?") ? "&dl=1" : "?dl=1");
  }
  const driveMatch = url.match(/drive\.google\.com\/file\/d\/([^/]+)/);
  if (driveMatch) return `https://drive.google.com/uc?export=view&id=${driveMatch[1]}`;
  return url;
}

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 5;

export interface ZoomState {
  scale: number;
  x: number;
  y: number;
}

export const NO_ZOOM: ZoomState = { scale: 1, x: 0, y: 0 };

export function clampScale(scale: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, scale));
}

/**
 * Zooms to `nextScale` keeping the point `(px, py)` (relative to the centre of the picture box) where it is on the
 * screen, as a pinch or the mouse wheel does. Back at 1x the picture returns to the centre.
 */
export function zoomAt(state: ZoomState, nextScale: number, px: number, py: number): ZoomState {
  const scale = clampScale(nextScale);
  if (scale === MIN_ZOOM) return NO_ZOOM;
  const ratio = scale / state.scale;
  return { scale, x: px - (px - state.x) * ratio, y: py - (py - state.y) * ratio };
}

/** The picture opened large, with zoom and drag. */
export function ImageViewer({ images, startAt = 0, onClose, onManage }: { images: GameImage[]; startAt?: number; onClose: () => void; onManage?: () => void }) {
  const [index, setIndex] = useState(Math.min(startAt, Math.max(0, images.length - 1)));
  const [zoom, setZoom] = useState<ZoomState>(NO_ZOOM);
  const [failed, setFailed] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ distance: number; scale: number; moved: boolean; lastTap: number }>({ distance: 0, scale: 1, moved: false, lastTap: 0 });
  const closeTimer = useRef<number | null>(null);
  const image = images[index];
  const resolvedImage = useStudyImageSource(image?.src);

  useEffect(() => { setZoom(NO_ZOOM); setFailed(false); }, [index]);
  useEffect(() => { setFailed(false); }, [resolvedImage.url]);
  useEffect(() => () => { if (closeTimer.current !== null) window.clearTimeout(closeTimer.current); }, []);

  // Esc closes; no key reaches the study screen behind while the picture is open.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      event.stopPropagation();
      if (event.key === "Escape") { event.preventDefault(); onClose(); }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  const centreOf = (clientX: number, clientY: number) => {
    const rect = box.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return { x: clientX - (rect.left + rect.width / 2), y: clientY - (rect.top + rect.height / 2) };
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.stopPropagation();
    // Keeps the gesture when the finger leaves the picture; some pointers cannot be captured, and that is fine.
    try { (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId); } catch { /* nothing to capture */ }
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    gesture.current.moved = false;
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      gesture.current.distance = Math.hypot(a.x - b.x, a.y - b.y);
      gesture.current.scale = zoom.scale;
    }
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const previous = pointers.current.get(event.pointerId);
    if (!previous) return;
    const current = { x: event.clientX, y: event.clientY };
    pointers.current.set(event.pointerId, current);
    if (Math.hypot(current.x - previous.x, current.y - previous.y) > 2) gesture.current.moved = true;
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      if (gesture.current.distance > 0) {
        const mid = centreOf((a.x + b.x) / 2, (a.y + b.y) / 2);
        setZoom((state) => zoomAt(state, gesture.current.scale * (distance / gesture.current.distance), mid.x, mid.y));
      }
    } else if (zoom.scale > 1) {
      setZoom((state) => ({ ...state, x: state.x + current.x - previous.x, y: state.y + current.y - previous.y }));
    }
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    pointers.current.delete(event.pointerId);
    if (pointers.current.size < 2) gesture.current.distance = 0;
    if (gesture.current.moved || pointers.current.size > 0) return;
    // A double tap (or double click) zooms in on that point, and back out. A single tap on the picture at its normal
    // size closes it, like tapping the button again: on a phone the open picture covers the button.
    const now = Date.now();
    if (closeTimer.current !== null) { window.clearTimeout(closeTimer.current); closeTimer.current = null; }
    if (now - gesture.current.lastTap < 300) {
      const at = centreOf(event.clientX, event.clientY);
      setZoom((state) => (state.scale > 1 ? NO_ZOOM : zoomAt(state, 2.5, at.x, at.y)));
      gesture.current.lastTap = 0;
    } else {
      gesture.current.lastTap = now;
      if (zoom.scale === MIN_ZOOM && event.target !== event.currentTarget) {
        closeTimer.current = window.setTimeout(() => { closeTimer.current = null; onClose(); }, 300);
      }
    }
  };

  const onWheel = (event: ReactWheelEvent<HTMLDivElement>) => {
    event.stopPropagation();
    const at = centreOf(event.clientX, event.clientY);
    setZoom((state) => zoomAt(state, state.scale * (event.deltaY < 0 ? 1.2 : 1 / 1.2), at.x, at.y));
  };

  const step = (factor: number) => setZoom((state) => zoomAt(state, state.scale * factor, 0, 0));

  if (!image) return null;

  return createPortal(
    <div
      role="dialog"
      data-state="open"
      aria-modal="true"
      aria-label={`Imagem: ${image.label}`}
      data-image-viewer="true"
      className="fixed inset-0 z-[80] flex flex-col bg-black/85"
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => { event.stopPropagation(); if (event.target === event.currentTarget) onClose(); }}
    >
      <div className="flex items-center justify-between gap-2 px-3 py-2 text-white" onClick={(event) => event.stopPropagation()}>
        <div className="flex min-w-0 items-center gap-1.5">
          {images.length > 1 ? images.map((entry, at) => (
            <button
              key={`${entry.label}-${at}`}
              type="button"
              onClick={() => setIndex(at)}
              aria-pressed={at === index}
              className={cn("rounded-full px-3 py-1.5 text-sm font-semibold", at === index ? "bg-white text-black" : "bg-white/15 text-white hover:bg-white/25")}
            >
              {entry.label}
            </button>
          )) : <span className="truncate rounded-full bg-white/15 px-3 py-1.5 text-sm font-semibold">{image.label}</span>}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {onManage && <Button type="button" variant="ghost" size="sm" className="text-white hover:bg-white/15 hover:text-white" onClick={onManage}>Gerenciar</Button>}
          <Button type="button" variant="ghost" size="icon" className="h-10 w-10 text-white hover:bg-white/15 hover:text-white" aria-label="Diminuir" onClick={() => step(1 / 1.5)} disabled={zoom.scale <= MIN_ZOOM}><ZoomOut className="h-5 w-5" /></Button>
          <Button type="button" variant="ghost" size="icon" className="h-10 w-10 text-white hover:bg-white/15 hover:text-white" aria-label="Aumentar" onClick={() => step(1.5)} disabled={zoom.scale >= MAX_ZOOM}><ZoomIn className="h-5 w-5" /></Button>
          {zoom.scale > 1 ? <Button type="button" variant="ghost" size="icon" className="hidden h-10 w-10 text-white hover:bg-white/15 hover:text-white sm:inline-flex" aria-label="Tamanho original" onClick={() => setZoom(NO_ZOOM)}><RotateCcw className="h-5 w-5" /></Button> : null}
          <Button type="button" variant="ghost" size="icon" className="h-11 w-11 text-white hover:bg-white/15 hover:text-white" aria-label="Fechar a imagem" onClick={onClose}><X className="h-6 w-6" /></Button>
        </div>
      </div>
      <div
        ref={box}
        className={cn("relative flex min-h-0 flex-1 touch-none select-none items-center justify-center overflow-hidden p-3", zoom.scale > 1 ? "cursor-grab active:cursor-grabbing" : "cursor-zoom-in")}
        onClick={(event) => { event.stopPropagation(); if (event.target === event.currentTarget && !gesture.current.moved && zoom.scale === 1) onClose(); }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onWheel={onWheel}
        data-image-viewer-stage="true"
      >
        {failed || resolvedImage.failed ? (
          <p className="text-sm text-white/80">Não consegui abrir esta imagem.</p>
        ) : resolvedImage.url ? (
          <img
            src={resolveImageUrl(resolvedImage.url)}
            alt={image.label}
            draggable={false}
            onError={() => setFailed(true)}
            referrerPolicy="no-referrer"
            className="max-h-full max-w-full rounded-lg object-contain shadow-2xl"
            style={{ transform: `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.scale})`, transformOrigin: "center center", transition: pointers.current.size ? "none" : "transform 120ms ease-out" }}
          />
        ) : <p className="text-sm text-white/80">Carregando imagem…</p>}
      </div>
      <p className="pb-3 text-center text-xs text-white/70">
        <span className="sm:hidden">Pinça ou dois toques para dar zoom, arraste para mover. Um toque fecha.</span>
        <span className="hidden sm:inline">Roda do mouse ou duplo clique para dar zoom, arraste para mover. Um clique ou Esc fecha.</span>
      </p>
    </div>,
    document.body,
  );
}

/** What resting the mouse on the button shows: the picture large, without blocking anything. */
function ImageHoverPreview({ image }: { image: GameImage }) {
  const resolved = useStudyImageSource(image.src);
  if (!resolved.url) return null;
  return createPortal(
    <div className="pointer-events-none fixed inset-0 z-[70] flex items-center justify-center p-6" data-image-hover-preview="true">
      <img src={resolveImageUrl(resolved.url)} alt={image.label} referrerPolicy="no-referrer" className="max-h-[min(70vh,560px)] max-w-[min(92vw,820px)] rounded-xl border bg-background object-contain shadow-2xl" />
    </div>,
    document.body,
  );
}

/** "Ver imagem": the button that shows the picture(s) of the current card or rule. Nothing when there is none. */
function GameImageButtonImpl({ images, className }: { images: GameImage[]; className?: string }) {
  const [hovering, setHovering] = useState(false);
  const [open, setOpen] = useState(false);
  const usable = images.filter((entry) => entry.src && entry.src.trim());
  const close = useCallback(() => { setOpen(false); setHovering(false); }, []);

  // A new card brings its own picture: close what was open for the previous one.
  const signature = usable.map((entry) => entry.src.slice(0, 64)).join("|");
  useEffect(() => { setOpen(false); setHovering(false); }, [signature]);

  if (usable.length === 0) return null;
  const label = usable.length > 1 ? "Ver imagens" : "Ver imagem";

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-label={label}
        aria-pressed={open}
        title={label}
        data-game-image-button="true"
        className={cn("h-10 w-10 shrink-0 gap-1.5 rounded-xl border-sky-500/40 px-0 text-sky-600 hover:bg-sky-500/10 dark:text-sky-400 sm:w-auto sm:px-3", open && "bg-sky-500/15", className)}
        onPointerEnter={(event) => { if (event.pointerType === "mouse") setHovering(true); }}
        onPointerLeave={(event) => { if (event.pointerType === "mouse") setHovering(false); }}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.stopPropagation();
          if (open) close();
          else { setHovering(false); setOpen(true); }
        }}
      >
        <ImageIcon className="h-4 w-4" aria-hidden="true" />
        <span className="hidden sm:inline">Imagem</span>
      </Button>
      {hovering && !open ? <ImageHoverPreview image={usable[0]} /> : null}
      {open ? <ImageViewer images={usable} onClose={close} /> : null}
    </>
  );
}

/**
 * Whether a picture may be seen before the answer. A picture can give the answer away, so in the gamified mode (a
 * test) it only comes with the feedback, right or wrong; in the extended mode (going through to memorise) it is there
 * from the start. A list can allow it before the answer when its pictures only illustrate.
 */
const ImagesBeforeAnswerContext = createContext(true);
export const ImagesBeforeAnswerProvider = ImagesBeforeAnswerContext.Provider;
export function useImagesBeforeAnswer(): boolean {
  return useContext(ImagesBeforeAnswerContext);
}

/** The rule above, for a session: the extended mode, or a list that allows it. */
export function imagesBeforeAnswerFor(flowMode: string | null | undefined, listAllows: boolean): boolean {
  return flowMode !== "mastery_rounds" || listAllows;
}

/**
 * The pictures to offer for a card side by side. After the answer, both. Before it, the prompt's when the session
 * allows pictures before the answer (see useImagesBeforeAnswer), and none otherwise.
 */
export function cardImages(options: { promptSrc?: string | null; promptLabel: string; answerSrc?: string | null; answerLabel: string; answered: boolean; beforeAnswer?: boolean }): GameImage[] {
  const images: GameImage[] = [];
  if (!options.answered && options.beforeAnswer === false) return images;
  if (options.promptSrc?.trim()) images.push({ src: options.promptSrc, label: options.promptLabel });
  if (options.answered && options.answerSrc?.trim() && options.answerSrc !== options.promptSrc) images.push({ src: options.answerSrc, label: options.answerLabel });
  return images;
}

export function GameImageButton(props: { images: GameImage[]; className?: string }) {
  return EDITION_FEATURES.media ? <GameImageButtonImpl {...props} /> : null;
}
