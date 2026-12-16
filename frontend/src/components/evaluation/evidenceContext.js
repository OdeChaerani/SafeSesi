import { createContext } from 'react'

/** { labels: { turn_no: 'K04' }, open(group, turnNo, anchor) } */
export const EvidenceContext = createContext({ labels: {}, open: () => {} })
