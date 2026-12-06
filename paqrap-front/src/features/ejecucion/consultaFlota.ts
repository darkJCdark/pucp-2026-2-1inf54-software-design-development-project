import type { DistanciasVehiculo } from "./distanciasVehiculo";

export const rangosKm = [
  { desde: 0, hasta: 10 },
  { desde: 10, hasta: 20 },
  { desde: 20, hasta: 40 },
  { desde: 40, hasta: 200 },
];

export const metricas = {
  kmAlDestino: "Km al destino inmediato",
  kmDesdeOrigen: "Km desde el último almacén",
  kmRecorridos: "Km recorridos en la ruta",
  kmRestantes: "Km restantes de la ruta",
  minutosAlDestino: "Minutos hasta la llegada",
  minutosParaSalir: "Minutos hasta la salida de la parada",
  minutosDesdeOrigen: "Minutos desde la salida del almacén",
} as const;
export type Metrica = keyof typeof metricas;
export type OrdenFlota = "codigo" | "ocupacion" | "salida" | "llegada" | "odometro" | Metrica;

export function cumpleRango(distancia: number | undefined, valor: string) {
  if (!valor) return true;
  const rango = rangosKm.find(r => String(r.desde) === valor);
  return rango !== undefined && distancia !== undefined && distancia >= rango.desde && distancia < rango.hasta;
}

export function cumpleBusqueda(datos: DistanciasVehiculo | null, metrica: Metrica, desde: string, hasta: string) {
  const min = desde.trim(), max = hasta.trim();
  if (!min && !max) return true;
  const valor = datos?.[metrica];
  return valor != null && (!min || valor >= Number(min)) && (!max || valor <= Number(max));
}

export interface FilaOrdenable {
  vehiculo: { id: string; kmRecorridos?: number | null };
  ocupacion: number;
  salida: number | null;
  distancias: DistanciasVehiculo | null;
}

const ordenIds = new Intl.Collator("es-PE", { numeric: true });

function valorOrden(fila: FilaOrdenable, orden: Exclude<OrdenFlota, "codigo">) {
  if (orden === "ocupacion" || orden === "salida") return fila[orden];
  if (orden === "odometro") return fila.vehiculo.kmRecorridos;
  if (orden === "llegada") return fila.distancias?.llegada;
  return fila.distancias?.[orden];
}

export function compararUnidades(a: FilaOrdenable, b: FilaOrdenable, orden: OrdenFlota, ascendente: boolean) {
  if (orden === "codigo") return ordenIds.compare(a.vehiculo.id, b.vehiculo.id) * (ascendente ? 1 : -1);
  const x = valorOrden(a, orden), y = valorOrden(b, orden);
  if (x == null && y != null) return 1;
  if (y == null && x != null) return -1;
  if (x != null && y != null && x !== y) return ascendente ? x - y : y - x;
  return ordenIds.compare(a.vehiculo.id, b.vehiculo.id);
}
