// src/services/storage.ts
import { safeJsonParse } from '../utils/jsonUtils';

let CURRENT_USER = typeof localStorage !== 'undefined' ? (localStorage.getItem('current_username') || 'default') : 'default';
const getStorageKey = () => `tahfidz_data_${CURRENT_USER}`;

export const setCurrentUser = (username: string) => {
  CURRENT_USER = username;
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem('current_username', username);
  }
};

export interface DataSchema {
  institution: {
    name: string;
    address: string;
    principal_name: string;
    coordinator_name: string;
    halaqoh_teacher_name: string;
    academic_year: string;
    report_date?: string;
    logo?: string;
    watermark?: string;
    principal_signature?: string;
    coordinator_signature?: string;
    theme_color?: 'emerald' | 'blue' | 'amber' | 'indigo' | 'purple' | 'rose' | 'slate';
    reminder_enabled?: boolean;
    reminder_time?: string;
    principal_signature_size?: number;
    coordinator_signature_size?: number;
    name_mts?: string;
    address_mts?: string;
    logo_mts?: string;
    principal_name_mts?: string;
    principal_signature_mts?: string;
    coordinator_signature_mts?: string;
    principal_signature_size_mts?: number;
    coordinator_signature_size_mts?: number;
  };
  halaqoh: Array<{ id: string; name: string }>;
  students: Array<{ id: string; name: string; halaqoh_id: string | null; parent_phone?: string; order_index: number }>;
  daily_deposits: Array<{ student_id: string; type: string; date: string; details: any }>;
  exams_ummi: Array<{ id: string; student_id: string; level: number; scores: any; date: string; semester: string; target?: string }>;
  exams_hafalan: Array<{
    id: string;
    student_id: string;
    surahs: any;
    note: string;
    date: string;
    days_progress: any;
    day_records?: Array<{
      id: string;
      day_number: number;
      date: string;
      grade: string;
      predicate: string;
      surah_tested: string;
      attendance: 'Hadir' | 'Izin' | 'Sakit' | 'Alpa';
      note: string;
      saved_at: string;
    }>;
    status: string;
    semester: string;
    target?: string;
    completed_at?: string;
    updated_at?: string;
  }>;
  monthly_recaps: Array<{ student_id: string; month: string; total_hafalan: string; notes: string }>;
  report_notes: Array<{ student_id: string; semester: string; note: string }>;
  active_days: Record<string, number>; // key: YYYY-MM, value: number of active days
}

const defaultData: DataSchema = {
  institution: {
    name: "Sekolah Islam Miftahussalam",
    address: "",
    principal_name: "",
    coordinator_name: "",
    halaqoh_teacher_name: "",
    academic_year: "2025/2026",
    theme_color: "emerald",
    reminder_enabled: false,
    reminder_time: "15:00",
    principal_signature_size: 80,
    coordinator_signature_size: 80,
    principal_signature_size_mts: 80,
    coordinator_signature_size_mts: 80
  },
  halaqoh: [],
  students: [],
  daily_deposits: [],
  exams_ummi: [],
  exams_hafalan: [],
  monthly_recaps: [],
  report_notes: [],
  active_days: {}
};

const getRawData = (): DataSchema => {
  if (typeof localStorage === 'undefined') return JSON.parse(JSON.stringify(defaultData));
  const data = localStorage.getItem(getStorageKey());
  if (!data) return JSON.parse(JSON.stringify(defaultData));
  try {
    return JSON.parse(data);
  } catch (e) {
    return JSON.parse(JSON.stringify(defaultData));
  }
};

const saveRawData = (data: DataSchema) => {
  if (typeof localStorage === 'undefined') return true;
  try {
    localStorage.setItem(getStorageKey(), JSON.stringify(data));
    const uid = CURRENT_USER.trim().replace(/\s+/g, '_').toLowerCase();
    localStorage.setItem(`localUpdatedAt_${uid}`, new Date().toISOString());
    return true;
  } catch (e) {
    console.error('Storage error:', e);
    return false;
  }
};

const generateId = () => {
  return typeof crypto !== 'undefined' && crypto.randomUUID 
    ? crypto.randomUUID() 
    : Date.now().toString(36) + Math.random().toString(36).substring(2);
};

