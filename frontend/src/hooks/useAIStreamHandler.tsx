'use client'
import { useCallback, useRef } from 'react'
import useChatActions from '@/hooks/useChatActions'
import { useStore } from '../store'
import { useQueryState } from 'nuqs'
import { COUNCIL_ROLES } from '@/lib/councilRoles'
import { useAuth } from '@/hooks/useAuth'
import { supabase } from '@/lib/supabase'
import { streamLuminauto } from '@/lib/luminauto'
import type { AgentRun } from '@/types/os'

const parseArgsPreview = (value: unknown): Record<string, unknown> => {
  if (value && typeof value === 'object') return value as Record<string, unknown>
  if (typeof value === 'string') {
    try {
      return JSON.parse(value)
    } catch {
      return { raw: value }
    }
  }
  return {}
}

const useAIChatStreamHandler = () => {
  const { user } = useAuth()
  const setMessages = useStore((state) => state.setMessages)
  const { addMessage, focusChatInput } = useChatActions()
  const setIsStreaming = useStore((state) => state.setIsStreaming)
  const setStreamingErrorMessage = useStore((state) => state.setStreamingErrorMessage)
  const selectedModel = useStore((state) => state.selectedModel)
  const [sessionId, setSessionId] = useQueryState('session')
  const isFastMode = useStore((state) => state.isFastMode)
  const isWebSearch = useStore((state) => state.isWebSearch)
  const isImageMode = useStore((state) => state.isImageMode)
  const isHumanizer = useStore((state) => state.isHumanizer)
  const isPromptEnhancer = useStore((state) => state.isPromptEnhancer)
  const isGrammarChecker = useStore((state) => state.isGrammarChecker)
  const isReasoning = useStore((state) => state.isReasoning)
  const isCompareMode = useStore((state) => state.isCompareMode)
  const selectedModel2 = useStore((state) => state.selectedModel2)
  const temperature = useStore((state) => state.temperature)
  const persona = useStore((state) => state.persona)
  const isAgentMode = useStore((state) => state.isAgentMode)
  const isDeepResearch = useStore((state) => state.isDeepResearch)
  const isMem0 = useStore((state) => state.isMem0)
  const isRag = useStore((state) => state.isRag)
  const isCouncilMode = useStore((state) => state.isCouncilMode)
  const councilMembers = useStore((state) => state.councilMembers)
  const judgeModel = useStore((state) => state.judgeModel)
  
  // Ref to allow cancellation
  const abortRef = useRef<AbortController | null>(null)

  const handleStreamResponse = useCallback(
    async (input: string | FormData) => {
      setIsStreaming(true)
      setStreamingErrorMessage('')

      // Cancel any previous in-flight request
      if (abortRef.current) {
        abortRef.current.abort()
      }
      abortRef.current = new AbortController()

      const messageContent = input instanceof FormData ? (input.get('message') as string) : input
      const attachedImagesStore = useStore.getState().attachedImages
      const imagesPayload = attachedImagesStore.length > 0 ? attachedImagesStore.map(img => ({ url: img.dataUrl, revised_prompt: img.name || 'image' })) : undefined

      addMessage({
        role: 'user',
        content: messageContent,
        created_at: Math.floor(Date.now() / 1000),
        images: imagesPayload
      })

      addMessage({
        role: 'agent',
        content: '',
        created_at: Math.floor(Date.now() / 1000) + 1,
        streamingError: false,
        streaming: true
      })

      try {
        const { data: { session } } = await supabase.auth.getSession()
        const authHeaders: Record<string, string> = session?.access_token
          ? { Authorization: `Bearer ${session.access_token}` }
          : {}
        const messagesToSend = useStore.getState().messages
          .filter(m => m.role === 'user' || m.role === 'agent')
          .map(m => ({
            role: m.role === 'agent' ? 'assistant' : m.role,
            content: m.content === '' || m.content === '...' ? '' : m.content
          }))

        // Remove last empty assistant placeholder
        messagesToSend.pop()

        const personasList = useStore.getState().personas || []
        const currentPersonaObj = personasList.find(p => p.id === persona)
        const activeProject = useStore.getState().activeProject

        let finalSysPrompt = currentPersonaObj?.system_prompt || undefined
        if (activeProject?.instructions?.trim()) {
          const projectContext = `[Aktif Çalışma Alanı: ${activeProject.name}]\n${activeProject.instructions.trim()}`
          finalSysPrompt = finalSysPrompt ? `${finalSysPrompt}\n\n${projectContext}` : projectContext
        }

        const attachedImagesPayload = attachedImagesStore.length > 0 ? attachedImagesStore.map(img => img.dataUrl) : undefined

        const fallbackModel = useStore.getState().agents.find(a => a.id.includes('3.8-flash'))?.id
          || useStore.getState().agents.find(a => a.id.includes('2.5-flash'))?.id
          || useStore.getState().agents[0]?.id
          || 'gemini/gemini-3.8-flash'
        const effectiveModel = selectedModel || fallbackModel

        const requestData = {
          model_name: effectiveModel,
          messages: messagesToSend,
          max_tokens: 4096,
          attached_images: attachedImagesPayload,
          fast_mode: isFastMode,
          web_search: isWebSearch,
          image_mode: isImageMode,
          humanizer: isHumanizer,
          prompt_enhancer: isPromptEnhancer,
          grammar_checker: isGrammarChecker,
          reasoning: isReasoning,
          temperature: temperature,
          system_prompt: finalSysPrompt,
          session_id: sessionId,
          user_id: user?.id || "default_user",
          agent_mode: isAgentMode,
          deep_research: isDeepResearch,
          deep_research_humanize: isHumanizer,
          use_mem0: isMem0,
          use_rag: isRag,
          stream: true,
          is_council_mode: isCouncilMode,
          council_members: councilMembers.map(cm => ({
            model: cm.model,
            role_name: COUNCIL_ROLES[cm.roleId]?.name || cm.roleId,
            role_prompt: COUNCIL_ROLES[cm.roleId]?.prompt || ""
          })),
          judge_model: judgeModel || selectedModel
        }

        // ── Luminauto (Autonomous Agent) ─────────────────────────────────────
        if (useStore.getState().isAutopilot) {
          const runSeed: AgentRun = {
            run_id: `local_${Date.now()}`,
            model: effectiveModel,
            goal: messageContent,
            status: 'running',
            steps: [],
            toolCalls: []
          }
          const updateRun = (updater: (run: AgentRun) => AgentRun) => {
            setMessages((prev) => {
              const next = [...prev]
              const last = next[next.length - 1]
              if (last && last.role === 'agent') {
                last.agentRun = updater(last.agentRun || runSeed)
              }
              return next
            })
          }
          const setStatus = (status?: string) => {
            setMessages((prev) => {
              const next = [...prev]
              const last = next[next.length - 1]
              if (last && last.role === 'agent') last.statusMessage = status
              return next
            })
          }

          await streamLuminauto(
            {
              model_name: effectiveModel,
              messages: messagesToSend,
              goal: messageContent,
              session_id: sessionId,
              system_prompt: finalSysPrompt,
              temperature
            },
            authHeaders,
            abortRef.current.signal,
            {
              onEvent: (event) => {
                if (event.type === 'run_started') {
                  updateRun((run) => ({
                    ...run,
                    run_id: String(event.run_id || run.run_id),
                    maxSteps: Number(event.max_steps || 0),
                    autoApprove: Boolean(event.auto_approve),
                    ...(event.plan ? { plan: event.plan as string[] } : {})
                  }))
                } else if (event.type === 'status' && event.status) {
                  setStatus(String(event.status))
                } else if (event.type === 'approval_requested') {
                  updateRun((run) => ({
                    ...run,
                    approval: {
                      callId: String(event.call_id),
                      tool: String(event.tool),
                      args: parseArgsPreview(event.args)
                    },
                    toolCalls: run.toolCalls.map((call) =>
                      call.id === String(event.call_id) ? { ...call, status: 'approval_required' } : call
                    )
                  }))
                  setStatus(`⏸️ '${String(event.tool)}' aracı onay bekliyor`)
                } else if (event.type === 'run_cancelled') {
                  updateRun((run) => ({ ...run, status: 'cancelled' }))
                } else if (event.type === 'step_started') {
                  updateRun((run) => ({
                    ...run,
                    steps: [
                      ...run.steps,
                      { idx: Number(event.step), title: String(event.title || ''), status: 'running' }
                    ]
                  }))
                } else if (event.type === 'step_finished') {
                  updateRun((run) => ({
                    ...run,
                    steps: run.steps.map((step) =>
                      step.idx === Number(event.step)
                        ? { ...step, status: String(event.status), tool: event.tool ? String(event.tool) : step.tool }
                        : step
                    )
                  }))
                } else if (event.type === 'tool_call_started') {
                  updateRun((run) => ({
                    ...run,
                    toolCalls: [
                      ...run.toolCalls,
                      {
                        id: String(event.call_id),
                        step: Number(event.step),
                        tool: String(event.tool),
                        args: parseArgsPreview(event.args),
                        status: 'running',
                        result: ''
                      }
                    ]
                  }))
                } else if (event.type === 'tool_call_finished') {
                  updateRun((run) => ({
                    ...run,
                    toolCalls: run.toolCalls.map((call) =>
                      call.id === String(event.call_id)
                        ? {
                            ...call,
                            status: String(event.status) as AgentRun['toolCalls'][number]['status'],
                            result: String(event.result || '')
                          }
                        : call
                    )
                  }))
                } else if (event.type === 'error') {
                  setMessages((prev) => {
                    const next = [...prev]
                    const last = next[next.length - 1]
                    if (last && last.role === 'agent') {
                      last.streamingError = true
                      last.content = String(event.message || 'Bilinmeyen hata')
                    }
                    return next
                  })
                }
              },
              onToken: (text) => {
                setMessages((prev) => {
                  const next = [...prev]
                  const last = next[next.length - 1]
                  if (last && last.role === 'agent') {
                    last.content = (last.content || '') + text
                    last.statusMessage = undefined
                  }
                  return next
                })
              },
              onFinish: (event) => {
                if (event.session_id && event.session_id !== sessionId) {
                  setSessionId(String(event.session_id), { shallow: true })
                }
                updateRun((run) => ({
                  ...run,
                  status: (String(event.status || 'completed') as AgentRun['status']) || 'completed',
                  answer: String(event.answer || '')
                }))
                setMessages((prev) => {
                  const next = [...prev]
                  const last = next[next.length - 1]
                  if (last && last.role === 'agent') {
                    last.streaming = false
                    last.statusMessage = undefined
                  }
                  return next
                })
              }
            }
          )
          return
        }

        // ── Compare Mode (non-streaming parallel fetch) ──────────────────────
        if (isCompareMode && selectedModel2) {
          const reqData2 = { ...requestData, model_name: selectedModel2, stream: false }

          setMessages((prev) => {
            const newM = [...prev]
            const last = newM[newM.length - 1]
            if (last && last.role === 'agent') {
              last.modelName = selectedModel || 'Model 1'
              last.modelName2 = selectedModel2
              last.content2 = '...'
            }
            return newM
          })

          const start1 = performance.now();
          const start2 = performance.now();

          const [res1, res2] = await Promise.allSettled([
            fetch('/api/chat', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', ...authHeaders },
              body: JSON.stringify({ ...requestData, stream: false })
            }).then(async r => {
              const data = await r.json();
              data.time = ((performance.now() - start1) / 1000).toFixed(2);
              return data;
            }),
            fetch('/api/chat', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', ...authHeaders },
              body: JSON.stringify(reqData2)
            }).then(async r => {
              const data = await r.json();
              data.time = ((performance.now() - start2) / 1000).toFixed(2);
              return data;
            })
          ])

          let finalSessionId = sessionId
          if (res1.status === 'fulfilled' && res1.value.session_id) finalSessionId = res1.value.session_id
          else if (res2.status === 'fulfilled' && res2.value.session_id) finalSessionId = res2.value.session_id
          if (finalSessionId && finalSessionId !== sessionId) setSessionId(finalSessionId, { shallow: true })

          setMessages((prevMessages) => {
            const newMessages = [...prevMessages]
            const lastMessage = newMessages[newMessages.length - 1]
            if (lastMessage && lastMessage.role === 'agent') {
              if (res1.status === 'fulfilled') {
                lastMessage.content = res1.value.response;
                lastMessage.time = res1.value.time;
              }
              else { lastMessage.streamingError = true; lastMessage.content = 'Error: ' + String(res1.reason) }
              if (res2.status === 'fulfilled') {
                lastMessage.content2 = res2.value.response;
                lastMessage.time2 = res2.value.time;
              }
              else { lastMessage.streamingError2 = true; lastMessage.content2 = 'Error: ' + String(res2.reason) }
            }
            return newMessages
          })
          setIsStreaming(false)
          return
        }

        // ── Single Model SSE Streaming ────────────────────────────────────────
        const response = await fetch('/api/chat/stream', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...authHeaders },
          body: JSON.stringify(requestData),
          signal: abortRef.current.signal
        })

        if (!response.ok) {
          const errData = await response.json().catch(() => ({}))
          throw new Error(errData.detail || `HTTP ${response.status}`)
        }

        if (!response.body) throw new Error('No response body')

        const reader = response.body.getReader()
        const decoder = new TextDecoder()
        let buffer = ''

        let accumulatedChunk = ''
        let flushTimeout: NodeJS.Timeout | null = null
        let lastFlushTime = 0
        const FLUSH_INTERVAL_MS = 35

        const flushBuffer = () => {
          if (flushTimeout) {
            clearTimeout(flushTimeout)
            flushTimeout = null
          }
          if (!accumulatedChunk) return
          const chunkToAppend = accumulatedChunk
          accumulatedChunk = ''
          lastFlushTime = performance.now()
          setMessages((prevMessages) => {
            const newMessages = [...prevMessages]
            const lastMessage = newMessages[newMessages.length - 1]
            if (lastMessage && lastMessage.role === 'agent') {
              lastMessage.content = (lastMessage.content || '') + chunkToAppend
              lastMessage.modelName = selectedModel || ''
              lastMessage.statusMessage = undefined
            }
            return newMessages
          })
        }

        const queueChunk = (chunk: string) => {
          accumulatedChunk += chunk
          const now = performance.now()
          if (now - lastFlushTime >= FLUSH_INTERVAL_MS) {
            flushBuffer()
          } else if (!flushTimeout) {
            flushTimeout = setTimeout(flushBuffer, Math.max(0, FLUSH_INTERVAL_MS - (now - lastFlushTime)))
          }
        }

        while (true) {
          const { done, value } = await reader.read()
          if (done) break

          buffer += decoder.decode(value, { stream: true })
          const lines = buffer.split('\n')
          buffer = lines.pop() || ''  // Keep incomplete last line

          for (const line of lines) {
            if (!line.startsWith('data: ')) continue
            const jsonStr = line.slice(6).trim()
            if (!jsonStr) continue

            try {
              const parsed = JSON.parse(jsonStr)

              if (parsed.status) {
                flushBuffer()
                setMessages((prevMessages) => {
                  const newMessages = [...prevMessages]
                  const lastMessage = newMessages[newMessages.length - 1]
                  if (lastMessage && lastMessage.role === 'agent') {
                    lastMessage.statusMessage = parsed.status
                  }
                  return newMessages
                })
              }

              if (parsed.error) {
                flushBuffer()
                setMessages((prevMessages) => {
                  const newMessages = [...prevMessages]
                  const lastMessage = newMessages[newMessages.length - 1]
                  if (lastMessage && lastMessage.role === 'agent') {
                    lastMessage.streaming = false
                    lastMessage.statusMessage = undefined
                    lastMessage.streamingError = true
                    lastMessage.content = parsed.error
                  }
                  return newMessages
                })
                setIsStreaming(false)
                return
              }

              if (parsed.chunk !== undefined && !parsed.done) {
                queueChunk(parsed.chunk)
              }

              if (parsed.done) {
                flushBuffer()
                if (parsed.session_id && parsed.session_id !== sessionId) {
                  setSessionId(parsed.session_id, { shallow: true })
                }
                if (parsed.sources && parsed.sources.length > 0) {
                  setMessages((prevMessages) => {
                    const newMessages = [...prevMessages]
                    const lastMessage = newMessages[newMessages.length - 1]
                    if (lastMessage && lastMessage.role === 'agent') {
                      lastMessage.sources = parsed.sources
                    }
                    return newMessages
                  })
                }
                if (parsed.research_dossier) {
                  setMessages((prevMessages) => {
                    const newMessages = [...prevMessages]
                    const lastMessage = newMessages[newMessages.length - 1]
                    if (lastMessage && lastMessage.role === 'agent') {
                      lastMessage.researchDossier = parsed.research_dossier
                    }
                    return newMessages
                  })
                }
                // Clear the streaming flag so the "Lumina düşünüyor" loader
                // disappears once the stream is complete.
                setMessages((prevMessages) => {
                  const newMessages = [...prevMessages]
                  const lastMessage = newMessages[newMessages.length - 1]
                  if (lastMessage && lastMessage.role === 'agent') {
                    lastMessage.streaming = false
                    lastMessage.statusMessage = undefined
                  }
                  return newMessages
                })
              }
            } catch {
              // Incomplete JSON — wait for next chunk
            }
          }
        }
        flushBuffer()

      } catch (error) {
        if ((error as Error).name === 'AbortError') return  // User cancelled

        setStreamingErrorMessage((error instanceof Error ? error.message : String(error)))
        setMessages((prevMessages) => {
          const newMessages = [...prevMessages]
          const lastMessage = newMessages[newMessages.length - 1]
          if (lastMessage && lastMessage.role === 'agent') {
            lastMessage.streaming = false
            lastMessage.statusMessage = undefined
            lastMessage.streamingError = true
            lastMessage.content = `Hata: ${error instanceof Error ? error.message : String(error)}`
          }
          return newMessages
        })
      } finally {
        focusChatInput()
        setIsStreaming(false)
      }
    },
    [
      addMessage, setMessages, setIsStreaming, setStreamingErrorMessage, focusChatInput,
      selectedModel, selectedModel2, sessionId, setSessionId,
      isFastMode, isWebSearch, isImageMode, isHumanizer, isPromptEnhancer,
      isGrammarChecker, isReasoning, isCompareMode,
      isMem0, isRag, isAgentMode, isDeepResearch, temperature, persona,
      isCouncilMode, councilMembers, judgeModel, user?.id
    ]
  )

  const cancelStream = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort()
      abortRef.current = null
    }
  }, [])

  return { handleStreamResponse, cancelStream }
}

export default useAIChatStreamHandler
