package com.pucp.paqrap.modulos.escenarios.service;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicLong;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import com.pucp.paqrap.modulos.almacenes.persistence.WarehouseEntity;
import com.pucp.paqrap.modulos.almacenes.persistence.WarehouseKind;
import com.pucp.paqrap.modulos.almacenes.repository.InventoryMovementRepository;
import com.pucp.paqrap.modulos.almacenes.repository.WarehouseRepository;
import com.pucp.paqrap.modulos.flota.entity.VehicleType;
import com.pucp.paqrap.modulos.flota.persistence.VehicleEntity;
import com.pucp.paqrap.modulos.flota.persistence.VehicleOperationalStatus;
import com.pucp.paqrap.modulos.flota.repository.VehicleRepository;
import com.pucp.paqrap.modulos.incidencias.entity.BreakdownEvent;
import com.pucp.paqrap.modulos.incidencias.entity.BreakdownType;
import com.pucp.paqrap.modulos.incidencias.persistence.BreakdownEventEntity;
import com.pucp.paqrap.modulos.incidencias.repository.BreakdownEventRepository;
import com.pucp.paqrap.modulos.pedidos.entity.DeliveryType;
import com.pucp.paqrap.modulos.pedidos.entity.OrderStatus;
import com.pucp.paqrap.modulos.pedidos.persistence.OrderEntity;
import com.pucp.paqrap.modulos.pedidos.persistence.OrderStatusHistoryEntity;
import com.pucp.paqrap.modulos.pedidos.repository.OrderRepository;
import com.pucp.paqrap.modulos.pedidos.repository.OrderStatusHistoryRepository;
import com.pucp.paqrap.modulos.planificacion.dto.ModoOperacion;
import com.pucp.paqrap.modulos.planificacion.dto.ParadaResponse;
import com.pucp.paqrap.modulos.planificacion.dto.PlanResponse;
import com.pucp.paqrap.modulos.planificacion.dto.RutaResponse;
import com.pucp.paqrap.modulos.planificacion.dto.TramoRutaResponse;
import com.pucp.paqrap.modulos.planificacion.service.PlanVigente;
import com.pucp.paqrap.modulos.redvial.entity.Location;

/**
 * Ruta de prueba de TA01, que sale del central (27,14) a las 10:00:
 * P1 en (30,14) llega 10:30 (entrega completa de 5); P2 en (30,18) llega 12:00 (entrega parcial de 2 de 3);
 * vuelve al central a las 14:00. En la cuadrícula: 3 + 4 + 7 = 14 km, igual que la ruta; costo 8 por km.
 */
@SpringBootTest
@ActiveProfiles("test")
@Transactional
class EjecutorPlanServiceTest {

    private static final Instant INICIO = Instant.parse("2026-01-01T08:00:00Z");
    private static final Instant SALIDA = Instant.parse("2026-01-01T10:00:00Z");
    private static final AtomicLong EJECUCIONES = new AtomicLong(1000);

    @TestConfiguration
    static class Config {
        @Bean
        @Primary
        PlanesDePrueba planesDePrueba() {
            return new PlanesDePrueba();
        }
    }

    static final class PlanesDePrueba implements PlanVigente {
        final Map<Long, PlanResponse> planes = new ConcurrentHashMap<>();

        @Override
        public Optional<PlanResponse> ultimoPlan(long ejecucionId) {
            return Optional.ofNullable(planes.get(ejecucionId));
        }
    }

    @Autowired private EstadoOperativoEscenarios estadoOperativo;
    @Autowired private EjecutorPlanService ejecutor;
    @Autowired private PlanesDePrueba planes;
    @Autowired private OrderRepository pedidoRepository;
    @Autowired private OrderStatusHistoryRepository historialRepository;
    @Autowired private VehicleRepository vehiculoRepository;
    @Autowired private WarehouseRepository almacenRepository;
    @Autowired private InventoryMovementRepository movimientoRepository;
    @Autowired private BreakdownEventRepository averiaRepository;

    private long ejecucion;

    @BeforeEach
    void cargarDatos() {
        ejecucion = EJECUCIONES.incrementAndGet();
        almacenRepository.save(new WarehouseEntity("CENTRAL", WarehouseKind.CENTRAL, 27, 14, null));
        almacenRepository.save(new WarehouseEntity("EAST", WarehouseKind.INTERMEDIATE, 57, 27, 10));
        vehiculoRepository.save(new VehicleEntity("TA01", VehicleType.CAR, VehicleOperationalStatus.AVAILABLE));
        vehiculoRepository.save(new VehicleEntity("TM01", VehicleType.MOTORCYCLE, VehicleOperationalStatus.AVAILABLE));
        for (OrderEntity pedido : List.of(
                new OrderEntity("P1", "c1", new Location(30, 14), 5, INICIO, DeliveryType.REGULAR, 36),
                new OrderEntity("P2", "c2", new Location(30, 18), 3, INICIO, DeliveryType.REGULAR, 36))) {
            pedidoRepository.save(pedido);
            historialRepository.save(OrderStatusHistoryEntity.registro(pedido));
        }
    }

    private static Instant hora(String hhmm) {
        return Instant.parse("2026-01-01T" + hhmm + ":00Z");
    }

    private PlanResponse planConRutaTa01() {
        RutaResponse ruta = new RutaResponse("SA-TA01", "TA01", "CAR", SALIDA, hora("14:00"), 14.0, 112.0, List.of(
                new ParadaResponse(1, ParadaResponse.ENTREGA, "P1", null, 30, 14, 5, hora("10:30"), hora("11:30"), 7, 2),
                new ParadaResponse(2, ParadaResponse.ENTREGA, "P2", null, 30, 18, 2, hora("12:00"), hora("13:00"), 2, 0),
                new ParadaResponse(3, ParadaResponse.ALMACEN, null, "CENTRAL", 27, 14, 0, hora("14:00"), hora("14:00"), 0, 0)));
        return plan(SALIDA, List.of(ruta));
    }

    private PlanResponse planReplanificadoEnTm01() {
        Instant salida = hora("12:30");
        RutaResponse ruta = new RutaResponse("SA-TM01", "TM01", "MOTORCYCLE", salida, hora("14:00"), 14.0, 84.0, List.of(
                new ParadaResponse(1, ParadaResponse.ENTREGA, "P1", null, 30, 14, 5, hora("13:00"), hora("13:00"), 8, 3),
                new ParadaResponse(2, ParadaResponse.ENTREGA, "P2", null, 30, 18, 3, hora("13:30"), hora("13:30"), 3, 0),
                new ParadaResponse(3, ParadaResponse.ALMACEN, null, "CENTRAL", 27, 14, 0, hora("14:00"), hora("14:00"), 0, 0)));
        return plan(salida, List.of(ruta));
    }

