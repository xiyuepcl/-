// OpenAI / DeepSeek 兼容接口客户端：URL 清洗、精准错误诊断、动态 System Prompt、JSON 模式降级重试与容错回填。
import { DEFAULT_AI_CONFIG } from '../store/aiConfigStore';
import { isValidDateStr, todayStr } from './id';

const BALANCE_RE = /insufficient[_\s-]?(balance|quota)|余额|欠费|额度|balance|quota|arrears|billing/i;
const AUTH_RE = /invalid[_\s-]?api[_\s-]?key|unauthorized|authentication|incorrect api key|invalid token|密钥/i;

/** 清洗 Base URL 末尾多余斜杠并安全拼接 /chat/completions */
export function normalizeBaseUrl(rawUrl) {
  const cleaned = String(rawUrl ?? '').trim().replace(/\/+$/, '');
  const base = cleaned || DEFAULT_AI_CONFIG.baseUrl;
  if (/\/chat\/completions$/i.test(base)) return base;
  return `${base}/chat/completions`;
}

/** 清洗 API Key 首尾空白及用户可能误粘的 Bearer 前缀 */
export function normalizeApiKey(rawKey) {
  return String(rawKey ?? '')
    .trim()
    .replace(/^Bearer\s+/i, '')
    .trim();
}

export class AiClientError extends Error {
  constructor(kind, message, status = null) {
    super(message);
    this.name = 'AiClientError';
    this.kind = kind;
    this.status = status;
  }
}

/** 精准区分：API Key 无效 / 账户余额不足 / 网络超时 / 浏览器跨域 CORS 拦截 */
export function classifyAiError({ err, status, bodyText, bodyJson, timedOut, timeoutSec }) {
  if (timedOut) {
    return {
      kind: 'timeout',
      message: `请求超时（超过 ${timeoutSec} 秒未响应），请检查网络连接或接口地址是否可达。`,
    };
  }

  const errMsg = bodyJson?.error?.message || bodyJson?.message || '';
  const errCode = bodyJson?.error?.code || bodyJson?.error?.type || '';
  const combined = `${errCode} ${errMsg} ${bodyText || ''}`;

  if (status === 402 || BALANCE_RE.test(combined)) {
    return {
      kind: 'balance',
      message: '账户余额或可用额度不足，请前往服务商后台检查账户余额或充值。',
    };
  }

  if (status === 401 || (status === 403 && !BALANCE_RE.test(combined)) || AUTH_RE.test(combined)) {
    return {
      kind: 'auth',
      message: 'API Key 无效或未授权，请核对密钥是否填写完整、正确且未过期。',
    };
  }

  if (status === 429) {
    return {
      kind: 'rate_limit',
      message: '请求过于频繁触发接口限流（HTTP 429），请稍后再试。',
    };
  }

  if (!status && err instanceof TypeError) {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return {
        kind: 'network',
        message: '当前设备处于离线状态，请检查网络连接。',
      };
    }
    return {
      kind: 'cors',
      message:
        '请求被浏览器跨域（CORS）拦截或接口地址无法连接：请确认该 API Base URL 支持浏览器跨域直连（DeepSeek 官方接口支持直连），并检查地址拼写与网络代理。',
    };
  }

  if (status === 404 || /model[_\s-]?not[_\s-]?found/i.test(combined)) {
    return {
      kind: 'not_found',
      message: `接口路径或模型名称不存在（HTTP ${status ?? '404'}），请检查 API Base URL 与模型名称。`,
    };
  }

  if (status) {
    const detail = errMsg ? `：${errMsg}` : '';
    return {
      kind: 'http',
      message: `接口返回错误（HTTP ${status}）${detail}`,
    };
  }

  return {
    kind: 'unknown',
    message: err?.message || '请求失败，请稍后重试。',
  };
}

