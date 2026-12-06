/*
 * Cálculos puros de la cámara del mapa de operación.
 *
 * Se usan para centrar el mapa sobre un vehículo seleccionado
 * (clic en el mapa o en la lista) con una animación corta.
 * No dependen de React ni de Konva para poder probarse con vitest.
 */

export interface Vista {
  escala: number;
  x: number;
  y: number;
}

export interface Punto {
  x: number;
  y: number;
}

/** Límites de zoom que ya usa el mapa (rueda y botones). */
export const ESCALA_MINIMA = 0.75;
export const ESCALA_MAXIMA = 3.5;

/** Zoom al que se acerca el mapa al seleccionar un vehículo. */
export const ESCALA_ENFOQUE = 2.5;

/** Duración de la animación de enfoque. */
export const DURACION_ENFOQUE_MS = 350;

/** Ancho mínimo libre para usar el centro del área visible. */
const ANCHO_LIBRE_MINIMO = 200;

export interface Margenes {
  izquierda: number;
  derecha: number;
}

export function limitarEscala(
  escala: number,
): number {
  if (!Number.isFinite(escala)) {
    return 1;
  }

  return Math.min(
    ESCALA_MAXIMA,
    Math.max(ESCALA_MINIMA, escala),
  );
}

/*
 * Ancho que ocupan los paneles flotantes sobre el mapa.
 *
 * El panel izquierdo (botón "Panel") está plegado por defecto y, al abrirse,
 * se dibuja encima del mapa sin moverlo. Solo cuenta como margen cuando
 * está abierto. Su ancho es el menor entre 430 px y el ancho del mapa menos
 * 24 px. Está a 12 px del borde del canvas.
 * Detalle derecho: right-5 + w-[min(370px,30vw)] min-w-[260px].
 */
export const MARGEN_IZQUIERDO_LIBRE = 12;

export function margenesPaneles(
  anchoVentana: number,
  hayDetalleAbierto: boolean,
  hayPanelIzquierdoAbierto: boolean,
  anchoMapa = anchoVentana,
): Margenes {
  const espacioEnfoque = 10;

  return {
    izquierda: hayPanelIzquierdoAbierto
      ? 12 + Math.min(430, Math.max(0, anchoMapa - 24)) + espacioEnfoque
      : MARGEN_IZQUIERDO_LIBRE,

    derecha: hayDetalleAbierto
      ? 20 + espacioEnfoque +
        Math.max(
          260,
          Math.min(370, anchoVentana * 0.3),
        )
      : 0,
  };
}

/*
 * Vista que deja `punto` (coordenadas del mapa antes del zoom,
 * las mismas que usa Konva dentro del Stage) en el centro del
 * área no tapada por los paneles.
 *
 * Nunca aleja: si el usuario ya está más cerca que ESCALA_ENFOQUE,
 * se conserva su zoom.
 */
export function calcularVistaCentrada(
  punto: Punto,
  ancho: number,
  alto: number,
  margenes: Margenes,
  escalaActual: number,
  escalaObjetivo: number = ESCALA_ENFOQUE,
): Vista {
  const escala =
    limitarEscala(
      Math.max(
        escalaActual,
        escalaObjetivo,
      ),
    );

  const libre =
    ancho -
    margenes.izquierda -
    margenes.derecha;

  const centroX =
    libre >= ANCHO_LIBRE_MINIMO
      ? margenes.izquierda + libre / 2
      : ancho / 2;

  const centroY = alto / 2;

  return {
    escala,
    x: centroX - punto.x * escala,
    y: centroY - punto.y * escala,
  };
}

export interface Rectangulo {
  x: number;
  y: number;
  ancho: number;
  alto: number;
}

/** Alto reservado arriba para la barra de estado (2 filas) y las acciones. */
export const MARGEN_SUPERIOR_AJUSTE = 120;

/** Alto reservado abajo (leyenda minimizada). */
export const MARGEN_INFERIOR_AJUSTE = 16;

/*
 * Vista que encuadra `rect` (el mapa en coordenadas del Stage a escala 1)
 * dentro del área libre entre paneles, centrado. Usada por "Ajustar mapa".
 * Respeta los mismos límites de zoom que la rueda y los botones.
 */
export function calcularVistaAjustada(
  rect: Rectangulo,
  ancho: number,
  alto: number,
  margenes: Margenes,
  margenSuperior: number = MARGEN_SUPERIOR_AJUSTE,
  margenInferior: number = MARGEN_INFERIOR_AJUSTE,
): Vista {
  const libreConPaneles =
    ancho -
    margenes.izquierda -
    margenes.derecha;

  const usarMargenes =
    libreConPaneles >= ANCHO_LIBRE_MINIMO;

  const izquierda =
    usarMargenes ? margenes.izquierda : 0;

  const libreAncho =
    usarMargenes ? libreConPaneles : ancho;

  const libreAlto =
    Math.max(
      1,
      alto - margenSuperior - margenInferior,
    );

  const escala =
    limitarEscala(
      Math.min(
        libreAncho / Math.max(1, rect.ancho),
        libreAlto / Math.max(1, rect.alto),
      ),
    );

  const centroX = izquierda + libreAncho / 2;
  const centroY = margenSuperior + libreAlto / 2;

  return {
    escala,
    x: centroX - (rect.x + rect.ancho / 2) * escala,
    y: centroY - (rect.y + rect.alto / 2) * escala,
  };
}

/** Pasa de coordenadas de pantalla del Stage a coordenadas del mapa. */
export function pantallaAMapa(
  pantalla: Punto,
  vista: Vista,
): Punto {
  return {
    x: (pantalla.x - vista.x) / vista.escala,
    y: (pantalla.y - vista.y) / vista.escala,
  };
}

/** Curva ease-out cúbica: arranca rápido y frena al llegar. */
export function suavizar(
  t: number,
): number {
  const acotado =
    Math.min(1, Math.max(0, t));

  return 1 - Math.pow(1 - acotado, 3);
}

/*
 * Vista intermedia de la animación (t entre 0 y 1).
 * Interpola escala y desplazamiento con la curva suavizada.
 */
export function interpolarVista(
  desde: Vista,
  hasta: Vista,
  t: number,
): Vista {
  const k = suavizar(t);

  return {
    escala:
      desde.escala +
      (hasta.escala - desde.escala) * k,
    x: desde.x + (hasta.x - desde.x) * k,
    y: desde.y + (hasta.y - desde.y) * k,
  };
}


/** La rueda informa píxeles, líneas o páginas. Un gesto pequeño debe producir un ajuste pequeño. */
export function factorZoomRueda(delta: number, modo: number, alto: number): number {
  const unidad = modo === 1 ? 16 : modo === 2 ? Math.max(alto, 1) : 1;
  const pixeles = Math.max(-240, Math.min(240, delta * unidad));
  return Number.isFinite(pixeles) ? Math.exp(-pixeles / 650) : 1;
}

/** Conserva bajo el puntero el mismo punto de la cuadrícula. */
export function vistaConZoom(vista: Vista, puntero: Punto, factor: number): Vista {
  if (!Number.isFinite(factor) || factor <= 0) return vista;
  const escala = limitarEscala(vista.escala * factor);
  if (escala === vista.escala) return vista;
  const razon = escala / vista.escala;
  return { escala, x: puntero.x - (puntero.x - vista.x) * razon,
    y: puntero.y - (puntero.y - vista.y) * razon };
}
