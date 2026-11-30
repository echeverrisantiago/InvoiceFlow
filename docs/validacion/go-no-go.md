# Go/no-go del piloto E7 — quién evalúa qué

> **Tú no eres el contador.** Tú eres el fundador: reclutas, observas y decides
> con los datos de la encuesta y la llamada. El contador es quien evalúa si el
> producto le sirve y si pagaría por él.

## 1. Los tres niveles de validación

| Nivel | Quién | Qué se hace | Cantidad |
|---|---|---|---|
| Encuesta | Contadores | Dolor, volumen, herramientas, disposición a pagar | 5–10 |
| Llamada | Contadores | Demo + preguntas + scorecard | 3–5 |
| Piloto | 1 contador | 3–5 empresas reales, facturas reales, reporte | 1 |

La encuesta y las llamadas alimentan la decisión. El piloto demuestra que el
flujo funciona con datos reales.

## 2. Quién llena cada criterio

| Criterio | Lo llena | Cómo se obtiene |
|---|---|---|
| ≥70% de asignación automática | Reporte técnico | `npx tsx scripts/pilot-report.mjs --org=<id>` |
| 0 falsos positivos | Reporte técnico | Mismo reporte |
| ≤30 s para asignar a mano | Contador + cronómetro | En la llamada: asignar una factura sin NIT y medir |
| ≤20% sin asignar | Reporte técnico | Mismo reporte |
| ¿Pagaría? | Contador | Encuesta + llamada |
| NPS ≥ 8 | Contador | Pregunta final de la llamada |

Los cuatro primeros son técnicos/observados. El quinto y el NPS son la voz del
contador. **Tú no los inventas: los recoges.**

## 3. Scorecard de la llamada

Llenar una fila por contador:

| Campo | Valor |
|---|---|
| Nombre del contador | |
| Empresas que maneja | |
| Facturas al mes | |
| Herramienta actual | |
| Pago actual (COP/mes) | |
| Tasa automática observada | % |
| Falsos positivos | |
| Tiempo en asignar a mano | segundos |
| % sin asignar | % |
| ¿Pagaría? | Sí / No / Tal vez |
| Precio que pagaría | COP/mes |
| NPS (0–10) | |
| Top 3 problemas | |
| Decisión | Go / Iterar / No-go |

## 4. Regla de decisión

| Resultado | Decisión | Qué hacer |
|---|---|---|
| 5/5 criterios | **Go** | Publicar planes de despacho y buscar 3 contadores más |
| 3–4/5 | **Iterar** | Arreglar los 3 problemas principales y repetir con el mismo contador |
| ≤2/5 | **No-go** | Replantear el flujo, el segmento o el precio |

Señal adicional del ICP: si **3+ contadores** dicen que pagarían **300k–500k**
por multi-empresa, hay señal fuerte para construir/publicar el plan.

## 5. Checklist para cerrar KAN-89

- [ ] 1 contador aceptó hacer el piloto.
- [ ] El contador tiene 3–5 empresas con NIT.
- [ ] Se procesaron 10–15 facturas reales (correo o carga manual).
- [ ] Se generó el reporte del piloto.
- [ ] Se hizo la llamada de 15 min con el guion.
- [ ] Se llenó el scorecard.
- [ ] Se registró la decisión (Go / Iterar / No-go) en KAN-89.
- [ ] Si es Go: se definió el precio del plan de despacho.
- [ ] Si es Iterar: se crearon las tareas de los 3 problemas principales.

## 6. Materiales

- Encuesta: `docs/validacion/encuesta.md`
- Guion de llamada: `docs/validacion/piloto-e7-entrevista.md`
- Plan del piloto: `docs/piloto-e7.md`
- Reporte técnico: `scripts/pilot-report.mjs`
- Simulación técnica: `docs/validacion/piloto-e7-simulacion.md`
- Tracking de respuestas: `docs/validacion/piloto-e7-scorecard.csv`
