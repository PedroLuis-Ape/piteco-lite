import { SideImageManager } from "@/features/study/components/SideImageManager";
import { useListStudyImage } from "@/features/study/hooks/useListStudyImage";

/** Manages the single reusable study image attached to a list. */
export function ListStudyImageEditor({ listId }: { listId: string }) {
  const { image, onSave } = useListStudyImage(listId);
  return (
    <section className="flex items-center justify-between gap-3 rounded-md border bg-muted/30 p-3" aria-label="Imagem global da lista">
      <div className="min-w-0">
        <p className="text-sm font-medium">Imagem de referência da lista</p>
        <p className="text-xs text-muted-foreground">Disponível durante o estudo de todos os cards desta lista.</p>
      </div>
      <SideImageManager source={image} label="Imagem da lista" onSave={onSave} />
    </section>
  );
}
