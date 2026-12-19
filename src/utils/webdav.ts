import { Capacitor, CapacitorHttp } from '@capacitor/core';
import type { AppState, WebDavConfig } from '../types';

function encodeBasicAuth(username: string, password: string): string {
  const raw = `${username}:${password}`;
  const bytes = new TextEncoder().encode(raw);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return `Basic ${btoa(binary)}`;
}

function buildTargetUrl(config: WebDavConfig): string {
  const base = config.url.trim().replace(/\/+$/, '');
  const path = config.remotePath.trim().replace(/^\/+/, '');
  return `${base}/${path}`;
}

function buildParentDirUrl(config: WebDavConfig): string | null {
  const full = buildTargetUrl(config);
  const lastSlash = full.lastIndexOf('/');
  if (lastSlash <= 8) return null;
  return full.slice(0, lastSlash);
}

async function davRequest(
  method: string,
  url: string,
  headers: Record<string, string>,
  data?: string
): Promise<{ status: number; body: string }> {
  if (Capacitor.isNativePlatform()) {
    const res = await CapacitorHttp.request({
      method,
      url,
      headers,
      data,
    });
    const body = typeof res.data === 'string' ? res.data : JSON.stringify(res.data ?? '');
    return { status: res.status, body };
  }

  const res = await fetch(url, {
    method,
    headers,
    body: data,
  });
  const body = await res.text();
  return { status: res.status, body };
}

function formatDavError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (!Capacitor.isNativePlatform() && /failed to fetch|network|cors/i.test(msg)) {
    return '浏览器预览环境受 CORS 跨域限制，打包安装为 Android APK 后将通过原生网络通道直连坚果云/WebDAV。';
  }
  return msg;
}

export async function testWebDavConnection(config: WebDavConfig): Promise<{ ok: boolean; message: string }> {
  if (!config.url.trim() || !config.username.trim() || !config.password.trim()) {
    return { ok: false, message: '请填写完整的服务器地址、账号和应用密码' };
  }
  try {
    const base = config.url.trim().replace(/\/+$/, '') + '/';
    const res = await davRequest('PROPFIND', base, {
      Authorization: encodeBasicAuth(config.username, config.password),
      Depth: '0',
    });
    if (res.status >= 200 && res.status < 300) {
      return { ok: true, message: '连接成功！服务器响应正常' };
    }
    if (res.status === 401 || res.status === 403) {
      return { ok: false, message: `认证失败 (HTTP ${res.status})，请检查账号或坚果云应用授权码` };
    }
    return { ok: false, message: `服务器返回状态码 HTTP ${res.status}` };
  } catch (err) {
    return { ok: false, message: formatDavError(err) };
  }
}

export async function uploadWebDavBackup(
  config: WebDavConfig,
  state: AppState
): Promise<{ ok: boolean; message: string }> {
  if (!config.url.trim() || !config.username.trim() || !config.password.trim()) {
    return { ok: false, message: '请先配置 WebDAV 服务器账号与密码' };
  }
  const auth = encodeBasicAuth(config.username, config.password);
  try {
    const parentUrl = buildParentDirUrl(config);
    if (parentUrl) {
      // Ensure folder exists (405/301/201 are all fine)
      try {
        await davRequest('MKCOL', parentUrl, { Authorization: auth });
      } catch {
        // Ignore if already exists
      }
    }

    const targetUrl = buildTargetUrl(config);
    const payload = JSON.stringify(state, null, 2);
    const res = await davRequest(
      'PUT',
      targetUrl,
      {
        Authorization: auth,
        'Content-Type': 'application/json; charset=utf-8',
      },
      payload
    );

    if (res.status >= 200 && res.status < 300) {
      return { ok: true, message: '已成功备份到 WebDAV 云端！' };
    }
    return { ok: false, message: `上传失败 (HTTP ${res.status})` };
  } catch (err) {
    return { ok: false, message: formatDavError(err) };
  }
}

export async function downloadWebDavBackup(
  config: WebDavConfig
): Promise<{ ok: boolean; data?: AppState; message: string }> {
  if (!config.url.trim() || !config.username.trim() || !config.password.trim()) {
    return { ok: false, message: '请先配置 WebDAV 服务器账号与密码' };
  }
  const auth = encodeBasicAuth(config.username, config.password);
  try {
    const targetUrl = buildTargetUrl(config);
    const res = await davRequest('GET', targetUrl, { Authorization: auth });
    if (res.status === 404) {
      return { ok: false, message: '云端尚无备份文件，请先执行一次上传备份' };
    }
    if (res.status < 200 || res.status >= 300) {
      return { ok: false, message: `下载失败 (HTTP ${res.status})` };
    }
    const parsed = JSON.parse(res.body) as AppState;
    if (!parsed || !Array.isArray(parsed.transactions) || !Array.isArray(parsed.categories)) {
      return { ok: false, message: '云端备份文件格式无效' };
    }
    return { ok: true, data: parsed, message: '已成功拉取云端备份！' };
  } catch (err) {
    return { ok: false, message: formatDavError(err) };
  }
}
