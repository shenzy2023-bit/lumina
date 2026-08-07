import { APIRoutes } from './routes'

// NOTE: agentOSUrl, dbId, and token params are kept for API compatibility
// but the backend now uses local SQLite — they are not sent in headers.

export const getSessionAPI = async (
  sessionId: string,
  _dbId?: string | null,
  _token?: string | null
) => {
  const url = new URL(`/api/sessions/${sessionId}/runs`, window.location.origin)
  const res = await fetch(url.toString(), {
    headers: { 'Content-Type': 'application/json' }
  })
  if (!res.ok) throw new Error('Failed to fetch session')
  return res.json()
}

export const getAllSessionsAPI = async (
  entityType: string,
  selectedId: string,
  userId?: string | null,
  _dbId?: string | null,
  _token?: string | null
) => {
  const url = new URL('/api/sessions', window.location.origin)
  url.searchParams.append('type', entityType)
  url.searchParams.append('component_id', selectedId)
  if (userId) {
    url.searchParams.append('user_id', userId)
  }
  const res = await fetch(url.toString(), {
    headers: { 'Content-Type': 'application/json' }
  })
  if (!res.ok) throw new Error('Failed to fetch sessions')
  return res.json()
}

export const renameSessionAPI = async (
  sessionId: string,
  newName: string,
  _token?: string | null
) => {
  const url = new URL(`/api/sessions/${sessionId}`, window.location.origin)
  const res = await fetch(url.toString(), {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: newName })
  })
  if (!res.ok) throw new Error('Failed to rename session')
  return res.json()
}

export const deleteSessionAPI = async (
  sessionId: string,
  _entityType?: string | null,
  _selectedId?: string | null,
  _token?: string | null
) => {
  const url = new URL(`/api/sessions/${sessionId}`, window.location.origin)
  const res = await fetch(url.toString(), {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' }
  })
  if (!res.ok) throw new Error('Failed to delete session')
  return res.json()
}

export const branchSessionAPI = async (
  sessionId: string,
  msgIndex: number,
  _token?: string | null
) => {
  const url = new URL(`/api/sessions/${sessionId}/branch`, window.location.origin)
  const res = await fetch(url.toString(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ run_index: msgIndex })
  })
  if (!res.ok) throw new Error('Failed to branch session')
  return res.json()
}
