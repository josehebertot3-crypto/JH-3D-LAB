import React, { useState, useEffect } from 'react';
import { db, auth } from '../../firebase/config';
import { doc, getDoc, addDoc, collection, onSnapshot, query, where } from 'firebase/firestore';
import { Check, Info, Coins, QrCode, ClipboardCheck, Clipboard, ExternalLink, Calendar, AlertCircle } from 'lucide-react';

interface PlansSectionProps {
  user: any;
  userProfile: any;
  onOpenAuth: () => void;
}

export default function PlansSection({ user, userProfile, onOpenAuth }: PlansSectionProps) {
  const [selectedPlan, setSelectedPlan] = useState<{ name: string; price: number; credits: number } | null>(null);
  const [pixKey, setPixKey] = useState('comercial@jh3dlab.com'); // default fallback
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [pendingOrders, setPendingOrders] = useState<any[]>([]);

  // Fetch Pix Key via our secure, connected server endpoint (resolves iframe offline/connection errors)
  useEffect(() => {
    const fetchPixKey = async () => {
      try {
        const res = await fetch('/api/settings/pix');
        if (res.ok) {
          const data = await res.json();
          setPixKey(data.key || 'comercial@jh3dlab.com');
        }
      } catch (err) {
        console.error('Error fetching Pix Key settings:', err);
      }
    };
    fetchPixKey();
  }, [selectedPlan]);

  // Listen to user's pending orders
  useEffect(() => {
    if (!user) {
      setPendingOrders([]);
      return;
    }

    const q = query(
      collection(db, 'orders'),
      where('userId', '==', user.uid),
      where('status', '==', 'pending')
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const orders = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setPendingOrders(orders);
    });

    return () => unsubscribe();
  }, [user]);

  const handleCopyPix = () => {
    navigator.clipboard.writeText(pixKey);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handlePurchase = (plan: { name: string; price: number; credits: number }) => {
    if (!user) {
      onOpenAuth();
      return;
    }
    setSelectedPlan(plan);
    setSuccessMessage(null);
  };

  const handleConfirmPayment = async () => {
    if (!user || !selectedPlan) return;
    setLoading(true);

    try {
      // Add order to Firestore
      await addDoc(collection(db, 'orders'), {
        userId: user.uid,
        userEmail: user.email,
        planName: selectedPlan.name,
        price: selectedPlan.price,
        credits: selectedPlan.credits,
        status: 'pending',
        pixKeyUsed: pixKey,
        createdAt: new Date().toISOString()
      });

      setSuccessMessage('Pedido de compra enviado com sucesso! Nosso suporte irá verificar a transferência Pix e ativar seus créditos em instantes.');
      setSelectedPlan(null);
    } catch (err) {
      console.error('Error creating order:', err);
      alert('Ocorreu um erro ao registrar seu pedido. Tente novamente.');
    } finally {
      setLoading(false);
    }
  };

  const plans = [
    {
      name: 'Plano Grátis (Normal)',
      price: 0,
      credits: 3,
      features: [
        '3 modelos 3D grátis para testar',
        'Modelos em qualidade normal',
        'Acesso à comunidade',
        'Exportação em GLTF/OBJ'
      ],
      cta: 'Plano Ativo',
      color: 'border-slate-800 bg-slate-900/30'
    },
    {
      name: 'Plano Médio',
      price: 10,
      credits: 50,
      features: [
        '50 créditos de geração 3D',
        'Prioridade padrão na fila',
        'Acesso aos modelos v2.0 e Gen-2',
        'Texturas realistas em HD',
        'Exportação em todos os formatos'
      ],
      cta: 'Assinar por R$ 10',
      color: 'border-indigo-500/50 bg-indigo-950/10 shadow-indigo-500/5'
    },
    {
      name: 'Plano Premium',
      price: 20,
      credits: 200,
      features: [
        '200 créditos de geração 3D',
        'Fila VIP ultra rápida (fast-track)',
        'Modelagem com inteligência máxima',
        'Texturização aprimorada por IA',
        'Suporte dedicado no Whatsapp',
        'Direitos de uso comercial completos'
      ],
      cta: 'Assinar por R$ 20',
      color: 'border-violet-500/80 bg-violet-950/10 shadow-violet-500/10'
    }
  ];

  return (
    <section id="planos-section" className="my-16 border-t border-slate-900 pt-16">
      <div className="text-center max-w-3xl mx-auto mb-12">
        <div className="inline-flex h-9 items-center justify-center rounded-full bg-indigo-500/10 px-3 py-1 text-xs font-mono text-indigo-400 border border-indigo-500/20 mb-4">
          NOSSOS PLANOS DE IA 3D
        </div>
        <h2 className="font-display font-bold text-3xl tracking-tight text-slate-100 sm:text-4xl">
          Escolha seu Plano e comece a gerar em segundos
        </h2>
        <p className="mt-4 text-sm text-slate-400 leading-relaxed">
          Sem faturas recorrentes indesejadas. Compre créditos Pix seguros e use quando quiser! Suas informações de compra são salvas de forma 100% criptografada no Firebase.
        </p>
      </div>

      {successMessage && (
        <div className="max-w-3xl mx-auto mb-8 flex items-start space-x-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 p-5 text-sm text-emerald-400">
          <Check className="h-5 w-5 shrink-0 animate-bounce mt-0.5" />
          <div>
            <h4 className="font-semibold text-emerald-300">Pagamento Registrado com Sucesso</h4>
            <p className="mt-1 text-xs text-slate-400 leading-relaxed">{successMessage}</p>
          </div>
        </div>
      )}

      {/* Pending orders alert */}
      {pendingOrders.length > 0 && (
        <div className="max-w-3xl mx-auto mb-8 flex items-start space-x-3 rounded-2xl bg-amber-500/10 border border-amber-500/20 p-4 text-xs text-amber-400">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <div>
            <span className="font-bold">Aguardando Aprovação de Pix:</span>
            {pendingOrders.map((order) => (
              <p key={order.id} className="mt-1 text-slate-400 leading-relaxed">
                Você tem um pedido pendente de <strong className="text-amber-300">{order.planName}</strong> (R$ {order.price}) criado em {new Date(order.createdAt).toLocaleDateString()}.
              </p>
            ))}
          </div>
        </div>
      )}

      {/* Pricing Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 max-w-6xl mx-auto">
        {plans.map((plan) => {
          const isUserPlan = userProfile && userProfile.plan === (plan.price === 0 ? 'free' : plan.price === 10 ? 'medium' : 'premium');
          return (
            <div
              key={plan.name}
              className={`flex flex-col justify-between rounded-2xl border p-6 md:p-8 transition-all hover:scale-[1.01] ${plan.color}`}
            >
              <div>
                <div className="flex items-center justify-between mb-4">
                  <h3 className="font-display font-bold text-lg text-slate-200">{plan.name}</h3>
                  <div className="flex h-8 items-center space-x-1 rounded-lg bg-slate-950 px-2.5 font-mono text-xs text-indigo-400 border border-slate-800">
                    <Coins className="h-3.5 w-3.5" />
                    <span>{plan.credits} mod.</span>
                  </div>
                </div>

                <div className="flex items-baseline mb-6">
                  <span className="text-3xl font-bold text-slate-100 font-display">
                    {plan.price === 0 ? 'Grátis' : `R$ ${plan.price}`}
                  </span>
                  {plan.price > 0 && (
                    <span className="ml-1 text-xs text-slate-500 font-mono">/ pagamento único</span>
                  )}
                </div>

                <ul className="space-y-3 border-t border-slate-800/60 pt-6 mb-8 text-xs text-slate-400">
                  {plan.features.map((feature, i) => (
                    <li key={i} className="flex items-center space-x-2">
                      <Check className="h-4 w-4 text-indigo-400 shrink-0" />
                      <span>{feature}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {plan.price === 0 ? (
                <button
                  disabled
                  className="w-full rounded-xl bg-slate-950 border border-slate-800/80 py-3 text-xs font-bold text-slate-500 text-center"
                >
                  Plano Padrão Ativo
                </button>
              ) : (
                <button
                  onClick={() => handlePurchase({ name: plan.price === 10 ? 'Plano Médio' : 'Plano Premium', price: plan.price, credits: plan.credits })}
                  className={`w-full rounded-xl py-3 text-xs font-bold transition text-center ${
                    isUserPlan 
                      ? 'bg-slate-950 border border-indigo-500/30 text-indigo-400' 
                      : 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-md'
                  }`}
                >
                  {isUserPlan ? 'Seu Plano Atual' : plan.cta}
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* Pix Payment Modal */}
      {selectedPlan && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
          <div className="relative w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl text-slate-100">
            
            <button
              onClick={() => setSelectedPlan(null)}
              className="absolute top-4 right-4 rounded-xl p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100 transition"
            >
              &times;
            </button>

            <div className="text-center mb-6">
              <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-600/10 text-indigo-400 mb-3 border border-indigo-500/20">
                <QrCode className="h-6 w-6 animate-pulse" />
              </div>
              <h3 className="font-display font-bold text-lg text-slate-100">Pagamento Pix Seguro</h3>
              <p className="text-xs text-slate-400 mt-1">
                Adquira o <strong>{selectedPlan.name}</strong> por R$ {selectedPlan.price}
              </p>
            </div>

            <div className="rounded-xl bg-slate-950 p-4 border border-slate-800 mb-4 text-center">
              <span className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-2">
                Chave Pix de Recebimento
              </span>
              <div className="flex items-center justify-between rounded-lg bg-slate-900 px-3 py-2 border border-slate-850">
                <span className="font-mono text-xs text-indigo-300 break-all select-all pr-2">
                  {pixKey}
                </span>
                <button
                  onClick={handleCopyPix}
                  className="p-1.5 rounded bg-indigo-600/10 hover:bg-indigo-600/20 text-indigo-400 transition"
                  title="Copiar Chave Pix"
                >
                  {copied ? <ClipboardCheck className="h-4 w-4 text-emerald-400" /> : <Clipboard className="h-4 w-4" />}
                </button>
              </div>
              {copied && <span className="text-[10px] text-emerald-400 mt-1 block">Copiado para a área de transferência!</span>}
            </div>

            <div className="space-y-3 mb-6 text-xs text-slate-400">
              <p className="flex items-start space-x-2">
                <span className="bg-slate-950 border border-slate-800 text-[10px] text-indigo-400 px-1.5 py-0.5 rounded mr-1">1</span>
                <span>Copie a chave Pix acima (E-mail ou Chave correspondente).</span>
              </p>
              <p className="flex items-start space-x-2">
                <span className="bg-slate-950 border border-slate-800 text-[10px] text-indigo-400 px-1.5 py-0.5 rounded mr-1">2</span>
                <span>Abra o app do seu banco, escolha <strong>Pix</strong> e pague o valor de <strong className="text-slate-100">R$ {selectedPlan.price},00</strong>.</span>
              </p>
              <p className="flex items-start space-x-2">
                <span className="bg-slate-950 border border-slate-800 text-[10px] text-indigo-400 px-1.5 py-0.5 rounded mr-1">3</span>
                <span>Após fazer a transferência, clique no botão <strong>"Já realizei o Pix!"</strong> abaixo para registrar seu pedido.</span>
              </p>
            </div>

            <button
              onClick={handleConfirmPayment}
              disabled={loading}
              className="w-full flex items-center justify-center space-x-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 py-3 text-sm font-bold text-white shadow-md transition disabled:opacity-50"
            >
              <span>{loading ? 'Registrando...' : 'Já realizei o Pix! Enviar Pedido'}</span>
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
