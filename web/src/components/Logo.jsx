export default function Logo({ size = 38 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      className="logo-svg"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="asw-g" x1="8" y1="6" x2="56" y2="58" gradientUnits="userSpaceOnUse">
          <stop stopColor="#C4B5FD" />
          <stop offset="0.55" stopColor="#7C5CFF" />
          <stop offset="1" stopColor="#22D3EE" />
        </linearGradient>
        <radialGradient
          id="asw-glow"
          cx="0"
          cy="0"
          r="1"
          gradientTransform="translate(32 30) rotate(90) scale(28)"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#7C5CFF" stopOpacity="0.35" />
          <stop offset="1" stopColor="#7C5CFF" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="32" cy="32" r="30" fill="url(#asw-glow)" />
      <path
        d="M32 6 54.5 19v26L32 58 9.5 45V19L32 6Z"
        stroke="url(#asw-g)"
        strokeWidth="2.5"
        fill="rgba(37,211,102,0.06)"
      />
      <path
        d="M22 24h20a4 4 0 0 1 4 4v8a4 4 0 0 1-4 4H33l-7 6v-6h-4a4 4 0 0 1-4-4v-8a4 4 0 0 1 4-4Z"
        fill="url(#asw-g)"
      />
      <circle cx="32" cy="32" r="2.6" fill="#0B0618" />
      <circle cx="52" cy="14" r="2.2" fill="#22D3EE" />
    </svg>
  )
}
