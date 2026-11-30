import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

/**
 * ProductStore.js
 * In-memory fallback and file/database persistence store for Products and Categories.
 * Seeded with authentic Leaf In Life Healthcare products and categories.
 * Works seamlessly alongside Mongoose / MongoDB with disk-backed fallback.
 */

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, '../data');
const STORE_DATA_FILE = path.join(DATA_DIR, 'catalog_store.json');

// Initial categories from authentic catalog
const initialCategories = [
  {
    _id: 'cat-ayurvedic-drops',
    name: 'Ayurvedic Drops',
    slug: 'ayurvedic-drops',
    description: 'Authentic Ayurvedic drops for respiratory, sinus, and migraine wellness.',
    image: '/assets/images/cat-drops.jpg',
    isActive: true,
    createdAt: new Date('2024-01-01T00:00:00Z'),
    updatedAt: new Date('2024-01-01T00:00:00Z'),
  },
  {
    _id: 'cat-ayurvedic-oils',
    name: 'Ayurvedic Oils',
    slug: 'ayurvedic-oils',
    description: 'Herbal medicated thailams and oils for body care and pain relief.',
    image: '/assets/images/cat-oils.jpg',
    isActive: true,
    createdAt: new Date('2024-01-01T00:00:00Z'),
    updatedAt: new Date('2024-01-01T00:00:00Z'),
  },
  {
    _id: 'cat-ayurvedic-tablets',
    name: 'Ayurvedic Tablets',
    slug: 'ayurvedic-tablets',
    description: 'Traditional Ayurvedic gulikas and tablets for digestive balance and vitality.',
    image: '/assets/images/cat-tablets.jpg',
    isActive: true,
    createdAt: new Date('2024-01-01T00:00:00Z'),
    updatedAt: new Date('2024-01-01T00:00:00Z'),
  },
  {
    _id: 'cat-ayurvedic-roll-on',
    name: 'Ayurvedic Roll On',
    slug: 'ayurvedic-roll-on',
    description: 'Convenient pocket roll-on herbal formulations for on-the-go headache & pain relief.',
    image: '/assets/images/cat-roll-on.jpg',
    isActive: true,
    createdAt: new Date('2024-01-01T00:00:00Z'),
    updatedAt: new Date('2024-01-01T00:00:00Z'),
  },
];

