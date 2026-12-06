import type { TipoVehiculo } from "./ejecucion.types";

// Trazados en 24 × 24, usados por Konva y por la leyenda HTML.
export const SIMBOLOS_FLOTA_MAPA: Record<TipoVehiculo, { nombre: string; tinta: string; trazo: string; carroceria?: string }> = {
  AUTO: {
    nombre: "Automóvil", tinta: "#9d174d",
    trazo: "M2 15V10L5 9L8 5.5H14L17.5 10L21 11.5L22 15.5H20 M15 16H9 M4.5 16H2 M7 10H15.5 M9.5 5.8L9 10 M8.7 16A2.5 2.5 0 1 1 3.7 16A2.5 2.5 0 1 1 8.7 16Z M20 16A2.5 2.5 0 1 1 15 16A2.5 2.5 0 1 1 20 16Z",
  },
  MOTO: {
    nombre: "Motocicleta", tinta: "#166534",
    carroceria: "M3.5 8.7H8.7L10.6 10.3L14.5 8.5L16.8 10.2L13.1 14.4H8.6L6.5 12Z",
    trazo: "M8.4 16.8A3.2 3.2 0 1 1 2 16.8A3.2 3.2 0 1 1 8.4 16.8Z M22 16.8A3.2 3.2 0 1 1 15.6 16.8A3.2 3.2 0 1 1 22 16.8Z M5.2 16.8L8.2 11H12L14.6 8.7L17 9.2 M3.3 9.6H8.6L10.4 11 M7.8 12.8L10 16H13L16.5 10 M14.8 5.5H16.3L18.8 16.8",
  },
  BICICLETA: {
    nombre: "Bicicleta", tinta: "#92400e",
    trazo: "M8.1 17A3.2 3.2 0 1 1 1.7 17A3.2 3.2 0 1 1 8.1 17Z M22.3 17A3.2 3.2 0 1 1 15.9 17A3.2 3.2 0 1 1 22.3 17Z M5 17L9.5 9.5L13 17H5 M10.4 11H16L13 17 M7.9 8.3H10.8 M19.1 17L15.9 6H18.1",
  },
};

export const COLORES_VEHICULO: Record<TipoVehiculo, string> = {
  AUTO: "#EC4899", MOTO: "#22c55e", BICICLETA: "#f59e0b",
};
