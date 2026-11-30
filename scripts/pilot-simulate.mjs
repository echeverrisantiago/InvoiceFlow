#!/usr/bin/env node
/**
 * Simulación técnica del piloto E7 (multi-empresa).
 *
 * No es el piloto real con un contador: crea una organización temporal en la
 * base de datos, 4 empresas y 13 facturas sintéticas, ejecuta el routing real
 * (`resolveCompanyForInvoice`) y las métricas reales (`getRoutingMetrics`), y
 * borra todo al terminar. Sirve para validar el flujo completo y el reporte
 * antes de sentarse con un contador.
 *
 * Uso:
 *   $env:PILOT_SIMULATE="1"
 *   npx tsx scripts/pilot-simulate.mjs
 *
 * Opcional:
 *   $env:PILOT_KEEP="1"   # no borra la organización temporal (para revisar en UI)
 */

import fs from 'node:fs';
import path from 'node:path';

const envPath = path.join(process.cwd(), '.env');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (match) {
      process.env[match[1]] = match[2].replace(/^"|"$/g, '');
    }
  }
}

if (process.env.PILOT_SIMULATE !== '1') {
  console.error('Negado: define PILOT_SIMULATE=1 para crear la organización temporal.');
  process.exit(1);
}

const { PrismaClient } = await import('@prisma/client');
const { resolveCompanyForInvoice, getRoutingMetrics } = await import(
  '../lib/company-routing.ts'
);

const prisma = new PrismaClient();
const KEEP = process.env.PILOT_KEEP === '1';

function normalizeNit(value) {
  return String(value ?? '').replace(/\D/g, '');
}

function nitsMatch(a, b) {
  const left = normalizeNit(a);
  const right = normalizeNit(b);
  if (!left || !right) return false;
  if (left === right) return true;
  if (left.length === right.length + 1 && left.startsWith(right)) return true;
  if (right.length === left.length + 1 && right.startsWith(left)) return true;
  return false;
}

const COMPANIES = [
  { key: 'A', name: 'Comercializadora La 70 S.A.S', nit: '900123456-7', isDefault: true },
  { key: 'B', name: 'Servicios Andinos S.A.S', nit: '901987654-3', isDefault: false },
  { key: 'C', name: 'Distribuciones El Centro S.A.S', nit: '800555444-1', isDefault: false },
  { key: 'D', name: 'Constructora Horizonte S.A.S', nit: '830111222-9', isDefault: false },
];

