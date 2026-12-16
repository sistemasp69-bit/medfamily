export type DecodedDicom = {
  width: number;
  height: number;
  rgba: Uint8ClampedArray;
  transferSyntax: string;
  photometric: string;
};

type ElementHeader = {
  group: number;
  element: number;
  vr: string;
  valueOffset: number;
  length: number;
};

const LONG_VR = new Set(['OB', 'OD', 'OF', 'OL', 'OV', 'OW', 'SQ', 'UC', 'UR', 'UT', 'UN']);
const tag = (group: number, element: number) => `${group.toString(16).padStart(4, '0')},${element.toString(16).padStart(4, '0')}`;

function header(view: DataView, offset: number, explicit: boolean): ElementHeader {
  if (offset + 8 > view.byteLength) throw new Error('El archivo DICOM está incompleto.');
  const group = view.getUint16(offset, true);
  const element = view.getUint16(offset + 2, true);
  if (explicit) {
    const vr = String.fromCharCode(view.getUint8(offset + 4), view.getUint8(offset + 5));
    if (!/^[A-Z]{2}$/.test(vr)) throw new Error('Estructura DICOM no reconocida.');
    if (LONG_VR.has(vr)) {
      if (offset + 12 > view.byteLength) throw new Error('Cabecera DICOM incompleta.');
      return { group, element, vr, valueOffset: offset + 12, length: view.getUint32(offset + 8, true) };
    }
    return { group, element, vr, valueOffset: offset + 8, length: view.getUint16(offset + 6, true) };
  }
  return { group, element, vr: '', valueOffset: offset + 8, length: view.getUint32(offset + 4, true) };
}

function textValue(bytes: Uint8Array): string {
  return new TextDecoder('ascii').decode(bytes).replace(/[\0 ]+$/g, '').trim();
}

function numberValue(bytes: Uint8Array, view: DataView, vr: string): number {
  if (vr === 'US' && bytes.length >= 2) return view.getUint16(0, true);
  if (vr === 'SS' && bytes.length >= 2) return view.getInt16(0, true);
  const parsed = Number.parseFloat(textValue(bytes).split('\\')[0]);
  return Number.isFinite(parsed) ? parsed : NaN;
}

/**
 * Lightweight browser viewer for classic, uncompressed DICOM images.
 * Compressed transfer syntaxes, multiframe objects and color images are rejected
 * explicitly rather than rendered incorrectly.
 */
