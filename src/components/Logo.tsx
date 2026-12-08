interface LogoProps {
  size?: number
  className?: string
}

export function Logo({ size = 32, className }: LogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="lg-shield" x1="8" y1="4" x2="40" y2="44" gradientUnits="userSpaceOnUse">
          <stop stopColor="#c4b5fd" />
          <stop offset="0.55" stopColor="#a78bfa" />
          <stop offset="1" stopColor="#7c3aed" />
        </linearGradient>
        <linearGradient id="lg-glow" x1="24" y1="0" x2="24" y2="48" gradientUnits="userSpaceOnUse">
          <stop stopColor="#8b5cf6" stopOpacity="0.45" />
          <stop offset="1" stopColor="#8b5cf6" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect x="4" y="8" width="40" height="32" rx="8" fill="url(#lg-glow)" />
      <path
        d="M24 6 38 12v13c0 9.2-6 14.6-14 17-8-2.4-14-7.8-14-17V12L24 6Z"
        fill="rgba(14,14,20,0.9)"
        stroke="url(#lg-shield)"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <path d="M17.5 24l4.5 4.5 9-9" stroke="url(#lg-shield)" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="24" cy="30.5" r="1.6" fill="#c4b5fd" />
      <path d="M24 24.5v4.2" stroke="#c4b5fd" strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}
