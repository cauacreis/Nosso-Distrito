'use client';

import { useState } from 'react';
import { Coffee, ExternalLink, MessageCircle } from 'lucide-react';
import { fetchWithTimeout } from '@/lib/fetch-with-timeout';
import type { ContactType, DirectoryUserCard } from '@/lib/types';

interface DirectoryCardProps {
  user: DirectoryUserCard;
  currentUserId: string;
}

interface UnlockedContact {
  contact_href: string;
  contact_type: ContactType;
  contact_label: string;
}

export function DirectoryCard({ user, currentUserId }: DirectoryCardProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unlocked, setUnlocked] = useState<UnlockedContact | null>(null);

  async function handleUnlockContact() {
    setLoading(true);
    setError(null);

    try {
      const res = await fetchWithTimeout(
        '/api/directory/contact',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            userId: currentUserId,
            targetUserId: user.id,
          }),
        },
        10_000
      );

      const payload = (await res.json().catch(() => ({}))) as Partial<UnlockedContact> & {
        error?: string;
      };

      if (!res.ok || !payload.contact_href || !payload.contact_type || !payload.contact_label) {
        setError(payload.error || 'Não foi possível carregar o contato agora.');
        return;
      }

      setUnlocked({
        contact_href: payload.contact_href,
        contact_type: payload.contact_type,
        contact_label: payload.contact_label,
      });
    } catch {
      setError('Falha de conexão ao buscar contato.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <article className="rounded-2xl border border-[rgba(31,27,22,0.12)] bg-[#fdfbf7] p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-[17px] font-semibold leading-snug text-[#1f1b16]">{user.name}</h3>
          {user.organization ? (
            <p className="mt-0.5 text-sm text-[#5e554a]">{user.organization}</p>
          ) : null}
        </div>

        {user.open_to_meetup ? (
          <span className="inline-flex items-center gap-1.5 rounded-md border border-[#0f6b4b]/20 bg-[#e6f2ed] px-2.5 py-1 font-mono text-xs text-[#0f6b4b]">
            <Coffee className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
            <span>Café / Almoço</span>
          </span>
        ) : null}
      </div>

      {user.seeking_tags.length > 0 ? (
        <div className="mt-3.5 border-l-[3px] border-[#0f6b4b] pl-3">
          <p className="text-[14.5px] font-medium leading-relaxed text-[#1f1b16]">
            Busca hoje: {user.seeking_tags.join(', ')}
          </p>
        </div>
      ) : null}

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

      {error ? (
        <p role="alert" className="mt-3 text-xs font-medium text-[#c81e1e]">
          {error}
        </p>
      ) : null}

      <div className="mt-4">
        {unlocked ? (
          <a
            href={unlocked.contact_href}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-interactive inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#0f6b4b] px-4 py-3 text-sm font-medium text-white hover:bg-[#0c573d]"
          >
            {unlocked.contact_type === 'whatsapp' ? (
              <MessageCircle className="h-4 w-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
            ) : (
              <ExternalLink className="h-4 w-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
            )}
            <span>Iniciar conversa · {unlocked.contact_label}</span>
          </a>
        ) : (
          <button
            type="button"
            disabled={loading}
            onClick={() => void handleUnlockContact()}
            className="btn-interactive inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-[#0f6b4b]/35 bg-[#e6f2ed] px-4 py-3 text-sm font-medium text-[#0f6b4b] hover:bg-[#d8ebe4] disabled:opacity-70"
          >
            <MessageCircle className="h-4 w-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
            <span>{loading ? 'Carregando contato...' : 'Ver contato para conversar'}</span>
          </button>
        )}
      </div>
    </article>
  );
}