const SCENARIOS = [
  {
    id: 'S01',
    title: 'Factura de Movistar a la empresa A (NIT cliente coincide)',
    supplier: 'Movistar',
    supplierNit: '800197268',
    customerName: 'Comercializadora La 70 S.A.S',
    customerNit: '900123456-7',
    expected: { status: 'ASSIGNED', company: 'A' },
  },
  {
    id: 'S02',
    title: 'Factura de Claro a la empresa B (NIT sin dígito de verificación)',
    supplier: 'Claro',
    supplierNit: '800111222',
    customerName: 'Servicios Andinos S.A.S',
    customerNit: '901987654',
    expected: { status: 'ASSIGNED', company: 'B' },
  },
  {
    id: 'S03',
    title: 'Factura de Terpel a la empresa C (NIT con puntos)',
    supplier: 'Terpel',
    supplierNit: '800333444',
    customerName: 'Distribuciones El Centro S.A.S',
    customerNit: '800.555.444',
    expected: { status: 'ASSIGNED', company: 'C' },
  },
  {
    id: 'S04',
    title: 'Factura de Homecenter a la empresa D',
    supplier: 'Homecenter',
    supplierNit: '800444555',
    customerName: 'Constructora Horizonte S.A.S',
    customerNit: '830111222-9',
    expected: { status: 'ASSIGNED', company: 'D' },
  },
  {
    id: 'S05',
    title: 'Factura emitida por la empresa A a un cliente externo',
    supplier: 'Comercializadora La 70 S.A.S',
    supplierNit: '900123456-7',
    customerName: 'Cliente externo',
    customerNit: '999999999',
    expected: { status: 'DISCARDED' },
  },
  {
    id: 'S06',
    title: 'Factura emitida por la empresa B a un cliente externo',
    supplier: 'Servicios Andinos S.A.S',
    supplierNit: '901987654-3',
    customerName: 'Cliente externo',
    customerNit: '999999999',
    expected: { status: 'DISCARDED' },
  },
  {
    id: 'S07',
    title: 'Factura sin NIT de cliente (debe quedar sin asignar)',
    supplier: 'Proveedor Desconocido',
    supplierNit: '800777888',
    customerName: 'Comercializadora La 70 S.A.S',
    customerNit: '',
    expected: { status: 'UNASSIGNED' },
  },
  {
    id: 'S08',
    title: 'Factura con NIT de cliente que no está en el despacho',
    supplier: 'Proveedor Desconocido',
    supplierNit: '800777888',
    customerName: 'Otra empresa',
    customerNit: '999888777',
    expected: { status: 'UNASSIGNED' },
  },
  {
    id: 'S09',
    title: 'Regla "recordar proveedor": Movistar sin NIT de cliente -> empresa C',
    supplier: 'Movistar',
    supplierNit: '800197268',
    customerName: 'Comercializadora La 70 S.A.S',
    customerNit: '',
    expected: { status: 'ASSIGNED', company: 'C' },
    supplierRule: true,
  },
  {
    id: 'S10',
    title: 'Factura intercompañía: C le vende a A (cliente manda)',
    supplier: 'Distribuciones El Centro S.A.S',
    supplierNit: '800555444-1',
    customerName: 'Comercializadora La 70 S.A.S',
    customerNit: '900123456-7',
    expected: { status: 'ASSIGNED', company: 'A' },
  },
  {
    id: 'S11',
    title: 'Factura emitida a sí misma por la empresa A',
    supplier: 'Comercializadora La 70 S.A.S',
    supplierNit: '900123456-7',
    customerName: 'Comercializadora La 70 S.A.S',
    customerNit: '900123456-7',
    expected: { status: 'DISCARDED' },
  },
  {
    id: 'S12',
    title: 'Factura a la empresa D con NIT sin dígito de verificación',
    supplier: 'Proveedor Desconocido',
    supplierNit: '800777888',
    customerName: 'Constructora Horizonte S.A.S',
    customerNit: '830111222',
    expected: { status: 'ASSIGNED', company: 'D' },
  },
];

function markdownTable(rows) {
  const header = '| Escenario | Resultado esperado | Resultado real | Estado |';
  const separator = '|---|---|---|---|';
  const body = rows.map(
    (row) =>
      `| ${row.id} ${row.title} | ${row.expected} | ${row.actual} | ${row.ok ? '✅' : '❌'} |`
  );
  return [header, separator, ...body].join('\n');
}

