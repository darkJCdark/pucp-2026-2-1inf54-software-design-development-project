package com.pucp.paqrap.modulos.almacenes.controller;

import com.pucp.paqrap.modulos.almacenes.dto.AlmacenResponse;
import com.pucp.paqrap.modulos.almacenes.service.AlmacenService;
import com.pucp.paqrap.modulos.almacenes.service.CentralInicialService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/almacenes")
public class AlmacenController {

    private final AlmacenService almacenService;

    private final CentralInicialService centralInicial;

    public record UbicacionInicial(@NotNull @Min(0) @Max(70) Integer x,
                                   @NotNull @Min(0) @Max(50) Integer y,
                                   @NotNull @Min(0) @Max(70) Integer desdeX,
                                   @NotNull @Min(0) @Max(50) Integer desdeY) { }

    @GetMapping("/central/configuracion")
    public CentralInicialService.Configuracion consultarCentral() {
        return centralInicial.consultar();
    }

    @PutMapping("/central/configuracion")
    public CentralInicialService.Configuracion ubicarCentral(@Valid @RequestBody UbicacionInicial ubicacion) {
        return centralInicial.ubicar(ubicacion.x(), ubicacion.y(), ubicacion.desdeX(), ubicacion.desdeY());
    }

    public AlmacenController(AlmacenService almacenService, CentralInicialService centralInicial) {
        this.centralInicial = centralInicial;
        this.almacenService = almacenService;
    }

    @GetMapping
    public List<AlmacenResponse> listar() {
        return almacenService.listar();
    }

    @GetMapping("/{id}")
    public AlmacenResponse obtener(@PathVariable String id) {
        return almacenService.obtener(id);
    }
}
