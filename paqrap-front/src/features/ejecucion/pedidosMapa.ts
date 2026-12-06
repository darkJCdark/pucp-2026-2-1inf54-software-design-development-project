import type { EstadoPedido, PedidoOperacion } from "./ejecucion.types";

export type CategoriaPedidoMapa = EstadoPedido | "VENCIDO";
export type FiltroEstadosPedido = Record<CategoriaPedidoMapa, boolean>;

// El orden de pintura deja los vencidos por encima de otros pedidos en el mismo punto.
export const ORDEN_PEDIDOS_MAPA: CategoriaPedidoMapa[] = [
  "SIN_DETALLE", "ENTREGADO", "PENDIENTE", "ASIGNADO", "EN_TRANSITO", "VENCIDO",
];

export const ESTILOS_PEDIDO: Record<CategoriaPedidoMapa, {
  etiqueta: string; plural: string; fill: string; opacity: number;
}> = {
  PENDIENTE: { etiqueta: "Pendiente", plural: "Pendientes", fill: "#8b5cf6", opacity: 0.95 },
  ASIGNADO: { etiqueta: "Asignado", plural: "Asignados", fill: "#2563eb", opacity: 0.95 },
  EN_TRANSITO: { etiqueta: "En tránsito", plural: "En tránsito", fill: "#f97316", opacity: 0.95 },
  ENTREGADO: { etiqueta: "Entregado", plural: "Entregados", fill: "#0891b2", opacity: 0.75 },
  VENCIDO: { etiqueta: "Vencido", plural: "Vencidos", fill: "#dc2626", opacity: 0.95 },
  SIN_DETALLE: { etiqueta: "Sin detalle", plural: "Sin detalle", fill: "#64748b", opacity: 0.6 },
};

export const FILTRO_PEDIDOS_INICIAL: FiltroEstadosPedido = {
  PENDIENTE: true, ASIGNADO: true, EN_TRANSITO: true, ENTREGADO: false, VENCIDO: true, SIN_DETALLE: true,
};

export function categoriaPedidoMapa(pedido: Pick<PedidoOperacion, "estado" | "vence">, instanteMs: number): CategoriaPedidoMapa {
  if (pedido.estado === "ENTREGADO" || pedido.estado === "SIN_DETALLE") return pedido.estado;
  return Date.parse(pedido.vence) < instanteMs ? "VENCIDO" : pedido.estado;
}

/** Una selección explícita revela solo ese pedido, sin cambiar los filtros del operador. */
export function categoriasVisiblesMapa(pedidos: readonly PedidoOperacion[], instanteMs: number,
  estados: FiltroEstadosPedido, mostrarPedidos: boolean, seleccionId: string | null) {
  const visibles = new Map<string, CategoriaPedidoMapa>();
  for (const pedido of pedidos) {
    const categoria = categoriaPedidoMapa(pedido, instanteMs);
    if ((mostrarPedidos && estados[categoria]) || pedido.id === seleccionId) {
      visibles.set(pedido.id, categoria);
    }
  }
  return visibles;
}
