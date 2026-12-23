import {useEffect,useState} from 'react';
import {rpc,errorText} from './IdentityAccess';

type RequestRow={user_id:string;email:string;username:string;code:string;status:string;confirmed:boolean;requested_at:string;decided_at:string|null};
const statusText:Record<string,string>={none:'Sin solicitud',pending:'Pendiente de aprobación',approved:'Autorizado',revoked:'Permiso revocado'};
export function LocalAdminRequest({autoRequest,onRefresh}:{autoRequest:boolean;onRefresh:()=>Promise<void>}){
 const [status,setStatus]=useState('none'),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function load(){const s=await rpc('mf_local_admin_status') as string;setStatus(s);return s;}
 useEffect(()=>{let live=true;void load().then(async s=>{if(live&&autoRequest&&s==='none'){setStatus(await rpc('mf_local_admin_request'));}}).catch(e=>{if(live)setError(errorText(e));});return()=>{live=false;};},[autoRequest]);
 async function action(request:boolean){setBusy(true);setError('');try{if(request)setStatus(await rpc('mf_local_admin_request'));const s=await load();if(s==='approved')await onRefresh();}catch(e){setError(errorText(e));}finally{setBusy(false);}}
 return <section className="mf-card"><h3>Administrador local</h3><p>El administrador principal revisa tu solicitud. Hasta que la autorice, conservas únicamente tus permisos de miembro o administrador familiar.</p><p><strong>{statusText[status]||status}</strong></p>{error&&<p role="alert" className="mf-message error">{error}</p>}<div className="mf-inline-actions">{['none','revoked'].includes(status)&&<button type="button" disabled={busy} onClick={()=>void action(true)}>Solicitar autorización</button>}<button type="button" disabled={busy} onClick={()=>void action(false)}>Comprobar estado</button></div></section>;
}
export function LocalAdminRequestsAdmin(){
 const [rows,setRows]=useState<RequestRow[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 async function load(){setRows(await rpc('mf_local_admin_list') as RequestRow[]);}
 useEffect(()=>{void load().catch(e=>setError(errorText(e)));},[]);
 async function decide(r:RequestRow,decision:string){if(!confirm((decision==='approved'?'Autorizar acceso global a ':'Revocar acceso global de ')+r.email+'?'))return;setBusy(true);setError('');try{await rpc('mf_local_admin_decide',{p_user_id:r.user_id,p_decision:decision});await load();}catch(e){setError(errorText(e));}finally{setBusy(false);}}
 return <section className="mf-card"><h3>Administradores locales</h3><p>Solo el administrador principal puede aprobar o revocar este acceso global. Revocar no elimina la cuenta ni sus permisos familiares independientes.</p><button type="button" disabled={busy} onClick={()=>void load().catch(e=>setError(errorText(e)))}>Actualizar solicitudes</button>{error&&<p role="alert" className="mf-message error">{error}</p>}<div className="mf-id-table-wrap"><table className="mf-id-table"><thead><tr><th>Cuenta</th><th>Solicitud</th><th>Estado</th><th>Acción</th></tr></thead><tbody>{rows.map(r=><tr key={r.user_id}><td><strong>{r.username} · {r.code}</strong><br/>{r.email}</td><td>{new Date(r.requested_at).toLocaleString('es-EC')}</td><td>{statusText[r.status]||r.status}{!r.confirmed?' · Correo sin confirmar':''}</td><td className="mf-inline-actions">{r.status==='pending'&&r.confirmed&&<button disabled={busy} type="button" onClick={()=>void decide(r,'approved')}>Autorizar</button>}{r.status!=='revoked'&&<button disabled={busy} type="button" onClick={()=>void decide(r,'revoked')}>Revocar</button>}</td></tr>)}</tbody></table>{!rows.length&&<p>Sin solicitudes de administradores locales.</p>}</div></section>;
}
