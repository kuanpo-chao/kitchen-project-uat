export function createApiClient({ origin = '', fetcher = fetch, pause = ms => new Promise(resolve => setTimeout(resolve, ms)), onReconnect = () => {} } = {}) {
  let sessionToken = '';
  async function request(path, data, policy = {}) {
    const headers = data === undefined ? {} : { 'Content-Type': 'application/json' };
    if (sessionToken) headers.Authorization = `Bearer ${sessionToken}`;
    const options = { headers, ...(data === undefined ? {} : { method: 'POST', body: JSON.stringify(data) }), ...(origin ? { credentials: 'omit' } : {}) };
    // Retry reads only. A failed POST may already have created an AI job.
    const attempts = data === undefined ? (policy.attempts ?? 6) : 1;
    for (let attempt = 0; attempt < attempts; attempt++) {
      let response;
      let value;
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), policy.timeoutMs ?? 20000);
        try {
          response = await fetcher(`${origin}/api/${path}`, { ...options, signal: controller.signal });
          clearTimeout(timer);
          const bodyTimer = setTimeout(() => controller.abort(), 90000);
          let raw;
          try { raw = await response.text(); }
          finally { clearTimeout(bodyTimer); }
          try { value = JSON.parse(raw); }
          catch { throw new Error('Invalid gateway response'); }
        } finally { clearTimeout(timer); }
      } catch {
        if (attempt + 1 < attempts) {
          onReconnect(true);
          await pause(Math.min(8000, 1500 * (attempt + 1)));
          continue;
        }
        onReconnect(false);
        throw Object.assign(new Error(data === undefined
          ? '與模擬服務的連線持續中斷。後端任務可能仍在進行，請保留此頁面並點選「重新連線」。'
          : '送出請求時連線中斷，無法確認是否已受理。請點選「重新連線」確認進度，避免重複送出。'), { retryable: true });
      }
      onReconnect(false);
      if (!response.ok) throw new Error(value.error || '目前無法完成，請重試。');
      if (value.sessionToken) sessionToken = value.sessionToken;
      return value;
    }
  }
  return request;
}