export function decodeDicom(buffer: ArrayBuffer): DecodedDicom {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  let offset = bytes.length >= 132 && textValue(bytes.subarray(128, 132)) === 'DICM' ? 132 : 0;
  let transferSyntax = '1.2.840.10008.1.2';

  // File Meta Information is always Explicit VR Little Endian.
  while (offset + 8 <= view.byteLength) {
    const group = view.getUint16(offset, true);
    if (group !== 0x0002) break;
    const item = header(view, offset, true);
    if (item.length === 0xffffffff || item.valueOffset + item.length > view.byteLength) throw new Error('Metadatos DICOM inválidos.');
    if (item.group === 0x0002 && item.element === 0x0010) {
      transferSyntax = textValue(bytes.subarray(item.valueOffset, item.valueOffset + item.length));
    }
    offset = item.valueOffset + item.length;
  }

  const explicit = transferSyntax !== '1.2.840.10008.1.2';
  if (!['1.2.840.10008.1.2', '1.2.840.10008.1.2.1'].includes(transferSyntax)) {
    throw new Error('Este visor admite DICOM sin compresión (Implicit/Explicit VR Little Endian). El archivo usa una compresión o sintaxis no compatible.');
  }

  const values = new Map<string, { value: number; text: string; vr: string }>();
  let pixelOffset = -1;
  let pixelLength = 0;
  let pixelVr = '';
  while (offset + 8 <= view.byteLength) {
    const item = header(view, offset, explicit);
    if (item.length === 0xffffffff) throw new Error('El DICOM contiene secuencias de longitud indefinida que este visor ligero no procesa.');
    if (item.valueOffset + item.length > view.byteLength) throw new Error('El archivo DICOM termina antes de completar sus datos.');
    if (item.group === 0x7fe0 && item.element === 0x0010) {
      pixelOffset = item.valueOffset;
      pixelLength = item.length;
      pixelVr = item.vr;
      break;
    }
    const key = tag(item.group, item.element);
    const raw = bytes.subarray(item.valueOffset, item.valueOffset + item.length);
    const rawView = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
    const implicitUsTags = new Set(['0028,0002', '0028,0010', '0028,0011', '0028,0100', '0028,0101', '0028,0102', '0028,0103']);
    const value = !explicit && implicitUsTags.has(key) && raw.length >= 2 ? rawView.getUint16(0, true) : numberValue(raw, rawView, item.vr);
    values.set(key, { value, text: textValue(raw), vr: item.vr });
    offset = item.valueOffset + item.length;
  }

  if (pixelOffset < 0) throw new Error('No se encontró Pixel Data (7FE0,0010).');
  const get = (key: string, fallback = NaN) => values.get(key)?.value ?? fallback;
  const getText = (key: string, fallback = '') => values.get(key)?.text ?? fallback;
  const height = get('0028,0010');
  const width = get('0028,0011');
  const samples = get('0028,0002', 1);
  const bitsAllocated = get('0028,0100');
  const bitsStored = get('0028,0101', bitsAllocated);
  const highBit = get('0028,0102', bitsStored - 1);
  const signed = get('0028,0103', 0) === 1;
  const photometric = getText('0028,0004', 'MONOCHROME2').toUpperCase();
  const frames = Number.parseInt(getText('0028,0008', '1'), 10) || 1;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width * height > 16_000_000) throw new Error('Dimensiones DICOM ausentes o fuera del límite de seguridad.');
  if (samples !== 1 || !['MONOCHROME1', 'MONOCHROME2'].includes(photometric)) throw new Error('El visor ligero admite imágenes monocromáticas de un canal.');
  if (![8, 16].includes(bitsAllocated) || bitsStored < 1 || bitsStored > bitsAllocated || highBit >= bitsAllocated) throw new Error('Profundidad de píxel DICOM no compatible.');
  if (frames > 1) throw new Error('Este visor muestra imágenes DICOM de un solo fotograma.');
  const bytesPerPixel = bitsAllocated / 8;
  if (pixelLength < width * height * bytesPerPixel) throw new Error('Pixel Data está incompleto.');

  const shift = highBit + 1 - bitsStored;
  if (shift < 0) throw new Error('La posición de Bits Stored / High Bit no es válida.');
  const mask = (1 << bitsStored) - 1;
  const samplesOut = new Float64Array(width * height);
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < samplesOut.length; i++) {
    let raw = bitsAllocated === 8 ? view.getUint8(pixelOffset + i) : view.getUint16(pixelOffset + i * 2, true);
    raw = (raw >>> shift) & mask;
    let value = signed && (raw & (1 << (bitsStored - 1))) ? raw - (1 << bitsStored) : raw;
    samplesOut[i] = value;
    min = Math.min(min, value);
    max = Math.max(max, value);
  }

  const centerText = getText('0028,1050');
  const widthText = getText('0028,1051');
  const center = Number.parseFloat(centerText.split('\\')[0]);
  const windowWidth = Number.parseFloat(widthText.split('\\')[0]);
  const hasWindow = Number.isFinite(center) && Number.isFinite(windowWidth) && windowWidth > 1;
  const low = hasWindow ? center - 0.5 - (windowWidth - 1) / 2 : min;
  const high = hasWindow ? center - 0.5 + (windowWidth - 1) / 2 : max;
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < samplesOut.length; i++) {
    let gray: number;
    if (high <= low) gray = samplesOut[i] > low ? 255 : 0;
    else gray = Math.max(0, Math.min(255, Math.round(((samplesOut[i] - low) / (high - low)) * 255)));
    if (photometric === 'MONOCHROME1') gray = 255 - gray;
    const p = i * 4;
    rgba[p] = gray;
    rgba[p + 1] = gray;
    rgba[p + 2] = gray;
    rgba[p + 3] = 255;
  }
  return { width, height, rgba, transferSyntax, photometric };
}
