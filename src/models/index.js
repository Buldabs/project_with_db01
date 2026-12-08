const { Sequelize } = require('sequelize');

const isTest = process.env.NODE_ENV === 'test';

const sequelize = new Sequelize({
  dialect: 'sqlite',
  storage: isTest ? ':memory:' : './shop.sqlite',
  logging: false,
  pool: { max: 1, idle: Infinity, maxUses: Infinity },
});

const User = require('./User')(sequelize);
const Category = require('./Category')(sequelize);
const Product = require('./Product')(sequelize);
const Order = require('./Order')(sequelize);
const OrderItem = require('./OrderItem')(sequelize);

// --- Category → Product (нельзя удалить категорию, пока в ней есть товары) ---
Category.hasMany(Product, {
  foreignKey: { name: 'categoryId', allowNull: false },
  as: 'products',
  onDelete: 'RESTRICT',
});
Product.belongsTo(Category, {
  as: 'category',
  foreignKey: { name: 'categoryId', allowNull: false },
  onDelete: 'RESTRICT',
  onUpdate: 'CASCADE',
});

// --- User → Order (удаление пользователя удаляет его заказы) ---
User.hasMany(Order, {
  foreignKey: { name: 'userId', allowNull: false },
  as: 'orders',
  onDelete: 'CASCADE',
});
Order.belongsTo(User, {
  as: 'user',
  foreignKey: { name: 'userId', allowNull: false },
  onDelete: 'CASCADE',
  onUpdate: 'CASCADE',
});

// --- Order → OrderItem (удаление заказа удаляет его позиции) ---
Order.hasMany(OrderItem, {
  foreignKey: { name: 'orderId', allowNull: false },
  as: 'items',
  onDelete: 'CASCADE',
});
OrderItem.belongsTo(Order, {
  as: 'order',
  foreignKey: { name: 'orderId', allowNull: false },
  onDelete: 'CASCADE',
  onUpdate: 'CASCADE',
});

// --- Product → OrderItem (нельзя удалить товар, который уже есть в заказах) ---
Product.hasMany(OrderItem, {
  foreignKey: { name: 'productId', allowNull: false },
  as: 'orderItems',
  onDelete: 'RESTRICT',
});
OrderItem.belongsTo(Product, {
  as: 'product',
  foreignKey: { name: 'productId', allowNull: false },
  onDelete: 'RESTRICT',
  onUpdate: 'CASCADE',
});

module.exports = { sequelize, User, Category, Product, Order, OrderItem };