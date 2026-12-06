package com.pucp.paqrap.modulos.planificacion.repository;

import java.time.Instant;
import org.springframework.data.jpa.repository.Query;
import com.pucp.paqrap.modulos.planificacion.persistence.RouteStopEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface RouteStopRepository extends JpaRepository<RouteStopEntity, Long> {

    interface ParadaReporte {
        long getClaveRuta();
        int getOrden();
        String getPedidoId();
        String getAlmacenId();
        Integer getPaquetes();
        int getX();
        int getY();
        Instant getLlegada();
    }

    @Query("""
            select s.route.routeId as claveRuta, s.sequenceNo as orden, p.orderId as pedidoId,
                   a.warehouseId as almacenId, s.deliveredPackages as paquetes, s.x as x, s.y as y,
                   s.plannedArrivalAt as llegada
            from RouteStopEntity s left join s.order p left join s.warehouse a
            where s.route.plan.planId = :planId order by s.route.routeId, s.sequenceNo
            """)
    List<ParadaReporte> paradasDelReporte(long planId);

    List<RouteStopEntity> findByRouteRouteIdOrderBySequenceNoAsc(long routeId);
}
