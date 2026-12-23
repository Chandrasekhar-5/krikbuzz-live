-- Cross-table integrity rules which Prisma's relation DSL cannot express.

CREATE FUNCTION "validate_innings_match_teams"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM "MatchCycle" AS mc
    JOIN "Match" AS m ON m."id" = mc."matchId"
    WHERE mc."id" = NEW."cycleId"
      AND (
        (NEW."battingTeamId" = m."homeTeamId" AND NEW."bowlingTeamId" = m."awayTeamId")
        OR (NEW."battingTeamId" = m."awayTeamId" AND NEW."bowlingTeamId" = m."homeTeamId")
      )
  ) THEN
    RAISE EXCEPTION 'innings teams must be the two teams assigned to its match';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "Innings_match_teams_check"
  BEFORE INSERT OR UPDATE OF "cycleId", "battingTeamId", "bowlingTeamId" ON "Innings"
  FOR EACH ROW EXECUTE FUNCTION "validate_innings_match_teams"();

CREATE FUNCTION "validate_cycle_winner"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."winnerTeamId" IS NOT NULL AND NOT EXISTS (
    SELECT 1
    FROM "Match" AS m
    WHERE m."id" = NEW."matchId"
      AND NEW."winnerTeamId" IN (m."homeTeamId", m."awayTeamId")
  ) THEN
    RAISE EXCEPTION 'cycle winner must be a team assigned to its match';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "MatchCycle_winner_match_team_check"
  BEFORE INSERT OR UPDATE OF "matchId", "winnerTeamId" ON "MatchCycle"
  FOR EACH ROW EXECUTE FUNCTION "validate_cycle_winner"();

CREATE FUNCTION "validate_match_squad_player"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM "Match" AS m
    JOIN "Player" AS p ON p."id" = NEW."playerId"
    WHERE m."id" = NEW."matchId"
      AND p."teamId" IN (m."homeTeamId", m."awayTeamId")
  ) THEN
    RAISE EXCEPTION 'match squad player must belong to a team assigned to the match';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "MatchSquad_player_match_team_check"
  BEFORE INSERT OR UPDATE OF "matchId", "playerId" ON "MatchSquad"
  FOR EACH ROW EXECUTE FUNCTION "validate_match_squad_player"();

CREATE FUNCTION "validate_delivery_participants"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  batting_team_id UUID;
  bowling_team_id UUID;
BEGIN
  SELECT i."battingTeamId", i."bowlingTeamId"
    INTO batting_team_id, bowling_team_id
    FROM "Innings" AS i
   WHERE i."id" = NEW."inningsId";

  IF NOT EXISTS (SELECT 1 FROM "Player" WHERE "id" = NEW."strikerId" AND "teamId" = batting_team_id)
    OR NOT EXISTS (SELECT 1 FROM "Player" WHERE "id" = NEW."nonStrikerId" AND "teamId" = batting_team_id)
    OR NOT EXISTS (SELECT 1 FROM "Player" WHERE "id" = NEW."bowlerId" AND "teamId" = bowling_team_id)
    OR (NEW."dismissedPlayerId" IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM "Player" WHERE "id" = NEW."dismissedPlayerId" AND "teamId" = batting_team_id))
  THEN
    RAISE EXCEPTION 'delivery participants must belong to their innings sides';
  END IF;

  IF NEW."strikerId" = NEW."nonStrikerId"
    OR (NEW."dismissedPlayerId" IS NOT NULL AND NEW."dismissedPlayerId" NOT IN (NEW."strikerId", NEW."nonStrikerId"))
  THEN
    RAISE EXCEPTION 'delivery dismissal must identify one of the current batters';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM "MatchSquad" WHERE "matchId" = NEW."matchId" AND "playerId" = NEW."strikerId" AND "isPlaying"
  ) OR NOT EXISTS (
    SELECT 1 FROM "MatchSquad" WHERE "matchId" = NEW."matchId" AND "playerId" = NEW."nonStrikerId" AND "isPlaying"
  ) OR NOT EXISTS (
    SELECT 1 FROM "MatchSquad" WHERE "matchId" = NEW."matchId" AND "playerId" = NEW."bowlerId" AND "isPlaying"
  ) OR (NEW."dismissedPlayerId" IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM "MatchSquad" WHERE "matchId" = NEW."matchId" AND "playerId" = NEW."dismissedPlayerId" AND "isPlaying"
  )) THEN
    RAISE EXCEPTION 'delivery participants must be playing squad members for the match';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "Delivery_participants_check"
  BEFORE INSERT OR UPDATE OF "matchId", "inningsId", "strikerId", "nonStrikerId", "bowlerId", "dismissedPlayerId" ON "Delivery"
  FOR EACH ROW EXECUTE FUNCTION "validate_delivery_participants"();

-- The initial migration required dismissedEnd for every wicket. It is meaningful
-- only for run-outs, so clear that previously over-required historical value
-- before applying the corrected invariant.
UPDATE "Delivery"
SET "dismissedEnd" = NULL
WHERE "isWicket" AND "wicketType" <> 'RUN_OUT';

ALTER TABLE "Delivery" DROP CONSTRAINT "Delivery_wicket_metadata";
ALTER TABLE "Delivery"
  ADD CONSTRAINT "Delivery_wicket_metadata"
  CHECK (
    (
      NOT "isWicket"
      AND "wicketType" IS NULL
      AND "dismissedPlayerId" IS NULL
      AND "dismissedEnd" IS NULL
    )
    OR (
      "isWicket"
      AND "wicketType" IN ('BOWLED', 'CAUGHT', 'LBW', 'RUN_OUT', 'STUMPED', 'HIT_WICKET')
      AND "dismissedPlayerId" IS NOT NULL
      AND (
        ("wicketType" = 'RUN_OUT' AND "dismissedEnd" IN ('STRIKER', 'NON_STRIKER'))
        OR ("wicketType" <> 'RUN_OUT' AND "dismissedEnd" IS NULL)
      )
    )
  );
