import { describe, expect, it } from "vitest";
import { camposDeLinea, lineaDeCampos, reemplazarLinea } from "./editarBloqueos";

const periodo = "2028-02";
const original = "01d00h00m-29d23h59m:10,15,10,20,20,20";
const campos = camposDeLinea(original, periodo);

describe("edición de bloqueos del archivo mensual", () => {
  it("conserva la hora de Lima, el año bisiesto y el orden de los nodos", () => {
    expect(campos).toEqual({ inicio: "2028-02-01T00:00", fin: "2028-02-29T23:59", nodos: "10,15  10,20  20,20" });
    expect(lineaDeCampos(campos, periodo)).toBe(original);
  });
  it("puede cambiar origen, destino y horas sin alterar otra fila Windows", () => {
    const nuevo = lineaDeCampos({ ...campos, inicio: "2028-02-03T09:30", nodos: " 2, 3; 4, 3 " }, periodo);
    const texto = ["", original, "", original, ""].join("\r\n");
    expect(reemplazarLinea(texto, 3, nuevo)).toBe(["", original, "", "03d09h30m-29d23h59m:2,3,4,3", ""].join("\r\n"));
  });
  it.each(["10,12", "0,0 0,0", "2,2 3,3", "70,0 71,0", "0,51 0,50", "2,x"])(
    "rechaza un tramo no válido: %s", (nodos) => expect(() => lineaDeCampos({ ...campos, nodos }, periodo)).toThrow(),
  );
  it.each(["2028-03-01T08:30", "2028-02-30T08:30", "2028-02-01T00:00", ""])(
    "rechaza intervalos inválidos: %s", (fin) => expect(() => lineaDeCampos({ ...campos, fin }, periodo)).toThrow(),
  );
});
