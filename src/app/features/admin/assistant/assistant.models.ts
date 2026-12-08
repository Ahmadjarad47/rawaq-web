/** Wire types of the assistant API (`/api/v1/assistant/*`) */
export interface AssistantStatus {
  enabled: boolean;
  model: string | null;
  limits: { dailyQuestions: number; usedToday: number; maxQuestionsPerConversation: number };
}
export interface ConversationSummary { id: string; title: string; questionCount: number; lastMessageAt: string | null; version: string | number }
export interface ConversationPage { items: ConversationSummary[]; nextCursor: string | null; hasMore: boolean }
export interface StoredTool { name: string; label: string; ok: boolean; denied: boolean }
export type MessageStatus = 'complete' | 'interrupted' | 'failed';
export interface StoredMessage { id: string; seq: number; role: 'user' | 'assistant'; text: string; tools: StoredTool[]; status: MessageStatus; createdAt: string }
export interface ConversationDetail { id: string; title: string; questionCount: number; createdAt: string; version: string | number; messages: StoredMessage[] }

export type ToolStatus = 'running' | 'done' | 'error' | 'denied';
export interface Usage { inputTokens: number; outputTokens: number; cacheReadTokens: number; cacheWriteTokens: number }
export type StreamEvent =
  | { type: 'start'; conversationId: string; userMessageId: string; assistantMessageId: string }
  | { type: 'tool'; callId: string; name: string; label: string; status: ToolStatus; ms?: number }
  | { type: 'delta'; text: string }
  | { type: 'done'; assistantMessageId: string; status: string; stopReason: string; usage: Usage }
  | { type: 'error'; code: string; title: string; detail: string };
