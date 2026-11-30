import React, { createContext, useContext, useState, useEffect } from 'react';
import { cartService, productService, wishlistService } from '../services/api';
import { useAuth } from './AuthContext';

const StoreContext = createContext(null);

const buildCartItemKey = (productId, variantLabel = '') => {
  const cleanVar = String(variantLabel || '').trim();
  return cleanVar ? `${String(productId)}::${cleanVar}` : String(productId);
};

const mapBackendCartItems = (items = []) =>
  items.map((it) => {
    const variantLabel = String(it.variant || '').trim();
    return {
      key: buildCartItemKey(it.productId, variantLabel),
      productId: it.productId,
      title: it.name,
      name: it.name,
      price: it.price,
      image: it.image,
      variant: variantLabel,
      variantId: it.variantId || '',
      quantity: it.quantity,
      subtotal: it.subtotal,
    };
  });

export function StoreProvider({ children }) {
  const { isAuthenticated } = useAuth();

  const [cart, setCart] = useState(() => {
    try {
      const saved = localStorage.getItem('leafinlife_cart');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [wishlist, setWishlist] = useState(() => {
    try {
      const saved = localStorage.getItem('leafinlife_wishlist');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [quickViewProduct, setQuickViewProduct] = useState(null);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isLoginOpen, setIsLoginOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isCartNotificationOpen, setIsCartNotificationOpen] = useState(false);
  const [lastAddedItem, setLastAddedItem] = useState(null);
  const [loadingCart, setLoadingCart] = useState(false);

  // Sync cart from backend when user logs in or mounts with authenticated session
  useEffect(() => {
    let isMounted = true;
    const fetchBackendCart = async () => {
      // If user is not authenticated, cart is maintained in localStorage for guest sessions
      if (!isAuthenticated) return;

      try {
        setLoadingCart(true);

        // Fetch current user's authenticated cart from backend API
        const backendCart = await cartService.getCart();
        const serverItems = Array.isArray(backendCart?.items) ? backendCart.items : [];

        // Check if guest/local cart items exist to merge into user account
        let localItems = [];
        try {
          const savedLocalCart = localStorage.getItem('leafinlife_cart');
          localItems = savedLocalCart ? JSON.parse(savedLocalCart) : [];
        } catch {
          localItems = [];
        }

        // If guest items exist, merge any new items into backend cart
        if (Array.isArray(localItems) && localItems.length > 0) {
          const existingServerKeys = new Set(
            serverItems.map((it) => buildCartItemKey(it.productId, it.variant))
          );
          let didUploadGuestItem = false;

          for (const item of localItems) {
            const pId = String(item.productId || '').split('::')[0] || String(item.key || '').split('::')[0];
            const itemKey = buildCartItemKey(pId, item.variant);
            // If item + variant is not already in backend cart, add it
            if (pId && !existingServerKeys.has(itemKey)) {
              try {
                await cartService.addToCart(pId, item.quantity || 1, item.variant || '', item.variantId || '');
                didUploadGuestItem = true;
              } catch (err) {
                console.warn('Failed to merge guest cart item to backend:', err.message);
              }
            }
          }

          // If we merged items, refetch updated cart from server
          if (didUploadGuestItem) {
            const updatedBackendCart = await cartService.getCart();
            if (isMounted && updatedBackendCart && Array.isArray(updatedBackendCart.items)) {
              setCart(mapBackendCartItems(updatedBackendCart.items));
              return;
            }
          }
        }

        // Synchronize server items to state
        if (isMounted) {
          const mappedItems = mapBackendCartItems(serverItems);

          // If backend has items, populate state with user's authenticated cart
          if (mappedItems.length > 0) {
            setCart(mappedItems);
          } else if (Array.isArray(localItems) && localItems.length > 0) {
            // If backend was empty and guest had items that failed individual merge, attempt direct upload
            for (const item of localItems) {
              const pId = String(item.productId || '').split('::')[0];
              try {
                await cartService.addToCart(pId, item.quantity || 1, item.variant || '', item.variantId || '');
              } catch {
                // ignore
              }
            }
            const finalCart = await cartService.getCart();
            if (isMounted && finalCart && Array.isArray(finalCart.items) && finalCart.items.length > 0) {
              setCart(mapBackendCartItems(finalCart.items));
            }
          } else {
            // Both are empty
            setCart([]);
          }
        }
      } catch (err) {
        console.warn('Could not fetch backend cart:', err.message);
      } finally {
        if (isMounted) setLoadingCart(false);
      }
    };

    fetchBackendCart();
    return () => {
      isMounted = false;
    };
  }, [isAuthenticated]);

  const [loadingWishlist, setLoadingWishlist] = useState(false);

  // Sync wishlist from backend when user logs in or mounts with authenticated session
  useEffect(() => {
    let isMounted = true;
    const fetchBackendWishlist = async () => {
      if (!isAuthenticated) return;
      try {
        setLoadingWishlist(true);
        const backendWishlist = await wishlistService.getWishlist();
        const serverItems = Array.isArray(backendWishlist?.items) ? backendWishlist.items : [];

        // Check if local guest wishlist has items to merge
        let localItems = [];
        try {
          const savedLocal = localStorage.getItem('leafinlife_wishlist');
          localItems = savedLocal ? JSON.parse(savedLocal) : [];
        } catch {
          localItems = [];
        }

        if (Array.isArray(localItems) && localItems.length > 0) {
          const existingKeys = new Set(
            serverItems.map((it) => buildCartItemKey(it.productId || it._id || it.id, it.variant))
          );
          let didUpload = false;

          for (const item of localItems) {
            const pId = String(item.productId || item._id || item.id);
            const wKey = buildCartItemKey(pId, item.variant);
            if (pId && !existingKeys.has(wKey)) {
              try {
                await wishlistService.addToWishlist(pId, item, item.variant || '', item.variantId || '');
                didUpload = true;
              } catch (err) {
                console.warn('Failed to merge guest wishlist item:', err.message);
              }
            }
          }

          if (didUpload) {
            const reloaded = await wishlistService.getWishlist();
            if (isMounted && reloaded && Array.isArray(reloaded.items)) {
              setWishlist(reloaded.items);
              return;
            }
          }
        }

        if (isMounted) {
          if (serverItems.length > 0) {
            setWishlist(serverItems);
          } else if (Array.isArray(localItems) && localItems.length > 0) {
            // Upload local items directly
            for (const item of localItems) {
              const pId = String(item.productId || item._id || item.id);
              try {
                await wishlistService.addToWishlist(pId, item, item.variant || '', item.variantId || '');
              } catch {
                // ignore
              }
            }
            const reloaded = await wishlistService.getWishlist();
            if (isMounted && reloaded && Array.isArray(reloaded.items)) {
              setWishlist(reloaded.items);
            }
          } else {
            setWishlist([]);
          }
        }
      } catch (err) {
        console.warn('Could not fetch backend wishlist:', err.message);
      } finally {
        if (isMounted) setLoadingWishlist(false);
      }
    };

    fetchBackendWishlist();
    return () => {
      isMounted = false;
    };
  }, [isAuthenticated]);
  const syncCartPrices = (catalogProducts) => {
    if (!Array.isArray(catalogProducts) || catalogProducts.length === 0) return;
    setCart((prevCart) => {
      if (!Array.isArray(prevCart) || prevCart.length === 0) return prevCart;
      let hasChanges = false;
      const updated = prevCart.map((item) => {
        const prod = catalogProducts.find(
          (p) => String(p._id || p.id) === String(item.productId)
        );
        if (!prod) return item;
        let currentPrice = prod.discountPrice ? prod.discountPrice : prod.price;
        if (item.variant && Array.isArray(prod.variants) && prod.variants.length > 0) {
          const matchedVar = prod.variants.find(
            (v) =>
              String(v.size || '').trim().toLowerCase() === String(item.variant).trim().toLowerCase() ||
              (item.variantId && String(v.id || '').trim() === String(item.variantId).trim())
          );
          if (matchedVar) {
            currentPrice = Number(matchedVar.price);
          }
        }
        if (currentPrice !== undefined && currentPrice !== item.price) {
          hasChanges = true;
          return {
            ...item,
            price: currentPrice,
            subtotal: Math.round(currentPrice * item.quantity * 100) / 100,
          };
        }
        return item;
      });
      return hasChanges ? updated : prevCart;
    });
  };

  // Persist cart to localStorage for guest continuity & offline resiliency
  useEffect(() => {
    try {
      localStorage.setItem('leafinlife_cart', JSON.stringify(cart));
    } catch {
      // ignore
    }
  }, [cart]);

  // Persist wishlist
  useEffect(() => {
    try {
      localStorage.setItem('leafinlife_wishlist', JSON.stringify(wishlist));
    } catch {
      // ignore
    }
  }, [wishlist]);

  // Add to cart
  const addToCart = async (product, variant = null, quantity = 1) => {
    const pId = product._id || product.id;
    const resolvedVariantObj =
      variant && typeof variant === 'object'
        ? variant
        : typeof variant === 'string' && variant.trim()
        ? { size: variant.trim(), price: product.price }
        : Array.isArray(product.variants) && product.variants.length > 0
        ? product.variants.find((v) => v.available !== false) || product.variants[0]
        : null;

    const variantLabel = resolvedVariantObj ? String(resolvedVariantObj.size || '').trim() : '';
    const variantId = resolvedVariantObj ? String(resolvedVariantObj.id || variantLabel) : '';
    const itemPrice = resolvedVariantObj && resolvedVariantObj.price !== undefined
      ? Number(resolvedVariantObj.price)
      : (product.discountPrice ? product.discountPrice : product.price);
    const itemImage =
      (resolvedVariantObj && resolvedVariantObj.image) ||
      (product.images && product.images[0]) ||
      product.primaryImage ||
      product.image ||
      '';

    const itemTitle = product.name || product.title;
    const itemKey = buildCartItemKey(pId, variantLabel);

    // Optimistic local state update
    setCart((prev) => {
      const existingIdx = prev.findIndex(
        (i) =>
          i.key === itemKey ||
          (String(i.productId) === String(pId) &&
            String(i.variant || '').trim().toLowerCase() === variantLabel.toLowerCase())
      );
      if (existingIdx > -1) {
        const updated = [...prev];
        const newQty = updated[existingIdx].quantity + quantity;
        updated[existingIdx] = {
          ...updated[existingIdx],
          key: itemKey,
          price: itemPrice,
          variant: variantLabel,
          variantId,
          quantity: newQty,
          subtotal: Math.round(newQty * itemPrice * 100) / 100,
        };
        return updated;
      }
      return [
        ...prev,
        {
          key: itemKey,
          productId: pId,
          title: itemTitle,
          name: itemTitle,
          slug: product.slug,
          url: `/products/${product.slug || pId}`,
          price: itemPrice,
          image: itemImage,
          variant: variantLabel,
          variantId,
          quantity,
          subtotal: Math.round(quantity * itemPrice * 100) / 100,
        },
      ];
    });

    setLastAddedItem({
      title: itemTitle,
      image: itemImage,
      price: itemPrice,
      variant: variantLabel,
    });
    setIsCartNotificationOpen(true);

    // If authenticated, sync with backend cart API
    if (isAuthenticated) {
      try {
        await cartService.addToCart(pId, quantity, variantLabel, variantId);
      } catch (err) {
        console.error('Failed to sync item with backend cart:', err.message);
      }
    }
  };

  // Update item quantity
  const updateCartItemQuantity = async (key, newQuantity) => {
    const qty = parseInt(newQuantity, 10);

    if (Number.isNaN(qty) || qty <= 0) {
      removeFromCart(key);
      return;
    }

    const targetItem = cart.find(
      (item) => item.key === key || String(item.productId) === String(key)
    );
    const productId = targetItem ? targetItem.productId : String(key).split('::')[0];
    const variantLabel = targetItem
      ? targetItem.variant || ''
      : String(key).includes('::')
      ? String(key).split('::')[1]
      : '';
    const variantId = targetItem?.variantId || '';

    setCart((prev) =>
      prev.map((item) =>
        item.key === key || (!String(key).includes('::') && String(item.productId) === String(key) && !item.variant)
          ? { ...item, quantity: qty, subtotal: Math.round(qty * item.price * 100) / 100 }
          : item
      )
    );

    if (isAuthenticated) {
      try {
        await cartService.updateItemQuantity(productId, qty, variantLabel, variantId);
      } catch (err) {
        console.error('Failed to update quantity on backend:', err.message);
      }
    }
  };

  // Remove from cart
  const removeFromCart = async (key) => {
    const targetItem = cart.find(
      (item) => item.key === key || String(item.productId) === String(key)
    );
    const productId = targetItem ? targetItem.productId : String(key).split('::')[0];
    const variantLabel = targetItem !== undefined
      ? targetItem.variant || ''
      : String(key).includes('::')
      ? String(key).split('::')[1]
      : undefined;

    setCart((prev) =>
      prev.filter(
        (item) =>
          item.key !== key &&
          !(variantLabel === undefined && String(item.productId) === String(key))
      )
    );

    if (isAuthenticated) {
      try {
        await cartService.removeItem(productId, variantLabel);
      } catch (err) {
        console.error('Failed to remove item from backend cart:', err.message);
      }
    }
  };

  // Clear cart
  const clearCart = async () => {
    setCart([]);
    if (isAuthenticated) {
      try {
        await cartService.clearCart();
      } catch (err) {
        console.error('Failed to clear backend cart:', err.message);
      }
    }
  };

  // Wishlist methods
  const toggleWishlist = async (product, selectedVar = null) => {
    const pId = String(product._id || product.id || product.productId);
    const resolvedVar =
      selectedVar && typeof selectedVar === 'object'
        ? selectedVar
        : typeof selectedVar === 'string' && selectedVar.trim()
        ? { size: selectedVar.trim(), price: product.price }
        : product.variant
        ? { size: product.variant, id: product.variantId, price: product.price, comparePrice: product.comparePrice }
        : Array.isArray(product.variants) && product.variants.length > 0
        ? product.variants.find((v) => v.available !== false) || product.variants[0]
        : null;

    const variantLabel = resolvedVar ? String(resolvedVar.size || '').trim() : '';
    const variantId = resolvedVar ? String(resolvedVar.id || variantLabel) : '';
    const itemKey = buildCartItemKey(pId, variantLabel);

    const currentlyInWishlist = wishlist.some((p) => {
      const sameProd = String(p._id || p.id || p.productId) === pId;
      if (!sameProd) return false;
      return String(p.variant || '').trim().toLowerCase() === variantLabel.toLowerCase();
    });

    const itemPrice = resolvedVar && resolvedVar.price !== undefined
      ? Number(resolvedVar.price)
      : (product.discountPrice || product.price);
    const itemCompare = resolvedVar && resolvedVar.comparePrice !== undefined
      ? resolvedVar.comparePrice
      : product.comparePrice;
    const itemImage =
      (resolvedVar && resolvedVar.image) ||
      product.primaryImage ||
      (product.images && product.images[0]) ||
      product.image ||
      '';
    const itemInStock = resolvedVar
      ? (resolvedVar.stock !== undefined ? Number(resolvedVar.stock) > 0 : resolvedVar.available !== false)
      : (product.stock !== undefined ? Number(product.stock) > 0 : true);

    const wishlistEntry = {
      key: itemKey,
      _id: pId,
      id: pId,
      productId: pId,
      title: product.name || product.title,
      name: product.name || product.title,
      slug: product.slug,
      image: itemImage,
      primaryImage: itemImage,
      price: itemPrice,
      comparePrice: itemCompare,
      variant: variantLabel,
      variantId,
      variants: product.variants || [],
      inStock: itemInStock,
      addedAt: new Date().toISOString(),
    };

    // Optimistic local update
    if (currentlyInWishlist) {
      setWishlist((prev) =>
        prev.filter(
          (p) =>
            !(
              String(p._id || p.id || p.productId) === pId &&
              String(p.variant || '').trim().toLowerCase() === variantLabel.toLowerCase()
            )
        )
      );
    } else {
      setWishlist((prev) => [...prev, wishlistEntry]);
    }

    // Persist to backend if authenticated
    if (isAuthenticated) {
      try {
        if (currentlyInWishlist) {
          await wishlistService.removeFromWishlist(pId, variantLabel);
        } else {
          await wishlistService.addToWishlist(pId, wishlistEntry, variantLabel, variantId);
        }
      } catch (err) {
        console.error('Failed to sync wishlist with backend:', err.message);
      }
    }
  };

  const isInWishlist = (productId, variantLabel = undefined) =>
    wishlist.some((p) => {
      const sameProd = String(p._id || p.id || p.productId) === String(productId);
      if (!sameProd) return false;
      if (variantLabel === undefined || variantLabel === null) return true;
      return String(p.variant || '').trim().toLowerCase() === String(variantLabel || '').trim().toLowerCase();
    });

  const cartCount = cart.reduce((acc, item) => acc + item.quantity, 0);
  const cartSubtotal = Math.round(
    cart.reduce((acc, item) => acc + (Number(item.price) || 0) * (Number(item.quantity) || 1), 0) * 100
  ) / 100;
  const wishlistCount = wishlist.length;

  return (
    <StoreContext.Provider
      value={{
        cart,
        cartCount,
        cartSubtotal,
        loadingCart,
        addToCart,
        updateCartItemQuantity,
        removeFromCart,
        clearCart,
        syncCartPrices,
        wishlist,
        wishlistCount,
        loadingWishlist,
        toggleWishlist,
        isInWishlist,
        quickViewProduct,
        setQuickViewProduct,
        isSearchOpen,
        setIsSearchOpen,
        isLoginOpen,
        setIsLoginOpen,
        isMobileMenuOpen,
        setIsMobileMenuOpen,
        isCartNotificationOpen,
        setIsCartNotificationOpen,
        lastAddedItem,
      }}
    >
      {children}
    </StoreContext.Provider>
  );
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) {
    throw new Error('useStore must be used within a StoreProvider');
  }
  return ctx;
}
