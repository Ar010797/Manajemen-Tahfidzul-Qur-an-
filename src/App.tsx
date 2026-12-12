import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  LayoutDashboard, 
  BookOpen, 
  FileText, 
  LogOut, 
  Menu, 
  X, 
  ChevronRight,
  GraduationCap,
  ClipboardCheck,
  ShieldCheck,
  Printer,
  Settings
} from 'lucide-react';
import { cn } from './lib/utils';
import { storage, setCurrentUser } from './services/storage';

// Components
import Login from './components/Login';
import Dashboard from './components/Dashboard';
import DailyInput from './components/DailyInput';
import ExamUmmi from './components/ExamUmmi';
import ExamHafalan from './components/ExamHafalan';
import ReportCard from './components/ReportCard';
import MonthlyRecap from './components/MonthlyRecap';
import SettingsHub from './components/SettingsHub';
import SplashScreen from './components/SplashScreen';
import NotificationSystem from './components/NotificationSystem';
import AdminSyncNotifications from './components/AdminSyncNotifications';

import { AdminDashboard } from './components/AdminDashboard';
import { db } from './services/firebase';
import { doc, onSnapshot, getDocs, collection, setDoc, deleteDoc, writeBatch } from 'firebase/firestore';
import LZString from 'lz-string';

export default function App() {
  const [user, setUser] = useState<any>(null);
  const [activeTab, setActiveTab] = useState('dashboard');
  const [isSidebarOpen, setIsSidebarOpen] = useState(window.innerWidth >= 1024);
  const [isLoading, setIsLoading] = useState(true);
  const [showSplash, setShowSplash] = useState(true);
  const [themeColor, setThemeColor] = useState('emerald');

  useEffect(() => {
    const data = storage.getInstitution();
    if (data.theme_color) {
      setThemeColor(data.theme_color);
    }
  }, []);

  useEffect(() => {
    // Show splash for 2.5 seconds
    const timer = setTimeout(() => {
      setShowSplash(false);
    }, 2500);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth < 1024) {
        setIsSidebarOpen(false);
      } else {
        setIsSidebarOpen(true);
      }
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    const savedUser = localStorage.getItem('user');
    const token = localStorage.getItem('token');
    if (savedUser && token) {
      setUser(JSON.parse(savedUser));
    }
    setIsLoading(false);
  }, []);

  const [isPullingData, setIsPullingData] = useState(false);

  useEffect(() => {
    if (!user || user.role !== 'guru') return;
    
    // Only auto-pull on the original teacher's device (admin impersonation acts as 'guru', 
    // but the actual URL or user object might be enough. We allow admin to auto-pull too 
    // while impersonating so they see live changes if someone else edits? Mostly for the teacher's app).
    const usernameId = (user.username || 'guru').trim().replace(/\s+/g, '_').toLowerCase();
    
    const unsubscribe = onSnapshot(doc(db, 'syncs', usernameId), async (docSnap) => {
       if (docSnap.exists()) {
           const data = docSnap.data();
           const serverUpdatedAt = data.updatedAt;
           const userLocalUpdatedAt = localStorage.getItem(`localUpdatedAt_${usernameId}`);
           const hasLocalData = Boolean(localStorage.getItem(`tahfidz_data_${user.username}`));
           const effectiveLocalUpdatedAt = userLocalUpdatedAt || (hasLocalData ? localStorage.getItem('localUpdatedAt') : null);
           
           if (serverUpdatedAt && (!hasLocalData || !effectiveLocalUpdatedAt || serverUpdatedAt > effectiveLocalUpdatedAt)) {
               console.log("Newer data or first/recovered login found. Auto-pulling...");
               setIsPullingData(true);
               try {
                  let rawJsonString = data.data || '';
                  if (data.isChunked) {
                     const chunksSnapshot = await getDocs(collection(db, `syncs/${docSnap.id}/chunks`));
                     let chunksData = chunksSnapshot.docs.map(c => c.data());
                     if (data.numChunks) {
                       chunksData = chunksData.filter(c => c.chunkIndex < data.numChunks);
                     }
                     if (chunksData.length === data.numChunks && data.numChunks > 0) {
                       chunksData.sort((a, b) => a.chunkIndex - b.chunkIndex);
                       rawJsonString = chunksData.map(c => c.chunkData).join('');
                     } else if (chunksData.length > 0 && !data.data) {
                       chunksData.sort((a, b) => a.chunkIndex - b.chunkIndex);
                       rawJsonString = chunksData.map(c => c.chunkData).join('');
                     }
                  }
                  
                  const probablyCompressed = data.isCompressed || (rawJsonString && typeof rawJsonString === 'string' && rawJsonString.startsWith('N4Ig'));

                  if (probablyCompressed && rawJsonString) {
                     const decompressed = LZString.decompressFromBase64(rawJsonString) || 
                                          LZString.decompressFromUTF16(rawJsonString) ||
                                          LZString.decompressFromEncodedURIComponent(rawJsonString) ||
                                          LZString.decompress(rawJsonString);
                     if (decompressed) {
                        rawJsonString = decompressed;
                     }
                  }
                  
                  if (rawJsonString) {
                     if (storage.importData(rawJsonString)) {
                        localStorage.setItem('localUpdatedAt', serverUpdatedAt);
                        localStorage.setItem(`localUpdatedAt_${usernameId}`, serverUpdatedAt);
                        alert(
                          !hasLocalData
                            ? 'Data terakhir Anda berhasil dipulihkan otomatis dari server. Halaman akan menyegarkan data.'
                            : 'Pemberitahuan: Data di perangkat Anda telah diperbarui otomatis dengan perubahan terbaru dari server. Halaman akan menyegarkan data.'
                        );
                        window.location.reload();
                     }
                  }
               } catch (e) {
                 console.error("Auto pull failed", e);
               } finally {
                 setIsPullingData(false);
               }
           }
       }
    });
    
    return () => unsubscribe();
  }, [user]);

  const handleLogout = () => {
    localStorage.removeItem('user');
    localStorage.removeItem('token');
    setUser(null);
    setActiveTab('dashboard');
  };

  const baseMenuItems = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, color: 'indigo' },
    { id: 'daily', label: 'Setoran Harian', icon: ClipboardCheck, color: 'emerald' },
    { id: 'exam-ummi', label: 'Ujian Ummi', icon: BookOpen, color: 'amber' },
    { id: 'exam-hafalan', label: 'Ujian Hafalan', icon: GraduationCap, color: 'blue' },
    { id: 'recap', label: 'Rekap Bulanan', icon: FileText, color: 'purple' },
    { id: 'report', label: 'Rapor Siswa', icon: Printer, color: 'rose' },
    { id: 'settings', label: 'Pengaturan', icon: Settings, color: 'slate' },
  ];

  const menuItems = user?.role === 'admin' 
    ? [...baseMenuItems, { id: 'admin', label: 'Panel Admin', icon: ShieldCheck, color: 'indigo' }]
    : baseMenuItems;

  const getColorClasses = (color: string, isActive: boolean) => {
    if (!isActive) return "text-stone-500 hover:bg-stone-50 hover:text-stone-900";
    
    switch (color) {
      case 'indigo': return "bg-indigo-50 text-indigo-700 shadow-sm shadow-indigo-100";
      case 'emerald': return "bg-emerald-50 text-emerald-700 shadow-sm shadow-emerald-100";
      case 'amber': return "bg-amber-50 text-amber-700 shadow-sm shadow-amber-100";
      case 'blue': return "bg-blue-50 text-blue-700 shadow-sm shadow-blue-100";
      case 'purple': return "bg-purple-50 text-purple-700 shadow-sm shadow-purple-100";
      case 'rose': return "bg-rose-50 text-rose-700 shadow-sm shadow-rose-100";
      default: return "bg-slate-50 text-slate-700 shadow-sm shadow-slate-100";
    }
  };

  const getIconColor = (color: string, isActive: boolean) => {
    if (!isActive) return "text-stone-400";
    
    switch (color) {
      case 'indigo': return "text-indigo-600";
      case 'emerald': return "text-emerald-600";
      case 'amber': return "text-amber-600";
      case 'blue': return "text-blue-600";
      case 'purple': return "text-purple-600";
      case 'rose': return "text-rose-600";
      default: return "text-slate-600";
    }
  };

  const getPillColor = (color: string) => {
    switch (color) {
      case 'indigo': return "bg-indigo-600";
      case 'emerald': return "bg-emerald-600";
      case 'amber': return "bg-amber-600";
      case 'blue': return "bg-blue-600";
      case 'purple': return "bg-purple-600";
      case 'rose': return "bg-rose-600";
      default: return "bg-slate-600";
    }
  };

  const getThemeClasses = () => {
    switch (themeColor) {
      case 'emerald': return { text: 'text-emerald-600', bg: 'bg-emerald-600', from: 'from-emerald-600', to: 'to-teal-700', shadow: 'shadow-emerald-200' };
      case 'blue': return { text: 'text-blue-600', bg: 'bg-blue-600', from: 'from-blue-600', to: 'to-indigo-700', shadow: 'shadow-blue-200' };
      case 'amber': return { text: 'text-amber-600', bg: 'bg-amber-600', from: 'from-amber-600', to: 'to-orange-700', shadow: 'shadow-amber-200' };
      case 'indigo': return { text: 'text-indigo-600', bg: 'bg-indigo-600', from: 'from-indigo-600', to: 'to-blue-700', shadow: 'shadow-indigo-200' };
      case 'purple': return { text: 'text-purple-600', bg: 'bg-purple-600', from: 'from-purple-600', to: 'to-pink-700', shadow: 'shadow-purple-200' };
      case 'rose': return { text: 'text-rose-600', bg: 'bg-rose-600', from: 'from-rose-600', to: 'to-red-700', shadow: 'shadow-rose-200' };
      case 'slate': return { text: 'text-slate-600', bg: 'bg-slate-600', from: 'from-slate-600', to: 'to-stone-700', shadow: 'shadow-slate-200' };
      default: return { text: 'text-emerald-600', bg: 'bg-emerald-600', from: 'from-emerald-600', to: 'to-teal-700', shadow: 'shadow-emerald-200' };
    }
  };

  const theme = getThemeClasses();

  if (isLoading) return null;

  return (
    <>
      <NotificationSystem />
      {user?.role === 'admin' && <AdminSyncNotifications />}
      
      <AnimatePresence>
        {isPullingData && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[9999] bg-stone-900/60 backdrop-blur-md flex flex-col items-center justify-center text-white"
          >
            <div className="w-16 h-16 border-4 border-white border-t-transparent rounded-full animate-spin mb-4"></div>
            <h2 className="text-xl font-bold font-display">Memperbarui Data...</h2>
            <p className="text-white/80 mt-2">Menerima perubahan terbaru dari Admin</p>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence mode="wait">
        {showSplash ? (
          <SplashScreen key="splash" />
        ) : !user ? (
          <motion.div
            key="login"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.5 }}
          >
            <Login onLogin={(u: any) => setUser(u)} />
          </motion.div>
        ) : (
          <motion.div 
            key="main"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.5 }}
            className="flex h-screen bg-[#FDFCFB] text-stone-800 font-sans overflow-hidden relative"
          >
            {/* Mobile Overlay */}
            {isSidebarOpen && (
              <div 
                className="fixed inset-0 bg-black/20 backdrop-blur-sm z-20 lg:hidden"
                onClick={() => setIsSidebarOpen(false)}
              />
            )}

            {/* Sidebar */}
            <motion.aside 
              initial={false}
              animate={{ 
                width: isSidebarOpen ? 280 : 80,
                x: isSidebarOpen ? 0 : (window.innerWidth < 1024 ? -280 : 0)
              }}
              className={cn(
                "bg-white/80 backdrop-blur-xl border-r border-stone-200/50 flex flex-col z-30 shadow-2xl lg:shadow-[20px_0_40px_rgba(0,0,0,0.02)] h-full fixed lg:relative transition-all duration-500",
                !isSidebarOpen && "lg:w-24"
              )}
            >
              <div className="p-8 flex items-center justify-between border-b border-stone-100/50 bg-white/40 sticky top-0 z-10 backdrop-blur-md">
                {(isSidebarOpen || window.innerWidth >= 1024) && (
                  <motion.div 
                    initial={{ opacity: 0 }}
                    animate={{ opacity: isSidebarOpen ? 1 : 0 }}
                    className={cn("flex items-center gap-3", !isSidebarOpen && "hidden")}
                  >
                    <div className={cn("w-12 h-12 bg-gradient-to-tr rounded-2xl flex items-center justify-center shadow-2xl transition-transform duration-500 hover:rotate-6", theme.from, theme.to, theme.shadow)}>
                      <BookOpen className="text-white w-6 h-6" />
                    </div>
                    <div className="flex flex-col">
                      <span className="font-display font-black text-stone-900 leading-none tracking-tight text-lg">Miftahussalam</span>
                      <span className={cn("text-[10px] uppercase tracking-[0.25em] font-black mt-1", theme.text)}>Tahfidz App</span>
                    </div>
                  </motion.div>
                )}
                <button 
                  onClick={() => setIsSidebarOpen(!isSidebarOpen)}
                  className="p-3 hover:bg-stone-50 rounded-2xl transition-all duration-300 text-stone-400 hover:text-stone-900 active:scale-90"
                >
                  {isSidebarOpen ? <X size={20} /> : <Menu size={20} />}
                </button>
              </div>

              <nav className="flex-1 px-4 py-8 space-y-2 overflow-y-auto custom-scrollbar">
                {menuItems.map((item) => (
                  <button
                    key={item.id}
                    onClick={() => {
                      setActiveTab(item.id);
                      if (window.innerWidth < 1024) setIsSidebarOpen(false);
                    }}
                    className={cn(
                      "w-full flex items-center gap-4 p-4 rounded-2xl transition-all duration-300 group relative overflow-hidden",
                      activeTab === item.id 
                        ? "bg-stone-900 text-white shadow-[0_10px_20px_rgba(0,0,0,0.1)] translate-x-1" 
                        : "text-stone-500 hover:bg-stone-50 hover:text-stone-900"
                    )}
                  >
                    <div className={cn(
                      "p-2.5 rounded-xl transition-all duration-500 group-hover:scale-110",
                      activeTab === item.id ? "bg-white/10" : "bg-stone-100 text-stone-400 group-hover:text-stone-900"
                    )}>
                      <item.icon size={20} className={cn(
                        activeTab === item.id ? "text-white" : ""
                      )} />
                    </div>
                    {isSidebarOpen && (
                      <span className={cn(
                        "font-display font-bold text-sm whitespace-nowrap tracking-tight transition-all",
                        activeTab === item.id ? "translate-x-1" : "opacity-80"
                      )}>
                        {item.label}
                      </span>
                    )}
                    {activeTab === item.id && (
                      <motion.div 
                        layoutId="active-indicator"
                        className={cn("absolute right-0 w-1 h-8 rounded-l-full bg-white/20")}
                      />
                    )}
                  </button>
                ))}
              </nav>

              <div className="p-4 border-t border-stone-100 bg-white sticky bottom-0">
                <div className={cn(
                  "flex items-center gap-3 p-3 rounded-2xl bg-stone-50 border border-stone-100",
                  !isSidebarOpen && "justify-center"
                )}>
                  <div className={cn("w-9 h-9 rounded-xl flex items-center justify-center text-white font-black text-sm shadow-md", theme.bg, theme.shadow)}>
                    {user.username[0].toUpperCase()}
                  </div>
                  {isSidebarOpen && (
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-bold text-stone-900 truncate tracking-tight">{user.username}</p>
                      <p className="text-[10px] text-stone-400 font-bold uppercase tracking-widest">{user.role}</p>
                    </div>
                  )}
                  {isSidebarOpen && (
                    <button 
                      onClick={handleLogout}
                      className="p-2 hover:bg-red-50 text-stone-400 hover:text-red-600 rounded-xl transition-all"
                      title="Logout"
                    >
                      <LogOut size={18} />
                    </button>
                  )}
                </div>
              </div>
            </motion.aside>

            {/* Main Content */}
            <main className="flex-1 flex flex-col overflow-hidden relative w-full">
              <header className="h-16 bg-white/80 backdrop-blur-md border-b border-stone-200 flex items-center justify-between px-4 lg:px-8 z-20 sticky top-0">
                <div className="flex items-center gap-3">
                  <button 
                    onClick={() => setIsSidebarOpen(true)}
                    className="lg:hidden p-2 hover:bg-stone-50 rounded-lg transition-colors text-stone-500"
                  >
                    <Menu size={20} />
                  </button>
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-stone-400">
                    <span className="hidden sm:inline">Manager Tahfidz</span>
                    <ChevronRight size={12} className="hidden sm:inline opacity-50" />
                    <span className={cn("font-black", theme.text)}>
                      {activeTab.replace('-', ' ')}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-4">
                  {user?.id === 'admin_impersonate' && (
                    <button 
                      onClick={async () => {
                        const username = localStorage.getItem('current_username') || 'guru';
                        let cloudSaved = false;
                        try {
                           const btn = document.getElementById('btn-kembali-admin');
                           if (btn) btn.innerText = 'Menyimpan...';

                           const myData = storage.exportData();
                           
                           const compressedData = LZString.compressToBase64(myData);
                           const CHUNK_SIZE = 800000;
                           const numChunks = Math.ceil(compressedData.length / CHUNK_SIZE);
                           const usernameId = username.trim().replace(/\s+/g, '_').toLowerCase();

                           // Save chunks safely with batch
                           const batch = writeBatch(db);
                           for (let i = 0; i < numChunks; i++) {
                             const chunkDoc = doc(db, `syncs/${usernameId}/chunks`, `chunk_${i}`);
                             batch.set(chunkDoc, {
                               chunkData: compressedData.substring(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE),
                               chunkIndex: i
                             });
                           }

                           const nowIso = new Date().toISOString();
                           localStorage.setItem('localUpdatedAt', nowIso);
                           localStorage.setItem(`localUpdatedAt_${usernameId}`, nowIso);

                           // Save metadata
                           batch.set(doc(db, 'syncs', usernameId), {
                             username,
                             isCompressed: true,
                             isChunked: true,
                             numChunks,
                             updatedAt: nowIso
                           }, { merge: true });

                           await batch.commit();
                           cloudSaved = true;
                        } catch (e: any) {
                           console.error(e);
                           alert(`Peringatan: Data tersimpan lokal di perangkat ini, namun gagal disinkronkan ke server (${e?.message || 'Koneksi terputus'}).`);
                        }
                        
                        const returnAdminName = localStorage.getItem('admin_return_username') || 'admin';
                        localStorage.removeItem('admin_return_username');

                        // Clean up temporary impersonation cache key only after cloud commit succeeded
                        const impersonatedKey = `tahfidz_data_${username}`;
                        if (cloudSaved) {
                          try {
                            const tempKeys: string[] = JSON.parse(localStorage.getItem('admin_impersonated_temp_keys') || '[]');
                            if (Array.isArray(tempKeys) && tempKeys.includes(impersonatedKey) && impersonatedKey !== `tahfidz_data_${returnAdminName}`) {
                              localStorage.removeItem(impersonatedKey);
                              localStorage.setItem(
                                'admin_impersonated_temp_keys',
                                JSON.stringify(tempKeys.filter((k) => k !== impersonatedKey))
                              );
                            }
                          } catch {
                            // ignore cleanup error
                          }
                        }

                        setCurrentUser(returnAdminName);
                        const restoredAdmin = {
                          id: Date.now().toString(),
                          username: returnAdminName,
                          role: 'admin'
                        };
                        localStorage.setItem('user', JSON.stringify(restoredAdmin));
                        const inst = storage.getInstitution();
                        if (inst?.theme_color) {
                          setThemeColor(inst.theme_color);
                        }
                        setUser(restoredAdmin);
                        setActiveTab('admin');
                      }}
                      id="btn-kembali-admin"
                      className="px-3 py-1 bg-red-100 text-red-700 hover:bg-red-200 rounded-full text-[10px] font-black uppercase tracking-widest border border-red-200 shadow-sm transition-colors cursor-pointer"
                    >
                      Simpan & Kembali ke Admin
                    </button>
                  )}
                  <div className="hidden sm:flex px-3 py-1 bg-amber-50 text-amber-700 rounded-full text-[10px] font-black uppercase tracking-widest border border-amber-100 shadow-sm shadow-amber-50">
                    Local Storage Mode
                  </div>
                </div>
              </header>

              <div className="flex-1 overflow-y-auto p-4 lg:p-8 bg-[#FDFCFB]">
                <AnimatePresence mode="wait">
                  <motion.div
                    key={activeTab}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.2 }}
                    className="max-w-7xl mx-auto"
                  >
                    {activeTab === 'dashboard' && <Dashboard />}
                    {activeTab === 'daily' && <DailyInput />}
                    {activeTab === 'exam-ummi' && <ExamUmmi />}
                    {activeTab === 'exam-hafalan' && <ExamHafalan />}
                    {activeTab === 'recap' && <MonthlyRecap />}
                    {activeTab === 'report' && <ReportCard />}
                    {activeTab === 'settings' && <SettingsHub />}
                    {activeTab === 'admin' && (
                      <AdminDashboard
                        onEnterGuruData={(impersonatedUser) => {
                          setUser(impersonatedUser);
                          const inst = storage.getInstitution();
                          if (inst?.theme_color) {
                            setThemeColor(inst.theme_color);
                          }
                          setActiveTab('dashboard');
                        }}
                      />
                    )}
                  </motion.div>
                </AnimatePresence>
              </div>
            </main>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
