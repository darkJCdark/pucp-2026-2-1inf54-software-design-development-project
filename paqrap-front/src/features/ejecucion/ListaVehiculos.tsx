import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownUp, Search, Truck } from "lucide-react";

import type { MonitoreoResponseDto } from "@/api/monitoreo.dto";
import type { PlanResponseDto } from "@/api/planificacion.dto";
import type { TipoVehiculoResponseDto } from "@/api/flota.dto";
import { AyudaFiltro } from "@/components/ui/AyudaFiltro";
import { Card } from "@/components/ui/card";
import { useUmbralesEjecucion } from "@/context/ConfiguracionContext";
import { nivelSemaforo, type NivelSemaforo } from "@/features/configuracion/semaforo";

import { calcularDistancias } from "./distanciasVehiculo";
import { compararUnidades, cumpleBusqueda, cumpleRango, metricas, rangosKm, type Metrica, type OrdenFlota } from "./consultaFlota";
import { ControlesDistanciaVehiculos } from "./ListaDistanciasVehiculos";

import type { SeleccionLista } from "./ListaPedidosEjecucion";

interface ListaVehiculosProps {
  monitoreo: MonitoreoResponseDto;
  ejecucionId: number;
  tiposFlota: TipoVehiculoResponseDto[];
  plan: PlanResponseDto | null;
  seleccionId?: string | null;
  onSeleccionar: (seleccion: SeleccionLista) => void;
}

function leerRango(clave: string) {
  try {
    const guardado = sessionStorage.getItem(clave) ?? "";
    return rangosKm.some(r => String(r.desde) === guardado) ? guardado : "";
  } catch {
    return "";
  }
}

