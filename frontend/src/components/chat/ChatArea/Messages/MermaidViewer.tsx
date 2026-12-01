'use client'

import React, { useEffect, useRef, useState } from 'react'
import { 
  Download, 
  Maximize2, 
  Minimize2, 
  ZoomIn, 
  ZoomOut, 
  RotateCcw, 
  Code2, 
  Eye, 
  Check, 
  Copy 
} from 'lucide-react'
import { toast } from 'sonner'

interface MermaidViewerProps {
  chart: string
}

export default function MermaidViewer({ chart }: MermaidViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [svgContent, setSvgContent] = useState<string>('')
  const [error, setError] = useState<string | null>(null)
  const [scale, setScale] = useState(1)
  const [showCode, setShowCode] = useState(false)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [copied, setCopied] = useState(false)

  const cleanChart = chart.trim()

  useEffect(() => {
    let isMounted = true

    async function renderChart() {
      try {
        setError(null)
        const mermaid = (await import('mermaid')).default
        mermaid.initialize({
          startOnLoad: false,
          theme: 'dark',
          themeVariables: {
            darkMode: true,
            background: '#09090b',
            primaryColor: '#6366f1',
            primaryTextColor: '#f4f4f5',
            primaryBorderColor: '#4f46e5',
            lineColor: '#a1a1aa',
            secondaryColor: '#27272a',
            tertiaryColor: '#18181b',
          },
          // SECURITY: 'loose' mermaid modu HTML etiketlerini sanitize etmez ve
          // render sonrası SVG dangerouslySetInnerHTML ile DOM'a yazıldığı için
          // model çıktısından script çalıştırılabilirdi. 'strict' moda alındı.
          securityLevel: 'strict',
          fontFamily: 'inherit',
        })

        const id = `mermaid-${Math.random().toString(36).substring(2, 9)}`
        const { svg } = await mermaid.render(id, cleanChart)
        if (isMounted) {
          // Defence in depth: even if mermaid changes its policy, strip any
          // script/event-handler surface before the SVG reaches the DOM.
          const { default: DOMPurify } = await import('dompurify')
          const sanitized =
            typeof DOMPurify.sanitize === 'function'
              ? DOMPurify.sanitize(svg, { USE_PROFILES: { svg: true, svgFilters: true } })
              : svg
          setSvgContent(sanitized)
        }
      } catch (err: unknown) {
        if (isMounted) {
          console.warn('Mermaid render error:', err)
          setError(err instanceof Error ? err.message : 'Diyagram derlenemedi')
        }
      }
    }

    renderChart()

    return () => {
      isMounted = false
    }
  }, [cleanChart])

  const handleCopyCode = () => {
    navigator.clipboard.writeText(cleanChart)
    setCopied(true)
    toast.success('Mermaid kodu kopyalandı')
    setTimeout(() => setCopied(false), 2000)
  }

  const handleDownloadSvg = () => {
    if (!svgContent) return
    const blob = new Blob([svgContent], { type: 'image/svg+xml;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `diagram_${Date.now()}.svg`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
    toast.success('Diyagram SVG olarak indirildi')
  }

  const handleZoomIn = () => setScale((s) => Math.min(s + 0.2, 3))
  const handleZoomOut = () => setScale((s) => Math.max(s - 0.2, 0.4))
  const handleResetZoom = () => setScale(1)

  return (
    <div
      className={`my-4 rounded-xl border border-primary/20 bg-background/80 overflow-hidden shadow-sm transition-all ${
        isFullscreen
          ? 'fixed inset-4 z-50 flex flex-col bg-background/95 backdrop-blur-md shadow-2xl border-primary/40'
          : 'relative'
      }`}
    >
      {/* Header Toolbar */}
      <div className="flex items-center justify-between px-3.5 py-2 bg-accent/40 border-b border-primary/10 text-xs">
        <div className="flex items-center gap-2">
          <span className="font-semibold uppercase tracking-wider text-[11px] text-primary">
            📊 Canlı Mimari & Şema
          </span>
          <button
            type="button"
            onClick={() => setShowCode(!showCode)}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-primary/10 text-primary hover:bg-primary/20 transition-colors"
          >
            {showCode ? (
              <>
                <Eye size={12} /> Şemayı Göster
              </>
            ) : (
              <>
                <Code2 size={12} /> Kodu Göster
              </>
            )}
          </button>
        </div>

        <div className="flex items-center gap-1.5 text-muted-foreground">
          {!showCode && !error && (
            <>
              <button
                type="button"
                onClick={handleZoomOut}
                className="p-1 hover:text-foreground hover:bg-accent rounded transition-colors"
                title="Küçült (-)"
              >
                <ZoomOut size={14} />
              </button>
              <button
                type="button"
                onClick={handleResetZoom}
                className="p-1 hover:text-foreground hover:bg-accent rounded transition-colors text-[10px] font-mono font-medium"
                title="Yakınlaştırmayı Sıfırla"
              >
                <RotateCcw size={13} />
              </button>
              <button
                type="button"
                onClick={handleZoomIn}
                className="p-1 hover:text-foreground hover:bg-accent rounded transition-colors"
                title="Büyüt (+)"
              >
                <ZoomIn size={14} />
              </button>
              <span className="w-px h-3.5 bg-primary/20 mx-1" />
              <button
                type="button"
                onClick={handleDownloadSvg}
                className="p-1 hover:text-foreground hover:bg-accent rounded transition-colors"
                title="SVG İndir"
              >
                <Download size={14} />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={handleCopyCode}
            className="p-1 hover:text-foreground hover:bg-accent rounded transition-colors"
            title="Kodu Kopyala"
          >
            {copied ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
          </button>

          <button
            type="button"
            onClick={() => setIsFullscreen(!isFullscreen)}
            className="p-1 hover:text-foreground hover:bg-accent rounded transition-colors"
            title={isFullscreen ? 'Tam Ekrandan Çık' : 'Tam Ekran'}
          >
            {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          </button>
        </div>
      </div>

      {/* Content Area */}
      <div className={`p-4 overflow-auto flex items-center justify-center min-h-[180px] ${isFullscreen ? 'flex-1' : ''}`}>
        {showCode ? (
          <pre className="w-full text-xs font-mono p-3 bg-accent/20 rounded-lg overflow-x-auto text-primary/90">
            <code>{cleanChart}</code>
          </pre>
        ) : error ? (
          <div className="flex flex-col items-center justify-center p-4 text-center">
            <p className="text-xs text-amber-400 font-medium mb-2">Şema doğrudan derlenemedi:</p>
            <pre className="text-[11px] font-mono p-2 bg-destructive/10 text-destructive rounded border border-destructive/20 max-w-full overflow-x-auto text-left">
              {error}
            </pre>
            <pre className="mt-2 text-xs font-mono p-2 bg-accent/30 rounded max-w-full overflow-x-auto text-left text-muted-foreground">
              {cleanChart}
            </pre>
          </div>
        ) : svgContent ? (
          <div
            ref={containerRef}
            style={{ transform: `scale(${scale})`, transformOrigin: 'center center', transition: 'transform 0.15s ease-out' }}
            className="w-full flex justify-center [&>svg]:max-w-full [&>svg]:h-auto"
            dangerouslySetInnerHTML={{ __html: svgContent }}
          />
        ) : (
          <div className="flex items-center gap-2 text-xs text-muted-foreground animate-pulse">
            <span>Şema çiziliyor...</span>
          </div>
        )}
      </div>
    </div>
  )
}
