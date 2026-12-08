const express = require('express');
const { User, Category, Product, Order, OrderItem, sequelize } = require('./models');

const app = express();
app.use(express.json());

// ---------- Users ----------
app.post('/api/users', async (req, res) => {
  try {
    const user = await User.create(req.body);
    res.status(201).json({ success: true, data: user });
  } catch (err) {
    if (err.name === 'SequelizeUniqueConstraintError') {
      return res.status(409).json({ success: false, error: 'Email already exists' });
    }
    if (err.name === 'SequelizeValidationError') {
      return res.status(400).json({ success: false, error: err.errors.map(e => e.message) });
    }
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/users/:id', async (req, res) => {
  const user = await User.findByPk(req.params.id, {
    include: [{ model: Order, as: 'orders', include: [{ model: OrderItem, as: 'items' }] }],
  });
  if (!user) return res.status(404).json({ success: false, error: 'Not found' });
  res.json({ success: true, data: user });
});

app.delete('/api/users/:id', async (req, res) => {
  const user = await User.findByPk(req.params.id);
  if (!user) return res.status(404).json({ success: false, error: 'Not found' });
  await user.destroy();
  res.status(204).send();
});

// ---------- Categories ----------
app.post('/api/categories', async (req, res) => {
  try {
    const category = await Category.create(req.body);
    res.status(201).json({ success: true, data: category });
  } catch (err) {
    if (err.name === 'SequelizeUniqueConstraintError') {
      return res.status(409).json({ success: false, error: 'Category name or slug already exists' });
    }
    if (err.name === 'SequelizeValidationError') {
      return res.status(400).json({ success: false, error: err.errors.map(e => e.message) });
    }
    res.status(500).json({ success: false, error: err.message });
  }
});

app.delete('/api/categories/:id', async (req, res) => {
  const category = await Category.findByPk(req.params.id);
  if (!category) return res.status(404).json({ success: false, error: 'Not found' });
  try {
    await category.destroy();
    res.status(204).send();
  } catch (err) {
    if (err.name === 'SequelizeForeignKeyConstraintError') {
      return res.status(409).json({ success: false, error: 'Category has products' });
    }
    res.status(500).json({ success: false, error: err.message });
  }
});

// ---------- Products ----------
app.post('/api/products', async (req, res) => {
  try {
    const product = await Product.create(req.body);
    res.status(201).json({ success: true, data: product });
  } catch (err) {
    if (err.name === 'SequelizeUniqueConstraintError') {
      return res.status(409).json({ success: false, error: 'SKU already exists' });
    }
    if (err.name === 'SequelizeForeignKeyConstraintError') {
      return res.status(400).json({ success: false, error: 'Category does not exist' });
    }
    if (err.name === 'SequelizeValidationError') {
      return res.status(400).json({ success: false, error: err.errors.map(e => e.message) });
    }
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/products', async (req, res) => {
  const { category, active = 'true' } = req.query;
  const where = { active: active === 'true' };
  const include = [{ model: Category, as: 'category', attributes: ['id', 'name', 'slug'] }];
  if (category) include[0].where = { slug: category };
  const products = await Product.findAll({ where, include });
  res.json({ success: true, data: products });
});

app.get('/api/products/:id', async (req, res) => {
  const product = await Product.findByPk(req.params.id, {
    include: [{ model: Category, as: 'category' }],
  });
  if (!product) return res.status(404).json({ success: false, error: 'Not found' });
  res.json({ success: true, data: product });
});

app.delete('/api/products/:id', async (req, res) => {
  const product = await Product.findByPk(req.params.id);
  if (!product) return res.status(404).json({ success: false, error: 'Not found' });
  try {
    await product.destroy();
    res.status(204).send();
  } catch (err) {
    if (err.name === 'SequelizeForeignKeyConstraintError') {
      return res.status(409).json({ success: false, error: 'Product is used in orders' });
    }
    res.status(500).json({ success: false, error: err.message });
  }
});

// ---------- Orders ----------
app.post('/api/orders', async (req, res) => {
  const { userId, items = [] } = req.body;
  if (!items.length) {
    return res.status(400).json({ success: false, error: 'Order must have at least one item' });
  }

  const tx = await sequelize.transaction();
  try {
    const order = await Order.create({ userId, status: 'pending', totalAmount: 0 }, { transaction: tx });

    let total = 0;
    for (const item of items) {
      const product = await Product.findByPk(item.productId, { transaction: tx });
      if (!product) throw new Error(`Product ${item.productId} not found`);
      if (product.stock < item.quantity) throw new Error(`Not enough stock for ${product.name}`);

      await OrderItem.create(
        {
          orderId: order.id,
          productId: product.id,
          quantity: item.quantity,
          unitPrice: product.price,
        },
        { transaction: tx }
      );

      await product.decrement('stock', { by: item.quantity, transaction: tx });
      total += Number(product.price) * item.quantity;
    }

    order.totalAmount = total.toFixed(2);
    await order.save({ transaction: tx });
    await tx.commit();

    const full = await Order.findByPk(order.id, {
      include: [{ model: OrderItem, as: 'items', include: [{ model: Product, as: 'product' }] }],
    });
    res.status(201).json({ success: true, data: full });
  } catch (err) {
    await tx.rollback();
    if (err.name === 'SequelizeForeignKeyConstraintError') {
      return res.status(400).json({ success: false, error: 'User or product does not exist' });
    }
    res.status(400).json({ success: false, error: err.message });
  }
});

app.get('/api/orders/:id', async (req, res) => {
  const order = await Order.findByPk(req.params.id, {
    include: [
      { model: User, as: 'user', attributes: ['id', 'name', 'email'] },
      {
        model: OrderItem,
        as: 'items',
        include: [{ model: Product, as: 'product', attributes: ['id', 'name', 'sku'] }],
      },
    ],
  });
  if (!order) return res.status(404).json({ success: false, error: 'Not found' });
  res.json({ success: true, data: order });
});

app.delete('/api/orders/:id', async (req, res) => {
  const order = await Order.findByPk(req.params.id);
  if (!order) return res.status(404).json({ success: false, error: 'Not found' });
  await order.destroy();
  res.status(204).send();
});

module.exports = app;