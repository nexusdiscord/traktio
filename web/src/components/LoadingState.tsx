export function LoadingState({ label }: { label: string }) {
  return (
    <div className="centered-state">
      <div className="spinner" />
      <p>{label}</p>
    </div>
  )
}
