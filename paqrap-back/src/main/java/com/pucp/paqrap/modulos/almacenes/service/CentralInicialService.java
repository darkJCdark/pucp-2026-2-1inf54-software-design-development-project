package com.pucp.paqrap.modulos.almacenes.service;

import com.pucp.paqrap.comun.error.RecursoNoEncontradoException;
import com.pucp.paqrap.comun.error.ReglaNegocioException;
import com.pucp.paqrap.modulos.almacenes.persistence.WarehouseEntity;
import com.pucp.paqrap.modulos.almacenes.persistence.WarehouseKind;
import com.pucp.paqrap.modulos.almacenes.repository.WarehouseRepository;
import com.pucp.paqrap.modulos.flota.persistence.VehicleEntity;
import com.pucp.paqrap.modulos.flota.persistence.VehicleOperationalStatus;
import com.pucp.paqrap.modulos.flota.repository.VehicleRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Service
@Transactional(readOnly = true)
public class CentralInicialService {
    public record Configuracion(String id, int x, int y, boolean editable) { }

    private final WarehouseRepository almacenes;
    private final VehicleRepository vehiculos;

    public CentralInicialService(WarehouseRepository almacenes, VehicleRepository vehiculos) {
        this.almacenes = almacenes;
        this.vehiculos = vehiculos;
    }

    public Configuracion consultar() {
        WarehouseEntity central = almacenes.findFirstByWarehouseKindOrderByWarehouseIdAsc(WarehouseKind.CENTRAL)
                .orElseThrow(() -> new RecursoNoEncontradoException("Almacén", "central"));
        return configuracion(central, almacenes.hayHistorialOperativo() == 0);
    }

    // En InnoDB la lectura serializable protege también el caso «aún no hay ejecuciones»
    // mientras se guarda la ubicación y la posición inicial de las unidades.
    @Transactional(isolation = Isolation.SERIALIZABLE)
    public Configuracion ubicar(int x, int y, int desdeX, int desdeY) {
        WarehouseEntity central = almacenes.findFirstForUpdateByWarehouseKindOrderByWarehouseIdAsc(WarehouseKind.CENTRAL)
                .orElseThrow(() -> new RecursoNoEncontradoException("Almacén", "central"));
        if (almacenes.primeraEjecucionParaActualizar().isPresent() || almacenes.hayHistorialOperativo() != 0) {
            throw new ReglaNegocioException("La ubicación inicial se conserva desde la primera ejecución o movimiento.");
        }
        if (central.getX() == x && central.getY() == y) return configuracion(central, true);
        if (central.getX() != desdeX || central.getY() != desdeY) {
            throw new ReglaNegocioException("Otra persona actualizó la central. Vuelve a consultar su ubicación.");
        }
        if (almacenes.existsByXAndYAndWarehouseIdNot(x, y, central.getWarehouseId())) {
            throw new ReglaNegocioException("Ya hay otro almacén en esas coordenadas.");
        }
        List<VehicleEntity> flota = vehiculos.findAll();
        for (VehicleEntity unidad : flota) {
            if (unidad.getOperationalStatus() == VehicleOperationalStatus.IN_ROUTE || unidad.getCurrentLoad() != 0
                    || !unidad.getCurrentX().equals(central.getX()) || !unidad.getCurrentY().equals(central.getY())) {
                throw new ReglaNegocioException("La flota ya tiene actividad fuera de su posición inicial.");
            }
        }
        for (VehicleEntity unidad : flota) unidad.moverA(x, y, 0);
        central.ubicarEn(x, y);
        return configuracion(central, true);
    }

    private static Configuracion configuracion(WarehouseEntity central, boolean editable) {
        return new Configuracion(central.getWarehouseId(), central.getX(), central.getY(), editable);
    }
}
