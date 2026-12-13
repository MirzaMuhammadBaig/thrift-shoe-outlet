import { create } from 'zustand'
import { persist } from 'zustand/middleware'

// The bag lives in localStorage. Prices here are for display only: the server re-prices at checkout.
export const useCart = create(
  persist(
    (set, get) => ({
      items: [],
      // A promo code the server has accepted for this bag: { code, discount }
      promo: null,
      setPromo: (promo) => set({ promo }),
      add: (product, size, qty = 1) => {
        const key = `${product.id}:${size}`
        const items = [...get().items]
        const hit = items.find((i) => i.key === key)
        if (hit) hit.qty = Math.min(10, hit.qty + qty)
        else items.push({ key, productId: product.id, slug: product.slug, name: product.name, finish: product.finish, image: product.image, price: product.price, size, qty })
        set({ items })
      },
      setQty: (key, qty) => set({ items: get().items.map((i) => (i.key === key ? { ...i, qty: Math.max(1, Math.min(10, qty)) } : i)) }),
      remove: (key) => set({ items: get().items.filter((i) => i.key !== key) }),
      clear: () => set({ items: [], promo: null }),
    }),
    { name: 'veloce-bag' },
  ),
)

// Shoes saved for later, also kept in localStorage.
export const useSaved = create(
  persist(
    (set, get) => ({
      items: [],
      toggle: (p) => {
        const items = get().items
        set({ items: items.some((i) => i.id === p.id) ? items.filter((i) => i.id !== p.id) : [...items, { id: p.id, slug: p.slug, name: p.name, finish: p.finish, image: p.image, price: p.price }] })
      },
    }),
    { name: 'veloce-saved' },
  ),
)

export const cartCount = (s) => s.items.reduce((n, i) => n + i.qty, 0)
export const cartSubtotal = (s) => s.items.reduce((n, i) => n + i.qty * i.price, 0)
