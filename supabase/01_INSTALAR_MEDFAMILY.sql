-- MEDFAMILY: instalación inicial para un proyecto Supabase NUEVO.
-- Ejecutar una sola vez. Solo datos ficticios. No ejecutar en proyectos existentes.
begin;
create schema if not exists medfamily_private;
revoke all on schema medfamily_private from public, anon, authenticated;
grant usage on schema medfamily_private to authenticated;

create table public.families (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id) on delete cascade,
 name text not null check (char_length(trim(name)) between 2 and 100),
 created_at timestamptz not null default now()
);
create table public.family_members (
 id uuid primary key default gen_random_uuid(),
 family_id uuid not null references public.families(id) on delete cascade,
 full_name text not null check(char_length(trim(full_name)) between 2 and 80),
 relationship text not null check(char_length(trim(relationship)) between 2 and 50),
 birth_date date not null check(birth_date <= current_date),
 blood_type text not null default 'Desconocido' check(blood_type in ('Desconocido','O+','O-','A+','A-','B+','B-','AB+','AB-')),
 biological_sex text not null default 'No especificado' check(biological_sex in ('No especificado','Femenino','Masculino','Intersexual')),
 organ_donor text not null default 'No especificado' check(organ_donor in ('No especificado','Sí','No')),
 identification_number text not null default '' check(char_length(identification_number)<=50),
 emergency_contact text not null default '' check(char_length(emergency_contact)<=300),
 active boolean not null default true,
 created_at timestamptz not null default now(),
 unique (family_id,id)
);
create table public.family_access (
 id uuid primary key default gen_random_uuid(),
 family_id uuid not null references public.families(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 role text not null check(role in ('admin','member','caregiver')),
 status text not null default 'pending' check(status in ('pending','active','revoked')),
 created_at timestamptz not null default now(),
 unique(family_id,user_id)
);
create table public.family_member_accounts (
 id uuid primary key default gen_random_uuid(),
 family_id uuid not null,
 member_id uuid not null,
 user_id uuid not null references auth.users(id) on delete cascade,
 status text not null default 'pending' check(status in ('pending','verified','revoked')),
 created_at timestamptz not null default now(),
 verified_at timestamptz,
 foreign key(family_id,member_id) references public.family_members(family_id,id) on delete cascade,
 foreign key(family_id,user_id) references public.family_access(family_id,user_id) on delete cascade
);
create unique index member_link_live on public.family_member_accounts(member_id) where status <> 'revoked';
create unique index account_link_live on public.family_member_accounts(family_id,user_id) where status <> 'revoked';
-- Reservada para el módulo clínico futuro: sin acceso directo de clientes.
create table public.clinical_consents (
 id uuid primary key default gen_random_uuid(),
 family_id uuid not null references public.families(id) on delete cascade,
 subject_user_id uuid not null references auth.users(id) on delete cascade,
 recipient_user_id uuid not null references auth.users(id) on delete cascade,
 scope text not null,
 created_at timestamptz not null default now(),
 check(subject_user_id <> recipient_user_id)
);
create index family_owner_idx on public.families(owner_id);
create index access_user_idx on public.family_access(user_id);
create index link_user_idx on public.family_member_accounts(user_id);
create index member_family_idx on public.family_members(family_id);

alter table public.families enable row level security;
alter table public.family_members enable row level security;
alter table public.family_access enable row level security;
alter table public.family_member_accounts enable row level security;
alter table public.clinical_consents enable row level security;
revoke all on public.families,public.family_members,public.family_access,public.family_member_accounts,public.clinical_consents from public,anon,authenticated;
grant select,insert on public.families to authenticated;
grant update(name) on public.families to authenticated;
grant select,insert on public.family_members to authenticated;
grant update(full_name,relationship,birth_date,blood_type,biological_sex,organ_donor,identification_number,emergency_contact,active) on public.family_members to authenticated;
grant select on public.family_access,public.family_member_accounts to authenticated;

-- Funciones internas no expuestas por PostgREST. No reciben un UID del cliente
-- para identificar al usuario que ejecuta la operación.
create function medfamily_private.owner_of(fid uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce((select auth.jwt()->>'aal')='aal2',false) and exists(select 1 from public.families f where f.id=fid and f.owner_id=(select auth.uid()));
$$;
create function medfamily_private.shared_with(fid uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce((select auth.jwt()->>'aal')='aal2',false) and exists(select 1 from public.family_access a where a.family_id=fid and a.user_id=(select auth.uid()) and a.status='active');
$$;
revoke all on function medfamily_private.owner_of(uuid),medfamily_private.shared_with(uuid) from public,anon,authenticated;
grant execute on function medfamily_private.owner_of(uuid),medfamily_private.shared_with(uuid) to authenticated;
create policy family_read on public.families for select to authenticated using ((select auth.jwt()->>'aal')='aal2' and (owner_id=(select auth.uid()) or medfamily_private.shared_with(id)));
create policy family_insert on public.families for insert to authenticated with check ((select auth.jwt()->>'aal')='aal2' and owner_id=(select auth.uid()));
create policy family_edit on public.families for update to authenticated using ((select auth.jwt()->>'aal')='aal2' and owner_id=(select auth.uid())) with check ((select auth.jwt()->>'aal')='aal2' and owner_id=(select auth.uid()));
create policy member_read on public.family_members for select to authenticated using (medfamily_private.owner_of(family_id));
create policy member_insert on public.family_members for insert to authenticated with check (medfamily_private.owner_of(family_id));
create policy member_update on public.family_members for update to authenticated using (medfamily_private.owner_of(family_id)) with check (medfamily_private.owner_of(family_id));
create policy access_read on public.family_access for select to authenticated using ((select auth.jwt()->>'aal')='aal2' and (user_id=(select auth.uid()) or medfamily_private.owner_of(family_id)));
create policy link_read on public.family_member_accounts for select to authenticated using ((select auth.jwt()->>'aal')='aal2' and (user_id=(select auth.uid()) or medfamily_private.owner_of(family_id)));

create function medfamily_private.access_action(action text, fid uuid, uid uuid, rid uuid, wanted_role text) returns void
language plpgsql security definer set search_path='' as $$
declare me uuid := auth.uid(); a public.family_access%rowtype;
begin
 if me is null or coalesce(auth.jwt()->>'aal','') <> 'aal2' then raise exception 'Se requiere MFA AAL2' using errcode='42501'; end if;
 if action='invite' then
   if not medfamily_private.owner_of(fid) or uid is null or uid=me or wanted_role is null or wanted_role not in ('member','caregiver') then raise exception 'Invitación no autorizada' using errcode='42501'; end if;
   if not exists(select 1 from auth.users u where u.id=uid) then raise exception 'La cuenta no existe'; end if;
   insert into public.family_access(family_id,user_id,role,status) values(fid,uid,wanted_role,'pending')
   on conflict(family_id,user_id) do update set role=excluded.role,status='pending',created_at=now() where family_access.status='revoked';
   if not found then raise exception 'Ya existe una invitación o acceso activo'; end if;
 elsif action in ('accept','revoke') then
   select * into a from public.family_access where id=rid for update;
   if not found then raise exception 'Acceso no disponible'; end if;
   if action='accept' then
     if a.user_id<>me or a.status<>'pending' then raise exception 'Invitación no autorizada' using errcode='42501'; end if;
     update public.family_access set status='active' where id=rid;
   else
     if not medfamily_private.owner_of(a.family_id) then raise exception 'Acceso no autorizado' using errcode='42501'; end if;
     update public.family_access set status='revoked' where id=rid;
     update public.family_member_accounts set status='revoked' where family_id=a.family_id and user_id=a.user_id and status<>'revoked';
   end if;
 else raise exception 'Operación no válida'; end if;
end $$;
create function medfamily_private.link_action(action text, fid uuid, mid uuid, uid uuid, rid uuid) returns void
language plpgsql security definer set search_path='' as $$
declare me uuid := auth.uid(); l public.family_member_accounts%rowtype; a public.family_access%rowtype;
begin
 if me is null or coalesce(auth.jwt()->>'aal','') <> 'aal2' then raise exception 'Se requiere MFA AAL2' using errcode='42501'; end if;
 if action='propose' then
   if not medfamily_private.owner_of(fid) then raise exception 'Vinculación no autorizada' using errcode='42501'; end if;
   select * into a from public.family_access where family_id=fid and user_id=uid for update;
   if not found or a.status<>'active' or a.role<>'member' then raise exception 'La cuenta debe ser miembro activo'; end if;
   if not exists(select 1 from public.family_members m where m.id=mid and m.family_id=fid and m.active) then raise exception 'Ficha no disponible'; end if;
   insert into public.family_member_accounts(family_id,member_id,user_id) values(fid,mid,uid);
 elsif action in ('accept','revoke') then
   -- Bloquear acceso antes que vínculo, mismo orden que revocación de acceso.
   select * into l from public.family_member_accounts where id=rid;
   if not found then raise exception 'Vinculación no disponible'; end if;
   select * into a from public.family_access where family_id=l.family_id and user_id=l.user_id for update;
   select * into l from public.family_member_accounts where id=rid for update;
   if not found then raise exception 'Vinculación no disponible'; end if;
   if action='accept' then
     if l.user_id<>me or l.status<>'pending' or a.status is distinct from 'active' or a.role is distinct from 'member' or not exists(select 1 from public.family_members m where m.id=l.member_id and m.active) then raise exception 'Vinculación no autorizada' using errcode='42501'; end if;
     update public.family_member_accounts set status='verified',verified_at=now() where id=rid;
   else
     if l.user_id<>me and not medfamily_private.owner_of(l.family_id) then raise exception 'Vinculación no autorizada' using errcode='42501'; end if;
     update public.family_member_accounts set status='revoked' where id=rid;
   end if;
 else raise exception 'Operación no válida'; end if;
end $$;
revoke all on function medfamily_private.access_action(text,uuid,uuid,uuid,text),medfamily_private.link_action(text,uuid,uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function medfamily_private.access_action(text,uuid,uuid,uuid,text),medfamily_private.link_action(text,uuid,uuid,uuid,uuid) to authenticated;
-- RPC públicas de privilegio invocador; delegación a funciones internas con autorización.
create function public.mf_invite_user(p_family_id uuid,p_user_id uuid,p_role text) returns void language sql security invoker set search_path='' as $$ select medfamily_private.access_action('invite',p_family_id,p_user_id,null,p_role); $$;
create function public.mf_accept_invite(p_invitation_id uuid) returns void language sql security invoker set search_path='' as $$ select medfamily_private.access_action('accept',null,null,p_invitation_id,null); $$;
create function public.mf_revoke_access(p_access_id uuid) returns void language sql security invoker set search_path='' as $$ select medfamily_private.access_action('revoke',null,null,p_access_id,null); $$;
create function public.mf_propose_member_link(p_family_id uuid,p_member_id uuid,p_user_id uuid) returns void language sql security invoker set search_path='' as $$ select medfamily_private.link_action('propose',p_family_id,p_member_id,p_user_id,null); $$;
create function public.mf_accept_member_link(p_link_id uuid) returns void language sql security invoker set search_path='' as $$ select medfamily_private.link_action('accept',null,null,null,p_link_id); $$;
create function public.mf_revoke_member_link(p_link_id uuid) returns void language sql security invoker set search_path='' as $$ select medfamily_private.link_action('revoke',null,null,null,p_link_id); $$;
revoke all on function public.mf_invite_user(uuid,uuid,text),public.mf_accept_invite(uuid),public.mf_revoke_access(uuid),public.mf_propose_member_link(uuid,uuid,uuid),public.mf_accept_member_link(uuid),public.mf_revoke_member_link(uuid) from public,anon,authenticated;
grant execute on function public.mf_invite_user(uuid,uuid,text),public.mf_accept_invite(uuid),public.mf_revoke_access(uuid),public.mf_propose_member_link(uuid,uuid,uuid),public.mf_accept_member_link(uuid),public.mf_revoke_member_link(uuid) to authenticated;
commit;
