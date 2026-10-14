import Image from "next/image";

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2">
      <Image src="/icons/icon-192.png" alt="" width={32} height={32} className="rounded-lg" priority />
      {!compact && <span className="text-lg font-bold tracking-tight text-slate-900">RestoStock AI</span>}
    </span>
  );
}
