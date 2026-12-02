import { Suspense } from 'react';
import { BrandHeader } from '@/components/BrandHeader';
import { MatchesDashboard } from '@/components/MatchesDashboard';

function MatchesFallback() {
  return (
    <div className="min-h-screen flex flex-col bg-[#f7f4ee]">
      <BrandHeader href="/matches" />
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-8">
        <div className="rounded-2xl border border-[rgba(31,27,22,0.10)] bg-[#fdfbf7] p-6">
          <p className="font-mono text-xs text-[#7b7266]">Carregando conexões...</p>
        </div>
      </main>
    </div>
  );
}

export default function MatchesPage() {
  return (
    <Suspense fallback={<MatchesFallback />}>
      <MatchesDashboard />
    </Suspense>
  );
}
