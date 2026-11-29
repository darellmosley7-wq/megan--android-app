// ---------------------------------------------------------------------------
// Megan — the brain, on-device.
//
// Two modes:
//  1. OFFLINE (no AI key): a local brain. It answers from the bot's own
//     training (facts + Q&A) and memories, learns "remember ..." facts,
//     and turns task requests (checklist / plan / draft / script / list)
//     into finished work saved into that bot's virtual computer.
//  2. ONLINE (Darell entered his own AI key in Settings): replies come
//     from an OpenAI-compatible chat API he configured. The key is stored
//     only on his phone and is sent only to that endpoint.
// ---------------------------------------------------------------------------

import type { AiSettings, Bot, KnowledgeItem, MemoryItem, VcFile } from './store'

export interface BrainResult {
  reply: string
  usedSources: { kind: 'knowledge' | 'memory'; id: number; label: string }[]
  saveFile?: { name: string; kind: 'file' | 'note' | 'code'; content: string }
  learned?: string
}

const STOP = new Set(
  'a an the is are was were be been it its this that what how when where who why do does did can could should would will just me my i you your we our and or of to in on for with at by from as'.split(' '),
)

function words(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP.has(w))
}

function score(query: string, haystack: string): number {
  const q = new Set(words(query))
  if (q.size === 0) return 0
  let s = 0
  for (const w of words(haystack)) if (q.has(w)) s++
  return s
}

function fileNameFor(task: string, topic: string): string {
  const slug = topic
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'task'
  return `${task}-${slug}.txt`
}

function makeChecklist(topic: string): string {
  return [
    `${topic} — checklist`,
    '',
    `[ ] 1. Write down exactly what you need for: ${topic}`,
    '[ ] 2. Check the details (dates, numbers, names) before you call or go',
    '[ ] 3. Make the call / send the message',
    '[ ] 4. Write down what they said and what it costs',
    '[ ] 5. Decide yes or no — and tell me so I can remember it',
    '',
    `Made by Megan for Darell.`,
  ].join('\n')
}

function makePlan(topic: string): string {
  return [
    `${topic} — plan`,
    '',
    `Goal: ${topic}`,
    '',
    'Step 1 — Get the facts. What do we already know? What is still missing?',
    'Step 2 — List the options and what each one costs.',
    'Step 3 — Pick the best one and say why.',
    'Step 4 — Do the first small step today.',
    'Step 5 — Check back in and update the plan with what happened.',
    '',
    `Made by Megan for Darell.`,
  ].join('\n')
}

