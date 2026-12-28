/** Shared setup for the food data scripts: .env.local, the database and a Gemini JSON call. */
import { readFileSync } from 'fs';
import { MongoClient } from 'mongodb';
import { GoogleGenAI } from '@google/genai';

export function loadEnv() {
  try {
    for (const line of readFileSync('.env.local', 'utf8').split('\n')) {
      const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
    }
  } catch {
    // Use the variables already set.
  }
}

/** The food collection; call close() when done. */
export async function openFoods() {
  loadEnv();
  if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI yok (.env.local).');
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  const db = client.db(process.env.MONGODB_DB_NAME || 'dailymanagament');
  return { foods: db.collection('foodcaches'), close: () => client.close() };
}

const MODEL = 'gemini-3.5-flash-lite';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// The app shares this key (free tier: 15 requests a minute), so scripts stay well below it.
const MIN_GAP_MS = 7500;
let lastCall = 0;

/** Asks Gemini for JSON matching `schema`, at most 8 calls a minute, waiting out rate limits. */
export async function geminiJson(prompt, schema) {
  loadEnv();
  if (!process.env.GEMINI_API_KEY) throw new Error('GEMINI_API_KEY yok (.env.local).');
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  let lastError;
  for (let attempt = 0; attempt < 8; attempt++) {
    const wait = lastCall + MIN_GAP_MS - Date.now();
    lastCall = Math.max(Date.now(), lastCall + MIN_GAP_MS);
    if (wait > 0) await sleep(wait);
    try {
      const res = await ai.models.generateContent({
        model: MODEL,
        contents: prompt,
        config: { responseMimeType: 'application/json', responseSchema: schema, temperature: 0.2 },
      });
      return JSON.parse(res.text);
    } catch (e) {
      lastError = e;
      const retryIn = String(e?.message || '').match(/retry in ([\d.]+)s/i);
      if (/per ?day|PerDay/i.test(String(e?.message || ''))) throw new Error('Gemini günlük kotası doldu; yarın tekrar çalıştır (biten kısımlar kayıtlı).');
      await sleep(retryIn ? (Number(retryIn[1]) + 2) * 1000 : 5000 * (attempt + 1));
    }
  }
  throw lastError;
}

/** Runs `fn` over `items` in groups of `size`, `parallel` groups at a time. */
export async function inBatches(items, size, parallel, fn) {
  const groups = [];
  for (let i = 0; i < items.length; i += size) groups.push(items.slice(i, i + size));
  let next = 0;
  async function worker() {
    while (next < groups.length) {
      const i = next++;
      await fn(groups[i], i, groups.length);
    }
  }
  await Promise.all(Array.from({ length: Math.min(parallel, groups.length) }, worker));
}
