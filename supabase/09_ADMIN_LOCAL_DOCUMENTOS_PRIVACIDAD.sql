-- MedFamily V8. Ejecutar después de 08, únicamente en MedFamily.
begin;
do $$ begin
 if to_regclass('medfamily_private.mf_family_reservations') is null or to_regclass('medfamily_private.mf_global_admins') is null then
  raise exception 'Primero aplica 07 y 08';
 end if;
end $$;
create table if not exists medfamily_private.mf_local_admin_requests (
 user_id uuid primary key references auth.users(id) on delete cascade,
 requested_email text not null,
 status text not null check(status in ('pending','approved','revoked')),
 requested_at timestamptz not null default now(),
 decided_at timestamptz,
 decided_by uuid references auth.users(id) on delete set null
);
alter table medfamily_private.mf_local_admin_requests enable row level security;
revoke all on medfamily_private.mf_local_admin_requests from public,anon,authenticated;
create or replace function medfamily_private.mf_is_principal_admin()
returns boolean language sql stable security definer set search_path='' as $$
 select medfamily_private.mf_email_verified() and exists(
 select 1 from medfamily_private.mf_global_admins a join auth.users u on u.id=a.user_id
 where a.user_id=auth.uid() and lower(u.email)='sistemasp69@gmail.com');
$$;
create or replace function medfamily_private.mf_is_local_admin()
returns boolean language sql stable security definer set search_path='' as $$
 select medfamily_private.mf_email_verified() and exists(
 select 1 from medfamily_private.mf_local_admin_requests a join auth.users u on u.id=a.user_id
 where a.user_id=auth.uid() and a.status='approved' and a.requested_email=lower(u.email));
$$;
create or replace function medfamily_private.mf_is_global_admin()
returns boolean language sql stable security definer set search_path='' as $$
 select medfamily_private.mf_is_principal_admin() or medfamily_private.mf_is_local_admin();
