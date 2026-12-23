import {useEffect,useState,type FormEvent} from 'react';
import {allRows,errorText,rpc} from './IdentityAccess';
import {supabase} from './supabase';

type RequestState={state:'none'|'pending'|'issued'|'expired'|'used';expires_at?:string;attempts_remaining?:number};
type RequestRow={user_id:string;email:string;username:string;state:string;requested_at:string;expires_at:string|null};
type Issued={code:string;email:string;expires_at:string};
const dateLabel=(v?:string|null)=>v?new Date(v).toLocaleString('es-EC'):'—';
const stateName=(s:string)=>({pending:'Pendiente de autorización',issued:'Código generado',expired:'Código vencido o bloqueado',used:'Autorizado'} as Record<string,string>)[s]||s;

export function LeaderRequestCard({autoRequest,onAuthorized}:{autoRequest:boolean;onAuthorized:()=>Promise<void>}){
 const [status,setStatus]=useState<RequestState|null>(null);
 const [code,setCode]=useState(''),[busy,setBusy]=useState(false),[msg,setMsg]=useState(''),[error,setError]=useState('');
 async function refresh(){setStatus(await rpc('mf_leader_request_status') as RequestState);}
 useEffect(()=>{
  let live=true;
  async function initial(){
   try{
    let s=await rpc('mf_leader_request_status') as RequestState;
    if(autoRequest&&s.state==='none')s=await rpc('mf_request_leader') as RequestState;
    if(live)setStatus(s);
   }catch(e){if(live)setError(errorText(e));}
  }
  void initial();
  const timer=window.setInterval(()=>{void rpc('mf_leader_request_status').then(s=>{if(live)setStatus(s as RequestState);}).catch(()=>{});},15000);
  return()=>{live=false;window.clearInterval(timer);};
 },[autoRequest]);
 async function request(){
  if(busy)return;setBusy(true);setError('');setMsg('');
  try{setStatus(await rpc('mf_request_leader') as RequestState);setMsg('Solicitud enviada al panel del administrador general.');}catch(e){setError(errorText(e));}finally{setBusy(false);}
 }
 async function redeem(e:FormEvent){
  e.preventDefault();if(busy)return;setBusy(true);setError('');setMsg('');
  try{
   const r=await rpc('mf_redeem_leader_code',{p_code:code}) as {ok:boolean;message:string};
   setCode('');
   if(r.ok){setMsg(r.message);await onAuthorized();}
   else{setError(r.message);await refresh();}
  }catch(e){setError(errorText(e));}finally{setBusy(false);}
 }
 return <section className="mf-card">
  <div className="mf-card-head"><div><h3>Administrador familiar</h3><p>Autorización para administrar una familia que te asigne la administración global.</p></div></div>
  {!status&&<p role="status">Consultando solicitud…</p>}
  {status?.state==='none'&&<><p>Tu cuenta es de integrante. Para administrar tu propia familia, solicita un código de seguridad.</p><button className="mf-primary" type="button" disabled={busy} onClick={()=>void request()}>Solicitar código de seguridad</button></>}
  {status&&status.state!=='none'&&<><p><strong>Estado:</strong> {stateName(status.state)}</p>
    {status.state==='pending'&&<p>El administrador general recibió tu solicitud. Cuando genere el código, te lo entregará por un canal privado.</p>}
    {status.state==='issued'&&<p>Válido hasta {dateLabel(status.expires_at)} · {status.attempts_remaining} intentos restantes.</p>}
    {status.state==='expired'&&<p>Contacta al administrador general para que genere un código nuevo.</p>}
    {status.state!=='used'&&<form className="mf-form" onSubmit={redeem}><label>Código de seguridad
     <input type="text" value={code} onChange={e=>setCode(e.target.value.toUpperCase().replace(/[^A-F0-9]/g,'').slice(0,12))} placeholder="12 caracteres" minLength={12} maxLength={12} autoComplete="one-time-code" required disabled={busy}/>
    </label><button type="submit" className="mf-primary" disabled={busy||code.length!==12||status.state!=='issued'}>Activar administrador familiar</button></form>}
    <button type="button" disabled={busy} onClick={()=>void refresh().catch(e=>setError(errorText(e)))}>Actualizar estado</button>
  </>}
  {error&&<p className="mf-message error" role="alert">{error}</p>}{msg&&<p className="mf-message success" role="status">{msg}</p>}
 </section>;
}

