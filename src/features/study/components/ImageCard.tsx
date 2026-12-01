import { EDITION_FEATURES } from "@/editions/features";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ImageOff, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { ImageViewer, resolveImageUrl } from "./GameImageViewer";
import { useStudyImageSource } from "@/features/study/hooks/useStudyImageSource";
import { classifyImageAspect, type ImageFormatClass } from "@/lib/imageFormats";

/**
 * How tall a picture may be on the card, by its official format (shared/image-formats.json), in rem so it grows with
 * the interface scale: a square vocabulary picture stays compact, a 4:3 infographic gets room to be read, a 16:9 scene
 * goes wide. Any other proportion keeps the old size. object-contain everywhere: nothing is cut or stretched.
 */
const CARD_PICTURE_MAX_HEIGHT: Record<ImageFormatClass, string> = {
  square: "11rem",
  standard: "min(22rem, 42vh)",
  wide: "min(15rem, 34vh)",
  other: "12.5rem",
};

/** The hover preview, by format: an infographic opens large enough for its text. */
const HOVER_PREVIEW_SIZE: Record<ImageFormatClass, string> = {
  square: "max-h-[min(55vh,30rem)] max-w-[min(92vw,30rem)]",
  standard: "max-h-[min(80vh,48rem)] max-w-[min(92vw,64rem)]",
  wide: "max-h-[min(70vh,40rem)] max-w-[min(92vw,72rem)]",
  other: "max-h-[min(60vh,32rem)] max-w-[min(92vw,48rem)]",
};

interface ImageCardProps {
  src: string;
  alt?: string;
  className?: string;
  maxHeight?: string;
  /** The picture stays small on the card; hovering grows it to the card's size and a click opens it large. */
  zoomable?: boolean;
}

/** What the mouse shows while it rests on the small picture: the picture as large as the card it sits on. */
function PictureHoverPreview({ src, alt, format }: { src: string; alt: string; format: ImageFormatClass }) {
  return createPortal(
    <div className="pointer-events-none fixed inset-0 z-[70] flex items-center justify-center p-4" data-image-hover-preview="true">
      <img src={src} alt={alt} className={cn(HOVER_PREVIEW_SIZE[format], "rounded-lg border bg-background object-contain shadow-2xl")} referrerPolicy="no-referrer" />
    </div>,
    document.body,
  );
}

const ImageCardImpl = ({ src, alt = "Card image", className, maxHeight, zoomable = true }: ImageCardProps) => {
  const [status, setStatus] = useState<"loading" | "loaded" | "error">("loading");
  const [format, setFormat] = useState<ImageFormatClass>("other");
  const [hovering, setHovering] = useState(false);
  const [open, setOpen] = useState(false);

  // A component may be reused when the current side or layer changes.
  // An error or an open preview belongs to the previous image, not the next one.
  useEffect(() => {
    setStatus("loading");
    setFormat("other");
    setHovering(false);
    setOpen(false);
  }, [src]);

  const resolved = useStudyImageSource(src);
  const resolvedSrc = resolved.url ? resolveImageUrl(resolved.url) : null;
  const canZoom = zoomable && status === "loaded";

  const picture = (
    <>
      {status === "loading" && !resolved.failed && (
        <div className="absolute inset-0 flex items-center justify-center bg-muted/50">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      )}
      {(status === "error" || resolved.failed) && (
        <div className="flex flex-col items-center justify-center gap-2 p-4 text-muted-foreground">
          <ImageOff className="h-8 w-8" />
          <span className="text-xs">Imagem indisponível</span>
        </div>
      )}
      {resolvedSrc && <img
        src={resolvedSrc}
        alt={alt}
        onLoad={(event) => {
          const image = event?.currentTarget;
          setFormat(image ? classifyImageAspect(image.naturalWidth, image.naturalHeight) : "other");
          setStatus("loaded");
        }}
        onError={() => setStatus("error")}
        className={cn(
          "object-contain w-full transition-opacity duration-300",
          status === "loaded" ? "opacity-100" : "opacity-0"
        )}
        // A size given by the screen (a thumbnail) wins; otherwise the picture's own format decides.
        style={{ maxHeight: maxHeight ?? CARD_PICTURE_MAX_HEIGHT[format] }}
        data-image-format={format}
        loading="lazy"
        referrerPolicy="no-referrer"
      />}
    </>
  );

  if (!zoomable) {
    return <div className={cn("relative flex items-center justify-center overflow-hidden rounded-md", className)}>{picture}</div>;
  }

  const openLarge = () => {
    setHovering(false);
    setOpen(true);
  };

  return (
    <>
      <div
        className={cn("relative flex items-center justify-center overflow-hidden rounded-md", canZoom && "cursor-zoom-in", className)}
        data-card-picture="true"
        role={canZoom ? "button" : undefined}
        tabIndex={canZoom ? 0 : undefined}
        aria-label={canZoom ? `Ampliar a imagem: ${alt}` : undefined}
        onPointerEnter={(event) => { if (canZoom && event.pointerType === "mouse") setHovering(true); }}
        onPointerLeave={() => setHovering(false)}
        // A tap or click on the picture opens it; it must not also flip the card behind it.
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.stopPropagation();
          if (canZoom) openLarge();
        }}
        onKeyDown={(event) => {
          if (!canZoom || (event.key !== "Enter" && event.key !== " ")) return;
          event.preventDefault();
          event.stopPropagation();
          openLarge();
        }}
      >
        {picture}
      </div>
      {hovering && !open && canZoom && resolvedSrc && <PictureHoverPreview src={resolvedSrc} alt={alt} format={format} />}
      {/* The same viewer as the "Ver imagem" button of every game: zoom and drag, Esc or a click outside closes. */}
      {open && <ImageViewer images={[{ src, label: alt }]} onClose={() => setOpen(false)} />}
    </>
  );
};

export const ImageCard = (props: ImageCardProps) => (EDITION_FEATURES.media ? <ImageCardImpl {...props} /> : null);
