-- Run in Supabase Dashboard > SQL Editor > New query.
-- Safe to run again when applying an app update.

create table if not exists public.attendance_sections (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users(id) on delete cascade,
    name text not null,
    created_at timestamptz not null default now(),
    unique (id, user_id),
    unique (user_id, name)
);

create table if not exists public.attendance_students (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users(id) on delete cascade,
    name text not null,
    section_id uuid,
    created_at timestamptz not null default now(),
    unique (id, user_id)
);

-- Add the section relationship to existing installations and place old students in BSIT-E.
alter table public.attendance_students add column if not exists section_id uuid;
insert into public.attendance_sections (user_id, name)
select distinct s.user_id, 'BSIT-E'
from public.attendance_students s
where not exists (
    select 1 from public.attendance_sections sec
    where sec.user_id = s.user_id and lower(sec.name) = 'bsit-e'
)
on conflict (user_id, name) do nothing;

update public.attendance_students s
set section_id = sec.id
from public.attendance_sections sec
where sec.user_id = s.user_id
  and lower(sec.name) = 'bsit-e'
  and s.section_id is null;

alter table public.attendance_students alter column section_id set not null;
alter table public.attendance_students drop constraint if exists attendance_students_user_id_name_key;
create unique index if not exists attendance_students_section_name_unique
    on public.attendance_students (user_id, section_id, lower(name));

do $$ begin
    if not exists (
        select 1 from pg_constraint where conname = 'attendance_students_section_user_fk'
    ) then
        alter table public.attendance_students
            add constraint attendance_students_section_user_fk
            foreign key (section_id, user_id)
            references public.attendance_sections (id, user_id) on delete cascade;
    end if;
end $$;

create table if not exists public.attendance_records (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users(id) on delete cascade,
    student_id uuid not null,
    attendance_date date not null,
    status text not null check (status in ('present', 'excused', 'absent')),
    created_at timestamptz not null default now(),
    unique (student_id, attendance_date),
    foreign key (student_id, user_id)
        references public.attendance_students(id, user_id) on delete cascade
);

alter table public.attendance_records drop constraint if exists attendance_records_status_check;
alter table public.attendance_records
    add constraint attendance_records_status_check check (status in ('present', 'excused', 'absent'));

create table if not exists public.attendance_settings (
    user_id uuid primary key references auth.users(id) on delete cascade,
    legacy_imported boolean not null default false,
    starter_roster_seeded boolean not null default false
);
alter table public.attendance_settings
    add column if not exists starter_roster_seeded boolean not null default false;

alter table public.attendance_sections enable row level security;
alter table public.attendance_students enable row level security;
alter table public.attendance_records enable row level security;
alter table public.attendance_settings enable row level security;

drop policy if exists "Users manage their attendance sections" on public.attendance_sections;
drop policy if exists "Users manage their attendance students" on public.attendance_students;
drop policy if exists "Users manage their attendance records" on public.attendance_records;
drop policy if exists "Users manage their attendance settings" on public.attendance_settings;

create policy "Users manage their attendance sections" on public.attendance_sections
for all to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

create policy "Users manage their attendance students" on public.attendance_students
for all to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

create policy "Users manage their attendance records" on public.attendance_records
for all to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

create policy "Users manage their attendance settings" on public.attendance_settings
for all to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

grant usage on schema public to authenticated;
grant select, insert, update, delete on public.attendance_sections to authenticated;
grant select, insert, update, delete on public.attendance_students to authenticated;
grant select, insert, update, delete on public.attendance_records to authenticated;
grant select, insert, update, delete on public.attendance_settings to authenticated;

do $$ begin
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'attendance_sections') then
        alter publication supabase_realtime add table public.attendance_sections;
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'attendance_students') then
        alter publication supabase_realtime add table public.attendance_students;
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'attendance_records') then
        alter publication supabase_realtime add table public.attendance_records;
    end if;
end $$;
