package com.pucp.paqrap.modulos.almacenes.controller;

import com.pucp.paqrap.modulos.almacenes.persistence.WarehouseEntity;
import com.pucp.paqrap.modulos.almacenes.persistence.WarehouseKind;
import com.pucp.paqrap.modulos.almacenes.repository.WarehouseRepository;
import com.pucp.paqrap.modulos.escenarios.entity.ScenarioType;
import com.pucp.paqrap.modulos.escenarios.persistence.ScenarioExecutionEntity;
import com.pucp.paqrap.modulos.escenarios.repository.ScenarioExecutionRepository;
import com.pucp.paqrap.modulos.flota.entity.VehicleType;
import com.pucp.paqrap.modulos.flota.persistence.VehicleEntity;
import com.pucp.paqrap.modulos.flota.persistence.VehicleOperationalStatus;
import com.pucp.paqrap.modulos.flota.repository.VehicleRepository;
import java.time.Instant;
import org.springframework.http.MediaType;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class AlmacenApiTest {

    @Autowired
    private MockMvc mvc;
    @Autowired
    private WarehouseRepository almacenRepository;

    @Autowired VehicleRepository flota;
    @Autowired ScenarioExecutionRepository ejecuciones;

    @BeforeEach
    void cargarDatos() {
        almacenRepository.save(new WarehouseEntity("CENTRAL", WarehouseKind.CENTRAL, 27, 14, null));
        almacenRepository.save(new WarehouseEntity("NORTHWEST", WarehouseKind.INTERMEDIATE, 12, 38, 1000));
        almacenRepository.save(new WarehouseEntity("EAST", WarehouseKind.INTERMEDIATE, 57, 27, 1000));
    }

    @Test
    void listaLosAlmacenesConElCentralPrimero() throws Exception {
        mvc.perform(get("/api/almacenes"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(3)))
                .andExpect(jsonPath("$[0].id").value("CENTRAL"))
                .andExpect(jsonPath("$[0].capacidad").doesNotExist());
    }

    @Test
    void obtieneUnAlmacenIntermedio() throws Exception {
        mvc.perform(get("/api/almacenes/EAST"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.x").value(57))
                .andExpect(jsonPath("$.stockInicial").value(1000))
                .andExpect(jsonPath("$.capacidad").value(1000));
    }

    @Test
    void respondeMethodNotAllowedEnVezDeErrorInterno() throws Exception {
        mvc.perform(post("/api/almacenes"))
                .andExpect(status().isMethodNotAllowed())
                .andExpect(jsonPath("$.status").value(405));
    }

    @Test
    void respondeNotFoundParaAlmacenInexistente() throws Exception {
        mvc.perform(get("/api/almacenes/SUR"))
                .andExpect(status().isNotFound());
    }

    private org.springframework.test.web.servlet.ResultActions ubicar(int x, int y) throws Exception {
        return mvc.perform(put("/api/almacenes/central/configuracion").contentType(MediaType.APPLICATION_JSON)
                .content("{\"x\":" + x + ",\"y\":" + y + ",\"desdeX\":27,\"desdeY\":14}"));
    }

    @Test
    void actualizarLaCentralTrasladaUnidadesVaciasConSusEstadosYConservaElStockIlimitado() throws Exception {
        flota.save(new VehicleEntity("TA01", VehicleType.CAR, VehicleOperationalStatus.AVAILABLE));
        flota.save(new VehicleEntity("TA02", VehicleType.CAR, VehicleOperationalStatus.UNAVAILABLE));
        ubicar(31, 20).andExpect(status().isOk()).andExpect(jsonPath("$.editable").value(true));
        mvc.perform(get("/api/almacenes/CENTRAL")).andExpect(jsonPath("$.x").value(31))
                .andExpect(jsonPath("$.y").value(20)).andExpect(jsonPath("$.capacidad").doesNotExist());
        mvc.perform(get("/api/flota/vehiculos/TA02")).andExpect(jsonPath("$.estado").value("UNAVAILABLE"))
                .andExpect(jsonPath("$.x").value(31));
        ubicar(31, 20).andExpect(status().isOk());
        ubicar(12, 20).andExpect(status().isConflict());
    }

    @Test
    void seConservanElMapaHistoricoYLasPosicionesDeLaFlotaEnActividad() throws Exception {
        VehicleEntity vehiculo = new VehicleEntity("TA01", VehicleType.CAR, VehicleOperationalStatus.IN_ROUTE);
        flota.save(vehiculo);
        ubicar(31, 20).andExpect(status().isConflict());
        vehiculo.reiniciarEn(27, 14);
        ejecuciones.save(new ScenarioExecutionEntity(ScenarioType.FIVE_DAY, Instant.parse("2026-10-01T05:00:00Z")));
        mvc.perform(get("/api/almacenes/central/configuracion")).andExpect(jsonPath("$.editable").value(false));
        ubicar(31, 20).andExpect(status().isConflict());
        mvc.perform(get("/api/flota/vehiculos/TA01")).andExpect(jsonPath("$.x").value(27));
    }

    @Test
    void rechazaUnNodoOcupadoYCoordenadasFueraDelMapa() throws Exception {
        ubicar(12, 38).andExpect(status().isConflict());
        ubicar(71, 10).andExpect(status().isBadRequest());
        mvc.perform(get("/api/almacenes/CENTRAL")).andExpect(jsonPath("$.x").value(27));
    }
}
