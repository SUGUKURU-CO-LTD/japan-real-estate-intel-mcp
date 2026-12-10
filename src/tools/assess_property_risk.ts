import type { AssessRiskInput, AssessRiskOutput } from '../schemas.js';
import { resolveLocation } from '../prefecture/location-normalizer.js';
import { getLoader } from '../data-loaders/index.js';
import { computeRisk } from '../analysis/risk_score.js';
import { geocode } from '../data/geocode.js';

export function assessPropertyRisk(input: AssessRiskInput): AssessRiskOutput {
  const loc = resolveLocation(input.prefecture, input.address);
  const prefKey = loc.prefKey;
  const loader = getLoader(prefKey);
  let lat: number;
  let lng: number;
  let city: string;

  if (input.latlng) {
    lat = input.latlng.lat;
    lng = input.latlng.lng;
    city = loc.area || input.address;
  } else {
    const coords = geocode(input.address, prefKey) ?? (loc.area ? geocode(loc.area, prefKey) : undefined);
    if (!coords) {
      return {
        prefecture: loc.prefDisplay,
        city: loc.area || input.address,
        floodRisk: {
          level: 'low',
          probability: 0,
          description: `住所が${loader.displayName}内で特定できませんでした（収録例: ${loc.sampleCities.slice(0, 4).join('・')}）。`,
        },
        overallRiskScore: 0,
        recommendations: [
          `住所を${loader.displayName}内の市区町村名を含む形式（例: ${loc.sampleCities.slice(0, 3).join('、')}）で再入力するか、latlng座標を指定してください。`,
        ],
        adjustedPriceImpact: 0,
      };
    }
    lat = coords.lat;
    lng = coords.lng;
    city = loc.area || input.address;
  }

  const risk = computeRisk(lat, lng, city, input.riskTypes, prefKey);

  return {
    prefecture: loc.prefDisplay,
    city,
    floodRisk: risk.floodRisk,
    overallRiskScore: risk.overallScore,
    recommendations: risk.recommendations,
    adjustedPriceImpact: risk.adjustedPriceImpact,
  };
}