export const storage = {
  // Institution
  getInstitution: () => getRawData().institution,
  updateInstitution: (updates: Partial<DataSchema['institution']>) => {
    const data = getRawData();
    data.institution = { ...data.institution, ...updates };
    saveRawData(data);
  },

  // Halaqoh
  getHalaqoh: () => getRawData().halaqoh,
  addHalaqoh: (name: string) => {
    const data = getRawData();
    const newHalaqoh = { id: generateId(), name };
    data.halaqoh.push(newHalaqoh);
    saveRawData(data);
    return newHalaqoh;
  },
  updateHalaqoh: (id: string, name: string) => {
    const data = getRawData();
    const index = data.halaqoh.findIndex(h => h.id === id);
    if (index !== -1) {
      data.halaqoh[index].name = name;
      saveRawData(data);
    }
  },
  deleteHalaqoh: (id: string) => {
    const data = getRawData();
    data.halaqoh = data.halaqoh.filter(h => h.id !== id);
    data.students = data.students.map(s => s.halaqoh_id === id ? { ...s, halaqoh_id: null } : s);
    saveRawData(data);
  },

  // Students
  getStudents: () => {
    const data = getRawData();
    return data.students.map(s => ({
      ...s,
      halaqoh_name: data.halaqoh.find(h => h.id === s.halaqoh_id)?.name || null
    })).sort((a, b) => (a.order_index - b.order_index) || a.name.localeCompare(b.name));
  },
  addStudent: (name: string, halaqoh_id: string | null, parent_phone: string = '') => {
    const data = getRawData();
    const newStudent = { id: generateId(), name, halaqoh_id, parent_phone, order_index: data.students.length };
    data.students.push(newStudent);
    saveRawData(data);
    return newStudent;
  },
  updateStudent: (id: string, name: string, halaqoh_id: string | null, parent_phone: string = '') => {
    const data = getRawData();
    const index = data.students.findIndex(s => s.id === id);
    if (index !== -1) {
      data.students[index] = { ...data.students[index], name, halaqoh_id, parent_phone };
      saveRawData(data);
    }
  },
  deleteStudent: (id: string) => {
    const data = getRawData();
    data.students = data.students.filter(s => s.id !== id);
    data.daily_deposits = data.daily_deposits.filter(d => d.student_id !== id);
    data.exams_ummi = data.exams_ummi.filter(e => e.student_id !== id);
    data.exams_hafalan = data.exams_hafalan.filter(e => e.student_id !== id);
    data.monthly_recaps = data.monthly_recaps.filter(r => r.student_id !== id);
    if (data.report_notes) data.report_notes = data.report_notes.filter(r => r.student_id !== id);
    saveRawData(data);
  },
  reorderStudents: (orders: Array<{ id: string; order_index: number }>) => {
    const data = getRawData();
    orders.forEach(order => {
      const index = data.students.findIndex(s => s.id === order.id);
      if (index !== -1) data.students[index].order_index = order.order_index;
    });
    saveRawData(data);
  },

  // Deposits
  getDeposit: (student_id: string, type: string, date: string) => {
    const data = getRawData();
    return data.daily_deposits.find(d => d.student_id === student_id && d.type === type && d.date === date) || null;
  },
  saveDeposit: (student_id: string, type: string, date: string, details: any) => {
    const data = getRawData();
    const index = data.daily_deposits.findIndex(d => d.student_id === student_id && d.type === type && d.date === date);
    if (index !== -1) {
      data.daily_deposits[index].details = details;
    } else {
      data.daily_deposits.push({ student_id, type, date, details });
    }
    saveRawData(data);
  },
  deleteDeposit: (student_id: string, type: string, date: string) => {
    const data = getRawData();
    data.daily_deposits = data.daily_deposits.filter(d => !(d.student_id === student_id && d.type === type && d.date === date));
    saveRawData(data);
  },
  getMonthlyRecapData: (month: string, halaqoh_id: string) => {
    const data = getRawData();
    const studentIds = data.students.filter(s => s.halaqoh_id === halaqoh_id).map(s => s.id);
    return data.daily_deposits
      .filter(d => d.date.startsWith(month) && studentIds.includes(d.student_id))
      .map(d => ({
        ...d,
        student_name: data.students.find(s => s.id === d.student_id)?.name
      }));
  },

  // Recap Settings
  getRecapSettings: (student_id: string, month: string) => {
    const data = getRawData();
    return data.monthly_recaps.find(r => r.student_id === student_id && r.month === month) || { total_hafalan: "", notes: "" };
  },
  saveRecapSettings: (student_id: string, month: string, total_hafalan: string, notes: string) => {
    const data = getRawData();
    const index = data.monthly_recaps.findIndex(r => r.student_id === student_id && r.month === month);
    if (index !== -1) {
      data.monthly_recaps[index] = { student_id, month, total_hafalan, notes };
    } else {
      data.monthly_recaps.push({ student_id, month, total_hafalan, notes });
    }
    saveRawData(data);
  },

  // Report Notes
  getReportNote: (student_id: string, semester: string) => {
    const data = getRawData();
    if (!data.report_notes) return null;
    return data.report_notes.find(r => r.student_id === student_id && r.semester === semester)?.note || null;
  },
  saveReportNote: (student_id: string, semester: string, note: string) => {
    const data = getRawData();
    if (!data.report_notes) data.report_notes = [];
    const index = data.report_notes.findIndex(r => r.student_id === student_id && r.semester === semester);
    if (index !== -1) {
      data.report_notes[index].note = note;
    } else {
      data.report_notes.push({ student_id, semester, note });
    }
    saveRawData(data);
  },

  // Exams
  addUmmiExam: (exam: Omit<DataSchema['exams_ummi'][0], 'id'>) => {
    const data = getRawData();
    const newExam = { ...exam, id: generateId() };
    data.exams_ummi.push(newExam);
    saveRawData(data);
    return newExam;
  },
  updateUmmiExam: (id: string, updates: Partial<DataSchema['exams_ummi'][0]>) => {
    const data = getRawData();
    const index = data.exams_ummi.findIndex(e => e.id === id);
    if (index !== -1) {
      data.exams_ummi[index] = { ...data.exams_ummi[index], ...updates };
      saveRawData(data);
    }
  },
  deleteUmmiExam: (id: string) => {
    const data = getRawData();
    data.exams_ummi = data.exams_ummi.filter(e => e.id !== id);
    saveRawData(data);
  },
  addHafalanExam: (exam: Omit<DataSchema['exams_hafalan'][0], 'id'>) => {
    const data = getRawData();
    const newExam = { ...exam, id: generateId() };
    data.exams_hafalan.push(newExam);
    const saved = saveRawData(data);
    if (!saved) {
      throw new Error('Gagal menyimpan data ujian hafalan ke penyimpanan perangkat.');
    }
    return newExam;
  },
  updateHafalanExam: (id: string, updates: Partial<DataSchema['exams_hafalan'][0]>) => {
    const data = getRawData();
    const index = data.exams_hafalan.findIndex(e => e.id === id);
    if (index === -1) return false;
    const existingStudentId = data.exams_hafalan[index].student_id;
    if (updates.student_id && updates.student_id !== existingStudentId) {
      return false;
    }
    data.exams_hafalan[index] = {
      ...data.exams_hafalan[index],
      ...updates,
      student_id: existingStudentId
    };
    return saveRawData(data);
  },
  deleteHafalanExam: (id: string) => {
    const data = getRawData();
    const prevLen = data.exams_hafalan.length;
    data.exams_hafalan = data.exams_hafalan.filter(e => e.id !== id);
    if (data.exams_hafalan.length === prevLen) return false;
    return saveRawData(data);
  },
  getStudentExams: (student_id: string) => {
    const data = getRawData();
    return {
      ummi: data.exams_ummi.filter(e => e.student_id === student_id).sort((a, b) => b.date.localeCompare(a.date)),
      hafalan: data.exams_hafalan.filter(e => e.student_id === student_id).sort((a, b) => b.date.localeCompare(a.date))
    };
  },

  getDailyDepositsCount: (date: string) => {
    const data = getRawData();
    return data.daily_deposits.filter(d => d.date === date).length;
  },

  getLastDeposit: (student_id: string, type: string) => {
    const data = getRawData();
    const deposits = data.daily_deposits
      .filter(d => d.student_id === student_id && d.type === type)
      .sort((a, b) => b.date.localeCompare(a.date));
    return deposits.length > 0 ? deposits[0] : null;
  },

  getExamsCount: () => {
    const data = getRawData();
    return data.exams_ummi.length + data.exams_hafalan.length;
  },

  deleteExam: (type: 'ummi' | 'hafalan', id: string) => {
    const data = getRawData();
    if (type === 'ummi') {
      data.exams_ummi = data.exams_ummi.filter(e => e.id !== id);
    } else {
      data.exams_hafalan = data.exams_hafalan.filter(e => e.id !== id);
    }
    saveRawData(data);
  },

  // Maintenance
  resetData: () => {
    const currentData = getRawData();
    // Keep institution but clear everything else
    const reset = {
      ...JSON.parse(JSON.stringify(defaultData)),
      institution: currentData.institution
    };
    saveRawData(reset);
  },
  factoryReset: () => {
    localStorage.clear();
  },
  exportData: () => {
    return JSON.stringify(getRawData());
  },
  importData: (json: string) => {
    try {
      const data = safeJsonParse(json);
      
      if (!data || typeof data !== 'object') {
        throw new Error('Data bukan merupakan objek JSON yang valid');
      }

      // Robust mapping: Use defaultData as base and merge safely
      const validatedData: DataSchema = {
        institution: {
          ...defaultData.institution,
          ...(data.institution || {})
        },
        halaqoh: Array.isArray(data.halaqoh) ? data.halaqoh : 
                 (Array.isArray(data.groups) ? data.groups : []), // Support legacy keys if any
        students: Array.isArray(data.students) ? data.students : [],
        daily_deposits: Array.isArray(data.daily_deposits) ? data.daily_deposits : 
                        (Array.isArray(data.deposits) ? data.deposits : []),
        exams_ummi: Array.isArray(data.exams_ummi) ? data.exams_ummi : [],
        exams_hafalan: Array.isArray(data.exams_hafalan) ? data.exams_hafalan : [],
        monthly_recaps: Array.isArray(data.monthly_recaps) ? data.monthly_recaps : [],
        report_notes: Array.isArray(data.report_notes) ? data.report_notes : [],
        active_days: (data.active_days && typeof data.active_days === 'object') ? data.active_days : {}
      };

      // Ensure critical institution fields are never empty strings if they were provided as such
      if (!validatedData.institution.name) validatedData.institution.name = defaultData.institution.name;
      if (!validatedData.institution.academic_year) validatedData.institution.academic_year = defaultData.institution.academic_year;

      const success = saveRawData(validatedData);
      if (!success) {
        throw new Error('Gagal menyimpan ke memori perangkat (Quota Exceeded?)');
      }
      return true;
    } catch (e) {
      console.error('Import error:', e);
      return false;
    }
  },

  // Active Days
  getActiveDays: (month: string, halaqoh_id?: string) => {
    const data = getRawData();
    let filteredDeposits = data.daily_deposits.filter(d => 
      d.date.startsWith(month) && 
      d.details && 
      d.details.grade && 
      d.details.grade !== ''
    );
    
    if (halaqoh_id) {
      const studentIdsInHalaqoh = data.students
        .filter(s => s.halaqoh_id === halaqoh_id)
        .map(s => s.id);
      filteredDeposits = filteredDeposits.filter(d => studentIdsInHalaqoh.includes(d.student_id));
    }

    const uniqueDates = new Set(filteredDeposits.map(d => d.date));
    return uniqueDates.size;
  },
  getAllActiveDays: (halaqoh_id?: string) => {
    const data = getRawData();
    const activeDays: Record<string, number> = {};
    
    let deposits = data.daily_deposits.filter(d => 
      d.details && 
      d.details.grade && 
      d.details.grade !== ''
    );
    
    if (halaqoh_id) {
      const studentIdsInHalaqoh = data.students
        .filter(s => s.halaqoh_id === halaqoh_id)
        .map(s => s.id);
      deposits = deposits.filter(d => studentIdsInHalaqoh.includes(d.student_id));
    }

    // Group all deposits by month and count unique dates
    const months = Array.from(new Set(deposits.map(d => d.date.substring(0, 7))));
    
    months.forEach(month => {
      const uniqueDatesInMonth = new Set(
        deposits
          .filter(dep => dep.date.startsWith(month))
          .map(dep => dep.date)
      );
      activeDays[month] = uniqueDatesInMonth.size;
    });
    
    return activeDays;
  }
};
