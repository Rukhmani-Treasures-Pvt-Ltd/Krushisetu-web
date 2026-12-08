// Chart colours, checked for colour-blind separation (dataviz validator, light surface).
// Fixed order: farmers are always green and buyers always blue, on every chart.
export const SERIES = {
  green: '#008a17',
  blue: '#257de0',
  yellow: '#f2a600',
  violet: '#6a4ce2',
  red: '#ec4647',
}
export const ORDER = [SERIES.green, SERIES.blue, SERIES.yellow, SERIES.violet, SERIES.red]

// Ordinal green steps (funnel stages), darkest first; the lightest still clears 2:1 on white.
export const GREEN_STEPS = ['#0a4a18', '#15803d', '#3d9f57', '#6fbd83']

export const GRID = '#e7e7e7'
export const AXIS = '#c2c2c2'
export const INK_2 = '#666666'
