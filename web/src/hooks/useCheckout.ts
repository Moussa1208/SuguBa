import { useState, type Dispatch, type SetStateAction } from 'react';
import { ApiError, request } from '../services/api/client';
import { lineTotal } from '../utils/marketplace';
import type { CartLine } from '../types/marketplace';

type UseCheckoutOptions = {
  token: string;
  cart: CartLine[];
  deliveryNotes: string;
  requireSession: () => Promise<boolean>;
  setCart: Dispatch<SetStateAction<CartLine[]>>;
  setError: Dispatch<SetStateAction<string>>;
  setNotice: Dispatch<SetStateAction<string>>;
};

export function useCheckout({
  token,
  cart,
  deliveryNotes,
  requireSession,
  setCart,
  setError,
  setNotice,
}: UseCheckoutOptions) {
  const [submitting, setSubmitting] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [uncertainShop, setUncertainShop] = useState('');

  const checkout = async () => {
    if (!token || submitting || uncertain || !cart.length) return;
    if (!await requireSession()) return;
    setSubmitting(true);
    setError('');
    setNotice('');
    const groups = new Map<string, CartLine[]>();
    cart.forEach((line) => groups.set(line.product.shopId, [...(groups.get(line.product.shopId) ?? []), line]));
    let completed = 0;
    try {
      for (const [shopId, lines] of groups) {
        try {
          await request('/orders', {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}` },
            body: JSON.stringify({
              shopId,
              paymentMethod: 'CASH_ON_DELIVERY',
              ...(deliveryNotes.trim() ? { notes: deliveryNotes.trim() } : {}),
              items: lines.map((line) => ({
                variantId: line.variant.id,
                quantity: line.quantity,
                expectedTotalPrice: lineTotal(line.variant, line.quantity),
              })),
            }),
          });
        } catch (err) {
          if (!(err instanceof ApiError) || err.status >= 500) {
            setUncertain(true);
            setUncertainShop(lines[0].product.shop.name);
            throw new Error(`Le résultat pour ${lines[0].product.shop.name} est incertain. Consultez vos commandes avant de réessayer pour éviter un doublon.`);
          }
          throw err;
        }
        completed += 1;
        setCart((current) => current.filter((line) => line.product.shopId !== shopId));
        setNotice(`${completed} commande(s) enregistrée(s).`);
      }
      setNotice(`${completed} commande(s) enregistrée(s). Consultez « Mes commandes » pour le suivi.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de valider la commande.');
    } finally {
      setSubmitting(false);
    }
  };

  return { checkout, submitting, uncertain, uncertainShop, setUncertain };
}
