import loyalty from '../loyalty.js';
import duePayments from '../lib/due-payments.cjs';
import drafts from '../lib/pos-drafts.cjs';
import { body, query, rpc, send, session } from '../lib/supabase.mjs';

const DATA_TABLES = ['products', 'batches', 'posDrafts', 'stockLosses', 'duePayments', 'sales', 'expenses', 'customers', 'suppliers', 'settings'];
const rowKey = (table, row) => table === 'settings' ? row.key : row.id;

async function loadState() {
  const rows = await query('pos_cloud_state?select=initialized,tables,processed,conflicts,version&id=eq.1');
  if (!rows?.length) throw new Error('Cloud state is missing. Run supabase/cloud-schema.sql first.');
  loyalty.hydrate(rows[0].tables);
  return rows[0];
}

function upsert(tables, table, key, incoming, before) {
  const rows = Array.isArray(tables[table]) ? [...tables[table]] : [];
  const index = rows.findIndex((row) => rowKey(table, row) === key);
  if (!incoming) { if (index >= 0) rows.splice(index, 1); }
  else if (index < 0) rows.push(incoming);
  else {
    const current = rows[index];
    const merged = { ...current, ...incoming };
    if (table === 'customers') {
      merged.loyaltyPoints = Number(current.loyaltyPoints || 0);
      merged.loyaltySpendCents = Number(current.loyaltySpendCents || 0);
      merged.loyaltyCycleSpendCents = current.loyaltyCycleSpendCents;
      merged.loyaltyRedeemDates = current.loyaltyRedeemDates || [];
    }
    if (table === 'products') merged.stock = Number(current.stock || 0) + (before ? Number(incoming.stock || 0) - Number(before.stock || 0) : 0);
    if (table === 'batches' && before) merged.qty = Number(current.qty || 0) + Number(incoming.qty || 0) - Number(before.qty || 0);
    rows[index] = merged;
  }
  tables[table] = rows;
}

function applySale(tables, event) {
  const sales = tables.sales || [], previous = sales.find((sale) => sale.id === event.key);
  const next = event.record;
  const draftError=drafts.validateSale(tables,next,previous);
  if(draftError)return draftError;
  const reward = loyalty.prepare(tables,next,previous);
  if(reward.error)return reward.error;
  const quantities = new Map(), items = new Map();
  const collect = (sale, sign) => { for (const item of sale?.items || []) {
    const key = `${item.productId}|${item.batchId || ''}`;
    const qty = Math.max(0, Number(item.qty || 0) - Number(item.returnedQty || 0));
    quantities.set(key, (quantities.get(key) || 0) + sign * qty); items.set(key, item);
  }};
  collect(previous, -1); collect(next, 1);
  for (const [key, delta] of quantities) {
    if (delta <= 0) continue;
    const item = items.get(key), product = (tables.products || []).find((p) => p.id === item.productId);
    if (!product) return `Product is missing on the server: ${item.name}`;
    if (Number(product.stock || 0) < delta) return `Insufficient stock for ${item.name}`;
    if (item.batchId) {
      const batch = (tables.batches || []).find((b) => b.id === item.batchId);
      if (!batch) return `Batch is missing on the server: ${item.batchNo || item.batchId}`;
      if (Number(batch.qty || 0) < delta) return `Insufficient stock in batch ${item.batchNo || item.batchId}`;
    }
  }
  for (const [key, delta] of quantities) {
    if (!delta) continue;
    const item = items.get(key), product = (tables.products || []).find((p) => p.id === item.productId);
    if (product) product.stock = Number(product.stock || 0) - delta;
    if (item.batchId) {
      const batch = (tables.batches || []).find((b) => b.id === item.batchId);
      if (batch) batch.qty = Number(batch.qty || 0) - delta;
    }
  }
  upsert(tables, 'sales', event.key, next, null);
  loyalty.commit(reward);
  drafts.completeSale(tables,next);
  return '';
}

function applyEvent(state, event) {
  if (state.processed.some((item) => item.id === event.id)) return { id: event.id, status: 'duplicate' };
  let status = 'applied', reason = '';
  if (!DATA_TABLES.includes(event.store)) { status = 'rejected'; reason = 'Unknown data table'; }
  else if (event.store === 'posDrafts' && event.op === 'put') {
    reason=drafts.validateDraft(event.record,(state.tables.posDrafts||[]).find(d=>d.id===event.key));
    if(reason)status='conflict';else upsert(state.tables,event.store,event.key,event.record,null);
  } else if (event.store === 'duePayments' && event.op === 'put' && event.record) {
    reason = duePayments.validateDuePayment(state.tables,event.record);
    if(reason) status='conflict'; else upsert(state.tables,event.store,event.key,event.record,null);
  } else if (event.store === 'sales' && event.op === 'put' && duePayments.saleHasPayments(state.tables,event.key)) {
    status='conflict'; reason='Invoice has customer payments and cannot be changed';
  } else if (event.store === 'sales' && event.op === 'put' && event.record) {
    reason = applySale(state.tables, event);
    if (reason) {
      status = 'conflict';
      state.conflicts.push({ eventId: event.id, invoice: event.record.invoice || '', deviceId: event.deviceId || '', reason, at: Date.now() });
    }
  } else if (event.op === 'put' || event.op === 'delete') {
    upsert(state.tables, event.store, event.key, event.op === 'put' ? event.record : null, event.before || null);
  } else { status = 'rejected'; reason = 'Invalid change'; }
  state.processed.push({ id: event.id, status, reason });
  if (state.processed.length > 10000) state.processed.splice(0, state.processed.length - 10000);
  return { id: event.id, status, reason };
}

