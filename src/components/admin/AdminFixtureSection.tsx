import React, { useMemo, useState } from 'react';
import {
  Calculator,
  CalendarDays,
  Check,
  ClipboardCheck,
  FileText,
  GitBranch,
  Info,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type {
  EstadisticaPartido,
  ParcialesPartido,
  Partido,
  PartidoEstado,
  PlantelJugador,
  PublicStatLine,
  PublicTournamentSnapshot,
} from '../../domain/types';
import {
  formatMatchDateTime,
  formatParciales,
  getSuggestedWoScore,
  validateMatchResult,
} from '../../domain/validation';
import {
  PLAYOFF_FASE_CONFIG,
  PLAYOFF_FASE_LIST,
  checkPlayoffSlotConflict,
  formatPartidoFaseLabel,
  isPlayoffFase,
  type PlayoffFase,
} from '../../domain/playoffs';
import { isValidPlayerPoints, MAX_PLAYER_MATCH_POINTS } from '../../domain/scorers';
import {
  clearEstadisticasForPartido,
  deletePartido,
  fetchEstadisticasByPartido,
  fetchPlantelesByInscripcion,
  saveEstadisticasPartido,
  savePartido,
} from '../../services/tournamentService';
import { ConfBadge, MATCH_STATUS_COLOR, MATCH_STATUS_LABEL, WoBadge } from '../shared/Badges';
import { MatchSheetModal } from '../shared/MatchSheetModal';

interface AdminFixtureSectionProps {
  data: PublicTournamentSnapshot;
  onRefresh: () => Promise<void>;
}

type FixtureSectionMode = 'regular' | 'playoffs';

interface FixtureFormState {
  id: string;
  mode: FixtureSectionMode;
  zona_id: string;
  numero_fecha: number;
  playoff_fase: PlayoffFase;
  orden_llave: number;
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
  useScorers: boolean;
  loadingStats: boolean;
  existingStats: EstadisticaPartido[];
  playerPoints: Record<string, string>;
  localRoster: PlantelJugador[];
  visitanteRoster: PlantelJugador[];
}

export const AdminFixtureSection: React.FC<AdminFixtureSectionProps> = ({
  data,
  onRefresh,
}) => {
  const [selectedTorneoId, setSelectedTorneoId] = useState<string>(data.torneos[0]?.id ?? '');
  const [selectedCategoriaId, setSelectedCategoriaId] = useState<string>('');
  const [sectionMode, setSectionMode] = useState<FixtureSectionMode>('regular');
  const [rosterCache, setRosterCache] = useState<Record<string, PlantelJugador[]>>({});

  const [showMatchForm, setShowMatchForm] = useState(false);
  const [matchForm, setMatchForm] = useState<FixtureFormState>({
    id: '',
    mode: 'regular',
    zona_id: '',
    numero_fecha: 1,
    playoff_fase: 'semis',
    orden_llave: 1,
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

  const partidosCategoria = useMemo(
    () => data.partidos.filter((p) => p.categoria_id === activeCategoriaId),
    [data.partidos, activeCategoriaId]
  );

  const regularPartidos = useMemo(
    () =>
      partidosCategoria
        .filter((p) => !isPlayoffFase(p.fase))
        .sort((a, b) => a.numero_fecha - b.numero_fecha || a.fecha_hora.localeCompare(b.fecha_hora)),
    [partidosCategoria]
  );

  const playoffPartidos = useMemo(
    () =>
      partidosCategoria
        .filter((p) => isPlayoffFase(p.fase))
        .sort((a, b) => {
          const orderA = PLAYOFF_FASE_CONFIG[a.fase as PlayoffFase].roundOrder;
          const orderB = PLAYOFF_FASE_CONFIG[b.fase as PlayoffFase].roundOrder;
          if (orderA !== orderB) return orderA - orderB;
          return (a.orden_llave ?? 99) - (b.orden_llave ?? 99);
        }),
    [partidosCategoria]
  );

  const playoffGroupedByFase = useMemo(() => {
    const groups: Array<{ fase: PlayoffFase; label: string; matches: Partido[] }> = [];
    const displayOrder: PlayoffFase[] = ['octavos', 'cuartos', 'semis', 'final', 'tercer_puesto'];
    for (const fase of displayOrder) {
      const matches = playoffPartidos.filter((p) => p.fase === fase);
      if (matches.length > 0) {
        groups.push({ fase, label: PLAYOFF_FASE_CONFIG[fase].label, matches });
      }
    }
    return groups;
  }, [playoffPartidos]);

  const getTeamName = (inscripcionId: string) => {
    const ins = inscripcionMap.get(inscripcionId);
    if (!ins) return 'Equipo';
    return equipoMap.get(ins.equipo_id)?.nombre ?? 'Equipo';
  };

  const getFirstAvailableSlot = (fase: PlayoffFase, excludeId?: string): number => {
    const maxSlots = PLAYOFF_FASE_CONFIG[fase].maxSlots;
    for (let slot = 1; slot <= maxSlots; slot += 1) {
      if (!checkPlayoffSlotConflict(playoffPartidos, fase, slot, excludeId)) {
        return slot;
      }
    }
    return 1;
  };

  const openCreateMatch = () => {
    if (sectionMode === 'playoffs') {
      const defaultFase: PlayoffFase = 'semis';
      const freeSlot = getFirstAvailableSlot(defaultFase);
      setMatchForm({
        id: '',
        mode: 'playoffs',
        zona_id: '',
        numero_fecha: PLAYOFF_FASE_CONFIG[defaultFase].roundOrder,
        playoff_fase: defaultFase,
        orden_llave: freeSlot,
        local_id: inscripciones[0]?.id ?? '',
        visitante_id: inscripciones[1]?.id ?? '',
        fecha_hora: '2027-02-20T21:00',
        cancha: 'Cancha 1',
      });
    } else {
      const nextFecha =
        regularPartidos.length > 0
          ? Math.max(...regularPartidos.map((p) => p.numero_fecha))
          : 1;
      setMatchForm({
        id: '',
        mode: 'regular',
        zona_id: zonas[0]?.id ?? '',
        numero_fecha: nextFecha,
        playoff_fase: 'semis',
        orden_llave: 1,
        local_id: inscripciones[0]?.id ?? '',
        visitante_id: inscripciones[1]?.id ?? '',
        fecha_hora: '2027-01-28T21:00',
        cancha: 'Cancha 1',
      });
    }
    setShowMatchForm(true);
    setFeedback(null);
  };

  const openEditMatchSchedule = (p: Partido) => {
    const playoffFase: PlayoffFase = isPlayoffFase(p.fase) ? p.fase : 'semis';
    setMatchForm({
      id: p.id,
      mode: isPlayoffFase(p.fase) ? 'playoffs' : 'regular',
      zona_id: p.zona_id ?? '',
      numero_fecha: p.numero_fecha,
      playoff_fase: playoffFase,
      orden_llave: isPlayoffFase(p.fase) ? (p.orden_llave ?? 1) : 1,
      local_id: p.local_id,
      visitante_id: p.visitante_id,
      fecha_hora: p.fecha_hora.slice(0, 16),
      cancha: p.cancha,
    });
    setShowMatchForm(true);
    setFeedback(null);
  };

  const currentSlotConflict = useMemo(() => {
    if (!showMatchForm || matchForm.mode !== 'playoffs') return null;
    return checkPlayoffSlotConflict(
      playoffPartidos,
      matchForm.playoff_fase,
      matchForm.orden_llave,
      matchForm.id || undefined
    );
  }, [showMatchForm, matchForm, playoffPartidos]);

  const handleSaveMatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCategoriaId || !activeTorneoId) return;
    if (matchForm.mode === 'playoffs' && currentSlotConflict) {
      setFeedback({
        type: 'err',
        text: `La llave seleccionada ya está ocupada por ${getTeamName(currentSlotConflict.local_id)} vs ${getTeamName(currentSlotConflict.visitante_id)}. Elegí otro orden de llave.`,
      });
      return;
    }

    setSaving(true);
    setFeedback(null);
    try {
      const existing = matchForm.id
        ? data.partidos.find((m) => m.id === matchForm.id)
        : undefined;
      const isPO = matchForm.mode === 'playoffs';
      const fase = isPO ? matchForm.playoff_fase : 'regular';

      await savePartido(
        {
          id: matchForm.id || undefined,
          categoria_id: activeCategoriaId,
          zona_id: isPO ? null : matchForm.zona_id || null,
          fase,
          numero_fecha: isPO
            ? PLAYOFF_FASE_CONFIG[matchForm.playoff_fase].roundOrder
            : Number(matchForm.numero_fecha),
          orden_llave: isPO ? Number(matchForm.orden_llave) : null,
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
        },
        activeTorneoId
      );
      await onRefresh();
      setShowMatchForm(false);
      setFeedback({
        type: 'ok',
        text: isPO
          ? matchForm.id
            ? 'Cruce de Playoff actualizado.'
            : 'Cruce de Playoff agregado al cuadro de llaves.'
          : matchForm.id
            ? 'Partido actualizado.'
            : 'Partido agregado al fixture.',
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
    const cachedLocal = rosterCache[p.local_id];
    const cachedVisit = rosterCache[p.visitante_id];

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
      useScorers: false,
      loadingStats: true,
      existingStats: [],
      playerPoints: {},
      localRoster: cachedLocal ?? [],
      visitanteRoster: cachedVisit ?? [],
    });

    void Promise.all([
      fetchEstadisticasByPartido(p.id),
      cachedLocal ? Promise.resolve(cachedLocal) : fetchPlantelesByInscripcion(p.local_id),
      cachedVisit ? Promise.resolve(cachedVisit) : fetchPlantelesByInscripcion(p.visitante_id),
    ])
      .then(([stats, localRows, visitRows]) => {
        setRosterCache((prev) => ({
          ...prev,
          [p.local_id]: localRows,
          [p.visitante_id]: visitRows,
        }));
        const pointsMap: Record<string, string> = {};
        for (const s of stats) {
          pointsMap[s.jugador_id] = String(s.puntos);
        }
        setResultModal((prev) => {
          if (!prev || prev.partido.id !== p.id) return prev;
          return {
            ...prev,
            loadingStats: false,
            existingStats: stats,
            playerPoints: pointsMap,
            localRoster: localRows,
            visitanteRoster: visitRows,
            useScorers: stats.length > 0 ? true : prev.useScorers,
          };
        });
      })
      .catch(() => {
        setResultModal((prev) =>
          prev && prev.partido.id === p.id ? { ...prev, loadingStats: false } : prev
        );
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

    // Validate optional per-player points if enabled on a finalizado match
    const scorerEntries: PublicStatLine[] = [];
    if (estado === 'finalizado' && resultModal.useScorers) {
      const localIns = inscripcionMap.get(partido.local_id);
      const visitIns = inscripcionMap.get(partido.visitante_id);
      const rosterByJugador = new Map<
        string,
        { equipo_id: string; nombre: string; dorsal: number | null }
      >();

      if (localIns) {
        for (const plRow of resultModal.localRoster) {
          rosterByJugador.set(plRow.jugador_id, {
            equipo_id: localIns.equipo_id,
            nombre: plRow.nombre_completo,
            dorsal: plRow.dorsal,
          });
        }
      }
      if (visitIns) {
        for (const plRow of resultModal.visitanteRoster) {
          rosterByJugador.set(plRow.jugador_id, {
            equipo_id: visitIns.equipo_id,
            nombre: plRow.nombre_completo,
            dorsal: plRow.dorsal,
          });
        }
      }

      for (const [jugadorId, rawVal] of Object.entries(resultModal.playerPoints)) {
        const trimmed = rawVal.trim();
        if (trimmed === '') continue;
        const parsed = Number(trimmed);
        const meta = rosterByJugador.get(jugadorId);
        if (!meta) continue;
        if (!isValidPlayerPoints(parsed)) {
          setResultError(
            `Puntos inválidos para ${meta.nombre}: ingresá un entero entre 0 y ${MAX_PLAYER_MATCH_POINTS}.`
          );
          return;
        }
        scorerEntries.push({
          jugador_id: jugadorId,
          nombre_completo: meta.nombre,
          dorsal: meta.dorsal,
          equipo_id: meta.equipo_id,
          puntos: parsed,
        });
      }
    }

    if (!activeTorneoId) return;
    setSaving(true);
    try {
      await savePartido(
        {
          ...partido,
          estado,
          puntos_local: pl,
          puntos_visitante: pv,
          parciales_json: parciales,
        },
        activeTorneoId
      );

      if (estado === 'finalizado' && resultModal.useScorers) {
        await saveEstadisticasPartido({
          partidoId: partido.id,
          categoriaId: partido.categoria_id,
          entries: scorerEntries,
          existingStats: resultModal.existingStats,
        });
      } else if (estado !== 'finalizado' && resultModal.existingStats.length > 0) {
        await clearEstadisticasForPartido(
          partido.id,
          partido.categoria_id,
          resultModal.existingStats
        );
      }

      await onRefresh();
      const wasPlayoff = isPlayoffFase(partido.fase);
      setResultModal(null);
      setFeedback({
        type: 'ok',
        text: wasPlayoff
          ? 'Resultado de Playoff guardado. El cuadro de llaves público se actualizó automáticamente (sin afectar la tabla regular).'
          : 'Resultado guardado. La tabla de posiciones pública se recalculó automáticamente.',
      });
    } catch (err) {
      setResultError(err instanceof Error ? err.message : 'Error al guardar resultado.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePartido = async (id: string) => {
    if (!activeTorneoId || !activeCategoriaId) return;
    setSaving(true);
    try {
      await deletePartido(id, activeCategoriaId, activeTorneoId);
      await onRefresh();
      setConfirmDeleteId(null);
      setFeedback({
        type: 'ok',
        text: sectionMode === 'playoffs' ? 'Cruce de Playoff eliminado.' : 'Partido eliminado del fixture.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Error al eliminar partido.',
      });
    } finally {
      setSaving(false);
    }
  };

  const renderMatchRow = (p: Partido) => {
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
            <span className="font-bold text-slate-800">{formatPartidoFaseLabel(p)}</span>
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
            aria-label={`Editar datos de ${getTeamName(p.local_id)} vs ${getTeamName(p.visitante_id)}`}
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
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold text-slate-950 tracking-tight">
            Fixture, Playoffs y Resultados
          </h1>
          <p className="text-sm text-slate-500">
            Programá jornadas regulares o llaves eliminatorias y cargá marcadores finales o W.O.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateMatch}
          disabled={inscripciones.length < 2}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 disabled:opacity-50 transition-colors min-h-[44px] whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          {sectionMode === 'playoffs' ? 'Nuevo Cruce de Playoff' : 'Nuevo Partido'}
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

      {/* Context Selector + Phase Mode Toggle */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                setShowMatchForm(false);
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
              onChange={(e) => {
                setSelectedCategoriaId(e.target.value);
                setShowMatchForm(false);
              }}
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

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-slate-100">
          <div className="inline-flex p-1 bg-slate-100 rounded-xl" role="tablist" aria-label="Tipo de partidos">
            <button
              type="button"
              role="tab"
              aria-selected={sectionMode === 'regular'}
              onClick={() => {
                setSectionMode('regular');
                setShowMatchForm(false);
              }}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors min-h-[38px] inline-flex items-center gap-1.5 whitespace-nowrap ${
                sectionMode === 'regular'
                  ? 'bg-white text-slate-950 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <CalendarDays className="w-3.5 h-3.5" />
              Fase Regular ({regularPartidos.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={sectionMode === 'playoffs'}
              onClick={() => {
                setSectionMode('playoffs');
                setShowMatchForm(false);
              }}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors min-h-[38px] inline-flex items-center gap-1.5 whitespace-nowrap ${
                sectionMode === 'playoffs'
                  ? 'bg-white text-slate-950 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <GitBranch className="w-3.5 h-3.5 text-orange-600" />
              Playoffs ({playoffPartidos.length})
            </button>
          </div>

          {sectionMode === 'playoffs' && (
            <div className="inline-flex items-center gap-1.5 text-xs text-slate-500">
              <Info className="w-3.5 h-3.5 text-orange-600 shrink-0" />
              <span>Los cruces de Playoffs no modifican la tabla de Fase Regular.</span>
            </div>
          )}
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
              {matchForm.mode === 'playoffs'
                ? matchForm.id
                  ? 'Editar Cruce de Playoff'
                  : 'Programar Cruce de Playoff'
                : matchForm.id
                  ? 'Editar Partido'
                  : 'Programar Partido'}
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
            {matchForm.mode === 'playoffs' ? (
              <>
                <div>
                  <label htmlFor="m-fase" className="block text-xs font-semibold text-slate-700 mb-1">
                    Instancia de Playoff *
                  </label>
                  <select
                    id="m-fase"
                    value={matchForm.playoff_fase}
                    onChange={(e) => {
                      const nextFase = e.target.value as PlayoffFase;
                      const freeSlot = getFirstAvailableSlot(nextFase, matchForm.id || undefined);
                      setMatchForm((p) => ({
                        ...p,
                        playoff_fase: nextFase,
                        orden_llave: freeSlot,
                      }));
                    }}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white font-semibold"
                  >
                    {PLAYOFF_FASE_LIST.map((f) => (
                      <option key={f} value={f}>
                        {PLAYOFF_FASE_CONFIG[f].label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="m-llave" className="block text-xs font-semibold text-slate-700 mb-1">
                    Orden de Llave *
                  </label>
                  <select
                    id="m-llave"
                    value={matchForm.orden_llave}
                    onChange={(e) =>
                      setMatchForm((p) => ({ ...p, orden_llave: Number(e.target.value) }))
                    }
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white tabular-nums"
                  >
                    {Array.from(
                      { length: PLAYOFF_FASE_CONFIG[matchForm.playoff_fase].maxSlots },
                      (_, idx) => idx + 1
                    ).map((slot) => {
                      const occupied = checkPlayoffSlotConflict(
                        playoffPartidos,
                        matchForm.playoff_fase,
                        slot,
                        matchForm.id || undefined
                      );
                      const slotLabel =
                        PLAYOFF_FASE_CONFIG[matchForm.playoff_fase].maxSlots === 1
                          ? 'Partido único (#1)'
                          : `Llave #${slot}`;
                      return (
                        <option key={slot} value={slot}>
                          {occupied
                            ? `${slotLabel} (Ocupada: ${getTeamName(occupied.local_id)} vs ${getTeamName(occupied.visitante_id)})`
                            : `${slotLabel} (Disponible)`}
                        </option>
                      );
                    })}
                  </select>
                </div>
              </>
            ) : (
              <>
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
              </>
            )}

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

          {currentSlotConflict && (
            <div
              role="alert"
              className="px-3.5 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-900"
            >
              Esa llave ya está ocupada por {getTeamName(currentSlotConflict.local_id)} vs{' '}
              {getTeamName(currentSlotConflict.visitante_id)}. Cada categoría y fase admite un único
              cruce por orden de llave.
            </div>
          )}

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
              disabled={saving || Boolean(currentSlotConflict)}
              className="px-5 py-2 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-50 min-h-[44px]"
            >
              {saving
                ? 'Guardando...'
                : matchForm.mode === 'playoffs'
                  ? 'Guardar Cruce'
                  : 'Guardar Partido'}
            </button>
          </div>
        </form>
      )}

      {/* Matches List: Regular vs Playoffs */}
      {sectionMode === 'regular' ? (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          {regularPartidos.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              {inscripciones.length < 2
                ? 'Necesitás al menos 2 equipos aprobados en la categoría para crear partidos.'
                : 'Todavía no hay partidos de fase regular cargados en esta categoría.'}
            </div>
          ) : (
            <div className="divide-y divide-slate-100">{regularPartidos.map(renderMatchRow)}</div>
          )}
        </div>
      ) : playoffGroupedByFase.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-2">
          <GitBranch className="w-8 h-8 text-slate-300 mx-auto" />
          <h2 className="text-lg font-bold text-slate-900">Todavía no hay cruces de Playoffs</h2>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            {inscripciones.length < 2
              ? 'Necesitás al menos 2 equipos aprobados en la categoría para armar llaves eliminatorias.'
              : 'Usá el botón "Nuevo Cruce de Playoff" para programar Octavos, Cuartos, Semifinales, 3er Puesto o Final.'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {playoffGroupedByFase.map((group) => (
            <section
              key={group.fase}
              className="bg-white border border-slate-200 rounded-2xl overflow-hidden"
            >
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <h2 className="font-display text-lg font-bold text-slate-900 tracking-tight">
                  {group.label}
                </h2>
                <span className="text-xs font-semibold text-slate-500 tabular-nums">
                  {group.matches.length} / {PLAYOFF_FASE_CONFIG[group.fase].maxSlots}{' '}
                  {PLAYOFF_FASE_CONFIG[group.fase].maxSlots === 1 ? 'partido' : 'llaves'}
                </span>
              </div>
              <div className="divide-y divide-slate-100">{group.matches.map(renderMatchRow)}</div>
            </section>
          ))}
        </div>
      )}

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
            className="bg-white border border-slate-200 rounded-2xl max-w-2xl w-full p-6 space-y-5 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-2xl font-bold text-slate-950 tracking-tight">
                  Resultado del Partido
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {formatPartidoFaseLabel(resultModal.partido)} · {resultModal.partido.cancha}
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
                <option value="finalizado">
                  {isPlayoffFase(resultModal.partido.fase)
                    ? 'Finalizado (avanza el ganador)'
                    : 'Finalizado (2 pts ganador / 1 pt perdedor)'}
                </option>
                <option value="wo_local">W.O. Local — gana Local 20-0</option>
                <option value="wo_visitante">W.O. Visitante — gana Visitante 0-20</option>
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

                    {/* Optional Per-Player Points Section (Goleadores) */}
                    <div className="pt-3 border-t border-slate-100 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <label className="inline-flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={resultModal.useScorers}
                            onChange={(e) =>
                              setResultModal((p) =>
                                p ? { ...p, useScorers: e.target.checked } : null
                              )
                            }
                            className="w-4 h-4 rounded accent-orange-600"
                          />
                          <span className="text-xs font-semibold text-slate-700">
                            Cargar puntos por jugador — Goleadores (opcional)
                          </span>
                        </label>
                        {resultModal.loadingStats && (
                          <span className="text-[11px] text-slate-400">Cargando puntos...</span>
                        )}
                      </div>

                      {resultModal.useScorers && (() => {
                        const renderTeamPointsEditor = (
                          inscripcionId: string,
                          sourceRoster: PlantelJugador[],
                          sideLabel: string,
                          targetScoreStr: string
                        ) => {
                          const roster: PlantelJugador[] = sourceRoster
                            .filter((pl) => pl.habilitado)
                            .sort(
                              (a, b) =>
                                a.dorsal - b.dorsal ||
                                a.nombre_completo.localeCompare(b.nombre_completo, 'es')
                            );
                          const enteredSum = roster.reduce((acc, pl) => {
                            const raw = resultModal.playerPoints[pl.jugador_id]?.trim() ?? '';
                            if (raw === '') return acc;
                            const num = Number(raw);
                            return Number.isInteger(num) && num >= 0 ? acc + num : acc;
                          }, 0);
                          const targetScore = Number(targetScoreStr);
                          const hasTarget = targetScoreStr.trim() !== '' && Number.isFinite(targetScore);
                          const matchesTarget = hasTarget && enteredSum === targetScore;

                          return (
                            <div className="rounded-xl bg-slate-50 border border-slate-200 overflow-hidden">
                              <div className="px-3 py-2 border-b border-slate-200 bg-white flex items-center justify-between gap-2">
                                <span className="text-xs font-bold text-slate-900 truncate">
                                  {getTeamName(inscripcionId)} ({sideLabel})
                                </span>
                                <span
                                  className={`font-mono text-[11px] font-semibold tabular-nums whitespace-nowrap ${
                                    matchesTarget
                                      ? 'text-emerald-700'
                                      : enteredSum > 0 && hasTarget
                                        ? 'text-amber-700'
                                        : 'text-slate-500'
                                  }`}
                                >
                                  Suma: {enteredSum}
                                  {hasTarget ? ` / ${targetScore}` : ''} pts
                                </span>
                              </div>

                              {roster.length === 0 ? (
                                <div className="p-3 text-xs text-slate-500">
                                  Sin jugadores habilitados en el plantel.
                                </div>
                              ) : (
                                <ul className="divide-y divide-slate-200/70 max-h-56 overflow-y-auto">
                                  {roster.map((pl) => (
                                    <li
                                      key={pl.id}
                                      className="px-3 py-1.5 flex items-center justify-between gap-2"
                                    >
                                      <div className="flex items-center gap-1.5 min-w-0">
                                        <span className="font-mono text-[11px] font-bold text-slate-500 w-6 tabular-nums shrink-0">
                                          #{pl.dorsal}
                                        </span>
                                        <span className="text-xs font-medium text-slate-800 truncate">
                                          {pl.nombre_completo}
                                        </span>
                                        {pl.es_confederado && <ConfBadge />}
                                      </div>
                                      <input
                                        type="number"
                                        min={0}
                                        max={MAX_PLAYER_MATCH_POINTS}
                                        step={1}
                                        placeholder="—"
                                        aria-label={`Puntos de ${pl.nombre_completo}`}
                                        value={resultModal.playerPoints[pl.jugador_id] ?? ''}
                                        onChange={(e) => {
                                          const val = e.target.value;
                                          setResultModal((prev) =>
                                            prev
                                              ? {
                                                  ...prev,
                                                  playerPoints: {
                                                    ...prev.playerPoints,
                                                    [pl.jugador_id]: val,
                                                  },
                                                }
                                              : null
                                          );
                                        }}
                                        className="w-16 px-2 py-1 rounded-lg bg-white border border-slate-200 font-mono text-xs text-right tabular-nums focus:outline-none focus:ring-2 focus:ring-orange-600 shrink-0"
                                      />
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </div>
                          );
                        };

                        return (
                          <div className="space-y-2">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                              {renderTeamPointsEditor(
                                resultModal.partido.local_id,
                                resultModal.localRoster,
                                'Local',
                                resultModal.puntos_local
                              )}
                              {renderTeamPointsEditor(
                                resultModal.partido.visitante_id,
                                resultModal.visitanteRoster,
                                'Visit.',
                                resultModal.puntos_visitante
                              )}
                            </div>
                            <p className="text-[11px] text-slate-500">
                              Dejá vacío si no jugó o no querés registrar su planilla. Ingresá 0 si jugó sin anotar (cuenta como PJ).
                            </p>
                          </div>
                        );
                      })()}
                    </div>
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
          onClose={() => setSheetPartido(null)}
        />
      )}
    </div>
  );
};
