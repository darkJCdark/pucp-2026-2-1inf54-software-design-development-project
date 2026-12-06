package com.pucp.paqrap.modulos.escenarios.service;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.IdentityHashMap;
import java.util.List;
import java.util.Map;
import java.util.NavigableMap;
import java.util.Optional;
import java.util.TreeMap;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.pucp.paqrap.comun.error.ReglaNegocioException;
import com.pucp.paqrap.modulos.escenarios.dto.EntregasCuatroHoras;
import com.pucp.paqrap.modulos.escenarios.dto.EntregasCuatroHoras.Despacho;
import com.pucp.paqrap.modulos.escenarios.dto.EntregasCuatroHoras.Lote;
import com.pucp.paqrap.modulos.almacenes.persistence.WarehouseEntity;
import com.pucp.paqrap.modulos.almacenes.persistence.WarehouseKind;
import com.pucp.paqrap.modulos.almacenes.repository.WarehouseRepository;
import com.pucp.paqrap.modulos.almacenes.service.InventarioService;
import com.pucp.paqrap.modulos.flota.persistence.VehicleEntity;
import com.pucp.paqrap.modulos.flota.persistence.VehicleOperationalStatus;
import com.pucp.paqrap.modulos.flota.repository.VehicleRepository;
import com.pucp.paqrap.modulos.incidencias.entity.BreakdownEvent;
import com.pucp.paqrap.modulos.incidencias.entity.BreakdownResolution;
import com.pucp.paqrap.modulos.incidencias.persistence.BreakdownEventEntity;
import com.pucp.paqrap.modulos.incidencias.repository.BreakdownEventRepository;
import com.pucp.paqrap.modulos.incidencias.service.BreakdownAvailabilityCalculator;
import com.pucp.paqrap.modulos.pedidos.entity.OrderStatus;
import com.pucp.paqrap.modulos.pedidos.persistence.OrderEntity;
import com.pucp.paqrap.modulos.pedidos.persistence.OrderStatusHistoryEntity;
import com.pucp.paqrap.modulos.pedidos.repository.OrderRepository;
import com.pucp.paqrap.modulos.pedidos.repository.OrderStatusHistoryRepository;
import com.pucp.paqrap.modulos.planificacion.dto.ParadaResponse;
import com.pucp.paqrap.modulos.planificacion.dto.PlanResponse;
import com.pucp.paqrap.modulos.planificacion.dto.RutaResponse;
import com.pucp.paqrap.modulos.planificacion.entity.ShiftSchedule;
import com.pucp.paqrap.modulos.planificacion.service.PlanVigente;
import com.pucp.paqrap.modulos.planificacion.service.PosicionRuta;
import com.pucp.paqrap.modulos.redvial.entity.Location;

/**
 * Ejecuta en el tiempo simulado el plan vigente de SA: en cada tick aplica, en orden cronológico, lo que ocurrió en
 * el intervalo (desde, hasta] del reloj. Actualiza el estado y la posición de los vehículos, el estado y la entrega
 * de los pedidos (con su historial), los despachos de inventario y las métricas de la ejecución.
 *
 * <p>Solo se ejecuta el último plan: cuando el planificador entrega uno nuevo, reemplaza al anterior desde su hora
 * de planificación. Lo ya ejecutado (pedidos entregados, posiciones) no se deshace.
 */
@Service
public class EjecutorPlanService {

    private static final Logger log = LoggerFactory.getLogger(EjecutorPlanService.class);

    @org.springframework.beans.factory.annotation.Autowired
    private com.pucp.paqrap.modulos.escenarios.service.EstadoOperativoEscenarios estadoOperativo;

    private final PlanVigente planVigente;
    private final OrderRepository pedidoRepository;
    private final OrderStatusHistoryRepository historialRepository;
    private final VehicleRepository vehiculoRepository;
    private final WarehouseRepository almacenRepository;
    private final BreakdownEventRepository averiaRepository;
    private final InventarioService inventarioService;
    private final BreakdownAvailabilityCalculator calculadoraAverias =
            new BreakdownAvailabilityCalculator(ShiftSchedule.defaultSchedule());
    private final Map<Long, EstadoEjecucion> estados = new ConcurrentHashMap<>();

    public EjecutorPlanService(PlanVigente planVigente, OrderRepository pedidoRepository,
                               OrderStatusHistoryRepository historialRepository, VehicleRepository vehiculoRepository,
                               WarehouseRepository almacenRepository, BreakdownEventRepository averiaRepository,
                               InventarioService inventarioService) {
        this.planVigente = planVigente;
        this.pedidoRepository = pedidoRepository;
        this.historialRepository = historialRepository;
        this.vehiculoRepository = vehiculoRepository;
        this.almacenRepository = almacenRepository;
        this.averiaRepository = averiaRepository;
        this.inventarioService = inventarioService;
    }

    /** Resultados acumulados de una ejecución. */
    public record Metricas(int pedidosEntregados, int entregadosATiempo, int paquetesEntregados, double distanciaKm,
                           double costo) {
    }

