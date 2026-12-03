'use client';

import { Check } from 'lucide-react';
import { normalizeContact } from '@/lib/contact';

interface ContactFieldHintProps {
  value: string;
  hintId?: string;
}

export function ContactFieldHint({ value, hintId }: ContactFieldHintProps) {
  const trimmed = value.trim();
  const parsed = trimmed.length >= 4 ? normalizeContact(trimmed) : null;

  return (
    <div id={hintId} className="mt-1.5 space-y-1 text-xs text-[#7b7266]">
      <p>
        <strong className="font-medium text-[#5e554a]">WhatsApp:</strong> digite apenas DDD + número
        (ex: <span className="font-mono text-[#1f1b16]">62 99999-9999</span>, não precisa pôr +55)
      </p>
      <p>
        <strong className="font-medium text-[#5e554a]">LinkedIn:</strong> cole seu link ou{' '}
        <span className="font-mono text-[#1f1b16]">linkedin.com/in/seu-perfil</span>
      </p>
      {parsed?.ok ? (
        <p className="inline-flex items-center gap-1 pt-0.5 font-mono text-[11px] text-[#0f6b4b]">
          <Check className="h-3 w-3 shrink-0" strokeWidth={2} aria-hidden="true" />
          <span>
            Reconhecido como {parsed.contactType === 'whatsapp' ? 'WhatsApp' : 'LinkedIn'}:{' '}
            {parsed.displayValue}
          </span>
        </p>
      ) : null}
    </div>
  );
}
