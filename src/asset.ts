// The portable build inlines sample assets. Keep only stable paths in local drafts.
export const asset = (path: string) =>
  path.startsWith('/')
    ? ((window as Window & { yuezhiFiles?: Record<string, string> }).yuezhiFiles?.[path] ?? path)
    : path

// A data URL stores the file bytes verbatim, including animation and transparency.
export function asDataURL(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.onabort = () => reject(new Error('图片读取已取消'))
    reader.readAsDataURL(file)
  })
}
