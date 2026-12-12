import React, { useState, useEffect } from 'react';
import { Settings, Upload, Save, RefreshCw, Trash2 } from 'lucide-react';
import { cn } from '../lib/utils';
import { storage } from '../services/storage';
import { db } from '../services/firebase';
import { collection, getDocs, doc, setDoc, deleteDoc, writeBatch } from 'firebase/firestore';
import LZString from 'lz-string';

export default function InstitutionProfile() {
  const [isSaving, setIsSaving] = useState(false);
  const [profile, setProfile] = useState({
    name: '',
    address: '',
    name_mts: '',
    address_mts: '',
    logo_mts: '',
    principal_name: '',
    principal_name_mts: '',
    coordinator_name: '',
    halaqoh_teacher_name: '',
    academic_year: '',
    report_date: '',
    logo: '',
    watermark: '',
    watermark_mts: '',
    principal_signature: '',
    coordinator_signature: '',
    principal_signature_mts: '',
    coordinator_signature_mts: '',
    principal_signature_size: 80,
    coordinator_signature_size: 80,
    principal_signature_size_mts: 80,
    coordinator_signature_size_mts: 80,
    theme_color: 'emerald' as 'emerald' | 'blue' | 'amber' | 'indigo' | 'purple' | 'rose' | 'slate',
    reminder_enabled: false,
    reminder_time: '15:00'
  });

  useEffect(() => {
    const fetchProfile = () => {
      const data = storage.getInstitution();
      if (data) setProfile({
        name: data.name || '',
        address: data.address || '',
        name_mts: data.name_mts || '',
        address_mts: data.address_mts || '',
        logo_mts: data.logo_mts || '',
        principal_name: data.principal_name || '',
        principal_name_mts: data.principal_name_mts || '',
        coordinator_name: data.coordinator_name || '',
        halaqoh_teacher_name: (data as any).halaqoh_teacher_name || '',
        academic_year: (data as any).academic_year || '',
        report_date: (data as any).report_date || '',
        logo: data.logo || '',
        watermark: data.watermark || '',
        watermark_mts: data.watermark_mts || '',
        principal_signature: data.principal_signature || '',
        coordinator_signature: data.coordinator_signature || '',
        principal_signature_mts: data.principal_signature_mts || '',
        coordinator_signature_mts: data.coordinator_signature_mts || '',
        principal_signature_size: data.principal_signature_size || 80,
        coordinator_signature_size: data.coordinator_signature_size || 80,
        principal_signature_size_mts: data.principal_signature_size_mts || 80,
        coordinator_signature_size_mts: data.coordinator_signature_size_mts || 80,
        theme_color: data.theme_color || 'emerald',
        reminder_enabled: data.reminder_enabled ?? false,
        reminder_time: data.reminder_time || '15:00'
      });
    };
    fetchProfile();
  }, []);

  type ImageField =
    | 'logo'
    | 'watermark'
    | 'watermark_mts'
    | 'principal_signature'
    | 'coordinator_signature'
    | 'logo_mts'
    | 'principal_signature_mts'
    | 'coordinator_signature_mts';

  const encodeCompactImage = (img: HTMLImageElement, maxDim: number): string => {
    const drawAtSize = (limit: number) => {
      let width = img.width;
      let height = img.height;
      if (width > height) {
        if (width > limit) {
          height = Math.max(1, Math.round(height * (limit / width)));
          width = limit;
        }
      } else {
        if (height > limit) {
          width = Math.max(1, Math.round(width * (limit / height)));
          height = limit;
        }
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return { canvas, hasAlpha: false };
      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);

      let hasAlpha = false;
      try {
        const pixels = ctx.getImageData(0, 0, width, height).data;
        for (let i = 3; i < pixels.length; i += 16) {
          if (pixels[i] < 250) {
            hasAlpha = true;
            break;
          }
        }
      } catch {
        hasAlpha = true;
      }
      return { canvas, hasAlpha };
    };

    const { canvas, hasAlpha } = drawAtSize(maxDim);
    if (!hasAlpha) {
      return canvas.toDataURL('image/jpeg', 0.82);
    }
    let pngUrl = canvas.toDataURL('image/png');
    if (pngUrl.length > 220000) {
      const smaller = drawAtSize(Math.min(220, maxDim));
      pngUrl = smaller.canvas.toDataURL('image/png');
    }
    return pngUrl;
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>, field: ImageField) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;

    const maxDim = field.includes('watermark') ? 400 : field.includes('logo') ? 300 : 320;
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = reader.result as string;
      if (!result) return;
      const img = new Image();
      img.onload = () => {
        const dataUrl = encodeCompactImage(img, maxDim);
        setProfile(prev => ({ ...prev, [field]: dataUrl }));
      };
      img.onerror = () => {
        setProfile(prev => ({ ...prev, [field]: result }));
      };
      img.src = result;
    };
    reader.readAsDataURL(file);
    // Reset input value so uploading the same filename again still triggers onChange
    input.value = '';
  };

  const handleClearImage = (field: ImageField) => {
    setProfile(prev => ({ ...prev, [field]: '' }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    const saved = storage.updateInstitution(profile);
    if (!saved) {
      alert('Gagal menyimpan perubahan profil karena memori penyimpanan perangkat penuh. Gunakan gambar dengan ukuran lebih kecil atau hapus gambar yang tidak diperlukan.');
      setIsSaving(false);
      return;
    }

    try {
      const username = localStorage.getItem('current_username') || 'guru';
      const myData = storage.exportData();
      const compressedData = LZString.compressToBase64(myData);
      const CHUNK_SIZE = 800000;
      const numChunks = Math.ceil(compressedData.length / CHUNK_SIZE);
      const usernameId = username.trim().replace(/\s+/g, '_').toLowerCase();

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

      batch.set(doc(db, 'syncs', usernameId), {
        username,
        isCompressed: true,
        isChunked: true,
        numChunks,
        updatedAt: nowIso
      }, { merge: true });
      await batch.commit();
      alert('Profil lembaga berhasil diperbarui & disinkronkan!');
    } catch (err) {
      console.error('Failed to sync profile', err);
      alert('Profil tersimpan di perangkat ini, namun gagal disinkronkan ke server. Pastikan koneksi internet aktif lalu coba lagi.');
    }

    setIsSaving(false);
    window.location.reload(); // Reload to apply theme changes globally
  };

  const themeColors = [
    { name: 'Emerald', value: 'emerald', class: 'bg-emerald-500' },
    { name: 'Blue', value: 'blue', class: 'bg-blue-500' },
    { name: 'Amber', value: 'amber', class: 'bg-amber-500' },
    { name: 'Indigo', value: 'indigo', class: 'bg-indigo-500' },
    { name: 'Purple', value: 'purple', class: 'bg-purple-500' },
    { name: 'Rose', value: 'rose', class: 'bg-rose-500' },
    { name: 'Slate', value: 'slate', class: 'bg-slate-500' },
  ];

  const theme = {
    text: profile.theme_color === 'emerald' ? 'text-emerald-600' :
          profile.theme_color === 'blue' ? 'text-blue-600' :
          profile.theme_color === 'amber' ? 'text-amber-600' :
          profile.theme_color === 'indigo' ? 'text-indigo-600' :
          profile.theme_color === 'purple' ? 'text-purple-600' :
          profile.theme_color === 'rose' ? 'text-rose-600' :
          'text-slate-600',
    bg: profile.theme_color === 'emerald' ? 'bg-emerald-600' :
        profile.theme_color === 'blue' ? 'bg-blue-600' :
        profile.theme_color === 'amber' ? 'bg-amber-600' :
        profile.theme_color === 'indigo' ? 'bg-indigo-600' :
        profile.theme_color === 'purple' ? 'bg-purple-600' :
        profile.theme_color === 'rose' ? 'bg-rose-600' :
        'bg-slate-600',
    hover: profile.theme_color === 'emerald' ? 'hover:bg-emerald-500' :
           profile.theme_color === 'blue' ? 'hover:bg-blue-500' :
           profile.theme_color === 'amber' ? 'hover:bg-amber-500' :
           profile.theme_color === 'indigo' ? 'hover:bg-indigo-500' :
           profile.theme_color === 'purple' ? 'hover:bg-purple-500' :
           profile.theme_color === 'rose' ? 'hover:bg-rose-500' :
           'hover:bg-slate-500',
    lightBg: profile.theme_color === 'emerald' ? 'bg-emerald-50' :
             profile.theme_color === 'blue' ? 'bg-blue-50' :
             profile.theme_color === 'amber' ? 'bg-amber-50' :
             profile.theme_color === 'indigo' ? 'bg-indigo-50' :
             profile.theme_color === 'purple' ? 'bg-purple-50' :
             profile.theme_color === 'rose' ? 'bg-rose-50' :
             'bg-slate-50',
    lightText: profile.theme_color === 'emerald' ? 'text-emerald-700' :
               profile.theme_color === 'blue' ? 'text-blue-700' :
               profile.theme_color === 'amber' ? 'text-amber-700' :
               profile.theme_color === 'indigo' ? 'text-indigo-700' :
               profile.theme_color === 'purple' ? 'text-purple-700' :
               profile.theme_color === 'rose' ? 'text-rose-700' :
               'text-slate-700',
    shadow: profile.theme_color === 'emerald' ? 'shadow-emerald-500/10' :
            profile.theme_color === 'blue' ? 'shadow-blue-500/10' :
            profile.theme_color === 'amber' ? 'shadow-amber-500/10' :
            profile.theme_color === 'indigo' ? 'shadow-indigo-500/10' :
            profile.theme_color === 'purple' ? 'shadow-purple-500/10' :
            profile.theme_color === 'rose' ? 'shadow-rose-500/10' :
            'shadow-slate-500/10',
    ring: profile.theme_color === 'emerald' ? 'focus:ring-emerald-500/50' :
          profile.theme_color === 'blue' ? 'focus:ring-blue-500/50' :
          profile.theme_color === 'amber' ? 'focus:ring-amber-500/50' :
          profile.theme_color === 'indigo' ? 'focus:ring-indigo-500/50' :
          profile.theme_color === 'purple' ? 'focus:ring-purple-500/50' :
          profile.theme_color === 'rose' ? 'focus:ring-rose-500/50' :
          'focus:ring-slate-500/50',
    border: profile.theme_color === 'emerald' ? 'border-emerald-200' :
            profile.theme_color === 'blue' ? 'border-blue-200' :
            profile.theme_color === 'amber' ? 'border-amber-200' :
            profile.theme_color === 'indigo' ? 'border-indigo-200' :
            profile.theme_color === 'purple' ? 'border-purple-200' :
            profile.theme_color === 'rose' ? 'border-rose-200' :
            'border-slate-200',
  };

  return (
    <div className="max-w-4xl mx-auto">
      <div className="bg-white p-8 rounded-3xl border border-stone-200 shadow-sm">
        <h2 className="text-2xl font-bold text-stone-900 mb-8 flex items-center gap-3">
          <Settings className={theme.text} />
          Profil Lembaga & Pengesahan
        </h2>

        <form onSubmit={handleSubmit} className="space-y-8">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            <div className="space-y-6">
              <div className="space-y-1">
                <label className="text-xs font-bold text-stone-400 uppercase tracking-wider ml-1">Nama Instansi (SD / Umum)</label>
                <input 
                  type="text"
                  className="w-full bg-stone-50 border border-stone-200 rounded-xl px-4 py-3"
                  value={profile.name || ''}
                  onChange={e => setProfile({...profile, name: e.target.value})}
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-bold text-stone-400 uppercase tracking-wider ml-1">Alamat Lengkap (SD / Umum)</label>
                <textarea 
                  className="w-full bg-stone-50 border border-stone-200 rounded-xl px-4 py-3 min-h-[100px]"
                  value={profile.address || ''}
                  onChange={e => setProfile({...profile, address: e.target.value})}
                />
              </div>

              <div className="pt-4 border-t border-stone-200 space-y-6">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-stone-400 uppercase tracking-wider ml-1">Nama Instansi (Tsanawiyah / MTS)</label>
                  <input 
                    type="text"
                    className="w-full bg-stone-50 border border-stone-200 rounded-xl px-4 py-3"
                    value={profile.name_mts || ''}
                    onChange={e => setProfile({...profile, name_mts: e.target.value})}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-stone-400 uppercase tracking-wider ml-1">Alamat Lengkap (Tsanawiyah / MTS)</label>
                  <textarea 
                    className="w-full bg-stone-50 border border-stone-200 rounded-xl px-4 py-3 min-h-[100px]"
                    value={profile.address_mts || ''}
                    onChange={e => setProfile({...profile, address_mts: e.target.value})}
                  />
                </div>
              </div>
            </div>

            <div className="space-y-6">
              <div className="space-y-1">
                <label className="text-xs font-bold text-stone-400 uppercase tracking-wider ml-1">Nama Kepala Sekolah (SD / Umum)</label>
                <input 
                  type="text"
                  className="w-full bg-stone-50 border border-stone-200 rounded-xl px-4 py-3"
                  value={profile.principal_name || ''}
                  onChange={e => setProfile({...profile, principal_name: e.target.value})}
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-bold text-stone-400 uppercase tracking-wider ml-1">Nama Kepala Sekolah (Tsanawiyah / MTS)</label>
                <input 
                  type="text"
                  className="w-full bg-stone-50 border border-stone-200 rounded-xl px-4 py-3"
                  value={profile.principal_name_mts || ''}
                  onChange={e => setProfile({...profile, principal_name_mts: e.target.value})}
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-bold text-stone-400 uppercase tracking-wider ml-1">Koordinator Tahfidz</label>
                <input 
                  type="text"
                  className="w-full bg-stone-50 border border-stone-200 rounded-xl px-4 py-3"
                  value={profile.coordinator_name || ''}
                  onChange={e => setProfile({...profile, coordinator_name: e.target.value})}
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-bold text-stone-400 uppercase tracking-wider ml-1">Nama Pengampu Halaqoh</label>
                <input 
                  type="text"
                  className="w-full bg-stone-50 border border-stone-200 rounded-xl px-4 py-3"
                  value={profile.halaqoh_teacher_name || ''}
                  onChange={e => setProfile({...profile, halaqoh_teacher_name: e.target.value})}
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-bold text-stone-400 uppercase tracking-wider ml-1">Tahun Ajaran</label>
                <input 
                  type="text"
                  className="w-full bg-stone-50 border border-stone-200 rounded-xl px-4 py-3"
                  placeholder="Contoh: 2025/2026"
                  value={profile.academic_year || ''}
                  onChange={e => setProfile({...profile, academic_year: e.target.value})}
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-bold text-stone-400 uppercase tracking-wider ml-1">Tanggal Rapor (Opsional)</label>
                <input 
                  type="text"
                  className="w-full bg-stone-50 border border-stone-200 rounded-xl px-4 py-3"
                  placeholder="Contoh: Cikunir, 20 Juni 2025"
                  value={profile.report_date || ''}
                  onChange={e => setProfile({...profile, report_date: e.target.value})}
                />
                <p className="text-[10px] text-stone-400 ml-1 italic">Jika dikosongkan, akan menggunakan tanggal hari ini otomatis.</p>
              </div>
            </div>
          </div>

          <div className="pt-8 border-t border-stone-100">
            <label className="text-xs font-bold text-stone-400 uppercase tracking-wider ml-1 mb-4 block">Pengingat Input Harian</label>
            <div className="bg-stone-50 p-6 rounded-2xl border border-stone-200 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="font-bold text-stone-800">Aktifkan Pengingat</h4>
                  <p className="text-xs text-stone-500">Munculkan notifikasi jika ada siswa yang belum setor pada jam tertentu.</p>
                </div>
                <button
                  type="button"
                  onClick={() => setProfile({ ...profile, reminder_enabled: !profile.reminder_enabled })}
                  className={cn(
                    "w-12 h-6 rounded-full transition-all relative",
                    profile.reminder_enabled ? theme.bg : "bg-stone-300"
                  )}
                >
                  <div className={cn(
                    "absolute top-1 w-4 h-4 bg-white rounded-full transition-all",
                    profile.reminder_enabled ? "right-1" : "left-1"
                  )} />
                </button>
              </div>
              
              {profile.reminder_enabled && (
                <div className="pt-4 border-t border-stone-200 flex items-center gap-4">
                  <div className="flex-1 space-y-1">
                    <label className="text-[10px] font-bold text-stone-400 uppercase tracking-wider ml-1">Waktu Pengingat</label>
                    <input 
                      type="time"
                      className="w-full bg-white border border-stone-200 rounded-xl px-4 py-2 text-sm"
                      value={profile.reminder_time || ''}
                      onChange={e => setProfile({...profile, reminder_time: e.target.value})}
                    />
                  </div>
                  <div className="flex-[2] text-xs text-stone-500 italic pt-4">
                    Sistem akan mengecek setiap menit dan memberikan peringatan jika sudah melewati jam ini dan masih ada siswa yang belum memiliki catatan setoran hari ini.
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="pt-8 border-t border-stone-100">
            <label className="text-xs font-bold text-stone-400 uppercase tracking-wider ml-1 mb-4 block">Tema Warna Aplikasi</label>
            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-4">
              {themeColors.map((color) => (
                <button
                  key={color.value}
                  type="button"
                  onClick={() => setProfile({ ...profile, theme_color: color.value as any })}
                  className={`flex flex-col items-center gap-2 p-3 rounded-2xl border-2 transition-all ${
                    profile.theme_color === color.value 
                      ? 'border-stone-900 bg-stone-50 scale-105' 
                      : 'border-transparent hover:bg-stone-50'
                  }`}
                >
                  <div className={`w-8 h-8 rounded-full shadow-sm ${color.class}`} />
                  <span className="text-[10px] font-bold uppercase tracking-wider">{color.name}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 pt-8 border-t border-stone-100">
            <div className="space-y-4 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="upload-logo-sd" className="text-xs font-bold text-stone-400 uppercase tracking-wider ml-1">Logo Lembaga (Kop Surat SD/Umum)</label>
                {profile.logo && (
                  <button
                    type="button"
                    onClick={() => handleClearImage('logo')}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-500 hover:text-red-700"
                  >
                    <Trash2 size={12} /> Hapus
                  </button>
                )}
              </div>
              <div className="flex items-center gap-4 min-w-0">
                <div className="w-24 h-24 shrink-0 bg-white border-2 border-dashed border-stone-200 rounded-2xl flex items-center justify-center overflow-hidden p-1">
                  {profile.logo ? <img src={profile.logo} alt="Logo SD" className="w-full h-full object-contain" /> : <Upload className="text-stone-300" />}
                </div>
                <input
                  id="upload-logo-sd"
                  type="file"
                  accept="image/*"
                  onChange={e => handleFileUpload(e, 'logo')}
                  className={cn(
                    "w-full min-w-0 text-xs text-stone-500 file:mr-3 file:py-2 file:px-3.5 file:rounded-full file:border-0 file:text-xs file:font-bold cursor-pointer",
                    `file:${theme.lightBg} file:${theme.lightText} hover:file:opacity-80`
                  )}
                />
              </div>
            </div>

            <div className="space-y-4 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="upload-logo-mts" className="text-xs font-bold text-stone-400 uppercase tracking-wider ml-1">Logo Lembaga (Kop Surat Tsanawiyah/MTS)</label>
                {profile.logo_mts && (
                  <button
                    type="button"
                    onClick={() => handleClearImage('logo_mts')}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-500 hover:text-red-700"
                  >
                    <Trash2 size={12} /> Hapus
                  </button>
                )}
              </div>
              <div className="flex items-center gap-4 min-w-0">
                <div className="w-24 h-24 shrink-0 bg-white border-2 border-dashed border-stone-200 rounded-2xl flex items-center justify-center overflow-hidden p-1">
                  {profile.logo_mts ? <img src={profile.logo_mts} alt="Logo MTS" className="w-full h-full object-contain" /> : <Upload className="text-stone-300" />}
                </div>
                <input
                  id="upload-logo-mts"
                  type="file"
                  accept="image/*"
                  onChange={e => handleFileUpload(e, 'logo_mts')}
                  className={cn(
                    "w-full min-w-0 text-xs text-stone-500 file:mr-3 file:py-2 file:px-3.5 file:rounded-full file:border-0 file:text-xs file:font-bold cursor-pointer",
                    `file:${theme.lightBg} file:${theme.lightText} hover:file:opacity-80`
                  )}
                />
              </div>
            </div>

            <div className="space-y-4 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="upload-watermark" className="text-xs font-bold text-stone-400 uppercase tracking-wider ml-1">Watermark Rapor & Rekap (SD/Umum)</label>
                {profile.watermark && (
                  <button
                    type="button"
                    onClick={() => handleClearImage('watermark')}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-500 hover:text-red-700"
                  >
                    <Trash2 size={12} /> Hapus
                  </button>
                )}
              </div>
              <div className="flex items-center gap-4 min-w-0">
                <div className="w-24 h-24 shrink-0 bg-white border-2 border-dashed border-stone-200 rounded-2xl flex items-center justify-center overflow-hidden p-1">
                  {profile.watermark ? <img src={profile.watermark} alt="Watermark SD" className="w-full h-full object-contain opacity-50" /> : <Upload className="text-stone-300" />}
                </div>
                <input
                  id="upload-watermark"
                  type="file"
                  accept="image/*"
                  onChange={e => handleFileUpload(e, 'watermark')}
                  className={cn(
                    "w-full min-w-0 text-xs text-stone-500 file:mr-3 file:py-2 file:px-3.5 file:rounded-full file:border-0 file:text-xs file:font-bold cursor-pointer",
                    `file:${theme.lightBg} file:${theme.lightText} hover:file:opacity-80`
                  )}
                />
              </div>
            </div>

            <div className="space-y-4 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="upload-watermark-mts" className="text-xs font-bold text-stone-400 uppercase tracking-wider ml-1">Watermark Rapor & Rekap (Tsanawiyah/MTS)</label>
                {profile.watermark_mts && (
                  <button
                    type="button"
                    onClick={() => handleClearImage('watermark_mts')}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-500 hover:text-red-700"
                  >
                    <Trash2 size={12} /> Hapus
                  </button>
                )}
              </div>
              <div className="flex items-center gap-4 min-w-0">
                <div className="w-24 h-24 shrink-0 bg-white border-2 border-dashed border-stone-200 rounded-2xl flex items-center justify-center overflow-hidden p-1">
                  {profile.watermark_mts ? <img src={profile.watermark_mts} alt="Watermark MTS" className="w-full h-full object-contain opacity-50" /> : <Upload className="text-stone-300" />}
                </div>
                <input
                  id="upload-watermark-mts"
                  type="file"
                  accept="image/*"
                  onChange={e => handleFileUpload(e, 'watermark_mts')}
                  className={cn(
                    "w-full min-w-0 text-xs text-stone-500 file:mr-3 file:py-2 file:px-3.5 file:rounded-full file:border-0 file:text-xs file:font-bold cursor-pointer",
                    `file:${theme.lightBg} file:${theme.lightText} hover:file:opacity-80`
                  )}
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-8 border-t border-stone-100">
            <div className="space-y-4 min-w-0 bg-stone-50/70 p-4 rounded-2xl border border-stone-200/80">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="upload-principal-sig-sd" className="text-xs font-bold text-stone-600 uppercase tracking-wider">TTD Kepala Sekolah (SD/Umum)</label>
                {profile.principal_signature && (
                  <button
                    type="button"
                    onClick={() => handleClearImage('principal_signature')}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-500 hover:text-red-700 shrink-0"
                  >
                    <Trash2 size={12} /> Hapus
                  </button>
                )}
              </div>
              <div className="flex items-center gap-4 min-w-0">
                <div className="w-24 h-24 shrink-0 bg-white border-2 border-dashed border-stone-200 rounded-2xl flex items-center justify-center overflow-hidden p-1">
                  {profile.principal_signature ? <img src={profile.principal_signature} alt="TTD Kepsek SD" className="w-full h-full object-contain" /> : <Upload className="text-stone-300" />}
                </div>
                <div className="flex-1 min-w-0 space-y-3">
                  <input
                    id="upload-principal-sig-sd"
                    type="file"
                    accept="image/*"
                    onChange={e => handleFileUpload(e, 'principal_signature')}
                    className={cn(
                      "w-full min-w-0 text-xs text-stone-500 file:mr-3 file:py-2 file:px-3.5 file:rounded-full file:border-0 file:text-xs file:font-bold cursor-pointer",
                      `file:${theme.lightBg} file:${theme.lightText} hover:file:opacity-80`
                    )}
                  />
                  <div className="space-y-1">
                    <div className="flex justify-between text-[10px]">
                      <span className="text-stone-500 font-bold uppercase tracking-wider">Ukuran TTD: {profile.principal_signature_size || 80}px</span>
                    </div>
                    <input
                      type="range" min="40" max="300" step="10"
                      value={profile.principal_signature_size || 80}
                      onChange={e => setProfile(prev => ({ ...prev, principal_signature_size: parseInt(e.target.value, 10) }))}
                      className="w-full accent-emerald-600 h-1 bg-stone-200 rounded-lg appearance-none cursor-pointer"
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-4 min-w-0 bg-stone-50/70 p-4 rounded-2xl border border-stone-200/80">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="upload-principal-sig-mts" className="text-xs font-bold text-stone-600 uppercase tracking-wider">TTD Kepala Sekolah (MTS)</label>
                {profile.principal_signature_mts && (
                  <button
                    type="button"
                    onClick={() => handleClearImage('principal_signature_mts')}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-500 hover:text-red-700 shrink-0"
                  >
                    <Trash2 size={12} /> Hapus
                  </button>
                )}
              </div>
              <div className="flex items-center gap-4 min-w-0">
                <div className="w-24 h-24 shrink-0 bg-white border-2 border-dashed border-stone-200 rounded-2xl flex items-center justify-center overflow-hidden p-1">
                  {profile.principal_signature_mts ? <img src={profile.principal_signature_mts} alt="TTD Kepsek MTS" className="w-full h-full object-contain" /> : <Upload className="text-stone-300" />}
                </div>
                <div className="flex-1 min-w-0 space-y-3">
                  <input
                    id="upload-principal-sig-mts"
                    type="file"
                    accept="image/*"
                    onChange={e => handleFileUpload(e, 'principal_signature_mts')}
                    className={cn(
                      "w-full min-w-0 text-xs text-stone-500 file:mr-3 file:py-2 file:px-3.5 file:rounded-full file:border-0 file:text-xs file:font-bold cursor-pointer",
                      `file:${theme.lightBg} file:${theme.lightText} hover:file:opacity-80`
                    )}
                  />
                  <div className="space-y-1">
                    <div className="flex justify-between text-[10px]">
                      <span className="text-stone-500 font-bold uppercase tracking-wider">Ukuran TTD: {profile.principal_signature_size_mts || 80}px</span>
                    </div>
                    <input
                      type="range" min="40" max="300" step="10"
                      value={profile.principal_signature_size_mts || 80}
                      onChange={e => setProfile(prev => ({ ...prev, principal_signature_size_mts: parseInt(e.target.value, 10) }))}
                      className="w-full accent-emerald-600 h-1 bg-stone-200 rounded-lg appearance-none cursor-pointer"
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-4 min-w-0 bg-stone-50/70 p-4 rounded-2xl border border-stone-200/80">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="upload-coordinator-sig-sd" className="text-xs font-bold text-stone-600 uppercase tracking-wider">TTD Koordinator Tahfidz (SD/Umum)</label>
                {profile.coordinator_signature && (
                  <button
                    type="button"
                    onClick={() => handleClearImage('coordinator_signature')}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-500 hover:text-red-700 shrink-0"
                  >
                    <Trash2 size={12} /> Hapus
                  </button>
                )}
              </div>
              <div className="flex items-center gap-4 min-w-0">
                <div className="w-24 h-24 shrink-0 bg-white border-2 border-dashed border-stone-200 rounded-2xl flex items-center justify-center overflow-hidden p-1">
                  {profile.coordinator_signature ? <img src={profile.coordinator_signature} alt="TTD Koord SD" className="w-full h-full object-contain" /> : <Upload className="text-stone-300" />}
                </div>
                <div className="flex-1 min-w-0 space-y-3">
                  <input
                    id="upload-coordinator-sig-sd"
                    type="file"
                    accept="image/*"
                    onChange={e => handleFileUpload(e, 'coordinator_signature')}
                    className={cn(
                      "w-full min-w-0 text-xs text-stone-500 file:mr-3 file:py-2 file:px-3.5 file:rounded-full file:border-0 file:text-xs file:font-bold cursor-pointer",
                      `file:${theme.lightBg} file:${theme.lightText} hover:file:opacity-80`
                    )}
                  />
                  <div className="space-y-1">
                    <div className="flex justify-between text-[10px]">
                      <span className="text-stone-500 font-bold uppercase tracking-wider">Ukuran TTD: {profile.coordinator_signature_size || 80}px</span>
                    </div>
                    <input
                      type="range" min="40" max="300" step="10"
                      value={profile.coordinator_signature_size || 80}
                      onChange={e => setProfile(prev => ({ ...prev, coordinator_signature_size: parseInt(e.target.value, 10) }))}
                      className="w-full accent-emerald-600 h-1 bg-stone-200 rounded-lg appearance-none cursor-pointer"
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-4 min-w-0 bg-stone-50/70 p-4 rounded-2xl border border-stone-200/80">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="upload-coordinator-sig-mts" className="text-xs font-bold text-stone-600 uppercase tracking-wider">TTD Koordinator Tahfidz (MTS)</label>
                {profile.coordinator_signature_mts && (
                  <button
                    type="button"
                    onClick={() => handleClearImage('coordinator_signature_mts')}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-500 hover:text-red-700 shrink-0"
                  >
                    <Trash2 size={12} /> Hapus
                  </button>
                )}
              </div>
              <div className="flex items-center gap-4 min-w-0">
                <div className="w-24 h-24 shrink-0 bg-white border-2 border-dashed border-stone-200 rounded-2xl flex items-center justify-center overflow-hidden p-1">
                  {profile.coordinator_signature_mts ? <img src={profile.coordinator_signature_mts} alt="TTD Koord MTS" className="w-full h-full object-contain" /> : <Upload className="text-stone-300" />}
                </div>
                <div className="flex-1 min-w-0 space-y-3">
                  <input
                    id="upload-coordinator-sig-mts"
                    type="file"
                    accept="image/*"
                    onChange={e => handleFileUpload(e, 'coordinator_signature_mts')}
                    className={cn(
                      "w-full min-w-0 text-xs text-stone-500 file:mr-3 file:py-2 file:px-3.5 file:rounded-full file:border-0 file:text-xs file:font-bold cursor-pointer",
                      `file:${theme.lightBg} file:${theme.lightText} hover:file:opacity-80`
                    )}
                  />
                  <div className="space-y-1">
                    <div className="flex justify-between text-[10px]">
                      <span className="text-stone-500 font-bold uppercase tracking-wider">Ukuran TTD: {profile.coordinator_signature_size_mts || 80}px</span>
                    </div>
                    <input
                      type="range" min="40" max="300" step="10"
                      value={profile.coordinator_signature_size_mts || 80}
                      onChange={e => setProfile(prev => ({ ...prev, coordinator_signature_size_mts: parseInt(e.target.value, 10) }))}
                      className="w-full accent-emerald-600 h-1 bg-stone-200 rounded-lg appearance-none cursor-pointer"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>

          <button 
            type="submit"
            disabled={isSaving}
            className={cn(
              "w-full text-white py-4 rounded-xl font-bold transition-all flex items-center justify-center gap-2 shadow-lg disabled:opacity-50",
              theme.bg, theme.hover, theme.shadow
            )}
          >
            {isSaving ? <RefreshCw className="animate-spin" size={20} /> : <Save size={20} />}
            {isSaving ? 'Menyimpan & Menyinkronkan...' : 'Simpan Perubahan Profil'}
          </button>
        </form>
      </div>
    </div>
  );
}
