import { describe, it } from 'node:test';
import assert from 'node:assert';
import {
  extractNutritionFromLabelPhoto,
  buildFoodItemFromLabel,
  parseNutritionLabelText,
} from '../nutritionLabelExtractor';

describe('Nutrition Label Extractor', () => {
  it('returns setup message and makes no network call when config or apiKey is missing', async () => {
    const originalFetch = globalThis.fetch;
    let fetchCalled = false;
    globalThis.fetch = (async () => {
      fetchCalled = true;
      throw new Error('fetch should not be called');
    }) as typeof fetch;

    try {
      const noConfig = await extractNutritionFromLabelPhoto('file://label.jpg', 'abc123');
      assert.strictEqual(noConfig.success, false);
      assert.strictEqual(fetchCalled, false, 'fetch should not be called without config');
      assert.match(
        noConfig.errorMessage || '',
        /Settings/i,
        `Expected setup message mentioning Settings, got: ${noConfig.errorMessage}`
      );

      const blankKey = await extractNutritionFromLabelPhoto('file://label.jpg', 'abc123', {
        baseUrl: 'https://api.openai.com/v1',
        apiKey: '   ',
        modelName: 'gpt-4o',
      });
      assert.strictEqual(blankKey.success, false);
      assert.strictEqual(fetchCalled, false, 'fetch should not be called with blank apiKey');
      assert.match(
        blankKey.errorMessage || '',
        /Settings/i,
        `Expected setup message mentioning Settings, got: ${blankKey.errorMessage}`
      );
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('never defaults brand to Open Food Facts NutriSight', () => {
    const built = buildFoodItemFromLabel({
      productName: 'Test Oats',
      servingSizeGrams: 40,
      servingUnitName: '40g',
      calories: 150,
      proteinGrams: 5,
      carbsGrams: 27,
      fatGrams: 3,
    });
    assert.strictEqual(built.brand, 'Scanned Label');
    assert.notStrictEqual(built.brand, 'Open Food Facts NutriSight');

    const parsed = parseNutritionLabelText(
      'Test Granola\nServing size 50g\nCalories 200\nProtein 6g\nCarbs 30g\nFat 7g'
    );
    assert.strictEqual(parsed.success, true);
    assert.strictEqual(parsed.data?.brand, 'Scanned Label');
    assert.strictEqual(parsed.asFoodItem?.brand, 'Scanned Label');
  });
});
