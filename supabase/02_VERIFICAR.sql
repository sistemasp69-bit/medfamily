-- Consultas de verificación, no escriben datos.
select tablename,rowsecurity from pg_tables where schemaname='public' and tablename in ('families','family_members','family_access','family_member_accounts','clinical_consents') order by tablename;
select tablename,policyname,cmd from pg_policies where schemaname='public' order by tablename,policyname;
select routine_name from information_schema.routines where routine_schema='public' and routine_name like 'mf_%' order by routine_name;
select (select count(*) from public.families) as familias,(select count(*) from public.family_members) as integrantes,(select count(*) from public.family_access) as accesos,(select count(*) from public.family_member_accounts) as vinculos;
A