export function buildLocalReply(
  bot: Bot,
  text: string,
  knowledge: KnowledgeItem[],
  memories: MemoryItem[],
  vcFiles: VcFile[],
): BrainResult {
  const lower = text.toLowerCase().trim()
  const usedSources: BrainResult['usedSources'] = []

  // --- "Remember ..." → long-term memory ---------------------------------
  const remember = lower.match(/^remember (that )?(.+)/)
  if (remember) {
    const fact = text.slice(text.toLowerCase().indexOf(remember[2])).trim()
    return {
      reply: `Got it — I'll remember that: "${fact}". You can see it and delete it any time under My bots → Memories.`,
      usedSources,
      learned: fact,
    }
  }

  // --- Task requests → finished work saved to her computer ---------------
  const taskMatch = lower.match(
    /^(make|write|create|give me|draft|build)\b.{0,80}?\b(checklist|check list|plan|draft|script|list|letter|budget|schedule)\b.{0,80}$/,
  )
  if (taskMatch) {
    const kind = taskMatch[2].includes('check') ? 'checklist' : taskMatch[2]
    // Strip the command ("make me a") AND the task word ("checklist for")
    // so the topic is just what it's about, e.g. "calling Patrick Nunn…".
    const topic = text
      .replace(/^(make|write|create|give me|draft|build)\s+(me\s+)?(a\s+)?/i, '')
      .replace(/^(checklist|check list|plan|draft|script|list|letter|budget|schedule)\s+(for|of|about)?\s*/i, '')
      .trim()
    const content =
      kind === 'checklist' ? makeChecklist(topic) : makePlan(topic)
    const name = fileNameFor(kind === 'checklist' ? 'checklist' : 'plan', topic)
    return {
      reply:
        kind === 'checklist'
          ? `Done — I made you a checklist for "${topic}" and saved it to my computer as ${name}. Open the Computer tab to see it, edit it, or ask me to change it.`
          : `Done — I made a plan for "${topic}" and saved it to my computer as ${name}. Open the Computer tab to see it.`,
      usedSources,
      saveFile: { name, kind: 'file', content },
    }
  }

  // --- Answer from her training (Q&A first, then facts) -------------------
  const scored = knowledge
    .map((k) => ({ k, s: score(text, `${k.title} ${k.body}`) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
  const memScored = memories
    .map((m) => ({ m, s: score(text, m.content) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)

  if (scored.length > 0 && scored[0].s >= 1) {
    const best = scored[0].k
    usedSources.push({ kind: 'knowledge', id: best.id, label: best.title.slice(0, 60) })
    for (const x of memScored.slice(0, 1)) {
      usedSources.push({ kind: 'memory', id: x.m.id, label: x.m.content.slice(0, 60) })
    }
    const answer = best.kind === 'qa' && best.body ? best.body : best.title
    return { reply: answer, usedSources }
  }
  if (memScored.length > 0) {
    const best = memScored[0].m
    usedSources.push({ kind: 'memory', id: best.id, label: best.content.slice(0, 60) })
    return { reply: `From what you've told me: ${best.content}`, usedSources }
  }

  // --- Small talk / fallback ----------------------------------------------
  if (/^(hi|hey|hello|yo|good morning|good evening)\b/.test(lower)) {
    return {
      reply: `Hey Darell. I'm ${bot.name} — ask me something, teach me a fact, or tell me to make you a checklist or a plan and I'll save it to my computer.`,
      usedSources,
    }
  }
  if (lower.includes('who are you') || lower.includes('your name')) {
    return {
      reply: `I'm ${bot.name}, your personal agent. ${bot.personality || ''} I learn from what you teach me, I remember what you tell me to remember, and I keep my work in my own virtual computer.`,
      usedSources,
    }
  }
  if (lower.includes('what can you do') || lower.includes('can you do')) {
    return {
      reply:
        'I can chat, remember things you tell me, answer from what you taught me, and make checklists, plans, drafts and scripts — and save them to my computer. Try: "Make me a checklist for calling about the Brigadier" or "Remember that my land is at 6420 Amos Trl NE". If you add your own AI key in Settings, I can answer with full online AI too.',
      usedSources,
    }
  }
  if (vcFiles.length > 0 && /file|computer|saved|note/.test(lower)) {
    const names = vcFiles.slice(0, 5).map((f) => f.name).join(', ')
    return {
      reply: `In my computer right now I have: ${names}. Open the Computer tab to read or edit any of them.`,
      usedSources,
    }
  }
  return {
    reply:
      "I don't know that one yet — I only know what you've taught me so far. Teach me under My bots → Train, or tell me to remember it, and I'll know it next time. If you want full online answers, add your AI key in Settings and I'll use that.",
    usedSources,
  }
}

// --- Online AI (only when Darell entered his own key) ----------------------

export async function callAi(
  bot: Bot,
  ai: AiSettings,
  history: { role: 'user' | 'assistant'; content: string }[],
  knowledge: KnowledgeItem[],
  memories: MemoryItem[],
  vcFiles: VcFile[],
): Promise<string> {
  const context: string[] = []
  if (bot.personality) context.push(`Your personality: ${bot.personality}`)
  if (bot.instructions) context.push(`Your instructions: ${bot.instructions}`)
  if (knowledge.length > 0) {
    context.push(
      'Things you were taught:\n' +
        knowledge.slice(0, 20).map((k) => `- ${k.title}${k.body ? `: ${k.body}` : ''}`).join('\n'),
    )
  }
  if (memories.length > 0) {
    context.push(
      'Long-term memories:\n' + memories.slice(0, 20).map((m) => `- ${m.content}`).join('\n'),
    )
  }
  if (vcFiles.length > 0) {
    context.push('Files in your virtual computer:\n' + vcFiles.map((f) => `- ${f.name}`).join('\n'))
  }
  const system = [
    `You are ${bot.name}, a personal agent for your creator Darell. Be direct, short, and honest — real numbers, no fluff.`,
    ...context,
    'Never ask for a password, seed phrase, or private key, and never trade or sign anything.',
    'When asked to make a checklist, plan, draft, or script, produce the finished work in your reply.',
  ].join('\n\n')

  const base = ai.baseUrl.replace(/\/+$/, '')
  const res = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${ai.apiKey}`,
    },
    body: JSON.stringify({
      model: ai.model,
      messages: [
        { role: 'system', content: system },
        ...history.slice(-20),
      ],
      temperature: 0.7,
    }),
  })
  if (!res.ok) {
    const detail = await res.text().catch(() => '')
    throw new Error(`AI request failed (${res.status}): ${detail.slice(0, 200)}`)
  }
  const data = (await res.json()) as {
    choices?: { message?: { content?: string } }[]
  }
  const content = data.choices?.[0]?.message?.content?.trim()
  if (!content) throw new Error('AI returned an empty reply.')
  return content
}

// --- Virtual computer: JS runner -------------------------------------------

export function runJs(code: string): { output: string; error?: string } {
  const lines: string[] = []
  const fakeConsole = {
    log: (...args: unknown[]) => lines.push(args.map(String).join(' ')),
    error: (...args: unknown[]) => lines.push('ERROR: ' + args.map(String).join(' ')),
    warn: (...args: unknown[]) => lines.push('WARN: ' + args.map(String).join(' ')),
  }
  try {
    // Runs on the phone itself, in the page — no network, no device access.
    const fn = new Function('console', `"use strict";\n${code}`)
    const result = fn(fakeConsole)
    if (result !== undefined) lines.push(String(result))
    return { output: lines.join('\n') || '(no output)' }
  } catch (e) {
    return { output: lines.join('\n'), error: e instanceof Error ? e.message : String(e) }
  }
}

// --- Virtual computer: tiny terminal ---------------------------------------

export function terminalCommand(input: string, files: VcFile[]): string {
  const [cmd, ...rest] = input.trim().split(/\s+/)
  const arg = rest.join(' ')
  switch ((cmd ?? '').toLowerCase()) {
    case '':
      return ''
    case 'help':
      return 'Commands: help, ls, cat <name>, echo <text>, date, whoami, clear'
    case 'ls':
      return files.length === 0 ? '(empty — no files yet)' : files.map((f) => `${f.kind}\t${f.name}`).join('\n')
    case 'cat': {
      const f = files.find((x) => x.name === arg || x.name.startsWith(arg))
      return f ? f.content : `cat: ${arg}: no such file`
    }
    case 'echo':
      return arg
    case 'date':
      return new Date().toString()
    case 'whoami':
      return 'megan — personal agent bot, running on this phone'
    case 'clear':
      return '__CLEAR__'
    default:
      return `${cmd}: command not found. Type help.`
  }
}
