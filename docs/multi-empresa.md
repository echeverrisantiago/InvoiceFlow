# Multi-empresa para contadores — propuesta

> **Problema:** un contador maneja varias empresas, pero hoy cada cuenta de correo está atada a una sola organización y el dashboard siempre entra a la primera membresía (`lib/with-tenant.ts:81`). Un correo por empresa no es viable.

## La idea clave: enrutar por NIT, no por correo

En una factura de proveedor, la empresa que la recibe es el **`AccountingCustomerParty`** del XML DIAN. Ese es el dato que identifica a qué empresa pertenece la factura:

- `supplierNit` → quién emite (proveedor).
- `customerNit` → quién recibe (la empresa del contador).

El correo es del **despacho/contador**, no de cada empresa. Un solo inbox puede recibir facturas de 50 empresas; el NIT del cliente decide a cuál asignarlas.

### Ejemplo

Correo conectado: `echeverrisantiago2018@gmail.com` (despacho del contador).

| Factura | `supplierNit` | `customerNit` | Resultado |
|---|---|---|---|
| Movistar → Prueba S.A.S | Movistar | **Prueba S.A.S** | Asignar a Prueba S.A.S |
| Claro → Otra S.A.S | Claro | **Otra S.A.S** | Asignar a Otra S.A.S |
| Prueba S.A.S → un cliente | **Prueba S.A.S** | Cliente | Es una factura **emitida**, no una cuenta por pagar: descartar o mover a “Emitidas” |
| Factura sin NIT legible | — | — | “Sin asignar” |

La lógica ya existe para una sola empresa en `isInvoiceIssuedByOrganization` (`lib/electronic-invoice.ts:135`). Solo hay que generalizarla a una lista de empresas.

## Modelo recomendado para el MVP: “Company” dentro de la organización del contador

No hace falta construir un `Workspace` completo todavía. La organización del contador es el espacio de trabajo, y dentro de ella se crean las empresas cliente:

```prisma
model Company {
  id             String   @id @default(cuid())
  organizationId String   // la organización del contador/despacho
  name           String
  nit            String?
  isDefault      Boolean  @default(false) // empresa principal del despacho
  createdAt      DateTime @default(now())
  updatedAt      DateTime @updatedAt

  organization Organization @relation(fields: [organizationId], references: [id], onDelete: Cascade)
  invoices     Invoice[]
  supplierRules SupplierCompanyRule[]

  @@unique([organizationId, nit])
  @@index([organizationId])
  @@index([organizationId, isDefault])
  @@map("companies")
}

model SupplierCompanyRule {
  id             String   @id @default(cuid())
  organizationId String
  supplierNit    String
  companyId      String
  createdAt      DateTime @default(now())
  updatedAt      DateTime @updatedAt

  organization Organization @relation(fields: [organizationId], references: [id], onDelete: Cascade)
  company      Company      @relation(fields: [companyId], references: [id], onDelete: Cascade)

  @@unique([organizationId, supplierNit])
  @@map("supplier_company_rules")
}
```

Cambios en `Invoice`:

```prisma
model Invoice {
  // ...
  companyId     String?   // null = sin asignar
  company       Company?  @relation(fields: [companyId], references: [id], onDelete: SetNull)

  customerNit   String?
  customerName  String?
  routingStatus RoutingStatus @default(UNASSIGNED) // ASSIGNED | UNASSIGNED | DISCARDED
  routingSource RoutingSource @default(NONE)       // NIT | MANUAL | NONE
  assignedAt    DateTime?
  assignedById  String?

  @@index([companyId])
  @@index([customerNit])
  @@index([organizationId, routingStatus])
}
```

`EmailAccount` sigue perteneciendo a la organización del contador. `Subscription` sigue siendo una por organización; el plan incluye un máximo de empresas.

### Por qué este modelo y no un Workspace

- **Cambio pequeño:** no toca `getTenantContext`, ni el login, ni el modelo de suscripción.
- **Valida el core:** un correo, muchas empresas, asignación por NIT.
- **Billing simple:** una suscripción para el despacho; límite de empresas según plan.
- **Migración fácil:** cada organización existente puede tener una `Company` por defecto con su propio NIT.
- **Limitación:** los clientes finales no tienen acceso propio todavía; el contador ve todo. Se resuelve en fase 2/3.

## Flujo

