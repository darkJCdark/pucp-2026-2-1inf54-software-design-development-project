import { useRef, useState, type ChangeEvent } from "react";
import {
  CheckCircle2,
  Database,
  FileCheck2,
  FileUp,
  Loader2,
  TriangleAlert,
} from "lucide-react";

import type { PeriodoCargadoResponseDto } from "@/api/pedidos.dto";
import { EditorBloqueos } from "./EditorBloqueos";
import { Card } from "@/components/ui/card";
import { useConfiguracion } from "@/context/ConfiguracionContext";
import {
  archivoVentasEsperado,
  periodoDesdeArchivoBloqueos,
  periodoDesdeArchivoVentas,
  periodoLegible,
  mesInicialAutomatico,
  periodosBloqueosDiaADia,
  periodosAdmitidos,
  seleccionarArchivosMensuales,
} from "./periodos";

/** Solo cuentan los bloqueos de los archivos seleccionados aquí, aunque la BD tenga otros de cargas anteriores. */
const AYUDA_ALCANCE_BLOQUEOS =
  "Solo se usarán los bloqueos de los archivos que selecciones. Sin archivos, la ejecución no tendrá bloqueos.";

interface OrigenDatosProps {
  periodosCargados: PeriodoCargadoResponseDto[];
  mesesRequeridos: string[];
  mesesFaltantes: string[];
  consultandoPeriodos: boolean;
}

