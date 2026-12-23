import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { supabase } from './supabase';
import { allRows, type DirectoryRow } from './IdentityAccess';
import './clinical.css';
import {makeTablePdf,makeZip,safeName,saveBlob} from './clinicalExport';
import { qrMatrix } from './vendor/qr';
import { makeShare } from './Share';
import { decodeDicom, type DecodedDicom } from './dicom';

const db = supabase!;
type EventKind = 'diagnosis' | 'allergy' | 'history' | 'surgery' | 'study' | 'prescription' | 'appointment' | 'report' | 'reminder_note';
type Profile = { id: string; full_name: string; blood_type: string; emergency_contact: string; relationship:string; birth_date:string; biological_sex:string; organ_donor:string; identification_number:string; active:boolean };
type EventRow = { id: string; member_id: string; kind: EventKind; title: string; event_at: string; details: Record<string, string>; file_path: string | null; linked_event: string | null };
type Attachment = {id:string;event_id:string;member_id:string;file_path:string;original_name:string;mime_type:string;size_bytes:number|null;created_at?:string};
type Reminder = { id: string; member_id: string; event_id: string; label: string; due_at: string; done: boolean; created_by?: string | null };
type AuditRow = { id: number; actor: string | null; action: string; record_id: string | null; member_id: string; created_at: string };
type Preview = { url: string; kind: 'pdf' | 'image' | 'dicom'; dicom?: DecodedDicom };

const kinds: Record<EventKind, string> = {
  diagnosis: 'Diagnóstico', allergy: 'Alergia', history: 'Antecedente', surgery: 'Cirugía',
  study: 'Estudio clínico', prescription: 'Receta / tratamiento', appointment: 'Cita médica', report:'Reporte clínico', reminder_note:'Comprobante de recordatorio',
};
const fields: Record<EventKind, string[]> = {
  diagnosis: ['Médico', 'Institución', 'Especialidad', 'Condición aguda o crónica', 'Observaciones'],
  allergy: ['Tipo de alergia', 'Gravedad', 'Reacción'],
  history: ['Tipo personal o familiar', 'Observaciones'],
  surgery: ['Institución', 'Médico', 'Observaciones'],
  study: ['Tipo de estudio', 'Nombre de otro documento', 'Zona anatómica', 'Institución', 'Médico solicitante', 'Observaciones'],
  prescription: ['Principio activo', 'Nombre comercial', 'Dosis', 'Vía', 'Frecuencia', 'Duración', 'Estado', 'Motivo / efectos adversos'],
  appointment: ['Especialidad', 'Centro de salud', 'Profesional', 'Dirección / enlace virtual', 'Costo', 'Motivo', 'Estado'],
  report: ['Tipo de informe','Institución','Profesional','Resultados','Observaciones'],
  reminder_note: ['Tipo de comprobante','Recordatorio','Fecha programada','Observaciones'],
};
const localDate = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const download = (name: string, content: string, mime: string) => {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const a = document.createElement('a'); a.href = url; a.download = name; a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
};
const escapeIcs = (s: string) => s.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/[,;]/g, '\\$&');
const isDicomFile = (file: File) => file.type === 'application/dicom' || /\.(dcm|dicom)$/i.test(file.name);
const fileMime = (file: File) => isDicomFile(file) ? 'application/dicom' : file.type || (/\.pdf$/i.test(file.name)?'application/pdf':/\.png$/i.test(file.name)?'image/png':/\.jpe?g$/i.test(file.name)?'image/jpeg':'');
const fileExtension = (file: File) => isDicomFile(file) ? 'dcm' : file.type === 'application/pdf' ? 'pdf' : file.type === 'image/png' ? 'png' : 'jpg';

