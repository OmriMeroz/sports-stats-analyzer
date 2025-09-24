const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const Team = sequelize.define('Team', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  name: { type: DataTypes.STRING(100), allowNull: false, unique: true },
  league: { type: DataTypes.STRING(100), allowNull: true }
}, {
  tableName: 'teams',
  timestamps: true
});

module.exports = Team;