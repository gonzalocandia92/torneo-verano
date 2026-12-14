import React, { useMemo, useState } from 'react';
import { Plus, Pencil, Trash2, Check, X, Clock, Palette, Lock, Trophy, RotateCcw } from 'lucide-react';
import {
  DEFAULT_TEMA_VISUAL,
  type Categoria,
  type CategoriaFormato,
  type PublicTournamentSnapshot,
  type Torneo,
  type TorneoEstado,
  type Zona,
} from '../../domain/types';
import {
  formatDeadlineDateTime,
  fromDatetimeLocalValue,
  isRosterDeadlinePassed,
  slugify,
  toDatetimeLocalValue,
} from '../../domain/validation';
import { getContrastTextColor, resolveTemaVisual } from '../../domain/theme';
import { toPublicTorneoSummary } from '../../domain/publicSnapshots';
import {
  COPA_PLAYOFF_DEFAULT_LABELS,
  COPA_PLAYOFF_IDS,
  MAX_COPAS_PLAYOFF,
  isValidCopaId,
  isValidCopaNombre,
  type CopaPlayoffId,
} from '../../domain/playoffs';
import {
  deleteCategoria,
  deleteTorneo,
  deleteZona,
  saveCategoria,
  saveTorneo,
  saveZona,
} from '../../services/tournamentService';
import { TORNEO_ESTADO_LABEL } from '../shared/Badges';

interface AdminTorneosSectionProps {
  data: PublicTournamentSnapshot;
  disabledWrites?: boolean;
  onPatchSnapshot: (
    updater: (prev: PublicTournamentSnapshot) => PublicTournamentSnapshot
  ) => void;
}

const EMPTY_TORNEO = {
  id: '' as string,
  nombre: '',
  slug: '',
  fecha_inicio: new Date().toISOString().slice(0, 10),
  fecha_fin: new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10),
  fecha_limite_lista_local: '',
  estado: 'en_curso' as TorneoEstado,
  pts_victoria: 2,
  pts_derrota: 1,
  pts_wo: 0,
  logo_url: '',
  max_jugadores_plantel: '' as string,
  color_primario: DEFAULT_TEMA_VISUAL.color_primario,
  color_secundario: DEFAULT_TEMA_VISUAL.color_secundario,
  color_acento: DEFAULT_TEMA_VISUAL.color_acento,
  banner_url: '',
};

const DEFAULT_COPAS_PLAYOFF: Record<string, string> = {
  oro: 'Copa de Oro',
};