async function callChatCompletions({ endpoint, apiKey, body, timeoutSec }) {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutSec * 1000);

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    const bodyText = await res.text();
    let bodyJson = null;
    try {
      bodyJson = bodyText ? JSON.parse(bodyText) : null;
    } catch {
      bodyJson = null;
    }

    if (!res.ok) {
      const info = classifyAiError({ status: res.status, bodyText, bodyJson });
      throw new AiClientError(info.kind, info.message, res.status);
    }

    return bodyJson ?? {};
  } catch (err) {
    if (err instanceof AiClientError) throw err;
    const info = classifyAiError({ err, timedOut, timeoutSec });
    throw new AiClientError(info.kind, info.message);
  } finally {
    clearTimeout(timer);
  }
}

/** 发送极简测试请求验证连通性与密钥状态 */
export async function testAiConnection({ baseUrl, model, apiKey }) {
  const key = normalizeApiKey(apiKey);
  if (!key) {
    throw new AiClientError('auth', '请先填写 API Key');
  }
  const endpoint = normalizeBaseUrl(baseUrl);
  const modelName = String(model ?? '').trim() || DEFAULT_AI_CONFIG.model;
  const start = performance.now();

  const data = await callChatCompletions({
    endpoint,
    apiKey: key,
    timeoutSec: 15,
    body: {
      model: modelName,
      messages: [{ role: 'user', content: 'ping' }],
      max_tokens: 4,
      temperature: 0,
    },
  });

  return {
    ok: true,
    latencyMs: Math.round(performance.now() - start),
    model: data?.model || modelName,
    endpoint,
  };
}

/** 动态组装 System Prompt（显式包含英文 JSON，满足 DeepSeek/OpenAI response_format 校验） */
export function buildExamParserSystemPrompt(subjects, today = todayStr()) {
  const subjectLines = subjects
    .map(
      (s) =>
        `- id: "${s.id}", name: "${s.name}", defaultFullMark: ${s.fullMark}, scaled: ${s.scaled ? 'true（赋分制）' : 'false（非赋分制）'}`,
    )
    .join('\n');

  return `You are an exam score parser for a Chinese student grade tracker.
You MUST output a single valid JSON object only, with no markdown fences and no extra commentary.

Today's local date is: ${today}

Current subject list (MUST match using the exact subject id as the key in "scores"):
${subjectLines}

Output JSON schema:
{
  "name": string | null,
  "date": string, // STRICT YYYY-MM-DD format; if the text does NOT mention a date, use "${today}"
  "type": "major" | "weekly" | "quiz" | null,
  "totalRanks": {
    "classRank": number | null,
    "gradeRank": number | null
  },
  "scores": {
    "<subject_id>": {
      "rawScore": number | null,
      "scaledScore": number | null,
      "classRank": number | null,
      "gradeRank": number | null,
      "fullMark": number | null
    }
  },
  "note": string | null
}

Strict rules:
1. "scores" keys MUST be exact subject ids from the list above. Omit subjects not mentioned in the input text.
2. For subjects with scaled: true (赋分制):
   - Strictly distinguish rawScore (原始分/卷面分) and scaledScore (等级赋分).
   - If both scores are provided, fill both accurately.
   - If only raw/paper score is explicitly indicated, set rawScore and set scaledScore to null.
   - If only one final/scaled score is given without saying it is raw, set scaledScore and set rawScore to null.
3. For subjects with scaled: false (非赋分制):
   - Always put the score in rawScore and set scaledScore to null.
4. Set fullMark only when the input explicitly states a custom full mark for this exam (e.g. "物理小测满分80考了72" -> fullMark: 80); otherwise null.
5. Extract the exam title/name into "name" when mentioned (e.g. "高二下3月联考" -> name: "高二下3月联考", "第12周周测" -> name: "第12周周测"); otherwise null.
6. Map exam type: 大考/月考/期中/期末/模考/联考 -> "major"; 周测/周考 -> "weekly"; 小测/随堂测/测验 -> "quiz"; unspecified -> null.
7. "date" MUST be strictly "YYYY-MM-DD". If the text does not mention any date, set "date" to "${today}".
8. Extract concise post-exam reflections or mistake summaries into "note" if present; otherwise null.
9. Never invent or guess numbers. Any field not mentioned MUST be null.
10. Respond with pure JSON only.`;
}

