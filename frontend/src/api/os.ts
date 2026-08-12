import { supabase } from '@/lib/supabase'

const authHeaders = async (token?: string | null) => {
  const session = token ? null : (await supabase.auth.getSession()).data.session
  const accessToken = token || session?.access_token
  
  let workspaceId = 'default'
  try {
    const storeStr = localStorage.getItem('endpoint-storage')
    if (storeStr) {
      const store = JSON.parse(storeStr)
      if (store.state && store.state.activeWorkspace) {
        workspaceId = store.state.activeWorkspace
      }
    }
  } catch(e) {}

  return {
    'Content-Type': 'application/json',
    'X-Workspace-ID': workspaceId,
    ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {})
  }
}

// NOTE: agentOSUrl, dbId, and token params are kept for API compatibility
// but the backend now uses local SQLite — they are not sent in headers.

export const getSessionAPI = async (
  sessionId: string,
  _dbId?: string | null,
  token?: string | null
) => {
  const url = new URL(`/api/sessions/${sessionId}/runs`, window.location.origin)
  const res = await fetch(url.toString(), {
    headers: await authHeaders(token)
  })
  if (!res.ok) throw new Error('Failed to fetch session')
  return res.json()
}

export const getAllSessionsAPI = async (
  entityType: string,
  selectedId: string,
  userId?: string | null,
  _dbId?: string | null,
  token?: string | null
) => {
  const url = new URL('/api/sessions', window.location.origin)
  url.searchParams.append('type', entityType)
  url.searchParams.append('component_id', selectedId)
  if (userId) {
    url.searchParams.append('user_id', userId)
  }
  const res = await fetch(url.toString(), {
    headers: await authHeaders(token)
  })
  if (!res.ok) throw new Error('Failed to fetch sessions')
  return res.json()
}

export const renameSessionAPI = async (
  sessionId: string,
  newName: string,
  token?: string | null
) => {
  const url = new URL(`/api/sessions/${sessionId}`, window.location.origin)
  const res = await fetch(url.toString(), {
    method: 'PUT',
    headers: await authHeaders(token),
    body: JSON.stringify({ name: newName })
  })
  if (!res.ok) throw new Error('Failed to rename session')
  return res.json()
}

export const deleteSessionAPI = async (
  sessionId: string,
  _entityType?: string | null,
  _selectedId?: string | null,
  token?: string | null
) => {
  const url = new URL(`/api/sessions/${sessionId}`, window.location.origin)
  const res = await fetch(url.toString(), {
    method: 'DELETE',
    headers: await authHeaders(token)
  })
  if (!res.ok) throw new Error('Failed to delete session')
  return res.json()
}

export const branchSessionAPI = async (
  sessionId: string,
  msgIndex: number,
  token?: string | null
) => {
  const url = new URL(`/api/sessions/${sessionId}/branch`, window.location.origin)
  const res = await fetch(url.toString(), {
    method: 'POST',
    headers: await authHeaders(token),
    body: JSON.stringify({ run_index: msgIndex })
  })
  if (!res.ok) throw new Error('Failed to branch session')
  return res.json()
}

export const shareSessionAPI = async (
  sessionId: string,
  token?: string | null
) => {
  const url = new URL(`/api/sessions/${sessionId}/share`, window.location.origin)
  const res = await fetch(url.toString(), {
    method: 'POST',
    headers: await authHeaders(token)
  })
  if (!res.ok) throw new Error('Failed to share session')
  return res.json()
}

export const getSharedSessionAPI = async (
  publicId: string
) => {
  const url = new URL(`/api/sessions/shared/${publicId}`, window.location.origin)
  const res = await fetch(url.toString(), {
    method: 'GET'
  })
  if (!res.ok) throw new Error('Failed to fetch shared session')
  return res.json()
}
