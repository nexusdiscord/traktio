import type { Database } from './database'
import type { MediaType } from '../domain/progress'
import type { MetaDetails } from '../metadata/types'

export type StatsPeriod = 'all' | 'year' | 'month'

export interface RatedTitle {
  metaId: string
  type: MediaType
  name: string
  poster: string | null
  year: number | null
  rating: number
}

export interface TopPerson {
  tmdbId: number | null
  name: string
  count: number
}

export interface WatchStats {
  period: StatsPeriod
  totals: {
    titles: number
    movies: number
    series: number
    episodes: number
    inProgress: number
  }
  watchTime: {
    minutes: number
    knownTitles: number
    estimatedTitles: number
  }
  topGenres: Array<{ name: string; count: number; share: number }>
  decades: Array<{ decade: string; count: number }>
  releaseYears: {
    oldest: number | null
    newest: number | null
    average: number | null
  }
  ratings: {
    average: number | null
    ratedCount: number
    top: RatedTitle[]
  }
  activity: {
    currentStreak: number
    longestStreak: number
    busiestMonth: { month: string; count: number } | null
    busiestWeekday: { weekday: string; count: number } | null
    busiestYear: { year: string; count: number } | null
    busiestDate: { date: string; count: number } | null
    mostWatchedMonth: { month: string; count: number } | null
    busiestHour: { hour: number; count: number } | null
    thisMonth: number
  }
  completion: {
    completed: number
    inProgress: number
    rate: number | null
    watchlist: number
    catalogs: number
  }
  topActors: TopPerson[]
  topDirectors: TopPerson[]
  topCreators: TopPerson[]
  weekdayActivity: Array<{ weekday: string; count: number }>
}

interface WatchedRow {
  meta_id: string
  type: MediaType
  video_id: string
  duration_ms: number
  updated_at: string
  name: string | null
  poster: string | null
  release_info: string | null
  rating: number | null
  details_json: string | null
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const
const WEEKDAY_ACTIVITY_ORDER = [
  'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday',
] as const
const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
] as const
const TOP_GENRES_LIMIT = 8
const TOP_RATINGS_LIMIT = 5
const TOP_PEOPLE_LIMIT = 5

function periodStart(period: StatsPeriod, now: Date): string | null {
  if (period === 'all') return null
  const iso = now.toISOString()
  if (period === 'year') return `${iso.slice(0, 4)}-01-01T00:00:00.000Z`
  return `${iso.slice(0, 7)}-01-01T00:00:00.000Z`
}

function parseDetails(json: string | null): Partial<MetaDetails> | null {
  if (!json) return null
  try {
    const value = JSON.parse(json) as unknown
    return typeof value === 'object' && value !== null ? value as Partial<MetaDetails> : null
  } catch {
    return null
  }
}

