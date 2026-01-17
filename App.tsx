
import React, { useState, useCallback, useRef, useEffect } from 'react';
import { Item, PlacedItem } from './types';
import { BASE_ITEMS, ALL_ITEMS, RECIPES, findItem } from './constants';

const ITEM_SIZE = 80;

interface ConfettiPiece {
  id: number;
  x: number;
  y: number;
  tx: number;
  ty: number;
  rotation: number;
  color: string;
}

const App: React.FC = () => {
  const [placedItems, setPlacedItems] = useState<PlacedItem[]>([]);
  // Initially discovered set only includes unlocked base items
  const [discoveredIds, setDiscoveredIds] = useState<Set<string>>(
    new Set(BASE_ITEMS.filter(i => (i.unlockThreshold || 0) === 0).map(i => i.id))
  );
  const [showRecipeBook, setShowRecipeBook] = useState(false);
  const [activeInstance, setActiveInstance] = useState<string | null>(null);
  const [targetInstance, setTargetInstance] = useState<string | null>(null);
  const [particles, setParticles] = useState<{ id: number; x: number; y: number; color: string }[]>([]);
  const [confetti, setConfetti] = useState<ConfettiPiece[]>([]);
  const [announcement, setAnnouncement] = useState<string | null>(null);

  const canvasRef = useRef<HTMLDivElement>(null);
  const audioContextRef = useRef<AudioContext | null>(null);

  // Play a procedural sound effect
  const playMergeSound = useCallback((isNew: boolean) => {
    if (!audioContextRef.current) {
      audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
    }
    const ctx = audioContextRef.current;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = isNew ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(isNew ? 440 : 220, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(isNew ? 880 : 110, ctx.currentTime + 0.2);

    gain.gain.setValueAtTime(0.3, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.3);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start();
    osc.stop(ctx.currentTime + 0.3);
  }, []);

  const generateId = () => Math.random().toString(36).substr(2, 9);

  // Calculate recipes found (excluding base ingredients)
  const discoveredRecipesCount = Array.from(discoveredIds).filter(id => {
    const item = findItem(id);
    return item && item.tier > 0;
  }).length;

  // Check for new unlocks based on recipe count
  useEffect(() => {
    const newlyUnlocked = BASE_ITEMS.filter(item => {
      const threshold = item.unlockThreshold || 0;
      return !discoveredIds.has(item.id) && discoveredRecipesCount >= threshold;
    });

    if (newlyUnlocked.length > 0) {
      setDiscoveredIds(prev => {
        const next = new Set(prev);
        newlyUnlocked.forEach(i => next.add(i.id));
        return next;
      });
      setAnnouncement(`New Ingredients Unlocked: ${newlyUnlocked.map(i => i.name).join(', ')}!`);
      setTimeout(() => setAnnouncement(null), 4000);
      playMergeSound(true);
    }
  }, [discoveredRecipesCount, discoveredIds, playMergeSound]);

  const triggerConfetti = useCallback((x: number, y: number) => {
    const colors = ['#fbbf24', '#f87171', '#60a5fa', '#34d399', '#a78bfa', '#f472b6'];
    const count = 40;
    const pieces: ConfettiPiece[] = [];
    const now = Date.now();

    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const velocity = 50 + Math.random() * 200;
      pieces.push({
        id: now + i,
        x,
        y,
        tx: Math.cos(angle) * velocity,
        ty: Math.sin(angle) * velocity + 150, // Slight gravity effect in displacement
        rotation: Math.random() * 720 - 360,
        color: colors[Math.floor(Math.random() * colors.length)]
      });
    }

    setConfetti(prev => [...prev, ...pieces]);
    setTimeout(() => {
      setConfetti(prev => prev.filter(p => !pieces.find(piece => piece.id === p.id)));
    }, 2500);
  }, []);

  const burstEffect = useCallback((x: number, y: number, color: string = 'bg-green-400') => {
    const id = Date.now();
    setParticles(prev => [...prev, { id, x, y, color }]);
    setTimeout(() => {
      setParticles(prev => prev.filter(p => p.id !== id));
    }, 600);
  }, []);

  const spawnItem = useCallback((item: Item, x: number, y: number) => {
    const newItem: PlacedItem = {
      ...item,
      instanceId: generateId(),
      x: x - ITEM_SIZE / 2,
      y: y - ITEM_SIZE / 2,
    };
    setPlacedItems(prev => [...prev, newItem]);
    
    if (!discoveredIds.has(item.id)) {
      setDiscoveredIds(prev => new Set([...Array.from(prev), item.id]));
      playMergeSound(true);
      triggerConfetti(x, y); // Celebration for first time discovery
    } else {
      playMergeSound(false);
    }
  }, [discoveredIds, playMergeSound, triggerConfetti]);

  const checkCombination = (id1: string, id2: string): string | null => {
    const combo1 = `${id1}+${id2}`;
    const combo2 = `${id2}+${id1}`;
    return RECIPES[combo1] || RECIPES[combo2] || null;
  };

  const onDropOnCanvas = (e: React.DragEvent) => {
    e.preventDefault();
    const itemId = e.dataTransfer.getData('itemId');
    const draggedItem = findItem(itemId);
    if (draggedItem && canvasRef.current) {
      const rect = canvasRef.current.getBoundingClientRect();
      const dropX = e.clientX - rect.left;
      const dropY = e.clientY - rect.top;

      // Find if we dropped on an existing item
      let collidedItem: PlacedItem | null = null;
      for (const item of placedItems) {
        const dist = Math.sqrt(
          Math.pow(dropX - (item.x + ITEM_SIZE / 2), 2) + 
          Math.pow(dropY - (item.y + ITEM_SIZE / 2), 2)
        );
        if (dist < 50) {
          collidedItem = item;
          break;
        }
      }

      if (collidedItem) {
        const resultId = checkCombination(draggedItem.id, collidedItem.id);
        if (resultId) {
          const resultItem = findItem(resultId);
          if (resultItem) {
            const centerX = collidedItem.x + ITEM_SIZE / 2;
            const centerY = collidedItem.y + ITEM_SIZE / 2;
            
            // Remove target item and spawn new one
            setPlacedItems(prev => prev.filter(i => i.instanceId !== collidedItem!.instanceId));
            spawnItem(resultItem, centerX, centerY);
            burstEffect(centerX, centerY, discoveredIds.has(resultItem.id) ? 'bg-green-300' : 'bg-yellow-400');
            return;
          }
        }
      }

      // Default behavior if no combination
      spawnItem(draggedItem, dropX, dropY);
    }
  };

  const handlePointerDown = (instanceId: string, e: React.PointerEvent) => {
    setActiveInstance(instanceId);
    setPlacedItems(prev => prev.map(item => 
      item.instanceId === instanceId ? { ...item, isDragging: true } : item
    ));
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!activeInstance || !canvasRef.current) return;

    const rect = canvasRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left - ITEM_SIZE / 2;
    const y = e.clientY - rect.top - ITEM_SIZE / 2;

    setPlacedItems(prev => {
      const nextItems = prev.map(item => 
        item.instanceId === activeInstance ? { ...item, x, y } : item
      );

      const draggingItem = nextItems.find(i => i.instanceId === activeInstance);
      if (draggingItem) {
        let foundTarget: string | null = null;
        for (const item of nextItems) {
          if (item.instanceId === activeInstance) continue;
          const dist = Math.sqrt(Math.pow(draggingItem.x - item.x, 2) + Math.pow(draggingItem.y - item.y, 2));
          if (dist < 60) {
            foundTarget = item.instanceId;
            break;
          }
        }
        setTargetInstance(foundTarget);
      }
      return nextItems;
    });
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (!activeInstance) return;

    const draggingItem = placedItems.find(i => i.instanceId === activeInstance);
    const otherItem = placedItems.find(i => i.instanceId === targetInstance);

    if (draggingItem && otherItem) {
      const dist = Math.sqrt(Math.pow(draggingItem.x - otherItem.x, 2) + Math.pow(draggingItem.y - otherItem.y, 2));
      if (dist < 60) {
        const resultId = checkCombination(draggingItem.id, otherItem.id);
        if (resultId) {
          const resultItem = findItem(resultId);
          if (resultItem) {
            const centerX = (draggingItem.x + otherItem.x) / 2 + ITEM_SIZE / 2;
            const centerY = (draggingItem.y + otherItem.y) / 2 + ITEM_SIZE / 2;
            
            setPlacedItems(prev => prev.filter(i => 
              i.instanceId !== draggingItem.instanceId && 
              i.instanceId !== otherItem.instanceId
            ));
            
            spawnItem(resultItem, centerX, centerY);
            burstEffect(centerX, centerY, discoveredIds.has(resultItem.id) ? 'bg-green-300' : 'bg-yellow-400');
          }
        }
      }
    }

    setPlacedItems(prev => prev.map(item => ({ ...item, isDragging: false })));
    setActiveInstance(null);
    setTargetInstance(null);
  };

  const clearCanvas = () => setPlacedItems([]);

  return (
    <div className="flex h-screen w-screen overflow-hidden text-gray-800 bg-[#f8f9fa]">
      {/* Announcement Overlay */}
      {announcement && (
        <div className="fixed top-12 left-1/2 -translate-x-1/2 z-[100] animate-bounce pointer-events-none">
          <div className="bg-white px-6 py-3 rounded-full shadow-2xl border-2 border-yellow-400 flex items-center gap-3">
            <span className="text-2xl">✨</span>
            <span className="font-bold text-gray-800">{announcement}</span>
          </div>
        </div>
      )}

      {/* Left Sidebar */}
      <div className="w-72 bg-white border-r border-gray-100 flex flex-col z-20 shadow-xl">
        <div className="p-6 border-b border-gray-100">
          <h1 className="text-xl font-bold tracking-tight mb-1">Recipe Alchemy</h1>
          <div className="flex justify-between items-center mt-2">
            <p className="text-[10px] text-gray-400 uppercase tracking-widest font-bold">
              Found: {discoveredIds.size} / {ALL_ITEMS.length}
            </p>
            <p className="text-[10px] text-yellow-600 uppercase tracking-widest font-black">
              Recipes: {discoveredRecipesCount}
            </p>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-4 grid grid-cols-2 gap-3 bg-gray-50/30 content-start">
          {ALL_ITEMS.filter(item => discoveredIds.has(item.id))
            .sort((a, b) => (a.tier === b.tier ? a.name.localeCompare(b.name) : a.tier - b.tier))
            .map(item => (
              <div
                key={item.id}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData('itemId', item.id);
                }}
                className="flex flex-col items-center p-3 bg-white rounded-xl border border-gray-100 shadow-sm hover:shadow-md transition-all cursor-grab active:cursor-grabbing group active:scale-95"
              >
                <span className="text-3xl mb-1 group-hover:scale-110 transition-transform">{item.emoji}</span>
                <span className="text-[10px] text-center font-bold text-gray-500 truncate w-full uppercase tracking-tighter">
                  {item.name}
                </span>
              </div>
            ))}
        </div>
        <div className="p-4 bg-white border-t border-gray-100 flex gap-2">
          <button 
            onClick={clearCanvas}
            className="flex-1 py-3 px-3 bg-gray-50 text-gray-500 rounded-xl text-xs font-black uppercase tracking-widest hover:bg-gray-100 transition-colors"
          >
            Clear Canvas
          </button>
        </div>
      </div>

      {/* Main Canvas Area */}
      <div 
        ref={canvasRef}
        onDragOver={(e) => e.preventDefault()}
        onDrop={onDropOnCanvas}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        className="flex-1 relative canvas-grid overflow-hidden bg-white"
      >
        {placedItems.map((item) => (
          <div
            key={item.instanceId}
            onPointerDown={(e) => handlePointerDown(item.instanceId, e)}
            className={`absolute flex flex-col items-center justify-center p-2 rounded-2xl transition-all duration-75 cursor-move touch-none select-none
              ${item.isDragging ? 'scale-125 z-50 shadow-2xl rotate-2' : 'z-10 shadow-sm hover:scale-105'}
              ${targetInstance === item.instanceId ? 'bg-green-50 outline outline-4 outline-green-400 animate-pulse' : ''}
              ${activeInstance === item.instanceId && targetInstance ? 'outline outline-4 outline-green-400' : ''}
            `}
            style={{
              left: item.x,
              top: item.y,
              width: ITEM_SIZE,
              height: ITEM_SIZE,
            }}
          >
            <span className="text-4xl pointer-events-none drop-shadow-md">{item.emoji}</span>
            <span className="text-[9px] mt-1 text-gray-400 font-black uppercase pointer-events-none opacity-80 tracking-tighter">
              {item.name}
            </span>
          </div>
        ))}

        {/* Particles */}
        {particles.map(p => (
           <div 
            key={p.id} 
            className="item-particle flex items-center justify-center pointer-events-none"
            style={{ left: p.x - 40, top: p.y - 40, width: 80, height: 80 }}
           >
              <div className={`w-12 h-12 rounded-full ${p.color} opacity-40 blur-xl`}></div>
              <div className="absolute w-4 h-4 rounded-full bg-white opacity-90"></div>
              <div className="absolute w-12 h-12 border-2 border-white rounded-full scale-150 opacity-20"></div>
           </div>
        ))}

        {/* Confetti Pieces */}
        {confetti.map(c => (
          <div
            key={c.id}
            className="confetti-piece"
            style={{
              left: c.x,
              top: c.y,
              backgroundColor: c.color,
              '--tw-translate-x': `${c.tx}px`,
              '--tw-translate-y': `${c.ty}px`,
              '--tw-rotate': `${c.rotation}deg`,
            } as React.CSSProperties}
          />
        ))}

        {/* Floating Controls */}
        <div className="fixed bottom-8 right-8 flex flex-col gap-4 items-end z-30">
          <div className="bg-white/80 backdrop-blur-md px-4 py-2 rounded-2xl border border-gray-100 shadow-lg text-[10px] font-black uppercase tracking-[0.1em] text-gray-400">
            Next unlock at: {
              BASE_ITEMS.find(i => !discoveredIds.has(i.id))?.unlockThreshold ?? 'All items found'
            } recipes
          </div>
          <button
            onClick={() => setShowRecipeBook(true)}
            className="w-16 h-16 bg-white rounded-3xl shadow-2xl flex items-center justify-center text-3xl hover:scale-110 active:scale-90 transition-all border border-gray-50 group"
          >
            <span className="group-hover:rotate-12 transition-transform">📖</span>
          </button>
        </div>
      </div>

      {/* Encyclopedia Panel */}
      <div 
        className={`fixed top-0 right-0 h-full w-[400px] bg-white shadow-[-40px_0_60px_rgba(0,0,0,0.1)] z-40 transform transition-transform duration-700 ease-[cubic-bezier(0.23,1,0.32,1)] border-l border-gray-100 flex flex-col
          ${showRecipeBook ? 'translate-x-0' : 'translate-x-full'}
        `}
      >
        <div className="p-8 border-b border-gray-100 flex justify-between items-center bg-white sticky top-0 z-10">
          <div>
            <h2 className="text-2xl font-black uppercase tracking-tighter">Encyclopedia</h2>
            <p className="text-xs text-gray-400 font-bold tracking-widest uppercase mt-1">Discovered Creations</p>
          </div>
          <button 
            onClick={() => setShowRecipeBook(false)}
            className="w-10 h-10 flex items-center justify-center hover:bg-gray-100 rounded-2xl transition-colors font-bold text-gray-300"
          >
            ✕
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-8 space-y-12 bg-gray-50/20">
           {[0, 1, 2, 3, 4, 5].map(tier => {
             const tierItems = ALL_ITEMS.filter(i => i.tier === tier);
             if (tierItems.length === 0) return null;
             return (
               <div key={tier} className="space-y-6">
                 <div className="flex items-center gap-4">
                    <h3 className="text-[10px] font-black text-gray-300 uppercase tracking-[0.3em] whitespace-nowrap">
                      {tier === 0 ? 'Basic Components' : `Tier ${tier} Discoveries`}
                    </h3>
                    <div className="h-px w-full bg-gray-100"></div>
                 </div>
                 <div className="grid grid-cols-1 gap-4">
                   {tierItems.map(item => {
                     const isFound = discoveredIds.has(item.id);
                     return (
                       <div key={item.id} className={`group flex items-center gap-5 p-4 rounded-2xl border transition-all duration-300 ${isFound ? 'bg-white border-gray-100 shadow-sm hover:shadow-md' : 'bg-gray-100/50 border-transparent opacity-30 grayscale'}`}>
                         <div className={`w-14 h-14 rounded-xl flex items-center justify-center text-3xl transition-transform group-hover:scale-110 ${isFound ? 'bg-gray-50' : 'bg-gray-200'}`}>
                           {isFound ? item.emoji : '❓'}
                         </div>
                         <div className="flex flex-col">
                           <span className={`text-sm font-black uppercase tracking-tight ${isFound ? 'text-gray-900' : 'text-gray-400'}`}>
                             {isFound ? item.name : 'Unknown Item'}
                           </span>
                           {isFound && tier > 0 && (
                             <span className="text-[9px] text-green-500 font-bold uppercase tracking-widest mt-0.5">Recipe Logged</span>
                           )}
                           {!isFound && tier === 0 && (
                             <span className="text-[9px] text-gray-400 font-bold uppercase tracking-widest mt-0.5">
                               Requires {BASE_ITEMS.find(i => i.id === item.id)?.unlockThreshold} Recipes
                             </span>
                           )}
                         </div>
                       </div>
                     );
                   })}
                 </div>
               </div>
             );
           })}
        </div>
      </div>
    </div>
  );
};

export default App;
