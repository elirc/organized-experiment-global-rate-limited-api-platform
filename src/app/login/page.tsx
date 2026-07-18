import { LoginForm } from "@/components/forms/login-form";

export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[radial-gradient(circle_at_top,_rgba(255,140,105,0.28),_transparent_40%),linear-gradient(180deg,_#132131,_#08111b)] px-6">
      <section className="w-full max-w-md rounded-[2rem] border border-white/10 bg-white/10 p-8 backdrop-blur">
        <p className="text-xs uppercase tracking-[0.3em] text-gold">Admin access</p>
        <h1 className="mt-3 font-display text-5xl text-white">Operate the gateway</h1>
        <p className="mt-4 text-sm text-ink-200">
          Sign in with a seeded admin user to manage services, policies, clients, and live resilience controls.
        </p>
        <div className="mt-8">
          <LoginForm />
        </div>
      </section>
    </main>
  );
}
