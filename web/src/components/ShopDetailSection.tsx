import { useState } from 'react';
import './ShopDetailSection.css';
import type { Product, Page, Shop, View, Variant } from '../types/marketplace';
import { money } from '../utils/marketplace';
import { marketImages } from '../constants/marketplace';
import { Pagination } from './shared';

type Props = {
  view: View;
  shop: Shop | null;
  products: Page<Product> | null;
  loading: boolean;
  productsLoading: boolean;
  productsError: string;
  error: string;
  followed: Set<string>;
  categoryId: string;
  search: string;
  minPrice: number;
  maxPrice: number | '';
  inStockOnly: boolean;
  minRating: number | '';
  sort: string;
  onHome: () => void;
  onShops: () => void;
  onFollow: (shopId: string) => void;
  onContact: (shopId: string) => void;
  onCategoryChange: (id: string) => void;
  onSearchChange: (value: string) => void;
  onMinPriceChange: (value: number) => void;
  onMaxPriceChange: (value: number | '') => void;
  onInStockChange: (value: boolean) => void;
  onMinRatingChange: (value: number | '') => void;
  onSortChange: (value: string) => void;
  onPageChange: (page: number) => void;
  onOpenProduct: (product: Product) => void;
  onAddToCart: (product: Product, variant: Variant) => void;
};

type ShopTab = 'all' | 'new' | 'promotions' | 'best' | 'reviews' | 'about';

