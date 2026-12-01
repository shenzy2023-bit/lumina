'use client'

import { useState } from 'react'

import Image from 'next/image'
import Link from 'next/link'
import { cn } from '@/lib/utils'
import { Check, Copy, Eye, Code2 } from 'lucide-react'
import { toast } from 'sonner'
import MermaidViewer from '@/components/chat/ChatArea/Messages/MermaidViewer'

import type {
  UnorderedListProps,
  OrderedListProps,
  EmphasizedTextProps,
  ItalicTextProps,
  StrongTextProps,
  BoldTextProps,
  DeletedTextProps,
  UnderlinedTextProps,
  HorizontalRuleProps,
  BlockquoteProps,
  AnchorLinkProps,
  HeadingProps,
  ImgProps,
  ParagraphProps,
  TableHeaderCellProps,
  TableProps,
  TableHeaderProps,
  TableBodyProps,
  TableRowProps,
  TableCellProps
} from './types'

import { HEADING_SIZES } from '../Heading/constants'
import { PARAGRAPH_SIZES } from '../Paragraph/constants'

const filterProps = (props: object) => {
  const newProps = { ...props }

  if ('node' in newProps) {
    delete newProps.node
  }

  return newProps
}

const UnorderedList = ({ className, ...props }: UnorderedListProps) => (
  <ul
    className={cn(
      className,
      PARAGRAPH_SIZES.body,
      'flex list-disc flex-col pl-10'
    )}
    {...filterProps(props)}
  />
)

const OrderedList = ({ className, ...props }: OrderedListProps) => (
  <ol
    className={cn(
      className,
      PARAGRAPH_SIZES.body,
      'flex list-decimal flex-col pl-10'
    )}
    {...filterProps(props)}
  />
)

const Paragraph = ({ className, ...props }: ParagraphProps) => (
  <div
    className={cn(className, PARAGRAPH_SIZES.body)}
    {...filterProps(props)}
  />
)

const EmphasizedText = ({ className, ...props }: EmphasizedTextProps) => (
  <em
    className={cn(className, 'text-sm font-semibold')}
    {...filterProps(props)}
  />
)

const ItalicText = ({ className, ...props }: ItalicTextProps) => (
  <i
    className={cn(className, 'italic', PARAGRAPH_SIZES.body)}
    {...filterProps(props)}
  />
)

const StrongText = ({ className, ...props }: StrongTextProps) => (
  <strong
    className={cn(className, 'text-sm font-semibold')}
    {...filterProps(props)}
  />
)

const BoldText = ({ className, ...props }: BoldTextProps) => (
  <b
    className={cn(className, 'text-sm font-semibold')}
    {...filterProps(props)}
  />
)

const UnderlinedText = ({ className, ...props }: UnderlinedTextProps) => (
  <u
    className={cn(className, 'underline', PARAGRAPH_SIZES.body)}
    {...filterProps(props)}
  />
)

const DeletedText = ({ className, ...props }: DeletedTextProps) => (
  <del
    className={cn(className, 'text-muted line-through', PARAGRAPH_SIZES.body)}
    {...filterProps(props)}
  />
)

const HorizontalRule = ({ className, ...props }: HorizontalRuleProps) => (
  <hr
    className={cn(className, 'mx-auto w-48 border-b border-border')}
    {...filterProps(props)}
  />
)

