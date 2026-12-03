'use client';

import { useCallback, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, KeyRound, QrCode, RefreshCw, Smartphone, X } from 'lucide-react';
import { fetchWithTimeout } from '@/lib/fetch-with-timeout';

interface MultiDeviceModalProps {
  userId: string;
  hasAccessPin: boolean;
  onClose: () => void;
  onPinSaved: () => void;
}

interface HandoffPayload {
  token: string;
  code: string | null;
  expiresAt: string;
}

export function MultiDeviceModal({
  userId,
  hasAccessPin,
  onClose,
  onPinSaved,
}: MultiDeviceModalProps) {
  const [handoff, setHandoff] = useState<HandoffPayload | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [handoffLoading, setHandoffLoading] = useState(true);
  const [handoffError, setHandoffError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const [pinInput, setPinInput] = useState('');
  const [pinSaving, setPinSaving] = useState(false);
  const [pinFeedback, setPinFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(
    null
  );

  const fetchAndRenderHandoff = useCallback(async () => {
    const res = await fetchWithTimeout(
      `/api/users/${encodeURIComponent(userId)}/handoff`,
      { method: 'POST' },
      10_000
    );
    const payload = (await res.json().catch(() => ({}))) as Partial<HandoffPayload> & {
      error?: string;
    };
    if (!res.ok || !payload.token) {
      throw new Error(payload.error || 'Não foi possível gerar o código agora.');
    }

    const handoffUrl = `${window.location.origin}/entrar?token=${encodeURIComponent(payload.token)}`;
    const qrUrl = await QRCode.toDataURL(handoffUrl, {
      width: 360,
      margin: 2,
      color: { dark: '#1f1b16', light: '#fdfbf7' },
    });

    return {
      handoff: {
        token: payload.token,
        code: payload.code ?? null,
        expiresAt: payload.expiresAt ?? '',
      },
      qrUrl,
    };
  }, [userId]);

  async function handleRegenerateHandoff() {
    setHandoffLoading(true);
    setHandoffError(null);
    try {
      const next = await fetchAndRenderHandoff();
      setHandoff(next.handoff);
      setQrDataUrl(next.qrUrl);
    } catch (err) {
      setHandoffError(err instanceof Error ? err.message : 'Falha de conexão ao gerar código.');
    } finally {
      setHandoffLoading(false);
    }
  }

  useEffect(() => {
    let cancelled = false;

    async function boot() {
      try {
        const next = await fetchAndRenderHandoff();
        if (cancelled) return;
        setHandoff(next.handoff);
        setQrDataUrl(next.qrUrl);
        setHandoffError(null);
      } catch (err) {
        if (!cancelled) {
          setHandoffError(
            err instanceof Error ? err.message : 'Falha de conexão ao gerar código.'
          );
        }
      } finally {
        if (!cancelled) {
          setHandoffLoading(false);
        }
      }
    }

    void boot();
    return () => {
      cancelled = true;
    };
  }, [fetchAndRenderHandoff]);

  async function handleCopyCode() {
    if (!handoff?.code) return;
    try {
      await navigator.clipboard.writeText(handoff.code);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      setCopiedCode(false);
    }
  }

  async function handleSavePin(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleaned = pinInput.trim();
    if (cleaned.length < 4) {
      setPinFeedback({ type: 'error', text: 'Digite um PIN com pelo menos 4 caracteres.' });
      return;
    }

    setPinSaving(true);
    setPinFeedback(null);

    try {
      const res = await fetchWithTimeout(
        `/api/users/${encodeURIComponent(userId)}/pin`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ pin: cleaned }),
        },
        10_000
      );

      const payload = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !payload.ok) {
        setPinFeedback({
          type: 'error',
          text: payload.error || 'Não foi possível salvar o PIN.',
        });
        return;
      }

      setPinInput('');
      setPinFeedback({
        type: 'ok',
        text: 'PIN salvo! Agora você pode entrar em outro aparelho usando seu WhatsApp/LinkedIn + PIN.',
      });
      onPinSaved();
    } catch {
      setPinFeedback({ type: 'error', text: 'Falha de conexão ao salvar seu PIN.' });
    } finally {
      setPinSaving(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="multi-device-title"
      className="fixed inset-0 z-40 flex items-end justify-center bg-[#1f1b16]/45 p-3 backdrop-blur-[2px] sm:items-center sm:p-4"
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[rgba(31,27,22,0.14)] bg-[#fdfbf7] p-5 shadow-xl sm:p-6">
        <div className="flex items-start justify-between gap-3 border-b border-[rgba(31,27,22,0.10)] pb-4">
          <div>
            <p className="inline-flex items-center gap-1.5 font-mono text-xs text-[#0f6b4b]">
              <Smartphone className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
              <span>Multi-dispositivo</span>
            </p>
            <h2 id="multi-device-title" className="mt-1 text-xl font-medium text-[#1f1b16]">
              Acessar perfil em outro aparelho
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#5e554a] hover:bg-[#efe9df]"
          >
            <X className="h-5 w-5" strokeWidth={1.5} />
          </button>
        </div>

        <div className="mt-5 space-y-5">
          {/* Option A: QR / Short code */}
          <section className="rounded-xl border border-[rgba(31,27,22,0.12)] bg-[#f7f4ee] p-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#1f1b16]">
                <QrCode className="h-4 w-4 text-[#0f6b4b]" strokeWidth={1.5} aria-hidden="true" />
                <span>Conectar agora pelo celular (5 min)</span>
              </h3>
              <button
                type="button"
                disabled={handoffLoading}
                onClick={() => void handleRegenerateHandoff()}
                className="inline-flex items-center gap-1 font-mono text-xs text-[#0f6b4b] hover:underline disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-3 w-3 ${handoffLoading ? 'animate-spin' : ''}`}
                  strokeWidth={1.5}
                />
                <span>Novo código</span>
              </button>
            </div>

            <p className="mt-1 text-xs text-[#5e554a]">
              Aponte a câmera do outro aparelho para o QR Code abaixo ou acesse{' '}
              <span className="font-mono text-[#1f1b16]">/entrar</span> e digite o código (uso único).
            </p>

            {handoffError ? (
              <p className="mt-3 text-xs font-medium text-[#c81e1e]">{handoffError}</p>
            ) : (
              <div className="mt-3 flex flex-col items-center gap-3 sm:flex-row">
                <div className="flex h-36 w-36 shrink-0 items-center justify-center rounded-xl border border-[rgba(31,27,22,0.10)] bg-[#fdfbf7] p-2">
                  {qrDataUrl && !handoffLoading ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={qrDataUrl}
                      alt="QR Code para abrir este perfil em outro aparelho"
                      width={136}
                      height={136}
                      className="h-full w-full rounded object-contain"
                    />
                  ) : (
                    <span className="font-mono text-[11px] text-[#7b7266]">Gerando...</span>
                  )}
                </div>

                {handoff?.code ? (
                  <div className="w-full space-y-2 text-center sm:text-left">
                    <p className="font-mono text-[11px] uppercase tracking-wider text-[#7b7266]">
                      Código temporário
                    </p>
                    <p className="font-mono text-2xl font-semibold tracking-[0.18em] text-[#1f1b16]">
                      {handoff.code}
                    </p>
                    <button
                      type="button"
                      onClick={() => void handleCopyCode()}
                      className="btn-interactive inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[rgba(31,27,22,0.14)] bg-[#fdfbf7] px-3 text-xs font-medium text-[#1f1b16]"
                    >
                      {copiedCode ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-[#0f6b4b]" />
                          <span>Código copiado</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5 text-[#5e554a]" />
                          <span>Copiar código</span>
                        </>
                      )}
                    </button>
                  </div>
                ) : null}
              </div>
            )}
          </section>

          {/* Option B: Personal Access PIN */}
          <section className="rounded-xl border border-[rgba(31,27,22,0.12)] bg-[#fdfbf7] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#1f1b16]">
                <KeyRound className="h-4 w-4 text-[#0f6b4b]" strokeWidth={1.5} aria-hidden="true" />
                <span>{hasAccessPin ? 'Alterar PIN de acesso' : 'Definir PIN pessoal'}</span>
              </h3>
              {hasAccessPin ? (
                <span className="rounded-md bg-[#e6f2ed] px-2 py-0.5 font-mono text-[11px] text-[#0f6b4b]">
                  PIN ativo
                </span>
              ) : null}
            </div>

            <p className="mt-1 text-xs leading-relaxed text-[#5e554a]">
              Este PIN serve para você <strong>conseguir entrar no seu perfil em outro aparelho</strong>{' '}
              depois (usando seu WhatsApp ou LinkedIn + este PIN), mesmo sem este aparelho por perto.
            </p>

            <form onSubmit={handleSavePin} className="mt-3 space-y-2.5">
              <div className="flex flex-col gap-2 sm:flex-row">
                <label htmlFor="modal-access-pin" className="sr-only">
                  PIN de acesso
                </label>
                <input
                  id="modal-access-pin"
                  type="password"
                  autoComplete="new-password"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  maxLength={32}
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value)}
                  placeholder="Mínimo 4 caracteres (ex: 4829 ou hub26)"
                  className="field-input flex-1"
                />
                <button
                  type="submit"
                  disabled={pinSaving}
                  className="btn-interactive min-h-[48px] shrink-0 rounded-xl bg-[#0f6b4b] px-4 text-sm font-medium text-white hover:bg-[#0c573d] disabled:opacity-70"
                >
                  {pinSaving ? 'Salvando...' : hasAccessPin ? 'Atualizar PIN' : 'Salvar PIN'}
                </button>
              </div>

              {pinFeedback ? (
                <p
                  role={pinFeedback.type === 'error' ? 'alert' : 'status'}
                  className={`text-xs font-medium ${
                    pinFeedback.type === 'error' ? 'text-[#c81e1e]' : 'text-[#0f6b4b]'
                  }`}
                >
                  {pinFeedback.text}
                </p>
              ) : null}
            </form>
          </section>
        </div>
      </div>
    </div>
  );
}
