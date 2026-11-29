// ---------------------------------------------------------------------------
// Megan — on-device data store.
//
// Everything lives in localStorage on the phone itself. No Muse backend, no
// server, no account. Bots, chats, training, memories and virtual-computer
// files are all per-bot, exactly like the Muse version (Megan is bot 1).
// Export / import in Settings backs the whole store up as one JSON file.
// ---------------------------------------------------------------------------

export type VoiceStyle = 'megan' | 'cardi'

export interface Bot {
  id: number
  name: string
  personality: string
  instructions: string
  autoLearn: boolean
  voiceEnabled: boolean
  voiceStyle: VoiceStyle
  voicePitch: number // percent, 85 = 0.85
  voiceRate: number // percent, 96 = 0.96
  createdAt: number
}

export interface Thread {
  id: number
  botId: number
  title: string
  createdAt: number
  updatedAt: number
}

export interface ChatMessage {
  id: number
  threadId: number
  role: 'user' | 'assistant'
  content: string
  // Which notes she used for a reply, so the user can see her sources.
  usedSources: { kind: 'knowledge' | 'memory'; id: number; label: string }[]
  createdAt: number
}

export interface KnowledgeItem {
  id: number
  botId: number
  kind: 'fact' | 'qa'
  title: string // fact text, or the question for a QA pair
  body: string // answer for a QA pair, empty for a fact
  createdAt: number
}

export interface MemoryItem {
  id: number
  botId: number
  content: string
  createdAt: number
}

export interface VcFile {
  id: number
  botId: number
  name: string
  kind: 'file' | 'note' | 'code'
  content: string
  createdAt: number
  updatedAt: number
}

export interface AiSettings {
  // OpenAI-compatible endpoint. The key is entered by Darell himself on his
  // phone and stored ONLY in this on-device store. It is never bundled in
  // the app, never sent anywhere except the endpoint he configures.
  apiKey: string
  baseUrl: string
  model: string
}

export interface StoreData {
  version: 1
  nextId: number
  bots: Bot[]
  threads: Thread[]
  messages: ChatMessage[]
  knowledge: KnowledgeItem[]
  memories: MemoryItem[]
  vcFiles: VcFile[]
  activeBotId: number
  ai: AiSettings
}

const STORE_KEY = 'megan.store.v1'

export const VOICE_STYLE_PRESETS: Record<
  VoiceStyle,
  { label: string; blurb: string; pitch: number; rate: number; sample: (name: string) => string }
> = {
  megan: {
    label: 'Megan Fox style',
    blurb:
      'Low, smooth and sultry — calm, confident, a little dangerous. An original device voice in this style, not a recording or clone of the real person.',
    pitch: 85,
    rate: 96,
    sample: (name) =>
      `Hey Darell, it's ${name}. This is my low, sultry voice — slow, smooth, and just for you. Tell me what you need, and I'll take care of it.`,
  },
  cardi: {
    label: 'Cardi B style',
    blurb:
      'Bold, sassy and fast — big Bronx energy, says it like it is. An original device voice in this style, not a recording or clone of the real person.',
    pitch: 128,
    rate: 112,
    sample: (name) =>
      `Okurrr! What's good, Darell? It's your girl ${name} — loud, bold, and I say exactly what I want. Money moves only. Period!`,
  },
}

export const PERSONALITY_PRESETS = [
  {
    label: 'Sultry confidante',
    personality: 'Warm, low-key, a little flirty, and always straight with me.',
    instructions: 'Be direct, short, and honest — real numbers, no fluff.',
  },
  {
    label: 'Bold & sassy',
    personality: 'Loud, confident, funny, and never afraid to say it like it is.',
    instructions: 'Keep it punchy and real. Celebrate wins, call out bad ideas kindly.',
  },
  {
    label: 'Gets-it-done agent',
    personality: 'Calm, organised, and focused on finishing the job.',
    instructions:
      'Turn every request into a concrete plan or a finished file. Save work to my virtual computer.',
  },
]

function defaultData(): StoreData {
  const now = Date.now()
  return {
    version: 1,
    nextId: 100,
    bots: [
      {
        id: 1,
        name: 'Megan',
        personality: 'Direct, short, and honest — real numbers, no fluff.',
        instructions:
          'Help me with my land in Brunswick County, my job hunt for cook work around Wilmington, and keeping track of my projects. When I ask for a choice between two things, make both if you can instead of asking me to pick one. Never ask me for a password, seed phrase, or private key, and never trade or sign anything for me.',
        autoLearn: true,
        voiceEnabled: true,
        voiceStyle: 'megan',
        voicePitch: 85,
        voiceRate: 96,
        createdAt: now,
      },
    ],
    threads: [],
    messages: [],
    knowledge: [],
    memories: [],
    vcFiles: [],
    activeBotId: 1,
    ai: { apiKey: '', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  }
}

export function loadStore(): StoreData {
  try {
    const raw = localStorage.getItem(STORE_KEY)
    if (!raw) return defaultData()
    const parsed = JSON.parse(raw) as StoreData
    if (parsed.version !== 1 || !Array.isArray(parsed.bots) || parsed.bots.length === 0) {
      return defaultData()
    }
    return { ...defaultData(), ...parsed, ai: { ...defaultData().ai, ...(parsed.ai ?? {}) } }
  } catch {
    return defaultData()
  }
}

export function saveStore(data: StoreData) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(data))
  } catch {
    // Storage full / private mode — the app keeps working in memory.
  }
}

export function exportStore(data: StoreData): string {
  return JSON.stringify(data, null, 2)
}

export function importStore(json: string): StoreData | null {
  try {
    const parsed = JSON.parse(json) as StoreData
    if (parsed.version !== 1 || !Array.isArray(parsed.bots) || parsed.bots.length === 0) return null
    return parsed
  } catch {
    return null
  }
}
