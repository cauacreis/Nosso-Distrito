-- Nosso Distrito MVP schema (2 core tables with strict RLS enabled; access via server-side service_role only)

create extension if not exists pgcrypto;

create table if not exists public.users (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  organization text not null default '',
  contact_info text not null,
  contact_type text not null default 'whatsapp' check (contact_type in ('whatsapp', 'linkedin', 'url')),
  seeking_tags text[] not null default '{}',
  seeking_note text not null default '',
  seeking text not null,
  offering_tags text[] not null default '{}',
  offering_note text not null default '',
  offering text not null,
  context text not null,
  open_to_meetup boolean not null default true,
  is_demo boolean not null default false,
  cached_matches jsonb,
  matches_updated_at timestamptz,
  matches_pool_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.connections (
  id uuid primary key default gen_random_uuid(),
  from_user_id uuid not null references public.users(id) on delete cascade,
  to_user_id uuid not null references public.users(id) on delete cascade,
  category text not null check (category in ('direct_matches', 'facilitators', 'synergies')),
  status text not null default 'initiated' check (status in ('initiated', 'useful', 'pending')),
  is_useful boolean not null default false,
  feedback_comment text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint connections_distinct_users check (from_user_id <> to_user_id),
  constraint connections_unique_pair unique (from_user_id, to_user_id)
);

create index if not exists idx_users_created_at_desc on public.users (created_at desc);
create index if not exists idx_users_is_demo on public.users (is_demo);
create index if not exists idx_connections_from_user_id on public.connections (from_user_id);
create index if not exists idx_connections_created_at_desc on public.connections (created_at desc);

alter table public.users enable row level security;
alter table public.connections enable row level security;