/** 剥离思维链标签与 Markdown 代码块围栏，容错提取最外层 JSON 对象 */
export function extractJsonObject(rawContent) {
  let text = String(rawContent ?? '').trim();
  if (!text) throw new Error('模型返回内容为空');

  // 兼容推理模型（如 deepseek-reasoner）输出的 <think>...</think>
  text = text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();

  // 优先剥离 ```json ... ``` 或 ``` ... ``` 代码块围栏
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fenced) text = fenced[1].trim();

  const tryParse = (candidate) => {
    try {
      const obj = JSON.parse(candidate);
      if (obj && typeof obj === 'object' && !Array.isArray(obj)) return obj;
      return null;
    } catch {
      // 容错移除对象/数组末尾多余逗号
      const fixed = candidate.replace(/,\s*([}\]])/g, '$1');
      try {
        const obj = JSON.parse(fixed);
        if (obj && typeof obj === 'object' && !Array.isArray(obj)) return obj;
        return null;
      } catch {
        return null;
      }
    }
  };

  const direct = tryParse(text);
  if (direct) return direct;

  // 截取最外层平衡的 { ... }
  const start = text.indexOf('{');
  if (start >= 0) {
    let depth = 0;
    let inStr = false;
    let escaped = false;
    for (let i = start; i < text.length; i++) {
      const ch = text[i];
      if (inStr) {
        if (escaped) escaped = false;
        else if (ch === '\\') escaped = true;
        else if (ch === '"') inStr = false;
        continue;
      }
      if (ch === '"') inStr = true;
      else if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) {
          const sliced = tryParse(text.slice(start, i + 1));
          if (sliced) return sliced;
          break;
        }
      }
    }
  }

  throw new Error('无法从 AI 返回内容中解析出有效 JSON，请重试或更换模型。');
}

