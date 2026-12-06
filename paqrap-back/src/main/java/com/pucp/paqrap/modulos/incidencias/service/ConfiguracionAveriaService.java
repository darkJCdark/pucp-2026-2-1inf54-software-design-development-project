package com.pucp.paqrap.modulos.incidencias.service;

import com.pucp.paqrap.modulos.incidencias.entity.BreakdownType;
import com.pucp.paqrap.modulos.incidencias.persistence.BreakdownTypeSettingsEntity;
import com.pucp.paqrap.modulos.incidencias.repository.BreakdownTypeSettingsRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
public class ConfiguracionAveriaService {
    private final BreakdownTypeSettingsRepository repository;
    public ConfiguracionAveriaService(BreakdownTypeSettingsRepository repository) { this.repository = repository; }
    public int duracionMinutos(BreakdownType tipo) {
        return repository.findById(tipo.name()).map(BreakdownTypeSettingsEntity::getRepairMinutes)
                .orElse(Math.toIntExact(tipo.minimumUnavailable().toMinutes()));
    }
    @Transactional
    public int actualizar(BreakdownType tipo, int minutos) {
        return repository.save(new BreakdownTypeSettingsEntity(tipo, minutos)).getRepairMinutes();
    }
}