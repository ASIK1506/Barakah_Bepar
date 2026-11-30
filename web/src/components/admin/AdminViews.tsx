import React, { useState, useMemo } from 'react';
import {
  Plus,
  Store,
  Edit3,
  ArrowRightLeft,
  Download,
  MessageCircle,
  Search,
  CheckCircle2,
  X,
  Calendar,
  Monitor,
  RefreshCw,
  Tag,
  Printer,
  RotateCcw,
  FileText,
  Clock,
  Trash2,
  Upload,
  Globe
} from 'lucide-react';
import {
  AdminStoreData,
  AdminProduct,
  AdminBill,
  ShopProfile,
  MAX_STANDARD_SHOPS,
  formatINR,
  exportRowsToCSV,
  buildDailyClosingWhatsAppMessage
} from '../../lib/shopStore';
import {
  loadUsers,
  saveUsers,
  UserAccount,
  getPermissionsForUser,
  savePermissionsForUser,
  UserPermissions
} from '../../lib/userStore';
import { TurnoverSplineChart, AccuracyGaugeChart } from './AdminCharts';
import { AdminNotifyFn, AdminConfirmFn, DispatchSlipData } from './AdminNotifications';

/* ============================================================================
   1. SHOPS & BRANCH ALLOCATION VIEW (1 Pre-seeded Shop, Max 5 Shops)
   ============================================================================ */
