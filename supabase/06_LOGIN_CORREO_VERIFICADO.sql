-- MEDFAMILY: acceso por correo confirmado y contrasena, sin TOTP obligatorio.
-- Ejecutar SOLO en la base MedFamily EXISTENTE (despues de 01, 03 y 04).
-- Antes: Authentication > Sign In / Providers > Confirm email: ON.
-- No borra factores, usuarios, familias ni registros clinicos.
-- Conserva RLS, roles, USING, WITH CHECK y controles de propiedad.
-- Si hay una variante no reconocida, la transaccion falla sin aplicar los cambios.
begin;

do $$
begin
  if to_regclass('public.families') is null
    or to_regclass('public.family_members') is null
    or to_regclass('public.family_access') is null
    or to_regclass('public.family_member_accounts') is null
    or to_regclass('public.mf_clinical_events') is null
    or to_regclass('public.mf_notification_preferences') is null then
    raise exception 'Proyecto incorrecto o migraciones 01/03/04 incompletas. No continuar.';
  end if;
end $$;

create schema if not exists medfamily_private;
revoke all on schema medfamily_private from public, anon;
grant usage on schema medfamily_private to authenticated;

-- Comprobar en Auth la confirmacion de la cuenta de la sesion actual.
-- No confiar en metadatos que el usuario puede editar.
create or replace function medfamily_private.mf_email_verified()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from auth.users u
    where u.id = (select auth.uid())
      and u.email is not null
      and u.email_confirmed_at is not null
      and not coalesce(u.is_anonymous, false)
  );
$$;
revoke all on function medfamily_private.mf_email_verified() from public, anon, authenticated;
grant execute on function medfamily_private.mf_email_verified() to authenticated;

-- Transformar solo comparaciones exactas de AAL2 de MedFamily.
-- Abarca las definiciones instaladas con private y medfamily_private,
-- sin reemplazar las funciones por versiones que puedan perder permisos locales.
create temporary table mf_mfa_migration_guard (id integer) on commit drop;

create or replace function pg_temp.mf_replace_mfa_gate(source text)
returns text language plpgsql as $fn$
declare
  s text := source;
  jwt text := $rx$auth[.]jwt[(][[:space:]]*[)][[:space:]]*->>[[:space:]]*'aal'(::text)?$rx$;
  subq text;
  operand text;
  target text := $rx$'aal2'(::text)?$rx$;
begin
  if s is null then return null; end if;
  -- pg_policies puede presentar el SELECT con parentesis y un alias.
  subq := '[(][[:space:]]*select[[:space:]]+([(][[:space:]]*' || jwt ||
    '[[:space:]]*[)]|' || jwt ||
    ')([[:space:]]+as[[:space:]]+"[^"]+")?[[:space:]]*[)]';
  operand := '(' || subq || '|[(][[:space:]]*' || jwt ||
    '[[:space:]]*[)]|' || jwt || ')';

  -- Negaciones con COALESCE o comparacion directa.
  s := regexp_replace(s,
    'coalesce[(][[:space:]]*' || operand || '[[:space:]]*,[[:space:]]*' ||
    $rx$''(::text)?[[:space:]]*[)][[:space:]]*(<>|!=)[[:space:]]*$rx$ || target,
    '(not medfamily_private.mf_email_verified())','gi');
  s := regexp_replace(s, operand ||
    '[[:space:]]*(<>|!=)[[:space:]]*' || target,
    '(not medfamily_private.mf_email_verified())','gi');
  -- Comparaciones positivas. Las clausulas de identidad/propietario se conservan.
  s := regexp_replace(s, operand || '[[:space:]]*=[[:space:]]*' || target,
    'medfamily_private.mf_email_verified()','gi');

  -- Actualizar solamente los mensajes conocidos.
  s := replace(s, 'Se requiere MFA AAL2', 'Confirma tu correo electronico');
  s := replace(s, 'Se requiere autenticación MFA (AAL2).', 'Confirma tu correo electronico.');
  s := replace(s, 'Verifica MFA', 'Confirma tu correo electronico');
  s := replace(s, 'Se requiere MFA', 'Confirma tu correo electronico');

  if s ~* 'aal2' then
    raise exception 'Se encontro una condicion AAL2 no reconocida. No se aplicara la migracion.';
  end if;
  return s;
