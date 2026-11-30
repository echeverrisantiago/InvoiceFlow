# Plan de lanzamiento y backlog para Jira — EntraFactura

> **Objetivo:** llevar EntraFactura de producto técnicamente validado a app en producción con primeros clientes pagos.
> **Horizonte:** 8-12 semanas (según OAuth/CASA y ajustes de producto).
> **Supuestos:** fundador solo, 10-15 h/semana, Scrum con sprints de 1 semana, story points (1 SP ≈ 2-4 h).
> **Alcance:** validación de mercado, pilotos, producto listo para producción, lanzamiento y primeros clientes.

## Cómo usarlo en Jira

1. Crear proyecto Scrum en Jira (company-managed).
2. Crear los 7 epics (E0-E6) o importarlos primero desde el CSV.
3. Importar `docs/plan-lanzamiento-jira.csv`.
4. Si el proyecto es **team-managed**, mapear la columna `Epic Link` al campo `Parent`.
5. Crear sprints de 1 semana y asignar según la secuencia sugerida.
6. Ajustar estimaciones y prioridades con tu realidad.

**Campos usados:** `Issue Type`, `Summary`, `Description`, `Priority`, `Story Points`, `Epic Link`, `Labels`.
Si tu Jira no tiene `Story Points`, usa `Original Estimate` o elimina la columna.

## Board y workflow

`Backlog → Listo → En curso → Bloqueado → En revisión → Hecho`

## Definition of Done general

- **Código:** tests, lint y build pasan; Preview verificado; PR mergeado.
- **Marketing:** URL live, UTM/tracking, CTA funciona, copy revisado.
- **Legal:** revisado por contador/abogado cuando aplique.
- **Ops:** documentado, responsable asignado, alerta/configuración.
- **Piloto:** cliente confirma que funciona con datos reales.

## Reglas de corte

- **Ads:** si no hay 3 llamadas agendadas en 7 días, pausar y cambiar ángulo.
- **Pilotos:** si no usan la app en 2 semanas, reemplazar.
- **Producto:** si no bloquea un piloto o un pago, va al backlog post-MVP.
- **Lanzamiento:** no ads masivos sin 2 testimonios y checkout E2E aprobado.

## Métricas

- **Validación:** respuestas, entrevistas, % dispuesto a pagar.
- **Adquisición:** CPL, llamadas, pilotos, conversión, CAC.
- **Producto:** activación (primera factura), facturas/mes, errores.
- **Ingresos:** MRR, ARPU, churn, LTV.
- **Soporte:** tiempo de respuesta, tickets/cliente.

## Hitos

| Hito | Criterio |
|---|---|
| H1 Validación | 25+ respuestas, 8-10 entrevistas, decisión de segmento/precio/ingesta |
| H2 Pilotos | 3-5 pilotos con facturas reales y feedback semanal |
| H3 Producción | checkout E2E, legal, backups, monitoreo, soporte y precios |
| H4 Lanzamiento | landing, casos, ads, referidos y primeros pagos |
| H5 Tracción | 10-20 clientes pagos y canal repetible |

## Epics

| ID | Epic | Objetivo | Salida |
|---|---|---|---|
| E0 | Fundaciones | Preparar Jira, ICP, pricing, encuesta y ads | Sprint 0 listo |
| E1 | Validación de mercado | Confirmar dolor, segmento, precio e ingesta | Decisión go/no-go |
| E2 | Pilotos con clientes reales | 3-5 clientes usando la app con datos reales | Testimonios y 2 pagos |
| E3 | Producto listo para producción | Cerrar brechas técnicas, legales y operativas | Producción lista |
| E4 | Lanzamiento y oferta | Landing, precios, casos, ads y referidos | Lanzamiento público |
| E5 | Adquisición y crecimiento | Adquirir y retener clientes | 10-20 pagos |
| E6 | Operación y soporte | Operar el SaaS con SLA y KB | SLA y runbooks |

---

## E0 — Fundaciones

**Objetivo:** dejar el sistema de trabajo y la hipótesis comercial listos antes de gastar en ads.
**Salida:** Jira configurado, ICP, pricing, encuesta, landing y campañas listas.

- [ ] **EF-001 · Task · Highest · 3 SP**
  - **Qué:** crear proyecto, workflow, tipos (Epic, Story, Task, Spike, Bug), campos, labels, componentes y board.
  - **Hecho:** proyecto creado; board con columnas; labels/componentes; CSV importado; sprint 0 creado.

