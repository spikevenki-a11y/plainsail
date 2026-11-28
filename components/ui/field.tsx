import { forwardRef, useId } from "react";
import { cn } from "@/lib/cn";

const control =
  "w-full rounded-sm border border-border-input bg-bg text-base text-fg placeholder:text-fg-subtle " +
  "transition-colors transition-fast hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-focus focus-visible:border-focus focus-visible:bg-bg " +
  "disabled:cursor-not-allowed disabled:bg-surface disabled:text-fg-disabled disabled:border-border " +
  "aria-invalid:border-danger aria-invalid:focus-visible:outline-danger";

export const Input = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement> & { inputSize?: "sm" | "md" | "lg" }>(
  function Input({ className, inputSize = "md", ...rest }, ref) {
    const h = inputSize === "sm" ? "h-control-height-sm px-2 text-sm" : inputSize === "lg" ? "h-control-height-lg px-3" : "h-control-height-md px-2";
    return <input ref={ref} className={cn(control, h, className)} {...rest} />;
  },
);

export const Textarea = forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
  function Textarea({ className, rows = 3, ...rest }, ref) {
    return <textarea ref={ref} rows={rows} className={cn(control, "px-2 py-1.5 resize-y min-h-16", className)} {...rest} />;
  },
);

/** Label + control + help/error, wired with ids so screen readers announce all three. */
export function Field({
  label, help, error, required, children, className,
}: {
  label: string;
  help?: string;
  error?: string;
  required?: boolean;
  className?: string;
  children: (props: { id: string; "aria-describedby"?: string; "aria-invalid"?: boolean; required?: boolean }) => React.ReactNode;
}) {
  const id = useId();
  const helpId = help ? `${id}-help` : undefined;
  const errId = error ? `${id}-err` : undefined;
  const describedBy = [errId, helpId].filter(Boolean).join(" ") || undefined;
  return (
    <div className={cn("flex flex-col gap-1", className)}>
      <label htmlFor={id} className="text-sm font-semibold text-fg-muted">
        {label}
        {required && <span className="text-fg-danger" aria-hidden> *</span>}
      </label>
      {children({ id, "aria-describedby": describedBy, "aria-invalid": error ? true : undefined, required })}
      {error ? (
        <p id={errId} className="text-sm text-fg-danger" role="alert">{error}</p>
      ) : help ? (
        <p id={helpId} className="text-sm text-fg-subtle">{help}</p>
      ) : null}
    </div>
  );
}
