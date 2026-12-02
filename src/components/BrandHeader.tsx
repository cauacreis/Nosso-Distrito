import Link from 'next/link';

interface BrandHeaderProps {
  rightSlot?: React.ReactNode;
  href?: string;
}

export function BrandHeader({ rightSlot, href = '/' }: BrandHeaderProps) {
  return (
    <header className="sticky top-0 z-20 h-14 border-b border-[rgba(31,27,22,0.10)] bg-[#f7f4ee]/95 backdrop-blur-sm">
      <div className="mx-auto flex h-full max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link
          href={href}
          className="inline-flex min-h-[40px] items-center gap-2.5 rounded-lg px-1 text-[#1f1b16]"
        >
          <span
            aria-hidden="true"
            className="inline-block h-2 w-2 rounded-full bg-[#0f6b4b]"
          />
          <span className="text-[17px] font-semibold tracking-[-0.01em] leading-none">
            Nosso Distrito
          </span>
          <span className="hidden font-mono text-xs text-[#7b7266] sm:inline">
            GO.IA · Hub Goiás
          </span>
        </Link>
        {rightSlot ? <div className="flex items-center gap-2">{rightSlot}</div> : null}
      </div>
    </header>
  );
}
