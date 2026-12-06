package com.pucp.paqrap.modulos.planificacion.service;

import com.pucp.paqrap.modulos.escenarios.persistence.ScenarioExecutionEntity;
import com.pucp.paqrap.modulos.escenarios.repository.ScenarioExecutionRepository;
import com.pucp.paqrap.modulos.pedidos.entity.Order;
import com.pucp.paqrap.modulos.pedidos.persistence.OrderEntity;
import com.pucp.paqrap.modulos.pedidos.repository.OrderRepository;
import com.pucp.paqrap.modulos.planificacion.dto.ModoOperacion;
import com.pucp.paqrap.modulos.planificacion.algoritmo.simulatedannealing.AnnealingConfig;
import com.pucp.paqrap.modulos.planificacion.dto.PlanResponse;
import com.pucp.paqrap.modulos.planificacion.dto.ReplanificacionResponse;
import com.pucp.paqrap.modulos.planificacion.dto.SolicitudPlanificacion;
import com.pucp.paqrap.modulos.redvial.entity.RoadBlock;
import com.pucp.paqrap.modulos.redvial.persistence.RoadBlockEntity;
import com.pucp.paqrap.modulos.redvial.repository.RoadBlockRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Conecta el motor de escenarios con SA a través de {@link ReplanificacionService}: el primer ciclo crea el plan
 * inicial y los siguientes replanifican sin perder lo ya ejecutado (las rutas en marcha se conservan y sus
 * vehículos siguen ocupados hasta volver al central). En cada ciclo toma de la BD los pedidos llegados que la
 * ejecución aún no conoce y los bloqueos del horizonte, y guarda el último plan de cada ejecución (en memoria).
 */
@Component
public class PlanificadorSaAdapter implements PlanificadorCandidato, PlanVigente {

    private static final Logger log = LoggerFactory.getLogger(PlanificadorSaAdapter.class);
    /** El plazo más largo de un pedido: los bloqueos posteriores no afectan al plan. */
    private static final Duration HORIZONTE = Duration.ofHours(36);
    private static final int TAMANO_PAGINA = 500;

    @org.springframework.beans.factory.annotation.Autowired
    private com.pucp.paqrap.modulos.escenarios.service.EstadoOperativoEscenarios estadoOperativo;

    /** Meses de bloqueos cargados para cada ejecución; nulo en pruebas que construyen el componente a mano. */
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.pucp.paqrap.modulos.redvial.service.AlcanceBloqueos alcanceBloqueos;

    private final ReplanificacionService replanificacion;
    private final OrderRepository pedidoRepository;
    private final RoadBlockRepository bloqueoRepository;
    private final ScenarioExecutionRepository ejecucionRepository;
    private final int maxPedidos;
    private final long presupuestoMs;
    private final Map<Long, ReplanificacionResponse> ultimaReplanificacion = new ConcurrentHashMap<>();

    /** @param maxPedidos máximo de pedidos nuevos que se incorporan por ciclo; el resto entra en los siguientes */
    public PlanificadorSaAdapter(ReplanificacionService replanificacion, OrderRepository pedidoRepository,
                                 RoadBlockRepository bloqueoRepository, ScenarioExecutionRepository ejecucionRepository,
                                 @Value("${paqrap.planificacion.max-pedidos:100}") int maxPedidos,
                                 @Value("${paqrap.planificacion.presupuesto-ms:1500}") long presupuestoMs) {
        this.replanificacion = replanificacion;
        this.pedidoRepository = pedidoRepository;
        this.bloqueoRepository = bloqueoRepository;
        this.ejecucionRepository = ejecucionRepository;
        this.maxPedidos = maxPedidos;
        this.presupuestoMs = presupuestoMs;
    }