const InlineCode = ({ className, children, ...props }: { className?: string, children?: React.ReactNode, [key: string]: unknown }) => {
  const [output, setOutput] = useState<string | null>(null)
  const [isRunning, setIsRunning] = useState(false)
  const [copied, setCopied] = useState(false)
  const [showPreview, setShowPreview] = useState(false)
  
  const match = /language-(\w+)/.exec(className || '')
  const language = (match ? match[1] : '').toLowerCase()
  const isMermaid = language === 'mermaid'
  const isPython = language === 'python' || language === 'py'
  const isJS = ['javascript', 'js', 'typescript', 'ts'].includes(language)
  const isExecutable = isPython || isJS
  const isWebPreview = ['html', 'htm', 'svg'].includes(language)
  const codeContent = String(children).replace(/\n$/, '')
  const isBlock = String(children).includes('\n')

  if (isMermaid) {
    return <MermaidViewer chart={codeContent} />
  }

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(codeContent)
      setCopied(true)
      toast.success('Kod kopyalandı')
      setTimeout(() => setCopied(false), 2000)
    } catch {
      toast.error('Kopyalanamadı')
    }
  }

  const handleRun = async () => {
    setIsRunning(true)
    try {
      if (isJS) {
        const logs: string[] = []
        const customConsole = {
          log: (...args: unknown[]) => logs.push(args.map(a => typeof a === 'object' ? JSON.stringify(a, null, 2) : String(a)).join(' ')),
          error: (...args: unknown[]) => logs.push('[HATA] ' + args.map(a => String(a)).join(' ')),
          warn: (...args: unknown[]) => logs.push('[UYARI] ' + args.map(a => String(a)).join(' ')),
          info: (...args: unknown[]) => logs.push(args.map(a => String(a)).join(' ')),
        }
        try {
          const runFn = new Function('console', codeContent)
          const res = runFn(customConsole)
          if (res !== undefined) logs.push(`=> ${typeof res === 'object' ? JSON.stringify(res) : String(res)}`)
          setOutput(logs.join('\n') || 'Kod çalıştı (çıktı üretilmedi).')
        } catch (err: unknown) {
          setOutput(`Çalıştırma Hatası: ${err instanceof Error ? err.message : String(err)}`)
        }
      } else {
        const res = await fetch('/api/code/run', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code: codeContent, language: 'python' })
        })
        const data = await res.json()
        setOutput(data.output || 'Çıktı üretilmedi.')
      }
    } catch {
      setOutput('Çalıştırma başarısız oldu.')
    } finally {
      setIsRunning(false)
    }
  }

  if (isBlock) {
    return (
      <div className="relative my-4 rounded-xl overflow-hidden border border-border bg-background-secondary/50 font-dmmono">
        <div className="flex items-center justify-between px-4 py-2 bg-accent/30 border-b border-border text-xs text-muted-foreground">
          <div className="flex items-center gap-2">
            <span className="font-semibold uppercase tracking-wider text-[11px] text-primary/80">{language || 'kod'}</span>
            {isWebPreview && (
              <button
                type="button"
                onClick={() => setShowPreview(!showPreview)}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium transition ${
                  showPreview ? 'bg-primary text-primary-foreground' : 'bg-primary/10 text-primary hover:bg-primary/20'
                }`}
              >
                {showPreview ? <><Code2 size={12} /> Kodu Göster</> : <><Eye size={12} /> Canlı Önizle</>}
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            {isExecutable && (
              <button 
                onClick={handleRun}
                disabled={isRunning}
                className="flex items-center gap-1 text-primary hover:text-primary/80 transition-colors bg-primary/10 px-2.5 py-1 rounded text-xs font-medium"
              >
                {isRunning ? 'Çalışıyor...' : 'Çalıştır ▶'}
              </button>
            )}
            <button
              onClick={handleCopy}
              className="flex items-center gap-1 hover:text-foreground transition-colors px-2 py-1 rounded hover:bg-accent/50 text-[11px]"
              title="Kodu Kopyala"
            >
              {copied ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
              <span>{copied ? 'Kopyalandı' : 'Kopyala'}</span>
            </button>
          </div>
        </div>

        {showPreview && isWebPreview ? (
          <div className="p-4 bg-white dark:bg-zinc-950 min-h-[160px] flex items-center justify-center">
            {language === 'svg' ? (
              <div className="w-full flex justify-center p-4">
                {/* SECURITY: SVG kaynağı DOM'a HTML olarak yazılmıyor.
                    <img> içinde script/event handler çalışmaz. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(codeContent)}`}
                  alt="SVG önizleme"
                  className="max-w-full h-auto"
                />
              </div>
            ) : (
              <iframe
                title="Canlı Önizleme"
                srcDoc={codeContent}
                className="w-full h-80 rounded-lg border border-border bg-white"
                sandbox="allow-scripts"
              />
            )}
          </div>
        ) : (
          <pre className="p-4 overflow-x-auto text-sm">
            <code className={className} {...filterProps(props)}>
              {children}
            </code>
          </pre>
        )}

        {output !== null && (
          <div className="p-4 bg-black/40 border-t border-border text-xs font-mono text-green-400">
            <div className="flex justify-between items-center mb-2">
              <span className="text-muted-foreground">Terminal Çıktısı:</span>
              <button onClick={() => setOutput(null)} className="text-muted-foreground hover:text-white">Kapat (X)</button>
            </div>
            <pre className="whitespace-pre-wrap">{output}</pre>
          </div>
        )}
      </div>
    )
  }

  return (
    <code className={cn("relative whitespace-pre-wrap rounded-sm bg-background-secondary/50 p-1", className)} {...filterProps(props)}>
      {children}
    </code>
  )
}