    /**
     * Prepara una ejecución nueva: la flota vuelve al almacén central, vacía y disponible (salvo las unidades
     * marcadas UNAVAILABLE), y los pedidos del periodo simulado vuelven a REGISTERED.
     */
    @Transactional
    public void prepararInicio(long ejecucionId, Instant inicioSimulado) {
        estados.put(ejecucionId, new EstadoEjecucion());
        if (estadoOperativo != null && estadoOperativo.aislada(ejecucionId)) {
            log.info("Ejecución {}: estado virtual aislado preparado; no se reinician datos de Día a Día", ejecucionId);
            return;
        }
        historialRepository.borrarEjecucionDesde(inicioSimulado);
        int pedidos = pedidoRepository.reiniciarDesde(inicioSimulado);

        Optional<WarehouseEntity> central = almacenRepository.findAll().stream()
                .filter(almacen -> almacen.getWarehouseKind() == WarehouseKind.CENTRAL)
                .findFirst();
        int vehiculos = 0;
        if (central.isEmpty()) {
            log.warn("Ejecución {}: no hay almacén central registrado; la flota no se reinicia", ejecucionId);
        } else {
            for (VehicleEntity vehiculo : vehiculoRepository.findAll()) {
                if (vehiculo.getOperationalStatus() != VehicleOperationalStatus.UNAVAILABLE) {
                    vehiculo.reiniciarEn(central.get().getX(), central.get().getY());
                    vehiculos++;
                }
            }
        }
        log.info("Ejecución {}: {} vehículos al almacén central, {} pedidos del periodo reiniciados",
                ejecucionId, vehiculos, pedidos);
    }

    /** Aplica el plan vigente en el intervalo simulado (desde, hasta]. */
    @Transactional
    public void avanzar(long ejecucionId, Instant desde, Instant hasta) {
        EstadoEjecucion estado = estados.computeIfAbsent(ejecucionId, id -> new EstadoEjecucion());
        estado.entregasRecientes.headMap(hasta.minus(EntregasCuatroHoras.VENTANA), true).clear();
        List<BreakdownEvent> averias = averiaRepository
                .buscar(null, null, ejecucionId, null, hasta.plusNanos(1)).stream()
                .map(BreakdownEventEntity::toDomain)
                .toList();
        Optional<PlanResponse> vigente = planVigente.ultimoPlan(ejecucionId);
        if (vigente.isEmpty()) {
            trasladarAveriadosAlCentral(ejecucionId, averias, desde, hasta);
            return;
        }
        PlanResponse plan = vigente.get();
        Instant inicioVentana = desde;
        if (plan != estado.plan) {
            // Plan nuevo: reemplaza al anterior desde su hora de planificación (incluida). Las rutas en curso que la
            // replanificación conservó siguen ejecutándose con su versión del plan nuevo.
            liberarVehiculosSinRuta(ejecucionId, estado, plan);
            Map<String, RutaEnCurso> continuadas = continuadas(estado, plan);
            for (var anterior : estado.rutas.entrySet()) {
                String id = anterior.getKey();
                KilometrajeUnidad km = estado.kilometrajes.getOrDefault(id, KilometrajeUnidad.inicial());
                if (continuadas.containsKey(id)) {
                    estado.kilometrajes.put(id, km.continuar(continuadas.get(id).ruta, plan.planificadoEn()));
                    continue;
                }
                RutaEnCurso retirada = anterior.getValue();
                Instant corte = retirada.interrumpidaEn == null || retirada.interrumpidaEn.isAfter(plan.planificadoEn())
                        ? plan.planificadoEn() : retirada.interrumpidaEn;
                estado.kilometrajes.put(id, km.detener(corte));
                OrigenTrayecto anteriorAlCorte = OrigenTrayecto.alCortar(retirada.ruta,
                        estado.origenesRuta.remove(anterior.getKey()), corte);
                estado.origenesAlCorte.put(anterior.getKey(), anteriorAlCorte);
            }
            estado.plan = plan;
            estado.rutas.clear();
            estado.rutas.putAll(continuadas);
            estado.continuadas.clear();
            continuadas.values().forEach(enCurso -> estado.continuadas.add(enCurso.ruta));
            // La replanificación puede sumar entregas a una ruta que ya salió (inserción, viaje encadenado, trasvase):
            // esos pedidos ya tienen unidad, aunque su ruta no vuelva a "salir" (Semana 13).
            continuadas.values().forEach(enCurso -> asignarEntregasNuevas(ejecucionId, enCurso.ruta,
                    plan.planificadoEn()));
            if (!plan.planificadoEn().isAfter(desde)) {
                inicioVentana = plan.planificadoEn().minusNanos(1);
            }
        }

        for (Evento evento : eventos(plan, inicioVentana, desde, estado.continuadas, estado.rutas, hasta, averias)) {
            aplicar(ejecucionId, estado, evento, averias);
        }
        trasladarAveriadosAlCentral(ejecucionId, averias, desde, hasta);
    }

    /** Rutas en curso que siguen en el plan nuevo (mismo vehículo, id y salida), ya ligadas a su versión nueva. */
    private Map<String, RutaEnCurso> continuadas(EstadoEjecucion estado, PlanResponse nuevo) {
        Map<String, RutaEnCurso> continuadas = new HashMap<>();
        for (RutaResponse ruta : nuevo.rutas()) {
            RutaEnCurso enCurso = estado.rutas.get(ruta.vehiculoId());
            if (enCurso != null && !enCurso.interrumpida && enCurso.ruta.id().equals(ruta.id())
                    && enCurso.ruta.salida() != null && enCurso.ruta.salida().equals(ruta.salida())) {
                enCurso.ruta = ruta;
                continuadas.put(ruta.vehiculoId(), enCurso);
            }
        }
        return continuadas;
    }

