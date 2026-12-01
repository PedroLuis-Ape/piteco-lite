import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { isPersonalEdition } from "@/local/personalEdition";
import { getImageBeforeAnswer, setImageBeforeAnswer } from "@/local/listImageSetting";

/**
 * "Mostrar imagem antes da resposta" of a list, and the switch that changes it. Only the personal edition keeps it;
 * elsewhere, and without a list, the setting is absent and pictures follow the mode alone.
 */
export function useImageBeforeAnswer(listId: string | null | undefined): { on: boolean; setting?: { on: boolean; onChange: (on: boolean) => void } } {
  const queryClient = useQueryClient();
  const enabled = Boolean(listId) && isPersonalEdition();
  const { data } = useQuery({
    queryKey: ["list-image-before-answer", listId],
    queryFn: () => getImageBeforeAnswer(listId as string),
    enabled,
    staleTime: Infinity,
  });
  const on = data === true;
  if (!enabled) return { on: false };
  return {
    on,
    setting: {
      on,
      onChange: (next) => {
        queryClient.setQueryData(["list-image-before-answer", listId], next);
        void setImageBeforeAnswer(listId as string, next).catch(() => {
          queryClient.setQueryData(["list-image-before-answer", listId], !next);
          toast.error("Não consegui salvar este ajuste.");
        });
      },
    },
  };
}
