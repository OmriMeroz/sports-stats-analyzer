// backend/src/app.js

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { sequelize, testConnection } = require('./config/database');
const { Op } = require('sequelize');
const Game = require('./models/Game');
const Team = require('./models/Team');
const Player = require('./models/Player');
const Joi = require('joi');
const multer = require('multer');
const { Readable } = require('stream');
const csv = require('csv-parser');
const OpenAI = require('openai');
const AI_ENABLED = !!process.env.OPENAI_API_KEY;
const openai = AI_ENABLED ? new OpenAI({ apiKey: process.env.OPENAI_API_KEY }) : null;

const upload = multer({ storage: multer.memoryStorage() });

// Define relationships (add this after your models are loaded)
Game.belongsTo(Team, { as: 'homeTeam', foreignKey: 'homeTeamId' });
Game.belongsTo(Team, { as: 'awayTeam', foreignKey: 'awayTeamId' });
Team.hasMany(Game, { as: 'homeGames', foreignKey: 'homeTeamId' });
Team.hasMany(Game, { as: 'awayGames', foreignKey: 'awayTeamId' });
Player.belongsTo(Team, { foreignKey: 'teamId' });
Team.hasMany(Player, { foreignKey: 'teamId' });

// CHANGE: header guard to ensure correct CSV type
const requireHeaders = (row, required) => {
  if (!row) return false;
  const keys = new Set(Object.keys(row).map(k => k.trim()));
  return required.every(h => keys.has(h));
};


const app = express();

// Middleware
// Trust reverse proxy (needed to detect HTTPS and set secure cookies behind Caddy)
app.set('trust proxy', 1);
app.use(helmet());
app.use(cors());
app.use(express.json());
app.use(express.static('public'));

// Initialize database and test connection
const initializeDatabase = async () => {
  try {
    await testConnection();
    // Sync database (create tables)
    await sequelize.sync({ force: false });
    console.log('✅ Database tables created successfully!');
  } catch (error) {
    console.error('❌ Database initialization failed:', error);
    process.exit(1);
  }
};



// Initialize database on startup
initializeDatabase();

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({ 
    status: 'OK', 
    message: 'Sports Stats Analyzer is running!',
    timestamp: new Date().toISOString()
  });
});


