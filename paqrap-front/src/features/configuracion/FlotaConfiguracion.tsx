import { Bike, Car, Gauge, Minus, Plus } from "lucide-react";

import type { TipoVehiculoBackend } from "@/api/flota.dto";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useConfiguracion } from "@/context/ConfiguracionContext";

import { CampoConfiguracion } from "./CampoConfiguracion";

interface FlotaConfiguracionProps {
  bloqueada: boolean;
  capacidades: Partial<Record<TipoVehiculoBackend, number>>;
  cambios: Partial<Record<TipoVehiculoBackend, string>>;
  onCapacidad: (tipo: TipoVehiculoBackend, valor: string) => void;
}

export function FlotaConfiguracion({ bloqueada, capacidades, cambios, onCapacidad }: FlotaConfiguracionProps) {
  const { configuracion, actualizarConfiguracion } = useConfiguracion();

  return (
    <Card className="border-slate-800 bg-[#151b23] p-4">
      <div className="mb-5">
        <h2 className="font-semibold">Flota de transporte</h2>
        <p className="mt-1 text-xs leading-5 text-slate-500">
          {bloqueada ? "Valores vigentes, compartidos con la ejecución activa. Se conservan al iniciar en paralelo." : "Define cuántas unidades hay, cuántos paquetes transporta cada una y a qué velocidad viajan. Estos valores se comparten entre la operación diaria y las simulaciones."}
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-3">
        <ColumnaFlota
          icon={<Car className="size-4" />}
          titulo="Autos"
          capacidad={cambios.CAR ?? capacidades.CAR ?? ""}
          onCapacidad={valor => onCapacidad("CAR", valor)}
          cantidad={configuracion.autosCantidad}
          velocidad={configuracion.autosVelocidad}
          onCantidad={(cantidad) => actualizarConfiguracion({ autosCantidad: cantidad })}
          onVelocidad={(velocidad) => actualizarConfiguracion({ autosVelocidad: velocidad })}
        />

        <ColumnaFlota
          icon={<Gauge className="size-4" />}
          titulo="Motos"
          capacidad={cambios.MOTORCYCLE ?? capacidades.MOTORCYCLE ?? ""}
          onCapacidad={valor => onCapacidad("MOTORCYCLE", valor)}
          cantidad={configuracion.motosCantidad}
          velocidad={configuracion.motosVelocidad}
          onCantidad={(cantidad) => actualizarConfiguracion({ motosCantidad: cantidad })}
          onVelocidad={(velocidad) => actualizarConfiguracion({ motosVelocidad: velocidad })}
        />

        <ColumnaFlota
          icon={<Bike className="size-4" />}
          titulo="Bicicletas"
          capacidad={cambios.BICYCLE ?? capacidades.BICYCLE ?? ""}
          onCapacidad={valor => onCapacidad("BICYCLE", valor)}
          cantidad={configuracion.bicicletasCantidad}
          velocidad={configuracion.bicicletasVelocidad}
          onCantidad={(cantidad) =>
            actualizarConfiguracion({ bicicletasCantidad: cantidad })
          }
          onVelocidad={(velocidad) =>
            actualizarConfiguracion({ bicicletasVelocidad: velocidad })
          }
        />
      </div>
    </Card>
  );
}

interface ColumnaFlotaProps {
  icon: React.ReactNode;
  titulo: string;
  cantidad: number;
  velocidad: number;
  capacidad: number | string;
  onCapacidad: (valor: string) => void;
  onCantidad: (cantidad: number) => void;
  onVelocidad: (velocidad: number) => void;
}

function ColumnaFlota({
  icon,
  titulo,
  cantidad,
  velocidad,
  capacidad,
  onCapacidad,
  onCantidad,
  onVelocidad,
}: ColumnaFlotaProps) {
  function cambiarCantidad(delta: number) {
    onCantidad(Math.min(99, Math.max(1, cantidad + delta)));
  }

  return (
    <div>
      <div className="mb-4 flex items-center gap-2 border-b border-slate-700 pb-2 text-xs font-semibold uppercase text-orange-500">
        {icon}
        {titulo}
      </div>

      <CampoConfiguracion label="Cantidad de unidades">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => cambiarCantidad(-1)}
            className="flex size-10 items-center justify-center rounded-md border border-slate-700 text-slate-300 hover:bg-slate-800"
            aria-label={`Reducir ${titulo}`}
          >
            <Minus className="size-4" />
          </button>

          <Input
            type="number"
            min="1"
            max="99"
            aria-label={`Cantidad de ${titulo.toLowerCase()}`}
            value={cantidad}
            onChange={(event) =>
              onCantidad(Math.min(99, Math.max(1, Number(event.target.value) || 1)))
            }
            className="text-center"
          />

          <button
            type="button"
            onClick={() => cambiarCantidad(1)}
            className="flex size-10 items-center justify-center rounded-md border border-slate-700 text-slate-300 hover:bg-slate-800"
            aria-label={`Aumentar ${titulo}`}
          >
            <Plus className="size-4" />
          </button>
        </div>
      </CampoConfiguracion>

      <div className="mt-4">
        <CampoConfiguracion label="Capacidad por unidad (paquetes)">
          <Input type="number" min={1} max={65535} step={1} value={capacidad}
            aria-label={`Capacidad de ${titulo.toLowerCase()} en paquetes`}
            onChange={event => onCapacidad(event.target.value)} />
        </CampoConfiguracion>
      </div>
      <div className="mt-4">
        <CampoConfiguracion label="Velocidad promedio (km/h)">
          <Input
            type="number"
            min="0.1"
            step="0.1"
            aria-label={`Velocidad de ${titulo.toLowerCase()}`}
            value={velocidad}
            onChange={(event) => onVelocidad(Number(event.target.value))}
          />
        </CampoConfiguracion>
      </div>
    </div>
  );
}
