/**
 * Ajustes › Cópia de segurança, Lite edition: make a full backup (the shared LocalBackupCard, a checked SQLite copy
 * made with VACUUM INTO), restore one (LiteRestoreCard), and a note on what each kind of file keeps.
 */
import { ArrowLeft } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { LocalBackupCard } from "@/components/LocalBackupCard";
import { Button } from "@/components/ui/button";
import { goBack } from "@/lib/navigationPolicy";
import { LiteRestoreCard } from "./LiteRestoreCard";

export default function LiteBackupPage() {
  const navigate = useNavigate();
  return (
    <main className="container mx-auto max-w-4xl space-y-6 p-4 pb-32 md:p-8">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="icon" aria-label="Voltar" onClick={() => goBack(navigate, { fallback: "/settings" })}>
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <div className="min-w-0">
          <p className="text-sm font-medium text-muted-foreground">AJUSTES</p>
          <h1 className="text-2xl font-bold tracking-tight">Cópia de segurança</h1>
        </div>
      </div>

      <section className="rounded-[14px] border border-border bg-card p-4 text-sm" aria-label="O que cada arquivo guarda">
        <p className="font-semibold">O que cada arquivo guarda</p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
          <li>
            <strong className="text-foreground">Cópia de segurança</strong> (arquivo .db): tudo — pastas, listas, descrições, cards, favoritos,
            anotações, lixeira, ajustes e progresso. Serve para trocar de computador ou voltar atrás.
          </li>
          <li>
            <strong className="text-foreground">Exportar cards</strong> (na Biblioteca): só o texto da frente e do verso e os idiomas, para mandar
            a alguém ou importar de novo. Não leva progresso, favoritos nem anotações.
          </li>
          <li>Os áudios da voz não entram na cópia: o app gera de novo quando precisar. Atualizar o app não apaga os áudios.</li>
        </ul>
      </section>

      <LocalBackupCard />
      <LiteRestoreCard />
    </main>
  );
}
