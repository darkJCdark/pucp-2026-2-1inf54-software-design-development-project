import { describe, expect, it } from "vitest";
import type { EstadoPedido, PedidoOperacion } from "./ejecucion.types";
import { categoriaPedidoMapa, categoriasVisiblesMapa, FILTRO_PEDIDOS_INICIAL } from "./pedidosMapa";

const vence = "2026-10-02T10:00:00Z";
const limite = Date.parse(vence);
function pedido(id: string, estado: EstadoPedido): PedidoOperacion {
  return { id, estado, vence, registradoEn: "2026-10-01T22:00:00Z", tipoEntrega: "PRIORITY", clienteId: "C1",
    x: 10, y: 20, cantidad: 3, plazoHoras: 12, entregadoEn: null };
}

describe("marcadores de pedidos del mapa", () => {
  it("oculta entregados al comenzar y permite volver a mostrarlos", () => {
    const pedidos = [pedido("P1", "ENTREGADO"), pedido("P2", "EN_TRANSITO")];
    expect([...categoriasVisiblesMapa(pedidos, limite, FILTRO_PEDIDOS_INICIAL, true, null).keys()]).toEqual(["P2"]);
    const incluirEntregados = { ...FILTRO_PEDIDOS_INICIAL, ENTREGADO: true };
    expect(categoriasVisiblesMapa(pedidos, limite, incluirEntregados, true, null).size).toBe(2);
  });

  it("usa el reloj de ejecución y mantiene los estados entregado y sin detalle después del plazo", () => {
    expect(categoriaPedidoMapa(pedido("P1", "ASIGNADO"), limite)).toBe("ASIGNADO");
    expect(categoriaPedidoMapa(pedido("P1", "ASIGNADO"), limite + 1)).toBe("VENCIDO");
    expect(categoriaPedidoMapa(pedido("P1", "ENTREGADO"), limite + 1)).toBe("ENTREGADO");
    expect(categoriaPedidoMapa(pedido("P1", "SIN_DETALLE"), limite + 1)).toBe("SIN_DETALLE");
  });

  it("al seleccionar un entregado lo revela individualmente y restaura el filtro al cerrar", () => {
    const pedidos = [pedido("P1", "ENTREGADO"), pedido("P2", "ENTREGADO")];
    expect([...categoriasVisiblesMapa(pedidos, limite, FILTRO_PEDIDOS_INICIAL, true, "P2").keys()]).toEqual(["P2"]);
    expect(categoriasVisiblesMapa(pedidos, limite, FILTRO_PEDIDOS_INICIAL, true, null).size).toBe(0);
  });

  it("cada estado se filtra por separado y la capa apagada solo conserva la selección explícita", () => {
    const pedidos = [pedido("P1", "SIN_DETALLE"), pedido("P2", "PENDIENTE")];
    const sinVencidos = { ...FILTRO_PEDIDOS_INICIAL, VENCIDO: false };
    expect([...categoriasVisiblesMapa(pedidos, limite + 1, sinVencidos, true, null)]).toEqual([["P1", "SIN_DETALLE"]]);
    expect(categoriasVisiblesMapa(pedidos, limite, sinVencidos, false, null).size).toBe(0);
    expect([...categoriasVisiblesMapa(pedidos, limite, sinVencidos, false, "P2")]).toEqual([["P2", "PENDIENTE"]]);
  });
});