export function ListaVehiculos({
  monitoreo,
  ejecucionId,
  tiposFlota,
  plan,
  seleccionId,
  onSeleccionar,
}: ListaVehiculosProps) {
  const [busqueda, setBusqueda] = useState("");
  const [orden, setOrden] = useState<OrdenFlota>("ocupacion");
  const [ascendente, setAscendente] = useState(false);
  const [criterio, setCriterio] = useState<Metrica>("kmAlDestino");
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const claveRango = `paqrap:ejecucion:${ejecucionId}:rango-flota`;
  const [rango, setRango] = useState(() => leerRango(claveRango));
  function cambiarRango(valor: string) {
    setRango(valor);
    try {
      if (valor) sessionStorage.setItem(claveRango, valor);
      else sessionStorage.removeItem(claveRango);
    } catch { /* El estado del panel sigue funcionando si no se permite almacenamiento. */ }
  }
  const { umbrales: configuracion } = useUmbralesEjecucion();

  const capacidades = useMemo(
    () => new Map(tiposFlota.map((tipo) => [tipo.tipo, tipo.capacidadPaquetes])),
    [tiposFlota],
  );

  const rutasPorVehiculo = useMemo(() => new Map((plan?.rutas ?? []).map(ruta => {
    let entregas = 0, paquetes = 0;
    for (const parada of ruta.paradas) {
      if (parada.tipo === "ENTREGA") {
        entregas++;
        paquetes += parada.paquetes;
      }
    }
    return [ruta.vehiculoId, { ruta, entregas, paquetes }] as const;
  })), [plan]);

  const unidades = useMemo(() => {
    const ahora = Date.parse(monitoreo.instante);
    return monitoreo.vehiculos.map(vehiculo => {
      const capacidad = capacidades.get(vehiculo.tipo) ?? 0;
      const ocupacion = capacidad ? vehiculo.cargaActual * 100 / capacidad : 0;
      const datos = rutasPorVehiculo.get(vehiculo.id);
      const ruta = datos?.ruta;
      const distancias = vehiculo.estado === "IN_ROUTE" && vehiculo.motivoDetencion !== "AVERIA"
        && vehiculo.motivoDetencion !== "MANTENIMIENTO"
        ? calcularDistancias(ruta, ahora, monitoreo.almacenes, vehiculo.origenTrayecto) : null;
      return { vehiculo, capacidad, ocupacion, ruta, distancias, entregas: datos?.entregas ?? 0,
        paquetes: datos?.paquetes ?? 0, salida: ruta?.salida ? Date.parse(ruta.salida) : null };
    });
  }, [capacidades, monitoreo.almacenes, monitoreo.instante, monitoreo.vehiculos, rutasPorVehiculo]);
  const filas = useMemo(() => {
    const texto = busqueda.trim().toLowerCase();
    return unidades.filter(({ vehiculo, distancias }) =>
      cumpleRango(distancias?.kmAlDestino, rango) && vehiculo.id.toLowerCase().includes(texto)
      && cumpleBusqueda(distancias, criterio, desde, hasta))
      .sort((a, b) => compararUnidades(a, b, orden, ascendente));
  }, [unidades, busqueda, rango, criterio, desde, hasta, orden, ascendente]);

  const criterioOrden = orden === "ocupacion" ? "porcentaje de capacidad ocupada"
    : orden === "salida" ? "hora de salida de la ruta"
    : orden === "llegada" ? "hora de llegada a la próxima parada"
    : orden === "odometro" ? "kilómetros recorridos en esta ejecución"
    : orden === "codigo" ? "código de la unidad" : metricas[orden].toLowerCase();

  const botonSeleccionado = useRef<HTMLButtonElement>(null);
  const seleccionVisible = filas.some(fila => fila.vehiculo.id === seleccionId);
  useEffect(() => {
    if (seleccionVisible) botonSeleccionado.current?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [seleccionId, seleccionVisible]);

  return (
    <Card className="border-slate-800 bg-[#151b23] p-4">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Truck className="size-4 text-sky-400" />
          <h3 className="font-semibold">Unidades de transporte</h3>
        </div>
        <span className="text-[11px] text-slate-500">{filas.length} de {monitoreo.vehiculos.length}</span>
      </div>

      <div className="mb-3 grid grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_28px_24px] items-center gap-1.5">
        <div className="relative">
          <Search className="absolute left-2 top-1/2 size-4 -translate-y-1/2 text-slate-500" />
          <input
            type="search"
            value={busqueda}
            onChange={(event) => setBusqueda(event.target.value)}
            placeholder="Buscar TA01, TM03..."
            aria-label="Buscar unidad por código"
            className="w-full rounded-md border border-slate-700 bg-[#11161d] py-1.5 pl-8 pr-2 text-sm text-white placeholder:text-slate-500"
          />
        </div>

        <label className="relative">
          <ArrowDownUp className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-slate-500" />
          <select
            value={orden}
            onChange={(event) => setOrden(event.target.value as OrdenFlota)}
            aria-label="Ordenar unidades"
            className="w-full rounded-md border border-slate-700 bg-[#11161d] py-1.5 pl-7 pr-2 text-xs text-slate-200"
          >
            <option value="ocupacion">Ocupación</option>
            <option value="salida">Hora de salida de ruta</option>
            <option value="llegada">Llegada al destino inmediato</option>
            {Object.entries(metricas).map(([k, etiqueta]) => <option key={k} value={k}>{etiqueta}</option>)}
            <option value="odometro">Km recorridos en la ejecución</option>
            <option value="codigo">Código</option>
          </select>
        </label>
        <button type="button" className="rounded-md border border-slate-700 text-sm"
          onClick={() => setAscendente(!ascendente)}
          title={ascendente ? "Ascendente · invertir orden" : "Descendente · invertir orden"}
          aria-label={ascendente ? "Orden ascendente, cambiar a descendente" : "Orden descendente, cambiar a ascendente"}>
          {ascendente ? "↑" : "↓"}
        </button>
        <AyudaFiltro etiqueta="orden de las unidades">
          {`Ordena por ${criterioOrden}. ↑ muestra primero los valores menores y ↓ los mayores. Ambas flechas conservan los filtros.`}
        </AyudaFiltro>
      </div>
      <ControlesDistanciaVehiculos rango={rango} cambiarRango={cambiarRango} criterio={criterio}
        cambiarCriterio={setCriterio} desde={desde} hasta={hasta} cambiarDesde={setDesde} cambiarHasta={setHasta} />

      {seleccionId && !seleccionVisible && unidades.some(fila => fila.vehiculo.id === seleccionId) && (
        <p className="mb-2 rounded-md border border-orange-500/40 px-2 py-1 text-xs text-slate-300">
          {seleccionId} está seleccionada y queda fuera de los filtros.{" "}
          <button type="button" className="text-orange-300 underline" onClick={() => {
            setBusqueda(""); cambiarRango(""); setDesde(""); setHasta("");
          }}>Limpiar filtros para verla</button>
        </p>
      )}
      <ul className="max-h-[430px] space-y-1 overflow-y-auto pr-1">
        {!filas.length && <li className="py-3 text-center text-xs text-slate-400">Ninguna unidad coincide con estos filtros.</li>}
        {filas.map(({ vehiculo, capacidad, ocupacion, ruta, entregas, paquetes, distancias }) => {
          const seleccionado = seleccionId === vehiculo.id;
          const nivel = nivelSemaforo(
            ocupacion,
            configuracion.vehiculoVerdeHasta,
            configuracion.vehiculoAmbarHasta,
          );

          return (
            <li key={vehiculo.id}>
              <button
                type="button"
                ref={seleccionado ? botonSeleccionado : undefined}
                aria-pressed={seleccionado}
                onClick={() => onSeleccionar({ tipo: "VEHICULO", id: vehiculo.id })}
                className={[
                  "w-full rounded-md border p-2 text-left transition",
                  seleccionado
                    ? "border-orange-500 bg-orange-950/25 ring-1 ring-orange-500/30"
                    : "border-slate-800 bg-[#11161d] hover:border-orange-500/60",
                ].join(" ")}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-mono text-xs font-semibold text-white">{vehiculo.id}</p>
                    <p className="mt-0.5 text-[10px] text-slate-500">
                      {nombreTipo(vehiculo.tipo)} · {nombreEstado(vehiculo.estado)}
                    </p>
                  </div>
                  <span className={`rounded-full px-2 py-0.5 text-[9px] font-semibold ${claseNivel(nivel)}`}>
                    {vehiculo.cargaActual}/{capacidad || "—"} · {ocupacion.toFixed(0)}%
                  </span>
                </div>

                {vehiculo.motivoDetencion && (
                  <p className="mt-1 text-[10px] text-amber-300">
                    {nombreMotivo(vehiculo.motivoDetencion)}
                    {vehiculo.detenidoHasta ? ` hasta ${formatearHora(vehiculo.detenidoHasta)}` : ""}
                  </p>
                )}

                <div className="mt-1.5 grid grid-cols-2 gap-2 text-[10px] text-slate-400">
                  <span>{ruta ? `Ruta ${ruta.id}` : "Sin ruta vigente"}</span>
                  <span className="text-right">{entregas} entregas · {paquetes} paq.</span>
                  <span>Salida de ruta {ruta ? formatearHora(ruta.salida) : "—"}</span>
                  <span className="text-right">Fin de ruta {ruta?.llegadaFinal ? formatearHora(ruta.llegadaFinal) : "—"}</span>
                  {vehiculo.kmRecorridos != null && <span className="col-span-2">Recorrido en esta ejecución: {vehiculo.kmRecorridos.toFixed(1)} km</span>}
                </div>
                {distancias && (
                  <div className="mt-2 space-y-0.5 border-t border-slate-800 pt-1 text-[11px] text-slate-300">
                    <p>{distancias.enParada ? "En parada" : "Hacia"} · {distancias.destino}
                      {" · "}{distancias.kmAlDestino.toFixed(1)} km · {distancias.minutosAlDestino.toFixed(0)} min hasta llegada</p>
                    <p>Llegada {formatearHora(distancias.llegada)} · Sale {formatearHora(distancias.salidaDestino)}</p>
                    <p>{distancias.origen ? `Desde la salida de ${distancias.origen}: ${distancias.kmDesdeOrigen?.toFixed(1)} km · ${distancias.minutosDesdeOrigen?.toFixed(0)} min` : "Almacén de origen sin detalle"}</p>
                    <p>Ruta: {distancias.kmRecorridos.toFixed(1)} km recorridos · {distancias.kmRestantes.toFixed(1)} km restantes{distancias.estimada && " (estimado)"}</p>
                  </div>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

function claseNivel(nivel: NivelSemaforo) {
  switch (nivel) {
    case "VACIO":
      return "bg-slate-700 text-slate-200";
    case "VERDE":
      return "bg-green-500/15 text-green-400";
    case "AMBAR":
      return "bg-amber-500/15 text-amber-300";
    case "ROJO":
      return "bg-red-500/15 text-red-300";
  }
}

function nombreTipo(tipo: MonitoreoResponseDto["vehiculos"][number]["tipo"]) {
  switch (tipo) {
    case "CAR":
      return "Auto";
    case "MOTORCYCLE":
      return "Moto";
    case "BICYCLE":
      return "Bicicleta";
  }
}

function nombreEstado(estado: MonitoreoResponseDto["vehiculos"][number]["estado"]) {
  switch (estado) {
    case "AVAILABLE":
      return "Disponible";
    case "IN_ROUTE":
      return "En ruta";
    case "UNAVAILABLE":
      return "No disponible";
  }
}

function nombreMotivo(motivo: NonNullable<MonitoreoResponseDto["vehiculos"][number]["motivoDetencion"]>) {
  switch (motivo) {
    case "AVERIA":
      return "Avería";
    case "MANTENIMIENTO":
      return "Mantenimiento";
    case "REFRIGERIO":
      return "Refrigerio";
  }
}

const formatoHora = new Intl.DateTimeFormat("es-PE", {
    timeZone: "America/Lima",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });

function formatearHora(valor: string | number) {
  return formatoHora.format(new Date(valor));
}
