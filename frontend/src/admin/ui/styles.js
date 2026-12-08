// Shared class names for admin controls.

const buttonBase =
  'inline-flex shrink-0 items-center justify-center gap-2 rounded-lg font-semibold whitespace-nowrap transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-700 disabled:cursor-not-allowed disabled:opacity-50'
const variants = {
  primary: 'bg-green-700 text-white shadow-sm hover:bg-green-800',
  secondary: 'border border-gray-300 bg-white text-gray-800 hover:bg-gray-50',
  outline: 'border border-green-700 bg-white text-green-800 hover:bg-green-50',
  danger: 'bg-red-600 text-white hover:bg-red-700',
  'danger-outline': 'border border-red-300 bg-white text-red-600 hover:bg-red-50',
  ghost: 'text-gray-700 hover:bg-gray-100',
}
const sizes = { sm: 'h-8 px-3 text-xs', md: 'h-10 px-4 text-sm', lg: 'h-11 px-5 text-sm' }

export function buttonClass(variant = 'primary', size = 'md', extra = '') {
  return `${buttonBase} ${variants[variant]} ${sizes[size]} ${extra}`
}

export const inputClass =
  'h-10 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-900 placeholder:text-gray-400 focus:border-green-600 focus:ring-2 focus:ring-green-600/20 focus:outline-none disabled:bg-gray-50 disabled:text-gray-500'
