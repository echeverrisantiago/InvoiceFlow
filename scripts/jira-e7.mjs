#!/usr/bin/env node
/**
 * Crea (o reutiliza) el Epic E7 y sus tareas en Jira, y las marca como hechas.
 *
 * Uso:
 *   $env:JIRA_EMAIL="tu-correo@ejemplo.com"
 *   $env:JIRA_API_TOKEN="..."   # o guarda el token en JIRA_TOKEN_FILE
 *   node scripts/jira-e7.mjs
 *
 * Por defecto lee el token de:
 *   C:\Users\santi\AppData\Local\Temp\opencode\jira-token.txt
 * y nunca imprime el token.
 */

import fs from 'node:fs';
import path from 'node:path';

const BASE_URL = (process.env.JIRA_BASE_URL || 'https://entrafactura.atlassian.net').replace(/\/$/, '');
const EMAIL = process.env.JIRA_EMAIL;
const TOKEN_FILE =
  process.env.JIRA_TOKEN_FILE ||
  path.join(process.env.TEMP || process.env.TMP || '.', 'opencode', 'jira-token.txt');
const TOKEN = process.env.JIRA_API_TOKEN || (fs.existsSync(TOKEN_FILE) ? fs.readFileSync(TOKEN_FILE, 'utf8').trim() : '');
const PROJECT_KEY = process.env.JIRA_PROJECT_KEY || 'KAN';

if (!EMAIL || !TOKEN) {
  console.error('Falta JIRA_EMAIL o el token. Guarda el token en ' + TOKEN_FILE + ' o define JIRA_API_TOKEN.');
  process.exit(1);
}

const auth = 'Basic ' + Buffer.from(`${EMAIL}:${TOKEN}`).toString('base64');

async function jiraFetch(endpoint, options = {}) {
  const response = await fetch(`${BASE_URL}${endpoint}`, {
    ...options,
    headers: {
      Authorization: auth,
      Accept: 'application/json',
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });

  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }

  if (!response.ok) {
    const message = data?.errorMessages?.join('; ') || data?.message || text;
    throw new Error(`${response.status} ${response.statusText}: ${message}`);
  }

  return data;
}

function adf(text) {
  const lines = String(text)
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  return {
    type: 'doc',
    version: 1,
    content: lines.map((line) => ({
      type: 'paragraph',
      content: [{ type: 'text', text: line }],
    })),
  };
}

const EPIC = {
  key: 'E7',
  summary: 'E7 - Multi-empresa (contadores)',
  description:
    'Permitir que un contador maneje varias empresas cliente desde un solo correo, enrutando por NIT. Fase 1: Company, routing, selector, bandeja sin asignar y límites de plan.',
  priority: 'Highest',
  labels: ['product', 'multi-company'],
};

