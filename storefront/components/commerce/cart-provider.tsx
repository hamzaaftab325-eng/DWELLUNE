"use client";

import { useMemo, useSyncExternalStore } from "react";
import { isCartSku, MAX_CART_ITEMS, MAX_CART_QUANTITY, type CartItem } from "@/lib/checkout-contract";

const storageKey = "dwellune-cart-v1";
const empty = "[]";
const subscriptions = new Set<() => void>();
let fallback: string | undefined;

function currentCart() {
  if (fallback !== undefined) return fallback;
  try {
    return window.localStorage.getItem(storageKey) ?? empty;
  } catch {
    return empty;
  }
}

function parseCart(value: string | null): CartItem[] {
  if (!value || value.length > 6000) return [];
  try {
    const decoded: unknown = JSON.parse(value);
    if (!Array.isArray(decoded)) return [];
    const items = new Map<string, number>();
    for (const entry of decoded.slice(0, MAX_CART_ITEMS)) {
      if (entry && isCartSku(entry.sku) && Number.isInteger(entry.quantity)
        && entry.quantity >= 1 && entry.quantity <= MAX_CART_QUANTITY) {
        items.set(entry.sku, entry.quantity);
      }
    }
    return Array.from(items, ([sku, quantity]) => ({ sku, quantity }));
  } catch {
    return [];
  }
}

function subscribe(callback: () => void) {
  subscriptions.add(callback);
  function onStorage(event: StorageEvent) {
    if (event.key === storageKey || event.key === null) callback();
  }
  window.addEventListener("storage", onStorage);
  return () => {
    subscriptions.delete(callback);
    window.removeEventListener("storage", onStorage);
  };
}

function update(items: CartItem[]) {
  const value = JSON.stringify(items);
  try {
    window.localStorage.setItem(storageKey, value);
    fallback = undefined;
  } catch {
    fallback = value;
  }
  for (const notify of subscriptions) notify();
}

export function getCartCount() {
  return parseCart(currentCart()).reduce((count, item) => count + item.quantity, 0);
}

function addItem(sku: string) {
  if (!isCartSku(sku)) return false;
  const items = parseCart(currentCart());
  const existing = items.find((item) => item.sku === sku);
  if (existing ? existing.quantity >= MAX_CART_QUANTITY : items.length >= MAX_CART_ITEMS) return false;
  if (existing) existing.quantity += 1;
  else items.push({ sku, quantity: 1 });
  update(items);
  return true;
}

function setQuantity(sku: string, quantity: number) {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_CART_QUANTITY) return;
  update(parseCart(currentCart()).map((item) => item.sku === sku ? { sku, quantity } : item));
}

function removeItem(sku: string) {
  update(parseCart(currentCart()).filter((item) => item.sku !== sku));
}

function removeOrderedItems(ordered: CartItem[]) {
  const quantities = new Map(ordered.map(({ sku, quantity }) => [sku, quantity]));
  update(parseCart(currentCart()).flatMap(({ sku, quantity }) => {
    const remaining = quantity - (quantities.get(sku) ?? 0);
    return remaining > 0 ? [{ sku, quantity: remaining }] : [];
  }));
}

export function useCart() {
  const value = useSyncExternalStore(subscribe, currentCart, () => null);
  const items = useMemo(() => parseCart(value), [value]);
  return {
    ready: value !== null,
    items,
    count: items.reduce((count, { quantity }) => count + quantity, 0),
    addItem,
    setQuantity,
    removeItem,
    removeOrderedItems,
  };
}
