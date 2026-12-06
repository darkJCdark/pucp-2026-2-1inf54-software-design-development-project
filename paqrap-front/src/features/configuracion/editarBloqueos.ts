/** Formato mensual del curso. Las marcas de los archivos están expresadas en hora local de Lima. */
export interface CamposBloqueo {
  inicio: string;
  fin: string;
  nodos: string;
}

export function camposDeLinea(linea: string, periodo: string): CamposBloqueo {
  const partes = /^(\d{2})d(\d{2})h(\d{2})m-(\d{2})d(\d{2})h(\d{2})m:(.*)$/.exec(linea.trim());
  if (!partes) return { inicio: "", fin: "", nodos: "" };
  const [, di, hi, mi, df, hf, mf, coordenadas] = partes;
  const valores = coordenadas.split(",");
  const pares: string[] = [];
  for (let i = 0; i < valores.length; i += 2) pares.push(valores.slice(i, i + 2).join(","));
  return { inicio: `${periodo}-${di}T${hi}:${mi}`, fin: `${periodo}-${df}T${hf}:${mf}`, nodos: pares.join("  ") };
}

function marca(fecha: string, periodo: string) {
  const partes = /^(\d{4}-\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(fecha);
  if (!partes || partes[1] !== periodo) throw new Error(`Usa una fecha de ${periodo} con hora y minutos.`);
  const [, , dia, hora, minuto] = partes;
  const ultimoDia = new Date(Date.UTC(Number(periodo.slice(0, 4)), Number(periodo.slice(5)), 0)).getUTCDate();
  if (+dia < 1 || +dia > ultimoDia || +hora > 23 || +minuto > 59) throw new Error("Revisa la fecha y la hora.");
  return `${dia}d${hora}h${minuto}m`;
}

export function lineaDeCampos({ inicio, fin, nodos }: CamposBloqueo, periodo: string) {
  const desde = marca(inicio, periodo);
  const hasta = marca(fin, periodo);
  if (fin <= inicio) throw new Error("El fin debe ser posterior al inicio del bloqueo.");

  const puntos = nodos.trim().replace(/\s*,\s*/g, ",").split(/[;\s]+/).map((par) => {
    if (!/^\d+,\d+$/.test(par)) throw new Error("Escribe cada nodo como X,Y y separa los nodos con espacios.");
    const [x, y] = par.split(",").map(Number);
    if (x > 70 || y > 50) throw new Error("Usa coordenadas entre 0 y 70 para X y entre 0 y 50 para Y.");
    return [x, y];
  });
  if (puntos.length < 2) throw new Error("Indica el origen y el destino del tramo.");
  for (let i = 1; i < puntos.length; i++) {
    const [x, y] = puntos[i];
    const [anteriorX, anteriorY] = puntos[i - 1];
    if ((x === anteriorX) === (y === anteriorY)) {
      throw new Error("Los nodos consecutivos deben ser distintos y formar un tramo horizontal o vertical.");
    }
  }
  return `${desde}-${hasta}:${puntos.flat().join(",")}`;
}

/** Edita solo la fila elegida. Las demás filas, líneas vacías y separadores se conservan. */
export function reemplazarLinea(texto: string, indice: number, nuevaLinea: string) {
  const piezas = texto.split(/(\r\n|\n|\r)/);
  const posicion = 2 * indice;
  if (!Number.isInteger(indice) || indice < 0 || posicion >= piezas.length) throw new Error("Selecciona una fila válida.");
  piezas[posicion] = nuevaLinea;
  return piezas.join("");
}