const ISSUES = [
  {
    key: 'E7-01',
    type: 'Tarea',
    summary: 'E7-01 Modelo Company y campos de Invoice',
    description:
      'Crear Company (organizationId, name, nit, isDefault) y agregar Invoice.companyId, customerNit, customerName, routingStatus, routingSource, assignedAt y assignedById. Criterios: migración aplicada; índices; datos existentes intactos; tests.',
    priority: 'Highest',
    labels: ['product', 'database'],
    done: true,
    comment:
      'Implementado: modelo Company, SupplierCompanyRule y campos de routing/auditoría en Invoice. Migración 20261130222049_add_multi_company y 20261130223014_add_supplier_rules_and_audit aplicadas. tsc OK.',
  },
  {
    key: 'E7-02',
    type: 'Tarea',
    summary: 'E7-02 Routing por NIT en ingesta',
    description:
      'Resolver empresa por customerNit/supplierNit. supplier match = factura emitida (descartar); customer match = asignar; regla proveedor recordado = fallback; sin match = sin asignar. Aplicar en storeInvoiceFromAttachment y runInvoiceExtraction. Criterios: tests de matriz XML/PDF; no asignar falsos positivos; guardar customerNit/customerName.',
    priority: 'Highest',
    labels: ['product', 'backend'],
    done: true,
    comment:
      'Implementado en lib/company-routing.ts, email-processing.ts e invoice-extraction.ts. El prompt de IA ahora extrae customerNit/customerName para PDFs. Tests de routing OK.',
  },
  {
    key: 'E7-03',
    type: 'Tarea',
    summary: 'E7-03 CRUD de empresas',
    description:
      'API y UI para crear, editar y listar empresas cliente (nombre + NIT). Criterios: NIT único por organización; validación; borrado seguro; límite de plan respetado.',
    priority: 'High',
    labels: ['product', 'frontend'],
    done: true,
    comment:
      'Implementado /api/companies, /api/companies/[id] y /dashboard/companies. Valida NIT duplicado, límite de plan y bloquea borrado si tiene facturas o es la empresa principal.',
  },
  {
    key: 'E7-04',
    type: 'Historia',
    summary: 'E7-04 Selector de empresa en sidebar',
    description:
      'Dropdown en sidebar con Todas las empresas + cada empresa + Crear empresa. Guardar active_company_id en cookie validada. Criterios: persiste; Todas por defecto; oculto si solo hay una empresa; no es cambio de organización.',
    priority: 'High',
    labels: ['product', 'frontend'],
    done: true,
    comment:
      'Implementado CompanySwitcher + /api/companies/active. Cookie httpOnly validada contra la organización; con una sola empresa se muestra su nombre sin selector. Tests de resolveActiveCompany OK.',
  },
  {
    key: 'E7-05',
    type: 'Tarea',
    summary: 'E7-05 Bandeja Sin asignar y asignación manual',
    description:
      'Listar facturas sin companyId; asignar a empresa; opción recordar proveedor. Criterios: asignación actualiza companyId/routingStatus; contador visible; auditoría básica.',
    priority: 'Highest',
    labels: ['product', 'frontend'],
    done: true,
    comment:
      'Implementado /dashboard/invoices/unassigned, /api/invoices/[id]/assign y SupplierCompanyRule. La asignación guarda assignedAt/assignedById y ofrece Recordar este proveedor. El badge del sidebar muestra el conteo.',
  },
  {
    key: 'E7-06',
    type: 'Tarea',
    summary: 'E7-06 Filtros por empresa en dashboard y facturas',
    description:
      'Filtrar métricas y listados por empresa activa; vista Todas consolidada. Criterios: totales correctos; sin fuga entre empresas; consultas indexadas.',
    priority: 'High',
    labels: ['product', 'backend'],
    done: true,
    comment:
      'Implementado en dashboard, facturas, exportación y métricas de routing. Las facturas DISCARDED se excluyen de cuentas por pagar y de la cuota. Build OK.',
  },
  {
    key: 'E7-07',
    type: 'Tarea',
    summary: 'E7-07 Límites de plan y upgrade',
    description:
      'Aplicar 1/3/10/30/100 empresas y facturas totales del plan; empresa extra 20.000; factura extra 900. Criterios: bloquear empresa N+1 con mensaje de upgrade; no borrar datos; tests.',
    priority: 'High',
    labels: ['billing', 'product'],
    done: true,
    comment:
      'Implementado getCompanyQuota y límites en PLANS (50/200/800/2.500/8.000 facturas). Mensajes de upgrade incluyen empresa extra 20.000/mes y factura extra 900. Planes DESPACHO ocultos del checkout (public: false). Tests OK.',
  },
  {
    key: 'E7-08',
    type: 'Tarea',
    summary: 'E7-08 Migración y backfill de Company',
    description:
      'Crear Company por defecto desde Organization.nit para organizaciones existentes; asignar facturas de usuarios de una sola empresa. Criterios: idempotente; plan de rollback; organizaciones sin NIT quedan pendientes.',
    priority: 'High',
    labels: ['database', 'migration'],
    done: true,
    comment:
      'Migración aplicada. Backfill verificado: 4 organizaciones, 4 empresas principales y 163 facturas existentes asignadas a su empresa. Organizaciones sin NIT conservan nit null para configurarlo después.',
  },
  {
    key: 'E7-09',
    type: 'Tarea',
    summary: 'E7-09 Tests de routing, límites y selector',
    description:
      'Cubrir customer match, supplier match, sin NIT, NIT desconocido, ambos, regla proveedor, límites y cookie de empresa activa. Criterios: tests en CI; casos documentados.',
    priority: 'High',
    labels: ['qa', 'product'],
    done: true,
    comment:
      '117 tests pasando (16 archivos). Incluye company-routing.test.ts y plans.test.ts. tsc, lint y build OK.',
  },
  {
    key: 'E7-10',
    type: 'Tarea',
    summary: 'E7-10 Piloto con contador y 3-5 empresas',
    description:
      'Probar con 1 contador real y 3-5 empresas, un solo correo. Medir % asignación automática, tiempo manual y % sin asignar. Criterios: reporte; feedback; decisión go/no-go.',
    priority: 'Highest',
    labels: ['pilot', 'product'],
    done: false,
    comment:
      'Instrumentación lista: el dashboard muestra asignadas por NIT, manuales, sin asignar, descartadas y tasa automática. Falta ejecutar el piloto con un contador real y 3-5 empresas; no se marca como hecho hasta tener el reporte.',
  },
];

async function searchIssues(jql) {
  const endpoint = `/rest/api/3/search/jql?jql=${encodeURIComponent(jql)}&fields=key,summary&maxResults=100`;
  try {
    return await jiraFetch(endpoint);
  } catch (error) {
    // Fallback para instancias que aún usan el endpoint clásico.
    if (String(error.message).includes('404') || String(error.message).includes('410')) {
      const legacy = `/rest/api/3/search?jql=${encodeURIComponent(jql)}&fields=key,summary&maxResults=100`;
      return await jiraFetch(legacy);
    }
    throw error;
  }
}