// Initial products seeded with unique SKUs (exact 7 official Leaf In Life products)
const initialProducts = [
  {
    _id: '7362954788958',
    name: 'Bashpika Thulasi Premium Bottle',
    slug: 'bashpika-thulasi-7ml',
    description:
      'Bashpika Thulasi Premium Bottle by Leaf in Life Healthcare is a trusted Ayurvedic formulation for migraine care, made with 100% natural Ayurvedic ingredients. It supports comfort from migraine headaches and common concerns such as cold, sinus discomfort and seasonal allergies.',
    price: 112.5,
    discountPrice: null,
    comparePrice: null,
    images: [
      '/assets/images/prod-p2.jpg',
      '/assets/images/prod-pp2.jpg',
      '/assets/images/prod-p2-g3.jpg',
      '/assets/images/prod-p2-g4.jpg',
      '/assets/images/prod-p2-g5.jpg',
    ],
    category: 'Ayurvedic Drops',
    stock: 50,
    sku: 'LIL-BT-1000',
    status: 'active',
    variants: [],
    createdAt: new Date('2024-03-15T10:00:00Z'),
    updatedAt: new Date('2024-03-15T10:00:00Z'),
  },
  {
    _id: '7362149449822',
    name: 'Sarvanga Thailam',
    slug: 'sarvanga-thailam',
    description:
      'Leaf in Life Sarvanga Thailam is a premium best body massage oil formulated with traditional herbs to help relieve muscle pain, joint stiffness, back pain, and body fatigue.',
    price: 150.0,
    discountPrice: null,
    comparePrice: null,
    images: [
      '/assets/images/prod-p4.jpg',
      '/assets/images/prod-pp4.jpg',
      '/assets/images/prod-p4-g3.jpg',
      '/assets/images/prod-p4-g4.jpg',
    ],
    category: 'Ayurvedic Oils',
    stock: 45,
    sku: 'LIL-ST-1001',
    status: 'active',
    variants: [],
    createdAt: new Date('2024-03-14T10:00:00Z'),
    updatedAt: new Date('2024-03-14T10:00:00Z'),
  },
  {
    _id: '7372488540254',
    name: 'Sukh Bodycare Oil',
    slug: 'sukh-bodycare-oil-1',
    description:
      'Sukh Bodycare Oil is the best oil for joint pain, made with 100% natural herbs to provide safe and effective relief from joint pain, muscle pain, back pain, knee pain, swelling, and stiffness.',
    price: 180.0,
    discountPrice: null,
    comparePrice: null,
    images: [
      '/assets/images/prod-p5.jpg',
      '/assets/images/prod-pp5.jpg',
      '/assets/images/prod-p5-g3.jpg',
      '/assets/images/prod-p5-g4.jpg',
    ],
    category: 'Ayurvedic Oils',
    stock: 30,
    sku: 'LIL-SB-1002',
    status: 'active',
    variants: [],
    createdAt: new Date('2024-03-13T10:00:00Z'),
    updatedAt: new Date('2024-03-13T10:00:00Z'),
  },
  {
    _id: '7362947743838',
    name: 'Ashtamrutham Lite Vayugulika',
    slug: 'ashtamrutham-vayugulika',
    description:
      'Ashtamrutham Lite Vayugulika is a gentle Ayurvedic formulation specially made for kids, elderly people, and those who are sensitive to strong or spicy medicines. It supports healthy digestion and helps provide relief from gas, acidity, bloating, and stomach discomfort.',
    price: 30.0,
    discountPrice: null,
    comparePrice: null,
    images: [
      '/assets/images/prod-p1.jpg',
      '/assets/images/prod-pp1.jpg',
      '/assets/images/prod-p1-g3.jpg',
      '/assets/images/prod-p1-g4.jpg',
    ],
    category: 'Ayurvedic Tablets',
    stock: 120,
    sku: 'LIL-AV-1003',
    status: 'active',
    variants: [],
    createdAt: new Date('2024-03-12T10:00:00Z'),
    updatedAt: new Date('2024-03-12T10:00:00Z'),
  },
  {
    _id: '7736655347806',
    name: 'Sukh Bodycare Roll On',
    slug: 'sukh-bodycare-oil-roll-on',
    description:
      'Sukh Bodycare Roll On is a convenient herbal roll-on for quick application on temples, neck, joints, and muscles to ease pain, stiffness, and tension.',
    price: 100.0,
    discountPrice: null,
    comparePrice: null,
    images: [
      '/assets/images/prod-ppp6.jpg',
      '/assets/images/prod-pp6.jpg',
      '/assets/images/prod-p6-g3.jpg',
      '/assets/images/prod-p6-g4.jpg',
    ],
    category: 'Ayurvedic Roll On',
    stock: 80,
    sku: 'LIL-SR-1004',
    status: 'active',
    variants: [
      { id: '43164581298270', size: '50 ML', price: 100.0, stock: 50, sku: 'LIL-SR-50ML', image: '/assets/images/prod-ppp6.jpg' },
      { id: '43164581331038', size: '20 ML', price: 50.0, stock: 30, sku: 'LIL-SR-20ML', image: '/assets/images/prod-ppp6.jpg' },
    ],
    createdAt: new Date('2024-03-11T10:00:00Z'),
    updatedAt: new Date('2024-03-11T10:00:00Z'),
  },
  {
    _id: '7736673501278',
    name: 'Ashtamrutham Vayugulika',
    slug: 'ashtamrutham-vayugulika-copy',
    description:
      'Ashtamrutham Vayugulika is one of the best medicines for digestion, prepared using carefully selected natural Ayurvedic ingredients to support healthy digestion and relieve gas, acidity, bloating, and stomach discomfort.',
    price: 10.0,
    discountPrice: null,
    comparePrice: null,
    images: [
      '/assets/images/prod-v4.jpg',
      '/assets/images/prod-v3.jpg',
      '/assets/images/prod-v2.jpg',
      '/assets/images/prod-v1.jpg',
    ],
    category: 'Ayurvedic Tablets',
    stock: 150,
    sku: 'LIL-AV-1005',
    status: 'active',
    variants: [
      { id: '43164653289566', size: '4.75 gm', price: 10.0, stock: 60, sku: 'LIL-AV-475G', image: '/assets/images/prod-v2.jpg' },
      { id: '43164653322334', size: '10.42 gm', price: 50.0, stock: 50, sku: 'LIL-AV-1042G', image: '/assets/images/prod-v3.jpg' },
      { id: '43164653355102', size: '32.74 gm', price: 100.0, stock: 40, sku: 'LIL-AV-3274G', image: '/assets/images/prod-v1.jpg' },
    ],
    createdAt: new Date('2024-03-10T10:00:00Z'),
    updatedAt: new Date('2024-03-10T10:00:00Z'),
  },
  {
    _id: '7362182611038',
    name: 'Bashpika Thulasi',
    slug: 'bashpika-thulasi-premium-bottle',
    description:
      'Leaf in Life Bashpika Thulasi is a natural Ayurvedic wellness remedy formulated to support relief from migraine headaches, cold, sinusitis, sneezing, runny nose and allergy-related discomfort.',
    price: 95.0,
    discountPrice: null,
    comparePrice: null,
    images: [
      '/assets/images/prod-bashpika-bnsb.jpg',
      '/assets/images/prod-bashpika-bns.jpg',
      '/assets/images/prod-bashpika-g3.jpg',
      '/assets/images/prod-bashpika-g4.jpg',
    ],
    category: 'Ayurvedic Drops',
    stock: 60,
    sku: 'LIL-BT-1006',
    status: 'active',
    variants: [
      { id: '41609584607326', size: '5 ML', price: 95.0, stock: 35, sku: 'LIL-BT-5ML', image: '/assets/images/prod-bashpika-bnsb.jpg' },
      { id: '41609584574558', size: '10 ML', price: 170.0, stock: 25, sku: 'LIL-BT-10ML', image: '/assets/images/prod-bashpika-bnsb.jpg' },
    ],
    createdAt: new Date('2024-03-09T10:00:00Z'),
    updatedAt: new Date('2024-03-09T10:00:00Z'),
  },
];

