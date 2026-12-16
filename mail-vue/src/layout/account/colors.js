import { shallowReactive, watch } from 'vue'

function gradient(from, base, to) {
  return { '--mailbox-from': from, '--mailbox-base': base, '--mailbox-to': to }
}

const palette = [
  gradient('#946bff', '#7341cf', '#b638bb'),
  gradient('#08bc91', '#04787e', '#0675b8'),
  gradient('#ff9845', '#ca4034', '#cf2866'),
  gradient('#4baafa', '#3063d5', '#6840d1'),
  gradient('#f978a5', '#c73280', '#883ec9'),
  gradient('#83be3c', '#348129', '#00876c'),
  gradient('#f4ba30', '#bb6610', '#c14c27'),
  gradient('#43cfea', '#126eaf', '#3e47cc'),
  gradient('#e87760', '#c14356', '#a0297b'),
  gradient('#9b94ff', '#6746be', '#314cac'),
  gradient('#1ccead', '#008457', '#51891e'),
  gradient('#849dcb', '#496b94', '#444579'),
]

export const nooneColors = gradient('#f8aa15', '#cb7009', '#e4790c')

export function useMailboxColors(accounts, primaryId) {
  const assigned = shallowReactive(new Map())
  if (primaryId) assigned.set(primaryId, palette[0])

  // Assign new IDs in creation order. Keep existing colors when pinning or refreshing.
  watch(() => accounts.map(item => item.accountId), ids => {
    for (const id of ids.sort((a, b) => a - b)) {
      if (!assigned.has(id)) assigned.set(id, palette[assigned.size % palette.length])
    }
  })

  return id => assigned.get(id) ?? palette[0]
}