export default function Clinical({ familyId, role, auditNames, profileVersion, onChanged, initialPatientId }: { familyId: string; role: string | null; auditNames?:Record<string,string>; profileVersion?:string; onChanged?:()=>Promise<void>;initialPatientId?:string }) {
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [mid, setMid] = useState('');
  const [rows, setRows] = useState<EventRow[]>([]);
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [audit, setAudit] = useState<AuditRow[]>([]);
  const [tab, setTab] = useState('timeline');
  const [attachments,setAttachments]=useState<Attachment[]>([]);
  const [exporting,setExporting]=useState(false);
  const mounted=useRef(true);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  const [kind, setKind] = useState<EventKind>('diagnosis');
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(localDate);
  const [details, setDetails] = useState<Record<string, string>>({});
  const [files, setFiles] = useState<File[]>([]);
  const [fileReset,setFileReset]=useState(0);
  const [edit, setEdit] = useState('');
  const [link, setLink] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [zoom, setZoom] = useState(1);
  const [contrast, setContrast] = useState(100);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [caregiver, setCaregiver] = useState('');
  const [caregiverOptions,setCaregiverOptions]=useState<DirectoryRow[]>([]);
  const [loadedMid,setLoadedMid]=useState('');
  const [schedule, setSchedule] = useState('');
  const [count, setCount] = useState(1);
  const [interval, setIntervalHours] = useState(8);
  const [shared, setShared] = useState<{ link: string; password: string } | null>(null);
  const [notify, setNotify] = useState(false);
  const [emailEnabled, setEmailEnabled] = useState(false);
  const [emailBusy, setEmailBusy] = useState(false);
  const seen = useRef(new Set<string>());
  const current = useRef(mid);
  const dicomCanvas = useRef<HTMLCanvasElement | null>(null);
  current.current = mid;
  const readonly = role === 'caregiver';
  const globalRead = role === 'global_admin';
  const canEdit = role==='admin'||globalRead;
  const profile = profiles.find((p) => p.id === mid);

  useEffect(() => {
    if (readonly) return;
    let live = true;
    allRows<Profile>(() => {
      const q=db.from('family_members').select('id,full_name,blood_type,emergency_contact,relationship,birth_date,biological_sex,organ_donor,identification_number,active').eq('family_id',familyId);
      return (canEdit?q:q.eq('active',true)).order('full_name').order('id');
    }).then(data=>{
      if(!live)return;
      setProfiles(data);
      setMid(old=>data.some(p=>p.id===old)?old:data.find(p=>p.id===(initialPatientId||new URLSearchParams(location.search).get('mf_member')))?.id||data[0]?.id||'');
    }).catch(e=>{if(live)fail(e);});
    if(canEdit) allRows<DirectoryRow>(()=>db.rpc('mf_directory',{p_family_id:familyId}).order('username')).then(d=>{if(live)setCaregiverOptions(d.filter(a=>a.role==='caregiver'&&a.status==='active'));}).catch(e=>{if(live)fail(e);});
    return () => { live = false; };
  }, [familyId, readonly, globalRead, role, profileVersion,initialPatientId]);

  useEffect(() => {
    if (!preview?.dicom || !dicomCanvas.current) return;
    const canvas = dicomCanvas.current;
    canvas.width = preview.dicom.width;
    canvas.height = preview.dicom.height;
    const context = canvas.getContext('2d');
    if (!context) return;
    const image = context.createImageData(preview.dicom.width, preview.dicom.height);
    image.data.set(preview.dicom.rgba);
    context.putImageData(image, 0, 0);
  }, [preview]);

  useEffect(() => {
    if (!notify || typeof Notification === 'undefined') return;
    const tick = () => {
      for (const reminder of reminders) {
        if (!reminder.done && new Date(reminder.due_at).getTime() <= Date.now() && !seen.current.has(reminder.id)) {
          seen.current.add(reminder.id);
          try { new Notification('MedFamily', { body: reminder.label + ': tienes un recordatorio pendiente.' }); } catch { /* El navegador puede bloquear avisos. */ }
        }
      }
    };
    tick();
    const timer = window.setInterval(tick, 15000);
    return () => window.clearInterval(timer);
  }, [notify, reminders]);

  useEffect(() => {
    setLoadedMid(''); setRows([]); setAttachments([]); setReminders([]); setAudit([]); setPreview(null); setShared(null); reset();
    refresh().catch(fail);
    if (canEdit) loadEmailPreference().catch(() => setEmailEnabled(false));
  }, [mid, role]);

  function fail(error: unknown) {
    setMsg(error instanceof Error ? error.message : typeof error === 'object' && error && 'message' in error ? String(error.message) : String(error));
  }

  async function logAction(action: string, recordId: string | null = null, memberId = mid) {
    if (!memberId) return;
    const { error } = await db.rpc(globalRead&&action!=='SHARE_STUDY'?'mf_admin_log_v7':'mf_log_access', { p_member_id: memberId, p_action: action, p_record_id: recordId });
    if (error) { if(globalRead)throw error; console.warn('Auditoría MedFamily no disponible:', error.message); }
  }

  async function refresh() {
    if (readonly) {
      const r = await db.from('mf_reminders').select('id,member_id,event_id,label,due_at,done').order('due_at');
      if (r.error) throw r.error;
      setReminders(r.data || []);
      const memberIds = [...new Set((r.data || []).map((item) => item.member_id as string))];
      await Promise.all(memberIds.map((id) => logAction('VIEW_REMINDERS', null, id)));
      return;
    }
    if (!mid) return;
    await logAction('VIEW_CLINICAL_HISTORY');
    const selected=mid;
    setLoadedMid('');
    const [events, remindersResult, attachmentRows] = await Promise.all([
      allRows<EventRow>(()=>db.from('mf_clinical_events').select('*').eq('member_id',selected).order('event_at',{ascending:false}).order('id')),
      allRows<Reminder>(()=>db.from('mf_reminders').select('id,member_id,event_id,label,due_at,done').eq('member_id',selected).order('due_at').order('id')),
      allRows<Attachment>(()=>db.from('mf_clinical_attachments').select('*').eq('member_id',selected).order('created_at').order('id')),
    ]);
    if (current.current !== selected) return;
    setRows(events);setReminders(remindersResult);setAttachments(attachmentRows);setLoadedMid(selected);
    if (role === 'admin' || globalRead) {
      const auditResult = await allRows<AuditRow>(()=>db.from('mf_audit').select('*').eq('member_id',selected).order('created_at',{ascending:false}).order('id'));
      if(current.current===selected)setAudit(auditResult);
    }
  }

  async function loadEmailPreference() {
    const { data: auth } = await db.auth.getUser();
    if (!auth.user) return;
    const { data, error } = await db.from('mf_notification_preferences').select('email_enabled').eq('user_id', auth.user.id).maybeSingle();
    if (error) throw error;
    setEmailEnabled(Boolean(data?.email_enabled));
  }

  async function setEmailPreference(enabled: boolean) {
    setEmailBusy(true); setMsg('');
    try {
      const { data: auth, error: authError } = await db.auth.getUser();
      if (authError || !auth.user) throw authError || new Error('Inicia sesión nuevamente.');
      const { error } = await db.from('mf_notification_preferences').upsert({ user_id: auth.user.id, email_enabled: enabled }, { onConflict: 'user_id' });
      if (error) throw error;
      setEmailEnabled(enabled);
      setMsg(enabled ? 'Avisos por correo activados. Se enviarán cuando el servicio de correo esté configurado.' : 'Avisos por correo desactivados.');
    } catch (error) { fail(error); }
    finally { setEmailBusy(false); }
  }

  function reset() {
    setEdit(''); setTitle(''); setDate(localDate()); setDetails({}); setFiles([]); setFileReset(n=>n+1); setLink(''); setSchedule(''); setCount(1); setIntervalHours(8);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!mid || !canEdit || busy) return;
    if(kind==='study'&&files.length&&!details['Tipo de estudio']){setMsg('Selecciona el tipo de estudio.');return;}
    if(files.length>10){setMsg('Selecciona hasta diez archivos por operación.');return;}
    if(files.some(f=>!f.size||f.size>52428800||!['application/pdf','image/png','image/jpeg','application/dicom'].includes(fileMime(f)))){setMsg('Cada archivo debe ser PDF, PNG, JPEG o DICOM, de 1 byte a 50 MB.');return;}
    setBusy(true); setMsg('');
    const uploaded:Omit<Attachment,'id'|'event_id'|'member_id'>[]=[];
    let persisted = false;
    let saveAttempted=false;
    let dbRejected=false;
    try {
      for(const file of files){
        const path=mid+'/'+crypto.randomUUID()+'.'+fileExtension(file), mime=fileMime(file);
        const put=await db.storage.from('mf-clinical').upload(path,file,{contentType:mime,upsert:false});
        if(put.error)throw put.error;
        uploaded.push({file_path:path,original_name:file.name.slice(0,255),mime_type:mime,size_bytes:file.size});
      }
      saveAttempted=true;
      const result=await db.rpc('mf_save_event_v81',{
        p_id:edit||null,p_member_id:mid,p_kind:kind,p_title:title.trim(),p_event_at:new Date(date).toISOString(),
        p_details:details,p_linked_event:link||null,p_files:uploaded
      });
      if(result.error){dbRejected=/^[0-9A-Z]{5}$/.test(result.error.code||'');throw result.error;}
      const eventId=result.data as string;
      persisted=true;

      const previous=rows.find(r=>r.id===edit);
      const pending=reminders.filter(r=>r.event_id===edit&&!r.done).sort((a,b)=>a.due_at.localeCompare(b.due_at));
      const priorSchedule=pending[0]?new Date(new Date(pending[0].due_at).getTime()-new Date(pending[0].due_at).getTimezoneOffset()*60000).toISOString().slice(0,16):'';
      const priorInterval=pending.length>1?Math.max(1,Math.min(168,Math.round((new Date(pending[1].due_at).getTime()-new Date(pending[0].due_at).getTime())/3600000))):8;
      const changedSchedule=kind==='prescription'&&(schedule!==priorSchedule||count!==Math.max(1,pending.length)||interval!==priorInterval);
      const changedDate=previous?Math.abs(new Date(previous.event_at).getTime()-new Date(date).getTime())>=60000:true;
      const changedStatus=(previous?.details?.Estado||'')!==(details.Estado||'');
      if(['appointment','prescription'].includes(kind)&&(!edit||changedDate||changedStatus||changedSchedule)){
      const { data: auth, error: authError } = await db.auth.getUser();
      if (authError || !auth.user) throw authError || new Error('No se pudo identificar la cuenta para los recordatorios.');
      if (edit) {
        const removed = await db.from('mf_reminders').delete().eq('event_id', eventId).eq('done', false);
        if (removed.error) throw new Error('Registro guardado, pero no se pudieron actualizar los recordatorios: ' + removed.error.message);
      }
      const status = (details.Estado || '').toLocaleLowerCase('es');
      const terminal = (kind === 'appointment' && ['cancelada', 'concluida'].includes(status)) || (kind === 'prescription' && ['completado', 'suspendido'].includes(status));
      const times: Date[] = [];
      if (!terminal && kind === 'appointment') {
        for (const hours of [48, 24]) {
          const due = new Date(new Date(date).getTime() - hours * 3600000);
          if (due > new Date()) times.push(due);
        }
      }
      if (!terminal && kind === 'prescription' && schedule) {
        for (let i = 0; i < Math.min(365, Math.max(1, count)); i++) times.push(new Date(new Date(schedule).getTime() + i * Math.max(1, interval) * 3600000));
      }
      if (times.length) {
        const inserted = await db.from('mf_reminders').insert(times.map((due) => ({
          member_id: mid, event_id: eventId,
          label: kind === 'appointment' ? 'Recordatorio de cita' : 'Recordatorio de toma',
          due_at: due.toISOString(), created_by: auth.user!.id,
        })));
        if (inserted.error) throw new Error('Registro guardado, pero falló la programación de avisos: ' + inserted.error.message);
      }
      }
      reset(); await refresh(); if(onChanged)await onChanged(); setMsg('Registro guardado en Supabase.');
    } catch (error) {
      if(uploaded.length&&!persisted&&(!saveAttempted||dbRejected))await db.storage.from('mf-clinical').remove(uploaded.map(f=>f.file_path));
      if(persisted){reset();await refresh().catch(()=>{});if(onChanged)await onChanged().catch(()=>{});}
      fail(error);
    } finally { setBusy(false); }
  }

  function associated(row:EventRow):Attachment[]{
    const related=attachments.filter(f=>f.event_id===row.id);
    if(row.file_path&&!related.some(f=>f.file_path===row.file_path))related.push({id:row.id,event_id:row.id,member_id:row.member_id,file_path:row.file_path,original_name:row.details?.['Archivo original']||row.file_path.split('/').pop()||'Archivo',mime_type:'',size_bytes:null});
    return related;
  }
  async function openFile(row: EventRow, f:Attachment) {
    try {
      await logAction('VIEW_STUDY', row.id,row.member_id);
      const signed = await db.storage.from('mf-clinical').createSignedUrl(f.file_path, 120);
      if (signed.error) throw signed.error;
      if (/\.dcm$/i.test(f.file_path)||f.mime_type==='application/dicom') {
        const response = await fetch(signed.data.signedUrl);
        if (!response.ok) throw new Error('No se pudo descargar el DICOM temporal.');
        const dicom = decodeDicom(await response.arrayBuffer());
        if(mounted.current&&current.current===row.member_id)setPreview({ url: signed.data.signedUrl, kind: 'dicom', dicom });
      } else if(mounted.current&&current.current===row.member_id) {
        setPreview({ url: signed.data.signedUrl, kind: f.mime_type==='application/pdf'||/\.pdf$/i.test(f.file_path) ? 'pdf' : 'image' });
      }
      setZoom(1); setContrast(100);
    } catch (error) { fail(error); }
  }
  async function downloadFile(row:EventRow,f:Attachment){
    try{
      await logAction('VIEW_STUDY',row.id,row.member_id);
      const r=await db.storage.from('mf-clinical').download(f.file_path);
      if(r.error)throw r.error;
      if(mounted.current&&current.current===row.member_id)saveBlob(safeName(f.original_name),r.data);
    }catch(e){fail(e);}
  }
  async function share(row: EventRow,f:Attachment) {
    try {
      const signed = await db.storage.from('mf-clinical').createSignedUrl(f.file_path, 600);
      if (signed.error) throw signed.error;
      await logAction('SHARE_STUDY', row.id,row.member_id);
      if(mounted.current&&current.current===row.member_id)setShared(await makeShare(signed.data.signedUrl));
    } catch (error) { fail(error); }
  }
  function attachmentList(row:EventRow){
    const a=associated(row);
    return a.length?<div className="mf-attachments">{a.map(f=><div key={f.id} className="mf-attachment"><div><strong>{f.original_name}</strong><small>{f.mime_type==='application/dicom'?'DICOM':f.file_path.split('.').pop()?.toUpperCase()}{f.size_bytes?' · '+(f.size_bytes/1048576).toFixed(2)+' MB':''}</small></div><div className="mf-inline-actions"><button type="button" onClick={()=>void openFile(row,f)}>Ver</button><button type="button" onClick={()=>void downloadFile(row,f)}>Descargar</button>{canEdit&&<button type="button" onClick={()=>void share(row,f)}>Compartir 10 min</button>}</div></div>)}</div>:<small>Sin archivos adjuntos.</small>;
  }

  async function assignCaregiver() {
    if (!mid || !caregiver.trim()) return;
    const { error } = await db.from('mf_caregiver_assignments').insert({ member_id: mid, user_id: caregiver.trim() });
    if (error) { fail(error); return; }
    setMsg('Cuidador asignado a esta ficha. Debe tener una invitación activa con rol de cuidador.');
    setCaregiver('');
  }

  async function revokeCaregiver() {
    if (!mid || !caregiver.trim()) return;
    const { error } = await db.from('mf_caregiver_assignments').delete().eq('member_id', mid).eq('user_id', caregiver.trim());
    if (error) { fail(error); return; }
    setMsg('Asignación de cuidador retirada.');
    setCaregiver('');
  }

  const inPeriod=(row:EventRow)=>(!from||row.event_at>=new Date(from).toISOString())&&(!to||row.event_at<new Date(to+'T23:59:59.999').toISOString());
  const filtered=(loadedMid===mid?rows:[]).filter(row=>(tab==='timeline'||tab==='reports'||row.kind===tab||(tab==='alerts'&&row.kind==='reminder_note'))&&inPeriod(row));
  const selectedRows=(complete:boolean)=>complete?rows:rows.filter(inPeriod);
  const detailText=(row:EventRow)=>Object.entries(row.details||{}).map(([k,v])=>k+': '+v).join('\n')+(row.linked_event?'\nVinculado: '+(rows.find(r=>r.id===row.linked_event)?.title||'Registro relacionado'):'');
  async function exportBundle(complete:boolean){
    if(!profile||loadedMid!==mid||exporting)return;
    if(!complete&&from&&to&&from>to){setMsg('La fecha Desde no puede ser posterior a Hasta.');return;}
    const target=mid,p=profile,rs=selectedRows(complete),rem=complete?reminders:reminders.filter(r=>rs.some(e=>e.id===r.event_id));
    const entries=rs.flatMap(row=>associated(row).map(f=>({row,f})));
    if(entries.length>999||entries.reduce((n,x)=>n+(x.f.size_bytes||0),0)>200*1024*1024){setMsg('El expediente supera 200 MB o 999 adjuntos. Selecciona un período menor.');return;}
    setExporting(true);setMsg('Preparando historial y archivos originales…');
    try{
      await logAction('EXPORT_HISTORY',null,target);
      const names=new Map(entries.map(({row,f})=>[f.id,'Archivos/'+safeName(kinds[row.kind])+'/'+row.id.slice(0,8)+'-'+f.id.slice(0,8)+'-'+safeName(f.original_name)]));
      const pdf=makeTablePdf(p.full_name,[
        {title:'Datos del paciente',headers:['Campo','Información'],widths:[1,2],rows:[['Nombre',p.full_name],['Parentesco',p.relationship],['Fecha de nacimiento',p.birth_date],['Grupo sanguíneo',p.blood_type],['Sexo biológico',p.biological_sex],['Donante',p.organ_donor],['Identificación',p.identification_number],['Contacto de emergencia',p.emergency_contact],['Estado',p.active?'Activo':'Inactivo']]},
        {title:'Registros clínicos ('+rs.length+')',headers:['Fecha','Tipo / título','Detalles','Archivos del ZIP'],widths:[1,1.4,2,1.5],rows:rs.map(row=>[new Date(row.event_at).toLocaleString('es-EC'),kinds[row.kind]+' · '+row.title,detailText(row),associated(row).map(f=>names.get(f.id)||f.original_name).join('\n')])},
        {title:'Recordatorios',headers:['Fecha','Descripción','Estado'],widths:[1,2,1],rows:rem.map(r=>[new Date(r.due_at).toLocaleString('es-EC'),r.label,r.done?'Realizado':'Pendiente'])},
      ]);
      const archive:{name:string;blob:Blob}[]=[{name:'Historial_clinico.pdf',blob:pdf}];let total=pdf.size;
      for(let i=0;i<entries.length;i++){
        if(!mounted.current||current.current!==target)throw new Error('La ficha cambió. Vuelve a iniciar la exportación.');
        const {row,f}=entries[i];setMsg('Descargando archivo '+(i+1)+' de '+entries.length+'…');
        await logAction('VIEW_STUDY',row.id,target);
        const response=await db.storage.from('mf-clinical').download(f.file_path);
        if(response.error)throw new Error('No se pudo descargar '+f.original_name+': '+response.error.message+'. No se generó un ZIP incompleto.');
        total+=response.data.size;if(total>200*1024*1024)throw new Error('El expediente supera 200 MB. Selecciona un período menor.');
        archive.push({name:names.get(f.id)!,blob:response.data});
      }
      const zip=await makeZip(archive);
      if(mounted.current&&current.current===target){saveBlob('MedFamily_'+safeName(p.full_name)+'_historial.zip',zip);setMsg('Exportación completa: PDF y '+entries.length+' archivos originales.');}
    }catch(e){if(mounted.current)fail(e);}finally{if(mounted.current)setExporting(false);}
  }

  async function printReport(emergency: boolean, complete = false) {
    if (!profile || loadedMid!==mid) return;
    if(!emergency&&!complete&&from&&to&&from>to){setMsg('La fecha Desde no puede ser posterior a Hasta.');return;}
    await logAction(emergency ? 'EXPORT_EMERGENCY' : 'EXPORT_HISTORY');
    if(current.current!==mid)return;
    const root = document.createElement('section');
    root.className = emergency ? 'mf-print mf-print-emergency' : 'mf-print mf-print-history';
    const append = (tagName: string, value: string, className = '') => {
      const node = document.createElement(tagName);
      node.textContent = value;
      if (className) node.className = className;
      root.append(node);
      return node;
    };
    append('h1', emergency ? 'Ficha médica de emergencia' : 'Historial clínico familiar');
    append('p', 'MedFamily · Generado el ' + new Date().toLocaleString(), 'mf-print-meta');
    append('h2', profile.full_name);
    append('p', 'Grupo sanguíneo: ' + (profile.blood_type || 'Desconocido'));
    append('p', 'Contacto de emergencia: ' + (profile.emergency_contact || 'No registrado'));

    const addRecords = (heading: string, items: EventRow[], max: number) => {
      append('h3', heading);
      const list = document.createElement('ul');
      for (const row of items.slice(0, max)) {
        const li = document.createElement('li');
        const detail = Object.entries(row.details || {}).filter(([, value]) => value).map(([key, value]) => key + ': ' + value).join(' · ');
        li.textContent = (row.title + (detail ? ' — ' + detail : '') + ' (' + new Date(row.event_at).toLocaleDateString() + ')').slice(0, 220);
        list.append(li);
      }
      if (!items.length) { const li = document.createElement('li'); li.textContent = 'No registrado.'; list.append(li); }
      if (items.length > max) { const li = document.createElement('li'); li.textContent = 'Y ' + (items.length - max) + ' registro(s) adicional(es) en el historial.'; list.append(li); }
      root.append(list);
    };

    if (emergency) {
      const allergies = rows.filter((row) => row.kind === 'allergy');
      const medications = rows.filter((row) => row.kind === 'prescription' && !['completado', 'suspendido'].includes((row.details.Estado || '').toLocaleLowerCase('es')));
      const chronic = rows.filter((row) => row.kind === 'diagnosis' && /cr[oó]nic/i.test(row.details['Condición aguda o crónica'] || ''));
      addRecords('Alergias registradas', allergies, 4);
      addRecords('Medicamentos activos / permanentes', medications, 4);
      addRecords('Afecciones crónicas', chronic, 3);
      const matrix = qrMatrix(location.origin + location.pathname + '?mf_family=' + encodeURIComponent(familyId) + '&mf_member=' + encodeURIComponent(mid));
      const canvas = document.createElement('canvas');
      const size = matrix.length + 8; canvas.width = size * 4; canvas.height = size * 4;
      const context = canvas.getContext('2d');
      if (context) {
        context.fillStyle = '#fff'; context.fillRect(0, 0, canvas.width, canvas.height);
        context.fillStyle = '#000';
        matrix.forEach((line, y) => line.forEach((value, x) => { if (value) context.fillRect((x + 4) * 4, (y + 4) * 4, 4, 4); }));
        const image = document.createElement('img'); image.src = canvas.toDataURL(); image.width = 88; image.height = 88; image.alt = 'Código QR de acceso autorizado'; root.append(image);
      }
      append('p', 'El código QR dirige a la plataforma; requiere iniciar sesión y tener permisos. No contiene el historial médico.', 'mf-print-meta');
      append('p', 'En una emergencia, comuníquese con los servicios locales de emergencia. Esta ficha no sustituye la valoración médica.', 'mf-print-meta');
    } else {
      const table = (title:string,headers:string[],items:string[][]) => {
        append('h3',title);
        const t=document.createElement('table'); const head=t.createTHead().insertRow();
        headers.forEach(h=>{const th=document.createElement('th');th.textContent=h;head.append(th);});
        const body=t.createTBody();
        for(const item of items){const tr=body.insertRow();item.forEach(v=>{tr.insertCell().textContent=v||'—';});}
        if(!items.length){const td=body.insertRow().insertCell();td.colSpan=headers.length;td.textContent='Sin registros.';}
        root.append(t);
      };
      const selected=selectedRows(complete);
      append('p',complete?'Historial completo · sin filtros':'Historial del período seleccionado');
      table('Datos del paciente',['Campo','Información'],[
        ['Nombre',profile.full_name],['Parentesco',profile.relationship],['Fecha de nacimiento',profile.birth_date],
        ['Sexo biológico',profile.biological_sex],['Grupo sanguíneo',profile.blood_type],['Donante',profile.organ_donor],
        ['Identificación',profile.identification_number],['Contacto de emergencia',profile.emergency_contact],['Estado',profile.active?'Activo':'Inactivo']
      ]);
      table('Registros clínicos ('+selected.length+')',['Fecha','Categoría y título','Detalle clínico','Documento'],selected.map(row=>[
        new Date(row.event_at).toLocaleString(),kinds[row.kind]+' — '+row.title,
        Object.entries(row.details||{}).map(([k,v])=>k+': '+v).join('\n')+(row.linked_event?'\nVinculado: '+(rows.find(r=>r.id===row.linked_event)?.title||'Registro relacionado'):''),
        associated(row).map(f=>f.original_name).join('\n')||'Sin adjunto'
      ]));
      table('Recordatorios',['Fecha','Descripción','Estado'],(complete?reminders:reminders.filter(r=>selected.some(e=>e.id===r.event_id))).map(r=>[new Date(r.due_at).toLocaleString(),r.label,r.done?'Realizado':'Pendiente']));
      append('p','Documento confidencial. Usa la exportación ZIP para incluir el PDF y todos los archivos originales.','mf-print-meta');
    }
    document.body.append(root);
    window.print();
    root.remove();
  }

  const formRef=useRef<HTMLFormElement>(null);
  function startEdit(row:EventRow){
              setEdit(row.id); setKind(row.kind); setTitle(row.title); setFiles([]); setFileReset(n=>n+1);
              const eventDate = new Date(row.event_at);
              setDate(new Date(eventDate.getTime() - eventDate.getTimezoneOffset() * 60000).toISOString().slice(0, 16));
              setDetails(row.details || {}); setLink(row.linked_event || '');setSchedule('');setCount(1);setIntervalHours(8);
              const pendingReminders = reminders.filter((item) => item.event_id === row.id && !item.done).sort((a, b) => a.due_at.localeCompare(b.due_at));
              if (row.kind === 'prescription') {
                setCount(Math.max(1, pendingReminders.length));
                if (pendingReminders[0]) setSchedule(new Date(new Date(pendingReminders[0].due_at).getTime() - new Date(pendingReminders[0].due_at).getTimezoneOffset() * 60000).toISOString().slice(0, 16));
                if (pendingReminders.length > 1) {
                  const hours = Math.round((new Date(pendingReminders[1].due_at).getTime() - new Date(pendingReminders[0].due_at).getTime()) / 3600000);
                  setIntervalHours(Math.max(1, Math.min(168, hours)));
                }
              }

    setTab(row.kind==='report'?'reports':row.kind==='reminder_note'?'alerts':row.kind);
    requestAnimationFrame(()=>formRef.current?.scrollIntoView({behavior:'smooth',block:'start'}));
  }
  function addReminderEvidence(r:Reminder){
    reset();setTab('alerts');setKind('reminder_note');setTitle('Comprobante · '+r.label);setLink(r.event_id);
    setDetails({'Recordatorio':r.label,'Fecha programada':new Date(r.due_at).toLocaleString('es-EC')});
    requestAnimationFrame(()=>formRef.current?.scrollIntoView({behavior:'smooth',block:'start'}));
  }
  return (
    <section className="mf-clinical">
      <header>
        <div><span className="mf-id-eyebrow">EXPEDIENTE CLÍNICO</span><h2>Centro médico familiar</h2><p>{globalRead?'Administración global · consulta y edición':role==='member'?'Tu expediente clínico · solo lectura':'Historial, citas, tratamientos y documentos privados.'}</p></div>
        <button type="button" onClick={() => refresh().catch(fail)}>Actualizar</button>
      </header>
      {msg && <div role="status" aria-live="polite" className="mf-help-note">{msg}</div>}

      {!readonly && <label>Integrante
        <select disabled={busy||exporting} value={mid} onChange={(event) => {setLoadedMid('');setMid(event.target.value);}}>
          {!profiles.length && <option value="">Sin ficha autorizada</option>}
          {profiles.map((item) => <option key={item.id} value={item.id}>{item.full_name}{item.active?'':' (inactivo)'}</option>)}
        </select>
      </label>}

      {!readonly&&!mid&&<p className="mf-help-note">{canEdit?'Agrega un integrante en la familia seleccionada para comenzar su expediente.':'No tienes una ficha clínica autorizada. Solicita que vinculen tu cuenta a tu ficha.'}</p>}
      {!readonly && mid && <>
        {profile && <div className="mf-patient-summary"><div><span>Paciente seleccionado</span><h2>{profile.full_name}</h2><p>{profile.relationship||'Integrante'} · Grupo sanguíneo {profile.blood_type||'—'}</p></div><div className="mf-patient-metrics"><div><b>{loadedMid===mid?rows.length:'…'}</b><small>Registros</small></div><div><b>{loadedMid===mid?rows.reduce((n,r)=>n+associated(r).length,0):'…'}</b><small>Documentos</small></div><div><b>{loadedMid===mid?reminders.filter(r=>!r.done).length:'…'}</b><small>Recordatorios</small></div></div><div className="mf-inline-actions"><button className="mf-primary" disabled={loadedMid!==mid||busy||exporting} onClick={()=>void exportBundle(true)}>{exporting?'Exportando…':'Exportar historial + archivos (ZIP)'}</button><button disabled={loadedMid!==mid||busy||exporting} onClick={()=>void printReport(false,true).catch(fail)}>Solo PDF</button></div></div>}

        <nav aria-label="Secciones clínicas">
          {([['timeline', 'Línea de tiempo'], ...Object.entries(kinds).filter(([k])=>!['report','reminder_note'].includes(k)), ['reports', 'Reportes'], ['alerts', 'Recordatorios'], ...((role === 'admin'||globalRead) ? [['audit', 'Auditoría']] : [])] as [string, string][]).map(([key, label]) => (
            <button type="button" key={key} className={tab === key ? 'selected' : ''} aria-pressed={tab === key} disabled={busy||exporting} onClick={() => { setTab(key); reset(); setKind(key==='reports'?'report':key==='alerts'?'reminder_note':key in kinds?key as EventKind:'diagnosis'); }}>
              {label}
            </button>
          ))}
        </nav>

        {canEdit && <details>
          <summary>Asignar o retirar un cuidador de esta ficha</summary>
          <label>Cuenta cuidadora activa<select value={caregiver} onChange={event=>setCaregiver(event.target.value)}><option value="">Selecciona un cuidador</option>{caregiverOptions.map(a=><option key={a.user_id} value={a.user_id}>{a.username} · {a.code}</option>)}</select></label>
          <button type="button" onClick={() => assignCaregiver().catch(fail)}>Asignar</button>
          <button type="button" onClick={() => revokeCaregiver().catch(fail)}>Revocar</button>
        </details>}

        {canEdit && tab!=='audit' && <form ref={formRef} onSubmit={save}>
          <h3>{edit?'Editar registro y adjuntar archivos':tab==='reports'?'Nuevo reporte clínico':tab==='alerts'?'Adjuntar comprobante de recordatorio':'Nuevo registro clínico'}</h3>
          <div className="mf-clinic-grid">
            <label>Tipo<select disabled={Boolean(edit)||tab!=='timeline'||busy||exporting} value={kind} onChange={(event) => { setKind(event.target.value as EventKind); setDetails({}); setFiles([]); setFileReset(n=>n+1); }}>
              {Object.entries(kinds).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select></label>
            <label>Título<input required maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} /></label>
            <label>Fecha y hora<input type="datetime-local" required value={date} onChange={(event) => setDate(event.target.value)} /></label>
            {fields[kind].filter(field=>field!=='Nombre de otro documento'||details['Tipo de estudio']==='Otros'||Boolean(details[field])).map((field) => <label key={field}>{field}
              {field==='Tipo de estudio' ? <select value={details[field]||''} onChange={event=>setDetails({...details,[field]:event.target.value})}><option value="">Selecciona categoría</option>{[...new Set(['Ecografía','Radiografía','Tomografía','Resonancia magnética','Laboratorio','Informe hospitalario','Alta médica','Certificado médico','Otros',...(details[field]?[details[field]]:[])])].map(v=><option key={v}>{v}</option>)}</select> : field === 'Estado' ? <select value={details[field] || ''} onChange={(event) => setDetails({ ...details, [field]: event.target.value })}>
                <option value="">Seleccionar</option>
                {(kind === 'prescription' ? ['Activo', 'Completado', 'Suspendido', 'Crónico/permanente'] : ['Programada', 'Concluida', 'Cancelada']).map((value) => <option key={value}>{value}</option>)}
              </select> : <input value={details[field] || ''} onChange={(event) => setDetails({ ...details, [field]: event.target.value })} />}
            </label>)}
            <div className="mf-upload"><label>Adjuntar archivos a {kinds[kind].toLowerCase()}<input key={fileReset} type="file" multiple accept="application/pdf,image/png,image/jpeg,application/dicom,.pdf,.png,.jpg,.jpeg,.dcm,.dicom" disabled={busy||exporting} onChange={event=>setFiles(Array.from(event.target.files||[]))}/></label><small>Hasta 10 archivos por operación, 50 MB por archivo. Los archivos previos se conservan.</small>{files.length>0&&<ul>{files.map((f,i)=><li key={i}>{f.name} · {(f.size/1048576).toFixed(2)} MB</li>)}</ul>}{edit&&rows.some(r=>r.id===edit&&associated(r).length>0)&&<p>Ya existen archivos guardados en este registro.</p>}</div>
            {(kind === 'appointment'||kind==='reminder_note'||kind==='report') && <label>Vincular registro relacionado
              <select value={link} onChange={(event) => setLink(event.target.value)}><option value="">Sin vínculo</option>
                {rows.filter((row) => ['study', 'diagnosis', 'prescription','appointment','allergy','history','surgery'].includes(row.kind)&&row.id!==edit).map((row) => <option key={row.id} value={row.id}>{row.title}</option>)}
              </select>
            </label>}
            {kind === 'prescription' && <>
              <label>Primera toma / siguiente recordatorio<input type="datetime-local" value={schedule} onChange={(event) => setSchedule(event.target.value)} /></label>
              <label>Número de tomas<input type="number" min={1} max={365} value={count} onChange={(event) => setCount(Number(event.target.value))} /></label>
              <label>Intervalo en horas<input type="number" min={1} max={168} value={interval} onChange={(event) => setIntervalHours(Number(event.target.value))} /></label>
            </>}
          </div>
          <button type="submit" disabled={busy||exporting||loadedMid!==mid}>{busy ? 'Guardando…' : 'Guardar registro'}</button>
          <button type="button" disabled={busy||exporting} onClick={reset}>Limpiar</button>
        </form>}

        {tab === 'reports' && <div className="mf-clinic-panel">
          <h3>Exportar información clínica</h3>
          <label>Desde<input type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></label>
          <label>Hasta<input type="date" value={to} onChange={(event) => setTo(event.target.value)} /></label>
          <button type="button" className="mf-primary" disabled={loadedMid!==mid||exporting||busy} onClick={()=>void exportBundle(false)}>Exportar período + archivos (ZIP)</button><button type="button" disabled={loadedMid!==mid||exporting||busy} onClick={() => void printReport(false).catch(fail)}>Solo PDF del período</button>
          <button type="button" disabled={loadedMid!==mid} onClick={() => void printReport(true).catch(fail)}>Ficha de emergencia (una página)</button>
        </div>}

        {tab === 'audit' && <div className="mf-clinic-list">
          <h3>Registro de actividad de esta ficha</h3>
          {audit.map((item) => <article key={item.id}><strong>{item.action}</strong><p>{new Date(item.created_at).toLocaleString()}</p><small>Cuenta: {item.actor ? auditNames?.[item.actor]||'Cuenta autorizada' : 'Sistema'}</small></article>)}
          {!audit.length && <p>No hay actividad registrada todavía. Aplica la migración 04 para habilitar auditoría ampliada.</p>}
        </div>}

        {tab==='reports'&&<div className="mf-id-table-wrap"><table className="mf-id-table"><thead><tr><th>Fecha</th><th>Tipo</th><th>Registro</th><th>Detalle</th><th>Archivo</th></tr></thead><tbody>{filtered.map(r=><tr key={r.id}><td>{new Date(r.event_at).toLocaleDateString()}</td><td>{kinds[r.kind]}</td><td>{r.title}</td><td>{Object.entries(r.details||{}).map(([k,v])=><div key={k}><b>{k}:</b> {v}</div>)}</td><td>{attachmentList(r)}{canEdit&&<button type="button" disabled={busy||exporting} onClick={()=>startEdit(r)}>Editar / añadir archivos</button>}</td></tr>)}</tbody></table></div>}
        {tab !== 'reports' && tab !== 'audit' && <div className="mf-clinic-list">{tab==='alerts'&&<h3>Comprobantes y documentos de recordatorios</h3>}
          {filtered.map((row) => <article key={row.id}>
            <small>{kinds[row.kind]} · {new Date(row.event_at).toLocaleString()}</small>
            <h3>{row.title}</h3>
            <dl>{Object.entries(row.details || {}).map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{value || '—'}</dd></div>)}</dl>
            {row.linked_event && <p>Vinculado: {rows.find((item) => item.id === row.linked_event)?.title || 'Registro relacionado'}</p>}
            {canEdit&&<button type="button" disabled={busy||exporting} onClick={()=>startEdit(row)}>Editar o añadir archivos</button>}
            {attachmentList(row)}
            {row.kind === 'appointment' && <button type="button" onClick={() => download('cita.ics', [
              'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//MedFamily//ES', 'BEGIN:VEVENT',
              'UID:' + row.id + '@medfamily', 'DTSTAMP:' + new Date().toISOString().replace(/[-:]|\.\d{3}/g, ''),
              'DTSTART:' + new Date(row.event_at).toISOString().replace(/[-:]|\.\d{3}/g, ''),
              'SUMMARY:' + escapeIcs(row.title), 'END:VEVENT', 'END:VCALENDAR', '',
            ].join('\r\n'), 'text/calendar')}>Exportar .ics</button>}
          </article>)}
          {!filtered.length && <p>No hay registros en esta vista.</p>}
        </div>}
      </>}

      {(readonly || tab === 'alerts') && <div className="mf-clinic-list">
        <h3>Recordatorios autorizados {readonly ? '(fichas asignadas)' : ''}</h3>
        {canEdit && <label className="mf-inline-check"><input type="checkbox" checked={emailEnabled} disabled={emailBusy} onChange={(event) => setEmailPreference(event.target.checked)} /> Enviar recordatorios a mi correo electrónico</label>}
        {canEdit && <p className="mf-help-note">El correo requiere desplegar la función send-reminders y configurar un proveedor de correo. Los avisos del navegador funcionan mientras esta pantalla está abierta.</p>}
        {!globalRead&&<button type="button" onClick={async () => {
          if (!('Notification' in window)) { setMsg('Este navegador no admite notificaciones.'); return; }
          const permission = await Notification.requestPermission();
          setNotify(permission === 'granted');
          setMsg(permission === 'granted' ? 'Avisos del navegador activados mientras esta vista permanezca abierta.' : 'No se concedió permiso para notificaciones.');
        }}>Activar avisos del navegador</button>}
        {reminders.map((reminder) => <article key={reminder.id}>
          <h3>{reminder.label}</h3>
          <p>{new Date(reminder.due_at).toLocaleString()} · {reminder.done ? 'Realizado' : new Date(reminder.due_at) < new Date() ? 'Vencido' : 'Programado'}</p>
          {readonly && <small>Ficha asignada por el líder</small>}
          {canEdit&&<button type="button" disabled={busy||exporting} onClick={()=>addReminderEvidence(reminder)}>Adjuntar comprobante</button>}
          {canEdit && !reminder.done && <button type="button" onClick={async () => {
            const result = await db.from('mf_reminders').update({ done: true }).eq('id', reminder.id);
            if (result.error) fail(result.error); else refresh().catch(fail);
          }}>Marcar realizado</button>}
        </article>)}
        {!reminders.length && <p>No hay recordatorios autorizados.</p>}
      </div>}

      {shared && <div className="mf-clinic-preview">
        <h3>Enlace cifrado · 10 minutos</h3>
        <p>Envía el enlace y la contraseña por canales separados. El enlace contiene una URL firmada temporal y dejará de funcionar al vencer.</p>
        <label>Enlace<input readOnly value={shared.link} /></label>
        <label>Contraseña<input readOnly value={shared.password} /></label>
        <button type="button" onClick={() => setShared(null)}>Cerrar</button>
      </div>}

      {preview && <div className="mf-clinic-preview">
        <button type="button" onClick={() => setPreview(null)}>Cerrar visor</button>
        <a href={preview.url} target="_blank" rel="noreferrer">Abrir archivo original</a>
        {preview.kind === 'pdf' ? <iframe title="Documento clínico PDF" src={preview.url} /> : <>
          <label>Zoom<input type="range" min="1" max="3" step="0.1" value={zoom} onChange={(event) => setZoom(Number(event.target.value))} /></label>
          <label>Contraste<input type="range" min="50" max="200" value={contrast} onChange={(event) => setContrast(Number(event.target.value))} /></label>
          <div className="mf-dicom-stage">
            {preview.kind === 'dicom' ? <canvas ref={dicomCanvas} aria-label="Imagen DICOM monocromática" style={{ width: `${zoom * 100}%`, filter: `contrast(${contrast}%)` }} /> : <img alt="Estudio médico" src={preview.url} style={{ width: `${zoom * 100}%`, filter: `contrast(${contrast}%)` }} />}
          </div>
          {preview.kind === 'dicom' && <small>Visor DICOM básico · sintaxis {preview.dicom?.transferSyntax} · {preview.dicom?.width} × {preview.dicom?.height} px.</small>}
        </>}
      </div>}
    </section>
  );
}
