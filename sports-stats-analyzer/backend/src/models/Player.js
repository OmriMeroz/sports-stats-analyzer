const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const Player = sequelize.define('Player', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  name: { type: DataTypes.STRING(100), allowNull: false },
  teamId: {                           // <- FK to teams.id
    type: DataTypes.INTEGER,
    allowNull: false,
    references: { model: 'teams', key: 'id' }
  },
  position: { type: DataTypes.STRING(50), allowNull: true },
  goals: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  assists: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  minutesPlayed: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  passAccuracy: { type: DataTypes.FLOAT, allowNull: false, defaultValue: 0 }
}, {
  tableName: 'players',
  timestamps: true
});

module.exports = Player;