'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Loader2, Mic, MicOff, PhoneOff, Volume2 } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'

interface HttpVoiceRoomProps {
  onClose: () => void
  model: string
}

type VoiceStatus = 'ready' | 'recording' | 'processing' | 'speaking'

const MAX_RECORDING_BYTES = 4 * 1024 * 1024
const SILENT_AUDIO_DATA_URI = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA='

function preferredMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return ''

  const candidates = [
    'audio/mp4',
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/ogg;codecs=opus',
  ]

  return candidates.find((mimeType) => MediaRecorder.isTypeSupported(mimeType)) || ''
}

async function getAuthHeaders(): Promise<Record<string, string>> {
  const {
    data: { session },
  } = await supabase.auth.getSession()

  return session?.access_token
    ? { Authorization: `Bearer ${session.access_token}` }
    : {}
}

export default function HttpVoiceRoom({ onClose, model }: HttpVoiceRoomProps) {
  const [status, setStatus] = useState<VoiceStatus>('ready')
  const [transcript, setTranscript] = useState('')
  const [responseText, setResponseText] = useState('')
  const [audioUrl, setAudioUrl] = useState<string | null>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const playerRef = useRef<HTMLAudioElement | null>(null)

  const stopMediaStream = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
  }, [])

  const clearAudioUrl = useCallback(() => {
    if (audioUrl) URL.revokeObjectURL(audioUrl)
  }, [audioUrl])

  useEffect(() => {
    return () => {
      stopMediaStream()
      playerRef.current?.pause()
      clearAudioUrl()
    }
  }, [clearAudioUrl, stopMediaStream])

  const primeAudio = useCallback(() => {
    if (typeof window === 'undefined') return
    const player = playerRef.current || new Audio()
    player.setAttribute('playsinline', 'true')
    player.preload = 'auto'
    player.muted = true
    player.src = SILENT_AUDIO_DATA_URI
    playerRef.current = player
    const unlockPromise = player.play()
    unlockPromise
      .then(() => {
        player.pause()
        player.currentTime = 0
        player.muted = false
      })
      .catch(() => {
        // iOS may still require the visible audio control; speakResponse handles that fallback.
      })
  }, [])

  const speakResponse = useCallback(async (text: string) => {
    const headers = await getAuthHeaders()
    const response = await fetch('/api/tts', {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ text, voice: 'tr-TR-AhmetNeural' }),
    })

    if (!response.ok) {
      const data = await response.json().catch(() => ({}))
      throw new Error(data.detail || 'Sesli yanıt oluşturulamadı')
    }

    const blob = await response.blob()
    if (!blob.size) throw new Error('Sesli yanıt boş döndü')

    if (audioUrl) URL.revokeObjectURL(audioUrl)
    const nextAudioUrl = URL.createObjectURL(blob)
    setAudioUrl(nextAudioUrl)

    const player = playerRef.current || new Audio()
    player.setAttribute('playsinline', 'true')
    player.preload = 'auto'
    player.pause()
    player.muted = false
    player.src = nextAudioUrl
    player.load()
    playerRef.current = player
    player.onended = () => setStatus('ready')
    player.onerror = () => {
      setStatus('ready')
      toast.error('Sesli yanıt oynatılamadı. Alttaki oynatıcıyı kullanın.')
    }

    try {
      await player.play()
    } catch {
      setStatus('ready')
      toast.message('Yanıt hazır. iPhone güvenlik kuralı nedeniyle alttaki oynatıcıdan başlatabilirsiniz.')
    }
  }, [audioUrl])

  const processRecording = useCallback(async () => {
    const mimeType = recorderRef.current?.mimeType || 'audio/mp4'
    const extension = mimeType.includes('mp4') ? 'm4a' : mimeType.includes('ogg') ? 'ogg' : 'webm'
    const audio = new Blob(chunksRef.current, { type: mimeType })
    chunksRef.current = []
    stopMediaStream()

    if (audio.size < 1000) {
      setStatus('ready')
      throw new Error('Ses kaydı çok kısa. Lütfen tekrar deneyin.')
    }
    if (audio.size > MAX_RECORDING_BYTES) {
      setStatus('ready')
      throw new Error('Ses kaydı çok büyük. Lütfen daha kısa konuşun.')
    }

    setStatus('processing')
    const headers = await getAuthHeaders()
    const formData = new FormData()
    formData.append('audio', audio, `lumina-voice.${extension}`)

    const sttResponse = await fetch('/api/stt', {
      method: 'POST',
      headers,
      credentials: 'include',
      body: formData,
    })
    const sttData = await sttResponse.json().catch(() => ({}))
    if (!sttResponse.ok) {
      throw new Error(sttData.detail || 'Sesiniz yazıya çevrilemedi')
    }

    const text = String(sttData.text || '').trim()
    if (!text) throw new Error('Sesiniz anlaşılmadı. Daha net ve kısa konuşmayı deneyin.')
    setTranscript(text)

    const chatResponse = await fetch('/api/chat', {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        messages: [
          {
            role: 'system',
            content: 'Sen Lumina adında Türkçe konuşan bir sesli asistansın. Kullanıcının sorusunu eksiksiz yanıtla; doğal, anlaşılır ve doğrudan konuş. Gereksiz Markdown, emoji ve uzun listeler kullanma. Yanıtı yalnızca birkaç kelimeye kısaltma; gerektiğinde 2-5 cümleyle açıkla.',
          },
          { role: 'user', content: text },
        ],
        model_name: model,
        session_id: '',
        max_tokens: 512,
        fast_mode: false,
        stream: false,
        agent_mode: false,
        use_mem0: false,
        use_rag: false,
        web_search: false,
      }),
    })
    const chatData = await chatResponse.json().catch(() => ({}))
    if (!chatResponse.ok) {
      throw new Error(chatData.detail || 'Lumina yanıt oluşturamadı')
    }

    const answer = String(chatData.response || '').trim()
    if (!answer) throw new Error('Lumina boş bir yanıt verdi')
    setResponseText(answer)
    setStatus('speaking')
    await speakResponse(answer)
  }, [model, primeAudio, speakResponse, stopMediaStream])

  const startRecording = useCallback(async () => {
    if (!window.isSecureContext) {
      toast.error('Mikrofon yalnızca HTTPS üzerinden kullanılabilir.')
      return
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      toast.error('Bu tarayıcı ses kaydını desteklemiyor.')
      return
    }

    try {
      // This call must happen before the first await so iOS can associate audio playback with the tap.
      primeAudio()
      playerRef.current?.pause()
      clearAudioUrl()
      setAudioUrl(null)
      setTranscript('')
      setResponseText('')

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      })
      streamRef.current = stream
      chunksRef.current = []

      const mimeType = preferredMimeType()
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 32000 })
        : new MediaRecorder(stream)
      recorderRef.current = recorder
      recorder.ondataavailable = (event) => {
        if (event.data.size) chunksRef.current.push(event.data)
      }
      recorder.onerror = () => {
        stopMediaStream()
        setStatus('ready')
        toast.error('Ses kaydı sırasında bir hata oluştu.')
      }
      recorder.onstop = () => {
        void processRecording().catch((error) => {
          setStatus('ready')
          toast.error(error instanceof Error ? error.message : 'Sesli istek tamamlanamadı')
        })
      }

      recorder.start()
      setStatus('recording')
    } catch (error) {
      stopMediaStream()
      setStatus('ready')
      toast.error(error instanceof Error ? error.message : 'Mikrofon izni alınamadı')
    }
  }, [clearAudioUrl, primeAudio, processRecording, stopMediaStream])

  const stopRecording = useCallback(() => {
    if (recorderRef.current?.state === 'recording') {
      recorderRef.current.stop()
    }
  }, [])

  const statusText = {
    ready: 'Konuşmak için mikrofona dokunun',
    recording: 'Dinliyorum... Bitirdiğinizde tekrar dokunun.',
    processing: 'Söylediklerinizi işliyorum...',
    speaking: 'Lumina yanıtlıyor...',
  }[status]

  const isBusy = status === 'processing' || status === 'speaking'

  return (
    <div className="fixed inset-0 z-50 flex min-h-[100dvh] items-center justify-center bg-black/70 p-4 backdrop-blur-xl safe-area-x safe-area-bottom">
      <div className="flex h-full min-h-[560px] w-full max-w-xl flex-col justify-between rounded-3xl border border-white/10 bg-zinc-950/90 p-5 shadow-2xl sm:p-8">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="font-dmmono text-xs uppercase tracking-[0.2em] text-primary">Düşük bellekli ses modu</p>
            <h2 className="mt-2 text-lg font-semibold text-white">Lumina ile konuşun</h2>
            <p className="mt-1 text-sm text-white/55">iPhone ve sınırlı sunucular için kararlı ses akışı</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Sesli asistanı kapat"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/10 text-white transition hover:bg-white/20"
          >
            <PhoneOff size={20} />
          </button>
        </div>

        <div className="flex flex-1 flex-col items-center justify-center gap-7 py-8 text-center">
          <div className={`flex h-40 w-40 items-center justify-center rounded-full border border-primary/30 bg-primary/10 shadow-[0_0_80px_rgba(255,64,23,0.18)] transition ${status === 'recording' ? 'scale-105 animate-pulse' : ''}`}>
            {isBusy ? <Loader2 className="h-14 w-14 animate-spin text-primary" /> : status === 'recording' ? <Mic className="h-14 w-14 text-primary" /> : <MicOff className="h-14 w-14 text-white/70" />}
          </div>
          <div className="space-y-2">
            <p className="font-dmmono text-lg text-white">{statusText}</p>
            <p className="text-sm text-white/45">Model: <span className="text-primary">{model}</span></p>
          </div>

          {(transcript || responseText) && (
            <div className="w-full space-y-3 rounded-2xl border border-white/10 bg-white/[0.04] p-4 text-left">
              {transcript && <p className="text-sm text-white/65"><span className="font-medium text-white">Siz:</span> {transcript}</p>}
              {responseText && <p className="text-sm text-white/80"><span className="font-medium text-primary">Lumina:</span> {responseText}</p>}
            </div>
          )}

          <div
            className={audioUrl
              ? 'flex w-full items-center gap-3 rounded-xl border border-primary/20 bg-primary/5 p-3'
              : 'absolute h-px w-px overflow-hidden opacity-0'}
            aria-hidden={!audioUrl}
          >
            <Volume2 className="h-5 w-5 shrink-0 text-primary" />
            <audio
              ref={playerRef}
              controls={Boolean(audioUrl)}
              autoPlay={Boolean(audioUrl)}
              playsInline
              preload="auto"
              className="h-9 w-full"
            />
          </div>
        </div>

        <div className="flex justify-center pb-2">
          <button
            type="button"
            onClick={status === 'recording' ? stopRecording : startRecording}
            disabled={isBusy}
            aria-label={status === 'recording' ? 'Kaydı bitir' : 'Konuşmaya başla'}
            className={`flex h-20 w-20 items-center justify-center rounded-full border border-white/10 shadow-xl transition disabled:cursor-not-allowed disabled:opacity-50 ${status === 'recording' ? 'bg-red-500 text-white hover:bg-red-400' : 'bg-primary text-background hover:bg-primary/90'}`}
          >
            {status === 'recording' ? <MicOff size={32} /> : <Mic size={32} />}
          </button>
        </div>
      </div>
    </div>
  )
}
