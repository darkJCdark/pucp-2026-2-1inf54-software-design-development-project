import { describe, expect, it } from "vitest";
import {
  mesInicialAutomatico, periodoDesdeArchivoVentas, periodosAdmitidos,
  periodosRequeridos, seleccionarArchivosMensuales,
} from "./periodos";

const venta = (mes: string) => new File([mes], `ventas.${mes}.txt`);
const abril = venta("202604");
const mayo = venta("202605");
const junio = venta("202606");

function elegir(anteriores: File[], nuevos: File[], accion: "agregar" | "reemplazar") {
  return seleccionarArchivosMensuales(anteriores, nuevos, accion, periodoDesdeArchivoVentas, "ventas.202604.txt");
}

describe("selección de ventas", () => {
  it("reemplazar el archivo de abril por mayo cambia también el inicio propuesto", () => {
    const elegidos = elegir([abril], [mayo], "reemplazar");
    expect(elegidos).toEqual([mayo]);
    expect(mesInicialAutomatico(elegidos, "2026-04-01T00:00", true)).toBe("2026-05");
  });

  it("agregar conserva ambos meses y mantiene el primer mes como inicio", () => {
    const elegidos = elegir([abril], [mayo], "agregar");
    expect(elegidos).toEqual([abril, mayo]);
    expect(mesInicialAutomatico(elegidos, "2026-04-01T00:00", true)).toBe("2026-04");
  });

  it("permite escoger dos meses juntos o en orden inverso", () => {
    expect(elegir([abril], [junio, mayo], "reemplazar")).toEqual([mayo, junio]);
    expect(elegir([mayo], [abril], "agregar")).toEqual([abril, mayo]);
    expect(() => elegir([], [abril, junio], "reemplazar")).toThrow(/consecutivos/);
  });

  it("si abril ya está cargado, agregar solo ventas de mayo respeta la fecha manual del 29 de abril", () => {
    expect(mesInicialAutomatico([mayo], "2026-04-29T19:45", false)).toBeNull();
    expect(periodosRequeridos("SIMULACION_5D", "2026-04-29T19:45")).toEqual(["2026-04", "2026-05"]);
  });

  it("distingue el mes obligatorio del segundo mes opcional de Colapso, incluso al cambiar de año", () => {
    expect(periodosRequeridos("COLAPSO", "2026-12-01T00:00")).toEqual(["2026-12"]);
    expect(periodosAdmitidos("COLAPSO", "2026-12-01T00:00")).toEqual(["2026-12", "2027-01"]);
  });

  it("respeta el fin exclusivo de 5D igual que el backend", () => {
    expect(periodosAdmitidos("SIMULACION_5D", "2026-04-26T00:00")).toEqual(["2026-04"]);
    expect(periodosAdmitidos("SIMULACION_5D", "2026-04-26T00:01")).toEqual(["2026-04", "2026-05"]);
  });
});
