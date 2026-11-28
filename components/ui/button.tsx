import { forwardRef } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/cn";

export const buttonStyles = cva(
  "relative inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-sm font-medium select-none " +
    "transition-colors transition-fast disabled:cursor-not-allowed disabled:opacity-100 " +
    "aria-disabled:cursor-not-allowed",
  {
    variants: {
      variant: {
        primary:
          "bg-accent text-on-accent hover:bg-accent-hover active:bg-accent-hover disabled:bg-surface-hover disabled:text-fg-disabled",
        secondary:
          "bg-surface-sunken text-fg hover:bg-surface-hover active:bg-border disabled:text-fg-disabled disabled:bg-surface",
        ghost:
          "bg-transparent text-fg-muted hover:bg-surface-hover hover:text-fg active:bg-border disabled:text-fg-disabled disabled:bg-transparent",
        link: "bg-transparent text-fg-accent underline-offset-2 hover:underline px-0 h-auto disabled:text-fg-disabled",
        danger:
          "bg-danger text-on-danger hover:bg-danger-hover active:bg-danger-hover disabled:bg-surface-hover disabled:text-fg-disabled",
      },
      size: {
        sm: "h-control-height-sm px-2 text-sm",
        md: "h-control-height-md px-3 text-base",
        lg: "h-control-height-lg px-4 text-base",
      },
      selected: { true: "bg-accent-subtle text-fg-accent hover:bg-accent-subtle", false: "" },
    },
    defaultVariants: { variant: "secondary", size: "md", selected: false },
  },
);

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> &
  VariantProps<typeof buttonStyles> & { loading?: boolean };

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, variant, size, selected, loading, disabled, children, type = "button", ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled}
      aria-disabled={loading || undefined}
      aria-busy={loading || undefined}
      {...rest}
      onClick={loading ? (e) => e.preventDefault() : rest.onClick}
      className={cn(buttonStyles({ variant, size, selected }), className)}
    >
      {/* label stays in the DOM while loading so width and the accessible name don't change */}
      <span className={cn("inline-flex items-center gap-1.5", loading && "invisible")}>{children}</span>
      {loading && (
        <span className="absolute inset-0 flex items-center justify-center" aria-hidden>
          <Loader2 className="size-4 animate-spin" />
        </span>
      )}
    </button>
  );
});

type IconButtonProps = Omit<ButtonProps, "children"> & { label: string; icon: React.ReactNode };

/** Square icon-only button. `label` is required: it becomes aria-label and the tooltip text. */
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, icon, className, size = "md", variant = "ghost", ...rest },
  ref,
) {
  const sq = size === "sm" ? "w-control-height-sm px-0" : size === "lg" ? "w-control-height-lg px-0" : "w-control-height-md px-0";
  return (
    <Button ref={ref} aria-label={label} title={label} size={size} variant={variant} className={cn(sq, className)} {...rest}>
      <span aria-hidden className="[&>svg]:size-4">{icon}</span>
    </Button>
  );
});
