package com.pucp.paqrap.modulos.escenarios.service;

import java.time.Instant;
import java.util.Map;

import com.pucp.paqrap.modulos.planificacion.dto.ParadaResponse;
import com.pucp.paqrap.modulos.planificacion.dto.RutaResponse;
import com.pucp.paqrap.modulos.redvial.entity.Location;

/** Metadatos de lectura para continuar midiendo desde el último almacén tras un cambio de ruta en la calle. */
public record OrigenTrayecto(String rutaId, Instant salidaRuta, String almacenId, Instant salidaAlmacen,
                            double kmPrevios) {

    static OrigenTrayecto alSalir(RutaResponse ruta, Location posicion, Map<Location, String> almacenes,
                                  OrigenTrayecto anterior) {
        String almacen = ruta.almacenInicialId();
        if (almacen == null) {
            if (!ruta.tramos().isEmpty()) {
                var primerTramo = ruta.tramos().getFirst();
                posicion = new Location(primerTramo.desdeX(), primerTramo.desdeY());
            }
            almacen = almacenes.get(posicion);
        }
        if (almacen != null) {
            return new OrigenTrayecto(ruta.id(), ruta.salida(), almacen, ruta.salida(), 0);
        }
        if (anterior == null) return null;
        return new OrigenTrayecto(ruta.id(), ruta.salida(), anterior.almacenId(), anterior.salidaAlmacen(),
                anterior.kmPrevios());
    }

    /** Se llama únicamente al retirar una ruta, en el instante de sustitución o de la avería que la detuvo. */
    static OrigenTrayecto alCortar(RutaResponse ruta, OrigenTrayecto origen, Instant corte) {
        if (corte.isBefore(ruta.salida())) return origen;
        Instant ultimoAlmacen = ruta.salida();
        for (ParadaResponse parada : ruta.paradas()) {
            Instant partida = parada.fin() != null ? parada.fin() : parada.llegada();
            if (partida == null || partida.isAfter(corte)) break;
            if (ParadaResponse.ALMACEN.equals(parada.tipo()) && parada.almacenId() != null) {
                origen = new OrigenTrayecto(ruta.id(), ruta.salida(), parada.almacenId(), partida, 0);
                ultimoAlmacen = partida;
            }
        }
        if (origen == null) return null;
        Double fin = KilometrajeUnidad.kmEnRuta(ruta, corte);
        Double inicio = KilometrajeUnidad.kmEnRuta(ruta, ultimoAlmacen);
        if (fin == null || inicio == null) return null;
        double km = origen.kmPrevios() + fin - inicio;
        return new OrigenTrayecto(ruta.id(), ruta.salida(), origen.almacenId(), origen.salidaAlmacen(), km);
    }
}
