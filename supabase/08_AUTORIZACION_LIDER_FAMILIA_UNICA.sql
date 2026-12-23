-- MedFamily V7.1: autorización de líderes familiares + una familia propia por cuenta.
-- Ejecutar en la base MedFamily existente, DESPUÉS de 07.
-- No elimina familias, integrantes, documentos ni cuentas existentes.
begin;
do $$
begin
 if to_regclass('public.mf_accounts') is null or to_regprocedure('medfamily_private.mf_is_global_admin()') is null
   or to_regprocedure('medfamily_private.mf_group_creation_guard()') is null then
   raise exception 'Aplica primero la migración 07 de MedFamily.';
 end if;
end $$;

-- Solicitudes privadas. Sólo el administrador general puede emitir un código.
-- El código en texto claro nunca se almacena; únicamente SHA-256 y su caducidad.
create table if not exists medfamily_private.mf_leader_requests (
 user_id uuid primary key references auth.users(id) on delete cascade,
 requested_email text not null,
 state text not null default 'pending' check(state in ('pending','issued','used')),
 requested_at timestamptz not null default now(),
 code_hash text,
 expires_at timestamptz,
 attempts int not null default 0 check(attempts between 0 and 5),
 issued_by uuid references auth.users(id) on delete set null,
 issued_at timestamptz,
 used_at timestamptz
);
alter table medfamily_private.mf_leader_requests enable row level security;
revoke all on medfamily_private.mf_leader_requests from public,anon,authenticated;

-- El tipo de cuenta jamás se concede desde los metadatos editables de Auth.
-- Se preservan los líderes con familias existentes y quienes ya canjearon un código.
create or replace function medfamily_private.mf_ensure_account(uid uuid)
returns void language plpgsql security definer set search_path='' as $$
declare u auth.users%rowtype; c text; prefix text; k text; tries integer:=0;
begin
 if exists(select 1 from public.mf_accounts a where a.user_id=uid) then return; end if;
 select * into u from auth.users where id=uid and email is not null and not coalesce(is_anonymous,false);
 if not found then return; end if;
 prefix:=left(regexp_replace(lower(split_part(u.email,'@',1)), '[^a-z0-9_-]', '', 'g'),45);
 if prefix='' then prefix:='usuario'; end if;
 k:=case when exists(select 1 from public.families f where f.owner_id=uid)
       or exists(select 1 from medfamily_private.mf_leader_requests r where r.user_id=uid and r.state='used')
       then 'leader' else 'member' end;
 loop
   tries:=tries+1;
   if tries>100 then raise exception 'No se pudo asignar un identificador único'; end if;
   c:=upper(substr(replace(gen_random_uuid()::text,'-',''),1,6));
   insert into public.mf_accounts(user_id,code,username,account_kind)
   values(uid,c,prefix||'-'||lower(c),k) on conflict do nothing;
   if exists(select 1 from public.mf_accounts a where a.user_id=uid) then return; end if;
 end loop;
end $$;
revoke all on function medfamily_private.mf_ensure_account(uuid) from public,anon,authenticated;
update public.mf_accounts a set account_kind='leader'
 where a.account_kind<>'leader' and exists(select 1 from public.families f where f.owner_id=a.user_id);
update public.mf_accounts a set account_kind='member'
 where a.account_kind='leader'
 and not exists(select 1 from public.families f where f.owner_id=a.user_id)
 and not exists(select 1 from medfamily_private.mf_leader_requests r where r.user_id=a.user_id and r.state='used')
 and not exists(select 1 from medfamily_private.mf_global_admins g where g.user_id=a.user_id);

-- Una reserva única por propietario evita crear dos familias incluso en paralelo.
-- Las familias antiguas se conservan; sus propietarios ya ocupan una reserva.
create table if not exists medfamily_private.mf_family_reservations (
 owner_id uuid primary key references auth.users(id) on delete cascade,
 reserved_at timestamptz not null default now()
);
alter table medfamily_private.mf_family_reservations enable row level security;
revoke all on medfamily_private.mf_family_reservations from public,anon,authenticated;
-- Evitar escrituras simultáneas mientras se sustituye el guardián.
lock table public.families in share row exclusive mode;
insert into medfamily_private.mf_family_reservations(owner_id)
 select distinct owner_id from public.families where owner_id is not null on conflict do nothing;