// Replace the existing GET /api/games endpoint with this:
app.get('/api/games', async (req, res) => {
  try {
    const { team, dateFrom, dateTo, limit = 50, offset = 0 } = req.query;
    const where = {};
    
    if (team) {
      // Find team by name first, then use its ID
      const teamRecord = await Team.findOne({ where: { name: team } });
      if (!teamRecord) {
        return res.status(400).json({ success: false, message: `Team '${team}' not found` });
      }
      
      where[Op.or] = [
        { homeTeamId: teamRecord.id },
        { awayTeamId: teamRecord.id }
      ];
    }
    
    if (dateFrom || dateTo) {
      where.date = {};
      if (dateFrom) where.date[Op.gte] = new Date(dateFrom);
      if (dateTo) where.date[Op.lte] = new Date(dateTo);
    }

    const result = await Game.findAndCountAll({
      where,
      include: [
        { model: Team, as: 'homeTeam', attributes: ['id', 'name', 'league'] },
        { model: Team, as: 'awayTeam', attributes: ['id', 'name', 'league'] }
      ],
      order: [['date', 'DESC']],
      limit: Number(limit),
      offset: Number(offset)
    });

    res.json({
      success: true,
      count: result.count,
      data: result.rows
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});


const teamCsvSchema = Joi.object({
  name: Joi.string().max(100).required(),
  league: Joi.string().max(100).allow('', null)
});

const playerCsvSchema = Joi.object({
  name: Joi.string().max(100).required(),
  team: Joi.string().max(100).required(),
  position: Joi.string().max(50).allow('', null),
  goals: Joi.number().integer().min(0).default(0),
  assists: Joi.number().integer().min(0).default(0),
  minutesPlayed: Joi.number().integer().min(0).default(0),
  passAccuracy: Joi.number().min(0).max(100).default(0)
});

const gameCsvSchema = Joi.object({
  date: Joi.string().required(), // e.g. 2025-05-21 or ISO
  homeTeam: Joi.string().max(100).required(),
  awayTeam: Joi.string().max(100).required(),
  homeScore: Joi.number().integer().min(0).required(),
  awayScore: Joi.number().integer().min(0).required(),
  possessionHome: Joi.number().min(0).max(100).required(),
  possessionAway: Joi.number().min(0).max(100).required(),
  shotsHome: Joi.number().integer().min(0).required(),
  shotsAway: Joi.number().integer().min(0).required()
});
//Validation schemas
const teamSchema = Joi.object({
  name: Joi.string().max(100).required(),
  league: Joi.string().max(100).allow('', null)
});

const playerSchema = Joi.object({
  name: Joi.string().max(100).required(),
  team: Joi.string().max(100).required(),
  position: Joi.string().max(50).allow('', null),
  goals: Joi.number().integer().min(0).default(0),
  assists: Joi.number().integer().min(0).default(0),
  minutesPlayed: Joi.number().integer().min(0).default(0),
  passAccuracy: Joi.number().min(0).max(100).default(0)
});
// Teams
app.get('/api/teams', async (req, res) => {
  try {
    const teams = await Team.findAll();
    res.json({ success: true, count: teams.length, data: teams });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

app.post('/api/teams', async (req, res) => {
  const { error, value } = teamSchema.validate(req.body);
  if (error) return res.status(400).json({ success: false, message: error.message });
  try {
    const team = await Team.create(value);
    res.status(201).json({ success: true, data: team });
  } catch (e) { res.status(400).json({ success: false, message: e.message }); }
});

// Players
app.get('/api/players', async (req, res) => {
  try {
    const players = await Player.findAll({
      include: [{ model: Team, attributes: ['id','name','league'] }]
    });
    res.json({ success: true, count: players.length, data: players });
  } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

app.post('/api/teams', async (req, res) => {
  const { error, value } = teamSchema.validate(req.body);
  if (error) return res.status(400).json({ success: false, message: error.message });
  try {
    const team = await Team.create(value);
    res.status(201).json({ success: true, data: team });
  } catch (e) { res.status(400).json({ success: false, message: e.message }); }
});


// Upload Games CSV
// Replace the existing games upload endpoint with this:
app.post('/api/games/upload', upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ success: false, message: 'file is required (form-data)' });

  const rows = [];
  const errors = [];
  try {
    const stream = Readable.from(req.file.buffer);
    await new Promise((resolve, reject) => {
      stream
        .pipe(csv())
        .on('data', (row) => rows.push(row))
        .on('end', resolve)
        .on('error', reject);
    });

    if (rows.length === 0) {
      return res.status(400).json({ success: false, message: 'CSV is empty' });
    }

    const gameHeaders = ['date','homeTeam','awayTeam','homeScore','awayScore','possessionHome','possessionAway','shotsHome','shotsAway'];
    if (!requireHeaders(rows[0], gameHeaders)) {
      return res.status(400).json({ success: false, message: 'Invalid CSV headers for games', required: gameHeaders });
    }

    const validRecords = [];
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      
      // Find team IDs
      const homeTeam = await Team.findOne({ where: { name: row.homeTeam } });
      const awayTeam = await Team.findOne({ where: { name: row.awayTeam } });
      
      if (!homeTeam) {
        errors.push({ row: i + 1, message: `Home team '${row.homeTeam}' not found` });
        continue;
      }
      if (!awayTeam) {
        errors.push({ row: i + 1, message: `Away team '${row.awayTeam}' not found` });
        continue;
      }

      const { error, value } = gameCsvSchema.validate({
        date: row.date,
        homeTeam: row.homeTeam,
        awayTeam: row.awayTeam,
        homeScore: Number(row.homeScore),
        awayScore: Number(row.awayScore),
        possessionHome: Number(row.possessionHome),
        possessionAway: Number(row.possessionAway),
        shotsHome: Number(row.shotsHome),
        shotsAway: Number(row.shotsAway)
      });

      if (error) {
        errors.push({ row: i + 1, message: error.message });
      } else {
        validRecords.push({
          date: new Date(value.date),
          homeTeamId: homeTeam.id,
          awayTeamId: awayTeam.id,
          homeScore: value.homeScore,
          awayScore: value.awayScore,
          possessionHome: value.possessionHome,
          possessionAway: value.possessionAway,
          shotsHome: value.shotsHome,
          shotsAway: value.shotsAway
        });
      }
    }

    if (validRecords.length === 0) {
      return res.status(400).json({ success: false, message: 'No valid rows', errors });
    }

    await Game.bulkCreate(validRecords, { validate: true });
    return res.status(201).json({
      success: true,
      inserted: validRecords.length,
      errorsCount: errors.length,
      errors
    });
  } catch (e) {
    return res.status(500).json({ success: false, message: e.message });
  }
});
// Upload Teams CSV
// POST /api/teams/upload  (form-data: file)
app.post('/api/teams/upload', upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ success: false, message: 'file is required (form-data key: file)' });

  const rows = [];
  const errors = [];
  try {
    const stream = Readable.from(req.file.buffer);
    await new Promise((resolve, reject) => {
      stream
        .pipe(csv())
        .on('data', (row) => rows.push(row))
        .on('end', resolve)
        .on('error', reject);
    });

    // CHANGE: enforce team CSV headers
    const teamHeaders = ['name','league'];
    if (!requireHeaders(rows[0], teamHeaders)) {
    return res.status(400).json({ success: false, message: 'Invalid CSV headers for teams', required: teamHeaders });
    }

    let inserted = 0, skipped = 0;
    for (let i = 0; i < rows.length; i++) {
      const raw = rows[i];
      const { error, value } = teamCsvSchema.validate({
        name: raw.name,
        league: raw.league
      });
      if (error) {
        errors.push({ row: i + 1, message: error.message });
        continue;
      }
      const [team, created] = await Team.findOrCreate({
        where: { name: value.name },
        defaults: { league: value.league || null }
      });
      if (created) inserted++; else skipped++;
    }

    return res.status(201).json({ success: true, inserted, skipped, errorsCount: errors.length, errors });
  } catch (e) {
    return res.status(500).json({ success: false, message: e.message });
  }
});

// Upload Players CSV
// POST /api/players/upload  (form-data: file)
// POST /api/players/upload  (form-data: file)
app.post('/api/players/upload', upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ success: false, message: 'file is required (form-data key: file)' });

  const rows = [];
  const errors = [];
  const toNum = (v) => (v === '' || v == null ? undefined : Number(v));
  const validRecords = [];

  try {
    const stream = Readable.from(req.file.buffer);
    await new Promise((resolve, reject) => {
      stream
        .pipe(csv())
        .on('data', (row) => rows.push(row))
        .on('end', resolve)
        .on('error', reject);
    });

    if (rows.length === 0) return res.status(400).json({ success: false, message: 'CSV is empty' });

    const playerHeaders = ['name','team','position','goals','assists','minutesPlayed','passAccuracy'];
    if (!requireHeaders(rows[0], playerHeaders)) {
      return res.status(400).json({ success: false, message: 'Invalid CSV headers for players', required: playerHeaders });
    }

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const candidate = {
        name: r.name,
        team: r.team, // coming as name, we will map → teamId
        position: r.position,
        goals: toNum(r.goals),
        assists: toNum(r.assists),
        minutesPlayed: toNum(r.minutesPlayed),
        passAccuracy: toNum(r.passAccuracy)
      };
      const { error, value } = playerCsvSchema.validate(candidate);
      if (error) {
        errors.push({ row: i + 1, message: error.message });
        continue;
      }

      // map team name → teamId
      const teamRecord = await Team.findOne({ where: { name: value.team } });
      if (!teamRecord) {
        errors.push({ row: i + 1, message: `Team '${value.team}' not found` });
        continue;
      }

      validRecords.push({
        name: value.name,
        teamId: teamRecord.id,
        position: value.position,
        goals: value.goals ?? 0,
        assists: value.assists ?? 0,
        minutesPlayed: value.minutesPlayed ?? 0,
        passAccuracy: value.passAccuracy ?? 0
      });
    }

    if (validRecords.length === 0) return res.status(400).json({ success: false, message: 'No valid rows', errors });

    await Player.bulkCreate(validRecords, { validate: true });
    return res.status(201).json({ success: true, inserted: validRecords.length, errorsCount: errors.length, errors });
  } catch (e) {
    return res.status(500).json({ success: false, message: e.message });
  }
});