1. El contador se registra como despacho y conecta su correo.
2. Crea sus empresas cliente (nombre + NIT).
3. Llega un correo; se extrae el XML/PDF.
4. Se leen `customerNit` y `supplierNit`.
5. Si `supplierNit` coincide con una empresa → factura emitida; descartar de cuentas por pagar o mover a “Emitidas”.
6. Si `customerNit` coincide con una empresa → asignar `companyId`.
7. Si no coincide o falta → `companyId = null`, `routingStatus = UNASSIGNED`; aparece en “Sin asignar”.
8. El contador asigna manualmente; el sistema aprende la regla proveedor → empresa.
9. El dashboard filtra por empresa y muestra el consolidado.

## Cambios técnicos

### Extracción y routing

- `lib/email-processing.ts`:
  - Recibe la lista de empresas del despacho: `{ id, nit }[]` y las reglas
    proveedor → empresa.
  - `resolveCompanyForInvoice(data, companies, supplierRules)`:
    1. Si `customerNit` coincide con una empresa → `ASSIGNED`.
    2. Si `supplierNit` coincide con una empresa y `customerNit` no → `DISCARDED` (emitida).
    3. Si hay una regla “recordar proveedor” → `ASSIGNED`.
    4. Si no → `UNASSIGNED`.
  - Guarda `customerNit`, `customerName`, `companyId`, `routingStatus` y
    `routingSource`.
- `lib/invoice-extraction.ts`:
  - Mismo routing para reintentos.
  - Para uploads manuales, el usuario elige la empresa; si no elige, se intenta
    asignar por NIT.
- `lib/ia.ts` ahora pide y devuelve `customerNit`/`customerName` también para
  PDFs; en XML DIAN se leen del `AccountingCustomerParty`.

### UI

- `/dashboard/companies`: crear/editar empresas (nombre + NIT).
- Filtro de empresa en facturas y dashboard.
- Bandeja **“Sin asignar”** con:
  - Proveedor, NIT cliente, fecha, total.
  - Botón “Asignar a empresa”.
  - Opción “Recordar: este proveedor siempre es de esta empresa”.
- Dashboard consolidado: total por pagar, vencidas, próximas, por empresa.

### Planes y límites (confirmado 2026-11-30)

| Plan | Precio/mes actual | Empresas | Facturas/mes | Correos | Público |
|---|---:|---:|---:|---:|---|
| STARTER | 69.900 | 1 | 50 | 1 | Sí |
| PRO | 119.000 | 3 | 200 | 2 | Sí |
| BUSINESS | 265.000 | 10 | 800 | 5 | Sí |
| DESPACHO | 499.900 (propuesto) | 30 | 2.500 | 10 | No |
| DESPACHO PRO | 899.900 (propuesto) | 100 | 8.000 | 20 | No |

- **Empresa extra:** 20.000/mes.
- **Factura extra:** 900.
- **Anual:** 2 meses gratis.
- **Límite de facturas:** total del plan, no por empresa. Más simple de cobrar y de entender.
- **Primeros contadores:** precio fundador manual (ej. 299.900 hasta 10 empresas) para validar; no construir billing completo todavía.
- **Aplicación:** bloquear la creación de la empresa N+1 con un mensaje de upgrade; no borrar datos existentes.
- Los planes DESPACHO/DESPACHO PRO ya existen en el código con sus límites, pero
  están marcados `public: false`: no aparecen en el checkout hasta validar el
  piloto. Los precios propuestos no se han publicado.

### Selector de empresa (confirmado 2026-11-30)

- En el sidebar: nombre del despacho + dropdown de empresas.
- Opciones: **Todas las empresas** + cada empresa + “Crear empresa”.
- La empresa activa se guarda en una cookie (`active_company_id`), validada contra la organización.
- Con “Todas”: dashboard consolidado, facturas de todas, bandeja “Sin asignar”.
- Con una empresa: dashboard, facturas y métricas filtradas.
- `EmailAccount` sigue a nivel de organización; el selector filtra facturas, no correos.
- Para usuarios de una sola empresa, el selector se oculta o muestra solo su empresa.
- No es un cambio de organización/membresía: es un filtro de contexto dentro del despacho.

## Edge cases

