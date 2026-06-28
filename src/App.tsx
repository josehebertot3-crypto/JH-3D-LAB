import React, { useState, useEffect, useRef } from 'react';
import { 
  Rotate3d, 
  Sparkles, 
  Upload, 
  Image as ImageIcon, 
  History, 
  ArrowRight, 
  CheckCircle, 
  XCircle, 
  AlertTriangle, 
  Coins, 
  Trash2, 
  ExternalLink,
  ChevronRight,
  Info,
  Layers,
  HelpCircle,
  LogIn,
  LogOut,
  ShieldAlert,
  User as UserIcon
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

import ThreeDViewer from './components/ThreeDViewer';
import { ModelTask, TaskStatus, PredefinedExample } from './types';
import { PREDEFINED_EXAMPLES, CREATIVE_PROMPT_SUGGESTIONS } from './examples';

// Firebase Auth & Firestore imports
import { auth, db } from './firebase/config';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';

// Subcomponents
import AuthModal from './components/AuthModal';
import PlansSection from './components/plans/PlansSection';
import AdminPanel from './components/AdminPanel';

export default function App() {
  // States
  const [activeTab, setActiveTab] = useState<'text' | 'image'>('text');
  const provider = 'hyper3d';
  
  // Secure Firebase state managers
  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<any>(null);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isAdminOpen, setIsAdminOpen] = useState(false);
  
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Text-to-3D parameters
  const [prompt, setPrompt] = useState('');
  const [modelStyle, setModelStyle] = useState('Gen-2');

  // Firebase Auth subscriber
  useEffect(() => {
    const unsubscribeAuth = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      if (!currentUser) {
        setUserProfile(null);
      }
    });
    return () => unsubscribeAuth();
  }, []);

  // Real-time listener for user profile credits and plans (with robust REST proxy fallback for iframe environments)
  useEffect(() => {
    if (!user) return;

    const fetchProfileFallback = async () => {
      try {
        const token = await auth.currentUser?.getIdToken();
        const res = await fetch('/api/user/profile', {
          headers: {
            'Authorization': `Bearer ${token}`
          }
        });
        if (res.ok) {
          const data = await res.json();
          setUserProfile(data);
        }
      } catch (err) {
        console.error("Profile fallback fetch failed:", err);
      }
    };

    const unsubscribeProfile = onSnapshot(doc(db, 'users', user.uid), (docSnap) => {
      if (docSnap.exists()) {
        setUserProfile(docSnap.data());
      } else {
        setUserProfile({
          plan: 'free',
          credits: 3
        });
      }
    }, (error) => {
      console.warn("Firestore snapshot failed (possibly sandboxed iframe offline mode). Falling back to REST proxy...", error);
      fetchProfileFallback();
    });
    return () => unsubscribeProfile();
  }, [user]);

  // Image-to-3D parameters
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [isDragActive, setIsDragActive] = useState(false);

  // Generation status state
  const [activeTask, setActiveTask] = useState<ModelTask | null>(null);

  // History state (saved in localStorage)
  const [history, setHistory] = useState<ModelTask[]>(() => {
    const saved = localStorage.getItem('jh3dlab_history');
    return saved ? JSON.parse(saved) : [];
  });

  // Selected Model for the 3D Viewer (defaults to first example or first in history)
  const [selectedModel, setSelectedModel] = useState<{ url: string; name: string; thumbnail?: string }>(() => {
    const savedHistory = localStorage.getItem('jh3dlab_history');
    const parsed = savedHistory ? JSON.parse(savedHistory) : [];
    const completedTask = parsed.find((t: ModelTask) => t.status === 'success' && t.modelUrl);
    if (completedTask) {
      return { url: completedTask.modelUrl!, name: completedTask.name, thumbnail: completedTask.thumbnailUrl };
    }
    return { 
      url: PREDEFINED_EXAMPLES[0].modelUrl, 
      name: PREDEFINED_EXAMPLES[0].name, 
      thumbnail: PREDEFINED_EXAMPLES[0].thumbnailUrl 
    };
  });

  // File Upload input reference
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Save history to localStorage
  useEffect(() => {
    localStorage.setItem('jh3dlab_history', JSON.stringify(history));
  }, [history]);

  // Polling mechanism for active running tasks
  useEffect(() => {
    if (!activeTask || (activeTask.status !== 'queued' && activeTask.status !== 'running')) {
      return;
    }

    const intervalId = setInterval(async () => {
      try {
        console.log(`[Polling] Checking status of task: ${activeTask.tripoTaskId}`);
        const headers: Record<string, string> = {
          'x-provider': provider
        };
        
        // Add secure Auth JWT token to polling request
        const token = await auth.currentUser?.getIdToken();
        if (token) {
          headers['Authorization'] = `Bearer ${token}`;
        }

        const res = await fetch(`/api/tripo/task/${activeTask.tripoTaskId}`, { headers });
        const data = await res.json();

        if (res.ok && data.data) {
          const tripoTask = data.data;
          const currentStatus = tripoTask.status as TaskStatus;
          const currentProgress = tripoTask.progress || 0;

          // Check if status or progress changed
          if (currentStatus !== activeTask.status || currentProgress !== activeTask.progress) {
            const updatedTask: ModelTask = {
              ...activeTask,
              status: currentStatus,
              progress: currentProgress,
            };

            if (currentStatus === 'success') {
              updatedTask.modelUrl = tripoTask.output?.model || tripoTask.output?.gltf || tripoTask.output?.glb;
              updatedTask.thumbnailUrl = tripoTask.output?.rendering || tripoTask.output?.thumbnail;
              updatedTask.progress = 100;

              // Notify success
              console.log('[Polling] Task succeeded! Model URL:', updatedTask.modelUrl);
              
              // Load the newly generated model into the viewer
              if (updatedTask.modelUrl) {
                setSelectedModel({
                  url: updatedTask.modelUrl,
                  name: updatedTask.name,
                  thumbnail: updatedTask.thumbnailUrl
                });
              }

              // Update history & clear active task
              setHistory(prev => [updatedTask, ...prev]);
              setActiveTask(null);
            } else if (currentStatus === 'failed') {
              updatedTask.error = tripoTask.error || 'A geração falhou na API do Hyper3D (Hi3D).';
              updatedTask.progress = 0;
              setHistory(prev => [updatedTask, ...prev]);
              setActiveTask(updatedTask); // Keep so user can see error state
            } else {
              // Update active task progress
              setActiveTask(updatedTask);
            }
          }
        }
      } catch (err: any) {
        console.error('[Polling] Error:', err);
      }
    }, 3000);

    return () => clearInterval(intervalId);
  }, [activeTask, user, provider]);

  // Sign out helper
  const handleSignOut = async () => {
    await signOut(auth);
  };

  // Text To 3D Submission
  const handleGenerateTextTo3D = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim()) return;

    // 1. Require user to be authenticated
    if (!user) {
      setIsAuthModalOpen(true);
      return;
    }

    // 2. Validate credits
    if (userProfile && userProfile.credits <= 0) {
      setErrorMessage('Você não possui créditos de geração suficientes! Por favor, assine um plano Médio ou Premium abaixo para obter créditos.');
      const plansElement = document.getElementById('planos-section');
      if (plansElement) {
        plansElement.scrollIntoView({ behavior: 'smooth' });
      }
      return;
    }

    setErrorMessage(null);
    
    // Create local transient task ID
    const localId = `task-txt-${Date.now()}`;
    const newTask: ModelTask = {
      id: localId,
      name: prompt.trim().substring(0, 24) + (prompt.length > 24 ? '...' : ''),
      type: 'text_to_3d',
      status: 'queued',
      prompt: prompt.trim(),
      progress: 5,
      createdAt: new Date().toISOString()
    };

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'x-provider': provider
      };
      
      // Obtain Firebase ID Token
      const token = await auth.currentUser?.getIdToken();
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }

      const res = await fetch('/api/tripo/task', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          type: 'text_to_3d',
          prompt: prompt.trim(),
          model_version: modelStyle
        })
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Falha ao iniciar geração de modelo 3D.');
      }

      if (data.data && data.data.task_id) {
        newTask.tripoTaskId = data.data.task_id;
        setActiveTask(newTask);
        setPrompt(''); // clear input
      } else {
        throw new Error('Retorno inválido da API do Hyper3D (Hi3D).');
      }

    } catch (err: any) {
      console.error('Error generating Text to 3D:', err);
      setErrorMessage(err.message || 'Erro de rede ao conectar com o proxy.');
    }
  };

  // Image Drag & Drop Handlers
  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setIsDragActive(true);
    } else if (e.type === "dragleave") {
      setIsDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragActive(false);

    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileSelection(e.dataTransfer.files[0]);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      handleFileSelection(e.target.files[0]);
    }
  };

  const handleFileSelection = (file: File) => {
    if (!file.type.startsWith('image/')) {
      alert('Por favor, selecione apenas arquivos de imagem.');
      return;
    }
    setSelectedFile(file);
    const reader = new FileReader();
    reader.onload = (event) => {
      setImagePreview(event.target?.result as string);
    };
    reader.readAsDataURL(file);
  };

  // Image To 3D Submission (Upload + Task initiation)
  const handleGenerateImageTo3D = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) return;

    // 1. Require user to be authenticated
    if (!user) {
      setIsAuthModalOpen(true);
      return;
    }

    // 2. Validate credits
    if (userProfile && userProfile.credits <= 0) {
      setErrorMessage('Você não possui créditos de geração suficientes! Por favor, assine um plano Médio ou Premium abaixo para obter créditos.');
      const plansElement = document.getElementById('planos-section');
      if (plansElement) {
        plansElement.scrollIntoView({ behavior: 'smooth' });
      }
      return;
    }

    setErrorMessage(null);
    const localId = `task-img-${Date.now()}`;
    
    // Stage 1: Uploading state
    const newTask: ModelTask = {
      id: localId,
      name: `Imagem (${selectedFile.name.substring(0, 15)})`,
      type: 'image_to_3d',
      status: 'running',
      imageSrc: imagePreview || undefined,
      progress: 10,
      createdAt: new Date().toISOString()
    };

    setActiveTask(newTask);

    try {
      // Create FormData to upload
      const uploadFormData = new FormData();
      uploadFormData.append('file', selectedFile);

      const headers: Record<string, string> = {
        'x-provider': provider
      };
      
      // Obtain Firebase ID Token
      const token = await auth.currentUser?.getIdToken();
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }

      console.log('[Upload] Sending file to local proxy...');
      const uploadRes = await fetch('/api/tripo/upload', {
        method: 'POST',
        headers,
        body: uploadFormData
      });

      const uploadData = await uploadRes.json();

      if (!uploadRes.ok) {
        throw new Error(uploadData.error || 'Falha ao fazer upload da imagem.');
      }

      const fileToken = uploadData.data?.image_token || uploadData.data?.file_token;
      if (!fileToken) {
        throw new Error('A API não retornou um token de arquivo válido.');
      }

      console.log('[Upload] Upload success. File token obtained:', fileToken);
      
      // Update task with upload success
      const updatedTaskWithToken: ModelTask = {
        ...newTask,
        fileToken,
        progress: 25,
        status: 'queued'
      };
      setActiveTask(updatedTaskWithToken);

      // Stage 2: Create task on Tripo
      console.log(`[Task] Requesting task creation on ${provider} with token...`);
      const taskRes = await fetch('/api/tripo/task', {
        method: 'POST',
        headers: {
          ...headers,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          type: 'image_to_3d',
          file_token: fileToken,
          model_version: modelStyle
        })
      });

      const taskData = await taskRes.json();

      if (!taskRes.ok) {
        throw new Error(taskData.error || 'Falha ao enfileirar tarefa 3D na API.');
      }

      if (taskData.data && taskData.data.task_id) {
        setActiveTask({
          ...updatedTaskWithToken,
          tripoTaskId: taskData.data.task_id,
          status: 'queued',
          progress: 30
        });
        
        // Reset local form file state
        setSelectedFile(null);
        setImagePreview(null);
      } else {
        throw new Error('A resposta de criação de tarefa foi inválida.');
      }

    } catch (err: any) {
      console.error('Image to 3D error:', err);
      setActiveTask(null);
      setErrorMessage(err.message || 'Erro durante a geração com imagem.');
    }
  };

  // Delete history item
  const handleDeleteHistoryItem = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setHistory(prev => prev.filter(item => item.id !== id));
  };

  // Select item from history or examples to load in visualizer
  const handleSelectModel = (url: string, name: string, thumbnail?: string) => {
    setSelectedModel({ url, name, thumbnail });
    // Scroll to top viewer on mobile
    const viewerElement = document.getElementById('3d-viewer-container');
    if (viewerElement) {
      viewerElement.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 font-sans selection:bg-indigo-500 selection:text-white">
      {/* Background radial overlay */}
      <div className="absolute top-0 left-0 w-full h-[600px] bg-gradient-to-b from-indigo-950/20 via-slate-950/0 to-slate-950/0 pointer-events-none" />

      {/* Header Bar */}
      <header className="sticky top-0 z-40 border-b border-slate-900/90 bg-slate-950/80 backdrop-blur-md">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-tr from-indigo-600 to-violet-500 shadow-lg shadow-indigo-500/20">
              <Rotate3d className="h-5 w-5 text-white animate-spin-slow" />
            </div>
            <div>
              <h1 className="font-display font-bold text-lg tracking-wider bg-gradient-to-r from-slate-100 via-indigo-200 to-indigo-400 bg-clip-text text-transparent">
                JH3DLAB
              </h1>
              <span className="block text-[9px] uppercase tracking-widest font-mono text-indigo-400 font-medium">3D AI modeling hub</span>
            </div>
          </div>

          <div className="flex items-center space-x-3">
            {/* User Profile Info (Logged In) */}
            {user ? (
              <div className="flex items-center space-x-3">
                {/* Active Plan Badge */}
                <span className={`hidden sm:inline-flex rounded-lg px-2.5 py-1 font-bold text-[10px] uppercase tracking-wide border ${
                  userProfile?.plan === 'premium'
                    ? 'bg-violet-500/10 border-violet-500/20 text-violet-400'
                    : userProfile?.plan === 'medium'
                    ? 'bg-indigo-500/10 border-indigo-500/20 text-indigo-400'
                    : 'bg-slate-900 border-slate-800 text-slate-400'
                }`}>
                  {userProfile?.plan === 'premium' ? 'Plano Premium' : userProfile?.plan === 'medium' ? 'Plano Médio' : 'Plano Grátis'}
                </span>

                {/* Credits Counter */}
                <div className="flex items-center space-x-1.5 rounded-xl bg-slate-900/80 border border-slate-800 px-3 py-1.5 font-mono text-xs text-indigo-300">
                  <Coins className="h-4 w-4 text-indigo-400 animate-pulse" />
                  <span>Créditos:</span>
                  <span className="font-bold text-slate-100">
                    {userProfile ? userProfile.credits : '3'}
                  </span>
                </div>

                {/* Admin button if email matches */}
                {user.email === 'josehebertot3@gmail.com' && (
                  <button
                    onClick={() => setIsAdminOpen(true)}
                    className="flex items-center space-x-1 rounded-xl bg-red-600 hover:bg-red-500 px-3 py-1.5 text-xs font-bold text-white transition shadow-lg shadow-red-900/20"
                  >
                    <ShieldAlert className="h-4 w-4 animate-pulse" />
                    <span className="hidden md:inline">Painel Admin</span>
                  </button>
                )}

                {/* Sign Out Trigger */}
                <button
                  onClick={handleSignOut}
                  className="rounded-xl border border-slate-800 bg-slate-900 hover:bg-slate-800 p-2 text-slate-400 hover:text-slate-100 transition"
                  title="Sair da Conta"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </div>
            ) : (
              /* Auth trigger (Logged Out) */
              <button
                onClick={() => setIsAuthModalOpen(true)}
                className="flex items-center space-x-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 px-4 py-2 text-xs font-bold text-white shadow-md transition"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>Entrar / Cadastrar</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content Workspace */}
      <main className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-6 md:py-8">

        {/* Global Error Banner */}
        {errorMessage && (
          <div className="mb-6 rounded-2xl border border-rose-500/20 bg-rose-500/5 p-4 flex items-start space-x-3">
            <XCircle className="h-5 w-5 text-rose-400 shrink-0 mt-0.5" />
            <div className="flex-1">
              <h4 className="text-sm font-semibold text-rose-200">Aviso do Sistema</h4>
              <p className="mt-0.5 text-xs text-rose-300/80 leading-relaxed">{errorMessage}</p>
            </div>
            <button 
              onClick={() => setErrorMessage(null)}
              className="text-xs text-slate-400 hover:text-white"
            >
              Fechar
            </button>
          </div>
        )}

        {/* Workspace Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 md:gap-8 items-stretch">
          
          {/* Left Panel: Generators and forms (5 cols on lg) */}
          <div className="lg:col-span-5 flex flex-col space-y-6">
            
            {/* Input Selection Tabs */}
            <div className="rounded-2xl border border-slate-900 bg-slate-900/20 p-1.5 flex space-x-1.5">
              <button
                onClick={() => setActiveTab('text')}
                className={`flex-1 flex items-center justify-center space-x-2 rounded-xl py-3 text-xs font-semibold transition ${
                  activeTab === 'text' 
                    ? 'bg-indigo-600 text-white shadow-md shadow-indigo-500/10' 
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/50'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Prompt para 3D</span>
              </button>
              <button
                onClick={() => setActiveTab('image')}
                className={`flex-1 flex items-center justify-center space-x-2 rounded-xl py-3 text-xs font-semibold transition ${
                  activeTab === 'image' 
                    ? 'bg-indigo-600 text-white shadow-md shadow-indigo-500/10' 
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900/50'
                }`}
              >
                <ImageIcon className="h-3.5 w-3.5" />
                <span>Imagem para 3D</span>
              </button>
            </div>

            {/* Generator Form Panels */}
            <div className="rounded-2xl border border-slate-900/80 bg-slate-900/30 p-5 md:p-6 backdrop-blur-sm flex-1 flex flex-col">
              
              {/* Tab 1: Text-to-3D */}
              {activeTab === 'text' && (
                <form onSubmit={handleGenerateTextTo3D} className="flex-1 flex flex-col space-y-4">
                  <div className="flex-1 space-y-4">
                    <div>
                      <textarea
                        value={prompt}
                        onChange={(e) => setPrompt(e.target.value)}
                        placeholder="Ex: A medieval iron knight helmet, gold decorations, highly polished metallic texture..."
                        disabled={!!activeTask}
                        rows={4}
                        className="w-full rounded-xl border border-slate-800 bg-slate-950 px-4 py-3 text-sm text-slate-100 placeholder-slate-600 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 outline-none resize-none transition disabled:opacity-50"
                      />
                    </div>

                    {/* Predefined prompt helpers */}
                    <div>
                      <span className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">Sugestões rápidas:</span>
                      <div className="flex flex-wrap gap-1.5">
                        {CREATIVE_PROMPT_SUGGESTIONS.slice(0, 4).map((suggestion, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => setPrompt(suggestion)}
                            disabled={!!activeTask}
                            className="text-[10px] px-2.5 py-1.5 rounded-lg border border-slate-800/80 bg-slate-950/60 text-slate-400 hover:text-indigo-300 hover:border-indigo-500/30 hover:bg-indigo-500/5 transition text-left"
                          >
                            {suggestion.substring(0, 35)}...
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Model Version Setting */}
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">Estilo / Versão</label>
                        <select
                          value={modelStyle}
                          onChange={(e) => setModelStyle(e.target.value)}
                          disabled={!!activeTask}
                          className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-slate-300 focus:border-indigo-500 outline-none"
                        >
                          <option value="Gen-2">Rodin Gen-2 (Estável)</option>
                          <option value="Gen-1.5">Rodin Gen-1.5 (Rápido)</option>
                          <option value="Gen-1">Rodin Gen-1 (Clássico)</option>
                        </select>
                      </div>
                    </div>
                  </div>

                  {/* Submit Button */}
                  <button
                    type="submit"
                    disabled={!!activeTask || !prompt.trim()}
                    className="w-full flex items-center justify-center space-x-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 py-3 text-sm font-bold text-white shadow-md transition disabled:opacity-50 disabled:hover:bg-indigo-600"
                  >
                    <Sparkles className="h-4 w-4" />
                    <span>Gerar Modelo 3D</span>
                  </button>
                </form>
              )}

              {/* Tab 2: Image-to-3D */}
              {activeTab === 'image' && (
                <form onSubmit={handleGenerateImageTo3D} className="flex-1 flex flex-col space-y-4">
                  <div className="flex-1 space-y-4">
                    <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">
                      Faça upload de uma imagem com fundo neutro
                    </label>

                    {/* Drag and Drop Zone */}
                    <div
                      onDragEnter={handleDrag}
                      onDragOver={handleDrag}
                      onDragLeave={handleDrag}
                      onDrop={handleDrop}
                      onClick={() => fileInputRef.current?.click()}
                      className={`relative flex flex-col items-center justify-center border-2 border-dashed rounded-2xl p-6 text-center cursor-pointer min-h-[160px] transition ${
                        isDragActive 
                          ? 'border-indigo-400 bg-indigo-500/5' 
                          : 'border-slate-800 bg-slate-950 hover:bg-slate-950/60 hover:border-slate-700'
                      }`}
                    >
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        onChange={handleFileChange}
                        disabled={!!activeTask}
                        className="hidden"
                      />

                      {imagePreview ? (
                        <div className="relative group">
                          <img
                            src={imagePreview}
                            alt="Upload preview"
                            className="max-h-28 rounded-lg shadow-md border border-slate-800 object-contain mx-auto"
                          />
                          <div className="absolute inset-0 bg-slate-950/40 rounded-lg opacity-0 group-hover:opacity-100 flex items-center justify-center transition">
                            <span className="text-[10px] text-white bg-slate-900/90 px-2 py-1 rounded-md border border-slate-800">Trocar</span>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-900 text-slate-400 mb-3 border border-slate-800">
                            <Upload className="h-5 w-5" />
                          </div>
                          <p className="text-xs text-slate-300 font-semibold">Arraste a imagem ou clique para selecionar</p>
                          <p className="mt-1 text-[10px] text-slate-500">Formato PNG, JPG ou WebP (Máx 15MB)</p>
                        </>
                      )}
                    </div>

                    {/* Pro Tip */}
                    <div className="flex items-start space-x-2 rounded-xl bg-slate-950/50 border border-slate-800/60 p-3">
                      <Info className="h-4 w-4 text-indigo-400 shrink-0 mt-0.5" />
                      <p className="text-[10px] text-slate-400 leading-normal">
                        <strong>Dica de Profissional:</strong> Modelos obtêm melhores resultados se a imagem possuir fundo transparente, boa iluminação e representar um único objeto inteiro centralizado.
                      </p>
                    </div>

                    {/* Model Version Setting */}
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">Estilo / Versão</label>
                        <select
                          value={modelStyle}
                          onChange={(e) => setModelStyle(e.target.value)}
                          disabled={!!activeTask}
                          className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-slate-300 focus:border-indigo-500 outline-none"
                        >
                          <option value="Gen-2">Rodin Gen-2 (Estável)</option>
                          <option value="Gen-1.5">Rodin Gen-1.5 (Rápido)</option>
                          <option value="Gen-1">Rodin Gen-1 (Clássico)</option>
                        </select>
                      </div>
                    </div>
                  </div>

                  {/* Submit Button */}
                  <button
                    type="submit"
                    disabled={!!activeTask || !selectedFile}
                    className="w-full flex items-center justify-center space-x-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 py-3 text-sm font-bold text-white shadow-md transition disabled:opacity-50 disabled:hover:bg-indigo-600"
                  >
                    <Upload className="h-4 w-4" />
                    <span>Iniciar Geração IA</span>
                  </button>
                </form>
              )}

            </div>

            {/* Live Progress Widget (Renders when there is an active generation) */}
            <AnimatePresence>
              {activeTask && (
                <motion.div
                  initial={{ opacity: 0, y: 15 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -15 }}
                  id="active-task-panel"
                  className="rounded-2xl border border-slate-800 bg-slate-950 p-5 shadow-lg shadow-indigo-950/10"
                >
                  <div className="flex items-start justify-between">
                    <div className="flex items-center space-x-2.5">
                      <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-500/10 text-indigo-400">
                        <Rotate3d className="h-4 w-4 animate-spin-slow" />
                      </div>
                      <div>
                        <h4 className="text-xs font-bold text-slate-200 line-clamp-1">{activeTask.name}</h4>
                        <span className="font-mono text-[9px] text-slate-500 uppercase tracking-wider">{activeTask.type.replace(/_/g, ' ')}</span>
                      </div>
                    </div>
                    <span className="font-mono text-xs font-bold text-indigo-400">{activeTask.progress}%</span>
                  </div>

                  {/* Progress Line */}
                  <div className="mt-3.5 h-1.5 w-full bg-slate-900 rounded-full overflow-hidden">
                    <div 
                      className="h-full bg-gradient-to-r from-indigo-500 to-violet-500 transition-all duration-300 rounded-full" 
                      style={{ width: `${activeTask.progress}%` }}
                    />
                  </div>

                  {/* Cool dynamic status description */}
                  <p className="mt-2 text-[10px] text-slate-400 font-mono flex items-center space-x-1">
                    <span className="inline-block h-1.5 w-1.5 bg-indigo-400 rounded-full animate-ping"></span>
                    <span>
                      {activeTask.status === 'queued' && 'Na fila de espera do Hyper3D...'}
                      {activeTask.status === 'running' && activeTask.progress < 30 && 'Enviando dados e iniciando pré-processamento...'}
                      {activeTask.status === 'running' && activeTask.progress >= 30 && activeTask.progress < 70 && 'Gerando geometria, nuvem de pontos e vértices...'}
                      {activeTask.status === 'running' && activeTask.progress >= 70 && 'Renderizando malha final e assando texturas PBR...'}
                      {activeTask.status === 'failed' && `Falhou: ${activeTask.error || 'Erro desconhecido.'}`}
                    </span>
                  </p>

                  {/* If task failed, allow clearing it */}
                  {activeTask.status === 'failed' && (
                    <button
                      onClick={() => setActiveTask(null)}
                      className="mt-3.5 w-full rounded-lg bg-slate-900 border border-slate-800 py-1.5 text-[10px] font-semibold text-slate-300 hover:text-white hover:bg-slate-800/50 transition"
                    >
                      Dispensar Alerta de Erro
                    </button>
                  )}
                </motion.div>
              )}
            </AnimatePresence>

          </div>

          {/* Right Panel: 3D model viewport + details (7 cols on lg) */}
          <div className="lg:col-span-7 flex flex-col space-y-6">
            
            {/* Interactive Viewport */}
            <div className="flex-1 min-h-[460px] lg:min-h-0 flex flex-col">
              <ThreeDViewer 
                modelUrl={selectedModel.url} 
                name={selectedModel.name}
                thumbnailUrl={selectedModel.thumbnail}
              />
            </div>

            {/* Model Info Banner */}
            <div className="rounded-2xl border border-slate-900 bg-slate-900/20 px-5 py-4 flex items-center justify-between">
              <div>
                <span className="block text-[10px] font-mono text-indigo-400 uppercase tracking-widest font-bold">Arquivo 3D Selecionado</span>
                <span className="block text-xs text-slate-300 font-medium mt-0.5 line-clamp-1">{selectedModel.name}</span>
              </div>
              <div className="flex items-center space-x-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                <span className="font-mono text-[10px] text-slate-400 uppercase font-medium">Render Ativo</span>
              </div>
            </div>

          </div>

        </div>

        {/* Bottom Section: History and Inspirational Showcase examples */}
        <section className="mt-10 border-t border-slate-900/80 pt-8">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-8">
            
            {/* 1. Generation History list (6 cols on md) */}
            <div className="md:col-span-6 space-y-4">
              <div className="flex items-center space-x-2 text-slate-200">
                <History className="h-4.5 w-4.5 text-indigo-400" />
                <h3 className="font-display font-semibold text-sm">Seu Histórico de Criações</h3>
              </div>

              {history.length === 0 ? (
                <div className="rounded-2xl border border-slate-900 bg-slate-950/40 p-8 text-center">
                  <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-slate-500 border border-slate-800">
                    <History className="h-5 w-5" />
                  </div>
                  <p className="mt-3 text-xs text-slate-400 font-medium">Nenhum modelo gerado ainda</p>
                  <p className="mt-1 text-[10px] text-slate-500">Seus modelos salvos localmente aparecerão aqui</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[300px] overflow-y-auto pr-1">
                  {history.map((item) => (
                    <div
                      key={item.id}
                      onClick={() => item.status === 'success' && item.modelUrl && handleSelectModel(item.modelUrl, item.name, item.thumbnailUrl)}
                      className={`flex items-center space-x-3 rounded-xl border p-2.5 cursor-pointer text-left transition group ${
                        selectedModel.name === item.name 
                          ? 'border-indigo-500/50 bg-indigo-500/5' 
                          : 'border-slate-900 bg-slate-900/20 hover:bg-slate-900/40 hover:border-slate-800'
                      }`}
                    >
                      {/* Image Thumbnail Preview */}
                      <div className="relative h-11 w-11 shrink-0 rounded-lg bg-slate-950 border border-slate-800 overflow-hidden flex items-center justify-center">
                        {item.status === 'success' && item.thumbnailUrl ? (
                          <img src={item.thumbnailUrl} alt={item.name} className="h-full w-full object-cover" />
                        ) : item.imageSrc ? (
                          <img src={item.imageSrc} alt={item.name} className="h-full w-full object-cover opacity-60" />
                        ) : (
                          <Rotate3d className={`h-5 w-5 ${item.status === 'running' || item.status === 'queued' ? 'text-indigo-400 animate-spin-slow' : 'text-slate-600'}`} />
                        )}

                        {/* Status overlays */}
                        {item.status === 'failed' && (
                          <div className="absolute inset-0 bg-rose-950/60 flex items-center justify-center text-rose-400">
                            <XCircle className="h-4 w-4" />
                          </div>
                        )}
                      </div>

                      <div className="flex-1 min-w-0">
                        <h4 className="text-xs font-semibold text-slate-200 truncate group-hover:text-indigo-300 transition">{item.name}</h4>
                        <span className="block font-mono text-[9px] text-slate-500 truncate mt-0.5">
                          {item.status === 'success' ? 'Sucesso • GLB' : item.status === 'failed' ? 'Falhou' : 'Processando...'}
                        </span>
                      </div>

                      {/* Delete item button */}
                      <button
                        onClick={(e) => handleDeleteHistoryItem(item.id, e)}
                        title="Remover do histórico"
                        className="opacity-0 group-hover:opacity-100 p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-slate-800/40 transition shrink-0"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* 2. Inspirational Showcase examples (6 cols on md) */}
            <div className="md:col-span-6 space-y-4">
              <div className="flex items-center space-x-2 text-slate-200">
                <Sparkles className="h-4.5 w-4.5 text-indigo-400" />
                <h3 className="font-display font-semibold text-sm">Modelos Demonstrativos (Demos)</h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {PREDEFINED_EXAMPLES.map((example) => (
                  <div
                    key={example.id}
                    onClick={() => handleSelectModel(example.modelUrl, example.name, example.thumbnailUrl)}
                    className={`flex flex-col rounded-xl border text-left overflow-hidden cursor-pointer transition ${
                      selectedModel.name === example.name 
                        ? 'border-indigo-500 bg-indigo-500/5' 
                        : 'border-slate-900 bg-slate-900/20 hover:bg-slate-900/40 hover:border-slate-800'
                    }`}
                  >
                    <div className="relative h-24 bg-slate-950 overflow-hidden">
                      <img src={example.thumbnailUrl} alt={example.name} className="h-full w-full object-cover opacity-80" />
                      <div className="absolute top-2 right-2 rounded bg-slate-950/80 border border-slate-800 px-1.5 py-0.5 font-mono text-[8px] text-indigo-400">
                        DEMO
                      </div>
                    </div>
                    <div className="p-3">
                      <h4 className="text-xs font-semibold text-slate-200">{example.name}</h4>
                      <p className="mt-1 text-[9px] text-slate-500 line-clamp-2 leading-relaxed italic">
                        "{example.prompt}"
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

          </div>
        </section>

      </main>

      {/* Plans Pricing Section & Purchases */}
      <PlansSection user={user} userProfile={userProfile} onOpenAuth={() => setIsAuthModalOpen(true)} />

      {/* Footer credits */}
      <footer className="mt-16 border-t border-slate-950 bg-slate-950 py-8 text-center">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row items-center justify-between text-xs text-slate-500 font-mono">
          <p>© 2026 JH3DLAB. Todos os direitos reservados.</p>
          <p className="mt-2 md:mt-0 flex items-center space-x-1">
            <span>Powered by</span>
            <span className="text-indigo-400 font-bold">Hi3D (Hyper3D) Engine</span>
          </p>
        </div>
      </footer>

      {/* Interactive Modals */}
      <AuthModal isOpen={isAuthModalOpen} onClose={() => setIsAuthModalOpen(false)} />
      <AdminPanel isOpen={isAdminOpen} onClose={() => setIsAdminOpen(false)} adminEmail="josehebertot3@gmail.com" />

    </div>
  );
}
