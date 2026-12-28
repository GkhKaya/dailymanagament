/**
 * Reconciles the AI's portion (e.g. "2 adet") with a database food whose nutrition is stored per a
 * possibly different unit (e.g. per gram). Without this, "2 adet" against a per-gram food became "2 gram".
 */

export type Nutrition = { calories: number; protein_g: number; carbs_g: number; fat_g: number; sugar_g: number };

export type AiPortion = {
  amount: number; // in `unit`
  unit: string; // gram | adet | kase | ...
  totalGrams?: number; // AI's estimate of the whole portion's weight
  totals?: Nutrition; // AI's own nutrition estimate for the whole portion
};

export type ResolvedPortion = { amount: number; unit: string; perUnit: Nutrition; basis: 'database' | 'database_converted' | 'ai_estimate' };

function scale(n: Nutrition, factor: number): Nutrition {
  return {
    calories: n.calories * factor,
    protein_g: n.protein_g * factor,
    carbs_g: n.carbs_g * factor,
    fat_g: n.fat_g * factor,
    sugar_g: n.sugar_g * factor,
  };
}

function hasNutrition(n?: Nutrition): n is Nutrition {
  return !!n && Number.isFinite(n.calories) && n.calories > 0;
}

/**
 * Picks the nutrition basis for one detected item, always keeping the AI's (or user's) amount and unit.
 * - Same unit as the database food: use the database values.
 * - Database per gram, AI in pieces/bowls/...: convert with the AI's total weight.
 * - Otherwise (no database food, or units that cannot be converted): use the AI's own estimate.
 * Returns null only when nothing usable exists.
 */
export function resolvePortion(ai: AiPortion, db?: { unit: string; perUnit: Nutrition } | null): ResolvedPortion | null {
  const amount = ai.amount > 0 ? ai.amount : 1;

  if (db && hasNutrition(db.perUnit)) {
    let fromDb: ResolvedPortion | null = null;
    if (db.unit === ai.unit) {
      fromDb = { amount, unit: ai.unit, perUnit: db.perUnit, basis: 'database' };
    } else if (db.unit === 'gram' && ai.unit !== 'gram' && ai.totalGrams && ai.totalGrams > 0) {
      const gramsPerUnit = ai.totalGrams / amount;
      fromDb = { amount, unit: ai.unit, perUnit: scale(db.perUnit, gramsPerUnit), basis: 'database_converted' };
    }
    // A database food far off from what is on the plate is a wrong match; the estimate wins then.
    if (fromDb && (!hasNutrition(ai.totals) || isPlausibleCalories(fromDb.perUnit.calories * amount, ai.totals.calories))) {
      return fromDb;
    }
  }

  if (hasNutrition(ai.totals)) {
    return { amount, unit: ai.unit, perUnit: scale(ai.totals, 1 / amount), basis: 'ai_estimate' };
  }
  return null;
}

/**
 * The database value is trusted only when it lands near what the model saw on the plate.
 * A 3x gap means the match is a different food (or a different preparation), so the estimate wins.
 */
export function isPlausibleCalories(databaseKcal: number, aiKcal: number): boolean {
  if (!(databaseKcal > 0) || !(aiKcal > 0)) return true;
  if (Math.max(databaseKcal, aiKcal) < 60) return true; // small items: a few kcal either way don't matter
  const ratio = Math.max(databaseKcal, aiKcal) / Math.min(databaseKcal, aiKcal);
  return ratio <= 2.2;
}
