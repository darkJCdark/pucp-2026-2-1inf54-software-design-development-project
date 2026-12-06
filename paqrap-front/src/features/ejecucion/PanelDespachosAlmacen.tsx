import { useEffect, useMemo, useState } from "react";
import type { EntregasCuatroHorasDto } from "@/api/escenarios.dto";
import { escenariosService } from "@/services/escenarios.service";
import { despachosConfirmados, despachosEnVentana, type Despacho } from "./despachosAlmacen";
import type { SeleccionLista } from "./ListaPedidosEjecucion";

const formato = new Intl.DateTimeFormat("es-PE", { timeZone: "America/Lima", day: "2-digit", month: "2-digit",
  hour: "2-digit", minute: "2-digit", hour12: false });
const VACIO: Despacho[] = [];
type Modo = "transito" | "previstos" | "entregados";
interface Props {
  almacenId: string; ejecucionId: number; ahora: number; activa: boolean; visible: boolean;
  porAlmacen: ReadonlyMap<string, Despacho[]>; enRuta: ReadonlySet<string>; clientes: ReadonlyMap<string, string>;
  onSeleccionar: (seleccion: SeleccionLista) => void;
}

export function DespachosAlmacen({ almacenId, ejecucionId, ahora, activa, visible, porAlmacen, enRuta, clientes, onSeleccionar }: Props) {
  const [modo, setModo] = useState<Modo>("transito");
  const [pagina, setPagina] = useState(0);
  const [confirmadas, setConfirmadas] = useState<EntregasCuatroHorasDto | null>(null);
  const [error, setError] = useState("");
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    if (!visible || modo !== "entregados") return;
    const abortar = new AbortController();
    let timer: number | undefined;
    async function leer() {
      try {
        const respuesta = await escenariosService.entregasCuatroHoras(ejecucionId, abortar.signal);
        if (!abortar.signal.aborted) { setConfirmadas(respuesta); setError(""); }
      } catch {
        if (!abortar.signal.aborted) setError("No se pudieron consultar las entregas confirmadas.");
      } finally {
        if (activa && !abortar.signal.aborted) timer = window.setTimeout(leer, 5000);
      }
    }
    void leer();
    return () => { abortar.abort(); window.clearTimeout(timer); };
  }, [ejecucionId, visible, modo, activa, intento]);

  const historico = useMemo(() => modo === "entregados" && confirmadas?.detalleDisponible
    ? despachosConfirmados(porAlmacen, confirmadas.entregadas, almacenId) : null, [modo, confirmadas, porAlmacen, almacenId]);
  const filas = modo === "entregados" ? historico?.entregados ?? VACIO
    : despachosEnVentana(porAlmacen.get(almacenId) ?? VACIO, ahora, activa, modo, enRuta);
  const pedidos = new Set(filas.map(f => f.pedidoId)).size;
  const paquetes = filas.reduce((n, f) => n + f.paquetes, 0);
  const paginaReal = Math.min(pagina, Math.max(0, Math.ceil(filas.length / 20) - 1));
  const historialListo = modo !== "entregados" || (Boolean(historico) && !error);
  return <section className="mt-3 space-y-2 rounded-md bg-slate-900 p-2 text-xs">
    <label className="block text-slate-300">Pedidos despachados a clientes
      <select className="mt-1 block w-full rounded border border-slate-700 bg-slate-800 p-1.5 text-white"
        value={modo} onChange={e => { setModo(e.target.value as Modo); setPagina(0); }}>
        <option value="transito">En tránsito según el plan</option>
        <option value="previstos">Salidas en las próximas 4 h</option>
        <option value="entregados">Entregas confirmadas en las últimas 4 h</option>
      </select>
    </label>
    {modo === "entregados" && <>
      {error ? <p role="alert" className="text-orange-300">{error} <button type="button" className="underline" onClick={() => setIntento(i => i + 1)}>Reintentar</button></p>
        : !confirmadas ? <p>Consultando entregas…</p> : !confirmadas.detalleDisponible ? <p>Historial de entregas no disponible.</p>
        : <p className="text-slate-400">Confirmadas hasta {formato.format(new Date(confirmadas.instante))} (Lima).
          {historico && historico.sinOrigen > 0 && ` En la ejecución hay ${historico.sinOrigen} paquetes confirmados sin un único almacén de salida verificable.`}</p>}
    </>}
    {historialListo && <>
      <p className="text-slate-300">{pedidos} {pedidos === 1 ? "pedido" : "pedidos"} · {paquetes} {paquetes === 1 ? "paquete" : "paquetes"}</p>
      {filas.length === 0 && <p className="text-slate-400">Sin despachos atribuibles a este almacén en la ventana.</p>}
      {filas.slice(paginaReal * 20, (paginaReal + 1) * 20).map(fila => <div key={`${fila.planId ?? fila.planificadoEn}-${fila.rutaId}-${fila.orden}-${fila.llegada}`} className="rounded bg-slate-800/70 p-2">
        <button type="button" className="font-medium text-orange-300 underline" onClick={() => onSeleccionar({ tipo: "PEDIDO", id: fila.pedidoId })}>{fila.pedidoId}</button>
        <span> · {fila.paquetes} paq.</span>
        <p>Destino ({fila.x}, {fila.y}){clientes.get(fila.pedidoId) && ` · Cliente ${clientes.get(fila.pedidoId)}`}</p>
        <button type="button" className="text-orange-300 underline" onClick={() => onSeleccionar({ tipo: "VEHICULO", id: fila.vehiculoId })}>UT {fila.vehiculoId}</button> · Ruta {fila.rutaId}
        <p className="text-slate-400">Salida prevista {formato.format(fila.salida)} · {modo === "entregados" ? "Entregado" : "Entrega prevista"} {formato.format(fila.llegada)}</p>
      </div>)}
      {filas.length > 20 && <div className="flex items-center justify-between">
        <button type="button" disabled={!paginaReal} onClick={() => setPagina(paginaReal - 1)}>Anterior</button>
        <span>{paginaReal + 1} / {Math.ceil(filas.length / 20)}</span>
        <button type="button" disabled={20 * (paginaReal + 1) >= filas.length} onClick={() => setPagina(paginaReal + 1)}>Siguiente</button>
      </div>}
    </>}
  </section>;
}
