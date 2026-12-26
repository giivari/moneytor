import type { ReactNode } from "react";

export function SectionHeading({ title, helper, icon, action }: {
  title: string;
  helper?: string;
  icon?: ReactNode;
  action?: ReactNode;
}) {
  return <div className="section-heading section-header">
    {icon && <span className="section-header-icon">{icon}</span>}
    <div className="section-header-copy">
      <h2>{title}</h2>{helper && <p>{helper}</p>}
    </div>
    {action && <div className="section-header-action">{action}</div>}
  </div>;
}
