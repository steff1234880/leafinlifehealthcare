// Centralized API Service for Leaf In Life Healthcare Backend (Node.js + Express + MongoDB)
// Powered by apiClient (axios with JWT bearer tokens & environment base URL)

import apiClient from './apiClient';
import { getProductImageUrl } from '../utils/imageUtils';
import { formatBlogDate } from '../utils/blogDate';
import {
  initialProducts,
  initialTestimonials,
  initialVideoReels,
  heroData,
  bentoData,
  specificationData,
  richTextData,
  slidingRibbon1Data,
  slidingRibbon2Data,
} from '../data/homeData';

function normalizeProductVariants(rawVariants, fallbackImage = '') {
  if (!Array.isArray(rawVariants) || rawVariants.length === 0) return [];
  return rawVariants
    .filter((v) => v && String(v.size || v.label || v.ml || '').trim())
    .map((v, idx) => {
      const price = Number(v.price) || 0;
      const comparePrice =
        v.comparePrice !== undefined && v.comparePrice !== null && v.comparePrice !== ''
          ? Number(v.comparePrice)
          : undefined;
      const stock = v.stock !== undefined ? Number(v.stock) : undefined;
      const available = stock !== undefined ? stock > 0 : v.available !== false;
      return {
        ...v,
        id: String(v.id || v._id || `var-${idx}`),
        size: String(v.size || v.label || v.ml).trim(),
        price,
        comparePrice,
        stock,
        available,
        active: idx === 0 || Boolean(v.active),
        formattedPrice: `Rs. ${price.toFixed(2)}`,
        formattedComparePrice: comparePrice ? `Rs. ${comparePrice.toFixed(2)}` : undefined,
        image: v.image ? getProductImageUrl(v.image) : fallbackImage,
      };
    });
}

/**
 * 1. Product & Category Services
 */
export const productService = {
  // Get featured products for homepage
  getFeaturedProducts: async () => {
    try {
      const { data } = await apiClient.get('/products?limit=6');
      if (data && data.products && data.products.length > 0) {
        return data.products.map((p) => {
          const rawPrimary = (p.images && p.images[0]) || p.primaryImage || '/assets/images/prod-p2.jpg';
          const rawSecondary = (p.images && p.images[1]) || (p.images && p.images[0]) || '/assets/images/prod-pp2.jpg';
          const primaryImage = getProductImageUrl(rawPrimary);
          const variants = normalizeProductVariants(p.variants, primaryImage);
          const sellingPrice = p.price;
          const comparePrice = p.comparePrice !== undefined && p.comparePrice !== null
            ? p.comparePrice
            : (p.discountPrice && p.discountPrice < p.price ? p.price : undefined);

          return {
            ...p,
            _id: p._id || p.id,
            url: p.url || `/products/${p.slug || p._id}`,
            title: p.name || p.title,
            price: sellingPrice,
            comparePrice: comparePrice,
            formattedPrice: `Rs. ${Number(sellingPrice).toFixed(2)}`,
            formattedComparePrice: comparePrice ? `Rs. ${Number(comparePrice).toFixed(2)}` : undefined,
            primaryImage,
            secondaryImage: getProductImageUrl(rawSecondary),
            variants,
            inStock: variants.length > 0
              ? variants.some((v) => v.available)
              : (p.stock !== undefined ? Number(p.stock) > 0 : true),
          };
        });
      }
      return initialProducts;
    } catch {
      return initialProducts;
    }
  },

  // Get all public products with filters, sorting, and pagination
  getProducts: async (params = {}) => {
    const { category, search, sort, page, limit } = params;
    const query = new URLSearchParams();
    if (category && category !== 'all') query.set('category', category);
    if (search) query.set('search', search);
    if (sort) query.set('sort', sort);
    if (page) query.set('page', page);
    if (limit) query.set('limit', limit);

    const { data } = await apiClient.get(`/products?${query.toString()}`);
    if (data && Array.isArray(data.products)) {
      data.products = data.products.map((p) => {
        const rawPrimary = (p.images && p.images[0]) || p.primaryImage || '/assets/images/prod-p2.jpg';
        const primaryImage = getProductImageUrl(rawPrimary);
        const variants = normalizeProductVariants(p.variants, primaryImage);
        return {
          ...p,
          _id: p._id || p.id,
          url: p.url || `/products/${p.slug || p._id}`,
          title: p.name || p.title,
          primaryImage,
          variants,
          inStock: variants.length > 0 ? variants.some((v) => v.available) : (p.stock !== undefined ? Number(p.stock) > 0 : true),
        };
      });
    }
    return data;
  },

  // Search products by name, description, or SKU
  searchProducts: async (q) => {
    const { data } = await apiClient.get(`/products/search?q=${encodeURIComponent(q)}`);
    const list = data?.products || (Array.isArray(data) ? data : []);
    return list.map((p) => {
      const rawPrimary = (p.images && p.images[0]) || p.primaryImage || '/assets/images/prod-p2.jpg';
      const primaryImage = getProductImageUrl(rawPrimary);
      const variants = normalizeProductVariants(p.variants, primaryImage);
      return {
        ...p,
        _id: p._id || p.id,
        url: p.url || `/products/${p.slug || p._id}`,
        title: p.name || p.title,
        primaryImage,
        formattedPrice: `Rs. ${Number(p.price || 0).toFixed(2)}`,
        variants,
      };
    });
  },

  // Get single product by ID or Slug
  getProductById: async (idOrSlug) => {
    const { data } = await apiClient.get(`/products/${idOrSlug}`);
    return data.product || data;
  },

  getProductBySlug: async (slug) => {
    const { data } = await apiClient.get(`/products/${slug}`);
    return data.product || data;
  },

  // Get all categories
  getCategories: async () => {
    const { data } = await apiClient.get('/categories');
    return data.categories || data;
  },

  // Get single category by ID or Slug
  getCategoryById: async (idOrSlug) => {
    const { data } = await apiClient.get(`/categories/${idOrSlug}`);
    return data.category || data;
  },
};

