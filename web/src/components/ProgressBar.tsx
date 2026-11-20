interface ProgressBarProps {
  value: number
  label?: string
}

export function ProgressBar({ value, label = 'Progres tontonan' }: ProgressBarProps) {
  const percent = Math.min(100, Math.max(0, value))
  return (
    <div
      className="progress-track dashboard-progress"
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
    >
      <span style={{ width: `${percent}%` }} />
    </div>
  )
}
