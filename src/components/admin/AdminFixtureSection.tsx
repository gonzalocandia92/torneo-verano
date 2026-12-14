import React, { useMemo, useState } from 'react';
import {
  Calculator,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  FileText,
  GitBranch,
  Info,
  Pencil,
  Plus,
  Trash2,
  Trophy,
  X,
} from 'lucide-react';
import type {
  EstadisticaPartido,
  LeaderStatKey,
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
import {
  LEADER_STAT_CONFIG,
  LEADER_STAT_KEYS,
  isValidPlayerStatLine,
  isValidPlayerStatValue,
} from '../../domain/scorers';
import { calculateStandings } from '../../domain/standings';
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
  disabledWrites?: boolean;
  onPatchSnapshot: (
    updater: (prev: PublicTournamentSnapshot) => PublicTournamentSnapshot
  ) => void;
}

type FixtureSectionMode = 'regular' | 'playoffs';

type PlayerStatDraft = Record<LeaderStatKey, string>;

const EMPTY_STAT_DRAFT: PlayerStatDraft = {
  puntos: '',
  rebotes: '',
  asistencias: '',
  robos: '',
  tapones: '',
  valoracion: '',
};

interface FixtureFormState {
  id: string;
  mode: FixtureSectionMode;
  zona_id: string;
  numero_fecha: number;
  copa_id: string;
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
  playerStats: Record<string, PlayerStatDraft>;
  localRoster: PlantelJugador[];
  visitanteRoster: PlantelJugador[];
}