create or replace function medfamily_private.mf_group_creation_guard()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' then
   if new.owner_id is distinct from old.owner_id then
     raise exception 'No es posible transferir la propiedad de una familia desde esta operación' using errcode='42501';
   end if;
   return new;
 end if;
 if auth.uid() is not null and (not medfamily_private.mf_email_verified() or new.owner_id is distinct from auth.uid()) then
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
drop trigger if exists mf_group_creation_v7 on public.families;
drop trigger if exists mf_group_creation_v71 on public.families;
create trigger mf_group_creation_v71 before insert or update of owner_id on public.families
 for each row execute function medfamily_private.mf_group_creation_guard();
create or replace function medfamily_private.mf_release_family_reservation()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 delete from medfamily_private.mf_family_reservations r
 where r.owner_id=old.owner_id and not exists(select 1 from public.families f where f.owner_id=old.owner_id);
 return old;
end $$;
drop trigger if exists mf_release_family_reservation_v71 on public.families;
create trigger mf_release_family_reservation_v71 after delete on public.families
 for each row execute function medfamily_private.mf_release_family_reservation();
revoke all on function medfamily_private.mf_group_creation_guard(),medfamily_private.mf_release_family_reservation() from public,anon,authenticated;

-- Estado del solicitante: nunca devuelve el código ni su hash.
create or replace function medfamily_private.mf_leader_request_status()
returns jsonb language plpgsql security definer set search_path='' as $$
declare r medfamily_private.mf_leader_requests%rowtype; st text; addr text;
begin
 if not medfamily_private.mf_email_verified() then raise exception 'Confirma tu correo' using errcode='42501'; end if;
 select * into r from medfamily_private.mf_leader_requests where user_id=auth.uid();
 if not found then return jsonb_build_object('state','none'); end if;
 select lower(email) into addr from auth.users where id=auth.uid();
 if r.state<>'used' and r.requested_email is distinct from addr then return jsonb_build_object('state','none'); end if;
 st:=case when r.state='issued' and (r.expires_at<=now() or r.attempts>=5) then 'expired' else r.state end;
 return jsonb_build_object('state',st,'expires_at',r.expires_at,'attempts_remaining',5-r.attempts);
end $$;
create or replace function medfamily_private.mf_request_leader()
returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); addr text;
begin
 if not medfamily_private.mf_email_verified() then raise exception 'Confirma tu correo' using errcode='42501'; end if;
 perform medfamily_private.mf_ensure_account(me);
 if not exists(select 1 from public.mf_accounts a where a.user_id=me and a.account_kind='member') then
   raise exception 'Tu cuenta ya está autorizada como líder';
 end if;
 select lower(email) into addr from auth.users where id=me;
 insert into medfamily_private.mf_leader_requests(user_id,requested_email) values(me,addr)
 on conflict(user_id) do update set requested_email=excluded.requested_email,state='pending',
   requested_at=now(),code_hash=null,expires_at=null,attempts=0,issued_by=null,issued_at=null
 where mf_leader_requests.state<>'used' and mf_leader_requests.requested_email is distinct from excluded.requested_email;
 return medfamily_private.mf_leader_request_status();
end $$;

-- La solicitud visible en el panel general queda ligada a la cuenta y correo confirmado.
create or replace function medfamily_private.mf_list_leader_requests()
returns table(user_id uuid,email text,username text,state text,requested_at timestamptz,expires_at timestamptz)
language sql stable security definer set search_path='' as $$
 select r.user_id,r.requested_email,a.username,
 case when r.state='issued' and (r.expires_at<=now() or r.attempts>=5) then 'expired' else r.state end,
 r.requested_at,r.expires_at
 from medfamily_private.mf_leader_requests r join public.mf_accounts a on a.user_id=r.user_id
 join auth.users u on u.id=r.user_id
 where medfamily_private.mf_is_global_admin()
 and u.email_confirmed_at is not null and not coalesce(u.is_anonymous,false)
 and lower(u.email)=r.requested_email
 order by r.requested_at desc,r.user_id;
