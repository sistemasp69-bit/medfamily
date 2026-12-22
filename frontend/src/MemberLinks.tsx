import React, { useEffect, useState } from 'react';
import { supabase } from './supabase';

type Member = {
  id: string;
  full_name: string;
  active: boolean;
};

type Access = {
  id: string;
  family_id: string;
  user_id: string;
  role: 'admin' | 'member' | 'caregiver';
  status: 'pending' | 'active' | 'revoked';
};

type LinkRecord = {
  id: string;
  family_id: string;
  member_id: string;
  user_id: string;
  status: 'pending' | 'verified' | 'revoked';
  created_at: string;
  verified_at: string | null;
};

type Props = {
  userId: string;
  familyId: string | null;
  familyName: string;
  isOwner: boolean;
  members: Member[];
  accessList: Access[];
};

export default function MemberLinks({
  userId,
  familyId,
  familyName,
  isOwner,
  members,
  accessList,
}: Props) {
  const [links, setLinks] = useState<LinkRecord[]>([]);
  const [selectedMember, setSelectedMember] = useState('');
  const [selectedUser, setSelectedUser] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Usuarios que ya aceptaron su invitación
  // al grupo, excluyendo al propietario.
  const availableAccounts = accessList.filter(
    (item) =>
      item.family_id === familyId &&
      item.status === 'active' &&
      item.user_id !== userId &&
      item.role === 'member'
  );

  // Fichas activas todavía no vinculadas.
  const availableMembers = members.filter(
    (member) =>
      member.active &&
      !links.some(
        (link) =>
          link.member_id === member.id &&
          link.status !== 'revoked'
      )
  );

  const groupLinks = links.filter(
    (link) => link.family_id === familyId
  );

  const myPending = links.filter(
    (link) =>
      link.user_id === userId &&
      link.status === 'pending'
  );

  const myVerified = links.filter(
    (link) =>
      link.user_id === userId &&
      link.status === 'verified'
  );

  function explainError(problem: unknown) {
    console.error('MedFamily vinculación:', problem);

    if (
      typeof problem === 'object' &&
      problem !== null &&
      'message' in problem
    ) {
      setError(String(problem.message));
    } else {
      setError('Ocurrió un error al procesar la solicitud.');
    }
  }

  async function loadLinks() {
    if (!supabase) return;

    setLoading(true);

    try {
      const { data, error: requestError } =
        await supabase
          .from('family_member_accounts')
          .select(
            'id,family_id,member_id,user_id,status,created_at,verified_at'
          )
          .order('created_at', { ascending: false });

      if (requestError) throw requestError;

      setLinks((data || []) as LinkRecord[]);
    } catch (problem) {
      explainError(problem);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    setLinks([]);
    setSelectedMember('');
    setSelectedUser('');
    setError('');
    setNotice('');
    void loadLinks();
  }, [userId, familyId]);

  async function execute(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    setNotice('');

    try {
      await action();
      await loadLinks();
    } catch (problem) {
      explainError(problem);
    } finally {
      setBusy(false);
    }
  }

  // RF-03: el propietario propone vincular
  // una ficha con la cuenta de un integrante.
  async function propose(event: React.FormEvent) {
    event.preventDefault();

    if (
      !supabase ||
      !familyId ||
      !isOwner ||
      !selectedMember ||
      !selectedUser
    ) {
      setError('Selecciona una ficha y una cuenta.');
      return;
    }

    const client = supabase;

    await execute(async () => {
      const { error: rpcError } = await client.rpc(
        'mf_propose_member_link',
        {
          p_family_id: familyId,
          p_member_id: selectedMember,
          p_user_id: selectedUser,
        }
      );

      if (rpcError) throw rpcError;

      setSelectedMember('');
      setSelectedUser('');

      setNotice(
        'Solicitud de vinculación enviada correctamente.'
      );
    });
  }

  // RF-03: el usuario acepta su vinculación.
  async function accept(linkId: string) {
    if (!supabase) return;

    const client = supabase;

    await execute(async () => {
      const { error: rpcError } = await client.rpc(
        'mf_accept_member_link',
        { p_link_id: linkId }
      );

      if (rpcError) throw rpcError;

      setNotice(
        'Tu cuenta quedó vinculada a la ficha familiar.'
      );
    });
  }

  // RF-03: el titular o propietario revoca.
  async function revoke(linkId: string) {
    if (!supabase) return;

    const client = supabase;

    await execute(async () => {
      const { error: rpcError } = await client.rpc(
        'mf_revoke_member_link',
        { p_link_id: linkId }
      );

      if (rpcError) throw rpcError;

      setNotice('Vinculación revocada.');
    });
  }

  function memberName(memberId: string) {
    return (
      members.find((item) => item.id === memberId)
        ?.full_name || 'Ficha familiar'
    );
  }

  return (
    <div className="mf-links-module">
      <section className="mf-card mf-section-space">
        <div className="mf-card-head">
          <div>
            <h3>Identidad familiar</h3>
            <p>
              Vincula cuentas registradas con fichas
              de integrantes.
            </p>
          </div>

          <span className="mf-count">RF-03</span>
        </div>

        <div className="mf-help-note">
          La vinculación requiere aceptación de la
          cuenta invitada con correo confirmado. Es una función de
          prueba y no sustituye la verificación legal
          de identidad.
        </div>

        {isOwner && familyId && (
          <>
            <h3>
              Vincular cuenta en {familyName}
            </h3>

            <form
              className="mf-member-form"
              onSubmit={propose}
            >
              <div className="mf-form-grid">
                <label>
                  Ficha del integrante
                  <select
                    required
                    value={selectedMember}
                    onChange={(event) =>
                      setSelectedMember(event.target.value)
                    }
                  >
                    <option value="">
                      Selecciona un integrante
                    </option>

                    {availableMembers.map((member) => (
                      <option
                        key={member.id}
                        value={member.id}
                      >
                        {member.full_name}
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  Cuenta invitada
                  <select
                    required
                    value={selectedUser}
                    onChange={(event) =>
                      setSelectedUser(event.target.value)
                    }
                  >
                    <option value="">
                      Selecciona una cuenta
                    </option>

                    {availableAccounts.map((account) => (
                      <option
                        key={account.id}
                        value={account.user_id}
                      >
                        {account.role === 'member'
                          ? 'Miembro'
                          : 'Cuidador'}
                        {' - '}
                        {account.user_id.slice(0, 8)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <button
                type="submit"
                className="mf-primary"
                disabled={
                  busy ||
                  !selectedMember ||
                  !selectedUser
                }
              >
                Vincular cuenta →
              </button>
            </form>

            {availableAccounts.length === 0 && (
              <div className="mf-help-note">
                Primero invita una segunda cuenta como
                miembro o cuidador y espera que acepte
                la invitación.
              </div>
            )}
          </>
        )}
      </section>

      {myPending.length > 0 && (
        <section className="mf-card mf-section-space">
          <div className="mf-card-head">
            <div>
              <h3>Vinculaciones por aceptar</h3>
              <p>
                Confirma las fichas asociadas con tu
                cuenta.
              </p>
            </div>
            <span className="mf-count">
              {myPending.length}
            </span>
          </div>

          <div className="mf-access-list">
            {myPending.map((link) => (
              <div
                className="mf-access-item"
                key={link.id}
              >
                <div className="mf-access-avatar">
                  ♙
                </div>

                <div className="mf-access-info">
                  <b>Vinculación pendiente</b>
                  <small>
                    Grupo: {link.family_id.slice(0, 8)}
                  </small>
                  <small>
                    Ficha: {link.member_id.slice(0, 8)}
                  </small>
                </div>

                <button
                  type="button"
                  className="mf-primary small"
                  disabled={busy}
                  onClick={() => accept(link.id)}
                >
                  Aceptar
                </button>

                <button
                  type="button"
                  className="mf-revoke-btn"
                  disabled={busy}
                  onClick={() => revoke(link.id)}
                >
                  Rechazar
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {myVerified.length > 0 && !isOwner && (
        <section className="mf-card mf-section-space">
          <h3>Mi identidad familiar</h3>

          <div className="mf-access-list">
            {myVerified.map((link) => (
              <div
                className="mf-access-item"
                key={link.id}
              >
                <div className="mf-access-avatar">
                  ✓
                </div>

                <div className="mf-access-info">
                  <b>Vinculación aceptada</b>
                  <small>
                    Ficha: {link.member_id.slice(0, 8)}
                  </small>
                </div>

                <button
                  type="button"
                  className="mf-revoke-btn"
                  disabled={busy}
                  onClick={() => revoke(link.id)}
                >
                  Revocar
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {isOwner && (
        <section className="mf-card mf-section-space">
          <div className="mf-card-head">
            <div>
              <h3>Vinculaciones del grupo</h3>
              <p>
                Revisa el estado de cada ficha.
              </p>
            </div>

            <span className="mf-count">
              {groupLinks.length}
            </span>
          </div>

          <div className="mf-access-list">
            {groupLinks.map((link) => (
              <div
                className="mf-access-item"
                key={link.id}
              >
                <div className="mf-access-avatar">
                  {link.status === 'verified'
                    ? '✓'
                    : '♙'}
                </div>

                <div className="mf-access-info">
                  <b>{memberName(link.member_id)}</b>

                  <small>
                    Cuenta: {link.user_id.slice(0, 8)}
                  </small>

                  <small>
                    Estado: {link.status}
                  </small>
                </div>

                {link.status !== 'revoked' && (
                  <button
                    type="button"
                    className="mf-revoke-btn"
                    disabled={busy}
                    onClick={() => revoke(link.id)}
                  >
                    Revocar
                  </button>
                )}
              </div>
            ))}
          </div>

          {groupLinks.length === 0 && (
            <div className="mf-help-note">
              Todavía no existen vinculaciones en
              este grupo.
            </div>
          )}
        </section>
      )}

      {loading && <p>Cargando vinculaciones...</p>}

      {error && (
        <div className="mf-message error" role="alert">
          {error}
        </div>
      )}

      {notice && (
        <div className="mf-message success" role="status">
          {notice}
        </div>
      )}
    </div>
  );
}
