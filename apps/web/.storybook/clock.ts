// Stories open at the visual matrix's moment (28 §2; e2e/visual/story.ts FIXED_NOW), since the
// fixtures' dates are written against it: a date in another year is shown with its year. The clock
// runs on from there, so anything that measures time still can.
const STORY_NOW = Date.parse('2026-10-22T10:00:00Z')

const RealDate = Date
const behind = RealDate.now() - STORY_NOW
const now = () => RealDate.now() - behind

globalThis.Date = new Proxy(RealDate, {
  construct: (target, args, newTarget) =>
    Reflect.construct(target, args.length > 0 ? args : [now()], newTarget),
  apply: () => new RealDate(now()).toString(),
  get: (target, key) => (key === 'now' ? now : Reflect.get(target, key)),
})