    @Override
    public ResultadoCiclo planificar(SolicitudCiclo solicitud) {
        long ejecucionId = solicitud.ejecucionId();
        Instant instante = solicitud.instante();
        ScenarioExecutionEntity ejecucion = ejecucionRepository.findById(ejecucionId).orElse(null);
        // Cada escenario solo atiende los pedidos que llegan desde su inicio simulado.
        Instant inicio = ejecucion != null ? ejecucion.getSimulationStartedAt() : Instant.EPOCH;
        List<RoadBlock> horizonte = bloqueosDelHorizonte(ejecucionId, instante);

        ReplanificacionResponse respuesta;
        if (solicitud.motivo() == Motivo.INICIAL || !replanificacion.estaIniciada(ejecucionId)) {
            replanificacion.finalizar(ejecucionId);
            List<Order> pedidos = pedidosNuevos(ejecucionId, inicio, instante);
            respuesta = replanificacion.iniciar(ejecucionId, new SolicitudPlanificacion(modo(ejecucion), instante,
                    pedidos, horizonte, ejecucion == null ? null : ejecucion.getSaSeed(), presupuestoMs, configuracionSa(ejecucion)));
        } else {
            List<RoadBlock> bloqueos = new ArrayList<>(horizonte);
            bloqueos.addAll(solicitud.bloqueosIniciados());
            respuesta = replanificacion.replanificar(ejecucionId, new ReplanificacionService.Eventos(
                    pedidosNuevos(ejecucionId, inicio, instante), bloqueos, solicitud.bloqueosTerminados(),
                    solicitud.averias(), solicitud.averiasTerminadas(), solicitud.tiposFlotaActualizados(), true), instante);
        }
        ultimaReplanificacion.put(ejecucionId, respuesta);
        PlanResponse plan = respuesta.plan();
        log.info("Ejecución {} ({} -> {} n.º {} en {}): {} rutas ({} conservadas, {} nuevas), {} no atendidos, {} ms",
                ejecucionId, solicitud.motivo(), respuesta.motivo(), respuesta.numeroReplanificacion(), instante,
                plan.rutas().size(), respuesta.rutasConservadas().size(), respuesta.rutasNuevas().size(),
                plan.noAtendidos().size(), plan.duracionMs());
        return new ResultadoCiclo(plan.colapso());
    }

    /** Bloqueos que se cruzan con [instante, instante + 36 h), solo de los meses cargados para la ejecución. */
    private List<RoadBlock> bloqueosDelHorizonte(long ejecucionId, Instant instante) {
        List<RoadBlockEntity> bloqueos = bloqueoRepository.buscarQueSeCruzan(instante, instante.plus(HORIZONTE));
        if (alcanceBloqueos != null) {
            bloqueos = alcanceBloqueos.filtrar(ejecucionId, bloqueos);
        }
        return bloqueos.stream().map(RoadBlockEntity::toDomain).toList();
    }

  @Override
    public Candidato preparar(SolicitudCiclo solicitud) {
        long ejecucionId = solicitud.ejecucionId();
        if (solicitud.motivo() == Motivo.INICIAL || !replanificacion.estaIniciada(ejecucionId)) {
            throw new IllegalStateException("El plan inicial debe publicarse de forma síncrona");
        }
        Instant instante = solicitud.instante();
        ScenarioExecutionEntity ejecucion = ejecucionRepository.findById(ejecucionId).orElse(null);
        Instant inicio = ejecucion != null ? ejecucion.getSimulationStartedAt() : Instant.EPOCH;
        List<RoadBlock> horizonte = bloqueosDelHorizonte(ejecucionId, instante);
        List<RoadBlock> bloqueos = new ArrayList<>(horizonte);
        bloqueos.addAll(solicitud.bloqueosIniciados());
        ReplanificacionService.Candidato preparado = replanificacion.prepararReplanificacion(ejecucionId,
                new ReplanificacionService.Eventos(pedidosNuevos(ejecucionId, inicio, instante), bloqueos,
                        solicitud.bloqueosTerminados(), solicitud.averias(), solicitud.averiasTerminadas(),
                        solicitud.tiposFlotaActualizados(), true), instante);
        return new CandidatoSa(ejecucionId, solicitud.motivo(), instante, preparado);
    }

    @Override
    public ResultadoCiclo confirmar(Candidato candidato) {
        if (!(candidato instanceof CandidatoSa preparado)) {
            throw new IllegalArgumentException("El candidato no pertenece a PlanificadorSaAdapter");
        }
        ReplanificacionResponse respuesta = replanificacion.confirmar(preparado.candidato());
        publicar(preparado.ejecucionId(), preparado.motivo(), preparado.instante(), respuesta);
        return new ResultadoCiclo(respuesta.plan().colapso());
    }

