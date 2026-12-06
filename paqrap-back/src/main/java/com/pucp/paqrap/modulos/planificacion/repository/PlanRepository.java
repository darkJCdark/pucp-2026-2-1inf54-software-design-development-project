package com.pucp.paqrap.modulos.planificacion.repository;

import java.util.Optional;
import com.pucp.paqrap.modulos.planificacion.persistence.PlanEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface PlanRepository extends JpaRepository<PlanEntity, Long> {

    Optional<PlanEntity> findFirstByExecutionExecutionIdOrderByPlanIdDesc(long executionId);

    List<PlanEntity> findByExecutionExecutionIdOrderByPlanIdAsc(long executionId);
}
