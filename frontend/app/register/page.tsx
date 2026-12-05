"use client";

import Link from "next/link";
import { FormEvent, useEffect, useRef, useState } from "react";
import InputField from "../../components/InputField";
import SectionTitle from "../../components/SectionTitle";
import { registerWithEmailPassword } from "../../lib/supabaseAuth";
import { resolvePostAuthRedirect } from "../../lib/auth-redirect";

export default function RegisterPage() {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [postAuthRedirect, setPostAuthRedirect] = useState("/consultoria-ia");
  const submittingRef = useRef(false);

  useEffect(() => {
    setPostAuthRedirect(resolvePostAuthRedirect(new URLSearchParams(window.location.search).get("next")));
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submittingRef.current) return;
    submittingRef.current = true;
    setLoading(true);
    setError(null);
    setMessage(null);

    const trimmedFullName = fullName.trim();
    const trimmedPhone = phone.trim();

    if (!trimmedFullName) {
      setError("Informe seu nome completo.");
      setLoading(false);
      submittingRef.current = false;
      return;
    }

    if (!trimmedPhone) {
      setError("Informe seu telefone.");
      setLoading(false);
      submittingRef.current = false;
      return;
    }

    try {
      const payload = await registerWithEmailPassword({ fullName: trimmedFullName, email, phone: trimmedPhone, password });

      if (payload.needsEmailConfirmation) {
        setMessage(payload.message ?? "Cadastro criado. Confirme seu e-mail antes de fazer login.");
        return;
      }

      window.location.replace(postAuthRedirect);
    } catch (registerError) {
      setError(registerError instanceof Error ? registerError.message : "Não foi possível criar sua conta.");
    } finally {
      setLoading(false);
      submittingRef.current = false;
    }
  }

  return (
    <section className="mx-auto grid max-w-6xl gap-6 px-4 py-8 sm:px-6 sm:py-12 lg:grid-cols-[0.9fr_1.1fr] lg:items-stretch lg:py-16">
      <div className="flex flex-col justify-between rounded-2xl border border-paper-300 bg-paper-50 p-5 sm:p-7 lg:p-10">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-moss-700">Seu espaço de acompanhamento</p>
          <SectionTitle title="Criar conta" subtitle="Cadastre-se para guardar seus casos, fotos e relatórios agrícolas." />
        </div>
        <p className="mt-8 border-t border-paper-300 pt-5 text-sm leading-6 text-slate-700">
          Suas informações ajudam a manter o contexto de cada caso e a acompanhar as próximas etapas.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="rounded-2xl border border-paper-300 bg-white p-5 shadow-soft sm:p-7 lg:p-10">
        <h2 className="font-display text-2xl text-moss-900">Dados de acesso</h2>
        <p className="mb-5 mt-2 text-sm leading-6 text-slate-600">Preencha seus dados para criar a conta.</p>
        <div className="space-y-5">
          <InputField label="Nome completo" name="fullName" type="text" autoComplete="name" value={fullName} onChange={(value) => setFullName(value)} required />
          <InputField label="E-mail" name="email" type="email" autoComplete="email" value={email} onChange={(value) => setEmail(value)} required />
          <InputField label="Telefone" name="phone" type="tel" autoComplete="tel" inputMode="tel" value={phone} onChange={(value) => setPhone(value)} required />
          <InputField label="Senha" name="password" type="password" autoComplete="new-password" revealable value={password} onChange={(value) => setPassword(value)} required />
        </div>

        {error && <div role="alert" className="mt-5 rounded-xl border border-red-300 bg-red-50 p-4 text-sm leading-6 text-red-900">{error}</div>}
        {message && <div role="status" aria-live="polite" className="mt-5 rounded-xl border border-moss-200 bg-moss-50 p-4 text-sm leading-6 text-moss-900">{message}</div>}

        <button
          type="submit"
          disabled={loading}
          className="ps-button ps-button-primary mt-6 w-full disabled:cursor-wait disabled:opacity-60"
        >
          {loading ? "Criando conta..." : "Criar conta"}
        </button>

        <p className="mt-5 text-center text-sm text-slate-600">
          Já tem conta?{" "}
          <Link href={`/login?next=${encodeURIComponent(postAuthRedirect)}`} className="font-bold text-moss-800 underline decoration-paper-400 underline-offset-4 hover:text-clay-800">
            Entrar
          </Link>
        </p>
      </form>
    </section>
  );
}
