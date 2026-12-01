import * as React from "react";
import { cn } from "@/lib/utils";

const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(
  ({ className, type, placeholder, autoComplete, spellCheck, title, ...props }, ref) => {
    const placeholderText = String(placeholder ?? "");
    // A breakpoint padding would override the room a caller leaves for an icon, and the icon would cover the text.
    const hasOwnSidePadding = /(^|\s)(pl|pr)-/.test(className ?? "");
    const isSearch = type === "search" || placeholderText.toLocaleLowerCase().startsWith("buscar");
    const resolvedPlaceholder = isSearch && placeholderText.endsWith("...")
      ? `${placeholderText.slice(0, -3)} — filtra enquanto digita`
      : placeholder;

    return (
      <input
        type={type ?? (isSearch ? "search" : undefined)}
        placeholder={resolvedPlaceholder}
        autoComplete={autoComplete ?? (isSearch ? "off" : undefined)}
        spellCheck={spellCheck ?? (isSearch ? false : undefined)}
        enterKeyHint={isSearch ? "search" : undefined}
        data-live-search={isSearch ? "true" : undefined}
        title={title ?? (isSearch ? "A busca é instantânea; não precisa apertar Enter." : undefined)}
        className={cn(
          "flex h-12 sm:h-10 w-full rounded-md border border-input bg-background px-4 py-3 sm:py-2 text-base ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50",
          !hasOwnSidePadding && "sm:px-3",
          className,
        )}
        ref={ref}
        {...props}
      />
    );
  },
);
Input.displayName = "Input";

export { Input };
