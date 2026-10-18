import { create } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'

import {
  AgentDetails,
  SessionEntry,
  TeamDetails,
  type ChatMessage,
  Persona
} from '@/types/os'

export interface PinnedItem {
  id: string;
  content: string;
}

export interface CouncilMemberConfig {
  roleId: string;
  model: string;
}

export type WorkspaceProject = {
  id: string
  name: string
  icon: string
  color: string
  description: string
  instructions: string
  memory_mode: 'project' | 'global' | 'off'
  updated_at?: string
}

export type WorkspaceArtifact = {
  id: string
  title: string
  content: string
  kind: string
  project_id?: string
  source_urls?: string[]
  updated_at?: string
}

interface Store {
  hydrated: boolean
  setHydrated: () => void
  streamingErrorMessage: string
  setStreamingErrorMessage: (streamingErrorMessage: string) => void
  endpoints: {
    endpoint: string
    id__endpoint: string
  }[]
  setEndpoints: (
    endpoints: {
      endpoint: string
      id__endpoint: string
    }[]
  ) => void
  isStreaming: boolean
  setIsStreaming: (isStreaming: boolean) => void
  isEndpointActive: boolean
  setIsEndpointActive: (isActive: boolean) => void
  isEndpointLoading: boolean
  setIsEndpointLoading: (isLoading: boolean) => void
  messages: ChatMessage[]
  setMessages: (
    messages: ChatMessage[] | ((prevMessages: ChatMessage[]) => ChatMessage[])
  ) => void
  messages2: ChatMessage[]
  setMessages2: (
    messages: ChatMessage[] | ((prevMessages: ChatMessage[]) => ChatMessage[])
  ) => void
  chatInputRef: React.RefObject<HTMLTextAreaElement | null>
  selectedEndpoint: string
  setSelectedEndpoint: (selectedEndpoint: string) => void
  authToken: string
  setAuthToken: (authToken: string) => void
  agents: AgentDetails[]
  setAgents: (agents: AgentDetails[]) => void
  teams: TeamDetails[]
  setTeams: (teams: TeamDetails[]) => void
  selectedModel: string | null
  setSelectedModel: (model: string | null) => void
  isCompareMode: boolean
  setIsCompareMode: (val: boolean) => void
  selectedModel2: string | null
  setSelectedModel2: (model: string | null) => void
  temperature: number
  setTemperature: (val: number) => void
  persona: string
  setPersona: (val: string) => void
  personas: Persona[]
  setPersonas: (personas: Persona[]) => void
  isAgentMode: boolean
  setIsAgentMode: (val: boolean) => void
  isAutopilot: boolean
  setIsAutopilot: (val: boolean) => void
  isDeepResearch: boolean
  setIsDeepResearch: (val: boolean) => void
  mode: 'agent' | 'team'
  setMode: (mode: 'agent' | 'team') => void
  sessionsData: SessionEntry[] | null
  setSessionsData: (
    sessionsData:
      | SessionEntry[]
      | ((prevSessions: SessionEntry[] | null) => SessionEntry[] | null)
  ) => void
  isSessionsLoading: boolean
  setIsSessionsLoading: (isSessionsLoading: boolean) => void
  pinnedItems: PinnedItem[]
  setPinnedItems: (items: PinnedItem[]) => void
  attachedFiles: { name: string; content: string }[]
  setAttachedFiles: (files: { name: string; content: string }[] | ((prev: { name: string; content: string }[]) => { name: string; content: string }[])) => void
  attachedImages: { name: string; dataUrl: string }[]
  setAttachedImages: (images: { name: string; dataUrl: string }[] | ((prev: { name: string; dataUrl: string }[]) => { name: string; dataUrl: string }[])) => void
  isFastMode: boolean
  setIsFastMode: (isFastMode: boolean) => void
  isWebSearch: boolean
  setIsWebSearch: (isWebSearch: boolean) => void
  isImageMode: boolean
  setIsImageMode: (isImageMode: boolean) => void
  isHumanizer: boolean
  setIsHumanizer: (val: boolean) => void
  isPromptEnhancer: boolean
  setIsPromptEnhancer: (val: boolean) => void
  isGrammarChecker: boolean
  setIsGrammarChecker: (val: boolean) => void
  isReasoning: boolean
  setIsReasoning: (val: boolean) => void
  isMem0: boolean
  setIsMem0: (val: boolean) => void
  isMobileSidebarOpen: boolean
  setIsMobileSidebarOpen: (isOpen: boolean) => void
  isRag: boolean
  setIsRag: (val: boolean) => void
  isCouncilMode: boolean
  setIsCouncilMode: (val: boolean) => void
  councilMembers: CouncilMemberConfig[]
  setCouncilMembers: (val: CouncilMemberConfig[]) => void
  judgeModel: string | null
  setJudgeModel: (val: string | null) => void
  initialPrompt: string
  setInitialPrompt: (val: string) => void
  activeWorkspace: string
  setActiveWorkspace: (val: string) => void
  workspaceProjects: WorkspaceProject[]
  setWorkspaceProjects: (projects: WorkspaceProject[] | ((prev: WorkspaceProject[]) => WorkspaceProject[])) => void
  activeProject: WorkspaceProject | null
  setActiveProject: (project: WorkspaceProject | null) => void
  isWorkspaceHubOpen: boolean
  setIsWorkspaceHubOpen: (open: boolean) => void
  workspaceArtifacts: Record<string, WorkspaceArtifact[]>
  setWorkspaceArtifacts: (projectId: string, artifacts: WorkspaceArtifact[]) => void
  addWorkspaceArtifact: (projectId: string, artifact: WorkspaceArtifact) => void
}

