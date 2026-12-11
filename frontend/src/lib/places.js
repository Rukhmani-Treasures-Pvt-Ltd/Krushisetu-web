// India's districts, talukas and villages from the server (/api/places/, filled from the government's
// Local Government Directory). Forms keep place names as text: { state, district, taluka, village }.
import { useEffect, useState } from 'react'
import { api } from './api.js'

const LEVELS = ['state', 'district', 'taluka', 'village']
const cache = new Map() // path -> Promise of [{ name, local }]

function fetchPlaces(path) {
  if (!cache.has(path)) {
    const request = api(path).then((data) => data.results)
    request.catch(() => cache.delete(path)) // try again next time
    cache.set(path, request)
  }
  return cache.get(path)
}

// The API path for one level's choices, or null while the level above is empty.
export function placePath(level, place) {
  const query = new URLSearchParams({ state: place.state ?? '' })
  if (!place.state) return null
  if (level === 'district') return `/places/districts/?${query}`
  if (!place.district?.trim()) return null
  query.set('district', place.district.trim())
  if (level === 'taluka') return `/places/talukas/?${query}`
  if (!place.taluka?.trim()) return null
  query.set('taluka', place.taluka.trim())
  return `/places/villages/?${query}`
}

// { status: 'idle' (level above empty) | 'loading' | 'ready' | 'error', items: [{ name, local }] }
export function usePlaceList(path) {
  const [state, setState] = useState({ path: null, status: 'loading', items: [] })
  useEffect(() => {
    if (!path) return
    let current = true
    fetchPlaces(path)
      .then((items) => current && setState({ path, status: 'ready', items }))
      .catch(() => current && setState({ path, status: 'error', items: [] }))
    return () => {
      current = false
    }
  }, [path])
  if (!path) return { status: 'idle', items: [] }
  return state.path === path ? state : { status: 'loading', items: [] }
}

// Sets one level and empties the levels below it (a new state needs a new district, and so on).
export function changePlace(place, level, value) {
  if (place[level] === value) return place
  const next = { ...place, [level]: value }
  for (const lower of LEVELS.slice(LEVELS.indexOf(level) + 1)) if (lower in next) next[lower] = ''
  return next
}

// The name to show: the local-language name for Hindi and Marathi readers when it is in Devanagari.
const devanagari = /[ऀ-ॿ]/
export const placeLabel = (language, item) => (language !== 'en' && item.local && devanagari.test(item.local) ? item.local : item.name)

export const samePlace = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase()
