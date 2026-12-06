import { describe, it, expect } from "vitest";
import type { PlanResponseDto, RutaResponseDto, ParadaResponseDto } from "@/api/planificacion.dto";
import { referenciaPaquete, repartosDePedido, rutaDeProducto } from "./repartoPedido";

function parada(orden: number, pedidoId: string, paquetes: number): ParadaResponseDto {
  return { orden, tipo: "ENTREGA", pedidoId, paquetes, almacenId: null, x: 7, y: 2,
    llegada: null, fin: null, cargaAntes: null, cargaDespues: null };
}

function ruta(id: string, vehiculoId: string, paradas: ParadaResponseDto[]): RutaResponseDto {
  return { id, vehiculoId, tipoVehiculo: "CAR", salida: "2026-12-01T05:00:00Z",
    llegadaFinal: null, distanciaKm: 20, costo: 5, paradas, planPersistedId: 17 };
}

const plan: PlanResponseDto = { modo: "SIMULACION_5D", planificadoEn: "2026-12-01T05:00:00Z",
  factible: true, colapso: false, costoTotal: 10, distanciaTotalKm: 40, semilla: 1, duracionMs: 10,
  presupuestoMs: 1000, presupuestoAgotado: false, violaciones: [], noAtendidos: [],
  rutas: [ruta("R1", "TA01", [parada(1, "P1", 4), parada(2, "P2", 1)]), ruta("R2", "TA02", [parada(1, "P1", 3), parada(2,"P1",2)])] };
const seleccionado = { planificadoEn: plan.planificadoEn, planId: 17, rutaId: "R2", orden: 1, numero: 2 };
describe("rutas de un envío fraccionado", () => {
  it("incluye cada entrega incluso si dos corresponden a la misma unidad", () => {
    expect(repartosDePedido(plan, "P1").map(({ ruta, parada }) => [ruta.id, parada.paquetes]))
      .toEqual([["R1",4],["R2",3],["R2",2]]);
  });
  it("la referencia visible distingue versión, ruta, parada y paquete sin generar filas por paquete", () => {
    expect(referenciaPaquete(seleccionado)).toBe("17 / R2 / 1 / 2");
    const referencias = [seleccionado, { ...seleccionado, rutaId: "R1" }, { ...seleccionado, numero: 1 },
      { ...seleccionado, orden: 2 }, { ...seleccionado, planId: 18 },
      { ...seleccionado, planId: null }].map(referenciaPaquete);
    expect(new Set(referencias).size).toBe(referencias.length);
  });
  it("localiza solo la ruta del paquete dentro de la parada elegida", () => {
    expect(rutaDeProducto(plan, "P1", seleccionado)).toBe("R2");
    expect(rutaDeProducto(plan, "P2", seleccionado)).toBeNull();
    expect(rutaDeProducto(plan, "P1", {...seleccionado, numero: 4})).toBeNull();
  });
  it("no vincula un paquete a otra versión del plan aunque conserve el mismo código de ruta", () => {
    expect(rutaDeProducto(plan, "P1", {...seleccionado, planId: 15})).toBeNull();
    expect(rutaDeProducto({...plan, planificadoEn: "2026-12-02T05:00:00Z"}, "P1", seleccionado)).toBeNull();
  });
});
