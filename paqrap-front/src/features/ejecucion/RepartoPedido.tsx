import { useMemo, useState } from "react";
import type { PlanResponseDto } from "@/api/planificacion.dto";
import { repartosDePedido, rutaDeProducto, type ProductoDelPlan } from "./repartoPedido";

const formato = new Intl.DateTimeFormat("es-PE", {
  timeZone: "America/Lima", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});
function hora(valor: string | null | undefined) {
  return valor && Number.isFinite(Date.parse(valor)) ? formato.format(new Date(valor)) : "Por confirmar";
}

export function RepartoPedido({ plan, pedidoId, producto, onElegir }: {
  plan: PlanResponseDto;
  pedidoId: string;
  producto?: ProductoDelPlan;
  onElegir: (producto?: ProductoDelPlan) => void;
}) {
  const entregas = useMemo(() => repartosDePedido(plan, pedidoId), [plan, pedidoId]);
  const rutaElegida = rutaDeProducto(plan, pedidoId, producto);
  return (
    <section className="mb-4 space-y-2 text-xs text-slate-300" aria-label="Reparto del pedido">
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-sm font-semibold text-white">Reparto del pedido</h4>
        {producto && <button type="button" onClick={() => onElegir()} className="text-orange-300 underline">Ver todas las rutas</button>}
      </div>
      {producto && !rutaElegida && <p role="status" className="text-amber-300">El plan cambió. Elige un paquete del reparto vigente.</p>}
      {entregas.length === 0
        ? <p className="text-slate-400">El plan vigente no tiene una entrega asignada a este pedido.</p>
        : <p className="text-slate-400">Cada parada numera sus paquetes del 1 al total asignado en este plan.</p>}
      {entregas.map(({ ruta, parada }) => (
        <div key={ruta.id + "/" + parada.orden} className="space-y-1 rounded-md border border-slate-700 bg-slate-900/60 p-2">
          <p className="font-medium text-white">{ruta.vehiculoId} · {ruta.id} · parada {parada.orden}</p>
          <p>{parada.paquetes} paq. · destino ({parada.x}, {parada.y})</p>
          <p>Salida {hora(ruta.salida)} · llegada {hora(parada.llegada)}</p>
          <ElegirPaquete cantidad={parada.paquetes} alElegir={(numero) => onElegir({
            rutaId: ruta.id, orden: parada.orden, numero, planificadoEn: plan.planificadoEn, planId: ruta.planPersistedId,
          })} />
          {rutaElegida === ruta.id && producto?.orden === parada.orden && (
            <p role="status" className="text-orange-300">Paquete {producto.numero} de esta parada seleccionado en el mapa.</p>
          )}
        </div>
      ))}
    </section>
  );
}

function ElegirPaquete({ cantidad, alElegir }: { cantidad: number; alElegir: (numero: number) => void }) {
  const [valor, setValor] = useState("1");
  const numero = Number(valor);
  const valido = Number.isInteger(numero) && numero >= 1 && numero <= cantidad;
  return (
    <form className="flex flex-wrap items-center gap-2 pt-1" onSubmit={(event) => {
      event.preventDefault();
      if (valido) alElegir(numero);
    }}>
      <label>Paquete <input type="number" min={1} max={cantidad} step={1} required value={valor}
        onChange={(event) => setValor(event.target.value)}
        className="ml-1 w-16 rounded border border-slate-600 bg-slate-900 px-1 py-1 text-white" /></label>
      <button type="submit" disabled={!valido} className="rounded border border-orange-400/60 px-2 py-1 text-orange-300 disabled:opacity-40">Ver ruta</button>
    </form>
  );
}
