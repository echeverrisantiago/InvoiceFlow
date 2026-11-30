# E7 multi-empresa — estado en Jira

**Proyecto:** KAN — https://entrafactura.atlassian.net/browse/KAN-79

| Issue | Tipo | Tarea | Estado |
|---|---|---|---|
| KAN-79 | Epic | E7 - Multi-empresa (contadores) | En curso |
| KAN-80 | Tarea | E7-01 Modelo Company y campos de Invoice | Finalizado |
| KAN-81 | Tarea | E7-02 Routing por NIT en ingesta | Finalizado |
| KAN-82 | Tarea | E7-03 CRUD de empresas | Finalizado |
| KAN-83 | Historia | E7-04 Selector de empresa en sidebar | Finalizado |
| KAN-84 | Tarea | E7-05 Bandeja Sin asignar y asignación manual | Finalizado |
| KAN-85 | Tarea | E7-06 Filtros por empresa en dashboard y facturas | Finalizado |
| KAN-86 | Tarea | E7-07 Límites de plan y upgrade | Finalizado |
| KAN-87 | Tarea | E7-08 Migración y backfill de Company | Finalizado |
| KAN-88 | Tarea | E7-09 Tests de routing, límites y selector | Finalizado |
| KAN-89 | Tarea | E7-10 Piloto con contador y 3-5 empresas | En curso |

## Evidencia de cierre (KAN-80 a KAN-88)

- `tsc` sin errores.
- 117 tests pasando (16 archivos).
- `lint` solo con warnings preexistentes.
- `build` de Next.js OK.
- Migraciones aplicadas y backfill verificado: 4 organizaciones, 4 empresas principales, 163 facturas existentes asignadas.
- Simulación técnica: 12 escenarios, 70% automático, 0 falsos positivos (`docs/validacion/piloto-e7-simulacion.md`).

## Pendiente (KAN-89)

- Ejecutar el piloto con 1 contador real y 3-5 empresas.
- Generar el reporte con `npx tsx scripts/pilot-report.mjs --org=<id>`.
- Registrar go/no-go y decidir publicación de planes DESPACHO.
