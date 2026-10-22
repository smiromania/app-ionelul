/**
 * Daily energy and macro targets: Mifflin-St Jeor resting energy, an activity
 * factor, a goal adjustment, then protein by body weight, fat by share of
 * energy and carbohydrates for the rest. Pure, so the MCP server can use it.
 */

export const ACTIVITY = { sedentary: 1.2, light: 1.375, moderate: 1.55, active: 1.725, veryActive: 1.9 };

/** Daily kcal change for each goal: 500 kcal is about 0.5 kg a week. */
export const GOALS = { loseFast: -750, lose: -500, loseSlow: -250, maintain: 0, gainSlow: 250, gain: 500 };

/** Below these, a diet needs medical supervision; targets never go lower. */
export const MIN_KCAL = { female: 1200, male: 1500 };

const KCAL_PER_G = { protein: 4, carbs: 4, fat: 9 };

export const LIMITS = { age: [15, 100], height: [120, 230], weight: [35, 300] };

/** The first field out of range (age, height, weight) or of an unknown kind, else null. */
export function invalidField(profile) {
  if (!['female', 'male'].includes(profile.sex)) return 'sex';
  for (const [key, [min, max]] of Object.entries(LIMITS)) {
    const value = profile[key];
    if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) return key;
  }
  if (!(profile.activity in ACTIVITY)) return 'activity';
  if (!(profile.goal in GOALS)) return 'goal';
  return null;
}

/** Resting energy, kcal a day (Mifflin-St Jeor, 1990). */
export const bmr = ({ sex, age, height, weight }) => 10 * weight + 6.25 * height - 5 * age + (sex === 'male' ? 5 : -161);

export function bmi(height, weight) {
  const value = weight / (height / 100) ** 2;
  // WHO adult bands.
  const band = value < 18.5 ? 'under' : value < 25 ? 'normal' : value < 30 ? 'over' : 'obese';
  return { value, band };
}

/** Protein g per kg of body weight: more while losing weight, to keep muscle. */
const proteinPerKg = (goal) => (goal.startsWith('lose') ? 2 : goal.startsWith('gain') ? 1.8 : 1.6);

/**
 * @param {{ sex: 'female'|'male', age: number, height: number, weight: number, activity: keyof ACTIVITY, goal: keyof GOALS }} profile
 *   height in cm, weight in kg
 */
export function targets(profile) {
  const rest = bmr(profile);
  const tdee = rest * ACTIVITY[profile.activity];
  const wanted = tdee + GOALS[profile.goal];
  const floor = MIN_KCAL[profile.sex];
  const kcal = Math.round(Math.max(wanted, floor));
  // Protein by weight, but never more than a third of the energy.
  const protein = Math.round(Math.min(profile.weight * proteinPerKg(profile.goal), kcal / 3 / KCAL_PER_G.protein));
  const fat = Math.round((kcal * 0.3) / KCAL_PER_G.fat);
  const carbs = Math.max(0, Math.round((kcal - protein * KCAL_PER_G.protein - fat * KCAL_PER_G.fat) / KCAL_PER_G.carbs));
  return {
    bmr: Math.round(rest),
    tdee: Math.round(tdee),
    kcal,
    clamped: wanted < floor,
    protein,
    carbs,
    fat,
    // 14 g per 1000 kcal (US Dietary Guidelines).
    fiber: Math.round((kcal / 1000) * 14),
    // About 35 ml per kg, from food and drink together.
    water: Math.round((profile.weight * 35) / 50) * 50,
    bmi: bmi(profile.height, profile.weight),
    weeklyChangeKg: Math.round((((kcal - tdee) * 7) / 7700) * 100) / 100,
  };
}

/** Nutrition of `grams` of something given per 100 g. */
export function scale(per100, grams) {
  const k = grams / 100;
  return {
    kcal: per100.kcal * k,
    protein: per100.protein * k,
    carbs: per100.carbs * k,
    fat: per100.fat * k,
    fiber: (per100.fiber ?? 0) * k,
  };
}

export function sum(items) {
  const total = { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 };
  for (const item of items) for (const key of Object.keys(total)) total[key] += item[key] ?? 0;
  return total;
}