    /**
     * Posición sobre los RoadLeg reales del plan, redondeada al nodo más cercano.
     * Usa la misma geometría temporal que el frontend, también al registrar una avería.
     */
    public Optional<Location> posicionEstimada(long ejecucionId, String vehiculoId, Instant instante) {
        EstadoEjecucion estado = estados.get(ejecucionId);
        VehicleEntity vehiculo = vehiculo(ejecucionId, vehiculoId).orElse(null);
        if (estado == null || estado.plan == null || vehiculo == null
                || vehiculo.getOperationalStatus() != VehicleOperationalStatus.IN_ROUTE) {
            return Optional.empty();
        }
        return estado.plan.rutas().stream()
                .filter(ruta -> ruta.vehiculoId().equals(vehiculoId))
                .findFirst()
                .map(ruta -> posicionEnRuta(ruta, vehiculo.getCurrentX(), vehiculo.getCurrentY(), instante));
    }

/**
 * Si el conductor está tomando su refrigerio
 * en {@code instante}, devuelve la hora en que
 * termina ese refrigerio.
 *
 * Nueva semántica:
 *
 * llegada
 *   -> servicio
 * inicioRefrigerio
 *   -> refrigerio
 * fin
 */
public Optional<Instant> refrigerioHasta(
        long ejecucionId,
        String vehiculoId,
        Instant instante
) {

    EstadoEjecucion estado =
            estados.get(
                    ejecucionId
            );

    if (
            estado == null ||
            estado.plan == null
    ) {
        return Optional.empty();
    }

    return estado
            .plan
            .rutas()
            .stream()

            .filter(
                    ruta ->
                            ruta
                                    .vehiculoId()
                                    .equals(
                                            vehiculoId
                                    )
            )

            .flatMap(
                    ruta ->
                            ruta
                                    .paradas()
                                    .stream()
            )

            .filter(
                    parada ->
                            parada.inicioRefrigerio() != null &&
                            parada.fin() != null &&
                            !instante.isBefore(
                                    parada.inicioRefrigerio()
                            ) &&
                            instante.isBefore(
                                    parada.fin()
                            )
            )

            .map(
                    ParadaResponse::fin
            )

            .findFirst();
}

    /** Mantiene este punto de entrada para el ejecutor; el cálculo puro se comparte en PosicionRuta. */
    static Location posicionEnRuta(RutaResponse ruta, int xActual, int yActual, Instant instante) {
        return PosicionRuta.estimar(ruta, xActual, yActual, instante);
    }

    public Double kmRecorridos(long ejecucionId, String vehiculoId, Instant instante) {
        EstadoEjecucion estado = estados.get(ejecucionId);
        if (estado == null) return null;
        KilometrajeUnidad km = estado.kilometrajes.get(vehiculoId);
        if (km == null) return 0.0;
        return km.en(instante);
    }

    public OrigenTrayecto origenTrayecto(long ejecucionId, String vehiculoId) {
        EstadoEjecucion estado = estados.get(ejecucionId);
        return estado == null ? null : estado.origenesRuta.get(vehiculoId);
    }

    /** Se conservan al terminar la ejecución, hasta que el backend se reinicie. */
    public Optional<Metricas> metricas(long ejecucionId) {
        return Optional.ofNullable(estados.get(ejecucionId)).map(EstadoEjecucion::metricas);
    }

    /** Lectura bajo el monitor del motor, que también protege el avance. No realiza consultas SQL. */
    EntregasCuatroHoras capturarEntregas(long id, Instant ahora, Instant hastaPrevistas) {
        EstadoEjecucion estado = estados.get(id);
        if (estado == null) {
            return new EntregasCuatroHoras(ahora, false, List.of(), List.of());
        }
        List<Lote> entregadas = estado.entregasRecientes.subMap(
                ahora.minus(EntregasCuatroHoras.VENTANA), false, ahora, true)
                .values().stream().flatMap(List::stream).toList();
        List<Lote> previstas = new ArrayList<>();
        if (hastaPrevistas != null) {
            planVigente.ultimoPlan(id).ifPresent(plan -> {
                for (RutaResponse ruta : plan.rutas()) {
                    if (ruta.salida() == null || ruta.llegadaFinal() == null) continue;
                    RutaEnCurso curso = estado.rutas.get(ruta.vehiculoId());
                    boolean misma = curso != null && curso.ruta.id().equals(ruta.id())
                            && ruta.salida().equals(curso.ruta.salida());
                    if (misma && curso.interrumpida) continue;
                    int primera = misma ? curso.alcanzadas : 0;
                    for (int i = primera; i < ruta.paradas().size(); i++) {
                        ParadaResponse parada = ruta.paradas().get(i);
                        Instant llegada = parada.llegada();
                        if (llegada == null || llegada.isAfter(hastaPrevistas)) break;
                        if (llegada.isAfter(ahora) && ParadaResponse.ENTREGA.equals(parada.tipo())
                                && parada.pedidoId() != null && parada.paquetes() > 0) {
                            previstas.add(new Lote(parada.pedidoId(), ruta.id(), ruta.vehiculoId(), parada.orden(),
                                    llegada, parada.paquetes(), estado.paquetesPorPedido.getOrDefault(parada.pedidoId(), 0),
                                    false, plan.planificadoEn(), ruta.planPersistedId(), 0));
                        }
                    }
                }
            });
        }
        previstas.sort(Comparator.comparing(Lote::instante).thenComparing(Lote::vehiculoId)
                .thenComparingInt(Lote::parada));
        return new EntregasCuatroHoras(ahora, true, entregadas, previstas);
    }