async function main() {
  const meta = await jiraFetch(
    `/rest/api/3/issue/createmeta?projectKeys=${PROJECT_KEY}&expand=projects.issuetypes.fields`
  );
  const project = meta.projects?.[0];
  if (!project) throw new Error(`No se encontró el proyecto ${PROJECT_KEY}`);

  const issueTypes = project.issuetypes || [];
  const findType = (...names) =>
    issueTypes.find((type) => names.some((name) => type.name.toLowerCase() === name.toLowerCase()));

  const epicType = findType('Epic', 'Épica');
  const taskType = findType('Tarea', 'Task');
  const storyType = findType('Historia', 'Story');

  if (!epicType) throw new Error('No se encontró el tipo Epic en el proyecto');
  if (!taskType && !storyType) throw new Error('No se encontraron tipos Tarea/Historia');

  const epicFields = epicType.fields || {};
  const taskFields = (taskType || storyType).fields || {};
  const priorityField = taskFields.priority ? 'priority' : null;
  const epicLinkField = Object.entries(taskFields).find(([, field]) =>
    /epic link/i.test(field.name || '')
  )?.[0];

  const existingEpic = await searchIssues(
    `project = ${PROJECT_KEY} AND summary ~ "E7 - Multi-empresa"`
  );
  let epicKey = existingEpic.issues?.[0]?.key;

  if (!epicKey) {
    const created = await jiraFetch('/rest/api/3/issue', {
      method: 'POST',
      body: JSON.stringify({
        fields: {
          project: { key: PROJECT_KEY },
          issuetype: { id: epicType.id },
          summary: EPIC.summary,
          description: adf(EPIC.description),
          labels: EPIC.labels,
          ...(epicFields.priority && EPIC.priority
            ? { priority: { name: EPIC.priority } }
            : {}),
        },
      }),
    });
    epicKey = created.key;
    console.log(`Epic creado: ${epicKey}`);
  } else {
    console.log(`Epic existente: ${epicKey}`);
  }

  const existingChildren = await searchIssues(
    `project = ${PROJECT_KEY} AND summary ~ "E7-"`
  );
  const existingBySummary = new Map(
    (existingChildren.issues || []).map((issue) => [issue.fields.summary, issue.key])
  );

  for (const issue of ISSUES) {
    let issueKey = existingBySummary.get(issue.summary);

    if (!issueKey) {
      const type = issue.type === 'Historia' ? storyType : taskType;
      if (!type) throw new Error(`No se encontró el tipo ${issue.type}`);

      const fields = {
        project: { key: PROJECT_KEY },
        issuetype: { id: type.id },
        summary: issue.summary,
        description: adf(issue.description),
        labels: issue.labels,
        ...(priorityField && issue.priority ? { priority: { name: issue.priority } } : {}),
      };

      try {
        const created = await jiraFetch('/rest/api/3/issue', {
          method: 'POST',
          body: JSON.stringify({
            fields: {
              ...fields,
              parent: { key: epicKey },
            },
          }),
        });
        issueKey = created.key;
      } catch (error) {
        // Proyectos clásicos usan el campo "Epic Link" en lugar de parent.
        if (!epicLinkField) throw error;
        const created = await jiraFetch('/rest/api/3/issue', {
          method: 'POST',
          body: JSON.stringify({
            fields: {
              ...fields,
              [epicLinkField]: epicKey,
            },
          }),
        });
        issueKey = created.key;
      }

      console.log(`Creado: ${issue.key} → ${issueKey} (${issue.summary})`);
    } else {
      console.log(`Existente: ${issue.key} → ${issueKey} (${issue.summary})`);
    }

    if (issue.done) {
      const transitions = await jiraFetch(`/rest/api/3/issue/${issueKey}/transitions`);
      const doneTransition = (transitions.transitions || []).find(
        (transition) =>
          transition.to?.statusCategory?.key === 'done' ||
          /done|listo|finaliz|completad/i.test(transition.name || '')
      );

      if (doneTransition) {
        await jiraFetch(`/rest/api/3/issue/${issueKey}/transitions`, {
          method: 'POST',
          body: JSON.stringify({ transition: { id: doneTransition.id } }),
        });
        console.log(`  → ${issueKey} marcado como Done`);
      } else {
        console.warn(`  → ${issueKey}: no se encontró transición a Done`);
      }
    }

    if (issue.comment) {
      try {
        await jiraFetch(`/rest/api/3/issue/${issueKey}/comment`, {
          method: 'POST',
          body: JSON.stringify({ body: adf(issue.comment) }),
        });
      } catch (error) {
        console.warn(`  → ${issueKey}: no se pudo agregar comentario (${error.message})`);
      }
    }
  }

  console.log('\nListo. E7-10 queda pendiente del piloto real.');
}

main().catch((error) => {
  console.error('Error:', error.message);
  process.exit(1);
});
