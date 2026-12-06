import { useEffect, useId, useMemo, useState } from "react";
import { ConfirmDialog } from "@/components/feedback/ConfirmDialog";
import { camposDeLinea, lineaDeCampos, reemplazarLinea, type CamposBloqueo } from "./editarBloqueos";
import { periodoDesdeArchivoBloqueos } from "./periodos";

interface Props {
  archivo: File;
  onGuardar: (archivo: File) => void;
  onCerrar: () => void;
}

const campo = "mt-1 block w-full rounded-md border border-slate-700 bg-slate-900 px-2.5 py-2 text-sm text-slate-100";
const camposVacios: CamposBloqueo = { inicio: "", fin: "", nodos: "" };

export function EditorBloqueos({ archivo, onGuardar, onCerrar }: Props) {
  const periodo = periodoDesdeArchivoBloqueos(archivo.name)!;
  const [texto, setTexto] = useState<string | null>(null);
  const [indice, setIndice] = useState(0);
  const [campos, setCampos] = useState(camposVacios);
  const [error, setError] = useState("");
  const ayudaNodos = useId();

  useEffect(() => {
    let activo = true;
    archivo.text().then((contenido) => {
      if (!activo) return;
      const lineas = contenido.split(/\r\n|\n|\r/);
      const primera = lineas.findIndex((linea) => linea.trim());
      setTexto(contenido);
      setIndice(primera);
      if (primera >= 0) setCampos(camposDeLinea(lineas[primera], periodo));
      else setError("El archivo está vacío. Selecciona un archivo mensual con al menos un bloqueo.");
    }).catch(() => { if (activo) setError("No se pudo leer el archivo seleccionado."); });
    return () => { activo = false; };
  }, [archivo, periodo]);

  const lineas = useMemo(() => texto?.split(/\r\n|\n|\r/) ?? [], [texto]);
  const opciones = useMemo(() => lineas.map((linea, i) => linea.trim() ? (
    <option key={i} value={i}>Fila {i + 1} · {linea.trim()}</option>
  ) : null), [lineas]);
  const original = camposDeLinea(lineas[indice] ?? "", periodo);
  const modificado = campos.inicio !== original.inicio || campos.fin !== original.fin || campos.nodos !== original.nodos;
  function cambiar(cambio: Partial<CamposBloqueo>) {
    setCampos((previo) => ({ ...previo, ...cambio }));
    setError("");
  }

  function guardar() {
    if (texto === null || indice < 0) return;
    try {
      const linea = lineaDeCampos(campos, periodo);
      onGuardar(new File([reemplazarLinea(texto, indice, linea)], archivo.name, { type: archivo.type || "text/plain" }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Revisa el bloqueo.");
    }
  }

  return (
    <ConfirmDialog abierto titulo="Editar un bloqueo" descripcion={archivo.name}
      textoConfirmar="Aplicar a la selección" onConfirmar={guardar} onCancelar={onCerrar}>
      {texto !== null && indice >= 0 ? <div className="space-y-3 text-xs text-slate-300">
        <label className="block">Bloqueo del archivo
          <select value={indice} disabled={modificado} className={campo} onChange={(e) => {
            const fila = Number(e.target.value);
            setIndice(fila);
            setCampos(camposDeLinea(lineas[fila], periodo));
            setError("");
          }}>{opciones}</select>
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label>Inicio en Lima<input type="datetime-local" value={campos.inicio} className={campo}
            onChange={(e) => cambiar({ inicio: e.target.value })} /></label>
          <label>Fin en Lima<input type="datetime-local" value={campos.fin} className={campo}
            onChange={(e) => cambiar({ fin: e.target.value })} /></label>
        </div>
        <label className="block">Nodos del tramo, de origen a destino
          <input value={campos.nodos} className={campo} aria-describedby={ayudaNodos}
            onChange={(e) => cambiar({ nodos: e.target.value })} />
        </label>
        <p id={ayudaNodos}>Escribe los pares X,Y en orden. Por ejemplo, 10,10 10,15 13,15.</p>
        <p>Al iniciar se reemplaza el archivo mensual. Las ejecuciones que usan ese mismo mes consultarán los bloqueos actualizados.</p>
      </div> : !error && <p role="status" className="text-sm text-slate-300">Leyendo los bloqueos…</p>}
      {error && <p role="alert" className="mt-3 text-sm text-red-300">{error}</p>}
    </ConfirmDialog>
  );
}
