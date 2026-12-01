/**
 * The synthesis operations used by the study flow. A platform adapter owns
 * the concrete voice-style value; the study flow does not inspect its format.
 * This contract does not imply that a native mobile engine is implemented.
 */
export interface NeuralSynthesisModel<
  VoiceStyle = unknown,
  Result extends { wav: Float32Array | number[]; inferenceMs?: number } = { wav: Float32Array | number[]; inferenceMs?: number },
> {
  textToSpeech: {
    call(text: string, language: string, style: VoiceStyle, steps: number, speed: number, seed?: number): Promise<Result>;
  };
  cfgs: { ae: { sample_rate: number } };
}
