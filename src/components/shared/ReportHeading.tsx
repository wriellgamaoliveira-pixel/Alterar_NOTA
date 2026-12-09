import type { ReactNode } from 'react';

export default function ReportHeading({ title, children }: { title: ReactNode; children: ReactNode }) {
  return <details open className="portal-report-heading">
    <summary><h1>{title}</h1></summary>
    <div>{children}</div>
  </details>;
}