    private PlanResponse planConRutaTa01CompletamenteEntregada() {
        RutaResponse ruta = new RutaResponse("SA-TA01-COMPLETA", "TA01", "CAR", SALIDA, hora("14:00"), 14.0, 112.0, List.of(
                new ParadaResponse(1, ParadaResponse.ENTREGA, "P1", null, 30, 14, 5, hora("10:30"), hora("11:30"), 8, 3),
                new ParadaResponse(2, ParadaResponse.ENTREGA, "P2", null, 30, 18, 3, hora("12:00"), hora("13:00"), 3, 0),
                new ParadaResponse(3, ParadaResponse.ALMACEN, null, "CENTRAL", 27, 14, 0, hora("14:00"), hora("14:00"), 0, 0)));
        return plan(SALIDA, List.of(ruta));
    }

    private static PlanResponse plan(Instant planificadoEn, List<RutaResponse> rutas) {
        return new PlanResponse(ModoOperacion.SIMULACION_5D, planificadoEn, true, false, 0, 0, 1L, 0, 1500, false,
                rutas, List.of(), List.of());
    }

    @Test
    void unDesvioEnLaCalleConservaLosKmYLaSalidaDelAlmacen() {
        // La posición persistida solo se mueve en las paradas; los tramos sí dan el inicio real de cada ruta.
        var primera = new RutaResponse("R1", "TA01", "CAR", SALIDA, hora("11:00"), 2, 0,
                List.of(new ParadaResponse(1, ParadaResponse.ENTREGA, "P1", null, 29, 14, 1,
                        hora("10:20"), hora("11:00"), 1, 0)), null, null, null,
                List.of(new TramoRutaResponse(1, 27, 14, 28, 14, SALIDA, hora("10:10")),
                        new TramoRutaResponse(1, 28, 14, 29, 14, hora("10:10"), hora("10:20"))));
        planes.planes.put(ejecucion, plan(SALIDA, List.of(primera)));
        ejecutor.avanzar(ejecucion, SALIDA, hora("10:10"));
        assertEquals(new OrigenTrayecto("R1", SALIDA, "CENTRAL", SALIDA, 0), ejecutor.origenTrayecto(ejecucion, "TA01"));

        var desvio = new RutaResponse("R2", "TA01", "CAR", hora("10:10"), hora("11:20"), 1, 0,
                List.of(new ParadaResponse(1, ParadaResponse.ENTREGA, "P1", null, 28, 15, 1,
                        hora("10:20"), hora("11:20"), 1, 0)), null, null, null,
                List.of(new TramoRutaResponse(1, 28, 14, 28, 15, hora("10:10"), hora("10:20"))));
        planes.planes.put(ejecucion, plan(hora("10:10"), List.of(desvio)));
        ejecutor.avanzar(ejecucion, hora("10:10"), hora("10:11"));
        assertEquals(new OrigenTrayecto("R2", hora("10:10"), "CENTRAL", SALIDA, 1),
                ejecutor.origenTrayecto(ejecucion, "TA01"));
        assertNull(ejecutor.origenTrayecto(-1, "TA01"));
        assertEquals(1.1, ejecutor.kmRecorridos(ejecucion, "TA01", hora("10:11")), 1.e-9);
        assertEquals(0.0, ejecutor.kmRecorridos(ejecucion, "TM01", hora("10:11")));
        assertNull(ejecutor.kmRecorridos(-1, "TA01", hora("10:11")));
    }

    private OrderEntity pedido(String id) {
        return pedidoRepository.findById(id).orElseThrow();
    }

    private VehicleEntity vehiculo(String id) {
        return vehiculoRepository.findById(id).orElseThrow();
    }

    private com.pucp.paqrap.modulos.escenarios.dto.EntregasCuatroHoras ventana(long id, Instant ahora, Instant hasta) {
        return ejecutor.completarPrevisiones(id, ejecutor.capturarEntregas(id, ahora, hasta));
    }

    @Test
    void ventanasUsanEntregasConfirmadasPorParadaYLasConservanAlReplanificar() {
        planes.planes.put(ejecucion, planConRutaTa01());
        ejecutor.avanzar(ejecucion, SALIDA, hora("12:00"));
        var enEntrega = ventana(ejecucion, hora("12:00"), hora("16:00"));
        assertEquals(List.of(5, 2), enEntrega.entregadas().stream().map(l -> l.paquetes()).toList());
        assertEquals(List.of(true, false), enEntrega.entregadas().stream().map(l -> l.completa()).toList());
        assertTrue(enEntrega.previstas().isEmpty(), "La recarga y las paradas alcanzadas no cuentan");
        planes.planes.put(ejecucion, planReplanificadoEnTm01());
        ejecutor.avanzar(ejecucion, hora("12:00"), hora("12:30"));
        var reemplazo = ventana(ejecucion, hora("12:30"), hora("16:30"));
        assertEquals("TA01", reemplazo.entregadas().get(1).vehiculoId());
        var fraccion = reemplazo.previstas().stream().filter(l -> l.pedidoId().equals("P2")).findFirst().orElseThrow();
        assertEquals(2, fraccion.acumuladoPrevio(), "dos paquetes de P2 ya se entregaron con el plan anterior");
        assertEquals("TM01", fraccion.vehiculoId());
        assertEquals(1, fraccion.paquetes(), "el plan asignaba 3, pero ya se confirmaron 2 de 3");
        assertEquals(3, fraccion.totalPedido());
        assertTrue(fraccion.completa());
        assertEquals(1, reemplazo.previstas().size(), "P1 ya completo se excluye en el propio servidor");
        ejecutor.avanzar(ejecucion, hora("12:30"), hora("14:30"));
        var finalizada = ventana(ejecucion, hora("14:30"), null);
        assertTrue(finalizada.previstas().isEmpty());
        assertEquals(List.of(2, 1), finalizada.entregadas().stream().map(l -> l.paquetes()).toList(),
                "se excluye el borde inferior y solo se acredita lo que quedaba por entregar");
        assertTrue(finalizada.entregadas().get(1).completa());
        assertTrue(ventana(-1, SALIDA, null).entregadas().isEmpty());
        assertEquals(false, ventana(-1, SALIDA, null).detalleDisponible());
    }