/**
 * 2. Static Home Content & Newsletter Service
 */
export const contentService = {
  getHomeContent: async () => {
    return {
      hero: heroData,
      ribbon1: slidingRibbon1Data,
      bento: bentoData,
      testimonials: initialTestimonials,
      ribbon2: slidingRibbon2Data,
      specification: specificationData,
      richText: richTextData,
      videoReels: initialVideoReels,
    };
  },

  subscribeNewsletter: async (email) => {
    return { success: true, message: 'Thank you for subscribing to Leaf In Life updates!' };
  },
};

// Blog fields in the form the public Blog section shows them
function toBlogArticle(post) {
  return {
    ...post,
    fullTitle: post.title,
    title: post.title.length > 50 ? `${post.title.slice(0, 47)}...` : post.title,
    url: `/blogs/news/${post.slug}`,
    image: getProductImageUrl(post.image),
    date: formatBlogDate(post.publishedAt),
  };
}

/**
 * 2.5. Published Blog Articles
 */
export const blogService = {
  // Newest first; pass a limit to get only the latest ones
  getArticles: async (limit) => {
    const { data } = await apiClient.get('/blogs', { params: { limit } });
    return data.posts.map(toBlogArticle);
  },

  getArticle: async (slug) => {
    const { data } = await apiClient.get(`/blogs/${encodeURIComponent(slug)}`);
    return { article: toBlogArticle(data.post), related: data.related.map(toBlogArticle) };
  },
};

/**
 * 3. Shopping Cart Services (Authenticated)
 */
export const cartService = {
  // Get current user's cart from backend
  getCart: async () => {
    const { data } = await apiClient.get('/cart');
    return data.cart || data;
  },

  // Add item to cart
  addToCart: async (productId, quantity = 1, variant = '', variantId = '') => {
    const { data } = await apiClient.post('/cart', { productId, quantity, variant, variantId });
    return data.cart || data;
  },

  // Update item quantity
  updateItemQuantity: async (productId, quantity, variant = '', variantId = '') => {
    const { data } = await apiClient.put(`/cart/${productId}`, { quantity, variant, variantId });
    return data.cart || data;
  },

  // Remove item from cart
  removeItem: async (productId, variant = undefined) => {
    const query = variant !== undefined ? `?variant=${encodeURIComponent(variant)}` : '';
    const { data } = await apiClient.delete(`/cart/${productId}${query}`);
    return data.cart || data;
  },

  // Clear entire cart
  clearCart: async () => {
    const { data } = await apiClient.delete('/cart');
    return data.cart || data;
  },

  validateDiscount: async (code, subtotal) => {
    const upper = (code || '').trim().toUpperCase();
    if (upper === 'LEAF10' || upper === 'AYURVEDA10') {
      const discountAmount = Math.round(subtotal * 0.1 * 100) / 100;
      return {
        valid: true,
        code: upper,
        discountType: 'percentage',
        discountPercent: 10,
        discountAmount,
        message: '10% discount applied successfully!',
      };
    }
    return { valid: false, message: 'Invalid or expired coupon code' };
  },
};

