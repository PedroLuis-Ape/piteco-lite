import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { readLocalReinforcementNote, saveLocalReinforcementNote } from "@/local/reinforcementRepository";

export function NativeReinforcementNote({ owner, pointId }: { owner: string; pointId: string }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string>();
  const cache = useQueryClient();
  const queryKey = ["reinforcement-note", owner, pointId] as const;
  const note = useQuery({ queryKey, queryFn: () => readLocalReinforcementNote(owner, pointId), enabled: open });
  const save = useMutation({
    mutationFn: (body: string) => saveLocalReinforcementNote(owner, pointId, body),
    onSuccess: async () => { await cache.invalidateQueries({ queryKey }); setDraft(undefined); },
  });
  return <details className="mx-auto max-w-2xl rounded-lg border px-4 py-3" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary className="cursor-pointer text-sm font-medium">Anotação pessoal</summary>
    {open && <div className="mt-3 space-y-2">
      {note.isError ? <Button variant="outline" onClick={() => void note.refetch()}>Tentar carregar novamente</Button> : <>
        <Textarea aria-label="Anotação pessoal" value={draft ?? note.data ?? ""} maxLength={4000}
          onChange={(event) => setDraft(event.target.value)} disabled={!note.isSuccess || save.isPending} />
        <Button variant="outline" disabled={draft === undefined || !note.isSuccess || save.isPending} onClick={() => save.mutate(draft ?? "")}>Salvar anotação</Button>
        {save.isError && <p role="alert">Não foi possível salvar a anotação.</p>}
        {save.isSuccess && draft === undefined && <p role="status">Anotação salva.</p>}
      </>}
    </div>}
  </details>;
}
