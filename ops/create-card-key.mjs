import {randomBytes} from 'node:crypto'
import {writeFileSync} from 'node:fs'
writeFileSync('/etc/unifiedcard/card.env','UR_CARD_KEY='+randomBytes(48).toString('hex')+'\n',{flag:'wx',mode:0o600})
