'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import QRCode from 'qrcode';
import { ArrowLeft, Check, Copy } from 'lucide-react';
import { BrandHeader } from '@/components/BrandHeader';

export function QrShareView() {
  const [targetUrl, setTargetUrl] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const originUrl = window.location.origin;

    QRCode.toDataURL(originUrl, {
      width: 560,
      margin: 2,
      color: {
        dark: '#1f1b16',
        light: '#fdfbf7',
      },
    })
      .then((dataUrl) => {
        if (cancelled) return;
        setTargetUrl(originUrl);
        setQrDataUrl(dataUrl);
      })
      .catch(() => {
        if (cancelled) return;
        setTargetUrl(originUrl);
        setQrDataUrl(null);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  async function handleCopyLink() {
    if (!targetUrl) return;
    try {
      await navigator.clipboard.writeText(targetUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#f7f4ee]">
      <BrandHeader
        href="/"
        rightSlot={
          <Link
            href="/matches"
            className="btn-interactive inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[rgba(31,27,22,0.14)] bg-[#fdfbf7] px-3 text-sm font-medium text-[#1f1b16] hover:border-[rgba(31,27,22,0.3)]"
          >
            <ArrowLeft className="h-4 w-4 text-[#5e554a]" strokeWidth={1.5} aria-hidden="true" />
            <span>Voltar</span>
          </Link>
        }
      />

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center px-4 py-8 enter-fade">
        <div className="w-full rounded-2xl border border-[rgba(31,27,22,0.12)] bg-[#fdfbf7] p-6 text-center sm:p-8">
          <p className="font-mono text-xs text-[#0f6b4b]">TerritórIA · Hub Goiás</p>
          <h1 className="mt-2 text-2xl font-medium tracking-[-0.02em] text-[#1f1b16]">
            Entre no Nosso Distrito
          </h1>
          <p className="mt-1.5 text-sm text-[#5e554a]">
            Aponte a câmera do celular para cadastrar seu perfil e ver suas conexões no evento
          </p>

          <div className="mx-auto mt-6 flex aspect-square w-full max-w-[260px] items-center justify-center rounded-xl border border-[rgba(31,27,22,0.10)] bg-[#fdfbf7] p-3">
            {qrDataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={qrDataUrl}
                alt={`QR Code para acessar ${targetUrl}`}
                width={240}
                height={240}
                className="h-full w-full rounded-lg object-contain"
              />
            ) : (
              <div className="h-full w-full rounded-lg bg-[#efe9df]" />
            )}
          </div>

          <p className="mt-4 break-all font-mono text-xs text-[#5e554a]">
            {targetUrl || 'Gerando endereço...'}
          </p>

          <button
            type="button"
            onClick={handleCopyLink}
            disabled={!targetUrl}
            className="btn-interactive mt-5 inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#0f6b4b] px-5 text-sm font-medium text-white hover:bg-[#0c573d] disabled:opacity-60"
          >
            {copied ? (
              <>
                <Check className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                <span>Link copiado</span>
              </>
            ) : (
              <>
                <Copy className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                <span>Copiar link do evento</span>
              </>
            )}
          </button>
        </div>
      </main>
    </div>
  );
}