end
$fn$;

do $do$
declare r record; old_def text; new_def text; q text; w text; cmd text;
  changed_functions integer := 0; changed_policies integer := 0;
begin
  -- Previo: exigir que RLS siga activo para las tablas conocidas.
  if exists (
    select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relkind in ('r','p')
      and (c.relname in ('families','family_members','family_access',
        'family_member_accounts','clinical_consents') or left(c.relname,3)='mf_')
      and not c.relrowsecurity
  ) then
    raise exception 'Una tabla MedFamily no tiene RLS. Revisar antes de continuar.';
  end if;

  for r in
    select p.oid, n.nspname, p.proname
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where p.prokind='f'
      and (n.nspname='medfamily_private'
           or (n.nspname in ('public','private') and left(p.proname,3)='mf_'))
      and p.prosrc ilike '%aal2%'
  loop
    old_def := pg_get_functiondef(r.oid);
    begin
      new_def := pg_temp.mf_replace_mfa_gate(old_def);
      if new_def = old_def then raise exception 'Comparacion no sustituida'; end if;
      execute new_def;
      changed_functions := changed_functions + 1;
    exception when others then
      raise exception 'No se pudo adaptar %.%: %',r.nspname,r.proname,sqlerrm;
    end;
  end loop;
  for r in
    select * from pg_policies
    where (
      (schemaname='public' and (tablename in ('families','family_members',
        'family_access','family_member_accounts','clinical_consents') or left(tablename,3)='mf_'))
      or (schemaname='storage' and tablename='objects' and left(policyname,3)='mf_')
    )
    and (coalesce(qual,'') ilike '%aal2%' or coalesce(with_check,'') ilike '%aal2%')
  loop
    begin
      q := pg_temp.mf_replace_mfa_gate(r.qual);
      w := pg_temp.mf_replace_mfa_gate(r.with_check);
      cmd := format('ALTER POLICY %I ON %I.%I',r.policyname,r.schemaname,r.tablename);
      if q is not null then cmd := cmd || ' USING (' || q || ')'; end if;
      if w is not null then cmd := cmd || ' WITH CHECK (' || w || ')'; end if;
      execute cmd;
      changed_policies := changed_policies + 1;
    exception when others then
      raise exception 'No se pudo adaptar politica %.%.%: %',r.schemaname,r.tablename,r.policyname,sqlerrm;
    end;
  end loop;
  -- Fallar en vez de ignorar otra puerta AAL2 de MedFamily en los esquemas esperados.
  if exists (
    select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname in ('private','medfamily_private','public')
      and p.prokind='f'
      and (p.prosrc ilike '%aal2%')
      and (p.prosrc ilike '%family_%' or p.prosrc ilike '%mf_%' or n.nspname='medfamily_private')
  ) or exists (
    select 1 from pg_policies where
    ((schemaname='public' and (tablename in ('families','family_members',
       'family_access','family_member_accounts','clinical_consents') or left(tablename,3)='mf_'))
      or (schemaname='storage' and tablename='objects' and
         (policyname ilike '%mf%' or coalesce(qual,'') ilike '%mf-clinical%' or coalesce(with_check,'') ilike '%mf-clinical%')))
    and (coalesce(qual,'') ilike '%aal2%' or coalesce(with_check,'') ilike '%aal2%')
  ) then
    raise exception 'Todavia hay una puerta AAL2 no adaptada. Revisar la definicion.';
  end if;
  raise notice 'Funciones adaptadas: %, politicas adaptadas: %',changed_functions,changed_policies;
end $do$;

drop function pg_temp.mf_replace_mfa_gate(text);

commit;

-- Verificacion estructural (no expone registros personales).
select
  to_regprocedure('medfamily_private.mf_email_verified()') is not null as verificador_correo,
  (select count(*) from pg_policies
     where schemaname='public'
       and (tablename in ('families','family_members','family_access',
          'family_member_accounts','clinical_consents') or left(tablename,3)='mf_')
       and (coalesce(qual,'') ilike '%aal2%' or coalesce(with_check,'') ilike '%aal2%')) as politicas_aal2_pendientes;
