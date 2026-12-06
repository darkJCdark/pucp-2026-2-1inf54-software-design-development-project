import { useEffect, useMemo, useState } from "react";
import { AyudaFiltro } from "@/components/ui/AyudaFiltro";
import type { EntregasCuatroHorasDto } from "@/api/escenarios.dto";
import { escenariosService } from "@/services/escenarios.service";
import { filtrarEntregas, paginaEntregas, type PeriodoEntrega, type VistaEntrega } from "./entregasCuatroHoras";
import type { SeleccionLista } from "./ListaPedidosEjecucion";

const fecha = new Intl.DateTimeFormat("es-PE", {
  timeZone: "America/Lima", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false,
});
const TAM_PAGINA = 30;
const control = "min-w-0 rounded-md border border-slate-700 bg-[#11161d] px-2 py-1.5 text-xs text-slate-200";

interface Props {
  ejecucionId: number;
  activa: boolean;
  visible: boolean;
  onSeleccionar: (seleccion: SeleccionLista) => void;
}

export function EntregasCuatroHorasPanel({ ejecucionId, activa, visible, onSeleccionar }: Props) {
  const [datos, setDatos] = useState<EntregasCuatroHorasDto | null>(null);
  const [error, setError] = useState("");
  const [periodo, setPeriodo] = useState<PeriodoEntrega>("entregadas");
  const [vista, setVista] = useState<VistaEntrega>("pedidos");
  const [busqueda, setBusqueda] = useState("");
  const [pagina, setPagina] = useState(0);
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    if (!visible) return;
    const abortar = new AbortController();
    let temporizador: number | undefined;
    async function cargar() {
      try {
        const resultado = await escenariosService.entregasCuatroHoras(ejecucionId, abortar.signal);
        if (!abortar.signal.aborted) {
          setDatos(resultado);
          setError("");
        }
      } catch (e) {
        if (!abortar.signal.aborted) setError(e instanceof Error ? e.message : "No se pudo consultar la ventana.");
      } finally {
        // Una sola solicitud a la vez, exclusivamente con este filtro abierto.
        if (activa && !abortar.signal.aborted) temporizador = window.setTimeout(cargar, 2000);
      }
    }
    void cargar();
    return () => {
      abortar.abort();
      window.clearTimeout(temporizador);
    };
  }, [ejecucionId, activa, visible, intento]);

  const filas = useMemo(() => datos ? filtrarEntregas(datos, periodo, vista, busqueda) : [],
    [datos, periodo, vista, busqueda]);
  const { actual, ultima, items, total } = paginaEntregas(filas, vista, pagina, TAM_PAGINA);
  const paquetes = vista === "paquetes";

  return (
    <section aria-label="Entregas de cuatro horas" className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <select className={control} value={periodo} aria-label="Ventana de entregas"
          onChange={e => { setPeriodo(e.target.value as PeriodoEntrega); setPagina(0); }}>
          <option value="entregadas">Últimas 4 horas</option>
          <option value="previstas">Próximas 4 horas</option>
        </select>
        <select className={control} value={vista} aria-label="Filtrar pedidos o paquetes"
          onChange={e => { setVista(e.target.value as VistaEntrega); setPagina(0); }}>
          <option value="pedidos">Pedidos completos</option>
          <option value="paquetes">Paquetes individuales</option>
        </select>
        <AyudaFiltro etiqueta="ventana y tipo de entrega">
          {`${periodo === "entregadas" ? "Últimas 4 h: entregas confirmadas" : "Próximas 4 h: entregas previstas por el plan"}, según el reloj de esta ejecución. ${paquetes ? "Cada fila representa un paquete, incluso si el pedido se entrega por partes." : "Un pedido cuenta en la ventana en que se entrega su último paquete."}`}
        </AyudaFiltro>
      </div>
      <input className={`${control} w-full`} type="search" aria-label="Buscar en las entregas de cuatro horas"
        placeholder="Buscar por pedido o vehículo" value={busqueda}
        onChange={e => { setBusqueda(e.target.value); setPagina(0); }} />
      {error ? <div role="alert" className="text-xs text-amber-300">{error} <button type="button" className="underline"
        onClick={() => setIntento(i => i + 1)}>Reintentar</button></div>
      : !datos ? <p role="status" className="text-xs text-slate-400">Consultando entregas…</p>
      : !datos.detalleDisponible ? <p className="text-xs text-amber-300">El detalle de entregas de esta ejecución no está disponible.</p>
      : <>
        <p className="text-[11px] text-slate-400">
          Reloj de la ejecución · {fecha.format(Date.parse(datos.instante))} (Lima)
        </p>
        <p className="text-xs font-semibold text-slate-200">
          {paquetes ? `${total} ${total === 1 ? "paquete" : "paquetes"} en ${filas.length} ${filas.length === 1 ? "reparto" : "repartos"}`
            : `${filas.length} ${filas.length === 1 ? "pedido completo" : "pedidos completos"}`}
          {" · "}{periodo === "entregadas" ? "Entregas confirmadas" : "Plan vigente"}
        </p>
        {filas.length === 0 && <p className="text-xs text-slate-400">Sin coincidencias en esta ventana.</p>}
        <ul className="max-h-64 space-y-1 overflow-y-auto">
          {items.map(({ lote, numero }) =>
            <li key={`${lote.pedidoId}:${lote.vehiculoId}:${lote.rutaId}:${lote.parada}:${lote.instante}:${numero ?? 0}`}>
              <button type="button" onClick={() => onSeleccionar({
                tipo: "PEDIDO", id: lote.pedidoId,
                rutaProducto: periodo === "previstas" && numero !== null ? {
                  rutaId: lote.rutaId, orden: lote.parada, numero, planificadoEn: lote.planificadoEn, planId: lote.planId,
                } : undefined,
              })}
                className="w-full rounded border border-slate-800 bg-[#11161d] p-2 text-left hover:border-orange-500/60">
                <div className="flex flex-wrap justify-between gap-1 text-xs">
                  <span className="font-mono text-white">{lote.pedidoId}{numero !== null && ` · paquete ${numero}/${lote.paquetes}`}</span>
                  <span className="text-slate-300">{fecha.format(Date.parse(lote.instante))}</span>
                </div>
                <p className="text-[11px] text-slate-400">
                  {paquetes ? "Paquete del reparto" : `${lote.totalPedido} paq. en el pedido`}
                  {" · "}{lote.vehiculoId} · {lote.rutaId} · parada {lote.parada}
                </p>
              </button>
            </li>)}
        </ul>
        {ultima > 0 && <div className="flex items-center justify-between text-xs text-slate-300">
          <button className={control} type="button" disabled={actual === 0} onClick={() => setPagina(actual - 1)}>Anterior</button>
          <span>{actual + 1} / {ultima + 1}</span>
          <button className={control} type="button" disabled={actual === ultima} onClick={() => setPagina(actual + 1)}>Siguiente</button>
        </div>}
      </>}
    </section>
  );
}