const Blockquote = ({ className, ...props }: BlockquoteProps) => (
  <blockquote
    className={cn(className, 'italic', PARAGRAPH_SIZES.body)}
    {...filterProps(props)}
  />
)

const AnchorLink = ({ className, ...props }: AnchorLinkProps) => (
  <a
    className={cn(className, 'cursor-pointer text-xs underline')}
    target="_blank"
    rel="noopener noreferrer"
    {...filterProps(props)}
  />
)

const Heading1 = ({ className, ...props }: HeadingProps) => (
  <h1 className={cn(className, HEADING_SIZES[3])} {...filterProps(props)} />
)

const Heading2 = ({ className, ...props }: HeadingProps) => (
  <h2 className={cn(className, HEADING_SIZES[3])} {...filterProps(props)} />
)

const Heading3 = ({ className, ...props }: HeadingProps) => (
  <h3 className={cn(className, PARAGRAPH_SIZES.lead)} {...filterProps(props)} />
)

const Heading4 = ({ className, ...props }: HeadingProps) => (
  <h4 className={cn(className, PARAGRAPH_SIZES.lead)} {...filterProps(props)} />
)

const Heading5 = ({ className, ...props }: HeadingProps) => (
  <h5
    className={cn(className, PARAGRAPH_SIZES.title)}
    {...filterProps(props)}
  />
)

const Heading6 = ({ className, ...props }: HeadingProps) => (
  <h6
    className={cn(className, PARAGRAPH_SIZES.title)}
    {...filterProps(props)}
  />
)

const Img = ({ src, alt }: ImgProps) => {
  const [error, setError] = useState(false)

  if (!src) return null

  const srcString = typeof src === 'string' ? src : src.toString()

  return (
    <div className="w-full max-w-xl">
      {error ? (
        <div className="flex h-40 flex-col items-center justify-center gap-2 rounded-md bg-secondary/50 text-muted">
          <Paragraph className="text-primary">Image unavailable</Paragraph>
          <Link
            href={srcString}
            target="_blank"
            className="max-w-md truncate underline"
          >
            {srcString}
          </Link>
        </div>
      ) : (
        <Image
          src={srcString}
          width={1280}
          height={720}
          alt={alt ?? 'Rendered image'}
          className="size-full rounded-md object-cover"
          onError={() => setError(true)}
          unoptimized
        />
      )}
    </div>
  )
}

const Table = ({ className, ...props }: TableProps) => (
  <div className="w-full max-w-[560px] overflow-hidden rounded-md border border-border">
    <div className="w-full overflow-x-auto">
      <table className={cn(className, 'w-full')} {...filterProps(props)} />
    </div>
  </div>
)

const TableHead = ({ className, ...props }: TableHeaderProps) => (
  <thead
    className={cn(
      className,
      'rounded-md border-b border-border bg-transparent p-2 text-left text-sm font-[600]'
    )}
    {...filterProps(props)}
  />
)

const TableHeadCell = ({ className, ...props }: TableHeaderCellProps) => (
  <th
    className={cn(className, 'p-2 text-sm font-[600]')}
    {...filterProps(props)}
  />
)

const TableBody = ({ className, ...props }: TableBodyProps) => (
  <tbody className={cn(className, 'text-xs')} {...filterProps(props)} />
)

const TableRow = ({ className, ...props }: TableRowProps) => (
  <tr
    className={cn(className, 'border-b border-border last:border-b-0')}
    {...filterProps(props)}
  />
)

const TableCell = ({ className, ...props }: TableCellProps) => (
  <td
    className={cn(className, 'whitespace-nowrap p-2 font-[400]')}
    {...filterProps(props)}
  />
)

export const components = {
  h1: Heading1,
  h2: Heading2,
  h3: Heading3,
  h4: Heading4,
  h5: Heading5,
  h6: Heading6,
  ul: UnorderedList,
  ol: OrderedList,
  em: EmphasizedText,
  i: ItalicText,
  strong: StrongText,
  b: BoldText,
  u: UnderlinedText,
  del: DeletedText,
  hr: HorizontalRule,
  blockquote: Blockquote,
  code: InlineCode,
  pre: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
  a: AnchorLink,
  img: Img,
  p: Paragraph,
  table: Table,
  thead: TableHead,
  th: TableHeadCell,
  tbody: TableBody,
  tr: TableRow,
  td: TableCell
}
