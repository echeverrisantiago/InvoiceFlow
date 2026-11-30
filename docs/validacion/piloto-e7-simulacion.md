# Simulación técnica del piloto E7

- **Organización temporal:** Piloto E7 simulación 2026-11-30T22-50-36-815Z
- **ID:** cmx3v338l0000o2o4d6x5aaky
- **Fecha:** 2026-11-30T22:51:00.227Z
- **Tipo:** simulación con datos sintéticos; **no reemplaza el piloto real con un contador**.
- **Resultado global:** ✅ OK

## Routing por escenario

| Escenario | Resultado esperado | Resultado real | Estado |
|---|---|---|---|
| S01 Factura de Movistar a la empresa A (NIT cliente coincide) | ASIGNADA a A | ASIGNADA a A | ✅ |
| S02 Factura de Claro a la empresa B (NIT sin dígito de verificación) | ASIGNADA a B | ASIGNADA a B | ✅ |
| S03 Factura de Terpel a la empresa C (NIT con puntos) | ASIGNADA a C | ASIGNADA a C | ✅ |
| S04 Factura de Homecenter a la empresa D | ASIGNADA a D | ASIGNADA a D | ✅ |
| S05 Factura emitida por la empresa A a un cliente externo | DESCARTADA (emitida) | DESCARTADA (emitida) | ✅ |
| S06 Factura emitida por la empresa B a un cliente externo | DESCARTADA (emitida) | DESCARTADA (emitida) | ✅ |
| S07 Factura sin NIT de cliente (debe quedar sin asignar) | SIN ASIGNAR | SIN ASIGNAR | ✅ |
| S08 Factura con NIT de cliente que no está en el despacho | SIN ASIGNAR | SIN ASIGNAR | ✅ |
| S09 Regla "recordar proveedor": Movistar sin NIT de cliente -> empresa C | ASIGNADA a C | ASIGNADA a C | ✅ |
| S10 Factura intercompañía: C le vende a A (cliente manda) | ASIGNADA a A | ASIGNADA a A | ✅ |
| S11 Factura emitida a sí misma por la empresa A | DESCARTADA (emitida) | DESCARTADA (emitida) | ✅ |
| S12 Factura a la empresa D con NIT sin dígito de verificación | ASIGNADA a D | ASIGNADA a D | ✅ |

## Métricas de routing

| Métrica | Esperado | Real | Estado |
|---|---:|---:|---|
| Asignadas por NIT/regla | 7 | 7 | ✅ |
| Asignadas manualmente | 1 | 1 | ✅ |
| Sin asignar | 2 | 2 | ✅ |
| Descartadas (emitidas) | 3 | 3 | ✅ |
| Empresas | 4 | 4 | ✅ |
| Tasa automática | 70% | 70% | ✅ |

## Falsos positivos

✅ Ninguno.

## Tiempo de asignación manual

- Factura manual creada y asignada 8 minutos después (simulado).
- Para el piloto real, el reporte calcula `assignedAt - createdAt` de las asignaciones manuales.

## Siguiente paso

El piloto real requiere 1 contador y 3-5 empresas con facturas reales. Usar
`scripts/pilot-report.mjs` con el ID de la organización del contador para
generar el reporte de métricas.
