const { sequelize, User, Category, Product, Order, OrderItem } = require('../src/models');

beforeAll(async () => {
  await sequelize.sync({ force: true });
});

afterAll(async () => {
  await sequelize.close();
});

beforeEach(async () => {
  await sequelize.truncate({ cascade: true });
});

describe('Уровень 1. Ограничения моделей', () => {
  test('1. создаёт пользователя с валидными данными', async () => {
    const u = await User.create({ name: 'Иван', email: 'ivan@test.com' });
    expect(u.id).toBeDefined();
    expect(u.role).toBe('customer');
  });

  test('2. отклоняет пользователя с невалидным email', async () => {
    await expect(User.create({ name: 'Иван', email: 'не-email' }))
      .rejects.toThrow(sequelize.SequelizeValidationError);
  });

  test('3. отклоняет пользователя с дублирующимся email', async () => {
    await User.create({ name: 'Иван', email: 'dup@test.com' });
    await expect(User.create({ name: 'Петр', email: 'dup@test.com' }))
      .rejects.toThrow(sequelize.SequelizeUniqueConstraintError);
  });

  test('4. отклоняет дубликат категории', async () => {
    await Category.create({ name: 'Книги', slug: 'books' });
    await expect(Category.create({ name: 'Книги', slug: 'new-books' }))
      .rejects.toThrow(sequelize.SequelizeUniqueConstraintError);
    await expect(Category.create({ name: 'Новые книги', slug: 'books' }))
      .rejects.toThrow(sequelize.SequelizeUniqueConstraintError);
  });

  test('5. отклоняет продукт с отрицательной ценой', async () => {
    const cat = await Category.create({ name: 'Электроника', slug: 'electronics' });
    await expect(Product.create({ name: 'Телефон', sku: 'T1', price: -10, stock: 5, categoryId: cat.id }))
      .rejects.toThrow(sequelize.SequelizeValidationError);
  });

  test('6. отклоняет продукт с отрицательным stock', async () => {
    const cat = await Category.create({ name: 'Электроника', slug: 'electronics' });
    await expect(Product.create({ name: 'Телефон', sku: 'T2', price: 100, stock: -5, categoryId: cat.id }))
      .rejects.toThrow(sequelize.SequelizeValidationError);
  });

  test('7. создаёт продукт с валидной категорией', async () => {
    const cat = await Category.create({ name: 'Электроника', slug: 'electronics' });
    const p = await Product.create({ name: 'Телефон', sku: 'T3', price: 100, stock: 5, categoryId: cat.id });
    expect(p.categoryId).toBe(cat.id);
  });

  test('8. отклоняет продукт с несуществующим categoryId', async () => {
    await expect(Product.create({ name: 'Телефон', sku: 'T4', price: 100, stock: 5, categoryId: 9999 }))
      .rejects.toThrow(sequelize.SequelizeForeignKeyConstraintError);
  });

  test('9. отклоняет OrderItem с quantity = 0', async () => {
    await expect(OrderItem.create({ quantity: 0, unitPrice: 100, orderId: 1, productId: 1 }))
      .rejects.toThrow(sequelize.SequelizeValidationError);
  });

  test('10. отклоняет OrderItem с несуществующим productId', async () => {
    const u = await User.create({ name: 'Иван', email: 'ivan@test.com' });
    const o = await Order.create({ userId: u.id });
    await expect(OrderItem.create({ quantity: 1, unitPrice: 100, orderId: o.id, productId: 9999 }))
      .rejects.toThrow(sequelize.SequelizeForeignKeyConstraintError);
  });
});

describe('Уровень 2. Каскады', () => {
  let user, category, product, order;

  beforeEach(async () => {
    user = await User.create({ name: 'Иван', email: 'ivan@test.com' });
    category = await Category.create({ name: 'Электроника', slug: 'electronics' });
    product = await Product.create({ name: 'Телефон', sku: 'T1', price: 100, stock: 10, categoryId: category.id });
    order = await Order.create({ userId: user.id, totalAmount: 100 });
    await OrderItem.create({ quantity: 1, unitPrice: 100, orderId: order.id, productId: product.id });
  });

  test('11. удаление пользователя удаляет его заказы', async () => {
    const u2 = await User.create({ name: 'Петр', email: 'petr@test.com' });
    await Order.create({ userId: u2.id });

    await user.destroy();
    const count = await Order.count({ where: { userId: user.id } });
    expect(count).toBe(0);
  });

  test('12. удаление пользователя удаляет заказы и их позиции', async () => {
    await user.destroy();
    expect(await Order.count()).toBe(0);
    expect(await OrderItem.count()).toBe(0);
  });

  test('13. удаление заказа удаляет его позиции', async () => {
    const o2 = await Order.create({ userId: user.id });
    await OrderItem.create({ quantity: 1, unitPrice: 100, orderId: o2.id, productId: product.id });

    await order.destroy();
    const items = await OrderItem.count({ where: { orderId: order.id } });
    expect(items).toBe(0);
  });

  test('14. удаление пользователя не затрагивает товары и категории', async () => {
    const beforeProducts = await Product.count();
    const beforeCategories = await Category.count();

    await user.destroy();

    expect(await Product.count()).toBe(beforeProducts);
    expect(await Category.count()).toBe(beforeCategories);
  });

  test('15. удаление заказа одного пользователя не затрагивает другого', async () => {
    const u2 = await User.create({ name: 'Петр', email: 'petr@test.com' });
    const o2 = await Order.create({ userId: u2.id });

    await order.destroy();
    const order2 = await Order.findByPk(o2.id);
    expect(order2).not.toBeNull();
  });
});

