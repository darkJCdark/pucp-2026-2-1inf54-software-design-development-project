package com.pucp.paqrap.modulos.planificacion.service;

import com.pucp.paqrap.comun.error.RecursoNoEncontradoException;
import com.pucp.paqrap.modulos.planificacion.dto.ReportePlanResponse;
import com.pucp.paqrap.modulos.planificacion.repository.PlanRepository;
import com.pucp.paqrap.modulos.planificacion.repository.RouteRepository;
import com.pucp.paqrap.modulos.planificacion.repository.RouteStopRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Service
public class ReportePlanService {
    private final PlanRepository planes;
    private final RouteRepository rutas;
    private final RouteStopRepository paradas;

    public ReportePlanService(PlanRepository planes, RouteRepository rutas, RouteStopRepository paradas) {
        this.planes = planes;
        this.rutas = rutas;
        this.paradas = paradas;
    }

    /** El plan elegido es inmutable. Las dos proyecciones evitan cargar entidades por cada parada. */
    @Transactional(readOnly = true)
    public ReportePlanResponse ultimoConfirmado(long ejecucionId) {
        var plan = planes.findFirstByExecutionExecutionIdOrderByPlanIdDesc(ejecucionId)
                .orElseThrow(() -> new RecursoNoEncontradoException("Plan confirmado de la ejecución", ejecucionId));
        Map<Long, List<ReportePlanResponse.Parada>> porRuta = new HashMap<>();
        for (var parada : paradas.paradasDelReporte(plan.getPlanId())) {
            porRuta.computeIfAbsent(parada.getClaveRuta(), id -> new ArrayList<>()).add(
                    new ReportePlanResponse.Parada(parada.getOrden(), parada.getPedidoId(), parada.getAlmacenId(),
                            parada.getPaquetes(), parada.getX(), parada.getY(), parada.getLlegada()));
        }
        var resultado = rutas.rutasDelReporte(plan.getPlanId()).stream().map(ruta -> new ReportePlanResponse.Ruta(
                ruta.getRutaId(), ruta.getVehiculoId(), ruta.getSalida(), ruta.getDistanciaKm(),
                porRuta.getOrDefault(ruta.getClave(), List.of()))).toList();
        return new ReportePlanResponse(plan.getPlanId(), plan.isFeasible(), plan.getTotalDistanceKm(), plan.getTotalCost(), resultado);
    }
}
