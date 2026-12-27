-- Add strike state columns to Innings
ALTER TABLE "Innings" ADD COLUMN "currentStrikerId" UUID;
ALTER TABLE "Innings" ADD COLUMN "currentNonStrikerId" UUID;
ALTER TABLE "Innings" ADD COLUMN "lastOverBowlerId" UUID;

-- Add foreign key constraints to Player
ALTER TABLE "Innings" ADD CONSTRAINT "Innings_currentStrikerId_fkey" FOREIGN KEY ("currentStrikerId") REFERENCES "Player"("id");
ALTER TABLE "Innings" ADD CONSTRAINT "Innings_currentNonStrikerId_fkey" FOREIGN KEY ("currentNonStrikerId") REFERENCES "Player"("id");
ALTER TABLE "Innings" ADD CONSTRAINT "Innings_lastOverBowlerId_fkey" FOREIGN KEY ("lastOverBowlerId") REFERENCES "Player"("id");
