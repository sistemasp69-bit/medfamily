-- MedFamily V8.1. Ejecutar únicamente después de 09.
begin;
do $$ begin
 if to_regclass('medfamily_private.mf_local_admin_requests') is null then raise exception 'Aplica primero 09 de MedFamily'; end if;
end $$;

-- Mantener los registros anteriores y añadir reportes clínicos y comprobantes de recordatorios.
alter table public.mf_clinical_events drop constraint if exists mf_clinical_events_kind_check;
alter table public.mf_clinical_events add constraint mf_clinical_events_kind_check
 check(kind in ('diagnosis','allergy','history','surgery','study','prescription','appointment','report','reminder_note'));
create unique index if not exists mf_event_member_unique_v81 on public.mf_clinical_events(id,member_id);
create table if not exists public.mf_clinical_attachments (
 id uuid primary key default gen_random_uuid(),
 event_id uuid not null,
 member_id uuid not null,
 file_path text not null,
 original_name text not null check(char_length(original_name) between 1 and 255),
 mime_type text not null check(mime_type in ('application/pdf','image/png','image/jpeg','application/dicom')),
 size_bytes bigint check(size_bytes is null or size_bytes between 1 and 52428800),
 created_at timestamptz not null default now(),
 constraint mf_attach_event_member_v81 foreign key(event_id,member_id) references public.mf_clinical_events(id,member_id) on delete cascade,
 constraint mf_attach_patient_path_v81 check(split_part(file_path,'/',1)=member_id::text and file_path !~ '(^|/)\.\.(/|$)' and length(file_path)<=500),
 unique(event_id,file_path)
);
create index if not exists mf_attachment_member_v81 on public.mf_clinical_attachments(member_id,event_id);
alter table public.mf_clinical_attachments enable row level security;
revoke all on public.mf_clinical_attachments from public,anon,authenticated;
grant select,insert on public.mf_clinical_attachments to authenticated;
drop policy if exists mf_attachment_read_v81 on public.mf_clinical_attachments;
create policy mf_attachment_read_v81 on public.mf_clinical_attachments for select to authenticated using(medfamily_private.clinic_access(member_id));
drop policy if exists mf_attachment_insert_v81 on public.mf_clinical_attachments;
create policy mf_attachment_insert_v81 on public.mf_clinical_attachments for insert to authenticated with check(medfamily_private.clinic_owner(member_id));
-- Importar referencias de la versión anterior, sin mover ni borrar archivos.
insert into public.mf_clinical_attachments(event_id,member_id,file_path,original_name,mime_type)
select id,member_id,file_path,left(coalesce(nullif(details->>'Archivo original',''),regexp_replace(file_path,'^.*/','')),255),
 case when lower(file_path) like '%.pdf' then 'application/pdf' when lower(file_path) like '%.png' then 'image/png' when lower(file_path) like '%.dcm' or lower(file_path) like '%.dicom' then 'application/dicom' else 'image/jpeg' end
from public.mf_clinical_events where file_path is not null and split_part(file_path,'/',1)=member_id::text
on conflict(event_id,file_path) do nothing;

-- Registrar el evento y sus referencias de archivos juntos, con RLS del usuario.
create or replace function public.mf_save_event_v81(p_id uuid,p_member_id uuid,p_kind text,p_title text,p_event_at timestamptz,p_details jsonb,p_linked_event uuid,p_files jsonb)
returns uuid language plpgsql security invoker set search_path='' as $$
declare eid uuid; first_path text; f jsonb;
begin
 if not medfamily_private.clinic_owner(p_member_id) then raise exception 'No autorizado para editar esta ficha' using errcode='42501'; end if;
 if p_files is null or jsonb_typeof(p_files)<>'array' or jsonb_array_length(p_files)>10 then raise exception 'Seleccione hasta diez archivos por operación'; end if;
 first_path:=p_files->0->>'file_path';
 if p_id is null then
  insert into public.mf_clinical_events(member_id,kind,title,event_at,details,linked_event,file_path)
  values(p_member_id,p_kind,p_title,p_event_at,p_details,p_linked_event,first_path) returning id into eid;
 else
  update public.mf_clinical_events set title=p_title,event_at=p_event_at,details=p_details,linked_event=p_linked_event,file_path=coalesce(file_path,first_path)
   where id=p_id and member_id=p_member_id and kind=p_kind returning id into eid;
  if eid is null then raise exception 'Registro no disponible'; end if;
 end if;
 for f in select value from jsonb_array_elements(p_files) loop
  insert into public.mf_clinical_attachments(event_id,member_id,file_path,original_name,mime_type,size_bytes)
  values(eid,p_member_id,f->>'file_path',f->>'original_name',f->>'mime_type',(f->>'size_bytes')::bigint);
 end loop;
 return eid;
end $$;
revoke all on function public.mf_save_event_v81(uuid,uuid,text,text,timestamptz,jsonb,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.mf_save_event_v81(uuid,uuid,text,text,timestamptz,jsonb,uuid,jsonb) to authenticated;

-- Solo administradores globales (principal y locales aprobados) pueden crear familias.
drop policy if exists mf_create_global_only_v81 on public.families;
create policy mf_create_global_only_v81 on public.families as restrictive for insert to authenticated with check(medfamily_private.mf_is_global_admin());
-- Seleccionar una cuenta confirmada sin familia propia. El administrador global le concede
-- únicamente el rol familiar, nunca un rol global. La reserva V7.1 protege la concurrencia.
create or replace function medfamily_private.mf_create_family_v81(n text, uid uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare fid uuid;
begin
 if not medfamily_private.mf_is_global_admin() then raise exception 'Solo la administración global puede crear familias' using errcode='42501'; end if;
 if n is null or length(trim(n)) not between 2 and 100 then raise exception 'Nombre inválido'; end if;
 if not exists(select 1 from auth.users u where u.id=uid and u.email_confirmed_at is not null and not coalesce(u.is_anonymous,false)) then raise exception 'El titular debe confirmar su correo'; end if;
 if exists(select 1 from medfamily_private.mf_global_admins a where a.user_id=uid)
  or exists(select 1 from medfamily_private.mf_local_admin_requests r where r.user_id=uid and r.status='approved') then
   raise exception 'Selecciona una cuenta familiar, no un administrador global';
 end if;
 if exists(select 1 from public.families where owner_id=uid) then raise exception 'Esa cuenta ya tiene una familia propia'; end if;
 perform medfamily_private.mf_ensure_account(uid);
 update public.mf_accounts set account_kind='leader' where user_id=uid;
 insert into public.families(name,owner_id) values(trim(n),uid) returning id into fid;
 return fid;
end $$;
revoke all on function medfamily_private.mf_create_family_v81(text,uuid) from public,anon,authenticated;
grant execute on function medfamily_private.mf_create_family_v81(text,uuid) to authenticated;
create or replace function public.mf_create_family_v81(p_name text,p_owner_id uuid)
returns uuid language sql security invoker set search_path='' as $$ select medfamily_private.mf_create_family_v81(p_name,p_owner_id); $$;
revoke all on function public.mf_create_family_v81(text,uuid) from public,anon,authenticated;
grant execute on function public.mf_create_family_v81(text,uuid) to authenticated;
commit;
