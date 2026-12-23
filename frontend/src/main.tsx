
import React, {
  useEffect,
  useRef,
  useState,
} from 'react';

import { createRoot } from 'react-dom/client';
import type { User } from '@supabase/supabase-js';

import { configured, supabase } from './supabase';
import './style.css';
import IdentityAccess, {IdentityCard, type Identity, rpc, allRows} from './IdentityAccess';
import GlobalAdmin from './GlobalAdmin';
import {LocalAdminRequest} from './LocalAdministration';
import {LeaderRequestCard} from './LeaderAuthorization';
import Clinical from './Clinical';
import Share from './Share';
// ===================================================
// MEDFAMILY
// RF-01: AUTENTICACION POR CORREO CONFIRMADO
// RF-02: GRUPOS E INTEGRANTES
// RF-03: ROLES, INVITACIONES Y PERMISOS
// ===================================================

type Mode =
  | 'login'
  | 'register'
  | 'forgot'
  | 'reset'
  | 'dashboard';

type View =
  | 'overview'
  | 'members'
  | 'groups'
  | 'permissions'
  | 'clinical';

type FamilyRole =
  | 'admin'
  | 'member'
  | 'caregiver';

type Family = {
  id: string;
  name: string;
  owner_id: string;
};

type Member = {
  id: string;
  full_name: string;
  relationship: string;
  birth_date: string;
  blood_type: string;
  biological_sex: string;
  organ_donor: string;
  identification_number: string;
  emergency_contact: string;
  active: boolean;
};

type FamilyAccess = {
  id: string;
  family_id: string;
  user_id: string;
  role: FamilyRole;
  status: 'pending' | 'active' | 'revoked';
};

type MemberForm = {
  full_name: string;
  relationship: string;
  birth_date: string;
  blood_type: string;
  biological_sex: string;
  organ_donor: string;
  identification_number: string;
  emergency_contact: string;
};

const initialMember: MemberForm = {
  full_name: '',
  relationship: '',
  birth_date: '',
  blood_type: 'Desconocido',
  biological_sex: 'No especificado',
  organ_donor: 'No especificado',
  identification_number: '',
  emergency_contact: '',
};

const bloodTypes = [
  'Desconocido',
  'O+',
  'O-',
  'A+',
  'A-',
  'B+',
  'B-',
  'AB+',
  'AB-',
];


function initials(value: string) {
  return value.trim().charAt(0).toUpperCase() || '?';
}

function roleName(role: string) {
  if (role === 'admin') return 'Líder de familia';
  if (role === 'member') return 'Miembro familiar';
  if (role === 'caregiver') return 'Cuidador';
  return 'Sin rol';
}

function statusName(status: string) {
  if (status === 'active') return 'Activo';
  if (status === 'pending') return 'Pendiente';
  if (status === 'revoked') return 'Revocado';
  return status;
}

// ===================================================
// APLICACION
// ===================================================

