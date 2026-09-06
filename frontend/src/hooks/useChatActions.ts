import { useCallback } from 'react'
import { toast } from 'sonner'

import { useStore } from '../store'

import { AgentDetails, type ChatMessage } from '@/types/os'
import { useQueryState } from 'nuqs'

const useChatActions = () => {
  const { chatInputRef } = useStore()
  const setMessages = useStore((state) => state.setMessages)
  const setIsEndpointActive = useStore((state) => state.setIsEndpointActive)
  const setIsEndpointLoading = useStore((state) => state.setIsEndpointLoading)
  const setAgents = useStore((state) => state.setAgents)
  const setSelectedModel = useStore((state) => state.setSelectedModel)
  const setMode = useStore((state) => state.setMode)
  const [agentId, setAgentId] = useQueryState('agent')

  const getAgents = useCallback(async (): Promise<AgentDetails[]> => {
    try {
      const res = await fetch("/api/models")
      if (!res.ok) throw new Error("Failed to fetch models")
      const data = await res.json()
      
      // data.models usually looks like: [{ name: 'llama-3.1-8b-instant', engine_display: 'Groq', ... }]
      const models: Array<{ name: string; engine_display?: string }> = Array.isArray(data.models) ? data.models : []
      return models.map((model) => ({
        id: model.name,
        name: model.name,
        model: { model: model.name, provider: model.engine_display || "Local" }
      })) as AgentDetails[]
    } catch {
      toast.error('Error fetching models')
      return []
    }
  }, [])

  const clearChat = useCallback(() => {
    setMessages([])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const focusChatInput = useCallback(() => {
    setTimeout(() => {
      requestAnimationFrame(() => chatInputRef?.current?.focus())
    }, 0)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const addMessage = useCallback(
    (message: ChatMessage) => {
      setMessages((prevMessages) => [...prevMessages, message])
    },
    [setMessages]
  )

  const initialize = useCallback(async () => {
    setIsEndpointLoading(true)
    try {
      const agents: AgentDetails[] = await getAgents()
      
      if (agents.length > 0) {
        setIsEndpointActive(true)
        setMode('agent')
        setAgents(agents)
        
        if (!agentId) {
          const defaultAgent = agents.find(a => a.id === 'gemini/gemini-3.8-flash' || a.id.includes('gemini-3.8-flash') || a.id.includes('3.8-flash'))
            || agents.find(a => a.id === 'gemini/gemini-2.5-flash' || a.id.includes('gemini-2.5-flash') || a.id.includes('gemini-1.5-flash') || a.id.includes('flash'))
            || agents[0]
          setAgentId(defaultAgent.id)
          setSelectedModel(defaultAgent.id)
        } else {
          const agent = agents.find((a) => a.id === agentId)
          if (agent) {
            setSelectedModel(agent.id)
          } else {
            const defaultAgent = agents.find(a => a.id === 'gemini/gemini-3.8-flash' || a.id.includes('gemini-3.8-flash') || a.id.includes('3.8-flash'))
              || agents.find(a => a.id === 'gemini/gemini-2.5-flash' || a.id.includes('gemini-2.5-flash') || a.id.includes('gemini-1.5-flash') || a.id.includes('flash'))
              || agents[0]
            setAgentId(defaultAgent.id)
            setSelectedModel(defaultAgent.id)
          }
        }
      } else {
        setIsEndpointActive(false)
        setMode('agent')
        setSelectedModel('')
        setAgentId(null)
      }
      return { agents, teams: [] }
    } catch (error) {
      console.error('Error initializing :', error)
      setIsEndpointActive(false)
      setMode('agent')
      setSelectedModel('')
      setAgentId(null)
      setAgents([])
    } finally {
      setIsEndpointLoading(false)
    }
  }, [
    getAgents,
    setIsEndpointActive,
    setIsEndpointLoading,
    setAgents,
    setAgentId,
    setSelectedModel,
    setMode,
    agentId
  ])

  return {
    clearChat,
    addMessage,
    getAgents,
    focusChatInput,
    getTeams: async () => [],
    initialize
  }
}

export default useChatActions
