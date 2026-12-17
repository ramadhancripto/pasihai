// ══════════════════════════════════════════════════════════════
// PASIHAI — kuficha/kuonyesha navigation wakati wa kusogeza
// Kusogeza chini → header na bottom nav vinateleza nje (transform pekee).
// Kusogeza juu → vinarudi. Juu kabisa → hali ya kawaida.
// Vinatumia data-chrome kwenye <html>; CSS inashughulikia mwonekano.
// ══════════════════════════════════════════════════════════════

import { useEffect } from 'react'

const MIN_HIDE_Y = 120 // px kutoka juu kabla ya kuruhusu kuficha (zaidi ya --header-h)
const TOP_SHOW_Y = 16 // px — juu kabisa header ibaki wazi daima
const HIDE_AFTER = 64 // px za kusogeza chini kabla ya kuficha
const SHOW_AFTER = 36 // px za kusogeza juu kabla ya kurudisha
const MIN_DELTA = 2 // px — puuza mtetemo mdogo wa gurudumu/kidole
const BOTTOM_GUARD = 24 // px — puuza rubber-band chini ya ukurasa
const MIN_SCROLLABLE = 200 // px — usifiche kwenye kurasa fupi
const COOLDOWN_MS = 300 // ms — zaidi ya transition ya CSS (220ms) kuzuia kudunda
const PAUSE_RESET_MS = 250 // ms — ukisimama kusogeza, anza upya hesabu ya acc

export default function useChromeHide(enabled, resetKey = '') {
  useEffect(() => {
    const root = document.documentElement
    root.dataset.chrome = 'shown'
    if (!enabled) return undefined

    let lastY = Math.max(0, window.scrollY)
    let acc = 0
    let hidden = false
    let lastToggleAt = 0
    let lastScrollAt = 0
    let rafId = 0

    const set = (next, force = false) => {
      if (next === hidden) return
      const now = performance.now()
      if (!force && now - lastToggleAt < COOLDOWN_MS) return
      hidden = next
      lastToggleAt = now
      acc = 0
      root.dataset.chrome = next ? 'hidden' : 'shown'
    }

    const update = () => {
      rafId = 0
      const rawY = window.scrollY
      // Puuza iOS/macOS overscroll juu ya ukurasa
      if (rawY < 0) return

      const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight)
      if (maxScroll < MIN_SCROLLABLE) {
        acc = 0
        set(false, true)
        lastY = rawY
        return
      }

      const y = Math.min(rawY, maxScroll)
      const dy = y - lastY
      lastY = y

      if (y <= TOP_SHOW_Y) {
        acc = 0
        set(false, true)
        return
      }

      // Puuza overscroll/bounce chini kabisa ya ukurasa
      if (y >= maxScroll - BOTTOM_GUARD && dy < 0) {
        acc = 0
        return
      }

      if (Math.abs(dy) < MIN_DELTA) return

      const now = performance.now()
      // Ukisimama kusogeza au kubadili mwelekeo, anza upya hesabu ya acc
      if (now - lastScrollAt > PAUSE_RESET_MS || Math.sign(dy) !== Math.sign(acc)) acc = 0
      lastScrollAt = now
      acc += dy

      if (acc > HIDE_AFTER && y > MIN_HIDE_Y) {
        set(true)
      } else if (acc < -SHOW_AFTER) {
        set(false)
      }
    }

    const onScroll = () => {
      if (rafId) return
      rafId = window.requestAnimationFrame(update)
    }

    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      if (rafId) window.cancelAnimationFrame(rafId)
      root.dataset.chrome = 'shown'
    }
  }, [enabled, resetKey])
}
