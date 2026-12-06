import { useEffect, useId, useRef, type ReactNode } from "react";
import { AlertTriangle, CheckCircle2, ChevronDown, Menu } from "lucide-react";

import { cn } from "@/lib/utils";

import {
  resumenAlertas,
  teclaCierraPanel,
} from "./barraEstadoMapa.logica";

export type TonoEstado =
  | "activo"
  | "pausado"
  | "inicial"
  | "terminado"
  | "error";

interface BarraEstadoMapaProps {
  /** Ejemplo: "Simulación #30". */
  titulo: string;
  /** Ejemplo: "En ejecución". */
  estadoTexto: string;
  estadoTono: TonoEstado;
  pendientes: number;
  vencidos: number;
  entregados: number;
  alertas: number;
  colapso: boolean;
  /** Franja de tiempos de la ejecución. */
  tiempos: ReactNode;
  abierto: boolean;
  onCambiarAbierto: (abierto: boolean) => void;
  /** Abre el panel directamente en las alertas. */
  onAbrirAlertas: () => void;
  /** Las tarjetas desplegables (acordeón). */
  children: ReactNode;
}

const COLOR_PUNTO: Record<TonoEstado, string> = {
  activo: "bg-green-500",
  pausado: "bg-amber-400",
  inicial: "bg-sky-400",
  terminado: "bg-slate-400",
  error: "bg-red-500",
};

/** Un único control deja libre el mapa y conserva la selección de las listas. */
export function BarraEstadoMapa({
  titulo,
  estadoTexto,
  estadoTono,
  pendientes,
  vencidos,
  entregados,
  alertas,
  colapso,
  tiempos,
  abierto,
  onCambiarAbierto,
  onAbrirAlertas,
  children,
}: BarraEstadoMapaProps) {
  const idPanel = useId();
  const botonPanel = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!abierto) {
      return;
    }

    function alPulsar(evento: KeyboardEvent) {
      if (!evento.defaultPrevented && teclaCierraPanel(evento.key, abierto) &&
          !document.querySelector('[role="dialog"], dialog[open]')) {
        onCambiarAbierto(false);
        botonPanel.current?.focus();
      }
    }

    document.addEventListener("keydown", alPulsar);

    return () => document.removeEventListener("keydown", alPulsar);
  }, [abierto, onCambiarAbierto]);

  const resumen = resumenAlertas(alertas, colapso);

  return (
    <div className="pointer-events-none absolute left-3 top-3 z-50 flex max-h-[calc(100%-6rem)] w-[min(430px,calc(100%-1.5rem))] flex-col items-start gap-2">
      <button
        ref={botonPanel}
        type="button"
        onClick={() => onCambiarAbierto(!abierto)}
        aria-expanded={abierto}
        aria-controls={idPanel}
        aria-label={abierto ? "Compactar paneles" : "Paneles"}
        aria-describedby={`${idPanel}-tiempos${!abierto && resumen.tono !== "ok" ? ` ${idPanel}-alerta` : ""}`}
        title={abierto ? "Compactar todos los paneles" : `Mostrar los paneles del mapa · ${titulo} · ${estadoTexto}`}
        className={cn(
          "pointer-events-auto flex min-h-10 max-w-full shrink-0 flex-wrap items-center gap-x-2 gap-y-0.5 py-1 text-left rounded-xl border bg-[#11161d] px-3.5 text-sm font-semibold text-white shadow-lg hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-orange-400",
          abierto ? "border-orange-500" : "border-slate-600",
        )}
      >
        <Menu aria-hidden="true" className="size-4 text-orange-400" />
        {abierto ? "Compactar paneles" : "Paneles"}
        {!abierto && resumen.tono !== "ok" && (
          <span id={`${idPanel}-alerta`} className={cn("inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs",
            colapso ? "bg-red-950 text-red-300" : "bg-amber-950 text-amber-300")}>
            <AlertTriangle aria-hidden="true" className="size-3.5" />{resumen.texto}
          </span>
        )}
        <span id={`${idPanel}-tiempos`} className="border-l border-slate-700 pl-2">{tiempos}</span>
        <ChevronDown aria-hidden="true" className={cn("size-4 text-slate-400", abierto && "rotate-180")} />
      </button>

      <div id={idPanel} hidden={!abierto} className="pointer-events-auto min-h-0 w-full overflow-y-auto overscroll-contain">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <div className="flex h-10 items-center gap-2 rounded-xl border border-slate-700 bg-[#11161d]/97 px-3.5 text-sm shadow-2xl">
            <span className={cn("size-2.5 rounded-full", COLOR_PUNTO[estadoTono])} />
            <span className="font-semibold text-white">{titulo}</span>
            <span className="text-slate-400">— {estadoTexto}</span>
          </div>

          <button
            type="button"
            onClick={onAbrirAlertas}
            title="Ver alertas"
            className={cn(
              "flex h-10 items-center gap-2 rounded-xl border bg-[#11161d]/97 px-3.5 text-sm font-semibold shadow-2xl hover:bg-slate-800",
              resumen.tono === "ok" && "border-slate-700 text-green-400",
              resumen.tono === "aviso" && "border-amber-500 text-amber-300",
              resumen.tono === "colapso" && "border-red-500 text-red-300",
            )}
          >
            {resumen.tono === "ok" ? (
              <CheckCircle2 className="size-4" />
            ) : (
              <AlertTriangle className="size-4" />
            )}
            {resumen.texto}
          </button>
        </div>

        <div className="mb-2 flex flex-wrap items-stretch gap-2 [&_p]:whitespace-normal">
          <Contador
            valor={pendientes}
            etiqueta="Pendientes"
            ayuda="Pedidos pendientes de entrega"
          />
          <Contador
            valor={vencidos}
            etiqueta="Vencidos"
            ayuda="Pedidos vencidos sin entregar"
            alerta={vencidos > 0}
          />
          <Contador
            valor={entregados}
            etiqueta="Entregados"
            ayuda="Pedidos ya entregados"
          />
        </div>

        {children}
      </div>
    </div>
  );
}

function Contador({
  valor,
  etiqueta,
  ayuda,
  alerta = false,
}: {
  valor: number;
  etiqueta: string;
  ayuda: string;
  alerta?: boolean;
}) {
  return (
    <div
      title={ayuda}
      className="flex items-baseline gap-1.5 rounded-xl border border-slate-700 bg-[#11161d]/97 px-3.5 py-1.5 shadow-2xl"
    >
      <span
        className={cn(
          "text-xl font-bold leading-none tabular-nums",
          alerta ? "text-red-400" : "text-white",
        )}
      >
        {valor}
      </span>
      <span className="text-xs text-slate-400">{etiqueta}</span>
    </div>
  );
}
