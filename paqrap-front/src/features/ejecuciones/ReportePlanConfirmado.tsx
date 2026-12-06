import { useEffect, useState } from "react";
import type { PlanConfirmadoDto } from "@/api/resultados.dto";
import { mensajeDeError } from "@/lib/api-error";
import { ApiError } from "@/services/api";
import { resultadosService } from "@/services/resultados.service";

const fechaHora = new Intl.DateTimeFormat("es-PE", {
  timeZone: "America/Lima", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});
type Consulta = { estado: "cargando" } | { estado: "error"; mensaje: string } | { estado: "vacio" }
  | { estado: "listo"; plan: PlanConfirmadoDto };

export function ReportePlanConfirmado({ ejecucionId }: { ejecucionId: number }) {
  const [abierto, setAbierto] = useState(false);
  return (
    <section className="mt-5 rounded-lg border border-slate-700">
      <button type="button" aria-expanded={abierto} onClick={() => setAbierto(!abierto)}
        className="flex w-full justify-between gap-3 rounded-lg px-4 py-3 text-left text-sm font-medium hover:bg-slate-800">
        Última planificación confirmada <span aria-hidden="true">{abierto ? "−" : "+"}</span>
      </button>
      {abierto && <ConsultaPlan key={ejecucionId} ejecucionId={ejecucionId} />}
    </section>
  );
}

function ConsultaPlan({ ejecucionId }: { ejecucionId: number }) {
  const [consulta, setConsulta] = useState<Consulta>({ estado: "cargando" });
  useEffect(() => {
    const controlador = new AbortController();
    void resultadosService.planConfirmado(ejecucionId, controlador.signal)
      .then((plan) => { if (!controlador.signal.aborted) setConsulta({ estado: "listo", plan }); })
      .catch((error) => {
        if (controlador.signal.aborted) return;
        setConsulta(error instanceof ApiError && error.status === 404 ? { estado: "vacio" } :
          { estado: "error", mensaje: mensajeDeError(error, "No se pudo consultar el plan guardado.") });
      });
    return () => controlador.abort();
  }, [ejecucionId]);
  return (
    <div className="space-y-2 border-t border-slate-800 px-4 py-3 text-xs text-slate-300">
      {consulta.estado === "cargando" && <p role="status">Consultando el plan guardado…</p>}
      {consulta.estado === "error" && <p role="alert">{consulta.mensaje}</p>}
      {consulta.estado === "vacio" && <p>Esta ejecución no tiene un plan confirmado guardado.</p>}
      {consulta.estado === "listo" && <ContenidoPlan plan={consulta.plan} />}
    </div>
  );
}

export function ContenidoPlan({ plan }: { plan: PlanConfirmadoDto }) {
  return <>
    <p className="text-sm font-medium text-white">Plan #{plan.planId} · {plan.factible ? "Factible" : "Con restricciones incumplidas"}</p>
    <p>{plan.rutas.length} rutas · {plan.distanciaKm.toFixed(2)} km planificados · S/ {plan.costo.toFixed(2)}</p>
    {plan.rutas.length > 0 && <p className="text-slate-400">Abre una ruta para ver las entregas y visitas a almacén guardadas. Horarios de Lima.</p>}
    {plan.rutas.map((ruta) => (
      <DetalleRuta key={ruta.id} ruta={ruta} />
    ))}
  </>;
}

function DetalleRuta({ ruta }: { ruta: PlanConfirmadoDto["rutas"][number] }) {
  const [abierta, setAbierta] = useState(false);
  return <div className="rounded-md bg-slate-800/60 p-2">
    <button type="button" aria-expanded={abierta} onClick={() => setAbierta(!abierta)}
      className="flex w-full flex-wrap justify-between gap-x-3 text-left text-slate-200">
      <span>{ruta.vehiculoId} · {ruta.id}</span><span>{ruta.distanciaKm.toFixed(2)} km · {ruta.paradas.length} paradas guardadas</span>
    </button>
    {abierta && <div className="mt-2"><p>Salida {fechaHora.format(new Date(ruta.salida))}</p>
      <ol className="mt-1 space-y-1">
        {ruta.paradas.map((p) => <li key={p.orden} className="border-l border-slate-600 pl-2">
          {p.orden}. {p.pedidoId ? `Pedido ${p.pedidoId} · ${p.paquetes} paq.` : `Almacén ${p.almacenId ?? "—"}`} · ({p.x}, {p.y})
          {p.llegada && ` · llegada ${fechaHora.format(new Date(p.llegada))}`}
        </li>)}
      </ol></div>}
  </div>;
}
