import { useEffect, useState, type FormEvent } from 'react';
import { provisionAccount, supabase } from './supabase';
import './identity.css';
const db = supabase!;
export type Identity = { code: string; username: string; account_kind: 'leader'|'member'; is_global_admin: boolean; is_principal_admin?:boolean; is_local_admin?:boolean };
export type DirectoryRow = {user_id:string;code:string;username:string;email:string;account_kind:string;confirmed:boolean;role:string|null;status:string|null;member_name:string|null};
export type Invite = {id:string;family_id:string;family_name:string;member_name:string|null;recipient:string;role:string;status:string;incoming:boolean;created_at:string};
type Member = {id:string;full_name:string;active:boolean};
type Access = {id:string;family_id:string;user_id:string;role:string;status:string};
export const roleLabel = (role: string|null) => role==='principal'?'Administrador principal':role==='local'?'Administrador local':role==='admin'?'Administrador familiar':role==='caregiver'?'Cuidador':role==='leader'?'Administrador familiar':role==='member'?'Miembro':'Sin grupo';
export const stateLabel = (status:string|null) => (({active:'Activo',pending:'Pendiente',revoked:'Revocado',accepted:'Aceptada',cancelled:'Cancelada'} as Record<string,string>)[status||'']||'—');
export const errorText = (e:unknown) => typeof e==='object' && e && 'message' in e ? String(e.message) : String(e);
export async function allRows<T>(make:()=>any):Promise<T[]> {
  const result:T[]=[];
  for(let p=0;;p+=500){
    const {data,error}=await make().range(p,p+499);
    if(error) throw error;
    result.push(...(data||[]));
    if(!data || data.length<500) return result;
  }
}
export async function rpc(name:string,args:Record<string,unknown>={}){
 const {data,error}=await db.rpc(name,args); if(error)throw error; return data;
}

export function IdentityCard({identity,email}:{identity:Identity;email:string}){
 const [msg,setMsg]=useState('');
 async function copy(value:string){try{await navigator.clipboard.writeText(value);setMsg('Copiado');}catch{setMsg('Selecciona y copia el identificador manualmente.');}}
 return <section className="mf-card mf-id-card">
   <div><span className="mf-id-eyebrow">Mi identidad MedFamily</span><h3>{identity.is_principal_admin?'Administrador principal':identity.is_local_admin?'Administrador local':identity.is_global_admin?'Administrador general':roleLabel(identity.account_kind)}</h3><p>{email}</p></div>
   <div className="mf-id-data"><label>ID personal<strong>{identity.code}</strong></label><button type="button" onClick={()=>void copy(identity.code)}>Copiar ID</button></div>
   <div className="mf-id-data"><label>Usuario<strong>{identity.username}</strong></label><button type="button" onClick={()=>void copy(identity.username)}>Copiar usuario</button></div>
   <small>Comparte uno de estos datos con el líder de tu familia. La contraseña nunca se comparte. {msg}</small>
 </section>;
}

