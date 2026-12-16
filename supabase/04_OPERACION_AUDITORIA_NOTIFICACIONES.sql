-- MedFamily · migración aditiva para una base que ya tiene 01 y 03.
-- No borra datos. Ejecutar una sola vez en el proyecto Supabase correcto.
begin;

-- RF-11 / RF-14: cada recordatorio queda asociado a quien lo programó.
alter table public.mf_reminders
  add column if not exists created_by uuid references auth.users(id) on delete set null,
  add column if not exists notification_sent_at timestamptz,
  add column if not exists notification_error text,
  add column if not exists notification_attempts integer not null default 0,
  add column if not exists notification_last_attempt_at timestamptz;

create index if not exists mf_reminders_due_notification_idx
  on public.mf_reminders(due_at)
  where done = false and notification_sent_at is null;

-- Preferencia explícita: los correos no se envían hasta que el usuario los active.
create table if not exists public.mf_notification_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email_enabled boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.mf_notification_preferences enable row level security;
revoke all on public.mf_notification_preferences from public, anon, authenticated;
grant select, insert, update on public.mf_notification_preferences to authenticated;
drop policy if exists mf_notification_preferences_self on public.mf_notification_preferences;
create policy mf_notification_preferences_self
  on public.mf_notification_preferences for all to authenticated
  using (user_id = (select auth.uid()) and (select auth.jwt()->>'aal') = 'aal2')
  with check (user_id = (select auth.uid()) and (select auth.jwt()->>'aal') = 'aal2');

-- Reglas separadas para evitar que un usuario modifique el creador del recordatorio.
drop policy if exists mf_reminder_access on public.mf_reminders;
drop policy if exists mf_reminder_select on public.mf_reminders;
drop policy if exists mf_reminder_insert on public.mf_reminders;
drop policy if exists mf_reminder_update on public.mf_reminders;
drop policy if exists mf_reminder_delete on public.mf_reminders;
create policy mf_reminder_select on public.mf_reminders for select to authenticated
  using (medfamily_private.clinic_access(member_id));
create policy mf_reminder_insert on public.mf_reminders for insert to authenticated
  with check (medfamily_private.clinic_access(member_id) and created_by = (select auth.uid()));
create policy mf_reminder_update on public.mf_reminders for update to authenticated
  using (medfamily_private.clinic_access(member_id))
  with check (medfamily_private.clinic_access(member_id));
create policy mf_reminder_delete on public.mf_reminders for delete to authenticated
  using (medfamily_private.clinic_access(member_id));
-- No exponer al cliente columnas internas de entrega de correo/creador.
revoke select on public.mf_reminders from authenticated;
grant select(id, member_id, event_id, label, due_at, done) on public.mf_reminders to authenticated;
revoke insert on public.mf_reminders from authenticated;
grant insert(member_id, event_id, label, due_at, created_by) on public.mf_reminders to authenticated;
-- La política mf_reminder_caregiver de la migración 03 permanece activa para SELECT.

-- RF-10 / RF-12: cancelar o completar un tratamiento puede eliminar recordatorios
-- pendientes desde el frontend; las filas realizadas se conservan como trazabilidad.

-- RNF-10: la auditoría es de solo lectura para el cliente y append-only.
create or replace function medfamily_private.mf_prevent_audit_mutation()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'El registro de auditoría es de solo anexado.' using errcode = '42501';
end;
$$;
revoke all on function medfamily_private.mf_prevent_audit_mutation() from public, anon, authenticated;
drop trigger if exists mf_audit_immutable on public.mf_audit;
create trigger mf_audit_immutable before update or delete on public.mf_audit
  for each row execute function medfamily_private.mf_prevent_audit_mutation();

-- El propietario conserva lectura de la auditoría incluso si desactiva la ficha.
drop policy if exists mf_audit_owner on public.mf_audit;
create policy mf_audit_owner on public.mf_audit for select to authenticated
  using (
    (select auth.jwt()->>'aal') = 'aal2'
    and exists (
      select 1 from public.family_members m
      join public.families f on f.id = m.family_id
      where m.id = mf_audit.member_id and f.owner_id = (select auth.uid())
    )
  );

