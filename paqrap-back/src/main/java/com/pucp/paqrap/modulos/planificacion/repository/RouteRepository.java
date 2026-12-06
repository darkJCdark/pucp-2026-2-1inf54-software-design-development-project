package com.pucp.paqrap.modulos.planificacion.repository;

import java.math.BigDecimal;
import java.time.Instant;
import org.springframework.data.jpa.repository.Query;
import com.pucp.paqrap.modulos.planificacion.persistence.RouteEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface RouteRepository extends JpaRepository<RouteEntity, Long> {

    interface RutaReporte {
        long getClave();
        String getRutaId();
        String getVehiculoId();
        Instant getSalida();
        BigDecimal getDistanciaKm();
    }

    @Query("""
            select r.routeId as clave, r.operationalRouteId as rutaId, r.vehicle.vehicleId as vehiculoId,
                   r.departureAt as salida, r.totalDistanceKm as distanciaKm
            from RouteEntity r where r.plan.planId = :planId order by r.routeId
            """)
    List<RutaReporte> rutasDelReporte(long planId);

    List<RouteEntity> findByPlanPlanIdOrderByRouteIdAsc(long planId);
}