async function main() {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const orgName = `Piloto E7 simulación ${stamp}`;
  let organizationId = null;

  try {
    const now = new Date();
    const organization = await prisma.organization.create({
      data: {
        name: orgName,
        nit: '900123456',
        subscription: {
          create: {
            plan: 'BUSINESS',
            status: 'ACTIVE',
            interval: 'MONTHLY',
            currentPeriodStart: now,
            currentPeriodEnd: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
          },
        },
      },
    });
    organizationId = organization.id;

    const companyRows = [];
    for (const company of COMPANIES) {
      const created = await prisma.company.create({
        data: {
          organizationId,
          name: company.name,
          nit: company.nit,
          isDefault: company.isDefault,
        },
      });
      companyRows.push({ ...company, id: created.id });
    }

    const companyByKey = new Map(companyRows.map((c) => [c.key, c]));
    const routingCompanies = companyRows.map(({ id, nit }) => ({ id, nit }));

    // Regla de proveedor para S09.
    await prisma.supplierCompanyRule.create({
      data: {
        organizationId,
        supplierNit: normalizeNit('800197268'),
        companyId: companyByKey.get('C').id,
      },
    });

    const supplierRules = [
      {
        supplierNit: normalizeNit('800197268'),
        companyId: companyByKey.get('C').id,
      },
    ];

    const results = [];
    let invoiceCounter = 0;

    for (const scenario of SCENARIOS) {
      invoiceCounter += 1;
      const routing = resolveCompanyForInvoice(
        {
          supplierNit: scenario.supplierNit,
          customerNit: scenario.customerNit,
        },
        routingCompanies,
        supplierRules
      );

      const expectedCompany =
        scenario.expected.status === 'ASSIGNED'
          ? companyByKey.get(scenario.expected.company)
          : null;

      const ok =
        routing.status === scenario.expected.status &&
        (routing.status !== 'ASSIGNED' ||
          routing.companyId === expectedCompany?.id);

      results.push({
        id: scenario.id,
        title: scenario.title,
        expected:
          scenario.expected.status === 'ASSIGNED'
            ? `ASIGNADA a ${scenario.expected.company}`
            : scenario.expected.status === 'DISCARDED'
              ? 'DESCARTADA (emitida)'
              : 'SIN ASIGNAR',
        actual:
          routing.status === 'ASSIGNED'
            ? `ASIGNADA a ${companyRows.find((c) => c.id === routing.companyId)?.key ?? '?'}`
            : routing.status === 'DISCARDED'
              ? 'DESCARTADA (emitida)'
              : 'SIN ASIGNAR',
        ok,
        routing,
      });

      const createdAt = new Date(now.getTime() - invoiceCounter * 60_000);
      const dueDate = new Date(createdAt.getTime() + 30 * 24 * 60 * 60 * 1000);

      await prisma.invoice.create({
        data: {
          organizationId,
          fileName: `simulacion-${scenario.id}.pdf`,
          fileUrl: '/api/invoices/simulada/file',
          source: 'MANUAL',
          status: 'EXTRACTED',
          paymentStatus: 'PENDING',
          createdAt,
          supplier: scenario.supplier,
          supplierNit: scenario.supplierNit,
          customerName: scenario.customerName,
          customerNit: scenario.customerNit,
          issueDate: createdAt,
          dueDate,
          subtotal: 100000,
          iva: 0,
          total: 100000,
          description: scenario.title,
          invoiceItems: [],
          companyId: routing.status === 'ASSIGNED' ? routing.companyId : null,
          routingStatus:
            routing.status === 'ASSIGNED'
              ? 'ASSIGNED'
              : routing.status === 'DISCARDED'
                ? 'DISCARDED'
                : 'UNASSIGNED',
          routingSource:
            routing.status === 'UNASSIGNED' ? 'NONE' : 'NIT',
        },
      });
    }

    // Una asignación manual para validar la métrica y el tiempo de triage.
    const manualCreatedAt = new Date(now.getTime() - 10 * 60_000);
    const manualInvoice = await prisma.invoice.create({
      data: {
        organizationId,
        fileName: 'simulacion-manual.pdf',
        fileUrl: '/api/invoices/simulada/file',
        source: 'MANUAL',
        status: 'EXTRACTED',
        paymentStatus: 'PENDING',
        createdAt: manualCreatedAt,
        supplier: 'Proveedor Manual',
        supplierNit: '800999111',
        customerName: 'Constructora Horizonte S.A.S',
        customerNit: '830111222-9',
        issueDate: manualCreatedAt,
        dueDate: new Date(manualCreatedAt.getTime() + 30 * 24 * 60 * 60 * 1000),
        subtotal: 50000,
        iva: 0,
        total: 50000,
        description: 'Asignación manual de prueba',
        invoiceItems: [],
        routingStatus: 'UNASSIGNED',
        routingSource: 'NONE',
      },
    });

    await prisma.invoice.update({
      where: { id: manualInvoice.id },
      data: {
        companyId: companyByKey.get('D').id,
        routingStatus: 'ASSIGNED',
        routingSource: 'MANUAL',
        assignedAt: new Date(now.getTime() - 2 * 60_000),
      },
    });

    const metrics = await getRoutingMetrics(organizationId);
    const expectedMetrics = {
      assignedByNit: 7,
      assignedManually: 1,
      unassigned: 2,
      discarded: 3,
      totalCompanies: 4,
    };

    const metricsOk =
      metrics.assignedByNit === expectedMetrics.assignedByNit &&
      metrics.assignedManually === expectedMetrics.assignedManually &&
      metrics.unassigned === expectedMetrics.unassigned &&
      metrics.discarded === expectedMetrics.discarded &&
      metrics.totalCompanies === expectedMetrics.totalCompanies;

    // Falsos positivos: asignaciones automáticas con NIT de cliente presente
    // que no coincide con la empresa asignada. La regla de proveedor (S09) no
    // tiene NIT de cliente y queda fuera.
    const autoAssigned = await prisma.invoice.findMany({
      where: {
        organizationId,
        routingStatus: 'ASSIGNED',
        routingSource: 'NIT',
      },
      select: {
        id: true,
        supplier: true,
        supplierNit: true,
        customerNit: true,
        company: { select: { name: true, nit: true } },
      },
    });

    const falsePositives = autoAssigned.filter(
      (invoice) =>
        invoice.customerNit &&
        invoice.company?.nit &&
        !nitsMatch(invoice.customerNit, invoice.company.nit)
    );

    const failures = results.filter((r) => !r.ok);
    const allOk = failures.length === 0 && metricsOk && falsePositives.length === 0;

    const report = `# Simulación técnica del piloto E7

- **Organización temporal:** ${orgName}
- **ID:** ${organizationId}
- **Fecha:** ${new Date().toISOString()}
- **Tipo:** simulación con datos sintéticos; **no reemplaza el piloto real con un contador**.
- **Resultado global:** ${allOk ? '✅ OK' : '❌ Revisar'}

## Routing por escenario

${markdownTable(results)}

## Métricas de routing

| Métrica | Esperado | Real | Estado |
|---|---:|---:|---|
| Asignadas por NIT/regla | ${expectedMetrics.assignedByNit} | ${metrics.assignedByNit} | ${metrics.assignedByNit === expectedMetrics.assignedByNit ? '✅' : '❌'} |
| Asignadas manualmente | ${expectedMetrics.assignedManually} | ${metrics.assignedManually} | ${metrics.assignedManually === expectedMetrics.assignedManually ? '✅' : '❌'} |
| Sin asignar | ${expectedMetrics.unassigned} | ${metrics.unassigned} | ${metrics.unassigned === expectedMetrics.unassigned ? '✅' : '❌'} |
| Descartadas (emitidas) | ${expectedMetrics.discarded} | ${metrics.discarded} | ${metrics.discarded === expectedMetrics.discarded ? '✅' : '❌'} |
| Empresas | ${expectedMetrics.totalCompanies} | ${metrics.totalCompanies} | ${metrics.totalCompanies === expectedMetrics.totalCompanies ? '✅' : '❌'} |
| Tasa automática | 70% | ${Math.round(metrics.autoAssignmentRate * 100)}% | ${Math.round(metrics.autoAssignmentRate * 100) === 70 ? '✅' : '❌'} |

## Falsos positivos

${falsePositives.length === 0 ? '✅ Ninguno.' : `❌ ${falsePositives.length} posible(s):\n${falsePositives.map((i) => `- ${i.supplier}: cliente ${i.customerNit} asignado a ${i.company?.name} (${i.company?.nit})`).join('\n')}`}

## Tiempo de asignación manual

- Factura manual creada y asignada 8 minutos después (simulado).
- Para el piloto real, el reporte calcula \`assignedAt - createdAt\` de las asignaciones manuales.

## Siguiente paso

El piloto real requiere 1 contador y 3-5 empresas con facturas reales. Usar
\`scripts/pilot-report.mjs\` con el ID de la organización del contador para
generar el reporte de métricas.
`;

    const reportPath = path.join(process.cwd(), 'docs', 'validacion', 'piloto-e7-simulacion.md');
    fs.mkdirSync(path.dirname(reportPath), { recursive: true });
    fs.writeFileSync(reportPath, report, 'utf8');

    console.log(`Organización temporal: ${organizationId}`);
    console.log(`Escenarios: ${results.length}, fallos: ${failures.length}`);
    console.log(`Métricas: ${JSON.stringify(metrics)}`);
    console.log(`Falsos positivos: ${falsePositives.length}`);
    console.log(`Reporte: ${reportPath}`);
    console.log(allOk ? 'SIMULACIÓN OK' : 'SIMULACIÓN CON FALLOS');

    if (!allOk) {
      process.exitCode = 1;
    }
  } finally {
    if (organizationId && !KEEP) {
      await prisma.invoice.deleteMany({ where: { organizationId } });
      await prisma.supplierCompanyRule.deleteMany({ where: { organizationId } });
      await prisma.company.deleteMany({ where: { organizationId } });
      await prisma.subscription.deleteMany({ where: { organizationId } });
      await prisma.organization.deleteMany({ where: { id: organizationId } });
      console.log('Organización temporal eliminada.');
    } else if (organizationId && KEEP) {
      console.log('PILOT_KEEP=1: organización temporal conservada.');
    }
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
