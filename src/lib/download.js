// 跨端统一文件与图片导出工具：
// - 网页端：保持标准 Blob / DataURL <a> 下载逻辑
// - 安卓原生（Capacitor）：写入 Cache 目录后唤起系统分享面板（可保存到本地或发送到微信/文件传输助手）
import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

function sanitizeFilename(name) {
  return String(name || 'export')
    .replace(/[\\/:*?"<>|]/g, '_')
    .trim();
}

function isUserCanceled(err) {
  const msg = String(err?.message || err || '');
  return /cancel|dismiss/i.test(msg);
}

async function shareNativeFile({ path, title, dialogTitle }) {
  try {
    await Share.share({
      title,
      files: [path],
      dialogTitle,
    });
    return { native: true, canceled: false };
  } catch (err) {
    if (isUserCanceled(err)) {
      return { native: true, canceled: true };
    }
    throw err;
  }
}

export function downloadBlob(filename, blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return { native: false, canceled: false };
}

/** 导出文本文件（JSON 备份 / CSV 表格） */
export async function downloadText(filename, text, mime = 'text/plain;charset=utf-8') {
  const safeName = sanitizeFilename(filename);
  if (!Capacitor.isNativePlatform()) {
    return downloadBlob(safeName, new Blob([text], { type: mime }));
  }
  // 文本必须显式传 Encoding.UTF8，否则原生层会按 Base64 解码报错
  const written = await Filesystem.writeFile({
    path: safeName,
    data: text,
    directory: Directory.Cache,
    encoding: Encoding.UTF8,
    recursive: true,
  });
  return shareNativeFile({
    path: written.uri,
    title: safeName,
    dialogTitle: '保存或分享文件',
  });
}

/** 导出 DataURL 图片（ECharts 高清 PNG Base64） */
export async function downloadDataUrl(filename, dataUrl) {
  const safeName = sanitizeFilename(filename);
  if (!Capacitor.isNativePlatform()) {
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = safeName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    return { native: false, canceled: false };
  }
  const base64Data = String(dataUrl || '').replace(/^data:[^;]+;base64,/i, '');
  // 图片二进制不传 encoding，让原生层按 Base64 解码写入真实 PNG
  const written = await Filesystem.writeFile({
    path: safeName,
    data: base64Data,
    directory: Directory.Cache,
    recursive: true,
  });
  return shareNativeFile({
    path: written.uri,
    title: safeName,
    dialogTitle: '保存或分享图表图片',
  });
}
