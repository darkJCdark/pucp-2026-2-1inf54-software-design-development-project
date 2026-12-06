import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  AlertTriangle,
  BarChart3,
  CirclePause,
  CirclePlay,
  Gauge,
  Loader2,
  OctagonX,
  PackagePlus,
  ServerCrash,
  Wrench,
} from "lucide-react";

import {
  useNavigate,
  useParams,
} from "react-router-dom";

import {
  useEventosEjecucion,
} from "@/hooks/useEventosEjecucion";

import type {
  MonitoreoResponseDto,
} from "@/api/monitoreo.dto";

import type {
  PlanResponseDto,
  ReplanificacionResponseDto,
} from "@/api/planificacion.dto";

import type {
  RegistrarAveriaRequestDto,
} from "@/api/incidencias.dto";

import type {
  RegistrarPedidoRequestDto,
} from "@/api/pedidos.dto";

import type {
  TipoVehiculoBackend,
  TipoVehiculoResponseDto,
} from "@/api/flota.dto";

import {
  ApiError,
} from "@/services/api";

import { ConfirmDialog } from "@/components/feedback/ConfirmDialog";
import { VentanaFlotante } from "@/components/ui/VentanaFlotante";
import { useToast } from "@/components/feedback/ToastProvider";
import { UmbralesEjecucionProvider, useUmbralesEjecucion } from "@/context/ConfiguracionContext";
import { mensajeDeError } from "@/lib/api-error";
import { useEjecucionesActivas } from "@/context/EjecucionesActivasContext";

import {
  escenariosService,
} from "@/services/escenarios.service";

import {
  flotaService,
} from "@/services/flota.service";

import {
  incidenciasService,
} from "@/services/incidencias.service";

import {
  adaptarAlmacenesMonitoreo,
  adaptarVehiculosMonitoreo,
} from "@/services/monitoreo.adapter";

import {
  monitoreoService,
} from "@/services/monitoreo.service";

import {
  adaptarPedido,
  adaptarPedidos,
} from "@/services/pedidos.adapter";

import {
  pedidosService,
} from "@/services/pedidos.service";

import {
  adaptarRutas,
} from "@/services/planificacion.adapter";

import {
  planificacionService,
} from "@/services/planificacion.service";

import type {
  AlmacenMapa,
  IndicadoresOperacion,
  PedidoOperacion,
  VehiculoMapa,
} from "./ejecucion.types";

import {
  MapaOperacion,
} from "./MapaOperacion";

import {
  FeedEventos,
} from "./FeedEventos";

import {
  PanelIndicadores,
} from "./PanelIndicadores";

import {
  RegistrarAveriaForm,
} from "./RegistrarAveriaForm";

import {
  RegistrarPedidoForm,
} from "./RegistrarPedidoForm";

import {
  DetalleOperacionPanel,
  type SeleccionDetalleOperacion,
} from "./DetalleOperacionPanel";

import {
  BloqueTiempos,
  FranjaTiempos,
} from "./BloqueTiempos";
import { BarraEstadoMapa, type TonoEstado } from "./BarraEstadoMapa";

import { rutaDeProducto } from "./repartoPedido";
import {
  PanelListasOperacion,
} from "./PanelListasOperacion";

import {
  ResultadoEscenarioModal,
} from "../ejecuciones/ResultadoEscenarioModal";

export default function EjecucionPage() {
  const { ejecucionId } = useParams();
  // React remonta todo el árbol al cambiar de ejecución: reloj, eventos,
  // selección y respuestas pendientes pertenecen siempre al mapa consultado.
  return <UmbralesEjecucionProvider key={ejecucionId} ejecucionId={Number(ejecucionId)}><ContenidoEjecucionPage /></UmbralesEjecucionProvider>;
}