    @Test
    void entregasPorAlmacenConservanOrigenYDestinoDespuesDeReemplazarElPlan() {
        RutaResponse ruta = new RutaResponse("SA-TA01", "TA01", "CAR", SALIDA, hora("13:30"), 7, 30, List.of(
                new ParadaResponse(1, "ENTREGA", "P1", null, 30, 14, 2, hora("10:30"), hora("11:00"), 2, 0),
                new ParadaResponse(2, "ALMACEN", null, "EAST", 57, 27, 3, hora("11:30"), hora("12:00"), 0, 3),
                new ParadaResponse(3, "ENTREGA", "P2", null, 30, 18, 3, hora("13:00"), hora("13:30"), 3, 0)),
                "CENTRAL", 1L, 10L);
        planes.planes.put(ejecucion, plan(SALIDA, List.of(ruta)));
        ejecutor.avanzar(ejecucion, INICIO, hora("13:30"));
        planes.planes.put(ejecucion, plan(hora("13:30"), List.of()));
        ejecutor.avanzar(ejecucion, hora("13:30"), hora("13:45"));
        var lotes = ventana(ejecucion, hora("13:45"), null).entregadas();
        assertEquals(List.of("CENTRAL", "EAST"), lotes.stream().map(l -> l.despacho().almacenId()).toList());
        assertEquals(hora("12:00"), lotes.get(1).despacho().salida());
        assertEquals(30, lotes.get(1).despacho().x());
        assertEquals(18, lotes.get(1).despacho().y());
    }

    @Test
    void unaRecargaConExistenciasDeOtroAlmacenNoAtribuyeElLoteAUnOrigenInventado() {
        vehiculo("TA01").moverA(27, 14, 2);
        RutaResponse ruta = new RutaResponse("R1", "TA01", "CAR", SALIDA, hora("12:00"), 3, 8, List.of(
                new ParadaResponse(1, "ALMACEN", null, "EAST", 57, 27, 1, hora("10:30"), hora("11:00"), 2, 3),
                new ParadaResponse(2, "ENTREGA", "P2", null, 30, 18, 3, hora("11:30"), hora("12:00"), 3, 0)),
                null, 2L, 11L);
        planes.planes.put(ejecucion, plan(SALIDA, List.of(ruta)));
        ejecutor.avanzar(ejecucion, INICIO, hora("12:00"));
        var lote = ventana(ejecucion, hora("12:00"), null).entregadas().getFirst();
        assertNull(lote.despacho().almacenId());
        assertEquals(3, lote.paquetes());
    }

    @Test
    void unFaltanteFisicoTrasUnaRecargaRechazadaNoSeAcreditaAlAlmacenAnterior() {
        RutaResponse ruta = new RutaResponse("R1", "TA01", "CAR", SALIDA, hora("12:00"), 3, 8, List.of(
                new ParadaResponse(1, "ALMACEN", null, "EAST", 57, 27, 20, hora("10:30"), hora("11:00"), 2, 22),
                new ParadaResponse(2, "ENTREGA", "P1", null, 30, 18, 5, hora("11:30"), hora("12:00"), 22, 17)),
                "CENTRAL", 3L, 12L);
        planes.planes.put(ejecucion, plan(SALIDA, List.of(ruta)));
        ejecutor.avanzar(ejecucion, INICIO, hora("12:00"));
        var lote = ventana(ejecucion, hora("12:00"), null).entregadas().getFirst();
        assertNull(lote.despacho().almacenId());
        assertEquals(30, lote.despacho().x());
    }

    @Test
    void entregaFuturaFraccionadaSeResuelveDesdeElCatalogoDeLaEjecucionSinDatosDelNavegador() {
        estadoOperativo.iniciar(ejecucion, com.pucp.paqrap.modulos.escenarios.entity.ScenarioType.FIVE_DAY, INICIO);
        ejecutor.prepararInicio(ejecucion, INICIO);
        RutaResponse auto = new RutaResponse("Auto", "TA01", "CAR", hora("10:00"), hora("11:30"), 3, 24,
                List.of(new ParadaResponse(1, "ENTREGA", "P1", null, 30, 14, 2, hora("10:30"), hora("11:30"), 2, 0)));
        RutaResponse moto = new RutaResponse("Moto", "TM01", "MOTORCYCLE", hora("10:00"), hora("12:00"), 3, 18,
                List.of(new ParadaResponse(1, "ENTREGA", "P1", null, 30, 14, 3, hora("11:00"), hora("12:00"), 3, 0)));
        planes.planes.put(ejecucion, plan(INICIO, List.of(moto, auto)));
        var captura = ejecutor.capturarEntregas(ejecucion, INICIO, hora("12:00"));
        // Después de la captura, entregan tanto un pedido real como los vehículos de la simulación.
        // La consulta se refiere a INICIO: debe conservar las dos previsiones originales.
        pedido("P1").entregar(hora("08:01"));
        ejecutor.avanzar(ejecucion, INICIO, hora("11:00"));
        var ventanaOriginal = ejecutor.completarPrevisiones(ejecucion, captura);
        assertEquals(List.of(2, 3), ventanaOriginal.previstas().stream().map(l -> l.paquetes()).toList());
        assertEquals(List.of(false, true), ventanaOriginal.previstas().stream().map(l -> l.completa()).toList());
        assertEquals(List.of(5, 5), ventanaOriginal.previstas().stream().map(l -> l.totalPedido()).toList());
        assertTrue(ventana(ejecucion, hora("11:00"), hora("15:00")).previstas().isEmpty());
    }

    @Test
    void elHorizonteIncluyeElBordeFuturoYExcluyeLasRutasInterrumpidas() {
        planes.planes.put(ejecucion, planConRutaTa01());
        ejecutor.avanzar(ejecucion, INICIO, INICIO);
        var inicial = ventana(ejecucion, INICIO, hora("12:00"));
        assertEquals(List.of("P1", "P2"), inicial.previstas().stream().map(l -> l.pedidoId()).toList());
        assertEquals(1, ventana(ejecucion, INICIO, hora("12:00").minusNanos(1)).previstas().size());
        averiaRepository.save(new BreakdownEventEntity(ejecucion,
                new BreakdownEvent("TA01", BreakdownType.MINOR, hora("10:15"), new Location(28, 14))));
        ejecutor.avanzar(ejecucion, INICIO, hora("10:20"));
        var interrumpida = ventana(ejecucion, hora("10:20"), hora("14:20"));
        assertTrue(interrumpida.entregadas().isEmpty());
        assertTrue(interrumpida.previstas().isEmpty());
    }

