import { isLiteEdition } from "@/editions/edition";
import { ApeAppBar } from "@/components/ape/ApeAppBar";
import { NeuralVoiceSettingsCard } from "@/features/study/components/NeuralVoiceSettingsCard";
import { VoiceLabCard } from "@/features/study/components/VoiceLabCard";
import { AutoSpeakSettingsCard } from "@/features/study/components/AutoSpeakSettingsCard";
import { VoiceDownloadCard } from "@/features/study/components/VoiceDownload";
import { VoiceDiagnosticsCard } from "@/features/study/components/VoiceDiagnosticsCard";

// The Lite carries its voice inside the app and has no voice lab: only the choices that matter stay.
const LITE = isLiteEdition();

export default function VoiceSettings() {
  return (
    <div className="min-h-screen bg-background">
      <ApeAppBar title="Voz" showBack backPath="/settings" />
      <div className="mx-auto max-w-2xl space-y-4 p-4 pb-32">
        {!LITE && <VoiceDownloadCard />}
        <AutoSpeakSettingsCard />
        <NeuralVoiceSettingsCard />
        {!LITE && <VoiceLabCard />}
        {!LITE && <VoiceDiagnosticsCard />}
      </div>
    </div>
  );
}
