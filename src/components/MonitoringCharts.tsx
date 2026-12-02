interface DonutDatum {
  name: string
  value: number
  color: string
}

interface TrendSeries {
  key: string
  color: string
}

type TrendRow = Record<string, string | number> & { date: string }

function niceMax(value: number): number {
  if (value <= 0) return 1
  const magnitude = 10 ** Math.floor(Math.log10(value))
  const normalized = value / magnitude
  if (normalized <= 1) return magnitude
  if (normalized <= 2) return 2 * magnitude
  if (normalized <= 5) return 5 * magnitude
  return 10 * magnitude
}

function formatShortDate(date: string): string {
  if (date.length >= 10) return `${date.slice(8, 10)}/${date.slice(5, 7)}`
  return date
}

export function ActivityDonut({
  data,
  formatNumber,
}: {
  data: DonutDatum[]
  formatNumber: (value: number) => string
}) {
  const total = data.reduce((sum, entry) => sum + entry.value, 0)
  const radius = 70
  const strokeWidth = 22
  const circumference = 2 * Math.PI * radius
  let offset = 0

  return (
    <div className="h-64 mt-2 flex items-center justify-center">
      <svg
        viewBox="0 0 200 200"
        className="h-full w-full"
        role="img"
        aria-label="Activity mix donut chart"
      >
        <circle
          cx="100"
          cy="100"
          r={radius}
          fill="none"
          stroke="#e2e8f0"
          strokeWidth={strokeWidth}
        />
        {data.map((entry) => {
          const dash = total > 0 ? (entry.value / total) * circumference : 0
          const segment = (
            <circle
              key={entry.name}
              cx="100"
              cy="100"
              r={radius}
              fill="none"
              stroke={entry.color}
              strokeWidth={strokeWidth}
              strokeDasharray={`${dash} ${circumference - dash}`}
              strokeDashoffset={-offset}
              transform="rotate(-90 100 100)"
            >
              <title>{`${entry.name}: ${formatNumber(entry.value)}`}</title>
            </circle>
          )
          offset += dash
          return segment
        })}
        <text
          x="100"
          y="95"
          textAnchor="middle"
          fontSize="10"
          fontWeight="600"
          fill="#64748b"
        >
          Total
        </text>
        <text
          x="100"
          y="114"
          textAnchor="middle"
          fontSize="16"
          fontWeight="700"
          fill="#0f172a"
          fontFamily="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
        >
          {formatNumber(total)}
        </text>
      </svg>
    </div>
  )
}

export function ActivityTrend({
  data,
  series,
  formatNumber,
}: {
  data: TrendRow[]
  series: TrendSeries[]
  formatNumber: (value: number) => string
}) {
  const width = 640
  const height = 240
  const padding = { top: 16, right: 12, bottom: 30, left: 44 }
  const plotWidth = width - padding.left - padding.right
  const plotHeight = height - padding.top - padding.bottom

  const values = data.flatMap((row) =>
    series.map((entry) => Number(row[entry.key] ?? 0))
  )
  const max = niceMax(Math.max(0, ...values))

  const xFor = (index: number) =>
    padding.left +
    (data.length <= 1 ? plotWidth / 2 : (index / (data.length - 1)) * plotWidth)
  const yFor = (value: number) =>
    padding.top + (1 - value / max) * plotHeight

  const labelStep = Math.max(1, Math.ceil(data.length / 6))

  return (
    <div className="mt-2">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-64 w-full"
        role="img"
        aria-label="Activity trend line chart"
      >
        {Array.from({ length: 5 }, (_, index) => {
          const value = max - (max / 4) * index
          const y = padding.top + (plotHeight / 4) * index
          return (
            <g key={index}>
              <line
                x1={padding.left}
                x2={width - padding.right}
                y1={y}
                y2={y}
                stroke="#e2e8f0"
                strokeDasharray="3 3"
              />
              <text
                x={padding.left - 8}
                y={y + 4}
                textAnchor="end"
                fontSize="10"
                fill="#94a3b8"
              >
                {formatNumber(Math.round(value))}
              </text>
            </g>
          )
        })}

        {data.map((row, index) => {
          const show = index === 0 || index === data.length - 1 || index % labelStep === 0
          if (!show) return null
          return (
            <text
              key={row.date}
              x={xFor(index)}
              y={height - 8}
              textAnchor="middle"
              fontSize="10"
              fill="#94a3b8"
            >
              {formatShortDate(row.date)}
            </text>
          )
        })}

        {series.map((entry) => {
          const points = data
            .map((row, index) => `${xFor(index)},${yFor(Number(row[entry.key] ?? 0))}`)
            .join(' ')

          return (
            <g key={entry.key}>
              <polyline
                points={points}
                fill="none"
                stroke={entry.color}
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              {data.map((row, index) => {
                const value = Number(row[entry.key] ?? 0)
                return (
                  <circle
                    key={`${entry.key}-${row.date}`}
                    cx={xFor(index)}
                    cy={yFor(value)}
                    r={2.5}
                    fill={entry.color}
                  >
                    <title>{`${row.date} · ${entry.key}: ${formatNumber(value)}`}</title>
                  </circle>
                )
              })}
            </g>
          )
        })}
      </svg>

      <div className="mt-1 flex flex-wrap items-center gap-3 text-[11px] font-semibold text-slate-500">
        {series.map((entry) => (
          <span key={entry.key} className="inline-flex items-center gap-1.5">
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: entry.color }}
            />
            {entry.key}
          </span>
        ))}
      </div>
    </div>
  )
}
