export type TorneoEstado = 'borrador' | 'inscripcion' | 'en_curso' | 'finalizado';
export type CategoriaFormato = 'todos_contra_todos' | 'zonas_y_playoffs';
export type InscripcionEstado = 'pendiente' | 'aprobado' | 'baja';
export type PartidoFase =
  | 'regular'
  | 'octavos'
  | 'cuartos'
  | 'semis'
  | 'final'
  | 'tercer_puesto';
export type PartidoEstado =
  | 'programado'
  | 'en_vivo'
  | 'finalizado'
  | 'postergado'
  | 'wo_local'
  | 'wo_visitante';
export type UsuarioRol = 'admin' | 'delegado' | 'planillero';

export interface ParcialesPartido {
  local: number[];
  visitante: number[];
}

export interface Torneo {
  id: string;
  nombre: string;
  slug: string;
  fecha_inicio: string;
  fecha_fin: string;
  fecha_limite_lista: string | null;
  estado: TorneoEstado;
  pts_victoria: number;
  pts_derrota: number;
  pts_wo: number;
  logo_url: string | null;
}

export interface Categoria {
  id: string;
  torneo_id: string;
  nombre: string;
  formato: CategoriaFormato;
}

export interface Zona {
  id: string;
  categoria_id: string;
  nombre: string;
}

export interface Equipo {
  id: string;
  nombre: string;
  nombre_corto: string;
  escudo_url: string | null;
  color_primario: string;
}

export interface Jugador {
  id: string; // Deterministic opaque ID derived from normalized DNI (`jug_<20-hex>`)
  dni: string;
  nombre: string;
  apellido: string;
  fecha_nacimiento: string;
  telefono: string | null;
}

export interface InscripcionEquipo {
  id: string; // `${categoria_id}__${equipo_id}`
  categoria_id: string;
  zona_id: string | null;
  equipo_id: string;
  estado: InscripcionEstado;
  monto_inscripcion_pactado: number;
}

export interface PlantelJugador {
  id: string; // Deterministic composite key `${categoria_id}__${jugador_id}`
  inscripcion_equipo_id: string;
  categoria_id: string;
  jugador_id: string; // Opaque non-PII ID (`jug_<20-hex>`), never raw DNI
  nombre_completo: string;
  dorsal: number;
  es_confederado: boolean;
  habilitado: boolean;
}

/**
 * Private roster mirror scoped by `equipo_id`.
 * Allows active delegates to read personal data (nombre, apellido, DNI) ONLY for
 * players in their own team without ever granting read access to `jugadores`.
 */
export interface PlantelJugadorPrivado {
  id: string; // Same composite key `${categoria_id}__${jugador_id}`
  inscripcion_equipo_id: string;
  categoria_id: string;
  equipo_id: string;
  jugador_id: string; // Opaque `jug_<20-hex>`
  dni: string;
  nombre: string;
  apellido: string;
  fecha_nacimiento: string;
  telefono: string | null;
}

export interface Partido {
  id: string;
  categoria_id: string;
  zona_id: string | null;
  fase: PartidoFase;
  numero_fecha: number;
  orden_llave: number | null;
  local_id: string; // inscripciones_equipos.id
  visitante_id: string; // inscripciones_equipos.id
  fecha_hora: string;
  cancha: string;
  estado: PartidoEstado;
  puntos_local: number | null;
  puntos_visitante: number | null;
  parciales_json: ParcialesPartido | null;
  cuarto_actual: number;
  faltas_equipo_local: number;
  faltas_equipo_visitante: number;
  tiempos_muertos_local: number;
  tiempos_muertos_visitante: number;
}

export interface PerfilUsuario {
  id: string; // Firebase Auth UID
  email: string;
  nombre: string;
  rol: UsuarioRol;
  equipo_id: string | null;
  activo: boolean;
}

export interface InvitacionDelegado {
  id: string; // Normalized lowercase email
  email: string;
  equipo_id: string;
  activo: boolean;
  creado_por: string; // Admin UID
}

export interface StandingRow {
  posicion: number;
  inscripcion_id: string;
  equipo_id: string;
  equipo_nombre: string;
  equipo_nombre_corto: string;
  equipo_color: string;
  equipo_escudo_url: string | null;
  pj: number;
  pg: number;
  pp: number;
  pf: number;
  pc: number;
  dif: number;
  pts: number;
}

export interface EstadisticaPartido {
  id: string; // Deterministic composite key `${partido_id}__${jugador_id}`
  partido_id: string;
  categoria_id: string;
  jugador_id: string; // Opaque non-PII ID (`jug_<20-hex>`)
  equipo_id: string;
  puntos: number;
}

export interface ScorerRow {
  posicion: number;
  jugador_id: string;
  nombre_completo: string;
  dorsal: number | null;
  es_confederado: boolean;
  equipo_id: string;
  inscripcion_id: string | null;
  equipo_nombre: string;
  equipo_nombre_corto: string;
  equipo_color: string;
  equipo_escudo_url: string | null;
  pj: number;
  puntos: number;
  promedio: number;
}

export interface PublicTorneoSummary {
  id: string;
  nombre: string;
  slug: string;
  estado: TorneoEstado;
  logo_url: string | null;
}

export interface PublicIndexDoc {
  torneos: Record<string, PublicTorneoSummary>;
  actualizado_en: string | null;
}

export interface PublicEquiposDoc {
  equipos: Record<string, Equipo>;
  actualizado_en: string | null;
}

export interface PublicTorneoDoc {
  torneo: Torneo;
  categorias: Record<string, Categoria>;
  zonas: Record<string, Zona>;
  inscripciones: Record<string, InscripcionEquipo>;
  partidos: Record<string, Partido>;
  actualizado_en: string | null;
}

export interface PublicStatLine {
  jugador_id: string;
  nombre_completo: string;
  dorsal: number | null;
  equipo_id: string;
  puntos: number;
}

export interface PublicStatsDoc {
  categoria_id: string;
  partidos: Record<string, PublicStatLine[]>;
  actualizado_en: string | null;
}

export interface PublicTournamentSnapshot {
  torneos: Torneo[];
  torneoIndex?: PublicTorneoSummary[];
  categorias: Categoria[];
  zonas: Zona[];
  equipos: Equipo[];
  inscripciones: InscripcionEquipo[];
  planteles: PlantelJugador[];
  partidos: Partido[];
  actualizado_en?: string | null;
}


