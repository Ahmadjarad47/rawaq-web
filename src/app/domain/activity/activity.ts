export interface Activity {
  id: string; at: number; kind: string; text: string; textEn?: string;
  /** http: human number of the subject (ORD-..., Q-...) and the entity it points at */
  ref?: string; topic?: string; entityId?: string;
}