- [ ] **EF-002 · Task · Highest · 3 SP**
  - **Qué:** elegir segmento prioritario (contadores/estudios vs PYMEs) y escribir propuesta de valor en 1 frase + 3 mensajes.
  - **Hecho:** documento de 1 página; mensajes para contador, PYME y freelancer; criterios de exclusión.

- [ ] **EF-003 · Task · Highest · 5 SP**
  - **Qué:** diseñar 3 planes + plan contadores, overage, setup fee, anual e IVA.
  - **Hecho:** tabla de precios; qué incluye cada plan; límites; hipótesis de ARPU; decisión de IVA incluido o adicional.

- [ ] **EF-004 · Task · High · 2 SP**
  - **Qué:** definir presupuesto de ads (500k COP tope máximo), CPL máximo, número de entrevistas y criterios go/no-go.
  - **Hecho:** presupuesto; umbral de CPL; 8-10 entrevistas; 3-5 pilotos; criterios escritos.

- [ ] **EF-005 · Task · High · 5 SP**
  - **Qué:** landing simple con propuesta de valor, encuesta embebida y CTA a Calendly/WhatsApp; UTM y analytics.
  - **Hecho:** URL live; encuesta funciona; Calendly/WhatsApp; eventos UTM; móvil OK.

- [ ] **EF-006 · Task · High · 3 SP**
  - **Qué:** 6-8 preguntas cerradas + 2 abiertas; captura opcional de contacto; sin prometer mes gratis.
  - **Hecho:** formulario en Tally/Google Forms; lógica condicional; pregunta de segmento; contacto opcional.

- [ ] **EF-007 · Task · High · 5 SP**
  - **Qué:** 2 copies para LinkedIn (contadores) y 2 para Meta (PYMEs); imágenes simples; presupuesto.
  - **Hecho:** 4 anuncios listos; segmentación definida; campañas configuradas; presupuesto cap.

- [ ] **EF-008 · Task · Highest · 2 SP**
  - **Qué:** publicar campañas en LinkedIn/Meta y verificar tracking.
  - **Hecho:** campañas activas; UTM; presupuesto diario; dashboard de campañas.

---

## E1 — Validación de mercado

**Objetivo:** confirmar dolor, segmento, disposición de pago y preferencia de ingesta.
**Salida:** 25+ respuestas, 8-10 entrevistas y decisión go/no-go.

- [ ] **EF-101 · Task · High · 3 SP**
  - **Qué:** revisar CPL, CTR y respuestas; pausar anuncios malos; ajustar segmentación.
  - **Hecho:** reporte diario/semanal; CPL por canal; decisiones registradas.

- [ ] **EF-102 · Task · High · 3 SP**
  - **Qué:** filtrar respuestas por segmento/volumen; contactar a los mejores; agendar 8-10 entrevistas.
  - **Hecho:** 8-10 entrevistas agendadas; lista de contactos; no-shows gestionados.

- [ ] **EF-103 · Task · Highest · 5 SP**
  - **Qué:** 15 min, sin pitch; preguntar proceso, dolor, volumen, pagos actuales y preferencia de ingesta.
  - **Hecho:** 8-10 entrevistas; notas por entrevista; citas textuales.

- [ ] **EF-104 · Task · Highest · 3 SP**
  - **Qué:** agrupar dolores, volumen, disposición de pago, preferencia de ingesta y necesidad multi-empresa.
  - **Hecho:** documento con hallazgos; segmentos; quotes; recomendación.

- [ ] **EF-105 · Spike · Highest · 8 SP**
  - **Qué:** comparar costo/tiempo/UX de OAuth (CASA, verificación, límite 100 usuarios, tokens 7 días) vs reenvío a dirección dedicada.
  - **Hecho:** memo con opciones, costos, riesgos y recomendación; decisión.

- [ ] **EF-106 · Task · Highest · 2 SP**
  - **Qué:** con datos, decidir segmento, precio y estrategia de ingesta; actualizar backlog.
  - **Hecho:** decisión documentada; pricing actualizado; épica de producto ajustada.

- [ ] **EF-107 · Task · High · 3 SP**
  - **Qué:** ajustar planes, mensajes y página de precios según datos.
  - **Hecho:** pricing final; copy; límites; FAQ.

---

## E2 — Pilotos con clientes reales

**Objetivo:** que 3-5 clientes usen la app con facturas reales y dar feedback.
**Salida:** pilotos activos, bugs críticos corregidos, 2 testimonios y 2 pagos.

