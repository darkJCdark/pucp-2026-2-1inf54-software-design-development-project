import type { Escenario } from "./configuracion.types";

const MESES = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
] as const;

export function periodoDesdeArchivoVentas(nombre: string) {
  const match = /^ventas\.(\d{4})(\d{2})\.txt$/i.exec(nombre);
  if (!match) return null;

  const mes = Number(match[2]);
  if (mes < 1 || mes > 12) return null;

  return `${match[1]}-${match[2]}`;
}

export function periodoDesdeArchivoBloqueos(nombre: string) {
  const match = /^bloqueo\.(\d{2})(\d{2})\.txt$/i.exec(nombre);
  if (!match) return null;

  const mes = Number(match[2]);
  if (mes < 1 || mes > 12) return null;

  return `20${match[1]}-${match[2]}`;
}

export function periodosRequeridos(
  escenario: Escenario,
  inicioSimulado: string,
) {
  if (escenario === "DIA_A_DIA" || !inicioSimulado) return [];

  const inicio = fechaLocalUtc(inicioSimulado);
  if (!inicio) return [];

  const fin = new Date(inicio.getTime());
  if (escenario === "SIMULACION_5D") {
    // Java valida hasta inicio + 5 días menos un nanosegundo. Para comparar meses basta 1 ms.
    fin.setTime(inicio.getTime() + 5 * 24 * 60 * 60 * 1000 - 1);
  }

  const resultado: string[] = [];
  let anio = inicio.getUTCFullYear();
  let mes = inicio.getUTCMonth() + 1;
  const anioFin = fin.getUTCFullYear();
  const mesFin = fin.getUTCMonth() + 1;

  while (anio < anioFin || (anio === anioFin && mes <= mesFin)) {
    resultado.push(`${anio}-${String(mes).padStart(2, "0")}`);
    mes += 1;
    if (mes === 13) {
      mes = 1;
      anio += 1;
    }
  }

  return resultado;
}

function periodoSiguiente(periodo: string) {
  const [anio, mes] = periodo.split("-").map(Number);
  return mes === 12 ? `${anio + 1}-01` : `${anio}-${String(mes + 1).padStart(2, "0")}`;
}

/** Colapso requiere ventas del mes de inicio y permite precargar también el mes siguiente. */
export function periodosAdmitidos(escenario: Escenario, inicioSimulado: string) {
  const requeridos = periodosRequeridos(escenario, inicioSimulado);
  if (escenario !== "COLAPSO" || requeridos.length === 0) return requeridos;
  return [requeridos[0], periodoSiguiente(requeridos[0])];
}

/** Una fecha elegida en el calendario también puede cubrir meses ya importados. */
export function mesInicialAutomatico(archivos: File[], inicioActual: string, inicioPorArchivo: boolean) {
  if (!archivos.length || (inicioActual && !inicioPorArchivo)) return null;
  return periodoDesdeArchivoVentas(archivos[0].name);
}

export function seleccionarArchivosMensuales(
  anteriores: File[], seleccion: File[], accion: "reemplazar" | "agregar",
  leerPeriodo: (nombre: string) => string | null, ejemplo: string,
): File[] {
  const porMes = new Map<string, File>();
  if (accion === "agregar") {
    for (const archivo of anteriores) {
      const mes = leerPeriodo(archivo.name);
      if (mes) porMes.set(mes, archivo);
    }
  }
  const nuevosMeses = new Set<string>();
  for (const archivo of seleccion) {
    const mes = leerPeriodo(archivo.name);
    if (!mes) throw new Error(`Nombre no válido: ${archivo.name}. Ejemplo: ${ejemplo}.`);
    if (nuevosMeses.has(mes)) throw new Error(`Selecciona un solo archivo por mes. Se repite ${periodoLegible(mes)}.`);
    nuevosMeses.add(mes);
    porMes.set(mes, archivo);
  }
  const meses = [...porMes.keys()].sort();
  if (meses.length > 2) throw new Error("Se admiten hasta dos meses. Usa «Reemplazar archivos» para cambiar la selección.");
  if (meses.length === 2 && periodoSiguiente(meses[0]) !== meses[1]) {
    throw new Error("Los dos meses deben ser consecutivos, por ejemplo diciembre y enero.");
  }
  return meses.map((mes) => porMes.get(mes)!);
}

/**
 * Meses cuyos bloqueos puede cargar Día a Día al iniciar: el mes actual y el siguiente (hora de Lima, UTC-5), pues la
 * operación parte de la hora actual y continúa en el tiempo.
 */
export function periodosBloqueosDiaADia(ahora: Date = new Date()) {
  const lima = new Date(ahora.getTime() - 5 * 60 * 60 * 1000);
  const anio = lima.getUTCFullYear();
  const mes = lima.getUTCMonth() + 1;
  const siguienteAnio = mes === 12 ? anio + 1 : anio;
  const siguienteMes = mes === 12 ? 1 : mes + 1;
  return [
    `${anio}-${String(mes).padStart(2, "0")}`,
    `${siguienteAnio}-${String(siguienteMes).padStart(2, "0")}`,
  ];
}

export function archivoVentasEsperado(periodo: string) {
  return `ventas.${periodo.replace("-", "")}.txt`;
}

export function periodoLegible(periodo: string) {
  const match = /^(\d{4})-(\d{2})$/.exec(periodo);
  if (!match) return periodo;

  const mes = Number(match[2]);
  return `${MESES[mes - 1] ?? match[2]} ${match[1]}`;
}

function fechaLocalUtc(valor: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(valor);
  if (!match) return null;

  const fecha = new Date(
    Date.UTC(
      Number(match[1]),
      Number(match[2]) - 1,
      Number(match[3]),
      Number(match[4]),
      Number(match[5]),
      Number(match[6] ?? 0),
    ),
  );

  return Number.isNaN(fecha.getTime()) ? null : fecha;
}
