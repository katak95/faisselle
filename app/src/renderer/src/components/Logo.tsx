import tile from '../../../../build/icons/128x128.png'
import { MARK, MARK_FIT, WORD, WORDMARK_WIDTH } from '../../../shared/logo'

/** The Faisselle mark. */
export function Logo({ size = 28, className = 'text-accent' }: { size?: number; className?: string }) {
  return (
    <svg data-testid="logo" role="img" aria-label="Faisselle" width={size} height={size} viewBox="0 0 100 100" className={`shrink-0 ${className}`}>
      <path fill="currentColor" fillRule="evenodd" transform={MARK_FIT} d={MARK} />
    </svg>
  )
}

/** The mark with the name next to it, as on the website. Sized by its height. */
export function Wordmark({ height = 32 }: { height?: number }) {
  return (
    <svg data-testid="wordmark" role="img" aria-label="Faisselle" height={height} width={(height * WORDMARK_WIDTH) / 80} viewBox={`0 0 ${WORDMARK_WIDTH} 80`} className="shrink-0">
      <path style={{ fill: 'color-mix(in srgb, var(--primary), var(--accent))' }} transform="translate(0 5) scale(.65)" d={MARK} />
      <path className="text-ink" fill="currentColor" transform="translate(82 55) scale(.068 -.068)" d={WORD} />
    </svg>
  )
}

/** The app tile used by the call prompt and its onboarding illustration. */
export function AppIcon({ className }: { className: string }) {
  return <picture className={className}>
    <source media="(prefers-color-scheme: dark)" srcSet="./prompt-icon-dark.png" />
    <img src={tile} alt="" className="size-full" />
  </picture>
}
