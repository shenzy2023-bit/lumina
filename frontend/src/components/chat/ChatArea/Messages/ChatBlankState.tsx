'use client'

import React from 'react'
import { motion, Variants } from 'framer-motion'
import { useStore } from '@/store'

const TEMPLATES = [
  { title: "Kod İncelemesi", prompt: "Aşağıdaki kod parçasını inceleyip olası hataları ve optimizasyon fırsatlarını söyler misin?\n\n```python\n\n```" },
  { title: "Makale Özetle", prompt: "Aşağıdaki metni okuyup bana 3 maddelik kısa bir özet çıkarır mısın?\n\n" },
  { title: "İş Planı Hazırla", prompt: "Yeni bir SaaS projesi başlatıyorum. Bana 3 aylık bir lansman ve pazarlama planı hazırlar mısın?" },
  { title: "İngilizce Pratik", prompt: "Benimle İngilizce pratik yapmanı istiyorum. Sen bir otel resepsiyonistisin, ben de müşteri." },
]

const ChatBlankState = () => {
  const { setInitialPrompt } = useStore()

  return (
    <section
      className="flex flex-col items-center text-center font-geist"
      aria-label="Welcome message"
    >
      <div className="flex max-w-3xl flex-col gap-y-8">
        <motion.h1
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.3 }}
          className="text-3xl font-[600] tracking-tight"
        >
          <div className="flex items-center justify-center gap-x-2 whitespace-nowrap font-medium">
            <span className="flex items-center font-[600]">
              Lumina AI&apos;a
            </span>
            <span className="flex items-center font-[600] text-primary/70">
              Hoş Geldiniz
            </span>
          </div>
          <p className="mt-4 text-base font-normal text-muted-foreground">Lumina AI, çoklu modellerle (Ollama, Groq, Gemini) çalışabilen güçlü bir yerel yapay zeka asistanıdır.</p>
        </motion.h1>
        
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.5 }}
          className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-8 w-full max-w-2xl mx-auto"
        >
          {TEMPLATES.map((tmpl, idx) => (
            <button
              key={idx}
              onClick={() => setInitialPrompt(tmpl.prompt)}
              className="flex flex-col gap-2 p-4 rounded-xl border border-primary/20 bg-primary/5 hover:bg-primary/10 transition-colors text-left"
            >
              <span className="font-semibold text-primary">{tmpl.title}</span>
              <span className="text-sm text-muted-foreground line-clamp-2">{tmpl.prompt}</span>
            </button>
          ))}
        </motion.div>
      </div>
    </section>
  )
}

export default ChatBlankState
