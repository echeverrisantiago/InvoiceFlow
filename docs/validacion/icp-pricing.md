# Validación — ICP, propuesta de valor y pricing (borrador)

> **Estado:** hipótesis para validar con 8-10 entrevistas. No cambiar precios en producción todavía.
> **Tareas Jira:** KAN-12 (ICP), KAN-13 (pricing), KAN-14 (presupuesto y reglas de corte).

## 1. ICP (cliente ideal)

### Foco actual — Contador / estudio contable (único segmento por ahora)
- **Perfil:** contador independiente o estudio pequeño con 5-50 empresas.
- **Dolor:** recibe facturas electrónicas por correo de varios clientes y las organiza a mano (Excel, carpetas, reenvíos).
- **Volumen:** 100-1.000 facturas/mes entre todos sus clientes.
- **Poder de compra:** decide o influye fuerte en la herramienta.
- **Éxito:** un solo panel con todas las empresas, sin descargar correos uno por uno.

### Después (no ahora) — PYME
- **Perfil:** empresa con 30-300 facturas/mes y sin contador interno dedicado.
- **Dolor:** se le vencen pagos, pierde facturas, no sabe qué debe.
- **Decisor:** dueño o administrador.
- **Éxito:** “no se me vuelve a vencer una factura”.

### Excluir por ahora
- Freelancers con menos de 10 facturas/mes (bajo ARPU, alto soporte).
- Empresas que ya tienen un ERP que les resuelve la recepción de facturas.

## 2. Propuesta de valor

**Frase:** *“EntraFactura organiza automáticamente las facturas electrónicas que llegan a tu correo, detecta duplicados y te avisa antes de que venzan. Para contadores, consolida varias empresas en un solo panel.”*

**Mensajes por segmento:**
- **Contador:** “Todas las facturas de tus clientes en un panel, sin descargar correos a mano.”
- **PYME:** “No se te vuelve a vencer una factura.”
- **Freelancer:** “Recibe, organiza y controla tus facturas sin Excel.”

## 3. Pricing (hipótesis)

### Precios actuales
| Plan | Precio/mes | Facturas | Correos |
|---|---:|---:|---:|
| STARTER | 69.000 | 50 | 1 |
| PRO | 119.000 | 200 | 2 |
| BUSINESS | 265.000 | 500 | 3 |

### Propuesta a validar
| Plan | Precio/mes | Facturas | Correos | Para |
|---|---:|---:|---:|---|
| STARTER | 69.900 | 50 | 1 | Freelancer / PYME pequeña |
| PRO | 129.900 | 200 | 2 | PYME |
| BUSINESS | 299.900 | 500 | 5 | PYME grande |
| **MULTI-EMPRESA** | **Pendiente de definir** | — | — | Contador (varias empresas) |

**Extras:**
- **Overage:** 800-1.000 COP por factura extra.
- **Setup fee:** solo si haces onboarding asistido (crear varias empresas, conectar correos, migrar facturas, capacitar). **No cobrar** si el usuario se registra y conecta el correo solo.
- **Anual:** 2 meses gratis.
- **IVA:** **no incluir**. No eres responsable de IVA; confírmalo con tu contador y muestra “IVA no aplica” o “precios finales”.

**Sobre el plan multi-empresa:** es la pieza que hace viable vender a contadores. Sin él, un contador tendría que pagar una suscripción por cada empresa. Queda pendiente de definir, pero es requisito antes de prometer “varias empresas en un panel”.

### Bloqueador técnico detectado (2026-11-30)

Hoy el producto **no soporta multi-empresa**:

- `getTenantContext` (`lib/with-tenant.ts:81`) toma `memberships[0]`: siempre entras a la primera organización.
- No hay selector de organización en el dashboard.
- No hay flujo para “crear otra empresa” desde la app.
- `Subscription` es una por organización (`organizationId @unique`), así que un contador con 10 empresas tendría 10 suscripciones.

**Mínimo para vender a contadores:**
1. Listar membresías y guardar la organización activa (cookie o campo en `User`).
2. Selector de empresa en el sidebar.
3. Flujo para crear una empresa (`Organization` + `OrganizationMember`).
4. Definir cobro: por empresa o plan multi-empresa.
5. Opcional: dashboard consolidado de todas las empresas.

Sin esto, la promesa central para contadores no se cumple. Se debe resolver antes de la encuesta/ads o, como mínimo, no prometer multi-empresa en la encuesta.

## 4. Presupuesto y reglas de corte

- **Presupuesto de validación:** 500.000 COP (tope máximo, no más).
- **CPL máximo:** 20.000-30.000 COP por respuesta calificada.
- **Entrevistas:** 8-10.
- **Pilotos:** 3-5.
- **Regla de corte:** si un canal no genera 3 llamadas agendadas en 7 días, se pausa y se cambia el ángulo. No meter más plata al mismo anuncio.
- **Lanzamiento:** no ads masivos sin 2 testimonios y checkout E2E aprobado.

## 5. Decisiones tomadas (2026-11-30)

1. **Segmento:** solo contadores por ahora. PYMEs quedan para después.
2. **IVA:** no incluir; no eres responsable de IVA (confirmar con contador).
3. **Plan multi-empresa:** pendiente. Es requisito para vender a contadores; definir antes de prometer “varias empresas en un panel”.
4. **Setup fee:** no cobrar por self-service; solo por onboarding asistido.
5. **OAuth vs reenvío:** pendiente (KAN-23 / EF-105).
6. **STARTER:** se mantiene como embudo.

## 6. Criterios para decidir después de las entrevistas

- **3+ contadores** dispuestos a pagar 300k-500k por multi-empresa → definir y construir el plan multi-empresa.
- **Mayoría prefiere reenviar correos** → lanzar con ingesta por reenvío y evitar CASA.
- **Pocos contadores dispuestos a pagar** → replantear el segmento o el precio antes de construir multi-empresa.
- **Nadie paga hoy por nada parecido** → el dolor no es suficiente; replantear el enfoque.
