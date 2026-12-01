import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-normal sm:whitespace-nowrap w-full sm:w-auto rounded-md text-sm font-medium transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0 min-h-[44px] max-sm:!h-auto min-w-[44px] touch-manipulation text-center active:scale-[0.97] active:transition-none",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary/90 shadow-md hover:shadow-lg hover:translate-y-[-1px]",
        destructive: "border border-destructive bg-destructive text-destructive-foreground shadow-sm hover:bg-destructive/90 hover:text-destructive-foreground hover:shadow-md hover:translate-y-[-1px] disabled:opacity-100 disabled:border-destructive/60 disabled:bg-destructive/55 disabled:text-destructive-foreground/90",
        outline: "border border-input bg-background hover:bg-accent hover:text-accent-foreground hover:border-accent",
        secondary: "bg-secondary text-secondary-foreground hover:bg-secondary/80 shadow-md hover:shadow-lg hover:translate-y-[-1px]",
        ghost: "hover:bg-accent hover:text-accent-foreground",
        link: "text-primary underline-offset-4 hover:underline",
        hero: "bg-gradient-to-r from-primary to-accent text-primary-foreground hover:opacity-90 shadow-lg hover:shadow-xl hover:scale-[1.02]",
      },
      size: {
        default: "px-4 py-2",
        sm: "rounded-md px-3",
        lg: "min-h-12 rounded-lg px-8 text-base",
        icon: "w-10",
        iconLg: "min-h-12 w-12 rounded-xl p-0 [&_svg]:size-5",
        toolbar: "min-h-14 min-w-14 rounded-xl px-4 text-base [&_svg]:size-5",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

/**
 * A button's height is a minimum, never a cap: on a phone a long label wraps to a second line, and a fixed height would
 * leave that line outside the button. Small heights (h-6 to h-11) stay as written, because the calm theme sizes them by
 * class, and the base max-sm:!h-auto frees them on phones (min-h-[44px] keeps the touch size); taller ones become the
 * same min-height everywhere. Written out literally so Tailwind generates every class.
 */
const HEIGHT_AS_MINIMUM: Record<string, string> = {
  "h-12": "min-h-12", "h-14": "min-h-14", "h-16": "min-h-16", "h-20": "min-h-20", "h-24": "min-h-24",
};

export function growableHeight(className?: string): string | undefined {
  if (!className) return className;
  return className.split(/\s+/).map((name) => (name in HEIGHT_AS_MINIMUM ? HEIGHT_AS_MINIMUM[name] : name)).filter(Boolean).join(" ");
}

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, type, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    const elementProps = asChild
      ? props
      : { ...props, type: type ?? "button" };

    return (
      <Comp
        data-btn={variant ?? "default"}
        data-btn-size={size ?? "default"}
        className={cn(buttonVariants({ variant, size, className: growableHeight(className) }))}
        ref={ref}
        {...elementProps}
      />
    );
  },
);
Button.displayName = "Button";

export { Button, buttonVariants };