- [ ] **EF-201 · Task · High · 3 SP**
  - **Qué:** definir criterios (facturas reales, feedback, testimonio) y acuerdo simple (alcance, precio, duración).
  - **Hecho:** plantilla de acuerdo; criterios; precio de piloto; condiciones.

- [ ] **EF-202 · Task · Highest · 3 SP**
  - **Qué:** elegir 3-5 de las entrevistas y confirmar compromiso.
  - **Hecho:** 3-5 pilotos confirmados; fechas; contactos.

- [ ] **EF-203 · Task · Highest · 5 SP**
  - **Qué:** crear org, NIT, conectar correo/forwarding, usuarios; primera factura procesada.
  - **Hecho:** cada piloto con org y correo; primera factura procesada; checklist completado.

- [ ] **EF-204 · Task · High · 2 SP**
  - **Qué:** canal WhatsApp/Slack, horario y SLA de respuesta.
  - **Hecho:** canal creado; SLA; plantillas de respuesta.

- [ ] **EF-205 · Task · High · 5 SP**
  - **Qué:** medir facturas procesadas, errores, tiempo de procesamiento y uso semanal.
  - **Hecho:** consultas/dashboard; reporte semanal.

- [ ] **EF-206 · Task · High · 3 SP**
  - **Qué:** formulario corto + llamada de 15 min cada semana.
  - **Hecho:** 3 rondas; feedback categorizado; prioridades.

- [ ] **EF-207 · Task · Highest · 8 SP**
  - **Qué:** resolver P0/P1 que impiden usar la app con datos reales.
  - **Hecho:** no P0/P1 abiertos; tests; deploy.

- [ ] **EF-208 · Task · High · 5 SP**
  - **Qué:** probar XML DIAN, ZIP+PDF, PDF escaneado, emitidas por la empresa, duplicados, adjuntos grandes y `.eml`.
  - **Hecho:** matriz con resultados; bugs identificados; documentación.

- [ ] **EF-209 · Task · High · 3 SP**
  - **Qué:** entrevistar a pilotos satisfechos; escribir 2 testimonios y 1 caso.
  - **Hecho:** 2 testimonios; 1 caso de estudio; permiso de uso.

- [ ] **EF-210 · Task · Highest · 3 SP**
  - **Qué:** ofrecer plan pago a pilotos; resolver objeciones.
  - **Hecho:** ≥2 pilotos pagando; feedback de precio.

---

## E3 — Producto listo para producción

**Objetivo:** cerrar brechas técnicas, legales y operativas antes del lanzamiento.
**Salida:** checkout E2E, legal, backups, monitoreo, soporte y precios funcionando.

- [ ] **EF-301 · Task · Highest · 3 SP**
  - **Qué:** token de prueba solo en Preview; real solo en Production; verificar webhook.
  - **Hecho:** envs configuradas; prueba en Preview; cobro real controlado.

- [ ] **EF-302 · Story · Highest · 8 SP**
  - **Qué:** dirección dedicada por org, inbound parse, adjuntos y seguridad (si se decide reenvío).
  - **Hecho:** reenvío funciona; docs; prueba con piloto.

- [ ] **EF-303 · Task · High · 8 SP**
  - **Qué:** publicar consent screen, verificación y CASA (si se decide OAuth).
  - **Hecho:** app publicada; verificación aprobada; tokens estables.

- [ ] **EF-304 · Task · Medium · 3 SP**
  - **Qué:** soportar o rechazar `.eml`/`message/rfc822` con error claro.
  - **Hecho:** comportamiento definido; test; mensaje al usuario.

- [ ] **EF-305 · Task · High · 3 SP**
  - **Qué:** campo NIT obligatorio/opcional, validación y uso en filtro.
  - **Hecho:** UI; validación; migración; tests.

- [ ] **EF-306 · Spike · High · 5 SP**
  - **Qué:** revisar aislamiento multi-tenant y evaluar RLS; plan.
  - **Hecho:** informe de riesgos; decisión; tareas.

- [ ] **EF-307 · Task · Highest · 3 SP**
  - **Qué:** verificar backups de Supabase y probar restauración.
  - **Hecho:** restore exitoso; documento.

- [ ] **EF-308 · Task · Highest · 3 SP**
  - **Qué:** Sentry, uptime, errores y colas; alertas a email/Slack.
  - **Hecho:** alertas configuradas; prueba.

- [ ] **EF-309 · Task · High · 3 SP**
  - **Qué:** revisar endpoints críticos, límites y respuesta 429.
  - **Hecho:** pruebas; documentación.

