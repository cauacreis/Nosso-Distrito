'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Coffee,
  KeyRound,
  MessageCircle,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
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
  access_pin?: string;
  context?: string;
}

const WIZARD_STEPS = [
  { id: 'name', shortLabel: 'Nome', field: 'name' as const },
  { id: 'organization', shortLabel: 'Empresa', field: null },
  { id: 'contact', shortLabel: 'Contato', field: 'contact_info' as const },
  { id: 'meetup', shortLabel: 'Café', field: null },
  { id: 'seeking', shortLabel: 'Busca', field: 'seeking' as const },
  { id: 'offering', shortLabel: 'Oferece', field: 'offering' as const },
  { id: 'pin', shortLabel: 'PIN', field: 'access_pin' as const },
  { id: 'context', shortLabel: 'Contexto', field: 'context' as const },
] as const;

const TOTAL_STEPS = WIZARD_STEPS.length;

export function ProfileForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const isEditMode = searchParams.get('edit') === '1';

  const [checkingSession, setCheckingSession] = useState(true);
  const [editingUserId, setEditingUserId] = useState<string | null>(null);

  const [currentStep, setCurrentStep] = useState(0);
  const [maxVisitedStep, setMaxVisitedStep] = useState(0);

  const [name, setName] = useState('');
  const [organization, setOrganization] = useState('');
  const [contactInfo, setContactInfo] = useState('');
  const [openToMeetup, setOpenToMeetup] = useState(true);
  const [seekingTags, setSeekingTags] = useState<string[]>([]);
  const [seekingNote, setSeekingNote] = useState('');
  const [offeringTags, setOfferingTags] = useState<string[]>([]);
  const [offeringNote, setOfferingNote] = useState('');
  const [accessPin, setAccessPin] = useState('');
  const [hasExistingPin, setHasExistingPin] = useState(false);
  const [context, setContext] = useState('');

  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [savedRedirectPending, setSavedRedirectPending] = useState(false);
  const [confirmDeleteProfile, setConfirmDeleteProfile] = useState(false);
  const [isDeletingProfile, setIsDeletingProfile] = useState(false);

  const nameRef = useRef<HTMLInputElement>(null);
  const orgRef = useRef<HTMLInputElement>(null);
  const contactRef = useRef<HTMLInputElement>(null);
  const pinRef = useRef<HTMLInputElement>(null);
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

        const payload = (await res.json()) as { user: UserProfile; hasAccessPin?: boolean };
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
          setHasExistingPin(Boolean(payload.hasAccessPin));
          setContext(u.context || '');
          setMaxVisitedStep(TOTAL_STEPS - 1);
          setCheckingSession(false);
        }
      } catch {
        if (!cancelled) setCheckingSession(false);
      }
    }

    void checkSavedProfile();
    return () => {
      cancelled = true;
    };
  }, [isEditMode, router]);

  useEffect(() => {
    if (checkingSession) return;
    const timer = window.setTimeout(() => {
      if (currentStep === 0) nameRef.current?.focus();
      else if (currentStep === 1) orgRef.current?.focus();
      else if (currentStep === 2) contactRef.current?.focus();
      else if (currentStep === 6) pinRef.current?.focus();
      else if (currentStep === 7) contextRef.current?.focus();
    }, 60);
    return () => window.clearTimeout(timer);
  }, [checkingSession, currentStep]);

  function toggleTag(
    value: string,
    list: string[],
    setter: (next: string[]) => void,
    key: keyof FieldErrors
  ) {
    const exists = list.includes(value);
    const next = exists ? list.filter((item) => item !== value) : [...list, value];
    setter(next);
    if (next.length > 0 && fieldErrors[key]) {
      setFieldErrors((prev) => ({ ...prev, [key]: undefined }));
    }
  }

  function validateField(
    field: keyof FieldErrors,
    override?: Partial<{
      name: string;
      contactInfo: string;
      seekingTags: string[];
      seekingNote: string;
      offeringTags: string[];
      offeringNote: string;
      accessPin: string;
      context: string;
    }>
  ): string | undefined {
    const valName = (override?.name ?? name).trim();
    const valContact = (override?.contactInfo ?? contactInfo).trim();
    const valSeekingTags = override?.seekingTags ?? seekingTags;
    const valSeekingNote = (override?.seekingNote ?? seekingNote).trim();
    const valOfferingTags = override?.offeringTags ?? offeringTags;
    const valOfferingNote = (override?.offeringNote ?? offeringNote).trim();
    const valAccessPin = (override?.accessPin ?? accessPin).trim();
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
      case 'access_pin':
        if (valAccessPin.length > 0 && valAccessPin.length < 4) {
          return 'O PIN precisa ter pelo menos 4 caracteres (ou deixe em branco para pular)';
        }
        return undefined;
      case 'context':
        if (valContext.length < 10) return 'Escreva ao menos uma frase curta sobre seu objetivo';
        return undefined;
      default:
        return undefined;
    }
  }

  function validateStep(stepIndex: number): boolean {
    const step = WIZARD_STEPS[stepIndex];
    if (!step?.field) return true;

    const err = validateField(step.field);
    setTouched((prev) => ({ ...prev, [step.field]: true }));
    setFieldErrors((prev) => ({ ...prev, [step.field]: err }));
    return !err;
  }

  function goToStep(targetIndex: number) {
    setSubmitError(null);
    const bounded = Math.max(0, Math.min(TOTAL_STEPS - 1, targetIndex));
    setCurrentStep(bounded);
    setMaxVisitedStep((prev) => Math.max(prev, bounded));
  }

  function handleNextStep() {
    if (!validateStep(currentStep)) return;
    goToStep(currentStep + 1);
  }

  function handlePrevStep() {
    goToStep(currentStep - 1);
  }

  function handleStepInputKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') {
      event.preventDefault();
      handleNextStep();
    }
  }

  function clearLocalFormState() {
    submittedRef.current = false;
    window.localStorage.removeItem(STORAGE_USER_KEY);
    setEditingUserId(null);
    setCurrentStep(0);
    setMaxVisitedStep(0);
    setName('');
    setOrganization('');
    setContactInfo('');
    setOpenToMeetup(true);
    setSeekingTags([]);
    setSeekingNote('');
    setOfferingTags([]);
    setOfferingNote('');
    setAccessPin('');
    setHasExistingPin(false);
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
    if (currentStep < TOTAL_STEPS - 1) {
      handleNextStep();
      return;
    }

    setSubmitError(null);
    setSavedRedirectPending(false);

    const nextErrors: FieldErrors = {
      name: validateField('name'),
      contact_info: validateField('contact_info'),
      seeking: validateField('seeking'),
      offering: validateField('offering'),
      access_pin: validateField('access_pin'),
      context: validateField('context'),
    };

    setTouched({
      name: true,
      contact_info: true,
      seeking: true,
      offering: true,
      access_pin: true,
      context: true,
    });
    setFieldErrors(nextErrors);

    if (nextErrors.name) {
      goToStep(0);
      return;
    }
    if (nextErrors.contact_info) {
      goToStep(2);
      return;
    }
    if (nextErrors.seeking) {
      goToStep(4);
      return;
    }
    if (nextErrors.offering) {
      goToStep(5);
      return;
    }
    if (nextErrors.access_pin) {
      goToStep(6);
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
            ...(accessPin.trim() ? { access_pin: accessPin.trim() } : {}),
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

  const progressPercent = Math.round(((currentStep + 1) / TOTAL_STEPS) * 100);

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
          ) : (
            <Link
              href="/entrar"
              className="btn-interactive inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[rgba(31,27,22,0.14)] bg-[#fdfbf7] px-3 text-sm font-medium text-[#1f1b16] hover:border-[rgba(31,27,22,0.3)]"
            >
              <KeyRound className="h-4 w-4 text-[#0f6b4b]" strokeWidth={1.5} aria-hidden="true" />
              <span>Já tenho cadastro</span>
            </Link>
          )
        }
      />

      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center px-4 py-6 sm:px-6 sm:py-10 enter-fade">
        <div className="mb-5">
          <div className="flex items-center justify-between gap-2">
            <p className="font-mono text-xs text-[#0f6b4b]">
              {editingUserId ? 'Atualizar cadastro · TerritórIA' : 'TerritórIA · Hub Goiás'}
            </p>
            <span className="font-mono text-xs tabular-nums text-[#7b7266]">
              Pergunta {String(currentStep + 1).padStart(2, '0')} de{' '}
              {String(TOTAL_STEPS).padStart(2, '0')}
            </span>
          </div>

          <div
            aria-label="Progresso do cadastro"
            role="progressbar"
            aria-valuemin={1}
            aria-valuemax={TOTAL_STEPS}
            aria-valuenow={currentStep + 1}
            className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[#e6dfd3]"
          >
            <div
              className="h-full rounded-full bg-[#0f6b4b] transition-[width] duration-300 ease-out"
              style={{ width: `${progressPercent}%` }}
            />
          </div>

          {/* Clickable step breadcrumbs for quick jump (all steps in edit mode, visited steps in create mode) */}
          <nav aria-label="Etapas do perfil" className="mt-3 flex flex-wrap gap-1 sm:flex-nowrap sm:justify-between">
            {WIZARD_STEPS.map((step, idx) => {
              const isCurrent = idx === currentStep;
              const canJump = Boolean(editingUserId) || idx <= maxVisitedStep;
              return (
                <button
                  key={step.id}
                  type="button"
                  disabled={!canJump}
                  onClick={() => canJump && goToStep(idx)}
                  aria-current={isCurrent ? 'step' : undefined}
                  className={`whitespace-nowrap rounded-md px-1.5 py-1 font-mono text-[11px] transition-colors ${
                    isCurrent
                      ? 'bg-[#0f6b4b] text-white'
                      : canJump
                        ? 'bg-[#efe9df] text-[#5e554a] hover:bg-[#e5ddd0] hover:text-[#1f1b16]'
                        : 'cursor-default text-[#a69d90]'
                  }`}
                >
                  {idx + 1}. {step.shortLabel}
                </button>
              );
            })}
          </nav>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-5">
          <section className="rounded-2xl border border-[rgba(31,27,22,0.12)] bg-[#fdfbf7] p-5 shadow-[0_1px_2px_rgba(31,27,22,0.03)] sm:p-7">
            <div key={currentStep} className="enter-fade">
              {/* Step 0: Name */}
              {currentStep === 0 ? (
                <div className="space-y-4">
                  <div>
                    <p className="font-mono text-xs text-[#0f6b4b]">01 · Identificação</p>
                    <h1 className="mt-1.5 text-2xl font-medium leading-[1.2] tracking-[-0.02em] text-[#1f1b16]">
                      Como você gostaria de ser chamado hoje?
                    </h1>
                    <p id="nd-name-hint" className="mt-1.5 text-sm text-[#5e554a]">
                      Use seu nome completo ou como prefere aparecer para as conexões no Hub Goiás.
                    </p>
                  </div>

                  <div>
                    <label htmlFor="nd-name" className="sr-only">
                      Nome completo
                    </label>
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
                      onKeyDown={handleStepInputKeyDown}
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
                      aria-invalid={Boolean(fieldErrors.name)}
                      data-field-invalid={fieldErrors.name ? 'true' : undefined}
                      aria-describedby={
                        fieldErrors.name ? 'nd-name-hint nd-name-error' : 'nd-name-hint'
                      }
                      placeholder="Ex: Ana Paula Ferreira"
                      className="field-input"
                    />
                    {fieldErrors.name ? (
                      <p id="nd-name-error" className="mt-2 text-xs font-medium text-[#c81e1e]">
                        {fieldErrors.name}
                      </p>
                    ) : null}
                  </div>

                  {!editingUserId ? (
                    <p className="pt-1 text-xs text-[#5e554a]">
                      Já criou seu perfil em outro aparelho?{' '}
                      <Link href="/entrar" className="font-medium text-[#0f6b4b] underline">
                        Entrar no meu perfil
                      </Link>
                    </p>
                  ) : null}
                </div>
              ) : null}

              {/* Step 1: Organization */}
              {currentStep === 1 ? (
                <div className="space-y-4">
                  <div>
                    <p className="font-mono text-xs text-[#0f6b4b]">02 · Opcional</p>
                    <h1 className="mt-1.5 text-2xl font-medium leading-[1.2] tracking-[-0.02em] text-[#1f1b16]">
                      Qual é sua startup, empresa ou instituição?
                    </h1>
                    <p id="nd-org-hint" className="mt-1.5 text-sm text-[#5e554a]">
                      Ajuda outros participantes a situarem seu contexto — se estiver independente, pode pular.
                    </p>
                  </div>

                  <div>
                    <label htmlFor="nd-org" className="sr-only">
                      Startup, empresa ou instituição
                    </label>
                    <input
                      ref={orgRef}
                      id="nd-org"
                      name="organization"
                      type="text"
                      autoComplete="organization"
                      enterKeyHint="next"
                      maxLength={80}
                      value={organization}
                      onKeyDown={handleStepInputKeyDown}
                      onChange={(e) => setOrganization(e.target.value)}
                      aria-describedby="nd-org-hint"
                      placeholder="Ex: UFG, Hub Goiás, Startup Cerrado"
                      className="field-input"
                    />
                  </div>
                </div>
              ) : null}

              {/* Step 2: Contact */}
              {currentStep === 2 ? (
                <div className="space-y-4">
                  <div>
                    <p className="font-mono text-xs text-[#0f6b4b]">03 · Contato</p>
                    <h1 className="mt-1.5 text-2xl font-medium leading-[1.2] tracking-[-0.02em] text-[#1f1b16]">
                      Qual seu WhatsApp ou LinkedIn para conversa?
                    </h1>
                    <p id="nd-contact-hint" className="mt-1.5 text-sm text-[#5e554a]">
                      Usado apenas no botão de contato para quem combinar com você no evento.
                    </p>
                  </div>

                  <div>
                    <label htmlFor="nd-contact" className="sr-only">
                      WhatsApp com DDD ou LinkedIn
                    </label>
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
                      onKeyDown={handleStepInputKeyDown}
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
                      aria-invalid={Boolean(fieldErrors.contact_info)}
                      data-field-invalid={fieldErrors.contact_info ? 'true' : undefined}
                      aria-describedby={
                        fieldErrors.contact_info
                          ? 'nd-contact-hint nd-contact-error'
                          : 'nd-contact-hint'
                      }
                      placeholder="62 99999-9999 ou linkedin.com/in/voce"
                      className="field-input"
                    />
                    {fieldErrors.contact_info ? (
                      <p id="nd-contact-error" className="mt-2 text-xs font-medium text-[#c81e1e]">
                        {fieldErrors.contact_info}
                      </p>
                    ) : null}
                  </div>
                </div>
              ) : null}

              {/* Step 3: Meetup preference */}
              {currentStep === 3 ? (
                <div className="space-y-4">
                  <div>
                    <p className="font-mono text-xs text-[#0f6b4b]">04 · Encontro ao vivo</p>
                    <h1 className="mt-1.5 text-2xl font-medium leading-[1.2] tracking-[-0.02em] text-[#1f1b16]">
                      Topa tomar um café ou almoçar hoje no Hub Goiás?
                    </h1>
                    <p className="mt-1.5 text-sm text-[#5e554a]">
                      Mostra no seu cartão se você está aberto a uma conversa presencial rápida durante o evento.
                    </p>
                  </div>

                  <div className="space-y-2.5" role="radiogroup" aria-label="Disponibilidade para encontro">
                    <button
                      type="button"
                      role="radio"
                      aria-checked={openToMeetup}
                      onClick={() => setOpenToMeetup(true)}
                      className={`btn-interactive flex min-h-[58px] w-full items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left ${
                        openToMeetup
                          ? 'border-[#0f6b4b] bg-[#e6f2ed] text-[#1f1b16]'
                          : 'border-[rgba(31,27,22,0.14)] bg-[#f7f4ee] text-[#5e554a] hover:border-[rgba(31,27,22,0.28)]'
                      }`}
                    >
                      <span className="flex items-center gap-3">
                        <Coffee
                          className={`h-5 w-5 shrink-0 ${openToMeetup ? 'text-[#0f6b4b]' : 'text-[#7b7266]'}`}
                          strokeWidth={1.5}
                          aria-hidden="true"
                        />
                        <span>
                          <span className="block text-sm font-semibold">
                            Sim, topo café ou almoço no Hub
                          </span>
                          <span className="block text-xs text-[#5e554a]">
                            Sinaliza disponibilidade para encontro presencial hoje
                          </span>
                        </span>
                      </span>
                      <span
                        className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${
                          openToMeetup
                            ? 'border-[#0f6b4b] bg-[#0f6b4b] text-white'
                            : 'border-[rgba(31,27,22,0.24)] bg-[#fdfbf7]'
                        }`}
                      >
                        {openToMeetup ? <Check className="h-3.5 w-3.5" strokeWidth={2} /> : null}
                      </span>
                    </button>

                    <button
                      type="button"
                      role="radio"
                      aria-checked={!openToMeetup}
                      onClick={() => setOpenToMeetup(false)}
                      className={`btn-interactive flex min-h-[58px] w-full items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left ${
                        !openToMeetup
                          ? 'border-[#0f6b4b] bg-[#e6f2ed] text-[#1f1b16]'
                          : 'border-[rgba(31,27,22,0.14)] bg-[#f7f4ee] text-[#5e554a] hover:border-[rgba(31,27,22,0.28)]'
                      }`}
                    >
                      <span className="flex items-center gap-3">
                        <MessageCircle
                          className={`h-5 w-5 shrink-0 ${!openToMeetup ? 'text-[#0f6b4b]' : 'text-[#7b7266]'}`}
                          strokeWidth={1.5}
                          aria-hidden="true"
                        />
                        <span>
                          <span className="block text-sm font-semibold">
                            Prefiro conversar por mensagem
                          </span>
                          <span className="block text-xs text-[#5e554a]">
                            Conexão inicial via WhatsApp ou LinkedIn
                          </span>
                        </span>
                      </span>
                      <span
                        className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${
                          !openToMeetup
                            ? 'border-[#0f6b4b] bg-[#0f6b4b] text-white'
                            : 'border-[rgba(31,27,22,0.24)] bg-[#fdfbf7]'
                        }`}
                      >
                        {!openToMeetup ? <Check className="h-3.5 w-3.5" strokeWidth={2} /> : null}
                      </span>
                    </button>
                  </div>
                </div>
              ) : null}

              {/* Step 4: Seeking */}
              {currentStep === 4 ? (
                <fieldset className="space-y-4">
                  <div>
                    <p className="font-mono text-xs text-[#0f6b4b]">05 · O que você procura</p>
                    <legend className="mt-1.5 text-2xl font-medium leading-[1.2] tracking-[-0.02em] text-[#1f1b16]">
                      O que você busca hoje no evento?
                    </legend>
                    <p className="mt-1.5 text-sm text-[#5e554a]">
                      Selecione uma ou mais opções (ou descreva abaixo)
                    </p>
                  </div>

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
                      enterKeyHint="next"
                      value={seekingNote}
                      onKeyDown={handleStepInputKeyDown}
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
                    <p className="text-xs font-medium text-[#c81e1e]">{fieldErrors.seeking}</p>
                  ) : null}
                </fieldset>
              ) : null}

              {/* Step 5: Offering */}
              {currentStep === 5 ? (
                <fieldset className="space-y-4">
                  <div>
                    <p className="font-mono text-xs text-[#0f6b4b]">06 · O que você oferece</p>
                    <legend className="mt-1.5 text-2xl font-medium leading-[1.2] tracking-[-0.02em] text-[#1f1b16]">
                      Como você pode somar na conversa?
                    </legend>
                    <p className="mt-1.5 text-sm text-[#5e554a]">
                      Escolha seu papel ou descreva o que oferece hoje
                    </p>
                  </div>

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
                      enterKeyHint="next"
                      value={offeringNote}
                      onKeyDown={handleStepInputKeyDown}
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
                    <p className="text-xs font-medium text-[#c81e1e]">{fieldErrors.offering}</p>
                  ) : null}
                </fieldset>
              ) : null}

              {/* Step 6: Optional Access PIN for multi-device login */}
              {currentStep === 6 ? (
                <div className="space-y-4">
                  <div>
                    <p className="font-mono text-xs text-[#0f6b4b]">
                      07 · Opcional · Outro aparelho
                    </p>
                    <h1 className="mt-1.5 text-2xl font-medium leading-[1.2] tracking-[-0.02em] text-[#1f1b16]">
                      Quer criar um PIN para entrar em outro aparelho?
                    </h1>
                    <p id="nd-pin-hint" className="mt-1.5 text-sm leading-relaxed text-[#5e554a]">
                      Esse PIN serve para você <strong>conseguir entrar no seu perfil em outro aparelho</strong>{' '}
                      depois (junto com seu WhatsApp ou LinkedIn). Se preferir, pode pular.
                    </p>
                  </div>

                  <div>
                    <label htmlFor="nd-access-pin" className="sr-only">
                      PIN pessoal para acessar em outro aparelho
                    </label>
                    <input
                      ref={pinRef}
                      id="nd-access-pin"
                      name="access_pin"
                      type="password"
                      autoComplete="new-password"
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      enterKeyHint="next"
                      maxLength={32}
                      value={accessPin}
                      onKeyDown={handleStepInputKeyDown}
                      onChange={(e) => {
                        const val = e.target.value;
                        setAccessPin(val);
                        if (touched.access_pin || fieldErrors.access_pin) {
                          setFieldErrors((prev) => ({
                            ...prev,
                            access_pin: validateField('access_pin', { accessPin: val }),
                          }));
                        }
                      }}
                      aria-invalid={Boolean(fieldErrors.access_pin)}
                      data-field-invalid={fieldErrors.access_pin ? 'true' : undefined}
                      aria-describedby={
                        fieldErrors.access_pin ? 'nd-pin-hint nd-pin-error' : 'nd-pin-hint'
                      }
                      placeholder={
                        hasExistingPin
                          ? 'PIN já ativo (digite só se quiser alterar)'
                          : 'Ex: 4829 ou hub26 (mínimo 4 caracteres)'
                      }
                      className="field-input"
                    />
                    {fieldErrors.access_pin ? (
                      <p id="nd-pin-error" className="mt-2 text-xs font-medium text-[#c81e1e]">
                        {fieldErrors.access_pin}
                      </p>
                    ) : null}
                  </div>
                </div>
              ) : null}

              {/* Step 7: Context + Live Card Preview */}
              {currentStep === 7 ? (
                <div className="space-y-4">
                  <div>
                    <p className="font-mono text-xs text-[#0f6b4b]">08 · Último passo</p>
                    <div className="mt-1.5 flex items-baseline justify-between gap-2">
                      <h1 className="text-2xl font-medium leading-[1.2] tracking-[-0.02em] text-[#1f1b16]">
                        Conte em duas linhas sobre seu projeto ou objetivo
                      </h1>
                    </div>
                    <div className="mt-1.5 flex items-baseline justify-between gap-2">
                      <p id="nd-context-hint" className="text-sm text-[#5e554a]">
                        Quanto mais específico, melhores ficam as recomendações.
                      </p>
                      <span className="shrink-0 font-mono text-xs tabular-nums text-[#7b7266]">
                        {context.length}/240
                      </span>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="nd-context" className="sr-only">
                      Sobre seu projeto ou objetivo atual
                    </label>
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
                      aria-invalid={Boolean(fieldErrors.context)}
                      data-field-invalid={fieldErrors.context ? 'true' : undefined}
                      aria-describedby={
                        fieldErrors.context ? 'nd-context-hint nd-context-error' : 'nd-context-hint'
                      }
                      placeholder="Ex: Estamos criando uma plataforma de dados climáticos para o Setor Leste Universitário e buscamos piloto com órgãos públicos ou parceiro técnico."
                      className="field-input resize-y"
                    />
                    {fieldErrors.context ? (
                      <p id="nd-context-error" className="mt-2 text-xs font-medium text-[#c81e1e]">
                        {fieldErrors.context}
                      </p>
                    ) : null}
                  </div>

                  {/* Live WYSIWYG participant card preview */}
                  <div className="rounded-xl border border-[rgba(31,27,22,0.10)] bg-[#f7f4ee] p-4">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="font-mono text-xs text-[#7b7266]">Prévia do seu cartão</span>
                      {openToMeetup ? (
                        <span className="font-mono text-xs text-[#0f6b4b]">
                          Café / Almoço no Hub
                        </span>
                      ) : null}
                    </div>
                    <p className="text-[15px] font-semibold text-[#1f1b16]">
                      {name.trim() || 'Seu nome'}
                      {organization.trim() ? (
                        <span className="font-normal text-[#5e554a]"> · {organization.trim()}</span>
                      ) : null}
                    </p>
                    <p className="mt-1 text-sm leading-relaxed text-[#5e554a]">
                      {context.trim() ||
                        'Seu resumo aparecerá aqui para os participantes compatíveis.'}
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
                </div>
              ) : null}
            </div>

            <div aria-live="polite" className="mt-4 min-h-0">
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

            {/* Step controls */}
            <div className="mt-6 flex items-center gap-3">
              {currentStep > 0 ? (
                <button
                  type="button"
                  disabled={isSubmitting || isDeletingProfile}
                  onClick={handlePrevStep}
                  className="btn-interactive inline-flex min-h-[52px] items-center justify-center gap-1.5 rounded-xl border border-[rgba(31,27,22,0.16)] bg-[#f7f4ee] px-4 text-sm font-medium text-[#5e554a] hover:border-[rgba(31,27,22,0.3)] hover:text-[#1f1b16] disabled:opacity-60"
                >
                  <ArrowLeft className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                  <span>Voltar</span>
                </button>
              ) : null}

              {currentStep < TOTAL_STEPS - 1 ? (
                <button
                  type="button"
                  onClick={handleNextStep}
                  className="btn-interactive flex min-h-[52px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#0f6b4b] px-6 py-3.5 text-base font-medium text-white hover:bg-[#0c573d]"
                >
                  <span>
                    {(currentStep === 1 && !organization.trim()) ||
                    (currentStep === 6 && !accessPin.trim())
                      ? 'Pular'
                      : 'Continuar'}
                  </span>
                  <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={isSubmitting || isDeletingProfile}
                  className="btn-interactive flex min-h-[52px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#0f6b4b] px-6 py-3.5 text-base font-medium text-white hover:bg-[#0c573d] disabled:cursor-wait disabled:opacity-75"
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
              )}
            </div>
          </section>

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
