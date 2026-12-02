import { Suspense } from 'react';
import { BrandHeader } from '@/components/BrandHeader';
import { ProfileForm } from '@/components/ProfileForm';

function ProfileFormFallback() {
  return (
    <div className="min-h-screen flex flex-col bg-[#f7f4ee]">
      <BrandHeader />
      <main className="mx-auto w-full max-w-xl flex-1 px-4 py-10">
        <div className="rounded-2xl border border-[rgba(31,27,22,0.10)] bg-[#fdfbf7] p-6">
          <p className="font-mono text-xs text-[#7b7266]">Carregando...</p>
          <div className="mt-4 h-7 w-56 rounded bg-[#efe9df]" />
          <div className="mt-3 h-4 w-full rounded bg-[#efe9df]" />
        </div>
      </main>
    </div>
  );
}

export default function HomePage() {
  return (
    <Suspense fallback={<ProfileFormFallback />}>
      <ProfileForm />
    </Suspense>
  );
}
