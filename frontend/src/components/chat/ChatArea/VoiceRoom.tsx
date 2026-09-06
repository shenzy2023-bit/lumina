'use client'

import React, { useState, useEffect, useRef, useCallback } from 'react'
import {
  Mic,
  MicOff,
  PhoneOff,
  Loader2,
  Volume2,
  Sparkles,
  Settings2,
  Hand,
  MessageSquare,
  ChevronDown,
  RotateCcw,
} from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'
import { toast } from 'sonner'
import { useStore } from '@/store'
import type { ChatMessage } from '@/types/os'
import { supabase } from '@/lib/supabase'

interface VoiceRoomProps {
  onClose: () => void
}

type VoiceStatus = 'ready' | 'listening' | 'thinking' | 'speaking'

interface VoiceTurn {
  id: string
  role: 'user' | 'assistant'
  text: string
  timestamp: string
}

interface VoiceOption {
  id: string
  label: string
  lang: string
}

interface SpeechRecognitionItem {
  transcript: string
}

interface SpeechRecognitionList {
  [index: number]: {
    [index: number]: SpeechRecognitionItem
    isFinal: boolean
  }
  length: number
}

interface SpeechRecognitionEventLike extends Event {
  resultIndex: number
  results: SpeechRecognitionList
}

interface SpeechRecognitionErrorLike extends Event {
  error: string
}

interface SpeechRecognitionLike extends EventTarget {
  continuous: boolean
  interimResults: boolean
  lang: string
  start: () => void
  stop: () => void
  abort: () => void
  onstart: ((this: SpeechRecognitionLike, ev: Event) => void) | null
  onresult: ((this: SpeechRecognitionLike, ev: SpeechRecognitionEventLike) => void) | null
  onerror: ((this: SpeechRecognitionLike, ev: SpeechRecognitionErrorLike) => void) | null
  onend: ((this: SpeechRecognitionLike, ev: Event) => void) | null
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike

const AVAILABLE_VOICES: VoiceOption[] = [
  { id: 'tr-TR-AhmetNeural', label: '🇹🇷 Ahmet (Doğal Erkek)', lang: 'tr-TR' },
  { id: 'tr-TR-EmelNeural', label: '🇹🇷 Emel (Doğal Kadın)', lang: 'tr-TR' },
  { id: 'en-US-JennyNeural', label: '🇬🇧 Jenny (Doğal Kadın)', lang: 'en-US' },
  { id: 'en-US-GuyNeural', label: '🇬🇧 Guy (Doğal Erkek)', lang: 'en-US' },
]

const SPEED_OPTIONS = [
  { label: '0.9x', value: '-10%' },
  { label: '1.0x', value: '+0%' },
  { label: '1.15x', value: '+15%' },
  { label: '1.25x', value: '+25%' },
]

export default function VoiceRoom({ onClose }: VoiceRoomProps) {
  const { selectedModel, setMessages } = useStore()
  const activeModel = selectedModel || 'gemini/gemini-2.5-flash'

  // State
  const [status, setStatus] = useState<VoiceStatus>('ready')
  const [isHandsFree, setIsHandsFree] = useState(true)
  const [isMuted, setIsMuted] = useState(false)
  const [selectedVoice, setSelectedVoice] = useState('tr-TR-AhmetNeural')
  const [speechSpeed, setSpeechSpeed] = useState('+0%')
  const [showSettings, setShowSettings] = useState(false)
  const [showTranscriptDrawer, setShowTranscriptDrawer] = useState(false)

  // Speech & Conversation
  const [liveTranscript, setLiveTranscript] = useState('')
  const [conversationTurns, setConversationTurns] = useState<VoiceTurn[]>([])

  // Audio & Visualizer refs
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const audioContextRef = useRef<AudioContext | null>(null)
  const analyserRef = useRef<AnalyserNode | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const animationFrameRef = useRef<number | null>(null)
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null)

