import './style.css'

const select = selector => document.querySelector(selector)
const input = select('textarea')
const form = select('form')
const send = select('#send')
const status = select('#status')
const chat = select('#chat')
const welcome = select('#welcome')
const messages = []
let active = null

function update() {
  input.readOnly = !!active
  send.disabled = !!active || !input.value.trim()
  welcome.hidden = !!chat.childElementCount
  chat.hidden = !welcome.hidden
  chat.scrollTop = chat.scrollHeight
}

function append(role, text) {
  const item = document.createElement('p')
  item.className = role
  item.textContent = text
  chat.append(item)
  return item
}

input.oninput = update
input.onkeydown = event => {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault()
    form.requestSubmit()
  }
}
select('#examples').onclick = event => {
  if (event.target.matches('button')) {
    input.value = event.target.textContent
    update()
    input.focus()
  }
}
select('#reset').onclick = () => {
  active?.abort()
  active = null
  messages.length = 0
  chat.replaceChildren()
  input.value = ''
  status.textContent = '연결 미확인'
  update()
  input.focus()
}

form.onsubmit = async event => {
  event.preventDefault()
  const content = input.value.trim()
  if (!content || active) return

  const question = { role: 'user', content }
  const controller = new AbortController()
  active = controller
  input.value = ''
  append('user', content)
  status.textContent = '답변 작성 중…'
  const reply = append('assistant', status.textContent)
  update()

  try {
    const response = await fetch('/.netlify/functions/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: [...messages, question] }),
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(25000)]),
    })
    const data = await response.json().catch(() => null)
    if (active !== controller) return
    if (response.ok && typeof data?.answer === 'string' && data.answer.trim()) {
      reply.textContent = data.answer
      messages.push(question, { role: 'assistant', content: data.answer })
      status.textContent = '요청 성공'
    } else {
      if (!data?.error || !data.message) throw new Error()
      reply.textContent = data.message
      status.textContent = data.error
      input.value = content
    }
  } catch (error) {
    if (active !== controller) return
    status.textContent = error.name === 'TimeoutError' ? '요청 시간 초과' : '연결 실패'
    reply.textContent = '서버 응답을 받지 못했어요. 연결 상태를 확인하고 다시 보내 주세요.'
    input.value = content
  } finally {
    if (active === controller) {
      active = null
      update()
      input.focus()
    }
  }
}
