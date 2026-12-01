import { HelpCircle, ArrowRight } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { useOptionalHelp } from "../HelpProvider";
import type { FeatureHelpEntry } from "../types";

interface ContextualHelpProps {
  entryId: string;
  className?: string;
  label?: string;
}

export function ContextualHelp({ entryId, className, label }: ContextualHelpProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const help = useOptionalHelp();
  const [open, setOpen] = useState(false);
  const entry = help?.getEntry(entryId);

  // Contextual help is an enhancement. A missing provider must never crash the
  // host page (for example during shell/auth transitions or isolated renders).
  if (!help) return null;

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (next) help.markSeen(entryId);
  };

  const openRoute = () => {
    if (!entry?.route) return;
    setOpen(false);
    navigate(entry.route);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className={cn("h-10 w-10 shrink-0 rounded-full text-muted-foreground hover:text-primary", className)}
        aria-label={label ?? t("help.guide.howItWorks")}
        title={label ?? t("help.guide.howItWorks")}
        onClick={() => handleOpenChange(true)}
      >
        <HelpCircle className="h-5 w-5" />
      </Button>
      <DialogContent data-help-dialog={entryId} className="max-w-md">
        <DialogHeader className="pr-8">
          <DialogTitle>{entry ? t(entry.titleKey) : t("help.contextual.fallbackTitle")}</DialogTitle>
          <DialogDescription>
            {entry ? t(entry.summaryKey) : t("help.contextual.fallbackSummary")}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          {(entry?.learnMore?.steps ?? ["help.contextual.fallbackStep"]).map((stepKey, index) => (
            <div key={stepKey} className="flex gap-3 rounded-xl border border-border/70 bg-muted/25 p-3 text-sm leading-5">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary" aria-hidden="true">
                {index + 1}
              </span>
              <span>{t(stepKey)}</span>
            </div>
          ))}
        </div>
        {entry?.route && (
          <DialogFooter>
            <Button type="button" className="min-h-11 w-full sm:w-auto" onClick={openRoute}>
              {t("help.guide.open")}
              <ArrowRight className="ml-2 h-4 w-4" />
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function HelpEntrySummary({ entry }: { entry: FeatureHelpEntry }) {
  const { t } = useTranslation();
  return (
    <>
      <p className="text-sm leading-6 text-muted-foreground">{t(entry.summaryKey)}</p>
      <p className="mt-2 text-xs text-muted-foreground">
        {t("help.guide.keywords")}: {entry.aliases.slice(0, 3).join(", ")}
      </p>
    </>
  );
}
