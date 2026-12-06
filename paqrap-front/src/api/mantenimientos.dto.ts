export interface MantenimientoRequestDto {
  vehiculoId: string;
  fecha: string;
}

export interface MantenimientoResponseDto {
  vehiculoId: string;
  fecha: string;
}

export interface CargaMantenimientosResponseDto {
  programados: number;
  yaProgramados: number;
  filasRepetidas: number;
}
