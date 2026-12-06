import type { AlmacenMonitoreoDto, OrigenTrayectoDto } from "@/api/monitoreo.dto";
import type { ParadaResponseDto, RutaResponseDto } from "@/api/planificacion.dto";
import { buscarTramoPendiente, obtenerTramosTemporizados } from "./geometriaRutas";

export interface DistanciasVehiculo {
  kmAlDestino: number;
  minutosAlDestino: number;
  minutosParaSalir: number;
  kmDesdeOrigen: number | null;
  minutosDesdeOrigen: number | null;
  kmRecorridos: number;
  kmRestantes: number;
  origen: string | null;
  destino: string;
  llegada: number;
  salidaDestino: number;
  salidaAlmacen: number | null;
  enParada: boolean;
  estimada: boolean;
}

interface Escala {
  parada: ParadaResponseDto;
  llegada: number;
  fin: number;
  kmInicio: number;
  kmFin: number;
  origenPrevio: { almacen: string; km: number; salida: number } | null;
}

function preparar(ruta: RutaResponseDto) {
  const tramos = obtenerTramosTemporizados(ruta);
  const salida = Date.parse(ruta.salida);
  let finPrevio = salida;
  let km = 0;
  let origenPrevio: Escala["origenPrevio"] = null;
  const escalas: Escala[] = [];
  const estimada = !ruta.tramos?.length && ruta.distanciaKm > 0;
  // Una geometría temporizada inválida se trata igual que en el mapa.
  if (ruta.tramos?.length && !tramos.length) return null;
  for (const parada of [...ruta.paradas].sort((a, b) => a.orden - b.orden)) {
    const llegada = Date.parse(parada.llegada ?? "");
    const fin = Date.parse(parada.fin ?? parada.llegada ?? "");
    if (!Number.isFinite(llegada) || !Number.isFinite(fin) || llegada < finPrevio || fin < llegada) return null;
    const kmInicio = km;
    if (estimada) {
      // Compatibilidad con versiones que solo publicaban el camino: sin sus horas por calle el avance es estimado.
      if (!parada.camino?.length) return null;
      for (let i = 1; i < parada.camino.length; i++) {
        const a = parada.camino[i - 1], b = parada.camino[i];
        km += Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
      }
    } else {
      // Todas las calles validadas son contiguas y miden 1 km, también si el camino rodea un bloqueo.
      while (km < tramos.length && tramos[km].ordenParada === parada.orden) km++;
    }
    escalas.push({ parada, llegada, fin, kmInicio, kmFin: km, origenPrevio });
    if (parada.tipo === "ALMACEN" && parada.almacenId) {
      origenPrevio = { almacen: parada.almacenId, km, salida: fin };
    }
    finPrevio = fin;
  }
  if (!estimada && km !== tramos.length) return null;
  return { tramos, salida, escalas, totalKm: km, estimada };
}

const cache = new WeakMap<RutaResponseDto, ReturnType<typeof preparar>>();

export function calcularDistancias(
  ruta: RutaResponseDto | undefined,
  ahora: number,
  almacenes: Pick<AlmacenMonitoreoDto, "id" | "x" | "y">[] = [],
  origenTrayecto?: OrigenTrayectoDto | null,
): DistanciasVehiculo | null {
  if (!ruta || !Number.isFinite(ahora)) return null;
  if (!cache.has(ruta)) cache.set(ruta, preparar(ruta));
  const datos = cache.get(ruta);
  if (!datos || !Number.isFinite(datos.salida) || ahora < datos.salida) return null;

  const { salida, escalas, tramos, totalKm, estimada } = datos;
  let bajo = 0, alto = escalas.length;
  while (bajo < alto) {
    const medio = Math.floor((bajo + alto) / 2);
    if (escalas[medio].fin <= ahora) bajo = medio + 1;
    else alto = medio;
  }
  const escala = escalas[bajo];
  if (!escala) return null;
  const { parada, llegada, fin, kmInicio, kmFin, origenPrevio } = escala;
  let kmRecorridos: number;
  if (estimada) {
    const partida = bajo === 0 ? salida : escalas[bajo - 1].fin;
    const avance = llegada === partida ? 1 : Math.min(1, Math.max(0, (ahora - partida) / (llegada - partida)));
    kmRecorridos = kmInicio + (kmFin - kmInicio) * avance;
  } else {
    const indice = buscarTramoPendiente(tramos, ahora);
    const calle = tramos[indice];
    const fraccion = calle ? Math.max(0, (ahora - calle.salidaMs) / (calle.llegadaMs - calle.salidaMs)) : 0;
    kmRecorridos = indice + fraccion;
  }

  // Ignorar datos de una replanificación distinta si monitoreo y plan llegaron en dos consultas sucesivas.
  const base = origenTrayecto?.rutaId === ruta.id && Date.parse(origenTrayecto.salidaRuta) === salida
    ? origenTrayecto : null;
  const primerNodo = escalas[0]?.parada.camino?.[0];
  const origenInicial = base?.almacenId ?? ruta.almacenInicialId ?? almacenes.find((almacen) =>
    almacen.x === (tramos[0]?.desdeX ?? primerNodo?.x) &&
    almacen.y === (tramos[0]?.desdeY ?? primerNodo?.y),
  )?.id ?? null;
  const origen = origenPrevio?.almacen ?? origenInicial;
  const salidaAlmacen = origenPrevio?.salida ?? (origen ? (base ? Date.parse(base.salidaAlmacen) : salida) : null);
  return {
    kmAlDestino: Math.max(0, kmFin - kmRecorridos),
    minutosAlDestino: Math.max(0, llegada - ahora) / 60_000,
    minutosParaSalir: (fin - ahora) / 60_000,
    kmDesdeOrigen: origen ? kmRecorridos + (origenPrevio ? -origenPrevio.km : base?.kmPrevios ?? 0) : null,
    minutosDesdeOrigen: salidaAlmacen === null ? null : (ahora - salidaAlmacen) / 60_000,
    kmRecorridos,
    kmRestantes: Math.max(0, totalKm - kmRecorridos),
    origen,
    destino: parada.pedidoId ?? parada.almacenId ?? "Punto de trasvase",
    llegada, salidaDestino: fin, salidaAlmacen,
    enParada: ahora >= llegada, estimada,
  };
}
