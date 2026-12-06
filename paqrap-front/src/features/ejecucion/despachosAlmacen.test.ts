import { describe, expect, it } from "vitest";
import type { ParadaResponseDto, RutaResponseDto } from "@/api/planificacion.dto";
import type { LoteEntregaDto } from "@/api/escenarios.dto";
import { despachosPorAlmacen, despachosEnVentana, despachosConfirmados } from "./despachosAlmacen";

const inicio = Date.parse("2026-11-30T23:00:00Z");
const hora = (h: number) => new Date(inicio + h * 3_600_000).toISOString();
const parada = (orden: number, datos: Partial<ParadaResponseDto>): ParadaResponseDto => ({
  orden, tipo: "ENTREGA", pedidoId: "P" + orden, almacenId: null, x: 8, y: 14, paquetes: 2,
  llegada: hora(orden), fin: hora(orden + 0.1), cargaAntes: 2, cargaDespues: 0, ...datos,
});
const ruta: RutaResponseDto = { id: "R1", vehiculoId: "TM1", tipoVehiculo: "MOTORCYCLE", salida: hora(0),
  distanciaKm: 3, costo: 3, llegadaFinal: hora(8), paradas: [], almacenInicialId: "CENTRAL", planPersistedId: 1 };
const crear = (...paradas: ParadaResponseDto[]) => despachosPorAlmacen({ rutas: [{ ...ruta, paradas }], planificadoEn: hora(0) });
const recarga = (n: number, antes: number, extra: Partial<ParadaResponseDto> = {}) => parada(n, {
  tipo:"ALMACEN", pedidoId: null, almacenId: "EAST", cargaAntes: antes, cargaDespues: antes + 2, ...extra,
});
const enRuta = new Set(["TM1"]);

describe("despachos de almacenes a clientes", () => {
  it("usa la salida de la UT y el fin de la recarga, conserva cliente y lote", () => {
    const indice = crear(parada(1, {}), recarga(2, 0), parada(3, {}));
    expect(indice.get("CENTRAL")?.map(f => f.pedidoId)).toEqual(["P1"]);
    expect(indice.get("EAST")?.[0]).toMatchObject({ salida: Date.parse(hora(2.1)), pedidoId: "P3", paquetes: 2, x: 8, y: 14 });
  });
  it("omite entregas con carga mixta, trasvase o recarga sin hora de fin", () => {
    let indice = crear(recarga(1, 2), parada(2, {}), recarga(3, 0), parada(4, {}), parada(5, { tipo:"TRASVASE" }), parada(6, {}));
    expect(indice.get("EAST")?.map(f => f.pedidoId)).toEqual(["P4"]);
    indice = crear(recarga(1, 0, { fin: null }), parada(2, {}));
    expect(indice.size).toBe(0);
  });
  it("distingue el despacho futuro de una UT que ya salió y descarta proyecciones de ejecuciones cerradas", () => {
    const filas = crear(parada(1, {})).get("CENTRAL")!;
    const ventana = (h: number, activa: boolean, tipo: "transito" | "previstos", vehiculos = enRuta) =>
      despachosEnVentana(filas, Date.parse(hora(h)), activa, tipo, vehiculos);
    expect(ventana(-4, true, "previstos")).toHaveLength(1);
    expect(ventana(-4.01, true, "previstos")).toHaveLength(0);
    expect(ventana(0, true, "previstos")).toHaveLength(0);
    expect(ventana(0, true, "transito")).toHaveLength(1);
    expect(ventana(0.5, true, "transito", new Set())).toHaveLength(0);
    expect(ventana(1, true, "transito")).toHaveLength(0);
    expect(ventana(-1, false, "previstos")).toHaveLength(0);
  });
  it("solo acredita entregas confirmadas del mismo plan, parada, vehículo y pedido", () => {
    const indice = crear(parada(1, {}), recarga(2, 0), parada(3, {}));
    const lote: LoteEntregaDto = { pedidoId: "P1", rutaId: "R1", vehiculoId: "TM1", parada: 1, instante: hora(1.2),
      paquetes: 1, acumuladoPrevio: 0, completa: false, totalPedido: 2, planificadoEn: hora(0), planId: 1 };
    const datos = despachosConfirmados(indice, [lote, { ...lote, planId: 2 }, { ...lote, parada: 3, pedidoId: "P3" }], "CENTRAL");
    expect(datos.entregados).toHaveLength(1);
    expect(datos.entregados[0]).toMatchObject({ llegada: Date.parse(hora(1.2)), paquetes: 1 });
    expect(datos.sinOrigen).toBe(1);
  });
  it("conserva origen, coordenadas y hora al retirar el plan y no reasigna carga mixta", () => {
    const lote: LoteEntregaDto = { pedidoId: "P1", rutaId: "R1", vehiculoId: "TM1", parada: 1, instante: hora(1.2),
      paquetes: 1, acumuladoPrevio: 0, completa: false, totalPedido: 2, planificadoEn: hora(0), planId: 1,
      despacho: { almacenId: "EAST", salida: hora(0.3), x: 18, y: 22 } };
    const mezcla = { ...lote, despacho: { ...lote.despacho!, almacenId: null, salida: null } };
    expect(despachosConfirmados(new Map(), [lote], "EAST").entregados[0]).toMatchObject({
      x: 18, y: 22, salida: Date.parse(hora(0.3)), pedidoId: "P1", paquetes: 1,
    });
    expect(despachosConfirmados(crear(parada(1, {})), [lote, mezcla], "CENTRAL")).toEqual({ entregados: [], sinOrigen: 1 });
  });
});