- [ ] **EF-310 · Task · High · 5 SP**
  - **Qué:** reintentos, PAST_DUE, cancelación y acceso.
  - **Hecho:** E2E; emails; tests.

- [ ] **EF-311 · Task · Highest · 5 SP**
  - **Qué:** página de precios, planes, IVA, CTA y checkout MP.
  - **Hecho:** live; móvil; pago de prueba; analytics.

- [ ] **EF-312 · Task · Highest · 5 SP**
  - **Qué:** alta, cobro, webhook, cancelación y reembolso.
  - **Hecho:** test report; casos; logs.

- [ ] **EF-313 · Task · High · 3 SP**
  - **Qué:** SPF/DKIM/DMARC, dominio SendGrid y rebotes.
  - **Hecho:** verificado; prueba de entrega.

- [ ] **EF-314 · Task · High · 3 SP**
  - **Qué:** términos, privacidad, tratamiento de datos y cookies; revisión.
  - **Hecho:** publicado; hash; revisión.

- [ ] **EF-315 · Task · Highest · 5 SP**
  - **Qué:** proveedor para emitir facturas electrónicas a clientes; proceso mensual.
  - **Hecho:** proveedor; primera factura; proceso.

- [ ] **EF-316 · Task · Highest · 2 SP**
  - **Qué:** confirmar IVA, retenciones y régimen; ajustar precios.
  - **Hecho:** concepto de contador; precios ajustados.

- [ ] **EF-317 · Task · High · 3 SP**
  - **Qué:** proceso mensual de pagos, comisiones y reembolsos de MP.
  - **Hecho:** plantilla; responsable; frecuencia.

- [ ] **EF-318 · Task · High · 3 SP**
  - **Qué:** guías de conexión, NIT, facturas y errores.
  - **Hecho:** 5 artículos; videos opcionales.

- [ ] **EF-319 · Task · Medium · 3 SP**
  - **Qué:** prueba básica de concurrencia y tiempos.
  - **Hecho:** resultados; cuello de botella; plan.

- [ ] **EF-320 · Task · High · 5 SP**
  - **Qué:** tokens, logs, PII, secrets y dependencias.
  - **Hecho:** checklist; fixes; documentación.

- [ ] **EF-321 · Task · High · 3 SP**
  - **Qué:** eventos de activación, facturas y suscripción.
  - **Hecho:** eventos; dashboard.

- [ ] **EF-322 · Task · Medium · 2 SP**
  - **Qué:** qué hacer si cae email, webhook, Supabase o MP.
  - **Hecho:** documento; contactos; pruebas.

- [ ] **EF-323 · Task · Medium · 2 SP**
  - **Qué:** decidir org `cmuuid0a`, retención de logs Vercel, cron, dominio y SSL.
  - **Hecho:** decisiones; verificación.

---

## E4 — Lanzamiento y oferta

**Objetivo:** salir al mercado con oferta clara, casos y canales de adquisición.
**Salida:** landing, precios, casos, ads, referidos y primeros pagos.

- [ ] **EF-401 · Task · Highest · 8 SP**
  - **Qué:** propuesta, planes, casos, FAQ y CTA.
  - **Hecho:** live; móvil; SEO; analytics.

- [ ] **EF-402 · Task · Medium · 2 SP**
  - **Qué:** metadata, sitemap, robots y schema.
  - **Hecho:** audit; indexación.

- [ ] **EF-403 · Task · High · 5 SP**
  - **Qué:** reglas, tracking, landing y recompensas.
  - **Hecho:** live; código; términos.

- [ ] **EF-404 · Task · High · 5 SP**
  - **Qué:** 2-3 estudios contables; comisión/descuento; acuerdo.
  - **Hecho:** firmados; materiales.

- [ ] **EF-405 · Task · Medium · 5 SP**
  - **Qué:** 3-5 guías sobre facturas DIAN, vencimientos y organización.
  - **Hecho:** publicadas; enlazadas.

- [ ] **EF-406 · Task · High · 5 SP**
  - **Qué:** LinkedIn/Meta/Google; presupuesto y creativos.
  - **Hecho:** live; CPL; ajuste.

- [ ] **EF-407 · Task · High · 3 SP**
  - **Qué:** bienvenida, conexión, primera factura y upgrade.
  - **Hecho:** 3-5 emails; automatización.

- [ ] **EF-408 · Task · High · 2 SP**
  - **Qué:** WhatsApp/email, horario, SLA y macros.
  - **Hecho:** live; documentado.

- [ ] **EF-409 · Task · High · 3 SP**
  - **Qué:** MRR, churn, activación, CAC y tickets.
  - **Hecho:** dashboard; revisión semanal.

