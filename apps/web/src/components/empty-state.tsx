import * as React from "react";
import { Button } from "./ui/button";

interface EmptyStateProps {
  title: string;
  description?: string;
  action?: React.ReactNode;
  icon?: React.ReactNode;
}

export function EmptyState({ title, description, action, icon }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-20 px-6">
      {icon && <div className="w-16 h-16 rounded-xl border border-border bg-surface-raised flex items-center justify-center mb-6 text-text-muted">{icon}</div>}
      <h2 className="text-xl font-display font-bold text-text-primary mb-2">{title}</h2>
      {description && <p className="text-text-secondary text-sm mb-8 max-w-sm">{description}</p>}
      {action && <div>{action}</div>}
    </div>
  );
}

export function ErrorState({ title, description, onRetry, retryLabel = "Try again" }: ErrorStateProps) {
  return (
    <EmptyState
      title={title}
      description={description}
      icon={<span className="text-danger">⚠</span>}
      action={
        <Button variant="outline" onClick={onRetry}>
          {retryLabel}
        </Button>
      }
    />
  );
}

interface ErrorStateProps {
  title: string;
  description?: string;
  onRetry: () => void;
  retryLabel?: string;
}
