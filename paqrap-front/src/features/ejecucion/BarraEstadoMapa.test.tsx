import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { EscenarioResponseDto } from "@/api/escenarios.dto";
import { FranjaTiempos } from "./BloqueTiempos";
import { BarraEstadoMapa } from "./BarraEstadoMapa";
import { resumenAlertas, teclaCierraPanel } from "./barraEstadoMapa.logica";

function renderizar(abierto: boolean, alertas = 0, colapso = false) {
  return renderToStaticMarkup(
    <BarraEstadoMapa
      titulo="Simulación #30"
      estadoTexto="En ejecución"
      estadoTono="activo"
      pendientes={4}
      vencidos={0}
      entregados={26}
      alertas={alertas}
      colapso={colapso}
      tiempos={<span>franja-de-tiempos</span>}
      abierto={abierto}
      onCambiarAbierto={vi.fn()}
      onAbrirAlertas={vi.fn()}
    >
      <p>tarjetas-del-panel</p>
    </BarraEstadoMapa>,
  );
}

describe("resumenAlertas", () => {
  it("muestra 'Sin alertas' cuando no hay ninguna", () => {
    expect(resumenAlertas(0, false)).toEqual({ tono: "ok", texto: "Sin alertas" });
  });

  it("cuenta las alertas con singular y plural", () => {
    expect(resumenAlertas(1, false)).toEqual({ tono: "aviso", texto: "1 alerta" });
    expect(resumenAlertas(2, false)).toEqual({ tono: "aviso", texto: "2 alertas" });
  });

  it("el colapso tiene prioridad sobre las alertas", () => {
    expect(resumenAlertas(3, true)).toEqual({ tono: "colapso", texto: "Colapso registrado" });
  });
});

describe("teclaCierraPanel", () => {
  it("Esc cierra solo si el panel está abierto", () => {
    expect(teclaCierraPanel("Escape", true)).toBe(true);
    expect(teclaCierraPanel("Escape", false)).toBe(false);
    expect(teclaCierraPanel("Enter", true)).toBe(false);
  });
});

describe("BarraEstadoMapa", () => {
  it("muestra escenario, estado, contadores, alertas y tiempos al expandir", () => {
    const html = renderizar(true);
    expect(html).toContain("Simulación #30");
    expect(html).toContain("En ejecución");
    expect(html).toContain("Pendientes");
    expect(html).toContain("Vencidos");
    expect(html).toContain("Entregados");
    expect(html).toContain("Sin alertas");
    expect(html).toContain("franja-de-tiempos");
  });

  it("con el panel plegado oculta las tarjetas sin quitarlas (conserva su estado)", () => {
    const plegado = renderizar(false);
    expect(plegado).toContain("tarjetas-del-panel");
    expect(plegado).toContain('aria-expanded="false"');
    const [control, panel] = plegado.split('hidden=""');
    expect(control).toContain("Paneles");
    expect(control.match(/<button\b/g)).toHaveLength(1);
    expect(control).toContain("franja-de-tiempos");
    expect(panel).not.toContain("franja-de-tiempos");
    expect(panel).toContain("tarjetas-del-panel");
  });

  it("con el panel abierto muestra las tarjetas", () => {
    const abierto = renderizar(true);
    expect(abierto).toContain('aria-expanded="true"');
    expect(abierto).toContain("Compactar paneles");
    expect(abierto).not.toContain(' hidden=""');
  });

  it("avisa las alertas y el colapso en el botón", () => {
    expect(renderizar(false, 2).split("</button>")[0]).toContain("2 alertas");
    expect(renderizar(false, 0, true).split("</button>")[0]).toContain("Colapso registrado");
  });
});

it("compacta los cuatro tiempos de simulación y los dos de operación en hora de Lima", () => {
  const instante = "2026-10-01T23:15:00Z";
  const escenario: EscenarioResponseDto = {
    id: 7, tipo: "FIVE_DAY", estado: "COMPLETED", factorAceleracion: 160,
    inicioSimulado: "2026-10-01T05:00:00Z", instanteSimulado: instante,
    finSimulado: instante, colapsoEn: null,
    inicioReal: "2026-12-06T19:00:00Z", finReal: "2026-12-06T19:45:00Z",
  };
  const render = (tipo: EscenarioResponseDto["tipo"]) => renderToStaticMarkup(
    <FranjaTiempos escenario={{ ...escenario, tipo }} instante={instante} compacta />,
  );
  const simulacion = render("FIVE_DAY");
  for (const texto of ["Simulada", "18:15", "18h 15m", "Real", "14:45", "45m 00s"]) {
    expect(simulacion).toContain(texto);
  }
  expect(render("COLLAPSE")).toBe(simulacion);
  const operacion = render("DAY_TO_DAY");
  expect(operacion).toContain("Operación");
  expect(operacion).toContain("18:15");
  expect(operacion).not.toContain("14:45");
});
