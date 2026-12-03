'use client';

import { useState } from 'react';
import {
  Check,
  Coffee,
  ExternalLink,
  MessageCircle,
  PencilLine,
} from 'lucide-react';
import type { MatchCategoryKey } from '@/config/taxonomy';
import { buildContactHref } from '@/lib/contact';
import type { ConnectionStatus, ConnectionSummary, PublicUserCard } from '@/lib/types';

export interface MatchCardItem {
  user_id: string;
  reason?: string;
  user: PublicUserCard;
  existing_connection: ConnectionSummary | null;
}

interface MatchCardProps {
  item: MatchCardItem;
  category: MatchCategoryKey;
  currentUserId: string;
  currentUserName: string;
  onConnectionSaved: (toUserId: string, connection: ConnectionSummary) => void;
}

export function MatchCard({
  item,
  category,
  currentUserId,
  currentUserName,
  onConnectionSaved,
}: MatchCardProps) {
  const { user, reason, existing_connection } = item;

  const [formOpen, setFormOpen] = useState(false);
  const [feedbackChoice, setFeedbackChoice] = useState<'useful' | 'pending'>(
    existing_connection?.status === 'pending' ? 'pending' : 'useful'
  );
  const [comment, setComment] = useState(existing_connection?.feedback_comment ?? '');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const contactHref = buildContactHref(user, currentUserName);
  const hasRegisteredFeedback =
    existing_connection?.status === 'useful' || existing_connection?.status === 'pending';
  const hasInitiated = Boolean(existing_connection);

  async function persistConnection(
    status: ConnectionStatus,
    isUseful: boolean,
    feedbackComment: string | null
  ) {
    const res = await fetch('/api/connections', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: status === 'initiated',
      body: JSON.stringify({
        from_user_id: currentUserId,
        to_user_id: user.id,
        category,
        status,
        is_useful: isUseful,
        feedback_comment: feedbackComment,
      }),
    });

    if (!res.ok) {
      const errData = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(errData.error || 'Erro ao registrar conexão');
    }

    const data = (await res.json()) as { connection: ConnectionSummary };
    onConnectionSaved(user.id, data.connection);
    return data.connection;
  }

  function handleInitiateClick() {
    void persistConnection('initiated', false, existing_connection?.feedback_comment ?? null).catch(
      () => undefined
    );
  }

  async function handleSaveFeedback(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaveError(null);
    setSaving(true);

    try {
      await persistConnection(
        feedbackChoice,
        feedbackChoice === 'useful',
        comment.trim() || null
      );
      setFormOpen(false);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Não foi possível salvar agora');
    } finally {
      setSaving(false);
    }
  }

  const secondaryButtonLabel = hasRegisteredFeedback
    ? existing_connection?.status === 'useful'
      ? 'Conexão registrada'
      : 'Acompanhamento salvo'
    : 'Registrar conexão';

  return (
    <article className="rounded-2xl border border-[rgba(31,27,22,0.12)] bg-[#fdfbf7] p-5">
      {/* Header row: Name, Org, Meetup / Demo status */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-[17px] font-semibold leading-snug text-[#1f1b16]">
            {user.name}
          </h3>
          {user.organization ? (
            <p className="mt-0.5 text-sm text-[#5e554a]">{user.organization}</p>
          ) : null}
        </div>

        {user.is_demo ? (
          <span className="rounded-md border border-[rgba(31,27,22,0.12)] bg-[#f7f4ee] px-2.5 py-1 font-mono text-xs text-[#7b7266]">
            Exemplo
          </span>
        ) : user.open_to_meetup ? (
          <span className="inline-flex items-center gap-1.5 rounded-md border border-[#0f6b4b]/20 bg-[#e6f2ed] px-2.5 py-1 font-mono text-xs text-[#0f6b4b]">
            <Coffee className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
            <span>Café / Almoço</span>
          </span>
        ) : null}
      </div>

      {/* Reason or seeking summary callout */}
      {reason || user.seeking_tags.length > 0 ? (
        <div className="mt-3.5 border-l-[3px] border-[#0f6b4b] pl-3">
          <p className="text-[14.5px] font-medium leading-relaxed text-[#1f1b16]">
            {reason || `Busca hoje: ${user.seeking_tags.join(', ')}`}
          </p>
        </div>
      ) : null}

      {/* Role tags + 2-line context */}
      {user.offering_tags.length > 0 ? (
        <div className="mt-3.5 flex flex-wrap gap-1.5">
          {user.offering_tags.slice(0, 3).map((tag) => (
            <span
              key={tag}
              className="rounded-md border border-[rgba(31,27,22,0.10)] bg-[#f7f4ee] px-2 py-0.5 text-xs text-[#5e554a]"
            >
              {tag}
            </span>
          ))}
        </div>
      ) : null}

      <p className="mt-2.5 text-sm leading-relaxed text-[#5e554a]">{user.context}</p>

      {/* Saved comment preview if present */}
      {existing_connection?.feedback_comment && !formOpen ? (
        <p className="mt-3 rounded-lg bg-[#efe9df]/70 px-3 py-2 text-xs text-[#5e554a]">
          Sua nota: &ldquo;{existing_connection.feedback_comment}&rdquo;
        </p>
      ) : null}

      {/* Actions */}
      <div className="mt-4 flex flex-col gap-2.5 sm:flex-row">
        {contactHref ? (
          <a
            href={contactHref}
            target="_blank"
            rel="noopener noreferrer"
            onClick={handleInitiateClick}
            className="btn-interactive inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#0f6b4b] px-4 py-3 text-sm font-medium text-white hover:bg-[#0c573d]"
          >
            {user.contact_type === 'whatsapp' ? (
              <MessageCircle className="h-4 w-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
            ) : (
              <ExternalLink className="h-4 w-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
            )}
            <span>
              {hasInitiated ? 'Abrir conversa novamente' : 'Iniciar conversa'}
            </span>
          </a>
        ) : (
          <div className="inline-flex min-h-[48px] flex-1 items-center justify-center rounded-xl border border-[rgba(31,27,22,0.12)] bg-[#f7f4ee] px-4 py-3 text-center text-xs font-medium text-[#7b7266]">
            Perfil de demonstração — contato desativado
          </div>
        )}

        <button
          type="button"
          aria-expanded={formOpen}
          onClick={() => setFormOpen((prev) => !prev)}
          className={`btn-interactive inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm font-medium ${
            hasRegisteredFeedback
              ? 'border-[#0f6b4b]/35 bg-[#e6f2ed] text-[#0f6b4b] hover:bg-[#d8ebe4]'
              : 'border-[rgba(31,27,22,0.18)] bg-[#fdfbf7] text-[#1f1b16] hover:border-[rgba(31,27,22,0.34)] hover:bg-[#f7f4ee]'
          }`}
        >
          {hasRegisteredFeedback ? (
            <Check className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <PencilLine className="h-4 w-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
          )}
          <span>{secondaryButtonLabel}</span>
        </button>
      </div>

      {/* Inline feedback form */}
      {formOpen ? (
        <form
          onSubmit={handleSaveFeedback}
          className="mt-4 space-y-3 rounded-xl border border-[rgba(31,27,22,0.12)] bg-[#f7f4ee] p-4"
        >
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-[#1f1b16]">
              A conversa foi proveitosa?
            </legend>
            <div className="grid grid-cols-2 gap-2">
              <label
                className={`option-chip-wrap btn-interactive flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-lg border px-3 text-sm font-medium ${
                  feedbackChoice === 'useful'
                    ? 'border-[#0f6b4b] bg-[#0f6b4b] text-white'
                    : 'border-[rgba(31,27,22,0.16)] bg-[#fdfbf7] text-[#5e554a]'
                }`}
              >
                <input
                  type="radio"
                  name={`useful-${user.id}`}
                  value="useful"
                  checked={feedbackChoice === 'useful'}
                  onChange={() => setFeedbackChoice('useful')}
                  className="visually-hidden"
                />
                <span>Sim, ajudou</span>
              </label>

              <label
                className={`option-chip-wrap btn-interactive flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-lg border px-3 text-sm font-medium ${
                  feedbackChoice === 'pending'
                    ? 'border-[#1f1b16] bg-[#1f1b16] text-white'
                    : 'border-[rgba(31,27,22,0.16)] bg-[#fdfbf7] text-[#5e554a]'
                }`}
              >
                <input
                  type="radio"
                  name={`useful-${user.id}`}
                  value="pending"
                  checked={feedbackChoice === 'pending'}
                  onChange={() => setFeedbackChoice('pending')}
                  className="visually-hidden"
                />
                <span>Ainda vamos falar</span>
              </label>
            </div>
          </fieldset>

          <div>
            <label
              htmlFor={`comment-${user.id}`}
              className="block text-xs font-medium text-[#5e554a]"
            >
              Como essa conexão te ajudou (opcional)
            </label>
            <input
              id={`comment-${user.id}`}
              type="text"
              maxLength={400}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Ex: Marcamos café para testar um piloto"
              className="field-input mt-1"
            />
          </div>

          {saveError ? (
            <p className="text-xs font-medium text-[#c81e1e]">{saveError}</p>
          ) : null}

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="btn-interactive min-h-[44px] rounded-lg px-4 text-sm font-medium text-[#5e554a] hover:bg-[#efe9df]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="btn-interactive min-h-[44px] rounded-lg bg-[#0f6b4b] px-5 text-sm font-medium text-white hover:bg-[#0c573d] disabled:opacity-70"
            >
              {saving ? 'Salvando...' : 'Salvar'}
            </button>
          </div>
        </form>
      ) : null}
    </article>
  );
}
