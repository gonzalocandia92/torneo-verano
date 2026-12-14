import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  Check,
  Clock,
  ExternalLink,
  FileText,
  Lock,
  LogOut,
  Pencil,
  Shield,
  Trash2,
  Trophy,
  UserPlus,
  Users,
} from 'lucide-react';
import type {
  Equipo,
  Partido,
  PlantelJugador,
  PlantelJugadorPrivado,
  PublicTournamentSnapshot,
} from '../../domain/types';
import {
  formatDeadlineDateTime,
  formatMatchDateTime,
  isRosterDeadlinePassed,
  normalizeDni,
} from '../../domain/validation';
import { formatPartidoFaseLabel, isPlayoffFase } from '../../domain/playoffs';
import { useAuth } from '../../context/AuthContext';
import {
  delegateAddOrUpdatePlantelJugador,
  delegateUpdateEquipoProfile,
  fetchPlantelesByInscripcion,
  fetchPlantelesPrivadoForEquipo,
  removePlantelJugador,
} from '../../services/tournamentService';
import {
  ConfBadge,
  MATCH_STATUS_COLOR,
  MATCH_STATUS_LABEL,
  TORNEO_ESTADO_LABEL,
  WoBadge,
} from '../shared/Badges';
import { TeamAvatar } from '../shared/TeamAvatar';
import { MatchSheetModal } from '../shared/MatchSheetModal';

interface DelegatePortalProps {
  data: PublicTournamentSnapshot;
  onExitToPublic: () => void;
  onEquipoUpdated: (equipo: Equipo) => void;
}

const EMPTY_FORM = {
  dni: '',
  nombre: '',
  apellido: '',
  fecha_nacimiento: '1998-01-01',
  telefono: '',
  dorsal: 4,
  es_confederado: false,
  isEdit: false,
  existingJugadorId: '',
  hasPrivateDoc: false,
};

