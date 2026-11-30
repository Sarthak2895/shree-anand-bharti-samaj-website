// Final round: the top players of chosen age groups (e.g. the top 3 of each) perform
// again and are ranked all together (e.g. top 12).
//
//   setup  -> competitions.final_round = {"group_ids":[...],"qualifiers":3,"top":12}
//   sheets -> score_sheets with set_type 'final' and team_id NULL: one per chosen age
//             group x apparatus, one row per qualifier (row = the player's own entry
//             for that apparatus, so the usual scoring and autosave work unchanged)
//   result -> results.js buildFinalRound()
//
// Qualifiers are read from the live age-group results, so saving the setup again
// after scores change brings the sheets up to date. A player who drops out of the
// top N is only taken off when nothing was scored for them in the final round.

const { SetupError, SCORED_ROW_SQL, loadAgeGroups, loadCompetition } = require('./competitionSetup');
const { buildResults, qualifiersOf } = require('./results');

const MAX_QUALIFIERS = 20;
const MAX_TOP = 500;

/** Validate { group_ids, qualifiers, top } against the competition's age groups. */
const checkConfig = (input, groups) => {
  const ids = Array.isArray(input?.group_ids) ? [...new Set(input.group_ids.map(Number))] : [];
  if (ids.length === 0) throw new SetupError('Pick at least one age group for the final round');
  const known = new Set(groups.map((g) => g.id));
  if (ids.some((id) => !known.has(id))) throw new SetupError('One of the age groups does not belong to this competition');

  const qualifiers = Number(input.qualifiers);
  if (!Number.isInteger(qualifiers) || qualifiers < 1 || qualifiers > MAX_QUALIFIERS) {
    throw new SetupError(`Players per age group must be a whole number from 1 to ${MAX_QUALIFIERS}`);
  }
  const top = Number(input.top);
  if (!Number.isInteger(top) || top < 1 || top > MAX_TOP) {
    throw new SetupError(`Final list size must be a whole number from 1 to ${MAX_TOP}`);
  }
  // Keep the competition's age-group order
  return { group_ids: groups.map((g) => g.id).filter((id) => ids.includes(id)), qualifiers, top };
};

/** Chosen age groups whose own sheets are not fully scored yet. */
const unfinishedGroups = (results, groupIds) => results.age_groups
  .filter((g) => groupIds.includes(g.age_group_id) && g.progress.rows_scored < g.progress.rows_total)
  .map((g) => ({ group_name: g.group_name, rows_scored: g.progress.rows_scored, rows_total: g.progress.rows_total }));

const loadFinalRows = async (conn, competitionId) => {
  const [sheets] = await conn.execute(
    `SELECT ss.id, ss.competition_category_id FROM score_sheets ss
     WHERE ss.competition_id = ? AND ss.set_type = 'final'`,
    [competitionId]
  );
  const [rows] = await conn.execute(
    `SELECT sse.id, sse.score_sheet_id, sse.player_id, sse.row_no, ${SCORED_ROW_SQL} AS scored,
            TRIM(CONCAT(p.first_name, ' ', p.last_name)) AS name
     FROM score_sheet_entries sse
     JOIN score_sheets ss ON sse.score_sheet_id = ss.id
     JOIN players p ON sse.player_id = p.id
     WHERE ss.competition_id = ? AND ss.set_type = 'final'`,
    [competitionId]
  );
  return { sheets, rows };
};

/**
 * Save the setup and create / update the final-round sheets from the current
 * age-group rankings. Must run inside a transaction.
 * Returns { config, added, removed, finalists, unfinished }.
 */
