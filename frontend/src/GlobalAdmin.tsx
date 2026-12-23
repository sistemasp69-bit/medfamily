import {useEffect,useState} from 'react';
import {supabase} from './supabase';
import Clinical from './Clinical';
import GlobalFamilyTools,{GlobalCreateFamily,GlobalRenameFamily,type GlobalMember} from './GlobalFamilyTools';
import {LocalAdminRequestsAdmin} from './LocalAdministration';
import {LeaderRequestsAdmin} from './LeaderAuthorization';
import IdentityAccess,{allRows,DirectoryRow,Identity,IdentityCard,Invite,roleLabel,stateLabel,errorText} from './IdentityAccess';
const db=supabase!;
type Family={id:string;name:string;owner_id:string};
type Event={id:string;member_id:string;file_path:string|null};
type Attachment={id:string;member_id:string;event_id:string;file_path:string};
type Link={id:string;family_id:string;member_id:string;user_id:string;status:string};
type Assignment={member_id:string;user_id:string};
type Access={id:string;family_id:string;user_id:string;role:string;status:string};
type Tab='overview'|'families'|'members'|'clinical'|'permissions'|'accounts'|'invites'|'leader_requests'|'local_requests';
const nav:[Tab,string][]=[['overview','Resumen'],['families','Familias'],['members','Integrantes'],['clinical','Centro médico'],['permissions','Roles y permisos'],['accounts','Cuentas'],['invites','Invitaciones'],['leader_requests','Administradores familiares']];
export default function GlobalAdmin({identity,userId,onRefreshIdentity,email,logout,changePassword}:{identity:Identity;userId:string;onRefreshIdentity:()=>Promise<void>;email:string;logout:()=>Promise<void>;changePassword:()=>void}){
 const [families,setFamilies]=useState<Family[]>([]),[members,setMembers]=useState<GlobalMember[]>([]),[events,setEvents]=useState<Event[]>([]),[attachments,setAttachments]=useState<Attachment[]>([]),[accounts,setAccounts]=useState<DirectoryRow[]>([]),[invites,setInvites]=useState<Invite[]>([]),[access,setAccess]=useState<Access[]>([]);
 const [links,setLinks]=useState<Link[]>([]),[assignments,setAssignments]=useState<Assignment[]>([]);
 const [selected,setSelected]=useState(''),[query,setQuery]=useState(''),[tab,setTab]=useState<Tab>('families'),[busy,setBusy]=useState(true),[error,setError]=useState('');
 const [inviteMember,setInviteMember]=useState(''),[patientId,setPatientId]=useState('');
 async function load(){setBusy(true);setError('');try{
 const [f,m,e,d,a,i,x,l,c]=await Promise.all([
 allRows<Family>(()=>db.from('families').select('id,name,owner_id').order('name').order('id')),
 allRows<GlobalMember>(()=>db.from('family_members').select('id,family_id,full_name,relationship,active,blood_type,birth_date,biological_sex,organ_donor,identification_number,emergency_contact').order('full_name').order('id')),
 allRows<Event>(()=>db.from('mf_clinical_events').select('id,member_id,file_path').order('id')),
 allRows<Attachment>(()=>db.from('mf_clinical_attachments').select('id,member_id,event_id,file_path').order('id')),
 allRows<DirectoryRow>(()=>db.rpc('mf_directory',{p_family_id:null}).order('username')),
 allRows<Invite>(()=>db.rpc('mf_list_invites').order('created_at',{ascending:false}).order('id')),
 allRows<Access>(()=>db.from('family_access').select('id,family_id,user_id,role,status').order('id')),
 allRows<Link>(()=>db.from('family_member_accounts').select('id,family_id,member_id,user_id,status').order('id')),
 allRows<Assignment>(()=>db.from('mf_caregiver_assignments').select('member_id,user_id').order('member_id').order('user_id'))
 ]);setFamilies(f);setMembers(m);setEvents(e);setAttachments(d);setAccounts(a);setInvites(i);setAccess(x);setLinks(l);setAssignments(c);setSelected(s=>f.some(i=>i.id===s)?s:f[0]?.id||'');
 }catch(e){setError(errorText(e));}finally{setBusy(false);}}
 useEffect(()=>{void load();},[]);
 const group=families.find(f=>f.id===selected),person=(id:string)=>accounts.find(a=>a.user_id===id), groupMembers=members.filter(m=>m.family_id===selected), ids=new Set(groupMembers.map(m=>m.id));
 const groupEvents=events.filter(e=>ids.has(e.member_id)),groupDocs=attachments.filter(a=>ids.has(a.member_id));
 const countDocs=(e:Event[],a:Attachment[])=>a.length+e.filter(r=>r.file_path&&!a.some(f=>f.event_id===r.id&&f.file_path===r.file_path)).length;
 const match=(s:string)=>s.toLowerCase().includes(query.toLowerCase().trim());
 const changeTab=(next:Tab)=>{setTab(next);setQuery('');setInviteMember('');setPatientId('');window.scrollTo({top:0,behavior:'smooth'});};
 const changeFamily=(id:string)=>{setSelected(id);setInviteMember('');setPatientId('');};
 const invite=(id:string)=>{setInviteMember(id);setTab('permissions');window.scrollTo({top:0,behavior:'smooth'});};
 const openPatient=(id:string)=>{setPatientId(id);setTab('clinical');window.scrollTo({top:0,behavior:'smooth'});};
 const stats=[['Familias',families.length],['Integrantes',members.length],['Cuentas',accounts.length],['Registros clínicos',events.length],['Archivos adjuntos',countDocs(events,attachments)],['Correos confirmados',accounts.filter(a=>a.confirmed).length]];
 return <div className="mf-global"><header className="mf-global-bar"><div><span className="mf-id-eyebrow">MEDFAMILY · ADMINISTRACIÓN</span><h2>{identity.is_principal_admin?'Administrador principal':'Administrador local'}</h2></div><div className="mf-inline-actions"><button onClick={()=>{void onRefreshIdentity();void load();}} disabled={busy}>Actualizar</button><button onClick={changePassword}>Cambiar contraseña</button><button onClick={()=>void logout()}>Cerrar sesión</button></div></header>
 <main className="mf-global-content mf-admin-v81"><div className="mf-global-intro"><h1>Panel general</h1><p>Gestiona las familias, sus integrantes y expedientes médicos.</p></div>
 <nav className="mf-admin-tabs" aria-label="Secciones de administración">{[...nav,...(identity.is_principal_admin?[['local_requests','Administradores locales'] as [Tab,string]]:[])].map(([v,l])=><button key={v} aria-pressed={tab===v} onClick={()=>changeTab(v)}>{l}</button>)}</nav>
 {error&&<p className="mf-message error" role="alert">{error}</p>}{busy&&<p role="status" className="mf-admin-loading">Actualizando información…</p>}
 {tab==='overview'&&<><IdentityCard identity={identity} email={email}/><div className="mf-global-stats">{stats.map(([l,n])=><div key={l}><span>{l}</span><strong>{busy?'…':n}</strong></div>)}</div><section className="mf-card"><h3>Acceso rápido</h3><div className="mf-inline-actions">{nav.filter(([v])=>['families','members','clinical','permissions'].includes(v)).map(([v,l])=><button key={v} className="mf-secondary-btn" onClick={()=>changeTab(v)}>{l} →</button>)}</div></section></>}
 {['families','members','clinical','permissions'].includes(tab)&&<section className="mf-admin-context"><div><small>Familia seleccionada</small><h2>{group?.name||'Sin familia seleccionada'}</h2>{group&&<p>{groupMembers.length} integrantes · {groupEvents.length} registros · {countDocs(groupEvents,groupDocs)} archivos</p>}</div><label>Cambiar familia<select value={selected} onChange={e=>changeFamily(e.target.value)}><option value="" disabled>Selecciona familia</option>{families.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select></label></section>}
 {tab==='families'&&<>
 <GlobalCreateFamily families={families} accounts={accounts} onCreated={async id=>{await load();changeFamily(id);}}/>
 <label className="mf-global-search">Buscar familia<input placeholder="Familia o administrador familiar" value={query} onChange={e=>setQuery(e.target.value)}/></label>
 <div className="mf-global-groups">{families.filter(f=>match(f.name+' '+(person(f.owner_id)?.username||''))).map(f=><button key={f.id} className={selected===f.id?'mf-global-group selected':'mf-global-group'} onClick={()=>changeFamily(f.id)}><strong>{f.name}</strong><span>Responsable: {person(f.owner_id)?.username||'Cuenta anterior'}</span><small>{members.filter(m=>m.family_id===f.id).length} integrantes · {access.filter(a=>a.family_id===f.id&&a.status==='active'&&a.user_id!==f.owner_id).length+1} cuentas activas</small></button>)}</div>
 {group&&<><GlobalRenameFamily key={group.id} group={group} refresh={load}/><section className="mf-card"><div className="mf-section-header"><div><h3>{group.name}</h3><p>Administrador familiar: {person(group.owner_id)?.username||'Cuenta anterior'}</p></div><div className="mf-inline-actions"><button className="mf-secondary-btn" onClick={()=>changeTab('members')}>Integrantes</button><button className="mf-secondary-btn" onClick={()=>changeTab('permissions')}>Roles y permisos</button><button className="mf-primary" onClick={()=>changeTab('clinical')}>Centro médico</button></div></div></section></>}
 </>}
 {tab==='members'&&(group?<GlobalFamilyTools key={group.id} group={group} members={groupMembers} refresh={load} onInvite={invite} onPatient={openPatient} associations={Object.fromEntries(groupMembers.map(m=>[m.id,[...links.filter(l=>l.member_id===m.id&&l.status!=='revoked').map(l=>(person(l.user_id)?.username||'Cuenta anterior')+' · '+(l.status==='verified'?'Verificada':'Pendiente')),...assignments.filter(a=>a.member_id===m.id).map(a=>'Cuidador: '+(person(a.user_id)?.username||'Cuenta anterior'))]]))} recordCounts={Object.fromEntries(groupMembers.map(m=>[m.id,groupEvents.filter(e=>e.member_id===m.id).length]))}/>:<p>Primero crea o selecciona una familia.</p>)}
 {tab==='clinical'&&(group?<Clinical key={group.id+':'+patientId} familyId={group.id} initialPatientId={patientId} role="global_admin" profileVersion={JSON.stringify(groupMembers)} onChanged={load} auditNames={Object.fromEntries(accounts.map(a=>[a.user_id,a.username+' · '+a.code]))}/>:<p>Selecciona una familia.</p>)}
 {tab==='permissions'&&(group?<IdentityAccess key={group.id+':'+inviteMember} identity={identity} email={email} userId={userId} familyId={group.id} isLeader members={groupMembers} access={access.filter(a=>a.family_id===selected)} refresh={load} initialMemberId={inviteMember}/>:<p>Selecciona una familia.</p>)}
 {tab==='accounts'&&<section className="mf-card"><h3>Directorio de cuentas ({accounts.length})</h3><label className="mf-global-search">Buscar cuenta<input placeholder="Correo, usuario o ID" value={query} onChange={e=>setQuery(e.target.value)}/></label><div className="mf-id-table-wrap"><table className="mf-id-table"><thead><tr><th>Usuario</th><th>ID</th><th>Correo</th><th>Tipo de cuenta</th><th>Verificación</th><th>Familias</th></tr></thead><tbody>{accounts.filter(a=>match(a.username+' '+a.code+' '+a.email)).map(a=><tr key={a.user_id}><td>{a.username}</td><td>{a.code}</td><td>{a.email}</td><td>{roleLabel(a.account_kind)}</td><td><span className={a.confirmed?'mf-id-ok':'mf-id-wait'}>{a.confirmed?'Confirmado':'Pendiente'}</span></td><td>{families.filter(f=>f.owner_id===a.user_id||access.some(x=>x.family_id===f.id&&x.user_id===a.user_id&&x.status==='active')).map(f=>f.name).join(', ')||'—'}</td></tr>)}</tbody></table></div></section>}
 {tab==='invites'&&<section className="mf-card"><h3>Invitaciones de todas las familias</h3><label className="mf-global-search">Buscar invitación<input placeholder="Familia, destinatario, estado" value={query} onChange={e=>setQuery(e.target.value)}/></label><div className="mf-id-table-wrap"><table className="mf-id-table"><thead><tr><th>Familia</th><th>Destinatario</th><th>Ficha</th><th>Rol</th><th>Estado</th></tr></thead><tbody>{invites.filter(i=>match(i.family_name+' '+i.recipient+' '+stateLabel(i.status))).map(i=><tr key={i.id}><td>{i.family_name}</td><td>{i.recipient}</td><td>{i.member_name||'—'}</td><td>{roleLabel(i.role)}</td><td>{stateLabel(i.status)}</td></tr>)}</tbody></table></div></section>}
 {tab==='leader_requests'&&<LeaderRequestsAdmin/>}
 {tab==='local_requests'&&identity.is_principal_admin&&<LocalAdminRequestsAdmin/>}
 <footer>MedFamily © 2026 · Prototipo académico · No ingresar datos médicos reales.</footer></main></div>;
}
