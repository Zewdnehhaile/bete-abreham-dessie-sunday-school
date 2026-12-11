import { createCanvas, loadImage, registerFont, CanvasRenderingContext2D } from 'canvas';
import fs from 'fs';
import path from 'path';
import QRCode from 'qrcode';
import { DEPARTMENTS, StudentRecord } from '../types.js';

let fontsRegistered = false;

function resolveExistingPath(candidates: string[]): string | null {
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

export function ensureFontsRegistered(): void {
  if (fontsRegistered) return;
  fontsRegistered = true;

  const cwd = process.cwd();
  const regularEthiopic = resolveExistingPath([
    path.resolve(cwd, 'backend/fonts/NotoSansEthiopic-Regular.ttf'),
    path.resolve(cwd, 'fonts/NotoSansEthiopic-Regular.ttf'),
  ]);
  const boldEthiopic = resolveExistingPath([
    path.resolve(cwd, 'backend/fonts/NotoSansEthiopic-Bold.ttf'),
    path.resolve(cwd, 'fonts/NotoSansEthiopic-Bold.ttf'),
  ]);
  const dejavu = resolveExistingPath([
    path.resolve(cwd, 'backend/fonts/DejaVuSans.ttf'),
    path.resolve(cwd, 'fonts/DejaVuSans.ttf'),
  ]);

  if (regularEthiopic) {
    registerFont(regularEthiopic, { family: 'NotoSansEthiopic', weight: 'normal' });
  }
  if (boldEthiopic) {
    registerFont(boldEthiopic, { family: 'NotoSansEthiopic', weight: 'bold' });
  }
  if (dejavu) {
    registerFont(dejavu, { family: 'DejaVuSans', weight: 'normal' });
  }
}

function isEthiopicChar(ch: string): boolean {
  const code = ch.codePointAt(0) || 0;
  return (code >= 0x1200 && code <= 0x139f) || (code >= 0x2d80 && code <= 0x2ddf) || (code >= 0xab00 && code <= 0xab2f);
}

function splitScriptRuns(text: string): Array<{ text: string; ethiopic: boolean }> {
  if (!text) return [];
  const runs: Array<{ text: string; ethiopic: boolean }> = [];
  let current = '';
  let currentEth = isEthiopicChar(text[0]);

  for (const ch of text) {
    const eth = ch === ' ' ? currentEth : isEthiopicChar(ch);
    if (eth !== currentEth && current) {
      runs.push({ text: current, ethiopic: currentEth });
      current = ch;
      currentEth = eth;
    } else {
      current += ch;
    }
  }
  if (current) runs.push({ text: current, ethiopic: currentEth });
  return runs;
}

function drawScriptText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  sizePx: number,
  bold: boolean,
  color: string,
  align: 'left' | 'center' | 'right' = 'left',
  maxWidth?: number
): void {
  const runs = splitScriptRuns(text);
  if (runs.length === 0) return;

  const fontFor = (eth: boolean) =>
    eth ? `${bold ? 'bold ' : ''}${sizePx}px "NotoSansEthiopic"` : `${bold ? 'bold ' : ''}${sizePx}px "DejaVuSans"`;

  let totalWidth = 0;
  for (const r of runs) {
    ctx.font = fontFor(r.ethiopic);
    totalWidth += ctx.measureText(r.text).width;
  }

  const scale = maxWidth && totalWidth > maxWidth ? maxWidth / totalWidth : 1;
  const effectiveSize = Math.max(10, Math.floor(sizePx * scale));

  let drawTotal = 0;
  for (const r of runs) {
    ctx.font = ethFont(effectiveSize, bold, r.ethiopic);
    drawTotal += ctx.measureText(r.text).width;
  }

  let cursorX = x;
  if (align === 'center') cursorX = x - drawTotal / 2;
  else if (align === 'right') cursorX = x - drawTotal;

  ctx.fillStyle = color;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';

  for (const r of runs) {
    ctx.font = ethFont(effectiveSize, bold, r.ethiopic);
    ctx.fillText(r.text, cursorX, y);
    cursorX += ctx.measureText(r.text).width;
  }
}

