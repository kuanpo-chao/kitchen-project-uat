const signature = [137, 80, 78, 71, 13, 10, 26, 10];
const keyword = 'KitchenProject';
const encoder = new TextEncoder();
const decoder = new TextDecoder();
export const approvedTerms = '本圖為AI生成模擬，僅供參考，非施工或交付依據；規格、色澤以實品為準。廚房計畫Kitchen Project保留品牌、商標及素材依法享有之著作權等權利，未經授權不得擅用或移除品牌標示。';

export function wrapText(text, maxWidth, measure) {
  const lines = [];
  let line = '';
  const tokens = text.match(/[A-Za-z]+(?: [A-Za-z]+)*|[^\r\n]/gu) || [];
  for (const token of tokens) {
    const units = measure(token) > maxWidth ? Array.from(token) : [token];
    for (const unit of units) {
      if (line && measure(line + unit) > maxWidth) { lines.push(line); line = ''; }
      line += unit;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function chunks(bytes) {
  if (bytes.length < 20 || signature.some((value, i) => bytes[i] !== value)) return [];
  const result = [];
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let offset = 8; offset + 12 <= bytes.length;) {
    const size = view.getUint32(offset);
    if (size > bytes.length - offset - 12) return [];
    const type = decoder.decode(bytes.subarray(offset + 4, offset + 8));
    result.push({ type, data: bytes.subarray(offset + 8, offset + 8 + size), raw: bytes.subarray(offset, offset + size + 12) });
    offset += size + 12;
    if (type === 'IEND') break;
  }
  return result;
}

function isMarker(chunk) {
  return chunk.type === 'tEXt' && chunk.data.length < 4096 && decoder.decode(chunk.data).startsWith(keyword + '\0');
}

export function contentHeight(bytes, width, height) {
  const marker = chunks(bytes).find(isMarker);
  if (!marker) return height;
  try {
    const meta = JSON.parse(decoder.decode(marker.data).slice(keyword.length + 1));
    return meta.kind === 'simulation-export' && meta.version === 1 && meta.width === width
      && Number.isInteger(meta.height) && meta.height > 0 && meta.height <= height
      ? meta.height : height;
  } catch { return height; }
}

function textChunk(data) {
  const type = encoder.encode('tEXt');
  const result = new Uint8Array(data.length + 12);
  const view = new DataView(result.buffer);
  view.setUint32(0, data.length);
  result.set(type, 4); result.set(data, 8);
  let crc = 0xffffffff;
  for (const value of result.subarray(4, result.length - 4)) {
    crc ^= value;
    for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
  }
  view.setUint32(result.length - 4, (crc ^ 0xffffffff) >>> 0);
  return result;
}

export async function tagExport(blob, width, height) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const parts = chunks(bytes);
  if (!parts.some(part => part.type === 'IEND')) throw new Error('無法完成 PNG 圖片匯出。');
  const marker = textChunk(encoder.encode(keyword + '\0' + JSON.stringify({ kind: 'simulation-export', version: 1, width, height })));
  const output = [bytes.subarray(0, 8)];
  for (const part of parts) {
    if (isMarker(part)) continue;
    if (part.type === 'IEND') output.push(marker);
    output.push(part.raw);
  }
  return new Blob(output, { type: 'image/png' });
}
