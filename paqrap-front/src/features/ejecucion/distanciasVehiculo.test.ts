import { describe, expect, it } from "vitest";
import type { ParadaResponseDto, RutaResponseDto, TramoRutaResponseDto } from "@/api/planificacion.dto";
import { calcularDistancias } from "./distanciasVehiculo";
import { compararUnidades, cumpleBusqueda, cumpleRango } from "./consultaFlota";

const t = (min: number) => new Date(Date.UTC(2026, 9, 31, 23, 50) + min * 60000).toISOString();
const ms = (min: number) => Date.parse(t(min));
function parada(orden: number, x: number, llega: number, fin: number, almacen: string | null): ParadaResponseDto {
  return { orden, x, y: 0, llegada: t(llega), fin: t(fin), tipo: almacen ? "ALMACEN" : "ENTREGA",
    almacenId: almacen, pedidoId: almacen ? null : "P1", paquetes: 1, cargaAntes: 1, cargaDespues: 0 };
}
function calle(ordenParada: number, desdeX: number, hastaX: number, sale: number, llega: number): TramoRutaResponseDto {
  return { ordenParada, desdeX, hastaX, desdeY: 0, hastaY: 0, salida: t(sale), llegada: t(llega) };
}
const ruta: RutaResponseDto = {
  id: "R1", vehiculoId: "TA01", tipoVehiculo: "CAR", salida: t(0), llegadaFinal: t(35),
  distanciaKm: 4, costo: 1, almacenInicialId: "CENTRAL",
  paradas: [{ ...parada(1,2,12,20,null), inicioRefrigerio:t(16) }, parada(2,3,21,25,"ESTE"), parada(3,4,35,35,null)],
  tramos: [calle(1,0,1,0,2), calle(1,1,2,10,12), calle(2,2,3,20,21), calle(3,3,4,25,35)],
};

describe("distancias de flota al reloj de la ejecución", () => {
  it("respeta la espera entre calles y la llegada física antes del servicio y refrigerio", () => {
    expect(calcularDistancias(ruta, ms(1))).toMatchObject({ kmAlDestino:1.5, kmDesdeOrigen:0.5, enParada:false });
    expect(calcularDistancias(ruta, ms(8))).toMatchObject({ kmAlDestino:1, kmDesdeOrigen:1, minutosAlDestino:4 });
    for (const min of [12,16,19]) expect(calcularDistancias(ruta,ms(min))).toMatchObject({
      kmAlDestino:0, kmDesdeOrigen:2, enParada:true, llegada:ms(12), salidaDestino:ms(20), destino:"P1",
    });
  });
  it("separa los kilómetros de la ruta y los últimos km desde el almacén de salida", () => {
    expect(calcularDistancias(ruta,ms(23))).toMatchObject({ origen:"CENTRAL", kmDesdeOrigen:3, destino:"ESTE", enParada:true });
    expect(calcularDistancias(ruta,ms(30))).toMatchObject({ origen:"ESTE", kmDesdeOrigen:0.5,
      kmRecorridos:3.5, kmRestantes:0.5, minutosDesdeOrigen:5, enParada:false });
    expect(calcularDistancias(ruta,ms(-1))).toBeNull();
    expect(calcularDistancias(ruta,ms(35))).toBeNull();
  });
  it("hereda el último almacén si una ruta se reanuda en la calle y descarta una base de otro plan", () => {
    const desdeCalle = { ...ruta, almacenInicialId: null };
    const base = { rutaId:"R1", salidaRuta:t(0), almacenId:"NORTE", salidaAlmacen:t(-20), kmPrevios:7 };
    expect(calcularDistancias(desdeCalle, ms(8), [], base)).toMatchObject({
      kmDesdeOrigen:8, minutosDesdeOrigen:28, kmRecorridos:1, origen:"NORTE",
    });
    expect(calcularDistancias(desdeCalle, ms(8), [], { ...base,salidaRuta:t(-10) })?.kmDesdeOrigen).toBeNull();
    expect(calcularDistancias(desdeCalle,ms(8), [{ id:"CENTRAL", x:0, y:0 }])?.origen).toBe("CENTRAL");
  });
  it("no publica distancia cero ficticia al perder la geometría y distingue planes antiguos estimados", () => {
    expect(calcularDistancias({...ruta, tramos:[]},ms(1))).toBeNull();
    const paradas = ruta.paradas.map((p,i) => ({...p, camino:[{x:i ? ruta.paradas[i-1].x : 0, y:0}, {x:p.x,y:p.y}]}));
    expect(calcularDistancias({...ruta, paradas, tramos:null}, ms(6))).toMatchObject({ estimada:true, kmDesdeOrigen:1 });
  });
});

describe("consulta de unidades", () => {
  it.each([[0,"0",true],[9.999,"0",true],[10,"0",false],[10,"10",true],[20,"20",true],
    [40,"40",true],[199.999,"40",true],[200,"40",false],[undefined,"0",false],[undefined,"",true]] as const)(
    "aplica el intervalo semiabierto de %s km para %s", (km, rango, esperado) => expect(cumpleRango(km,rango)).toBe(esperado));
  it("combina la búsqueda inclusiva con el filtro; ordena ambos sentidos, ignora faltantes al final", () => {
    const temprano = calcularDistancias(ruta, ms(1)), tarde = calcularDistancias(ruta,ms(30));
    expect(cumpleBusqueda(temprano,"kmAlDestino","1.5","1.5")).toBe(true);
    expect(cumpleBusqueda(temprano,"kmDesdeOrigen","1.5","")).toBe(false);
    expect(cumpleBusqueda(tarde,"minutosDesdeOrigen","4","6")).toBe(true);
    const a = { vehiculo:{id:"TA01"}, distancias:temprano, ocupacion:30, salida:ms(0) };
    const b = { vehiculo:{id:"TM03"}, distancias:tarde, ocupacion:30, salida:ms(0) };
    expect(compararUnidades(a,b,"kmAlDestino",true)).toBeGreaterThan(0);
    expect(compararUnidades(a,b,"kmAlDestino",false)).toBeLessThan(0);
    expect(compararUnidades(a,b,"kmRecorridos",true)).toBeLessThan(0);
    expect(compararUnidades(a,b,"kmRecorridos",false)).toBeGreaterThan(0);
    expect(compararUnidades(a,b,"llegada",true)).toBeLessThan(0);
    const quieta = { ...b, vehiculo:{ id:"TM03", kmRecorridos:8 }, distancias:null };
    const enMarcha = { ...a, vehiculo:{ id:"TA01", kmRecorridos:2 } };
    expect(compararUnidades(quieta,enMarcha,"odometro",false)).toBeLessThan(0);
    expect(compararUnidades(quieta,enMarcha,"odometro",true)).toBeGreaterThan(0);
    expect(compararUnidades(a,{...b,distancias:null},"kmRecorridos",false)).toBeLessThan(0);
  });
});