function ethFont(sizePx: number, bold: boolean, eth: boolean): string {
  return eth ? `${bold ? 'bold ' : ''}${sizePx}px "NotoSansEthiopic"` : `${bold ? 'bold ' : ''}${sizePx}px "DejaVuSans"`;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

async function loadCrestImage() {
  const cwd = process.cwd();
  const crestPath = resolveExistingPath([
    path.resolve(cwd, 'public/assets/aistudio/photo_2026-05-09_23-23-41__2__5d571d60.jpg'),
    path.resolve(cwd, '../public/assets/aistudio/photo_2026-05-09_23-23-41__2__5d571d60.jpg'),
  ]);
  if (!crestPath) return null;
  try {
    return await loadImage(crestPath);
  } catch {
    return null;
  }
}

async function drawFrontCard(ctx: CanvasRenderingContext2D, student: StudentRecord, offsetY = 0): Promise<void> {
  const W = 1012;
  const H = 638;
  const deptMeta =
    DEPARTMENTS.find((d) => d.code === student.department) ||
    DEPARTMENTS.find((d) => d.code === 'GEN') ||
    DEPARTMENTS[DEPARTMENTS.length - 1];

  ctx.save();
  ctx.translate(0, offsetY);

  // Parchment background
  ctx.fillStyle = '#FAF6EE';
  drawRoundedRect(ctx, 8, 8, W - 16, H - 16, 26);
  ctx.fill();

  // Outer gold border
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#C5933A';
  drawRoundedRect(ctx, 14, 14, W - 28, H - 28, 22);
  ctx.stroke();

  // Inner burgundy hairline
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#5C1616';
  drawRoundedRect(ctx, 24, 24, W - 48, H - 48, 16);
  ctx.stroke();

  // Burgundy header band
  ctx.fillStyle = '#5C1616';
  drawRoundedRect(ctx, 26, 26, W - 52, 148, 14);
  ctx.fill();

  // Gold separator ribbon under header
  ctx.fillStyle = '#D4A24C';
  ctx.fillRect(26, 170, W - 52, 6);

  // Crest emblem
  const crest = await loadCrestImage();
  if (crest) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(106, 100, 56, 0, Math.PI * 2);
    ctx.closePath();
    ctx.fillStyle = '#FAF6EE';
    ctx.fill();
    ctx.clip();
    ctx.drawImage(crest, 50, 44, 112, 112);
    ctx.restore();

    ctx.beginPath();
    ctx.arc(106, 100, 56, 0, Math.PI * 2);
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#D4A24C';
    ctx.stroke();
  }

  // Header text
  drawScriptText(
    ctx,
    'የደሴ ደብረ ቤቴል ቅድስት ሥላሴና ቅዱስ ገብርኤል ካቴድራል',
    182,
    72,
    24,
    true,
    '#FAF6EE',
    'left',
    780
  );
  drawScriptText(
    ctx,
    'ቤተ አብርሃም ሰንበት ት/ቤት — የአባልነት መታወቂያ ካርድ',
    182,
    112,
    21,
    true,
    '#E8C784',
    'left',
    780
  );
  drawScriptText(
    ctx,
    'Dessie Debre Betel Cathedral — Bete Abreham Sunday School · Official Member ID',
    182,
    146,
    16,
    false,
    '#F5E8CE',
    'left',
    780
  );

  // Student Photo frame
  const photoX = 56;
  const photoY = 208;
  const photoW = 240;
  const photoH = 295;

  ctx.fillStyle = '#EFE6D5';
  drawRoundedRect(ctx, photoX, photoY, photoW, photoH, 14);
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#C5933A';
  drawRoundedRect(ctx, photoX, photoY, photoW, photoH, 14);
  ctx.stroke();

  if (student.photoDataUrl) {
    try {
      const img = await loadImage(student.photoDataUrl);
      ctx.save();
      drawRoundedRect(ctx, photoX + 4, photoY + 4, photoW - 8, photoH - 8, 10);
      ctx.clip();
      const scale = Math.max((photoW - 8) / img.width, (photoH - 8) / img.height);
      const dw = img.width * scale;
      const dh = img.height * scale;
      const dx = photoX + (photoW - dw) / 2;
      const dy = photoY + (photoH - dh) / 2;
      ctx.drawImage(img, dx, dy, dw, dh);
      ctx.restore();
    } catch {
      drawScriptText(ctx, 'NO PHOTO', photoX + photoW / 2, photoY + photoH / 2, 18, true, '#6D4422', 'center');
    }
  }

  // ID Number box under photo
  ctx.fillStyle = '#5C1616';
  drawRoundedRect(ctx, photoX, 518, photoW, 58, 10);
  ctx.fill();
  drawScriptText(ctx, student.idNumber, photoX + photoW / 2, 555, 22, true, '#FAF6EE', 'center', photoW - 16);

  // Student metadata fields
  const infoX = 332;
  drawScriptText(ctx, 'ሙሉ ስም / Full Name', infoX, 230, 15, false, '#6D4422', 'left');
  drawScriptText(ctx, student.fullName, infoX, 266, 28, true, '#3D2314', 'left', 620);

  drawScriptText(ctx, 'የክርስትና ስም / Baptismal Name', infoX, 314, 15, false, '#6D4422', 'left');
  drawScriptText(ctx, student.baptismalName || '—', infoX, 346, 22, true, '#5C1616', 'left', 620);

  // Horizontal hairline
  ctx.fillStyle = '#D9C7A6';
  ctx.fillRect(infoX, 366, 616, 2);

  // Department badge line
  drawScriptText(ctx, 'ክፍል / Department', infoX, 398, 15, false, '#6D4422', 'left');
  drawScriptText(
    ctx,
    `${deptMeta.code} · ${deptMeta.nameAm} (${deptMeta.nameEn})`,
    infoX,
    432,
    22,
    true,
    '#5C1616',
    'left',
    620
  );

  // Grid row: Gender, Age, Education
  drawScriptText(ctx, 'ጾታ / Gender', infoX, 480, 14, false, '#6D4422', 'left');
  drawScriptText(
    ctx,
    student.gender === 'Female' ? 'ሴት / Female' : 'ወንድ / Male',
    infoX,
    508,
    19,
    true,
    '#3D2314',
    'left',
    180
  );

  drawScriptText(ctx, 'ዕድሜ / Age', infoX + 205, 480, 14, false, '#6D4422', 'left');
  drawScriptText(ctx, `${student.age}`, infoX + 205, 508, 19, true, '#3D2314', 'left', 100);

  drawScriptText(ctx, 'የትምህርት ደረጃ / Education', infoX + 330, 480, 14, false, '#6D4422', 'left');
  drawScriptText(ctx, student.educationLevel || '—', infoX + 330, 508, 19, true, '#3D2314', 'left', 280);

  // Footer strip on front
  ctx.fillStyle = '#EFE6D5';
  drawRoundedRect(ctx, infoX, 530, 616, 46, 8);
  ctx.fill();
  drawScriptText(
    ctx,
    `ሥራ / Occupation: ${student.occupation || '—'}   |   ሁኔታ / Status: ${student.status.toUpperCase()}`,
    infoX + 16,
    559,
    16,
    false,
    '#3D2314',
    'left',
    584
  );

  ctx.restore();
}