    @Test
    void ejecutaLaRutaSegunAvanzaElReloj() {
        planes.planes.put(ejecucion, planConRutaTa01());

        // Sale a las 10:00: el vehículo en ruta y el primer pedido en tránsito.
        ejecutor.avanzar(ejecucion, SALIDA, SALIDA);
        assertEquals(VehicleOperationalStatus.IN_ROUTE, vehiculo("TA01").getOperationalStatus());
        assertEquals(7, vehiculo("TA01").getCurrentLoad());
        assertEquals(OrderStatus.IN_TRANSIT, pedido("P1").getStatus());
        assertEquals(OrderStatus.ASSIGNED, pedido("P2").getStatus());

        // 10:30 llega a P1: entregado (con la hora de llegada) y el vehículo en el cliente.
        ejecutor.avanzar(ejecucion, SALIDA, hora("10:45"));
        assertEquals(OrderStatus.DELIVERED, pedido("P1").getStatus());
        assertEquals(hora("10:30"), pedido("P1").getDeliveredAt());
        assertEquals(30, vehiculo("TA01").getCurrentX());
        assertEquals(2, vehiculo("TA01").getCurrentLoad());
        EjecutorPlanService.Metricas metricas = ejecutor.metricas(ejecucion).orElseThrow();
        assertEquals(1, metricas.pedidosEntregados());
        assertEquals(1, metricas.entregadosATiempo());
        assertEquals(3.0, metricas.distanciaKm());
        assertEquals(24.0, metricas.costo());

        // Hasta las 14:30: P2 recibió 2 de 3 paquetes (sigue pendiente) y el vehículo volvió al central.
        ejecutor.avanzar(ejecucion, hora("10:45"), hora("14:30"));
        assertEquals(OrderStatus.IN_TRANSIT, pedido("P2").getStatus());
        assertNull(pedido("P2").getDeliveredAt());
        assertEquals(VehicleOperationalStatus.AVAILABLE, vehiculo("TA01").getOperationalStatus());
        assertEquals(27, vehiculo("TA01").getCurrentX());
        assertEquals(14, vehiculo("TA01").getCurrentY());
        metricas = ejecutor.metricas(ejecucion).orElseThrow();
        assertEquals(1, metricas.pedidosEntregados());
        assertEquals(7, metricas.paquetesEntregados());
        assertEquals(14.0, metricas.distanciaKm());
        assertEquals(112.0, metricas.costo());
        assertEquals(List.of(OrderStatus.REGISTERED, OrderStatus.ASSIGNED, OrderStatus.IN_TRANSIT, OrderStatus.DELIVERED),
                historialRepository.findByOrderIdOrderByChangedAtAscStatusHistoryIdAsc("P1").stream()
                        .map(OrderStatusHistoryEntity::getStatus).toList());
    }

    @Test
    void unaAveriaDetieneLaRutaYDevuelveSusPedidosPendientes() {
        planes.planes.put(ejecucion, planConRutaTa01());
        averiaRepository.save(new BreakdownEventEntity(ejecucion,
                new BreakdownEvent("TA01", BreakdownType.MINOR, hora("10:40"), new Location(30, 15))));

        ejecutor.avanzar(ejecucion, SALIDA, hora("14:30"));

        assertEquals(OrderStatus.DELIVERED, pedido("P1").getStatus(), "P1 se entregó antes de la avería");
        assertEquals(OrderStatus.REGISTERED, pedido("P2").getStatus(), "P2 vuelve a planificarse");
        assertEquals(15, vehiculo("TA01").getCurrentY(), "queda en el lugar de la avería");
        assertEquals(VehicleOperationalStatus.AVAILABLE, vehiculo("TA01").getOperationalStatus());
    }

    /**
     * La avería cae entre la salida y la primera llegada; el mismo tick puede sustituir el plan, así que la
     * interrupción debe ejecutarse sin esperar esa llegada posterior.
     */
    @Test
    void unaAveriaEntreEventosInterrumpeAntesDeQueElPlanNuevoReemplaceLaRuta() {
        planes.planes.put(ejecucion, planConRutaTa01());
        ejecutor.avanzar(ejecucion, SALIDA, SALIDA);
        averiaRepository.save(new BreakdownEventEntity(ejecucion,
                new BreakdownEvent("TA01", BreakdownType.MINOR, hora("10:15"), new Location(28, 14))));

        ejecutor.avanzar(ejecucion, SALIDA, hora("10:20"));
        planes.planes.put(ejecucion, plan(hora("10:20"), List.of()));
        ejecutor.avanzar(ejecucion, hora("10:20"), hora("10:21"));

        assertEquals(OrderStatus.REGISTERED, pedido("P1").getStatus());
        assertEquals(OrderStatus.REGISTERED, pedido("P2").getStatus());
        assertEquals(VehicleOperationalStatus.AVAILABLE, vehiculo("TA01").getOperationalStatus());
        assertEquals(List.of(OrderStatus.REGISTERED, OrderStatus.ASSIGNED, OrderStatus.IN_TRANSIT,
                        OrderStatus.REGISTERED),
                historialRepository.findByOrderIdOrderByChangedAtAscStatusHistoryIdAsc("P1").stream()
                        .map(OrderStatusHistoryEntity::getStatus).toList());
        assertEquals(List.of(OrderStatus.REGISTERED, OrderStatus.ASSIGNED, OrderStatus.REGISTERED),
                historialRepository.findByOrderIdOrderByChangedAtAscStatusHistoryIdAsc("P2").stream()
                        .map(OrderStatusHistoryEntity::getStatus).toList());
    }

