import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export function PageHeader({
  eyebrow,
  title,
  description,
  action
}: {
  eyebrow: string;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <section className="rounded-[2rem] border border-white/10 bg-gradient-to-br from-white/10 to-white/5 p-8 shadow-2xl shadow-black/20">
      <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs uppercase tracking-[0.3em] text-gold">{eyebrow}</p>
          <h1 className="mt-3 font-display text-5xl leading-tight text-white">{title}</h1>
          <p className="mt-4 max-w-3xl text-base text-ink-200">{description}</p>
        </div>
        {action}
      </div>
    </section>
  );
}

export function Card({
  className,
  children
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={cn("rounded-3xl border border-white/10 bg-white/5 p-6 backdrop-blur", className)}>
      {children}
    </section>
  );
}

export function StatCard({
  label,
  value,
  helper
}: {
  label: string;
  value: string;
  helper: string;
}) {
  return (
    <Card>
      <p className="text-xs uppercase tracking-[0.24em] text-ink-300">{label}</p>
      <p className="mt-4 font-display text-4xl text-white">{value}</p>
      <p className="mt-2 text-sm text-ink-200">{helper}</p>
    </Card>
  );
}
