package com.pucp.paqrap.modulos.escenarios.dto;

import java.time.Duration;
import java.time.Instant;
import java.util.List;

/** Las ventanas usan el reloj de la ejecución y los intervalos (ahora - 4h, ahora] y (ahora, ahora + 4h]. */
public record EntregasCuatroHoras(Instant instante, boolean detalleDisponible, List<Lote> entregadas,
                                 List<Lote> previstas) {
    public static final Duration VENTANA = Duration.ofHours(4);

    /** Un lote es el número de paquetes de un pedido atendidos en una parada de una ruta. */
    public record Lote(String pedidoId, String rutaId, String vehiculoId, int parada, Instant instante,
                       int paquetes, int acumuladoPrevio, boolean completa, Instant planificadoEn, Long planId, int totalPedido,
                       Despacho despacho) {
        public Lote(String pedidoId, String rutaId, String vehiculoId, int parada, Instant instante,
                    int paquetes, int acumuladoPrevio, boolean completa, Instant planificadoEn, Long planId, int totalPedido) {
            this(pedidoId, rutaId, vehiculoId, parada, instante, paquetes, acumuladoPrevio, completa, planificadoEn,
                    planId, totalPedido, null);
        }
    }

    /** Destino confirmado incluso si una carga mixta impide certificar un único almacén de salida. */
    public record Despacho(String almacenId, Instant salida, int x, int y) { }
}
