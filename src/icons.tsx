import type { SVGProps } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Calendar,
  Check,
  ChevronDown,
  ClipboardList,
  Clock3,
  Columns3,
  Copy,
  House,
  Info,
  LockKeyhole,
  MessageSquare,
  Phone,
  Radar,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Upload,
  Users,
  Wifi,
  X,
  Zap,
  type LucideIcon,
} from 'lucide-react'

export type IconName =
  | 'radar'
  | 'calendar'
  | 'clipboard'
  | 'chat'
  | 'pipeline'
  | 'chart'
  | 'shield'
  | 'reset'
  | 'arrow'
  | 'chevron'
  | 'close'
  | 'check'
  | 'lock'
  | 'send'
  | 'wifi'
  | 'clock'
  | 'users'
  | 'alert'
  | 'copy'
  | 'bolt'
  | 'info'
  | 'phone'
  | 'home'
  | 'upload'
  | 'sparkles'

const icons: Record<IconName, LucideIcon> = {
  radar: Radar,
  calendar: Calendar,
  clipboard: ClipboardList,
  chat: MessageSquare,
  pipeline: Columns3,
  chart: BarChart3,
  shield: ShieldCheck,
  reset: RotateCcw,
  arrow: ArrowRight,
  chevron: ChevronDown,
  close: X,
  check: Check,
  lock: LockKeyhole,
  send: Send,
  wifi: Wifi,
  clock: Clock3,
  users: Users,
  alert: AlertTriangle,
  copy: Copy,
  bolt: Zap,
  info: Info,
  phone: Phone,
  home: House,
  upload: Upload,
  sparkles: Sparkles,
}

interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'name'> {
  name: IconName
  size?: number
}

export function Icon({ name, size = 18, ...props }: IconProps) {
  const IconComponent = icons[name]

  return (
    <IconComponent
      size={size}
      strokeWidth={1.75}
      aria-hidden="true"
      {...props}
    />
  )
}

export function BrandMark({ size = 38 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 46 46"
      fill="none"
      className="brand-mark"
      aria-hidden="true"
    >
      <path
        fill="currentColor"
        d="M33.685 14.235c1.15-2.094.943-4.28-.668-6.558-2.393-1.933-4.81-2.301-7.202-1.174L22.96 9.265l-2.99-2.647c-1.91-1.196-4.142-.966-6.673.69-2.117 2.21-2.462 4.488-1.036 6.858l2.83-1.864c-.322-.828-.207-1.541.323-2.232.483-.69 1.426-.828 2.83-.368l2.025 1.818-2.048 2.209 2.439 2.485 2.324-2.232 2.232 2.209 2.785-2.624-2.255-1.956 1.633-1.887q1.934-1.035 2.831 0c.76.621.943 1.473.46 2.554l-7.8 8.054-7.778-8.03-2.854 1.863 8.215 8.676-8.283 8.744c-1.312 2.025-1.082 4.349.759 6.926 2.508 1.933 4.81 2.14 6.972.621l2.992-2.646 2.83 2.577c2.67 1.404 5.085 1.058 7.203-1.035l-2.716-1.75c-.943.438-1.91.37-2.923-.206l-1.68-1.887 2.256-1.956-2.762-2.623-2.255 2.209-2.3-2.232-2.463 2.485 2.095 2.209-2.048 1.818c-1.312.69-2.255.713-2.9.138-.759-.644-.874-1.588-.253-2.762l7.778-8.053 7.87 7.961c.667 1.197.483 2.163-.415 2.9l2.715 1.748c1.75-1.748 1.956-3.935.668-6.512l-8.146-8.582z"
      />
      <path
        fill="currentColor"
        d="m34.835 20.356-2.715-2.693-2.578 2.716 2.716 2.623-2.462 2.508 2.37 2.762 2.784-2.762 2.716-2.508-.047-.069c.53-1.105 1.427-1.68 2.67-1.749 1.311.139 1.978.76 2.025 1.75.069.966-.599 1.587-2.025 1.863-1.22-.23-2.117-.851-2.647-1.795l-2.715 2.508c1.91 2.025 3.659 3.037 5.178 2.992 3.129-.138 5.016-1.473 5.614-4.096.69-2.278.115-4.234-1.818-5.868-2.3-1.588-4.763-1.588-7.34-.023zm-18.316-.093-2.6-2.715-2.716 2.67-1.749-1.819c-2.577-1.542-5.04-1.542-7.34.023-1.91 1.611-2.531 3.59-1.841 5.869.62 2.623 2.508 3.957 5.637 4.096l-.184-3.728c-1.427-.276-2.094-.898-2.025-1.864.046-.99.69-1.61 2.025-1.749 1.22.07 2.048.69 2.393 1.818l.046.092c-.345.852-1.173 1.45-2.439 1.68l.184 3.728c1.542.023 3.268-.967 5.224-2.992l2.784 2.762 2.37-2.762-2.485-2.485z"
      />
    </svg>
  )
}
