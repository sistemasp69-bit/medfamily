-- MedFamily V7. Ejecutar DESPUÉS de 06, en el proyecto MedFamily existente.
-- No elimina usuarios, familias, documentos ni factores de autenticación.
begin;
do $$
begin
 if to_regprocedure('medfamily_private.mf_email_verified()') is null
 or to_regclass('public.mf_clinical_events') is null
 or to_regclass('public.family_member_accounts') is null then
   raise exception 'Aplica primero las migraciones 01, 03, 04 y 06 de MedFamily';
 end if;
 if (select count(*) from auth.users where lower(email)='sistemasp69@gmail.com' and email_confirmed_at is not null and not coalesce(is_anonymous,false)) <> 1 then
   raise exception 'Confirma primero la cuenta exacta sistemasp69@gmail.com en Authentication > Users. No se aplicó ningún cambio.';
 end if;
end $$;

create table if not exists medfamily_private.mf_global_admins (
 user_id uuid primary key references auth.users(id) on delete cascade
);
alter table medfamily_private.mf_global_admins enable row level security;
revoke all on medfamily_private.mf_global_admins from public,anon,authenticated;
insert into medfamily_private.mf_global_admins(user_id)
select id from auth.users where lower(email)='sistemasp69@gmail.com' and email_confirmed_at is not null
on conflict do nothing;
create or replace function medfamily_private.mf_is_global_admin()
returns boolean language sql stable security definer set search_path='' as $$
 select medfamily_private.mf_email_verified() and exists(
 select 1 from medfamily_private.mf_global_admins a join auth.users u on u.id=a.user_id
 where a.user_id=auth.uid() and lower(u.email)='sistemasp69@gmail.com');