export const useStore = create<Store>()(
  persist(
    (set) => ({
      hydrated: false,
      setHydrated: () => set({ hydrated: true }),
      activeWorkspace: 'default',
      setActiveWorkspace: (val) => set(() => ({ activeWorkspace: val })),
      workspaceProjects: [],
      setWorkspaceProjects: (projects) =>
        set((state) => ({
          workspaceProjects:
            typeof projects === 'function'
              ? projects(state.workspaceProjects)
              : projects
        })),
      activeProject: null,
      setActiveProject: (project) =>
        set(() => ({
          activeProject: project,
          activeWorkspace: project ? project.id : 'default'
        })),
      isWorkspaceHubOpen: false,
      setIsWorkspaceHubOpen: (open) => set(() => ({ isWorkspaceHubOpen: open })),
      workspaceArtifacts: {},
      setWorkspaceArtifacts: (projectId, artifacts) =>
        set((state) => ({
          workspaceArtifacts: {
            ...state.workspaceArtifacts,
            [projectId]: artifacts
          }
        })),
      addWorkspaceArtifact: (projectId, artifact) =>
        set((state) => ({
          workspaceArtifacts: {
            ...state.workspaceArtifacts,
            [projectId]: [artifact, ...(state.workspaceArtifacts[projectId] || [])]
          }
        })),
      initialPrompt: '',
      setInitialPrompt: (val) => set(() => ({ initialPrompt: val })),
      streamingErrorMessage: '',
      setStreamingErrorMessage: (streamingErrorMessage) =>
        set(() => ({ streamingErrorMessage })),
      endpoints: [],
      setEndpoints: (endpoints) => set(() => ({ endpoints })),
      isStreaming: false,
      setIsStreaming: (isStreaming) => set(() => ({ isStreaming })),
      isEndpointActive: false,
      setIsEndpointActive: (isActive) =>
        set(() => ({ isEndpointActive: isActive })),
      isEndpointLoading: true,
      setIsEndpointLoading: (isLoading) =>
        set(() => ({ isEndpointLoading: isLoading })),
      messages: [],
      setMessages: (messages) =>
        set((state) => ({
          messages:
            typeof messages === 'function' ? messages(state.messages) : messages
        })),
      messages2: [],
      setMessages2: (messages2) =>
        set((state) => ({
          messages2:
            typeof messages2 === 'function' ? messages2(state.messages2) : messages2
        })),
      chatInputRef: { current: null },
      selectedEndpoint: '',
      setSelectedEndpoint: (selectedEndpoint) =>
        set(() => ({ selectedEndpoint })),
      authToken: '',
      setAuthToken: (authToken) => set(() => ({ authToken })),
      agents: [],
      setAgents: (agents) => set({ agents }),
      teams: [],
      setTeams: (teams) => set({ teams }),
      selectedModel: 'gemini/gemini-3.8-flash',
      setSelectedModel: (model) => set(() => ({ selectedModel: model })),
      isCompareMode: false,
      setIsCompareMode: (val) => set(() => ({ isCompareMode: val })),
      selectedModel2: null,
      setSelectedModel2: (model) => set(() => ({ selectedModel2: model })),
      temperature: 0.7,
      setTemperature: (val) => set(() => ({ temperature: val })),
      persona: 'default',
      setPersona: (val) => set(() => ({ persona: val })),
      personas: [],
      setPersonas: (personas) => set(() => ({ personas })),
      isAgentMode: false,
      setIsAgentMode: (val) => set(() => ({ isAgentMode: val })),
      isAutopilot: false,
      setIsAutopilot: (val) => set(() => ({ isAutopilot: val, isAgentMode: val ? false : false })),
      isDeepResearch: false,
      setIsDeepResearch: (val) => set(() => ({ isDeepResearch: val })),
      mode: 'agent',
      setMode: (mode) => set(() => ({ mode })),
      sessionsData: null,
      setSessionsData: (sessionsData) =>
        set((state) => ({
          sessionsData:
            typeof sessionsData === 'function'
              ? sessionsData(state.sessionsData)
              : sessionsData
        })),
      isSessionsLoading: false,
      setIsSessionsLoading: (isSessionsLoading) =>
        set(() => ({ isSessionsLoading })),
      pinnedItems: [],
      setPinnedItems: (items) => set(() => ({ pinnedItems: items })),
      attachedFiles: [],
      setAttachedFiles: (files) =>
        set((state) => ({
          attachedFiles: typeof files === 'function' ? files(state.attachedFiles) : files
        })),
      attachedImages: [],
      setAttachedImages: (images) =>
        set((state) => ({
          attachedImages: typeof images === 'function' ? images(state.attachedImages) : images
        })),
      isFastMode: false,
      setIsFastMode: (isFastMode) => set(() => ({ isFastMode })),
      isWebSearch: false,
      setIsWebSearch: (isWebSearch) => set(() => ({ isWebSearch })),
      isImageMode: false,
      setIsImageMode: (isImageMode) => set(() => ({ isImageMode })),
      isHumanizer: false,
      setIsHumanizer: (val) => set(() => ({ isHumanizer: val })),
      isPromptEnhancer: false,
      setIsPromptEnhancer: (val) => set(() => ({ isPromptEnhancer: val })),
      isGrammarChecker: false,
      setIsGrammarChecker: (val) => set(() => ({ isGrammarChecker: val })),
      isReasoning: false,
      setIsReasoning: (val) => set(() => ({ isReasoning: val })),
      isMem0: false,
      setIsMem0: (val) => set(() => ({ isMem0: val })),
      isMobileSidebarOpen: false,
      setIsMobileSidebarOpen: (isOpen) => set(() => ({ isMobileSidebarOpen: isOpen })),
      isRag: false,
      setIsRag: (val) => set(() => ({ isRag: val })),
      isCouncilMode: false,
      setIsCouncilMode: (val) => set(() => ({ isCouncilMode: val })),
      councilMembers: [
        { roleId: "contrarian", model: "" },
        { roleId: "principle", model: "" },
        { roleId: "opportunity", model: "" },
        { roleId: "outside", model: "" },
        { roleId: "implementer", model: "" }
      ],
      setCouncilMembers: (val) => set(() => ({ councilMembers: val })),
      judgeModel: null,
      setJudgeModel: (val) => set(() => ({ judgeModel: val }))
    }),
    {
      name: 'endpoint-storage',
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        selectedEndpoint: state.selectedEndpoint,
        activeWorkspace: state.activeWorkspace,
        activeProject: state.activeProject,
        workspaceProjects: state.workspaceProjects,
        workspaceArtifacts: state.workspaceArtifacts
      }),
      onRehydrateStorage: () => (state) => {
        state?.setHydrated?.()
      }
    }
  )
)