function toFiniteNumber(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v.trim());
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function normalizeAiDate(rawDate, fallback) {
  if (typeof rawDate !== 'string' || !rawDate.trim()) return fallback;
  const m = rawDate.trim().match(/(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})/);
  if (!m) return fallback;
  const candidate = `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  return isValidDateStr(candidate) ? candidate : fallback;
}

/** 将模型 JSON 输出安全映射为 EntryPage 表单草稿补丁（仅包含实际提取到的字段） */
export function mapAiResultToDraft(parsed, subjects, today = todayStr()) {
  const draftPatch = {};
  const filledKeys = [];

  if (typeof parsed?.name === 'string' && parsed.name.trim()) {
    draftPatch.name = parsed.name.trim().slice(0, 60);
    filledKeys.push('name');
  }

  // 若原文未提日期或日期非法，规范回退至当天 YYYY-MM-DD
  draftPatch.date = normalizeAiDate(parsed?.date, today);
  filledKeys.push('date');

  if (['major', 'weekly', 'quiz'].includes(parsed?.type)) {
    draftPatch.type = parsed.type;
    filledKeys.push('type');
  }

  const trCr = toFiniteNumber(parsed?.totalRanks?.classRank);
  const trGr = toFiniteNumber(parsed?.totalRanks?.gradeRank);
  if (trCr !== null || trGr !== null) {
    draftPatch.totalRanks = {};
    if (trCr !== null) {
      draftPatch.totalRanks.classRank = trCr;
      filledKeys.push('total.classRank');
    }
    if (trGr !== null) {
      draftPatch.totalRanks.gradeRank = trGr;
      filledKeys.push('total.gradeRank');
    }
  }

  const rawScoresObj = parsed?.scores && typeof parsed.scores === 'object' ? parsed.scores : {};
  const scoresPatch = {};
  const fullMarksPatch = {};

  for (const s of subjects) {
    // 优先按固定 id 匹配，模型偶发使用中文名时自动兜底
    const item = rawScoresObj[s.id] ?? rawScoresObj[s.name];
    if (!item || typeof item !== 'object') continue;

    const rawVal = toFiniteNumber(item.rawScore ?? item.raw);
    const scaledVal = toFiniteNumber(item.scaledScore ?? item.scaled);
    const crVal = toFiniteNumber(item.classRank);
    const grVal = toFiniteNumber(item.gradeRank);
    const fmVal = toFiniteNumber(item.fullMark);

    const patch = {};
    if (s.scaled) {
      if (rawVal !== null) {
        patch.raw = rawVal;
        filledKeys.push(`score.${s.id}.raw`);
      }
      if (scaledVal !== null) {
        patch.scaled = scaledVal;
        filledKeys.push(`score.${s.id}.scaled`);
      }
    } else {
      const val = rawVal !== null ? rawVal : scaledVal;
      if (val !== null) {
        patch.raw = val;
        filledKeys.push(`score.${s.id}.raw`);
      }
    }

    if (crVal !== null) {
      patch.classRank = crVal;
      filledKeys.push(`score.${s.id}.classRank`);
    }
    if (grVal !== null) {
      patch.gradeRank = grVal;
      filledKeys.push(`score.${s.id}.gradeRank`);
    }

    if (Object.keys(patch).length > 0) scoresPatch[s.id] = patch;
    if (fmVal !== null && fmVal > 0) {
      fullMarksPatch[s.id] = fmVal;
      filledKeys.push(`fm.${s.id}`);
    }
  }

  if (Object.keys(scoresPatch).length > 0) draftPatch.scores = scoresPatch;
  if (Object.keys(fullMarksPatch).length > 0) draftPatch.fullMarks = fullMarksPatch;

  if (typeof parsed?.note === 'string' && parsed.note.trim()) {
    draftPatch.note = parsed.note.trim().slice(0, 2000);
    filledKeys.push('note');
  }

  const substantiveCount = filledKeys.filter((k) => k !== 'date').length;
  if (substantiveCount === 0) {
    throw new AiClientError('empty', '未从文本中识别到有效的考试或科目成绩信息，请检查文本内容。');
  }

  return { draftPatch, filledKeys };
}

/**
 * 调用 AI 解析成绩文本：
 * - 默认携带 response_format: { type: 'json_object' }
 * - 若遇 400/422 且非鉴权/余额错误，自动去掉 response_format 降级重试
 */
export async function parseExamTextWithAi({ text, subjects, baseUrl, model, apiKey, today = todayStr() }) {
  const key = normalizeApiKey(apiKey);
  if (!key) {
    throw new AiClientError('missing_key', '尚未配置 API Key，请先前往设置页填写。');
  }
  const content = String(text ?? '').trim();
  if (!content) {
    throw new AiClientError('empty_input', '请先粘贴成绩条、表格或口述文字。');
  }

  const endpoint = normalizeBaseUrl(baseUrl);
  const modelName = String(model ?? '').trim() || DEFAULT_AI_CONFIG.model;
  const systemPrompt = buildExamParserSystemPrompt(subjects, today);
  const messages = [
    { role: 'system', content: systemPrompt },
    { role: 'user', content },
  ];

  let data;
  let downgraded = false;
  try {
    data = await callChatCompletions({
      endpoint,
      apiKey: key,
      timeoutSec: 45,
      body: {
        model: modelName,
        messages,
        temperature: 0.1,
        response_format: { type: 'json_object' },
      },
    });
  } catch (err) {
    const canDowngrade =
      err instanceof AiClientError &&
      (err.status === 400 || err.status === 422) &&
      err.kind !== 'auth' &&
      err.kind !== 'balance';
    if (!canDowngrade) throw err;

    downgraded = true;
    data = await callChatCompletions({
      endpoint,
      apiKey: key,
      timeoutSec: 45,
      body: {
        model: modelName,
        messages,
        temperature: 0.1,
      },
    });
  }

  const rawText = data?.choices?.[0]?.message?.content ?? '';
  let parsed;
  try {
    parsed = extractJsonObject(rawText);
  } catch (err) {
    throw new AiClientError('parse', err.message);
  }

  const mapped = mapAiResultToDraft(parsed, subjects, today);
  return { ...mapped, downgraded, model: data?.model || modelName };
}
