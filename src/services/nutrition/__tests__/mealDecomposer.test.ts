import { describe, it } from 'node:test';
import assert from 'node:assert';
import {
  tryParseOrRepairJson,
  parseVisionMealResponse,
  decomposeMealWithGemma,
  decomposeMealText,
  getDecomposedIngredientsForLoggedFood,
} from '../mealDecomposer';
import { useNutritionStore } from '../../../store/useNutritionStore';

describe('Meal Decomposer Truncated Vision JSON Repair', () => {
  it('repairs truncated vision JSON and recovers completed ingredients', () => {
    const truncatedOutput = `\`\`\`json
{
  "dishTitle": "Roasted Pork Ribs with Pickled Vegetables",
  "ingredients": [
    {
      "name": "Pork ribs",
      "quantityGrams": 200,
      "calories": 480,
      "proteinGrams": 40,
      "carbsGrams": 0,
      "fatGrams": 35
    },
    {
      "name": "Pickled red cabbage",
      "quantityGrams": 30,
      "calories": 15,
      "proteinGrams": 0.5,
      "carbsGrams": 3,
      "fatGrams": 0.1
    },
    {
      "name": "Pickled green pepper",
      "quantityGrams": 15,
      "calories": 10,
      "proteinGrams": 0.3,
      "carbsGrams": 2,
      "fatGrams": 0.1
    },
    {
      "name": "Pickled jalapeño",
      "quantityGrams": 15,
      "calories": 8,
      "proteinGrams": 0.2,
      "carbsGrams": 1.5,
      "fatGrams": 0.1,
`;

    const repaired = tryParseOrRepairJson(truncatedOutput);
    assert.ok(repaired, 'Should repair truncated JSON');
    assert.strictEqual(repaired.dishTitle, 'Roasted Pork Ribs with Pickled Vegetables');
    assert.strictEqual(repaired.ingredients.length, 3, 'Should recover the 3 fully completed ingredients');
    assert.strictEqual(repaired.ingredients[0].name, 'Pork ribs');
    assert.strictEqual(repaired.ingredients[0].quantityGrams, 200);

    const decomp = parseVisionMealResponse(truncatedOutput);
    assert.ok(decomp, 'Should produce a valid MealDecompositionResult');
    assert.strictEqual(decomp.dishTitle, 'Roasted Pork Ribs with Pickled Vegetables');
    assert.ok(decomp.totalGrams < 400, `Total grams should be reasonable (~245g), got ${decomp.totalGrams}g`);
  });

  it('never treats raw JSON lines as separate 100g ingredients', async () => {
    const brokenJson = `\`\`\`json
{
  "dishTitle": "BBQ Pork Ribs",
  "ingredients": [
    {
      "name": "Pork ribs"
`;

    const decomp = await decomposeMealWithGemma(brokenJson);
    assert.ok(decomp, 'Should produce a decomposition');
    // Ensure total grams is reasonable for BBQ Pork Ribs and not thousands of grams
    assert.ok(
      decomp.totalGrams < 1000,
      `Should not balloon to thousands of grams, got ${decomp.totalGrams}g`
    );
  });
});

describe('Meal Decomposer Unknown Food Handling', () => {
  it('marks unmatched Indian foods as unknown with 0 calories instead of inventing 150 kcal', () => {
    for (const food of ['dal', 'idli', 'paneer', 'masala dosa']) {
      const result = decomposeMealText(food);
      assert.strictEqual(result.ingredients.length, 1, `Expected 1 ingredient for "${food}"`);
      assert.strictEqual(
        result.ingredients[0].isUnknown,
        true,
        `Expected "${food}" to be flagged isUnknown: true`
      );
      assert.strictEqual(
        result.totalNutrients.calories,
        0,
        `Expected 0 calories for unknown "${food}", got ${result.totalNutrients.calories}`
      );
      assert.strictEqual(result.hasUnknownIngredients, true);
    }
  });

  it('preserves matched foods in mixed meals while flagging unknown items', () => {
    const result = decomposeMealText('2 roti and dal');
    assert.strictEqual(result.ingredients.length, 2);

    const roti = result.ingredients[0];
    assert.ok(roti.matchedFoodItem, 'Expected "2 roti" to match USDA chapati/roti');
    assert.ok(!roti.isUnknown, 'Matched food should not be marked unknown');
    assert.strictEqual(roti.quantityGrams, 136);
    assert.strictEqual(roti.nutrients.calories, 404);

    const dal = result.ingredients[1];
    assert.strictEqual(dal.isUnknown, true);
    assert.strictEqual(dal.nutrients.calories, 0);

    assert.strictEqual(result.totalNutrients.calories, 404);
    assert.strictEqual(result.hasUnknownIngredients, true);
  });

  it('still matches "2 roti" accurately with no unknown flag', () => {
    const result = decomposeMealText('2 roti');
    assert.strictEqual(result.ingredients.length, 1);
    assert.ok(result.ingredients[0].matchedFoodItem);
    assert.ok(!result.ingredients[0].isUnknown);
    assert.strictEqual(result.totalGrams, 136);
    assert.strictEqual(result.totalNutrients.calories, 404);
    assert.ok(!result.hasUnknownIngredients);
  });

  it('does not invent 350 or 150 kcal for empty or gibberish input', () => {
    for (const input of ['', 'xyzunknownfood']) {
      const result = decomposeMealText(input);
      assert.strictEqual(result.ingredients.length, 1);
      assert.strictEqual(result.ingredients[0].isUnknown, true);
      assert.strictEqual(result.totalNutrients.calories, 0);
      assert.strictEqual(result.hasUnknownIngredients, true);
    }
  });

  it('loads legacy saved meals where isUnknown is omitted', () => {
    const legacyIngredients = getDecomposedIngredientsForLoggedFood({
      name: 'Chicken and Rice',
      consumedGrams: 300,
      source: 'ai_decomposed',
      decomposedIngredients: [
        {
          name: 'Chicken breast (150g)',
          quantityGrams: 150,
          nutrients: {
            calories: 248,
            proteinGrams: 46.5,
            carbsGrams: 0,
            fatGrams: 5.4,
            fiberGrams: 0,
            vitaminA_mcg: 9,
            vitaminC_mg: 0,
            vitaminD_mcg: 0.2,
            vitaminB12_mcg: 0.5,
            vitaminE_mg: 0.4,
            iron_mg: 1.5,
            calcium_mg: 22,
            magnesium_mg: 44,
            potassium_mg: 384,
            sodium_mg: 111,
            zinc_mg: 1.5,
          },
        },
      ],
    });
    assert.strictEqual(legacyIngredients.length, 1);
    assert.strictEqual(legacyIngredients[0].isUnknown, undefined);
    assert.strictEqual(legacyIngredients[0].nutrients.calories, 248);
  });

  it('preserves isUnknown through useNutritionStore.logFood and reload', () => {
    const result = decomposeMealText('2 roti and dal');
    const testDate = '2027-01-01';
    useNutritionStore
      .getState()
      .logFood(result.asFoodItem, 'lunch', 1, result.totalGrams, testDate);

    const logged = useNutritionStore.getState().getDailyLog(testDate).foods;
    const saved = logged[logged.length - 1];
    assert.ok(saved.decomposedIngredients, 'Expected decomposedIngredients to be saved');
    assert.strictEqual(saved.decomposedIngredients.length, 2);
    assert.ok(!saved.decomposedIngredients[0].isUnknown);
    assert.strictEqual(saved.decomposedIngredients[1].isUnknown, true);
    assert.strictEqual(saved.decomposedIngredients[1].nutrients.calories, 0);
  });
});

