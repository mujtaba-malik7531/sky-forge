import type { CSSProperties, ReactNode } from 'react'

export interface IconProps {
  size?: number
  className?: string
  style?: CSSProperties
  strokeWidth?: number
}

function Svg({ size = 20, className, style, strokeWidth = 1.6, children }: IconProps & { children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      style={style}
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  )
}

export const IconPlane = (p: IconProps) => (
  <Svg {...p}>
    <path d="M21 12c0 .9-2.4 1.7-5.2 1.7l-3 4.8h-1.6l1.1-4.8H8.4L6.8 16H5.5l.6-4-3.1-.6V10l3.1-.6-.6-4h1.3l1.6 2.3h3.9L11.2 3h1.6l3 4.8C18.6 8 21 8.7 21 9.6v2.4Z" />
  </Svg>
)

export const IconJet = (p: IconProps) => (
  <Svg {...p}>
    <path d="M22 12c0 .7-2.2 1.3-5.5 1.4L13 17.5h-2l1.3-4.3H8.5L6.6 16H5l.8-3.9H3.2v-.9H5.8L5 7.5h1.6l1.9 2.8h3.8l-1.3-4h2l3.5 4.1C19.8 10.6 22 11.2 22 12Z" />
    <path d="M4 10.6h2.4M4 13.6h2.4M17.6 9.2l2.4-1.8M17.8 14.8l2.2 1.6" />
  </Svg>
)

export const IconFighter = (p: IconProps) => (
  <Svg {...p}>
    <path d="M22 12.1c0 .5-1.6.9-4.3 1.1l-3.4 3.1h-1.5l1.1-3.1H9.1L7.4 15.5H6l.7-2.9L4 11.8l2.7-.8L7.4 8H8.8l1.7 2.3h4.8l-1.1-3.2h1.5l3.4 3.1c2.6.2 2.9.7 2.9 1.9Z" />
  </Svg>
)

export const IconGauge = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 15a8 8 0 1 1 16 0" />
    <path d="M12 15l3.6-4.2" />
    <circle cx="12" cy="15" r="1.3" />
    <path d="M5 18.5h14" />
  </Svg>
)

export const IconCompass = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M15.5 8.5l-2 5-5 2 2-5 5-2Z" />
  </Svg>
)

export const IconCloud = (p: IconProps) => (
  <Svg {...p}>
    <path d="M7 18a4 4 0 0 1-.4-8 5.4 5.4 0 0 1 10.4 1.2A3.4 3.4 0 0 1 16.6 18H7Z" />
  </Svg>
)

export const IconCloudRain = (p: IconProps) => (
  <Svg {...p}>
    <path d="M7 15a4 4 0 0 1-.4-8 5.4 5.4 0 0 1 10.4 1.2A3.4 3.4 0 0 1 16.6 15H7Z" />
    <path d="M8.5 18.2l-.8 2M12.2 18.2l-.8 2M15.9 18.2l-.8 2" />
  </Svg>
)

export const IconStorm = (p: IconProps) => (
  <Svg {...p}>
    <path d="M7 14.5a4 4 0 0 1-.4-8 5.4 5.4 0 0 1 10.4 1.2A3.4 3.4 0 0 1 16.6 14.5H7Z" />
    <path d="M12.5 14.5l-2 3.4h2.6l-1.8 3.4" />
  </Svg>
)

export const IconFog = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 9h11M7 13h13M4 17h12M17 9h3M4 5h8" />
  </Svg>
)

export const IconSun = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2.5v2.2M12 19.3v2.2M4.6 4.6l1.6 1.6M17.8 17.8l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.6 19.4l1.6-1.6M17.8 6.2l1.6-1.6" />
  </Svg>
)

export const IconMoon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M19.5 14.2A8 8 0 0 1 9.8 4.5a8 8 0 1 0 9.7 9.7Z" />
  </Svg>
)

export const IconWind = (p: IconProps) => (
  <Svg {...p}>
    <path d="M3 8h11a2.5 2.5 0 1 0-2.4-3.2M3 12h16a2.5 2.5 0 1 1-2.4 3.2M3 16h7a2 2 0 1 1-1.8 2.8" />
  </Svg>
)

export const IconPin = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 21s6.5-5.6 6.5-11a6.5 6.5 0 1 0-13 0c0 5.4 6.5 11 6.5 11Z" />
    <circle cx="12" cy="10" r="2.3" />
  </Svg>
)

export const IconRunway = (p: IconProps) => (
  <Svg {...p}>
    <path d="M8 3h8l3 18H5L8 3Z" />
    <path d="M12 6.5v2.5M12 11v2.5M12 15.5V18" />
  </Svg>
)

export const IconPlay = (p: IconProps) => (
  <Svg {...p}>
    <path d="M7.5 4.8v14.4L19 12 7.5 4.8Z" fill="currentColor" stroke="none" />
  </Svg>
)

export const IconArrowRight = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 12h15M13 6l6 6-6 6" />
  </Svg>
)

export const IconArrowLeft = (p: IconProps) => (
  <Svg {...p}>
    <path d="M20 12H5M11 6l-6 6 6 6" />
  </Svg>
)

