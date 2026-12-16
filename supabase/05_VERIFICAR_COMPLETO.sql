-- Verificación de estructura MedFamily. Solo lectura.
select tablename, rowsecurity
from pg_tables
where schemaname = 'public'
  and tablename in (
    'families','family_members','family_access','family_member_accounts','clinical_consents',
    'mf_caregiver_assignments','mf_clinical_events','mf_reminders','mf_audit','mf_notification_preferences'
  )
order by tablename;

select table_name, column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'public'
  and table_name in ('mf_clinical_events','mf_reminders','mf_audit','mf_notification_preferences')
order by table_name, ordinal_position;

select table_name, column_name, privilege_type, grantee
from information_schema.column_privileges
where table_schema = 'public' and table_name = 'mf_reminders'
order by grantee, privilege_type, column_name;

select schemaname, tablename, policyname, cmd, roles
from pg_policies
where (schemaname = 'public' and tablename like 'mf_%')
   or (schemaname = 'storage' and tablename = 'objects')
order by schemaname, tablename, policyname;

select routine_schema, routine_name, data_type
from information_schema.routines
where routine_schema in ('public','medfamily_private')
  and (routine_name like 'mf_%' or routine_name in ('clinic_access','clinic_owner','clinic_caregiver'))
order by routine_schema, routine_name;

select id, name, public, file_size_limit, allowed_mime_types
from storage.buckets where id = 'mf-clinical';

select count(*) as familias from public.families;
select count(*) as integrantes from public.family_members;
select count(*) as eventos_clinicos from public.mf_clinical_events;
select count(*) as recordatorios from public.mf_reminders;
select count(*) as registros_auditoria from public.mf_audit;
