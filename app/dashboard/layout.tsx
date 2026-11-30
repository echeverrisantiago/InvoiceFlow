'use client';

import { useState, useEffect } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { useTheme } from 'next-themes';
import { createClient } from '@/lib/supabase/client';
import { OrganizationProvider, useOrganization } from '@/lib/organization-context';
import { OnboardingTour } from '@/components/onboarding-tour';
import { TrialEndingModal } from '@/components/trial-ending-modal';
import { PaymentFailedBanner } from '@/components/payment-failed-banner';
import { EmailReconnectBanner } from '@/components/email-reconnect-banner';
import { LegalReacceptBanner } from '@/components/legal-reaccept-banner';
import { CompanySwitcher } from '@/components/company-switcher';
import { NavLink } from '@/components/nav-link';
import { TopProgress } from '@/components/top-progress';
import { Button } from '@/components/ui/button';
import {
  LayoutDashboard,
  FileText,
  Settings,
  Building2,
  Inbox,
  LogOut,
  Menu,
  X,
  Sun,
  Moon,
  type LucideIcon,
} from 'lucide-react';

function DashboardLayoutInner({ children }: { children: React.ReactNode }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [checkingTrial, setCheckingTrial] = useState(true);
  const router = useRouter();
  const pathname = usePathname();
  const supabase = createClient();
  const { subscription, loading, unassignedCount } = useOrganization();
  const { theme, setTheme } = useTheme();

  useEffect(() => {
    if (loading) return;
    if (
      subscription?.requiresRenewal &&
      !pathname.startsWith('/dashboard/settings/billing')
    ) {
      router.push('/dashboard/settings/billing?notice=subscription_required');
    }
  }, [subscription, loading, router, pathname]);

  useEffect(() => {
    const checkTrialStatus = async () => {
      try {
        const response = await fetch('/api/auth/trial-status');
        if (response.ok) {
          const data = await response.json();
          if (data.requiresPasswordChange) {
            router.push('/change-password');
            return;
          }
        }
      } catch {
        // Silently fail, user might not be authenticated yet
      } finally {
        setCheckingTrial(false);
      }
    };

    checkTrialStatus();
  }, [router]);

  const handleLogout = async () => {
    await supabase.auth.signOut();
    router.push('/login');
  };

  const navigation: {
    name: string;
    href: string;
    icon: LucideIcon;
    badge?: number;
  }[] = [
    { name: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
    { name: 'Facturas', href: '/dashboard/invoices', icon: FileText },
    {
      name: 'Sin asignar',
      href: '/dashboard/invoices/unassigned',
      icon: Inbox,
      badge: unassignedCount,
    },
    { name: 'Empresas', href: '/dashboard/companies', icon: Building2 },
    { name: 'Configuración', href: '/dashboard/settings', icon: Settings },
  ];

  if (checkingTrial) {
    return (
      <div className="flex h-screen items-center justify-center bg-background">
        <div className="animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full" />
      </div>
    );
  }

  return (
    <div className="flex h-screen bg-background">
      <TopProgress />
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside
        className={`
          fixed inset-y-0 left-0 z-50 w-64 border-r bg-card
          transform transition-transform duration-200 ease-in-out lg:static lg:translate-x-0
          ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}
        `}
      >
        <div className="flex h-full flex-col">
          <div className="flex h-16 items-center justify-between border-b px-6">
            <h1 className="text-xl font-bold">
              <span className={theme === 'dark' ? 'text-white' : 'text-black'}>Entra</span>
              <span className="text-primary">Factura</span>
            </h1>
            <button onClick={() => setSidebarOpen(false)} className="lg:hidden">
              <X className="h-6 w-6" />
            </button>
          </div>

          <nav className="flex-1 space-y-1 px-3 py-4">
                {navigation.map((item) => {
                  const isActive =
                    item.href === '/dashboard'
                      ? pathname === '/dashboard'
                      : pathname === item.href ||
                        pathname.startsWith(`${item.href}/`);
                  const onboardingKey =
                    item.name === 'Facturas'
                      ? 'sidebar-facturas'
                      : item.name === 'Configuración'
                        ? 'sidebar-config'
                        : undefined;
                  return (
                    <NavLink
                      key={item.name}
                      href={item.href}
                      name={item.name}
                      icon={item.icon}
                      active={isActive}
                      badge={item.badge}
                      onboardingKey={onboardingKey}
                      onNavigate={() => setSidebarOpen(false)}
                    />
                  );
                })}
          </nav>

          <div className="border-t p-4">
            <CompanySwitcher />
            <Button
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              variant="outline"
              className="w-full justify-start mb-2"
              data-onboarding="theme-toggle"
            >
              {theme === 'dark' ? (
                <Sun className="mr-2 h-4 w-4" />
              ) : (
                <Moon className="mr-2 h-4 w-4" />
              )}
              {theme === 'dark' ? 'Modo Claro' : 'Modo Oscuro'}
            </Button>
            <Button
              onClick={handleLogout}
              variant="outline"
              className="w-full justify-start"
            >
              <LogOut className="mr-2 h-4 w-4" />
              Cerrar Sesión
            </Button>
          </div>
        </div>
      </aside>

      <div className="flex flex-1 flex-col overflow-hidden">
        <header className="flex h-16 items-center border-b bg-card px-4 lg:hidden">
          <button onClick={() => setSidebarOpen(true)}>
            <Menu className="h-6 w-6" />
          </button>
          <h1 className="ml-4 text-xl font-bold">
            <span className={theme === 'dark' ? 'text-white' : 'text-black'}>Entra</span>
            <span className="text-primary">Factura</span>
          </h1>
        </header>

        <main className="flex-1 overflow-y-auto bg-background p-4 lg:p-8">
          <PaymentFailedBanner />
          <EmailReconnectBanner />
          <LegalReacceptBanner />
          {children}
        </main>

        <OnboardingTour />
        <TrialEndingModal />
      </div>
    </div>
  );
}

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <OrganizationProvider>
      <DashboardLayoutInner>{children}</DashboardLayoutInner>
    </OrganizationProvider>
  );
}