    /** Se ejecuta fuera del candado del motor. La cantidad original de un pedido es inmutable. */
    EntregasCuatroHoras completarPrevisiones(long id, EntregasCuatroHoras captura) {
        if (captura.previstas().isEmpty()) return captura;
        Set<String> ids = new java.util.HashSet<>();
        captura.previstas().forEach(lote -> ids.add(lote.pedidoId()));
        Map<String, Integer> cantidades = new HashMap<>();
        if (estadoOperativo != null && estadoOperativo.aislada(id)) {
            // pedido() en una ejecución aislada lee su catálogo virtual, incluso con otro Día a Día activo.
            ids.forEach(key -> estadoOperativo.pedido(id, key).ifPresent(p -> cantidades.put(key, p.getPackages())));
        } else {
            // Una sola consulta por conjunto; únicamente si el usuario abrió el filtro de entregas.
            pedidoRepository.findAllById(ids).forEach(p -> cantidades.put(p.getOrderId(), p.getPackages()));
        }
        List<Lote> previstas = new ArrayList<>();
        Map<String, Integer> proyectados = new HashMap<>();
        for (Lote lote : captura.previstas()) {
            Integer total = cantidades.get(lote.pedidoId());
            if (total == null) continue;
            int previos = proyectados.getOrDefault(lote.pedidoId(), lote.acumuladoPrevio());
            int paquetes = Math.min(lote.paquetes(), total - previos);
            if (paquetes <= 0) continue;
            int acumulado = previos + paquetes;
            proyectados.put(lote.pedidoId(), acumulado);
            previstas.add(new Lote(lote.pedidoId(), lote.rutaId(), lote.vehiculoId(), lote.parada(), lote.instante(),
                    paquetes, previos, acumulado == total, lote.planificadoEn(), lote.planId(), total));
        }
        return new EntregasCuatroHoras(captura.instante(), captura.detalleDisponible(), captura.entregadas(), previstas);
    }

    /** Los vehículos que iban en ruta y no aparecen en el plan nuevo quedan disponibles donde están. */
    private void liberarVehiculosSinRuta(long ejecucionId, EstadoEjecucion estado, PlanResponse nuevo) {
        for (RutaEnCurso enCurso : estado.rutas.values()) {
            String vehiculoId = enCurso.ruta.vehiculoId();
            boolean sigue = nuevo.rutas().stream().anyMatch(ruta -> ruta.vehiculoId().equals(vehiculoId));
            if (!sigue) {
                vehiculo(ejecucionId, vehiculoId)
                        .filter(vehiculo -> vehiculo.getOperationalStatus() == VehicleOperationalStatus.IN_ROUTE)
                        .ifPresent(vehiculo -> vehiculo.setOperationalStatus(VehicleOperationalStatus.AVAILABLE));
            }
        }
    }

    // ------------------------------------------------------------------ eventos del plan

    /**
     * El orden declara la semántica para eventos simultáneos: una avería en el instante de una partida o llegada
     * interrumpe antes de que se ejecute ese tramo o entrega. La salida queda antes para que una avería exactamente
     * en ella sea descartada por {@link #iniciarRuta(long, EstadoEjecucion, RutaResponse, List)}.
     */
    private enum TipoEvento { SALIDA, AVERIA, PARTIDA_HACIA_PARADA, LLEGADA_A_PARADA, FIN_RUTA }

    /** {@code parada}: índice de la parada; -1 en SALIDA, AVERIA y FIN_RUTA. */
    private record Evento(Instant instante, TipoEvento tipo, RutaResponse ruta, int parada, BreakdownEvent averia) {
    }

    /**
     * Eventos de todas las rutas programadas con instante en (desde, hasta], en orden cronológico. Las rutas
     * continuadas ya se ejecutaron hasta {@code ejecutadoHasta}: sus eventos se toman desde ahí.
     *
     * <p>Una ruta en curso avanza por paradas, no por horas (Semana 13): al reprogramarla (p. ej. por un bloqueo) la
     * replanificación la recalcula desde su salida y puede mover las horas de paradas ya hechas o pendientes. Las
     * paradas ya alcanzadas no se repiten (no hay entregas dobles) y una pendiente cuya hora nueva quedó en el pasado se
     * ejecuta al inicio de esta ventana, en su orden, en vez de perderse (antes un pedido asignado a tiempo quedaba sin
     * entregar y la simulación colapsaba).
     */
    private List<Evento> eventos(PlanResponse plan, Instant inicioVentana, Instant ejecutadoHasta,
                                 Set<RutaResponse> continuadas, Map<String, RutaEnCurso> enCursoPorVehiculo,
                                 Instant hasta, List<BreakdownEvent> averias) {
        List<Evento> eventos = new ArrayList<>();
        for (RutaResponse ruta : plan.rutas()) {
            if (ruta.llegadaFinal() == null || ruta.salida() == null) {
                continue; // ruta que SA no pudo programar
            }
            Instant desde = continuadas.contains(ruta) && ejecutadoHasta.isAfter(inicioVentana)
                    ? ejecutadoHasta : inicioVentana;
            RutaEnCurso curso = enCursoPorVehiculo.get(ruta.vehiculoId());
            boolean enCurso = curso != null && curso.ruta == ruta && !curso.interrumpida;
            int alcanzadas = enCurso ? curso.alcanzadas : 0;
            agregar(eventos, ruta.salida(), TipoEvento.SALIDA, ruta, -1, desde, hasta);
            Instant partida = ruta.salida();
            for (int i = 0; i < ruta.paradas().size(); i++) {
                ParadaResponse parada = ruta.paradas().get(i);
                if (parada.llegada() == null) {
                    break;
                }
                if (i >= alcanzadas) {
                    if (ParadaResponse.ENTREGA.equals(parada.tipo())) {
                        agregar(eventos, enCurso ? aMasTardar(partida, desde, 2L * i + 1) : partida,
                                TipoEvento.PARTIDA_HACIA_PARADA, ruta, i, desde, hasta);
                    }
                    agregar(eventos, enCurso ? aMasTardar(parada.llegada(), desde, 2L * i + 2) : parada.llegada(),
                            TipoEvento.LLEGADA_A_PARADA, ruta, i, desde, hasta);
                }
                partida = parada.fin() != null ? parada.fin() : parada.llegada();
            }
            agregar(eventos, enCurso ? aMasTardar(ruta.llegadaFinal(), desde, 2L * ruta.paradas().size() + 2)
                    : ruta.llegadaFinal(), TipoEvento.FIN_RUTA, ruta, -1, desde, hasta);
            averias.stream()
                    .filter(averia -> averia.vehicleId().equals(ruta.vehiculoId()))
                    .filter(averia -> !averia.occurredAt().isBefore(ruta.salida())
                            && averia.occurredAt().isBefore(ruta.llegadaFinal()))
                    .forEach(averia -> agregarAveria(eventos, averia, ruta, desde, hasta));
        }
        eventos.sort(Comparator.comparing(Evento::instante).thenComparing(Evento::tipo));
        return eventos;
    }

