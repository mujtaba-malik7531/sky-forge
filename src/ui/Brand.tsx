export function BrandMark({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false" className="brand-mark">
      <path
        d="M16 3.5 28.5 27.5h-6.2L16 15.9l-6.3 11.6H3.5L16 3.5Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path d="M16 21.5v6" stroke="#49C5E8" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  )
}

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <span className={`brand ${compact ? 'brand-compact' : ''}`}>
      <BrandMark size={compact ? 26 : 28} />
      <span className="brand-text">
        <span className="brand-word">SkyForge</span>
        {!compact && <span className="brand-sub">Flight simulator</span>}
      </span>
    </span>
  )
}
