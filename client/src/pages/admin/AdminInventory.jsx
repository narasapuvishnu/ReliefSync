import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Building2,
  PackagePlus,
  Plus,
  Search,
  History,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api, { getErrorMessage } from '../../services/api';
import { DEFAULT_CENTER, RELIEF_ITEMS } from '../../utils/constants';
import { formatDateTime } from '../../utils/formatters';

export default function AdminInventory({ onInventoryChanged }) {
  const [items, setItems] = useState([]);
  const [centers, setCenters] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [centerFilter, setCenterFilter] = useState('All');
  const [showTx, setShowTx] = useState(false);

  const [itemModal, setItemModal] = useState(false);
  const [centerModal, setCenterModal] = useState(false);

  const [newItem, setNewItem] = useState({
    itemName: 'Drinking Water',
    category: 'Drinking Water',
    availableQuantity: 50,
    unit: 'cases',
    minimumThreshold: 20,
    distributionCenterId: '',
  });

  const [newCenter, setNewCenter] = useState({
    name: '',
    code: '',
    address: '',
    city: 'Tirupati',
    contactPhone: '',
    managerName: '',
    lat: DEFAULT_CENTER.lat,
    lng: DEFAULT_CENTER.lng,
  });

  const loadData = useCallback(async () => {
    try {
      const [invRes, txRes] = await Promise.all([
        api.get('/inventory'),
        api.get('/inventory/transactions?limit=50'),
      ]);
      setItems(invRes.data.items || []);
      setCenters(invRes.data.centers || []);
      setTransactions(txRes.data.transactions || []);
      if (invRes.data.centers?.length > 0 && !newItem.distributionCenterId) {
        setNewItem((prev) => ({ ...prev, distributionCenterId: invRes.data.centers[0]._id }));
      }
    } catch {
      toast.error('Failed to load inventory.');
    }
  }, [newItem.distributionCenterId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredItems = items.filter((it) => {
    if (categoryFilter !== 'All' && it.category !== categoryFilter) return false;
    if (centerFilter !== 'All' && it.distributionCenter?._id !== centerFilter) return false;
    if (search.trim() && !it.itemName.toLowerCase().includes(search.trim().toLowerCase())) {
      return false;
    }
    return true;
  });

  const lowStockCount = items.filter((i) => i.availableQuantity <= i.minimumThreshold).length;

  const adjustStock = async (item, delta) => {
    try {
      await api.patch(`/inventory/${item._id}`, {
        stockDelta: delta,
        remarks: delta > 0 ? 'Quick restock (+25)' : 'Quick adjustment (-10)',
      });
      toast.success(`Updated ${item.itemName} stock.`);
      await loadData();
      if (onInventoryChanged) onInventoryChanged();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const archiveItem = async (item) => {
    try {
      await api.delete(`/inventory/${item._id}`);
      toast.success(`${item.itemName} archived.`);
      await loadData();
      if (onInventoryChanged) onInventoryChanged();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const handleCreateItem = async (e) => {
    e.preventDefault();
    try {
      await api.post('/inventory', newItem);
      toast.success('Relief inventory item added.');
      setItemModal(false);
      await loadData();
      if (onInventoryChanged) onInventoryChanged();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const handleCreateCenter = async (e) => {
    e.preventDefault();
    try {
      await api.post('/inventory/centers', {
        ...newCenter,
        coordinates: [Number(newCenter.lng), Number(newCenter.lat)],
      });
      toast.success('Distribution center created.');
      setCenterModal(false);
      setNewCenter({
        name: '',
        code: '',
        address: '',
        city: 'Tirupati',
        contactPhone: '',
        managerName: '',
        lat: DEFAULT_CENTER.lat,
        lng: DEFAULT_CENTER.lng,
      });
      await loadData();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Action & Summary Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          {lowStockCount > 0 && (
            <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold">
              <AlertTriangle className="w-4 h-4 text-warning" />
              {lowStockCount} Low-Stock Alert(s)
            </div>
          )}
          <span className="text-xs font-semibold text-slate-500">
            {centers.length} Active Distribution Centers · {items.length} Stock SKUs
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowTx((s) => !s)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold hover:bg-slate-50"
          >
            <History className="w-4 h-4 text-brand" />
            {showTx ? 'Hide Transactions' : 'Transaction Log'}
          </button>
          <button
            type="button"
            onClick={() => setCenterModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold hover:bg-slate-50"
          >
            <Building2 className="w-4 h-4 text-purple-600" />
            Add Depot
          </button>
          <button
            type="button"
            onClick={() => setItemModal(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand text-white text-xs font-bold hover:bg-blue-700"
          >
            <PackagePlus className="w-4 h-4" />
            Add Relief Item
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search item name..."
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-xs"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
        >
          <option value="All">All Categories</option>
          {RELIEF_ITEMS.map((i) => (
            <option key={i.itemName} value={i.itemName}>
              {i.itemName}
            </option>
          ))}
        </select>
        <select
          value={centerFilter}
          onChange={(e) => setCenterFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-200 text-xs bg-white"
        >
          <option value="All">All Distribution Centers</option>
          {centers.map((c) => (
            <option key={c._id} value={c._id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>

      {/* Inventory Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase tracking-wider">
            <tr>
              <th className="px-4 py-3">Item &amp; Category</th>
              <th className="px-4 py-3">Distribution Center</th>
              <th className="px-4 py-3">Available</th>
              <th className="px-4 py-3">Reserved</th>
              <th className="px-4 py-3">Stock Health</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredItems.map((item) => {
              const isLow = item.availableQuantity <= item.minimumThreshold;
              const pct = Math.min(
                100,
                Math.round((item.availableQuantity / Math.max(item.minimumThreshold * 3, 1)) * 100)
              );
              return (
                <tr key={item._id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3">
                    <p className="font-bold text-navy">{item.itemName}</p>
                    <p className="text-[11px] text-slate-500">{item.category}</p>
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    {item.distributionCenter?.name} ({item.distributionCenter?.code})
                  </td>
                  <td className="px-4 py-3 font-bold text-navy">
                    {item.availableQuantity} {item.unit}
                  </td>
                  <td className="px-4 py-3 font-semibold text-warning">
                    {item.reservedQuantity} {item.unit}
                  </td>
                  <td className="px-4 py-3 w-44">
                    <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className={`h-full ${isLow ? 'bg-emergency' : 'bg-success'}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className={`text-[10px] font-semibold ${isLow ? 'text-emergency' : 'text-slate-500'}`}>
                      {isLow ? `Low (Min ${item.minimumThreshold})` : `Healthy (Min ${item.minimumThreshold})`}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => adjustStock(item, 25)}
                      className="px-2.5 py-1 rounded-lg bg-emerald-50 text-success font-bold hover:bg-emerald-100"
                    >
                      +25
                    </button>
                    <button
                      type="button"
                      onClick={() => adjustStock(item, -10)}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-bold hover:bg-slate-200"
                    >
                      -10
                    </button>
                    <button
                      type="button"
                      onClick={() => archiveItem(item)}
                      title="Archive item"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-emergency hover:bg-red-50 align-middle"
                    >
                      <Archive className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Transaction History */}
      {showTx && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
          <h3 className="text-sm font-bold text-navy">Recent Inventory Movements</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-3 py-2">Time</th>
                  <th className="px-3 py-2">Type</th>
                  <th className="px-3 py-2">Item</th>
                  <th className="px-3 py-2">Qty</th>
                  <th className="px-3 py-2">SOS / Remarks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {transactions.map((tx) => (
                  <tr key={tx._id}>
                    <td className="px-3 py-2 text-slate-500">{formatDateTime(tx.createdAt)}</td>
                    <td className="px-3 py-2 font-bold uppercase">{tx.type}</td>
                    <td className="px-3 py-2">{tx.inventoryItem?.itemName}</td>
                    <td className="px-3 py-2 font-semibold">{tx.quantity}</td>
                    <td className="px-3 py-2 text-slate-600">
                      {tx.sosRequest?.requestId ? `${tx.sosRequest.requestId} · ` : ''}
                      {tx.remarks}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add Relief Item Modal */}
      {itemModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-navy">Add Relief Inventory Item</h3>
              <button type="button" onClick={() => setItemModal(false)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleCreateItem} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Item Name</label>
                <input
                  type="text"
                  required
                  value={newItem.itemName}
                  onChange={(e) => setNewItem({ ...newItem, itemName: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Category</label>
                  <select
                    value={newItem.category}
                    onChange={(e) => setNewItem({ ...newItem, category: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                  >
                    {RELIEF_ITEMS.map((i) => (
                      <option key={i.itemName} value={i.itemName}>
                        {i.itemName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Unit</label>
                  <input
                    type="text"
                    required
                    value={newItem.unit}
                    onChange={(e) => setNewItem({ ...newItem, unit: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Initial Quantity</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={newItem.availableQuantity}
                    onChange={(e) =>
                      setNewItem({ ...newItem, availableQuantity: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Low-Stock Threshold</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={newItem.minimumThreshold}
                    onChange={(e) =>
                      setNewItem({ ...newItem, minimumThreshold: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Distribution Center</label>
                <select
                  required
                  value={newItem.distributionCenterId}
                  onChange={(e) =>
                    setNewItem({ ...newItem, distributionCenterId: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white"
                >
                  {centers.map((c) => (
                    <option key={c._id} value={c._id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-brand text-white font-bold hover:bg-blue-700"
              >
                <Plus className="w-4 h-4 inline mr-1" /> Create Stock Item
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Add Distribution Center Modal */}
      {centerModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-navy">Add Distribution Center</h3>
              <button type="button" onClick={() => setCenterModal(false)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleCreateCenter} className="space-y-3 text-xs">
              <input
                type="text"
                required
                placeholder="Center Name"
                value={newCenter.name}
                onChange={(e) => setNewCenter({ ...newCenter, name: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200"
              />
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  placeholder="Code (e.g. TPT-NTH)"
                  value={newCenter.code}
                  onChange={(e) => setNewCenter({ ...newCenter, code: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
                <input
                  type="text"
                  placeholder="Contact Phone"
                  value={newCenter.contactPhone}
                  onChange={(e) => setNewCenter({ ...newCenter, contactPhone: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <input
                type="text"
                required
                placeholder="Full Address"
                value={newCenter.address}
                onChange={(e) => setNewCenter({ ...newCenter, address: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200"
              />
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="number"
                  step="0.0001"
                  value={newCenter.lat}
                  onChange={(e) => setNewCenter({ ...newCenter, lat: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
                <input
                  type="number"
                  step="0.0001"
                  value={newCenter.lng}
                  onChange={(e) => setNewCenter({ ...newCenter, lng: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-navy text-white font-bold hover:bg-slate-800"
              >
                Create Distribution Center
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
