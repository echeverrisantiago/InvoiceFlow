#!/usr/bin/env node
/**
 * Revierte la demo aleatoria creada por `demo-random-companies.mjs`.
 *
 * Restaura la asignación original de las facturas y elimina las 3 empresas
 * creadas, siempre que no tengan facturas nuevas asignadas.
 *
 * Uso:
 *   $env:ROLLBACK_DEMO="1"
 *   npx tsx scripts/rollback-demo-assignments.mjs --backup=<ruta-del-json>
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

if (process.env.ROLLBACK_DEMO !== '1') {
  console.error('Negado: define ROLLBACK_DEMO=1 para revertir la demo.');
  process.exit(1);
}

const { PrismaClient } = await import('@prisma/client');
const prisma = new PrismaClient();

function arg(name, fallback = null) {
  const prefix = `--${name}=`;
  const found = process.argv.find((value) => value.startsWith(prefix));
  return found ? found.slice(prefix.length) : fallback;
}

async function main() {
  const backupPath = arg('backup', process.env.DEMO_BACKUP);

  if (!backupPath) {
    throw new Error('Falta --backup=<ruta-del-json>');
  }

  const backup = JSON.parse(fs.readFileSync(backupPath, 'utf8'));

  if (!backup.organizationId || !Array.isArray(backup.invoices)) {
    throw new Error('El backup no tiene el formato esperado');
  }

  let restored = 0;
  for (const invoice of backup.invoices) {
    const result = await prisma.invoice.updateMany({
      where: { id: invoice.id, organizationId: backup.organizationId },
      data: {
        companyId: invoice.companyId,
        routingStatus: invoice.routingStatus,
        routingSource: invoice.routingSource,
        assignedAt: invoice.assignedAt ? new Date(invoice.assignedAt) : null,
        assignedById: invoice.assignedById,
      },
    });
    restored += result.count;
  }

  const createdIds = (backup.createdCompanies ?? []).map((company) => company.id);
  const deletable = await prisma.company.findMany({
    where: {
      id: { in: createdIds },
      organizationId: backup.organizationId,
      invoices: { none: {} },
    },
    select: { id: true, name: true },
  });

  if (deletable.length > 0) {
    await prisma.company.deleteMany({
      where: { id: { in: deletable.map((company) => company.id) } },
    });
  }

  const kept = createdIds.filter(
    (id) => !deletable.some((company) => company.id === id)
  );

  console.log(`Facturas restauradas: ${restored}`);
  console.log(`Empresas eliminadas: ${deletable.length}`);
  if (kept.length > 0) {
    console.log(
      `Empresas conservadas porque tienen facturas nuevas: ${kept.join(', ')}`
    );
  }
  console.log('Rollback completado.');
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
