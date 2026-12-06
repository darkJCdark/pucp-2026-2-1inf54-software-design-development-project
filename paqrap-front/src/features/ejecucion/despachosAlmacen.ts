import type { LoteEntregaDto } from "@/api/escenarios.dto";
import type { PlanResponseDto } from "@/api/planificacion.dto";

export interface Despacho {
  almacenId: string;
  rutaId: string;
  vehiculoId: string;
  pedidoId: string;
  orden: number;
  paquetes: number;
  salida: number;
  llegada: number;
  x: number;
  y: number;
  planId: number | null;
  planificadoEn: string;
}
const CUATRO_HORAS = 4 * 3_600_000;

export function despachosPorAlmacen(plan: Pick<PlanResponseDto, "rutas" | "planificadoEn"> | null) {
  const porAlmacen = new Map<string, Despacho[]>();
  if (!plan) return porAlmacen;
  for (const ruta of plan.rutas) {
    let origen = ruta.almacenInicialId;
    let salida = Date.parse(ruta.salida);
    for (const parada of ruta.paradas) {
      if (parada.tipo === "ALMACEN") {
        // Con carga anterior de procedencia diferente, el plan no asigna cada paquete a un origen.
        if (parada.paquetes > 0 && (parada.cargaAntes === 0 || origen === parada.almacenId)) {
          origen = parada.almacenId;
          salida = Date.parse(parada.fin ?? "");
        } else if (parada.paquetes > 0 || parada.cargaAntes === 0) {
          origen = null;
        }
        continue;
      }
      if (parada.tipo === "TRASVASE") {
        origen = null;
        continue;
      }
      const llegada = Date.parse(parada.llegada ?? "");
      if (!origen || !parada.pedidoId || parada.paquetes <= 0 || !Number.isFinite(salida) ||
          !Number.isFinite(llegada) || llegada < salida) continue;
      const fila = { almacenId: origen, rutaId: ruta.id, vehiculoId: ruta.vehiculoId,
        pedidoId: parada.pedidoId, orden: parada.orden, paquetes: parada.paquetes, salida, llegada,
        x: parada.x, y: parada.y, planId: ruta.planPersistedId ?? null, planificadoEn: plan.planificadoEn };
      const filas = porAlmacen.get(origen);
      if (filas) filas.push(fila); else porAlmacen.set(origen, [fila]);
    }
  }
  return porAlmacen;
}

export function despachosEnVentana(despachos: Despacho[], ahora: number, activa: boolean,
                                    tipo: "transito" | "previstos", enRuta: ReadonlySet<string>) {
  if (!activa) return [];
  return despachos.filter(fila => tipo === "transito"
    ? fila.salida <= ahora && ahora < fila.llegada && enRuta.has(fila.vehiculoId)
    : ahora < fila.salida && fila.salida <= ahora + CUATRO_HORAS);
}

/** El ID operativo de ruta puede reutilizarse. Cruzamos siempre con la versión que confirmó la entrega. */
export function despachosConfirmados(porAlmacen: ReadonlyMap<string, Despacho[]>, lotes: LoteEntregaDto[], almacenId: string) {
  const indice = new Map<string, Map<number, Despacho>>();
  if (lotes.some(lote => !lote.despacho)) {
    for (const filas of porAlmacen.values()) for (const fila of filas) {
      let paradas = indice.get(fila.rutaId);
      if (!paradas) { paradas = new Map(); indice.set(fila.rutaId, paradas); }
      paradas.set(fila.orden, fila);
    }
  }
  const entregados: Despacho[] = [];
  let sinOrigen = 0;
  for (const lote of lotes) {
    // La entrega confirmada conserva su procedencia aunque se reemplace la ruta o se cierre la ejecución.
    if (lote.despacho) {
      const despacho = lote.despacho;
      const salida = Date.parse(despacho.salida ?? "");
      if (!despacho.almacenId || !Number.isFinite(salida)) {
        sinOrigen += lote.paquetes;
      } else if (despacho.almacenId === almacenId) {
        entregados.push({ almacenId, salida, llegada: Date.parse(lote.instante), x: despacho.x, y: despacho.y,
          pedidoId: lote.pedidoId, paquetes: lote.paquetes, orden: lote.parada, rutaId: lote.rutaId,
          vehiculoId: lote.vehiculoId, planId: lote.planId, planificadoEn: lote.planificadoEn });
      }
      continue;
    }
    // Compatibilidad con respuestas anteriores a la captura del origen en el servidor.
    const fila = indice.get(lote.rutaId)?.get(lote.parada);
    const mismoPlan = fila && (lote.planId != null || fila.planId != null
      ? lote.planId === fila.planId : lote.planificadoEn === fila.planificadoEn);
    if (!mismoPlan || fila.pedidoId !== lote.pedidoId || fila.vehiculoId !== lote.vehiculoId) {
      sinOrigen += lote.paquetes;
    } else if (fila.almacenId === almacenId) entregados.push({ ...fila, llegada: Date.parse(lote.instante), paquetes: lote.paquetes });
  }
  return { entregados, sinOrigen };
}