export default async function handler(req, res) {
  try {
    const actor = await session(req);
    if (!actor) return send(res, 401, { error: 'Session expired. Sign in again.' });
    const action = String(req.query?.action || '');
    if (req.method === 'GET' && action === 'snapshot') {
      const state = await loadState();
      const tables = { ...(state.tables || {}) };
      const role = String(actor.role || '').toLowerCase();
      if (role === 'admin') {
        tables.staff = await rpc('pos_manage_staff', { p_action: 'list', p_id: '', p_name: '', p_role: '', p_pin: '', p_active: true }) || [];
      } else {
        delete tables.staff;
        delete tables.expenses;
        if (role === 'cashier' || role === 'salesman') { delete tables.sales; delete tables.suppliers; delete tables.duePayments; }
      }
      return send(res, 200, { initialized: state.initialized, tables, conflicts: state.conflicts || [] });
    }
    if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
    const input = await body(req), state = await loadState();
    if (action === 'bootstrap') {
      if (actor.role !== 'Admin') return send(res, 403, { error: 'Administrator access required' });
      if (state.initialized) return send(res, 409, { error: 'Cloud data is already initialized' });
      const tables = {};
      for (const name of DATA_TABLES) tables[name] = Array.isArray(input.tables?.[name]) ? input.tables[name] : [];
      const version = await rpc('pos_commit_state', { p_version: state.version, p_initialized: true, p_tables: tables, p_processed: [], p_conflicts: [] });
      return version == null ? send(res, 409, { error: 'Cloud data changed; retry sync' }) : send(res, 200, { ok: true });
    }
    if (action === 'sync') {
      const events = Array.isArray(input.events) ? input.events.filter((event) => event && typeof event.id === 'string') : [];
      const role = String(actor.role || '').toLowerCase();
      if (role === 'salesman' && events.some(event => event.store !== 'posDrafts' || event.op !== 'put' || event.record?.status !== 'pending' || event.record?.createdById !== actor.id)) {
        return send(res, 403, { error: 'Salesmen can only submit their own pending orders' });
      }
      if (['admin', 'manager', 'cashier'].includes(role) && events.some(event => event.store === 'posDrafts' && (event.op !== 'put' || event.record?.status !== 'cancelled'))) {
        return send(res, 403, { error: 'Staff can only cancel pending orders' });
      }
      if (role === 'cashier' && events.some((event) => !(['sales', 'customers'].includes(event.store) && event.op === 'put') && !(event.store === 'posDrafts' && event.op === 'put' && event.record?.status === 'cancelled'))) {
        return send(res, 403, { error: 'Cashier accounts can only record sales and customer details' });
      }
      if (role === 'manager' && events.some((event) => ['settings', 'expenses'].includes(event.store))) {
        return send(res, 403, { error: 'Only an administrator can manage expenses or change store settings' });
      }
      let current = state, results = [], committed = null;
      for (let attempt = 0; attempt < 4; attempt++) {
        if (!current.initialized) return send(res, 409, { error: 'Cloud data needs to be initialized first' });
        results = events.map((event) => applyEvent(current, event));
        committed = await rpc('pos_commit_state', { p_version: current.version, p_initialized: true, p_tables: current.tables, p_processed: current.processed, p_conflicts: current.conflicts });
        if (committed != null) break;
        current = await loadState(); committed = null;
      }
      if (committed == null) return send(res, 409, { error: 'Cloud data is busy; retry sync' });
      current = await loadState();
      const tables = { ...(current.tables || {}) };
      if (role === 'admin') {
        tables.staff = await rpc('pos_manage_staff', { p_action: 'list', p_id: '', p_name: '', p_role: '', p_pin: '', p_active: true }) || [];
      } else {
        delete tables.staff;
        delete tables.expenses;
        if (role === 'cashier' || role === 'salesman') { delete tables.sales; delete tables.suppliers; delete tables.duePayments; }
      }
      return send(res, 200, { results, snapshot: { initialized: current.initialized, tables, conflicts: current.conflicts || [] } });
    }
    return send(res, 400, { error: 'Unknown cloud action' });
  } catch (error) {
    console.error('POS cloud sync:', error.message);
    return send(res, 503, { error: 'Cloud storage is unavailable. Check the setup and try again.' });
  }
}
