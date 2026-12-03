'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Pencil, QrCode, RefreshCw, Users } from 'lucide-react';
import { MATCH_CATEGORIES, type MatchCategoryKey } from '@/config/taxonomy';
import { BrandHeader } from '@/components/BrandHeader';
import { MatchCard } from '@/components/MatchCard';
import { STORAGE_USER_KEY } from '@/components/ProfileForm';
import type { ConnectionSummary, EnrichedMatchResponse } from '@/lib/types';

export function MatchesDashboard() {
  const router = useRouter();
  const [userId, setUserId] = useState<string | null>(null);
  const [data, setData] = useState<EnrichedMatchResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<MatchCategoryKey>('direct_matches');

  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const loadMatches = useCallback(
    async (uid: string, force = false) => {
      if (force) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);

      try {
        const res = force
          ? await fetch('/api/match', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ userId: uid, force: true }),
            })
          : await fetch(`/api/match?userId=${encodeURIComponent(uid)}`, {
              cache: 'no-store',
            });

        if (res.status === 404 || res.status === 401 || res.status === 403) {
          window.localStorage.removeItem(STORAGE_USER_KEY);
          router.replace('/');
          return;
        }

        if (!res.ok) {
          const errPayload = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(errPayload.error || 'Erro ao buscar conexões');
        }

        const payload = (await res.json()) as EnrichedMatchResponse;
        setData(payload);

        // If default tab is empty, switch to the first non-empty tab automatically on initial load
        if (!force && payload.matches.direct_matches.length === 0) {
          if (payload.matches.facilitators.length > 0) {
            setActiveTab('facilitators');
          } else if (payload.matches.synergies.length > 0) {
            setActiveTab('synergies');
          }
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Não foi possível carregar suas conexões');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [router]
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
        const res = await fetch(`/api/match?userId=${encodeURIComponent(savedId as string)}`, {
          cache: 'no-store',
        });

        if (cancelled) return;

        if (res.status === 404 || res.status === 401 || res.status === 403) {
          window.localStorage.removeItem(STORAGE_USER_KEY);
          router.replace('/');
          return;
        }

        if (!res.ok) {
          const errPayload = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(errPayload.error || 'Erro ao buscar conexões');
        }

        const payload = (await res.json()) as EnrichedMatchResponse;
        if (cancelled) return;

        setUserId(savedId);
        setData(payload);

        if (payload.matches.direct_matches.length === 0) {
          if (payload.matches.facilitators.length > 0) {
            setActiveTab('facilitators');
          } else if (payload.matches.synergies.length > 0) {
            setActiveTab('synergies');
          }
        }
      } catch (err) {
        if (!cancelled) {
          setUserId(savedId);
          setError(err instanceof Error ? err.message : 'Não foi possível carregar suas conexões');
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
  }, [router]);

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

  function handleTabKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, currentIndex: number) {
    const count = MATCH_CATEGORIES.length;
    let nextIndex: number | null = null;

    if (event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % count;
    else if (event.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + count) % count;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = count - 1;

    if (nextIndex === null) return;
    event.preventDefault();

    const nextKey = MATCH_CATEGORIES[nextIndex].key;
    setActiveTab(nextKey);
    const targetBtn = tabRefs.current[nextIndex];
    targetBtn?.focus();
    targetBtn?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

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

  const activeCategoryMeta =
    MATCH_CATEGORIES.find((c) => c.key === activeTab) ?? MATCH_CATEGORIES[0];
  const activeItems = data?.matches[activeTab] ?? [];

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
            </div>

            {/* Tab panels */}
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
                      <p className="mb-4 text-sm text-[#5e554a]">
                        {activeCategoryMeta.description}
                      </p>

                      {activeItems.length > 0 ? (
                        <div className="space-y-4">
                          {activeItems.map((item) => (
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
                            {activeCategoryMeta.emptyTitle}
                          </p>
                          <p className="mt-1.5 text-sm text-[#5e554a]">
                            {activeCategoryMeta.emptyHint}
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
              );
            })}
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
    </div>
  );
}
