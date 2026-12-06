package com.pucp.paqrap.modulos.incidencias.persistence;

import com.pucp.paqrap.modulos.incidencias.entity.BreakdownType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/** Duración elegida para futuras averías de este tipo. */
@Entity
@Table(name = "breakdown_type_settings")
public class BreakdownTypeSettingsEntity {
    @Id
    @Column(name = "breakdown_type", length = 20)
    private String type;
    @Column(name = "repair_minutes", nullable = false)
    private int repairMinutes;

    protected BreakdownTypeSettingsEntity() { }
    public BreakdownTypeSettingsEntity(BreakdownType type, int repairMinutes) {
        type.validarDuracion(repairMinutes);
        this.type = type.name();
        this.repairMinutes = repairMinutes;
    }
    public int getRepairMinutes() { return repairMinutes; }
}