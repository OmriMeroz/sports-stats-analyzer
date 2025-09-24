// backend/src/config/database.js

const { Sequelize } = require('sequelize');

// Create database connection with PostgreSQL
const sequelize = new Sequelize({
  dialect: 'postgres',
  host: 'postgres',
  port: 5432,
  database: 'sports_stats',
  username: 'postgres',
  password: 'password',
  logging: console.log
});

// Test the connection
const testConnection = async () => {
  try {
    await sequelize.authenticate();
    console.log('✅ Database connection established successfully!');
  } catch (error) {
    console.error('❌ Unable to connect to database:', error);
  }
};

module.exports = { sequelize, testConnection };