    /**
     * Hora de un evento pendiente de una ruta en curso: la planificada, o justo después de {@code desde} si la
     * replanificación la dejó en el pasado ({@code orden} mantiene la secuencia de las paradas).
     */
    private static Instant aMasTardar(Instant planificado, Instant desde, long orden) {
        return planificado.isAfter(desde) ? planificado : desde.plusNanos(orden);
    }

    private void agregar(List<Evento> eventos, Instant instante, TipoEvento tipo, RutaResponse ruta, int parada,
                         Instant desde, Instant hasta) {
        if (instante.isAfter(desde) && !instante.isAfter(hasta)) {
            eventos.add(new Evento(instante, tipo, ruta, parada, null));
        }
    }

    private void agregarAveria(List<Evento> eventos, BreakdownEvent averia, RutaResponse ruta,
                               Instant desde, Instant hasta) {
        if (!averia.occurredAt().isBefore(desde) && !averia.occurredAt().isAfter(hasta)) {
            eventos.add(new Evento(averia.occurredAt(), TipoEvento.AVERIA, ruta, -1, averia));
        }
    }

    private void aplicar(long ejecucionId, EstadoEjecucion estado, Evento evento, List<BreakdownEvent> averias) {
        RutaResponse ruta = evento.ruta();
        if (evento.tipo() == TipoEvento.SALIDA) {
            iniciarRuta(ejecucionId, estado, ruta, averias);
            return;
        }
        RutaEnCurso enCurso = estado.rutas.get(ruta.vehiculoId());
        if (enCurso == null || enCurso.ruta != ruta || enCurso.interrumpida) {
            return; // la ruta no llegó a salir, es de otro plan o la interrumpió una avería
        }
        if (evento.tipo() == TipoEvento.AVERIA) {
            interrumpir(ejecucionId, estado, enCurso, evento.averia());
            return;
        }
        switch (evento.tipo()) {
            case PARTIDA_HACIA_PARADA -> partirHacia(ejecucionId, ruta.paradas().get(evento.parada()), ruta, evento.instante());
            case LLEGADA_A_PARADA -> {
                if (evento.parada() >= enCurso.alcanzadas) { // una parada ya alcanzada no se repite
                    llegarA(ejecucionId, estado, enCurso, evento.parada(), evento.instante());
                }
            }
            case FIN_RUTA -> terminarRuta(ejecucionId, enCurso);
            default -> { }
        }
    }

    private void iniciarRuta(long ejecucionId, EstadoEjecucion estado, RutaResponse ruta, List<BreakdownEvent> averias) {
        VehicleEntity vehiculo = vehiculo(ejecucionId, ruta.vehiculoId()).orElse(null);
        if (vehiculo == null || averiaDurante(averias, ruta.vehiculoId(), Instant.MIN, ruta.salida())
                .filter(a -> calculadoraAverias.resolve(a).unavailableUntil().isAfter(ruta.salida())).isPresent()) {
            return;
        }
        ParadaResponse primera = ruta.paradas().isEmpty() ? null : ruta.paradas().get(0);
        int cargaPlanificada = primera != null && primera.cargaAntes() != null
                ? primera.cargaAntes() : vehiculo.getCurrentLoad();
        if (!registrarCargaInicial(ejecucionId, ruta, vehiculo, cargaPlanificada)) {
            cargaPlanificada = vehiculo.getCurrentLoad();
        }

        int cargaAnterior = vehiculo.getCurrentLoad();
        if (cargaPlanificada > cargaAnterior) {
            estado.registrarProcedencia(ruta.vehiculoId(), cargaAnterior, ruta.almacenInicialId(), ruta.salida());
        } else if (cargaPlanificada == 0) {
            estado.procedencias.remove(ruta.vehiculoId());
        }

        RutaEnCurso enCurso = new RutaEnCurso(ruta, vehiculo.getCurrentX(), vehiculo.getCurrentY());
        // Mantener el último origen físico para las consultas de la flota. No interviene en la planificación.
        if (estado.almacenes == null) {
            estado.almacenes = new HashMap<>();
            almacenRepository.findAll().forEach(a ->
                    estado.almacenes.put(new Location(a.getX(), a.getY()), a.getWarehouseId()));
        }
        OrigenTrayecto origen = OrigenTrayecto.alSalir(ruta, new Location(enCurso.x, enCurso.y), estado.almacenes,
                estado.origenesAlCorte.get(ruta.vehiculoId()));
        if (origen != null) estado.origenesRuta.put(ruta.vehiculoId(), origen);
        estado.kilometrajes.compute(ruta.vehiculoId(), (id, km) ->
                (km == null ? KilometrajeUnidad.inicial() : km).continuar(ruta, ruta.salida()));
        estado.rutas.put(ruta.vehiculoId(), enCurso);
        vehiculo.setOperationalStatus(VehicleOperationalStatus.IN_ROUTE);
        vehiculo.moverA(vehiculo.getCurrentX(), vehiculo.getCurrentY(), cargaPlanificada);
        for (ParadaResponse parada : ruta.paradas()) {
            if (ParadaResponse.ENTREGA.equals(parada.tipo())) {
                pedido(ejecucionId, parada.pedidoId())
                        .filter(pedido -> pedido.getStatus() == OrderStatus.REGISTERED)
                        .ifPresent(pedido -> cambiarEstado(ejecucionId, pedido, OrderStatus.ASSIGNED, ruta.salida(), ruta.vehiculoId()));
            }
        }
    }

