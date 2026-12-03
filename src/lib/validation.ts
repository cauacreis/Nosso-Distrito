import { z } from 'zod';
import { SEEKING_OPTIONS, OFFERING_OPTIONS } from '@/config/taxonomy';
import { normalizeContact } from '@/lib/contact';

const VALID_SEEKING = new Set(SEEKING_OPTIONS.map((o) => o.id));
const VALID_OFFERING = new Set(OFFERING_OPTIONS.map((o) => o.id));

function sanitizeTextInput(value: string): string {
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
}

export const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const ProfileInputSchema = z.object({
  name: z
    .string()
    .transform(sanitizeTextInput)
    .pipe(
      z
        .string()
        .min(2, 'Informe seu nome (mínimo 2 caracteres)')
        .max(80, 'Nome muito longo (máximo 80 caracteres)')
    ),
  organization: z
    .string()
    .transform(sanitizeTextInput)
    .pipe(z.string().max(80, 'Instituição ou empresa muito longa (máximo 80 caracteres)'))
    .optional()
    .default(''),
  contact_info: z
    .string()
    .transform(sanitizeTextInput)
    .pipe(
      z
        .string()
        .min(4, 'Informe seu WhatsApp com DDD ou link do LinkedIn')
        .max(200, 'Contato muito longo')
    ),
  seeking_tags: z
    .array(z.string().trim())
    .max(8)
    .default([])
    .transform((tags) => Array.from(new Set(tags.filter((t) => VALID_SEEKING.has(t))))),
  seeking_note: z
    .string()
    .transform(sanitizeTextInput)
    .pipe(z.string().max(120, 'Detalhe do que busca deve ter no máximo 120 caracteres'))
    .optional()
    .default(''),
  offering_tags: z
    .array(z.string().trim())
    .max(8)
    .default([])
    .transform((tags) => Array.from(new Set(tags.filter((t) => VALID_OFFERING.has(t))))),
  offering_note: z
    .string()
    .transform(sanitizeTextInput)
    .pipe(z.string().max(120, 'Detalhe do que oferece deve ter no máximo 120 caracteres'))
    .optional()
    .default(''),
  context: z
    .string()
    .transform(sanitizeTextInput)
    .pipe(
      z
        .string()
        .min(10, 'Conte rapidamente seu contexto ou objetivo (mínimo 10 caracteres)')
        .max(280, 'Contexto deve ter no máximo 280 caracteres')
    ),
  open_to_meetup: z.boolean().optional().default(true),
});

export function buildComposedField(tags: string[], note: string): string {
  const cleanNote = note.trim();
  if (tags.length > 0 && cleanNote) {
    return `${tags.join(', ')} — ${cleanNote}`;
  }
  if (tags.length > 0) {
    return tags.join(', ');
  }
  return cleanNote;
}

export function validateProfilePayload(body: unknown) {
  const parsed = ProfileInputSchema.safeParse(body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return { ok: false as const, error: firstIssue?.message || 'Dados inválidos no formulário' };
  }

  const data = parsed.data;
  if (data.seeking_tags.length === 0 && !data.seeking_note) {
    return {
      ok: false as const,
      error: 'Selecione ao menos uma opção ou descreva o que você busca hoje',
    };
  }
  if (data.offering_tags.length === 0 && !data.offering_note) {
    return {
      ok: false as const,
      error: 'Selecione ao menos um papel ou descreva o que você oferece hoje',
    };
  }

  const contact = normalizeContact(data.contact_info);
  if (!contact.ok) {
    return { ok: false as const, error: contact.error };
  }

  return {
    ok: true as const,
    data: {
      name: data.name,
      organization: data.organization,
      contact_info: contact.normalized,
      contact_type: contact.contactType,
      seeking_tags: data.seeking_tags,
      seeking_note: data.seeking_note,
      seeking: buildComposedField(data.seeking_tags, data.seeking_note),
      offering_tags: data.offering_tags,
      offering_note: data.offering_note,
      offering: buildComposedField(data.offering_tags, data.offering_note),
      context: data.context,
      open_to_meetup: data.open_to_meetup,
    },
  };
}

export function validateAdminProfilePayload(body: unknown) {
  const base = validateProfilePayload(body);
  if (!base.ok) {
    return base;
  }

  let isDemo: boolean | undefined;
  if (body && typeof body === 'object' && 'is_demo' in body) {
    const rawFlag = (body as { is_demo?: unknown }).is_demo;
    if (typeof rawFlag !== 'boolean') {
      return { ok: false as const, error: 'Valor inválido para tipo de perfil' };
    }
    isDemo = rawFlag;
  }

  return {
    ok: true as const,
    data: {
      ...base.data,
      ...(isDemo !== undefined ? { is_demo: isDemo } : {}),
    },
  };
}

export const ConnectionInputSchema = z.object({
  from_user_id: z.string().regex(UUID_REGEX, 'Usuário de origem inválido'),
  to_user_id: z.string().regex(UUID_REGEX, 'Usuário de destino inválido'),
  category: z.enum(['direct_matches', 'facilitators', 'synergies']),
  status: z.enum(['initiated', 'useful', 'pending']),
  is_useful: z.boolean().default(false),
  feedback_comment: z
    .string()
    .transform(sanitizeTextInput)
    .pipe(z.string().max(400, 'Comentário deve ter no máximo 400 caracteres'))
    .optional()
    .nullable(),
});
