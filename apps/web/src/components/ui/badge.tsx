import * as React from "react";

type Variant = "default" | "live" | "upcoming" | "completed" | "connection";

interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: Variant;
}

const base =
  "inline-flex items-center rounded-md border px-2.5 py-0.5 text-xs font-semibold leading-none transition-colors";

const variants: Record<Variant, string> = {
  default: "border-border text-text-secondary",
  live: "bg-accent/10 text-accent border border-accent/20 shadow-[0_0_12px_rgb(184,243,74,0.15)]",
  upcoming: "bg-info/10 text-info border border-info/20",
  completed: "bg-text-secondary/10 text-text-secondary border border-text-secondary/20",
  connection: "px-2 py-1 rounded text-[10px] font-bold tracking-wider",
};

export function Badge({ className, variant = "default", ...props }: BadgeProps) {
  return (
    <span
      className={[base, variants[variant], className].filter(Boolean).join(" ")}
      {...props}
    />
  );
}
