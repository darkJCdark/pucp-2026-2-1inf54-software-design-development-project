import { useId } from "react";
import { AyudaFiltro } from "@/components/ui/AyudaFiltro";
import { metricas, rangosKm, type Metrica } from "./consultaFlota";

const campo = "min-w-0 rounded-md border border-slate-700 bg-[#11161d] px-2 py-1.5 text-xs text-slate-200";

interface Props {
  rango: string;
  cambiarRango: (rango: string) => void;
  criterio: Metrica;
  cambiarCriterio: (criterio: Metrica) => void;
  desde: string;
  hasta: string;
  cambiarDesde: (valor: string) => void;
  cambiarHasta: (valor: string) => void;
}

/** El filtro permanece al cambiar la búsqueda, el orden o la pestaña. Los límites de búsqueda son inclusivos. */
export function ControlesDistanciaVehiculos({
  rango, cambiarRango, criterio, cambiarCriterio, desde, hasta, cambiarDesde, cambiarHasta,
}: Props) {
  const idRango = useId();
  const unidad = criterio.startsWith("km") ? "km" : "min";
  return (
    <div className="mb-3 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-1 text-xs text-slate-400">
        <span className="inline-flex items-center gap-0.5">
          <label htmlFor={idRango}>Km a la próxima parada</label>
          <AyudaFiltro etiqueta="rango de kilómetros">Kilómetros que faltan para la próxima parada. El rango de 20 a menos de 40 km incluye 20 y excluye 40.</AyudaFiltro>
        </span>
        <select id={idRango} className={campo} value={rango} onChange={e => cambiarRango(e.target.value)}>
          <option value="">Todas las distancias</option>
          {rangosKm.map(r => (
            <option value={r.desde} key={r.desde}>{r.desde} a menos de {r.hasta} km</option>
          ))}
        </select>
      </div>
      <details className="rounded-md border border-slate-800 px-2 py-1.5">
        <summary className="cursor-pointer text-xs text-slate-300">Buscar por distancia o tiempo{(desde || hasta) && " · activa"}</summary>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <div className="col-span-2 flex items-center gap-1">
            <select aria-label="Magnitud de búsqueda" className={campo + " flex-1"} value={criterio}
              onChange={e => cambiarCriterio(e.target.value as Metrica)}>
              {Object.entries(metricas).map(([k, texto]) => <option key={k} value={k}>{texto}</option>)}
            </select>
            <AyudaFiltro etiqueta="búsqueda por distancia o tiempo">Elige qué medir e indica un mínimo, un máximo o ambos. Los límites se incluyen y se combinan con el rango a la próxima parada.</AyudaFiltro>
          </div>
          <input type="number" min="0" step="any" className={campo} value={desde}
            onChange={e => cambiarDesde(e.target.value)} aria-label={`Desde (${unidad})`} placeholder={`Desde (${unidad})`} />
          <input type="number" min="0" step="any" className={campo} value={hasta}
            onChange={e => cambiarHasta(e.target.value)} aria-label={`Hasta (${unidad})`} placeholder={`Hasta (${unidad})`} />
        </div>
        {desde && hasta && Number(desde) > Number(hasta) &&
          <p role="status" className="mt-1 text-xs text-amber-300">El mínimo supera el máximo.</p>}
      </details>
    </div>
  );
}