    /** El almacén inicial solo se descuenta cuando la ruta realmente incrementa la carga del vehículo. */
    private boolean registrarCargaInicial(long ejecucionId, RutaResponse ruta, VehicleEntity vehiculo, int cargaPlanificada) {
        int cantidad = cargaPlanificada - vehiculo.getCurrentLoad();
        if (cantidad <= 0 || ruta.almacenInicialId() == null) {
            return true;
        }
        try {
            return inventarioService.registrarDespacho(ejecucionId, ruta.almacenInicialId(), null, cantidad, ruta.salida(),
                    claveCargaInicial(ruta));
        } catch (ReglaNegocioException sinStock) {
            log.warn("Ejecución {}: {}", ejecucionId, sinStock.getMessage());
            return false;
        }
    }
    private void partirHacia(long ejecucionId, ParadaResponse parada, RutaResponse ruta, Instant instante) {
        pedido(ejecucionId, parada.pedidoId())
                .filter(pedido -> pedido.getStatus() == OrderStatus.ASSIGNED
                        || pedido.getStatus() == OrderStatus.REGISTERED)
                .ifPresent(pedido -> cambiarEstado(ejecucionId, pedido, OrderStatus.IN_TRANSIT, instante, ruta.vehiculoId()));
    }

    private void llegarA(long ejecucionId, EstadoEjecucion estado, RutaEnCurso enCurso, int indice, Instant instante) {
        enCurso.alcanzadas = indice + 1;
        RutaResponse ruta = enCurso.ruta;
        ParadaResponse parada = ruta.paradas().get(indice);
        double tramoKm = enCurso.factorDistancia * Math.abs(parada.x() - enCurso.x) + enCurso.factorDistancia
                * Math.abs(parada.y() - enCurso.y);
        estado.distanciaKm += tramoKm;
        estado.costo += tramoKm * enCurso.costoPorKm;
        enCurso.x = parada.x();
        enCurso.y = parada.y();

        boolean cargaConfirmada = !ParadaResponse.ALMACEN.equals(parada.tipo()) || parada.paquetes() <= 0
                || despachar(ejecucionId, ruta, indice, instante);
        Optional<VehicleEntity> unidad = vehiculo(ejecucionId, ruta.vehiculoId());
        if (ParadaResponse.ENTREGA.equals(parada.tipo()) &&
                (unidad.isEmpty() || unidad.get().getCurrentLoad() < parada.paquetes())) {
            // Una recarga rechazada puede dejar menos carga física que la contemplada por el plan.
            estado.procedencias.remove(ruta.vehiculoId());
        }
        unidad.ifPresent(vehiculo -> {
            if (ParadaResponse.ALMACEN.equals(parada.tipo()) && parada.paquetes() > 0 && cargaConfirmada) {
                Instant salida = parada.fin();
                if (salida != null && salida.isBefore(instante)) salida = instante;
                estado.registrarProcedencia(ruta.vehiculoId(), vehiculo.getCurrentLoad(), parada.almacenId(), salida);
            } else if (ParadaResponse.TRASVASE.equals(parada.tipo()) && parada.paquetes() > 0) {
                estado.procedencias.remove(ruta.vehiculoId());
            }
            int carga = cargaConfirmada && parada.cargaDespues() != null
                    ? parada.cargaDespues() : vehiculo.getCurrentLoad();
            vehiculo.moverA(parada.x(), parada.y(), carga);
        });
        if (ParadaResponse.ENTREGA.equals(parada.tipo())) {
            entregar(ejecucionId, estado, parada, ruta, instante);
            if (Integer.valueOf(0).equals(parada.cargaDespues())) {
                estado.procedencias.remove(ruta.vehiculoId());
            }
        }
    }
    /** Suma la entrega (puede ser parcial); el pedido queda DELIVERED al completar todos sus paquetes. */
    private void entregar(long ejecucionId, EstadoEjecucion estado, ParadaResponse parada, RutaResponse ruta, Instant llegada) {
        OrderEntity pedido = pedido(ejecucionId, parada.pedidoId()).orElse(null);
        if (pedido == null || pedido.getStatus() == OrderStatus.DELIVERED) {
            return;
        }
        int entregados = estado.paquetesPorPedido.merge(pedido.getOrderId(), parada.paquetes(), Integer::sum);
        estado.paquetesEntregados += parada.paquetes();
        int previos = entregados - parada.paquetes();
        int confirmados = Math.min(parada.paquetes(), pedido.getPackages() - previos);
        if (confirmados > 0) {
            Procedencia origen = estado.procedencias.get(ruta.vehiculoId());
            Despacho despacho = new Despacho(origen != null ? origen.almacenId() : null,
                    origen != null ? origen.salida() : null, parada.x(), parada.y());
            Lote lote = new Lote(pedido.getOrderId(), ruta.id(), ruta.vehiculoId(), parada.orden(), llegada,
                    confirmados, previos, entregados >= pedido.getPackages(), estado.plan.planificadoEn(), ruta.planPersistedId(), pedido.getPackages(), despacho);
            estado.entregasRecientes.computeIfAbsent(llegada, hora -> new ArrayList<>()).add(lote);
        }
        if (entregados >= pedido.getPackages()) {
            pedido.entregar(llegada);
            guardarHistorial(ejecucionId, pedido, OrderStatus.DELIVERED, llegada, ruta.vehiculoId());
            estado.pedidosEntregados++;
            if (pedido.entregadoATiempo()) {
                estado.entregadosATiempo++;
            }
        }
    }