/**
 * 3.5. Wishlist Services (Authenticated)
 */
export const wishlistService = {
  // Get current user's wishlist from backend
  getWishlist: async () => {
    const { data } = await apiClient.get('/wishlist');
    return data.wishlist || data;
  },

  // Add item to wishlist
  addToWishlist: async (productId, product, variant = '', variantId = '') => {
    const { data } = await apiClient.post('/wishlist', { productId, product, variant, variantId });
    return data.wishlist || data;
  },

  // Remove item from wishlist
  removeFromWishlist: async (productId, variant = undefined) => {
    const query = variant !== undefined ? `?variant=${encodeURIComponent(variant)}` : '';
    const { data } = await apiClient.delete(`/wishlist/${productId}${query}`);
    return data.wishlist || data;
  },
};

/**
 * 4. Checkout & Order Services (Authenticated)
 */
export const orderService = {
  // Fetch verified checkout pricing summary calculated by server
  getCheckoutSummary: async () => {
    const { data } = await apiClient.post('/orders/checkout-summary');
    return data.checkout || data;
  },

  // Whether Cash on Delivery is available
  getCodStatus: async () => {
    const { data } = await apiClient.get('/orders/cod-status');
    return data.enabled === true;
  },

  // Create an order (COD or Online)
  createOrder: async ({ shippingAddress, paymentMethod = 'online', customItems }) => {
    const { data } = await apiClient.post('/orders', {
      shippingAddress,
      paymentMethod,
      customItems,
    });
    return data;
  },

  // Get logged-in user's orders
  getUserOrders: async () => {
    const { data } = await apiClient.get('/orders');
    return data.orders || [];
  },

  // Get single order details
  getOrderById: async (orderId) => {
    const { data } = await apiClient.get(`/orders/${orderId}`);
    return data.order || data;
  },

  // Cancel order
  cancelOrder: async (orderId, reason) => {
    const { data } = await apiClient.patch(`/orders/${orderId}/cancel`, { reason });
    return data.order || data;
  },
};

/**
 * 5. Razorpay Payment Gateway Services
 */
export const paymentService = {
  // Create Razorpay payment order
  createPaymentOrder: async (payload) => {
    const { data } = await apiClient.post('/payment/create-order', payload);
    return data;
  },

  // Verify Razorpay payment signature
  verifyPayment: async (paymentPayload) => {
    const { data } = await apiClient.post('/payment/verify-payment', paymentPayload);
    return data;
  },

  // Notify backend of payment cancellation/failure
  notifyFailure: async (failureData) => {
    const { data } = await apiClient.post('/payment/failure', failureData);
    return data;
  },

  reportFailure: async (failureData) => {
    const { data } = await apiClient.post('/payment/failure', failureData);
    return data;
  },
};

/**
 * 6. Admin Panel Management Services
 */
