'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowRight, Check, Coffee, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { OFFERING_OPTIONS, SEEKING_OPTIONS } from '@/config/taxonomy';
import { BrandHeader } from '@/components/BrandHeader';
import { fetchWithTimeout } from '@/lib/fetch-with-timeout';
import type { UserProfile } from '@/lib/types';

export const STORAGE_USER_KEY = 'nosso_distrito_user_id';

interface FieldErrors {
  name?: string;
  contact_info?: string;
  seeking?: string;
  offering?: string;
  context?: string;
}

export function ProfileForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const isEditMode = searchParams.get('edit') === '1';

  const [checkingSession, setCheckingSession] = useState(true);
  const [editingUserId, setEditingUserId] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [organization, setOrganization] = useState('');
  const [contactInfo, setContactInfo] = useState('');
  const [openToMeetup, setOpenToMeetup] = useState(true);
  const [seekingTags, setSeekingTags] = useState<string[]>([]);
  const [seekingNote, setSeekingNote] = useState('');
  const [offeringTags, setOfferingTags] = useState<string[]>([]);
  const [offeringNote, setOfferingNote] = useState('');
  const [context, setContext] = useState('');

  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [savedRedirectPending, setSavedRedirectPending] = useState(false);
  const [confirmDeleteProfile, setConfirmDeleteProfile] = useState(false);
  const [isDeletingProfile, setIsDeletingProfile] = useState(false);

  const nameRef = useRef<HTMLInputElement>(null);
  const contactRef = useRef<HTMLInputElement>(null);
  const seekingGroupRef = useRef<HTMLFieldSetElement>(null);
  const offeringGroupRef = useRef<HTMLFieldSetElement>(null);
  const contextRef = useRef<HTMLTextAreaElement>(null);
  const navTimerRef = useRef<number | null>(null);
  const submittedRef = useRef(false);

  useEffect(() => {
    return () => {
      if (navTimerRef.current !== null) {
        window.clearTimeout(navTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (submittedRef.current) return;
    let cancelled = false;

    async function checkSavedProfile() {
      const savedId = window.localStorage.getItem(STORAGE_USER_KEY);
      if (!savedId) {
        if (!cancelled) setCheckingSession(false);
        return;
      }

      try {
        const res = await fetchWithTimeout(
          `/api/users/${encodeURIComponent(savedId)}`,
          { cache: 'no-store' },
          8_000
        );

        if (!res.ok) {
          window.localStorage.removeItem(STORAGE_USER_KEY);
          if (!cancelled) setCheckingSession(false);
          return;
        }

        const payload = (await res.json()) as { user: UserProfile };
        if (!isEditMode) {
          router.replace('/matches');
          return;
        }

        if (!cancelled && payload.user) {
          const u = payload.user;
          setEditingUserId(u.id);
          setName(u.name);
          setOrganization(u.organization || '');
          setContactInfo(u.contact_info);
          setOpenToMeetup(u.open_to_meetup);
          setSeekingTags(u.seeking_tags || []);
          setSeekingNote(u.seeking_note || '');
          setOfferingTags(u.offering_tags || []);
          setOfferingNote(u.offering_note || '');
          setContext(u.context || '');
          setCheckingSession(false);
        }
      } catch {
        if (!cancelled) setCheckingSession(false);
      }
    }

    checkSavedProfile();
    return () => {
      cancelled = true;
    };
  }, [isEditMode, router]);

  function toggleTag(value: string, list: string[], setter: (next: string[]) => void, key: keyof FieldErrors) {
    const exists = list.includes(value);
    const next = exists ? list.filter((item) => item !== value) : [...list, value];
    setter(next);
    if (next.length > 0 && fieldErrors[key]) {
      setFieldErrors((prev) => ({ ...prev, [key]: undefined }));
    }
  }

  function validateField(field: keyof FieldErrors, override?: Partial<{
    name: string;
    contactInfo: string;
    seekingTags: string[];
    seekingNote: string;
    offeringTags: string[];
    offeringNote: string;
    context: string;
  }>): string | undefined {
    const valName = (override?.name ?? name).trim();
    const valContact = (override?.contactInfo ?? contactInfo).trim();
    const valSeekingTags = override?.seekingTags ?? seekingTags;
    const valSeekingNote = (override?.seekingNote ?? seekingNote).trim();
    const valOfferingTags = override?.offeringTags ?? offeringTags;
    const valOfferingNote = (override?.offeringNote ?? offeringNote).trim();
    const valContext = (override?.context ?? context).trim();

    switch (field) {
      case 'name':
        if (valName.length < 2) return 'Informe seu nome completo ou primeiro nome';
        return undefined;
      case 'contact_info': {
        if (valContact.length < 4) return 'Informe seu WhatsApp com DDD ou link do LinkedIn';
        const looksUrl =
          valContact.includes('linkedin.com') ||
          /^https?:\/\//i.test(valContact) ||
          /[a-zA-Z]{2,}\.[a-zA-Z]{2,}/.test(valContact);
        if (!looksUrl) {
          const digits = valContact.replace(/\D/g, '');
          if (digits.length < 10) {
            return 'Digite WhatsApp com DDD (ex: 62 99999-9999) ou seu LinkedIn';
          }
        }
        return undefined;
      }
      case 'seeking':
        if (valSeekingTags.length === 0 && !valSeekingNote) {
          return 'Escolha ao menos um item ou descreva o que busca hoje';
        }
        return undefined;
      case 'offering':
        if (valOfferingTags.length === 0 && !valOfferingNote) {
          return 'Escolha ao menos um papel ou descreva o que oferece';
        }
        return undefined;
      case 'context':
        if (valContext.length < 10) return 'Escreva ao menos uma frase curta sobre seu objetivo';
        return undefined;
      default:
        return undefined;
    }
  }

  function handleBlur(field: keyof FieldErrors) {
    setTouched((prev) => ({ ...prev, [field]: true }));
    const err = validateField(field);
    setFieldErrors((prev) => ({ ...prev, [field]: err }));
  }

  function clearLocalFormState() {
    submittedRef.current = false;
    window.localStorage.removeItem(STORAGE_USER_KEY);
    setEditingUserId(null);
    setName('');
    setOrganization('');
    setContactInfo('');
    setOpenToMeetup(true);
    setSeekingTags([]);
    setSeekingNote('');
    setOfferingTags([]);
    setOfferingNote('');
    setContext('');
    setFieldErrors({});
    setTouched({});
    setSubmitError(null);
    setConfirmDeleteProfile(false);
    setSavedRedirectPending(false);
  }

  function handleResetDeviceProfile() {
    clearLocalFormState();
    void fetchWithTimeout('/api/users/session', { method: 'DELETE' }, 5_000).catch(
      () => undefined
    );
    router.replace('/');
  }

  async function handleDeleteOwnProfile() {
    if (!editingUserId) return;
    setIsDeletingProfile(true);
    setSubmitError(null);

    try {
      const res = await fetchWithTimeout(
        `/api/users/${encodeURIComponent(editingUserId)}`,
        { method: 'DELETE' },
        10_000
      );

      if (res.ok || res.status === 404 || res.status === 401 || res.status === 403) {
        clearLocalFormState();
        router.replace('/');
        return;
      }

      const payload = (await res.json().catch(() => ({}))) as { error?: string };
      setSubmitError(payload.error || 'Não foi possível excluir seu perfil. Tente novamente.');
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setSubmitError('O servidor demorou para responder ao excluir o perfil. Tente novamente.');
      } else {
        setSubmitError('Falha de conexão ao excluir seu perfil.');
      }
    } finally {
      setIsDeletingProfile(false);
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitError(null);
    setSavedRedirectPending(false);

    const nextErrors: FieldErrors = {
      name: validateField('name'),
      contact_info: validateField('contact_info'),
      seeking: validateField('seeking'),
      offering: validateField('offering'),
      context: validateField('context'),
    };

    setTouched({
      name: true,
      contact_info: true,
      seeking: true,
      offering: true,
      context: true,
    });
    setFieldErrors(nextErrors);

    if (nextErrors.name) {
      nameRef.current?.focus();
      return;
    }
    if (nextErrors.contact_info) {
      contactRef.current?.focus();
      return;
    }
    if (nextErrors.seeking) {
      seekingGroupRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (nextErrors.offering) {
      offeringGroupRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (nextErrors.context) {
      contextRef.current?.focus();
      return;
    }

    setIsSubmitting(true);

    try {
      const endpoint = editingUserId
        ? `/api/users/${encodeURIComponent(editingUserId)}`
        : '/api/users';
      const method = editingUserId ? 'PATCH' : 'POST';

      const res = await fetchWithTimeout(
        endpoint,
        {
          method,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: name.trim(),
            organization: organization.trim(),
            contact_info: contactInfo.trim(),
            seeking_tags: seekingTags,
            seeking_note: seekingNote.trim(),
            offering_tags: offeringTags,
            offering_note: offeringNote.trim(),
            context: context.trim(),
            open_to_meetup: openToMeetup,
          }),
        },
        10_000
      );

      const payload = (await res.json().catch(() => ({}))) as {
        user?: UserProfile;
        error?: string;
      };

      if (!res.ok || !payload.user) {
        if (res.status === 401 || res.status === 403) {
          window.localStorage.removeItem(STORAGE_USER_KEY);
          setEditingUserId(null);
        }
        setSubmitError(payload.error || 'Não foi possível salvar seu cadastro. Confira os campos.');
        setIsSubmitting(false);
        return;
      }

      submittedRef.current = true;
      window.localStorage.setItem(STORAGE_USER_KEY, payload.user.id);
      router.push('/matches');

      // If ProfileForm is still mounted after 1.2s (even if URL already changed mid-transition),
      // unlock UI and fall back to direct navigation so the button never spins forever.
      if (navTimerRef.current !== null) {
        window.clearTimeout(navTimerRef.current);
      }
      navTimerRef.current = window.setTimeout(() => {
        setSavedRedirectPending(true);
        setIsSubmitting(false);
        window.location.assign(new URL('/matches', window.location.origin).toString());
      }, 1200);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setSubmitError('O servidor demorou para responder. Tente novamente em instantes.');
      } else {
        setSubmitError('Falha de conexão. Verifique a internet e tente novamente.');
      }
      setIsSubmitting(false);
    }
  }

  if (checkingSession) {
    return (
      <div className="min-h-screen flex flex-col bg-[#f7f4ee]">
        <BrandHeader />
        <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center px-4 py-12">
          <div className="rounded-2xl border border-[rgba(31,27,22,0.10)] bg-[#fdfbf7] p-6">
            <p className="font-mono text-xs text-[#7b7266]">Carregando perfil...</p>
            <div className="mt-4 h-6 w-48 rounded bg-[#efe9df]" />
            <div className="mt-3 h-4 w-full rounded bg-[#efe9df]" />
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#f7f4ee]">
      <BrandHeader
        rightSlot={
          editingUserId ? (
            <button
              type="button"
              onClick={handleResetDeviceProfile}
              className="btn-interactive inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[rgba(31,27,22,0.14)] bg-[#fdfbf7] px-3 text-sm font-medium text-[#5e554a] hover:border-[rgba(31,27,22,0.28)] hover:text-[#1f1b16]"
            >
              <RotateCcw className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              <span>Novo cadastro</span>
            </button>
          ) : null
        }
      />

      <main className="mx-auto w-full max-w-xl flex-1 px-4 py-6 sm:px-6 sm:py-10 enter-fade">
        <div className="mb-6 sm:mb-8">
          <p className="font-mono text-xs text-[#0f6b4b]">
            {editingUserId ? 'Atualizar cadastro · TerritórIA' : 'TerritórIA · Hub Goiás'}
          </p>
          <h1 className="mt-2 text-[28px] font-medium leading-[1.15] tracking-[-0.02em] text-[#1f1b16] sm:text-[34px]">
            {editingUserId
              ? 'Ajuste o que você busca e oferece'
              : 'Conexões intencionais em tempo real'}
          </h1>
          <p className="mt-2 text-[15px] leading-relaxed text-[#5e554a]">
            Preencha em menos de um minuto para ver quem no evento complementa seu projeto ou objetivo hoje
          </p>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-6">
          {/* 01 Identificação */}
          <section className="rounded-2xl border border-[rgba(31,27,22,0.12)] bg-[#fdfbf7] p-5 sm:p-6">
            <div className="mb-4 flex items-center gap-2">
              <span className="font-mono text-xs text-[#0f6b4b]">01</span>
              <h2 className="text-base font-semibold text-[#1f1b16]">Quem é você</h2>
            </div>

            <div className="space-y-4">
              <div>
                <label htmlFor="nd-name" className="block text-sm font-medium text-[#1f1b16]">
                  Nome completo <span className="text-[#0f6b4b]" aria-hidden="true">*</span>
                </label>
                <p id="nd-name-hint" className="mt-0.5 text-xs text-[#7b7266]">
                  Como você gostaria de ser chamado na conversa
                </p>
                <input
                  ref={nameRef}
                  id="nd-name"
                  name="name"
                  type="text"
                  required
                  autoComplete="name"
                  enterKeyHint="next"
                  maxLength={80}
                  value={name}
                  onChange={(e) => {
                    const val = e.target.value;
                    setName(val);
                    if (touched.name) {
                      setFieldErrors((prev) => ({
                        ...prev,
                        name: validateField('name', { name: val }),
                      }));
                    }
                  }}
                  onBlur={() => handleBlur('name')}
                  aria-invalid={Boolean(fieldErrors.name)}
                  data-field-invalid={fieldErrors.name ? 'true' : undefined}
                  aria-describedby={
                    fieldErrors.name ? 'nd-name-hint nd-name-error' : 'nd-name-hint'
                  }
                  placeholder="Ex: Ana Paula Ferreira"
                  className="field-input mt-1.5"
                />
                {fieldErrors.name ? (
                  <p id="nd-name-error" className="mt-1.5 text-xs font-medium text-[#c81e1e]">
                    Erro: {fieldErrors.name}
                  </p>
                ) : null}
              </div>

              <div>
                <label htmlFor="nd-org" className="block text-sm font-medium text-[#1f1b16]">
                  Startup, empresa ou instituição
                </label>
                <p id="nd-org-hint" className="mt-0.5 text-xs text-[#7b7266]">
                  Opcional — ajuda outros participantes a situarem seu contexto
                </p>
                <input
                  id="nd-org"
                  name="organization"
                  type="text"
                  autoComplete="organization"
                  enterKeyHint="next"
                  maxLength={80}
                  value={organization}
                  onChange={(e) => setOrganization(e.target.value)}
                  aria-describedby="nd-org-hint"
                  placeholder="Ex: UFG, Hub Goiás, Startup Cerrado"
                  className="field-input mt-1.5"
                />
              </div>
            </div>
          </section>

          {/* 02 Contato no evento */}
          <section className="rounded-2xl border border-[rgba(31,27,22,0.12)] bg-[#fdfbf7] p-5 sm:p-6">
            <div className="mb-4 flex items-center gap-2">
              <span className="font-mono text-xs text-[#0f6b4b]">02</span>
              <h2 className="text-base font-semibold text-[#1f1b16]">Como te chamar hoje</h2>
            </div>

            <div className="space-y-4">
              <div>
                <label htmlFor="nd-contact" className="block text-sm font-medium text-[#1f1b16]">
                  WhatsApp com DDD ou LinkedIn <span className="text-[#0f6b4b]" aria-hidden="true">*</span>
                </label>
                <p id="nd-contact-hint" className="mt-0.5 text-xs text-[#7b7266]">
                  Usado apenas no botão de conversa para os seus matches falarem com você
                </p>
                <input
                  ref={contactRef}
                  id="nd-contact"
                  name="contact_info"
                  type="text"
                  required
                  autoComplete="tel"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  enterKeyHint="next"
                  maxLength={200}
                  value={contactInfo}
                  onChange={(e) => {
                    const val = e.target.value;
                    setContactInfo(val);
                    if (touched.contact_info) {
                      setFieldErrors((prev) => ({
                        ...prev,
                        contact_info: validateField('contact_info', { contactInfo: val }),
                      }));
                    }
                  }}
                  onBlur={() => handleBlur('contact_info')}
                  aria-invalid={Boolean(fieldErrors.contact_info)}
                  data-field-invalid={fieldErrors.contact_info ? 'true' : undefined}
                  aria-describedby={
                    fieldErrors.contact_info
                      ? 'nd-contact-hint nd-contact-error'
                      : 'nd-contact-hint'
                  }
                  placeholder="62 99999-9999 ou linkedin.com/in/voce"
                  className="field-input mt-1.5"
                />
                {fieldErrors.contact_info ? (
                  <p id="nd-contact-error" className="mt-1.5 text-xs font-medium text-[#c81e1e]">
                    Erro: {fieldErrors.contact_info}
                  </p>
                ) : null}
              </div>

              {/* Café / Almoço meetup toggle */}
              <label
                htmlFor="nd-meetup"
                className={`option-chip-wrap btn-interactive flex min-h-[52px] cursor-pointer items-center justify-between gap-3 rounded-xl border px-4 py-3 ${
                  openToMeetup
                    ? 'border-[#0f6b4b] bg-[#e6f2ed] text-[#1f1b16]'
                    : 'border-[rgba(31,27,22,0.14)] bg-[#f7f4ee] text-[#5e554a]'
                }`}
              >
                <input
                  id="nd-meetup"
                  type="checkbox"
                  checked={openToMeetup}
                  onChange={(e) => setOpenToMeetup(e.target.checked)}
                  className="visually-hidden"
                />
                <span className="flex items-center gap-3">
                  <Coffee
                    className={`h-4 w-4 shrink-0 ${openToMeetup ? 'text-[#0f6b4b]' : 'text-[#7b7266]'}`}
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                  <span className="text-sm font-medium leading-snug">
                    Topa tomar um café ou almoçar hoje no Hub Goiás
                  </span>
                </span>
                <span
                  aria-hidden="true"
                  className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border ${
                    openToMeetup
                      ? 'border-[#0f6b4b] bg-[#0f6b4b] text-white'
                      : 'border-[rgba(31,27,22,0.24)] bg-[#fdfbf7] text-[#7b7266]'
                  }`}
                >
                  {openToMeetup ? (
                    <Check className="h-4 w-4" strokeWidth={1.75} />
                  ) : (
                    <Plus className="h-4 w-4" strokeWidth={1.5} />
                  )}
                </span>
              </label>
            </div>
          </section>

          {/* 03 Busca e oferta */}
          <section className="space-y-6 rounded-2xl border border-[rgba(31,27,22,0.12)] bg-[#fdfbf7] p-5 sm:p-6">
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs text-[#0f6b4b]">03</span>
              <h2 className="text-base font-semibold text-[#1f1b16]">Troca no ecossistema</h2>
            </div>

            {/* Seeking */}
            <fieldset ref={seekingGroupRef} className="space-y-3">
              <legend className="text-sm font-medium text-[#1f1b16]">
                O que você busca hoje <span className="text-[#0f6b4b]" aria-hidden="true">*</span>
              </legend>
              <p className="text-xs text-[#7b7266]">Selecione uma ou mais opções</p>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {SEEKING_OPTIONS.map((option) => {
                  const selected = seekingTags.includes(option.id);
                  return (
                    <label
                      key={option.id}
                      className={`option-chip-wrap btn-interactive flex min-h-[48px] cursor-pointer items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-sm font-medium ${
                        selected
                          ? 'border-[#0f6b4b] bg-[#0f6b4b] text-white'
                          : 'border-[rgba(31,27,22,0.16)] bg-[#f7f4ee] text-[#1f1b16] hover:border-[rgba(31,27,22,0.34)]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={selected}
                        onChange={() =>
                          toggleTag(option.id, seekingTags, setSeekingTags, 'seeking')
                        }
                        className="visually-hidden"
                      />
                      <span className="leading-snug">{option.label}</span>
                      {selected ? (
                        <Check className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                      ) : (
                        <Plus
                          className="h-4 w-4 shrink-0 text-[#7b7266]"
                          strokeWidth={1.5}
                          aria-hidden="true"
                        />
                      )}
                    </label>
                  );
                })}
              </div>

              <div>
                <label htmlFor="nd-seeking-note" className="sr-only">
                  Detalhe opcional sobre o que busca
                </label>
                <input
                  id="nd-seeking-note"
                  type="text"
                  maxLength={120}
                  value={seekingNote}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSeekingNote(val);
                    if (fieldErrors.seeking) {
                      setFieldErrors((prev) => ({
                        ...prev,
                        seeking: validateField('seeking', { seekingNote: val }),
                      }));
                    }
                  }}
                  placeholder="Detalhe opcional (ex: dev em visão computacional)"
                  className="field-input"
                />
              </div>

              {fieldErrors.seeking ? (
                <p className="text-xs font-medium text-[#c81e1e]">
                  Erro: {fieldErrors.seeking}
                </p>
              ) : null}
            </fieldset>

            <div className="border-t border-[rgba(31,27,22,0.08)]" />

            {/* Offering */}
            <fieldset ref={offeringGroupRef} className="space-y-3">
              <legend className="text-sm font-medium text-[#1f1b16]">
                O que você oferece / Seu papel <span className="text-[#0f6b4b]" aria-hidden="true">*</span>
              </legend>
              <p className="text-xs text-[#7b7266]">Como você pode somar na conversa</p>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {OFFERING_OPTIONS.map((option) => {
                  const selected = offeringTags.includes(option.id);
                  return (
                    <label
                      key={option.id}
                      className={`option-chip-wrap btn-interactive flex min-h-[48px] cursor-pointer items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-sm font-medium ${
                        selected
                          ? 'border-[#0f6b4b] bg-[#0f6b4b] text-white'
                          : 'border-[rgba(31,27,22,0.16)] bg-[#f7f4ee] text-[#1f1b16] hover:border-[rgba(31,27,22,0.34)]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={selected}
                        onChange={() =>
                          toggleTag(option.id, offeringTags, setOfferingTags, 'offering')
                        }
                        className="visually-hidden"
                      />
                      <span className="leading-snug">{option.label}</span>
                      {selected ? (
                        <Check className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                      ) : (
                        <Plus
                          className="h-4 w-4 shrink-0 text-[#7b7266]"
                          strokeWidth={1.5}
                          aria-hidden="true"
                        />
                      )}
                    </label>
                  );
                })}
              </div>

              <div>
                <label htmlFor="nd-offering-note" className="sr-only">
                  Detalhe opcional sobre o que oferece
                </label>
                <input
                  id="nd-offering-note"
                  type="text"
                  maxLength={120}
                  value={offeringNote}
                  onChange={(e) => {
                    const val = e.target.value;
                    setOfferingNote(val);
                    if (fieldErrors.offering) {
                      setFieldErrors((prev) => ({
                        ...prev,
                        offering: validateField('offering', { offeringNote: val }),
                      }));
                    }
                  }}
                  placeholder="Detalhe opcional (ex: mentoria go-to-market B2B)"
                  className="field-input"
                />
              </div>

              {fieldErrors.offering ? (
                <p className="text-xs font-medium text-[#c81e1e]">
                  Erro: {fieldErrors.offering}
                </p>
              ) : null}
            </fieldset>
          </section>

          {/* 04 Contexto e prévia */}
          <section className="space-y-4 rounded-2xl border border-[rgba(31,27,22,0.12)] bg-[#fdfbf7] p-5 sm:p-6">
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs text-[#0f6b4b]">04</span>
              <h2 className="text-base font-semibold text-[#1f1b16]">Seu contexto em duas linhas</h2>
            </div>

            <div>
              <div className="flex items-baseline justify-between gap-2">
                <label htmlFor="nd-context" className="block text-sm font-medium text-[#1f1b16]">
                  Sobre seu projeto ou objetivo atual <span className="text-[#0f6b4b]" aria-hidden="true">*</span>
                </label>
                <span className="font-mono text-xs tabular-nums text-[#7b7266]">
                  {context.length}/240
                </span>
              </div>
              <p id="nd-context-hint" className="mt-0.5 text-xs text-[#7b7266]">
                Quanto mais específico, mais precisas ficam as recomendações
              </p>
              <textarea
                ref={contextRef}
                id="nd-context"
                name="context"
                required
                rows={3}
                maxLength={240}
                enterKeyHint="done"
                value={context}
                onChange={(e) => {
                  const val = e.target.value;
                  setContext(val);
                  if (touched.context) {
                    setFieldErrors((prev) => ({
                      ...prev,
                      context: validateField('context', { context: val }),
                    }));
                  }
                }}
                onBlur={() => handleBlur('context')}
                aria-invalid={Boolean(fieldErrors.context)}
                data-field-invalid={fieldErrors.context ? 'true' : undefined}
                aria-describedby={
                  fieldErrors.context ? 'nd-context-hint nd-context-error' : 'nd-context-hint'
                }
                placeholder="Ex: Estamos criando uma plataforma de dados climáticos para o Setor Leste Universitário e buscamos piloto com órgãos públicos ou parceiro técnico."
                className="field-input mt-1.5 resize-y"
              />
              {fieldErrors.context ? (
                <p id="nd-context-error" className="mt-1.5 text-xs font-medium text-[#c81e1e]">
                  Erro: {fieldErrors.context}
                </p>
              ) : null}
            </div>

            {/* Live WYSIWYG participant card preview */}
            <div className="rounded-xl border border-[rgba(31,27,22,0.10)] bg-[#f7f4ee] p-4">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="font-mono text-xs text-[#7b7266]">Prévia do seu cartão</span>
                {openToMeetup ? (
                  <span className="font-mono text-xs text-[#0f6b4b]">Café / Almoço no Hub</span>
                ) : null}
              </div>
              <p className="text-[15px] font-semibold text-[#1f1b16]">
                {name.trim() || 'Seu nome'}
                {organization.trim() ? (
                  <span className="font-normal text-[#5e554a]"> · {organization.trim()}</span>
                ) : null}
              </p>
              <p className="mt-1 text-sm leading-relaxed text-[#5e554a]">
                {context.trim() || 'Seu resumo aparecerá aqui para os participantes compatíveis.'}
              </p>
              {offeringTags.length > 0 ? (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {offeringTags.slice(0, 3).map((tag) => (
                    <span
                      key={tag}
                      className="rounded-md border border-[rgba(31,27,22,0.10)] bg-[#fdfbf7] px-2 py-0.5 text-xs text-[#5e554a]"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              ) : null}
            </div>
          </section>

          <div aria-live="polite" className="min-h-0">
            {submitError ? (
              <div
                role="alert"
                className="rounded-xl border border-[#c81e1e]/30 bg-[#fdf2f2] px-4 py-3 text-sm font-medium text-[#991b1b]"
              >
                {submitError}
              </div>
            ) : savedRedirectPending ? (
              <div
                role="status"
                className="rounded-xl border border-[#0f6b4b]/30 bg-[#e6f2ed] px-4 py-3 text-sm font-medium text-[#0f6b4b]"
              >
                Perfil salvo! Se a página não abrir automaticamente,{' '}
                <Link href="/matches" className="underline">
                  toque aqui para ver suas conexões
                </Link>
                .
              </div>
            ) : null}
          </div>

          <button
            type="submit"
            disabled={isSubmitting || isDeletingProfile}
            className="btn-interactive flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-[#0f6b4b] px-6 py-3.5 text-base font-medium text-white hover:bg-[#0c573d] disabled:cursor-wait disabled:opacity-75"
          >
            <span>
              {isSubmitting
                ? editingUserId
                  ? 'Salvando alterações...'
                  : 'Buscando conexões...'
                : editingUserId
                  ? 'Salvar e ver conexões'
                  : 'Encontrar minhas conexões'}
            </span>
            <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </button>

          {editingUserId ? (
            <div className="rounded-2xl border border-[rgba(31,27,22,0.10)] bg-[#fdfbf7] p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm font-medium text-[#1f1b16]">Encerrar participação</p>
                  <p className="text-xs text-[#7b7266]">
                    Remove seus dados e conexões do painel do evento neste instante
                  </p>
                </div>

                {confirmDeleteProfile ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={isDeletingProfile || isSubmitting}
                      onClick={() => void handleDeleteOwnProfile()}
                      className="btn-interactive inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#c81e1e] px-3.5 text-xs font-medium text-white hover:bg-[#a81818] disabled:opacity-60"
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                      <span>
                        {isDeletingProfile ? 'Excluindo...' : 'Confirmar exclusão'}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={isDeletingProfile}
                      onClick={() => setConfirmDeleteProfile(false)}
                      className="btn-interactive min-h-[40px] rounded-lg px-3 text-xs font-medium text-[#5e554a] hover:bg-[#efe9df]"
                    >
                      Cancelar
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => setConfirmDeleteProfile(true)}
                    className="btn-interactive inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[rgba(31,27,22,0.16)] bg-[#f7f4ee] px-3.5 text-xs font-medium text-[#5e554a] hover:border-[#c81e1e]/40 hover:text-[#c81e1e] disabled:opacity-60"
                  >
                    <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                    <span>Excluir meu perfil</span>
                  </button>
                )}
              </div>
            </div>
          ) : null}
        </form>
      </main>
    </div>
  );
}
