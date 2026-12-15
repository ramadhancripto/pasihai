// Ujumbe wa kweli wa matokeo ya kufuata (2026-11-28).
// Repositories zinarudisha { following, state } ambapo state ni
// 'following' | 'requested' | 'unfollowed' | 'error' (mock inaweza kukosa state).
// UI isiseme "Unafuata" wakati ombi linasubiri idhini au kitendo kimeshindwa.
export function followOutcome(res, name, followedLabel = 'Unafuata') {
  const who = name || 'akaunti hii'
  const state = res?.state || (res?.following ? 'following' : 'unfollowed')
  if (state === 'queued' || res?.queued) {
    return {
      ok: true,
      queued: true,
      following: Boolean(res.following),
      requested: false,
      message: res.following
        ? `Ombi la kufuata ${who} limehifadhiwa kwenye kifaa; litasawazishwa mtandao ukirudi.`
        : `Ombi la kuacha kufuata ${who} limehifadhiwa kwenye kifaa; litasawazishwa mtandao ukirudi.`,
    }
  }
  if (state === 'error') return { ok: false, following: false, requested: false, message: `Haikuwezekana kufuata ${who}. Jaribu tena.` }
  if (state === 'requested') return { ok: true, following: false, requested: true, message: `Ombi la kufuata limetumwa kwa ${who} — linasubiri idhini` }
  if (state === 'following') return { ok: true, following: true, requested: false, message: `${followedLabel} ${who}`.trim() }
  return { ok: true, following: false, requested: false, message: `Umekoma kufuata ${who}` }
}
