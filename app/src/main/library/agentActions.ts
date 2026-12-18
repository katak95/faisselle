import type { ChatModelFunctions } from 'node-llama-cpp'
import type { AskAction, AgentMeeting } from '../../shared/askAgent'
import { renameMeeting, TITLE_MAX } from '../meeting'

// As with date parsing, an English request can skip the usual evidence search.
// Other phrasings still reach the model with the same permissions. "Give me the title of…" asks for an answer, not a change.
const LEAD = /^(?:(?:(?:can|could|would|will) you|please|hey|let['’]s|i want (?:you )?to)[, ]+)*/i
const CHANGE = /^(?:rename|retitle|(?:give|set|change|update|improve|make)(?! me\b)\b.*\btitle\b|(?:give|set|change|update|improve)(?! me\b)\b.*\b(?:meeting|note|this|it)\b.*\bname\b|(?:set|change|update|improve) (?:the|its) name\b|(?:call|title|name) (?:it|this)\b)/i
export const titleRequest = (question: string) => CHANGE.test(question.replace(LEAD, ''))

type Action = {
  needsApproval: boolean
  kind: AskAction['kind']
  tool: ChatModelFunctions[string]
  apply(meetingId: string, args: unknown, save: (action: AskAction, meeting: AgentMeeting) => void): string
}

// Only reversible changes can skip approval. For other writes pause for approval of the exact change before applying it.
export const actions: Record<string, Action> = {
  rename_meeting: {
    kind: 'rename', needsApproval: false,
    tool: {
      description: 'Rename the open meeting only when the current user asks for a new title. Use their title or choose a short, specific one from the notes if asked.',
      params: { type: 'object', properties: { title: { type: 'string', minLength: 1, maxLength: TITLE_MAX } }, required: ['title'] },
    },
    apply(id, args, save) {
      if (!args || typeof args !== 'object' || Array.isArray(args) || Object.keys(args).length !== 1 || !Object.hasOwn(args, 'title')) return 'Provide only the new title.'
      const { title } = args as { title: unknown }
      if (typeof title !== 'string' || !title.trim() || title.trim().length > TITLE_MAX) return `Use a nonempty title up to ${TITLE_MAX} characters.`
      const meeting = renameMeeting(id, title, (before, title) => {
        save({ kind: 'rename', meetingId: id, before: { title: before.title, titleSource: before.titleSource }, title },
          { meetingId: id, title, startedAt: before.startedAt })
      })
      return meeting ? `Renamed the open meeting to ${JSON.stringify(meeting.title)}.` : 'The title was not changed.'
    },
  },
}

export const actionTools = Object.fromEntries(Object.entries(actions).filter(([, a]) => !a.needsApproval).map(([name, a]) => [name, a.tool]))
