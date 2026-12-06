import { describe, expect, it } from "vitest";
import type { EntregasCuatroHorasDto, LoteEntregaDto } from "@/api/escenarios.dto";
import { filtrarEntregas, paginaEntregas } from "./entregasCuatroHoras";

function lote(vehiculoId: string, paquetes: number, acumuladoPrevio: number, completa = false): LoteEntregaDto {
  return { pedidoId: "P1", rutaId: `R-${vehiculoId}`, vehiculoId, parada: 2, paquetes,
    instante: "2026-09-01T12:00:00Z", acumuladoPrevio, completa, totalPedido: 7,
    planificadoEn: "2026-09-01T10:00:00Z", planId: 1 };
}

const antes: EntregasCuatroHorasDto = {
  instante: "2026-09-01T10:00:00Z", detalleDisponible: true,
  entregadas: [lote("TA01", 2, 0)], previstas: [lote("TM01", 3, 2), lote("TB01", 2, 5, true)],
};

describe("ventanas de pedidos y productos", () => {
  it("muestra una entrega parcial confirmada únicamente en paquetes", () => {
    expect(filtrarEntregas(antes, "entregadas", "pedidos", "")).toEqual([]);
    expect(filtrarEntregas(antes, "entregadas", "paquetes", "").map(l => l.paquetes)).toEqual([2]);
    const despues = { ...antes, entregadas: [lote("TA01", 2, 0), lote("TM01", 5, 2, true)] };
    expect(filtrarEntregas(despues, "entregadas", "pedidos", "").map(l => l.vehiculoId)).toEqual(["TM01"]);
  });
  it("completa el pedido en la última fracción prevista, respetando lo ya confirmado", () => {
    expect(filtrarEntregas(antes, "previstas", "paquetes", "").map(l => l.paquetes)).toEqual([3, 2]);
    expect(filtrarEntregas(antes, "previstas", "pedidos", "").map(l => l.vehiculoId)).toEqual(["TB01"]);
    expect(filtrarEntregas(antes, "previstas", "pedidos", "tb").length).toBe(1);
    expect(filtrarEntregas(antes, "previstas", "pedidos", "tm").length).toBe(0);
    expect(filtrarEntregas(antes, "previstas", "pedidos", "")[0].totalPedido).toBe(7);
  });
  it("permite consultar cada paquete y pagina sobre el conjunto de repartos", () => {
    const filas = filtrarEntregas(antes, "previstas", "paquetes", "");
    const segunda = paginaEntregas(filas, "paquetes", 1, 2);
    expect(segunda.total).toBe(5);
    expect(segunda.items.map(({ lote: l, numero }) => [l.vehiculoId, numero])).toEqual([["TM01", 3], ["TB01", 1]]);
    expect(paginaEntregas(filas, "paquetes", 80, 2).items.map(i => i.numero)).toEqual([2]);
    const grande = [{ ...filas[0], paquetes: 1000000 }];
    expect(paginaEntregas(grande, "paquetes", 20000, 30).items).toHaveLength(30);
  });
});