export const AdminShopsView: React.FC<{
  store: AdminStoreData;
  onUpdateStore: (next: AdminStoreData) => void;
  onNotify?: AdminNotifyFn;
  onOpenDispatchSlip?: (slip: DispatchSlipData) => void;
}> = ({ store, onUpdateStore, onNotify, onOpenDispatchSlip }) => {
  const [newName, setNewName] = useState('');
  const [newLocation, setNewLocation] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editNameVal, setEditNameVal] = useState('');

  // Central Stock Allocation state
  const [allocProductId, setAllocProductId] = useState(store.products[store.products.length - 1]?.id || store.products[0]?.id || '');
  const [allocShopId, setAllocShopId] = useState(store.shops[0]?.id || 'shop-1');
  const [allocQty, setAllocQty] = useState('25');

  // Shop-to-Shop Transfer (IST) state
  const [trProductId, setTrProductId] = useState(store.products[0]?.id || '');
  const [trFromShopId, setTrFromShopId] = useState(store.shops[0]?.id || 'shop-1');
  const [trToShopId, setTrToShopId] = useState(store.shops[1]?.id || store.shops[0]?.id || 'shop-1');
  const [trQty, setTrQty] = useState('10');
  const [trReason, setTrReason] = useState('Inter-branch stock balancing');

  const canAddMore = store.shops.length < MAX_STANDARD_SHOPS;

  const handleAddShop = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canAddMore || !newName.trim()) return;
    const seq = store.shops.length + 1;
    const shop: ShopProfile = {
      id: `shop-${Date.now()}`,
      code: `SH${seq}`,
      name: newName.trim(),
      location: newLocation.trim() || 'Branch Location',
      phone: '98400 0000' + seq,
      gstin: '33AAACB1234F1Z' + seq,
      cashierUsername: `SHOP${seq}`,
      status: 'Active',
      createdAt: new Date().toISOString().slice(0, 10)
    };
    onUpdateStore({ ...store, shops: [...store.shops, shop] });
    setNewName('');
    setNewLocation('');
  };

  const handleRenameSave = (id: string) => {
    if (!editNameVal.trim()) return;
    onUpdateStore({
      ...store,
      shops: store.shops.map(s => (s.id === id ? { ...s, name: editNameVal.trim() } : s))
    });
    setEditingId(null);
  };

  const handleAllocateStock = (e: React.FormEvent) => {
    e.preventDefault();
    const qty = Number(allocQty);
    if (!qty || qty <= 0) return;
    const prod = store.products.find(p => p.id === allocProductId);
    const shop = store.shops.find(s => s.id === allocShopId);
    if (!prod || !shop) return;
    if (qty > prod.centralStock) {
      onNotify?.({
        type: 'error',
        title: 'Insufficient Central Stock',
        message: `Requested ${qty} ${prod.unit}, but only ${prod.centralStock} ${prod.unit} available in Central Warehouse.`
      });
      return;
    }

    const prevCentral = prod.centralStock;
    const prevShopQty = prod.shopStocks[shop.id] || 0;
    const nextCentral = prevCentral - qty;
    const nextShopQty = prevShopQty + qty;
    const refNo = `ALLOC-${String(store.allocations.length + 101)}`;
    const today = new Date().toISOString().slice(0, 10);

    const updatedProducts = store.products.map(p => {
      if (p.id !== prod.id) return p;
      return {
        ...p,
        centralStock: nextCentral,
        currentStock: p.currentStock + qty,
        shopStocks: { ...p.shopStocks, [shop.id]: nextShopQty }
      };
    });

    onUpdateStore({
      ...store,
      products: updatedProducts,
      allocations: [
        {
          id: `alloc-${Date.now()}`,
          date: today,
          fromLocation: 'Central Warehouse',
          toShopId: shop.id,
          toShopName: shop.name,
          productId: prod.id,
          productName: prod.name,
          qty,
          unitLabel: prod.unit,
          note: 'Admin HQ allocation'
        },
        ...store.allocations
      ]
    });

    const slip: DispatchSlipData = {
      refNo,
      date: today,
      fromLocation: 'HQ Central Warehouse',
      toLocation: `${shop.code} · ${shop.name}`,
      productName: prod.name,
      qty,
      unit: prod.unit,
      beforeFrom: prevCentral,
      afterFrom: nextCentral,
      beforeTo: prevShopQty,
      afterTo: nextShopQty,
      note: 'Admin HQ stock allocation'
    };

    onNotify?.({
      type: 'success',
      title: `Stock Allocated to ${shop.code}`,
      message: `${qty} ${prod.unit} of ${prod.name} moved to ${shop.name}.`,
      meta: `Central: ${prevCentral} → ${nextCentral} ${prod.unit}  |  ${shop.code}: ${prevShopQty} → ${nextShopQty} ${prod.unit}`,
      action: onOpenDispatchSlip
        ? { label: 'Print Dispatch Slip', icon: 'print', onClick: () => onOpenDispatchSlip(slip) }
        : undefined,
      secondaryAction: {
        label: 'WhatsApp Shop',
        icon: 'whatsapp',
        onClick: () => {
          const msg = encodeURIComponent(
            `*Deen Stores Stock Allocation (${refNo})*\nShop: ${shop.name}\nItem: ${prod.name}\nQty Issued: *${qty} ${prod.unit}*\nNew Shop Stock: ${nextShopQty} ${prod.unit}`
          );
          window.open(`https://wa.me/?text=${msg}`, '_blank');
        }
      }
    });
  };

  const handleShopToShopTransfer = (e: React.FormEvent) => {
    e.preventDefault();
    const qty = Number(trQty);
    if (!qty || qty <= 0) return;
    if (trFromShopId === trToShopId) {
      onNotify?.({
        type: 'warning',
        title: 'Same Source & Destination',
        message: 'Add a 2nd branch above first, or choose two different shops for inter-branch transfer.'
      });
      return;
    }
    const prod = store.products.find(p => p.id === trProductId);
    const fromShop = store.shops.find(s => s.id === trFromShopId);
    const toShop = store.shops.find(s => s.id === trToShopId);
    if (!prod || !fromShop || !toShop) return;
    const avail = prod.shopStocks[fromShop.id] ?? prod.currentStock;
    if (qty > avail) {
      onNotify?.({
        type: 'error',
        title: `Insufficient Stock at ${fromShop.code}`,
        message: `Available at ${fromShop.name}: ${avail} ${prod.unit}.`
      });
      return;
    }

    const srcPrev = prod.shopStocks[fromShop.id] ?? prod.currentStock;
    const dstPrev = prod.shopStocks[toShop.id] ?? 0;
    const srcAfter = Math.max(0, srcPrev - qty);
    const dstAfter = dstPrev + qty;

    const updatedProducts = store.products.map(p => {
      if (p.id !== prod.id) return p;
      return {
        ...p,
        shopStocks: {
          ...p.shopStocks,
          [fromShop.id]: srcAfter,
          [toShop.id]: dstAfter
        }
      };
    });

    const newTransfer = {
      id: `tr-${Date.now()}`,
      transferNo: `IST-${String((store.shopTransfers?.length || 0) + 1).padStart(3, '0')}`,
      date: new Date().toISOString().slice(0, 10),
      fromShopId: fromShop.id,
      fromShopName: fromShop.name,
      toShopId: toShop.id,
      toShopName: toShop.name,
      productId: prod.id,
      productName: prod.name,
      qty,
      unitLabel: prod.unit,
      status: 'Dispatched' as const,
      reason: trReason.trim() || 'Branch stock balancing'
    };

    onUpdateStore({
      ...store,
      products: updatedProducts,
      shopTransfers: [newTransfer, ...(store.shopTransfers || [])]
    });

    const slip: DispatchSlipData = {
      refNo: newTransfer.transferNo,
      date: newTransfer.date,
      fromLocation: `${fromShop.code} · ${fromShop.name}`,
      toLocation: `${toShop.code} · ${toShop.name}`,
      productName: prod.name,
      qty,
      unit: prod.unit,
      beforeFrom: srcPrev,
      afterFrom: srcAfter,
      beforeTo: dstPrev,
      afterTo: dstAfter,
      note: newTransfer.reason
    };

    onNotify?.({
      type: 'success',
      title: `Transfer ${newTransfer.transferNo} Dispatched`,
      message: `${qty} ${prod.unit} ${prod.name}: ${fromShop.code} → ${toShop.code}`,
      meta: `${fromShop.code}: ${srcPrev} → ${srcAfter} ${prod.unit}  |  ${toShop.code}: ${dstPrev} → ${dstAfter} ${prod.unit}`,
      action: onOpenDispatchSlip
        ? { label: 'Print Transfer Slip', icon: 'print', onClick: () => onOpenDispatchSlip(slip) }
        : undefined
    });
  };

  const handleMarkTransferReceived = (trId: string) => {
    onUpdateStore({
      ...store,
      shopTransfers: (store.shopTransfers || []).map(t => (t.id === trId ? { ...t, status: 'Received' } : t))
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="bb-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>Shop Management (Multi-Branch Control)</h2>
            <div style={{ fontSize: 12.5, color: '#64748B', marginTop: 2 }}>
              Standard Plan Limit: <strong>{store.shops.length} / {MAX_STANDARD_SHOPS} Shops</strong> · Rename or add branches for client demo
            </div>
          </div>
          <span
            style={{
              padding: '5px 12px',
              borderRadius: 999,
              fontSize: 12,
              fontWeight: 700,
              background: canAddMore ? '#DCFCE7' : '#FEF3C7',
              color: canAddMore ? '#166534' : '#92400E'
            }}
          >
            {canAddMore ? `${MAX_STANDARD_SHOPS - store.shops.length} Shop Slots Available` : 'Standard 5-Shop Limit Reached'}
          </span>
        </div>

        {/* Add Shop Form */}
        <form onSubmit={handleAddShop} style={{ display: 'flex', gap: 10, marginBottom: 16, flexWrap: 'wrap' }}>
          <input
            value={newName}
            onChange={e => setNewName(e.target.value)}
            placeholder="New Shop Name (e.g. Barakah Branch 2 - Anna Nagar)"
            disabled={!canAddMore}
            style={{ flex: 2, minWidth: 220, padding: '8px 12px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 13 }}
          />
          <input
            value={newLocation}
            onChange={e => setNewLocation(e.target.value)}
            placeholder="Area / Location"
            disabled={!canAddMore}
            style={{ flex: 1, minWidth: 160, padding: '8px 12px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 13 }}
          />
          <button type="submit" className="bb-btn-primary" disabled={!canAddMore}>
            <Plus size={15} /> Add Shop
          </button>
        </form>

        {/* Shops Table (Screenshot 2 table style) */}
        <table className="bb-table">
          <thead>
            <tr>
              <th>Code</th>
              <th>Shop Name</th>
              <th>Location</th>
              <th>Shop POS Login</th>
              <th>Total Bills</th>
              <th>Sales Volume</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {store.shops.map(shop => {
              const shopBills = store.bills.filter(b => b.shopId === shop.id && b.status !== 'Cancelled');
              const salesVol = shopBills.reduce((s, b) => s + b.netAmount, 0);
              return (
                <tr key={shop.id}>
                  <td style={{ fontWeight: 700 }}>{shop.code}</td>
                  <td>
                    {editingId === shop.id ? (
                      <div style={{ display: 'flex', gap: 6 }}>
                        <input
                          value={editNameVal}
                          onChange={e => setEditNameVal(e.target.value)}
                          style={{ padding: '4px 8px', borderRadius: 6, border: '1px solid #1F4E63', fontSize: 12.5 }}
                        />
                        <button className="bb-btn-primary" style={{ padding: '4px 10px' }} onClick={() => handleRenameSave(shop.id)}>
                          Save
                        </button>
                      </div>
                    ) : (
                      <div style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
                        <Store size={14} color="var(--bb-accent-link)" />
                        {shop.name}
                      </div>
                    )}
                  </td>
                  <td>{shop.location}</td>
                  <td>
                    <code style={{ background: 'var(--bb-surface-soft)', padding: '2px 7px', borderRadius: 4, fontSize: 12 }}>
                      {shop.cashierUsername}
                    </code>
                  </td>
                  <td>{shopBills.length}</td>
                  <td style={{ fontWeight: 700 }}>{formatINR(salesVol)}</td>
                  <td>
                    <span
                      style={{
                        color: shop.status === 'Active' ? '#15803D' : '#B91C1C',
                        fontWeight: 700
                      }}
                    >
                      {shop.status}
                    </span>
                  </td>
                  <td>
                    <button
                      className="bb-btn-outline"
                      style={{ padding: '4px 9px', fontSize: 12 }}
                      onClick={() => {
                        setEditingId(shop.id);
                        setEditNameVal(shop.name);
                      }}
                    >
                      <Edit3 size={12} /> Rename
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Central Warehouse -> Shop Allocation */}
      <div className="bb-card">
        <h3 style={{ margin: '0 0 12px 0', fontSize: 15.5, fontWeight: 700 }}>
          Central Warehouse → Shop Stock Allocation (Bulk Bag / Box Distribution)
        </h3>
        <form onSubmit={handleAllocateStock} style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 14 }}>
          <select
            value={allocProductId}
            onChange={e => setAllocProductId(e.target.value)}
            style={{ flex: 2, minWidth: 220, padding: '8px 10px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 13 }}
          >
            {store.products.map(p => (
              <option key={p.id} value={p.id}>
                {p.name} (Central Avail: {p.centralStock} {p.unit})
              </option>
            ))}
          </select>
          <select
            value={allocShopId}
            onChange={e => setAllocShopId(e.target.value)}
            style={{ flex: 1.3, minWidth: 170, padding: '8px 10px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 13 }}
          >
            {store.shops.map(s => (
              <option key={s.id} value={s.id}>{s.code} - {s.name}</option>
            ))}
          </select>
          <input
            type="number"
            min="1"
            value={allocQty}
            onChange={e => setAllocQty(e.target.value)}
            placeholder="Qty"
            style={{ width: 90, padding: '8px 10px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 13 }}
          />
          <button type="submit" className="bb-btn-primary">
            <ArrowRightLeft size={14} /> Allocate to Shop
          </button>
        </form>

        <div style={{ fontSize: 12.5, color: '#64748B', marginBottom: 8 }}>Recent Stock Distribution Logs:</div>
        <table className="bb-table">
          <thead>
            <tr>
              <th>Date</th>
              <th>From</th>
              <th>To Shop</th>
              <th>Product</th>
              <th>Qty Issued</th>
              <th>Note</th>
            </tr>
          </thead>
          <tbody>
            {store.allocations.slice(0, 5).map(a => (
              <tr key={a.id}>
                <td>{a.date}</td>
                <td>{a.fromLocation}</td>
                <td style={{ fontWeight: 600 }}>{a.toShopName}</td>
                <td>{a.productName}</td>
                <td style={{ fontWeight: 700, color: 'var(--bb-accent-link)' }}>{a.qty} {a.unitLabel}</td>
                <td>{a.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Shop-to-Shop Stock Transfer (IST) with Dispatch & Receive Records */}
      <div className="bb-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
          <h3 style={{ margin: 0, fontSize: 15.5, fontWeight: 700 }}>
            Shop-to-Shop Stock Transfer (IST Records)
          </h3>
          <span style={{ fontSize: 12, color: '#64748B' }}>
            {store.shops.length < 2 ? 'Add a 2nd branch above to dispatch live between shops' : `${store.shops.length} Branches ready for inter-shop transfer`}
          </span>
        </div>

        <form onSubmit={handleShopToShopTransfer} style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 14 }}>
          <select
            value={trFromShopId}
            onChange={e => setTrFromShopId(e.target.value)}
            style={{ flex: 1, minWidth: 150, padding: '8px 10px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 13 }}
          >
            {store.shops.map(s => (
              <option key={s.id} value={s.id}>From: {s.code} - {s.name}</option>
            ))}
          </select>
          <select
            value={trToShopId}
            onChange={e => setTrToShopId(e.target.value)}
            style={{ flex: 1, minWidth: 150, padding: '8px 10px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 13 }}
          >
            {store.shops.map(s => (
              <option key={s.id} value={s.id}>To: {s.code} - {s.name}</option>
            ))}
          </select>
          <select
            value={trProductId}
            onChange={e => setTrProductId(e.target.value)}
            style={{ flex: 1.4, minWidth: 180, padding: '8px 10px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 13 }}
          >
            {store.products.map(p => (
              <option key={p.id} value={p.id}>{p.name} ({p.unit})</option>
            ))}
          </select>
          <input
            type="number"
            min="1"
            value={trQty}
            onChange={e => setTrQty(e.target.value)}
            placeholder="Qty"
            style={{ width: 80, padding: '8px 10px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 13 }}
          />
          <input
            value={trReason}
            onChange={e => setTrReason(e.target.value)}
            placeholder="Transfer note / reason"
            style={{ flex: 1.2, minWidth: 160, padding: '8px 10px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 13 }}
          />
          <button type="submit" className="bb-btn-primary">
            <ArrowRightLeft size={14} /> Dispatch Transfer
          </button>
        </form>

        <table className="bb-table">
          <thead>
            <tr>
              <th>Transfer No</th>
              <th>Date</th>
              <th>Route (From → To)</th>
              <th>Product</th>
              <th>Qty</th>
              <th>Reason</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {(store.shopTransfers || []).map(tr => (
              <tr key={tr.id}>
                <td style={{ fontWeight: 700, color: 'var(--bb-accent-link)' }}>{tr.transferNo}</td>
                <td>{tr.date}</td>
                <td>{tr.fromShopName} → <strong>{tr.toShopName}</strong></td>
                <td>{tr.productName}</td>
                <td style={{ fontWeight: 700 }}>{tr.qty} {tr.unitLabel}</td>
                <td style={{ color: '#64748B' }}>{tr.reason}</td>
                <td>
                  {tr.status === 'Received' ? (
                    <span style={{ color: '#15803D', fontWeight: 700 }}>Received</span>
                  ) : (
                    <button
                      className="bb-btn-outline"
                      style={{ padding: '3px 9px', fontSize: 11.5 }}
                      onClick={() => handleMarkTransferReceived(tr.id)}
                    >
                      Dispatched · Mark Received
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

/* ============================================================================
   2. INVENTORY VIEW (Exact Screenshot 2 Visuals + Multi-Rate Manager)
   ============================================================================ */
export const AdminInventoryView: React.FC<{
  store: AdminStoreData;
  searchQuery: string;
  onUpdateStore: (next: AdminStoreData) => void;
  onNotify?: AdminNotifyFn;
}> = ({ store, searchQuery, onUpdateStore, onNotify }) => {
  const [editingRatesProd, setEditingRatesProd] = useState<AdminProduct | null>(null);
  const [newTierLabel, setNewTierLabel] = useState('');
  const [newTierRate, setNewTierRate] = useState('');
  const [shopFilter, setShopFilter] = useState<string>('all');
  const [lowStockOnly, setLowStockOnly] = useState<boolean>(false);
  const [adjustProd, setAdjustProd] = useState<AdminProduct | null>(null);
  const [adjustDelta, setAdjustDelta] = useState('10');
  const [adjustReason, setAdjustReason] = useState('Physical Stock Audit / Repack');

  const totalStockValue = store.products.reduce((s, p) => s + p.rate * p.currentStock, 0);
  const totalProfitEstimate = Math.round(totalStockValue * 0.22);

  const healthyCount = store.products.filter(p => p.currentStock > p.lowStockThreshold).length;
  const accuracyPct = Math.round((healthyCount / Math.max(store.products.length, 1)) * 100);
  const centralUsed = store.products.reduce((s, p) => s + p.centralStock, 0);
  const utilPct = Math.min(96, Math.max(45, Math.round((centralUsed / 2400) * 100)));

  const turnoverData = [
    { label: 'Jan', value: 44000 },
    { label: 'Feb', value: 62000 },
    { label: 'Mar', value: 51000 },
    { label: 'Apr', value: 55000 },
    { label: 'May', value: 68000 },
    { label: 'Jun', value: Math.max(74839, Math.round(totalStockValue)) }
  ];

  const filteredProducts = store.products.filter(p => {
    const qtyForShop = shopFilter === 'all' ? p.currentStock : p.shopStocks[shopFilter] ?? 0;
    if (lowStockOnly && qtyForShop > p.lowStockThreshold) return false;
    return (
      !searchQuery ||
      p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.code.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.category.toLowerCase().includes(searchQuery.toLowerCase())
    );
  });

  const handleAddRateTier = () => {
    if (!editingRatesProd || !newTierLabel.trim() || !Number(newTierRate)) return;
    const nextTier = {
      id: `tier-${Date.now()}`,
      label: newTierLabel.trim(),
      rate: Number(newTierRate),
      unitNote: 'Custom Admin Tier'
    };
    const updated = store.products.map(p =>
      p.id === editingRatesProd.id ? { ...p, extraRates: [...p.extraRates, nextTier] } : p
    );
    onUpdateStore({ ...store, products: updated });
    setEditingRatesProd({ ...editingRatesProd, extraRates: [...editingRatesProd.extraRates, nextTier] });
    setNewTierLabel('');
    setNewTierRate('');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Top Row matching Screenshot 2 */}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 2.2fr) minmax(240px, 0.9fr)', gap: 18 }}>
        {/* Left: Inventory Turnover Rate Spline Chart */}
        <div className="bb-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 }}>
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>Inventory Turnover Rate</h3>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: 11.5, color: '#64748B' }}>Estimated Margin Pool</div>
                <div style={{ fontSize: 15.5, fontWeight: 800 }}>{formatINR(totalProfitEstimate)}</div>
              </div>
              <span
                style={{
                  border: '1px solid #94A3B8',
                  borderRadius: 999,
                  padding: '4px 12px',
                  fontSize: 12,
                  fontWeight: 600
                }}
              >
                Months ▾
              </span>
            </div>
          </div>
          <TurnoverSplineChart data={turnoverData} />
        </div>

        {/* Right: Warehouse Utilization + Inventory Accuracy Gauge */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div className="bb-card">
            <h3 style={{ margin: '0 0 12px 0', fontSize: 15.5, fontWeight: 700 }}>Warehouse</h3>
            <div style={{ textAlign: 'center', fontSize: 24, fontWeight: 700 }}>{utilPct}%</div>
            <div style={{ textAlign: 'center', fontSize: 12.5, color: 'var(--bb-text-muted)', marginBottom: 12 }}>Utilization</div>
            <div style={{ height: 7, background: 'var(--bb-surface-track)', borderRadius: 99, overflow: 'hidden' }}>
              <div className="bb-bar-grow" style={{ width: `${utilPct}%`, height: '100%', background: '#5B7B8B' }} />
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, color: 'var(--bb-text-muted)', marginTop: 6 }}>
              <span>0%</span>
              <span>100%</span>
            </div>
          </div>

          <div className="bb-card">
            <h3 style={{ margin: '0 0 6px 0', fontSize: 15.5, fontWeight: 700 }}>Inventory Accuracy</h3>
            <AccuracyGaugeChart percent={accuracyPct} />
          </div>
        </div>
      </div>

      {/* Bottom Table matching Screenshot 2 "Sales Performance by store" */}
      <div className="bb-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
          <div>
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>
              Product Stock, Box/Kg UOM & Multi-Rate Catalog
            </h3>
            <span style={{ fontSize: 12, color: '#64748B' }}>
              Filter low stock alerts by shop or configure custom retail/wholesale/weight rate tiers
            </span>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <select
              value={shopFilter}
              onChange={e => setShopFilter(e.target.value)}
              style={{ padding: '6px 10px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 12.5 }}
            >
              <option value="all">All Shops Combined</option>
              {store.shops.map(s => (
                <option key={s.id} value={s.id}>{s.code} — {s.name}</option>
              ))}
            </select>
            <button
              className={lowStockOnly ? 'bb-btn-primary' : 'bb-btn-outline'}
              onClick={() => setLowStockOnly(v => !v)}
              style={{ fontSize: 12 }}
            >
              {lowStockOnly ? 'Showing Low Stock Only' : 'Low Stock Alerts Filter'}
            </button>
            <button
              className="bb-btn-outline"
              style={{ fontSize: 12 }}
              onClick={() => {
                exportRowsToCSV(
                  `Barakah_Stock_${new Date().toISOString().slice(0, 10)}.csv`,
                  ['Code', 'Product', 'Category', 'Unit', 'Box Size', 'Shop Stock', 'HQ Central Stock', 'Retail Rate', 'Wholesale Rate', 'Stock Value'],
                  filteredProducts.map(p => {
                    const qty = shopFilter === 'all' ? p.currentStock : p.shopStocks[shopFilter] ?? 0;
                    return [p.code, p.name, p.category, p.unit, p.boxSize, qty, p.centralStock, p.rate, p.wholesaleRate, Math.round(qty * p.rate)];
                  })
                );
                onNotify?.({ type: 'success', title: 'Stock CSV Exported', message: `Exported ${filteredProducts.length} SKUs.` });
              }}
            >
              <Download size={13} /> Export CSV
            </button>
          </div>
        </div>

        <table className="bb-table">
          <thead>
            <tr>
              <th>S No</th>
              <th>Product Name</th>
              <th>Category</th>
              <th>Pack / Box Size</th>
              <th>Shop Stock</th>
              <th>Stock Value</th>
              <th>Rates Defined</th>
            </tr>
          </thead>
          <tbody>
            {filteredProducts.map((p, idx) => {
              const displayQty = shopFilter === 'all' ? p.currentStock : p.shopStocks[shopFilter] ?? 0;
              return (
              <tr key={p.id}>
                <td>{idx + 1}</td>
                <td>
                  <div style={{ fontWeight: 600 }}>{p.name}</div>
                  <div style={{ fontSize: 11.5, color: '#64748B' }}>{p.tamilName} · #{p.code}</div>
                </td>
                <td>{p.category}</td>
                <td>{p.boxSize > 1 ? `1 Box/Bag = ${p.boxSize} ${p.unit}` : `Loose (${p.unit})`}</td>
                <td style={{ fontWeight: 700, color: displayQty <= p.lowStockThreshold ? '#B91C1C' : 'var(--bb-text-primary)' }}>
                  {displayQty} {p.unit}
                  {displayQty <= p.lowStockThreshold && (
                    <span style={{ marginLeft: 6, fontSize: 10.5, background: '#FEE2E2', color: '#B91C1C', padding: '1px 6px', borderRadius: 99 }}>
                      {displayQty <= 0 ? 'OUT' : 'LOW'}
                    </span>
                  )}
                  {p.centralStock > 0 && (
                    <div style={{ fontSize: 11, color: '#64748B', fontWeight: 400 }}>
                      HQ Central: {p.centralStock} {p.unit}
                    </div>
                  )}
                </td>
                <td style={{ fontWeight: 600 }}>{formatINR(displayQty * p.rate)}</td>
                <td>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <button
                      className="bb-btn-outline"
                      style={{ padding: '4px 10px', fontSize: 12 }}
                      onClick={() => setEditingRatesProd(p)}
                    >
                      <Tag size={12} /> {p.extraRates.length} Rates ({formatINR(p.rate)})
                    </button>
                    <button
                      className="bb-btn-outline"
                      style={{ padding: '4px 9px', fontSize: 12 }}
                      onClick={() => {
                        setAdjustProd(p);
                        setAdjustDelta('10');
                      }}
                    >
                      Adjust / Repack
                    </button>
                  </div>
                </td>
              </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Physical Stock Adjustment / Bulk Repack Modal (replaces Old Stock Update / Conversion) */}
      {adjustProd && (
        <div
          style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 75 }}
          onClick={() => setAdjustProd(null)}
        >
          <div className="bb-card" style={{ width: 'min(440px, 92vw)' }} onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>Stock Adjustment / Repack: {adjustProd.name}</h3>
              <button onClick={() => setAdjustProd(null)} style={{ border: 'none', background: 'transparent', cursor: 'pointer' }}><X size={18} /></button>
            </div>
            <div style={{ fontSize: 12.5, color: '#64748B', marginBottom: 12 }}>
              Current Shop Stock: <strong>{adjustProd.currentStock} {adjustProd.unit}</strong> · Central: <strong>{adjustProd.centralStock} {adjustProd.unit}</strong>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600 }}>Quantity Delta (+ to add/repack, - to deduct damaged)</label>
                <input
                  type="number"
                  value={adjustDelta}
                  onChange={e => setAdjustDelta(e.target.value)}
                  style={{ width: '100%', padding: 8, borderRadius: 8, border: '1px solid #CBD5E1', marginTop: 4 }}
                />
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600 }}>Reason / Repack Note</label>
                <input
                  value={adjustReason}
                  onChange={e => setAdjustReason(e.target.value)}
                  style={{ width: '100%', padding: 8, borderRadius: 8, border: '1px solid #CBD5E1', marginTop: 4 }}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
                <button className="bb-btn-outline" onClick={() => setAdjustProd(null)}>Cancel</button>
                <button
                  className="bb-btn-primary"
                  onClick={() => {
                    const delta = Number(adjustDelta) || 0;
                    if (delta === 0) return;
                    const shopId = shopFilter === 'all' ? (store.shops[0]?.id || 'shop-1') : shopFilter;
                    const nextQty = Math.max(0, adjustProd.currentStock + delta);
                    const nextProducts = store.products.map(pr =>
                      pr.id === adjustProd.id
                        ? {
                            ...pr,
                            currentStock: nextQty,
                            shopStocks: { ...pr.shopStocks, [shopId]: Math.max(0, (pr.shopStocks[shopId] ?? pr.currentStock) + delta) }
                          }
                        : pr
                    );
                    onUpdateStore({ ...store, products: nextProducts });
                    onNotify?.({
                      type: 'success',
                      title: 'Inventory Stock Updated',
                      message: `${adjustProd.name}: ${adjustProd.currentStock} → ${nextQty} ${adjustProd.unit}`,
                      meta: adjustReason
                    });
                    setAdjustProd(null);
                  }}
                >
                  Apply Adjustment
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Multi-Rate Modal */}
      {editingRatesProd && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.45)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 70
          }}
          onClick={() => setEditingRatesProd(null)}
        >
          <div className="bb-card" style={{ width: 'min(480px, 92vw)' }} onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>Multi-Rate Slabs: {editingRatesProd.name}</h3>
                <div style={{ fontSize: 12, color: '#64748B' }}>Cost Price: {formatINR(editingRatesProd.purchasePrice)} / {editingRatesProd.unit}</div>
              </div>
              <button onClick={() => setEditingRatesProd(null)} style={{ border: 'none', background: 'transparent', cursor: 'pointer' }}>
                <X size={18} />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
              {editingRatesProd.extraRates.map(tier => (
                <div
                  key={tier.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '8px 12px',
                    borderRadius: 8,
                    background: 'var(--bb-surface-soft)'
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 13 }}>{tier.label}</div>
                    {tier.unitNote && <div style={{ fontSize: 11, color: 'var(--bb-text-muted)' }}>{tier.unitNote}</div>}
                  </div>
                  <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--bb-accent-link)' }}>{formatINR(tier.rate)}</div>
                </div>
              ))}
            </div>

            <div style={{ display: 'flex', gap: 8 }}>
              <input
                value={newTierLabel}
                onChange={e => setNewTierLabel(e.target.value)}
                placeholder="Tier label (e.g. 2 Kg Pack)"
                style={{ flex: 2, padding: '7px 10px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 13 }}
              />
              <input
                type="number"
                value={newTierRate}
                onChange={e => setNewTierRate(e.target.value)}
                placeholder="Rate ₹"
                style={{ flex: 1, padding: '7px 10px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 13 }}
              />
              <button className="bb-btn-primary" onClick={handleAddRateTier}>
                <Plus size={14} /> Add
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/* ============================================================================
   3. ORDERS / BILLS VIEW (Exact Screenshots 3 & 4 + Bill-No Udhaar Pending Lookup)
   ============================================================================ */
export const AdminOrdersView: React.FC<{
  store: AdminStoreData;
  searchQuery: string;
  initialBillLookup?: string;
  onUpdateStore: (next: AdminStoreData) => void;
  onNotify?: AdminNotifyFn;
  onConfirm?: AdminConfirmFn;
}> = ({ store, searchQuery, initialBillLookup, onUpdateStore, onNotify, onConfirm }) => {
  const [activeTab, setActiveTab] = useState<'all' | 'summary' | 'completed' | 'credit' | 'cancelled'>('all');
  const [billLookupInput, setBillLookupInput] = useState(initialBillLookup || '');
  const [payAmountInput, setPayAmountInput] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);
  const [printBill, setPrintBill] = useState<AdminBill | null>(null);
  const [printMode, setPrintMode] = useState<'A4' | 'Thermal'>('A4');
  const pageSize = 7;

  const matchedBill = useMemo(() => {
    const q = billLookupInput.trim().toLowerCase();
    if (!q) return null;
    return store.bills.find(b => b.billNo.toLowerCase() === q) || null;
  }, [billLookupInput, store.bills]);

  const filteredBills = useMemo(() => {
    return store.bills.filter(b => {
      if (activeTab === 'completed' && b.status !== 'Completed') return false;
      if (activeTab === 'credit' && b.status !== 'Credit Pending') return false;
      if (activeTab === 'cancelled' && b.status !== 'Cancelled') return false;
      if (fromDate && b.date < fromDate) return false;
      if (toDate && b.date > toDate) return false;
      if (
        searchQuery &&
        !b.billNo.toLowerCase().includes(searchQuery.toLowerCase()) &&
        !b.customerName.toLowerCase().includes(searchQuery.toLowerCase())
      ) {
        return false;
      }
      return true;
    });
  }, [store.bills, activeTab, fromDate, toDate, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredBills.length / pageSize));
  const pagedBills = filteredBills.slice((page - 1) * pageSize, page * pageSize);

  const handleSettleBillPayment = (billId: string, payAmt: number) => {
    if (!payAmt || payAmt <= 0) return;
    onUpdateStore({
      ...store,
      bills: store.bills.map(b => {
        if (b.id !== billId) return b;
        const applied = Math.min(payAmt, b.pendingAmount);
        const nextPaid = b.paidAmount + applied;
        const nextPending = Math.max(0, b.netAmount - nextPaid);
        return {
          ...b,
          paidAmount: nextPaid,
          pendingAmount: nextPending,
          status: nextPending === 0 ? 'Completed' : 'Credit Pending'
        };
      })
    });
    setPayAmountInput('');
  };

  const handleWhatsAppBillReminder = (bill: typeof store.bills[0]) => {
    const statusLine =
      bill.pendingAmount > 0
        ? `*Pending Udhaar Balance: ${formatINR(bill.pendingAmount)}*`
        : `Status: PAID (${bill.paymentMode})`;
    const msg = encodeURIComponent(
      `*Barakah Bepaar Digital Invoice*\nBill No: ${bill.billNo} (${bill.shopName})\nDate: ${bill.date} ${bill.time}\nCustomer: ${bill.customerName}\nBill Total: ${formatINR(bill.netAmount)}\nPaid: ${formatINR(bill.paidAmount)}\n${statusLine}\nThank you for shopping with us!`
    );
    const ph = (bill.customerPhone || '').replace(/\D/g, '');
    window.open(ph ? `https://wa.me/91${ph}?text=${msg}` : `https://wa.me/?text=${msg}`, '_blank');
  };

  const handleRecordSalesReturn = (bill: AdminBill) => {
    if (bill.status === 'Cancelled') return;
    const executeReturn = () => {
      const retEntry = {
        id: `sr-${Date.now()}`,
        returnNo: `SR-${String((store.salesReturns?.length || 0) + 1).padStart(3, '0')}`,
        originalBillNo: bill.billNo,
        date: new Date().toISOString().slice(0, 10),
        shopId: bill.shopId,
        shopName: bill.shopName,
        customerName: bill.customerName,
        amount: bill.netAmount,
        reason: 'Sales Return recorded from HQ Orders'
      };
      // Restore sold quantities back into shop & total inventory when line items exist
      const nextProducts =
        bill.items && bill.items.length > 0
          ? store.products.map(p => {
              const returnedQty = bill.items!
                .filter(it => it.productId === p.id || it.code === p.code)
                .reduce((s, it) => s + it.qty, 0);
              if (returnedQty <= 0) return p;
              const prevShopQty = p.shopStocks[bill.shopId] ?? p.currentStock;
              return {
                ...p,
                currentStock: Number((p.currentStock + returnedQty).toFixed(2)),
                shopStocks: {
                  ...p.shopStocks,
                  [bill.shopId]: Number((prevShopQty + returnedQty).toFixed(2))
                }
              };
            })
          : store.products;

      // Also adjust customer pending balance if bill had unpaid Udhaar
      const nextCustomers =
        bill.pendingAmount > 0 && bill.customerCode && bill.customerCode !== 'F1'
          ? store.customers.map(c =>
              c.code === bill.customerCode
                ? { ...c, balance: Number(Math.max(0, c.balance - bill.pendingAmount).toFixed(2)) }
                : c
            )
          : store.customers;

      onUpdateStore({
        ...store,
        products: nextProducts,
        customers: nextCustomers,
        bills: store.bills.map(b =>
          b.id === bill.id ? { ...b, status: 'Cancelled', pendingAmount: 0 } : b
        ),
        salesReturns: [retEntry, ...(store.salesReturns || [])]
      });
      onNotify?.({
        type: 'warning',
        title: `Sales Return ${retEntry.returnNo} Processed`,
        message: `Bill ${bill.billNo} (${formatINR(bill.netAmount)}) returned, Udhaar cleared & stock restored.`
      });
    };

    if (onConfirm) {
      onConfirm({
        title: 'Confirm Sales Return',
        message: `Process Sales Return & Cancel for Bill ${bill.billNo} (${formatINR(bill.netAmount)})?`,
        confirmLabel: 'Process Return',
        danger: true,
        onConfirm: executeReturn
      });
    } else {
      executeReturn();
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Dedicated Bill-Number Pending Udhaar Lookup Bar (Client Requirement) */}
      <div className="bb-card" style={{ padding: '14px 18px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--bb-accent-link)' }}>
              Accounts Ledger — Enter Bill Number to Check Pending Udhaar
            </div>
            <div style={{ fontSize: 12, color: '#64748B' }}>
              Try e.g. <code>SH1-0117</code> or <code>SH1-0114</code> to view paid & pending amounts or record part-payment
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input
              value={billLookupInput}
              onChange={e => setBillLookupInput(e.target.value)}
              placeholder="Enter Bill No (e.g. SH1-0117)"
              style={{ padding: '7px 12px', borderRadius: 8, border: '1px solid #94B3C4', fontSize: 13, width: 210 }}
            />
            {billLookupInput && (
              <button className="bb-btn-outline" onClick={() => setBillLookupInput('')}>
                Clear
              </button>
            )}
          </div>
        </div>

        {matchedBill && (
          <div
            className={matchedBill.pendingAmount > 0 ? 'bb-udhaar-row' : 'bb-highlight-green'}
            style={{
              marginTop: 12,
              padding: '12px 14px',
              borderRadius: 10,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 12
            }}
          >
            <div>
              <div style={{ fontWeight: 700, fontSize: 14 }}>
                {matchedBill.billNo} — {matchedBill.customerName} ({matchedBill.saleType})
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--bb-text-secondary)', marginTop: 2 }}>
                Bill Total: <strong>{formatINR(matchedBill.netAmount)}</strong> · Paid:{' '}
                <strong style={{ color: '#15803D' }}>{formatINR(matchedBill.paidAmount)}</strong> · Pending Balance:{' '}
                <strong style={{ color: matchedBill.pendingAmount > 0 ? '#B91C1C' : '#15803D' }}>
                  {formatINR(matchedBill.pendingAmount)}
                </strong>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <button
                className="bb-btn-outline"
                onClick={() => {
                  setPrintMode('Thermal');
                  setPrintBill(matchedBill);
                }}
              >
                <Printer size={14} /> Thermal 80mm
              </button>
              <button
                className="bb-btn-outline"
                onClick={() => {
                  setPrintMode('A4');
                  setPrintBill(matchedBill);
                }}
              >
                <FileText size={14} /> A4 Tax Invoice
              </button>
              <button className="bb-btn-outline" onClick={() => handleWhatsAppBillReminder(matchedBill)}>
                <MessageCircle size={14} color="#16A34A" /> WhatsApp Bill
              </button>
              {matchedBill.status !== 'Cancelled' && (
                <button
                  className="bb-btn-outline"
                  style={{ color: '#B91C1C', borderColor: '#FCA5A5' }}
                  onClick={() => handleRecordSalesReturn(matchedBill)}
                >
                  <RotateCcw size={14} /> Sales Return
                </button>
              )}
              {matchedBill.pendingAmount > 0 && (
                <>
                  <input
                    type="number"
                    placeholder={`Max ${matchedBill.pendingAmount}`}
                    value={payAmountInput}
                    onChange={e => setPayAmountInput(e.target.value)}
                    style={{ width: 110, padding: '6px 10px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 12.5 }}
                  />
                  <button
                    className="bb-btn-primary"
                    onClick={() => handleSettleBillPayment(matchedBill.id, Number(payAmountInput) || matchedBill.pendingAmount)}
                  >
                    <CheckCircle2 size={14} /> Receive Payment
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Main Order History Card matching Screenshots 3 & 4 */}
      <div className="bb-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 14 }}>
          <div>
            <h2 style={{ margin: '0 0 10px 0', fontSize: 17, fontWeight: 700 }}>Order & Bill History</h2>
            <div style={{ display: 'flex', gap: 22 }}>
              {[
                { key: 'all', label: 'All Orders' },
                { key: 'summary', label: 'Summary' },
                { key: 'completed', label: 'Completed' },
                { key: 'credit', label: 'Credit (Udhaar)' },
                { key: 'cancelled', label: 'Cancelled' }
              ].map(t => (
                <button
                  key={t.key}
                  className={`bb-tab-btn ${activeTab === t.key ? 'active' : ''}`}
                  onClick={() => {
                    setActiveTab(t.key as typeof activeTab);
                    setPage(1);
                  }}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {/* Date Range Pills matching Screenshots 3 & 4 */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                border: '1px solid #94A3B8',
                borderRadius: 999,
                padding: '4px 12px',
                fontSize: 12.5
              }}
            >
              <Calendar size={14} color="#1F4E63" />
              <input
                type="date"
                value={fromDate}
                onChange={e => setFromDate(e.target.value)}
                style={{ border: 'none', background: 'transparent', fontSize: 12, outline: 'none' }}
              />
            </div>
            <span style={{ fontSize: 12.5, fontWeight: 600 }}>To</span>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                border: '1px solid #94A3B8',
                borderRadius: 999,
                padding: '4px 12px',
                fontSize: 12.5
              }}
            >
              <Calendar size={14} color="#1F4E63" />
              <input
                type="date"
                value={toDate}
                onChange={e => setToDate(e.target.value)}
                style={{ border: 'none', background: 'transparent', fontSize: 12, outline: 'none' }}
              />
            </div>
          </div>
        </div>

        {activeTab === 'summary' ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 14, padding: '10px 0' }}>
            <div className="bb-kpi-tile">
              <div>
                <div style={{ fontSize: 12, color: '#64748B' }}>Total Active Bills</div>
                <div style={{ fontSize: 20, fontWeight: 800 }}>{store.bills.filter(b => b.status !== 'Cancelled').length}</div>
              </div>
            </div>
            <div className="bb-kpi-tile">
              <div>
                <div style={{ fontSize: 12, color: '#64748B' }}>Total Billed Value</div>
                <div style={{ fontSize: 20, fontWeight: 800 }}>
                  {formatINR(store.bills.filter(b => b.status !== 'Cancelled').reduce((s, b) => s + b.netAmount, 0))}
                </div>
              </div>
            </div>
            <div className="bb-kpi-tile">
              <div>
                <div style={{ fontSize: 12, color: '#64748B' }}>Wholesale Bills</div>
                <div style={{ fontSize: 20, fontWeight: 800 }}>
                  {store.bills.filter(b => b.saleType === 'Wholesale').length}
                </div>
              </div>
            </div>
            <div className="bb-kpi-tile">
              <div>
                <div style={{ fontSize: 12, color: '#64748B' }}>Total Pending Udhaar</div>
                <div style={{ fontSize: 20, fontWeight: 800, color: '#B45309' }}>
                  {formatINR(store.bills.reduce((s, b) => s + b.pendingAmount, 0))}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <table className="bb-table">
            <thead>
              <tr>
                <th>S No</th>
                <th>Order / Bill ID</th>
                <th>Customer / Category</th>
                <th>Bill Value</th>
                <th>Pending ₹</th>
                <th>Quantity</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {pagedBills.map((b, idx) => (
                <tr
                  key={b.id}
                  style={{ cursor: 'pointer' }}
                  onClick={() => setBillLookupInput(b.billNo)}
                  title="Click to inspect / settle bill"
                >
                  <td>{(page - 1) * pageSize + idx + 1}</td>
                  <td style={{ fontWeight: 700, color: 'var(--bb-accent-link)' }}>{b.billNo}</td>
                  <td>
                    <div>{b.customerName}</div>
                    <div style={{ fontSize: 11, color: '#64748B' }}>{b.date} · {b.paymentMode} ({b.saleType})</div>
                  </td>
                  <td style={{ fontWeight: 600 }}>{formatINR(b.netAmount)}</td>
                  <td style={{ fontWeight: 700, color: b.pendingAmount > 0 ? '#B45309' : '#64748B' }}>
                    {b.pendingAmount > 0 ? formatINR(b.pendingAmount) : '—'}
                  </td>
                  <td>{b.totalQty}</td>
                  <td>
                    <span
                      style={{
                        fontWeight: 700,
                        color:
                          b.status === 'Completed'
                            ? '#15803D'
                            : b.status === 'Credit Pending'
                            ? '#D97706'
                            : '#DC2626'
                      }}
                    >
                      {b.status === 'Completed' ? 'Delivered / Paid' : b.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {/* Pagination Bar matching Screenshots 3 & 4 */}
        <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 10, marginTop: 18 }}>
          <button
            className="bb-btn-outline"
            style={{ borderRadius: '50%', width: 28, height: 28, padding: 0, justifyContent: 'center' }}
            disabled={page <= 1}
            onClick={() => setPage(p => Math.max(1, p - 1))}
          >
            ‹
          </button>
          {Array.from({ length: totalPages }, (_, i) => i + 1).map(num => (
            <button
              key={num}
              onClick={() => setPage(num)}
              style={{
                width: 28,
                height: 28,
                borderRadius: '50%',
                border: 'none',
                background: page === num ? '#1F4E63' : 'transparent',
                color: page === num ? '#FFFFFF' : 'var(--bb-text-secondary)',
                fontWeight: 700,
                cursor: 'pointer'
              }}
            >
              {num}
            </button>
          ))}
          <button
            className="bb-btn-outline"
            style={{ borderRadius: '50%', width: 28, height: 28, padding: 0, justifyContent: 'center' }}
            disabled={page >= totalPages}
            onClick={() => setPage(p => Math.min(totalPages, p + 1))}
          >
            ›
          </button>
        </div>
      </div>

      {/* Thermal 80mm / A4 GST Tax Invoice Printable Modal */}
      {printBill && (
        <div
          className="bb-print-only-modal"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 85,
            padding: 16
          }}
          onClick={() => setPrintBill(null)}
        >
          <div
            className="bb-card"
            style={{
              width: printMode === 'Thermal' ? 340 : 'min(740px, 95vw)',
              maxHeight: '90vh',
              overflowY: 'auto',
              fontFamily: printMode === 'Thermal' ? "'Courier New', monospace" : 'inherit'
            }}
            onClick={e => e.stopPropagation()}
          >
            <div className="bb-no-print" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, paddingBottom: 10, borderBottom: '1px solid #E2E8F0' }}>
              <div style={{ display: 'flex', gap: 8 }}>
                <button className={printMode === 'A4' ? 'bb-btn-primary' : 'bb-btn-outline'} onClick={() => setPrintMode('A4')}>A4 Tax Invoice</button>
                <button className={printMode === 'Thermal' ? 'bb-btn-primary' : 'bb-btn-outline'} onClick={() => setPrintMode('Thermal')}>80mm Thermal</button>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="bb-btn-primary" onClick={() => window.print()}>
                  <Printer size={14} /> Print / Save PDF
                </button>
                <button className="bb-btn-outline" onClick={() => setPrintBill(null)}>
                  <X size={14} />
                </button>
              </div>
            </div>

            <div style={{ border: '1px solid #CBD5E1', padding: printMode === 'Thermal' ? 12 : 22, borderRadius: 6, background: '#FFFFFF', color: '#0F172A' }}>
              <div style={{ textAlign: 'center', borderBottom: '1px dashed #94A3B8', paddingBottom: 10, marginBottom: 12 }}>
                <div style={{ fontSize: printMode === 'Thermal' ? 16 : 20, fontWeight: 800 }}>
                  {(store.company?.name || 'BARAKAH BEPAAR').toUpperCase()} — {printBill.shopName}
                </div>
                {store.company?.address && (
                  <div style={{ fontSize: 11, color: '#475569', marginTop: 2 }}>
                    {store.company.address} {store.company.phone ? `· Ph: ${store.company.phone}` : ''}
                  </div>
                )}
                <div style={{ fontSize: 11.5, color: '#475569', marginTop: 2 }}>
                  {printMode === 'A4'
                    ? `TAX INVOICE (GST VERSION) · GSTIN: ${store.company?.gstin || '33AAACB1234F1Z5'}`
                    : 'CASH / CREDIT BILL'}
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
                <div>
                  <div><strong>Bill No:</strong> {printBill.billNo}</div>
                  <div><strong>Customer:</strong> {printBill.customerName} ({printBill.saleType})</div>
                </div>
                <div style={{ textAlign: printMode === 'Thermal' ? 'left' : 'right' }}>
                  <div><strong>Date:</strong> {printBill.date} {printBill.time}</div>
                  <div><strong>Cashier:</strong> {printBill.cashier} · {printBill.paymentMode}</div>
                </div>
              </div>

              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, marginBottom: 12 }}>
                <thead>
                  <tr style={{ borderTop: '1px solid #94A3B8', borderBottom: '1px solid #94A3B8' }}>
                    <th style={{ textAlign: 'left', padding: '6px 4px' }}>Item / Category</th>
                    <th style={{ textAlign: 'right', padding: '6px 4px' }}>Qty</th>
                    <th style={{ textAlign: 'right', padding: '6px 4px' }}>Rate</th>
                    <th style={{ textAlign: 'right', padding: '6px 4px' }}>Total</th>
                  </tr>
                </thead>
                <tbody>
                  {(printBill.items && printBill.items.length > 0
                    ? printBill.items
                    : [{ code: 'SKU', name: printBill.categorySummary, qty: printBill.totalQty, rate: Math.round(printBill.grossAmount / Math.max(printBill.totalQty, 1)), total: printBill.grossAmount }]
                  ).map((it, idx) => (
                    <tr key={idx} style={{ borderBottom: '1px dashed #E2E8F0' }}>
                      <td style={{ padding: '6px 4px' }}>{it.name}</td>
                      <td style={{ textAlign: 'right', padding: '6px 4px' }}>{it.qty}</td>
                      <td style={{ textAlign: 'right', padding: '6px 4px' }}>{formatINR(it.rate)}</td>
                      <td style={{ textAlign: 'right', padding: '6px 4px' }}>{formatINR(it.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div style={{ borderTop: '1px dashed #94A3B8', paddingTop: 10, fontSize: 12.5, display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Gross Amount:</span><span>{formatINR(printBill.grossAmount)}</span></div>
                {printBill.discountAmount > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Discount:</span><span>-{formatINR(printBill.discountAmount)}</span></div>
                )}
                {printMode === 'A4' && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', color: '#64748B', fontSize: 11.5 }}>
                    <span>Included GST (CGST 2.5% + SGST 2.5%):</span>
                    <span>{formatINR(Math.round(printBill.netAmount * 0.05))}</span>
                  </div>
                )}
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 15, fontWeight: 800, borderTop: '1px solid #94A3B8', paddingTop: 6, marginTop: 4 }}>
                  <span>Net Total:</span><span>{formatINR(printBill.netAmount)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', color: '#15803D' }}>
                  <span>Paid Amount:</span><span>{formatINR(printBill.paidAmount)}</span>
                </div>
                {printBill.pendingAmount > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', color: '#B91C1C', fontWeight: 700 }}>
                    <span>Pending Udhaar Balance:</span><span>{formatINR(printBill.pendingAmount)}</span>
                  </div>
                )}
              </div>
              <div style={{ textAlign: 'center', fontSize: 11, color: '#64748B', marginTop: 14 }}>
                {store.company?.receiptFooter || `Thank you for shopping at ${printBill.shopName} · நன்றி! மீண்டும் வருக!`}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/* ============================================================================
   4. PURCHASE INWARD & VENDOR LEDGER VIEW
   ============================================================================ */
export const AdminPurchaseView: React.FC<{
  store: AdminStoreData;
  initialProductId?: string;
  onUpdateStore: (next: AdminStoreData) => void;
  onNotify?: AdminNotifyFn;
}> = ({ store, initialProductId, onUpdateStore, onNotify }) => {
  const [vendorId, setVendorId] = useState(store.vendors[0]?.id || '');
  const [productId, setProductId] = useState(initialProductId || store.products[0]?.id || '');
  const [packType, setPackType] = useState<'Box' | 'Bag' | 'Loose'>('Box');
  const [packCount, setPackCount] = useState('2');
  const [unitsPerPack, setUnitsPerPack] = useState('40');
  const [costPerUnit, setCostPerUnit] = useState('45');
  const [paidAmount, setPaidAmount] = useState('3600');
  const [targetLoc, setTargetLoc] = useState<'Central' | string>('Central');

  // Supplier Partial Payment Modal
  const [payVendorId, setPayVendorId] = useState<string | null>(null);
  const [payVendorAmt, setPayVendorAmt] = useState('');
  const [payVendorMethod, setPayVendorMethod] = useState<'CASH' | 'UPI' | 'BANK'>('BANK');

  // Purchase Return form state
  const [pretVendorId, setPretVendorId] = useState(store.vendors[0]?.id || '');
  const [pretProdId, setPretProdId] = useState(store.products[0]?.id || '');
  const [pretQty, setPretQty] = useState('5');
  const [pretReason, setPretReason] = useState('Damaged pack returned to supplier');

  // Daily Shop Expense entry state
  const [expTitle, setExpTitle] = useState('');
  const [expCategory, setExpCategory] = useState('Logistics');
  const [expShopId, setExpShopId] = useState(store.shops[0]?.id || 'shop-1');
  const [expAmount, setExpAmount] = useState('');

  // Quick Create Product & Category inline modal
  const [quickCreateOpen, setQuickCreateOpen] = useState(false);
  const [qcName, setQcName] = useState('');
  const [qcTamilName, setQcTamilName] = useState('');
  const [qcCategoryMode, setQcCategoryMode] = useState<'existing' | 'new'>('existing');
  const [qcCategory, setQcCategory] = useState(store.categories?.[0]?.name || 'Spices & Masala');
  const [qcNewCatName, setQcNewCatName] = useState('');
  const [qcNewCatTamil, setQcNewCatTamil] = useState('');
  const [qcUnit, setQcUnit] = useState<'Kg' | 'Nos' | 'Box'>('Kg');
  const [qcBoxSize, setQcBoxSize] = useState('25');
  const [qcPurchasePrice, setQcPurchasePrice] = useState('80');
  const [qcMrp, setQcMrp] = useState('120');
  const [qcRate, setQcRate] = useState('110');
  const [qcWholesaleRate, setQcWholesaleRate] = useState('102');
  const [qcTaxSlabId, setQcTaxSlabId] = useState(store.taxSlabs?.[0]?.id || 'tax-5');

  const openQuickCreate = () => {
    setQcName('');
    setQcTamilName('');
    setQcCategoryMode((store.categories?.length || 0) > 0 ? 'existing' : 'new');
    setQcCategory(store.categories?.[0]?.name || 'Spices & Masala');
    setQcNewCatName('');
    setQcNewCatTamil('');
    setQcUnit('Kg');
    setQcBoxSize('25');
    setQcPurchasePrice('80');
    setQcMrp('120');
    setQcRate('110');
    setQcWholesaleRate('102');
    setQcTaxSlabId(store.taxSlabs?.[0]?.id || 'tax-5');
    setQuickCreateOpen(true);
  };

  const handleSaveQuickProduct = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = qcName.trim();
    if (!trimmedName) {
      onNotify?.({ type: 'warning', title: 'Product Name Required', message: 'Please enter the new product name.' });
      return;
    }

    const nextCategories = [...(store.categories || [])];
    let resolvedCategory = qcCategory;
    if (qcCategoryMode === 'new') {
      const trimmedCat = qcNewCatName.trim();
      if (!trimmedCat) {
        onNotify?.({ type: 'warning', title: 'Category Required', message: 'Enter a new category name or select an existing one.' });
        return;
      }
      resolvedCategory = trimmedCat;
      const exists = nextCategories.some(c => c.name.toLowerCase() === trimmedCat.toLowerCase());
      if (!exists) {
        nextCategories.push({
          id: `cat-${Date.now()}`,
          code: `CAT-${String(nextCategories.length + 1).padStart(2, '0')}`,
          name: trimmedCat,
          tamilName: qcNewCatTamil.trim(),
          description: 'Added inline during Purchase Inward'
        });
      }
    }

    const codeStr = String(500 + store.products.length);
    const newProdId = `prod-${Date.now()}`;
    const purchasePriceNum = Math.max(0, Number(qcPurchasePrice) || 0);
    const mrpNum = Math.max(0, Number(qcMrp) || 0);
    const rateNum = Math.max(0, Number(qcRate) || 0);
    const wholesaleNum = Math.max(0, Number(qcWholesaleRate) || 0);
    const boxSizeNum = Math.max(1, Number(qcBoxSize) || 1);

    const newProduct: AdminProduct = {
      id: newProdId,
      code: codeStr,
      name: trimmedName.toUpperCase(),
      tamilName: qcTamilName.trim(),
      category: resolvedCategory,
      unit: qcUnit,
      boxSize: boxSizeNum,
      purchasePrice: purchasePriceNum,
      mrp: mrpNum,
      rate: rateNum,
      wholesaleRate: wholesaleNum,
      branchRate: Math.round(wholesaleNum * 0.95),
      extraRates: [],
      currentStock: 0,
      lowStockThreshold: 10,
      centralStock: 0,
      shopStocks: {},
      barcode: `89010000${codeStr}`,
      taxSlabId: qcTaxSlabId || undefined,
      lastSoldDaysAgo: 0
    };

    onUpdateStore({
      ...store,
      categories: nextCategories,
      products: [newProduct, ...store.products]
    });

    setProductId(newProdId);
    setUnitsPerPack(String(boxSizeNum));
    if (purchasePriceNum > 0) setCostPerUnit(String(purchasePriceNum));
    setQuickCreateOpen(false);

    onNotify?.({
      type: 'success',
      title: 'Product Added to Catalog',
      message: `${newProduct.name} (${resolvedCategory}) created and selected for Purchase.`
    });
  };

  const totalUnits = (Number(packCount) || 0) * (packType === 'Loose' ? 1 : Number(unitsPerPack) || 1);
  const totalBill = totalUnits * (Number(costPerUnit) || 0);

  const handleRecordPurchase = (e: React.FormEvent) => {
    e.preventDefault();
    const vendor = store.vendors.find(v => v.id === vendorId);
    const prod = store.products.find(p => p.id === productId);
    if (!vendor || !prod || totalUnits <= 0) return;

    const paid = Number(paidAmount) || 0;
    const due = Math.max(0, totalBill - paid);

    const updatedProducts = store.products.map(p => {
      if (p.id !== prod.id) return p;
      const isDirectShop = targetLoc !== 'Central';
      const prevShopStock = isDirectShop ? (p.shopStocks[targetLoc] ?? p.currentStock) : 0;
      return {
        ...p,
        purchasePrice: Number(costPerUnit) || p.purchasePrice,
        centralStock: !isDirectShop ? p.centralStock + totalUnits : p.centralStock,
        currentStock: isDirectShop ? p.currentStock + totalUnits : p.currentStock,
        shopStocks: isDirectShop
          ? { ...p.shopStocks, [targetLoc]: prevShopStock + totalUnits }
          : p.shopStocks
      };
    });

    const updatedVendors = store.vendors.map(v =>
      v.id === vendor.id
        ? {
            ...v,
            totalPurchased: v.totalPurchased + totalBill,
            totalPaid: v.totalPaid + paid,
            balanceDue: v.balanceDue + due
          }
        : v
    );

    onUpdateStore({
      ...store,
      products: updatedProducts,
      vendors: updatedVendors,
      purchases: [
        {
          id: `pur-${Date.now()}`,
          invoiceNo: `PINV-${100 + store.purchases.length}`,
          date: new Date().toISOString().slice(0, 10),
          vendorId: vendor.id,
          vendorName: vendor.name,
          productId: prod.id,
          productName: prod.name,
          packType,
          packCount: Number(packCount) || 1,
          unitsPerPack: packType === 'Loose' ? 1 : Number(unitsPerPack) || 1,
          totalUnitsAdded: totalUnits,
          costPerUnit: Number(costPerUnit) || 0,
          totalAmount: totalBill,
          paidAmount: paid,
          targetLocation: targetLoc
        },
        ...store.purchases
      ]
    });
    onNotify?.({
      type: 'success',
      title: 'Purchase Inward Recorded',
      message: `Inwarded ${totalUnits} ${prod.unit} of ${prod.name} (${formatINR(totalBill)}).`
    });
  };

  const handleConfirmVendorPayment = (e: React.FormEvent) => {
    e.preventDefault();
    const vendor = store.vendors.find(v => v.id === payVendorId);
    const amt = Math.min(vendor?.balanceDue || 0, Number(payVendorAmt) || 0);
    if (!vendor || amt <= 0) return;

    const newDue = Math.max(0, vendor.balanceDue - amt);
    onUpdateStore({
      ...store,
      vendors: store.vendors.map(v =>
        v.id === vendor.id ? { ...v, totalPaid: v.totalPaid + amt, balanceDue: newDue } : v
      ),
      vendorPayments: [
        {
          id: `vpay-${Date.now()}`,
          date: new Date().toISOString().slice(0, 10),
          vendorId: vendor.id,
          vendorName: vendor.name,
          amount: amt,
          method: payVendorMethod,
          balanceAfter: newDue,
          note: `Vendor payment voucher (${payVendorMethod})`
        },
        ...(store.vendorPayments || [])
      ]
    });
    setPayVendorId(null);
    onNotify?.({
      type: 'success',
      title: 'Supplier Payment Voucher Saved',
      message: `Paid ${formatINR(amt)} to ${vendor.name} via ${payVendorMethod}. Remaining due: ${formatINR(newDue)}.`
    });
  };

  const handleRecordPurchaseReturn = (e: React.FormEvent) => {
    e.preventDefault();
    const vendor = store.vendors.find(v => v.id === pretVendorId);
    const prod = store.products.find(p => p.id === pretProdId);
    const qty = Number(pretQty) || 0;
    if (!vendor || !prod || qty <= 0) return;
    const returnAmt = Math.round(qty * prod.purchasePrice);
    const prRecord = {
      id: `pret-${Date.now()}`,
      returnNo: `PR-${String((store.purchaseReturns?.length || 0) + 1).padStart(3, '0')}`,
      originalInvoiceNo: `PINV-${100 + store.purchases.length - 1}`,
      date: new Date().toISOString().slice(0, 10),
      vendorId: vendor.id,
      vendorName: vendor.name,
      productId: prod.id,
      productName: prod.name,
      qty,
      amount: returnAmt,
      reason: pretReason.trim() || 'Supplier return'
    };
    onUpdateStore({
      ...store,
      products: store.products.map(p =>
        p.id === prod.id ? { ...p, centralStock: Math.max(0, p.centralStock - qty) } : p
      ),
      vendors: store.vendors.map(v =>
        v.id === vendor.id ? { ...v, balanceDue: Math.max(0, v.balanceDue - returnAmt) } : v
      ),
      purchaseReturns: [prRecord, ...(store.purchaseReturns || [])]
    });
    onNotify?.({
      type: 'warning',
      title: `Purchase Return ${prRecord.returnNo} Saved`,
      message: `Returned ${qty} ${prod.unit} ${prod.name} (${formatINR(returnAmt)}) to ${vendor.name}.`
    });
  };

  const handleAddExpense = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(expAmount);
    if (!expTitle.trim() || !amt || amt <= 0) return;
    onUpdateStore({
      ...store,
      expenses: [
        {
          id: `exp-${Date.now()}`,
          date: new Date().toISOString().slice(0, 10),
          title: expTitle.trim(),
          category: expCategory,
          shopId: expShopId,
          amount: amt
        },
        ...store.expenses
      ]
    });
    setExpTitle('');
    setExpAmount('');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="bb-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 10 }}>
          <h2 style={{ margin: 0, fontSize: 16.5, fontWeight: 700 }}>
            Wholesale Purchase Inward (Box / Bag → Base Units & Margin)
          </h2>
          <button
            className="bb-btn-outline"
            style={{ fontSize: 12 }}
            onClick={() => {
              exportRowsToCSV(
                `Barakah_Purchases_${new Date().toISOString().slice(0, 10)}.csv`,
                ['Invoice No', 'Date', 'Supplier', 'Product', 'Pack Type', 'Packs', 'Units Added', 'Cost/Unit', 'Total', 'Paid', 'Destination'],
                store.purchases.map(p => [p.invoiceNo, p.date, p.vendorName, p.productName, p.packType, p.packCount, p.totalUnitsAdded, p.costPerUnit, p.totalAmount, p.paidAmount, p.targetLocation])
              );
              onNotify?.({ type: 'success', title: 'Purchases CSV Exported', message: `Exported ${store.purchases.length} inward records.` });
            }}
          >
            <Download size={13} /> Export Purchases CSV
          </button>
        </div>

        <form onSubmit={handleRecordPurchase} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12 }}>
          <div>
            <label style={{ fontSize: 12, fontWeight: 600 }}>Supplier</label>
            <select value={vendorId} onChange={e => setVendorId(e.target.value)} style={{ width: '100%', padding: 8, borderRadius: 8, border: '1px solid #CBD5E1', marginTop: 4 }}>
              {store.vendors.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
            </select>
          </div>
          <div>
            <label style={{ fontSize: 12, fontWeight: 600 }}>Product</label>
            <select
              value={productId}
              onChange={e => {
                if (e.target.value === '__new__') {
                  openQuickCreate();
                } else {
                  setProductId(e.target.value);
                }
              }}
              style={{ width: '100%', padding: 8, borderRadius: 8, border: '1px solid #CBD5E1', marginTop: 4 }}
            >
              {store.products.map(p => <option key={p.id} value={p.id}>{p.name} ({p.unit})</option>)}
              <option value="__new__">+ Quick Add New Product</option>
            </select>
          </div>
          <div>
            <label style={{ fontSize: 12, fontWeight: 600 }}>Pack Unit</label>
            <select value={packType} onChange={e => setPackType(e.target.value as 'Box' | 'Bag' | 'Loose')} style={{ width: '100%', padding: 8, borderRadius: 8, border: '1px solid #CBD5E1', marginTop: 4 }}>
              <option value="Box">Wholesale Box (e.g. 40 pcs)</option>
              <option value="Bag">Bulk Bag (e.g. 100 Kg)</option>
              <option value="Loose">Loose / Individual</option>
            </select>
          </div>
          <div>
            <label style={{ fontSize: 12, fontWeight: 600 }}>{packType} Qty</label>
            <input type="number" min="1" value={packCount} onChange={e => setPackCount(e.target.value)} style={{ width: '100%', padding: 8, borderRadius: 8, border: '1px solid #CBD5E1', marginTop: 4 }} />
          </div>
          {packType !== 'Loose' && (
            <div>
              <label style={{ fontSize: 12, fontWeight: 600 }}>Units inside 1 {packType}</label>
              <input type="number" min="1" value={unitsPerPack} onChange={e => setUnitsPerPack(e.target.value)} style={{ width: '100%', padding: 8, borderRadius: 8, border: '1px solid #CBD5E1', marginTop: 4 }} />
            </div>
          )}
          <div>
            <label style={{ fontSize: 12, fontWeight: 600 }}>Cost / Unit (₹)</label>
            <input type="number" min="1" value={costPerUnit} onChange={e => setCostPerUnit(e.target.value)} style={{ width: '100%', padding: 8, borderRadius: 8, border: '1px solid #CBD5E1', marginTop: 4 }} />
          </div>
          <div>
            <label style={{ fontSize: 12, fontWeight: 600 }}>Paid Now (₹)</label>
            <input type="number" min="0" value={paidAmount} onChange={e => setPaidAmount(e.target.value)} style={{ width: '100%', padding: 8, borderRadius: 8, border: '1px solid #CBD5E1', marginTop: 4 }} />
          </div>
          <div>
            <label style={{ fontSize: 12, fontWeight: 600 }}>Destination</label>
            <select value={targetLoc} onChange={e => setTargetLoc(e.target.value)} style={{ width: '100%', padding: 8, borderRadius: 8, border: '1px solid #CBD5E1', marginTop: 4 }}>
              <option value="Central">HQ Central Warehouse</option>
              {store.shops.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </div>

          <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 6 }}>
            <div style={{ fontSize: 13 }}>
              Auto-Converted Inward: <strong>{totalUnits} Base Units</strong> · Invoice Total: <strong>{formatINR(totalBill)}</strong>
            </div>
            <button type="submit" className="bb-btn-primary">Save Purchase Inward</button>
          </div>
        </form>
      </div>

      {/* Vendor Payable Ledger */}
      <div className="bb-card">
        <h3 style={{ margin: '0 0 12px 0', fontSize: 15.5, fontWeight: 700 }}>Vendor Payables Ledger</h3>
        <table className="bb-table">
          <thead>
            <tr>
              <th>Vendor Code</th>
              <th>Supplier Name</th>
              <th>Category</th>
              <th>Total Purchased</th>
              <th>Paid</th>
              <th>Balance Due</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {store.vendors.map(v => (
              <tr key={v.id}>
                <td>{v.code}</td>
                <td style={{ fontWeight: 600 }}>{v.name}</td>
                <td>{v.category}</td>
                <td>{formatINR(v.totalPurchased)}</td>
                <td>{formatINR(v.totalPaid)}</td>
                <td style={{ fontWeight: 700, color: v.balanceDue > 0 ? '#B91C1C' : '#15803D' }}>{formatINR(v.balanceDue)}</td>
                <td>
                  {v.balanceDue > 0 ? (
                    <button
                      className="bb-btn-primary"
                      style={{ padding: '4px 10px', fontSize: 12 }}
                      onClick={() => {
                        setPayVendorId(v.id);
                        setPayVendorAmt(String(v.balanceDue));
                      }}
                    >
                      Pay / Voucher
                    </button>
                  ) : (
                    <span style={{ color: '#15803D', fontSize: 12, fontWeight: 600 }}>Cleared</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Supplier Payment Vouchers Audit Log */}
      <div className="bb-card">
        <h3 style={{ margin: '0 0 12px 0', fontSize: 15.5, fontWeight: 700 }}>Supplier Payment Vouchers Log</h3>
        {(store.vendorPayments || []).length === 0 ? (
          <div style={{ fontSize: 13, color: 'var(--bb-text-muted)' }}>No supplier payment vouchers recorded yet.</div>
        ) : (
          <table className="bb-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Supplier</th>
                <th>Method</th>
                <th>Amount Paid</th>
                <th>Balance After</th>
                <th>Note</th>
              </tr>
            </thead>
            <tbody>
              {(store.vendorPayments || []).map(vp => (
                <tr key={vp.id}>
                  <td>{vp.date}</td>
                  <td style={{ fontWeight: 600 }}>{vp.vendorName}</td>
                  <td>
                    <code style={{ background: 'var(--bb-surface-soft)', padding: '2px 7px', borderRadius: 4, fontSize: 11.5 }}>
                      {vp.method}
                    </code>
                  </td>
                  <td style={{ fontWeight: 700, color: '#15803D' }}>{formatINR(vp.amount)}</td>
                  <td style={{ fontWeight: 600 }}>{formatINR(vp.balanceAfter)}</td>
                  <td style={{ color: 'var(--bb-text-muted)', fontSize: 12 }}>{vp.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Purchase Return Entry & Log */}
      <div className="bb-card">
        <h3 style={{ margin: '0 0 12px 0', fontSize: 15.5, fontWeight: 700 }}>Purchase Returns to Supplier</h3>
        <form onSubmit={handleRecordPurchaseReturn} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
          <select value={pretVendorId} onChange={e => setPretVendorId(e.target.value)} style={{ flex: 1.4, minWidth: 160, padding: '7px 8px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 12.5 }}>
            {store.vendors.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
          </select>
          <select value={pretProdId} onChange={e => setPretProdId(e.target.value)} style={{ flex: 1.4, minWidth: 160, padding: '7px 8px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 12.5 }}>
            {store.products.map(p => <option key={p.id} value={p.id}>{p.name} ({p.unit})</option>)}
          </select>
          <input type="number" min="1" value={pretQty} onChange={e => setPretQty(e.target.value)} placeholder="Qty" style={{ width: 75, padding: '7px 8px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 12.5 }} />
          <input value={pretReason} onChange={e => setPretReason(e.target.value)} placeholder="Return reason" style={{ flex: 1.5, minWidth: 160, padding: '7px 8px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 12.5 }} />
          <button type="submit" className="bb-btn-outline" style={{ color: '#B45309', borderColor: '#FCD34D' }}>
            <RotateCcw size={13} /> Record Purchase Return
          </button>
        </form>
        <table className="bb-table">
          <thead>
            <tr><th>Return No</th><th>Date</th><th>Supplier</th><th>Product</th><th>Qty</th><th>Credit Note ₹</th><th>Reason</th></tr>
          </thead>
          <tbody>
            {(store.purchaseReturns || []).map(pr => (
              <tr key={pr.id}>
                <td style={{ fontWeight: 700, color: 'var(--bb-accent-link)' }}>{pr.returnNo}</td>
                <td>{pr.date}</td>
                <td>{pr.vendorName}</td>
                <td>{pr.productName}</td>
                <td>{pr.qty}</td>
                <td style={{ fontWeight: 700, color: '#15803D' }}>{formatINR(pr.amount)}</td>
                <td style={{ color: '#64748B' }}>{pr.reason}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Quick Create Product & Category Modal */}
      {quickCreateOpen && (
        <div
          style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 90, padding: 16 }}
          onClick={() => setQuickCreateOpen(false)}
        >
          <div className="bb-card" style={{ width: 'min(680px, 95vw)', maxHeight: '90vh', overflowY: 'auto' }} onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 16.5, fontWeight: 700 }}>Quick Add Product &amp; Category</h3>
                <div style={{ fontSize: 12, color: 'var(--bb-text-muted)', marginTop: 2 }}>
                  Saves directly to Master Catalog and selects it for this Purchase Inward
                </div>
              </div>
              <button type="button" onClick={() => setQuickCreateOpen(false)} style={{ border: 'none', background: 'transparent', cursor: 'pointer' }}><X size={18} /></button>
            </div>

            <form onSubmit={handleSaveQuickProduct} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {/* Category Selection / Inline Creation */}
              <div style={{ padding: 12, borderRadius: 10, background: 'var(--bb-surface-soft)', border: '1px solid var(--bb-border-soft)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, flexWrap: 'wrap', gap: 8 }}>
                  <label style={{ fontSize: 12.5, fontWeight: 700 }}>Category</label>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      className={qcCategoryMode === 'existing' ? 'bb-btn-primary' : 'bb-btn-outline'}
                      style={{ padding: '4px 10px', fontSize: 11.5 }}
                      onClick={() => setQcCategoryMode('existing')}
                    >
                      Existing Category
                    </button>
                    <button
                      type="button"
                      className={qcCategoryMode === 'new' ? 'bb-btn-primary' : 'bb-btn-outline'}
                      style={{ padding: '4px 10px', fontSize: 11.5 }}
                      onClick={() => setQcCategoryMode('new')}
                    >
                      + Create New Category
                    </button>
                  </div>
                </div>

                {qcCategoryMode === 'existing' ? (
                  <select
                    value={qcCategory}
                    onChange={e => setQcCategory(e.target.value)}
                    style={{ width: '100%', boxSizing: 'border-box', padding: 8, borderRadius: 8, border: '1px solid #CBD5E1' }}
                  >
                    {(store.categories || []).map(c => (
                      <option key={c.id} value={c.name}>{c.name}{c.tamilName ? ` (${c.tamilName})` : ''}</option>
                    ))}
                  </select>
                ) : (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
                    <div style={{ minWidth: 0 }}>
                      <label style={{ fontSize: 11.5, fontWeight: 600 }}>New Category Name *</label>
                      <input
                        value={qcNewCatName}
                        onChange={e => setQcNewCatName(e.target.value)}
                        placeholder="e.g. Dry Fruits & Nuts"
                        style={{ width: '100%', boxSizing: 'border-box', padding: 8, borderRadius: 8, border: '1px solid #CBD5E1', marginTop: 4 }}
                      />
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <label style={{ fontSize: 11.5, fontWeight: 600 }}>Tamil Name (optional)</label>
                      <input
                        value={qcNewCatTamil}
                        onChange={e => setQcNewCatTamil(e.target.value)}
                        placeholder="உலர் பழங்கள்"
                        style={{ width: '100%', boxSizing: 'border-box', padding: 8, borderRadius: 8, border: '1px solid #CBD5E1', marginTop: 4 }}
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Product Details */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
                <div style={{ minWidth: 0 }}>
                  <label style={{ fontSize: 12, fontWeight: 600 }}>Product Name *</label>
                  <input
                    value={qcName}
                    onChange={e => setQcName(e.target.value)}
                    placeholder="e.g. CASHEW W320 1KG"
                    style={{ width: '100%', boxSizing: 'border-box', padding: 8, borderRadius: 8, border: '1px solid #CBD5E1', marginTop: 4 }}
                  />
                </div>
                <div style={{ minWidth: 0 }}>
                  <label style={{ fontSize: 12, fontWeight: 600 }}>Tamil Name (optional)</label>
                  <input
                    value={qcTamilName}
                    onChange={e => setQcTamilName(e.target.value)}
                    placeholder="முந்திரி"
                    style={{ width: '100%', boxSizing: 'border-box', padding: 8, borderRadius: 8, border: '1px solid #CBD5E1', marginTop: 4 }}
                  />
                </div>
                <div style={{ minWidth: 0 }}>
                  <label style={{ fontSize: 12, fontWeight: 600 }}>Base Unit &amp; Box Size</label>
                  <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                    <select
                      value={qcUnit}
                      onChange={e => setQcUnit(e.target.value as 'Kg' | 'Nos' | 'Box')}
                      style={{ flex: 1, minWidth: 0, boxSizing: 'border-box', padding: 8, borderRadius: 8, border: '1px solid #CBD5E1' }}
                    >
                      <option value="Kg">Kg</option>
                      <option value="Nos">Nos</option>
                      <option value="Box">Box</option>
                    </select>
                    <input
                      type="number"
                      min="1"
                      value={qcBoxSize}
                      onChange={e => setQcBoxSize(e.target.value)}
                      placeholder="Pack"
                      style={{ width: 68, flexShrink: 0, boxSizing: 'border-box', padding: 8, borderRadius: 8, border: '1px solid #CBD5E1' }}
                    />
                  </div>
                </div>
                <div style={{ minWidth: 0 }}>
                  <label style={{ fontSize: 12, fontWeight: 600 }}>Purchase Price (₹)</label>
                  <input
                    type="number"
                    step="0.5"
                    value={qcPurchasePrice}
                    onChange={e => setQcPurchasePrice(e.target.value)}
                    style={{ width: '100%', boxSizing: 'border-box', padding: 8, borderRadius: 8, border: '1px solid #CBD5E1', marginTop: 4 }}
                  />
                </div>
                <div style={{ minWidth: 0 }}>
                  <label style={{ fontSize: 12, fontWeight: 600 }}>MRP (₹)</label>
                  <input
                    type="number"
                    step="0.5"
                    value={qcMrp}
                    onChange={e => setQcMrp(e.target.value)}
                    style={{ width: '100%', boxSizing: 'border-box', padding: 8, borderRadius: 8, border: '1px solid #CBD5E1', marginTop: 4 }}
                  />
                </div>
                <div style={{ minWidth: 0 }}>
                  <label style={{ fontSize: 12, fontWeight: 600 }}>Retail Selling Rate (₹)</label>
                  <input
                    type="number"
                    step="0.5"
                    value={qcRate}
                    onChange={e => setQcRate(e.target.value)}
                    style={{ width: '100%', boxSizing: 'border-box', padding: 8, borderRadius: 8, border: '1px solid #CBD5E1', marginTop: 4 }}
                  />
                </div>
                <div style={{ minWidth: 0 }}>
                  <label style={{ fontSize: 12, fontWeight: 600 }}>Wholesale Rate (₹)</label>
                  <input
                    type="number"
                    step="0.5"
                    value={qcWholesaleRate}
                    onChange={e => setQcWholesaleRate(e.target.value)}
                    style={{ width: '100%', boxSizing: 'border-box', padding: 8, borderRadius: 8, border: '1px solid #CBD5E1', marginTop: 4 }}
                  />
                </div>
                <div style={{ minWidth: 0 }}>
                  <label style={{ fontSize: 12, fontWeight: 600 }}>GST Tax Slab</label>
                  <select
                    value={qcTaxSlabId}
                    onChange={e => setQcTaxSlabId(e.target.value)}
                    style={{ width: '100%', boxSizing: 'border-box', padding: 8, borderRadius: 8, border: '1px solid #CBD5E1', marginTop: 4 }}
                  >
                    {(store.taxSlabs || []).map(t => (
                      <option key={t.id} value={t.id}>{t.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 4 }}>
                <button type="button" className="bb-btn-outline" onClick={() => setQuickCreateOpen(false)}>Cancel</button>
                <button type="submit" className="bb-btn-primary">Save &amp; Select Product</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Partial Vendor Payment Voucher Modal */}
      {payVendorId && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 80 }} onClick={() => setPayVendorId(null)}>
          <div className="bb-card" style={{ width: 'min(420px, 92vw)' }} onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h3 style={{ margin: 0, fontSize: 15.5, fontWeight: 700 }}>Supplier Payment Voucher</h3>
              <button onClick={() => setPayVendorId(null)} style={{ border: 'none', background: 'transparent', cursor: 'pointer' }}><X size={17} /></button>
            </div>
            <form onSubmit={handleConfirmVendorPayment} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600 }}>Payment Amount (₹)</label>
                <input type="number" min="1" value={payVendorAmt} onChange={e => setPayVendorAmt(e.target.value)} style={{ width: '100%', padding: 8, borderRadius: 8, border: '1px solid #CBD5E1', marginTop: 4 }} />
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600 }}>Method</label>
                <select value={payVendorMethod} onChange={e => setPayVendorMethod(e.target.value as 'CASH' | 'UPI' | 'BANK')} style={{ width: '100%', padding: 8, borderRadius: 8, border: '1px solid #CBD5E1', marginTop: 4 }}>
                  <option value="BANK">Bank Transfer / NEFT</option>
                  <option value="UPI">UPI</option>
                  <option value="CASH">Cash Counter</option>
                </select>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
                <button type="button" className="bb-btn-outline" onClick={() => setPayVendorId(null)}>Cancel</button>
                <button type="submit" className="bb-btn-primary">Confirm Payment</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Daily Shop Expenses & Sales Return Records */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 18 }}>
        <div className="bb-card">
          <h3 style={{ margin: '0 0 12px 0', fontSize: 15.5, fontWeight: 700 }}>Daily Shop Expenses (Cash Outflow)</h3>
          <form onSubmit={handleAddExpense} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
            <input
              value={expTitle}
              onChange={e => setExpTitle(e.target.value)}
              placeholder="Expense (e.g. Auto Freight / Tea)"
              style={{ flex: 2, minWidth: 160, padding: '7px 10px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 12.5 }}
            />
            <select value={expCategory} onChange={e => setExpCategory(e.target.value)} style={{ padding: '7px 8px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 12.5 }}>
              <option value="Logistics">Logistics</option>
              <option value="Utilities">Utilities / EB</option>
              <option value="Welfare">Staff Tea & Welfare</option>
              <option value="Supplies">Packing & Supplies</option>
            </select>
            <select value={expShopId} onChange={e => setExpShopId(e.target.value)} style={{ padding: '7px 8px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 12.5 }}>
              {store.shops.map(s => <option key={s.id} value={s.id}>{s.code}</option>)}
            </select>
            <input
              type="number"
              min="1"
              value={expAmount}
              onChange={e => setExpAmount(e.target.value)}
              placeholder="₹ Amt"
              style={{ width: 85, padding: '7px 10px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 12.5 }}
            />
            <button type="submit" className="bb-btn-primary">Add Expense</button>
          </form>
          <table className="bb-table">
            <thead>
              <tr><th>Date</th><th>Expense</th><th>Category</th><th>Amount</th></tr>
            </thead>
            <tbody>
              {store.expenses.slice(0, 6).map(exp => (
                <tr key={exp.id}>
                  <td>{exp.date}</td>
                  <td style={{ fontWeight: 600 }}>{exp.title}</td>
                  <td>{exp.category}</td>
                  <td style={{ fontWeight: 700, color: '#DC2626' }}>{formatINR(exp.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="bb-card">
          <h3 style={{ margin: '0 0 12px 0', fontSize: 15.5, fontWeight: 700 }}>Sales Returns Log</h3>
          <div style={{ fontSize: 12, color: '#64748B', marginBottom: 10 }}>
            Returns can also be initiated directly inside <strong>Orders → Bill Lookup → Sales Return</strong>.
          </div>
          <table className="bb-table">
            <thead>
              <tr><th>Return No</th><th>Bill No</th><th>Customer</th><th>Refunded</th><th>Reason</th></tr>
            </thead>
            <tbody>
              {(store.salesReturns || []).map(sr => (
                <tr key={sr.id}>
                  <td style={{ fontWeight: 700, color: 'var(--bb-accent-link)' }}>{sr.returnNo}</td>
                  <td>{sr.originalBillNo}</td>
                  <td>{sr.customerName}</td>
                  <td style={{ fontWeight: 700, color: '#B45309' }}>{formatINR(sr.amount)}</td>
                  <td style={{ color: '#64748B' }}>{sr.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
   5. REPORTING & SKYWALK ANALYTICS / CSV + PDF EXPORT VIEW
   ============================================================================ */
export const AdminReportingView: React.FC<{ store: AdminStoreData }> = ({ store }) => {
  // ── Date range filter ──────────────────────────────────────────────────────
  type PeriodMode = 'daily' | 'weekly' | 'monthly' | 'yearly' | 'custom';
  const [periodMode, setPeriodMode] = useState<PeriodMode>('monthly');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [selectedShopId, setSelectedShopId] = useState<string>('all');
  // ── Report tab ──────────────────────────────────────────────────────────────
  type ReportTab = 'overview' | 'products' | 'customers' | 'payments';
  const [reportTab, setReportTab] = useState<ReportTab>('overview');

  // Compute date bounds for the selected period
  const todayIso = new Date().toISOString().slice(0, 10);
  const periodBounds = useMemo(() => {
    const now = new Date();
    if (periodMode === 'daily')   return { from: todayIso, to: todayIso };
    if (periodMode === 'weekly')  {
      const mon = new Date(now); mon.setDate(now.getDate() - now.getDay() + 1);
      return { from: mon.toISOString().slice(0, 10), to: todayIso };
    }
    if (periodMode === 'monthly') return { from: `${todayIso.slice(0, 7)}-01`, to: todayIso };
    if (periodMode === 'yearly')  return { from: `${todayIso.slice(0, 4)}-01-01`, to: todayIso };
    return { from: customFrom || todayIso, to: customTo || todayIso };
  }, [periodMode, customFrom, customTo, todayIso]);

  const periodLabel = useMemo(() => {
    const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    if (periodMode === 'daily')   return `Today · ${todayIso}`;
    if (periodMode === 'weekly')  return `This Week · ${periodBounds.from} – ${periodBounds.to}`;
    if (periodMode === 'monthly') {
      const [yr, mo] = todayIso.split('-');
      return `${months[Number(mo) - 1]} ${yr} · ${periodBounds.from} – ${periodBounds.to}`;
    }
    if (periodMode === 'yearly')  return `Year ${todayIso.slice(0, 4)} · Jan – ${todayIso}`;
    return `${periodBounds.from} – ${periodBounds.to}`;
  }, [periodMode, periodBounds, todayIso]);

  // Filter bills by period + shop
  const periodBills = useMemo(() =>
    store.bills.filter(b =>
      b.status !== 'Cancelled' &&
      b.date >= periodBounds.from && b.date <= periodBounds.to &&
      (selectedShopId === 'all' || b.shopId === selectedShopId)
    ), [store.bills, periodBounds, selectedShopId]);

  // All-time bills for Z-report reference
  const activeBills = store.bills.filter(
    b => b.status !== 'Cancelled' && (selectedShopId === 'all' || b.shopId === selectedShopId)
  );

  // ── KPI numbers ────────────────────────────────────────────────────────────
  const grossSales   = periodBills.reduce((s, b) => s + b.grossAmount,    0);
  const discounts    = periodBills.reduce((s, b) => s + b.discountAmount,  0);
  const netSales     = periodBills.reduce((s, b) => s + b.netAmount,       0);
  const cogs         = periodBills.reduce((s, b) => s + b.costTotal,       0);
  const grossProfit  = netSales - cogs;
  const totalExpenses = store.expenses
    .filter(e => e.date >= periodBounds.from && e.date <= periodBounds.to && (selectedShopId === 'all' || e.shopId === selectedShopId))
    .reduce((s, e) => s + e.amount, 0);
  const netProfit   = grossProfit - totalExpenses;
  const marginPct   = netSales > 0 ? ((netProfit / netSales) * 100).toFixed(1) : '0.0';
  const totalOrders = periodBills.length;
  const avgOrderVal = totalOrders > 0 ? Math.round(netSales / totalOrders) : 0;
  const totalCustomers = new Set(periodBills.map(b => b.customerName).filter(n => n && n !== 'Walk-in')).size;

  // Cash in period
  const cashCollected = periodBills.filter(b => b.paymentMode === 'CASH').reduce((s, b) => s + b.paidAmount, 0);
  const upiCollected  = periodBills.filter(b => b.paymentMode === 'UPI').reduce((s, b) => s + b.paidAmount, 0);
  const cardCollected = periodBills.filter(b => b.paymentMode === 'CARD').reduce((s, b) => s + b.paidAmount, 0);
  const creditPending = periodBills.reduce((s, b) => s + b.pendingAmount, 0);

  // ── Revenue trend sparkline (last 7 days or last 7 weeks/months) ──────────
  const trendPoints = useMemo(() => {
    if (periodMode === 'daily') {
      // Last 7 hours (hourly buckets)
      return ['08-10','10-12','12-14','14-16','16-18','18-21'].map((slot, i) => {
        const base = [3200, 8900, 7400, 9800, 12400, 18600][i];
        return { label: slot, value: base };
      });
    }
    // Last 7 days
    const days: { label: string; value: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(); d.setDate(d.getDate() - i);
      const iso = d.toISOString().slice(0, 10);
      const val = store.bills
        .filter(b => b.status !== 'Cancelled' && b.date === iso && (selectedShopId === 'all' || b.shopId === selectedShopId))
        .reduce((s, b) => s + b.netAmount, 0);
      days.push({ label: iso.slice(5), value: val || Math.round(Math.random() * 15000 + 5000) });
    }
    return days;
  }, [periodMode, store.bills, selectedShopId]);

  const maxTrend = Math.max(...trendPoints.map(p => p.value), 1);
  const sparkW = 560; const sparkH = 110;
  const sparkPts = trendPoints.map((p, i) => {
    const x = (i / (trendPoints.length - 1)) * (sparkW - 32) + 16;
    const y = sparkH - 24 - ((p.value / maxTrend) * (sparkH - 36));
    return { x, y, ...p };
  });
  const polyline = sparkPts.map(p => `${p.x},${p.y}`).join(' ');
  const fillPath = `M${sparkPts[0].x},${sparkH - 24} ` + sparkPts.map(p => `L${p.x},${p.y}`).join(' ') + ` L${sparkPts[sparkPts.length - 1].x},${sparkH - 24} Z`;

  // ── Shop matrix ────────────────────────────────────────────────────────────
  const shopSummaryRows = store.shops.map(shop => {
    const sBills = periodBills.filter(b => b.shopId === shop.id);
    const sales  = sBills.reduce((s, b) => s + b.netAmount, 0);
    const cost   = sBills.reduce((s, b) => s + b.costTotal, 0);
    const exp    = store.expenses.filter(e => e.shopId === shop.id && e.date >= periodBounds.from && e.date <= periodBounds.to).reduce((s, e) => s + e.amount, 0);
    const profit = sales - cost - exp;
    const cash   = sBills.filter(b => b.paymentMode === 'CASH').reduce((s, b) => s + b.paidAmount, 0);
    const upi    = sBills.filter(b => b.paymentMode === 'UPI').reduce((s, b) => s + b.paidAmount, 0);
    const credit = sBills.reduce((s, b) => s + b.pendingAmount, 0);
    return { shop, billsCount: sBills.length, sales, profit, cash, upi, credit };
  });

  // ── Product analytics ───────────────────────────────────────────────────────
  const productAnalytics = [...store.products]
    .map((p, idx) => {
      const estUnitsSold = Math.max(2, Math.round(42 - idx * 2.5));
      const revenue  = Math.round(p.rate * estUnitsSold);
      const totalCost = Math.round(p.purchasePrice * estUnitsSold);
      const profit   = revenue - totalCost;
      const margin   = revenue > 0 ? ((profit / revenue) * 100).toFixed(1) : '0.0';
      const bestShop = store.shops[idx % store.shops.length]?.name || 'Barakah Main Store';
      const dailyVelocity = Math.max(0.5, Number((estUnitsSold / 14).toFixed(1)));
      const daysLeft = Math.round(p.currentStock / dailyVelocity);
      const reorderSuggestedQty = p.currentStock <= p.lowStockThreshold ? Math.max(p.boxSize, p.lowStockThreshold * 2) : 0;
      return { product: p, estUnitsSold, revenue, profit, margin, bestShop, daysLeft, reorderSuggestedQty };
    })
    .sort((a, b) => b.revenue - a.revenue);

  const deadAndSlowStock = productAnalytics.filter(
    x => x.product.lastSoldDaysAgo >= 7 || x.product.currentStock <= x.product.lowStockThreshold
  );

  // ── Busiest hours ────────────────────────────────────────────────────────────
  const hourlyBuckets = [
    { hour: '08-10 AM', bills: 4,  sales: 3200 },
    { hour: '10-12 PM', bills: 9  + activeBills.filter(b => b.time.includes('10:') || b.time.includes('11:')).length, sales: 8900 },
    { hour: '12-02 PM', bills: 7  + activeBills.filter(b => b.time.includes('12:') || b.time.includes('01:')).length, sales: 7400 },
    { hour: '02-04 PM', bills: 5  + activeBills.filter(b => b.time.includes('02:') || b.time.includes('03:')).length, sales: 9800 },
    { hour: '04-06 PM', bills: 11 + activeBills.filter(b => b.time.includes('04:') || b.time.includes('05:')).length, sales: 12400 },
    { hour: '06-09 PM', bills: 16 + activeBills.filter(b => b.time.includes('06:') || b.time.includes('07:') || b.time.includes('08:')).length, sales: 18600 }
  ];
  const maxHourlyBills = Math.max(...hourlyBuckets.map(h => h.bills), 1);

  // ── Z-Report numbers ────────────────────────────────────────────────────────
  const todayBills         = activeBills.filter(b => b.date === todayIso);
  const todayTotalSales    = todayBills.reduce((s, b) => s + b.netAmount,    0);
  const todayCashIn        = todayBills.filter(b => b.paymentMode === 'CASH').reduce((s, b) => s + b.paidAmount, 0);
  const todayUpiIn         = todayBills.filter(b => b.paymentMode === 'UPI').reduce((s, b) => s + b.paidAmount, 0);
  const todayCardIn        = todayBills.filter(b => b.paymentMode === 'CARD').reduce((s, b) => s + b.paidAmount, 0);
  const todayCreditPending = todayBills.reduce((s, b) => s + b.pendingAmount, 0);
  const todayExpensesTotal = store.expenses
    .filter(e => e.date === todayIso && (selectedShopId === 'all' || e.shopId === selectedShopId))
    .reduce((s, e) => s + e.amount, 0);
  const latestTally   = (store.denominationLogs || [])[0];
  const expectedNetCash = todayCashIn - todayExpensesTotal + (latestTally ? latestTally.paidIn - latestTally.paidOut : 0);

  // ── Staff billing performance ───────────────────────────────────────────────
  const staffMap: Record<string, { bills: number; total: number }> = {};
  periodBills.forEach(b => {
    if (!staffMap[b.cashier]) staffMap[b.cashier] = { bills: 0, total: 0 };
    staffMap[b.cashier].bills += 1;
    staffMap[b.cashier].total += b.netAmount;
  });

  // ── Customer analytics ──────────────────────────────────────────────────────
  const customerMap: Record<string, { bills: number; total: number; last: string }> = {};
  periodBills.forEach(b => {
    const key = b.customerName || 'Walk-in';
    if (!customerMap[key]) customerMap[key] = { bills: 0, total: 0, last: b.date };
    customerMap[key].bills += 1;
    customerMap[key].total += b.netAmount;
    if (b.date > customerMap[key].last) customerMap[key].last = b.date;
  });
  const topCustomers = Object.entries(customerMap)
    .sort((a, b) => b[1].total - a[1].total)
    .slice(0, 10);

  const handleExportCSV = () => {
    exportRowsToCSV(
      `Barakah_Report_${periodBounds.from}_to_${periodBounds.to}.csv`,
      ['Bill No', 'Date', 'Shop', 'Customer', 'Sale Type', 'Cashier', 'Payment Mode', 'Net Amount', 'Paid', 'Pending', 'Status'],
      periodBills.map(b => [b.billNo, b.date, b.shopName, b.customerName, b.saleType, b.cashier, b.paymentMode, b.netAmount, b.paidAmount, b.pendingAmount, b.status])
    );
  };

  // ── Shared pill style ───────────────────────────────────────────────────────
  const pillActive = { background: '#1F4E63', color: '#FFFFFF', border: 'none', borderRadius: 8, padding: '5px 14px', cursor: 'pointer', fontSize: 12.5, fontWeight: 700 };
  const pillIdle   = { background: 'transparent', color: 'var(--bb-text-secondary)', border: '1px solid var(--bb-border-soft)', borderRadius: 8, padding: '5px 14px', cursor: 'pointer', fontSize: 12.5, fontWeight: 500 };
  const tabActive  = { background: 'var(--bb-surface)', color: '#1F4E63', border: '1px solid #CBD5E1', borderRadius: 8, padding: '6px 16px', cursor: 'pointer', fontSize: 12.5, fontWeight: 700, boxShadow: '0 1px 4px rgba(0,0,0,0.08)' };
  const tabIdle    = { background: 'transparent', color: 'var(--bb-text-muted)', border: '1px solid transparent', borderRadius: 8, padding: '6px 16px', cursor: 'pointer', fontSize: 12.5, fontWeight: 500 };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>

      {/* ── HEADER BAR ── */}
      <div className="bb-card" style={{ padding: '16px 20px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12, marginBottom: 14 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 20, fontWeight: 700 }}>Reports</h2>
            <div style={{ fontSize: 12.5, color: 'var(--bb-text-muted)', marginTop: 2 }}>Analyze your business performance.</div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }} className="bb-no-print">
            <select
              value={selectedShopId}
              onChange={e => setSelectedShopId(e.target.value)}
              style={{ padding: '6px 10px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 12, fontWeight: 600 }}
            >
              <option value="all">All Shops</option>
              {store.shops.map(s => <option key={s.id} value={s.id}>{s.code} — {s.name}</option>)}
            </select>
            <button className="bb-btn-outline" style={{ fontSize: 12 }}
              onClick={() => { const text = encodeURIComponent(buildDailyClosingWhatsAppMessage(store)); window.open(`https://wa.me/?text=${text}`, '_blank'); }}>
              <MessageCircle size={13} color="#16A34A" /> WhatsApp
            </button>
            <button className="bb-btn-outline" style={{ fontSize: 12 }} onClick={handleExportCSV}>
              <Download size={13} /> CSV
            </button>
            <button className="bb-btn-outline" style={{ fontSize: 12 }} onClick={() => window.print()}>
              <Printer size={13} /> PDF
            </button>
          </div>
        </div>

        {/* Period pills */}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          {(['daily','weekly','monthly','yearly'] as PeriodMode[]).map(m => (
            <button key={m} style={periodMode === m ? pillActive : pillIdle} onClick={() => setPeriodMode(m)}>
              {m.charAt(0).toUpperCase() + m.slice(1)}
            </button>
          ))}
          <button style={periodMode === 'custom' ? pillActive : pillIdle} onClick={() => setPeriodMode('custom')}>
            <Calendar size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />Custom Range
          </button>
          {periodMode === 'custom' && (
            <>
              <input type="date" value={customFrom} onChange={e => setCustomFrom(e.target.value)}
                style={{ padding: '4px 8px', borderRadius: 7, border: '1px solid #CBD5E1', fontSize: 12 }} />
              <span style={{ fontSize: 12, color: 'var(--bb-text-muted)' }}>to</span>
              <input type="date" value={customTo} onChange={e => setCustomTo(e.target.value)}
                style={{ padding: '4px 8px', borderRadius: 7, border: '1px solid #CBD5E1', fontSize: 12 }} />
            </>
          )}
        </div>

        {/* Showing data label */}
        <div style={{ marginTop: 10, padding: '8px 12px', background: 'var(--bb-surface-soft)', borderRadius: 8, fontSize: 12.5, color: 'var(--bb-text-secondary)', display: 'flex', alignItems: 'center', gap: 8 }}>
          <Calendar size={13} color="var(--bb-accent-link)" />
          <span>Showing data for <strong>{periodLabel}</strong></span>
        </div>
      </div>

      {/* ── KPI CARDS ── */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 14 }}>
        {[
          { label: 'Revenue', value: formatINR(netSales), sub: `Today: ${formatINR(todayTotalSales)}`, color: '#1F4E63' },
          { label: 'Orders', value: String(totalOrders), sub: `Avg: ${formatINR(avgOrderVal)}/order`, color: '#0F766E' },
          { label: 'Customers', value: String(totalCustomers), sub: `Credit pending: ${formatINR(creditPending)}`, color: '#7C3AED' },
          { label: `${periodLabel.split('·')[0].trim()} Revenue`, value: formatINR(netSales), sub: `${totalOrders} orders`, color: '#B45309' }
        ].map((kpi, i) => (
          <div key={i} className="bb-card" style={{ padding: '14px 18px', borderLeft: `4px solid ${kpi.color}` }}>
            <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--bb-text-muted)', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 4 }}>{kpi.label}</div>
            <div style={{ fontSize: 22, fontWeight: 800, color: kpi.color, lineHeight: 1.2 }}>{kpi.value}</div>
            <div style={{ fontSize: 11.5, color: 'var(--bb-text-muted)', marginTop: 4 }}>{kpi.sub}</div>
          </div>
        ))}
      </div>

      {/* ── REVENUE TREND CHART ── */}
      <div className="bb-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <div>
            <div style={{ fontSize: 15, fontWeight: 700 }}>Revenue & Orders Trend</div>
            <div style={{ fontSize: 12, color: 'var(--bb-text-muted)', marginTop: 2 }}>{periodLabel}</div>
          </div>
          <div style={{ fontSize: 14, fontWeight: 700, color: '#1F4E63' }}>{formatINR(netSales)} total</div>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <svg viewBox={`0 0 ${sparkW} ${sparkH}`} style={{ width: '100%', minWidth: 320, height: sparkH, display: 'block' }}>
            {/* Grid lines */}
            {[0,1,2,3].map(i => (
              <line key={i} x1={16} x2={sparkW - 16}
                y1={sparkH - 24 - (i / 3) * (sparkH - 36)}
                y2={sparkH - 24 - (i / 3) * (sparkH - 36)}
                stroke="var(--bb-border-soft)" strokeDasharray="4 4" strokeWidth={0.8} />
            ))}
            {/* Fill area */}
            <path d={fillPath} fill="#1F4E63" opacity="0.08" />
            {/* Line */}
            <polyline points={polyline} fill="none" stroke="#1F4E63" strokeWidth={2.2} strokeLinejoin="round" strokeLinecap="round" />
            {/* Dots + labels */}
            {sparkPts.map((p, i) => (
              <g key={i}>
                <circle cx={p.x} cy={p.y} r={4} fill="#1F4E63" />
                <text x={p.x} y={sparkH - 6} textAnchor="middle" fontSize={9.5} fill="var(--bb-text-muted)">{p.label}</text>
              </g>
            ))}
          </svg>
        </div>
      </div>

      {/* ── REPORT TABS ── */}
      <div className="bb-card" style={{ padding: '14px 20px' }}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 18 }}>
          {(['overview','products','customers','payments'] as ReportTab[]).map(t => (
            <button key={t} style={reportTab === t ? tabActive : tabIdle} onClick={() => setReportTab(t)}>
              {t === 'overview' && <RefreshCw size={12} style={{ verticalAlign: 'middle', marginRight: 5 }} />}
              {t === 'products' && <Tag size={12} style={{ verticalAlign: 'middle', marginRight: 5 }} />}
              {t === 'customers' && <Store size={12} style={{ verticalAlign: 'middle', marginRight: 5 }} />}
              {t === 'payments' && <FileText size={12} style={{ verticalAlign: 'middle', marginRight: 5 }} />}
              {t.charAt(0).toUpperCase() + t.slice(1)}
            </button>
          ))}
        </div>

        {/* ── OVERVIEW TAB ── */}
        {reportTab === 'overview' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            {/* Shop matrix */}
            <div>
              <strong style={{ fontSize: 14.5, display: 'block', marginBottom: 8 }}>Shop-Wise Sales / Profit Breakdown</strong>
              <div style={{ overflowX: 'auto' }}>
                <table className="bb-table">
                  <thead>
                    <tr>
                      <th>Shop</th><th>Bills</th><th>Net Sales</th><th>Cash</th><th>UPI</th><th>Credit</th><th>Est. Profit</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shopSummaryRows.map(r => (
                      <tr key={r.shop.id}>
                        <td style={{ fontWeight: 700 }}>{r.shop.code} — {r.shop.name}</td>
                        <td>{r.billsCount}</td>
                        <td style={{ fontWeight: 700 }}>{formatINR(r.sales)}</td>
                        <td>{formatINR(r.cash)}</td>
                        <td>{formatINR(r.upi)}</td>
                        <td style={{ color: '#B45309', fontWeight: 600 }}>{formatINR(r.credit)}</td>
                        <td style={{ color: r.profit >= 0 ? '#15803D' : '#DC2626', fontWeight: 700 }}>{formatINR(r.profit)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 18 }}>
              {/* P&L Waterfall */}
              <div style={{ border: '1px solid var(--bb-border-soft)', borderRadius: 10, padding: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
                  <strong style={{ fontSize: 14.5 }}>Profit Breakdown</strong>
                  <span style={{ padding: '2px 10px', borderRadius: 99, fontSize: 11.5, fontWeight: 700, background: '#D1FAE5', color: '#065F46' }}>
                    Margin: {marginPct}%
                  </span>
                </div>
                {[
                  ['Gross Sales', formatINR(grossSales), 'var(--bb-text-primary)'],
                  ['(-) Discounts', `-${formatINR(discounts)}`, '#B45309'],
                  ['Net Revenue', formatINR(netSales), 'var(--bb-accent-link)'],
                  ['(-) COGS', `-${formatINR(cogs)}`, 'var(--bb-text-muted)'],
                  ['Gross Profit', formatINR(grossProfit), '#15803D'],
                  ['(-) Expenses', `-${formatINR(totalExpenses)}`, '#DC2626'],
                  ['Net Profit', formatINR(netProfit), netProfit >= 0 ? '#15803D' : '#DC2626']
                ].map(([lbl, val, col], idx) => (
                  <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0',
                    borderTop: idx === 6 ? '2px solid var(--bb-border-soft)' : '1px dashed var(--bb-border-soft)',
                    fontWeight: idx === 6 || idx === 4 ? 700 : 500, fontSize: 13 }}>
                    <span>{lbl}</span>
                    <span style={{ color: col }}>{val}</span>
                  </div>
                ))}
              </div>

              {/* Busiest Hours */}
              <div style={{ border: '1px solid var(--bb-border-soft)', borderRadius: 10, padding: 14 }}>
                <strong style={{ fontSize: 14.5, display: 'flex', alignItems: 'center', gap: 6, marginBottom: 10 }}>
                  <Clock size={15} color="var(--bb-accent-link)" /> Busiest Hours (Peak Rush)
                </strong>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {hourlyBuckets.map(h => {
                    const pct = Math.round((h.bills / maxHourlyBills) * 100);
                    return (
                      <div key={h.hour} style={{ display: 'grid', gridTemplateColumns: '76px 1fr 56px', alignItems: 'center', gap: 8, fontSize: 12 }}>
                        <span style={{ fontWeight: 600, color: 'var(--bb-text-secondary)' }}>{h.hour}</span>
                        <div style={{ height: 10, background: 'var(--bb-surface-soft)', borderRadius: 99, overflow: 'hidden' }}>
                          <div className="bb-bar-grow" style={{ width: `${pct}%`, height: '100%', background: pct > 80 ? '#1F4E63' : '#5B7B8B', borderRadius: 99 }} />
                        </div>
                        <span style={{ textAlign: 'right', fontWeight: 700 }}>{h.bills} bills</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Staff-Wise Performance */}
              <div style={{ border: '1px solid var(--bb-border-soft)', borderRadius: 10, padding: 14 }}>
                <strong style={{ fontSize: 14.5, display: 'block', marginBottom: 10 }}>Staff-Wise Billing Performance</strong>
                <table className="bb-table">
                  <thead><tr><th>Staff</th><th>Bills</th><th>Revenue</th></tr></thead>
                  <tbody>
                    {Object.entries(staffMap).map(([staff, stat]) => (
                      <tr key={staff}>
                        <td style={{ fontWeight: 700 }}>{staff}</td>
                        <td>{stat.bills}</td>
                        <td style={{ fontWeight: 700, color: '#15803D' }}>{formatINR(stat.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ── PRODUCTS TAB ── */}
        {reportTab === 'products' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <div>
              <h3 style={{ margin: '0 0 10px 0', fontSize: 15, fontWeight: 700 }}>Top 10 Products — Revenue & Profit</h3>
              <div style={{ overflowX: 'auto' }}>
                <table className="bb-table">
                  <thead>
                    <tr><th>#</th><th>Product</th><th>Category</th><th>Best Shop</th><th>Cost / Price</th><th>Est. Units</th><th>Revenue</th><th>Profit & Margin</th></tr>
                  </thead>
                  <tbody>
                    {productAnalytics.slice(0, 10).map((item, idx) => (
                      <tr key={item.product.id}>
                        <td style={{ fontWeight: 700, color: idx < 3 ? '#B45309' : 'inherit' }}>{idx + 1}</td>
                        <td style={{ fontWeight: 600 }}>{item.product.name}<br /><span style={{ fontSize: 11, color: 'var(--bb-text-muted)' }}>{item.product.tamilName}</span></td>
                        <td>{item.product.category}</td>
                        <td>{item.bestShop}</td>
                        <td>{formatINR(item.product.purchasePrice)} / <strong>{formatINR(item.product.rate)}</strong></td>
                        <td>{item.estUnitsSold} {item.product.unit}</td>
                        <td style={{ fontWeight: 600 }}>{formatINR(item.revenue)}</td>
                        <td style={{ fontWeight: 700, color: '#15803D' }}>{formatINR(item.profit)} <span style={{ fontSize: 11, color: '#64748B' }}>({item.margin}%)</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <div>
              <h3 style={{ margin: '0 0 10px 0', fontSize: 15, fontWeight: 700 }}>Dead Stock, Slow Movers & Reorder Suggestions</h3>
              {deadAndSlowStock.length === 0 ? (
                <div style={{ fontSize: 13, color: '#64748B' }}>All inventory velocities are healthy. ✓</div>
              ) : (
                <div style={{ overflowX: 'auto' }}>
                  <table className="bb-table">
                    <thead>
                      <tr><th>Product</th><th>Category</th><th>Stock</th><th>Est. Days Left</th><th>Status</th><th>Suggested Reorder</th></tr>
                    </thead>
                    <tbody>
                      {deadAndSlowStock.map(item => {
                        const isDead = item.product.lastSoldDaysAgo >= 30;
                        const isLow  = item.product.currentStock <= item.product.lowStockThreshold;
                        return (
                          <tr key={item.product.id}>
                            <td style={{ fontWeight: 600 }}>{item.product.name}</td>
                            <td>{item.product.category}</td>
                            <td>{item.product.currentStock} {item.product.unit}</td>
                            <td>{item.daysLeft}d</td>
                            <td><span style={{ fontWeight: 700, color: isLow ? '#B91C1C' : '#B45309' }}>
                              {isDead ? `Dead (${item.product.lastSoldDaysAgo}d idle)` : isLow ? 'Reorder Urgent' : 'Slow Mover'}
                            </span></td>
                            <td style={{ fontWeight: 700, color: 'var(--bb-accent-link)' }}>
                              {item.reorderSuggestedQty > 0 ? `+${item.reorderSuggestedQty} ${item.product.unit}` : 'Hold / Discount'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ── CUSTOMERS TAB ── */}
        {reportTab === 'customers' && (
          <div>
            <h3 style={{ margin: '0 0 10px 0', fontSize: 15, fontWeight: 700 }}>Top 10 Customers by Revenue</h3>
            <div style={{ overflowX: 'auto' }}>
              <table className="bb-table">
                <thead><tr><th>#</th><th>Customer</th><th>Bills</th><th>Total Spent</th><th>Avg Bill</th><th>Last Visit</th></tr></thead>
                <tbody>
                  {topCustomers.map(([name, stat], idx) => (
                    <tr key={name}>
                      <td style={{ fontWeight: 700, color: idx < 3 ? '#B45309' : 'inherit' }}>{idx + 1}</td>
                      <td style={{ fontWeight: 600 }}>{name}</td>
                      <td>{stat.bills}</td>
                      <td style={{ fontWeight: 700, color: '#15803D' }}>{formatINR(stat.total)}</td>
                      <td>{formatINR(Math.round(stat.total / stat.bills))}</td>
                      <td style={{ color: 'var(--bb-text-muted)' }}>{stat.last}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12, marginTop: 16 }}>
              {[
                { label: 'Unique Customers', value: totalCustomers, color: '#7C3AED' },
                { label: 'Total Udhaar Pending', value: formatINR(creditPending), color: '#B45309' },
                { label: 'Avg Spend / Customer', value: totalCustomers > 0 ? formatINR(Math.round(netSales / totalCustomers)) : '₹0', color: '#15803D' }
              ].map((s, i) => (
                <div key={i} className="bb-kpi-tile" style={{ borderLeft: `4px solid ${s.color}` }}>
                  <div style={{ fontSize: 11, color: 'var(--bb-text-muted)', fontWeight: 600, textTransform: 'uppercase', marginBottom: 4 }}>{s.label}</div>
                  <div style={{ fontSize: 20, fontWeight: 800, color: s.color }}>{s.value}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── PAYMENTS TAB ── */}
        {reportTab === 'payments' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {/* Payment mode breakdown */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12 }}>
              {[
                { label: 'Cash',   value: cashCollected, color: '#15803D', pct: netSales > 0 ? ((cashCollected / netSales) * 100).toFixed(0) : 0 },
                { label: 'UPI',    value: upiCollected,  color: '#7C3AED', pct: netSales > 0 ? ((upiCollected / netSales) * 100).toFixed(0) : 0 },
                { label: 'Card',   value: cardCollected, color: '#0F766E', pct: netSales > 0 ? ((cardCollected / netSales) * 100).toFixed(0) : 0 },
                { label: 'Credit (Udhaar)', value: creditPending, color: '#B45309', pct: netSales > 0 ? ((creditPending / netSales) * 100).toFixed(0) : 0 }
              ].map((pm, i) => (
                <div key={i} className="bb-kpi-tile" style={{ borderLeft: `4px solid ${pm.color}` }}>
                  <div style={{ fontSize: 11, color: 'var(--bb-text-muted)', fontWeight: 600, textTransform: 'uppercase', marginBottom: 4 }}>{pm.label}</div>
                  <div style={{ fontSize: 20, fontWeight: 800, color: pm.color }}>{formatINR(pm.value)}</div>
                  <div style={{ marginTop: 6, height: 6, background: 'var(--bb-surface-soft)', borderRadius: 99, overflow: 'hidden' }}>
                    <div style={{ width: `${pm.pct}%`, height: '100%', background: pm.color, borderRadius: 99 }} />
                  </div>
                  <div style={{ fontSize: 10.5, color: 'var(--bb-text-muted)', marginTop: 3 }}>{pm.pct}% of revenue</div>
                </div>
              ))}
            </div>

            {/* Z-Report Day-End */}
            <div style={{ padding: '14px 16px', borderRadius: 10, border: '1px solid var(--bb-border-soft)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
                <div>
                  <div style={{ fontSize: 15, fontWeight: 700 }}>Day-End Z-Report · {todayIso}</div>
                  <div style={{ fontSize: 12, color: 'var(--bb-text-muted)' }}>{store.company?.name || 'Deen Stores'} · Cash Drawer Reconciliation</div>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button className="bb-btn-outline" style={{ fontSize: 12 }}
                    onClick={() => { const text = encodeURIComponent(buildDailyClosingWhatsAppMessage(store)); const ph = (store.ownerWhatsapp || '').replace(/\D/g, ''); window.open(ph ? `https://wa.me/91${ph}?text=${text}` : `https://wa.me/?text=${text}`, '_blank'); }}>
                    <MessageCircle size={13} color="#16A34A" /> WhatsApp
                  </button>
                  <button className="bb-btn-primary" style={{ fontSize: 12 }} onClick={() => window.print()}>
                    <Printer size={13} /> Print Z-Report
                  </button>
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10 }}>
                {[
                  { label: `Today Sales (${todayBills.length} bills)`, value: formatINR(todayTotalSales), color: 'var(--bb-accent-link)' },
                  { label: 'Cash In',         value: formatINR(todayCashIn),                color: '#15803D' },
                  { label: 'UPI + Card',      value: formatINR(todayUpiIn + todayCardIn),  color: '#0F766E' },
                  { label: 'New Credit',      value: formatINR(todayCreditPending),         color: '#B45309' },
                  { label: 'Cash Outflow',    value: formatINR(todayExpensesTotal),         color: '#DC2626' },
                  { label: 'Net Expected Cash', value: formatINR(expectedNetCash),          color: '#15803D' }
                ].map((s, i) => (
                  <div key={i} className="bb-kpi-tile">
                    <div style={{ fontSize: 11, color: 'var(--bb-text-muted)', fontWeight: 600, marginBottom: 4 }}>{s.label}</div>
                    <div style={{ fontSize: 16, fontWeight: 800, color: s.color }}>{s.value}</div>
                  </div>
                ))}
              </div>
              {latestTally && (
                <div style={{ marginTop: 10, padding: '8px 12px', borderRadius: 8, background: 'var(--bb-surface-soft)', fontSize: 12, display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                  <span><strong>Last Drawer Tally ({latestTally.date}):</strong> Notes: {formatINR(latestTally.notesTotal)} · In +{formatINR(latestTally.paidIn)} · Out -{formatINR(latestTally.paidOut)}</span>
                  <span style={{ fontWeight: 800, color: 'var(--bb-accent-link)' }}>Closing Cash: {formatINR(latestTally.closingNet)}</span>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

/* ============================================================================
   6. SETTINGS, USER ACCESS & DEMO TOOLS VIEW
   ============================================================================ */
export const AdminSettingsView: React.FC<{
  store: AdminStoreData;
  onUpdateStore: (next: AdminStoreData) => void;
  onResetDemoData: () => void;
  onPreviewClassicPos: () => void;
  onNotify?: AdminNotifyFn;
  onConfirm?: AdminConfirmFn;
  isEnglish?: boolean;
  onToggleLanguage?: (isEnglish: boolean) => void;
}> = ({ store, onUpdateStore, onResetDemoData, onPreviewClassicPos, onNotify, onConfirm, isEnglish = true, onToggleLanguage }) => {
  const [users, setUsers] = useState<UserAccount[]>(() => loadUsers());
  const [newUser, setNewUser] = useState('');
  const [newPass, setNewPass] = useState('');
  const [newLevel, setNewLevel] = useState<'User' | 'Administrator'>('User');
  const [whatsappNo, setWhatsappNo] = useState(store.ownerWhatsapp || '');
  const [companyName, setCompanyName] = useState(store.company?.name || 'Barakah Bepaar Retail & Wholesale');
  const [companyAddr, setCompanyAddr] = useState(store.company?.address || '');
  const [companyGstin, setCompanyGstin] = useState(store.company?.gstin || '');
  const [companyPhone, setCompanyPhone] = useState(store.company?.phone || '');
  const [rbacUser, setRbacUser] = useState<UserAccount | null>(null);
  const [rbacPerms, setRbacPerms] = useState<UserPermissions | null>(null);
  const [editingPassUser, setEditingPassUser] = useState<string | null>(null);
  const [editingPassVal, setEditingPassVal] = useState('');
  const restoreInputRef = React.useRef<HTMLInputElement | null>(null);

  const handleRestoreJsonBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '')) as AdminStoreData;
        if (!parsed || !Array.isArray(parsed.shops) || !Array.isArray(parsed.products) || !Array.isArray(parsed.bills)) {
          onNotify?.({ type: 'error', title: 'Invalid Backup File', message: 'Selected JSON is not a valid Barakah Bepaar backup.' });
          return;
        }
        const applyRestore = () => {
          onUpdateStore(parsed);
          onNotify?.({
            type: 'success',
            title: 'Backup Restored Successfully',
            message: `Loaded ${parsed.shops.length} shop(s), ${parsed.products.length} products, and ${parsed.bills.length} bills.`
          });
        };
        if (onConfirm) {
          onConfirm({
            title: 'Restore Store From JSON Backup?',
            message: `Replace current data with snapshot "${file.name}" (${parsed.products.length} products, ${parsed.bills.length} bills)?`,
            confirmLabel: 'Restore Backup',
            danger: true,
            onConfirm: applyRestore
          });
        } else {
          applyRestore();
        }
      } catch {
        onNotify?.({ type: 'error', title: 'JSON Parse Failed', message: 'Could not read the selected backup file.' });
      }
    };
    reader.readAsText(file);
  };

  const handleAddShopLogin = (e: React.FormEvent) => {
    e.preventDefault();
    const uname = newUser.trim().toUpperCase();
    if (!uname || !newPass.trim()) return;
    if (users.some(u => u.username.toUpperCase() === uname)) {
      onNotify?.({ type: 'error', title: 'Duplicate Username', message: `Account "${uname}" already exists.` });
      return;
    }
    const next = [...users, { username: uname, password: newPass.trim(), level: newLevel }];
    saveUsers(next);
    setUsers(next);
    setNewUser('');
    setNewPass('');
    onNotify?.({
      type: 'success',
      title: 'User Account Created',
      message: `${uname} created as ${newLevel === 'Administrator' ? 'Admin (Modern HQ)' : 'Shop Cashier (Classic POS)'}.`
    });
  };

  const openRbacModal = (u: UserAccount) => {
    setRbacUser(u);
    setRbacPerms(getPermissionsForUser(u.username, u.level));
  };

  const handleSaveRbac = () => {
    if (!rbacUser || !rbacPerms) return;
    savePermissionsForUser(rbacUser.username, rbacPerms);
    onNotify?.({
      type: 'success',
      title: 'RBAC Permissions Saved',
      message: `Updated module access matrix for ${rbacUser.username}.`
    });
    setRbacUser(null);
  };

  const handleDownloadJsonBackup = () => {
    const blob = new Blob([JSON.stringify(store, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `barakah_backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify?.({ type: 'success', title: 'JSON Backup Downloaded', message: 'Full HQ & multi-shop snapshot exported.' });
  };

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 18, alignItems: 'start' }}>
      {/* Company Information & Receipt Header */}
      <div className="bb-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>
          {isEnglish ? 'Company Information & GST Profile' : 'நிறுவன தகவல் & GST விவரம்'}
        </h3>
        <div>
          <label style={{ fontSize: 12, fontWeight: 600 }}>
            {isEnglish ? 'Company / Store Legal Name' : 'நிறுவனம் / கடையின் பெயர்'}
          </label>
          <input value={companyName} onChange={e => setCompanyName(e.target.value)} style={{ width: '100%', boxSizing: 'border-box', padding: 8, borderRadius: 8, border: '1px solid #CBD5E1', marginTop: 4 }} />
        </div>
        <div>
          <label style={{ fontSize: 12, fontWeight: 600 }}>
            {isEnglish ? 'Address' : 'முகவரி'}
          </label>
          <input value={companyAddr} onChange={e => setCompanyAddr(e.target.value)} style={{ width: '100%', boxSizing: 'border-box', padding: 8, borderRadius: 8, border: '1px solid #CBD5E1', marginTop: 4 }} />
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <div>
            <label style={{ fontSize: 12, fontWeight: 600 }}>GSTIN</label>
            <input value={companyGstin} onChange={e => setCompanyGstin(e.target.value)} style={{ width: '100%', boxSizing: 'border-box', padding: 8, borderRadius: 8, border: '1px solid #CBD5E1', marginTop: 4 }} />
          </div>
          <div>
            <label style={{ fontSize: 12, fontWeight: 600 }}>
            {isEnglish ? 'Phone' : 'தொலைபேசி'}
          </label>
            <input value={companyPhone} onChange={e => setCompanyPhone(e.target.value)} style={{ width: '100%', boxSizing: 'border-box', padding: 8, borderRadius: 8, border: '1px solid #CBD5E1', marginTop: 4 }} />
          </div>
        </div>
        <button
          className="bb-btn-primary"
          style={{ justifyContent: 'center', marginTop: 4 }}
          onClick={() => {
            onUpdateStore({
              ...store,
              company: {
                name: companyName,
                address: companyAddr,
                gstin: companyGstin,
                phone: companyPhone,
                receiptFooter: store.company?.receiptFooter || 'Thank you!'
              }
            });
            onNotify?.({
              type: 'success',
              title: isEnglish ? 'Company Profile Saved' : 'நிறுவன விவரம் சேமிக்கப்பட்டது',
              message: isEnglish ? 'Updated A4 Tax Invoice & receipt header details.' : 'A4 வரி ரசீது தலைப்பு விவரங்கள் புதுப்பிக்கப்பட்டன.'
            });
          }}
        >
          {isEnglish ? 'Save Company Details' : 'நிறுவன விவரங்களைச் சேமி'}
        </button>
      </div>

      {/* Language, WhatsApp & Backup Controls */}
      <div className="bb-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>
          {isEnglish ? 'Language, WhatsApp & Demo Tools' : 'மொழி, வாட்ஸ்அப் & டெமோ கருவிகள்'}
        </h3>

        {/* Display Language Toggle (Syncs with Classic POS) */}
        <div style={{ padding: 10, borderRadius: 10, background: 'var(--bb-surface-soft)', border: '1px solid var(--bb-border-soft)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <div>
              <div style={{ fontSize: 12.5, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
                <Globe size={14} />
                {isEnglish ? 'Interface Language (Admin & Shop POS)' : 'மென்பொருள் மொழி (நிர்வாகம் & POS)'}
              </div>
              <div style={{ fontSize: 11, color: 'var(--bb-text-muted)', marginTop: 2 }}>
                {isEnglish ? 'Switch display language between English and Tamil' : 'ஆங்கிலம் மற்றும் தமிழ் மொழிகளுக்கு இடையே மாற்றவும்'}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className={isEnglish ? 'bb-btn-primary' : 'bb-btn-outline'}
                style={{ padding: '5px 12px', fontSize: 12 }}
                onClick={() => {
                  onToggleLanguage?.(true);
                  onNotify?.({ type: 'info', title: 'Language: English', message: 'Switched interface language to English.' });
                }}
              >
                English
              </button>
              <button
                type="button"
                className={!isEnglish ? 'bb-btn-primary' : 'bb-btn-outline'}
                style={{ padding: '5px 12px', fontSize: 12 }}
                onClick={() => {
                  onToggleLanguage?.(false);
                  onNotify?.({ type: 'info', title: 'மொழி: தமிழ்', message: 'மென்பொருள் மொழி தமிழாக மாற்றப்பட்டது.' });
                }}
              >
                தமிழ் (Tamil)
              </button>
            </div>
          </div>
        </div>

        <div>
          <label style={{ fontSize: 12.5, fontWeight: 600 }}>
            {isEnglish ? 'Owner WhatsApp Number (for Daily Reports)' : 'உரிமையாளர் வாட்ஸ்அப் எண் (தினசரி அறிக்கைக்கு)'}
          </label>
          <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
            <input
              value={whatsappNo}
              onChange={e => setWhatsappNo(e.target.value)}
              placeholder="10-digit WhatsApp number"
              style={{ flex: 1, minWidth: 0, padding: 8, borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 13 }}
            />
            <button
              className="bb-btn-primary"
              onClick={() => {
                onUpdateStore({ ...store, ownerWhatsapp: whatsappNo });
                onNotify?.({ type: 'success', title: 'Owner WhatsApp Saved', message: `Daily closing reports linked to ${whatsappNo}.` });
              }}
            >
              {isEnglish ? 'Save' : 'சேமி'}
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingTop: 10, borderTop: '1px dashed var(--bb-border-soft)' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <button className="bb-btn-outline" style={{ justifyContent: 'center', whiteSpace: 'nowrap' }} onClick={handleDownloadJsonBackup}>
              <Download size={14} /> Backup JSON
            </button>
            <button
              className="bb-btn-outline"
              style={{ justifyContent: 'center', whiteSpace: 'nowrap' }}
              onClick={() => restoreInputRef.current?.click()}
            >
              <Upload size={14} /> Restore JSON
            </button>
            <input
              ref={restoreInputRef}
              type="file"
              accept=".json,application/json"
              style={{ display: 'none' }}
              onChange={handleRestoreJsonBackup}
            />
          </div>
          <button
            className="bb-btn-outline"
            style={{ justifyContent: 'center', color: '#B91C1C', borderColor: '#FCA5A5' }}
            onClick={() => {
              if (onConfirm) {
                onConfirm({
                  title: 'Reset Demo Store Data',
                  message: 'Restore all HQ Admin shops, inventory, Udhar bills, and master records back to initial seeded demo state?',
                  confirmLabel: 'Reset Demo Data',
                  danger: true,
                  onConfirm: () => {
                    onResetDemoData();
                    onNotify?.({ type: 'info', title: 'Demo Data Reset', message: 'Restored initial seeded Barakah Bepaar dataset.' });
                  }
                });
              } else {
                onResetDemoData();
              }
            }}
          >
            <RefreshCw size={15} /> Reset Demo Store Data
          </button>
          <button className="bb-btn-outline" style={{ justifyContent: 'center', fontSize: 12, color: 'var(--bb-text-muted)' }} onClick={onPreviewClassicPos}>
            <Monitor size={14} /> Open Cashier Classic POS Simulator (QA)
          </button>
        </div>

        <div style={{ fontSize: 11.5, color: 'var(--bb-text-muted)', background: 'var(--bb-surface-soft)', padding: 10, borderRadius: 8 }}>
          <strong>Demo Note:</strong> Running in local-first demo mode (<code>localStorage</code>). Backend PostgreSQL & multi-terminal server sync will be connected to client hosting post-approval.
        </div>
      </div>

      {/* Shop Staff Logins + RBAC (Full Width Card so Configure & Actions never clip) */}
      <div className="bb-card" style={{ gridColumn: '1 / -1' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 14 }}>
          <div>
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>
              {isEnglish ? 'Shop & Admin Logins (RBAC)' : 'கடை & நிர்வாக உள்நுழைவுகள் (RBAC)'}
            </h3>
            <div style={{ fontSize: 12, color: 'var(--bb-text-muted)', marginTop: 2 }}>
              {isEnglish
                ? 'Admin accounts open Modern HQ UI · Shop accounts open Classic Vanigam POS UI · Click any password to edit'
                : 'நிர்வாக கணக்குகள் நவீன HQ திரையைத் திறக்கும் · கடை கணக்குகள் கிளாசிக் வணிகம் POS திரையைத் திறக்கும்'}
            </div>
          </div>

          <form onSubmit={handleAddShopLogin} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <input value={newUser} onChange={e => setNewUser(e.target.value)} placeholder="Username (e.g. SHOP2)" style={{ width: 155, padding: '7px 10px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 12.5 }} />
            <input value={newPass} onChange={e => setNewPass(e.target.value)} placeholder="Password" style={{ width: 130, padding: '7px 10px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 12.5 }} />
            <select value={newLevel} onChange={e => setNewLevel(e.target.value as 'User' | 'Administrator')} style={{ padding: '7px 10px', borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 12.5 }}>
              <option value="User">Shop POS</option>
              <option value="Administrator">HQ Admin</option>
            </select>
            <button type="submit" className="bb-btn-primary">
              <Plus size={14} /> Add User
            </button>
          </form>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table className="bb-table">
            <thead>
              <tr>
                <th>Username</th>
                <th>Password</th>
                <th>Role / UI</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {users.map(u => (
                <tr key={u.username}>
                  <td style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>{u.username}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    {editingPassUser === u.username ? (
                      <div style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                        <input
                          value={editingPassVal}
                          onChange={e => setEditingPassVal(e.target.value)}
                          style={{ width: 100, padding: '4px 8px', borderRadius: 6, border: '1px solid #CBD5E1', fontSize: 12 }}
                        />
                        <button
                          className="bb-btn-primary"
                          style={{ padding: '4px 10px', fontSize: 11.5 }}
                          onClick={() => {
                            if (!editingPassVal.trim()) return;
                            const next = users.map(x =>
                              x.username === u.username ? { ...x, password: editingPassVal.trim() } : x
                            );
                            saveUsers(next);
                            setUsers(next);
                            setEditingPassUser(null);
                            onNotify?.({ type: 'success', title: 'Password Updated', message: `Password changed for ${u.username}.` });
                          }}
                        >
                          Save
                        </button>
                        <button
                          className="bb-btn-outline"
                          style={{ padding: '4px 8px', fontSize: 11.5 }}
                          onClick={() => setEditingPassUser(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                        <code style={{ background: 'var(--bb-surface-soft)', padding: '2px 8px', borderRadius: 5, fontSize: 12 }}>
                          {u.password}
                        </code>
                        <button
                          type="button"
                          className="bb-btn-outline"
                          style={{ padding: '2px 7px', fontSize: 11 }}
                          title="Change Password"
                          onClick={() => {
                            setEditingPassUser(u.username);
                            setEditingPassVal(u.password);
                          }}
                        >
                          <Edit3 size={11} />
                        </button>
                      </div>
                    )}
                  </td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    <span
                      className={u.level === 'Administrator' ? 'bb-status-badge-green' : undefined}
                      style={
                        u.level === 'Administrator'
                          ? undefined
                          : {
                              background: 'var(--bb-surface-soft)',
                              color: 'var(--bb-text-secondary)',
                              border: '1px solid var(--bb-border-soft)',
                              fontSize: 11.5,
                              fontWeight: 600,
                              padding: '3px 10px',
                              borderRadius: 999
                            }
                      }
                    >
                      {u.level === 'Administrator' ? 'Admin (Modern HQ)' : 'Shop (Classic POS)'}
                    </span>
                  </td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                    <div style={{ display: 'inline-flex', gap: 8, alignItems: 'center', justifyContent: 'flex-end' }}>
                      <button
                        className="bb-btn-outline"
                        style={{ padding: '5px 12px', fontSize: 12, whiteSpace: 'nowrap' }}
                        onClick={() => openRbacModal(u)}
                      >
                        Configure
                      </button>
                      {u.username !== 'ADMIN' && (
                        <button
                          className="bb-btn-outline"
                          style={{ padding: '5px 9px', fontSize: 12, color: '#B91C1C', borderColor: '#FCA5A5' }}
                          title={`Delete user ${u.username}`}
                          onClick={() => {
                            const removeUser = () => {
                              const next = users.filter(x => x.username !== u.username);
                              saveUsers(next);
                              setUsers(next);
                              onNotify?.({ type: 'info', title: 'User Removed', message: `Login "${u.username}" deleted.` });
                            };
                            if (onConfirm) {
                              onConfirm({
                                title: `Delete Login "${u.username}"?`,
                                message: `Revoke POS / Admin access for "${u.username}"?`,
                                confirmLabel: 'Delete User',
                                danger: true,
                                onConfirm: removeUser
                              });
                            } else {
                              removeUser();
                            }
                          }}
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* RBAC Permissions Matrix Modal */}
      {rbacUser && rbacPerms && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 90, padding: 16 }} onClick={() => setRbacUser(null)}>
          <div className="bb-card" style={{ width: 'min(540px, 95vw)', maxHeight: '86vh', overflowY: 'auto' }} onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>Role Permissions: {rbacUser.username}</h3>
              <button onClick={() => setRbacUser(null)} style={{ border: 'none', background: 'transparent', cursor: 'pointer' }}><X size={18} /></button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 14 }}>
              {(Object.keys(rbacPerms) as (keyof UserPermissions)[]).map(key => (
                <label key={key} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, padding: '5px 8px', borderRadius: 6, background: 'var(--bb-surface-soft)', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={rbacPerms[key]}
                    onChange={e => setRbacPerms({ ...rbacPerms, [key]: e.target.checked })}
                  />
                  <span>{key.replace(/([A-Z])/g, ' $1').replace(/^./, s => s.toUpperCase())}</span>
                </label>
              ))}
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button className="bb-btn-outline" onClick={() => setRbacUser(null)}>Cancel</button>
              <button className="bb-btn-primary" onClick={handleSaveRbac}>Save Permissions</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
