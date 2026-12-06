import { Popover } from "@base-ui/react/popover";

interface AyudaFiltroProps {
  etiqueta: string;
  children: string;
}

export function AyudaFiltro({ etiqueta, children }: AyudaFiltroProps) {
  return (
    <Popover.Root>
      <Popover.Trigger type="button" openOnHover delay={160} closeDelay={100}
        aria-label={`Ayuda: ${etiqueta}`}
        className="inline-flex size-6 shrink-0 cursor-help items-center justify-center rounded-full text-sky-300 hover:bg-sky-400/10 focus-visible:outline-2 focus-visible:outline-sky-400">
        <span aria-hidden="true" className="flex size-4 items-center justify-center rounded-full border border-current text-[11px] font-bold leading-none">!</span>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="top" sideOffset={4} collisionPadding={8} className="z-[100]">
          <Popover.Popup aria-label={`Ayuda: ${etiqueta}`}
            className="w-max max-w-[min(17rem,calc(100vw-1rem))] rounded-lg border border-slate-600 bg-slate-900 px-3 py-2 text-xs leading-relaxed text-slate-100 shadow-lg">
            <Popover.Description>{children}</Popover.Description>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
