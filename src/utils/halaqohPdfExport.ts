import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { format } from 'date-fns';
import { id as idLocale } from 'date-fns/locale';
import { isMtsHalaqoh } from '../lib/utils';

interface CachedImageAsset {
  dataUrl: string;
  widthPx: number;
  heightPx: number;
  alias: string;
  format: 'PNG' | 'JPEG';
}

export interface HalaqohPdfExportParams {
  students: any[];
  halaqohName: string;
  semester: 'Ganjil' | 'Genap';
  institution: any;
  getStudentExams: (studentId: string) => { ummi: any[]; hafalan: any[] };
  getReportNote: (studentId: string, semester: string) => string | null;
  buildAutoNote: (examData: any, semester: 'Ganjil' | 'Genap') => string;
  onProgress?: (current: number, total: number) => void;
}

const containsArabic = (text: string): boolean => /[\u0600-\u06FF]/.test(text || '');

/**
 * Normalize characters that jsPDF's built-in Helvetica cannot render cleanly
 * (emojis, curly punctuation, control whitespace) so PDF text is always readable.
 */
const sanitizePdfText = (input: string): string => {
  if (!input) return '';
  return String(input)
    .replace(/📌\s*/g, '')
    .replace(/[•·]/g, '-')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
    .replace(/\r\n/g, '\n')
    .trim();
};

const loadImageElement = (src: string): Promise<HTMLImageElement | null> => {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
    const img = new Image();
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(null);
      }
    }, 4500);

    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve(img);
      }
    };
    img.onerror = () => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve(null);
      }
    };
    img.src = src;
  });
};

let aliasCounter = 0;

const prepareImageAsset = async (
  src: string | undefined,
  maxBoxPx: number,
  opacity = 1
): Promise<CachedImageAsset | null> => {
  if (!src) return null;
  const img = await loadImageElement(src);
  if (!img || !img.naturalWidth || !img.naturalHeight) return null;

  const scale = Math.min(1, maxBoxPx / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, w, h);
  ctx.globalAlpha = opacity;
  ctx.drawImage(img, 0, 0, w, h);

  const dataUrl = canvas.toDataURL('image/png');
  canvas.width = 0;
  canvas.height = 0;

  return {
    dataUrl,
    widthPx: w,
    heightPx: h,
    alias: `asset_${++aliasCounter}`,
    format: 'PNG'
  };
};

const renderArabicBannerAsset = (text: string, fontSizePx = 44): CachedImageAsset | null => {
  const canvas = document.createElement('canvas');
  canvas.width = 680;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#000000';
  ctx.font = `${fontSizePx}px "Amiri", "Traditional Arabic", serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.direction = 'rtl';
  ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 2);

  const dataUrl = canvas.toDataURL('image/png');
  const w = canvas.width;
  const h = canvas.height;
  canvas.width = 0;
  canvas.height = 0;

  return {
    dataUrl,
    widthPx: w,
    heightPx: h,
    alias: `arabic_${++aliasCounter}`,
    format: 'PNG'
  };
};

const renderArabicCellAsset = (text: string): CachedImageAsset | null => {
  const canvas = document.createElement('canvas');
  canvas.width = 440;
  canvas.height = 48;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#000000';
  ctx.font = `24px "Amiri", "Outfit", sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 6, canvas.height / 2);

  const dataUrl = canvas.toDataURL('image/png');
  const w = canvas.width;
  const h = canvas.height;
  canvas.width = 0;
  canvas.height = 0;

  return {
    dataUrl,
    widthPx: w,
    heightPx: h,
    alias: `arabic_cell_${++aliasCounter}`,
    format: 'PNG'
  };
};

const drawFittedImage = (
  pdf: jsPDF,
  asset: CachedImageAsset,
  boxX: number,
  boxY: number,
  maxW: number,
  maxH: number,
  alignCenter = true
) => {
  const ratio = asset.widthPx / asset.heightPx;
  let drawW = maxW;
  let drawH = drawW / ratio;
  if (drawH > maxH) {
    drawH = maxH;
    drawW = drawH * ratio;
  }
  const x = alignCenter ? boxX + (maxW - drawW) / 2 : boxX;
  const y = boxY + (maxH - drawH) / 2;
  pdf.addImage(asset.dataUrl, asset.format, x, y, drawW, drawH, asset.alias, 'FAST');
};

const PX_TO_MM = 25.4 / 96; // Exact 96 DPI CSS px -> mm matching #report-card-preview (210mm)

