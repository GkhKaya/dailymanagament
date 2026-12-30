import { gramGoldPriceFrom } from './gold-price-rules';

const SOURCE = 'https://finans.truncgil.com/today.json';
const FRESH_MS = 15 * 60 * 1000;

let cached: { price: number; at: number } | null = null;

/**
 * Today's gram gold buy price in TL, cached for 15 minutes.
 * When the source is down it returns the last price it got, or null if it never got one.
 */
export async function getGramGoldPrice(): Promise<{ price: number; at: Date } | null> {
  if (cached && Date.now() - cached.at < FRESH_MS) return { price: cached.price, at: new Date(cached.at) };
  try {
    const res = await fetch(SOURCE, { cache: 'no-store', signal: AbortSignal.timeout(5000), headers: { 'User-Agent': 'DailyM' } });
    if (res.ok) {
      const price = gramGoldPriceFrom(await res.json());
      if (price) cached = { price, at: Date.now() };
    }
  } catch (e) {
    console.error('Gold price fetch failed', e);
  }
  return cached ? { price: cached.price, at: new Date(cached.at) } : null;
}