app.post('/api/players', async (req, res) => {
  const { error, value } = playerSchema.validate(req.body);
  if (error) return res.status(400).json({ success: false, message: error.message });
  try {
    // value.team is a team NAME; map to teamId
    const teamRecord = await Team.findOne({ where: { name: value.team } });
    if (!teamRecord) return res.status(400).json({ success: false, message: `Team '${value.team}' not found` });

    const player = await Player.create({
      name: value.name,
      teamId: teamRecord.id,
      position: value.position,
      goals: value.goals ?? 0,
      assists: value.assists ?? 0,
      minutesPlayed: value.minutesPlayed ?? 0,
      passAccuracy: value.passAccuracy ?? 0
    });
    res.status(201).json({ success: true, data: player });
  } catch (e) { res.status(400).json({ success: false, message: e.message }); }
});


// Replace the existing team-overview endpoint with this:
app.get('/api/analytics/team-overview', async (req, res) => {
  try {
    const { team } = req.query;
    if (!team) return res.status(400).json({ success: false, message: 'team is required' });

    // Find team by name
    const teamRecord = await Team.findOne({ where: { name: team } });
    if (!teamRecord) {
      return res.status(400).json({ success: false, message: `Team '${team}' not found` });
    }

    // Fetch games involving the team
    const games = await Game.findAll({
      where: {
        [Op.or]: [{ homeTeamId: teamRecord.id }, { awayTeamId: teamRecord.id }]
      },
      include: [
        { model: Team, as: 'homeTeam', attributes: ['id', 'name'] },
        { model: Team, as: 'awayTeam', attributes: ['id', 'name'] }
      ]
    });

    if (games.length === 0) return res.json({ success: true, games: 0, kpis: {} });

    let gamesCount = games.length;
    let goalsFor = 0, goalsAgainst = 0;
    let shotsFor = 0, shotsAgainst = 0;
    let possessionFor = 0, possessionAgainst = 0;

    for (const g of games) {
      const isHome = g.homeTeamId === teamRecord.id;
      goalsFor += isHome ? g.homeScore : g.awayScore;
      goalsAgainst += isHome ? g.awayScore : g.homeScore;
      shotsFor += isHome ? g.shotsHome : g.shotsAway;
      shotsAgainst += isHome ? g.shotsAway : g.shotsHome;
      possessionFor += isHome ? g.possessionHome : g.possessionAway;
      possessionAgainst += isHome ? g.possessionAway : g.possessionHome;
    }

    const kpis = {
      games: gamesCount,
      goalsFor,
      goalsAgainst,
      goalsDiff: goalsFor - goalsAgainst,
      avgGoalsFor: +(goalsFor / gamesCount).toFixed(2),
      avgGoalsAgainst: +(goalsAgainst / gamesCount).toFixed(2),
      avgShotsFor: +(shotsFor / gamesCount).toFixed(2),
      avgShotsAgainst: +(shotsAgainst / gamesCount).toFixed(2),
      avgPossessionFor: +(possessionFor / gamesCount).toFixed(2),
      avgPossessionAgainst: +(possessionAgainst / gamesCount).toFixed(2)
    };

    res.json({ success: true, team, kpis });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
});

// Add team comparison analytics
// REPLACE the existing team-comparison endpoint with this:
app.get('/api/analytics/team-comparison', async (req, res) => {
  try {
    const { team1, team2 } = req.query;
    if (!team1 || !team2) {
      return res.status(400).json({ success: false, message: 'Both team1 and team2 are required' });
    }

    // Resolve team names → IDs
    const [t1, t2] = await Promise.all([
      Team.findOne({ where: { name: team1 } }),
      Team.findOne({ where: { name: team2 } })
    ]);
    if (!t1 || !t2) {
      return res.status(400).json({
        success: false,
        message: `Team not found: ${!t1 ? team1 : ''} ${!t2 ? team2 : ''}`.trim()
      });
    }

    // Fetch ALL games for each team
    const [team1Games, team2Games] = await Promise.all([
      Game.findAll({
        where: { [Op.or]: [{ homeTeamId: t1.id }, { awayTeamId: t1.id }] }
      }),
      Game.findAll({
        where: { [Op.or]: [{ homeTeamId: t2.id }, { awayTeamId: t2.id }] }
      })
    ]);

    if (team1Games.length === 0 || team2Games.length === 0) {
      return res.status(400).json({ success: false, message: 'One or both teams have no games' });
    }

    const calc = (games, teamId) => {
      let gf = 0, ga = 0, sf = 0, sa = 0, pf = 0, pa = 0;
      games.forEach(g => {
        const home = g.homeTeamId === teamId;
        gf += home ? g.homeScore : g.awayScore;
        ga += home ? g.awayScore : g.homeScore;
        sf += home ? g.shotsHome : g.shotsAway;
        sa += home ? g.shotsAway : g.shotsHome;
        pf += home ? g.possessionHome : g.possessionAway;
        pa += home ? g.possessionAway : g.possessionHome;
      });
      const n = games.length;
      return {
        games: n,
        avgGoalsFor: +(gf / n).toFixed(2),
        avgGoalsAgainst: +(ga / n).toFixed(2),
        avgShotsFor: +(sf / n).toFixed(2),
        avgShotsAgainst: +(sa / n).toFixed(2),
        avgPossessionFor: +(pf / n).toFixed(2),
        avgPossessionAgainst: +(pa / n).toFixed(2)
      };
    };

    const team1Stats = calc(team1Games, t1.id);
    const team2Stats = calc(team2Games, t2.id);

    res.json({
      success: true,
      comparison: {
        team1: { name: team1, ...team1Stats },
        team2: { name: team2, ...team2Stats }
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Add top performers analytics
// REPLACE your /api/analytics/top-performers handler with this:
app.get('/api/analytics/top-performers', async (req, res) => {
  try {
    const { type = 'teams', metric = 'goals', limit = 5 } = req.query;

    if (type === 'teams') {
      const teams = await Team.findAll();
      const teamStats = [];

      for (const team of teams) {
        const games = await Game.findAll({
          where: { [Op.or]: [{ homeTeamId: team.id }, { awayTeamId: team.id }] }
        });
        if (games.length === 0) continue;

        let totalGoals = 0, totalShots = 0, totalPossession = 0;

        games.forEach(g => {
          const isHome = g.homeTeamId === team.id;
          totalGoals += isHome ? g.homeScore : g.awayScore;
          totalShots += isHome ? g.shotsHome : g.shotsAway;
          totalPossession += isHome ? g.possessionHome : g.possessionAway;
        });

        teamStats.push({
          name: team.name,
          league: team.league,
          games: games.length,
          totalGoals,
          avgGoals: +(totalGoals / games.length).toFixed(2),
          totalShots,
          avgShots: +(totalShots / games.length).toFixed(2),
          avgPossession: +(totalPossession / games.length).toFixed(2)
        });
      }

      const sorted = teamStats.sort((a, b) => {
        if (metric === 'goals') return b.avgGoals - a.avgGoals;
        if (metric === 'shots') return b.avgShots - a.avgShots;
        if (metric === 'possession') return b.avgPossession - a.avgPossession;
        return 0;
      });

      return res.json({
        success: true,
        type: 'teams',
        metric,
        data: sorted.slice(0, parseInt(limit, 10))
      });
    }

    if (type === 'players') {
      const players = await Player.findAll({
        include: [{ model: Team, attributes: ['id','name','league'] }],
        order: [['goals', 'DESC']],
        limit: parseInt(limit, 10)
      });
      return res.json({ success: true, type: 'players', metric: 'goals', data: players });
    }

    return res.status(400).json({ success: false, message: 'Invalid type' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// REPLACE your head-to-head endpoint with this:
app.get('/api/analytics/head-to-head', async (req, res) => {
  try {
    const { team1, team2 } = req.query;
    if (!team1 || !team2) {
      return res.status(400).json({ success: false, message: 'Both team1 and team2 are required' });
    }

    // Resolve names → IDs
    const [t1, t2] = await Promise.all([
      Team.findOne({ where: { name: team1 } }),
      Team.findOne({ where: { name: team2 } })
    ]);
    if (!t1 || !t2) {
      return res.status(400).json({
        success: false,
        message: `Team not found: ${!t1 ? team1 : ''} ${!t2 ? team2 : ''}`.trim()
      });
    }

    // Only games between these two teams (both directions)
    const games = await Game.findAll({
      where: {
        [Op.or]: [
          { homeTeamId: t1.id, awayTeamId: t2.id },
          { homeTeamId: t2.id, awayTeamId: t1.id }
        ]
      },
      include: [
        { model: Team, as: 'homeTeam', attributes: ['id','name'] },
        { model: Team, as: 'awayTeam', attributes: ['id','name'] }
      ],
      order: [['date', 'DESC']]
    });

    if (games.length === 0) {
      return res.json({ success: true, teams: { team1, team2 }, headToHead: { totalGames: 0 }, games: [] });
    }

    let team1Wins = 0, team2Wins = 0, draws = 0;
    let team1Goals = 0, team2Goals = 0;

    games.forEach(g => {
      const t1Home = g.homeTeamId === t1.id;
      const t1Score = t1Home ? g.homeScore : g.awayScore;
      const t2Score = t1Home ? g.awayScore : g.homeScore;

      team1Goals += t1Score;
      team2Goals += t2Score;

      if (t1Score > t2Score) team1Wins++;
      else if (t2Score > t1Score) team2Wins++;
      else draws++;
    });

    res.json({
      success: true,
      teams: { team1, team2 },
      headToHead: {
        totalGames: games.length,
        team1Wins,
        team2Wins,
        draws,
        team1Goals,
        team2Goals,
        team1AvgGoals: +(team1Goals / games.length).toFixed(2),
        team2AvgGoals: +(team2Goals / games.length).toFixed(2)
      },
      games
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// POST /api/ai/game-summary  { "gameId": 1 }
app.post('/api/ai/game-summary', async (req, res) => {
  try {
    const { gameId } = req.body;
    if (!gameId) return res.status(400).json({ success: false, message: 'gameId is required' });

    const game = await Game.findOne({
      where: { id: gameId },
      include: [
        { model: Team, as: 'homeTeam', attributes: ['name','league'] },
        { model: Team, as: 'awayTeam', attributes: ['name','league'] }
      ]
    });
    if (!game) return res.status(404).json({ success: false, message: 'Game not found' });

    // Free fallback (no key set)
    if (!AI_ENABLED) {
      const winner =
        game.homeScore > game.awayScore ? game.homeTeam.name :
        game.awayScore > game.homeScore ? game.awayTeam.name : 'Draw';

      const headline = winner === 'Draw'
        ? `Draw: ${game.homeTeam.name} ${game.homeScore}-${game.awayScore} ${game.awayTeam.name}`
        : `${winner} win: ${game.homeTeam.name} ${game.homeScore}-${game.awayScore} ${game.awayTeam.name}`;

      const tips = [
        game.possessionHome > game.possessionAway
          ? `${game.homeTeam.name} controlled possession (${game.possessionHome}%)`
          : `${game.awayTeam.name} controlled possession (${game.possessionAway}%)`,
        `Shots: ${game.shotsHome} vs ${game.shotsAway} — focus on chance quality vs volume`,
        winner !== 'Draw' ? `Finishing decided the match` : `Even match — transitions matter`
      ];

      return res.json({
        success: true,
        gameId,
        summary: `${headline}\n- ${tips.join('\n- ')}\nTraining focus: finishing & chance creation.`
      });
    }

    // Paid/AI path
    const prompt = `
You are an assistant for a football coach. Summarize this match with coaching insights (3-5 bullets).
Data:
- ${game.homeTeam.name} (${game.homeTeam.league}) vs ${game.awayTeam.name} (${game.awayTeam.league})
- Score: ${game.homeScore}-${game.awayScore}
- Possession: ${game.possessionHome}% vs ${game.possessionAway}%
- Shots: ${game.shotsHome} vs ${game.shotsAway}
Output:
- One-sentence headline
- 3-5 bullet points (coaching insights)
- One training recommendation focus
`;

    const completion = await openai.chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.4
    });

    const summary = completion.choices?.[0]?.message?.content || 'No summary generated.';
    return res.json({ success: true, gameId, summary });
  } catch (e) {
    return res.status(500).json({ success: false, message: e.message });
  }
});


// POST /api/ai/team-comparison  { "team1": "Arsenal", "team2": "Chelsea" }
app.post('/api/ai/team-comparison', async (req, res) => {
  try {
    const { team1, team2 } = req.body;
    if (!team1 || !team2) {
      return res.status(400).json({ success: false, message: 'team1 and team2 are required' });
    }

    const [t1, t2] = await Promise.all([
      Team.findOne({ where: { name: team1 } }),
      Team.findOne({ where: { name: team2 } })
    ]);
    if (!t1 || !t2) {
      return res.status(400).json({
        success: false,
        message: `Team not found: ${!t1 ? team1 : ''} ${!t2 ? team2 : ''}`.trim()
      });
    }

    const [g1, g2] = await Promise.all([
      Game.findAll({ where: { [Op.or]: [{ homeTeamId: t1.id }, { awayTeamId: t1.id }] } }),
      Game.findAll({ where: { [Op.or]: [{ homeTeamId: t2.id }, { awayTeamId: t2.id }] } })
    ]);

    const agg = (games, id) => {
      let gf=0,ga=0,sf=0,sa=0,pf=0,pa=0;
      games.forEach(g => {
        const h = g.homeTeamId === id;
        gf += h ? g.homeScore : g.awayScore;
        ga += h ? g.awayScore : g.homeScore;
        sf += h ? g.shotsHome : g.shotsAway;
        sa += h ? g.shotsAway : g.shotsHome;
        pf += h ? g.possessionHome : g.possessionAway;
        pa += h ? g.possessionAway : g.possessionHome;
      });
      const n = Math.max(games.length, 1);
      return {
        games: n,
        avgGF:+(gf/n).toFixed(2), avgGA:+(ga/n).toFixed(2),
        avgSF:+(sf/n).toFixed(2), avgSA:+(sa/n).toFixed(2),
        avgPF:+(pf/n).toFixed(2), avgPA:+(pa/n).toFixed(2)
      };
    };

    const s1 = agg(g1, t1.id);
    const s2 = agg(g2, t2.id);

    // Fallback if no key (keeps app useful offline)
    if (!AI_ENABLED) {
      const text = `Comparison: ${team1} vs ${team2}
- ${team1}: avg GF ${s1.avgGF}, GA ${s1.avgGA}, Shots ${s1.avgSF}/${s1.avgSA}, Possession ${s1.avgPF}/${s1.avgPA}
- ${team2}: avg GF ${s2.avgGF}, GA ${s2.avgGA}, Shots ${s2.avgSF}/${s2.avgSA}, Possession ${s2.avgPF}/${s2.avgPA}
Coaching: ${team1} focus on shot conversion; ${team2} focus on defensive compactness.`;
      return res.json({ success: true, team1, team2, insights: text, ai: 'fallback' });
    }

    const prompt = `
Compare two teams for a coach in concise, actionable language.
Team A: ${team1}
- Avg GF: ${s1.avgGF}, Avg GA: ${s1.avgGA}, Avg Shots: ${s1.avgSF}/${s1.avgSA}, Avg Possession: ${s1.avgPF}/${s1.avgPA}
Team B: ${team2}
- Avg GF: ${s2.avgGF}, Avg GA: ${s2.avgGA}, Avg Shots: ${s2.avgSF}/${s2.avgSA}, Avg Possession: ${s2.avgPF}/${s2.avgPA}
Output:
- 3 concise bullets (strengths/weaknesses)
- 1 tactical recommendation per team
`;

    try {
      const completion = await openai.chat.completions.create({
        model: 'gpt-4o-mini',
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.5
      });
      const insights = completion.choices?.[0]?.message?.content || 'No insights generated.';
      return res.json({ success: true, team1, team2, insights });
    } catch (err) {
      if (String(err?.status || err?.code) === '429') {
        const text = `Comparison (fallback): ${team1} vs ${team2}
- ${team1}: avg GF ${s1.avgGF}, GA ${s1.avgGA}, Shots ${s1.avgSF}/${s1.avgSA}, Possession ${s1.avgPF}/${s1.avgPA}
- ${team2}: avg GF ${s2.avgGF}, GA ${s2.avgGA}, Shots ${s2.avgSF}/${s2.avgSA}, Possession ${s2.avgPF}/${s2.avgPA}`;
        return res.json({ success: true, team1, team2, insights: text, ai: '429-fallback' });
      }
      throw err;
    }
  } catch (e) {
    return res.status(500).json({ success: false, message: e.message });
  }
});

// Start server
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`🚀 Server running on port ${PORT}`);
  console.log(` Sports Stats Analyzer API is ready!`);
  console.log(` Health check: http://localhost:${PORT}/api/health`);
  console.log(` Games endpoint: http://localhost:${PORT}/api/games`);
});