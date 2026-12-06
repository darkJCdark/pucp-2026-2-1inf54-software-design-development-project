import { nivelSemaforo } from "@/features/configuracion/semaforo";

export function nivelSemaforoCarga(carga: number, capacidad: number, verdeHasta: number, ambarHasta: number) {
  return nivelSemaforo(capacidad > 0 ? carga / capacidad * 100 : 0, verdeHasta, ambarHasta);
}