- [ ] **EF-410 · Task · Highest · 8 SP**
  - **Qué:** ejecutar adquisición y conversión hasta los primeros 10-20 clientes.
  - **Hecho:** meta; aprendizaje; canal repetible.

---

## E5 — Adquisición y crecimiento

**Objetivo:** convertir el lanzamiento en un canal repetible.
**Salida:** CAC estable, referidos y contenido funcionando.

- [ ] **EF-501 · Task · High · 5 SP**
  - **Qué:** iterar copies, audiencias, landing y pricing.
  - **Hecho:** CAC menor; conversión mayor.

- [ ] **EF-502 · Task · High · 3 SP**
  - **Qué:** medir recompensas, abuso y costo del programa de referidos.
  - **Hecho:** % referidos; costo.

- [ ] **EF-503 · Task · Medium · 3 SP**
  - **Qué:** 1 caso de estudio por trimestre.
  - **Hecho:** publicado.

- [ ] **EF-504 · Task · Medium · 5 SP**
  - **Qué:** nuevas ciudades/segmentos y alianzas.
  - **Hecho:** plan; pruebas.

- [ ] **EF-505 · Task · High · 2 SP**
  - **Qué:** revisión semanal/mensual y decisiones.
  - **Hecho:** cadencia; actas.

---

## E6 — Operación y soporte

**Objetivo:** operar el SaaS sin que el soporte se coma el margen.
**Salida:** KB, onboarding, runbook y revisión legal.

- [ ] **EF-601 · Task · High · 3 SP**
  - **Qué:** base de conocimiento, macros y escalamiento.
  - **Hecho:** KB; macros; SLA.

- [ ] **EF-602 · Task · High · 3 SP**
  - **Qué:** checklist, video, email y seguimiento.
  - **Hecho:** checklist; video; tasa de activación.

- [ ] **EF-603 · Task · Medium · 2 SP**
  - **Qué:** incidentes, comunicación y postmortem.
  - **Hecho:** documento.

- [ ] **EF-604 · Task · Medium · 2 SP**
  - **Qué:** revisión legal/tributaria trimestral.
  - **Hecho:** calendario; responsable.

- [ ] **EF-605 · Task · High · 5 SP**
  - **Qué:** roadmap basado en datos y releases.
  - **Hecho:** roadmap; releases.

---

## Secuencia sugerida (sprints de 1 semana)

| Sprint | Foco | Entregable |
|---|---|---|
| S0 | Fundaciones | Jira, ICP, pricing, encuesta y ads listos |
| S1 | Validación | Campañas live y 8-10 entrevistas agendadas |
| S2 | Validación + decisión | Entrevistas, hallazgos, spike OAuth y decisión |
| S3 | Pilotos + producto | 3-5 pilotos onboardeados; E3 iniciado |
| S4 | Pilotos + producto | Feedback, bugs críticos y MP separado |
| S5 | Pilotos + producto | Testimonios, checkout, legal y backups |
| S6 | Lanzamiento | Landing, precios, casos y ads |
| S7 | Lanzamiento | Lanzamiento público y primeros pagos |
| S8 | Crecimiento | 10-20 clientes y optimización |

> Si eliges OAuth con CASA, suma 2-6 semanas al camino crítico. Si eliges reenvío, el camino se acorta.

## Dependencias críticas

- `EF-107` (decisión de segmento/precio/ingesta) bloquea `E2`, `EF-311` y `EF-401`.
- `EF-301` (MP test/real) bloquea `EF-312` y el lanzamiento.
- `EF-314` y `EF-315` (legal y facturación electrónica) bloquean el cobro real.
- `EF-307` y `EF-308` (backups y monitoreo) bloquean producción.
- `EF-209` (testimonios) bloquea ads masivos.

## Riesgos y decisiones abiertas

- **OAuth vs reenvío:** CASA, límite de 100 usuarios y tokens de 7 días vs simplicidad de reenvío.
- **Segmento:** contadores multi-empresa vs PYMEs sueltas.
- **Precio:** IVA incluido o adicional; plan contadores; overage.
- **RLS:** no habilitado; aislamiento solo a nivel de aplicación.
- **Facturación electrónica:** necesitas emitir facturas a tus propios clientes.
- **Token MP:** real solo en Production; prueba en Preview.
- **Org `cmuuid0a`:** ACTIVE sin cobro real; decidir estado.
- **Logs Vercel:** plan Hobby retiene ~30 min; evaluar Pro o logging externo.
