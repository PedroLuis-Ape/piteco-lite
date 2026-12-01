import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Gauge } from "lucide-react";
import { isDesktopLocalRuntime } from "@/local";
import { nextSpeechRate, speechRateDescription, speechRateText } from "../lib/speechRate";

const SPEECH_RATE_KEY = "speechRate";

export function getSpeechRate(): number {
  if (typeof window === "undefined") return 1;
  return Number(localStorage.getItem(SPEECH_RATE_KEY) || "1");
}

export function SpeechRateControl() {
  const [rate, setRate] = useState(() => getSpeechRate());

  useEffect(() => {
    localStorage.setItem(SPEECH_RATE_KEY, rate.toString());
    window.dispatchEvent(new CustomEvent("speechRateChanged", { detail: rate }));
  }, [rate]);

  const toggleRate = () => {
    if (!isDesktopLocalRuntime()) window.speechSynthesis?.cancel();
    setRate((current) => nextSpeechRate(current));
  };

  return (
    <Button
      variant="outline"
      size="sm"
      onClick={toggleRate}
      className="gap-2"
      title={speechRateDescription(rate)}
    >
      <Gauge className="h-4 w-4" />
      <span className="text-xs font-medium">{speechRateText(rate)}</span>
    </Button>
  );
}
