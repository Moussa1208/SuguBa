import { useEffect, useState } from 'react';
import { request } from '../services/api/client';
import type { Page, Product, Shop, View } from '../types/marketplace';

export function useShopData(view: View, selectedShopId: string) {
  const [shops, setShops] = useState<Page<Shop> | null>(null);
  const [shopDetail, setShopDetail] = useState<Shop | null>(null);
  const [shopProducts, setShopProducts] = useState<Page<Product> | null>(null);
  const [shopProductsPage, setShopProductsPage] = useState(1);
  const [shopProductSearch, setShopProductSearch] = useState('');
  const [shopCategoryId, setShopCategoryId] = useState('');
  const [shopMinPrice, setShopMinPrice] = useState(0);
  const [shopMaxPrice, setShopMaxPrice] = useState<number | ''>('');
  const [shopInStock, setShopInStock] = useState(false);
  const [shopMinRating, setShopMinRating] = useState<number | ''>('');
  const [shopSort, setShopSort] = useState('recommended');
  const [shopDetailLoading, setShopDetailLoading] = useState(false);
  const [shopProductsLoading, setShopProductsLoading] = useState(false);
  const [shopProductsError, setShopProductsError] = useState('');
  const [shopDetailError, setShopDetailError] = useState('');
  const [shopPage, setShopPage] = useState(1);
  const [shopsRefresh, setShopsRefresh] = useState(0);
  const [shopsError, setShopsError] = useState('');
  const [shopsLoading, setShopsLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    setShopsLoading(true);
    setShopsError('');
    request<Page<Shop>>(`/catalog/shops?page=${shopPage}&pageSize=20`, { signal: controller.signal })
      .then(setShops)
      .catch((err: unknown) => {
        if (!controller.signal.aborted) setShopsError(err instanceof Error ? err.message : 'Boutiques indisponibles.');
      })
      .finally(() => { if (!controller.signal.aborted) setShopsLoading(false); });
    return () => controller.abort();
  }, [shopPage, shopsRefresh]);

  useEffect(() => {
    if (view !== 'shop' || !selectedShopId) return;
    const controller = new AbortController();
    setShopDetail(null);
    setShopDetailLoading(true);
    setShopDetailError('');
    request<Shop>(`/catalog/shops/${selectedShopId}`, { signal: controller.signal })
      .then(setShopDetail)
      .catch((err: unknown) => {
        if (!controller.signal.aborted) setShopDetailError(err instanceof Error ? err.message : 'Boutique indisponible.');
      })
      .finally(() => { if (!controller.signal.aborted) setShopDetailLoading(false); });
    return () => controller.abort();
  }, [view, selectedShopId]);

  useEffect(() => {
    if (view !== 'shop' || !selectedShopId) return;
    const controller = new AbortController();
    setShopProductsLoading(true);
    setShopProductsError('');
    const query = `/catalog/products?shopId=${encodeURIComponent(selectedShopId)}&page=${shopProductsPage}&pageSize=20&sort=${shopSort}${shopCategoryId ? `&shopCategoryId=${encodeURIComponent(shopCategoryId)}` : ''}${shopProductSearch.trim() ? `&q=${encodeURIComponent(shopProductSearch.trim())}` : ''}${shopMinPrice > 0 ? `&minPrice=${shopMinPrice}` : ''}${shopMaxPrice !== '' ? `&maxPrice=${shopMaxPrice}` : ''}${shopInStock ? '&inStockOnly=true' : ''}${shopMinRating !== '' ? `&minRating=${shopMinRating}` : ''}`;
    request<Page<Product>>(query, { signal: controller.signal })
      .then(setShopProducts)
      .catch((err: unknown) => {
        if (!controller.signal.aborted) setShopProductsError(err instanceof Error ? err.message : 'Produits indisponibles.');
      })
      .finally(() => { if (!controller.signal.aborted) setShopProductsLoading(false); });
    return () => controller.abort();
  }, [view, selectedShopId, shopProductsPage, shopCategoryId, shopProductSearch, shopMinPrice, shopMaxPrice, shopInStock, shopMinRating, shopSort]);

  return {
    shops, shopDetail, shopProducts, shopProductsPage, setShopProductsPage,
    shopProductSearch, setShopProductSearch, shopCategoryId, setShopCategoryId,
    shopMinPrice, setShopMinPrice, shopMaxPrice, setShopMaxPrice,
    shopInStock, setShopInStock, shopMinRating, setShopMinRating, shopSort, setShopSort,
    shopDetailLoading, shopDetailError, shopProductsLoading, shopProductsError, shopPage, setShopPage,
    shopsRefresh, setShopsRefresh, shopsError, shopsLoading,
  };
}
