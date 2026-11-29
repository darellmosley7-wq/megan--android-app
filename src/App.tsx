import { useEffect, useMemo, useRef, useState } from 'react'
import {
  PERSONALITY_PRESETS,
  VOICE_STYLE_PRESETS,
  exportStore,
  importStore,
  loadStore,
  saveStore,
  type AiSettings,
  type Bot,
  type ChatMessage,
  type KnowledgeItem,
  type MemoryItem,
  type StoreData,
  type VcFile,
  type VoiceStyle,
} from './lib/store'
import { buildLocalReply, callAi, runJs, terminalCommand } from './lib/brain'
import { playVoiceSample, speakText, startVoiceInput, stopSpeaking, voiceInputSupported } from './lib/voice'
import { Face, type FaceState } from './components/Face'
import neutralImg from './assets/megan-v2-neutral.webp'

type Tab = 'chat' | 'video' | 'bots' | 'computer' | 'setup'

function useStore() {
  const [data, setData] = useState<StoreData>(() => loadStore())
  useEffect(() => saveStore(data), [data])
  return [data, setData] as const
}

function nextId(data: StoreData): number {
  return data.nextId
}

function bump(data: StoreData): StoreData {
  return { ...data, nextId: data.nextId + 1 }
}

const activeBot = (data: StoreData): Bot => data.bots.find((b) => b.id === data.activeBotId) ?? data.bots[0]

// ---------------------------------------------------------------------------
// Chat
// ---------------------------------------------------------------------------

