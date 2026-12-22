import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type ReactNode,
} from 'react'
import Sortable from 'sortablejs'
import {
  api,
  PasswordRequiredError,
  type StatsPeriod,
  type WatchStats,
} from '../api'
import { MainNav } from '../components/MainNav'
import { LoadingState } from '../components/LoadingState'

interface StatsProps {
  navigate: (path: string) => void
}

interface StatsHeaderProps {
  onNavigate?: (path: string) => void
}

function StatsHeader({ onNavigate }: StatsHeaderProps) {
  return (
    <header className="topbar dashboard-topbar">
      <MainNav navigate={onNavigate} active="stats" />
    </header>
  )
}

const PERIOD_OPTIONS: Array<{ value: StatsPeriod; label: string }> = [
  { value: 'all', label: 'All time' },
  { value: 'year', label: 'This year' },
  { value: 'month', label: 'This month' },
]

function formatWatchTime(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return '0m'
  const total = Math.round(minutes)
  const hours = Math.floor(total / 60)
  const mins = total % 60
  if (hours <= 0) return `${mins}m`
  if (mins === 0) return `${hours}h`
  return `${hours}h ${mins}m`
}

function formatDays(count: number): string {
  return `${count} ${count === 1 ? 'day' : 'days'}`
}

function formatRating(value: number | null): string {
  return value === null ? '—' : value.toFixed(1)
}

function formatYear(value: number | null): string {
  if (value === null) return '—'
  return Number.isInteger(value) ? `${value}` : value.toFixed(1)
}

function formatHour(hour: number): string {
  return `${String(hour).padStart(2, '0')}:00`
}

const PERIOD_CONTEXT: Record<StatsPeriod, string> = {
  all: 'All time',
  year: 'This year',
  month: 'This month',
}

function barHeight(count: number, max: number): string {
  if (count <= 0) return '0%'
  return `${Math.max(6, Math.round((count / Math.max(1, max)) * 100))}%`
}

function barWidth(count: number, max: number): string {
  return `${Math.max(4, Math.round((count / Math.max(1, max)) * 100))}%`
}

export type StatsCardId =
  | 'weekday'
  | 'watchTime'
  | 'titles'
  | 'genres'
  | 'decades'
  | 'ratings'
  | 'activity'
  | 'completion'
  | 'actors'
  | 'directors'
  | 'creators'

export const DEFAULT_STATS_CARD_ORDER: StatsCardId[] = [
  'weekday',
  'watchTime',
  'titles',
  'genres',
  'decades',
  'ratings',
  'activity',
  'completion',
  'actors',
  'directors',
  'creators',
]

export type StatsCardColumn = StatsCardId[]

const STATS_LAYOUT_KEY = 'traktio.stats.cardOrder'
const STATS_COLUMN_COUNT_KEY = 'traktio.stats.columnCount'
export const STATS_COLUMN_COUNTS = [1, 2, 3] as const
export type StatsColumnCount = typeof STATS_COLUMN_COUNTS[number]
export const DEFAULT_STATS_COLUMN_COUNT: StatsColumnCount = 3

function isStatsCardId(value: unknown): value is StatsCardId {
  return typeof value === 'string' && (DEFAULT_STATS_CARD_ORDER as string[]).includes(value)
}

function uniqueCardIds(value: unknown): StatsCardId[] {
  const valid: StatsCardId[] = []
  if (Array.isArray(value)) {
    for (const entry of value) {
      if (isStatsCardId(entry) && !valid.includes(entry)) valid.push(entry)
    }
  }
  return valid
}

export function normalizeStatsCardOrder(value: unknown): StatsCardId[] {
  const valid = uniqueCardIds(value)
  for (const id of DEFAULT_STATS_CARD_ORDER) {
    if (!valid.includes(id)) valid.push(id)
  }
  return valid
}

export function distributeStatsCards(order: StatsCardId[], columnCount: number): StatsCardColumn[] {
  const count = clampColumnCount(columnCount)
  const columns: StatsCardColumn[] = Array.from({ length: count }, () => [])
  const normalized = normalizeStatsCardOrder(order)
  normalized.forEach((id, index) => {
    columns[index % count]!.push(id)
  })
  return columns
}

