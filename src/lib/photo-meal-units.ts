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
    if (db.unit === ai.unit) {
      return { amount, unit: ai.unit, perUnit: db.perUnit, basis: 'database' };
    }
    if (db.unit === 'gram' && ai.unit !== 'gram' && ai.totalGrams && ai.totalGrams > 0) {
      const gramsPerUnit = ai.totalGrams / amount;
      return { amount, unit: ai.unit, perUnit: scale(db.perUnit, gramsPerUnit), basis: 'database_converted' };
    }
  }

  if (hasNutrition(ai.totals)) {
    return { amount, unit: ai.unit, perUnit: scale(ai.totals, 1 / amount), basis: 'ai_estimate' };
  }
  return null;
}
