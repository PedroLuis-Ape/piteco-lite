import { ArrowLeft, ArrowRight, Sparkles } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { ONBOARDING_STEPS } from "../onboarding";

interface OnboardingDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onComplete: () => void;
  onSkip: () => void;
}

export function OnboardingDialog({ open, onOpenChange, onComplete, onSkip }: OnboardingDialogProps) {
  const { t } = useTranslation();
  const [stepIndex, setStepIndex] = useState(0);
  const step = ONBOARDING_STEPS[stepIndex];
  const isLast = stepIndex === ONBOARDING_STEPS.length - 1;

  const closeAndSkip = () => {
    onSkip();
    onOpenChange(false);
  };

  const next = () => {
    if (isLast) {
      onComplete();
      onOpenChange(false);
      return;
    }
    setStepIndex((value) => value + 1);
  };

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => { if (!nextOpen) closeAndSkip(); else onOpenChange(true); }}>
      <DialogContent data-help-onboarding="true" className="max-w-lg">
        <DialogHeader className="pr-8">
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-primary">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            <span>{t("help.onboarding.eyebrow")}</span>
          </div>
          <DialogTitle>{t("help.onboarding.title")}</DialogTitle>
          <DialogDescription>{t("help.onboarding.description")}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <Progress value={((stepIndex + 1) / ONBOARDING_STEPS.length) * 100} className="h-2" aria-label={`${stepIndex + 1} de ${ONBOARDING_STEPS.length}`} />
          <div className="rounded-2xl border border-primary/20 bg-primary/5 p-5">
            <p className="text-xs font-medium text-muted-foreground">{stepIndex + 1} / {ONBOARDING_STEPS.length}</p>
            <h3 className="mt-2 text-xl font-semibold leading-tight">{t(step.titleKey)}</h3>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">{t(step.summaryKey)}</p>
          </div>
        </div>

        <DialogFooter className="gap-2 sm:items-center sm:justify-between">
          <Button type="button" variant="ghost" className="min-h-11 sm:mr-auto" onClick={closeAndSkip}>
            {t("help.actions.skip")}
          </Button>
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <Button type="button" variant="outline" className="min-h-11" disabled={stepIndex === 0} onClick={() => setStepIndex((value) => Math.max(0, value - 1))}>
              <ArrowLeft className="mr-2 h-4 w-4" />
              {t("help.actions.back")}
            </Button>
            <Button type="button" className="min-h-11" onClick={next}>
              {isLast ? t("help.actions.finish") : t("help.actions.next")}
              {!isLast && <ArrowRight className="ml-2 h-4 w-4" />}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