export function normalizeStatsColumns(
  value: unknown,
  columnCount: number,
): StatsCardColumn[] {
  const count = clampColumnCount(columnCount)
  let parsed: unknown = value
  if (typeof value === 'string') {
    try {
      parsed = JSON.parse(value)
    } catch {
      parsed = null
    }
  }
  let source: unknown[] | null = null
  if (Array.isArray(parsed)) {
    source = parsed.some(Array.isArray) ? parsed : null
  } else if (
    parsed !== null &&
    typeof parsed === 'object' &&
    Array.isArray((parsed as { columns?: unknown }).columns)
  ) {
    source = (parsed as { columns: unknown[] }).columns
    if (source.some(Array.isArray)) source = source
    else source = null
  }
  if (source !== null) {
    const columns: StatsCardColumn[] = Array.from({ length: count }, () => [])
    const seen: StatsCardId[] = []
    source.forEach((column, columnIndex) => {
      const ids = uniqueCardIds(column)
      const target = columns[Math.min(columnIndex, count - 1)]!
      for (const id of ids) {
        if (seen.includes(id)) continue
        seen.push(id)
        target.push(id)
      }
    })
    for (const id of DEFAULT_STATS_CARD_ORDER) {
      if (!seen.includes(id)) columns[0]!.push(id)
    }
    return columns
  }
  return distributeStatsCards(normalizeStatsCardOrder(parsed), count)
}

export function clampColumnCount(value: unknown): StatsColumnCount {
  const number = typeof value === 'string' ? Number(value) : value
  return number === 1 || number === 2 || number === 3
    ? number
    : DEFAULT_STATS_COLUMN_COUNT
}

export function moveCardBetweenColumns(
  columns: StatsCardColumn[],
  fromColumn: number,
  toColumn: number,
  oldIndex: number,
  newIndex: number,
): StatsCardColumn[] {
  if (fromColumn < 0 || fromColumn >= columns.length) return columns
  if (toColumn < 0 || toColumn >= columns.length) return columns
  const source = columns[fromColumn]!
  if (oldIndex < 0 || oldIndex >= source.length) return columns
  if (newIndex < 0) return columns
  if (fromColumn === toColumn) {
    if (oldIndex === newIndex || newIndex >= source.length) return columns
  } else if (newIndex > columns[toColumn]!.length) {
    return columns
  }
  const next = columns.map((column) => [...column])
  const [moved] = next[fromColumn]!.splice(oldIndex, 1)
  if (!moved) return columns
  next[toColumn]!.splice(newIndex, 0, moved)
  return next
}

export const STATS_SORTABLE_GROUP = 'stats-cards'

export const STATS_SORTABLE_OPTIONS = {
  handle: '.stats-drag-handle',
  draggable: '.stats-card',
  group: STATS_SORTABLE_GROUP,
  animation: 180,
  forceFallback: true,
  fallbackOnBody: true,
  fallbackTolerance: 4,
  emptyInsertThreshold: 24,
  ghostClass: 'is-dragging',
  dragClass: 'is-dragging-preview',
} as const

function readStoredColumnCount(): StatsColumnCount {
  if (typeof window === 'undefined') return DEFAULT_STATS_COLUMN_COUNT
  try {
    const raw = window.localStorage.getItem(STATS_COLUMN_COUNT_KEY)
    return clampColumnCount(Number(raw))
  } catch {
    return DEFAULT_STATS_COLUMN_COUNT
  }
}

function storeColumnCount(count: StatsColumnCount) {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(STATS_COLUMN_COUNT_KEY, String(count))
  } catch {
    // Ignore storage failures (private mode, quota, disabled storage).
  }
}

function readStoredCardColumns(columnCount: StatsColumnCount): StatsCardColumn[] {
  if (typeof window === 'undefined') {
    return distributeStatsCards(DEFAULT_STATS_CARD_ORDER, columnCount)
  }
  try {
    const raw = window.localStorage.getItem(STATS_LAYOUT_KEY)
    if (!raw) return distributeStatsCards(DEFAULT_STATS_CARD_ORDER, columnCount)
    return normalizeStatsColumns(JSON.parse(raw), columnCount)
  } catch {
    return distributeStatsCards(DEFAULT_STATS_CARD_ORDER, columnCount)
  }
}

