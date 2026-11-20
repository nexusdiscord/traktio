export function tokenRevealAction(revealedToken: string): 'hide' | 'reveal' {
  return revealedToken ? 'hide' : 'reveal'
}
