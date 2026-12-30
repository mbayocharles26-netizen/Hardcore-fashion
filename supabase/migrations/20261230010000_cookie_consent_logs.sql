create table public.cookie_consent_logs (
  id bigint generated always as identity primary key,
  session_id uuid not null,
  choice text not null check (choice in ('accepted', 'rejected')),
  created_at timestamptz not null default now()
);

create index cookie_consent_logs_choice_created_idx
  on public.cookie_consent_logs (choice, created_at desc);
create index cookie_consent_logs_session_created_idx
  on public.cookie_consent_logs (session_id, created_at desc);

alter table public.cookie_consent_logs enable row level security;
grant all on public.cookie_consent_logs to service_role;
grant usage, select on sequence public.cookie_consent_logs_id_seq to service_role;
