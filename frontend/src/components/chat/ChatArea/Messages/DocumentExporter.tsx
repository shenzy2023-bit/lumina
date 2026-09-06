'use client'

import React, { useState } from 'react'
import { FileDown, FileText, Download, Printer, Check } from 'lucide-react'
import { toast } from 'sonner'

interface DocumentExporterProps {
  content: string
  modelName?: string
}

export default function DocumentExporter({ content, modelName }: DocumentExporterProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [downloaded, setDownloaded] = useState<string | null>(null)

  const handleExportMarkdown = () => {
    try {
      const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `lumina_${modelName ? modelName.replace(/[^a-zA-Z0-9]/g, '_') : 'report'}_${Date.now()}.md`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
      setDownloaded('md')
      toast.success('Markdown dosyası indirildi')
      setTimeout(() => setDownloaded(null), 2000)
    } catch {
      toast.error('Dışa aktarma başarısız')
    }
    setIsOpen(false)
  }

  const handleExportText = () => {
    try {
      // Strip markdown syntax for clean text
      const cleanText = content.replace(/```[\s\S]*?```/g, (m) => m.replace(/```/g, ''))
      const blob = new Blob([cleanText], { type: 'text/plain;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `lumina_text_${Date.now()}.txt`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
      setDownloaded('txt')
      toast.success('Metin dosyası indirildi')
      setTimeout(() => setDownloaded(null), 2000)
    } catch {
      toast.error('Dışa aktarma başarısız')
    }
    setIsOpen(false)
  }

  const handlePrintPdf = () => {
    try {
      const printWindow = window.open('', '_blank')
      if (!printWindow) {
        toast.error('Açılır pencere engellendi. Lütfen izin verin.')
        return
      }

      const html = `
        <!DOCTYPE html>
        <html lang="tr">
        <head>
          <meta charset="utf-8">
          <title>Lumina Raporu - ${new Date().toLocaleDateString('tr-TR')}</title>
          <style>
            body {
              font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
              line-height: 1.6;
              color: #1a1a1a;
              padding: 40px;
              max-width: 800px;
              margin: 0 auto;
            }
            header {
              border-bottom: 2px solid #6366f1;
              padding-bottom: 16px;
              margin-bottom: 24px;
              display: flex;
              justify-content: space-between;
              align-items: flex-end;
            }
            .brand {
              font-size: 24px;
              font-weight: 800;
              color: #4f46e5;
              letter-spacing: -0.5px;
            }
            .meta {
              font-size: 12px;
              color: #666;
            }
            pre {
              background: #f4f4f5;
              border: 1px solid #e4e4e7;
              border-radius: 8px;
              padding: 12px;
              overflow-x: auto;
              font-size: 13px;
            }
            code {
              font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
            }
            table {
              width: 100%;
              border-collapse: collapse;
              margin: 16px 0;
            }
            th, td {
              border: 1px solid #e4e4e7;
              padding: 8px 12px;
              text-align: left;
            }
            th {
              background: #f4f4f5;
            }
            blockquote {
              border-left: 4px solid #6366f1;
              padding-left: 16px;
              margin: 16px 0;
              color: #4b5563;
              font-style: italic;
            }
            footer {
              margin-top: 48px;
              padding-top: 16px;
              border-top: 1px solid #e4e4e7;
              font-size: 11px;
              color: #888;
              text-align: center;
            }
            @media print {
              body { padding: 0; }
              header { margin-top: 0; }
            }
          </style>
        </head>
        <body>
          <header>
            <div class="brand">LUMINA AI</div>
            <div class="meta">
              Model: ${modelName || 'Lumina Assistant'}<br>
              Tarih: ${new Date().toLocaleString('tr-TR')}
            </div>
          </header>
          <div class="content">
            ${content
              .replace(/&/g, '&amp;')
              .replace(/</g, '&lt;')
              .replace(/>/g, '&gt;')
              .replace(/```([\s\S]*?)```/g, '<pre><code>$1</code></pre>')
              .replace(/\n\n/g, '<p></p>')
              .replace(/\n/g, '<br>')}
          </div>
          <footer>
            Lumina Yapay Zeka Sistemi tarafından oluşturuldu.
          </footer>
          <script>
            window.onload = function() {
              window.print();
            };
          </script>
        </body>
        </html>
      `
      printWindow.document.write(html)
      printWindow.document.close()
    } catch {
      toast.error('PDF penceresi hazırlanamadı')
    }
    setIsOpen(false)
  }

  return (
    <div className="relative inline-block">
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-1 text-[11px] text-muted-foreground hover:text-primary transition-colors px-1.5 py-1 rounded hover:bg-accent/60"
        title="Doküman Olarak Dışa Aktar"
      >
        <FileDown size={13} />
        <span>Dışa Aktar</span>
      </button>

      {isOpen && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setIsOpen(false)} />
          <div className="absolute right-0 bottom-full mb-1 z-50 w-44 rounded-xl border border-primary/20 bg-background/95 backdrop-blur-md p-1.5 shadow-xl animate-in fade-in zoom-in-95">
            <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground border-b border-primary/10 mb-1">
              Rapor / Dışa Aktar
            </div>
            <button
              type="button"
              onClick={handlePrintPdf}
              className="w-full flex items-center gap-2 px-2 py-1.5 text-xs text-left rounded-lg hover:bg-accent transition-colors text-foreground"
            >
              <Printer size={13} className="text-indigo-400" />
              <span>PDF Olarak Yazdır</span>
            </button>
            <button
              type="button"
              onClick={handleExportMarkdown}
              className="w-full flex items-center gap-2 px-2 py-1.5 text-xs text-left rounded-lg hover:bg-accent transition-colors text-foreground"
            >
              {downloaded === 'md' ? <Check size={13} className="text-emerald-400" /> : <FileText size={13} className="text-amber-400" />}
              <span>Markdown (.md)</span>
            </button>
            <button
              type="button"
              onClick={handleExportText}
              className="w-full flex items-center gap-2 px-2 py-1.5 text-xs text-left rounded-lg hover:bg-accent transition-colors text-foreground"
            >
              {downloaded === 'txt' ? <Check size={13} className="text-emerald-400" /> : <Download size={13} className="text-cyan-400" />}
              <span>Düz Metin (.txt)</span>
            </button>
          </div>
        </>
      )}
    </div>
  )
}