const saveFinalRound = async (conn, competitionId, input, userId = null) => {
  const competition = await loadCompetition(conn, competitionId);
  if (!competition) throw new SetupError('Competition not found');
  const groups = await loadAgeGroups(conn, competitionId);
  const config = checkConfig(input, groups);

  const results = await buildResults(conn, competitionId);
  const resultOf = new Map(results.age_groups.map((g) => [g.age_group_id, g]));
  const chosen = new Set(config.group_ids);

  const { sheets, rows } = await loadFinalRows(conn, competitionId);
  const [entries] = await conn.execute(
    'SELECT id, player_id, competition_category_id FROM competition_entries WHERE competition_id = ?',
    [competitionId]
  );
  const entryOf = new Map(entries.map((e) => [`${e.player_id}:${e.competition_category_id}`, e.id]));

  const blocked = new Set();
  const drop = [];
  let added = 0;
  let finalists = 0;

  for (const g of groups) {
    const qualified = chosen.has(g.id) ? qualifiersOf(resultOf.get(g.id), config.qualifiers) : [];
    const keep = new Set(qualified.map((p) => p.player_id));
    finalists += qualified.length;

    for (const c of g.categories) {
      let sheetId = sheets.find((s) => s.competition_category_id === c.id)?.id;
      const sheetRows = sheetId ? rows.filter((r) => r.score_sheet_id === sheetId) : [];

      for (const r of sheetRows) {
        if (keep.has(r.player_id)) continue;
        if (Number(r.scored)) blocked.add(`${r.name} (${g.group_name})`);
        else drop.push(r.id);
      }
      if (qualified.length === 0) continue;

      if (!sheetId) {
        const [created] = await conn.execute(
          `INSERT INTO score_sheets (competition_id, competition_category_id, team_id, set_type, created_by)
           VALUES (?, ?, NULL, 'final', ?)`,
          [competitionId, c.id, userId]
        );
        sheetId = created.insertId;
      }

      // New qualifiers go below the rows already there, in ranking order
      let nextRow = sheetRows.reduce((max, r) => Math.max(max, r.row_no), 0) + 1;
      for (const p of qualified) {
        if (sheetRows.some((r) => r.player_id === p.player_id)) continue;
        await conn.execute(
          `INSERT INTO score_sheet_entries (score_sheet_id, player_id, competition_entry_id, row_no)
           VALUES (?, ?, ?, ?)`,
          [sheetId, p.player_id, entryOf.get(`${p.player_id}:${c.id}`) || null, nextRow++]
        );
        added += 1;
      }
    }
  }

  if (blocked.size > 0) {
    throw new SetupError(
      `${[...blocked].join(', ')} already ha${blocked.size === 1 ? 's' : 've'} final-round scores but would no longer be in the final. Clear those scores first.`
    );
  }
  if (drop.length) await conn.query('DELETE FROM score_sheet_entries WHERE id IN (?)', [drop]);
  await conn.execute(
    `DELETE FROM score_sheets ss
     WHERE ss.competition_id = ? AND ss.set_type = 'final'
       AND NOT EXISTS (SELECT 1 FROM score_sheet_entries sse WHERE sse.score_sheet_id = ss.id)`,
    [competitionId]
  );
  await conn.execute('UPDATE competitions SET final_round = ? WHERE id = ?', [JSON.stringify(config), competitionId]);

  return { config, added, removed: drop.length, finalists, unfinished: unfinishedGroups(results, config.group_ids) };
};

/** Remove the final round (sheets and setup); refused once anything is scored on it. */
const clearFinalRound = async (conn, competitionId) => {
  const { rows } = await loadFinalRows(conn, competitionId);
  const scored = rows.filter((r) => Number(r.scored));
  if (scored.length > 0) {
    throw new SetupError(`The final round already has scores (${[...new Set(scored.map((r) => r.name))].join(', ')}). Clear them first.`);
  }
  await conn.execute(`DELETE FROM score_sheets WHERE competition_id = ? AND set_type = 'final'`, [competitionId]);
  await conn.execute('UPDATE competitions SET final_round = NULL WHERE id = ?', [competitionId]);
};

module.exports = { checkConfig, unfinishedGroups, saveFinalRound, clearFinalRound };
