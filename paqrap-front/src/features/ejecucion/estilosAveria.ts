import type { TipoAveriaBackend } from "@/api/incidencias.dto";

export const ESTILOS_AVERIA = {
  MINOR: { nombre: "menor", codigo: "A1", color: "#854d0e", fondo: "#fef9c3" },
  INTERMEDIATE: { nombre: "intermedia", codigo: "A2", color: "#9a3412", fondo: "#ffedd5" },
  MAJOR: { nombre: "mayor", codigo: "A3", color: "#991b1b", fondo: "#fee2e2" },
} satisfies Record<TipoAveriaBackend, { nombre: string; codigo: string; color: string; fondo: string }>;
