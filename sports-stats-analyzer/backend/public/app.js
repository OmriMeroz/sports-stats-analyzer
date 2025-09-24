const j = r => r.json();
const out = (id, data) => document.getElementById(id).textContent = JSON.stringify(data, null, 2);

function getTeams() {
  fetch('/api/teams').then(j).then(d => out('teamsOut', d)).catch(e => out('teamsOut', {error: e.message}));
}
function postTeam() {
  const name = document.getElementById('teamName').value;
  const league = document.getElementById('teamLeague').value;
  fetch('/api/teams', {
    method: 'POST', headers: {'Content-Type':'application/json'},
    body: JSON.stringify({ name, league })
  }).then(j).then(d => out('teamsOut', d)).catch(e => out('teamsOut', {error: e.message}));
}

function getPlayers() {
  fetch('/api/players').then(j).then(d => out('playersOut', d)).catch(e => out('playersOut', {error: e.message}));
}
function postPlayer() {
  const name = document.getElementById('playerName').value;
  const team = document.getElementById('playerTeam').value;
  const position = document.getElementById('playerPos').value;
  const goals = Number(document.getElementById('playerGoals').value || 0);
  fetch('/api/players', {
    method: 'POST', headers: {'Content-Type':'application/json'},
    body: JSON.stringify({ name, team, position, goals })
  }).then(j).then(d => out('playersOut', d)).catch(e => out('playersOut', {error: e.message}));
}

function getGames() {
  fetch('/api/games').then(j).then(d => out('gamesOut', d)).catch(e => out('gamesOut', {error: e.message}));
}
function getGamesByTeam() {
  const team = encodeURIComponent(document.getElementById('gamesTeam').value);
  fetch(`/api/games?team=${team}`).then(j).then(d => out('gamesOut', d)).catch(e => out('gamesOut', {error: e.message}));
}
function postGame() {
  const body = {
    date: document.getElementById('gDate').value,
    homeTeam: document.getElementById('gHome').value,
    awayTeam: document.getElementById('gAway').value,
    homeScore: Number(document.getElementById('gHS').value || 0),
    awayScore: Number(document.getElementById('gAS').value || 0),
    possessionHome: Number(document.getElementById('gPH').value || 0),
    possessionAway: Number(document.getElementById('gPA').value || 0),
    shotsHome: Number(document.getElementById('gSH').value || 0),
    shotsAway: Number(document.getElementById('gSA').value || 0),
  };
  fetch('/api/games', {
    method: 'POST', headers: {'Content-Type':'application/json'},
    body: JSON.stringify(body)
  }).then(j).then(d => out('gamesOut', d)).catch(e => out('gamesOut', {error: e.message}));
}

function uploadCsv(endpoint, fileInputId, outId) {
  const file = document.getElementById(fileInputId).files[0];
  if (!file) return out(outId, { error: 'Please choose a CSV file' });
  const fd = new FormData();
  fd.append('file', file);
  fetch(endpoint, { method: 'POST', body: fd })
    .then(r => r.json())
    .then(d => out(outId, d))
    .catch(e => out(outId, { error: e.message }));
}
function uploadTeamsCsv() { uploadCsv('/api/teams/upload', 'csvTeams', 'csvOut'); }
function uploadPlayersCsv() { uploadCsv('/api/players/upload', 'csvPlayers', 'csvOut'); }
function uploadGamesCsv() { uploadCsv('/api/games/upload', 'csvGames', 'csvOut'); }

function getHeadToHead() {
  const t1 = encodeURIComponent(document.getElementById('hhTeam1').value);
  const t2 = encodeURIComponent(document.getElementById('hhTeam2').value);
  if (!t1 || !t2) return out('hhOut', { error: 'Enter team1 and team2' });
  fetch(`/api/analytics/head-to-head?team1=${t1}&team2=${t2}`)
    .then(r => r.json())
    .then(d => out('hhOut', d))
    .catch(e => out('hhOut', { error: e.message }));
}

function getTeamComparison() {
  const t1 = encodeURIComponent(document.getElementById('cmpTeam1').value);
  const t2 = encodeURIComponent(document.getElementById('cmpTeam2').value);
  if (!t1 || !t2) return out('cmpOut', { error: 'Enter team1 and team2' });
  fetch(`/api/analytics/team-comparison?team1=${t1}&team2=${t2}`)
    .then(r => r.json())
    .then(d => out('cmpOut', d))
    .catch(e => out('cmpOut', { error: e.message }));
}

function getTopPerformers() {
  const type = document.getElementById('tpType').value;
  const metric = document.getElementById('tpMetric').value;
  const limit = Number(document.getElementById('tpLimit').value || 5);
  const url = new URL('/api/analytics/top-performers', window.location.origin);
  url.searchParams.set('type', type);
  if (type === 'teams') url.searchParams.set('metric', metric);
  url.searchParams.set('limit', String(limit));
  fetch(url.toString())
    .then(r => r.json())
    .then(d => out('tpOut', d))
    .catch(e => out('tpOut', { error: e.message }));
}


function aiGameSummary() {
  const gameId = Number(document.getElementById('aiGameId').value || 1);
  fetch('/api/ai/game-summary', {
    method: 'POST', headers: {'Content-Type':'application/json'},
    body: JSON.stringify({ gameId })
  }).then(j).then(d => out('aiOut', d)).catch(e => out('aiOut', {error: e.message}));
}
function aiTeamComparison() {
  const team1 = document.getElementById('aiTeam1').value;
  const team2 = document.getElementById('aiTeam2').value;
  fetch('/api/ai/team-comparison', {
    method: 'POST', headers: {'Content-Type':'application/json'},
    body: JSON.stringify({ team1, team2 })
  }).then(j).then(d => out('aiOut', d)).catch(e => out('aiOut', {error: e.message}));
}

function getTeamOverview() {
  const team = encodeURIComponent(document.getElementById('ovTeam').value);
  if (!team) return out('ovOut', { error: 'Please enter a team name' });
  fetch(`/api/analytics/team-overview?team=${team}`)
    .then(r => r.json())
    .then(d => out('ovOut', d))
    .catch(e => out('ovOut', { error: e.message }));
}

// Hook up events after DOM is ready
window.addEventListener('DOMContentLoaded', () => {
  document.getElementById('btnGetTeams').addEventListener('click', getTeams);
  document.getElementById('btnPostTeam').addEventListener('click', postTeam);
  document.getElementById('btnGetPlayers').addEventListener('click', getPlayers);
  document.getElementById('btnPostPlayer').addEventListener('click', postPlayer);
  document.getElementById('btnGetGames').addEventListener('click', getGames);
  document.getElementById('btnGetGamesByTeam').addEventListener('click', getGamesByTeam);
  document.getElementById('btnPostGame').addEventListener('click', postGame);
  document.getElementById('btnAiGame').addEventListener('click', aiGameSummary);
  document.getElementById('btnAiCompare').addEventListener('click', aiTeamComparison);
  document.getElementById('btnOvTeam').addEventListener('click', getTeamOverview);
  document.getElementById('btnUploadTeams').addEventListener('click', uploadTeamsCsv);
  document.getElementById('btnUploadPlayers').addEventListener('click', uploadPlayersCsv);
  document.getElementById('btnUploadGames').addEventListener('click', uploadGamesCsv);
  document.getElementById('btnHeadToHead').addEventListener('click', getHeadToHead);
  document.getElementById('btnTeamComparison').addEventListener('click', getTeamComparison);
  document.getElementById('btnTopPerf').addEventListener('click', getTopPerformers);
});