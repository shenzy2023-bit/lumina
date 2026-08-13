'use client'

import React, { useState, useEffect, useCallback } from 'react'
import {
  LiveKitRoom,
  RoomAudioRenderer,
  BarVisualizer,
  useVoiceAssistant,
  useRoomContext,
  useConnectionState,
  useLocalParticipant,
} from '@livekit/components-react'
import { ConnectionState, Track } from 'livekit-client'
import { Mic, MicOff, PhoneOff, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { useStore } from '@/store'
import { supabase } from '@/lib/supabase'
import HttpVoiceRoom from './HttpVoiceRoom'

interface VoiceRoomProps {
  onClose: () => void
}

export default function VoiceRoom({ onClose }: VoiceRoomProps) {
  const [token, setToken] = useState<string | null>(null)
  const [url, setUrl] = useState<string | null>(null)
  const [mode, setMode] = useState<'loading' | 'livekit' | 'http'>('loading')
  const { selectedModel } = useStore()

  useEffect(() => {
    let cancelled = false

    const fetchToken = async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession()
        const headers: Record<string, string> = {}
        if (session?.access_token) {
          headers.Authorization = `Bearer ${session.access_token}`
        }
        const response = await fetch("/api/voice/token", {
          headers,
          credentials: "include",
        })
        const data = await response.json().catch(() => ({}))
        if (!response.ok) {
          throw new Error(data.detail || `Sesli asistan başlatılamadı (${response.status})`)
        }
        if (data.mode === 'http') {
          if (!cancelled) setMode('http')
          return
        }
        if (!data.token || !data.url) {
          throw new Error('LiveKit token yanıtı eksik')
        }
        if (!cancelled) {
          setToken(data.token)
          setUrl(data.url)
          setMode('livekit')
        }
      } catch (error) {
        if (cancelled) return
        const message = error instanceof Error ? error.message : "Bilinmeyen bağlantı hatası"
        toast.error(message)
        onClose()
      }
    }

    void fetchToken()
    return () => {
      cancelled = true
    }
  }, [onClose])

  if (mode === 'http') {
    return <HttpVoiceRoom onClose={onClose} model={selectedModel || 'gemini/gemini-2.5-flash'} />
  }

  if (mode === 'loading' || !token || !url) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-md">
        <div className="flex flex-col items-center gap-4 text-white">
          <Loader2 className="h-12 w-12 animate-spin text-primary" />
          <p className="font-dmmono text-lg text-primary">Ses moduna bağlanılıyor...</p>
        </div>
      </div>
    )
  }

  return (
    <LiveKitRoom
      serverUrl={url}
      token={token}
      connect={true}
      audio={true}
      video={false}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xl"
      onDisconnected={onClose}
      onError={(error) => {
        toast.error(error instanceof Error ? error.message : "LiveKit bağlantı hatası")
        onClose()
      }}
    >
      <RoomAudioRenderer />
      <VoiceAssistantUI onClose={onClose} model={selectedModel || 'Bilinmiyor'} />
    </LiveKitRoom>
  )
}

