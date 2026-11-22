export interface BodyScanEstimate {
  bodyFat: number;
  bodyFatLow: number;
  bodyFatHigh: number;
  bodyType: string;
  muscleMass: string;
  confidence: string;
  assessment: string;
  nutritionFocus: string;
}

export function validateBodyScanEstimate(input: unknown): BodyScanEstimate {
  const invalid = () => new Error('The analysis did not return a complete visual estimate. Please try again or retake clearer photos. Nothing has been saved.');
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw invalid();
  const value = input as Record<string, unknown>;
  const percentage = (input: unknown): input is number => typeof input === 'number' && Number.isFinite(input) && input > 0 && input < 100;
  const bf = value.bodyFatPercent; const low = value.bodyFatLow; const high = value.bodyFatHigh;
  if (value.imageUsable !== true || !percentage(bf) || !percentage(low) || !percentage(high) || low >= high || low > bf || high < bf) throw invalid();
  const bodyFat = Math.round(bf); const bodyFatLow = Math.round(low); const bodyFatHigh = Math.round(high);
  if (bodyFatLow <= 0 || bodyFatHigh >= 100 || bodyFatLow >= bodyFatHigh || bodyFat < bodyFatLow || bodyFat > bodyFatHigh) throw invalid();
  const bodyTypes = ['ectomorph', 'mesomorph', 'endomorph', 'ecto-mesomorph', 'endo-mesomorph'];
  if (typeof value.bodyType !== 'string' || !bodyTypes.includes(value.bodyType) ||
    typeof value.muscleMass !== 'string' || !['low', 'moderate', 'high'].includes(value.muscleMass) ||
    typeof value.confidence !== 'string' || !['low', 'medium', 'high'].includes(value.confidence)) throw invalid();
  if (typeof value.assessment !== 'string' || !value.assessment.trim() || value.assessment.length > 800 ||
    typeof value.nutritionFocus !== 'string' || !value.nutritionFocus.trim() || value.nutritionFocus.length > 800) throw invalid();
  // The model supplies this range and qualitative confidence. Neither is a
  // calibrated accuracy score or a statistical confidence interval.
  return { bodyFat, bodyFatLow, bodyFatHigh, bodyType: value.bodyType, muscleMass: value.muscleMass,
    confidence: value.confidence, assessment: value.assessment.trim(), nutritionFocus: value.nutritionFocus.trim() };
}

export function readSavedBodyScanEstimate(input: unknown): BodyScanEstimate | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const value = input as Record<string, unknown>;
  try { return validateBodyScanEstimate({ ...value, imageUsable: true, bodyFatPercent: value.bodyFat }); }
  catch { return null; }
}
