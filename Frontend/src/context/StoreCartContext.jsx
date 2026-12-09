import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "./useAuth";

const StoreCartContext = createContext(null);
const EMPTY_CART = [];

export function StoreCartProvider({ children }) {
  const { user } = useAuth();
  const userId = user?.id || user?._id || "guest";
  const storageKey = `earning-platform-cart:${userId}`;
  const [cartState, setCartState] = useState({ storageKey, items: [] });
  const cartRef = useRef(cartState);
  const items = cartState.storageKey === storageKey ? cartState.items : EMPTY_CART;

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || "[]");
      const savedItems = Array.isArray(saved) ? saved : [];
      const validItems = savedItems
        .filter((item) =>
          typeof item?.productId === "string" &&
          Number.isSafeInteger(item.quantity) &&
          item.quantity > 0,
        );
      setCartState({ storageKey, items: validItems });
      cartRef.current = { storageKey, items: validItems };
      if (validItems.length !== savedItems.length) {
        localStorage.setItem(storageKey, JSON.stringify(validItems));
      }
    } catch {
      localStorage.removeItem(storageKey);
      setCartState({ storageKey, items: [] });
      cartRef.current = { storageKey, items: [] };
    }
  }, [storageKey]);

  const updateCart = useCallback((updater) => {
    const currentItems = cartRef.current.storageKey === storageKey ? cartRef.current.items : [];
    const next = typeof updater === "function" ? updater(currentItems) : updater;
    const nextState = { storageKey, items: next };
    localStorage.setItem(storageKey, JSON.stringify(next));
    cartRef.current = nextState;
    setCartState(nextState);
  }, [storageKey]);

  const addItem = useCallback((productId, quantity = 1) => {
    updateCart((current) => {
      const existing = current.find((item) => item.productId === productId);
      return existing
        ? current.map((item) => item.productId === productId
          ? { ...item, quantity: item.quantity + quantity }
          : item)
        : [...current, { productId, quantity }];
    });
  }, [updateCart]);

  const setQuantity = useCallback((productId, quantity) => {
    updateCart((current) => quantity <= 0
      ? current.filter((item) => item.productId !== productId)
      : current.map((item) => item.productId === productId ? { ...item, quantity } : item));
  }, [updateCart]);

  const removeItem = useCallback((productId) => {
    updateCart((current) => current.filter((item) => item.productId !== productId));
  }, [updateCart]);

  const clearCart = useCallback(() => updateCart([]), [updateCart]);
  const count = items.reduce((total, item) => total + Number(item.quantity || 0), 0);

  const value = useMemo(() => ({
    items, count, addItem, setQuantity, removeItem, clearCart,
  }), [items, count, addItem, setQuantity, removeItem, clearCart]);

  return <StoreCartContext.Provider value={value}>{children}</StoreCartContext.Provider>;
}

export function useStoreCart() {
  const context = useContext(StoreCartContext);
  if (!context) throw new Error("useStoreCart must be used within StoreCartProvider.");
  return context;
}
