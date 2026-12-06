import type { EntregasCuatroHorasDto, LoteEntregaDto } from "@/api/escenarios.dto";

export type PeriodoEntrega = "entregadas" | "previstas";
export type VistaEntrega = "pedidos" | "paquetes";

/** El servidor calcula paquetes y pedidos completos en un único instante de la ejecución. */
export function filtrarEntregas(
  datos: EntregasCuatroHorasDto, periodo: PeriodoEntrega, vista: VistaEntrega, texto: string,
) {
  const busqueda = texto.trim().toLocaleLowerCase();
  const filas = datos[periodo].filter(lote =>
    (vista === "paquetes" || lote.completa) && lote.paquetes > 0 &&
    (!busqueda || lote.pedidoId.toLowerCase().includes(busqueda) || lote.vehiculoId.toLowerCase().includes(busqueda)));
  return periodo === "entregadas" ? filas.reverse() : filas;
}

export function paginaEntregas(filas: LoteEntregaDto[], vista: VistaEntrega, pagina: number, tamano: number) {
  const total = vista === "paquetes" ? filas.reduce((n, fila) => n + fila.paquetes, 0) : filas.length;
  const ultima = Math.max(0, Math.ceil(total / tamano) - 1);
  const actual = Math.min(pagina, ultima);
  const inicio = actual * tamano;
  const fin = inicio + tamano;
  const items: { lote: LoteEntregaDto; numero: number | null }[] = [];
  let indice = 0;
  for (const lote of filas) {
    const cantidad = vista === "paquetes" ? lote.paquetes : 1;
    for (let i = Math.max(0, inicio - indice); i < Math.min(cantidad, fin - indice); i++) {
      items.push({ lote, numero: vista === "paquetes" ? i + 1 : null });
    }
    indice += cantidad;
    if (indice >= fin) break;
  }
  return { total, actual, ultima, items };
}