    @Test
    void unaAveriaDuranteAtencionConservaLaEntregaParcialYLiberaLoPendiente() {
        planes.planes.put(ejecucion, planConRutaTa01());
        averiaRepository.save(new BreakdownEventEntity(ejecucion,
                new BreakdownEvent("TA01", BreakdownType.MINOR, hora("12:30"), new Location(30, 18))));

        ejecutor.avanzar(ejecucion, SALIDA, hora("12:45"));

        assertEquals(OrderStatus.DELIVERED, pedido("P1").getStatus());
        assertEquals(OrderStatus.REGISTERED, pedido("P2").getStatus());
        assertEquals(7, ejecutor.metricas(ejecucion).orElseThrow().paquetesEntregados());
        assertEquals(0, vehiculo("TA01").getCurrentLoad());
        assertTrue(vehiculo("TA01").getCurrentLoad() >= 0);
    }
    @Test
    void unaAveriaDeOtraEjecucionDelMismoPeriodoNoLaAfecta() {
        // Una corrida anterior del mismo periodo averió a TA01 a las 10:40; en esta corrida no le pasó nada.
        planes.planes.put(ejecucion, planConRutaTa01());
        averiaRepository.save(new BreakdownEventEntity(ejecucion + 1000,
                new BreakdownEvent("TA01", BreakdownType.MAJOR, hora("10:40"), new Location(30, 15))));

        ejecutor.avanzar(ejecucion, SALIDA, hora("12:30"));

        assertEquals(OrderStatus.DELIVERED, pedido("P1").getStatus());
        assertEquals(OrderStatus.IN_TRANSIT, pedido("P2").getStatus(), "sigue su ruta hacia P2");
        assertEquals(VehicleOperationalStatus.IN_ROUTE, vehiculo("TA01").getOperationalStatus());
    }

    @Test
    void unaAveriaAntesDeLaSalidaNoIniciaLaRutaYReasignaSusPedidosAOtroVehiculo() {
        // CP-45: avería menor a las 09:30 (inhabilitado hasta las 11:30); la ruta salía a las 10:00.
        PlanResponse planInicial = planConRutaTa01();
        assertEquals("TA01", planInicial.rutas().getFirst().vehiculoId());
        planes.planes.put(ejecucion, planInicial);
        BreakdownEvent averia = new BreakdownEvent("TA01", BreakdownType.MINOR, hora("09:30"), new Location(27, 14));
        assertTrue(averia.occurredAt().isBefore(planInicial.rutas().getFirst().salida()));
        averiaRepository.save(new BreakdownEventEntity(ejecucion,
                averia));

        ejecutor.avanzar(ejecucion, SALIDA, hora("12:30"));

        assertEquals(VehicleOperationalStatus.AVAILABLE, vehiculo("TA01").getOperationalStatus());
        assertEquals(OrderStatus.REGISTERED, pedido("P1").getStatus());
        assertEquals(OrderStatus.REGISTERED, pedido("P2").getStatus());
        assertEquals(0, ejecutor.metricas(ejecucion).orElseThrow().pedidosEntregados());

        // La replanificación por la avería asigna ambos pedidos liberados a la alternativa factible TM01.
        planes.planes.put(ejecucion, planReplanificadoEnTm01());
        ejecutor.avanzar(ejecucion, hora("12:30"), hora("12:30"));

        assertEquals(VehicleOperationalStatus.AVAILABLE, vehiculo("TA01").getOperationalStatus(),
                "la unidad averiada no inicia ni recibe la ruta de reemplazo");
        assertEquals(VehicleOperationalStatus.IN_ROUTE, vehiculo("TM01").getOperationalStatus());
        assertEquals(OrderStatus.IN_TRANSIT, pedido("P1").getStatus());
        assertEquals(OrderStatus.ASSIGNED, pedido("P2").getStatus());
        assertEquals("TM01", historialRepository.findByOrderIdOrderByChangedAtAscStatusHistoryIdAsc("P1").getLast().getVehicleId());
        assertEquals("TM01", historialRepository.findByOrderIdOrderByChangedAtAscStatusHistoryIdAsc("P2").getLast().getVehicleId());
    }

    @Test
    void unaAveriaIntermediaEnRutaLlevaElVehiculoAlCentralALasCuatroHoras() {
        // CP-47: se conserva lo entregado, el resto vuelve a planificarse y a las 15:40 la unidad pasa al central vacía.
        planes.planes.put(ejecucion, planConRutaTa01());
        averiaRepository.save(new BreakdownEventEntity(ejecucion,
                new BreakdownEvent("TA01", BreakdownType.INTERMEDIATE, hora("11:40"), new Location(30, 15))));

        ejecutor.avanzar(ejecucion, SALIDA, hora("15:30"));
        assertEquals(OrderStatus.DELIVERED, pedido("P1").getStatus());
        assertEquals(OrderStatus.REGISTERED, pedido("P2").getStatus());
        assertEquals(15, vehiculo("TA01").getCurrentY(), "hasta las 15:40 sigue donde se averió");

        ejecutor.avanzar(ejecucion, hora("15:30"), hora("16:00"));
        assertEquals(27, vehiculo("TA01").getCurrentX());
        assertEquals(14, vehiculo("TA01").getCurrentY());
        assertEquals(0, vehiculo("TA01").getCurrentLoad());
    }
    @Test
    void unaAveriaMayorEnRutaDevuelveLaUnidadAlCentralTrasCuatroHoras() {
        planes.planes.put(ejecucion, planConRutaTa01());
        averiaRepository.save(new BreakdownEventEntity(ejecucion,
                new BreakdownEvent("TA01", BreakdownType.MAJOR, hora("11:40"), new Location(30, 15))));
        ejecutor.avanzar(ejecucion, SALIDA, hora("16:00"));
        assertEquals(OrderStatus.DELIVERED, pedido("P1").getStatus());
        assertEquals(OrderStatus.REGISTERED, pedido("P2").getStatus());
        assertEquals(27, vehiculo("TA01").getCurrentX());
        assertEquals(14, vehiculo("TA01").getCurrentY());
        assertEquals(0, vehiculo("TA01").getCurrentLoad());
    }

    @Test
    void unaAveriaDespuesDeTerminarLaRutaNoCambiaLoEntregado() {
        // CP-50: la ruta termina a las 14:00 y la avería ocurre a las 14:10.
        planes.planes.put(ejecucion, planConRutaTa01());
        averiaRepository.save(new BreakdownEventEntity(ejecucion,
                new BreakdownEvent("TA01", BreakdownType.MINOR, hora("14:10"), new Location(27, 14))));

        ejecutor.avanzar(ejecucion, SALIDA, hora("14:30"));

        assertEquals(OrderStatus.DELIVERED, pedido("P1").getStatus());
        assertEquals(OrderStatus.IN_TRANSIT, pedido("P2").getStatus(), "su entrega parcial no se deshace");
        assertEquals(14.0, ejecutor.metricas(ejecucion).orElseThrow().distanciaKm());
        assertEquals(VehicleOperationalStatus.AVAILABLE, vehiculo("TA01").getOperationalStatus());
    }

