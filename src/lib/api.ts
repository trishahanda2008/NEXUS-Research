import type {
  AuthUser,
  ResearchDocument,
  ResearchEntry,
  ResearchMode,
  ResearchSession,
  WorkspaceSettings,
} from '../types/research';

let inMemoryAuthToken: string | null = null;

async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set('X-Requested-With', 'NEXUS');
  if (inMemoryAuthToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${inMemoryAuthToken}`);
  }
  if (
    options.body &&
    !(options.body instanceof FormData) &&
    !headers.has('Content-Type')
  ) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, {
    ...options,
    credentials: 'include',
    headers,
  });

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    if (res.status === 401) {
      inMemoryAuthToken = null;
    }
    const msg =
      typeof data.error === 'string'
        ? data.error
        : `Request failed (${res.status})`;
    const err = new Error(msg) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }

  return data as T;
}

export const api = {
  // Auth
  me: () => apiRequest<{ user: AuthUser }>('/api/auth/me'),

  register: async (payload: { name: string; email: string; password: string }) => {
    const res = await apiRequest<{ user: AuthUser; sessionToken?: string }>(
      '/api/auth/register',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
    inMemoryAuthToken = res.sessionToken || null;
    return { user: res.user };
  },

  login: async (payload: { email: string; password: string }) => {
    const res = await apiRequest<{ user: AuthUser; sessionToken?: string }>(
      '/api/auth/login',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
    inMemoryAuthToken = res.sessionToken || null;
    return { user: res.user };
  },

  logout: async () => {
    try {
      return await apiRequest<{ ok: boolean }>('/api/auth/logout', {
        method: 'POST',
      });
    } finally {
      inMemoryAuthToken = null;
    }
  },

  // Documents (multipart binary upload for server-side PDF/OCR extraction)
  listDocuments: () =>
    apiRequest<{ documents: ResearchDocument[] }>('/api/documents'),

  uploadFiles: (files: File[]) => {
    const formData = new FormData();
    for (const file of files) {
      formData.append('files', file, file.name);
    }
    return apiRequest<{
      documents: ResearchDocument[];
      duplicates?: Array<{
        existingId: string;
        name: string;
        uploadedName: string;
      }>;
    }>('/api/documents', {
      method: 'POST',
      body: formData,
    });
  },

  retryDocumentOcr: (docId: string, pages?: number[]) =>
    apiRequest<{
      document: ResearchDocument;
      retriedPages: number[];
      recoveredPages: number[];
    }>(`/api/documents/${encodeURIComponent(docId)}/retry-ocr`, {
      method: 'POST',
      body: JSON.stringify(pages && pages.length > 0 ? { pages } : {}),
    }),

  deleteDocument: (docId: string) =>
    apiRequest<{ ok: boolean }>(
      `/api/documents/${encodeURIComponent(docId)}`,
      {
        method: 'DELETE',
      }
    ),

  // Sessions
  listSessions: () =>
    apiRequest<{ sessions: ResearchSession[] }>('/api/sessions'),

  createSession: (payload: {
    title: string;
    mode: ResearchMode;
    selectedDocumentIds: string[];
  }) =>
    apiRequest<{ session: ResearchSession }>('/api/sessions', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateSession: (
    sessionId: string,
    payload: {
      title?: string;
      mode?: ResearchMode;
      selectedDocumentIds?: string[];
    }
  ) =>
    apiRequest<{
      ok: boolean;
      title: string;
      mode: ResearchMode;
      selectedDocumentIds: string[];
    }>(`/api/sessions/${encodeURIComponent(sessionId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteSession: (sessionId: string) =>
    apiRequest<{ ok: boolean }>(
      `/api/sessions/${encodeURIComponent(sessionId)}`,
      {
        method: 'DELETE',
      }
    ),

  runSessionQuery: (
    sessionId: string,
    payload: {
      query: string;
      mode: ResearchMode;
      readingMode?: 'rag' | 'page_by_page';
    }
  ) =>
    apiRequest<{
      entry: ResearchEntry;
      sessionMeta: { title: string; updatedAt: string; mode: ResearchMode };
    }>(`/api/sessions/${encodeURIComponent(sessionId)}/query`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Free-Tier LLM Status & Grounded RAG Test
  getLlmStatus: () =>
    apiRequest<{
      configured: boolean;
      provider: 'google-genai';
      model: string;
      allowedModels: string[];
      freeTierOnly: boolean;
      modelAllowed: boolean;
      modelError?: string;
      state: 'ready' | 'missing_key' | 'disallowed_model';
      privacyDisclosure: string;
    }>('/api/llm/status'),

  testLlmRag: (payload: { query: string; documentIds: string[] }) =>
    apiRequest<{
      ok: boolean;
      llmCalled: boolean;
      model: string;
      summaryLead: string;
      insufficientEvidence: boolean;
      answerParagraphs: string[];
      keyPoints: Array<{
        title: string;
        detail: string;
        citationIndices: number[];
      }>;
      verifiedCitationIndices: number[];
      citations: Array<{
        id: string;
        index: number;
        documentId: string;
        documentName: string;
        section: string;
        page: number;
        excerpt: string;
      }>;
      ragContext: string;
    }>('/api/llm/test-rag', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Settings & Clear
  getSettings: () =>
    apiRequest<{ settings: WorkspaceSettings }>('/api/settings'),

  updateSettings: (settings: Partial<WorkspaceSettings>) =>
    apiRequest<{ settings: WorkspaceSettings }>('/api/settings', {
      method: 'PATCH',
      body: JSON.stringify(settings),
    }),

  clearWorkspace: () =>
    apiRequest<{ ok: boolean }>('/api/workspace/clear', {
      method: 'POST',
    }),
};
