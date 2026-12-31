import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Clock3, LoaderCircle, Package, RotateCw, Star } from 'lucide-react';
import { toast } from 'sonner';
import AppLayout from '@/components/layout/AppLayout';
import { useAuth } from '@/context/AuthContext';
import { sellerWorkspaceAPI, type SellerOrder } from '@/services/sellerWorkspaceService';

const statusClass: Record<SellerOrder['status'], string> = {
  new: 'border-[#E8D9B6] bg-[#FBF6EA] text-[#806221]',
  confirmed: 'border-[#CFE0F0] bg-[#EEF5FB] text-[#365F82]',
  fulfilled: 'border-[#CDE4DC] bg-[#EFF7F4] text-[#327264]',
  cancelled: 'border-[#E6D9D9] bg-[#F8F1F1] text-[#8A5454]',
};

export default function BuyerOrdersPage() {
  const { user } = useAuth();
  const [orders, setOrders] = useState<SellerOrder[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [reviewDrafts, setReviewDrafts] = useState<Record<string, { rating: number; comment: string }>>({});

  const loadOrders = useCallback(async () => {
    setIsLoading(true);
    setError('');
    try {
      setOrders(await sellerWorkspaceAPI.getBuyerOrders());
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load your orders');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  const cancelOrder = async (order: SellerOrder) => {
    setUpdatingId(order.id);
    try {
      const updated = await sellerWorkspaceAPI.updateOrderStatus(order.id, 'cancelled');
      setOrders(current => current.map(item => item.id === updated.id ? updated : item));
      setConfirmCancelId(null);
      toast.success('Order cancelled');
    } catch (cancelError) {
      toast.error(cancelError instanceof Error ? cancelError.message : 'Could not cancel this order');
    } finally {
      setUpdatingId(null);
    }
  };

  const submitReview = async (order: SellerOrder) => {
    const draft = reviewDrafts[order.id];
    if (!draft?.rating) {
      toast.error('Select a star rating from 1 to 5');
      return;
    }
    setUpdatingId(order.id);
    try {
      const updated = await sellerWorkspaceAPI.submitOrderReview(order.id, draft.rating, draft.comment.trim());
      setOrders(current => current.map(item => item.id === updated.id ? updated : item));
      toast.success('Thanks for reviewing your order!');
    } catch (reviewErr) {
      toast.error(reviewErr instanceof Error ? reviewErr.message : 'Could not save review');
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <AppLayout withSidebar>
      <div className="flex-1 overflow-y-auto px-4 pb-24 pt-5 sm:px-7 sm:pt-8">
        <div className="w-full space-y-5">
          <header className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#43877F]">Purchases</p>
              <h1 className="mt-1 text-2xl font-bold text-[#243447]">My orders</h1>
              <p className="mt-1 max-w-2xl text-sm text-[#66798D]">
                Follow order status updates from sellers. Buzzer order records do not process payments or confirm delivery.
              </p>
            </div>
            <button type="button" onClick={() => void loadOrders()} disabled={isLoading} className="inline-flex h-9 items-center gap-2 rounded-lg border border-[#E1E7ED] bg-white px-3 text-xs font-semibold text-[#526273] hover:bg-[#F7F9FA] disabled:opacity-60">
              <RotateCw size={14} className={isLoading ? 'animate-spin' : ''} aria-hidden="true" />
              Refresh
            </button>
          </header>

          <div className="rounded-xl border border-[#EADFC9] bg-[#FBF8F1] p-3 text-xs leading-5 text-[#6F5C35]">
            Keep payment and delivery arrangements with the seller in your messages. Do not treat “fulfilled” as proof that a payment or shipment was independently verified.
          </div>

          {isLoading ? (
            <div className="flex items-center justify-center gap-2 rounded-xl border border-[#E2E8EE] bg-white py-14 text-sm text-[#66798D]">
              <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> Loading your orders…
            </div>
          ) : error ? (
            <div className="rounded-xl border border-[#E8D6D2] bg-white p-6 text-center">
              <AlertCircle className="mx-auto h-6 w-6 text-[#A14635]" aria-hidden="true" />
              <p className="mt-2 text-sm font-semibold text-[#34475A]">Orders could not be loaded</p>
              <p className="mt-1 text-xs text-[#66798D]">{error}</p>
              <button type="button" onClick={() => void loadOrders()} className="mt-4 rounded-lg border border-[#E1E7ED] px-3 py-2 text-xs font-semibold text-[#425467]">Try again</button>
            </div>
          ) : orders.length ? (
            <div className="space-y-3">
              {orders.map(order => {
                const history = order.statusHistory?.length
                  ? order.statusHistory
                  : [{ status: order.status, changedBy: order.sellerId, changedAt: order.updatedAt }];
                const draft = reviewDrafts[order.id] ?? { rating: 0, comment: '' };
                return (
                  <article key={order.id} className="rounded-xl border border-[#E2E8EE] bg-white p-4 shadow-sm sm:p-5">
                    <div className="flex flex-wrap items-start gap-3">
                      {order.listingImage
                        ? <img src={order.listingImage} alt="" className="h-14 w-14 rounded-lg object-cover" />
                        : <div className="flex h-14 w-14 items-center justify-center rounded-lg bg-[#F3F5F7]"><Package className="h-5 w-5 text-[#718093]" aria-hidden="true" /></div>}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="truncate text-sm font-bold text-[#243447]">{order.listingTitle}</h2>
                          <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize ${statusClass[order.status]}`}>{order.status}</span>
                        </div>
                        <p className="mt-1 text-xs text-[#66798D]">Order {order.id} · {order.sellerId === user?.id ? 'Your order' : `Seller ${order.sellerName ?? order.sellerId.slice(0, 8)}`}</p>
                        <p className="mt-1 text-sm font-semibold text-[#34475A]">{order.price.toLocaleString(undefined, { style: 'currency', currency: 'USD' })}</p>
                      </div>
                      {order.status === 'new' && (
                        confirmCancelId === order.id ? (
                          <div className="flex items-center gap-1.5">
                            <button type="button" disabled={updatingId === order.id} onClick={() => void cancelOrder(order)} className="rounded-lg bg-[#A14635] px-3 py-2 text-xs font-semibold text-white hover:bg-[#8C3B2C] disabled:opacity-60">
                              {updatingId === order.id ? 'Cancelling…' : 'Confirm cancel'}
                            </button>
                            <button type="button" onClick={() => setConfirmCancelId(null)} className="rounded-lg border border-[#E1E7ED] px-2.5 py-2 text-xs font-semibold text-[#526273]">
                              Keep
                            </button>
                          </div>
                        ) : (
                          <button type="button" onClick={() => setConfirmCancelId(order.id)} className="rounded-lg border border-[#E7D2D2] px-3 py-2 text-xs font-semibold text-[#8A4545] hover:bg-[#FBF5F5]">
                            Cancel pending order
                          </button>
                        )
                      )}
                    </div>
                    <ol className="mt-4 flex flex-wrap gap-x-5 gap-y-2 border-t border-[#EEF1F4] pt-3">
                      {history.map((event, index) => (
                        <li key={`${event.status}-${event.changedAt}-${index}`} className="flex items-center gap-1.5 text-[11px] text-[#66798D]">
                          {event.status === order.status ? <CheckCircle2 className="h-3.5 w-3.5 text-[#43877F]" aria-hidden="true" /> : <Clock3 className="h-3.5 w-3.5 text-[#8995A2]" aria-hidden="true" />}
                          <span className="capitalize">{event.status}</span>
                          <span>· {event.changedBy === user?.id ? 'you' : 'seller'} · {new Date(event.changedAt).toLocaleString()}</span>
                        </li>
                      ))}
                    </ol>

                    {order.status === 'fulfilled' && (
                      <div className="mt-4 rounded-xl border border-[#E2E8EE] bg-[#FAFBFD] p-3">
                        {order.buyerReview ? (
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="inline-flex items-center gap-1 font-semibold text-[#243447]">
                              <Star size={13} className="fill-amber-400 text-amber-400" />
                              Your rating: {order.buyerReview.rating}/5
                            </span>
                            {order.buyerReview.comment && <span className="text-[#66798D]">“{order.buyerReview.comment}”</span>}
                          </div>
                        ) : (
                          <div className="space-y-2">
                            <p className="text-xs font-semibold text-[#34475A]">Rate your experience with this seller</p>
                            <div className="flex flex-wrap items-center gap-2">
                              <div className="flex items-center gap-1" role="radiogroup" aria-label="Order rating">
                                {[1, 2, 3, 4, 5].map(star => (
                                  <button
                                    key={star}
                                    type="button"
                                    aria-label={`${star} star${star === 1 ? '' : 's'}`}
                                    aria-checked={draft.rating === star}
                                    onClick={() => setReviewDrafts(prev => ({ ...prev, [order.id]: { ...draft, rating: star } }))}
                                    className="rounded p-0.5 transition hover:scale-110"
                                  >
                                    <Star size={18} className={star <= draft.rating ? 'fill-amber-400 text-amber-400' : 'text-[#CBD5E1]'} />
                                  </button>
                                ))}
                              </div>
                              <input
                                type="text"
                                value={draft.comment}
                                onChange={e => setReviewDrafts(prev => ({ ...prev, [order.id]: { ...draft, comment: e.target.value } }))}
                                placeholder="Optional quick note about communication or pickup…"
                                className="h-8 min-w-[200px] flex-1 rounded-lg border border-[#E1E7ED] bg-white px-2.5 text-xs"
                                maxLength={600}
                              />
                              <button
                                type="button"
                                disabled={updatingId === order.id || draft.rating === 0}
                                onClick={() => void submitReview(order)}
                                className="h-8 rounded-lg bg-[#1A3353] px-3 text-xs font-semibold text-white hover:bg-[#142842] disabled:opacity-50"
                              >
                                Submit review
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-[#DCE3EA] bg-white px-4 py-14 text-center">
              <Package className="mx-auto h-7 w-7 text-[#8995A2]" aria-hidden="true" />
              <h2 className="mt-3 text-sm font-semibold text-[#34475A]">No order records yet</h2>
              <p className="mt-1 text-xs text-[#778596]">When a seller creates an order from your inquiry, it will appear here.</p>
            </div>
          )}
        </div>
      </div>
    </AppLayout>
  );
}