class ProductStore {
  constructor() {
    this.categories = [...initialCategories];
    this.products = [...initialProducts];
    this.initPersistence();
  }

  initPersistence() {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }

      if (fs.existsSync(STORE_DATA_FILE)) {
        const raw = fs.readFileSync(STORE_DATA_FILE, 'utf8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed.categories) && parsed.categories.length > 0) {
          // Merge persistent categories with initial seed to avoid duplicates
          const catMap = new Map();
          initialCategories.forEach((c) => catMap.set(String(c._id), c));
          parsed.categories.forEach((c) => catMap.set(String(c._id || c.id), c));
          this.categories = Array.from(catMap.values());
        }
        if (Array.isArray(parsed.products) && parsed.products.length > 0) {
          // Merge persistent products with initial seed
          const prodMap = new Map();
          initialProducts.forEach((p) => prodMap.set(String(p._id), p));
          parsed.products.forEach((p) => prodMap.set(String(p._id || p.id), p));
          this.products = Array.from(prodMap.values());
        }
      } else {
        this.saveToFile();
      }
    } catch (err) {
      console.warn('Could not initialize catalog persistence file:', err.message);
    }
  }

  saveToFile() {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      fs.writeFileSync(
        STORE_DATA_FILE,
        JSON.stringify(
          {
            categories: this.categories,
            products: this.products,
            updatedAt: new Date(),
          },
          null,
          2
        ),
        'utf8'
      );
    } catch (err) {
      console.warn('Failed to persist catalog data to disk:', err.message);
    }
  }

  // ================= CATEGORY METHODS =================
  async getCategories() {
    return [...this.categories];
  }

  async getCategoryById(idOrSlug) {
    return this.categories.find(
      (c) => c._id === idOrSlug || c.slug === idOrSlug || c.name.toLowerCase() === idOrSlug.toLowerCase()
    ) || null;
  }

  async createCategory(data) {
    const slug = data.slug || data.name.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
    
    // Check duplicate
    const existing = this.categories.find(
      (c) => c.slug === slug || c.name.toLowerCase() === data.name.trim().toLowerCase()
    );
    if (existing) {
      const err = new Error(`Category with name "${data.name}" or slug "${slug}" already exists`);
      err.statusCode = 409;
      throw err;
    }

    const newCategory = {
      _id: `cat-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
      name: data.name.trim(),
      slug,
      description: data.description || '',
      image: data.image || '',
      isActive: data.isActive !== undefined ? Boolean(data.isActive) : true,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    this.categories.push(newCategory);
    this.saveToFile();
    return newCategory;
  }

  async updateCategory(idOrSlug, data) {
    const index = this.categories.findIndex((c) => c._id === idOrSlug || c.slug === idOrSlug);
    if (index === -1) {
      const err = new Error('Category not found');
      err.statusCode = 404;
      throw err;
    }

    if (data.name) {
      const duplicate = this.categories.find(
        (c, idx) => idx !== index && c.name.toLowerCase() === data.name.trim().toLowerCase()
      );
      if (duplicate) {
        const err = new Error(`Category name "${data.name}" already in use`);
        err.statusCode = 409;
        throw err;
      }
      this.categories[index].name = data.name.trim();
    }

    if (data.slug) {
      const duplicateSlug = this.categories.find(
        (c, idx) => idx !== index && c.slug === data.slug.toLowerCase().trim()
      );
      if (duplicateSlug) {
        const err = new Error(`Category slug "${data.slug}" already in use`);
        err.statusCode = 409;
        throw err;
      }
      this.categories[index].slug = data.slug.toLowerCase().trim();
    }

    if (data.description !== undefined) this.categories[index].description = data.description;
    if (data.image !== undefined) this.categories[index].image = data.image;
    if (data.isActive !== undefined) this.categories[index].isActive = Boolean(data.isActive);
    this.categories[index].updatedAt = new Date();

    this.saveToFile();
    return this.categories[index];
  }

  async deleteCategory(idOrSlug) {
    const index = this.categories.findIndex((c) => c._id === idOrSlug || c.slug === idOrSlug);
    if (index === -1) {
      const err = new Error('Category not found');
      err.statusCode = 404;
      throw err;
    }

    const deleted = this.categories.splice(index, 1)[0];
    this.saveToFile();
    return deleted;
  }

  // ================= PRODUCT METHODS =================
  async getProducts(query = {}) {
    let filtered = [...this.products];

    // Filter by status (public view only sees active)
    if (query.status) {
      filtered = filtered.filter((p) => p.status === query.status);
    }

    // Filter by category
    if (query.category && query.category !== 'all') {
      const catQuery = query.category.toLowerCase().trim();
      filtered = filtered.filter((p) => {
        const pCat = (p.category || '').toLowerCase();
        const pSlug = (p.categorySlug || '').toLowerCase();
        return pCat === catQuery || pSlug === catQuery || pCat.includes(catQuery);
      });
    }

    // Search query
    if (query.search) {
      const searchStr = query.search.toLowerCase().trim();
      filtered = filtered.filter((p) => {
        const nameMatch = (p.name || '').toLowerCase().includes(searchStr);
        const descMatch = (p.description || '').toLowerCase().includes(searchStr);
        const skuMatch = (p.sku || '').toLowerCase().includes(searchStr);
        return nameMatch || descMatch || skuMatch;
      });
    }

    // Sorting
    const sort = query.sort || 'newest';
    if (sort === 'price-asc') {
      filtered.sort((a, b) => a.price - b.price);
    } else if (sort === 'price-desc') {
      filtered.sort((a, b) => b.price - a.price);
    } else if (sort === 'name-asc') {
      filtered.sort((a, b) => a.name.localeCompare(b.name));
    } else if (sort === 'name-desc') {
      filtered.sort((a, b) => b.name.localeCompare(a.name));
    } else {
      // newest
      filtered.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    }

    // Pagination
    const page = Math.max(1, parseInt(query.page, 10) || 1);
    const limit = Math.max(1, parseInt(query.limit, 10) || 12);
    const total = filtered.length;
    const pages = Math.ceil(total / limit) || 1;
    const startIndex = (page - 1) * limit;
    const paginated = filtered.slice(startIndex, startIndex + limit);

    return {
      products: paginated,
      pagination: {
        page,
        limit,
        total,
        pages,
      },
    };
  }

  async getProductById(idOrSlug) {
    const product = this.products.find(
      (p) => String(p._id) === String(idOrSlug) || p.slug === idOrSlug
    );
    return product || null;
  }

  async checkDuplicateSku(sku, excludeId = null) {
    if (!sku) return false;
    const cleanSku = sku.trim().toUpperCase();
    return this.products.some(
      (p) => p.sku && p.sku.toUpperCase() === cleanSku && String(p._id) !== String(excludeId)
    );
  }

  normalizeVariants(rawVariants, productSku = '') {
    if (!rawVariants) return [];
    let list = rawVariants;
    if (typeof rawVariants === 'string') {
      try {
        list = JSON.parse(rawVariants);
      } catch {
        return [];
      }
    }
    if (!Array.isArray(list)) return [];
    return list
      .filter((v) => v && String(v.size || v.label || v.ml || '').trim())
      .map((v, idx) => {
        const size = String(v.size || v.label || v.ml).trim();
        const price = Math.max(0, Number(v.price) || 0);
        const stock = Math.max(0, parseInt(v.stock ?? 0, 10) || 0);
        const comparePrice =
          v.comparePrice !== undefined && v.comparePrice !== null && v.comparePrice !== ''
            ? Math.max(0, Number(v.comparePrice))
            : null;
        return {
          id: String(v.id || v._id || `var-${Date.now()}-${idx}`),
          size,
          price,
          comparePrice,
          stock,
          sku: v.sku ? String(v.sku).trim().toUpperCase() : (productSku ? `${productSku}-${size.replace(/\s+/g, '').toUpperCase()}` : ''),
          image: v.image || '',
        };
      });
  }

  async createProduct(data) {
    const cleanSku = (data.sku || '').trim().toUpperCase();
    if (!cleanSku) {
      const err = new Error('Product SKU is required');
      err.statusCode = 400;
      throw err;
    }

    // Prevent duplicate SKU
    if (await this.checkDuplicateSku(cleanSku)) {
      const err = new Error(`Product with SKU "${cleanSku}" already exists`);
      err.statusCode = 409;
      throw err;
    }

    const slug = data.slug || data.name.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
    const normalizedVariants = this.normalizeVariants(data.variants, cleanSku);
    const effectivePrice = normalizedVariants.length > 0 && (data.price === undefined || data.price === '' || Number(data.price) === 0)
      ? normalizedVariants[0].price
      : Number(data.price);
    const effectiveStock = normalizedVariants.length > 0
      ? normalizedVariants.reduce((sum, v) => sum + Number(v.stock || 0), 0)
      : Number(data.stock !== undefined ? data.stock : 0);

    const newProduct = {
      _id: String(Date.now()),
      name: data.name.trim(),
      slug,
      description: data.description || '',
      price: effectivePrice,
      discountPrice: data.discountPrice ? Number(data.discountPrice) : null,
      comparePrice: data.comparePrice !== undefined && data.comparePrice !== null && data.comparePrice !== ''
        ? Number(data.comparePrice)
        : (data.discountPrice ? Number(effectivePrice) : null),
      images: Array.isArray(data.images) ? data.images : (data.image ? [data.image] : []),
      category: data.category.trim(),
      stock: effectiveStock,
      sku: cleanSku,
      status: data.status || 'active',
      variants: normalizedVariants,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    this.products.unshift(newProduct);
    this.saveToFile();
    return newProduct;
  }

  async updateProduct(id, data) {
    const index = this.products.findIndex((p) => String(p._id) === String(id) || p.slug === id);
    if (index === -1) {
      const err = new Error('Product not found');
      err.statusCode = 404;
      throw err;
    }

    const targetProduct = this.products[index];

    // Check SKU uniqueness if changed
    if (data.sku && data.sku.trim().toUpperCase() !== targetProduct.sku.toUpperCase()) {
      const cleanSku = data.sku.trim().toUpperCase();
      if (await this.checkDuplicateSku(cleanSku, targetProduct._id)) {
        const err = new Error(`Product with SKU "${cleanSku}" already exists`);
        err.statusCode = 409;
        throw err;
      }
      targetProduct.sku = cleanSku;
    }

    if (data.name) targetProduct.name = data.name.trim();
    if (data.slug) targetProduct.slug = data.slug.trim().toLowerCase();
    if (data.description !== undefined) targetProduct.description = data.description;
    if (data.price !== undefined) targetProduct.price = Number(data.price);
    if (data.discountPrice !== undefined) {
      targetProduct.discountPrice = data.discountPrice ? Number(data.discountPrice) : null;
    }
    if (data.comparePrice !== undefined) {
      targetProduct.comparePrice = data.comparePrice !== null && data.comparePrice !== ''
        ? Number(data.comparePrice)
        : null;
    }
    if (data.images !== undefined) {
      targetProduct.images = Array.isArray(data.images) ? data.images : [data.images];
    }
    if (data.category !== undefined) targetProduct.category = data.category.trim();
    if (data.stock !== undefined) targetProduct.stock = Number(data.stock);
    if (data.status !== undefined) targetProduct.status = data.status;
    if (data.variants !== undefined) {
      targetProduct.variants = this.normalizeVariants(data.variants, targetProduct.sku);
      if (targetProduct.variants.length > 0) {
        targetProduct.stock = targetProduct.variants.reduce((sum, v) => sum + Number(v.stock || 0), 0);
        if (data.price === undefined) {
          targetProduct.price = targetProduct.variants[0].price;
        }
      }
    }
    targetProduct.updatedAt = new Date();

    this.saveToFile();
    return targetProduct;
  }

  async deleteProduct(id) {
    const index = this.products.findIndex((p) => String(p._id) === String(id) || p.slug === id);
    if (index === -1) {
      const err = new Error('Product not found');
      err.statusCode = 404;
      throw err;
    }

    const deleted = this.products.splice(index, 1)[0];
    this.saveToFile();
    return deleted;
  }

  async updateStock(id, newStock) {
    const index = this.products.findIndex((p) => String(p._id) === String(id) || p.slug === id);
    if (index === -1) {
      const err = new Error('Product not found');
      err.statusCode = 404;
      throw err;
    }

    const stockNum = Number(newStock);
    if (isNaN(stockNum) || stockNum < 0) {
      const err = new Error('Stock must be a non-negative number');
      err.statusCode = 400;
      throw err;
    }

    this.products[index].stock = stockNum;
    this.products[index].updatedAt = new Date();
    this.saveToFile();
    return this.products[index];
  }

  async adjustVariantOrProductStock(id, variantLabelOrId, deltaQty) {
    const index = this.products.findIndex((p) => String(p._id) === String(id) || p.slug === id);
    if (index === -1) return null;
    const prod = this.products[index];

    if (variantLabelOrId && Array.isArray(prod.variants) && prod.variants.length > 0) {
      const cleanTarget = String(variantLabelOrId).trim().toLowerCase();
      const vIdx = prod.variants.findIndex(
        (v) =>
          String(v.size || '').trim().toLowerCase() === cleanTarget ||
          String(v.id || '').trim().toLowerCase() === cleanTarget
      );
      if (vIdx > -1) {
        prod.variants[vIdx].stock = Math.max(0, Number(prod.variants[vIdx].stock || 0) + deltaQty);
        prod.stock = prod.variants.reduce((sum, v) => sum + Number(v.stock || 0), 0);
        prod.updatedAt = new Date();
        this.saveToFile();
        return prod;
      }
    }

    prod.stock = Math.max(0, Number(prod.stock || 0) + deltaQty);
    prod.updatedAt = new Date();
    this.saveToFile();
    return prod;
  }
}

export const productStore = new ProductStore();

