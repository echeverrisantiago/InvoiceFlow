# Reporte de piloto E7 — test sas

> **Demo:** generado con la organización de prueba `test sas` para validar el formato. No es el piloto real; los datos existentes son anteriores al routing multi-empresa y por eso la tasa automática sale 0%.

- **Organización:** test sas (`cmr9y8xb40001o2mgercz399j`)
- **NIT:** sin configurar
- **Plan:** STARTER / TRIALING
- **Correos conectados:** 1
- **Fecha del reporte:** 2026-11-30T22:52:01.654Z
- **Tipo:** datos reales de la organización; el reporte no modifica nada.

## Métricas de routing

| Métrica | Valor |
|---|---:|
| Facturas registradas (sin descartadas) | 70 |
| Asignadas automáticamente (NIT / regla proveedor) | 0 |
| Asignadas manualmente | 0 |
| Sin asignar | 0 |
| Descartadas (emitidas por una empresa) | 0 |
| Tasa automática | 0% |
| Tiempo promedio de asignación manual | sin datos |
| Tiempo mediano de asignación manual | sin datos |
| Falsos positivos detectados | 0 |

## Facturas por empresa

| Empresa | NIT | Facturas |
|---|---|---:|
| test sas (principal) | - | 70 |

## Bandeja "Sin asignar" (últimas 20)

No hay facturas sin asignar.

## Uso del plan este mes

- Facturas usadas: **0 / 50**
- Restantes: **50**

## Criterios go/no-go

| Criterio | Valor | Estado |
|---|---|---|
| Tasa de asignación automática ≥ 70% | 0% | ❌ |
| Falsos positivos = 0 | 0 | ✅ |
| Tiempo mediano de asignación manual ≤ 30 s | sin datos | ❌ |
| Facturas sin asignar ≤ 20% | 0% | ✅ |
| El contador pagaría por el producto | pendiente de entrevista | ⏳ |

## Lectura rápida

- Si la tasa automática es alta y los falsos positivos son 0, el routing por NIT
  está funcionando para este contador.
- Si hay muchas facturas sin asignar, revisar si los PDFs traen el NIT del
  cliente o si falta crear alguna empresa.
- Si el tiempo manual es alto, revisar la bandeja "Sin asignar" y la opción
  "Recordar proveedor".
- La decisión de precio/plan se toma con la entrevista, no solo con este reporte.
