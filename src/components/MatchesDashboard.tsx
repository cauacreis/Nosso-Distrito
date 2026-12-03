'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Pencil, QrCode, RefreshCw, Search, Smartphone, Users, X } from 'lucide-react';
import { MATCH_CATEGORIES, type MatchCategoryKey } from '@/config/taxonomy';
import { BrandHeader } from '@/components/BrandHeader';
import { DirectoryCard } from '@/components/DirectoryCard';
import { MatchCard } from '@/components/MatchCard';
import { MultiDeviceModal } from '@/components/MultiDeviceModal';
import { STORAGE_USER_KEY } from '@/components/ProfileForm';
import { fetchWithTimeout } from '@/lib/fetch-with-timeout';
import type { ConnectionSummary, EnrichedMatchResponse } from '@/lib/types';

type ActiveTabKey = MatchCategoryKey | 'directory';

const DIRECTORY_TAB_META = {
  key: 'directory' as const,
  label: 'Participantes',
  description: 'Todas as pessoas reais cadastradas no evento para conversar diretamente.',
  emptyTitle: 'Nenhum outro participante real entrou ainda',
  emptyHint:
    'Compartilhe o QR Code do evento ou toque em Atualizar quando novos participantes entrarem.',
};

function pickInitialTab(payload: EnrichedMatchResponse): ActiveTabKey {
  if (payload.matches.direct_matches.length > 0) return 'direct_matches';
  if (payload.matches.facilitators.length > 0) return 'facilitators';
  if (payload.matches.synergies.length > 0) return 'synergies';
  if (payload.directory.length > 0) return 'directory';
  return 'direct_matches';
}

