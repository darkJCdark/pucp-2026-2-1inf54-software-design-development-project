import type { EscenarioResponseDto } from "@/api/escenarios.dto";
import type { AveriaResponseDto } from "@/api/incidencias.dto";

export type TipoVehiculoMonitoreoDto =
  | "CAR"
  | "MOTORCYCLE"
  | "BICYCLE";

export type EstadoVehiculoMonitoreoDto =
  | "AVAILABLE"
  | "IN_ROUTE"
  | "UNAVAILABLE";

export type MotivoDetencionBackend =
  | "AVERIA"
  | "MANTENIMIENTO"
  | "REFRIGERIO";

export type TipoAlmacenMonitoreoDto = "CENTRAL" | "INTERMEDIATE";

export interface ResumenPedidosMonitoreoDto {
  llegados: number;
  pendientes: number;
  vencidosSinEntregar: number;
}

export interface VehiculoMonitoreoDto {
  id: string;
  tipo: TipoVehiculoMonitoreoDto;
  estado: EstadoVehiculoMonitoreoDto;
  x: number;
  y: number;
  cargaActual: number;
  averiadoHasta: string | null;
  motivoDetencion: MotivoDetencionBackend | null;
  detenidoHasta: string | null;
  origenTrayecto?: OrigenTrayectoDto | null;
  kmRecorridos?: number | null;
}

export interface OrigenTrayectoDto {
  rutaId: string;
  salidaRuta: string;
  almacenId: string;
  salidaAlmacen: string;
  kmPrevios: number;
}

export interface AlmacenMonitoreoDto {
  id: string;
  tipo: TipoAlmacenMonitoreoDto;
  x: number;
  y: number;
  stock: number | null;
  capacidad: number | null;
}

export interface NodoBloqueoDto {
  x: number;
  y: number;
}

export interface BloqueoMonitoreoDto {
  id: number;
  inicio: string;
  fin: string;
  nodos: NodoBloqueoDto[];
}

export interface EjecucionMonitoreoDto {
  pedidosEntregados: number;
  entregadosATiempo: number;
  paquetesEntregados: number | null;
  distanciaKm: number;
  costo: number;
  vehiculosEnRuta: Partial<Record<TipoVehiculoMonitoreoDto, number>>;
}

export type CausaColapsoBackend =
  | "PLAZO_VENCIDO"
  | "PLAZO_INALCANZABLE";

export interface ColapsoMonitoreoDto {
  instante: string;
  causa: CausaColapsoBackend;
  pedidoId: string;
  plazo: string;
  llegadaMinima: string | null;
  detectadoEn: string;
  pedidosPendientes: number;
  vencidosSinEntregar: number;
  vehiculosHabilitados: number;
}

export interface MonitoreoResponseDto {
  escenario: EscenarioResponseDto;
  instante: string;
  pedidos: ResumenPedidosMonitoreoDto;
  vehiculos: VehiculoMonitoreoDto[];
  almacenes: AlmacenMonitoreoDto[];
  bloqueosVigentes: BloqueoMonitoreoDto[];
  averiasActivas: AveriaResponseDto[];
  averiasRegistradas: number;
  ejecucion: EjecucionMonitoreoDto;
  colapso: ColapsoMonitoreoDto | null;
  /**
   * Pedidos con plazo inalcanzable según la cota del mejor caso (saliendo ahora del central). Son avisos: no detienen
   * la simulación, porque la replanificación puede llegar a tiempo recargando en un intermedio.
   */
  alertas?: ColapsoMonitoreoDto[];
}