export function OrigenDatos({
  periodosCargados,
  mesesRequeridos,
  mesesFaltantes,
  consultandoPeriodos,
}: OrigenDatosProps) {
  const [archivoEnEdicion, setArchivoEnEdicion] = useState<File | null>(null);
  const [errorPedidos, setErrorPedidos] = useState<string | null>(null);
  const [errorBloqueos, setErrorBloqueos] = useState<string | null>(null);
  const {
    configuracion,
    inicioPorArchivo,
    fijarInicioDesdeArchivo,
    actualizarConfiguracion,
    archivosPedidos,
    setArchivosPedidos,
    archivosBloqueos,
    setArchivosBloqueos,
  } = useConfiguracion();

  const usaDatosHistoricos = configuracion.escenario !== "DIA_A_DIA";

  function usarMesInicial(mes: string) {
    const nuevoInicio = `${mes}-01T00:00`;
    const mesAnterior = configuracion.inicioSimulado.slice(0, 7);
    if (mesAnterior && mesAnterior !== mes) {
      const permitidos = periodosAdmitidos(configuracion.escenario, nuevoInicio);
      setArchivosBloqueos(archivosBloqueos.filter((archivo) =>
        permitidos.includes(periodoDesdeArchivoBloqueos(archivo.name) ?? ""),
      ));
      setErrorBloqueos(null);
    }
    fijarInicioDesdeArchivo(nuevoInicio);
  }

  function handlePedidos(seleccion: File[], accion: AccionArchivos) {
    try {
      const archivos = seleccionarArchivosMensuales(
        archivosPedidos, seleccion, accion, periodoDesdeArchivoVentas, "ventas.202601.txt",
      );
      setArchivosPedidos(archivos);
      setErrorPedidos(null);
      const mes = mesInicialAutomatico(archivos, configuracion.inicioSimulado, inicioPorArchivo);
      if (mes) usarMesInicial(mes);
    } catch (cause) {
      setErrorPedidos(cause instanceof Error ? cause.message : "No se pudieron seleccionar los pedidos.");
    }
  }

  function limpiarPedidos() {
    setArchivosPedidos([]);
    setErrorPedidos(null);
    if (inicioPorArchivo) actualizarConfiguracion({ inicioSimulado: "" });
  }

  function handleBloqueos(seleccion: File[], accion: AccionArchivos) {
    try {
      const archivos = seleccionarArchivosMensuales(
        archivosBloqueos, seleccion, accion, periodoDesdeArchivoBloqueos, "bloqueo.2601.txt",
      );
      setArchivosBloqueos(archivos);
      setErrorBloqueos(null);
    } catch (cause) {
      setErrorBloqueos(cause instanceof Error ? cause.message : "No se pudieron seleccionar los bloqueos.");
    }
  }

  const selectorBloqueos = (
    <>
      <ArchivoSelector
        titulo="Bloqueos (opcional)"
        descripcion="bloqueo.AAMM.txt"
        archivos={archivosBloqueos}
        onChange={handleBloqueos}
        onLimpiar={() => { setArchivosBloqueos([]); setErrorBloqueos(null); }}
        ayuda={`${usaDatosHistoricos ? "Puedes seleccionar los bloqueos de ambos meses." :
        `Mes actual o siguiente (${periodosBloqueosDiaADia().map(periodoLegible).join(" o ")}).`} ${AYUDA_ALCANCE_BLOQUEOS}`}
        error={errorBloqueos}
      />
      {archivosBloqueos.map((archivo) => <button type="button" key={archivo.name}
        className="mr-3 mt-2 text-xs font-medium text-orange-300 underline hover:text-orange-200"
        onClick={() => setArchivoEnEdicion(archivo)}>
        Editar bloqueos de {periodoLegible(periodoDesdeArchivoBloqueos(archivo.name)!)}
      </button>)}
      {archivoEnEdicion && archivosBloqueos.includes(archivoEnEdicion) && <EditorBloqueos
        archivo={archivoEnEdicion} onCerrar={() => setArchivoEnEdicion(null)}
        onGuardar={(editado) => {
          setArchivosBloqueos(archivosBloqueos.map((archivo) => archivo === archivoEnEdicion ? editado : archivo));
          setArchivoEnEdicion(null);
        }} />}
    </>
  );

  if (!usaDatosHistoricos) {
    return (
      <Card className="h-fit border-slate-800 bg-[#151b23] p-4">
        <h2 className="mb-5 font-semibold">Origen de datos</h2>
        <div className="rounded-md border border-slate-700 bg-[#11161d] p-4 text-sm text-slate-300">
          <p className="font-medium text-slate-200">Registro en línea</p>
          <p className="mt-2 text-xs leading-5 text-slate-500">
            En Día a Día los pedidos y las averías se registran durante la operación.
          </p>
        </div>

        <div className="mt-5">
          {selectorBloqueos}
        </div>
      </Card>
    );
  }

  const periodosPorNombre = new Map(periodosCargados.map((item) => [item.periodo, item]));
  const pedidosSeleccionados = new Map(
    archivosPedidos.map((archivo) => [periodoDesdeArchivoVentas(archivo.name), archivo.name]),
  );

  const primerMes = archivosPedidos.length ? periodoDesdeArchivoVentas(archivosPedidos[0].name) : null;
  const mesesPermitidos = periodosAdmitidos(configuracion.escenario, configuracion.inicioSimulado);
  const ofrecerCambioInicio = primerMes && configuracion.inicioSimulado && !inicioPorArchivo &&
    primerMes !== configuracion.inicioSimulado.slice(0, 7);
  const siguienteOpcional = configuracion.escenario === "COLAPSO" ? mesesPermitidos[1] : undefined;

  return (
    <Card className="h-fit border-slate-800 bg-[#151b23] p-4">
      <h2 className="font-semibold">Origen de datos</h2>
      <p className="mt-1 text-xs leading-5 text-slate-500">
        El sistema usa primero los meses precargados en la base de datos. Solo debes subir ventas si falta cobertura.
      </p>

      <div className="mt-4 rounded-lg border border-slate-800 bg-[#11161d] p-3">
        <div className="flex items-center gap-2">
          <Database className="size-4 text-sky-400" />
          <p className="text-xs font-semibold uppercase text-slate-400">Cobertura requerida</p>
        </div>

        {consultandoPeriodos ? (
          <div className="mt-3 flex items-center gap-2 text-xs text-slate-400">
            <Loader2 className="size-3.5 animate-spin" />
            Consultando meses cargados...
          </div>
        ) : mesesRequeridos.length === 0 ? (
          <p className="mt-3 text-xs text-slate-500">
            Selecciona la fecha de inicio para comprobar la cobertura.
          </p>
        ) : (
          <ul className="mt-3 space-y-2">
            {mesesRequeridos.map((periodo) => {
              const cargado = periodosPorNombre.get(periodo);
              const nombreSeleccionado = pedidosSeleccionados.get(periodo);
              const disponible = Boolean(cargado || nombreSeleccionado);
              return (
                <li key={periodo} className="flex items-center justify-between gap-3 rounded-md bg-slate-900/70 px-2.5 py-2">
                  <div className="flex items-center gap-2">
                    {disponible ? (
                      <CheckCircle2 className="size-4 text-green-400" />
                    ) : (
                      <TriangleAlert className="size-4 text-amber-400" />
                    )}
                    <span className="text-xs text-slate-200">{periodoLegible(periodo)}</span>
                  </div>
                  <span className="text-[10px] text-slate-500">
                    {cargado
                      ? `${cargado.pedidos.toLocaleString("es-PE")} pedidos en BD`
                      : nombreSeleccionado ?? archivoVentasEsperado(periodo)}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        {siguienteOpcional && <p className="mt-3 text-xs leading-5 text-slate-400">
          Puedes continuar en {periodoLegible(siguienteOpcional)} si hay ventas cargadas para ese mes.
          {periodosPorNombre.has(siguienteOpcional) ? " Ya está en la base de datos."
            : pedidosSeleccionados.has(siguienteOpcional) ? " Archivo seleccionado." : " El segundo mes es opcional."}
        </p>}
      </div>

      <div className="mt-5">
        <ArchivoSelector
          titulo={mesesFaltantes.length > 0 ? "Pedidos requeridos" : "Pedidos (opcional)"}
          descripcion="ventas.AAAAMM.txt"
          archivos={archivosPedidos}
          onChange={handlePedidos}
          onLimpiar={limpiarPedidos}
          ayuda={mesesFaltantes.length > 0
            ? `Falta: ${mesesFaltantes.map(archivoVentasEsperado).join(", ")}`
            : mesesRequeridos.length ? "Los meses requeridos están cubiertos con los archivos o la base de datos."
              : "Selecciona ventas para proponer una fecha de inicio, o indica una fecha con pedidos ya cargados."}
          error={errorPedidos}
        />
        {ofrecerCambioInicio && <button type="button" onClick={() => usarMesInicial(primerMes)}
          className="mt-2 rounded px-2 py-1 text-xs font-medium text-orange-300 underline hover:text-orange-200">
          Usar el 1 de {periodoLegible(primerMes)} como inicio
        </button>}
      </div>

      <div className="mt-5">
        {selectorBloqueos}
      </div>
    </Card>
  );
}

type AccionArchivos = "reemplazar" | "agregar";

function ArchivoSelector({
  titulo, descripcion, archivos, onChange, onLimpiar, ayuda, error,
}: {
  titulo: string;
  descripcion: string;
  archivos: File[];
  onChange: (seleccion: File[], accion: AccionArchivos) => void;
  onLimpiar: () => void;
  ayuda: string;
  error: string | null;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const accion = useRef<AccionArchivos>("reemplazar");

  function elegir(modo: AccionArchivos) {
    accion.current = modo;
    inputRef.current?.click();
  }

  function recibir(event: ChangeEvent<HTMLInputElement>) {
    const seleccion = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (seleccion.length) onChange(seleccion, accion.current);
  }

  return (
    <div>
      <p className="mb-2 text-xs font-semibold uppercase text-slate-400">{titulo}</p>
      <input ref={inputRef} type="file" accept=".txt,text/plain" multiple className="hidden"
        aria-label={titulo} onChange={recibir} />
      <button type="button" onClick={() => elegir("reemplazar")}
        className={`flex min-h-24 w-full flex-col items-center justify-center rounded-md border border-dashed px-4 py-3 transition hover:border-orange-500 ${archivos.length ? "border-green-700 bg-green-950/10" : "border-slate-700 bg-[#11161d]"}`}>
        {archivos.length ? <FileCheck2 className="mb-2 size-6 text-green-400" /> : <FileUp className="mb-2 size-6 text-slate-400" />}
        <span className="text-sm font-medium text-slate-200">
          {archivos.length ? "Reemplazar archivos" : "Elegir archivos"}
        </span>
        <span className="mt-1 text-xs text-slate-400">{descripcion} · Hasta dos meses consecutivos</span>
        {archivos.map((archivo) => <span key={archivo.name} className="mt-1 text-xs text-green-300">{archivo.name}</span>)}
      </button>
      {archivos.length > 0 && <div className="mt-2 flex flex-wrap items-center gap-4">
        {archivos.length === 1 && <button type="button" onClick={() => elegir("agregar")}
          className="rounded-md border border-slate-700 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800">
          Añadir otro mes
        </button>}
        <button type="button" onClick={onLimpiar} className="text-xs text-slate-400 underline hover:text-slate-200">
          Quitar selección
        </button>
      </div>}
      <p className="mt-2 text-[11px] leading-5 text-slate-400">{ayuda}</p>
      {error && <p role="alert" className="mt-2 text-xs text-red-400">{error}</p>}
    </div>
  );
}
