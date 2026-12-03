'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Lock, LogOut, QrCode, RefreshCw, RotateCcw, Trash2 } from 'lucide-react';
import { CATEGORY_LABEL_MAP, MATCH_CATEGORIES } from '@/config/taxonomy';
import { AdminProfilesManager } from '@/components/AdminProfilesManager';
import { BrandHeader } from '@/components/BrandHeader';
import type { AdminMetricsPayload } from '@/lib/types';

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export function AdminMetricsView() {
  const [pinInput, setPinInput] = useState('');
  const [authenticated, setAuthenticated] = useState(false);
  const [metrics, setMetrics] = useState<AdminMetricsPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [confirmClearDemos, setConfirmClearDemos] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [activeView, setActiveView] = useState<'metrics' | 'profiles'>('metrics');
  const [profilesRefreshToken, setProfilesRefreshToken] = useState(0);

  const fetchMetrics = useCallback(async () => {
    setLoading(true);
    setAuthError(null);

    try {
      const res = await fetch('/api/metrics', {
        cache: 'no-store',
      });

      if (res.status === 401) {
        setAuthenticated(false);
        setMetrics(null);
        return false;
      }

      if (!res.ok) {
        throw new Error('Não foi possível carregar os indicadores');
      }

      const payload = (await res.json()) as AdminMetricsPayload;
      setAuthenticated(true);
      setMetrics(payload);
      return true;
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Erro ao buscar métricas');
      return false;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function boot() {
      try {
        const res = await fetch('/api/metrics', {
          cache: 'no-store',
        });

        if (cancelled) return;

        if (res.status === 401) {
          setAuthenticated(false);
          setMetrics(null);
          return;
        }

        if (!res.ok) {
          throw new Error('Não foi possível carregar os indicadores');
        }

        const payload = (await res.json()) as AdminMetricsPayload;
        if (cancelled) return;
        setAuthenticated(true);
        setMetrics(payload);
      } catch (err) {
        if (!cancelled) {
          setAuthError(err instanceof Error ? err.message : 'Erro ao buscar métricas');
        }
      }
    }

    void boot();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!authenticated || !autoRefresh) return;
    const timer = window.setInterval(() => {
      void fetchMetrics();
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [authenticated, autoRefresh, fetchMetrics]);

  async function handleDemoAction(action: 'clear_demos' | 'reseed_demos') {
    if (!authenticated) return;
    setActionBusy(true);

    try {
      const res = await fetch('/api/admin/demo-cleanup', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ action }),
      });

      if (res.status === 401) {
        setAuthenticated(false);
        setMetrics(null);
        setAuthError('Sessão expirada. Informe o PIN novamente.');
        return;
      }

      if (res.ok) {
        setConfirmClearDemos(false);
        setProfilesRefreshToken((prev) => prev + 1);
        await fetchMetrics();
      }
    } finally {
      setActionBusy(false);
    }
  }

  async function handlePinSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleaned = pinInput.trim();
    if (!cleaned) {
      setAuthError('Digite o PIN de acesso da organização');
      return;
    }

    setLoading(true);
    setAuthError(null);

    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: cleaned }),
      });

      if (!res.ok) {
        const errPayload = (await res.json().catch(() => ({}))) as { error?: string };
        setAuthError(errPayload.error || 'PIN incorreto. Confira com a equipe organizadora.');
        setLoading(false);
        return;
      }

      setPinInput('');
      await fetchMetrics();
    } catch {
      setAuthError('Erro de conexão ao autenticar');
      setLoading(false);
    }
  }

  async function handleLogout() {
    await fetch('/api/admin/login', { method: 'DELETE' }).catch(() => undefined);
    setAuthenticated(false);
    setMetrics(null);
    setAuthError(null);
  }

  if (!authenticated || !metrics) {
    return (
      <div className="min-h-screen flex flex-col bg-[#f7f4ee]">
        <BrandHeader href="/" />
        <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-12">
          <form
            onSubmit={handlePinSubmit}
            className="rounded-2xl border border-[rgba(31,27,22,0.12)] bg-[#fdfbf7] p-6"
          >
            <div className="flex items-center gap-2 text-[#0f6b4b]">
              <Lock className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              <span className="font-mono text-xs">Painel da organização</span>
            </div>
            <h1 className="mt-2 text-xl font-medium text-[#1f1b16]">
              Métricas do evento
            </h1>
            <p className="mt-1 text-sm text-[#5e554a]">
              Informe o PIN da equipe para acompanhar cadastros e conexões ao vivo
            </p>

            <div className="mt-4">
              <label htmlFor="admin-pin" className="block text-sm font-medium text-[#1f1b16]">
                PIN de acesso
              </label>
              <input
                id="admin-pin"
                type="password"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="Digite o PIN"
                className="field-input mt-1.5 font-mono tracking-widest"
              />
            </div>

            {authError ? (
              <p role="alert" className="mt-3 text-xs font-medium text-[#c81e1e]">
                {authError}
              </p>
            ) : null}

            <button
              type="submit"
              disabled={loading}
              className="btn-interactive mt-5 flex min-h-[48px] w-full items-center justify-center rounded-xl bg-[#0f6b4b] px-4 text-sm font-medium text-white hover:bg-[#0c573d] disabled:opacity-70"
            >
              {loading ? 'Verificando...' : 'Acessar métricas'}
            </button>
          </form>
        </main>
      </div>
    );
  }

  const maxCategoryCount = Math.max(
    1,
    ...MATCH_CATEGORIES.map((c) => metrics.categoryCounts[c.key])
  );
  const leadingCategoryKey = MATCH_CATEGORIES.reduce((best, curr) =>
    metrics.categoryCounts[curr.key] > metrics.categoryCounts[best.key] ? curr : best
  ).key;

  return (
    <div className="min-h-screen flex flex-col bg-[#f7f4ee]">
      <BrandHeader
        href="/"
        rightSlot={
          <>
            <button
              type="button"
              aria-pressed={autoRefresh}
              onClick={() => setAutoRefresh((prev) => !prev)}
              className={`btn-interactive inline-flex min-h-[36px] items-center rounded-lg border px-2.5 font-mono text-xs ${
                autoRefresh
                  ? 'border-[#0f6b4b]/35 bg-[#e6f2ed] text-[#0f6b4b]'
                  : 'border-[rgba(31,27,22,0.14)] bg-[#fdfbf7] text-[#5e554a]'
              }`}
            >
              Auto 15s
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => {
                setProfilesRefreshToken((prev) => prev + 1);
                void fetchMetrics();
              }}
              className="btn-interactive inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#0f6b4b] px-3 text-sm font-medium text-white hover:bg-[#0c573d] disabled:opacity-70"
            >
              <RefreshCw
                className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`}
                strokeWidth={1.5}
                aria-hidden="true"
              />
              <span>Atualizar</span>
            </button>
            <Link
              href="/qr"
              className="btn-interactive inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[rgba(31,27,22,0.14)] bg-[#fdfbf7] px-3 text-sm font-medium text-[#1f1b16] hover:border-[rgba(31,27,22,0.3)]"
            >
              <QrCode className="h-4 w-4 text-[#5e554a]" strokeWidth={1.5} aria-hidden="true" />
              <span className="hidden sm:inline">Projetar QR</span>
            </Link>
            <button
              type="button"
              onClick={() => void handleLogout()}
              aria-label="Sair do painel administrativo"
              className="btn-interactive inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[rgba(31,27,22,0.14)] bg-[#fdfbf7] px-2.5 text-sm font-medium text-[#5e554a] hover:border-[#c81e1e]/40 hover:text-[#c81e1e]"
            >
              <LogOut className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              <span className="hidden sm:inline">Sair</span>
            </button>
          </>
        }
      />

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6 sm:py-8 enter-fade">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="font-mono text-xs text-[#0f6b4b]">
              Nosso Distrito · Painel ao vivo · atualizado às{' '}
              <span className="tabular-nums">{formatTime(metrics.updatedAt)}</span>
            </p>
            <h1 className="mt-1 text-2xl font-medium tracking-[-0.02em] text-[#1f1b16] sm:text-3xl">
              Indicadores do TerritórIA
            </h1>
          </div>

          <div className="flex items-center gap-2">
            {metrics.totalDemoUsers > 0 ? (
              confirmClearDemos ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => void handleDemoAction('clear_demos')}
                    className="btn-interactive inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#c81e1e] px-3 text-xs font-medium text-white hover:bg-[#a81818] disabled:opacity-60"
                  >
                    <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                    <span>Confirmar remoção ({metrics.totalDemoUsers})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearDemos(false)}
                    className="btn-interactive inline-flex min-h-[38px] items-center rounded-lg px-2.5 text-xs font-medium text-[#5e554a] hover:bg-[#efe9df]"
                  >
                    Cancelar
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClearDemos(true)}
                  className="btn-interactive inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[rgba(31,27,22,0.16)] bg-[#fdfbf7] px-3 text-xs font-medium text-[#5e554a] hover:border-[#c81e1e]/40 hover:text-[#c81e1e]"
                >
                  <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                  <span>Remover perfis de exemplo ({metrics.totalDemoUsers})</span>
                </button>
              )
            ) : (
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => void handleDemoAction('reseed_demos')}
                className="btn-interactive inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[rgba(31,27,22,0.16)] bg-[#fdfbf7] px-3 text-xs font-medium text-[#5e554a] hover:text-[#1f1b16] disabled:opacity-60"
              >
                <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                <span>Restaurar 8 exemplos</span>
              </button>
            )}
          </div>
        </div>

        {/* Admin section switcher */}
        <div role="tablist" aria-label="Visões do painel administrativo" className="tablist-row mb-6">
          <button
            type="button"
            role="tab"
            aria-selected={activeView === 'metrics'}
            onClick={() => setActiveView('metrics')}
            className="tab-button"
          >
            <span>Indicadores</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeView === 'profiles'}
            onClick={() => setActiveView('profiles')}
            className="tab-button"
          >
            <span>Gerenciar perfis</span>
            <span className="font-mono text-xs tabular-nums text-[#0f6b4b]">
              {metrics.totalRealUsers + metrics.totalDemoUsers}
            </span>
          </button>
        </div>

        {activeView === 'profiles' ? (
          <AdminProfilesManager
            refreshToken={profilesRefreshToken}
            onProfilesChanged={async () => {
              await fetchMetrics();
            }}
            onUnauthorized={() => {
              setAuthenticated(false);
              setMetrics(null);
              setAuthError('Sessão expirada. Informe o PIN novamente.');
            }}
          />
        ) : (
          <>
        {/* 4 uniform stat cards */}
        <section
          aria-label="Resumo quantitativo"
          className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4"
        >
          <div className="rounded-2xl border border-[rgba(31,27,22,0.12)] bg-[#fdfbf7] p-4 sm:p-5">
            <p className="text-xs font-medium text-[#5e554a]">Participantes reais</p>
            <p className="mt-2 font-mono text-[30px] font-medium leading-none tabular-nums text-[#1f1b16]">
              {metrics.totalRealUsers}
            </p>
            <p className="mt-2 text-xs text-[#7b7266] tabular-nums">
              {metrics.totalDemoUsers > 0
                ? `${metrics.totalDemoUsers} perfis de exemplo ativos`
                : 'Base 100% real do evento'}
            </p>
          </div>

          <div className="rounded-2xl border border-[rgba(31,27,22,0.12)] bg-[#fdfbf7] p-4 sm:p-5">
            <p className="text-xs font-medium text-[#5e554a]">Conversas iniciadas</p>
            <p className="mt-2 font-mono text-[30px] font-medium leading-none tabular-nums text-[#1f1b16]">
              {metrics.initiatedConnections}
            </p>
            <p className="mt-2 text-xs text-[#7b7266]">Cliques e registros no painel</p>
          </div>

          <div className="rounded-2xl border border-[rgba(31,27,22,0.12)] bg-[#fdfbf7] p-4 sm:p-5">
            <p className="text-xs font-medium text-[#5e554a]">Conexões proveitosas</p>
            <p className="mt-2 font-mono text-[30px] font-medium leading-none tabular-nums text-[#0f6b4b]">
              {metrics.usefulConnections}
            </p>
            <p className="mt-2 text-xs text-[#7b7266] tabular-nums">
              {metrics.usefulRate}% das registradas ({metrics.registeredConnections})
            </p>
          </div>

          <div className="rounded-2xl border border-[rgba(31,27,22,0.12)] bg-[#fdfbf7] p-4 sm:p-5">
            <p className="text-xs font-medium text-[#5e554a]">Abertos a café / almoço</p>
            <p className="mt-2 font-mono text-[30px] font-medium leading-none tabular-nums text-[#1f1b16]">
              {metrics.meetupOpenCount}
            </p>
            <p className="mt-2 text-xs text-[#7b7266]">Disponíveis no Hub Goiás</p>
          </div>
        </section>

        {/* Asymmetric 2-column readout */}
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-7">
            <section className="rounded-2xl border border-[rgba(31,27,22,0.12)] bg-[#fdfbf7] p-5 sm:p-6">
              <div className="mb-4 flex items-baseline justify-between gap-2">
                <h2 className="text-base font-semibold text-[#1f1b16]">
                  Conexões por categoria
                </h2>
                <span className="font-mono text-xs tabular-nums text-[#7b7266]">
                  Total: {metrics.initiatedConnections}
                </span>
              </div>

              <div className="space-y-3.5">
                {MATCH_CATEGORIES.map((cat) => {
                  const value = metrics.categoryCounts[cat.key];
                  const pct =
                    metrics.initiatedConnections > 0
                      ? Math.round((value / maxCategoryCount) * 100)
                      : 0;
                  const isLeading = cat.key === leadingCategoryKey && value > 0;

                  return (
                    <div key={cat.key}>
                      <div className="mb-1.5 flex items-baseline justify-between text-sm">
                        <span className="font-medium text-[#1f1b16]">{cat.label}</span>
                        <span className="font-mono text-xs tabular-nums text-[#5e554a]">
                          {value}
                        </span>
                      </div>
                      <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#efe9df]">
                        <div
                          className={`h-full rounded-full ${
                            isLeading ? 'bg-[#0f6b4b]' : 'bg-[#a69d90]'
                          }`}
                          style={{ width: `${Math.max(value > 0 ? 8 : 0, pct)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="rounded-2xl border border-[rgba(31,27,22,0.12)] bg-[#fdfbf7] p-5 sm:p-6">
              <h2 className="text-base font-semibold text-[#1f1b16]">
                Pulso de demandas e ofertas no Hub Goiás
              </h2>
              <div className="mt-4 grid grid-cols-1 gap-6 sm:grid-cols-2">
                <div>
                  <h3 className="mb-2.5 text-xs font-medium text-[#5e554a]">
                    O que mais buscam
                  </h3>
                  {metrics.topSeeking.length > 0 ? (
                    <ul className="space-y-2">
                      {metrics.topSeeking.map((item) => (
                        <li
                          key={item.tag}
                          className="flex items-center justify-between gap-2 text-sm"
                        >
                          <span className="truncate text-[#1f1b16]">{item.tag}</span>
                          <span className="font-mono text-xs tabular-nums text-[#5e554a]">
                            {item.count}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-[#7b7266]">Sem dados ainda</p>
                  )}
                </div>

                <div>
                  <h3 className="mb-2.5 text-xs font-medium text-[#5e554a]">
                    O que mais oferecem
                  </h3>
                  {metrics.topOffering.length > 0 ? (
                    <ul className="space-y-2">
                      {metrics.topOffering.map((item) => (
                        <li
                          key={item.tag}
                          className="flex items-center justify-between gap-2 text-sm"
                        >
                          <span className="truncate text-[#1f1b16]">{item.tag}</span>
                          <span className="font-mono text-xs tabular-nums text-[#5e554a]">
                            {item.count}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-[#7b7266]">Sem dados ainda</p>
                  )}
                </div>
              </div>
            </section>
          </div>

          <section className="rounded-2xl border border-[rgba(31,27,22,0.12)] bg-[#fdfbf7] p-5 sm:p-6 lg:col-span-5">
            <div className="mb-4 flex items-baseline justify-between gap-2">
              <h2 className="text-base font-semibold text-[#1f1b16]">
                Relatos das conexões
              </h2>
              <span className="font-mono text-xs tabular-nums text-[#7b7266]">
                {metrics.positiveFeedback.length} registros
              </span>
            </div>

            {metrics.positiveFeedback.length > 0 ? (
              <ul className="space-y-3">
                {metrics.positiveFeedback.map((entry) => (
                  <li
                    key={entry.id}
                    className="rounded-xl border border-[rgba(31,27,22,0.08)] bg-[#f7f4ee] p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] text-[#0f6b4b]">
                        {CATEGORY_LABEL_MAP[entry.category]}
                      </span>
                      <span className="font-mono text-[11px] tabular-nums text-[#7b7266]">
                        {formatTime(entry.created_at)}
                      </span>
                    </div>

                    <p className="mt-1.5 text-sm leading-relaxed text-[#1f1b16]">
                      {entry.feedback_comment
                        ? `“${entry.feedback_comment}”`
                        : 'Conexão confirmada como proveitosa no evento.'}
                    </p>

                    <p className="mt-2 text-xs text-[#5e554a]">
                      {entry.from_name} → {entry.to_name}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="rounded-xl border border-[rgba(31,27,22,0.08)] bg-[#f7f4ee] p-5 text-center">
                <p className="text-sm font-medium text-[#1f1b16]">
                  Nenhum relato salvo ainda
                </p>
                <p className="mt-1 text-xs text-[#5e554a]">
                  Assim que os participantes clicarem em Registrar conexão, os comentários aparecem aqui.
                </p>
              </div>
            )}
          </section>
        </div>
          </>
        )}
      </main>
    </div>
  );
}
