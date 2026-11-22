// ══════════════════════════════════════════════════════════════
// PASIHAI — LAZY REPOSITORY REGISTRY
//
// Inavunja mzunguko wa imports kati ya index.js na spacesRepository.js.
// index.js inasajili repositories hapa baada ya kuziunda; moduli nyingine
// (kwa mfano spacesRepository.js) zinazipata wakati wa KUITWA, si wakati
// wa kupakia moduli. Hii inazuia TDZ kwenye bundle ya SSR (smoke).
// ══════════════════════════════════════════════════════════════

const registry = {}

/** Sajili repository kwa jina lake (index.js huita hii mara moja). */
export function registerRepo(name, repo) {
  registry[name] = repo
}

/* ── Test-only override seam ──────────────────────────────────
 *
 * Lets an automated harness substitute a fixture repository for the duration
 * of a run WITHOUT changing the product composition root's live-only policy.
 *
 * Guarded twice:
 *   1. `setOverride` throws unless PASIHAI_TEST_FIXTURES === '1'.
 *   2. `getOverride` only ever returns something if an override was set, so
 *      in production the map stays empty and this is a single Map lookup.
 *
 * Nothing under src/ sets an override; only scripts/ does.
 * ───────────────────────────────────────────────────────────── */
const overrides = new Map()

export function setOverride(name, repo) {
  if (process.env.PASIHAI_TEST_FIXTURES !== '1') {
    throw new Error('setOverride ni ya majaribio pekee (PASIHAI_TEST_FIXTURES=1).')
  }
  overrides.set(name, repo)
}

export function clearOverrides() {
  overrides.clear()
}

export function getOverride(name) {
  return overrides.get(name)
}

/** Repository ya kuchelewesha: inasambaza method calls kwa repo iliyosajiliwa. */
export function lazyRepo(name) {
  return new Proxy(
    {},
    {
      get(_target, prop) {
        const repo = registry[name]
        if (!repo) {
          throw new Error(`[Repository] ${name} haijasajiliwa bado.`)
        }
        const value = repo[prop]
        return typeof value === 'function' ? value.bind(repo) : value
      },
    },
  )
}
