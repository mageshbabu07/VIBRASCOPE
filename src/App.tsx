import { useEffect, useState } from 'react';
import type { AnalysisRun, Asset } from '../shared/types.ts';
import { AuthProvider, useAuth } from './components/auth/AuthContext.tsx';
import { ErrorBoundary } from './components/common/ErrorBoundary.tsx';
import { AcquirePage } from './pages/AcquirePage.tsx';
import { AnalysisWorkspacePage } from './pages/AnalysisWorkspacePage.tsx';
import { AssetDetailPage } from './pages/AssetDetailPage.tsx';
import { AssetsPage } from './pages/AssetsPage.tsx';
import { AuthPage } from './pages/AuthPage.tsx';
import { DashboardPage } from './pages/DashboardPage.tsx';
import { HistoryPage } from './pages/HistoryPage.tsx';
import { LandingPage } from './pages/LandingPage.tsx';
import { ReportPage } from './pages/ReportPage.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';
import { SignalSandboxPage } from './pages/SignalSandboxPage.tsx';
import {
  subscribeOwnerAnalysisRuns,
  subscribeOwnerAssets,
} from './services/firestoreRepo.ts';

function VibraScopeRouter() {
  const { user, loading, isVerified } = useAuth();
  const [route, setRoute] = useState<string>(() => window.location.pathname + window.location.search);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [runs, setRuns] = useState<AnalysisRun[]>([]);

  useEffect(() => {
    const handlePop = () => {
      setRoute(window.location.pathname + window.location.search);
    };
    window.addEventListener('popstate', handlePop);
    return () => window.removeEventListener('popstate', handlePop);
  }, []);

  useEffect(() => {
    if (!user || !isVerified) {
      setAssets([]);
      setRuns([]);
      return;
    }
    const unsubAssets = subscribeOwnerAssets(user.uid, setAssets);
    const unsubRuns = subscribeOwnerAnalysisRuns(user.uid, setRuns);
    return () => {
      unsubAssets();
      unsubRuns();
    };
  }, [user, isVerified]);

  const navigate = (path: string) => {
    if (path !== route) {
      window.history.pushState({}, '', path);
      setRoute(path);
      window.scrollTo({ top: 0 });
    }
  };

  const [pathname, search] = route.split('?');
  const searchParams = new URLSearchParams(search ?? '');

  if (pathname === '/' || pathname === '') {
    return (
      <LandingPage
        isAuthenticated={Boolean(user && isVerified)}
        onNavigate={navigate}
      />
    );
  }

  if (pathname === '/demo') {
    return <AnalysisWorkspacePage isDemoMode onNavigate={navigate} />;
  }

  if (pathname === '/sandbox' || pathname === '/app/sandbox') {
    return <SignalSandboxPage onNavigate={navigate} />;
  }

  if (pathname === '/auth') {
    if (user && isVerified) {
      return <DashboardPage assets={assets} runs={runs} onNavigate={navigate} />;
    }
    return <AuthPage onNavigate={navigate} />;
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#070B14] text-slate-300 flex items-center justify-center text-sm font-mono">
        Initializing VibraScope...
      </div>
    );
  }

  if (!user || !isVerified) {
    return <AuthPage onNavigate={navigate} />;
  }

  if (pathname === '/app' || pathname === '/app/dashboard') {
    return <DashboardPage assets={assets} runs={runs} onNavigate={navigate} />;
  }

  if (pathname === '/app/assets') {
    return <AssetsPage assets={assets} runs={runs} onNavigate={navigate} />;
  }

  if (pathname.startsWith('/app/assets/')) {
    const assetId = pathname.replace('/app/assets/', '').split('/')[0];
    return (
      <AssetDetailPage
        assetId={assetId}
        assets={assets}
        runs={runs}
        onNavigate={navigate}
      />
    );
  }

  if (pathname === '/app/acquire') {
    return (
      <AcquirePage
        assets={assets}
        initialAssetId={searchParams.get('assetId') ?? undefined}
        onNavigate={navigate}
      />
    );
  }

  if (pathname.startsWith('/app/analysis/')) {
    const analysisId = pathname.replace('/app/analysis/', '').split('/')[0];
    return (
      <AnalysisWorkspacePage
        analysisId={analysisId}
        assets={assets}
        onNavigate={navigate}
      />
    );
  }

  if (pathname.startsWith('/app/reports/')) {
    const analysisId = pathname.replace('/app/reports/', '').split('/')[0];
    return (
      <ReportPage
        analysisId={analysisId}
        assets={assets}
        onNavigate={navigate}
      />
    );
  }

  if (pathname === '/app/history') {
    return <HistoryPage assets={assets} runs={runs} onNavigate={navigate} />;
  }

  if (pathname === '/app/settings') {
    return <SettingsPage onNavigate={navigate} />;
  }

  return <DashboardPage assets={assets} runs={runs} onNavigate={navigate} />;
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <VibraScopeRouter />
      </AuthProvider>
    </ErrorBoundary>
  );
}
