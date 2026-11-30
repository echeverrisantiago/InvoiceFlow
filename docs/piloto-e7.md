# Piloto E7 — multi-empresa para contadores

> **Jira:** KAN-89 (E7-10). **Estado:** instrumentación y simulación técnica listas; falta el piloto con un contador real.

## Objetivo

Validar con **1 contador real y 3–5 empresas** que el enrutamiento por NIT
reduce el trabajo manual y que el contador pagaría por el producto.

## Hipótesis

| # | Hipótesis | Criterio de éxito |
|---|---|---|
| H1 | La mayoría de facturas se asignan solas por NIT | ≥ 70% automáticas |
| H2 | El routing no asigna facturas a la empresa equivocada | 0 falsos positivos |
| H3 | Asignar a mano es rápido cuando falla el NIT | mediana ≤ 30 s |
| H4 | Pocas facturas quedan sin asignar | ≤ 20% sin asignar |
| H5 | El contador pagaría por el producto | “Sí” o NPS ≥ 8 |

## Perfil del participante

- Contador independiente o despacho pequeño.
- Maneja entre 3 y 5 empresas cliente.
- Recibe facturas por correo (Gmail/Outlook) o las sube manualmente.
- Puede dedicar 30 min de setup y 15 min de entrevista.
- Autoriza usar facturas reales (o versiones anonimizadas).

## Antes de empezar

- [ ] Consentimiento para usar facturas reales o anonimizadas.
- [ ] Un solo correo del despacho conectado (no un correo por empresa).
- [ ] NIT de cada empresa, con dígito de verificación.
- [ ] Crear las 3–5 empresas en `/dashboard/companies`.
- [ ] Configurar el NIT de la empresa principal en `/dashboard/settings`.
- [ ] Verificar que el selector del sidebar diga “Todas las empresas”.

## Guion de prueba (30–45 min)

1. **Crear empresas (5 min).** Nombre + NIT exacto de cada una.
2. **Cargar facturas (10 min).** Dos por empresa, mezclando:
   - XML DIAN con el NIT del cliente.
   - PDF con el NIT del cliente visible.
   - PDF sin NIT del cliente (debe quedar en “Sin asignar”).
   - Factura emitida por una empresa del despacho (debe descartarse).
3. **Bandeja “Sin asignar” (5 min).** Asignar una factura y marcar
   “Recordar este proveedor”; subir otra del mismo proveedor y verificar que se
   asigne sola.
4. **Selector y filtros (5 min).** Cambiar entre “Todas” y cada empresa;
   revisar dashboard, listado y exportación.
5. **Entrevista (15 min).** Ver `docs/validacion/piloto-e7-entrevista.md`.

## Matriz de validación

| Escenario | Resultado esperado | OK |
|---|---|---|
| Factura de proveedor externo al NIT de la empresa A | Asignada a A | ☐ |
| Factura con NIT sin dígito de verificación | Asignada a la empresa correcta | ☐ |
| Factura intercompañía: B le vende a A | Asignada a A (cliente) | ☐ |
| Factura emitida por A a un cliente externo | Descartada (no es cuenta por pagar) | ☐ |
| Factura emitida por A a A | Descartada | ☐ |
| PDF sin NIT del cliente | Sin asignar | ☐ |
| NIT de cliente que no existe en el despacho | Sin asignar | ☐ |
| Asignación manual + “Recordar proveedor” | Próxima factura del proveedor se asigna sola | ☐ |
| Selector “Todas” | Suma las facturas de todas las empresas | ☐ |
| Exportar Excel con una empresa activa | Solo exporta esa empresa | ☐ |

## Herramientas de prueba

- `scripts/generate-demo-invoices.mjs`: genera 2 PDF por empresa y los envía por
  SendGrid al correo conectado (`--send` + `SEND_DEMO=1`).
- `scripts/demo-random-companies.mjs`: crea 3 empresas aleatorias y reasigna
  facturas existentes; guarda un backup JSON antes de tocar nada.
- `scripts/rollback-demo-assignments.mjs`: restaura la asignación original desde
  el backup y elimina las empresas demo que queden sin facturas.
- `scripts/pilot-simulate.mjs`: simulación técnica con organización temporal.
- `scripts/pilot-report.mjs`: reporte de métricas de una organización real.

## Métricas

El reporte se genera con:

```bash
npx tsx scripts/pilot-report.mjs --org=<organizationId>
```

Genera `docs/validacion/piloto-e7-report.md` con:

- Tasa de asignación automática.
- Asignaciones manuales y tiempo mediano (`assignedAt - createdAt`).
- Facturas sin asignar y descartadas.
- Falsos positivos: asignaciones automáticas cuyo `customerNit` no coincide con
  la empresa asignada.
- Facturas por empresa y uso del plan.

La simulación técnica de referencia está en
`docs/validacion/piloto-e7-simulacion.md` (12 escenarios, 70% automático,
0 falsos positivos).

## Criterios go/no-go

| Criterio | Éxito | Resultado del piloto |
|---|---|---|
| Tasa automática | ≥ 70% | |
| Falsos positivos | 0 | |
| Tiempo mediano manual | ≤ 30 s | |
| Sin asignar | ≤ 20% | |
| Disposición a pagar | Sí / NPS ≥ 8 | |

- **5/5:** publicar planes de despacho y buscar 3 contadores más.
- **3–4/5:** corregir los 3 roces principales y repetir con el mismo contador.
- **≤ 2/5:** replantear el flujo (por ejemplo, reglas proveedor → empresa más
  agresivas o carga asistida).

## Después del piloto

1. Actualizar KAN-89 con el reporte y la decisión.
2. Priorizar los 3 problemas de UX más costosos.
3. Decidir precio/plan (fundador vs. lista).
4. Pedir testimonio y referido si el resultado es positivo.
5. No publicar los planes DESPACHO hasta tener el go/no-go.

## Privacidad

- Usar facturas reales solo con autorización escrita.
- El reporte solo muestra conteos y NITs; no sube archivos a terceros.
- Si el contador lo pide, borrar las empresas/facturas de prueba al terminar.
