-- Ejecutar en MedFamily existente, no en otros proyectos. No elimina registros.
begin;
create schema if not exists medfamily_private;
revoke all on schema medfamily_private from public,anon;
grant usage on schema medfamily_private to authenticated;
alter table public.family_members add column if not exists biological_sex text not null default 'No especificado', add column if not exists organ_donor text not null default 'No especificado', add column if not exists identification_number text not null default '', add column if not exists emergency_contact text not null default '';
-- El acceso clínico se calcula por ficha, no por el mero hecho de pertenecer a una familia.
create or replace function medfamily_private.clinic_access(mid uuid) returns boolean language sql stable security definer set search_path='' as $$
select coalesce(auth.jwt()->>'aal'='aal2',false) and exists(select 1 from public.family_members m join public.families f on f.id=m.family_id where m.id=mid and m.active and (f.owner_id=auth.uid() or exists(select 1 from public.family_access a join public.family_member_accounts l on l.family_id=a.family_id and l.user_id=a.user_id where a.family_id=f.id and a.user_id=auth.uid() and a.role='member' and a.status='active' and l.member_id=m.id and l.status='verified')));
$$;
create or replace function medfamily_private.clinic_owner(mid uuid) returns boolean language sql stable security definer set search_path='' as $$ select coalesce(auth.jwt()->>'aal'='aal2',false) and exists(select 1 from public.family_members m join public.families f on f.id=m.family_id where m.id=mid and m.active and f.owner_id=auth.uid()); $$;
revoke all on function medfamily_private.clinic_access(uuid),medfamily_private.clinic_owner(uuid) from public,anon;
grant execute on function medfamily_private.clinic_access(uuid),medfamily_private.clinic_owner(uuid) to authenticated;
create table if not exists public.mf_caregiver_assignments(member_id uuid references public.family_members(id) on delete cascade,user_id uuid references auth.users(id) on delete cascade,primary key(member_id,user_id));
create or replace function medfamily_private.clinic_caregiver(mid uuid) returns boolean language sql stable security definer set search_path='' as $$ select coalesce(auth.jwt()->>'aal'='aal2',false) and exists(select 1 from public.mf_caregiver_assignments c join public.family_members m on m.id=c.member_id join public.family_access a on a.family_id=m.family_id and a.user_id=c.user_id where c.member_id=mid and c.user_id=auth.uid() and m.active and a.status='active' and a.role='caregiver'); $$;
revoke all on function medfamily_private.clinic_caregiver(uuid) from public,anon;
grant execute on function medfamily_private.clinic_caregiver(uuid) to authenticated;
create table if not exists public.mf_clinical_events(id uuid primary key default gen_random_uuid(),member_id uuid not null references public.family_members(id),kind text not null check(kind in ('diagnosis','allergy','history','surgery','study','prescription','appointment')),title text not null check(length(title) between 1 and 200),event_at timestamptz not null,details jsonb not null default '{}' check(jsonb_typeof(details)='object'),file_path text,linked_event uuid references public.mf_clinical_events(id),created_at timestamptz not null default now());
create index if not exists mf_events_member_date on public.mf_clinical_events(member_id,event_at desc);
create table if not exists public.mf_reminders(id uuid primary key default gen_random_uuid(),member_id uuid not null references public.family_members(id),event_id uuid not null references public.mf_clinical_events(id) on delete cascade,label text not null,due_at timestamptz not null,done boolean not null default false);
create index if not exists mf_reminders_member_due on public.mf_reminders(member_id,due_at);
create table if not exists public.mf_audit(id bigint generated always as identity primary key,actor uuid,action text not null,record_id uuid,member_id uuid,created_at timestamptz not null default now());
alter table public.mf_clinical_events enable row level security;
alter table public.mf_reminders enable row level security;
alter table public.mf_caregiver_assignments enable row level security;
alter table public.mf_audit enable row level security;
revoke all on public.mf_clinical_events,public.mf_reminders,public.mf_caregiver_assignments,public.mf_audit from public,anon,authenticated;
grant select,insert,delete on public.mf_clinical_events,public.mf_reminders,public.mf_caregiver_assignments to authenticated;
grant update(title,event_at,details,file_path,linked_event) on public.mf_clinical_events to authenticated;
grant update(done) on public.mf_reminders to authenticated;
grant select on public.mf_audit to authenticated;
-- Políticas de módulos nuevos, reemplazables sin tocar las políticas antiguas.
drop policy if exists mf_event_access on public.mf_clinical_events;
create policy mf_event_access on public.mf_clinical_events for all to authenticated using(medfamily_private.clinic_access(member_id)) with check(medfamily_private.clinic_access(member_id));
drop policy if exists mf_reminder_access on public.mf_reminders;
create policy mf_reminder_access on public.mf_reminders for all to authenticated using(medfamily_private.clinic_access(member_id)) with check(medfamily_private.clinic_access(member_id));
drop policy if exists mf_reminder_caregiver on public.mf_reminders;
create policy mf_reminder_caregiver on public.mf_reminders for select to authenticated using(medfamily_private.clinic_caregiver(member_id));
drop policy if exists mf_assign_owner on public.mf_caregiver_assignments;
create policy mf_assign_owner on public.mf_caregiver_assignments for all to authenticated using(medfamily_private.clinic_owner(member_id)) with check(medfamily_private.clinic_owner(member_id));
drop policy if exists mf_audit_owner on public.mf_audit;
create policy mf_audit_owner on public.mf_audit for select to authenticated using(medfamily_private.clinic_owner(member_id));
-- Acceso mínimo adicional: miembro vinculado puede leer su propia ficha.
drop policy if exists mf_linked_member_read on public.family_members;
create policy mf_linked_member_read on public.family_members for select to authenticated using(medfamily_private.clinic_access(id));
-- Integridad entre eventos relacionados y recordatorios.
create or replace function medfamily_private.mf_validate_event() returns trigger language plpgsql set search_path='' as $$ begin
if new.linked_event is not null and (new.linked_event=new.id or not exists(select 1 from public.mf_clinical_events e where e.id=new.linked_event and e.member_id=new.member_id)) then raise exception 'Vínculo inválido'; end if;
if new.file_path is not null and split_part(new.file_path,'/',1)<>new.member_id::text then raise exception 'Ruta de archivo inválida'; end if; return new; end $$;
drop trigger if exists mf_validate_event on public.mf_clinical_events;
create trigger mf_validate_event before insert or update on public.mf_clinical_events for each row execute function medfamily_private.mf_validate_event();
create or replace function medfamily_private.mf_validate_reminder() returns trigger language plpgsql set search_path='' as $$ begin if not exists(select 1 from public.mf_clinical_events e where e.id=new.event_id and e.member_id=new.member_id and e.kind in ('appointment','prescription')) then raise exception 'Evento inválido'; end if; return new; end $$;
drop trigger if exists mf_validate_reminder on public.mf_reminders;
create trigger mf_validate_reminder before insert or update on public.mf_reminders for each row execute function medfamily_private.mf_validate_reminder();
create or replace function medfamily_private.mf_log_change() returns trigger language plpgsql security definer set search_path='' as $$ begin if TG_OP='DELETE' then insert into public.mf_audit(actor,action,record_id,member_id) values(auth.uid(),TG_OP,old.id,old.member_id); return old; else insert into public.mf_audit(actor,action,record_id,member_id) values(auth.uid(),TG_OP,new.id,new.member_id); return new; end if; end $$;
revoke all on function medfamily_private.mf_log_change() from public,anon,authenticated;
drop trigger if exists mf_log_change on public.mf_clinical_events;
create trigger mf_log_change after insert or update or delete on public.mf_clinical_events for each row execute function medfamily_private.mf_log_change();
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('mf-clinical','mf-clinical',false,52428800,array['application/pdf','image/png','image/jpeg']) on conflict(id) do nothing;
-- No se permite lectura anónima. Se valida el prefijo de la ficha.
create or replace function medfamily_private.mf_storage_access(path text) returns boolean language sql stable security invoker set search_path='' as $$ select case when split_part(path,'/',1) ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then medfamily_private.clinic_access(split_part(path,'/',1)::uuid) else false end; $$;
revoke all on function medfamily_private.mf_storage_access(text) from public,anon;
grant execute on function medfamily_private.mf_storage_access(text) to authenticated;
drop policy if exists mf_storage_read on storage.objects;
create policy mf_storage_read on storage.objects for select to authenticated using(bucket_id='mf-clinical' and medfamily_private.mf_storage_access(name));
drop policy if exists mf_storage_insert on storage.objects;
create policy mf_storage_insert on storage.objects for insert to authenticated with check(bucket_id='mf-clinical' and medfamily_private.mf_storage_access(name));
drop policy if exists mf_storage_delete on storage.objects;
create policy mf_storage_delete on storage.objects for delete to authenticated using(bucket_id='mf-clinical' and medfamily_private.mf_storage_access(name));
commit;
