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

export default function ShopDetailSection({
  view, shop, products, loading, error, followed, categoryId, search,
  onHome, onShops, onFollow, onContact, onCategoryChange, onSearchChange,
  onPageChange, onOpenProduct, onAddToCart,
}: Props) {
  if (view !== 'shop') return null;

  return (
    <main className="shop-detail-page">
      <div className="breadcrumb"><button type="button" onClick={onHome}>Accueil</button><span>›</span><button type="button" onClick={onShops}>Boutiques</button><span>›</span><strong>{shop?.name || 'Boutique'}</strong></div>
      {loading && <p>Chargement de la boutique…</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {!loading && !error && shop && products && (
        <>
          <section className="shop-cover-banner">
            <img className="shop-cover-logo" src={shop.logoUrl || marketImages.textile} alt={`Logo ${shop.name}`} />
            <div><h1>{shop.name} <span>{shop.isVerified ? '●' : ''}</span></h1><p>{shop.description || `${shop.neighborhood} · ${shop.region}`}</p><p>{shop.isVerified ? 'Boutique vérifiée' : 'Boutique locale'} · {shop.openingHours || 'Horaires à confirmer'}</p></div>
            <div className="shop-banner-actions"><button type="button" onClick={() => onFollow(shop.id)}>{followed.has(shop.id) ? '✓ Boutique suivie' : '+ Suivre la boutique'}</button><button type="button" className="outline" onClick={() => onContact(shop.id)}>Contacter le marchand</button></div>
          </section>
          <div className="shop-stats"><span><b>{shop._count?.products ?? products.total}</b> Produits</span><span><b>{shop._count?.followers ?? 0}</b> Abonnés</span><span><b>{shop.shop_categories?.length ?? 0}</b> Catégories</span><span><b>{shop.isVerified ? 'Vérifiée' : 'Active'}</b> Boutique</span><button type="button" onClick={() => onContact(shop.id)}>Discuter avec la boutique</button></div>
          <div className="shop-content-grid">
            <aside className="shop-filters"><h3>Catégories de la boutique</h3><label><input type="radio" name="shop-category" checked={!categoryId} onChange={() => onCategoryChange('')} />Tout<span>{shop._count?.products ?? products.total}</span></label>{shop.shop_categories?.map((category) => <label key={category.id}><input type="radio" name="shop-category" checked={categoryId === category.id} onChange={() => onCategoryChange(category.id)} />{category.name}<span>{category._count.products}</span></label>)}<hr /><h3>Boutique</h3><p>{shop.openingHours || 'Horaires à confirmer avec la boutique.'}</p><p>{shop.returnPolicy || 'Consultez la boutique pour la politique de retour.'}</p></aside>
            <section className="shop-products-panel">
              <div className="shop-products-head"><h2>Tous les produits <span>({products.total})</span></h2><div><label className="shop-product-search">⌕<input placeholder="Rechercher un produit…" value={search} onChange={(event) => onSearchChange(event.target.value)} /></label></div></div>
              {products.items.length === 0 && <p>Aucun produit disponible.</p>}
              <div className="shop-catalog-grid">
                {products.items.map((product, index) => (
                  <article className="shop-product-card" key={product.id}>
                    <button type="button" className="shop-product-image" onClick={() => onOpenProduct(product)}>
                      <img src={product.images[0]?.url || marketImages.textile} alt={product.name} />
                      {index < 2 && <span className="product-badge">{index === 0 ? 'Nouveau' : 'Populaire'}</span>}
                    </button>
                    <h4>{product.name}</h4><p>★ 4.8 <span>({12 + index})</span></p>
                    <strong>{product.variants[0] ? money(product.variants[0].price) : 'Indisponible'}</strong>
                    <button type="button" className="add-small" onClick={() => product.variants[0] && onAddToCart(product, product.variants[0])} disabled={!product.variants[0]}>Ajouter</button>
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