  // Speech Recognition ref
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null)
  const silenceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const isComponentMounted = useRef(true)

  // Auth Header helper
  const getAuthHeaders = useCallback(async (): Promise<Record<string, string>> => {
    try {
      const { data: { session } } = await supabase.auth.getSession()
      return session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}
    } catch {
      return {}
    }
  }, [])

  // 1. Initialize Audio Context and Analyser
  const initAudio = useCallback(async () => {
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        toast.error('Mikrofon bu tarayıcıda desteklenmiyor.')
        return false
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      })
      streamRef.current = stream

      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      const ctx = new AudioCtx()
      audioContextRef.current = ctx

      const analyser = ctx.createAnalyser()
      analyser.fftSize = 64
      analyser.smoothingTimeConstant = 0.8
      analyserRef.current = analyser

      const source = ctx.createMediaStreamSource(stream)
      source.connect(analyser)

      return true
    } catch (err) {
      console.warn('Mikrofon erişimi alınamadı:', err)
      toast.error('Mikrofon erişimi reddedildi.')
      return false
    }
  }, [])

  // 2. Audio Visualizer Canvas Loop
  useEffect(() => {
    let phase = 0

    const draw = () => {
      const canvas = canvasRef.current
      if (!canvas) return
      const ctx = canvas.getContext('2d')
      if (!ctx) return

      const width = canvas.width
      const height = canvas.height
      const centerX = width / 2
      const centerY = height / 2

      ctx.clearRect(0, 0, width, height)

      let volume = 0
      if (analyserRef.current && status === 'listening') {
        const dataArray = new Uint8Array(analyserRef.current.frequencyBinCount)
        analyserRef.current.getByteFrequencyData(dataArray)
        const sum = dataArray.reduce((acc, val) => acc + val, 0)
        volume = sum / dataArray.length / 255
      } else if (status === 'speaking') {
        volume = 0.35 + Math.sin(phase * 4) * 0.2
      } else if (status === 'thinking') {
        volume = 0.15 + Math.sin(phase * 2) * 0.08
      } else {
        volume = 0.05
      }

      phase += 0.05

      // Base radius
      const baseRadius = 60 + volume * 35

      // Outer glow
      const glowGradient = ctx.createRadialGradient(
        centerX,
        centerY,
        baseRadius * 0.5,
        centerX,
        centerY,
        baseRadius * 2
      )
      if (status === 'listening') {
        glowGradient.addColorStop(0, 'rgba(16, 185, 129, 0.4)') // Emerald
        glowGradient.addColorStop(0.6, 'rgba(16, 185, 129, 0.1)')
        glowGradient.addColorStop(1, 'rgba(16, 185, 129, 0)')
      } else if (status === 'speaking') {
        glowGradient.addColorStop(0, 'rgba(239, 68, 68, 0.45)') // Crimson/Violet
        glowGradient.addColorStop(0.6, 'rgba(168, 85, 247, 0.15)')
        glowGradient.addColorStop(1, 'rgba(168, 85, 247, 0)')
      } else if (status === 'thinking') {
        glowGradient.addColorStop(0, 'rgba(245, 158, 11, 0.4)') // Amber
        glowGradient.addColorStop(0.6, 'rgba(245, 158, 11, 0.1)')
        glowGradient.addColorStop(1, 'rgba(245, 158, 11, 0)')
      } else {
        glowGradient.addColorStop(0, 'rgba(120, 120, 120, 0.25)')
        glowGradient.addColorStop(1, 'rgba(0, 0, 0, 0)')
      }

      ctx.fillStyle = glowGradient
      ctx.beginPath()
      ctx.arc(centerX, centerY, baseRadius * 2, 0, Math.PI * 2)
      ctx.fill()

      // Dynamic organic wave perimeter
      ctx.beginPath()
      const points = 36
      for (let i = 0; i <= points; i++) {
        const angle = (i / points) * Math.PI * 2
        const wave = Math.sin(angle * 6 + phase * 3) * (volume * 16)
        const r = baseRadius + wave
        const x = centerX + Math.cos(angle) * r
        const y = centerY + Math.sin(angle) * r
        if (i === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }
      ctx.closePath()

      // Inner Core Gradient
      const coreGrad = ctx.createLinearGradient(
        centerX - baseRadius,
        centerY - baseRadius,
        centerX + baseRadius,
        centerY + baseRadius
      )
      if (status === 'listening') {
        coreGrad.addColorStop(0, '#10b981')
        coreGrad.addColorStop(1, '#059669')
      } else if (status === 'speaking') {
        coreGrad.addColorStop(0, '#f97316')
        coreGrad.addColorStop(0.5, '#ec4899')
        coreGrad.addColorStop(1, '#8b5cf6')
      } else if (status === 'thinking') {
        coreGrad.addColorStop(0, '#fbbf24')
        coreGrad.addColorStop(1, '#d97706')
      } else {
        coreGrad.addColorStop(0, '#52525b')
        coreGrad.addColorStop(1, '#27272a')
      }

      ctx.fillStyle = coreGrad
      ctx.shadowColor = status === 'speaking' ? '#ec4899' : '#10b981'
      ctx.shadowBlur = 20
      ctx.fill()
      ctx.shadowBlur = 0

      // Core Highlight shine
      ctx.beginPath()
      ctx.arc(centerX - baseRadius * 0.3, centerY - baseRadius * 0.3, baseRadius * 0.25, 0, Math.PI * 2)
      ctx.fillStyle = 'rgba(255, 255, 255, 0.4)'
      ctx.fill()

      animationFrameRef.current = requestAnimationFrame(draw)
    }

    draw()

    return () => {
      if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current)
    }
  }, [status])

  // 3. Stop Assistant Voice & Barge-In
  const stopSpeaking = useCallback(() => {
    if (audioPlayerRef.current) {
      audioPlayerRef.current.pause()
      audioPlayerRef.current.currentTime = 0
    }
    if (window.speechSynthesis) {
      window.speechSynthesis.cancel()
    }
  }, [])

  // 4. Send query to AI and speak response
  const processAndRespond = useCallback(
    async (userInput: string) => {
      const cleanInput = userInput.trim()
      if (!cleanInput) {
        setStatus('ready')
        return
      }

      const userTurn: VoiceTurn = {
        id: `turn_${Date.now()}_u`,
        role: 'user',
        text: cleanInput,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      }
      setConversationTurns((prev) => [...prev, userTurn])
      setLiveTranscript('')
      setStatus('thinking')

      try {
        const headers = await getAuthHeaders()
        const chatRes = await fetch('/api/chat', {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            messages: [
              {
                role: 'system',
                content:
                  'Sen Lumina adında Türkçe konuşan samimi, son derece zeki ve canlı bir sesli asistansın. Yanıtlarını konuşma diline uygun, akıcı, doğrudan ve net ver. Asla markdown yıldızları (*, **), kod blokları, teknik liste işaretleri veya uzun linkler kullanma. Bir insan gibi konuş.',
              },
              { role: 'user', content: cleanInput },
            ],
            model_name: activeModel,
            session_id: '',
            max_tokens: 350,
            fast_mode: true,
            stream: false,
          }),
        })

        if (!chatRes.ok) {
          const errData = await chatRes.json().catch(() => ({}))
          throw new Error(errData.detail || 'Lumina yanıt üretemedi')
        }

        const chatData = await chatRes.json()
        const answer = String(chatData.response || '').trim()
        if (!answer) throw new Error('Boş yanıt alındı')

        const aiTurn: VoiceTurn = {
          id: `turn_${Date.now()}_a`,
          role: 'assistant',
          text: answer,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        }
        setConversationTurns((prev) => [...prev, aiTurn])

        // Play audio response via TTS
        setStatus('speaking')
        await playTTS(answer)
      } catch (error) {
        if (!isComponentMounted.current) return
        console.error('Ses işleme hatası:', error)
        toast.error(error instanceof Error ? error.message : 'Sesli yanıt oluşturulamadı')
        setStatus('ready')
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeModel, getAuthHeaders]
  )

  // 5. Text-To-Speech Playback with Fallback
  const playTTS = async (text: string) => {
    const cleanText = text
      .replace(/```[\s\S]*?```/g, '')
      .replace(/[*_#`~>]/g, '')
      .trim()

    try {
      const res = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: cleanText,
          voice: selectedVoice,
          rate: speechSpeed,
        }),
      })

      if (!res.ok) throw new Error('Backend TTS başarısız, tarayıcı sesine geçiliyor')

      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const audio = new Audio(url)
      audioPlayerRef.current = audio

      audio.onended = () => {
        URL.revokeObjectURL(url)
        if (isComponentMounted.current) {
          if (isHandsFree && !isMuted) {
            startListening()
          } else {
            setStatus('ready')
          }
        }
      }

      audio.onerror = () => {
        URL.revokeObjectURL(url)
        fallbackBrowserTTS(cleanText)
      }

      await audio.play()
    } catch {
      fallbackBrowserTTS(cleanText)
    }
  }

  const fallbackBrowserTTS = (text: string) => {
    if (!window.speechSynthesis) {
      setStatus('ready')
      return
    }
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.lang = selectedVoice.startsWith('en') ? 'en-US' : 'tr-TR'
    utterance.rate = speechSpeed === '+25%' ? 1.25 : speechSpeed === '+15%' ? 1.15 : 1.0
    utterance.onend = () => {
      if (isComponentMounted.current) {
        if (isHandsFree && !isMuted) {
          startListening()
        } else {
          setStatus('ready')
        }
      }
    }
    utterance.onerror = () => setStatus('ready')
    window.speechSynthesis.speak(utterance)
  }

  // 6. Speech Recognition (Web Speech API)
  const startListening = useCallback(() => {
    if (status === 'speaking') {
      stopSpeaking()
    }

    if (isMuted) {
      toast.info('Mikrofonunuz sessize alınmış.')
      return
    }

    const SpeechRec =
      (window as unknown as { SpeechRecognition?: SpeechRecognitionCtor }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: SpeechRecognitionCtor }).webkitSpeechRecognition

    if (!SpeechRec) {
      toast.error('Tarayıcınız canlı konuşma tanımayı (Web Speech) desteklemiyor.')
      return
    }

    try {
      if (recognitionRef.current) {
        recognitionRef.current.abort()
      }

      const recognition = new SpeechRec()
      recognition.continuous = true
      recognition.interimResults = true
      recognition.lang = selectedVoice.startsWith('en') ? 'en-US' : 'tr-TR'

      let localTranscript = ''

      recognition.onstart = () => {
        setStatus('listening')
      }

      recognition.onresult = (event: SpeechRecognitionEventLike) => {
        let interim = ''
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const item = event.results[i]
          if (item.isFinal) {
            localTranscript += ' ' + item[0].transcript
          } else {
            interim += item[0].transcript
          }
        }

        const currentCombined = (localTranscript + ' ' + interim).trim()
        setLiveTranscript(currentCombined)

        // Hands-free VAD: Reset silence timer
        if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current)

        if (isHandsFree && currentCombined.length > 2) {
          silenceTimerRef.current = setTimeout(() => {
            if (recognitionRef.current) {
              recognitionRef.current.stop()
            }
            void processAndRespond(currentCombined)
          }, 1400) // 1.4s of silence triggers AI response
        }
      }

      recognition.onerror = (event: SpeechRecognitionErrorLike) => {
        if (event.error === 'no-speech') {
          return
        }
        console.warn('Speech recognition error:', event.error)
      }

      recognition.onend = () => {
        if (status === 'listening' && isHandsFree && !isMuted && isComponentMounted.current) {
          // Keep listening in hands-free mode
        }
      }

      recognitionRef.current = recognition
      recognition.start()
    } catch (err) {
      console.warn('Recognition start hatası:', err)
      setStatus('ready')
    }
  }, [isHandsFree, isMuted, processAndRespond, selectedVoice, status, stopSpeaking])

  const stopListening = useCallback(() => {
    if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current)
    if (recognitionRef.current) {
      recognitionRef.current.stop()
      recognitionRef.current = null
    }
    if (liveTranscript.trim()) {
      void processAndRespond(liveTranscript)
    } else {
      setStatus('ready')
    }
  }, [liveTranscript, processAndRespond])

  // 7. Mount & Teardown
  useEffect(() => {
    isComponentMounted.current = true
    void initAudio().then((ready) => {
      if (ready) {
        startListening()
      }
    })

    return () => {
      isComponentMounted.current = false
      if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current)
      if (recognitionRef.current) {
        recognitionRef.current.abort()
      }
      stopSpeaking()
      streamRef.current?.getTracks().forEach((track) => track.stop())
      audioContextRef.current?.close().catch(() => ({}))
    }
  }, [initAudio, startListening, stopSpeaking])

  // 8. End Call & Save conversation to active chat session
  const handleEndCall = () => {
    stopSpeaking()
    if (conversationTurns.length > 0) {
      const newMessages: ChatMessage[] = conversationTurns.map((turn) => ({
        role: turn.role === 'user' ? 'user' : 'agent',
        content: turn.text,
        created_at: Date.now(),
        modelName: activeModel,
      }))
      setMessages((prev) => [...prev, ...newMessages])
      toast.success('Sesli görüşme sohbet geçmişine eklendi.')
    }
    onClose()
  }

  // 9. Barge-in trigger on tapping the orb
  const handleOrbClick = () => {
    if (status === 'speaking') {
      stopSpeaking()
      toast.info('Asistan durduruldu, sizi dinliyor...')
      startListening()
    } else if (status === 'listening') {
      stopListening()
    } else if (status === 'ready') {
      startListening()
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-between bg-zinc-950/90 p-4 text-white backdrop-blur-2xl md:p-8">
      {/* Top Bar */}
      <div className="flex w-full max-w-4xl items-center justify-between border-b border-white/10 pb-4">
        {/* Model Badge */}
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-2 rounded-full border border-primary/30 bg-primary/10 px-3.5 py-1.5 text-xs font-semibold text-primary backdrop-blur-md">
            <Sparkles className="h-3.5 w-3.5 animate-pulse" />
            <span className="font-dmmono uppercase tracking-wider">{activeModel}</span>
          </div>
          <span className="hidden text-xs text-white/50 sm:inline">Lumina Voice 2.0</span>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-2">
          {/* Transcript Drawer Toggle */}
          <button
            type="button"
            onClick={() => setShowTranscriptDrawer(!showTranscriptDrawer)}
            className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
              showTranscriptDrawer
                ? 'border-primary/50 bg-primary/20 text-primary'
                : 'border-white/10 bg-white/5 text-white/70 hover:bg-white/10 hover:text-white'
            }`}
            title="Konuşma Dökümü"
          >
            <MessageSquare size={14} />
            <span className="hidden sm:inline">Döküm ({conversationTurns.length})</span>
          </button>

          {/* Voice Settings Toggle */}
          <button
            type="button"
            onClick={() => setShowSettings(!showSettings)}
            className={`rounded-full border p-2 text-white/80 transition ${
              showSettings ? 'border-primary bg-primary/20 text-primary' : 'border-white/10 bg-white/5 hover:bg-white/10'
            }`}
            title="Ses ve Hız Ayarları"
          >
            <Settings2 size={18} />
          </button>

          {/* End Call Button */}
          <button
            type="button"
            onClick={handleEndCall}
            className="flex h-9 items-center gap-1.5 rounded-full bg-red-600 px-4 text-xs font-semibold text-white shadow-lg transition hover:bg-red-500"
            title="Görüşmeyi Bitir ve Kaydet"
          >
            <PhoneOff size={15} />
            <span>Kapat</span>
          </button>
        </div>
      </div>

      {/* Settings Modal Popover */}
      <AnimatePresence>
        {showSettings && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="absolute top-20 z-50 w-80 rounded-2xl border border-white/15 bg-zinc-900/95 p-4 shadow-2xl backdrop-blur-xl"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-2">
              <span className="text-xs font-semibold uppercase text-white/70">Ses Seçenekleri</span>
              <button
                type="button"
                onClick={() => setShowSettings(false)}
                className="text-xs text-white/50 hover:text-white"
              >
                Kapat
              </button>
            </div>

            {/* Voice select */}
            <div className="mt-3 space-y-1.5">
              <label className="text-[11px] font-medium text-white/60">Asistan Sesi</label>
              <select
                value={selectedVoice}
                onChange={(e) => setSelectedVoice(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-zinc-800 px-3 py-2 text-xs text-white outline-none focus:border-primary"
              >
                {AVAILABLE_VOICES.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Speed select */}
            <div className="mt-3 space-y-1.5">
              <label className="text-[11px] font-medium text-white/60">Konuşma Hızı</label>
              <div className="grid grid-cols-4 gap-1.5">
                {SPEED_OPTIONS.map((s) => (
                  <button
                    key={s.value}
                    type="button"
                    onClick={() => setSpeechSpeed(s.value)}
                    className={`rounded-lg py-1.5 text-xs font-medium transition ${
                      speechSpeed === s.value
                        ? 'bg-primary text-background font-bold'
                        : 'border border-white/10 bg-zinc-800 text-white/70 hover:bg-zinc-700'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Hands-free Toggle */}
            <div className="mt-4 flex items-center justify-between rounded-xl border border-white/10 bg-zinc-800/60 p-2.5">
              <div>
                <p className="text-xs font-medium text-white">Eller Serbest (VAD)</p>
                <p className="text-[10px] text-white/50">Sustuğunuzda otomatik yanıtlar</p>
              </div>
              <input
                type="checkbox"
                checked={isHandsFree}
                onChange={(e) => setIsHandsFree(e.target.checked)}
                className="h-4 w-4 rounded accent-primary cursor-pointer"
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Center: The Living Orb & Live Status */}
      <div className="flex flex-1 flex-col items-center justify-center gap-6 py-4">
        {/* Canvas Visualizer Orb */}
        <div
          onClick={handleOrbClick}
          className="group relative flex h-72 w-72 cursor-pointer items-center justify-center rounded-full transition-transform active:scale-95"
          title={
            status === 'speaking'
              ? 'Asistanı durdurmak için tıkla (Araya gir)'
              : status === 'listening'
              ? 'Konuşmayı tamamla'
              : 'Konuşmaya başla'
          }
        >
          <canvas ref={canvasRef} width={288} height={288} className="absolute inset-0 z-0 h-full w-full" />

          {/* Center Icon Indicator */}
          <div className="z-10 flex flex-col items-center justify-center text-white drop-shadow-md">
            {status === 'thinking' ? (
              <Loader2 className="h-10 w-10 animate-spin text-white" />
            ) : status === 'speaking' ? (
              <Volume2 className="h-10 w-10 text-white animate-pulse" />
            ) : isMuted ? (
              <MicOff className="h-10 w-10 text-red-400" />
            ) : (
              <Mic className="h-10 w-10 text-white" />
            )}
          </div>
        </div>

        {/* Status Text & State Hint */}
        <div className="flex flex-col items-center gap-2 text-center">
          <p className="font-dmmono text-2xl font-medium tracking-wider text-white">
            {status === 'listening'
              ? 'Dinliyor...'
              : status === 'thinking'
              ? 'Düşünüyor...'
              : status === 'speaking'
              ? 'Lumina Konuşuyor'
              : 'Konuşmaya Hazır'}
          </p>

          <p className="text-xs text-white/50">
            {status === 'speaking' ? (
              <span className="flex items-center gap-1 text-orange-400">
                <Hand size={13} /> Araya girmek veya kesmek için küreye dokunun
              </span>
            ) : isHandsFree ? (
              'Eller serbest mod aktif — doğrudan konuşabilirsiniz'
            ) : (
              'Konuşmak için mikrofona dokunun'
            )}
          </p>
        </div>

        {/* Live Interim Subtitle */}
        {liveTranscript && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="w-full max-w-lg rounded-2xl border border-white/15 bg-white/10 px-5 py-3 text-center text-sm font-medium text-white shadow-xl backdrop-blur-md"
          >
            <span className="text-primary font-bold mr-2">Siz:</span>
            {liveTranscript}
          </motion.div>
        )}

        {/* Last Assistant Response Subtitle */}
        {status === 'speaking' && conversationTurns.length > 0 && (
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="w-full max-w-xl rounded-2xl border border-primary/30 bg-primary/10 px-5 py-3 text-center text-sm leading-relaxed text-white/95 shadow-xl backdrop-blur-md"
          >
            <span className="text-primary font-bold mr-2">Lumina:</span>
            {conversationTurns[conversationTurns.length - 1].text}
          </motion.div>
        )}
      </div>

      {/* Transcript Drawer Overlay */}
      <AnimatePresence>
        {showTranscriptDrawer && (
          <motion.div
            initial={{ opacity: 0, y: 40 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 40 }}
            className="fixed inset-x-4 bottom-24 top-24 z-40 mx-auto max-w-xl rounded-3xl border border-white/15 bg-zinc-950/95 p-5 shadow-2xl backdrop-blur-2xl sm:inset-x-auto sm:w-full"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <span className="text-sm font-semibold text-white">Konuşma Geçmişi</span>
              <button
                type="button"
                onClick={() => setShowTranscriptDrawer(false)}
                className="rounded-full bg-white/10 p-1 text-white/70 hover:bg-white/20"
              >
                <ChevronDown size={18} />
              </button>
            </div>

            <div className="mt-3 flex h-[calc(100%-3rem)] flex-col gap-3 overflow-y-auto pr-2">
              {conversationTurns.length === 0 ? (
                <div className="flex h-full items-center justify-center text-xs text-white/40">
                  Henüz bir konuşma gerçekleşmedi.
                </div>
              ) : (
                conversationTurns.map((turn) => (
                  <div
                    key={turn.id}
                    className={`flex flex-col rounded-2xl p-3.5 text-xs ${
                      turn.role === 'user'
                        ? 'ml-8 bg-white/10 text-white'
                        : 'mr-8 border border-primary/20 bg-primary/10 text-white'
                    }`}
                  >
                    <div className="mb-1 flex items-center justify-between font-semibold">
                      <span className={turn.role === 'user' ? 'text-white/80' : 'text-primary'}>
                        {turn.role === 'user' ? 'Siz' : 'Lumina'}
                      </span>
                      <span className="text-[10px] text-white/40">{turn.timestamp}</span>
                    </div>
                    <p className="leading-relaxed">{turn.text}</p>
                  </div>
                ))
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Bottom Controls Bar */}
      <div className="flex w-full max-w-md items-center justify-center gap-5 pb-4">
        {/* Mute/Unmute Mic */}
        <button
          type="button"
          onClick={() => {
            setIsMuted(!isMuted)
            if (!isMuted) {
              if (recognitionRef.current) recognitionRef.current.stop()
              setStatus('ready')
              toast.info('Mikrofon sessize alındı.')
            } else {
              toast.success('Mikrofon açıldı.')
              startListening()
            }
          }}
          className={`flex h-14 w-14 items-center justify-center rounded-full border border-white/15 backdrop-blur-md transition ${
            isMuted ? 'bg-red-500/20 text-red-400' : 'bg-white/10 text-white hover:bg-white/20'
          }`}
          title={isMuted ? 'Mikrofonu Aç' : 'Mikrofonu Sessize Al'}
        >
          {isMuted ? <MicOff size={22} /> : <Mic size={22} />}
        </button>

        {/* Central Primary Mic / Interrupt Action */}
        <button
          type="button"
          onClick={handleOrbClick}
          className={`flex h-20 w-20 items-center justify-center rounded-full border border-white/20 shadow-2xl transition-all ${
            status === 'listening'
              ? 'bg-emerald-600 text-white ring-4 ring-emerald-500/30'
              : status === 'speaking'
              ? 'bg-orange-600 text-white ring-4 ring-orange-500/30'
              : 'bg-primary text-background hover:bg-primary/90'
          }`}
          title={status === 'speaking' ? 'Asistanı Durdur' : status === 'listening' ? 'Bitir ve Gönder' : 'Konuş'}
        >
          {status === 'speaking' ? (
            <Hand size={30} />
          ) : status === 'listening' ? (
            <Mic size={30} />
          ) : status === 'thinking' ? (
            <Loader2 size={30} className="animate-spin" />
          ) : (
            <Mic size={30} />
          )}
        </button>

        {/* Interrupt / Stop Assistant audio */}
        <button
          type="button"
          onClick={() => {
            stopSpeaking()
            setStatus('ready')
            toast.info('Durduruldu.')
          }}
          className="flex h-14 w-14 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white backdrop-blur-md transition hover:bg-white/20"
          title="Sesli Yanıtı Kes (Barge-In)"
        >
          <RotateCcw size={22} />
        </button>
      </div>
    </div>
  )
}
