import { cva, type VariantProps } from "class-variance-authority";
import { LoaderCircle } from "lucide-react";
import { Slot } from "radix-ui";
import * as React from "react";
import { cn } from "@/lib/utils";

export const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-sm font-medium transition-colors duration-200 select-none disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "bg-espresso text-ivory hover:bg-walnut active:bg-espresso-deep",
        /* The public site's main action: a soft sheen, a fine top highlight, and a shadow that deepens as it lifts. */
        gold: "bg-linear-to-b from-gold-bright to-gold tracking-[0.035em] text-espresso shadow-[inset_0_1px_0_rgb(255_255_255/0.38),0_1px_1px_rgb(40_21_9/0.2),0_10px_24px_-12px_rgb(40_21_9/0.55)] transition-[filter,box-shadow,transform] duration-300 ease-out-quart hover:-translate-y-px hover:brightness-[1.06] hover:shadow-[inset_0_1px_0_rgb(255_255_255/0.45),0_2px_2px_rgb(40_21_9/0.2),0_18px_32px_-14px_rgb(40_21_9/0.6)] active:translate-y-0 active:brightness-95 active:shadow-[inset_0_1px_2px_rgb(40_21_9/0.3)] focus-visible:outline-none focus-visible:shadow-[0_0_0_2px_var(--color-ivory),0_0_0_4px_var(--color-espresso)]",
        outline: "border border-line-strong bg-white text-charcoal hover:border-walnut-soft/50 hover:bg-sand",
        ghost: "text-charcoal hover:bg-sand",
        danger: "bg-danger text-white hover:bg-[#8c3126]",
        "danger-outline": "border border-danger/40 bg-white text-danger hover:bg-danger-wash",
        link: "h-auto rounded-none px-0 text-gold-deep underline-offset-4 hover:underline",
        /* On dark surfaces (hero, sidebar, footer) */
        "outline-light":
          "border border-ivory/60 bg-espresso-deep/25 tracking-[0.035em] text-ivory transition-[background-color,border-color,color,transform] duration-300 ease-out-quart hover:-translate-y-px hover:border-ivory hover:bg-ivory hover:text-espresso active:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ivory",
      },
      size: {
        sm: "h-8 px-3 text-[13px]",
        md: "h-10 px-4 text-sm",
        lg: "h-12 px-6 text-[15px]",
        xl: "h-14 px-8 text-base",
        icon: "size-10",
        "icon-sm": "size-8",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  /** Shows a spinner and blocks further clicks while a request is in flight. */
  loading?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, loading = false, disabled, children, type, ...props }, ref) => {
    if (asChild) {
      return (
        <Slot.Root ref={ref} className={cn(buttonVariants({ variant, size }), className)} {...props}>
          {children}
        </Slot.Root>
      );
    }
    return (
      <button
        ref={ref}
        type={type ?? "button"}
        className={cn(buttonVariants({ variant, size }), className)}
        disabled={disabled || loading}
        aria-busy={loading || undefined}
        {...props}
      >
        {loading ? <LoaderCircle className="animate-spin" aria-hidden /> : null}
        {children}
      </button>
    );
  },
);
Button.displayName = "Button";