function App() {
  // -------------------------------------------------
  // AUTENTICACION
  // -------------------------------------------------

  const [mode, setMode] =
    useState<Mode>('login');

  const [view, setView] =
    useState<View>(new URLSearchParams(location.search).has('mf_member') ? 'clinical' : 'overview');

  const [user, setUser] =
    useState<User | null>(null);

  const [email, setEmail] =
    useState('');

  const [password, setPassword] =
    useState('');

  // -------------------------------------------------
  // MENSAJES
  // -------------------------------------------------

  const [error, setError] =
    useState('');

  const [notice, setNotice] =
    useState('');

  const [busy, setBusy] =
    useState(false);

  const [loading, setLoading] =
    useState(false);

  // -------------------------------------------------
  // FAMILIAS
  // -------------------------------------------------

  const [families, setFamilies] =
    useState<Family[]>([]);

  const [family, setFamily] =
    useState<Family | null>(null);

  const [newGroup, setNewGroup] =
    useState('');

  // -------------------------------------------------
  // INTEGRANTES
  // -------------------------------------------------

  const [roster,setRoster]=useState<Pick<Member,'id'|'full_name'|'relationship'|'active'>[]>([]);
  const [members, setMembers] =
    useState<Member[]>([]);

  const [memberForm, setMemberForm] =
    useState<MemberForm>(initialMember);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [showMemberForm, setShowMemberForm] =
    useState(false);

  const [query, setQuery] =
    useState('');

  // -------------------------------------------------
  // RF-03: ACCESOS E INVITACIONES
  // -------------------------------------------------

  const [accessList, setAccessList] =
    useState<FamilyAccess[]>([]);

  const [inviteMemberId,setInviteMemberId]=useState('');
  const [identity, setIdentity] = useState<Identity | null>(null);
  const [accountKind, setAccountKind] = useState<'leader'|'member'|'local'>('member');

  // Evita mostrar integrantes de un grupo anterior
  // cuando se cambia rápidamente de familia.
  const memberRequest = useRef(0);
  const initialRouteUser = useRef('');
  const recovering = useRef(new URLSearchParams(location.hash.slice(1)).get('type')==='recovery');

  const ownedFamilies = families.filter(f=>f.owner_id===user?.id);
  const canCreateFamily = identity?.account_kind==='leader' && ownedFamilies.length===0;
  const wantsLeader = user?.user_metadata?.mf_admin_requested===true;

  const isFamilyAdmin = Boolean(
    family &&
    user &&
    family.owner_id === user.id
  );

  const currentAccess = accessList.find(
    (entry) =>
      entry.family_id === family?.id &&
      entry.user_id === user?.id &&
      entry.status === 'active'
  );

  const currentRole: FamilyRole | null =
    isFamilyAdmin
      ? 'admin'
      : currentAccess?.role || null;

  const activeMembers =
    members.filter((member) => member.active);

  const visibleMembers =
    members.filter((member) =>
      (
        member.full_name +
        ' ' +
        member.relationship
      )
        .toLowerCase()
        .includes(query.toLowerCase())
    );

  // En esta etapa solo el propietario puede
  // consultar fichas completas de integrantes.
  // Los permisos clínicos individuales siguen
  // pendientes de implementar.
  const canReadMemberDirectory =
    isFamilyAdmin;

  // -------------------------------------------------
  // CONTROL DE ERRORES
  // -------------------------------------------------

  function showError(problem: unknown) {
    console.error('MedFamily:', problem);

    if (problem instanceof Error) {
      setError(problem.message);
      return;
    }

    if (
      typeof problem === 'object' &&
      problem !== null
    ) {
      const item = problem as {
        message?: string;
        details?: string;
        hint?: string;
        code?: string;
      };

      const message = [
        item.message,
        item.details,
        item.hint,
        item.code
          ? 'Código: ' + item.code
          : '',
      ]
        .filter(Boolean)
        .join(' | ');

      setError(
        message || 'Ocurrió un problema.'
      );

      return;
    }

    setError(String(problem));
  }

  async function run(
    action: () => Promise<void>
  ) {
    setBusy(true);
    setError('');
    setNotice('');

    try {
      await action();
    } catch (problem) {
      showError(problem);
    } finally {
      setBusy(false);
    }
  }

  // -------------------------------------------------
  // LIMPIAR DATOS LOCALES
  // -------------------------------------------------

  function clearLocalData() {
    memberRequest.current += 1;
    initialRouteUser.current = '';

    setUser(null);
    setFamilies([]);
    setFamily(null);
    setMembers([]); setRoster([]);
    setAccessList([]);

    setMemberForm(initialMember);
    setEditingId(null);
    setShowMemberForm(false);

    setIdentity(null);
    setInviteMemberId('');
    setPassword('');

    setView('overview');
  }

  // =================================================
  // RF-03: CARGAR LOS ACCESOS
  // =================================================

  async function loadAccess() {
    const client = supabase;

    if (!client) return;

    setAccessList(await allRows<FamilyAccess>(()=>client.from('family_access').select('id,family_id,user_id,role,status').order('id')));
  }

  // =================================================
  // RF-02: CARGAR INTEGRANTES
  // =================================================

  async function loadMembers(
    group: Family,
    userId: string
  ) {
    const client = supabase;

    if (!client) return;

    const requestId =
      ++memberRequest.current;

    setMembers([]); setRoster([]);

    setLoading(true);

    try {
      if (group.owner_id !== userId) {
        const list=await rpc('mf_family_roster',{p_family_id:group.id});
        if(requestId===memberRequest.current)setRoster(list||[]);
        return;
      }
      const {
        data,
        error: requestError,
      } = await client
        .from('family_members')
        .select(
          'id,full_name,relationship,birth_date,blood_type,biological_sex,organ_donor,identification_number,emergency_contact,active'
        )
        .eq('family_id', group.id)
        .order(
          'created_at',
          { ascending: true }
        );

      if (requestError) {
        throw requestError;
      }

      if (
        requestId === memberRequest.current
      ) {
        setMembers(
          (data || []) as Member[]
        );
      }
    } catch (problem) {
      if (
        requestId === memberRequest.current
      ) {
        showError(problem);
      }
    } finally {
      if (
        requestId === memberRequest.current
      ) {
        setLoading(false);
      }
    }
  }

  // =================================================
  // RF-02 + RF-03: CARGAR TODAS LAS FAMILIAS
  // =================================================

  async function loadFamilies(
    userId: string,
    preferredId?: string
  ) {
    const client = supabase;

    if (!client) return;

    try {
      // RLS decide qué grupos son visibles.
      // Incluye grupos propios y compartidos activos.
      const groups = await allRows<Family>(()=>client.from('families').select('id,name,owner_id').order('created_at').order('id'));

      setFamilies(groups);

      const selected =
        groups.find(
          (group) =>
            group.id === (preferredId || new URLSearchParams(location.search).get('mf_family'))
        ) ||
        groups.find(
          (group) =>
            group.id === family?.id
        ) ||
        groups[0] ||
        null;

      setFamily(selected);

      if (selected) {
        await loadMembers(
          selected,
          userId
        );
      } else {
        memberRequest.current += 1;
        setMembers([]); setRoster([]);
      }
    } catch (problem) {
      showError(problem);
    }
  }

  // =================================================
  // RF-01: COMPROBAR SESION Y CORREO CONFIRMADO
  // =================================================

  async function routeSession() {
    const client = supabase;

    if (!client || recovering.current) return;

    try {
      const {
        data: { user: currentUser },
        error: userError,
      } = await client.auth.getUser();

      if (recovering.current) return;
      if (userError || !currentUser) {
        clearLocalData();
        setMode('login');
        return;
      }

      if (!currentUser.email || !currentUser.email_confirmed_at) {
        clearLocalData();
        setMode('login');
        setError('Confirma tu correo electrónico antes de ingresar a MedFamily.');
        return;
      }

      const info = await rpc('mf_sync_identity') as Identity;
      if (recovering.current) return;
      setIdentity(info);
      setUser(currentUser);
      if(initialRouteUser.current!==currentUser.id){
        initialRouteUser.current=currentUser.id;
        if(!info.is_global_admin && !new URLSearchParams(location.search).has('mf_member')){
          if(info.account_kind==='member')setView((currentUser.user_metadata?.mf_admin_requested===true||currentUser.user_metadata?.mf_local_admin_requested===true)?'groups':'permissions');
          else setView('overview');
        }
      }
      setMode('dashboard');
      if (!info.is_global_admin) { await loadAccess(); await loadFamilies(currentUser.id); }
    } catch (problem) {
      showError(problem);
    }
  }

  useEffect(()=>{
    if(mode!=='dashboard'||!identity?.is_local_admin)return;
    let alive=true;
    const timer=window.setInterval(()=>{void rpc('mf_sync_identity').then((next:Identity)=>{if(alive&&!next.is_global_admin)void routeSession();}).catch(()=>{});},15000);
    return()=>{alive=false;window.clearInterval(timer);};
  },[mode,identity?.is_local_admin]);

  useEffect(() => {
    const client = supabase;

    if (!client) return;

    void routeSession();

    const {
      data: { subscription },
    } = client.auth.onAuthStateChange(
      (event) => {
        if (event === 'PASSWORD_RECOVERY') {
          recovering.current = true;
          setPassword('');
          setMode('reset');
          return;
        }
        if (recovering.current) return;
        // Permite que Supabase termine de
        // actualizar el token antes de consultarlo.
        setTimeout(
          () => {
            void routeSession();
          },
          0
        );
      }
    );

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  // RNF-03 parcial: cierre por inactividad en el navegador abierto.
  useEffect(() => {
    if (!user || mode !== 'dashboard' || !supabase) return;
    const client = supabase;
    const limit = 15 * 60 * 1000;
    let lastActivity = Date.now();
    let expired = false;
    function check() {
      if (!expired && Date.now() - lastActivity >= limit) {
        expired = true;
        clearLocalData();
        setMode('login');
        setNotice('Sesión cerrada por 15 minutos de inactividad.');
        void client.auth.signOut({scope:'local'}).then(({error}) => {if(error) showError(error);});
      }
    }
    function activity() {check(); if (!expired) lastActivity = Date.now();}
    const events = ['pointerdown','keydown','touchstart','scroll','wheel','input','change'];
    events.forEach(event => window.addEventListener(event,activity,{passive:true}));
    document.addEventListener('visibilitychange',check);
    const timer = window.setInterval(check,1000);
    return () => {window.clearInterval(timer); events.forEach(event => window.removeEventListener(event,activity)); document.removeEventListener('visibilitychange',check);};
  }, [user?.id,mode]);

  // =================================================
  // RF-01: LOGIN Y REGISTRO
  // =================================================

  async function submitAuth(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    const client = supabase;

    if (!client) return;

    await run(async () => {
      if (mode === 'reset') {
        const { error } = await client.auth.updateUser({password});
        if (error) throw error;
        const {error: signOutError} = await client.auth.signOut();
        if (signOutError) throw signOutError;
        recovering.current = false;
        clearLocalData();
        setMode('login');
        setNotice('Contraseña actualizada. Inicia sesión nuevamente.');
        return;
      }
      if (mode === 'register') {
        if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(email.trim())) throw new Error('Escribe un correo completo, por ejemplo nombre@gmail.com.');
        const {
          error: authError,
        } = await client.auth.signUp({
          email: email.trim().toLowerCase(),
          password,
          options: { data: {mf_account_kind:'member',mf_admin_requested:accountKind==='leader',mf_local_admin_requested:accountKind==='local'}, emailRedirectTo: new URL(import.meta.env.BASE_URL, location.href).href },
        });

        if (authError) {
          throw authError;
        }

        setMode('login');
        setNotice(
          accountKind==='local' ? 'Confirma tu correo e inicia sesión para enviar la solicitud al administrador principal.' : accountKind==='leader' ? 'Confirma tu correo e inicia sesión. MedFamily enviará tu solicitud al administrador general para que genere el código de seguridad.' : 'Revisa tu correo y pulsa Confirmar mi cuenta antes de iniciar sesión.'
        );

        return;
      }

      if (mode === 'forgot') {
        const {
          error: authError,
        } = await client.auth
          .resetPasswordForEmail(
            email,
            {
              redirectTo:
                new URL(import.meta.env.BASE_URL, window.location.href).href,
            }
          );

        if (authError) {
          throw authError;
        }

        setNotice(
          'Si el correo existe, recibirás instrucciones.'
        );

        return;
      }

      const {
        error: authError,
      } = await client.auth
        .signInWithPassword({
          email,
          password,
        });

      if (authError) {
        throw authError;
      }

      await routeSession();
    });
  }

  // =================================================
  // RF-01: CERRAR SESION
  // =================================================

  async function logout() {
    const client = supabase;

    if (!client) return;

    await run(async () => {
      const {
        error: authError,
      } = await client.auth.signOut();

      if (authError) {
        throw authError;
      }

      clearLocalData();
      setMode('login');
    });
  }

  // =================================================
  // RF-02: CREAR GRUPO
  // =================================================

  async function createGroup(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    const client = supabase;

    if (!client || !user) return;
    if (identity?.account_kind !== 'leader') {setError('Solicita un código de seguridad al administrador general.');return;}
    if (ownedFamilies.length>0) {setError('Ya tienes una familia. Añade integrantes en tu familia existente.');return;}

    const name = newGroup.trim();

    if (
      name.length < 2 ||
      name.length > 100
    ) {
      setError(
        'El nombre debe tener de 2 a 100 caracteres.'
      );

      return;
    }

    await run(async () => {
      const {
        data,
        error: saveError,
      } = await client
        .from('families')
        .insert({
          owner_id: user.id,
          name,
        })
        .select(
          'id,name,owner_id'
        )
        .single();

      if (saveError) {
        throw saveError;
      }

      setNewGroup('');

      await loadAccess();

      await loadFamilies(
        user.id,
        data.id
      );

      setNotice(
        'Grupo creado correctamente.'
      );
    });
  }

  // =================================================
  // SELECCIONAR GRUPO
  // =================================================

  async function chooseGroup(
    group: Family
  ) {
    if (!user) return;

    setError('');
    setNotice('');

    setFamily(group);
    setInviteMemberId('');
    setMembers([]); setRoster([]);
    setShowMemberForm(false);
    setEditingId(null);
    setMemberForm(initialMember);

    setView('overview');

    await loadMembers(
      group,
      user.id
    );
  }

  // =================================================
  // RF-02: REGISTRAR INTEGRANTE
  // =================================================

  async function addMember(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    const client = supabase;

    if (
      !client ||
      !family ||
      !isFamilyAdmin || !user
    ) {
      setError(
        'Solo el propietario puede registrar integrantes.'
      );

      return;
    }

    const name =
      memberForm.full_name.trim();

    const relationship =
      memberForm.relationship.trim();

    if (
      name.length < 2 ||
      relationship.length < 2 ||
      !memberForm.birth_date
    ) {
      setError(
        'Completa los campos del integrante.'
      );

      return;
    }

    const today = new Date()
      .toISOString()
      .slice(0, 10);

    if (
      memberForm.birth_date > today
    ) {
      setError(
        'La fecha de nacimiento no puede ser futura.'
      );

      return;
    }

    const targetFamilyId =
      family.id;

    await run(async () => {
      const payload = {...memberForm, full_name: name, relationship};
      const query = editingId
        ? client.from('family_members').update(payload).eq('id', editingId).eq('family_id', targetFamilyId)
        : client.from('family_members').insert({...payload, family_id: targetFamilyId});
      const {data: savedMember,error: saveError} = await query.select('id').single();
      if (saveError) throw saveError;
      await loadMembers(family, user.id);
      setMemberForm(initialMember);
      setEditingId(null);
      setShowMemberForm(false);

      const submitter=(event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement|null;
      if(submitter?.value==='invite' && savedMember){
        setInviteMemberId(savedMember.id);setView('permissions');
        setNotice('Ficha guardada. Completa el correo y la contraseña inicial, o invita por ID.');
      }else setNotice('Integrante guardado correctamente.');
    });
  }

  // =================================================
  // RF-02: DESACTIVAR INTEGRANTE
  // =================================================

  async function deactivate(
    memberId: string
  ) {
    const client = supabase;

    if (
      !client ||
      !family ||
      !isFamilyAdmin
    ) {
      setError(
        'No tienes permisos para desactivar.'
      );

      return;
    }

    const targetFamilyId =
      family.id;

    await run(async () => {
      const {
        error: updateError,
      } = await client
        .from('family_members')
        .update({
          active: false,
        })
        .eq('id', memberId)
        .eq(
          'family_id',
          targetFamilyId
        )
        .select('id')
        .single();

      if (updateError) {
        throw updateError;
      }

      setMembers((previous) =>
        previous.map((member) =>
          member.id === memberId
            ? {
                ...member,
                active: false,
              }
            : member
        )
      );

      setNotice(
        'Integrante desactivado sin eliminar sus datos.'
      );
    });
  }

  // =================================================
  // RF-03: ENVIAR INVITACION
  // =================================================

  function renderAuthentication() {
    return (
      <div className="mf-auth-layout">
        <section className="mf-auth-aside">
          <div className="mf-auth-brand">
            <span className="mf-mark">
              ✚
            </span>

            <b>
              med<span>family</span>
            </b>
          </div>

          <div className="mf-auth-message">
            <span className="mf-kicker light">
              TU SALUD, TU FAMILIA, TU CONTROL
            </span>

            <h1>
              Cuidar a los tuyos empieza
              con tenerlo todo{' '}
              <em>organizado.</em>
            </h1>

            <p>
              Una plataforma para organizar
              grupos familiares, proteger
              cuentas y gestionar la
              información de forma privada.
            </p>

            <div className="mf-auth-benefits">
              <span>✓ Acceso protegido</span>
              <span>✓ Grupos separados</span>
              <span>✓ Correo confirmado</span>
            </div>
          </div>

          <div className="mf-auth-bottom">
            MedFamily · Prototipo académico
            · Datos ficticios
          </div>
        </section>

        <main className="mf-auth-main">
          <div className="mf-auth-box">
            <span className="mf-auth-chip">
              ✦ Acceso seguro
            </span>

            {!configured ? (
              <>
                <h2>Conexión pendiente</h2>

                <p>
                  Revisa el archivo
                  {' '}
                  <code>
                    frontend/.env
                  </code>
                </p>
              </>
            ) : mode === 'reset' ? (
              <><h2>Nueva contraseña</h2><form onSubmit={submitAuth}>
                <label>Contraseña nueva (mínimo 12 caracteres)
                  <input type="password" minLength={12} required autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)}/>
                </label><button type="submit" className="mf-primary" disabled={busy}>Guardar contraseña</button><button type="button" onClick={()=>{recovering.current=false;void logout();}}>Cancelar y volver al login</button>
              </form></>
            ) : (
              <>
                <h2>
                  {mode === 'register'
                    ? 'Crear una cuenta'
                    : mode === 'forgot'
                      ? 'Recuperar acceso'
                      : 'Bienvenido de nuevo'}
                </h2>

                <p>
                  {mode === 'register'
                    ? 'Elige si recibirás invitaciones o solicitarás autorización para administrar una familia.'
                    : mode === 'forgot'
                      ? 'Te enviaremos instrucciones de recuperación.'
                      : 'Inicia sesión para entrar a tu espacio familiar.'}
                </p>

                <form
                  onSubmit={submitAuth}
                >
                  {mode === 'register' && <label>Tipo de cuenta
                    <select value={accountKind} onChange={e=>setAccountKind(e.target.value as 'leader'|'member'|'local')}>
                      <option value="member">Miembro · recibir invitaciones</option>
                      <option value="leader">Administrador familiar · requiere autorización</option>
                      <option value="local">Administrador local · aprobación del principal</option>
                    </select>
                    <small>{accountKind==='local'?'El administrador principal debe aprobar tu acceso global.':accountKind==='leader'?'Requiere un código de seguridad emitido por el administrador general después de confirmar tu correo.':'Entra a las familias que te inviten. El rol de cuidador se otorga al aceptar una invitación.'}</small>
                  </label>}
                  <label>
                    Correo electrónico

                    <input
                      type="email"
                      required
                      value={email}
                      placeholder="nombre@correo.com"
                      autoComplete="email"
                      onChange={(event) =>
                        setEmail(
                          event.target.value
                        )
                      }
                    />
                  </label>


                  {mode !== 'forgot' && (
                    <label>
                      Contraseña

                      <input
                        type="password"
                        required
                        value={password}
                        placeholder="Tu contraseña"
                        minLength={
                          mode === 'register'
                            ? 12
                            : undefined
                        }
                        autoComplete={
                          mode === 'register'
                            ? 'new-password'
                            : 'current-password'
                        }
                        onChange={(event) =>
                          setPassword(
                            event.target.value
                          )
                        }
                      />
                    </label>
                  )}

                  <button
                    type="submit"
                    className="mf-primary"
                    disabled={busy}
                  >
                    {busy
                      ? 'Procesando...'
                      : mode === 'register'
                        ? 'Crear cuenta →'
                        : mode === 'forgot'
                          ? 'Enviar instrucciones →'
                          : 'Entrar a MedFamily →'}
                  </button>
                </form>

                <div className="mf-auth-links">
                  <button
                    type="button"
                    onClick={() =>
                      setMode(
                        mode === 'register'
                          ? 'login'
                          : 'register'
                      )
                    }
                  >
                    {mode === 'register'
                      ? 'Ya tengo cuenta'
                      : 'Crear cuenta'}
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setMode(
                        mode === 'forgot'
                          ? 'login'
                          : 'forgot'
                      )
                    }
                  >
                    {mode === 'forgot'
                      ? 'Volver a ingresar'
                      : 'Olvidé mi contraseña'}
                  </button>
                </div>
              </>
            )}

            {error && (
              <div
                className="mf-message error"
                role="alert"
              >
                {error}
              </div>
            )}

            {notice && (
              <div
                className="mf-message success"
                role="status"
              >
                {notice}
              </div>
            )}

            <div className="mf-security-note">
              🔒 Sesión con Supabase Auth
              y confirmación de correo electrónico
            </div>
          </div>
        </main>
      </div>
    );
  }

  // =================================================
  // NAVEGACION LATERAL
  // =================================================

  function renderSidebar() {
    return (
      <aside className="mf-sidebar">
        <div className="mf-logo">
          <span className="mf-mark">
            ✚
          </span>

          <b>
            med<span>family</span>
          </b>
        </div>

        <div className="mf-side-caption">
          ESPACIO DE TRABAJO
        </div>

        <div className="mf-side-group">
          🏠

          <span>
            {family?.name ||
              'Sin grupo seleccionado'}
          </span>
        </div>

        <div className="mf-side-caption">
          MENÚ PRINCIPAL
        </div>

        <nav
          className="mf-nav"
          aria-label="Menú principal"
        >
          {(
            [
              [
                'overview',
                '◫',
                'Resumen',
              ],
              [
                'members',
                '♙',
                'Integrantes',
              ],
              [
                'groups',
                '▦',
                'Mi familia',
              ],
              [
                'permissions',
                '♧',
                'Roles y permisos',
              ],
              ['clinical','✚','Centro médico'],
            ] as const
          ).map(
            ([id, symbol, label]) => (
              <button
                key={id}
                type="button"
                className={
                  view === id
                    ? 'active'
                    : ''
                }
                onClick={() => {
                  setView(id);
                  if(id!=='permissions')setInviteMemberId('');
                  setError('');
                  setNotice('');
                }}
              >
                <span>{symbol}</span>

                {label}

                {view === id && (
                  <small>●</small>
                )}
              </button>
            )
          )}
        </nav>

        <div className="mf-sidebar-bottom">
          <div className="mf-sidebar-status">
            <span>●</span>
            {' '}
            Entorno académico
          </div>

          <div className="mf-side-user">
            <div className="mf-side-avatar">
              {initials(
                user?.email || 'U'
              )}
            </div>

            <div>
              <b>Cuenta familiar</b>

              <small
                title={user?.email}
              >
                {user?.email}
              </small>
            </div>
          </div>

          <button type="button" className="mf-side-logout" onClick={()=>{recovering.current=true;setPassword('');setMode('reset');}}>Cambiar contraseña</button>
          <button
            type="button"
            className="mf-side-logout"
            disabled={busy}
            onClick={logout}
          >
            ↪ Cerrar sesión
          </button>
        </div>
      </aside>
    );
  }

  // =================================================
  // DASHBOARD: RESUMEN
  // =================================================

  function renderOverview() {
    return (
      <>
        {identity && <IdentityCard identity={identity} email={user?.email||''}/>}
        <section className="mf-hero-banner">
          <div>
            <span>
              ✦ BIENVENIDO A MEDFAMILY
            </span>

            <h2>
              Todo lo importante,
              <br />
              mejor organizado.
            </h2>

            <p>
              Administra tu familia y consulta los espacios a los que te hayan invitado.
            </p>

            <button
              type="button"
              onClick={() =>
                setView('groups')
              }
            >
              Explorar mis grupos
              {' '}
              <b>↗</b>
            </button>
          </div>

          <div
            className="mf-hero-art"
            aria-hidden="true"
          >
            <div className="mf-orbit one" />
            <div className="mf-orbit two" />

            <div className="mf-art-icon">
              ✚
            </div>

            <div className="mf-floating a">
              ♥
            </div>

            <div className="mf-floating b">
              ✦
            </div>
          </div>
        </section>

        <div className="mf-stat-grid">
          <div className="mf-stat-card">
            <div className="mf-stat-icon blue">
              ▦
            </div>

            <span>
              Grupos familiares
            </span>

            <strong>
              {families.length}
            </strong>

            <small>
              Propios y compartidos
            </small>
          </div>

          <div className="mf-stat-card">
            <div className="mf-stat-icon teal">
              ♙
            </div>

            <span>
              Integrantes activos
            </span>

            <strong>
              {canReadMemberDirectory
                ? activeMembers.length
                : roster.filter(m=>m.active).length}
            </strong>

            <small>
              {canReadMemberDirectory
                ? 'En el grupo seleccionado'
                : 'Directorio familiar de consulta'}
            </small>
          </div>

          <div className="mf-stat-card">
            <div className="mf-stat-icon violet">
              ◈
            </div>

            <span>
              Seguridad
            </span>

            <strong>
              Correo
            </strong>

            <small>
              Correo verificado
            </small>
          </div>
        </div>

        <div className="mf-two-col">
          <section className="mf-card">
            <div className="mf-card-head">
              <div>
                <h3>
                  Grupos familiares
                </h3>

                <p>
                  Selecciona un espacio
                </p>
              </div>

              <button
                type="button"
                className="mf-inline-action"
                onClick={() =>
                  setView('groups')
                }
              >
                Ver todos ↗
              </button>
            </div>

            <div className="mf-mini-groups">
              {families.length === 0 ? (
                <p>
                  Aún no tienes una familia disponible. {identity?.account_kind==='leader'?'Crea tu familia desde Mi familia.':'Solicita una invitación al líder o revisa Roles y permisos.'}
                </p>
              ) : (
                families.map(
                  (group) => (
                    <button
                      key={group.id}
                      type="button"
                      className={
                        family?.id === group.id
                          ? 'current'
                          : ''
                      }
                      onClick={() =>
                        void chooseGroup(
                          group
                        )
                      }
                    >
                      <span>⌂</span>

                      <b>
                        {group.name}
                      </b>

                      <small>
                        {family?.id ===
                        group.id
                          ? 'Seleccionado ✓'
                          : 'Abrir →'}
                      </small>
                    </button>
                  )
                )
              )}
            </div>

            {family && (
              <div className="mf-help-note">
                Tu rol en{' '}
                <b>{family.name}</b>:
                {' '}
                {roleName(
                  currentRole || ''
                )}
              </div>
            )}
          </section>

          <section className="mf-card">
            <div className="mf-card-head">
              <div>
                <h3>
                  Próximos módulos
                </h3>

                <p>
                  Plan académico
                </p>
              </div>
            </div>

            <div className="mf-roadmap">
              <div>
                <i>01</i>

                <span>
                  <b>
                    Historial médico
                  </b>

                  <small>
                    RF-04 a RF-09
                    · Pendiente
                  </small>
                </span>
              </div>

              <div>
                <i>02</i>

                <span>
                  <b>
                    Medicamentos
                  </b>

                  <small>
                    RF-10 a RF-12
                    · Pendiente
                  </small>
                </span>
              </div>

              <div>
                <i>03</i>

                <span>
                  <b>
                    Citas médicas
                  </b>

                  <small>
                    RF-13 a RF-16
                    · Pendiente
                  </small>
                </span>
              </div>
            </div>
          </section>
        </div>
      </>
    );
  }

  // =================================================
  // DASHBOARD: GRUPOS
  // =================================================

  function renderGroups() {
    return (
      <div className="mf-two-col groups">
        <section className="mf-card">
          <div className="mf-card-head">
            <div>
              <h3>Mi familia y accesos</h3>

              <p>
                Cada administrador familiar puede crear una sola familia. Las familias compartidas aparecen al aceptar una invitación.
              </p>
            </div>

            <span className="mf-count">
              {families.length}
            </span>
          </div>

          <div className="mf-group-grid">
            {families.map(
              (group) => (
                <button
                  key={group.id}
                  type="button"
                  className={
                    'mf-group-tile ' +
                    (family?.id ===
                    group.id
                      ? 'current'
                      : '')
                  }
                  onClick={() =>
                    void chooseGroup(
                      group
                    )
                  }
                >
                  <div className="mf-group-icon">
                    ⌂
                  </div>

                  <b>
                    {group.name}
                  </b>

                  <span>
                    {family?.id ===
                    group.id
                      ? 'Seleccionado ✓'
                      : 'Seleccionar grupo →'}
                  </span>

                  <small>
                    {group.owner_id ===
                    user?.id
                      ? 'Administras este grupo'
                      : 'Grupo compartido'}
                  </small>
                </button>
              )
            )}
          </div>

          {families.length === 0 && (
            <div className="mf-empty">
              <span>⌂</span>

              <b>
                Sin grupos familiares
              </b>

              <p>
                {identity?.account_kind==='leader'?'Crea tu familia.':'Espera una invitación del administrador familiar.'}
              </p>
            </div>
          )}
        </section>

        {canCreateFamily && <section className="mf-card">
          <div className="mf-card-head"><div><h3>Crear mi familia</h3><p>Podrás crear una sola familia y añadir a sus integrantes desde Roles y permisos.</p></div></div>
          <form className="mf-form" onSubmit={createGroup}>
            <label>Nombre de la familia<input required minLength={2} maxLength={100} value={newGroup} placeholder="Ej. Familia Bermeo" onChange={event=>setNewGroup(event.target.value)}/></label>
            <button type="submit" className="mf-primary" disabled={busy}>Crear mi familia</button>
          </form>
        </section>}
        {ownedFamilies.length>0&&<section className="mf-card"><h3>Tu familia ya está creada</h3><p>No necesitas crear otra familia para añadir participantes. Selecciona la tuya y abre Roles y permisos.</p>
          {ownedFamilies.length>1&&<p className="mf-help-note">Tienes {ownedFamilies.length} familias creadas antes de la nueva regla. Se conservan para proteger sus datos; no puedes crear más.</p>}
          <button type="button" className="mf-primary" onClick={()=>{void chooseGroup(ownedFamilies.find(f=>f.id===family?.id)||ownedFamilies[0]);setView('permissions');}}>Invitar a mi familia</button>
        </section>}
        {identity&&<LocalAdminRequest autoRequest={user?.user_metadata?.mf_local_admin_requested===true} onRefresh={routeSession}/>}
        {identity?.account_kind==='member'&&<LeaderRequestCard autoRequest={wantsLeader} onAuthorized={async()=>{await routeSession();}}/>}
      </div>
    );
  }

  // =================================================
  // DASHBOARD: INTEGRANTES
  // =================================================

  function renderMembers() {
    return (
      <section className="mf-card">
        <div className="mf-card-head">
          <div>
            <h3>
              Directorio familiar
            </h3>

            <p>
              Grupo:{' '}
              <b>
                {family?.name ||
                  'Selecciona un grupo'}
              </b>
            </p>
          </div>

          {isFamilyAdmin && (
            <button
              type="button"
              className="mf-primary small"
              disabled={
                !family || busy
              }
              onClick={() => {
                setEditingId(null);
                setMemberForm(initialMember);
                setShowMemberForm(previous => !previous);
              }}
            >
              {showMemberForm
                ? 'Cancelar'
                : '+ Nuevo integrante'}
            </button>
          )}
        </div>

        {!family && (
          <div className="mf-help-note">
            Selecciona primero
            un grupo familiar.
          </div>
        )}

        {family && !canReadMemberDirectory && <div>
          <p className="mf-help-note">Directorio familiar de consulta. Las fichas clínicas de otros integrantes son privadas.</p>
          <div className="mf-id-table-wrap"><table className="mf-id-table"><thead><tr><th>Integrante</th><th>Parentesco</th><th>Estado</th></tr></thead><tbody>{roster.map(m=><tr key={m.id}><td>{m.full_name}</td><td>{m.relationship}</td><td>{m.active?'Activo':'Inactivo'}</td></tr>)}</tbody></table>{!roster.length&&<p>No hay integrantes registrados.</p>}</div>
        </div>}

        {isFamilyAdmin &&
          showMemberForm && (
            <form
              className="mf-member-form"
              onSubmit={addMember}
            >
              <div className="mf-form-grid">
                <label>
                  Nombre ficticio

                  <input
                    required
                    minLength={2}
                    maxLength={80}
                    value={
                      memberForm.full_name
                    }
                    placeholder="Ej. María Ejemplo"
                    onChange={(event) =>
                      setMemberForm({
                        ...memberForm,
                        full_name:
                          event.target.value,
                      })
                    }
                  />
                </label>

                <label>
                  Parentesco

                  <input
                    required
                    minLength={2}
                    maxLength={50}
                    value={
                      memberForm.relationship
                    }
                    placeholder="Ej. Madre, primo"
                    onChange={(event) =>
                      setMemberForm({
                        ...memberForm,
                        relationship:
                          event.target.value,
                      })
                    }
                  />
                </label>

                <label>
                  Fecha de nacimiento

                  <input
                    required
                    type="date"
                    max={
                      new Date()
                        .toISOString()
                        .slice(0, 10)
                    }
                    value={
                      memberForm.birth_date
                    }
                    onChange={(event) =>
                      setMemberForm({
                        ...memberForm,
                        birth_date:
                          event.target.value,
                      })
                    }
                  />
                </label>

                <label>
                  Grupo sanguíneo

                  <select
                    value={
                      memberForm.blood_type
                    }
                    onChange={(event) =>
                      setMemberForm({
                        ...memberForm,
                        blood_type:
                          event.target.value,
                      })
                    }
                  >
                    {bloodTypes.map(
                      (value) => (
                        <option
                          key={value}
                          value={value}
                        >
                          {value}
                        </option>
                      )
                    )}
                  </select>
                </label>
                <label>Sexo biológico
                  <select value={memberForm.biological_sex} onChange={e => setMemberForm({...memberForm, biological_sex:e.target.value})}>
                    {['No especificado','Femenino','Masculino','Intersexual'].map(v => <option key={v}>{v}</option>)}
                  </select>
                </label>
                <label>Donante de órganos
                  <select value={memberForm.organ_donor} onChange={e => setMemberForm({...memberForm,organ_donor:e.target.value})}>
                    {['No especificado','Sí','No'].map(v => <option key={v}>{v}</option>)}
                  </select>
                </label>
                <label>Identificación (ficticia)
                  <input maxLength={50} value={memberForm.identification_number} onChange={e => setMemberForm({...memberForm,identification_number:e.target.value})}/>
                </label>
                <label>Contactos de emergencia (ficticios)
                  <input maxLength={300} value={memberForm.emergency_contact} placeholder="Nombre / teléfono" onChange={e => setMemberForm({...memberForm,emergency_contact:e.target.value})}/>
                </label>
              </div>

              <button
                type="submit"
                className="mf-primary"
                disabled={busy}
              >
                Guardar ficha
              </button>
              <button type="submit" value="invite" disabled={busy} className="mf-primary">Guardar e invitar / crear cuenta →</button>
            </form>
          )}

        {canReadMemberDirectory && (
          <>
            <div className="mf-search-row">
              <input
                value={query}
                aria-label="Buscar integrantes"
                placeholder="⌕ Buscar por nombre o parentesco..."
                onChange={(event) =>
                  setQuery(
                    event.target.value
                  )
                }
              />

              <span>
                {visibleMembers.length}
                {' '}
                registros
              </span>
            </div>

            {loading ? (
              <p>
                Cargando integrantes...
              </p>
            ) : (
              <div className="mf-table-wrap">
                <table className="mf-table">
                  <thead>
                    <tr>
                      <th>Integrante</th>
                      <th>Parentesco</th>
                      <th>Nacimiento</th>
                      <th>Sangre</th>
                      <th>Estado</th>
                      <th>Acción</th>
                    </tr>
                  </thead>

                  <tbody>
                    {visibleMembers.map(
                      (member) => (
                        <tr key={member.id}>
                          <td>
                            <span className="mf-person">
                              <i>
                                {initials(
                                  member.full_name
                                )}
                              </i>

                              <b>
                                {member.full_name}
                              </b>
                            </span>
                          </td>

                          <td>
                            {member.relationship}
                          </td>

                          <td>
                            {member.birth_date}
                          </td>

                          <td>
                            {member.blood_type}
                          </td>

                          <td>
                            <span
                              className={
                                'mf-status ' +
                                (member.active
                                  ? 'yes'
                                  : 'no')
                              }
                            >
                              ●{' '}
                              {member.active
                                ? 'Activo'
                                : 'Inactivo'}
                            </span>
                          </td>

                          <td>
                            {isFamilyAdmin && <button type="button" className="mf-quiet-btn" disabled={busy} onClick={() => {
                              const {id,active,...form} = member;
                              setMemberForm(form);
                              setEditingId(id);
                              setShowMemberForm(true);
                            }}>Editar ficha</button>}
                            {member.active &&
                              isFamilyAdmin && (
                                <button
                                  type="button"
                                  className="mf-quiet-btn"
                                  disabled={busy}
                                  onClick={() =>
                                    void deactivate(
                                      member.id
                                    )
                                  }
                                >
                                  Desactivar
                                </button>
                              )}
                          </td>
                        </tr>
                      )
                    )}
                  </tbody>
                </table>

                {visibleMembers.length === 0 && (
                  <div className="mf-empty">
                    <span>♙</span>

                    <b>
                      Sin integrantes
                      para mostrar
                    </b>

                    <p>
                      Agrega una persona
                      ficticia o cambia
                      el filtro.
                    </p>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </section>
    );
  }

  // =================================================
  // DASHBOARD: ROLES Y PERMISOS
  // =================================================

  function renderPermissions() {
    if (!identity || !user) return <p>Cargando identidad...</p>;
    return <IdentityAccess key={user.id+':'+(family?.id||'none')} identity={identity} email={user.email||''} userId={user.id}
      familyId={family?.id} isLeader={isFamilyAdmin} members={members} access={accessList} initialMemberId={inviteMemberId}
      refresh={async()=>{await loadAccess();await loadFamilies(user.id,family?.id);}}/>;
  }

  function renderDashboard() {
    return (
      <>
        {renderSidebar()}

        <div className="mf-workspace">
          <header className="mf-topbar">
            <div className="mf-breadcrumb">
              MedFamily
              <span>/</span>

              {view === 'overview'
                ? 'Resumen'
                : view === 'members'
                  ? 'Integrantes'
                  : view === 'groups'
                    ? 'Grupos familiares'
                    : view === 'clinical' ? 'Centro médico' : 'Roles y permisos'}
            </div>

            <div className="mf-top-actions">
              <span className="mf-protected">
                ● Correo verificado
              </span>

              <div className="mf-top-avatar">
                {initials(
                  user?.email || 'U'
                )}
              </div>
            </div>
          </header>

          <main className="mf-content">
            <div className="mf-pagehead">
              <div>
                <span className="mf-kicker">
                  PANEL DE CONTROL
                  · MEDFAMILY
                </span>

                <h1>
                  {view === 'overview'
                    ? 'Tu familia, en un solo lugar.'
                    : view === 'members'
                      ? 'Integrantes familiares'
                      : view === 'groups'
                        ? 'Mi familia y accesos'
                        : view === 'clinical' ? 'Centro médico' : 'Acceso y permisos'}
                </h1>

                <p>
                  {view === 'overview'
                    ? 'Organiza tu familia y protege sus accesos.'
                    : view === 'members'
                      ? 'Consulta y administra los integrantes autorizados.'
                      : view === 'groups'
                        ? 'Administra una sola familia propia y consulta las invitaciones recibidas.'
                        : view === 'clinical' ? 'Gestiona los registros autorizados.' : 'Comparte tu ID, invita integrantes y administra permisos.'}
                </p>
              </div>

              <div className="mf-page-tag">
                ◉ Datos de demostración
              </div>
            </div>

            {loading && (
              <div className="mf-help-note">
                Cargando información...
              </div>
            )}

            {view === 'overview' &&
              renderOverview()}

            {view === 'members' &&
              renderMembers()}

            {view === 'groups' &&
              renderGroups()}

            {view === 'permissions' &&
              renderPermissions()}
            {view === 'clinical' && (family ? <Clinical key={family.id+':'+currentRole} familyId={family.id} role={currentRole}/> : <p>Selecciona un grupo familiar primero.</p>)}

            {error && (
              <div
                className="mf-message error"
                role="alert"
              >
                {error}
              </div>
            )}

            {notice && (
              <div
                className="mf-message success"
                role="status"
              >
                {notice}
              </div>
            )}

            <footer className="mf-footer">
              MedFamily © 2026
              · Prototipo académico
              · No ingresar datos médicos reales
            </footer>
          </main>
        </div>
      </>
    );
  }

  // =================================================
  // RETORNO PRINCIPAL
  // =================================================

  return (
    <div
      className={
        mode === 'dashboard'
          ? (identity?.is_global_admin ? 'mf-global-shell' : 'mf-app')
          : 'mf-public'
      }
    >
      {mode === 'dashboard'
        ? (identity?.is_global_admin ? <GlobalAdmin identity={identity} userId={user?.id||''} onRefreshIdentity={routeSession} email={user?.email||''} logout={logout} changePassword={()=>{recovering.current=true;setPassword('');setMode('reset');}}/> : renderDashboard())
        : renderAuthentication()}
    </div>
  );
}

// ===================================================
// INICIAR REACT
// ===================================================

createRoot(
  document.getElementById('root')!
).render(
  <React.StrictMode>
    {location.hash.startsWith('#mfshare=') ? <Share /> : <App />}
  </React.StrictMode>
);
