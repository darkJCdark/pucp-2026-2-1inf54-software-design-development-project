package com.pucp.paqrap.modulos.almacenes.repository;

import com.pucp.paqrap.modulos.almacenes.persistence.WarehouseEntity;
import com.pucp.paqrap.modulos.almacenes.persistence.WarehouseKind;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Optional;

public interface WarehouseRepository extends JpaRepository<WarehouseEntity, String> {

    Optional<WarehouseEntity> findFirstByWarehouseKindOrderByWarehouseIdAsc(WarehouseKind kind);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<WarehouseEntity> findFirstForUpdateByWarehouseKindOrderByWarehouseIdAsc(WarehouseKind kind);

    @Query(value = """
            select case when exists (select 1 from scenario_executions)
                or exists (select 1 from plans)
                or exists (select 1 from breakdown_events)
                or exists (select 1 from inventory_movements)
                or exists (select 1 from order_status_history where warehouse_id is not null)
                then 1 else 0 end
            """, nativeQuery = true)
    int hayHistorialOperativo();

    /** Protege la inserción de la primera ejecución durante el traslado inicial en InnoDB. */
    @Query(value = "select execution_id from scenario_executions order by execution_id limit 1 for update", nativeQuery = true)
    Optional<Long> primeraEjecucionParaActualizar();

    boolean existsByXAndYAndWarehouseIdNot(int x, int y, String id);

    /** Serializa las mutaciones del kardex de un mismo almacén. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select w from WarehouseEntity w where w.warehouseId = :id")
    Optional<WarehouseEntity> findByIdForUpdate(@Param("id") String id);
}