export default function IdentityAccess({identity,email,userId,familyId,isLeader,members,access,refresh,initialMemberId}:{identity:Identity;email:string;userId:string;familyId?:string;isLeader:boolean;members:Member[];access:Access[];refresh:()=>Promise<void>;initialMemberId?:string}){
 const [invites,setInvites]=useState<Invite[]>([]);
 const [directory,setDirectory]=useState<DirectoryRow[]>([]);
 const [oldLinks,setOldLinks]=useState<{id:string;status:string;user_id:string}[]>([]);
 const [method,setMethod]=useState<'id'|'email'>(initialMemberId?'email':'id');
 const [target,setTarget]=useState(''),[password,setPassword]=useState(''),[role,setRole]=useState('member'),[mid,setMid]=useState(initialMemberId||'');
 const [busy,setBusy]=useState(false),[msg,setMsg]=useState(''),[error,setError]=useState('');
 async function load(){
  const [v,d,l]=await Promise.all([
    allRows<Invite>(()=>db.rpc('mf_list_invites').order('created_at',{ascending:false}).order('id')),
    familyId&&isLeader?allRows<DirectoryRow>(()=>db.rpc('mf_directory',{p_family_id:familyId}).order('username')):Promise.resolve([]),
    allRows<{id:string;status:string;user_id:string}>(()=>db.from('family_member_accounts').select('id,status,user_id').eq('user_id',userId).eq('status','pending').order('id'))
  ]);setInvites(v);setDirectory(d);setOldLinks(l);
 }
 useEffect(()=>{let active=true;setMid(initialMemberId||'');setDirectory([]);load().catch(e=>{if(active)setError(errorText(e));});return()=>{active=false;};},[familyId,userId,isLeader]);
 async function action(fn:()=>Promise<void>){setBusy(true);setMsg('');setError('');try{await fn();await load();await refresh();}catch(e){setError(errorText(e));}finally{setBusy(false);}}
 function submit(e:FormEvent){e.preventDefault();void action(async()=>{
  if(!familyId)return;
  const address=method==='email'?target.trim().toLowerCase():null;
  if(address&&!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(address))throw new Error('Escribe un correo completo, por ejemplo nombre@gmail.com.');
  if(method==='email'&&password&&password.length<12)throw new Error('La contraseña inicial debe tener al menos 12 caracteres.');
  await rpc('mf_invite_v2',{p_family_id:familyId,p_identity:method==='id'?target.trim():'',p_email:address,p_role:role,p_member_id:mid||null});
  if(address&&password){
   try{await provisionAccount(address,password);setMsg('Invitación guardada. El destinatario debe confirmar su correo e ingresar para aceptar. Si ya tenía cuenta, usará su contraseña habitual.');}
   catch(e){setMsg('Invitación guardada. No se completó la solicitud de registro: '+errorText(e)+'. El destinatario puede registrarse o iniciar sesión por su cuenta.');}
  }else setMsg('Invitación guardada. El destinatario debe ingresar y aceptarla desde Roles y permisos.');
  setPassword('');setTarget('');
 });}
 const incoming=invites.filter(i=>i.incoming&&i.status==='pending');
 const outgoing=invites.filter(i=>!i.incoming&&i.family_id===familyId);
 const legacy=access.filter(a=>a.user_id===userId&&a.status==='pending');
 return <div className="mf-identity-layout">
  <IdentityCard identity={identity} email={email}/>
  {error&&<p className="mf-message error" role="alert">{error}</p>}{msg&&<p className="mf-message success" role="status">{msg}</p>}
  <section className="mf-card"><h3>Invitaciones recibidas</h3>
   {!incoming.length&&!legacy.length&&!oldLinks.length&&<p>No tienes invitaciones pendientes.</p>}
   {incoming.map(i=><article className="mf-invite-row" key={i.id}><div><strong>{i.family_name}</strong><p>{roleLabel(i.role)}{i.member_name?' · '+i.member_name:''}</p></div><div className="mf-inline-actions"><button disabled={busy} onClick={()=>void action(async()=>{await rpc('mf_invite_decide_v2',{p_invite_id:i.id,p_decision:'accept'});setMsg('¡Ya formas parte del grupo!');})}>Aceptar</button><button disabled={busy} onClick={()=>void action(async()=>{await rpc('mf_invite_decide_v2',{p_invite_id:i.id,p_decision:'reject'});})}>Rechazar</button></div></article>)}
   {legacy.map(a=><article className="mf-invite-row" key={a.id}><span>Invitación anterior · {roleLabel(a.role)}</span><button disabled={busy} onClick={()=>void action(async()=>{await rpc('mf_accept_invite',{p_invitation_id:a.id});})}>Aceptar</button></article>)}
   {oldLinks.map(l=><article className="mf-invite-row" key={l.id}><span>Ficha previamente asignada · confirmación pendiente</span><button disabled={busy} onClick={()=>void action(async()=>{await rpc('mf_accept_member_link',{p_link_id:l.id});})}>Confirmar ficha</button></article>)}
  </section>
  {isLeader&&familyId&&<>
   <section className="mf-card"><h3>Invitar a la familia</h3><p>Selecciona el rol y, si corresponde, la ficha del integrante. Se vinculará al aceptar.</p>
    <div className="mf-id-switch"><button type="button" aria-pressed={method==='id'} onClick={()=>{setMethod('id');setTarget('');setPassword('');}}>Cuenta existente</button><button type="button" aria-pressed={method==='email'} onClick={()=>{setMethod('email');setTarget('');}}>Nueva cuenta / correo</button></div>
    <form className="mf-form" onSubmit={submit}>
     <label>{method==='id'?'ID de 6 caracteres o nombre de usuario':'Correo del integrante'}<input required type={method==='email'?'email':'text'} value={target} onChange={e=>setTarget(e.target.value)} placeholder={method==='id'?'Ej. 3F82AB o bermeo-3f82ab':'nombre@gmail.com'}/></label>
     {method==='email'&&<label>Contraseña inicial temporal (opcional, mínimo 12 caracteres)<input type="password" minLength={12} value={password} onChange={e=>setPassword(e.target.value)} autoComplete="new-password" placeholder="Si se deja vacío, se registra por su cuenta"/><small>No se guarda en MedFamily ni se muestra al administrador. Entrega la contraseña inicial por un canal privado; el usuario debe cambiarla.</small></label>}
     <label>Rol<select value={role} onChange={e=>setRole(e.target.value)}><option value="member">Integrante</option><option value="caregiver">Cuidador</option></select></label>
     <label>Ficha clínica {role==='caregiver'?'(obligatoria)':'(opcional)'}<select value={mid} required={role==='caregiver'} onChange={e=>setMid(e.target.value)}><option value="">Sin ficha asignada</option>{members.filter(m=>m.active).map(m=><option key={m.id} value={m.id}>{m.full_name}</option>)}</select><small>Si falta la ficha, créala primero en Integrantes.</small></label>
     <button className="mf-primary" disabled={busy}>Enviar invitación</button>
    </form>
   </section>
   <section className="mf-card"><h3>Accesos y roles del grupo</h3><div className="mf-id-table-wrap"><table className="mf-id-table"><thead><tr><th>Usuario / ID</th><th>Correo</th><th>Rol</th><th>Ficha</th><th>Estado</th><th>Acción</th></tr></thead><tbody>
    {directory.map(d=><tr key={d.user_id}><td><b>{d.username}</b><small>{d.code}</small></td><td>{d.email}</td><td>{roleLabel(d.role)}</td><td>{d.member_name||'—'}</td><td>{stateLabel(d.status)}</td><td>{d.role!=='admin'&&d.status!=='revoked'&&access.some(a=>a.family_id===familyId&&a.user_id===d.user_id)&&<button disabled={busy} onClick={()=>{if(confirm('¿Revocar acceso a este grupo?'))void action(async()=>{await rpc('mf_revoke_access_v8',{p_access_id:access.find(a=>a.family_id===familyId&&a.user_id===d.user_id)!.id});});}}>Revocar</button>}</td></tr>)}
   </tbody></table></div></section>
   <section className="mf-card"><h3>Invitaciones enviadas</h3>{!outgoing.length&&<p>No hay invitaciones enviadas.</p>}{outgoing.map(i=><article className="mf-invite-row" key={i.id}><div><strong>{i.recipient}</strong><p>{roleLabel(i.role)} · {i.member_name||'Sin ficha'} · {stateLabel(i.status)}</p></div>{i.status==='pending'&&<button disabled={busy} onClick={()=>void action(async()=>{await rpc('mf_invite_decide_v2',{p_invite_id:i.id,p_decision:'cancel'});})}>Cancelar</button>}</article>)}</section>
  </>}
  {!isLeader&&<p className="mf-help-note">Los líderes administran sus familias. Los integrantes acceden a su ficha vinculada y los cuidadores a los recordatorios autorizados.</p>}
 </div>;
}
