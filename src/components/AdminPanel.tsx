import React, { useState, useEffect } from 'react';
import { db, auth } from '../firebase/config';
import { 
  collection, 
  doc, 
  getDoc, 
  setDoc, 
  updateDoc, 
  onSnapshot, 
  query, 
  orderBy,
  increment
} from 'firebase/firestore';
import { X, Save, CheckCircle, XCircle, Users, Receipt, Key, Edit, Plus, Minus, Settings, ShieldAlert } from 'lucide-react';

interface AdminPanelProps {
  isOpen: boolean;
  onClose: () => void;
  adminEmail: string;
}

export default function AdminPanel({ isOpen, onClose, adminEmail }: AdminPanelProps) {
  const [pixKey, setPixKey] = useState('');
  const [orders, setOrders] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [activeTab, setActiveTab] = useState<'orders' | 'users' | 'settings'>('orders');
  const [editingCreditsUserId, setEditingCreditsUserId] = useState<string | null>(null);
  const [creditsAdjustment, setCreditsAdjustment] = useState<number>(10);
  const [saveLoading, setSaveLoading] = useState(false);

  useEffect(() => {
    if (!isOpen) return;

    // Fetch Pix Key settings via server proxy
    const fetchPix = async () => {
      try {
        const res = await fetch('/api/settings/pix');
        if (res.ok) {
          const data = await res.json();
          setPixKey(data.key || '');
        }
      } catch (err) {
        console.error('Error fetching Pix Key settings via proxy:', err);
      }
    };
    fetchPix();

    // Listen to all orders
    const ordersQuery = query(collection(db, 'orders'), orderBy('createdAt', 'desc'));
    const unsubscribeOrders = onSnapshot(ordersQuery, (snapshot) => {
      const orderList = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setOrders(orderList);
    });

    // Listen to all users
    const usersQuery = query(collection(db, 'users'), orderBy('createdAt', 'desc'));
    const unsubscribeUsers = onSnapshot(usersQuery, (snapshot) => {
      const userList = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setUsers(userList);
    });

    return () => {
      unsubscribeOrders();
      unsubscribeUsers();
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSavePixKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveLoading(true);
    try {
      const token = await auth.currentUser?.getIdToken();
      const response = await fetch('/api/settings/pix', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ key: pixKey.trim() })
      });

      if (response.ok) {
        alert('Chave Pix atualizada com sucesso!');
      } else {
        const errData = await response.json();
        alert(`Erro ao atualizar a Chave Pix: ${errData.error || 'Erro desconhecido'}`);
      }
    } catch (err) {
      console.error(err);
      alert('Erro ao atualizar a Chave Pix.');
    } finally {
      setSaveLoading(false);
    }
  };

  const handleApproveOrder = async (order: any) => {
    if (!window.confirm(`Deseja aprovar o pedido do plano ${order.planName} para o usuário ${order.userEmail}?`)) return;

    try {
      // 1. Update user plan and add credits in Firestore
      const userRef = doc(db, 'users', order.userId);
      const userSnap = await getDoc(userRef);

      const planNameSimplified = order.planName.toLowerCase().includes('médio') ? 'medium' : 'premium';
      const addedCredits = order.credits || (planNameSimplified === 'medium' ? 50 : 200);

      if (userSnap.exists()) {
        await updateDoc(userRef, {
          plan: planNameSimplified,
          credits: increment(addedCredits),
          totalSpent: increment(order.price)
        });
      } else {
        await setDoc(userRef, {
          uid: order.userId,
          email: order.userEmail,
          plan: planNameSimplified,
          credits: addedCredits,
          totalSpent: order.price,
          createdAt: new Date().toISOString()
        });
      }

      // 2. Mark order as approved
      await updateDoc(doc(db, 'orders', order.id), {
        status: 'approved',
        approvedAt: new Date().toISOString()
      });

      alert('Pedido aprovado com sucesso! Os créditos e o plano do usuário foram atualizados.');
    } catch (err) {
      console.error('Error approving order:', err);
      alert('Erro ao aprovar o pedido.');
    }
  };

  const handleRejectOrder = async (orderId: string) => {
    if (!window.confirm('Tem certeza que deseja recusar este pedido de Pix?')) return;
    try {
      await updateDoc(doc(db, 'orders', orderId), {
        status: 'rejected',
        rejectedAt: new Date().toISOString()
      });
      alert('Pedido recusado.');
    } catch (err) {
      console.error(err);
      alert('Erro ao recusar pedido.');
    }
  };

  const handleAdjustCredits = async (userId: string, currentCredits: number) => {
    try {
      const userRef = doc(db, 'users', userId);
      await updateDoc(userRef, {
        credits: currentCredits + creditsAdjustment
      });
      setEditingCreditsUserId(null);
      alert('Créditos ajustados com sucesso!');
    } catch (err) {
      console.error(err);
      alert('Erro ao ajustar créditos.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/90 backdrop-blur-md">
      <div className="relative w-full max-w-4xl h-[85vh] rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl flex flex-col text-slate-100 overflow-hidden">
        
        {/* Header bar */}
        <div className="flex items-center justify-between border-b border-slate-800/80 px-6 py-4">
          <div className="flex items-center space-x-2 text-indigo-400">
            <ShieldAlert className="h-5 w-5 animate-pulse" />
            <h2 className="font-display font-bold text-base text-slate-100">Painel de Administração (JH3DLAB)</h2>
          </div>
          <button
            onClick={onClose}
            className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100 transition"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Navigation tabs */}
        <div className="flex border-b border-slate-800/50 bg-slate-950/30 px-6">
          <button
            onClick={() => setActiveTab('orders')}
            className={`flex items-center space-x-2 border-b-2 py-3 px-4 text-xs font-semibold tracking-wide uppercase transition ${
              activeTab === 'orders' 
                ? 'border-indigo-500 text-indigo-400' 
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Receipt className="h-4 w-4" />
            <span>Pedidos de Pix ({orders.filter(o => o.status === 'pending').length})</span>
          </button>
          <button
            onClick={() => setActiveTab('users')}
            className={`flex items-center space-x-2 border-b-2 py-3 px-4 text-xs font-semibold tracking-wide uppercase transition ${
              activeTab === 'users' 
                ? 'border-indigo-500 text-indigo-400' 
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Users className="h-4 w-4" />
            <span>Usuários ({users.length})</span>
          </button>
          <button
            onClick={() => setActiveTab('settings')}
            className={`flex items-center space-x-2 border-b-2 py-3 px-4 text-xs font-semibold tracking-wide uppercase transition ${
              activeTab === 'settings' 
                ? 'border-indigo-500 text-indigo-400' 
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Settings className="h-4 w-4" />
            <span>Sua Chave Pix</span>
          </button>
        </div>

        {/* Active view content */}
        <div className="flex-1 overflow-y-auto p-6">
          
          {/* ORDERS TAB */}
          {activeTab === 'orders' && (
            <div className="space-y-4">
              <h3 className="text-sm font-semibold text-slate-200 mb-2">Histórico de Compras & Transferências Pix</h3>
              {orders.length === 0 ? (
                <p className="text-xs text-slate-500 italic">Nenhum pedido de Pix registrado no sistema.</p>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-slate-800/80 bg-slate-950/20">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-800 bg-slate-950/80 text-slate-400 font-mono text-[10px] uppercase">
                        <th className="p-3">Data</th>
                        <th className="p-3">E-mail do Usuário</th>
                        <th className="p-3">Plano</th>
                        <th className="p-3">Valor</th>
                        <th className="p-3">Chave Recebedora</th>
                        <th className="p-3">Status</th>
                        <th className="p-3 text-right">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-850">
                      {orders.map((order) => (
                        <tr key={order.id} className="hover:bg-slate-900/30">
                          <td className="p-3 font-mono text-slate-500">
                            {order.createdAt ? new Date(order.createdAt).toLocaleString() : 'Sem data'}
                          </td>
                          <td className="p-3 font-semibold text-slate-300">{order.userEmail}</td>
                          <td className="p-3">
                            <span className="rounded bg-indigo-950/60 border border-indigo-900 px-2 py-0.5 text-indigo-400 font-medium">
                              {order.planName}
                            </span>
                          </td>
                          <td className="p-3 font-bold text-slate-200">R$ {order.price},00</td>
                          <td className="p-3 font-mono text-slate-500 break-all max-w-[150px]">{order.pixKeyUsed || 'Padrão'}</td>
                          <td className="p-3">
                            <span className={`inline-flex rounded-full px-2 py-0.5 font-bold text-[9px] uppercase tracking-wide border ${
                              order.status === 'approved' 
                                ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400' 
                                : order.status === 'rejected'
                                ? 'bg-red-500/10 border-red-500/20 text-red-400'
                                : 'bg-amber-500/10 border-amber-500/20 text-amber-400 animate-pulse'
                            }`}>
                              {order.status === 'approved' ? 'Aprovado' : order.status === 'rejected' ? 'Recusado' : 'Aguardando'}
                            </span>
                          </td>
                          <td className="p-3 text-right">
                            {order.status === 'pending' ? (
                              <div className="flex items-center justify-end space-x-2">
                                <button
                                  onClick={() => handleApproveOrder(order)}
                                  className="flex items-center space-x-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white px-2.5 py-1 font-bold font-mono text-[10px] transition"
                                >
                                  <CheckCircle className="h-3.5 w-3.5" />
                                  <span>Aprovar</span>
                                </button>
                                <button
                                  onClick={() => handleRejectOrder(order.id)}
                                  className="flex items-center space-x-1 rounded bg-red-600 hover:bg-red-500 text-white px-2.5 py-1 font-bold font-mono text-[10px] transition"
                                >
                                  <XCircle className="h-3.5 w-3.5" />
                                  <span>Recusar</span>
                                </button>
                              </div>
                            ) : (
                              <span className="text-[10px] text-slate-600 italic">Concluído</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* USERS TAB */}
          {activeTab === 'users' && (
            <div className="space-y-4">
              <h3 className="text-sm font-semibold text-slate-200 mb-2">Controle Geral de Usuários & Créditos</h3>
              <div className="overflow-x-auto rounded-xl border border-slate-800/80 bg-slate-950/20">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 bg-slate-950/80 text-slate-400 font-mono text-[10px] uppercase">
                      <th className="p-3">E-mail do Usuário</th>
                      <th className="p-3">Plano Atual</th>
                      <th className="p-3">Créditos de Geração</th>
                      <th className="p-3">Total Comprado</th>
                      <th className="p-3">Cadastro</th>
                      <th className="p-3 text-right">Ajustar Saldo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-850">
                    {users.map((u) => (
                      <tr key={u.id} className="hover:bg-slate-900/30">
                        <td className="p-3 font-semibold text-slate-300">{u.email}</td>
                        <td className="p-3">
                          <span className={`rounded-md px-2 py-0.5 border text-[10px] uppercase font-bold ${
                            u.plan === 'premium'
                              ? 'bg-violet-500/10 border-violet-500/20 text-violet-400'
                              : u.plan === 'medium'
                              ? 'bg-indigo-500/10 border-indigo-500/20 text-indigo-400'
                              : 'bg-slate-950 border-slate-800 text-slate-500'
                          }`}>
                            {u.plan === 'premium' ? 'Premium' : u.plan === 'medium' ? 'Médio' : 'Grátis'}
                          </span>
                        </td>
                        <td className="p-3">
                          <div className="flex items-center space-x-1.5 font-mono">
                            <span className="text-slate-100 font-bold">{u.credits}</span>
                            <span className="text-slate-500">créditos</span>
                          </div>
                        </td>
                        <td className="p-3 font-semibold text-slate-300">R$ {u.totalSpent || 0},00</td>
                        <td className="p-3 font-mono text-slate-500">
                          {u.createdAt ? new Date(u.createdAt).toLocaleDateString() : 'N/A'}
                        </td>
                        <td className="p-3 text-right">
                          {editingCreditsUserId === u.id ? (
                            <div className="flex items-center justify-end space-x-1">
                              <input
                                type="number"
                                value={creditsAdjustment}
                                onChange={(e) => setCreditsAdjustment(Number(e.target.value))}
                                className="w-16 rounded bg-slate-950 border border-slate-800 p-1 text-center font-bold text-xs"
                              />
                              <button
                                onClick={() => handleAdjustCredits(u.id, u.credits)}
                                className="bg-indigo-600 hover:bg-indigo-500 text-white px-2 py-1 rounded text-[10px] font-bold"
                              >
                                Aplicar
                              </button>
                              <button
                                onClick={() => setEditingCreditsUserId(null)}
                                className="bg-slate-800 hover:bg-slate-700 text-slate-300 px-2 py-1 rounded text-[10px]"
                              >
                                Cancelar
                              </button>
                            </div>
                          ) : (
                            <button
                              onClick={() => {
                                setEditingCreditsUserId(u.id);
                                setCreditsAdjustment(10);
                              }}
                              className="inline-flex items-center space-x-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 px-2.5 py-1 font-bold text-[10px] transition"
                            >
                              <Edit className="h-3 w-3" />
                              <span>GIFT / AJUSTAR</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* SETTINGS TAB */}
          {activeTab === 'settings' && (
            <div className="max-w-md space-y-6">
              <div>
                <h3 className="text-sm font-semibold text-slate-200 mb-2">Configuração da Chave Pix do Dono do App</h3>
                <p className="text-xs text-slate-400 leading-relaxed mb-4">
                  Esta é a Chave Pix que os clientes verão ao escolher comprar planos médios ou premium. Quando um cliente realizar o pagamento para essa chave, o pedido pendente aparecerá na aba de <strong>Pedidos de Pix</strong> para você aprovar.
                </p>
              </div>

              <form onSubmit={handleSavePixKey} className="space-y-4">
                <div>
                  <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">
                    Sua Chave Pix para Recebimento
                  </label>
                  <input
                    type="text"
                    required
                    value={pixKey}
                    onChange={(e) => setPixKey(e.target.value)}
                    placeholder="E-mail, CPF, Celular ou Chave Aleatória Pix..."
                    className="w-full rounded-xl border border-slate-800 bg-slate-950 px-4 py-3 text-sm text-slate-200 placeholder-slate-700 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 outline-none font-mono"
                  />
                </div>

                <button
                  type="submit"
                  disabled={saveLoading}
                  className="flex items-center space-x-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 px-6 py-3 text-xs font-bold text-white shadow-md transition disabled:opacity-50"
                >
                  <Save className="h-4 w-4" />
                  <span>{saveLoading ? 'Salvando...' : 'Salvar Chave Pix'}</span>
                </button>
              </form>
            </div>
          )}

        </div>
      </div>
    </div>
  );
}