function ContenidoEjecucionPage() {
  const {
    ejecucionId:
      ejecucionIdParam,
  } = useParams();

  const navigate =
    useNavigate();

  const {
    mostrarToast,
  } = useToast();
  const { guardados: umbralesGuardados } = useUmbralesEjecucion();
  const {
    activas,
    cargando: cargandoActivas,
    error: errorActivas,
    actualizar: actualizarActivas,
  } = useEjecucionesActivas();

  const ejecucionId =
    Number(
      ejecucionIdParam,
    );

  /* Columna derecha de indicadores: arranca plegada (solo en memoria). */
  const [
    indicadoresPlegados,
    setIndicadoresPlegados,
  ] =
    useState(true);

  /*
   * Acordeón de la columna izquierda: como máximo una ventana abierta.
   * Todas arrancan minimizadas.
   */
  const [
    ventanaIzquierda,
    setVentanaIzquierda,
  ] =
    useState<VentanaIzquierda | null>(
      null,
    );

  const cambiarVentanaIzquierda =
    (
      ventana: VentanaIzquierda,
      abierta: boolean,
    ) =>
      setVentanaIzquierda(
        abierta
          ? ventana
          : null,
      );

  /*
   * Panel desplegable de la barra superior (botón "Panel").
   * Arranca plegado para dejar el mapa limpio; el estado vive en memoria.
   */
  const [
    panelIzquierdoAbierto,
    setPanelIzquierdoAbierto,
  ] =
    useState(false);

  // La selección en el mapa abre el detalle incluso en la vista compacta.
  const prepararListaUnidades = () => setVentanaIzquierda("UNIDADES");

  const abrirPanelAlertas = () => {
    setPanelIzquierdoAbierto(true);
    setVentanaIzquierda("ALERTAS");
  };

  const [
    monitoreo,
    setMonitoreo,
  ] =
    useState<
      MonitoreoResponseDto | null
    >(null);

  const [
    pedidos,
    setPedidos,
  ] =
    useState<
      PedidoOperacion[]
    >([]);

  const [
    almacenes,
    setAlmacenes,
  ] =
    useState<
      AlmacenMapa[]
    >([]);

  const [
    vehiculos,
    setVehiculos,
  ] =
    useState<
      VehiculoMapa[]
    >([]);

  const [
    tiposFlota,
    setTiposFlota,
  ] =
    useState<
      TipoVehiculoResponseDto[]
    >([]);

  const [
    plan,
    setPlan,
  ] =
    useState<
      PlanResponseDto | null
    >(null);

  const [
    replanificacion,
    setReplanificacion,
  ] =
    useState<
      ReplanificacionResponseDto | null
    >(null);

  const [
    cargando,
    setCargando,
  ] =
    useState(
      true,
    );

  const [
    error,
    setError,
  ] =
    useState<
      string | null
    >(null);

  const [
    errorPlan,
    setErrorPlan,
  ] =
    useState<
      string | null
    >(null);

  const [
    accionando,
    setAccionando,
  ] =
    useState(
      false,
    );

  const [
    mostrarFormularioPedido,
    setMostrarFormularioPedido,
  ] =
    useState(
      false,
    );

  const [
    mostrarFormularioAveria,
    setMostrarFormularioAveria,
  ] =
    useState(
      false,
    );

  const [
    seleccionDetalle,
    setSeleccionDetalle,
  ] =
    useState<
      SeleccionDetalleOperacion | null
    >(null);

  const cambiarPaneles = useCallback((abiertos: boolean) => {
    setPanelIzquierdoAbierto(abiertos);
    if (!abiertos) setSeleccionDetalle(null);
  }, []);

  useEffect(() => {
    setSeleccionDetalle(null);
  }, [ejecucionId]);

  const [
    tipoActualizando,
    setTipoActualizando,
  ] =
    useState<
      TipoVehiculoBackend | null
    >(null);

  const [
    confirmarDetencion,
    setConfirmarDetencion,
  ] =
    useState(false);

  const [
    mostrarResultado,
    setMostrarResultado,
  ] =
    useState(false);

  const estadoEnCursoRef =
    useRef(false);

  const planEnCursoRef =
    useRef(false);

  /** El detalle de la simulación ya no está en el backend (se reinició). */
  const sinDetalleRef =
    useRef(false);

  const ultimoRefrescoPedidosRef =
    useRef(0);

  /*
   * =====================================================
   * POLLING
   * =====================================================
   */

  useEffect(() => {
    if (
      !Number.isInteger(
        ejecucionId,
      ) ||
      ejecucionId <= 0
    ) {
      setError(
        "Identificador de ejecución inválido.",
      );

      setCargando(
        false,
      );

      return;
    }

    void cargarDatosIniciales();

    const intervaloEstado =
      window.setInterval(
        () => {
          void cargarEstado(
            false,
          );
        },
        1000,
      );

    const intervaloPlan =
      window.setInterval(
        () => {
          void cargarPlan();
        },
        2000,
      );

    return () => {
      window.clearInterval(
        intervaloEstado,
      );

      window.clearInterval(
        intervaloPlan,
      );
    };
  }, [
    ejecucionId,
  ]);

  async function cargarDatosIniciales() {
    try {
      setCargando(
        true,
      );

      setError(
        null,
      );

      const [
        tipos,
      ] =
        await Promise.all([
          flotaService.listarTipos(),

          cargarEstado(
            false,
            true,
          ),

          cargarPlan(),
        ]);

      setTiposFlota(
        tipos,
      );
    } catch (
      error
    ) {
      manejarErrorEstado(
        error,
      );
    } finally {
      setCargando(
        false,
      );
    }
  }

  async function cargarEstado(
    mostrarCarga =
      false,

    forzarPedidos =
      false,
  ) {
    if (
      estadoEnCursoRef
        .current
    ) {
      return;
    }

    estadoEnCursoRef.current =
      true;

    try {
      if (
        mostrarCarga
      ) {
        setCargando(
          true,
        );
      }

      const respuesta =
        await monitoreoService.obtener(
          ejecucionId,
        );

      setError(
        null,
      );

      setMonitoreo(
        respuesta,
      );

      setAlmacenes(
        adaptarAlmacenesMonitoreo(
          respuesta.almacenes,
        ),
      );

      setVehiculos(
        adaptarVehiculosMonitoreo(
          respuesta.vehiculos,
        ),
      );

      const ahora =
        Date.now();

      if (
        forzarPedidos ||
        ahora -
          ultimoRefrescoPedidosRef.current >=
          2000
      ) {
        const filtroPedidos = {
          registradoDesde:
            respuesta
              .escenario
              .inicioSimulado,

          registradoHasta:
            respuesta
              .instante,

          sort:
            "registradoEn,asc",
        };

        if (
          !sinDetalleRef.current
        ) {
          try {
            const respuestaPedidos =
              await pedidosService.listarTodos(
                {
                  ...filtroPedidos,

                  /*
                   * Sin el id, al terminar la simulación el backend ya no
                   * tiene una ejecución activa y responde con los estados
                   * de la BD (todos REGISTERED): el mapa pintaba de rojo
                   * todos los pedidos como vencidos.
                   */
                  ejecucionId,
                },
              );

            setPedidos(
              adaptarPedidos(
                respuestaPedidos,
              ),
            );
          } catch (errorPedidos) {
            if (
              !esDetalleNoDisponible(
                errorPedidos,
              )
            ) {
              throw errorPedidos;
            }

            sinDetalleRef.current =
              true;
          }
        }

        if (
          sinDetalleRef.current
        ) {
          /*
           * El backend se reinició y el detalle de esta simulación
           * (solo en memoria) se perdió: se dibujan los pedidos sin
           * inventar un estado.
           */
          const catalogo =
            await pedidosService.listarTodos(
              {
                ...filtroPedidos,
                catalogo: true,
              },
            );

          setPedidos(
            adaptarPedidos(
              catalogo,
            ).map((pedido) => ({
              ...pedido,
              estado:
                "SIN_DETALLE" as const,
              entregadoEn:
                null,
            })),
          );
        }

        ultimoRefrescoPedidosRef.current =
          ahora;
      }

      setError(
        null,
      );
    } catch (
      error
    ) {
      manejarErrorEstado(
        error,
      );
    } finally {
      estadoEnCursoRef.current =
        false;

      if (
        mostrarCarga
      ) {
        setCargando(
          false,
        );
      }
    }
  }

  async function cargarPlan() {
    if (
      planEnCursoRef
        .current
    ) {
      return;
    }

    planEnCursoRef.current =
      true;

    try {
      const [
        resultadoPlan,
        resultadoReplanificacion,
      ] =
        await Promise.allSettled(
          [
            planificacionService.obtenerPlan(
              ejecucionId,
            ),

            planificacionService.obtenerReplanificacion(
              ejecucionId,
            ),
          ],
        );

      if (
        resultadoPlan.status ===
        "fulfilled"
      ) {
        setPlan(
          resultadoPlan.value,
        );

        setErrorPlan(
          null,
        );
      } else {
        const motivo =
          resultadoPlan.reason;

        if (
          motivo instanceof
            ApiError &&
          motivo.status ===
            404
        ) {
          setPlan(
            null,
          );

          setErrorPlan(
            null,
          );
        } else {
          setErrorPlan(
            mensajeError(
              motivo,
              "No fue posible consultar el plan.",
            ),
          );
        }
      }

      if (
        resultadoReplanificacion.status ===
        "fulfilled"
      ) {
        setReplanificacion(
          resultadoReplanificacion.value,
        );
      } else {
        const motivo =
          resultadoReplanificacion.reason;

        if (
          motivo instanceof
            ApiError &&
          motivo.status ===
            404
        ) {
          setReplanificacion(
            null,
          );
        }
      }
    } finally {
      planEnCursoRef.current =
        false;
    }
  }

  function manejarErrorEstado(
    error:
      unknown,
  ) {
    console.error(
      "Error consultando ejecución:",
      error,
    );

    setError(
      mensajeError(
        error,
        "No fue posible consultar el estado de la ejecución.",
      ),
    );
  }

  /*
   * =====================================================
   * PEDIDOS
   * =====================================================
   */

  async function handleRegistrarPedido(
    request:
      RegistrarPedidoRequestDto,
  ) {
    const respuesta =
      await pedidosService.registrar(
        {
          ...request,

          registradoEn:
            monitoreo
              ?.instante,
        },
        ejecucionId,
      );

    setPedidos(
      (actuales) => [
        ...actuales,

        adaptarPedido(
          respuesta,
        ),
      ],
    );

    setMostrarFormularioPedido(
      false,
    );

    mostrarToast({
      titulo:
        "Pedido registrado",

      descripcion:
        `El pedido ${respuesta.id} fue guardado y provocará una replanificación.`,

      variante:
        "success",
    });

    ultimoRefrescoPedidosRef.current =
      0;

    await cargarEstado(
      false,
      true,
    );

    window.setTimeout(
      () => {
        void cargarPlan();
      },
      1200,
    );
  }

  /*
   * =====================================================
   * AVERÍAS
   * =====================================================
   */

  async function handleRegistrarAveria(
    request:
      RegistrarAveriaRequestDto,
  ) {
    await incidenciasService.registrarAveria(
      { ...request, ejecucionId },
    );

    setMostrarFormularioAveria(
      false,
    );

    mostrarToast({
      titulo:
        "Avería registrada",

      descripcion:
        "La avería fue registrada en la posición actual de la unidad y las rutas afectadas fueron actualizadas.",

      variante:
        "warning",
    });

    await cargarEstado(
      false,
      true,
    );

    window.setTimeout(
      () => {
        void cargarPlan();
      },
      1200,
    );
  }

  /*
   * =====================================================
   * CONTROLES DEL ESCENARIO
   * =====================================================
   */

  async function ejecutarAccion(
    accion:
      | "PAUSAR"
      | "REANUDAR"
      | "DETENER",
  ) {
    try {
      setAccionando(
        true,
      );

      setError(
        null,
      );

      switch (
        accion
      ) {
        case "PAUSAR":
          await escenariosService.pausar(
            ejecucionId,
          );
          break;

        case "REANUDAR":
          await escenariosService.reanudar(
            ejecucionId,
          );
          break;

        case "DETENER":
          await escenariosService.detener(
            ejecucionId,
          );
          break;
      }

      if (
        accion ===
        "DETENER"
      ) {
        setConfirmarDetencion(
          false,
        );
      }

      void actualizarActivas().catch(() => undefined);
      const nombreEjecucion = monitoreo?.escenario.tipo === "DAY_TO_DAY" ? "Operación" : "Simulación";
      mostrarToast({
        titulo:
          accion === "PAUSAR"
            ? `${nombreEjecucion} pausada`
            : accion === "REANUDAR"
              ? `${nombreEjecucion} reanudada`
              : `${nombreEjecucion} detenida`,

        variante:
          "success",
      });

      await cargarEstado(
        false,
        true,
      );

      await cargarPlan();
    } catch (
      error
    ) {
      const mensaje =
        mensajeDeError(
          error,
          "No fue posible cambiar el estado del escenario.",
        );

      setError(
        mensaje,
      );

      mostrarToast({
        titulo:
          "No se pudo completar la acción",

        descripcion:
          mensaje,

        variante:
          "error",
      });
    } finally {
      setAccionando(
        false,
      );
    }
  }

  async function handleActualizarVelocidad(
    tipoVehiculo:
      TipoVehiculoBackend,

    velocidadKmh:
      number,
  ) {
    const actual =
      tiposFlota.find(
        (tipoFlota) =>
          tipoFlota.tipo ===
          tipoVehiculo,
      );

    if (!actual) {
      throw new Error(
        "No se encontró la configuración del tipo de vehículo.",
      );
    }

    try {
      setTipoActualizando(
        tipoVehiculo,
      );

      // Los parámetros de tipo son globales en este backend. Se comprueba
      // otra vez al guardar para no afectar una operación iniciada en otra pestaña.
      const ejecucionesActuales = await actualizarActivas();
      if (ejecucionesActuales.some((ejecucion) => ejecucion.id !== ejecucionId)) {
        throw new Error("Las velocidades son compartidas. Puedes cambiarlas cuando solo quede una ejecución activa.");
      }
      if (!ejecucionesActuales.some((ejecucion) => ejecucion.id === ejecucionId)) {
        throw new Error("Esta ejecución ya terminó; no se pueden cambiar sus velocidades.");
      }

      const actualizado =
        await flotaService.actualizarTipo(
          tipoVehiculo,
          {
            capacidadPaquetes:
              actual.capacidadPaquetes,

            velocidadKmh,

            costoPorKm:
              actual.costoPorKm,
          },
        );

      setTiposFlota(
        (tipos) =>
          tipos.map(
            (tipoFlota) =>
              tipoFlota.tipo ===
              tipoVehiculo
                ? actualizado
                : tipoFlota,
          ),
      );

      mostrarToast({
        titulo:
          "Velocidad actualizada",

        descripcion:
          `${nombreTipoVehiculo(
            tipoVehiculo,
          )}: ${velocidadKmh} km/h. La velocidad fue actualizada y la planificación se ajustará al nuevo valor.`,

        variante:
          "success",
      });

      window.setTimeout(
        () => {
          void cargarPlan();
        },
        1200,
      );
    } catch (
      cause
    ) {
      const mensaje =
        mensajeDeError(
          cause,
          "No fue posible actualizar la velocidad.",
        );

      mostrarToast({
        titulo:
          "Velocidad rechazada",

        descripcion:
          mensaje,

        variante:
          "error",
      });

      throw cause;
    } finally {
      setTipoActualizando(
        null,
      );
    }
  }

  /*
   * =====================================================
   * DATOS DERIVADOS
   * =====================================================
   */

  const eventos =
    useEventosEjecucion(
      monitoreo,
      pedidos,
      vehiculos,
      replanificacion,
    );

  const rutas =
    useMemo(
      () =>
        adaptarRutas(
          plan,
        ),

      [plan],
    );

  /*
   * =====================================================
   * CARGA
   * =====================================================
   */

  if (
    cargando
  ) {
    return (
      <div className="flex h-full min-h-[600px] items-center justify-center bg-[#0d1117] text-slate-300">
        <Loader2 className="mr-3 size-5 animate-spin" />

        Cargando ejecución...
      </div>
    );
  }

  if (
    error &&
    !monitoreo
  ) {
    return (
      <div className="flex h-full min-h-[600px] flex-col items-center justify-center bg-[#0d1117] text-white">
        <ServerCrash className="mb-4 size-10 text-red-400" />

        <p className="font-semibold">
          No fue posible cargar la ejecución
        </p>

        <p className="mt-2 max-w-md text-center text-sm text-slate-400">
          {error}
        </p>

        <button
          type="button"
          onClick={() =>
            navigate(
              "/ejecuciones",
            )
          }
          className="mt-5 rounded-md bg-orange-500 px-4 py-2 text-sm font-semibold"
        >
          Volver al historial
        </button>
      </div>
    );
  }

  if (
    !monitoreo
  ) {
    return null;
  }

  /*
   * =====================================================
   * PERMISOS
   * =====================================================
   */

  const estado =
    monitoreo
      .escenario
      .estado;

  const tipo =
    monitoreo
      .escenario
      .tipo;

  const esOperacion = tipo === "DAY_TO_DAY";
  const otraEjecucionActiva = activas.some((ejecucion) => ejecucion.id !== ejecucionId);
  const mensajeVelocidades = otraEjecucionActiva
    ? "Velocidades compartidas. Su edición queda bloqueada mientras Día a Día y una simulación estén activos."
    : cargandoActivas || errorActivas
      ? "Consultando ejecuciones activas antes de permitir cambios de velocidad."
      : undefined;

  const puedeRegistrarPedido =
    tipo ===
      "DAY_TO_DAY" &&
    estado ===
      "RUNNING";

  /*
   * También con la simulación pausada: la avería queda en el instante
   * simulado actual y el motor replanifica al reanudar.
   */
  const puedeRegistrarAveria =
    (
      estado ===
        "RUNNING" ||
      estado ===
        "PAUSED"
    ) &&
    (
      tipo ===
        "DAY_TO_DAY" ||
      tipo ===
        "FIVE_DAY"
    );

  const indicadores:
    IndicadoresOperacion =
    {
      costoAcumulado:
        monitoreo
          .ejecucion
          .costo,

      distanciaRecorrida:
        monitoreo
          .ejecucion
          .distanciaKm,

      entregasCompletadas:
        monitoreo
          .ejecucion
          .pedidosEntregados,

      entregasATiempo:
        monitoreo
          .ejecucion
          .entregadosATiempo,

      paquetesEntregados:
        monitoreo
          .ejecucion
          .paquetesEntregados ??
        0,

      pedidosRiesgo:
        monitoreo
          .pedidos
          .vencidosSinEntregar,
    };

  /*
   * =====================================================
   * UI
   * =====================================================
   */

  return (
    <div
      className={[
        "relative grid h-screen overflow-hidden bg-[#0d1117]",
        !panelIzquierdoAbierto
          ? "grid-cols-1"
          : indicadoresPlegados
            ? "grid-cols-[minmax(0,1fr)_44px]"
            : "grid-cols-1 lg:grid-cols-[minmax(0,1fr)_min(360px,28vw)]",
      ].join(" ")}
    >
      <div className="relative min-w-0">
        <MapaOperacion
          pedidos={
            pedidos
          }
          almacenes={
            almacenes
          }
          vehiculos={
            vehiculos
          }
          rutas={
            rutas
          }
          bloqueos={
            monitoreo
              .bloqueosVigentes
          }
          averias={
            monitoreo
              .averiasActivas
          }
          instanteSimulado={
            monitoreo
              .instante
          }
          factorAceleracion={
            monitoreo
              .escenario
              .factorAceleracion
          }
          estadoEscenario={
            monitoreo
              .escenario
              .estado
          }
          tiposFlota={
            tiposFlota
          }
          seleccionVehiculoId={
            seleccionDetalle?.tipo ===
              "VEHICULO"
              ? seleccionDetalle.id
              : null
          }
          seleccionPedidoId={
            seleccionDetalle?.tipo ===
              "PEDIDO"
              ? seleccionDetalle.id
              : null
          }
          rutaProductoId={seleccionDetalle?.tipo === "PEDIDO"
            ? rutaDeProducto(plan, seleccionDetalle.id, seleccionDetalle.rutaProducto) : null}
          seleccionAlmacenId={
            seleccionDetalle?.tipo ===
              "ALMACEN"
              ? seleccionDetalle.id
              : null
          }
          onSeleccionarVehiculo={(id) => {
            prepararListaUnidades();
            setSeleccionDetalle({
              tipo:
                "VEHICULO",
              id,
            });
          }}
          onSeleccionarPedido={(id) => {
            prepararListaUnidades();
            setSeleccionDetalle({
              tipo:
                "PEDIDO",
              id,
            });
          }}
          onSeleccionarAlmacen={(id) => {
            prepararListaUnidades();
            setSeleccionDetalle({
              tipo:
                "ALMACEN",
              id,
            });
          }}
          panelIzquierdoAbierto={panelIzquierdoAbierto}
          controlesCompactos={!panelIzquierdoAbierto}
          accionesExtra={
            <div className="flex items-start gap-2">
              {puedeRegistrarPedido && (
                <button
                  type="button"
                  onClick={() => {
                    setMostrarFormularioAveria(
                      false,
                    );

                    setMostrarFormularioPedido(
                      true,
                    );
                  }}
                  className="flex items-center justify-center gap-2 rounded-xl bg-orange-500 px-4 py-2.5 text-sm font-semibold text-white shadow-2xl hover:bg-orange-600"
                >
                  <PackagePlus className="size-4" />

                  Registrar pedido
                </button>
              )}

              {puedeRegistrarAveria && (
                <button
                  type="button"
                  onClick={() => {
                    setMostrarFormularioPedido(
                      false,
                    );

                    setMostrarFormularioAveria(
                      true,
                    );
                  }}
                  className="flex items-center justify-center gap-2 rounded-xl bg-red-800 px-4 py-2.5 text-sm font-semibold text-white shadow-2xl hover:bg-red-700"
                >
                  <Wrench className="size-4" />

                  Registrar avería
                </button>
              )}

              {[
                "STOPPED",
                "COMPLETED",
                "COLLAPSED",
                "FAILED",
              ].includes(
                estado,
              ) && (
                <button
                  type="button"
                  onClick={() =>
                    setMostrarResultado(
                      true,
                    )
                  }
                  className="flex items-center justify-center gap-2 rounded-xl border border-orange-700 bg-[#11161d] px-4 py-2.5 text-sm font-semibold text-orange-300 shadow-2xl hover:bg-orange-950/50"
                >
                  <BarChart3 className="size-4" />

                  Ver resultado
                </button>
              )}
            </div>
          }
        />

        {/*
         * Columna izquierda única.
         *
         * Antes PanelEscenario y PanelListasOperacion
         * estaban posicionados independientemente y podían
         * superponerse.
         *
         * Ahora comparten un contenedor.
         */}
        <BarraEstadoMapa
          titulo={`${monitoreo.escenario.tipo === "DAY_TO_DAY" ? "Operación Día a Día" : "Simulación"} #${monitoreo.escenario.id}`}
          estadoTexto={nombreEstado(monitoreo.escenario.estado)}
          estadoTono={tonoEstado(monitoreo.escenario.estado)}
          pendientes={monitoreo.pedidos.pendientes}
          vencidos={monitoreo.pedidos.vencidosSinEntregar}
          entregados={monitoreo.ejecucion.pedidosEntregados}
          alertas={monitoreo.alertas?.length ?? 0}
          colapso={Boolean(monitoreo.colapso)}
          tiempos={
            <FranjaTiempos
              compacta
              escenario={monitoreo.escenario}
              instante={monitoreo.instante}
            />
          }
          abierto={panelIzquierdoAbierto}
          onCambiarAbierto={cambiarPaneles}
          onAbrirAlertas={abrirPanelAlertas}
        >
          <div className="flex w-full flex-col gap-3">
          {!umbralesGuardados && <p role="status" className="rounded-md border border-amber-700 bg-[#11161d] px-3 py-2 text-xs text-amber-300">Esta ejecución no tiene umbrales guardados en este navegador; se muestran los actuales de configuración.</p>}
          <PanelEscenario
            minimizada={
              ventanaIzquierda !==
              "ESCENARIO"
            }
            onCambiarMinimizada={(minimizada) =>
              cambiarVentanaIzquierda(
                "ESCENARIO",
                !minimizada,
              )
            }
            monitoreo={
              monitoreo
            }
            accionando={
              accionando
            }
            onPausar={() =>
              void ejecutarAccion(
                "PAUSAR",
              )
            }
            onReanudar={() =>
              void ejecutarAccion(
                "REANUDAR",
              )
            }
            onDetener={() =>
              setConfirmarDetencion(
                true,
              )
            }
          />

          
          <PanelListasOperacion
  monitoreo={monitoreo}
  ejecucionId={ejecucionId}
  tiposFlota={tiposFlota}
  plan={plan}
  pedidos={pedidos}
  seleccion={seleccionDetalle}
  onSeleccionar={setSeleccionDetalle}
  panelVisible={panelIzquierdoAbierto}
  abierto={ventanaIzquierda === "UNIDADES"}
  onCambiarAbierto={(abierto) =>
    cambiarVentanaIzquierda("UNIDADES", abierto)
  }
/>

          {/* Antes flotaba abajo a la izquierda y se superponía con esta columna. */}
          <EstadoOperativo
            minimizada={
              ventanaIzquierda !==
              "ESTADO"
            }
            onCambiarMinimizada={(minimizada) =>
              cambiarVentanaIzquierda(
                "ESTADO",
                !minimizada,
              )
            }
            monitoreo={
              monitoreo
            }
            rutas={
              rutas.length
            }
            replanificacion={
              replanificacion
            }
          />

          {/* Antes flotaba sobre el mapa; ahora es el 4.º ítem del acordeón. */}
          <FeedEventos
            eventos={
              eventos
            }
            minimizada={
              ventanaIzquierda !==
              "ACTIVIDAD"
            }
            onCambiarMinimizada={(minimizada) =>
              cambiarVentanaIzquierda(
                "ACTIVIDAD",
                !minimizada,
              )
            }
          />
          <VentanaFlotante
            titulo={esOperacion ? "Alertas de operación" : "Alertas de simulación"}
            icono={
              <AlertTriangle
                className={`size-4 ${
                  monitoreo.colapso
                    ? "text-red-400"
                    : (monitoreo.alertas?.length ?? 0) > 0
                      ? "text-amber-400"
                      : "text-slate-500"
                }`}
              />
            }
            resumen={
              monitoreo.colapso ? (
                <span className="text-red-300">Colapso registrado</span>
              ) : (monitoreo.alertas?.length ?? 0) > 0 ? (
                <span className="text-amber-300">
                  {monitoreo.alertas?.length} {monitoreo.alertas?.length === 1 ? "alerta" : "alertas"}
                </span>
              ) : (
                "Sin alertas"
              )
            }
            minimizada={ventanaIzquierda !== "ALERTAS"}
            onCambiarMinimizada={(minimizada) =>
              cambiarVentanaIzquierda("ALERTAS", !minimizada)
            }
            className="w-full shrink-0"
          >
            {monitoreo.colapso || (monitoreo.alertas?.length ?? 0) > 0 ? (
              <div className="max-h-56 space-y-2 overflow-y-auto break-words whitespace-normal px-4 py-3 text-xs">
                {monitoreo.colapso && (
                  <div className="space-y-1 text-red-100">
                    <p className="font-semibold text-red-300">Colapso detectado</p>
                    <p>Pedido {monitoreo.colapso.pedidoId} · {nombreCausaColapso(monitoreo.colapso.causa)}</p>
                  </div>
                )}
                {[...(monitoreo.alertas ?? [])].reverse().map((alerta) => (
                  <div key={alerta.pedidoId} className="space-y-0.5 border-l-2 border-amber-500/60 pl-2 text-amber-100">
                    <p className="font-semibold text-amber-300">
                      Plazo en riesgo · pedido {alerta.pedidoId}
                    </p>
                    <p className="text-[11px] text-slate-300">
                      Vence {horaAlerta(alerta.plazo)}; saliendo ahora del central llegaría{" "}
                      {alerta.llegadaMinima ? horaAlerta(alerta.llegadaMinima) : "—"}. Aviso detectado{" "}
                      {horaAlerta(alerta.detectadoEn)}; {esOperacion ? "la operación" : "la simulación"} continúa.
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="px-4 py-3 text-xs text-slate-500">No hay alertas {esOperacion ? "de operación" : "de simulación"} registradas.</p>
            )}
          </VentanaFlotante>
          </div>
        </BarraEstadoMapa>

        <div className={panelIzquierdoAbierto ? "contents" : "hidden"}>
          {/* FORM PEDIDO */}
          {mostrarFormularioPedido &&
            puedeRegistrarPedido && (
              <RegistrarPedidoForm
                onRegistrar={
                  handleRegistrarPedido
                }
                onCerrar={() =>
                  setMostrarFormularioPedido(
                    false,
                  )
                }
              />
            )}

          {/* FORM AVERÍA */}
          {mostrarFormularioAveria &&
            puedeRegistrarAveria && (
              <RegistrarAveriaForm
                vehiculos={
                  vehiculos
                }
                ejecucionId={
                  ejecucionId
                }
                onRegistrar={
                  handleRegistrarAveria
                }
                onCerrar={() =>
                  setMostrarFormularioAveria(
                    false,
                  )
                }
              />
            )}

        </div>

        <DetalleOperacionPanel
          onVerEnLista={!panelIzquierdoAbierto || ventanaIzquierda !== "UNIDADES" ? () => {
            setPanelIzquierdoAbierto(true);
            prepararListaUnidades();
          } : undefined}
          plan={plan}
          onSeleccionar={setSeleccionDetalle}
          seleccion={
            seleccionDetalle
          }
          ejecucionId={
            ejecucionId
          }
          instante={
            monitoreo.instante
          }
          onCerrar={() =>
            setSeleccionDetalle(
              null,
            )
          }
        />

        {/* ERROR */}
        {error && (
          <div className="absolute left-5 top-44 z-50 max-w-sm rounded-md border border-red-900 bg-[#11161d] px-3 py-2 text-xs text-red-400 shadow">
            {error}
          </div>
        )}

      </div>

      <div
        className={!panelIzquierdoAbierto ? "hidden" : indicadoresPlegados ? "contents" :
          "absolute inset-y-0 right-0 z-[75] flex w-[min(340px,calc(100%-3.75rem))] flex-col shadow-2xl lg:contents"}
      >
        <PanelIndicadores
          indicadores={
            indicadores
          }
          almacenes={
            almacenes
          }
          vehiculos={
            vehiculos
          }
          tiposFlota={
            tiposFlota
          }
          plan={
            plan
          }
          replanificacion={
            replanificacion
          }
          errorPlan={
            errorPlan
          }
          permitirCambioVelocidad={
            (estado === "RUNNING" || estado === "PAUSED") &&
            !otraEjecucionActiva && !cargandoActivas && !errorActivas
          }
          avisoVelocidades={mensajeVelocidades}
          tipoActualizando={
            tipoActualizando
          }
          onActualizarVelocidad={
            handleActualizarVelocidad
          }
          onSeleccionarAlmacen={(id) =>
            setSeleccionDetalle({
              tipo:
                "ALMACEN",
              id,
            })
          }
          plegado={
            indicadoresPlegados
          }
          onAlternarPlegado={() =>
            setIndicadoresPlegados(
              (actual) => !actual,
            )
          }
        />
      </div>

      <ConfirmDialog
        abierto={
          confirmarDetencion
        }
        titulo={esOperacion ? "Detener operación Día a Día" : "Detener simulación"}
        descripcion={esOperacion
          ? "Se cerrará esta operación y se generará su resultado. La simulación que esté en curso continuará."
          : "Se cerrará esta simulación y se generará su resultado. La operación Día a Día continuará."}
        textoConfirmar="Detener"
        variante="danger"
        confirmando={
          accionando
        }
        onCancelar={() =>
          setConfirmarDetencion(
            false,
          )
        }
        onConfirmar={() =>
          void ejecutarAccion(
            "DETENER",
          )
        }
      />

      <ResultadoEscenarioModal
        ejecucionId={
          mostrarResultado
            ? ejecucionId
            : null
        }
        onCerrar={() =>
          setMostrarResultado(
            false,
          )
        }
      />
    </div>
  );
}

/*
 * =========================================================
 * PANEL ESCENARIO
 * =========================================================
 */

type VentanaIzquierda =
  | "ESCENARIO"
  | "UNIDADES"
  | "ESTADO"
  | "ACTIVIDAD"
  | "ALERTAS";

function PanelEscenario({
  minimizada,
  onCambiarMinimizada,
  monitoreo,
  accionando,
  onPausar,
  onReanudar,
  onDetener,
}: {
  minimizada:
    boolean;

  onCambiarMinimizada:
    (minimizada: boolean) => void;

  monitoreo:
    MonitoreoResponseDto;

  accionando:
    boolean;

  onPausar:
    () => void;

  onReanudar:
    () => void;

  onDetener:
    () => void;
}) {
  const estado =
    monitoreo
      .escenario
      .estado;

  return (
    <VentanaFlotante
      titulo={`${monitoreo.escenario.tipo === "DAY_TO_DAY" ? "Operación Día a Día" : "Simulación"} · #${monitoreo.escenario.id}`}
      icono={<CirclePlay className="size-4" />}
      resumen={`${nombreTipoEscenario(monitoreo.escenario.tipo)} · ${nombreEstado(estado)}`}
      minimizada={minimizada}
      onCambiarMinimizada={onCambiarMinimizada}
      className="w-full shrink-0"
      classNameCuerpo="p-4"
    >
      <div className="mb-3 flex items-start justify-between gap-4">
        <div>
          <p className="text-[10px] uppercase text-slate-500">
            {nombreTipoEscenario(
              monitoreo
                .escenario
                .tipo,
            )}
          </p>

          <p className="mt-1 text-[10px] text-slate-500">
            {monitoreo.escenario.tipo === "DAY_TO_DAY"
              ? "Operación en tiempo real"
              : `Aceleración ×${monitoreo.escenario.factorAceleracion}`}
          </p>
        </div>

        <EstadoBadge
          estado={
            estado
          }
        />
      </div>

      <BloqueTiempos
        escenario={
          monitoreo.escenario
        }
        instante={
          monitoreo.instante
        }
      />

      <div className="mt-4 flex gap-2">
        {estado ===
          "RUNNING" && (
          <button
            type="button"
            disabled={
              accionando
            }
            onClick={
              onPausar
            }
            className="flex items-center gap-1 rounded-md bg-slate-700 px-3 py-2 text-xs hover:bg-slate-600 disabled:opacity-50"
          >
            <CirclePause className="size-4" />

            Pausar
          </button>
        )}

        {estado ===
          "PAUSED" && (
          <button
            type="button"
            disabled={
              accionando
            }
            onClick={
              onReanudar
            }
            className="flex items-center gap-1 rounded-md bg-green-700 px-3 py-2 text-xs hover:bg-green-600 disabled:opacity-50"
          >
            <CirclePlay className="size-4" />

            Reanudar
          </button>
        )}

        {(
          estado === "RUNNING" ||
          estado === "PAUSED"
        ) && (
          <button
            type="button"
            disabled={
              accionando
            }
            onClick={
              onDetener
            }
            className="flex items-center gap-1 rounded-md bg-red-900 px-3 py-2 text-xs text-red-100 hover:bg-red-800 disabled:opacity-50"
          >
            <OctagonX className="size-4" />

            Detener
          </button>
        )}
      </div>
    </VentanaFlotante>
  );
}

/*
 * =========================================================
 * ESTADO OPERATIVO
 * =========================================================
 */

function EstadoOperativo({
  minimizada,
  onCambiarMinimizada,
  monitoreo,
  rutas,
  replanificacion,
}: {
  minimizada:
    boolean;

  onCambiarMinimizada:
    (minimizada: boolean) => void;

  monitoreo:
    MonitoreoResponseDto;

  rutas:
    number;

  replanificacion:
    ReplanificacionResponseDto | null;
}) {
  return (
    <VentanaFlotante
      titulo="Estado operativo"
      icono={<Gauge className="size-4" />}
      minimizada={minimizada}
      onCambiarMinimizada={onCambiarMinimizada}
      resumen={`Pendientes ${monitoreo.pedidos.pendientes} · Vencidos ${monitoreo.pedidos.vencidosSinEntregar} · Entregados ${monitoreo.ejecucion.pedidosEntregados}`}
      className="w-full shrink-0"
      classNameCuerpo="p-4"
    >
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-xs text-slate-500">
            Ejecución #
            {
              monitoreo
                .escenario
                .id
            }
          </p>
        </div>

        <span className="rounded-full bg-sky-500/15 px-2 py-1 text-[10px] font-semibold text-sky-400">
          {
            monitoreo
              .escenario
              .factorAceleracion
          }
          ×
        </span>
      </div>

      <div className="mt-4 grid grid-cols-4 gap-2 text-xs">
        <Dato
          label="Llegados"
          value={String(
            monitoreo
              .pedidos
              .llegados,
          )}
        />

        <Dato
          label="Pendientes"
          value={String(
            monitoreo
              .pedidos
              .pendientes,
          )}
        />

        <Dato
          label="Vencidos"
          value={String(
            monitoreo
              .pedidos
              .vencidosSinEntregar,
          )}
        />

        <Dato
          label="Entregados"
          value={String(
            monitoreo
              .ejecucion
              .pedidosEntregados,
          )}
        />

        <Dato
          label="Rutas"
          value={String(
            rutas,
          )}
        />

        <Dato
          label="Bloqueos"
          value={String(
            monitoreo
              .bloqueosVigentes
              .length,
          )}
        />

        <Dato
          label="Averías registradas"
          value={String(monitoreo.averiasRegistradas ?? "—")}
        />

        <Dato
          label="Averías activas"
          value={String(monitoreo.averiasActivas.length)}
        />

        <Dato
          label="Replanes"
          value={String(
            replanificacion
              ?.numeroReplanificacion ??
            0,
          )}
        />
      </div>

      <p className="mt-3 rounded-md bg-slate-800 p-2 text-[11px] text-slate-400">
        El mapa combina monitoreo,
        pedidos del periodo y el
        último plan vigente de SA.
      </p>
    </VentanaFlotante>
  );
}

/*
 * =========================================================
 * BADGE
 * =========================================================
 */

function EstadoBadge({
  estado,
}: {
  estado:
    MonitoreoResponseDto[
      "escenario"
    ][
      "estado"
    ];
}) {
  const estilos =
    estado ===
    "RUNNING"
      ? "bg-green-500/15 text-green-400"
      : estado ===
        "PAUSED"
        ? "bg-amber-500/15 text-amber-400"
        : estado ===
            "COLLAPSED" ||
          estado ===
            "FAILED"
          ? "bg-red-500/15 text-red-400"
          : "bg-slate-500/15 text-slate-300";

  return (
    <span
      className={`rounded-full px-2 py-1 text-[10px] font-semibold ${estilos}`}
    >
      {nombreEstado(
        estado,
      )}
    </span>
  );
}

function Dato({
  label,
  value,
}: {
  label:
    string;

  value:
    string;
}) {
  return (
    <div className="rounded-md bg-[#1b222c] p-2">
      <p className="text-[9px] uppercase text-slate-500">
        {label}
      </p>

      <p className="mt-1 font-semibold text-slate-200">
        {value}
      </p>
    </div>
  );
}

function nombreTipoEscenario(
  tipo:
    MonitoreoResponseDto[
      "escenario"
    ][
      "tipo"
    ],
) {
  switch (tipo) {
    case "DAY_TO_DAY":
      return "Día a Día";

    case "FIVE_DAY":
      return "Simulación 5D";

    case "COLLAPSE":
      return "Colapso";
  }
}

function tonoEstado(
  estado: MonitoreoResponseDto["escenario"]["estado"],
): TonoEstado {
  switch (estado) {
    case "RUNNING":
      return "activo";

    case "PAUSED":
      return "pausado";

    case "CREATED":
      return "inicial";

    case "COLLAPSED":
    case "FAILED":
      return "error";

    default:
      return "terminado";
  }
}

function nombreEstado(
  estado:
    MonitoreoResponseDto[
      "escenario"
    ][
      "estado"
    ],
) {
  switch (estado) {
    case "CREATED":
      return "Creado";

    case "RUNNING":
      return "En ejecución";

    case "PAUSED":
      return "Pausado";

    case "STOPPED":
      return "Detenido";

    case "COMPLETED":
      return "Completado";

    case "COLLAPSED":
      return "Colapsado";

    case "FAILED":
      return "Error";
  }
}

function nombreCausaColapso(
  causa:
    NonNullable<
      MonitoreoResponseDto[
        "colapso"
      ]
    >[
      "causa"
    ],
) {
  switch (causa) {
    case "PLAZO_VENCIDO":
      return "plazo vencido";

    case "PLAZO_INALCANZABLE":
      return "plazo inalcanzable";
  }
}

/** Respuesta del backend para una simulación terminada cuyo detalle ya no está en memoria. */
function esDetalleNoDisponible(error: unknown) {
  return (
    error instanceof ApiError &&
    error.status === 409 &&
    error.message.includes("no está en memoria")
  );
}

function horaAlerta(valor: string) {
  return new Intl.DateTimeFormat("es-PE", {
    timeZone: "America/Lima",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(valor));
}

function nombreTipoVehiculo(
  tipo:
    TipoVehiculoBackend,
) {
  switch (tipo) {
    case "CAR":
      return "Autos";

    case "MOTORCYCLE":
      return "Motos";

    case "BICYCLE":
      return "Bicicletas";
  }
}

function mensajeError(
  error:
    unknown,

  fallback:
    string,
) {
  if (
    error instanceof
    ApiError
  ) {
    return error.message;
  }

  if (
    error instanceof
    Error
  ) {
    return error.message;
  }

  return fallback;
}
