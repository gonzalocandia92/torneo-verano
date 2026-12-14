import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Check, Mail, Power, Shield, Trash2, UserCheck, UserPlus } from 'lucide-react';
import type { Equipo, InvitacionDelegado, PerfilUsuario } from '../../domain/types';
import { normalizeEmailKey } from '../../domain/validation';
import {
  deleteInvitacionDelegado,
  fetchDelegadoPerfiles,
  fetchInvitacionesDelegados,
  saveInvitacionDelegado,
  updateDelegadoPerfil,
} from '../../services/tournamentService';
import { TeamAvatar } from '../shared/TeamAvatar';

interface AdminDelegadosSectionProps {
  equipos: Equipo[];
  adminUid: string;
}

interface CombinedDelegateRow {
  emailKey: string;
  invite: InvitacionDelegado | null;
  perfil: PerfilUsuario | null;
  equipoId: string;
  activo: boolean;
}

export const AdminDelegadosSection: React.FC<AdminDelegadosSectionProps> = ({
  equipos,
  adminUid,
}) => {
  const [invitaciones, setInvitaciones] = useState<InvitacionDelegado[]>([]);
  const [perfiles, setPerfiles] = useState<PerfilUsuario[]>([]);
  const [loading, setLoading] = useState(true);

  const [emailInput, setEmailInput] = useState('');
  const [equipoIdInput, setEquipoIdInput] = useState<string>(equipos[0]?.id ?? '');
  const [saving, setSaving] = useState(false);
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const equipoMap = useMemo(() => new Map(equipos.map((e) => [e.id, e])), [equipos]);

  const sortedEquipos = useMemo(
    () => [...equipos].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')),
    [equipos]
  );

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [invList, perfList] = await Promise.all([
        fetchInvitacionesDelegados(),
        fetchDelegadoPerfiles(),
      ]);
      setInvitaciones(invList);
      setPerfiles(perfList);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'No se pudieron cargar los delegados.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (!equipoIdInput && sortedEquipos.length > 0) {
      setEquipoIdInput(sortedEquipos[0].id);
    }
  }, [equipoIdInput, sortedEquipos]);

  const rows = useMemo<CombinedDelegateRow[]>(() => {
    const map = new Map<string, CombinedDelegateRow>();

    for (const inv of invitaciones) {
      const key = normalizeEmailKey(inv.email);
      map.set(key, {
        emailKey: key,
        invite: inv,
        perfil: null,
        equipoId: inv.equipo_id,
        activo: inv.activo,
      });
    }

    for (const perf of perfiles) {
      const key = normalizeEmailKey(perf.email);
      const existing = map.get(key);
      if (existing) {
        existing.perfil = perf;
        existing.equipoId = perf.equipo_id ?? existing.equipoId;
        existing.activo = perf.activo;
      } else {
        map.set(key, {
          emailKey: key,
          invite: null,
          perfil: perf,
          equipoId: perf.equipo_id ?? '',
          activo: perf.activo,
        });
      }
    }

    return Array.from(map.values()).sort((a, b) => a.emailKey.localeCompare(b.emailKey, 'es'));
  }, [invitaciones, perfiles]);

  const orphanCount = useMemo(
    () => rows.filter((r) => Boolean(r.equipoId) && !equipoMap.has(r.equipoId)).length,
    [rows, equipoMap]
  );

  const handleCreateOrUpdateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!equipoIdInput) {
      setFeedback({ type: 'err', text: 'Creá y seleccioná un equipo antes de invitar un delegado.' });
      return;
    }

    setSaving(true);
    setFeedback(null);
    try {
      const normalized = normalizeEmailKey(emailInput);
      const existingPerfil = perfiles.find((p) => normalizeEmailKey(p.email) === normalized);
      await saveInvitacionDelegado({
        email: normalized,
        equipo_id: equipoIdInput,
        activo: true,
        adminUid,
        existingPerfilUid: existingPerfil?.id ?? null,
      });
      await loadData();
      setEmailInput('');
      setFeedback({
        type: 'ok',
        text: `Invitación guardada para ${normalized}. Cuando ingrese con Google quedará vinculado automáticamente a su equipo.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'No se pudo guardar la invitación.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActivo = async (row: CombinedDelegateRow) => {
    setSaving(true);
    setFeedback(null);
    const nextActivo = !row.activo;
    try {
      if (row.perfil) {
        await updateDelegadoPerfil({
          uid: row.perfil.id,
          email: row.emailKey,
          equipo_id: row.equipoId,
          activo: nextActivo,
          hasInvite: Boolean(row.invite),
        });
      } else if (row.invite) {
        await saveInvitacionDelegado({
          email: row.emailKey,
          equipo_id: row.equipoId,
          activo: nextActivo,
          adminUid,
          existingPerfilUid: null,
        });
      }
      await loadData();
      setFeedback({
        type: 'ok',
        text: nextActivo
          ? `Delegado ${row.emailKey} activado.`
          : `Delegado ${row.emailKey} desactivado.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'No se pudo cambiar el estado del delegado.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleReassignEquipo = async (row: CombinedDelegateRow, nextEquipoId: string) => {
    if (!nextEquipoId || nextEquipoId === row.equipoId) return;
    setSaving(true);
    setFeedback(null);
    try {
      if (row.perfil) {
        await updateDelegadoPerfil({
          uid: row.perfil.id,
          email: row.emailKey,
          equipo_id: nextEquipoId,
          activo: row.activo,
          hasInvite: Boolean(row.invite),
        });
      } else if (row.invite) {
        await saveInvitacionDelegado({
          email: row.emailKey,
          equipo_id: nextEquipoId,
          activo: row.activo,
          adminUid,
          existingPerfilUid: null,
        });
      }
      await loadData();
      const teamName = equipoMap.get(nextEquipoId)?.nombre ?? nextEquipoId;
      setFeedback({
        type: 'ok',
        text: `Delegado ${row.emailKey} reasignado a ${teamName}.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'No se pudo reasignar el equipo.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteInvite = async (row: CombinedDelegateRow) => {
    if (!row.invite) return;
    setSaving(true);
    setFeedback(null);
    try {
      await deleteInvitacionDelegado(row.emailKey, row.perfil?.id ?? null);
      await loadData();
      setConfirmDeleteKey(null);
      setFeedback({
        type: 'ok',
        text: row.perfil
          ? `Invitación eliminada y acceso de ${row.emailKey} desactivado.`
          : `Invitación de ${row.emailKey} eliminada.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'No se pudo eliminar la invitación.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-slate-950 tracking-tight">
          Delegados de Equipos
        </h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Invitá capitanes o delegados por correo de Google para que carguen la Lista de Buena Fe de su propio equipo antes de la fecha límite.
        </p>
      </div>

      {feedback && (
        <div
          role={feedback.type === 'err' ? 'alert' : 'status'}
          className={`px-4 py-3 rounded-xl text-sm font-medium border ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Invite Form */}
      <form
        onSubmit={handleCreateOrUpdateInvite}
        className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4"
      >
        <div className="flex items-center gap-2">
          <UserPlus className="w-4 h-4 text-orange-600" />
          <h2 className="text-lg font-bold text-slate-900">Invitar o asignar delegado</h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-5">
            <label
              htmlFor="del-email"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Email de Google del delegado *
            </label>
            <input
              id="del-email"
              type="email"
              required
              maxLength={180}
              value={emailInput}
              onChange={(e) => setEmailInput(e.target.value)}
              placeholder="capitan.regatas@gmail.com"
              className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-600"
            />
          </div>

          <div className="md:col-span-5">
            <label
              htmlFor="del-equipo"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Equipo asignado *
            </label>
            <select
              id="del-equipo"
              required
              value={equipoIdInput}
              onChange={(e) => setEquipoIdInput(e.target.value)}
              disabled={sortedEquipos.length === 0}
              className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-600 disabled:opacity-50"
            >
              {sortedEquipos.length === 0 ? (
                <option value="">Creá un equipo primero...</option>
              ) : (
                sortedEquipos.map((eq) => (
                  <option key={eq.id} value={eq.id}>
                    {eq.nombre} ({eq.nombre_corto})
                  </option>
                ))
              )}
            </select>
          </div>

          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={saving || sortedEquipos.length === 0}
              className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              {saving ? 'Guardando...' : 'Autorizar'}
            </button>
          </div>
        </div>

        <p className="text-xs text-slate-500">
          No necesitás conocer el UID del delegado: al iniciar sesión con esa cuenta de Google en{' '}
          <span className="font-mono text-slate-700">/delegado</span>, su perfil se crea y valida automáticamente contra esta invitación.
        </p>
      </form>

      {/* Orphan Warning Banner (A.4.3) */}
      {orphanCount > 0 && (
        <div
          role="alert"
          className="px-4 py-3 rounded-xl bg-amber-50 border border-amber-200 text-xs font-medium text-amber-900 flex items-start gap-2.5"
        >
          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <span>
            Hay <strong>{orphanCount}</strong>{' '}
            {orphanCount === 1
              ? 'delegado vinculado a un equipo que ya no existe'
              : 'delegados vinculados a equipos que ya no existen'}
            . Reasignales un equipo válido o revocá su invitación.
          </span>
        </div>
      )}

      {/* Delegates Table / List */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-900">Delegados autorizados</h2>
          <span className="text-xs text-slate-500 tabular-nums">{rows.length}</span>
        </div>

        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Cargando delegados...</div>
        ) : rows.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 space-y-1">
            <Shield className="w-6 h-6 text-slate-300 mx-auto" />
            <p>Todavía no hay delegados invitados.</p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {rows.map((row) => {
              const team = equipoMap.get(row.equipoId);
              const isOrphanTeam = Boolean(row.equipoId) && !team;
              const delKey = `del:${row.emailKey}`;
              return (
                <li
                  key={row.emailKey}
                  className={`p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 transition-colors ${
                    isOrphanTeam ? 'bg-amber-50/40 hover:bg-amber-50/70' : 'hover:bg-slate-50/70'
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    {team ? (
                      <TeamAvatar
                        nombre={team.nombre}
                        nombreCorto={team.nombre_corto}
                        colorPrimario={team.color_primario}
                        escudoUrl={team.escudo_url}
                        size="sm"
                      />
                    ) : (
                      <div className="w-8 h-8 rounded-full bg-amber-100 border border-amber-300 flex items-center justify-center text-xs font-bold text-amber-800 shrink-0">
                        !
                      </div>
                    )}
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-sm text-slate-900 break-all">
                          {row.emailKey}
                        </span>
                        {row.perfil ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-700">
                            <UserCheck className="w-3 h-3" />
                            Registrado
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 border border-blue-200 text-[11px] font-semibold text-blue-700">
                            <Mail className="w-3 h-3" />
                            Pendiente de primer ingreso
                          </span>
                        )}
                        {!row.activo && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-red-50 border border-red-200 text-[11px] font-semibold text-red-700">
                            Inactivo
                          </span>
                        )}
                        {isOrphanTeam && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 border border-amber-300 text-[11px] font-semibold text-amber-900">
                            <AlertTriangle className="w-3 h-3" />
                            Equipo eliminado / huérfano
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500">
                        {row.perfil?.nombre ? `${row.perfil.nombre} · ` : ''}
                        Equipo:{' '}
                        <strong className={isOrphanTeam ? 'text-amber-800' : 'text-slate-700'}>
                          {team?.nombre ??
                            (row.equipoId ? `Equipo inexistente (${row.equipoId})` : 'Sin asignar')}
                        </strong>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <select
                      aria-label={`Reasignar equipo de ${row.emailKey}`}
                      value={row.equipoId}
                      disabled={saving}
                      onChange={(e) => void handleReassignEquipo(row, e.target.value)}
                      className={`min-h-[40px] px-2.5 py-1.5 rounded-xl bg-white border text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-orange-600 ${
                        isOrphanTeam ? 'border-amber-400' : 'border-slate-200'
                      }`}
                    >
                      {isOrphanTeam && (
                        <option value={row.equipoId}>
                          ⚠ Equipo eliminado ({row.equipoId})
                        </option>
                      )}
                      {sortedEquipos.map((eq) => (
                        <option key={eq.id} value={eq.id}>
                          {eq.nombre} ({eq.nombre_corto})
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleToggleActivo(row)}
                      className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors inline-flex items-center gap-1.5 ${
                        row.activo
                          ? 'bg-white border-slate-200 text-slate-700 hover:bg-amber-50 hover:border-amber-200 hover:text-amber-800'
                          : 'bg-emerald-600 border-emerald-600 text-white hover:bg-emerald-700'
                      }`}
                    >
                      <Power className="w-3.5 h-3.5" />
                      {row.activo ? 'Desactivar' : 'Activar'}
                    </button>

                    {row.invite &&
                      (confirmDeleteKey === delKey ? (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void handleDeleteInvite(row)}
                          aria-label={`Confirmar eliminar invitación de ${row.emailKey}`}
                          className="min-h-[40px] px-2.5 py-1.5 rounded-xl bg-red-600 text-white text-xs font-semibold hover:bg-red-700 inline-flex items-center gap-1"
                        >
                          <Check className="w-3.5 h-3.5" />
                          Confirmar
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => setConfirmDeleteKey(delKey)}
                          aria-label={`Eliminar invitación de ${row.emailKey}`}
                          className="p-2 text-slate-400 hover:text-red-600 rounded-lg min-h-[40px] min-w-[40px] flex items-center justify-center"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      ))}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
};