export default function ShopDetailSection({
  view, shop, products, loading, productsLoading, productsError, error, followed, categoryId, search,
  minPrice, maxPrice, inStockOnly, minRating, sort,
  onHome, onShops, onFollow, onContact, onCategoryChange, onSearchChange,
  onMinPriceChange, onMaxPriceChange, onInStockChange, onMinRatingChange,
  onSortChange, onPageChange, onOpenProduct, onAddToCart,
}: Props) {
  const [tab, setTab] = useState<ShopTab>('all');
  if (view !== 'shop') return null;

  const changeTab = (next: ShopTab) => {
    setTab(next);
    if (next === 'new') onSortChange('newest');
    else if (next === 'best') onSortChange('best_selling');
    else if (next === 'promotions') onSortChange('promotions');
    else if (next === 'all') onSortChange('recommended');
  };
  const rating = shop?.ratingAverage;
  const reviews = shop?.reviews ?? [];
  const promotions = shop?.promotions ?? [];
  const tabs: Array<{ id: ShopTab; label: string; count?: number }> = [
    { id: 'all', label: 'Tous les produits', count: shop?._count?.products },
    { id: 'new', label: 'Nouveautés' },
    { id: 'promotions', label: 'Promotions', count: promotions.length },
    { id: 'best', label: 'Meilleures ventes' },
    { id: 'reviews', label: 'Avis clients', count: shop?.ratingCount },
    { id: 'about', label: 'À propos & Contact' },
  ];

  return (
    <main className="shop-detail-page">
      <div className="breadcrumb">
        <button type="button" onClick={onHome}>Accueil</button><span>›</span>
        <button type="button" onClick={onShops}>Boutiques</button><span>›</span>
        <strong>{shop?.name || 'Boutique'}</strong>
      </div>
      {loading && !shop && <p>Chargement de la boutique…</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {shop && !error && (
        <>
          <section className="shop-cover-banner" style={shop.bannerUrl ? { backgroundImage: `linear-gradient(90deg,rgba(255,255,255,.94),rgba(255,255,255,.78)),url("${shop.bannerUrl}")`, backgroundSize: 'cover', backgroundPosition: 'center' } : undefined}>
            <img className="shop-cover-logo" src={shop.logoUrl || marketImages.textile} alt={`Logo ${shop.name}`} />
            <div>
              <h1>{shop.name} <span>{shop.isVerified ? '●' : ''}</span></h1>
              <p>{shop.description || 'Boutique locale SuguBa'} · {shop.neighborhood} · {shop.region}</p>
              <p>{shop.isVerified ? '✓ Vendeur vérifié SuguBa' : 'Boutique locale'} · {shop.openingHours || 'Horaires à confirmer'}</p>
              <p><b>★ {rating !== null && rating !== undefined ? rating.toFixed(1) : '—'}</b> ({shop.ratingCount ?? 0} avis) · Livraison {Number(shop.deliveryFee ?? 0) > 0 ? money(shop.deliveryFee ?? 0) : 'à confirmer'}</p>
            </div>
            <div className="shop-banner-actions">
              <button type="button" onClick={() => onFollow(shop.id)}>{followed.has(shop.id) ? '✓ Boutique suivie' : '+ Suivre la boutique'}</button>
              <button type="button" className="outline" onClick={() => onContact(shop.id)}>Discuter avec le vendeur</button>
            </div>
          </section>
          <div className="shop-stats">
            <span><b>{shop._count?.products ?? products?.total ?? 0}</b> Produits</span>
            <span><b>{rating !== null && rating !== undefined ? `${rating.toFixed(1)}/5` : '—'}</b> Évaluation</span>
            <span><b>{shop._count?.followers ?? 0}</b> Abonnés</span>
            <span><b>{shop.shop_categories?.length ?? 0}</b> Catégories</span>
            <span><b>{Number(shop.deliveryFee ?? 0) > 0 ? money(shop.deliveryFee ?? 0) : 'À confirmer'}</b> Livraison</span>
          </div>
          <nav className="shop-products-head" aria-label="Navigation de la boutique" style={{ justifyContent: 'flex-start', flexWrap: 'wrap', borderBottom: '1px solid #e4e9e4', paddingBottom: 10 }}>
            {tabs.map((item) => <button key={item.id} type="button" onClick={() => changeTab(item.id)} aria-pressed={tab === item.id} style={tab === item.id ? { borderColor: '#246a52', color: '#246a52', fontWeight: 700 } : undefined}>{item.label}{item.count !== undefined ? ` (${item.count})` : ''}</button>)}
          </nav>

          {tab === 'reviews' ? (
            <section className="product-information">
              <h3>Avis clients</h3>
              <p><strong>★ {rating !== null && rating !== undefined ? rating.toFixed(1) : 'Aucune note'}/5</strong> · {shop.ratingCount ?? 0} avis sur les produits de cette boutique.</p>
              {reviews.length === 0 && <p>Aucun avis client publié pour le moment.</p>}
              {reviews.map((review) => <article key={review.id} style={{ padding: '12px 0', borderTop: '1px solid #edf0ec' }}>
                <strong>{review.user?.name || 'Client SuguBa'} · ★ {review.rating}/5</strong>
                <p>{review.comment || 'Avis sans commentaire.'}</p>
                <small>{review.product?.name || 'Produit de la boutique'} · {new Date(review.updatedAt).toLocaleDateString('fr-FR')}</small>
              </article>)}
            </section>
          ) : tab === 'about' ? (
            <section className="product-information">
              <h3>À propos de {shop.name}</h3>
              <p>{shop.description || 'Cette boutique propose ses produits sur SuguBa.'}</p>
              <div className="spec-grid">
                <span>Localisation<strong>{shop.neighborhood}, {shop.region}</strong></span>
                <span>Horaires<strong>{shop.openingHours || 'À confirmer'}</strong></span>
                <span>Téléphone<strong>{shop.shopPhone || 'Non renseigné'}</strong></span>
                <span>WhatsApp<strong>{shop.whatsappPhone || 'Non renseigné'}</strong></span>
                <span>Livraison<strong>{Number(shop.deliveryFee ?? 0) > 0 ? money(shop.deliveryFee ?? 0) : 'À confirmer'}</strong></span>
              </div>
              <h4>Politique de retour</h4><p>{shop.returnPolicy || 'Veuillez contacter le vendeur pour connaître les conditions de retour.'}</p>
              <button type="button" onClick={() => onContact(shop.id)}>Contacter la boutique</button>
            </section>
          ) : (
            <div className="shop-content-grid">
              <aside className="shop-filters">
                <h3>Catégories de la boutique</h3>
                <label><input type="radio" name="shop-category" checked={!categoryId} onChange={() => onCategoryChange('')} />Tout<span>{shop._count?.products ?? products?.total ?? 0}</span></label>
                {shop.shop_categories?.map((category) => <label key={category.id}><input type="radio" name="shop-category" checked={categoryId === category.id} onChange={() => onCategoryChange(category.id)} />{category.name}<span>{category._count.products}</span></label>)}
                <hr />
                <h3>Filtres</h3>
                <p>Prix (FCFA)</p>
                <label className="price-input-label">Minimum<input type="number" min="0" value={minPrice || ''} onChange={(event) => onMinPriceChange(Math.max(0, Number(event.target.value) || 0))} /></label>
                <label className="price-input-label">Maximum<input type="number" min={minPrice} value={maxPrice} placeholder="Sans limite" onChange={(event) => onMaxPriceChange(event.target.value === '' ? '' : Math.max(minPrice, Number(event.target.value) || 0))} /></label>
                <hr />
                <h3>Disponibilité</h3>
                <label><input type="checkbox" checked={inStockOnly} onChange={(event) => onInStockChange(event.target.checked)} />En stock</label>
                <hr />
                <h3>Évaluation</h3>
                {[4, 3, 2, 1].map((value) => <label key={value}><input type="radio" name="shop-rating" checked={minRating === value} onChange={() => onMinRatingChange(value)} /><span className="filter-rating">{'★'.repeat(value)}{'☆'.repeat(5-value)} & plus</span></label>)}
                <label><input type="radio" name="shop-rating" checked={minRating === ''} onChange={() => onMinRatingChange('')} />Toutes les notes</label>
                <hr />
                <h3>Informations boutique</h3>
                <p>{shop.openingHours || 'Horaires à confirmer avec la boutique.'}</p>
                <p>{shop.returnPolicy || 'Politique de retour à confirmer avec le vendeur.'}</p>
              </aside>
              <section className="shop-products-panel" aria-busy={productsLoading}>
                {productsLoading && <p className="shop-products-status" role="status">Mise à jour des produits…</p>}
                {productsError && <p className="error" role="alert">{productsError}</p>}
                {!products && productsLoading && <p>Chargement des produits…</p>}
                {!products && !productsLoading && <p>Aucun produit disponible.</p>}
                {products && <>
                {tab === 'promotions' && promotions.length > 0 && <div className="selection-banner">{promotions.map((promotion) => <span key={promotion.id}>{promotion.name} · {promotion.discountType === 'PERCENTAGE' ? `-${promotion.discountValue}%` : `-${money(promotion.discountValue)}`} </span>)}</div>}
                <div className="shop-products-head">
                  <h2>{tab === 'new' ? 'Nouveautés' : tab === 'best' ? 'Meilleures ventes' : tab === 'promotions' ? 'Promotions' : 'Tous les produits'} <span>({products?.total ?? 0})</span></h2>
                  <div>
                    <label>Trier par : <select value={sort} onChange={(event) => onSortChange(event.target.value)}><option value="recommended">Les plus populaires</option><option value="newest">Les plus récents</option><option value="best_selling">Meilleures ventes</option><option value="promotions">En promotion</option><option value="price_asc">Prix croissant</option><option value="price_desc">Prix décroissant</option></select></label>
                    <label className="shop-product-search">⌕<input placeholder="Rechercher un article…" value={search} onChange={(event) => onSearchChange(event.target.value)} /></label>
                  </div>
                </div>
                {promotions.length > 0 && tab !== 'promotions' && <div className="selection-banner">{promotions[0].name} · Offre active jusqu'au {new Date(promotions[0].endsAt).toLocaleDateString('fr-FR')}</div>}
                {products?.items.length === 0 && <p>Aucun produit disponible pour ces critères.</p>}
                <div className="shop-catalog-grid">
                  {(products?.items ?? []).map((product) => {
                    const available = product.variants.filter((variant) => variant.stockQty >= product.minOrderQty);
                    const variant = available[0] ?? product.variants[0];
                    return (
                      <article className="shop-product-card" key={product.id}>
                        <button type="button" className="shop-product-image" onClick={() => onOpenProduct(product)}>
                          <img src={product.images[0]?.url || marketImages.textile} alt={product.name} loading="lazy" />
                          {tab === 'new' && <span className="product-badge">Nouveau</span>}
                          {tab === 'promotions' && <span className="product-badge">Promotion</span>}
                          {tab === 'best' && <span className="product-badge">Populaire</span>}
                        </button>
                        <h4>{product.name}</h4>
                        <p>★ {product.ratingAverage ?? '—'} <span>({product.ratingCount})</span></p>
                        <strong>{variant ? money(variant.price) : 'Indisponible'}</strong>
                        <button type="button" className="add-small" onClick={() => variant && onAddToCart(product, variant)} disabled={!variant || variant.stockQty < product.minOrderQty}>Ajouter</button>
                      </article>
                    );
                  })}
                </div>
                {products && <Pagination page={products.page} total={products.total} pageSize={products.pageSize} onChange={onPageChange} />}
                </>}
              </section>
            </div>
          )}
        </>
      )}
    </main>
  );
}
