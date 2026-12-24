import { smartDecrypt, xorBytes, xorObfuscate } from '../lib/crypto';

const ENTRY = 'blog_vault_v1.json';
/** Bốn byte đầu của file kho nén trước rồi mới xáo ("PVZ3"). */
const PACKED = [0x50, 0x56, 0x5a, 0x33];
const startsWith = (data: Uint8Array, mark: readonly number[]) => mark.every((byte, index) => data[index] === byte);

async function unzip(data: Uint8Array) {
    const { default: JSZip } = await import('jszip');
    const file = (await JSZip.loadAsync(data)).file(ENTRY);
    if (!file) throw new Error('Không tìm thấy dữ liệu trong bản nén');
    return file.async('uint8array');
}

/**
 * Đóng gói kho để phát hành. Nén trước rồi mới xáo: chữ đã xáo thì gần như không nén được nữa.
 * Mở thử lại ngay, không khớp từng chữ thì dùng kiểu cũ không nén.
 */
export async function packBlogSnapshot(records: unknown[]) {
    const json = JSON.stringify(records);
    try {
        const { default: JSZip } = await import('jszip');
        const zip = new JSZip();
        zip.file(ENTRY, json);
        const packed = xorBytes(await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' }));
        if (new TextDecoder().decode(await unzip(xorBytes(packed))) !== json) throw new Error('Bản nén không khớp bản gốc');
        return { blob: new Blob([new Uint8Array(PACKED), packed], { type: 'application/octet-stream' }), name: 'blog_vault_v3.bin' };
    } catch (error) {
        console.warn('[Blog] Không nén được kho, dùng kiểu cũ:', error);
    }
    return { blob: new Blob([xorObfuscate(json)], { type: 'application/json' }), name: ENTRY };
}

/** Mở được cả ba kiểu file kho từng phát hành: nén rồi xáo, xáo rồi nén (zip), và không nén. */
export async function unpackBlogSnapshot(buffer: Uint8Array): Promise<unknown> {
    if (startsWith(buffer, PACKED)) return JSON.parse(new TextDecoder().decode(await unzip(xorBytes(buffer.subarray(PACKED.length)))));
    if (startsWith(buffer, [0x50, 0x4b, 0x03, 0x04])) return JSON.parse(await smartDecrypt(await unzip(buffer)));
    return JSON.parse(await smartDecrypt(buffer));
}