const drawSignatureAtPreviewSize = (
  pdf: jsPDF,
  asset: CachedImageAsset,
  centerX: number,
  slotCenterY: number,
  sizePx: number,
  maxColWidthMm = 60,
  pageHeightMm = 297
) => {
  const desiredHeightMm = Math.max(4, sizePx * PX_TO_MM);
  const ratio = asset.widthPx / asset.heightPx;
  let drawH = desiredHeightMm;
  let drawW = drawH * ratio;

  // Match Tailwind `max-width: 100%; object-contain` inside the 60mm signature column
  if (drawW > maxColWidthMm) {
    drawW = maxColWidthMm;
    drawH = drawW / ratio;
  }

  const x = centerX - drawW / 2;
  let y = slotCenterY - drawH / 2;
  if (y + drawH > pageHeightMm - 3) {
    y = pageHeightMm - 3 - drawH;
  }
  if (y < 4) {
    y = 4;
  }

  pdf.addImage(asset.dataUrl, asset.format, x, y, drawW, drawH, asset.alias, 'FAST');
};

const triggerPdfDownload = (pdf: jsPDF, fileName: string) => {
  const median = (window as any).median || (window as any).gonative;

  if (median) {
    try {
      const rawUri = pdf.output('datauristring');
      const commaIdx = rawUri.indexOf(',');
      const cleanDataUri =
        commaIdx !== -1 ? `data:application/pdf;base64,${rawUri.slice(commaIdx + 1)}` : rawUri;

      if (median.share && typeof median.share.download === 'function') {
        median.share.download({ url: cleanDataUri, filename: fileName });
        return;
      }
      if (median.download && typeof median.download.downloadFile === 'function') {
        median.download.downloadFile({ url: cleanDataUri, filename: fileName });
        return;
      }
      if (median.fileDownload && typeof median.fileDownload.download === 'function') {
        median.fileDownload.download({ url: cleanDataUri, filename: fileName });
        return;
      }
    } catch (err) {
      console.warn('Median download bridge fallback to Blob download:', err);
    }
  }

  // Standard browser / fallback download via Blob URL (non-blocking & reliable for large multi-page PDFs)
  const blob = pdf.output('blob');
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  setTimeout(() => {
    if (link.parentNode) link.parentNode.removeChild(link);
    window.URL.revokeObjectURL(url);
  }, 2500);
};

