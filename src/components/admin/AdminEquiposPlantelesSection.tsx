import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Check, Pencil, Plus, Search, Trash2, UserPlus, X } from 'lucide-react';
import type {
  InscripcionEquipo,
  InscripcionEstado,
  PlantelJugador,
  PlantelJugadorPrivado,
  PublicTournamentSnapshot,
} from '../../domain/types';
import {
  deriveJugadorIdFromDni,
  isValidDni,
  normalizeDni,
} from '../../domain/validation';
import {
  addOrUpdatePlantelJugador,
  checkSinglePlantelConflict,
  deleteEquipo,
  deleteInscripcionEquipo,
  fetchPlantelesByInscripcion,
  fetchPlantelesPrivadoByInscripcion,
  findJugadorByDni,
  removePlantelJugador,
  saveEquipo,
  saveInscripcionEquipo,
} from '../../services/tournamentService';
import { TeamAvatar } from '../shared/TeamAvatar';
import { ConfBadge } from '../shared/Badges';

interface AdminEquiposPlantelesSectionProps {
  data: PublicTournamentSnapshot;
  disabledWrites?: boolean;
  onPatchSnapshot: (
    updater: (prev: PublicTournamentSnapshot) => PublicTournamentSnapshot
  ) => void;
}

const EMPTY_EQUIPO = {
  id: '',
  nombre: '',
  nombre_corto: '',
  color_primario: '#1D4ED8',
  escudo_url: '',
  descripcion: '',
};

const EMPTY_ROSTER_FORM = {
  dni: '',
  nombre: '',
  apellido: '',
  fecha_nacimiento: '1998-01-01',
  telefono: '',
  dorsal: 4,
  es_confederado: false,
  habilitado: true,
  isEdit: false,
};

