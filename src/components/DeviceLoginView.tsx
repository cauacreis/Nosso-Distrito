'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, ArrowRight, KeyRound, QrCode } from 'lucide-react';
import { BrandHeader } from '@/components/BrandHeader';
import { ContactFieldHint } from '@/components/ContactFieldHint';
import { STORAGE_USER_KEY } from '@/components/ProfileForm';
import { fetchWithTimeout } from '@/lib/fetch-with-timeout';

type LoginTab = 'pin' | 'code';

export function DeviceLoginView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tokenParam = searchParams.get('token')?.trim() || '';

  const [activeTab, setActiveTab] = useState<LoginTab>('pin');
  const [contactInfo, setContactInfo] = useState('');
  const [pin, setPin] = useState('');
  const [handoffCode, setHandoffCode] = useState('');

  const [redeemingToken, setRedeemingToken] = useState(Boolean(tokenParam));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [redirectNotice, setRedirectNotice] = useState(false);

  const navTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (navTimerRef.current !== null) {
        window.clearTimeout(navTimerRef.current);
      }
    };
  }, []);

  function completeLoginRedirect(userId: string) {
    window.localStorage.setItem(STORAGE_USER_KEY, userId);
    router.replace('/matches');

    if (navTimerRef.current !== null) {
      window.clearTimeout(navTimerRef.current);
    }
    navTimerRef.current = window.setTimeout(() => {
      setRedirectNotice(true);
      setSubmitting(false);
      setRedeemingToken(false);
      window.location.assign(new URL('/matches', window.location.origin).toString());
    }, 1200);
  }

  useEffect(() => {
    if (!tokenParam) return;
    let cancelled = false;

    async function redeemQrToken() {
      try {
        const res = await fetchWithTimeout(
          '/api/users/login',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ mode: 'token', token: tokenParam }),
          },
          10_000
        );
        if (cancelled) return;

        const payload = (await res.json().catch(() => ({}))) as {
          userId?: string;
          error?: string;
        };

        if (!res.ok || !payload.userId) {
          setError(payload.error || 'Não foi possível validar este QR Code.');
          setRedeemingToken(false);
          setActiveTab('code');
          return;
        }

        completeLoginRedirect(payload.userId);
      } catch {
        if (!cancelled) {
          setError('Falha de conexão ao validar o QR Code. Tente usar o código manual.');
          setRedeemingToken(false);
          setActiveTab('code');
        }
      }
    }

    void redeemQrToken();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tokenParam]);

  async function handlePinLogin(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!contactInfo.trim() || !pin.trim()) {
      setError('Informe seu WhatsApp/LinkedIn e seu PIN de acesso.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetchWithTimeout(
        '/api/users/login',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: 'pin',
            contact_info: contactInfo.trim(),
            pin: pin.trim(),
          }),
        },
        10_000
      );

      const payload = (await res.json().catch(() => ({}))) as {
        userId?: string;
        error?: string;
      };

      if (!res.ok || !payload.userId) {
        setError(payload.error || 'Contato ou PIN inválido.');
        setSubmitting(false);
        return;
      }

      completeLoginRedirect(payload.userId);
    } catch {
      setError('Falha de conexão ao tentar entrar.');
      setSubmitting(false);
    }
  }

  async function handleCodeLogin(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!handoffCode.trim()) {
      setError('Digite o código de 6 caracteres gerado no outro aparelho.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetchWithTimeout(
        '/api/users/login',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: 'code',
            code: handoffCode.trim(),
          }),
        },
        10_000
      );

      const payload = (await res.json().catch(() => ({}))) as {
        userId?: string;
        error?: string;
      };

      if (!res.ok || !payload.userId) {
        setError(payload.error || 'Código inválido ou expirado.');
        setSubmitting(false);
        return;
      }

      completeLoginRedirect(payload.userId);
    } catch {
      setError('Falha de conexão ao validar o código.');
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#f7f4ee]">
      <BrandHeader
        rightSlot={
          <Link
            href="/"
            className="btn-interactive inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[rgba(31,27,22,0.14)] bg-[#fdfbf7] px-3 text-sm font-medium text-[#1f1b16] hover:border-[rgba(31,27,22,0.3)]"
          >
            <ArrowLeft className="h-4 w-4 text-[#5e554a]" strokeWidth={1.5} aria-hidden="true" />
            <span>Novo cadastro</span>
          </Link>
        }
      />

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-8 enter-fade">
        {redeemingToken ? (
          <div className="rounded-2xl border border-[rgba(31,27,22,0.12)] bg-[#fdfbf7] p-6 text-center">
            <p className="font-mono text-xs text-[#0f6b4b]">Conectando aparelho...</p>
            <h1 className="mt-2 text-xl font-medium text-[#1f1b16]">
              Validando seu acesso ao Nosso Distrito
            </h1>
            <p className="mt-2 text-sm text-[#5e554a]">
              Em instantes você será levado para as suas conexões.
            </p>
          </div>
        ) : (
          <div className="rounded-2xl border border-[rgba(31,27,22,0.12)] bg-[#fdfbf7] p-5 sm:p-6">
            <p className="font-mono text-xs text-[#0f6b4b]">Acessar em outro aparelho</p>
            <h1 className="mt-1.5 text-2xl font-medium tracking-[-0.02em] text-[#1f1b16]">
              Entrar no meu perfil
            </h1>
            <p className="mt-1.5 text-sm text-[#5e554a]">
              Entre com o WhatsApp/LinkedIn + PIN que você definiu, ou use o código temporário gerado no outro aparelho.
            </p>

            {/* Login method tabs */}
            <div role="tablist" aria-label="Forma de acesso" className="tablist-row mt-5 mb-5">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'pin'}
                onClick={() => {
                  setActiveTab('pin');
                  setError(null);
                }}
                className="tab-button"
              >
                <KeyRound className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                <span>Contato + PIN</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'code'}
                onClick={() => {
                  setActiveTab('code');
                  setError(null);
                }}
                className="tab-button"
              >
                <QrCode className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                <span>Código rápido</span>
              </button>
            </div>

            {activeTab === 'pin' ? (
              <form onSubmit={handlePinLogin} className="space-y-4">
                <div>
                  <label htmlFor="login-contact" className="block text-sm font-medium text-[#1f1b16]">
                    WhatsApp com DDD ou LinkedIn
                  </label>
                  <input
                    id="login-contact"
                    type="text"
                    required
                    autoComplete="tel"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    aria-describedby="login-contact-hint"
                    value={contactInfo}
                    onChange={(e) => setContactInfo(e.target.value)}
                    placeholder="Ex: 62 99999-9999 ou linkedin.com/in/voce"
                    className="field-input mt-1.5"
                  />
                  <ContactFieldHint value={contactInfo} hintId="login-contact-hint" />
                </div>

                <div>
                  <label htmlFor="login-pin" className="block text-sm font-medium text-[#1f1b16]">
                    PIN de acesso
                  </label>
                  <p className="mt-0.5 text-xs text-[#7b7266]">
                    O PIN pessoal criado para entrar em outro aparelho
                  </p>
                  <input
                    id="login-pin"
                    type="password"
                    required
                    autoComplete="current-password"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    maxLength={32}
                    value={pin}
                    onChange={(e) => setPin(e.target.value)}
                    placeholder="Digite seu PIN"
                    className="field-input mt-1.5"
                  />
                </div>

                {error ? (
                  <div
                    role="alert"
                    className="rounded-xl border border-[#c81e1e]/30 bg-[#fdf2f2] px-4 py-3 text-xs font-medium text-[#991b1b]"
                  >
                    {error}
                  </div>
                ) : redirectNotice ? (
                  <div
                    role="status"
                    className="rounded-xl border border-[#0f6b4b]/30 bg-[#e6f2ed] px-4 py-3 text-xs font-medium text-[#0f6b4b]"
                  >
                    Conectado!{' '}
                    <Link href="/matches" className="underline">
                      Toque aqui para abrir suas conexões
                    </Link>
                    .
                  </div>
                ) : null}

                <button
                  type="submit"
                  disabled={submitting}
                  className="btn-interactive flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl bg-[#0f6b4b] px-5 text-sm font-medium text-white hover:bg-[#0c573d] disabled:opacity-70"
                >
                  <span>{submitting ? 'Entrando...' : 'Entrar no meu perfil'}</span>
                  <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                </button>
              </form>
            ) : (
              <form onSubmit={handleCodeLogin} className="space-y-4">
                <div>
                  <label htmlFor="login-code" className="block text-sm font-medium text-[#1f1b16]">
                    Código do outro aparelho
                  </label>
                  <p className="mt-0.5 text-xs text-[#7b7266]">
                    No aparelho já conectado, abra &ldquo;Outro aparelho&rdquo; para gerar o código ou QR Code
                  </p>
                  <input
                    id="login-code"
                    type="text"
                    required
                    autoComplete="off"
                    autoCorrect="off"
                    autoCapitalize="characters"
                    spellCheck={false}
                    maxLength={10}
                    value={handoffCode}
                    onChange={(e) => setHandoffCode(e.target.value.toUpperCase())}
                    placeholder="Ex: K9P-4M2"
                    className="field-input mt-1.5 font-mono text-center tracking-[0.2em]"
                  />
                </div>

                {error ? (
                  <div
                    role="alert"
                    className="rounded-xl border border-[#c81e1e]/30 bg-[#fdf2f2] px-4 py-3 text-xs font-medium text-[#991b1b]"
                  >
                    {error}
                  </div>
                ) : redirectNotice ? (
                  <div
                    role="status"
                    className="rounded-xl border border-[#0f6b4b]/30 bg-[#e6f2ed] px-4 py-3 text-xs font-medium text-[#0f6b4b]"
                  >
                    Conectado!{' '}
                    <Link href="/matches" className="underline">
                      Toque aqui para abrir suas conexões
                    </Link>
                    .
                  </div>
                ) : null}

                <button
                  type="submit"
                  disabled={submitting}
                  className="btn-interactive flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl bg-[#0f6b4b] px-5 text-sm font-medium text-white hover:bg-[#0c573d] disabled:opacity-70"
                >
                  <span>{submitting ? 'Conectando...' : 'Conectar este aparelho'}</span>
                  <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                </button>
              </form>
            )}

            <p className="mt-5 border-t border-[rgba(31,27,22,0.08)] pt-4 text-center text-xs text-[#5e554a]">
              Ainda não criou seu perfil?{' '}
              <Link href="/" className="font-medium text-[#0f6b4b] underline">
                Cadastrar em 1 minuto
              </Link>
            </p>
          </div>
        )}
      </main>
    </div>
  );
}
