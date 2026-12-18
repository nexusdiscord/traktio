function tenPointScore(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || value > 10) return null
  return value
}

export function averageEpisodeRating(video: {
  rating?: number | null
  imdbRating?: number | null
}): number | null {
  const values: number[] = []
  const tmdb = tenPointScore(video.rating)
  const imdb = tenPointScore(video.imdbRating)
  if (tmdb !== null) values.push(tmdb)
  if (imdb !== null) values.push(imdb)
  if (values.length === 0) return null
  const average = values.reduce((total, score) => total + score, 0) / values.length
  return Math.round(average * 10) / 10
}
