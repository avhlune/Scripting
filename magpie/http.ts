import { fetch } from "scripting"

/** 带硬超时的 fetch：Promise.race + 定时器，结束后清理 */
export async function fetchWithTimeout(url: string, opts: any = {}, ms = 4000): Promise<any> {
  let timer: any = null
  const merged = { ...opts, timeout: Math.max(1, Math.ceil(ms / 1000)) }
  try {
    return await Promise.race([
      fetch(url, merged),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("timeout")), ms)
      }),
    ])
  } finally {
    if (timer !== null) clearTimeout(timer)
  }
}
