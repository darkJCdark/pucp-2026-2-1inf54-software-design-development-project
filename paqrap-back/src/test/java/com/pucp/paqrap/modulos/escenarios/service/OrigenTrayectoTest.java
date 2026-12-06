package com.pucp.paqrap.modulos.escenarios.service;

import java.time.Instant;
import java.util.List;

import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

import com.pucp.paqrap.modulos.planificacion.dto.ParadaResponse;
import com.pucp.paqrap.modulos.planificacion.dto.RutaResponse;
import com.pucp.paqrap.modulos.planificacion.dto.TramoRutaResponse;

class OrigenTrayectoTest {
    @Test
    void mideDesdeElAlmacenIntermedioYDetieneElAvanceDuranteUnaEspera() {
        Instant t = Instant.parse("2026-12-01T08:00:00Z");
        var origen = new OrigenTrayecto("R", t, "CENTRAL", t, 0);
        var ruta = new RutaResponse("R", "TA01", "CAR", t, t.plusSeconds(90), 2, 0, List.of(
                new ParadaResponse(1, "ALMACEN", null, "EAST", 28, 14, 1, t.plusSeconds(10), t.plusSeconds(20), 0, 1),
                new ParadaResponse(2, "ENTREGA", "P", null, 29, 14, 1, t.plusSeconds(60), t.plusSeconds(90), 1, 0)),
                null, null, null, List.of(new TramoRutaResponse(1, 27, 14, 28, 14, t, t.plusSeconds(10)),
                new TramoRutaResponse(2, 28, 14, 29, 14, t.plusSeconds(40), t.plusSeconds(60))));
        assertEquals(1, OrigenTrayecto.alCortar(ruta, origen, t.plusSeconds(15)).kmPrevios());
        assertEquals(new OrigenTrayecto("R", t, "EAST", t.plusSeconds(20), 0), OrigenTrayecto.alCortar(ruta, origen, t.plusSeconds(35)));
        assertEquals(0.5, OrigenTrayecto.alCortar(ruta, origen, t.plusSeconds(50)).kmPrevios());
        var odometro = KilometrajeUnidad.inicial().continuar(ruta, t);
        assertEquals(1, odometro.en(t.plusSeconds(35)));
        assertEquals(1.5, odometro.detener(t.plusSeconds(50)).en(t.plusSeconds(90)));
        var recalculada = new RutaResponse(ruta.id(), ruta.vehiculoId(), "CAR", t, t.plusSeconds(90), 2, 0,
                ruta.paradas(), null, null, null, List.of(ruta.tramos().getFirst(),
                new TramoRutaResponse(2, 28,14, 29,14, t.plusSeconds(35),t.plusSeconds(50))));
        assertEquals(1, odometro.continuar(recalculada, t.plusSeconds(40)).en(t.plusSeconds(40)));
        assertEquals(2, odometro.en(t.plusSeconds(90)));

    }
}
