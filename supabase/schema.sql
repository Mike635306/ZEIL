create table if not exists public.training_plan (
  id text primary key check (id = 'primary'),
  exercises jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.training_plan enable row level security;

grant all on table public.training_plan to service_role;
