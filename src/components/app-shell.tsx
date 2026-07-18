import Link from "next/link";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";
import type { AdminActor } from "@/services/auth/auth-service";

const navItems = [
  { href: "/", label: "Dashboard" },
  { href: "/services", label: "Services" },
  { href: "/routes", label: "Routes" },
  { href: "/clients", label: "Clients" },
  { href: "/metrics", label: "Metrics" }
];

export function AppShell({
  actor,
  pathname,
  children
}: {
  actor: AdminActor;
  pathname: string;
  children: ReactNode;
}) {
  return (
    <div className="min-h-screen bg-ink-900 text-ink-50">
      <div className="absolute inset-0 bg-[length:18px_18px] bg-grid opacity-20" />
      <div className="relative mx-auto flex min-h-screen max-w-7xl gap-6 px-6 py-8">
        <aside className="w-64 rounded-3xl border border-white/10 bg-white/5 p-6 backdrop-blur">
          <p className="font-display text-3xl text-coral">PulseGate</p>
          <p className="mt-3 text-sm text-ink-200">
            Central control plane for gateway policies, resilience, and traffic visibility.
          </p>

          <nav className="mt-8 space-y-2">
            {navItems.map((item) => {
              const isActive = pathname === item.href;

              return (
                <Link
                  key={item.href}
                  className={cn(
                    "block rounded-2xl px-4 py-3 text-sm transition",
                    isActive ? "bg-coral text-ink-900" : "bg-white/5 text-ink-100 hover:bg-white/10"
                  )}
                  href={item.href}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="mt-8 rounded-2xl border border-white/10 bg-ink-800/70 p-4 text-sm">
            <p className="font-semibold text-white">{actor.name}</p>
            <p className="text-ink-300">{actor.email}</p>
            <p className="mt-2 text-xs uppercase tracking-[0.24em] text-gold">{actor.role}</p>
          </div>
        </aside>

        <main className="flex-1 space-y-6">{children}</main>
      </div>
    </div>
  );
}