export const adminService = {
  // Dashboard metrics
  getDashboardStats: async () => {
    const { data } = await apiClient.get('/admin/dashboard/stats');
    return data;
  },

  // Sales reports
  getSalesReport: async (params = {}) => {
    const query = new URLSearchParams(params).toString();
    const { data } = await apiClient.get(`/admin/dashboard/sales-report?${query}`);
    return data;
  },

  // Customer Management
  getCustomers: async (params = {}) => {
    const query = new URLSearchParams(params).toString();
    const { data } = await apiClient.get(`/admin/customers?${query}`);
    return data;
  },

  getCustomerById: async (id) => {
    const { data } = await apiClient.get(`/admin/customers/${id}`);
    return data;
  },

  updateCustomerStatus: async (id, isActive) => {
    const { data } = await apiClient.patch(`/admin/customers/${id}/status`, { isActive });
    return data;
  },

  // Product Management (Admin)
  getAdminProducts: async (params = {}) => {
    const query = new URLSearchParams(params).toString();
    const { data } = await apiClient.get(`/products?${query}`);
    return data;
  },

  createProduct: async (productData) => {
    const { data } = await apiClient.post('/products', productData);
    return data.product || data;
  },

  updateProduct: async (id, productData) => {
    const { data } = await apiClient.put(`/products/${id}`, productData);
    return data.product || data;
  },

  deleteProduct: async (id) => {
    const { data } = await apiClient.delete(`/products/${id}`);
    return data;
  },

  updateStock: async (id, stock, variantId) => {
    const { data } = await apiClient.patch(`/products/${id}/stock`, { stock, variantId });
    return data;
  },

  updateProductStatus: async (id, status) => {
    const { data } = await apiClient.patch(`/products/${id}/status`, { status });
    return data;
  },

  // Category Management (Admin)
  createCategory: async (categoryData) => {
    const { data } = await apiClient.post('/categories', categoryData);
    return data.category || data;
  },

  updateCategory: async (id, categoryData) => {
    const { data } = await apiClient.put(`/categories/${id}`, categoryData);
    return data.category || data;
  },

  deleteCategory: async (id) => {
    const { data } = await apiClient.delete(`/categories/${id}`);
    return data;
  },

  // Order Management (Admin)
  getAllOrders: async () => {
    const { data } = await apiClient.get('/orders/admin/all');
    return data.orders || [];
  },

  updateOrderStatus: async (orderId, status, reason = '') => {
    const { data } = await apiClient.patch(`/orders/admin/${orderId}/status`, {
      status,
      reason,
    });
    return data.order || data;
  },

  // shipment: { courierName, awbNumber, shippingDate }
  markOrderShipped: async (orderId, shipment) => {
    const { data } = await apiClient.patch(`/orders/admin/${orderId}/status`, {
      status: 'Shipped',
      shipment,
    });
    return data.order;
  },

  // Cash on Delivery setting
  getCodSetting: async () => {
    const { data } = await apiClient.get('/admin/settings/cod');
    return data.enabled === true;
  },

  updateCodSetting: async (enabled) => {
    const { data } = await apiClient.put('/admin/settings/cod', { enabled });
    return data.enabled === true;
  },

  // Customer Enquiries
  getEnquiries: async (params) => {
    const { data } = await apiClient.get('/admin/enquiries', { params });
    return data;
  },

  getNewEnquiryCount: async () => {
    const { data } = await apiClient.get('/admin/enquiries/new-count');
    return data.count;
  },

  getEnquiry: async (id) => {
    const { data } = await apiClient.get(`/admin/enquiries/${id}`);
    return data.enquiry;
  },

  updateEnquiryStatus: async (id, status) => {
    const { data } = await apiClient.patch(`/admin/enquiries/${id}/status`, { status });
    return data.enquiry;
  },

  // Blog Management
  getBlogPosts: async () => {
    const { data } = await apiClient.get('/admin/blogs');
    return data.posts;
  },

  getBlogPost: async (id) => {
    const { data } = await apiClient.get(`/admin/blogs/${id}`);
    return data.post;
  },

  // Creates a new post when there is no id
  saveBlogPost: async (id, formData) => {
    const { data } = await apiClient({
      method: id ? 'put' : 'post',
      url: id ? `/admin/blogs/${id}` : '/admin/blogs',
      data: formData,
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 60000, // sending an image can take a while on a slow connection
    });
    return data.post;
  },

  updateBlogStatus: async (id, status) => {
    const { data } = await apiClient.patch(`/admin/blogs/${id}/status`, { status });
    return data.post;
  },

  deleteBlogPost: async (id) => {
    const { data } = await apiClient.delete(`/admin/blogs/${id}`);
    return data;
  },

  // Image Upload
  uploadImages: async (formData) => {
    const { data } = await apiClient.post('/products/upload-images', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return data;
  },

  deleteImage: async (filename) => {
    const { data } = await apiClient.delete(`/products/images/${filename}`);
    return data;
  },
};
