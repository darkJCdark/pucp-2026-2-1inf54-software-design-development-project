import { useEffect, useState } from "react";
import { ChevronDown, Warehouse } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { mensajeDeError } from "@/lib/api-error";
import { almacenesService, type CentralInicial } from "@/services/almacenes.service";

export function CentralConfiguracion({ bloqueada }: { bloqueada: boolean }) {
  const [abierta, setAbierta] = useState(false);
  return (
    <details className="group rounded-xl border border-slate-800 bg-[#151b23]"
      onToggle={(e) => setAbierta(e.currentTarget.open)}>
      <summary className="flex cursor-pointer list-none items-center gap-3 p-4 font-semibold">
        <Warehouse className="size-4 text-sky-400" /> Almacén central
        <ChevronDown className="ml-auto size-4 text-slate-400 transition-transform group-open:rotate-180" />
      </summary>
      {abierta && <UbicacionCentral bloqueada={bloqueada} />}
    </details>
  );
}

function UbicacionCentral({ bloqueada }: { bloqueada: boolean }) {
  const [actual, setActual] = useState<CentralInicial | null>(null);
  const [x, setX] = useState("");
  const [y, setY] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const [mensaje, setMensaje] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let vigente = true;
    void almacenesService.consultarCentral().then((data) => {
      if (vigente) {
        setActual(data); setX(String(data.x)); setY(String(data.y));
      }
    }).catch((e) => {
      if (vigente) setError(mensajeDeError(e, "No se pudo consultar el almacén."));
    });
    return () => { vigente = false; };
  }, [revision]);

  const enRango = (texto: string, max: number) => /^\d+$/.test(texto) && Number(texto) <= max;
  const valido = enRango(x, 70) && enRango(y, 50);
  const editar = !!actual?.editable && !bloqueada;
  async function guardar() {
    if (!actual || !editar || !valido || guardando) return;
    setGuardando(true); setError(""); setMensaje("");
    try {
      const datos = await almacenesService.ubicarCentral(Number(x), Number(y), actual);
      setActual(datos); setX(String(datos.x)); setY(String(datos.y));
      setMensaje("Ubicación inicial guardada.");
    } catch (e) { setError(mensajeDeError(e, "No se pudo actualizar la ubicación.")); }
    finally { setGuardando(false); }
  }
  return <div className="space-y-3 border-t border-slate-800 p-4 text-xs text-slate-300">
    {actual ? <>
      <p>Stock ilimitado. La flota comienza en estas coordenadas.</p>
      {editar ? <>
        <fieldset disabled={guardando} className="flex flex-wrap items-end gap-3">
          <label>Coordenada X (0–70)<Input type="number" min={0} max={70} step={1} value={x}
            className="mt-1 w-28" onChange={e => { setX(e.target.value); setMensaje(""); }} /></label>
          <label>Coordenada Y (0–50)<Input type="number" min={0} max={50} step={1} value={y}
            className="mt-1 w-28" onChange={e => { setY(e.target.value); setMensaje(""); }} /></label>
          <Button type="button" disabled={!valido || (Number(x) === actual.x && Number(y) === actual.y)}
            onClick={() => void guardar()}>{guardando ? "Guardando…" : "Guardar ubicación"}</Button>
        </fieldset>
        <p className="text-slate-400">Puedes cambiar la ubicación antes de la primera ejecución o movimiento.</p>
      </> : <p>Ubicación ({actual.x}, {actual.y}). Se conserva para las ejecuciones registradas.</p>}
    </> : !error && <p role="status">Consultando ubicación…</p>}
    {mensaje && <p role="status" className="text-green-300">{mensaje}</p>}
    {error && <div role="alert" className="text-red-300">{error} <button type="button" className="underline"
      onClick={() => { setError(""); setMensaje(""); setActual(null); setRevision(v => v + 1); }}>Volver a consultar</button></div>}
  </div>;
}