function storeCardColumns(columns: StatsCardColumn[]) {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(STATS_LAYOUT_KEY, JSON.stringify({ columns }))
  } catch {
    // Ignore storage failures (private mode, quota, disabled storage).
  }
}

function WeekdayActivityContent({ stats }: { stats: WatchStats }) {
  const weekdays = stats.weekdayActivity
  const maxWeekday = Math.max(1, ...weekdays.map((day) => day.count))
  const weekdayTotal = weekdays.reduce((sum, day) => sum + day.count, 0)
  const context = PERIOD_CONTEXT[stats.period]

  return (
    <>
      <span className="card-kicker">WEEKLY</span>
      <div className="weekday-activity-heading">
        <h2 className="stats-card-title">Activity by weekday</h2>
        <p className="stats-sub">{weekdayTotal} watched · {context}</p>
      </div>
      <div
        className="weekday-chart"
        role="img"
        aria-label={`Watched activity by weekday: ${weekdayTotal} watched, ${context}`}
      >
        {weekdays.map((day) => (
          <div className="weekday-bar-column" key={day.weekday}>
            <div className="weekday-bar-track">
              <span
                className="weekday-bar-fill"
                style={{ height: barHeight(day.count, maxWeekday) }}
                title={`${day.weekday}: ${day.count} watched`}
              />
            </div>
            <span className="weekday-bar-label">{day.weekday.slice(0, 3)}</span>
          </div>
        ))}
      </div>
    </>
  )
}

interface StatsCardProps {
  id: StatsCardId
  className?: string
  children: ReactNode
}

function StatsCard({
  id,
  className = '',
  children,
}: StatsCardProps) {
  const classes = [
    'stats-card',
    className,
  ].filter(Boolean).join(' ')

  return (
    <article
      className={classes}
      data-stats-card={id}
    >
      <span
        className="stats-drag-handle"
        aria-hidden="true"
        title="Drag to reorder"
      >
        ⠿
      </span>
      {children}
    </article>
  )
}

function StatsLink({
  href,
  onNavigate,
  children,
}: {
  href: string
  onNavigate?: (path: string) => void
  children: ReactNode
}) {
  return (
    <a
      className="stats-link"
      href={href}
      onClick={(event) => {
        if (!onNavigate) return
        event.preventDefault()
        onNavigate(href)
      }}
    >
      {children}
    </a>
  )
}

