import React, { useMemo, useState } from 'react';
import { CalendarDays, Clock } from 'lucide-react';
import type { Categoria, Equipo, InscripcionEquipo, Partido, Zona } from '../../domain/types';
import { formatPartidoFaseLabel, isPlayoffFase } from '../../domain/playoffs';
import { formatArgentinaUpcomingLabel, selectUpcomingMatches } from '../../domain/upcoming';
import { TeamAvatar } from '../shared/TeamAvatar';
import { MatchCard } from './MatchCard';

interface FixtureViewProps {
  categoria: Categoria;
  categorias: Categoria[];
  partidos: Partido[];
  allTorneoPartidos: Partido[];
  inscripciones: InscripcionEquipo[];
  allTorneoInscripciones: InscripcionEquipo[];
  equipos: Equipo[];
  zonas: Zona[];
  onSelectTeam: (inscripcionId: string) => void;
  onOpenMatchDetail: (partido: Partido) => void;
}

export const FixtureView: React.FC<FixtureViewProps> = ({
  categoria,
  categorias,
  partidos,
  allTorneoPartidos,
  inscripciones,
  allTorneoInscripciones,
  equipos,
  zonas,
  onSelectTeam,
  onOpenMatchDetail,
}) => {
  const [selectedFecha, setSelectedFecha] = useState<string>('all');
  const [selectedTeamId, setSelectedTeamId] = useState<string>('all');

  const inscripcionMap = useMemo(
    () => new Map(inscripciones.map((i) => [i.id, i])),
    [inscripciones]
  );
  const allInscripcionMap = useMemo(
    () => new Map(allTorneoInscripciones.map((i) => [i.id, i])),
    [allTorneoInscripciones]
  );
  const categoriaMap = useMemo(() => new Map(categorias.map((c) => [c.id, c])), [categorias]);
  const equipoMap = useMemo(() => new Map(equipos.map((e) => [e.id, e])), [equipos]);
  const zonaMap = useMemo(() => new Map(zonas.map((z) => [z.id, z])), [zonas]);

  const upcomingSelection = useMemo(
    () => selectUpcomingMatches(allTorneoPartidos, categoria.id),
    [allTorneoPartidos, categoria.id]
  );

  const regularPartidos = useMemo(
    () => partidos.filter((p) => !isPlayoffFase(p.fase)),
    [partidos]
  );

  const fechas = useMemo(() => {
    const nums = Array.from(new Set(regularPartidos.map((p) => p.numero_fecha))).sort(
      (a, b) => a - b
    );
    return nums;
  }, [regularPartidos]);

  const approvedInscripciones = useMemo(() => {
    return inscripciones
      .filter((i) => i.estado === 'aprobado')
      .map((i) => ({
        inscripcion: i,
        equipo: equipoMap.get(i.equipo_id),
      }))
      .filter((x): x is { inscripcion: InscripcionEquipo; equipo: Equipo } => Boolean(x.equipo))
      .sort((a, b) => a.equipo.nombre.localeCompare(b.equipo.nombre, 'es'));
  }, [inscripciones, equipoMap]);

  const filteredPartidos = useMemo(() => {
    return regularPartidos
      .filter((p) => {
        if (selectedFecha !== 'all' && p.numero_fecha !== Number(selectedFecha)) {
          return false;
        }
        if (
          selectedTeamId !== 'all' &&
          p.local_id !== selectedTeamId &&
          p.visitante_id !== selectedTeamId
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.numero_fecha !== b.numero_fecha) return a.numero_fecha - b.numero_fecha;
        return a.fecha_hora.localeCompare(b.fecha_hora);
      });
  }, [regularPartidos, selectedFecha, selectedTeamId]);

  const groupedByFecha = useMemo(() => {
    const groups = new Map<number, Partido[]>();
    for (const m of filteredPartidos) {
      const list = groups.get(m.numero_fecha) ?? [];
      list.push(m);
      groups.set(m.numero_fecha, list);
    }
    return Array.from(groups.entries()).sort((a, b) => a[0] - b[0]);
  }, [filteredPartidos]);

  return (
    <section className="space-y-6" aria-label="Fixture y Resultados">
      {/* Próximos Partidos (Argentina timezone 48h window or next scheduled date; 0 extra reads) */}
      {upcomingSelection.matches.length > 0 && (
        <div
          className="bg-white border border-slate-200 rounded-2xl overflow-hidden"
          aria-label="Próximos Partidos"
        >
          <div
            className="px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-2"
            style={{
              backgroundColor: 'var(--color-secundario)',
              color: 'var(--color-secundario-fg)',
            }}
          >
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 shrink-0" />
              <h2 className="font-display text-lg sm:text-xl font-bold tracking-tight">
                Próximos Partidos
              </h2>
            </div>
            <span className="text-[11px] font-semibold opacity-90">
              {upcomingSelection.mode === 'next_48h'
                ? 'Hoy y mañana (hora Argentina)'
                : 'Próxima jornada programada'}
            </span>
          </div>

          <div className="p-3 sm:p-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {upcomingSelection.matches.map((m) => {
              const cat = categoriaMap.get(m.categoria_id);
              const localIns = allInscripcionMap.get(m.local_id);
              const visitIns = allInscripcionMap.get(m.visitante_id);
              const localTeam = localIns ? equipoMap.get(localIns.equipo_id) : undefined;
              const visitTeam = visitIns ? equipoMap.get(visitIns.equipo_id) : undefined;
              const isPlayoff = isPlayoffFase(m.fase);
              const faseText = formatPartidoFaseLabel(m, cat?.copas_playoff);
              const { dayLabel, timeLabel } = formatArgentinaUpcomingLabel(m.fecha_hora);

              return (
                <div
                  key={m.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-bold text-slate-900 tabular-nums">
                      {dayLabel} · {timeLabel}
                    </span>
                    <span className="text-slate-500 truncate">{m.cancha}</span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    {cat && (
                      <span className="font-semibold text-slate-700">{cat.nombre}</span>
                    )}
                    {isPlayoff ? (
                      <span
                        className="font-bold px-1.5 py-0.5 rounded text-[10px]"
                        style={
                          m.copa_id === 'oro'
                            ? {
                                backgroundColor: 'var(--color-acento)',
                                color: 'var(--color-acento-fg)',
                              }
                            : {
                                backgroundColor: 'var(--color-primario)',
                                color: 'var(--color-primario-fg)',
                              }
                        }
                      >
                        {faseText}
                      </span>
                    ) : (
                      <span className="text-slate-400">· Fecha {m.numero_fecha}</span>
                    )}
                  </div>

                  <div className="space-y-1.5 pt-1 border-t border-slate-200/70">
                    <div className="flex items-center gap-2 min-w-0">
                      <TeamAvatar
                        nombre={localTeam?.nombre ?? 'Local'}
                        nombreCorto={localTeam?.nombre_corto ?? 'LOC'}
                        colorPrimario={localTeam?.color_primario ?? '#475569'}
                        escudoUrl={localTeam?.escudo_url}
                        size="sm"
                      />
                      <span className="text-xs font-semibold text-slate-900 truncate">
                        {localTeam?.nombre ?? 'Por definir'}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 min-w-0">
                      <TeamAvatar
                        nombre={visitTeam?.nombre ?? 'Visitante'}
                        nombreCorto={visitTeam?.nombre_corto ?? 'VIS'}
                        colorPrimario={visitTeam?.color_primario ?? '#475569'}
                        escudoUrl={visitTeam?.escudo_url}
                        size="sm"
                      />
                      <span className="text-xs font-semibold text-slate-900 truncate">
                        {visitTeam?.nombre ?? 'Por definir'}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Interactive Filter Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div
          className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0"
          role="group"
          aria-label="Filtrar por fecha"
        >
          <button
            type="button"
            onClick={() => setSelectedFecha('all')}
            className={`px-3.5 py-2 min-h-[40px] rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              selectedFecha === 'all'
                ? 'bg-slate-900 text-white'
                : 'bg-white text-slate-600 border border-slate-200 hover:border-slate-300 hover:text-slate-900'
            }`}
          >
            Todas las fechas
          </button>
          {fechas.map((f) => {
            const active = selectedFecha === String(f);
            return (
              <button
                key={f}
                type="button"
                onClick={() => setSelectedFecha(String(f))}
                style={
                  active
                    ? {
                        backgroundColor: 'var(--color-primario)',
                        color: 'var(--color-primario-fg)',
                      }
                    : undefined
                }
                className={`px-3.5 py-2 min-h-[40px] rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors tabular-nums ${
                  active
                    ? ''
                    : 'bg-white text-slate-600 border border-slate-200 hover:border-slate-300 hover:text-slate-900'
                }`}
              >
                Fecha {f}
              </button>
            );
          })}
        </div>

        <div className="sm:w-64 shrink-0">
          <label htmlFor="fixture-team-filter" className="sr-only">
            Filtrar por equipo
          </label>
          <select
            id="fixture-team-filter"
            value={selectedTeamId}
            onChange={(e) => setSelectedTeamId(e.target.value)}
            className="w-full min-h-[44px] pl-3.5 pr-8 py-2 rounded-xl bg-white border border-slate-200 text-sm text-slate-800 font-medium focus:outline-none focus:ring-2 focus:ring-slate-900"
          >
            <option value="all">Todos los equipos</option>
            {approvedInscripciones.map(({ inscripcion, equipo }) => (
              <option key={inscripcion.id} value={inscripcion.id}>
                {equipo.nombre}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Matches List Grouped by Fecha */}
      {groupedByFecha.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-2">
          <CalendarDays className="w-8 h-8 text-slate-300 mx-auto" />
          <h3 className="text-lg font-semibold text-slate-800">
            No hay partidos para este filtro
          </h3>
          <p className="text-sm text-slate-500">
            Probá seleccionando otra fecha o limpiando el filtro de equipo.
          </p>
        </div>
      ) : (
        <div className="space-y-8">
          {groupedByFecha.map(([fechaNum, matches]) => (
            <div key={fechaNum} className="space-y-3">
              <div className="flex items-baseline justify-between border-b border-slate-200 pb-2">
                <h2 className="text-2xl font-bold text-slate-900 tracking-tight">
                  Fecha {fechaNum}
                </h2>
                <span className="text-xs text-slate-500 tabular-nums">
                  {matches.length} {matches.length === 1 ? 'partido' : 'partidos'}
                  {matches[0]?.zona_id && zonaMap.get(matches[0].zona_id)
                    ? ` · ${zonaMap.get(matches[0].zona_id)?.nombre}`
                    : ''}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {matches.map((partido) => (
                  <MatchCard
                    key={partido.id}
                    partido={partido}
                    inscripcionMap={inscripcionMap}
                    equipoMap={equipoMap}
                    copasPlayoff={categoria.copas_playoff}
                    onSelectTeam={onSelectTeam}
                    onOpenMatchDetail={onOpenMatchDetail}
                    highlightInscripcionId={selectedTeamId === 'all' ? null : selectedTeamId}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};
