package com.pucp.paqrap.modulos.flota.service;

import com.pucp.paqrap.comun.error.RecursoNoEncontradoException;
import com.pucp.paqrap.comun.error.ReglaNegocioException;
import com.pucp.paqrap.modulos.flota.dto.MantenimientoRequest;
import com.pucp.paqrap.modulos.flota.dto.MantenimientoResponse;
import com.pucp.paqrap.modulos.flota.persistence.MaintenanceDayEntity;
import com.pucp.paqrap.modulos.flota.repository.MaintenanceDayRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.List;
import java.util.HashSet;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.Set;
import com.pucp.paqrap.modulos.flota.repository.VehicleRepository;
import com.pucp.paqrap.modulos.flota.dto.CargaMantenimientosResponse;
import org.springframework.jdbc.core.JdbcTemplate;

/** Programación del mantenimiento preventivo: un vehículo no se planifica el día que tiene mantenimiento. */
@Service
@Transactional(readOnly = true)
public class MantenimientoService {

    private final MaintenanceDayRepository mantenimientoRepository;
    private final VehicleRepository vehiculos;
    private final JdbcTemplate jdbc;

    public MantenimientoService(MaintenanceDayRepository mantenimientoRepository, VehicleRepository vehiculos, JdbcTemplate jdbc) {
        this.mantenimientoRepository = mantenimientoRepository;
        this.vehiculos = vehiculos;
        this.jdbc = jdbc;
    }

    public List<MantenimientoResponse> listar(String vehiculoId, LocalDate desde, LocalDate hasta) {
        if (desde != null && hasta != null && hasta.isBefore(desde)) {
            throw new IllegalArgumentException("'hasta' no puede ser anterior a 'desde'");
        }
        return mantenimientoRepository.buscar(vehiculoId, desde, hasta).stream()
                .map(MantenimientoResponse::de)
                .toList();
    }

    @Transactional
    public MantenimientoResponse programar(MantenimientoRequest request) {
        if (vehiculos.bloquearParaMantenimiento(request.vehiculoId()).isEmpty()) {
            throw new RecursoNoEncontradoException("Vehículo", request.vehiculoId());
        }
        MaintenanceDayEntity.Id id = new MaintenanceDayEntity.Id(request.vehiculoId(), request.fecha());
        if (mantenimientoRepository.existsById(id)) {
            throw new ReglaNegocioException("El vehículo " + request.vehiculoId()
                    + " ya tiene mantenimiento programado el " + request.fecha());
        }
        MaintenanceDayEntity guardado = mantenimientoRepository.save(
                new MaintenanceDayEntity(request.vehiculoId(), request.fecha()));
        return MantenimientoResponse.de(guardado);
    }

    @Transactional
    public CargaMantenimientosResponse importar(ArchivoMantenimientos archivo) {
        var calendario = new TreeMap<String, TreeSet<LocalDate>>();
        archivo.filas().keySet().forEach(fila -> calendario.computeIfAbsent(fila.vehiculoId(), id -> new TreeSet<>()).add(fila.fecha()));

        // Bloquear siempre en el mismo orden. Validar todos los vehículos antes de guardar.
        for (var grupo : calendario.entrySet()) {
            var vehiculo = vehiculos.bloquearParaMantenimiento(grupo.getKey());
            if (vehiculo.isEmpty() || !vehiculo.get().getVehicleId().equals(grupo.getKey())) {
                int linea = archivo.filas().get(new MantenimientoRequest(grupo.getKey(), grupo.getValue().first()));
                throw new IllegalArgumentException("Línea " + linea + ": código de vehículo desconocido: " + grupo.getKey());
            }
        }
        int nuevos = 0;
        for (var grupo : calendario.entrySet()) {
            String id = grupo.getKey();
            var fechas = grupo.getValue();
            Set<LocalDate> programadas = new HashSet<>();
            mantenimientoRepository.buscar(id, fechas.first(), fechas.last())
                    .forEach(m -> programadas.add(m.getMaintenanceDate()));
            List<LocalDate> faltantes = fechas.stream().filter(fecha -> !programadas.contains(fecha)).toList();
            if (!faltantes.isEmpty()) {
                jdbc.batchUpdate("insert into maintenance_days (vehicle_id, maintenance_date) values (?, ?)",
                        faltantes, 500, (fila, fecha) -> {
                            fila.setString(1, id);
                            fila.setObject(2, fecha);
                        });
                nuevos += faltantes.size();
            }
        }
        return new CargaMantenimientosResponse(nuevos, archivo.filas().size() - nuevos, archivo.repetidas());
    }

    @Transactional
    public void cancelar(String vehiculoId, LocalDate fecha) {
        vehiculos.bloquearParaMantenimiento(vehiculoId);
        MaintenanceDayEntity.Id id = new MaintenanceDayEntity.Id(vehiculoId, fecha);
        if (!mantenimientoRepository.existsById(id)) {
            throw new RecursoNoEncontradoException("Mantenimiento", vehiculoId + " " + fecha);
        }
        mantenimientoRepository.deleteById(id);
    }
}