export function LeaderRequestsAdmin(){
 const [rows,setRows]=useState<RequestRow[]>([]),[issued,setIssued]=useState<Issued|null>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 async function load(){const db=supabase!;setRows(await allRows<RequestRow>(()=>db.rpc('mf_list_leader_requests').order('requested_at',{ascending:false}).order('user_id')));}
 useEffect(()=>{
  let live=true;
  async function poll(){try{const db=supabase!;const result=await allRows<RequestRow>(()=>db.rpc('mf_list_leader_requests').order('requested_at',{ascending:false}).order('user_id'));if(live)setRows(result);}catch(e){if(live)setError(errorText(e));}}
  void poll();const timer=window.setInterval(()=>void poll(),20000);return()=>{live=false;window.clearInterval(timer);};
 },[]);
 async function issue(row:RequestRow){
  if(busy)return;
  if(row.state==='issued'&&!confirm('¿Generar otro código? El anterior dejará de funcionar.'))return;
  setBusy(true);setError('');setNotice('');setIssued(null);
  try{setIssued(await rpc('mf_issue_leader_code',{p_user_id:row.user_id}) as Issued);await load();}catch(e){setError(errorText(e));}finally{setBusy(false);}
 }
 return <section className="mf-card">
   <div className="mf-card-head"><div><h3>Solicitudes de administrador familiar</h3><p>Autoriza únicamente cuentas con correo verificado. Los códigos son personales, duran 30 minutos y funcionan una sola vez.</p></div><button type="button" disabled={busy} onClick={()=>void load().catch(e=>setError(errorText(e)))}>Actualizar</button></div>
   {error&&<p className="mf-message error" role="alert">{error}</p>}
   {issued&&<div className="mf-help-note"><strong>Código para {issued.email}</strong><p style={{fontSize:'1.5rem',fontWeight:800,letterSpacing:'.12em',overflowWrap:'anywhere'}}>{issued.code}</p><p>Vence: {dateLabel(issued.expires_at)}. Compártelo en privado con esa persona. Si cierras esta vista, tendrás que emitir un código nuevo.</p><div className="mf-inline-actions"><button type="button" onClick={()=>void navigator.clipboard.writeText(issued.code).then(()=>setNotice('Código copiado.')).catch(()=>setNotice('Selecciona y copia el código manualmente.'))}>Copiar código</button><button type="button" onClick={()=>{setIssued(null);setNotice('');}}>Ocultar código</button></div>{notice&&<p role="status">{notice}</p>}</div>}
   {!rows.length&&<p>No hay solicitudes de autorización.</p>}
   {!!rows.length&&<div className="mf-id-table-wrap"><table className="mf-id-table"><thead><tr><th>Correo del solicitante</th><th>Usuario</th><th>Estado</th><th>Solicitud</th><th>Vencimiento</th><th>Acción</th></tr></thead><tbody>{rows.map(r=><tr key={r.user_id}><td>{r.email}</td><td>{r.username}</td><td>{stateName(r.state)}</td><td>{dateLabel(r.requested_at)}</td><td>{dateLabel(r.expires_at)}</td><td>{r.state!=='used'&&<button type="button" disabled={busy} onClick={()=>void issue(r)}>{r.state==='pending'?'Generar código':'Generar nuevo código'}</button>}</td></tr>)}</tbody></table></div>}
 </section>;
}