export const IconSettings = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
    <circle cx="15" cy="7" r="2.2" />
    <circle cx="9" cy="17" r="2.2" />
  </Svg>
)

export const IconPause = (p: IconProps) => (
  <Svg {...p}>
    <path d="M8.5 5v14M15.5 5v14" strokeWidth={2.2} />
  </Svg>
)

export const IconClose = (p: IconProps) => (
  <Svg {...p}>
    <path d="M6 6l12 12M18 6L6 18" />
  </Svg>
)

export const IconCamera = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 8.5a2 2 0 0 1 2-2h2l1.2-2h5.6L16 6.5h2a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8Z" />
    <circle cx="12" cy="12.5" r="3.2" />
  </Svg>
)

export const IconCheck = (p: IconProps) => (
  <Svg {...p}>
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </Svg>
)

export const IconStar = ({ size = 20, className, style, filled = true }: IconProps & { filled?: boolean }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" className={className} style={style} aria-hidden="true" focusable="false">
    <path
      d="M12 3.2l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17.2l-5.4 2.9 1-6.1L3.2 9.7l6.1-.9L12 3.2Z"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={1.4}
      strokeLinejoin="round"
    />
  </svg>
)

export const IconReset = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4.5 12a7.5 7.5 0 1 0 2.3-5.4" />
    <path d="M4 4.5v4.2h4.2" />
  </Svg>
)

export const IconEye = (p: IconProps) => (
  <Svg {...p}>
    <path d="M2.5 12S6 5.8 12 5.8 21.5 12 21.5 12 18 18.2 12 18.2 2.5 12 2.5 12Z" />
    <circle cx="12" cy="12" r="3" />
  </Svg>
)

export const IconHelp = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M9.4 9.3a2.7 2.7 0 1 1 3.9 2.4c-.8.5-1.3 1-1.3 2" />
    <circle cx="12" cy="17" r="0.9" fill="currentColor" stroke="none" />
  </Svg>
)

export const IconVolume = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4Z" />
    <path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" />
  </Svg>
)

export const IconMonitor = (p: IconProps) => (
  <Svg {...p}>
    <rect x="3.5" y="4.5" width="17" height="11.5" rx="1.8" />
    <path d="M9 20h6M12 16v4" />
  </Svg>
)

export const IconKeyboard = (p: IconProps) => (
  <Svg {...p}>
    <rect x="2.8" y="6" width="18.4" height="12" rx="2" />
    <path d="M6.5 10h.01M10 10h.01M13.5 10h.01M17 10h.01M6.5 13.2h.01M17.5 13.2h.01M9.5 14.5h5" />
  </Svg>
)

export const IconFlame = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 21c3.6 0 6-2.4 6-5.8 0-2.6-1.4-4.3-3.1-5.7.2 1.6-.5 2.7-1.5 3.3.3-3.5-1.3-6.6-4.3-8.8.1 2.8-1.4 4.6-2.5 6.6-.6 1.1-.9 2.3-.9 3.6C5.7 18 8.4 21 12 21Z" />
  </Svg>
)

export const IconTrophy = (p: IconProps) => (
  <Svg {...p}>
    <path d="M7.5 4.5h9v5a4.5 4.5 0 0 1-9 0v-5Z" />
    <path d="M7.5 6H4.5v1.8A3.2 3.2 0 0 0 7.7 11M16.5 6h3v1.8A3.2 3.2 0 0 1 16.3 11M12 14v4M8.5 20h7M9.5 18h5" />
  </Svg>
)

export const IconCap = (p: IconProps) => (
  <Svg {...p}>
    <path d="M2.8 9.5L12 5.5l9.2 4-9.2 4-9.2-4Z" />
    <path d="M6.5 11.4v4.2c1.4 1.5 3.4 2.2 5.5 2.2s4.1-.7 5.5-2.2v-4.2M21.2 9.5v5" />
  </Svg>
)

export const IconFlag = (p: IconProps) => (
  <Svg {...p}>
    <path d="M6 21V4M6 4.5h11l-2.4 3.6L17 12H6" />
  </Svg>
)

export const IconNavigation = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 3l6.5 17-6.5-4-6.5 4L12 3Z" />
  </Svg>
)

export const IconShield = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 3l7 2.8v5.4c0 4.4-2.9 8.1-7 9.8-4.1-1.7-7-5.4-7-9.8V5.8L12 3Z" />
    <path d="M9 12l2.2 2.2L15.2 10" />
  </Svg>
)

export const IconAlert = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 4l9 15.5H3L12 4Z" />
    <path d="M12 10v4M12 16.8v.2" />
  </Svg>
)

export const IconChevron = (p: IconProps) => (
  <Svg {...p}>
    <path d="M9 6l6 6-6 6" />
  </Svg>
)

export const IconClock = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="8.6" />
    <path d="M12 7.4V12l3.1 2" />
  </Svg>
)

export const IconThermo = (p: IconProps) => (
  <Svg {...p}>
    <path d="M10 13.5V6a2 2 0 1 1 4 0v7.5a4 4 0 1 1-4 0Z" />
    <path d="M12 10v6" />
  </Svg>
)