- **Sin NIT:** “Sin asignar”. No inventar empresa.
- **NIT desconocido:** “Sin asignar” + sugerencia “Crear empresa con este NIT”.
- **Factura emitida por una empresa del despacho:** descartar de cuentas por pagar; opcional vista “Emitidas”.
- **Customer y supplier con el mismo NIT:** descartar/flag.
- **Duplicados:** el unique actual `[emailAccountId, messageId, attachmentFilename]` no cubre el mismo archivo en dos correos. Agregar `cufe`/`cude` y deduplicar por organización/empresa.
- **NIT con dígito de verificación:** `nitsMatch` ya tolera.
- **PDF sin NIT legible:** IA; si falla, “Sin asignar”.
- **Un proveedor factura a varias empresas:** la regla proveedor → empresa no sirve; el NIT manda. La regla es solo fallback.
- **Factura del propio despacho:** crear una `Company` “Despacho” o ignorar.

## Fases

### Fase 1 — MVP (implementado 2026-11-30)
- `Company` + `Invoice.companyId/customerNit/customerName/routingStatus/routingSource`.
- Routing por NIT en email, uploads manuales y reintentos.
- CRUD de empresas.
- Selector de empresa en sidebar (cookie, “Todas” por defecto).
- Filtro por empresa + bandeja “Sin asignar”.
- Asignación manual con “recordar proveedor” y auditoría básica.
- Límites confirmados: 1 / 3 / 10 / 30 / 100 empresas; facturas totales del plan; empresa extra 20.000; factura extra 900.
- Migración y backfill: `Company` por defecto desde `Organization.nit`; facturas existentes asignadas a la empresa principal.
- Un correo por despacho.
- Métricas de asignación automática en el dashboard.

### Fase 2 — Productividad
- Dashboard consolidado más profundo.
- Exportar por empresa.
- Vista “Emitidas”.
- Acceso de solo lectura para el cliente final.
- Recordatorios y flujos por empresa.

### Fase 3 — Escala
- `Workspace`/`Organization` real.
- Roles (OWNER, ACCOUNTANT, ASSISTANT, CLIENT).
- Billing por empresa o plan multi-empresa.
- Portal del cliente.

## Por qué no un correo por empresa

- El contador tendría que crear y mantener N correos.
- Los proveedores no saben a cuál correo enviar.
- El NIT ya viene en la factura; es el identificador natural.
- Un correo por despacho + routing por NIT escala a N empresas sin fricción.

## Preguntas abiertas

1. ¿El contador quiere ver también facturas emitidas o solo cuentas por pagar?
2. ¿Los clientes finales necesitan acceso propio desde el día 1?
3. ¿Cobro por empresa, por facturas o plan fijo?
4. ¿Qué pasa si una empresa no tiene NIT configurado?
5. ¿OAuth o reenvío a una dirección dedicada del despacho?

## Recomendación

Empezar con la **Fase 1**. No construir `Workspace` completo hasta validar con 1-2 contadores y 3-5 empresas.

Métricas para decidir:
- % de facturas asignadas automáticamente por NIT.
- Tiempo de asignación manual por factura.
- % de facturas “sin asignar”.
- Empresas activas por contador.
- Disposición a pagar por el plan de despacho.

## Estado de implementación (2026-11-30)

- [x] Modelo `Company`, `SupplierCompanyRule` y campos de routing en `Invoice`.
- [x] Migración aplicada y backfill: 4 organizaciones, 4 empresas principales, 163 facturas existentes asignadas.
- [x] Routing por NIT en Gmail, Outlook, uploads manuales y reintentos.
- [x] CRUD de empresas con límite de plan y borrado seguro.
- [x] Selector de empresa en sidebar con cookie `active_company_id` y “Todas” por defecto.
- [x] Bandeja “Sin asignar”, asignación manual y “recordar proveedor”.
- [x] Filtros por empresa en dashboard, facturas y exportación.
- [x] Límites 1/3/10/30/100 y facturas 50/200/800/2.500/8.000; planes de despacho ocultos del checkout.
- [x] Tests: 117 pasando; `tsc`, `lint` y `build` OK.
- [x] Jira E7: epic `KAN-79`; tareas `KAN-80` a `KAN-88` finalizadas; piloto `KAN-89` en curso.
- [x] Simulación técnica del piloto: 12 escenarios, 70% de asignación automática, 0 falsos positivos (`docs/validacion/piloto-e7-simulacion.md`).
- [ ] Piloto real con 1 contador y 3-5 empresas (`KAN-89`). Guion en `docs/piloto-e7.md`; reporte con `npx tsx scripts/pilot-report.mjs --org=<id>`.
- [ ] Publicar planes de despacho y precios definitivos después del piloto.