export const AdminEquiposPlantelesSection: React.FC<AdminEquiposPlantelesSectionProps> = ({
  data,
  disabledWrites = false,
  onPatchSnapshot,
}) => {
  const [subTab, setSubTab] = useState<'planteles' | 'equipos_globales'>('planteles');

  // Team global CRUD state
  const [equipoForm, setEquipoForm] = useState(EMPTY_EQUIPO);
  const [showEquipoForm, setShowEquipoForm] = useState(false);

  // Enrollment & Roster context
  const [selectedTorneoId, setSelectedTorneoId] = useState<string>(data.torneos[0]?.id ?? '');
  const [selectedCategoriaId, setSelectedCategoriaId] = useState<string>('');
  const [selectedInscripcionId, setSelectedInscripcionId] = useState<string>('');

  // On-demand roster & private mirror cache (keyed by inscripcion_equipo_id)
  const [rosterCache, setRosterCache] = useState<Record<string, PlantelJugador[]>>({});
  const [privadoCache, setPrivadoCache] = useState<Record<string, PlantelJugadorPrivado[]>>({});
  const [loadingRoster, setLoadingRoster] = useState(false);

  // Enroll new team form
  const [enrollEquipoId, setEnrollEquipoId] = useState<string>('');
  const [enrollZonaId, setEnrollZonaId] = useState<string>('');
  const [enrollEstado, setEnrollEstado] = useState<InscripcionEstado>('aprobado');

  // Roster DNI search & add form
  const [rosterForm, setRosterForm] = useState(EMPTY_ROSTER_FORM);
  const [confirmQuotaOverride, setConfirmQuotaOverride] = useState(false);
  const [dniLookupStatus, setDniLookupStatus] = useState<
    'idle' | 'found' | 'not_found' | 'conflict'
  >('idle');
  const [dniLookupMessage, setDniLookupMessage] = useState<string>('');
  const [searchingDni, setSearchingDni] = useState(false);

  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const equipoMap = useMemo(() => new Map(data.equipos.map((e) => [e.id, e])), [data.equipos]);

  const activeTorneo = useMemo(
    () => data.torneos.find((t) => t.id === selectedTorneoId) ?? data.torneos[0] ?? null,
    [data.torneos, selectedTorneoId]
  );

  const activeTorneoId = activeTorneo?.id ?? '';
  const maxJugadoresPlantel =
    activeTorneo?.max_jugadores_plantel !== null &&
    activeTorneo?.max_jugadores_plantel !== undefined &&
    activeTorneo.max_jugadores_plantel > 0
      ? activeTorneo.max_jugadores_plantel
      : null;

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
    () => data.inscripciones.filter((i) => i.categoria_id === activeCategoriaId),
    [data.inscripciones, activeCategoriaId]
  );

  const activeInscripcionId =
    inscripciones.find((i) => i.id === selectedInscripcionId)?.id ?? inscripciones[0]?.id ?? '';

  const loadRosterForInscripcion = useCallback(async (inscripcionId: string) => {
    if (!inscripcionId) return;
    setLoadingRoster(true);
    try {
      const [publicRows, privateRows] = await Promise.all([
        fetchPlantelesByInscripcion(inscripcionId),
        fetchPlantelesPrivadoByInscripcion(inscripcionId),
      ]);
      setRosterCache((prev) => ({ ...prev, [inscripcionId]: publicRows }));
      setPrivadoCache((prev) => ({ ...prev, [inscripcionId]: privateRows }));
    } catch (err) {
      console.error('Error al cargar plantel del equipo:', err);
      setFeedback({
        type: 'err',
        text: 'No se pudo cargar el plantel del equipo seleccionado.',
      });
    } finally {
      setLoadingRoster(false);
    }
  }, []);

  // Lazily fetch ONLY the currently selected team's roster (0 reads for unselected teams)
  useEffect(() => {
    if (subTab !== 'planteles' || !activeInscripcionId) return;
    if (rosterCache[activeInscripcionId] !== undefined) return;
    void loadRosterForInscripcion(activeInscripcionId);
  }, [subTab, activeInscripcionId, rosterCache, loadRosterForInscripcion]);

  const activeRoster = useMemo(
    () =>
      [...(rosterCache[activeInscripcionId] ?? [])].sort(
        (a, b) => a.dorsal - b.dorsal || a.nombre_completo.localeCompare(b.nombre_completo, 'es')
      ),
    [rosterCache, activeInscripcionId]
  );

  const privadoByPlantelId = useMemo(
    () => new Map((privadoCache[activeInscripcionId] ?? []).map((p) => [p.id, p])),
    [privadoCache, activeInscripcionId]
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

  const activeConfCount = useMemo(
    () => activeRoster.filter((p) => p.es_confederado).length,
    [activeRoster]
  );

  const availableEquiposToEnroll = useMemo(() => {
    const enrolledIds = new Set(inscripciones.map((i) => i.equipo_id));
    return data.equipos
      .filter((e) => !enrolledIds.has(e.id))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  }, [data.equipos, inscripciones]);

  const notify = (type: 'ok' | 'err', text: string) => setFeedback({ type, text });

  // Global Equipo CRUD (A.3.3 in-place state patch + A.3.4 field-level diff)
  const handleSaveEquipo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (disabledWrites) return;
    setSaving(true);
    setFeedback(null);
    try {
      const previousEquipo = equipoForm.id ? equipoMap.get(equipoForm.id) : undefined;
      const saved = await saveEquipo(
        {
          id: equipoForm.id || undefined,
          nombre: equipoForm.nombre,
          nombre_corto: equipoForm.nombre_corto,
          color_primario: equipoForm.color_primario,
          escudo_url: equipoForm.escudo_url || null,
          descripcion: equipoForm.descripcion.trim() || null,
        },
        previousEquipo
      );
      onPatchSnapshot((prev) => {
        const exists = prev.equipos.some((eq) => eq.id === saved.id);
        return {
          ...prev,
          equipos: exists
            ? prev.equipos.map((eq) => (eq.id === saved.id ? saved : eq))
            : [...prev.equipos, saved],
        };
      });
      setEquipoForm(EMPTY_EQUIPO);
      setShowEquipoForm(false);
      notify('ok', equipoForm.id ? 'Equipo actualizado.' : 'Equipo agregado al padrón global.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Error al guardar equipo.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteEquipo = async (id: string) => {
    if (disabledWrites) return;
    const insCount = data.inscripciones.filter((i) => i.equipo_id === id).length;
    if (insCount > 0) {
      setConfirmDeleteKey(null);
      notify(
        'err',
        `No podés eliminar el equipo porque está inscripto en ${insCount} ${insCount === 1 ? 'categoría' : 'categorías'}. Quitalo de esas categorías primero.`
      );
      return;
    }
    setSaving(true);
    try {
      await deleteEquipo(id);
      onPatchSnapshot((prev) => ({
        ...prev,
        equipos: prev.equipos.filter((eq) => eq.id !== id),
      }));
      setConfirmDeleteKey(null);
      notify('ok', 'Equipo eliminado del padrón global.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Error al eliminar equipo.');
    } finally {
      setSaving(false);
    }
  };

  // Enroll team into category
  const handleEnrollTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCategoriaId || !activeTorneoId || !enrollEquipoId || disabledWrites) return;
    setSaving(true);
    setFeedback(null);
    try {
      const saved = await saveInscripcionEquipo(
        {
          categoria_id: activeCategoriaId,
          zona_id: enrollZonaId || zonas[0]?.id || null,
          equipo_id: enrollEquipoId,
          estado: enrollEstado,
        },
        activeTorneoId
      );
      onPatchSnapshot((prev) => {
        const exists = prev.inscripciones.some((i) => i.id === saved.id);
        return {
          ...prev,
          inscripciones: exists
            ? prev.inscripciones.map((i) => (i.id === saved.id ? saved : i))
            : [...prev.inscripciones, saved],
        };
      });
      setSelectedInscripcionId(saved.id);
      setEnrollEquipoId('');
      notify('ok', 'Equipo inscripto en la categoría.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Error al inscribir equipo.');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateInscripcion = async (
    ins: InscripcionEquipo,
    patch: { zona_id?: string | null; estado?: InscripcionEstado }
  ) => {
    if (!activeTorneoId || disabledWrites) return;
    setSaving(true);
    setFeedback(null);
    try {
      const saved = await saveInscripcionEquipo(
        {
          categoria_id: ins.categoria_id,
          equipo_id: ins.equipo_id,
          zona_id: patch.zona_id !== undefined ? patch.zona_id : ins.zona_id,
          estado: patch.estado ?? ins.estado,
          monto_inscripcion_pactado: ins.monto_inscripcion_pactado,
          isUpdate: true,
        },
        activeTorneoId
      );
      onPatchSnapshot((prev) => ({
        ...prev,
        inscripciones: prev.inscripciones.map((i) => (i.id === saved.id ? saved : i)),
      }));
      notify('ok', 'Inscripción actualizada.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Error al actualizar inscripción.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteInscripcion = async (id: string) => {
    if (!activeTorneoId || disabledWrites) return;
    const partCount = data.partidos.filter(
      (p) => p.local_id === id || p.visitante_id === id
    ).length;
    if (partCount > 0) {
      setConfirmDeleteKey(null);
      notify(
        'err',
        `No podés eliminar la inscripción porque el equipo tiene ${partCount} ${partCount === 1 ? 'partido' : 'partidos'} programados o jugados.`
      );
      return;
    }
    setSaving(true);
    try {
      await deleteInscripcionEquipo(id, activeTorneoId);
      onPatchSnapshot((prev) => ({
        ...prev,
        inscripciones: prev.inscripciones.filter((i) => i.id !== id),
      }));
      setConfirmDeleteKey(null);
      notify('ok', 'Inscripción eliminada.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Error al eliminar inscripción.');
    } finally {
      setSaving(false);
    }
  };

  // DNI Search using 2 targeted point reads (planteles_jugadores conflict doc + jugadores/{id})
  const handleSearchDni = async () => {
    const cleanDni = normalizeDni(rosterForm.dni);
    if (!isValidDni(cleanDni)) {
      setDniLookupStatus('idle');
      setDniLookupMessage('Ingresá un DNI válido de 6 a 12 dígitos (solo números).');
      return;
    }

    setSearchingDni(true);
    setDniLookupMessage('');
    try {
      const jugadorId = await deriveJugadorIdFromDni(cleanDni);
      const [conflict, found] = await Promise.all([
        activeCategoriaId
          ? checkSinglePlantelConflict(activeCategoriaId, jugadorId)
          : Promise.resolve(null),
        findJugadorByDni(cleanDni),
      ]);

      if (conflict && conflict.inscripcion_equipo_id !== activeInscripcionId) {
        const conflictIns = data.inscripciones.find((i) => i.id === conflict.inscripcion_equipo_id);
        const conflictTeam = conflictIns ? equipoMap.get(conflictIns.equipo_id) : undefined;
        setDniLookupStatus('conflict');
        setDniLookupMessage(
          `Conflicto: el DNI ${cleanDni} (${conflict.nombre_completo}) ya juega para ${conflictTeam?.nombre ?? 'otro equipo'} en esta categoría.`
        );
        return;
      }

      if (found) {
        setRosterForm((prev) => ({
          ...prev,
          dni: cleanDni,
          nombre: found.nombre,
          apellido: found.apellido,
          fecha_nacimiento: found.fecha_nacimiento,
          telefono: found.telefono ?? '',
        }));
        setDniLookupStatus('found');
        setDniLookupMessage(
          `Jugador encontrado en el padrón global (${found.nombre} ${found.apellido}). Se reutilizará sin duplicar.`
        );
      } else {
        setRosterForm((prev) => ({
          ...prev,
          dni: cleanDni,
          nombre: '',
          apellido: '',
          telefono: '',
        }));
        setDniLookupStatus('not_found');
        setDniLookupMessage(
          'DNI no registrado aún. Completá los datos para crear el jugador en el padrón global y sumarlo al plantel.'
        );
      }
    } catch (err) {
      setDniLookupStatus('idle');
      setDniLookupMessage(err instanceof Error ? err.message : 'Error al buscar DNI.');
    } finally {
      setSearchingDni(false);
    }
  };

  const handleSavePlantelJugador = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCategoriaId || !activeInscripcionId) return;
    const activeIns = inscripciones.find((i) => i.id === activeInscripcionId);
    if (!activeIns) return;
    setSaving(true);
    setFeedback(null);
    try {
      await addOrUpdatePlantelJugador({
        categoria_id: activeCategoriaId,
        inscripcion_equipo_id: activeInscripcionId,
        equipo_id: activeIns.equipo_id,
        jugador: {
          dni: rosterForm.dni,
          nombre: rosterForm.nombre,
          apellido: rosterForm.apellido,
          fecha_nacimiento: rosterForm.fecha_nacimiento,
          telefono: rosterForm.telefono || null,
        },
        dorsal: Number(rosterForm.dorsal),
        es_confederado: rosterForm.es_confederado,
        habilitado: rosterForm.habilitado,
        isEdit: rosterForm.isEdit,
        equipoNombreByInscripcion,
      });
      await loadRosterForInscripcion(activeInscripcionId);
      setRosterForm(EMPTY_ROSTER_FORM);
      setConfirmQuotaOverride(false);
      setDniLookupStatus('idle');
      setDniLookupMessage('');
      notify(
        'ok',
        rosterForm.isEdit ? 'Jugador actualizado en el plantel.' : 'Jugador agregado al plantel.'
      );
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'No se pudo guardar el jugador.');
    } finally {
      setSaving(false);
    }
  };

  const startEditPlantelJugador = (p: PlantelJugador) => {
    const priv = privadoByPlantelId.get(p.id);
    const parts = p.nombre_completo.trim().split(/\s+/);
    const fallbackNombre = parts[0] ?? '';
    const fallbackApellido = parts.slice(1).join(' ');
    setRosterForm({
      dni: priv?.dni ?? '',
      nombre: priv?.nombre ?? fallbackNombre,
      apellido: priv?.apellido ?? fallbackApellido,
      fecha_nacimiento: priv?.fecha_nacimiento ?? '1998-01-01',
      telefono: priv?.telefono ?? '',
      dorsal: p.dorsal,
      es_confederado: p.es_confederado,
      habilitado: p.habilitado,
      isEdit: true,
    });
    setDniLookupStatus('found');
    setDniLookupMessage('Editando inscripción de jugador en este plantel.');
  };

  const handleRemovePlantelJugador = async (plantelId: string) => {
    setSaving(true);
    try {
      await removePlantelJugador(plantelId);
      if (activeInscripcionId) {
        await loadRosterForInscripcion(activeInscripcionId);
      }
      setConfirmDeleteKey(null);
      notify('ok', 'Jugador quitado del plantel (permanece en el padrón global).');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Error al quitar jugador.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold text-slate-950 tracking-tight">
            Equipos y Planteles
          </h1>
          <p className="text-sm text-slate-500">
            Padrón global de clubes, inscripciones por categoría y jugadores por DNI con marca CONF.
          </p>
        </div>

        <div className="inline-flex p-1 bg-slate-200/70 rounded-xl self-start">
          <button
            type="button"
            onClick={() => setSubTab('planteles')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors min-h-[38px] whitespace-nowrap ${
              subTab === 'planteles'
                ? 'bg-white text-slate-950 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Inscripciones y Planteles
          </button>
          <button
            type="button"
            onClick={() => setSubTab('equipos_globales')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors min-h-[38px] whitespace-nowrap ${
              subTab === 'equipos_globales'
                ? 'bg-white text-slate-950 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Padrón Global ({data.equipos.length})
          </button>
        </div>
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

      {subTab === 'equipos_globales' ? (
        <div className="space-y-5">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                setEquipoForm(EMPTY_EQUIPO);
                setShowEquipoForm(true);
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 min-h-[44px]"
            >
              <Plus className="w-4 h-4" />
              Nuevo Equipo Global
            </button>
          </div>

          {showEquipoForm && (
            <form
              onSubmit={handleSaveEquipo}
              className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h2 className="text-xl font-bold text-slate-900">
                  {equipoForm.id ? 'Editar Equipo' : 'Crear Equipo en Padrón Global'}
                </h2>
                <button
                  type="button"
                  onClick={() => setShowEquipoForm(false)}
                  aria-label="Cerrar formulario de equipo"
                  className="p-2 text-slate-400 hover:text-slate-800 rounded-lg"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label htmlFor="eq-nombre" className="block text-xs font-semibold text-slate-700 mb-1">
                    Nombre completo *
                  </label>
                  <input
                    id="eq-nombre"
                    type="text"
                    required
                    maxLength={100}
                    value={equipoForm.nombre}
                    onChange={(e) => setEquipoForm((p) => ({ ...p, nombre: e.target.value }))}
                    placeholder="Club Regatas"
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-600"
                  />
                </div>
                <div>
                  <label htmlFor="eq-corto" className="block text-xs font-semibold text-slate-700 mb-1">
                    Nombre corto (máx. 10) *
                  </label>
                  <input
                    id="eq-corto"
                    type="text"
                    required
                    maxLength={10}
                    value={equipoForm.nombre_corto}
                    onChange={(e) =>
                      setEquipoForm((p) => ({ ...p, nombre_corto: e.target.value.toUpperCase() }))
                    }
                    placeholder="REG"
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 font-mono text-sm uppercase focus:outline-none focus:ring-2 focus:ring-orange-600"
                  />
                </div>
                <div>
                  <label htmlFor="eq-color" className="block text-xs font-semibold text-slate-700 mb-1">
                    Color primario *
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="eq-color"
                      type="color"
                      value={equipoForm.color_primario}
                      onChange={(e) =>
                        setEquipoForm((p) => ({ ...p, color_primario: e.target.value }))
                      }
                      className="w-12 h-11 rounded-xl border border-slate-200 p-1 bg-white cursor-pointer"
                    />
                    <input
                      type="text"
                      value={equipoForm.color_primario}
                      onChange={(e) =>
                        setEquipoForm((p) => ({ ...p, color_primario: e.target.value }))
                      }
                      aria-label="Código hexadecimal de color"
                      className="flex-1 min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 font-mono text-sm"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="eq-escudo" className="block text-xs font-semibold text-slate-700 mb-1">
                    URL Escudo (opcional)
                  </label>
                  <input
                    id="eq-escudo"
                    type="url"
                    maxLength={500}
                    value={equipoForm.escudo_url}
                    onChange={(e) => setEquipoForm((p) => ({ ...p, escudo_url: e.target.value }))}
                    placeholder="https://..."
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-600"
                  />
                </div>
                <div className="sm:col-span-2 lg:col-span-4">
                  <div className="flex items-center justify-between mb-1">
                    <label htmlFor="eq-descripcion" className="block text-xs font-semibold text-slate-700">
                      Descripción / reseña del equipo (opcional)
                    </label>
                    <span className="text-[11px] text-slate-400 tabular-nums">
                      {equipoForm.descripcion.length} / 300
                    </span>
                  </div>
                  <textarea
                    id="eq-descripcion"
                    rows={2}
                    maxLength={300}
                    value={equipoForm.descripcion}
                    onChange={(e) => setEquipoForm((p) => ({ ...p, descripcion: e.target.value }))}
                    placeholder="Ej: Fundado en 1920 · Campeón de Verano 2026"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-600 resize-none"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowEquipoForm(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-600 min-h-[44px]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving || disabledWrites}
                  className="px-5 py-2 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-50 min-h-[44px]"
                >
                  {saving ? 'Guardando...' : 'Guardar Equipo'}
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {data.equipos.map((eq) => {
              const delKey = `eq:${eq.id}`;
              return (
                <div
                  key={eq.id}
                  className="bg-white border border-slate-200 rounded-2xl p-4 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <TeamAvatar
                      nombre={eq.nombre}
                      nombreCorto={eq.nombre_corto}
                      colorPrimario={eq.color_primario}
                      escudoUrl={eq.escudo_url}
                    />
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 truncate">{eq.nombre}</div>
                      <div className="text-xs text-slate-500 font-mono">
                        {eq.nombre_corto} · {eq.color_primario}
                      </div>
                      {eq.descripcion && (
                        <p className="text-xs text-slate-500 truncate mt-0.5">{eq.descripcion}</p>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setEquipoForm({
                          id: eq.id,
                          nombre: eq.nombre,
                          nombre_corto: eq.nombre_corto,
                          color_primario: eq.color_primario,
                          escudo_url: eq.escudo_url ?? '',
                          descripcion: eq.descripcion ?? '',
                        });
                        setShowEquipoForm(true);
                      }}
                      aria-label={`Editar equipo ${eq.nombre}`}
                      className="p-2 text-slate-400 hover:text-slate-900 rounded-lg"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    {confirmDeleteKey === delKey ? (
                      <button
                        type="button"
                        onClick={() => void handleDeleteEquipo(eq.id)}
                        aria-label={`Confirmar eliminar equipo ${eq.nombre}`}
                        className="p-2 text-red-600 hover:bg-red-50 rounded-lg"
                      >
                        <Check className="w-4 h-4" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteKey(delKey)}
                        aria-label={`Eliminar equipo ${eq.nombre}`}
                        className="p-2 text-slate-400 hover:text-red-600 rounded-lg"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Context Selectors */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="admin-pl-torneo" className="block text-xs font-semibold text-slate-600 mb-1">
                Torneo
              </label>
              <select
                id="admin-pl-torneo"
                value={activeTorneoId}
                onChange={(e) => {
                  setSelectedTorneoId(e.target.value);
                  setSelectedCategoriaId('');
                  setSelectedInscripcionId('');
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
              <label htmlFor="admin-pl-cat" className="block text-xs font-semibold text-slate-600 mb-1">
                Categoría
              </label>
              <select
                id="admin-pl-cat"
                value={activeCategoriaId}
                onChange={(e) => {
                  setSelectedCategoriaId(e.target.value);
                  setSelectedInscripcionId('');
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

          {!activeCategoriaId ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">
              Creá al menos un torneo y una categoría primero.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left: Enrolled Teams in Category */}
              <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl overflow-hidden">
                <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between">
                  <h2 className="text-lg font-bold text-slate-900">Equipos Inscriptos</h2>
                  <span className="text-xs text-slate-500 tabular-nums">{inscripciones.length}</span>
                </div>

                {/* Enroll Form */}
                <form onSubmit={handleEnrollTeam} className="p-3.5 bg-slate-50/70 border-b border-slate-100 space-y-2.5">
                  <select
                    value={enrollEquipoId}
                    onChange={(e) => setEnrollEquipoId(e.target.value)}
                    aria-label="Seleccionar equipo del padrón para inscribir"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-white border border-slate-200 text-sm"
                  >
                    <option value="">Inscribir equipo del padrón...</option>
                    {availableEquiposToEnroll.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.nombre} ({e.nombre_corto})
                      </option>
                    ))}
                  </select>
                  <div className="flex gap-2">
                    <select
                      value={enrollZonaId || zonas[0]?.id || ''}
                      onChange={(e) => setEnrollZonaId(e.target.value)}
                      aria-label="Zona de inscripción"
                      className="flex-1 min-h-[42px] px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs"
                    >
                      <option value="">Sin zona</option>
                      {zonas.map((z) => (
                        <option key={z.id} value={z.id}>
                          {z.nombre}
                        </option>
                      ))}
                    </select>
                    <select
                      value={enrollEstado}
                      onChange={(e) => setEnrollEstado(e.target.value as InscripcionEstado)}
                      aria-label="Estado de inscripción"
                      className="w-32 min-h-[42px] px-2.5 py-2 rounded-xl bg-white border border-slate-200 text-xs"
                    >
                      <option value="aprobado">Aprobado</option>
                      <option value="pendiente">Pendiente</option>
                      <option value="baja">Baja</option>
                    </select>
                    <button
                      type="submit"
                      disabled={!enrollEquipoId || saving || disabledWrites}
                      className="px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-50 min-h-[42px]"
                    >
                      Inscribir
                    </button>
                  </div>
                </form>

                {inscripciones.length === 0 ? (
                  <div className="p-6 text-center text-sm text-slate-500">
                    Inscribí equipos en esta categoría para cargar sus planteles.
                  </div>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {inscripciones.map((ins) => {
                      const eq = equipoMap.get(ins.equipo_id);
                      const isSelected = ins.id === activeInscripcionId;
                      const delKey = `ins:${ins.id}`;
                      const cachedRoster = rosterCache[ins.id];

                      return (
                        <li
                          key={ins.id}
                          className={`p-3.5 space-y-2 transition-colors ${
                            isSelected ? 'bg-orange-50/60' : 'hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedInscripcionId(ins.id);
                                setConfirmQuotaOverride(false);
                              }}
                              className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
                            >
                              <TeamAvatar
                                nombre={eq?.nombre ?? 'Equipo'}
                                nombreCorto={eq?.nombre_corto ?? 'EQ'}
                                colorPrimario={eq?.color_primario ?? '#334155'}
                                escudoUrl={eq?.escudo_url}
                                size="sm"
                              />
                              <div className="min-w-0">
                                <div className="font-semibold text-sm text-slate-900 truncate">
                                  {eq?.nombre ?? ins.equipo_id}
                                </div>
                                <div className="text-xs text-slate-500 tabular-nums">
                                  {cachedRoster !== undefined
                                    ? `${cachedRoster.length} jugadores · `
                                    : ''}
                                  {ins.estado}
                                </div>
                              </div>
                            </button>

                            {confirmDeleteKey === delKey ? (
                              <button
                                type="button"
                                onClick={() => void handleDeleteInscripcion(ins.id)}
                                aria-label={`Confirmar quitar inscripción de ${eq?.nombre}`}
                                className="p-2 text-red-600 hover:bg-red-50 rounded-lg"
                              >
                                <Check className="w-4 h-4" />
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteKey(delKey)}
                                aria-label={`Quitar inscripción de ${eq?.nombre}`}
                                className="p-2 text-slate-400 hover:text-red-600 rounded-lg"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>

                          <div className="flex items-center gap-2 pl-10">
                            <select
                              value={ins.zona_id ?? ''}
                              onChange={(e) =>
                                void handleUpdateInscripcion(ins, {
                                  zona_id: e.target.value || null,
                                })
                              }
                              aria-label={`Zona de ${eq?.nombre}`}
                              className="flex-1 min-h-[34px] px-2 py-1 rounded-lg bg-white border border-slate-200 text-xs"
                            >
                              <option value="">Sin zona</option>
                              {zonas.map((z) => (
                                <option key={z.id} value={z.id}>
                                  {z.nombre}
                                </option>
                              ))}
                            </select>
                            <select
                              value={ins.estado}
                              onChange={(e) =>
                                void handleUpdateInscripcion(ins, {
                                  estado: e.target.value as InscripcionEstado,
                                })
                              }
                              aria-label={`Estado de ${eq?.nombre}`}
                              className="w-28 min-h-[34px] px-2 py-1 rounded-lg bg-white border border-slate-200 text-xs"
                            >
                              <option value="aprobado">Aprobado</option>
                              <option value="pendiente">Pendiente</option>
                              <option value="baja">Baja</option>
                            </select>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              {/* Right: Roster (Lista de Buena Fe) with DNI Lookup & CONF */}
              <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-xl font-bold text-slate-900">
                      Plantel ·{' '}
                      {(() => {
                        const ins = inscripciones.find((i) => i.id === activeInscripcionId);
                        return ins ? equipoMap.get(ins.equipo_id)?.nombre : 'Seleccioná un equipo';
                      })()}
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                      {maxJugadoresPlantel ? (
                        <strong
                          className={
                            activeRoster.length >= maxJugadoresPlantel
                              ? 'text-amber-700'
                              : 'text-slate-700'
                          }
                        >
                          Jugadores: {activeRoster.length} / {maxJugadoresPlantel}
                        </strong>
                      ) : (
                        <span>{activeRoster.length} jugadores</span>
                      )}{' '}
                      · <strong className="text-amber-700">{activeConfCount} CONF</strong> (control DNI único por categoría)
                    </p>
                  </div>
                </div>

                {!activeInscripcionId ? (
                  <div className="p-8 text-center text-sm text-slate-500">
                    Seleccioná un equipo inscripto a la izquierda para gestionar su Lista de Buena Fe.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {/* Add / Edit Player Form with DNI Search */}
                    <form onSubmit={handleSavePlantelJugador} className="p-5 bg-slate-50/60 space-y-4">
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                          <UserPlus className="w-4 h-4 text-orange-600" />
                          {rosterForm.isEdit
                            ? 'Editar jugador del plantel'
                            : 'Agregar jugador por DNI'}
                        </h3>
                        {rosterForm.isEdit && (
                          <button
                            type="button"
                            onClick={() => {
                              setRosterForm(EMPTY_ROSTER_FORM);
                              setDniLookupStatus('idle');
                              setDniLookupMessage('');
                            }}
                            className="text-xs font-semibold text-slate-500 hover:text-slate-900"
                          >
                            Cancelar edición
                          </button>
                        )}
                      </div>

                      {/* Step 1: DNI Search */}
                      <div className="flex flex-col sm:flex-row gap-2">
                        <div className="flex-1">
                          <label htmlFor="pl-dni" className="block text-xs font-semibold text-slate-700 mb-1">
                            DNI (solo números) *
                          </label>
                          <input
                            id="pl-dni"
                            type="text"
                            required
                            disabled={rosterForm.isEdit}
                            value={rosterForm.dni}
                            onChange={(e) => {
                              setRosterForm((p) => ({ ...p, dni: normalizeDni(e.target.value) }));
                              setDniLookupStatus('idle');
                            }}
                            placeholder="38111222"
                            className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white border border-slate-200 font-mono text-sm disabled:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-orange-600"
                          />
                        </div>
                        {!rosterForm.isEdit && (
                          <div className="sm:self-end">
                            <button
                              type="button"
                              onClick={() => void handleSearchDni()}
                              disabled={searchingDni}
                              className="w-full sm:w-auto min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                            >
                              <Search className="w-3.5 h-3.5" />
                              {searchingDni ? 'Buscando...' : 'Buscar DNI'}
                            </button>
                          </div>
                        )}
                      </div>

                      {dniLookupMessage && (
                        <p
                          className={`text-xs font-medium px-3 py-2 rounded-xl border ${
                            dniLookupStatus === 'conflict'
                              ? 'bg-red-50 border-red-200 text-red-800'
                              : dniLookupStatus === 'found'
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                : 'bg-blue-50 border-blue-200 text-blue-800'
                          }`}
                        >
                          {dniLookupMessage}
                        </p>
                      )}

                      {/* Step 2: Player Details + Dorsal + CONF */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        <div>
                          <label htmlFor="pl-nombre" className="block text-xs font-semibold text-slate-700 mb-1">
                            Nombre *
                          </label>
                          <input
                            id="pl-nombre"
                            type="text"
                            required
                            maxLength={80}
                            value={rosterForm.nombre}
                            onChange={(e) => setRosterForm((p) => ({ ...p, nombre: e.target.value }))}
                            className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-600"
                          />
                        </div>
                        <div>
                          <label htmlFor="pl-apellido" className="block text-xs font-semibold text-slate-700 mb-1">
                            Apellido *
                          </label>
                          <input
                            id="pl-apellido"
                            type="text"
                            required
                            maxLength={80}
                            value={rosterForm.apellido}
                            onChange={(e) =>
                              setRosterForm((p) => ({ ...p, apellido: e.target.value }))
                            }
                            className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-600"
                          />
                        </div>
                        <div>
                          <label htmlFor="pl-dorsal" className="block text-xs font-semibold text-slate-700 mb-1">
                            Dorsal (0–99) *
                          </label>
                          <input
                            id="pl-dorsal"
                            type="number"
                            min={0}
                            max={99}
                            required
                            value={rosterForm.dorsal}
                            onChange={(e) =>
                              setRosterForm((p) => ({ ...p, dorsal: Number(e.target.value) }))
                            }
                            className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-white border border-slate-200 font-mono text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-orange-600"
                          />
                        </div>
                        <div>
                          <label htmlFor="pl-fnac" className="block text-xs font-semibold text-slate-700 mb-1">
                            Fecha de nacimiento *
                          </label>
                          <input
                            id="pl-fnac"
                            type="date"
                            required
                            value={rosterForm.fecha_nacimiento}
                            onChange={(e) =>
                              setRosterForm((p) => ({ ...p, fecha_nacimiento: e.target.value }))
                            }
                            className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-600"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label htmlFor="pl-tel" className="block text-xs font-semibold text-slate-700 mb-1">
                            Teléfono (privado, opcional)
                          </label>
                          <input
                            id="pl-tel"
                            type="tel"
                            maxLength={30}
                            value={rosterForm.telefono}
                            onChange={(e) =>
                              setRosterForm((p) => ({ ...p, telefono: e.target.value }))
                            }
                            placeholder="3624111222"
                            className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-600"
                          />
                        </div>
                      </div>

                      {!rosterForm.isEdit &&
                        maxJugadoresPlantel !== null &&
                        activeRoster.length >= maxJugadoresPlantel && (
                          <div
                            role="alert"
                            className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 space-y-2"
                          >
                            <div className="flex items-start gap-2 text-xs font-semibold text-amber-900">
                              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                              <span>
                                Se alcanzó el cupo máximo del torneo ({activeRoster.length} /{' '}
                                {maxJugadoresPlantel}). Como administrador podés agregar jugadores
                                superando el cupo marcando la confirmación.
                              </span>
                            </div>
                            <label className="inline-flex items-center gap-2 cursor-pointer pl-6">
                              <input
                                type="checkbox"
                                checked={confirmQuotaOverride}
                                onChange={(e) => setConfirmQuotaOverride(e.target.checked)}
                                className="w-4 h-4 rounded accent-amber-600"
                              />
                              <span className="text-xs font-semibold text-amber-950">
                                Confirmar alta superando el cupo máximo del torneo
                              </span>
                            </label>
                          </div>
                        )}

                      <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
                        <div className="flex flex-wrap items-center gap-5">
                          <label className="inline-flex items-center gap-2 cursor-pointer min-h-[40px]">
                            <input
                              type="checkbox"
                              checked={rosterForm.es_confederado}
                              onChange={(e) =>
                                setRosterForm((p) => ({ ...p, es_confederado: e.target.checked }))
                              }
                              className="w-4 h-4 rounded accent-amber-500"
                            />
                            <span className="text-sm font-semibold text-slate-800">
                              Es Confederado
                            </span>
                            <ConfBadge />
                          </label>

                          <label className="inline-flex items-center gap-2 cursor-pointer min-h-[40px]">
                            <input
                              type="checkbox"
                              checked={rosterForm.habilitado}
                              onChange={(e) =>
                                setRosterForm((p) => ({ ...p, habilitado: e.target.checked }))
                              }
                              className="w-4 h-4 rounded accent-orange-600"
                            />
                            <span className="text-sm text-slate-700">Habilitado</span>
                          </label>
                        </div>

                        <button
                          type="submit"
                          disabled={
                            saving ||
                            dniLookupStatus === 'conflict' ||
                            (!rosterForm.isEdit &&
                              maxJugadoresPlantel !== null &&
                              activeRoster.length >= maxJugadoresPlantel &&
                              !confirmQuotaOverride)
                          }
                          className="px-5 py-2.5 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 disabled:opacity-50 min-h-[44px]"
                        >
                          {saving
                            ? 'Guardando...'
                            : rosterForm.isEdit
                              ? 'Actualizar Jugador'
                              : 'Agregar al Plantel'}
                        </button>
                      </div>
                    </form>

                    {/* Current Roster List (Admin sees DNI!) */}
                    {loadingRoster ? (
                      <div className="p-8 text-center text-sm text-slate-500">
                        Cargando plantel del equipo...
                      </div>
                    ) : activeRoster.length === 0 ? (
                      <div className="p-8 text-center text-sm text-slate-500">
                        Este plantel todavía no tiene jugadores cargados.
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-sm">
                          <thead>
                            <tr className="bg-slate-50/70 border-b border-slate-100 text-[11px] font-semibold text-slate-500 uppercase">
                              <th className="py-2.5 pl-5 pr-2">Dorsal</th>
                              <th className="py-2.5 px-2">Jugador</th>
                              <th className="py-2.5 px-2">DNI (Privado)</th>
                              <th className="py-2.5 pl-2 pr-5 text-right">Acciones</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {activeRoster.map((p) => {
                              const delKey = `pl:${p.id}`;
                              const privateDni = privadoByPlantelId.get(p.id)?.dni ?? '—';
                              return (
                                <tr key={p.id} className="hover:bg-slate-50/70">
                                  <td className="py-3 pl-5 pr-2 font-mono font-semibold text-slate-800 tabular-nums">
                                    #{p.dorsal}
                                  </td>
                                  <td className="py-3 px-2">
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <span className="font-semibold text-slate-900">
                                        {p.nombre_completo}
                                      </span>
                                      {p.es_confederado && <ConfBadge />}
                                      {!p.habilitado && (
                                        <span className="text-xs text-red-700 font-medium">
                                          Inhabilitado
                                        </span>
                                      )}
                                    </div>
                                  </td>
                                  <td className="py-3 px-2 font-mono text-xs text-slate-600 tabular-nums">
                                    {privateDni}
                                  </td>
                                  <td className="py-3 pl-2 pr-5 text-right">
                                    <div className="inline-flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => startEditPlantelJugador(p)}
                                        aria-label={`Editar a ${p.nombre_completo}`}
                                        className="p-2 text-slate-400 hover:text-slate-900 rounded-lg"
                                      >
                                        <Pencil className="w-4 h-4" />
                                      </button>
                                      {confirmDeleteKey === delKey ? (
                                        <button
                                          type="button"
                                          onClick={() => void handleRemovePlantelJugador(p.id)}
                                          aria-label={`Confirmar quitar a ${p.nombre_completo}`}
                                          className="p-2 text-red-600 hover:bg-red-50 rounded-lg"
                                        >
                                          <Check className="w-4 h-4" />
                                        </button>
                                      ) : (
                                        <button
                                          type="button"
                                          onClick={() => setConfirmDeleteKey(delKey)}
                                          aria-label={`Quitar a ${p.nombre_completo} del plantel`}
                                          className="p-2 text-slate-400 hover:text-red-600 rounded-lg"
                                        >
                                          <Trash2 className="w-4 h-4" />
                                        </button>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
