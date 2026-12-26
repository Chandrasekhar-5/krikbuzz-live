interface TeamIdentityProps {
  team: { id: string; name: string; shortName: string };
  score?: number;
  wickets?: number;
  size?: "sm" | "md" | "lg";
  highlight?: boolean;
}

const sizes: Record<"sm" | "md" | "lg", { short: string; name: string; score: string }> = {
  sm: { short: "text-xs", name: "text-sm", score: "text-sm" },
  md: { short: "text-sm", name: "text-base", score: "text-base" },
  lg: { short: "text-base", name: "text-lg", score: "text-xl" },
};

export function TeamIdentity({
  team,
  score,
  wickets,
  size = "md",
  highlight = false,
}: TeamIdentityProps) {
  const { short, name, score: scoreSize } = sizes[size];
  const initials = team.shortName
    .split(" ")
    .map((part) => part.charAt(0))
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div
      className={[
        "flex items-center gap-3 min-w-0",
        highlight
          ? "ring-2 ring-accent/50 ring-offset-2 ring-offset-background"
          : "",
      ].filter(Boolean).join(" ")}
    >
      <div className="flex-shrink-0 h-10 w-10 rounded-xl bg-surface-raised border border-border flex items-center justify-center">
        <span className={`text-accent font-display font-bold ${size === "lg" ? "text-xl" : size === "md" ? "text-lg" : "text-base"}`}>
          {initials}
        </span>
      </div>
      <div className="min-w-0 flex flex-col">
        <span className={`${short} font-semibold text-text-secondary`}>
          {team.shortName}
        </span>
        <span className={`${name} font-bold text-text-primary truncate`}>{team.name}</span>
      </div>
      {score !== undefined && wickets !== undefined && (
        <div className="flex flex-col items-end gap-0.5 min-w-0">
          <span className={`${scoreSize} font-display font-bold font-numeric text-text-primary`}>
            {score}
          </span>
          <span className="text-xs font-mono text-text-secondary">
            {wickets} wkts
          </span>
        </div>
      )}
    </div>
  );
}