function StatsCards({ stats, onNavigate }: { stats: WatchStats; onNavigate?: (path: string) => void }) {
  const [columnCount, setColumnCount] = useState<StatsColumnCount>(readStoredColumnCount)
  const [columns, setColumns] = useState<StatsCardColumn[]>(() => readStoredCardColumns(columnCount))
  const columnsRef = useRef(columns)
  columnsRef.current = columns
  const maxGenre = Math.max(1, ...stats.topGenres.map((genre) => genre.count))
  const maxDecade = Math.max(1, ...stats.decades.map((decade) => decade.count))
  const maxActor = Math.max(1, ...stats.topActors.map((actor) => actor.count))
  const maxDirector = Math.max(1, ...stats.topDirectors.map((director) => director.count))
  const maxCreator = Math.max(1, ...stats.topCreators.map((creator) => creator.count))
  const movieShare = stats.totals.titles > 0
    ? Math.round((stats.totals.movies / stats.totals.titles) * 100)
    : 0

  const cardContents: Record<StatsCardId, { className?: string; content: ReactNode }> = {
    weekday: {
      className: 'weekday-activity-card',
      content: <WeekdayActivityContent stats={stats} />,
    },
    watchTime: {
      content: (
        <>
          <span className="card-kicker">ESTIMATED</span>
          <h2 className="stats-card-title">Total watch time</h2>
          <p className="stats-big">{formatWatchTime(stats.watchTime.minutes)}</p>
          <p className="stats-sub">
            {stats.watchTime.knownTitles} of {stats.totals.titles} titles had a known runtime
            {stats.watchTime.estimatedTitles > 0
              ? ` · ${stats.watchTime.estimatedTitles} estimated from metadata`
              : ''}
          </p>
        </>
      ),
    },
    titles: {
      content: (
        <>
          <span className="card-kicker">COUNTS</span>
          <h2 className="stats-card-title">Titles watched</h2>
          <p className="stats-big">{stats.totals.titles}</p>
          <dl className="stats-facts">
            <div><dt>Movies</dt><dd>{stats.totals.movies}</dd></div>
            <div><dt>Series</dt><dd>{stats.totals.series}</dd></div>
            <div><dt>Episodes</dt><dd>{stats.totals.episodes}</dd></div>
            <div><dt>In progress</dt><dd>{stats.totals.inProgress}</dd></div>
          </dl>
          <div className="stats-split">
            <div className="stats-split-bar" aria-hidden="true">
              <span className="stats-split-movie" style={{ width: `${movieShare}%` }} />
            </div>
            <p className="stats-sub">Movie vs series</p>
          </div>
        </>
      ),
    },
    genres: {
      content: (
        <>
          <span className="card-kicker">TASTE</span>
          <h2 className="stats-card-title">Top genres</h2>
          {stats.topGenres.length === 0 ? (
            <p className="stats-empty">No genre data yet.</p>
          ) : (
            <ul className="stats-bar-list">
              {stats.topGenres.map((genre) => (
                <li className="stats-bar-row" key={genre.name}>
                  <div className="stats-bar-label">
                    <span title={genre.name}>{genre.name}</span>
                    <span className="stats-bar-value">{genre.count} · {genre.share}%</span>
                  </div>
                  <div className="stats-bar-track">
                    <span className="stats-bar-fill" style={{ width: barWidth(genre.count, maxGenre) }} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      ),
    },
    decades: {
      content: (
        <>
          <span className="card-kicker">ERA</span>
          <h2 className="stats-card-title">Release decades</h2>
          {stats.decades.length === 0 ? (
            <p className="stats-empty">No release years yet.</p>
          ) : (
            <ul className="stats-bar-list">
              {stats.decades.map((entry) => (
                <li className="stats-bar-row" key={entry.decade}>
                  <div className="stats-bar-label">
                    <span>{entry.decade}</span>
                    <span className="stats-bar-value">{entry.count}</span>
                  </div>
                  <div className="stats-bar-track">
                    <span className="stats-bar-fill" style={{ width: barWidth(entry.count, maxDecade) }} />
                  </div>
                </li>
              ))}
            </ul>
          )}
          <dl className="stats-years">
            <div><dt>Oldest</dt><dd>{formatYear(stats.releaseYears.oldest)}</dd></div>
            <div><dt>Newest</dt><dd>{formatYear(stats.releaseYears.newest)}</dd></div>
            <div><dt>Average</dt><dd>{formatYear(stats.releaseYears.average)}</dd></div>
          </dl>
        </>
      ),
    },
    ratings: {
      content: (
        <>
          <span className="card-kicker">TMDB</span>
          <h2 className="stats-card-title">Ratings</h2>
          <p className="stats-big">{formatRating(stats.ratings.average)}</p>
          <p className="stats-sub">{stats.ratings.ratedCount} rated titles</p>
          {stats.ratings.top.length > 0 && (
            <ol className="stats-list">
              {stats.ratings.top.map((entry) => (
                <li key={`${entry.type}:${entry.metaId}`}>
                  <span
                    className="stats-list-name"
                    title={`${entry.name}${entry.year !== null ? ` (${entry.year})` : ''}`}
                  >
                    <StatsLink
                      href={`/title/${entry.type}/${encodeURIComponent(entry.metaId)}`}
                      onNavigate={onNavigate}
                    >
                      {entry.name}
                    </StatsLink>
                    {entry.year !== null ? ` (${entry.year})` : ''}
                  </span>
                  <strong className="stats-list-value">{entry.rating.toFixed(1)}</strong>
                </li>
              ))}
            </ol>
          )}
        </>
      ),
    },
    activity: {
      content: (
        <>
          <span className="card-kicker">HABITS</span>
          <h2 className="stats-card-title">Activity</h2>
          <dl className="stats-facts">
            <div><dt>Current streak</dt><dd>{formatDays(stats.activity.currentStreak)}</dd></div>
            <div><dt>Longest streak</dt><dd>{formatDays(stats.activity.longestStreak)}</dd></div>
            <div>
              <dt>Busiest month</dt>
              <dd>
                {stats.activity.busiestMonth
                  ? `${stats.activity.busiestMonth.month} · ${stats.activity.busiestMonth.count}`
                  : '—'}
              </dd>
            </div>
            <div>
              <dt>Most watched month</dt>
              <dd>
                {stats.activity.mostWatchedMonth
                  ? `${stats.activity.mostWatchedMonth.month} · ${stats.activity.mostWatchedMonth.count}`
                  : '—'}
              </dd>
            </div>
            <div>
              <dt>Busiest weekday</dt>
              <dd>
                {stats.activity.busiestWeekday
                  ? `${stats.activity.busiestWeekday.weekday} · ${stats.activity.busiestWeekday.count}`
                  : '—'}
              </dd>
            </div>
            <div>
              <dt>Busiest date</dt>
              <dd>
                {stats.activity.busiestDate
                  ? `${stats.activity.busiestDate.date} · ${stats.activity.busiestDate.count}`
                  : '—'}
              </dd>
            </div>
            <div>
              <dt>Busiest year</dt>
              <dd>
                {stats.activity.busiestYear
                  ? `${stats.activity.busiestYear.year} · ${stats.activity.busiestYear.count}`
                  : '—'}
              </dd>
            </div>
            <div>
              <dt>Busiest hour (UTC)</dt>
              <dd>
                {stats.activity.busiestHour
                  ? `${formatHour(stats.activity.busiestHour.hour)} · ${stats.activity.busiestHour.count}`
                  : '—'}
              </dd>
            </div>
            <div><dt>This month</dt><dd>{stats.activity.thisMonth}</dd></div>
          </dl>
        </>
      ),
    },
    completion: {
      content: (
        <>
          <span className="card-kicker">PROGRESS</span>
          <h2 className="stats-card-title">Completion</h2>
          <p className="stats-big">
            {stats.completion.rate === null ? '—' : `${stats.completion.rate}%`}
          </p>
          <p className="stats-sub">Completed vs in progress</p>
          <dl className="stats-facts">
            <div><dt>Completed</dt><dd>{stats.completion.completed}</dd></div>
            <div><dt>In progress</dt><dd>{stats.completion.inProgress}</dd></div>
            <div><dt>Watchlist</dt><dd>{stats.completion.watchlist}</dd></div>
            <div><dt>Catalogs</dt><dd>{stats.completion.catalogs}</dd></div>
          </dl>
        </>
      ),
    },
    actors: {
      content: (
        <>
          <span className="card-kicker">PEOPLE</span>
          <h2 className="stats-card-title">Top actors</h2>
          {stats.topActors.length === 0 ? (
            <p className="stats-empty">No cast data yet.</p>
          ) : (
            <ul className="stats-bar-list">
              {stats.topActors.map((actor) => (
                <li className="stats-bar-row" key={actor.tmdbId ?? actor.name}>
                  <div className="stats-bar-label">
                    <span title={actor.name}>
                      {actor.tmdbId
                        ? <StatsLink
                            href={`/person/${actor.tmdbId}?tab=filmography`}
                            onNavigate={onNavigate}
                          >
                            {actor.name}
                          </StatsLink>
                        : actor.name}
                    </span>
                    <span className="stats-bar-value">{actor.count}</span>
                  </div>
                  <div className="stats-bar-track">
                    <span className="stats-bar-fill" style={{ width: barWidth(actor.count, maxActor) }} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      ),
    },
    directors: {
      content: (
        <>
          <span className="card-kicker">CREW</span>
          <h2 className="stats-card-title">Top directors</h2>
          {stats.topDirectors.length === 0 ? (
            <p className="stats-empty">No director data yet.</p>
          ) : (
            <ul className="stats-bar-list">
              {stats.topDirectors.map((director) => (
                <li className="stats-bar-row" key={director.tmdbId ?? director.name}>
                  <div className="stats-bar-label">
                    <span title={director.name}>
                      {director.tmdbId
                        ? <StatsLink
                            href={`/person/${director.tmdbId}?tab=directed`}
                            onNavigate={onNavigate}
                          >
                            {director.name}
                          </StatsLink>
                        : director.name}
                    </span>
                    <span className="stats-bar-value">{director.count}</span>
                  </div>
                  <div className="stats-bar-track">
                    <span
                      className="stats-bar-fill"
                      style={{ width: barWidth(director.count, maxDirector) }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      ),
    },
    creators: {
      content: (
        <>
          <span className="card-kicker">CREW</span>
          <h2 className="stats-card-title">Top creators</h2>
          {stats.topCreators.length === 0 ? (
            <p className="stats-empty">No creator data yet.</p>
          ) : (
            <ul className="stats-bar-list">
              {stats.topCreators.map((creator) => (
                <li className="stats-bar-row" key={creator.tmdbId ?? creator.name}>
                  <div className="stats-bar-label">
                    <span title={creator.name}>
                      {creator.tmdbId
                        ? <StatsLink
                            href={`/person/${creator.tmdbId}?tab=created`}
                            onNavigate={onNavigate}
                          >
                            {creator.name}
                          </StatsLink>
                        : creator.name}
                    </span>
                    <span className="stats-bar-value">{creator.count}</span>
                  </div>
                  <div className="stats-bar-track">
                    <span
                      className="stats-bar-fill"
                      style={{ width: barWidth(creator.count, maxCreator) }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      ),
    },
  }

  useEffect(() => {
    const grids = Array.from(document.querySelectorAll<HTMLElement>('.stats-column'))
    if (grids.length === 0) return
    const sortables = grids.map((grid) => {
      const columnIndex = Number(grid.dataset.statsColumn ?? '0')
      return Sortable.create(grid, {
        ...STATS_SORTABLE_OPTIONS,
        onEnd: (event) => {
          const { item, from, to, oldIndex, newIndex } = event
          if (oldIndex === undefined || newIndex === undefined) return
          const fromColumn = Number(from.dataset.statsColumn ?? '0')
          const toColumn = Number(to.dataset.statsColumn ?? '0')
          if (fromColumn === toColumn && oldIndex === newIndex) return
          // SortableJS has already moved the node; restore the DOM to match the
          // React state so React can reconcile the new layout without duplicates.
          item.parentNode?.removeChild(item)
          from.insertBefore(item, from.children[oldIndex] ?? null)
          setColumns((previous) => {
            const next = moveCardBetweenColumns(previous, fromColumn, toColumn, oldIndex, newIndex)
            if (next === previous) return previous
            storeCardColumns(next)
            return next
          })
        },
      })
    })
    return () => {
      sortables.forEach((sortable) => sortable.destroy())
    }
  }, [columnCount])

  function changeColumnCount(next: StatsColumnCount) {
    if (next === columnCount) return
    const flat: StatsCardId[] = []
    for (const column of columnsRef.current) {
      for (const id of column) {
        if (!flat.includes(id)) flat.push(id)
      }
    }
    const distributed = distributeStatsCards(flat, next)
    setColumnCount(next)
    setColumns(distributed)
    storeColumnCount(next)
    storeCardColumns(distributed)
  }

  return (
    <>
      <div className="stats-toolbar">
        <span className="stats-toolbar-label">Columns</span>
        <div className="stats-column-picker" role="group" aria-label="Number of columns">
          {STATS_COLUMN_COUNTS.map((count) => (
            <button
              className="stats-period-button"
              key={count}
              type="button"
              aria-pressed={columnCount === count}
              onClick={() => changeColumnCount(count as StatsColumnCount)}
            >
              {count}
            </button>
          ))}
        </div>
      </div>
      <div
        className="stats-grid"
        data-stats-columns={columnCount}
        style={{ '--stats-columns': columnCount } as CSSProperties}
      >
        {columns.map((column, columnIndex) => (
          <div
            className="stats-column"
            data-stats-column={columnIndex}
            key={columnIndex}
          >
            {column.map((id) => (
              <StatsCard
                key={id}
                id={id}
                className={cardContents[id].className}
              >
                {cardContents[id].content}
              </StatsCard>
            ))}
          </div>
        ))}
      </div>
    </>
  )
}

export interface StatsViewProps {
  stats: WatchStats | null
  period: StatsPeriod
  loading?: boolean
  error?: string
  onPeriod: (period: StatsPeriod) => void
  onNavigate?: (path: string) => void
}

export function StatsView({
  stats,
  period,
  loading = false,
  error = '',
  onPeriod,
  onNavigate,
}: StatsViewProps) {
  const emptyHistory = stats !== null &&
    stats.totals.titles === 0 &&
    stats.totals.inProgress === 0

  return (
    <main className="page-shell dashboard-page stats-page">
      <StatsHeader onNavigate={onNavigate} />

      {error && <div className="dashboard-error" role="alert">{error}</div>}

      <section className="dashboard-section stats-section">
        <div className="section-heading stats-heading">
          <div>
            <span className="card-kicker">WATCH STATISTICS</span>
            <h1>Stats</h1>
          </div>
          <div className="stats-period" role="group" aria-label="Stats period">
            {PERIOD_OPTIONS.map((option) => (
              <button
                className="stats-period-button"
                key={option.value}
                type="button"
                aria-pressed={period === option.value}
                onClick={() => onPeriod(option.value)}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <LoadingState label="Loading stats." />
        ) : emptyHistory ? (
          <p className="recent-empty">No watch activity yet.</p>
        ) : stats ? (
          <StatsCards stats={stats} onNavigate={onNavigate} />
        ) : null}
      </section>

      <footer className="site-footer">
        <span>traktio <span className="muted">·</span> watch stats</span>
        <span>Estimated watch time and activity</span>
      </footer>
    </main>
  )
}

export function Stats({ navigate }: StatsProps) {
  const [period, setPeriod] = useState<StatsPeriod>('all')
  const [stats, setStats] = useState<WatchStats | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [locked, setLocked] = useState(false)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let active = true
    const load = async () => {
      setLoading(true)
      try {
        const session = await api.getSession()
        if (!active) return
        if (session.passwordRequired && !session.unlocked) {
          setLocked(true)
          setError('')
          return
        }
        const next = await api.getStats(period)
        if (!active) return
        setStats(next)
        setLocked(false)
        setError('')
      } catch (err) {
        if (!active) return
        if (err instanceof PasswordRequiredError) {
          setLocked(true)
          setError('')
        } else {
          setError(err instanceof Error ? err.message : 'Unable to load stats.')
        }
      } finally {
        if (active) setLoading(false)
      }
    }
    void load()
    return () => {
      active = false
    }
  }, [period])

  function changePeriod(next: StatsPeriod) {
    if (next === period) return
    setError('')
    setPeriod(next)
  }

  async function unlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api.unlock(password)
      setPassword('')
      setLocked(false)
      window.location.reload()
    } catch (err) {
      setError(err instanceof Error && err.message.includes('invalid')
        ? 'Incorrect password.'
        : err instanceof Error ? err.message : 'Unable to verify your password.')
    } finally {
      setBusy(false)
    }
  }

  if (locked) {
    return (
      <main className="page-shell centered-state dashboard-page locked-page">
        <span className="brand"><span className="brand-mark">t</span><span>traktio</span></span>
        <h1>Stats locked</h1>
        <p>Enter your dashboard password to view your stats.</p>
        <form className="stacked-form" onSubmit={unlock}>
          <label htmlFor="stats-password">Password</label>
          <input
            id="stats-password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
            autoFocus
          />
          <button className="button button-primary full-width" disabled={busy || !password}>
            {busy ? 'Checking…' : 'Unlock dashboard'}
          </button>
        </form>
        {error && <p className="form-error" role="alert">{error}</p>}
      </main>
    )
  }

  return (
    <StatsView
      stats={stats}
      period={period}
      loading={loading}
      error={error}
      onPeriod={changePeriod}
      onNavigate={navigate}
    />
  )
}