async function drawBackCard(ctx: CanvasRenderingContext2D, student: StudentRecord, offsetY = 0): Promise<void> {
  const W = 1012;
  const H = 638;

  ctx.save();
  ctx.translate(0, offsetY);

  // Parchment background
  ctx.fillStyle = '#FAF6EE';
  drawRoundedRect(ctx, 8, 8, W - 16, H - 16, 26);
  ctx.fill();

  ctx.lineWidth = 6;
  ctx.strokeStyle = '#C5933A';
  drawRoundedRect(ctx, 14, 14, W - 28, H - 28, 22);
  ctx.stroke();

  ctx.lineWidth = 2;
  ctx.strokeStyle = '#5C1616';
  drawRoundedRect(ctx, 24, 24, W - 48, H - 48, 16);
  ctx.stroke();

  // Top banner
  ctx.fillStyle = '#5C1616';
  drawRoundedRect(ctx, 26, 26, W - 52, 84, 14);
  ctx.fill();
  drawScriptText(
    ctx,
    'የአባልነት ማረጋገጫ እና የአደጋ ጊዜ መረጃ | Member Verification & Emergency Info',
    W / 2,
    78,
    20,
    true,
    '#FAF6EE',
    'center',
    W - 100
  );

  // QR Code Box
  const qrPayload = `BAB:${student.idNumber}:${student.id}`;
  const qrDataUrl = await QRCode.toDataURL(qrPayload, {
    width: 300,
    margin: 2,
    color: { dark: '#3D2314', light: '#FAF6EE' },
  });
  const qrImg = await loadImage(qrDataUrl);

  ctx.fillStyle = '#FFFFFF';
  drawRoundedRect(ctx, 64, 150, 290, 290, 16);
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#C5933A';
  drawRoundedRect(ctx, 64, 150, 290, 290, 16);
  ctx.stroke();
  ctx.drawImage(qrImg, 79, 165, 260, 260);

  drawScriptText(ctx, 'ለመገኘት መመዝገቢያ (QR Check-In)', 209, 474, 16, true, '#5C1616', 'center', 280);
  drawScriptText(ctx, student.idNumber, 209, 504, 18, true, '#3D2314', 'center', 280);

  // Right-column details
  const rx = 396;
  drawScriptText(ctx, 'የተረጋገጠ ስልክ / Verified Phone', rx, 174, 15, false, '#6D4422', 'left');
  drawScriptText(ctx, student.phone || '—', rx, 204, 22, true, '#3D2314', 'left', 540);

  drawScriptText(ctx, 'የአደጋ ጊዜ ተጠሪ / Emergency Contact', rx, 250, 15, false, '#6D4422', 'left');
  drawScriptText(ctx, student.emergencyContact || '—', rx, 280, 21, true, '#5C1616', 'left', 540);

  drawScriptText(ctx, 'ያጸደቀው / Approved By', rx, 326, 15, false, '#6D4422', 'left');
  drawScriptText(
    ctx,
    student.approvedBy || (student.status === 'approved' ? 'Bete Abreham Admin' : 'Pending Approval'),
    rx,
    354,
    20,
    true,
    '#5C1616',
    'left',
    540
  );

  ctx.fillStyle = '#D9C7A6';
  ctx.fillRect(rx, 374, 540, 2);

  drawScriptText(
    ctx,
    'ይህ መታወቂያ የደሴ ደብረ ቤቴል ቅድስት ሥላሴና ቅዱስ ገብርኤል ካቴድራል',
    rx,
    406,
    16,
    false,
    '#3D2314',
    'left',
    540
  );
  drawScriptText(
    ctx,
    'ቤተ አብርሃም ሰንበት ት/ቤት ንብረት ነው። ቢጠፋ እባክዎ ወደ ጽ/ቤቱ ይመልሱ።',
    rx,
    434,
    16,
    false,
    '#3D2314',
    'left',
    540
  );
  drawScriptText(
    ctx,
    'Property of Bete Abreham Sunday School, Dessie, South Wollo Diocese.',
    rx,
    464,
    14,
    false,
    '#6D4422',
    'left',
    540
  );

  // Telegram footer bar
  ctx.fillStyle = '#EFE6D5';
  drawRoundedRect(ctx, rx, 488, 540, 86, 12);
  ctx.fill();
  drawScriptText(ctx, 'Official Channel: https://t.me/beteabrhamss', rx + 20, 522, 16, true, '#5C1616', 'left', 500);
  drawScriptText(ctx, 'Registration Bot: @BeteAbrehamRegistrationBot', rx + 20, 554, 15, false, '#3D2314', 'left', 500);

  ctx.restore();
}

