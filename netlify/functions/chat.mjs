const MODEL = 'gpt-5.4-nano'

function fail(status, error, message) {
  return Response.json({ error, message }, { status })
}

export default async function chat(request) {
  if (request.method !== 'POST') return fail(405, '요청 오류', 'POST 요청만 가능합니다.')
  const key = process.env.OPENAI_API_KEY?.trim()
  if (!key) return fail(503, '키 미설정', '로컬 .env 또는 Netlify 환경변수에 OPENAI_API_KEY를 설정해 주세요.')

  const body = await request.json().catch(() => null)
  const messages = body?.messages
  if (!Array.isArray(messages) || messages.length % 2 !== 1 ||
      !messages.every((m, i) => m?.role === (i % 2 ? 'assistant' : 'user') &&
        typeof m.content === 'string' && m.content.trim())) {
    return fail(400, '요청 오류', '대화 형식을 확인해 주세요.')
  }
  if (JSON.stringify(messages).length > 40000) {
    return fail(413, '대화 길이 초과', '질문을 줄이거나 대화를 초기화해 주세요.')
  }

  // 요청 본문에 이전 질문과 답변, 새 질문을 순서대로 담습니다.
  const payload = {
    model: MODEL,
    instructions: '한국어로 핵심을 3~5문장 안에서 설명해 주세요',
    input: messages.map(({ role, content }) => ({ role, content })),
    max_output_tokens: 400,
    store: false,
  }

  const timeout = AbortSignal.timeout(20000)
  const timedOut = () => fail(504, '요청 시간 초과', '답변이 지연되고 있어요. 잠시 후 다시 보내 주세요.')
  try {
    const response = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: timeout,
    })
    const data = await response.json().catch(() => null)
    if (timeout.aborted || [408, 504].includes(response.status)) return timedOut()
    if (response.status === 401) return fail(401, '키 인증 실패', 'API 키가 올바르고 유효한지 확인해 주세요.')
    if (response.status === 403) return fail(403, '접근 거부', '프로젝트와 모델 사용 권한을 확인해 주세요.')
    if (response.status === 429) {
      if (data?.error?.code === 'insufficient_quota') {
        return fail(429, '사용 한도 초과', 'OpenAI API 잔액과 결제 한도를 확인해 주세요.')
      }
      return fail(429, '요청 제한', '잠시 기다렸다가 다시 보내 주세요.')
    }
    if (!response.ok) return fail(502, '요청 실패', 'OpenAI 요청에 실패했어요. 잠시 후 다시 시도해 주세요.')
    if (data?.status === 'incomplete') return fail(502, '답변 미완료', '질문을 더 짧게 나누어 보내 주세요.')

    // REST 응답의 여러 출력 항목 중 답변 메시지의 텍스트만 모읍니다.
    const answer = data?.output
      ?.filter(item => item.type === 'message' && item.role === 'assistant')
      .flatMap(item => item.content)
      .filter(part => part.type === 'output_text' && typeof part.text === 'string')
      .map(part => part.text)
      .join('\n').trim()
    if (data?.status !== 'completed' || !answer || answer.includes(key)) {
      return fail(502, '답변 없음', '답변을 표시할 수 없어요. 질문을 바꿔 보세요.')
    }
    return Response.json({ answer })
  } catch {
    if (timeout.aborted) return timedOut()
    return fail(502, '연결 실패', 'OpenAI와 연결하지 못했어요. 다시 시도해 주세요.')
  }
}
