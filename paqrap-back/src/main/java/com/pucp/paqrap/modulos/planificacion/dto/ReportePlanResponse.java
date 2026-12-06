package com.pucp.paqrap.modulos.planificacion.dto;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

/** Resumen del plan confirmado y sus paradas de entrega/almacén, tal como se guardaron. */
public record ReportePlanResponse(long planId, boolean factible, BigDecimal distanciaKm,
                                BigDecimal costo, List<Ruta> rutas) {
    public record Ruta(String id, String vehiculoId, Instant salida, BigDecimal distanciaKm, List<Parada> paradas) {}
    public record Parada(int orden, String pedidoId, String almacenId, Integer paquetes, int x, int y, Instant llegada) {}
}
