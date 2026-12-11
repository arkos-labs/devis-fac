import { useId } from 'react'
import { cn } from '@/lib/utils'

/** Pictogramme DVFacture : une facture au coin plié, validée par une coche. */
export function LogoMark({ size = 36, className }: { size?: number; className?: string }) {
  const uid = useId().replace(/:/g, '')
  const bg = `dv-bg-${uid}`
  const shine = `dv-shine-${uid}`
  const paper = `dv-paper-${uid}`
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg"
      className={cn('flex-shrink-0 drop-shadow-[0_6px_14px_rgba(79,70,229,0.35)]', className)} role="img" aria-label="DVFacture">
      <defs>
        <linearGradient id={bg} x1="4" y1="2" x2="38" y2="40" gradientUnits="userSpaceOnUse">
          <stop stopColor="#818cf8" />
          <stop offset="0.45" stopColor="#4f46e5" />
          <stop offset="1" stopColor="#0ea5e9" />
        </linearGradient>
        <linearGradient id={shine} x1="20" y1="0" x2="20" y2="22" gradientUnits="userSpaceOnUse">
          <stop stopColor="#fff" stopOpacity="0.35" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={paper} x1="12" y1="8" x2="28" y2="32" gradientUnits="userSpaceOnUse">
          <stop stopColor="#ffffff" />
          <stop offset="1" stopColor="#e0e7ff" />
        </linearGradient>
      </defs>

      {/* Fond */}
      <rect width="40" height="40" rx="11" fill={`url(#${bg})`} />
      <rect width="40" height="40" rx="11" fill={`url(#${shine})`} />
      <rect x="0.5" y="0.5" width="39" height="39" rx="10.5" stroke="#fff" strokeOpacity="0.22" />

      {/* Feuille arrière (profondeur) */}
      <path d="M15 7.5h7.5l5.5 5.5v13.5a2.5 2.5 0 0 1-2.5 2.5H15a2.5 2.5 0 0 1-2.5-2.5V10A2.5 2.5 0 0 1 15 7.5Z"
        fill="#fff" fillOpacity="0.28" transform="translate(2.2 -1.2) rotate(6 20 18)" />

      {/* Facture */}
      <path d="M13.5 9.5h8.25L28 15.75V29a2.5 2.5 0 0 1-2.5 2.5h-12A2.5 2.5 0 0 1 11 29V12a2.5 2.5 0 0 1 2.5-2.5Z"
        fill={`url(#${paper})`} />
      {/* Coin plié */}
      <path d="M21.75 9.5v4.25a2 2 0 0 0 2 2H28" fill="#c7d2fe" />
      <path d="M21.75 9.5v4.25a2 2 0 0 0 2 2H28" stroke="#a5b4fc" strokeWidth="0.8" strokeLinejoin="round" />

      {/* Lignes de texte */}
      <rect x="14" y="13" width="5" height="1.8" rx="0.9" fill="#6366f1" />
      <rect x="14" y="18" width="10.5" height="1.6" rx="0.8" fill="#c7d2fe" />
      <rect x="14" y="21.5" width="7" height="1.6" rx="0.8" fill="#c7d2fe" />

      {/* Pastille validée */}
      <circle cx="27.5" cy="28.5" r="6.25" fill="#10b981" stroke="#fff" strokeWidth="2" />
      <path d="M24.9 28.6l1.75 1.75 3.4-3.6" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/** Logo complet : pictogramme + nom. */
export function Logo({ size = 36, subtitle, className }: { size?: number; subtitle?: string; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <LogoMark size={size} />
      <span className="leading-none">
        <span className="block text-[17px] font-extrabold tracking-[-0.03em] text-slate-900">
          DV<span className="bg-gradient-to-r from-indigo-600 to-sky-500 bg-clip-text text-transparent">Facture</span>
        </span>
        {subtitle && <span className="block mt-1 text-[10px] font-semibold text-slate-400 tracking-wide">{subtitle}</span>}
      </span>
    </span>
  )
}
