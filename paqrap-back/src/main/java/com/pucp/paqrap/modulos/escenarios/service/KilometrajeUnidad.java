package com.pucp.paqrap.modulos.escenarios.service;

import java.time.Duration;
import java.time.Instant;

import com.pucp.paqrap.modulos.planificacion.dto.RutaResponse;
import com.pucp.paqrap.modulos.planificacion.dto.TramoRutaResponse;

/** Lectura inmutable del odómetro. Al parar queda únicamente el kilometraje acumulado. */
record KilometrajeUnidad(RutaResponse ruta, Double baseKm) {
    static KilometrajeUnidad inicial() {
        return new KilometrajeUnidad(null, 0.0);
    }

    Double en(Instant instante) {
        if (ruta == null || baseKm == null) return baseKm;
        Double avance = kmEnRuta(ruta, instante);
        return avance == null ? null : Math.max(0.0, baseKm + avance);
    }

    KilometrajeUnidad continuar(RutaResponse nueva, Instant instante) {
        // Una reprogramación puede recalcular el prefijo ya recorrido. Empalmar las lecturas en la hora del cambio.
        Double anterior = en(instante);
        Double prefijoNuevo = kmEnRuta(nueva, instante);
        return new KilometrajeUnidad(nueva, anterior == null || prefijoNuevo == null ? null : anterior - prefijoNuevo);
    }

    KilometrajeUnidad detener(Instant instante) {
        return new KilometrajeUnidad(null, en(instante));
    }

    static Double kmEnRuta(RutaResponse ruta, Instant instante) {
        var calles = ruta.tramos();
        if (calles.isEmpty()) {
            if (!instante.isAfter(ruta.salida()) || ruta.distanciaKm() == 0) return 0.0;
            if (ruta.llegadaFinal() != null && !instante.isBefore(ruta.llegadaFinal())) return ruta.distanciaKm();
            return null; // Un plan antiguo sin calles temporizadas no permite conocer una distancia parcial exacta.
        }
        int desde = 0, hasta = calles.size();
        while (desde < hasta) {
            int medio = (desde + hasta) >>> 1;
            if (!instante.isBefore(calles.get(medio).llegada())) desde = medio + 1;
            else hasta = medio;
        }
        if (desde == calles.size()) return (double) desde;
        TramoRutaResponse calle = calles.get(desde);
        if (!instante.isAfter(calle.salida())) return (double) desde;
        return desde + (double) Duration.between(calle.salida(), instante).toNanos()
                / Duration.between(calle.salida(), calle.llegada()).toNanos();
    }
}
