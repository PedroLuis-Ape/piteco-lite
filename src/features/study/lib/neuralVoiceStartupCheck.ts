import { toast } from "sonner";
import { getOfflineNeuralTtsStatus } from "./offlineNeuralTts";

export interface NeuralVoiceStartupStatus {
  available: boolean;
  reason: string | null;
}

declare global {
  var __PITECO_TTS_STATUS__: NeuralVoiceStartupStatus | undefined;
}

const RETRY_DELAY_MS = 3000;

async function probe(): Promise<NeuralVoiceStartupStatus> {
  try {
    const status = await getOfflineNeuralTtsStatus();
    return { available: status.available, reason: status.available ? null : status.reason ?? "unavailable" };
  } catch (error) {
    return { available: false, reason: error instanceof Error ? error.message : String(error) };
  }
}

// Desktop only. Checks once at startup that the Supertonic voice files shipped with
// the installer are reachable, so a broken install is reported on the first screen
// instead of on the first tap of the speaker. One retry covers a slow WebView start.
// The result is exposed on window (globalThis) for the installer QA.
export async function checkBundledNeuralVoice(): Promise<NeuralVoiceStartupStatus> {
  let status = await probe();
  if (!status.available) {
    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
    status = await probe();
  }
  globalThis.__PITECO_TTS_STATUS__ = status;
  if (!status.available) {
    toast.error("Voz neural Supertonic não encontrada", {
      description: "Os arquivos de voz do Piteco estão ausentes ou danificados. Reinstale o Piteco; a reinstalação não apaga a sua biblioteca.",
      duration: Infinity,
    });
  }
  return status;
}
