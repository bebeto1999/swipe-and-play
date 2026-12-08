/**
 * The plan switch (free / creator). There is no payment in this build: the switch lives in
 * Settings so the splash, store export and AI quota behave as each plan would.
 */
export type Plan = 'free' | 'creator';

const KEY = 'mminer:plan';

export function getPlan(): Plan {
  try { return (localStorage.getItem(KEY) as Plan) === 'creator' ? 'creator' : 'free'; } catch { return 'free'; }
}

export function setPlan(p: Plan) {
  try { localStorage.setItem(KEY, p); } catch { /* ignore */ }
}

export const PLAN_FEATURES: Record<Plan, { label: string; price: string; splash: boolean; store: boolean; aiPerDay: number; blurb: string }> = {
  free: { label: 'Free', price: '$0', splash: true, store: false, aiPerDay: 20, blurb: 'Make and export games with a small "Made with mMiner" splash and 20 AI behaviours a day.' },
  creator: { label: 'Creator', price: '$6 / month', splash: false, store: true, aiPerDay: 400, blurb: 'No splash, store packages, 400 AI behaviours a day.' },
};
