import type {
  EstadoEscenarioBackend,
  TipoEscenarioBackend,
} from "@/api/escenarios.dto";

export interface ResultadoEscenarioResponseDto {
  executionId: number;
  tipo: TipoEscenarioBackend;
  estado: EstadoEscenarioBackend;
  inicioSimulado: string;
  finSimulado: string | null;
  inicioReal: string | null;
  finReal: string | null;
  colapsoEn: string | null;
  totalOrders: number;
  deliveredOrders: number;
  onTimeOrders: number;
  undeliveredOrders: number;
  totalDistanceKm: number;
  totalCost: number;
  computationTimeMs: number;
  breakdownCount: number;
  roadBlockCount: number;
  replanningCount: number;
}

export interface PlanConfirmadoDto {
  planId: number;
  factible: boolean;
  distanciaKm: number;
  costo: number;
  rutas: {
    id: string;
    vehiculoId: string;
    salida: string;
    distanciaKm: number;
    paradas: {
      orden: number;
      pedidoId: string | null;
      almacenId: string | null;
      paquetes: number | null;
      x: number;
      y: number;
      llegada: string | null;
    }[];
  }[];
}