export function MatchesDashboard() {
  const router = useRouter();
  const [userId, setUserId] = useState<string | null>(null);
  const [data, setData] = useState<EnrichedMatchResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTabKey>('direct_matches');
  const [directoryQuery, setDirectoryQuery] = useState('');
  const [deviceModalOpen, setDeviceModalOpen] = useState(false);
  const [pinBannerDismissed, setPinBannerDismissed] = useState(false);

  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const requestMatches = useCallback(async (uid: string, force: boolean) => {
    const res = force
      ? await fetchWithTimeout(
          '/api/match',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ userId: uid, force: true }),
          },
          18_000
        )
      : await fetchWithTimeout(
          `/api/match?userId=${encodeURIComponent(uid)}`,
          { cache: 'no-store' },
          18_000
        );

    if (res.status === 404 || res.status === 401 || res.status === 403) {
      window.localStorage.removeItem(STORAGE_USER_KEY);
      router.replace('/');
      return null;
    }

    if (!res.ok) {
      const errPayload = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errPayload.error || 'Erro ao buscar conexões');
    }

    return (await res.json()) as EnrichedMatchResponse;
  }, [router]);

  const loadMatches = useCallback(
    async (uid: string, force = false) => {
      if (force) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);

      try {
        const payload = await requestMatches(uid, force);
        if (!payload) return;
        setData(payload);

        if (!force) {
          setActiveTab(pickInitialTab(payload));
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          setError('A busca demorou mais que o esperado. Toque em Tentar novamente.');
        } else {
          setError(err instanceof Error ? err.message : 'Não foi possível carregar suas conexões');
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [requestMatches]
  );

  useEffect(() => {
    let cancelled = false;
    const savedId = window.localStorage.getItem(STORAGE_USER_KEY);
    if (!savedId) {
      router.replace('/');
      return;
    }

    async function boot() {
      try {
        const payload = await requestMatches(savedId as string, false);
        if (cancelled || !payload) return;

        setUserId(savedId);
        setData(payload);
        setActiveTab(pickInitialTab(payload));
      } catch (err) {
        if (!cancelled) {
          setUserId(savedId);
          if (err instanceof DOMException && err.name === 'AbortError') {
            setError('A busca demorou mais que o esperado. Toque em Tentar novamente.');
          } else {
            setError(err instanceof Error ? err.message : 'Não foi possível carregar suas conexões');
          }
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void boot();
    return () => {
      cancelled = true;
    };
  }, [requestMatches, router]);

  function handleConnectionSaved(toUserId: string, connection: ConnectionSummary) {
    setData((prev) => {
      if (!prev) return prev;
      const updateBucket = (bucket: EnrichedMatchResponse['matches']['direct_matches']) =>
        bucket.map((entry) =>
          entry.user_id === toUserId ? { ...entry, existing_connection: connection } : entry
        );

      return {
        ...prev,
        matches: {
          direct_matches: updateBucket(prev.matches.direct_matches),
          facilitators: updateBucket(prev.matches.facilitators),
          synergies: updateBucket(prev.matches.synergies),
        },
      };
    });
  }

  const allTabKeys: ActiveTabKey[] = useMemo(
    () => [...MATCH_CATEGORIES.map((c) => c.key), 'directory'],
    []
  );

  function handleTabKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, currentIndex: number) {
    const count = allTabKeys.length;
    let nextIndex: number | null = null;

    if (event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % count;
    else if (event.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + count) % count;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = count - 1;

    if (nextIndex === null) return;
    event.preventDefault();

    const nextKey = allTabKeys[nextIndex];
    setActiveTab(nextKey);
    const targetBtn = tabRefs.current[nextIndex];
    targetBtn?.focus();
    targetBtn?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  const filteredDirectory = useMemo(() => {
    const entries = data?.directory ?? [];
    const q = directoryQuery.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter((entry) => {
      const u = entry.user;
      const haystack = [
        u.name,
        u.organization,
        u.context,
        ...u.seeking_tags,
        ...u.offering_tags,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [data?.directory, directoryQuery]);

  const headerActions = (
    <>
      <button
        type="button"
        disabled={refreshing || !userId}
        onClick={() => userId && void loadMatches(userId, true)}
        className="btn-interactive inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#0f6b4b] px-3 text-sm font-medium text-white hover:bg-[#0c573d] disabled:opacity-70"
      >
        <RefreshCw
          className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`}
          strokeWidth={1.5}
          aria-hidden="true"
        />
        <span>{refreshing ? 'Atualizando...' : 'Atualizar'}</span>
      </button>
      <button
        type="button"
        disabled={!userId}
        onClick={() => setDeviceModalOpen(true)}
        aria-label="Acessar perfil em outro aparelho"
        className="btn-interactive inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[rgba(31,27,22,0.14)] bg-[#fdfbf7] px-2.5 text-sm font-medium text-[#1f1b16] hover:border-[rgba(31,27,22,0.3)] disabled:opacity-60"
      >
        <Smartphone className="h-4 w-4 text-[#5e554a]" strokeWidth={1.5} aria-hidden="true" />
        <span className="hidden sm:inline">Outro aparelho</span>
      </button>
      <Link
        href="/?edit=1"
        aria-label="Editar meu perfil"
        className="btn-interactive inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[rgba(31,27,22,0.14)] bg-[#fdfbf7] px-2.5 text-sm font-medium text-[#1f1b16] hover:border-[rgba(31,27,22,0.3)]"
      >
        <Pencil className="h-4 w-4 text-[#5e554a]" strokeWidth={1.5} aria-hidden="true" />
        <span className="hidden sm:inline">Editar</span>
      </Link>
      <Link
        href="/qr"
        aria-label="Abrir QR Code do evento"
        className="btn-interactive inline-flex min-h-[36px] items-center justify-center rounded-lg border border-[rgba(31,27,22,0.14)] bg-[#fdfbf7] px-2.5 text-sm font-medium text-[#1f1b16] hover:border-[rgba(31,27,22,0.3)]"
      >
        <QrCode className="h-4 w-4 text-[#5e554a]" strokeWidth={1.5} aria-hidden="true" />
      </Link>
    </>
  );

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col bg-[#f7f4ee]">
        <BrandHeader rightSlot={headerActions} href="/matches" />
        <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
          <div className="space-y-4">
            <div className="h-6 w-52 rounded bg-[#efe9df]" />
            <div className="h-4 w-72 rounded bg-[#efe9df]" />
            <div className="mt-6 space-y-4">
              {[0, 1, 2].map((idx) => (
                <div
                  key={idx}
                  className="rounded-2xl border border-[rgba(31,27,22,0.10)] bg-[#fdfbf7] p-5"
                >
                  <div className="h-5 w-40 rounded bg-[#efe9df]" />
                  <div className="mt-3 h-4 w-full rounded bg-[#efe9df]" />
                  <div className="mt-2 h-4 w-4/5 rounded bg-[#efe9df]" />
                  <div className="mt-4 h-12 w-full rounded-xl bg-[#efe9df]" />
                </div>
              ))}
            </div>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#f7f4ee]">
      <BrandHeader rightSlot={headerActions} href="/matches" />

      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-6 sm:px-6 sm:py-8 enter-fade">
        {data ? (
          <>
            {/* User summary header */}
            <div className="mb-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-mono text-xs text-[#0f6b4b]">
                  Painel de conexões · {data.currentUser.name}
                </p>
                <span className="inline-flex items-center gap-1.5 font-mono text-xs tabular-nums text-[#5e554a]">
                  <Users className="h-3.5 w-3.5 text-[#7b7266]" strokeWidth={1.5} aria-hidden="true" />
                  <span>{data.poolStats.totalParticipants} pessoas no painel</span>
                </span>
              </div>
              <h1 className="mt-1.5 text-2xl font-medium tracking-[-0.02em] text-[#1f1b16] sm:text-[28px]">
                Quem vale conversar hoje
              </h1>
              {data.poolStats.usingDemoFallback ? (
                <p className="mt-1 text-xs text-[#7b7266]">
                  Exibindo perfis reais e exemplos do ecossistema enquanto mais participantes entram no evento
                </p>
              ) : null}
            </div>

            {error ? (
              <div
                role="alert"
                className="mb-5 rounded-xl border border-[#c81e1e]/30 bg-[#fdf2f2] px-4 py-3 text-sm font-medium text-[#991b1b]"
              >
                {error}
              </div>
            ) : null}

            {!data.hasAccessPin && !pinBannerDismissed ? (
              <div className="mb-5 flex items-start justify-between gap-3 rounded-xl border border-[rgba(31,27,22,0.14)] bg-[#fdfbf7] px-4 py-3">
                <div className="min-w-0 text-xs leading-relaxed text-[#5e554a]">
                  <span className="font-semibold text-[#1f1b16]">
                    Quer entrar neste perfil pelo celular ou outro aparelho?
                  </span>{' '}
                  Defina um PIN de acesso rápido ou gere um QR Code para transferir sua sessão.{' '}
                  <button
                    type="button"
                    onClick={() => setDeviceModalOpen(true)}
                    className="font-semibold text-[#0f6b4b] underline"
                  >
                    Configurar agora
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setPinBannerDismissed(true)}
                  aria-label="Dispensar aviso"
                  className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-[#7b7266] hover:bg-[#efe9df]"
                >
                  <X className="h-3.5 w-3.5" strokeWidth={1.5} />
                </button>
              </div>
            ) : null}

            {data.matches.direct_matches.length === 0 &&
            (data.matches.facilitators.length > 0 || data.matches.synergies.length > 0) ? (
              <div className="mb-5 rounded-xl border border-[#0f6b4b]/25 bg-[#e6f2ed] px-4 py-3 text-xs leading-relaxed text-[#0f6b4b]">
                Sem match direto 1:1 disponível agora — priorizamos caminhos alternativos estratégicos
                (fomento, co-investimento, pares e potenciais futuros projetos) para você avançar hoje.
              </div>
            ) : null}

            {/* Accessible single-row tablist */}
            <div role="tablist" aria-label="Categorias de conexão" className="tablist-row mb-4">
              {MATCH_CATEGORIES.map((category, index) => {
                const count = data.matches[category.key].length;
                const isSelected = activeTab === category.key;

                return (
                  <button
                    key={category.key}
                    ref={(el) => {
                      tabRefs.current[index] = el;
                    }}
                    type="button"
                    role="tab"
                    id={`tab-${category.key}`}
                    aria-selected={isSelected}
                    tabIndex={isSelected ? 0 : -1}
                    onClick={(e) => {
                      setActiveTab(category.key);
                      e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' });
                    }}
                    onKeyDown={(e) => handleTabKeyDown(e, index)}
                    className="tab-button"
                  >
                    <span>{category.label}</span>
                    <span
                      className={`font-mono text-xs tabular-nums ${
                        isSelected ? 'text-[#0f6b4b]' : 'text-[#7b7266]'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}

              <button
                ref={(el) => {
                  tabRefs.current[MATCH_CATEGORIES.length] = el;
                }}
                type="button"
                role="tab"
                id="tab-directory"
                aria-selected={activeTab === 'directory'}
                tabIndex={activeTab === 'directory' ? 0 : -1}
                onClick={(e) => {
                  setActiveTab('directory');
                  e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' });
                }}
                onKeyDown={(e) => handleTabKeyDown(e, MATCH_CATEGORIES.length)}
                className="tab-button"
              >
                <span>{DIRECTORY_TAB_META.label}</span>
                <span
                  className={`font-mono text-xs tabular-nums ${
                    activeTab === 'directory' ? 'text-[#0f6b4b]' : 'text-[#7b7266]'
                  }`}
                >
                  {data.directory.length}
                </span>
              </button>
            </div>

            {/* Category Tab panels */}
            {MATCH_CATEGORIES.map((category) => {
              const isSelected = activeTab === category.key;
              const items = data.matches[category.key];

              return (
                <section
                  key={category.key}
                  role="tabpanel"
                  id={`panel-${category.key}`}
                  aria-labelledby={`tab-${category.key}`}
                  hidden={!isSelected}
                  tabIndex={isSelected && items.length === 0 ? 0 : undefined}
                >
                  {isSelected ? (
                    <>
                      <p className="mb-4 text-sm text-[#5e554a]">{category.description}</p>

                      {items.length > 0 ? (
                        <div className="space-y-4">
                          {items.map((item) => (
                            <MatchCard
                              key={item.user_id}
                              item={item}
                              category={category.key}
                              currentUserId={data.currentUser.id}
                              currentUserName={data.currentUser.name}
                              onConnectionSaved={handleConnectionSaved}
                            />
                          ))}
                        </div>
                      ) : (
                        <div className="rounded-2xl border border-[rgba(31,27,22,0.12)] bg-[#fdfbf7] p-6 text-center">
                          <p className="text-base font-medium text-[#1f1b16]">
                            {category.emptyTitle}
                          </p>
                          <p className="mt-1.5 text-sm text-[#5e554a]">{category.emptyHint}</p>
                          <button
                            type="button"
                            disabled={refreshing || !userId}
                            onClick={() => userId && void loadMatches(userId, true)}
                            className="btn-interactive mt-4 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#0f6b4b] px-5 text-sm font-medium text-white hover:bg-[#0c573d]"
                          >
                            <RefreshCw className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                            <span>Atualizar lista</span>
                          </button>
                        </div>
                      )}
                    </>
                  ) : null}
                </section>
              );
            })}

            {/* Live Directory Tab panel */}
            <section
              role="tabpanel"
              id="panel-directory"
              aria-labelledby="tab-directory"
              hidden={activeTab !== 'directory'}
              tabIndex={activeTab === 'directory' && data.directory.length === 0 ? 0 : undefined}
            >
              {activeTab === 'directory' ? (
                <>
                  <p className="mb-4 text-sm text-[#5e554a]">
                    {DIRECTORY_TAB_META.description}
                  </p>

                  {data.directory.length > 3 ? (
                    <div className="relative mb-4">
                      <Search
                        className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7b7266]"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                      <input
                        type="search"
                        value={directoryQuery}
                        onChange={(e) => setDirectoryQuery(e.target.value)}
                        placeholder="Filtrar por nome, instituição, tag ou contexto..."
                        aria-label="Filtrar participantes"
                        className="field-input pl-10"
                      />
                    </div>
                  ) : null}

                  {filteredDirectory.length > 0 ? (
                    <div className="space-y-4">
                      {filteredDirectory.map((entry) => (
                        <DirectoryCard
                          key={entry.user_id}
                          user={entry.user}
                          currentUserId={data.currentUser.id}
                        />
                      ))}
                    </div>
                  ) : data.directory.length > 0 ? (
                    <div className="rounded-2xl border border-[rgba(31,27,22,0.12)] bg-[#fdfbf7] p-6 text-center">
                      <p className="text-sm font-medium text-[#1f1b16]">
                        Nenhum participante encontrado para &ldquo;{directoryQuery}&rdquo;.
                      </p>
                      <button
                        type="button"
                        onClick={() => setDirectoryQuery('')}
                        className="btn-interactive mt-3 inline-flex min-h-[40px] items-center rounded-lg border border-[rgba(31,27,22,0.16)] bg-[#f7f4ee] px-4 text-xs font-medium text-[#1f1b16]"
                      >
                        Limpar filtro
                      </button>
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-[rgba(31,27,22,0.12)] bg-[#fdfbf7] p-6 text-center">
                      <p className="text-base font-medium text-[#1f1b16]">
                        {DIRECTORY_TAB_META.emptyTitle}
                      </p>
                      <p className="mt-1.5 text-sm text-[#5e554a]">
                        {DIRECTORY_TAB_META.emptyHint}
                      </p>
                      <button
                        type="button"
                        disabled={refreshing || !userId}
                        onClick={() => userId && void loadMatches(userId, true)}
                        className="btn-interactive mt-4 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#0f6b4b] px-5 text-sm font-medium text-white hover:bg-[#0c573d]"
                      >
                        <RefreshCw className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                        <span>Atualizar lista</span>
                      </button>
                    </div>
                  )}
                </>
              ) : null}
            </section>
          </>
        ) : (
          <div className="rounded-2xl border border-[rgba(31,27,22,0.12)] bg-[#fdfbf7] p-6">
            <p className="text-base font-medium text-[#1f1b16]">
              {error || 'Não foi possível carregar seu painel'}
            </p>
            <button
              type="button"
              onClick={() => userId && void loadMatches(userId, false)}
              className="btn-interactive mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#0f6b4b] px-5 text-sm font-medium text-white hover:bg-[#0c573d]"
            >
              Tentar novamente
            </button>
          </div>
        )}
      </main>

      {userId && data && deviceModalOpen ? (
        <MultiDeviceModal
          userId={userId}
          hasAccessPin={data.hasAccessPin}
          onClose={() => setDeviceModalOpen(false)}
          onPinSaved={() => {
            setData((prev) => (prev ? { ...prev, hasAccessPin: true } : prev));
          }}
        />
      ) : null}
    </div>
  );
}
