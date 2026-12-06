package com.pucp.paqrap.modulos.flota.service;

import com.pucp.paqrap.modulos.flota.dto.MantenimientoRequest;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.LinkedHashMap;
import java.util.Map;

/** Conserva la línea de la primera aparición para indicar el dato que se debe corregir. */
public record ArchivoMantenimientos(Map<MantenimientoRequest, Integer> filas, int repetidas) {
    public static ArchivoMantenimientos leer(InputStream archivo) throws IOException {
        Map<MantenimientoRequest, Integer> filas = new LinkedHashMap<>();
        int repetidas = 0;
        try (var reader = new BufferedReader(new InputStreamReader(archivo, StandardCharsets.UTF_8.newDecoder()))) {
            String cabecera = reader.readLine();
            if (cabecera == null) throw new IllegalArgumentException("El archivo está vacío.");
            String separador = cabecera.contains(";") ? ";" : ",";
            String[] columnas = cabecera.replaceFirst("^\uFEFF", "").split(separador, -1);
            if (columnas.length != 2 || !campo(columnas[0]).equalsIgnoreCase("vehiculoId")
                    || !campo(columnas[1]).equalsIgnoreCase("fecha")) {
                throw new IllegalArgumentException("La primera fila debe ser vehiculoId,fecha.");
            }
            int numero = 1;
            String linea;
            while ((linea = reader.readLine()) != null) {
                numero++;
                if (linea.isBlank()) continue;
                String[] valores = linea.split(separador, -1);
                if (valores.length != 2 || campo(valores[0]).isEmpty()) {
                    throw new IllegalArgumentException("Línea " + numero + ": se esperan vehículo y fecha.");
                }
                String textoFecha = campo(valores[1]);
                LocalDate fecha;
                try {
                    fecha = LocalDate.parse(textoFecha);
                    if (fecha.getYear() < 1000 || fecha.getYear() > 9999) throw new DateTimeParseException("año", textoFecha, 0);
                } catch (DateTimeParseException e) {
                    throw new IllegalArgumentException("Línea " + numero + ": fecha inválida. Usa AAAA-MM-DD.");
                }
                var fila = new MantenimientoRequest(campo(valores[0]), fecha);
                if (filas.putIfAbsent(fila, numero) != null) repetidas++;
            }
        } catch (CharacterCodingException e) {
            throw new IllegalArgumentException("Guarda el CSV con codificación UTF-8.");
        }
        if (filas.isEmpty()) throw new IllegalArgumentException("El archivo no contiene mantenimientos.");
        return new ArchivoMantenimientos(filas, repetidas);
    }

    private static String campo(String valor) {
        String texto = valor.strip();
        return texto.length() >= 2 && texto.startsWith("\"") && texto.endsWith("\"")
                ? texto.substring(1, texto.length() - 1).strip() : texto;
    }
}
