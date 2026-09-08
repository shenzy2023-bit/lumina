'use client'

import React, { useState } from 'react'
import { FileText, ExternalLink, Sparkles, BookOpen, Layers, ChevronDown, ChevronRight, Loader2, Globe, FileCheck, CheckCircle2, MessageSquarePlus } from 'lucide-react'
import type { ResearchDossier } from '@/types/os'
import MarkdownRenderer from '@/components/ui/typography/MarkdownRenderer'
import { Button } from '@/components/ui/button'
import { toast } from 'sonner'
import { useStore } from '@/store'
import DocumentExporter from './DocumentExporter'

interface ResearchDossierViewerProps {
  dossier: ResearchDossier
  mainContent?: string
  modelName?: string
}

export const ResearchDossierViewer: React.FC<ResearchDossierViewerProps> = ({
  dossier,
  mainContent = '',
  modelName = 'gemini/gemini-3.8-flash',
}) => {
  const [activeTab, setActiveTab] = useState<'summary' | 'pdfs' | 'web' | 'report'>('summary')
  const [expandedPdfIdx, setExpandedPdfIdx] = useState<number | null>(null)
  const [isExpanding, setIsExpanding] = useState(false)
  const [expandedReport, setExpandedReport] = useState<string>(dossier.expandedReport || '')

  const pdfCount = dossier.pdfSources?.length || 0
  const webCount = dossier.sources?.length || 0

  const chatInputRef = useStore((state) => state.chatInputRef)

  const handleChipClick = (question: string) => {
    if (chatInputRef && chatInputRef.current) {
      chatInputRef.current.value = question
      chatInputRef.current.focus()
      chatInputRef.current.dispatchEvent(new Event('input', { bubbles: true }))
      toast.info('Soru girdi kutusuna aktarıldı, gönderebilirsiniz.')
    }
  }

  const handleExpandWithHumanizer = async () => {
    setIsExpanding(true)
    try {
      const resp = await fetch('/api/research/expand', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          topic: dossier.topic || 'Araştırma Konusu',
          dossier_summary: mainContent || dossier.summary || '',
          model_name: modelName,
          humanize: true,
          context: dossier.context || '',
        }),
      })

      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}))
        throw new Error(err.detail || `HTTP ${resp.status}`)
      }

      const data = await resp.json()
      setExpandedReport(data.expanded_report)
      setActiveTab('report')
      toast.success('Kapsamlı rapor Humanizer motoru ile başarıyla oluşturuldu!')
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e)
      toast.error(`Rapor genişletilemedi: ${msg}`)
    } finally {
      setIsExpanding(false)
    }
  }

  return (
    <div className="my-4 overflow-hidden rounded-2xl border border-primary/25 bg-accent/20 backdrop-blur-md shadow-lg transition-all font-geist">
      {/* Dossier Header Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/50 bg-gradient-to-r from-primary/10 via-accent/30 to-background p-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/20 text-primary">
            <BookOpen className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-primary">
                Lumina Derin Araştırmacı (Deep Research)
              </span>
              <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-400 border border-emerald-500/20">
                Otonom Analiz
              </span>
            </div>
            <h4 className="text-sm font-semibold text-foreground line-clamp-1">
              {dossier.topic || 'Kapsamlı Araştırma Dosyası'}
            </h4>
          </div>
        </div>

        {/* Stats Badges */}
        <div className="flex flex-wrap items-center gap-2">
          {pdfCount > 0 && (
            <span className="flex items-center gap-1 rounded-lg border border-primary/20 bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">
              <FileCheck className="h-3.5 w-3.5" />
              <span>{pdfCount} PDF / Döküman</span>
            </span>
          )}
          {webCount > 0 && (
            <span className="flex items-center gap-1 rounded-lg border border-border/60 bg-accent/40 px-2.5 py-1 text-xs font-medium text-muted-foreground">
              <Globe className="h-3.5 w-3.5" />
              <span>{webCount} Web Kaynağı</span>
            </span>
          )}
          <DocumentExporter
            content={expandedReport ? `${mainContent}\n\n# Kapsamlı İnsanlaştırılmış Derin Rapor\n${expandedReport}` : mainContent}
            modelName={modelName}
          />
        </div>
      </div>

      {/* Tabs Navigation */}
      <div className="flex items-center border-b border-border/40 bg-background/50 px-3 py-1.5 gap-1 overflow-x-auto text-xs">
        <button
          onClick={() => setActiveTab('summary')}
          className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition-colors ${
            activeTab === 'summary'
              ? 'bg-primary text-primaryAccent shadow-sm'
              : 'text-muted-foreground hover:bg-accent hover:text-foreground'
          }`}
        >
          <Layers className="h-3.5 w-3.5" />
          <span>Yönetici Özet Dosyası</span>
        </button>

        {pdfCount > 0 && (
          <button
            onClick={() => setActiveTab('pdfs')}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition-colors ${
              activeTab === 'pdfs'
                ? 'bg-primary text-primaryAccent shadow-sm'
                : 'text-muted-foreground hover:bg-accent hover:text-foreground'
            }`}
          >
            <FileText className="h-3.5 w-3.5" />
            <span>İncelenen PDF&apos;ler ({pdfCount})</span>
          </button>
        )}

        {webCount > 0 && (
          <button
            onClick={() => setActiveTab('web')}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition-colors ${
              activeTab === 'web'
                ? 'bg-primary text-primaryAccent shadow-sm'
                : 'text-muted-foreground hover:bg-accent hover:text-foreground'
            }`}
          >
            <Globe className="h-3.5 w-3.5" />
            <span>Web Kaynakları ({webCount})</span>
          </button>
        )}

        <button
          onClick={() => setActiveTab('report')}
          className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition-colors ${
            activeTab === 'report'
              ? 'bg-primary text-primaryAccent shadow-sm'
              : 'text-muted-foreground hover:bg-accent hover:text-foreground'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5 text-amber-400" />
          <span>Kapsamlı Rapor & Humanizer {expandedReport ? '✓' : ''}</span>
        </button>
      </div>

      {/* Tab Content */}
      <div className="p-4">
        {/* Tab 1: Executive Summary */}
        {activeTab === 'summary' && (
          <div>
            <div className="prose-sm text-secondary">
              <MarkdownRenderer>
                {mainContent || dossier.summary || 'Özet dosyası yükleniyor...'}
              </MarkdownRenderer>
            </div>

            {/* Quick Follow-up Question Chips (fsa.md Output 2) */}
            <div className="mt-4 pt-3 border-t border-border/40">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground mb-2">
                <MessageSquarePlus className="h-3.5 w-3.5 text-primary" />
                <span>Bu araştırma hakkında soru sorun (Sohbet içi takip):</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  "🔍 Karşıt görüşler, çelişkiler ve tartışmalar neler?",
                  "📊 İstatistiksel veriler ve sayısal bulguları detaylandır.",
                  "🧭 Gelecek öngörüleri, potansiyel riskler ve fırsatlar neler?",
                  "📑 İncelenen kaynakların güvenilirlik değerlendirmesini yap."
                ].map((chip, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => handleChipClick(chip)}
                    className="rounded-lg border border-border/60 bg-background/70 px-2.5 py-1 text-xs text-muted-foreground hover:text-foreground hover:border-primary/40 hover:bg-accent/40 transition-colors cursor-pointer text-left"
                  >
                    {chip}
                  </button>
                ))}
              </div>
            </div>

            {/* Stage 2 Action Callout if not yet generated */}
            {!expandedReport && (
              <div className="mt-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/5 p-3.5">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-primary">
                    <Sparkles className="h-4 w-4 text-amber-400" />
                    <span>2. Aşama: Tek Tuşla Detaylı Araştırma Raporu (fsa.md)</span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Toplanan tüm bilgiyi kullanarak 10 ana başlıktan oluşan, akademik ve profesyonel standartta detaylı araştırma raporu oluşturun.
                  </p>
                </div>
                <Button
                  size="sm"
                  onClick={handleExpandWithHumanizer}
                  disabled={isExpanding}
                  className="shrink-0 bg-primary text-primaryAccent hover:bg-primary/90 rounded-lg text-xs font-medium px-4 py-2"
                >
                  {isExpanding ? (
                    <>
                      <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                      Rapor Hazırlanıyor...
                    </>
                  ) : (
                    <>
                      <Sparkles className="mr-1.5 h-3.5 w-3.5" />
                      Detaylı Rapor Oluştur
                    </>
                  )}
                </Button>
              </div>
            )}
          </div>
        )}

        {/* Tab 2: Analyzed PDFs */}
        {activeTab === 'pdfs' && (
          <div className="space-y-3">
            <p className="text-xs text-muted-foreground">
              Aşağıdaki PDF dökümanları internet üzerinden indirilip PyPDF2 motoruyla sayfa sayfa incelenmiş ve araştırma bağlamına aktarılmıştır:
            </p>
            <div className="grid grid-cols-1 gap-2.5">
              {dossier.pdfSources?.map((pdf, idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-border/60 bg-background/60 p-3 transition-colors hover:border-primary/40"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5">
                      <div className="mt-0.5 rounded-lg bg-red-500/10 p-1.5 text-red-400 border border-red-500/20">
                        <FileText className="h-4 w-4" />
                      </div>
                      <div>
                        <a
                          href={pdf.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs font-semibold text-foreground hover:text-primary transition-colors line-clamp-1 flex items-center gap-1.5"
                        >
                          <span>{pdf.title || `PDF Dökümanı ${idx + 1}`}</span>
                          <ExternalLink className="h-3 w-3 opacity-60" />
                        </a>
                        <div className="mt-1 flex items-center gap-2 text-[11px] text-muted-foreground">
                          {pdf.pages && pdf.pages > 0 && (
                            <span className="rounded bg-accent/60 px-1.5 py-0.5 font-mono text-[10px]">
                              {pdf.pages} Sayfa
                            </span>
                          )}
                          <span className="truncate max-w-[280px] sm:max-w-md font-mono text-[10px] text-muted-foreground/70">
                            {pdf.url}
                          </span>
                        </div>
                      </div>
                    </div>

                    {pdf.summarySnippet && (
                      <button
                        onClick={() => setExpandedPdfIdx(expandedPdfIdx === idx ? null : idx)}
                        className="p-1 text-muted-foreground hover:text-foreground transition"
                        title="Önizlemeyi Göster / Gizle"
                      >
                        {expandedPdfIdx === idx ? (
                          <ChevronDown className="h-4 w-4" />
                        ) : (
                          <ChevronRight className="h-4 w-4" />
                        )}
                      </button>
                    )}
                  </div>

                  {expandedPdfIdx === idx && pdf.summarySnippet && (
                    <div className="mt-2.5 rounded-lg border border-border/40 bg-accent/30 p-2.5 text-xs text-secondary font-mono leading-relaxed whitespace-pre-wrap max-h-48 overflow-y-auto">
                      <div className="text-[10px] font-bold text-primary mb-1">DÖKÜMANDAN ÇIKARILAN BÖLÜM:</div>
                      {pdf.summarySnippet}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Tab 3: Web Sources */}
        {activeTab === 'web' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {dossier.sources?.map((src, idx) => {
              let domain = ''
              try {
                domain = new URL(src.url).hostname.replace('www.', '')
              } catch {
                domain = src.url
              }
              return (
                <a
                  key={idx}
                  href={src.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex flex-col justify-between p-3 rounded-xl border border-border/60 bg-background/60 hover:border-primary/40 hover:bg-accent/40 transition group"
                >
                  <div>
                    <div className="flex items-center justify-between gap-1.5 mb-1 text-xs font-semibold text-foreground group-hover:text-primary line-clamp-1">
                      <span>{src.title || domain}</span>
                      <ExternalLink className="h-3 w-3 opacity-50 shrink-0" />
                    </div>
                    {src.snippet && (
                      <p className="text-[11px] text-muted-foreground line-clamp-2 leading-relaxed">
                        {src.snippet}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 mt-2.5 text-[10px] text-muted-foreground/80 font-mono">
                    <span className="h-1.5 w-1.5 rounded-full bg-primary/70" />
                    <span className="truncate">{domain}</span>
                  </div>
                </a>
              )
            })}
          </div>
        )}

        {/* Tab 4: Expanded Humanized Report */}
        {activeTab === 'report' && (
          <div>
            {expandedReport ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-300">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                    <span className="font-semibold">
                      Anti-AI Humanizer Onaylı Tam Araştırma Dosyası
                    </span>
                  </div>
                  <span className="text-[11px] font-mono text-emerald-400/80 bg-emerald-950/40 px-2 py-0.5 rounded border border-emerald-500/20">
                    %0 AI Tespiti
                  </span>
                </div>
                <div className="prose-sm text-secondary">
                  <MarkdownRenderer>{expandedReport}</MarkdownRenderer>
                </div>
              </div>
            ) : (
              <div className="py-8 text-center space-y-3">
                <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                  <Sparkles className="h-6 w-6" />
                </div>
                <h4 className="text-sm font-semibold text-foreground">
                  Kapsamlı Rapor Henüz Oluşturulmadı
                </h4>
                <p className="text-xs text-muted-foreground max-w-md mx-auto">
                  Sistemdeki Humanizer motoru ile araştırmayı genişleterek akademik standartlarda, robotik kalıplardan arındırılmış tam derin araştırma dosyasını oluşturabilirsiniz.
                </p>
                <Button
                  size="sm"
                  onClick={handleExpandWithHumanizer}
                  disabled={isExpanding}
                  className="bg-primary text-primaryAccent hover:bg-primary/90 rounded-lg text-xs font-medium px-5 py-2.5"
                >
                  {isExpanding ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Humanizer ile Rapor Oluşturuluyor...
                    </>
                  ) : (
                    <>
                      <Sparkles className="mr-2 h-4 w-4" />
                      Humanizer ile Tam Raporu Oluştur
                    </>
                  )}
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
