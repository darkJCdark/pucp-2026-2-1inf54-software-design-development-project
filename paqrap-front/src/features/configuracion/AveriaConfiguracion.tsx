import { useEffect, useState } from "react";
import type { TipoAveriaBackend } from "@/api/incidencias.dto";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useEjecucionesActivas } from "@/context/EjecucionesActivasContext";
import { mensajeDeError } from "@/lib/api-error";
import { incidenciasService } from "@/services/incidencias.service";
import { duracionMenorValida } from "./duracionAveria";

const reglas = {
  MINOR: { nombre: "Menor · tipo 1", minimo: 1, maximo: 2147483647, referencia: 120,
    detalle: "La unidad espera en su posición y conserva la carga." },
  INTERMEDIATE: { nombre: "Intermedia · tipo 2", minimo: 240, maximo: 960, referencia: 240,
    detalle: "Regresa al central a las 4 h. La reparación termina al cumplir el plazo o al final del siguiente turno, lo que ocurra primero." },
  MAJOR: { nombre: "Mayor · tipo 3", minimo: 2880, maximo: 2147483647, referencia: 2880,
    detalle: "Regresa al central a las 4 h. Al cumplir el plazo, se reincorpora al primer turno de las 15:00 disponible en Lima." },
} as const;

export function AveriaConfiguracion({ bloqueada = false }: { bloqueada?: boolean }) {
  const [tipo, setTipo] = useState<TipoAveriaBackend>("MINOR");
  return <Card className="border-slate-800 bg-[#151b23] p-4">
    <h2 className="font-semibold">Configuración de averías</h2>
    <label className="mt-3 block text-sm" htmlFor="tipo-averia-config">Tipo de avería</label>
    <select id="tipo-averia-config" value={tipo} onChange={e => setTipo(e.target.value as TipoAveriaBackend)}
      className="mt-1 rounded-md border border-slate-700 bg-[#202833] px-3 py-2 text-sm">
      {Object.entries(reglas).map(([valor, regla]) => <option value={valor} key={valor}>{regla.nombre}</option>)}
    </select>
    <Duracion key={tipo} tipo={tipo} bloqueada={bloqueada} />
  </Card>;
}

function Duracion({ tipo, bloqueada }: { tipo: TipoAveriaBackend; bloqueada: boolean }) {
  const regla = reglas[tipo];
  const { actualizar } = useEjecucionesActivas();
  const [valor, setValor] = useState("");
  const [cargado, setCargado] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [mensaje, setMensaje] = useState("");
  const [error, setError] = useState("");
  const minutos = Number(valor);
  const valido = duracionMenorValida(minutos) && minutos >= regla.minimo && minutos <= regla.maximo;
  useEffect(() => {
    let activo = true;
    void incidenciasService.obtenerConfiguracion(tipo)
      .then(datos => { if (activo) { setValor(String(datos.duracionMinutos)); setCargado(true); } })
      .catch(e => { if (activo) setError(mensajeDeError(e, "No se pudo consultar la duración.")); });
    return () => { activo = false; };
  }, [tipo]);

  async function guardar() {
    if (bloqueada || guardando || !cargado || !valido) return;
    setGuardando(true);
    setMensaje("");
    setError("");
    try {
      const activas = await actualizar();
      if (activas.length > 0) throw new Error("Hay una ejecución activa. Espera a que termine para cambiar la configuración.");
      const datos = await incidenciasService.actualizarConfiguracion(tipo, minutos);
      setValor(String(datos.duracionMinutos));
      setMensaje("Duración guardada para las nuevas averías de este tipo.");
    } catch (e) {
      setError(mensajeDeError(e, "No se pudo guardar la duración."));
    } finally {
      setGuardando(false);
    }
  }

  return <div className="space-y-2">
    <p className="text-xs leading-5 text-slate-400">{regla.detalle} Valor inicial del caso: {regla.referencia} min.</p>
    <label className="block text-sm" htmlFor="duracion-averia-config">Duración de reparación (minutos)</label>
    <Input id="duracion-averia-config" type="number" min={regla.minimo} max={regla.maximo} step={1}
      disabled={bloqueada || !cargado || guardando} value={valor} aria-invalid={cargado && !valido}
      onChange={e => { setValor(e.target.value); setMensaje(""); setError(""); }} />
    {cargado && !valido && <p className="text-xs text-amber-300">Ingresa un número entero entre {regla.minimo} y {regla.maximo}.</p>}
    <Button type="button" disabled={bloqueada || !cargado || guardando || !valido} onClick={() => void guardar()}>
      {guardando ? "Guardando…" : "Guardar duración"}
    </Button>
    {bloqueada && <p className="text-xs text-slate-400">Podrás cambiar la duración cuando finalicen las ejecuciones activas.</p>}
    {mensaje && <p role="status" className="text-xs text-green-300">{mensaje}</p>}
    {error && <p role="alert" className="text-xs text-red-300">{error}</p>}
  </div>;
}
