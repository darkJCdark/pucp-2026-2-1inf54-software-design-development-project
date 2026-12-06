import type {
  AveriaResponseDto,
  RegistrarAveriaRequestDto,
  TipoAveriaBackend,
} from "@/api/incidencias.dto";

import {
  apiRequest,
} from "@/services/api";

export const incidenciasService = {
  obtenerConfiguracion(tipo: TipoAveriaBackend): Promise<{ duracionMinutos: number }> {
    return apiRequest(`/api/incidencias/averias/configuracion/${tipo}`);
  },
  actualizarConfiguracion(tipo: TipoAveriaBackend, duracionMinutos: number): Promise<{ duracionMinutos: number }> {
    return apiRequest(`/api/incidencias/averias/configuracion/${tipo}`, {
      method: "PUT", body: JSON.stringify({ duracionMinutos }),
    });
  },
  registrarAveria(
    request: RegistrarAveriaRequestDto,
  ): Promise<AveriaResponseDto> {
    return apiRequest<AveriaResponseDto>(
      "/api/incidencias/averias",
      {
        method: "POST",
        body: JSON.stringify(request),
      },
    );
  },
};