$$;
create or replace function medfamily_private.mf_is_leader(fid uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select medfamily_private.mf_email_verified() and exists(select 1 from public.families f where f.id=fid and (f.owner_id=auth.uid() or medfamily_private.mf_is_global_admin()));
$$;

create or replace function medfamily_private.mf_local_admin_request()
returns text language plpgsql security definer set search_path='' as $$
declare address text; result text;
begin
 if not medfamily_private.mf_email_verified() or medfamily_private.mf_is_principal_admin() then raise exception 'Cuenta no autorizada' using errcode='42501'; end if;
 select lower(email) into address from auth.users where id=auth.uid();
 insert into medfamily_private.mf_local_admin_requests(user_id,requested_email,status) values(auth.uid(),address,'pending')
 on conflict(user_id) do update set requested_email=excluded.requested_email,status='pending',requested_at=now(),decided_by=null,decided_at=null
 where mf_local_admin_requests.status='revoked' or mf_local_admin_requests.requested_email<>excluded.requested_email;
 select status into result from medfamily_private.mf_local_admin_requests where user_id=auth.uid();
 return result;
end $$;
create or replace function medfamily_private.mf_local_admin_status()
returns text language sql stable security definer set search_path='' as $$
 select case when medfamily_private.mf_email_verified() then coalesce((select case when r.requested_email=lower(u.email) then r.status else 'revoked' end from medfamily_private.mf_local_admin_requests r join auth.users u on u.id=r.user_id where r.user_id=auth.uid()),'none') else 'none' end;
$$;
create or replace function medfamily_private.mf_local_admin_list()
returns table(user_id uuid,email text,username text,code text,status text,confirmed boolean,requested_at timestamptz,decided_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
 if not medfamily_private.mf_is_principal_admin() then raise exception 'Solo el administrador principal' using errcode='42501'; end if;
 return query select r.user_id,u.email,a.username,a.code,case when r.requested_email=lower(u.email) then r.status else 'revoked' end,u.email_confirmed_at is not null,r.requested_at,r.decided_at
 from medfamily_private.mf_local_admin_requests r join auth.users u on u.id=r.user_id join public.mf_accounts a on a.user_id=r.user_id order by r.requested_at desc;
end $$;
create or replace function medfamily_private.mf_local_admin_decide(target uuid,decision text)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not medfamily_private.mf_is_principal_admin() or target=auth.uid() or decision not in ('approved','revoked') then raise exception 'Solo el administrador principal puede conceder o revocar este rol' using errcode='42501'; end if;
 update medfamily_private.mf_local_admin_requests r set status=decision,decided_at=now(),decided_by=auth.uid()
 where r.user_id=target and (decision='revoked' or (r.status='pending' and exists(select 1 from auth.users u where u.id=target and u.email_confirmed_at is not null and not coalesce(u.is_anonymous,false) and lower(u.email)=r.requested_email)));
 if not found then raise exception 'Solicitud no disponible o correo no confirmado'; end if;
end $$;
create or replace function medfamily_private.mf_sync_identity()
returns jsonb language plpgsql security definer set search_path='' as $$
declare a public.mf_accounts%rowtype;
begin
 if not medfamily_private.mf_email_verified() then raise exception 'Confirma tu correo' using errcode='42501'; end if;
 perform medfamily_private.mf_ensure_account(auth.uid());
 select * into a from public.mf_accounts where user_id=auth.uid();
 return jsonb_build_object('code',a.code,'username',a.username,'account_kind',a.account_kind,'is_global_admin',medfamily_private.mf_is_global_admin(),'is_principal_admin',medfamily_private.mf_is_principal_admin(),'is_local_admin',medfamily_private.mf_is_local_admin());
end $$;
-- Las solicitudes nunca conceden permisos por sí mismas.
create or replace function public.mf_local_admin_request() returns text language sql security invoker set search_path='' as $$ select medfamily_private.mf_local_admin_request(); $$;
create or replace function public.mf_local_admin_status() returns text language sql security invoker set search_path='' as $$ select medfamily_private.mf_local_admin_status(); $$;
create or replace function public.mf_local_admin_list() returns table(user_id uuid,email text,username text,code text,status text,confirmed boolean,requested_at timestamptz,decided_at timestamptz) language sql security invoker set search_path='' as $$ select * from medfamily_private.mf_local_admin_list(); $$;
create or replace function public.mf_local_admin_decide(p_user_id uuid,p_decision text) returns void language sql security invoker set search_path='' as $$ select medfamily_private.mf_local_admin_decide(p_user_id,p_decision); $$;

-- Conservar una familia por titular autorizado, incluso cuando la crea un administrador global.
create or replace function medfamily_private.mf_group_creation_guard()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' then
   if new.owner_id is distinct from old.owner_id then
     raise exception 'No es posible transferir la propiedad de una familia desde esta operación' using errcode='42501';
   end if;
   return new;
 end if;
 if auth.uid() is not null and (not medfamily_private.mf_email_verified() or (new.owner_id is distinct from auth.uid() and not medfamily_private.mf_is_global_admin())) then
   raise exception 'No estás autorizado a crear esta familia' using errcode='42501';
 end if;
 if not exists(select 1 from public.mf_accounts a where a.user_id=new.owner_id and a.account_kind='leader') then
   raise exception 'Solicita el código al administrador general para crear tu familia' using errcode='42501';
 end if;
 if exists(select 1 from public.families f where f.owner_id=new.owner_id) then
   raise exception 'Ya tienes una familia. Añade integrantes en tu familia existente.' using errcode='23505';
 end if;
 insert into medfamily_private.mf_family_reservations(owner_id) values(new.owner_id) on conflict do nothing;
 if not found then
   raise exception 'Ya tienes una familia. Añade integrantes en tu familia existente.' using errcode='23505';
 end if;
 return new;
end $$;
drop policy if exists mf_global_family_insert_v8 on public.families;
create policy mf_global_family_insert_v8 on public.families for insert to authenticated with check(medfamily_private.mf_is_global_admin());
drop policy if exists mf_global_family_edit_v8 on public.families;
create policy mf_global_family_edit_v8 on public.families for update to authenticated using(medfamily_private.mf_is_global_admin()) with check(medfamily_private.mf_is_global_admin());
drop policy if exists mf_global_member_insert_v8 on public.family_members;
create policy mf_global_member_insert_v8 on public.family_members for insert to authenticated with check(medfamily_private.mf_is_global_admin());
drop policy if exists mf_global_member_edit_v8 on public.family_members;
create policy mf_global_member_edit_v8 on public.family_members for update to authenticated using(medfamily_private.mf_is_global_admin()) with check(medfamily_private.mf_is_global_admin());
-- Directorio limitado: no revela datos clínicos de los demás integrantes.
create or replace function medfamily_private.mf_family_roster(fid uuid)
returns table(id uuid,full_name text,relationship text,active boolean)
language plpgsql stable security definer set search_path='' as $$
begin
 if not medfamily_private.mf_email_verified() or not (medfamily_private.mf_is_leader(fid) or exists(select 1 from public.family_access a where a.family_id=fid and a.user_id=auth.uid() and a.status='active')) then raise exception 'Familia no autorizada' using errcode='42501'; end if;
 return query select m.id,m.full_name,m.relationship,m.active from public.family_members m where m.family_id=fid order by m.full_name,m.id;
end $$;
create or replace function public.mf_family_roster(p_family_id uuid) returns table(id uuid,full_name text,relationship text,active boolean) language sql security invoker set search_path='' as $$ select * from medfamily_private.mf_family_roster(p_family_id); $$;
-- Acceso de escritura solo para líder o administrador global.
create or replace function medfamily_private.clinic_owner(mid uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select medfamily_private.mf_email_verified() and exists(select 1 from public.family_members m join public.families f on f.id=m.family_id where m.id=mid and (medfamily_private.mf_is_global_admin() or f.owner_id=auth.uid()));
$$;
create or replace function medfamily_private.clinic_access(mid uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select medfamily_private.clinic_owner(mid) or (medfamily_private.mf_email_verified() and exists(
 select 1 from public.family_members m join public.family_access a on a.family_id=m.family_id join public.family_member_accounts l on l.family_id=a.family_id and l.user_id=a.user_id
 where m.id=mid and m.active and a.user_id=auth.uid() and a.status='active' and a.role='member' and l.member_id=m.id and l.status='verified'));
$$;
create or replace function medfamily_private.mf_storage_edit(path text) returns boolean language sql stable security invoker set search_path='' as $$
 select case when split_part(path,'/',1) ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then medfamily_private.clinic_owner(split_part(path,'/',1)::uuid) else false end;
$$;
-- Restrictivas: incluso si una política anterior es permisiva, no permite escrituras de miembros.
do $$ declare t text; begin
 foreach t in array array['mf_clinical_events','mf_reminders','mf_caregiver_assignments'] loop
  execute format('drop policy if exists mf_v8_insert_guard on public.%I',t);
  execute format('create policy mf_v8_insert_guard on public.%I as restrictive for insert to authenticated with check(medfamily_private.clinic_owner(member_id))',t);
  execute format('drop policy if exists mf_v8_update_guard on public.%I',t);
  execute format('create policy mf_v8_update_guard on public.%I as restrictive for update to authenticated using(medfamily_private.clinic_owner(member_id)) with check(medfamily_private.clinic_owner(member_id))',t);
  execute format('drop policy if exists mf_v8_delete_guard on public.%I',t);
  execute format('create policy mf_v8_delete_guard on public.%I as restrictive for delete to authenticated using(medfamily_private.clinic_owner(member_id))',t);
 end loop;
end $$;
drop policy if exists mf_v8_patient_read_guard on public.mf_clinical_events;
create policy mf_v8_patient_read_guard on public.mf_clinical_events as restrictive for select to authenticated using(medfamily_private.clinic_access(member_id));
drop policy if exists mf_v8_patient_read_guard on public.family_members;
create policy mf_v8_patient_read_guard on public.family_members as restrictive for select to authenticated using(medfamily_private.mf_is_leader(family_id) or medfamily_private.clinic_access(id));
drop policy if exists mf_v8_reminder_read_guard on public.mf_reminders;
create policy mf_v8_reminder_read_guard on public.mf_reminders as restrictive for select to authenticated using(medfamily_private.clinic_access(member_id) or medfamily_private.clinic_caregiver(member_id));
drop policy if exists mf_v8_storage_read_guard on storage.objects;
create policy mf_v8_storage_read_guard on storage.objects as restrictive for select to authenticated using(bucket_id<>'mf-clinical' or medfamily_private.mf_storage_access(name));
drop policy if exists mf_v8_storage_insert_guard on storage.objects;
create policy mf_v8_storage_insert_guard on storage.objects as restrictive for insert to authenticated with check(bucket_id<>'mf-clinical' or medfamily_private.mf_storage_edit(name));
drop policy if exists mf_v8_storage_update_guard on storage.objects;
create policy mf_v8_storage_update_guard on storage.objects as restrictive for update to authenticated using(bucket_id<>'mf-clinical' or medfamily_private.mf_storage_edit(name)) with check(bucket_id<>'mf-clinical' or medfamily_private.mf_storage_edit(name));
drop policy if exists mf_v8_storage_delete_guard on storage.objects;
create policy mf_v8_storage_delete_guard on storage.objects as restrictive for delete to authenticated using(bucket_id<>'mf-clinical' or medfamily_private.mf_storage_edit(name));
-- Permitir revocación de accesos familiares a propietarios y administradores globales.
create or replace function medfamily_private.mf_revoke_access_v8(rid uuid)
returns void language plpgsql security definer set search_path='' as $$
declare a public.family_access%rowtype;
begin
 select * into a from public.family_access where id=rid for update;
 if not found or not medfamily_private.mf_is_leader(a.family_id) or a.role='admin' or exists(select 1 from public.families f where f.id=a.family_id and f.owner_id=a.user_id) then raise exception 'No autorizado para revocar este acceso' using errcode='42501'; end if;
 update public.family_access set status='revoked' where id=rid;
 update public.family_member_accounts set status='revoked' where family_id=a.family_id and user_id=a.user_id and status<>'revoked';
 update public.mf_invitations_v2 set status='cancelled' where family_id=a.family_id and status='pending' and (target_user_id=a.user_id or lower(target_email)=(select lower(email) from auth.users where id=a.user_id));
end $$;
create or replace function public.mf_revoke_access_v8(p_access_id uuid) returns void language sql security invoker set search_path='' as $$ select medfamily_private.mf_revoke_access_v8(p_access_id); $$;
create or replace function medfamily_private.mf_directory(fid uuid)
returns table(user_id uuid,code text,username text,email text,account_kind text,confirmed boolean,role text,status text,member_name text)
language sql stable security definer set search_path='' as $$
 select a.user_id,a.code,a.username,u.email,case when fid is null and exists(select 1 from medfamily_private.mf_global_admins g where g.user_id=u.id and lower(u.email)='sistemasp69@gmail.com') then 'principal' when fid is null and exists(select 1 from medfamily_private.mf_local_admin_requests r where r.user_id=u.id and r.status='approved' and r.requested_email=lower(u.email) and u.email_confirmed_at is not null) then 'local' else a.account_kind end,u.email_confirmed_at is not null,
 case when fid is not null and f.owner_id=u.id then 'admin' else x.role end,
 case when fid is not null and f.owner_id=u.id then 'active' else x.status end,m.full_name
 from public.mf_accounts a join auth.users u on u.id=a.user_id
 left join public.families f on f.id=fid
 left join public.family_access x on x.family_id=fid and x.user_id=u.id
 left join public.family_member_accounts l on l.family_id=fid and l.user_id=u.id and l.status<>'revoked'
 left join public.family_members m on m.id=l.member_id
 where medfamily_private.mf_email_verified() and
 ((fid is null and medfamily_private.mf_is_global_admin()) or
 (fid is not null and (medfamily_private.mf_is_global_admin() or medfamily_private.mf_is_leader(fid))
 and (x.id is not null or f.owner_id=u.id))) order by a.username;
$$;

-- No ampliar compartición de documentos a miembros; la auditoría de lectura sigue disponible.
do $$ declare sig text; begin
 foreach sig in array array['mf_is_principal_admin()','mf_is_local_admin()','mf_local_admin_request()','mf_local_admin_status()','mf_local_admin_list()','mf_local_admin_decide(uuid,text)','mf_family_roster(uuid)','mf_storage_edit(text)','mf_revoke_access_v8(uuid)'] loop
  execute 'revoke all on function medfamily_private.'||sig||' from public,anon,authenticated';
  execute 'grant execute on function medfamily_private.'||sig||' to authenticated';
 end loop;
 foreach sig in array array['mf_local_admin_request()','mf_local_admin_status()','mf_local_admin_list()','mf_local_admin_decide(uuid,text)','mf_family_roster(uuid)','mf_revoke_access_v8(uuid)'] loop
  execute 'revoke all on function public.'||sig||' from public,anon,authenticated';
  execute 'grant execute on function public.'||sig||' to authenticated';
 end loop;
end $$;
commit;