export async function exportHalaqohReportPDF(params: HalaqohPdfExportParams): Promise<void> {
  const {
    students,
    halaqohName,
    semester,
    institution,
    getStudentExams,
    getReportNote,
    buildAutoNote,
    onProgress
  } = params;

  if (!students || students.length === 0) {
    throw new Error('Tidak ada siswa dalam halaqoh ini.');
  }

  if ((document as any).fonts?.ready) {
    try {
      await Promise.race([
        (document as any).fonts.ready,
        new Promise((resolve) => setTimeout(resolve, 1500))
      ]);
    } catch {
      // ignore font loading timeout
    }
  }

  // Pre-cache all image assets ONCE for the entire PDF so memory stays minimal regardless of student count
  const assetCache = new Map<string, CachedImageAsset | null>();
  const getCachedAsset = async (
    src: string | undefined,
    maxPx: number,
    opacity = 1
  ): Promise<CachedImageAsset | null> => {
    if (!src) return null;
    const key = `${maxPx}|${opacity}|${src.length}|${src.slice(0, 48)}|${src.slice(-48)}`;
    if (!assetCache.has(key)) {
      assetCache.set(key, await prepareImageAsset(src, maxPx, opacity));
    }
    return assetCache.get(key) || null;
  };

  const arabicHeaderAsset = renderArabicBannerAsset('شهادة حفظ القرآن الكريم', 44);
  const watermarkSdAsset = await getCachedAsset(institution?.watermark, 360, 0.1);
  const watermarkMtsAsset = await getCachedAsset(
    institution?.watermark_mts || institution?.watermark,
    360,
    0.1
  );
  const arabicCellCache = new Map<string, CachedImageAsset | null>();

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true
  });

  const pageW = pdf.internal.pageSize.getWidth(); // 210
  const pageH = pdf.internal.pageSize.getHeight(); // 297
  const marginX = 14;
  const contentW = pageW - marginX * 2; // 182

  const drawWatermark = (useMtsWatermark: boolean) => {
    const asset = useMtsWatermark ? watermarkMtsAsset : watermarkSdAsset;
    if (!asset) return;
    drawFittedImage(pdf, asset, (pageW - 115) / 2, (pageH - 115) / 2, 115, 115, true);
  };

  for (let i = 0; i < students.length; i++) {
    const student = students[i];
    onProgress?.(i + 1, students.length);

    if (i > 0) {
      pdf.addPage();
    }

    const studentHalaqoh = student.halaqoh_name || halaqohName || '-';
    const studentIsMts = isMtsHalaqoh(studentHalaqoh);

    const logoSrc = studentIsMts && institution?.logo_mts ? institution.logo_mts : institution?.logo;
    const instName =
      (studentIsMts && institution?.name_mts ? institution.name_mts : institution?.name) ||
      'SEKOLAH ISLAM MIFTAHUSSALAM';
    const instAddress =
      (studentIsMts && institution?.address_mts ? institution.address_mts : institution?.address) || '';
    const instPrincipal =
      (studentIsMts && institution?.principal_name_mts
        ? institution.principal_name_mts
        : institution?.principal_name) || 'Cikun, S.Pd';
    const principalSigSrc = studentIsMts
      ? institution?.principal_signature_mts || ''
      : institution?.principal_signature || '';
    const coordinatorSigSrc = studentIsMts
      ? institution?.coordinator_signature_mts || institution?.coordinator_signature || ''
      : institution?.coordinator_signature || '';

    const pSigSizePx = studentIsMts
      ? institution?.principal_signature_size_mts ?? institution?.principal_signature_size ?? 80
      : institution?.principal_signature_size ?? 80;
    const cSigSizePx = studentIsMts
      ? institution?.coordinator_signature_size_mts ?? institution?.coordinator_signature_size ?? 80
      : institution?.coordinator_signature_size ?? 80;

    const [logoAsset, principalSigAsset, coordinatorSigAsset] = await Promise.all([
      getCachedAsset(logoSrc, 260, 1),
      getCachedAsset(principalSigSrc, 600, 1),
      getCachedAsset(coordinatorSigSrc, 600, 1)
    ]);

    drawWatermark(studentIsMts);

    // 1. HEADER
    if (logoAsset) {
      drawFittedImage(pdf, logoAsset, marginX, 13, 22, 22, true);
    }

    let cursorY = 12.5;
    if (arabicHeaderAsset) {
      drawFittedImage(pdf, arabicHeaderAsset, (pageW - 56) / 2, cursorY, 56, 8, true);
      cursorY += 9.5;
    } else {
      cursorY += 5;
    }

    pdf.setTextColor(12, 10, 9);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(13.5);
    const schoolLines = pdf.splitTextToSize(sanitizePdfText(instName).toUpperCase(), 124);
    pdf.text(schoolLines, pageW / 2, cursorY + 3.5, { align: 'center' });
    cursorY += schoolLines.length * 5.2 + 1.5;

    if (instAddress) {
      pdf.setFont('helvetica', 'italic');
      pdf.setFontSize(8);
      pdf.setTextColor(68, 64, 60);
      const addrLines = pdf.splitTextToSize(sanitizePdfText(instAddress), 124);
      pdf.text(addrLines, pageW / 2, cursorY + 2, { align: 'center' });
      cursorY += addrLines.length * 3.6 + 1;
    }

    const lineY = Math.max(38, cursorY + 2);
    pdf.setDrawColor(0, 0, 0);
    pdf.setLineWidth(0.85);
    pdf.line(marginX, lineY, pageW - marginX, lineY);

    pdf.setTextColor(12, 10, 9);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(9.5);
    pdf.text(`UJIAN TAHFIDZUL QUR'AN SEMESTER ${semester.toUpperCase()}`, pageW / 2, lineY + 5, {
      align: 'center'
    });
    pdf.text(
      `TAHUN AJARAN ${sanitizePdfText(institution?.academic_year || '2025/2026')}`,
      pageW / 2,
      lineY + 9.5,
      { align: 'center' }
    );

    // 2. STUDENT INFO
    const infoStartY = lineY + 15.5;
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(9.5);
    pdf.setTextColor(12, 10, 9);

    pdf.text('Nama Siswa', marginX, infoStartY);
    pdf.text(`: ${sanitizePdfText(student.name || '-').toUpperCase()}`, marginX + 30, infoStartY);

    pdf.text('Halaqoh / Kelas', marginX, infoStartY + 5);
    pdf.text(`: ${sanitizePdfText(studentHalaqoh)}`, marginX + 30, infoStartY + 5);

    pdf.text('Guru Pengampu', marginX, infoStartY + 10);
    pdf.text(
      `: ${sanitizePdfText(institution?.halaqoh_teacher_name || '-')}`,
      marginX + 30,
      infoStartY + 10
    );

    pdf.setFontSize(12);
    pdf.text(
      `SEMESTER: ${semester === 'Ganjil' ? '1 (GANJIL)' : '2 (GENAP)'}`,
      pageW - marginX,
      infoStartY + 9.5,
      { align: 'right' }
    );

    // 3. TITLE BANNER BOX
    const bannerY = infoStartY + 14.5;
    pdf.setFillColor(250, 250, 249);
    pdf.setDrawColor(0, 0, 0);
    pdf.setLineWidth(0.5);
    pdf.rect(marginX, bannerY, contentW, 8.5, 'FD');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(11);
    pdf.setTextColor(0, 0, 0);
    pdf.text('LAPORAN PENCAPAIAN TAHFIDZ', pageW / 2, bannerY + 5.7, { align: 'center' });

    // 4. SIDE-BY-SIDE TABLES (HAFALAN & TAJWID UMMI)
    const studentExams = getStudentExams(student.id);
    const filteredHafalan = (studentExams.hafalan || []).filter((e: any) => e.semester === semester);
    const filteredUmmi = (studentExams.ummi || []).filter((e: any) => e.semester === semester);

    let targetHafalan = filteredHafalan[0]?.target;
    filteredHafalan.forEach((e: any) => {
      if (!targetHafalan && e.target) targetHafalan = e.target;
    });
    targetHafalan = sanitizePdfText(targetHafalan || 'Juz 30');

    let highestLevelExam = filteredUmmi[0];
    filteredUmmi.forEach((e: any) => {
      if (Number(e.level) > Number(highestLevelExam?.level || 0)) highestLevelExam = e;
    });
    let ummiTarget = highestLevelExam?.target;
    if (!ummiTarget) {
      const sameLevel = filteredUmmi.find(
        (e: any) => Number(e.level) === Number(highestLevelExam?.level) && e.target
      );
      if (sameLevel) ummiTarget = sameLevel.target;
    }
    let targetUmmi = ummiTarget || `Ummi jilid ${highestLevelExam?.level || '-'}`;
    if (Number(highestLevelExam?.level) === 7) {
      targetUmmi = ummiTarget || "Al-Qur'an (Tilawah)";
    }
    targetUmmi = sanitizePdfText(targetUmmi);

    const tablesLabelY = bannerY + 13.5;
    const leftTableX = marginX;
    const leftTableW = 99;
    const rightTableX = marginX + 103; // 4mm gap
    const rightTableW = 79;

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(7.5);
    pdf.setTextColor(0, 0, 0);
    pdf.text(`TARGET HAFALAN: ${targetHafalan.toUpperCase()}`, leftTableX + leftTableW / 2, tablesLabelY, {
      align: 'center'
    });
    pdf.text(`TARGET TAJWID: ${targetUmmi.toUpperCase()}`, rightTableX + rightTableW / 2, tablesLabelY, {
      align: 'center'
    });

    const hafalanRows: any[] = [];
    const arabicSurahCells = new Map<number, CachedImageAsset>();
    let surahNo = 1;
    filteredHafalan.forEach((exam: any) => {
      const surahs = typeof exam.surahs === 'string' ? JSON.parse(exam.surahs) : exam.surahs;
      (surahs || []).forEach((s: any) => {
        const rowIndex = hafalanRows.length;
        const rawName = String(s.name || '-');
        if (containsArabic(rawName)) {
          if (!arabicCellCache.has(rawName)) {
            arabicCellCache.set(rawName, renderArabicCellAsset(rawName));
          }
          const cellImg = arabicCellCache.get(rawName);
          if (cellImg) {
            arabicSurahCells.set(rowIndex, cellImg);
          }
        }
        hafalanRows.push([
          String(surahNo++),
          containsArabic(rawName) ? '' : sanitizePdfText(rawName),
          sanitizePdfText(String(s.grade || '-')),
          sanitizePdfText(String(s.predicate || '-'))
        ]);
      });
    });

    const ummiRows: any[] = [];
    filteredUmmi.forEach((exam: any) => {
      const scores = typeof exam.scores === 'string' ? JSON.parse(exam.scores) : exam.scores;
      Object.entries(scores || {})
        .filter(([_, v]) => Boolean(v))
        .forEach(([k, v]) => {
          ummiRows.push([
            exam.level === 7 ? 'Tilawah' : String(exam.level ?? '-'),
            sanitizePdfText(k),
            sanitizePdfText(String(v))
          ]);
        });
    });

    const tablesStartY = tablesLabelY + 2;
    const startPage = pdf.getNumberOfPages();

    autoTable(pdf, {
      startY: tablesStartY,
      margin: { left: leftTableX, right: pageW - (leftTableX + leftTableW), bottom: 16 },
      tableWidth: leftTableW,
      theme: 'grid',
      head: [['No', 'Surat / Ayat', 'Nilai', 'Predikat']],
      body:
        hafalanRows.length > 0
          ? hafalanRows
          : [[{ content: 'Belum ada data semester ini', colSpan: 4, styles: { halign: 'center', fontStyle: 'italic', textColor: [168, 162, 158], cellPadding: 4 } }]],
      styles: {
        font: 'helvetica',
        fontSize: 7.5,
        textColor: [0, 0, 0],
        lineColor: [0, 0, 0],
        lineWidth: 0.25,
        cellPadding: { top: 1.2, right: 1.5, bottom: 1.2, left: 1.5 },
        valign: 'middle'
      },
      headStyles: {
        fillColor: [248, 250, 252],
        textColor: [0, 0, 0],
        fontStyle: 'bold',
        halign: 'center'
      },
      columnStyles: {
        0: { cellWidth: 9, halign: 'center' },
        1: { cellWidth: 48, halign: 'left' },
        2: { cellWidth: 13, halign: 'center', fontStyle: 'bold' },
        3: { cellWidth: 29, halign: 'center' }
      },
      didDrawCell: (data) => {
        if (data.section === 'body' && data.column.index === 1) {
          const asset = arabicSurahCells.get(data.row.index);
          if (asset) {
            drawFittedImage(
              pdf,
              asset,
              data.cell.x + 1.5,
              data.cell.y + 0.5,
              Math.max(10, data.cell.width - 3),
              Math.max(4, data.cell.height - 1),
              false
            );
          }
        }
      }
    });

    const hafalanEndPage = pdf.getNumberOfPages();
    const hafalanFinalY = (pdf as any).lastAutoTable?.finalY ?? tablesStartY + 14;

    // Return to startPage before drawing right-hand Tajwid/Ummi table
    pdf.setPage(startPage);

    autoTable(pdf, {
      startY: tablesStartY,
      margin: { left: rightTableX, right: marginX, bottom: 16 },
      tableWidth: rightTableW,
      theme: 'grid',
      head: [['Jilid', 'Materi Tajwid', 'Nilai']],
      body:
        ummiRows.length > 0
          ? ummiRows
          : [[{ content: 'Belum ada data semester ini', colSpan: 3, styles: { halign: 'center', fontStyle: 'italic', textColor: [168, 162, 158], cellPadding: 4 } }]],
      styles: {
        font: 'helvetica',
        fontSize: 7.5,
        textColor: [0, 0, 0],
        lineColor: [0, 0, 0],
        lineWidth: 0.25,
        cellPadding: { top: 1.2, right: 1.5, bottom: 1.2, left: 1.5 },
        valign: 'middle'
      },
      headStyles: {
        fillColor: [248, 250, 252],
        textColor: [0, 0, 0],
        fontStyle: 'bold',
        halign: 'center'
      },
      columnStyles: {
        0: { cellWidth: 13, halign: 'center' },
        1: { cellWidth: 53, halign: 'left' },
        2: { cellWidth: 13, halign: 'center', fontStyle: 'bold' }
      }
    });

    const ummiEndPage = pdf.getNumberOfPages();
    const ummiFinalY = (pdf as any).lastAutoTable?.finalY ?? tablesStartY + 14;

    const maxTablePage = Math.max(hafalanEndPage, ummiEndPage);
    pdf.setPage(maxTablePage);
    const tablesEndY =
      hafalanEndPage === ummiEndPage
        ? Math.max(hafalanFinalY, ummiFinalY)
        : hafalanEndPage > ummiEndPage
        ? hafalanFinalY
        : ummiFinalY;

    // 5. CATATAN & MOTIVASI GURU BOX
    const savedNote = getReportNote(student.id, semester);
    const rawNote =
      savedNote ||
      buildAutoNote(studentExams, semester) ||
      "Alhamdulillah, terus tingkatkan hafalannya dan jaga murajaahnya. Semoga Allah memberkahi setiap langkahmu dalam menghafal Al-Qur'an.";
    const cleanNote = sanitizePdfText(rawNote);

    pdf.setFont('helvetica', 'italic');
    pdf.setFontSize(8.2);
    const noteLines = pdf.splitTextToSize(cleanNote, contentW - 8);
    const noteBodyH = Math.max(15, noteLines.length * 3.7 + 5);
    const noteHeaderH = 6.5;
    const noteBoxH = noteHeaderH + noteBodyH;

    let noteY = tablesEndY + 5;
    const sigSectionH = 44;

    if (noteY + noteBoxH + sigSectionH > pageH - 12) {
      pdf.addPage();
      drawWatermark(studentIsMts);
      noteY = 18;
    }

    pdf.setFillColor(248, 250, 252);
    pdf.setDrawColor(0, 0, 0);
    pdf.setLineWidth(0.45);
    pdf.rect(marginX, noteY, contentW, noteHeaderH, 'FD');

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8);
    pdf.setTextColor(0, 0, 0);
    pdf.text('CATATAN & MOTIVASI GURU', pageW / 2, noteY + 4.4, { align: 'center' });

    pdf.rect(marginX, noteY + noteHeaderH, contentW, noteBodyH, 'S');
    pdf.setFont('helvetica', 'italic');
    pdf.setFontSize(8.2);
    pdf.setTextColor(28, 25, 23);
    pdf.text(noteLines, marginX + 4, noteY + noteHeaderH + 4.8);

    // 6. SIGNATURES (3 COLUMNS)
    const sigTopY = Math.max(noteY + noteBoxH + 8, pageH - 56);
    const col1X = marginX + 30;
    const col2X = pageW / 2;
    const col3X = pageW - marginX - 30;
    const sigSlotCenterY = sigTopY + 15.5;

    // Draw signature images first at exact preview scale so labels & names remain crisp on top
    if (principalSigAsset) {
      drawSignatureAtPreviewSize(pdf, principalSigAsset, col2X, sigSlotCenterY, pSigSizePx, 60, pageH);
    }
    if (coordinatorSigAsset) {
      drawSignatureAtPreviewSize(pdf, coordinatorSigAsset, col3X, sigSlotCenterY, cSigSizePx, 60, pageH);
    }

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8.8);
    pdf.setTextColor(0, 0, 0);

    // Col 1: Orang Tua/Wali
    pdf.text('Orang Tua/Wali,', col1X, sigTopY + 4.5, { align: 'center' });

    // Col 2: Kepala Sekolah
    pdf.text('Mengetahui,', col2X, sigTopY, { align: 'center' });
    pdf.text('Kepala Sekolah', col2X, sigTopY + 4.5, { align: 'center' });

    // Col 3: Koordinator Tahfidz
    const reportDateText = sanitizePdfText(
      institution?.report_date || `Cikunir, ${format(new Date(), 'dd MMMM yyyy', { locale: idLocale })}`
    );
    pdf.text(reportDateText, col3X, sigTopY, { align: 'center' });
    pdf.text('Koordinator Tahfidz,', col3X, sigTopY + 4.5, { align: 'center' });

    const sigNameY = sigTopY + 29;
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(9);

    pdf.text('( ................................... )', col1X, sigNameY, { align: 'center' });

    const principalLabel = sanitizePdfText(instPrincipal);
    pdf.text(principalLabel, col2X, sigNameY, { align: 'center' });
    const pTextW = pdf.getTextWidth(principalLabel);
    pdf.setLineWidth(0.25);
    pdf.line(col2X - pTextW / 2, sigNameY + 0.9, col2X + pTextW / 2, sigNameY + 0.9);

    const coordLabel = sanitizePdfText(institution?.coordinator_name || 'Abdul Rohman');
    pdf.text(coordLabel, col3X, sigNameY, { align: 'center' });
    const cTextW = pdf.getTextWidth(coordLabel);
    pdf.line(col3X - cTextW / 2, sigNameY + 0.9, col3X + cTextW / 2, sigNameY + 0.9);

    // Yield briefly between students so mobile browsers / WebViews stay responsive and never freeze
    await new Promise((resolve) => setTimeout(resolve, 15));
  }

  const safeHalaqoh = (halaqohName || 'Semua').replace(/[^a-z0-9]/gi, '_');
  const fileName = `Rapor_Halaqoh_${safeHalaqoh}_Semester_${semester}.pdf`;
  triggerPdfDownload(pdf, fileName);
}
