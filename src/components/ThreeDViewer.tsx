import React, { useState, useEffect, useRef } from 'react';
import { Rotate3d, Download, Compass, Sun, Eye, ZoomIn, ZoomOut, Maximize, ChevronDown, Loader2 } from 'lucide-react';
import { extractMeshFromGLB, generateBinarySTL, generateOBJ, generate3MF } from '../utils/converter';

interface ThreeDViewerProps {
  modelUrl: string;
  name: string;
  thumbnailUrl?: string;
}

export default function ThreeDViewer({ modelUrl, name, thumbnailUrl }: ThreeDViewerProps) {
  const [autoRotate, setAutoRotate] = useState(true);
  const [exposure, setExposure] = useState<number>(1.0);
  const [bgColor, setBgColor] = useState<'slate' | 'cyber' | 'black'>('slate');
  const [viewerLoaded, setViewerLoaded] = useState(false);
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [isConverting, setIsConverting] = useState<'stl' | 'obj' | '3mf' | 'glb' | null>(null);
  const [conversionError, setConversionError] = useState<string | null>(null);
  const viewerRef = useRef<any>(null);

  // Dynamically load the @google/model-viewer library on client-side
  useEffect(() => {
    import('@google/model-viewer').then(() => {
      console.log('Model Viewer library loaded successfully');
    }).catch(err => {
      console.error('Failed to load @google/model-viewer', err);
    });
  }, []);

  // Update status when model loads
  useEffect(() => {
    setViewerLoaded(false);
    const viewer = viewerRef.current;
    if (!viewer) return;

    const handleLoad = () => {
      setViewerLoaded(true);
    };

    viewer.addEventListener('load', handleLoad);
    return () => {
      viewer.removeEventListener('load', handleLoad);
    };
  }, [modelUrl]);

  const handleZoomIn = () => {
    const viewer = viewerRef.current;
    if (viewer) {
      const fieldOfView = viewer.getFieldOfView();
      // Decrease field of view to zoom in
      viewer.zoom(1.5);
    }
  };

  const handleZoomOut = () => {
    const viewer = viewerRef.current;
    if (viewer) {
      viewer.zoom(0.7);
    }
  };

  const handleResetCamera = () => {
    const viewer = viewerRef.current;
    if (viewer) {
      viewer.cameraOrbit = '0deg 75deg auto';
      viewer.cameraTarget = 'auto auto auto';
      viewer.fieldOfView = 'auto';
    }
  };

  const downloadModel = async (format: 'glb' | 'stl' | '3mf' | 'obj') => {
    setIsConverting(format);
    setConversionError(null);
    try {
      const fileName = `${name.toLowerCase().replace(/\s+/g, '_')}.${format}`;

      if (format === 'glb') {
        const link = document.createElement('a');
        link.href = modelUrl;
        link.download = fileName;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      } else {
        const mesh = await extractMeshFromGLB(modelUrl);
        let blob: Blob;

        if (format === 'stl') {
          blob = generateBinarySTL(mesh);
        } else if (format === '3mf') {
          blob = generate3MF(mesh, name);
        } else { // obj
          blob = generateOBJ(mesh);
        }

        const blobUrl = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = blobUrl;
        link.download = fileName;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(blobUrl);
      }
    } catch (err: any) {
      console.error(`Error converting and downloading as ${format.toUpperCase()}:`, err);
      setConversionError(`Erro ao converter para ${format.toUpperCase()}.`);
    } finally {
      setIsConverting(null);
      setIsDropdownOpen(false);
    }
  };

  const bgClasses = {
    slate: 'bg-slate-950 border-slate-800',
    cyber: 'bg-slate-900 border-cyan-950/40 shadow-[0_0_20px_rgba(6,182,212,0.05)]',
    black: 'bg-black border-zinc-900'
  };

  return (
    <div id="3d-viewer-container" className="flex flex-col h-full rounded-2xl overflow-hidden border border-slate-800/80 bg-slate-900/40 backdrop-blur-sm">
      {/* Header controls */}
      <div id="viewer-header" className="flex items-center justify-between px-5 py-4 border-b border-slate-800/60 bg-slate-950/40">
        <div className="flex items-center space-x-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-500/10 text-indigo-400">
            <Rotate3d className="h-4 w-4 animate-spin-slow" />
          </div>
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-100 line-clamp-1">{name}</h3>
            <span className="font-mono text-[10px] text-slate-400">visualizador_3d_realtime.obj</span>
          </div>
        </div>

        {/* Action Button: Download Options (GLB, STL, 3MF, OBJ) */}
        <div className="relative inline-block text-left" id="download-dropdown-container">
          <div className="flex items-center space-x-1.5">
            {conversionError && (
              <span className="text-[10px] text-red-400 font-medium mr-1 animate-pulse">
                {conversionError}
              </span>
            )}
            <button
              type="button"
              onClick={() => setIsDropdownOpen(!isDropdownOpen)}
              className="flex items-center space-x-2 rounded-lg bg-indigo-600 pl-3.5 pr-2.5 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-indigo-500 transition-all duration-200 cursor-pointer disabled:opacity-50"
              disabled={isConverting !== null}
            >
              {isConverting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              <span>
                {isConverting ? `Processando ${isConverting.toUpperCase()}...` : 'Opções de Download'}
              </span>
              <ChevronDown className="h-3.5 w-3.5 opacity-80" />
            </button>
          </div>

          {isDropdownOpen && (
            <>
              {/* Overlay backdrop to close dropdown on outer click */}
              <div 
                className="fixed inset-0 z-40 cursor-default" 
                onClick={() => setIsDropdownOpen(false)}
              />
              <div className="absolute right-0 mt-1.5 w-52 origin-top-right rounded-xl border border-slate-800 bg-slate-950 p-1.5 shadow-xl ring-1 ring-black ring-opacity-5 focus:outline-none z-50 animate-in fade-in slide-in-from-top-2 duration-100">
                <div className="py-1" role="none">
                  <span className="block px-3 py-1.5 text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                    Selecione o Formato:
                  </span>
                  <button
                    onClick={() => downloadModel('3mf')}
                    className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs text-slate-300 hover:bg-slate-900 hover:text-white transition-colors cursor-pointer"
                  >
                    <span className="font-semibold">Formato 3MF (.3mf)</span>
                    <span className="rounded bg-indigo-500/10 px-1.5 py-0.5 text-[8px] font-bold text-indigo-400 uppercase tracking-widest">Slicers</span>
                  </button>
                  <button
                    onClick={() => downloadModel('stl')}
                    className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs text-slate-300 hover:bg-slate-900 hover:text-white transition-colors cursor-pointer"
                  >
                    <span className="font-semibold">Formato STL (.stl)</span>
                    <span className="rounded bg-indigo-500/10 px-1.5 py-0.5 text-[8px] font-bold text-indigo-400 uppercase tracking-widest">Impressão 3D</span>
                  </button>
                  <div className="my-1 border-t border-slate-900"></div>
                  <button
                    onClick={() => downloadModel('glb')}
                    className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs text-slate-300 hover:bg-slate-900 hover:text-white transition-colors cursor-pointer"
                  >
                    <span className="font-semibold">Modelo GLB (.glb)</span>
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[8px] font-bold text-slate-400 uppercase tracking-widest">Nativo</span>
                  </button>
                  <button
                    onClick={() => downloadModel('obj')}
                    className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs text-slate-300 hover:bg-slate-900 hover:text-white transition-colors cursor-pointer"
                  >
                    <span className="font-semibold">Wavefront OBJ (.obj)</span>
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[8px] font-bold text-slate-400 uppercase tracking-widest">Universal</span>
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Stage Area */}
      <div id="viewer-stage" className={`relative flex-1 min-h-[380px] md:min-h-0 ${bgClasses[bgColor]} transition-colors duration-300`}>
        {/* Loading overlay */}
        {!viewerLoaded && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-slate-950/80 p-6 text-center">
            <div className="relative flex items-center justify-center">
              <div className="h-12 w-12 rounded-full border-2 border-indigo-500/20 border-t-indigo-400 animate-spin"></div>
              <Compass className="absolute h-5 w-5 text-indigo-400 animate-pulse" />
            </div>
            <p className="mt-4 font-display text-sm text-slate-300">Renderizando Modelo 3D...</p>
            <p className="mt-1 font-mono text-[10px] text-slate-500">carregando vértices e malhas PBR</p>
          </div>
        )}

        {/* 3D Model Viewer Tag */}
        <model-viewer
          ref={viewerRef}
          src={modelUrl}
          alt={name}
          auto-rotate={autoRotate ? true : undefined}
          camera-controls
          shadow-intensity="1.5"
          exposure={exposure}
          poster={thumbnailUrl}
          loading="eager"
          id="tripo-model-viewer"
          style={{ width: '100%', height: '100%' }}
        />

        {/* Interactive Floating Camera Controls */}
        <div className="absolute bottom-4 left-4 z-20 flex items-center space-x-1.5 rounded-xl bg-slate-950/80 border border-slate-800/80 p-1.5 backdrop-blur-md">
          <button
            onClick={handleZoomIn}
            title="Aproximar"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/60 transition"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
          <button
            onClick={handleZoomOut}
            title="Afastar"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/60 transition"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <button
            onClick={handleResetCamera}
            title="Centralizar Câmera"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/60 transition"
          >
            <Maximize className="h-4 w-4" />
          </button>
        </div>

        {/* Interactive Floating Quick Settings */}
        <div className="absolute bottom-4 right-4 z-20 flex flex-col space-y-2">
          {/* Background switcher */}
          <div className="flex items-center space-x-1 rounded-xl bg-slate-950/80 border border-slate-800/80 p-1 backdrop-blur-md">
            <button
              onClick={() => setBgColor('slate')}
              className={`h-6 px-2 text-[10px] rounded-lg transition ${bgColor === 'slate' ? 'bg-slate-800 text-indigo-400 font-semibold' : 'text-slate-400 hover:text-slate-200'}`}
            >
              Slate
            </button>
            <button
              onClick={() => setBgColor('cyber')}
              className={`h-6 px-2 text-[10px] rounded-lg transition ${bgColor === 'cyber' ? 'bg-cyan-950 text-cyan-400 font-semibold border border-cyan-800/30' : 'text-slate-400 hover:text-slate-200'}`}
            >
              Cyber
            </button>
            <button
              onClick={() => setBgColor('black')}
              className={`h-6 px-2 text-[10px] rounded-lg transition ${bgColor === 'black' ? 'bg-zinc-900 text-zinc-100 font-semibold' : 'text-slate-400 hover:text-slate-200'}`}
            >
              Black
            </button>
          </div>
        </div>
      </div>

      {/* Visualizer Footer Metadata */}
      <div id="viewer-footer" className="grid grid-cols-3 gap-2 px-5 py-3 border-t border-slate-800/60 bg-slate-950/50">
        <div className="text-left">
          <span className="block text-[10px] uppercase tracking-wider text-slate-500 font-medium">Turntable</span>
          <button
            onClick={() => setAutoRotate(!autoRotate)}
            className="mt-0.5 flex items-center space-x-1.5 text-xs text-slate-300 hover:text-indigo-400 transition"
          >
            <Rotate3d className={`h-3 w-3 ${autoRotate ? 'text-indigo-400 animate-spin-slow' : 'text-slate-500'}`} />
            <span>{autoRotate ? 'Ativo' : 'Pausado'}</span>
          </button>
        </div>

        <div className="text-center">
          <span className="block text-[10px] uppercase tracking-wider text-slate-500 font-medium">Exposição</span>
          <div className="mt-1 flex items-center justify-center space-x-2">
            <Sun className="h-3 w-3 text-amber-500/70" />
            <input
              type="range"
              min="0.4"
              max="2.0"
              step="0.1"
              value={exposure}
              onChange={(e) => setExposure(parseFloat(e.target.value))}
              className="w-16 h-1 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-indigo-500"
            />
            <span className="font-mono text-[9px] text-slate-400">{exposure.toFixed(1)}x</span>
          </div>
        </div>

        <div className="text-right">
          <span className="block text-[10px] uppercase tracking-wider text-slate-500 font-medium">Render PBR</span>
          <span className="mt-0.5 flex items-center justify-end space-x-1 text-xs text-emerald-400">
            <Eye className="h-3 w-3" />
            <span>GLTF/GLB</span>
          </span>
        </div>
      </div>
    </div>
  );
}