function releaseYear(row: WatchedRow, details: Partial<MetaDetails> | null): number | null {
  for (const source of [row.release_info, details?.releaseDate]) {
    if (typeof source !== 'string') continue
    const match = source.match(/(?:^|\D)(\d{4})(?:\D|$)/)
    if (match) {
      const year = Number(match[1])
      if (Number.isFinite(year) && year > 1800 && year < 2200) return year
    }
  }
  return null
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

function roundOne(value: number): number {
  return Math.round(value * 10) / 10
}

function dayNumber(day: string): number | null {
  const [year, month, date] = day.split('-').map(Number)
  if (!year || !month || !date) return null
  const time = Date.UTC(year, month - 1, date)
  return Number.isFinite(time) ? time / 86_400_000 : null
}

function formatDay(day: number): string {
  return new Date(day * 86_400_000).toISOString().slice(0, 10)
}

function computeStreaks(days: Set<string>, now: Date) {
  const numbers = [...days]
    .map(dayNumber)
    .filter((day): day is number => day !== null)
    .sort((a, b) => a - b)

  let longest = 0
  let run = 0
  let previous: number | null = null
  for (const day of numbers) {
    run = previous !== null && day === previous + 1 ? run + 1 : 1
    if (run > longest) longest = run
    previous = day
  }

  const today = now.toISOString().slice(0, 10)
  const todayNumber = dayNumber(today)
  let current = 0
  if (todayNumber !== null) {
    const yesterday = formatDay(todayNumber - 1)
    const anchor = days.has(today) ? todayNumber : days.has(yesterday) ? todayNumber - 1 : null
    if (anchor !== null) {
      let cursor = anchor
      while (days.has(formatDay(cursor))) {
        current += 1
        cursor -= 1
      }
    }
  }

  return { currentStreak: current, longestStreak: longest }
}

function busiestKey(counts: Map<string, number>): { key: string; count: number } | null {
  return [...counts.entries()]
    .map(([key, count]) => ({ key, count }))
    .sort((a, b) => b.count - a.count || compareText(a.key, b.key))[0] ?? null
}

function topCounts(counts: Map<string, number>, limit: number): Array<{ name: string; count: number }> {
  return [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || compareText(a.name, b.name))
    .slice(0, limit)
}

function personKey(member: { tmdbId?: number | null; name?: string | null }): string | null {
  const name = member?.name
  if (typeof name !== 'string' || !name) return null
  const tmdbId = member.tmdbId
  return typeof tmdbId === 'number' && Number.isSafeInteger(tmdbId) && tmdbId > 0
    ? `id:${tmdbId}`
    : `name:${name.toLowerCase()}`
}

/** Counts each person once per title, keeping the TMDB id so stats can link to their page. */
function countPeople(
  counts: Map<string, TopPerson>,
  members: Array<{ tmdbId?: number | null; name?: string | null }>,
): void {
  const seen = new Set<string>()
  for (const member of members) {
    const key = personKey(member)
    if (key === null || seen.has(key)) continue
    seen.add(key)
    const existing = counts.get(key)
    if (existing) {
      existing.count += 1
      continue
    }
    const tmdbId = member.tmdbId
    counts.set(key, {
      tmdbId: typeof tmdbId === 'number' && Number.isSafeInteger(tmdbId) && tmdbId > 0 ? tmdbId : null,
      name: member.name as string,
      count: 1,
    })
  }
}

function topPeople(counts: Map<string, TopPerson>, limit: number): TopPerson[] {
  return [...counts.values()]
    .sort((a, b) => b.count - a.count || compareText(a.name, b.name))
    .slice(0, limit)
}

export async function buildStats(
  db: Database,
  tokenId: number,
  period: StatsPeriod,
  now: Date,
): Promise<WatchStats> {
  const start = periodStart(period, now)
  const rows = (start === null
    ? await db.query(`
        SELECT p.meta_id, p.type, p.video_id, p.duration_ms, p.updated_at,
          i.name, i.poster, i.release_info, i.rating, i.details_json
        FROM progress p
        LEFT JOIN items i ON i.meta_id = p.meta_id
        WHERE p.token_id = ? AND p.state = 'watched'
        ORDER BY p.updated_at ASC
      `).all(tokenId)
    : await db.query(`
        SELECT p.meta_id, p.type, p.video_id, p.duration_ms, p.updated_at,
          i.name, i.poster, i.release_info, i.rating, i.details_json
        FROM progress p
        LEFT JOIN items i ON i.meta_id = p.meta_id
        WHERE p.token_id = ? AND p.state = 'watched' AND p.updated_at >= ?
        ORDER BY p.updated_at ASC
      `).all(tokenId, start)) as unknown as WatchedRow[]

  const [inProgressRow, watchlistRow, catalogsRow] = await Promise.all([
    db.query(
      `SELECT COUNT(DISTINCT meta_id) AS count FROM progress WHERE token_id = ? AND state = 'in_progress'`,
    ).get(tokenId) as Promise<{ count: number }>,
    db.query(
      'SELECT COUNT(*) AS count FROM watchlist_items WHERE token_id = ?',
    ).get(tokenId) as Promise<{ count: number }>,
    db.query(
      'SELECT COUNT(*) AS count FROM custom_catalogs WHERE token_id = ?',
    ).get(tokenId) as Promise<{ count: number }>,
  ])
  const inProgress = inProgressRow.count
  const watchlist = watchlistRow.count
  const catalogs = catalogsRow.count

  const detailsCache = new Map<string, Partial<MetaDetails> | null>()
  const detailsFor = (row: WatchedRow): Partial<MetaDetails> | null => {
    if (!detailsCache.has(row.meta_id)) {
      detailsCache.set(row.meta_id, parseDetails(row.details_json))
    }
    return detailsCache.get(row.meta_id) ?? null
  }

  const titles = new Map<string, WatchedRow>()
  for (const row of rows) {
    if (!titles.has(row.meta_id)) titles.set(row.meta_id, row)
  }

  let movies = 0
  let series = 0
  let episodes = 0
  for (const row of titles.values()) {
    if (row.type === 'movie') movies += 1
    else series += 1
  }
  for (const row of rows) {
    if (row.type === 'series') episodes += 1
  }

  let totalMs = 0
  let estimatedTitles = 0
  const knownTitleIds = new Set<string>()
  for (const row of rows) {
    if (row.duration_ms > 0) {
      totalMs += row.duration_ms
      knownTitleIds.add(row.meta_id)
      continue
    }
    const runtime = detailsFor(row)?.runtime
    if (typeof runtime === 'number' && runtime > 0) {
      totalMs += runtime * 60_000
      knownTitleIds.add(row.meta_id)
      estimatedTitles += 1
    }
  }

  const genreCounts = new Map<string, number>()
  const decadeCounts = new Map<number, number>()
  const years: number[] = []
  const rated: RatedTitle[] = []
  const actorCounts = new Map<string, TopPerson>()
  const directorCounts = new Map<string, TopPerson>()
  const creatorCounts = new Map<string, TopPerson>()

  for (const row of titles.values()) {
    const details = detailsFor(row)
    if (details) {
      if (Array.isArray(details.genres)) {
        const seen = new Set<string>()
        for (const genre of details.genres) {
          if (typeof genre !== 'string' || !genre || seen.has(genre)) continue
          seen.add(genre)
          genreCounts.set(genre, (genreCounts.get(genre) ?? 0) + 1)
        }
      }
      if (Array.isArray(details.cast)) {
        countPeople(actorCounts, details.cast)
      }
      if (Array.isArray(details.directors)) {
        const hasCreators = Array.isArray(details.creators)
        // Legacy cached series details stored TMDB created_by entries in `directors`.
        if (!hasCreators && row.type === 'series') {
          countPeople(creatorCounts, details.directors)
        } else {
          countPeople(directorCounts, details.directors)
        }
      }
      if (Array.isArray(details.creators)) {
        countPeople(creatorCounts, details.creators)
      }
    }

    const year = releaseYear(row, details)
    if (year !== null) {
      years.push(year)
      const decade = Math.floor(year / 10) * 10
      decadeCounts.set(decade, (decadeCounts.get(decade) ?? 0) + 1)
    }

    if (typeof row.rating === 'number' && Number.isFinite(row.rating)) {
      rated.push({
        metaId: row.meta_id,
        type: row.type,
        name: row.name ?? row.meta_id,
        poster: row.poster,
        year,
        rating: row.rating,
      })
    }
  }

  const titleCount = titles.size
  const topGenres = topCounts(genreCounts, TOP_GENRES_LIMIT).map((entry) => ({
    ...entry,
    share: titleCount > 0 ? Math.round((entry.count / titleCount) * 100) : 0,
  }))
  const decades = [...decadeCounts.entries()]
    .map(([decade, count]) => ({ decade: `${decade}s`, count }))
    .sort((a, b) => Number.parseInt(a.decade, 10) - Number.parseInt(b.decade, 10))
  const yearsTotal = years.reduce((sum, year) => sum + year, 0)

  const ratedTotal = rated.reduce((sum, entry) => sum + entry.rating, 0)
  const topRated = [...rated]
    .sort((a, b) => b.rating - a.rating || compareText(a.name, b.name))
    .slice(0, TOP_RATINGS_LIMIT)

  const days = new Set<string>()
  const monthCounts = new Map<string, number>()
  const yearCounts = new Map<string, number>()
  const dateCounts = new Map<string, number>()
  const monthOfYearCounts = new Array<number>(MONTHS.length).fill(0)
  const weekdayCounts = new Array<number>(WEEKDAYS.length).fill(0)
  const hourCounts = new Array<number>(24).fill(0)
  const currentMonth = now.toISOString().slice(0, 7)
  let thisMonth = 0
  for (const row of rows) {
    const day = row.updated_at.slice(0, 10)
    if (/^\d{4}-\d{2}-\d{2}$/.test(day)) {
      days.add(day)
      dateCounts.set(day, (dateCounts.get(day) ?? 0) + 1)
    }
    const month = row.updated_at.slice(0, 7)
    if (/^\d{4}-\d{2}$/.test(month)) {
      monthCounts.set(month, (monthCounts.get(month) ?? 0) + 1)
      if (month === currentMonth) thisMonth += 1
      const monthIndex = Number(month.slice(5, 7)) - 1
      if (monthIndex >= 0 && monthIndex < MONTHS.length) {
        monthOfYearCounts[monthIndex]! += 1
      }
    }
    const year = row.updated_at.slice(0, 4)
    if (/^\d{4}$/.test(year)) {
      yearCounts.set(year, (yearCounts.get(year) ?? 0) + 1)
    }
    const time = Date.parse(row.updated_at)
    if (Number.isFinite(time)) {
      const date = new Date(time)
      weekdayCounts[date.getUTCDay()]! += 1
      hourCounts[date.getUTCHours()]! += 1
    }
  }
  const weekdayActivity = WEEKDAY_ACTIVITY_ORDER.map((weekday) => ({
    weekday,
    count: weekdayCounts[WEEKDAYS.indexOf(weekday)] ?? 0,
  }))
  const streaks = computeStreaks(days, now)
  const busiestMonth = [...monthCounts.entries()]
    .map(([month, count]) => ({ month, count }))
    .sort((a, b) => b.count - a.count || compareText(a.month, b.month))[0] ?? null
  const busiestYearEntry = busiestKey(yearCounts)
  const busiestYear = busiestYearEntry
    ? { year: busiestYearEntry.key, count: busiestYearEntry.count }
    : null
  const busiestDateEntry = busiestKey(dateCounts)
  const busiestDate = busiestDateEntry
    ? { date: busiestDateEntry.key, count: busiestDateEntry.count }
    : null

  let busiestWeekday: { weekday: string; count: number } | null = null
  let bestWeekdayCount = 0
  for (let index = 0; index < weekdayCounts.length; index += 1) {
    const count = weekdayCounts[index]!
    if (count > bestWeekdayCount) {
      bestWeekdayCount = count
      busiestWeekday = { weekday: WEEKDAYS[index]!, count }
    }
  }

  let mostWatchedMonth: { month: string; count: number } | null = null
  let bestMonthOfYearCount = 0
  for (let index = 0; index < monthOfYearCounts.length; index += 1) {
    const count = monthOfYearCounts[index]!
    if (count > bestMonthOfYearCount) {
      bestMonthOfYearCount = count
      mostWatchedMonth = { month: MONTHS[index]!, count }
    }
  }

  let busiestHour: { hour: number; count: number } | null = null
  let bestHourCount = 0
  for (let hour = 0; hour < hourCounts.length; hour += 1) {
    const count = hourCounts[hour]!
    if (count > bestHourCount) {
      bestHourCount = count
      busiestHour = { hour, count }
    }
  }

  return {
    period,
    totals: {
      titles: titleCount,
      movies,
      series,
      episodes,
      inProgress,
    },
    watchTime: {
      minutes: Math.round(totalMs / 60_000),
      knownTitles: knownTitleIds.size,
      estimatedTitles,
    },
    topGenres,
    decades,
    releaseYears: {
      oldest: years.length > 0 ? Math.min(...years) : null,
      newest: years.length > 0 ? Math.max(...years) : null,
      average: years.length > 0 ? roundOne(yearsTotal / years.length) : null,
    },
    ratings: {
      average: rated.length > 0 ? roundOne(ratedTotal / rated.length) : null,
      ratedCount: rated.length,
      top: topRated,
    },
    activity: {
      currentStreak: streaks.currentStreak,
      longestStreak: streaks.longestStreak,
      busiestMonth,
      busiestWeekday,
      busiestYear,
      busiestDate,
      mostWatchedMonth,
      busiestHour,
      thisMonth,
    },
    completion: {
      completed: titleCount,
      inProgress,
      rate: titleCount + inProgress > 0
        ? Math.round((titleCount / (titleCount + inProgress)) * 100)
        : null,
      watchlist,
      catalogs,
    },
    topActors: topPeople(actorCounts, TOP_PEOPLE_LIMIT),
    topDirectors: topPeople(directorCounts, TOP_PEOPLE_LIMIT),
    topCreators: topPeople(creatorCounts, TOP_PEOPLE_LIMIT),
    weekdayActivity,
  }
}
