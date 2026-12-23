import {useEffect,useState} from 'react';
import {supabase} from './supabase';
import Clinical from './Clinical';
import GlobalFamilyTools,{GlobalCreateFamily,type GlobalMember} from './GlobalFamilyTools';
import {LocalAdminRequestsAdmin} from './LocalAdministration';
import {LeaderRequestsAdmin} from './LeaderAuthorization';
import {allRows,DirectoryRow,Identity,IdentityCard,Invite,roleLabel,stateLabel,errorText} from './IdentityAccess';
const db=supabase!;
type Family={id:string;name:string;owner_id:string};
type Member=GlobalMember;
type Event={id:string;member_id:string;file_path:string|null};
type Link={id:string;family_id:string;member_id:string;user_id:string;status:string};
type Assignment={member_id:string;user_id:string};
type Access={id:string;family_id:string;user_id:string;role:string;status:string};
export default function GlobalAdmin({identity,userId,onRefreshIdentity,email,logout,changePassword}:{identity:Identity;userId:string;onRefreshIdentity:()=>Promise<void>;email:string;logout:()=>Promise<void>;changePassword:()=>void}){
 const [families,setFamilies]=useState<Family[]>([]),[members,setMembers]=useState<Member[]>([]),[events,setEvents]=useState<Event[]>([]),[accounts,setAccounts]=useState<DirectoryRow[]>([]),[invites,setInvites]=useState<Invite[]>([]),[access,setAccess]=useState<Access[]>([]);
 const [links,setLinks]=useState<Link[]>([]),[assignments,setAssignments]=useState<Assignment[]>([]);
 const [selected,setSelected]=useState(''),[query,setQuery]=useState(''),[tab,setTab]=useState<'families'|'accounts'|'invites'|'leader_requests'|'local_requests'>('families'),[busy,setBusy]=useState(true),[error,setError]=useState('');
 async function load(){setBusy(true);setError('');try{
 const [f,m,e,a,i,x,l,c]=await Promise.all([
 allRows<Family>(()=>db.from('families').select('id,name,owner_id').order('id')),
 allRows<Member>(()=>db.from('family_members').select('id,family_id,full_name,relationship,active,blood_type,birth_date,biological_sex,organ_donor,identification_number,emergency_contact').order('id')),
 allRows<Event>(()=>db.from('mf_clinical_events').select('id,member_id,file_path').order('id')),
 allRows<DirectoryRow>(()=>db.rpc('mf_directory',{p_family_id:null}).order('username')),
 allRows<Invite>(()=>db.rpc('mf_list_invites').order('created_at',{ascending:false}).order('id')),
 allRows<Access>(()=>db.from('family_access').select('id,family_id,user_id,role,status').order('id')),
 allRows<Link>(()=>db.from('family_member_accounts').select('id,family_id,member_id,user_id,status').order('id')),
 allRows<Assignment>(()=>db.from('mf_caregiver_assignments').select('member_id,user_id').order('member_id').order('user_id'))
 ]);setFamilies(f);setMembers(m);setEvents(e);setAccounts(a);setInvites(i);setAccess(x);setLinks(l);setAssignments(c);setSelected(s=>f.some(i=>i.id===s)?s:f[0]?.id||'');
 }catch(e){setError(errorText(e));}finally{setBusy(false);}}
 useEffect(()=>{void load();},[]);
 const group=families.find(f=>f.id===selected), person=(id:string)=>accounts.find(a=>a.user_id===id);
 const groupMembers=members.filter(m=>m.family_id===selected), ids=new Set(groupMembers.map(m=>m.id));
 const groupEvents=events.filter(e=>ids.has(e.member_id));
 const match=(s:string)=>s.toLowerCase().includes(query.toLowerCase().trim());
 return <div className="mf-global"><header className="mf-global-bar"><div><span className="mf-id-eyebrow">MEDFAMILY · ADMINISTRACIÓN</span><h2>Panel general</h2></div><div className="mf-inline-actions"><button onClick={()=>{void onRefreshIdentity();void load();}} disabled={busy}>Actualizar</button><button onClick={changePassword}>Cambiar contraseña</button><button onClick={()=>void logout()}>Cerrar sesión</button></div></header>
 <main className="mf-global-content"><div className="mf-global-intro"><h1>Vista de todas las familias</h1><p>Supervisión y edición de todas las familias · información confidencial de demostración.</p></div>
 <IdentityCard identity={identity} email={email}/>
 {error&&<p className="mf-message error">{error}</p>}{busy&&<p role="status">Cargando información global…</p>}
 <div className="mf-global-stats">{[['Grupos',families.length],['Integrantes',members.length],['Cuentas',accounts.length],['Registros clínicos',events.length],['Documentos adjuntos',events.filter(e=>e.file_path).length],['Correos confirmados',accounts.filter(a=>a.confirmed).length]].map(([label,n])=><div key={label}><span>{label}</span><strong>{busy?'…':n}</strong></div>)}</div>
 <nav className="mf-id-switch">{([['families','Familias'],['accounts','Cuentas y verificación'],['invites','Invitaciones'],['leader_requests','Administradores familiares'],...(identity.is_principal_admin?[['local_requests','Administradores locales'] as const]:[])] as const).map(([v,l])=><button key={v} aria-pressed={tab===v} onClick={()=>{setTab(v);setQuery('');}}>{l}</button>)}</nav>
 {tab!=='leader_requests'&&tab!=='local_requests'&&<label className="mf-global-search">Buscar<input placeholder={tab==='families'?'Familia o líder':tab==='accounts'?'Correo, usuario o ID':'Familia, destinatario o estado'} value={query} onChange={e=>setQuery(e.target.value)}/></label>}
 {tab==='leader_requests'&&<LeaderRequestsAdmin/>}
 {tab==='local_requests'&&identity.is_principal_admin&&<LocalAdminRequestsAdmin/>}
 {tab==='families'&&<>
 <GlobalCreateFamily families={families} accounts={accounts} refresh={load}/>
 <div className="mf-global-groups">{families.filter(f=>match(f.name+' '+(person(f.owner_id)?.username||''))).map(f=><button key={f.id} className={selected===f.id?'mf-global-group selected':'mf-global-group'} onClick={()=>setSelected(f.id)}><strong>{f.name}</strong><span>Líder: {person(f.owner_id)?.username||'Cuenta anterior'}</span><small>{members.filter(m=>m.family_id===f.id).length} integrantes · {access.filter(a=>a.family_id===f.id&&a.status==='active'&&a.user_id!==f.owner_id).length+1} cuentas activas</small></button>)}</div>
 {group&&<section className="mf-card"><h2>{group.name}</h2><p>{groupMembers.length} integrantes · {groupEvents.length} registros · {groupEvents.filter(e=>e.file_path).length} documentos</p><div className="mf-id-table-wrap"><table className="mf-id-table"><thead><tr><th>Integrante</th><th>Parentesco</th><th>Fecha de nacimiento</th><th>Grupo sanguíneo</th><th>Estado</th><th>Cuenta asociada y cuidadores</th><th>Registros</th></tr></thead><tbody>{groupMembers.map(m=><tr key={m.id}><td>{m.full_name}</td><td>{m.relationship}</td><td>{m.birth_date}</td><td>{m.blood_type}</td><td>{m.active?'Activo':'Inactivo'}</td><td>{links.filter(l=>l.member_id===m.id&&l.status!=='revoked').map(l=><div key={l.id}>{person(l.user_id)?.username||'Cuenta anterior'} · {l.status==='verified'?'Verificada':'Pendiente'}</div>)}{assignments.filter(c=>c.member_id===m.id).map(c=><div key={c.user_id}>Cuidador: {person(c.user_id)?.username||'Cuenta anterior'}</div>)}</td><td>{groupEvents.filter(e=>e.member_id===m.id).length}</td></tr>)}</tbody></table></div>
 <h3>Roles de acceso</h3><p>Líder: {person(group.owner_id)?.username||'Cuenta anterior'}</p><div className="mf-id-table-wrap"><table className="mf-id-table"><thead><tr><th>Usuario</th><th>ID</th><th>Rol</th><th>Estado</th></tr></thead><tbody>{access.filter(a=>a.family_id===selected).map(a=><tr key={a.id}><td>{person(a.user_id)?.username||'Cuenta anterior'}</td><td>{person(a.user_id)?.code||'—'}</td><td>{roleLabel(a.role)}</td><td>{stateLabel(a.status)}</td></tr>)}</tbody></table></div></section>}
 {group&&<GlobalFamilyTools key={group.id} group={group} members={groupMembers} access={access.filter(a=>a.family_id===selected)} identity={identity} userId={userId} email={email} refresh={load}/>}
 {group&&<Clinical key={group.id} familyId={group.id} role="global_admin" profileVersion={JSON.stringify(groupMembers)} onChanged={load} auditNames={Object.fromEntries(accounts.map(a=>[a.user_id,a.username+' · '+a.code]))}/>}
 </>}
 {tab==='accounts'&&<section className="mf-card"><h3>Directorio global de cuentas ({accounts.length})</h3><div className="mf-id-table-wrap"><table className="mf-id-table"><thead><tr><th>Usuario</th><th>ID</th><th>Correo</th><th>Tipo de cuenta</th><th>Verificación</th><th>Grupos</th></tr></thead><tbody>{accounts.filter(a=>match(a.username+' '+a.code+' '+a.email)).map(a=><tr key={a.user_id}><td>{a.username}</td><td>{a.code}</td><td>{a.email}</td><td>{roleLabel(a.account_kind)}</td><td><span className={a.confirmed?'mf-id-ok':'mf-id-wait'}>{a.confirmed?'Confirmado':'Pendiente'}</span></td><td>{families.filter(f=>f.owner_id===a.user_id||access.some(x=>x.family_id===f.id&&x.user_id===a.user_id&&x.status==='active')).map(f=>f.name).join(', ')||'—'}</td></tr>)}</tbody></table></div></section>}
 {tab==='invites'&&<section className="mf-card"><h3>Invitaciones de todas las familias</h3><div className="mf-id-table-wrap"><table className="mf-id-table"><thead><tr><th>Familia</th><th>Destinatario</th><th>Ficha</th><th>Rol</th><th>Estado</th></tr></thead><tbody>{invites.filter(i=>match(i.family_name+' '+i.recipient+' '+stateLabel(i.status))).map(i=><tr key={i.id}><td>{i.family_name}</td><td>{i.recipient}</td><td>{i.member_name||'—'}</td><td>{roleLabel(i.role)}</td><td>{stateLabel(i.status)}</td></tr>)}</tbody></table></div></section>}
 <footer>MedFamily © 2026 · Prototipo académico · No ingresar datos médicos reales.</footer></main></div>;
}
