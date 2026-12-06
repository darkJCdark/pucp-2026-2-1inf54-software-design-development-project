package com.pucp.paqrap.modulos.incidencias.controller;

import com.pucp.paqrap.modulos.incidencias.entity.BreakdownType;
import com.pucp.paqrap.modulos.incidencias.service.ConfiguracionAveriaService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.web.bind.annotation.*;
import java.math.BigDecimal;

@RestController
@RequestMapping("/api/incidencias/averias/configuracion/{tipo}")
public class ConfiguracionAveriaController {
    public record Actualizar(@NotNull @Positive @Digits(integer = 10, fraction = 0)
                             @DecimalMax("2147483647") BigDecimal duracionMinutos) { }
    public record Respuesta(int duracionMinutos) { }
    private final ConfiguracionAveriaService service;
    public ConfiguracionAveriaController(ConfiguracionAveriaService service) { this.service = service; }
    @GetMapping
    public Respuesta obtener(@PathVariable BreakdownType tipo) {
        return new Respuesta(service.duracionMinutos(tipo));
    }
    @PutMapping
    public Respuesta actualizar(@PathVariable BreakdownType tipo, @Valid @RequestBody Actualizar request) {
        return new Respuesta(service.actualizar(tipo, request.duracionMinutos().intValueExact()));
    }
}