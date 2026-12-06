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
  const unidad = criterio.startsWith("km") ? "km" : "min";
  return (
    <div className="mb-3 space-y-2">
      <label className="flex flex-wrap items-center justify-between gap-1 text-xs text-slate-400">
        Filtrar por km al destino
        <select className={campo} value={rango} onChange={e => cambiarRango(e.target.value)}>
          <option value="">Todas las distancias</option>
          {rangosKm.map(r => (
            <option value={r.desde} key={r.desde}>{r.desde} a menos de {r.hasta} km</option>
          ))}
        </select>
      </label>
      <details className="rounded-md border border-slate-800 px-2 py-1.5">
        <summary className="cursor-pointer text-xs text-slate-300">Buscar por distancia o tiempo{(desde || hasta) && " · activa"}</summary>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <select aria-label="Magnitud de búsqueda" className={campo + " col-span-2"} value={criterio}
            onChange={e => cambiarCriterio(e.target.value as Metrica)}>
            {Object.entries(metricas).map(([k, texto]) => <option key={k} value={k}>{texto}</option>)}
          </select>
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
