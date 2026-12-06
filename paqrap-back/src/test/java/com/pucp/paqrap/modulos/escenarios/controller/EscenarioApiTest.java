package com.pucp.paqrap.modulos.escenarios.controller;

import com.pucp.paqrap.modulos.pedidos.CoberturaDePrueba;
import java.time.YearMonth;
import com.jayway.jsonpath.JsonPath;
import com.pucp.paqrap.modulos.escenarios.entity.ScenarioStatus;
import com.pucp.paqrap.modulos.escenarios.repository.ScenarioExecutionRepository;
import com.pucp.paqrap.modulos.escenarios.repository.ScenarioResultRepository;
import com.pucp.paqrap.modulos.escenarios.service.MotorEscenarios;
import com.pucp.paqrap.modulos.escenarios.persistence.ScenarioExecutionEntity;
import com.pucp.paqrap.modulos.pedidos.entity.DeliveryType;
import com.pucp.paqrap.modulos.pedidos.persistence.OrderEntity;
import com.pucp.paqrap.modulos.pedidos.repository.OrderRepository;
import com.pucp.paqrap.modulos.planificacion.service.PlanificadorPort;
import com.pucp.paqrap.modulos.planificacion.service.ReplanificacionService;
import com.pucp.paqrap.modulos.redvial.entity.Location;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.CopyOnWriteArrayList;