export const AdminTorneosSection: React.FC<AdminTorneosSectionProps> = ({
  data,
  disabledWrites = false,
  onPatchSnapshot,
}) => {
  const [selectedTorneoId, setSelectedTorneoId] = useState<string>(data.torneos[0]?.id ?? '');
  const [selectedCategoriaId, setSelectedCategoriaId] = useState<string>('');
  const [torneoForm, setTorneoForm] = useState(EMPTY_TORNEO);
  const [showTorneoForm, setShowTorneoForm] = useState(false);

  const [catNombre, setCatNombre] = useState('');
  const [catFormato, setCatFormato] = useState<CategoriaFormato>('zonas_y_playoffs');
  const [catCopas, setCatCopas] = useState<Record<string, string>>(DEFAULT_COPAS_PLAYOFF);
  const [newCopaId, setNewCopaId] = useState<CopaPlayoffId>('plata');
  const [newCopaNombre, setNewCopaNombre] = useState(COPA_PLAYOFF_DEFAULT_LABELS.plata);
  const [editingCatId, setEditingCatId] = useState<string | null>(null);

  const [zonaNombre, setZonaNombre] = useState('');
  const [editingZonaId, setEditingZonaId] = useState<string | null>(null);

  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const availableCopaIds = useMemo(
    () => COPA_PLAYOFF_IDS.filter((id) => !Object.prototype.hasOwnProperty.call(catCopas, id)),
    [catCopas]
  );

  const effectiveNewCopaId: CopaPlayoffId | '' = availableCopaIds.includes(newCopaId)
    ? newCopaId
    : (availableCopaIds[0] ?? '');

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

  const lockedCopaIds = useMemo(() => {
    const locked = new Set<string>();
    if (!editingCatId) return locked;
    for (const p of data.partidos) {
      if (p.categoria_id === editingCatId && p.copa_id) {
        locked.add(p.copa_id);
      }
    }
    return locked;
  }, [data.partidos, editingCatId]);

  const notify = (type: 'ok' | 'err', text: string) => setFeedback({ type, text });

  const openNewTorneo = () => {
    setTorneoForm(EMPTY_TORNEO);
    setShowTorneoForm(true);
    setFeedback(null);
  };

  const openEditTorneo = (t: Torneo) => {
    const tema = resolveTemaVisual(t.tema_visual);
    setTorneoForm({
      id: t.id,
      nombre: t.nombre,
      slug: t.slug,
      fecha_inicio: t.fecha_inicio,
      fecha_fin: t.fecha_fin,
      fecha_limite_lista_local: toDatetimeLocalValue(t.fecha_limite_lista),
      estado: t.estado,
      pts_victoria: t.pts_victoria,
      pts_derrota: t.pts_derrota,
      pts_wo: t.pts_wo,
      logo_url: t.logo_url ?? '',
      max_jugadores_plantel:
        t.max_jugadores_plantel !== null && t.max_jugadores_plantel > 0
          ? String(t.max_jugadores_plantel)
          : '',
      color_primario: tema.color_primario,
      color_secundario: tema.color_secundario,
      color_acento: tema.color_acento,
      banner_url: tema.banner_url ?? '',
    });
    setShowTorneoForm(true);
    setFeedback(null);
  };

  const handleSaveTorneo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (disabledWrites) return;
    setSaving(true);
    setFeedback(null);
    try {
      const trimmedMax = torneoForm.max_jugadores_plantel.trim();
      const parsedMax = trimmedMax === '' ? null : Number(trimmedMax);
      const saved = await saveTorneo(
        {
          id: torneoForm.id || undefined,
          nombre: torneoForm.nombre,
          slug: torneoForm.slug || slugify(torneoForm.nombre),
          fecha_inicio: torneoForm.fecha_inicio,
          fecha_fin: torneoForm.fecha_fin,
          fecha_limite_lista: fromDatetimeLocalValue(torneoForm.fecha_limite_lista_local),
          estado: torneoForm.estado,
          pts_victoria: Number(torneoForm.pts_victoria),
          pts_derrota: Number(torneoForm.pts_derrota),
          pts_wo: Number(torneoForm.pts_wo),
          logo_url: torneoForm.logo_url || null,
          max_jugadores_plantel: parsedMax,
          tema_visual: {
            color_primario: torneoForm.color_primario,
            color_secundario: torneoForm.color_secundario,
            color_acento: torneoForm.color_acento,
            banner_url: torneoForm.banner_url.trim() || null,
          },
        },
        data.torneos
      );
      const summary = toPublicTorneoSummary(saved);
      onPatchSnapshot((prev) => {
        const exists = prev.torneos.some((t) => t.id === saved.id);
        const torneos = exists
          ? prev.torneos.map((t) => (t.id === saved.id ? saved : t))
          : [...prev.torneos, saved];
        const prevIndex = prev.torneoIndex ?? prev.torneos.map(toPublicTorneoSummary);
        const idxExists = prevIndex.some((t) => t.id === saved.id);
        const torneoIndex = idxExists
          ? prevIndex.map((t) => (t.id === saved.id ? summary : t))
          : [...prevIndex, summary];
        return { ...prev, torneos, torneoIndex };
      });
      setSelectedTorneoId(saved.id);
      setShowTorneoForm(false);
      notify('ok', torneoForm.id ? 'Torneo actualizado.' : 'Torneo creado correctamente.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'No se pudo guardar el torneo.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteTorneo = async (id: string) => {
    if (disabledWrites) return;
    const catCount = data.categorias.filter((c) => c.torneo_id === id).length;
    if (catCount > 0) {
      setConfirmDeleteKey(null);
      notify(
        'err',
        `No podés eliminar el torneo porque tiene ${catCount} ${catCount === 1 ? 'categoría' : 'categorías'}. Eliminalas primero.`
      );
      return;
    }
    setSaving(true);
    try {
      await deleteTorneo(id);
      onPatchSnapshot((prev) => ({
        ...prev,
        torneos: prev.torneos.filter((t) => t.id !== id),
        torneoIndex: (prev.torneoIndex ?? []).filter((t) => t.id !== id),
      }));
      setConfirmDeleteKey(null);
      notify('ok', 'Torneo eliminado.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Error al eliminar torneo.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddCopa = () => {
    if (!effectiveNewCopaId || !isValidCopaId(effectiveNewCopaId)) {
      notify('err', 'Ya agregaste todas las copas permitidas.');
      return;
    }
    const cleanName = newCopaNombre.trim();
    if (!isValidCopaNombre(cleanName)) {
      notify('err', 'Ingresá un nombre de copa válido (entre 1 y 30 caracteres).');
      return;
    }
    if (Object.keys(catCopas).length >= MAX_COPAS_PLAYOFF) {
      notify('err', `Una categoría admite hasta ${MAX_COPAS_PLAYOFF} copas de playoff.`);
      return;
    }
    if (catCopas[effectiveNewCopaId]) {
      notify('err', `Ya existe una copa con el identificador "${effectiveNewCopaId}".`);
      return;
    }
    const nextCopas = { ...catCopas, [effectiveNewCopaId]: cleanName };
    setCatCopas(nextCopas);
    const nextAvailable = COPA_PLAYOFF_IDS.find(
      (id) => !Object.prototype.hasOwnProperty.call(nextCopas, id)
    );
    if (nextAvailable) {
      setNewCopaId(nextAvailable);
      setNewCopaNombre(COPA_PLAYOFF_DEFAULT_LABELS[nextAvailable]);
    } else {
      setNewCopaNombre('');
    }
    setFeedback(null);
  };

  const handleRenameCopa = (copaId: string, nextName: string) => {
    setCatCopas((prev) => ({ ...prev, [copaId]: nextName.slice(0, 30) }));
  };

  const handleRemoveCopa = (copaId: string) => {
    if (lockedCopaIds.has(copaId)) return;
    setCatCopas((prev) => {
      const next = { ...prev };
      delete next[copaId];
      return next;
    });
    if (isValidCopaId(copaId)) {
      setNewCopaId(copaId);
      setNewCopaNombre(COPA_PLAYOFF_DEFAULT_LABELS[copaId]);
    }
  };

  const resetCategoriaForm = () => {
    setEditingCatId(null);
    setCatNombre('');
    setCatFormato('zonas_y_playoffs');
    setCatCopas(DEFAULT_COPAS_PLAYOFF);
    setNewCopaId('plata');
    setNewCopaNombre(COPA_PLAYOFF_DEFAULT_LABELS.plata);
  };

  const handleSaveCategoria = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTorneoId || disabledWrites) return;
    setSaving(true);
    setFeedback(null);
    try {
      const saved = await saveCategoria({
        id: editingCatId ?? undefined,
        torneo_id: activeTorneoId,
        nombre: catNombre,
        formato: catFormato,
        copas_playoff: catFormato === 'zonas_y_playoffs' ? catCopas : {},
      });
      onPatchSnapshot((prev) => {
        const exists = prev.categorias.some((c) => c.id === saved.id);
        return {
          ...prev,
          categorias: exists
            ? prev.categorias.map((c) => (c.id === saved.id ? saved : c))
            : [...prev.categorias, saved],
        };
      });
      setSelectedCategoriaId(saved.id);
      resetCategoriaForm();
      notify('ok', editingCatId ? 'Categoría actualizada.' : 'Categoría creada.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'No se pudo guardar la categoría.');
    } finally {
      setSaving(false);
    }
  };

  const startEditCategoria = (c: Categoria) => {
    const nextCopas = { ...(c.copas_playoff ?? {}) };
    setEditingCatId(c.id);
    setCatNombre(c.nombre);
    setCatFormato(c.formato);
    setCatCopas(nextCopas);
    const nextAvailable = COPA_PLAYOFF_IDS.find(
      (id) => !Object.prototype.hasOwnProperty.call(nextCopas, id)
    );
    if (nextAvailable) {
      setNewCopaId(nextAvailable);
      setNewCopaNombre(COPA_PLAYOFF_DEFAULT_LABELS[nextAvailable]);
    } else {
      setNewCopaNombre('');
    }
  };

  const handleDeleteCategoria = async (id: string) => {
    if (!activeTorneoId || disabledWrites) return;
    const zonaCount = data.zonas.filter((z) => z.categoria_id === id).length;
    const insCount = data.inscripciones.filter((i) => i.categoria_id === id).length;
    const partCount = data.partidos.filter((p) => p.categoria_id === id).length;
    if (zonaCount > 0 || insCount > 0 || partCount > 0) {
      setConfirmDeleteKey(null);
      notify(
        'err',
        `No podés eliminar la categoría porque tiene datos asociados (${zonaCount} zonas, ${insCount} equipos inscriptos, ${partCount} partidos).`
      );
      return;
    }
    setSaving(true);
    try {
      await deleteCategoria(id, activeTorneoId);
      onPatchSnapshot((prev) => ({
        ...prev,
        categorias: prev.categorias.filter((c) => c.id !== id),
      }));
      setConfirmDeleteKey(null);
      notify('ok', 'Categoría eliminada.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Error al eliminar categoría.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveZona = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCategoriaId || !activeTorneoId || disabledWrites) return;
    setSaving(true);
    setFeedback(null);
    try {
      const saved = await saveZona(
        {
          id: editingZonaId ?? undefined,
          categoria_id: activeCategoriaId,
          nombre: zonaNombre,
        },
        activeTorneoId
      );
      onPatchSnapshot((prev) => {
        const exists = prev.zonas.some((z) => z.id === saved.id);
        return {
          ...prev,
          zonas: exists
            ? prev.zonas.map((z) => (z.id === saved.id ? saved : z))
            : [...prev.zonas, saved],
        };
      });
      setZonaNombre('');
      setEditingZonaId(null);
      notify('ok', editingZonaId ? 'Zona actualizada.' : 'Zona creada.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'No se pudo guardar la zona.');
    } finally {
      setSaving(false);
    }
  };

  const startEditZona = (z: Zona) => {
    setEditingZonaId(z.id);
    setZonaNombre(z.nombre);
  };

  const handleDeleteZona = async (id: string) => {
    if (!activeTorneoId || disabledWrites) return;
    const insCount = data.inscripciones.filter((i) => i.zona_id === id).length;
    const partCount = data.partidos.filter((p) => p.zona_id === id).length;
    if (insCount > 0 || partCount > 0) {
      setConfirmDeleteKey(null);
      notify(
        'err',
        `No podés eliminar la zona porque tiene ${insCount} equipos inscriptos y ${partCount} partidos asignados.`
      );
      return;
    }
    setSaving(true);
    try {
      await deleteZona(id, activeTorneoId);
      onPatchSnapshot((prev) => ({
        ...prev,
        zonas: prev.zonas.filter((z) => z.id !== id),
      }));
      setConfirmDeleteKey(null);
      notify('ok', 'Zona eliminada.');
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Error al eliminar zona.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold text-slate-950 tracking-tight">
            Torneos, Categorías y Zonas
          </h1>
          <p className="text-sm text-slate-500">
            Estructura multi-torneo con reglas de puntuación FIBA configurables.
          </p>
        </div>
        <button
          type="button"
          onClick={openNewTorneo}
          disabled={disabledWrites}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 disabled:opacity-50 transition-colors min-h-[44px] whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          Nuevo Torneo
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

      {/* Torneo Create/Edit Form */}
      {showTorneoForm && (
        <form
          onSubmit={handleSaveTorneo}
          className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="text-xl font-bold text-slate-900">
              {torneoForm.id ? 'Editar Torneo' : 'Crear Nuevo Torneo'}
            </h2>
            <button
              type="button"
              onClick={() => setShowTorneoForm(false)}
              aria-label="Cerrar formulario de torneo"
              className="p-2 text-slate-400 hover:text-slate-700 rounded-lg min-h-[40px] min-w-[40px] flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label htmlFor="torneo-nombre" className="block text-xs font-semibold text-slate-700 mb-1">
                Nombre del Torneo *
              </label>
              <input
                id="torneo-nombre"
                type="text"
                required
                maxLength={120}
                value={torneoForm.nombre}
                onChange={(e) => {
                  const val = e.target.value;
                  setTorneoForm((prev) => ({
                    ...prev,
                    nombre: val,
                    slug: prev.id ? prev.slug : slugify(val),
                  }));
                }}
                placeholder="Ej: Torneo de Verano 2027"
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-600"
              />
            </div>

            <div>
              <label htmlFor="torneo-slug" className="block text-xs font-semibold text-slate-700 mb-1">
                Slug (único) *
              </label>
              <input
                id="torneo-slug"
                type="text"
                required
                maxLength={80}
                value={torneoForm.slug}
                onChange={(e) => setTorneoForm((p) => ({ ...p, slug: slugify(e.target.value) }))}
                placeholder="verano-2027"
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-orange-600"
              />
            </div>

            <div>
              <label htmlFor="torneo-estado" className="block text-xs font-semibold text-slate-700 mb-1">
                Estado *
              </label>
              <select
                id="torneo-estado"
                value={torneoForm.estado}
                onChange={(e) =>
                  setTorneoForm((p) => ({ ...p, estado: e.target.value as TorneoEstado }))
                }
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-orange-600"
              >
                <option value="borrador">Borrador</option>
                <option value="inscripcion">Inscripción</option>
                <option value="en_curso">En curso</option>
                <option value="finalizado">Finalizado</option>
              </select>
            </div>

            <div>
              <label htmlFor="torneo-inicio" className="block text-xs font-semibold text-slate-700 mb-1">
                Fecha Inicio *
              </label>
              <input
                id="torneo-inicio"
                type="date"
                required
                value={torneoForm.fecha_inicio}
                onChange={(e) => setTorneoForm((p) => ({ ...p, fecha_inicio: e.target.value }))}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-600"
              />
            </div>

            <div>
              <label htmlFor="torneo-fin" className="block text-xs font-semibold text-slate-700 mb-1">
                Fecha Fin *
              </label>
              <input
                id="torneo-fin"
                type="date"
                required
                value={torneoForm.fecha_fin}
                onChange={(e) => setTorneoForm((p) => ({ ...p, fecha_fin: e.target.value }))}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-600"
              />
            </div>

            <div>
              <label htmlFor="torneo-logo" className="block text-xs font-semibold text-slate-700 mb-1">
                URL Logo (opcional)
              </label>
              <input
                id="torneo-logo"
                type="url"
                maxLength={500}
                value={torneoForm.logo_url}
                onChange={(e) => setTorneoForm((p) => ({ ...p, logo_url: e.target.value }))}
                placeholder="https://..."
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-600"
              />
            </div>

            <div>
              <label htmlFor="pts-victoria" className="block text-xs font-semibold text-slate-700 mb-1">
                Pts Victoria (FIBA: 2)
              </label>
              <input
                id="pts-victoria"
                type="number"
                min={0}
                max={10}
                required
                value={torneoForm.pts_victoria}
                onChange={(e) =>
                  setTorneoForm((p) => ({ ...p, pts_victoria: Number(e.target.value) }))
                }
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-orange-600"
              />
            </div>

            <div>
              <label htmlFor="pts-derrota" className="block text-xs font-semibold text-slate-700 mb-1">
                Pts Derrota (FIBA: 1)
              </label>
              <input
                id="pts-derrota"
                type="number"
                min={0}
                max={10}
                required
                value={torneoForm.pts_derrota}
                onChange={(e) =>
                  setTorneoForm((p) => ({ ...p, pts_derrota: Number(e.target.value) }))
                }
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-orange-600"
              />
            </div>

            <div>
              <label htmlFor="pts-wo" className="block text-xs font-semibold text-slate-700 mb-1">
                Pts W.O. (FIBA: 0)
              </label>
              <input
                id="pts-wo"
                type="number"
                min={0}
                max={10}
                required
                value={torneoForm.pts_wo}
                onChange={(e) =>
                  setTorneoForm((p) => ({ ...p, pts_wo: Number(e.target.value) }))
                }
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-orange-600"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <label
                htmlFor="torneo-limite-lista"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Fecha límite Lista de Buena Fe — hora Argentina (delegados, opcional)
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  id="torneo-limite-lista"
                  type="datetime-local"
                  value={torneoForm.fecha_limite_lista_local}
                  onChange={(e) =>
                    setTorneoForm((p) => ({ ...p, fecha_limite_lista_local: e.target.value }))
                  }
                  className="flex-1 min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-600"
                />
                {torneoForm.fecha_limite_lista_local && (
                  <button
                    type="button"
                    onClick={() =>
                      setTorneoForm((p) => ({ ...p, fecha_limite_lista_local: '' }))
                    }
                    className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 min-h-[44px] whitespace-nowrap"
                  >
                    Quitar límite
                  </button>
                )}
              </div>
              <p className="text-[11px] text-slate-500 mt-1">
                Pasada esta fecha y hora, los delegados pasan automáticamente a modo solo lectura (en interfaz y en Firestore Rules). El administrador siempre puede editar.
              </p>
            </div>
          </div>

          {/* Configuración y apariencia (Fase 2.2) */}
          <div className="pt-4 border-t border-slate-100 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <Palette className="w-4 h-4 text-orange-600" />
                Configuración y apariencia
              </h3>
              <button
                type="button"
                onClick={() =>
                  setTorneoForm((p) => ({
                    ...p,
                    color_primario: DEFAULT_TEMA_VISUAL.color_primario,
                    color_secundario: DEFAULT_TEMA_VISUAL.color_secundario,
                    color_acento: DEFAULT_TEMA_VISUAL.color_acento,
                  }))
                }
                className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-900"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Restaurar colores
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label
                  htmlFor="torneo-max-plantel"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Cupo máximo de jugadores por plantel
                </label>
                <input
                  id="torneo-max-plantel"
                  type="number"
                  min={0}
                  max={100}
                  step={1}
                  value={torneoForm.max_jugadores_plantel}
                  onChange={(e) =>
                    setTorneoForm((p) => ({ ...p, max_jugadores_plantel: e.target.value }))
                  }
                  placeholder="Sin límite (vacío o 0)"
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-orange-600"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Dejá vacío o en 0 para permitir planteles sin tope.
                </p>
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="torneo-banner-url"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  URL Banner de portada (opcional)
                </label>
                <input
                  id="torneo-banner-url"
                  type="url"
                  maxLength={500}
                  value={torneoForm.banner_url}
                  onChange={(e) => setTorneoForm((p) => ({ ...p, banner_url: e.target.value }))}
                  placeholder="https://... (imagen horizontal recomendada 16:5)"
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-600"
                />
              </div>

              <div>
                <label
                  htmlFor="torneo-color-primario"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Color primario (encabezado y activos)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="torneo-color-primario"
                    type="color"
                    value={torneoForm.color_primario}
                    onChange={(e) =>
                      setTorneoForm((p) => ({ ...p, color_primario: e.target.value.toUpperCase() }))
                    }
                    className="w-12 h-11 rounded-xl border border-slate-200 p-1 bg-white cursor-pointer"
                  />
                  <input
                    type="text"
                    value={torneoForm.color_primario}
                    onChange={(e) =>
                      setTorneoForm((p) => ({ ...p, color_primario: e.target.value }))
                    }
                    aria-label="Hex color primario"
                    className="flex-1 min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 font-mono text-sm uppercase"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="torneo-color-secundario"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Color secundario (tablas y encabezados)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="torneo-color-secundario"
                    type="color"
                    value={torneoForm.color_secundario}
                    onChange={(e) =>
                      setTorneoForm((p) => ({
                        ...p,
                        color_secundario: e.target.value.toUpperCase(),
                      }))
                    }
                    className="w-12 h-11 rounded-xl border border-slate-200 p-1 bg-white cursor-pointer"
                  />
                  <input
                    type="text"
                    value={torneoForm.color_secundario}
                    onChange={(e) =>
                      setTorneoForm((p) => ({ ...p, color_secundario: e.target.value }))
                    }
                    aria-label="Hex color secundario"
                    className="flex-1 min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 font-mono text-sm uppercase"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="torneo-color-acento"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Color acento (Copa de Oro y destaques)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="torneo-color-acento"
                    type="color"
                    value={torneoForm.color_acento}
                    onChange={(e) =>
                      setTorneoForm((p) => ({ ...p, color_acento: e.target.value.toUpperCase() }))
                    }
                    className="w-12 h-11 rounded-xl border border-slate-200 p-1 bg-white cursor-pointer"
                  />
                  <input
                    type="text"
                    value={torneoForm.color_acento}
                    onChange={(e) =>
                      setTorneoForm((p) => ({ ...p, color_acento: e.target.value }))
                    }
                    aria-label="Hex color acento"
                    className="flex-1 min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 font-mono text-sm uppercase"
                  />
                </div>
              </div>
            </div>

            {/* Live Contrast Preview */}
            <div className="rounded-xl border border-slate-200 overflow-hidden bg-slate-50">
              <div
                className="px-4 py-2.5 flex items-center justify-between gap-2 text-xs font-bold"
                style={{
                  backgroundColor: torneoForm.color_primario,
                  color: getContrastTextColor(torneoForm.color_primario),
                }}
              >
                <span className="truncate">
                  Vista previa · {torneoForm.nombre.trim() || 'Torneo'}
                </span>
                <span
                  className="px-2 py-0.5 rounded-md text-[11px] font-bold shrink-0"
                  style={{
                    backgroundColor: torneoForm.color_acento,
                    color: getContrastTextColor(torneoForm.color_acento),
                  }}
                >
                  Copa de Oro
                </span>
              </div>
              <div
                className="px-4 py-1.5 text-[11px] font-semibold flex items-center justify-between"
                style={{
                  backgroundColor: torneoForm.color_secundario,
                  color: getContrastTextColor(torneoForm.color_secundario),
                }}
              >
                <span>Encabezado de Tabla de Posiciones</span>
                <span className="font-mono opacity-90">Contraste WCAG AA automático</span>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowTorneoForm(false)}
              className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-600 hover:bg-slate-50 min-h-[44px]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving || disabledWrites}
              className="px-5 py-2 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-50 min-h-[44px]"
            >
              {saving ? 'Guardando...' : torneoForm.id ? 'Guardar Cambios' : 'Crear Torneo'}
            </button>
          </div>
        </form>
      )}

      {/* 3-Column Master-Detail: Torneos -> Categorías -> Zonas */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
        {/* Column 1: Torneos */}
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-lg font-bold text-slate-900">1. Torneos</h2>
            <span className="text-xs text-slate-500 tabular-nums">{data.torneos.length}</span>
          </div>

          {data.torneos.length === 0 ? (
            <div className="p-6 text-center text-sm text-slate-500">
              Creá el primer torneo o cargá los datos de prueba desde Resumen.
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {data.torneos.map((t) => {
                const selected = t.id === activeTorneoId;
                const delKey = `torneo:${t.id}`;
                return (
                  <li
                    key={t.id}
                    className={`p-3.5 transition-colors ${selected ? 'bg-orange-50/60' : 'hover:bg-slate-50'}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedTorneoId(t.id);
                          setSelectedCategoriaId('');
                        }}
                        className="text-left flex-1 min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-600 rounded"
                      >
                        <div className="font-semibold text-sm text-slate-900 truncate">
                          {t.nombre}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5 tabular-nums flex flex-wrap items-center gap-1.5">
                          <span>
                            {TORNEO_ESTADO_LABEL[t.estado]} · {t.pts_victoria}-{t.pts_derrota}-{t.pts_wo} ·{' '}
                            <span className="font-mono">{t.slug}</span>
                          </span>
                          {t.max_jugadores_plantel ? (
                            <span className="text-[11px] font-semibold text-slate-600">
                              · Cupo {t.max_jugadores_plantel}
                            </span>
                          ) : null}
                          <span
                            className="inline-flex items-center gap-0.5 ml-0.5"
                            aria-label="Colores del torneo"
                          >
                            {[
                              resolveTemaVisual(t.tema_visual).color_primario,
                              resolveTemaVisual(t.tema_visual).color_secundario,
                              resolveTemaVisual(t.tema_visual).color_acento,
                            ].map((hex, i) => (
                              <span
                                key={i}
                                className="w-2.5 h-2.5 rounded-full border border-slate-300/80"
                                style={{ backgroundColor: hex }}
                              />
                            ))}
                          </span>
                        </div>
                        {t.fecha_limite_lista && (
                          <div
                            className={`inline-flex items-center gap-1 text-[11px] font-semibold mt-1 tabular-nums ${
                              isRosterDeadlinePassed(t.fecha_limite_lista)
                                ? 'text-red-700'
                                : 'text-amber-700'
                            }`}
                          >
                            <Clock className="w-3 h-3 shrink-0" />
                            <span>
                              Lista:{' '}
                              {isRosterDeadlinePassed(t.fecha_limite_lista)
                                ? `cerrada (${formatDeadlineDateTime(t.fecha_limite_lista)})`
                                : `hasta ${formatDeadlineDateTime(t.fecha_limite_lista)}`}
                            </span>
                          </div>
                        )}
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditTorneo(t)}
                          aria-label={`Editar torneo ${t.nombre}`}
                          className="p-2 text-slate-400 hover:text-slate-900 rounded-lg"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        {confirmDeleteKey === delKey ? (
                          <button
                            type="button"
                            onClick={() => void handleDeleteTorneo(t.id)}
                            aria-label={`Confirmar eliminar torneo ${t.nombre}`}
                            className="p-2 text-red-600 hover:bg-red-50 rounded-lg"
                          >
                            <Check className="w-4 h-4" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteKey(delKey)}
                            aria-label={`Eliminar torneo ${t.nombre}`}
                            className="p-2 text-slate-400 hover:text-red-600 rounded-lg"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Column 2: Categorías */}
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-lg font-bold text-slate-900">2. Categorías</h2>
            <span className="text-xs text-slate-500 tabular-nums">{categorias.length}</span>
          </div>

          {!activeTorneoId ? (
            <div className="p-6 text-center text-sm text-slate-500">
              Seleccioná un torneo primero.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              <form onSubmit={handleSaveCategoria} className="p-3.5 space-y-2.5 bg-slate-50/50">
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={catNombre}
                  onChange={(e) => setCatNombre(e.target.value)}
                  placeholder="Ej: Primera Masculino, +35, Femenino"
                  aria-label="Nombre de la categoría"
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-600"
                />
                <div className="flex gap-2">
                  <select
                    value={catFormato}
                    onChange={(e) => {
                      const nextFmt = e.target.value as CategoriaFormato;
                      setCatFormato(nextFmt);
                      if (
                        nextFmt === 'zonas_y_playoffs' &&
                        !editingCatId &&
                        Object.keys(catCopas).length === 0
                      ) {
                        setCatCopas(DEFAULT_COPAS_PLAYOFF);
                      }
                    }}
                    aria-label="Formato de la categoría"
                    className="flex-1 min-h-[42px] px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-orange-600"
                  >
                    <option value="zonas_y_playoffs">Zonas y Playoffs</option>
                    <option value="todos_contra_todos">Todos contra todos</option>
                  </select>
                  <button
                    type="submit"
                    disabled={saving || disabledWrites}
                    className="px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-50 min-h-[42px] whitespace-nowrap"
                  >
                    {editingCatId ? 'Guardar' : 'Agregar'}
                  </button>
                  {editingCatId && (
                    <button
                      type="button"
                      onClick={resetCategoriaForm}
                      aria-label="Cancelar edición de categoría"
                      className="px-2.5 py-2 rounded-xl border border-slate-200 text-xs text-slate-600"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {/* Copas de Playoff Editor */}
                {catFormato === 'zonas_y_playoffs' && (
                  <div className="pt-2 border-t border-slate-200/80 space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600">
                      <span className="inline-flex items-center gap-1">
                        <Trophy className="w-3.5 h-3.5 text-amber-600" />
                        Copas de Playoff
                      </span>
                      <span className="tabular-nums text-slate-400">
                        {Object.keys(catCopas).length} / {MAX_COPAS_PLAYOFF}
                      </span>
                    </div>

                    {Object.entries(catCopas).length > 0 && (
                      <ul className="space-y-1.5">
                        {Object.entries(catCopas).map(([copaId, copaNombre]) => {
                          const isLocked = lockedCopaIds.has(copaId);
                          return (
                            <li
                              key={copaId}
                              className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-xs"
                            >
                              <div className="min-w-0 flex-1 flex items-center gap-1.5">
                                <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 shrink-0">
                                  {copaId}
                                </span>
                                <input
                                  type="text"
                                  maxLength={30}
                                  value={copaNombre}
                                  onChange={(e) => handleRenameCopa(copaId, e.target.value)}
                                  aria-label={`Nombre visible de copa ${copaId}`}
                                  className="min-w-0 flex-1 px-1.5 py-0.5 rounded border border-transparent hover:border-slate-200 focus:border-orange-500 focus:outline-none font-semibold text-slate-800 bg-transparent text-xs"
                                />
                              </div>
                              {isLocked ? (
                                <span
                                  title="No se puede eliminar porque ya tiene cruces de playoff cargados"
                                  className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-400 shrink-0"
                                >
                                  <Lock className="w-3 h-3" />
                                  Con cruces
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => handleRemoveCopa(copaId)}
                                  aria-label={`Quitar ${copaNombre}`}
                                  className="p-1 text-slate-400 hover:text-red-600 rounded"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    )}

                    {availableCopaIds.length > 0 && Object.keys(catCopas).length < MAX_COPAS_PLAYOFF && (
                      <div className="flex flex-col sm:flex-row gap-1.5">
                        <select
                          value={effectiveNewCopaId}
                          onChange={(e) => {
                            const nextKey = e.target.value as CopaPlayoffId;
                            setNewCopaId(nextKey);
                            setNewCopaNombre(COPA_PLAYOFF_DEFAULT_LABELS[nextKey]);
                          }}
                          aria-label="Identificador de copa de playoff"
                          className="min-h-[36px] px-2 py-1 rounded-lg bg-white border border-slate-200 text-xs font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-orange-600"
                        >
                          {availableCopaIds.map((id) => (
                            <option key={id} value={id}>
                              {id}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          maxLength={30}
                          value={newCopaNombre}
                          onChange={(e) => setNewCopaNombre(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleAddCopa();
                            }
                          }}
                          placeholder="Nombre visible (ej. Copa de Plata)"
                          aria-label="Nombre de nueva copa de playoff"
                          className="flex-1 min-h-[36px] px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-orange-600"
                        />
                        <button
                          type="button"
                          onClick={handleAddCopa}
                          className="px-2.5 py-1 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-semibold min-h-[36px] whitespace-nowrap"
                        >
                          + Copa
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </form>

              {categorias.length === 0 ? (
                <div className="p-6 text-center text-sm text-slate-500">
                  Agregá la primera categoría de este torneo.
                </div>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {categorias.map((c) => {
                    const selected = c.id === activeCategoriaId;
                    const delKey = `cat:${c.id}`;
                    const copasList = Object.values(c.copas_playoff ?? {});
                    return (
                      <li
                        key={c.id}
                        className={`p-3.5 transition-colors ${selected ? 'bg-orange-50/60' : 'hover:bg-slate-50'}`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedCategoriaId(c.id)}
                            className="text-left flex-1 min-w-0"
                          >
                            <div className="font-semibold text-sm text-slate-900 truncate">
                              {c.nombre}
                            </div>
                            <div className="text-xs text-slate-500">
                              {c.formato === 'zonas_y_playoffs'
                                ? 'Zonas y Playoffs'
                                : 'Todos contra todos'}
                            </div>
                            {copasList.length > 0 && (
                              <div className="flex flex-wrap gap-1 mt-1">
                                {copasList.map((copaName) => (
                                  <span
                                    key={copaName}
                                    className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-[10px] font-semibold text-amber-800"
                                  >
                                    {copaName}
                                  </span>
                                ))}
                              </div>
                            )}
                          </button>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => startEditCategoria(c)}
                              aria-label={`Editar categoría ${c.nombre}`}
                              className="p-2 text-slate-400 hover:text-slate-900 rounded-lg"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            {confirmDeleteKey === delKey ? (
                              <button
                                type="button"
                                onClick={() => void handleDeleteCategoria(c.id)}
                                aria-label={`Confirmar eliminar categoría ${c.nombre}`}
                                className="p-2 text-red-600 hover:bg-red-50 rounded-lg"
                              >
                                <Check className="w-4 h-4" />
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteKey(delKey)}
                                aria-label={`Eliminar categoría ${c.nombre}`}
                                className="p-2 text-slate-400 hover:text-red-600 rounded-lg"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
        </div>

        {/* Column 3: Zonas */}
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-lg font-bold text-slate-900">3. Zonas</h2>
            <span className="text-xs text-slate-500 tabular-nums">{zonas.length}</span>
          </div>

          {!activeCategoriaId ? (
            <div className="p-6 text-center text-sm text-slate-500">
              Seleccioná una categoría primero.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              <form onSubmit={handleSaveZona} className="p-3.5 flex gap-2 bg-slate-50/50">
                <input
                  type="text"
                  required
                  maxLength={60}
                  value={zonaNombre}
                  onChange={(e) => setZonaNombre(e.target.value)}
                  placeholder="Ej: Zona Única, Zona A"
                  aria-label="Nombre de la zona"
                  className="flex-1 min-h-[42px] px-3 py-2 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-600"
                />
                <button
                  type="submit"
                  disabled={saving || disabledWrites}
                  className="px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-50 min-h-[42px] whitespace-nowrap"
                >
                  {editingZonaId ? 'Guardar' : 'Agregar'}
                </button>
                {editingZonaId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingZonaId(null);
                      setZonaNombre('');
                    }}
                    className="px-2.5 py-2 rounded-xl border border-slate-200 text-xs text-slate-600"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </form>

              {zonas.length === 0 ? (
                <div className="p-6 text-center text-sm text-slate-500">
                  Agregá una zona (ej. Zona Única) para organizar la tabla de posiciones.
                </div>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {zonas.map((z) => {
                    const delKey = `zona:${z.id}`;
                    return (
                      <li key={z.id} className="p-3.5 flex items-center justify-between gap-2">
                        <span className="font-semibold text-sm text-slate-900 truncate">
                          {z.nombre}
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => startEditZona(z)}
                            aria-label={`Editar zona ${z.nombre}`}
                            className="p-2 text-slate-400 hover:text-slate-900 rounded-lg"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          {confirmDeleteKey === delKey ? (
                            <button
                              type="button"
                              onClick={() => void handleDeleteZona(z.id)}
                              aria-label={`Confirmar eliminar zona ${z.nombre}`}
                              className="p-2 text-red-600 hover:bg-red-50 rounded-lg"
                            >
                              <Check className="w-4 h-4" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteKey(delKey)}
                              aria-label={`Eliminar zona ${z.nombre}`}
                              className="p-2 text-slate-400 hover:text-red-600 rounded-lg"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
