-- Multi-device access: personal access PIN hash on public.users + single-use handoff codes

alter table public.users
  add column if not exists access_pin_hash text;

create index if not exists idx_users_contact_info_real
  on public.users (contact_info)
  where is_demo = false;

create table if not exists public.user_handoffs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  code_hash text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_user_handoffs_user_id on public.user_handoffs (user_id);
create index if not exists idx_user_handoffs_expires_at on public.user_handoffs (expires_at);

alter table public.user_handoffs enable row level security;