$$;
create or replace function medfamily_private.mf_issue_leader_code(target uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r medfamily_private.mf_leader_requests%rowtype; secret_code text; until_at timestamptz; addr text;
begin
 if not medfamily_private.mf_is_global_admin() then raise exception 'Solo el administrador general emite códigos' using errcode='42501'; end if;
 select * into r from medfamily_private.mf_leader_requests where user_id=target for update;
 if not found or r.state='used' then raise exception 'Solicitud no disponible'; end if;
 select lower(email) into addr from auth.users where id=target and email_confirmed_at is not null and not coalesce(is_anonymous,false);
 if addr is null or addr is distinct from r.requested_email
  or not exists(select 1 from public.mf_accounts a where a.user_id=target and a.account_kind='member') then
    raise exception 'El solicitante ya no puede recibir un código';
 end if;
 secret_code:=upper(substr(replace(gen_random_uuid()::text,'-',''),1,12));
 until_at:=clock_timestamp()+interval '30 minutes';
 update medfamily_private.mf_leader_requests set state='issued',code_hash=encode(sha256(convert_to(secret_code,'UTF8')),'hex'),
   expires_at=until_at,attempts=0,issued_by=auth.uid(),issued_at=clock_timestamp() where user_id=target;
 return jsonb_build_object('code',secret_code,'expires_at',until_at,'email',addr);
end $$;
create or replace function medfamily_private.mf_redeem_leader_code(input_code text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); r medfamily_private.mf_leader_requests%rowtype; addr text; normalized text:=upper(trim(coalesce(input_code,'')));
begin
 if not medfamily_private.mf_email_verified() then raise exception 'Confirma tu correo' using errcode='42501'; end if;
 select * into r from medfamily_private.mf_leader_requests where user_id=me for update;
 if not found or r.state<>'issued' then return jsonb_build_object('ok',false,'message','Solicita un código al administrador general.'); end if;
 select lower(email) into addr from auth.users where id=me;
 if addr is distinct from r.requested_email or r.expires_at<=clock_timestamp() or r.attempts>=5 then
   return jsonb_build_object('ok',false,'message','Código vencido o bloqueado. Solicita al administrador que genere otro.');
 end if;
 if normalized !~ '^[A-F0-9]{12}$' or encode(sha256(convert_to(normalized,'UTF8')),'hex') is distinct from r.code_hash then
   update medfamily_private.mf_leader_requests set attempts=attempts+1 where user_id=me;
   return jsonb_build_object('ok',false,'message','Código incorrecto. Intentos restantes: '||(4-r.attempts)::text);
 end if;
 update public.mf_accounts set account_kind='leader' where user_id=me;
 update medfamily_private.mf_leader_requests set state='used',code_hash=null,used_at=clock_timestamp() where user_id=me;
 return jsonb_build_object('ok',true,'message','Autorización de administrador familiar activada.');
end $$;

-- RPC con invocador en public; las comprobaciones privilegiadas quedan en el esquema privado.
create or replace function public.mf_leader_request_status() returns jsonb language sql security invoker set search_path='' as $$ select medfamily_private.mf_leader_request_status(); $$;
create or replace function public.mf_request_leader() returns jsonb language sql security invoker set search_path='' as $$ select medfamily_private.mf_request_leader(); $$;
create or replace function public.mf_list_leader_requests() returns table(user_id uuid,email text,username text,state text,requested_at timestamptz,expires_at timestamptz) language sql security invoker set search_path='' as $$ select * from medfamily_private.mf_list_leader_requests(); $$;
create or replace function public.mf_issue_leader_code(p_user_id uuid) returns jsonb language sql security invoker set search_path='' as $$ select medfamily_private.mf_issue_leader_code(p_user_id); $$;
create or replace function public.mf_redeem_leader_code(p_code text) returns jsonb language sql security invoker set search_path='' as $$ select medfamily_private.mf_redeem_leader_code(p_code); $$;
do $$ declare sig text; s text; begin
 foreach sig in array array['mf_leader_request_status()','mf_request_leader()','mf_list_leader_requests()','mf_issue_leader_code(uuid)','mf_redeem_leader_code(text)'] loop
   foreach s in array array['public','medfamily_private'] loop
     execute 'revoke all on function '||s||'.'||sig||' from public,anon,authenticated';
     execute 'grant execute on function '||s||'.'||sig||' to authenticated';
   end loop;
 end loop;
end $$;
commit;
