import { PredictionBucket } from "../../../../generated/prisma/client.js";

export const predictionBucketFromRequest = (
  bucket: "0-5" | "6-10" | "11+",
): PredictionBucket => {
  switch (bucket) {
    case "0-5":
      return PredictionBucket.ZERO_TO_FIVE;
    case "6-10":
      return PredictionBucket.SIX_TO_TEN;
    case "11+":
      return PredictionBucket.ELEVEN_PLUS;
  }
};

export const bucketForRuns = (runs: number): PredictionBucket => {
  if (runs <= 5) return PredictionBucket.ZERO_TO_FIVE;
  if (runs <= 10) return PredictionBucket.SIX_TO_TEN;
  return PredictionBucket.ELEVEN_PLUS;
};

export const predictionPoints = (
  predicted: PredictionBucket,
  actual: PredictionBucket,
): number => {
  if (predicted === actual) return 10;

  const positions: Record<PredictionBucket, number> = {
    [PredictionBucket.ZERO_TO_FIVE]: 0,
    [PredictionBucket.SIX_TO_TEN]: 1,
    [PredictionBucket.ELEVEN_PLUS]: 2,
  };

  return Math.abs(positions[predicted] - positions[actual]) === 1 ? 3 : 0;
};
