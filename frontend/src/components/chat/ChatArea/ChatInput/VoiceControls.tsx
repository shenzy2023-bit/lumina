'use client'

import { useState, useRef, useCallback, useEffect } from 'react'
import { Mic, MicOff, Volume2, VolumeX, Loader2 } from 'lucide-react'
import { toast } from 'sonner'

import { getAuthHeaders } from '@/lib/authHeaders'

interface VoiceControlsProps {
  onTranscript: (text: string) => void
  textToSpeak?: string
  isStreaming?: boolean
  onAutoSubmit?: () => void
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

export default function VoiceControls({ onTranscript, textToSpeak, onAutoSubmit }: VoiceControlsProps) {
  const [isRecording, setIsRecording] = useState(false)
  const [isTTSLoading, setIsTTSLoading] = useState(false)
  const [isTTSPlaying, setIsTTSPlaying] = useState(false)
  const [isTTSEnabled, setIsTTSEnabled] = useState(false)

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null)
  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const audioRef = useRef<HTMLAudioElement | null>(null)

  const stopSpeaking = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause()
      audioRef.current = null
    }
    if (window.speechSynthesis) {
      window.speechSynthesis.cancel()
    }
    setIsTTSPlaying(false)
  }, [])

  const browserTTS = useCallback((text: string) => {
    if (!window.speechSynthesis) return
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.lang = 'tr-TR'
    utterance.rate = 1.0
    utterance.onstart = () => setIsTTSPlaying(true)
    utterance.onend = () => setIsTTSPlaying(false)
    utterance.onerror = () => setIsTTSPlaying(false)
    window.speechSynthesis.speak(utterance)
  }, [])

  const speakText = useCallback(async (text: string) => {
    if (!text || isTTSLoading || isTTSPlaying) return

    const snippet = text
      .replace(/```[\s\S]*?```/g, '')
      .replace(/[*_#`~>]/g, '')
      .slice(0, 500)
      .trim()

    if (!snippet) return

    setIsTTSLoading(true)
    try {
      const res = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: snippet, voice: 'tr-TR-AhmetNeural', rate: '+0%' }),
      })

      if (!res.ok) {
        browserTTS(snippet)
        return
      }

      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const audio = new Audio(url)
      audioRef.current = audio

      audio.onplay = () => setIsTTSPlaying(true)
      audio.onended = () => {
        setIsTTSPlaying(false)
        URL.revokeObjectURL(url)
      }
      audio.onerror = () => {
        setIsTTSPlaying(false)
        browserTTS(snippet)
      }

      await audio.play()
    } catch {
      browserTTS(snippet)
    } finally {
      setIsTTSLoading(false)
    }
  }, [browserTTS, isTTSLoading, isTTSPlaying])

  // Auto-speak when TTS is enabled and new assistant text arrives
  useEffect(() => {
    if (isTTSEnabled && textToSpeak && textToSpeak.length > 0 && !isTTSPlaying) {
      void speakText(textToSpeak)
    }
  }, [textToSpeak, isTTSEnabled, isTTSPlaying, speakText])

  const fallbackMediaRecorderSTT = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const mediaRecorder = new MediaRecorder(stream)
      mediaRecorderRef.current = mediaRecorder
      chunksRef.current = []

      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data)
      }

      mediaRecorder.onstop = async () => {
        const blob = new Blob(chunksRef.current, { type: 'audio/webm' })
        stream.getTracks().forEach((t) => t.stop())
        const toastId = toast.loading('Ses çevriliyor...')
        try {
          const formData = new FormData()
          formData.append('audio', blob, 'recording.webm')
          const res = await fetch('/api/stt', {
            method: 'POST',
            headers: await getAuthHeaders(),
            body: formData
          })
          const data = await res.json()
          toast.dismiss(toastId)
          if (data.text?.trim()) {
            onTranscript(data.text.trim())
            toast.success('Ses metne aktarıldı.')
            if (onAutoSubmit) setTimeout(onAutoSubmit, 400)
          } else {
            toast.warning('Ses anlaşılamadı.')
          }
        } catch {
          toast.dismiss(toastId)
          toast.error('Ses dönüştürme başarısız.')
        }
      }

      mediaRecorder.start()
      setIsRecording(true)
    } catch {
      toast.error('Mikrofon izni alınamadı.')
    }
  }, [onAutoSubmit, onTranscript])

  const startSpeechRecognition = useCallback(() => {
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: SpeechRecognitionCtor }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: SpeechRecognitionCtor }).webkitSpeechRecognition

    if (!SpeechRec) {
      void fallbackMediaRecorderSTT()
      return
    }

    try {
      if (recognitionRef.current) {
        recognitionRef.current.abort()
      }

      const recognition = new SpeechRec()
      recognition.continuous = false
      recognition.interimResults = true
      recognition.lang = 'tr-TR'

      let finalTranscript = ''

      recognition.onstart = () => {
        setIsRecording(true)
      }

      recognition.onresult = (event: SpeechRecognitionEventLike) => {
        let interim = ''
        for (let i = event.resultIndex; i < event.results.length; i++) {
          if (event.results[i].isFinal) {
            finalTranscript += event.results[i][0].transcript
          } else {
            interim += event.results[i][0].transcript
          }
        }
        const text = (finalTranscript || interim).trim()
        if (text) {
          onTranscript(text)
        }
      }

      recognition.onerror = (e: SpeechRecognitionErrorLike) => {
        if (e.error !== 'no-speech') {
          console.warn('Speech recognition error:', e.error)
        }
        setIsRecording(false)
      }

      recognition.onend = () => {
        setIsRecording(false)
        if (finalTranscript.trim() && onAutoSubmit) {
          setTimeout(onAutoSubmit, 400)
        }
      }

      recognitionRef.current = recognition
      recognition.start()
    } catch {
      void fallbackMediaRecorderSTT()
    }
  }, [fallbackMediaRecorderSTT, onAutoSubmit, onTranscript])

  const stopSpeechRecognition = useCallback(() => {
    if (recognitionRef.current) {
      recognitionRef.current.stop()
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      mediaRecorderRef.current.stop()
    }
    setIsRecording(false)
  }, [])

  const toggleRecording = () => {
    if (isRecording) {
      stopSpeechRecognition()
    } else {
      startSpeechRecognition()
    }
  }

  return (
    <div className="flex items-center gap-1">
      {/* Microphone button */}
      <button
        type="button"
        onClick={toggleRecording}
        className={`rounded-xl p-2.5 transition-all duration-200 ${
          isRecording
            ? 'bg-red-500 text-white shadow-lg shadow-red-500/30 scale-105 animate-pulse'
            : 'text-muted-foreground hover:bg-accent/50 hover:text-primary'
        }`}
        title={isRecording ? 'Kaydı bitirmek için dokunun' : 'Sesle yazmak için dokunun'}
      >
        {isRecording ? <MicOff size={16} /> : <Mic size={16} />}
      </button>

      {/* TTS speaker toggle */}
      <button
        type="button"
        onClick={() => {
          if (isTTSPlaying) {
            stopSpeaking()
            return
          }
          setIsTTSEnabled(!isTTSEnabled)
        }}
        className={`rounded-xl p-2.5 transition-all duration-200 ${
          isTTSEnabled || isTTSPlaying
            ? 'bg-primary text-primaryAccent'
            : 'text-muted-foreground hover:bg-accent/50 hover:text-primary'
        }`}
        title={isTTSEnabled ? 'Sesli yanıtı kapat' : 'Sesli yanıtı aç'}
        disabled={isTTSLoading}
      >
        {isTTSLoading ? (
          <Loader2 size={16} className="animate-spin" />
        ) : isTTSPlaying ? (
          <VolumeX size={16} />
        ) : (
          <Volume2 size={16} />
        )}
      </button>
    </div>
  )
}