export async function generateStudentIdCardPng(
  student: StudentRecord,
  side: 'front' | 'back' | 'combined' = 'combined'
): Promise<Buffer> {
  ensureFontsRegistered();

  if (side === 'front') {
    const canvas = createCanvas(1012, 638);
    const ctx = canvas.getContext('2d');
    await drawFrontCard(ctx, student, 0);
    return canvas.toBuffer('image/png');
  }

  if (side === 'back') {
    const canvas = createCanvas(1012, 638);
    const ctx = canvas.getContext('2d');
    await drawBackCard(ctx, student, 0);
    return canvas.toBuffer('image/png');
  }

  const canvas = createCanvas(1012, 1308);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#F2E9D8';
  ctx.fillRect(0, 0, 1012, 1308);
  await drawFrontCard(ctx, student, 0);
  await drawBackCard(ctx, student, 670);
  return canvas.toBuffer('image/png');
}

export async function compressPhotoBufferToDataUrl(buffer: Buffer): Promise<string> {
  const img = await loadImage(buffer);
  const maxDim = 480;
  const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));

  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0, w, h);
  const jpegBuffer = canvas.toBuffer('image/jpeg', { quality: 0.82 });
  return `data:image/jpeg;base64,${jpegBuffer.toString('base64')}`;
}
