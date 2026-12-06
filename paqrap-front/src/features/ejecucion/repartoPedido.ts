import type { PlanResponseDto } from "@/api/planificacion.dto";

export interface ProductoDelPlan {
  rutaId: string;
  orden: number;
  numero: number;
  planificadoEn: string;
  planId?: number | null;
}

/** Referencia de consulta por versión, ruta, parada y unidad. El archivo de ventas solo trae cantidades. */
export function referenciaPaquete(producto: ProductoDelPlan) {
  const version = producto.planId != null ? String(producto.planId) : producto.planificadoEn;
  return `${version} / ${producto.rutaId} / ${producto.orden} / ${producto.numero}`;
}

/** Los datos de venta indican cantidades. El número identifica una unidad dentro de una parada de este plan. */
export function rutaDeProducto(plan: PlanResponseDto | null, pedidoId: string, producto?: ProductoDelPlan) {
  if (!producto || !plan || producto.planificadoEn !== plan.planificadoEn || !Number.isInteger(producto.numero)) return null;
  const ruta = plan.rutas.find((item) => item.id === producto.rutaId);
  if (!ruta || (producto.planId != null && producto.planId !== ruta.planPersistedId)) return null;
  const parada = ruta.paradas.find((item) => item.orden === producto.orden && item.tipo === "ENTREGA" && item.pedidoId === pedidoId);
  return parada && producto.numero >= 1 && producto.numero <= parada.paquetes ? ruta.id : null;
}

export function repartosDePedido(plan: PlanResponseDto | null, pedidoId: string) {
  return (plan?.rutas ?? []).flatMap((ruta) => ruta.paradas
    .filter((p) => p.tipo === "ENTREGA" && p.pedidoId === pedidoId && p.paquetes > 0)
    .map((parada) => ({ ruta, parada })));
}