function ChatView({ data, setData }: { data: StoreData; setData: (d: StoreData) => void }) {
  const bot = activeBot(data)
  const [draft, setDraft] = useState('')
  const [thinking, setThinking] = useState(false)
  const [speaking, setSpeaking] = useState(false)
  const [listening, setListening] = useState(false)
  const [didActions, setDidActions] = useState<string[]>([])
  const bottomRef = useRef<HTMLDivElement>(null)

  const threads = data.threads.filter((t) => t.botId === bot.id).sort((a, b) => b.updatedAt - a.updatedAt)
  const [threadId, setThreadId] = useState<number | null>(null)
  const activeThread = threads.find((t) => t.id === threadId) ?? threads[0] ?? null
  const messages = useMemo(
    () =>
      (activeThread ? data.messages.filter((m) => m.threadId === activeThread.id) : []).sort(
        (a, b) => a.createdAt - b.createdAt,
      ),
    [data.messages, activeThread],
  )

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages.length, thinking])

  useEffect(() => () => stopSpeaking(), [])

  const send = async (textRaw: string) => {
    const text = textRaw.trim()
    if (!text || thinking) return
    setDraft('')
    setDidActions([])
    let d = data
    let tid = activeThread?.id
    if (!tid) {
      const now = Date.now()
      const thread = { id: nextId(d), botId: bot.id, title: text.slice(0, 40) || 'New chat', createdAt: now, updatedAt: now }
      d = { ...bump(d), threads: [...d.threads, thread] }
      tid = thread.id
    }
    const now = Date.now()
    const userMsg: ChatMessage = { id: nextId(d), threadId: tid, role: 'user', content: text, usedSources: [], createdAt: now }
    d = { ...bump(d), messages: [...d.messages, userMsg], threads: d.threads.map((t) => (t.id === tid ? { ...t, updatedAt: now } : t)) }
    setData(d)
    setThinking(true)

    try {
      const knowledge = d.knowledge.filter((k) => k.botId === bot.id)
      const memories = d.memories.filter((m) => m.botId === bot.id)
      const files = d.vcFiles.filter((f) => f.botId === bot.id)
      const local = buildLocalReply(bot, text, knowledge, memories, files)
      let reply = local.reply
      let usedSources = local.usedSources
      const actions: string[] = []

      if (local.learned && bot.autoLearn) {
        const mem: MemoryItem = { id: nextId(d), botId: bot.id, content: local.learned, createdAt: Date.now() }
        d = { ...bump(d), memories: [...d.memories, mem] }
        actions.push(`Remembered: "${local.learned}"`)
      }
      if (local.saveFile) {
        const existing = files.find((f) => f.name === local.saveFile!.name)
        if (existing) {
          d = {
            ...d,
            vcFiles: d.vcFiles.map((f) =>
              f.id === existing.id ? { ...f, content: local.saveFile!.content, updatedAt: Date.now() } : f,
            ),
          }
        } else {
          const file: VcFile = {
            id: nextId(d),
            botId: bot.id,
            name: local.saveFile.name,
            kind: local.saveFile.kind,
            content: local.saveFile.content,
            createdAt: Date.now(),
            updatedAt: Date.now(),
          }
          d = { ...bump(d), vcFiles: [...d.vcFiles, file] }
        }
        actions.push(`Saved ${local.saveFile.name} to her computer`)
      }

      // Online AI only when Darell entered his own key — and only when the
      // local brain didn't already handle it (task / memory / known answer).
      const handledLocally = !!local.learned || !!local.saveFile || usedSources.length > 0
      if (!handledLocally && d.ai.apiKey.trim()) {
        try {
          const history = [...messages, userMsg].map((m) => ({ role: m.role, content: m.content }))
          reply = await callAi(bot, d.ai, history, knowledge, memories, files)
          usedSources = []
        } catch (e) {
          reply = `${local.reply}\n\n(Online AI failed: ${e instanceof Error ? e.message : 'unknown error'} — check the key in Setup. Answered from what I know instead.)`
        }
      }

      const botMsg: ChatMessage = {
        id: nextId(d),
        threadId: tid,
        role: 'assistant',
        content: reply,
        usedSources,
        createdAt: Date.now(),
      }
      d = { ...bump(d), messages: [...d.messages, botMsg] }
      setData(d)
      setDidActions(actions)
      if (bot.voiceEnabled) speakText(reply, bot, setSpeaking)
    } finally {
      setThinking(false)
    }
  }

  const startMic = () => {
    if (listening) return
    setListening(true)
    const stop = startVoiceInput(
      (text) => {
        setListening(false)
        void send(text)
      },
      () => setListening(false),
    )
    if (!stop) setListening(false)
  }

  return (
    <div className="view">
      <div className="thread-list">
        <div className="row space">
          <strong>{threads.length} chat{threads.length === 1 ? '' : 's'}</strong>
          <button
            className="btn ghost small"
            onClick={() => {
              const now = Date.now()
              const t = { id: nextId(data), botId: bot.id, title: 'New chat', createdAt: now, updatedAt: now }
              setData({ ...bump(data), threads: [...data.threads, t] })
              setThreadId(t.id)
            }}
          >
            + New chat
          </button>
        </div>
        {threads.slice(0, 5).map((t) => (
          <button key={t.id} className={`thread-item ${activeThread?.id === t.id ? 'active' : ''}`} onClick={() => setThreadId(t.id)}>
            <span>{t.title}</span>
            <span className="small">{new Date(t.updatedAt).toLocaleDateString()}</span>
          </button>
        ))}
      </div>

      {!data.ai.apiKey.trim() && (
        <div className="notice">
          Offline mode — I'm answering from what you've taught me, no AI key needed. Add your own AI key in Setup for full online answers. Nothing is sent anywhere until you do.
        </div>
      )}

      {messages.length === 0 && (
        <div className="card">
          <h3>Hey Darell, I'm {bot.name}.</h3>
          <p className="muted">
            Try: "Make me a checklist for calling Patrick Nunn about the Brigadier" — or "Remember that my land is at 6420 Amos Trl NE". I learn from what you teach me.
          </p>
        </div>
      )}

      {messages.map((m) => (
        <div key={m.id}>
          <div className={`msg ${m.role}`}>{m.content}</div>
          {m.role === 'assistant' && m.usedSources.length > 0 && (
            <div className="sources">
              {m.usedSources.map((s, i) => (
                <span key={i} className="source-chip">
                  {s.kind === 'knowledge' ? '📚' : '🧠'} {s.label}
                </span>
              ))}
            </div>
          )}
        </div>
      ))}
      {thinking && <div className="msg bot">Thinking…</div>}
      {didActions.map((a) => (
        <p key={a} className="did">🖥️ {a} — find it under Computer.</p>
      ))}
      <div ref={bottomRef} />

      <div className="composer">
        {voiceInputSupported() && (
          <button className={`mic-btn ${listening ? 'listening' : ''}`} onClick={startMic} aria-label="Voice input">
            🎤
          </button>
        )}
        <input
          type="text"
          value={draft}
          placeholder={`Message ${bot.name}…`}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void send(draft)
          }}
        />
        <button className="btn send-btn" onClick={() => void send(draft)} disabled={thinking || !draft.trim()} aria-label="Send">
          ➤
        </button>
      </div>
      {speaking && (
        <p className="small">
          Speaking… <button className="btn ghost small" onClick={() => { stopSpeaking(); setSpeaking(false) }}>Stop voice</button>
        </p>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Video
// ---------------------------------------------------------------------------

function VideoView({ data, setData }: { data: StoreData; setData: (d: StoreData) => void }) {
  const bot = activeBot(data)
  const [draft, setDraft] = useState('')
  const [face, setFace] = useState<FaceState>('calm')
  const [lastReply, setLastReply] = useState('')
  const [cameraOn, setCameraOn] = useState(false)
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((t) => t.stop())
      stopSpeaking()
    }
  }, [])

  const toggleCamera = async () => {
    if (cameraOn) {
      streamRef.current?.getTracks().forEach((t) => t.stop())
      streamRef.current = null
      setCameraOn(false)
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false })
      streamRef.current = stream
      if (videoRef.current) videoRef.current.srcObject = stream
      setCameraOn(true)
    } catch {
      setLastReply('I could not turn your camera on — check the Camera permission for Megan in Android Settings. You can still talk by typing below.')
    }
  }

  const ask = async (textRaw: string) => {
    const text = textRaw.trim()
    if (!text) return
    setDraft('')
    setFace('thinking')
    const knowledge = data.knowledge.filter((k) => k.botId === bot.id)
    const memories = data.memories.filter((m) => m.botId === bot.id)
    const files = data.vcFiles.filter((f) => f.botId === bot.id)
    const local = buildLocalReply(bot, text, knowledge, memories, files)
    let reply = local.reply
    let d = data
    if (local.learned && bot.autoLearn) {
      const mem: MemoryItem = { id: nextId(d), botId: bot.id, content: local.learned, createdAt: Date.now() }
      d = { ...bump(d), memories: [...d.memories, mem] }
    }
    if (local.saveFile) {
      const file: VcFile = { id: nextId(d), botId: bot.id, name: local.saveFile.name, kind: local.saveFile.kind, content: local.saveFile.content, createdAt: Date.now(), updatedAt: Date.now() }
      d = { ...bump(d), vcFiles: [...d.vcFiles, file] }
    }
    if (!local.learned && !local.saveFile && local.usedSources.length === 0 && d.ai.apiKey.trim()) {
      try {
        reply = await callAi(bot, d.ai, [{ role: 'user', content: text }], knowledge, memories, files)
      } catch {
        /* keep local reply */
      }
    }
    setData(d)
    setLastReply(reply)
    setFace('speaking')
    if (bot.voiceEnabled) speakText(reply, bot, (speaking) => setFace(speaking ? 'speaking' : 'listening'))
    else setFace('listening')
  }

  return (
    <div className="view">
      <Face state={face} name={bot.name} />
      {cameraOn && <video ref={videoRef} autoPlay playsInline muted className="self-video" />}
      <video ref={videoRef} className="self-video" style={{ display: 'none' }} aria-hidden="true" />
      <div className="row" style={{ marginTop: 12 }}>
        <button className="btn ghost" onClick={() => void toggleCamera()}>{cameraOn ? 'Turn my camera off' : 'Show my camera'}</button>
        <button className="btn ghost" onClick={() => { if (bot.voiceEnabled) playVoiceSample(bot, (s) => setFace(s ? 'speaking' : 'calm')) }}>
          Hear her voice
        </button>
      </div>
      {lastReply && (
        <div className="card" style={{ marginTop: 12 }}>
          <h3>{bot.name} says</h3>
          <p style={{ whiteSpace: 'pre-wrap' }}>{lastReply}</p>
        </div>
      )}
      <div className="composer">
        <input
          type="text"
          value={draft}
          placeholder={`Talk to ${bot.name}…`}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') void ask(draft) }}
        />
        <button className="btn send-btn" onClick={() => void ask(draft)} disabled={!draft.trim()} aria-label="Send">➤</button>
      </div>
      <p className="small">Her face is an original character portrait — not a real person. Voice is your phone's own speech engine in her chosen style.</p>
    </div>
  )
}

