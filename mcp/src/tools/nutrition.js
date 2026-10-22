import { z } from 'zod';
import { ACTIVITY, GOALS, LIMITS, invalidField, scale, sum, targets } from '../../../src/tools/nutrition/calculator.js';
import { FOOD_BY_ID, FOOD_CATEGORIES, NAME_LOCALES, foodName, searchFoods } from '../../../src/tools/nutrition/foods.js';
import { isFoodBarcode, lookupBarcode } from '../../../src/tools/nutrition/openfoodfacts.js';
import { MEALS, recipeText, suggestRecipes } from '../../../src/tools/nutrition/recipes.js';

const reply = (text) => ({ content: [{ type: 'text', text }] });
const round = (value, digits = 0) => Math.round(value * 10 ** digits) / 10 ** digits;
const macros = (n) => `${round(n.kcal)} kcal, protein ${round(n.protein, 1)} g, carbs ${round(n.carbs, 1)} g, fat ${round(n.fat, 1)} g, fibre ${round(n.fiber ?? 0, 1)} g`;
const LANGUAGE = z.enum(NAME_LOCALES).optional().describe('Language of food and recipe names; default en');

export function register(server) {
  server.registerTool(
    'nutrition_targets',
    {
      title: 'Daily calorie and macro targets',
      description:
        'Daily calories, protein, carbohydrates, fat, fibre and water for an adult, from the Mifflin-St Jeor resting energy times an activity factor, ' +
        'with 250-750 kcal taken off to lose weight or added to gain (never below 1200 kcal for women, 1500 for men). Also BMI. Estimates, not medical advice.',
      inputSchema: {
        sex: z.enum(['female', 'male']),
        age: z.number().min(LIMITS.age[0]).max(LIMITS.age[1]).describe('Years'),
        height: z.number().min(LIMITS.height[0]).max(LIMITS.height[1]).describe('cm'),
        weight: z.number().min(LIMITS.weight[0]).max(LIMITS.weight[1]).describe('kg'),
        activity: z.enum(Object.keys(ACTIVITY)).describe('sedentary (desk job), light (exercise 1-3 days/week), moderate (3-5), active (6-7), veryActive (physical job or twice a day)'),
        goal: z.enum(Object.keys(GOALS)).optional().describe('kcal a day: loseFast -750, lose -500, loseSlow -250, maintain (default), gainSlow +250, gain +500'),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ goal = 'maintain', ...body }) => {
      const profile = { ...body, goal };
      const bad = invalidField(profile);
      if (bad) throw new Error(`Check ${bad}`);
      const t = targets(profile);
      return reply(
        [
          `Daily target: ${t.kcal} kcal`,
          `Protein ${t.protein} g, carbs ${t.carbs} g, fat ${t.fat} g, fibre ${t.fiber} g, water about ${t.water / 1000} l from food and drink`,
          `Resting energy (BMR): ${t.bmr} kcal; with activity (TDEE): ${t.tdee} kcal`,
          `BMI ${round(t.bmi.value, 1)} (${t.bmi.band})`,
          ...(t.weeklyChangeKg ? [`Expected change: about ${t.weeklyChangeKg > 0 ? '+' : ''}${t.weeklyChangeKg} kg a week`] : []),
          ...(t.clamped ? ['The goal would go below the safe minimum, so the target stops there.'] : []),
        ].join('\n'),
      );
    },
  );

  server.registerTool(
    'food_search',
    {
      title: 'Search everyday foods',
      description:
        `Looks up everyday foods (${FOOD_CATEGORIES.join(', ')}) in a built-in list of about 170, with Romanian dishes, ` +
        'and gives their calories and macros per 100 g and a usual portion. Names match in the chosen language, in English or in any other. Offline.',
      inputSchema: {
        query: z.string().describe('e.g. "chicken breast", "măr", "sarmale"; empty lists the category'),
        category: z.enum(FOOD_CATEGORIES).optional(),
        language: LANGUAGE,
        limit: z.number().int().min(1).max(50).optional().describe('Default 10'),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ query, category, language = 'en', limit = 10 }) => {
      const foods = searchFoods(query, language, { category, limit });
      if (!foods.length) return reply(`No food matches "${query}". Use food_barcode for packaged products.`);
      return reply(
        foods
          .map((food) => `- ${foodName(food, language)} [${food.id}]: per 100 g ${macros(food)}; 1 ${food.portion} = ${food.portionGrams} g (${round((food.kcal * food.portionGrams) / 100)} kcal)`)
          .join('\n'),
      );
    },
  );

  server.registerTool(
    'meal_nutrition',
    {
      title: 'Nutrition of a meal',
      description:
        'Adds up the calories and macros of foods from food_search (by id) in grams or portions, item by item and in total. ' +
        'For packaged food, pass its values per 100 g from food_barcode as a custom item.',
      inputSchema: {
        items: z
          .array(
            z.object({
              food: z.string().optional().describe('Id from food_search, e.g. "banana"'),
              name: z.string().optional().describe('Custom item name, with per100'),
              per100: z.object({ kcal: z.number(), protein: z.number(), carbs: z.number(), fat: z.number(), fiber: z.number().optional() }).optional(),
              grams: z.number().positive().optional(),
              portions: z.number().positive().optional().describe('Of the food’s usual portion (default 1 when grams is missing)'),
            }),
          )
          .min(1),
        language: LANGUAGE,
      },
      annotations: { readOnlyHint: true },
    },
    async ({ items, language = 'en' }) => {
      const lines = [];
      const values = [];
      for (const item of items) {
        const food = item.food ? FOOD_BY_ID.get(item.food) : null;
        if (item.food && !food) throw new Error(`Unknown food id "${item.food}"; find it with food_search`);
        const per100 = food ?? item.per100;
        if (!per100) throw new Error('Each item needs a food id or per100 values');
        if (!food && !item.grams) throw new Error(`Give grams for ${item.name ?? 'the custom item'}`);
        const grams = item.grams ?? (item.portions ?? 1) * food.portionGrams;
        const value = scale(per100, grams);
        values.push(value);
        lines.push(`- ${food ? foodName(food, language) : (item.name ?? 'Custom')}, ${round(grams)} g: ${macros(value)}`);
      }
      return reply([...lines, '', `Total: ${macros(sum(values))}`].join('\n'));
    },
  );

  server.registerTool(
    'food_barcode',
    {
      title: 'Packaged food by barcode',
      description:
        'Calories and macros of a packaged product from its EAN/UPC barcode (8, 12, 13 or 14 digits), from Open Food Facts. ' +
        'Only the code is sent. Use code_read first to get the code from a photo.',
      inputSchema: {
        code: z.string().describe('Digits only, e.g. "5449000000996"'),
        grams: z.number().positive().optional().describe('Also give the values for this amount'),
        language: LANGUAGE,
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ code, grams, language = 'en' }) => {
      const digits = code.replace(/\s/g, '');
      if (!isFoodBarcode(digits)) throw new Error('A food barcode has 8, 12, 13 or 14 digits');
      const product = await lookupBarcode(digits, language);
      if (!product) return reply(`Product ${digits} is not in Open Food Facts (or has no energy value). Read the values from its label.`);
      return reply(
        [
          `${product.name}${product.brand ? ` (${product.brand})` : ''} [${product.code}]`,
          `Per 100 g: ${macros(product)}`,
          ...(product.serving ? [`Per serving of ${product.serving} g: ${macros(scale(product, product.serving))}`] : []),
          ...(grams ? [`For ${grams} g: ${macros(scale(product, grams))}`] : []),
          'Source: Open Food Facts (ODbL)',
        ].join('\n'),
      );
    },
  );

  server.registerTool(
    'recipe_suggest',
    {
      title: 'Recipe ideas for what is left of the day',
      description:
        'Suggests built-in recipes (breakfast, lunch, dinner, snack; Romanian dishes included) whose serving fits the calories left, ' +
        'preferring protein-rich ones, with nutrition per serving, ingredients and steps in the chosen language.',
      inputSchema: {
        kcal: z.number().describe('Calories left for the day'),
        protein: z.number().optional().describe('Protein left, g'),
        meal: z.enum(MEALS).optional(),
        language: LANGUAGE,
        limit: z.number().int().min(1).max(10).optional().describe('Default 3'),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ kcal, protein = 0, meal, language = 'en', limit = 3 }) => {
      const recipes = suggestRecipes({ kcal, protein }, { meal, limit });
      return reply(
        recipes
          .map((recipe) => {
            const [name, ...steps] = recipeText(recipe, language);
            return [
              `## ${name} (${recipe.meal}, ${recipe.minutes} min, serves ${recipe.servings})`,
              `Per serving: ${macros(recipe.perServing)}`,
              `Ingredients: ${recipe.ingredients.map(([id, g]) => `${foodName(FOOD_BY_ID.get(id), language)} ${g} g`).join(', ')}`,
              ...steps.map((step, i) => `${i + 1}. ${step}`),
            ].join('\n');
          })
          .join('\n\n'),
      );
    },
  );
}
