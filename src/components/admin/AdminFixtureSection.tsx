import React, { useMemo, useState } from 'react';
import {
  Calculator,
  Check,
  ClipboardCheck,
  FileText,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type {
  Jugador,
  ParcialesPartido,
  Partido,
  PartidoEstado,
  PublicTournamentSnapshot,
} from '../../domain/types';
import {
  formatMatchDateTime,
  formatParciales,
  getSuggestedWoScore,
  validateMatchResult,
} from '../../domain/validation';
import { deletePartido, savePartido } from '../../services/tournamentService';
import { MATCH_STATUS_COLOR, MATCH_STATUS_LABEL, WoBadge } from '../shared/Badges';
import { MatchSheetModal } from '../shared/MatchSheetModal';

interface AdminFixtureSectionProps {
  data: PublicTournamentSnapshot;
  jugadores: Jugador[];
  onRefresh: () => Promise<void>;
}

interface FixtureFormState {
  id: string;
  zona_id: string;
  numero_fecha: number;
  local_id: string;
  visitante_id: string;
  fecha_hora: string;
  cancha: string;
}

interface ResultFormState {
  partido: Partido;
  estado: PartidoEstado;
  puntos_local: string;
  puntos_visitante: string;
  useParciales: boolean;
  parcialesLocal: string[];
  parcialesVisitante: string[];
}

export const AdminFixtureSection: React.FC<AdminFixtureSectionProps> = ({
  data,
  jugadores,
  onRefresh,
}) => {
  const [selectedTorneoId, setSelectedTorneoId] = useState<string>(data.torneos[0]?.id ?? '');
  const [selectedCategoriaId, setSelectedCategoriaId] = useState<string>('');

  const [showMatchForm, setShowMatchForm] = useState(false);
  const [matchForm, setMatchForm] = useState<FixtureFormState>({
    id: '',
    zona_id: '',
    numero_fecha: 1,
    local_id: '',
    visitante_id: '',
    fecha_hora: '2027-01-28T21:00',
    cancha: 'Cancha 1',
  });

  const [resultModal, setResultModal] = useState<ResultFormState | null>(null);
  const [sheetPartido, setSheetPartido] = useState<Partido | null>(null);
  const [resultError, setResultError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const equipoMap = useMemo(() => new Map(data.equipos.map((e) => [e.id, e])), [data.equipos]);
  const inscripcionMap = useMemo(
    () => new Map(data.inscripciones.map((i) => [i.id, i])),
    [data.inscripciones]
  );

  const activeTorneoId =
    data.torneos.find((t) => t.id === selectedTorneoId)?.id ?? data.torneos[0]?.id ?? '';

  const categorias = useMemo(
    () => data.categorias.filter((c) => c.torneo_id === activeTorneoId),
    [data.categorias, activeTorneoId]
  );

  const activeCategoriaId =
    categorias.find((c) => c.id === selectedCategoriaId)?.id ?? categorias[0]?.id ?? '';

  const zonas = useMemo(
    () => data.zonas.filter((z) => z.categoria_id === activeCategoriaId),
    [data.zonas, activeCategoriaId]
  );

  const inscripciones = useMemo(
    () =>
      data.inscripciones.filter(
        (i) => i.categoria_id === activeCategoriaId && i.estado === 'aprobado'
      ),
    [data.inscripciones, activeCategoriaId]
  );

  const partidos = useMemo(
    () =>
      data.partidos
        .filter((p) => p.categoria_id === activeCategoriaId)
        .sort((a, b) => a.numero_fecha - b.numero_fecha || a.fecha_hora.localeCompare(b.fecha_hora)),
    [data.partidos, activeCategoriaId]
  );

  const getTeamName = (inscripcionId: string) => {
    const ins = inscripcionMap.get(inscripcionId);
    if (!ins) return 'Equipo';
    return equipoMap.get(ins.equipo_id)?.nombre ?? 'Equipo';
  };

  const openCreateMatch = () => {
    const nextFecha = partidos.length > 0 ? Math.max(...partidos.map((p) => p.numero_fecha)) : 1;
    setMatchForm({
      id: '',
      zona_id: zonas[0]?.id ?? '',
      numero_fecha: nextFecha,
      local_id: inscripciones[0]?.id ?? '',
      visitante_id: inscripciones[1]?.id ?? '',
      fecha_hora: '2027-01-28T21:00',
      cancha: 'Cancha 1',
    });
    setShowMatchForm(true);
    setFeedback(null);
  };

  const openEditMatchSchedule = (p: Partido) => {
    setMatchForm({
      id: p.id,
      zona_id: p.zona_id ?? '',
      numero_fecha: p.numero_fecha,
      local_id: p.local_id,
      visitante_id: p.visitante_id,
      fecha_hora: p.fecha_hora.slice(0, 16),
      cancha: p.cancha,
    });
    setShowMatchForm(true);
    setFeedback(null);
  };

  const handleSaveMatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCategoriaId) return;
    setSaving(true);
    setFeedback(null);
    try {
      const existing = matchForm.id
        ? data.partidos.find((m) => m.id === matchForm.id)
        : undefined;
      await savePartido({
        id: matchForm.id || undefined,
        categoria_id: activeCategoriaId,
        zona_id: matchForm.zona_id || null,
        fase: existing?.fase ?? 'regular',
        numero_fecha: Number(matchForm.numero_fecha),
        orden_llave: existing?.orden_llave ?? null,
        local_id: matchForm.local_id,
        visitante_id: matchForm.visitante_id,
        fecha_hora:
          matchForm.fecha_hora.length === 16
            ? `${matchForm.fecha_hora}:00`
            : matchForm.fecha_hora,
        cancha: matchForm.cancha,
        estado: existing?.estado ?? 'programado',
        puntos_local: existing?.puntos_local ?? null,
        puntos_visitante: existing?.puntos_visitante ?? null,
        parciales_json: existing?.parciales_json ?? null,
        cuarto_actual: existing?.cuarto_actual ?? 1,
        faltas_equipo_local: existing?.faltas_equipo_local ?? 0,
        faltas_equipo_visitante: existing?.faltas_equipo_visitante ?? 0,
        tiempos_muertos_local: existing?.tiempos_muertos_local ?? 0,
        tiempos_muertos_visitante: existing?.tiempos_muertos_visitante ?? 0,
      });
      await onRefresh();
      setShowMatchForm(false);
      setFeedback({
        type: 'ok',
        text: matchForm.id ? 'Partido actualizado.' : 'Partido agregado al fixture.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'No se pudo guardar el partido.',
      });
    } finally {
      setSaving(false);
    }
  };

  const openResultModal = (p: Partido) => {
    const hasPartials = Boolean(p.parciales_json && p.parciales_json.local.length > 0);
    setResultError(null);
    setResultModal({
      partido: p,
      estado: p.estado === 'programado' ? 'finalizado' : p.estado,
      puntos_local: p.puntos_local !== null ? String(p.puntos_local) : '',
      puntos_visitante: p.puntos_visitante !== null ? String(p.puntos_visitante) : '',
      useParciales: hasPartials,
      parcialesLocal: hasPartials
        ? p.parciales_json!.local.map(String)
        : ['', '', '', ''],
      parcialesVisitante: hasPartials
        ? p.parciales_json!.visitante.map(String)
        : ['', '', '', ''],
    });
  };

  const handleResultStatusChange = (estado: PartidoEstado) => {
    setResultError(null);
    setResultModal((prev) => {
      if (!prev) return null;
      const suggested = getSuggestedWoScore(estado);
      if (suggested) {
        return {
          ...prev,
          estado,
          puntos_local: String(suggested.local),
          puntos_visitante: String(suggested.visitante),
          useParciales: false,
        };
      }
      return { ...prev, estado };
    });
  };

  const sumParcialesToScore = () => {
    setResultModal((prev) => {
      if (!prev) return null;
      const sumL = prev.parcialesLocal.reduce((acc, v) => acc + (parseInt(v, 10) || 0), 0);
      const sumV = prev.parcialesVisitante.reduce((acc, v) => acc + (parseInt(v, 10) || 0), 0);
      return {
        ...prev,
        puntos_local: String(sumL),
        puntos_visitante: String(sumV),
      };
    });
  };

  const handleSaveResult = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resultModal) return;
    setResultError(null);

    const { partido, estado, puntos_local, puntos_visitante, useParciales } = resultModal;
    const pl =
      estado === 'programado' || estado === 'postergado'
        ? null
        : puntos_local.trim() === ''
          ? null
          : Number(puntos_local);
    const pv =
      estado === 'programado' || estado === 'postergado'
        ? null
        : puntos_visitante.trim() === ''
          ? null
          : Number(puntos_visitante);

    let parciales: ParcialesPartido | null = null;
    if (useParciales && estado === 'finalizado') {
      const localArr = resultModal.parcialesLocal.map((v) => Number(v));
      const visitArr = resultModal.parcialesVisitante.map((v) => Number(v));
      if (localArr.some((n) => !Number.isInteger(n)) || visitArr.some((n) => !Number.isInteger(n))) {
        setResultError('Completá todos los cuartos con números enteros válidos.');
        return;
      }
      parciales = { local: localArr, visitante: visitArr };
    }

    const check = validateMatchResult({
      estado,
      puntos_local: pl,
      puntos_visitante: pv,
      parciales_json: parciales,
    });
    if (!check.valid) {
      setResultError(check.error || 'Resultado inválido.');
      return;
    }

    setSaving(true);
    try {
      await savePartido({
        ...partido,
        estado,
        puntos_local: pl,
        puntos_visitante: pv,
        parciales_json: parciales,
      });
      await onRefresh();
      setResultModal(null);
      setFeedback({
        type: 'ok',
        text: 'Resultado guardado. La tabla de posiciones pública se recalculó automáticamente.',
      });
    } catch (err) {
      setResultError(err instanceof Error ? err.message : 'Error al guardar resultado.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePartido = async (id: string) => {
    setSaving(true);
    try {
      await deletePartido(id);
      await onRefresh();
      setConfirmDeleteId(null);
      setFeedback({ type: 'ok', text: 'Partido eliminado del fixture.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Error al eliminar partido.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold text-slate-950 tracking-tight">
            Fixture y Carga de Resultados
          </h1>
          <p className="text-sm text-slate-500">
            Programá jornadas y cargá marcadores finales o W.O. para recalcular la tabla automáticamente.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateMatch}
          disabled={inscripciones.length < 2}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 disabled:opacity-50 transition-colors min-h-[44px] whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Nuevo Partido
        </button>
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

      {/* Context Selector */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label htmlFor="fix-torneo" className="block text-xs font-semibold text-slate-600 mb-1">
            Torneo
          </label>
          <select
            id="fix-torneo"
            value={activeTorneoId}
            onChange={(e) => {
              setSelectedTorneoId(e.target.value);
              setSelectedCategoriaId('');
            }}
            className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-sm font-semibold"
          >
            {data.torneos.map((t) => (
              <option key={t.id} value={t.id}>
                {t.nombre}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="fix-cat" className="block text-xs font-semibold text-slate-600 mb-1">
            Categoría
          </label>
          <select
            id="fix-cat"
            value={activeCategoriaId}
            onChange={(e) => setSelectedCategoriaId(e.target.value)}
            className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-sm font-semibold"
          >
            {categorias.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Create/Edit Match Form */}
      {showMatchForm && (
        <form
          onSubmit={handleSaveMatch}
          className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="text-xl font-bold text-slate-900">
              {matchForm.id ? 'Editar Partido' : 'Programar Partido'}
            </h2>
            <button
              type="button"
              onClick={() => setShowMatchForm(false)}
              aria-label="Cerrar formulario de partido"
              className="p-2 text-slate-400 hover:text-slate-800 rounded-lg"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label htmlFor="m-zona" className="block text-xs font-semibold text-slate-700 mb-1">
                Zona
              </label>
              <select
                id="m-zona"
                value={matchForm.zona_id}
                onChange={(e) => setMatchForm((p) => ({ ...p, zona_id: e.target.value }))}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
              >
                <option value="">Sin zona</option>
                {zonas.map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.nombre}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="m-fecha" className="block text-xs font-semibold text-slate-700 mb-1">
                Número de Fecha *
              </label>
              <input
                id="m-fecha"
                type="number"
                min={1}
                max={100}
                required
                value={matchForm.numero_fecha}
                onChange={(e) =>
                  setMatchForm((p) => ({ ...p, numero_fecha: Number(e.target.value) }))
                }
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm tabular-nums"
              />
            </div>

            <div>
              <label htmlFor="m-cancha" className="block text-xs font-semibold text-slate-700 mb-1">
                Cancha *
              </label>
              <input
                id="m-cancha"
                type="text"
                required
                maxLength={80}
                value={matchForm.cancha}
                onChange={(e) => setMatchForm((p) => ({ ...p, cancha: e.target.value }))}
                placeholder="Cancha 1"
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm"
              />
            </div>

            <div>
              <label htmlFor="m-local" className="block text-xs font-semibold text-slate-700 mb-1">
                Equipo Local *
              </label>
              <select
                id="m-local"
                required
                value={matchForm.local_id}
                onChange={(e) => setMatchForm((p) => ({ ...p, local_id: e.target.value }))}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
              >
                <option value="">Seleccionar local...</option>
                {inscripciones.map((ins) => (
                  <option key={ins.id} value={ins.id}>
                    {getTeamName(ins.id)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="m-visit" className="block text-xs font-semibold text-slate-700 mb-1">
                Equipo Visitante *
              </label>
              <select
                id="m-visit"
                required
                value={matchForm.visitante_id}
                onChange={(e) => setMatchForm((p) => ({ ...p, visitante_id: e.target.value }))}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
              >
                <option value="">Seleccionar visitante...</option>
                {inscripciones.map((ins) => (
                  <option key={ins.id} value={ins.id}>
                    {getTeamName(ins.id)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="m-fechahora" className="block text-xs font-semibold text-slate-700 mb-1">
                Día y Hora *
              </label>
              <input
                id="m-fechahora"
                type="datetime-local"
                required
                value={matchForm.fecha_hora}
                onChange={(e) => setMatchForm((p) => ({ ...p, fecha_hora: e.target.value }))}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowMatchForm(false)}
              className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-600 min-h-[44px]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 min-h-[44px]"
            >
              {saving ? 'Guardando...' : 'Guardar Partido'}
            </button>
          </div>
        </form>
      )}

      {/* Matches Table */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        {partidos.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            {inscripciones.length < 2
              ? 'Necesitás al menos 2 equipos aprobados en la categoría para crear partidos.'
              : 'Todavía no hay partidos cargados en esta categoría.'}
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {partidos.map((p) => {
              const isFinished =
                p.estado === 'finalizado' || p.estado === 'wo_local' || p.estado === 'wo_visitante';
              const isWo = p.estado === 'wo_local' || p.estado === 'wo_visitante';
              const parcialesStr = formatParciales(p.parciales_json);

              return (
                <div
                  key={p.id}
                  className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-bold text-slate-800">Fecha {p.numero_fecha}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{formatMatchDateTime(p.fecha_hora)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{p.cancha}</span>
                      <span aria-hidden="true">·</span>
                      <span className={`font-semibold ${MATCH_STATUS_COLOR[p.estado]}`}>
                        {MATCH_STATUS_LABEL[p.estado]}
                      </span>
                      {isWo && <WoBadge />}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-[15px] font-semibold text-slate-900">
                      <span>{getTeamName(p.local_id)}</span>
                      <span className="font-display text-xl font-bold text-orange-600 tabular-nums px-1.5">
                        {isFinished && p.puntos_local !== null && p.puntos_visitante !== null
                          ? `${p.puntos_local} - ${p.puntos_visitante}`
                          : 'vs'}
                      </span>
                      <span>{getTeamName(p.visitante_id)}</span>
                    </div>

                    {parcialesStr && (
                      <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                        Parciales: {parcialesStr}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setSheetPartido(p)}
                      className="px-3 py-2 rounded-xl bg-white border border-slate-200 text-slate-800 text-xs font-semibold hover:bg-slate-100 inline-flex items-center gap-1.5 min-h-[40px] whitespace-nowrap"
                    >
                      <FileText className="w-3.5 h-3.5 text-orange-600" />
                      Ver Planilla
                    </button>
                    <button
                      type="button"
                      onClick={() => openResultModal(p)}
                      className="px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 inline-flex items-center gap-1.5 min-h-[40px] whitespace-nowrap"
                    >
                      <ClipboardCheck className="w-3.5 h-3.5" />
                      {isFinished ? 'Editar Resultado' : 'Cargar Resultado'}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditMatchSchedule(p)}
                      aria-label={`Editar fecha y cancha de ${getTeamName(p.local_id)} vs ${getTeamName(p.visitante_id)}`}
                      className="p-2 text-slate-400 hover:text-slate-900 rounded-lg min-h-[40px] min-w-[40px] flex items-center justify-center"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    {confirmDeleteId === p.id ? (
                      <button
                        type="button"
                        onClick={() => void handleDeletePartido(p.id)}
                        aria-label="Confirmar eliminar partido"
                        className="p-2 text-red-600 hover:bg-red-50 rounded-lg min-h-[40px] min-w-[40px] flex items-center justify-center"
                      >
                        <Check className="w-4 h-4" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(p.id)}
                        aria-label="Eliminar partido"
                        className="p-2 text-slate-400 hover:text-red-600 rounded-lg min-h-[40px] min-w-[40px] flex items-center justify-center"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Post-Match Result Modal */}
      {resultModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Cargar resultado de partido"
        >
          <form
            onSubmit={handleSaveResult}
            className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full p-6 space-y-5 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-2xl font-bold text-slate-950 tracking-tight">
                  Resultado del Partido
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Fecha {resultModal.partido.numero_fecha} · {resultModal.partido.cancha}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setResultModal(null)}
                aria-label="Cerrar modal de resultado"
                className="p-2 text-slate-400 hover:text-slate-800 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {resultError && (
              <div
                role="alert"
                className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-800"
              >
                {resultError}
              </div>
            )}

            <div>
              <label htmlFor="res-estado" className="block text-xs font-semibold text-slate-700 mb-1">
                Estado del Partido
              </label>
              <select
                id="res-estado"
                value={resultModal.estado}
                onChange={(e) => handleResultStatusChange(e.target.value as PartidoEstado)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm font-semibold bg-white focus:outline-none focus:ring-2 focus:ring-orange-600"
              >
                <option value="finalizado">Finalizado (2 pts ganador / 1 pt perdedor)</option>
                <option value="wo_local">W.O. Local — gana Local 20-0 (2 pts / 0 pts)</option>
                <option value="wo_visitante">W.O. Visitante — gana Visitante 0-20 (0 pts / 2 pts)</option>
                <option value="programado">Programado (sin resultado)</option>
                <option value="postergado">Postergado (sin resultado)</option>
              </select>
            </div>

            {(resultModal.estado === 'finalizado' ||
              resultModal.estado === 'wo_local' ||
              resultModal.estado === 'wo_visitante') && (
              <>
                <div className="grid grid-cols-2 gap-4">
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                    <label
                      htmlFor="res-local"
                      className="block text-xs font-semibold text-slate-700 truncate"
                    >
                      {getTeamName(resultModal.partido.local_id)} (Local)
                    </label>
                    <input
                      id="res-local"
                      type="number"
                      min={0}
                      max={300}
                      required
                      value={resultModal.puntos_local}
                      onChange={(e) =>
                        setResultModal((p) => (p ? { ...p, puntos_local: e.target.value } : null))
                      }
                      className="w-full min-h-[48px] px-3 py-2 rounded-xl bg-white border border-slate-300 font-display text-3xl font-bold text-center tabular-nums focus:outline-none focus:ring-2 focus:ring-orange-600"
                    />
                  </div>
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                    <label
                      htmlFor="res-visit"
                      className="block text-xs font-semibold text-slate-700 truncate"
                    >
                      {getTeamName(resultModal.partido.visitante_id)} (Visitante)
                    </label>
                    <input
                      id="res-visit"
                      type="number"
                      min={0}
                      max={300}
                      required
                      value={resultModal.puntos_visitante}
                      onChange={(e) =>
                        setResultModal((p) =>
                          p ? { ...p, puntos_visitante: e.target.value } : null
                        )
                      }
                      className="w-full min-h-[48px] px-3 py-2 rounded-xl bg-white border border-slate-300 font-display text-3xl font-bold text-center tabular-nums focus:outline-none focus:ring-2 focus:ring-orange-600"
                    />
                  </div>
                </div>

                {resultModal.estado === 'finalizado' && (
                  <div className="space-y-3 pt-1">
                    <div className="flex items-center justify-between">
                      <label className="inline-flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={resultModal.useParciales}
                          onChange={(e) =>
                            setResultModal((p) =>
                              p ? { ...p, useParciales: e.target.checked } : null
                            )
                          }
                          className="w-4 h-4 rounded accent-orange-600"
                        />
                        <span className="text-xs font-semibold text-slate-700">
                          Cargar parciales por cuarto (opcional)
                        </span>
                      </label>

                      {resultModal.useParciales && (
                        <button
                          type="button"
                          onClick={sumParcialesToScore}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-orange-600 hover:text-orange-700"
                        >
                          <Calculator className="w-3.5 h-3.5" />
                          Sumar al total
                        </button>
                      )}
                    </div>

                    {resultModal.useParciales && (
                      <div className="space-y-2 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                        <div className="grid grid-cols-5 gap-2 text-[11px] font-semibold text-slate-500 text-center">
                          <span className="text-left">Equipo</span>
                          {resultModal.parcialesLocal.map((_, idx) => (
                            <span key={idx}>{idx < 4 ? `C${idx + 1}` : `OT${idx - 3}`}</span>
                          ))}
                        </div>
                        <div className="grid grid-cols-5 gap-2 items-center">
                          <span className="text-xs font-semibold text-slate-800 truncate">
                            Local
                          </span>
                          {resultModal.parcialesLocal.map((val, idx) => (
                            <input
                              key={idx}
                              type="number"
                              min={0}
                              max={100}
                              value={val}
                              onChange={(e) => {
                                const next = [...resultModal.parcialesLocal];
                                next[idx] = e.target.value;
                                setResultModal((p) => (p ? { ...p, parcialesLocal: next } : null));
                              }}
                              aria-label={`Local cuarto ${idx + 1}`}
                              className="w-full px-2 py-1.5 rounded-lg bg-white border border-slate-200 font-mono text-xs text-center tabular-nums"
                            />
                          ))}
                        </div>
                        <div className="grid grid-cols-5 gap-2 items-center">
                          <span className="text-xs font-semibold text-slate-800 truncate">
                            Visit.
                          </span>
                          {resultModal.parcialesVisitante.map((val, idx) => (
                            <input
                              key={idx}
                              type="number"
                              min={0}
                              max={100}
                              value={val}
                              onChange={(e) => {
                                const next = [...resultModal.parcialesVisitante];
                                next[idx] = e.target.value;
                                setResultModal((p) =>
                                  p ? { ...p, parcialesVisitante: next } : null
                                );
                              }}
                              aria-label={`Visitante cuarto ${idx + 1}`}
                              className="w-full px-2 py-1.5 rounded-lg bg-white border border-slate-200 font-mono text-xs text-center tabular-nums"
                            />
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setResultModal(null)}
                className="px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-600 min-h-[44px]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2.5 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 disabled:opacity-50 min-h-[44px]"
              >
                {saving ? 'Guardando...' : 'Guardar Resultado'}
              </button>
            </div>
          </form>
        </div>
      )}
      {sheetPartido && (
        <MatchSheetModal
          partido={sheetPartido}
          data={data}
          viewerRole="admin"
          jugadores={jugadores}
          onClose={() => setSheetPartido(null)}
        />
      )}
    </div>
  );
};