$$;
create or replace function medfamily_private.mf_is_leader(fid uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select medfamily_private.mf_email_verified() and exists(select 1 from public.families f where f.id=fid and f.owner_id=auth.uid());
$$;

create table if not exists public.mf_accounts (
 user_id uuid primary key references auth.users(id) on delete cascade,
 code text not null unique check(code ~ '^[A-Z0-9]{6}$'),
 username text not null unique check(username ~ '^[a-z0-9_-]{7,64}$'),
 account_kind text not null check(account_kind in ('leader','member')),
 created_at timestamptz not null default now()
);
alter table public.mf_accounts enable row level security;
revoke all on public.mf_accounts from public,anon,authenticated;
grant select on public.mf_accounts to authenticated;
drop policy if exists mf_account_this on public.mf_accounts;
create policy mf_account_this on public.mf_accounts for select to authenticated
using (medfamily_private.mf_email_verified() and (user_id=auth.uid() or medfamily_private.mf_is_global_admin()));

create or replace function medfamily_private.mf_ensure_account(uid uuid)
returns void language plpgsql security definer set search_path='' as $$
declare u auth.users%rowtype; c text; prefix text; k text; tries integer:=0;
begin
 if exists(select 1 from public.mf_accounts a where a.user_id=uid) then return; end if;
 select * into u from auth.users where id=uid and email is not null and not coalesce(is_anonymous,false);
 if not found then return; end if;
 prefix:=left(regexp_replace(lower(split_part(u.email,'@',1)), '[^a-z0-9_-]', '', 'g'),45);
 if prefix='' then prefix:='usuario'; end if;
 k:=case when exists(select 1 from public.families f where f.owner_id=uid) then 'leader'
         when u.raw_user_meta_data->>'mf_account_kind'='member' then 'member' else 'leader' end;
 loop
   tries:=tries+1;
   if tries>100 then raise exception 'No se pudo asignar un identificador único'; end if;
   c:=upper(substr(replace(gen_random_uuid()::text,'-',''),1,6));
   insert into public.mf_accounts(user_id,code,username,account_kind) values(uid,c,prefix||'-'||lower(c),k)
     on conflict do nothing;
   if exists(select 1 from public.mf_accounts a where a.user_id=uid) then return; end if;
 end loop;
end $$;
-- Identidad de todas las cuentas existentes, sin modificar sus datos de Auth.
do $$ declare u record; begin
 for u in select id from auth.users where email is not null and not coalesce(is_anonymous,false)
 loop perform medfamily_private.mf_ensure_account(u.id); end loop;
end $$;
-- Crear identidad inmediatamente al registrar una cuenta, aun antes de confirmar el correo.
create or replace function medfamily_private.mf_on_registered()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.email is not null and not coalesce(new.is_anonymous,false) then
   perform medfamily_private.mf_ensure_account(new.id);
 end if;
 return new;
end $$;
drop trigger if exists mf_on_registered_v7 on auth.users;
create trigger mf_on_registered_v7 after insert on auth.users for each row execute function medfamily_private.mf_on_registered();

create or replace function medfamily_private.mf_sync_identity()
returns jsonb language plpgsql security definer set search_path='' as $$
declare a public.mf_accounts%rowtype;
begin
 if not medfamily_private.mf_email_verified() then raise exception 'Confirma tu correo' using errcode='42501'; end if;
 perform medfamily_private.mf_ensure_account(auth.uid());
 select * into a from public.mf_accounts where user_id=auth.uid();
 return jsonb_build_object('code',a.code,'username',a.username,'account_kind',a.account_kind,'is_global_admin',medfamily_private.mf_is_global_admin());
end $$;
create or replace function medfamily_private.mf_group_creation_guard()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is not null then
   if not medfamily_private.mf_email_verified() or new.owner_id<>auth.uid()
     or not exists(select 1 from public.mf_accounts a where a.user_id=auth.uid() and a.account_kind='leader') then
       raise exception 'Solo una cuenta líder puede crear grupos' using errcode='42501';
   end if;
 end if;
 return new;
end $$;
drop trigger if exists mf_group_creation_v7 on public.families;
create trigger mf_group_creation_v7 before insert on public.families for each row execute function medfamily_private.mf_group_creation_guard();

-- Compatibilidad con instalaciones anteriores sin índice compuesto.
create unique index if not exists mf_family_members_family_id_id_v7 on public.family_members(family_id,id);

create table if not exists public.mf_invitations_v2 (
 id uuid primary key default gen_random_uuid(),
 family_id uuid not null references public.families(id) on delete cascade,
 target_user_id uuid references auth.users(id) on delete cascade,
 target_email text,
 member_id uuid,
 role text not null check(role in ('member','caregiver')),
 status text not null default 'pending' check(status in ('pending','accepted','cancelled')),
 created_at timestamptz not null default now(),
 created_by uuid not null references auth.users(id) on delete cascade,
 check(target_user_id is not null or target_email is not null),
 foreign key(family_id,member_id) references public.family_members(family_id,id) on delete cascade
);
alter table public.mf_invitations_v2 enable row level security;
revoke all on public.mf_invitations_v2 from public,anon,authenticated;
create index if not exists mf_inv_family_v7 on public.mf_invitations_v2(family_id,status);
create index if not exists mf_inv_recipient_v7 on public.mf_invitations_v2(target_user_id,target_email,status);

create or replace function medfamily_private.mf_invite_v2(fid uuid, ident text, recipient_email text, wanted_role text, mid uuid)
returns void language plpgsql security definer set search_path='' as $$
declare target uuid; address text:=nullif(lower(trim(recipient_email)),''); value text:=trim(coalesce(ident,''));
begin
 if not medfamily_private.mf_is_leader(fid) or wanted_role not in ('member','caregiver') then raise exception 'Solo el líder puede invitar' using errcode='42501'; end if;
 -- Serializar invitaciones y aceptación por grupo.
 perform 1 from public.families where id=fid for update;
 if mid is not null and not exists(select 1 from public.family_members m where m.id=mid and m.family_id=fid and m.active) then raise exception 'Ficha no disponible'; end if;
 if wanted_role='caregiver' and mid is null then raise exception 'Selecciona la ficha que cuidará'; end if;
 if address is not null then
   if address !~ '^[^@[:space:]]+@[^@[:space:]]+[.][a-z]{2,}$' or length(address)>254 then raise exception 'Correo completo requerido'; end if;
   select id into target from auth.users where lower(email)=address and not coalesce(is_anonymous,false);
 else
   select a.user_id into target from public.mf_accounts a join auth.users u on u.id=a.user_id
      where (a.code=upper(value) or a.username=lower(value)) and u.email_confirmed_at is not null;
   if target is null then raise exception 'ID o nombre de usuario no disponible; verifica que la cuenta esté confirmada'; end if;
 end if;
 if target=auth.uid() or (address is not null and exists(select 1 from auth.users u where u.id=auth.uid() and lower(u.email)=address)) then raise exception 'No puedes invitarte a ti mismo'; end if;
 if target is not null and exists(select 1 from public.family_access a where a.family_id=fid and a.user_id=target and a.status='active' and a.role<>wanted_role) then raise exception 'Ya tiene otro rol. Revoca el acceso anterior antes de cambiarlo'; end if;
 if exists(select 1 from public.mf_invitations_v2 i where i.family_id=fid and i.status='pending' and i.role=wanted_role
          and i.member_id is not distinct from mid and ((target is not null and i.target_user_id=target) or (address is not null and i.target_email=address))) then raise exception 'Ya existe esta invitación pendiente'; end if;
 insert into public.mf_invitations_v2(family_id,target_user_id,target_email,member_id,role,created_by)
 values(fid,target,address,mid,wanted_role,auth.uid());
end $$;

create or replace function medfamily_private.mf_invite_decide_v2(rid uuid, decision text)
returns void language plpgsql security definer set search_path='' as $$
declare i public.mf_invitations_v2%rowtype; me uuid:=auth.uid(); addr text; a public.family_access%rowtype;
begin
 if not medfamily_private.mf_email_verified() then raise exception 'Confirma tu correo' using errcode='42501'; end if;
 select * into i from public.mf_invitations_v2 where id=rid;
 if not found then raise exception 'Invitación no disponible'; end if;
 perform 1 from public.families where id=i.family_id for update;
 select * into i from public.mf_invitations_v2 where id=rid for update;
 if not found or i.status<>'pending' then raise exception 'Invitación no disponible'; end if;
 select lower(email) into addr from auth.users where id=me;
 if decision='cancel' and medfamily_private.mf_is_leader(i.family_id) then
   update public.mf_invitations_v2 set status='cancelled' where id=rid; return;
 end if;
 if not coalesce((i.target_user_id=me or (i.target_user_id is null and i.target_email=addr)) and (i.target_email is null or i.target_email=addr),false) then raise exception 'Invitación no autorizada' using errcode='42501'; end if;
 if decision='reject' then update public.mf_invitations_v2 set status='cancelled' where id=rid; return; end if;
 if decision<>'accept' then raise exception 'Operación no válida'; end if;
 if i.member_id is not null and not exists(select 1 from public.family_members m where m.id=i.member_id and m.family_id=i.family_id and m.active) then raise exception 'Ficha no disponible'; end if;
 select * into a from public.family_access where family_id=i.family_id and user_id=me for update;
 if found and a.status='active' and a.role<>i.role then raise exception 'Ya tienes otro rol en este grupo'; end if;
 if found and a.status='revoked' then delete from public.mf_caregiver_assignments c using public.family_members m where m.id=c.member_id and m.family_id=i.family_id and c.user_id=me; end if;
 insert into public.family_access(family_id,user_id,role,status) values(i.family_id,me,i.role,'active')
   on conflict(family_id,user_id) do update set role=excluded.role,status='active';
 if i.member_id is not null and i.role='member' then
   if exists(select 1 from public.family_member_accounts l where l.family_id=i.family_id and l.status<>'revoked'
      and ((l.user_id=me and l.member_id<>i.member_id) or (l.member_id=i.member_id and l.user_id<>me))) then
      raise exception 'La ficha o cuenta ya tiene otro vínculo activo. El líder debe revocarlo primero';
   end if;
   update public.family_member_accounts set status='verified',verified_at=now()
     where family_id=i.family_id and member_id=i.member_id and user_id=me and status<>'revoked';
   if not found then insert into public.family_member_accounts(family_id,member_id,user_id,status,verified_at)
     values(i.family_id,i.member_id,me,'verified',now()); end if;
 elsif i.member_id is not null and i.role='caregiver' then
   insert into public.mf_caregiver_assignments(member_id,user_id) values(i.member_id,me) on conflict do nothing;
 end if;
 update public.mf_invitations_v2 set status='accepted',target_user_id=me where id=rid;
end $$;

-- La revocación del acceso al grupo también retira asignaciones de cuidador.
create or replace function medfamily_private.mf_clear_revoked_caregiver()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status='revoked' or (old.role='caregiver' and new.role<>'caregiver') then
  delete from public.mf_caregiver_assignments c using public.family_members m
   where c.member_id=m.id and m.family_id=new.family_id and c.user_id=new.user_id;
 end if;
 return new;
end $$;
drop trigger if exists mf_clear_revoked_caregiver_v7 on public.family_access;
create trigger mf_clear_revoked_caregiver_v7 after update of status,role on public.family_access for each row execute function medfamily_private.mf_clear_revoked_caregiver();
revoke all on function medfamily_private.mf_clear_revoked_caregiver() from public,anon,authenticated;

-- Nombres de grupo y ficha; solo destinatarios, líderes y administrador general.
create or replace function medfamily_private.mf_list_invites()
returns table(id uuid,family_id uuid,family_name text,member_name text,recipient text,role text,status text,incoming boolean,created_at timestamptz)
language sql stable security definer set search_path='' as $$
 select i.id,i.family_id,f.name,m.full_name,coalesce(a.username,i.target_email,'Cuenta registrada'),i.role,i.status,
 coalesce((i.target_user_id=auth.uid() or (i.target_user_id is null and i.target_email=lower(u.email))) and (i.target_email is null or i.target_email=lower(u.email)),false),i.created_at
 from public.mf_invitations_v2 i join public.families f on f.id=i.family_id
 left join public.family_members m on m.id=i.member_id left join public.mf_accounts a on a.user_id=i.target_user_id
 join auth.users u on u.id=auth.uid()
 where medfamily_private.mf_email_verified() and (medfamily_private.mf_is_global_admin() or f.owner_id=auth.uid()
 or i.target_user_id=auth.uid() or (i.target_user_id is null and i.target_email=lower(u.email)))
 order by i.created_at desc;
$$;
create or replace function medfamily_private.mf_directory(fid uuid)
returns table(user_id uuid,code text,username text,email text,account_kind text,confirmed boolean,role text,status text,member_name text)
language sql stable security definer set search_path='' as $$
 select a.user_id,a.code,a.username,u.email,a.account_kind,u.email_confirmed_at is not null,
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
create or replace function medfamily_private.mf_admin_log_v7(mid uuid, act text, rid uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not medfamily_private.mf_is_global_admin() or act not in ('VIEW_CLINICAL_HISTORY','VIEW_STUDY','EXPORT_HISTORY','EXPORT_EMERGENCY','VIEW_REMINDERS') then raise exception 'No autorizado' using errcode='42501'; end if;
 if not exists(select 1 from public.family_members m where m.id=mid) then raise exception 'Ficha inválida'; end if;
 if rid is not null and not exists(select 1 from public.mf_clinical_events e where e.id=rid and e.member_id=mid) then raise exception 'Registro inválido'; end if;
 insert into public.mf_audit(actor,action,record_id,member_id) values(auth.uid(),'GLOBAL_'||act,rid,mid);
end $$;

-- Permitir lectura global únicamente a la cuenta registrada del administrador.
do $$ declare t text; begin
 foreach t in array array['families','family_members','family_access','family_member_accounts','clinical_consents','mf_clinical_events','mf_reminders','mf_caregiver_assignments','mf_audit','mf_notification_preferences'] loop
   if to_regclass('public.'||t) is not null then
      execute format('alter table public.%I enable row level security',t);
      execute format('grant select on public.%I to authenticated',t);
      execute format('drop policy if exists mf_global_read_v7 on public.%I',t);
      execute format('create policy mf_global_read_v7 on public.%I for select to authenticated using (medfamily_private.mf_is_global_admin())',t);
   end if;
 end loop;
end $$;
drop policy if exists mf_global_storage_read_v7 on storage.objects;
create policy mf_global_storage_read_v7 on storage.objects for select to authenticated
using(bucket_id='mf-clinical' and medfamily_private.mf_is_global_admin());

-- Interfaces públicas restringidas; la autorización real se verifica en SQL.
create or replace function public.mf_sync_identity() returns jsonb language sql security invoker set search_path='' as $$ select medfamily_private.mf_sync_identity(); $$;
create or replace function public.mf_invite_v2(p_family_id uuid,p_identity text,p_email text,p_role text,p_member_id uuid) returns void language sql security invoker set search_path='' as $$ select medfamily_private.mf_invite_v2(p_family_id,p_identity,p_email,p_role,p_member_id); $$;
create or replace function public.mf_invite_decide_v2(p_invite_id uuid,p_decision text) returns void language sql security invoker set search_path='' as $$ select medfamily_private.mf_invite_decide_v2(p_invite_id,p_decision); $$;
create or replace function public.mf_list_invites() returns table(id uuid,family_id uuid,family_name text,member_name text,recipient text,role text,status text,incoming boolean,created_at timestamptz) language sql security invoker set search_path='' as $$ select * from medfamily_private.mf_list_invites(); $$;
create or replace function public.mf_directory(p_family_id uuid) returns table(user_id uuid,code text,username text,email text,account_kind text,confirmed boolean,role text,status text,member_name text) language sql security invoker set search_path='' as $$ select * from medfamily_private.mf_directory(p_family_id); $$;
create or replace function public.mf_admin_log_v7(p_member_id uuid,p_action text,p_record_id uuid) returns void language sql security invoker set search_path='' as $$ select medfamily_private.mf_admin_log_v7(p_member_id,p_action,p_record_id); $$;

do $$ declare sig text; s text; begin
 foreach sig in array array['mf_is_global_admin()','mf_is_leader(uuid)','mf_sync_identity()','mf_invite_v2(uuid,text,text,text,uuid)','mf_invite_decide_v2(uuid,text)','mf_list_invites()','mf_directory(uuid)','mf_admin_log_v7(uuid,text,uuid)'] loop
   foreach s in array array['public','medfamily_private'] loop
     if to_regprocedure(s||'.'||sig) is not null then
       execute 'revoke all on function '||s||'.'||sig||' from public,anon,authenticated';
       execute 'grant execute on function '||s||'.'||sig||' to authenticated';
     end if;
   end loop;
 end loop;
end $$;
revoke all on function medfamily_private.mf_ensure_account(uuid),medfamily_private.mf_on_registered(),medfamily_private.mf_group_creation_guard() from public,anon,authenticated;
-- Mantener aceptación y revocación de invitaciones antiguas; impedir nuevas por UUID.
do $$ begin
 if to_regprocedure('public.mf_invite_user(uuid,uuid,text)') is not null then execute 'revoke all on function public.mf_invite_user(uuid,uuid,text) from public,anon,authenticated'; end if;
 if to_regprocedure('public.mf_propose_member_link(uuid,uuid,uuid)') is not null then execute 'revoke all on function public.mf_propose_member_link(uuid,uuid,uuid) from public,anon,authenticated'; end if;
end $$;
commit;
