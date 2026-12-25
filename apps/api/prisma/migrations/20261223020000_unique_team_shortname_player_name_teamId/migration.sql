-- Add unique constraint to Team.shortName
ALTER TABLE "Team" ADD CONSTRAINT "Team_shortName_key" UNIQUE ("shortName");

-- Add unique constraint to Player(name, teamId)
ALTER TABLE "Player" ADD CONSTRAINT "Player_name_teamId_key" UNIQUE ("name", "teamId");
