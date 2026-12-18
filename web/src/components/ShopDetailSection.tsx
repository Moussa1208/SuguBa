import { useMemo, useState } from 'react';
import type { Product, Page, Shop, View, Variant } from '../types/marketplace';
import { money } from '../utils/marketplace';
import { marketImages } from '../constants/marketplace';
import { Pagination } from './shared';

type Props = {
  view: View;
  shop: Shop | null;
  products: Page<Product> | null;
  loading: boolean;
  error: string;
  followed: Set<string>;
  categoryId: string;
  search: string;
  onHome: () => void;
  onShops: () => void;
  onFollow: (shopId: string) => void;
  onContact: (shopId: string) => void;
  onCategoryChange: (id: string) => void;
  onSearchChange: (value: string) => void;
  onPageChange: (page: number) => void;
  onOpenProduct: (product: Product) => void;
  onAddToCart: (product: Product, variant: Variant) => void;
};

const productPrice = (product: Product) => {
  const prices = product.variants.map((variant) => Number(variant.price)).filter(Number.isFinite);
  return prices.length ? Math.min(...prices) : 0;
};

export default function ShopDetailSection({
  view, shop, products, loading, error, followed, categoryId, search,
  onHome, onShops, onFollow, onContact, onCategoryChange, onSearchChange,
  onPageChange, onOpenProduct, onAddToCart,
}: Props) {
  const [minimumPrice, setMinimumPrice] = useState('');
  const [maximumPrice, setMaximumPrice] = useState('');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [minimumRating, setMinimumRating] = useState(0);
  const [sortOrder, setSortOrder] = useState('popular');

  const visibleProducts = useMemo(() => {
    if (!products) return [];
    const filtered = products.items.filter((product) => {
      const price = productPrice(product);
      const available = product.variants.some((variant) => variant.stockQty > 0);
      const rating = product.ratingAverage ?? 0;
      const aboveMinimum = minimumPrice === '' || price >= Number(minimumPrice);
      const belowMaximum = maximumPrice === '' || price <= Number(maximumPrice);
      return aboveMinimum && belowMaximum && (!inStockOnly || available) && rating >= minimumRating;
    });
    return [...filtered].sort((a, b) => {
      if (sortOrder === 'price-asc') return productPrice(a) - productPrice(b);
      if (sortOrder === 'price-desc') return productPrice(b) - productPrice(a);
      if (sortOrder === 'rating') return (b.ratingAverage ?? 0) - (a.ratingAverage ?? 0);
      return b.ratingCount - a.ratingCount;
    });
  }, [products, minimumPrice, maximumPrice, inStockOnly, minimumRating, sortOrder]);

  if (view !== 'shop') return null;

  return (
    <main className="shop-detail-page">
      <div className="breadcrumb"><button type="button" onClick={onHome}>Accueil</button><span>›</span><button type="button" onClick={onShops}>Boutiques</button><span>›</span><strong>{shop?.name || 'Boutique'}</strong></div>
      {loading && <p>Chargement de la boutique…</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {!loading && !error && shop && products && (
        <>
          <section className="shop-cover" aria-label={`Présentation de ${shop.name}`}>
            <div className="shop-cover-image" style={shop.bannerUrl ? { backgroundImage: `linear-gradient(90deg,rgba(15,35,27,.58),rgba(15,35,27,.08)),url("${shop.bannerUrl}")` } : undefined} />
            <div className="shop-profile-card">
              <img className="shop-cover-logo" src={shop.logoUrl || marketImages.textile} alt={`Logo ${shop.name}`} />
              <div className="shop-profile-info">
                <h1>{shop.name} {shop.isVerified && <span className="shop-verified">● Boutique vérifiée</span>}</h1>
                <div className="shop-profile-tags"><span>{shop.region}</span><span>{shop.neighborhood}</span><span>{shop.openingHours || 'Horaires à confirmer'}</span></div>
                <p>{shop.description || 'Découvrez les produits proposés par cette boutique locale.'}</p>
              </div>
              <div className="shop-banner-actions">
                <button type="button" className="shop-follow-button" onClick={() => onFollow(shop.id)}>{followed.has(shop.id) ? '✓ Boutique suivie' : '+ Suivre la boutique'}</button>
                <button type="button" className="shop-contact-button" onClick={() => onContact(shop.id)}>Discuter avec le vendeur</button>
              </div>
              <div className="shop-stats">
                <span><b>{shop._count?.products ?? products.total}</b> Produits</span>
                <span><b>{shop._count?.followers ?? 0}</b> Abonnés</span>
                <span><b>{shop.shop_categories?.length ?? 0}</b> Catégories</span>
                <span><b>{shop.isVerified ? 'Vérifiée' : 'Active'}</b> Boutique</span>
              </div>
            </div>
          </section>
          <div className="shop-content-grid">
            <aside className="shop-filters" aria-label="Filtres des produits">
              <div className="shop-filter-heading"><h3>Catégories de la boutique</h3><button type="button" onClick={() => onCategoryChange('')}>Réinitialiser</button></div>
              <label><input type="radio" name="shop-category" checked={!categoryId} onChange={() => onCategoryChange('')} /> <span className="shop-filter-name">Tout</span><small>{shop._count?.products ?? products.total}</small></label>
              {(shop.shop_categories?.length ? shop.shop_categories.map((category) => ({ id: category.id, name: category.name, count: category._count.products })) : Array.from(new Map(products.items.flatMap((product) => product.category ? [[product.category.id, { id: product.category.id, name: product.category.name, count: products.items.filter((item) => item.category?.id === product.category?.id).length }]] : [])).values())).map((category) => <label key={category.id}><input type="radio" name="shop-category" checked={categoryId === category.id} onChange={() => onCategoryChange(category.id)} /><span className="shop-filter-name">{category.name}</span><small>{category.count}</small></label>)}
              <hr />
              <h3>Filtres</h3>
              <div className="shop-price-fields">
                <label>Prix minimum (FCFA)<input type="number" min="0" step="1" inputMode="numeric" placeholder="Min" value={minimumPrice} onChange={(event) => setMinimumPrice(event.target.value)} /></label>
                <label>Prix maximum (FCFA)<input type="number" min="0" step="1" inputMode="numeric" placeholder="Max" value={maximumPrice} onChange={(event) => setMaximumPrice(event.target.value)} /></label>
                {(minimumPrice !== '' || maximumPrice !== '') && <button type="button" className="shop-clear-rating" onClick={() => { setMinimumPrice(''); setMaximumPrice(''); }}>Effacer le prix</button>}
              </div>
              <hr />
              <h3>Disponibilité</h3>
              <label className="shop-filter-option"><input type="checkbox" checked={inStockOnly} onChange={(event) => setInStockOnly(event.target.checked)} /><span className="shop-filter-name">En stock</span></label>
              <hr />
              <h3>Évaluation</h3>
              {[4, 3, 2].map((rating) => <label className="shop-filter-option" key={rating}><input type="radio" name="shop-rating" checked={minimumRating === rating} onChange={() => setMinimumRating(rating)} /><span className="shop-filter-name shop-rating-stars">{'★'.repeat(rating)}{'☆'.repeat(5-rating)} <small>& et plus</small></span></label>)}
              {minimumRating > 0 && <button className="shop-clear-rating" type="button" onClick={() => setMinimumRating(0)}>Effacer l’évaluation</button>}
              <div className="shop-filter-note"><strong>Un achat en toute confiance</strong><p>Consultez les informations du vendeur et la disponibilité avant de commander.</p></div>
            </aside>
            <section className="shop-products-panel">
              <div className="shop-products-head">
                <h2>Tous les produits <span>({visibleProducts.length} sur {products.total})</span></h2>
                <div className="shop-products-tools">
                  <label className="shop-sort-label">Trier par
                    <select value={sortOrder} onChange={(event) => setSortOrder(event.target.value)}>
                      <option value="popular">Les plus populaires</option>
                      <option value="price-asc">Prix croissant</option>
                      <option value="price-desc">Prix décroissant</option>
                      <option value="rating">Meilleures évaluations</option>
                    </select>
                  </label>
                  <label className="shop-product-search"><span aria-hidden="true">⌕</span><input aria-label="Rechercher un produit dans la boutique" placeholder="Rechercher un article…" value={search} onChange={(event) => onSearchChange(event.target.value)} /></label>
                </div>
              </div>
              {visibleProducts.length === 0 && <p className="shop-empty-products">Aucun produit ne correspond à ces filtres.</p>}
              <div className="shop-catalog-grid">
                {visibleProducts.map((product, index) => (
                  <article className="shop-product-card" key={product.id}>
                    <button type="button" className="shop-product-image" onClick={() => onOpenProduct(product)}>
                      <img src={product.images[0]?.url || marketImages.textile} alt={product.name} />
                      {index < 2 && <span className="product-badge">{index === 0 ? 'Nouveau' : 'Populaire'}</span>}
                    </button>
                    <h4>{product.name}</h4>
                    <p className="shop-product-rating"><span aria-label={`Note ${product.ratingAverage ?? 0} sur 5`}>★ {product.ratingAverage?.toFixed(1) ?? '—'}</span> <small>({product.ratingCount})</small></p>
                    <strong>{product.variants[0] ? money(product.variants[0].price) : 'Indisponible'}</strong>
                    <button type="button" className="add-small" onClick={() => product.variants[0] && onAddToCart(product, product.variants[0])} disabled={!product.variants[0] || !product.variants.some((variant) => variant.stockQty > 0)}>Ajouter</button>
                  </article>
                ))}
              </div>
              <Pagination page={products.page} total={products.total} pageSize={products.pageSize} onChange={onPageChange} />
            </section>
          </div>
        </>
      )}
    </main>
  );
}