    @Test
    void unaAveriaPosteriorARutaCompletamenteTerminadaNoModificaEntregasRutaNiMetricas() {
        PlanResponse planTerminado = planConRutaTa01CompletamenteEntregada();
        planes.planes.put(ejecucion, planTerminado);
        ejecutor.avanzar(ejecucion, SALIDA, hora("14:05"));
        EjecutorPlanService.Metricas metricasAntes = ejecutor.metricas(ejecucion).orElseThrow();
        averiaRepository.save(new BreakdownEventEntity(ejecucion, new BreakdownEvent("TA01", BreakdownType.MINOR, hora("14:10"), new Location(27, 14))));
        ejecutor.avanzar(ejecucion, hora("14:05"), hora("14:30"));
        EjecutorPlanService.Metricas metricasDespues = ejecutor.metricas(ejecucion).orElseThrow();
        assertEquals(OrderStatus.DELIVERED, pedido("P1").getStatus());
        assertEquals(OrderStatus.DELIVERED, pedido("P2").getStatus());
        assertEquals(planTerminado.rutas(), planes.planes.get(ejecucion).rutas());
        assertEquals(metricasAntes.paquetesEntregados(), metricasDespues.paquetesEntregados());
        assertEquals(metricasAntes.distanciaKm(), metricasDespues.distanciaKm());
        assertEquals(metricasAntes.costo(), metricasDespues.costo());
    }
    @Test
    void informaElRefrigerioDelConductorMientrasDura() {
        // Llega a P1 a las 10:30, atiende hasta las 11:30 y descansa
        // desde las 11:30 hasta las 12:30. No hay refrigerio antes del servicio.
        RutaResponse ruta = new RutaResponse("SA-TA01", "TA01", "CAR", SALIDA, hora("12:30"), 3.0, 24.0, List.of(
                new ParadaResponse(1, ParadaResponse.ENTREGA, "P1", null, 30, 14, 5, hora("10:30"), hora("12:30"),
                        5, 0, hora("11:30"))));
        planes.planes.put(ejecucion, plan(SALIDA, List.of(ruta)));
        ejecutor.avanzar(ejecucion, SALIDA, SALIDA);

        assertEquals(Optional.of(hora("12:30")), ejecutor.refrigerioHasta(ejecucion, "TA01", hora("11:45")));
        assertEquals(Optional.empty(), ejecutor.refrigerioHasta(ejecucion, "TA01", hora("10:10")), "aún viaja");
        assertEquals(Optional.empty(), ejecutor.refrigerioHasta(ejecucion, "TA01", hora("10:45")), "está atendiendo");
        assertEquals(Optional.empty(), ejecutor.refrigerioHasta(ejecucion, "TA01", hora("12:45")), "ya terminó el refrigerio");
        assertEquals(Optional.empty(), ejecutor.refrigerioHasta(ejecucion, "TM01", hora("11:45")), "otro vehículo");
    }

    @Test
    void unPlanNuevoSinElVehiculoLoDejaDisponible() {
        planes.planes.put(ejecucion, planConRutaTa01());
        ejecutor.avanzar(ejecucion, SALIDA, hora("10:45"));
        assertEquals(VehicleOperationalStatus.IN_ROUTE, vehiculo("TA01").getOperationalStatus());

        planes.planes.put(ejecucion, plan(hora("11:00"), List.of()));
        ejecutor.avanzar(ejecucion, hora("10:45"), hora("11:00"));

        assertEquals(VehicleOperationalStatus.AVAILABLE, vehiculo("TA01").getOperationalStatus());
        assertEquals(30, vehiculo("TA01").getCurrentX(), "se queda donde iba");
    }

    /** La replanificación conserva la ruta en marcha: el plan nuevo trae la misma ruta (otro objeto) y sigue. */
    @Test
    void unaRutaConservadaEnUnPlanNuevoSigueEjecutandose() {
        planes.planes.put(ejecucion, planConRutaTa01());
        ejecutor.avanzar(ejecucion, SALIDA, hora("10:45"));

        planes.planes.put(ejecucion, plan(hora("10:45"), planConRutaTa01().rutas()));
        ejecutor.avanzar(ejecucion, hora("10:45"), hora("14:30"));

        assertEquals(OrderStatus.IN_TRANSIT, pedido("P2").getStatus(), "P2 recibió 2 de 3 paquetes");
        assertEquals(VehicleOperationalStatus.AVAILABLE, vehiculo("TA01").getOperationalStatus(), "volvió al central");
        assertEquals(27, vehiculo("TA01").getCurrentX());
        EjecutorPlanService.Metricas metricas = ejecutor.metricas(ejecucion).orElseThrow();
        assertEquals(1, metricas.pedidosEntregados());
        assertEquals(7, metricas.paquetesEntregados());
        assertEquals(14.0, metricas.distanciaKm());
    }

    /** Un evento justo en la hora del plan nuevo ya se aplicó con el anterior: la ruta conservada no lo repite. */
    @Test
    void unaRutaConservadaNoRepiteElEventoDelInstanteDelCorte() {
        planes.planes.put(ejecucion, planConRutaTa01());
        ejecutor.avanzar(ejecucion, SALIDA, hora("10:30"));
        assertEquals(3.0, ejecutor.metricas(ejecucion).orElseThrow().distanciaKm());

        planes.planes.put(ejecucion, plan(hora("10:30"), planConRutaTa01().rutas()));
        ejecutor.avanzar(ejecucion, hora("10:30"), hora("14:30"));

        EjecutorPlanService.Metricas metricas = ejecutor.metricas(ejecucion).orElseThrow();
        assertEquals(7, metricas.paquetesEntregados());
        assertEquals(14.0, metricas.distanciaKm());
        assertEquals(112.0, metricas.costo());
    }