function VoiceAssistantUI({ onClose, model }: { onClose: () => void; model: string }) {
  const { state, audioTrack } = useVoiceAssistant()
  const room = useRoomContext()
  const connectionState = useConnectionState()
  const { localParticipant, isMicrophoneEnabled, lastMicrophoneError } = useLocalParticipant()
  const isMuted = !isMicrophoneEnabled

  useEffect(() => {
    if (connectionState !== ConnectionState.Connected || isMicrophoneEnabled) {
      return
    }

    let cancelled = false
    void localParticipant.setMicrophoneEnabled(true).catch((error) => {
      if (!cancelled) {
        toast.error(error instanceof Error ? error.message : 'Mikrofon açılamadı')
      }
    })

    return () => {
      cancelled = true
    }
  }, [connectionState, isMicrophoneEnabled, localParticipant])

  useEffect(() => {
    if (lastMicrophoneError) {
      toast.error(lastMicrophoneError.message || 'Mikrofon kullanılamıyor')
    }
  }, [lastMicrophoneError])

  const toggleMute = useCallback(async () => {
    try {
      await localParticipant.setMicrophoneEnabled(!isMicrophoneEnabled)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Mikrofon durumu değiştirilemedi')
    }
  }, [isMicrophoneEnabled, localParticipant])

  const endCall = useCallback(() => {
    room.disconnect()
  }, [room])

  let statusText = 'Bağlanıyor...'

  const userTrackRef = {
    participant: localParticipant,
    source: Track.Source.Microphone
  }
  if (connectionState === ConnectionState.Connected) {
    switch (state) {
      case 'listening':
        statusText = 'Dinliyor...'
        break
      case 'speaking':
        statusText = 'Yanıtlıyor...'
        break
      case 'thinking':
        statusText = 'Düşünüyor...'
        break
      default:
        statusText = 'Hazır'
    }
  }

  return (
    <div className="flex h-full w-full flex-col items-center justify-between p-8 font-geist">
      {/* Top Header */}
      <div className="flex w-full justify-between">
        <div className="rounded-full bg-white/10 px-4 py-2 text-sm text-white/80 backdrop-blur-md border border-white/10">
          Model: <span className="font-bold text-primary">{model}</span>
        </div>
        <button 
          onClick={endCall}
          className="rounded-full bg-white/10 p-2 text-white/80 hover:bg-white/20 hover:text-white transition-all backdrop-blur-md border border-white/10"
        >
          <PhoneOff size={20} />
        </button>
      </div>

      {/* Center Visualization */}
      <div className="flex flex-col items-center justify-center gap-12">
        <div className="relative flex h-64 w-full max-w-[400px] items-center justify-center">
          {/* Subtle glow effect */}
          <div className={`absolute h-48 w-48 rounded-full bg-primary/20 blur-[100px] transition-opacity duration-700 ${state === 'speaking' ? 'opacity-100' : 'opacity-30'}`} />
          
          <div className="z-10 flex h-32 w-full items-center justify-center">
            {audioTrack ? (
              <BarVisualizer
                state={state}
                trackRef={audioTrack}
                barCount={7}
                options={{ minHeight: 12 }}
                className="flex items-center gap-2 [&>div]:w-3 [&>div]:rounded-full [&>div]:bg-primary [&>div]:transition-all [&>div]:duration-150"
              />
            ) : (
              <div className="flex items-center gap-2">
                {[...Array(7)].map((_, i) => (
                  <div key={i} className="h-3 w-3 rounded-full bg-primary/30" />
                ))}
              </div>
            )}
          </div>
        </div>

        {/* User Visualizer */}
        <div className="flex flex-col items-center gap-4 mt-8">
          <p className="text-sm text-white/50">Sen</p>
          <div className="h-8">
            {!isMuted ? (
              <BarVisualizer
                state="listening"
                trackRef={userTrackRef}
                barCount={5}
                options={{ minHeight: 4 }}
                className="flex items-center gap-1 [&>div]:w-2 [&>div]:rounded-full [&>div]:bg-green-400 [&>div]:transition-all [&>div]:duration-100"
              />
            ) : (
              <div className="flex items-center gap-1">
                {[...Array(5)].map((_, i) => (
                  <div key={i} className="h-1 w-2 rounded-full bg-white/20" />
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-col items-center gap-2">
          <p className="font-dmmono text-2xl tracking-widest text-white/90 drop-shadow-md transition-all duration-300">
            {statusText}
          </p>
        </div>
      </div>

      {/* Bottom Controls */}
      <div className="flex gap-6 pb-10">
        <button
          onClick={toggleMute}
          className={`flex h-16 w-16 items-center justify-center rounded-full border border-white/10 backdrop-blur-md transition-all ${
            isMuted ? 'bg-red-500/20 text-red-400' : 'bg-white/10 text-white hover:bg-white/20'
          }`}
        >
          {isMuted ? <MicOff size={28} /> : <Mic size={28} />}
        </button>
        <button
          onClick={endCall}
          className="flex h-16 w-16 items-center justify-center rounded-full bg-red-600 text-white shadow-lg transition-all hover:bg-red-500"
        >
          <PhoneOff size={28} />
        </button>
      </div>
    </div>
  )
}
