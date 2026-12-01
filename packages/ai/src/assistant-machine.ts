// PURE assistant state machine (design: A1, A2). The desktop orchestrator drives it and performs effects.
export type AState =
  | 'idle'
  | 'prompting'
  | 'listening'
  | 'transcribing'
  | 'deciding'
  | 'waiting'
  | 'gating'
  | 'blocked'
  | 'answering'
  | 'chatting'
  | 'closed';

export type AEvent =
  | { type: 'item' }
  | { type: 'spoken' }
  | { type: 'speechEnd' }
  | { type: 'noSpeech' }
  | { type: 'transcribed'; empty: boolean }
  | { type: 'decided'; decision: 'analyze' | 'open' | 'skip' | 'later' | 'unclear'; reasked: boolean }
  | { type: 'analyzeClicked' }
  /** "Open" button on a link popup. Opening is a local effect; the popup then closes. */
  | { type: 'openClicked' }
  | { type: 'micClicked' }
  | { type: 'gate'; ok: boolean }
  | { type: 'answerDone' }
  | { type: 'followUp' }
  | { type: 'dismiss' };

/** Returns the next state, or the same state when the event doesn't apply. */
export function next(s: AState, e: AEvent): AState {
  if (e.type === 'dismiss') return 'closed';
  // Opening a link needs no AI and no gate; it is allowed wherever the user is still being asked.
  if (e.type === 'openClicked') return s === 'prompting' || s === 'listening' || s === 'waiting' || s === 'blocked' ? 'closed' : s;
  switch (s) {
    case 'idle':
    case 'closed':
      return e.type === 'item' ? 'prompting' : s;
    case 'prompting':
      if (e.type === 'spoken' || e.type === 'micClicked') return 'listening';
      if (e.type === 'analyzeClicked') return 'gating';
      if (e.type === 'item') return 'prompting';
      return s;
    case 'listening':
      if (e.type === 'speechEnd') return 'transcribing';
      if (e.type === 'noSpeech') return 'waiting';
      if (e.type === 'analyzeClicked') return 'gating';
      return s;
    case 'transcribing':
      if (e.type === 'transcribed') return e.empty ? 'waiting' : 'deciding';
      return s;
    case 'deciding':
      if (e.type !== 'decided') return s;
      if (e.decision === 'analyze') return 'gating';
      if (e.decision === 'unclear') return e.reasked ? 'waiting' : 'prompting';
      return 'closed';
    case 'waiting':
      if (e.type === 'analyzeClicked') return 'gating';
      if (e.type === 'micClicked') return 'listening';
      if (e.type === 'item') return 'prompting';
      return s;
    case 'gating':
      if (e.type === 'gate') return e.ok ? 'answering' : 'blocked';
      return s;
    case 'blocked':
      return e.type === 'item' ? 'prompting' : s;
    case 'answering':
      return e.type === 'answerDone' ? 'chatting' : s;
    case 'chatting':
      if (e.type === 'followUp') return 'answering';
      if (e.type === 'micClicked') return 'chatting';
      return s;
  }
}