    /** La ruta de TA01 con otras horas de llegada a P1 y P2 (misma ruta: mismo id y salida). */
    private static RutaResponse rutaTa01Reprogramada(Instant llegadaP1, Instant llegadaP2) {
        return new RutaResponse("SA-TA01", "TA01", "CAR", SALIDA, llegadaP2.plusSeconds(7200), 14.0, 112.0, List.of(
                new ParadaResponse(1, ParadaResponse.ENTREGA, "P1", null, 30, 14, 5, llegadaP1, llegadaP1.plusSeconds(3600), 7, 2),
                new ParadaResponse(2, ParadaResponse.ENTREGA, "P2", null, 30, 18, 2, llegadaP2, llegadaP2.plusSeconds(3600), 2, 0),
                new ParadaResponse(3, ParadaResponse.ALMACEN, null, "CENTRAL", 27, 14, 0, llegadaP2.plusSeconds(7200),
                        llegadaP2.plusSeconds(7200), 0, 0)));
    }

    /**
     * Caso de la ejecución 46 (Semana 13): la replanificación reprograma la ruta en curso (p. ej. termina un bloqueo) y
     * la llegada pendiente a P2 pasa de 12:00 a 11:40, cuando el ejecutor ya avanzó a 11:50. Antes ese evento quedaba en
     * el pasado y la entrega se perdía; ahora se ejecuta al inicio de la ventana siguiente.
     */
    @Test
    void unaReprogramacionQueAdelantaUnaLlegadaPendienteNoPierdeLaEntrega() {
        planes.planes.put(ejecucion, planConRutaTa01());
        ejecutor.avanzar(ejecucion, SALIDA, hora("11:50"));
        assertEquals(5, ejecutor.metricas(ejecucion).orElseThrow().paquetesEntregados(), "P1 ya entregado");

        planes.planes.put(ejecucion, plan(hora("11:50"), List.of(rutaTa01Reprogramada(hora("10:30"), hora("11:40")))));
        ejecutor.avanzar(ejecucion, hora("11:50"), hora("14:30"));

        EjecutorPlanService.Metricas metricas = ejecutor.metricas(ejecucion).orElseThrow();
        assertEquals(7, metricas.paquetesEntregados(), "la entrega a P2 no se pierde");
        assertEquals(OrderStatus.IN_TRANSIT, pedido("P2").getStatus(), "P2 recibió 2 de 3 paquetes");
        assertEquals(VehicleOperationalStatus.AVAILABLE, vehiculo("TA01").getOperationalStatus(), "terminó la ruta");
    }

    /** Si la reprogramación atrasa una parada ya alcanzada (P1 a las 10:50), no se entrega dos veces. */
    @Test
    void unaReprogramacionQueAtrasaUnaLlegadaYaHechaNoLaRepite() {
        planes.planes.put(ejecucion, planConRutaTa01());
        ejecutor.avanzar(ejecucion, SALIDA, hora("10:45"));

        planes.planes.put(ejecucion, plan(hora("10:45"), List.of(rutaTa01Reprogramada(hora("10:50"), hora("12:00")))));
        ejecutor.avanzar(ejecucion, hora("10:45"), hora("14:30"));

        EjecutorPlanService.Metricas metricas = ejecutor.metricas(ejecucion).orElseThrow();
        assertEquals(7, metricas.paquetesEntregados(), "P1 se entrega una sola vez");
        assertEquals(1, metricas.pedidosEntregados());
    }

    /** Una ruta del plan nuevo con el mismo vehículo pero otra salida es otra ruta: la anterior no continúa. */
    @Test
    void unaRutaConOtraSalidaNoContinuaLaRutaEnCurso() {
        planes.planes.put(ejecucion, planConRutaTa01());
        ejecutor.avanzar(ejecucion, SALIDA, hora("10:45"));
        RutaResponse original = planConRutaTa01().rutas().getFirst();
        RutaResponse otraSalida = new RutaResponse(original.id(), original.vehiculoId(), original.tipoVehiculo(),
                hora("16:00"), hora("20:00"), original.distanciaKm(), original.costo(), List.of());

        planes.planes.put(ejecucion, plan(hora("10:45"), List.of(otraSalida)));
        ejecutor.avanzar(ejecucion, hora("10:45"), hora("14:30"));

        assertEquals(OrderStatus.ASSIGNED, pedido("P2").getStatus(), "la ruta original ya no se ejecuta");
        assertEquals(3.0, ejecutor.metricas(ejecucion).orElseThrow().distanciaKm());
    }

    @Test
    void alIniciarReiniciaLaFlotaYLosPedidosDelPeriodo() {
        planes.planes.put(ejecucion, planConRutaTa01());
        ejecutor.avanzar(ejecucion, SALIDA, hora("14:30"));
        vehiculo("TM01").setOperationalStatus(VehicleOperationalStatus.UNAVAILABLE);
        vehiculo("TM01").moverA(40, 40, 0);

        ejecutor.prepararInicio(ejecucion + 1, INICIO);

        assertEquals(OrderStatus.REGISTERED, pedido("P1").getStatus());
        assertNull(pedido("P1").getDeliveredAt());
        assertEquals(1, historialRepository.findByOrderIdOrderByChangedAtAscStatusHistoryIdAsc("P1").size(),
                "solo queda el REGISTERED original");
        assertEquals(27, vehiculo("TA01").getCurrentX());
        assertEquals(VehicleOperationalStatus.UNAVAILABLE, vehiculo("TM01").getOperationalStatus(),
                "el operario lo marcó no disponible");
        assertEquals(40, vehiculo("TM01").getCurrentX());
    }
    @Test
    void laCargaInicialRegistraUnDespachoIdempotenteDesdeSuAlmacenDeOrigen() {
        RutaResponse ruta = new RutaResponse("SA-INICIAL", "TA01", "CAR", SALIDA, hora("11:00"), 3.0, 24.0,
                List.of(new ParadaResponse(1, ParadaResponse.ENTREGA, "P1", null, 30, 14, 5, hora("10:30"),
                        hora("10:30"), 5, 0)), "CENTRAL", 501L, 601L);
        planes.planes.put(ejecucion, plan(SALIDA, List.of(ruta)));

        ejecutor.avanzar(ejecucion, SALIDA, SALIDA);
        ejecutor.avanzar(ejecucion, SALIDA, SALIDA);

        assertEquals(5, vehiculo("TA01").getCurrentLoad());
        assertEquals(1, movimientoRepository.count());
        var movimiento = movimientoRepository.findAll().getFirst();
        assertEquals("CENTRAL", movimiento.getWarehouseId());
        assertEquals("INITIAL:ROUTE:601", movimiento.getEventKey());
        assertNull(movimiento.getStockBefore());
        assertNull(movimiento.getStockAfter());
    }

