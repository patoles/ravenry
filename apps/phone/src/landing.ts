// Where an alert tapped lands (docs/PHONE.md section 5, `open`; docs/
// FEATURES.md DESK-011): a call's alert on its card in the board's Desk,
// #/desk/<the call's key> (hub/public/desk-view.js focusKey finds it, or
// the first call of its project when the card it named was answered or
// stands for its session). A secret's alert still opens the app's own
// screen, where it is typed on the phone's private keyboard. Pure, for
// board.ts and tools/desk-web-check.mjs.

export interface AlertWhere {
  id?: string;
  kind?: string;
  project?: { id: string } | null;
  session?: { surfaceId: string } | null;
  checkpoint?: { id: string; kind?: string } | null;
}

/** { screen: a checkpoint's id for the app's own screen } or { hash: the board's place }, or null. */
export function landing(a: AlertWhere | null | undefined): { screen: string } | { hash: string } | null {
  if (!a) return null;
  const cp = a.checkpoint;
  if (cp && cp.id && cp.kind === 'secret') return { screen: cp.id };
  const key = cp && cp.id ? `cp:${cp.id}`
    : a.project && a.session ? `s:${a.project.id}/${a.session.surfaceId}`
      : a.project ? `p:${a.project.id}` : null;
  return key ? { hash: `#/desk/${encodeURIComponent(key)}` } : null;
}
