import { useEffect, useState } from 'react'
import neutralImg from '../assets/megan-v2-neutral.webp'
import smileImg from '../assets/megan-v2-smile.webp'
import speakingImg from '../assets/megan-v2-speaking.webp'

// ---------------------------------------------------------------------------
// Megan's face — the original generated character (long dark hair, striking
// eyes). Three portraits crossfade between calm / listening / speaking,
// with a slow camera drift, breathing sway, blinking, and a lip-sync bar
// while she is speaking. Pure CSS/JS animation — no video files.
// Eye line ≈35% height, mouth ≈50%, so the blink + lip overlays line up.
// ---------------------------------------------------------------------------

export type FaceState = 'calm' | 'listening' | 'speaking' | 'thinking'

export function Face({ state, name }: { state: FaceState; name: string }) {
  const [blink, setBlink] = useState(false)

  useEffect(() => {
    let alive = true
    let t1: ReturnType<typeof setTimeout> | undefined
    let t2: ReturnType<typeof setTimeout> | undefined
    const loop = () => {
      if (!alive) return
      t1 = setTimeout(() => {
        if (!alive) return
        setBlink(true)
        t2 = setTimeout(() => {
          if (!alive) return
          setBlink(false)
          loop()
        }, 160)
      }, 2200 + Math.random() * 2800)
    }
    loop()
    return () => {
      alive = false
      if (t1) clearTimeout(t1)
      if (t2) clearTimeout(t2)
    }
  }, [])

  const img = state === 'speaking' ? speakingImg : state === 'listening' ? smileImg : neutralImg
  const status =
    state === 'speaking' ? 'Speaking…' : state === 'listening' ? 'Listening…' : state === 'thinking' ? 'Thinking…' : 'Here with you'

  return (
    <div className="face" aria-label={`Video chat with ${name}`}>
      <div className="face-drift">
        <img key={img} src={img} alt={`${name} — original character portrait`} className="face-img" />
        {/* blink lids */}
        <div className={`face-blink ${blink ? 'closed' : ''}`} aria-hidden="true" />
        {/* lip-sync bar, shown while she speaks */}
        {state === 'speaking' && <div className="face-lips" aria-hidden="true" />}
        <div className="face-status">
          <span className="face-dot" /> {status}
        </div>
      </div>
    </div>
  )
}
