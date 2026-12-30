/** Bỏ những kí tự không được dùng trong tên file, thư mục. */
export const safeName = (name: string) => name.normalize('NFC').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/\.+$/, '') || 'file';

/** Nén nhiều file thành một file .zip; `path` có thể kèm tên thư mục. File Word vốn đã nén nên chỉ gói lại, không nén thêm. */
export async function zipFiles(files: readonly { path: string; blob: Blob }[]): Promise<Blob> {
    const { default: JSZip } = await import('jszip');
    const zip = new JSZip();
    for (const { path, blob } of files) zip.file(path, await blob.arrayBuffer());
    return zip.generateAsync({ type: 'blob', compression: 'STORE', mimeType: 'application/zip' });
}

/** Tải một file về máy; `extension` gồm cả dấu chấm. */
export function saveFile(blob: Blob, name: string, extension: string) {
    const url = URL.createObjectURL(blob);
    const link = Object.assign(document.createElement('a'), { href: url, download: safeName(name) + extension });
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
