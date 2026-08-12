'use client'
import { useState, useRef, useCallback, useEffect } from 'react'
import { Mic, MicOff, Volume2, VolumeX, Loader2, Phone, PhoneOff } from 'lucide-react'
import { toast } from 'sonner'

interface VoiceControlsProps {
  onTranscript: (text: string) => void
  textToSpeak?: string
  isStreaming?: boolean
  onAutoSubmit?: () => void
}

type RecognitionEvent = { results: ArrayLike<ArrayLike<{ transcript: string }>> }
type RecognitionInstance = {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: ((event: RecognitionEvent) => void) | null
  onerror: (() => void) | null
  start: () => void
}
type RecognitionConstructor = new () => RecognitionInstance

export default function VoiceControls({ onTranscript, textToSpeak, isStreaming, onAutoSubmit }: VoiceControlsProps) {
  const [isRecording, setIsRecording] = useState(false)
  const [isTTSLoading, setIsTTSLoading] = useState(false)
  const [isTTSPlaying, setIsTTSPlaying] = useState(false)
  const [isTTSEnabled, setIsTTSEnabled] = useState(false)
  const [isContinuousVoice, setIsContinuousVoice] = useState(false)
  
  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const audioRef = useRef<HTMLAudioElement | null>(null)

  // Auto-speak when TTS is enabled and new assistant text arrives
  useEffect(() => {
    if (isTTSEnabled && textToSpeak && textToSpeak.length > 0 && !isTTSPlaying) {
      speakText(textToSpeak)
    }
  }, [textToSpeak, isTTSEnabled])

  const startRecording = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const mediaRecorder = new MediaRecorder(stream, { mimeType: 'audio/webm' })
      mediaRecorderRef.current = mediaRecorder
      chunksRef.current = []

      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data)
      }

      mediaRecorder.onstop = async () => {
        const blob = new Blob(chunksRef.current, { type: 'audio/webm' })
        stream.getTracks().forEach(t => t.stop())
        await transcribeAudio(blob)
      }

      mediaRecorder.start()
      setIsRecording(true)
    } catch (err) {
      toast.error('Mikrofon erişimi reddedildi.')
    }
  }, [])

  const stopRecording = useCallback(() => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop()
      setIsRecording(false)
    }
  }, [isRecording])

  const transcribeAudio = async (blob: Blob) => {
    const toastId = toast.loading('Ses tanınıyor...')
    try {
      const formData = new FormData()
      formData.append('audio', blob, 'recording.webm')

      const res = await fetch('/api/stt', { method: 'POST', body: formData })
      if (!res.ok) {
        const err = await res.json()
        throw new Error(err.detail || 'STT hatası')
      }
      const data = await res.json()
      const text = data.text?.trim()
      
      toast.dismiss(toastId)
      if (text) {
        onTranscript(text)
        toast.success('Ses metne dönüştürüldü!')
        if (isContinuousVoice && onAutoSubmit) {
          setTimeout(() => onAutoSubmit(), 500)
        }
      } else {
        toast.warning('Ses anlaşılamadı, tekrar deneyin.')
      }
    } catch (err) {
      toast.dismiss(toastId)
      // Fallback: browser-native Speech Recognition
      if ('SpeechRecognition' in window || 'webkitSpeechRecognition' in window) {
        browserSTT()
      } else {
        toast.error(`STT hatası: ${err instanceof Error ? err.message : String(err)}`)
      }
    }
  }

  const browserSTT = () => {
    const browserWindow = window as typeof window & { SpeechRecognition?: RecognitionConstructor; webkitSpeechRecognition?: RecognitionConstructor }
    const SpeechRecognition = browserWindow.SpeechRecognition || browserWindow.webkitSpeechRecognition
    if (!SpeechRecognition) return
    
    const recognition = new SpeechRecognition()
    recognition.lang = 'tr-TR'
    recognition.continuous = false
    recognition.interimResults = false

    recognition.onresult = (event: RecognitionEvent) => {
      const transcript = event.results[0][0].transcript
      onTranscript(transcript)
      toast.success('Tarayıcı STT ile metin alındı.')
      if (isContinuousVoice && onAutoSubmit) {
        setTimeout(() => onAutoSubmit(), 500)
      }
    }
    recognition.onerror = () => toast.error('Ses tanıma başarısız.')
    recognition.start()
  }

  const speakText = async (text: string) => {
    if (!text || isTTSLoading || isTTSPlaying) return

    // Limit TTS to first 500 chars to avoid long waits
    const snippet = text
      .replace(/```[\s\S]*?```/g, 'kod bloğu')
      .replace(/[*_#`~]/g, '')
      .slice(0, 500)

    setIsTTSLoading(true)
    try {
      const res = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: snippet, voice: 'tr-TR-AhmetNeural' })
      })

      if (!res.ok) {
        // Fallback to browser TTS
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
        if (isContinuousVoice) {
          setTimeout(() => startRecording(), 500)
        }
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
  }

  const browserTTS = (text: string) => {
    if (!window.speechSynthesis) return
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.lang = 'tr-TR'
    utterance.rate = 1.0
    utterance.onstart = () => setIsTTSPlaying(true)
    utterance.onend = () => {
      setIsTTSPlaying(false)
      if (isContinuousVoice) {
        setTimeout(() => startRecording(), 500)
      }
    }
    speechSynthesis.speak(utterance)
  }

  const stopSpeaking = () => {
    if (audioRef.current) {
      audioRef.current.pause()
      audioRef.current = null
    }
    window.speechSynthesis?.cancel()
    setIsTTSPlaying(false)
  }

  return (
    <div className="flex items-center gap-1">
      {/* Microphone button */}
      <button
        onMouseDown={startRecording}
        onMouseUp={stopRecording}
        onTouchStart={startRecording}
        onTouchEnd={stopRecording}
        className={`rounded-xl p-2.5 transition-all duration-200 ${
          isRecording
            ? 'bg-red-500 text-white shadow-lg shadow-red-500/30 scale-105 animate-pulse'
            : 'text-muted-foreground hover:bg-accent/50 hover:text-primary'
        }`}
        title={isRecording ? 'Kayıt durdurmak için bırakın' : 'Basılı tutarak konuşun'}
      >
        {isRecording ? <MicOff size={16} /> : <Mic size={16} />}
      </button>

      {/* TTS toggle button */}
      <button
        onClick={() => {
          if (isTTSPlaying) { stopSpeaking(); return }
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

      {/* Continuous Voice Mode toggle */}
      <button
        onClick={() => {
          if (!isContinuousVoice) {
            setIsContinuousVoice(true)
            setIsTTSEnabled(true)
            startRecording()
            toast.success('Sesli Konuşma Modu (Continuous) açıldı.')
          } else {
            setIsContinuousVoice(false)
            stopRecording()
            stopSpeaking()
            toast.success('Sesli Konuşma Modu (Continuous) kapatıldı.')
          }
        }}
        className={`rounded-xl p-2.5 transition-all duration-200 ${
          isContinuousVoice
            ? 'bg-blue-500 text-white shadow-lg shadow-blue-500/30 animate-pulse'
            : 'text-muted-foreground hover:bg-accent/50 hover:text-primary'
        }`}
        title={isContinuousVoice ? 'Sürekli konuşmayı kapat' : 'Sürekli konuşmayı başlat (Hands-free)'}
        disabled={isTTSLoading}
      >
        {isContinuousVoice ? <PhoneOff size={16} /> : <Phone size={16} />}
      </button>
    </div>
  )
}
