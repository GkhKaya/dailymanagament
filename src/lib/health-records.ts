import { connectDB } from "@/lib/db";
import { DailyLog } from "@/models/DailyLog";
import { User } from "@/models/User";
import { WeightLog } from "@/models/WeightLog";
import { calculateBMR, calculateAge, calculateStepsCalories } from "@/lib/calories";

/*
 * Health writes that take the user id explicitly, shared by the server actions (signed-in user)
 * and the Apple Health / Health Connect import endpoint (token user).
 * Not a "use server" file, so clients cannot call these with another user's id.
 */

export async function recordExercise(userId: string, data: { date: string; name: string; duration_minutes: number; calories_burned: number; step_count?: number }, isEn: boolean) {
  try {
    await connectDB();
    const targetDate = new Date(data.date);
    targetDate.setUTCHours(0, 0, 0, 0);
    
    const user = await User.findById(userId);
    const isStepEntry = data.name === "Adım Sayısı" && Number.isFinite(data.step_count) && (data.step_count || 0) > 0;

    if (!Number.isFinite(data.duration_minutes) || data.duration_minutes < 0 || !Number.isFinite(data.calories_burned) || data.calories_burned < 0) {
      return { success: false, error: "Egzersiz bilgileri geçersiz." };
    }

    if (data.name === "Adım Sayısı" && !isStepEntry) {
      return { success: false, error: "Geçerli bir adım sayısı girin." };
    }

    const netCalories = isStepEntry
      ? calculateStepsCalories(user?.current_weight_kg || 0, data.step_count!)
      : data.calories_burned;

    if (isStepEntry && (!user?.current_weight_kg || !user.profile?.height_cm || !user.profile?.birth_date)) {
      return { 
        success: false, 
        error: isEn 
          ? "Height, weight, and birth date are required to calculate step calories." 
          : "Adım kalorisi için boy, kilo ve doğum tarihi bilgileri eksiksiz olmalıdır." 
      };
    }

    let log = await DailyLog.findOne({ user_id: userId, date: targetDate });
    if (!log) {
      log = new DailyLog({
        user_id: userId,
        date: targetDate,
        meals: { breakfast: [], lunch: [], dinner: [], snack: [] },
        sleep: { duration_minutes: 0, calories_burned: 0 },
        exercises: [],
        totals: { calories_consumed: 0, calories_burned_exercise: 0, calories_burned_sleep: 0, calories_burned_bmr: 0, protein_g: 0, carbs_g: 0, fat_g: 0 }
      });
    }

    if (isStepEntry) {
      const age = calculateAge(user!.profile.birth_date);
      const bmr = calculateBMR(user!.current_weight_kg!, user!.profile.height_cm!, age, user!.profile.gender);
      log.exercises = log.exercises.filter((exercise: { step_count?: number }) => !exercise.step_count);
      log.bmr_added = true;
      log.totals.calories_burned_bmr = bmr + netCalories;
    }

    log.exercises.push({
      name: data.name,
      duration_minutes: data.duration_minutes,
      calories_burned: netCalories,
      source: isStepEntry ? "estimated" : "manual",
      ...(isStepEntry ? { step_count: data.step_count } : {})
    });

    if (!isStepEntry) log.totals.calories_burned_exercise += netCalories;
    
    await log.save();
    return { success: true, netCalories, bmr: isStepEntry ? log.totals.calories_burned_bmr : undefined };
  } catch (e: unknown) {
    const err = e as Error;
    return { success: false, error: err.message };
  }
}

export async function recordSleep(userId: string, data: { date: string; duration_minutes: number; quality?: string }) {
  try {
    await connectDB();
    const targetDate = new Date(data.date);
    targetDate.setUTCHours(0, 0, 0, 0);
    
    const user = await User.findById(userId);
    const weight = user?.current_weight_kg || 70;
    
    // Estimate sleep calories: ~0.9 kcal/kg/hour
    const calories_burned = Math.round((data.duration_minutes / 60) * 0.9 * weight);
    
    let log = await DailyLog.findOne({ user_id: userId, date: targetDate });
    if (!log) {
      log = new DailyLog({
        user_id: userId,
        date: targetDate,
        meals: { breakfast: [], lunch: [], dinner: [], snack: [] },
        exercises: [],
        totals: { calories_consumed: 0, calories_burned_exercise: 0, calories_burned_sleep: 0, calories_burned_bmr: 0, protein_g: 0, carbs_g: 0, fat_g: 0 }
      });
    }

    // Automatically add BMR if not added yet
    if (!log.bmr_added && user?.current_weight_kg && user?.profile?.height_cm && user?.profile?.birth_date) {
      const currentWeight = user.current_weight_kg;
      const age = calculateAge(user.profile.birth_date);
      const bmr = calculateBMR(currentWeight, user.profile.height_cm, age, user.profile.gender);
      
      log.bmr_added = true;
      if (!log.totals) log.totals = { calories_consumed: 0, calories_burned_exercise: 0, calories_burned_sleep: 0, calories_burned_bmr: 0, protein_g: 0, carbs_g: 0, fat_g: 0 };
      log.totals.calories_burned_bmr = bmr;
    }

    // Subtract old sleep calories if exists
    if (log.sleep?.calories_burned) {
      log.totals.calories_burned_sleep -= log.sleep.calories_burned;
    }

    log.sleep = {
      duration_minutes: data.duration_minutes,
      calories_burned: calories_burned,
      quality: data.quality
    };
    log.totals.calories_burned_sleep += calories_burned;
    
    await log.save();
    return { success: true };
  } catch (e: unknown) {
    const err = e as Error;
    return { success: false, error: err.message };
  }
}

export async function recordWeight(userId: string, data: { date: string; weight: number; note?: string }) {
  try {
    await connectDB();

    // Safely drop old unique index on MongoDB if it still exists in the database
    try {
      await WeightLog.collection.dropIndex('user_id_1_date_1');
    } catch (e) {
      // Index already dropped or doesn't exist
    }

    const logDate = new Date();

    const weightLog = new WeightLog({
      user_id: userId,
      date: logDate,
      weight_kg: data.weight,
      note: data.note || null
    });
    await weightLog.save();

    // Update current user profile with latest weight & recalculated target calories
    const user = await User.findById(userId).lean();
    
    if (user && user.profile) {
      const age = calculateAge(user.profile.birth_date);
      const height = user.profile.height_cm || 170;

      const oldWeight = user.current_weight_kg || data.weight;
      const oldBmr = calculateBMR(oldWeight, height, age, user.profile.gender);
      const multipliers: Record<string, number> = { sedentary: 1.2, light: 1.375, moderate: 1.55, active: 1.725, very_active: 1.9 };
      const oldTdee = Math.round(oldBmr * (multipliers[user.profile.activity_level || 'sedentary'] || 1.2));
      const oldTarget = user.settings?.daily_calorie_goal || oldTdee;
      const deficit = oldTarget - oldTdee;

      const newBmr = calculateBMR(data.weight, height, age, user.profile.gender);
      const newTdee = Math.round(newBmr * (multipliers[user.profile.activity_level || 'sedentary'] || 1.2));
      const newTarget = Math.max(1200, newTdee + deficit);
      
      await User.updateOne(
        { _id: userId },
        { 
          $set: { 
            current_weight_kg: data.weight,
            "settings.daily_calorie_goal": newTarget
          } 
        }
      );
    } else {
      await User.updateOne(
        { _id: userId },
        { $set: { current_weight_kg: data.weight } }
      );
    }

    return { success: true };
  } catch (e: unknown) {
    const err = e as Error;
    console.error(err);
    return { success: false, error: err.message };
  }
}
