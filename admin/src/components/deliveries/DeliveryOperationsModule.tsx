import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../../services/api';

type DeliveryStatus = 'CONFIRMED' | 'DELIVERING' | 'DELIVERED';
type DeliveryOrder = {
  id: string;
  status: DeliveryStatus;
  paymentMethod: string;
  totalAmount: number | string;
  createdAt: string;
  deliveredAt?: string | null;
  shop?: { id: string; name: string } | null;
  customer?: { id: string; name: string } | null;
  driver?: { id: string; name: string; phone: string | null } | null;
};
type OrdersResult = { items: DeliveryOrder[]; total: number; page: number; limit: number };

const tabs: Array<{ id: DeliveryStatus; label: string; description: string }> = [
  { id: 'CONFIRMED', label: 'À organiser', description: 'Commandes confirmées en attente de prise en charge.' },
  { id: 'DELIVERING', label: 'En cours', description: 'Commandes actuellement confiées à un livreur.' },
  { id: 'DELIVERED', label: 'Terminées', description: 'Livraisons confirmées et clôturées.' },
];

const money = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'XOF', maximumFractionDigits: 0 });
const date = (value?: string | null) => {
  if (!value) return '—';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? '—' : new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short' }).format(parsed);
};
const shortId = (value: string) => value.slice(0, 8).toUpperCase();

export default function DeliveryOperationsModule({ search }: { search: string }) {
  const [activeTab, setActiveTab] = useState<DeliveryStatus>('CONFIRMED');
  const [orders, setOrders] = useState<DeliveryOrder[]>([]);
  const [counts, setCounts] = useState<Record<DeliveryStatus, number>>({ CONFIRMED: 0, DELIVERING: 0, DELIVERED: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const query = search.trim();
    try {
      const results = await Promise.all(tabs.map(async (tab) => {
        const params = new URLSearchParams({ status: tab.id, page: '1', limit: '50' });
        if (query) params.set('q', query);
        const result = await apiRequest<OrdersResult>(`/orders?${params.toString()}`);
        return { status: tab.id, result };
      }));
      const nextCounts: Record<DeliveryStatus, number> = { CONFIRMED: 0, DELIVERING: 0, DELIVERED: 0 };
      let activeOrders: DeliveryOrder[] = [];
      for (const entry of results) {
        nextCounts[entry.status] = entry.result.total;
        if (entry.status === activeTab) activeOrders = entry.result.items;
      }
      setCounts(nextCounts);
      setOrders(activeOrders);
    } catch (reason) {
      setOrders([]);
      setCounts({ CONFIRMED: 0, DELIVERING: 0, DELIVERED: 0 });
      setError(reason instanceof Error ? reason.message : 'Chargement des livraisons impossible.');
    } finally {
      setLoading(false);
    }
  }, [activeTab, search]);

  useEffect(() => { void load(); }, [load]);

  const selectedTab = tabs.find((tab) => tab.id === activeTab) ?? tabs[0];
  const unassignedCount = orders.filter((order) => !order.driver).length;

  return (
    <div className="delivery-operations-page">
      <section className="delivery-operations-intro">
        <div>
          <p className="small-label">Centre de pilotage</p>
          <h2>Livraisons</h2>
          <p>Suivez les commandes à organiser, les livraisons en cours et les opérations terminées.</p>
        </div>
        <button type="button" className="ghost-btn" onClick={() => void load()} disabled={loading}>
          {loading ? 'Actualisation…' : 'Actualiser'}
        </button>
      </section>

      <section className="delivery-operations-kpis" aria-label="Synthèse des livraisons">
        {tabs.map((tab) => (
          <button
            type="button"
            key={tab.id}
            className={activeTab === tab.id ? 'delivery-kpi active' : 'delivery-kpi'}
            onClick={() => setActiveTab(tab.id)}
            aria-pressed={activeTab === tab.id}
          >
            <span>{tab.label}</span>
            <strong>{counts[tab.id].toLocaleString('fr-FR')}</strong>
            <small>{tab.id === 'CONFIRMED' ? 'Commandes à organiser' : tab.id === 'DELIVERING' ? 'En cours de transport' : 'Confirmées livrées'}</small>
          </button>
        ))}
      </section>

      <section className="panel content-panel delivery-operations-list">
        <div className="panel-header">
          <div>
            <p className="small-label">Suivi opérationnel</p>
            <h3>{selectedTab.label}</h3>
            <p className="helper-text">{selectedTab.description}</p>
          </div>
          <span className="delivery-results-count">{counts[activeTab].toLocaleString('fr-FR')} résultat(s)</span>
        </div>
        {error && <div className="error-box">{error}</div>}
        {activeTab === 'CONFIRMED' && unassignedCount > 0 && (
          <p className="delivery-attention">{unassignedCount} commande(s) affichée(s) sans livreur sur cette page. L’affectation reste disponible dans le détail des commandes.</p>
        )}
        {loading ? <div className="empty-state"><p>Chargement des livraisons…</p></div> :
          orders.length === 0 ? <div className="empty-state"><h3>Aucune livraison</h3><p>Aucune commande ne correspond à cette étape pour le moment.</p></div> :
          <div className="delivery-table-wrap">
            <table className="delivery-operations-table">
              <thead><tr><th>Commande</th><th>Boutique</th><th>Client</th><th>Livreur</th><th>Paiement</th><th>Montant</th><th>{activeTab === 'DELIVERED' ? 'Livrée le' : 'Créée le'}</th></tr></thead>
              <tbody>
                {orders.map((order) => (
                  <tr key={order.id}>
                    <td><strong>#{shortId(order.id)}</strong><small>{order.id}</small></td>
                    <td>{order.shop?.name ?? '—'}</td>
                    <td>{order.customer?.name ?? '—'}</td>
                    <td>{order.driver ? <><strong>{order.driver.name}</strong><small>{order.driver.phone ?? 'Téléphone non renseigné'}</small></> : <span className="delivery-unassigned">Non affecté</span>}</td>
                    <td>{order.paymentMethod === 'CASH_ON_DELIVERY' ? 'Paiement à la livraison' : 'Paiement en ligne'}</td>
                    <td className="delivery-amount">{money.format(Number(order.totalAmount))}</td>
                    <td>{date(activeTab === 'DELIVERED' ? order.deliveredAt : order.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {counts[activeTab] > orders.length && <p className="helper-text delivery-limit-note">50 premières commandes affichées. Affinez la recherche pour retrouver une commande précise.</p>}
          </div>
        }
      </section>
      <p className="delivery-operations-footnote">Les affectations et les changements de statut restent centralisés dans le module Commandes. Cette vue est dédiée au suivi des opérations de livraison.</p>
    </div>
  );
}