    /** La carga física se descuenta al llegar al almacén; no se atribuye artificialmente a una entrega posterior. */
    private boolean despachar(long ejecucionId, RutaResponse ruta, int indice, Instant instante) {
        ParadaResponse almacen = ruta.paradas().get(indice);
        try {
            return inventarioService.registrarDespacho(ejecucionId, almacen.almacenId(), null, almacen.paquetes(), instante,
                    claveCargaIntermedia(ruta, almacen));
        } catch (ReglaNegocioException sinStock) {
            log.warn("Ejecución {}: {}", ejecucionId, sinStock.getMessage());
            return false;
        }
    }
    private static String claveCargaInicial(RutaResponse ruta) {
        return "INITIAL:ROUTE:" + rutaPersistedId(ruta);
    }

    private static String claveCargaIntermedia(RutaResponse ruta, ParadaResponse parada) {
        return "WAREHOUSE:ROUTE:" + rutaPersistedId(ruta) + ":STOP:" + parada.orden();
    }

    private static long rutaPersistedId(RutaResponse ruta) {
        if (ruta.routePersistedId() == null) {
            throw new IllegalStateException("La ruta " + ruta.id() + " no tiene identidad persistida para el kardex");
        }
        return ruta.routePersistedId();
    }
    private void terminarRuta(long ejecucionId, RutaEnCurso enCurso) {
        vehiculo(ejecucionId, enCurso.ruta.vehiculoId())
                .filter(vehiculo -> vehiculo.getOperationalStatus() == VehicleOperationalStatus.IN_ROUTE)
                .ifPresent(vehiculo -> vehiculo.setOperationalStatus(VehicleOperationalStatus.AVAILABLE));
    }

    // ------------------------------------------------------------------ averías

    /** El vehículo queda en el lugar de la avería. Sus pedidos sin entregar vuelven a REGISTERED para replanificarse. */
    private void interrumpir(long ejecucionId, EstadoEjecucion estado, RutaEnCurso enCurso, BreakdownEvent averia) {
        enCurso.interrumpida = true;
        enCurso.interrumpidaEn = averia.occurredAt();
        estado.kilometrajes.computeIfPresent(enCurso.ruta.vehiculoId(), (id, km) -> km.detener(averia.occurredAt()));
        RutaResponse ruta = enCurso.ruta;
        vehiculo(ejecucionId, ruta.vehiculoId()).ifPresent(vehiculo -> {
            vehiculo.moverA(averia.location().x(), averia.location().y(), vehiculo.getCurrentLoad());
            vehiculo.setOperationalStatus(VehicleOperationalStatus.AVAILABLE);
        });
        for (ParadaResponse parada : ruta.paradas()) {
            if (ParadaResponse.ENTREGA.equals(parada.tipo())) {
                pedido(ejecucionId, parada.pedidoId())
                        .filter(pedido -> pedido.getStatus() == OrderStatus.ASSIGNED
                                || pedido.getStatus() == OrderStatus.IN_TRANSIT)
                        .ifPresent(pedido -> cambiarEstado(ejecucionId, pedido, OrderStatus.REGISTERED, averia.occurredAt(),
                                ruta.vehiculoId()));
            }
        }
    }

    /** Averías intermedias y mayores: a las 4 horas la unidad pasa al central con la carga no trasvasada. */
    private void trasladarAveriadosAlCentral(long ejecucionId, List<BreakdownEvent> averias, Instant desde, Instant hasta) {
        Optional<WarehouseEntity> central = averias.isEmpty() ? Optional.empty() : almacenRepository.findAll().stream()
                .filter(almacen -> almacen.getWarehouseKind() == WarehouseKind.CENTRAL)
                .findFirst();
        for (BreakdownEvent averia : averias) {
            BreakdownResolution resolucion = calculadoraAverias.resolve(averia);
            Instant traslado = resolucion.returnsToCentralAt();
            if (traslado != null && traslado.isAfter(desde) && !traslado.isAfter(hasta) && central.isPresent()) {
                vehiculo(ejecucionId, averia.vehicleId())
                        .ifPresent(vehiculo -> vehiculo.moverA(central.get().getX(), central.get().getY(), 0));
            }
        }
    }

    private Optional<BreakdownEvent> averiaDurante(List<BreakdownEvent> averias, String vehiculoId, Instant desde,
                                                   Instant hasta) {
        return averias.stream()
                .filter(averia -> averia.vehicleId().equals(vehiculoId))
                .filter(averia -> !averia.occurredAt().isBefore(desde) && !averia.occurredAt().isAfter(hasta))
                .findFirst();
    }