describe('Уровень 3. Ограничения RESTRICT', () => {
  let user, category, product, order;

  beforeEach(async () => {
    user = await User.create({ name: 'Иван', email: 'ivan@test.com' });
    category = await Category.create({ name: 'Электроника', slug: 'electronics' });
    product = await Product.create({ name: 'Телефон', sku: 'T1', price: 100, stock: 10, categoryId: category.id });
    order = await Order.create({ userId: user.id, totalAmount: 100 });
    await OrderItem.create({ quantity: 1, unitPrice: 100, orderId: order.id, productId: product.id });
  });

  test('16. нельзя удалить категорию с товарами', async () => {
    await expect(category.destroy()).rejects.toThrow(sequelize.SequelizeForeignKeyConstraintError);
  });

  test('17. можно удалить категорию после удаления товаров', async () => {
    await OrderItem.destroy({ where: { productId: product.id } });
    await product.destroy();
    await category.destroy();
    expect(await Category.count()).toBe(0);
  });

  test('18. нельзя удалить товар, который в заказе', async () => {
    await expect(product.destroy()).rejects.toThrow(sequelize.SequelizeForeignKeyConstraintError);
  });

  test('19. можно удалить товар, который не в заказе', async () => {
    const p2 = await Product.create({ name: 'Ноутбук', sku: 'N1', price: 1000, stock: 5, categoryId: category.id });
    await p2.destroy();
    expect(await Product.count({ where: { id: p2.id } })).toBe(0);
  });

  test('20. удаление заказа снимает RESTRICT с товара', async () => {
    await order.destroy();
    await product.destroy();
    expect(await Product.count({ where: { id: product.id } })).toBe(0);
  });
});

describe('Уровень 4. Ассоциации', () => {
  test('21. Order.findAll с items и product', async () => {
    const u = await User.create({ name: 'Иван', email: 'ivan@test.com' });
    const cat = await Category.create({ name: 'Электроника', slug: 'electronics' });
    const p = await Product.create({ name: 'Телефон', sku: 'T1', price: 100, stock: 10, categoryId: cat.id });
    const o = await Order.create({ userId: u.id });
    await OrderItem.create({ quantity: 2, unitPrice: 100, orderId: o.id, productId: p.id });

    const found = await Order.findAll({
      include: [{ model: OrderItem, as: 'items', include: [{ model: Product, as: 'product' }] }]
    });
    expect(found[0].items[0].product.name).toBe('Телефон');
    expect(found[0].items[0].quantity).toBe(2);
  });

  test('22. User.findByPk с orders и items', async () => {
    const u = await User.create({ name: 'Иван', email: 'ivan@test.com' });
    const cat = await Category.create({ name: 'Электроника', slug: 'electronics' });
    const p = await Product.create({ name: 'Телефон', sku: 'T1', price: 100, stock: 10, categoryId: cat.id });
    const o = await Order.create({ userId: u.id });
    await OrderItem.create({ quantity: 1, unitPrice: 100, orderId: o.id, productId: p.id });

    const found = await User.findByPk(u.id, {
      include: [{ model: Order, as: 'orders', include: [{ model: OrderItem, as: 'items' }] }]
    });
    expect(found.orders.length).toBe(1);
    expect(found.orders[0].items.length).toBe(1);
  });

  test('23. Product.findAll с category и where по slug', async () => {
    const cat1 = await Category.create({ name: 'Книги', slug: 'books' });
    const cat2 = await Category.create({ name: 'Электроника', slug: 'electronics' });
    await Product.create({ name: 'Книга 1', sku: 'B1', price: 100, stock: 5, categoryId: cat1.id });
    await Product.create({ name: 'Телефон', sku: 'T1', price: 100, stock: 5, categoryId: cat2.id });

    const found = await Product.findAll({
      include: [{ model: Category, as: 'category', where: { slug: 'books' } }]
    });
    expect(found.length).toBe(1);
    expect(found[0].name).toBe('Книга 1');
  });

  test('24. Product.findAll с active: false', async () => {
    const cat = await Category.create({ name: 'Электроника', slug: 'electronics' });
    await Product.create({ name: 'Активный', sku: 'A1', price: 100, stock: 5, categoryId: cat.id, active: true });
    await Product.create({ name: 'Неактивный', sku: 'A2', price: 100, stock: 5, categoryId: cat.id, active: false });

    const found = await Product.findAll({ where: { active: false } });
    expect(found.length).toBe(1);
    expect(found[0].name).toBe('Неактивный');
  });
});