    @Override
    public void descartar(Candidato candidato) {
        if (!(candidato instanceof CandidatoSa preparado)) {
            throw new IllegalArgumentException("El candidato no pertenece a PlanificadorSaAdapter");
        }
        replanificacion.descartar(preparado.candidato());
    }

    private void publicar(long ejecucionId, Motivo motivoSolicitado, Instant instante, ReplanificacionResponse respuesta) {
        ultimaReplanificacion.put(ejecucionId, respuesta);
        PlanResponse plan = respuesta.plan();
        log.info("Ejecución {} ({} -> {} n.º {} en {}): {} rutas ({} conservadas, {} nuevas), {} no atendidos, {} ms",
                ejecucionId, motivoSolicitado, respuesta.motivo(), respuesta.numeroReplanificacion(), instante,
                plan.rutas().size(), respuesta.rutasConservadas().size(), respuesta.rutasNuevas().size(),
                plan.noAtendidos().size(), plan.duracionMs());
    }

    private record CandidatoSa(long ejecucionId, Motivo motivo, Instant instante,
                                ReplanificacionService.Candidato candidato) implements Candidato {
    }
    /** El estado de la replanificación se libera; el último plan se conserva para consultarlo. */
    @Override
    public void finalizar(long ejecucionId) {
        replanificacion.finalizar(ejecucionId);
    }

    @Override
    public Optional<ReplanificacionService.MetricasPlanificacion> metricas(long ejecucionId) {
        return replanificacion.metricas(ejecucionId);
    }

    @Override
    public Optional<PlanResponse> ultimoPlan(long ejecucionId) {
        return ultimaReplanificacion(ejecucionId).map(ReplanificacionResponse::plan);
    }

    /** Último plan con el detalle de la replanificación: rutas conservadas y nuevas, reasignados y no disponibles. */
    public Optional<ReplanificacionResponse> ultimaReplanificacion(long ejecucionId) {
        return Optional.ofNullable(ultimaReplanificacion.get(ejecucionId));
    }

    /** Pedidos llegados que la ejecución aún no conoce, en orden de llegada y hasta {@code maxPedidos}. */
    private List<Order> pedidosNuevos(long ejecucionId, Instant inicio, Instant instante) {
        List<Order> nuevos = new ArrayList<>();
        for (int pagina = 0; nuevos.size() < maxPedidos; pagina++) {
            List<OrderEntity> registrados = estadoOperativo != null
                    ? estadoOperativo.registrados(ejecucionId, inicio, instante, PageRequest.of(pagina, TAMANO_PAGINA))
                    : pedidoRepository.registradosEnDesde(inicio, instante, PageRequest.of(pagina, TAMANO_PAGINA));
            for (OrderEntity pedido : registrados) {
                if (nuevos.size() < maxPedidos && !replanificacion.conocePedido(ejecucionId, pedido.getOrderId())) {
                    nuevos.add(pedido.toDomain());
                }
            }
            if (registrados.size() < TAMANO_PAGINA) {
                break;
            }
        }
        return nuevos;
    }

    private AnnealingConfig configuracionSa(ScenarioExecutionEntity ejecucion) {
        return ejecucion == null ? PlanificadorSaService.configuracionPorDefecto()
                : PlanificadorSaService.configuracionConParametros(ejecucion.getSaInitialTemperature(),
                ejecucion.getSaMinimumTemperature(), ejecucion.getSaCoolingFactor(),
                ejecucion.getSaIterationsPerTemperature());
    }
    private ModoOperacion modo(ScenarioExecutionEntity ejecucion) {
        if (ejecucion == null) {
            return ModoOperacion.SIMULACION_5D;
        }
        return switch (ejecucion.getScenarioType()) {
            case DAY_TO_DAY -> ModoOperacion.DIA_A_DIA;
            case FIVE_DAY -> ModoOperacion.SIMULACION_5D;
            case COLLAPSE -> ModoOperacion.COLAPSO;
        };
    }
}
