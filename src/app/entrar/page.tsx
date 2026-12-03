import { Suspense } from 'react';
import { BrandHeader } from '@/components/BrandHeader';
import { DeviceLoginView } from '@/components/DeviceLoginView';

function LoginFallback() {
  return (
    <div className="min-h-screen flex flex-col bg-[#f7f4ee]">
      <BrandHeader />
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-12">
        <div className="rounded-2xl border border-[rgba(31,27,22,0.10)] bg-[#fdfbf7] p-6">
          <p className="font-mono text-xs text-[#7b7266]">Carregando acesso...</p>
        </div>
      </main>
    </div>
  );
}

export default function EntrarPage() {
  return (
    <Suspense fallback={<LoginFallback />}>
      <DeviceLoginView />
    </Suspense>
  );
}
