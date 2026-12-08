import React, { useMemo } from 'react';
import { ChevronRight, Users } from 'lucide-react';
import type {
  Equipo,
  InscripcionEquipo,
  Partido,
  PlantelJugador,
  Torneo,
  Zona,
} from '../../domain/types';
import { calculateStandings } from '../../domain/standings';
import { TeamAvatar } from '../shared/TeamAvatar';

interface TeamsViewProps {
  torneo: Torneo;
  categoriaId: string;
  zonas: Zona[];
  inscripciones: InscripcionEquipo[];
  equipos: Equipo[];
  planteles: PlantelJugador[];
  partidos: Partido[];
  onSelectTeam: (inscripcionId: string) => void;
}

export const TeamsView: React.FC<TeamsViewProps> = ({
  torneo,
  categoriaId,
  zonas,
  inscripciones,
  equipos,
  planteles,
  partidos,
  onSelectTeam,
}) => {
  const equipoMap = useMemo(() => new Map(equipos.map((e) => [e.id, e])), [equipos]);
  const zonaMap = useMemo(() => new Map(zonas.map((z) => [z.id, z])), [zonas]);

  const standingsMap = useMemo(() => {
    const rows = calculateStandings({
      inscripciones,
      equipos,
      partidos,
      scoring: torneo,
      categoriaId,
    });
    return new Map(rows.map((r) => [r.inscripcion_id, r]));
  }, [inscripciones, equipos, partidos, torneo, categoriaId]);

  const teams = useMemo(() => {
    return inscripciones
      .filter((i) => i.categoria_id === categoriaId && i.estado === 'aprobado')
      .map((ins) => {
        const equipo = equipoMap.get(ins.equipo_id);
        if (!equipo) return null;
        const roster = planteles.filter((p) => p.inscripcion_equipo_id === ins.id);
        const confCount = roster.filter((p) => p.es_confederado).length;
        const standing = standingsMap.get(ins.id);
        const zona = ins.zona_id ? zonaMap.get(ins.zona_id) : undefined;
        return {
          inscripcion: ins,
          equipo,
          rosterCount: roster.length,
          confCount,
          standing,
          zonaName: zona?.nombre ?? null,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort((a, b) => a.equipo.nombre.localeCompare(b.equipo.nombre, 'es'));
  }, [inscripciones, categoriaId, equipoMap, planteles, standingsMap, zonaMap]);

  return (
    <section className="space-y-5" aria-label="Equipos participantes">
      <div className="flex items-baseline justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 tracking-tight">Equipos</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Seleccioná un club para ver su Lista de Buena Fe y partidos
          </p>
        </div>
        <span className="text-xs text-slate-500 tabular-nums">
          {teams.length} {teams.length === 1 ? 'equipo' : 'equipos'}
        </span>
      </div>

      {teams.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-2">
          <Users className="w-8 h-8 text-slate-300 mx-auto" />
          <h3 className="text-lg font-semibold text-slate-800">Sin equipos cargados</h3>
          <p className="text-sm text-slate-500">
            No hay equipos aprobados en esta categoría todavía.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {teams.map(({ inscripcion, equipo, rosterCount, confCount, standing, zonaName }) => (
            <button
              key={inscripcion.id}
              type="button"
              onClick={() => onSelectTeam(inscripcion.id)}
              className="w-full text-left bg-white border border-slate-200 rounded-2xl p-4 hover:border-orange-500/60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-600 group"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <TeamAvatar
                    nombre={equipo.nombre}
                    nombreCorto={equipo.nombre_corto}
                    colorPrimario={equipo.color_primario}
                    escudoUrl={equipo.escudo_url}
                    size="md"
                  />
                  <div className="min-w-0">
                    <h3 className="font-semibold text-slate-900 truncate group-hover:text-orange-600 transition-colors">
                      {equipo.nombre}
                    </h3>
                    <div className="text-xs text-slate-500 flex items-center gap-1.5 mt-0.5">
                      <span className="font-mono">{equipo.nombre_corto}</span>
                      {zonaName && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="truncate">{zonaName}</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-orange-600 shrink-0 transition-colors" />
              </div>

              <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600 tabular-nums">
                <span>
                  {standing ? `${standing.pg}G-${standing.pp}P · ${standing.pts} pts` : '0G-0P · 0 pts'}
                </span>
                <span className="text-slate-500">
                  {rosterCount} jug. · <strong className="text-amber-700 font-semibold">{confCount} CONF</strong>
                </span>
              </div>
            </button>
          ))}
        </div>
      )}
    </section>
  );
};