export const AdminFixtureSection: React.FC<AdminFixtureSectionProps> = ({
  data,
  disabledWrites = false,
  onPatchSnapshot,
}) => {
  const [selectedTorneoId, setSelectedTorneoId] = useState<string>(data.torneos[0]?.id ?? '');
  const [selectedCategoriaId, setSelectedCategoriaId] = useState<string>('');
  const [sectionMode, setSectionMode] = useState<FixtureSectionMode>('regular');
  const [showQualifiersHelper, setShowQualifiersHelper] = useState(false);
  const [rosterCache, setRosterCache] = useState<Record<string, PlantelJugador[]>>({});

  const [showMatchForm, setShowMatchForm] = useState(false);
  const [matchForm, setMatchForm] = useState<FixtureFormState>({
    id: '',
    mode: 'regular',
    zona_id: '',
    numero_fecha: 1,
    copa_id: '',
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

  const activeTorneo = useMemo(
    () => data.torneos.find((t) => t.id === selectedTorneoId) ?? data.torneos[0] ?? null,
    [data.torneos, selectedTorneoId]
  );

  const activeTorneoId = activeTorneo?.id ?? '';

  const categorias = useMemo(
    () => data.categorias.filter((c) => c.torneo_id === activeTorneoId),
    [data.categorias, activeTorneoId]
  );

  const activeCategoria = useMemo(
    () => categorias.find((c) => c.id === selectedCategoriaId) ?? categorias[0] ?? null,
    [categorias, selectedCategoriaId]
  );

  const activeCategoriaId = activeCategoria?.id ?? '';

  const copasPlayoff = useMemo(
    () => activeCategoria?.copas_playoff ?? {},
    [activeCategoria]
  );

  const copaEntries = useMemo(() => Object.entries(copasPlayoff), [copasPlayoff]);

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

  const playoffGroupedByCopa = useMemo(() => {
    const displayOrder: PlayoffFase[] = ['octavos', 'cuartos', 'semis', 'final', 'tercer_puesto'];
    const knownKeys = copaEntries.map(([k]) => k);
    const extraKeys = Array.from(
      new Set(
        playoffPartidos
          .map((p) => p.copa_id ?? '')
          .filter((k) => !knownKeys.includes(k))
      )
    );
    const orderedKeys = [...knownKeys, ...extraKeys];

    return orderedKeys
      .map((copaKey) => {
        const matchesInCopa = playoffPartidos.filter((p) => (p.copa_id ?? '') === copaKey);
        if (matchesInCopa.length === 0) return null;
        const fases = displayOrder
          .map((fase) => {
            const matches = matchesInCopa.filter((p) => p.fase === fase);
            return matches.length > 0
              ? { fase, label: PLAYOFF_FASE_CONFIG[fase].label, matches }
              : null;
          })
          .filter((g): g is { fase: PlayoffFase; label: string; matches: Partido[] } => g !== null);

        return {
          copaId: copaKey,
          copaLabel: (copaKey && copasPlayoff[copaKey]) || (copaKey ? `Copa ${copaKey}` : 'Playoffs'),
          totalMatches: matchesInCopa.length,
          fases,
        };
      })
      .filter(
        (
          g
        ): g is {
          copaId: string;
          copaLabel: string;
          totalMatches: number;
          fases: Array<{ fase: PlayoffFase; label: string; matches: Partido[] }>;
        } => g !== null
      );
  }, [copaEntries, copasPlayoff, playoffPartidos]);

  const qualifiersByZone = useMemo(() => {
    if (!activeCategoriaId || !activeTorneo) return [];
    const scoring = {
      pts_victoria: activeTorneo.pts_victoria,
      pts_derrota: activeTorneo.pts_derrota,
      pts_wo: activeTorneo.pts_wo,
    };
    if (zonas.length === 0) {
      return [
        {
          id: 'general',
          nombre: 'Tabla General',
          rows: calculateStandings({
            inscripciones: data.inscripciones,
            equipos: data.equipos,
            partidos: data.partidos,
            scoring,
            categoriaId: activeCategoriaId,
          }),
        },
      ];
    }
    return zonas.map((z) => ({
      id: z.id,
      nombre: z.nombre,
      rows: calculateStandings({
        inscripciones: data.inscripciones,
        equipos: data.equipos,
        partidos: data.partidos,
        scoring,
        categoriaId: activeCategoriaId,
        zonaId: z.id,
      }),
    }));
  }, [activeCategoriaId, activeTorneo, zonas, data.inscripciones, data.equipos, data.partidos]);

  const getTeamName = (inscripcionId: string) => {
    const ins = inscripcionMap.get(inscripcionId);
    if (!ins) return 'Equipo';
    return equipoMap.get(ins.equipo_id)?.nombre ?? 'Equipo';
  };

  const getFirstAvailableSlot = (
    copaId: string,
    fase: PlayoffFase,
    excludeId?: string
  ): number => {
    const maxSlots = PLAYOFF_FASE_CONFIG[fase].maxSlots;
    for (let slot = 1; slot <= maxSlots; slot += 1) {
      if (!checkPlayoffSlotConflict(playoffPartidos, copaId, fase, slot, excludeId)) {
        return slot;
      }
    }
    return 1;
  };

  const openCreateMatch = () => {
    if (sectionMode === 'playoffs') {
      const defaultCopa = copaEntries[0]?.[0] ?? '';
      const defaultFase: PlayoffFase = 'semis';
      const freeSlot = defaultCopa ? getFirstAvailableSlot(defaultCopa, defaultFase) : 1;
      setMatchForm({
        id: '',
        mode: 'playoffs',
        zona_id: '',
        numero_fecha: PLAYOFF_FASE_CONFIG[defaultFase].roundOrder,
        copa_id: defaultCopa,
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
        copa_id: '',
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
      copa_id: p.copa_id ?? copaEntries[0]?.[0] ?? '',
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
    if (!showMatchForm || matchForm.mode !== 'playoffs' || !matchForm.copa_id) return null;
    return checkPlayoffSlotConflict(
      playoffPartidos,
      matchForm.copa_id,
      matchForm.playoff_fase,
      matchForm.orden_llave,
      matchForm.id || undefined
    );
  }, [showMatchForm, matchForm, playoffPartidos]);

  const handleSaveMatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCategoriaId || !activeTorneoId || disabledWrites) return;
    if (matchForm.mode === 'playoffs' && !matchForm.copa_id) {
      setFeedback({
        type: 'err',
        text: 'Seleccioná una copa de playoff (o creá una copa en Torneos, Categorías y Zonas).',
      });
      return;
    }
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

      const { partido: saved, replacedId } = await savePartido(
        {
          id: matchForm.id || undefined,
          categoria_id: activeCategoriaId,
          zona_id: isPO ? null : matchForm.zona_id || null,
          fase,
          copa_id: isPO ? matchForm.copa_id : null,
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
      onPatchSnapshot((prev) => {
        const filtered = replacedId
          ? prev.partidos.filter((m) => m.id !== replacedId)
          : prev.partidos;
        const exists = filtered.some((m) => m.id === saved.id);
        return {
          ...prev,
          partidos: exists
            ? filtered.map((m) => (m.id === saved.id ? saved : m))
            : [...filtered, saved],
        };
      });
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
      playerStats: {},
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
        const statsMap: Record<string, PlayerStatDraft> = {};
        for (const s of stats) {
          statsMap[s.jugador_id] = {
            puntos: String(s.puntos),
            rebotes: String(s.rebotes ?? 0),
            asistencias: String(s.asistencias ?? 0),
            robos: String(s.robos ?? 0),
            tapones: String(s.tapones ?? 0),
            valoracion: String(s.valoracion ?? 0),
          };
        }
        setResultModal((prev) => {
          if (!prev || prev.partido.id !== p.id) return prev;
          return {
            ...prev,
            loadingStats: false,
            existingStats: stats,
            playerStats: statsMap,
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

    // Validate optional 6-column per-player stats if enabled on a finalizado match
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

      for (const [jugadorId, draft] of Object.entries(resultModal.playerStats)) {
        const hasAnyValue = LEADER_STAT_KEYS.some((k) => (draft[k] ?? '').trim() !== '');
        if (!hasAnyValue) continue;
        const meta = rosterByJugador.get(jugadorId);
        if (!meta) continue;

        const parsedValues = {} as Record<LeaderStatKey, number>;
        for (const key of LEADER_STAT_KEYS) {
          const raw = (draft[key] ?? '').trim();
          const num = raw === '' ? 0 : Number(raw);
          if (!isValidPlayerStatValue(key, num)) {
            const cfg = LEADER_STAT_CONFIG[key];
            setResultError(
              `${cfg.label} inválidos para ${meta.nombre}: ingresá un entero entre ${cfg.min} y ${cfg.max}.`
            );
            return;
          }
          parsedValues[key] = num;
        }

        if (!isValidPlayerStatLine(parsedValues)) {
          setResultError(`Estadísticas inválidas para ${meta.nombre}.`);
          return;
        }

        scorerEntries.push({
          jugador_id: jugadorId,
          nombre_completo: meta.nombre,
          dorsal: meta.dorsal,
          equipo_id: meta.equipo_id,
          ...parsedValues,
        });
      }
    }

    if (!activeTorneoId || disabledWrites) return;
    setSaving(true);
    try {
      const { partido: saved } = await savePartido(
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

      onPatchSnapshot((prev) => ({
        ...prev,
        partidos: prev.partidos.map((m) => (m.id === saved.id ? saved : m)),
      }));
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
    if (!activeTorneoId || !activeCategoriaId || disabledWrites) return;
    setSaving(true);
    try {
      await deletePartido(id, activeCategoriaId, activeTorneoId);
      onPatchSnapshot((prev) => ({
        ...prev,
        partidos: prev.partidos.filter((m) => m.id !== id),
      }));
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
            <span className="font-bold text-slate-800">
              {formatPartidoFaseLabel(p, copasPlayoff)}
            </span>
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
          disabled={inscripciones.length < 2 || disabledWrites}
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
            <div className="flex flex-wrap items-center gap-3">
              <div className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                <Info className="w-3.5 h-3.5 text-orange-600 shrink-0" />
                <span>Los cruces de Playoffs no modifican la tabla de Fase Regular.</span>
              </div>
              <button
                type="button"
                onClick={() => setShowQualifiersHelper((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold hover:bg-amber-100 transition-colors"
              >
                <Trophy className="w-3.5 h-3.5 text-amber-600" />
                Ayuda de clasificados
                {showQualifiersHelper ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          )}
        </div>

        {/* Collapsible Read-Only Qualifiers Helper (0 extra Firestore reads) */}
        {sectionMode === 'playoffs' && showQualifiersHelper && (
          <div className="pt-3 border-t border-slate-100 space-y-3">
            <p className="text-xs text-slate-600">
              Posiciones actuales de Fase Regular (solo lectura).{' '}
              <strong className="text-slate-800">
                Sugerencia: 1° y 2° de cada zona → Copa de Oro; 3° y 4° → Copa de Plata.
              </strong>
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {qualifiersByZone.map((zGroup) => (
                <div
                  key={zGroup.id}
                  className="rounded-xl bg-slate-50 border border-slate-200 overflow-hidden"
                >
                  <div className="px-3 py-2 bg-white border-b border-slate-200 text-xs font-bold text-slate-800">
                    {zGroup.nombre}
                  </div>
                  {zGroup.rows.length === 0 ? (
                    <div className="p-3 text-xs text-slate-500">Sin equipos inscriptos.</div>
                  ) : (
                    <ol className="divide-y divide-slate-200/70">
                      {zGroup.rows.map((row) => (
                        <li
                          key={row.inscripcion_id}
                          className="px-3 py-1.5 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`font-mono font-bold tabular-nums w-5 ${
                                row.posicion <= 2
                                  ? 'text-amber-700'
                                  : row.posicion <= 4
                                    ? 'text-slate-700'
                                    : 'text-slate-400'
                              }`}
                            >
                              {row.posicion}°
                            </span>
                            <span className="font-semibold text-slate-900 truncate">
                              {row.equipo_nombre}
                            </span>
                          </div>
                          <span className="font-mono text-[11px] text-slate-600 tabular-nums shrink-0">
                            {row.pts} pts · DIF {row.dif > 0 ? `+${row.dif}` : row.dif}
                          </span>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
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
                  <label htmlFor="m-copa" className="block text-xs font-semibold text-slate-700 mb-1">
                    Copa de Playoff *
                  </label>
                  <select
                    id="m-copa"
                    required
                    disabled={Boolean(matchForm.id) || copaEntries.length === 0}
                    value={matchForm.copa_id}
                    onChange={(e) => {
                      const nextCopa = e.target.value;
                      const freeSlot = nextCopa
                        ? getFirstAvailableSlot(
                            nextCopa,
                            matchForm.playoff_fase,
                            matchForm.id || undefined
                          )
                        : 1;
                      setMatchForm((p) => ({
                        ...p,
                        copa_id: nextCopa,
                        orden_llave: freeSlot,
                      }));
                    }}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white font-semibold disabled:bg-slate-100"
                  >
                    {copaEntries.length === 0 ? (
                      <option value="">Sin copas configuradas</option>
                    ) : (
                      copaEntries.map(([cId, cName]) => (
                        <option key={cId} value={cId}>
                          {cName}
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div>
                  <label htmlFor="m-fase" className="block text-xs font-semibold text-slate-700 mb-1">
                    Instancia de Playoff *
                  </label>
                  <select
                    id="m-fase"
                    value={matchForm.playoff_fase}
                    onChange={(e) => {
                      const nextFase = e.target.value as PlayoffFase;
                      const freeSlot = matchForm.copa_id
                        ? getFirstAvailableSlot(
                            matchForm.copa_id,
                            nextFase,
                            matchForm.id || undefined
                          )
                        : 1;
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
                      const occupied = matchForm.copa_id
                        ? checkPlayoffSlotConflict(
                            playoffPartidos,
                            matchForm.copa_id,
                            matchForm.playoff_fase,
                            slot,
                            matchForm.id || undefined
                          )
                        : null;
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

          {matchForm.mode === 'playoffs' && copaEntries.length === 0 && (
            <div
              role="alert"
              className="px-3.5 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-900"
            >
              Esta categoría no tiene copas de playoff configuradas. Editá la categoría en{' '}
              <strong>Torneos y Zonas</strong> para agregar al menos una copa (ej. Copa de Oro).
            </div>
          )}

          {currentSlotConflict && (
            <div
              role="alert"
              className="px-3.5 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-900"
            >
              Esa llave ya está ocupada por {getTeamName(currentSlotConflict.local_id)} vs{' '}
              {getTeamName(currentSlotConflict.visitante_id)}. Cada copa y fase admite un único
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
              disabled={
                saving ||
                disabledWrites ||
                Boolean(currentSlotConflict) ||
                (matchForm.mode === 'playoffs' && !matchForm.copa_id)
              }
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
      ) : playoffGroupedByCopa.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-2">
          <GitBranch className="w-8 h-8 text-slate-300 mx-auto" />
          <h2 className="text-lg font-bold text-slate-900">Todavía no hay cruces de Playoffs</h2>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            {inscripciones.length < 2
              ? 'Necesitás al menos 2 equipos aprobados en la categoría para armar llaves eliminatorias.'
              : 'Usá el botón "Nuevo Cruce de Playoff" para programar Octavos, Cuartos, Semifinales, 3er Puesto o Final por Copa.'}
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {playoffGroupedByCopa.map((copaGroup) => (
            <div key={copaGroup.copaId || 'default'} className="space-y-3">
              <div className="flex items-center justify-between px-1">
                <h2 className="font-display text-xl font-bold text-slate-950 tracking-tight flex items-center gap-2">
                  <Trophy
                    className={`w-5 h-5 ${
                      copaGroup.copaId === 'oro' ? 'text-amber-500' : 'text-slate-500'
                    }`}
                  />
                  {copaGroup.copaLabel}
                </h2>
                <span className="text-xs font-semibold text-slate-500 tabular-nums">
                  {copaGroup.totalMatches}{' '}
                  {copaGroup.totalMatches === 1 ? 'cruce' : 'cruces'}
                </span>
              </div>

              <div className="space-y-3">
                {copaGroup.fases.map((group) => (
                  <section
                    key={`${copaGroup.copaId}:${group.fase}`}
                    className="bg-white border border-slate-200 rounded-2xl overflow-hidden"
                  >
                    <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                      <h3 className="font-display text-base font-bold text-slate-900 tracking-tight">
                        {group.label}
                      </h3>
                      <span className="text-xs font-semibold text-slate-500 tabular-nums">
                        {group.matches.length} / {PLAYOFF_FASE_CONFIG[group.fase].maxSlots}{' '}
                        {PLAYOFF_FASE_CONFIG[group.fase].maxSlots === 1 ? 'partido' : 'llaves'}
                      </span>
                    </div>
                    <div className="divide-y divide-slate-100">
                      {group.matches.map(renderMatchRow)}
                    </div>
                  </section>
                ))}
              </div>
            </div>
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
            className="bg-white border border-slate-200 rounded-2xl max-w-4xl w-full p-6 space-y-5 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-2xl font-bold text-slate-950 tracking-tight">
                  Resultado del Partido
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {formatPartidoFaseLabel(resultModal.partido, copasPlayoff)} ·{' '}
                  {resultModal.partido.cancha}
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

                    {/* Optional Per-Player 6-Stat Boxscore Section (Líderes) */}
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
                            Cargar estadísticas por jugador — PTS, REB, AST, ROB, TAP, VAL (opcional)
                          </span>
                        </label>
                        {resultModal.loadingStats && (
                          <span className="text-[11px] text-slate-400">Cargando estadísticas...</span>
                        )}
                      </div>

                      {resultModal.useScorers && (() => {
                        const renderTeamStatsEditor = (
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
                            const raw = resultModal.playerStats[pl.jugador_id]?.puntos?.trim() ?? '';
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
                                  Suma PTS: {enteredSum}
                                  {hasTarget ? ` / ${targetScore}` : ''}
                                </span>
                              </div>

                              {roster.length === 0 ? (
                                <div className="p-3 text-xs text-slate-500">
                                  Sin jugadores habilitados en el plantel.
                                </div>
                              ) : (
                                <div className="overflow-x-auto max-h-64 overflow-y-auto">
                                  <table className="w-full text-left border-collapse text-xs">
                                    <thead className="sticky top-0 bg-slate-100 border-b border-slate-200 text-[10px] font-bold text-slate-600 uppercase">
                                      <tr>
                                        <th className="py-1.5 pl-3 pr-1.5 w-10">#</th>
                                        <th className="py-1.5 px-1.5 min-w-[140px]">Jugador</th>
                                        {LEADER_STAT_KEYS.map((key) => (
                                          <th
                                            key={key}
                                            className="py-1.5 px-1 text-center w-14"
                                            title={LEADER_STAT_CONFIG[key].label}
                                          >
                                            {LEADER_STAT_CONFIG[key].shortLabel}
                                          </th>
                                        ))}
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-200/70">
                                      {roster.map((pl) => {
                                        const draft =
                                          resultModal.playerStats[pl.jugador_id] ?? EMPTY_STAT_DRAFT;
                                        return (
                                          <tr key={pl.id} className="hover:bg-white/80">
                                            <td className="py-1.5 pl-3 pr-1.5 font-mono text-[11px] font-bold text-slate-500 tabular-nums">
                                              #{pl.dorsal}
                                            </td>
                                            <td className="py-1.5 px-1.5">
                                              <div className="flex items-center gap-1.5 min-w-0">
                                                <span className="font-medium text-slate-800 truncate max-w-[160px]">
                                                  {pl.nombre_completo}
                                                </span>
                                                {pl.es_confederado && <ConfBadge />}
                                              </div>
                                            </td>
                                            {LEADER_STAT_KEYS.map((key) => {
                                              const cfg = LEADER_STAT_CONFIG[key];
                                              return (
                                                <td key={key} className="py-1 px-1">
                                                  <input
                                                    type="number"
                                                    min={cfg.min}
                                                    max={cfg.max}
                                                    step={1}
                                                    placeholder="—"
                                                    aria-label={`${cfg.label} de ${pl.nombre_completo}`}
                                                    value={draft[key]}
                                                    onChange={(e) => {
                                                      const val = e.target.value;
                                                      setResultModal((prev) => {
                                                        if (!prev) return null;
                                                        const prevDraft =
                                                          prev.playerStats[pl.jugador_id] ??
                                                          EMPTY_STAT_DRAFT;
                                                        return {
                                                          ...prev,
                                                          playerStats: {
                                                            ...prev.playerStats,
                                                            [pl.jugador_id]: {
                                                              ...prevDraft,
                                                              [key]: val,
                                                            },
                                                          },
                                                        };
                                                      });
                                                    }}
                                                    className="w-12 px-1.5 py-1 rounded-lg bg-white border border-slate-200 font-mono text-xs text-right tabular-nums focus:outline-none focus:ring-2 focus:ring-orange-600"
                                                  />
                                                </td>
                                              );
                                            })}
                                          </tr>
                                        );
                                      })}
                                    </tbody>
                                  </table>
                                </div>
                              )}
                            </div>
                          );
                        };

                        return (
                          <div className="space-y-3">
                            {renderTeamStatsEditor(
                              resultModal.partido.local_id,
                              resultModal.localRoster,
                              'Local',
                              resultModal.puntos_local
                            )}
                            {renderTeamStatsEditor(
                              resultModal.partido.visitante_id,
                              resultModal.visitanteRoster,
                              'Visit.',
                              resultModal.puntos_visitante
                            )}
                            <p className="text-[11px] text-slate-500">
                              Dejá toda la fila vacía si el jugador no participó. Si completás al menos una columna, las celdas vacías se guardan como 0 (cuenta como PJ). VAL admite negativos (-50 a 200).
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
                disabled={saving || disabledWrites}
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
