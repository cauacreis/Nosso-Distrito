'use client';

import { useEffect, useMemo, useState } from 'react';
import { Check, Coffee, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { OFFERING_OPTIONS, SEEKING_OPTIONS } from '@/config/taxonomy';
import { getContactDisplayLabel } from '@/lib/contact';
import { fetchWithTimeout } from '@/lib/fetch-with-timeout';
import type { UserProfile } from '@/lib/types';

type ProfileFilter = 'all' | 'real' | 'demo';

interface AdminProfilesManagerProps {
  refreshToken: number;
  onProfilesChanged: () => Promise<void> | void;
  onUnauthorized: () => void;
}

interface EditDraft {
  name: string;
  organization: string;
  contact_info: string;
  open_to_meetup: boolean;
  is_demo: boolean;
  seeking_tags: string[];
  seeking_note: string;
  offering_tags: string[];
  offering_note: string;
  context: string;
}

function toEditDraft(user: UserProfile): EditDraft {
  return {
    name: user.name,
    organization: user.organization || '',
    contact_info: user.contact_info,
    open_to_meetup: user.open_to_meetup,
    is_demo: user.is_demo,
    seeking_tags: [...(user.seeking_tags || [])],
    seeking_note: user.seeking_note || '',
    offering_tags: [...(user.offering_tags || [])],
    offering_note: user.offering_note || '',
    context: user.context || '',
  };
}

function formatDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export function AdminProfilesManager({
  refreshToken,
  onProfilesChanged,
  onUnauthorized,
}: AdminProfilesManagerProps) {
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<ProfileFilter>('all');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<EditDraft | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function fetchProfiles() {
      try {
        const res = await fetchWithTimeout('/api/admin/users', { cache: 'no-store' }, 12_000);
        if (cancelled) return;
        if (res.status === 401) {
          onUnauthorized();
          return;
        }
        if (!res.ok) {
          const errPayload = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(errPayload.error || 'Não foi possível carregar os perfis');
        }
        const payload = (await res.json()) as { users: UserProfile[] };
        if (cancelled) return;
        setUsers(payload.users ?? []);
        setLoadError(null);
      } catch (err) {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : 'Erro ao listar perfis');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void fetchProfiles();
    return () => {
      cancelled = true;
    };
  }, [onUnauthorized, refreshToken]);

  const counts = useMemo(() => {
    const real = users.filter((u) => !u.is_demo).length;
    const demo = users.length - real;
    return { all: users.length, real, demo };
  }, [users]);

  const filteredUsers = useMemo(() => {
    const q = query.trim().toLowerCase();
    return users.filter((u) => {
      if (filter === 'real' && u.is_demo) return false;
      if (filter === 'demo' && !u.is_demo) return false;
      if (!q) return true;
      const haystack = [
        u.name,
        u.organization,
        u.contact_info,
        u.context,
        ...u.seeking_tags,
        ...u.offering_tags,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [filter, query, users]);

  function startEdit(user: UserProfile) {
    setConfirmDeleteId(null);
    setFeedback(null);
    setEditingId(user.id);
    setDraft(toEditDraft(user));
  }

  function cancelEdit() {
    setEditingId(null);
    setDraft(null);
  }

  function toggleDraftTag(field: 'seeking_tags' | 'offering_tags', tagId: string) {
    setDraft((prev) => {
      if (!prev) return prev;
      const current = prev[field];
      const next = current.includes(tagId)
        ? current.filter((t) => t !== tagId)
        : [...current, tagId];
      return { ...prev, [field]: next };
    });
  }

  async function handleSaveEdit(event: React.FormEvent<HTMLFormElement>, userId: string) {
    event.preventDefault();
    if (!draft) return;

    setSavingId(userId);
    setFeedback(null);

    try {
      const res = await fetchWithTimeout(
        `/api/admin/users/${encodeURIComponent(userId)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: draft.name.trim(),
            organization: draft.organization.trim(),
            contact_info: draft.contact_info.trim(),
            open_to_meetup: draft.open_to_meetup,
            is_demo: draft.is_demo,
            seeking_tags: draft.seeking_tags,
            seeking_note: draft.seeking_note.trim(),
            offering_tags: draft.offering_tags,
            offering_note: draft.offering_note.trim(),
            context: draft.context.trim(),
          }),
        },
        12_000
      );

      if (res.status === 401) {
        onUnauthorized();
        return;
      }

      const payload = (await res.json().catch(() => ({}))) as {
        user?: UserProfile;
        error?: string;
      };

      if (!res.ok || !payload.user) {
        setFeedback({
          type: 'error',
          text: payload.error || 'Não foi possível salvar as alterações.',
        });
        return;
      }

      const updated = payload.user;
      setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
      setEditingId(null);
      setDraft(null);
      setFeedback({ type: 'ok', text: `Perfil de ${updated.name} atualizado.` });
      await onProfilesChanged();
    } catch {
      setFeedback({ type: 'error', text: 'Falha de conexão ao salvar perfil.' });
    } finally {
      setSavingId(null);
    }
  }

  async function handleDelete(user: UserProfile) {
    setDeletingId(user.id);
    setFeedback(null);

    try {
      const res = await fetchWithTimeout(
        `/api/admin/users/${encodeURIComponent(user.id)}`,
        { method: 'DELETE' },
        12_000
      );

      if (res.status === 401) {
        onUnauthorized();
        return;
      }

      const payload = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !payload.ok) {
        setFeedback({
          type: 'error',
          text: payload.error || 'Não foi possível excluir o perfil.',
        });
        return;
      }

      setUsers((prev) => prev.filter((u) => u.id !== user.id));
      setConfirmDeleteId(null);
      if (editingId === user.id) {
        setEditingId(null);
        setDraft(null);
      }
      setFeedback({ type: 'ok', text: `Perfil de ${user.name} excluído.` });
      await onProfilesChanged();
    } catch {
      setFeedback({ type: 'error', text: 'Falha de conexão ao excluir perfil.' });
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <section aria-label="Gerenciar perfis cadastrados" className="space-y-4">
      {/* Filter & search bar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[rgba(31,27,22,0.12)] bg-[#fdfbf7] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7b7266]"
            strokeWidth={1.5}
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar por nome, instituição, contato ou contexto..."
            aria-label="Buscar perfis cadastrados"
            className="field-input pl-10"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtrar por tipo">
          {(
            [
              { key: 'all', label: `Todos (${counts.all})` },
              { key: 'real', label: `Reais (${counts.real})` },
              { key: 'demo', label: `Exemplos (${counts.demo})` },
            ] as const
          ).map((item) => (
            <button
              key={item.key}
              type="button"
              aria-pressed={filter === item.key}
              onClick={() => setFilter(item.key)}
              className={`btn-interactive min-h-[38px] rounded-lg border px-3 font-mono text-xs ${
                filter === item.key
                  ? 'border-[#0f6b4b] bg-[#0f6b4b] text-white'
                  : 'border-[rgba(31,27,22,0.14)] bg-[#f7f4ee] text-[#5e554a] hover:text-[#1f1b16]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {feedback ? (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`rounded-xl border px-4 py-3 text-sm font-medium ${
            feedback.type === 'error'
              ? 'border-[#c81e1e]/30 bg-[#fdf2f2] text-[#991b1b]'
              : 'border-[#0f6b4b]/30 bg-[#e6f2ed] text-[#0f6b4b]'
          }`}
        >
          {feedback.text}
        </div>
      ) : null}

      {loadError ? (
        <div
          role="alert"
          className="rounded-xl border border-[#c81e1e]/30 bg-[#fdf2f2] px-4 py-3 text-sm font-medium text-[#991b1b]"
        >
          {loadError}
        </div>
      ) : null}

      {loading ? (
        <div className="space-y-3">
          {[0, 1, 2].map((idx) => (
            <div
              key={idx}
              className="rounded-2xl border border-[rgba(31,27,22,0.10)] bg-[#fdfbf7] p-5"
            >
              <div className="h-5 w-44 rounded bg-[#efe9df]" />
              <div className="mt-2 h-4 w-72 rounded bg-[#efe9df]" />
            </div>
          ))}
        </div>
      ) : filteredUsers.length === 0 ? (
        <div className="rounded-2xl border border-[rgba(31,27,22,0.12)] bg-[#fdfbf7] p-6 text-center">
          <p className="text-sm font-medium text-[#1f1b16]">Nenhum perfil encontrado</p>
          <p className="mt-1 text-xs text-[#5e554a]">
            Ajuste a busca ou o filtro acima para visualizar os participantes.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredUsers.map((user) => {
            const isEditing = editingId === user.id && draft !== null;
            const isConfirmingDelete = confirmDeleteId === user.id;

            return (
              <article
                key={user.id}
                className="rounded-2xl border border-[rgba(31,27,22,0.12)] bg-[#fdfbf7] p-4 sm:p-5"
              >
                {isEditing && draft ? (
                  <form onSubmit={(e) => void handleSaveEdit(e, user.id)} className="space-y-4">
                    <div className="flex items-center justify-between gap-2 border-b border-[rgba(31,27,22,0.08)] pb-3">
                      <p className="font-mono text-xs text-[#0f6b4b]">
                        Editando perfil · {user.name}
                      </p>
                      <button
                        type="button"
                        onClick={cancelEdit}
                        aria-label="Cancelar edição"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#5e554a] hover:bg-[#efe9df]"
                      >
                        <X className="h-4 w-4" strokeWidth={1.5} />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor={`edit-name-${user.id}`}
                          className="block text-xs font-medium text-[#1f1b16]"
                        >
                          Nome *
                        </label>
                        <input
                          id={`edit-name-${user.id}`}
                          type="text"
                          required
                          maxLength={80}
                          value={draft.name}
                          onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                          className="field-input mt-1"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor={`edit-org-${user.id}`}
                          className="block text-xs font-medium text-[#1f1b16]"
                        >
                          Instituição / Empresa
                        </label>
                        <input
                          id={`edit-org-${user.id}`}
                          type="text"
                          maxLength={80}
                          value={draft.organization}
                          onChange={(e) => setDraft({ ...draft, organization: e.target.value })}
                          className="field-input mt-1"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label
                          htmlFor={`edit-contact-${user.id}`}
                          className="block text-xs font-medium text-[#1f1b16]"
                        >
                          WhatsApp com DDD ou LinkedIn *
                        </label>
                        <input
                          id={`edit-contact-${user.id}`}
                          type="text"
                          required
                          maxLength={200}
                          value={draft.contact_info}
                          onChange={(e) => setDraft({ ...draft, contact_info: e.target.value })}
                          className="field-input mt-1"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-3">
                      <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[rgba(31,27,22,0.14)] bg-[#f7f4ee] px-3 py-2 text-xs font-medium text-[#1f1b16]">
                        <input
                          type="checkbox"
                          checked={draft.open_to_meetup}
                          onChange={(e) =>
                            setDraft({ ...draft, open_to_meetup: e.target.checked })
                          }
                        />
                        <span>Aberto a café / almoço</span>
                      </label>

                      <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[rgba(31,27,22,0.14)] bg-[#f7f4ee] px-3 py-2 text-xs font-medium text-[#1f1b16]">
                        <input
                          type="checkbox"
                          checked={draft.is_demo}
                          onChange={(e) => setDraft({ ...draft, is_demo: e.target.checked })}
                        />
                        <span>Perfil de exemplo (demo)</span>
                      </label>
                    </div>

                    <div>
                      <p className="mb-1.5 text-xs font-medium text-[#1f1b16]">O que busca</p>
                      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                        {SEEKING_OPTIONS.map((opt) => {
                          const selected = draft.seeking_tags.includes(opt.id);
                          return (
                            <label
                              key={opt.id}
                              className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs font-medium ${
                                selected
                                  ? 'border-[#0f6b4b] bg-[#0f6b4b] text-white'
                                  : 'border-[rgba(31,27,22,0.14)] bg-[#f7f4ee] text-[#1f1b16]'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={selected}
                                onChange={() => toggleDraftTag('seeking_tags', opt.id)}
                                className="visually-hidden"
                              />
                              <span>{opt.label}</span>
                              {selected ? (
                                <Check className="h-3.5 w-3.5 shrink-0" />
                              ) : (
                                <Plus className="h-3.5 w-3.5 shrink-0 text-[#7b7266]" />
                              )}
                            </label>
                          );
                        })}
                      </div>
                      <input
                        type="text"
                        maxLength={120}
                        value={draft.seeking_note}
                        onChange={(e) => setDraft({ ...draft, seeking_note: e.target.value })}
                        placeholder="Detalhe opcional sobre o que busca"
                        className="field-input mt-2"
                      />
                    </div>

                    <div>
                      <p className="mb-1.5 text-xs font-medium text-[#1f1b16]">
                        O que oferece / Papel
                      </p>
                      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                        {OFFERING_OPTIONS.map((opt) => {
                          const selected = draft.offering_tags.includes(opt.id);
                          return (
                            <label
                              key={opt.id}
                              className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs font-medium ${
                                selected
                                  ? 'border-[#0f6b4b] bg-[#0f6b4b] text-white'
                                  : 'border-[rgba(31,27,22,0.14)] bg-[#f7f4ee] text-[#1f1b16]'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={selected}
                                onChange={() => toggleDraftTag('offering_tags', opt.id)}
                                className="visually-hidden"
                              />
                              <span>{opt.label}</span>
                              {selected ? (
                                <Check className="h-3.5 w-3.5 shrink-0" />
                              ) : (
                                <Plus className="h-3.5 w-3.5 shrink-0 text-[#7b7266]" />
                              )}
                            </label>
                          );
                        })}
                      </div>
                      <input
                        type="text"
                        maxLength={120}
                        value={draft.offering_note}
                        onChange={(e) => setDraft({ ...draft, offering_note: e.target.value })}
                        placeholder="Detalhe opcional sobre o que oferece"
                        className="field-input mt-2"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor={`edit-context-${user.id}`}
                        className="block text-xs font-medium text-[#1f1b16]"
                      >
                        Contexto / Objetivo *
                      </label>
                      <textarea
                        id={`edit-context-${user.id}`}
                        rows={3}
                        required
                        maxLength={280}
                        value={draft.context}
                        onChange={(e) => setDraft({ ...draft, context: e.target.value })}
                        className="field-input mt-1 resize-y"
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={cancelEdit}
                        className="btn-interactive min-h-[40px] rounded-lg px-4 text-xs font-medium text-[#5e554a] hover:bg-[#efe9df]"
                      >
                        Cancelar
                      </button>
                      <button
                        type="submit"
                        disabled={savingId === user.id}
                        className="btn-interactive min-h-[40px] rounded-lg bg-[#0f6b4b] px-4 text-xs font-medium text-white hover:bg-[#0c573d] disabled:opacity-70"
                      >
                        {savingId === user.id ? 'Salvando...' : 'Salvar alterações'}
                      </button>
                    </div>
                  </form>
                ) : (
                  <>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base font-semibold text-[#1f1b16]">{user.name}</h3>
                          <span
                            className={`rounded-md border px-2 py-0.5 font-mono text-[11px] ${
                              user.is_demo
                                ? 'border-[rgba(31,27,22,0.14)] bg-[#f7f4ee] text-[#7b7266]'
                                : 'border-[#0f6b4b]/25 bg-[#e6f2ed] text-[#0f6b4b]'
                            }`}
                          >
                            {user.is_demo ? 'Exemplo' : 'Real'}
                          </span>
                          {user.open_to_meetup ? (
                            <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[#0f6b4b]">
                              <Coffee className="h-3 w-3" strokeWidth={1.5} aria-hidden="true" />
                              <span>Café / Almoço</span>
                            </span>
                          ) : null}
                        </div>

                        <p className="mt-0.5 text-xs text-[#5e554a]">
                          {user.organization || 'Participante independente'} ·{' '}
                          <span className="font-mono">
                            {getContactDisplayLabel(user.contact_info, user.contact_type)}
                          </span>{' '}
                          · <span className="tabular-nums">{formatDateTime(user.created_at)}</span>
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => startEdit(user)}
                          className="btn-interactive inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[rgba(31,27,22,0.14)] bg-[#f7f4ee] px-3 text-xs font-medium text-[#1f1b16] hover:border-[rgba(31,27,22,0.3)]"
                        >
                          <Pencil className="h-3.5 w-3.5 text-[#5e554a]" strokeWidth={1.5} />
                          <span>Editar</span>
                        </button>

                        {isConfirmingDelete ? (
                          <>
                            <button
                              type="button"
                              disabled={deletingId === user.id}
                              onClick={() => void handleDelete(user)}
                              className="btn-interactive inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#c81e1e] px-3 text-xs font-medium text-white hover:bg-[#a81818] disabled:opacity-60"
                            >
                              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                              <span>
                                {deletingId === user.id ? 'Excluindo...' : 'Confirmar exclusão'}
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="btn-interactive min-h-[36px] rounded-lg px-2.5 text-xs font-medium text-[#5e554a] hover:bg-[#efe9df]"
                            >
                              Cancelar
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(user.id)}
                            className="btn-interactive inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[rgba(31,27,22,0.14)] bg-[#fdfbf7] px-3 text-xs font-medium text-[#5e554a] hover:border-[#c81e1e]/40 hover:text-[#c81e1e]"
                          >
                            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                            <span>Excluir</span>
                          </button>
                        )}
                      </div>
                    </div>

                    <p className="mt-2.5 text-sm leading-relaxed text-[#1f1b16]">{user.context}</p>

                    <div className="mt-2.5 grid grid-cols-1 gap-1.5 text-xs text-[#5e554a] sm:grid-cols-2">
                      <p>
                        <span className="font-medium text-[#1f1b16]">Busca:</span>{' '}
                        {user.seeking || '—'}
                      </p>
                      <p>
                        <span className="font-medium text-[#1f1b16]">Oferece:</span>{' '}
                        {user.offering || '—'}
                      </p>
                    </div>
                  </>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
