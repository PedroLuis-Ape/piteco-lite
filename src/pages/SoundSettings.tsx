import { ApeAppBar } from "@/components/ape/ApeAppBar";
import { GameSoundPanel } from "@/features/game-audio/GameSoundPanel";

/** Configurações › Som dos jogos: the volume of the right/wrong effects. */
export default function SoundSettings() {
  return (
    <div className="min-h-screen bg-background">
      <ApeAppBar title="Som dos jogos" backPath="/settings" />
      <main className="mx-auto max-w-xl px-4 py-4 pb-28">
        <GameSoundPanel />
      </main>
    </div>
  );
}