import static org.hamcrest.Matchers.containsString;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** El reloj real es falso y el motor no avanza solo ({@code tick: 0s}): el test mueve el tiempo y llama a tick(). */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class EscenarioApiTest {

    private static final String INICIO = "2026-01-01T05:00:00Z";

    @TestConfiguration
    static class Config {
        @Bean
        @Primary
        RelojManual relojManual() {
            return new RelojManual();
        }

        @Bean
        @Primary
        PlanificadorDePrueba planificadorDePrueba() {
            return new PlanificadorDePrueba();
        }
    }

    static final class RelojManual extends Clock {
        private volatile Instant ahora = Instant.parse("2026-10-08T12:00:00Z");

        void avanzar(Duration duracion) { ahora = ahora.plus(duracion); }

        @Override public Instant instant() { return ahora; }
        @Override public ZoneId getZone() { return ZoneOffset.UTC; }
        @Override public Clock withZone(ZoneId zone) { return this; }
    }

    /** Registra cada solicitud y reporta colapso cuando el test lo indica. */
    static final class PlanificadorDePrueba implements PlanificadorPort {
        final List<SolicitudCiclo> solicitudes = new CopyOnWriteArrayList<>();
        volatile boolean reportarColapso;

        @Override
        public ResultadoCiclo planificar(SolicitudCiclo solicitud) {
            solicitudes.add(solicitud);
            return new ResultadoCiclo(reportarColapso);
        }

        @Override
        public Optional<ReplanificacionService.MetricasPlanificacion> metricas(long ejecucionId) {
            return Optional.of(new ReplanificacionService.MetricasPlanificacion(0,
                    Math.max(0, solicitudes.size() - 1)));
        }
    }

    @Autowired
    private MockMvc mvc;
    @Autowired
    private RelojManual reloj;
    @Autowired
    private PlanificadorDePrueba planificador;
    @Autowired
    private MotorEscenarios motor;
    @Autowired
    private ScenarioExecutionRepository ejecucionRepository;
    @Autowired private ScenarioResultRepository resultadoRepository;
    @Autowired
    private OrderRepository pedidoRepository;

    @BeforeEach
    void reiniciarPlanificador() {
        planificador.solicitudes.clear();
        planificador.reportarColapso = false;
    }

    /** El motor es un singleton: se detienen las ejecuciones activas para que no pasen al siguiente test. */
    @AfterEach
    void limpiar() {
        ejecucionRepository.findByStatusIn(List.of(ScenarioStatus.RUNNING, ScenarioStatus.PAUSED))
                .forEach(e -> motor.detener(e.getExecutionId()));
        pedidoRepository.deleteAll();
        resultadoRepository.deleteAll();
        ejecucionRepository.deleteAll();
    }

    private ResultActions crear(String json) throws Exception {
        // J1 (semana 12): 5D y Colapso exigen pedidos cargados en el mes de inicio.
        CoberturaDePrueba.cubrirMes(pedidoRepository, YearMonth.of(2026, 1));
        ResultActions resultado = mvc.perform(post("/api/escenarios").contentType(MediaType.APPLICATION_JSON).content(json));
        CoberturaDePrueba.quitarMarcador(pedidoRepository, YearMonth.of(2026, 1));
        return resultado;
    }

    private long crearCincoDias() throws Exception {
        String respuesta = crear("{\"tipo\": \"FIVE_DAY\", \"inicioSimulado\": \"" + INICIO + "\"}")
                .andReturn().getResponse().getContentAsString();
        return ((Number) JsonPath.read(respuesta, "$.id")).longValue();
    }

    private ResultActions accion(long id, String accion) throws Exception {
        return mvc.perform(post("/api/escenarios/" + id + "/" + accion));
    }

    @Test
    void creaUnEscenarioCincoDiasSinIniciarlo() throws Exception {
        crear("{\"tipo\": \"FIVE_DAY\", \"inicioSimulado\": \"" + INICIO + "\"}")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.estado").value("CREATED"))
                .andExpect(jsonPath("$.factorAceleracion").value(160.0))
                .andExpect(jsonPath("$.inicioSimulado").value(INICIO))
                .andExpect(jsonPath("$.instanteSimulado").doesNotExist());
    }

    @Test
    void validaElInicioSegunElTipo() throws Exception {
        crear("{\"tipo\": \"FIVE_DAY\"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.mensaje").value(containsString("inicioSimulado")));
        crear("{\"tipo\": \"DAY_TO_DAY\", \"inicioSimulado\": \"" + INICIO + "\"}")
                .andExpect(status().isBadRequest());
        crear("{\"tipo\": \"DAY_TO_DAY\"}")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.inicioSimulado").value(reloj.instant().toString()))
                .andExpect(jsonPath("$.factorAceleracion").value(1.0));
    }

    @Test
    void elPanelDeEntregasRespetaLaPausaYElCierreDeLaEjecucion() throws Exception {
        long id = crearCincoDias();
        String url = "/api/escenarios/" + id + "/entregas-4h";
        accion(id, "iniciar").andExpect(status().isOk());
        reloj.avanzar(Duration.ofSeconds(90));
        accion(id, "pausar").andExpect(status().isOk());
        reloj.avanzar(Duration.ofHours(1));
        mvc.perform(get(url)).andExpect(status().isOk())
                .andExpect(jsonPath("$.instante").value("2026-01-01T09:00:00Z"))
                .andExpect(jsonPath("$.detalleDisponible").value(true))
                .andExpect(jsonPath("$.entregadas").isArray()).andExpect(jsonPath("$.previstas").isArray());
        accion(id, "detener").andExpect(status().isOk());
        mvc.perform(get(url)).andExpect(status().isOk())
                .andExpect(jsonPath("$.previstas").isEmpty())
                .andExpect(jsonPath("$.instante").value("2026-01-01T09:00:00Z"));
        mvc.perform(get("/api/escenarios/9999999/entregas-4h")).andExpect(status().isNotFound());
    }

    @Test
    void recorreElCicloDeVidaConElRelojSimulado() throws Exception {
        long id = crearCincoDias();

        accion(id, "iniciar")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.estado").value("RUNNING"))
                .andExpect(jsonPath("$.instanteSimulado").value(INICIO));

        // 3 min reales x 160 = 8 h simuladas
        reloj.avanzar(Duration.ofMinutes(3));
        mvc.perform(get("/api/escenarios/" + id))
                .andExpect(jsonPath("$.instanteSimulado").value("2026-01-01T13:00:00Z"));

        accion(id, "pausar").andExpect(jsonPath("$.estado").value("PAUSED"));
        reloj.avanzar(Duration.ofHours(1));
        mvc.perform(get("/api/escenarios/" + id))
                .andExpect(jsonPath("$.instanteSimulado").value("2026-01-01T13:00:00Z"));

        accion(id, "reanudar").andExpect(jsonPath("$.estado").value("RUNNING"));
        reloj.avanzar(Duration.ofSeconds(90)); // + 4 h simuladas

        accion(id, "detener")
                .andExpect(jsonPath("$.estado").value("STOPPED"))
                .andExpect(jsonPath("$.finSimulado").value("2026-01-01T17:00:00Z"))
                .andExpect(jsonPath("$.instanteSimulado").doesNotExist())
                .andExpect(jsonPath("$.finReal").exists());
    }

    @Test
    void cincoDiasTerminaSoloAlCumplirLosCincoDiasSimulados() throws Exception {
        long id = crearCincoDias();
        accion(id, "iniciar");

        reloj.avanzar(Duration.ofMinutes(44));
        motor.tick();
        mvc.perform(get("/api/escenarios/" + id)).andExpect(jsonPath("$.estado").value("RUNNING"));

        reloj.avanzar(Duration.ofMinutes(2));
        motor.tick();
        mvc.perform(get("/api/escenarios/" + id))
                .andExpect(jsonPath("$.estado").value("COMPLETED"))
                .andExpect(jsonPath("$.finSimulado").value("2026-01-06T05:00:00Z"));
    }

    @Test
    void pidePlanesAlIniciarYCadaIntervaloSimulado() throws Exception {
        long id = crearCincoDias();
        accion(id, "iniciar");
        assertEquals(1, planificador.solicitudes.size());
        assertEquals(PlanificadorPort.Motivo.INICIAL, planificador.solicitudes.get(0).motivo());
        assertEquals(id, planificador.solicitudes.get(0).ejecucionId());

        // 15 s reales x 160 = 40 min simulados: aún no toca (intervalo de 1 h)
        reloj.avanzar(Duration.ofSeconds(15));
        motor.tick();
        assertEquals(1, planificador.solicitudes.size());

        // 30 s reales = 80 min simulados: toca un ciclo periódico
        reloj.avanzar(Duration.ofSeconds(15));
        motor.tick();
        assertEquals(2, planificador.solicitudes.size());
        assertEquals(PlanificadorPort.Motivo.PERIODICO, planificador.solicitudes.get(1).motivo());
        assertEquals(Instant.parse("2026-01-01T06:20:00Z"), planificador.solicitudes.get(1).instante());
    }

    /** Un pedido priorizado de 4 h que nadie entrega: el colapso ocurre en su plazo (05:00Z + 4 h). */
    @Test
    void elEscenarioDeColapsoTerminaCuandoUnPedidoVenceSinEntregarse() throws Exception {
        pedidoRepository.save(new OrderEntity("P1", "c1", new Location(30, 14), 2, Instant.parse(INICIO),
                DeliveryType.PRIORITY, 4));
        String respuesta = crear("{\"tipo\": \"COLLAPSE\", \"inicioSimulado\": \"" + INICIO + "\"}")
                .andReturn().getResponse().getContentAsString();
        long id = ((Number) JsonPath.read(respuesta, "$.id")).longValue();
        accion(id, "iniciar");

        reloj.avanzar(Duration.ofMinutes(1)); // x 1440 = 1 día simulado
        motor.tick();

        mvc.perform(get("/api/escenarios/" + id))
                .andExpect(jsonPath("$.estado").value("COLLAPSED"))
                .andExpect(jsonPath("$.colapsoEn").value("2026-01-01T09:00:00Z"));
    }

    /** Que SA deje pedidos sin asignar en un ciclo no es colapso: puede no hallar una solución que sí existe. */
    @Test
    void queElPlanificadorDejePedidosSinAsignarNoTerminaElEscenarioDeColapso() throws Exception {
        String respuesta = crear("{\"tipo\": \"COLLAPSE\", \"inicioSimulado\": \"" + INICIO + "\"}")
                .andReturn().getResponse().getContentAsString();
        long id = ((Number) JsonPath.read(respuesta, "$.id")).longValue();
        accion(id, "iniciar");

        planificador.reportarColapso = true;
        reloj.avanzar(Duration.ofMinutes(1));
        motor.tick();

        mvc.perform(get("/api/escenarios/" + id))
                .andExpect(jsonPath("$.estado").value("RUNNING"))
                .andExpect(jsonPath("$.colapsoEn").doesNotExist());
    }

    @Test
    void soloPuedeHaberUnaSimulacionActiva() throws Exception {
        long primero = crearCincoDias();
        long segundo = crearCincoDias();
        accion(primero, "iniciar");

        accion(segundo, "iniciar")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.mensaje").value(containsString("Ya hay un escenario")));
    }

    @Test
    void rechazaTransicionesInvalidas() throws Exception {
        long id = crearCincoDias();

        accion(id, "pausar").andExpect(status().isConflict());
        accion(id, "detener").andExpect(status().isConflict());

        accion(id, "iniciar");
        accion(id, "iniciar").andExpect(status().isConflict());

        mvc.perform(post("/api/escenarios/999999/iniciar")).andExpect(status().isNotFound());
    }

    @Test
    void listaDeLaMasRecienteALaMasAntigua() throws Exception {
        long primero = crearCincoDias();
        long segundo = crearCincoDias();

        mvc.perform(get("/api/escenarios"))
                .andExpect(jsonPath("$.totalElementos").value(2))
                .andExpect(jsonPath("$.contenido[0].id").value(segundo))
                .andExpect(jsonPath("$.contenido[1].id").value(primero));
    }

    @Test
    void creaConConfiguracionSaPorDefectoPersistida() throws Exception {
        String respuesta = crear("{\"tipo\": \"FIVE_DAY\", \"inicioSimulado\": \"" + INICIO + "\"}")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.configuracionSa.temperaturaInicial").value(1000.0))
                .andExpect(jsonPath("$.configuracionSa.temperaturaMinima").value(1.0))
                .andExpect(jsonPath("$.configuracionSa.factorEnfriamiento").value(0.95))
                .andExpect(jsonPath("$.configuracionSa.iteracionesPorTemperatura").value(50))
                .andReturn().getResponse().getContentAsString();
        long id = ((Number) JsonPath.read(respuesta, "$.id")).longValue();
        ScenarioExecutionEntity entity = ejecucionRepository.findById(id).orElseThrow();
        assertEquals(1000.0, entity.getSaInitialTemperature());
        assertEquals(1.0, entity.getSaMinimumTemperature());
        assertEquals(0.95, entity.getSaCoolingFactor());
        assertEquals(50, entity.getSaIterationsPerTemperature());
    }

    @Test
    void persisteYDevuelveConfiguracionSaExplicitaYParcial() throws Exception {
        String json = "{\"tipo\": \"FIVE_DAY\", \"inicioSimulado\": \"" + INICIO + "\","
                + "\"configuracionSa\":{\"semilla\":42,\"temperaturaInicial\":200.0,\"iteracionesPorTemperatura\":7}}";
        String respuesta = crear(json).andExpect(status().isCreated())
                .andExpect(jsonPath("$.configuracionSa.semilla").value(42))
                .andExpect(jsonPath("$.configuracionSa.temperaturaInicial").value(200.0))
                .andExpect(jsonPath("$.configuracionSa.temperaturaMinima").value(1.0))
                .andExpect(jsonPath("$.configuracionSa.iteracionesPorTemperatura").value(7))
                .andReturn().getResponse().getContentAsString();
        long id = ((Number) JsonPath.read(respuesta, "$.id")).longValue();
        mvc.perform(get("/api/escenarios/" + id)).andExpect(status().isOk())
                .andExpect(jsonPath("$.configuracionSa.semilla").value(42));
        ScenarioExecutionEntity entity = ejecucionRepository.findById(id).orElseThrow();
        assertEquals(42L, entity.getSaSeed());
        assertEquals(200.0, entity.getSaInitialTemperature());
        assertEquals(7, entity.getSaIterationsPerTemperature());
    }

    @Test
    void rechazaConfiguracionSaInvalida() throws Exception {
        crear("{\"tipo\": \"FIVE_DAY\", \"inicioSimulado\": \"" + INICIO + "\","
                + "\"configuracionSa\":{\"temperaturaInicial\":0.0}}")
                .andExpect(status().isBadRequest());
        crear("{\"tipo\": \"FIVE_DAY\", \"inicioSimulado\": \"" + INICIO + "\","
                + "\"configuracionSa\":{\"temperaturaMinima\":0.0}}")
                .andExpect(status().isBadRequest());
        crear("{\"tipo\": \"FIVE_DAY\", \"inicioSimulado\": \"" + INICIO + "\","
                + "\"configuracionSa\":{\"temperaturaInicial\":1.0,\"temperaturaMinima\":1.0}}")
                .andExpect(status().isBadRequest());
        crear("{\"tipo\": \"FIVE_DAY\", \"inicioSimulado\": \"" + INICIO + "\","
                + "\"configuracionSa\":{\"factorEnfriamiento\":0.79}}")
                .andExpect(status().isBadRequest());
        crear("{\"tipo\": \"FIVE_DAY\", \"inicioSimulado\": \"" + INICIO + "\","
                + "\"configuracionSa\":{\"factorEnfriamiento\":1.0}}")
                .andExpect(status().isBadRequest());
        crear("{\"tipo\": \"FIVE_DAY\", \"inicioSimulado\": \"" + INICIO + "\","
                + "\"configuracionSa\":{\"iteracionesPorTemperatura\":0}}")
                .andExpect(status().isBadRequest());
    }

    private long crearDiaADia() throws Exception {
        String json = crear("{\"tipo\":\"DAY_TO_DAY\"}")
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        return ((Number) JsonPath.read(json, "$.id")).longValue();
    }

    @Test
    void diaADiaYSimulacionPuedenAvanzarYPausarseIndependientemente() throws Exception {
        long real = crearDiaADia();
        long simulada = crearCincoDias();
        accion(real, "iniciar").andExpect(status().isOk());
        accion(simulada, "iniciar").andExpect(status().isOk());
        Instant antesReal = motor.instanteSimulado(real).orElseThrow();
        Instant antesSim = motor.instanteSimulado(simulada).orElseThrow();
        reloj.avanzar(Duration.ofSeconds(5));
        motor.tick();
        assertEquals(antesReal.plusSeconds(5), motor.instanteSimulado(real).orElseThrow());
        assertEquals(antesSim.plusSeconds(800), motor.instanteSimulado(simulada).orElseThrow());
        accion(simulada, "pausar").andExpect(status().isOk());
        Instant pausada = motor.instanteSimulado(simulada).orElseThrow();
        reloj.avanzar(Duration.ofSeconds(5));
        motor.tick();
        assertEquals(pausada, motor.instanteSimulado(simulada).orElseThrow());
        assertEquals(antesReal.plusSeconds(10), motor.instanteSimulado(real).orElseThrow());
        accion(simulada, "detener").andExpect(status().isOk());
        mvc.perform(get("/api/escenarios/" + real)).andExpect(jsonPath("$.estado").value("RUNNING"));
    }

    @Test
    void tambienPermiteIniciarDiaADiaConUnaSimulacionYaActiva() throws Exception {
        long simulada = crearCincoDias();
        accion(simulada, "iniciar").andExpect(status().isOk());
        long real = crearDiaADia();
        accion(real, "iniciar").andExpect(status().isOk());
        assertEquals(2, motor.ejecucionesActivas().size());
        long otroReal = crearDiaADia();
        accion(otroReal, "iniciar").andExpect(status().isConflict());
        accion(simulada, "pausar").andExpect(status().isOk());
        long otraSim = crearCincoDias();
        accion(otraSim, "iniciar").andExpect(status().isConflict());
    }

    @Test
    void colapsoDeCincoDiasNoDetieneDiaADiaNiContaminaSusPedidos() throws Exception {
        pedidoRepository.save(new OrderEntity("P-COLAPSO", "c1", new Location(30, 14), 2,
                Instant.parse(INICIO), DeliveryType.PRIORITY, 4));
        long real = crearDiaADia();
        long simulada = crearCincoDias();
        accion(real, "iniciar").andExpect(status().isOk());
        accion(simulada, "iniciar").andExpect(status().isOk());
        reloj.avanzar(Duration.ofMinutes(2));
        motor.tick();
        mvc.perform(get("/api/escenarios/" + simulada))
                .andExpect(jsonPath("$.estado").value("COLLAPSED"))
                .andExpect(jsonPath("$.colapsoEn").value("2026-01-01T09:00:00Z"));
        mvc.perform(get("/api/escenarios/" + real))
                .andExpect(jsonPath("$.estado").value("RUNNING"));
        assertEquals(true, resultadoRepository.existsById(simulada));
    }
}
