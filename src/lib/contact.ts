import type { ContactType, PublicUserCard } from '@/lib/types';

export interface NormalizedContact {
  ok: true;
  normalized: string;
  contactType: ContactType;
  displayValue: string;
}

export interface InvalidContact {
  ok: false;
  error: string;
}

const UNSAFE_SCHEME_RE = /^(javascript|data|vbscript|file):/i;
const URL_HINT_RE = /^(https?:\/\/|www\.|linkedin\.com\/|br\.linkedin\.com\/|in\/)/i;

/**
 * Formats Brazilian phone digits for human display without mutating stored value.
 */
export function formatBrazilianPhone(digits: string): string {
  const local = digits.startsWith('55') && digits.length >= 12 ? digits.slice(2) : digits;
  if (local.length === 11) {
    return `(${local.slice(0, 2)}) ${local.slice(2, 7)}-${local.slice(7)}`;
  }
  if (local.length === 10) {
    return `(${local.slice(0, 2)}) ${local.slice(2, 6)}-${local.slice(6)}`;
  }
  return `+${digits}`;
}

/**
 * Normalizes and validates either a WhatsApp phone number or a LinkedIn/public profile URL.
 */
export function normalizeContact(rawInput: string): NormalizedContact | InvalidContact {
  const trimmed = rawInput.trim();

  if (!trimmed) {
    return { ok: false, error: 'Informe seu WhatsApp com DDD ou link do LinkedIn' };
  }

  if (UNSAFE_SCHEME_RE.test(trimmed)) {
    return { ok: false, error: 'Formato de contato inválido' };
  }

  const looksLikeUrl =
    URL_HINT_RE.test(trimmed) ||
    trimmed.includes('linkedin.com') ||
    (/[a-zA-Z]{2,}\.[a-zA-Z]{2,}/.test(trimmed) && !/^\+?[\d\s().-]+$/.test(trimmed));

  if (looksLikeUrl) {
    let candidate = trimmed;
    if (/^in\//i.test(candidate)) {
      candidate = `https://www.linkedin.com/${candidate}`;
    } else if (!/^https?:\/\//i.test(candidate)) {
      candidate = `https://${candidate}`;
    }

    try {
      const parsed = new URL(candidate);
      if (parsed.protocol !== 'https:') {
        return { ok: false, error: 'Use um link HTTPS do LinkedIn ou número de WhatsApp' };
      }
      const hostname = parsed.hostname.toLowerCase();
      const isLinkedIn = hostname === 'linkedin.com' || hostname.endsWith('.linkedin.com');
      if (!isLinkedIn) {
        return {
          ok: false,
          error: 'Informe seu WhatsApp com DDD ou um link válido do LinkedIn (linkedin.com)',
        };
      }
      const normalized = parsed.toString();
      return {
        ok: true,
        normalized,
        contactType: 'linkedin',
        displayValue: `linkedin.com${parsed.pathname === '/' ? '' : parsed.pathname}`,
      };
    } catch {
      return { ok: false, error: 'Link inválido — informe um WhatsApp com DDD ou URL do LinkedIn' };
    }
  }

  let digits = trimmed.replace(/\D/g, '');
  if (digits.startsWith('0') && (digits.length === 11 || digits.length === 12)) {
    digits = digits.slice(1);
  }

  if (digits.length === 10 || digits.length === 11) {
    digits = `55${digits}`;
  }

  if (digits.length < 12 || digits.length > 15) {
    return {
      ok: false,
      error: 'Digite um WhatsApp com DDD (ex: 62 99999-9999) ou seu link do LinkedIn',
    };
  }

  return {
    ok: true,
    normalized: digits,
    contactType: 'whatsapp',
    displayValue: formatBrazilianPhone(digits),
  };
}

function firstName(fullName: string): string {
  const clean = fullName.trim().split(/\s+/)[0] || 'tudo bem';
  return clean;
}

/**
 * Builds an outbound WhatsApp or LinkedIn action URL, returning null for demo profiles
 * so attendees never accidentally message placeholder phone numbers.
 */
export function buildContactHref(
  target: Pick<PublicUserCard, 'name' | 'contact_info' | 'contact_type' | 'open_to_meetup' | 'is_demo'>,
  currentUserName: string
): string | null {
  if (target.is_demo) {
    return null;
  }

  if (target.contact_type === 'whatsapp') {
    const digits = target.contact_info.replace(/\D/g, '');
    if (digits.length < 10) return null;
    const targetFirst = firstName(target.name);
    const senderFirst = firstName(currentUserName);
    const message = target.open_to_meetup
      ? `Oi ${targetFirst}, sou ${senderFirst}! Vi nossa conexão no Nosso Distrito aqui no Hub Goiás — topa tomar um café ou almoçar hoje para conversarmos?`
      : `Oi ${targetFirst}, sou ${senderFirst}! Te encontrei no Nosso Distrito aqui no evento do Hub Goiás e gostaria de trocar uma ideia.`;
    return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
  }

  try {
    const url = new URL(target.contact_info);
    const hostname = url.hostname.toLowerCase();
    const isLinkedIn = hostname === 'linkedin.com' || hostname.endsWith('.linkedin.com');
    if (url.protocol === 'https:' && isLinkedIn) {
      return url.toString();
    }
  } catch {
    return null;
  }

  return null;
}

export function getContactDisplayLabel(
  contactInfo: string,
  contactType: ContactType
): string {
  if (contactType === 'whatsapp') {
    return formatBrazilianPhone(contactInfo.replace(/\D/g, ''));
  }
  try {
    const u = new URL(contactInfo);
    return contactType === 'linkedin'
      ? `LinkedIn (${u.pathname.replace(/^\/in\//, '').replace(/\/$/, '') || 'perfil'})`
      : u.hostname;
  } catch {
    return contactInfo;
  }
}
