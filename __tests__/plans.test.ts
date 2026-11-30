/**
 * @vitest-environment node
 */
import { describe, it, expect } from 'vitest';
import {
  ALL_PLAN_KEYS,
  PLANS,
  PLAN_KEYS,
  getPlanDefinition,
  isAnyPlanKey,
  isBillingInterval,
  isPlanKey,
} from '@/types';

describe('planes multi-empresa', () => {
  it('mantiene solo los planes públicos en el checkout', () => {
    expect(PLAN_KEYS).toEqual(['STARTER', 'PRO', 'BUSINESS']);
    expect(PLAN_KEYS.every((key) => PLANS[key].public)).toBe(true);
  });

  it('define los límites de empresas confirmados', () => {
    expect(PLANS.STARTER.maxCompanies).toBe(1);
    expect(PLANS.PRO.maxCompanies).toBe(3);
    expect(PLANS.BUSINESS.maxCompanies).toBe(10);
    expect(PLANS.DESPACHO.maxCompanies).toBe(30);
    expect(PLANS.DESPACHO_PRO.maxCompanies).toBe(100);
  });

  it('define los límites de facturas confirmados', () => {
    expect(PLANS.STARTER.maxInvoicesPerMonth).toBe(50);
    expect(PLANS.PRO.maxInvoicesPerMonth).toBe(200);
    expect(PLANS.BUSINESS.maxInvoicesPerMonth).toBe(800);
    expect(PLANS.DESPACHO.maxInvoicesPerMonth).toBe(2500);
    expect(PLANS.DESPACHO_PRO.maxInvoicesPerMonth).toBe(8000);
  });

  it('incluye los planes de despacho como no públicos', () => {
    expect(ALL_PLAN_KEYS).toContain('DESPACHO');
    expect(ALL_PLAN_KEYS).toContain('DESPACHO_PRO');
    expect(isPlanKey('DESPACHO')).toBe(false);
    expect(isAnyPlanKey('DESPACHO')).toBe(true);
    expect(getPlanDefinition('DESPACHO_PRO').maxCompanies).toBe(100);
  });

  it('valida el intervalo de facturación', () => {
    expect(isBillingInterval('MONTHLY')).toBe(true);
    expect(isBillingInterval('YEARLY')).toBe(true);
    expect(isBillingInterval('WEEKLY')).toBe(false);
    expect(isBillingInterval(null)).toBe(false);
  });
});