// ---------------------------------------------------------------------------
// My bots — create / manage bots, train, memories, voice
// ---------------------------------------------------------------------------

function BotsView({ data, setData }: { data: StoreData; setData: (d: StoreData) => void }) {
  const bot = activeBot(data)
  const [name, setName] = useState(bot.name)
  const [personality, setPersonality] = useState(bot.personality)
  const [instructions, setInstructions] = useState(bot.instructions)
  const [newBotName, setNewBotName] = useState('')
  const [newBotPersonality, setNewBotPersonality] = useState(PERSONALITY_PRESETS[0].personality)
  const [newBotVoice, setNewBotVoice] = useState<VoiceStyle>('megan')
  const [fact, setFact] = useState('')
  const [qaQ, setQaQ] = useState('')
  const [qaA, setQaA] = useState('')
  const [importText, setImportText] = useState('')
  const [confirmDelete, setConfirmDelete] = useState<number | null>(null)
  const [speakingSample, setSpeakingSample] = useState(false)

  useEffect(() => {
    setName(bot.name)
    setPersonality(bot.personality)
    setInstructions(bot.instructions)
  }, [bot.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const knowledge = data.knowledge.filter((k) => k.botId === bot.id).sort((a, b) => b.createdAt - a.createdAt)
  const memories = data.memories.filter((m) => m.botId === bot.id).sort((a, b) => b.createdAt - a.createdAt)

  const updateBot = (patch: Partial<Bot>) => {
    setData({ ...data, bots: data.bots.map((b) => (b.id === bot.id ? { ...b, ...patch } : b)) })
  }

  const createBot = () => {
    const trimmed = newBotName.trim()
    if (!trimmed) return
    const preset = VOICE_STYLE_PRESETS[newBotVoice]
    const now = Date.now()
    const nb: Bot = {
      id: nextId(data),
      name: trimmed,
      personality: newBotPersonality,
      instructions: '',
      autoLearn: true,
      voiceEnabled: true,
      voiceStyle: newBotVoice,
      voicePitch: preset.pitch,
      voiceRate: preset.rate,
      createdAt: now,
    }
    setData({ ...bump(data), bots: [...data.bots, nb], activeBotId: nb.id })
    setNewBotName('')
  }

  const deleteBot = (id: number) => {
    if (data.bots.length <= 1) return
    const remaining = data.bots.filter((b) => b.id !== id)
    setData({
      ...data,
      bots: remaining,
      activeBotId: id === data.activeBotId ? remaining[0].id : data.activeBotId,
      threads: data.threads.filter((t) => t.botId !== id),
      messages: data.messages.filter((m) => data.threads.some((t) => t.id === m.threadId && t.botId !== id)),
      knowledge: data.knowledge.filter((k) => k.botId !== id),
      memories: data.memories.filter((m) => m.botId !== id),
      vcFiles: data.vcFiles.filter((f) => f.botId !== id),
    })
    setConfirmDelete(null)
  }

  const addKnowledge = (kind: 'fact' | 'qa', title: string, body: string) => {
    if (!title.trim()) return
    const item: KnowledgeItem = { id: nextId(data), botId: bot.id, kind, title: title.trim(), body: body.trim(), createdAt: Date.now() }
    setData({ ...bump(data), knowledge: [...data.knowledge, item] })
  }

  const importKnowledge = () => {
    const lines = importText.split('\n').map((l) => l.trim()).filter(Boolean)
    if (lines.length === 0) return
    let d = data
    const items: KnowledgeItem[] = []
    for (let i = 0; i < lines.length; i++) {
      const q = lines[i].match(/^Q:\s*(.+)/i)
      if (q && i + 1 < lines.length) {
        const a = lines[i + 1].match(/^A:\s*(.+)/i)
        if (a) {
          items.push({ id: nextId(d), botId: bot.id, kind: 'qa', title: q[1], body: a[1], createdAt: Date.now() })
          d = bump(d)
          i++
          continue
        }
      }
      items.push({ id: nextId(d), botId: bot.id, kind: 'fact', title: lines[i], body: '', createdAt: Date.now() })
      d = bump(d)
    }
    setData({ ...d, knowledge: [...d.knowledge, ...items] })
    setImportText('')
  }

  return (
    <div className="view">
      <h2>My bots</h2>
      <p className="lede">Each bot has her own name, personality, voice, training, memories, chats, and virtual computer.</p>

      <div className="card">
        <h3>Your team</h3>
        <div className="bot-grid">
          {data.bots.map((b) => (
            <button key={b.id} className={`voice-opt ${b.id === bot.id ? 'active' : ''}`} onClick={() => setData({ ...data, activeBotId: b.id })}>
              <strong>{b.name}</strong> {b.id === bot.id && <span className="pill">active</span>}
              <div className="small">{VOICE_STYLE_PRESETS[b.voiceStyle].label} · {data.knowledge.filter((k) => k.botId === b.id).length} taught · {data.vcFiles.filter((f) => f.botId === b.id).length} files</div>
            </button>
          ))}
        </div>
      </div>

      <div className="card">
        <h3>Create a new bot</h3>
        <label>Her name</label>
        <input type="text" value={newBotName} placeholder="e.g. Trader" onChange={(e) => setNewBotName(e.target.value)} />
        <label>Personality</label>
        <select value={newBotPersonality} onChange={(e) => setNewBotPersonality(e.target.value)}>
          {PERSONALITY_PRESETS.map((p) => (
            <option key={p.label} value={p.personality}>{p.label} — {p.personality}</option>
          ))}
        </select>
        <label>Voice style</label>
        {(Object.keys(VOICE_STYLE_PRESETS) as VoiceStyle[]).map((style) => (
          <button key={style} className={`voice-opt ${newBotVoice === style ? 'active' : ''}`} onClick={() => setNewBotVoice(style)}>
            <strong>{VOICE_STYLE_PRESETS[style].label}</strong>
            <div className="small">{VOICE_STYLE_PRESETS[style].blurb}</div>
          </button>
        ))}
        <button className="btn" onClick={createBot} disabled={!newBotName.trim()}>Create bot</button>
      </div>

      <div className="card">
        <h3>{bot.name} — profile</h3>
        <label>Name</label>
        <input type="text" value={name} onChange={(e) => setName(e.target.value)} />
        <label>Personality</label>
        <textarea value={personality} onChange={(e) => setPersonality(e.target.value)} />
        <label>Instructions</label>
        <textarea value={instructions} onChange={(e) => setInstructions(e.target.value)} />
        <div className="row">
          <button className="btn" onClick={() => updateBot({ name: name.trim() || bot.name, personality, instructions })}>Save profile</button>
          {data.bots.length > 1 && (
            confirmDelete === bot.id ? (
              <>
                <button className="btn danger" onClick={() => deleteBot(bot.id)}>Yes, delete {bot.name}</button>
                <button className="btn ghost" onClick={() => setConfirmDelete(null)}>Keep her</button>
              </>
            ) : (
              <button className="btn danger" onClick={() => setConfirmDelete(bot.id)}>Delete bot</button>
            )
          )}
        </div>
      </div>

      <div className="card">
        <h3>{bot.name} — voice</h3>
        <p className="small">Original device voices in the chosen style — never recordings or clones of the real people.</p>
        {(Object.keys(VOICE_STYLE_PRESETS) as VoiceStyle[]).map((style) => (
          <div key={style}>
            <button
              className={`voice-opt ${bot.voiceStyle === style ? 'active' : ''}`}
              onClick={() => {
                const preset = VOICE_STYLE_PRESETS[style]
                updateBot({ voiceStyle: style, voicePitch: preset.pitch, voiceRate: preset.rate })
              }}
            >
              <strong>{VOICE_STYLE_PRESETS[style].label}</strong>
              <div className="small">{VOICE_STYLE_PRESETS[style].blurb}</div>
            </button>
          </div>
        ))}
        <div className="row">
          <button className="btn ghost" onClick={() => playVoiceSample(bot, setSpeakingSample)}>{speakingSample ? 'Playing…' : '▶ Play voice sample'}</button>
          <button className="btn ghost" onClick={() => updateBot({ voiceEnabled: !bot.voiceEnabled })}>
            Voice {bot.voiceEnabled ? 'on' : 'off'}
          </button>
        </div>
        <label>Pitch ({bot.voicePitch}%)</label>
        <input type="range" min={50} max={150} value={bot.voicePitch} onChange={(e) => updateBot({ voicePitch: Number(e.target.value) })} style={{ width: '100%' }} />
        <label>Speed ({bot.voiceRate}%)</label>
        <input type="range" min={50} max={150} value={bot.voiceRate} onChange={(e) => updateBot({ voiceRate: Number(e.target.value) })} style={{ width: '100%' }} />
        <label>
          <input type="checkbox" checked={bot.autoLearn} onChange={(e) => updateBot({ autoLearn: e.target.checked })} /> Auto-learn memories from chat
        </label>
      </div>

      <div className="card">
        <h3>Teach {bot.name}</h3>
        <label>A fact</label>
        <input type="text" value={fact} placeholder="e.g. My land is at 6420 Amos Trl NE" onChange={(e) => setFact(e.target.value)} />
        <button className="btn ghost small" onClick={() => { addKnowledge('fact', fact, ''); setFact('') }}>Teach fact</button>
        <label>Q &amp; A — question</label>
        <input type="text" value={qaQ} placeholder="e.g. Where is my land?" onChange={(e) => setQaQ(e.target.value)} />
        <label>Answer</label>
        <input type="text" value={qaA} placeholder="e.g. 6420 Amos Trl NE, Brunswick County, NC" onChange={(e) => setQaA(e.target.value)} />
        <button className="btn ghost small" onClick={() => { addKnowledge('qa', qaQ, qaA); setQaQ(''); setQaA('') }}>Teach Q&amp;A</button>
        <label>Import — one fact per line, or Q: / A: pairs</label>
        <textarea value={importText} placeholder={'My name is Darell Mosley\nQ: Where is my land?\nA: 6420 Amos Trl NE'} onChange={(e) => setImportText(e.target.value)} />
        <button className="btn ghost small" onClick={importKnowledge}>Import</button>
        {knowledge.length === 0 ? (
          <p className="muted">Nothing taught yet — she starts blank.</p>
        ) : (
          knowledge.map((k) => (
            <div key={k.id} className="file-item">
              <span>📚 <strong>{k.kind === 'qa' ? 'Q: ' : ''}</strong>{k.title}{k.body ? ` — ${k.body}` : ''}</span>
              <button className="btn ghost small" onClick={() => setData({ ...data, knowledge: data.knowledge.filter((x) => x.id !== k.id) })}>Delete</button>
            </div>
          ))
        )}
      </div>

      <div className="card">
        <h3>Memories</h3>
        {memories.length === 0 ? (
          <p className="muted">No long-term memories yet. Say "Remember that…" in chat.</p>
        ) : (
          memories.map((m) => (
            <div key={m.id} className="file-item">
              <span>🧠 {m.content}</span>
              <button className="btn ghost small" onClick={() => setData({ ...data, memories: data.memories.filter((x) => x.id !== m.id) })}>Delete</button>
            </div>
          ))
        )}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Computer — virtual computer / VM
// ---------------------------------------------------------------------------

function ComputerView({ data, setData }: { data: StoreData; setData: (d: StoreData) => void }) {
  const bot = activeBot(data)
  const files = data.vcFiles.filter((f) => f.botId === bot.id).sort((a, b) => b.updatedAt - a.updatedAt)
  const [openId, setOpenId] = useState<number | null>(null)
  const [editContent, setEditContent] = useState('')
  const [newName, setNewName] = useState('')
  const [newKind, setNewKind] = useState<'file' | 'note' | 'code'>('note')
  const [newContent, setNewContent] = useState('')
  const [jsCode, setJsCode] = useState("console.log('Hello from Megan');\nconsole.log(2 + 2);")
  const [jsOut, setJsOut] = useState('')
  const [termLines, setTermLines] = useState<string[]>(['megan@phone:~$ type help'])
  const [termInput, setTermInput] = useState('')

  const openFile = files.find((f) => f.id === openId) ?? null

  const createFile = () => {
    if (!newName.trim()) return
    const now = Date.now()
    const file: VcFile = { id: nextId(data), botId: bot.id, name: newName.trim(), kind: newKind, content: newContent, createdAt: now, updatedAt: now }
    setData({ ...bump(data), vcFiles: [...data.vcFiles, file] })
    setNewName('')
    setNewContent('')
    setOpenId(file.id)
    setEditContent(file.content)
  }

  const saveOpen = () => {
    if (!openFile) return
    setData({ ...data, vcFiles: data.vcFiles.map((f) => (f.id === openFile.id ? { ...f, content: editContent, updatedAt: Date.now() } : f)) })
  }

  const runTerminal = () => {
    const out = terminalCommand(termInput, files)
    setTermLines((prev) => [...prev, `megan@phone:~$ ${termInput}`, out === '__CLEAR__' ? '' : out].filter((l) => l !== ''))
    if (out === '__CLEAR__') setTermLines([])
    setTermInput('')
  }

  return (
    <div className="view">
      <h2>{bot.name}'s computer</h2>
      <p className="lede">Her own virtual computer — files, notes, and code live on this phone, per bot. Nothing leaves the device.</p>

      <div className="card">
        <h3>Files ({files.length})</h3>
        {files.length === 0 && <p className="muted">No files yet. Ask her in chat to make a checklist or a plan, or create one below.</p>}
        {files.map((f) => (
          <div key={f.id} className="file-item">
            <button className="btn ghost small" onClick={() => { setOpenId(f.id); setEditContent(f.content) }}>
              {f.kind === 'code' ? '💻' : f.kind === 'note' ? '📝' : '📄'} {f.name}
            </button>
            <button className="btn ghost small" onClick={() => setData({ ...data, vcFiles: data.vcFiles.filter((x) => x.id !== f.id), })}>Delete</button>
          </div>
        ))}
      </div>

      {openFile && (
        <div className="card">
          <h3>{openFile.name}</h3>
          <textarea value={editContent} onChange={(e) => setEditContent(e.target.value)} style={{ minHeight: 160 }} />
          <div className="row">
            <button className="btn" onClick={saveOpen}>Save</button>
            <button className="btn ghost" onClick={() => setOpenId(null)}>Close</button>
          </div>
        </div>
      )}

      <div className="card">
        <h3>New file / note / code</h3>
        <label>Name</label>
        <input type="text" value={newName} placeholder="e.g. brigadier-checklist.txt" onChange={(e) => setNewName(e.target.value)} />
        <label>Type</label>
        <select value={newKind} onChange={(e) => setNewKind(e.target.value as 'file' | 'note' | 'code')}>
          <option value="note">Note</option>
          <option value="file">File</option>
          <option value="code">Code</option>
        </select>
        <label>Content</label>
        <textarea value={newContent} onChange={(e) => setNewContent(e.target.value)} />
        <button className="btn" onClick={createFile} disabled={!newName.trim()}>Create</button>
      </div>

      <div className="card">
        <h3>JS runner</h3>
        <p className="small">Runs on this phone only — no network, no device access.</p>
        <textarea value={jsCode} onChange={(e) => setJsCode(e.target.value)} style={{ minHeight: 110, fontFamily: 'monospace' }} />
        <button
          className="btn"
          onClick={() => {
            const r = runJs(jsCode)
            setJsOut(r.error ? `Error: ${r.error}\n${r.output}` : r.output)
          }}
        >
          Run code
        </button>
        {jsOut && <pre className="code">{jsOut}</pre>}
      </div>

      <div className="card">
        <h3>Terminal</h3>
        <div className="terminal">{termLines.join('\n')}</div>
        <div className="terminal-input">
          <input
            type="text"
            value={termInput}
            placeholder="help"
            onChange={(e) => setTermInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') runTerminal() }}
          />
          <button className="btn" onClick={runTerminal}>Run</button>
        </div>
        <p className="small">Commands: help, ls, cat &lt;name&gt;, echo, date, whoami, clear</p>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Setup — AI key, backup, permissions, about
// ---------------------------------------------------------------------------

function SetupView({ data, setData }: { data: StoreData; setData: (d: StoreData) => void }) {
  const [ai, setAi] = useState<AiSettings>(data.ai)
  const [showKey, setShowKey] = useState(false)
  const [saved, setSaved] = useState('')
  const [importJson, setImportJson] = useState('')
  const [reminderText, setReminderText] = useState('')
  const [reminderMins, setReminderMins] = useState('60')

  const saveAi = () => {
    setData({ ...data, ai })
    setSaved(ai.apiKey.trim() ? 'Saved. Online AI is on — replies will use your key and endpoint.' : 'Saved. No key — she stays in offline mode.')
  }

  const scheduleReminder = async () => {
    if (!reminderText.trim()) return
    try {
      const { LocalNotifications } = await import('@capacitor/local-notifications')
      await LocalNotifications.requestPermissions()
      await LocalNotifications.schedule({
        notifications: [
          {
            title: 'Megan reminder',
            body: reminderText.trim(),
            id: Math.floor(Math.random() * 100000),
            schedule: { at: new Date(Date.now() + Number(reminderMins) * 60000) },
          },
        ],
      })
      setSaved(`Reminder set for ${reminderMins} minutes from now: "${reminderText.trim()}"`)
      setReminderText('')
    } catch {
      setSaved('Notifications are not available here — on the installed app, allow Notifications for Megan in Android Settings, then try again.')
    }
  }

  const downloadBackup = () => {
    const blob = new Blob([exportStore(data)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'megan-backup.json'
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="view">
      <h2>Setup</h2>
      <p className="lede">Your AI key, backups, and permissions. Everything here stays on this phone.</p>

      {data.ai.apiKey.trim() ? (
        <div className="notice ok">Online AI is on — {data.ai.model} at {data.ai.baseUrl}. Your key is stored only on this phone.</div>
      ) : (
        <div className="notice">Offline mode — she answers from what you taught her. Add a key below for full online AI.</div>
      )}

      <div className="card">
        <h3>Online AI (your key, your choice)</h3>
        <p className="small">
          Megan has no brain of her own outside Muse — she needs an AI key to answer online. Get one from OpenAI (platform.openai.com → API keys) or any OpenAI-compatible provider, paste it here, and it lives only on this phone. Never share it with anyone, and never paste it into a chat.
        </p>
        <label>AI API key</label>
        <input type={showKey ? 'text' : 'password'} value={ai.apiKey} placeholder="sk-…" onChange={(e) => setAi({ ...ai, apiKey: e.target.value })} autoComplete="off" />
        <button className="btn ghost small" onClick={() => setShowKey((v) => !v)}>{showKey ? 'Hide key' : 'Show key'}</button>
        <label>API base URL</label>
        <input type="url" value={ai.baseUrl} onChange={(e) => setAi({ ...ai, baseUrl: e.target.value })} placeholder="https://api.openai.com/v1" />
        <label>Model</label>
        <input type="text" value={ai.model} onChange={(e) => setAi({ ...ai, model: e.target.value })} placeholder="gpt-4o-mini" />
        <div className="row">
          <button className="btn" onClick={saveAi}>Save AI settings</button>
          <button className="btn ghost" onClick={() => { setAi({ ...ai, apiKey: '' }); setData({ ...data, ai: { ...ai, apiKey: '' } }); setSaved('Key removed — back to offline mode.') }}>Remove key</button>
        </div>
        {saved && <p className="small" style={{ marginTop: 8 }}>{saved}</p>}
      </div>

      <div className="card">
        <h3>Reminder</h3>
        <label>Remind me to…</label>
        <input type="text" value={reminderText} placeholder="e.g. Call Patrick Nunn about the Brigadier" onChange={(e) => setReminderText(e.target.value)} />
        <label>In how many minutes?</label>
        <input type="text" value={reminderMins} onChange={(e) => setReminderMins(e.target.value.replace(/[^0-9]/g, '') || '60')} />
        <button className="btn" onClick={() => void scheduleReminder()} disabled={!reminderText.trim()}>Set reminder</button>
      </div>

      <div className="card">
        <h3>Backup &amp; restore</h3>
        <p className="small">Backs up every bot, chat, taught fact, memory, and file as one JSON file on this phone.</p>
        <div className="row">
          <button className="btn ghost" onClick={downloadBackup}>Download backup</button>
        </div>
        <label>Restore from backup JSON</label>
        <textarea value={importJson} placeholder='Paste a megan-backup.json here…' onChange={(e) => setImportJson(e.target.value)} />
        <button
          className="btn ghost"
          onClick={() => {
            const restored = importStore(importJson)
            if (restored) { setData(restored); setSaved('Backup restored.') } else { setSaved('That backup did not load — check you pasted the whole file.') }
          }}
        >
          Restore backup
        </button>
      </div>

      <div className="card">
        <h3>About this app</h3>
        <dl className="kv">
          <dt>App</dt><dd>Megan — Personal Agent Bot, v1.0.0</dd>
          <dt>Package</dt><dd>com.darell.megan</dd>
          <dt>Storage</dt><dd>On this phone only (localStorage). No account, no server.</dd>
          <dt>Voices</dt><dd>Your phone's own speech engine, in Megan Fox style or Cardi B style — original voices in those styles, not recordings or clones.</dd>
          <dt>Face</dt><dd>Original generated character portrait, not a real person.</dd>
        </dl>
        <p className="small" style={{ marginTop: 10 }}>
          She cannot reach your email, calendar, bank, or other apps, and she cannot trade or sign anything. For automatic background checks (like the ZEC bot watchdog), use scheduled tasks in Muse — this app only runs while you have it open.
        </p>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// App shell
// ---------------------------------------------------------------------------

const TABS: { id: Tab; label: string }[] = [
  { id: 'chat', label: 'Chat' },
  { id: 'video', label: 'Video' },
  { id: 'bots', label: 'My bots' },
  { id: 'computer', label: 'Computer' },
  { id: 'setup', label: 'Setup' },
]

export default function App() {
  const [data, setData] = useState<StoreData>(() => loadStore())
  const [tab, setTab] = useState<Tab>('chat')
  const [showBots, setShowBots] = useState(false)
  const bot = activeBot(data)

  useEffect(() => saveStore(data), [data])

  return (
    <div className="app">
      <header className="app-header">
        <button className="bot-switcher" onClick={() => setShowBots((v) => !v)} aria-expanded={showBots}>
          <img className="avatar" src={neutralImg} alt={bot.name} />
          <span>
            <span className="bot-name">{bot.name} ▾</span>
            <br />
            <span className="bot-sub">{VOICE_STYLE_PRESETS[bot.voiceStyle].label} · {data.bots.length} bot{data.bots.length === 1 ? '' : 's'}</span>
          </span>
        </button>
        <button className="header-btn" onClick={() => setTab('setup')}>⚙️ Setup</button>
      </header>

      {showBots && (
        <div className="card" style={{ margin: '10px 12px 0' }}>
          <h3>Switch bot</h3>
          {data.bots.map((b) => (
            <button key={b.id} className={`voice-opt ${b.id === bot.id ? 'active' : ''}`} onClick={() => { setData({ ...data, activeBotId: b.id }); setShowBots(false) }}>
              <strong>{b.name}</strong>
              <div className="small">{VOICE_STYLE_PRESETS[b.voiceStyle].label}</div>
            </button>
          ))}
          <button className="btn ghost small" onClick={() => { setShowBots(false); setTab('bots') }}>+ Create a new bot</button>
        </div>
      )}

      <nav className="tabs" aria-label="Sections">
        {TABS.map((t) => (
          <button key={t.id} className={`tab ${tab === t.id ? 'active' : ''}`} aria-current={tab === t.id ? 'page' : undefined} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </nav>

      <main className="main">
        {tab === 'chat' && <ChatView data={data} setData={setData} />}
        {tab === 'video' && <VideoView data={data} setData={setData} />}
        {tab === 'bots' && <BotsView data={data} setData={setData} />}
        {tab === 'computer' && <ComputerView data={data} setData={setData} />}
        {tab === 'setup' && <SetupView data={data} setData={setData} />}
      </main>
    </div>
  )
}
