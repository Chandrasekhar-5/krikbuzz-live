import * as React from "react";
import { Link } from "./ui/link";

interface PageHeaderProps {
  title: string;
  description?: string;
  actions?: React.ReactNode;
  backTo?: string;
}

export function PageHeader({ title, description, actions, backTo }: PageHeaderProps) {
  return (
    <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-border/60 pb-6 mb-8">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-display font-bold text-text-primary tracking-tight">
          {title}
        </h1>
        {description && <p className="text-text-secondary text-sm">{description}</p>}
      </div>
      <div className="flex flex-col lg:flex-row gap-3 justify-end w-full lg:w-auto">
        {backTo && (
          <Link to={backTo} className="btn btn-outline btn-sm">
            ← Back
          </Link>
        )}
        {actions && <div>{actions}</div>}
      </div>
    </div>
  );
}
