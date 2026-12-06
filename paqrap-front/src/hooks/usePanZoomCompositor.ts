import {
  useCallback,
  useEffect,
  useRef,
} from "react";

import {
  flushSync,
} from "react-dom";

import type Konva from "konva";

import {
  interpolarVista,
  vistaConZoom,
} from "@/features/ejecucion/vistaMapa";

export interface VistaCompositor {
  escala: number;
  x: number;
  y: number;
}

interface PanActivo {
  clientX: number;
  clientY: number;

  base:
    VistaCompositor;
}

interface Props {
  vista:
    VistaCompositor;

  onConfirmar:
    (
      vista:
        VistaCompositor,
    ) => void;
}

export function usePanZoomCompositor({
  vista,
  onConfirmar,
}: Props) {
  const stageRef =
    useRef<
      Konva.Stage | null
    >(null);

  const vistaConfirmadaRef =
    useRef(
      vista,
    );

  const vistaPreviewRef =
    useRef(
      vista,
    );

  const previewActivoRef =
    useRef(
      false,
    );

  const panRef =
    useRef<
      PanActivo | null
    >(null);

  const objetivoZoomRef = useRef<VistaCompositor | null>(null);

  /*
   * Animación de enfoque (centrar en un vehículo).
   * Guarda el id de requestAnimationFrame para poder cancelarla
   * si el usuario arrastra o usa la rueda mientras se mueve.
   */
  const animacionRef =
    useRef<
      number | null
    >(null);

  const cancelarAnimacion =
    useCallback(
      () => {
        objetivoZoomRef.current = null;
        if (
          animacionRef.current !==
          null
        ) {
          window.cancelAnimationFrame(
            animacionRef.current,
          );

          animacionRef.current =
            null;
        }
      },
      [],
    );

  useEffect(
    () =>
      cancelarAnimacion,
    [
      cancelarAnimacion,
    ],
  );

  useEffect(() => {
    if (
      previewActivoRef.current
    ) {
      return;
    }

    vistaConfirmadaRef.current =
      vista;

    vistaPreviewRef.current =
      vista;
  }, [
    vista,
  ]);

  const aplicarPreview =
    useCallback(
      (
        siguiente:
          VistaCompositor,
      ) => {
        const stage =
          stageRef.current;

        if (!stage) {
          return;
        }

        const base =
          vistaConfirmadaRef.current;

        const ratio =
          siguiente.escala /
          base.escala;

        /*
         * Transformación necesaria para pasar
         * de la vista actualmente dibujada por
         * Konva a la vista visual deseada.
         */
        const translateX =
          siguiente.x -
          ratio *
            base.x;

        const translateY =
          siguiente.y -
          ratio *
            base.y;

        const contenedor =
          stage.container();

        contenedor.style.transformOrigin =
          "0 0";

        contenedor.style.willChange =
          "transform";

        contenedor.style.transform =
          `translate3d(${translateX}px, ${translateY}px, 0) scale(${ratio})`;

        vistaPreviewRef.current =
          siguiente;

        previewActivoRef.current =
          true;
      },
      [],
    );

  const confirmarPreview =
    useCallback(
      () => {
        if (
          !previewActivoRef.current
        ) {
          return;
        }

        const siguiente =
          vistaPreviewRef.current;

        const stage =
          stageRef.current;

        /*
         * Actualizamos Konva una sola vez.
         */
        vistaConfirmadaRef.current =
          siguiente;

        flushSync(() => {
          onConfirmar(
            siguiente,
          );
        });

        if (stage) {
          const contenedor =
            stage.container();

          /*
           * Ahora que Konva ya tiene la nueva
           * transformación real, eliminamos la
           * transformación CSS temporal.
           */
          contenedor.style.transform =
            "";

          contenedor.style.willChange =
            "";
        }

        previewActivoRef.current =
          false;
      },
      [
        onConfirmar,
      ],
    );

  const iniciarPan =
    useCallback(
      (
        clientX:
          number,

        clientY:
          number,
      ) => {
        cancelarAnimacion();

        /*
         * Si había un zoom temporal pendiente,
         * lo consolidamos primero.
         */
        confirmarPreview();

        panRef.current = {
          clientX,
          clientY,

          base:
            vistaConfirmadaRef.current,
        };
      },
      [
        cancelarAnimacion,
        confirmarPreview,
      ],
    );

  useEffect(() => {
    function mover(
      event:
        MouseEvent,
    ) {
      const pan =
        panRef.current;

      if (!pan) {
        return;
      }

      const deltaX =
        event.clientX -
        pan.clientX;

      const deltaY =
        event.clientY -
        pan.clientY;

      aplicarPreview({
        ...pan.base,

        x:
          pan.base.x +
          deltaX,

        y:
          pan.base.y +
          deltaY,
      });
    }

    function terminar() {
      if (
        !panRef.current
      ) {
        return;
      }

      panRef.current =
        null;

      confirmarPreview();
    }

    window.addEventListener(
      "mousemove",
      mover,
    );

    window.addEventListener(
      "mouseup",
      terminar,
    );

    return () => {
      window.removeEventListener(
        "mousemove",
        mover,
      );

      window.removeEventListener(
        "mouseup",
        terminar,
      );
    };
  }, [
    aplicarPreview,
    confirmarPreview,
  ]);

  /*
   * Lleva la cámara a `destino` en `duracionMs` usando la misma
   * vista previa CSS que el zoom con rueda: no se redibuja Konva
   * en cada cuadro, solo una vez al final (confirmarPreview).
   */
  const animarHacia =
    useCallback(
      (
        destino:
          VistaCompositor,

        duracionMs:
          number,
      ) => {
        cancelarAnimacion();

        const desde = previewActivoRef.current ? vistaPreviewRef.current : vistaConfirmadaRef.current;

        if (
          !stageRef.current ||
          duracionMs <= 0
        ) {
          confirmarPreview();
          vistaConfirmadaRef.current =
            destino;

          vistaPreviewRef.current =
            destino;

          onConfirmar(
            destino,
          );

          return;
        }

        const inicio =
          performance.now();

        const paso = (
          ahora: number,
        ) => {
          const t =
            Math.min(
              1,
              (ahora - inicio) /
                duracionMs,
            );

          aplicarPreview(
            interpolarVista(
              desde,
              destino,
              t,
            ),
          );

          if (t < 1) {
            animacionRef.current =
              window.requestAnimationFrame(
                paso,
              );

            return;
          }

          animacionRef.current = null;
          objetivoZoomRef.current = null;
          confirmarPreview();
        };

        animacionRef.current =
          window.requestAnimationFrame(
            paso,
          );
      },
      [
        aplicarPreview,
        cancelarAnimacion,
        confirmarPreview,
        onConfirmar,
      ],
    );

  // Acumula gestos rápidos sobre su objetivo; Konva confirma una sola vista al final.
  const aplicarZoom = useCallback((x: number, y: number, factor: number) => {
    if (factor === 1) return;
    const base = objetivoZoomRef.current ??
      (previewActivoRef.current ? vistaPreviewRef.current : vistaConfirmadaRef.current);
    const destino = vistaConZoom(base, { x, y }, factor);
    if (destino === base) return;
    animarHacia(destino, 100);
    objetivoZoomRef.current = destino;
  }, [animarHacia]);

  return {
    stageRef,
    iniciarPan,
    aplicarZoom,
    animarHacia,
  };
}