create or replace function medfamily_private.mf_log_member_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare target_id uuid;
begin
  if tg_op = 'DELETE' then target_id := old.id;
  else target_id := new.id;
  end if;
  insert into public.mf_audit(actor, action, record_id, member_id)
    values(auth.uid(), 'PROFILE_' || tg_op, target_id, target_id);
  if tg_op = 'DELETE' then return old; else return new; end if;
end;
$$;
revoke all on function medfamily_private.mf_log_member_change() from public, anon, authenticated;
drop trigger if exists mf_log_member_change on public.family_members;
create trigger mf_log_member_change after insert or update or delete on public.family_members
  for each row execute function medfamily_private.mf_log_member_change();

create or replace function medfamily_private.mf_log_reminder_change()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    insert into public.mf_audit(actor, action, record_id, member_id) values(auth.uid(), 'REMINDER_DELETE', old.id, old.member_id);
    return old;
  end if;
  insert into public.mf_audit(actor, action, record_id, member_id)
    values(auth.uid(), 'REMINDER_' || tg_op, new.id, new.member_id);
  return new;
end;
$$;
revoke all on function medfamily_private.mf_log_reminder_change() from public, anon, authenticated;
drop trigger if exists mf_log_reminder_change on public.mf_reminders;
create trigger mf_log_reminder_change after insert or update or delete on public.mf_reminders
  for each row execute function medfamily_private.mf_log_reminder_change();

create or replace function medfamily_private.mf_log_assignment_change()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    insert into public.mf_audit(actor, action, record_id, member_id) values(auth.uid(), 'CAREGIVER_REVOKED', null, old.member_id);
    return old;
  end if;
  insert into public.mf_audit(actor, action, record_id, member_id) values(auth.uid(), 'CAREGIVER_ASSIGNED', null, new.member_id);
  return new;
end;
$$;
revoke all on function medfamily_private.mf_log_assignment_change() from public, anon, authenticated;
drop trigger if exists mf_log_assignment_change on public.mf_caregiver_assignments;
create trigger mf_log_assignment_change after insert or delete on public.mf_caregiver_assignments
  for each row execute function medfamily_private.mf_log_assignment_change();

-- La lectura clínica, de estudios, recordatorios y exportaciones queda registrada.
create or replace function public.mf_log_access(
  p_member_id uuid,
  p_action text,
  p_record_id uuid default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare allowed boolean := false;
begin
  if coalesce(auth.jwt()->>'aal', '') <> 'aal2' then
    raise exception 'Se requiere autenticación MFA (AAL2).' using errcode = '42501';
  end if;
  if p_action not in ('VIEW_CLINICAL_HISTORY','VIEW_REMINDERS','VIEW_STUDY','SHARE_STUDY','EXPORT_HISTORY','EXPORT_EMERGENCY') then
    raise exception 'Acción de auditoría no permitida.' using errcode = '22023';
  end if;
  if p_action = 'VIEW_REMINDERS' then
    allowed := medfamily_private.clinic_access(p_member_id) or medfamily_private.clinic_caregiver(p_member_id);
  else
    allowed := medfamily_private.clinic_access(p_member_id);
  end if;
  if not coalesce(allowed, false) then
    raise exception 'No tienes permiso para registrar esta consulta.' using errcode = '42501';
  end if;
  if p_record_id is not null and not exists (
    select 1 from public.mf_clinical_events e
    where e.id = p_record_id and e.member_id = p_member_id and e.file_path is not null
  ) then
    raise exception 'El archivo no pertenece a la ficha indicada.' using errcode = '42501';
  end if;
  insert into public.mf_audit(actor, action, record_id, member_id)
    values(auth.uid(), p_action, p_record_id, p_member_id);
end;
$$;
revoke all on function public.mf_log_access(uuid, text, uuid) from public, anon;
grant execute on function public.mf_log_access(uuid, text, uuid) to authenticated;

-- RF-08: habilitar DICOM sin compresión en el bucket privado existente.
update storage.buckets
set allowed_mime_types = array['application/pdf','image/png','image/jpeg','application/dicom'],
    file_size_limit = 52428800
where id = 'mf-clinical';

commit;
