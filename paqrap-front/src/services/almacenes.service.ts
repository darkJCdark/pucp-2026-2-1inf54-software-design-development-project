import type {
  AlmacenResponseDto,
} from "@/api/almacenes.dto";

import {
  apiRequest,
} from "@/services/api";

export interface CentralInicial {
  id: string;
  x: number;
  y: number;
  editable: boolean;
}

export const almacenesService = {
  consultarCentral(): Promise<CentralInicial> {
    return apiRequest("/api/almacenes/central/configuracion");
  },
  ubicarCentral(x: number, y: number, actual: CentralInicial): Promise<CentralInicial> {
    return apiRequest("/api/almacenes/central/configuracion", {
      method: "PUT", body: JSON.stringify({ x, y, desdeX: actual.x, desdeY: actual.y }),
    });
  },

  listar(): Promise<
    AlmacenResponseDto[]
  > {
    return apiRequest<
      AlmacenResponseDto[]
    >("/api/almacenes");
  },

  obtener(
    id: string,
  ): Promise<AlmacenResponseDto> {
    return apiRequest<AlmacenResponseDto>(
      `/api/almacenes/${encodeURIComponent(
        id,
      )}`,
    );
  },
};