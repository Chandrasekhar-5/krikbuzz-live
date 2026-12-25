import * as React from "react";

type Variant = "primary" | "outline" | "ghost" | "danger";

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: "sm" | "default";
}

const base =
  "inline-flex items-center justify-center gap-2 rounded-lg border border-transparent font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 disabled:opacity-50 disabled:pointer-events-none";

const variants: Record<Variant, string> = {
  primary:
    "bg-accent text-background hover:bg-accent/90 active:scale-95 shadow-[0_0_16px_rgb(184,243,74,0.12)]",
  outline:
    "border border-border text-text-primary hover:bg-surface-hover hover:border-border-hover",
  ghost:
    "bg-transparent text-text-secondary hover:bg-surface-hover hover:text-text-primary",
  danger: "bg-danger text-background hover:bg-danger/90",
};

const sizes: Record<"sm" | "default", string> = {
  sm: "px-3 py-2 text-xs",
  default: "px-4 py-2.5 text-sm",
};

export function Button({
  className,
  variant = "outline",
  size = "default",
  ...props
}: ButtonProps) {
  return (
    <button
      className={[base, variants[variant], sizes[size], className].filter(Boolean).join(" ")}
      type={props.type ?? "button"}
      {...props}
    />
  );
}
