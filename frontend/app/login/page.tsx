"use client";

import Link from "next/link";
import { FormEvent, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import InputField from "../../components/InputField";
import SectionTitle from "../../components/SectionTitle";
import {
  loginWithEmailPassword,
  requestPasswordRecovery,
  getCurrentAuthSession,
} from "../../lib/supabaseAuth";
import { LOGIN_MESSAGES, RECOVERY_MESSAGES } from "../../lib/auth-messages";
import { resolvePostAuthRedirect } from "../../lib/auth-redirect";

const RECOVERY_HINT_ID = "login-recovery-hint";

/**
 * Mensagem amigável para exibir na tela. As rotas de autenticação já devolvem
 * textos simples; falhas de rede (TypeError, ex.: "Failed to fetch") ou erros
 * sem mensagem caem no texto genérico informado.
 */
function friendlyErrorMessage(error: unknown, fallback: string) {
  if (error instanceof TypeError || !(error instanceof Error) || !error.message) {
    return fallback;
  }

  return error.message;
}

function getFormInput(form: HTMLFormElement | null, name: string) {
  const element = form?.elements.namedItem(name);
  return element instanceof HTMLInputElement ? element : null;
}

/** Aplica os textos da tela à validação nativa existente (required + type=email). */
function applyValidationMessages(form: HTMLFormElement | null) {
  const emailInput = getFormInput(form, "email");
  const passwordInput = getFormInput(form, "password");

  emailInput?.setCustomValidity("");
  passwordInput?.setCustomValidity("");

  if (emailInput?.validity.valueMissing) {
    emailInput.setCustomValidity(LOGIN_MESSAGES.missingFields);
  } else if (emailInput?.validity.typeMismatch) {
    emailInput.setCustomValidity(LOGIN_MESSAGES.invalidEmail);
  }

  if (passwordInput?.validity.valueMissing) {
    passwordInput.setCustomValidity(LOGIN_MESSAGES.missingFields);
  }
}

function LoginContent() {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const searchParams = useSearchParams();
  const nextParam = searchParams.get("next");
  const postLoginRedirectPath = useMemo(
    () => resolvePostAuthRedirect(nextParam),
    [nextParam],
  );
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [recoveringPassword, setRecoveringPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recoveryMessage, setRecoveryMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function redirectAuthenticatedUser() {
      const session = await getCurrentAuthSession().catch(() => null);

      if (active && session?.access_token) {
        router.replace(postLoginRedirectPath);
        router.refresh();
      }
    }

    void redirectAuthenticatedUser();

    return () => {
      active = false;
    };
  }, [postLoginRedirectPath, router]);

  useEffect(() => {
    applyValidationMessages(formRef.current);
  }, [email, password]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (loading || recoveringPassword) {
      return;
    }

    setLoading(true);
    setError(null);
    setRecoveryMessage(null);

    try {
      const session = await loginWithEmailPassword(email, password);

      if (!session.access_token) {
        console.error("[login] resposta de login sem token de acesso.");
        throw new Error(LOGIN_MESSAGES.unavailable);
      }

      window.dispatchEvent(new Event("auth:changed"));
      window.location.replace(postLoginRedirectPath);
    } catch (loginError) {
      setError(friendlyErrorMessage(loginError, LOGIN_MESSAGES.unavailable));
    } finally {
      setLoading(false);
    }
  }

  async function handlePasswordRecovery() {
    setError(null);
    setRecoveryMessage(null);

    if (getFormInput(formRef.current, "email")?.validity.typeMismatch) {
      setError(RECOVERY_MESSAGES.invalidEmail);
      return;
    }

    setRecoveringPassword(true);

    try {
      const payload = await requestPasswordRecovery(email);
      setRecoveryMessage(payload.message ?? RECOVERY_MESSAGES.success);
    } catch (recoveryError) {
      setError(friendlyErrorMessage(recoveryError, RECOVERY_MESSAGES.unavailable));
    } finally {
      setRecoveringPassword(false);
    }
  }

  return (
    <section className="mx-auto grid max-w-6xl gap-6 px-4 py-8 sm:px-6 sm:py-12 lg:grid-cols-[0.9fr_1.1fr] lg:items-stretch lg:py-16">
      <div className="flex flex-col justify-between rounded-2xl border border-paper-300 bg-paper-50 p-5 sm:p-7 lg:p-10">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-moss-700">Caderno de campo digital</p>
          <SectionTitle
            title="Entre na sua conta"
            subtitle="Acompanhe seus casos, converse com a IA e consulte os pareceres do especialista."
          />
        </div>
        <ol className="mt-8 grid gap-3 border-t border-paper-300 pt-5 text-sm text-slate-700 sm:grid-cols-3 lg:grid-cols-1">
          <li><span className="mr-2 font-bold text-clay-700">01</span> Suas observações em um só lugar</li>
          <li><span className="mr-2 font-bold text-clay-700">02</span> Histórico por caso</li>
          <li><span className="mr-2 font-bold text-clay-700">03</span> Próximos passos acompanháveis</li>
        </ol>
      </div>

      <form
        ref={formRef}
        onSubmit={handleSubmit}
        className="rounded-2xl border border-paper-300 bg-white p-5 shadow-soft sm:p-7 lg:p-10"
      >
        <h2 className="font-display text-2xl text-moss-900">Acessar</h2>
        <p className="mt-2 text-sm leading-6 text-slate-600">Use o e-mail e a senha cadastrados no PlantaSa.</p>
        <div className="space-y-5">
          <InputField
            label="E-mail"
            name="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(value) => setEmail(value)}
            required
          />
          <InputField
            label="Senha"
            name="password"
            type="password"
            autoComplete="current-password"
            revealable
            value={password}
            onChange={(value) => setPassword(value)}
            required
          />
        </div>

        {error && (
          <div role="alert" className="mt-5 rounded-xl border border-red-300 bg-red-50 p-4 text-sm leading-6 text-red-900">
            {error}
          </div>
        )}
        {recoveryMessage && (
          <div role="status" aria-live="polite" className="mt-5 rounded-xl border border-moss-200 bg-moss-50 p-4 text-sm leading-6 text-moss-900">
            {recoveryMessage}
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="ps-button ps-button-primary mt-6 w-full disabled:cursor-wait disabled:opacity-60"
        >
          {loading ? "Entrando..." : "Entrar"}
        </button>

        <div className="mt-5 space-y-3 text-center text-sm text-slate-600">
          <button
            type="button"
            onClick={handlePasswordRecovery}
            disabled={recoveringPassword || !email}
            aria-describedby={!email ? RECOVERY_HINT_ID : undefined}
            className="min-h-11 font-semibold text-moss-800 underline decoration-paper-400 underline-offset-4 hover:text-clay-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {recoveringPassword
              ? "Enviando recuperação..."
              : "Esqueci minha senha"}
          </button>
          {!email && (
            <p id={RECOVERY_HINT_ID} className="-mt-2 text-xs leading-5 text-slate-600">
              {RECOVERY_MESSAGES.missingEmail}
            </p>
          )}
          <p>
            Ainda não tem conta?{" "}
            <Link
              href={`/register?next=${encodeURIComponent(postLoginRedirectPath)}`}
              className="font-bold text-moss-800 underline decoration-paper-400 underline-offset-4 hover:text-clay-800"
            >
              Criar conta
            </Link>
          </p>
        </div>
      </form>
    </section>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 md:py-14 text-sm text-slate-600">
          Carregando login...
        </div>
      }
    >
      <LoginContent />
    </Suspense>
  );
}
