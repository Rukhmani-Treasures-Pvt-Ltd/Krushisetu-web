import { useLayoutEffect, useRef, useState } from 'react'
import { AXIS, GREEN_STEPS, GRID, INK_2 } from '../lib/chartColors.js'
import { compactNumber, fmt } from '../lib/format.js'

// Hand-made SVG charts: thin marks, a hover/keyboard tooltip, a legend for 2+ series,
// and a hidden data table for screen readers.

function useWidth(initial = 600) {
  const ref = useRef(null)
  const [width, setWidth] = useState(initial)
  useLayoutEffect(() => {
    const node = ref.current
    if (!node) return
    setWidth(node.clientWidth)
    const observer = new ResizeObserver(([entry]) =>
      setWidth(entry.contentRect.width),
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [])
  return [ref, width]
}

// A rounded max and step so axis ticks are clean numbers.
function scale(max, ticks = 4) {
  if (max <= 0) return { top: ticks, step: 1 }
  const raw = max / ticks
  const magnitude = 10 ** Math.floor(Math.log10(raw))
  const step = Math.max(
    1,
    [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((s) => s >= raw),
  )
  return { top: step * Math.ceil(max / step), step }
}

const axisLabel = (v) => (v >= 10000 ? compactNumber(v) : fmt(v))

export function Legend({ series }) {
  if (series.length < 2) return null
  return (
    <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-600">
      {series.map((s) => (
        <li key={s.name} className="flex items-center gap-1.5">
          <span
            className="size-2.5 rounded-full"
            style={{ background: s.color }}
            aria-hidden="true"
          />
          {s.name}
        </li>
      ))}
    </ul>
  )
}

function DataTableSr({ caption, labels, series, format }) {
  return (
    <div className="sr-only">
      <table>
        <caption>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Period</th>
            {series.map((s) => (
              <th key={s.name} scope="col">
                {s.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {labels.map((label, i) => (
            <tr key={label + i}>
              <th scope="row">{label}</th>
              {series.map((s) => (
                <td key={s.name}>{format(s.values[i])}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Tooltip({ x, width, title, rows, format }) {
  const left = x > width / 2
  return (
    <div
      className="pointer-events-none absolute top-1 z-10 min-w-32 rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs shadow-lg"
      style={left ? { right: width - x + 10 } : { left: x + 10 }}
    >
      <p className="mb-1 font-semibold text-gray-900">{title}</p>
      {rows.map((row) => (
        <p
          key={row.name}
          className="flex items-center justify-between gap-3 text-gray-600"
        >
          <span className="flex items-center gap-1.5">
            <span
              className="size-2 rounded-full"
              style={{ background: row.color }}
              aria-hidden="true"
            />
            {row.name}
          </span>
          <span className="font-semibold text-gray-900 tabular-nums">
            {format(row.value)}
          </span>
        </p>
      ))}
    </div>
  )
}

// Shared frame: axes, ticks, keyboard and pointer tracking of the hovered column.
function useFrame({ labels, max, height, width, left = 44 }) {
  const pad = { top: 10, right: 12, bottom: 26, left }
  const innerW = Math.max(10, width - pad.left - pad.right)
  const innerH = height - pad.top - pad.bottom
  const { top, step } = scale(max)
  const y = (v) => pad.top + innerH - (v / top) * innerH
  const ticks = []
  for (let v = 0; v <= top + 1e-9; v += step) ticks.push(v)
  const every = Math.max(
    1,
    Math.ceil(labels.length / Math.max(1, Math.floor(innerW / 58))),
  )
  const showLabel = (i) => (labels.length - 1 - i) % every === 0
  return { pad, innerW, innerH, y, ticks, showLabel }
}

function Axes({ frame, width, xs, labels, yFormat }) {
  const { pad, y, ticks, showLabel } = frame
  return (
    <g fontSize="11" fill={INK_2}>
      {ticks.map((v) => (
        <g key={v}>
          <line
            x1={pad.left}
            x2={width - pad.right}
            y1={y(v)}
            y2={y(v)}
            stroke={v === 0 ? AXIS : GRID}
            strokeWidth="1"
          />
          <text
            x={pad.left - 8}
            y={y(v)}
            dy="0.32em"
            textAnchor="end"
            className="tabular-nums"
          >
            {yFormat(v)}
          </text>
        </g>
      ))}
      {labels.map((label, i) =>
        showLabel(i) ? (
          <text key={label + i} x={xs(i)} y={y(0) + 17} textAnchor="middle">
            {label}
          </text>
        ) : null,
      )}
    </g>
  )
}

function useHover(count) {
  const [hover, setHover] = useState(null)
  const onKeyDown = (event) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key]
    if (!step) return
    event.preventDefault()
    setHover((h) =>
      Math.min(count - 1, Math.max(0, (h ?? (step > 0 ? -1 : count)) + step)),
    )
  }
  return {
    hover,
    setHover,
    keyProps: { tabIndex: 0, onKeyDown, onBlur: () => setHover(null) },
  }
}

export function LineChart({
  labels,
  series,
  height = 220,
  area = false,
  format = fmt,
  yFormat = axisLabel,
  title = 'Line chart',
}) {
  const [ref, width] = useWidth()
  const max = Math.max(1, ...series.flatMap((s) => s.values))
  const frame = useFrame({ labels, max, height, width })
  const { pad, innerW, y } = frame
  const n = labels.length
  const xs = (i) => pad.left + (n === 1 ? innerW / 2 : (i * innerW) / (n - 1))
  const { hover, setHover, keyProps } = useHover(n)

  function onPointerMove(event) {
    const box = event.currentTarget.getBoundingClientRect()
    const i = Math.round(
      ((event.clientX - box.left - pad.left) / innerW) * (n - 1),
    )
    setHover(Math.min(n - 1, Math.max(0, i)))
  }

  return (
    <div>
      <Legend series={series} />
      <div ref={ref} className="relative">
        <svg
          width={width}
          height={height}
          role="img"
          aria-label={`${title}. Use left and right arrow keys to read values.`}
          className="block overflow-visible rounded focus-visible:outline-2 focus-visible:outline-green-700"
          onPointerMove={onPointerMove}
          onPointerLeave={() => setHover(null)}
          {...keyProps}
        >
          <Axes
            frame={frame}
            width={width}
            xs={xs}
            labels={labels}
            yFormat={yFormat}
          />
          {hover != null && (
            <line
              x1={xs(hover)}
              x2={xs(hover)}
              y1={pad.top}
              y2={y(0)}
              stroke={AXIS}
              strokeWidth="1"
            />
          )}
          {series.map((s) => {
            const points = s.values.map((v, i) => `${xs(i)},${y(v)}`)
            return (
              <g key={s.name}>
                {area && (
                  <path
                    d={`M${xs(0)},${y(0)} L${points.join(' L')} L${xs(n - 1)},${y(0)} Z`}
                    fill={s.color}
                    opacity="0.1"
                  />
                )}
                <polyline
                  points={points.join(' ')}
                  fill="none"
                  stroke={s.color}
                  strokeWidth="2"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
                {[hover ?? n - 1].map((i) => (
                  <circle
                    key={i}
                    cx={xs(i)}
                    cy={y(s.values[i])}
                    r="4.5"
                    fill={s.color}
                    stroke="white"
                    strokeWidth="2"
                  />
                ))}
              </g>
            )
          })}
        </svg>
        {hover != null && (
          <Tooltip
            x={xs(hover)}
            width={width}
            title={labels[hover]}
            format={format}
            rows={series.map((s) => ({
              name: s.name,
              color: s.color,
              value: s.values[hover],
            }))}
          />
        )}
      </div>
      <DataTableSr
        caption={title}
        labels={labels}
        series={series}
        format={format}
      />
    </div>
  )
}

function barPath(x, y, w, h, r = 4) {
  if (h <= 0) return ''
  const rr = Math.min(r, h, w / 2)
  return `M${x},${y + h} V${y + rr} Q${x},${y} ${x + rr},${y} H${x + w - rr} Q${x + w},${y} ${x + w},${y + rr} V${y + h} Z`
}

export function BarChart({
  labels,
  series,
  height = 220,
  format = fmt,
  yFormat = axisLabel,
  title = 'Bar chart',
}) {
  const [ref, width] = useWidth()
  const max = Math.max(1, ...series.flatMap((s) => s.values))
  const frame = useFrame({ labels, max, height, width })
  const { pad, innerW, y } = frame
  const n = labels.length
  const slot = innerW / n
  const k = series.length
  const barW = Math.max(3, Math.min(24, (slot * 0.72 - (k - 1) * 2) / k))
  const groupW = k * barW + (k - 1) * 2
  const xs = (i) => pad.left + slot * i + slot / 2
  const { hover, setHover, keyProps } = useHover(n)

  return (
    <div>
      <Legend series={series} />
      <div ref={ref} className="relative">
        <svg
          width={width}
          height={height}
          role="img"
          aria-label={`${title}. Use left and right arrow keys to read values.`}
          className="block overflow-visible rounded focus-visible:outline-2 focus-visible:outline-green-700"
          onPointerLeave={() => setHover(null)}
          {...keyProps}
        >
          <Axes
            frame={frame}
            width={width}
            xs={xs}
            labels={labels}
            yFormat={yFormat}
          />
          {labels.map((label, i) => (
            <g key={label + i} onPointerEnter={() => setHover(i)}>
              <rect
                x={pad.left + slot * i}
                y={pad.top}
                width={slot}
                height={y(0) - pad.top}
                fill={hover === i ? '#f3f4f6' : 'transparent'}
              />
              {series.map((s, j) => {
                const x = xs(i) - groupW / 2 + j * (barW + 2)
                return (
                  <path
                    key={s.name}
                    d={barPath(x, y(s.values[i]), barW, y(0) - y(s.values[i]))}
                    fill={s.color}
                  />
                )
              })}
            </g>
          ))}
        </svg>
        {hover != null && (
          <Tooltip
            x={xs(hover)}
            width={width}
            title={labels[hover]}
            format={format}
            rows={series.map((s) => ({
              name: s.name,
              color: s.color,
              value: s.values[hover],
            }))}
          />
        )}
      </div>
      <DataTableSr
        caption={title}
        labels={labels}
        series={series}
        format={format}
      />
    </div>
  )
}

// Ranked horizontal bars with the value at the tip. items: [{ label, value, icon? }]
export function HBarList({
  items,
  color = '#008a17',
  format = fmt,
  title = 'Ranking',
}) {
  const max = Math.max(1, ...items.map((i) => i.value))
  if (!items.length)
    return (
      <p className="py-8 text-center text-sm text-gray-500">
        No data for this period.
      </p>
    )
  return (
    <ul aria-label={title} className="space-y-3">
      {items.map((item) => (
        <li
          key={item.label}
          className="grid grid-cols-[minmax(5rem,7rem)_1fr_auto] items-center gap-3 text-sm"
        >
          <span className="flex min-w-0 items-center gap-2 truncate text-gray-700">
            {item.image && (
              <img
                src={item.image}
                alt=""
                className="size-6 shrink-0 rounded-full object-cover"
              />
            )}
            <span className="truncate">{item.label}</span>
          </span>
          <span className="h-3 rounded-r bg-gray-100" aria-hidden="true">
            <span
              className="block h-3 rounded-r"
              style={{
                width: `${(item.value / max) * 100}%`,
                background: item.color ?? color,
              }}
            />
          </span>
          <span className="min-w-10 text-right font-semibold text-gray-900 tabular-nums">
            {format(item.value)}
          </span>
        </li>
      ))}
    </ul>
  )
}

function arc(cx, cy, r, start, end) {
  const a = (t) => [cx + r * Math.sin(t), cy - r * Math.cos(t)]
  const [x1, y1] = a(start)
  const [x2, y2] = a(end)
  return `M${x1},${y1} A${r},${r} 0 ${end - start > Math.PI ? 1 : 0} 1 ${x2},${y2}`
}

// items: [{ label, value, color }]
export function Donut({
  items,
  center,
  format = fmt,
  size = 168,
  title = 'Share',
}) {
  const [hover, setHover] = useState(null)
  const total = items.reduce((sum, i) => sum + i.value, 0)
  const r = size / 2 - 12
  const segments = items.reduce((list, item) => {
    const start = list.at(-1)?.end ?? 0
    return [
      ...list,
      {
        ...item,
        start,
        end: start + (total ? (item.value / total) * Math.PI * 2 : 0),
      },
    ]
  }, [])
  const shown = hover != null ? items[hover] : null
  return (
    <div className="flex flex-wrap items-center justify-center gap-6">
      <div className="relative" style={{ width: size, height: size }}>
        <svg
          width={size}
          height={size}
          role="img"
          aria-label={`${title}: ${items.map((i) => `${i.label} ${format(i.value)}`).join(', ')}`}
        >
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke="#f3f4f6"
            strokeWidth="22"
          />
          {segments.map((s, i) =>
            s.end - s.start > 0.0001 ? (
              <path
                key={s.label}
                d={
                  s.end - s.start >= Math.PI * 2 - 0.001
                    ? arc(size / 2, size / 2, r, 0, Math.PI * 2 - 0.001)
                    : arc(size / 2, size / 2, r, s.start, s.end)
                }
                fill="none"
                stroke={s.color}
                strokeWidth={hover === i ? 26 : 22}
                onPointerEnter={() => setHover(i)}
                onPointerLeave={() => setHover(null)}
                className="transition-[stroke-width]"
              />
            ) : null,
          )}
          {/* 2px surface gaps between segments */}
          {segments.length > 1 &&
            segments.map((s) => {
              const [x1, y1] = [
                size / 2 + (r - 14) * Math.sin(s.start),
                size / 2 - (r - 14) * Math.cos(s.start),
              ]
              const [x2, y2] = [
                size / 2 + (r + 14) * Math.sin(s.start),
                size / 2 - (r + 14) * Math.cos(s.start),
              ]
              return s.end - s.start > 0.0001 ? (
                <line
                  key={`gap-${s.label}`}
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke="white"
                  strokeWidth="2"
                />
              ) : null
            })}
        </svg>
        <div className="pointer-events-none absolute inset-0 grid place-content-center text-center">
          <p className="text-xl font-bold text-gray-900">
            {shown ? format(shown.value) : (center?.value ?? format(total))}
          </p>
          <p className="text-xs text-gray-500">
            {shown ? shown.label : (center?.label ?? 'Total')}
          </p>
        </div>
      </div>
      <ul className="min-w-36 space-y-2 text-sm">
        {items.map((item, i) => (
          <li
            key={item.label}
            className="flex items-center justify-between gap-4"
            onPointerEnter={() => setHover(i)}
            onPointerLeave={() => setHover(null)}
          >
            <span className="flex items-center gap-2 text-gray-700">
              <span
                className="size-2.5 rounded-full"
                style={{ background: item.color }}
                aria-hidden="true"
              />
              {item.label}
            </span>
            <span className="text-gray-900 tabular-nums">
              <span className="font-semibold">{format(item.value)}</span>
              <span className="ml-1 text-xs text-gray-500">
                ({total ? Math.round((item.value / total) * 100) : 0}%)
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

// Stages that narrow down, e.g. requirements → matched → contacted → connected.
export function Funnel({ stages, format = fmt }) {
  const first = stages[0]?.value || 1
  return (
    <ol className="space-y-2">
      {stages.map((stage, i) => (
        <li
          key={stage.label}
          className="grid grid-cols-[1fr_auto] items-center gap-3 text-sm"
        >
          <div className="flex justify-center">
            <div
              className="flex h-9 items-center justify-center rounded-md px-2 text-xs font-semibold whitespace-nowrap"
              style={{
                width: `${Math.max(30, (stage.value / first) * 100)}%`,
                background: GREEN_STEPS[i % GREEN_STEPS.length],
                color: i % GREEN_STEPS.length >= 2 ? '#0b0b0b' : '#ffffff', // dark text on the light steps
              }}
            >
              {stage.label}
            </div>
          </div>
          <p className="w-24 text-right tabular-nums">
            <span className="font-bold text-gray-900">
              {format(stage.value)}
            </span>
            {i > 0 && (
              <span className="ml-1 text-xs text-gray-500">
                ({Math.round((stage.value / first) * 100)}%)
              </span>
            )}
          </p>
        </li>
      ))}
    </ol>
  )
}