export const DelegatePortal: React.FC<DelegatePortalProps> = ({
  data,
  onExitToPublic,
  onEquipoUpdated,
}) => {
  const { user, profile, logout } = useAuth();
  const equipoId = profile?.equipo_id ?? '';

  const [selectedInscripcionId, setSelectedInscripcionId] = useState<string>('');
  const [activeSubTab, setActiveSubTab] = useState<'plantel' | 'partidos' | 'mi_equipo'>('plantel');
  const [sheetPartido, setSheetPartido] = useState<Partido | null>(null);
  const [privados, setPrivados] = useState<PlantelJugadorPrivado[]>([]);
  const [loadingPrivados, setLoadingPrivados] = useState(true);
  const [rosterByInscripcion, setRosterByInscripcion] = useState<
    Record<string, PlantelJugador[]>
  >({});
  const [loadingRoster, setLoadingRoster] = useState(false);

  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // "Mi equipo" profile form state
  const [teamProfileForm, setTeamProfileForm] = useState({
    nombre: '',
    nombre_corto: '',
    escudo_url: '',
    descripcion: '',
  });
  const [savingTeamProfile, setSavingTeamProfile] = useState(false);
  const [teamProfileFeedback, setTeamProfileFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  const loadPrivateRoster = useCallback(async () => {
    if (!equipoId) {
      setPrivados([]);
      setLoadingPrivados(false);
      return;
    }
    setLoadingPrivados(true);
    try {
      const list = await fetchPlantelesPrivadoForEquipo(equipoId);
      setPrivados(list);
    } catch (err) {
      console.error('Error al cargar datos privados del plantel:', err);
      setFeedback({
        type: 'err',
        text: 'No pudimos cargar los datos de tu plantel. Verificá tu conexión.',
      });
    } finally {
      setLoadingPrivados(false);
    }
  }, [equipoId]);

  useEffect(() => {
    void loadPrivateRoster();
  }, [loadPrivateRoster]);

  const myTeam = useMemo(
    () => data.equipos.find((e) => e.id === equipoId) ?? null,
    [data.equipos, equipoId]
  );

  useEffect(() => {
    if (!myTeam) return;
    setTeamProfileForm({
      nombre: myTeam.nombre,
      nombre_corto: myTeam.nombre_corto,
      escudo_url: myTeam.escudo_url ?? '',
      descripcion: myTeam.descripcion ?? '',
    });
  }, [myTeam]);

  const torneoMap = useMemo(() => new Map(data.torneos.map((t) => [t.id, t])), [data.torneos]);
  const categoriaMap = useMemo(
    () => new Map(data.categorias.map((c) => [c.id, c])),
    [data.categorias]
  );
  const zonaMap = useMemo(() => new Map(data.zonas.map((z) => [z.id, z])), [data.zonas]);
  const equipoMap = useMemo(() => new Map(data.equipos.map((e) => [e.id, e])), [data.equipos]);

  const myInscripciones = useMemo(() => {
    return data.inscripciones
      .filter((i) => i.equipo_id === equipoId && i.estado !== 'baja')
      .map((ins) => {
        const categoria = categoriaMap.get(ins.categoria_id) ?? null;
        const torneo = categoria ? (torneoMap.get(categoria.torneo_id) ?? null) : null;
        const zona = ins.zona_id ? (zonaMap.get(ins.zona_id) ?? null) : null;
        return { ins, categoria, torneo, zona };
      })
      .filter((item) => item.categoria && item.torneo);
  }, [data.inscripciones, equipoId, categoriaMap, torneoMap, zonaMap]);

  const activeEntry = useMemo(() => {
    if (selectedInscripcionId) {
      const found = myInscripciones.find((m) => m.ins.id === selectedInscripcionId);
      if (found) return found;
    }
    return myInscripciones[0] ?? null;
  }, [myInscripciones, selectedInscripcionId]);

  const activeInscripcionId = activeEntry?.ins.id ?? '';

  const loadRosterForInscripcion = useCallback(async (inscripcionId: string) => {
    if (!inscripcionId) return;
    setLoadingRoster(true);
    try {
      const rows = await fetchPlantelesByInscripcion(inscripcionId);
      setRosterByInscripcion((prev) => ({ ...prev, [inscripcionId]: rows }));
    } catch (err) {
      console.error('Error al cargar plantel público del equipo:', err);
    } finally {
      setLoadingRoster(false);
    }
  }, []);

  useEffect(() => {
    if (!activeInscripcionId) return;
    if (rosterByInscripcion[activeInscripcionId] !== undefined) return;
    void loadRosterForInscripcion(activeInscripcionId);
  }, [activeInscripcionId, rosterByInscripcion, loadRosterForInscripcion]);

  const activeRoster = useMemo(() => {
    if (!activeInscripcionId) return [];
    return [...(rosterByInscripcion[activeInscripcionId] ?? [])].sort(
      (a, b) => a.dorsal - b.dorsal || a.nombre_completo.localeCompare(b.nombre_completo, 'es')
    );
  }, [rosterByInscripcion, activeInscripcionId]);

  const privadoByPlantelId = useMemo(
    () => new Map(privados.map((p) => [p.id, p])),
    [privados]
  );

  const equipoNombreByInscripcion = useMemo(() => {
    const record: Record<string, string> = {};
    for (const ins of data.inscripciones) {
      const eq = equipoMap.get(ins.equipo_id);
      if (eq) {
        record[ins.id] = eq.nombre;
      }
    }
    return record;
  }, [data.inscripciones, equipoMap]);

  const myPartidos = useMemo(() => {
    if (!activeEntry) return [];
    return data.partidos
      .filter(
        (p) =>
          p.categoria_id === activeEntry.ins.categoria_id &&
          (p.local_id === activeEntry.ins.id || p.visitante_id === activeEntry.ins.id)
      )
      .sort((a, b) => {
        const aPO = isPlayoffFase(a.fase) ? 1 : 0;
        const bPO = isPlayoffFase(b.fase) ? 1 : 0;
        if (aPO !== bPO) return aPO - bPO;
        return a.numero_fecha - b.numero_fecha || a.fecha_hora.localeCompare(b.fecha_hora);
      });
  }, [data.partidos, activeEntry]);

  const deadlineIso = activeEntry?.torneo?.fecha_limite_lista ?? null;
  const isReadOnly = isRosterDeadlinePassed(deadlineIso);
  const maxJugadoresPlantel =
    activeEntry?.torneo?.max_jugadores_plantel !== null &&
    activeEntry?.torneo?.max_jugadores_plantel !== undefined &&
    activeEntry.torneo.max_jugadores_plantel > 0
      ? activeEntry.torneo.max_jugadores_plantel
      : null;
  const isQuotaReached =
    !form.isEdit &&
    maxJugadoresPlantel !== null &&
    activeRoster.length >= maxJugadoresPlantel;
  const confCount = useMemo(
    () => activeRoster.filter((p) => p.es_confederado).length,
    [activeRoster]
  );

  // Only reload own team's roster & private mirror after mutations (zero public snapshot reads)
  const handleRefreshOwnRoster = useCallback(async () => {
    await Promise.all([
      activeInscripcionId ? loadRosterForInscripcion(activeInscripcionId) : Promise.resolve(),
      loadPrivateRoster(),
    ]);
  }, [activeInscripcionId, loadRosterForInscripcion, loadPrivateRoster]);

  const handleSaveTeamProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!myTeam) return;
    setSavingTeamProfile(true);
    setTeamProfileFeedback(null);
    try {
      const updated = await delegateUpdateEquipoProfile({
        equipoId: myTeam.id,
        nombre: teamProfileForm.nombre,
        nombre_corto: teamProfileForm.nombre_corto,
        escudo_url: teamProfileForm.escudo_url.trim() || null,
        descripcion: teamProfileForm.descripcion.trim() || null,
        color_primario: myTeam.color_primario,
        existingEquipo: myTeam,
      });
      onEquipoUpdated(updated);
      setTeamProfileFeedback({
        type: 'ok',
        text: 'Perfil de tu equipo actualizado. Ya se refleja en el Portal Público.',
      });
    } catch (err) {
      setTeamProfileFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'No se pudo actualizar el perfil del equipo.',
      });
    } finally {
      setSavingTeamProfile(false);
    }
  };

  const handleSubmitPlayer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEntry || isReadOnly || isQuotaReached) return;
    setSaving(true);
    setFeedback(null);
    try {
      await delegateAddOrUpdatePlantelJugador({
        categoria_id: activeEntry.ins.categoria_id,
        inscripcion_equipo_id: activeEntry.ins.id,
        equipo_id: equipoId,
        jugador: {
          dni: form.dni,
          nombre: form.nombre,
          apellido: form.apellido,
          fecha_nacimiento: form.fecha_nacimiento,
          telefono: form.telefono || null,
        },
        dorsal: Number(form.dorsal),
        es_confederado: form.es_confederado,
        isEdit: form.isEdit,
        existingJugadorId: form.existingJugadorId || undefined,
        hasPrivateDoc: form.hasPrivateDoc,
        fechaLimiteLista: deadlineIso,
        equipoNombreByInscripcion,
      });
      await handleRefreshOwnRoster();
      setForm(EMPTY_FORM);
      setFeedback({
        type: 'ok',
        text: form.isEdit
          ? 'Datos del jugador actualizados en la Lista de Buena Fe.'
          : 'Jugador agregado correctamente a la Lista de Buena Fe.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'No se pudo guardar el jugador.',
      });
    } finally {
      setSaving(false);
    }
  };

  const startEditPlayer = (p: PlantelJugador) => {
    if (isReadOnly) return;
    const priv = privadoByPlantelId.get(p.id);
    const parts = p.nombre_completo.trim().split(/\s+/);
    setForm({
      dni: priv?.dni ?? '',
      nombre: priv?.nombre ?? parts[0] ?? '',
      apellido: priv?.apellido ?? parts.slice(1).join(' '),
      fecha_nacimiento: priv?.fecha_nacimiento ?? '1998-01-01',
      telefono: priv?.telefono ?? '',
      dorsal: p.dorsal,
      es_confederado: p.es_confederado,
      isEdit: true,
      existingJugadorId: p.jugador_id,
      hasPrivateDoc: Boolean(priv),
    });
    setFeedback(null);
  };

  const handleRemovePlayer = async (p: PlantelJugador) => {
    if (isReadOnly) return;
    setSaving(true);
    setFeedback(null);
    try {
      const hasPriv = privadoByPlantelId.has(p.id);
      await removePlantelJugador(p.id, { deletePrivateMirror: hasPriv });
      await handleRefreshOwnRoster();
      setConfirmDeleteId(null);
      if (form.isEdit && form.existingJugadorId === p.jugador_id) {
        setForm(EMPTY_FORM);
      }
      setFeedback({
        type: 'ok',
        text: `${p.nombre_completo} fue quitado de la Lista de Buena Fe.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'No se pudo quitar al jugador.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 h-14 md:h-16 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-5xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-7 h-7 rounded-lg bg-orange-600 text-white flex items-center justify-center font-display text-sm font-bold shrink-0">
              LB
            </span>
            <div className="min-w-0">
              <div className="font-display text-xl font-bold text-slate-950 leading-none truncate">
                Portal de Delegado
              </div>
              <div className="text-[11px] text-slate-500 truncate">{user?.email}</div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onExitToPublic}
              className="min-h-[40px] px-3 rounded-xl bg-slate-100 text-slate-800 text-xs font-semibold hover:bg-slate-200 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Portal Público</span>
            </button>
            <button
              type="button"
              onClick={() => void logout()}
              aria-label="Cerrar sesión"
              className="min-h-[40px] px-3 rounded-xl border border-slate-200 text-slate-600 hover:text-red-700 hover:bg-red-50 hover:border-red-200 text-xs font-semibold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Salir</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Assigned Team Hero Card */}
        <section className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            {myTeam ? (
              <TeamAvatar
                nombre={myTeam.nombre}
                nombreCorto={myTeam.nombre_corto}
                colorPrimario={myTeam.color_primario}
                escudoUrl={myTeam.escudo_url}
                size="lg"
              />
            ) : (
              <div className="w-12 h-12 rounded-full bg-slate-200 flex items-center justify-center font-bold text-slate-600 shrink-0">
                EQ
              </div>
            )}
            <div className="min-w-0">
              <div className="text-xs font-semibold text-orange-600 uppercase tracking-wider">
                Tu Equipo Asignado
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold text-slate-950 tracking-tight truncate">
                {myTeam?.nombre ?? 'Equipo no encontrado'}
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                {myInscripciones.length}{' '}
                {myInscripciones.length === 1
                  ? 'torneo/categoría activa'
                  : 'torneos/categorías activas'}
              </p>
            </div>
          </div>

          {myInscripciones.length > 1 && (
            <div className="sm:w-72">
              <label
                htmlFor="del-torneo-select"
                className="block text-[11px] font-semibold text-slate-500 mb-1"
              >
                Torneo y Categoría
              </label>
              <select
                id="del-torneo-select"
                value={activeEntry?.ins.id ?? ''}
                onChange={(e) => {
                  setSelectedInscripcionId(e.target.value);
                  setForm(EMPTY_FORM);
                  setFeedback(null);
                }}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-600"
              >
                {myInscripciones.map((item) => (
                  <option key={item.ins.id} value={item.ins.id}>
                    {item.torneo?.nombre} · {item.categoria?.nombre}
                  </option>
                ))}
              </select>
            </div>
          )}
        </section>

        {/* Sub-tab Switcher (Mi equipo is always accessible even with 0 inscriptions) */}
        <div className="inline-flex flex-wrap p-1 bg-slate-200/70 rounded-xl gap-0.5">
          <button
            type="button"
            onClick={() => setActiveSubTab('plantel')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors min-h-[38px] inline-flex items-center gap-1.5 whitespace-nowrap ${
              activeSubTab === 'plantel'
                ? 'bg-white text-slate-950 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            Lista de Buena Fe ({activeRoster.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('partidos')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors min-h-[38px] inline-flex items-center gap-1.5 whitespace-nowrap ${
              activeSubTab === 'partidos'
                ? 'bg-white text-slate-950 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <CalendarDays className="w-3.5 h-3.5" />
            Partidos y Planillas ({myPartidos.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('mi_equipo')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors min-h-[38px] inline-flex items-center gap-1.5 whitespace-nowrap ${
              activeSubTab === 'mi_equipo'
                ? 'bg-white text-slate-950 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Shield className="w-3.5 h-3.5" />
            Mi equipo
          </button>
        </div>

        {activeSubTab === 'mi_equipo' ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <form
              onSubmit={handleSaveTeamProfile}
              className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 space-y-4"
            >
              <div className="border-b border-slate-100 pb-3">
                <h2 className="text-xl font-bold text-slate-900">Perfil de Mi Equipo</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Personalizá el nombre, escudo y descripción visible en el Portal Público.
                </p>
              </div>

              {teamProfileFeedback && (
                <div
                  role={teamProfileFeedback.type === 'err' ? 'alert' : 'status'}
                  className={`px-4 py-3 rounded-xl text-sm font-medium border ${
                    teamProfileFeedback.type === 'ok'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-red-50 border-red-200 text-red-800'
                  }`}
                >
                  {teamProfileFeedback.text}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label
                    htmlFor="del-eq-nombre"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Nombre del equipo *
                  </label>
                  <input
                    id="del-eq-nombre"
                    type="text"
                    required
                    maxLength={100}
                    value={teamProfileForm.nombre}
                    onChange={(e) =>
                      setTeamProfileForm((p) => ({ ...p, nombre: e.target.value }))
                    }
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-600"
                  />
                </div>

                <div>
                  <label
                    htmlFor="del-eq-corto"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Nombre corto (2–10 caracteres) *
                  </label>
                  <input
                    id="del-eq-corto"
                    type="text"
                    required
                    minLength={2}
                    maxLength={10}
                    value={teamProfileForm.nombre_corto}
                    onChange={(e) =>
                      setTeamProfileForm((p) => ({
                        ...p,
                        nombre_corto: e.target.value.toUpperCase(),
                      }))
                    }
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 font-mono text-sm uppercase focus:outline-none focus:ring-2 focus:ring-orange-600"
                  />
                </div>

                <div>
                  <span className="block text-xs font-semibold text-slate-700 mb-1">
                    Color institucional (solo organización)
                  </span>
                  <div className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 flex items-center gap-2.5 text-xs text-slate-600">
                    <span
                      className="w-5 h-5 rounded-md border border-slate-300 shrink-0"
                      style={{ backgroundColor: myTeam?.color_primario ?? '#334155' }}
                    />
                    <span className="font-mono">{myTeam?.color_primario ?? '#334155'}</span>
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="del-eq-escudo"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    URL del escudo (opcional, https://...)
                  </label>
                  <input
                    id="del-eq-escudo"
                    type="url"
                    maxLength={500}
                    value={teamProfileForm.escudo_url}
                    onChange={(e) =>
                      setTeamProfileForm((p) => ({ ...p, escudo_url: e.target.value }))
                    }
                    placeholder="https://..."
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-600"
                  />
                </div>

                <div className="sm:col-span-2">
                  <div className="flex items-center justify-between mb-1">
                    <label
                      htmlFor="del-eq-descripcion"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Descripción / reseña del equipo (opcional)
                    </label>
                    <span className="text-[11px] text-slate-400 tabular-nums">
                      {teamProfileForm.descripcion.length} / 300
                    </span>
                  </div>
                  <textarea
                    id="del-eq-descripcion"
                    rows={3}
                    maxLength={300}
                    value={teamProfileForm.descripcion}
                    onChange={(e) =>
                      setTeamProfileForm((p) => ({ ...p, descripcion: e.target.value }))
                    }
                    placeholder="Historia del club, barrio, sede o mensaje para la hinchada..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-600 resize-none"
                  />
                </div>
              </div>

              <div className="flex justify-end pt-1">
                <button
                  type="submit"
                  disabled={savingTeamProfile || !myTeam}
                  className="px-5 py-2.5 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 disabled:opacity-50 min-h-[44px]"
                >
                  {savingTeamProfile ? 'Guardando...' : 'Guardar Perfil del Equipo'}
                </button>
              </div>
            </form>

            {/* Live Public Preview */}
            <aside className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
              <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                Vista previa pública
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                <div className="flex items-center gap-3.5 min-w-0">
                  <TeamAvatar
                    nombre={teamProfileForm.nombre || myTeam?.nombre || 'Equipo'}
                    nombreCorto={teamProfileForm.nombre_corto || myTeam?.nombre_corto || 'EQ'}
                    colorPrimario={myTeam?.color_primario ?? '#334155'}
                    escudoUrl={teamProfileForm.escudo_url.trim() || null}
                    size="lg"
                  />
                  <div className="min-w-0">
                    <div className="font-display text-2xl font-bold text-slate-950 truncate">
                      {teamProfileForm.nombre.trim() || 'Nombre del equipo'}
                    </div>
                    <div className="text-xs font-mono text-slate-500 uppercase">
                      {teamProfileForm.nombre_corto.trim() || 'CORTO'}
                    </div>
                  </div>
                </div>
                {teamProfileForm.descripcion.trim() ? (
                  <p className="text-sm text-slate-600 leading-relaxed whitespace-pre-line">
                    {teamProfileForm.descripcion.trim()}
                  </p>
                ) : (
                  <p className="text-xs text-slate-400 italic">
                    Sin descripción cargada todavía.
                  </p>
                )}
              </div>
            </aside>
          </div>
        ) : myInscripciones.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-3">
            <Trophy className="w-8 h-8 text-slate-300 mx-auto" />
            <h2 className="text-xl font-bold text-slate-900">
              Todavía no tenés inscripciones activas
            </h2>
            <p className="text-sm text-slate-500 max-w-md mx-auto">
              Cuando la organización inscriba a <strong>{myTeam?.nombre ?? 'tu equipo'}</strong> en
              una categoría, vas a poder cargar aquí tu Lista de Buena Fe. Mientras tanto podés editar el perfil en <strong>Mi equipo</strong>.
            </p>
          </div>
        ) : activeEntry ? (
          <div className="space-y-5">
            {/* Active Tournament & Deadline Banner */}
            <div
              className={`rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                isReadOnly
                  ? 'bg-red-50/80 border-red-200 text-red-900'
                  : deadlineIso
                    ? 'bg-amber-50/80 border-amber-200 text-amber-950'
                    : 'bg-white border-slate-200 text-slate-900'
              }`}
            >
              <div className="space-y-0.5">
                <div className="text-sm font-bold">
                  {activeEntry.torneo?.nombre} · {activeEntry.categoria?.nombre}
                  {activeEntry.zona ? ` (${activeEntry.zona.nombre})` : ''}
                </div>
                <div className="text-xs opacity-80">
                  Estado del torneo:{' '}
                  <strong>
                    {activeEntry.torneo ? TORNEO_ESTADO_LABEL[activeEntry.torneo.estado] : '-'}
                  </strong>{' '}
                  · Inscripción: <strong className="capitalize">{activeEntry.ins.estado}</strong>
                </div>
              </div>

              <div className="flex items-center gap-2 text-xs font-semibold shrink-0 tabular-nums">
                {isReadOnly ? (
                  <>
                    <Lock className="w-4 h-4 text-red-600 shrink-0" />
                    <span>
                      Plazo cerrado ({deadlineIso ? formatDeadlineDateTime(deadlineIso) : ''}) — Solo lectura
                    </span>
                  </>
                ) : deadlineIso ? (
                  <>
                    <Clock className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>Lista abierta hasta {formatDeadlineDateTime(deadlineIso)}</span>
                  </>
                ) : (
                  <>
                    <Clock className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span className="text-emerald-700">Lista de Buena Fe abierta</span>
                  </>
                )}
              </div>
            </div>

            {activeSubTab === 'partidos' ? (
              <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-100">
                  <h2 className="text-xl font-bold text-slate-900">
                    Partidos de {myTeam?.nombre ?? 'mi equipo'}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Consultá e imprimí la planilla oficial de cada partido en modo solo lectura. El DNI del equipo rival permanece protegido.
                  </p>
                </div>

                {myPartidos.length === 0 ? (
                  <div className="p-8 text-center text-sm text-slate-500">
                    Todavía no hay partidos programados para tu equipo en esta categoría.
                  </div>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {myPartidos.map((p) => {
                      const isFinished =
                        p.estado === 'finalizado' ||
                        p.estado === 'wo_local' ||
                        p.estado === 'wo_visitante';
                      const isWo = p.estado === 'wo_local' || p.estado === 'wo_visitante';
                      const localName = equipoNombreByInscripcion[p.local_id] ?? 'Local';
                      const visitName = equipoNombreByInscripcion[p.visitante_id] ?? 'Visitante';

                      return (
                        <li
                          key={p.id}
                          className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                              <span className="font-bold text-slate-800">
                                {formatPartidoFaseLabel(p, activeEntry.categoria?.copas_playoff)}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="tabular-nums">
                                {formatMatchDateTime(p.fecha_hora)}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>{p.cancha}</span>
                              <span aria-hidden="true">·</span>
                              <span className={`font-semibold ${MATCH_STATUS_COLOR[p.estado]}`}>
                                {MATCH_STATUS_LABEL[p.estado]}
                              </span>
                              {isWo && <WoBadge />}
                            </div>
                            <div className="flex flex-wrap items-center gap-2 text-[15px] font-semibold text-slate-900">
                              <span>{localName}</span>
                              <span className="font-display text-xl font-bold text-orange-600 tabular-nums px-1">
                                {isFinished &&
                                p.puntos_local !== null &&
                                p.puntos_visitante !== null
                                  ? `${p.puntos_local} - ${p.puntos_visitante}`
                                  : 'vs'}
                              </span>
                              <span>{visitName}</span>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => setSheetPartido(p)}
                            className="px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 inline-flex items-center justify-center gap-1.5 min-h-[42px] whitespace-nowrap shrink-0"
                          >
                            <FileText className="w-3.5 h-3.5 text-orange-400" />
                            Ver Planilla
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            ) : (
              <>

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

            {/* Add / Edit Player Form (hidden when past deadline) */}
            {!isReadOnly && (
              <form
                onSubmit={handleSubmitPlayer}
                className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4"
              >
                <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                    <UserPlus className="w-4 h-4 text-orange-600" />
                    {form.isEdit
                      ? 'Editar jugador de mi Lista de Buena Fe'
                      : 'Agregar jugador por DNI'}
                  </h2>
                  {form.isEdit && (
                    <button
                      type="button"
                      onClick={() => setForm(EMPTY_FORM)}
                      className="text-xs font-semibold text-slate-500 hover:text-slate-900"
                    >
                      Cancelar edición
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  <div>
                    <label
                      htmlFor="del-pl-dni"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      DNI (solo números) *
                    </label>
                    <input
                      id="del-pl-dni"
                      type="text"
                      required={!form.isEdit}
                      disabled={form.isEdit}
                      value={form.dni}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, dni: normalizeDni(e.target.value) }))
                      }
                      placeholder="38111222"
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white border border-slate-200 font-mono text-sm disabled:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-orange-600"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="del-pl-nombre"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Nombre *
                    </label>
                    <input
                      id="del-pl-nombre"
                      type="text"
                      required
                      maxLength={80}
                      value={form.nombre}
                      onChange={(e) => setForm((p) => ({ ...p, nombre: e.target.value }))}
                      placeholder="Juan"
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-600"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="del-pl-apellido"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Apellido *
                    </label>
                    <input
                      id="del-pl-apellido"
                      type="text"
                      required
                      maxLength={80}
                      value={form.apellido}
                      onChange={(e) => setForm((p) => ({ ...p, apellido: e.target.value }))}
                      placeholder="Pérez"
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-600"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="del-pl-dorsal"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Dorsal (0–99) *
                    </label>
                    <input
                      id="del-pl-dorsal"
                      type="number"
                      min={0}
                      max={99}
                      required
                      value={form.dorsal}
                      onChange={(e) => setForm((p) => ({ ...p, dorsal: Number(e.target.value) }))}
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white border border-slate-200 font-mono text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-orange-600"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="del-pl-fnac"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Fecha de nacimiento *
                    </label>
                    <input
                      id="del-pl-fnac"
                      type="date"
                      required
                      value={form.fecha_nacimiento}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, fecha_nacimiento: e.target.value }))
                      }
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-600"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="del-pl-tel"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Teléfono (opcional)
                    </label>
                    <input
                      id="del-pl-tel"
                      type="tel"
                      maxLength={30}
                      value={form.telefono}
                      onChange={(e) => setForm((p) => ({ ...p, telefono: e.target.value }))}
                      placeholder="3624111222"
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-600"
                    />
                  </div>
                </div>

                {isQuotaReached && (
                  <div
                    role="alert"
                    className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-2 text-xs font-semibold text-amber-900"
                  >
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>
                      Alcanzaste el cupo máximo de {maxJugadoresPlantel} jugadores para este torneo.
                      Podés editar jugadores existentes o quitar alguno para liberar un lugar.
                    </span>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
                  <label className="inline-flex items-center gap-2 cursor-pointer min-h-[40px]">
                    <input
                      type="checkbox"
                      checked={form.es_confederado}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, es_confederado: e.target.checked }))
                      }
                      className="w-4 h-4 rounded accent-amber-500"
                    />
                    <span className="text-sm font-semibold text-slate-800">Es Confederado</span>
                    <ConfBadge />
                  </label>

                  <button
                    type="submit"
                    disabled={saving || isQuotaReached}
                    className="px-5 py-2.5 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 disabled:opacity-50 min-h-[44px]"
                  >
                    {saving
                      ? 'Guardando...'
                      : form.isEdit
                        ? 'Guardar Cambios'
                        : 'Agregar a mi Lista'}
                  </button>
                </div>

                <p className="text-[11px] text-slate-500">
                  El sistema verifica automáticamente que el DNI no esté inscripto en otro equipo de la misma categoría. Por privacidad, solo podés ver los datos personales de los jugadores de tu propio plantel.
                </p>
              </form>
            )}

            {/* Lista de Buena Fe */}
            <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-xl font-bold text-slate-900">Lista de Buena Fe</h2>
                  <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                    {maxJugadoresPlantel ? (
                      <strong
                        className={
                          activeRoster.length >= maxJugadoresPlantel
                            ? 'text-amber-700'
                            : 'text-slate-700'
                        }
                      >
                        Jugadores inscriptos: {activeRoster.length} / {maxJugadoresPlantel}
                      </strong>
                    ) : (
                      <span>
                        {activeRoster.length}{' '}
                        {activeRoster.length === 1 ? 'jugador' : 'jugadores'}
                      </span>
                    )}{' '}
                    ·{' '}
                    <strong className="text-amber-700">
                      Confederados en plantel: {confCount}
                    </strong>{' '}
                    (máximo 3 simultáneos en cancha)
                  </p>
                </div>
              </div>

              {loadingPrivados || loadingRoster ? (
                <div className="p-8 text-center text-sm text-slate-500">Cargando plantel...</div>
              ) : activeRoster.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">
                  Todavía no hay jugadores cargados en esta categoría.
                </div>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {activeRoster.map((p) => {
                    const priv = privadoByPlantelId.get(p.id);
                    const displayName = priv
                      ? `${priv.nombre} ${priv.apellido}`
                      : p.nombre_completo;
                    return (
                      <li
                        key={p.id}
                        className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <span className="w-10 h-10 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center font-mono text-sm font-bold text-slate-900 tabular-nums shrink-0">
                            #{p.dorsal}
                          </span>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-sm text-slate-900 truncate">
                                {displayName}
                              </span>
                              {p.es_confederado && <ConfBadge />}
                              {!p.habilitado && (
                                <span className="px-1.5 py-0.5 rounded bg-red-50 border border-red-200 text-[10px] font-bold uppercase text-red-700">
                                  Inhabilitado
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                              DNI {priv?.dni ?? '—'}
                              {priv?.fecha_nacimiento ? ` · Nac. ${priv.fecha_nacimiento}` : ''}
                            </div>
                          </div>
                        </div>

                        {!isReadOnly && (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => startEditPlayer(p)}
                              aria-label={`Editar a ${displayName}`}
                              className="p-2 text-slate-400 hover:text-slate-900 rounded-lg min-h-[40px] min-w-[40px] flex items-center justify-center"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            {confirmDeleteId === p.id ? (
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => void handleRemovePlayer(p)}
                                aria-label={`Confirmar quitar a ${displayName}`}
                                className="p-2 text-red-600 hover:bg-red-50 rounded-lg min-h-[40px] min-w-[40px] flex items-center justify-center"
                              >
                                <Check className="w-4 h-4" />
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => setConfirmDeleteId(p.id)}
                                aria-label={`Quitar a ${displayName}`}
                                className="p-2 text-slate-400 hover:text-red-600 rounded-lg min-h-[40px] min-w-[40px] flex items-center justify-center"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
              </>
            )}
          </div>
        ) : null}
      </main>

      {sheetPartido && (
        <MatchSheetModal
          partido={sheetPartido}
          data={data}
          viewerRole="delegado"
          delegateEquipoId={equipoId}
          plantelesPrivado={privados}
          onClose={() => setSheetPartido(null)}
        />
      )}
    </div>
  );
};