    @Test
    void unaCargaIntermediaSinStockNoAumentaLaCargaNiPersisteDespacho() {
        RutaResponse ruta = new RutaResponse("SA-SIN-STOCK", "TA01", "CAR", SALIDA, hora("11:00"), 1.0, 8.0,
                List.of(new ParadaResponse(1, ParadaResponse.ALMACEN, null, "EAST", 57, 27, 20, hora("10:30"),
                        hora("10:30"), 0, 20)), null, 502L, 602L);
        planes.planes.put(ejecucion, plan(SALIDA, List.of(ruta)));

        ejecutor.avanzar(ejecucion, SALIDA, hora("10:45"));

        assertEquals(0, vehiculo("TA01").getCurrentLoad());
        assertEquals(0, movimientoRepository.count());
    }

    @Test
    void unaEntregaParcialNoGeneraUnSegundoDespachoDeAlmacen() {
        RutaResponse ruta = new RutaResponse("SA-PARCIAL", "TA01", "CAR", SALIDA, hora("14:00"), 14.0, 112.0,
                planConRutaTa01().rutas().getFirst().paradas(), "CENTRAL", 503L, 603L);
        planes.planes.put(ejecucion, plan(SALIDA, List.of(ruta)));

        ejecutor.avanzar(ejecucion, SALIDA, hora("14:30"));

        assertEquals(1, movimientoRepository.count());
        assertEquals("INITIAL:ROUTE:603", movimientoRepository.findAll().getFirst().getEventKey());
        assertEquals(7, ejecutor.metricas(ejecucion).orElseThrow().paquetesEntregados());
    }

    @Test
    void snapshotsDistintosConLaMismaRutaOperacionalRegistranDosCargasInicialesYReintentoNoDuplica() {
        RutaResponse rutaA = new RutaResponse("SA-TA01", "TA01", "CAR", SALIDA, hora("10:30"), 3.0, 24.0,
                List.of(new ParadaResponse(1, ParadaResponse.ENTREGA, "P1", null, 30, 14, 5, hora("10:15"),
                        hora("10:15"), 5, 0)), "CENTRAL", 101L, 1001L);
        RutaResponse rutaB = new RutaResponse("SA-TA01", "TA01", "CAR", hora("11:00"), hora("11:30"), 3.0, 24.0,
                List.of(new ParadaResponse(1, ParadaResponse.ENTREGA, "P1", null, 30, 14, 5, hora("11:15"),
                        hora("11:15"), 5, 0)), "CENTRAL", 102L, 1002L);
        planes.planes.put(ejecucion, plan(SALIDA, List.of(rutaA)));
        ejecutor.avanzar(ejecucion, SALIDA, hora("10:30"));

        planes.planes.put(ejecucion, plan(hora("10:30"), List.of(rutaB)));
        ejecutor.avanzar(ejecucion, hora("10:30"), hora("11:30"));

        assertEquals(2, movimientoRepository.count());
        assertEquals(List.of("INITIAL:ROUTE:1001", "INITIAL:ROUTE:1002"), movimientoRepository.findAll().stream()
                .map(movimiento -> movimiento.getEventKey()).sorted().toList());
        assertEquals(0, vehiculo("TA01").getCurrentLoad());

        ejecutor.avanzar(ejecucion, hora("10:30"), hora("11:30"));

        assertEquals(2, movimientoRepository.count(), "el mismo evento del snapshot B no crea un tercer movimiento");
        assertEquals(0, vehiculo("TA01").getCurrentLoad(), "un false idempotente no vuelve a cargar el vehículo");
    }

    @Test
    void cargaIntermediaConMismaRutaYSecuenciaEnSnapshotsDistintosEsDurableEIdempotente() {
        RutaResponse rutaA = rutaConCargaIntermedia("SA-TA01", SALIDA, hora("10:30"), 201L, 2001L);
        RutaResponse rutaB = rutaConCargaIntermedia("SA-TA01", hora("11:00"), hora("11:30"), 202L, 2002L);
        planes.planes.put(ejecucion, plan(SALIDA, List.of(rutaA)));
        ejecutor.avanzar(ejecucion, SALIDA, hora("10:45"));
        assertEquals(3, vehiculo("TA01").getCurrentLoad());

        vehiculo("TA01").moverA(27, 14, 0);
        planes.planes.put(ejecucion, plan(hora("10:45"), List.of(rutaB)));
        ejecutor.avanzar(ejecucion, hora("10:45"), hora("11:45"));

        assertEquals(2, movimientoRepository.count());
        assertEquals(List.of("WAREHOUSE:ROUTE:2001:STOP:2", "WAREHOUSE:ROUTE:2002:STOP:2"),
                movimientoRepository.findAll().stream().map(movimiento -> movimiento.getEventKey()).sorted().toList());
        assertEquals(4, movimientoRepository.findAll().stream()
                .filter(movimiento -> "WAREHOUSE:ROUTE:2002:STOP:2".equals(movimiento.getEventKey()))
                .findFirst().orElseThrow().getStockAfter());
        assertEquals(3, vehiculo("TA01").getCurrentLoad());

        ejecutor.avanzar(ejecucion, hora("11:20"), hora("11:45"));

        assertEquals(2, movimientoRepository.count(), "reprocesar la parada B no duplica kardex");
        assertEquals(4, movimientoRepository.findAll().stream()
                .filter(movimiento -> "WAREHOUSE:ROUTE:2002:STOP:2".equals(movimiento.getEventKey()))
                .findFirst().orElseThrow().getStockAfter(), "el stock baja una sola vez");
        assertEquals(3, vehiculo("TA01").getCurrentLoad(), "registrarDespacho=false no incrementa la carga");
    }

    private static RutaResponse rutaConCargaIntermedia(String id, Instant salida, Instant llegadaAlmacen,
                                                        long planId, long routeId) {
        return new RutaResponse(id, "TA01", "CAR", salida, llegadaAlmacen.plusSeconds(300), 3.0, 24.0,
                List.of(
                        new ParadaResponse(1, ParadaResponse.ENTREGA, "P1", null, 30, 14, 0,
                                salida.plusSeconds(600), salida.plusSeconds(600), 0, 0),
                        new ParadaResponse(2, ParadaResponse.ALMACEN, null, "EAST", 57, 27, 3,
                                llegadaAlmacen, llegadaAlmacen, 0, 3)), null, planId, routeId);
    }
}