    /** Marca ASSIGNED los pedidos de una ruta en curso que aún figuran como REGISTERED. */
    private void asignarEntregasNuevas(long ejecucionId, RutaResponse ruta, Instant instante) {
        for (ParadaResponse parada : ruta.paradas()) {
            if (ParadaResponse.ENTREGA.equals(parada.tipo())) {
                pedido(ejecucionId, parada.pedidoId())
                        .filter(pedido -> pedido.getStatus() == OrderStatus.REGISTERED)
                        .ifPresent(pedido -> cambiarEstado(ejecucionId, pedido, OrderStatus.ASSIGNED, instante,
                                ruta.vehiculoId()));
            }
        }
    }

    private void cambiarEstado(long ejecucionId, OrderEntity pedido, OrderStatus nuevoEstado, Instant instante, String vehiculoId) {
        pedido.cambiarEstado(nuevoEstado);
        guardarHistorial(ejecucionId, pedido, nuevoEstado, instante, vehiculoId);
    }

    private Optional<VehicleEntity> vehiculo(long ejecucionId, String id) {
        return estadoOperativo == null ? vehiculoRepository.findById(id) : estadoOperativo.vehiculo(ejecucionId, id);
    }

    private Optional<OrderEntity> pedido(long ejecucionId, String id) {
        return estadoOperativo == null ? pedidoRepository.findById(id) : estadoOperativo.pedido(ejecucionId, id);
    }

    private void guardarHistorial(long ejecucionId, OrderEntity pedido, OrderStatus estado,
                                   Instant instante, String vehiculoId) {
        if (estadoOperativo == null) {
            historialRepository.save(OrderStatusHistoryEntity.cambio(pedido, estado, instante, vehiculoId));
        } else {
            estadoOperativo.guardarHistorial(ejecucionId, pedido, estado, instante, vehiculoId);
        }
    }

    // ------------------------------------------------------------------ estado en memoria

    private record Procedencia(String almacenId, Instant salida) { }

    private static final class EstadoEjecucion {
        // Metadatos exclusivos de lectura, acotados a una procedencia por vehículo.
        private final Map<String, Procedencia> procedencias = new HashMap<>();

        private void registrarProcedencia(String vehiculoId, int cargaAnterior, String almacenId, Instant salida) {
            Procedencia previa = procedencias.get(vehiculoId);
            if (almacenId != null && salida != null && (cargaAnterior == 0 ||
                    (previa != null && almacenId.equals(previa.almacenId())))) {
                procedencias.put(vehiculoId, new Procedencia(almacenId, salida));
            } else {
                procedencias.remove(vehiculoId);
            }
        }

        /** Lo escribe el motor en su hilo y lo lee el registro de averías: volatile para ver el último. */
        private volatile PlanResponse plan;
        private Map<Location, String> almacenes;
        private final Map<String, KilometrajeUnidad> kilometrajes = new ConcurrentHashMap<>();
        private final Map<String, OrigenTrayecto> origenesAlCorte = new HashMap<>();
        private final Map<String, OrigenTrayecto> origenesRuta = new ConcurrentHashMap<>();
        private final Map<String, RutaEnCurso> rutas = new HashMap<>();
        /** Rutas del plan vigente que ya venían en curso del plan anterior (por identidad). */
        private final Set<RutaResponse> continuadas =
                Collections.newSetFromMap(new IdentityHashMap<>());
        private final Map<String, Integer> paquetesPorPedido = new HashMap<>();
        private final NavigableMap<Instant, List<Lote>> entregasRecientes = new TreeMap<>();
        private int pedidosEntregados;
        private int entregadosATiempo;
        private int paquetesEntregados;
        private double distanciaKm;
        private double costo;

        private Metricas metricas() {
            return new Metricas(pedidosEntregados, entregadosATiempo, paquetesEntregados,
                    Math.round(distanciaKm * 100) / 100.0, Math.round(costo * 100) / 100.0);
        }
    }

    /**
     * Ruta que ya salió. El plan solo trae la distancia total, así que cada tramo se estima con su distancia en la
     * cuadrícula escalada para que la suma coincida con la de la ruta (los bloqueos alargan algunos tramos).
     */
    private static final class RutaEnCurso {
        /** Se actualiza cuando la replanificación conserva la ruta en un plan nuevo. */
        private RutaResponse ruta;
        private final double factorDistancia;
        private final double costoPorKm;
        private int x;
        private int y;
        private boolean interrumpida;
        private Instant interrumpidaEn;
        /** Paradas ya alcanzadas: la ruta avanza por paradas, aunque la replanificación cambie sus horas. */
        private int alcanzadas;

        private RutaEnCurso(RutaResponse ruta, int xInicial, int yInicial) {
            this.ruta = ruta;
            this.x = xInicial;
            this.y = yInicial;
            double cuadricula = 0;
            Location anterior = new Location(xInicial, yInicial);
            for (ParadaResponse parada : ruta.paradas()) {
                Location siguiente = new Location(parada.x(), parada.y());
                cuadricula += anterior.manhattanDistanceTo(siguiente);
                anterior = siguiente;
            }
            this.factorDistancia = cuadricula > 0 ? ruta.distanciaKm() / cuadricula : 0;
            this.costoPorKm = ruta.distanciaKm() > 0 ? ruta.costo() / ruta.distanciaKm() : 0;
        }
    }
}
