/**
 * The voice-language audit on this device: the library audit (voiceLanguageAuditCore, also used by the MCP) plus the
 * audios the old resolver stored in the wrong language, which only this device can see and remove.
 */
import { getSpeechRate } from "../components/SpeechRateControl";
import { forgetOfflineNeuralAudio, isOfflineNeuralAudioCached, planOfflineNeuralTts } from "./offlineNeuralTts";
import { auditCardRows, readAuditRows, type VoiceLanguageAudit } from "./voiceLanguageAuditCore";

export * from "./voiceLanguageAuditCore";

export async function auditVoiceLanguages(): Promise<VoiceLanguageAudit & { staleOnDevice: number }> {
  const { staleJobs, ...audit } = await auditCardRows(await readAuditRows());
  const rate = getSpeechRate();
  let staleOnDevice = 0;
  for (const job of staleJobs) {
    if (await isOfflineNeuralAudioCached(job.text, job.language, { rate }).catch(() => false)) staleOnDevice += 1;
  }
  return { ...audit, staleOnDevice };
}

/**
 * Removes from this device the audios the old resolver stored in the wrong language and no card uses any more. Nothing
 * else: the right audio of those cards is made by the background queue (or downloaded) as for any card.
 */
export async function removeWrongLanguageAudio(): Promise<number> {
  const { staleJobs } = await auditCardRows(await readAuditRows());
  const rate = getSpeechRate();
  let removed = 0;
  for (const job of staleJobs) {
    const plan = await planOfflineNeuralTts(job.text, job.language, { rate });
    if (plan && await forgetOfflineNeuralAudio(plan.key)) removed += 1;
  }
  return removed;
}
