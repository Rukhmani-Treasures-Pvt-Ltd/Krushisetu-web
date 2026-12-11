import { useSyncExternalStore } from 'react'
import { seed } from './seed.js'

// Local store for the admin sections not yet connected to the server (analytics, reports,
// notifications, content, support; their requirement charts read `requirements` here). It starts empty and is kept in this browser's
// IndexedDB, so records added there survive a reload. The Django API replaces it later.
const NAME = 'krushisetu-admin'
const VERSION = 3 // 3: the old sample records are dropped; every section starts empty
const listeners = new Set()

let connection
function open() {
  connection ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(NAME, 1)
    request.onupgradeneeded = () => request.result.createObjectStore('kv')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  return connection
}

async function read() {
  const store = (await open()).transaction('kv').objectStore('kv')
  return new Promise((resolve, reject) => {
    const request = store.get('db')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function write(value) {
  const tx = (await open()).transaction('kv', 'readwrite')
  tx.objectStore('kv').put(value, 'db')
  return new Promise((resolve, reject) => {
    tx.oncomplete = resolve
    tx.onerror = () => reject(tx.error)
  })
}

let db = null
let ready = false
let saveTimer

function save() {
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => write(db).catch(() => {}), 300) // if storage fails, keep working in memory
}

function emit() {
  listeners.forEach((listener) => listener())
}

function subscribe(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

// Loads the saved data once (or starts empty the first time).
const loading = read()
  .catch(() => null)
  .then((saved) => {
    db = saved?.version === VERSION ? saved : seed()
    if (saved?.version !== VERSION) save()
    ready = true
    emit()
  })

export function useDbReady() {
  return useSyncExternalStore(subscribe, () => ready)
}
export const whenReady = () => loading

// The whole database; components re-render when anything changes. A new object is
// created on every change, so it works as a useMemo dependency.
export function useDb() {
  return useSyncExternalStore(subscribe, () => db)
}

export const getDb = () => db

function commit(next) {
  db = next
  save()
  emit()
}

// Replaces one top-level collection.
export function setCollection(name, updater) {
  commit({ ...db, [name]: typeof updater === 'function' ? updater(db[name]) : updater })
}

export function updateRecord(name, id, patch) {
  setCollection(name, (list) => list.map((item) => (item.id === id ? { ...item, ...(typeof patch === 'function' ? patch(item) : patch) } : item)))
}

export function updateMany(name, ids, patch) {
  const set = new Set(ids)
  setCollection(name, (list) => list.map((item) => (set.has(item.id) ? { ...item, ...(typeof patch === 'function' ? patch(item) : patch) } : item)))
}

export function insertRecord(name, record) {
  setCollection(name, (list) => [...list, record])
  return record
}

export function removeRecord(name, id) {
  setCollection(name, (list) => list.filter((item) => item.id !== id))
}

// Next id in a series: nextId('listings', 'CL') → "CL000901".
export function nextId(name, prefix, width = 6) {
  const max = db[name].reduce((top, item) => {
    const n = Number(String(item.id).slice(prefix.length))
    return item.id.startsWith(prefix) && n > top ? n : top
  }, 0)
  return `${prefix}${String(max + 1).padStart(width, '0')}`
}

export function resetDb() {
  commit(seed())
}

// Lookup tables, built once per version of a collection.
const indexes = new WeakMap()
export function indexOf(list) {
  if (!indexes.has(list)) indexes.set(list, new Map(list.map((item) => [item.id, item])))
  return indexes.get(list)
}
